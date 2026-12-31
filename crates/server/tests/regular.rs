//! The regular jobs: when a backup is due, when it is late, and what happens when
//! a job fails.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::Duration;

use common::{Lines, PORT};
use nonlinear_core::testing::{TestClock, a_disk_that_hangs, owner_ctx, shown};
use nonlinear_core::{Clock, Ctx, Home, Limits, Ms, Store, TrashId, TrashKind};
use nonlinear_server::{App, Folder, Jobs, Settings};
use rusqlite::Connection;
use serde_json::{Value, json};
use tempfile::TempDir;

const MINUTE: Ms = 60_000;
const HOUR: Ms = 60 * MINUTE;
const LATE: &str = "There hasn't been a backup for 3 hours. ";

/// A clock that crashes whoever looks at it, or keeps a backup waiting, when it
/// is told to.
#[derive(Default)]
struct Trap {
    clock: TestClock,
    /// How many more looks crash.
    crash: AtomicUsize,
    /// The same, for looks from a backup.
    crash_in_backup: AtomicUsize,
    /// Whoever holds this makes every backup hang.
    stuck: Mutex<()>,
}

impl Clock for Trap {
    fn now(&self) -> Ms {
        let crash = match thread::current().name() {
            Some("backup") => {
                drop(self.stuck.lock());
                &self.crash_in_backup
            }
            _ => &self.crash,
        };
        let left = crash.try_update(Ordering::SeqCst, Ordering::SeqCst, |left| {
            left.checked_sub(1)
        });
        assert!(left.is_err(), "a secret in a crash");
        self.clock.now()
    }
}

struct Bench {
    jobs: Jobs,
    store: Arc<Store>,
    clock: Arc<Trap>,
    lines: Lines,
    dir: TempDir,
}

/// The jobs of a server that was just started.
fn jobs(store: &Arc<Store>, lines: &Lines) -> Jobs {
    let settings = Settings {
        log: lines.log(),
        ..Settings::default()
    };
    let app = App::new(Arc::clone(store), PORT, settings).unwrap();
    store.start_worked().unwrap();
    Jobs::new(Arc::new(app))
}

impl Bench {
    fn new() -> Bench {
        let dir = TempDir::new().unwrap();
        let clock = Arc::new(Trap::default());
        let home = Home::open(&dir.path().join("data")).unwrap();
        let store = Arc::new(Store::open(home, clock.clone()).unwrap());
        store.add_team(&owner_ctx(), "TST", "Test").unwrap();
        // Or every round of these tests would remind of it.
        let second = dir.path().join("second");
        fs::create_dir(&second).unwrap();
        store
            .set_second_backup_folder(&owner_ctx(), Some(&second), None)
            .unwrap();
        let lines = Lines::default();
        Bench {
            jobs: jobs(&store, &lines),
            store,
            clock,
            lines,
            dir,
        }
    }

    /// One round, and whether it made a backup.
    fn round(&mut self) -> bool {
        assert_eq!(self.jobs.round(), Folder::InPlace);
        match self.jobs.last_backup() {
            Some(made) => made.recv().unwrap().is_ok(),
            None => false,
        }
    }

    /// Time passes with the Mac awake. Gives back how many backups were made.
    fn pass(&mut self, ms: Ms) -> usize {
        let step = Limits::default().gap;
        let mut made = 0;
        for _ in 0..ms / step {
            self.clock.clock.advance(step);
            made += usize::from(self.round());
        }
        made
    }

    fn notices(&self) -> Vec<String> {
        let asks = self.store.open_asks().unwrap();
        asks.into_iter().map(|ask| ask.question).collect()
    }

    fn snapshots(&self) -> usize {
        self.store.snapshots().unwrap().len()
    }

    fn change(&self, sql: &str) {
        // Without a request id, which would need the table that is changed.
        let ctx = Ctx {
            request_id: None,
            ..owner_ctx()
        };
        self.store
            .write(&ctx, "change", &sql, |tx| {
                tx.conn.execute_batch(sql)?;
                tx.event("change", None, Value::Null, Value::Null)
            })
            .unwrap();
    }

