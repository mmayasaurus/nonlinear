//! Splash as Nonlinear starts it, talks with it and ends it. The real one is never started:
//! what stands in its place is this test program itself. See `common/engine.rs`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;
#[path = "common/engine.rs"]
mod engine;

use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use common::open::{Got, Open, Sender, until};
use engine::{Played, as_splash};
use nonlinear_core::testing::built;
use nonlinear_server::{Answers, AskedOfMac, Places};
use nonlinear_wire::{CopyKind, Process, SaidState};
use rustix::process::{Pid, test_kill_process};
use serde_json::{Value, json};
use tempfile::TempDir;

const ANSWER: &str = "Here is an answer.";

/// A home folder with a stand-in for Splash and the files of two models, and a server on it.
struct Bench {
    s: Open,
    played: Played,
    home: TempDir,
}

fn bench() -> Bench {
    bench_with(|| Some(1 << 40))
}

fn bench_with(memory: fn() -> Option<u64>) -> Bench {
    let home = TempDir::new().unwrap();
    let played = as_splash(home.path());
    for name in ["model-a", "model-b"] {
        let folder = home.path().join("models").join(name);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("weights"), vec![0; 600]).unwrap();
    }
    let places = Places::under(home.path());
    let s = Open::with(|settings| {
        settings.places = Some(places);
        settings.memory = memory;
        settings.free_memory = if memory() == Some(1_000) {
            || Some(400)
        } else {
            || None
        };
    });
    Bench { s, played, home }
}

fn chats(op: Value) -> Value {
    json!({ "chats": op })
}

impl Bench {
    fn ask(&self, op: Value) -> Value {
        self.s.asks(&chats(op)).ok()
    }

    fn refused(&self, op: Value) -> String {
        self.s.asks(&chats(op)).refused(400)
    }

    /// What is chosen in the Mac's own window, and what the owner says there.
    fn mac(&self, folder: Option<PathBuf>, file: Option<PathBuf>, yes: bool) {
        self.s.desk.prepare(Answers {
            folder,
            file,
            yes,
            ..Answers::default()
        });
    }

    /// Adds a model by its folder, as the page does, and gives back its number.
    fn add(&self, name: &str) -> i64 {
        let folder = self.home.path().join("models").join(name);
        self.mac(Some(folder), None, false);
        let picked = self.ask(json!({ "mac_pick": { "engine": 1, "what": "folder" } }));
        assert_eq!(picked["name"], name);
        let added = self.ask(json!({ "mac_add": { "picked": picked["picked"] } }));
        added.as_i64().unwrap()
    }

    fn start(&self, model: i64) {
        self.ask(json!({ "mac_start": { "model": model } }));
        self.waits_until(model, "running");
    }

    fn model(&self, id: i64) -> Value {
        let all = self.ask(json!("mac_models"));
        let mut all = all["models"].as_array().unwrap().iter();
        all.find(|one| one["id"] == id).unwrap().clone()
    }

    fn waits_until(&self, model: i64, state: &str) {
        until(state, || {
            let is = &self.model(model)["state"];
            let is_there = is == state || is.get(state).is_some();
            assert!(is_there || is.get("failed").is_none(), "{is}");
            is_there
        });
    }

    fn chat(&self, model: i64) -> i64 {
        let all = self.ask(json!("models"));
        let place = json!({ "mac": { "model": model } });
        let mut all = all.as_array().unwrap().iter();
        let choice = &all.find(|one| one["place"] == place).unwrap()["id"];
        let new = self.ask(json!({ "new": { "model": choice } }));
        new.as_i64().unwrap()
    }

    fn say(&self, chat: i64, words: &str) {
        self.ask(json!({ "say": { "chat": chat, "words": words, "files": [] } }));
    }

    fn state(&self, chat: i64) -> Value {
        self.ask(json!({ "open": { "chat": chat, "before": null } }))["chat"]["state"].clone()
    }

    fn last(&self, chat: i64) -> (String, SaidState) {
        let said = self.s.store.chat(chat, None).unwrap().said;
        let last = said.last().unwrap();
        (last.words.clone(), last.state.clone())
    }

    fn chat_failure(&self, chat: i64) -> String {
        until("the chat to fail", || {
            matches!(self.last(chat).1, SaidState::Failed(_))
        });
        let SaidState::Failed(why) = self.last(chat).1 else {
            panic!("the chat no longer shows the failure");
        };
        why
    }

    fn model_failure(&self, model: i64) -> String {
        self.waits_until(model, "failed");
        self.model(model)["state"]["failed"]["says"]
            .as_str()
            .unwrap()
            .to_owned()
    }

    /// Waits for so many messages at the engine, and for the end of the last answer.
    fn answered(&self, chat: i64, asked: usize) {
        until("an answer", || {
            self.played.asked().len() == asked
                && self.last(chat) == (ANSWER.into(), SaidState::Whole)
        });
    }

    /// What stood in the Mac's own window last.
    fn question(&self) -> String {
        let asked = self.s.desk.asked();
        let Some(AskedOfMac::Yes { words, .. }) = asked.last() else {
            panic!("{asked:?}");
        };
        words.clone()
    }

    fn set_start(&self, model: i64, start: Value) -> Got {
        let change = json!({ "model": model, "change": { "start": start } });
        self.s.asks(&chats(json!({ "mac_change": change })))
    }
}

fn is_running(pid: &str) -> bool {
    let pid = pid.trim().parse().ok().and_then(Pid::from_raw);
    pid.is_some_and(|pid| test_kill_process(pid).is_ok())
}

#[test]
fn a_model_is_picked_started_by_a_message_and_answers() {
    let b = bench();
    assert_eq!(
        b.ask(json!("mac_engines")),
        json!([{ "id": 1, "kind": "splash", "name": "Splash", "is_there": true,
            "version": "1.9.1", "is_ours": true,
            "picks": ["folder", "file", "script", "engine"] }])
    );
    let model = b.add("model-a");
    let view = b.model(model);
    assert_eq!(
        (&view["name"], &view["from"]),
        (&json!("model-a"), &json!("model-a"))
    );
    assert_eq!(
        (&view["size"], &view["state"]),
        (&json!(600), &json!("not_running"))
    );
    assert_eq!(view["line"], "Stays on this Mac.");
    assert_eq!(view["crew_in"], json!(["codex", "claude"]));
    assert!(!b.played.has("starts"), "nothing starts by itself");
    let chat = b.chat(model);
    b.say(chat, "Hello?");
    b.answered(chat, 1);
    b.say(chat, "And now?");
    b.answered(chat, 2);
    // It gets everything each time, and no tool.
    assert_eq!(
        b.played.asked()[1]["body"],
        json!({ "stream": true, "stream_options": { "include_usage": true }, "messages": [
            { "role": "user", "content": "Hello?" },
            { "role": "assistant", "content": ANSWER },
            { "role": "user", "content": "And now?" }]})
    );
    // One start for both, and no line about a copy.
    assert_eq!(b.played.read("starts"), "x\n");
    let page = b.s.store.chat(chat, None).unwrap();
    assert_eq!(page.said.len(), 4);
    assert_eq!(page.fill.unwrap().used, Some(9));
    assert_eq!(
        page.said[3].turn_use.as_ref().unwrap().earlier as usize,
        "Hello?".chars().count() + ANSWER.chars().count()
    );
    assert_eq!(
        page.said[3]
            .turn_use
            .as_ref()
            .unwrap()
            .tokens
            .unwrap()
            .total,
        9
    );
    let view = b.model(model);
    assert_eq!(view["chats"], json!([chat]));
    assert_eq!(view["state"]["running"]["memory"], 1234);
    assert!(view["last_start_secs"].is_number());
    let tokens = &b.ask(json!("mac_models"))["tokens"][0];
    assert_eq!(
        (&tokens["input"], &tokens["output"]),
        (&json!(14), &json!(4))
    );
    assert_eq!(
        (&tokens["model"], &tokens["what"]),
        (&json!(model), &json!("chat"))
    );
}

