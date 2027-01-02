//! What is the same for all programs that run the owner's own models. The one here isn't
//! Splash: it runs already, at a port, and Nonlinear neither starts nor ends it. So these
//! tests also show that another kind of program fits behind the same interface.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;
#[path = "common/engine.rs"]
mod engine;

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use common::open::{Open, until};
use engine::{Played, as_splash, events};
use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{MacEngine, MacModel, ModelAt, NewMacModel};
use nonlinear_server::talk::Splash;
use nonlinear_server::talk::engine::{
    Begun, Doing, Door, Engine, EngineCan, EngineError, EngineLook, EngineModel, Opens, Reach,
    Script, StartLine, Started, where_line,
};
use nonlinear_server::talk::forms::Form;
use nonlinear_server::{Answers, Places};
use nonlinear_wire::{ChatSetting, EngineKind, MacPick, RunsWhere, SaidBy, SaidState, Tuning};
use serde_json::{Value, json};
use tempfile::TempDir;

const ANSWER: &str = "Here is an answer.";
const KNOWS: EngineCan = EngineCan {
    chat: Some(true),
    messages: Some(false),
    responses: Some(false),
    at_once: 1,
};

/// An engine that says of itself what a test wants.
#[derive(Debug, Clone)]
struct Says {
    /// Nothing: it isn't running.
    port: Option<u16>,
    can: EngineCan,
    runs: RunsWhere,
    settings: Vec<&'static str>,
    loaded: Vec<EngineModel>,
    lists: usize,
    is_loaded: Option<bool>,
    /// How long it is silent before it says where it is.
    silent: Duration,
}

#[derive(Debug, Clone)]
struct Another(Arc<Mutex<Says>>);

impl Another {
    fn now(&self) -> Says {
        self.0.lock().unwrap().clone()
    }

    fn change(&self, change: impl FnOnce(&mut Says)) {
        change(&mut self.0.lock().unwrap());
    }
}

impl Engine for Another {
    fn kind(&self) -> EngineKind {
        EngineKind::Address
    }
    fn look(&self, _: &MacEngine, _: &AtomicBool) -> EngineLook {
        EngineLook {
            is_there: self.now().port.is_some(),
            version: None,
        }
    }
    fn models(&self, _: &MacEngine) -> Result<Vec<EngineModel>, EngineError> {
        self.change(|says| says.lists += 1);
        Ok(self.now().loaded)
    }
    fn is_loaded(&self, _: &MacModel) -> Option<bool> {
        self.now().is_loaded
    }
    fn reach(&self, _: &MacModel) -> Result<(Reach, Option<u64>), EngineError> {
        std::thread::sleep(self.now().silent);
        let port = self.now().port.ok_or(EngineError::NotRunning)?;
        Ok((
            Reach {
                door: Door::at([127, 0, 0, 1].into(), port),
                key: None,
                only: Some(Arc::new(Begun::here())),
            },
            None,
        ))
    }
    fn runs(&self, _: &MacModel) -> RunsWhere {
        self.now().runs
    }
    fn can(&self, _: &MacModel) -> EngineCan {
        self.now().can
    }
    fn settings(&self, _: &MacModel) -> Vec<ChatSetting> {
        let all = self.now().settings.into_iter();
        all.map(|name| ChatSetting::Number {
            name: name.into(),
            label: name.into(),
            says: String::new(),
            from: 0.0,
            to: 9.0,
            usual: 1.0,
        })
        .collect()
    }
    fn field(&self, name: &str, value: &Value) -> Option<(String, Value)> {
        Some((format!("their_{name}"), value.clone()))
    }
    fn size(&self, _: &MacModel) -> Option<u64> {
        None
    }
    fn ours(&self) -> Option<&dyn Started> {
        None
    }
}

struct Bench {
    s: Open,
    played: Played,
    another: Another,
    home: TempDir,
}

/// With one model of that engine, which has the number 1.
fn bench() -> Bench {
    let home = TempDir::new().unwrap();
    let played = as_splash(home.path());
    let another = Another(Arc::new(Mutex::new(Says {
        port: Some(played.here()),
        can: KNOWS,
        runs: RunsWhere::ThisMac,
        settings: Vec::new(),
        loaded: Vec::new(),
        lists: 0,
        is_loaded: None,
        silent: Duration::ZERO,
    })));
    let (places, engine) = (Places::under(home.path()), another.clone());
    let s = Open::with(|settings| {
        settings.places = Some(places);
        settings.engines = vec![Arc::new(engine)];
        settings.memory = || Some(1 << 40);
    });
    // Task 5c adds such a program by its own call.
    s.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            let sql = "INSERT INTO mac_engines(kind, name, added_at) VALUES('address', 'Tern', 1)";
            tx.conn.execute(sql, [])?;
            let after = json!({ "engine": "Tern" });
            tx.event("mac_engine.change", None, Value::Null, after)
        })
        .unwrap();
    let b = Bench {
        s,
        played,
        another,
        home,
    };
    assert_eq!(b.add("their/model", 2), 1);
    b
}

impl Bench {
    fn add(&self, name: &str, engine: i64) -> i64 {
        let folder = self.home.path().join("models");
        fs::create_dir_all(&folder).unwrap();
        let new = NewMacModel {
            engine,
            name: name.replace('/', " "),
            model: match engine {
                1 => ModelAt::Folder(folder),
                _ => ModelAt::Named(name.into()),
            },
            helper: None,
            start: Tuning::default(),
            opens: Vec::new(),
        };
        self.s.store.mac_model_add(&owner_ctx(), &new).unwrap()
    }

    fn ask(&self, op: Value) -> Value {
        self.s.asks(&json!({ "chats": op })).ok()
    }

    fn model(&self, id: i64) -> Value {
        let all = self.ask(json!("mac_models"));
        let mut all = all["models"].as_array().unwrap().iter();
        all.find(|one| one["id"] == id).unwrap().clone()
    }

    /// The number that the picker has for a model, if it is there.
    fn choice(&self, model: i64) -> Option<Value> {
        let all = self.ask(json!("models"));
        let place = json!({ "mac": { "model": model } });
        let all = all.as_array().unwrap().clone().into_iter();
        let mut there = all.filter(|one| one["place"] == place);
        there.next().map(|one| one["id"].clone())
    }

    fn chat(&self) -> i64 {
        let choice = self.choice(1).unwrap();
        let new = self.ask(json!({ "new": { "model": choice } }));
        new.as_i64().unwrap()
    }

    fn say(&self, chat: i64, words: &str) {
        self.ask(json!({ "say": { "chat": chat, "words": words, "files": [] } }));
    }

