//! What only the inside of `backup.rs` can reach: who may say what while someone
//! else holds the store's writer, so that nothing can be told.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use tempfile::TempDir;

use super::{LATE, Made, Running, Second, lock};
use crate::backup_files::Lacking;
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
    b.store
        .set_second_backup_folder(&owner_ctx(), Some(place))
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
        missing: missing.iter().map(|sha| (*sha).to_owned()).collect(),
    }
}

fn told(b: &Bench) -> Vec<String> {
    let open = b.store.open_asks().unwrap();
    open.into_iter().map(|ask| ask.question).collect()
}

#[test]
fn a_second_copy_keeps_its_place_until_it_is_told_of() {
    let b = Bench::new();
    let disk = TempDir::new().unwrap();
    let own = choose(&b, disk.path());
    let running = &b.store.running;
    let first = made(&[]);
    // It fails, because there is nothing to copy.
    let fails = || {
        b.store
            .second_step(&first, 0, b.store.now(), &|_| ())
            .unwrap();
    };
    while_it_waits(&b.store, fails, || {
        until("copied", || {
            lock(&running.second).get(&own).is_some_and(Option::is_none)
        });
        thread::sleep(SOON);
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
        let b = Bench::new();
        let disk = TempDir::new().unwrap();
        let own = choose(&b, disk.path());
        let now = b.store.now();
        let place = b.store.running.begin(&own, now - LATE).unwrap();
        let first = made(&[]);
        let finds_it_busy = || {
            b.store.second_step(&first, 0, now, &|_| ()).unwrap();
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
        let b = Bench::new();
        let id = b.issue("one");
        let (sha, _) = b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
        b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
        let disk = TempDir::new().unwrap();
        choose(&b, disk.path());
        let choice = b.store.second_choice().unwrap();
        let first = made(&[&sha]);
        let copied = Second::Copied(made(&[]));
        let tells = || {
            b.store.tell(&first, 0, 0, Some(&choice), copied).unwrap();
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

/// The same for a choice.
#[test]
fn what_came_of_a_folder_concerns_nobody_once_another_is_chosen() {
    for chosen in [false, true] {
        let b = Bench::new();
        let disk = TempDir::new().unwrap();
        choose(&b, disk.path());
        // As the backup read it.
        let choice = b.store.second_choice().unwrap();
        let first = made(&[]);
        // An earlier one found that the folder lacks a file.
        let lacks = Second::Copied(made(&["0123"]));
        b.store.tell(&first, 0, 0, Some(&choice), lacks).unwrap();
        if chosen {
            choose(&b, disk.path());
        }
        let failed = Second::Failed(crate::CoreError::Invalid("gone".into()));
        b.store.tell(&first, 0, 0, Some(&choice), failed).unwrap();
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
            .tell(&first, 0, 0, Some(&none), Second::NotChosen)
            .unwrap();
        assert_eq!(told(&b), before);
    }

    // Also if it is chosen while the backup waits to tell.
    let b = Bench::new();
    let disk = TempDir::new().unwrap();
    choose(&b, disk.path());
    let choice = b.store.second_choice().unwrap();
    let first = made(&[]);
    let failed = Second::Failed(crate::CoreError::Invalid("gone".into()));
    let both = || {
        thread::scope(|s| {
            s.spawn(|| choose(&b, disk.path()));
            thread::sleep(SOON);
            s.spawn(|| b.store.tell(&first, 0, 0, Some(&choice), failed).unwrap());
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