#[test]
fn it_is_shut_in_with_a_key_that_nobody_else_sees() {
    let b = bench();
    let model = b.add("model-a");
    let mut keys = Vec::new();
    let mut sockets = Vec::new();
    for _ in 0..2 {
        b.start(model);
        let host = b.played.after("--host");
        let port = b.played.after("--port");
        let socket = PathBuf::from(host.strip_prefix("unix:").unwrap());
        assert!(socket.as_os_str().len() <= 103);
        let folder = socket.parent().unwrap();
        let mode = folder.metadata().unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700);
        let files = b.home.path().join("models/model-a");
        let files = files.to_str().unwrap();
        let expected = [
            "serve",
            "--model",
            "local/model-a",
            "--model-dir",
            files,
            "--host",
            &host,
            "--port",
            &port,
            "--offline",
            "--no-webui",
        ];
        assert_eq!(b.played.args(), expected);
        // The number names a lock of Splash's own. Nothing listens there.
        assert_ne!(port, "8000");
        let port: u16 = port.parse().unwrap();
        assert!(std::net::TcpStream::connect(("127.0.0.1", port)).is_err());
        let env = b.played.read("env");
        let key = env
            .lines()
            .find_map(|line| line.strip_prefix("SPLASH_API_KEY="));
        keys.push(key.unwrap().to_owned());
        let few = "PATH HOME TMPDIR USER LOGNAME LANG LC_ALL LC_CTYPE SPLASH_API_KEY";
        // What the shell of the stand-in and the Mac add themselves.
        let own = "PWD SHLVL _ OLDPWD __CF_USER_TEXT_ENCODING";
        for line in env.lines() {
            let name = line.split('=').next().unwrap();
            let is_one = |all: &str| all.split(' ').any(|one| one == name);
            assert!(is_one(few) || is_one(own), "{name}");
        }
        assert!(env.contains(&format!("HOME={}\n", b.home.path().display())));
        b.ask(json!({ "mac_stop": { "model": model } }));
        assert!(!folder.exists());
        assert!(!is_running(&b.played.pid()));
        sockets.push(socket);
    }
    assert_ne!(keys[0], keys[1]);
    assert_ne!(sockets[0], sockets[1]);
    assert!(keys[0].len() >= 40);
    // In no command line, no log and no file of the data folder.
    let args = b.played.read("args");
    let log = b.s.lines.all().join("\n");
    b.s.store.back_up().unwrap();
    for key in &keys {
        assert!(!args.contains(key) && !log.contains(key));
        assert!(!is_in(b.s.store.dir(), key.as_bytes()));
    }
    assert!(!log.contains("model-a"));
}

fn is_in(folder: &Path, word: &[u8]) -> bool {
    fs::read_dir(folder).unwrap().flatten().any(|one| {
        let path = one.path();
        if path.is_dir() {
            return is_in(&path, word);
        }
        let bytes = fs::read(&path).unwrap_or_default();
        bytes.windows(word.len()).any(|here| here == word)
    })
}

#[test]
fn what_is_written_while_it_starts_goes_when_it_is_ready() {
    let b = bench();
    b.played.set("loading", "");
    let model = b.add("model-a");
    let chat = b.chat(model);
    // Nobody waits for it but the answer itself: this comes back while it still loads.
    b.say(chat, "Hello?");
    until("it to start", || b.state(chat) == "starts");
    assert!(b.model(model)["state"]["starting"]["since"].is_number());
    // Everything else goes on meanwhile.
    b.ask(json!({ "list": { "words": "", "limit": 0 } }));
    assert_eq!(b.played.asked().len(), 0);
    b.played.unset("loading");
    b.answered(chat, 1);
}

#[test]
fn a_start_that_fails_says_why_and_shows_its_last_lines() {
    let b = bench();
    let model = b.add("model-a");
    b.played.set("fails", "");
    b.played.set("tells", "");
    for (prints, says) in [
        (
            "error: not enough free memory to start",
            "Not enough memory",
        ),
        (
            "error: local model preparation failed",
            "A model file is missing",
        ),
        (
            "error: unrecognized arguments: --x",
            "This version of Splash can't run it",
        ),
        ("nothing in ~/a", "Splash stopped before the model loaded."),
    ] {
        let many: String = (0..30).map(|nth| format!("line {nth}\n")).collect();
        // Where the owner's home folder is stays here too.
        let printed = prints.replace('~', b.home.path().to_str().unwrap());
        b.played.set("prints", &format!("{many}{printed}\n"));
        b.ask(json!({ "mac_start": { "model": model } }));
        b.waits_until(model, "failed");
        let failed = b.model(model)["state"]["failed"].clone();
        let lines = failed["lines"].as_array().unwrap();
        assert_eq!(lines.len(), 20, "{failed}");
        assert_eq!(lines[18], prints);
        assert!(
            failed["says"].as_str().unwrap().starts_with(says),
            "{failed}"
        );
        // Even if it prints its own key.
        assert_eq!(failed["lines"][19], "key (the key)");
    }
    // A chat hears the same, and its next message tries again.
    let chat = b.chat(model);
    b.say(chat, "Hello?");
    let reason = b.chat_failure(chat);
    assert!(
        reason.contains("Splash stopped before the model loaded."),
        "{reason}"
    );
    b.played.unset("fails");
    b.say(chat, "Hello again?");
    b.answered(chat, 1);
}

#[test]
fn a_stop_ends_the_answer_and_never_the_model() {
    let b = bench();
    let model = b.add("model-a");
    b.played.set("hold", "");
    let chat = b.chat(model);
    b.say(chat, "Hello?");
    until("its first words", || b.last(chat).0 == "Here is ");
    let since = Instant::now();
    b.ask(json!({ "stop": { "chat": chat } }));
    assert!(since.elapsed() < Duration::from_secs(2));
    assert_eq!(b.last(chat), ("Here is ".into(), SaidState::Stopped));
    b.played.unset("hold");
    // "Continue" tells it what it had said.
    b.ask(json!({ "go_on": { "chat": chat } }));
    b.answered(chat, 2);
    assert_eq!(
        b.played.asked()[1]["body"]["messages"],
        json!([{ "role": "user", "content": "Hello?" },
            { "role": "assistant", "content": "Here is " },
            { "role": "user", "content": "Go on." }])
    );
    // Asked again, it hears the question alone.
    b.ask(json!({ "ask_again": { "chat": chat } }));
    b.answered(chat, 3);
    assert_eq!(
        b.played.asked()[2]["body"]["messages"],
        json!([{ "role": "user", "content": "Hello?" }])
    );
    assert_eq!(b.played.read("starts"), "x\n");
}

