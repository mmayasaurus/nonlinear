//! What a start finds in a data folder before it opens the database, tried with files
//! that a test puts there. With the real program: `cut_off.rs` of the server.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use nonlinear_core::testing::{Bench, owner_ctx, stands_alone};
use nonlinear_core::{CoreError, CutOff, Home, Store, SystemClock};
use rusqlite::Connection;
use rusqlite::config::DbConfig;
use tempfile::TempDir;

const DATABASE: &str = "nonlinear.db";
const LOG: &str = "nonlinear.db-wal";
const JOURNAL: &str = "nonlinear.db-journal";

fn open(dir: &Path) -> Result<Store, CoreError> {
    Store::open(Home::open(dir)?, Arc::new(SystemClock))
}

/// A data folder by its real path, as a server that was cut off leaves it. The team `LOG`
/// is only in the log.
fn cut_off() -> (TempDir, PathBuf) {
    let b = Bench::new();
    b.store.add_team(&owner_ctx(), "LOG", "Test").unwrap();
    let dir = TempDir::new().unwrap();
    let folder = fs::canonicalize(dir.path()).unwrap().join("data");
    fs::create_dir(&folder).unwrap();
    for name in [DATABASE, LOG] {
        fs::copy(b.dir.path().join(name), folder.join(name)).unwrap();
    }
    fs::write(folder.join("server.json"), "{}").unwrap();
    (dir, folder)
}

fn why_not(folder: &Path) -> CoreError {
    open(folder).err().expect("a refusal")
}

fn names(folder: &Path) -> Vec<String> {
    let found = fs::read_dir(folder).unwrap();
    let mut names: Vec<_> = found
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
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

/// Its log can hold what this version doesn't know. Even looking through it is left to
/// the version that made it, and so is keeping a copy.
#[test]
fn a_newer_versions_database_is_refused_before_anything_else() {
    for with_log in [true, false] {
        let (_dir, folder) = cut_off();
        let conn = Connection::open(folder.join(DATABASE)).unwrap();
        conn.pragma_update(None, "user_version", 999).unwrap();
        // Damaged besides, so that this has to come first.
        conn.execute_batch("PRAGMA writable_schema = 1; DELETE FROM sqlite_schema WHERE name = 'comments_by_issue'").unwrap();
        if with_log {
            let keep = DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE;
            conn.set_db_config(keep, true).unwrap();
        }
        drop(conn);
        assert_eq!(folder.join(LOG).exists(), with_log);
        let read = || {
            (
                fs::read(folder.join(DATABASE)).unwrap(),
                fs::read(folder.join(LOG)).ok(),
            )
        };
        let before = read();
        for _ in 0..2 {
            let why = why_not(&folder).to_string();
            assert!(why.contains("saved by a newer version"), "{why}");
            stands_alone(&why, folder.to_str().unwrap());
            assert!(read() == before, "{with_log}");
            assert!(!folder.join("before-start").exists(), "{with_log}");
        }
    }
}

/// Only what SQLite calls damaged is told so. The owner would restore a backup for
/// nothing otherwise.
#[test]
fn whatever_else_goes_wrong_is_told_as_what_it_is() {
    let (_dir, folder) = cut_off();
    let database = folder.join(DATABASE);
    fs::set_permissions(&database, Permissions::from_mode(0)).unwrap();
    let why = why_not(&folder);
    fs::set_permissions(&database, Permissions::from_mode(0o600)).unwrap();
    assert!(
        why.to_string().contains("can't write to the folder"),
        "{why}"
    );

    // Somebody who doesn't let go of it.
    let other = Connection::open(&database).unwrap();
    other
        .execute_batch("PRAGMA locking_mode = EXCLUSIVE; BEGIN IMMEDIATE")
        .unwrap();
    let why = why_not(&folder);
    assert!(why.to_string().contains("The database is busy"), "{why}");
    drop(other);
    assert!(!names(&folder).contains(&"before-start".into()));
    open(&folder).unwrap();
}
