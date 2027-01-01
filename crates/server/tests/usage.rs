//! Counting tokens in session files. All of these are made up, and lie in a folder of the
//! test's own.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::cell::Cell;
use std::fs::{self, File, OpenOptions, Permissions};
use std::io::Write;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use jiff::Timestamp;
use jiff::tz::TimeZone;
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    AiProgram, Clock, CoreError, Counts, Ms, NewAccount, SignOn, Spot, Tokens, ToldBy,
};
use nonlinear_server::{Counted, Places, Source, read_session_files};
use nonlinear_wire::{Place, RunsWith};
use serde_json::{Value, json};

/// Stands in every made-up conversation, in names of folders and of files. It must never get
/// anywhere.
const SECRET: &str = "xylophone";

const DAY: Ms = 24 * 60 * 60_000;

/// A bench that counts, and a home with session files in it.
struct World {
    b: Bench,
    home: tempfile::TempDir,
}

impl World {
    fn new() -> World {
        let b = Bench::quick();
        b.store.count_tokens(&owner_ctx(), true).unwrap();
        let home = tempfile::TempDir::with_prefix(SECRET).unwrap();
        World { b, home }
    }

    fn sources(&self) -> Vec<Source> {
        let accounts = self.b.store.accounts().unwrap();
        Source::all(&Places::under(self.home.path()), &accounts)
    }

    /// Adds an account with a folder of its own, and gives back its number and that folder.
    fn account(&self, program: AiProgram, label: &str) -> (i64, PathBuf) {
        let new = NewAccount {
            label: label.into(),
            program,
            usual: false,
            own_key: false,
        };
        let added = self.b.store.add_account(&owner_ctx(), &new, label);
        let folder = Places::under(self.home.path()).accounts.join(label);
        fs::create_dir_all(&folder).unwrap();
        (added.unwrap().unwrap(), folder)
    }

    /// What was read on each account of a program, in the order of the list.
    fn by_account(&self, program: usize) -> Vec<(Option<i64>, i64)> {
        let program = &self.tokens().programs[program];
        let accounts = program.accounts.iter();
        accounts.map(|one| (one.account, one.counts.read)).collect()
    }

    fn look(&self) -> Counted {
        self.try_look().unwrap()
    }

    fn try_look(&self) -> Result<Counted, CoreError> {
        read_session_files(&self.b.store, &self.sources(), &TimeZone::UTC, &|| false)
    }

    fn tokens(&self) -> Tokens {
        let now = self.b.clock.now();
        self.b.store.tokens_in(&TimeZone::UTC, 0, now).unwrap()
    }

    fn of(&self, program: AiProgram) -> Counts {
        let tokens = self.tokens();
        let mut programs = tokens.programs.iter();
        programs.find(|one| one.program == program).unwrap().counts
    }

    fn not_understood(&self, program: usize) -> i64 {
        self.tokens().programs[program].not_understood
    }

    fn skipped(&self, program: AiProgram) -> Vec<String> {
        let sql =
            "SELECT skipped FROM token_files JOIN token_folders ON folder_id = token_folders.id
                   WHERE program = ?1 AND skipped IS NOT NULL";
        self.b
            .store
            .read(|conn| {
                Ok(conn
                    .prepare(sql)?
                    .query_map([program.word()], |row| row.get(0))?
                    .collect::<Result<_, _>>()?)
            })
            .unwrap()
    }

    /// The file of a session, in the project's folder.
    fn claude(&self, name: &str) -> PathBuf {
        let project = format!(".claude/projects/-Users-{SECRET}-project");
        self.home.path().join(project).join(name)
    }

    fn codex(&self, name: &str) -> PathBuf {
        self.home
            .path()
            .join(".codex/sessions/2023/11/14")
            .join(name)
    }

    /// Such as `2023-11-14T22:13:20.000Z`.
    fn time(&self) -> String {
        time(self.b.clock.now())
    }

    /// A line of Claude Code with an answer in it.
    fn answer(&self, run: &str, id: &str, used: [i64; 4]) -> Value {
        json!({
            "parentUuid": "0", "isSidechain": false, "cwd": format!("/Users/{SECRET}"),
            "sessionId": run, "type": "assistant", "timestamp": self.time(),
            "requestId": format!("req_{id}"),
            "message": {
                "id": id, "type": "message", "role": "assistant", "model": "claude-opus-5-6",
                "content": [{ "type": "text", "text": format!("The {SECRET} is \"usage\".") }],
                "usage": {
                    "input_tokens": used[0], "output_tokens": used[1],
                    "cache_read_input_tokens": used[2], "cache_creation_input_tokens": used[3],
                    "cache_creation": {
                        "ephemeral_5m_input_tokens": 0, "ephemeral_1h_input_tokens": used[3]
                    },
                    "service_tier": "standard", "server_tool_use": { "web_search_requests": 0 }
                }
            }
        })
    }

    /// A line of Codex with the sum of the session and what the last request took: read, kept
    /// from before, written.
    fn count(&self, all: [i64; 3], last: [i64; 3]) -> Value {
        let usage = |[read, kept, written]: [i64; 3]| {
            json!({
                "input_tokens": read, "cached_input_tokens": kept, "output_tokens": written,
                "reasoning_output_tokens": written / 2, "total_tokens": read + written
            })
        };
        json!({
            "timestamp": self.time(), "type": "event_msg",
            "payload": {
                "type": "token_count",
                "info": {
                    "total_token_usage": usage(all), "last_token_usage": usage(last),
                    "model_context_window": 400_000
                },
                "rate_limits": { "primary": { "used_percent": 4.0 } }
            }
        })
    }
}

fn time(at: Ms) -> String {
    let at = Timestamp::from_millisecond(at).unwrap();
    at.strftime("%Y-%m-%dT%H:%M:%S.%3fZ").to_string()
}

fn meta(id: &str) -> Value {
    json!({ "type": "session_meta", "payload": {
        "id": id, "cwd": format!("/Users/{SECRET}"), "cli_version": "0.150.0", "source": "cli",
        "base_instructions": { "text": format!("Be a {SECRET}.") }
    }})
}

fn copied_from(id: &str, other: &str) -> Value {
    let mut meta = meta(id);
    meta["payload"]["forked_from_id"] = json!(other);
    meta
}

fn turn(id: Option<&str>) -> Value {
    json!({ "type": "turn_context", "payload": {
        "turn_id": id, "model": "gpt-5.5", "cwd": format!("/Users/{SECRET}")
    }})
}

/// Adds lines to a file, which is made with its folders if it isn't there.
fn write(path: &Path, lines: &[Value]) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .unwrap();
    for line in lines {
        writeln!(file, "{line}").unwrap();
    }
}

fn append(path: &Path, text: &str) {
    let mut file = OpenOptions::new().append(true).open(path).unwrap();
    file.write_all(text.as_bytes()).unwrap();
}

fn counts(read: i64, written: i64, read_again: i64, sessions: i64) -> Counts {
    Counts {
        read,
        written,
        read_again,
        sessions,
        would_have_cost: None,
    }
}

fn priced(mut counts: Counts, micros: i64, partial: bool) -> Counts {
    counts.would_have_cost = Some(nonlinear_core::TokenPrice { micros, partial });
    counts
}

const RUN: &str = "0b6f3c1e-52a7-4a53-9d53-7d1f2b0c8e11";
const OTHER: &str = "1c7f4d2f-63b8-4b64-8e64-8e2a3c1d9f22";

// ---- Turned on or not ----

#[test]
fn while_it_is_off_no_file_is_looked_at() {
    let w = World::new();
    write(
        &w.claude("one.jsonl"),
        &[w.answer(RUN, "msg_1", [1, 2, 3, 4])],
    );
    w.b.store.count_tokens(&owner_ctx(), false).unwrap();
    let asked = Cell::new(0);
    let stop = || {
        asked.set(asked.get() + 1);
        false
    };
    let off = read_session_files(&w.b.store, &w.sources(), &TimeZone::UTC, &stop);
    assert!(matches!(off, Err(CoreError::Forbidden(_))), "{off:?}");
    assert_eq!(
        (asked.get(), w.of(AiProgram::Claude)),
        (0, Counts::default())
    );
    w.b.store.count_tokens(&owner_ctx(), true).unwrap();
    assert_eq!(w.look().files, 1);
    assert_eq!(w.of(AiProgram::Claude), counts(5, 2, 3, 1));
}

#[test]
fn turned_off_in_the_middle_it_ends_and_counts_nothing_more() {
    let w = World::new();
    write(
        &w.claude("one.jsonl"),
        &[w.answer(RUN, "msg_1", [1, 2, 3, 4])],
    );
    let turn_off = || {
        w.b.store.count_tokens(&owner_ctx(), false).unwrap();
        false
    };
    let ended = read_session_files(&w.b.store, &w.sources(), &TimeZone::UTC, &turn_off);
    assert!(matches!(ended, Err(CoreError::Forbidden(_))), "{ended:?}");
    assert_eq!(w.of(AiProgram::Claude), Counts::default());
}

#[test]
fn it_says_which_folders_are_read() {
    let w = World::new();
    let home = Path::new("/somewhere");
    let folders = |places: &Places| -> Vec<(Option<i64>, PathBuf)> {
        let sources = Source::all(places, &w.b.store.accounts().unwrap());
        let folders = sources.iter().flat_map(|source| {
            source
                .folders()
                .into_iter()
                .map(|one| (source.account, one))
        });
        folders.collect()
    };
    let named = |all: &[(Option<i64>, &str)]| -> Vec<(Option<i64>, PathBuf)> {
        all.iter()
            .map(|(id, name)| (*id, home.join(name)))
            .collect()
    };
    let usual = [
        (None, ".claude/projects"),
        (None, ".codex/sessions"),
        (None, ".codex/archived_sessions"),
    ];
    let mut places = Places::under(home);
    assert_eq!(folders(&places), named(&usual));

    // Every account that was added has a folder of its own.
    let (claude, _) = w.account(AiProgram::Claude, "second");
    let (codex, _) = w.account(AiProgram::Codex, "third");
    places.accounts = home.join("accounts");
    let own = [
        (Some(claude), "accounts/second/projects"),
        (Some(codex), "accounts/third/sessions"),
        (Some(codex), "accounts/third/archived_sessions"),
    ];
    assert_eq!(folders(&places), named(&[&usual[..], &own].concat()));

    // The usual ones can be elsewhere. The app of Codex stays where it was.
    places
        .folders
        .push((AiProgram::Claude, home.join("claude")));
    places.folders.push((AiProgram::Codex, home.join("codex")));
    let elsewhere = [
        (None, "claude/projects"),
        (None, "codex/sessions"),
        (None, "codex/archived_sessions"),
        (None, ".codex/sessions"),
        (None, ".codex/archived_sessions"),
    ];
    assert_eq!(folders(&places), named(&[&elsewhere[..], &own].concat()));
    // The same folder once more isn't another one.
    places.folders[1].1 = home.join(".codex");
    assert_eq!(folders(&places).len(), 1 + 2 + own.len());

    // Without any of them there is nothing to count, and that is known then.
    let w = World::new();
    assert!(w.look().is_done);
    let tokens = w.tokens();
    assert!(!tokens.is_reading);
    assert_eq!(tokens.days[0].tokens, Some(0));
}

#[test]
fn a_zero_for_today_is_from_the_last_look_and_the_next_one_finds_more() {
    let w = World::new();
    assert!(w.look().is_done);
    assert_eq!(on(&w, 0), Some(0));

    w.b.clock.advance(60_000);
    write(
        &w.claude("one.jsonl"),
        &[w.answer(RUN, "msg_1", [10, 1, 0, 0])],
    );
    assert_eq!(on(&w, 0), Some(0));
    assert!(w.look().is_done);
    assert_eq!(on(&w, 0), Some(11));
}

// ---- The folders of several accounts ----

#[test]
fn what_stands_in_the_folder_of_an_account_is_for_that_one() {
    let w = World::new();
    let (second, own) = w.account(AiProgram::Claude, "second");
    let (third, codex) = w.account(AiProgram::Codex, "third");
    let line = |id: &str, read| [w.answer(RUN, id, [read, 0, 0, 0])];
    write(&w.claude("one.jsonl"), &line("msg_1", 1));
    let theirs = own.join("projects/one/one.jsonl");
    write(&theirs, &line("msg_2", 20));
    let lines = [meta(T1), turn(None), w.count([300, 0, 0], [300, 0, 0])];
    write(&codex.join("sessions/2023/11/14/one.jsonl"), &lines);
    assert!(w.look().is_done);
    assert_eq!(w.by_account(0), [(None, 1), (Some(second), 20)]);
    assert_eq!(w.by_account(1), [(None, 0), (Some(third), 300)]);
    assert_eq!(w.look().bytes, 0);

    // The account goes, and its folder with it. What was counted there stays, and the days that
    // come don't wait for it.
    let without = || -> Vec<Source> {
        let sources = w.sources().into_iter();
        sources.filter(|one| one.account != Some(second)).collect()
    };
    fs::rename(&own, w.home.path().join("trash")).unwrap();
    let look = || {
        let look = read_session_files(&w.b.store, &without(), &TimeZone::UTC, &|| false);
        assert!(look.unwrap().is_done);
    };
    look();
    w.b.clock.advance(2 * DAY);
    look();
    assert_eq!((on(&w, 0), on(&w, 1)), (Some(0), Some(0)));
    assert_eq!(w.by_account(0), [(None, 1), (Some(second), 20)]);
    assert_eq!(w.tokens().programs[0].not_read, 0);
}

