//! What a start finds in a data folder before it opens the database, tried with files
//! that a test puts there. With the real program: `cut_off.rs` of the server.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::{self, Permissions};
use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Barrier};
use std::thread;
use std::time::{Duration, SystemTime};

use jiff::tz::TimeZone;
use jiff::{Timestamp, civil};
use nonlinear_core::testing::{Bench, TestClock, owner_ctx, stands_alone};
use nonlinear_core::{
    AskView, Clock, CoreError, Found, Home, Kept, LastLog, Ms, Store, SystemClock, ToTell, Tx,
    restore_into,
};
use nonlinear_wire::SERVER_FILE;
use rusqlite::Connection;
use rusqlite::config::DbConfig;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tempfile::TempDir;

const DATABASE: &str = "nonlinear.db";
const LOG: &str = "nonlinear.db-wal";
const JOURNAL: &str = "nonlinear.db-journal";
/// Where a start writes down what the owner has to be told, until that has worked.
const TO_TELL: &str = "before-start/to-tell.json";

fn open(dir: &Path) -> Result<Store, CoreError> {
    open_at(dir, Arc::new(SystemClock))
}

fn open_at(dir: &Path, clock: Arc<dyn Clock>) -> Result<Store, CoreError> {
    Store::open(Home::open(dir)?, clock)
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
    fs::write(folder.join(SERVER_FILE), "{}").unwrap();
    (dir, folder)
}

/// Damages a page of one table. SQLite can still count what is there: it reads first which
/// tables there are, and that can stand on any page, also on the last one.
fn damage(database: &mut [u8]) {
    let b = Bench::new();
    let sql = "SELECT rootpage FROM sqlite_schema WHERE name = 'comments'";
    let page = b
        .store
        .read(|c| Ok(c.query_row(sql, [], |r| r.get::<_, u32>(0))?));
    let ends = usize::try_from(page.unwrap()).unwrap() * 4096;
    database[ends - 4096..ends].fill(b'?');
}

fn why_not(folder: &Path) -> CoreError {
    why_not_at(folder, Arc::new(SystemClock))
}

