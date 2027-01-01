//! What only the inside of `backup.rs` can reach: who may say what while someone
//! else holds the store's writer, so that nothing can be told.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use tempfile::TempDir;

use super::{LATE, Made, Running, Second, lock};
use crate::backup_files::Lacking;
use crate::backup_keep::snapshots_in;
use crate::backup_let_go::Meddle;
use crate::backup_make::DATABASE;
use crate::backup_second::Choice;
use crate::testing::{Bench, owner_ctx};
use crate::{Snapshot, Store};

const LONG: Duration = Duration::from_secs(20);
/// Long enough for whoever can go on to do so.
const SOON: Duration = Duration::from_millis(100);

fn until(what: &str, done: impl Fn() -> bool) {
    let since = Instant::now();
    while !done() {
        assert!(since.elapsed() < LONG, "never {what}");
        thread::sleep(Duration::from_millis(1));
    }
}

/// Does `first` while another thread wants to do `other`, which needs the
/// store's writer and doesn't get it until `first` is done.
fn while_it_waits(store: &Store, other: impl FnOnce() + Send, first: impl FnOnce()) {
    thread::scope(|s| {
        let (tell, holding) = mpsc::channel();
        let (let_go, wait) = mpsc::channel::<()>();
        s.spawn(move || {
            store
                .with_writer(|_| {
                    tell.send(()).unwrap();
                    let _ = wait.recv_timeout(LONG);
                    Ok(())
                })
                .unwrap();
        });
        holding.recv_timeout(LONG).unwrap();
        s.spawn(other);
        first();
        let_go.send(()).unwrap();
    });
}

/// The folder that is made in the chosen one.
fn choose(b: &Bench, place: &Path) -> PathBuf {
    let from = b.store.second_folder().unwrap().map(|one| one.chosen);
    b.store
        .set_second_backup_folder(&owner_ctx(), Some(place), from.as_deref())
        .unwrap();
    b.store.second_choice().unwrap().folder.unwrap()
}

/// A backup that counts and lacks these files.
fn made(missing: &[&str]) -> Made {
    Made {
        snapshot: Snapshot {
            at: 0,
            dir: PathBuf::new(),
            bytes: 0,
        },
        version: 1,
        mend: Default::default(),
        mend_why: None,
        is_usable: true,
        read_parts: Vec::new(),
        checked_doubted: Default::default(),
        missing: missing.iter().map(|sha| (*sha).to_owned()).collect(),
    }
}

fn told(b: &Bench) -> Vec<String> {
    let open = b.store.open_asks().unwrap();
    open.into_iter().map(|ask| ask.question).collect()
}

/// One backup for each of the last days before the bench's clock. Without them there is a gap
/// before the next one, and what is just before a gap stays.
fn the_last_days(top: &Path) {
    for day in 12..=14 {
        let one = top.join(format!("2023-11-{day}T12-00-00Z"));
        fs::create_dir_all(&one).unwrap();
        fs::write(one.join(DATABASE), "").unwrap();
    }
}

/// It has its name then, and all that was saved until then is in it. Clearing old ones
/// waits for the next backup, because nothing more is done in a folder like that.
#[test]
fn a_backup_with_its_name_counts_even_if_a_file_goes_then() {
    let b = Bench::quick();
    let top = b.store.backups();
    // Of two in one hour that long ago, the older one isn't kept.
    let [old, _] = ["2001-01-01T00-00-00Z", "2001-01-01T00-30-00Z"].map(|name| {
        fs::create_dir_all(top.join(name)).unwrap();
        fs::write(top.join(name).join(DATABASE), "").unwrap();
        top.join(name)
    });
    the_last_days(&top);
    let aside = TempDir::new().unwrap();
    let (now, new) = (b.store.now(), top.join("2023-11-14T22-13-20Z"));
    for name in ["nonlinear.db-wal", "nonlinear.db", "nonlinear.lock"] {
        fs::rename(b.dir.path().join(name), aside.path().join("aside")).unwrap();
        b.store.clear_own(now, &new);
        fs::rename(aside.path().join("aside"), b.dir.path().join(name)).unwrap();
        assert!(old.exists(), "{name}: nothing may be cleared then");
    }
    b.store.clear_own(now, &new);
    assert!(!old.exists(), "with everything in its place it goes");
}