    fn last(&self, chat: i64) -> (String, SaidState) {
        let said = self.s.store.chat(chat, None).unwrap().said;
        let last = said.last().unwrap();
        (last.words.clone(), last.state.clone())
    }

    /// Says something and waits for the end of the answer, however it went.
    fn hears(&self, chat: i64, words: &str) -> (String, SaidState) {
        // By their numbers, because a long chat comes in several pages.
        let newest = || {
            let said = self.s.store.chat(chat, None).unwrap().said;
            said.last().map(|one| (one.id, one.by, one.state.clone()))
        };
        let before = newest().map_or(0, |(id, ..)| id);
        self.say(chat, words);
        until("the end of the answer", || {
            newest().is_some_and(|(id, by, state)| {
                let is_over = !matches!(state, SaidState::Coming | SaidState::Waits);
                id > before && by == SaidBy::Model && is_over
            })
        });
        self.last(chat)
    }

    /// Sets what comes in place of the usual answer.
    fn answers(&self, status: u16, body: &str) {
        self.played.set("answer", &format!("{status}\n{body}"));
    }
}

fn whole() -> (String, SaidState) {
    (ANSWER.into(), SaidState::Whole)
}

fn failed(words: (String, SaidState)) -> String {
    match words.1 {
        SaidState::Failed(why) => why,
        other => panic!("{other:?}"),
    }
}

#[test]
fn an_engine_that_runs_already_answers_and_nothing_is_started() {
    let b = bench();
    let view = b.model(1);
    assert_eq!(view["line"], "Runs on this Mac, in Tern.");
    assert_eq!(
        (&view["from"], &view["size"]),
        (&json!("their/model"), &Value::Null)
    );
    assert_eq!(view["can_start"], json!([]));
    let chat = b.chat();
    assert_eq!(b.hears(chat, "Hello?"), whole());
    // It has several models, so it is told which one.
    assert_eq!(b.played.asked()[0]["body"]["model"], "their/model");
    assert!(!b.played.has("starts"));
    let tokens = &b.ask(json!("mac_models"))["tokens"][0];
    assert_eq!(
        (&tokens["engine"], &tokens["input"]),
        (&json!(2), &json!(7))
    );
    // A stateless session begins with the corrected handoff, with no
    // second request for confirmation and no replay of earlier turns.
    let current = || b.s.store.chat(chat, None).unwrap();
    let line = json!({"source":current().said[0].id,"text":"Hello?"});
    let answer = json!({"aim":line,"requests":[line],"decisions":line,"done":line,
        "open":line,"failed":line,"next":line});
    b.answers(200, &events(Form::Chat, &[&answer.to_string()]).concat());
    b.ask(json!({"refresh":{"chat":chat,"last":current().said[1].id,"action":"now"}}));
    until("the handoff", || {
        current().refresh.is_none_or(|r| r.handoff.is_some())
    });
    let note = current().refresh.unwrap().note;
    b.ask(json!({"refresh":{"chat":chat,"last":note,"action":{"accept":"Keep both."}}}));
    until("the boundary", || current().boundary == Some(note));
    b.answers(200, &events(Form::Chat, &[ANSWER]).concat());
    assert_eq!(b.hears(chat, "Go ahead."), whole());
    let earlier = || {
        current()
            .said
            .last()
            .unwrap()
            .turn_use
            .as_ref()
            .unwrap()
            .earlier
    };
    let first = earlier();
    assert!(first > 0);
    assert_eq!(b.hears(chat, "Then?"), whole());
    let sent = b.played.asked();
    assert_eq!(sent.len(), 4);
    let a = &sent[2]["body"]["messages"];
    let b2 = &sent[3]["body"]["messages"];
    assert_eq!(a.as_array().unwrap().len(), 1);
    let combined = a[0]["content"].as_str().unwrap();
    assert!(combined.contains("Keep both.") && combined.ends_with("\n\nGo ahead."));
    assert_eq!(b2.as_array().unwrap().len(), 3);
    assert_eq!(b2[0], a[0]);
    assert_eq!(b2[1]["content"], ANSWER);
    assert_eq!(b2[2]["content"], "Then?");
    assert!(earlier() > first);
    // Two searches in one answer. Only this answer should receive their quoted results.
    let lookup = |term| {
        events(
            Form::Chat,
            &[&json!({"look_up_earlier_messages":term}).to_string()],
        )
        .concat()
    };
    b.played.set(
        "sequence",
        &json!({"5":lookup("Hello"),"6":lookup("answer")}).to_string(),
    );
    b.say(chat, "Find both.");
    until("the answer after two searches", || {
        b.played.asked().len() >= 7 && b.last(chat) == whole()
    });
    let quotes = b.played.asked()[6]["body"]["messages"]
        .as_array()
        .unwrap()
        .last()
        .unwrap()["content"]
        .as_str()
        .unwrap()
        .to_owned();
    assert!(
        quotes.contains("Hello?") && quotes.contains(ANSWER),
        "{quotes}"
    );
    assert_eq!(quotes.matches("Quoted history only").count(), 2);
    assert!(
        current()
            .said
            .iter()
            .all(|s| !s.words.contains("Quoted history only"))
    );
    assert_eq!(b.hears(chat, "Next."), whole());
    let sent = b.played.asked();
    assert_eq!(sent.len(), 8);
    assert!(!sent[7]["body"].to_string().contains("Quoted history only"));
    // It can't be started from here, and it says so.
    let start = json!({ "chats": { "mac_start": { "model": 1 } } });
    let refused = b.s.asks(&start).refused(400);
    assert!(refused.contains("Open it yourself"), "{refused}");
    // It is closed: what was written stays, and nobody else is asked.
    b.another.change(|says| says.port = None);
    let why = failed(b.hears(chat, "Still there?"));
    assert_eq!(why, "Tern isn't running. Open it, then ask again.");
    // Something else can have gone in the meantime, too.
    let free = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let port = free.local_addr().unwrap().port();
    drop(free);
    b.another.change(|says| says.port = Some(port));
    let why = failed(b.hears(chat, "And now?"));
    assert_eq!(why, "Tern doesn't answer. Open it, then ask again.");
    assert_eq!(b.played.asked().len(), sent.len());
}