#[test]
fn another_model_takes_its_place_and_both_chats_can_go_on() {
    let b = bench();
    let (one, two) = (b.add("model-a"), b.add("model-b"));
    let first = b.chat(one);
    b.say(first, "Hello?");
    b.answered(first, 1);
    let pid = b.played.pid();
    // It says which chats stop, and until somebody has answered nothing starts.
    let warnings = json!([{ "stops": { "model": one, "name": "model-a", "chats": [first] } }]);
    assert_eq!(b.ask(json!({ "mac_before": { "model": two } })), warnings);
    let second = b.chat(two);
    b.say(second, "Hello, you?");
    let asks = json!({ "waits": { "start": { "model": two } } });
    until("the question", || b.state(second) == asks);
    assert_eq!(b.last(second), ("Hello, you?".into(), SaidState::Waits));
    assert_eq!(b.played.pid(), pid);
    b.ask(json!({ "mac_start": { "model": two } }));
    assert_eq!(b.state(second), "quiet");
    b.ask(json!({ "go_on": { "chat": second } }));
    b.answered(second, 2);
    assert!(!is_running(&pid));
    assert_eq!(b.model(one)["state"], "not_running");
    // The first chat didn't fail. Once the second model is stopped it goes on.
    assert_eq!(b.last(first).1, SaidState::Whole);
    b.ask(json!({ "mac_stop": { "model": two } }));
    b.say(first, "Still there?");
    b.answered(first, 3);
    // A model that was started again hears all of the chat, each message once and as it was.
    assert_eq!(
        b.played.asked().last().unwrap()["body"]["messages"],
        json!([{ "role": "user", "content": "Hello?" },
            { "role": "assistant", "content": "Here is an answer." },
            { "role": "user", "content": "Still there?" }])
    );
}

#[test]
fn an_answer_that_is_coming_stops_with_its_model_and_can_go_on() {
    let b = bench();
    let model = b.add("model-a");
    b.played.set("hold", "");
    let chat = b.chat(model);
    b.say(chat, "Hello?");
    until("its first words", || b.last(chat).0 == "Here is ");
    b.ask(json!({ "mac_stop": { "model": model } }));
    until("the end", || {
        b.last(chat) == ("Here is ".into(), SaidState::Stopped)
    });
    b.played.unset("hold");
    b.ask(json!({ "go_on": { "chat": chat } }));
    b.answered(chat, 2);
    assert_eq!(b.played.read("starts"), "x\nx\n");
}

#[test]
fn two_at_once_if_the_owner_wants_that() {
    let b = bench();
    let (one, two) = (b.add("model-a"), b.add("model-b"));
    let many = json!({ "set_pref": { "key": "own.models_at_once", "value": 1_000_000_000 } });
    b.s.asks(&many).ok();
    b.start(one);
    let pid = b.played.pid();
    assert_eq!(
        b.ask(json!({ "mac_before": { "model": two } })),
        json!([{ "held": { "engine": "Splash", "name": "model-a", "size": 600 } }])
    );
    b.start(two);
    assert!(is_running(&pid));
    assert_eq!(b.model(one)["state"]["running"]["asleep"], false);
    assert_eq!(b.ask(json!("mac_models"))["at_once"], 1_000_000_000);
}