#[test]
fn a_slow_first_copy_does_not_leave_newer_work_only_in_the_log_at_a_stop() {
    let b = Bench::new();
    let store = &b.store;
    let id = b.issue("one");
    thread::scope(|scope| {
        store.while_no_first_copy(|| {
            let mut other = store.own_reader().unwrap();
            let reading = other.transaction().unwrap();
            reading
                .query_row("SELECT count(*) FROM comments", [], |_| Ok(()))
                .unwrap();
            store.comment(&owner_ctx(), &id, "newer").unwrap();
            store.stop_saving().unwrap();
            let (send, wait) = mpsc::channel();
            scope.spawn(move || send.send(store.fold_in_the_log()).unwrap());
            // Hold the older view past the usual wait for another program.
            let early = wait.recv_timeout(crate::store::BUSY_TIMEOUT + Duration::from_secs(1));
            assert!(
                early.is_err(),
                "it gave up while making its own copy: {early:?}"
            );
            drop(reading);
            wait.recv_timeout(LONG).unwrap().unwrap();
        });
    });
    let place = TempDir::new().unwrap();
    let alone = place.path().join(DATABASE);
    fs::copy(store.dir().join(DATABASE), &alone).unwrap();
    let body: String = rusqlite::Connection::open(alone)
        .unwrap()
        .query_row("SELECT body FROM comments", [], |row| row.get(0))
        .unwrap();
    assert_eq!(body, "newer");
}

#[test]
fn a_second_copy_keeps_its_place_until_it_is_told_of() {
    let b = Bench::quick();
    let disk = TempDir::new().unwrap();
    let own = choose(&b, disk.path());
    let running = &b.store.running;
    let mut first = made(&[]);
    // It fails, because there is nothing to copy.
    let fails = || {
        b.store
            .second_step(&mut first, 0, b.store.now(), &|_| (), &Meddle::NOT)
            .unwrap();
    };
    while_it_waits(&b.store, fails, || {
        until("copied", || {
            lock(&running.second).get(&own).is_some_and(Option::is_none)
        });
        assert!(running.begin(&own, 0).is_none(), "it isn't told of yet");
        assert!(!running.is_late(&own, b.store.now() + LATE), "it has ended");
    });
    assert_eq!(told(&b).len(), 1, "{:?}", told(&b));
    assert!(running.begin(&own, 0).is_some());
}

/// Whoever finds it busy may have to wait before it can say that it's late.
#[test]
fn a_second_copy_that_ends_meanwhile_isnt_called_late() {
    for ends in [false, true] {
        let b = Bench::quick();
        let disk = TempDir::new().unwrap();
        let own = choose(&b, disk.path());
        let now = b.store.now();
        let place = b.store.running.begin(&own, now - LATE).unwrap();
        let mut first = made(&[]);
        let finds_it_busy = || {
            b.store
                .second_step(&mut first, 0, now, &|_| (), &Meddle::NOT)
                .unwrap();
        };
        while_it_waits(&b.store, finds_it_busy, || {
            thread::sleep(SOON);
            if ends {
                place.has_ended();
            }
        });
        assert_eq!(told(&b).len(), usize::from(!ends), "{:?}", told(&b));
    }
}

#[test]
fn an_older_backup_says_nothing_of_the_files_once_a_newer_one_counts() {
    for newer in [false, true] {
        let b = Bench::quick();
        let id = b.issue("one");
        let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
        b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
        let disk = TempDir::new().unwrap();
        choose(&b, disk.path());
        let choice = b.store.second_choice().unwrap();
        let first = made(&[&sha]);
        let copied = Second::Copied(made(&[]));
        let tells = || {
            b.store
                .tell(&first, Some(0), 0, Some(&choice), copied)
                .unwrap();
        };
        while_it_waits(&b.store, tells, || {
            thread::sleep(SOON);
            if newer {
                b.store.running.made.fetch_add(1, Ordering::SeqCst);
            }
        });
        assert_eq!(told(&b).len(), usize::from(!newer), "{:?}", told(&b));
    }
}

