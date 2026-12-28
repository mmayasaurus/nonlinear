//! Tokens are counted from the moment that the owner wants it, as long as they do, and the window
//! hears of it. All session files are made up, and lie in a folder of the test's own.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use common::open::{Open, files_in, holds, until_it_answers};
use jiff::Timestamp;
use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{AiProgram, Limit, Ms, NewAccount};
use nonlinear_server::Places;
use nonlinear_wire::{AccountLimits, CopyKind, SessionFolder, Tokens, WindowOp, WorkStats};
use serde_json::{Value, json};
use tempfile::TempDir;

/// Stands in every made-up conversation. It must never get anywhere.
const SECRET: &str = "xylophone";
const DAY: Ms = 24 * 60 * 60_000;

struct World {
    s: Open,
    home: TempDir,
}

fn world(every: Duration) -> World {
    world_of(CopyKind::Test, TempDir::new().unwrap(), every)
}

fn world_of(copy: CopyKind, home: TempDir, every: Duration) -> World {
    let places = Places::under(home.path());
    let s = Open::of(copy, |settings| {
        settings.places = Some(places);
        settings.counting = every;
    });
    World { s, home }
}

/// Long enough that no second look comes by itself while a test runs.
const NEVER: Duration = Duration::from_secs(60 * 60);
const SOON: Duration = Duration::from_millis(20);

impl World {
    fn asks(&self, op: WindowOp) -> Value {
        self.s.window(&json!({ "window": op })).ok()
    }

    fn tokens(&self, days: Option<u32>) -> Tokens {
        serde_json::from_value(self.asks(WindowOp::Tokens { days })).unwrap()
    }

    fn counts(&self, on: bool) {
        self.asks(WindowOp::CountTokens { on });
    }

    fn session(&self, name: &str) -> PathBuf {
        let project = format!(".claude/projects/-Users-{SECRET}");
        self.home.path().join(project).join(format!("{name}.jsonl"))
    }

    /// Answers of a model, each of which read 10 and wrote 5.
    fn answers(&self, session: &str, ids: std::ops::Range<usize>, at: Ms) {
        let lines: String = ids
            .map(|id| format!("{}\n", answer(session, id, at)))
            .collect();
        write(&self.session(session), &lines);
    }

    fn until_read(&self, tokens: i64) {
        until_it_answers("all of it to be counted", || {
            let now = self.tokens(Some(7));
            now.days.last().unwrap().tokens == Some(tokens) && !now.is_reading
        });
    }
}

fn answer(session: &str, id: usize, at: Ms) -> Value {
    let at = Timestamp::from_millisecond(at).unwrap();
    json!({
        "sessionId": session, "type": "assistant", "requestId": format!("req_{session}_{id}"),
        "timestamp": at.strftime("%Y-%m-%dT%H:%M:%S.%3fZ").to_string(),
        "message": {
            "id": format!("msg_{session}_{id}"), "type": "message", "role": "assistant",
            "model": "claude-opus-5-6", "content": [{ "type": "text", "text": SECRET }],
            "usage": {
                "input_tokens": 10, "output_tokens": 5,
                "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0
            }
        }
    })
}

fn write(path: &Path, text: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    let file = OpenOptions::new().create(true).append(true).open(path);
    file.unwrap().write_all(text.as_bytes()).unwrap();
}

#[test]
fn nothing_is_read_before_the_owner_wants_it_and_then_it_is_at_once() {
    let w = world(NEVER);
    w.answers("one", 0..3, w.s.store.now());
    let folders: Vec<SessionFolder> =
        serde_json::from_value(w.asks(WindowOp::SessionFolders)).unwrap();
    let folder = SessionFolder {
        program: "Claude".into(),
        folder: "~/.claude/projects".into(),
    };
    assert_eq!(folders, [folder]);
    let before = w.tokens(Some(7));
    assert!(!before.is_counting && !before.is_reading && before.files.is_none());
    assert_eq!(before.programs[0].counts.sessions, 0);

    let mut hears = w.s.follow(0);
    hears.changes();
    w.counts(true);
    w.until_read(45);
    // The window hears of it. Several things in one moment are one message.
    let usage = |parts: &Value| parts.as_array().unwrap().contains(&json!("usage"));
    while !usage(&hears.changes()["parts"]) {}
    let all = w.tokens(None);
    assert!(all.is_counting && all.files.is_none());
    assert_eq!((all.days.len(), all.days[0].tokens), (1, Some(45)));
}

#[test]
fn what_comes_later_is_counted_by_itself_and_the_window_hears_of_it() {
    let w = world(SOON);
    w.answers("one", 0..1, w.s.store.now());
    w.counts(true);
    w.until_read(15);
    let at = w.s.store.changes_since(0).unwrap().at;
    let mut hears = w.s.follow(at);
    hears.changes();
    w.answers("one", 1..3, w.s.store.now());
    w.until_read(45);
    assert_eq!(hears.changes()["parts"], json!(["usage"]));
}

