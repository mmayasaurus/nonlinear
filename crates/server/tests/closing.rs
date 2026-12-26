//! What stays in the data folder when a server has ended while the folder was away, and its
//! store is closed after the folder is back.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::sync::Arc;

use common::open::open;
use common::wait_for_the_last_hold;
use nonlinear_core::{Home, LastLog, Store, SystemClock};
use nonlinear_server::close;
use nonlinear_wire::ServerFile;
use rusqlite::Connection;
use serde_json::json;
use tempfile::TempDir;

const DATABASE: &str = "nonlinear.db";
const FILES: [&str; 3] = [DATABASE, "nonlinear.db-wal", "nonlinear.db-shm"];

/// The next start goes by `server.json` and the log. So the first one goes only if everything is
/// in the database. In each other case the owner has to hear of it, or a copy has to be kept.
#[test]
fn what_says_that_a_server_runs_goes_once_everything_is_closed_in_order() {
    for what in [
        "as it was",
        "an older database in its place",
        "another program has it open",
        "another server's file",
    ] {
        let mut s = open();
        let data = s.dir.path().join("data");
        let (away, aside) = (s.dir.path().join("away"), s.dir.path().join("aside"));
        let sign = data.join("server.json");
        s.issue("one");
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
                for file in FILES {
                    fs::rename(data.join(file), aside.join(file)).unwrap();
                }
                fs::rename(aside.join("older"), data.join(DATABASE)).unwrap();
            }
            "another program has it open" => {
                let program = Connection::open(data.join(DATABASE)).unwrap();
                let count = "SELECT count(*) FROM issues";
                program
                    .query_row(count, [], |row| row.get::<_, i64>(0))
                    .unwrap();
                other = Some(program);
            }
            "another server's file" => {
                let mut file = ServerFile::read(&data).unwrap();
                file.pid += 1;
                fs::write(&sign, serde_json::to_vec(&file).unwrap()).unwrap();
            }
            _ => {}
        }

        let log = s.lines.log();
        let _dir = std::mem::replace(&mut s.dir, TempDir::new().unwrap());
        drop(s);
        wait_for_the_last_hold(&store);
        close(Arc::into_inner(store).unwrap(), &log);
        assert_eq!(sign.exists(), what != "as it was", "{what}");
        drop(other);

        if what == "as it was" {
            let home = Home::open(&data).unwrap();
            let next = Store::open(home, Arc::new(SystemClock)).unwrap();
            assert_eq!(next.found().log, LastLog::None);
            assert!(!next.found().cut_off && next.found().to_tell.is_empty());
            assert_eq!(common::one::<i64>(&next, "SELECT count(*) FROM issues"), 1);
        }
    }
}