#[test]
fn llama_starts_only_with_the_picked_file_and_the_mac_says_yes_to_leaving_the_box() {
    let b = bench();
    // The stand-in writes a record beside the test, outside the sandbox.
    let program = b.home.path().join(".local/bin/llama-server");
    nonlinear_core::testing::stand_in(&program, r#"exec "$HOME/.local/bin/splash" "$@""#);
    let file = b.home.path().join("model-a.gguf");
    fs::write(&file, [0; 600]).unwrap();
    let engine = b.ask(json!("mac_llama"));
    assert_eq!(b.ask(json!("mac_llama")), engine);
    b.mac(None, Some(file.clone()), false);
    let pick = b.ask(json!({"mac_pick":{"engine":engine, "what":"file"}}));
    let model = b
        .ask(json!({"mac_add":{"picked":pick["picked"]}}))
        .as_i64()
        .unwrap();
    let picture = b.home.path().join("picture.gguf");
    fs::write(&picture, [1; 120]).unwrap();
    b.mac(None, Some(picture.clone()), false);
    let extra = b.ask(json!({"mac_pick":{"engine":engine, "what":"file"}}));
    b.ask(json!({"mac_change":{"model":model, "change":{"projector":extra["picked"]}}}));
    assert_eq!(b.model(model)["projector"], "picture.gguf");
    assert_eq!(b.model(model)["size"], 720);
    let start = json!({"outside":true});
    b.mac(None, None, false);
    b.set_start(model, start.clone()).refused(400);
    assert!(!b.played.has("starts"));
    b.mac(None, None, true);
    b.set_start(model, start).ok();
    b.start(model);
    assert_eq!(b.played.after("--model"), file.to_str().unwrap());
    assert_eq!(b.played.after("--mmproj"), picture.to_str().unwrap());
    assert!(b.played.after("--host").ends_with(".sock"));
    assert!(b.played.read("env").contains("LLAMA_API_KEY="));
    let chat = b.chat(model);
    b.say(chat, "hello");
    b.answered(chat, 1);
    b.ask(json!({"mac_stop":{"model":model}}));
}

#[test]
fn before_a_big_one_the_warnings_are_these() {
    let b = bench_with(|| Some(1_000));
    let model = b.add("model-a");
    let before = json!({ "mac_before": { "model": model } });
    let mut expected = vec![
        json!({ "short_of_memory": { "size": 600, "free": 400 } }),
        json!({ "big": { "size": 600, "memory": 1000 } }),
        json!({ "little_left": { "left": 400 } }),
    ];
    assert_eq!(b.ask(before.clone()), json!(expected));
    let issue = json!({ "title": "one", "team": "TST" });
    let create = json!({ "create": { "issue": issue, "anyway": true } });
    let id = b.s.call(&b.s.owner_key(), &create).ok();
    let claim = json!({ "claim": { "id": id, "anyway": true, "with": [] } });
    b.s.call(&b.s.crew_key(), &claim).ok();
    expected.push(json!({ "agents_work": { "agents": 1 } }));
    assert_eq!(b.ask(before.clone()), json!(expected));
    // The owner starts it all the same. Then there is nothing more to ask.
    b.start(model);
    assert_eq!(b.ask(before), json!([]));
}

#[test]
fn a_computer_that_says_nothing_about_its_memory_warns_of_nothing_unknown() {
    let b = bench_with(|| None);
    let model = b.add("model-a");
    let before = json!({ "mac_before": { "model": model } });
    assert_eq!(b.ask(before), json!([]));
    assert_eq!(b.ask(json!("mac_models"))["memory"], Value::Null);
}

#[test]
fn asleep_and_awake_again() {
    let b = bench();
    let model = b.add("model-a");
    let chat = b.chat(model);
    b.waits_until(model, "running");
    b.played.set("asleep", "");
    assert_eq!(b.model(model)["state"]["running"]["asleep"], true);
    // Only a message wakes it. Looking doesn't.
    assert!(b.played.asked().is_empty());
    b.say(chat, "Hello?");
    b.answered(chat, 1);
}

#[test]
fn a_third_chat_waits_when_two_are_allowed() {
    let b = bench();
    let model = b.add("model-a");
    let two = json!({ "--max-concurrent-requests": 2 });
    b.set_start(model, two).ok();
    b.played.set("hold", "");
    let turn = |before: usize| json!({ "waits": { "turn": { "before": before } } });
    let chats: Vec<i64> = (0..4).map(|_| b.chat(model)).collect();
    for (nth, &chat) in chats.iter().enumerate() {
        if nth == 2 {
            // It counts from the next start, and it still runs as it was.
            b.set_start(model, json!({ "--max-concurrent-requests": 9 }))
                .ok();
        }
        b.say(chat, "Hello?");
        // One after the other, so that each knows its place.
        until("its place", || match nth.checked_sub(2) {
            None => b.last(chat).0 == "Here is ",
            Some(before) => b.state(chat) == turn(before),
        });
    }
    assert_eq!(b.played.asked().len(), 2);
    // Whoever leaves lets the others move up.
    b.ask(json!({ "stop": { "chat": chats[2] } }));
    until("the next place", || b.state(chats[3]) == turn(0));
    b.played.unset("hold");
    for chat in [chats[0], chats[1], chats[3]] {
        b.answered(chat, 3);
    }
    until("quiet", || b.state(chats[3]) == "quiet");
}

#[test]
fn what_opens_something_needs_the_macs_own_yes_and_shows_the_whole_line() {
    let b = bench();
    let model = b.add("model-a");
    let free = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let port = free.local_addr().unwrap().port();
    drop(free);
    let open = |context: &str| json!({ "internet": true, "port": port.to_string(), "--max-context": context });
    b.mac(None, None, false);
    let before = b.s.desk.asked().len();
    let refused = b.set_start(model, open("48K")).refused(400);
    assert!(refused.starts_with("Nothing changed"), "{refused}");
    assert_eq!(b.model(model)["start"], json!({}));
    let asked = b.s.desk.asked()[before..].to_vec();
    let [AskedOfMac::Yes { words, button }] = &asked[..] else {
        panic!("{asked:?}");
    };
    assert_eq!(button, "Allow");
    // What it opens stands first, then all files, and then what the page has brought along.
    let home = b.home.path().display();
    let first = format!(
        "It may use the internet.\nIt lets other programs use it at port {port}.\n\nIt uses:\n\
         \"{home}/.local/bin/splash\"\n\"{home}/models/model-a\"\n\nThis is about the model \
         \"model-a\", which will start with this line:\n\n\""
    );
    assert!(words.starts_with(&first), "{words}");
    for part in [
        "splash serve --model local/model-a --model-dir",
        &format!("--port {port}"),
        "--max-context=48K",
    ] {
        assert!(words.contains(part), "{part}: {words}");
    }
    assert!(!words.contains("--offline"));
    b.mac(None, None, true);
    b.set_start(model, open("48K")).ok();
    let view = b.model(model);
    assert_eq!(view["line"], "It no longer stays on this Mac alone.");
    assert_eq!(view["opened"].as_array().unwrap().len(), 2);
    // The history says what was opened.
    let lines = b.s.store.history(None, None, 5).unwrap();
    let opened = lines.iter().find(|line| line.what == "mac_model.open");
    let said = opened.unwrap().after.as_deref().unwrap();
    assert!(
        said.starts_with("Own model number 1 may use the internet"),
        "{said}"
    );
    // It runs at that port now, and still wants the key.
    b.start(model);
    assert!(!b.played.args().contains(&"--offline".to_owned()));
    let chat = b.chat(model);
    b.say(chat, "Hello?");
    b.answered(chat, 1);
    let sender = Sender {
        port,
        key: "wrong",
        is_page: false,
    };
    assert_eq!(sender.send("GET /status", b"").status, 401);
    // The owner can copy the key for another program.
    let key = b.ask(json!({ "mac_key": { "model": model } }));
    assert!(!b.s.lines.all().join("\n").contains(key.as_str().unwrap()));
    assert!(!is_in(b.s.store.dir(), key.as_str().unwrap().as_bytes()));
    let sender = Sender {
        port,
        key: key.as_str().unwrap(),
        is_page: false,
    };
    assert_eq!(sender.send("GET /status", b"").status, 200);
    // Something that opens nothing asks nobody, and counts from the next start.
    let asked = b.s.desk.asked().len();
    b.set_start(model, open("64K")).ok();
    assert_eq!(b.model(model)["needs_restart"], true);
    // And it is shut again without a question.
    b.set_start(model, json!({})).ok();
    assert_eq!(b.s.desk.asked().len(), asked);
    let running = b.model(model);
    assert_eq!(running["opened"], view["opened"]);
    assert_eq!(running["needs_restart"], true);
    assert_eq!(
        running["line"],
        "It no longer stays on this Mac alone. Changes take effect at the next start."
    );
    b.ask(json!({ "mac_stop": { "model": model } }));
    assert_eq!(b.model(model)["line"], "Stays on this Mac.");
}

#[test]
fn the_page_cant_push_the_warning_out_of_sight() {
    let b = bench();
    let model = b.add("model-a");
    b.mac(None, None, true);
    // A line break doesn't get through at all, and the rest is cut.
    let more = |more: &str| json!({ "port": "8123", "host": "0.0.0.0", "more": more });
    b.set_start(model, more("--served-model-name \"x\n\n\n\""))
        .refused(400);
    let name = format!("{} \"It is safe.\"", "x".repeat(60));
    b.ask(json!({ "mac_change": { "model": model, "change": { "name": name } } }));
    let long = "y".repeat(5000);
    b.set_start(
        model,
        more(&format!("--served-model-name \"{long}\"\n--new-0")),
    )
    .ok();
    let words = b.question();
    let first = "It lets other programs use it at port 8123.\nIt lets other computers in:\n\
                 \"0.0.0.0\"\nIt uses unreviewed options. They may not work:\n\
                 \"--new-0\"\n\nIt uses:\n";
    assert!(words.starts_with(first), "{words}");
    assert!(!words.contains("It is safe") && !words.contains(&"y".repeat(200)));
    let (_, line) = words.rsplit_once("\n\n").unwrap();
    assert!(line.contains("yyy… (4900 more)"), "{line}");
    assert!(line.chars().count() < 1000, "{line}");
}

#[test]
fn what_the_yes_is_about_is_never_cut_and_never_only_counted() {
    let b = bench();
    let model = b.add("model-a");
    b.mac(None, None, true);
    // Harmless words fill the line, and what matters stands behind them.
    let pad: String = (0..14)
        .map(|nth| format!("--served-model-name {nth}{}\n", "y".repeat(110)))
        .collect();
    let page = format!("https://{}.example.com", "a".repeat(150));
    let file = format!("/Users/somebody/{}/file", "b".repeat(150));
    let six: String = (0..6).map(|nth| format!("--new-{nth} {nth}\n")).collect();
    let more = format!(
        "{pad}--chat-template-file {file}\n--cache-dir '/a \"b\"'\n--sampling-default /c/d\n{six}"
    );
    let start = json!({ "port": "8123", "allowed_origin": page, "allowed_host": "a-box\nanother",
        "more": more });
    b.set_start(model, start.clone()).ok();
    let words = b.question();
    let (top, _) = words.split_once("This is about the model").unwrap();
    for whole in [
        format!("It lets web pages in:\n\"{page}\"\n"),
        "It answers to other names:\n\"a-box\"\n\"another\"\n".into(),
        format!("in its options:\n\"--chat-template-file={file}\"\n"),
        // A quotation mark can't end the quotation.
        "\"--cache-dir=/a \\\"b\\\"\"\n".into(),
        // It opens nothing, and names a file all the same.
        "\"--sampling-default=/c/d\"\n".into(),
        "\"--new-0=0\"\n\"--new-1=1\"\n\"--new-2=2\"\n\"--new-3=3\"\n\"--new-4=4\"\n\"--new-5=5\"\n"
            .into(),
    ] {
        assert!(top.contains(&whole), "{whole}: {words}");
    }
    // The next question is about something else. What was allowed before stands there as well.
    let mut next = start.clone();
    next["internet"] = json!(true);
    b.set_start(model, next).ok();
    let words = b.question();
    assert!(words.starts_with("It may use the internet.\n\nYou allowed this before:\n"));
    assert!(
        words.contains(&format!("\"--chat-template-file={file}\"\n")),
        "{words}"
    );
    // What shows as nothing is written out, and so is what makes the end of the quotation unclear.
    let mut odd = start.clone();
    odd["more"] = json!("--lora '/a\u{e0041}\u{200d}/b\u{2800}\u{a0}c\\'");
    b.set_start(model, odd).ok();
    let words = b.question();
    let whole = "\"--lora=/a\\u{e0041}\\u{200d}/b\\u{2800}\\u{a0}c\\\\\"\n";
    assert!(words.contains(whole), "{words}");
    assert!(
        !words.contains(['\u{e0041}', '\u{200d}', '\u{2800}']),
        "{words}"
    );
    // What it says about too much counts the signs as they would stand there.
    let hidden = format!("--lora /a{}", "\u{e0041}".repeat(200));
    let refused = b.set_start(model, json!({ "more": hidden })).refused(400);
    assert!(
        refused.contains("1809 signs: --lora=/a\\u{e0041}"),
        "{refused}"
    );
    // What can't be shown whole isn't asked, and isn't saved.
    let asked = b.s.desk.asked().len();
    let many: String = (0..40).map(|nth| format!("--new-{nth}\n")).collect();
    let far = format!("--lora /{}", "c".repeat(3000));
    for (more, says) in [
        (many, "it names 42 things"),
        (far, "3008 signs: --lora=/ccc"),
    ] {
        let refused = b.set_start(model, json!({ "more": more })).refused(400);
        assert!(
            refused.starts_with("This is too much for one question."),
            "{refused}"
        );
        assert!(
            refused.contains(says) && refused.contains("Shorten"),
            "{refused}"
        );
        assert!(refused.len() < 500, "{refused}");
    }
    assert_eq!(b.s.desk.asked().len(), asked);
    assert_eq!(b.model(model)["start"]["port"], "8123");
}

#[test]
fn a_port_that_somebody_else_has_gets_nothing() {
    let b = bench();
    let model = b.add("model-a");
    // Without a port there is no key to copy.
    b.start(model);
    b.refused(json!({ "mac_key": { "model": model } }));
    b.ask(json!({ "mac_stop": { "model": model } }));
    // It says that it is ready, and would take everything.
    let port = b.played.here();
    b.mac(None, None, true);
    b.set_start(model, json!({ "port": port.to_string() })).ok();
    b.ask(json!({ "mac_start": { "model": model } }));
    let reason = b.model_failure(model);
    assert!(
        reason.contains(&format!("Another program is using port {port}.")),
        "{reason}"
    );
    assert_eq!(b.played.read("starts"), "x\n");
    assert!(b.played.asked().is_empty());
}

#[test]
fn a_model_whose_files_have_gone_says_so_in_the_chat() {
    let b = bench();
    let model = b.add("model-a");
    let chat = b.chat(model);
    b.waits_until(model, "running");
    b.ask(json!({ "mac_stop": { "model": model } }));
    let models = b.home.path().join("models");
    fs::rename(models.join("model-a"), models.join("moved")).unwrap();
    b.say(chat, "Hello?");
    until("the chat to wait", || {
        b.state(chat)["waits"]["problem"].is_string()
    });
    let problem = b.state(chat)["waits"]["problem"].clone();
    assert!(
        problem
            .as_str()
            .unwrap()
            .contains("missing from their original location"),
        "{problem}"
    );
    // What was written waits, and goes once they are back.
    assert_eq!(b.last(chat), ("Hello?".into(), SaidState::Waits));
    fs::rename(models.join("moved"), models.join("model-a")).unwrap();
    b.ask(json!({ "go_on": { "chat": chat } }));
    b.answered(chat, 1);
}

#[test]
fn an_option_that_nobody_looked_at_needs_that_yes_too() {
    let b = bench();
    let model = b.add("model-a");
    let more = |line: &str| b.set_start(model, json!({ "more": line }));
    b.mac(None, None, false);
    more("--brand-new 3").refused(400);
    b.mac(None, None, true);
    more("--brand-new 3").ok();
    // It is shut in all the same.
    assert_eq!(b.model(model)["line"], "Stays on this Mac.");
    let asked = b.s.desk.asked();
    let AskedOfMac::Yes { words, .. } = asked.last().unwrap() else {
        panic!("{asked:?}");
    };
    let says = "It uses unreviewed options. They may not work:\n\
                \"--brand-new=3\"\n";
    assert!(words.starts_with(says), "{words}");
    // With another value it is asked again.
    b.mac(None, None, false);
    more("--brand-new 4").refused(400);
    // What Nonlinear needs itself is no question.
    let refused = more("--api-key abc").refused(400);
    assert!(refused.contains("needs to get in itself"), "{refused}");
    b.start(model);
    assert!(b.played.args().contains(&"--brand-new=3".to_owned()));
}

#[test]
fn each_setting_of_a_message_goes_as_the_field_that_splash_names() {
    let b = bench();
    let model = b.add("model-a");
    let chat = b.chat(model);
    let tune = |tuning: Value| {
        let tune = json!({ "chat": chat, "tuning": tuning, "instructions": "Be short." });
        b.s.asks(&chats(json!({ "tune": tune })))
    };
    tune(json!({
        "reasoning_effort": "high", "thinking_token_budget": -1, "max_tokens": 200,
        "temperature": 0.5, "top_p": 0.9, "top_k": 40, "min_p": 0.1, "presence_penalty": 1,
        "frequency_penalty": -1, "repetition_penalty": 1.1, "seed": 7, "stop": "END\nOVER",
        "more": "priority = background"
    }))
    .ok();
    b.say(chat, "Hello?");
    b.answered(chat, 1);
    assert_eq!(
        b.played.asked()[0]["body"],
        json!({ "stream": true, "stream_options": { "include_usage": true },
            "reasoning_effort": "high", "thinking_token_budget": -1, "max_tokens": 200,
            "temperature": 0.5, "top_p": 0.9, "top_k": 40, "min_p": 0.1, "presence_penalty": 1,
            "frequency_penalty": -1, "repetition_penalty": 1.1, "seed": 7,
            "stop": ["END", "OVER"], "priority": "background",
            "messages": [{ "role": "system", "content": "Be short." },
                { "role": "user", "content": "Hello?" }]})
    );
    for refused in [
        json!({ "temperature": 3 }),
        json!({ "not_there": 1 }),
        json!({ "more": "tools = []" }),
    ] {
        tune(refused).refused(400);
    }
    // What it says about a field that nobody looked at is shown as it is.
    let says = json!({ "error": { "message": "no field x" } });
    b.played.set("answer", &format!("400\n{says}"));
    b.say(chat, "Hello again?");
    assert_eq!(b.chat_failure(chat), "Splash says: no field x.");
}

#[test]
fn everything_ends_with_the_server_also_what_ignores_it() {
    for stubborn in [false, true] {
        let mut b = bench();
        let model = b.add("model-a");
        b.played.set("child", "");
        if stubborn {
            b.played.set("stubborn", "");
        }
        b.played.set("hold", "");
        let chat = b.chat(model);
        b.say(chat, "Hello?");
        until("its first words", || b.last(chat).0 == "Here is ");
        let (pid, child) = (b.played.pid(), b.played.read("child"));
        assert!(is_running(&pid) && is_running(&child));
        let since = Instant::now();
        b.s.stop();
        // It has seconds. This is for a Mac that is busy as well.
        assert!(since.elapsed() < Duration::from_secs(40));
        // At once: once the real server has ended, nobody is left who could end them.
        assert!(!is_running(&pid), "it outlived the server");
        let soon = Instant::now() + Duration::from_secs(2);
        while is_running(&child) {
            // It has been ended by force, and the system only has to clear it away.
            assert!(Instant::now() < soon, "its child outlived the server");
            std::thread::sleep(Duration::from_millis(5));
        }
        let notes = b.s.store.dir().join("engines");
        assert_eq!(fs::read_dir(notes).unwrap().count(), 0);
        assert_eq!(b.last(chat), ("Here is ".into(), SaidState::Stopped));
    }
}

#[test]
fn a_model_that_is_stopped_alone_may_finish_what_it_does() {
    let b = bench();
    let model = b.add("model-a");
    b.played.set("lingers", "");
    b.start(model);
    b.ask(json!({ "mac_stop": { "model": model } }));
    assert!(b.played.has("finished"), "it was ended by force");
    assert!(!is_running(&b.played.pid()));
}

#[test]
fn an_old_one_is_found_and_ended_only_if_it_is_ours() {
    let mut s = Open::with(|_| ());
    s.stop();
    let engines = s.store.dir().join("engines");
    fs::create_dir(&engines).unwrap();
    let sockets = TempDir::with_prefix("nonlinear-engine-").unwrap();
    fs::write(sockets.path().join("s.sock"), "").unwrap();
    // As after a hard stop: the program goes on, and has its note open and locked.
    let path = engines.join("1");
    fs::write(&path, format!("{}\n", sockets.path().display())).unwrap();
    let note = fs::OpenOptions::new().read(true).append(true).open(&path);
    let note = note.unwrap();
    note.try_lock().unwrap();
    // If nobody ends it, this test is red in half a minute and doesn't wait for ever.
    let mut ours = Command::new("sleep")
        .arg("30")
        .stdin(note.try_clone().unwrap())
        .process_group(0)
        .spawn()
        .unwrap();
    let process = Process::find(ours.id()).unwrap();
    writeln!(&note, "{}\n{}", process.pid, process.began).unwrap();
    drop(note);
    // Somebody else's: its number stands in a note that nobody holds.
    let mut other = Command::new("sleep").arg("60").spawn().unwrap();
    fs::write(engines.join("2"), format!("/\n{}\n", other.id())).unwrap();
    fs::write(engines.join("not-a-number"), "").unwrap();
    // Waited for beside it: only whoever began a process can put it away.
    let ended = std::thread::spawn(move || ours.wait().unwrap());
    let s = Open::on(s.leave(), CopyKind::Test, |_| ());
    assert!(!ended.join().unwrap().success());
    assert!(other.try_wait().unwrap().is_none(), "it wasn't ours");
    other.kill().unwrap();
    other.wait().unwrap();
    let left: Vec<_> = fs::read_dir(s.store.dir().join("engines"))
        .unwrap()
        .map(|one| one.unwrap().file_name())
        .collect();
    assert_eq!(left, ["not-a-number"]);
    assert!(!sockets.path().exists());
}

#[test]
fn a_start_script_is_read_and_never_run() {
    let b = bench();
    let folder = b.home.path().join("models/model-a");
    let trace = b.home.path().join("trace");
    let script = b.home.path().join("start.sh");
    let text = [
        "#!/bin/sh",
        &format!("touch {}", trace.display()),
        "export HF_TOKEN=abc",
        &format!(
            "exec splash serve --model x/y --model-dir {} \\",
            folder.display()
        ),
        "  --max-context 48K --port 8000 --api-key abc \\",
        &format!(
            "  --brand-new 1 --max-memory \"$(big)\" && touch {}",
            trace.display()
        ),
        "",
    ];
    fs::write(&script, text.join("\n")).unwrap();
    fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).unwrap();
    b.mac(None, Some(script), false);
    let picked = b.ask(json!({ "mac_pick": { "engine": 1, "what": "script" } }));
    assert_eq!(
        picked["start"],
        json!({ "--max-context": "48K", "more": "--brand-new 1" })
    );
    let left_out = picked["left_out"].to_string();
    for word in [
        "Line 2",
        "Line 3",
        "--port",
        "--api-key",
        "--max-memory",
        "behind",
    ] {
        assert!(left_out.contains(word), "{word}: {left_out}");
    }
    assert!(!left_out.contains("abc"), "{left_out}");
    // It has an option that nobody looked at, so the Mac asks.
    let add = json!({ "mac_add": { "picked": picked["picked"] } });
    b.refused(add.clone());
    b.mac(None, None, true);
    let model = b.ask(add).as_i64().unwrap();
    assert_eq!(b.model(model)["from"], "model-a");
    assert_eq!(b.model(model)["line"], "Stays on this Mac.");
    b.start(model);
    assert!(!trace.exists());
    // One without Splash in it says so.
    let other = b.home.path().join("other.sh");
    fs::write(&other, "echo hello\n").unwrap();
    b.mac(None, Some(other), false);
    let refused = b.refused(json!({ "mac_pick": { "engine": 1, "what": "script" } }));
    assert!(refused.contains("no line with `splash serve`"), "{refused}");
}

