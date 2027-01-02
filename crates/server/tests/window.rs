//! The window's door: who gets through it, and what the window may have done on the Mac.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs::{self, Permissions};
use std::io::{BufReader, Write};
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
#[cfg(target_os = "macos")]
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use common::open::{Line, Open, files_in, got, holds, names, open, until, until_it_answers};
use common::window_ops::{all_calls, call_name, window_ops};
use nonlinear_core::{
    Found, GoingBack, Home, Kept, LastLog, Store, SystemClock, ToTell, restore_into,
};

use nonlinear_server::{
    Answers, App, AskFor, AskedOfMac, Desk, MacNotice, NotTyped, Opened, Secret, Settings, StandIn,
    Told, Window,
};
use nonlinear_wire::{AiProgram, ChatOp, CopyKind, MacShows, SignInTo, WindowOp};
use serde_json::{Value, json};
use tempfile::TempDir;

const OTHER_PAGE: &str = "Nonlinear doesn't answer web pages other than its own";
const ONLY_THE_WINDOW: &str = "Only Nonlinear's own window can do this.";

// ---- The key ----

#[test]
fn the_windows_key_is_in_no_file_no_log_and_no_answer() {
    let mut settings = String::new();
    let s = Open::with(|given| settings = format!("{given:?}"));
    let id = s.issue("one");
    s.attach(&id, "a.txt", b"some text");
    assert_eq!(s.key.len(), 47);
    assert!(s.key.starts_with("nlw_"));
    let mut said = vec![settings];
    // Everything it can do, and everything that goes wrong.
    for op in window_ops("word") {
        said.push(s.asks(&serde_json::to_value(op).unwrap()).all());
    }
    for op in [
        json!("whoami"),
        json!("nonsense"),
        json!({ "view": { "id": "TST-9" } }),
        json!({ "owner": "back_up_now" }),
        json!({ "window": { "open_link": { "url": s.key } } }),
        json!({ "window": { "new_window": { "address": s.key } } }),
        json!({ "window": { "keep_lately": { "address": s.key } } }),
    ] {
        said.push(s.window(&op).all());
    }
    for line in [
        "GET /",
        "GET /v1/nothing",
        "GET /v1/changes?at=x",
        "PUT /v1/call",
    ] {
        said.push(s.page_sends(line, b"").all());
    }
    // A key that is nearly right, and one that is sent in the wrong way.
    let nearly = format!("Bearer {}x", s.key);
    said.push(
        s.send("GET /v1/blobs/00", &[("Authorization", &nearly)], b"")
            .all(),
    );
    said.push(
        s.send("GET /v1/blobs/00", &[("Authorization", &s.key)], b"")
            .all(),
    );
    let mut following = s.follow(0);
    said.push(format!("{} {:?}", following.head.all(), following.next()));

    // Also what only starts like it: it is as good as the whole one, to somebody who has
    // time.
    let start = &s.key[..20];
    for said in &said {
        assert!(!said.contains(start), "{said}");
    }
    let lines = s.lines.all();
    assert!(lines.len() > 20);
    assert!(!lines.join("\n").contains(start));
    let all = files_in(s.dir.path());
    assert!(all.iter().any(|(path, _)| path.ends_with("nonlinear.db")));
    for (path, bytes) in all {
        assert!(!holds(&bytes, start), "{}", path.display());
        assert!(!path.to_string_lossy().contains(start));
    }
}

#[test]
fn each_window_that_is_made_has_a_key_of_its_own() {
    let new = || Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    assert_ne!(new().key, new().key);
}

#[test]
fn a_key_that_nonlinear_did_not_make_starts_nothing() {
    let long = "a".repeat(43);
    let odd = format!("nlw_{}\n", "a".repeat(42));
    for (key, starts) in [
        ("", false),
        ("nlw_", false),
        ("nlw_short", false),
        (&format!("nlo_{long}"), false),
        (&format!("nlw_{long}a"), false),
        (&odd, false),
        (&format!("nlw_{long}"), true),
    ] {
        let dir = TempDir::new().unwrap();
        let home = Home::open(dir.path()).unwrap();
        let store = Store::open(home, Arc::new(SystemClock)).unwrap();
        let mut window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
        window.key = key.into();
        let settings = Settings {
            window: Some(window),
            ..Settings::default()
        };
        let app = App::new(Arc::new(store), 1, settings);
        assert_eq!(app.is_ok(), starts, "{key:?}");
        if let Err(why) = app {
            let why = why.to_string();
            assert!(why.contains("isn't one that Nonlinear has made"), "{why}");
        }
    }
}

#[test]
fn only_a_test_copy_has_a_key_of_the_owners_in_a_file() {
    let day = 24 * 60 * 60_000;
    for (copy, has) in [
        (CopyKind::Test, true),
        (CopyKind::Everyday, false),
        (CopyKind::Backup { of: day }, false),
        (
            CopyKind::Practice {
                since: day,
                filled: nonlinear_wire::PracticeFrom::Linear,
            },
            false,
        ),
    ] {
        // One that lies there from before opens nothing either.
        let dir = open().leave();
        let old = fs::read_to_string(dir.path().join("data/owner.key")).unwrap();
        let s = Open::on(dir, copy, |_| ());
        let expected = if has { 200 } else { 401 };
        assert_eq!(s.call(&old, &json!("whoami")).status, expected, "{copy:?}");
        assert_eq!(s.window(&json!("whoami")).status, 200, "{copy:?}");
        let new = Open::of(copy, |_| ());
        assert_eq!(new.store.dir().join("owner.key").exists(), has, "{copy:?}");
        assert_eq!(new.asks(&json!("basics")).ok()["copy"], json!(copy));
    }
}

#[test]
fn a_backup_that_is_looked_into_gets_no_keys() {
    let s = open();
    let (reader, crew) = (s.reader_key(), s.crew_key());
    s.clock.advance(61_000);
    let backup = s.store.back_up().unwrap();
    let dir = s.leave();
    let home = dir.path().join("back");
    restore_into(Path::new(&backup.dir), &home).unwrap();
    let desk = Arc::new(StandIn::default());
    let copy = CopyKind::Backup { of: 1 };
    let mut s = Open::at(dir, "back", copy, desk.clone(), desk, |_| ());
    let keys = ["owner.key", "read.key", "keys.json"];
    for file in keys {
        assert!(!home.join(file).exists(), "{file}");
    }
    assert_eq!(s.asks(&json!("basics")).ok()["copy"], json!(copy));
    s.stop();
    for file in keys {
        assert!(!home.join(file).exists(), "{file}");
    }

    // Any that lie there stay as they are, and the one that may only look opens nothing.
    let before = [
        ("read.key", reader.as_str()),
        ("keys.json", "not even JSON"),
        // What a server that was stopped hard has left. Anywhere else the next start takes it
        // away.
        (".keys.json-aB3dE6", "half of the ke"),
    ];
    for (file, words) in before {
        fs::write(home.join(file), words).unwrap();
    }
    let desk = Arc::new(StandIn::default());
    let s = Open::at(s.leave(), "back", copy, desk.clone(), desk, |_| ());
    assert_eq!(s.call(&reader, &json!("whoami")).status, 401);
    // Nor an agent's, though the database there knows it: a backup is for the owner alone.
    assert_eq!(s.call(&crew, &json!("whoami")).status, 401);
    for (file, words) in before {
        assert_eq!(fs::read_to_string(home.join(file)).unwrap(), words);
    }
}

/// A backup and a copy of it to look into, as the app makes one: in the folder `back`, which
/// is only there for that.
fn a_copy_to_look_into() -> (TempDir, PathBuf) {
    let s = open();
    s.clock.advance(61_000);
    // The next server begins at another time than the one that this leaves. SQLite writes
    // nothing if a value stays the same.
    s.issue("one");
    let backup = s.store.back_up().unwrap();
    let dir = s.leave();
    let back = dir.path().join("back");
    restore_into(Path::new(&backup.dir), &back).unwrap();
    assert_eq!(names_in(&back), ["nonlinear.db"]);
    (dir, back)
}

fn names_in(folder: &Path) -> Vec<String> {
    let all = fs::read_dir(folder).unwrap();
    let mut all: Vec<_> = all
        .map(|one| one.unwrap().file_name().into_string().unwrap())
        .collect();
    all.sort();
    all
}

/// Opened as this kind of copy, with time for many rounds of the regular jobs.
fn opened_for_a_while(dir: TempDir, copy: CopyKind) -> Open {
    let desk = Arc::new(StandIn::default());
    let s = Open::at(dir, "back", copy, desk.clone(), desk, |settings| {
        settings.every = Duration::from_millis(20);
    });
    thread::sleep(Duration::from_millis(500));
    s
}

/// Whatever is saved is in the log first. A start saves that it is there, before anything
/// says so, and so does each round.
#[test]
fn a_backup_that_is_looked_into_gets_no_sign_of_life() {
    let [(dir, back), (other_dir, other)] = [(); 2].map(|()| a_copy_to_look_into());
    let log = |of: &Path| fs::metadata(of.join("nonlinear.db-wal")).unwrap().len();
    let s = opened_for_a_while(dir, CopyKind::Backup { of: 1 });
    // The same copy as another kind, so that it is the kind that decides. The backup has been
    // open for all of the time that this one needs, however busy the Mac is.
    let test = opened_for_a_while(other_dir, CopyKind::Test);
    until("a sign of life in the other copy", || log(&other) > 0);
    assert_eq!(log(&back), 0);
    test.leave();
    s.leave();
}

/// As when the data folder that the backup is from had something to tell. It isn't about this
/// one, and nobody could close a notice in here.
#[test]
fn nothing_is_told_or_forgotten_in_a_backup_that_is_looked_into() {
    let missing = ToTell {
        log: LastLog::Gone,
        copy: Kept::No,
        at: 5,
    };
    let missing = serde_json::to_string(&[missing]).unwrap();
    let [(dir, back), (other_dir, other)] = [(); 2].map(|()| {
        let (dir, back) = a_copy_to_look_into();
        fs::create_dir(back.join("before-start")).unwrap();
        fs::write(back.join("before-start/to-tell.json"), &missing).unwrap();
        (dir, back)
    });
    // How often it was told, whether the log has it too, and what is still to be told.
    let found = |s: &Open, back: &Path| {
        let told = "SELECT count(*) FROM asks WHERE question LIKE '%work may be missing%'";
        let told = common::one::<i64>(&s.store, told);
        let mut lines = s.lines.all().into_iter();
        let said = lines.any(|line| line.contains("may be missing"));
        let left = names_in(&back.join("before-start")).len();
        let note = fs::read_to_string(back.join("before-start/to-tell.json"));
        (told, said, left, note.ok())
    };
    let s = opened_for_a_while(dir, CopyKind::Backup { of: 1 });
    // The same copy as another kind tells it, and forgets it then. The backup has been open for
    // all of the time that this takes, however busy the Mac is.
    let test = opened_for_a_while(other_dir, CopyKind::Test);
    until("the other copy to tell it", || {
        found(&test, &other) == (1, true, 0, None)
    });
    assert_eq!(found(&s, &back), (0, false, 1, Some(missing)));
    test.leave();
    s.leave();
}