#[test]
fn words_the_end_and_the_tokens_come_out_the_same_in_each_form() {
    let b = bench();
    for (nth, form) in Form::ALL.into_iter().enumerate() {
        b.played.set("forms", form.path());
        b.another.change(|says| {
            says.can.chat = Some(form == Form::Chat);
            says.can.messages = Some(form == Form::Messages);
            says.can.responses = Some(form == Form::Responses);
        });
        let chat = b.chat();
        assert_eq!(b.hears(chat, "Hello?"), whole(), "{form:?}");
        let asked = b.played.asked();
        assert_eq!(
            (asked.len(), &asked[nth]["path"]),
            (nth + 1, &json!(form.path()))
        );
        let page = b.s.store.chat(chat, None).unwrap();
        assert_eq!(page.fill.unwrap().used, Some(9));
        assert_eq!(
            page.said[1]
                .turn_use
                .as_ref()
                .unwrap()
                .tokens
                .unwrap()
                .total,
            9
        );
        let tokens = b.ask(json!("mac_models"))["tokens"][0].clone();
        assert_eq!(tokens["input"], 7 * (nth + 1));
        assert_eq!(tokens["output"], 2 * (nth + 1));
    }
}

#[test]
fn what_it_can_join_goes_by_its_forms() {
    let b = bench();
    let is = |chat: bool, messages: bool, responses: bool| EngineCan {
        chat: Some(chat),
        messages: Some(messages),
        responses: Some(responses),
        at_once: 1,
    };
    for (can, crew_in) in [
        // an_engine_with_only_chat_completions
        (is(true, false, false), json!([])),
        // an_engine_with_only_messages
        (is(false, true, false), json!(["claude"])),
        // an_engine_with_only_responses
        (is(false, false, true), json!(["codex"])),
        (is(false, true, true), json!(["codex", "claude"])),
    ] {
        b.another.change(|says| says.can = can);
        let view = b.model(1);
        assert_eq!(
            (&view["can_chat"], &view["crew_in"]),
            (&json!(true), &crew_in)
        );
    }
    // an_engine_with_none: it isn't offered anywhere.
    b.another.change(|says| says.can = is(false, false, false));
    b.ask(json!({ "mac_change": { "model": 1, "change": { "name": "model-b" } } }));
    assert_eq!(b.model(1)["can_chat"], false);
    assert_eq!(b.choice(1), None);
}

#[test]
fn a_form_that_isnt_known_is_tried_and_the_first_clear_answer_settles_it() {
    let b = bench();
    b.another.change(|says| {
        says.can = EngineCan {
            chat: None,
            messages: None,
            responses: None,
            at_once: 1,
        };
    });
    assert_eq!(b.model(1)["can_chat"], Value::Null);
    b.played.set("forms", Form::Responses.path());
    let chat = b.chat();
    assert_eq!(b.hears(chat, "Hello?"), whole());
    // Only one form had the page for it, and the model heard it once.
    assert_eq!(b.played.asked().len(), 1);
    let view = b.model(1);
    assert_eq!(
        (&view["can_chat"], &view["crew_in"]),
        (&json!(true), &json!(["codex"]))
    );
    // An update took that form away and brought another one.
    b.played.set("forms", Form::Chat.path());
    assert_eq!(b.hears(chat, "And now?"), whole());
    let asked = b.played.asked();
    assert_eq!(
        (asked.len(), &asked[1]["path"]),
        (2, &json!(Form::Chat.path()))
    );
    // And then all of them.
    b.played.set("forms", "");
    let why = failed(b.hears(chat, "And now?"));
    assert!(
        why.starts_with("This program supports none of Nonlinear’s chat formats."),
        "{why}"
    );
    assert_eq!(b.played.asked().len(), 2);
    assert_eq!(b.model(1)["can_chat"], false);
}

#[test]
fn an_answer_that_breaks_off_is_never_whole() {
    let b = bench();
    let chat = b.chat();
    let all = events(Form::Chat, &["Some ", "words"]);
    let upto = |count: usize| all[..count].concat();
    let error = r#"data: {"error":{"message":"the engine stopped"}}"#;
    for (body, words, state) in [
        // It ended after some words, without saying that it was done.
        (upto(4), "Some words", SaidState::Stopped),
        // Only the mark that nothing more comes.
        (
            upto(4) + "data: [DONE]\n\n",
            "Some words",
            SaidState::Stopped,
        ),
        // Half a line.
        (
            upto(3) + "data: {\"choices\":[{\"del",
            "Some ",
            SaidState::Stopped,
        ),
        // Something that isn't readable, and more after it.
        (
            upto(3) + "data: {\"x\n\n" + &all[3..].concat(),
            "Some ",
            SaidState::Stopped,
        ),
        // An error in the middle, with that mark behind it.
        (
            format!("{}{error}\n\ndata: [DONE]\n\n", upto(3)),
            "Some ",
            SaidState::Failed("the engine stopped.".into()),
        ),
        (String::new(), "", SaidState::Stopped),
    ] {
        b.answers(200, &body);
        assert_eq!(b.hears(chat, "Hello?"), (words.into(), state), "{body}");
    }
    // What is new in a stream does no harm.
    let more = "event: new\ndata: {\"new\":{\"x\":1}}\n\n: a comment\n\n";
    b.answers(200, &(upto(3) + more + &all[3..].concat()));
    let whole = ("Some words".to_owned(), SaidState::Whole);
    assert_eq!(b.hears(chat, "Hello?"), whole);
}

#[test]
fn at_its_longest_an_answer_stops_and_goes_on_from_there() {
    let b = bench();
    let chat = b.chat();
    let all = events(Form::Chat, &["Some ", "words"]);
    let longest = r#"data: {"choices":[{"delta":{},"finish_reason":"length"}]}"#;
    b.answers(200, &format!("{}{longest}\n\n", all[..4].concat()));
    b.say(chat, "Hello?");
    until("the end of the answer", || {
        !matches!(b.last(chat).1, SaidState::Waits | SaidState::Coming)
    });
    let said = b.s.store.chat(chat, None).unwrap().said;
    assert_eq!(said[1].state, SaidState::Stopped);
    assert_eq!(said[1].words, "Some words");
    assert_eq!(said[2].by, SaidBy::Note);
    assert!(said[2].words.contains("reached its length limit"));
    b.played.unset("answer");
    b.ask(json!({ "go_on": { "chat": chat } }));
    until("the rest of the answer", || b.last(chat) == whole());
    assert_eq!(
        b.played.asked()[1]["body"]["messages"],
        json!([
            {"role":"user","content":"Hello?"},
            {"role":"assistant","content":"Some words"},
            {"role":"user","content":"Go on."}
        ])
    );
}

#[test]
fn no_tool_is_sent_and_an_answer_that_calls_one_ends_there() {
    let b = bench();
    let chat = b.chat();
    let call =
        json!({ "choices": [{ "delta": { "tool_calls": [{ "function": { "name": "x" } }] } }] });
    let all = events(Form::Chat, &["Some ", "words"]);
    b.answers(
        200,
        &format!("{}data: {call}\n\n{}", all[..3].concat(), all[3..].concat()),
    );
    let (words, state) = b.hears(chat, "Hello?");
    assert_eq!(words, "Some ");
    assert!(matches!(state, SaidState::Failed(why) if why.contains("tried to use a tool")));
    let body = b.played.asked()[0]["body"].to_string();
    assert!(!body.contains("tool"), "{body}");
}

