//! Who waits for an agent's turn and for a place, and who doesn't.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::future::Future;
use std::path::PathBuf;
use std::sync::{Arc, mpsc};
use std::time::Duration;

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_wire::TrashKind;
use serde_json::{Value, json};
use tempfile::TempDir;
use tokio::task::JoinHandle;
use tokio::time::{sleep, timeout};
use uuid::Uuid;

use axum::http::StatusCode;

use crate::auth::Caller;
use crate::call::{Answered, Arrived, answer};
use crate::refusal::Refusal;
use crate::{App, Log, Settings};

const LONG: Duration = Duration::from_secs(60);

/// A server without a door, with the issue `TST-1` and two agents.
struct Inside {
    app: Arc<App>,
    a: i64,
    z: i64,
    folder: PathBuf,
    _dir: TempDir,
}

impl Inside {
    fn new() -> Inside {
        let b = Bench::new();
        b.issue("one");
        let (a, z) = (b.agent("agent-a", "x"), b.agent("agent-b", "y"));
        // The disk is no part of what these tests are about, and may be busy.
        b.store
            .with_writer(|conn| Ok(conn.pragma_update(None, "synchronous", false)?))
            .unwrap();
        let settings = Settings {
            log: Log::new(|_| ()),
            ..Settings::default()
        };
        Inside {
            folder: b.dir.path().to_owned(),
            app: Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap()),
            a: a.id,
            z: z.id,
            _dir: b.dir,
        }
    }

    /// What comes back for something that an agent asks for, whose key has been looked at.
    fn call(
        &self,
        crew: i64,
        op: Value,
    ) -> impl Future<Output = Result<Answered, Refusal>> + use<> {
        let folder = self.folder.join(format!("crew-{crew}"));
        let place = json!({ "program": "test", "folder": folder });
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
        let call = Arrived::read(&serde_json::to_vec(&call).unwrap()).unwrap();
        let app = Arc::clone(&self.app);
        async move { answer(&app, Caller::Crew(crew), call, None, &mut None).await }
    }

    /// Asks for something in a task of its own, which ends with the status.
    fn ask(&self, crew: i64, op: Value) -> JoinHandle<u16> {
        let answer = self.call(crew, op);
        tokio::spawn(async move {
            let answer = answer.await;
            answer.map_or_else(|refusal| refusal.status.as_u16(), |_| 200)
        })
    }

    fn comments(&self) -> i64 {
        let sql = "SELECT count(*) FROM comments";
        let count = |conn: &rusqlite::Connection| Ok(conn.query_row(sql, [], |row| row.get(0))?);
        self.app.store.read(count).unwrap()
    }
}

fn comment() -> Value {
    json!({ "comment": { "id": "TST-1", "body": "Hello." } })
}

/// The status of a call that isn't held up.
async fn soon(call: JoinHandle<u16>) -> u16 {
    timeout(LONG, call).await.expect("an answer").unwrap()
}

/// Long enough for a call that has nothing to wait for. On a computer that is
/// busier than that, these tests notice less, and say nothing wrong.
async fn a_while() {
    sleep(Duration::from_millis(300)).await;
}

#[tokio::test]
async fn only_changes_of_the_same_agent_wait_for_its_turn() {
    let s = Inside::new();
    let turn = s.app.turns.wait_for(s.a).await;
    // More of them than there are places for all calls.
    let waiting: Vec<_> = (0..150).map(|_| s.ask(s.a, comment())).collect();
    a_while().await;
    for (crew, op) in [
        (s.a, json!("whoami")),
        (s.a, json!({ "next": { "limit": 0 } })),
        (s.z, comment()),
    ] {
        assert_eq!(soon(s.ask(crew, op)).await, 200);
    }
    assert!(waiting.iter().all(|call| !call.is_finished()));
    assert_eq!(s.comments(), 1);
    drop(turn);
    for call in waiting {
        assert_eq!(soon(call).await, 200);
    }

    // Whoever had to wait looks again whether the data folder is still there.
    let turn = s.app.turns.wait_for(s.a).await;
    let waits = s.ask(s.a, comment());
    a_while().await;
    let elsewhere = TempDir::new().unwrap();
    fs::rename(&s.folder, elsewhere.path().join("moved")).unwrap();
    drop(turn);
    assert_eq!(soon(waits).await, 503);
}

