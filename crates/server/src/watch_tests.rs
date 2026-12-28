//! What a watch makes of what the system tells it, without waiting for the system.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::Permissions;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::process::Command;
use std::sync::mpsc;

use nonlinear_core::testing::{TestClock, owner_ctx};
use nonlinear_core::{Actor, Clock, Ctx, Home, Limits, QUIET, QUIET_UNSEEN, SignOn, Store};
use notify::event::{DataChange, Flag, ModifyKind};
use serde_json::json;
use tempfile::TempDir;

use super::*;
use crate::door::Settings;
use crate::log::Log;

const ROOT: &str = "/a/tree";
/// Long enough for any computer, and never waited for when all is well.
const LONG: Duration = Duration::from_secs(60);

fn changed(name: &str) -> Event {
    let kind = EventKind::Modify(ModifyKind::Data(DataChange::Content));
    Event::new(kind).add_path(Path::new(ROOT).join(name))
}

fn quick() -> Watching {
    Watching {
        look: Duration::from_millis(20),
        ..Watching::default()
    }
}

/// The files that git would be asked about after a watch was told of these.
fn left(shared: &Shared, events: &[Event]) -> Vec<String> {
    for event in events {
        shared.note(Path::new(ROOT), event);
    }
    let batch = shared.state().take();
    let names = batch
        .files
        .into_iter()
        .map(|file| file.to_str().unwrap().into());
    names.collect()
}

#[test]
fn only_files_that_can_count_are_kept() {
    let shared = Shared::default();
    shared.leave_out(&["/a".into(), "/a/tree/data".into()]);
    shared.state().apart.insert("target".into());
    shared.state().apart.insert("packages/one/dist".into());
    let mut kept = [
        "src/main.rs",
        "git",
        ".gitignore",
        ".github/ci.yml",
        "targets/x",
        "packages/one/src/x",
        "database",
    ];
    let others = [
        ".git/index",
        ".git",
        "vendor/lib/.git/HEAD",
        ".DS_Store",
        "src/.DS_Store",
        "src/._main.rs",
        "src/.non-save-abc123",
        "target/debug/x",
        "target",
        "packages/one/dist/a/b/c",
        "data/nonlinear.db-wal",
        "data",
        // A second time is no other file.
        "src/main.rs",
    ];
    let all: Vec<Event> = kept
        .iter()
        .chain(&others)
        .map(|name| changed(name))
        .collect();
    let mut found = left(&shared, &all);
    found.sort_unstable();
    kept.sort_unstable();
    assert_eq!(found, kept);

    // Folders by themselves, and somewhere else.
    let of = |kind| Event::new(kind).add_path(Path::new(ROOT).join("src/x"));
    let nothing = [
        of(EventKind::Create(CreateKind::Folder)),
        of(EventKind::Remove(RemoveKind::Folder)),
        Event::new(EventKind::Any).add_path("/a/tree-2/x".into()),
    ];
    assert_eq!(left(&shared, &nothing), [] as [&str; 0]);
    assert!(!shared.state().look);
}

#[test]
fn a_flood_is_kept_within_bounds_and_hides_no_other_folder() {
    let shared = Shared::default();
    for number in 0..10_000 {
        shared.note(Path::new(ROOT), &changed(&format!("build/{number}.o")));
    }
    assert_eq!(shared.state().missed, [PathBuf::from("build")].into());
    let kept = left(&shared, &[changed("src/main.rs")]);
    assert_eq!(kept.len(), IN_ONE_FOLDER + 1);
    assert!(kept.contains(&"src/main.rs".to_owned()));
    for number in 0..3 * IN_ALL {
        shared.note(Path::new(ROOT), &changed(&format!("build/{number}/x.o")));
    }
    // Where it was isn't kept for ever either, but that there was something.
    let missed = shared.state().missed.clone();
    assert!(missed.len() == IN_ALL + 1 && missed.contains(Path::new("")));
    assert_eq!(left(&shared, &[]).len(), IN_ALL);
    assert_eq!(shared.state().take(), Batch::default());
    // Once there is a sign to pass on, nothing more has to be known.
    shared.state().sign = true;
    assert_eq!(left(&shared, &[changed("src/main.rs")]), [] as [&str; 0]);
    shared.state().sign = false;
    assert_eq!(left(&shared, &[changed("src/main.rs")]), ["src/main.rs"]);
}

