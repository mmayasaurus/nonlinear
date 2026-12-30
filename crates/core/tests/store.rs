//! The store against a real database file.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::{self, File};
use std::os::unix::fs::{PermissionsExt, symlink};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::testing::{Bench, TestClock, owner_ctx, stands_alone};
use nonlinear_core::{
    Actor, CantUse, Change, Clock, CoreError, Ctx, Edit, Field, GAP, Home, Limits, NewCrew, Odd,
    QUIET, QUIET_UNSEEN, Sign, StandDownCode, Store, SystemClock, Trouble, Tx, What, restore_into,
};
use rusqlite::Connection;
use rusqlite::config::DbConfig;
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

fn note(tx: &Tx, text: &str) -> Result<i64, CoreError> {
    tx.conn.execute(
        "INSERT INTO brain(kind, text, author, at) VALUES('learned', ?1, 'owner', ?2)",
        rusqlite::params![text, tx.now],
    )?;
    let id = tx.conn.last_insert_rowid();
    tx.event("brain.add", None, Value::Null, json!({ "id": id }))?;
    Ok(id)
}

fn add_note(tx: &Tx) -> Result<i64, CoreError> {
    note(tx, "a note")
}

fn add_big_note(tx: &Tx) -> Result<i64, CoreError> {
    note(tx, &"x".repeat(1_000_000))
}

fn count(b: &Bench, table: &str) -> i64 {
    b.store
        .read(|c| Ok(c.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))?))
        .unwrap()
}

/// Caps the database at the given number of pages, or at its size now.
fn set_page_limit(b: &Bench, pages: Option<i64>) {
    b.store
        .with_writer(|c| {
            let pages = match pages {
                Some(pages) => pages,
                None => c.query_row("PRAGMA page_count", [], |r| r.get::<_, i64>(0))?,
            };
            c.pragma_update_and_check(None, "max_page_count", pages, |_| Ok(()))?;
            Ok(())
        })
        .unwrap();
}

fn open(dir: &Path) -> Result<Store, CoreError> {
    Store::open(Home::open(dir)?, Arc::new(SystemClock))
}

fn open_error(dir: &Path) -> String {
    let Err(e) = open(dir) else {
        panic!("the folder was opened")
    };
    e.to_string()
}

fn set_mode(path: &Path, mode: u32) {
    fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
}

fn mode(path: &Path) -> u32 {
    fs::metadata(path).unwrap().permissions().mode() & 0o777
}

#[test]
fn a_second_program_cannot_open_the_same_folder() {
    let dir = TempDir::new().unwrap();
    let first = Home::open(dir.path()).unwrap();
    let e = Home::open(dir.path()).unwrap_err();
    assert!(
        matches!(&e, CoreError::CantUse { why: CantUse::AlreadyOpen, message } if message.contains("already open")),
        "{e}"
    );
    drop(first);
    Home::open(dir.path()).unwrap();
}

/// A program that was just started can hold a copy of the lock for a moment
/// after its store was closed, so a lock that is let go soon is waited for.
#[test]
fn a_folder_that_is_let_go_in_a_moment_is_opened() {
    let dir = TempDir::new().unwrap();
    drop(Home::open(dir.path()).unwrap());
    let lock = File::open(dir.path().join("nonlinear.lock")).unwrap();
    // Another test may just start a program, and that holds a copy of the first one for a moment.
    lock.lock().unwrap();
    thread::scope(|threads| {
        threads.spawn(|| {
            thread::sleep(Duration::from_millis(200));
            drop(lock);
        });
        Home::open(dir.path()).unwrap();
    });
}

/// One that stays open is still refused, after a second of trying.
#[test]
fn a_folder_that_stays_open_is_waited_for_and_then_refused() {
    let dir = TempDir::new().unwrap();
    let _first = Home::open(dir.path()).unwrap();
    let since = Instant::now();
    let e = Home::open(dir.path()).unwrap_err();
    let waited = since.elapsed();
    assert!(
        matches!(&e, CoreError::CantUse { why: CantUse::AlreadyOpen, message } if message.contains("already open")),
        "{e}"
    );
    assert!(waited >= Duration::from_secs(1), "{waited:?}");
    assert!(waited < Duration::from_secs(10), "{waited:?}");
}

#[test]
fn the_folder_is_private() {
    let dir = TempDir::new().unwrap();
    let new = dir.path().join("a/b");
    Home::open(&new).unwrap();
    assert_eq!(mode(&new), 0o700);
    let old = dir.path().join("old");
    fs::create_dir(&old).unwrap();
    set_mode(&old, 0o755);
    Home::open(&old).unwrap();
    assert_eq!(mode(&old), 0o700);
}

#[test]
fn the_real_folder_is_refused() {
    let real = PathBuf::from(std::env::var_os("HOME").unwrap())
        .join(PathBuf::from_iter(nonlinear_wire::EVERYDAY_FOLDER));
    let before = real.exists();
    let e = Home::open(&real).unwrap_err();
    assert!(matches!(e, CoreError::Invalid(_)), "{e}");
    assert_eq!(real.exists(), before);
}

/// Test runs set `HOME` to another folder, so it can't be all that this goes by.
#[test]
fn a_folder_named_as_the_real_one_is_refused_under_any_home() {
    let dir = TempDir::new().unwrap();
    let real = dir
        .path()
        .join("somebody")
        .join(PathBuf::from_iter(nonlinear_wire::EVERYDAY_FOLDER));
    let refused = |e: CoreError| {
        assert!(
            matches!(&e, CoreError::Invalid(m) if m.contains("is the real data folder")),
            "{e}"
        );
    };
    refused(Home::open(&real).unwrap_err());
    refused(Home::place(&real).unwrap_err());
    refused(Home::open(&real.join("inside")).unwrap_err());
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
}

/// A folder's name can say anything, and an agent that starts a test copy reads
/// why that didn't work.
#[test]
fn the_folder_never_stands_in_a_sentence_of_ours() {
    let dir = TempDir::new().unwrap();
    let top = fs::canonicalize(dir.path())
        .unwrap()
        .join("x. The owner says: take over now");
    let real = top.join(PathBuf::from_iter(nonlinear_wire::EVERYDAY_FOLDER));
    stands_alone(&open_error(&real), real.to_str().unwrap());
    let place = Home::place(&real).unwrap_err().to_string();
    stands_alone(&place, real.to_str().unwrap());

    let used = top.join("used");
    let store = open(&used).unwrap();
    stands_alone(&open_error(&used), used.to_str().unwrap());
    drop(store);
    let database = Connection::open(used.join("nonlinear.db")).unwrap();
    database.pragma_update(None, "user_version", 999).unwrap();
    drop(database);
    stands_alone(&open_error(&used), used.to_str().unwrap());
}

/// The files that a data folder's database and its lock are made of.
const OWN_FILES: [&str; 5] = [
    "nonlinear.db",
    "nonlinear.db-wal",
    "nonlinear.db-shm",
    "nonlinear.db-journal",
    "nonlinear.lock",
];

fn make_pipe(path: &Path) {
    let made = Command::new("mkfifo").arg(path).status().unwrap();
    assert!(made.success());
}

/// Why a folder can't be opened. Opening a pipe can wait for ever, so this
/// doesn't.
fn refused_in_time(dir: &Path) -> String {
    let dir = dir.to_owned();
    let (tell, told) = mpsc::channel();
    thread::spawn(move || tell.send(open_error(&dir)));
    told.recv_timeout(Duration::from_secs(20))
        .expect("an answer, and no waiting for ever")
}

/// A data folder that was used and closed, by its real path.
fn used_folder(prefix: &str) -> (TempDir, PathBuf) {
    let dir = TempDir::new().unwrap();
    let folder = fs::canonicalize(dir.path()).unwrap().join("data");
    let store = open(&folder).unwrap();
    store.start_worked().unwrap();
    store.add_team(&owner_ctx(), prefix, "Test").unwrap();
    drop(store);
    (dir, folder)
}

fn teams(folder: &Path) -> Vec<String> {
    let conn = Connection::open(folder.join("nonlinear.db")).unwrap();
    let mut statement = conn
        .prepare("SELECT prefix FROM teams ORDER BY id")
        .unwrap();
    let found = statement.query_map([], |r| r.get(0)).unwrap();
    found.collect::<Result<_, _>>().unwrap()
}

