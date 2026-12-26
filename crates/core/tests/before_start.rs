//! What a start finds in a data folder before it opens the database, tried with files
//! that a test puts there. With the real program: `cut_off.rs` of the server.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::{self, Permissions};
use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use nonlinear_core::testing::{Bench, owner_ctx, stands_alone};
use nonlinear_core::{CoreError, CutOff, Home, Store, SystemClock, Tx};
use rusqlite::Connection;
use rusqlite::config::DbConfig;
use serde_json::Value;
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
    fs::set_permissions(&database, Permissions::from_mode(0o000)).unwrap();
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

/// Saves something more, so that the next copy is another one, and leaves it all in the log
/// as a hard stop does.
fn is_cut_off_again(folder: &Path) -> CutOff {
    let store = open(folder).unwrap();
    let found = store.cut_off().clone();
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    found
}

fn add_note(tx: &Tx) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO brain(kind, text, author, at) VALUES('learned', 'a note', 'owner', ?1)",
        [tx.now],
    )?;
    tx.event("brain.add", None, Value::Null, Value::Null)
}

/// What a copy has to have: both files as they are now.
fn both(folder: &Path) -> [Vec<u8>; 2] {
    [DATABASE, LOG].map(|name| fs::read(folder.join(name)).unwrap())
}

/// A copy that a test makes itself, because each start waits for the disk many times.
fn made_by_hand(copy: &Path) {
    fs::create_dir_all(copy).unwrap();
    for name in [DATABASE, LOG] {
        fs::write(copy.join(name), "from an earlier start").unwrap();
    }
}

#[test]
fn only_the_newest_20_copies_stay() {
    let (dir, folder) = cut_off();
    let copies = folder.join("before-start");
    for number in 1..=18 {
        made_by_hand(&copies.join(number.to_string()));
    }
    for number in 19..=22 {
        let was = both(&folder);
        let found = is_cut_off_again(&folder);
        assert_eq!(found, CutOff::Kept(format!("before-start/{number}")));
        let copy = copies.join(number.to_string());
        assert_eq!(names(&copy), [DATABASE, LOG]);
        assert!(both(&copy) == was, "{number}");
        let mut numbers: Vec<u64> = names(&copies).iter().map(|n| n.parse().unwrap()).collect();
        numbers.sort_unstable();
        let first = if number > 20 { number - 19 } else { 1 };
        assert_eq!(numbers, (first..=number).collect::<Vec<_>>());
    }

    // Their number says which is newer, not when they were made. The next one is above
    // all of them, whatever has that name, and what nobody made here stays.
    let other = dir.path().join("other");
    fs::create_dir(&other).unwrap();
    fs::write(other.join(DATABASE), "somebody else's").unwrap();
    symlink(&other, copies.join("1")).unwrap();
    made_by_hand(&copies.join("2"));
    fs::write(copies.join("2").join("mine"), "somebody else's").unwrap();
    for name in ["04", "+5", "4 ", "four", "4.db", "1.partial"] {
        fs::create_dir(copies.join(name)).unwrap();
    }
    fs::write(copies.join("30"), "a file").unwrap();
    let before = names(&copies);
    assert_eq!(
        is_cut_off_again(&folder),
        CutOff::Kept("before-start/31".into())
    );
    let mut expected: Vec<_> = before.into_iter().filter(|name| name != "3").collect();
    expected.push("31".into());
    expected.sort();
    assert_eq!(names(&copies), expected);
    assert_eq!(names(&copies.join("2")), ["mine", DATABASE, LOG]);
    assert_eq!(names(&other), [DATABASE]);
}

/// Everything in `before-start` that isn't a copy, for a look whether it is still the same.
fn everything(folder: &Path) -> Vec<(PathBuf, u64, String)> {
    let mut found = Vec::new();
    let mut folders = vec![folder.to_owned()];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(&folder).unwrap() {
            let path = entry.unwrap().path();
            let there = fs::symlink_metadata(&path).unwrap();
            if there.is_dir() {
                folders.push(path.clone());
            }
            let content = fs::read_to_string(&path).unwrap_or_default();
            found.push((path, there.ino(), content));
        }
    }
    found.sort();
    found
}

/// Then it leads somewhere that isn't Nonlinear's, or a copy would end up on another disk.
#[test]
fn a_link_named_before_start_is_never_followed() {
    let (dir, folder) = cut_off();
    let other = dir.path().join("other");
    for number in 1..=25 {
        let copy = other.join(number.to_string());
        fs::create_dir_all(&copy).unwrap();
        fs::write(copy.join(DATABASE), "somebody else's").unwrap();
    }
    fs::create_dir(other.join("partial")).unwrap();
    fs::write(other.join("partial").join(LOG), "somebody else's").unwrap();
    symlink(&other, folder.join("before-start")).unwrap();
    let before = everything(&other);
    assert_eq!(is_cut_off_again(&folder), CutOff::NotKept);
    assert!(everything(&other) == before);

    // Nor one inside.
    fs::rename(folder.join("before-start"), dir.path().join("link")).unwrap();
    fs::create_dir(folder.join("before-start")).unwrap();
    symlink(&other, folder.join("before-start/partial")).unwrap();
    assert_eq!(is_cut_off_again(&folder), CutOff::NotKept);
    assert_eq!(names(&folder.join("before-start")), ["partial"]);
    assert!(everything(&other) == before);
}