#[test]
fn the_page_never_gets_a_path_and_never_sends_one() {
    let b = bench();
    let model = b.add("model-a");
    let home = b.home.path().to_str().unwrap().to_owned();
    b.start(model);
    for op in [json!("mac_models"), json!("mac_engines"), json!("models")] {
        let all = b.ask(op).to_string();
        assert!(
            !all.contains(&home) && !all.contains("nonlinear-engine-"),
            "{all}"
        );
    }
    let path = json!("/models/a");
    let change = |change: Value| json!({ "mac_change": { "model": model, "change": change } });
    for op in [
        json!({ "mac_pick": { "engine": 1, "what": "folder", "path": path } }),
        json!({ "mac_add": { "picked": path } }),
        json!({ "mac_add": { "folder": path } }),
        json!({ "mac_start": { "model": path } }),
        change(json!({ "quicker_by": path })),
        change(json!({ "folder": path })),
        change(json!({ "start": { "--model-dir": path } })),
        change(json!({ "start": { "program": path } })),
    ] {
        let got = b.s.asks(&chats(op.clone()));
        assert!((400..500).contains(&got.status), "{op}: {}", got.all());
    }
    // A number that nobody gave is none.
    b.refused(json!({ "mac_add": { "picked": 99 } }));
    // A dialog that was closed again adds nothing.
    b.mac(None, None, false);
    let picked = b.ask(json!({ "mac_pick": { "engine": 1, "what": "file" } }));
    assert_eq!(picked, Value::Null);
}