#[test]
fn a_conversation_that_was_copied_to_another_account_counts_once_for_the_first() {
    let w = World::new();
    let (second, own) = w.account(AiProgram::Claude, "second");
    let old = |id: &str, back: i64| {
        let mut line = w.answer(RUN, id, [10, 0, 0, 0]);
        line["timestamp"] = json!(time(w.b.clock.now() - back * DAY));
        line
    };
    // Long ago it was copied, and then it went on there on the same day.
    let copy = own.join("projects/one/one.jsonl");
    write(
        &copy,
        &[old("msg_1", 20), old("msg_2", 20), old("msg_3", 1)],
    );
    // Read first is the first account in the list, also if its file is the newer one.
    write(&w.claude("one.jsonl"), &[old("msg_1", 20)]);
    assert_eq!(w.look().too_old, 0);
    assert_eq!(w.by_account(0), [(None, 10), (Some(second), 20)]);
    assert_eq!((on(&w, 20), on(&w, 1)), (Some(20), Some(10)));

    // One that is copied later, into the folder of an account that is new by then.
    w.b.clock.advance(20 * DAY);
    w.look();
    let (third, own) = w.account(AiProgram::Claude, "third");
    write(&own.join("projects/one/one.jsonl"), &[]);
    fs::copy(&copy, own.join("projects/one/one.jsonl")).unwrap();
    write(
        &own.join("projects/one/one.jsonl"),
        &[w.answer(RUN, "msg_4", [500, 0, 0, 0])],
    );
    assert_eq!(w.look().too_old, 3);
    let all = [(None, 10), (Some(second), 20), (Some(third), 500)];
    assert_eq!(w.by_account(0), all);
    assert_eq!((on(&w, 40), on(&w, 21)), (Some(20), Some(10)));
    w.look();
    assert_eq!(w.by_account(0), all);
}

#[test]
fn a_folder_that_two_accounts_share_counts_once() {
    let w = World::new();
    let (second, own) = w.account(AiProgram::Claude, "second");
    let (third, other) = w.account(AiProgram::Claude, "third");
    let line = |id: &str, read| [w.answer(RUN, id, [read, 0, 0, 0])];
    let usual = w.claude("one.jsonl");
    write(&usual, &line("msg_1", 1));
    fs::write(w.claude("two.jsonl.zst"), "packed").unwrap();
    changed(&w.claude("two.jsonl.zst"), w.b.clock.now());
    // All of it, and one project of it.
    let project = usual.parent().unwrap();
    symlink(project.parent().unwrap(), own.join("projects")).unwrap();
    write(&other.join("projects/one/one.jsonl"), &line("msg_2", 20));
    symlink(project, other.join("projects/shared")).unwrap();
    let not_read = || w.tokens().programs[0].not_read;
    assert!(w.look().is_done);
    let read = |second_read| [(None, 1), (Some(second), second_read), (Some(third), 20)];
    assert_eq!((w.by_account(0), not_read()), (read(0).into(), 1));
    // What comes while it is looked at is for the same account.
    let come = Cell::new(false);
    let meanwhile = || {
        if !come.replace(true) {
            write(&usual, &line("msg_3", 0));
        }
        false
    };
    write(&usual, &line("msg_4", 0));
    write(&other.join("projects/one/one.jsonl"), &line("msg_5", 0));
    let look = read_session_files(&w.b.store, &w.sources(), &TimeZone::UTC, &meanwhile);
    assert!(look.unwrap().is_done);
    assert_eq!(w.tokens().programs[0].accounts[1].counts, Counts::default());
    w.look();
    assert_eq!(w.tokens().programs[0].accounts[1].counts, Counts::default());

    // It gets one of its own, with a copy of all of that in it.
    fs::remove_file(own.join("projects")).unwrap();
    write(&own.join("projects/one/one.jsonl"), &line("msg_1", 1));
    write(&own.join("projects/one/one.jsonl"), &line("msg_6", 300));
    w.b.clock.advance(DAY);
    w.look();
    assert_eq!((w.by_account(0), not_read()), (read(300).into(), 1));
    assert_eq!(on(&w, 0), Some(0));
}

#[test]
fn two_programs_can_have_the_same_folder() {
    let w = World::new();
    let shared = w.claude("one.jsonl");
    write(&shared, &[w.answer(RUN, "msg_1", [1, 0, 0, 0])]);
    let lines = [meta(T1), turn(None), w.count([20, 0, 0], [20, 0, 0])];
    write(&w.claude("two.jsonl"), &lines);
    fs::create_dir_all(w.home.path().join(".codex")).unwrap();
    let folder = shared.parent().unwrap().parent().unwrap();
    symlink(folder, w.home.path().join(".codex/sessions")).unwrap();
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 1);
    assert_eq!(w.of(AiProgram::Codex).read, 20);
}

#[test]
fn the_folder_of_an_account_can_be_that_of_the_usual_sign_in_too() {
    let w = World::new();
    let (second, own) = w.account(AiProgram::Claude, "second");
    write(
        &own.join("projects/one/one.jsonl"),
        &[w.answer(RUN, "msg_1", [5, 0, 0, 0])],
    );
    // By the same path, and by a link.
    let link = w.home.path().join("link");
    symlink(&own, &link).unwrap();
    for claude in [own, link] {
        let mut places = Places::under(w.home.path());
        places.folders.push((AiProgram::Claude, claude));
        let sources = Source::all(&places, &w.b.store.accounts().unwrap());
        let look = || {
            let look = read_session_files(&w.b.store, &sources, &TimeZone::UTC, &|| false);
            assert!(look.as_ref().unwrap().is_done);
            look.unwrap().bytes
        };
        look();
        assert_eq!(look(), 0, "nothing is read twice");
        assert_eq!(w.by_account(0), [(None, 5), (Some(second), 0)]);
        assert_eq!(on(&w, 0), Some(5));
    }
}

// ---- Claude Code ----

#[test]
fn an_answer_of_claude_with_several_lines_counts_once() {
    let w = World::new();
    let mut words = w.answer(RUN, "msg_1", [10, 1, 3000, 400]);
    words["type"] = json!("user");
    words["message"] = json!(format!(
        "Say \"assistant\" and \"output_tokens\": 5, {SECRET}"
    ));
    // What came back from a helper has its numbers too. Its answers are in its own file.
    let mut helped = w.answer(RUN, "msg_y", [9, 9, 9, 9]);
    helped["type"] = json!("user");
    helped["toolUseResult"] = json!({ "usage": { "output_tokens": 9 } });
    let mut own = w.answer(RUN, "msg_x", [7, 7, 7, 7]);
    own["message"]["model"] = json!("<synthetic>");
    let one = w.claude(&format!("{RUN}.jsonl"));
    write(
        &one,
        &[
            json!({ "type": "summary", "summary": SECRET }),
            words,
            helped,
            w.answer(RUN, "msg_1", [10, 1, 3000, 400]),
            w.answer(RUN, "msg_1", [10, 1, 3000, 400]),
            // The last line has it all.
            w.answer(RUN, "msg_1", [10, 250, 3000, 400]),
            own,
            w.answer(RUN, "msg_2", [5, 20, 3400, 0]),
            w.answer(RUN, "msg_3", [0, 0, 0, 0]),
        ],
    );
    // What a helper did is a part of the same session.
    let helper = w.claude(&format!("{RUN}/subagents/agent-a1.jsonl"));
    write(&helper, &[w.answer(RUN, "msg_4", [100, 100, 0, 0])]);
    assert_eq!(w.look().files, 2);
    assert_eq!(w.of(AiProgram::Claude), counts(515, 370, 6400, 1));
    assert_eq!(w.not_understood(0), 0);
    let models = w.tokens().models;
    assert_eq!(models.len(), 1);
    assert_eq!(models[0].name.as_deref(), Some("claude-opus-5-6"));
}

/// Each price that something goes by, with what was new in it, and what of that is kept.
fn rates(w: &World) -> Vec<String> {
    let rows = "SELECT rate || ' ' || input || ' ' || cache_write || ' ' || cache_write_long
                FROM token_days WHERE input > 0 ORDER BY rate, input";
    let rows = w.b.store.read(|c| {
        let mut rows = c.prepare(rows)?;
        let rows = rows.query_map([], |r| r.get(0))?;
        Ok(rows.collect::<Result<_, _>>()?)
    });
    rows.unwrap()
}

/// The program removes its files after a month, and then nobody can look this up any more.
#[test]
fn what_an_answer_of_claude_says_about_its_price_is_kept() {
    let w = World::new();
    let line = |id: &str, used, change: &dyn Fn(&mut Value)| {
        let mut line = w.answer(RUN, id, used);
        change(&mut line["message"]["usage"]);
        line
    };
    let parts = |short: i64, long: i64| json!({ "ephemeral_5m_input_tokens": short, "ephemeral_1h_input_tokens": long });
    write(
        &w.claude("one.jsonl"),
        &[
            line("msg_1", [1, 0, 0, 0], &|_| ()),
            line("msg_2", [2, 0, 0, 50], &|usage| {
                usage["speed"] = json!("fast");
                usage["cache_creation"] = parts(20, 30);
            }),
            // Which part of it is kept for how long isn't said, or not in a way that adds up.
            line("msg_3", [3, 0, 0, 50], &|usage| {
                usage["cache_creation"] = json!(null);
            }),
            line("msg_4", [4, 0, 0, 50], &|usage| {
                usage["cache_creation"] = parts(20, 31);
            }),
            // A long request, and one that ran only in one country.
            line("msg_5", [5, 0, 100_000, 0], &|usage| {
                usage["speed"] = json!("standard");
            }),
            line("msg_6", [6, 0, 0, 0], &|usage| {
                usage["speed"] = json!("standard");
                usage["service_tier"] = json!("priority");
                usage["inference_geo"] = json!("us");
            }),
            // What is no word is nobody's price, and nothing of it is kept.
            line("msg_8", [8, 0, 0, 0], &|usage| {
                usage["speed"] = json!({ "is": 2 });
            }),
            line("msg_7", [7, 0, 0, 0], &|usage| {
                usage["speed"] = json!(format!("As {SECRET}"));
            }),
        ],
    );
    w.look();
    assert_eq!(
        rates(&w),
        [
            " 1 0 0",
            "fast 2 50 30",
            "kept-unsaid 7 100 0",
            "other 15 0 0",
            "standard over-100k 5 0 0",
            "standard tier-priority geo-us 6 0 0",
        ]
    );
    assert_eq!(w.not_understood(0), 0);
}

#[test]
fn what_tools_have_written_beside_a_session_isnt_one() {
    let w = World::new();
    let line = |id| [w.answer(RUN, id, [1, 0, 0, 0])];
    for name in [
        format!("{RUN}/tool-results/out.jsonl"),
        format!("{RUN}/mcp-tasks/out.jsonl"),
        "connector-downloads/out.jsonl".into(),
        "memory/notes.jsonl".into(),
    ] {
        write(&w.claude(&name), &line("msg_no"));
    }
    write(&w.claude("one.txt"), &line("msg_no"));
    write(
        &w.home.path().join(".claude/history.jsonl"),
        &line("msg_no"),
    );
    write(
        &w.claude(&format!("{RUN}/subagents/agent-a.jsonl")),
        &line("msg_1"),
    );
    // One that Claude Code has set aside, because another took its place.
    write(
        &w.claude(&format!("{RUN}.jsonl.superseded-1700")),
        &line("msg_2"),
    );
    // A link can lead anywhere, or in a circle.
    let elsewhere = w.home.path().join("elsewhere");
    write(&elsewhere.join("one.jsonl"), &line("msg_no"));
    symlink(&elsewhere, w.claude("linked")).unwrap();
    symlink(elsewhere.join("one.jsonl"), w.claude("linked.jsonl")).unwrap();
    symlink(w.home.path(), w.claude(&format!("{RUN}/subagents/circle"))).unwrap();
    assert_eq!(w.look().files, 2);
    assert_eq!(w.of(AiProgram::Claude).read, 2);
    // Two of the links. Behind the third is no folder of a session, only a file beside one.
    assert_eq!(w.tokens().programs[0].not_read, 2);
}

#[test]
fn a_link_that_isnt_followed_is_said_if_something_is_behind_it() {
    let w = World::new();
    let line = |id| [w.answer(RUN, id, [1, 0, 0, 0])];
    let not_read = || w.tokens().programs[0].not_read;
    write(&w.claude("one.jsonl"), &line("msg_1"));
    // Behind these is nothing, no session, or what is read anyway.
    symlink(w.home.path().join("nowhere"), w.claude("nothing")).unwrap();
    symlink(w.home.path().join("nowhere"), w.claude("nothing.jsonl")).unwrap();
    symlink(w.claude("one.jsonl"), w.claude("two.jsonl")).unwrap();
    symlink(w.claude(""), w.claude("").with_file_name("other-project")).unwrap();
    let notes = w.home.path().join("notes.txt");
    fs::write(&notes, SECRET).unwrap();
    symlink(&notes, w.claude("notes.txt")).unwrap();
    symlink(w.home.path(), w.claude("tool-results")).unwrap();
    w.look();
    assert_eq!((w.of(AiProgram::Claude).read, not_read()), (1, 0));

    let elsewhere = w.home.path().join("elsewhere");
    write(&elsewhere.join("one.jsonl"), &line("msg_2"));
    let linked = w.claude("").with_file_name("linked-project");
    symlink(&elsewhere, &linked).unwrap();
    w.look();
    w.look();
    assert_eq!((w.of(AiProgram::Claude).read, not_read()), (1, 1));
    // Old work still settles.
    w.b.clock.advance(DAY);
    w.look();
    assert_eq!(on(&w, 0), Some(0));
    assert_eq!(
        w.skipped(AiProgram::Claude),
        ["The link leads outside the session folders."]
    );
    let settled = "SELECT settled FROM token_folders WHERE program = 'claude'";
    let settled =
        w.b.store
            .read(|c| Ok(c.query_row(settled, [], |r| r.get::<_, i64>(0))?));
    assert_eq!(settled.unwrap(), w.b.clock.now() - 7 * DAY);
    // The whole folder can be a link, for whoever keeps it on another disk.
    let w = World::new();
    let elsewhere = w.home.path().join("elsewhere");
    write(
        &elsewhere.join("p/one.jsonl"),
        &[w.answer(RUN, "msg_1", [1, 0, 0, 0])],
    );
    fs::create_dir_all(w.home.path().join(".claude")).unwrap();
    symlink(&elsewhere, w.home.path().join(".claude/projects")).unwrap();
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 1);
    assert_eq!(w.tokens().programs[0].not_read, 0);
}

/// Linux notes in steps of up to 10 ms when a file was made. Two files of the same step would
/// be the same age.
fn a_moment() {
    thread::sleep(Duration::from_millis(20));
}

