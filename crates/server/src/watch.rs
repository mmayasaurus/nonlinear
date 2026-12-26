//! Files that change where an agent works show that it is busy, whatever program it
//! runs in. Each worktree where one works alone on what it has claimed is watched
//! from a thread of its own: its disk may never answer, and then nobody else waits.
//! The rounds only take what those threads have found, and are the only ones here
//! that touch the database.
//!
//! Only real work counts: a file that git doesn't ignore, in this worktree and in no
//! other one inside it, that isn't Nonlinear's own.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::ffi::OsString;
use std::fmt;
use std::fs;
use std::io::ErrorKind;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use nonlinear_core::{CoreError, Trouble};
use notify::event::{CreateKind, EventKindMask, RemoveKind};
use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use rustix::fs::statfs;
use rustix::process::{Resource, getrlimit};
use tokio::sync::Notify;

use crate::door::App;
use crate::git::{By, Git, NoAnswer};
use crate::jobs;

/// How long is waited after the first of several changes. One save is often a few of
/// them, and a build is thousands.
const GATHERING: Duration = Duration::from_millis(200);
/// How many files that changed are kept at most until git is asked about them, in one
/// folder and in all. One that counts is enough.
const IN_ONE_FOLDER: usize = 100;
const IN_ALL: usize = 5000;
/// About how many of them, and of the folders that they are in, git looks through all
/// that it keeps.
const FEW: usize = 50;
/// How long it is remembered that git ignores a folder. Not everything that changes
/// the answer can be seen from here.
const REMEMBERED: Duration = Duration::from_secs(10 * 60);

/// How many files must stay free for connections, the database and everything else.
const SPARE: u64 = 160;
/// What macOS opens for each watch: every folder on the way to it, and this many more
/// at most. Its documentation says nothing about that, so it was counted.
const MORE: u64 = 6;

/// `MNT_LOCAL` in sys/mount.h: the disk belongs to this Mac.
const LOCAL: u32 = 0x1000;

/// How files are watched. Tests need other values.
#[derive(Debug, Clone)]
pub struct Watching {
    /// The program that knows what git ignores.
    pub git: PathBuf,
    /// How long it may take for one answer.
    pub patience: Duration,
    /// The home folder, which is never watched.
    pub user: Option<PathBuf>,
    /// How often is looked where agents work and whether that is still there, and how
    /// much time is between two questions to git at least.
    pub look: Duration,
    /// How much time is between two signs of life from one worktree at least. Ten times
    /// as long passes until one that couldn't be watched is tried again.
    pub between: Duration,
}

impl Default for Watching {
    fn default() -> Self {
        Watching {
            git: "git".into(),
            patience: Duration::from_secs(10),
            user: std::env::home_dir(),
            look: Duration::from_secs(5),
            between: Duration::from_secs(30),
        }
    }
}

impl Watching {
    /// How long a thread may say nothing before its disk counts as one that doesn't
    /// answer. Git may be asked three times in between.
    fn late(&self) -> Duration {
        self.look * 3 + self.patience * 3
    }
}

/// Why a worktree isn't watched. The log says it, so there is no name or path in it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Why {
    Gone,
    Home,
    Closed,
    Elsewhere,
    Git,
    Silent,
    System,
    Crash,
}

impl fmt::Display for Why {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            Why::Gone => "it isn't there any more, or is no git worktree any more",
            Why::Home => "it is the home folder or one above it, which are never watched",
            Why::Closed => {
                "Nonlinear isn't allowed to look into it. If it is in Documents, on the Desktop \
                 or in iCloud Drive, allow it in System Settings under Privacy & Security, Files \
                 & Folders"
            }
            Why::Elsewhere => "it is on another computer's disk, where changes can go unseen",
            Why::Git => "git isn't there, takes too long, or can't say what it ignores in it",
            Why::Silent => "its disk doesn't answer",
            Why::System => "macOS can't watch it",
            Why::Crash => "of a mistake in Nonlinear",
        })
    }
}