#[test]
fn a_watch_waits_for_more_and_no_longer_than_it_has_to() {
    let shared = Shared::default();
    let how = quick();
    // With nothing to do it only looks whether all is well.
    let now = Instant::now();
    assert_eq!(shared.wait(&how, now), Some(Batch::default()));
    // Not right after a question, though it still looks in between.
    shared.note(Path::new(ROOT), &changed("a"));
    let not_before = Instant::now() + 2 * GATHERING;
    let mut looks = 0;
    let batch = loop {
        match shared.wait(&how, not_before) {
            Some(batch) if batch == Batch::default() => looks += 1,
            batch => break batch.unwrap(),
        }
    };
    assert!(Instant::now() >= not_before && looks > 0);
    assert_eq!(batch.files, [Path::new("a")]);
    // What happens to the worktree itself is looked at at once.
    let slow = Watching {
        look: Duration::from_secs(1000),
        ..quick()
    };
    let itself = Event::new(EventKind::Remove(RemoveKind::Any)).add_path(ROOT.into());
    shared.note(Path::new(ROOT), &itself);
    assert_eq!(shared.wait(&slow, now), Some(Batch::default()));
    // And it stops when it is told to, also while it waits.
    thread::scope(|both| {
        let waits = both.spawn(|| shared.wait(&slow, now));
        shared.state().stop = true;
        shared.woken.notify_all();
        assert_eq!(waits.join().unwrap(), None);
    });
}

/// A watch as the rounds see it. Its thread ends when the sender goes.
fn watch_that(ends: Result<(), Why>) -> (Watch, mpsc::Sender<()>) {
    let (go_on, wait) = mpsc::channel::<()>();
    let thread = thread::spawn(move || {
        let _ = wait.recv();
        ends
    });
    let watch = Watch {
        shared: Arc::default(),
        thread: Some(thread),
        begun: Instant::now(),
        ended: None,
        said: None,
        missed: 0,
        said_submodules: false,
        passed_on: None,
        is_new: false,
    };
    (watch, go_on)
}

/// The time of a sign is taken before it is saved, and a busy disk can take long for that.
/// So what changes meanwhile is later than the sign, and has to become one of its own.
#[test]
fn what_changes_while_a_sign_is_noted_is_not_lost() {
    let how = quick();
    let (mut watch, _go_on) = watch_that(Ok(()));
    let shared = Arc::clone(&watch.shared);
    shared.state().sign = true;
    let noted = watch.passes_it_on(&how, || {
        shared.note(Path::new(ROOT), &changed("src/main.rs"));
        Ok(())
    });
    noted.unwrap();
    assert!(!watch.owes_a_sign());
    let batch = shared.state().take();
    assert_eq!(batch.files, [Path::new("src/main.rs")]);
}

/// A sign that couldn't be noted is still owed, whatever went wrong.
#[test]
fn a_sign_that_could_not_be_noted_is_tried_again() {
    let how = quick();
    let (mut watch, _go_on) = watch_that(Ok(()));
    watch.shared.state().sign = true;
    let noted = watch.passes_it_on(&how, || Err(CoreError::Stopping));
    assert!(noted.is_err() && watch.has_a_sign(&how));
    let crash = AssertUnwindSafe(|| watch.passes_it_on(&how, || panic!("on purpose")));
    assert!(catch_unwind(crash).is_err());
    assert!(watch.has_a_sign(&how));
}

fn wait_for_the_end(watch: &Watch) {
    while !watch.is_over() {
        thread::yield_now();
    }
}

#[test]
fn a_disk_that_does_not_answer_is_no_watch() {
    let how = Watching {
        patience: Duration::from_secs(1),
        ..quick()
    };
    let (mut watch, _go_on) = watch_that(Ok(()));
    assert!(!watch.runs(&how), "it hasn't begun");
    watch.shared.state().in_order = Some(Instant::now());
    watch.shared.state().sign = true;
    assert!(watch.runs(&how) && watch.has_a_sign(&how));
    assert_eq!(watch.is_silent(&how), None);
    // Since then its thread waits for the disk.
    let long_ago = Instant::now().checked_sub(how.late());
    watch.shared.state().in_order = Some(long_ago.unwrap());
    assert!(!watch.runs(&how));
    // What it had found before is still so.
    assert!(watch.has_a_sign(&how));
    assert_eq!(watch.is_silent(&how), Some(Why::Silent));
    assert_eq!(watch.is_silent(&how), None, "it is said once");
    // Nor is a second one started, which would only wait too.
    watch.stop();
    assert!(!watch.is_over() && !watch.can_begin_again(&how));
    // Whose sign it would be isn't known any more then.
    assert!(!watch.has_a_sign(&how));
}