/// Only the owner can look into a backup. The assignment stays unheard there.
#[test]
fn what_an_agent_is_told_isnt_noted_in_a_backup_that_is_looked_into() {
    // The same copy as another kind, so that it is the kind that decides.
    for (copy, only_looks) in [(CopyKind::Backup { of: 1 }, true), (CopyKind::Test, false)] {
        let s = open();
        let key = s.crew_key();
        let on = json!({ "sign_on": { "hooked": false, "wrapped": false, "take_over": false } });
        assert_eq!(s.call(&key, &on).status, 200);
        let id = s.issue("one");
        s.store
            .end_claim(&nonlinear_core::testing::owner_ctx(), &id, Some(1), None)
            .unwrap();
        s.clock.advance(61_000);
        let backup = s.store.back_up().unwrap();
        let dir = s.leave();
        let back = dir.path().join("back");
        restore_into(Path::new(&backup.dir), &back).unwrap();

        let desk = Arc::new(StandIn::default());
        let s = Open::at(dir, "back", copy, desk.clone(), desk, |_| ());
        // One that isn't only looked into makes its keys anew.
        let key = if only_looks { key } else { s.crew_key() };
        if !only_looks {
            // What was open in the backup has ended there, so it is given something new.
            assert_eq!(s.call(&key, &on).status, 200);
            let id = s.issue("two");
            s.store
                .end_claim(&nonlinear_core::testing::owner_ctx(), &id, Some(1), None)
                .unwrap();
        }
        let answer = s.call(&key, &json!("whoami"));
        if only_looks {
            answer.refused(401);
        } else {
            let words = answer.all();
            assert!(words.contains("The owner gave you"), "{words}");
        }
        let noted = common::one::<i64>(&s.store, "SELECT max(given) FROM claims");
        assert_eq!(noted, if only_looks { 0 } else { 2 }, "{copy:?}");
        s.leave();
    }
}

/// The start looks before anybody can say what kind of copy it is. But a copy that was made to
/// look into has no log and no `server.json`, so there is nothing to look at and to keep.
#[test]
fn a_backup_that_is_looked_into_is_never_copied_before_the_start() {
    let (dir, back) = a_copy_to_look_into();
    let mut s = opened_for_a_while(dir, CopyKind::Backup { of: 1 });
    assert_eq!(*s.store.found(), Found::default());
    assert!(!back.join("before-start").exists());
    s.stop();
    let _dir = s.leave();
    assert_eq!(names_in(&back), ["nonlinear.db", "nonlinear.lock"]);
}

#[test]
fn an_agents_key_gets_no_window_op() {
    let s = open();
    let id = s.issue("one");
    s.attach(&id, "a.txt", b"some text");
    let before = common::one::<i64>(&s.store, "SELECT count(*) FROM events");
    let (mut not_tried, mut of_chats) = (all_calls::<WindowOp>(), all_calls::<ChatOp>());
    not_tried.remove("chats");
    for op in window_ops("word") {
        match &op {
            WindowOp::Chats(op) => of_chats.remove(&call_name(op)),
            op => not_tried.remove(&call_name(op)),
        };
        let op = json!({ "window": op });
        // Not even the owner's key, which lies in a file of this test copy.
        for key in [s.crew_key(), s.owner_key(), s.reader_key()] {
            let why = s.call(&key, &op).refused(403);
            assert!(why.starts_with(ONLY_THE_WINDOW), "{op}: {why}");
        }
        s.call("nlw_wrong", &op).refused(401);
    }
    let after = common::one::<i64>(&s.store, "SELECT count(*) FROM events");
    assert_eq!(after, before);
    assert!(
        not_tried.is_empty() && of_chats.is_empty(),
        "{not_tried:?} {of_chats:?}"
    );
    assert_eq!(s.desk.asked(), []);
}

// ---- Who gets through ----

/// Every address there is, and some at which there is nothing.
const ADDRESSES: [&str; 15] = [
    "GET /v1/health",
    "POST /v1/call",
    "PUT /v1/blobs",
    "GET /v1/blobs/00",
    "GET /v1/blobs/chat",
    "GET /v1/changes?at=0",
    "GET /v1/words?chats=1",
    "GET /",
    "GET /issues/TST-1",
    "GET /assets/index.js",
    "GET /v1/nothing",
    "GET /v1",
    "GET /favicon.ico",
    "GET /../nonlinear.db",
    "OPTIONS /v1/call",
];

/// What an address gives to whom. There is one line for each address and each way of
/// asking, and nothing is worked out: this is the door's table, written a second time.
///
/// The five are nobody, the window, the owner's key, the key that may only look, and an
/// agent's.
#[rustfmt::skip]
const MAY: [(&str, &str, [u16; 5]); 45] = [
    // A program, which says nothing about a page.
    ("GET /v1/health",       "program", [200, 200, 200, 200, 200]),
    ("POST /v1/call",        "program", [401, 200, 200, 200, 200]),
    ("PUT /v1/blobs",        "program", [401, 200, 200, 403, 200]),
    ("GET /v1/blobs/00",     "program", [401, 400, 400, 400, 400]),
    ("GET /v1/blobs/chat",   "program", [401, 200, 404, 404, 404]),
    ("GET /v1/changes?at=0", "program", [401, 200, 403, 403, 403]),
    ("GET /v1/words?chats=1", "program", [401, 200, 403, 403, 403]),
    ("GET /",                "program", [200, 200, 200, 200, 200]),
    ("GET /issues/TST-1",    "program", [200, 200, 200, 200, 200]),
    ("GET /assets/index.js", "program", [404, 404, 404, 404, 404]),
    ("GET /v1/nothing",      "program", [401, 404, 404, 404, 404]),
    ("GET /v1",              "program", [401, 404, 404, 404, 404]),
    ("GET /favicon.ico",     "program", [404, 404, 404, 404, 404]),
    ("GET /../nonlinear.db", "program", [404, 404, 404, 404, 404]),
    ("OPTIONS /v1/call",     "program", [401, 405, 405, 405, 405]),
    // Our own page.
    ("GET /v1/health",       "ours",    [403, 403, 403, 403, 403]),
    ("POST /v1/call",        "ours",    [401, 200, 403, 403, 403]),
    ("PUT /v1/blobs",        "ours",    [401, 200, 403, 403, 403]),
    ("GET /v1/blobs/00",     "ours",    [401, 400, 403, 403, 403]),
    ("GET /v1/blobs/chat",   "ours", [401, 200, 403, 403, 403]),
    ("GET /v1/changes?at=0", "ours",    [401, 200, 403, 403, 403]),
    ("GET /v1/words?chats=1", "ours",    [401, 200, 403, 403, 403]),
    ("GET /",                "ours",    [200, 200, 200, 200, 200]),
    ("GET /issues/TST-1",    "ours",    [200, 200, 200, 200, 200]),
    ("GET /assets/index.js", "ours",    [404, 404, 404, 404, 404]),
    ("GET /v1/nothing",      "ours",    [401, 404, 403, 403, 403]),
    ("GET /v1",              "ours",    [401, 404, 403, 403, 403]),
    ("GET /favicon.ico",     "ours",    [404, 404, 404, 404, 404]),
    ("GET /../nonlinear.db", "ours",    [404, 404, 404, 404, 404]),
    ("OPTIONS /v1/call",     "ours",    [401, 405, 403, 403, 403]),
    // Somebody who typed the address, or the app that opens the page.
    ("GET /v1/health",       "typed",   [403, 403, 403, 403, 403]),
    ("POST /v1/call",        "typed",   [403, 403, 403, 403, 403]),
    ("PUT /v1/blobs",        "typed",   [403, 403, 403, 403, 403]),
    ("GET /v1/blobs/00",     "typed",   [403, 403, 403, 403, 403]),
    ("GET /v1/blobs/chat",   "typed", [403, 403, 403, 403, 403]),
    ("GET /v1/changes?at=0", "typed",   [403, 403, 403, 403, 403]),
    ("GET /v1/words?chats=1", "typed",   [403, 403, 403, 403, 403]),
    ("GET /",                "typed",   [200, 200, 200, 200, 200]),
    ("GET /issues/TST-1",    "typed",   [200, 200, 200, 200, 200]),
    ("GET /assets/index.js", "typed",   [404, 404, 404, 404, 404]),
    ("GET /v1/nothing",      "typed",   [403, 403, 403, 403, 403]),
    ("GET /v1",              "typed",   [403, 403, 403, 403, 403]),
    ("GET /favicon.ico",     "typed",   [404, 404, 404, 404, 404]),
    ("GET /../nonlinear.db", "typed",   [404, 404, 404, 404, 404]),
    ("OPTIONS /v1/call",     "typed",   [403, 403, 403, 403, 403]),
];

/// Whether the page is in this program. If not, the page's address says how to get it.
const PAGE: u16 = if cfg!(feature = "pages") { 200 } else { 503 };

fn askers(s: &Open) -> [Option<String>; 5] {
    [
        None,
        Some(s.key.clone()),
        Some(s.owner_key()),
        Some(s.reader_key()),
        Some(s.crew_key()),
    ]
}

/// The status of a request that is as good as it can be: a call is one that anybody with a
/// key may make.
fn asked(
    on: &mut Line,
    s: &Open,
    line: &str,
    key: Option<&str>,
    more: &[(&str, &str)],
) -> (u16, String) {
    let key = key.map(|key| format!("Bearer {key}"));
    let mut headers = more.to_vec();
    if let Some(key) = &key {
        headers.push(("Authorization", key));
    }
    let body = match line {
        "POST /v1/call" => s.call_as_json(&json!("whoami")),
        "PUT /v1/blobs" => b"some text".to_vec(),
        _ => Vec::new(),
    };
    let got = on.send(line, &headers, &body);
    // Nothing that would let a browser show another page any of it.
    assert!(!got.headers.keys().any(|name| name.contains("allow")));
    (got.status, String::from_utf8_lossy(&got.body).into())
}

