//! What only the inside of `jobs.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::{Arc, Mutex};

use nonlinear_core::testing::TestClock;
use nonlinear_core::{Home, Store};
use tempfile::TempDir;

use super::forget_with;
use crate::door::{App, Settings};
use crate::log::Log;

fn with_log() -> (TempDir, App, Arc<Mutex<Vec<String>>>) {
    let dir = TempDir::new().unwrap();
    let home = Home::open(&dir.path().join("data")).unwrap();
    let store = Arc::new(Store::open(home, Arc::new(TestClock::new())).unwrap());
    let lines = Arc::<Mutex<Vec<String>>>::default();
    let settings = Settings {
        log: {
            let lines = Arc::clone(&lines);
            Log::new(move |line| lines.lock().unwrap().push(line.into()))
        },
        ..Settings::default()
    };
    let app = App::new(store, 0, settings).unwrap();
    (dir, app, lines)
}

#[test]
fn a_pause_in_the_middle_of_a_job_is_quiet() {
    use nonlinear_core::CoreError::GoingBack;
    let (_dir, app, lines) = with_log();
    let went = super::try_it(&app, "emptying", |_| Err::<(), _>(GoingBack));
    let ok = super::attempt(&app, "cleanup", true, |_| Err(GoingBack));
    super::telling(&app.store, &app.settings.log, || Err(GoingBack));
    let result = super::backup_job(&app.store, &app.settings.log, &app.live, |_, _| {
        Err(GoingBack)
    });
    assert!(matches!(result.recv().unwrap(), Err(GoingBack)));
    let lines = lines.lock().unwrap();
    assert!(lines.is_empty(), "{lines:?}");
    assert!(ok && matches!(went, super::Went::Nowhere));
}

/// It would refuse a start that has worked, or end all the regular jobs.
#[test]
fn a_crash_while_forgetting_what_was_told_is_one_line_and_nothing_else() {
    let (_dir, app, lines) = with_log();
    for _ in 0..3 {
        forget_with(&app, |_| panic!("a secret in a crash"));
    }
    let lines = lines.lock().unwrap();
    let words = "forgetting what the owner has been told crashed";
    assert_eq!(lines.len(), 1, "{lines:?}");
    assert!(lines[0].ends_with(words), "{lines:?}");
}

#[test]
fn a_pause_while_emptying_keeps_the_wait_and_the_open_notice() {
    use nonlinear_core::Trouble;
    use nonlinear_core::testing::owner_ctx;
    use serde_json::Value;
    use std::time::{Duration, Instant};

    let (_dir, app, _lines) = with_log();
    let store = app.store.clone();
    let backup = store.back_up().unwrap();
    store
        .write(&owner_ctx(), "empty", &(), |tx| {
            tx.conn.execute(
                "INSERT INTO settings VALUES('emptying', ?1)",
                [r#"{"only_files":true,"written_anew":true}"#],
            )?;
            tx.event("empty", None, Value::Null, Value::Null)
        })
        .unwrap();
    store.tell_trouble(Trouble::Emptying, true).unwrap();
    let open = store.open_asks().unwrap();
    assert!(!open.is_empty());
    let mut jobs = super::Jobs::new(Arc::new(app));
    let now = store.now();
    jobs.emptying.failed_at(now);
    // Stop the retry just as it takes the writer to record that it finished.
    let (send, wait) = std::sync::mpsc::channel();
    let mut once = Some(send);
    let weak = Arc::downgrade(&store);
    store
        .with_writer(|c| {
            c.progress_handler(
                1,
                Some(move || {
                    if let Some(send) = once.take() {
                        let store = weak.upgrade().unwrap();
                        send.send(()).unwrap();
                        let since = Instant::now();
                        while !store.is_going_back() && since.elapsed() < Duration::from_secs(10) {
                            std::thread::yield_now();
                        }
                    }
                    false
                }),
            )?;
            Ok(())
        })
        .unwrap();
    let retry = std::thread::spawn(move || {
        jobs.finish_emptying(now + super::MINUTE);
        jobs.emptying
    });
    wait.recv_timeout(Duration::from_secs(10)).unwrap();
    let ready = store.get_ready_to_go_back(&backup.dir).unwrap();
    let pause = retry.join().unwrap();
    ready.give_up();
    assert_eq!((pause.failed, pause.last), (1, Some(now)));
    assert_eq!(store.open_asks().unwrap(), open);
}

#[test]
fn when_the_server_stops_the_backup_leaves_its_files_alone() {
    let b = nonlinear_core::testing::Bench::new();
    let store = Arc::new(b.store);
    let live = Arc::new(crate::live::Live::new().unwrap());
    let sha = "0".repeat(64);
    let dir = b.dir.path().join("backups/files/00");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join(&sha), b"changed").unwrap();
    live.end();
    super::back_up(&store, &Log::new(|_| ()), &live)
        .recv()
        .unwrap()
        .unwrap();
    assert!(store.files_may_stay_longer().is_empty());
}

#[test]
fn a_backup_job_due_during_the_pause_leaves_the_files_alone() {
    let (_dir, app, _) = with_log();
    let store = &app.store;
    let first = store.back_up().unwrap();
    store.take_let_go();
    let ready = store.get_ready_to_go_back(&first.dir).unwrap();
    let result = super::back_up(store, &app.settings.log, &app.live)
        .recv()
        .unwrap();
    assert!(store.take_let_go().is_empty());
    assert!(matches!(result, Err(nonlinear_core::CoreError::GoingBack)));
    ready.give_up();
}