#[test]
fn what_was_copied_from_another_session_counts_there() {
    let w = World::new();
    let first = |run| {
        [
            w.answer(run, "msg_1", [10, 0, 0, 0]),
            w.answer(run, "msg_2", [10, 0, 0, 0]),
        ]
    };
    write(&w.claude("z-first.jsonl"), &first(RUN));
    a_moment();
    // Its name comes before that of the first, and it is newer.
    write(&w.claude("a-copy.jsonl"), &first(OTHER));
    write(
        &w.claude("a-copy.jsonl"),
        &[w.answer(OTHER, "msg_3", [100, 0, 0, 0])],
    );
    w.look();
    assert_eq!(w.of(AiProgram::Claude), counts(120, 0, 0, 2));
    assert_eq!(per_run(&w), [(RUN.into(), 20), (OTHER.into(), 100)]);

    // Whichever way they come out of the folder, the first one is read first.
    let w = World::new();
    for nr in 0..8 {
        let line = |run| [w.answer(run, &format!("msg_{nr}"), [1, 0, 0, 0])];
        write(&w.claude(&format!("first-{nr}.jsonl")), &line(RUN));
        a_moment();
        write(&w.claude(&format!("copy-{nr}.jsonl")), &line(OTHER));
    }
    w.look();
    assert_eq!(per_run(&w), [(RUN.into(), 8)]);
}

#[test]
fn folders_are_looked_into_only_so_deep() {
    let w = World::new();
    let sessions = w.home.path().join(".codex/sessions");
    let deep = |folders: usize| {
        sessions
            .join(vec!["f"; folders].join("/"))
            .join("one.jsonl")
    };
    write(
        &deep(8),
        &[meta(T1), turn(None), w.count([1, 0, 0], [1, 0, 0])],
    );
    write(
        &deep(9),
        &[meta(T2), turn(None), w.count([10, 0, 0], [10, 0, 0])],
    );
    w.look();
    w.look();
    let codex = &w.tokens().programs[1];
    // What is deeper is said.
    assert_eq!((codex.counts.read, codex.not_read), (1, 1));
    w.b.clock.advance(DAY);
    w.look();
    assert_eq!(on(&w, 0), Some(0));
    assert_eq!(w.skipped(AiProgram::Codex), ["The folder is too deep."]);
}

#[test]
fn what_is_kept_for_later_can_be_said_in_two_parts() {
    let w = World::new();
    let mut line = w.answer(RUN, "msg_1", [1, 0, 0, 0]);
    let usage = line["message"]["usage"].as_object_mut().unwrap();
    usage.remove("cache_creation_input_tokens");
    usage["cache_creation"] =
        json!({ "ephemeral_5m_input_tokens": 30, "ephemeral_1h_input_tokens": 400 });
    write(&w.claude("one.jsonl"), &[line]);
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 431);
}

/// A part of an answer, as it stands in the `iterations` of its line.
fn part(kind: &str, model: Option<&str>, used: [i64; 4]) -> Value {
    let mut part = json!({
        "type": kind, "input_tokens": used[0], "output_tokens": used[1],
        "cache_read_input_tokens": used[2], "cache_creation_input_tokens": used[3]
    });
    if let Some(model) = model {
        part["model"] = json!(model);
    }
    part
}

/// What each model read, wrote and read again.
fn by_model(w: &World) -> Vec<(String, [i64; 3])> {
    let models = w.tokens().models.into_iter();
    let mut models: Vec<_> = models
        .map(|one| {
            let Counts {
                read,
                written,
                read_again,
                ..
            } = one.counts;
            (one.name.unwrap_or_default(), [read, written, read_again])
        })
        .collect();
    models.sort();
    models
}

/// What was new in what each run read.
fn per_run(w: &World) -> Vec<(String, i64)> {
    let per_run = "SELECT run, sum(input) FROM token_days GROUP BY run ORDER BY run";
    let rows = w.b.store.read(|c| {
        let mut statement = c.prepare(per_run)?;
        let rows = statement.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<Result<_, _>>()?)
    });
    rows.unwrap()
}

#[test]
fn an_adviser_and_a_summary_count_beside_the_answer_that_asked_for_them() {
    let w = World::new();
    let adviser = Some("claude-fable-5-2");
    let mut line = w.answer(RUN, "msg_1", [3, 30, 300, 40]);
    // The numbers of the answer are those of its own parts, and of nothing else.
    line["message"]["usage"]["iterations"] = json!([
        part("message", None, [1, 10, 100, 40]),
        part("advisor_message", adviser, [5000, 600, 70, 8]),
        part("compaction", None, [20_000, 900, 0, 0]),
        part("message", None, [2, 20, 200, 0]),
        part("advisor_message", adviser, [100, 1, 0, 0]),
    ]);
    // It stands there once for each part of what was said.
    write(&w.claude("one.jsonl"), &[line.clone(), line.clone()]);
    w.look();
    let opus = || ("claude-opus-5-6".to_owned(), [20_043, 930, 300]);
    let fable = || ("claude-fable-5-2".to_owned(), [5108, 601, 70]);
    assert_eq!(by_model(&w), [fable(), opus()]);
    assert_eq!(w.not_understood(0), 0);

    // The program copies the last answer into the session that goes on after a summary: its own
    // numbers are 0 there, and those of its parts are not. Nothing of that is new.
    let mut copy = line.clone();
    copy["message"]["id"] = json!("msg_2");
    for name in [
        "input_tokens",
        "output_tokens",
        "cache_read_input_tokens",
        "cache_creation_input_tokens",
    ] {
        copy["message"]["usage"][name] = json!(0);
    }
    write(&w.claude("one.jsonl"), &[copy]);
    // A part that nobody knows is said, and so is one that can't be a number. The rest counts.
    let mut strange = w.answer(RUN, "msg_3", [1, 1, 0, 0]);
    strange["message"]["usage"]["iterations"] = json!([
        part("message", None, [1, 1, 0, 0]),
        part("guess", None, [7, 7, 7, 7]),
    ]);
    let mut broken = w.answer(RUN, "msg_4", [1, 1, 0, 0]);
    broken["message"]["usage"]["iterations"] = json!([
        part("advisor_message", adviser, [-7, 7, 7, 7]),
        part("advisor_message", adviser, [10, 1, 0, 0]),
    ]);
    let mut nothing = w.answer(RUN, "msg_5", [1, 1, 0, 0]);
    nothing["message"]["usage"]["iterations"] = json!(null);
    write(&w.claude("one.jsonl"), &[strange, broken, nothing]);
    w.look();
    let opus = ("claude-opus-5-6".to_owned(), [20_046, 933, 300]);
    let fable = ("claude-fable-5-2".to_owned(), [5118, 602, 70]);
    assert_eq!(by_model(&w), [fable, opus]);
    assert_eq!(w.not_understood(0), 2);
}

/// Only the whole answer says how fast it was and where, and only its parts say how long each
/// question was.
#[test]
fn the_price_of_an_answer_goes_by_all_of_it_and_by_its_parts() {
    let w = World::new();
    let line = |id: &str, speed: &str, parts: &[(&str, i64)]| {
        let whole = parts.iter().filter(|(kind, _)| *kind == "message");
        let mut line = w.answer(RUN, id, [whole.map(|(_, read)| read).sum(), 0, 0, 0]);
        let usage = &mut line["message"]["usage"];
        usage["speed"] = json!(speed);
        usage["service_tier"] = json!("priority");
        usage["inference_geo"] = json!("us");
        let parts = parts
            .iter()
            .map(|(kind, read)| part(kind, None, [*read, 0, 0, 0]));
        usage["iterations"] = parts.collect();
        line
    };
    // The one that was asked has a tier of its own, and nobody says whether it was fast too.
    let asks = [("message", 1), ("advisor_message", 20)];
    let two = [("message", 60_000), ("message", 60_001)];
    let long_and_short = [("message", 150_000), ("message", 5)];
    write(
        &w.claude("one.jsonl"),
        &[
            line("msg_1", "fast", &asks),
            line("msg_2", "standard", &asks),
            line("msg_3", "standard", &long_and_short),
        ],
    );
    // An earlier or a later line of an answer can leave its parts out. It still counts once.
    let whole = line("msg_4", "standard", &two);
    let mut bare = whole.clone();
    bare["message"]["usage"]["iterations"] = json!(null);
    write(&w.claude("one.jsonl"), &[bare.clone(), whole, bare]);
    // The whole says nothing of its price, and the summary does.
    let mut silent = line("msg_5", "standard", &[("message", 7), ("compaction", 30)]);
    let usage = &mut silent["message"]["usage"];
    for word in ["speed", "service_tier", "inference_geo"] {
        usage[word] = json!(null);
    }
    usage["iterations"][1]["service_tier"] = json!("priority");
    // One of its questions can't be read, so nobody knows how long each was.
    let mut torn = line("msg_6", "standard", &[("message", 150_001), ("message", 0)]);
    torn["message"]["usage"]["iterations"] = json!([
        part("message", None, [90_001, 0, 0, 0]),
        part("message", None, [-1, 0, 0, 0]),
    ]);
    write(&w.claude("one.jsonl"), &[silent, torn]);
    w.look();
    assert_eq!(
        rates(&w),
        [
            " 7 0 0",
            "beside-fast geo-us 20 0 0",
            "fast tier-priority geo-us 1 0 0",
            "standard geo-us 20 0 0",
            "standard tier-priority geo-us 1 0 0",
            "standard tier-priority geo-us over-32k 120001 0 0",
            "standard tier-priority geo-us over-some 300006 0 0",
            "tier-priority 30 0 0",
        ]
    );
    assert_eq!(w.not_understood(0), 1);
}

#[test]
fn a_line_that_says_from_which_session_it_was_copied_counts_for_that_one() {
    let w = World::new();
    let copied = |from: Value| {
        let mut line = w.answer(OTHER, "msg_1", [10, 0, 0, 0]);
        line["forkedFrom"] = from;
        line
    };
    // The first session is gone, or somebody reads the copy before it.
    write(
        &w.claude("copy.jsonl"),
        &[
            copied(json!({ "sessionId": RUN, "messageUuid": "0" })),
            w.answer(OTHER, "msg_2", [100, 0, 0, 0]),
        ],
    );
    w.look();
    write(
        &w.claude("first.jsonl"),
        &[w.answer(RUN, "msg_1", [10, 0, 0, 0])],
    );
    w.look();
    assert_eq!(per_run(&w), [(RUN.into(), 10), (OTHER.into(), 100)]);

    // Whatever else stands there says nothing, and the line counts for its own session.
    let w = World::new();
    for (nr, from) in [
        json!(null),
        json!({}),
        json!({ "sessionId": null }),
        json!({ "sessionId": "" }),
        json!({ "sessionId": 42 }),
        json!({ "sessionId": format!("the {SECRET} one") }),
        json!(SECRET),
    ]
    .into_iter()
    .enumerate()
    {
        let mut line = copied(from);
        line["message"]["id"] = json!(format!("msg_{nr}"));
        write(&w.claude("copy.jsonl"), &[line]);
    }
    w.look();
    assert_eq!(per_run(&w), [(OTHER.into(), 70)]);
    assert_eq!(w.not_understood(0), 0);
}

#[test]
fn how_a_helper_is_getting_on_counts_once_with_its_own_file_or_without() {
    let progress = |answer: Value| {
        json!({
            "type": "progress", "sessionId": answer["sessionId"], "timestamp": answer["timestamp"],
            "data": { "type": "agent_progress", "prompt": SECRET, "message": answer }
        })
    };
    let w = World::new();
    let mut begun = progress(w.answer(RUN, "msg_1", [10, 1, 0, 0]));
    begun["data"]["message"]["sessionId"].take();
    let mut asked = progress(w.answer(RUN, "msg_no", [9, 9, 9, 9]));
    asked["data"]["message"] = json!({ "type": "user", "message": { "content": SECRET },
        "toolUseResult": { "usage": { "output_tokens": 9 } } });
    let hook = json!({ "type": "progress", "sessionId": RUN, "data": { "type": "hook_progress",
        "command": "say \"output_tokens\"" } });
    let session = w.claude(&format!("{RUN}.jsonl"));
    write(&session, &[begun, asked, hook]);
    w.look();
    assert_eq!(w.of(AiProgram::Claude), counts(10, 1, 0, 1));
    // The whole of it stands in the helper's own file.
    let helper = w.claude(&format!("{RUN}/subagents/agent-a.jsonl"));
    write(&helper, &[w.answer(RUN, "msg_1", [10, 41, 0, 0])]);
    w.look();
    assert_eq!(w.of(AiProgram::Claude), counts(10, 41, 0, 1));
    assert_eq!(w.not_understood(0), 0);
    let mut broken = progress(w.answer(RUN, "msg_2", [10, 1, 0, 0]));
    broken["data"]["message"]["message"]["usage"]["input_tokens"] = json!(SECRET);
    write(&session, &[broken]);
    w.look();
    assert_eq!(w.not_understood(0), 1);
}

#[test]
fn a_name_that_isnt_from_the_models_maker_goes_with_that_of_the_request() {
    let w = World::new();
    let line = |id: &str, request: Value| {
        let mut line = w.answer(RUN, id, [10, 0, 0, 0]);
        line["requestId"] = request;
        line
    };
    write(
        &w.claude("one.jsonl"),
        &[
            // Something in between gives each answer the same name.
            line("gateway", json!("req_1")),
            line("gateway", json!("req_1")),
            line("gateway", json!("req_2")),
            // Nobody can tell whether these are two.
            line("gateway", json!(null)),
            line("gateway", json!("")),
            // The maker's own names are never given twice.
            line("msg_1", json!("req_3")),
            line("msg_1", json!("req_4")),
            line("msg_1", json!(null)),
        ],
    );
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 30);
    assert_eq!(w.not_understood(0), 2);
}

/// What is kept for later is said only in two parts.
fn parted(line: &mut Value, [short, long]: [i64; 2]) {
    let usage = &mut line["message"]["usage"];
    usage["cache_creation_input_tokens"].take();
    usage["cache_creation"] =
        json!({ "ephemeral_5m_input_tokens": short, "ephemeral_1h_input_tokens": long });
}