#[test]
fn git_gets_another_chance_soon_on_a_new_worktree() {
    let how = Watching::default();
    let mut missed = 0;
    for seconds in [5, 20, 60, 300, 300] {
        let (mut watch, go_on) = watch_that(Err(Why::Git));
        watch.missed = missed;
        drop(go_on);
        wait_for_the_end(&watch);
        assert_eq!(watch.has_ended(), Some(Why::Git));
        assert_eq!(watch.pause(&how, Why::Git), Duration::from_secs(seconds));
        missed = watch.missed;
    }
}

#[test]
fn a_stopped_watch_leaves_no_old_git_failures_for_the_next_one() {
    let how = Watching::default();
    let (mut watch, go_on) = watch_that(Ok(()));
    watch.missed = 1;
    watch.shared.is_in_order(false);
    watch.stop();
    drop(go_on);
    wait_for_the_end(&watch);
    assert_eq!(watch.has_ended(), None);
    assert!(watch.can_begin_again(&how));

    let (mut again, go_on) = watch_that(Err(Why::Git));
    again.missed = watch.missed;
    drop(go_on);
    wait_for_the_end(&again);
    assert_eq!(again.has_ended(), Some(Why::Git));
    assert_eq!(again.pause(&how, Why::Git), Duration::from_secs(5));
}

#[test]
fn why_a_watch_ended_is_said_once_and_decides_when_it_is_tried_again() {
    // Neither pause is over while this runs, or both are.
    let how = Watching {
        look: Duration::from_secs(1000),
        ..quick()
    };
    let soon = Watching {
        look: Duration::ZERO,
        ..quick()
    };
    let at_last = Watching {
        between: Duration::ZERO,
        ..soon.clone()
    };
    for (ends, says, soon_enough) in [
        (Ok(()), None, true),
        (Err(Why::Gone), Some(Why::Gone), true),
        (Err(Why::Git), Some(Why::Git), false),
        (Err(Why::Closed), Some(Why::Closed), false),
    ] {
        let (mut watch, go_on) = watch_that(ends);
        watch.shared.state().in_order = Some(Instant::now());
        assert_eq!(watch.has_ended(), None);
        drop(go_on);
        wait_for_the_end(&watch);
        assert!(!watch.runs(&how));
        assert_eq!(watch.has_ended(), says);
        assert_eq!(watch.has_ended(), None);
        // One that was told to stop has nothing to wait for.
        assert_eq!(watch.can_begin_again(&how), says.is_none(), "{ends:?}");
        assert_eq!(watch.can_begin_again(&soon), soon_enough, "{ends:?}");
        assert!(watch.can_begin_again(&at_last));
        // The same again is nothing new.
        let (mut again, go_on) = watch_that(ends);
        again.said = watch.said;
        drop(go_on);
        wait_for_the_end(&again);
        assert_eq!(again.has_ended(), None);
    }
}

/// As it is when macOS gives no thread for it.
#[test]
fn a_watch_that_could_not_even_begin_says_so_once() {
    let how = quick();
    let mut watch = Watch {
        thread: None,
        ended: Some((Instant::now(), Why::System)),
        ..watch_that(Ok(())).0
    };
    assert_eq!(watch.has_ended(), Some(Why::System));
    assert_eq!(watch.has_ended(), None);
    assert_eq!(watch.is_silent(&how), None);
    assert!(!watch.runs(&how) && !watch.can_begin_again(&how));
}