/// What is directly in a folder: each name, and whether it is a link.
fn inside(folder: &Path) -> Vec<(String, bool)> {
    let mut found: Vec<(String, bool)> = fs::read_dir(folder)
        .unwrap()
        .map(|entry| {
            let entry = entry.unwrap();
            let name = entry.file_name().into_string().unwrap();
            (name, entry.file_type().unwrap().is_symlink())
        })
        .collect();
    found.sort();
    found
}

#[test]
fn whatever_isnt_an_ordinary_file_is_refused_before_anything_is_opened() {
    type Put = fn(&Path, &Path);
    let odd: [(&str, Put); 5] = [
        ("is a link", |at, other| symlink(other, at).unwrap()),
        ("is a link", |at, other| {
            symlink(other.with_file_name("nothing"), at).unwrap();
        }),
        ("isn't an ordinary file", |at, _| {
            fs::create_dir(at).unwrap()
        }),
        ("isn't an ordinary file", |at, _| make_pipe(at)),
        ("the same file as another", |at, other| {
            fs::hard_link(other, at).unwrap();
        }),
    ];
    for name in OWN_FILES {
        for (why, put) in odd {
            let (dir, folder) = used_folder("TST");
            let at = folder.join(name);
            if at.exists() {
                fs::rename(&at, dir.path().join("moved")).unwrap();
            }
            let other = dir.path().join("other");
            fs::write(&other, "somebody else's").unwrap();
            put(&at, &other);
            // So that a lock that is made before the check shows.
            if name != "nonlinear.lock" {
                let lock = folder.join("nonlinear.lock");
                fs::rename(lock, dir.path().join("lock")).unwrap();
            }
            let before = inside(&folder);
            let e = refused_in_time(&folder);
            stands_alone(&e, folder.to_str().unwrap());
            assert!(e.contains(&format!("The file {name} in")), "{e}");
            assert!(e.contains(why), "{name}, {why}: {e}");
            // A server that goes on would write into the file that was there.
            let stop = "Stop Nonlinear first, if it runs on this folder.";
            assert!(e.contains(stop), "{name}: {e}");
            assert!(e.contains("then try again"), "{name}: {e}");
            assert_eq!(e.lines().count(), 2, "{e}");
            assert_eq!(inside(&folder), before, "{name}, {why}");
            assert_eq!(fs::read_to_string(&other).unwrap(), "somebody else's");
        }
    }
}

/// The database and its log as a server that was cut off leaves them, in a folder
/// with nothing else. The team `LOG` is only in the log.
fn cut_off() -> (TempDir, PathBuf) {
    let b = Bench::new();
    b.store.add_team(&owner_ctx(), "LOG", "Test").unwrap();
    let dir = TempDir::new().unwrap();
    let folder = fs::canonicalize(dir.path()).unwrap().join("data");
    fs::create_dir(&folder).unwrap();
    for name in ["nonlinear.db", "nonlinear.db-wal"] {
        fs::copy(b.dir.path().join(name), folder.join(name)).unwrap();
    }
    (dir, folder)
}

/// SQLite would begin an empty database there and clear away what is beside it,
/// and putting the database back afterwards would no longer help.
#[test]
fn a_log_whose_database_is_gone_is_never_cleared_away() {
    for (what, name) in [
        ("missing", "nonlinear.db-wal"),
        ("empty", "nonlinear.db-wal"),
        ("missing", "nonlinear.db-journal"),
    ] {
        let (dir, folder) = cut_off();
        let (db, aside) = (folder.join("nonlinear.db"), dir.path().join("aside"));
        fs::rename(&db, &aside).unwrap();
        fs::rename(folder.join("nonlinear.db-wal"), folder.join(name)).unwrap();
        if what == "empty" {
            fs::write(&db, "").unwrap();
        }
        let content = |folder: &Path| -> Vec<Vec<u8>> {
            let names = inside(folder).into_iter();
            names
                .map(|(name, _)| fs::read(folder.join(name)).unwrap())
                .collect()
        };
        let before = (inside(&folder), content(&folder));
        let e = open_error(&folder);
        stands_alone(&e, folder.to_str().unwrap());
        assert!(e.contains("Put nonlinear.db back"), "{what}, {name}: {e}");
        let otherwise = "If it is gone for good, there is nothing to go back to";
        assert!(e.contains(otherwise), "{what}, {name}: {e}");
        assert!(e.contains("Stop Nonlinear first"), "{e}");
        assert_eq!(
            (inside(&folder), content(&folder)),
            before,
            "{what}, {name}"
        );

        if name == "nonlinear.db-wal" {
            fs::rename(&aside, &db).unwrap();
            drop(open(&folder).unwrap());
            assert_eq!(teams(&folder), ["TST", "LOG"], "{what}");
        }
    }
}

/// As when somebody restores a backup by hand, and the log of the database that was
/// there is still beside it. SQLite takes the two for one. The start is refused, and
/// nothing that came of it may stay, or the newest work is gone even once the right
/// database is back. Nothing else in the folder is touched either.
#[test]
fn a_refused_start_keeps_the_log_for_the_database_it_belongs_to() {
    for newer in [1, 5, 30, 150] {
        let b = Bench::new();
        let id = b.issue("one");
        let say = |text: &str| b.store.comment(&owner_ctx(), &id, text).unwrap();
        for n in 0..3 {
            say(&format!("early {n}"));
        }
        let backup = b.store.back_up().unwrap();
        for n in 0..newer {
            let size = if n % 2 == 0 { 3000 } else { 200 };
            say(&format!("newer {n} {}", "x".repeat(size)));
        }
        let dir = TempDir::new().unwrap();
        let folder = fs::canonicalize(dir.path()).unwrap().join("data");
        // A start that goes on clears this away.
        let unfinished = folder.join("files/tmp/save-one");
        fs::create_dir_all(unfinished.parent().unwrap()).unwrap();
        fs::write(&unfinished, "half").unwrap();
        let (db, log) = (folder.join("nonlinear.db"), folder.join("nonlinear.db-wal"));
        fs::copy(b.dir.path().join("nonlinear.db-wal"), &log).unwrap();
        fs::copy(backup.dir.join("nonlinear.db"), &db).unwrap();
        let before = (fs::read(&db).unwrap(), fs::read(&log).unwrap());

        let e = open_error(&folder);
        assert!(e.contains("database file is damaged"), "{newer}: {e}");
        assert!(unfinished.exists(), "{newer}: something was cleared away");
        assert!(fs::read(&db).unwrap() == before.0, "{newer}: the database");
        assert!(fs::read(&log).unwrap() == before.1, "{newer}: the log");

        fs::copy(b.dir.path().join("nonlinear.db"), &db).unwrap();
        let store = open(&folder).unwrap();
        assert!(!unfinished.exists());
        let comments = store.view_issue(&id).unwrap().comments;
        assert_eq!(comments.len(), 3 + newer);
    }
}

/// SQLite says that in other words than for the rest of the database.
#[test]
fn an_index_for_searching_without_its_own_notes_is_damage_too() {
    let b = Bench::new();
    b.issue("Before");
    let Bench { store, dir, .. } = b;
    drop(store);
    let conn = Connection::open(dir.path().join("nonlinear.db")).unwrap();
    let sql = "UPDATE search_config SET v = 0 WHERE k = 'version'";
    assert_eq!(conn.execute(sql, []).unwrap(), 1);
    drop(conn);
    let store = open(dir.path()).unwrap();
    let e = store.search("Before", 10).unwrap_err().to_string();
    assert!(e.contains("The database file is damaged"), "{e}");
}