#[test]
fn turned_off_it_ends_in_the_middle_and_keeps_what_it_has() {
    let w = world(SOON);
    let now = w.s.store.now();
    for session in 0..60 {
        w.answers(&format!("s{session}"), 0..400, now);
    }
    w.counts(true);
    // It says how far it is, and that grows.
    until_it_answers("a part of it", || {
        let files = w.tokens(Some(7)).files;
        files.is_some_and(|files| files.of == 60 && files.read > 0)
    });
    w.counts(false);
    let after = w.tokens(Some(7));
    assert!(!after.is_counting && !after.is_reading && after.files.is_none());
    let much = |tokens: &Tokens| tokens.programs[0].counts.read;
    assert!(much(&after) > 0, "what was counted stays");
    // Something that is written now isn't looked at.
    w.answers("later", 0..5, now);
    std::thread::sleep(SOON * 10);
    assert_eq!(much(&w.tokens(Some(7))), much(&after));
    // Turned on again it goes on from there, and nothing counts twice.
    w.counts(true);
    w.until_read((60 * 400 + 5) * 15);
}

#[test]
fn a_restart_goes_on_without_being_asked_and_no_word_gets_anywhere() {
    let mut w = world(NEVER);
    w.answers("one", 0..2, w.s.store.now());
    w.counts(true);
    w.until_read(30);
    w.answers("one", 2..4, w.s.store.now());
    // An end in the middle of a wait is no reason to wait for it.
    assert!(w.s.stop() < Duration::from_secs(5));
    let World { s, home } = w;
    let places = Places::under(home.path());
    let s = Open::on(s.leave(), CopyKind::Test, |settings| {
        settings.places = Some(places);
        settings.counting = NEVER;
    });
    let w = World { s, home };
    w.until_read(60);
    for (path, bytes) in files_in(w.s.store.dir()) {
        assert!(!holds(&bytes, SECRET), "{}", path.display());
    }
}

#[test]
fn a_copy_that_doesnt_look_at_the_programs_cant_turn_it_on() {
    let s = Open::with(|_| ());
    let on = json!({ "window": WindowOp::CountTokens { on: true } });
    let why = s.window(&on).refused(400);
    assert!(why.starts_with("This copy of Nonlinear"), "{why}");
    assert!(!s.store.counts_tokens().unwrap());
    let folders = s.window(&json!({ "window": WindowOp::SessionFolders }));
    assert_eq!(folders.ok(), json!([]));
    // Off it can be turned anywhere.
    let off = json!({ "window": WindowOp::CountTokens { on: false } });
    s.window(&off).ok();
}

#[test]
fn a_backup_that_is_looked_into_is_never_added_to() {
    let home = TempDir::new().unwrap();
    let w = world_of(CopyKind::Backup { of: 1 }, home, SOON);
    w.answers("one", 0..2, w.s.store.now());
    // It was on when the backup was made.
    w.s.store.count_tokens(&owner_ctx(), true).unwrap();
    std::thread::sleep(SOON * 10);
    assert_eq!(w.tokens(None).programs[0].counts.sessions, 0);
}

#[test]
fn the_plans_say_what_was_heard_last_and_never_a_zero_for_nothing() {
    let w = world(NEVER);
    let work = NewAccount {
        label: "For work".into(),
        program: AiProgram::Claude,
        own_key: false,
    };
    let id = w.s.store.add_account(&owner_ctx(), &work, "f").unwrap();
    let limits = [Limit {
        name: "5 hours".into(),
        used: 35.0,
        window: Some(300),
        full_again: Some(w.s.store.now() + DAY),
    }];
    let store = &w.s.store;
    store
        .save_limits(AiProgram::Claude, Some(id), &limits)
        .unwrap();
    let plans: Vec<AccountLimits> = serde_json::from_value(w.asks(WindowOp::Limits)).unwrap();
    let said: Vec<_> = plans
        .iter()
        .map(|one| {
            let known = one.known.as_ref();
            (
                one.account,
                &*one.family,
                known.map(|one| one.limits[0].used),
            )
        })
        .collect();
    let expected = [
        (None, "Claude", None),
        (Some(id), "Claude", Some(35.0)),
        (None, "Codex", None),
        (None, "Gemini", None),
    ];
    for one in expected {
        assert!(said.contains(&one), "{one:?} in {said:?}");
    }
}

#[test]
fn the_work_of_some_days_begins_with_the_first_of_them() {
    let w = world(NEVER);
    w.s.issue("one");
    let asks = |days| -> WorkStats {
        serde_json::from_value(w.asks(WindowOp::WorkStats { days })).unwrap()
    };
    let week = asks(Some(7));
    assert_eq!((week.days.len(), week.opened.count), (7, 1));
    assert_eq!(week.days[6].opened.issues, ["TST-1"]);
    assert_eq!(week.from, w.s.store.last_days(7));
    // From the first day on which there was anything.
    assert_eq!(asks(None).days.len(), 1);
}

#[test]
fn too_many_days_are_refused_in_plain_words() {
    let w = world(NEVER);
    for days in [3_661, 4_000_000, u32::MAX] {
        for op in [
            WindowOp::Tokens { days: Some(days) },
            WindowOp::WorkStats { days: Some(days) },
        ] {
            let why = w.s.window(&json!({ "window": op })).refused(400);
            let most = "3,660 days are the most that can be asked for.";
            assert!(why.starts_with(most), "{days}: {why}");
        }
    }
    assert_eq!(w.tokens(Some(3_660)).days.len(), 3_660);
}
