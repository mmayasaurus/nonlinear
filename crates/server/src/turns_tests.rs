//! Who waits for an agent's turn, and who doesn't.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::sync::{Arc, mpsc};
use std::thread;
use std::time::Duration;

use nonlinear_core::testing::Bench;
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

use crate::auth::Caller;
use crate::call::{Arrived, answer};
use crate::{App, Log, Settings};

const LONG: Duration = Duration::from_secs(60);

#[test]
fn only_changes_of_the_same_agent_wait_for_its_turn() {
    let b = Bench::new();
    let id = b.issue("one");
    let (a, z) = (b.agent("agent-a", "x"), b.agent("agent-b", "y"));
    let settings = Settings {
        log: Log::new(|_| ()),
        ..Settings::default()
    };
    let folder = b.dir.path().to_owned();
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    let ask = |crew: i64, op: Value| {
        let place = json!({ "program": "test", "folder": folder.join(format!("crew-{crew}")) });
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
        let call = Arrived::read(&serde_json::to_vec(&call).unwrap()).unwrap();
        let (app, (done, answered)) = (Arc::clone(&app), mpsc::channel());
        thread::spawn(move || {
            let answer = answer(&app, Caller::Crew(crew), call);
            done.send(answer.map_or_else(|refusal| refusal.status.as_u16(), |_| 200))
        });
        answered
    };
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    let waits = app.turns.wait_for(a.id, || {
        let waits = ask(a.id, comment.clone());
        for (crew, op) in [
            (a.id, json!("whoami")),
            (a.id, json!({ "next": { "limit": 0 } })),
            (z.id, comment.clone()),
        ] {
            assert_eq!(ask(crew, op).recv_timeout(LONG).unwrap(), 200);
        }
        assert_eq!(waits.try_recv(), Err(mpsc::TryRecvError::Empty));
        waits
    });
    assert_eq!(waits.recv_timeout(LONG).unwrap(), 200);

    // Whoever had to wait looks again whether the data folder is still there.
    let elsewhere = TempDir::new().unwrap();
    let waits = app.turns.wait_for(a.id, || {
        let waits = ask(a.id, comment);
        fs::rename(&folder, elsewhere.path().join("moved")).unwrap();
        waits
    });
    assert_eq!(waits.recv_timeout(LONG).unwrap(), 503);
}