/// The newest work counts for more than what can only help after a mistake.
#[test]
fn a_copy_that_cant_be_made_doesnt_stop_the_start() {
    type InTheWay = fn(&Path);
    let ways: [(&str, InTheWay); 4] = [
        ("a file", |copies| fs::write(copies, "mine").unwrap()),
        ("a folder that is closed", |copies| {
            fs::create_dir(copies).unwrap();
            fs::set_permissions(copies, Permissions::from_mode(0o500)).unwrap();
        }),
        ("something else that isn't finished", |copies| {
            fs::create_dir_all(copies.join("partial")).unwrap();
            fs::write(copies.join("partial/mine"), "mine").unwrap();
        }),
        ("no number is left", |copies| {
            fs::create_dir_all(copies.join(u64::MAX.to_string())).unwrap();
        }),
    ];
    for (what, in_the_way) in ways {
        let (_dir, folder) = cut_off();
        let copies = folder.join("before-start");
        in_the_way(&copies);
        let before = everything(&folder.join(".")).len();
        let store = open(&folder).unwrap();
        assert_eq!(*store.cut_off(), CutOff::NotKept, "{what}");
        let teams: i64 = store
            .read(|conn| Ok(conn.query_row("SELECT count(*) FROM teams", [], |row| row.get(0))?))
            .unwrap();
        assert_eq!(teams, 2, "{what}");
        drop(store);
        // The lock and SQLite's index are new, and that is all.
        assert_eq!(everything(&folder.join(".")).len(), before + 2, "{what}");
        if copies.is_dir() {
            fs::set_permissions(&copies, Permissions::from_mode(0o700)).unwrap();
        }
    }
}

/// What a start leaves that was itself cut off while it copied. It is only ever half a copy.
#[test]
fn a_half_made_copy_is_begun_anew() {
    let (_dir, folder) = cut_off();
    let half = folder.join("before-start/partial");
    fs::create_dir_all(&half).unwrap();
    fs::write(half.join(LOG), "half").unwrap();
    let was = both(&folder);
    assert_eq!(
        is_cut_off_again(&folder),
        CutOff::Kept("before-start/1".into())
    );
    assert_eq!(names(&folder.join("before-start")), ["1"]);
    assert!(both(&folder.join("before-start/1")) == was);
}

/// A start that is refused later leaves everything as it was. The copy it has made is still
/// right then, but only as long as both files are the same to the last byte.
#[test]
fn the_same_files_are_copied_only_once() {
    let (_dir, folder) = cut_off();
    let copies = folder.join("before-start");
    let start = |expected: u32| {
        let store = open(&folder).unwrap();
        let expected = CutOff::Kept(format!("before-start/{expected}"));
        assert_eq!(*store.cut_off(), expected);
    };
    start(1);
    start(1);
    assert_eq!(names(&copies), ["1"]);
    // Neither of these is as long as before and different at once.
    for (number, name) in [(2, LOG), (3, DATABASE)] {
        let copy = copies.join((number - 1).to_string()).join(name);
        let mut bytes = fs::read(&copy).unwrap();
        *bytes.last_mut().unwrap() ^= 1;
        fs::write(&copy, bytes).unwrap();
        start(number);
        start(number);
    }
    assert!(both(&copies.join("3")) == both(&folder));
    // A link to the same is no copy.
    let database = copies.join("3").join(DATABASE);
    fs::remove_file(&database).unwrap();
    symlink(folder.join(DATABASE), &database).unwrap();
    start(4);
}

/// An orderly stop leaves a log too if somebody reads. There is a copy then, because that
/// log can be swapped as well, but nothing was cut off.
#[test]
fn without_a_cut_off_run_a_log_is_kept_and_nothing_is_said() {
    let (dir, folder) = cut_off();
    fs::rename(folder.join("server.json"), dir.path().join("server.json")).unwrap();
    let was = both(&folder);
    assert_eq!(*open(&folder).unwrap().cut_off(), CutOff::No);
    assert!(both(&folder.join("before-start/1")) == was);
}

/// Others can't look into the copies, whatever the folder's rights were.
#[test]
fn the_copies_are_for_the_owner_alone() {
    let (_dir, folder) = cut_off();
    is_cut_off_again(&folder);
    for name in ["before-start", "before-start/1"] {
        let mode = fs::metadata(folder.join(name))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o700, "{name}");
    }
}