#[test]
fn a_setting_that_it_doesnt_have_isnt_there_and_isnt_sent() {
    let b = bench();
    b.another
        .change(|says| says.settings = vec!["warmth", "speed"]);
    b.ask(json!({ "mac_change": { "model": 1, "change": { "name": "model-b" } } }));
    let chat = b.chat();
    let tune = |tuning: Value| {
        let tune = json!({ "chat": chat, "tuning": tuning, "instructions": "" });
        b.s.asks(&json!({ "chats": { "tune": tune } }))
    };
    tune(json!({ "warmth": 2, "other": 1 })).refused(400);
    tune(json!({ "warmth": 2, "speed": 3 })).ok();
    assert_eq!(b.hears(chat, "Hello?"), whole());
    // An update has only one of them. The chat still has both.
    b.another.change(|says| says.settings = vec!["speed"]);
    assert_eq!(b.hears(chat, "And now?"), whole());
    let asked = b.played.asked();
    assert_eq!(
        (
            &asked[0]["body"]["their_warmth"],
            &asked[0]["body"]["their_speed"]
        ),
        (&json!(2), &json!(3))
    );
    assert_eq!(asked[1]["body"].get("their_warmth"), None);
    assert_eq!(asked[1]["body"]["their_speed"], 3);
}

#[test]
fn a_chat_that_is_too_long_says_so_with_both_numbers_and_nothing_is_cut() {
    let b = bench();
    let chat = b.chat();
    for nth in 0..60 {
        assert_eq!(b.hears(chat, &format!("Question {nth}")), whole());
    }
    let sentence = "prompt exceeds the context window: 9000 tokens > 8000 maximum input tokens";
    let error = json!({ "error": { "message": sentence, "code": "context_length_exceeded" } });
    b.answers(400, &error.to_string());
    let why = failed(b.hears(chat, "One more"));
    assert!(
        why.starts_with("This chat is too long for this model"),
        "{why}"
    );
    assert!(why.contains("9000") && why.contains("8000"), "{why}");
    let asked = b.played.asked();
    let messages = asked.last().unwrap()["body"]["messages"]
        .as_array()
        .unwrap();
    assert_eq!(messages.len(), 121);
    assert_eq!(messages[0]["content"], "Question 0");
}

#[test]
fn a_text_and_a_picture_go_along_and_anything_else_is_said() {
    let b = bench();
    let chat = b.chat();
    let send = |name: &str, bytes: &[u8]| {
        let (sha, _) = b.s.store.save_blob(&owner_ctx(), bytes).unwrap();
        let files = json!([{ "name": name, "sha": sha }]);
        let before = b.played.asked().len();
        b.ask(json!({ "say": { "chat": chat, "words": "Look.", "files": files } }));
        until("the end", || {
            let (_, state) = b.last(chat);
            !matches!(state, SaidState::Coming | SaidState::Waits)
        });
        b.played.asked().get(before).cloned()
    };
    let content = |asked: Option<Value>| {
        let asked = asked.unwrap();
        let messages = asked["body"]["messages"].as_array().unwrap().clone();
        messages.last().unwrap()["content"].clone()
    };
    let text = content(send("a.txt", b"one\ntwo"));
    assert_eq!(text, "Look.\n\nThe file \"a.txt\":\none\ntwo");
    // By what it is, whatever it is called.
    let picture = content(send("a.txt", b"\x89PNG and more"));
    assert_eq!(
        picture[0]["image_url"]["url"],
        "data:image/png;base64,iVBORyBhbmQgbW9yZQ=="
    );
    assert_eq!(picture[1]["text"], "Look.");
    assert_eq!(send("a.zip", b"PK\0\x03"), None);
    let why = failed(b.last(chat));
    assert!(
        why.starts_with("\"a.zip\" is neither a text nor a picture"),
        "{why}"
    );
    assert_eq!(b.hears(chat, "Without it."), whole());
    let asked = b.played.asked();
    let messages = asked.last().unwrap()["body"]["messages"]
        .as_array()
        .unwrap();
    assert_eq!(
        messages.last().unwrap()["content"],
        format!(
            "Look.\n\n{}\n\nWithout it.",
            nonlinear_wire::quoted_from("A file was here that this model can't read: a.zip", true)
        )
    );
}

#[test]
fn old_files_that_are_gone_or_unreadable_do_not_hold_up_the_next_message() {
    let b = bench();
    let chat = b.chat();
    let save = |bytes: &[u8]| b.s.store.save_blob(&owner_ctx(), bytes).unwrap().0;
    let gone = save(b"old words");
    let broken = save(b"readable");
    let files = json!([
        { "name": "a.txt", "sha": gone },
        { "name": "b.txt", "sha": save(b"keep this") },
        { "name": "c.txt", "sha": broken }
    ]);
    b.ask(json!({ "say": { "chat": chat, "words": "Look.", "files": files } }));
    until("the first answer", || b.last(chat) == whole());
    fs::rename(
        b.s.store.blob_path(&gone).unwrap(),
        b.home.path().join("gone"),
    )
    .unwrap();
    fs::write(b.s.store.blob_path(&broken).unwrap(), b"broken\0!").unwrap();
    assert_eq!(b.hears(chat, "Next."), whole());
    let asked = b.played.asked();
    assert_eq!(
        asked[1]["body"]["messages"][0]["content"],
        format!(
            "Look.\n\n{}\n\nThe file \"b.txt\":\nkeep this\n\n{}",
            nonlinear_wire::quoted_from("A file was here that this model can't read: a.txt", true),
            nonlinear_wire::quoted_from("A file was here that this model can't read: c.txt", true)
        )
    );
}