#[test]
fn a_newer_report_wins_even_between_the_notice_and_the_note() {
    let b = Bench::new();
    let id = b.issue("one");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    let store = Arc::new(b.store);
    // Only the live file needs mending, so neither backup changes the counts.
    let mut first = made(&[]);
    first.mend.insert(sha);
    let weak = Arc::downgrade(&store);
    let (sent, reported) = mpsc::channel();
    store.when_changed(Box::new(move |_| {
        let store = weak.upgrade().unwrap();
        if store.running.made.load(Ordering::SeqCst) == 0 {
            sent.send(store.back_up()).unwrap();
        }
    }));
    store
        .tell(&first, Some(0), store.now(), None, Second::NotChosen)
        .unwrap();
    reported.try_recv().unwrap().unwrap();
    assert_eq!(store.read(Lacking::of).unwrap(), Lacking::default());
    let open = store.open_asks().unwrap();
    assert!(
        !open.iter().any(|ask| ask.question.contains("a.txt")),
        "{open:?}"
    );
}

/// The same for a choice.
#[test]
fn what_came_of_a_folder_concerns_nobody_once_another_is_chosen() {
    for chosen in [false, true] {
        let b = Bench::quick();
        let disk = TempDir::new().unwrap();
        choose(&b, disk.path());
        // As the backup read it.
        let choice = b.store.second_choice().unwrap();
        let first = made(&[]);
        // An earlier one found that the folder lacks a file.
        let lacks = Second::Copied(made(&["0123"]));
        b.store
            .tell(&first, Some(0), 0, Some(&choice), lacks)
            .unwrap();
        if chosen {
            choose(&b, disk.path());
        }
        let failed = Second::Failed(crate::CoreError::Invalid("gone".into()));
        b.store
            .tell(&first, Some(0), 0, Some(&choice), failed)
            .unwrap();
        assert_eq!(told(&b).len(), usize::from(!chosen), "{:?}", told(&b));
        let known = b.store.read(Lacking::of).unwrap().all();
        assert_eq!(known.len(), usize::from(!chosen), "{known:?}");

        // Or while none was.
        let none = Choice {
            kept: None,
            folder: None,
        };
        let before = told(&b);
        b.store
            .tell(&first, Some(0), 0, Some(&none), Second::NotChosen)
            .unwrap();
        assert_eq!(told(&b), before);
    }

    // Also if it is chosen while the backup waits to tell.
    let b = Bench::quick();
    let disk = TempDir::new().unwrap();
    choose(&b, disk.path());
    let choice = b.store.second_choice().unwrap();
    let first = made(&[]);
    let failed = Second::Failed(crate::CoreError::Invalid("gone".into()));
    let both = || {
        thread::scope(|s| {
            s.spawn(|| choose(&b, disk.path()));
            thread::sleep(SOON);
            s.spawn(|| {
                b.store
                    .tell(&first, Some(0), 0, Some(&choice), failed)
                    .unwrap()
            });
        });
    };
    while_it_waits(&b.store, both, || thread::sleep(3 * SOON));
    assert_eq!(told(&b), [""; 0]);
}

/// The new folder's disk may be slow too, and has three hours of its own.
#[test]
fn each_folder_has_a_time_of_its_own() {
    let running = Running::default();
    let (old, new) = (Path::new("/one"), Path::new("/other"));
    let _hangs = running.begin(old, 0).unwrap();
    let _slow = running.begin(new, LATE).unwrap();
    for (folder, now, late) in [
        (old, LATE, true),
        (new, LATE, false),
        (new, 2 * LATE - 1, false),
        (new, 2 * LATE, true),
        (Path::new("/none"), 9 * LATE, false),
    ] {
        assert_eq!(running.is_late(folder, now), late, "{folder:?} at {now}");
    }
}

#[test]
fn a_place_goes_back_after_a_crash_too() {
    let running = Running::default();
    let folder = Path::new("/one");
    let crashed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let _place = running.begin(folder, 0);
        panic!("as a mistake in a copy would");
    }));
    assert!(crashed.is_err());
    let place = running.begin(folder, 0);
    assert!(place.is_some());
    assert!(running.begin(folder, 0).is_none());
    assert!(running.begin(Path::new("/other"), 0).is_some());
}

/// Another data folder in the place of the bench's own, which is put aside.
struct Swapped {
    aside: TempDir,
}

impl Swapped {
    /// `fill` is given the folder that comes, before it is there.
    fn new(b: &Bench, fill: impl FnOnce(&Path)) -> Swapped {
        let aside = TempDir::new().unwrap();
        let other = aside.path().join("other");
        fs::create_dir(&other).unwrap();
        fill(&other);
        fs::rename(b.dir.path(), aside.path().join("own")).unwrap();
        fs::rename(&other, b.dir.path()).unwrap();
        Swapped { aside }
    }