/// The worktrees that are watched, or that a thread is still busy with.
pub struct Watches {
    app: Arc<App>,
    all: BTreeMap<PathBuf, Watch>,
    /// How many there was no room for in the last round, and whether that was said.
    left_out: (usize, bool),
}

impl Watches {
    pub fn new(app: Arc<App>) -> Watches {
        Watches {
            app,
            all: BTreeMap::new(),
            left_out: (0, false),
        }
    }

    /// Looks where agents work now, notes what is watched, and passes on the signs of
    /// life. Waits for no disk but the data folder's. Gives back whether it worked.
    pub fn round(&mut self) -> bool {
        // The regular jobs find that out too, and the server stops.
        if !self.app.store.is_in_place() {
            return true;
        }
        let app = Arc::clone(&self.app);
        let name = "watching for changes of files";
        jobs::job(&app, name, Trouble::Watching, |app| self.look(app))
    }

    fn look(&mut self, app: &App) -> Result<(), CoreError> {
        let how = &app.settings.watching;
        self.keep(app.store.worktrees_to_watch()?)?;
        let running = self.all.iter().filter(|(_, watch)| watch.runs(how));
        let running: Vec<PathBuf> = running.map(|(worktree, _)| worktree.clone()).collect();
        app.store.note_watched(&running)?;
        for (worktree, watch) in &mut self.all {
            if watch.has_a_sign(how) {
                app.store.note_change_in(worktree)?;
                watch.passed_it_on();
            }
        }
        Ok(())
    }

    /// Watches these worktrees and no others, as far as there is room.
    fn keep(&mut self, wanted: Vec<PathBuf>) -> Result<(), CoreError> {
        let log = &self.app.settings.log;
        let how = &self.app.settings.watching;
        for watch in self.all.values_mut() {
            if let Some(why) = watch.has_ended().or_else(|| watch.is_silent(how)) {
                log.line(format!("an agent's worktree isn't watched: {why}"));
            }
        }
        let limit = getrlimit(Resource::Nofile).current.unwrap_or(u64::MAX);
        let mut room = limit.saturating_sub(SPARE);
        for (worktree, watch) in &self.all {
            // One that isn't wanted any more has its files open until its thread ends.
            if !wanted.contains(worktree) && !watch.is_over() {
                room = room.saturating_sub(needs(worktree));
            }
        }
        let all = wanted.len();
        let mut kept = wanted;
        kept.retain(|worktree| match room.checked_sub(needs(worktree)) {
            Some(rest) => {
                room = rest;
                true
            }
            None => false,
        });
        self.left_out = match (all - kept.len(), self.left_out) {
            (0, _) => (0, false),
            // The system itself raises the limit when the first watch begins. So it is
            // said only if it stays so.
            (count, (1.., false)) => {
                log.line(format!(
                    "no room to watch all the worktrees of agents. Left out: {count}. This Mac \
                     lets Nonlinear have {limit} files open"
                ));
                (count, true)
            }
            (count, (_, said)) => (count, said),
        };

        self.all.retain(|worktree, watch| {
            if kept.contains(worktree) {
                return true;
            }
            watch.stop();
            // Until its thread has let go, or one that a disk holds up would be started
            // again and again.
            !watch.is_over()
        });
        if kept.is_empty() {
            return Ok(());
        }
        let own = self.app.store.own_folders()?;
        for worktree in kept {
            let before = self.all.get(&worktree);
            if let Some(watch) = before.filter(|watch| !watch.can_begin_again(how)) {
                watch.shared.leave_out(&own);
                continue;
            }
            let said = before.and_then(|watch| watch.said);
            let shared = Arc::<Shared>::default();
            shared.leave_out(&own);
            let news = Arc::clone(&self.app.news);
            let watch = Watch::begin(&worktree, how.clone(), shared, news, said);
            self.all.insert(worktree, watch);
        }
        Ok(())
    }
}

impl Drop for Watches {
    fn drop(&mut self) {
        for watch in self.all.values_mut() {
            watch.stop();
        }
    }
}