#[test]
fn an_old_file_that_no_longer_fits_is_named_in_its_place() {
    let b = bench();
    let chat = b.chat();
    let (sha, _) =
        b.s.store
            .save_blob(&owner_ctx(), &[b'x'; 2048][..])
            .unwrap();
    let files = json!([{ "name": "long.txt", "sha": sha }]);
    let send = || b.ask(json!({ "say": { "chat": chat, "words": "Look.", "files": files } }));
    send();
    until("the first answer", || b.last(chat) == whole());
    b.played.set("small", "");
    assert_eq!(b.hears(chat, "Next."), whole());
    let asked = b.played.asked();
    assert_eq!(asked.len(), 3);
    let messages = &asked[2]["body"]["messages"];
    assert_eq!(
        messages[0]["content"],
        format!(
            "Look.\n\n{}",
            nonlinear_wire::quoted_from(
                "A file was here that this model can't read: long.txt",
                true
            )
        )
    );
    assert_eq!(messages[1]["content"], ANSWER);
    assert_eq!(messages[2]["content"], "Next.");
    // The new message still has to fit with its own file.
    send();
    until("the refusal", || {
        matches!(b.last(chat).1, SaidState::Failed(_))
    });
    assert!(failed(b.last(chat)).starts_with("This chat is too long"));
}

#[test]
fn only_the_mac_gives_its_memory_in_bytes() {
    let memory = (nonlinear_server::Settings::default().memory)();
    if cfg!(target_os = "macos") {
        assert!(matches!(memory, Some(1..)));
    } else {
        assert_eq!(memory, None);
    }
}

#[test]
fn where_it_runs_changes_what_is_said_and_never_what_it_may_do() {
    let b = bench();
    let all = [
        (RunsWhere::ThisMac, "Runs on this Mac, in Tern."),
        (
            RunsWhere::MaybeElsewhere,
            "May run on another computer of yours.",
        ),
        (
            RunsWhere::Computer {
                id: 1,
                name: "a-box".into(),
            },
            "Runs on a-box. What you write goes there.",
        ),
        (
            RunsWhere::OllamasCloud,
            "Runs at Ollama. What you write goes there, and it counts toward your account there.",
        ),
    ];
    b.another.change(|says| {
        says.can.messages = Some(true);
        says.loaded = vec![EngineModel {
            name: "big".into(),
            is_loaded: true,
            ..EngineModel::default()
        }];
    });
    for (runs, line) in all {
        b.another.change(|says| says.runs = runs.clone());
        let view = b.model(1);
        assert_eq!((&view["line"], &view["runs"]), (&json!(line), &json!(runs)));
        assert_eq!(
            (&view["can_chat"], &view["crew_in"]),
            (&json!(true), &json!(["claude"]))
        );
        // Another computer's memory is its own business.
        let is_here = matches!(runs, RunsWhere::ThisMac | RunsWhere::MaybeElsewhere);
        let held =
            json!(["unknown_size", { "held": { "engine": "Tern", "name": "big", "size": null } }]);
        let expected = if is_here { held } else { json!([]) };
        let before = json!({ "mac_before": { "model": 1 } });
        assert_eq!(b.ask(before), expected);
        let chat = b.chat();
        assert_eq!(b.hears(chat, "Hello?"), whole(), "{runs:?}");
    }
    // One that Nonlinear starts.
    let said = |is_opened| where_line("Splash", &RunsWhere::ThisMac, true, is_opened);
    assert_eq!(said(false), "Stays on this Mac.");
    assert_eq!(said(true), "It no longer stays on this Mac alone.");
}

#[test]
fn what_another_program_holds_is_named_before_one_starts_here() {
    let b = bench();
    let ours = b.add("model-b", 1);
    b.another.change(|says| {
        says.loaded = vec![
            EngineModel {
                name: "big".into(),
                size: Some(5),
                memory: Some(7),
                is_loaded: true,
                ..EngineModel::default()
            },
            EngineModel {
                name: "on the disk only".into(),
                ..EngineModel::default()
            },
        ];
    });
    let held = json!([{ "held": { "engine": "Tern", "name": "big", "size": 7 } }]);
    assert_eq!(b.ask(json!({ "mac_before": { "model": ours } })), held);
    b.another.change(|says| says.loaded.clear());
    assert_eq!(b.ask(json!({ "mac_before": { "model": ours } })), json!([]));
}

#[test]
fn the_numbers_are_the_owners_and_no_agent_changes_one() {
    let b = bench();
    b.another.change(|says| says.can.at_once = 9);
    let set = |key: &str, value: Value| json!({ "set_pref": { "key": key, "value": value } });
    for key in ["own.models_at_once", "chats.at_once", "chats.keep_minutes"] {
        let op = json!({ "window": set(key, json!(3)) });
        for who in [b.s.crew_key(), b.s.owner_key(), b.s.reader_key()] {
            b.s.call(&who, &op).refused(403);
        }
    }
    // One chat at a time: the quiet one makes room.
    b.s.asks(&set("chats.at_once", json!(1))).ok();
    let (one, two) = (b.chat(), b.chat());
    assert_eq!(b.hears(one, "Hello?"), whole());
    assert_eq!(b.hears(two, "Hello?"), whole());
    assert_eq!(b.ask(json!("who_works")), json!([two]));
    b.s.asks(&set("chats.at_once", json!(1_000_000_000))).ok();
    assert_eq!(b.hears(one, "Hello?"), whole());
    assert_eq!(b.ask(json!("who_works")), json!([one, two]));
    // Until Nonlinear is quit.
    b.s.asks(&set("chats.keep_minutes", json!("until_quit")))
        .ok();
    let waits = |minutes: i64| {
        b.s.clock.advance(minutes * 60_000);
        // The clock of the chats goes round while somebody talks.
        assert_eq!(b.hears(two, "Hello?"), whole());
    };
    waits(100_000);
    assert_eq!(b.ask(json!("who_works")), json!([one, two]));
    b.s.asks(&set("chats.keep_minutes", json!(30))).ok();
    b.s.clock.advance(29 * 60_000);
    assert_eq!(b.hears(two, "Hello?"), whole());
    b.s.clock.advance(2 * 60_000);
    until("the quiet one to go", || {
        b.ask(json!("who_works")) == json!([two])
    });
}

/// A program that answers once with `first`, then sends `then` for ever, and never closes.
fn never_closes(first: String, then: &'static [u8]) -> u16 {
    let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let (mut stream, first) = (stream.unwrap(), first.clone());
            std::thread::spawn(move || {
                let _ = stream.read(&mut [0; 64 * 1024]);
                let head = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\n\r\n";
                let _ = stream.write_all(format!("{head}{first}").as_bytes());
                while !then.is_empty() && stream.write_all(&then.repeat(4096)).is_ok() {}
                // Until the other side has gone.
                while matches!(stream.read(&mut [0; 1024]), Ok(1..)) {}
            });
        }
    });
    port
}

