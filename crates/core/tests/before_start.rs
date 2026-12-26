//! What a start finds in a data folder before it opens the database, tried with files
//! that a test puts there. With the real program: `cut_off.rs` of the server.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::Path;
use std::sync::Arc;

use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{CoreError, CutOff, Home, Store, SystemClock};
use rusqlite::Connection;
use tempfile::TempDir;

const DATABASE: &str = "nonlinear.db";
const JOURNAL: &str = "nonlinear.db-journal";

fn open(dir: &Path) -> Result<Store, CoreError> {
    Store::open(Home::open(dir)?, Arc::new(SystemClock))
}

/// The database keeps what it had before a change in a journal until it has a log. A
/// first start that is cut off while it fills the database leaves one. In a folder that
/// was used before, `server.json` may still be there from then.
#[test]
fn a_first_start_that_was_cut_off_lacks_no_log() {
    let (halfway, dir) = (TempDir::new().unwrap(), TempDir::new().unwrap());
    let conn = Connection::open(halfway.path().join(DATABASE)).unwrap();
    // So little fits into memory that some of the change is in the database already.
    conn.execute_batch(
        "PRAGMA cache_size = 5;
         CREATE TABLE a(b);
         BEGIN;
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
         INSERT INTO a SELECT printf('%.*c', 3000, 'x') FROM n;",
    )
    .unwrap();
    for name in [DATABASE, JOURNAL] {
        fs::copy(halfway.path().join(name), dir.path().join(name)).unwrap();
    }
    drop(conn);
    assert!(fs::metadata(dir.path().join(DATABASE)).unwrap().len() > 100_000);
    fs::write(dir.path().join("server.json"), "{}").unwrap();

    let store = open(dir.path()).unwrap();
    assert_eq!(*store.cut_off(), CutOff::No);
    // SQLite has taken the change back.
    let rows: i64 = store
        .read(|conn| Ok(conn.query_row("SELECT count(*) FROM a", [], |row| row.get(0))?))
        .unwrap();
    assert_eq!(rows, 0);
    store.add_team(&owner_ctx(), "TST", "Test").unwrap();
}
