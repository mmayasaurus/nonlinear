//! What a real Nonlinear makes in its data folder. The app goes by the names there: as long as one
//! of them is left that Nonlinear only makes once it has a database, no new one begins.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;
#[path = "common/running.rs"]
mod running;

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use common::open::{open, until};
use nonlinear_core::what_remains;
use nonlinear_wire::SERVER_FILE;
use rusqlite::Connection;
use serde_json::json;
use tempfile::TempDir;

use running::{Place, Running, copy_folder, has_a_backup};

/// What may be there although there never was a database, or one that nobody ever used: the lock,
/// what a first start had only begun, and what SQLite keeps beside that.
const WITHOUT_ONE: [&str; 5] = [
    "nonlinear.db",
    "nonlinear.db-journal",
    "nonlinear.db-shm",
    "nonlinear.db-wal",
    "nonlinear.lock",
];

fn names(folder: &Path) -> BTreeSet<String> {
    let all = fs::read_dir(folder).unwrap();
    all.map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect()
}

/// Whether this one thing, all alone in a data folder, says that there was a database.
fn says_so(data: &Path, name: &str) -> bool {
    let alone = TempDir::new().unwrap();
    let (from, to) = (data.join(name), alone.path().join(name));
    if from.is_dir() {
        copy_folder(&from, &to);
    } else {
        fs::copy(from, to).unwrap();
    }
    what_remains(alone.path()).is_something
}

/// Whoever adds something new to the data folder finds out here that `what_remains` has to know it.
#[test]
fn everything_that_a_real_one_makes_says_that_there_was_a_database() {
    let saved = TempDir::new().unwrap();
    for name in ["finding.db", "finding.db-journal"] {
        fs::write(saved.path().join(name), "partial").unwrap();
        assert!(says_so(saved.path(), name));
    }
    fs::create_dir(saved.path().join("models")).unwrap();
    fs::write(saved.path().join("models/partial"), "partial").unwrap();
    assert!(says_so(saved.path(), "models"));
    let place = Place::new();
    // Used in a window: a team, an agent with a key, an attached file, and a copy of that for
    // another program.
    let window = open();
    let file = window.attach(&window.issue("one"), "letter.txt", b"Some plain words.\n");
    window
        .asks(&json!({ "show_in_finder": { "id": file } }))
        .ok();
    window
        .asks(&json!({ "keep_lately": { "address": "/waiting" } }))
        .ok();
    window
        .asks(&json!({"keep_tabs": {"window": 0, "layout": {"active": 1,
        "revision": [1, 1], "panes": {"v": 1, "places": 1},
        "tabs": [{"id": 1, "entries": ["/waiting"], "at": 0, "pinned": false}]}}}))
        .ok();
    let data = window.store.dir().to_owned();
    until("a backup", || has_a_backup(&data.join("backups")));
    // Copied once nothing in there changes any more. Only these two go when a server stops in
    // good order. Without that they are still there, and so they are put back here.
    let runs = window.file(SERVER_FILE);
    let copies = TempDir::new().unwrap();
    copy_folder(&data.join("copies"), &copies.path().join("copies"));
    let left = window.leave();
    copy_folder(&data, &place.data);
    drop(left);
    fs::write(place.data.join(SERVER_FILE), runs).unwrap();
    // As from the version before this one, so that the next start keeps a copy before the upgrade.
    // Whether the upgrade itself can be done again is of no matter here. As long as there is only
    // one version, `upgrade_tests.rs` in the core holds this.
    let database = place.data.join("nonlinear.db");
    let version: i64 = Connection::open(&database)
        .unwrap()
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .unwrap();
    let before = (version > 1).then_some(version - 1);
    if let Some(before) = before {
        // A start looks whether everything is as that version made it, so its own files make it.
        for end in ["", "-wal", "-shm"] {
            fs::remove_file(place.data.join(format!("nonlinear.db{end}"))).ok();
        }
        let mut conn = Connection::open(&database).unwrap();
        nonlinear_core::testing::make_tables(&mut conn, usize::try_from(before).unwrap());
    }
    // It finds `server.json`, so the last one was cut off, and there is a copy for that too.
    drop(Running::begin(&place.top).comes_up_or_ends(&place.top));
    // Only now: a server clears the copies when it starts, too.
    let there = place.data.join("copies");
    if there.exists() {
        fs::remove_dir_all(&there).unwrap();
    }
    copy_folder(&copies.path().join("copies"), &there);

    let all = names(&place.data);
    for expected in [
        "backups",
        "before-start",
        "copies",
        "files",
        "keys.json",
        "lately.json",
        "tabs.json",
        "tab-panes.json",
        "owner.key",
        "read.key",
        SERVER_FILE,
    ] {
        assert!(all.contains(expected), "{expected}: {all:?}");
    }
    let upgraded = before.map(|before| format!("before-upgrade-{before}.db"));
    assert!(
        upgraded.is_none_or(|copy| all.contains(&copy)),
        "no copy from before the upgrade: {all:?}"
    );
    for name in &all {
        let without_one = WITHOUT_ONE.contains(&name.as_str());
        assert_eq!(says_so(&place.data, name), !without_one, "{name}: {all:?}");
    }
}
