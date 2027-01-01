//! What only the inside of the store can reach about the shape of a database, and about what an
//! upgrade may do to it.

use std::os::unix::process::ExitStatusExt;
use std::path::PathBuf;
use std::process::{self, Command};
use std::sync::Arc;
use std::{env, fs};

use rusqlite::Connection;
use tempfile::TempDir;

use crate::store::{MIGRATIONS, Store};
use crate::table_files::{TableFile, bring_up_to_date};
use crate::testing::{Bench, owner_ctx};
use crate::{CantUse, CoreError, Home, Limits, SystemClock};

const DATABASE: &str = "nonlinear.db";

fn open(dir: &TempDir, steps: &[TableFile]) -> Store {
    try_to_open(dir, steps).unwrap()
}

fn try_to_open(dir: &TempDir, steps: &[TableFile]) -> Result<Store, CoreError> {
    let home = Home::open(dir.path()).unwrap();
    Store::open_with(home, Arc::new(SystemClock), Limits::default(), steps)
}

fn refused(dir: &TempDir, steps: &[TableFile]) -> CoreError {
    try_to_open(dir, steps).err().expect("a refusal")
}

/// Every step that there is, and this one after them.
fn with(step: TableFile) -> Vec<TableFile> {
    let mut steps = MIGRATIONS.to_vec();
    steps.push(step);
    steps
}

/// Changes a database that nobody has open, with plain SQLite, as an earlier build of
/// Nonlinear would have made it.
fn change(dir: &TempDir, sql: &str) {
    let c = Connection::open(dir.path().join(DATABASE)).unwrap();
    c.execute_batch(sql).unwrap();
}

/// A data folder with one issue in it. Everything is in the database itself.
fn with_an_issue() -> TempDir {
    let Bench { store, dir, .. } = {
        let b = Bench::new();
        b.issue("One");
        b
    };
    assert!(store.close().is_some());
    dir
}

fn version(dir: &TempDir) -> usize {
    let c = Connection::open(dir.path().join(DATABASE)).unwrap();
    let version: i64 = c
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .unwrap();
    usize::try_from(version).unwrap()
}

/// The copies from before an upgrade.
fn copies(dir: &TempDir) -> Vec<String> {
    let names = fs::read_dir(dir.path()).unwrap();
    let names = names.map(|entry| entry.unwrap().file_name().into_string().unwrap());
    let mut names: Vec<_> = names.filter(|n| n.starts_with("before-upgrade")).collect();
    names.sort();
    names
}

// ---- The shape ----

/// A version from before the files were closed, or another program, can leave a database with the
/// same number and another shape. Nobody saves anything in one.
#[test]
fn a_database_of_another_shape_is_refused_before_anything_is_written() {
    for (what, sql) in [
        (
            "a column is missing",
            "ALTER TABLE issues DROP COLUMN flagged_at",
        ),
        ("a column more", "ALTER TABLE issues ADD COLUMN more TEXT"),
        ("a table is missing", "DROP TABLE prefs"),
        ("an index is missing", "DROP INDEX events_by_issue"),
        ("a guard is missing", "DROP TRIGGER events_no_delete"),
    ] {
        let dir = with_an_issue();
        change(&dir, sql);
        let before = fs::read(dir.path().join(DATABASE)).unwrap();
        let (why, message) = match refused(&dir, MIGRATIONS) {
            CoreError::CantUse { why, message } => (why, message),
            other => panic!("{what}: {other:?}"),
        };
        assert_eq!(why, CantUse::OtherShape, "{what}");
        assert!(message.contains("nothing was changed"), "{what}: {message}");
        let after = fs::read(dir.path().join(DATABASE)).unwrap();
        assert!(after == before, "{what}");
        // Nor is it upgraded.
        let more = with(TableFile::new("CREATE TABLE extra(x TEXT) STRICT"));
        refused(&dir, &more);
        assert_eq!(version(&dir), MIGRATIONS.len(), "{what}");
        assert_eq!(copies(&dir), [""; 0], "{what}");
    }
}