    /// The same folder with a server that was just started.
    fn again(&mut self) {
        self.jobs = jobs(&self.store, &self.lines);
    }
}

#[test]
fn there_is_a_backup_at_the_start_and_every_hour() {
    let mut b = Bench::new();
    assert!(b.round());
    assert_eq!(b.pass(58 * MINUTE), 0);
    // Started again within the hour, there is a newer one than that.
    b.again();
    assert!(!b.round());
    assert_eq!(b.pass(2 * MINUTE), 1);
    assert_eq!(b.pass(3 * HOUR), 3);
    assert_eq!(b.notices(), [] as [&str; 0]);

    // After a night asleep there is one at once, and no word about it.
    b.clock.clock.advance(9 * HOUR);
    assert!(b.round());
    assert_eq!(b.notices(), [] as [&str; 0]);
    b.clock.clock.advance(HOUR);
    b.again();
    assert!(b.round());

    // Cleanup from the last backup can take the folder after the round checked
    // it but before the new backup starts. That mustn't cost us this hour.
    b.clock.clock.advance(HOUR);
    let starting = b.clock.stuck.lock().unwrap();
    b.jobs.round();
    let backup = b.jobs.last_backup().unwrap();
    let cleanup = nonlinear_core::testing::hold_backups(&b.store);
    drop(starting);
    assert!(backup.recv().unwrap().is_err());
    drop(cleanup);
    assert!(b.round());
}

#[test]
fn a_slow_failed_schedule_holds_up_neither_this_backup_nor_the_next() {
    let mut b = Bench::new();
    assert!(b.round());
    let mut rule = common::window_ops::automation("Daily");
    rule.then.clear();
    // No such template. Hold the worker when it reports the failure.
    rule.when = serde_json::from_value(json!({
        "clock": {"every": "day", "at": "09:00", "template": 1}
    }))
    .unwrap();
    b.store
        .save_automation(&owner_ctx(), None, &rule, None)
        .unwrap();
    let store = Arc::downgrade(&b.store);
    let (stopped, heard) = mpsc::channel();
    let (release, wait) = mpsc::channel::<()>();
    let wait = Mutex::new(wait);
    b.store.when_changed(Box::new(move |event| {
        if let Some(store) = store.upgrade()
            && common::one::<bool>(
                &store,
                &format!(
                    "SELECT EXISTS(SELECT 1 FROM automation_runs WHERE event={event} AND failed)"
                ),
            )
        {
            let _ = stopped.send(());
            let _ = wait.lock().unwrap().recv();
        }
    }));
    let (made, backups) = mpsc::channel();
    let rounds = thread::spawn(move || {
        for hours in [72, 1] {
            b.clock.clock.advance(hours * HOUR);
            let _ = made.send(b.round());
        }
        b
    });
    let limit = Duration::from_secs(10);
    heard.recv_timeout(limit).unwrap();
    let first = backups.recv_timeout(limit);
    let second = first.as_ref().ok().map(|_| backups.recv_timeout(limit));
    drop(release);
    let _b = rounds.join().unwrap();
    assert_eq!(first, Ok(true));
    assert_eq!(second, Some(Ok(true)));
}

#[test]
fn a_backup_from_a_clock_that_ran_ahead_does_not_count() {
    let mut b = Bench::new();
    b.clock.clock.advance(1000 * HOUR);
    b.store.back_up().unwrap();
    b.clock.clock.advance(-1000 * HOUR);
    assert!(b.round());
    assert_eq!(b.snapshots(), 2);
    // The one just made is the newest, also for a server that starts now.
    b.again();
    assert!(!b.round());
    assert_eq!(b.pass(HOUR), 1);
    // And one from the future keeps nobody from hearing that there is none.
    let (go_on, hanging) = hang(&b);
    b.pass(3 * HOUR + 10 * MINUTE);
    let told = b.notices();
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].starts_with(LATE), "{told:?}");
    drop(go_on);
    hanging.join().unwrap();
}

