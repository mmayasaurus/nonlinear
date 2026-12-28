//! Where keys are kept, as whoever uses it from outside sees it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::path::Path;

use common::Server;
use nonlinear_server::{NoSafe, Secret, safe_for};
use nonlinear_wire::hex;

const WORD: &str = "SELECT value FROM settings WHERE key = 'safe.word'";

#[tokio::test]
async fn a_folder_for_tests_keeps_its_keys_in_memory() {
    let s = Server::new();
    let safe = safe_for(&s.store, &s.lines.log()).unwrap();
    assert_eq!(format!("{safe:?}"), "InMemory");
    safe.put("a", &Secret::new(b"one".to_vec())).unwrap();
    assert_eq!(safe.get("a").ok().flatten().unwrap().open(), b"one");
    // Each one that is made is empty: nothing was kept anywhere.
    let another = safe_for(&s.store, &s.lines.log()).unwrap();
    assert!(another.get("a").is_ok_and(|found| found.is_none()));
}

#[tokio::test]
async fn each_database_has_a_word_of_its_own_and_keeps_it() {
    let (s, other) = (Server::new(), Server::new());
    let word = s.store.word_for_names().unwrap();
    assert_eq!(word.len(), 32);
    assert!(word.bytes().all(|b| b.is_ascii_hexdigit()), "{word}");
    assert_ne!(word, other.store.word_for_names().unwrap());
    let s = s.again();
    assert_eq!(s.store.word_for_names().unwrap(), word);
    // Every backup has it from the first on, so the keys are found again after one is put back.
    let backup = s.store.back_up().unwrap();
    let kept = rusqlite::Connection::open(backup.dir.join("nonlinear.db")).unwrap();
    let there: String = kept.query_row(WORD, [], |row| row.get(0)).unwrap();
    assert_eq!(there, word);
}

/// A database can be older than its word.
#[tokio::test]
async fn a_word_that_is_missing_is_made_and_a_wrong_one_is_refused() {
    let s = Server::new();
    let word = s.store.word_for_names().unwrap();
    let set = |sql: &str| {
        let conn = rusqlite::Connection::open(s.file("nonlinear.db")).unwrap();
        conn.execute_batch(sql).unwrap();
    };
    set("UPDATE settings SET key = 'before' WHERE key = 'safe.word'");
    let new = s.store.word_for_names().unwrap();
    assert!(new.len() == 32 && new != word, "{new}");
    assert_eq!(s.store.word_for_names().unwrap(), new);

    for wrong in [
        "",
        "0123",
        &"g".repeat(32),
        &"A".repeat(32),
        &"0".repeat(33),
    ] {
        set(&format!(
            "UPDATE settings SET value = '{wrong}' WHERE key = 'safe.word'"
        ));
        let words = s.store.word_for_names().unwrap_err().to_string();
        let to_do = words.contains("stop Nonlinear") && words.contains("backup");
        assert!(to_do, "{words}");
    }
}

/// Looks for a key in all that is left behind: the log, every file, and what is printed.
#[tokio::test]
async fn a_key_is_in_no_log_error_file_or_debug_print() {
    let marker = "a-key-that-nobody-has-7c1f";
    let name = "the-name-of-that-key";
    let s = Server::new();
    let safe = safe_for(&s.store, &s.lines.log()).unwrap();
    // Before anything is put in: a real one would keep it in the owner's Keychain.
    assert_eq!(format!("{safe:?}"), "InMemory");
    safe.put(name, &Secret::new(marker.into())).unwrap();
    s.issue("Something that is written down").await;
    s.lines.log().line(format!("{safe:?} {safe:#?}"));
    let errors = [
        NoSafe::Refused,
        NoSafe::CantAsk,
        NoSafe::NeedsAnswer,
        NoSafe::DarkWake,
        NoSafe::Silent,
        NoSafe::NotThere,
        NoSafe::Failed(Some(-1)),
    ];
    for error in errors {
        s.lines.log().line(format!("{error} {error:?}"));
    }
    s.store.back_up().unwrap();

    let in_other_forms = [
        marker.to_owned(),
        name.to_owned(),
        hex(marker.as_bytes()),
        // The same in Base64.
        "YS1rZXktdGhhdC1ub2JvZHktaGFzLTdjMWY=".into(),
        format!("{:?}", marker.as_bytes()),
    ];
    let log = s.lines.all().join("\n");
    assert!(
        log.contains("InMemory") && log.contains("Keychain"),
        "{log}"
    );
    let mut looked_at = 0;
    let mut look = |bytes: &[u8], at: &str| {
        looked_at += 1;
        for form in &in_other_forms {
            let there = bytes
                .windows(form.len())
                .any(|some| some == form.as_bytes());
            assert!(!there, "{form} is in {at}");
        }
    };
    look(log.as_bytes(), "the log");
    every_file(s.dir.path(), &mut look);
    // The database, its log and the backup at least.
    assert!(looked_at > 3, "{looked_at}");
}

fn every_file(folder: &Path, look: &mut impl FnMut(&[u8], &str)) {
    for entry in fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            every_file(&path, look);
        } else if path.is_file() {
            look(&fs::read(&path).unwrap(), &path.to_string_lossy());
        }
    }
}