/// The files that built it had one more table, which can be one that names files. Nothing that
/// belongs here is missing or different, so only the mark in the database says so. But a table
/// that somebody else put in there is theirs.
#[test]
fn a_table_that_other_files_made_is_another_shape_and_somebody_elses_is_not() {
    let more = "CREATE TABLE more(sha TEXT NOT NULL) STRICT;";
    let first = include_str!("migrations/0001_init.sql");
    let mut other = MIGRATIONS.to_vec();
    other[0] = TableFile::new(format!("{first}\n{more}").leak());
    let dir = TempDir::new().unwrap();
    drop(open(&dir, &other));
    let why = refused(&dir, MIGRATIONS);
    assert!(matches!(why, CoreError::CantUse { .. }), "{why:?}");
    drop(open(&dir, &other));

    let dir = with_an_issue();
    change(&dir, more);
    drop(open(&dir, MIGRATIONS));
    // One from before there was such a mark gets it.
    let mark = || {
        let c = Connection::open(dir.path().join(DATABASE)).unwrap();
        super::noted(&c).unwrap()
    };
    let noted = mark();
    assert!(noted.is_some());
    change(
        &dir,
        "UPDATE settings SET key = 'other' WHERE key = 'shape'",
    );
    assert_eq!(mark(), None);
    drop(open(&dir, MIGRATIONS));
    assert_eq!(mark(), noted);
}

/// What SQLite keeps for itself, a comment or another way to write the same is no other shape.
#[test]
fn what_says_nothing_about_the_shape_is_no_reason() {
    let dir = with_an_issue();
    change(&dir, "ANALYZE");
    drop(open(&dir, MIGRATIONS));

    let dir = TempDir::new().unwrap();
    let steps = |settings: &str, words: &str| {
        let events =
            format!("CREATE TABLE events(id INTEGER PRIMARY KEY, what TEXT DEFAULT '{words}')");
        [TableFile::new(format!("{settings};\n{events};").leak())]
    };
    let plain = "CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)";
    drop(open(&dir, &steps(plain, " -- no comment ")));
    let commented = "CREATE TABLE settings(key TEXT PRIMARY KEY,   -- a word about it
                         value TEXT NOT NULL /* and more */)";
    drop(open(&dir, &steps(commented, " -- no comment ")));
    let why = refused(&dir, &steps(plain, " -- another "));
    assert!(matches!(why, CoreError::CantUse { .. }), "{why:?}");
}

/// A quote that is doubled belongs to the text, and nothing in a text is a comment or a gap. Two
/// texts with something between them are something else than one text with a quote in it.
#[test]
fn a_doubled_quote_and_two_texts_are_not_the_same() {
    for text in [
        "'it''s'",
        "'it''s -- no comment'",
        "'''/* nor  this */'''",
        "'--'''",
        r#""a""b  c""#,
        "`a``--`",
    ] {
        let words = format!("SELECT {text} /* a word */ , 1");
        let plain = format!("SELECT{text},1");
        assert_eq!(super::without_comments(&words), plain);
    }
    for (two, one) in [
        (
            "CREATE VIEW v AS SELECT 'a' 'b'",
            "CREATE VIEW v AS SELECT 'a''b'",
        ),
        (
            r#"CREATE TABLE t("a" /* its type */ "b")"#,
            r#"CREATE TABLE t("a""b")"#,
        ),
    ] {
        let made = |sql: &'static str| super::mark_after(&[TableFile::new(sql)]).unwrap();
        assert_ne!(made(two), made(one), "{two}");
    }
}

/// The same for a backup, before anything is made of it.
#[test]
fn a_backup_of_another_shape_is_not_put_back() {
    let dir = with_an_issue();
    let store = Arc::new(open(&dir, MIGRATIONS));
    store.start_worked().unwrap();
    let snapshot = store.back_up().unwrap();
    let c = Connection::open(snapshot.dir.join(DATABASE)).unwrap();
    c.execute_batch("ALTER TABLE issues DROP COLUMN flagged_at")
        .unwrap();
    drop(c);
    let elsewhere = TempDir::new().unwrap();
    let home = elsewhere.path().join("restored");
    let why = crate::restore_into(&snapshot.dir, &home).unwrap_err();
    assert!(why.to_string().contains("nothing was restored"), "{why}");
    assert!(!home.exists());
    let why = store.get_ready_to_go_back(&snapshot.dir).unwrap_err();
    assert!(why.to_string().contains("nothing was changed"), "{why}");
}