/// How many files a watch keeps open.
fn needs(worktree: &Path) -> u64 {
    MORE + worktree.components().count() as u64
}

/// One worktree, as the rounds see it.
struct Watch {
    shared: Arc<Shared>,
    /// Ends by itself if the worktree can't be watched any longer.
    thread: Option<JoinHandle<Result<(), Why>>>,
    begun: Instant,
    /// When the thread was found to have ended, and why.
    ended: Option<(Instant, Why)>,
    /// What was last written down about this worktree.
    said: Option<Why>,
    passed_on: Option<Instant>,
}

impl Watch {
    fn begin(
        worktree: &Path,
        how: Watching,
        shared: Arc<Shared>,
        news: Arc<Notify>,
        said: Option<Why>,
    ) -> Watch {
        let work = {
            let (worktree, shared) = (worktree.to_owned(), Arc::clone(&shared));
            move || {
                // However it ends, a round looks at it soon.
                let _at_the_end = Tell(Arc::clone(&news));
                follow(&worktree, &how, &shared, &news)
            }
        };
        let thread = thread::Builder::new().name("watch".into()).spawn(work);
        Watch {
            shared,
            ended: thread.is_err().then(|| (Instant::now(), Why::System)),
            thread: thread.ok(),
            begun: Instant::now(),
            said,
            passed_on: None,
        }
    }

    fn stop(&self) {
        self.shared.state().stop = true;
        self.shared.woken.notify_all();
    }

    /// Says why it has ended, unless that is known already or it was told to.
    fn has_ended(&mut self) -> Option<Why> {
        let thread = self.thread.take_if(|thread| thread.is_finished())?;
        let why = match thread.join() {
            // It was told to stop, and may be wanted again by now.
            Ok(Ok(())) => return None,
            Ok(Err(why)) => why,
            Err(_) => Why::Crash,
        };
        self.ended = Some((Instant::now(), why));
        let new = self.said.replace(why) != Some(why);
        new.then_some(why)
    }

    /// The same for one that has had nothing to say for too long.
    fn is_silent(&mut self, how: &Watching) -> Option<Why> {
        let last = self.shared.state().in_order.unwrap_or(self.begun);
        if self.is_over() || last.elapsed() < how.late() {
            return None;
        }
        let new = self.said.replace(Why::Silent) != Some(Why::Silent);
        new.then_some(Why::Silent)
    }

    fn is_over(&self) -> bool {
        self.thread.as_ref().is_none_or(JoinHandle::is_finished)
    }

    /// One whose folder was missing can begin soon after that is back. Anything else
    /// takes a while, and trying costs something. But no try comes right after another:
    /// one that fails sets off a round, and that would never end.
    fn can_begin_again(&self, how: &Watching) -> bool {
        let pause = |why| match why {
            Why::Gone => how.look,
            _ => how.look.max(how.between * 10),
        };
        let is_time = |(at, why): (Instant, Why)| at.elapsed() >= pause(why);
        self.is_over() && self.ended.is_none_or(is_time)
    }

    /// Whether a change would be noticed now.
    fn runs(&self, how: &Watching) -> bool {
        let state = self.shared.state();
        let in_order = state.in_order.is_some_and(|at| at.elapsed() < how.late());
        in_order && !state.stop && !self.is_over()
    }

    fn has_a_sign(&self, how: &Watching) -> bool {
        let is_time = self.passed_on.is_none_or(|at| at.elapsed() >= how.between);
        is_time && self.shared.state().sign && self.runs(how)
    }

    fn passed_it_on(&mut self) {
        self.shared.state().sign = false;
        self.passed_on = Some(Instant::now());
        self.said = None;
    }
}

/// Tells the rounds that there is something to see, when this goes.
struct Tell(Arc<Notify>);

impl Drop for Tell {
    fn drop(&mut self) {
        self.0.notify_one();
    }
}

/// What the round, the thread of a watch and the system's own thread share about one
/// worktree. Nothing in here ever waits for a disk while it has the lock.
#[derive(Default)]
struct Shared {
    state: Mutex<State>,
    woken: Condvar,
}

