//! What only the inside of the store can reach about an upgrade: opening with fewer steps than
//! there are, or with one more. Nothing here counts on how many table files there are.

use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::os::unix::process::ExitStatusExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::time::Instant;

use nonlinear_wire::SERVER_FILE;
use rusqlite::{Connection, Transaction};
use rusqlite_migration::HookResult;
use tempfile::TempDir;

use super::{DATABASE, LOG, MIGRATIONS, Store, copy_aside, how_many_aside};
use crate::error::damaged;
use crate::table_files::TableFile;
use crate::testing::owner_ctx;
use crate::{
    AiProgram, ChatFind, ChatPlace, Home, LastLog, Limits, NewChat, NewIssue, SystemClock,
    TrashKind, what_remains,
};

fn open(dir: &TempDir, steps: &[TableFile]) -> Store {
    let home = Home::open(dir.path()).unwrap();
    Store::open_with(home, Arc::new(SystemClock), Limits::default(), steps).unwrap()
}

/// The database's version, and whether the extra step's table is in it.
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

/// The work that was only in the log when the old program stopped.
fn newest_work(store: &Store) -> String {
    store
        .read(|c| {
            Ok(
                c.query_row("SELECT value FROM settings WHERE key = 'newest'", [], |r| {
                    r.get(0)
                })?,
            )
        })
        .unwrap()
}

/// Every step that there is, and one more.
fn one_more() -> Vec<TableFile> {
    with(TableFile::new("CREATE TABLE extra(x TEXT) STRICT"))
}

/// Every step that there is, and this one after them.
fn with(step: TableFile) -> Vec<TableFile> {
    let mut steps = MIGRATIONS.to_vec();
    steps.push(step);
    steps
}

/// The version of a database that has had every step there is.
fn newest() -> i64 {
    i64::try_from(MIGRATIONS.len()).unwrap()
}

/// What the copy from before the step after them is called.
fn copy_of_newest() -> String {
    format!("before-upgrade-{}.db", newest())
}

/// A failed sync can leave the right name in sight. The next start must wait for it too.
#[test]
fn a_retry_waits_for_the_name_of_the_copy() {
    let dir = TempDir::new().unwrap();
    drop(open(&dir, MIGRATIONS));
    let home = Home::open(dir.path()).unwrap();
    let conn = Connection::open(dir.path().join(DATABASE)).unwrap();
    for _ in 0..2 {
        let result = copy_aside(&conn, &home, MIGRATIONS.len(), |folder| {
            assert_eq!(tables(&folder.join(copy_of_newest())), (newest(), 0));
            Err(io::ErrorKind::StorageFull.into())
        });
        assert_eq!(result.unwrap_err().to_string(), crate::error::DISK_FULL);
        assert_eq!(how_many_aside(dir.path()), 1);
    }
}

#[test]
fn a_refused_upgrade_says_that_the_log_was_missing() {
    let (dir, _, log) = cut_off();
    fs::remove_file(dir.path().join(LOG)).unwrap();
    fs::write(dir.path().join(SERVER_FILE), "{}").unwrap();
    let bad = with(TableFile::and(
        "CREATE TABLE extra(x REFERENCES teams)",
        |tx| {
            if tx.path().is_some_and(|path| !path.is_empty()) {
                tx.execute("INSERT INTO extra VALUES(999)", [])?;
            }
            Ok(())
        },
    ));
    for _ in 0..2 {
        let home = Home::open(dir.path()).unwrap();
        let result = Store::open_with(home, Arc::new(SystemClock), Limits::default(), &bad);
        let why = result.err().expect("a refusal").to_string();
        assert!(why.contains("pointed to nothing"), "{why}");
        assert!(
            why.contains("nonlinear.db-wal") && why.contains("newest work may be missing"),
            "{why}"
        );
    }
    assert!(damaged().with_missing_log().is_damage());
    // The notice still belongs in the database once a start works.
    let store = open(&dir, &one_more());
    store.start_worked().unwrap();
    store.tell_cut_off().unwrap();
    let asks = store.open_asks().unwrap();
    assert_eq!(asks.len(), 1);
    assert!(
        asks[0]
            .question
            .contains("nonlinear.db-wal was gone or empty")
    );
    // If the log turns up, it still fits the database kept before that first try.
    let recovered = TempDir::new().unwrap();
    fs::copy(
        dir.path().join("before-start/1").join(DATABASE),
        recovered.path().join(DATABASE),
    )
    .unwrap();
    fs::write(recovered.path().join(LOG), log).unwrap();
    assert_eq!(newest_work(&open(&recovered, &one_more())), "work");
}