/// The table files never change: each has its line in `FROZEN`, and this fails if one of them is
/// another one, or if a new one has no line yet.
#[test]
fn a_frozen_table_file_never_changes() {
    let shapes = super::Shape::after_each(MIGRATIONS).unwrap();
    let mut steps = MIGRATIONS.iter().zip(shapes);
    for (at, &(sql, shape)) in super::FROZEN.iter().enumerate() {
        let number = at + 1;
        let now = steps
            .next()
            .map(|(file, made)| (file.checksum(), made.mark()));
        assert_eq!(
            now,
            Some((sql.to_owned(), shape.to_owned())),
            "Step number {number} was released and has changed. Put it \
             back as it was, and add a new numbered file with the change."
        );
    }
    assert_eq!(
        steps.count(),
        0,
        "A table file has no line in `FROZEN` yet. It says there how to add one."
    );
    // The same tables with different starting data are a different file too.
    let other = TableFile::new("CREATE TABLE settings(key TEXT PRIMARY KEY);");
    let changed = TableFile::new(
        "CREATE TABLE settings(key TEXT PRIMARY KEY); INSERT INTO settings VALUES('more');",
    );
    assert_ne!(other.checksum(), changed.checksum());
}

// ---- What an upgrade may do ----

/// The usual way to change a column: a new table takes the place of the old one. Everything
/// that points to the old one stays.
#[test]
fn an_upgrade_can_build_a_table_anew() {
    let dir = with_an_issue();
    let c = Connection::open(dir.path().join(DATABASE)).unwrap();
    let sql = "SELECT sql FROM sqlite_schema WHERE name = 'teams'";
    let sql: String = c.query_row(sql, [], |r| r.get(0)).unwrap();
    drop(c);
    let anew = sql.replacen(
        "CREATE TABLE teams(",
        "CREATE TABLE teams_new(more TEXT, ",
        1,
    );
    assert_ne!(anew, sql);
    let columns = "id, prefix, name, next_number, proof_rules, repos, related_by_name, trashed_at, \
                   emptied_at";
    let step = format!(
        "{anew};
         INSERT INTO teams_new({columns}) SELECT {columns} FROM teams;
         DROP TABLE teams;
         ALTER TABLE teams_new RENAME TO teams;"
    );
    let steps = with(TableFile::new(step.leak()));
    let store = open(&dir, &steps);
    let count = |table: &str| -> i64 {
        let sql = format!("SELECT count(*) FROM {table} JOIN teams ON teams.id = team_id");
        let count = store.read(|c| Ok(c.query_row(&sql, [], |r| r.get(0))?));
        count.unwrap()
    };
    assert_eq!(count("issues"), 1);
    assert!(count("statuses") > 5);
    // And from then on SQLite watches the ties again.
    let on =
        store.with_writer(|c| Ok(c.query_row("PRAGMA foreign_keys", [], |r| r.get::<_, bool>(0))?));
    assert!(on.unwrap());
    // The next start finds the shape that this one made.
    drop(store);
    drop(open(&dir, &steps));
}

/// An upgrade that leaves something pointing to nothing is refused, and all is as it was.
#[test]
fn an_upgrade_that_would_break_a_tie_changes_nothing() {
    let dir = with_an_issue();
    let steps = with(TableFile::new("DELETE FROM teams;"));
    let why = refused(&dir, &steps).to_string();
    assert!(why.contains("nothing was changed"), "{why}");
    assert_eq!(version(&dir), MIGRATIONS.len());
    let store = open(&dir, MIGRATIONS);
    assert_eq!(store.view_issue("TST-1").unwrap().title, "One");
}