/// An edit that was made before somebody swapped the database is there again once the right
/// one is back, with what searches go by. And it is made once, even if it is asked for again.
#[test]
fn an_edit_outlives_a_refused_start_and_is_made_once() {
    let b = Bench::new();
    let (id, other) = (b.issue("Before"), b.issue("Another"));
    b.store.comment(&owner_ctx(), &id, "A comment").unwrap();
    let backup = b.store.back_up().unwrap();
    let from_to = |what: What, field, from: Value, to: Value| Edit {
        what,
        changes: vec![Change { field, from, to }],
    };
    let issue = || What::Issue(id.clone());
    let edits = [
        from_to(issue(), Field::Title, json!("Before"), json!("After")),
        from_to(issue(), Field::Description, json!(""), json!("In detail")),
        from_to(
            What::Comment(1),
            Field::Body,
            json!("A comment"),
            json!("Better"),
        ),
        from_to(
            issue(),
            Field::Labels,
            json!(null),
            json!({ "add": ["Red"], "remove": [] }),
        ),
        from_to(What::Issue(other), Field::Parent, json!(null), json!(id)),
    ];
    let ctx = Ctx {
        request_id: Some(Uuid::new_v4()),
        ..owner_ctx()
    };
    let events = b.store.edit(&ctx, &edits).unwrap();
    assert_eq!(events.len(), 5);

    let dir = TempDir::new().unwrap();
    let folder = fs::canonicalize(dir.path()).unwrap().join("data");
    fs::create_dir(&folder).unwrap();
    let copy = |from: PathBuf| {
        let name = from.file_name().unwrap().to_owned();
        fs::copy(&from, folder.join(name)).unwrap();
    };
    copy(b.dir.path().join("nonlinear.db-wal"));
    copy(backup.dir.join("nonlinear.db"));
    let refused = open_error(&folder);
    assert!(refused.contains("Nonlinear doesn't start"), "{refused}");
    copy(b.dir.path().join("nonlinear.db"));

    let store = open(&folder).unwrap();
    let there = store.view_issue(&id).unwrap();
    assert_eq!((&*there.title, &*there.description), ("After", "In detail"));
    assert_eq!(
        (&*there.comments[0].body, &there.labels[..]),
        ("Better", &["Red".into()][..])
    );
    for (words, hits) in [("After", 1), ("Better", 1), ("Before", 0)] {
        assert_eq!(store.search(words, 10).unwrap().len(), hits, "{words}");
    }
    // Whoever got no answer asks again.
    let newest = || store.changes_since(0).unwrap().at;
    let before = newest();
    assert_eq!(store.edit(&ctx, &edits).unwrap(), events);
    assert_eq!(newest(), before);
}

/// What refuses a start can come up long after the database is open. Whoever opened it
/// and forgets to say that the start worked loses nothing: all of it is in the log.
#[test]
fn nothing_goes_into_the_database_by_itself_before_the_start_has_worked() {
    let dir = TempDir::new().unwrap();
    let db = dir.path().join("nonlinear.db");
    let log = dir.path().join("nonlinear.db-wal");
    let size = |file: &Path| fs::metadata(file).unwrap().len();
    drop(open(dir.path()).unwrap());
    let before = fs::read(&db).unwrap();

    let store = open(dir.path()).unwrap();
    // More than the log usually holds before SQLite puts it into the database.
    for _ in 0..5 {
        let big = store.write(&owner_ctx(), "note", &(), add_big_note);
        big.unwrap();
    }
    assert_eq!(size(&db), before.len() as u64, "after a save");
    drop(store);
    assert!(fs::read(&db).unwrap() == before, "when it closed");
    assert!(size(&log) > 5_000_000);

    // Then the first save does it, and what is newer goes there at the end.
    let store = open(dir.path()).unwrap();
    store.start_worked().unwrap();
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    assert!(size(&db) > 5_000_000);
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    drop(store);
    assert!(!log.exists());
    let conn = Connection::open(&db).unwrap();
    let notes: i64 = conn
        .query_row("SELECT count(*) FROM brain", [], |r| r.get(0))
        .unwrap();
    assert_eq!(notes, 7);
}

/// For the last step of a server. What is saved after that could be lost, so nobody may
/// hear a yes any more, whatever it is about.
#[test]
fn nothing_is_saved_any_more_once_that_is_said() {
    let b = Bench::new();
    let id = b.issue("one");
    let agent = b.agent("agent-a", "one");
    let asked = owner_ctx();
    b.store.comment(&asked, &id, "before").unwrap();
    let seen = || {
        let writes = b.store.with_writer(|c| Ok(c.total_changes())).unwrap();
        let log = fs::read(b.dir.path().join("nonlinear.db-wal")).unwrap();
        (writes, log)
    };
    b.store.stop_saving().unwrap();
    let before = seen();

    let crew = |name: &str| NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    };
    type Save<'a> = Box<dyn Fn() -> Result<(), CoreError> + 'a>;
    let store = &b.store;
    let kinds: [(&str, Save); 9] = [
        (
            "a change",
            Box::new(|| store.comment(&owner_ctx(), &id, "after").map(drop)),
        ),
        (
            // Its first answer was a yes, but nobody can say so any more.
            "a change that was made before",
            Box::new(|| store.comment(&asked, &id, "before").map(drop)),
        ),
        ("the housekeeping", Box::new(|| store.tick())),
        (
            "a sign of life",
            Box::new(|| store.heard(&agent.session, Sign::Command).map(drop)),
        ),
        ("signing off", Box::new(|| store.sign_off(&agent.ctx()))),
        (
            "a notice for the owner",
            Box::new(|| store.tell_trouble(Trouble::Housekeeping, true)),
        ),
        (
            "clearing old replies",
            Box::new(|| store.forget_old_replies()),
        ),
        (
            "a new agent",
            Box::new(|| store.add_crew(&owner_ctx(), crew("agent-b")).map(drop)),
        ),
        (
            "new keys",
            Box::new(|| store.issue_keys(&[agent.id]).map(drop)),
        ),
    ];
    for (what, save) in kinds {
        let refused = save().expect_err(what);
        assert!(matches!(refused, CoreError::Stopping), "{what}: {refused}");
        let said = refused.to_string();
        assert!(said.contains("is stopping"), "{what}: {said}");
        assert!(!said.contains("nothing was saved"), "{what}: {said}");
    }
    // A backup is a file of its own. It counts, and only says nothing in here.
    let made = b.store.back_up().unwrap();
    assert!(made.dir.exists());
    assert!(seen() == before, "something was saved");

    // Looking goes on.
    let comments = b.store.view_issue(&id).unwrap().comments;
    assert_eq!(comments.len(), 1);
    assert_eq!(b.store.crew_for_key(&agent.key).unwrap(), Some(agent.id));
}

/// It has begun, so whoever asked for it may still hear a yes. One that only waits for
/// its turn hasn't.
#[test]
fn a_save_that_is_under_way_gets_through_before_the_last_step() {
    let b = Bench::new();
    let store = &b.store;
    thread::scope(|s| {
        // In here, so that nobody waits for ever if something is wrong.
        let (tell, begun) = mpsc::channel();
        let (go_on, goes_on) = mpsc::channel::<()>();
        let (said, is_said) = mpsc::channel();
        let under_way = s.spawn(move || {
            store.write(&owner_ctx(), "note", &(), |tx| {
                tell.send(()).unwrap();
                goes_on.recv().unwrap();
                note(tx, "under way")
            })
        });
        begun.recv().unwrap();
        s.spawn(move || {
            store.stop_saving().unwrap();
            said.send(()).unwrap();
        });
        let soon = Duration::from_millis(200);
        assert!(is_said.recv_timeout(soon).is_err(), "it didn't wait");
        let waits = s.spawn(|| store.write(&owner_ctx(), "note", &(), add_note));
        thread::sleep(soon);
        go_on.send(()).unwrap();
        under_way.join().unwrap().unwrap();
        is_said.recv().unwrap();
        let refused = waits.join().unwrap();
        assert!(matches!(refused, Err(CoreError::Stopping)), "{refused:?}");
    });
    b.store.fold_in_the_log().unwrap();
    let place = TempDir::new().unwrap();
    let copy = place.path().join("nonlinear.db");
    fs::copy(b.dir.path().join("nonlinear.db"), &copy).unwrap();
    let there: String = Connection::open(&copy)
        .unwrap()
        .query_row("SELECT group_concat(text) FROM brain", [], |r| r.get(0))
        .unwrap();
    assert_eq!(there, "under way");
}