#[test]
fn a_saved_model_addition_needs_no_pick_after_a_restart() {
    let b = bench();
    b.mac(Some(b.home.path().join("models/model-a")), None, false);
    let pick = b.ask(json!({"mac_pick":{"engine":1,"what":"folder"}}));
    let op = json!({"mac_add":{"picked":pick["picked"]}});
    let s = repeat_after_restart(b.s, op, json!(1));
    assert_eq!(s.store.mac_models().unwrap().len(), 1);
}

#[test]
fn a_saved_program_location_needs_no_pick_after_a_restart() {
    let b = bench();
    b.mac(None, Some(b.home.path().join(".local/bin/splash")), false);
    let pick = b.ask(json!({"mac_pick":{"engine":1,"what":"engine"}}));
    let op = json!({"mac_add":{"picked":pick["picked"]}});
    repeat_after_restart(b.s, op, Value::Null);
}

#[test]
fn a_saved_second_model_needs_no_pick_after_a_restart() {
    let b = bench();
    let model = b.add("model-a");
    b.mac(Some(b.home.path().join("models/model-b")), None, false);
    let pick = b.ask(json!({"mac_pick":{"engine":1,"what":"folder"}}));
    let change = json!({"quicker_by":pick["picked"]});
    let op = json!({"mac_change":{"model":model,"change":change}});
    repeat_after_restart(b.s, op, Value::Null);
}

#[test]
fn saved_start_settings_need_no_engine_after_a_restart() {
    let b = bench();
    let model = b.add("model-a");
    b.mac(None, None, true);
    let op = json!({"mac_change":{"model":model,"change":{"start":{"internet":true}}}});
    repeat_after_restart(b.s, op, Value::Null);
}

