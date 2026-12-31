//! Files that change where an agent works show that it is busy, whatever program it
//! runs in. Each worktree where one works alone on what it has claimed is watched
//! from a thread of its own: its disk may never answer, and then nobody else waits.
//! The rounds only take what those threads have found, and are the only ones here
//! that touch the database.

use std::collections::{BTreeMap, BTreeSet, HashSet, VecDeque};
use std::ffi::OsString;
use std::fmt;
use std::fs;
use std::io::ErrorKind;
use std::mem;
use std::os::unix::fs::MetadataExt;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use nonlinear_core::{CoreError, Trouble};
use notify::event::{CreateKind, EventKindMask, RemoveKind};
use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use rustix::fs::statfs;
use rustix::io::Errno;
use rustix::process::{Resource, getrlimit};
use tokio::sync::Notify;

use crate::door::App;
use crate::git::Git;
use crate::jobs;
use crate::work::{Found, can_count, has_submodules, is_repository, judge};

/// How long is waited after the first of several changes. One save is often a few of
/// them, and a build is thousands.
const GATHERING: Duration = Duration::from_millis(200);
/// How many files that changed are kept at most until git is asked about them, in one
/// folder and in all. Of more than that only the folder is.
const IN_ONE_FOLDER: usize = 100;
const IN_ALL: usize = 5000;

/// How many files must stay free for connections, the database and everything else.
const SPARE: u64 = 160;
/// What macOS opens for each watch: every folder on the way to it, and this many more
/// at most. Its documentation says nothing about that, so it was counted.
const MORE: u64 = 6;

/// `MNT_LOCAL` in sys/mount.h: the disk belongs to this Mac.
#[cfg(target_os = "macos")]
const LOCAL: u32 = 0x1000;

/// How files are watched. Tests need other values.
#[derive(Debug, Clone)]
pub struct Watching {
    /// The program that knows what git ignores.
    pub git: PathBuf,
    /// How long it may take for one answer.
    pub patience: Duration,
    /// How long it may look, for all that changed since the last time, for files that it
    /// keeps although it ignores them.
    pub looks_up: Duration,
    /// The home folder, which is never watched.
    pub user: Option<PathBuf>,
    /// How often is looked where agents work and whether that is still there, and how
    /// much time is between two questions to git at least.
    pub look: Duration,
    /// How much time is between two signs of life from one worktree at least. Ten times
    /// as long usually passes until one that couldn't be watched is tried again.
    pub between: Duration,
    /// How long it is remembered that nothing counts in a folder. Not everything that
    /// changes that can be seen from here.
    pub remembered: Duration,
}

impl Default for Watching {
    fn default() -> Self {
        Watching {
            git: "git".into(),
            patience: Duration::from_secs(10),
            looks_up: Duration::from_secs(1),
            user: std::env::home_dir(),
            look: Duration::from_secs(5),
            between: Duration::from_secs(30),
            remembered: Duration::from_secs(10 * 60),
        }
    }
}

impl Watching {
    /// How long a thread may say nothing before its disk counts as one that doesn't
    /// answer. In between git may be asked by its rules, then again and again until
    /// `looks_up` is over, and at last whether it answers at all.
    fn late(&self) -> Duration {
        self.look * 3 + self.patience * 3 + self.looks_up
    }
}

/// Why a worktree isn't watched. The log says it, so there is no name or path in it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Why {
    Gone,
    Home,
    Own,
    Closed,
    Elsewhere,
    Git,
    Silent,
    System,
    WatchLimit,
    InstanceLimit,
    Overflow,
    Crash,
}

impl fmt::Display for Why {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            Why::Gone => "it isn't there any more, or is no git worktree any more",
            Why::Home => "it is the home folder or one above it, which are never watched",
            Why::Own => "Nonlinear itself writes to it all the time",
            Why::Closed => {
                "Nonlinear isn't allowed to look into it. If it is in Documents, on the Desktop \
                 or in iCloud Drive, allow it in System Settings under Privacy & Security, Files \
                 & Folders"
            }
            Why::Elsewhere => "it is on another computer's disk, where changes can go unseen",
            Why::Git => "git isn't there, takes too long, or can't say what it ignores in it",
            Why::Silent => "its disk doesn't answer",
            Why::System => {
                if cfg!(target_os = "macos") {
                    "macOS can't watch it"
                } else {
                    "the system can't watch it"
                }
            }
            Why::WatchLimit => {
                "the system's limit on watched folders was reached. Raise \
                 fs.inotify.max_user_watches to watch more"
            }
            Why::InstanceLimit => {
                "the system's limit on watchers was reached. Raise \
                 fs.inotify.max_user_instances to watch more at once"
            }
            Why::Overflow => "too many file changes came at once, so watching begins again",
            Why::Crash => "of a mistake in Nonlinear",
        })
    }
}

