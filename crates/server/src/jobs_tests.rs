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
    telling_later(false);
}

#[test]
fn settling_a_backup_waits_for_the_notice_at_the_start_and_on_each_retry() {
    telling_later(true);
}

fn telling_later(from_backup: bool) {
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
    // A handoff has a later note of its own, with no answer still streaming.
    let reviewing = writing(&b.store);
    let answer = b.store.chat(reviewing, None).unwrap().said[1].id;
    b.store.chat_said(answer, SaidState::Whole).unwrap();
    b.store
        .refresh_action(
            &owner_ctx(),
            reviewing,
            answer,
            &nonlinear_wire::RefreshAction::Now,
        )
        .unwrap();
    let from = if from_backup {
        b.store.back_up().unwrap().dir
    } else {
        b.store.fold_in_the_log().unwrap();
        b.dir.path().to_owned()
    };
    // The log is missing and there is nowhere to leave the warning.
    let dir = TempDir::new().unwrap();
    let data = dir.path().join("data");
    fs::create_dir(&data).unwrap();
    fs::copy(from.join("nonlinear.db"), data.join("nonlinear.db")).unwrap();
    fs::write(data.join(nonlinear_wire::SERVER_FILE), "{}").unwrap();
    fs::write(data.join("before-start"), "taken").unwrap();
    let home = Home::open(&data).unwrap();
    let clock = Arc::new(TestClock::new());
    let store = Arc::new(Store::open(home, clock.clone()).unwrap());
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
            WHEN NEW.question LIKE 'Nonlinear was cut off%'
            BEGIN SELECT RAISE(ABORT, 'not yet'); END",
    );
    super::tell_what_was_found(&app);
    let state = |chat| store.chat(chat, None).unwrap().said[1].state.clone();
    assert_eq!(state(old), SaidState::Coming);
    assert!(store.open_asks().unwrap().is_empty());
    let mut jobs = super::Jobs::new(app);
    jobs.last_backup = Some(store.now());
    store.fold_in_the_log().unwrap();
    let log = data.join("nonlinear.db-wal");
    assert_eq!(fs::metadata(&log).unwrap().len(), 0);
    clock.advance(1_000);
    jobs.round();
    assert_eq!(fs::metadata(&log).unwrap().len(), 0);
    assert!(jobs.last_clearing.is_none());
    assert_eq!(state(old), SaidState::Coming);
    assert!(store.open_asks().unwrap().is_empty());
    let new = writing(&store);
    change("DROP TRIGGER no_notice");
    jobs.round();
    assert!(jobs.last_clearing.is_some());
    let notices = store.open_asks().unwrap();
    assert_eq!(notices.len(), 1 + usize::from(from_backup));
    assert!(
        notices
            .iter()
            .any(|a| a.question.contains("newest work may be missing"))
    );
    assert_eq!(
        notices
            .iter()
            .any(|a| a.question.contains("put back from a backup")),
        from_backup
    );
    assert_eq!(state(old), SaidState::Stopped);
    let interrupted = store.chat(reviewing, None).unwrap();
    assert!(interrupted.refresh.is_none());
    assert!(interrupted.said[2].words.contains("continues as before"));
    jobs.round();
    assert_eq!(state(new), SaidState::Coming);
    assert_eq!(store.open_asks().unwrap().len(), notices.len());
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
    assert!(!super::tell_then_settle(&app, true));
    let result = super::back_up(store, &app.settings.log, &app.live)
        .recv()
        .unwrap();
    assert!(store.take_let_go().is_empty());
    assert!(matches!(result, Err(nonlinear_core::CoreError::GoingBack)));
    ready.give_up();
}