#[test]
fn an_answer_that_is_over_ends_also_if_nobody_closes_it() {
    let all = events(Form::Chat, &["Some ", "words"]);
    let some = |count: usize| all[..count].concat();
    let error = r#"data: {"error":{"message":"the engine stopped"}}"#;
    let words = |words: &str, state: SaidState| (words.to_owned(), state);
    for (first, then, expected) in [
        (
            format!("{}{error}\n\n", some(3)),
            &b""[..],
            words("Some ", SaidState::Failed("the engine stopped.".into())),
        ),
        // Whole, with the mark that nothing more comes, and without it.
        (all.concat(), b"", words("Some words", SaidState::Whole)),
        (some(5), b"", words("Some words", SaidState::Whole)),
        (
            some(4) + "data: [DONE]\n\n",
            b"",
            words("Some words", SaidState::Stopped),
        ),
        // Rubbish without a line break and without an end.
        (some(3), b"xxxxxxxx", words("Some ", SaidState::Stopped)),
        // The same with line breaks: none of it is a piece of an answer.
        (some(3), b"xxxxxxx\n", words("Some ", SaidState::Stopped)),
        (some(3), b"\n", words("Some ", SaidState::Stopped)),
        // It says that it is done and goes on with something.
        (
            some(5),
            b": more\n\n",
            words("Some words", SaidState::Whole),
        ),
    ] {
        let b = bench();
        let port = never_closes(first.clone(), then);
        b.another.change(|says| says.port = Some(port));
        let chat = b.chat();
        assert_eq!(b.hears(chat, "Hello?"), expected, "{first}");
        // The next one has its turn.
        let next = b.chat();
        assert_eq!(b.hears(next, "Me too"), expected, "{first}");
    }
}

#[test]
fn a_program_that_got_its_forms_back_is_used_again() {
    let b = bench();
    b.another.change(|says| {
        says.can = EngineCan {
            chat: None,
            messages: None,
            responses: None,
            at_once: 1,
        };
    });
    b.played.set("forms", "");
    let chat = b.chat();
    assert!(failed(b.hears(chat, "Hello?")).contains("none of Nonlinear’s chat formats"));
    assert_eq!(b.model(1)["can_chat"], false);
    // It was updated. Whatever makes Nonlinear look again asks it again.
    b.played.unset("forms");
    b.ask(json!({ "mac_change": { "model": 1, "change": { "name": "model-b" } } }));
    assert_eq!(b.model(1)["can_chat"], Value::Null);
    assert!(b.choice(1).is_some());
    assert_eq!(b.hears(chat, "And now?"), whole());
}

#[test]
fn a_model_that_it_doesnt_have_is_no_missing_form() {
    let b = bench();
    b.another.change(|says| says.can.messages = Some(true));
    let error = json!({ "error": { "message": "no such model", "code": "model_not_found" } });
    b.answers(404, &error.to_string());
    let chat = b.chat();
    let why = failed(b.hears(chat, "Hello?"));
    assert_eq!(why, "Tern says: no such model.");
    assert_eq!(b.played.asked().len(), 1);
    assert_eq!(b.model(1)["can_chat"], true);
}

#[test]
fn a_silent_engine_holds_up_no_stop() {
    let b = bench();
    b.another
        .change(|says| says.silent = Duration::from_secs(90));
    let chat = b.chat();
    b.say(chat, "Hello?");
    let state =
        || b.ask(json!({ "open": { "chat": chat, "before": null } }))["chat"]["state"].clone();
    until("it to be asked", || b.last(chat).1 == SaidState::Coming);
    let since = Instant::now();
    b.ask(json!({ "stop": { "chat": chat } }));
    until("quiet", || state() == "quiet");
    assert!(since.elapsed() < Duration::from_secs(10));
    assert_eq!(b.last(chat).1, SaidState::Stopped);
    // It is still silent for the first message, and that doesn't hold up the next one.
    b.another.change(|says| says.silent = Duration::ZERO);
    assert_eq!(b.hears(chat, "And now?"), whole());
    assert!(since.elapsed() < Duration::from_secs(60));
}

fn pin(b: &Bench) {
    b.s.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            tx.conn
                .execute("UPDATE mac_engines SET listens='first' WHERE id=2", [])?;
            tx.event("mac_engine.change", None, Value::Null, json!({}))
        })
        .unwrap();
}

#[test]
fn a_program_that_does_not_report_loading_needs_no_second_start() {
    let b = bench();
    pin(&b);
    b.another.change(|says| {
        says.is_loaded = Some(false);
        says.loaded = vec![EngineModel {
            name: "their/model".into(),
            ..EngineModel::default()
        }];
    });
    let chat = b.chat();
    b.ask(json!({"mac_start":{"model":1}}));
    assert_eq!(b.hears(chat, "First"), whole());
    b.say(chat, "Second");
    until("the next answer", || {
        let state = b.ask(json!({"open":{"chat":chat,"before":null}}));
        assert_ne!(state["chat"]["state"]["waits"]["start"]["model"], 1);
        b.played.asked().len() == 2 && b.last(chat) == whole()
    });
}

#[test]
fn chat_updates_share_a_recent_list_but_a_start_checks_again() {
    let b = bench();
    b.another.change(|says| {
        says.loaded = vec![EngineModel {
            name: "their/model".into(),
            size: Some(100),
            ..EngineModel::default()
        }]
    });
    pin(&b);
    assert_eq!(b.model(1)["size"], 100);
    b.ask(json!("mac_engines"));
    assert_eq!(b.model(1)["size"], 100);
    assert_eq!(b.another.now().lists, 1);
    b.ask(json!({"mac_before":{"model":1}}));
    assert_eq!(b.another.now().lists, 2);
    b.ask(json!("mac_refresh"));
    b.model(1);
    assert_eq!(b.another.now().lists, 3);
}

#[test]
fn a_message_that_would_load_a_model_there_is_held_up_like_a_start() {
    let b = bench();
    b.another.change(|says| {
        says.is_loaded = Some(false);
        says.loaded = vec![EngineModel {
            name: "big".into(),
            is_loaded: true,
            ..EngineModel::default()
        }];
    });
    let state = |chat: i64| {
        b.ask(json!({ "open": { "chat": chat, "before": null } }))["chat"]["state"].clone()
    };
    let asks = json!({ "waits": { "start": { "model": 1 } } });
    let chat = b.chat();
    b.say(chat, "Hello?");
    until("the question", || state(chat) == asks);
    assert!(b.played.asked().is_empty());
    // The owner says yes, and what waits goes.
    b.ask(json!({ "mac_start": { "model": 1 } }));
    b.ask(json!({ "go_on": { "chat": chat } }));
    until("the answer", || b.last(chat) == whole());
    // That was for once. One that is there asks nothing, and neither does one elsewhere.
    let next = b.chat();
    b.say(next, "Hello?");
    until("the question", || state(next) == asks);
    b.another.change(|says| says.is_loaded = Some(true));
    assert_eq!(b.ask(json!({ "mac_before": { "model": 1 } })), json!([]));
    let third = b.chat();
    assert_eq!(b.hears(third, "Hello?"), whole());
    b.another.change(|says| {
        says.is_loaded = Some(false);
        says.runs = RunsWhere::MaybeElsewhere;
    });
    let fourth = b.chat();
    assert_eq!(b.hears(fourth, "Hello?"), whole());
}