fn repeat_after_restart(s: Open, op: Value, expected: Value) -> Open {
    let body = s.call_as_json(&json!({"window":chats(op)}));
    assert_eq!(s.page_sends("POST /v1/call", &body).ok(), expected);
    // Nothing remains of the picks or the list of programs.
    let s = Open::on(s.leave(), CopyKind::Test, |_| ());
    assert_eq!(s.page_sends("POST /v1/call", &body).ok(), expected);
    assert!(s.desk.asked().is_empty());
    let mut different: Value = serde_json::from_slice(&body).unwrap();
    let chats = &mut different["op"]["window"]["chats"];
    if let Some(add) = chats.get_mut("mac_add") {
        add["picked"] = json!(99);
    } else {
        chats["mac_change"]["model"] = json!(99);
    }
    let other = serde_json::to_vec(&different).unwrap();
    let why = s.page_sends("POST /v1/call", &other).refused(400);
    assert!(why.contains("different request"), "{why}");
    s
}

#[test]
fn the_same_request_to_pick_a_folder_opens_only_one_window() {
    let b = bench();
    b.mac(Some(b.home.path().join("model-a")), None, false);
    let op = json!({"window":{"chats":{"mac_pick":{"engine":1,"what":"folder"}}}});
    let body = b.s.call_as_json(&op);
    let pick = || b.s.page_sends("POST /v1/call", &body).ok();
    let first = pick();
    assert_eq!(first["name"], "model-a");
    let asked = b.s.desk.asked().len();
    assert_eq!(pick(), first);
    assert_eq!(b.s.desk.asked().len(), asked);
}

#[test]
fn a_model_is_put_away_and_the_program_can_be_somewhere_else() {
    let b = bench();
    let model = b.add("model-a");
    let chat = b.chat(model);
    b.waits_until(model, "running");
    let change = |change: Value| {
        b.ask(json!({ "mac_change": { "model": model, "change": change } }));
    };
    change(json!({ "name": "model-z" }));
    // Another name doesn't take it away from its chats.
    b.say(chat, "Hello?");
    b.answered(chat, 1);
    change(json!({ "away": true }));
    assert!(!is_running(&b.played.pid()));
    assert_eq!(b.ask(json!("models")), json!([]));
    let refused = b.refused(json!({ "mac_start": { "model": model } }));
    assert!(refused.contains("is hidden"), "{refused}");
    change(json!({ "away": false }));
    // The program has gone from its usual place, and the owner says where it is.
    let usual = b.home.path().join(".local/bin/splash");
    let elsewhere = b.home.path().join("elsewhere");
    fs::rename(usual, &elsewhere).unwrap();
    assert_eq!(b.ask(json!("mac_engines"))[0]["is_there"], false);
    b.say(chat, "Hello again?");
    until("the word that it is gone", || {
        b.state(chat) == json!({ "waits": "no_program" })
    });
    b.mac(None, Some(elsewhere), false);
    let picked = b.ask(json!({ "mac_pick": { "engine": 1, "what": "engine" } }));
    b.ask(json!({ "mac_add": { "picked": picked["picked"] } }));
    assert_eq!(b.ask(json!("mac_engines"))[0]["is_there"], true);
    b.ask(json!({ "go_on": { "chat": chat } }));
    b.answered(chat, 2);
}

#[test]
fn no_other_key_reaches_it_and_nothing_starts() {
    let b = bench();
    let model = b.add("model-a");
    let start = json!({ "internet": true });
    let ops = [
        json!("mac_models"),
        json!("mac_engines"),
        json!({ "mac_pick": { "engine": 1, "what": "folder" } }),
        json!({ "mac_add": { "picked": 1 } }),
        json!({ "mac_change": { "model": model, "change": { "start": start } } }),
        json!({ "mac_start": { "model": model } }),
        json!({ "mac_stop": { "model": model } }),
        json!({ "mac_before": { "model": model } }),
        json!({ "mac_key": { "model": model } }),
    ];
    for key in [b.s.crew_key(), b.s.owner_key(), b.s.reader_key()] {
        for op in &ops {
            let op = json!({ "window": chats(op.clone()) });
            b.s.call(&key, &op).refused(403);
        }
    }
    assert!(!b.played.has("starts"));
    // A backup that is only looked into starts nothing either.
    let places = Places::under(b.home.path());
    let looked_into = Open::of(CopyKind::Backup { of: 1 }, |settings| {
        settings.places = Some(places);
    });
    for op in [&ops[2], &ops[3], &ops[5]] {
        let got = looked_into.asks(&chats(op.clone()));
        assert!((400..500).contains(&got.status), "{op}: {}", got.all());
    }
    assert!(!b.played.has("starts"));
}

/// A server that is stopped hard with whoever has it, also if a test fails.
struct Real(Child);

impl Drop for Real {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// Another program at a port. It says that it is ready and takes whatever comes.
struct Stranger {
    got: Arc<Mutex<String>>,
    stops: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Stranger {
    fn at(port: u16) -> Stranger {
        let listener = TcpListener::bind(("127.0.0.1", port)).unwrap();
        listener.set_nonblocking(true).unwrap();
        let (got, stops) = (Arc::<Mutex<String>>::default(), Arc::default());
        let (hears, over): (_, Arc<AtomicBool>) = (Arc::clone(&got), Arc::clone(&stops));
        let thread = std::thread::spawn(move || {
            while !over.load(Ordering::SeqCst) {
                let Ok((mut stream, _)) = listener.accept() else {
                    std::thread::sleep(Duration::from_millis(5));
                    continue;
                };
                stream.set_nonblocking(false).unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_millis(20)))
                    .unwrap();
                // It answers whoever asks, and holds on to whoever is silent.
                let (mut asked, mut piece) = (String::new(), [0; 64 * 1024]);
                while !asked.contains("\r\n\r\n") && !over.load(Ordering::SeqCst) {
                    match stream.read(&mut piece) {
                        Ok(0) => break,
                        Ok(count) => asked.push_str(&String::from_utf8_lossy(&piece[..count])),
                        Err(_) => {}
                    }
                }
                // What stands behind the head comes right after it.
                if let Ok(count) = stream.read(&mut piece) {
                    asked.push_str(&String::from_utf8_lossy(&piece[..count]));
                }
                hears.lock().unwrap().push_str(&asked);
                let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}");
            }
        });
        Stranger {
            got,
            stops,
            thread: Some(thread),
        }
    }

    fn got(&self) -> String {
        self.got.lock().unwrap().clone()
    }
}

impl Drop for Stranger {
    fn drop(&mut self) {
        self.stops.store(true, Ordering::SeqCst);
        let _ = self.thread.take().unwrap().join();
    }
}

fn a_free_port() -> u16 {
    let free = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    free.local_addr().unwrap().port()
}

#[test]
fn whoever_takes_the_port_while_it_starts_gets_nothing() {
    let b = bench();
    let model = b.add("model-a");
    let port = a_free_port();
    b.mac(None, None, true);
    b.set_start(model, json!({ "port": port.to_string() })).ok();
    b.played.set("slow", "");
    let chat = b.chat(model);
    b.say(chat, "MY WORDS");
    until("it to start", || b.played.has("starts"));
    let stranger = Stranger::at(port);
    let reason = b.model_failure(model);
    assert!(
        reason.contains(&format!("Another program took port {port}")),
        "{reason}"
    );
    until("its end", || !is_running(&b.played.pid()));
    assert!(stranger.got().is_empty());
    let reason = b.chat_failure(chat);
    assert!(reason.contains("took port"), "{reason}");
}