/// Keeps every other backup from starting until it is let go, as a disk that
/// never answers does.
fn hang(b: &Bench) -> (mpsc::Sender<()>, thread::JoinHandle<()>) {
    let (go_on, wait) = mpsc::channel::<()>();
    let (begun, begin) = mpsc::channel();
    let store = Arc::clone(&b.store);
    let hanging = thread::spawn(move || {
        let made = store.back_up_with(|_| {
            // The second copy comes when nobody waits any more.
            let _ = begun.send(());
            let _ = wait.recv();
        });
        made.unwrap();
    });
    begin.recv().unwrap();
    (go_on, hanging)
}

#[test]
fn a_backup_that_hangs_is_told_after_three_hours_awake() {
    let mut b = Bench::new();
    assert!(b.round());
    let (go_on, hanging) = hang(&b);
    // The rounds go on. Time asleep doesn't count.
    assert_eq!(b.pass(2 * HOUR), 0);
    b.clock.clock.advance(20 * HOUR);
    assert_eq!(b.pass(58 * MINUTE), 0);
    assert_eq!(b.notices(), [] as [&str; 0]);
    // A round that comes after a sleep can't count what went before it.
    b.pass(6 * MINUTE);
    let told = b.notices();
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].starts_with(LATE), "{told:?}");
    b.pass(HOUR);
    assert_eq!(b.notices(), told);

    // It closes itself with the next one that works.
    drop(go_on);
    hanging.join().unwrap();
    b.pass(2 * HOUR);
    assert_eq!(b.notices(), [] as [&str; 0]);
}

#[test]
fn only_a_newer_backup_ends_the_word_that_there_is_none() {
    let mut b = Bench::new();
    assert!(b.round());
    let (go_on, hanging) = hang(&b);
    b.pass(HOUR);
    // The list can't be read for a moment, which says nothing about backups.
    let (list, aside) = (b.store.dir().join("backups"), b.dir.path().join("aside"));
    let unreadable = |b: &mut Bench| {
        fs::rename(&list, &aside).unwrap();
        fs::write(&list, "in the way").unwrap();
        b.pass(2 * MINUTE);
        fs::rename(&list, b.dir.path().join("in the way")).unwrap();
        fs::rename(&aside, &list).unwrap();
    };
    unreadable(&mut b);
    // The hours before it still count.
    b.pass(2 * HOUR);
    let told = b.notices();
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].starts_with(LATE), "{told:?}");
    unreadable(&mut b);
    assert_eq!(b.notices(), told);
    // A server that has just started doesn't know how long it has been, and that
    // is no reason to say that all is well.
    b.again();
    assert!(!b.round());
    b.pass(10 * MINUTE);
    assert_eq!(b.notices(), told);

    // With the one that hung made at last, all is well at once.
    drop(go_on);
    hanging.join().unwrap();
    b.pass(HOUR);
    assert_eq!(b.notices(), [] as [&str; 0]);
}

#[test]
fn a_backup_that_is_gone_does_not_start_the_hours_again() {
    let mut b = Bench::new();
    assert!(b.round());
    assert_eq!(b.pass(HOUR), 1);
    let (go_on, hanging) = hang(&b);
    b.pass(2 * HOUR);
    // Somebody takes the newest one away, so there is only the one before it.
    let newest = b.store.snapshots().unwrap().remove(0).dir;
    fs::rename(&newest, b.dir.path().join("aside")).unwrap();
    b.pass(HOUR + 10 * MINUTE);
    let told = b.notices();
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].starts_with(LATE), "{told:?}");
    drop(go_on);
    hanging.join().unwrap();
}