#[test]
fn a_folder_is_only_watched_if_all_of_it_can_be_seen() {
    let dir = TempDir::new().unwrap();
    let top = dir.path().canonicalize().unwrap();
    let home = top.join("home");
    let tree = home.join("tree");
    for folder in [&top, &home, &tree] {
        fs::create_dir_all(folder.join(".git")).unwrap();
    }
    let look_up = |root: &Path| Placed::look_up(root, Some(&home)).map(|placed| placed.number);
    let found = look_up(&tree).unwrap();
    for never in [home.as_path(), &top, Path::new("/")] {
        assert_eq!(look_up(never), Err(Why::Home), "{never:?}");
    }
    assert_eq!(look_up(&top.join("nowhere")), Err(Why::Gone));
    assert_eq!(look_up(&tree.join(".git")), Err(Why::Gone));
    // A link isn't the folder that it leads to.
    let link = home.join("link");
    symlink(&tree, &link).unwrap();
    assert_eq!(look_up(&link), Err(Why::Gone));
    // As macOS does it with a folder that a program may not look into.
    let mode = |mode| fs::set_permissions(&tree, Permissions::from_mode(mode)).unwrap();
    mode(0o100);
    let closed = look_up(&tree);
    mode(0o700);
    assert_eq!(closed, Err(Why::Closed));
    assert_eq!(look_up(&tree), Ok(found));
}

/// An agent at work in a real worktree, watched by rounds that the test makes itself. What
/// the system says can be put in between. It says nothing by itself in a sandbox, so these
/// tests need to run outside of one.
struct Bench {
    watches: Watches,
    store: Arc<Store>,
    clock: Arc<TestClock>,
    session: String,
    /// What was written down.
    lines: Arc<Mutex<Vec<String>>>,
    tree: PathBuf,
    // Last, so that everything else lets go of it first.
    _dir: TempDir,
}

impl Bench {
    fn new(quiet: i64, change: impl FnOnce(&mut Watching)) -> Bench {
        let dir = TempDir::new().unwrap();
        let top = dir.path().canonicalize().unwrap();
        let tree = top.join("tree");
        fs::create_dir(&tree).unwrap();
        fs::write(tree.join(".gitignore"), "/target/\n*.log\n").unwrap();
        git(&tree, &["init", "-q"]);

        let clock = Arc::new(TestClock::new());
        let limits = Limits {
            quiet,
            ..Limits::default()
        };
        let home = Home::open(&top.join("data")).unwrap();
        let store = Store::open_with_limits(home, clock.clone(), limits).unwrap();
        let store = Arc::new(store);
        store.add_team(&owner_ctx(), "TST", "Test").unwrap();
        let new = serde_json::from_value(json!({ "name": "agent-a", "family": "one" }));
        let (crew, _) = store.add_crew(&owner_ctx(), new.unwrap()).unwrap();
        let ctx = |session| Ctx {
            actor: Actor::Crew(crew),
            session,
            request_id: None,
        };
        let on = SignOn {
            program: "test".into(),
            folder: tree.clone(),
            worktree: Some(tree.clone()),
            external_id: None,
            hooked: false,
            wrapped: false,
            take_over: false,
        };
        let session = store.sign_on(&ctx(None), on).unwrap();
        let new = serde_json::from_value(json!({ "title": "one" })).unwrap();
        let id = store.create_issue(&owner_ctx(), new, true).unwrap();
        let asks = ctx(Some(session.clone()));
        store.claim(&asks, &id, false, &[]).unwrap();

        let mut watching = Watching {
            user: None,
            patience: LONG,
            between: Duration::ZERO,
            ..quick()
        };
        change(&mut watching);
        let lines = Arc::<Mutex<Vec<String>>>::default();
        let kept = Arc::clone(&lines);
        let settings = Settings {
            log: Log::new(move |line| kept.lock().unwrap().push(line.into())),
            watching,
            ..Settings::default()
        };
        let app = App::new(Arc::clone(&store), 1, settings).unwrap();
        let mut bench = Bench {
            watches: Watches::new(Arc::new(app)),
            store,
            clock,
            session,
            lines,
            tree,
            _dir: dir,
        };
        bench.rounds_until("the watch to begin", |b| b.is_watched());
        bench
    }

    /// Makes rounds until something is so.
    fn rounds_until(&mut self, what: &str, so: impl Fn(&Bench) -> bool) {
        let since = Instant::now();
        while !so(self) {
            assert!(since.elapsed() < LONG, "waited too long for: {what}");
            assert!(self.watches.round());
            thread::sleep(Duration::from_millis(5));
        }
    }

    fn shared(&self) -> &Shared {
        &self.watches.all[&self.tree].shared
    }