#[test]
fn every_asker_at_every_address_gets_what_the_table_says() {
    use nonlinear_core::testing::owner_ctx;
    use nonlinear_wire::{ChatPlace, NewChat, NewChatFile};
    let s = open();
    let (sha, _) = s.store.save_blob(&owner_ctx(), &b"private"[..]).unwrap();
    let path = format!("GET /v1/blobs/{sha}");
    let chat = s
        .store
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Account {
                    program: AiProgram::Claude,
                    account: None,
                },
                model: "1".into(),
            },
        )
        .unwrap();
    s.store
        .chat_say(
            &owner_ctx(),
            chat,
            "",
            &[NewChatFile {
                name: "one".into(),
                sha,
            }],
        )
        .unwrap();
    let on = &mut Line::to(&s);
    for address in ADDRESSES {
        let lines = MAY.iter().filter(|(line, _, _)| *line == address);
        assert_eq!(lines.count(), 3, "{address}");
    }
    let here = s.here();
    for (line, from, expected) in MAY {
        let line = if line == "GET /v1/blobs/chat" {
            &path
        } else {
            line
        };
        let ways: &[&[(&str, &str)]] = match from {
            "program" => &[&[]],
            "ours" => &[
                &[("Origin", &here), ("Sec-Fetch-Site", "same-origin")],
                &[("Sec-Fetch-Site", "same-origin")],
                &[("Origin", &here)],
            ],
            _ => &[&[("Sec-Fetch-Site", "none")]],
        };
        for way in ways {
            for (who, expected) in askers(&s).iter().zip(expected) {
                let expected = match (line, expected) {
                    ("GET /" | "GET /issues/TST-1", 200) => PAGE,
                    (_, expected) => expected,
                };
                let (status, said) = asked(on, &s, line, who.as_deref(), way);
                assert_eq!(status, expected, "{line} {way:?} {who:?}: {said}");
            }
        }
    }
}

#[test]
fn a_page_from_another_address_is_refused() {
    let s = open();
    let on = &mut Line::to(&s);
    let (here, port) = (s.here(), s.port);
    let other = format!("http://127.0.0.1:{}", port ^ 1);
    let by_name = format!("http://localhost:{port}");
    let safe = format!("https://127.0.0.1:{port}");
    let with_more = format!("{here}.example.com");
    let two = format!("{here}, https://example.com");
    let long = format!("{here}/");
    let mut ways: Vec<Vec<(&str, &str)>> = Vec::new();
    for origin in [
        "https://example.com",
        "null",
        "",
        "http://127.0.0.1",
        "file://",
        "tauri://localhost",
        "HTTP://127.0.0.1",
        &other,
        &by_name,
        &safe,
        &with_more,
        &two,
        &long,
    ] {
        ways.push(vec![("Origin", origin)]);
        // Two headers that don't agree are as good as a wrong one.
        ways.push(vec![("Origin", origin), ("Sec-Fetch-Site", "same-origin")]);
        ways.push(vec![("Origin", origin), ("Origin", &here)]);
        ways.push(vec![("Origin", &here), ("Origin", origin)]);
    }
    for site in [
        "cross-site",
        "same-site",
        "",
        "Same-Origin",
        "same-origin, none",
    ] {
        ways.push(vec![("Sec-Fetch-Site", site)]);
        ways.push(vec![("Origin", &here), ("Sec-Fetch-Site", site)]);
    }
    ways.push(vec![("Origin", &here), ("Sec-Fetch-Site", "none")]);
    ways.push(vec![
        ("Sec-Fetch-Site", "same-origin"),
        ("Sec-Fetch-Site", "same-origin"),
    ]);
    // Another page may have a browser fetch an address before anybody goes there. Chromium
    // says then that no page wanted it, but also who did, or that nobody has gone there yet.
    for more in [
        ("Referer", "https://example.com/"),
        ("Referer", ""),
        ("Sec-Purpose", "prefetch"),
        ("Sec-Purpose", "prefetch;prerender"),
    ] {
        ways.push(vec![("Sec-Fetch-Site", "none"), more]);
    }
    for line in ADDRESSES {
        for way in &ways {
            // The key makes no difference, and neither does the lack of one.
            for who in askers(&s) {
                let (status, said) = asked(on, &s, line, who.as_deref(), way);
                assert_eq!(status, 403, "{line} {way:?} {who:?}: {said}");
                assert!(said.contains(OTHER_PAGE), "{line} {way:?}: {said}");
            }
        }
    }
}

#[test]
fn a_borrowed_name_is_refused_everywhere() {
    let s = open();
    let on = &mut Line::to(&s);
    let port = s.port;
    let hosts = [
        "example.com".to_owned(),
        format!("example.com:{port}"),
        "127.0.0.1".to_owned(),
        format!("127.0.0.1:{}", port ^ 1),
        format!("127.0.0.1.example.com:{port}"),
        format!("127.1:{port}"),
        format!("2130706433:{port}"),
        format!("0.0.0.0:{port}"),
        format!("[::1]:{port}"),
        format!("localhost.:{port}"),
        format!("127.0.0.1:0{port}"),
        format!("me@127.0.0.1:{port}"),
        String::new(),
    ];
    let here = s.here();
    for line in ADDRESSES {
        for host in &hosts {
            for who in askers(&s) {
                let from: [&[(&str, &str)]; 3] = [
                    &[],
                    &[("Origin", &here)],
                    &[("Sec-Fetch-Site", "same-origin")],
                ];
                for more in from {
                    let way = [&[("Host", host.as_str())], more].concat();
                    let (status, said) = asked(on, &s, line, who.as_deref(), &way);
                    assert_eq!(status, 403, "{line} {way:?}: {said}");
                }
            }
        }
        // Two names are none.
        let ours = format!("127.0.0.1:{port}");
        let two = [("Host", ours.as_str()), ("Host", "example.com")];
        assert_eq!(asked(on, &s, line, Some(&s.key), &two).0, 403, "{line}");
    }
    // This Mac has a second name that programs may use. To a browser that is another
    // address than the page's.
    let second = format!("localhost:{port}");
    let program = [("Host", second.as_str())];
    assert_eq!(
        asked(on, &s, "POST /v1/call", Some(&s.key), &program).0,
        200
    );
    for from in [
        ("Sec-Fetch-Site", "same-origin"),
        ("Sec-Fetch-Site", "none"),
        ("Origin", &here),
        ("Origin", &format!("http://{second}")),
    ] {
        for line in ["GET /", "POST /v1/call"] {
            let way = [("Host", second.as_str()), from];
            let (status, said) = asked(on, &s, line, Some(&s.key), &way);
            assert_eq!(status, 403, "{line} {way:?}");
            assert!(said.contains(&here), "{said}");
        }
    }
}

#[test]
fn the_command_still_works_without_an_origin() {
    let s = open();
    let id = s.issue("one");
    let claim = json!({ "claim": { "id": id } });
    let here = s.here();
    for key in [s.crew_key(), s.owner_key(), s.reader_key()] {
        // Also not from our own page: that has a key of its own.
        for page in [
            ("Origin", here.as_str()),
            ("Origin", "https://example.com"),
            ("Sec-Fetch-Site", "same-origin"),
        ] {
            let bearer = format!("Bearer {key}");
            let headers = [("Authorization", bearer.as_str()), page];
            let got = s.send("POST /v1/call", &headers, &s.call_as_json(&claim));
            assert!(got.refused(403).contains(OTHER_PAGE));
        }
        assert_eq!(s.call(&key, &json!("whoami")).status, 200);
    }
    // An agent works from a folder that is there.
    let place = json!({ "program": "test", "folder": s.dir.path() });
    let mut call: Value = serde_json::from_slice(&s.call_as_json(&claim)).unwrap();
    call["place"] = place;
    let bearer = format!("Bearer {}", s.crew_key());
    let body = serde_json::to_vec(&call).unwrap();
    s.send("POST /v1/call", &[("Authorization", &bearer)], &body)
        .ok();
}

#[test]
fn a_page_whose_key_is_from_before_hears_what_to_do() {
    let dir = open().leave();
    let s = Open::on(dir, CopyKind::Test, |_| ());
    let old = format!("Bearer nlw_{}", "a".repeat(43));
    let headers = [
        ("Authorization", old.as_str()),
        ("Sec-Fetch-Site", "same-origin"),
    ];
    let got = s.send("POST /v1/call", &headers, &s.call_as_json(&json!("whoami")));
    let why = got.refused(401);
    // In that order: whoever closes it first loses what is only in it.
    let (copy, close) = (
        why.find("Copy your unsaved work"),
        why.find("close this window"),
    );
    assert!(copy.is_some() && copy < close, "{why}");
    assert!(why.contains("open a new one"), "{why}");
}

// ---- What the window sees ----

#[test]
fn whatever_the_window_is_told_names_the_newest_event() {
    let s = open();
    let id = s.issue("one");
    let line = |s: &Open| {
        let lines = s
            .asks(&json!({ "history": { "issue": null, "limit": 1 } }))
            .ok();
        let line = &lines[0];
        json!({ "event": line["event"], "at": line["at"], "what": line["what"] })
    };
    let first = line(&s);
    assert_eq!(
        first["event"],
        common::one::<i64>(&s.store, "SELECT max(id) FROM events")
    );
    // Whatever it asks, and what its stream says.
    assert_eq!(s.window(&json!("whoami")).json()["newest"], first);
    assert_eq!(s.asks(&json!("basics")).json()["newest"], first);
    let mut following = s.follow(0);
    assert_eq!(following.next().unwrap()["newest"], first);

    // The answer to a change names the event of that change already.
    let edit = json!({ "edit": [{ "what": { "issue": id }, "changes": [
        { "field": "title", "from": "one", "to": "another" },
    ] }] });
    let answer = s.window(&edit).json();
    let second = line(&s);
    assert_ne!(second, first);
    assert_eq!(second["what"], "issue.title");
    assert_eq!(answer["newest"], second);
    assert_eq!(following.next().unwrap()["newest"], second);

    // A program hears nothing of it, and what is refused doesn't say it.
    let program = s.call(&s.owner_key(), &json!("whoami")).json();
    assert_eq!(program.get("newest"), None);
    let refused = s.asks(&json!({ "history": { "issue": "TST-9", "limit": 5 } }));
    assert_eq!((refused.status, refused.json().get("newest")), (404, None));
}