#[test]
fn the_rounds_go_on_while_their_own_backup_hangs() {
    let mut b = Bench::new();
    let clock = Arc::clone(&b.clock);
    let stuck = clock.stuck.lock().unwrap();
    let (done, wait) = mpsc::channel();
    // Apart, or a round that waits would keep this waiting too.
    thread::spawn(move || {
        assert_eq!(b.jobs.round(), Folder::InPlace);
        let mut hanging: Vec<_> = b.jobs.last_backup().into_iter().collect();
        assert!(hanging[0].try_recv().is_err());
        for _ in 0..=3 * HOUR / MINUTE {
            b.clock.clock.advance(MINUTE);
            assert_eq!(b.jobs.round(), Folder::InPlace);
            hanging.extend(b.jobs.last_backup());
        }
        done.send((b, hanging)).unwrap();
    });
    let (mut b, hanging) = wait.recv_timeout(Duration::from_secs(60)).unwrap();
    let told = b.notices();
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].starts_with(LATE), "{told:?}");

    drop(stuck);
    // One was tried each hour. Whichever comes first now makes its backup and refuses those
    // that come meanwhile, so only all of them together say that there is one.
    let made = hanging.into_iter().map(|one| one.recv().unwrap());
    assert!(made.filter(Result::is_ok).count() > 0);
    b.pass(2 * HOUR);
    assert_eq!(b.notices(), [] as [&str; 0]);
}

/// Something was removed for good, and each round tries to finish that before it looks at the
/// backups. It asks which backups there are, also on the second disk.
#[test]
fn a_second_disk_that_never_answers_stops_no_round() {
    let mut b = Bench::new();
    assert!(b.round());
    let new = json!({ "team": "TST", "title": "One" });
    let new = serde_json::from_value(new).unwrap();
    let id = b.store.create_issue(&owner_ctx(), new, true).unwrap();
    b.store.trash(&owner_ctx(), TrashKind::Issue, &id).unwrap();
    let kind = TrashKind::Issue;
    let these = shown(&b.store, &[TrashId { kind, id }]);
    let reader = Connection::open(b.store.dir().join("nonlinear.db")).unwrap();
    reader.execute_batch("BEGIN").unwrap();
    let count = "SELECT count(*) FROM issues";
    reader.query_row(count, [], |_| Ok(())).unwrap();
    let emptied = b.store.empty_trash(&owner_ctx(), &these).unwrap();
    assert!(!emptied.finished);
    drop(reader);

    let second = fs::canonicalize(b.dir.path().join("second")).unwrap();
    let hangs = a_disk_that_hangs(&second);
    let (done, is_done) = mpsc::channel();
    let rounds = thread::spawn(move || {
        let made = b.pass(3 * HOUR);
        done.send((made, b.notices(), b.store.trashed().unwrap().unfinished))
            .unwrap();
    });
    let went = is_done.recv_timeout(Duration::from_secs(90));
    // Whoever waits for it goes on, or this test would never end.
    drop(hangs);
    let (made, told, unfinished) = went.expect("the rounds stood still");
    rounds.join().unwrap();
    assert_eq!(made, 3);
    assert!(!unfinished);
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].contains("isn’t responding"), "{told:?}");
}

#[test]
fn a_backup_that_was_never_made_is_late_too() {
    let mut b = Bench::new();
    // Something that isn't a folder is in the way of all of them.
    fs::write(b.store.dir().join("backups"), "in the way").unwrap();
    assert!(!b.round());
    assert_eq!(b.pass(2 * HOUR + 58 * MINUTE), 0);
    let failed = b.notices();
    assert_eq!(failed.len(), 1, "{failed:?}");
    assert!(failed[0].starts_with("The last backup didn't work."));
    b.pass(2 * MINUTE);
    assert!(b.notices().iter().any(|told| told.starts_with(LATE)));
    // It was tried once an hour, and each time that is in the log.
    let tried = b.lines.all();
    let tried = tried.iter().filter(|l| l.contains(" backup failed: "));
    assert_eq!(tried.count(), 4);
    let folder = b.dir.path().to_str().unwrap();
    assert!(!b.lines.all().iter().any(|line| line.contains(folder)));
}

#[test]
fn a_backup_that_crashes_is_told_once_and_tried_again() {
    let mut b = Bench::new();
    b.clock.crash_in_backup.store(1, Ordering::SeqCst);
    assert!(!b.round());
    let told = b.notices();
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].starts_with("The last backup stopped"), "{told:?}");
    let lines = b.lines.all();
    assert!(lines[0].contains(" backup failed: "), "{lines:?}");
    assert!(!lines[0].contains("secret"), "{lines:?}");
    assert_eq!(b.pass(HOUR), 1);
    assert_eq!(b.notices(), [] as [&str; 0]);
}