#[test]
fn how_long_an_answer_may_be_is_the_owners_also_where_the_engine_says_nothing() {
    let b = bench();
    b.played.set("forms", Form::Messages.path());
    b.another.change(|says| {
        says.can.chat = Some(false);
        says.can.messages = Some(true);
    });
    let chat = b.chat();
    let models = b.ask(json!("models"));
    let can = models[0]["can"].to_string();
    assert!(
        can.contains("Reply limit") && can.contains("32000"),
        "{can}"
    );
    assert_eq!(b.hears(chat, "Hello?"), whole());
    let tune = json!({ "chat": chat, "tuning": { "max_tokens": 200_000 }, "instructions": "" });
    b.ask(json!({ "tune": tune }));
    assert_eq!(b.hears(chat, "And now?"), whole());
    let asked = b.played.asked();
    let most = |nth: usize| asked[nth]["body"]["max_tokens"].clone();
    assert_eq!((most(0), most(1)), (json!(32_000), json!(200_000)));
}

#[test]
fn what_is_picked_belongs_to_the_program_that_it_was_picked_for() {
    let b = bench();
    // This one runs already, so there is nothing to choose for it, and no window opens.
    let all = b.ask(json!("mac_engines"));
    let row = |id: i64| {
        let mut all = all.as_array().unwrap().iter();
        all.find(|one| one["id"] == id).unwrap().clone()
    };
    assert_eq!(
        (&row(2)["picks"], &row(2)["is_ours"]),
        (&json!([]), &json!(false))
    );
    let before = b.s.desk.asked().len();
    for engine in [2, 99] {
        let pick = json!({ "mac_pick": { "engine": engine, "what": "folder" } });
        b.s.asks(&json!({ "chats": pick })).refused(400);
    }
    assert_eq!(b.s.desk.asked().len(), before);
}

/// Another program that Nonlinear starts itself, with a line of its own.
#[derive(Debug)]
struct Second(PathBuf);

impl Engine for Second {
    fn kind(&self) -> EngineKind {
        EngineKind::LlamaCpp
    }
    fn look(&self, _: &MacEngine, _: &AtomicBool) -> EngineLook {
        EngineLook::default()
    }
    fn models(&self, _: &MacEngine) -> Result<Vec<EngineModel>, EngineError> {
        Ok(Vec::new())
    }
    fn reach(&self, _: &MacModel) -> Result<(Reach, Option<u64>), EngineError> {
        Err(EngineError::NotRunning)
    }
    fn runs(&self, _: &MacModel) -> RunsWhere {
        RunsWhere::ThisMac
    }
    fn can(&self, _: &MacModel) -> EngineCan {
        KNOWS
    }
    fn settings(&self, _: &MacModel) -> Vec<ChatSetting> {
        Vec::new()
    }
    fn field(&self, _: &str, _: &Value) -> Option<(String, Value)> {
        None
    }
    fn size(&self, _: &MacModel) -> Option<u64> {
        Some(1)
    }
    fn ours(&self) -> Option<&dyn Started> {
        Some(self)
    }
}

impl Started for Second {
    fn program(&self, _: &MacEngine) -> Option<PathBuf> {
        Some(self.0.clone())
    }
    fn picks(&self) -> &'static [MacPick] {
        &[MacPick::File, MacPick::Engine]
    }
    fn can_start(&self) -> Vec<ChatSetting> {
        Vec::new()
    }
    fn opens(&self, _: &Tuning) -> Result<Vec<Opens>, String> {
        Ok(Vec::new())
    }
    fn line(&self, model: &MacModel, socket: &Path, number: u16) -> Result<StartLine, String> {
        let ModelAt::File(file) = &model.model else {
            return Err("It takes a file.".into());
        };
        let host = format!("unix:{}", socket.display());
        let args = [
            "--second",
            file.to_str().unwrap(),
            "--host",
            &host,
            "--port",
        ];
        let number = number.to_string();
        Ok(StartLine {
            program: self.0.clone(),
            args: args.into_iter().chain([&*number]).map(Into::into).collect(),
            key_name: "SPLASH_API_KEY",
            door: Door::Socket(socket.into()),
            ends_in: Duration::from_secs(1),
        })
    }
    fn ready(&self) -> &'static str {
        "/ready"
    }
    fn status(&self) -> &'static str {
        "/status"
    }
    fn doing(&self, _: &Value) -> Doing {
        Doing::default()
    }
    fn why(&self, _: &[String]) -> String {
        "It ended.".into()
    }
    fn read_script(&self, _: &str) -> Result<Script, String> {
        Err("It reads none.".into())
    }
}

#[test]
fn a_second_program_that_is_started_gets_what_was_picked_for_it() {
    let home = TempDir::new().unwrap();
    let played = as_splash(home.path());
    let file = home.path().join("model.gguf");
    fs::write(&file, "x").unwrap();
    let program = home.path().join(".local/bin/llama-server");
    std::os::unix::fs::symlink("splash", &program).unwrap();
    let (places, second) = (Places::under(home.path()), Second(program.clone()));
    let s = Open::with(|settings| {
        // Splash is there beside it.
        settings.places = Some(places.clone());
        settings.engines = vec![Arc::new(Splash::new(places)), Arc::new(second)];
        settings.memory = || Some(1 << 40);
    });
    s.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            let sql = "INSERT INTO mac_engines(kind, name, added_at) VALUES('llama_cpp', 'Two', 1)";
            tx.conn.execute(sql, [])?;
            let after = json!({ "engine": "Two" });
            tx.event("mac_engine.change", None, Value::Null, after)
        })
        .unwrap();
    let ask = |op: Value| s.asks(&json!({ "chats": op })).ok();
    let pick = |what: &str, file: &Path| {
        s.desk.prepare(Answers {
            file: Some(file.into()),
            ..Answers::default()
        });
        let picked = ask(json!({ "mac_pick": { "engine": 2, "what": what } }));
        ask(json!({ "mac_add": { "picked": picked["picked"] } }))
    };
    let model = pick("file", &file);
    let view = ask(json!("mac_models"))["models"][0].clone();
    assert_eq!((&view["id"], &view["engine"]), (&model, &json!(2)));
    // Where the program is counts for that one, too, and not for Splash.
    pick("engine", &program);
    let at = |nth: usize| s.store.mac_engines().unwrap()[nth].address.clone();
    assert_eq!((at(0), at(1)), (None, program.to_str().map(str::to_owned)));
    // This shell stand-in needs to run the test executable and write its log.
    ask(json!({"mac_change":{"model":model,"change":{"start":{"outside":true}}}}));
    // It starts with its own line, and answers.
    let all = ask(json!("models"));
    let place = json!({ "mac": { "model": model } });
    let mut all = all.as_array().unwrap().iter();
    let choice = &all.find(|one| one["place"] == place).unwrap()["id"];
    let chat = ask(json!({ "new": { "model": choice } })).as_i64().unwrap();
    ask(json!({ "say": { "chat": chat, "words": "Hello?", "files": [] } }));
    until("the answer", || {
        let said = s.store.chat(chat, None).unwrap().said;
        let state = &said.last().unwrap().state;
        assert!(!matches!(state, SaidState::Failed(_)), "{state:?}");
        state == &SaidState::Whole
    });
    assert_eq!(played.args()[..2], ["--second", file.to_str().unwrap()]);
}