fn why_not_at(folder: &Path, clock: Arc<dyn Clock>) -> CoreError {
    open_at(folder, clock).err().expect("a refusal")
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
    // The whole schema creation is inside the uncommitted transaction, as on a real first start.
    conn.execute_batch(
        "PRAGMA cache_size = 5;
         BEGIN;
         CREATE TABLE a(b);
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
         INSERT INTO a SELECT printf('%.*c', 3000, 'x') FROM n;",
    )
    .unwrap();
    for name in [DATABASE, JOURNAL] {
        fs::copy(halfway.path().join(name), dir.path().join(name)).unwrap();
    }
    drop(conn);
    assert!(fs::metadata(dir.path().join(DATABASE)).unwrap().len() > 100_000);
    fs::write(dir.path().join(SERVER_FILE), "{}").unwrap();

    let store = open(dir.path()).unwrap();
    assert_eq!(*store.found(), Found::default());
    // SQLite has taken the whole uncommitted change back before Nonlinear built its tables.
    let kept: i64 = store
        .read(|conn| {
            Ok(conn.query_row(
                "SELECT count(*) FROM sqlite_schema WHERE name = 'a'",
                [],
                |row| row.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(kept, 0);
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
    let index = folder.join("nonlinear.db-shm");
    fs::write(&index, "").unwrap();
    for file in [&database, &index] {
        fs::set_permissions(file, Permissions::from_mode(0o000)).unwrap();
        let why = why_not(&folder).to_string();
        fs::set_permissions(file, Permissions::from_mode(0o600)).unwrap();
        assert!(why.contains("can't write to the folder"), "{why}");
        stands_alone(&why, folder.to_str().unwrap());
    }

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

/// After a run that was cut off and left a log: a copy with this number.
fn kept(number: u64) -> Found {
    Found {
        cut_off: true,
        log: LastLog::Whole,
        copy: Some(Ok(format!("before-start/{number}"))),
        ..Found::default()
    }
}

/// Saves something more, so that the next copy is another one, and leaves it all in the log
/// as a hard stop does.
fn is_cut_off_again(folder: &Path) -> Found {
    let store = open(folder).unwrap();
    let found = store.found().clone();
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

/// The file that says who made a copy, and what it held then.
const MADE_HERE: &str = ".made-by-nonlinear";

fn says_who_made_it(copy: &Path, number: u64) {
    let held = |name: &&str| {
        let held = fs::read(copy.join(name)).ok()?;
        let hash = Sha256::digest(&held);
        let hash: String = hash.iter().map(|byte| format!("{byte:02x}")).collect();
        Some(json!({ "name": name, "bytes": held.len(), "sha256": hash }))
    };
    let files: Vec<_> = [LOG, DATABASE].iter().filter_map(held).collect();
    let says = json!({ "number": number, "files": files });
    fs::write(copy.join(MADE_HERE), says.to_string()).unwrap();
}

/// A folder of somebody's own that looks like a copy.
fn looks_like_a_copy(folder: &Path) {
    fs::create_dir_all(folder).unwrap();
    for name in [DATABASE, LOG] {
        fs::write(folder.join(name), "from an earlier start").unwrap();
    }
}

/// A copy that a test makes itself, because each start waits for the disk many times.
fn made_by_hand(copies: &Path, number: u64) {
    let copy = copies.join(number.to_string());
    looks_like_a_copy(&copy);
    says_who_made_it(&copy, number);
}

/// What a copy is called that isn't finished, with something for the random part.
fn unfinished(random: char) -> String {
    format!(".nonlinear-unfinished-{}", random.to_string().repeat(32))
}

/// Then there can't be another copy.
fn no_number_is_left(copies: &Path) {
    fs::create_dir_all(copies.join(u64::MAX.to_string())).unwrap();
}

#[test]
fn only_the_newest_20_copies_stay() {
    let (dir, folder) = cut_off();
    let copies = folder.join("before-start");
    for number in 1..=18 {
        made_by_hand(&copies, number);
    }
    for number in 19..=22 {
        let was = both(&folder);
        let found = is_cut_off_again(&folder);
        assert_eq!(found, kept(number));
        let copy = copies.join(number.to_string());
        assert_eq!(names(&copy), [MADE_HERE, DATABASE, LOG]);
        assert!(both(&copy) == was, "{number}");
        let found = names(&copies);
        let mut numbers: Vec<u64> = found.iter().filter_map(|n| n.parse().ok()).collect();
        assert_eq!(numbers.len() + 1, found.len(), "and the text: {found:?}");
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
    made_by_hand(&copies, 2);
    fs::write(copies.join("2").join("mine"), "somebody else's").unwrap();
    for name in ["04", "+5", "4 ", "four", "4.db", "1.partial"] {
        fs::create_dir(copies.join(name)).unwrap();
    }
    fs::write(copies.join("30"), "a file").unwrap();
    let before = names(&copies);
    assert_eq!(is_cut_off_again(&folder), kept(31));
    let mut expected: Vec<_> = before.into_iter().filter(|name| name != "3").collect();
    expected.push("31".into());
    expected.sort();
    assert_eq!(names(&copies), expected);
    assert_eq!(names(&copies.join("2")), [MADE_HERE, "mine", DATABASE, LOG]);
    assert_eq!(names(&other), [DATABASE]);
}

/// The owner still has to be told that work may be missing, and that a copy has the database
/// as it was. Starts that come after it make copies too, and none of them pushes that one out.
#[test]
fn a_copy_that_the_owner_has_to_be_told_of_stays() {
    let (_dir, folder) = cut_off();
    let copies = folder.join("before-start");
    for number in 1..=20 {
        made_by_hand(&copies, number);
    }
    let left = json!([{ "log": "gone", "copy": { "as": 2 }, "at": 5 }]);
    fs::write(folder.join(TO_TELL), left.to_string()).unwrap();
    for number in 21..=23 {
        assert_eq!(is_cut_off_again(&folder).copy, kept(number).copy);
    }
    let there = names(&copies);
    let there: Vec<_> = (1..=5)
        .filter(|number| there.contains(&number.to_string()))
        .collect();
    assert_eq!(there, [2, 4, 5]);
}

/// It may be the only database that somebody has left. Whatever it is called and however old
/// it is, it stays, and it isn't taken for what is there already either.
#[test]
fn a_folder_of_somebodys_own_is_never_taken_for_a_copy() {
    let (dir, folder) = cut_off();
    let copies = folder.join("before-start");
    let own = ["1", "2", "3", "4", "40", "partial"].map(|name| copies.join(name));
    let own = own.into_iter().chain([
        copies.join(".nonlinear-unfinished-mine"),
        copies.join(format!("{}.1", unfinished('a'))),
    ]);
    let own: Vec<_> = own.collect();
    for folder in &own {
        looks_like_a_copy(folder);
    }
    // One of Nonlinear's, copied by hand, and what only looks like the file that says so.
    says_who_made_it(&own[1], 7);
    says_who_made_it(dir.path(), 3);
    symlink(dir.path().join(MADE_HERE), own[2].join(MADE_HERE)).unwrap();
    fs::create_dir(own[3].join(MADE_HERE)).unwrap();
    // The same as what is there, to the last byte.
    for name in [DATABASE, LOG] {
        fs::copy(folder.join(name), own[4].join(name)).unwrap();
    }
    let everything = || own.iter().map(|one| everything(one)).collect::<Vec<_>>();
    let before = everything();

    assert_eq!(is_cut_off_again(&folder), kept(41));
    for number in 42..=60 {
        made_by_hand(&copies, number);
    }
    assert_eq!(is_cut_off_again(&folder), kept(61));
    assert!(!copies.join("41").exists());
    assert!(copies.join("42").exists());
    assert!(everything() == before);
}

/// Two databases that differ only in the name of a team. SQLite doesn't count changes for
/// certain while there is a log (sqlite.org: fileformat2.html, 1.3.6), so both are as long and
/// begin with the same 100 bytes, which is all of SQLite's header.
fn as_long_and_begin_the_same() -> [Vec<u8>; 2] {
    let (_dir, folder) = cut_off();
    ["one", "two"].map(|name| {
        // Closing puts the log into the database.
        let conn = Connection::open(folder.join(DATABASE)).unwrap();
        let renamed = conn.execute("UPDATE teams SET name = ?1 WHERE prefix = 'LOG'", [name]);
        assert_eq!(renamed.unwrap(), 1);
        drop(conn);
        assert!(!folder.join(LOG).exists());
        fs::read(folder.join(DATABASE)).unwrap()
    })
}

/// It can be the only one that there is: the log that was gone turns up, say, and somebody
/// puts it where it belongs.
#[test]
fn a_copy_that_somebody_changed_stays_for_good() {
    let [ours, theirs] = as_long_and_begin_the_same();
    assert_eq!((ours.len(), &ours[..100]), (theirs.len(), &theirs[..100]));
    assert!(ours != theirs);
    type Change<'a> = &'a dyn Fn(&Path);
    let write = |copy: &Path, name: &str, what: &[u8]| fs::write(copy.join(name), what).unwrap();
    let take = |copy: &Path, name: &str| fs::remove_file(copy.join(name)).unwrap();
    // Whether the copy had a log, and what somebody did with it.
    let seen_at_once: [(&str, bool, Change); 7] = [
        ("the right log came", false, &|copy| {
            write(copy, LOG, b"right")
        }),
        ("a longer log", true, &|copy| {
            write(copy, LOG, b"the right log came")
        }),
        ("another database", true, &|copy| {
            write(copy, DATABASE, b"right")
        }),
        ("the log was moved out", true, &|copy| take(copy, LOG)),
        ("another program was here", true, &|copy| {
            write(copy, "nonlinear.db-shm", b"");
        }),
        ("nobody made it", true, &|copy| take(copy, MADE_HERE)),
        ("it says nothing", true, &|copy| {
            write(copy, MADE_HERE, b"{")
        }),
    ];
    // Only whoever reads all of it sees this.
    let as_long: [(&str, bool, Change); 2] = [
        ("a database as long", true, &|copy| {
            write(copy, DATABASE, &theirs);
        }),
        ("a log as long", true, &|copy| write(copy, LOG, b"theirs")),
    ];
    let changed = |copies: &Path, number: u64, (_, log, change): &(&str, bool, Change)| {
        let copy = copies.join(number.to_string());
        fs::create_dir_all(&copy).unwrap();
        write(&copy, DATABASE, &ours);
        if *log {
            write(&copy, LOG, b"ours..");
        }
        says_who_made_it(&copy, number);
        change(&copy);
        copy
    };

    // The oldest of all, so that they would be the first to go.
    let (_dir, folder) = cut_off();
    let copies = folder.join("before-start");
    let all = seen_at_once.iter().chain(&as_long);
    let theirs: Vec<_> = (1..)
        .zip(all)
        .map(|(n, how)| changed(&copies, n, how))
        .collect();
    let everything = |of: &[PathBuf]| of.iter().map(|one| everything(one)).collect::<Vec<_>>();
    let before = everything(&theirs);
    for number in 10..=29 {
        made_by_hand(&copies, number);
    }
    assert_eq!(is_cut_off_again(&folder), kept(30));
    assert!(everything(&theirs) == before);
    assert!(!copies.join("10").exists() && copies.join("11").exists());

    // The newest, so that they would count among those that stay.
    let (_dir, folder) = cut_off();
    let copies = folder.join("before-start");
    for number in 1..=20 {
        made_by_hand(&copies, number);
    }
    let theirs = (21..).zip(&seen_at_once);
    let theirs: Vec<_> = theirs.map(|(n, how)| changed(&copies, n, how)).collect();
    let before = everything(&theirs);
    assert_eq!(is_cut_off_again(&folder), kept(28));
    assert!(everything(&theirs) == before);
    assert!(!copies.join("1").exists() && copies.join("2").exists());
}

/// It is still what somebody can go back to, as long as it has what it had.
#[test]
fn a_copy_with_something_else_in_it_is_still_named() {
    for (name, named) in [("mine", true), (LOG, true), (DATABASE, false)] {
        let (_dir, folder) = cut_off();
        fs::remove_file(folder.join(LOG)).unwrap();
        assert_eq!(open(&folder).unwrap().found().log, LastLog::Gone);
        let copy = folder.join("before-start/1");
        assert_eq!(names(&copy), [MADE_HERE, DATABASE]);
        fs::write(copy.join(name), "mine").unwrap();
        fs::write(folder.join(DATABASE), "?".repeat(9000)).unwrap();
        let why = why_not(&folder).to_string();
        assert_eq!(
            why.contains("newest folder in before-start"),
            named,
            "{name}: {why}"
        );
        assert_ne!(
            why.contains("Nonlinear couldn't find a backup or a database copy"),
            named,
            "{name}: {why}"
        );
    }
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
    says_who_made_it(&other.join("1"), 1);
    looks_like_a_copy(&other.join(unfinished('a')));
    symlink(&other, folder.join("before-start")).unwrap();
    let before = everything(&other);
    assert!(is_cut_off_again(&folder).copy.unwrap().is_err());
    assert!(everything(&other) == before);

    // Nor one inside.
    fs::rename(folder.join("before-start"), dir.path().join("link")).unwrap();
    let copies = folder.join("before-start");
    fs::create_dir(&copies).unwrap();
    symlink(other.join(unfinished('a')), copies.join(unfinished('b'))).unwrap();
    symlink(other.join("1"), copies.join("1")).unwrap();
    assert_eq!(is_cut_off_again(&folder), kept(2));
    let left = [unfinished('b'), "1".into(), "2".into(), READ_ME.into()];
    assert_eq!(names(&copies), left);
    assert!(everything(&other) == before);
}

/// The newest work counts for more than what can only help after a mistake.
#[test]
fn a_copy_that_cant_be_made_doesnt_stop_the_start() {
    type InTheWay = fn(&Path);
    // What is in the way, and what is written down about it.
    let ways: [(&str, &str, InTheWay); 3] = [
        (
            "a file",
            "\"before-start\" in the folder below isn't a folder",
            |copies| {
                fs::write(copies, "mine").unwrap();
            },
        ),
        ("a folder that is closed", "Permission denied", |copies| {
            fs::create_dir(copies).unwrap();
            fs::set_permissions(copies, Permissions::from_mode(0o500)).unwrap();
        }),
        ("no number is left", "no higher number", no_number_is_left),
    ];
    for ((what, why, in_the_way), was_cut_off) in ways.iter().flat_map(|w| [(w, true), (w, false)])
    {
        let (_dir, folder) = cut_off();
        if !was_cut_off {
            fs::remove_file(folder.join(SERVER_FILE)).unwrap();
        }
        let copies = folder.join("before-start");
        in_the_way(&copies);
        let before = everything(&folder.join(".")).len();
        let store = open(&folder).unwrap();
        let found = store.found();
        assert_eq!(found.cut_off, was_cut_off, "{what}");
        let said = found.copy.clone().unwrap().unwrap_err();
        assert!(said.contains(why), "{what}: {said}");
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
    // Such a stop can come before the first file, and more than once.
    for (random, files) in [('a', 0), ('Z', 1), ('0', 2)] {
        let half = folder.join("before-start").join(unfinished(random));
        fs::create_dir_all(&half).unwrap();
        for name in [MADE_HERE, LOG].iter().take(files) {
            fs::write(half.join(name), "half").unwrap();
        }
    }
    let was = both(&folder);
    assert_eq!(is_cut_off_again(&folder), kept(1));
    assert_eq!(names(&folder.join("before-start")), ["1", READ_ME]);
    assert!(both(&folder.join("before-start/1")) == was);
}

/// A hard stop can leave one. Nothing else with such a name is from here.
#[test]
fn an_unfinished_file_beside_the_copies_is_cleared() {
    let (dir, folder) = cut_off();
    let copies = folder.join("before-start");
    fs::create_dir_all(&copies).unwrap();
    for ours in ['a', '7'] {
        fs::write(copies.join(unfinished(ours)), "half").unwrap();
    }
    let mine = dir.path().join("mine");
    fs::write(&mine, "mine").unwrap();
    symlink(&mine, copies.join(unfinished('l'))).unwrap();
    fs::create_dir(copies.join(unfinished('m'))).unwrap();
    fs::write(copies.join(unfinished('m')).join("mine"), "mine").unwrap();
    let mut left = vec![
        ".mine".into(),
        ".nonlinear-unfinished-a1B2c3".into(),
        unfinished('-'),
    ];
    for mine in &left {
        fs::write(copies.join(mine), "mine").unwrap();
    }
    assert_eq!(is_cut_off_again(&folder), kept(1));
    left.extend([unfinished('l'), unfinished('m'), "1".into(), READ_ME.into()]);
    left.sort();
    assert_eq!(names(&copies), left);
    assert_eq!(fs::read_to_string(&mine).unwrap(), "mine");
}

/// On some disks the Mac keeps in a file beside each of the two what the disk can't. One
/// that nobody knows would keep a copy for good, and a half-made one would be in the way of
/// every other.
#[test]
fn what_a_mac_puts_beside_the_files_of_a_copy_goes_with_it() {
    let (_dir, folder) = cut_off();
    let copies = folder.join("before-start");
    for number in 1..=20 {
        made_by_hand(&copies, number);
    }
    let half = unfinished('a');
    looks_like_a_copy(&copies.join(&half));
    for copy in ["1", &half] {
        for name in [
            ".DS_Store",
            "._nonlinear.db",
            "._nonlinear.db-wal",
            "._.made-by-nonlinear",
        ] {
            fs::write(copies.join(copy).join(name), "the Mac's").unwrap();
        }
    }
    let found = is_cut_off_again(&folder);
    assert_eq!(found, kept(21));
    let left = names(&copies);
    assert_eq!(left.len(), 20 + 1, "and the text: {left:?}");
    for gone in ["1", &half] {
        assert!(!left.contains(&gone.into()), "{left:?}");
    }
}

/// A start that is refused later leaves everything as it was. The copy it has made is still
/// right then, but only as long as both files are the same to the last byte.
#[test]
fn the_same_files_are_copied_only_once() {
    let (_dir, folder) = cut_off();
    let copies = folder.join("before-start");
    let start = |number| assert_eq!(*open(&folder).unwrap().found(), kept(number));
    start(1);
    start(1);
    assert_eq!(names(&copies), ["1", READ_ME]);
    // As long as the file it was made from, but not the same to the last byte.
    for (number, name) in [(2, LOG), (3, DATABASE)] {
        let copy = copies.join((number - 1).to_string()).join(name);
        let mut bytes = fs::read(&copy).unwrap();
        *bytes.last_mut().unwrap() ^= 1;
        fs::write(&copy, bytes).unwrap();
        start(number);
        start(number);
    }
    assert!(both(&copies.join("3")) == both(&folder));
    // Whoever goes on without a log leaves an empty one if it is refused later. The one
    // is as good as the other, and a copy has neither.
    fs::write(folder.join(LOG), "").unwrap();
    fs::remove_file(folder.join("nonlinear.db-shm")).unwrap();
    let mut at = None;
    for emptied in [true, false, true] {
        assert_eq!(folder.join(LOG).exists(), emptied);
        let store = open(&folder).unwrap();
        // However often it is found, it is from the first time.
        let at = *at.get_or_insert(store.found().to_tell[0].at);
        let expected = Found {
            log: LastLog::Gone,
            to_tell: vec![ToTell {
                log: LastLog::Gone,
                copy: Kept::As(4),
                at,
            }],
            ..kept(4)
        };
        assert_eq!(*store.found(), expected, "{emptied}");
        drop(store);
        assert_eq!(names(&copies.join("4")), [MADE_HERE, DATABASE]);
        if emptied {
            fs::remove_file(folder.join(LOG)).unwrap();
            fs::remove_file(folder.join("nonlinear.db-shm")).unwrap();
        }
    }
}

/// What a run saves can all be in the log, and then the database is still as it was before
/// that. If the log is taken away after it, the copy from before the run has the right
/// database, but its date says that it is too old. People go by that.
#[test]
fn a_copy_from_before_another_run_isnt_used_again() {
    let (_dir, folder) = cut_off();
    without_its_log(&folder);
    let copy = || {
        let store = open(&folder).unwrap();
        store.found().copy.clone().unwrap().unwrap()
    };
    // Starts that are refused later don't write their address down.
    for _ in 0..25 {
        assert_eq!(copy(), "before-start/1");
        without_its_log(&folder);
    }
    fs::write(folder.join(SERVER_FILE), "{ }").unwrap();
    for _ in 0..3 {
        assert_eq!(copy(), "before-start/2");
        without_its_log(&folder);
    }
    // One from tomorrow says that a clock was wrong, so nobody knows.
    let address = fs::File::options()
        .write(true)
        .open(folder.join(SERVER_FILE));
    let tomorrow = SystemTime::now() + Duration::from_secs(24 * 60 * 60);
    address.unwrap().set_modified(tomorrow).unwrap();
    assert_eq!(copy(), "before-start/3");
}

/// What it leads to is about to change.
#[test]
fn a_link_to_the_same_is_no_copy() {
    let (_dir, folder) = cut_off();
    drop(open(&folder).unwrap());
    let database = folder.join("before-start/1").join(DATABASE);
    fs::remove_file(&database).unwrap();
    symlink(folder.join(DATABASE), &database).unwrap();
    let store = open(&folder).unwrap();
    assert_eq!(*store.found(), kept(2));
}

/// An orderly stop leaves a log too if somebody reads. There is a copy then, because that
/// log can be swapped as well, but nothing was cut off.
#[test]
fn without_a_cut_off_run_a_log_is_kept_and_nothing_is_said() {
    let (dir, folder) = cut_off();
    fs::rename(folder.join(SERVER_FILE), dir.path().join(SERVER_FILE)).unwrap();
    let was = both(&folder);
    let store = open(&folder).unwrap();
    let expected = Found {
        cut_off: false,
        ..kept(1)
    };
    assert_eq!(*store.found(), expected);
    assert!(both(&folder.join("before-start/1")) == was);
}

/// Without its log it would be older than it seems.
#[test]
fn a_copy_cant_be_restored_as_a_backup() {
    let (dir, folder) = cut_off();
    is_cut_off_again(&folder);
    let why = restore_into(&folder.join("before-start/1"), &dir.path().join("new"));
    let why = why.unwrap_err().to_string();
    assert!(why.contains("Choose another backup"), "{why}");
    assert!(!dir.path().join("new").exists());
}

const READ_ME: &str = "READ ME.txt";

/// It is the only place that says how to use the copies. Whoever has written something into
/// it keeps that.
#[test]
fn a_text_beside_the_copies_says_how_to_use_them() {
    let (_dir, folder) = cut_off();
    let text = folder.join("before-start").join(READ_ME);
    assert_eq!(is_cut_off_again(&folder), kept(1));
    let said = fs::read_to_string(&text).unwrap();
    assert!(
        said.contains("The FIRST one that was created after"),
        "{said}"
    );
    let mode = fs::metadata(&text).unwrap().permissions().mode();
    assert_eq!(mode & 0o777, 0o600);

    fs::write(&text, "mine").unwrap();
    assert_eq!(is_cut_off_again(&folder), kept(2));
    assert_eq!(fs::read_to_string(&text).unwrap(), "mine");

    // It comes back with the next copy, and also if the newest one is still right.
    for _ in 0..2 {
        fs::remove_file(&text).unwrap();
        assert_eq!(*open(&folder).unwrap().found(), kept(3));
        assert_eq!(fs::read_to_string(&text).unwrap(), said);
    }
    let left = names(&folder.join("before-start"));
    assert_eq!(left, ["1", "2", "3", READ_ME]);
}

/// The copy is there all the same.
#[test]
fn a_text_that_cant_be_written_stops_nothing() {
    let (_dir, folder) = cut_off();
    // Keep copy 1 without changing the database, then remove the text and close `before-start`
    // so the next open reuses copy 1 and fails to write the text.
    drop(open(&folder).unwrap());
    let copies = folder.join("before-start");
    fs::remove_file(copies.join(READ_ME)).unwrap();
    fs::set_permissions(&copies, Permissions::from_mode(0o500)).unwrap();
    let found = open(&folder).unwrap().found().clone();
    fs::set_permissions(&copies, Permissions::from_mode(0o700)).unwrap();
    assert_eq!(found.copy, kept(1).copy);
    let why = found.no_text.unwrap();
    assert!(why.contains("Permission denied"), "{why}");
    assert_eq!(names(&copies), ["1"]);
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

/// The same folder as a hard stop leaves it, somewhere else. Copied by another program,
/// because this one has the database open.
fn stopped_hard(folder: &Path) -> (TempDir, PathBuf) {
    let dir = TempDir::new().unwrap();
    let copy = fs::canonicalize(dir.path()).unwrap().join("data");
    let mut copying = Command::new("/bin/cp");
    let copied = copying.arg("-R").args([folder, &copy]).status().unwrap();
    assert!(copied.success());
    fs::write(copy.join(SERVER_FILE), "{}").unwrap();
    (dir, copy)
}

/// A start that goes on and has told the owner, and what the owner is told then.
fn told(folder: &Path) -> (Store, Vec<AskView>) {
    told_at(folder, Arc::new(SystemClock))
}

fn told_at(folder: &Path, clock: Arc<dyn Clock>) -> (Store, Vec<AskView>) {
    let store = open_at(folder, clock).unwrap();
    store.start_worked().unwrap();
    store.tell_cut_off().unwrap();
    store.forget_what_was_told().unwrap();
    assert!(!folder.join(TO_TELL).exists());
    let told = store.open_asks().unwrap();
    (store, told)
}

type Before = fn(&Path);
/// What can be found after a cut-off run, how that comes about, and what is said of it.
const FOUND: [(&str, Before, &[&str]); 4] = [
    (
        "a copy",
        |_| (),
        &[
            "The database is in order",
            "there is nothing to do",
            "the folder before-start",
            "READ ME.txt",
        ],
    ),
    (
        "no copy",
        |folder| fs::write(folder.join("before-start"), "mine").unwrap(),
        &[
            "The database is in order",
            "couldn't be copied",
            "free space",
            "there is nothing to do",
            "put the right nonlinear.db there alone",
        ],
    ),
    (
        "no log",
        |folder| fs::rename(folder.join(LOG), folder.join("moved")).unwrap(),
        &[
            "The database is in order",
            "nonlinear.db-wal was gone or empty",
            "also said if another program has opened the database since Nonlinear was cut off",
            "Look whether what was done last before that is there",
            "don't put it back",
            "the folder before-start",
            "READ ME.txt",
        ],
    ),
    (
        "no log and no copy",
        |folder| {
            fs::rename(folder.join(LOG), folder.join("moved")).unwrap();
            fs::write(folder.join("before-start"), "mine").unwrap();
        },
        &[
            "The database is in order",
            "nonlinear.db-wal was gone or empty",
            "also said if another program has opened the database since Nonlinear was cut off",
            "Look whether what was done last before that is there",
            "don't put it back",
            "couldn't be copied",
            "free space",
        ],
    ),
];

#[test]
fn the_owner_is_told_once_after_a_cut_off_run() {
    for (what, before, words) in FOUND {
        let (_dir, folder) = cut_off();
        before(&folder);
        let (store, asks) = told(&folder);
        assert_eq!(asks.len(), 1, "{what}");
        assert_eq!((&asks[0].issue, &asks[0].crew), (&None, &None), "{what}");
        let said = &asks[0].question;
        let has_no_log = what.starts_with("no log");
        let begins = if has_no_log { MAY_BE_MISSING } else { CUT_OFF };
        assert!(said.starts_with(begins), "{said}");
        for part in words {
            assert!(said.contains(part), "{what}, {part}: {said}");
        }
        assert!(!said.contains(folder.to_str().unwrap()), "{what}: {said}");
        // Not by its number: after the next cut-off run that would be the wrong one.
        assert!(!said.contains("before-start/"), "{what}: {said}");
        store.tell_cut_off().unwrap();
        assert_eq!(store.open_asks().unwrap(), asks, "{what}");

        // The next time is another one, even if it reads the same.
        store.answer(&owner_ctx(), asks[0].id, "I know.").unwrap();
        store.tick().unwrap();
        assert_eq!(store.open_asks().unwrap(), [], "{what}");
        let (_dir, again) = stopped_hard(&folder);
        if has_no_log {
            // Out of the way, and there is another one now.
            fs::remove_file(again.join("moved")).unwrap();
            fs::rename(again.join(LOG), again.join("moved")).unwrap();
            fs::remove_file(again.join("nonlinear.db-shm")).unwrap();
        }
        let (_store, asks) = told(&again);
        assert_eq!(
            asks.len(),
            1,
            "{what}, after the owner has closed the first"
        );
    }
}

/// Whether there is a copy or not, whoever needs one of the others has to know how. But a
/// notice never points to what isn't there, or to what can't help.
#[test]
fn a_notice_points_to_the_text_if_that_is_there() {
    for (has_a_log, has_a_copy, has_the_text) in (0..8).map(|n| (n & 1 > 0, n & 2 > 0, n & 4 > 0)) {
        let what = format!("log: {has_a_log}, copy: {has_a_copy}, text: {has_the_text}");
        let (_dir, folder) = cut_off();
        if !has_a_log {
            without_its_log(&folder);
        }
        let copies = folder.join("before-start");
        fs::create_dir(&copies).unwrap();
        if has_the_text {
            fs::write(copies.join(READ_ME), "how to use them").unwrap();
        }
        if !has_a_copy {
            no_number_is_left(&copies);
        } else if !has_the_text {
            // A folder in its place stops the text from being written and isn't taken for it.
            fs::create_dir(copies.join(READ_ME)).unwrap();
        }
        let store = open(&folder).unwrap();
        store.start_worked().unwrap();
        store.tell_cut_off().unwrap();
        let asks = store.open_asks().unwrap();
        assert_eq!(asks.len(), 1, "{what}: {asks:?}");
        let said = &asks[0].question;
        assert_eq!(said.starts_with(CUT_OFF), has_a_log, "{what}: {said}");
        // The other copies are older than a log that is gone, so none of them fits it.
        let fits_none = !has_a_log && !has_a_copy;
        assert_eq!(
            said.contains(READ_ME),
            has_the_text && !fits_none,
            "{what}: {said}"
        );
        assert_eq!(
            said.contains("from earlier starts and doesn't fit that file."),
            fits_none,
            "{what}: {said}"
        );
        assert_eq!(
            !said.contains("couldn't be copied"),
            has_a_copy,
            "{what}: {said}"
        );
        assert!(said.contains("before-start in"), "{what}: {said}");
        assert!(
            said.ends_with('.') && !said.contains(".."),
            "{what}: {said}"
        );
    }
}

/// What the owner is told starts with one of these, and nothing else does.
const CUT_OFF: &str = "Nonlinear was cut off the last time it ran.";
const MAY_BE_MISSING: &str = "Nonlinear was cut off, and the newest work may be missing.";

/// The same folder after one more change and one more hard stop, once its next start has
/// told the owner.
fn told_again(folder: &Path, before: Before) -> (TempDir, PathBuf, Store, Vec<AskView>) {
    let (dir, again) = stopped_hard(folder);
    before(&again);
    let (store, asks) = told(&again);
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    (dir, again, store, asks)
}

fn without_its_log(folder: &Path) {
    for name in [LOG, "nonlinear.db-shm"] {
        if folder.join(name).exists() {
            fs::remove_file(folder.join(name)).unwrap();
        }
    }
}

/// Only the last run counts, as long as nothing is missing.
#[test]
fn a_newer_notice_takes_the_place_of_the_older() {
    for (what, before, _) in &FOUND[..2] {
        let (_dir, folder) = cut_off();
        before(&folder);
        let (store, first) = told(&folder);
        assert_eq!(first.len(), 1, "{what}");
        store.add_team(&owner_ctx(), "NEW", "Test").unwrap();
        let (_dir, _, store, now) = told_again(&folder, |again| {
            if again.join("before-start").is_file() {
                fs::remove_file(again.join("before-start")).unwrap();
            }
        });
        assert!(store.found().copy.clone().unwrap().is_ok(), "{what}");
        assert_eq!(now.len(), 1, "{what}");
        // Once there is a copy, it stays as it is: what it says is still so.
        let the_same = *what == "a copy";
        assert_eq!(now[0].id == first[0].id, the_same, "{what}: {now:?}");
        assert!(now[0].question.contains(READ_ME), "{what}: {now:?}");
    }
}

/// That there is a copy now says nothing about what was gone before. So this stays until
/// the owner has read it, however often Nonlinear is cut off meanwhile.
#[test]
fn that_work_may_be_missing_is_told_until_the_owner_closes_it() {
    let (_dir, folder) = cut_off();
    // As long as a store is open, what it has saved is still in the log.
    let (_store, first) = told(&folder);
    assert!(first[0].question.starts_with(CUT_OFF), "{first:?}");

    // What was said about the run before that is no longer about the last one.
    let (_dir, folder, _store, missing) = told_again(&folder, without_its_log);
    assert_eq!(missing.len(), 1, "{missing:?}");
    assert!(
        missing[0].question.starts_with(MAY_BE_MISSING),
        "{missing:?}"
    );

    let (_dir, folder, _store, asks) = told_again(&folder, |_| ());
    let (_dir, folder, store, later) = told_again(&folder, |_| ());
    for asks in [&asks, &later] {
        assert_eq!(asks.len(), 2, "{asks:?}");
        assert!(asks.contains(&missing[0]), "{asks:?}");
        let other = asks.iter().find(|ask| ask.id != missing[0].id).unwrap();
        assert!(other.question.starts_with(CUT_OFF), "{asks:?}");
    }

    store
        .answer(&owner_ctx(), missing[0].id, "I know.")
        .unwrap();
    store.tick().unwrap();
    let (_dir, folder, store, asks) = told_again(&folder, |_| ());
    assert_eq!(asks.len(), 1, "{asks:?}");
    assert!(asks[0].question.starts_with(CUT_OFF), "{asks:?}");

    // And the next time it is a new one, even if it reads the same. The answer to the
    // first is in the database itself by then.
    store.fold_in_the_log().unwrap();
    let (_dir, _, _store, asks) = told_again(&folder, without_its_log);
    assert_eq!(asks.len(), 1, "{asks:?}");
    assert!(asks[0].question.starts_with(MAY_BE_MISSING), "{asks:?}");
    assert_ne!(asks[0].id, missing[0].id);
}

/// Each time something else is missing, from another day. So the newer notice takes the place
/// of one that is still open, and says how often it was, or the older ones would be forgotten.
#[test]
fn work_that_may_be_missing_is_told_each_time() {
    let (mut dir, mut folder) = cut_off();
    without_its_log(&folder);
    let mut last: Option<(AskView, Store, TempDir)> = None;
    for often in ["", "second", "third", "fourth", "5th"] {
        let (store, asks) = told(&folder);
        assert_eq!(asks.len(), 1, "{often}: {asks:?}");
        let now = asks[0].clone();
        assert!(now.question.starts_with(MAY_BE_MISSING), "{now:?}");
        let words = format!(
            "{MAY_BE_MISSING} This is the {often} time since you last closed this notice. When"
        );
        assert_eq!(
            now.question.starts_with(&words),
            !often.is_empty(),
            "{now:?}"
        );
        assert_eq!(now.question.contains(SINCE), !often.is_empty(), "{now:?}");
        if let Some((before, ..)) = &last {
            assert!(now.asked_at > before.asked_at, "{often}: {now:?}");
            assert_eq!(
                answer(&store, before.id),
                "A newer notice takes the place of this one."
            );
        }
        store.tell_cut_off().unwrap();
        assert_eq!(store.open_asks().unwrap(), asks, "{often}, tried again");
        // The log that has this goes next, and the notice isn't only in there.
        store.write(&owner_ctx(), "note", &(), add_note).unwrap();
        let (next_dir, next) = stopped_hard(&folder);
        without_its_log(&next);
        last = Some((now, store, dir));
        (dir, folder) = (next_dir, next);
    }

    let (store, asks) = told(&folder);
    assert!(asks[0].question.contains("the 6th time"), "{asks:?}");
    store.answer(&owner_ctx(), asks[0].id, "I know.").unwrap();
    store.fold_in_the_log().unwrap();
    let (_dir, _, _store, asks) = told_again(&folder, without_its_log);
    assert_eq!(asks.len(), 1, "{asks:?}");
    assert!(asks[0].question.starts_with(MAY_BE_MISSING), "{asks:?}");
    assert!(!asks[0].question.contains(SINCE), "{asks:?}");
}

/// Once a start has looked, or saved something, nothing in the folder shows any more that
/// something was missing. So it is written down before that.
#[test]
fn what_a_start_couldnt_tell_is_told_by_the_next_one() {
    type Then = fn(&Path, Store);
    let ways: [(&str, bool, Then); 4] = [
        ("it was refused", true, |_, store| drop(store)),
        ("it was cut off", true, |_, store| {
            store.start_worked().unwrap();
            store.write(&owner_ctx(), "note", &(), add_note).unwrap();
            // Without what a hard stop doesn't do.
            store
                .with_writer(|conn| {
                    let stays = DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE;
                    Ok(conn.set_db_config(stays, true)?)
                })
                .unwrap();
        }),
        ("it stopped in order", false, |folder, store| {
            store.start_worked().unwrap();
            store.write(&owner_ctx(), "note", &(), add_note).unwrap();
            drop(store);
            fs::remove_file(folder.join(SERVER_FILE)).unwrap();
        }),
        ("the database is gone", false, |folder, store| {
            drop(store);
            for name in [DATABASE, LOG] {
                fs::remove_file(folder.join(name)).unwrap();
            }
        }),
    ];
    for (what, is_cut_off, then) in ways {
        for ends_too_early in [true, false] {
            let what = format!("{what}, ends too early: {ends_too_early}");
            let (_dir, folder) = cut_off();
            let first = open(&folder).unwrap();
            let (_dir, folder) = stopped_hard(&folder);
            drop(first);
            fs::remove_dir_all(folder.join("before-start")).unwrap();
            if ends_too_early {
                let log = fs::read(folder.join(LOG)).unwrap();
                fs::write(folder.join(LOG), &log[..log.len() - 1]).unwrap();
            } else {
                without_its_log(&folder);
            }
            for number in 1..=20 {
                made_by_hand(&folder.join("before-start"), number);
            }
            let store = open(&folder).unwrap();
            let log = if ends_too_early {
                LastLog::NotWhole
            } else {
                LastLog::Gone
            };
            let expected = [ToTell {
                log,
                copy: Kept::As(21),
                at: store.found().to_tell[0].at,
            }];
            assert_eq!(store.found().to_tell, expected, "{what}");
            then(&folder, store);
            assert!(folder.join(TO_TELL).exists(), "{what}");
            assert!(!folder.join("before-start/1").exists(), "{what}");

            let (store, asks) = told(&folder);
            assert_eq!(store.found().cut_off, is_cut_off, "{what}");
            assert_eq!(store.found().to_tell, expected, "{what}");
            assert_eq!(asks.len(), 1, "{what}: {asks:?}");
            let said = &asks[0].question;
            assert!(said.starts_with(MAY_BE_MISSING), "{what}: {said}");
            assert_eq!(
                said.contains("the end of its log"),
                ends_too_early,
                "{what}"
            );
            assert!(said.contains("how to put it together"), "{what}: {said}");
            assert!(!said.contains(SINCE), "{what}: {said}");
        }
    }
}

/// SQLite begins its index anew for the look, also if that finds another reason to refuse the
/// start. Nothing would say any more then that the end of the log was missing.
#[test]
fn a_look_that_refuses_the_start_forgets_nothing_that_has_to_be_told() {
    type Wrong = fn(&mut Vec<u8>);
    let ways: [(&str, Wrong, &str); 2] = [
        (
            "damaged",
            |database| damage(database),
            "The database file is damaged",
        ),
        (
            // Where SQLite keeps `user_version` (sqlite.org: fileformat2.html, 1.3).
            "from a newer version",
            |database| database[60..64].copy_from_slice(&999_u32.to_be_bytes()),
            "saved by a newer version",
        ),
    ];
    for (what, wrong, words) in ways {
        let (_dir, folder) = cut_off();
        let store = open(&folder).unwrap();
        store.start_worked().unwrap();
        store.fold_in_the_log().unwrap();
        store.write(&owner_ctx(), "note", &(), add_note).unwrap();
        store.write(&owner_ctx(), "note", &(), add_note).unwrap();
        let (_dir, folder) = stopped_hard(&folder);
        drop(store);
        fs::remove_dir_all(folder.join("before-start")).unwrap();
        let log = fs::read(folder.join(LOG)).unwrap();
        fs::write(folder.join(LOG), &log[..log.len() - 1]).unwrap();
        let right = fs::read(folder.join(DATABASE)).unwrap();
        let mut other = right.clone();
        wrong(&mut other);
        fs::write(folder.join(DATABASE), &other).unwrap();
        for _ in 0..2 {
            let why = why_not(&folder).to_string();
            assert!(why.contains(words), "{what}: {why}");
            assert!(fs::read(folder.join(DATABASE)).unwrap() == other, "{what}");
            let now = fs::read(folder.join(LOG)).unwrap();
            assert!(now == log[..log.len() - 1], "{what}");
            assert_eq!(names(&folder.join("before-start")), ["to-tell.json"]);
        }

        fs::write(folder.join(DATABASE), &right).unwrap();
        let (store, asks) = told(&folder);
        assert_eq!(store.found().log, LastLog::Whole, "{what}");
        assert_eq!(asks.len(), 1, "{what}: {asks:?}");
        let said = &asks[0].question;
        assert!(said.starts_with(MAY_BE_MISSING), "{what}: {said}");
        assert!(said.contains("the end of its log"), "{what}: {said}");
        assert!(said.contains("how to put it together"), "{what}: {said}");
        assert!(!said.contains(SINCE), "{what}: {said}");
    }
}

/// How a notice says when an earlier one was, in a year like this one.
fn on(at: Ms) -> String {
    let at = Timestamp::from_millisecond(at).unwrap();
    let here = at.to_zoned_datetime(TimeZone::system());
    here.strftime("on %-d %B at %H:%M").to_string()
}

const DAY: Ms = 24 * 60 * 60_000;

/// Each of them may be the one at which something was really lost, and the owner needs its
/// time to find the right folder. So none of them drops out of the words, whether it was told
/// at the time or not.
#[test]
fn a_notice_names_the_times_before_it() {
    let clock = Arc::new(TestClock::new());
    let (_dirs, mut folder) = cut_off();
    let mut dirs = vec![_dirs];
    without_its_log(&folder);
    let mut times = Vec::new();
    // The third one never gets to tell it.
    for tells in [true, true, false, true, true, true] {
        clock.advance(DAY);
        times.push(clock.now());
        let store = open_at(&folder, clock.clone()).unwrap();
        store.start_worked().unwrap();
        if tells {
            store.tell_cut_off().unwrap();
            store.forget_what_was_told().unwrap();
            let asks = store.open_asks().unwrap();
            assert_eq!(asks.len(), 1, "{asks:?}");
            assert_eq!(asks[0].asked_at, clock.now());
            let said = &asks[0].question;
            let earlier: Vec<_> = times.iter().rev().skip(1).map(|at| on(*at)).collect();
            let words = match earlier.as_slice() {
                [] => "Look whether what was done last before that is there.".to_string(),
                [one] => format!("It also happened {one}. Look for what"),
                [three, two, one] => {
                    format!("It also happened {three}, {two} and {one}. Look for what")
                }
                [four, three, two, one] => format!(
                    "It also happened {four}, {three} and {two}, and once before that, {one}. Look"
                ),
                [five, four, three, _, one] => format!(
                    "It also happened {five}, {four} and {three}, and 2 times before that, first \
                     {one}. Look for what was done last before each of them."
                ),
                more => panic!("{more:?}"),
            };
            assert!(said.contains(&words), "{words} {said}");
            assert_eq!(said.contains("It also"), times.len() > 1, "{said}");
        }
        store.write(&owner_ctx(), "note", &(), add_note).unwrap();
        store.fold_in_the_log().unwrap();
        store.write(&owner_ctx(), "note", &(), add_note).unwrap();
        let (dir, next) = stopped_hard(&folder);
        without_its_log(&next);
        dirs.push(dir);
        folder = next;
    }

    // What the owner has closed is no longer named.
    let store = open_at(&folder, clock.clone()).unwrap();
    store.start_worked().unwrap();
    store.tell_cut_off().unwrap();
    store.forget_what_was_told().unwrap();
    let open = store.open_asks().unwrap().remove(0);
    store.answer(&owner_ctx(), open.id, "I know.").unwrap();
    store.fold_in_the_log().unwrap();
    let (_dir, _, _store, asks) = told_again(&folder, without_its_log);
    assert!(!asks[0].question.contains("It also happened"), "{asks:?}");
}

/// The older notice pointed to the text, and this one takes its place. Its own file fits none
/// of the folders, but the older one's still does.
#[test]
fn without_a_copy_a_notice_still_says_what_helps_with_an_earlier_loss() {
    let (_dir, folder) = cut_off();
    without_its_log(&folder);
    let (_dir, _, _store, asks) = told_again(&folder, |_| ());
    assert!(asks[0].question.contains(READ_ME), "{asks:?}");
    let (_dir, _, _store, asks) = told_again(&folder, |folder| {
        let (store, _) = told(folder);
        drop(store);
        without_its_log(folder);
        fs::write(folder.join(SERVER_FILE), "{}").unwrap();
        no_number_is_left(&folder.join("before-start"));
    });
    let said = &asks[0].question;
    assert!(said.contains("It also happened"), "{said}");
    let words = "is from earlier starts and doesn't fit that file. If one from an earlier time \
                 turns up, READ ME.txt in there says how to use it.";
    assert!(said.contains(words), "{said}");
}

/// Somebody who reads can keep the note there long after it was told, or it can't be taken
/// away. The time tells what was told already.
#[test]
fn what_was_told_isnt_told_again() {
    let (first_dir, mut folder) = cut_off();
    without_its_log(&folder);
    // Two of them, and no run could tell the first.
    let store = open(&folder).unwrap();
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    store.fold_in_the_log().unwrap();
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    let (second_dir, next) = stopped_hard(&folder);
    without_its_log(&next);
    folder = next;
    let two = open(&folder).unwrap();
    two.start_worked().unwrap();
    let note = fs::read(folder.join(TO_TELL)).unwrap();
    two.tell_cut_off().unwrap();
    let told_first = two.open_asks().unwrap();
    assert!(told_first[0].question.contains("the second time"));
    // As long as a store is open, its folder is as a hard stop leaves it.
    let mut before = vec![(store, first_dir), (two, second_dir)];

    let start = |folder: &Path| {
        let (dir, next) = stopped_hard(folder);
        fs::write(next.join(TO_TELL), &note).unwrap();
        let store = open(&next).unwrap();
        store.start_worked().unwrap();
        store.tell_cut_off().unwrap();
        store.forget_what_was_told().unwrap();
        assert!(!next.join(TO_TELL).exists());
        let mut asks = store.open_asks().unwrap();
        // That this run was cut off is something else, and still said.
        let others = asks.iter().filter(|ask| ask.question.starts_with(CUT_OFF));
        assert_eq!(others.count(), 1, "{asks:?}");
        asks.retain(|ask| ask.question.starts_with(MAY_BE_MISSING));
        (dir, next, store, asks)
    };
    for _ in 0..3 {
        let (dir, next, store, asks) = start(&folder);
        assert_eq!(asks, told_first);
        before.push((store, dir));
        folder = next;
    }

    // Nor once the owner has closed it.
    let (last, _) = before.last().unwrap();
    last.answer(&owner_ctx(), told_first[0].id, "I know.")
        .unwrap();
    let (dir, next, store, asks) = start(&folder);
    assert_eq!(asks, []);
    before.push((store, dir));

    // The next loss is a new one, and it is the first since then.
    let (store, _) = before.last().unwrap();
    store.fold_in_the_log().unwrap();
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    let (_dir, lost) = stopped_hard(&next);
    without_its_log(&lost);
    fs::write(lost.join(TO_TELL), &note).unwrap();
    let (_store, asks) = told(&lost);
    assert_eq!(asks.len(), 1, "{asks:?}");
    assert!(asks[0].question.starts_with(MAY_BE_MISSING), "{asks:?}");
    assert!(!asks[0].question.contains(SINCE), "{asks:?}");
}

/// The first was told, and somebody who reads keeps its note there. Then a start finds that
/// the end of the log is missing, and is refused for another reason. The next one would know
/// only of the first.
#[test]
fn a_second_loss_is_written_down_although_the_first_still_is() {
    // The second time with the end of the year between the two.
    let next_year = civil::date(2027, 1, 1).to_zoned_datetime(TimeZone::system());
    let next_year = next_year.unwrap().timestamp().as_millisecond();
    for (first, words) in [
        (next_year - 120_000, "on 31 December at 23:58."),
        (next_year - 1, "on 31 December 2026 at 23:59."),
    ] {
        let clock = Arc::new(TestClock::new());
        clock.advance(first - clock.now());
        let said = a_second_loss_after_the_first(&clock);
        let words = format!("It also happened {words}");
        assert!(said.contains(&words), "{words} {said}");
    }
}

/// What is said of the second one, some seconds after the first.
fn a_second_loss_after_the_first(clock: &Arc<TestClock>) -> String {
    let (_dir, folder) = cut_off();
    without_its_log(&folder);
    let store = open_at(&folder, clock.clone()).unwrap();
    store.start_worked().unwrap();
    let note = fs::read(folder.join(TO_TELL)).unwrap();
    store.tell_cut_off().unwrap();
    store.forget_what_was_told().unwrap();
    let first = store.open_asks().unwrap().remove(0);
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    let (_dir, folder) = stopped_hard(&folder);
    drop(store);
    fs::write(folder.join(TO_TELL), &note).unwrap();
    let log = fs::read(folder.join(LOG)).unwrap();
    fs::write(folder.join(LOG), &log[..log.len() - 1]).unwrap();
    let right = fs::read(folder.join(DATABASE)).unwrap();
    let mut damaged = right.clone();
    damage(&mut damaged);
    fs::write(folder.join(DATABASE), damaged).unwrap();
    for _ in 0..2 {
        clock.advance(10_000);
        let why = why_not_at(&folder, clock.clone()).to_string();
        assert!(why.contains("The database file is damaged"), "{why}");
    }

    fs::write(folder.join(DATABASE), right).unwrap();
    let (_store, asks) = told_at(&folder, clock.clone());
    assert_eq!(asks.len(), 1, "{asks:?}");
    let said = &asks[0].question;
    assert!(said.contains("the second time"), "{said}");
    assert!(said.contains("the end of its log"), "{said}");
    assert!(asks[0].asked_at > first.asked_at, "{asks:?}");
    said.clone()
}

/// The newest copy can be newer than any backup. But a refusal never points to what isn't
/// there. What it says is followed in the server's tests, word for word.
#[test]
fn a_refusal_names_only_what_there_is_to_go_back_to() {
    let (_dir, folder) = cut_off();
    let store = open(&folder).unwrap();
    store.start_worked().unwrap();
    let last = "compare creation times. Backup names use UTC. Use the latest available copy: the \
                contents of the newest folder in before-start or nonlinear.db from the newest \
                backup in ";
    for n in 0..16 {
        let [is_gone, backup, copy, text] = [1, 2, 4, 8].map(|bit| n & bit > 0);
        let what = format!("gone: {is_gone}, backup: {backup}, copy: {copy}, text: {text}");
        let (_dir, folder) = stopped_hard(&folder);
        if is_gone {
            fs::rename(folder.join(DATABASE), folder.join("aside")).unwrap();
        } else {
            fs::write(folder.join(DATABASE), "?".repeat(9000)).unwrap();
        }
        let copies = folder.join("before-start");
        if !copy {
            // One of somebody's own is still there.
            fs::remove_file(copies.join("1").join(MADE_HERE)).unwrap();
        }
        if !text {
            fs::rename(copies.join(READ_ME), copies.join("mine")).unwrap();
        }
        // A folder that isn't finished is no backup.
        let name = ["2025-12-26T07-00-00Z.partial", "2025-12-26T07-00-00Z"][usize::from(backup)];
        looks_like_a_copy(&folder.join("backups").join(name));
        let why = why_not(&folder).to_string();
        stands_alone(&why, folder.to_str().unwrap());
        let (_, then) = why.split_once("gone for good, ").expect(&what);
        let says = match (backup, copy) {
            (true, true) if text => format!("{last}backups. WHAT TO DO in before-start/{READ_ME}"),
            (false, true) if text => {
                format!("{last}a second backup folder, if you ever chose one. WHAT TO DO in ")
            }
            (true, _) => "restore the newest backup in the folder \"backups\" in ".into(),
            (false, true) => "restore the newest folder in \"before-start\" in ".into(),
            (false, false) => "Nonlinear couldn't find a backup or a database copy".into(),
        };
        assert!(then.starts_with(&says), "{what}: {why}");
        // Nobody can do that yet.
        assert!(!why.to_lowercase().contains("go back"), "{what}: {why}");
    }
}

/// The names of the files that are open in this folder, each as often as it is open.
#[cfg(target_os = "macos")]
fn open_files(folder: &Path) -> Vec<String> {
    let mut list = Command::new("/usr/sbin/lsof");
    list.args(["-n", "-P", "-F", "n", "-p", &std::process::id().to_string()]);
    let list = String::from_utf8(list.output().unwrap().stdout).unwrap();
    let inside = format!("n{}/", folder.display());
    let names = list.lines().filter_map(|line| line.strip_prefix(&inside));
    let mut names: Vec<_> = names.map(str::to_owned).collect();
    names.sort();
    names
}

#[cfg(not(target_os = "macos"))]
fn open_files(folder: &Path) -> Vec<String> {
    let mut names = Vec::new();
    for entry in fs::read_dir("/proc/self/fd").unwrap().flatten() {
        let Ok(target) = fs::read_link(entry.path()) else {
            continue;
        };
        if let Ok(rest) = target.strip_prefix(folder) {
            names.push(rest.to_string_lossy().into_owned());
        }
    }
    names.sort();
    names
}

/// SQLite opens the log for a connection only when that is first used, so how many are open
/// depends on what happened to be done at the same time. This uses each one.
fn use_all_connections(store: &Store) {
    let all_at_once = Barrier::new(4);
    let look = || {
        let looked = store.read(|conn| {
            conn.query_row("SELECT count(*) FROM teams", [], |_| Ok(()))?;
            all_at_once.wait();
            Ok(())
        });
        looked.unwrap();
    };
    thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(look);
        }
    });
    assert_eq!(store.crew_for_key("nobody has this one").unwrap(), None);
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
}

/// The watches of worktrees take all but a number of files that has to be enough for
/// everything else. So a start doesn't keep what it opens to look through and to copy.
#[test]
fn a_start_after_a_hard_stop_keeps_no_more_files_open() {
    let mut usual = None;
    for was_cut_off in [Some(false), Some(true), None] {
        let (_dir, folder) = cut_off();
        match was_cut_off {
            // As after an orderly stop.
            Some(false) => {
                let conn = Connection::open(folder.join(DATABASE)).unwrap();
                conn.query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
                    .unwrap();
                drop(conn);
                assert!(!folder.join(LOG).exists());
                fs::remove_file(folder.join(SERVER_FILE)).unwrap();
            }
            Some(true) => {}
            None => without_its_log(&folder),
        }
        let store = open(&folder).unwrap();
        assert_eq!(store.found().copy.is_some(), was_cut_off != Some(false));
        use_all_connections(&store);
        let now = open_files(&folder);
        assert_eq!(now.iter().filter(|name| *name == LOG).count(), 6);
        assert_eq!(
            *usual.get_or_insert_with(|| now.clone()),
            now,
            "{was_cut_off:?}"
        );
    }
}

/// Neither of them was told, so the notice is about both.
#[test]
fn two_losses_that_werent_told_are_two() {
    let (_dir, folder) = cut_off();
    without_its_log(&folder);
    let store = open(&folder).unwrap();
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    store.fold_in_the_log().unwrap();
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    let (_dir, folder) = stopped_hard(&folder);
    without_its_log(&folder);
    let (_store, asks) = told(&folder);
    assert!(asks[0].question.contains("the second time"), "{asks:?}");

    // One more, on top of the notice that is open.
    let (_dir, _, _store, asks) = told_again(&folder, without_its_log);
    assert_eq!(asks.len(), 1, "{asks:?}");
    assert!(asks[0].question.contains("the third time"), "{asks:?}");
}

/// A notice that is only in the log gets lost with it, and then nothing would say any more
/// that there was an earlier loss. As long as somebody reads, some of the log can't go into
/// the database.
#[test]
fn what_was_told_is_forgotten_only_once_the_database_has_it() {
    let (_dir, folder) = cut_off();
    without_its_log(&folder);
    let store = open(&folder).unwrap();
    store.start_worked().unwrap();
    let mut other = Connection::open(folder.join(DATABASE)).unwrap();
    let reading = other.transaction().unwrap();
    reading
        .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
        .unwrap();
    store.tell_cut_off().unwrap();
    store.forget_what_was_told().unwrap();
    assert!(folder.join(TO_TELL).exists(), "it is only in the log");
    let (_dir, lost) = stopped_hard(&folder);
    without_its_log(&lost);
    let (_store, asks) = told(&lost);
    assert!(asks[0].question.starts_with(MAY_BE_MISSING), "{asks:?}");
    assert!(asks[0].question.contains("the second time"), "{asks:?}");

    drop(reading);
    // The notice is in the database that was opened. Another one that was put there in its
    // place doesn't have it.
    fs::rename(folder.join(DATABASE), folder.join("aside")).unwrap();
    fs::write(folder.join(DATABASE), "").unwrap();
    store.forget_what_was_told().unwrap();
    assert!(folder.join(TO_TELL).exists());
    fs::rename(folder.join("aside"), folder.join(DATABASE)).unwrap();
    store.forget_what_was_told().unwrap();
    assert!(!folder.join(TO_TELL).exists());
    let (_dir, lost) = stopped_hard(&folder);
    without_its_log(&lost);
    let (_store, asks) = told(&lost);
    assert!(asks[0].question.contains("the second time"), "{asks:?}");
}

/// It still says that there is something to tell.
#[test]
fn what_was_written_down_and_cant_be_read_is_told_too() {
    for (what, mode) in [
        ("", 0o600),
        ("{}", 0o600),
        ("what is this?", 0o600),
        ("{}", 0o000),
    ] {
        let (_dir, folder) = cut_off();
        fs::create_dir(folder.join("before-start")).unwrap();
        fs::write(folder.join(TO_TELL), what).unwrap();
        fs::set_permissions(folder.join(TO_TELL), Permissions::from_mode(mode)).unwrap();
        fs::remove_file(folder.join(SERVER_FILE)).unwrap();
        // With nothing else to look at, there is no new copy either.
        let has_a_log = mode != 0o000 && !what.is_empty();
        if !has_a_log {
            without_its_log(&folder);
        }
        let (_store, asks) = told(&folder);
        assert_eq!(asks.len(), 1, "{what}: {asks:?}");
        let unknown = asks[0]
            .question
            .contains("If there is a copy from before that start");
        assert_eq!(unknown, !has_a_log, "{what}: {asks:?}");
        let said = &asks[0].question;
        assert!(said.starts_with(MAY_BE_MISSING), "{what}: {said}");
        assert!(said.contains("something was wrong with its log"), "{said}");
    }
}

/// Anything else with that name is somebody's own, and says nothing.
#[test]
fn only_a_file_says_what_has_to_be_told() {
    let (dir, folder) = cut_off();
    let mine = dir.path().join("mine");
    fs::write(&mine, "{}").unwrap();
    fs::create_dir(folder.join("before-start")).unwrap();
    symlink(&mine, folder.join(TO_TELL)).unwrap();
    assert_eq!(open(&folder).unwrap().found().to_tell, []);
    fs::rename(folder.join(TO_TELL), dir.path().join("link")).unwrap();
    fs::create_dir(folder.join(TO_TELL)).unwrap();
    assert_eq!(open(&folder).unwrap().found().to_tell, []);

    // Nor is it looked for behind a link.
    let elsewhere = dir.path().join("elsewhere");
    fs::rename(folder.join("before-start"), dir.path().join("own")).unwrap();
    fs::create_dir(&elsewhere).unwrap();
    fs::write(elsewhere.join("to-tell.json"), "{}").unwrap();
    symlink(&elsewhere, folder.join("before-start")).unwrap();
    without_its_log(&folder);
    let store = open(&folder).unwrap();
    assert!(store.found().not_noted.is_some(), "{:?}", store.found());
    store.tell_cut_off().unwrap();
    store.forget_what_was_told().unwrap();
    assert_eq!(names(&elsewhere), ["to-tell.json"]);
    assert_eq!(fs::read_to_string(&mine).unwrap(), "{}");
}

/// What a notice says about how often it was.
const SINCE: &str = "time since you last closed this notice";

/// What closed a notice.
fn answer(store: &Store, ask: i64) -> String {
    let closed = "SELECT answer FROM asks WHERE id = ?1";
    store
        .with_writer(|conn| Ok(conn.query_row(closed, [ask], |row| row.get(0))?))
        .unwrap()
}

/// Neither is written if nothing was cut off. A log that somebody who read kept from being
/// emptied is no sign of that.
#[test]
fn nobody_is_told_of_an_orderly_stop() {
    let (dir, folder) = cut_off();
    fs::rename(folder.join(SERVER_FILE), dir.path().join(SERVER_FILE)).unwrap();
    let store = open(&folder).unwrap();
    store.start_worked().unwrap();
    let written = || store.with_writer(|conn| Ok(conn.total_changes())).unwrap();
    let before = written();
    store.tell_cut_off().unwrap();
    assert_eq!(written(), before);
    assert_eq!(store.open_asks().unwrap(), []);
}