#[test]
fn whatever_the_window_asks_for_says_in_which_life_of_the_server_that_is() {
    let s = open();
    let id = s.issue("one");
    let life = s.window(&json!("whoami")).json()["life"].clone();
    assert_eq!(life.as_str().unwrap().len(), 16);
    let newest: i64 = common::one(&s.store, "SELECT max(id) FROM events");

    let rows = s.asks(&json!({ "rows": { "current": { "team": null } } }));
    assert_eq!(rows.ok()["rows"][0]["id"], json!(id));
    let basics = s.asks(&json!("basics"));
    assert_eq!(basics.ok()["teams"][0]["prefix"], "TST");
    let changes = s.asks(&json!({ "changes_since": { "at": newest - 1 } }));
    assert_eq!(names(&changes.ok(), "issues"), [id.as_str()]);
    let message = s.follow(newest).next().unwrap();
    for with_at in [&rows.json(), &basics.json(), &changes.json(), &message] {
        assert_eq!(with_at["ok"]["at"], newest, "{with_at}");
        assert_eq!(with_at["life"], life, "{with_at}");
    }

    let history = s.asks(&json!({ "history": { "issue": id, "limit": 5 } }));
    assert_eq!(history.ok()[0]["issue"], json!(id));
    assert_eq!(history.json()["life"], life);
    // What is refused says it too. A program hears nothing of it.
    let refused = s.asks(&json!({ "history": { "issue": "TST-9", "limit": 5 } }));
    assert_eq!((refused.status, &refused.json()["life"]), (404, &life));
    let program = s.call(&s.owner_key(), &json!("whoami")).json();
    assert_eq!(program.get("life"), None);

    let pref = json!({ "set_pref": { "key": "list", "value": { "by": "priority" } } });
    s.asks(&pref).ok();
    assert_eq!(
        s.asks(&json!("basics")).ok()["prefs"]["list"]["by"],
        "priority"
    );
}

/// Two windows with the same draft: the one that doesn't know of the other's text is told
/// what is there, and nothing is written over.
#[test]
fn a_window_that_saves_a_draft_over_another_windows_text_is_told_what_is_there() {
    let s = open();
    let key = "draft.TST-1.comment";
    let set = |there: Value, text: &str| {
        let value = json!({ "from": "", "text": text });
        s.asks(&json!({ "set_draft": { "key": key, "there": there, "value": value } }))
    };
    assert_eq!(set(json!(null), "Begun in one window").status, 200);
    let refused = set(json!(null), "Begun in another");
    assert_eq!(refused.status, 409, "{}", refused.json());
    assert_eq!(
        refused.json()["message"],
        "The draft changed. Nothing was saved. Review the current value before deciding."
    );
    assert_eq!(
        refused.json()["detail"],
        json!({ "draft": key, "now": { "from": "", "text": "Begun in one window" } })
    );
    // It is told with the life of the server, as every answer to the window.
    assert!(refused.json()["life"].is_string(), "{}", refused.json());
    assert_eq!(
        set(json!("Begun in one window"), "Both of them").status,
        200
    );
    assert_eq!(
        s.asks(&json!("drafts")).ok()[0]["value"]["text"],
        "Both of them"
    );
    // Putting it away says which text is meant, and a no means that it stays.
    let away = |there: &str| {
        s.asks(&json!({ "set_draft": { "key": key, "there": there, "value": null } }))
    };
    assert_eq!(
        away("Begun in one window").json()["detail"]["now"]["text"],
        "Both of them"
    );
    assert_eq!(away("Both of them").status, 200);
    let late = set(json!("Both of them"), "Written on");
    assert_eq!(late.json()["detail"], json!({ "draft": key, "now": null }));
    // A draft isn't kept as a choice, where nobody would say what is there.
    let unasked = json!({ "set_pref": { "key": key, "value": { "from": "", "text": "x" } } });
    assert_eq!(s.asks(&unasked).status, 400);
}

#[test]
fn putting_away_a_moved_draft_checks_the_copy_in_the_same_step() {
    let s = open();
    let old = "draft.TST-1.comment";
    let new = "draft.OTH-1.comment";
    let save = |key: &str, text: &str| {
        s.asks(&json!({ "set_draft": {
            "key": key, "there": null, "value": { "from": "", "text": text }
        } }))
        .ok();
    };
    save(old, "Mine");
    let remove = |text: &str| {
        s.asks(&json!({ "set_draft": {
            "key": old, "there": "Mine", "value": null, "copied_to": [new, text]
        } }))
    };
    // The issue may have come back while the request was on its way.
    assert_eq!(remove("Mine").status, 409);
    save(new, "Theirs\n\nMine");
    assert_eq!(remove("Mine").status, 409);
    assert_eq!(s.asks(&json!("drafts")).ok().as_array().unwrap().len(), 2);
    remove("Theirs\n\nMine").ok();
    let drafts = s.asks(&json!("drafts")).ok();
    assert_eq!(drafts.as_array().unwrap().len(), 1);
    assert_eq!(drafts[0]["key"], new);
}

#[test]
fn a_number_from_before_a_backup_came_back_is_known_by_its_life() {
    let s = open();
    let first = s.issue("one");
    s.clock.advance(61_000);
    let backup = s.store.back_up().unwrap();
    // After this the page has seen an event that the backup doesn't have.
    let second = s.issue("two");
    // And some more: Nonlinear itself notes a few things after a backup came back.
    for _ in 0..10 {
        s.issue("two");
    }
    let seen = s.follow(0).next().unwrap();
    let at = seen["ok"]["at"].as_i64().unwrap();
    let dir = s.leave();

    let home = dir.path().join("back");
    restore_into(Path::new(&backup.dir), &home).unwrap();
    let desk = Arc::new(StandIn::default());
    let s = Open::at(dir, "back", CopyKind::Test, desk.clone(), desk, |_| ());
    // Other things happen now, under the same numbers.
    s.issue("another one");
    while common::one::<i64>(&s.store, "SELECT max(id) FROM events") < at + 1 {
        s.issue("another one");
    }
    let title = s.window(&json!({ "view": { "id": second } })).ok()["title"].clone();
    assert_eq!(title, "another one");

    // The number alone looks as if nothing was wrong.
    let changes = s.asks(&json!({ "changes_since": { "at": at } }));
    assert_eq!(changes.ok()["too_many"], false);
    assert!(!names(&changes.ok(), "issues").contains(&first));
    let message = s.follow(at).next().unwrap();
    for answer in [changes.json(), message, s.asks(&json!("basics")).json()] {
        assert!(answer["life"].is_string());
        assert_ne!(answer["life"], seen["life"], "{answer}");
    }
}

// ---- What only the Mac can do ----

fn link(url: &str) -> Value {
    json!({ "open_link": { "url": url } })
}