    fn put_back(self, b: &Bench) {
        fs::rename(b.dir.path(), self.aside.path().join("other")).unwrap();
        fs::rename(self.aside.path().join("own"), b.dir.path()).unwrap();
    }
}

/// Checking a large database takes a while.
#[test]
fn a_folder_that_was_swapped_during_the_check_gets_nothing() {
    let b = Bench::quick();
    let conn = b.store.own_reader().unwrap();
    let copy = || b.store.copy_checked(&conn, b.store.now(), &|_| ());
    let swapped = Swapped::new(&b, |_| ());
    let said = copy().map(|made| made.snapshot).unwrap_err().to_string();
    assert!(said.contains("moved or replaced"), "{said}");
    assert_eq!(fs::read_dir(b.dir.path()).unwrap().count(), 0);

    swapped.put_back(&b);
    copy().unwrap();
}

#[test]
fn old_backups_in_a_folder_that_was_swapped_are_left_alone() {
    let b = Bench::quick();
    let made = b.store.back_up().unwrap();
    // Two of the same hour, and only the newer one of them stays.
    let old = Path::new("backups/2023-10-20T10-10-00Z");
    let plant = |dir: &Path| {
        for one in [old, Path::new("backups/2023-10-20T10-50-00Z")] {
            fs::create_dir_all(dir.join(one)).unwrap();
            fs::write(dir.join(one).join(DATABASE), "an old one").unwrap();
        }
    };
    plant(b.dir.path());
    the_last_days(&b.store.backups());
    let clear = || b.store.clear_own(b.store.now(), &made.dir);
    let swapped = Swapped::new(&b, plant);
    clear();
    assert!(b.dir.path().join(old).exists());

    swapped.put_back(&b);
    clear();
    assert!(!b.dir.path().join(old).exists());
}

/// Two programs that start in the same second name their backups alike.
#[test]
fn a_second_copy_is_never_made_of_another_folders_backup() {
    let b = Bench::quick();
    let first = b.store.first_copy(b.store.now(), &|_| ()).unwrap();
    let disk = TempDir::new().unwrap();
    let own = choose(&b, disk.path());
    let copy = || b.store.second_copy(&own, &first, b.store.now(), &|_| ());
    let swapped = Swapped::new(&b, |dir| {
        let theirs = first.snapshot.dir.strip_prefix(b.store.dir()).unwrap();
        fs::create_dir_all(dir.join(theirs)).unwrap();
        fs::copy(
            first.snapshot.dir.join(DATABASE),
            dir.join(theirs).join(DATABASE),
        )
        .unwrap();
    });
    let Second::Failed(error) = copy() else {
        panic!("it was made");
    };
    assert!(error.to_string().contains("moved or replaced"), "{error}");
    assert_eq!(snapshots_in(&own).unwrap().len(), 0);

    swapped.put_back(&b);
    assert!(matches!(copy(), Second::Copied(_)));
}

#[test]
fn only_a_newer_copy_of_the_current_choice_moves_the_clock() {
    let b = Bench::quick();
    let disk = TempDir::new().unwrap();
    choose(&b, disk.path());
    let old = b.store.second_choice().unwrap();
    choose(&b, disk.path());
    let current = b.store.second_choice().unwrap();
    let latest = || b.store.second_folder().unwrap().unwrap().last_copy;
    b.store.note_second_copy(&current, 20, false, None).unwrap();
    b.store.note_second_copy(&current, 10, false, None).unwrap();
    assert_eq!(latest(), Some(20));
    b.store.note_second_copy(&old, 30, false, None).unwrap();
    assert_eq!(latest(), Some(20));
}

#[test]
fn the_copy_after_going_back_does_not_clear_a_warning_about_the_restored_files() {
    let b = Bench::quick();
    let disk = TempDir::new().unwrap();
    let folder = choose(&b, disk.path());
    let snapshot = b.store.backup_of_now().unwrap().snapshot;
    drop(b.store);
    let store = Store::open(crate::Home::open(b.dir.path()).unwrap(), b.clock).unwrap();
    store.start_worked().unwrap();
    let choice = store.second_choice().unwrap();
    store
        .tell(&made(&["0123"]), Some(0), 0, Some(&choice), Second::Away)
        .unwrap();
    let before = store.read(Lacking::of).unwrap();
    assert!(!before.all().is_empty());
    store.copy_after_going_back(snapshot, &folder).unwrap();
    assert_eq!(store.read(Lacking::of).unwrap(), before);
}