/// The worktrees that are watched, or that a thread is still busy with.
pub struct Watches {
    app: Arc<App>,
    all: BTreeMap<PathBuf, Watch>,
    /// If there wasn't room for all in the last round, whether that was said.
    left_out: Option<bool>,
}

impl Watches {
    pub fn new(app: Arc<App>) -> Watches {
        Watches {
            app,
            all: BTreeMap::new(),
            left_out: None,
        }
    }

    /// Looks where agents work now, notes what is watched, and passes on the signs of
    /// life. Waits for no disk but the data folder's. Gives back whether it worked.
    pub fn round(&mut self) -> bool {
        // The regular jobs find that out too, and the server stops.
        if !self.app.store.is_in_place() {
            return true;
        }
        // Nobody works in a backup, and a sign of life would change it.
        if self.app.is_only_looked_at() {
            return true;
        }
        let app = Arc::clone(&self.app);
        let name = "watching for changes of files";
        jobs::job(&app, name, Trouble::Watching, |app| self.look(app))
    }

    fn look(&mut self, app: &App) -> Result<(), CoreError> {
        let how = &app.settings.watching;
        let wanted = app.store.worktrees_to_watch();
        if let Err(error) = wanted.and_then(|wanted| self.keep(wanted)) {
            // Nobody passes on what changes for as long as this lasts, so nobody may count
            // on it. What went wrong first says more than whether that can be noted.
            let _ = app.store.note_watched(&[]);
            return Err(error);
        }
        let quiet = app.store.limits().quiet.try_into().unwrap_or(0);
        let quiet = Duration::from_millis(quiet);
        let (mut signs, mut watched) = (Vec::new(), Vec::new());
        for (worktree, watch) in &mut self.all {
            // The sign first: once there is one, nothing before it is unsure any more. Seen
            // the other way round, it could count with the longer limit.
            let sign = watch.has_a_sign(how);
            // In its first round one never counts, however quickly it was there: what happened
            // before it began was seen by nobody, and the database may still say otherwise.
            if !watch.is_new && watch.sees_all(how, quiet) {
                watched.push(worktree.clone());
            }
            if watch.finds_submodules() {
                app.settings.log.line(
                    "an agent's worktree has git submodules, and work in those isn't seen, so \
                     the agent may be quiet for longer",
                );
            }
            if sign {
                signs.push((worktree, watch));
            }
        }
        app.store.note_watched(&watched)?;
        for (worktree, watch) in signs {
            watch.passes_it_on(how, || app.store.note_change_in(worktree))?;
        }
        // Only now is the longer limit noted for what they didn't see.
        for watch in self.all.values_mut() {
            watch.is_new = false;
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
        self.left_out = match self.left_out {
            _ if kept.len() == all => None,
            // The system itself raises the limit when the first watch begins. So it is
            // said only if it stays so.
            Some(false) => {
                log.line(format!(
                    "no room to watch all the worktrees of agents. This Mac lets Nonlinear have \
                     {limit} files open"
                ));
                Some(true)
            }
            before => Some(before.is_some()),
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
            let shared = Arc::<Shared>::default();
            shared.leave_out(&own);
            let news = Arc::clone(&self.app.news);
            let watch = Watch::begin(&worktree, how.clone(), shared, news, before);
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
    thread: Option<JoinHandle<()>>,
    begun: Instant,
    /// When the watch was found to have failed, and why. Its thread may still be busy.
    ended: Option<(Instant, Why)>,
    /// What was last written down about this worktree.
    said: Option<Why>,
    /// How often in a row git failed before the watch began.
    missed: u8,
    /// How often in a row the system's event queue overflowed.
    overflows: u8,
    /// Whether it was written down that there are submodules.
    said_submodules: bool,
    passed_on: Option<Instant>,
    /// No round has noted yet that nobody saw what happened before it began.
    is_new: bool,
}

impl Watch {
    fn begin(
        worktree: &Path,
        how: Watching,
        shared: Arc<Shared>,
        news: Arc<Notify>,
        before: Option<&Watch>,
    ) -> Watch {
        let work = {
            let (worktree, shared) = (worktree.to_owned(), Arc::clone(&shared));
            move || {
                // Letting go of the watcher can wait for the system's own thread.
                // Tell the rounds why we stopped before that, even after a crash.
                let mut watcher = None;
                let run = || follow(&worktree, &how, &shared, &news, &mut watcher);
                if let Err(why) = catch_unwind(AssertUnwindSafe(run)).unwrap_or(Err(Why::Crash)) {
                    shared.state().failed.get_or_insert(why);
                }
                news.notify_one();
            }
        };
        let thread = thread::Builder::new().name("watch".into()).spawn(work);
        Watch {
            shared,
            ended: thread.is_err().then(|| (Instant::now(), Why::System)),
            thread: thread.ok(),
            begun: Instant::now(),
            said: before.and_then(|watch| watch.said),
            missed: before.map_or(0, |watch| watch.missed),
            overflows: before.map_or(0, |watch| watch.overflows),
            said_submodules: false,
            passed_on: None,
            is_new: true,
        }
    }

    fn stop(&mut self) {
        // If the folder is wanted again before this thread lets go, it starts afresh.
        self.missed = 0;
        self.overflows = 0;
        self.ended = None;
        self.said = None;
        self.shared.state().stop = true;
        self.shared.woken.notify_all();
    }

    /// Says why it has ended, unless that is known already or it was told to.
    fn has_ended(&mut self) -> Option<Why> {
        if let Some(thread) = self.thread.take_if(|thread| thread.is_finished())
            && thread.join().is_err()
        {
            self.shared.state().failed.get_or_insert(Why::Crash);
        }
        let state = self.shared.state();
        if state.stop {
            return None;
        }
        if self.ended.is_none() {
            let why = state.failed?;
            self.missed = if why == Why::Git && state.in_order.is_none() {
                self.missed.saturating_add(1)
            } else {
                0
            };
            self.overflows = if why == Why::Overflow {
                self.overflows.saturating_add(1)
            } else {
                0
            };
            self.ended = Some((Instant::now(), why));
        }
        // Or it had no thread from the start.
        let (_, why) = self.ended?;
        let new = self.said.replace(why) != Some(why);
        new.then_some(why)
    }

    /// The same for one that has had nothing to say for too long.
    fn is_silent(&mut self, how: &Watching) -> Option<Why> {
        let state = self.shared.state();
        let last = state.in_order.unwrap_or(self.begun);
        if state.stop || state.failed.is_some() || self.is_over() || last.elapsed() < how.late() {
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
    /// one that fails sets off a round, and that would never end. Nor does one come before
    /// the last sign was passed on, because the new watch knows nothing of it. And one that
    /// ended after this round had asked why stays for the next one: its thread is still there
    /// then, and only `has_ended` takes that away. Otherwise nobody would ever hear why.
    fn can_begin_again(&self, how: &Watching) -> bool {
        let is_time = |(at, why): (Instant, Why)| at.elapsed() >= self.pause(how, why);
        self.thread.is_none() && !self.owes_a_sign() && self.ended.is_none_or(is_time)
    }

    fn pause(&self, how: &Watching, why: Why) -> Duration {
        let usual = how.between * 10;
        // On a busy Mac the first question can take longer than git has to answer.
        // Give it a few early chances, then leave a broken repository alone for longer.
        // Repeated event overflows back off in the same way.
        let wait = match (why, self.missed, self.overflows) {
            (Why::Gone, _, _) => how.look,
            (Why::Git, 1, _) | (Why::Overflow, _, 1) => Duration::from_secs(5),
            (Why::Git, 2, _) | (Why::Overflow, _, 2) => Duration::from_secs(20),
            (Why::Git, 3, _) | (Why::Overflow, _, 3) => Duration::from_secs(60),
            _ => usual,
        };
        how.look.max(wait.min(usual))
    }

    /// Whether an agent can't have worked in here unseen, as far back as the shorter limit
    /// goes. Only then is that one enough. If macOS tells of a change many minutes late,
    /// nothing here notices that, and the claim can end too early.
    fn sees_all(&self, how: &Watching, quiet: Duration) -> bool {
        let runs = self.runs(how);
        let state = self.shared.state();
        runs && !state.submodules && state.unsure.is_none_or(|at| at.elapsed() >= quiet)
    }

    /// Whether a change would be noticed now.
    fn runs(&self, how: &Watching) -> bool {
        let state = self.shared.state();
        let in_order = state.in_order.is_some_and(|at| at.elapsed() < how.late());
        in_order && !state.stop && state.failed.is_none() && !self.is_over()
    }

    /// Whether there are submodules, the first time that it is so.
    fn finds_submodules(&mut self) -> bool {
        let new = !self.said_submodules && self.shared.state().submodules;
        self.said_submodules |= new;
        new
    }

    fn has_a_sign(&self, how: &Watching) -> bool {
        let is_time = self.passed_on.is_none_or(|at| at.elapsed() >= how.between);
        is_time && self.owes_a_sign()
    }

    /// Whether work was found that no round has passed on yet. It was work, also if the
    /// watch has ended since. But one that was told to stop doesn't know any more whose.
    fn owes_a_sign(&self) -> bool {
        let state = self.shared.state();
        state.sign && !state.stop
    }

    /// Has the sign noted. It goes first: what changes while that is saved can be later than
    /// the time that is noted, so it has to become a sign of its own.
    fn passes_it_on(
        &mut self,
        how: &Watching,
        note: impl FnOnce() -> Result<(), CoreError>,
    ) -> Result<(), CoreError> {
        self.shared.state().sign = false;
        let owed = Owed(&self.shared);
        note()?;
        mem::forget(owed);
        self.passed_on = Some(Instant::now());
        // All is well again, so the next trouble is a new one.
        if self.runs(how) {
            self.said = None;
            self.overflows = 0;
        }
        Ok(())
    }
}

/// Puts back a sign that couldn't be noted, when this goes.
struct Owed<'a>(&'a Shared);

impl Drop for Owed<'_> {
    fn drop(&mut self) {
        self.0.state().sign = true;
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
    /// It has submodules. What changes in those doesn't count, although it can be the
    /// agent's work.
    submodules: bool,
    /// Something happened to the worktree itself.
    look: bool,
    /// The first reason the watch failed, even while the system is letting go of it.
    failed: Option<Why>,
    /// Files that have changed since git was last asked, by folder.
    changed: BTreeMap<PathBuf, BTreeSet<OsString>>,
    /// How many those are, and when the first one came.
    count: usize,
    first: Option<Instant>,
    /// New folders reported on Linux, each with the time its event came, scanned once
    /// after the gathering pause so files written before a new watch was in place aren't
    /// missed.
    folders: BTreeMap<PathBuf, Instant>,
    /// Folders in which something else changed since then, and nobody knows what.
    missed: BTreeSet<PathBuf>,
    /// When that could have been work, if nothing has shown since that the agent is there.
    unsure: Option<Instant>,
    /// Folders in which nothing counts, because git ignores them or because they are
    /// worktrees of their own. So a build costs next to nothing.
    apart: HashSet<PathBuf>,
    /// Folders that Nonlinear itself writes to. Those in the worktree don't count. One
    /// around it says nothing about what changes in here.
    own: Vec<PathBuf>,
    /// There was real work that no round has passed on yet. Until then nothing more has
    /// to be known.
    sign: bool,
}

impl Shared {
    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn is_in_order(&self, submodules: bool) {
        let mut state = self.state();
        state.submodules = submodules;
        state.in_order = Some(Instant::now());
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
        self.note_event(root, event, cfg!(target_os = "linux"));
    }

    fn note_event(&self, root: &Path, event: &Event, scan_new_folders: bool) {
        // Then some were left out, and all that it names is the folder they were in.
        let missed = event.need_rescan();
        let new_folder =
            scan_new_folders && matches!(event.kind, EventKind::Create(CreateKind::Folder));
        // Git knows no folders, only the files in them. On Linux inotify can miss files
        // written into a brand-new folder before a watch is in place, so new folders are
        // scanned once after the gathering pause.
        let folder = matches!(
            event.kind,
            EventKind::Create(CreateKind::Folder) | EventKind::Remove(RemoveKind::Folder)
        ) && !new_folder;
        let mut state = self.state();
        // Linux emits `Q_OVERFLOW` with `Flag::Rescan` and no path when its event queue
        // overflows. New folders created while events were lost have no watch, so note
        // the whole worktree as missed and begin watching anew.
        if missed && event.paths.is_empty() {
            state.miss(Path::new(""));
            if state.first.is_none() {
                state.first = Some(Instant::now());
            }
            state.failed.get_or_insert(Why::Overflow);
            state.look = true;
            self.woken.notify_all();
            return;
        }
        let was_idle = state.first.is_none() && state.folders.is_empty();
        let now = Instant::now();
        for path in &event.paths {
            let inside = match path.strip_prefix(root) {
                Ok(inside) => inside,
                // That folder can also be one around the worktree.
                Err(_) if missed => Path::new(""),
                Err(_) => continue,
            };
            if inside == Path::new("") && !missed {
                state.look = true;
                self.woken.notify_all();
                continue;
            }
            let own = |own: &PathBuf| own.starts_with(root) && path.starts_with(own);
            let known = state.sign
                || folder
                || !can_count(inside)
                || state.own.iter().any(own)
                || state.is_apart(inside);
            if known {
                continue;
            }
            if missed {
                state.miss(inside);
                if state.first.is_none() {
                    state.first = Some(now);
                }
            } else if new_folder {
                state.keep_folder(inside, now);
            } else {
                state.keep(inside);
                if state.first.is_none() {
                    state.first = Some(now);
                }
            }
        }
        if was_idle && (state.first.is_some() || !state.folders.is_empty()) {
            self.woken.notify_all();
        }
    }

    fn note_error(&self, error: &notify::Error) {
        self.note_error_for(error, cfg!(target_os = "linux"));
    }

    fn note_error_for(&self, error: &notify::Error, is_linux: bool) {
        let mut state = self.state();
        let why = watch_error_for(error, is_linux);
        if matches!(why, Why::WatchLimit | Why::InstanceLimit) {
            state.failed.get_or_insert(why);
        }
        state.look = true;
        self.woken.notify_all();
    }

    /// Waits until there is something to do, and gives back what changed, if anything did.
    /// Nothing once it is told to stop.
    fn wait(&self, how: &Watching, not_before: Instant) -> Option<Batch> {
        let next_look = Instant::now() + how.look;
        let mut state = self.state();
        loop {
            if state.stop {
                return None;
            }
            let now = Instant::now();
            let files_due = state.first.map(|first| not_before.max(first + GATHERING));
            let folder_due = state
                .earliest_folder()
                .map(|first| not_before.max(first + GATHERING));
            let due = match (files_due, folder_due) {
                (Some(a), Some(b)) => Some(a.min(b)),
                (a, b) => a.or(b),
            };
            if due.is_some_and(|due| due <= now) {
                return Some(state.take_ready(now));
            }
            if state.look || next_look <= now {
                state.look = false;
                return Some(Batch::default());
            }
            let until = due.map_or(next_look, |due| due.min(next_look));
            let woken = self.woken.wait_timeout(state, until - now);
            state = woken.unwrap_or_else(PoisonError::into_inner).0;
        }
    }
}

impl State {
    /// Keeps a file that changed, or at least that there was one more in its folder.
    fn keep(&mut self, file: &Path) {
        let (Some(folder), Some(name)) = (file.parent(), file.file_name()) else {
            return;
        };
        let there = self.changed.get(folder);
        if there.is_some_and(|there| there.contains(name)) {
            return;
        }
        if self.count >= IN_ALL || there.is_some_and(|there| there.len() >= IN_ONE_FOLDER) {
            self.miss(folder);
            return;
        }
        let there = self.changed.entry(folder.to_owned()).or_default();
        there.insert(name.to_owned());
        self.count += 1;
    }

    fn keep_folder(&mut self, folder: &Path, at: Instant) {
        if self.folders.contains_key(folder) {
            return;
        }
        if self.folders.len() >= IN_ALL {
            self.miss(folder);
            if self.first.is_none() {
                self.first = Some(at);
            }
            return;
        }
        self.folders.insert(folder.to_owned(), at);
    }

    fn earliest_folder(&self) -> Option<Instant> {
        self.folders.values().copied().min()
    }

    fn miss(&mut self, folder: &Path) {
        miss_into(&mut self.missed, folder);
    }

    fn take_ready(&mut self, now: Instant) -> Batch {
        let mut ready = BTreeSet::new();
        self.folders.retain(|folder, at| {
            if now.saturating_duration_since(*at) >= GATHERING {
                ready.insert(folder.clone());
                false
            } else {
                true
            }
        });
        (self.count, self.first) = (0, None);
        let changed = mem::take(&mut self.changed);
        let files = changed.into_iter().flat_map(|(folder, names)| {
            let join = move |name| folder.join(name);
            names.into_iter().map(join)
        });
        Batch {
            files: files.collect(),
            missed: mem::take(&mut self.missed),
            folders: ready,
        }
    }

    #[cfg(test)]
    fn take(&mut self) -> Batch {
        (self.count, self.first) = (0, None);
        let changed = mem::take(&mut self.changed);
        let files = changed.into_iter().flat_map(|(folder, names)| {
            let join = move |name| folder.join(name);
            names.into_iter().map(join)
        });
        Batch {
            files: files.collect(),
            missed: mem::take(&mut self.missed),
            folders: mem::take(&mut self.folders).into_keys().collect(),
        }
    }

    /// Whether it is known that nothing counts in there.
    fn is_apart(&self, path: &Path) -> bool {
        path.ancestors().any(|above| self.apart.contains(above))
    }

    /// Takes in what came of looking at a batch.
    fn learn(&mut self, found: Found, missed: &BTreeSet<PathBuf>) {
        self.apart.extend(found.apart);
        if found.real_work {
            (self.sign, self.unsure) = (true, None);
        } else if found.unclear || !missed.iter().all(|folder| self.is_apart(folder)) {
            self.unsure = Some(Instant::now());
        }
    }
}

/// What changed since git was last asked.
#[derive(Debug, Default, PartialEq, Eq)]
struct Batch {
    files: Vec<PathBuf>,
    /// Folders in which something else changed.
    missed: BTreeSet<PathBuf>,
    /// New folders to inspect once on Linux for files written before their watch began.
    folders: BTreeSet<PathBuf>,
}

fn miss_into(missed: &mut BTreeSet<PathBuf>, folder: &Path) {
    // With so many of them it isn't kept any more where it was.
    let too_many = missed.len() >= IN_ALL;
    let folder = if too_many { Path::new("") } else { folder };
    if !missed.contains(folder) {
        missed.insert(folder.to_owned());
    }
}

fn miss_top(missed: &mut BTreeSet<PathBuf>, top: &Path) {
    missed.retain(|one| !one.starts_with(top) || one == top);
    miss_into(missed, top);
}

/// Whether any folder from `root` down to `rel` (inclusive) is a symbolic link or another
/// git repository, so scanning never crosses out of this worktree.
fn crosses_boundary(root: &Path, rel: &Path) -> Result<bool, ErrorKind> {
    let mut cur = root.to_path_buf();
    for part in rel.components() {
        cur.push(part);
        let meta = fs::symlink_metadata(&cur).map_err(|error| error.kind())?;
        if meta.file_type().is_symlink() || !meta.is_dir() || is_repository(&cur) {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Scans any new folders in `batch` and clears cached ignored folders if a `.gitignore` was
/// found among them.
fn scan_batch_folders(root: &Path, batch: &mut Batch, shared: &Shared) -> bool {
    if batch.folders.is_empty() {
        return false;
    }
    let (own, apart) = {
        let state = shared.state();
        (state.own.clone(), state.apart.clone())
    };
    scan_new_folders(root, batch, &own, &apart);
    if batch.files.iter().any(|file| file.ends_with(".gitignore")) {
        shared.state().apart.clear();
        return true;
    }
    false
}

/// Walks newly created folders once on Linux after the gathering pause so files written
/// before a new watch was in place still count. Never follows symlinks (neither as the new
/// folder nor above it), skips ignored and own folders and nested repositories, and stays
/// within the same bounds as `State::keep`.
fn scan_new_folders(root: &Path, batch: &mut Batch, own: &[PathBuf], apart: &HashSet<PathBuf>) {
    let folders = mem::take(&mut batch.folders);
    if folders.is_empty() {
        return;
    }
    let is_apart = |path: &Path| path.ancestors().any(|above| apart.contains(above));
    let is_own = |abs: &Path| {
        own.iter()
            .any(|own| own.starts_with(root) && abs.starts_with(own))
    };
    // `BTreeSet` orders ancestors before descendants, so keep only the highest new folders.
    // Each entry pairs the directory to inspect with its topmost new folder.
    let mut queue: VecDeque<(PathBuf, PathBuf)> = VecDeque::new();
    for folder in folders {
        if !queue.iter().any(|(above, _)| folder.starts_with(above)) {
            queue.push_back((folder.clone(), folder));
        }
    }
    let mut seen: HashSet<PathBuf> = batch.files.iter().cloned().collect();
    let mut total = seen.len();
    let mut dirs_left = IN_ALL;
    while let Some((rel_dir, top)) = queue.pop_front() {
        if !can_count(&rel_dir) || is_apart(&rel_dir) {
            continue;
        }
        let abs_dir = root.join(&rel_dir);
        if is_own(&abs_dir) {
            continue;
        }
        if rel_dir == top {
            match crosses_boundary(root, &rel_dir) {
                Ok(true) | Err(ErrorKind::NotFound) => continue,
                Ok(false) => {}
                Err(_) => {
                    miss_into(&mut batch.missed, &top);
                    continue;
                }
            }
        } else {
            let meta = match fs::symlink_metadata(&abs_dir) {
                Ok(meta) => meta,
                Err(error) if error.kind() == ErrorKind::NotFound => continue,
                Err(_) => {
                    miss_into(&mut batch.missed, &rel_dir);
                    continue;
                }
            };
            if !meta.is_dir() || is_repository(&abs_dir) {
                continue;
            }
        }
        if dirs_left == 0 {
            miss_top(&mut batch.missed, &top);
            for (_, rest_top) in queue {
                miss_top(&mut batch.missed, &rest_top);
            }
            return;
        }
        dirs_left -= 1;
        let entries = match fs::read_dir(&abs_dir) {
            Ok(entries) => entries,
            Err(error) if error.kind() == ErrorKind::NotFound => continue,
            Err(_) => {
                miss_into(&mut batch.missed, &rel_dir);
                continue;
            }
        };
        let mut in_this_dir = 0usize;
        for entry in entries {
            let Ok(entry) = entry else {
                miss_into(&mut batch.missed, &rel_dir);
                break;
            };
            let rel = rel_dir.join(entry.file_name());
            if !can_count(&rel) || is_apart(&rel) {
                continue;
            }
            let abs = entry.path();
            if is_own(&abs) {
                continue;
            }
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_dir() {
                queue.push_back((rel, top.clone()));
                continue;
            }
            if seen.contains(&rel) {
                continue;
            }
            if total >= IN_ALL {
                miss_top(&mut batch.missed, &top);
                for (_, rest_top) in queue {
                    miss_top(&mut batch.missed, &rest_top);
                }
                return;
            }
            if in_this_dir >= IN_ONE_FOLDER {
                miss_into(&mut batch.missed, &rel_dir);
                continue;
            }
            seen.insert(rel.clone());
            batch.files.push(rel);
            in_this_dir += 1;
            total += 1;
        }
    }
}

/// Watches one worktree until it is told to stop, or can't any longer. Everything that
/// waits for its disk happens in here.
fn follow(
    root: &Path,
    how: &Watching,
    shared: &Arc<Shared>,
    news: &Notify,
    watcher: &mut Option<RecommendedWatcher>,
) -> Result<(), Why> {
    let place = Placed::look_up(root, how.user.as_deref())?;
    // There every sign of life would be the next change.
    if shared.state().own.iter().any(|own| own == root) {
        return Err(Why::Own);
    }
    watcher
        .insert(new_watcher(root, shared)?)
        .watch(root, RecursiveMode::Recursive)
        .map_err(|e| watch_error(&e))?;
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
    shared.is_in_order(has_submodules(root));
    news.notify_one();

    let mut not_before = Instant::now();
    let mut forget = Instant::now() + how.remembered;
    while let Some(mut batch) = shared.wait(how, not_before) {
        if let Some(why) = shared.state().failed {
            return Err(why);
        }
        // Not every drive that goes away says so.
        place.is_still_there()?;
        // Also when no file has come in: what changes in such a folder isn't even kept, and
        // an agent may work in there alone.
        let rules = batch.files.iter().any(|file| file.ends_with(".gitignore"));
        if rules || Instant::now() >= forget {
            shared.state().apart.clear();
            forget = Instant::now() + how.remembered;
        }
        if scan_batch_folders(root, &mut batch, shared) {
            forget = Instant::now() + how.remembered;
        }
        if !batch.files.is_empty() || !batch.missed.is_empty() {
            let found = judge(root, &git, batch.files, how.looks_up);
            let found = found.map_err(|_| Why::Git)?;
            let real_work = found.real_work;
            shared.state().learn(found, &batch.missed);
            if real_work {
                news.notify_one();
            }
            not_before = Instant::now() + how.look;
        }
        shared.is_in_order(has_submodules(root));
    }
    Ok(())
}

pub(crate) fn watch_config() -> Config {
    let kinds = EventKindMask::CREATE
        | EventKindMask::REMOVE
        | EventKindMask::MODIFY_DATA
        | EventKindMask::MODIFY_NAME;
    Config::default()
        .with_event_kinds(kinds)
        .with_fsevent_latency(GATHERING)
        // On Linux inotify follows symlinks by default, which would watch outside
        // folders such as shared node_modules and exhaust inotify watch limits.
        // macOS FSEvents ignores this setting.
        .with_follow_symlinks(false)
}

/// Makes a watcher for a folder and everything in it.
///
/// Changes of what is only known about a file don't count, such as when it was last
/// looked at. macOS often says so together with a change of the file itself, if that
/// was a moment ago. Then it can't be told apart.
fn new_watcher(root: &Path, shared: &Arc<Shared>) -> Result<RecommendedWatcher, Why> {
    let config = watch_config();
    let (shared, inside) = (Arc::clone(shared), root.to_owned());
    let take_in = move |event: notify::Result<Event>| match event {
        Ok(event) => shared.note(&inside, &event),
        Err(error) => shared.note_error(&error),
    };
    RecommendedWatcher::new(take_in, config).map_err(|e| watch_error(&e))
}

fn watch_error(error: &notify::Error) -> Why {
    watch_error_for(error, cfg!(target_os = "linux"))
}

fn watch_error_for(error: &notify::Error, is_linux: bool) -> Why {
    if !is_linux {
        return Why::System;
    }
    match &error.kind {
        notify::ErrorKind::MaxFilesWatch => Why::WatchLimit,
        notify::ErrorKind::Io(io) if Errno::from_io_error(io) == Some(Errno::MFILE) => {
            Why::InstanceLimit
        }
        _ => Why::System,
    }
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
        if !is_local_disk(&disk) {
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

/// Whether a disk belongs to this computer, so file watching sees every change on it.
#[cfg(target_os = "macos")]
fn is_local_disk(disk: &rustix::fs::StatFs) -> bool {
    disk.f_flags & LOCAL != 0
}

#[cfg(target_os = "linux")]
fn is_local_disk(disk: &rustix::fs::StatFs) -> bool {
    u64::try_from(disk.f_type).is_ok_and(is_local_linux)
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn is_local_disk(_disk: &rustix::fs::StatFs) -> bool {
    false
}

/// Whether a Linux disk type (`f_type` in `statfs`, constants from `linux/magic.h`) is a
/// local disk where inotify hears changes. Network, cluster and FUSE mounts are refused
/// because remote changes aren't seen or reads can hang.
#[cfg(any(target_os = "linux", test))]
fn is_local_linux(kind: u64) -> bool {
    !matches!(
        kind,
        0x0000_6969 // NFS_SUPER_MAGIC
            | 0x0000_517b // SMB_SUPER_MAGIC
            | 0xfe53_4d42 // SMB2_SUPER_MAGIC
            | 0xff53_4d42 // CIFS_SUPER_MAGIC
            | 0x0000_564c // NCP_SUPER_MAGIC
            | 0x7375_7245 // CODA_SUPER_MAGIC
            | 0x5346_414f // AFS_SUPER_MAGIC
            | 0x6b41_4653 // AFS_FS_MAGIC
            | 0x0102_1997 // V9FS_MAGIC
            | 0x00c3_6400 // CEPH_SUPER_MAGIC
            | 0x7461_636f // OCFS2_SUPER_MAGIC
            | 0x0116_1970 // GFS2_MAGIC
            | 0x0bd0_0bd0 // LUSTRE
            | 0x6573_5546 // FUSE_SUPER_MAGIC
            | 0x6573_5543 // FUSE_CTL_SUPER_MAGIC
            | 0x786f_4256 // VBOXSF_SUPER_MAGIC
            | 0xbacb_acbc // VMHGFS_MAGIC
    )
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

#[cfg(test)]
#[path = "watch_tests.rs"]
mod watch_tests;
