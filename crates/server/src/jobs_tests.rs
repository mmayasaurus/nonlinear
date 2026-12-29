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
fn telling_the_owner_later_marks_only_the_answers_cut_off_before_this_start() {
    use nonlinear_core::testing::{Bench, owner_ctx};
    use nonlinear_core::{AiProgram, ChatPlace, NewChat, SaidState};
    use serde_json::Value;
    use std::fs;

    let writing = |store: &Store| {
        let new = NewChat {
            place: ChatPlace::Account {
                program: AiProgram::ALL[0],
                account: None,
            },
            model: "1".into(),
        };
        let chat = store.chat_new(&owner_ctx(), &new).unwrap();
        let said = store.chat_say(&owner_ctx(), chat, "hello", &[]).unwrap();
        store.chat_take(said).unwrap().unwrap();
        chat
    };
    let b = Bench::new();
    let old = writing(&b.store);
    b.store.fold_in_the_log().unwrap();
    // The log is missing and there is nowhere to leave the warning.
    let dir = TempDir::new().unwrap();
    let data = dir.path().join("data");
    fs::create_dir(&data).unwrap();
    fs::copy(b.dir.path().join("nonlinear.db"), data.join("nonlinear.db")).unwrap();
    fs::write(data.join("server.json"), "{}").unwrap();
    fs::write(data.join("before-start"), "taken").unwrap();
    let home = Home::open(&data).unwrap();
    let store = Arc::new(Store::open(home, Arc::new(TestClock::new())).unwrap());
    assert!(store.found().not_noted.is_some());
    let settings = Settings {
        log: Log::new(|_| {}),
        ..Settings::default()
    };
    let app = Arc::new(App::new(store.clone(), 0, settings).unwrap());
    store.start_worked().unwrap();
    let change = |sql: &str| {
        store
            .write(&owner_ctx(), "change", &sql, |tx| {
                tx.conn.execute_batch(sql)?;
                tx.event("change", None, Value::Null, Value::Null)
            })
            .unwrap();
    };
    change(
        "CREATE TRIGGER no_notice BEFORE INSERT ON asks
            BEGIN SELECT RAISE(ABORT, 'not yet'); END",
    );
    super::tell_what_was_found(&app);
    let state = |chat| store.chat(chat, None).unwrap().said[1].state.clone();
    assert!(store.open_asks().unwrap().is_empty());
    assert_eq!(state(old), SaidState::Coming);
    let new = writing(&store);
    change("DROP TRIGGER no_notice");
    let mut jobs = super::Jobs::new(app);
    jobs.last_backup = Some(store.now());
    jobs.round();
    assert_eq!(store.open_asks().unwrap().len(), 1);
    assert_eq!(state(old), SaidState::Stopped);
    jobs.round();
    assert_eq!(state(new), SaidState::Coming);
}

#[test]
fn a_pause_leaves_unattached_files_until_the_next_round() {
    use nonlinear_core::testing::{Bench, owner_ctx};
    let b = Bench::new();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"words"[..]).unwrap();
    let path = b.store.blob_path(&sha).unwrap();
    b.clock.advance(super::DAY);
    let app = Arc::new(App::new(Arc::new(b.store), 1, Settings::default()).unwrap());
    let mut jobs = super::Jobs::new(app.clone());
    // Only the daily clearing is due.
    jobs.last_backup = Some(app.store.now());
    app.stop_chats().unwrap();
    jobs.round();
    assert!(path.exists());
    app.allow_chats();
    jobs.round();
    assert!(!path.exists());
}

#[test]
fn a_pause_in_the_middle_of_a_job_is_quiet() {
    use nonlinear_core::CoreError::GoingBack;
    let (_dir, app, lines) = with_log();
    let went = super::try_it(&app, "emptying", |_| Err::<(), _>(GoingBack));
    let ok = super::attempt(&app, "cleanup", true, |_| Err(GoingBack));
    let stopped = super::attempt(&app, "cleanup", true, |_| {
        Err(nonlinear_core::CoreError::Stopping)
    });
    super::telling(&app.store, &app.settings.log, || Err(GoingBack));
    let result = super::backup_job(&app.store, &app.settings.log, &app.live, |_, _| {
        Err(GoingBack)
    });
    assert!(matches!(result.recv().unwrap(), Err(GoingBack)));
    let lines = lines.lock().unwrap();
    assert!(lines.is_empty(), "{lines:?}");
    assert!(ok && stopped && matches!(went, super::Went::Nowhere));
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

#[test]
fn a_pause_during_a_round_prevents_a_backup_in_that_round() {
    let (_dir, app, _lines) = with_log();
    let app = Arc::new(app);
    let mut jobs = super::Jobs::new(app.clone());
    let mut once = Some(Arc::downgrade(&app.store));
    app.store
        .with_writer(|c| {
            c.progress_handler(
                1,
                Some(move || {
                    if let Some(store) = once.take().and_then(|s| s.upgrade()) {
                        store.pause_removals(false);
                        store.allow_removals();
                    }
                    false
                }),
            )?;
            Ok(())
        })
        .unwrap();
    jobs.round();
    if let Some(backup) = jobs.last_backup() {
        let _ = backup.recv();
        panic!("started a backup after a pause");
    }
    jobs.round();
    jobs.last_backup().unwrap().recv().unwrap().unwrap();
}