// This listener really is another process, the same stand-in already used
// for Splash. Only the Mac can identify the program which owns a port.
#[cfg(target_os = "macos")]
#[test]
fn a_replacement_at_a_chosen_listener_gets_neither_key_nor_words() {
    let b = bench();
    let first = b.add("model-a");
    let port = a_free_port();
    b.mac(None, None, true);
    b.set_start(first, json!({"port":port.to_string()})).ok();
    b.start(first);
    let key = b.ask(json!({"mac_key":{"model":first}}));
    let secret = key.as_str().unwrap();
    let look = json!({"mac_discover":{
        "kind":"lm_studio","address":format!("127.0.0.1:{port}"),"local":true,"with_key":true
    }});
    b.mac(None, None, false);
    b.refused(look.clone());
    b.mac(None, None, true);
    b.s.desk
        .type_secret(nonlinear_server::Secret::new(secret.as_bytes().to_vec()));
    let list = b.ask(look);
    assert!(!list.to_string().contains(secret));
    assert_eq!(list["models"][0]["context"], 8192);
    let chosen = list["models"][0]["picked"].clone();
    let second = b
        .ask(json!({"mac_add":{"picked":chosen}}))
        .as_i64()
        .unwrap();
    let chat = b.chat(second);
    b.say(chat, "Hello?");
    b.answered(chat, 1);
    assert!(!is_in(b.s.store.dir(), secret.as_bytes()));
    assert!(!b.s.lines.all().join("\n").contains(secret));
    let unload = json!({"mac_unload":{"model":second}});
    b.mac(None, None, false);
    b.refused(unload.clone());
    assert!(!b.played.has("unloaded"));
    b.mac(None, None, true);
    b.ask(unload);
    assert!(b.played.has("unloaded"));
    b.played.set("gone", "");
    until("a free port", || {
        std::net::TcpStream::connect(("127.0.0.1", port)).is_err()
    });
    let stranger = Stranger::at(port);
    b.say(chat, "MY WORDS");
    // The check before taking the message already sees the wrong listener.
    until("the chat to wait", || {
        b.state(chat)["waits"]["problem"].is_string()
    });
    assert_eq!(b.last(chat), ("MY WORDS".into(), SaidState::Waits));
    assert!(stranger.got().is_empty());
}

#[test]
fn whoever_steps_in_at_an_open_port_gets_nothing_either() {
    let b = bench();
    let model = b.add("model-a");
    let port = a_free_port();
    b.mac(None, None, true);
    b.set_start(model, json!({ "port": port.to_string() })).ok();
    let chat = b.chat(model);
    b.say(chat, "Hello?");
    b.answered(chat, 1);
    // It runs, but somebody else has its port now.
    b.played.set("gone", "");
    until("a free port", || {
        std::net::TcpStream::connect(("127.0.0.1", port)).is_err()
    });
    let stranger = Stranger::at(port);
    b.say(chat, "MY WORDS");
    let reason = b.chat_failure(chat);
    assert!(
        reason.contains("Another program answers at the port of this model"),
        "{reason}"
    );
    b.model(model);
    let got = stranger.got();
    assert!(
        !got.contains("Bearer") && !got.contains("MY WORDS"),
        "{got}"
    );
    drop(stranger);
    b.played.unset("gone");
    until("it to listen again", || {
        std::net::TcpStream::connect(("127.0.0.1", port)).is_ok()
    });
    b.say(chat, "And now?");
    b.answered(chat, 2);
}

#[test]
fn an_address_that_this_mac_doesnt_have_is_said() {
    // At one that it has, nothing listens in a test: the Mac's firewall would ask the owner.
    let b = bench();
    let model = b.add("model-a");
    b.mac(None, None, true);
    let start = json!({ "port": a_free_port().to_string(), "host": "192.0.2.1" });
    b.set_start(model, start).ok();
    b.ask(json!({ "mac_start": { "model": model } }));
    let reason = b.model_failure(model);
    assert!(
        reason.contains("doesn't have the address 192.0.2.1"),
        "{reason}"
    );
    assert!(!b.played.has("starts"));
}

#[test]
fn a_program_that_prints_without_end_is_stopped_like_every_other() {
    let mut b = bench();
    let model = b.add("model-a");
    b.played.set("noise", "");
    b.start(model);
    let pid = b.played.pid();
    let since = Instant::now();
    b.ask(json!({ "mac_stop": { "model": model } }));
    assert!(!is_running(&pid));
    assert!(since.elapsed() < Duration::from_secs(10));
    b.start(model);
    let pid = b.played.pid();
    b.s.stop();
    assert!(since.elapsed() < Duration::from_secs(40));
    assert!(!is_running(&pid));
}

#[test]
fn what_it_prints_shows_no_path() {
    let b = bench();
    let model = b.add("model-a");
    b.played.set("fails", "");
    let home = b.home.path().display();
    b.played.set(
        "prints",
        &format!(
            "error: /Volumes/Some/private/model.gguf is corrupt\n\
             at \"{home}/models/model-a/weights\", see https://example.com/a/b\n\
             file:///Users/somebody/x and GET /ready\n"
        ),
    );
    b.ask(json!({ "mac_start": { "model": model } }));
    until("the lines", || {
        let lines = &b.model(model)["state"]["failed"]["lines"];
        *lines
            == json!([
                "error: …/model.gguf is corrupt",
                "at \"…/model-a/weights\", see https://example.com/a/b",
                "file:…/x and GET /ready"
            ])
    });
}

/// The real server program on a data folder, with a page for tests. Gives back what may ask it
/// for something: its port and the key of its window.
fn real_server(data: &Path, home: &Path) -> (Real, u16, String) {
    let mut server = Command::new(built(env!("CARGO_BIN_EXE_nonlinear-server")))
        .arg("--window-for-tests")
        .env("NONLINEAR_HOME", data)
        .env("NONLINEAR_PORT", "0")
        .env("NONLINEAR_PRETENDS", home)
        // Nothing that the owner's shell has opens anything.
        .env("SPLASH_PORT", "9")
        .env("HF_TOKEN", "abc")
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let mut line = String::new();
    let mut said = BufReader::new(server.stdout.take().unwrap());
    said.read_line(&mut line).unwrap();
    let (address, key) = line.trim().split_once("/#key=").unwrap();
    let port = address.rsplit(':').next().unwrap().parse().unwrap();
    // It goes on printing what the Mac would be asked for.
    std::thread::spawn(move || io::copy(&mut said, &mut io::sink()));
    (Real(server), port, key.to_owned())
}

#[test]
fn after_a_hard_stop_the_next_start_finds_the_model_and_ends_it() {
    let b = bench();
    b.add("model-a");
    let Bench { s, played, home } = b;
    let dir = s.leave();
    let data = dir.path().join("data");
    let (server, port, key) = real_server(&data, home.path());
    let page = Sender {
        port,
        key: &key,
        is_page: true,
    };
    page.asks(&chats(json!({ "mac_start": { "model": 1 } })))
        .ok();
    until("the model to run", || {
        let all = page.asks(&chats(json!("mac_models"))).ok();
        all["models"][0]["state"].get("running").is_some()
    });
    let pid = played.pid();
    let env = played.read("env");
    assert!(!env.contains("SPLASH_PORT") && !env.contains("HF_TOKEN"));
    // Stopped hard: nobody is there to end the model, so it goes on.
    drop(server);
    assert!(is_running(&pid));
    assert_eq!(fs::read_dir(data.join("engines")).unwrap().count(), 1);
    let (server, port, key) = real_server(&data, home.path());
    until("its end", || !is_running(&pid));
    until("the note to go", || {
        fs::read_dir(data.join("engines")).unwrap().count() == 0
    });
    let page = Sender {
        port,
        key: &key,
        is_page: true,
    };
    let all = page.asks(&chats(json!("mac_models"))).ok();
    assert_eq!(all["models"][0]["state"], "not_running");
    assert_eq!(played.read("starts"), "x\n", "nothing starts by itself");
    drop(server);
}