/// If settling fails at start (for instance because another program holds the
/// database), regular rounds retry `after_going_back` until it succeeds once.
#[test]
fn a_round_retries_settling_a_backup_put_back_by_hand_until_it_works() {
    use nonlinear_core::testing::owner_ctx;
    use nonlinear_core::{Actor, Ctx, NewCrew, NewIssue, SignOn};
    use rusqlite::hooks::{AuthAction, Authorization};
    use uuid::Uuid;

    let clock = Arc::new(TestClock::new());
    let src_dir = TempDir::new().unwrap();
    let src = Store::open(
        Home::open(&src_dir.path().join("data")).unwrap(),
        clock.clone(),
    )
    .unwrap();
    src.start_worked().unwrap();
    src.add_team(&owner_ctx(), "TST", "Test").unwrap();
    let issue = src
        .create_issue(
            &owner_ctx(),
            NewIssue {
                fields: Vec::new(),
                team: Some("TST".into()),
                title: "Held".into(),
                description: String::new(),
                kind: None,
                priority: 0,
                area: None,
                status: None,
                project: None,
                milestone: None,
                parent: None,
                labels: Vec::new(),
                outside: false,
                owners: Vec::new(),
                cycle: None,
                estimate: None,
                starts_on: None,
                due_on: None,
                touches: Vec::new(),
                done_means: Vec::new(),
                files: Vec::new(),
            },
            true,
        )
        .unwrap();
    let (crew_id, _) = src
        .add_crew(
            &owner_ctx(),
            NewCrew {
                name: "agent-a".into(),
                family: "one".into(),
                portrait: None,
                strengths: String::new(),
                account_label: None,
                teams: Vec::new(),
            },
        )
        .unwrap();
    let work = src_dir.path().join("work");
    std::fs::create_dir_all(&work).unwrap();
    let mut ctx = Ctx {
        actor: Actor::Crew(crew_id),
        session: None,
        request_id: Some(Uuid::new_v4()),
    };
    ctx.session = Some(
        src.sign_on(
            &ctx,
            SignOn {
                program: "test".into(),
                folder: work,
                worktree: None,
                external_id: None,
                hooked: true,
                wrapped: false,
                take_over: false,
            },
        )
        .unwrap(),
    );
    ctx.request_id = Some(Uuid::new_v4());
    src.claim(&ctx, &issue, false, &[]).unwrap();
    src.keep_conversations(&owner_ctx(), &src.kept_chats(Some(30), false).unwrap())
        .unwrap();
    let snapshot = src.back_up().unwrap();

    // Put backup into a fresh folder by hand.
    let dst_dir = TempDir::new().unwrap();
    let dst_data = dst_dir.path().join("data");
    std::fs::create_dir(&dst_data).unwrap();
    std::fs::copy(
        snapshot.dir.join("nonlinear.db"),
        dst_data.join("nonlinear.db"),
    )
    .unwrap();
    let store = Arc::new(Store::open(Home::open(&dst_data).unwrap(), clock.clone()).unwrap());
    let lines = Arc::<Mutex<Vec<String>>>::default();
    let settings = Settings {
        log: {
            let lines = Arc::clone(&lines);
            Log::new(move |line| lines.lock().unwrap().push(line.into()))
        },
        ..Settings::default()
    };
    let app = Arc::new(App::new(Arc::clone(&store), 0, settings).unwrap());
    store.start_worked().unwrap();

    // Block claim updates so `after_going_back` fails at start and on the first round.
    let deny_claims = |store: &Store, deny: bool| {
        store
            .with_writer(|c| {
                c.flush_prepared_statement_cache();
                if deny {
                    c.authorizer(Some(|ctx: rusqlite::hooks::AuthContext| match ctx.action {
                        AuthAction::Update {
                            table_name: "claims",
                            ..
                        } => Authorization::Deny,
                        _ => Authorization::Allow,
                    }))?;
                } else {
                    c.authorizer(None::<fn(rusqlite::hooks::AuthContext) -> Authorization>)?;
                }
                Ok(())
            })
            .unwrap();
    };
    let open_claims = || -> i64 {
        store
            .read(|c| {
                Ok(c.query_row(
                    "SELECT count(*) FROM claims WHERE ended_at IS NULL",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap()
    };

    deny_claims(&store, true);
    super::tell_what_was_found(&app);
    assert_eq!(open_claims(), 1, "start failed, claim still open");

    let mut jobs = super::Jobs::new(Arc::clone(&app));
    // Round 1 still blocked: stays pending.
    jobs.round();
    assert_eq!(open_claims(), 1, "round 1 still blocked");

    let restored = store.kept_chats(Some(30), false).unwrap();
    assert!(restored.paused);
    store.keep_conversations(&owner_ctx(), &restored).unwrap();
    // Unblock: round 2 retries `after_going_back` and settles the backup.
    deny_claims(&store, false);
    jobs.round();
    assert_eq!(open_claims(), 0, "round 2 must settle the backup");
    assert!(!store.kept_chats(Some(30), false).unwrap().paused);
    let put_back: i64 = store
        .read(|c| {
            Ok(c.query_row(
                "SELECT count(*) FROM settings WHERE key = 'put_back'",
                [],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(put_back, 0);
    assert!(store.open_asks().unwrap().iter().any(|a| {
        a.question
            .starts_with("Nonlinear's database was put back from a backup.")
    }));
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

/// A backup is in the list before the last of it is written down. A round that
/// comes just then would be refused, and the next one is an hour away.
#[test]
fn a_round_that_meets_a_backup_under_way_doesnt_lose_its_turn() {
    let (_dir, app, lines) = with_log();
    let app = Arc::new(app);
    let mut jobs = super::Jobs::new(app.clone());
    let under_way = nonlinear_core::testing::hold_backups(&app.store);
    jobs.round();
    if let Some(backup) = jobs.last_backup() {
        let _ = backup.recv();
    }
    drop(under_way);
    jobs.round();
    let backup = jobs.last_backup().expect("the next round makes the backup");
    backup.recv().unwrap().unwrap();
    let lines = lines.lock().unwrap();
    assert!(
        !lines.iter().any(|line| line.contains("backup failed")),
        "{lines:?}"
    );
}