    /// Has the system say that these files changed, all at once.
    fn changed(&self, names: impl IntoIterator<Item = String>) {
        let kind = EventKind::Modify(ModifyKind::Data(DataChange::Content));
        let all = names.into_iter().map(|name| self.tree.join(name));
        let event = all.fold(Event::new(kind), Event::add_path);
        self.shared().note(&self.tree, &event);
    }

    /// Has it say that it left something out in this folder.
    fn left_out(&self, folder: &Path) {
        let event = Event::new(EventKind::Other).set_flag(Flag::Rescan);
        let event = event.add_path(self.tree.join(folder));
        self.shared().note(&self.tree, &event);
    }

    /// Waits until everything that it said so far was looked at, and passes it on.
    fn looks(&mut self) {
        self.rounds_until("a look at what changed", |b| {
            b.shared().state().first.is_none()
        });
        // It may still be at it, but not when it is done the next time.
        let now = Instant::now();
        self.rounds_until("the look to end", |b| {
            b.shared().state().in_order.is_some_and(|at| at > now)
        });
        assert!(self.watches.round());
    }

    fn number(&self, sql: &str) -> i64 {
        let read = self
            .store
            .read(|conn| Ok(conn.query_row(sql, [], |row| row.get(0))?));
        read.unwrap()
    }

    fn of(&self, what: &str) -> i64 {
        let session = &self.session;
        self.number(&format!(
            "SELECT {what} FROM sessions WHERE id = '{session}'"
        ))
    }

    fn is_watched(&self) -> bool {
        self.of("watched") == 1
    }

    /// How long the agent may say nothing from its last sign on.
    fn limit(&self) -> i64 {
        self.of("expires_at - last_heard")
    }

    /// How often it was noted that the files are watched, or no longer.
    fn turns(&self) -> i64 {
        self.number("SELECT count(*) FROM events WHERE kind = 'session.watch'")
    }

    /// Lets time pass until what the agent has is nearly over. Only then does it show what a
    /// file that changes gives: it never takes anything away.
    fn has_little_time_left(&self) {
        let limits = self.store.limits();
        loop {
            let left = self.of("expires_at") - self.clock.now();
            if left < limits.quiet {
                break;
            }
            self.clock
                .advance((left - limits.quiet / 2).min(limits.gap));
            self.store.tick().unwrap();
        }
    }

    /// The agent does something that is seen.
    fn works(&mut self) {
        self.clock.advance(1);
        let now = self.clock.now();
        self.changed(["src/main.rs".into()]);
        self.rounds_until("a sign of life", |b| b.of("last_heard") == now);
        self.rounds_until("the shorter limit", |b| b.is_watched());
    }
}

fn git(tree: &Path, args: &[&str]) {
    let mut command = Command::new("git");
    command.arg("-C").arg(tree).args(args);
    command.env("GIT_CONFIG_GLOBAL", "/dev/null");
    command.env("GIT_CONFIG_SYSTEM", "/dev/null");
    assert!(command.output().unwrap().status.success(), "{args:?}");
}

/// It can come while the sign before it was passed on only just now. Then this one has to
/// wait, and meanwhile the watch is tried again.
#[test]
fn a_sign_from_just_before_the_watch_ended_still_counts() {
    let mut b = Bench::new(QUIET, |watching| {
        watching.between = Duration::from_secs(2);
    });
    b.works();
    b.clock.advance(1);
    let now = b.clock.now();
    b.changed(["src/other.rs".into()]);
    let waits = |what: &str, so: &dyn Fn() -> bool| {
        let since = Instant::now();
        while !so() {
            assert!(since.elapsed() < LONG, "waited too long for: {what}");
            thread::sleep(Duration::from_millis(1));
        }
    };
    waits("it to be looked at", &|| b.shared().state().sign);
    fs::rename(&b.tree, b.tree.with_file_name("aside")).unwrap();
    waits("the watch to end", &|| b.watches.all[&b.tree].is_over());
    assert!(b.of("last_heard") < now);
    b.rounds_until("the sign", |b| b.of("last_heard") == now);
    assert!(!b.is_watched());
    assert_eq!(b.limit(), QUIET_UNSEEN);
    // Why it ended is said once all the same.
    for _ in 0..5 {
        assert!(b.watches.round());
        thread::sleep(b.watches.app.settings.watching.look);
    }
    let lines = b.lines.lock().unwrap().clone();
    let said = lines.iter().filter(|line| line.contains("isn't watched"));
    assert_eq!(said.count(), 1, "{lines:?}");
    // After that it goes on as with any worktree that was away.
    fs::rename(b.tree.with_file_name("aside"), &b.tree).unwrap();
    b.rounds_until("the watch to begin", |b| b.is_watched());
    b.works();
}