#[test]
fn a_missing_second_disk_during_mending_says_to_connect_the_second_disk() {
    let b = Bench::new();
    let id = b.issue("one");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    let disk = TempDir::new().unwrap();
    let own = choose(&b, disk.path());
    let choice = b.store.second_choice().unwrap();
    let mut first = made(&[&sha]);
    first.mend.insert(sha.clone());
    // The second disk disappeared right before mending from it.
    let missing = disk.path().join("gone");
    b.store.mend_files(&mut first, &missing, true);
    let copied = Second::Copied(made(&[]));
    b.store
        .tell(&first, Some(0), b.store.now(), Some(&choice), copied)
        .unwrap();
    let notices = told(&b);
    assert_eq!(notices.len(), 1, "{notices:?}");
    assert!(
        notices[0].contains("Connect the disk with your second backups"),
        "expected second-disk advice, got: {}",
        notices[0]
    );
    let _ = own;
}

/// Minor 7 check 1: `mend_files` checks `is_in_place` before `checked_copy` writes into `files/tmp`.
#[test]
fn mending_checks_in_place_before_copying_a_replacement() {
    let b = Bench::new();
    let id = b.issue("one");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    b.store.back_up().unwrap();
    let live = b.store.blob_path(&sha).unwrap();
    fs::write(&live, b"bad").unwrap();

    let mut first = made(&[]);
    first.mend.insert(sha.clone());
    let swapped = Swapped::new(&b, |_| ());
    let own_backups = swapped.aside.path().join("own/backups");
    b.store.mend_files(&mut first, &own_backups, false);
    assert_eq!(
        fs::read_dir(b.dir.path()).unwrap().count(),
        0,
        "swapped folder was written into before the check"
    );
    assert!(first.mend.contains(&sha));
    swapped.put_back(&b);
}

/// Minor 7 check 2: `mend_files` rechecks `is_in_place` inside `put_back` after waiting for
/// `while_no_first_copy`, even when the swapped folder already holds a whole copy so `put_file_back`
/// would not even run.
#[test]
fn mending_from_second_rechecks_in_place_after_waiting_for_first_copy() {
    let b = Bench::new();
    let disk = TempDir::new().unwrap();
    let own = choose(&b, disk.path());
    let id = b.issue("one");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    b.store.back_up().unwrap();
    let live = b.store.blob_path(&sha).unwrap();
    fs::write(&live, b"bad").unwrap();
    fs::write(
        b.store.backups().join("files").join(&sha[..2]).join(&sha),
        b"bad",
    )
    .unwrap();

    let mut first = made(&[&sha]);
    first.mend.insert(sha.clone());
    let held = lock(&b.store.running.first);
    thread::scope(|s| {
        let store = &b.store;
        let own = &own;
        let first = &mut first;
        let worker = s.spawn(move || {
            store.mend_files(first, own, true);
        });
        // `checked_copy` creates a temporary copy in `files/tmp` before blocking on `running.first`.
        let tmp = b.dir.path().join("files/tmp");
        until("replacement copy written", || {
            fs::read_dir(&tmp)
                .ok()
                .is_some_and(|mut entries| entries.next().is_some())
        });
        // Swap the folder for another that already has a whole file, so `is_whole` would be true
        // and `put_file_back` would be skipped if `put_back` did not recheck `is_in_place`.
        let swapped = Swapped::new(&b, |other| {
            let folder = other.join("files").join(&sha[..2]);
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join(&sha), b"right").unwrap();
        });
        drop(held);
        worker.join().unwrap();
        assert!(
            !b.dir.path().join("backups").exists(),
            "swapped folder received a backup file copy"
        );
        swapped.put_back(&b);
    });
    assert!(first.mend.contains(&sha));
    assert!(first.missing.contains(&sha));
}