/// The same if it is the part in Rust that breaks it, which comes after the SQL.
#[test]
fn a_step_in_rust_that_would_break_a_tie_changes_nothing() {
    let dir = with_an_issue();
    let steps = with(TableFile::and("CREATE TABLE extra(x TEXT) STRICT", |tx| {
        // The database in memory has no issue, so nothing breaks there.
        tx.execute("UPDATE issues SET team_id = 99", [])?;
        Ok(())
    }));
    let why = refused(&dir, &steps).to_string();
    assert!(why.contains("pointed to nothing"), "{why}");
    assert!(why.contains("nothing was changed"), "{why}");
    assert_eq!(version(&dir), MIGRATIONS.len());
    let store = open(&dir, MIGRATIONS);
    assert_eq!(store.view_issue("TST-1").unwrap().title, "One");
}

/// A rule in the database can still run when we write down which files built it.
#[test]
fn the_check_comes_after_the_last_write_of_the_upgrade() {
    let dir = with_an_issue();
    change(
        &dir,
        "CREATE TRIGGER when_marked AFTER INSERT ON settings
        WHEN new.key = 'shape' BEGIN UPDATE issues SET team_id = 99; END",
    );
    let steps = with(TableFile::new("CREATE TABLE extra(x TEXT) STRICT"));
    let why = refused(&dir, &steps).to_string();
    assert!(why.contains("pointed to nothing"), "{why}");
    assert_eq!(version(&dir), MIGRATIONS.len());
    assert_eq!(
        open(&dir, MIGRATIONS).view_issue("TST-1").unwrap().title,
        "One"
    );
}

#[test]
fn the_same_step_runs_with_foreign_keys_off_in_memory_and_on_disk() {
    let dir = with_an_issue();
    let steps = with(TableFile::and("CREATE TABLE extra(x TEXT) STRICT", |tx| {
        let on: bool = tx.query_row("PRAGMA foreign_keys", [], |row| row.get(0))?;
        assert!(!on, "foreign keys on in {:?}", tx.path());
        Ok(())
    }));
    drop(open(&dir, &steps));
}

/// Stopped hard in the last step, or right after everything of it was saved and before the
/// start does anything else. The database is as before or as after, and the next start of the
/// version that fits goes on.
#[test]
fn an_upgrade_that_is_stopped_leaves_a_database_that_opens() {
    const FOLDER: &str = "NONLINEAR_TEST_UPGRADE_IN";
    const STOPS_IN_IT: &str = "NONLINEAR_TEST_STOPS_IN_IT";
    let step = |stops: bool| {
        with(TableFile::and(
            "CREATE TABLE extra(x TEXT) STRICT",
            move |tx| {
                let in_the_folder = tx.path().is_some_and(|path| !path.is_empty());
                if stops && in_the_folder {
                    process::abort();
                }
                Ok(())
            },
        ))
    };
    if let Some(folder) = env::var_os(FOLDER) {
        let mut conn = Connection::open(PathBuf::from(folder).join(DATABASE)).unwrap();
        bring_up_to_date(&mut conn, &step(env::var_os(STOPS_IN_IT).is_some())).unwrap();
        process::abort();
    }
    for stops_in_it in [true, false] {
        let dir = with_an_issue();
        let mut other = Command::new(env::current_exe().unwrap());
        other
            .args(["an_upgrade_that_is_stopped", "--nocapture"])
            .env(FOLDER, dir.path());
        if stops_in_it {
            other.env(STOPS_IN_IT, "yes");
        }
        let ended = other.output().unwrap();
        assert_eq!(ended.status.signal(), Some(6), "{ended:?}");
        let upgraded = usize::from(!stops_in_it);
        assert_eq!(version(&dir), MIGRATIONS.len() + upgraded);
        if stops_in_it {
            // The version before goes on, too.
            drop(open(&dir, MIGRATIONS));
        }
        let store = open(&dir, &step(false));
        assert_eq!(store.view_issue("TST-1").unwrap().title, "One");
        drop(store);
        assert_eq!(version(&dir), MIGRATIONS.len() + 1);
    }
}