#[derive(Default)]
struct State {
    stop: bool,
    /// When the thread last found everything in order.
    in_order: Option<Instant>,
    /// Something happened to the worktree itself.
    look: bool,
    /// Files that have changed since git was last asked, by folder.
    changed: BTreeMap<PathBuf, BTreeSet<OsString>>,
    /// How many those are, and when the first one came.
    count: usize,
    first: Option<Instant>,
    /// Folders in which nothing counts, because git ignores them or because they are
    /// worktrees of their own. So a build costs next to nothing.
    apart: HashSet<PathBuf>,
    /// Folders that Nonlinear itself writes to.
    own: Vec<PathBuf>,
    /// There was real work that no round has passed on yet. Until then nothing more has
    /// to be known.
    sign: bool,
}

impl Shared {
    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn leave_out(&self, own: &[PathBuf]) {
        let mut state = self.state();
        if state.own != own {
            state.own = own.to_vec();
        }
    }

    /// Takes in what the system says. It comes on the system's own thread, thousands of
    /// times during a build.
    fn note(&self, root: &Path, event: &Event) {
        // That some were left out says nothing about what they were. The next one does.
        if event.need_rescan() {
            return;
        }
        // Git knows no folders, only the files in them.
        let folder = matches!(
            event.kind,
            EventKind::Create(CreateKind::Folder) | EventKind::Remove(RemoveKind::Folder)
        );
        let mut state = self.state();
        for path in &event.paths {
            let Ok(inside) = path.strip_prefix(root) else {
                continue;
            };
            let Some(name) = inside.file_name() else {
                state.look = true;
                self.woken.notify_all();
                continue;
            };
            let known = state.sign
                || folder
                || !can_count(inside)
                || state.own.iter().any(|own| path.starts_with(own))
                || inside.ancestors().any(|above| state.apart.contains(above));
            if known || state.count >= IN_ALL {
                continue;
            }
            let above = inside.parent().unwrap_or(Path::new("")).to_owned();
            let there = state.changed.entry(above).or_default();
            if there.len() < IN_ONE_FOLDER && there.insert(name.to_owned()) {
                state.count += 1;
            }
            if state.first.is_none() {
                state.first = Some(Instant::now());
                self.woken.notify_all();
            }
        }
    }

    /// Waits until there is something to do, and gives back the files that changed, if
    /// any did. Nothing once it is told to stop.
    fn wait(&self, how: &Watching, not_before: Instant) -> Option<Vec<PathBuf>> {
        let next_look = Instant::now() + how.look;
        let mut state = self.state();
        loop {
            if state.stop {
                return None;
            }
            let now = Instant::now();
            let due = state.first.map(|first| not_before.max(first + GATHERING));
            if due.is_some_and(|due| due <= now) {
                return Some(state.take());
            }
            if state.look || next_look <= now {
                state.look = false;
                return Some(Vec::new());
            }
            let until = due.map_or(next_look, |due| due.min(next_look));
            let woken = self.woken.wait_timeout(state, until - now);
            state = woken.unwrap_or_else(PoisonError::into_inner).0;
        }
    }
}

impl State {
    fn take(&mut self) -> Vec<PathBuf> {
        (self.count, self.first) = (0, None);
        let changed = std::mem::take(&mut self.changed);
        let files = changed.into_iter().flat_map(|(folder, names)| {
            let join = move |name| folder.join(name);
            names.into_iter().map(join)
        });
        files.collect()
    }
}

/// Whether a file can be somebody's work, by its name alone. Neither what git keeps for
/// itself is, nor what macOS leaves in folders that somebody looked into, nor what
/// `non save` hasn't finished yet.
fn can_count(path: &Path) -> bool {
    path.components().all(|part| {
        let name = part.as_os_str().as_bytes();
        let starts = |with: &[u8]| name.starts_with(with);
        name != b".git" && name != b".DS_Store" && !starts(b"._") && !starts(b".non-save-")
    })
}