/// The database still says what the server before had noted. Whatever the agent saved until
/// the new watch began was seen by nobody, however quickly that one is there.
#[test]
fn what_was_saved_before_a_watch_began_gets_the_longer_limit() {
    let mut b = Bench::new(QUIET, |_| ());
    b.has_little_time_left();
    b.works();
    assert_eq!(b.limit(), QUIET);
    // Another server on the same data folder, which finds the watch in order at once.
    b.watches = Watches::new(Arc::clone(&b.watches.app));
    b.watches.keep(vec![b.tree.clone()]).unwrap();
    let since = Instant::now();
    while b.shared().state().in_order.is_none() {
        assert!(since.elapsed() < LONG, "waited too long for the watch");
        thread::sleep(Duration::from_millis(1));
    }
    assert!(b.watches.round());
    assert_eq!(b.limit(), QUIET_UNSEEN);
    // From then on it counts. A sign takes nothing from that, and once it is nearly over,
    // one is good for the shorter limit again.
    b.rounds_until("the watch to count", |b| b.is_watched());
    assert_eq!(b.limit(), QUIET_UNSEEN);
    b.works();
    assert_eq!(b.limit(), QUIET_UNSEEN - 1);
    b.has_little_time_left();
    b.works();
    assert_eq!(b.limit(), QUIET);
}

/// Nobody knows what it was, so the agent may be busy unseen.
#[test]
fn when_something_was_left_out_the_longer_limit_counts_for_a_while() {
    let quiet = 3_000;
    let mut b = Bench::new(quiet, |_| ());
    // In the worktree, in one folder of it, and somewhere around it.
    for folder in ["", "src", "/"] {
        b.has_little_time_left();
        b.works();
        assert_eq!(b.limit(), quiet);
        b.left_out(Path::new(folder));
        b.rounds_until("the longer limit", |b| !b.is_watched());
        assert_eq!(b.limit(), QUIET_UNSEEN);
    }
    // A sign shows that the agent is there, whatever was missed before. Without one it
    // takes as long as the shorter limit itself.
    b.has_little_time_left();
    b.works();
    assert_eq!(b.limit(), quiet);
    let since = Instant::now();
    b.left_out(Path::new("src"));
    b.rounds_until("the longer limit", |b| !b.is_watched());
    b.rounds_until("the shorter one again", |b| b.is_watched());
    assert!(since.elapsed() >= Duration::from_millis(3_000));
    // That takes nothing away from the agent.
    assert_eq!(b.limit(), QUIET_UNSEEN);
}

#[test]
fn a_file_behind_a_hundred_ignored_ones_may_have_been_work() {
    let mut b = Bench::new(QUIET, |_| ());
    b.works();
    b.clock.advance(1);
    let logs = (0..IN_ONE_FOLDER).map(|number| format!("src/{number}.log"));
    b.changed(logs.chain(["src/main.rs".into()]));
    b.looks();
    assert!(!b.is_watched());
    assert_eq!(b.limit(), QUIET_UNSEEN);
    // One that is on the list already is nothing new.
    b.works();
    let logs = (0..IN_ONE_FOLDER).map(|number| format!("src/{number}.log"));
    b.changed(logs.chain(["src/7.log".into()]));
    b.looks();
    assert!(b.is_watched());
}

/// A rule for names alone settles no folder, so there can be too many files to look up.
#[test]
fn a_file_that_nobody_had_time_to_look_up_may_have_been_work() {
    let mut b = Bench::new(QUIET, |watching| watching.looks_up = Duration::ZERO);
    b.works();
    b.changed((0..200).map(|number| format!("target/{number}/x.o")));
    b.looks();
    assert!(b.is_watched());
    b.changed((0..200).map(|number| format!("{number}/x.log")));
    b.looks();
    assert!(!b.is_watched());
    assert_eq!(b.limit(), QUIET_UNSEEN);
}