/// Somebody starts it again and again, and each try finds the same database.
#[test]
fn an_upgrade_that_is_tried_again_makes_one_copy() {
    let dir = with_an_issue();
    let fails = with(TableFile::new("CREATE TABLE"));
    let first = format!("before-upgrade-{}.db", MIGRATIONS.len());
    let second = format!("before-upgrade-{}-2.db", MIGRATIONS.len());
    for _ in 0..3 {
        refused(&dir, &fails);
        assert_eq!(copies(&dir), std::slice::from_ref(&first));
    }
    // Something was saved since. That needs another copy, and the first one stays.
    let store = open(&dir, MIGRATIONS);
    store.start_worked().unwrap();
    store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    assert!(store.close().is_some());
    let kept = fs::read(dir.path().join(&first)).unwrap();
    for _ in 0..2 {
        refused(&dir, &fails);
        assert_eq!(copies(&dir), [second.clone(), first.clone()]);
    }
    assert!(fs::read(dir.path().join(&first)).unwrap() == kept);
}

/// A foreign SQLite file with `user_version = 0` and tables, or any file with a negative
/// `user_version`, is refused with `OtherShape` before anything is written to it. An empty new
/// file is still fine.
#[test]
fn a_foreign_or_negative_version_database_is_refused_before_anything_is_written() {
    for (what, sql) in [
        ("foreign user_version = 0", "CREATE TABLE other(x TEXT);"),
        ("negative user_version, empty", "PRAGMA user_version = -1;"),
        (
            "negative user_version, with table",
            "PRAGMA user_version = -5; CREATE TABLE other(x TEXT);",
        ),
    ] {
        let dir = TempDir::new().unwrap();
        let db = dir.path().join(DATABASE);
        let conn = Connection::open(&db).unwrap();
        conn.execute_batch(sql).unwrap();
        drop(conn);
        let before = fs::read(&db).unwrap();
        let (why, message) = match refused(&dir, MIGRATIONS) {
            CoreError::CantUse { why, message } => (why, message),
            other => panic!("{what}: expected CantUse::OtherShape, got {other:?}"),
        };
        assert_eq!(why, CantUse::OtherShape, "{what}");
        assert!(message.contains("nothing was changed"), "{what}: {message}");
        assert_eq!(fs::read(&db).unwrap(), before, "{what}: file was modified");
        assert!(
            !dir.path().join("nonlinear.db-wal").exists(),
            "{what}: WAL file created"
        );
    }

    // An empty new file (0 bytes) is still fine.
    let dir = TempDir::new().unwrap();
    fs::write(dir.path().join(DATABASE), b"").unwrap();
    let store = open(&dir, MIGRATIONS);
    assert_eq!(store.accounts().unwrap().len(), 3);
}

/// Before saved looks, each part of the look was a preference of its own.
#[test]
fn what_was_chosen_one_by_one_becomes_one_look() {
    let look_after = |chosen: &[(&str, serde_json::Value)]| {
        let dir = tempfile::tempdir().unwrap();
        let store = open(&dir, &MIGRATIONS[..5]);
        for (key, value) in chosen {
            store.set_pref(&owner_ctx(), key, value.clone()).unwrap();
        }
        drop(store);
        let look = open(&dir, MIGRATIONS).look().unwrap();
        look.map(|look| serde_json::to_value(look).unwrap())
    };
    use serde_json::json;
    let nothing = json!({ "light": {}, "dark": {} });
    let look = |theme: &str, mode: &str, rows: &str, fonts: serde_json::Value| {
        Some(
            json!({ "v": 1, "theme": theme, "mode": mode, "rows": rows, "icons": "pencil",
            "fonts": fonts, "own": {}, "on": null, "paint": nothing }),
        )
    };
    let all = [
        ("look.theme", json!("madder")),
        ("look.mode", json!("dark")),
        ("look.font", json!("literata")),
        ("look.rows", json!("compact")),
    ];
    let literata = json!({ "app": { "built": "literata" } });
    assert_eq!(
        look_after(&all),
        look("madder", "dark", "compact", literata)
    );
    let odd = [
        ("look.mode", json!(["dark"])),
        ("look.theme", json!("Not a theme")),
        ("look.font", json!("atkinson")),
    ];
    assert_eq!(look_after(&odd), look("fleece", "mac", "roomy", json!({})));
    assert_eq!(look_after(&[("list.height", json!("usual"))]), None);
}