#[test]
fn an_upgrade_asks_for_room_before_making_its_copy() {
    let (dir, database, log) = cut_off();
    let unfinished = dir.path().join("files/tmp/save-one");
    fs::create_dir_all(unfinished.parent().unwrap()).unwrap();
    fs::write(&unfinished, "half").unwrap();
    let partial = crate::before_start::unfinished(dir.path(), b"half").unwrap();
    let limits = Limits {
        keep_free: u64::MAX,
        ..Limits::default()
    };
    let home = Home::open(dir.path()).unwrap();
    let result = Store::open_with(home, Arc::new(SystemClock), limits, &one_more());
    let why = result.err().expect("not enough space").to_string();
    assert!(
        why.contains("Free up space") && why.contains("try again"),
        "{why}"
    );
    assert_eq!(how_many_aside(dir.path()), 0);
    assert!(!unfinished.exists(), "a retry can free some room");
    assert!(!partial.path().exists());
    assert!(fs::read(dir.path().join(DATABASE)).unwrap() == database);
    assert!(fs::read(dir.path().join(LOG)).unwrap() == log);
    // A start without an upgrade needs none of that room.
    let home = Home::open(dir.path()).unwrap();
    drop(Store::open_with(home, Arc::new(SystemClock), limits, MIGRATIONS).unwrap());
}

#[test]
fn a_disk_that_fills_during_the_upgrade_leaves_the_old_version_whole() {
    let (dir, _, _) = cut_off();
    let steps = with(TableFile::and("CREATE TABLE extra(x BLOB)", |tx| {
        if tx.path().is_some_and(|path| !path.is_empty()) {
            tx.pragma_update_and_check(None, "max_page_count", 1, |_| Ok(()))?;
            tx.execute("INSERT INTO extra VALUES(zeroblob(1000000))", [])?;
        }
        Ok(())
    }));
    let home = Home::open(dir.path()).unwrap();
    let result = Store::open_with(home, Arc::new(SystemClock), Limits::default(), &steps);
    assert_eq!(
        result.err().expect("a full disk").to_string(),
        crate::error::DISK_FULL
    );
    assert_eq!(tables(&dir.path().join(DATABASE)), (newest(), 0));
    assert_eq!(newest_work(&open(&dir, MIGRATIONS)), "work");
}