/// However much changes there, and whatever of it is left out, it is no work.
#[test]
fn a_build_in_a_folder_that_git_ignores_switches_nothing() {
    let mut b = Bench::new(QUIET, |_| ());
    b.works();
    let before = b.turns();
    for turn in 0..3 {
        let files = (0..30_000).map(|number| format!("target/{turn}/{}/{number}", number % 90));
        b.changed(files);
        for folder in ["target/debug", ".git/objects"] {
            b.left_out(Path::new(folder));
        }
        b.looks();
        assert!(b.is_watched());
    }
    assert_eq!(b.turns(), before);
}

#[test]
fn whatever_is_said_about_a_worktree_has_no_path_in_it() {
    for why in [
        Why::Gone,
        Why::Home,
        Why::Own,
        Why::Closed,
        Why::Elsewhere,
        Why::Git,
        Why::Silent,
        Why::System,
        Why::WatchLimit,
        Why::Crash,
    ] {
        let said = why.to_string();
        assert!(!said.contains('/') && !said.ends_with('.'), "{said}");
    }
}

#[test]
fn remote_linux_disks_are_refused_and_local_ones_pass() {
    // Local Linux disks where file watching hears changes.
    for local in [
        0x0000_ef53_u64, // ext2/ext3/ext4
        0x0102_1994,     // tmpfs
        0x5846_5342,     // xfs
        0x9123_683e,     // btrfs
        0x794c_7630,     // overlayfs
    ] {
        assert!(is_local_linux(local), "{local:#x}");
    }
    // Network, cluster and FUSE disks where changes from elsewhere aren't heard.
    for remote in [
        0x0000_6969_u64, // NFS
        0x0000_517b,     // SMB
        0xfe53_4d42,     // SMB2
        0xff53_4d42,     // CIFS
        0x6573_5546,     // FUSE
        0x0102_1997,     // 9p
        0x00c3_6400,     // Ceph
        0x5346_414f,     // AFS
        0x6b41_4653,     // AFS FS
        0x7375_7245,     // Coda
        0x7461_636f,     // OCFS2
        0x0000_564c,     // NCP
    ] {
        assert!(!is_local_linux(remote), "{remote:#x}");
    }
}