/// If the backup folder can't be read when `tell` checks whether the clock jumped ahead,
/// nothing about the `JUMPED` notice may change — it must stay open.
#[test]
fn an_unreadable_backup_folder_does_not_close_the_clock_notice() {
    use std::os::unix::fs::PermissionsExt;
    struct RestoreMode(PathBuf);
    impl Drop for RestoreMode {
        fn drop(&mut self) {
            let _ = fs::set_permissions(&self.0, fs::Permissions::from_mode(0o700));
        }
    }

    const DAY: crate::Ms = 24 * 60 * 60_000;
    let b = Bench::quick();
    // Two backups in the same hour so stage pruning would drop the earlier one once old.
    b.store.back_up().unwrap();
    b.clock.advance(60_000);
    b.store.back_up().unwrap();
    // Jump ahead more than a month (`JUMP = 32 days`) so `waits_for_the_clock` raises `JUMPED`.
    b.clock.advance(40 * DAY);
    b.store.back_up().unwrap();

    let clock_notice = crate::backup_notices::JUMPED.what;
    assert!(
        told(&b).iter().any(|text| text.starts_with(clock_notice)),
        "clock notice must be open before the unreadable tell: {:?}",
        told(&b)
    );

    let backups = b.store.backups();
    let guard = RestoreMode(backups.clone());
    fs::set_permissions(&backups, fs::Permissions::from_mode(0o000)).unwrap();
    b.store
        .tell(&made(&[]), None, b.store.now(), None, Second::NotChosen)
        .unwrap();
    drop(guard);

    assert!(
        told(&b).iter().any(|text| text.starts_with(clock_notice)),
        "unreadable backup folder closed the clock notice: {:?}",
        told(&b)
    );
}

#[test]
fn a_copy_after_going_back_is_not_a_success_after_release() {
    let b = Bench::new();
    let disk = TempDir::new().unwrap();
    let folder = choose(&b, disk.path());
    let snapshot = b.store.backup_of_now().unwrap().snapshot;
    let result = b.store.copy_after_in_steps(snapshot, &folder, &|_| {
        assert!(b.store.end_without_waiting());
    });
    assert!(
        matches!(result, Err(crate::CoreError::Stopping)),
        "{result:?}"
    );
}

#[test]
fn after_release_even_cleanup_leaves_a_sleeping_disk_alone() {
    let b = Bench::new();
    let disk = TempDir::new().unwrap();
    let folder = choose(&b, disk.path());
    let snapshot = b.store.backup_of_now().unwrap().snapshot;
    let (asleep, sleeping) = mpsc::channel();
    let (done, finished) = mpsc::channel();
    thread::scope(|scope| {
        scope.spawn(|| {
            let _ = b.store.copy_after_in_steps(snapshot, &folder, &|_| {
                assert!(b.store.end_without_waiting());
                asleep
                    .send(crate::disk_look::stand_in::a_disk_that_hangs(&folder))
                    .unwrap();
            });
            done.send(()).unwrap();
        });
        let _disk = sleeping.recv_timeout(LONG).unwrap();
        finished.recv_timeout(Duration::from_secs(2)).unwrap();
    });
}

#[test]
fn a_disk_that_wakes_after_release_gets_no_more_instructions() {
    let disk = TempDir::new().unwrap();
    let folder = disk.path();
    // The disk first stopped answering while making the temporary file.
    let ours = || fs::read_dir(folder).unwrap().next().is_none();
    let error = crate::backup_second::explain(folder, &ours).unwrap_err();
    assert_eq!(error.kind(), std::io::ErrorKind::Interrupted);
    let left = fs::read_dir(folder).unwrap().next().unwrap().unwrap();
    assert_eq!(left.metadata().unwrap().len(), 0);
}

#[test]
fn an_interrupted_read_never_blames_the_copy_from_before_a_start() {
    for close in [false, true] {
        let b = Bench::quick();
        let top = b.store.backups();
        let part = top.join("files/aa");
        fs::create_dir_all(&part).unwrap();
        fs::write(part.join("a".repeat(64)), "unused").unwrap();
        let copies = b.dir.path().join("before-start");
        let copy = copies.join("3");
        fs::create_dir_all(&copy).unwrap();
        for name in [DATABASE, "nonlinear.db-wal"] {
            fs::copy(b.dir.path().join(name), copy.join(name)).unwrap();
        }

        let swapped = std::cell::Cell::new(None);
        let meddle = Meddle {
            before: &|_, step| {
                if step != crate::LetGoStep::Copying || !b.store.may_go_on() {
                    return;
                }
                // Pause inside through_a_copy, between copying the database and its log.
                if fs::read_dir(&copies).unwrap().flatten().any(|entry| {
                    crate::before_start::is_unfinished(&entry.file_name().to_string_lossy())
                        && entry.path().join(DATABASE).exists()
                }) {
                    if close {
                        assert!(b.store.end_without_waiting());
                    } else {
                        swapped.set(Some(Swapped::new(&b, |_| ())));
                    }
                }
            },
            ..Meddle::NOT
        };
        let look = b.store.let_go_in(
            super::BackupFolder::First,
            &top,
            &b.store.running.known,
            &meddle,
        );
        assert!(!b.store.may_go_on());
        if let Some(other) = swapped.take() {
            other.put_back(&b);
        }
        if let Some(went) = look {
            b.store.note_let_go(went, None);
        }
        let warnings = b.store.files_may_stay_longer();
        assert!(warnings.is_empty(), "{warnings:?}");
        assert!(b.store.take_let_go().is_empty());
    }
}