/// Watches one worktree until it is told to stop, or can't any longer. Everything that
/// waits for its disk happens in here.
fn follow(root: &Path, how: &Watching, shared: &Arc<Shared>, news: &Notify) -> Result<(), Why> {
    let place = Placed::look_up(root, how.user.as_deref())?;
    // Dropped at the end, which waits for the system's own thread.
    let _watcher = watch(root, shared)?;
    let git = Git {
        program: &how.git,
        patience: how.patience,
        worktree: root,
    };
    // Without an answer nobody could tell real work from the rest, so that is no watch.
    if !git.answers() {
        return Err(Why::Git);
    }
    place.is_still_there()?;
    shared.state().in_order = Some(Instant::now());
    news.notify_one();

    let mut not_before = Instant::now();
    let mut forget = Instant::now() + REMEMBERED;
    while let Some(files) = shared.wait(how, not_before) {
        // Not every drive that goes away says so.
        place.is_still_there()?;
        if !files.is_empty() {
            let rules = files.iter().any(|file| file.ends_with(".gitignore"));
            if rules || Instant::now() >= forget {
                shared.state().apart.clear();
                forget = Instant::now() + REMEMBERED;
            }
            let found = judge(root, &git, files)?;
            let mut state = shared.state();
            state.apart.extend(found.apart);
            if found.real_work {
                state.sign = true;
                news.notify_one();
            }
            not_before = Instant::now() + how.look;
        }
        shared.state().in_order = Some(Instant::now());
    }
    Ok(())
}

/// Starts to watch a folder and everything in it.
///
/// Changes of what is only known about a file don't count, such as when it was last
/// looked at. macOS often says so together with a change of the file itself, if that
/// was a moment ago. Then it can't be told apart.
fn watch(root: &Path, shared: &Arc<Shared>) -> Result<RecommendedWatcher, Why> {
    let kinds = EventKindMask::CREATE
        | EventKindMask::REMOVE
        | EventKindMask::MODIFY_DATA
        | EventKindMask::MODIFY_NAME;
    let config = Config::default()
        .with_event_kinds(kinds)
        .with_fsevent_latency(GATHERING);
    let (shared, inside) = (Arc::clone(shared), root.to_owned());
    let take_in = move |event: notify::Result<Event>| match event {
        Ok(event) => shared.note(&inside, &event),
        Err(_) => {
            shared.state().look = true;
            shared.woken.notify_all();
        }
    };
    let mut watcher = RecommendedWatcher::new(take_in, config).map_err(|_| Why::System)?;
    let begun = watcher.watch(root, RecursiveMode::Recursive);
    begun.map_err(|_| Why::System)?;
    Ok(watcher)
}

/// Which folder is watched. Another one can come to stand in its place.
struct Placed<'a> {
    root: &'a Path,
    number: (u64, u64),
}

impl Placed<'_> {
    /// Finds out whether a folder can be watched. The agent says which one it is, so
    /// nothing is taken for granted.
    fn look_up<'a>(root: &'a Path, user: Option<&Path>) -> Result<Placed<'a>, Why> {
        let user = user.map(|user| user.canonicalize().unwrap_or_else(|_| user.into()));
        if root.parent().is_none() || user.is_some_and(|user| user.starts_with(root)) {
            return Err(Why::Home);
        }
        let number = number_of(root)?;
        // Without permission the system would say nothing, and never tell why.
        fs::read_dir(root).map_err(|error| why(&error))?;
        let disk = statfs(root).map_err(|error| why(&error.into()))?;
        if disk.f_flags & LOCAL == 0 {
            return Err(Why::Elsewhere);
        }
        Ok(Placed { root, number })
    }

    fn is_still_there(&self) -> Result<(), Why> {
        if number_of(self.root)? == self.number {
            Ok(())
        } else {
            Err(Why::Gone)
        }
    }
}