#[tokio::test]
async fn no_more_than_a_hundred_calls_are_worked_on_at_once() {
    let s = Inside::new();
    let places = Arc::clone(&s.app.at_once);
    let mut taken = places.clone().acquire_many_owned(100).await.unwrap();
    assert_eq!(places.available_permits(), 0);
    // The first change has its turn and no place. The second one has neither, and
    // whoever only looks needs a place too.
    let calls = [(s.a, comment()), (s.a, comment()), (s.z, json!("whoami"))];
    let calls = calls.map(|(crew, op)| s.ask(crew, op));
    a_while().await;
    assert!(calls.iter().all(|call| !call.is_finished()));
    assert_eq!(s.comments(), 0);
    // One place is enough for all of them.
    drop(taken.split(1));
    for call in calls {
        assert_eq!(soon(call).await, 200);
    }
    drop(taken);
    assert_eq!(places.available_permits(), 100);
}

/// A place can be long in coming, and by then the agent may not be in the crew any more.
#[tokio::test]
async fn whoever_is_retired_while_a_call_waits_for_a_place_is_refused() {
    let s = Inside::new();
    let places = Arc::clone(&s.app.at_once);
    let taken = places.acquire_many_owned(100).await.unwrap();
    let look = json!({ "view": { "id": "TST-1" } });
    let calls = [look.clone(), comment()].map(|op| tokio::spawn(s.call(s.a, op)));
    let other = s.ask(s.z, look);
    a_while().await;
    assert!(calls.iter().all(|call| !call.is_finished()) && !other.is_finished());
    let retired = s.a.to_string();
    let store = &s.app.store;
    store
        .trash(&owner_ctx(), TrashKind::Crew, &retired)
        .unwrap();
    drop(taken);
    for call in calls {
        let answer = timeout(LONG, call).await.expect("an answer").unwrap();
        let refusal = answer.expect_err("nothing for whoever is retired");
        // It is told why, and that it has to stop: its next call would say the same.
        assert_eq!(refusal.status, StatusCode::CONFLICT);
        assert_eq!(refusal.stand_down, Some("retired"));
        assert_eq!(refusal.message, nonlinear_wire::retired("agent-a"));
    }
    assert_eq!(soon(other).await, 200);
    assert_eq!(s.comments(), 0);
}

#[tokio::test]
async fn a_call_keeps_its_turn_and_its_place_until_it_is_done() {
    let s = Inside::new();
    let (go_on, wait) = mpsc::channel::<()>();
    let (held, holds) = mpsc::channel();
    let store = Arc::clone(&s.app.store);
    // Nothing can be saved for as long as this goes on.
    let writer = std::thread::spawn(move || {
        store.with_writer(|_| {
            held.send(()).unwrap();
            let _ = wait.recv_timeout(LONG);
            Ok(())
        })
    });
    holds.recv_timeout(LONG).unwrap();
    let first = s.ask(s.a, comment());
    let has_a_place = async {
        while s.app.at_once.available_permits() == 100 {
            sleep(Duration::from_millis(1)).await;
        }
    };
    timeout(LONG, has_a_place).await.unwrap();
    // Nobody waits for it any more.
    first.abort();
    assert!(first.await.unwrap_err().is_cancelled());
    let second = s.ask(s.a, comment());
    a_while().await;
    assert_eq!(s.app.at_once.available_permits(), 99);
    go_on.send(()).unwrap();
    writer.join().unwrap().unwrap();
    assert_eq!(soon(second).await, 200);
    assert_eq!(s.comments(), 2);
    assert_eq!(s.app.at_once.available_permits(), 100);
}

#[tokio::test]
async fn the_pause_waits_for_the_earlier_try_before_saying_nothing_was_done() {
    let s = Inside::new();
    let backup = s.app.store.back_up().unwrap();
    let turn = s.app.turns.wait_for(s.a).await;
    let ready = s.app.store.get_ready_to_go_back(&backup.dir).unwrap();
    let call = tokio::spawn(s.call(s.a, comment()));
    a_while().await;
    assert!(!call.is_finished());
    drop(turn);
    let refusal = call.await.unwrap().unwrap_err();
    assert_eq!(refusal.status, StatusCode::SERVICE_UNAVAILABLE);
    assert!(refusal.nothing_done);
    ready.give_up();
}