#[test]
fn a_line_in_another_form_is_never_a_number() {
    let w = World::new();
    let good = || w.answer(RUN, "msg_1", [1, 1, 0, 0]);
    let with = |change: &dyn Fn(&mut Value)| {
        let mut line = w.answer(RUN, "msg_2", [50, 50, 0, 0]);
        change(&mut line);
        line
    };
    let odd = [
        with(&|line| line["message"]["usage"]["input_tokens"] = json!("50")),
        with(&|line| line["message"]["usage"]["input_tokens"] = json!(5.5)),
        with(&|line| line["message"]["usage"]["output_tokens"] = json!(-1)),
        with(&|line| line["message"]["usage"]["output_tokens"] = json!(2_000_000_000)),
        with(&|line| line["message"]["usage"] = json!({ "tokens_in": 5, "output_tokens": 5 })),
        with(&|line| line["message"]["usage"] = json!(null)),
        // Two parts that are no numbers, or none together.
        with(&|line| parted(line, [i64::MAX, 1])),
        with(&|line| parted(line, [-5, 55])),
        with(&|line| line["message"]["id"] = json!(null)),
        with(&|line| line["message"] = json!(SECRET)),
        with(&|line| line["sessionId"] = json!(format!("the {SECRET} session"))),
        with(&|line| line["sessionId"] = json!(null)),
        with(&|line| line["timestamp"] = json!(SECRET)),
        with(&|line| line["timestamp"] = json!(1_700_000_000)),
        // A kind of line that nobody knew yet.
        with(&|line| line["type"] = json!("answer")),
    ];
    let one = w.claude("one.jsonl");
    write(&one, &[good()]);
    write(&one, &odd);
    append(&one, &format!("{{\"type\":\"assistant\",\"{SECRET}\n"));
    w.look();
    assert_eq!(w.of(AiProgram::Claude), counts(1, 1, 0, 1));
    assert_eq!(w.not_understood(0), i64::try_from(odd.len()).unwrap() + 1);
    // A second look doesn't make it more.
    w.look();
    assert_eq!(w.not_understood(0), i64::try_from(odd.len()).unwrap() + 1);
}

#[test]
fn a_time_that_no_answer_can_have_isnt_understood() {
    let w = World::new();
    let now = w.b.clock.now();
    let at = |id: &str, at: Ms| {
        let mut line = w.answer(RUN, id, [1, 0, 0, 0]);
        line["timestamp"] = json!(time(at));
        line
    };
    let begin = 1_577_836_800_000;
    write(
        &w.claude("one.jsonl"),
        &[
            at("msg_1", begin - 1),
            at("msg_2", begin),
            at("msg_3", now + DAY),
            at("msg_4", now + DAY + 1),
            at("msg_5", 0),
        ],
    );
    w.look();
    assert_eq!(w.not_understood(0), 3);
    let sum = "SELECT sum(input) FROM token_days";
    let sum =
        w.b.store
            .read(|c| Ok(c.query_row(sum, [], |r| r.get::<_, i64>(0))?));
    assert_eq!(sum.unwrap(), 2);
}

#[test]
fn of_a_models_name_only_what_the_maker_calls_it_is_kept() {
    let w = World::new();
    let names = [
        ("claude-opus-5-6", "claude-opus-5-6"),
        ("anthropic/claude-opus-5-6", "anthropic/claude-opus-5-6"),
        ("accounts/somebody/models/one", "one"),
        ("home/somebody/models/two.gguf", "two.gguf"),
        ("/Users/somebody/three.gguf", "three.gguf"),
        ("four/", ""),
        ("one/two/", ""),
        ("somebody@example.com/a/five", "five"),
    ];
    for (nr, (name, _)) in names.iter().enumerate() {
        let mut line = w.answer(RUN, &format!("msg_{nr}"), [1, 0, 0, 0]);
        line["message"]["model"] = json!(name);
        write(&w.claude("one.jsonl"), &[line]);
    }
    let lines = [meta(T1), turn(None), w.count([1, 0, 0], [1, 0, 0])];
    let mut lines = lines.to_vec();
    lines[1]["payload"]["model"] = json!("home/somebody/six");
    lines.push(record(&w, T1, "resp_1", [2, 0, 0], [1, 0, 0]));
    lines[3]["payload"]["model"] = json!("home/somebody/seven");
    write(&w.codex("one.jsonl"), &lines);
    w.look();
    let mut wanted: Vec<&str> = names.iter().map(|(_, kept)| *kept).collect();
    wanted.extend(["six", "seven"]);
    wanted.sort_unstable();
    wanted.dedup();
    let models = by_model(&w);
    let kept: Vec<&str> = models.iter().map(|(name, _)| &**name).collect();
    assert_eq!(kept, wanted);
}

// ---- Codex ----

/// Made from the time, one after the other.
const T1: &str = "018bcfe5-6800-7000-8000-000000000001";
const T2: &str = "018bcfe5-6801-7000-8000-000000000002";
const T3: &str = "018bcfe5-6802-7000-8000-000000000003";
const T4: &str = "018bcfe5-6803-7000-8000-000000000004";

#[test]
fn codex_says_the_sum_and_what_the_last_request_took() {
    let w = World::new();
    let one = w.codex("rollout-one.jsonl");
    write(
        &one,
        &[
            meta(T1),
            turn(Some(T2)),
            json!({ "type": "event_msg", "payload": { "type": "token_count", "info": null } }),
            // What another session had used until then, and nothing since.
            w.count([700, 0, 70], [0, 0, 0]),
            w.count([1000, 200, 50], [1000, 200, 50]),
            // The same again, as it comes when only the limits have changed.
            w.count([1000, 200, 50], [1000, 200, 50]),
            json!({ "type": "event_msg", "payload": {
                "type": "agent_message", "message": format!("\"token_count\" {SECRET}") } }),
            w.count([3000, 1200, 80], [2000, 1000, 30]),
        ],
    );
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(1800, 80, 1200, 1), 12000, false)
    );
    // It goes by what came before, also in the next look.
    write(&one, &[w.count([3500, 1500, 90], [500, 300, 10])]);
    let look = w.look();
    assert_eq!(look.files, 1);
    assert!(look.bytes < 1000);
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(2000, 90, 1500, 1), 13450, false)
    );
    assert_eq!(w.not_understood(1), 0);
    assert_eq!(w.tokens().models[0].name.as_deref(), Some("gpt-5.5"));
}

/// What a price would go by, and how hard the model thought. Its hooks say neither.
#[test]
fn codex_says_its_tier_with_the_settings_and_its_effort_with_each_turn() {
    let w = World::new();
    // Only of somebody in the crew.
    let new = json!({ "name": "agent-a", "family": "one" });
    let new = serde_json::from_value(new).unwrap();
    let (agent, _) = w.b.store.add_crew(&owner_ctx(), new).unwrap();
    let session = SignOn {
        program: "codex".into(),
        folder: w.home.path().into(),
        worktree: None,
        external_id: Some(T1.into()),
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    w.b.store.start_session(agent, session).unwrap();
    let turn = |effort: &str| {
        let mut turn = turn(None);
        turn["timestamp"] = json!(w.time());
        turn["payload"]["effort"] = json!(effort);
        turn
    };
    let settings = |thread: &str, tier: Value| {
        json!({ "type": "event_msg", "payload": { "type": "thread_settings_applied",
            "thread_id": thread,
            "thread_settings": { "model": "gpt-5.5", "cwd": SECRET, "service_tier": tier } } })
    };
    let file = w.codex("one.jsonl");
    write(
        &file,
        &[meta(T1), turn("high"), w.count([1, 0, 0], [1, 0, 0])],
    );
    write(&file, &[settings(T1, json!("priority")), turn("high")]);
    // That of another session says nothing about this one.
    write(&file, &[settings(T2, json!("flex"))]);
    w.look();
    write(&file, &[w.count([21, 0, 0], [20, 0, 0]), turn("low")]);
    // What is no word is none that is kept, and the numbers beside it count.
    write(
        &file,
        &[
            settings(T1, json!({ "is": SECRET })),
            turn("The xylophone has said it"),
        ],
    );
    write(&file, &[w.count([321, 0, 0], [300, 0, 0])]);
    w.look();
    assert_eq!(
        rates(&w),
        [" 1 0 0", "tier-other 300 0 0", "tier-priority 20 0 0"]
    );
    // The same file from the beginning, as another one: nothing of it is noted twice.
    fs::copy(&file, w.codex("two.jsonl")).unwrap();
    w.look();
    let efforts = "SELECT group_concat(effort || ' ' || said_by, ', ') FROM
                   (SELECT * FROM run_models WHERE run = ?1 ORDER BY id)";
    let noted = || {
        let noted =
            w.b.store
                .read(|c| Ok(c.query_row(efforts, [T1], |r| r.get::<_, String>(0))?));
        noted.unwrap()
    };
    assert_eq!(noted(), "high file, low file");
    // A turn from before that is read late is no reason to leave out what is said now.
    let says = |effort: &str| {
        let from = Place {
            program: "codex".into(),
            folder: w.home.path().into(),
            worktree: None,
            session: Some(T1.into()),
            program_run: None,
            settings: None,
        };
        let with = RunsWith::said(None, Some(effort)).unwrap();
        let spot = Spot::look_up(&from).unwrap();
        w.b.store.runs_with(&spot, &with, ToldBy::Start).unwrap();
    };
    says("max");
    let mut before = turn("medium");
    before["timestamp"] = json!(time(w.b.clock.now() - 1_000));
    write(&file, &[before]);
    w.look();
    says("medium");
    says("medium");
    let late = "high file, low file, max start, medium file, medium start";
    assert_eq!(noted(), late);
    assert_eq!(w.not_understood(1), 0);
}

#[test]
fn what_doesnt_add_up_in_a_file_of_codex_isnt_counted() {
    let w = World::new();
    let mut other_total = w.count([10, 0, 5], [10, 0, 5]);
    other_total["payload"]["info"]["last_token_usage"]["total_tokens"] = json!(20);
    let mut no_last = w.count([10, 0, 5], [10, 0, 5]);
    no_last["payload"]["info"]["last_token_usage"] = json!(null);
    write(
        &w.codex("one.jsonl"),
        &[
            meta(T1),
            turn(Some(T2)),
            other_total,
            no_last,
            // More was kept than read.
            w.count([10, 20, 5], [10, 20, 5]),
            w.count([100, 0, 10], [100, 0, 10]),
            // Something in between is missing.
            w.count([900, 0, 90], [200, 0, 20]),
            // The same again is no other one.
            w.count([900, 0, 90], [200, 0, 20]),
            // From there on it adds up again.
            w.count([1000, 0, 100], [100, 0, 10]),
        ],
    );
    // Nobody says whose this is.
    write(&w.codex("two.jsonl"), &[w.count([7, 0, 0], [7, 0, 0])]);
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(200, 20, 0, 1), 1600, false)
    );
    assert_eq!(w.not_understood(1), 5);
}

#[test]
fn a_copied_session_of_codex_counts_only_what_is_its_own() {
    let w = World::new();
    let before = [
        turn(Some(T2)),
        w.count([1000, 0, 100], [1000, 0, 100]),
        w.count([2000, 0, 200], [1000, 0, 100]),
    ];
    write(&w.codex("first.jsonl"), &[meta(T1)]);
    write(&w.codex("first.jsonl"), &before);
    let copy = w.codex("copy.jsonl");
    // It also has the first line of the other one, and that doesn't make it that one.
    write(&copy, &[copied_from(T3, T1), meta(T1)]);
    write(&copy, &before);
    write(
        &copy,
        &[turn(Some(T4)), w.count([2300, 0, 230], [300, 0, 30])],
    );
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(2300, 230, 0, 2), 18400, false)
    );
    assert_eq!(w.not_understood(1), 0);

    // The first one is gone, or was never there. The copy still has only its own.
    let w = World::new();
    let copy = w.codex("copy.jsonl");
    write(&copy, &[copied_from(T3, T1), meta(T1)]);
    write(&copy, &before);
    w.look();
    write(
        &copy,
        &[turn(Some(T4)), w.count([2300, 0, 230], [300, 0, 30])],
    );
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(300, 30, 0, 1), 2400, false)
    );
}

#[test]
fn a_copy_that_doesnt_show_where_it_ends_isnt_counted_and_says_so() {
    let w = World::new();
    write(
        &w.codex("copy.jsonl"),
        &[
            copied_from(T3, T1),
            turn(None),
            w.count([1000, 0, 100], [1000, 0, 100]),
            w.count([1300, 0, 130], [300, 0, 30]),
        ],
    );
    let mut helper = meta(T4);
    helper["payload"]["source"] =
        json!({ "subagent": { "thread_spawn": { "parent_thread_id": T1 } } });
    write(
        &w.codex("helper.jsonl"),
        &[helper, turn(None), w.count([5, 0, 5], [5, 0, 5])],
    );
    w.look();
    assert_eq!(w.of(AiProgram::Codex), Counts::default());
    assert_eq!(w.not_understood(1), 3);
}

/// What newer versions of Codex write for each answer, before the sum: whose it is, its name,
/// and what it took. `all` is the sum of the session with it.
fn record(w: &World, thread: &str, answer: &str, all: [i64; 3], last: [i64; 3]) -> Value {
    let count = w.count(all, last);
    let info = &count["payload"]["info"];
    json!({
        "timestamp": w.time(), "type": "token_usage_record",
        "payload": {
            "thread_id": thread, "turn_id": T2, "session_id": thread, "root_turn_id": T2,
            "response_id": answer, "model": "gpt-5.5-mini",
            "usage": info["last_token_usage"], "turn_token_usage": info["last_token_usage"],
            "thread_token_usage": info["total_token_usage"]
        }
    })
}