/// Whoever asked for it and the notice say the same.
#[test]
fn a_backup_that_crashes_speaks_of_earlier_ones_only_if_there_are_some() {
    const THERE: &str = "Your previous backups are still available.";
    let mut b = Bench::new();
    for earlier in [false, true] {
        b.clock.crash_in_backup.store(1, Ordering::SeqCst);
        assert_eq!(b.jobs.round(), Folder::InPlace);
        let made = b.jobs.last_backup().unwrap().recv().unwrap();
        let said = made.unwrap_err().to_string();
        assert!(said.contains("a mistake in Nonlinear."), "{said}");
        assert_eq!(said.contains(THERE), earlier, "{said}");
        let told = b.notices();
        assert_eq!(told.len(), 1, "{told:?}");
        assert_eq!(told[0].contains(THERE), earlier, "{told:?}");
        // The next one works, and an hour after that it is time again.
        assert_eq!(b.pass(HOUR), 1);
        b.clock.clock.advance(HOUR);
    }
}

#[test]
fn a_job_that_crashes_is_told_once_and_stops_nothing() {
    let mut b = Bench::new();
    // The first round settles the start before housekeeping reads the clock.
    assert!(b.round());
    let earlier = b.lines.all().len();
    b.clock.clock.advance(HOUR);
    b.clock.crash.store(1, Ordering::SeqCst);
    // The others are done all the same.
    assert!(b.round());
    let told = b.notices();
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].contains("regular housekeeping"), "{told:?}");
    let lines = b.lines.all();
    assert!(
        lines[earlier].ends_with(" housekeeping crashed"),
        "{lines:?}"
    );
    assert!(!lines.iter().any(|line| line.contains("secret")));
    // Next time it works, and says so.
    b.round();
    assert_eq!(b.notices(), [] as [&str; 0]);
}

#[test]
fn a_job_that_fails_is_told_once_and_tried_again() {
    let mut b = Bench::new();
    b.change("ALTER TABLE requests RENAME TO elsewhere");
    assert!(b.round());
    let told = b.notices();
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].contains("old copies of its replies"), "{told:?}");
    let failed = |b: &Bench| {
        let lines = b.lines.all();
        let failed = lines.iter().filter(|l| l.contains("old replies failed: "));
        failed.count()
    };
    assert_eq!(failed(&b), 1);
    // That one is for once a day.
    b.clock.clock.advance(12 * HOUR);
    b.round();
    assert_eq!(failed(&b), 1);
    b.clock.clock.advance(12 * HOUR);
    b.round();
    assert_eq!((failed(&b), b.notices()), (2, told));
    b.change("ALTER TABLE elsewhere RENAME TO requests");
    b.clock.clock.advance(24 * HOUR);
    b.round();
    assert_eq!(b.notices(), [] as [&str; 0]);
}

/// It can begin just before the end. Nothing is wrong with the jobs then, and nobody
/// could be told.
#[test]
fn a_round_after_the_last_step_is_no_trouble() {
    let mut b = Bench::new();
    b.store.stop_saving().unwrap();
    assert!(b.round(), "a backup needs nothing to be saved");
    let lines = b.lines.all();
    assert!(
        !lines.iter().any(|line| line.contains("failed")),
        "{lines:?}"
    );
    assert_eq!(b.notices(), [] as [&str; 0]);
}

#[test]
fn old_replies_go_by_themselves() {
    let mut b = Bench::new();
    b.round();
    let replies = |b: &Bench| common::one::<i64>(&b.store, "SELECT count(reply) FROM requests");
    assert_eq!(replies(&b), 2);
    for _ in 0..8 {
        b.clock.clock.advance(24 * HOUR);
        b.round();
    }
    assert_eq!(replies(&b), 0);
    assert_eq!(
        common::one::<i64>(&b.store, "SELECT count(*) FROM requests"),
        2
    );
}