#[test]
fn a_new_folder_on_linux_finds_files_written_before_it_was_watched() {
    let mut b = Bench::new(QUIET, |_| ());
    let tree = b.tree.clone();
    let created =
        |name: &str| Event::new(EventKind::Create(CreateKind::Folder)).add_path(tree.join(name));
    // On macOS, folder creation events stay ignored (FSEvents already delivers every file).
    let mac = Shared::default();
    mac.note_event(
        Path::new(ROOT),
        &Event::new(EventKind::Create(CreateKind::Folder)).add_path(Path::new(ROOT).join("src/a")),
        false,
    );
    assert_eq!(mac.state().take(), Batch::default());

    // On Linux, a folder creation event is queued for one scan.
    let linux = Shared::default();
    linux.note_event(
        Path::new(ROOT),
        &Event::new(EventKind::Create(CreateKind::Folder)).add_path(Path::new(ROOT).join("src/a")),
        true,
    );
    assert_ne!(linux.state().take(), Batch::default());

    // Empty new folder is no sign of life.
    fs::create_dir(b.tree.join("empty")).unwrap();
    let before = b.of("last_heard");
    b.clock.advance(1);
    b.shared().note_event(&b.tree, &created("empty"), true);
    b.looks();
    assert_eq!(b.of("last_heard"), before);

    // Ignored new folder (and nested worktree/repository) is no sign of life.
    fs::create_dir_all(b.tree.join("target/debug")).unwrap();
    fs::write(b.tree.join("target/debug/main.o"), "obj").unwrap();
    b.shared().note_event(&b.tree, &created("target"), true);
    b.looks();
    assert_eq!(b.of("last_heard"), before);

    fs::create_dir_all(b.tree.join("clone/.git")).unwrap();
    fs::write(b.tree.join("clone/.git/HEAD"), "ref: refs/heads/main\n").unwrap();
    fs::write(b.tree.join("clone/main.rs"), "fn main() {}").unwrap();
    b.shared().note_event(&b.tree, &created("clone"), true);
    b.looks();
    assert_eq!(b.of("last_heard"), before);

    // A symlink in place of a new folder is never followed outside the worktree.
    // Name the link `*.log` so the link itself is ignored by `.gitignore`, while a file
    // inside `outside` would count if the scan followed the link.
    let outside = b.tree.with_file_name("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("secret.rs"), "outside").unwrap();
    symlink(&outside, b.tree.join("linked.log")).unwrap();
    b.shared().note_event(&b.tree, &created("linked.log"), true);
    b.looks();
    assert_eq!(b.of("last_heard"), before);

    // A new nested folder with a real source file counts as a sign of life even when only
    // the parent directory creation was reported. Create the files first and drain any
    // native macOS events before advancing the clock so only the folder scan can report it.
    fs::create_dir_all(b.tree.join("src/deep/er")).unwrap();
    fs::write(b.tree.join("src/deep/er/x.rs"), "fn f() {}").unwrap();
    b.looks();
    b.clock.advance(1);
    let now = b.clock.now();
    b.shared().note_event(&b.tree, &created("src/deep"), true);
    b.rounds_until("a sign from a new folder", |b| b.of("last_heard") == now);
    assert!(b.is_watched());
}

#[test]
fn running_out_of_system_watches_ends_the_watch_and_logs_without_crashing() {
    let limit = notify::Error::new(notify::ErrorKind::MaxFilesWatch);
    assert_eq!(watch_error(&limit), Why::WatchLimit);
    assert_eq!(watch_error(&notify::Error::generic("other")), Why::System);

    let mut b = Bench::new(QUIET, |_| ());
    b.has_little_time_left();
    b.works();
    assert_eq!(b.limit(), QUIET);

    // When inotify runs out of watches at runtime, the watch stops cleanly, frees its
    // watches, logs once, and gives the agent the longer limit.
    b.shared().note_error(&limit);
    b.rounds_until("the watch to stop on limit", |b| !b.is_watched());
    assert_eq!(b.limit(), QUIET_UNSEEN);
    let lines = b.lines.lock().unwrap().clone();
    let said = lines
        .iter()
        .filter(|line| line.contains("limit on watched folders was reached"))
        .count();
    assert_eq!(said, 1, "{lines:?}");
}

#[test]
fn scanning_new_folders_stays_bounded_and_skips_links_and_own_folders() {
    let dir = TempDir::new().unwrap();
    let root = dir.path().join("tree");
    let outside = dir.path().join("outside");
    fs::create_dir_all(root.join("src/deep/er")).unwrap();
    fs::write(root.join("src/deep/er/x.rs"), "").unwrap();
    fs::write(root.join("src/deep/.DS_Store"), "").unwrap();
    fs::create_dir_all(root.join("src/deep/own")).unwrap();
    fs::write(root.join("src/deep/own/db"), "").unwrap();
    fs::create_dir_all(root.join("src/deep/ignored")).unwrap();
    fs::write(root.join("src/deep/ignored/skip.rs"), "").unwrap();
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("secret.rs"), "").unwrap();
    symlink(&outside, root.join("src/deep/out-link")).unwrap();
    fs::create_dir_all(root.join("many")).unwrap();
    for number in 0..(IN_ONE_FOLDER + 5) {
        fs::write(root.join(format!("many/{number}.rs")), "").unwrap();
    }

    let mut batch = Batch {
        files: vec![PathBuf::from("src/deep/er/x.rs")],
        missed: BTreeSet::new(),
        folders: [
            PathBuf::from("src/deep"),
            PathBuf::from("src/deep/er"),
            PathBuf::from("gone"),
            PathBuf::from("many"),
        ]
        .into(),
    };
    let own = [root.join("src/deep/own")];
    let apart = [PathBuf::from("src/deep/ignored")].into();
    scan_new_folders(&root, &mut batch, &own, &apart);

    assert!(batch.folders.is_empty());
    // Existing file isn't duplicated, symlink entry counts without walking into `outside`,
    // and own/ignored/.DS_Store entries are skipped.
    assert_eq!(
        batch
            .files
            .iter()
            .filter(|file| **file == Path::new("src/deep/er/x.rs"))
            .count(),
        1
    );
    assert!(batch.files.contains(&PathBuf::from("src/deep/out-link")));
    assert!(
        !batch
            .files
            .iter()
            .any(|file| file.to_string_lossy().contains("secret")
                || file.to_string_lossy().contains("own")
                || file.to_string_lossy().contains("ignored")
                || file.to_string_lossy().contains(".DS_Store"))
    );
    // More than `IN_ONE_FOLDER` files in one new folder marks the folder missed.
    assert_eq!(batch.missed, [PathBuf::from("many")].into());
}