#[test]
fn an_answer_of_codex_with_a_name_counts_by_that_and_not_by_the_sum_too() {
    let w = World::new();
    let one = w.codex("one.jsonl");
    write(
        &one,
        &[
            meta(T1),
            turn(Some(T2)),
            // An older version wrote only the sum.
            w.count([100, 0, 10], [100, 0, 10]),
            record(&w, T1, "resp_1", [300, 50, 30], [200, 50, 20]),
            w.count([300, 50, 30], [200, 50, 20]),
            w.count([300, 50, 30], [200, 50, 20]),
            // The summary of what came before stands in no sum of the session.
            record(&w, T1, "resp_2", [5300, 50, 530], [5000, 0, 500]),
            record(&w, T1, "resp_2", [5300, 50, 530], [5000, 0, 500]),
            record(&w, T1, "resp_3", [5307, 50, 531], [7, 0, 1]),
        ],
    );
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(5257, 531, 50, 1), 800, true)
    );
    // Also if the sum comes only in the next look.
    write(&one, &[w.count([307, 50, 31], [7, 0, 1])]);
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(5257, 531, 50, 1), 800, true)
    );
    let mini = || ("gpt-5.5-mini".to_owned(), [5157, 521, 50]);
    assert_eq!(by_model(&w), [("gpt-5.5".into(), [100, 10, 0]), mini()]);
    // One without a name before it counts as it did, also if it took as much as another one.
    write(&one, &[w.count([314, 50, 32], [7, 0, 1])]);
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(5264, 532, 50, 1), 865, true)
    );
    assert_eq!(w.not_understood(1), 0);

    let mut nobody = record(&w, T1, "resp_4", [1, 0, 1], [1, 0, 1]);
    nobody["payload"]["thread_id"] = json!(null);
    let nameless = record(&w, T1, "", [1, 0, 1], [1, 0, 1]);
    let mut broken = record(&w, T1, "resp_5", [1, 0, 1], [1, 0, 1]);
    broken["payload"]["usage"]["input_tokens"] = json!(-1);
    let nothing = record(&w, T1, "resp_6", [0, 0, 0], [0, 0, 0]);
    write(&one, &[nobody, nameless, broken, nothing]);
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(5264, 532, 50, 1), 865, true)
    );
    assert_eq!(w.not_understood(1), 3);
}

/// What was read and written of these lines in a file of Codex, all of which can be understood.
/// Once in one look, and once with a look after each line.
fn read_of(lines: &dyn Fn(&World) -> Vec<Value>) -> (i64, i64) {
    let read = |at_once: bool| {
        let w = World::new();
        let one = w.codex("one.jsonl");
        write(&one, &[meta(T1), turn(Some(T2))]);
        for line in lines(&w) {
            write(&one, &[line]);
            if !at_once {
                w.look();
            }
        }
        w.look();
        assert_eq!(w.not_understood(1), 0);
        let counts = w.of(AiProgram::Codex);
        (counts.read, counts.written)
    };
    let all = read(true);
    assert_eq!(read(false), all);
    all
}

/// An answer that doesn't say what the sum of its session is.
fn alone(mut record: Value) -> Value {
    record["payload"]["thread_token_usage"].take();
    record
}

#[test]
fn an_answer_that_is_written_down_twice_takes_no_other_ones_place() {
    let named = |w: &World| record(w, T1, "resp_1", [100, 0, 10], [100, 0, 10]);
    let sum = |w: &World, times: i64| w.count([100 * times, 0, 10 * times], [100, 0, 10]);
    let before = |w: &World| vec![named(w), named(w), sum(w, 1), sum(w, 2)];
    assert_eq!(read_of(&before), (200, 20));
    let after = |w: &World| vec![named(w), sum(w, 1), named(w), sum(w, 2)];
    assert_eq!(read_of(&after), (200, 20));
    // The same if the line doesn't say what the sum of the session is with it.
    let without = |w: &World| vec![alone(named(w)), sum(w, 1), alone(named(w)), sum(w, 2)];
    assert_eq!(read_of(&without), (200, 20));
}

#[test]
fn an_answer_that_never_got_its_sum_takes_no_other_ones_place() {
    let named =
        |w: &World, id, times: i64| record(w, T1, id, [100 * times, 0, 10 * times], [100, 0, 10]);
    let sum = |w: &World, times: i64| w.count([100 * times, 0, 10 * times], [100, 0, 10]);
    // The next one has no name. By the sum of the session it comes after the first one.
    let lost = |w: &World| vec![named(w, "resp_1", 1), sum(w, 2)];
    assert_eq!(read_of(&lost), (200, 20));
    // It can't be waiting for the third answer's sum either.
    let lost = |w: &World| vec![named(w, "resp_1", 1), sum(w, 2), sum(w, 3)];
    assert_eq!(read_of(&lost), (300, 30));
    // The next one has a name, and its own sum. The one after it has only a sum.
    let two = |w: &World| {
        vec![
            named(w, "resp_1", 1),
            named(w, "resp_2", 2),
            sum(w, 2),
            sum(w, 3),
        ]
    };
    assert_eq!(read_of(&two), (300, 30));
    // A summary is in no sum of the session. Once a later answer of it has shown its own, nobody
    // waits for that of the summary.
    let summary = |w: &World| {
        vec![
            record(w, T1, "resp_1", [5000, 0, 500], [5000, 0, 500]),
            record(w, T1, "resp_2", [5007, 0, 501], [7, 0, 1]),
            w.count([7, 0, 1], [7, 0, 1]),
            w.count([5007, 0, 501], [5000, 0, 500]),
        ]
    };
    assert_eq!(read_of(&summary), (10_007, 1001));
    // Two sessions write in turn, and each shows its sum later.
    let in_turn = |w: &World| {
        vec![
            record(w, T1, "resp_1", [100, 0, 10], [100, 0, 10]),
            record(w, T4, "resp_2", [50, 0, 5], [50, 0, 5]),
            w.count([50, 0, 5], [50, 0, 5]),
            w.count([100, 0, 10], [100, 0, 10]),
        ]
    };
    assert_eq!(read_of(&in_turn), (150, 15));

    // The first sum is missing and neither name gives a total. Take the newest one.
    let newest = |w: &World| {
        let mut lines = vec![alone(named(w, "resp_1", 1)), alone(named(w, "resp_2", 2))];
        lines.extend([sum(w, 2), sum(w, 3)]);
        lines
    };
    assert_eq!(read_of(&newest), (300, 30));

    // Known to be wrong: without the sum of its session nothing tells these two apart, so one is
    // missing.
    let nobody_knows = |w: &World| vec![alone(named(w, "resp_1", 1)), sum(w, 1)];
    assert_eq!(read_of(&nobody_knows), (100, 10));
}

#[test]
fn equal_answers_get_their_sums_in_order_even_if_the_thread_includes_a_summary() {
    let both = |w: &World| {
        vec![
            record(w, T1, "resp_1", [5100, 0, 510], [100, 0, 10]),
            record(w, T1, "resp_2", [5200, 0, 520], [100, 0, 10]),
            w.count([100, 0, 10], [100, 0, 10]),
            w.count([200, 0, 20], [100, 0, 10]),
        ]
    };
    assert_eq!(read_of(&both), (200, 20));
}

#[test]
fn a_sum_is_known_by_its_total_too_and_a_model_by_its_turn() {
    let w = World::new();
    let mut named = record(&w, T1, "resp_1", [100, 0, 10], [100, 0, 10]);
    named["payload"]["model"].take();
    write(
        &w.codex("one.jsonl"),
        &[
            meta(T1),
            turn(Some(T2)),
            named,
            // The same sum of the session, and another number for the last request.
            w.count([100, 0, 10], [90, 0, 10]),
        ],
    );
    w.look();
    assert_eq!(by_model(&w), [("gpt-5.5".into(), [100, 10, 0])]);
    assert_eq!(w.not_understood(1), 0);
}

#[test]
fn a_copied_answer_of_codex_with_a_name_counts_where_it_was_given() {
    let w = World::new();
    let first = [
        record(&w, T1, "resp_1", [100, 0, 10], [100, 0, 10]),
        w.count([100, 0, 10], [100, 0, 10]),
    ];
    let copy = w.codex("copy.jsonl");
    // Nothing shows where the copy ends but whose answers these are.
    write(&copy, &[copied_from(T3, T1), turn(None)]);
    write(&copy, &first);
    write(
        &copy,
        &[
            record(&w, T3, "resp_2", [103, 0, 13], [3, 0, 3]),
            w.count([103, 0, 13], [3, 0, 3]),
            // From here on it is its own, also by the sum alone.
            w.count([107, 0, 17], [4, 0, 4]),
        ],
    );
    w.look();
    assert_eq!(per_run(&w), [(T1.into(), 100), (T3.into(), 7)]);
    write(&w.codex("first.jsonl"), &[meta(T1), turn(Some(T2))]);
    write(&w.codex("first.jsonl"), &first);
    w.look();
    assert_eq!(per_run(&w), [(T1.into(), 100), (T3.into(), 7)]);
    assert_eq!(w.not_understood(1), 0);
}

#[test]
fn a_copy_of_codex_ends_where_the_program_says_so() {
    let settings = |thread: Value| {
        json!({ "type": "event_msg", "payload": { "type": "thread_settings_applied",
            "thread_id": thread, "thread_settings": { "model": "gpt-5.5", "cwd": SECRET } } })
    };
    let nr = |nr: u64, line: Value| {
        let mut line = line;
        line["ordinal"] = json!(nr);
        line
    };
    let sums = |w: &World| {
        [
            w.count([100, 0, 10], [100, 0, 10]),
            w.count([105, 0, 15], [5, 0, 5]),
        ]
    };
    // By the settings that it begins with, which name it.
    let w = World::new();
    let [theirs, own] = sums(&w);
    let begins = [copied_from(T3, T1), turn(None), settings(json!(T1)), theirs];
    write(&w.codex("copy.jsonl"), &begins);
    write(&w.codex("copy.jsonl"), &[settings(json!(T3)), own]);
    w.look();
    assert_eq!(per_run(&w), [(T3.into(), 5)]);
    assert_eq!(w.not_understood(1), 1);

    // By the number of the line.
    for field in [
        "subagent_history_start_ordinal",
        "forked_from_ordinal_exclusive",
    ] {
        let w = World::new();
        let [theirs, own] = sums(&w);
        let mut meta = copied_from(T3, T1);
        meta["payload"][field] = json!(7);
        let lines = [
            nr(0, meta),
            nr(1, turn(None)),
            nr(6, theirs),
            nr(7, settings(json!(null))),
            nr(8, own),
        ];
        write(&w.codex("copy.jsonl"), &lines);
        w.look();
        assert_eq!(per_run(&w), [(T3.into(), 5)], "{field}");
        assert_eq!(w.not_understood(1), 0, "{field}");
    }
}

#[test]
fn what_a_helper_of_codex_did_belongs_to_the_session_that_it_worked_for() {
    let w = World::new();
    let mut helper = meta(T4);
    helper["payload"]["session_id"] = json!(T1);
    let mut answer = record(&w, T4, "resp_1", [10, 0, 1], [10, 0, 1]);
    answer["payload"]["session_id"] = json!(T1);
    write(
        &w.codex("helper.jsonl"),
        &[
            helper,
            turn(None),
            answer,
            w.count([10, 0, 1], [10, 0, 1]),
            w.count([15, 0, 2], [5, 0, 1]),
        ],
    );
    write(
        &w.codex("first.jsonl"),
        &[
            meta(T1),
            turn(None),
            w.count([10, 0, 1], [10, 0, 1]),
            w.count([15, 0, 2], [5, 0, 1]),
        ],
    );
    w.look();
    // The same sums in two threads are no copies of each other.
    assert_eq!(per_run(&w), [(T1.into(), 30)]);
    assert_eq!(w.not_understood(1), 0);
}

#[test]
fn what_codexs_own_reviewer_takes_counts_beside_the_session() {
    let w = World::new();
    let reviewed = |answer: &str, used: [i64; 3]| {
        let usage = w.count(used, used)["payload"]["info"]["last_token_usage"].clone();
        json!({ "timestamp": w.time(), "type": "event_msg", "payload": {
            "type": "raw_response_completed", "response_id": answer,
            "guardian": {
                "parent_turn_id": T2, "model": "codex-auto-review", "incomplete_error": false
            },
            "token_usage": usage, "usage_metadata": null
        }})
    };
    let one = w.codex("one.jsonl");
    let answer = reviewed("resp_r", [3000, 1200, 120]);
    // The same one, written down a second time.
    let mut again = answer.clone();
    again["timestamp"] = json!(time(w.b.clock.now() + 1000));
    write(
        &one,
        &[
            meta(T1),
            turn(Some(T2)),
            w.count([100, 0, 10], [100, 0, 10]),
            // It is in no sum of the session, and none follows it.
            answer.clone(),
            again,
            w.count([200, 0, 20], [100, 0, 10]),
        ],
    );
    // A copy of the session has it too.
    write(
        &w.codex("two.jsonl"),
        &[
            copied_from(T3, T1),
            turn(Some(T2)),
            answer.clone(),
            turn(Some(T4)),
        ],
    );
    w.look();
    let its = ("codex-auto-review".to_owned(), [1800, 120, 1200]);
    assert_eq!(by_model(&w), [its, ("gpt-5.5".into(), [200, 20, 0])]);
    assert_eq!(per_run(&w), [(T1.into(), 2000)]);
    assert_eq!(w.not_understood(1), 0);

    // With something missing it is no number. Without a reviewer it is an answer that stands
    // somewhere else too.
    let without = |field: &str| {
        let mut line = reviewed(&format!("resp_{field}"), [50, 0, 5]);
        line["payload"][field].take();
        line
    };
    let mut nameless = reviewed("resp_n", [50, 0, 5]);
    nameless["payload"]["guardian"] = json!({ "parent_turn_id": T2 });
    let mut timeless = reviewed("resp_t", [50, 0, 5]);
    timeless["timestamp"].take();
    let odd = [
        without("response_id"),
        reviewed("", [50, 0, 5]),
        without("token_usage"),
        nameless,
        timeless,
    ];
    write(&one, &odd);
    write(&one, &[without("guardian")]);
    // Nobody knows whose this is.
    write(&w.codex("three.jsonl"), &[reviewed("resp_3", [50, 0, 5])]);
    // Nor whether this is copied.
    write(
        &w.codex("four.jsonl"),
        &[
            copied_from(T4, T1),
            turn(None),
            reviewed("resp_4", [50, 0, 5]),
        ],
    );
    w.look();
    assert_eq!(per_run(&w), [(T1.into(), 2000)]);
    assert_eq!(w.not_understood(1), 7);
}

