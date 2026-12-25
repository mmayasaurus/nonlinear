//! Who waits for an agent's turn, and who doesn't.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::{Arc, mpsc};
use std::thread;
use std::time::Duration;

use nonlinear_core::testing::Bench;
use serde_json::{Value, json};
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
        thread::spawn(move || done.send(answer(&app, Caller::Crew(crew), call).is_ok()));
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
            assert!(ask(crew, op).recv_timeout(LONG).unwrap());
        }
        assert_eq!(waits.try_recv(), Err(mpsc::TryRecvError::Empty));
        waits
    });
    assert!(waits.recv_timeout(LONG).unwrap());
}
