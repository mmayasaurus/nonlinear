//! An upgrade can't be reached from outside while there is only one step.

use std::fs;
use std::path::{Path, PathBuf};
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

/// A data folder as a hard stop leaves it, and what its database and its log hold.
/// The setting `newest` is only in the log.
fn cut_off() -> (TempDir, Vec<u8>, Vec<u8>) {
    let (was, dir) = (TempDir::new().unwrap(), TempDir::new().unwrap());
    let store = open(&was, &two_steps()[..1]);
    store
        .without_history(|tx| {
            let add = "INSERT INTO settings(key, value) VALUES('newest', 'work')";
            Ok(tx.conn.execute(add, [])?)
        })
        .unwrap();
    let [database, log] = ["nonlinear.db", "nonlinear.db-wal"].map(|name| {
        fs::copy(was.path().join(name), dir.path().join(name)).unwrap();
        fs::read(dir.path().join(name)).unwrap()
    });
    assert!(!log.is_empty());
    (dir, database, log)
}

/// Every way out once the database is open, as far as one can be brought about.
/// Whatever is wrong, nothing goes from the log into a database that may be the wrong
/// one. If an unfinished copy could be cleared away, opening is tried a second time.
#[test]
fn a_start_that_is_refused_folds_nothing_in() {
    const SECOND: &str = "CREATE TABLE extra(x TEXT) STRICT";
    // SQLite puts a log of 1,000 pages into the database by itself after a save.
    const LONG: &str = "CREATE TABLE extra(x TEXT) STRICT;
        WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1200)
        INSERT INTO extra SELECT printf('%.*c', 3000, 'x') FROM n;";
    type Step = fn(PathBuf, PathBuf) -> M<'static>;
    // How often it is tried, and whether the upgrade itself worked. That is in the log too
    // then, after the rest.
    let ways: [(&str, u8, bool, Step); 5] = [
        ("the copy before an upgrade", 2, false, |folder, _| {
            fs::create_dir(folder.join("before-upgrade.partial")).unwrap();
            M::up(SECOND)
        }),
        ("the upgrade", 2, false, |_, _| M::up("CREATE TABLE")),
        ("the readers", 1, true, |folder, aside| {
            M::up_with_hook(SECOND, move |_: &_| {
                fs::hard_link(folder.join("nonlinear.db"), &aside).unwrap();
                Ok(())
            })
        }),
        (
            "the readers, after a long upgrade",
            1,
            true,
            |folder, aside| {
                M::up_with_hook(LONG, move |_: &_| {
                    fs::hard_link(folder.join("nonlinear.db"), &aside).unwrap();
                    Ok(())
                })
            },
        ),
        ("which files they are", 1, true, |folder, aside| {
            M::up_with_hook(SECOND, move |_: &_| {
                fs::rename(folder.join("nonlinear.db-wal"), &aside).unwrap();
                Ok(())
            })
        }),
    ];
    for (what, tries, upgraded, step) in ways {
        let (dir, database, log) = cut_off();
        let unfinished = dir.path().join("files/tmp/save-one");
        fs::create_dir_all(unfinished.parent().unwrap()).unwrap();
        fs::write(&unfinished, "half").unwrap();
        let elsewhere = TempDir::new().unwrap();
        let aside = elsewhere.path().join("aside");
        let step = step(dir.path().to_owned(), aside.clone());
        let home = Home::open(dir.path()).unwrap();
        let steps = [MIGRATIONS[0].clone(), step];
        let refused = Store::open_with(home, Arc::new(SystemClock), Limits::default(), &steps);
        assert!(refused.is_err(), "{what}");
        if tries == 2 {
            assert!(!unfinished.exists(), "{what}: it was tried only once");
        }

        let read = |name: &str| fs::read(dir.path().join(name));
        assert!(read("nonlinear.db").unwrap() == database, "{what}");
        // The last one took it away.
        let now = read("nonlinear.db-wal").unwrap_or_else(|_| fs::read(&aside).unwrap());
        assert!(now.starts_with(&log), "{what}");
        assert_eq!(now.len() > log.len(), upgraded, "{what}");
    }
}
