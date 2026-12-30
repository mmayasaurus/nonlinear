//! What stays in the data folder when a server has ended while the folder was away, and its
//! store is closed after the folder is back.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;
#[path = "common/running.rs"]
mod running;

use std::fs;
use std::sync::Arc;

use common::open::{Open, open};
use common::wait_for_the_last_hold;
use nonlinear_server::close;
use nonlinear_wire::{CopyKind, SERVER_FILE, ServerFile};
use running::{DATABASE, INDEX, LOG, Running, copy_folder};
use rusqlite::Connection;
use serde_json::json;
use tempfile::TempDir;

/// The next start goes by `server.json` and the log. So the first one goes only if everything is
/// in the database. In each other case the owner has to hear of it, or a copy has to be kept.
#[test]
fn what_says_that_a_server_runs_goes_once_everything_is_closed_in_order() {
    // One issue is in the database itself, and later a second one only in the log.
    let first = open();
    first.issue("one");
    let first = first.leave();
    for what in [
        "as it was",
        "an older database in its place",
        "another program has it open",
        "the same, and its log taken out",
        "another server's file",
    ] {
        let dir = TempDir::new().unwrap();
        copy_folder(&first.path().join("data"), &dir.path().join("data"));
        let mut s = Open::on(dir, CopyKind::Test, |_| ());
        let data = s.dir.path().join("data");
        let (away, aside) = (s.dir.path().join("away"), s.dir.path().join("aside"));
        let sign = data.join(SERVER_FILE);
        s.issue("two");
        // Something of it is still at work, and so has the store.
        let store = Arc::clone(&s.store);
        fs::rename(&data, &away).unwrap();
        s.asks(&json!("basics")).refused(503);
        assert!(s.ended().is_err());
        fs::rename(&away, &data).unwrap();
        assert!(sign.exists(), "{what}: it wasn't there to be taken away");
        let mut other = None;
        match what {
            "an older database in its place" => {
                fs::create_dir(&aside).unwrap();
                fs::copy(data.join(DATABASE), aside.join("older")).unwrap();
                for file in [DATABASE, LOG, INDEX] {
                    fs::rename(data.join(file), aside.join(file)).unwrap();
                }
                fs::rename(aside.join("older"), data.join(DATABASE)).unwrap();
            }
            "another program has it open" | "the same, and its log taken out" => {
                let program = Connection::open(data.join(DATABASE)).unwrap();
                let count = "SELECT count(*) FROM issues";
                program
                    .query_row(count, [], |row| row.get::<_, i64>(0))
                    .unwrap();
                other = Some(program);
                if what == "the same, and its log taken out" {
                    fs::create_dir(&aside).unwrap();
                    for file in [LOG, INDEX] {
                        fs::rename(data.join(file), aside.join(file)).unwrap();
                    }
                }
            }
            "another server's file" => {
                let mut file = ServerFile::read(&data).unwrap();
                file.pid += 1;
                fs::write(&sign, serde_json::to_vec(&file).unwrap()).unwrap();
            }
            _ => {}
        }

        let log = s.lines.log();
        let dir = std::mem::replace(&mut s.dir, TempDir::new().unwrap());
        drop(s);
        wait_for_the_last_hold(&store);
        close(Arc::into_inner(store).unwrap(), &log);
        assert_eq!(sign.exists(), what != "as it was", "{what}");

        let has_a_copy = || data.join("before-start/1").join(DATABASE).exists();
        match what {
            // Everything is there, and nobody is told otherwise.
            "as it was" => {
                let next = Running::start(dir.path());
                assert_eq!(next.ask(json!({ "view": { "id": "TST-2" } })).0, 200);
                let asks = next.asks();
                assert!(!asks.iter().any(|ask| ask.contains("cut off")), "{asks:?}");
                assert!(!has_a_copy());
            }
            // SQLite left everything in the log then, for the other program. Whoever starts now
            // has to hear that something is missing, and gets a copy.
            "the same, and its log taken out" => {
                let next = Running::start(dir.path());
                assert_eq!(next.ask(json!({ "view": { "id": "TST-1" } })).0, 200);
                assert_eq!(next.ask(json!({ "view": { "id": "TST-2" } })).0, 404);
                let asks = next.asks();
                let told = "the newest work may be missing";
                assert!(asks.iter().any(|ask| ask.contains(told)), "{asks:?}");
                assert!(has_a_copy());
            }
            _ => {}
        }
        drop(other);
    }
}