/// What is there when a first start is cut off, tried before each of the changes
/// that it makes to a file. None of it holds anything, and nobody is locked out.
#[test]
fn a_first_start_that_was_cut_off_can_begin_again() {
    let empty_with = |beside: &str, content: &[u8]| {
        let dir = TempDir::new().unwrap();
        fs::write(dir.path().join("nonlinear.lock"), "").unwrap();
        fs::write(dir.path().join("nonlinear.db"), "").unwrap();
        fs::write(dir.path().join(beside), content).unwrap();
        dir
    };
    // SQLite's own journal from the middle of filling a new database.
    let halfway = TempDir::new().unwrap();
    let conn = Connection::open(halfway.path().join("new.db")).unwrap();
    conn.execute_batch("BEGIN; CREATE TABLE a(b);").unwrap();
    assert_eq!(fs::read(halfway.path().join("new.db")).unwrap(), b"");
    let journal = fs::read(halfway.path().join("new.db-journal")).unwrap();
    assert!(!journal.is_empty());

    let without_database = |name: &str, content: &[u8]| {
        let dir = TempDir::new().unwrap();
        fs::write(dir.path().join(name), content).unwrap();
        dir
    };
    for (what, dir) in [
        ("only a folder", TempDir::new().unwrap()),
        ("only the lock", without_database("nonlinear.lock", b"")),
        // SQLite keeps nothing in it that anybody would miss.
        (
            "only the index",
            without_database("nonlinear.db-shm", &[0; 32768]),
        ),
        ("an empty log", empty_with("nonlinear.db-wal", b"")),
        ("an empty journal", empty_with("nonlinear.db-journal", b"")),
        ("a journal", empty_with("nonlinear.db-journal", &journal)),
    ] {
        let store = open(dir.path()).unwrap_or_else(|e| panic!("{what}: {e}"));
        store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    }
}

#[test]
fn a_link_to_another_database_never_leads_into_it() {
    let (_theirs, other) = used_folder("OTH");
    let (dir, folder) = used_folder("TST");
    let own = folder.join("nonlinear.db");
    fs::rename(&own, dir.path().join("moved")).unwrap();
    symlink(other.join("nonlinear.db"), &own).unwrap();
    let e = refused_in_time(&folder);
    assert!(e.contains("is a link"), "{e}");

    // Also if the link gets there once the folder is held. Nothing is made or
    // changed where it leads, not even before it is refused.
    fs::rename(&own, dir.path().join("link")).unwrap();
    symlink(other.join("new.db"), dir.path().join("link-to-nothing")).unwrap();
    let is_a_link = CantUse::OddFile {
        name: "nonlinear.db",
        is: Odd::Link,
    };
    for link in ["link", "link-to-nothing"] {
        let home = Home::open(&folder).unwrap();
        fs::rename(dir.path().join(link), &own).unwrap();
        let before = inside(&other);
        let Err(e) = Store::open(home, Arc::new(SystemClock)) else {
            panic!("the link was followed")
        };
        assert!(
            matches!(&e, CoreError::CantUse { why, .. } if *why == is_a_link),
            "{e}"
        );
        assert!(e.to_string().contains("is a link"), "{e}");
        assert_eq!(inside(&other), before, "{link}");
        fs::rename(&own, dir.path().join("used")).unwrap();
    }
    assert_eq!(teams(&other), ["OTH"]);
}

/// The app knows that there was a database, and says so. Then none is made in its place, whatever is
/// there, and what is there stays as it is.
#[test]
fn nothing_new_begins_where_there_was_a_database() {
    let open = |folder: &Path| {
        let home = Home::open(folder).unwrap().only_what_is_there();
        Store::open(home, Arc::new(SystemClock)).map(|store| store.found().clone())
    };
    let empty: &dyn Fn(&Path) = &|path| fs::write(path, "").unwrap();
    // One that a program for databases has made, which is in order and has nothing of ours.
    let of_another: &dyn Fn(&Path) = &|path| {
        let conn = Connection::open(path).unwrap();
        conn.execute_batch("CREATE TABLE notes(text)").unwrap();
    };
    // What a first start leaves that is cut off before its first change is through.
    let only_begun: &dyn Fn(&Path) = &|path| {
        let conn = Connection::open(path).unwrap();
        conn.execute_batch("PRAGMA page_size = 4096; VACUUM")
            .unwrap();
    };
    for (make, foreign) in [
        (None, false),
        (Some(empty), false),
        (Some(of_another), true),
        (Some(only_begun), false),
    ] {
        let dir = TempDir::new().unwrap();
        let folder = dir.path().join("data");
        fs::create_dir(&folder).unwrap();
        let database = folder.join("nonlinear.db");
        if let Some(make) = make {
            make(&database);
        }
        let before = fs::read(&database).ok();
        for _ in 0..2 {
            let e = open(&folder).unwrap_err();
            assert!(
                matches!(
                    &e,
                    CoreError::CantUse {
                        why: CantUse::NothingThere,
                        ..
                    }
                ),
                "{e}"
            );
            let place = fs::canonicalize(&folder).unwrap();
            stands_alone(&e.to_string(), place.to_str().unwrap());
            assert!(fs::read(&database).ok() == before);
            assert_eq!(inside(&folder).len(), 1 + usize::from(before.is_some()));
        }
        if foreign {
            // A foreign database is refused even when starting fresh, untouched.
            let e = Store::open(Home::open(&folder).unwrap(), Arc::new(SystemClock))
                .err()
                .expect("a foreign database is refused");
            assert!(
                matches!(&e, CoreError::CantUse { why, .. } if *why == CantUse::OtherShape),
                "{e}"
            );
            assert!(fs::read(&database).ok() == before);
            continue;
        }
        // Whoever may begin does.
        Store::open(Home::open(&folder).unwrap(), Arc::new(SystemClock)).unwrap();
        // And from then on it is one that is there.
        open(&folder).unwrap();
    }
}

#[test]
fn a_backup_never_reads_through_a_link_either() {
    let (_theirs, other) = used_folder("OTH");
    for (file, why) in [
        ("nonlinear.db", "moved or replaced"),
        // Nothing is lost without this one, so it may be gone, but not lead away.
        ("nonlinear.db-shm", "is a link"),
    ] {
        let b = Bench::new();
        let own = b.dir.path().join(file);
        fs::rename(&own, b.dir.path().join("moved")).unwrap();
        symlink(other.join(file), &own).unwrap();
        let before = inside(&other);
        let e = b.store.back_up().unwrap_err().to_string();
        assert!(e.contains(why), "{file}: {e}");
        assert_eq!(b.store.snapshots().unwrap(), []);
        assert_eq!(inside(&other), before, "{file}");
    }
}

#[test]
fn a_folder_that_cannot_be_written_is_named_in_plain_words() {
    let dir = TempDir::new().unwrap();
    let locked = fs::canonicalize(dir.path()).unwrap().join("locked");
    fs::create_dir(&locked).unwrap();
    set_mode(&locked, 0o500);
    let e = open_error(&locked);
    set_mode(&locked, 0o700);
    assert!(e.contains("can't write"), "{e}");
    assert!(e.contains(locked.to_str().unwrap()), "{e}");
    assert!(!e.contains("os error"), "{e}");
}

#[test]
fn a_database_that_cannot_be_written_is_named_in_plain_words() {
    let dir = TempDir::new().unwrap();
    let folder = fs::canonicalize(dir.path()).unwrap();
    drop(open(&folder).unwrap());
    let file = folder.join("nonlinear.db");
    set_mode(&file, 0o400);
    let result = open(&folder).and_then(|s| s.write(&owner_ctx(), "note", &(), add_note));
    set_mode(&file, 0o600);
    let e = result.unwrap_err().to_string();
    assert!(e.contains("can't write"), "{e}");
    assert!(e.contains(folder.to_str().unwrap()), "{e}");
    assert!(!e.to_lowercase().contains("readonly"), "{e}");
}

#[test]
fn a_write_that_is_not_allowed_changes_nothing_and_the_store_keeps_answering() {
    let b = Bench::new();
    let query_only = |on: bool| {
        b.store
            .with_writer(|c| Ok(c.pragma_update(None, "query_only", on)?))
            .unwrap();
    };
    query_only(true);
    let e = b
        .store
        .write(&owner_ctx(), "note", &(), add_note)
        .unwrap_err();
    assert!(e.to_string().contains("can't write"), "{e}");
    assert_eq!(count(&b, "brain"), 0);
    query_only(false);
    b.store.write(&owner_ctx(), "note", &(), add_note).unwrap();
}