#[test]
fn nothing_is_done_in_a_folder_that_was_moved() {
    let mut b = Bench::new();
    let data = b.store.dir().to_owned();
    fs::rename(&data, b.dir.path().join("moved")).unwrap();
    assert_eq!(b.jobs.round(), Folder::Moved);
    fs::create_dir(&data).unwrap();
    assert_eq!(b.jobs.round(), Folder::Moved);
    assert_eq!(fs::read_dir(&data).unwrap().count(), 0);
    assert!(b.jobs.last_backup().is_none());
}

/// A data folder as a server that was cut off leaves it, with a store that has just been
/// opened on it.
fn cut_off(clock: &Arc<Trap>) -> (TempDir, Arc<Store>) {
    let first = Bench::new();
    let dir = TempDir::new().unwrap();
    let data = dir.path().join("data");
    fs::create_dir(&data).unwrap();
    for name in ["nonlinear.db", "nonlinear.db-wal"] {
        fs::copy(first.dir.path().join("data").join(name), data.join(name)).unwrap();
    }
    fs::write(data.join(nonlinear_wire::SERVER_FILE), "{}").unwrap();
    let store = Store::open(Home::open(&data).unwrap(), clock.clone()).unwrap();
    assert!(store.found().cut_off);
    (dir, Arc::new(store))
}

/// It stays written down until then, for the next start. After that it would only be told
/// again.
#[test]
fn what_is_written_down_goes_once_the_regular_jobs_have_told_it() {
    let clock = Arc::new(Trap::default());
    let (dir, store) = cut_off(&clock);
    drop(store);
    let data = dir.path().join("data");
    for name in ["nonlinear.db-wal", "nonlinear.db-shm"] {
        fs::remove_file(data.join(name)).unwrap();
    }
    let store = Store::open(Home::open(&data).unwrap(), clock.clone()).unwrap();
    let store = Arc::new(store);
    let lines = Lines::default();
    let mut b = Bench {
        jobs: jobs(&store, &lines),
        store,
        clock,
        lines,
        dir,
    };
    let note = data.join("before-start/to-tell.json");
    b.change(
        "CREATE TRIGGER no_notice BEFORE INSERT ON asks
         WHEN NEW.question LIKE 'Nonlinear was cut off%'
         BEGIN SELECT RAISE(ABORT, 'not this one'); END",
    );
    b.round();
    assert!(note.exists());
    b.change("DROP TRIGGER no_notice");
    b.round();
    let missing = |notice: &String| notice.contains("the newest work may be missing");
    assert_eq!(b.notices().iter().filter(|one| missing(one)).count(), 1);
    assert!(!note.exists());
}

/// The start had nothing to forget, because it couldn't tell the owner. So nothing else would
/// ever say why the note stays. A round comes every 30 seconds, and says it only once.
#[test]
fn a_note_that_only_a_round_couldnt_take_away_is_one_line() {
    let clock = Arc::new(Trap::default());
    let (dir, store) = cut_off(&clock);
    drop(store);
    let data = dir.path().join("data");
    for name in ["nonlinear.db-wal", "nonlinear.db-shm"] {
        fs::remove_file(data.join(name)).unwrap();
    }
    let store = Store::open(Home::open(&data).unwrap(), clock.clone()).unwrap();
    let store = Arc::new(store);
    let lines = Lines::default();
    let mut b = Bench {
        jobs: jobs(&store, &lines),
        store,
        clock,
        lines,
        dir,
    };
    let copies = data.join("before-start");
    let note = copies.join("to-tell.json");
    let can_go = |can: bool| {
        let mode = if can { 0o700 } else { 0o500 };
        fs::set_permissions(&copies, Permissions::from_mode(mode)).unwrap();
    };
    can_go(false);
    let words = "forgetting what the owner has been told failed: Permission denied";
    let said = |b: &Bench| {
        let lines = b.lines.all();
        lines.iter().filter(|line| line.contains(words)).count()
    };
    for _ in 0..3 {
        b.round();
        assert_eq!(said(&b), 1);
    }
    assert!(note.exists());
    can_go(true);
    b.round();
    assert!(!note.exists());
    assert_eq!(said(&b), 1);
}