#[test]
fn what_codex_keeps_for_later_is_a_part_of_what_was_new() {
    let w = World::new();
    let with = |kept: i64, line: Value| {
        let mut line = line;
        for usage in ["total_token_usage", "last_token_usage"] {
            line["payload"]["info"][usage]["cache_write_input_tokens"] = json!(kept);
        }
        line
    };
    let mut named = record(&w, T1, "resp_1", [100, 60, 5], [100, 60, 5]);
    named["payload"]["usage"]["cache_write_input_tokens"] = json!(30);
    write(
        &w.codex("one.jsonl"),
        &[
            meta(T1),
            turn(None),
            named,
            with(30, w.count([100, 60, 5], [100, 60, 5])),
        ],
    );
    // More than was new.
    let mut too_much = with(41, w.count([200, 120, 10], [100, 60, 5]));
    too_much["payload"]["info"]["total_token_usage"]["cache_write_input_tokens"] = json!(71);
    write(
        &w.codex("two.jsonl"),
        &[
            meta(T2),
            turn(None),
            with(30, w.count([100, 60, 5], [100, 60, 5])),
            too_much,
        ],
    );
    w.look();
    let split = "SELECT sum(input), sum(cache_read), sum(cache_write), sum(output) FROM token_days";
    let split = w.b.store.read(|c| {
        Ok(c.query_row(split, [], |r| {
            Ok([r.get(0)?, r.get(1)?, r.get(2)?, r.get::<_, i64>(3)?])
        })?)
    });
    assert_eq!(split.unwrap(), [20, 120, 60, 10]);
    assert_eq!(w.not_understood(1), 1);
}

#[test]
fn a_session_of_codex_goes_on_after_its_window_was_full() {
    let w = World::new();
    // The program then says how much fits, and nothing of what it read. Its sums begin anew.
    let mut full = w.count([0, 0, 0], [0, 0, 0]);
    full["payload"]["info"]["total_token_usage"]["total_tokens"] = json!(400_000);
    full["payload"]["info"]["last_token_usage"]["total_tokens"] = json!(399_890);
    let after = |all: [i64; 3], last| {
        let mut line = w.count(all, last);
        line["payload"]["info"]["total_token_usage"]["total_tokens"] =
            json!(400_000 + all[0] + all[2]);
        line
    };
    write(
        &w.codex("one.jsonl"),
        &[
            meta(T1),
            turn(None),
            w.count([100, 0, 10], [100, 0, 10]),
            full.clone(),
            after([20, 0, 2], [20, 0, 2]),
            after([25, 0, 3], [5, 0, 1]),
        ],
    );
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(125, 13, 0, 1), 1015, false)
    );
    assert_eq!(w.not_understood(1), 0);
    // The new sum reaches the same numbers as before the window filled up.
    let same = after([100, 0, 10], [75, 0, 7]);
    write(&w.codex("one.jsonl"), &[same.clone(), same]);
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(200, 20, 0, 1), 1600, false)
    );
    assert_eq!(w.not_understood(1), 0);

    // A name still waiting in the old window can't take the first sum of the new one.
    let first = after([100, 0, 10], [100, 0, 10]);
    write(
        &w.codex("two.jsonl"),
        &[
            meta(T2),
            record(&w, T2, "resp_1", [100, 0, 10], [100, 0, 10]),
            full.clone(),
        ],
    );
    w.look();
    write(&w.codex("two.jsonl"), &[full, first.clone(), first]);
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(400, 40, 0, 2), 1600, true)
    );
    assert_eq!(w.not_understood(1), 0);
}

#[test]
fn the_same_window_can_fill_twice_and_each_answer_counts_once() {
    let w = World::new();
    let one = w.codex("one.jsonl");
    let mut full = w.count([0, 0, 0], [0, 0, 0]);
    full["payload"]["info"]["total_token_usage"]["total_tokens"] = json!(400_000);
    let mut first = full.clone();
    first["payload"]["info"]["last_token_usage"]["total_tokens"] = json!(400_000);
    let mut sum = w.count([100, 0, 10], [100, 0, 10]);
    sum["payload"]["info"]["total_token_usage"]["total_tokens"] = json!(400_110);
    write(&one, &[meta(T1), first.clone(), sum.clone()]);
    w.look();
    assert_eq!(w.of(AiProgram::Codex), counts(100, 10, 0, 1));

    // The total was already above capacity, so the second fill adds zero.
    write(&one, &[full.clone(), full.clone()]);
    w.look();
    write(&one, &[sum.clone(), sum.clone()]);
    w.look();
    assert_eq!(w.of(AiProgram::Codex), counts(200, 20, 0, 1));
    // A copy without the repeated reports still has the same two answers.
    write(
        &w.codex("copy.jsonl"),
        &[meta(T1), first, sum.clone(), full.clone(), sum.clone()],
    );
    w.look();
    assert_eq!(w.of(AiProgram::Codex), counts(200, 20, 0, 1));

    // Only a name came between these fills. It can't take the next answer's sum.
    let named = record(&w, T1, "resp_1", [100, 0, 10], [100, 0, 10]);
    write(&one, &[full.clone(), named, full, sum]);
    w.look();
    assert_eq!(w.of(AiProgram::Codex), counts(400, 40, 0, 1));
    assert_eq!(w.not_understood(1), 0);
}

#[test]
fn a_session_that_was_put_away_counts_once_and_a_packed_one_says_so() {
    let w = World::new();
    let lines = |id| [meta(id), turn(None), w.count([10, 0, 1], [10, 0, 1])];
    write(&w.codex("one.jsonl"), &lines(T1));
    write(&w.codex("two.jsonl"), &lines(T2));
    w.look();
    let away = w.home.path().join(".codex/archived_sessions");
    fs::create_dir_all(&away).unwrap();
    fs::rename(w.codex("one.jsonl"), away.join("one.jsonl")).unwrap();
    // The last answer came after the look, before the file was packed.
    write(&w.codex("two.jsonl"), &[w.count([30, 0, 3], [20, 0, 2])]);
    fs::rename(w.codex("two.jsonl"), w.codex("two.jsonl.zst")).unwrap();
    w.look();
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(20, 2, 0, 2), 160, false)
    );
    assert_eq!(w.tokens().programs[1].not_read, 1);
    assert_eq!(w.skipped(AiProgram::Codex), ["The file is packed."]);
    // One that was packed before anybody counted it.
    fs::write(w.codex("old.jsonl.zst"), "packed").unwrap();
    assert!(w.look().is_done);
    let tokens = w.tokens();
    assert_eq!(tokens.programs[1].not_read, 2);
    assert!(!tokens.is_reading);

    fs::rename(w.codex("two.jsonl.zst"), w.codex("two.jsonl")).unwrap();
    w.look();
    assert_eq!(
        w.of(AiProgram::Codex),
        priced(counts(40, 4, 0, 2), 320, false)
    );
    assert_eq!(w.tokens().programs[1].not_read, 1);
}

#[test]
fn a_file_packed_after_only_part_was_read_is_reported() {
    let w = World::new();
    let one = w.claude("one.jsonl");
    let line = |id| w.answer(RUN, id, [10, 1, 0, 0]);
    write(&one, &[line("msg_1"), line("msg_2")]);
    let look = read_session_files(&w.b.store, &w.sources(), &TimeZone::UTC, &|| true).unwrap();
    assert!(!look.is_done);
    assert_eq!(w.of(AiProgram::Claude).read, 10);

    fs::rename(&one, w.claude("one.jsonl.zst")).unwrap();
    assert!(w.look().is_done);
    assert_eq!(w.tokens().programs[0].not_read, 1);
}

// ---- Again and again ----

#[test]
fn the_second_time_only_what_is_new_is_read() {
    let w = World::new();
    let one = w.claude("one.jsonl");
    write(&one, &[w.answer(RUN, "msg_1", [1, 0, 0, 0])]);
    write(
        &w.claude("two.jsonl"),
        &[w.answer(OTHER, "msg_2", [1, 0, 0, 0])],
    );
    assert_eq!(w.look().files, 2);
    let nothing = w.look();
    assert_eq!((nothing.files, nothing.bytes), (0, 0));

    // Half a line: somebody is still writing it.
    let line = w.answer(RUN, "msg_3", [1, 0, 0, 0]).to_string();
    let (begins, ends) = line.split_at(line.len() / 2);
    append(&one, begins);
    assert_eq!(w.look().bytes, 0);
    assert_eq!(w.of(AiProgram::Claude).read, 2);
    append(&one, ends);
    append(&one, "\n");
    let rest = w.look();
    assert_eq!((rest.files, rest.bytes), (1, line.len() as u64 + 1));
    assert_eq!(w.of(AiProgram::Claude).read, 3);
    assert_eq!(w.not_understood(0), 0);
}

#[test]
fn a_file_that_was_written_anew_is_read_from_the_beginning() {
    let w = World::new();
    let one = w.claude("one.jsonl");
    let answers = |ids: &[&str]| -> Vec<Value> {
        ids.iter()
            .map(|id| w.answer(RUN, id, [1, 0, 0, 0]))
            .collect()
    };
    write(&one, &answers(&["msg_1", "msg_2", "msg_3"]));
    w.look();
    // Shorter, and with the same answers in it. The time of the change is what shows it.
    fs::remove_file(&one).unwrap();
    write(&one, &answers(&["msg_1", "msg_4"]));
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 4);
    // Longer, and the place where it ended is in the middle of a line now.
    fs::remove_file(&one).unwrap();
    let mut long = answers(&["msg_5"]);
    long[0]["message"]["content"] = json!("a".repeat(5000));
    long.extend(answers(&["msg_6"]));
    write(&one, &long);
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 6);
}

#[test]
fn a_last_line_without_its_end_counts_once_nobody_writes_there_any_more() {
    let w = World::new();
    let one = w.claude("one.jsonl");
    let changed = |ago: Ms| {
        let at = u64::try_from(w.b.clock.now() - ago).unwrap();
        let file = OpenOptions::new().append(true).open(&one).unwrap();
        file.set_modified(SystemTime::UNIX_EPOCH + Duration::from_millis(at))
            .unwrap();
    };
    write(&one, &[w.answer(RUN, "msg_1", [1, 0, 0, 0])]);
    append(&one, &w.answer(RUN, "msg_2", [500, 0, 0, 0]).to_string());
    changed(59 * 60_000);
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 1);
    // The program was stopped just then. The file is as it was, and an hour has passed.
    w.b.clock.advance(60_000);
    assert_eq!(w.look().files, 1);
    assert_eq!(w.of(AiProgram::Claude).read, 501);
    let nothing = w.look();
    assert_eq!((nothing.files, nothing.bytes), (0, 0));

    // It goes on after all, and ends that line first.
    append(&one, "\n");
    write(&one, &[w.answer(RUN, "msg_3", [7, 0, 0, 0])]);
    changed(0);
    w.look();
    assert_eq!(
        (w.of(AiProgram::Claude).read, w.not_understood(0)),
        (508, 0)
    );

    // Half a line is no answer, and that is said once.
    let half = w.answer(RUN, "msg_4", [9, 0, 0, 0]).to_string();
    append(&one, &half[..half.len() - 20]);
    changed(0);
    w.look();
    assert_eq!(w.not_understood(0), 0);
    w.b.clock.advance(60 * 60_000);
    w.look();
    w.look();
    assert_eq!(
        (w.of(AiProgram::Claude).read, w.not_understood(0)),
        (508, 1)
    );

    // The same for one that is far too long.
    let long = w.claude("long.jsonl");
    write(&long, &[]);
    append(&long, &format!("\"output_tokens\"{}", "a".repeat(65 << 20)));
    w.look();
    assert_eq!(w.not_understood(0), 1);
    let file = OpenOptions::new().append(true).open(&long).unwrap();
    file.set_modified(SystemTime::UNIX_EPOCH).unwrap();
    w.look();
    w.look();
    assert_eq!(w.not_understood(0), 2);
}

#[test]
fn another_file_in_the_same_place_is_noticed_wherever_its_lines_end() {
    let w = World::new();
    let answers = |ids: std::ops::Range<i32>| -> Vec<Value> {
        ids.map(|id| w.answer(RUN, &format!("msg_{id}"), [1, 0, 0, 0]))
            .collect()
    };
    let one = w.claude("one.jsonl");
    write(&one, &answers(10..13));
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 3);
    // Each of its lines is as long as those before.
    fs::remove_file(&one).unwrap();
    write(&one, &answers(20..25));
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 8);
    // Only its last lines are new. That is the usual case.
    write(&one, &answers(30..31));
    let look = w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 9);
    assert_eq!(look.bytes, answers(30..31)[0].to_string().len() as u64 + 1);
}

#[test]
fn a_line_that_nobody_understands_is_said_once_wherever_it_stands() {
    let w = World::new();
    let odd = |id: &str| {
        let mut odd = w.answer(RUN, id, [1, 0, 0, 0]);
        odd["message"]["usage"]["input_tokens"] = json!("one");
        odd
    };
    let one = w.claude("one.jsonl");
    write(&one, &[odd("msg_1"), odd("msg_2")]);
    w.look();
    assert_eq!(w.not_understood(0), 2);
    // Under another name, as the program does it when another file takes its place.
    fs::rename(&one, w.claude("one.jsonl.superseded-1")).unwrap();
    write(&one, &[odd("msg_2"), odd("msg_3")]);
    w.look();
    w.look();
    assert_eq!(w.not_understood(0), 3);
    // The file goes, and what is missing stays missing.
    fs::remove_file(&one).unwrap();
    w.look();
    assert_eq!(w.not_understood(0), 3);

    // The same for one that is far too long.
    let mut long = odd("msg_4");
    long["message"]["content"] = json!("a".repeat(65 << 20));
    write(&one, &[long]);
    w.look();
    fs::rename(&one, w.claude("two.jsonl")).unwrap();
    w.look();
    assert_eq!(w.not_understood(0), 4);
}

