//! An upgrade can't be reached from outside while there is only one step.

use std::fs;
use std::path::Path;
use std::sync::Arc;

use rusqlite::Connection;
use rusqlite_migration::M;
use tempfile::TempDir;

use super::{MIGRATIONS, Store};
use crate::{Home, Limits, SystemClock};

fn open(dir: &TempDir, steps: &[M]) -> Store {
    let home = Home::open(dir.path()).unwrap();
    Store::open_with(home, Arc::new(SystemClock), Limits::default(), steps).unwrap()
}

/// The database's version, and whether the second step's table is in it.
fn tables(file: &Path) -> (i64, i64) {
    let c = Connection::open(file).unwrap();
    let version = c
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .unwrap();
    let extra = c
        .query_row(
            "SELECT count(*) FROM sqlite_schema WHERE name = 'extra'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    (version, extra)
}

fn two_steps() -> [M<'static>; 2] {
    [
        MIGRATIONS[0].clone(),
        M::up("CREATE TABLE extra(x TEXT) STRICT"),
    ]
}

#[test]
fn an_upgrade_keeps_a_copy_of_the_old_database() {
    let dir = TempDir::new().unwrap();
    let steps = two_steps();
    let copy = dir.path().join("before-upgrade-1.db");

    drop(open(&dir, &steps[..1]));
    assert!(!copy.exists(), "a new database needs no copy");

    drop(open(&dir, &steps));
    assert_eq!(tables(&copy), (1, 0));
    assert_eq!(tables(&dir.path().join("nonlinear.db")), (2, 1));
}

#[test]
fn an_earlier_copy_is_never_written_over() {
    let dir = TempDir::new().unwrap();
    let steps = two_steps();
    drop(open(&dir, &steps[..1]));
    fs::write(dir.path().join("before-upgrade-1.db"), "kept").unwrap();

    drop(open(&dir, &steps));
    assert_eq!(
        fs::read_to_string(dir.path().join("before-upgrade-1.db")).unwrap(),
        "kept"
    );
    assert_eq!(tables(&dir.path().join("before-upgrade-1-2.db")), (1, 0));
}