/// Another program can be in the middle of saving just then. The owner would never hear of
/// it otherwise, because the next start is about the next run.
#[test]
fn that_nonlinear_was_cut_off_is_told_until_it_has_worked_once() {
    let clock = Arc::new(Trap::default());
    let (dir, store) = cut_off(&clock);
    let lines = Lines::default();
    let mut b = Bench {
        jobs: jobs(&store, &lines),
        store,
        clock,
        lines,
        dir,
    };
    let told = |b: &Bench| {
        let mut told = b.notices();
        told.retain(|notice| notice.starts_with("Nonlinear was cut off"));
        told.len()
    };
    b.change(
        "CREATE TRIGGER no_notice BEFORE INSERT ON asks
         WHEN NEW.question LIKE 'Nonlinear was cut off%'
         BEGIN SELECT RAISE(ABORT, 'not this one'); END",
    );
    for _ in 0..3 {
        b.round();
        assert_eq!(told(&b), 0);
    }
    b.change("DROP TRIGGER no_notice");
    b.round();
    assert_eq!(told(&b), 1);

    // Once the owner has closed it, that was it.
    let asks = b.store.open_asks().unwrap();
    let ask = asks
        .iter()
        .find(|ask| ask.question.starts_with("Nonlinear was cut off"));
    b.store
        .answer(&owner_ctx(), ask.unwrap().id, "I know.")
        .unwrap();
    for _ in 0..3 {
        b.round();
        assert_eq!(told(&b), 0);
    }
    // What fails at the start is written down there, and not each time after that.
    let lines = b.lines.all();
    assert!(
        !lines.iter().any(|line| line.contains("telling")),
        "{lines:?}"
    );
}

#[test]
fn a_round_during_the_pause_leaves_old_replies_and_the_clock_alone() {
    let mut b = Bench::new();
    let backup = b.store.back_up().unwrap();
    let ready = b.store.get_ready_to_go_back(&backup.dir).unwrap();
    let saved = || common::one::<i64>(&b.store, "SELECT count(reply) FROM requests");
    let before = saved();
    let tick = || {
        common::one::<String>(
            &b.store,
            "SELECT value FROM settings WHERE key = 'last_tick'",
        )
    };
    let then = tick();
    b.clock.clock.advance(8 * 24 * HOUR);
    assert_eq!(b.jobs.round(), Folder::InPlace);
    assert_eq!(saved(), before);
    assert_eq!(tick(), then);
    assert!(b.jobs.last_backup().is_none());
    ready.give_up();
    b.round();
    assert_eq!(
        common::one::<i64>(&b.store, "SELECT count(reply) FROM requests"),
        0
    );
}

#[test]
fn a_round_that_began_before_the_pause_stops_between_jobs() {
    let mut b = Bench::new();
    let backup = b.store.back_up().unwrap();
    let (send, got) = mpsc::channel();
    let store = Arc::downgrade(&b.store);
    let once = Mutex::new(Some(send));
    // The clock gap is saved by the first job of the round.
    b.store.when_changed(Box::new(move |_| {
        let send = once.lock().unwrap().take();
        if let Some(send) = send {
            let store = store.upgrade().unwrap();
            send.send(store.get_ready_to_go_back(&backup.dir)).unwrap();
        }
    }));
    b.clock.clock.advance(8 * 24 * HOUR);
    assert_eq!(b.jobs.round(), Folder::InPlace);
    let ready = got.try_recv().unwrap().unwrap();
    assert_eq!(
        common::one::<i64>(&b.store, "SELECT count(reply) FROM requests"),
        2
    );
    assert!(b.jobs.last_backup().is_none());
    ready.give_up();
}

#[test]
fn a_daily_job_that_already_has_its_turn_cannot_forget_a_reply_in_the_pause() {
    let b = Bench::new();
    let backup = b.store.back_up().unwrap();
    let ready = b.store.get_ready_to_go_back(&backup.dir).unwrap();
    b.clock.clock.advance(8 * 24 * HOUR);
    b.store.forget_old_replies().unwrap();
    assert_eq!(
        common::one::<i64>(&b.store, "SELECT count(reply) FROM requests"),
        2
    );
    ready.give_up();
}