#[test]
fn clearing_checks_before_each_look_at_the_disk() {
    let top = TempDir::new().unwrap();
    for allowed in [false, true] {
        let checks = std::cell::Cell::new(0);
        super::clear_old(top.path(), 0, top.path(), &[], &|| {
            checks.set(checks.get() + 1);
            allowed
        });
        // Even an empty folder gets listed twice if the disk is still ours.
        assert_eq!(checks.get(), if allowed { 2 } else { 1 });
    }
}

fn second_disappears(during: &str) {
    let b = Bench::quick();
    let disk = TempDir::new().unwrap();
    let top = choose(&b, disk.path());
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"kept"[..]).unwrap();
    b.store
        .attach(&owner_ctx(), &b.issue("one"), "one.txt", &sha)
        .unwrap();
    let made = b.store.back_up().unwrap();
    let db = top.join(made.dir.file_name().unwrap()).join(DATABASE);
    let away = disk.path().join("unplugged");
    let meddle = Meddle {
        only_by_name: &|path| {
            let at = match during {
                "list" => path == top.join("files"),
                "backup" => path == db,
                _ => path == top,
            };
            if at && !away.exists() {
                fs::rename(&top, &away).unwrap();
                if during == "swap" {
                    fs::create_dir(&top).unwrap();
                }
            }
            false
        },
        ..Meddle::NOT
    };
    let look = b
        .store
        .let_go_in(
            super::BackupFolder::Second,
            &top,
            &super::Known::default(),
            &meddle,
        )
        .unwrap();
    assert!(away.is_dir());
    assert_eq!(look.nothing_because, Some(crate::Doubt::Moved), "{look:?}");
    if during != "swap" {
        // Trash can't give a last day for the copies on the missing disk.
        assert!(b.store.trashed().unwrap().backup_folder_unreadable);
    }
}

#[test]
fn unplugged_while_listing_files() {
    second_disappears("list");
}

#[test]
fn unplugged_while_reading_a_good_backup() {
    second_disappears("backup");
}

#[test]
fn an_empty_replacement_is_not_a_clean_look() {
    second_disappears("swap");
}

#[test]
fn release_during_the_first_look_at_the_folder_counts_for_nothing() {
    for present in [true, false] {
        let b = Bench::quick();
        let disk = TempDir::new().unwrap();
        let top = disk.path().join("second");
        if present {
            fs::create_dir(&top).unwrap();
        }
        let once = std::cell::Cell::new(true);
        let meddle = Meddle {
            keep_going: &|| {
                if once.replace(false) {
                    assert!(b.store.end_without_waiting());
                }
                true
            },
            ..Meddle::NOT
        };
        let look = b.store.let_go_in(
            super::BackupFolder::Second,
            &top,
            &super::Known::default(),
            &meddle,
        );
        assert!(look.is_none(), "{look:?}");
    }
}

#[test]
fn closing_the_writer_does_not_blame_an_empty_reader() {
    use rusqlite::trace::{TraceEvent, TraceEventCodes};
    let b = Bench::quick();
    let store = Arc::new(b.store);
    let top = store.backups();
    fs::create_dir_all(&top).unwrap();
    let (send, got) = mpsc::channel();
    let closing = Arc::clone(&store);
    let listen = move |_: TraceEvent<'_>| {
        let result = closing.needed_in(
            super::BackupFolder::First,
            &top,
            &closing.running.known,
            &Meddle::NOT,
        );
        let _ = send.send(result.map_err(|why| why.doubt));
    };
    store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_CLOSE, Some(listen))?))
        .unwrap();
    assert!(store.end_without_waiting());
    assert_eq!(got.try_recv().unwrap(), Ok(None));
}