#[test]
fn finding_uses_the_served_name_of_a_splash_folder() {
    let b = bench();
    let name = "local/embeddinggemma-2-small";
    let folder = b.home.path().join("embeddinggemma-2 small");
    fs::create_dir(&folder).unwrap();
    let id =
        b.s.store
            .mac_model_add(
                &owner_ctx(),
                &NewMacModel {
                    engine: 1,
                    name: "Embedding".into(),
                    model: ModelAt::Folder(folder),
                    helper: None,
                    start: Tuning::default(),
                    opens: Vec::new(),
                },
            )
            .unwrap();
    b.ask(json!({"mac_start":{"model":id}}));
    common::open::until_it_answers("the model to start", || {
        let state = &b.model(id)["state"];
        assert!(state.get("failed").is_none(), "{state}");
        state == "running" || state.get("running").is_some()
    });
    let page =
        b.s.store
            .new_page(
                &owner_ctx(),
                &nonlinear_wire::NewPage {
                    name: "Returns".into(),
                    text: "Give the money back.".into(),
                    ..Default::default()
                },
            )
            .unwrap();
    let set = |key: &str, value: Value| {
        b.s.asks(&json!({"set_pref":{"key":format!("finding.{key}"),"value":value}}))
            .ok()
    };
    let search = |how: &str| {
        b.s.window(&json!({"find":{
            "words":"refund", "how":how, "limit":10, "expand":false
        }}))
        .ok()
    };
    set("engine", json!(id));
    set("when", json!("manual"));
    set("wait_ms", json!(5000));
    assert_eq!(search("best")["hits"], json!([]));
    assert!(b.played.asked().is_empty());
    let response = json!({"model":name, "data":[{"index":0,"embedding":vec![0.5;768]}]});
    b.played.set("answer", &format!("200\n{response}"));
    set("meaning", json!(true));
    b.s.asks(&json!({"change_finding":"read_new"})).ok();
    common::open::until_it_answers("the page to be read", || {
        let state = b.s.asks(&json!("finding")).ok();
        assert!(state["trouble"].is_null(), "{}", state["trouble"]);
        state["progress"]["done"] == 1
    });
    let asked = b.played.asked();
    assert_eq!(asked[0]["body"]["model"], name);
    assert_eq!(
        asked[0]["body"]["input"],
        json!(["task: search result | query: test"])
    );
    assert!(
        asked[1]["body"]["input"][0]
            .as_str()
            .unwrap()
            .contains("Give the money back.")
    );
    assert_eq!(search("words")["hits"], json!([]));
    assert_eq!(asked, b.played.asked());
    let found = search("best");
    assert_eq!(found["hits"][0]["at"]["id"], page, "{found}");
    assert_eq!(found["hits"][0]["why"], "meaning");
    set("meaning", json!(false));
    assert_eq!(search("best")["hits"], json!([]));
    assert_eq!(b.played.asked().len(), asked.len() + 1);
}

#[test]
fn finding_asks_only_the_chosen_engine_and_words_never_wait_for_it() {
    let b = bench();
    let id = b.add("local/embeddinggemma-2", 2);
    let mut body = (0..40)
        .map(|n| format!("## Box {n}\n\nPut the cover on.\n\n"))
        .collect::<String>();
    body.push_str(&format!(
        "## Dense\n\n{}\n\n## Later\n\nStill readable.\n",
        "unreadable".repeat(500)
    ));
    b.s.store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                name: "Covers".into(),
                text: body,
                ..Default::default()
            },
        )
        .unwrap();
    b.played.set("timed", "");
    for (key, value) in [
        ("engine", json!(id)),
        ("when", json!("manual")),
        ("wait_ms", json!(5000)),
        ("meaning", json!(true)),
    ] {
        b.s.asks(&json!({"set_pref":{"key":format!("finding.{key}"),"value":value}}))
            .ok();
    }
    b.s.asks(&json!({"change_finding":"read_new"})).ok();
    common::open::until_it_answers("a batch to begin", || {
        let state = b.s.asks(&json!("finding")).ok();
        assert!(state["trouble"].is_null(), "{}", state["trouble"]);
        b.played.asked().len() >= 2
    });
    let search = |how: &str| {
        b.s.window(&json!({"find":{"words":"lid","how":how,"limit":1,"expand":false}}))
            .ok()
    };
    assert_eq!(search("words")["hits"], json!([]));
    b.played.set("release-batch", "");
    let began = Instant::now();
    let found = search("best");
    let elapsed = began.elapsed();
    assert_eq!(found["hits"][0]["why"], "meaning", "{found}");
    common::open::until_it_answers("the reader to finish", || {
        let state = b.s.asks(&json!("finding")).ok();
        assert!(state["trouble"].is_null(), "{state}");
        state["progress"]["remaining"] == 0 && state["progress"]["failed"] == 1
    });
    let calls = b.played.asked();
    let query = calls
        .iter()
        .position(|r| r["body"]["input"][0] == "task: search result | query: lid")
        .unwrap();
    let size = calls[query + 1]["body"]["input"].as_array().unwrap().len();
    println!("Search during an 80 ms batch: {elapsed:?}. Next batch: {size} inputs.");
    assert!(size <= 4);
    let inputs = calls
        .iter()
        .flat_map(|call| call["body"]["input"].as_array().unwrap())
        .map(|text| text.as_str().unwrap())
        .collect::<Vec<_>>();
    assert!(inputs.iter().all(|text| text.len() <= 2000));
    assert!(inputs.iter().any(|text| text.contains("Still readable.")));
}