/// Which file on which disk a folder is, if it is a git worktree.
fn number_of(root: &Path) -> Result<(u64, u64), Why> {
    let look_at = |path: &Path| fs::symlink_metadata(path).map_err(|error| why(&error));
    let folder = look_at(root)?;
    look_at(&root.join(".git"))?;
    if !folder.is_dir() {
        return Err(Why::Gone);
    }
    Ok((folder.dev(), folder.ino()))
}

fn why(error: &std::io::Error) -> Why {
    match error.kind() {
        ErrorKind::PermissionDenied => Why::Closed,
        _ => Why::Gone,
    }
}

/// What came of looking at files that changed.
struct Found {
    real_work: bool,
    /// Folders in which nothing counts.
    apart: Vec<PathBuf>,
}

/// Whose a file or folder is.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Whose {
    /// This worktree's.
    Ours,
    /// A worktree or repository of its own.
    Another,
    /// A link, which git doesn't go through.
    Link,
}

fn judge(root: &Path, git: &Git, files: Vec<PathBuf>) -> Result<Found, Why> {
    let mut apart = Vec::new();
    let mut seen = HashMap::new();
    let mut ours = Vec::new();
    let mut folders = BTreeSet::new();
    for file in files {
        let whose = whose(root, &file, &mut seen);
        if let Whose::Another = whose.0 {
            apart.push(whose.1.to_owned());
        }
        if let Whose::Ours = whose.0 {
            let above = file.ancestors().skip(1);
            let above = above.filter(|above| above.file_name().is_some());
            folders.extend(above.map(Path::to_owned));
            ours.push(file);
        }
    }
    if ours.is_empty() {
        let real_work = false;
        return Ok(Found { real_work, apart });
    }
    // One odd name spoils the answer for all of them. Nothing is known then, but the next
    // change is looked at again.
    let unknown = |error, apart| match error {
        NoAnswer::Refused if git.answers() => Ok(Found {
            real_work: false,
            apart,
        }),
        _ => Err(Why::Git),
    };
    let by_rules = match git.ignored(By::Rules, &ours, &folders) {
        Ok(ignored) => ignored,
        Err(error) => return unknown(error, apart),
    };
    if !ours.iter().all(|file| by_rules.files.contains(file)) {
        let real_work = true;
        return Ok(Found { real_work, apart });
    }
    // Every one of them is ignored by a rule, but git may keep it all the same. A few
    // are enough to find out: once a folder is known in which nothing counts, no more
    // comes from there.
    let topmost = ours.iter().filter_map(|file| {
        let above = file.ancestors().skip(1);
        above
            .filter(|above| by_rules.folders.contains(*above))
            .last()
    });
    let topmost: BTreeSet<PathBuf> = topmost.map(Path::to_owned).collect();
    let folders = topmost.into_iter().take(FEW).collect();
    let few = &ours[..ours.len().min(FEW)];
    match git.ignored(By::RulesAndIndex, few, &folders) {
        Ok(ignored) => {
            apart.extend(ignored.folders);
            Ok(Found {
                real_work: !few.iter().all(|file| ignored.files.contains(file)),
                apart,
            })
        }
        Err(error) => unknown(error, apart),
    }
}

/// Whose a file is that changed, and at which folder or file that shows. What is above
/// it is looked at from the top down, once for all files of a batch.
fn whose<'a>(root: &Path, file: &'a Path, seen: &mut HashMap<PathBuf, Whose>) -> (Whose, &'a Path) {
    let mut way: Vec<&Path> = file.ancestors().collect();
    // Without the root itself.
    way.pop();
    for part in way.into_iter().rev() {
        let whose = *seen.entry(part.to_owned()).or_insert_with(|| {
            let path = root.join(part);
            if fs::symlink_metadata(path.join(".git")).is_ok() {
                Whose::Another
            } else if path.is_symlink() {
                Whose::Link
            } else {
                Whose::Ours
            }
        });
        // To make a link is work like any other. What is behind it is somewhere else.
        if whose == Whose::Another || (whose == Whose::Link && part != file) {
            return (whose, part);
        }
    }
    (Whose::Ours, file)
}

#[cfg(test)]
#[path = "watch_tests.rs"]
mod watch_tests;