#[test]
fn cut_off_anywhere_it_comes_to_the_same() {
    let fill = |w: &World| {
        for file in 0..4 {
            let run = format!("run-{file}");
            let lines: Vec<Value> = (0..25)
                .map(|i| w.answer(&run, &format!("msg_{file}_{}", i / 2), [i, 1, 0, 0]))
                .collect();
            write(&w.claude(&format!("{run}.jsonl")), &lines);
        }
        let mut lines = vec![meta(T1), turn(None)];
        lines.extend((1..20).map(|i| w.count([10 * i, 0, i], [10, 0, 1])));
        write(&w.codex("one.jsonl"), &lines);
    };
    let whole = World::new();
    fill(&whole);
    whole.look();
    let of = |w: &World| (w.of(AiProgram::Claude), w.of(AiProgram::Codex));
    assert_eq!(of(&whole).1, priced(counts(190, 19, 0, 1), 1520, false));

    for patience in [0, 1, 2, 7] {
        let w = World::new();
        fill(&w);
        let mut looks = 0;
        loop {
            let left = Cell::new(patience);
            let stop = || {
                let is_over = left.get() == 0;
                left.set(left.get().max(1) - 1);
                is_over
            };
            let look = read_session_files(&w.b.store, &w.sources(), &TimeZone::UTC, &stop).unwrap();
            looks += 1;
            // Even without any patience each look gets a line further.
            assert!(looks < 500, "it gets no further");
            if look.is_done {
                break;
            }
            assert!(w.tokens().is_reading, "the first look isn't over");
        }
        assert!(looks > 3);
        assert_eq!(of(&w), of(&whole), "{patience}");
        w.look();
        assert_eq!(of(&w), of(&whole), "{patience}");
    }
}

#[test]
fn others_can_save_and_look_while_it_counts() {
    let w = World::new();
    let lines: Vec<Value> = (0..50)
        .map(|i| w.answer(RUN, &format!("msg_{i}"), [1, 0, 0, 0]))
        .collect();
    write(&w.claude("one.jsonl"), &lines);
    let made = Cell::new(0);
    // Asked after every line. If anything were held just then, this would wait for ever.
    let meanwhile = || {
        if made.get() < 5 {
            let id = w.b.issue("made meanwhile");
            assert!(w.b.store.view_issue(&id).is_ok());
            made.set(made.get() + 1);
        }
        false
    };
    let look = read_session_files(&w.b.store, &w.sources(), &TimeZone::UTC, &meanwhile);
    assert!(look.unwrap().is_done);
    assert_eq!((made.get(), w.of(AiProgram::Claude).read), (5, 50));
}

#[test]
fn a_file_that_cant_be_read_is_said_and_tried_again() {
    let w = World::new();
    let (one, two) = (w.claude("one.jsonl"), w.claude("two.jsonl"));
    write(&one, &[w.answer(RUN, "msg_1", [1, 0, 0, 0])]);
    write(&two, &[w.answer(RUN, "msg_2", [1, 0, 0, 0])]);
    fs::set_permissions(&one, Permissions::from_mode(0o000)).unwrap();
    assert!(w.look().is_done);
    w.look();
    let claude = &w.tokens().programs[0];
    assert_eq!((claude.counts.read, claude.not_read), (1, 1));
    // It is long ago by the time that it can be read, and still counts.
    w.b.clock.advance(20 * DAY);
    w.look();
    fs::set_permissions(&one, Permissions::from_mode(0o600)).unwrap();
    w.look();
    let claude = &w.tokens().programs[0];
    assert_eq!((claude.counts.read, claude.not_read), (2, 0));

    // A whole folder, with something old in it.
    let folder = w.codex("");
    write(
        &w.codex("one.jsonl"),
        &[meta(T1), turn(None), w.count([10, 0, 1], [10, 0, 1])],
    );
    fs::set_permissions(&folder, Permissions::from_mode(0o000)).unwrap();
    w.look();
    assert_eq!(w.tokens().programs[1].not_read, 1);
    w.b.clock.advance(20 * DAY);
    w.look();
    fs::set_permissions(&folder, Permissions::from_mode(0o700)).unwrap();
    w.look();
    let codex = &w.tokens().programs[1];
    assert_eq!((codex.counts.read, codex.not_read), (10, 0));
}

/// The file was changed the last time at this moment of the test's clock.
fn changed(path: &Path, at: Ms) {
    let at = SystemTime::UNIX_EPOCH + Duration::from_millis(u64::try_from(at).unwrap());
    File::options()
        .append(true)
        .open(path)
        .unwrap()
        .set_modified(at)
        .unwrap();
}

#[test]
fn a_locked_copy_can_have_answers_newer_than_its_file_date() {
    let w = World::new();
    let one = w.claude("one.jsonl");
    write(&one, &[w.answer(RUN, "msg_1", [10, 0, 0, 0])]);
    changed(&one, w.b.clock.now() - DAY);
    fs::set_permissions(&one, Permissions::from_mode(0o000)).unwrap();
    w.look();
    assert_eq!(w.tokens().programs[0].not_read, 1);
    // Until it opens, only the date on the copy is known. That can leave a false zero.
    assert_eq!(on(&w, 0), Some(0));
    fs::set_permissions(&one, Permissions::from_mode(0o600)).unwrap();
    w.look();
    assert_eq!(on(&w, 0), Some(10));
}

#[test]
fn a_day_isnt_known_as_long_as_a_file_of_that_day_cant_be_read() {
    let w = World::new();
    let began = w.b.clock.now();
    let (one, two) = (w.claude("one.jsonl"), w.claude("two.jsonl"));
    let lock = |mode| fs::set_permissions(&one, Permissions::from_mode(mode)).unwrap();
    let days = |w: &World, back: std::ops::Range<usize>| -> Vec<Option<i64>> {
        back.map(|back| on(w, back)).collect()
    };
    write(&two, &[w.answer(RUN, "msg_1", [1, 0, 0, 0])]);
    w.b.clock.advance(2 * DAY);
    write(&one, &[w.answer(RUN, "msg_2", [20, 0, 0, 0])]);
    changed(&one, began + 2 * DAY);
    lock(0o000);
    w.b.clock.advance(2 * DAY);
    w.look();
    // Whatever is in it is from before the last time that it was changed.
    assert_eq!(days(&w, 0..5), [Some(0), Some(0), None, None, Some(1)]);
    assert!(!w.tokens().is_reading);
    lock(0o600);
    w.look();
    assert_eq!(
        days(&w, 0..5),
        [Some(0), Some(0), Some(20), Some(0), Some(1)]
    );

    // What is new in it can't be read. What was before that is as sure as it was.
    w.b.clock.advance(DAY);
    write(&one, &[w.answer(RUN, "msg_3", [300, 0, 0, 0])]);
    changed(&one, began + 5 * DAY);
    lock(0o000);
    w.b.clock.advance(DAY);
    w.look();
    let locked = [Some(0), None, None, None, Some(20), Some(0), Some(1)];
    assert_eq!(days(&w, 0..7), locked);
    w.look();
    assert_eq!(days(&w, 0..7), locked);
    // It goes, and nobody can wait for it any more.
    fs::remove_file(&one).unwrap();
    w.look();
    let gone = [
        Some(0),
        Some(0),
        Some(0),
        Some(0),
        Some(20),
        Some(0),
        Some(1),
    ];
    assert_eq!(days(&w, 0..7), gone);

    // Of a whole folder nobody knows how new it is.
    let folder = w.codex("");
    fs::create_dir_all(&folder).unwrap();
    fs::set_permissions(&folder, Permissions::from_mode(0o000)).unwrap();
    w.look();
    assert_eq!(days(&w, 0..2), [None, None]);
    fs::set_permissions(&folder, Permissions::from_mode(0o700)).unwrap();
    w.look();
    assert_eq!(days(&w, 0..2), [Some(0), Some(0)]);
    // There is no reader for packed files. Like a link, it counts as skipped on every look.
    let packed = w.codex("two.jsonl.zst");
    fs::write(&packed, "packed").unwrap();
    changed(&packed, w.b.clock.now() - DAY);
    w.look();
    assert_eq!(days(&w, 0..2), [Some(0), Some(0)]);
    assert_eq!(w.tokens().programs[1].not_read, 1);
    assert_eq!(w.skipped(AiProgram::Codex), ["The file is packed."]);

    // A locked file can be packed before the next look.
    let one = w.codex("one.jsonl");
    write(&one, &[meta(T1), w.count([10, 0, 0], [10, 0, 0])]);
    fs::set_permissions(&one, Permissions::from_mode(0o000)).unwrap();
    w.look();
    assert_eq!(on(&w, 0), None);
    fs::rename(&one, w.codex("one.jsonl.zst")).unwrap();
    w.look();
    assert_eq!(on(&w, 0), Some(0));
    assert_eq!(w.tokens().programs[1].not_read, 2);
}

#[test]
fn a_file_that_is_out_of_reach_for_a_while_is_read_on_and_not_anew() {
    let w = World::new();
    let one = w.claude("one.jsonl");
    write(&one, &[w.answer(RUN, "msg_1", [1, 0, 0, 0])]);
    let look = w.look();
    assert!(look.files == 1 && look.bytes > 0);
    // Its name can be seen, and nothing else about it.
    let folder = one.parent().unwrap();
    fs::set_permissions(folder, Permissions::from_mode(0o400)).unwrap();
    w.look();
    assert_eq!(w.tokens().programs[0].not_read, 1);
    fs::set_permissions(folder, Permissions::from_mode(0o700)).unwrap();
    let look = w.look();
    assert_eq!((look.files, look.bytes), (0, 0));
    assert_eq!(w.tokens().programs[0].not_read, 0);
    // One that was only touched has nothing new in it.
    changed(&one, w.b.clock.now());
    assert_eq!(w.look().files, 0);
    write(&one, &[w.answer(RUN, "msg_2", [1, 0, 0, 0])]);
    assert_eq!(w.look().files, 1);
    assert_eq!(w.of(AiProgram::Claude).read, 2);
}

/// What was read and written on the day that was so many days ago.
fn on(w: &World, back: usize) -> Option<i64> {
    let days = w.tokens().days;
    days[days.len() - 1 - back].tokens
}

#[test]
fn a_folder_that_comes_later_brings_its_old_work_along() {
    let w = World::new();
    let old = |id: &str, back: i64| {
        let mut line = w.answer(RUN, id, [100, 0, 0, 0]);
        line["timestamp"] = json!(time(w.b.clock.now() - back * DAY));
        line
    };
    // The disk with the folder isn't connected.
    assert!(w.look().is_done);
    assert!(w.look().is_done);
    write(
        &w.claude("one.jsonl"),
        &[old("msg_1", 13), old("msg_2", 11), old("msg_3", 1)],
    );
    assert_eq!(w.look().too_old, 0);
    assert_eq!(w.of(AiProgram::Claude).read, 300);
    assert_eq!(
        [on(&w, 13), on(&w, 11), on(&w, 12)].map(Option::unwrap),
        [100, 100, 0]
    );
}

/// What the look says when the folder isn't there: today and yesterday, how many weren't read,
/// and whether old files are still being read.
fn away(w: &World) -> (Option<i64>, Option<i64>, i64, bool) {
    assert!(w.look().is_done);
    let tokens = w.tokens();
    let last = tokens.days.len() - 1;
    let yesterday = last.checked_sub(1).and_then(|day| tokens.days[day].tokens);
    let not_read = tokens.programs[0].not_read;
    (
        tokens.days[last].tokens,
        yesterday,
        not_read,
        tokens.is_reading,
    )
}

#[test]
fn while_a_folder_that_was_read_is_away_nobody_knows_its_days() {
    let w = World::new();
    write(
        &w.claude("one.jsonl"),
        &[w.answer(RUN, "msg_1", [100, 0, 0, 0])],
    );
    w.look();
    w.b.clock.advance(DAY);
    assert_eq!(away(&w), (Some(0), Some(100), 0, false));
    let (there, gone) = (w.home.path().join(".claude"), w.home.path().join("gone"));
    fs::rename(&there, &gone).unwrap();
    // It was looked at on this day, and since then nobody knows.
    assert_eq!(away(&w), (None, Some(100), 1, false));
    w.b.clock.advance(DAY);
    assert_eq!(away(&w), (None, None, 1, false));
    // Everything that was done meanwhile counts once it is back.
    fs::rename(&gone, &there).unwrap();
    write(
        &w.claude("two.jsonl"),
        &[w.answer(RUN, "msg_2", [7, 0, 0, 0])],
    );
    w.b.clock.advance(20 * DAY);
    assert_eq!(away(&w), (Some(0), Some(0), 0, false));
    assert_eq!((on(&w, 20), on(&w, 21)), (Some(7), Some(0)));
    assert_eq!(w.of(AiProgram::Claude).read, 107);
}

#[test]
fn a_folder_that_is_a_link_to_nothing_isnt_read() {
    // The disk with all sessions isn't connected, from the beginning.
    for link in [".claude/projects", ".claude"] {
        let w = World::new();
        let (link, disk) = (w.home.path().join(link), w.home.path().join("disk"));
        fs::create_dir_all(link.parent().unwrap()).unwrap();
        symlink(&disk, &link).unwrap();
        assert_eq!(away(&w), (None, None, 1, false), "{}", link.display());
        fs::create_dir_all(&disk).unwrap();
        write(
            &w.claude("one.jsonl"),
            &[w.answer(RUN, "msg_1", [5, 0, 0, 0])],
        );
        assert_eq!(away(&w), (Some(5), None, 0, false), "{}", link.display());
    }

    // One of the two folders of Codex. What is in the other one counts.
    let w = World::new();
    write(
        &w.codex("one.jsonl"),
        &[meta(T1), turn(None), w.count([9, 0, 0], [9, 0, 0])],
    );
    let away = w.home.path().join(".codex/archived_sessions");
    symlink(w.home.path().join("disk"), away).unwrap();
    w.look();
    let tokens = w.tokens();
    assert_eq!(
        (tokens.programs[1].counts.read, tokens.programs[1].not_read),
        (9, 1)
    );
    assert_eq!((on(&w, 0), tokens.is_reading), (Some(9), false));
    w.b.clock.advance(DAY);
    w.look();
    assert_eq!(on(&w, 0), None);
}

