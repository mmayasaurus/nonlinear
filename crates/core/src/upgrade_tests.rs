//! An upgrade can't be reached from outside while there is only one step.

use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;

use rusqlite::Connection;
use rusqlite_migration::M;
use tempfile::TempDir;

use super::{MIGRATIONS, Store};
use crate::{Home, LastLog, Limits, SystemClock, what_remains};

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

    // That copy alone still says that there was a database, and is a way back to it.
    let alone = TempDir::new().unwrap();
    fs::copy(&copy, alone.path().join(copy.file_name().unwrap())).unwrap();
    let left = what_remains(alone.path());
    assert!(left.is_something);
    assert_eq!(left.before_upgrade.as_deref(), Some("before-upgrade-1.db"));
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
            std::os::unix::fs::symlink("missing", folder.join("before-upgrade-1.db")).unwrap();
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

/// An upgrade is saved in a new log. If the start is refused after it, the next one finds
/// that log and takes everything for whole.
#[test]
fn a_refusal_after_an_upgrade_forgets_nothing_that_has_to_be_told() {
    let (dir, _, _) = cut_off();
    fs::remove_file(dir.path().join("nonlinear.db-wal")).unwrap();
    fs::write(dir.path().join("server.json"), "{}").unwrap();
    let steps = two_steps();
    let found = open(&dir, &steps).found().clone();
    assert_eq!(found.log, LastLog::Gone);
    let store = open(&dir, &steps);
    assert_eq!(store.found().log, LastLog::Whole);
    assert_eq!(store.found().to_tell, found.to_tell);
    assert_eq!(found.to_tell.len(), 1);
}

/// Somebody still has the old database open, and SQLite would share with it what it knows
/// about the old log. The upgrade is what would be saved first.
#[test]
fn an_upgrade_never_goes_by_somebody_elses_log() {
    let (dir, elsewhere) = (TempDir::new().unwrap(), TempDir::new().unwrap());
    let (database, log) = (
        dir.path().join("nonlinear.db"),
        dir.path().join("nonlinear.db-wal"),
    );
    let steps = two_steps();
    let store = open(&dir, &steps[..1]);
    store.start_worked().unwrap();
    store
        .without_history(|tx| {
            let add = "INSERT INTO settings(key, value) VALUES('one', 'more')";
            Ok(tx.conn.execute(add, [])?)
        })
        .unwrap();
    // A program of its own: SQLite doesn't notice a lock that this one holds itself.
    let mut other = Command::new("/usr/bin/sqlite3")
        .arg(&database)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut ask = other.stdin.take().unwrap();
    writeln!(ask, "BEGIN; SELECT value FROM settings WHERE key = 'one';").unwrap();
    let mut answer = String::new();
    let mut said = BufReader::new(other.stdout.take().unwrap());
    said.read_line(&mut answer).unwrap();
    assert_eq!(answer, "more\n");
    store.fold_in_the_log().unwrap();
    drop(store);
    assert!(fs::metadata(&log).unwrap().len() > 0);
    let new = elsewhere.path().join("new");
    fs::copy(&database, &new).unwrap();
    fs::rename(&database, elsewhere.path().join("old")).unwrap();
    fs::rename(&new, &database).unwrap();
    fs::rename(&log, elsewhere.path().join("log")).unwrap();
    let before = fs::read(&database).unwrap();

    for _ in 0..2 {
        let home = Home::open(dir.path()).unwrap();
        let refused = Store::open_with(home, Arc::new(SystemClock), Limits::default(), &steps);
        let why = refused.err().expect("a refusal").to_string();
        assert!(why.contains("Another program still has the"), "{why}");
        assert!(fs::read(&database).unwrap() == before);
        assert_eq!(fs::metadata(&log).unwrap().len(), 0);
    }
    drop(ask);
    assert!(other.wait().unwrap().success());
    drop(open(&dir, &steps));
    assert_eq!(tables(&database), (2, 1));
}

/// A folder that somebody was given can have rules in it that aren't Nonlinear's.
#[test]
fn an_upgrade_that_a_rule_refuses_says_what_to_do() {
    let dir = TempDir::new().unwrap();
    let steps = [
        MIGRATIONS[0].clone(),
        M::up("INSERT INTO settings(key, value) VALUES('new', '1')"),
    ];
    drop(open(&dir, &steps[..1]));
    let other = Connection::open(dir.path().join("nonlinear.db")).unwrap();
    other
        .execute_batch(
            "CREATE TRIGGER nothing_new BEFORE INSERT ON settings
             BEGIN SELECT RAISE(ABORT, 'not this one'); END",
        )
        .unwrap();
    drop(other);
    let home = Home::open(dir.path()).unwrap();
    let opened = Store::open_with(home, Arc::new(SystemClock), Limits::default(), &steps);
    let said = opened.err().unwrap().to_string();
    let what_to_do = "Put back a backup from a time when it still started, or ask whoever gave you \
                      this folder.\n> ";
    assert!(said.contains(what_to_do), "{said}");
}

#[test]
fn only_an_unchanged_upgrade_copy_goes_when_the_window_closes() {
    let dir = TempDir::new().unwrap();
    let store = open(&dir, &two_steps()[..1]);
    let snapshot = store.back_up().unwrap();
    for changed in [false, true] {
        let folder = store.open_backup(&snapshot.dir).unwrap().folder;
        let copy = folder.join("before-upgrade-1.db");
        let home = Home::open(&folder).unwrap();
        let opened =
            Store::open_with(home, Arc::new(SystemClock), Limits::default(), &two_steps()).unwrap();
        opened.start_worked().unwrap();
        assert!(opened.close().is_some());
        assert!(copy.is_file());
        if changed {
            let mut bytes = fs::read(&copy).unwrap();
            bytes[0] ^= 1;
            fs::write(&copy, bytes).unwrap();
        }
        let count = crate::others_in_copy(&folder);
        let stayed = crate::close_backup(&folder).unwrap();
        assert_eq!(copy.exists(), changed);
        assert_eq!(count, usize::from(changed));
        assert_eq!(stayed.is_some(), changed);
    }
}

#[test]
fn an_upgrade_doesnt_throw_away_an_unknown_partial_file() {
    let dir = TempDir::new().unwrap();
    drop(open(&dir, &two_steps()[..1]));
    let mine = dir.path().join("before-upgrade.partial");
    fs::write(&mine, "mine").unwrap();
    let home = Home::open(dir.path()).unwrap();
    let _ = Store::open_with(home, Arc::new(SystemClock), Limits::default(), &two_steps());
    assert_eq!(fs::read(mine).unwrap(), b"mine");
}