#[test]
fn cleanup_stops_even_among_names_it_will_leave_alone() {
    let dir = TempDir::new().unwrap();
    let top = dir.path();
    for name in ["one", "two", "three"] {
        fs::write(top.join(name), "").unwrap();
    }
    let calls = std::cell::Cell::new(0);
    let more = || calls.replace(calls.get() + 1) == 0;
    crate::backup_keep::take_away_emptied(top, 0, top, &more);
    let emptied = calls.replace(0);
    crate::backup_keep::take_away_unfinished(top, &more);
    let partial = calls.replace(0);
    crate::before_start::take_away_unfinished(top, false, &more);
    let text = calls.replace(0);
    crate::files::remove_named(top, "save-", &more);
    let named = calls.replace(0);
    crate::files::remove_unfinished(top, &more);
    assert_eq!(
        [emptied, partial, text, named, calls.get()],
        [2, 2, 2, 2, 1]
    );
}

#[test]
fn stopped_cleanup_does_not_look_for_instructions() {
    let dir = TempDir::new().unwrap();
    let top = dir.path().join("unavailable");
    fs::write(&top, "").unwrap();
    let first = std::cell::Cell::new(true);
    crate::backup_second::explain(&top, &|| first.replace(false)).unwrap();
}

#[test]
fn stopping_in_a_list_skips_the_rest_and_the_files_set_aside() {
    for ahead in [true, false] {
        let b = Bench::quick();
        let disk = TempDir::new().unwrap();
        let top = disk.path();
        let files = top.join("files");
        fs::create_dir_all(files.join("aa")).unwrap();
        fs::create_dir(top.join("set-aside")).unwrap();
        let meddle = Meddle {
            only_by_name: &|path| {
                assert!(b.store.may_go_on(), "looked at {path:?} after release");
                if path == files {
                    assert!(b.store.end_without_waiting());
                }
                false
            },
            ..Meddle::NOT
        };
        let folder = super::BackupFolder::Second;
        let known = &b.store.running.known;
        if ahead {
            b.store.read_ahead(folder, top, known, &meddle);
        } else {
            assert!(b.store.let_go_in(folder, top, known, &meddle).is_none());
        }
        assert!(!b.store.may_go_on());
    }
}

#[test]
fn a_pause_during_the_scratch_copy_stops_before_reading_it() {
    let b = Bench::quick();
    let top = b.store.backups();
    fs::create_dir_all(&top).unwrap();
    let copy = b.dir.path().join("before-start/3");
    fs::create_dir_all(&copy).unwrap();
    for name in [DATABASE, "nonlinear.db-wal"] {
        fs::copy(b.dir.path().join(name), copy.join(name)).unwrap();
    }
    let paused = std::cell::Cell::new(false);
    let meddle = Meddle {
        keep_going: &|| !paused.get(),
        before: &|_, step| {
            if step == crate::LetGoStep::Copying {
                paused.set(true);
            }
            assert_ne!(step, crate::LetGoStep::CopyRead);
        },
        ..Meddle::NOT
    };
    let result = b.store.needed_in(
        super::BackupFolder::First,
        &top,
        &b.store.running.known,
        &meddle,
    );
    assert!(paused.get());
    assert_eq!(result, Ok(None));
}

#[test]
fn clearing_checks_each_entry_in_both_lists() {
    let dir = TempDir::new().unwrap();
    let top = dir.path();
    for name in ["one", "two", "three"] {
        fs::write(top.join(name), "").unwrap();
    }
    let calls = std::cell::Cell::new(0);
    super::clear_old(top, 0, top, &[], &|| {
        calls.set(calls.get() + 1);
        true
    });
    // Opening the folder and visiting its three entries, twice.
    assert_eq!(calls.get(), 8);
}

#[test]
fn a_pause_at_opening_leaves_the_file_unread() {
    let b = Bench::quick();
    let disk = TempDir::new().unwrap();
    let top = disk.path();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"one"[..]).unwrap();
    let part = top.join("files").join(&sha[..2]);
    fs::create_dir_all(&part).unwrap();
    fs::write(part.join(&sha), "one").unwrap();
    let paused = std::cell::Cell::new(false);
    let meddle = Meddle {
        keep_going: &|| !paused.get(),
        before: &|_, step| {
            if step == crate::LetGoStep::Opening {
                paused.set(true);
            }
            assert_ne!(step, crate::LetGoStep::Read);
        },
        ..Meddle::NOT
    };
    let look = b.store.let_go_in(
        super::BackupFolder::Second,
        top,
        &b.store.running.known,
        &meddle,
    );
    assert!(paused.get());
    assert!(look.is_none());
}