#[test]
fn the_old_program_can_open_the_copy_kept_when_a_backup_is_put_back() {
    let (dir, _, _) = cut_off();
    let old = open(&dir, MIGRATIONS);
    old.add_team(&owner_ctx(), "TST", "Test").unwrap();
    let backup = old.back_up().unwrap();
    drop(old);
    let before = fs::read(backup.dir.join(DATABASE)).unwrap();
    let restored = TempDir::new().unwrap();
    crate::restore_into(&backup.dir, restored.path()).unwrap();
    // Putting the backup back writes a note of its own after the upgrade. SQLite
    // must be watching the ties again by then, or this change leaves one broken.
    let steps = with(TableFile::new(
        "CREATE TABLE extra(name TEXT REFERENCES settings(key) ON UPDATE CASCADE) STRICT;
         INSERT INTO settings VALUES('before', '1');
         INSERT INTO extra VALUES('before');
         CREATE TRIGGER restored AFTER INSERT ON settings WHEN new.key = 'put_back'
         BEGIN UPDATE settings SET key = 'after' WHERE key = 'before'; END;",
    ));
    let new = open(&restored, &steps);
    let name: String = new
        .read(|c| Ok(c.query_row("SELECT name FROM extra", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(
        name, "after",
        "foreign keys were still off after the upgrade"
    );
    assert_eq!(tables(&restored.path().join(DATABASE)), (newest() + 1, 1));
    assert_eq!(newest_work(&new), "work");
    let old = TempDir::new().unwrap();
    fs::copy(
        restored.path().join(copy_of_newest()),
        old.path().join(DATABASE),
    )
    .unwrap();
    assert_eq!(newest_work(&open(&old, MIGRATIONS)), "work");
    assert!(fs::read(backup.dir.join(DATABASE)).unwrap() == before);
}

#[test]
fn an_older_program_refuses_the_upgraded_database_and_its_log_unchanged() {
    let (dir, _, _) = cut_off();
    let steps = one_more();
    drop(open(&dir, &steps));
    let read = || [DATABASE, LOG].map(|name| fs::read(dir.path().join(name)).unwrap());
    let before = read();
    let home = Home::open(dir.path()).unwrap();
    let error = Store::open(home, Arc::new(SystemClock))
        .err()
        .expect("too new");
    assert!(matches!(
        error,
        crate::CoreError::CantUse {
            why: crate::CantUse::Newer,
            ..
        }
    ));
    assert!(
        error.to_string().contains("Update Nonlinear to open it."),
        "{error}"
    );
    assert!(read() == before);
    assert_eq!(newest_work(&open(&dir, &steps)), "work");
}

#[test]
fn the_log_and_the_backup_each_go_with_their_own_version() {
    let (dir, database, log) = cut_off();
    let steps = one_more();
    let new = open(&dir, &steps);
    assert_eq!(newest_work(&new), "work");
    let kept = dir
        .path()
        .join(new.found().copy.as_ref().unwrap().as_ref().unwrap());
    let old = TempDir::new().unwrap();
    for (name, bytes) in [(DATABASE, database), (LOG, log)] {
        assert!(fs::read(kept.join(name)).unwrap() == bytes);
        fs::copy(kept.join(name), old.path().join(name)).unwrap();
    }
    assert_eq!(newest_work(&open(&old, MIGRATIONS)), "work");
    let backup = new.back_up().unwrap();
    assert_eq!(tables(&backup.dir.join(DATABASE)), (newest() + 1, 1));
    let elsewhere = TempDir::new().unwrap();
    let target = elsewhere.path().join("restored");
    let why = crate::restore_into(&backup.dir, &target)
        .unwrap_err()
        .to_string();
    assert!(
        why.contains("newer version") && why.contains("Update Nonlinear"),
        "{why}"
    );
    assert!(!target.exists());
    drop(new);
    assert_eq!(newest_work(&open(&dir, &steps)), "work");
}

#[test]
fn an_upgrade_keeps_a_copy_of_the_old_database() {
    let dir = TempDir::new().unwrap();
    let steps = one_more();
    let copy = dir.path().join(copy_of_newest());

    drop(open(&dir, MIGRATIONS));
    assert!(!copy.exists(), "a new database needs no copy");

    drop(open(&dir, &steps));
    assert_eq!(tables(&copy), (newest(), 0));
    assert_eq!(tables(&dir.path().join("nonlinear.db")), (newest() + 1, 1));

    // That copy alone still says that there was a database, and is a way back to it.
    let alone = TempDir::new().unwrap();
    fs::copy(&copy, alone.path().join(copy.file_name().unwrap())).unwrap();
    let left = what_remains(alone.path());
    assert!(left.is_something);
    assert_eq!(left.before_upgrade, Some(copy_of_newest()));
}

#[test]
fn an_earlier_copy_is_never_written_over() {
    let dir = TempDir::new().unwrap();
    let steps = one_more();
    drop(open(&dir, MIGRATIONS));
    fs::write(dir.path().join(copy_of_newest()), "kept").unwrap();

    drop(open(&dir, &steps));
    assert_eq!(
        fs::read_to_string(dir.path().join(copy_of_newest())).unwrap(),
        "kept"
    );
    let second = format!("before-upgrade-{}-2.db", newest());
    assert_eq!(tables(&dir.path().join(second)), (newest(), 0));
}

/// A data folder as a hard stop leaves it, and what its database and its log hold.
/// The setting `newest` is only in the log.
fn cut_off() -> (TempDir, Vec<u8>, Vec<u8>) {
    let (was, dir) = (TempDir::new().unwrap(), TempDir::new().unwrap());
    let store = open(&was, MIGRATIONS);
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

/// A step that does this too. Not in the database in memory that the start compares with: see
/// `shape.rs`.
fn in_the_folder(
    what: impl Fn() + Clone + Send + Sync + 'static,
) -> impl Fn(&Transaction) -> HookResult + Clone + Send + Sync + 'static {
    move |tx| {
        if tx.path().is_some_and(|path| !path.is_empty()) {
            what();
        }
        Ok(())
    }
}

/// The other program starts in the test's own folder. As a test on its own this does nothing.
#[test]
fn another_start() {
    let Ok(when) = fs::read_to_string("upgrade-test") else {
        return;
    };
    assert!(matches!(when.as_str(), "locked" | "during" | "after"));
    let home = Home::open(Path::new("."));
    if when == "locked" {
        assert!(matches!(
            home,
            Err(crate::CoreError::CantUse {
                why: crate::CantUse::AlreadyOpen,
                ..
            })
        ));
        fs::write("upgrade-test", "refused").unwrap();
        return;
    }
    let home = home.unwrap();
    let stop = when == "during";
    let steps = with(TableFile::and(
        "CREATE TABLE extra(x TEXT) STRICT",
        in_the_folder(move || {
            assert_eq!(tables(Path::new(&copy_of_newest())), (newest(), 0));
            if stop {
                std::process::abort();
            }
        }),
    ));
    let store = Store::open_with(home, Arc::new(SystemClock), Limits::default(), &steps).unwrap();
    assert_eq!(newest_work(&store), "work");
    std::process::abort();
}

fn start_in(dir: &Path, when: &str) -> Command {
    fs::write(dir.join("upgrade-test"), when).unwrap();
    let mut child = Command::new(std::env::current_exe().unwrap());
    child
        .args(["--exact", "store::upgrade_tests::another_start"])
        .current_dir(dir);
    child
}

#[test]
fn a_hard_stop_during_or_after_the_upgrade_keeps_the_work_in_the_log() {
    // Two known moments, and hard stops spread over the whole start, including the copy.
    let mut whole = std::time::Duration::ZERO;
    for at in 0..14 {
        let (dir, _, _) = cut_off();
        let when = if at == 0 { "during" } else { "after" };
        let mut other = start_in(dir.path(), when);
        let since = Instant::now();
        let mut child = other.stdout(Stdio::null()).spawn().unwrap();
        if at >= 2 {
            std::thread::sleep(whole * (at - 1) / 13);
            // It may already have stopped by itself.
            let _ = child.kill();
        }
        let ended = child.wait().unwrap();
        if at == 1 {
            whole = since.elapsed();
        }
        assert!(matches!(ended.signal(), Some(6 | 9)), "{ended:?}");
        // Look in a copy. Even closing a SQLite connection can fold in the log.
        let look = TempDir::new().unwrap();
        for name in [DATABASE, LOG] {
            fs::copy(dir.path().join(name), look.path().join(name)).unwrap();
        }
        let (version, extra) = tables(&look.path().join(DATABASE));
        assert!(extra == 0 || extra == 1);
        assert_eq!(version, newest() + extra);
        if at < 2 {
            assert_eq!(extra, i64::from(at));
        }
        let store = open(&dir, &one_more());
        assert_eq!(newest_work(&store), "work");
        assert_eq!(tables(&dir.path().join(DATABASE)), (newest() + 1, 1));
        assert_eq!(how_many_aside(dir.path()), 1);
    }
}

#[test]
fn two_programs_upgrade_once() {
    let (dir, _, _) = cut_off();
    let folder = dir.path().to_owned();
    let steps = with(TableFile::and(
        "CREATE TABLE extra(x TEXT) STRICT",
        in_the_folder(move || {
            let other = start_in(&folder, "locked").output().unwrap();
            assert!(other.status.success(), "{other:?}");
            assert_eq!(
                fs::read_to_string(folder.join("upgrade-test")).unwrap(),
                "refused"
            );
            // A second pass through this step would find the file already there.
            fs::File::create_new(folder.join("ran")).unwrap();
        }),
    ));
    drop(open(&dir, &steps));
    assert!(dir.path().join("ran").is_file());
    assert_eq!(newest_work(&open(&dir, &steps)), "work");
    assert_eq!(how_many_aside(dir.path()), 1);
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
    type Step = fn(PathBuf, PathBuf) -> TableFile;
    // How often it is tried, and whether the upgrade itself worked. That is in the log too
    // then, after the rest.
    let ways: [(&str, u8, bool, Step); 5] = [
        ("the copy before an upgrade", 2, false, |folder, _| {
            std::os::unix::fs::symlink("missing", folder.join(copy_of_newest())).unwrap();
            TableFile::new(SECOND)
        }),
        ("the upgrade", 2, false, |_, _| {
            TableFile::new("CREATE TABLE")
        }),
        ("the readers", 1, true, |folder, aside| {
            TableFile::and(
                SECOND,
                in_the_folder(move || {
                    fs::hard_link(folder.join("nonlinear.db"), &aside).unwrap();
                }),
            )
        }),
        (
            "the readers, after a long upgrade",
            1,
            true,
            |folder, aside| {
                TableFile::and(
                    LONG,
                    in_the_folder(move || {
                        fs::hard_link(folder.join("nonlinear.db"), &aside).unwrap();
                    }),
                )
            },
        ),
        ("which files they are", 1, true, |folder, aside| {
            TableFile::and(
                SECOND,
                in_the_folder(move || {
                    fs::rename(folder.join("nonlinear.db-wal"), &aside).unwrap();
                }),
            )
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
        let steps = with(step);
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
    fs::write(dir.path().join(SERVER_FILE), "{}").unwrap();
    let steps = one_more();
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
    const HOLD_READ: &str = "NONLINEAR_TEST_HOLD_READ";
    if let Some(database) = std::env::var_os(HOLD_READ) {
        let conn = Connection::open(database).unwrap();
        conn.execute_batch("BEGIN;").unwrap();
        let value: String = conn
            .query_row("SELECT value FROM settings WHERE key = 'one'", [], |r| {
                r.get(0)
            })
            .unwrap();
        let mut out = io::stdout().lock();
        writeln!(out, "HOLDING:{value}").unwrap();
        out.flush().unwrap();
        let _ = io::stdin().read_to_end(&mut Vec::new());
        return;
    }
    let (dir, elsewhere) = (TempDir::new().unwrap(), TempDir::new().unwrap());
    let (database, log) = (
        dir.path().join("nonlinear.db"),
        dir.path().join("nonlinear.db-wal"),
    );
    let steps = one_more();
    let store = open(&dir, MIGRATIONS);
    store.start_worked().unwrap();
    store
        .without_history(|tx| {
            let add = "INSERT INTO settings(key, value) VALUES('one', 'more')";
            Ok(tx.conn.execute(add, [])?)
        })
        .unwrap();
    // A program of its own: SQLite doesn't notice a lock that this one holds itself.
    let mut other = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "store::upgrade_tests::an_upgrade_never_goes_by_somebody_elses_log",
            "--nocapture",
        ])
        .env(HOLD_READ, &database)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let ask = other.stdin.take().unwrap();
    let mut answer = String::new();
    let mut said = BufReader::new(other.stdout.take().unwrap());
    loop {
        answer.clear();
        assert!(said.read_line(&mut answer).unwrap() > 0);
        if answer == "HOLDING:more\n" {
            break;
        }
    }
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
        // The old index is refused before SQLite leaves a new log beside the copy.
        assert!(!log.exists());
    }
    drop(ask);
    assert!(other.wait().unwrap().success());
    drop(open(&dir, &steps));
    assert_eq!(tables(&database), (newest() + 1, 1));
}

// Write the rows as the first version did. Today's status picker also checks Trash,
// which an early database doesn't have for statuses.
fn earlier_issue(old: &Store, title: &str) -> String {
    old.write(&owner_ctx(), "create_issue", &title, |tx| {
        let (team, number): (i64, i64) = tx.conn.query_row(
            "UPDATE teams SET next_number=next_number+1 WHERE prefix='TST'
             RETURNING id, next_number-1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let name = format!("TST-{number}");
        let description = "Kept through an upgrade.";
        tx.conn.execute(
            "INSERT INTO issues(team_id, number, title, description, status_id, status_since,
                                board_order, created_by, created_at, updated_at)
             SELECT ?1, ?2, ?3, ?4, id, ?5, 0, 'owner', ?5, ?5 FROM statuses
             WHERE team_id=?1 AND kind='todo' ORDER BY position LIMIT 1",
            rusqlite::params![team, number, title, description, tx.now],
        )?;
        let id = tx.conn.last_insert_rowid();
        crate::search::add_issue(tx.conn, id, title, description, &[])?;
        tx.event(
            "issue.create",
            Some(id),
            serde_json::Value::Null,
            serde_json::json!({ "issue": name, "title": title }),
        )?;
        Ok(name)
    })
    .unwrap()
}

/// A backup that an earlier version made is put back, and upgraded at its first start. What
/// puts it back asks the backup's own database which files it needs, before anything upgrades
/// it, so that question has to do without the tables that came later.
///
/// Whoever adds a table that names files, as `chat_files` does, has to look here: this fails
/// until `files_in_use` asks whether that table is there.
#[test]
fn a_backup_of_each_earlier_version_is_put_back() {
    for before in 1..MIGRATIONS.len() {
        let root = TempDir::new().unwrap();
        let dir = TempDir::new_in(root.path()).unwrap();
        let old = open(&dir, &MIGRATIONS[..before]);
        old.start_worked().unwrap();
        old.add_team(&owner_ctx(), "TST", "Test").unwrap();
        let issue = earlier_issue(&old, "From before");
        let (sha, _) = old.save_blob(&owner_ctx(), &b"kept"[..]).unwrap();
        // The rows as that version wrote them. Attaching it with this code would ask the
        // tables that came later.
        old.without_history(|tx| {
            tx.conn.execute_batch(&format!(
                "INSERT INTO attachments(issue_id, name) SELECT min(id), 'kept.txt' FROM issues;
                 INSERT INTO attachment_versions(attachment_id, version, sha, size, author, at)
                 VALUES (last_insert_rowid(), 1, '{sha}', 4, 'owner', 0);"
            ))?;
            Ok(())
        })
        .unwrap();
        let snapshot = old.back_up().unwrap();
        drop(old);
        assert_eq!(
            tables(&snapshot.dir.join("nonlinear.db")).0,
            i64::try_from(before).unwrap()
        );

        let elsewhere = TempDir::new().unwrap();
        let home = elsewhere.path().join("restored");
        let restored = crate::restore_into(&snapshot.dir, &home).unwrap();
        assert_eq!(restored.missing, [""; 0], "{before}");
        let home = Home::open(&home).unwrap();
        let new = Store::open_with(home, Arc::new(SystemClock), Limits::default(), MIGRATIONS);
        let new = new.unwrap();
        new.start_worked().unwrap();
        let view = new.view_issue(&issue).unwrap();
        assert_eq!(view.title, "From before");
        assert_eq!(view.attachments[0].name, "kept.txt");
        assert_eq!(fs::read(new.blob_path(&sha).unwrap()).unwrap(), b"kept");
        // And the next backup, of the newest version, has the file too.
        new.back_up().unwrap();

        // Go back in the running app too, with that earlier version's file set aside.
        let top = dir.path().join("backups");
        fs::create_dir(top.join("set-aside")).unwrap();
        fs::rename(top.join("files"), top.join("set-aside/files")).unwrap();
        let live = Arc::new(open(&dir, MIGRATIONS));
        live.start_worked().unwrap();
        let ready = live.get_ready_to_go_back(&snapshot.dir).unwrap();
        assert!(ready.missing.is_empty() && ready.has_the_backups);
        drop(live);
        crate::go_back(ready, Home::open(dir.path()).unwrap()).unwrap();
        let back = open(&dir, MIGRATIONS);
        back.start_worked().unwrap();
        back.after_going_back().unwrap().unwrap();
        assert_eq!(fs::read(back.blob_path(&sha).unwrap()).unwrap(), b"kept");
        let opened = back.open_backup(&snapshot.dir).unwrap();
        assert!(opened.missing.is_empty());
        crate::close_backup(&opened.folder).unwrap();
    }
}

#[test]
fn a_team_from_the_first_version_can_be_copied_after_an_upgrade() {
    let dir = TempDir::new().unwrap();
    let old = open(&dir, &MIGRATIONS[..1]);
    old.start_worked().unwrap();
    old.add_team(&owner_ctx(), "TST", "Test").unwrap();
    let status = old
        .write(&owner_ctx(), "add_status", &("TST", "Soon", "todo"), |tx| {
            tx.conn.execute(
                "INSERT INTO statuses(team_id, name, kind, position)
             SELECT team_id, 'Soon', 'todo', max(position)+1 FROM statuses GROUP BY team_id",
                [],
            )?;
            let id = tx.conn.last_insert_rowid();
            tx.event(
                "status.add",
                None,
                serde_json::Value::Null,
                serde_json::json!({ "status": id, "team": 1, "name": "Soon", "kind": "todo" }),
            )?;
            Ok(id)
        })
        .unwrap();
    old.fold_in_the_log().unwrap();
    drop(old);

    let new = open(&dir, MIGRATIONS);
    new.start_worked().unwrap();
    let made = new
        .add_team_like(&owner_ctx(), "TSU", "Next", "TST")
        .unwrap();
    let teams = new.basics(crate::CopyKind::Test).unwrap().teams;
    assert_eq!(teams[1].id, made.team);
    assert!(teams[1].statuses.iter().any(|s| s.name == "Soon"));
    new.trash(&owner_ctx(), TrashKind::Status, &status.to_string())
        .unwrap();
}

/// A database of each earlier version, with work in it, becomes the newest one. Nothing of the
/// work is lost, what came later can be used at once, and the copy from before is there.
#[test]
fn an_upgrade_from_each_earlier_version_keeps_what_was_there() {
    for before in 1..MIGRATIONS.len() {
        let dir = TempDir::new().unwrap();
        let old = open(&dir, &MIGRATIONS[..before]);
        old.start_worked().unwrap();
        // Only what the first version had: the tables that came later aren't there yet.
        old.add_team(&owner_ctx(), "TST", "Test").unwrap();
        let issue = |title: &str| NewIssue {
            fields: Vec::new(),
            team: Some("TST".into()),
            title: title.into(),
            description: "Kept through an upgrade.".into(),
            kind: None,
            area: None,
            priority: 0,
            project: None,
            milestone: None,
            parent: None,
            labels: Vec::new(),
            done_means: Vec::new(),
            touches: Vec::new(),
            outside: false,
            status: None,
            owners: vec![],
            cycle: None,
            estimate: None,
            starts_on: None,
            due_on: None,
            files: vec![],
        };
        let stays = earlier_issue(&old, "Stays");
        let goes = earlier_issue(&old, "Goes");
        // Before Rooms, an owner comment had no delivery record.
        let link = old
            .write(&owner_ctx(), "comment", &stays, |tx| {
                let issue = crate::issues::find_issue(tx.conn, &stays)?;
                crate::issues::add_comment(tx, issue.id, "comment", "Said before.", None)?;
                crate::issues::add_comment(tx, issue.id, "comment", "See [[Notes]].", None)
            })
            .unwrap();
        old.trash(&owner_ctx(), TrashKind::Issue, &goes).unwrap();
        let events = |store: &Store| -> Vec<(i64, String, String)> {
            let read = store.read(|c| {
                let mut all = c.prepare("SELECT id, kind, after FROM events ORDER BY id")?;
                let all = all.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
                Ok(all.collect::<Result<_, _>>()?)
            });
            read.unwrap()
        };
        let history = events(&old);
        old.fold_in_the_log().unwrap();
        drop(old);

        let new = open(&dir, MIGRATIONS);
        new.start_worked().unwrap();
        let copy = dir.path().join(format!("before-upgrade-{before}.db"));
        assert_eq!(tables(&copy).0, i64::try_from(before).unwrap());
        assert_eq!(tables(&dir.path().join("nonlinear.db")).0, newest());
        assert_eq!(events(&new), history, "{before}");
        let view = new.view_issue(&stays).unwrap();
        assert_eq!(view.comments[0].body, "Said before.");
        let page = new
            .new_page(
                &owner_ctx(),
                &nonlinear_wire::NewPage {
                    name: "Notes".into(),
                    ..Default::default()
                },
            )
            .unwrap();
        assert_eq!(
            new.issue_page_links(&owner_ctx(), &stays).unwrap(),
            [(Some(link), "Notes".into(), page)]
        );
        assert_eq!(new.search("upgrade", 0).unwrap().len(), 1);
        // Who put it in the trash is still found, by the index that was made anew.
        let trash = new.trashed().unwrap().items;
        assert_eq!(trash.len(), 1, "{before}");
        assert_eq!((&*trash[0].id, &*trash[0].by), (&*goes, "owner"));
        new.put_back(&owner_ctx(), TrashKind::Issue, &goes).unwrap();
        let mut part = issue("Part");
        part.parent = Some(stays.clone());
        let ids = new
            .create_many(&owner_ctx(), vec![part], vec![None], false)
            .unwrap();
        assert_eq!(new.view_issue(&ids[0]).unwrap().parent, Some(stays));
        // And chats can be kept in it.
        let chat = NewChat {
            place: ChatPlace::Account {
                program: AiProgram::Codex,
                account: None,
            },
            model: "model-a".into(),
        };
        let chat = new.chat_new(&owner_ctx(), &chat).unwrap();
        new.chat_say(&owner_ctx(), chat, "Said after.", &[])
            .unwrap();
        let find = ChatFind {
            after: None,
            words: "after".into(),
            limit: 0,
        };
        assert_eq!(new.chats(&find).unwrap().chats[0].id, chat);
        new.trash(&owner_ctx(), TrashKind::Chat, &chat.to_string())
            .unwrap();
        assert_eq!(new.trashed().unwrap().items[0].by, "owner");
    }
}

/// A folder that somebody was given can have rules in it that aren't Nonlinear's.
#[test]
fn an_upgrade_that_a_rule_refuses_says_what_to_do() {
    let dir = TempDir::new().unwrap();
    let steps = [
        MIGRATIONS[0].clone(),
        TableFile::new("INSERT INTO settings(key, value) VALUES('new', '1')"),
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
    let what_to_do = "Restore a backup from when Nonlinear still started or ask whoever gave you \
                      this folder.\n> ";
    assert!(said.contains(what_to_do), "{said}");
}

#[test]
fn only_an_unchanged_upgrade_copy_goes_when_the_window_closes() {
    let dir = TempDir::new().unwrap();
    let store = open(&dir, MIGRATIONS);
    let snapshot = store.back_up().unwrap();
    for changed in [false, true] {
        let folder = store.open_backup(&snapshot.dir).unwrap().folder;
        let copy = folder.join(copy_of_newest());
        let home = Home::open(&folder).unwrap();
        let opened =
            Store::open_with(home, Arc::new(SystemClock), Limits::default(), &one_more()).unwrap();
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
    drop(open(&dir, MIGRATIONS));
    let mine = dir.path().join("before-upgrade.partial");
    fs::write(&mine, "mine").unwrap();
    let home = Home::open(dir.path()).unwrap();
    let _ = Store::open_with(home, Arc::new(SystemClock), Limits::default(), &one_more());
    assert_eq!(fs::read(mine).unwrap(), b"mine");
}