#[test]
fn a_link_that_isnt_http_is_not_opened() {
    let s = open();
    let long = format!("https://example.com/{}", "a".repeat(2048));
    for url in [
        "file:///Applications/Calculator.app",
        "javascript:alert(1)",
        "x-apple.systempreferences:com.apple.preference.security",
        "x-apple-helpbasic://example.com",
        "data:text/html,<script>1</script>",
        "smb://example.com/share",
        "ssh://example.com",
        "mailto:somebody@example.com",
        "//example.com",
        "example.com",
        "https:example.com",
        "https://",
        "https:///etc/passwd",
        "http:/example.com",
        "/etc/passwd",
        "-a Calculator",
        "",
        " https://example.com",
        "https://example.com/a b",
        "https://example.com\nfile:///etc",
        "https://example.com\r\n",
        "https://example.com\0",
        "https://example.com/\"; open -a Calculator; \"",
        "https://example.com/`id`",
        "https://example.com/a\"b",
        "https://example.com/a\\b",
        "https://example.com/<b>",
        "https://example.com/?a=\"b\"",
        "https://example.com/?a=<b>",
        "https://example.com\\@example.org",
        "https://example.com\\?a",
        "https://example.com`?a",
        "https://example.com@example.org/",
        "https://me:secret@example.org/",
        "https://ex\u{e4}mple.com",
        "https://example.com/\u{202e}gpj",
        "httpsx://example.com",
        "view-source:https://example.com",
    ] {
        let why = s.asks(&link(url)).refused(400);
        assert!(why.contains("http:// or https://"), "{url}: {why}");
    }
    let why = s.asks(&link(&long)).refused(400);
    assert!(why.contains("too long") && why.contains("2048"), "{why}");
    assert_eq!(s.desk.asked(), []);

    for url in [
        "https://example.com",
        "http://example.com/a?b=c&d=%20#e",
        "HTTPS://Example.com/A",
        "https://example.com:8443/a/../b",
        "http://127.0.0.1:3000/",
        "https://example.com/(a)_b;c=1,2!$'*+~",
    ] {
        assert_eq!(s.asks(&link(url)).ok(), Value::Null, "{url}");
        let url = url.to_owned();
        assert_eq!(s.desk.asked().last(), Some(&AskedOfMac::OpenLink { url }));
    }
    // Two signs stay as they are in what a browser gives behind the first "?" or "#". They
    // are written there in the way that everybody reads the same.
    for (url, opened) in [
        (
            r"https://example.com/?q=\d+`x`",
            "https://example.com/?q=%5Cd+%60x%60",
        ),
        (
            r"https://example.com/a?b#c\d",
            "https://example.com/a?b#c%5Cd",
        ),
        (r"https://example.com#\", "https://example.com#%5C"),
    ] {
        s.asks(&link(url)).ok();
        let url = opened.to_owned();
        assert_eq!(s.desk.asked().last(), Some(&AskedOfMac::OpenLink { url }));
    }
}

#[test]
fn a_new_window_shows_only_our_own_page() {
    use nonlinear_core::testing::owner_ctx;
    let mut quick = String::new();
    let s = Open::with(|settings| quick = settings.window.as_ref().unwrap().quick_key.clone());
    assert!(quick != s.key);
    let font = include_bytes!("../../../web/fonts/lexend/Lexend.ttf");
    let (sha, _) = s.store.save_blob(&owner_ctx(), &font[..]).unwrap();
    let auth = format!("Bearer {quick}");
    let fetch = |query: &str| {
        s.send(
            &format!("GET /v1/blobs/{sha}{query}"),
            &[("Authorization", &auth)],
            b"",
        )
    };
    fetch("").refused(403);
    s.store.add_font(&owner_ctx(), &sha, "Lexend.ttf").unwrap();
    assert_eq!(fetch("").status, 200);
    fetch("?as_it_is=1").refused(403);
    s.asks(&json!({"set_pref":{"key":"list", "value":"private"}}))
        .ok();
    let basics = s.call(&quick, &json!({"window":"basics"})).ok();
    assert!(basics["prefs"].get("list").is_none());
    for key in ["draft.TST-1.comment", "draft.new-other.title"] {
        s.asks(
            &json!({"set_draft":{"key":key, "there":null, "value":{"from":"", "text":"Private"}}}),
        )
        .ok();
    }
    s.call(
        &quick,
        &json!({"window":{"set_draft":{
            "key":"draft.new-quick-1.title", "there":null, "value":{"from":"", "text":"Keep this"}
        }}}),
    )
    .ok();
    let drafts = s.call(&quick, &json!({"window":"drafts"})).ok();
    assert_eq!(drafts.as_array().unwrap().len(), 1);
    assert_eq!(drafts[0]["value"]["text"], "Keep this");
    let body = s.call_as_json(&json!({"owner":{"file_issue":{
        "issue":{"title":"Keep this", "priority":2}
    }}}));
    let request = &serde_json::from_slice::<Value>(&body).unwrap()["request_id"];
    let filed = s
        .send("POST /v1/call", &[("Authorization", &auth)], &body)
        .ok();
    assert_eq!(filed["id"], "TST-1");
    let made = s
        .call(
            &quick,
            &json!({"window":{"made_by":{"requests":[request]}}}),
        )
        .ok();
    assert_eq!(made[0]["now"], "there");
    let rows = s
        .call(
            &quick,
            &json!({"window":{"rows":{"current":{"team":null}}}}),
        )
        .ok();
    assert_eq!(rows["rows"], json!([]));
    let changes = s
        .call(&quick, &json!({"window":{"changes_since":{"at":0}}}))
        .ok();
    assert_eq!(changes["drafts"], json!([]));
    assert_eq!(changes["issues"], json!([]));
    for op in [
        json!("mac_shows"),
        json!({"drafts_named":{"keys":["draft.TST-1.comment"]}}),
        json!({"set_draft":{"key":"draft.new-other.title", "there":null, "value":null}}),
        json!({"set_pref":{"key":"quick.open", "value":"other"}}),
        json!({"rows":{"these":["TST-1"]}}),
        json!({"quick":"off"}),
        json!({"set_pref":{"key":"new.open", "value":"1"}}),
        json!({"new_window":{"address":"/"}}),
    ] {
        s.call(&quick, &json!({"window":op})).refused(403);
    }
    for address in [
        "https://example.com",
        "//example.com",
        "/\\example.com",
        "\\\\example.com",
        "/a//b",
        "@example.com",
        ".example.com",
        "",
        "issues",
        "/a.html",
        "/..",
        "/a/../b",
        "/%2e%2e/b",
        "/a%2Fb",
        "/a%00",
        "/a%",
        "/a b",
        "/a\nb",
        "/v1/call",
        "/v1",
        "/v1/changes?at=0",
        "/assets/index.js",
        "/assets/index",
        "javascript:alert(1)",
        "/a#\\",
        "/a?b=\u{e4}",
    ] {
        let why = s
            .asks(&json!({ "new_window": { "address": address } }))
            .refused(400);
        assert!(
            why.contains("only show Nonlinear pages"),
            "{address}: {why}"
        );
    }
    assert_eq!(s.desk.asked(), []);
    for address in [
        "/",
        "/issues/TST-1",
        "/board/TST?by=owner#top",
        "/a/%C3%A4%20b",
    ] {
        s.asks(&json!({ "new_window": { "address": address } }))
            .ok();
        let address = address.to_owned();
        assert_eq!(
            s.desk.asked().last(),
            Some(&AskedOfMac::NewWindow { address })
        );
    }
}

/// What each kind of file begins with, that would be fine under its own name.
const PICTURE: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR";
const SCRIPT: &[u8] = b"#!/bin/sh\ntouch /tmp/gone\n";
const ARCHIVE: &[u8] = b"PK\x03\x04\x14\0\0\0\0\0run.command#!/bin/sh";
const IMAGE: &[u8] = b"x\x01s\r\x62\x62\x60koly";
const LETTERS: &[u8] = b"Some plain words.\n";

fn on_file(what: &str, id: i64) -> Value {
    json!({ what: { "id": id } })
}

#[test]
fn a_file_that_would_run_is_not_opened() {
    let s = open();
    let issue = s.issue("one");
    let link = b"<plist><dict><key>URL</key><string>file:///x</string></dict></plist>";
    let page = b"<script>fetch('http://example.com')</script>";
    let files: &[(&str, &[u8])] = &[
        ("run.command", SCRIPT),
        ("run.command", LETTERS),
        ("run.tool", SCRIPT),
        ("run.sh", SCRIPT),
        ("run", SCRIPT),
        ("run", b"\xcf\xfa\xed\xfe\x0c\0\0\x01"),
        ("words", LETTERS),
        ("Thing.app", LETTERS),
        ("Settings.terminal", link),
        ("Setup.pkg", b"xar!\0\x1c"),
        ("Setup.mpkg", b"xar!\0\x1c"),
        ("Do it.scpt", b"FasdUAS 1.101.10"),
        ("Do it.applescript", LETTERS),
        ("Do it.workflow", LETTERS),
        ("Do it.shortcut", b"AEA1"),
        ("Go.webloc", link),
        ("Go.url", b"[InternetShortcut]\nURL=file:///x"),
        ("Go.inetloc", link),
        ("Go.fileloc", link),
        ("page.html", page),
        ("page.xhtml", page),
        ("drawing.svg", b"<svg onload='1'/>"),
        ("sums.csv", b"=cmd|' /C calc'!A0"),
        ("sums.xlsm", ARCHIVE),
        ("sums.xlsx", ARCHIVE),
        ("letter.docm", ARCHIVE),
        ("letter.doc", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
        ("letter.rtf", b"{\\rtf1"),
        ("program.py", LETTERS),
        ("program.jar", ARCHIVE),
        ("Look.qlgenerator", ARCHIVE),
        ("Look.prefPane", ARCHIVE),
        ("Me.mobileconfig", link),
        ("songs.m3u", b"#EXTM3U\nhttp://example.com"),
        ("Book.epub", ARCHIVE),
        // The same inside something else.
        ("all.zip", ARCHIVE),
        ("all.dmg", IMAGE),
        ("all.iso", IMAGE),
        ("all.tar", b"run.command\0\0"),
        ("all.tgz", b"\x1f\x8b\x08\0"),
        ("all.xip", b"xar!\0\x1c"),
        // Under a name that looks harmless.
        ("photo.png", SCRIPT),
        ("photo.png", ARCHIVE),
        ("photo.jpg", PICTURE),
        ("words.txt", SCRIPT),
        ("words.txt", b"\xef\xbb\xbf#!/bin/sh\n"),
        ("words.txt", b"a\0b"),
        ("words.txt", b"\xff\xfea\0"),
        ("words.pdf", LETTERS),
        ("film.mp4", SCRIPT),
        ("song.mp3", ARCHIVE),
        ("song.wav", b"RIFF\0\0\0\0AVI "),
        ("photo.png.command", PICTURE),
        ("photo.png.app", PICTURE),
        ("photo.png ", SCRIPT),
        ("photo.png.", PICTURE),
        ("photo\u{ff0e}png", PICTURE),
        (".png", PICTURE),
        (".txt", LETTERS),
        ("nothing.png", b""),
    ];
    for (at, (name, bytes)) in files.iter().enumerate() {
        // Each on an issue of its own, or the same name would be a new version.
        let issue = if at == 0 {
            issue.clone()
        } else {
            s.issue("one more")
        };
        let id = s.attach(&issue, name, bytes);
        let why = s.asks(&on_file("open_file", id)).refused(400);
        assert!(why.contains("Show in Finder"), "{name}: {why}");
    }
    assert_eq!(s.desk.asked(), []);

    // One that is fine, but marked as a program where it is kept.
    let id = s.attach(&issue, "fine.png", PICTURE);
    s.asks(&on_file("open_file", id)).ok();
    let sha = s.store.attached_file(id, None).unwrap().sha;
    let kept = s.store.blob_path(&sha).unwrap();
    fs::set_permissions(&kept, Permissions::from_mode(0o700)).unwrap();
    s.asks(&on_file("open_file", id)).refused(400);
    assert_eq!(s.desk.asked().len(), 1);

    // Every one of them can be shown.
    for id in 1..=i64::try_from(files.len()).unwrap() {
        s.asks(&on_file("show_in_finder", id)).ok();
    }
    assert_eq!(s.desk.asked().len(), 1 + files.len());
}

#[test]
fn a_file_that_isnt_there_is_not_asked_about() {
    let s = open();
    for what in ["open_file", "save_as", "show_in_finder"] {
        let why = s.asks(&on_file(what, 9)).refused(404);
        assert_eq!(why, "There is no file number 9.");
    }
    assert_eq!(s.desk.asked(), []);
}

#[test]
fn the_owner_chooses_folders_and_where_copies_go() {
    let s = open();
    let id = s.attach(&s.issue("one"), ".hidden:a.command", SCRIPT);
    let pick = json!({ "pick_folder": { "why": "Where should the second backup go?" } });
    // Closed again without an answer.
    assert_eq!(s.asks(&pick).ok(), Value::Null);
    assert_eq!(s.asks(&on_file("save_as", id)).ok(), Value::Null);
    let folder = s.dir.path().join("chosen");
    fs::create_dir(&folder).unwrap();
    s.desk.prepare(Answers {
        folder: Some(folder.clone()),
        ..Answers::default()
    });
    assert_eq!(s.asks(&pick).ok(), json!(folder));
    let to = folder.join("_hidden-a.command");
    assert_eq!(s.asks(&on_file("save_as", id)).ok(), json!(to));
    assert_eq!(fs::read(&to).unwrap(), SCRIPT);

    for why in ["", " ", "two\nlines", "hid\u{200b}den", &"a".repeat(201)] {
        let pick = json!({ "pick_folder": { "why": why } });
        s.asks(&pick).refused(400);
    }
    assert_eq!(s.desk.asked().len(), 4);

    let at_login = |on: Value| s.asks(&json!({ "at_login": { "on": on } })).ok();
    assert_eq!(at_login(Value::Null), false);
    assert_eq!(at_login(json!(true)), true);
    assert_eq!(at_login(Value::Null), true);

    // What goes wrong comes in the Mac's own words, and the log says only that it did.
    let fails = Some("The Mac said no to a secret name. Try again.".to_owned());
    s.desk.prepare(Answers {
        fails: fails.clone(),
        ..Answers::default()
    });
    for op in [
        link("https://example.com"),
        on_file("save_as", id),
        on_file("show_in_finder", id),
        json!({ "sign_in": { "to": "github" } }),
        json!({ "at_login": {} }),
        json!({ "new_window": { "address": "/" } }),
        json!("mac_shows"),
        json!("ask_for_notices"),
        json!("open_notice_settings"),
    ] {
        assert_eq!(Some(s.asks(&op).refused(502)), fails, "{op}");
    }
    assert!(!s.lines.all().join("\n").contains("secret name"));
}

/// It writes into a folder that somebody named, also when a page is tried in a browser.
#[test]
fn the_stand_in_writes_over_nothing_and_leaves_nothing_half_done() {
    let dir = TempDir::new().unwrap();
    let (folder, from) = (dir.path().join("chosen"), dir.path().join("from"));
    fs::create_dir_all(folder.join("folder")).unwrap();
    fs::write(&from, SCRIPT).unwrap();
    fs::write(folder.join("there.txt"), "the owner's own words").unwrap();
    let elsewhere = dir.path().join("elsewhere");
    symlink(&elsewhere, folder.join("link.txt")).unwrap();
    let desk = StandIn::default();
    desk.prepare(Answers {
        folder: Some(folder.clone()),
        ..Answers::default()
    });
    for name in ["there.txt", "folder", "link.txt"] {
        let why = desk.save_as(name, &from).unwrap_err();
        assert!(
            why.contains("already exists in that folder"),
            "{name}: {why}"
        );
        assert!(why.contains(name), "{why}");
    }
    let there = fs::read_to_string(folder.join("there.txt")).unwrap();
    assert_eq!(there, "the owner's own words");
    assert!(!elsewhere.exists());

    // Copying fails, and then marking.
    let new = folder.join("new.txt");
    desk.save_as("new.txt", &dir.path().join("gone"))
        .unwrap_err();
    assert!(!new.exists());
    // Only a Mac has ACLs that deny extended attributes on new files (`chmod +a`).
    #[cfg(target_os = "macos")]
    {
        let rule = "everyone deny writeextattr,file_inherit";
        let ruled = Command::new("/bin/chmod")
            .args(["+a", rule])
            .arg(&folder)
            .status();
        assert!(ruled.unwrap().success());
        let why = desk.save_as("new.txt", &from).unwrap_err();
        assert!(why.contains("couldn't be saved"), "{why}");
        assert!(!new.exists());
    }
}

/// Waits in every dialog, and in whatever else it is told to, until the test lets it go on.
struct Waiting {
    desk: Arc<StandIn>,
    go_on: Mutex<Receiver<()>>,
}

impl Waiting {
    fn wait(&self) {
        let _ = self.go_on.lock().unwrap().recv();
    }
}

impl Desk for Waiting {
    fn ask_secret(&self, words: &AskFor) -> Result<Secret, NotTyped> {
        self.desk.ask_secret(words)
    }
    fn pick_folder(&self, why: &str) -> Option<PathBuf> {
        let folder = self.desk.pick_folder(why);
        self.wait();
        folder
    }
    fn pick_file(&self, why: &str) -> Option<PathBuf> {
        self.desk.pick_file(why)
    }
    fn yes(&self, words: &str, button: &'static str) -> bool {
        self.desk.yes(words, button)
    }
    fn save_as(&self, name: &str, from: &Path) -> Result<Option<PathBuf>, String> {
        self.desk.save_as(name, from)
    }
    fn open_link(&self, url: &str) -> Result<(), String> {
        assert!(!url.ends_with("crash"), "a secret in a crash");
        self.desk.open_link(url)
    }
    fn open_file(&self, path: &Path) -> Result<(), String> {
        self.desk.open_file(path)
    }
    fn show_in_finder(&self, path: &Path) -> Result<(), String> {
        self.desk.show_in_finder(path)
    }
    fn to_the_trash(&self, folder: &Path) -> Result<(), String> {
        self.desk.to_the_trash(folder)
    }
    fn tell(&self, notice: &MacNotice) -> Result<Told, String> {
        self.desk.tell(notice)
    }
    fn notices_there(&self) -> Vec<i64> {
        self.desk.notices_there()
    }
    fn notices_over(&self, lines: &[i64]) {
        self.desk.notices_over(lines);
    }
    fn mac_shows(&self) -> Result<MacShows, String> {
        self.desk.mac_shows()
    }
    fn ask_for_notices(&self) -> Result<MacShows, String> {
        let says = self.desk.ask_for_notices();
        self.wait();
        says
    }
    fn open_notice_settings(&self) -> Result<(), String> {
        self.desk.open_notice_settings()
    }
    fn badge(&self, waiting: u32) {
        self.desk.badge(waiting);
    }
    fn new_window(&self, address: &str) -> Result<(), String> {
        self.desk.new_window(address)
    }
    fn sign_in(&self, to: SignInTo, folder: Option<&Path>) -> Result<(), String> {
        self.desk.sign_in(to, folder)
    }
    fn non_link(&self, make: bool) -> Result<nonlinear_wire::NonLink, String> {
        self.desk.non_link(make)
    }
    fn at_login(&self, on: Option<bool>) -> Result<bool, String> {
        self.desk.at_login(on)
    }
    fn quit(&self) {
        self.desk.quit();
    }
    fn look_inside(&self, copy: Opened) -> Result<(), String> {
        self.desk.look_inside(copy)
    }
    fn close_copy(&self, port: u16) {
        self.desk.close_copy(port);
    }
    fn before_going_back(&self) -> Result<Vec<String>, String> {
        self.desk.before_going_back()
    }
    fn go_back(&self, ready: GoingBack, silent: Vec<String>) -> Result<(), String> {
        self.desk.go_back(ready, silent)
    }
}

fn waiting(dir: TempDir, change: impl FnOnce(&mut Settings)) -> (Open, Sender<()>) {
    let desk = Arc::new(StandIn::default());
    let (go_on, wait) = mpsc::channel();
    let asked = Arc::new(Waiting {
        desk: Arc::clone(&desk),
        go_on: Mutex::new(wait),
    });
    let s = Open::at(dir, "data", CopyKind::Test, desk, asked, change);
    (s, go_on)
}

/// Asks for a folder on a connection of its own, and doesn't wait for the answer.
fn pick(s: &Open) -> BufReader<std::net::TcpStream> {
    let pick = json!({ "window": { "pick_folder": { "why": "Which one?" } } });
    let body = s.call_as_json(&pick);
    let (key, length) = (format!("Bearer {}", s.key), body.len().to_string());
    let headers = [("Authorization", key.as_str()), ("Content-Length", &length)];
    let head = s.head("POST /v1/call", &headers);
    let mut stream = s.connect();
    stream
        .write_all(&[head.as_bytes(), &body].concat())
        .unwrap();
    BufReader::new(stream)
}

fn dialogs(s: &Open) -> usize {
    let asked = s.desk.asked();
    let dialogs = asked.iter();
    dialogs
        .filter(|asked| matches!(asked, AskedOfMac::PickFolder { .. }))
        .count()
}

#[test]
fn a_dialog_that_waits_for_the_owner_holds_up_nobody_else() {
    let brief = Duration::from_secs(1);
    // Longer than any other request may take, too. The folder was made before, because a new
    // one is asked about.
    let (s, go_on) = waiting(open().leave(), |settings| {
        (settings.longest, settings.silence) = (brief, brief);
    });
    let mut first = pick(&s);
    until("the dialog", || dialogs(&s) == 1);
    // A second one says so at once, and isn't a second dialog.
    let why = got(&mut pick(&s)).0.refused(429);
    assert!(why.contains("a Nonlinear dialog"), "{why}");
    // Everything else goes on, also other things for the Mac, and more calls than there is
    // room for at once.
    s.asks(&link("https://example.com")).ok();
    thread::scope(|scope| {
        for _ in 0..8 {
            scope.spawn(|| {
                for _ in 0..20 {
                    s.asks(&json!("basics")).ok();
                }
            });
        }
    });
    thread::sleep(2 * brief);
    assert_eq!(dialogs(&s), 1);
    go_on.send(()).unwrap();
    assert_eq!(got(&mut first).0.ok(), Value::Null);
    // Now there is room for the next one. It goes on although its page went away, and
    // still counts as there until it is closed.
    drop(pick(&s));
    until("the second dialog", || dialogs(&s) == 2);
    got(&mut pick(&s)).0.refused(429);
    go_on.send(()).unwrap();
    drop(go_on);
    until_it_answers("room for the third", || got(&mut pick(&s)).0.status == 200);
}

/// A Mac that is busy with each thing for as long as the test wants.
#[derive(Default)]
struct Held {
    hold: AtomicBool,
    /// How many things it is busy with, and how many those were at most.
    now: Mutex<(usize, usize)>,
}

impl Held {
    fn take(&self) {
        let count = |by: isize| {
            let mut now = self.now.lock().unwrap();
            now.0 = now.0.checked_add_signed(by).unwrap();
            now.1 = now.1.max(now.0);
        };
        count(1);
        while self.hold.load(Ordering::SeqCst) {
            thread::sleep(Duration::from_millis(1));
        }
        count(-1);
    }

    fn is_busy(&self) -> bool {
        self.now.lock().unwrap().0 > 0
    }
}

impl Desk for Held {
    fn ask_secret(&self, _: &AskFor) -> Result<Secret, NotTyped> {
        self.take();
        Err(NotTyped::Cancelled)
    }
    fn pick_folder(&self, _: &str) -> Option<PathBuf> {
        self.take();
        None
    }
    fn pick_file(&self, _: &str) -> Option<PathBuf> {
        self.take();
        None
    }
    fn yes(&self, _: &str, _: &'static str) -> bool {
        self.take();
        false
    }
    fn save_as(&self, _: &str, _: &Path) -> Result<Option<PathBuf>, String> {
        self.take();
        Ok(None)
    }
    fn open_link(&self, _: &str) -> Result<(), String> {
        self.take();
        Ok(())
    }
    fn open_file(&self, _: &Path) -> Result<(), String> {
        self.take();
        Ok(())
    }
    fn show_in_finder(&self, _: &Path) -> Result<(), String> {
        self.take();
        Ok(())
    }
    fn to_the_trash(&self, _: &Path) -> Result<(), String> {
        self.take();
        Ok(())
    }
    fn tell(&self, _: &MacNotice) -> Result<Told, String> {
        Ok(Told::Shown)
    }
    fn notices_there(&self) -> Vec<i64> {
        Vec::new()
    }
    fn notices_over(&self, _: &[i64]) {}
    fn mac_shows(&self) -> Result<MacShows, String> {
        self.take();
        Ok(MacShows::Unasked)
    }
    fn ask_for_notices(&self) -> Result<MacShows, String> {
        self.take();
        Ok(MacShows::Off)
    }
    fn open_notice_settings(&self) -> Result<(), String> {
        self.take();
        Ok(())
    }
    fn badge(&self, _: u32) {}
    fn new_window(&self, _: &str) -> Result<(), String> {
        self.take();
        Ok(())
    }
    fn sign_in(&self, _: SignInTo, _: Option<&Path>) -> Result<(), String> {
        self.take();
        Ok(())
    }
    fn non_link(&self, _: bool) -> Result<nonlinear_wire::NonLink, String> {
        self.take();
        Err("No link here.".into())
    }
    fn at_login(&self, _: Option<bool>) -> Result<bool, String> {
        self.take();
        Ok(false)
    }
    fn quit(&self) {}
    fn look_inside(&self, _: Opened) -> Result<(), String> {
        Ok(())
    }
    fn close_copy(&self, _: u16) {}
    fn before_going_back(&self) -> Result<Vec<String>, String> {
        Ok(Vec::new())
    }
    fn go_back(&self, ready: GoingBack, _: Vec<String>) -> Result<(), String> {
        ready.give_up();
        Ok(())
    }
}

#[test]
fn only_what_shows_a_dialog_speaks_of_one() {
    let desk = Arc::new(Held::default());
    let stand_in = Arc::new(StandIn::default());
    let dir = TempDir::new().unwrap();
    let s = Open::at(dir, "data", CopyKind::Test, stand_in, desk.clone(), |_| ());
    let hold = |on| desk.hold.store(on, Ordering::SeqCst);
    let id = s.attach(&s.issue("one"), "photo.png", PICTURE);
    for (op, dialog) in [
        (json!({ "pick_folder": { "why": "Where to?" } }), true),
        (on_file("save_as", id), true),
        (link("https://example.com"), false),
        (on_file("open_file", id), false),
        (on_file("show_in_finder", id), false),
        (json!({ "new_window": { "address": "/" } }), false),
        (json!({ "sign_in": { "to": "github" } }), false),
        (json!({ "at_login": { "on": true } }), false),
        (json!("ask_for_notices"), true),
        (json!("ask_linear_key"), true),
        (json!("open_notice_settings"), false),
    ] {
        hold(true);
        thread::scope(|scope| {
            let first = scope.spawn(|| s.asks(&op));
            until("the Mac to be busy", || desk.is_busy());
            let why = s.asks(&op).refused(429);
            assert!(why.contains("still handling"), "{op}: {why}");
            assert_eq!(why.contains("dialog"), dialog, "{op}: {why}");
            hold(false);
            first.join().unwrap().ok();
        });
    }

    // Whoever only looks waits for a moment, because several windows may do that at once. The
    // Mac is still asked by one after the other.
    let look = json!({ "at_login": {} });
    for (look, says) in [
        (&look, json!(false)),
        (&json!("mac_shows"), json!("unasked")),
    ] {
        hold(true);
        desk.now.lock().unwrap().1 = 0;
        thread::scope(|scope| {
            let all = [(); 6].map(|()| scope.spawn(|| s.asks(look)));
            until("the Mac to be busy", || desk.is_busy());
            thread::sleep(Duration::from_millis(100));
            hold(false);
            for one in all {
                assert_eq!(one.join().unwrap().ok(), says);
            }
        });
        assert_eq!(desk.now.lock().unwrap().1, 1);
    }

    // Not for ever, or a Mac that hangs would have more and more of them wait.
    hold(true);
    thread::scope(|scope| {
        let first = scope.spawn(|| s.asks(&look));
        until("the Mac to be busy", || desk.is_busy());
        let why = s.asks(&look).refused(429);
        assert!(!why.contains("dialog"), "{why}");
        hold(false);
        first.join().unwrap().ok();
    });
}

#[test]
fn a_dialog_that_is_still_open_keeps_neither_the_end_nor_the_folder_waiting() {
    let (mut s, go_on) = waiting(TempDir::new().unwrap(), |settings| {
        settings.grace = Duration::from_secs(50);
    });
    let mut asked = pick(&s);
    until("the dialog", || dialogs(&s) == 1);
    assert!(s.stop() < Duration::from_secs(10));
    got(&mut asked).0.refused(503);
    // The dialog is still open, and another server can have the folder.
    let again = Open::on(s.leave(), CopyKind::Test, |_| ());
    again.asks(&json!("basics")).ok();
    drop(go_on);
}

#[test]
fn a_mac_that_crashes_takes_nothing_along() {
    let (s, _go_on) = waiting(TempDir::new().unwrap(), |_| ());
    for _ in 0..2 {
        s.asks(&link("https://example.com/crash")).refused(500);
    }
    s.asks(&link("https://example.com/")).ok();
}

#[test]
fn what_goes_to_the_terminal_is_one_of_a_few_things_and_a_number() {
    let s = open();
    let sign_in = |to: Value| s.asks(&json!({ "sign_in": { "to": to } }));
    let ai = |program: &str, account: Value| {
        sign_in(json!({ "ai": { "program": program, "account": account } }))
    };
    for one in AiProgram::ALL {
        let program = one.word();
        if one.facts().sign_in.is_none() {
            ai(program, Value::Null).refused(400);
            continue;
        }
        ai(program, Value::Null).ok();
        // A number that nobody knows. `tests/programs.rs` has some that are known.
        ai(program, json!(7)).refused(404);
    }
    sign_in(json!("github")).ok();
    let all: Vec<_> = AiProgram::ALL
        .into_iter()
        .filter(|program| program.facts().sign_in.is_some())
        .map(|program| SignInTo::Ai {
            program,
            account: None,
        })
        .chain([SignInTo::GitHub])
        .map(|to| AskedOfMac::SignIn { to, folder: None })
        .collect();
    assert_eq!(s.desk.asked(), all);
    // Nothing else can even be written.
    for to in [
        json!("sh"),
        json!("claude; id"),
        json!({ "github": { "account": 1 } }),
        json!({ "ai": { "program": "sh" } }),
        json!({ "ai": { "program": "claude", "account": "1; id" } }),
        json!({ "ai": { "program": "claude", "folder": "/" } }),
        json!({ "ai": { "program": ["claude", "-c"] } }),
    ] {
        sign_in(to).refused(400);
    }
    assert_eq!(s.desk.asked().len(), all.len());
}

#[test]
fn a_file_goes_in_and_out_with_the_windows_key() {
    let s = open();
    let saved = s.page_sends("PUT /v1/blobs", b"some bytes").ok();
    let sha = saved["sha"].as_str().unwrap();
    let id = s.issue("one");
    let attach = json!({ "attach": { "issue": id, "name": "a.bin", "sha": sha } });
    s.window(&attach).ok();
    let got = s.page_sends(&format!("GET /v1/blobs/{sha}"), b"");
    assert_eq!((got.status, got.body.as_slice()), (200, &b"some bytes"[..]));
    // Never as a page, whoever asks.
    assert_eq!(got.headers["content-type"], "application/octet-stream");
    assert_eq!(
        got.headers["content-security-policy"],
        "sandbox; default-src 'none'"
    );
    // It is the owner who did that.
    let who = "SELECT actor FROM events ORDER BY id DESC LIMIT 1";
    assert_eq!(common::one::<String>(&s.store, who), "owner");
    assert_eq!(s.store.view_issue(&id).unwrap().attachments.len(), 1);
}

// ---- What the Mac tells the owner ----

/// Each line is told once, what is over takes its notice along, and a kind that is chosen later
/// says nothing of what was there already.
#[test]
fn the_mac_hears_of_each_line_once_and_when_it_is_over() {
    let allowed = Answers {
        mac_shows: MacShows::Allowed,
        ..Answers::default()
    };
    let start = |dir| {
        let desk = Arc::new(StandIn::default());
        desk.prepare(allowed.clone());
        Open::at(dir, "data", CopyKind::Test, desk.clone(), desk, |_| ())
    };
    let s = start(TempDir::new().unwrap());
    let key = s.crew_key();
    let on = json!({ "sign_on": { "hooked": false, "wrapped": false, "take_over": false } });
    assert_eq!(s.call(&key, &on).status, 200);
    let id = s.issue("Dye the wool");
    let ok = |op: Value| assert_eq!(s.call(&key, &op).status, 200, "{op}");
    let told = || -> Vec<(nonlinear_wire::InboxKind, Option<String>, Option<String>)> {
        let asked = s.desk.told().into_iter();
        asked
            .filter_map(|one| match one {
                // A new folder has a notice of Nonlinear's own.
                AskedOfMac::Tell(one) => one.issue.map(|_| (one.kind, one.by, one.title)),
                _ => None,
            })
            .collect()
    };
    let badge = || {
        let asked = s.desk.told().into_iter().rev();
        asked
            .filter_map(|one| match one {
                AskedOfMac::Badge { waiting } => Some(waiting),
                _ => None,
            })
            .next()
    };
    ok(json!({ "claim": { "id": id, "anyway": false, "with": [] } }));
    ok(json!({ "stuck": { "id": id, "why": "No dye." } }));
    until("the Mac is told that it is stuck", || told().len() == 1);
    let by = Some("agent-a".to_owned());
    let title = Some("Dye the wool".to_owned());
    let stuck = (nonlinear_wire::InboxKind::Stuck, by, title);
    assert_eq!(told(), [stuck]);

    let ask = |question: &str, issue: &str| {
        json!({ "ask": { "issue": issue, "question": question, "choices": [],
            "pick": null, "reason": null, "meanwhile": null } })
    };
    ok(ask("Red or blue?", &id));
    until("the question is on the icon", || badge() == Some(2));
    assert_eq!(told().len(), 2, "the first one isn't told again");
    let question = s.store.open_asks().unwrap().pop().unwrap().id;
    let owner = nonlinear_core::testing::owner_ctx;
    s.store.answer(&owner(), question, "Red").unwrap();
    until("its notice goes with the answer", || badge() == Some(1));
    let over = s.desk.told().into_iter().filter_map(|one| match one {
        AskedOfMac::NoticesOver { lines } => Some(lines),
        _ => None,
    });
    let line = s
        .store
        .inbox(nonlinear_wire::InboxFilter::Everything, None, 1);
    assert_eq!(
        over.collect::<Vec<_>>(),
        [vec![line.unwrap().lines[0].id]],
        "and the other one stays"
    );

    // Whoever is still at the first questions hears nothing, also not later. After them, all of it.
    let step = |step| {
        s.store
            .set_pref(&owner(), "welcome.step", json!(step))
            .unwrap()
    };
    let before = told().len();
    step("agent");
    ok(ask("Too early?", &id));
    let all = nonlinear_wire::InboxFilter::Everything;
    let early = s.store.inbox(all, None, 1).unwrap().lines[0].id;
    until("it counts as told", || {
        s.store.told_on_the_mac().unwrap().0 == early
    });
    assert_eq!(told().len(), before);
    // Nor is there a number on the icon that would lead away from them.
    until("no number meanwhile", || badge() == Some(0));
    step("over");
    until("the number after them", || badge() == Some(2));

    // Nobody wanted to hear until now that an issue needs somebody. The next question shows that
    // the choice has arrived.
    let lets_go = |id: &str| ok(json!({ "unclaim": { "id": id, "reason": null } }));
    lets_go(&id);
    let kind = "mac_notices.needs_somebody";
    s.store.set_pref(&owner(), kind, json!(true)).unwrap();
    let another = s.issue("Card the fleece");
    ok(json!({ "claim": { "id": another, "anyway": false, "with": [] } }));
    ok(ask("Long or short?", &another));
    until("the next question is told", || told().len() == 3);
    lets_go(&another);
    until("the kind is told from now on", || told().len() == 4);
    let last = told().pop().unwrap();
    assert_eq!(last.2.as_deref(), Some("Card the fleece"));

    // Work that goes on again takes its notice along, although nobody has read the line.
    let left = || s.desk.notices_there().len();
    let before = left();
    ok(json!({ "claim": { "id": id, "anyway": false, "with": [] } }));
    ok(json!({ "stuck": { "id": id, "why": null } }));
    until("nothing says any more that it is stuck", || left() < before);

    // One waits for a group, one is refused, and the next one comes at once.
    let ask_again = |question, answers| {
        s.desk.prepare(answers);
        ok(ask(question, &id));
        let line = s
            .store
            .inbox(nonlinear_wire::InboxFilter::Everything, None, 1)
            .unwrap()
            .lines[0]
            .id;
        until("what became of the notice is saved", || {
            let (last, pending) = s.store.told_on_the_mac().unwrap();
            last == line || pending.contains(&line)
        });
        line
    };
    let held = ask_again(
        "Which yarn?",
        Answers {
            with_others: true,
            ..allowed.clone()
        },
    );
    let refused = ask_again(
        "How much?",
        Answers {
            fails: Some("No.".into()),
            ..allowed.clone()
        },
    );
    let shown = ask_again("Which pattern?", allowed.clone());
    assert!(s.desk.notices_there().contains(&shown));
    assert_eq!(told().len(), 7);

    // No banners are left on the Mac. Only the two that nobody saw should come.
    let restart = |s: Open| {
        let s = start(s.leave());
        until("the Mac has heard the count", || {
            s.desk
                .told()
                .iter()
                .any(|one| matches!(one, AskedOfMac::Badge { .. }))
        });
        s
    };
    let again = restart(s);
    until("both notices are saved", || {
        again.store.told_on_the_mac().unwrap().1.is_empty()
    });
    assert_eq!(again.desk.notices_there(), [held, refused]);
    assert!(restart(again).desk.notices_there().is_empty());
}

#[test]
fn lately_keeps_our_pages_filters_whats_gone_and_never_touches_a_backup() {
    let s = open();
    let keep = s.issue("Keep this");
    let trashed = s.issue("Trash this");
    let moved = s.issue("Move this");
    s.window(&json!({ "owner": { "add_team": { "prefix": "OTH", "name": "Other" } } }))
        .ok();
    let project: i64 = s
        .window(&json!({ "owner": { "add_project": { "team": "TST", "name": "Wool" } } }))
        .ok()
        .as_i64()
        .unwrap();
    let before = common::one::<i64>(&s.store, "SELECT count(*) FROM events");

    for address in [
        format!("/issue/{keep}"),
        format!("/issue/{trashed}"),
        format!("/issue/{moved}"),
        format!("/project/{project}"),
        "/team/OTH/issues?view=list".into(),
        format!("/issue/{keep}"),
    ] {
        s.asks(&json!({ "keep_lately": { "address": address } }))
            .ok();
    }
    // Opening pages isn't history, so no event was added.
    assert_eq!(
        common::one::<i64>(&s.store, "SELECT count(*) FROM events"),
        before
    );
    // External or overly long addresses are refused.
    s.asks(&json!({ "keep_lately": { "address": "https://example.com" } }))
        .refused(400);
    let long = format!("/{}", "a".repeat(2_000));
    s.asks(&json!({ "keep_lately": { "address": long } }))
        .refused(400);

    // Move one issue to another team, trash an issue, a project and a team.
    s.window(&json!({
        "owner": { "move_to_team": { "ids": [moved], "team": "OTH", "had": {} } }
    }))
    .ok();
    s.window(&json!({
        "owner": { "trash": [
            { "kind": "issue", "id": trashed },
            { "kind": "project", "id": project.to_string() },
        ] }
    }))
    .ok();
    let after_move = s.asks(&json!("lately")).ok();
    assert_eq!(
        after_move,
        json!([
            format!("/issue/{keep}"),
            "/team/OTH/issues?view=list",
            "/issue/OTH-1",
        ])
    );

    // Trashing the team hides both its list and the issue that moved there.
    s.window(&json!({ "owner": { "trash": [{ "kind": "team", "id": "OTH" }] } }))
        .ok();
    assert_eq!(
        s.asks(&json!("lately")).ok(),
        json!([format!("/issue/{keep}")])
    );

    let hidden = s.window(&json!({ "view": { "id": moved } }));
    hidden.refused(404);
    assert_eq!(hidden.json()["detail"]["issue"], "OTH-1");

    // A broken file reads empty and isn't overwritten until the next keep.
    let path = s.store.dir().join("lately.json");
    fs::write(&path, "broken {").unwrap();
    assert_eq!(s.asks(&json!("lately")).ok(), json!([]));
    assert_eq!(fs::read_to_string(&path).unwrap(), "broken {");
    s.asks(&json!({ "keep_lately": { "address": "/waiting" } }))
        .ok();
    assert_eq!(s.asks(&json!("lately")).ok(), json!(["/waiting"]));

    // A backup that is only looked into writes none.
    let (dir, back) = a_copy_to_look_into();
    let copy = opened_for_a_while(dir, CopyKind::Backup { of: 1 });
    assert_eq!(copy.asks(&json!("lately")).ok(), json!([]));
    copy.asks(&json!({ "keep_lately": { "address": "/waiting" } }))
        .refused(403);
    assert!(!back.join("lately.json").exists());
    copy.leave();
}

#[test]
fn each_window_keeps_its_tabs_outside_the_database() {
    let s = open();
    let layout = |address: &str| {
        json!({
            "active": 2, "tabs": [
                {"id": 1, "entries": ["/waiting"], "at": 0, "pinned": true},
                {"id": 2, "entries": ["/inbox", address], "at": 1, "pinned": false}
            ]
        })
    };
    let keep =
        |window, address| json!({"keep_tabs": {"window": window, "layout": layout(address)}});
    let tabs = |window| json!({"tabs": {"window": window}});
    s.asks(&keep(0, "/preferences/look")).ok();
    s.asks(&keep(1, "/team/TST/issues?view=board")).ok();
    // As after a restart, neither saved window has called in yet.
    assert_eq!(
        s.asks(&json!({"tabs": {"window": null}})).ok(),
        json!({"window": 2, "layout": null, "broken": false})
    );
    s.asks(&keep(0, "//outside")).refused(400);
    assert_eq!(s.asks(&tabs(0)).ok()["layout"], layout("/preferences/look"));
    assert_eq!(
        s.asks(&tabs(1)).ok()["layout"],
        layout("/team/TST/issues?view=board")
    );
    let mut newer = keep(0, "/crew/hooks");
    newer["keep_tabs"]["layout"]["revision"] = json!([2, 1]);
    newer["keep_tabs"]["layout"]["panes"] = json!({"v": 1, "places": 2});
    s.asks(&newer).ok();
    // Even one unknown field would make an older app reject every window.
    let mut file: Value =
        serde_json::from_slice(&fs::read(s.store.dir().join("tabs.json")).unwrap()).unwrap();
    assert!(file["0"].get("panes").is_none());
    // A file from another version may also contain a window with no tabs.
    file["2"] = json!({"active": 0, "tabs": []});
    fs::write(s.store.dir().join("tabs.json"), file.to_string()).unwrap();
    let mut late = keep(0, "/preferences");
    late["keep_tabs"]["layout"]["revision"] = json!([1, 4]);
    s.asks(&late).ok();
    assert_eq!(
        s.asks(&tabs(0)).ok()["layout"],
        newer["keep_tabs"]["layout"]
    );
    fs::write(s.store.dir().join("tabs.json"), "broken {").unwrap();
    assert_eq!(
        s.asks(&tabs(0)).ok(),
        json!({"window":0, "layout":null, "broken":true})
    );

    let (dir, back) = a_copy_to_look_into();
    let copy = opened_for_a_while(dir, CopyKind::Backup { of: 1 });
    copy.asks(&keep(0, "/waiting")).refused(403);
    assert!(!back.join("tabs.json").exists());
    copy.leave();
}