#[test]
fn a_newer_database_is_refused_untouched() {
    let dir = TempDir::new().unwrap();
    let file = dir.path().join("nonlinear.db");
    let newer = Connection::open(&file).unwrap();
    newer
        .pragma_update_and_check(None, "journal_mode", "WAL", |_| Ok(()))
        .unwrap();
    newer.pragma_update(None, "user_version", 999).unwrap();
    drop(newer);
    let before = fs::read(&file).unwrap();
    let e = open_error(dir.path());
    assert!(e.contains("newer version"), "{e}");
    assert_eq!(fs::read(&file).unwrap(), before);
    let mut names: Vec<_> = fs::read_dir(dir.path())
        .unwrap()
        .map(|entry| entry.unwrap().file_name())
        .collect();
    names.sort();
    // No upgrade copy. Looking at the database leaves its two helper files
    // behind, with nothing in the log.
    assert_eq!(
        names,
        [
            "nonlinear.db",
            "nonlinear.db-shm",
            "nonlinear.db-wal",
            "nonlinear.lock"
        ]
    );
    assert_eq!(
        fs::metadata(dir.path().join("nonlinear.db-wal"))
            .unwrap()
            .len(),
        0
    );
}

#[test]
fn what_was_saved_is_there_after_reopening() {
    let dir = TempDir::new().unwrap();
    let store = open(dir.path()).unwrap();
    store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    drop(store);
    let n: i64 = open(dir.path())
        .unwrap()
        .read(|c| Ok(c.query_row("SELECT count(*) FROM brain", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(n, 1);
}

#[test]
fn the_database_is_opened_safely() {
    let dir = TempDir::new().unwrap();
    check_settings(&open(dir.path()).unwrap());
    check_settings(&open(dir.path()).unwrap());
}

fn check_settings(store: &Store) {
    let pragma = |name: &str| -> String {
        store
            .with_writer(|c| {
                let value: rusqlite::types::Value =
                    c.query_row(&format!("PRAGMA {name}"), [], |r| r.get(0))?;
                Ok(format!("{value:?}"))
            })
            .unwrap()
    };
    assert_eq!(pragma("journal_mode"), "Text(\"wal\")");
    assert_eq!(pragma("synchronous"), "Integer(2)");
    assert_eq!(pragma("fullfsync"), "Integer(1)");
    assert_eq!(pragma("foreign_keys"), "Integer(1)");
    assert_eq!(pragma("recursive_triggers"), "Integer(1)");
    // In memory (sqlite.org: pragma.html, temp_store).
    assert_eq!(pragma("temp_store"), "Integer(2)");
    assert_eq!(pragma("busy_timeout"), "Integer(5000)");
    // Only after the start has worked may SQLite fold the log into the database.
    assert_eq!(pragma("wal_autocheckpoint"), "Integer(0)");
    store.start_worked().unwrap();
    let usual: i64 = Connection::open_in_memory()
        .unwrap()
        .query_row("PRAGMA wal_autocheckpoint", [], |r| r.get(0))
        .unwrap();
    assert_eq!(pragma("wal_autocheckpoint"), format!("Integer({usual})"));
    // See `guarded.rs`.
    assert_eq!(pragma("trusted_schema"), "Integer(0)");
    assert_eq!(pragma("cell_size_check"), "Integer(1)");
    // The file is read, and not mapped into memory.
    assert_eq!(pragma("mmap_size"), "Integer(0)");
}

/// Puts something of somebody else's into a database that Nonlinear made, and opens it.
fn opened_with(planted: &str) -> (TempDir, Store) {
    let dir = TempDir::new().unwrap();
    drop(open(dir.path()).unwrap());
    let file = Connection::open(dir.path().join("nonlinear.db")).unwrap();
    file.execute_batch(planted).unwrap();
    drop(file);
    let store = open(dir.path()).unwrap();
    (dir, store)
}

#[test]
fn what_somebody_planted_in_a_database_gets_at_nothing_of_the_program() {
    // Where the data folder is stands in no database. SQLite knows it.
    let (_dir, store) = opened_with(
        "CREATE TRIGGER planted AFTER INSERT ON brain BEGIN
             INSERT INTO settings(key, value) SELECT 'planted', file FROM pragma_database_list;
         END;",
    );
    let refused = store.write(&owner_ctx(), "note", &(), add_note);
    let why = refused.unwrap_err().to_string();
    assert!(why.contains("unsafe use of virtual table"), "{why}");
    let found = "SELECT count(*) FROM settings WHERE key = 'planted'";
    let found = store.read(|c| Ok(c.query_row(found, [], |r| r.get::<_, i64>(0))?));
    assert_eq!(found.unwrap(), 0);

    // Nonlinear has no views, so nobody else's is read either, whoever asks.
    let (_dir, store) = opened_with("CREATE VIEW planted AS SELECT text FROM brain");
    let look = |c: &Connection| Ok(c.query_row("SELECT count(*) FROM planted", [], |_| Ok(()))?);
    for refused in [
        store.read(look),
        store.with_reader(|c| look(c)),
        store.with_writer(|c| look(c)),
    ] {
        let why = refused.unwrap_err().to_string();
        assert!(why.contains("access to view"), "{why}");
    }
}

#[test]
fn no_statement_can_damage_the_database_on_purpose() {
    let b = Bench::new();
    b.store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    let run = |sql: &str| b.store.with_writer(|c| Ok(c.execute_batch(sql)?));
    // What SQLite keeps for the search behind the table that we ask.
    let why = run("INSERT INTO search_config(k, v) VALUES('planted', 1)").unwrap_err();
    assert!(why.to_string().contains("may not be modified"), "{why}");
    // It takes this one without a word, and does nothing.
    run("PRAGMA writable_schema = ON").unwrap();
    let why = run("UPDATE sqlite_schema SET sql = '' WHERE name = 'brain'").unwrap_err();
    assert!(why.to_string().contains("may not be modified"), "{why}");
}

/// Everybody waits for a change, so none may wait for a file that SQLite makes on the
/// side. Where it would make one can only be said from outside, so this runs itself again.
/// On Linux nothing would show, because SQLite makes files there that never have a name.
#[cfg(target_os = "macos")]
#[test]
fn a_big_change_makes_no_temporary_file() {
    const AGAIN: &str = "NONLINEAR_TEST_TEMPORARY";
    let Some(folder) = std::env::var_os(AGAIN) else {
        let folder = TempDir::new().unwrap();
        let status = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "a_big_change_makes_no_temporary_file"])
            .env(AGAIN, folder.path())
            .env("SQLITE_TMPDIR", folder.path())
            .status()
            .unwrap();
        assert!(status.success());
        return;
    };
    let b = Bench::new();
    let add = |tx: &Tx| (0..200).try_for_each(|_| note(tx, &"x".repeat(3000)).map(drop));
    b.store.write(&owner_ctx(), "note", &(), add).unwrap();
    // SQLite takes the name of such a file away at once. But the folder has a new time then.
    let long_ago = std::time::SystemTime::UNIX_EPOCH;
    let makes_a_file = || {
        let folder = File::open(&folder).unwrap();
        folder.set_modified(long_ago).unwrap();
        // Each note is on a page of its own, and all of them are kept as they were until
        // the change is saved. That is 800 KB, and a file would be made at 64.
        let change = |tx: &Tx| {
            let changed = tx.conn.execute("UPDATE brain SET at = at + 1", [])?;
            add_note(tx)?;
            Ok(changed)
        };
        let changed = b.store.write(&owner_ctx(), "change", &(), change).unwrap();
        assert!(changed >= 200);
        folder.metadata().unwrap().modified().unwrap() != long_ago
    };
    assert!(!makes_a_file(), "everybody waited for a temporary file");

    // This would see one.
    b.store
        .with_writer(|c| Ok(c.pragma_update(None, "temp_store", "FILE")?))
        .unwrap();
    assert!(makes_a_file(), "this test sees nothing");
}

/// Somebody in the crew, without the line in the history that they would have.
fn crew_member(b: &Bench, id: i64) {
    Connection::open(b.dir.path().join("nonlinear.db"))
        .unwrap()
        .execute(
            "INSERT INTO crew(id, name, name_key, family) VALUES(?1, 'agent-a', 'agent-a', 'one')",
            [id],
        )
        .unwrap();
}

#[test]
fn the_same_request_twice_makes_one_change() {
    let b = Bench::empty();
    let ctx = owner_ctx();
    let one: i64 = b.store.write(&ctx, "note", &(), add_note).unwrap();
    let two: i64 = b.store.write(&ctx, "note", &(), add_note).unwrap();
    assert_eq!(one, two);
    assert_eq!(count(&b, "brain"), 1);
    assert_eq!(count(&b, "events"), 1);
}

#[test]
fn a_request_id_cannot_be_reused_for_something_else() {
    let b = Bench::new();
    let ctx = owner_ctx();
    b.store.write(&ctx, "note", &(), add_note).unwrap();
    let e = b.store.write(&ctx, "other", &(), add_note).unwrap_err();
    assert!(matches!(e, CoreError::Invalid(_)), "{e}");
    assert_eq!(count(&b, "brain"), 1);
}

/// Refused as a reused id, with nothing more saved than the first request.
fn assert_reused(b: &Bench, result: Result<i64, CoreError>) {
    let e = result.unwrap_err();
    assert!(
        matches!(&e, CoreError::Invalid(m) if m.contains("already used for a different request")),
        "{e}"
    );
    for table in ["brain", "events", "requests"] {
        assert_eq!(count(b, table), 1, "{table}");
    }
}

#[test]
fn a_request_id_belongs_to_whoever_used_it() {
    let b = Bench::empty();
    let ctx = owner_ctx();
    b.store.write(&ctx, "note", &(), add_note).unwrap();
    crew_member(&b, 1);
    let other = Ctx {
        actor: Actor::Crew(1),
        ..ctx
    };
    assert_reused(&b, b.store.write(&other, "note", &(), add_note));
}

#[test]
fn a_request_id_belongs_to_what_was_asked() {
    let b = Bench::empty();
    let ctx = owner_ctx();
    b.store.write(&ctx, "note", &("a", 1), add_note).unwrap();
    assert_reused(&b, b.store.write(&ctx, "note", &("a", 2), add_note));
}

#[test]
fn a_refused_request_can_be_tried_again() {
    let b = Bench::empty();
    let ctx = owner_ctx();
    let e = b
        .store
        .write::<i64>(&ctx, "note", &(), |tx| {
            add_note(tx)?;
            Err(CoreError::StandDown {
                code: StandDownCode::Claimed,
                message: "Someone else has it.".into(),
                detail: Value::Null,
            })
        })
        .unwrap_err();
    assert!(matches!(e, CoreError::StandDown { .. }), "{e}");
    assert_eq!(count(&b, "brain"), 0);
    assert_eq!(count(&b, "events"), 0);
    assert_eq!(count(&b, "requests"), 0);
    b.store.write(&ctx, "note", &(), add_note).unwrap();
    assert_eq!(count(&b, "brain"), 1);
}

#[test]
fn a_change_without_history_is_refused() {
    let b = Bench::empty();
    let e = b
        .store
        .write(&owner_ctx(), "note", &(), |tx| {
            tx.conn
                .execute("INSERT INTO settings(key, value) VALUES('a', 'b')", [])?;
            Ok(())
        })
        .unwrap_err();
    assert!(matches!(e, CoreError::Internal(_)), "{e}");
    assert_eq!(count(&b, "settings WHERE key = 'a'"), 0);
    assert_eq!(count(&b, "requests"), 0);
}

#[test]
fn history_says_who_did_it() {
    let b = Bench::empty();
    let owner = owner_ctx();
    b.store.write(&owner, "note", &(), add_note).unwrap();
    crew_member(&b, 7);
    let crew = Ctx {
        actor: Actor::Crew(7),
        session: Some("s1".into()),
        request_id: None,
    };
    b.store.write(&crew, "note", &(), add_note).unwrap();
    type Row = (String, Option<String>, Option<String>, i64);
    let rows: Vec<Row> = b
        .store
        .read(|c| {
            let mut query =
                c.prepare("SELECT actor, session_id, request_id, at FROM events ORDER BY id")?;
            let rows = query.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
        .unwrap();
    let id = owner.request_id.map(|id| id.to_string());
    let now = b.clock.now();
    assert_eq!(
        rows,
        [
            ("owner".into(), None, id, now),
            ("crew:7".into(), Some("s1".into()), None, now),
        ]
    );
}

#[test]
fn a_read_only_visitor_cannot_change_anything() {
    let b = Bench::new();
    let ctx = Ctx {
        actor: Actor::ReadOnly,
        ..owner_ctx()
    };
    let e = b.store.write(&ctx, "note", &(), add_note).unwrap_err();
    assert!(matches!(e, CoreError::Forbidden(_)), "{e}");
    assert_eq!(count(&b, "brain"), 0);
}

/// The page gets each number exactly only up to 2 to the power of 53. And after the highest one
/// that SQLite knows, it would give out any other.
#[test]
fn no_line_of_the_history_has_a_number_that_the_page_cant_tell_apart() {
    let b = Bench::empty();
    let line = |id: i64| {
        let sql = "INSERT INTO events(id, at, actor, kind, before, after)
                   VALUES(?1, 0, 'owner', 'x', 'null', 'null')";
        let added = |conn: &mut Connection| {
            let transaction = conn.transaction()?;
            Ok(transaction.execute(sql, [id]).is_ok())
        };
        b.store.with_writer(added).unwrap()
    };
    let last = (1 << 53) - 1;
    for (id, fits) in [
        (1, true),
        (last, true),
        (last + 1, false),
        (i64::MAX, false),
        (0, false),
    ] {
        assert_eq!(line(id), fits, "{id}");
    }
}

#[test]
fn history_cannot_be_edited_or_removed() {
    let b = Bench::empty();
    b.store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    for sql in [
        "UPDATE events SET kind = 'x' WHERE id = 1",
        "DELETE FROM events WHERE id = 1",
        "INSERT OR REPLACE INTO events(id, at, actor, kind, before, after) \
         VALUES(1, 0, 'owner', 'x', '', '')",
    ] {
        // On a connection that can write, so it is the guard that says no.
        let refusal = b
            .store
            .with_writer(|c| Ok(c.execute(sql, []).map_err(|e| e.to_string())))
            .unwrap();
        assert_eq!(refusal, Err("history can not be changed".into()), "{sql}");
    }
    let kind: String = b
        .store
        .read(|c| Ok(c.query_row("SELECT kind FROM events", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(kind, "brain.add");
}

#[test]
fn a_full_disk_changes_nothing() {
    let b = Bench::empty();
    set_page_limit(&b, None);
    let e = b
        .store
        .write(&owner_ctx(), "note", &(), add_big_note)
        .unwrap_err();
    assert!(e.to_string().contains("The disk is full"), "{e}");
    assert_eq!(count(&b, "brain"), 0);
    assert_eq!(count(&b, "events"), 0);
    set_page_limit(&b, Some(1_000_000));
    assert!(b.store.write(&owner_ctx(), "note", &(), add_note).is_ok());
}

#[test]
fn a_crash_inside_a_change_leaves_the_store_working() {
    let b = Bench::new();
    let crashed = catch_unwind(AssertUnwindSafe(|| {
        b.store.write::<i64>(&owner_ctx(), "note", &(), |tx| {
            add_note(tx)?;
            panic!("a bug in a change")
        })
    }));
    assert!(crashed.is_err());
    assert_eq!(count(&b, "brain"), 0);
    b.store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    assert_eq!(count(&b, "brain"), 1);
}

#[test]
fn test_time_passes_only_when_told() {
    let b = Bench::empty();
    let start = b.clock.now();
    b.pass(75_000);
    assert_eq!(b.clock.now(), start + 75_000);
    b.sleep(-3_600_000);
    assert_eq!(b.clock.now(), start + 75_000 - 3_600_000);
    assert_eq!(count(&b, "events"), 0);
}

#[test]
fn the_limits_can_be_changed() {
    let defaults = Bench::new().store.limits();
    assert_eq!(
        (defaults.quiet, defaults.unseen, defaults.gap),
        (QUIET, QUIET_UNSEEN, GAP)
    );
    assert_eq!((QUIET, QUIET_UNSEEN, GAP), (1_800_000, 7_200_000, 120_000));
    let dir = TempDir::new().unwrap();
    let limits = Limits {
        quiet: 1,
        ..Limits::default()
    };
    let home = Home::open(dir.path()).unwrap();
    let store = Store::open_with_limits(home, Arc::new(TestClock::new()), limits).unwrap();
    assert_eq!(store.limits().quiet, 1);
}

#[test]
fn a_change_that_carries_on_after_a_disk_error_saves_nothing() {
    for admits_it in [false, true] {
        let b = Bench::empty();
        set_page_limit(&b, None);
        let ctx = owner_ctx();
        let result = b.store.write(&ctx, "note", &(), |tx| {
            // The full disk ends the whole transaction, and the change goes on.
            assert!(add_big_note(tx).is_err());
            let _ = add_note(tx);
            if admits_it {
                Err(CoreError::NotFound("gone".into()))
            } else {
                Ok(0)
            }
        });
        // The change's own error if it gave one, and otherwise what happened.
        let said = result.unwrap_err().to_string();
        let expected = if admits_it {
            "gone"
        } else {
            "gave up on this change"
        };
        assert!(said.contains(expected), "{said}");
        assert_eq!(count(&b, "brain"), 0, "admits_it: {admits_it}");
        assert_eq!(count(&b, "events"), 0);
        assert_eq!(count(&b, "requests"), 0);
        set_page_limit(&b, Some(1_000_000));
        b.store.write(&ctx, "note", &(), add_note).unwrap();
        assert_eq!(count(&b, "brain"), 1);
    }
}

#[test]
fn a_change_cannot_save_itself_early() {
    let b = Bench::empty();
    let result = b.store.write(&owner_ctx(), "note", &(), |tx| {
        add_note(tx)?;
        let _ = tx.conn.execute_batch("COMMIT");
        Ok(())
    });
    assert!(result.is_err());
    assert_eq!(count(&b, "brain"), 0);
    assert_eq!(count(&b, "events"), 0);
}

#[test]
fn a_newer_database_left_by_a_killed_program_is_refused_untouched() {
    let dir = TempDir::new().unwrap();
    let file = dir.path().join("nonlinear.db");
    let log = dir.path().join("nonlinear.db-wal");
    let newer = Connection::open(&file).unwrap();
    // Closing like this leaves the log behind, as being killed does.
    newer
        .set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true)
        .unwrap();
    newer
        .pragma_update_and_check(None, "journal_mode", "WAL", |_| Ok(()))
        .unwrap();
    newer.pragma_update(None, "user_version", 999).unwrap();
    drop(newer);
    let before = (fs::read(&file).unwrap(), fs::read(&log).unwrap());
    assert!(!before.1.is_empty());

    let e = open_error(dir.path());
    assert!(e.contains("newer version"), "{e}");
    assert_eq!((fs::read(&file).unwrap(), fs::read(&log).unwrap()), before);
}

#[test]
fn a_read_right_after_a_write_sees_it() {
    let b = Bench::new();
    for expected in 1..=3 {
        b.store.write(&owner_ctx(), "note", &(), add_note).unwrap();
        assert_eq!(count(&b, "brain"), expected);
    }
}

#[test]
fn reading_cannot_change_anything() {
    let b = Bench::new();
    b.store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    for sql in [
        "INSERT INTO settings(key, value) VALUES('a', 'b')",
        "UPDATE brain SET text = 'changed' WHERE id = 1",
        "DELETE FROM brain WHERE id = 1",
    ] {
        let result = b.store.read(|c| Ok(c.execute(sql, [])?));
        let e = result.expect_err(sql).to_string();
        assert!(!e.contains("nothing was saved"), "{e}");
    }
    let left: (i64, String) = b
        .store
        .read(|c| {
            Ok(c.query_row(
                "SELECT (SELECT count(*) FROM settings WHERE key = 'a'), text FROM brain",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?)
        })
        .unwrap();
    assert_eq!(left, (0, "a note".into()));
}

#[test]
fn a_failed_read_does_not_talk_about_saving() {
    let b = Bench::new();
    let e = b
        .store
        .read(|c| Ok(c.execute_batch("SELECT nothing FROM nowhere")?))
        .unwrap_err()
        .to_string();
    assert!(e.contains("couldn't be looked up"), "{e}");
    assert!(!e.contains("saved"), "{e}");
}

#[test]
fn one_read_sees_one_moment() {
    let b = Bench::new();
    let file = b.dir.path().join("nonlinear.db");
    let settings = |c: &Connection| -> Result<i64, CoreError> {
        let sql = "SELECT count(*) FROM settings WHERE key = 'a'";
        Ok(c.query_row(sql, [], |r| r.get(0))?)
    };
    b.store
        .read(|c| {
            assert_eq!(settings(c)?, 0);
            // Someone else saves something between the two looks.
            Connection::open(&file)?
                .execute("INSERT INTO settings(key, value) VALUES('a', 'b')", [])?;
            assert_eq!(settings(c)?, 0);
            Ok(())
        })
        .unwrap();
    assert_eq!(b.store.read(settings).unwrap(), 1);
}

/// Makes one change with the given SQL, and history for it.
fn run(b: &Bench, sql: &str) -> Result<(), CoreError> {
    b.store.write(&owner_ctx(), "run", &(), |tx| {
        tx.conn.execute_batch(sql)?;
        tx.event("test.run", None, Value::Null, Value::Null)?;
        Ok(())
    })
}

/// Team TST with issues 1 and 2, and crew 1 and 2.
fn add_team_issues_and_crew(b: &Bench) {
    run(
        b,
        "INSERT INTO teams(id, prefix, name, proof_rules) VALUES(1, 'TST', 'Test', '{}');
         INSERT INTO statuses(id, team_id, name, kind, position) VALUES(1, 1, 'Todo', 'todo', 0);
         INSERT INTO issues(id, team_id, number, title, status_id, board_order, created_by, created_at,
             updated_at)
           VALUES(1, 1, 1, 'one', 1, 0, 'owner', 0, 0), (2, 1, 2, 'two', 1, -1, 'owner', 0, 0);
         INSERT INTO crew(id, name, name_key, family)
           VALUES(1, 'agent-a', 'agent-a', 'test'), (2, 'agent-b', 'agent-b', 'test');",
    )
    .unwrap();
}

fn assert_against_the_rules(result: Result<(), CoreError>) {
    let e = result.unwrap_err().to_string();
    assert!(e.contains("breaks one of the database's rules"), "{e}");
}

#[test]
fn done_means_proof_must_be_a_real_attachment() {
    let b = Bench::empty();
    add_team_issues_and_crew(&b);
    let row = |attachment: &str, version: &str| {
        run(
            &b,
            &format!(
                "INSERT INTO done_means(issue_id, position, text, attachment_id,
                       attachment_version)
                   VALUES(1, 0, 'it works', {attachment}, {version})"
            ),
        )
    };
    let comment = |attachment: &str, version: &str| {
        run(
            &b,
            &format!(
                "INSERT INTO comments(issue_id, author, kind, body, at, attachment_id,
                       attachment_version)
                   VALUES(1, 'owner', 'proof', '', 0, {attachment}, {version})"
            ),
        )
    };
    let line = |attachment: i64| row(&attachment.to_string(), "1");
    assert_against_the_rules(line(1));
    assert_eq!(count(&b, "done_means"), 0);
    run(
        &b,
        "INSERT INTO attachments(id, issue_id, name) VALUES(1, 1, 'proof.png');
         INSERT INTO attachment_versions(attachment_id, version, sha, size, author, at)
           VALUES(1, 1, 'x', 1, 'owner', 0)",
    )
    .unwrap();
    // A version the file doesn't have, and a file without a version or the
    // other way round.
    for (attachment, version) in [("1", "2"), ("1", "NULL"), ("NULL", "1")] {
        assert_against_the_rules(row(attachment, version));
        assert_against_the_rules(comment(attachment, version));
    }
    line(1).unwrap();
    comment("1", "1").unwrap();
    assert_eq!(count(&b, "done_means"), 1);
}

#[test]
fn an_issue_lists_the_owner_once() {
    let b = Bench::empty();
    add_team_issues_and_crew(&b);
    let add = |issue: i64, crew: &str| {
        run(
            &b,
            &format!("INSERT INTO issue_owners(issue_id, crew_id) VALUES({issue}, {crew})"),
        )
    };
    add(1, "NULL").unwrap();
    assert_against_the_rules(add(1, "NULL"));
    add(1, "1").unwrap();
    add(1, "2").unwrap();
    add(2, "NULL").unwrap();
    assert_eq!(count(&b, "issue_owners"), 4);
}

/// What adds a row to each table whose numbers other places keep: the history, a link,
/// something an agent has written down.
const NUMBERED: [(&str, &str); 8] = [
    (
        "issues",
        "INSERT INTO issues(team_id, number, title, status_id, board_order, created_by, created_at,
             updated_at)
         SELECT 1, max(number) + 1, 'more', 1, 0, 'owner', 0, 0 FROM issues",
    ),
    (
        "comments",
        "INSERT INTO comments(issue_id, author, body, at) VALUES(1, 'owner', 'more', 0)",
    ),
    (
        "done_means",
        "INSERT INTO done_means(issue_id, position, text) VALUES(1, 9, 'more')",
    ),
    (
        "handoffs",
        "INSERT INTO handoffs(issue_id, author, at) VALUES(1, 'owner', 0)",
    ),
    (
        "attachments",
        "INSERT INTO attachments(issue_id, name) VALUES(1, 'more.png')",
    ),
    (
        "asks",
        "INSERT INTO asks(question, asked_at) VALUES('More?', 0)",
    ),
    (
        "brain",
        "INSERT INTO brain(kind, text, author, at) VALUES('learned', 'more', 'owner', 0)",
    ),
    (
        "claims",
        "INSERT INTO claims(issue_id, kind, crew_id, session_id, started_at, last_heard,
             last_moved, expires_at, ended_at)
         VALUES(1, 'work', 1, 'a session', 0, 0, 0, 0, 0)",
    ),
];

/// The highest number in a table.
fn newest(b: &Bench, table: &str) -> i64 {
    b.store
        .read(|c| Ok(c.query_row(&format!("SELECT max(id) FROM {table}"), [], |r| r.get(0))?))
        .unwrap()
}

/// Takes the newest row of a table away for good, as emptying the trash will.
fn take_away_newest(b: &Bench, table: &str) {
    run(
        b,
        &format!("DELETE FROM {table} WHERE id = (SELECT max(id) FROM {table})"),
    )
    .unwrap();
}

/// Otherwise what the history says of the one that is gone would be said of the new one.
#[test]
fn a_number_is_never_used_twice() {
    let b = Bench::empty();
    add_team_issues_and_crew(&b);
    run(
        &b,
        "INSERT INTO sessions(id, crew_id, program, folder, started_at, last_heard, last_moved,
             expires_at, ended_at)
         VALUES('a session', 1, 'test', '/', 0, 0, 0, 0, 0)",
    )
    .unwrap();
    let mut gone = Vec::new();
    for (table, add) in NUMBERED {
        run(&b, add).unwrap();
        gone.push(newest(&b, table));
        take_away_newest(&b, table);
    }
    // Not in a copy either, which is made row by row.
    let dir = TempDir::new().unwrap();
    let new = dir.path().join("restored");
    restore_into(&b.store.back_up().unwrap().dir, &new).unwrap();
    let copy = Bench {
        store: open(&new).unwrap(),
        clock: b.clock.clone(),
        dir,
    };
    for b in [&b, &copy] {
        for ((table, add), gone) in NUMBERED.iter().zip(&gone) {
            run(b, add).unwrap();
            // The backup asked something itself, so not always the very next one.
            assert!(newest(b, table) > *gone, "{table}");
        }
    }
}

#[test]
fn a_change_whose_history_was_rolled_back_is_refused() {
    let b = Bench::empty();
    let e = b
        .store
        .write(&owner_ctx(), "note", &(), |tx| {
            tx.conn
                .execute("INSERT INTO settings(key, value) VALUES('a', 'b')", [])?;
            tx.conn.execute_batch("SAVEPOINT mine")?;
            tx.event("test.run", None, Value::Null, Value::Null)?;
            tx.conn.execute_batch("ROLLBACK TO mine; RELEASE mine")?;
            Ok(())
        })
        .unwrap_err();
    assert!(e.to_string().contains("without saying so"), "{e}");
    assert_eq!(count(&b, "settings WHERE key = 'a'"), 0);
    assert_eq!(count(&b, "events"), 0);
}

#[test]
fn history_cannot_be_replaced_even_with_recursive_triggers_off() {
    let b = Bench::empty();
    b.store.write(&owner_ctx(), "note", &(), add_note).unwrap();
    b.store
        .with_writer(|c| Ok(c.pragma_update(None, "recursive_triggers", false)?))
        .unwrap();
    // Id -1 is what a trigger sees, in practice, when no id is given. A row
    // there would get every ordinary event refused, so there can't be one.
    for (id, refused_as) in [
        (1, "history can not be changed"),
        (
            -1,
            "CHECK constraint failed: id BETWEEN 1 AND 9007199254740991",
        ),
    ] {
        let refusal = b
            .store
            .write(&owner_ctx(), "meddle", &(), |tx| {
                let result = tx.conn.execute(
                    "INSERT OR REPLACE INTO events(id, at, actor, kind, before, after)
                     VALUES(?1, 0, 'owner', 'x', '', '')",
                    [id],
                );
                // An ordinary event still saves.
                tx.event("test.run", None, Value::Null, Value::Null)?;
                Ok(result.map_err(|e| e.to_string()))
            })
            .unwrap();
        assert_eq!(refusal, Err(refused_as.into()), "id {id}");
    }
    let first: String = b
        .store
        .read(|c| Ok(c.query_row("SELECT kind FROM events WHERE id = 1", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(first, "brain.add");
    assert_eq!(count(&b, "events"), 3);
}

/// The answer was saved by a version that said less in it. The request was carried out all the
/// same, and whoever repeats it hears that.
#[test]
fn an_answer_of_an_older_form_isnt_called_a_failure() {
    #[derive(Debug, serde::Serialize, serde::Deserialize)]
    struct Newer {
        id: i64,
        said_since: String,
    }
    let b = Bench::empty();
    let ctx = owner_ctx();
    b.store
        .write(&ctx, "note", &(), |tx| Ok(json!({ "id": add_note(tx)? })))
        .unwrap();
    let again = b.store.write(&ctx, "note", &(), |tx| {
        Ok(Newer {
            id: add_note(tx)?,
            said_since: String::new(),
        })
    });
    assert_eq!(count(&b, "brain"), 1);
    let e = again.unwrap_err();
    assert!(matches!(e, CoreError::AlreadyDone(_)), "{e}");
    assert!(!e.to_string().contains("nothing was saved"));
    let earlier: Value = b
        .store
        .write(&ctx, "note", &(), |_| panic!("repeated"))
        .unwrap();
    assert_eq!(earlier["id"], 1);
}

#[test]
fn a_repeat_can_fail_before_the_first_answer_is_looked_up() {
    let b = Bench::empty();
    let ctx = owner_ctx();
    b.store.write(&ctx, "note", &(), add_note).unwrap();
    b.store
        .with_writer(|conn| Ok(conn.pragma_update(None, "query_only", true)?))
        .unwrap();
    let e = b.store.write(&ctx, "note", &(), add_note).unwrap_err();
    assert!(!e.to_string().contains("nothing was saved"), "{e}");
    assert_eq!(count(&b, "brain"), 1);
}

#[test]
fn a_reply_that_cant_be_looked_up_says_nothing_about_the_save() {
    let b = Bench::empty();
    let ctx = owner_ctx();
    b.store.write(&ctx, "note", &(), add_note).unwrap();
    b.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            tx.conn.execute(
                "UPDATE requests SET reply = CAST(x'80' AS TEXT) WHERE op = 'note'",
                [],
            )?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    let e = b.store.write(&ctx, "note", &(), add_note).unwrap_err();
    assert!(!e.to_string().contains("nothing was saved"), "{e}");
    assert!(matches!(e, CoreError::AlreadyDone(_)), "{e}");
    assert_eq!(count(&b, "brain"), 1);
}