#[test]
fn one_of_the_two_folders_of_codex_can_be_away_by_itself() {
    let w = World::new();
    let lines = |w: &World, thread, read| {
        [
            meta(thread),
            turn(None),
            w.count([read, 0, 0], [read, 0, 0]),
        ]
    };
    write(&w.codex("one.jsonl"), &lines(&w, T1, 10));
    let codex = w.home.path().join(".codex");
    let put_away = codex.join("archived_sessions");
    write(&put_away.join("two.jsonl"), &lines(&w, T2, 100));
    w.look();
    let state = || {
        let tokens = w.tokens();
        (
            on(&w, 0),
            tokens.programs[1].not_read,
            tokens.programs[1].counts.read,
        )
    };
    assert_eq!(state(), (Some(110), 0, 110));
    let gone = w.home.path().join("gone");
    fs::rename(codex.join("sessions"), &gone).unwrap();
    // Work goes on in both for longer than a week, and nobody sees the one.
    w.b.clock.advance(DAY);
    write(&gone.join("2023/11/14/three.jsonl"), &lines(&w, T3, 1000));
    write(&put_away.join("four.jsonl"), &lines(&w, T4, 5));
    w.look();
    assert_eq!(state(), (Some(5), 1, 115));
    w.b.clock.advance(10 * DAY);
    w.look();
    assert_eq!(state(), (None, 1, 115));
    // It is back, and everything counts.
    fs::rename(&gone, codex.join("sessions")).unwrap();
    assert_eq!(w.look().too_old, 0);
    assert_eq!(state(), (Some(0), 0, 1115));
    assert_eq!(on(&w, 10), Some(1005));

    // One that never had anything in it can go.
    let w = World::new();
    write(&w.codex("one.jsonl"), &lines(&w, T1, 10));
    let put_away = w.home.path().join(".codex/archived_sessions");
    fs::create_dir_all(&put_away).unwrap();
    w.look();
    fs::remove_dir(&put_away).unwrap();
    w.look();
    assert_eq!((on(&w, 0), w.tokens().programs[1].not_read), (Some(10), 0));
}

#[test]
fn old_work_that_comes_too_late_is_said_and_its_days_arent_nothing() {
    let w = World::new();
    let old = |run: &str, id: &str, back: i64| {
        let mut line = w.answer(run, id, [100, 0, 0, 0]);
        line["timestamp"] = json!(time(w.b.clock.now() - back * DAY));
        line
    };
    let one = [
        old(RUN, "msg_1", 13),
        old(RUN, "msg_2", 9),
        old(RUN, "msg_3", 1),
    ];
    write(&w.claude("one.jsonl"), &one);
    w.look();
    assert_eq!((on(&w, 13), on(&w, 12)), (Some(100), Some(0)));

    // A copy of it, and the same file under another name, are nothing new.
    let mut copy = one.clone();
    for line in &mut copy {
        line["sessionId"] = json!(OTHER);
        line["forkedFrom"] = json!({ "sessionId": RUN });
    }
    write(&w.claude("copy.jsonl"), &copy);
    fs::rename(w.claude("one.jsonl"), w.claude("one.jsonl.superseded-1")).unwrap();
    // They are left out as copies, and that is said: two answers, each once.
    assert_eq!(w.look().too_old, 2);
    assert_eq!((on(&w, 13), on(&w, 12)), (Some(100), Some(0)));

    // What a helper did in the same session, put back. It looks the same as a copy.
    write(
        &w.claude(&format!("{RUN}/subagents/agent-a.jsonl")),
        &[old(RUN, "msg_7", 13)],
    );
    assert_eq!(w.look().too_old, 1);
    assert_eq!(on(&w, 13), Some(100));

    // One that somebody put back. Whether its old answers were counted, nobody can tell.
    write(
        &w.claude("back.jsonl"),
        &[
            // The same one twice.
            old(OTHER, "msg_4", 13),
            old(OTHER, "msg_4", 13),
            old(OTHER, "msg_5", 12),
            old(OTHER, "msg_6", 2),
        ],
    );
    assert_eq!(w.look().too_old, 2);
    assert_eq!(w.of(AiProgram::Claude).read, 400);
    let days = [13, 12, 11, 9, 2].map(|back| on(&w, back));
    assert_eq!(days, [None, None, Some(0), Some(100), Some(100)]);
    // It stays like that.
    assert_eq!(w.look().too_old, 0);
    assert_eq!(on(&w, 12), None);
}

#[test]
fn in_a_line_that_is_far_too_long_it_can_be_told_to_stop() {
    let w = World::new();
    let one = w.claude("one.jsonl");
    write(&one, &[w.answer(RUN, "msg_1", [1, 0, 0, 0])]);
    let first = fs::metadata(&one).unwrap().len();
    // Nothing is written there, so it takes no room on the disk.
    let end = first + (200 << 20);
    let file = File::options().write(true).open(&one).unwrap();
    file.set_len(end).unwrap();
    append(&one, "\n");
    write(&one, &[w.answer(RUN, "msg_2", [20, 0, 0, 0])]);
    let asked = Cell::new(0);
    // Yes right after the first line would be too early to see anything.
    let stop = || {
        asked.set(asked.get() + 1);
        asked.get() == 3
    };
    let look = read_session_files(&w.b.store, &w.sources(), &TimeZone::UTC, &stop).unwrap();
    assert_eq!((look.is_done, look.bytes), (false, first));
    assert_eq!((w.of(AiProgram::Claude).read, w.not_understood(0)), (1, 0));
    // The next look begins that line anew, and it is said once.
    asked.set(3);
    let look = read_session_files(&w.b.store, &w.sources(), &TimeZone::UTC, &stop).unwrap();
    assert!(look.is_done);
    assert!(asked.get() >= 3 + 200 / 8 - 64 / 8, "{}", asked.get());
    assert_eq!((w.of(AiProgram::Claude).read, w.not_understood(0)), (21, 1));
}

#[test]
fn a_line_that_is_far_too_long_is_passed_over() {
    let w = World::new();
    let one = w.claude("one.jsonl");
    write(&one, &[w.answer(RUN, "msg_1", [1, 0, 0, 0])]);
    let mut long = w.answer(RUN, "msg_2", [100, 0, 0, 0]);
    long["message"]["content"] = json!("a".repeat(65 << 20));
    write(&one, &[long, w.answer(RUN, "msg_3", [1, 0, 0, 0])]);
    w.look();
    assert_eq!(w.of(AiProgram::Claude).read, 2);
    assert_eq!(w.not_understood(0), 1);
}

// ---- What gets out ----

/// Every file below a folder.
fn files_in(folder: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    for entry in fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        match path.is_dir() {
            true => files.extend(files_in(&path)),
            false => files.push(path),
        }
    }
    files
}

#[test]
fn no_word_and_no_name_of_a_folder_gets_out_and_nothing_is_changed() {
    let w = World::new();
    let odd = |line: Value| {
        let mut odd = line;
        odd["message"]["usage"]["input_tokens"] = json!(SECRET);
        odd
    };
    let mut model = w.answer(RUN, "msg_2", [1, 0, 0, 0]);
    model["message"]["model"] = json!(format!("/Users/{SECRET}/model.gguf"));
    let mut run = w.answer(RUN, "msg_3", [1, 0, 0, 0]);
    run["sessionId"] = json!(format!("{SECRET} and more"));
    write(
        &w.claude(&format!("{SECRET}.jsonl")),
        &[
            w.answer(RUN, "msg_1", [1, 0, 0, 0]),
            odd(w.answer(RUN, "msg_4", [1, 0, 0, 0])),
            model,
            run,
        ],
    );
    write(
        &w.codex(&format!("rollout-{SECRET}.jsonl")),
        &[meta(T1), turn(None), w.count([10, 0, 1], [10, 0, 1])],
    );
    fs::write(w.codex(&format!("{SECRET}.jsonl.zst")), SECRET).unwrap();
    let before: Vec<_> = files_in(w.home.path())
        .into_iter()
        .map(|path| {
            (
                fs::read(&path).unwrap(),
                fs::metadata(&path).unwrap().modified().unwrap(),
            )
        })
        .collect();
    let look = w.look();
    assert!(!format!("{look:?}").contains(SECRET));
    assert_eq!(w.of(AiProgram::Claude).read, 2);
    assert!(!serde_json::to_string(&w.tokens()).unwrap().contains(SECRET));

    // The database, its log, and whatever else is in the data folder.
    let files = files_in(w.b.dir.path());
    assert!(files.iter().any(|path| path.ends_with("nonlinear.db-wal")));
    let has = |path: &Path, word: &str| {
        let bytes = fs::read(path).unwrap();
        bytes
            .windows(word.len())
            .any(|part| part == word.as_bytes())
    };
    assert!(files.iter().any(|path| has(path, RUN)), "it would be found");
    for path in &files {
        assert!(!has(path, SECRET), "{}", path.display());
    }
    // And what goes wrong doesn't say it either.
    w.b.store.stop_saving().unwrap();
    write(
        &w.claude(&format!("{SECRET}.jsonl")),
        &[w.answer(RUN, "msg_9", [1, 0, 0, 0])],
    );
    let refused = w.try_look().unwrap_err();
    assert!(
        !format!("{refused} {refused:?}").contains(SECRET),
        "{refused}"
    );

    let after: Vec<_> = files_in(w.home.path())
        .into_iter()
        .map(|path| {
            (
                fs::read(&path).unwrap(),
                fs::metadata(&path).unwrap().modified().unwrap(),
            )
        })
        .collect();
    assert_eq!(before.len(), after.len());
    let changed = before
        .iter()
        .zip(&after)
        .filter(|(before, after)| before != after);
    assert_eq!(changed.count(), 1, "only the one that the test wrote to");
}

// ---- Much of it ----

const MANY_CLAIMS: &str = "
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000)
    INSERT INTO claims(issue_id, kind, crew_id, session_id, started_at, last_heard, last_moved,
                       expires_at, ended_at, end_reason)
    SELECT issues.id, 'work', crew_id, sessions.id, i, i, i, i, i + 1, 'unclaimed'
    FROM n, sessions, issues";

/// How long it takes, and how long somebody waits meanwhile who saves or looks. For 2 GB:
///
/// ```sh
/// SESSION_MB=2000 cargo test --release -p nonlinear-server --test usage much -- --nocapture
/// ```
#[test]
fn much_of_it_is_counted_while_others_go_on() {
    let mb: u64 = std::env::var("SESSION_MB").map_or(4, |mb| mb.parse().unwrap());
    let w = World::new();
    let answer = w
        .answer(RUN, "msg_NUMBER", [3, 200, 40_000, 900])
        .to_string();
    let tool = json!({
        "type": "user", "sessionId": RUN, "message": { "content": "a word ".repeat(1500) }
    })
    .to_string();
    let block = (answer.len() * 2 + tool.len() + 3) as u64;
    let answers = mb * (1 << 20) / block;
    let files = answers.div_ceil(400);
    for file in 0..files {
        let path = w.claude(&format!("{file}.jsonl"));
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let mut to = std::io::BufWriter::new(File::create(path).unwrap());
        for number in file * 400..(file * 400 + 400).min(answers) {
            let answer = answer.replace("NUMBER", &number.to_string());
            write!(to, "{answer}\n{answer}\n{tool}\n").unwrap();
        }
        to.flush().unwrap();
    }
    // 10,000 claims that have ended, as they pile up in months. Whose an answer is goes by those.
    w.b.agent("agent-a", "one");
    w.b.issue("one");
    let made = w.b.store.write(&owner_ctx(), "seed", &(), |tx| {
        tx.event("seed", None, Value::Null, Value::Null)?;
        Ok(tx.conn.execute(MANY_CLAIMS, [])?)
    });
    assert_eq!(made.unwrap(), 10_000);
    let is_over = AtomicBool::new(false);
    let (store, over, sources) = (&w.b.store, &is_over, w.sources());
    let longest = thread::scope(|scope| {
        let counting = scope.spawn(move || {
            let began = Instant::now();
            let look = read_session_files(store, &sources, &TimeZone::UTC, &|| false).unwrap();
            over.store(true, Ordering::SeqCst);
            (look, began.elapsed())
        });
        let mut longest = Duration::ZERO;
        while !over.load(Ordering::SeqCst) {
            let began = Instant::now();
            store
                .set_pref(
                    &owner_ctx(),
                    "seen",
                    json!(began.elapsed().as_nanos() as u64),
                )
                .unwrap();
            store.open_asks().unwrap();
            longest = longest.max(began.elapsed());
            thread::sleep(Duration::from_millis(20));
        }
        let (look, took) = counting.join().unwrap();
        assert!(look.is_done);
        println!(
            "{} MB in {took:?}, others waited {longest:?} at most",
            look.bytes >> 20
        );
        longest
    });
    let counted = w.of(AiProgram::Claude);
    let answers = i64::try_from(answers).unwrap();
    assert_eq!(
        (counted.written, counted.read_again),
        (answers * 200, answers * 40_000)
    );
    let began = Instant::now();
    assert_eq!(w.look().bytes, 0);
    println!("the second time: {:?}", began.elapsed());
    // Far less than anybody would notice as a window that hangs. Mostly it is a few hundredths.
    assert!(longest < Duration::from_secs(5), "{longest:?}");
}

#[test]
fn going_back_reads_the_rest_of_the_file_again_and_counts_each_answer_once() {
    use nonlinear_core::{Home, Store, go_back};
    let mut w = World::new();
    let data = w.b.dir.path().join("data");
    let open = || Store::open(Home::open(&data).unwrap(), w.b.clock.clone()).unwrap();
    w.b.store = open();
    w.b.store.start_worked().unwrap();
    w.b.store.count_tokens(&owner_ctx(), true).unwrap();
    let path = w.claude("one.jsonl");
    write(&path, &[w.answer(RUN, "msg_1", [10, 1, 0, 0])]);
    assert!(w.look().is_done);
    assert_eq!(on(&w, 0), Some(11));
    let old = w.b.store.back_up().unwrap();
    w.b.clock.advance(61_000);
    append(
        &path,
        &format!("{}\n", w.answer(RUN, "msg_2", [20, 2, 0, 0])),
    );
    assert!(w.look().is_done);
    assert_eq!(on(&w, 0), Some(33));
    let store = std::sync::Arc::new(w.b.store);
    let ready = store.get_ready_to_go_back(&old.dir).unwrap();
    go_back(
        ready,
        std::sync::Arc::into_inner(store).unwrap().close().unwrap(),
    )
    .unwrap();
    w.b.store = open();
    w.b.store.start_worked().unwrap();
    w.b.store.after_going_back().unwrap();
    assert_eq!(on(&w, 0), Some(11));
    for _ in 0..2 {
        assert!(w.look().is_done);
        assert_eq!(on(&w, 0), Some(33));
    }
}