#[test]
fn the_new_prompt_boundary_separates_answers_already_counted_together() {
    let dir = TempDir::new().unwrap();
    drop(open(&dir, &MIGRATIONS[..32]));
    change(&dir, "INSERT INTO token_folders(id,program,account,key,is_away) VALUES(1,'codex','','f',0);
      INSERT INTO token_days VALUES(1,'codex','run','2026-12-31','',1,'grok-4.7',0,0,'over-128k',399999,0,0,0,0);
      INSERT INTO token_days VALUES(2,'codex','old','2026-11-01','',1,'grok-4.7',0,0,'over-128k',200000,0,0,0,0);
      INSERT INTO token_days VALUES(3,'codex','pair','2025-11-01','',1,'grok-4.7',0,0,'over-128k',400000,0,0,0,0);
      INSERT INTO token_days VALUES(4,'codex','mixed','2025-11-01','',1,'grok-4.7',0,0,'over-128k',550000,0,0,0,0);
      INSERT INTO token_days VALUES(5,'codex','other','2025-11-01','',1,'gpt-5.5',0,0,'over-128k',400000,0,0,0,0);
      INSERT INTO token_days VALUES(6,'codex','short','2025-11-01','',1,'model-a',0,0,'',64000,0,0,0,0);
      INSERT INTO token_answers VALUES(1,1,1,1,200000,0,0,0,0),(2,1,1,1,199999,0,0,0,0),(3,1,1,4,150000,0,0,0,0);");
    let store = open(&dir, MIGRATIONS);
    let base = nonlinear_wire::ModelPrice {
        input: 1_000_000,
        output: 0,
    };
    store
        .keep_public_prices(
            "2025-11-01",
            &[crate::prices::PublicRate {
                model: "model-a".into(),
                rate: base,
                cached: None,
                long: vec![(
                    32_000,
                    nonlinear_wire::ModelPrice {
                        input: 2_000_000,
                        ..base
                    },
                    None,
                )],
            }],
        )
        .unwrap();
    let at = "2025-11-01T12:00:00Z"
        .parse::<jiff::Timestamp>()
        .unwrap()
        .as_millisecond();
    let usage = store
        .tokens_in(&jiff::tz::TimeZone::UTC, at, at + 1)
        .unwrap();
    let counts = |name| {
        usage
            .models
            .iter()
            .find(|m| m.name.as_deref() == Some(name))
            .unwrap()
            .counts
    };
    assert_eq!(counts("grok-4.7").read, 950_000);
    assert_eq!(
        counts("grok-4.7").would_have_cost,
        Some(crate::TokenPrice {
            micros: 300_000,
            partial: true
        })
    );
    assert_eq!(
        counts("gpt-5.5").would_have_cost,
        Some(crate::TokenPrice {
            micros: 2_000_000,
            partial: false
        })
    );
    assert_eq!(counts("model-a").would_have_cost, None);
    drop(store);
    let db = Connection::open(dir.path().join(DATABASE)).unwrap();
    let rate = |id: i64| {
        db.query_row(
            "SELECT rate FROM token_days JOIN token_answers a ON counted_in=token_days.id WHERE a.id=?1",
            [id],
            |r| r.get::<_,String>(0),
        ).unwrap()
    };
    assert_eq!(rate(1), "at-200k");
    assert_eq!(rate(2), "over-128k");
    let archived: String = db
        .query_row(
            "SELECT rate FROM token_days WHERE run='old' AND input=200000",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(archived, "at-200k");
}
