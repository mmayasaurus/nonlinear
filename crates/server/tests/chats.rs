//! The owner's chats, through the window's door.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use axum::{body::Body, http::Method};
use common::open::Open;
use common::{Agent, Server, request, talking};
use nonlinear_core::testing::stand_in;
use nonlinear_core::testing::{owner_ctx, shown};
use nonlinear_core::{Store, TrashId, TrashKind};
use nonlinear_server::talk::{Heard, Prepared};
use nonlinear_server::{StandIn, Window};
use nonlinear_wire::{AiProgram, ChatPlace, CopyKind, NewChat, NewChatFile, SaidState};
use nonlinear_wire::{ChatOp, LimitView, Op, OwnerOp, SignedIn, Tuning, WindowOp};
use serde_json::{Value, json};
use std::fs;
use std::sync::Arc;
use std::time::{Duration, Instant};
use uuid::Uuid;

fn window() -> (Server, Agent) {
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = window.key.clone();
    let s = Server::with(|settings| settings.window = Some(window));
    let who = Agent { key, ..s.owner() };
    (s, who)
}

/// The call that empties the trash of this chat, as the list of the trash shows it now.
fn empties(store: &Store, chat: impl ToString) -> Value {
    let chat = TrashId {
        kind: TrashKind::Chat,
        id: chat.to_string(),
    };
    json!({"owner":{"empty_trash":shown(store, &[chat])}})
}

fn kept(s: &Server) -> i64 {
    s.store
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
        .unwrap()
}

#[tokio::test]
async fn only_the_window_gets_a_file_that_only_a_chat_has() {
    let (s, page) = window();
    let chat = kept(&s);
    let (sha, _) = s.store.save_blob(&owner_ctx(), &b"private"[..]).unwrap();
    let file = NewChatFile {
        name: "a.txt".into(),
        sha: sha.clone(),
    };
    let get = |who: &Agent, hash: &str| {
        s.raw(
            request(Method::GET, &format!("/v1/blobs/{hash}"), Some(&who.key))
                .body(Body::empty())
                .unwrap(),
        )
    };
    assert_eq!(get(&page, &sha).await.status(), 200);
    let others = [s.owner(), s.reader(), s.agent("agent-a").await];
    assert_eq!(get(&others[2], &sha).await.status(), 404);
    s.store.chat_say(&owner_ctx(), chat, "", &[file]).unwrap();
    for who in &others {
        for hash in [&sha, &sha.to_uppercase()] {
            let response = get(who, hash).await;
            assert_eq!(response.status(), 404);
            let body = |r: axum::response::Response| async move {
                use http_body_util::BodyExt;
                let bytes = r.into_body().collect().await.unwrap().to_bytes();
                serde_json::from_slice::<Value>(&bytes).unwrap()["message"].clone()
            };
            assert_eq!(
                body(response).await,
                body(get(who, &"0".repeat(64)).await).await
            );
        }
    }
    let issue = s.issue("one").await;
    let attached = s.store.attach(&owner_ctx(), &issue, "a.txt", &sha).unwrap();
    for who in &others {
        assert_eq!(get(who, &sha).await.status(), 200);
    }
    s.store
        .trash(&owner_ctx(), TrashKind::File, &attached.id.to_string())
        .unwrap();
    assert_eq!(get(&others[2], &sha).await.status(), 404);
    let attach = json!({"attach":{"issue":issue,"name":"copy.txt","sha":sha}});
    s.call(&others[2], attach).await.refused(404);
}

#[test]
fn nothing_that_waited_is_sent_by_itself_after_a_start() {
    let (s, _) = window();
    let chat = kept(&s);
    let said = s.store.chat_say(&owner_ctx(), chat, "first", &[]).unwrap();
    let answer = s.store.chat_take(said).unwrap().unwrap();
    s.store.chat_add(&[(answer, "part".into())]).unwrap();
    s.store.chat_save().unwrap();
    s.store.chat_say(&owner_ctx(), chat, "next", &[]).unwrap();
    let s = s.again();
    let said = s.store.chat(chat, None).unwrap().said;
    assert_eq!(said[1].state, SaidState::Stopped);
    assert_eq!(said[1].words, "part");
    assert_eq!(said[2].state, SaidState::Waits);
    assert_eq!(said.len(), 3);
}

#[tokio::test]
async fn nobody_but_the_window_gets_chats() {
    let (s, page) = window();
    let op = json!({"window":{"chats":"models"}});
    for who in [s.owner(), s.reader(), s.agent("agent-a").await] {
        for call in common::window_ops::window_ops("one") {
            if matches!(call, WindowOp::Chats(_) | WindowOp::SetChatContext { .. }) {
                s.call(&who, json!({"window":call})).await.refused(403);
            }
        }
        assert_eq!(
            s.raw(
                request(Method::GET, "/v1/words?chats=1", Some(&who.key))
                    .body(Body::empty())
                    .unwrap()
            )
            .await
            .status(),
            403
        );
    }
    assert_eq!(s.call(&page, op).await.ok(), json!([]));
}

#[tokio::test]
async fn knowing_a_hash_cant_make_a_chats_file_public() {
    let (s, _) = window();
    let chat = kept(&s);
    let issue = s.issue("one").await;
    let (sha, _) = s.store.save_blob(&owner_ctx(), &b"private"[..]).unwrap();
    let file = NewChatFile {
        name: "a.txt".into(),
        sha: sha.clone(),
    };
    let agent = s.agent("agent-a").await;
    let attach = json!({"attach":{"issue":issue,"name":"a.txt","sha":sha}});
    s.call(&agent, attach.clone()).await.refused(404);
    let put = request(Method::PUT, "/v1/blobs", Some(&agent.key));
    s.send(put.body(Body::from("private")).unwrap()).await.ok();
    s.store.chat_say(&owner_ctx(), chat, "", &[file]).unwrap();
    for op in [
        json!({"attach":{"issue":issue,"name":"a.txt","sha":sha}}),
        json!({"create":{"issue":{"title":"two","files":[{"name":"a.txt","sha":sha}]},"anyway":true}}),
        json!({"create_many":{"issues":[{"title":"two","files":[{"name":"a.txt","sha":sha}]}],"under":[null]}}),
    ] {
        s.call(&s.owner(), op).await.refused(404);
    }
    s.call(&agent, attach).await.ok();
}

fn chats(op: Value) -> Value {
    json!({"window":{"chats":op}})
}

fn say(chat: i64, words: &str) -> Value {
    chats(json!({"say":{"chat":chat,"words":words,"files":[]}}))
}

async fn page_of(s: &Server, page: &Agent, chat: i64) -> Value {
    s.call(page, chats(json!({"open":{"chat":chat,"before":null}})))
        .await
        .ok()
}

#[tokio::test]
async fn a_backup_that_is_looked_into_starts_nothing() {
    let win = Window::new(Arc::new(StandIn::default()), CopyKind::Backup { of: 1 }).unwrap();
    let key = win.key.clone();
    let fake = Arc::new(Prepared::default());
    let s = Server::with(|settings| {
        settings.window = Some(win);
        settings.talk_with = Some(fake.clone());
    });
    let page = Agent {
        key,
        folder: s.dir.path().into(),
        worktree: None,
        run: None,
    };
    let chat = kept(&s);
    assert_eq!(page_of(&s, &page, chat).await["chat"]["id"], chat);
    for op in [
        say(chat, "one"),
        chats(json!({"new":{"model":1}})),
        chats(json!({"go_on":{"chat":chat}})),
    ] {
        assert!(
            s.call(&page, op)
                .await
                .refused(403)
                .contains("Backup previews")
        );
    }
    assert_eq!(s.call(&page, chats(json!("models"))).await.ok(), json!([]));
    assert_eq!(fake.looks(), 0);
    assert!(fake.begun().is_empty());
    assert!(fake.sent().is_empty());
}

#[tokio::test]
async fn only_numbers_and_settings_from_the_list_can_be_chosen() {
    let (s, page, _) = talking();
    let models = s.call(&page, chats(json!("models"))).await.ok();
    // Each of them has only one thing wrong with it.
    let there = &models[0]["id"];
    for op in [
        json!({"new":{"model":"--other"}}),
        json!({"new":{"model":there,"path":"/"}}),
        json!({"new":{"model":999}}),
        json!({"new":{"model":there,"tuning":{"unknown":true}}}),
        json!({"usual":{"model":999,"tuning":{"effort":"high"}}}),
        json!({"usual":{"model":there,"tuning":{"unknown":true}}}),
        json!({"usual":{"model":there,"tuning":{"effort":"unknown"}}}),
    ] {
        s.call(&page, chats(op)).await.refused(400);
    }
    assert_eq!(
        s.call(&page, chats(json!({"list":{"words":"","limit":0}})))
            .await
            .ok()["chats"],
        json!([])
    );
    let fine = json!({"usual":{"model":there,"tuning":{"effort":"high"}}});
    s.call(&page, chats(fine)).await.ok();
    s.call(&page, chats(json!({"new":{"model":there}})))
        .await
        .ok();
}

#[tokio::test]
async fn the_window_can_look_and_write_even_without_a_program() {
    let (s, page) = window();
    let chat = kept(&s);
    s.call(&page, chats(json!({"rename":{"chat":chat,"name":"kept"}})))
        .await
        .ok();
    let id = s.call(&page, say(chat, "zyrkonflux")).await.ok();
    let open = after_start(&s, &page, chat).await;
    assert_eq!(open["chat"]["name"], "kept");
    assert_eq!(open["said"][0]["id"], id["said"]);
    assert_eq!(open["said"][0]["state"], "waits");
    assert_eq!(open["chat"]["state"], json!({"waits":"no_program"}));
    assert!(!s.lines.all().join(" ").contains("zyrkonflux"));
}

#[tokio::test]
async fn a_stream_belongs_only_to_this_page_and_names_its_chats() {
    let (s, page) = window();
    for (query, status) in [
        ("", 400),
        ("?chats=1,2", 200),
        ("?chats=1,1", 400),
        ("?chats=-1", 400),
        ("?chats=1&chats=2", 400),
    ] {
        let path = format!("/v1/words{query}");
        assert_eq!(
            s.raw(
                request(Method::GET, &path, Some(&page.key))
                    .body(Body::empty())
                    .unwrap()
            )
            .await
            .status(),
            status
        );
        assert_eq!(
            s.raw(
                request(Method::GET, &path, Some(&page.key))
                    .header("origin", "https://example.com")
                    .body(Body::empty())
                    .unwrap()
            )
            .await
            .status(),
            403
        );
    }
}

async fn begin(s: &Server, page: &Agent) -> i64 {
    let models = s.call(page, chats(json!("models"))).await.ok();
    let model = &models[0]["id"];
    let chat = s
        .call(page, chats(json!({"new":{"model":model}})))
        .await
        .ok()
        .as_i64()
        .unwrap();
    after_start(s, page, chat).await;
    chat
}

async fn after_start(s: &Server, page: &Agent, chat: i64) -> Value {
    tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            let open = page_of(s, page, chat).await;
            if open["chat"]["state"] != "starts" {
                return open;
            }
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    })
    .await
    .unwrap()
}

async fn until(mut so: impl FnMut() -> bool) {
    tokio::time::timeout(Duration::from_secs(10), async {
        while !so() {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    })
    .await
    .unwrap();
}

async fn ended(s: &Server, chat: i64) {
    until(|| {
        let said = s.store.chat(chat, None).unwrap().said;
        // Go on can add a note below an answer that is still coming.
        said.iter()
            .rfind(|one| one.by != nonlinear_wire::SaidBy::Note)
            .is_some_and(|one| !matches!(one.state, SaidState::Coming | SaidState::Waits))
    })
    .await;
}

#[tokio::test]
async fn asking_for_the_models_sends_no_message_and_isnt_asked_again_at_once() {
    let (s, page, fake) = talking();
    for _ in 0..10 {
        assert!(
            !s.call(&page, chats(json!("models")))
                .await
                .ok()
                .as_array()
                .unwrap()
                .is_empty()
        );
    }
    assert_eq!(fake.looks(), 1);
    assert!(fake.sent().is_empty());
    assert!(fake.begun().is_empty());
    let chat = begin(&s, &page).await;
    assert_eq!(fake.begun(), [chat]);
    for tuning in [
        json!({"other":true}),
        json!({"effort":"other"}),
        json!({"effort":true}),
    ] {
        s.call(
            &page,
            chats(json!({"tune":{"chat":chat,"tuning":tuning,"instructions":"stay"}})),
        )
        .await
        .refused(400);
    }
    s.call(
        &page,
        chats(json!({"tune":{"chat":chat,"tuning":{"effort":"low"},"instructions":"stay"}})),
    )
    .await
    .ok();
    assert_eq!(page_of(&s, &page, chat).await["instructions"], "stay");
    assert!(fake.sent().is_empty());
}

#[tokio::test]
async fn a_window_that_knows_less_changes_only_what_it_names() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    // Another window set these since, and one of them isn't on the model's list any more.
    let since = Tuning([("fast".into(), json!(true))].into());
    s.store
        .chat_tune(&owner_ctx(), chat, &since, Some("Be short."))
        .unwrap();
    let tune = |change: Value| {
        let op = json!({ "tune": { "chat": chat, "tuning": change, "instructions": null } });
        s.call(&page, chats(op))
    };
    let set = || async {
        let page = page_of(&s, &page, chat).await;
        (page["tuning"].clone(), page["instructions"].clone())
    };
    tune(json!({ "effort": "high" })).await.ok();
    let now = (
        json!({ "effort": "high", "fast": true }),
        json!("Be short."),
    );
    assert_eq!(set().await, now);
    // Its program begins anew with that. What is so already changes nothing.
    assert_eq!(fake.ended(), [chat]);
    s.call(&page, chats(json!({ "go_on": { "chat": chat } })))
        .await;
    let ended = fake.ended().len();
    tune(json!({ "effort": "high", "other": null })).await.ok();
    assert_eq!((set().await, fake.ended().len()), (now, ended));
    // What isn't on the list can still be taken away, and nothing else.
    tune(json!({ "fast": null })).await.ok();
    tune(json!({ "fast": false })).await.refused(400);
    assert_eq!(set().await.0, json!({ "effort": "high" }));
}

#[tokio::test]
async fn no_plan_no_message_and_no_program() {
    let (s, page, fake) = talking();
    fake.signed_in(SignedIn::Unknown("unknown".into()));
    let chat = begin(&s, &page).await;
    s.call(&page, say(chat, "kept")).await.ok();
    let open = after_start(&s, &page, chat).await;
    assert_eq!(
        open["chat"]["state"],
        json!({"waits":{"problem":"unknown"}})
    );
    assert_eq!(open["said"][0]["state"], "waits");
    assert!(fake.begun().is_empty());
    assert!(fake.sent().is_empty());
}

#[tokio::test]
async fn a_chat_signs_nobody_on_and_claims_nothing() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![Heard::Words("suffix".into()), Heard::TurnEnded]);
    s.call(&page, say(chat, "zyrkonflux")).await.ok();
    ended(&s, chat).await;
    assert_eq!(s.sessions(), 0);
    assert_eq!(s.one::<i64>("SELECT count(*) FROM claims"), 0);
    let who = s.agent("agent-a").await;
    assert_eq!(
        s.call(&who, json!({"search":{"words":"zyrkonflux","limit":10}}))
            .await
            .ok(),
        json!([])
    );
    assert!(!s.lines.all().join(" ").contains("zyrkonflux"));
    assert_eq!(s.store.chat(chat, None).unwrap().said[1].words, "suffix");
}

#[tokio::test]
async fn a_tool_ends_the_program_and_nothing_after_it_is_shown() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![
        Heard::Words("before".into()),
        Heard::Tool("private".into()),
        Heard::Words("after".into()),
        Heard::TurnEnded,
    ]);
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    let open = page_of(&s, &page, chat).await;
    assert_eq!(open["said"][1]["words"], "before");
    assert!(
        open["said"][1]["state"]["failed"]
            .as_str()
            .unwrap()
            .contains("tool")
    );
    assert!(!open.to_string().contains("private"));
    assert_eq!(fake.ended(), [chat]);
}

#[tokio::test]
async fn a_sent_message_waits_for_the_last_exhausted_window() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let now = s.store.now();
    let full = |name: &str, after: i64| -> nonlinear_core::Allowance {
        nonlinear_core::Limit {
            name: name.into(),
            used: 100.,
            window: Some(300),
            full_again: Some(now + after),
        }
        .into()
    };
    s.store
        .save_allowances(
            AiProgram::Claude,
            None,
            &[full("Short", 60_000), full("Long", 120_000)],
        )
        .unwrap();
    fake.prepare(vec![Heard::Words("answer".into()), Heard::TurnEnded]);
    s.call(&page, say(chat, "kept")).await.ok();
    let open = after_start(&s, &page, chat).await;
    assert_eq!(
        open["chat"]["state"],
        json!({"waits":{"limit":{"until":now + 120_000}}})
    );
    assert_eq!(open["said"][0]["state"], "waits");
    assert!(fake.sent().is_empty());
    s.clock.advance(120_001);
    ended(&s, chat).await;
    assert_eq!(fake.sent().len(), 1);
}

#[tokio::test]
async fn a_used_up_plan_says_until_when_and_tries_nothing_again() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![Heard::Limit(LimitView {
        name: "week".into(),
        used: 100.,
        full_again: Some(123),
        runs_out: None,
    })]);
    s.call(&page, say(chat, "kept")).await.ok();
    ended(&s, chat).await;
    s.clock.advance(999_999);
    let open = page_of(&s, &page, chat).await;
    assert_eq!(
        open["chat"]["state"],
        json!({"waits":{"limit":{"until":123}}})
    );
    assert_eq!(open["said"][0]["words"], "kept");
    assert_eq!(fake.sent().len(), 1);
    s.call(&page, chats(json!({"model":{"chat":chat,"model":2}})))
        .await
        .ok();
    let switched = page_of(&s, &page, chat).await;
    assert_eq!(switched["chat"]["state"], "quiet");
    assert!(switched["limit"].is_null());
    assert_eq!(fake.sent().len(), 1);
}

#[tokio::test]
async fn a_program_that_ends_in_the_middle_leaves_stopped_and_go_on_goes_on() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![
        Heard::Started {
            their_id: "123".into(),
            model: "1".into(),
        },
        Heard::Words("part-heard".into()),
        Heard::Ended(None),
    ]);
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    assert_eq!(
        s.store.chat(chat, None).unwrap().said[1].state,
        SaidState::Stopped
    );
    let id = Uuid::new_v4();
    let press = chats(json!({"go_on":{"chat":chat}}));
    let answer = s.repeat(&page, id, press.clone()).await.ok();
    ended(&s, chat).await;
    assert_eq!(s.repeat(&page, id, press).await.ok(), answer);
    assert_eq!(fake.sent().len(), 2);
    assert_eq!(fake.sent()[1].their_id.as_deref(), Some("123"));
    assert_eq!(fake.sent()[1].words, "Go on.");
}

#[tokio::test]
async fn a_number_that_the_program_has_forgotten_begins_anew_from_our_copy() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![
        Heard::Started {
            their_id: "123".into(),
            model: "1".into(),
        },
        Heard::Words("part-heard".into()),
        Heard::Ended(None),
    ]);
    s.call(&page, say(chat, "first-question")).await.ok();
    ended(&s, chat).await;
    fake.forget();
    s.call(&page, say(chat, "second")).await.ok();
    until(|| {
        s.store
            .chat(chat, None)
            .unwrap()
            .said
            .iter()
            .filter(|one| one.by == nonlinear_wire::SaidBy::Model && one.state == SaidState::Whole)
            .count()
            == 1
    })
    .await;
    let sent = fake.sent();
    assert_eq!(sent.len(), 2);
    assert!(sent[1].their_id.is_none());
    for word in ["first-question", "part-heard", "second"] {
        assert_eq!(sent[1].words.matches(word).count(), 1);
    }
    assert_eq!(
        s.store
            .chat(chat, None)
            .unwrap()
            .said
            .iter()
            .filter(|one| one.by == nonlinear_wire::SaidBy::Note)
            .count(),
        1
    );
}

#[tokio::test]
async fn the_same_call_twice_is_heard_once() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    for op in [say(chat, "kept"), chats(json!({"ask_again":{"chat":chat}}))] {
        let id = Uuid::new_v4();
        let (first, second) = tokio::join!(
            s.repeat(&page, id, op.clone()),
            s.repeat(&page, id, op.clone())
        );
        let answer = first.ok();
        assert_eq!(answer, second.ok());
        ended(&s, chat).await;
        assert_eq!(s.repeat(&page, id, op).await.ok(), answer);
    }
    assert_eq!(fake.sent().len(), 2);
    assert_eq!(fake.sent()[1].words, "kept");
}

#[tokio::test]
async fn a_stop_is_a_stop_within_a_second_and_the_next_message_works() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![Heard::Words("part".into())]);
    s.call(&page, say(chat, "one")).await.ok();
    until(|| s.one::<i64>("SELECT count(*) FROM chat_said WHERE words='part'") == 1).await;
    let now = Instant::now();
    s.call(&page, chats(json!({"stop":{"chat":chat}})))
        .await
        .ok();
    assert!(now.elapsed() < Duration::from_secs(1));
    s.call(&page, say(chat, "two")).await.ok();
    ended(&s, chat).await;
    let said = s.store.chat(chat, None).unwrap().said;
    assert_eq!(said[1].state, SaidState::Stopped);
    assert_eq!(said[3].state, SaidState::Whole);
}

#[tokio::test]
async fn the_seventh_program_takes_the_place_of_the_quietest() {
    let (s, page, fake) = talking();
    for i in 0..7 {
        begin(&s, &page).await;
        if i == 0 {
            s.clock.advance(-86_400_000);
        }
        s.clock.advance(1);
    }
    assert_eq!(fake.ended(), [1]);
    assert_eq!(fake.begun().len(), 7);
    for id in 2..=7 {
        fake.prepare(vec![]);
        let before = fake.sent().len();
        s.call(&page, say(id, "one")).await.ok();
        until(|| fake.sent().len() > before).await;
    }
    let last = begin(&s, &page).await;
    s.call(&page, say(last, "two")).await.ok();
    assert!(page_of(&s, &page, last).await["chat"]["state"]["waits"]["problem"].is_string());
    assert_eq!(fake.begun().len(), 7);
    s.call(&page, chats(json!({"stop":{"chat":2}}))).await.ok();
    ended(&s, last).await;
    assert_eq!(fake.sent().last().unwrap().words, "two");
}

#[tokio::test]
async fn ten_quiet_minutes_end_a_program_and_the_next_word_brings_it_back() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    s.clock.advance(-86_400_000);
    s.clock.sleep(600_000);
    until(|| fake.ended() == [chat]).await;
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    assert_eq!(fake.begun(), [chat, chat]);
}

#[tokio::test]
async fn going_back_stops_all_chats_and_keeps_the_last_words_until_told() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![Heard::Words("one".into()), Heard::Words("two".into())]);
    s.call(&page, say(chat, "start")).await.ok();
    tokio::time::timeout(Duration::from_secs(5), async {
        while page_of(&s, &page, chat).await["said"][1]["words"] != "onetwo" {
            tokio::task::yield_now().await;
        }
    })
    .await
    .unwrap();
    s.app.stop_chats().unwrap();
    assert_eq!(fake.ended(), [chat]);
    let open = page_of(&s, &page, chat).await;
    assert_eq!(open["said"][1]["words"], "onetwo");
    assert_eq!(open["said"][1]["state"], "stopped");
    assert_ne!(s.call(&page, say(chat, "more")).await.status, 200);
    assert_eq!(fake.sent().len(), 1);
    s.app.allow_chats();
    s.call(&page, say(chat, "more")).await.ok();
    ended(&s, chat).await;
    assert_eq!(fake.sent().len(), 2);
}

#[tokio::test]
async fn ask_again_and_a_new_message_never_make_two_answers_at_once() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    let mut expected = 1;
    for _ in 0..50 {
        let (asked, said) = tokio::join!(
            s.call(&page, chats(json!({"ask_again":{"chat":chat}}))),
            s.call(&page, say(chat, "next"))
        );
        let asked = asked.ok();
        expected += 1 + usize::from(!asked.is_null() && asked != said.ok()["said"]);
        until(|| fake.sent().len() == expected).await;
        ended(&s, chat).await;
        assert_eq!(
            s.one::<i64>("SELECT count(*) FROM chat_said WHERE state IN ('coming','waits')"),
            0
        );
    }
    assert_eq!(
        s.one::<i64>("SELECT count(*) FROM chat_said WHERE words='next' AND said_by='owner'"),
        50
    );
}

#[tokio::test]
async fn what_may_start_a_program_is_on_a_list_and_only_starts_chats() {
    // Adding a call means deciding here whether it may ever begin a chat.
    fn kind(op: &Op) -> &'static str {
        match op {
            Op::Wait { .. }
            | Op::Review { .. }
            | Op::Reviews { .. }
            | Op::Opinions { .. }
            | Op::Opinion { .. }
            | Op::Votes { .. }
            | Op::Vote { .. }
            | Op::Canvas { .. }
            | Op::CanvasList(_)
            | Op::CanvasNew(_)
            | Op::CanvasDraw(_)
            | Op::CanvasUndo { .. }
            | Op::CanvasRelease { .. }
            | Op::CanvasScreen(_)
            | Op::CanvasHtml { .. }
            | Op::CanvasPicture(_)
            | Op::CanvasLook(_)
            | Op::CanvasShot(_)
            | Op::CanvasCheck(_)
            | Op::Notes(_)
            | Op::AddNote(_)
            | Op::AnswerNote { .. }
            | Op::AskPause { .. }
            | Op::Whoami
            | Op::Say(_)
            | Op::Rooms
            | Op::ReadRoom { .. }
            | Op::ReadNew
            | Op::LeftOut { .. }
            | Op::SignOn { .. }
            | Op::RunsAs { .. }
            | Op::RunsOn
            | Op::SignOff
            | Op::WhoseRun
            | Op::Retired { .. }
            | Op::Next { .. }
            | Op::List(_)
            | Op::React(_)
            | Op::SetField { .. }
            | Op::Fields { .. }
            | Op::Areas { .. }
            | Op::Folders
            | Op::Folder { .. }
            | Op::EditFolder { .. }
            | Op::Pages { .. }
            | Op::Page { .. }
            | Op::PageVersions { .. }
            | Op::NewPage(_)
            | Op::WritePage(_)
            | Op::Suggestions { .. }
            | Op::AnswerSuggestions(_)
            | Op::CheckPage { .. }
            | Op::PageWrong { .. }
            | Op::IssuesBlock { .. }
            | Op::AttachToPage { .. }
            | Op::AttachText { .. }
            | Op::Cycles { .. }
            | Op::CyclesPage { .. }
            | Op::Roadmap
            | Op::Projects
            | Op::ProjectPlan { .. }
            | Op::DraftUpdate { .. }
            | Op::EditUpdate { .. }
            | Op::Repo { .. }
            | Op::ToMerge { .. }
            | Op::Started { .. }
            | Op::Mine
            | Op::View { .. }
            | Op::Links { .. }
            | Op::Comments { .. }
            | Op::File { .. }
            | Op::Map { .. }
            | Op::Find { .. }
            | Op::Search { .. }
            | Op::Brief { .. }
            | Op::Claim { .. }
            | Op::Unclaim { .. }
            | Op::Comment { .. }
            | Op::Handoff { .. }
            | Op::Attach { .. }
            | Op::Prove { .. }
            | Op::Check { .. }
            | Op::Ask(_)
            | Op::AskList
            | Op::AskAnswered { .. }
            | Op::Stuck { .. }
            | Op::Submit { .. }
            | Op::Automations { .. }
            | Op::Templates { .. }
            | Op::Rules
            | Op::Triage { .. }
            | Op::Judge { .. }
            | Op::Create { .. }
            | Op::CreateMany { .. }
            | Op::Edit(_)
            | Op::EditIssue { .. }
            | Op::Relate { .. }
            | Op::Unrelate { .. }
            | Op::Resolve { .. }
            | Op::Done { .. }
            | Op::Learn { .. }
            | Op::Heard { .. }
            | Op::Run(_)
            | Op::Runs(_)
            | Op::Told { .. }
            | Op::NameInFolder { .. } => "nothing",
            Op::Owner(one) => match one {
                OwnerOp::SettleNote { .. }
                | OwnerOp::PlaceNote { .. }
                | OwnerOp::NoteToIssue { .. }
                | OwnerOp::ChangePart(_)
                | OwnerOp::CanvasBack { .. }
                | OwnerOp::ScreenBack { .. }
                | OwnerOp::AskScreens(_)
                | OwnerOp::AskInstead(_)
                | OwnerOp::GiveNote { .. }
                | OwnerOp::AskOpinions(_)
                | OwnerOp::PickToIssue { .. }
                | OwnerOp::AddToIssue { .. }
                | OwnerOp::AddTeam { .. }
                | OwnerOp::SaveField(_)
                | OwnerOp::Follow { .. }
                | OwnerOp::TellAt { .. }
                | OwnerOp::ViewBell { .. }
                | OwnerOp::SaveView(_)
                | OwnerOp::Snooze(_)
                | OwnerOp::SetFavorites(_)
                | OwnerOp::NotRelated { .. }
                | OwnerOp::AddTeamLike { .. }
                | OwnerOp::ChangePage { .. }
                | OwnerOp::MovePage { .. }
                | OwnerOp::DuplicatePage { .. }
                | OwnerOp::AddProject(_)
                | OwnerOp::SaveMilestone { .. }
                | OwnerOp::DiscardUpdate { .. }
                | OwnerOp::PublishUpdate { .. }
                | OwnerOp::AddStatus { .. }
                | OwnerOp::AddLabelToTeam(_)
                | OwnerOp::Place { .. }
                | OwnerOp::MoveToTeam { .. }
                | OwnerOp::AddCrew(_)
                | OwnerOp::RenameCrew { .. }
                | OwnerOp::Answer { .. }
                | OwnerOp::RejectReport { .. }
                | OwnerOp::EndClaim { .. }
                | OwnerOp::MarkDone { .. }
                | OwnerOp::Pause { .. }
                | OwnerOp::WorkRepo { .. }
                | OwnerOp::WorkFolder { .. }
                | OwnerOp::MayMerge { .. }
                | OwnerOp::LinkPull { .. }
                | OwnerOp::GoesFirst { .. }
                | OwnerOp::MergeRules { .. }
                | OwnerOp::TrustAuthor { .. }
                | OwnerOp::GoOn { .. }
                | OwnerOp::UndoSince { .. }
                | OwnerOp::Undo { .. }
                | OwnerOp::Trash(_)
                | OwnerOp::RestoreShown(_)
                | OwnerOp::PutBack(_)
                | OwnerOp::MarkRead(_)
                | OwnerOp::EmptyTrash(_)
                | OwnerOp::JoinLabels { .. }
                | OwnerOp::FileIssue { .. }
                | OwnerOp::CycleDates { .. }
                | OwnerOp::SaveInitiative { .. }
                | OwnerOp::SaveAutomation { .. }
                | OwnerOp::SkipAutomation { .. }
                | OwnerOp::UndoAutomation { .. }
                | OwnerOp::SaveTemplate { .. }
                | OwnerOp::SaveHouseRule { .. }
                | OwnerOp::TriageRule { .. }
                | OwnerOp::CallOwner { .. }
                | OwnerOp::SetWaitsForMe { .. }
                | OwnerOp::SetLook(_)
                | OwnerOp::SaveLook { .. }
                | OwnerOp::RenameLook { .. }
                | OwnerOp::AddFont { .. }
                | OwnerOp::RenameFont { .. }
                | OwnerOp::SetSecondBackupFolder { .. }
                | OwnerOp::BuildOpinion(_)
                | OwnerOp::AskAboutIdea(_)
                | OwnerOp::RequestOpinions { .. }
                | OwnerOp::EndOpinions { .. }
                | OwnerOp::ChooseSummaryWriter { .. }
                | OwnerOp::AskForVote { .. }
                | OwnerOp::EndVote { .. }
                | OwnerOp::SettleVote { .. }
                | OwnerOp::BackUpNow => "nothing",
            },
            Op::Window(one) => match one {
                WindowOp::FindInRooms { .. }
                | WindowOp::HouseRules
                | WindowOp::HouseRuleVersions { .. }
                | WindowOp::RulesOf { .. }
                | WindowOp::ReadStyles { .. }
                | WindowOp::CanvasSince { .. }
                | WindowOp::CanvasAsks
                | WindowOp::AnswerCanvasAsk { .. }
                | WindowOp::PointAt(_)
                | WindowOp::WhoWaits { .. }
                | WindowOp::FinishShapes { .. }
                | WindowOp::RoomPage { .. }
                | WindowOp::SeenRoom { .. }
                | WindowOp::DecideFrom { .. }
                | WindowOp::ListRoom { .. }
                | WindowOp::AddLink { .. }
                | WindowOp::Favorites
                | WindowOp::Bell(_)
                | WindowOp::SavedViews
                | WindowOp::AutomationRuns { .. }
                | WindowOp::TryAutomation(_)
                | WindowOp::Snoozed
                | WindowOp::Waiting
                | WindowOp::Inbox { .. }
                | WindowOp::Numbers
                | WindowOp::MacNotices
                | WindowOp::Rows(_)
                | WindowOp::Basics
                | WindowOp::WaitingOnYou
                | WindowOp::ProjectCourse { .. }
                | WindowOp::ProjectDay { .. }
                | WindowOp::ProjectUpdates { .. }
                | WindowOp::UpdateVersions { .. }
                | WindowOp::NamedIn { .. }
                | WindowOp::PageCompare { .. }
                | WindowOp::PageNamedIn { .. }
                | WindowOp::PageSince { .. }
                | WindowOp::SawPage { .. }
                | WindowOp::IssuePageLinks { .. }
                | WindowOp::TextPageLinks { .. }
                | WindowOp::ProjectFiles { .. }
                | WindowOp::PageFile { .. }
                | WindowOp::Finding
                | WindowOp::ChangeFinding(_)
                | WindowOp::PagesMap { .. }
                | WindowOp::IssuesLines { .. }
                | WindowOp::FarPicture { .. }
                | WindowOp::History { .. }
                | WindowOp::CrewTalk
                | WindowOp::SetCrewTalk { .. }
                | WindowOp::Pauses
                | WindowOp::WorkStop
                | WindowOp::StopAll { .. }
                | WindowOp::ResumeAll { .. }
                | WindowOp::PreviewUndo { .. }
                | WindowOp::CanGoBack { .. }
                | WindowOp::HistoryTexts { .. }
                | WindowOp::ChangesSince { .. }
                | WindowOp::Looks
                | WindowOp::Trash
                | WindowOp::BeforeTrash(_)
                | WindowOp::BeforeJoin { .. }
                | WindowOp::SetChatContext { .. }
                | WindowOp::SetPref { .. }
                | WindowOp::SetDraft { .. }
                | WindowOp::Drafts
                | WindowOp::DraftsNamed { .. }
                | WindowOp::Crew
                | WindowOp::WorkOf { .. }
                | WindowOp::Accounts
                | WindowOp::AddAccount(_)
                | WindowOp::RenameAccount { .. }
                | WindowOp::RemoveAccount { .. }
                | WindowOp::MoveCrew { .. }
                | WindowOp::NameFolders
                | WindowOp::AskAboutFolders { .. }
                | WindowOp::AnswerNameFolder { .. }
                | WindowOp::Hooks
                | WindowOp::HookChange { .. }
                | WindowOp::AddDocsFolder { .. }
                | WindowOp::ChangeDocsFolder { .. }
                | WindowOp::WriteDocsText { .. }
                | WindowOp::ChangeHooks { .. }
                | WindowOp::CompanyKeys
                | WindowOp::SaveCompanyKey { .. }
                | WindowOp::AskCompanyKey { .. }
                | WindowOp::ForgetCompanyKey { .. }
                | WindowOp::AllKeysLimit { .. }
                | WindowOp::KeyModels { .. }
                | WindowOp::PickKeyModel { .. }
                | WindowOp::AskLinearKey
                | WindowOp::LinearKey
                | WindowOp::ForgetLinearKey
                | WindowOp::PracticeOpen
                | WindowOp::PracticeThrowAway { .. }
                | WindowOp::PracticeDiscard
                | WindowOp::PracticeAgents { .. }
                | WindowOp::PracticeStart { .. }
                | WindowOp::PracticeChoose(_)
                | WindowOp::PracticeStop
                | WindowOp::PracticeLook
                | WindowOp::PracticeTeams
                | WindowOp::PracticeSaveReport { .. }
                | WindowOp::PracticeIssueUrl { .. }
                | WindowOp::PracticeReport
                | WindowOp::PracticeProgress
                | WindowOp::PickDocsFolder { .. }
                | WindowOp::ShowDocsItem { .. }
                | WindowOp::DocsChanges { .. }
                | WindowOp::ReadDocsFolder { .. }
                | WindowOp::ExportPages { .. }
                | WindowOp::PickFolder { .. }
                | WindowOp::SaveAs { .. }
                | WindowOp::SaveMade { .. }
                | WindowOp::CutOut { .. }
                | WindowOp::CanvasesOfChat { .. }
                | WindowOp::CanvasWasSent { .. }
                | WindowOp::OpenLink { .. }
                | WindowOp::OpenFile { .. }
                | WindowOp::ShowInFinder { .. }
                | WindowOp::Quick(_)
                | WindowOp::NewWindow { .. }
                | WindowOp::SignIn { .. }
                | WindowOp::GitHub
                | WindowOp::ReposToChoose
                | WindowOp::PullReview { .. }
                | WindowOp::ReviewFile { .. }
                | WindowOp::SendReview(_)
                | WindowOp::ReviewQueue { .. }
                | WindowOp::IssueForPull { .. }
                | WindowOp::GitWork { .. }
                | WindowOp::WhereItWouldStart { .. }
                | WindowOp::SharedWork { .. }
                | WindowOp::ShowFolder { .. }
                | WindowOp::Worktrees
                | WindowOp::Fit { .. }
                | WindowOp::CodeFolders { .. }
                | WindowOp::CodeLook { .. }
                | WindowOp::CodeFile { .. }
                | WindowOp::CodeFind { .. }
                | WindowOp::CodeOpen { .. }
                | WindowOp::CodeDrafts { .. }
                | WindowOp::CodeDraft { .. }
                | WindowOp::CodeSave { .. }
                | WindowOp::CodeTree { .. }
                | WindowOp::CodeRuns { .. }
                | WindowOp::CodeRunText { .. }
                | WindowOp::CodeRunPane { .. }
                | WindowOp::CodeRunStop { .. }
                | WindowOp::CodeRunLast { .. }
                | WindowOp::CodeRunSend { .. }
                | WindowOp::OpenTool { .. }
                | WindowOp::AtLogin { .. }
                | WindowOp::MacShows
                | WindowOp::AskForNotices
                | WindowOp::OpenNoticeSettings
                | WindowOp::LookInside { .. }
                | WindowOp::KeptInCopies
                | WindowOp::ShowKeptCopies
                | WindowOp::NonLink
                | WindowOp::LinkNon
                | WindowOp::CloseCopy
                | WindowOp::AskToGoBack
                | WindowOp::Backups
                | WindowOp::LookAtFolder { .. }
                | WindowOp::ShowBackups
                | WindowOp::ShowFromBefore { .. }
                | WindowOp::TakeAwayLeftover
                | WindowOp::BeforeGoingBack { .. }
                | WindowOp::GoBack { .. }
                | WindowOp::HasEvent(_)
                | WindowOp::Brain { .. }
                | WindowOp::Alike { .. }
                | WindowOp::ReadList { .. }
                | WindowOp::MadeBy { .. }
                | WindowOp::InStatuses { .. }
                | WindowOp::TimeSpent { .. }
                | WindowOp::AsText { .. }
                | WindowOp::InSettings { .. }
                | WindowOp::Limits
                | WindowOp::Tokens { .. }
                | WindowOp::SessionFolders
                | WindowOp::CountTokens { .. }
                | WindowOp::WorkStats { .. }
                | WindowOp::KeepTabs { .. }
                | WindowOp::KeepLately { .. }
                | WindowOp::Running(_)
                | WindowOp::RunningCounts
                | WindowOp::RunningText { .. }
                | WindowOp::StopRunning { .. }
                | WindowOp::Tabs { .. }
                | WindowOp::Lately => "nothing",
                WindowOp::Tools | WindowOp::SameTool { .. } => "nothing",
                WindowOp::Chats(chat) => match chat {
                    ChatOp::New { .. }
                    | ChatOp::Say { .. }
                    | ChatOp::GoOn { .. }
                    | ChatOp::AskAgain { .. } => "starts",
                    // A separate program writes the handoff without changing the live session.
                    ChatOp::Refresh { .. } => "starts",
                    ChatOp::Models => "asks",
                    // Starts one of the owner's own models, and sends it nothing. The tests
                    // in `talk_splash.rs` see that no other call starts one.
                    ChatOp::MacStart { .. } => "starts a model",
                    // Asks a program for its version, and how it is doing.
                    ChatOp::MacEngines
                    | ChatOp::MacModels
                    | ChatOp::MacDiscover { .. }
                    | ChatOp::MacUnload { .. } => "asks a model's program",
                    ChatOp::List(_)
                    | ChatOp::Open { .. }
                    | ChatOp::Stop { .. }
                    | ChatOp::Tune { .. }
                    | ChatOp::Model { .. }
                    | ChatOp::Rename { .. }
                    | ChatOp::Usual { .. }
                    | ChatOp::Permissions
                    | ChatOp::WhoWorks
                    | ChatOp::BringLook { .. }
                    | ChatOp::MacDismiss { .. }
                    | ChatOp::MacRefresh
                    | ChatOp::BringFind { .. }
                    | ChatOp::BringForget { .. }
                    | ChatOp::BringIn { .. }
                    | ChatOp::KeepConversations { .. }
                    | ChatOp::Kept { .. }
                    | ChatOp::MacLlama
                    | ChatOp::MacPick { .. }
                    | ChatOp::MacAdd { .. }
                    | ChatOp::MacChange { .. }
                    | ChatOp::MacStop { .. }
                    | ChatOp::MacBefore { .. }
                    | ChatOp::MacKey { .. }
                    | ChatOp::WorkPane { .. }
                    | ChatOp::Plan { .. }
                    | ChatOp::Lead { .. }
                    | ChatOp::Offers { .. }
                    | ChatOp::TakeOffer { .. }
                    | ChatOp::LeaveOffer { .. }
                    | ChatOp::Branch { .. }
                    | ChatOp::Chapter { .. }
                    | ChatOp::TurnFile { .. }
                    | ChatOp::TurnFiles { .. }
                    | ChatOp::Suggestion { .. }
                    | ChatOp::SaidAt { .. } => "nothing",
                },
            },
        }
    }
    let (s, page, fake) = talking();
    let mut starts = Vec::new();
    let mut asks = Vec::new();
    let mut sent = 0;
    for op in common::window_ops::window_ops("word") {
        let op = Op::Window(op);
        let may = kind(&op);
        let name = match &op {
            Op::Window(WindowOp::Chats(op)) => common::window_ops::call_name(op),
            other => format!("{other:?}"),
        };
        if may == "starts" && !fake.begun().is_empty() {
            // Stop a quiet program so each start is seen by itself.
            if !fake.sent().is_empty() {
                ended(&s, 1).await;
            }
            // Until the answer was there, nothing more has gone out.
            assert_eq!(fake.sent().len(), sent, "before {op:?}");
            s.call(&page, chats(json!({"stop":{"chat":1}}))).await.ok();
        }
        let before = (fake.begun().len(), fake.sent().len(), fake.looks());
        let answer = s.call(&page, json!(op)).await;
        let after = (fake.begun().len(), fake.sent().len(), fake.looks());
        match may {
            "starts" => {
                answer.ok();
                starts.push(name);
                let sends = !matches!(op, Op::Window(WindowOp::Chats(ChatOp::New { .. })));
                // The page has its answer as soon as the words are saved. They go out after that.
                until(|| fake.begun().len() > before.0 && (!sends || fake.sent().len() > before.1))
                    .await;
                let after = (fake.begun().len(), fake.sent().len(), fake.looks());
                assert_eq!(
                    after,
                    (before.0 + 1, before.1 + usize::from(sends), before.2),
                    "{op:?}"
                );
                sent = after.1;
            }
            "asks" => {
                answer.ok();
                asks.push(name);
                assert_eq!(after, (before.0, before.1, before.2 + 1));
            }
            _ => assert_eq!(after, before, "{op:?}"),
        }
    }
    ended(&s, 1).await;
    assert_eq!(fake.sent().len(), sent, "after the last one");
    assert_eq!(starts, ["new", "say", "go_on", "ask_again", "refresh"]);
    assert_eq!(asks, ["models"]);
}

async fn stream(s: &Server, page: &Agent, path: &str) -> Body {
    let response = s
        .raw(
            request(Method::GET, path, Some(&page.key))
                .body(Body::empty())
                .unwrap(),
        )
        .await;
    assert_eq!(response.status(), 200);
    response.into_body()
}

async fn next(body: &mut Body) -> Value {
    use http_body_util::BodyExt;
    let data = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let data = body.frame().await.unwrap().unwrap().into_data().unwrap();
            // A beat can come while the chats are starting.
            if data != ":\n\n" {
                return data;
            }
        }
    })
    .await
    .unwrap();
    let reply: Value = serde_json::from_str(
        std::str::from_utf8(&data)
            .unwrap()
            .strip_prefix("data: ")
            .unwrap(),
    )
    .unwrap();
    assert!(reply["life"].is_string());
    reply["ok"].clone()
}

async fn words(body: &mut Body) -> Value {
    loop {
        let message = next(body).await;
        if message["words"].is_string() {
            return message;
        }
    }
}

#[tokio::test]
async fn two_windows_get_every_word_once_also_one_that_opens_in_the_middle() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let mut one = stream(&s, &page, "/v1/words?chats=1").await;
    fake.prepare(vec![Heard::Words("a".into())]);
    s.call(&page, say(chat, "one")).await.ok();
    let first = words(&mut one).await;
    assert_eq!(first["whole"], true);
    assert_eq!(first["words"], "a");
    let mut two = stream(&s, &page, "/v1/words?chats=1").await;
    assert_eq!(words(&mut two).await, first);
    fake.reply(chat, Heard::Words("🦊".into()));
    let second = words(&mut one).await;
    assert_eq!(second["piece"], first["piece"].as_u64().unwrap() + 1);
    assert_eq!(second["words"], "🦊");
    assert_eq!(second["whole"], false);
    assert_eq!(words(&mut two).await, second);
    assert_eq!(page_of(&s, &page, chat).await["said"][1]["words"], "a🦊");
    fake.reply(chat, Heard::TurnEnded);
    ended(&s, chat).await;
    assert_eq!(s.store.chat(chat, None).unwrap().said[1].words, "a🦊");
}

#[tokio::test]
async fn a_slow_page_gets_only_the_words_it_lacks() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let mut slow = stream(&s, &page, "/v1/words?chats=1").await;
    fake.prepare(vec![Heard::Words("a".into())]);
    s.call(&page, say(chat, "one")).await.ok();
    assert_eq!(words(&mut slow).await["words"], "a");
    for _ in 0..5000 {
        fake.reply(chat, Heard::Words("b".into()));
    }
    fake.reply(chat, Heard::TurnEnded);
    ended(&s, chat).await;
    let last = words(&mut slow).await;
    assert_eq!(last["whole"], false);
    assert_eq!(last["piece"], 2);
    assert_eq!(last["words"], "b".repeat(5000));
}

#[tokio::test]
async fn six_chats_and_the_live_updates_are_two_connections() {
    let (s, page, fake) = talking();
    let mut live = stream(&s, &page, "/v1/changes?at=0").await;
    let mut all = stream(&s, &page, "/v1/words?chats=1,2,3,4,5,6").await;
    for i in 1..=6 {
        let chat = begin(&s, &page).await;
        fake.prepare(vec![Heard::Words(i.to_string())]);
        s.call(&page, say(chat, "one")).await.ok();
        until(|| fake.sent().len() == i).await;
    }
    let mut got = Vec::new();
    for _ in 1..=6 {
        let word = words(&mut all).await;
        assert_eq!(word["chat"].to_string(), word["words"]);
        got.push(word["chat"].as_i64().unwrap());
    }
    got.sort();
    assert_eq!(got, [1, 2, 3, 4, 5, 6]);
    assert!(next(&mut live).await["at"].is_number());
    s.call(&page, json!({"window":"basics"})).await.ok();
}

#[tokio::test]
async fn a_pause_after_two_pieces_leaves_both_on_disk() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![Heard::Words("a".into()), Heard::Words("b".into())]);
    s.call(&page, say(chat, "begin")).await.ok();
    until(|| {
        s.one::<i64>("SELECT count(*) FROM chat_said WHERE state='coming' AND words='ab'") == 1
    })
    .await;
    assert_eq!(fake.sent().len(), 1);
}

#[tokio::test]
async fn a_repeated_new_chat_needs_no_model_list_but_must_match_the_first_request() {
    let (s, page, fake) = talking();
    let models = s.call(&page, chats(json!("models"))).await.ok();
    let new = |i: usize| chats(json!({"new":{"model":models[i]["id"]}}));
    let id = Uuid::new_v4();
    let first = s.repeat(&page, id, new(0)).await.ok();
    until(|| !fake.begun().is_empty()).await;
    let (s, page) = again(s, &fake);
    assert_eq!(s.repeat(&page, id, new(0)).await.ok(), first);
    for changed in [new(1), say(first.as_i64().unwrap(), "different")] {
        let why = s.repeat(&page, id, changed).await.refused(400);
        assert!(why.contains("different request"), "{why}");
    }
    assert_eq!(fake.looks(), 1);
    assert_eq!(fake.begun(), [first.as_i64().unwrap()]);
    assert!(fake.sent().is_empty());
}

#[tokio::test]
async fn repeated_model_choices_need_no_list_after_a_restart() {
    repeat_choices(false).await;
}

#[tokio::test]
async fn repeated_model_choices_survive_a_different_list_after_a_restart() {
    repeat_choices(true).await;
}

async fn repeat_choices(look_again: bool) {
    let (s, page, _) = talking();
    let chat = kept(&s);
    let models = s.call(&page, chats(json!("models"))).await.ok();
    let choice = &models[1]["id"];
    let model = |id: &Value| chats(json!({"model":{"chat":chat,"model":id}}));
    let usual = |effort: &str| chats(json!({"usual":{"model":choice,"tuning":{"effort":effort}}}));
    let requests = [
        (Uuid::new_v4(), model(choice), model(&models[0]["id"])),
        (Uuid::new_v4(), usual("high"), usual("low")),
    ];
    // Lose both replies. The retries must leave later choices alone.
    for (id, op, _) in &requests {
        drop(s.repeat(&page, *id, op.clone()).await);
    }
    let run = s.store.chat_to_run(chat).unwrap();
    assert_eq!(run.model, "2");
    let usual_of = |s: &Server| s.store.tuning_usual(&run.place, &run.model).unwrap();
    assert_eq!(usual_of(&s).0["effort"], "high");
    for (_, _, different) in &requests {
        s.call(&page, different.clone()).await.ok();
    }
    let fake = Arc::new(Slow {
        reverse: true,
        ..Slow::default()
    });
    let (s, page) = again(s, &fake);
    if look_again {
        let now = s.call(&page, chats(json!("models"))).await.ok();
        assert_eq!(now[1]["id"], *choice);
        assert_ne!(now[1]["name"], models[1]["name"]);
    }
    for (id, op, different) in requests {
        assert_eq!(s.repeat(&page, id, op).await.ok(), Value::Null);
        let why = s.repeat(&page, id, different).await.refused(400);
        assert!(why.contains("different request"), "{why}");
    }
    assert_eq!(fake.inner.looks(), usize::from(look_again));
    assert_eq!(s.store.chat_to_run(chat).unwrap().model, "1");
    assert_eq!(usual_of(&s).0["effort"], "low");
    assert_eq!(
        s.one::<i64>("SELECT count(*) FROM events WHERE kind IN ('chat.model','tuning.usual')"),
        4
    );
}

#[tokio::test]
async fn ask_again_after_a_restart_sends_the_question_once_without_its_old_answer() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    for (question, reply) in [
        ("first question", "earlier answer"),
        ("try this", "old answer"),
    ] {
        fake.prepare(vec![Heard::Words(reply.into()), Heard::TurnEnded]);
        s.call(&page, say(chat, question)).await.ok();
        ended(&s, chat).await;
    }
    let (s, page) = again(s, &fake);
    s.call(&page, chats(json!({"ask_again":{"chat":chat}})))
        .await
        .ok();
    let sent = fake.sent();
    let words = &sent[2].words;
    assert!(words.contains("first question") && words.contains("earlier answer"));
    assert_eq!(words.matches("try this").count(), 1, "{words}");
    assert!(!words.contains("old answer"), "{words}");
    assert!(words.ends_with("try this"));
}

#[tokio::test]
async fn a_repeated_ask_after_a_restart_does_not_send_anything() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    s.call(&page, say(chat, "begin")).await.ok();
    ended(&s, chat).await;
    let id = Uuid::new_v4();
    let op = chats(json!({"ask_again":{"chat":chat}}));
    fake.prepare(vec![]);
    let first = s.repeat(&page, id, op.clone()).await.ok();
    assert_eq!(fake.sent().len(), 2);
    let (s, page) = again(s, &fake);
    s.call(&page, chats(json!("models"))).await.ok();
    assert_eq!(s.repeat(&page, id, op).await.ok(), first);
    assert_eq!(fake.sent().len(), 2);
    assert_eq!(
        s.store.chat(chat, None).unwrap().said.last().unwrap().state,
        SaidState::Stopped
    );
}

#[tokio::test]
async fn the_trash_stops_a_chat_and_only_emptying_takes_its_empty_folder() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let path = s.file("chats/1");
    assert!(path.is_dir());
    fake.prepare(vec![]);
    s.call(&page, say(chat, "begin")).await.ok();
    s.call(&page, json!({"owner":{"trash":[{"kind":"chat","id":"1"}]}}))
        .await
        .ok();
    assert!(path.is_dir());
    assert_eq!(fake.ended(), [chat]);
    s.call(&page, empties(&s.store, 1)).await.ok();
    assert!(!path.exists());
}

#[tokio::test]
async fn a_yes_to_a_draft_clears_only_the_chat_that_was_shown() {
    let (s, page) = window();
    let chat = kept(&s);
    let folder = s.file("chats/1");
    fs::create_dir_all(&folder).unwrap();
    let key = "draft.chat.1";
    s.store
        .set_draft(
            &owner_ctx(),
            key,
            None,
            json!({"from":"","text":"Keep this."}),
            None,
        )
        .unwrap();
    let trash = || s.store.trash(&owner_ctx(), TrashKind::Chat, "1").unwrap();
    trash();
    let first = empties(&s.store, chat);
    let refusal = s.call(&page, first.clone()).await;
    assert_eq!(refusal.status, 409);
    let confirm = |request: &Value, refusal: &Value| {
        let these = &request["owner"]["empty_trash"];
        let anyway = refusal["detail"]["shown"].as_str().unwrap();
        json!({"owner":{"empty_trash":{"these":these,"anyway":anyway}}})
    };
    s.store
        .put_back(&owner_ctx(), TrashKind::Chat, "1")
        .unwrap();
    trash();
    let stale = s.call(&page, confirm(&first, &refusal.body)).await;
    assert_eq!(stale.status, 400);
    assert!(folder.is_dir());
    assert!(s.store.pref(key).unwrap().is_some());
    let next = empties(&s.store, chat);
    let refusal = s.call(&page, next.clone()).await;
    assert_eq!(refusal.status, 409);
    let answer = s.call(&page, confirm(&next, &refusal.body)).await.ok();
    assert_eq!(answer["finished"], true);
    assert!(!folder.exists());
    assert!(s.store.pref(key).unwrap().is_none());
}

#[tokio::test]
async fn putting_the_newer_database_back_keeps_a_file_from_the_older_one() {
    let (s, page) = window();
    assert_eq!(kept(&s), 1);
    let older = s.store.back_up().unwrap().dir.join("nonlinear.db");
    assert_eq!(kept(&s), 2);
    fs::create_dir_all(s.file("chats/2")).unwrap();
    s.call(&page, json!({"owner":{"trash":[{"kind":"chat","id":"2"}]}}))
        .await
        .ok();
    let answer = s.call(&page, empties(&s.store, 2)).await.ok();
    assert_eq!(answer["finished"], true);
    assert!(!s.file("chats/2").exists());

    // Set the newer database aside, outside the copies Nonlinear knows about.
    let stop = |s: Server| (s.dir, s.clock);
    let db = s.file("nonlinear.db");
    let newer = s.file("set-aside.db");
    let (dir, clock) = stop(s);
    fs::rename(&db, &newer).unwrap();
    fs::copy(older, &db).unwrap();
    let s = Server::on(dir, clock.clone(), clock, |_| ());
    s.store.after_going_back().unwrap();
    let chat = kept(&s);
    let folder = s.file(&format!("chats/{chat}"));
    fs::create_dir(&folder).unwrap();
    let report = folder.join("report.md");
    fs::write(&report, "kept").unwrap();

    let (dir, clock) = stop(s);
    fs::rename(newer, db).unwrap();
    let s = Server::on(dir, clock.clone(), clock, |_| ());
    assert_eq!(fs::read_to_string(report).unwrap(), "kept");
    assert!(kept(&s) > chat);
}

#[test]
fn a_backup_cannot_empty_a_chat_folder_from_another_day() {
    put_back_while_emptying(false);
}

#[test]
fn a_copy_with_its_own_log_cannot_empty_a_chat_folder_from_another_day() {
    put_back_while_emptying(true);
}

fn stopped_while_emptying() -> Server {
    let (s, _) = window();
    let chat = kept(&s);
    fs::create_dir_all(s.file("chats/1")).unwrap();
    let kind = TrashKind::Chat;
    let id = chat.to_string();
    s.store.trash(&owner_ctx(), kind, &id).unwrap();
    let rows = shown(&s.store, &[TrashId { kind, id }]);
    assert!(!s.store.empty_trash(&owner_ctx(), &rows).unwrap().finished);
    s
}

#[test]
fn one_folder_already_gone_does_not_keep_the_others_at_a_restart() {
    let s = stopped_while_emptying();
    let kind = TrashKind::Chat;
    let id = kept(&s).to_string();
    let other = s.file("chats/2");
    fs::create_dir(&other).unwrap();
    s.store.trash(&owner_ctx(), kind, &id).unwrap();
    let rows = shown(&s.store, &[TrashId { kind, id }]);
    s.store.empty_trash(&owner_ctx(), &rows).unwrap();
    fs::remove_dir(s.file("chats/1")).unwrap();
    let s = s.again();
    assert!(!other.exists());
    assert!(s.store.finish_emptying().unwrap());
}

#[test]
fn even_the_original_database_put_back_by_hand_leaves_a_new_folder_alone() {
    let s = stopped_while_emptying();
    let db = s.file("nonlinear.db");
    let saved = s.file("saved.db");
    let folder = s.file("chats/1");
    let (dir, clock) = (s.dir, s.clock);
    drop((s.router, s.app, s.store));
    fs::rename(&db, &saved).unwrap();
    fs::rename(&folder, dir.path().join("old")).unwrap();
    fs::create_dir(&folder).unwrap();
    fs::write(folder.join("report.md"), "kept").unwrap();
    fs::rename(saved, db).unwrap();
    let s = Server::on(dir, clock.clone(), clock, |_| ());
    assert_eq!(s.read("chats/1/report.md"), "kept");
}

fn put_back_while_emptying(with_log: bool) {
    let s = stopped_while_emptying();
    let dir = tempfile::TempDir::new().unwrap();
    if with_log {
        for name in ["nonlinear.db", "nonlinear.db-wal"] {
            fs::copy(s.file(name), dir.path().join(name)).unwrap();
        }
    } else {
        let backup = s.store.back_up().unwrap();
        fs::copy(
            backup.dir.join("nonlinear.db"),
            dir.path().join("nonlinear.db"),
        )
        .unwrap();
    }
    fs::create_dir_all(dir.path().join("chats/1")).unwrap();
    let report = "chats/1/report.md";
    fs::write(dir.path().join(report), "kept").unwrap();
    let s = Server::on(dir, s.clock.clone(), s.clock.clone(), |_| ());
    assert_eq!(s.read(report), "kept");
    assert!(s.store.finish_emptying().unwrap());
    let kept = |s: &Server| {
        s.lines
            .all()
            .iter()
            .filter(|line| line.contains("Chat folders kept after going back: 1"))
            .count()
    };
    assert_eq!(kept(&s), 1);
    let s = s.again();
    assert_eq!(s.read(report), "kept");
    assert_eq!(kept(&s), 0);
}

#[tokio::test]
async fn a_start_keeps_folders_without_a_record_and_never_follows_a_link() {
    use std::fs;
    use std::os::unix::fs::symlink;
    let (s, _) = window();
    kept(&s);
    for name in ["1", "2", "3", "04", "other"] {
        fs::create_dir_all(s.file(&format!("chats/{name}"))).unwrap();
    }
    fs::write(s.file("chats/3/kept"), "stay").unwrap();
    symlink(s.file("chats/1"), s.file("chats/5")).unwrap();
    let s = s.again();
    for name in ["1", "2", "3/kept", "04", "other", "5"] {
        assert!(s.file(&format!("chats/{name}")).exists());
    }
}

#[tokio::test]
async fn emptying_a_new_chat_leaves_the_folders_of_another_database_alone() {
    let (s, page, _) = talking();
    fs::create_dir_all(s.file("chats/1")).unwrap();
    fs::write(s.file("chats/1/report.md"), "kept").unwrap();
    fs::create_dir(s.file("chats/5")).unwrap();
    let chat = begin(&s, &page).await;
    assert_eq!(chat, 6);
    assert!(s.file("chats/6").is_dir());
    s.call(&page, json!({"owner":{"trash":[{"kind":"chat","id":"6"}]}}))
        .await
        .ok();
    s.call(&page, empties(&s.store, chat)).await.ok();
    assert!(!s.file("chats/6").exists());
    assert_eq!(s.read("chats/1/report.md"), "kept");
    assert!(s.file("chats/5").is_dir());
}

#[tokio::test]
async fn an_account_in_use_by_a_chat_cannot_be_removed() {
    let (s, page, _fake) = talking();
    let chat = begin(&s, &page).await;
    s.call(
        &page,
        chats(json!({"rename":{"chat":chat,"name":"Quarters"}})),
    )
    .await
    .ok();
    _fake.prepare(vec![]);
    s.call(&page, say(chat, "start")).await.ok();
    let remove =
        json!({"window":{"remove_account":{"account":{"program":"claude","id":null},"moves":[]}}});
    let result = s.call(&page, remove.clone()).await;
    assert!(
        result.status >= 400
            && result.body["message"]
                .as_str()
                .unwrap()
                .contains("Quarters"),
        "{result:?}"
    );
    s.call(&page, chats(json!({"stop":{"chat":chat}})))
        .await
        .ok();
    s.call(&page, remove).await.ok();
}

#[test]
fn a_lost_connection_and_a_retry_send_one_message() {
    use common::open::Open;
    let fake = Arc::new(Prepared::default());
    let s = Open::with(|settings| settings.talk_with = Some(fake.clone()));
    let model = s.asks(&json!({"chats":"models"})).ok()[0]["id"].clone();
    let chat = s
        .asks(&json!({"chats":{"new":{"model":model}}}))
        .ok()
        .as_i64()
        .unwrap();
    let body = s.call_as_json(&say(chat, "begin"));
    use std::io::Write;
    let mut first = s.connect();
    let head = s.head(
        "POST /v1/call",
        &[
            ("Authorization", &format!("Bearer {}", s.key)),
            ("Content-Length", &body.len().to_string()),
        ],
    );
    first.write_all(head.as_bytes()).unwrap();
    first.write_all(&body).unwrap();
    common::open::until("the send", || !fake.sent().is_empty());
    drop(first);
    s.page_sends("POST /v1/call", &body).ok();
    assert_eq!(fake.sent().len(), 1);
}

fn pipe(script: &str) -> (Open, tempfile::TempDir) {
    let home = tempfile::TempDir::new().unwrap();
    let path = home.path().join("chat-stand-in");
    stand_in(&path, script);
    let s = Open::with(|settings| {
        settings.talk_with = Some(Arc::new(Prepared::program(home.path(), &path)));
    });
    (s, home)
}

fn run(s: &Open) -> i64 {
    let chat = start_one(s);
    s.window(&say(chat, "private words")).ok();
    common::open::until("the first answer to start", || {
        s.store.chat(chat, None).unwrap().said.len() > 1
    });
    chat
}

#[test]
fn whoever_is_started_gets_a_clean_environment_and_a_folder_of_its_own() {
    let (mut s, home) = pipe(
        r#"
        IFS= read -r line || exit 1
        [ "$#" = 0 ] || exit 2
        [ "$line" = '"private words"' ] || exit 3
        pwd -P > "$HOME/here"
        env | cut -d= -f1 > "$HOME/names"
        printf %s "$ANTHROPIC_CONFIG_DIR" > "$HOME/profiles"
        echo $$ > "$HOME/pid"
        echo 'words heard'
        echo 'end'
        cat >/dev/null
    "#,
    );
    let chat = run(&s);
    common::open::until("the words", || {
        s.store.chat(chat, None).unwrap().said.last().unwrap().words == "heard"
    });
    assert_eq!(
        fs::read_to_string(home.path().join("here")).unwrap().trim(),
        s.store
            .dir()
            .join("chats/1")
            .canonicalize()
            .unwrap()
            .to_str()
            .unwrap()
    );
    for name in fs::read_to_string(home.path().join("names"))
        .unwrap()
        .lines()
    {
        assert!(
            !name.starts_with("NONLINEAR_")
                && name != "FLEET_AGENT"
                // This one stays, but points to a folder with no saved profile that costs money.
                && (name == "ANTHROPIC_CONFIG_DIR"
                    || !nonlinear_wire::paid().any(|key| key == name)),
            "{name}"
        );
    }
    assert_eq!(
        fs::read_to_string(home.path().join("profiles")).unwrap(),
        nonlinear_wire::NO_PROFILES
    );
    let pid = fs::read_to_string(home.path().join("pid"))
        .unwrap()
        .trim()
        .parse()
        .unwrap();
    let pid = rustix::process::Pid::from_raw(pid).unwrap();
    assert_eq!(rustix::process::getpgid(Some(pid)).unwrap(), pid);
    s.stop();
}

#[test]
fn a_bad_line_or_a_full_error_pipe_never_holds_up_an_answer() {
    let (mut s, _home) = pipe(
        r#"
        IFS= read -r line || exit 1
        echo 'private diagnostic' >&2
        head -c 5000000 /dev/zero >&2
        printf '\377\n'
        head -c 5000000 /dev/zero
        printf '\nwords be'
        printf 'fore\nend\n'
        cat >/dev/null
    "#,
    );
    let chat = run(&s);
    common::open::until("the end", || {
        s.store.chat(chat, None).unwrap().said.last().unwrap().state == SaidState::Whole
    });
    assert_eq!(s.store.chat(chat, None).unwrap().said[1].words, "before");
    assert!(!s.lines.all().join(" ").contains("private"));
    s.stop();
}

#[test]
fn all_programs_and_their_children_end_with_the_server() {
    let (mut s, home) = pipe(
        r#"
        IFS= read -r line || exit 1
        trap '' TERM
        sleep 60 &
        echo "$$ $!" >> "$HOME/pids"
        echo 'words first'
        echo 'words last'
        wait
    "#,
    );
    let chats = [run(&s), run(&s)];
    for chat in chats {
        common::open::until("the last words", || {
            s.asks(&json!({"chats":{"open":{"chat":chat,"before":null}}}))
                .ok()["said"][1]["words"]
                == "firstlast"
        });
    }
    let pids = fs::read_to_string(home.path().join("pids")).unwrap();
    assert_eq!(pids.split_whitespace().count(), 4);
    assert!(s.stop() < Duration::from_secs(5));
    for chat in chats {
        let said = s.store.chat(chat, None).unwrap().said;
        assert_eq!(said[1].state, SaidState::Stopped);
        assert_eq!(said[1].words, "firstlast");
    }
    for pid in pids.split_whitespace() {
        common::ai::is_gone(pid.parse().unwrap());
    }
}

#[tokio::test]
async fn a_slow_page_gets_the_end_even_after_the_next_answer_begins() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let mut slow = stream(&s, &page, "/v1/words?chats=1").await;
    fake.prepare(vec![Heard::Words("a".into())]);
    s.call(&page, say(chat, "one")).await.ok();
    let first = words(&mut slow).await;
    fake.reply(chat, Heard::Words("b".into()));
    fake.reply(chat, Heard::TurnEnded);
    fake.prepare(vec![Heard::Words("c".into()), Heard::TurnEnded]);
    s.call(&page, say(chat, "two")).await.ok();
    ended(&s, chat).await;
    fake.prepare(vec![Heard::Words("d".into()), Heard::TurnEnded]);
    s.call(&page, say(chat, "three")).await.ok();
    ended(&s, chat).await;
    let rest = words(&mut slow).await;
    assert_eq!(rest["said"], first["said"]);
    assert_eq!(
        rest["words"],
        if rest["whole"] == true { "ab" } else { "b" }
    );
    assert_eq!(words(&mut slow).await["words"], "c");
    assert_eq!(words(&mut slow).await["words"], "d");
}

#[test]
fn a_child_holding_the_output_open_cannot_hide_a_broken_answer() {
    let (mut s, home) = pipe(
        r#"
        IFS= read -r line || exit 1
        sleep 30 &
        echo "$!" > "$HOME/child"
        echo 'words part'
        exit
    "#,
    );
    let chat = run(&s);
    common::open::until("a child", || home.path().join("child").exists());
    let since = Instant::now();
    while since.elapsed() < Duration::from_secs(3)
        && s.store.chat(chat, None).unwrap().said[1].state == SaidState::Coming
    {
        std::thread::sleep(Duration::from_millis(20));
    }
    let said = s.store.chat(chat, None).unwrap().said;
    let pid = fs::read_to_string(home.path().join("child")).unwrap();
    s.stop();
    common::ai::is_gone(pid.trim().parse().unwrap());
    assert_eq!(said[1].words, "part");
    assert_eq!(said[1].state, SaidState::Stopped);
}

#[tokio::test]
async fn a_chat_never_starts_in_a_folder_with_instructions_in_it() {
    let (s, page, fake) = talking();
    let chat = kept(&s);
    let folder = s.store.dir().join("chats/1");
    fs::create_dir_all(&folder).unwrap();
    fs::write(folder.join("AGENTS.md"), "kept").unwrap();
    s.call(&page, say(chat, "one")).await.ok();
    assert!(fake.begun().is_empty());
    assert_eq!(
        after_start(&s, &page, chat).await["said"][0]["state"],
        "waits"
    );
    assert_eq!(
        fs::read_to_string(folder.join("AGENTS.md")).unwrap(),
        "kept"
    );
}

#[tokio::test]
async fn a_later_piece_delays_the_save_for_a_pause() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![]);
    s.call(&page, say(chat, "one")).await.ok();
    fake.reply(chat, Heard::Words("a".into()));
    tokio::time::sleep(Duration::from_millis(350)).await;
    s.clock.advance(500);
    fake.reply(chat, Heard::Words("b".into()));
    fake.reply(chat, Heard::Words("c".into()));
    tokio::time::sleep(Duration::from_millis(250)).await;
    assert_eq!(s.store.chat(chat, None).unwrap().said[1].words, "ab");
    until(|| s.store.chat(chat, None).unwrap().said[1].words == "abc").await;
}

#[tokio::test]
async fn a_window_following_a_quiet_chat_gets_both_quick_answers() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let mut slow = stream(&s, &page, "/v1/words?chats=1").await;
    assert_eq!(next(&mut slow).await["state"], "quiet");
    for text in ["first", "second"] {
        fake.prepare(vec![Heard::Words(text.into()), Heard::TurnEnded]);
        s.call(&page, say(chat, "more")).await.ok();
        ended(&s, chat).await;
    }
    for text in ["first", "second"] {
        let one = words(&mut slow).await;
        assert_eq!(one["words"], text);
        assert_eq!(one["whole"], true);
    }
}

#[tokio::test]
async fn the_limit_counts_connections_when_a_window_follows_both() {
    use http_body_util::BodyExt;
    let (s, page) = window();
    let mut open = Vec::new();
    for _ in 0..20 {
        open.push(stream(&s, &page, "/v1/words?chats=1").await);
        open.push(stream(&s, &page, "/v1/changes?at=0").await);
    }
    let reply = s
        .raw(
            request(Method::GET, "/v1/words?chats=1", Some(&page.key))
                .body(Body::empty())
                .unwrap(),
        )
        .await;
    assert_eq!(reply.status(), 503);
    let bytes = reply.into_body().collect().await.unwrap().to_bytes();
    let why = serde_json::from_slice::<Value>(&bytes).unwrap();
    assert!(
        why["message"].as_str().unwrap().contains("40 connections"),
        "{why}"
    );
}

fn again(s: Server, fake: &Arc<impl TalkWith + 'static>) -> (Server, Agent) {
    let Server {
        router,
        app,
        store,
        dir,
        clock,
        ..
    } = s;
    drop((router, app));
    common::wait_for_the_last_hold(&store);
    drop(store);
    let win = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = win.key.clone();
    let s = Server::on(dir, clock.clone(), clock, |settings| {
        settings.window = Some(win);
        settings.talk_with = Some(fake.clone());
    });
    let page = Agent { key, ..s.owner() };
    (s, page)
}

async fn two_wait_after_sign_in(s: &Server, page: &Agent, fake: &Prepared) -> i64 {
    fake.signed_in(SignedIn::No);
    let chat = begin(s, page).await;
    for text in ["one", "two"] {
        s.call(page, say(chat, text)).await.ok();
    }
    let before = after_start(s, page, chat).await;
    assert_eq!(before["chat"]["state"], json!({"waits":"sign_in"}));
    assert_eq!(before["said"][0]["state"], "waits");
    assert_eq!(before["said"][1]["state"], "waits");
    fake.signed_in(SignedIn::Plan);
    assert!(fake.sent().is_empty());
    chat
}

async fn send_both_after_sign_in(which: &str) {
    let (s, page, fake) = talking();
    let chat = two_wait_after_sign_in(&s, &page, &fake).await;
    let before = page_of(&s, &page, chat).await;
    let id = Uuid::new_v4();
    let press = chats(json!({(which):{"chat":chat}}));
    let first = s.repeat(&page, id, press.clone()).await.ok();
    assert_eq!(first, before["said"][0]["id"]);
    until(|| fake.sent().len() >= 2).await;
    ended(&s, chat).await;
    assert_eq!(s.repeat(&page, id, press).await.ok(), first);
    let sent = fake.sent();
    assert_eq!(
        sent.iter().map(|s| s.words.as_str()).collect::<Vec<_>>(),
        ["one", "two"]
    );
}

#[tokio::test]
async fn go_on_after_sign_in_sends_both_waiting_messages_once_in_order() {
    send_both_after_sign_in("go_on").await;
}

#[tokio::test]
async fn ask_again_after_sign_in_sends_both_waiting_messages_once_in_order() {
    send_both_after_sign_in("ask_again").await;
}

#[tokio::test]
async fn stop_between_waiting_messages_survives_a_repeated_go_on() {
    let (s, page, fake) = talking();
    let chat = two_wait_after_sign_in(&s, &page, &fake).await;
    fake.prepare(vec![]);
    let id = Uuid::new_v4();
    let press = chats(json!({"go_on":{"chat":chat}}));
    let first = s.repeat(&page, id, press.clone()).await.ok();
    assert_eq!(fake.sent()[0].words, "one");
    s.call(&page, chats(json!({"stop":{"chat":chat}})))
        .await
        .ok();
    assert_eq!(s.repeat(&page, id, press.clone()).await.ok(), first);
    assert_eq!(fake.sent().len(), 1);
    let next = page_of(&s, &page, chat).await;
    assert_eq!(next["said"][1]["state"], "waits");
    assert_eq!(s.call(&page, press).await.ok(), next["said"][1]["id"]);
    ended(&s, chat).await;
    assert_eq!(fake.sent().len(), 2);
    assert_eq!(fake.sent()[1].words, "two");
}

#[tokio::test]
async fn a_new_send_names_and_sends_what_waits_in_order() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![]);
    s.call(&page, say(chat, "first")).await.ok();
    until(|| fake.sent().len() == 1).await;
    for text in ["second", "third"] {
        s.call(&page, say(chat, text)).await.ok();
    }
    s.call(&page, chats(json!({"stop":{"chat":chat}})))
        .await
        .ok();
    let before = page_of(&s, &page, chat).await;
    let id = Uuid::new_v4();
    let reply = s.repeat(&page, id, say(chat, "fourth")).await.ok();
    assert_eq!(
        reply["waiting"],
        json!([before["said"][2]["id"], before["said"][3]["id"]])
    );
    assert!(reply["said"].is_number());
    until(|| fake.sent().len() == 4).await;
    ended(&s, chat).await;
    assert_eq!(s.repeat(&page, id, say(chat, "fourth")).await.ok(), reply);
    assert_eq!(
        fake.sent()
            .iter()
            .map(|s| s.words.as_str())
            .collect::<Vec<_>>(),
        ["first", "second", "third", "fourth"]
    );
}

#[tokio::test]
async fn after_a_start_a_message_needs_no_open_picker() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let (s, page) = again(s, &fake);
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    assert_eq!(fake.sent().len(), 1);
    assert_eq!(fake.looks(), 2);
}

#[tokio::test]
async fn a_repeated_tune_still_has_its_reply_in_the_trash() {
    let (s, page, _) = talking();
    let chat = kept(&s);
    let id = Uuid::new_v4();
    let tune = |text: &str| chats(json!({"tune":{"chat":chat,"tuning":{},"instructions":text}}));
    drop(s.repeat(&page, id, tune("one")).await);
    assert_eq!(s.store.chat_to_run(chat).unwrap().instructions, "one");
    s.call(&page, json!({"owner":{"trash":[{"kind":"chat","id":"1"}]}}))
        .await
        .ok();
    assert_eq!(s.repeat(&page, id, tune("one")).await.ok(), Value::Null);
    let why = s.repeat(&page, id, tune("two")).await.refused(400);
    assert!(why.contains("different request"), "{why}");
}

#[tokio::test]
async fn a_repeated_tune_needs_neither_the_old_model_nor_its_settings() {
    let (s, page, fake) = talking();
    let chat = kept(&s);
    let id = Uuid::new_v4();
    let op = chats(json!({"tune":{"chat":chat,"tuning":{"effort":"high"},"instructions":"one"}}));
    drop(s.repeat(&page, id, op.clone()).await);
    let place = s.store.chat_to_run(chat).unwrap().place;
    s.store
        .chat_set_model(&owner_ctx(), chat, &place, "other")
        .unwrap();
    let (s, page) = again(s, &fake);
    assert_eq!(s.repeat(&page, id, op).await.ok(), Value::Null);
    assert_eq!(fake.looks(), 1);
    let run = s.store.chat_to_run(chat).unwrap();
    assert_eq!(run.model, "other");
    assert!(run.tuning.0.is_empty());
    assert_eq!(
        s.one::<i64>("SELECT count(*) FROM events WHERE kind='chat.tune'"),
        1
    );
}

#[tokio::test]
async fn after_a_start_tuning_needs_no_open_picker() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let (s, page) = again(s, &fake);
    s.call(
        &page,
        chats(json!({"tune":{"chat":chat,"tuning":{"effort":"low"},"instructions":"short"}})),
    )
    .await
    .ok();
    assert_eq!(fake.looks(), 2);
    assert!(fake.sent().is_empty());
}

#[tokio::test]
async fn changing_the_settings_lets_the_answer_finish() {
    for change in [
        json!({"tune":{"chat":1,"tuning":{"effort":"high"},"instructions":"short"}}),
        json!({"model":{"chat":1,"model":2}}),
    ] {
        let (s, page, fake) = talking();
        let chat = begin(&s, &page).await;
        fake.prepare(vec![]);
        s.call(&page, say(chat, "one")).await.ok();
        fake.reply(chat, Heard::Words("before".into()));
        s.call(&page, say(chat, "two")).await.ok();
        s.call(&page, chats(change)).await.ok();
        assert!(fake.ended().is_empty());
        fake.reply(chat, Heard::Words(" after".into()));
        fake.reply(chat, Heard::TurnEnded);
        until(|| fake.sent().len() == 2).await;
        ended(&s, chat).await;
        assert_eq!(fake.ended(), [chat]);
        assert_eq!(
            s.store.chat(chat, None).unwrap().said[1].words,
            "before after"
        );
    }
}

#[tokio::test]
async fn the_sender_can_attach_the_same_bytes_as_a_chat() {
    let (s, page) = window();
    let chat = kept(&s);
    let issue = s.issue("one").await;
    let sender = s.agent("agent-a").await;
    let other = s.agent("agent-b").await;
    let send = |who: &Agent| {
        s.send(
            request(Method::PUT, "/v1/blobs", Some(&who.key))
                .body(Body::from("same bytes"))
                .unwrap(),
        )
    };
    let sha = send(&page).await.ok()["sha"].clone();
    s.call(
        &page,
        chats(json!({"say":{"chat":chat,"words":"","files":[{"name":"one","sha":sha}]}})),
    )
    .await
    .ok();
    let attach = json!({"attach":{"issue":issue,"name":"two","sha":sha}});
    s.call(&s.owner(), attach.clone()).await.refused(404);
    assert_eq!(send(&sender).await.ok()["sha"], sha);
    s.call(&other, attach.clone()).await.refused(404);
    s.call(&sender, attach).await.ok();
}

/// A new version of a file is no way around that.
#[tokio::test]
async fn nobody_attaches_a_file_of_a_chat_as_a_new_version_of_another() {
    let (s, page) = window();
    let chat = kept(&s);
    let issue = s.issue("one").await;
    let send = |who: &Agent, words: &'static str| {
        s.send(
            request(Method::PUT, "/v1/blobs", Some(&who.key))
                .body(Body::from(words))
                .unwrap(),
        )
    };
    let agent = s.agent("agent-a").await;
    let first = send(&agent, "first").await.ok()["sha"].clone();
    let file = json!({"attach":{"issue":issue,"name":"two","sha":first}});
    let file = s.call(&agent, file).await.ok()["id"].clone();
    let sha = send(&page, "only in the chat").await.ok()["sha"].clone();
    s.call(
        &page,
        chats(json!({"say":{"chat":chat,"words":"","files":[{"name":"one","sha":sha}]}})),
    )
    .await
    .ok();
    let again = json!({"attach":{"issue":issue,"name":"two","sha":sha,"file":file}});
    s.call(&agent, again.clone()).await.refused(404);
    s.call(&s.owner(), again.clone()).await.refused(404);
    s.call(&page, again).await.ok();
}

#[tokio::test]
async fn a_chat_keeps_its_files_until_the_trash_is_emptied() {
    use std::os::unix::fs::symlink;
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let path = s.file("chats/1");
    fs::create_dir(path.join(".cache")).unwrap();
    fs::write(path.join(".cache/log"), "kept").unwrap();
    fs::write(path.join(".DS_Store"), "abc").unwrap();
    s.call(&page, chats(json!({"stop":{"chat":chat}})))
        .await
        .ok();
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    assert_eq!(fake.sent().len(), 1);
    s.call(&page, json!({"owner":{"trash":[{"kind":"chat","id":"1"}]}}))
        .await
        .ok();
    assert!(path.join(".cache/log").exists());
    let trash = s.call(&page, json!({"window":"trash"})).await.ok();
    assert_eq!(
        trash["items"][0]["holds"]["folder"],
        json!({"files":2,"bytes":7})
    );
    let outside = s.file("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("keep"), "safe").unwrap();
    symlink(&outside, path.join(".cache/link")).unwrap();
    s.call(&page, empties(&s.store, 1)).await.ok();
    assert!(!path.exists());
    assert_eq!(fs::read_to_string(outside.join("keep")).unwrap(), "safe");
}

#[tokio::test]
async fn the_wait_names_the_instructions_in_the_folder() {
    let (s, page, fake) = talking();
    let chat = kept(&s);
    let path = s.file("chats/1");
    fs::create_dir_all(&path).unwrap();
    fs::write(path.join("CLAUDE.md"), "stay").unwrap();
    s.call(&page, say(chat, "one")).await.ok();
    let open = after_start(&s, &page, chat).await;
    assert!(
        open["chat"]["state"]["waits"]["problem"]
            .as_str()
            .unwrap()
            .contains("CLAUDE.md")
    );
    assert!(fake.begun().is_empty());
}

#[tokio::test]
async fn a_new_message_after_our_copy_is_labelled_and_indented() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![Heard::Words("part".into()), Heard::Ended(None)]);
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    s.call(&page, say(chat, "two\r\nthree\u{2028}four"))
        .await
        .ok();
    ended(&s, chat).await;
    assert!(
        fake.sent()[1]
            .words
            .ends_with("The owner's new message:\n  two\n  three\n  four")
    );
}

#[tokio::test]
async fn an_answer_of_spaces_can_shrink_without_losing_the_stream() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let mut body = stream(&s, &page, "/v1/words?chats=1").await;
    fake.prepare(vec![Heard::Words("  ".into())]);
    s.call(&page, say(chat, "one")).await.ok();
    assert_eq!(words(&mut body).await["words"], "  ");
    fake.reply(chat, Heard::Words(" ".into()));
    fake.reply(chat, Heard::TurnEnded);
    let last = words(&mut body).await;
    assert_eq!(last["words"], "");
    assert_eq!(last["whole"], true);
    assert_eq!(next(&mut body).await["state"], "quiet");
}

#[tokio::test]
async fn taking_back_a_put_back_stops_the_chat() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    for which in ["trash", "put_back"] {
        s.call(&page, json!({"owner":{(which):[{"kind":"chat","id":"1"}]}}))
            .await
            .ok();
    }
    fake.prepare(vec![]);
    s.call(&page, say(chat, "one")).await.ok();
    until(|| !fake.sent().is_empty()).await;
    let event = s.one::<i64>("SELECT max(id) FROM events WHERE kind='chat.put_back'");
    s.call(
        &page,
        json!({"owner":{"undo":{"event":event,"anyway":null}}}),
    )
    .await
    .ok();
    assert_eq!(fake.ended(), [chat, chat]);
    assert!(!fake.sent()[0].answer.send(Heard::Words("late".into())));
}

#[tokio::test]
async fn a_quiet_chat_lets_its_account_go() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    s.call(
        &page,
        json!({"window":{"remove_account":{"account":{"program":"claude","id":null},"moves":[]}}}),
    )
    .await
    .ok();
    assert_eq!(fake.ended(), [chat]);
}

#[tokio::test]
async fn a_failed_save_is_said_once_until_a_save_works() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![]);
    s.call(&page, say(chat, "one")).await.ok();
    until(|| !fake.sent().is_empty()).await;
    let refuse = |on: bool| {
        s.store
            .with_writer(|conn| Ok(conn.pragma_update(None, "query_only", on)?))
            .unwrap()
    };
    let lines = || {
        s.lines
            .all()
            .iter()
            .filter(|l| l.contains("end of the chat"))
            .count()
    };
    for times in 1..=2 {
        refuse(true);
        for _ in 0..10 {
            s.clock.advance(501);
            fake.reply(chat, Heard::Words("a".into()));
        }
        refuse(false);
        assert_eq!(lines(), times);
        s.clock.advance(501);
        fake.reply(chat, Heard::Words("b".into()));
    }
    fake.reply(chat, Heard::TurnEnded);
    assert_eq!(
        s.store.chat(chat, None).unwrap().said[1].words,
        "aaaaaaaaaab".repeat(2)
    );
}

#[tokio::test]
async fn a_program_that_stops_its_turn_can_answer_again() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![]);
    s.call(&page, say(chat, "one")).await.ok();
    until(|| !fake.sent().is_empty()).await;
    s.call(&page, chats(json!({"stop":{"chat":chat}})))
        .await
        .ok();
    assert!(fake.ended().is_empty());
    s.call(&page, say(chat, "two")).await.ok();
    ended(&s, chat).await;
    assert_eq!(fake.begun(), [chat]);
}

#[tokio::test]
async fn the_answer_names_the_model_that_actually_answered() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![
        Heard::Started {
            their_id: "123".into(),
            model: "2".into(),
        },
        Heard::Words("one".into()),
        Heard::TurnEnded,
    ]);
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    let open = page_of(&s, &page, chat).await;
    assert_eq!(open["said"][1]["model"], "2");
    assert_eq!(open["chat"]["model"], "1");
}

#[tokio::test]
async fn a_limit_that_isnt_used_up_is_shown_and_the_answer_goes_on() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![
        Heard::Reading(LimitView {
            name: "week".into(),
            used: 12.,
            full_again: None,
            runs_out: None,
        }),
        Heard::Words("more".into()),
        Heard::TurnEnded,
    ]);
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    let open = page_of(&s, &page, chat).await;
    assert_eq!(open["said"][1]["words"], "more");
    assert_eq!(open["limit"]["used"], 12.);
}

#[test]
fn a_program_that_left_while_quiet_is_started_for_the_next_message() {
    let (s, _home) = pipe("IFS= read -r line; echo 'words fine'; echo end; exit 0");
    let chat = run(&s);
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(2)
        && s.asks(&json!({"chats":"who_works"})).ok() != json!([])
    {
        std::thread::sleep(Duration::from_millis(10));
    }
    assert_eq!(s.asks(&json!({"chats":"who_works"})).ok(), json!([]));
    s.window(&say(chat, "next")).ok();
    common::open::until("another answer", || {
        s.store
            .chat(chat, None)
            .unwrap()
            .said
            .iter()
            .filter(|m| m.words == "fine")
            .count()
            == 2
    });
}

#[test]
fn words_after_the_end_are_never_in_another_answer() {
    let (s, _home) = pipe(
        r#"
        IFS= read -r line
        printf 'words first\nend\nwords late\n'
        IFS= read -r line
        printf 'words second\nend\n'
        cat >/dev/null
    "#,
    );
    let chat = run(&s);
    let whole = || s.store.chat(chat, None).unwrap().said.last().unwrap().state == SaidState::Whole;
    common::open::until("one", whole);
    s.window(&say(chat, "next")).ok();
    common::open::until("two", whole);
    assert_eq!(
        s.store.chat(chat, None).unwrap().said.last().unwrap().words,
        "second"
    );
}

#[test]
fn an_inherited_pipe_cannot_hold_the_answer_open() {
    let (s, home) = pipe(
        r#"
        IFS= read -r line
        /usr/bin/perl -e 'use POSIX; setsid(); open(F, ">", "$ENV{HOME}/child"); print F $$; close F; sleep 4' &
        while [ ! -s "$HOME/child" ]; do sleep 0.02; done
        echo 'words part'
    "#,
    );
    let chat = run(&s);
    common::open::until("a child", || home.path().join("child").exists());
    let since = Instant::now();
    common::open::until("the end", || {
        s.store.chat(chat, None).unwrap().said[1].state == SaidState::Stopped
    });
    let took = since.elapsed();
    let child = fs::read_to_string(home.path().join("child")).unwrap();
    common::ai::is_gone(child.trim().parse().unwrap());
    assert!(took < Duration::from_secs(3), "{took:?}");
}

use nonlinear_server::talk::{Talk, TalkError, TalkWith};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};

#[derive(Default, Debug)]
struct Slow {
    crash: Arc<Crash>,
    reverse: bool,
    sign_in_at: Option<nonlinear_server::Places>,
    ignores_stop: bool,
    /// The sign-in waits until the test or a stop ends it, and never goes on by itself.
    waits_for_the_test: bool,
    stopping: Arc<AtomicBool>,
    inner: Prepared,
    account: AtomicI64,
    wait: AtomicBool,
    asking: AtomicBool,
    models_only: AtomicBool,
    hold_start: AtomicBool,
    hold_end: Arc<AtomicBool>,
    ending: Arc<AtomicBool>,
    overlap: AtomicBool,
}

impl Slow {
    fn pause(&self, stop: &AtomicBool) {
        if !self.wait.load(Ordering::SeqCst) {
            return;
        }
        self.asking.store(true, Ordering::SeqCst);
        let since = Instant::now();
        while self.wait.load(Ordering::SeqCst)
            && !stop.load(Ordering::SeqCst)
            && (self.waits_for_the_test || since.elapsed() < Duration::from_secs(6))
        {
            std::thread::sleep(Duration::from_millis(5));
        }
    }
}

impl TalkWith for Slow {
    fn models(
        &self,
        account: &nonlinear_core::Account,
        stop: &AtomicBool,
    ) -> Result<Vec<nonlinear_wire::ModelView>, TalkError> {
        if self.models_only.load(Ordering::SeqCst) {
            self.pause(stop);
        }
        let mut models = self.inner.models(account, stop)?;
        if self.reverse {
            models.reverse();
        }
        let id = self.account.load(Ordering::SeqCst);
        if id > 0 && !models.is_empty() {
            models[0].place = ChatPlace::Account {
                program: AiProgram::Claude,
                account: Some(id),
            };
        }
        Ok(models)
    }
    fn sign_in(&self, account: &nonlinear_core::Account, stop: &AtomicBool) -> Option<SignedIn> {
        self.crash.here("sign_in");
        if let Some(places) = &self.sign_in_at {
            return Some(nonlinear_server::look(places, account, stop).signed_in);
        }
        if account.id.is_none() {
            self.pause(stop);
        }
        self.inner.sign_in(account, stop)
    }
    fn start(
        &self,
        chat: i64,
        folder: &std::path::Path,
        run: &nonlinear_core::ChatToRun,
        account: Option<&nonlinear_core::Account>,
        stop: &AtomicBool,
    ) -> Result<Box<dyn Talk>, TalkError> {
        self.crash.here("start");
        let talk = self.inner.start(chat, folder, run, account, stop)?;
        if self.inner.begun().len() - self.inner.ended().len() > 1 {
            self.overlap.store(true, Ordering::SeqCst);
        }
        if self.hold_start.load(Ordering::SeqCst) && self.inner.begun().len() == 2 {
            common::open::until("letting the first start finish", || {
                !self.hold_start.load(Ordering::SeqCst)
            });
        }
        Ok(Box::new(TestTalk {
            talk,
            crash: self.crash.clone(),
            hold_end: self.hold_end.clone(),
            ending: self.ending.clone(),
            silent: self.ignores_stop.then(|| self.stopping.clone()),
        }))
    }
}

fn start_one(s: &Open) -> i64 {
    let model = s.asks(&json!({"chats":"models"})).ok()[0]["id"].clone();
    let chat = s
        .asks(&json!({"chats":{"new":{"model":model}}}))
        .ok()
        .as_i64()
        .unwrap();
    let open = json!({"chats":{"open":{"chat":chat,"before":null}}});
    common::open::until_it_answers("the first start", || {
        s.asks(&open).ok()["chat"]["state"] != "starts"
    });
    chat
}

#[test]
fn going_back_stops_the_answer_before_the_copy_and_calling_it_off_sends_only_what_waited() {
    let fake = Arc::new(Prepared::default());
    let s = Open::with(|given| given.talk_with = Some(fake.clone()));
    let chat = start_one(&s);
    let old = s.store.back_up().unwrap();
    s.clock.advance(61_000);
    fake.prepare(vec![Heard::Words("last words".into())]);
    s.window(&say(chat, "first")).ok();
    let open = json!({"chats":{"open":{"chat":chat,"before":null}}});
    common::open::until_it_answers("last words", || {
        s.asks(&open).ok()["said"][1]["words"] == "last words"
    });
    s.window(&say(chat, "next")).ok();
    let go = json!({"go_back":{"backup":old.dir}});
    s.asks(&go).ok();
    let ready = s.desk.ready_to_go_back().unwrap();
    assert_eq!(fake.ended(), [chat]);
    assert_eq!(s.asks(&open).ok()["said"][1]["state"], "stopped");
    let backup = ready.backed_up.as_ref().unwrap();
    let db = rusqlite::Connection::open(backup.dir.join("nonlinear.db")).unwrap();
    let words: String = db
        .query_row(
            "SELECT words FROM chat_said WHERE state='stopped'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(words, "last words");
    drop(db);
    s.asks(&go).refused(503);
    s.window(&say(chat, "too late")).refused(503);
    assert_eq!(s.asks(&json!({"chats":"models"})).ok(), json!([]));
    assert_eq!(fake.sent().len(), 1);
    // The Mac can still call it off after the server has answered.
    ready.give_up();
    common::open::until("the waiting message", || fake.sent().len() == 2);
    assert!(
        fake.sent()[1]
            .words
            .ends_with("The owner's new message:\n  next")
    );
    assert_eq!(fake.begun(), [chat, chat]);
}

#[test]
fn a_refused_backup_lets_a_chat_start_again() {
    let fake = Arc::new(Prepared::default());
    let s = Open::with(|given| given.talk_with = Some(fake.clone()));
    let chat = start_one(&s);
    s.asks(&json!({"go_back":{"backup":s.store.dir()}}))
        .refused(404);
    assert_eq!(fake.ended(), [chat]);
    s.window(&say(chat, "again")).ok();
    common::open::until("the message", || !fake.sent().is_empty());
    assert_eq!(fake.sent().len(), 1);
}

#[test]
fn the_window_looking_into_a_backup_reads_chats_without_asking_a_program() {
    let fake = Arc::new(Prepared::default());
    let s = Open::with(|given| given.talk_with = Some(fake.clone()));
    let chat = start_one(&s);
    s.window(&say(chat, "in the copy")).ok();
    common::open::until("an answer", || {
        s.store
            .chat(chat, None)
            .unwrap()
            .said
            .get(1)
            .is_some_and(|reply| reply.state == SaidState::Whole)
    });
    let old = s.store.back_up().unwrap();
    let before = (fake.looks(), fake.begun(), fake.sent().len());
    s.asks(&json!({"look_inside":{"backup":old.dir}})).ok();
    let copy = s.desk.windows_of_copies().pop().unwrap();
    let page = common::open::Sender::page_of(&copy);
    let list = page
        .asks(&json!({"chats":{"list":{"words":"","limit":10}}}))
        .ok();
    assert_eq!(list["chats"][0]["id"], chat);
    let open = page
        .asks(&json!({"chats":{"open":{"chat":chat,"before":null}}}))
        .ok();
    assert_eq!(open["said"][0]["words"], "in the copy");
    for op in ["models", "who_works"] {
        assert_eq!(page.asks(&json!({"chats":op})).ok(), json!([]));
    }
    page.call(&say(chat, "more")).refused(403);
    assert_eq!((fake.looks(), fake.begun(), fake.sent().len()), before);
}

#[test]
fn before_going_back_counts_messages_in_live_chats_separately() {
    let fake = Arc::new(Prepared::default());
    let s = Open::with(|given| given.talk_with = Some(fake.clone()));
    let chat = start_one(&s);
    let old = s.store.back_up().unwrap();
    fake.prepare(vec![]);
    s.window(&say(chat, "first")).ok();
    s.window(&say(chat, "waiting")).ok();
    let what = json!({"before_going_back":{"backup":old.dir}});
    let counted = s.asks(&what).ok()["since"]["counted"].clone();
    assert_eq!(counted["chat_messages"], 2);
    assert_eq!(counted["others"], 0);
    s.window(&json!({"owner":{"trash":[{"kind":"chat","id":chat.to_string()}]}}))
        .ok();
    let counted = s.asks(&what).ok()["since"]["counted"].clone();
    assert_eq!(counted["chat_messages"], 0);
    assert_eq!(counted["others"], 3);
}

fn send_without_waiting(s: &Open, op: &Value) -> std::net::TcpStream {
    use std::io::Write;
    let mut stream = s.connect();
    let body = s.call_as_json(op);
    let head = s.head(
        "POST /v1/call",
        &[
            ("Authorization", &format!("Bearer {}", s.key)),
            ("Content-Length", &body.len().to_string()),
        ],
    );
    stream.write_all(head.as_bytes()).unwrap();
    stream.write_all(&body).unwrap();
    stream
}

#[tokio::test]
async fn new_and_say_are_saved_once_while_sign_in_is_still_waiting() {
    let (s, page, slow) = with_slow(1);
    let model = s.call(&page, chats(json!("models"))).await.ok()[0]["id"].clone();
    slow.wait.store(true, Ordering::SeqCst);
    let new = chats(json!({"new":{"model":model,"tuning":{"effort":"high"}}}));
    let new_id = Uuid::new_v4();
    let chat = s
        .repeat(&page, new_id, new.clone())
        .await
        .ok()
        .as_i64()
        .unwrap();
    until(|| slow.asking.load(Ordering::SeqCst)).await;
    assert_eq!(
        s.store.chat_to_run(chat).unwrap().tuning.0["effort"],
        "high"
    );
    assert_eq!(s.repeat(&page, new_id, new).await.ok(), chat);
    assert!(slow.inner.begun().is_empty());
    s.call(&page, chats(json!({"stop":{"chat":chat}})))
        .await
        .ok();
    slow.asking.store(false, Ordering::SeqCst);
    let send = say(chat, "once");
    let id = Uuid::new_v4();
    let receipt = s.repeat(&page, id, send.clone()).await.ok();
    until(|| slow.asking.load(Ordering::SeqCst)).await;
    assert_eq!(s.repeat(&page, id, send).await.ok(), receipt);
    let open = page_of(&s, &page, chat).await;
    assert_eq!(open["chat"]["state"], "starts");
    assert_eq!(open["said"].as_array().unwrap().len(), 1);
    assert_eq!(open["said"][0]["state"], "waits");
    assert!(slow.inner.sent().is_empty());
    slow.wait.store(false, Ordering::SeqCst);
    ended(&s, chat).await;
    assert_eq!(slow.inner.sent().len(), 1);
    assert_eq!(slow.inner.sent()[0].words, "once");
}

#[test]
fn a_slow_sign_in_holds_up_neither_another_answer_nor_a_stop() {
    let slow = Arc::new(Slow::default());
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    slow.inner.prepare(vec![]);
    let one = run(&s);
    let two = start_one(&s);
    s.asks(&json!({"chats":{"stop":{"chat":two}}})).ok();
    slow.wait.store(true, Ordering::SeqCst);
    let pending = send_without_waiting(&s, &say(two, "two"));
    common::open::until("asking", || slow.asking.load(Ordering::SeqCst));
    let start = Instant::now();
    slow.inner.reply(one, Heard::Words("fast".into()));
    let page = s
        .asks(&json!({"chats":{"open":{"chat":one,"before":null}}}))
        .ok();
    let took = start.elapsed();
    let start = Instant::now();
    s.asks(&json!({"chats":{"stop":{"chat":two}}})).ok();
    let stopped = start.elapsed();
    slow.wait.store(false, Ordering::SeqCst);
    assert!(took < Duration::from_millis(500), "{took:?}");
    assert_eq!(page["said"][1]["words"], "fast");
    assert!(stopped < Duration::from_secs(1));
    // Let the lookup return. A late start can still send the message then.
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    assert_eq!(slow.inner.sent().len(), 1);
    assert_eq!(
        s.store.chat(two, None).unwrap().said[0].state,
        SaidState::Waits
    );
}

#[test]
fn looking_for_models_holds_no_chat_up() {
    let slow = Arc::new(Slow::default());
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    slow.models_only.store(true, Ordering::SeqCst);
    slow.wait.store(true, Ordering::SeqCst);
    let _pending = send_without_waiting(&s, &chats(json!("models")));
    common::open::until("asking", || slow.asking.load(Ordering::SeqCst));
    let start = Instant::now();
    s.asks(&json!({"chats":"who_works"})).ok();
    slow.wait.store(false, Ordering::SeqCst);
    assert!(start.elapsed() < Duration::from_millis(500));
}

#[test]
fn no_program_outlives_the_server_while_another_sign_in_waits() {
    let home = tempfile::TempDir::new().unwrap();
    let path = home.path().join("chat-stand-in");
    stand_in(
        &path,
        r#"IFS= read -r line; : > "$HOME/pid"; sleep 0.25; echo $$ > "$HOME/pid"; echo 'words part'; sleep 20"#,
    );
    let slow = Arc::new(Slow {
        inner: Prepared::program(home.path(), &path),
        ..Slow::default()
    });
    let mut s = Open::with(|given| {
        given.talk_with = Some(slow.clone());
        given.grace = Duration::from_millis(600);
    });
    let chat = run(&s);
    common::open::until("the program's whole number", || {
        fs::read_to_string(home.path().join("pid")).is_ok_and(|line| line.ends_with('\n'))
    });
    common::open::until("the first words", || {
        s.store.chat(chat, None).unwrap().said[1].words == "part"
    });
    let pid = fs::read_to_string(home.path().join("pid"))
        .unwrap()
        .trim()
        .parse()
        .unwrap();
    let two = start_one(&s);
    s.asks(&json!({"chats":{"stop":{"chat":two}}})).ok();
    slow.wait.store(true, Ordering::SeqCst);
    let _pending = send_without_waiting(&s, &say(two, "two"));
    common::open::until("asking", || slow.asking.load(Ordering::SeqCst));
    let took = s.stop();
    let gone = rustix::process::test_kill_process(rustix::process::Pid::from_raw(pid).unwrap())
        == Err(rustix::io::Errno::SRCH);
    slow.wait.store(false, Ordering::SeqCst);
    common::ai::is_gone(pid);
    assert!(gone, "a program stayed after {took:?}");
    let answer = &s.store.chat(chat, None).unwrap().said[1];
    assert_eq!(answer.words, "part");
    assert_eq!(answer.state, SaidState::Stopped);
}

#[test]
fn a_slow_sign_in_lets_its_account_go_and_another_chat_start() {
    let slow = Arc::new(Slow::default());
    let dir = tempfile::TempDir::new().unwrap();
    let places = common::ai::places(dir.path());
    let s = Open::on(dir, CopyKind::Test, |given| {
        given.talk_with = Some(slow.clone());
        given.places = Some(places);
    });
    let program = AiProgram::Claude;
    // Both accounts use plans. Only the usual sign-in takes time.
    let id = common::ai::add(&s, "second", program.word(), false);
    slow.account.store(id, Ordering::SeqCst);
    let new = |account, model: &str| {
        s.store
            .chat_new(
                &owner_ctx(),
                &NewChat {
                    place: ChatPlace::Account { program, account },
                    model: model.into(),
                },
            )
            .unwrap()
    };
    let first = new(None, "2");
    let second = new(Some(id), "1");
    slow.wait.store(true, Ordering::SeqCst);
    let pending = send_without_waiting(&s, &say(first, "one"));
    common::open::until("asking", || slow.asking.load(Ordering::SeqCst));
    let since = Instant::now();
    let take_off = send_without_waiting(
        &s,
        &json!({"window":{"remove_account":{"account":{"program":program,"id":null},"moves":[]}}}),
    );
    s.window(&say(second, "two")).ok();
    common::open::until("the other message", || !slow.inner.sent().is_empty());
    let sent = since.elapsed();
    let left = common::open::got(&mut std::io::BufReader::new(take_off)).0;
    let took = since.elapsed();
    let messages = slow.inner.sent();
    slow.wait.store(false, Ordering::SeqCst);
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    assert!(
        took < Duration::from_secs(2),
        "send took {sent:?}, both took {took:?}"
    );
    left.ok();
    assert_eq!(messages.len(), 1);
    assert_eq!(messages[0].words, "two");
    assert_eq!(slow.inner.begun(), [second]);
    assert_eq!(
        s.store.chat(first, None).unwrap().said[0].state,
        SaidState::Waits
    );
}

#[test]
fn a_sign_in_finishes_writing_before_its_folder_goes_to_the_trash() {
    let (s, slow, id, folder) = checking_sign_in();
    let other = common::ai::add(&s, "third", AiProgram::Claude.word(), true);
    let pending = check_in_chat(&s);
    // A second check of the same account crashes while the first is still at it.
    slow.crash.once("sign_in");
    start_one(&s);
    let take_off = send_without_waiting(&s, &json!({"window":take_off_account(id)}));
    common::open::until("the list to change", || {
        s.store.accounts().unwrap().iter().all(|a| a.id != Some(id))
    });
    // A different folder can go while this one is still in use.
    assert_eq!(s.asks(&take_off_account(other)).ok()["left"], Value::Null);
    fs::write(s.dir.path().join("home/go"), "").unwrap();
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    let left = common::open::got(&mut std::io::BufReader::new(take_off))
        .0
        .ok();
    assert_eq!(left["left"], Value::Null, "{left}");
    assert!(!folder.exists(), "the sign-in made its folder again");
    assert!(last_in_trash(&s, &folder));
    assert!(slow.inner.begun().is_empty());
}

fn last_in_trash(s: &Open, folder: &std::path::Path) -> bool {
    let moved = s.dir.path().join("trash").join(folder.file_name().unwrap());
    moved.join("last").is_file()
}

fn take_off_account(id: i64) -> Value {
    json!({"remove_account":{"account":{"program":AiProgram::Claude,"id":id},"moves":[]}})
}

fn checking_sign_in() -> (Open, Arc<Slow>, i64, std::path::PathBuf) {
    let dir = tempfile::TempDir::new().unwrap();
    let mut places = common::ai::places(dir.path());
    let slow = Arc::new(Slow {
        sign_in_at: Some(places.clone()),
        ..Slow::default()
    });
    // Give the stand-in longer than the server waits for it.
    places.patience = Duration::from_secs(2);
    let s = Open::on(dir, CopyKind::Test, |given| {
        given.talk_with = Some(slow.clone());
        given.places = Some(places);
    });
    s.desk.prepare(nonlinear_server::Answers {
        trash: Some(s.dir.path().join("trash")),
        ..Default::default()
    });
    fs::create_dir_all(s.dir.path().join("home/.local/bin")).unwrap();
    let program = AiProgram::Claude.word();
    common::ai::program(
        &s,
        program,
        &format!(
            r#"
        own="$CLAUDE_CONFIG_DIR"
        if [ "$2" = logout ]; then touch "$own/out"; exit 0; fi
        if [ -e "$own/out" ]; then echo '{{"loggedIn": false}}'; exit 1; fi
        touch "$HOME/asking"
        while [ ! -e "$HOME/go" ]; do sleep 0.05; done
        mkdir -p "$own"
        touch "$own/last"
        {}
    "#,
            common::ai::PLAN
        ),
    );
    let id = common::ai::add(&s, "second", program, false);
    slow.account.store(id, Ordering::SeqCst);
    let account = s
        .store
        .accounts()
        .unwrap()
        .into_iter()
        .find(|a| a.id == Some(id))
        .unwrap();
    let folder = common::ai::places(s.dir.path())
        .accounts
        .join(account.folder.unwrap());
    (s, slow, id, folder)
}

fn check_in_chat(s: &Open) -> std::net::TcpStream {
    let model = s.asks(&json!({"chats":"models"})).ok()[0]["id"].clone();
    let pending = send_without_waiting(s, &chats(json!({"new":{"model":model}})));
    common::open::until("the sign-in", || s.dir.path().join("home/asking").exists());
    pending
}

#[test]
fn a_sign_in_that_never_answers_leaves_the_folder_for_the_next_start() {
    let (s, slow, id, folder) = checking_sign_in();
    let pending = check_in_chat(&s);
    let since = Instant::now();
    let answer = s.asks(&take_off_account(id)).ok();
    let took = since.elapsed();
    fs::write(s.dir.path().join("home/go"), "").unwrap();
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    assert!(took < Duration::from_secs(10), "{took:?}");
    let left = answer["left"].as_str().unwrap();
    assert!(
        left.contains("sign-in") && left.contains("Restart"),
        "{left}"
    );
    assert!(left.contains(folder.file_name().unwrap().to_str().unwrap()));
    common::open::until("the last write", || folder.join("last").exists());
    assert!(s.store.removed_accounts().unwrap()[0].left.is_some());
    assert!(slow.inner.begun().is_empty());

    let desk = s.desk.clone();
    let places = common::ai::places(s.dir.path());
    let s = Open::at(
        s.leave(),
        "data",
        CopyKind::Test,
        desk.clone(),
        desk,
        |given| {
            given.places = Some(places);
        },
    );
    common::open::until("the folder to go on the next start", || {
        last_in_trash(&s, &folder)
    });
    assert!(!folder.exists());
}

#[test]
fn starting_a_chat_is_no_removal_on_the_accounts_page() {
    let slow = Arc::new(Slow::default());
    let dir = tempfile::TempDir::new().unwrap();
    let places = common::window_ops::places(dir.path());
    let s = Open::on(dir, CopyKind::Test, |given| {
        given.talk_with = Some(slow.clone());
        given.places = Some(places);
    });
    fs::create_dir_all(s.dir.path().join("home/.local/bin")).unwrap();
    common::ai::program(&s, "claude", common::ai::PLAN);
    let id = common::ai::add(&s, "second", "claude", false);
    slow.account.store(id, Ordering::SeqCst);
    let chat = start_one(&s);
    s.asks(&json!({"chats":{"stop":{"chat":chat}}})).ok();
    slow.inner.prepare(vec![]);
    slow.hold_start.store(true, Ordering::SeqCst);
    let pending = send_without_waiting(&s, &say(chat, "one"));
    common::open::until("a start", || slow.inner.begun().len() == 2);
    let accounts = s.asks(&json!("accounts")).ok();
    // Taking the same account off must wait for the start, then see the answer.
    let take_off = send_without_waiting(
        &s,
        &json!({"window":{"remove_account":{"account":{"program":"claude","id":id},"moves":[]}}}),
    );
    slow.hold_start.store(false, Ordering::SeqCst);
    assert_eq!(accounts["going"], Value::Null);
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    let refused = common::open::got(&mut std::io::BufReader::new(take_off))
        .0
        .refused(400);
    assert!(refused.starts_with("Stop "), "{refused}");
    assert_eq!(s.asks(&json!({"chats":"who_works"})).ok(), json!([chat]));
}

#[test]
fn a_busy_writer_leaves_the_list_of_chats_free() {
    let fake = Arc::new(Prepared::default());
    let s = Open::with(|given| given.talk_with = Some(fake.clone()));
    let chat = start_one(&s);
    let (hold, held) = std::sync::mpsc::channel();
    let (release, wait) = std::sync::mpsc::channel();
    let store = s.store.clone();
    let writer = std::thread::spawn(move || {
        store
            .with_writer(|_| {
                hold.send(()).unwrap();
                wait.recv_timeout(Duration::from_secs(10)).unwrap();
                Ok(())
            })
            .unwrap()
    });
    held.recv().unwrap();
    let _pending = send_without_waiting(&s, &say(chat, "begin"));
    // Give the write time to reach the server. The list must return while it still waits.
    std::thread::sleep(Duration::from_millis(100));
    s.asks(&json!({"chats":{"list":{"words":"","limit":0}}}))
        .ok();
    release.send(()).unwrap();
    writer.join().unwrap();
}

#[tokio::test]
async fn a_word_from_the_previous_turn_cannot_join_the_next() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    s.call(&page, say(chat, "one")).await.ok();
    ended(&s, chat).await;
    fake.prepare(vec![]);
    s.call(&page, say(chat, "two")).await.ok();
    until(|| fake.sent().len() == 2).await;
    assert!(!fake.sent()[0].answer.send(Heard::Words("old".into())));
    fake.reply(chat, Heard::Words("new".into()));
    fake.reply(chat, Heard::TurnEnded);
    assert_eq!(
        s.store.chat(chat, None).unwrap().said.last().unwrap().words,
        "new"
    );
}

#[tokio::test]
async fn an_answer_too_long_ends_here_even_before_the_next_save() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![]);
    s.call(&page, say(chat, "one")).await.ok();
    fake.reply(chat, Heard::Words("a".into()));
    assert!(
        !fake.sent()[0]
            .answer
            .send(Heard::Words("x".repeat(nonlinear_wire::MAX_TEXT)))
    );
    let answer = s.store.chat(chat, None).unwrap().said.pop().unwrap();
    assert_eq!(answer.words.len(), nonlinear_wire::MAX_TEXT);
    assert!(matches!(answer.state, SaidState::Failed(_)));
}

#[tokio::test]
async fn a_link_cannot_be_a_chat_folder_even_if_it_is_empty() {
    let (s, page, fake) = talking();
    let chat = kept(&s);
    let outside = tempfile::TempDir::new().unwrap();
    fs::create_dir_all(s.file("chats")).unwrap();
    std::os::unix::fs::symlink(outside.path(), s.file("chats/1")).unwrap();
    s.call(&page, say(chat, "one")).await.ok();
    assert!(fake.begun().is_empty());
}

#[tokio::test]
async fn a_used_up_plan_keeps_the_next_message_until_a_press() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    fake.prepare(vec![]);
    s.call(&page, say(chat, "one")).await.ok();
    until(|| fake.sent().len() == 1).await;
    s.call(&page, say(chat, "two")).await.ok();
    fake.reply(
        chat,
        Heard::Limit(LimitView {
            name: "week".into(),
            used: 100.,
            full_again: None,
            runs_out: None,
        }),
    );
    assert_eq!(fake.sent().len(), 1);
    assert_eq!(
        s.store.chat(chat, None).unwrap().said.last().unwrap().state,
        SaidState::Waits
    );
}

#[tokio::test]
async fn an_unreadable_store_ends_the_words_with_a_line_in_the_log() {
    use http_body_util::BodyExt;
    let (s, page) = window();
    let mut body = stream(&s, &page, "/v1/words?chats=1").await;
    s.store
        .with_reader(|conn| {
            conn.pragma_update(None, "query_only", false)?;
            Ok(conn.execute_batch("CREATE TEMP TABLE chat_said(x)")?)
        })
        .unwrap();
    assert!(body.frame().await.is_none());
    assert!(
        s.lines
            .all()
            .join(" ")
            .contains("telling the window the chat words failed")
    );
}

#[test]
fn ask_again_while_starting_never_repeats_the_message_behind_it() {
    let slow = Arc::new(Slow::default());
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    let chat = run(&s);
    common::open::until("the answer", || {
        s.store.chat(chat, None).unwrap().said[1].state == SaidState::Whole
    });
    s.asks(&json!({"chats":{"stop":{"chat":chat}}})).ok();
    slow.wait.store(true, Ordering::SeqCst);
    let _pending = send_without_waiting(&s, &chats(json!({"ask_again":{"chat":chat}})));
    common::open::until("asking", || slow.asking.load(Ordering::SeqCst));
    s.window(&say(chat, "later")).ok();
    slow.wait.store(false, Ordering::SeqCst);
    common::open::until("both answers", || slow.inner.sent().len() == 3);
    let sent = slow.inner.sent();
    assert!(sent[1].words.ends_with("private words"));
    assert_eq!(sent[2].words, "later");
}

#[tokio::test]
async fn all_programs_end_before_waiting_for_a_last_save() {
    let (s, page, fake) = talking();
    for _ in 0..2 {
        let chat = begin(&s, &page).await;
        fake.prepare(vec![]);
        s.call(&page, say(chat, "begin")).await.ok();
    }
    until(|| fake.sent().len() == 2).await;
    let app = s.app.clone();
    let (stopping, ended) = s
        .store
        .with_writer(|_| {
            let stopping = std::thread::spawn(move || app.stop_chats());
            let start = Instant::now();
            while fake.ended().len() < 2 && start.elapsed() < Duration::from_millis(500) {
                std::thread::sleep(Duration::from_millis(5));
            }
            Ok((stopping, fake.ended()))
        })
        .unwrap();
    stopping.join().unwrap().unwrap();
    assert_eq!(ended, [1, 2]);
}

#[tokio::test]
async fn a_window_that_saw_all_the_spaces_also_sees_the_empty_answer() {
    let (s, page, fake) = talking();
    let chat = begin(&s, &page).await;
    let mut body = stream(&s, &page, "/v1/words?chats=1").await;
    fake.prepare(vec![Heard::Words("  ".into())]);
    s.call(&page, say(chat, "one")).await.ok();
    assert_eq!(words(&mut body).await["words"], "  ");
    fake.reply(chat, Heard::TurnEnded);
    let last = next(&mut body).await;
    assert_eq!(last["words"], "");
    assert_eq!(last["whole"], true);
}

#[derive(Default, Debug)]
struct Crash(std::sync::Mutex<Option<&'static str>>);

impl Crash {
    fn once(&self, at: &'static str) {
        *self.0.lock().unwrap() = Some(at);
    }

    fn here(&self, at: &str) {
        let crash = self.0.lock().unwrap().take_if(|which| *which == at);
        assert!(crash.is_none(), "a crash in {at}");
    }
}

struct TestTalk {
    talk: Box<dyn Talk>,
    crash: Arc<Crash>,
    hold_end: Arc<AtomicBool>,
    ending: Arc<AtomicBool>,
    silent: Option<Arc<AtomicBool>>,
}

impl Talk for TestTalk {
    fn say(&mut self, words: &nonlinear_server::talk::Said) -> Result<(), TalkError> {
        self.crash.here("say");
        self.talk.say(words)
    }
    fn stop_turn(&mut self) -> Result<(), TalkError> {
        if let Some(stopping) = &self.silent {
            stopping.store(true, Ordering::SeqCst);
            Ok(())
        } else {
            self.talk.stop_turn()
        }
    }
    fn has_ended(&self) -> bool {
        self.crash.here("clock");
        self.talk.has_ended()
    }
    fn end(self: Box<Self>) {
        self.ending.store(true, Ordering::SeqCst);
        common::open::until("letting the program end", || {
            !self.hold_end.load(Ordering::SeqCst)
        });
        if self.silent.is_some() {
            std::thread::sleep(Duration::from_millis(180));
        }
        self.talk.end();
        self.crash.here("end");
    }
}

fn with_slow(places: usize) -> (Server, Agent, Arc<Slow>) {
    let slow = Arc::new(Slow::default());
    let win = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = win.key.clone();
    let s = Server::with(|settings| {
        settings.window = Some(win);
        settings.talk_with = Some(slow.clone());
        settings.chats_at_once = places;
    });
    let page = Agent { key, ..s.owner() };
    (s, page, slow)
}

async fn crash_while_sending(at: &'static str, waiting: bool) {
    let (s, page, slow) = with_slow(1);
    let chat = begin(&s, &page).await;
    let stop = chats(json!({"stop":{"chat":chat}}));
    if waiting {
        slow.inner.prepare(vec![]);
        s.call(&page, say(chat, "first")).await.ok();
        until(|| slow.inner.sent().len() == 1).await;
        if at == "start" {
            s.call(
                &page,
                chats(json!({"tune":{"chat":chat,"tuning":{},"instructions":"new"}})),
            )
            .await
            .ok();
        }
        s.call(&page, say(chat, "kept")).await.ok();
        slow.crash.once(at);
        slow.inner.reply(chat, Heard::TurnEnded);
    } else {
        if at == "start" {
            s.call(&page, stop).await.ok();
        }
        slow.crash.once(at);
        s.call(&page, say(chat, "kept")).await.ok();
    }
    until(|| slow.crash.0.lock().unwrap().is_none()).await;
    let failed = "The program couldn't finish its reply";
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let open = page_of(&s, &page, chat).await;
            if open["chat"]["state"]["waits"]["problem"]
                .as_str()
                .is_some_and(|why| why.starts_with(failed))
            {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    })
    .await
    .unwrap();
    if at == "say" {
        ended(&s, chat).await;
    }
    let said = s.store.chat(chat, None).unwrap().said;
    assert!(said.iter().any(|one| one.words == "kept"));
    if at == "say" {
        assert!(
            matches!(&said.last().unwrap().state, SaidState::Failed(why) if why.starts_with(failed))
        );
    } else {
        assert_eq!(said.last().unwrap().state, SaidState::Waits);
    }
    assert_eq!(slow.inner.begun().len(), slow.inner.ended().len());
    // A new press can use the place, then a waiting message can go by itself.
    slow.inner.prepare(vec![]);
    let before = slow.inner.sent().len();
    s.call(&page, chats(json!({"go_on":{"chat":chat}})))
        .await
        .ok();
    until(|| slow.inner.sent().len() == before + 1).await;
    s.call(&page, say(chat, "last")).await.ok();
    slow.inner.reply(chat, Heard::TurnEnded);
    ended(&s, chat).await;
    assert_eq!(slow.inner.sent().last().unwrap().words, "last");
}

#[tokio::test]
async fn a_crash_in_start_on_a_press_keeps_the_message() {
    crash_while_sending("start", false).await;
}

#[tokio::test]
async fn a_crash_in_say_on_a_press_ends_the_answer() {
    crash_while_sending("say", false).await;
}

#[tokio::test]
async fn a_crash_in_start_on_the_queue_keeps_the_message() {
    crash_while_sending("start", true).await;
}

#[tokio::test]
async fn a_crash_in_say_on_the_queue_ends_the_answer() {
    crash_while_sending("say", true).await;
}

#[tokio::test]
async fn a_crash_in_end_on_a_press_gives_the_place_back() {
    let (s, page, slow) = with_slow(1);
    let chat = begin(&s, &page).await;
    slow.inner.prepare(vec![]);
    s.call(&page, say(chat, "first")).await.ok();
    until(|| slow.inner.sent().len() == 1).await;
    s.call(
        &page,
        chats(json!({"tune":{"chat":chat,"tuning":{},"instructions":"next"}})),
    )
    .await
    .ok();
    slow.crash.once("end");
    s.call(&page, chats(json!({"stop":{"chat":chat}})))
        .await
        .ok();
    let said = s.store.chat(chat, None).unwrap().said;
    assert!(
        matches!(&said[1].state, SaidState::Failed(why) if why.starts_with("The program couldn't finish its reply"))
    );
    let next = begin(&s, &page).await;
    assert_eq!(slow.inner.begun(), [chat, next]);
}

#[tokio::test]
async fn a_crash_in_end_on_the_queue_leaves_the_next_chat_its_place() {
    let (s, page, slow) = with_slow(1);
    let chat = begin(&s, &page).await;
    slow.inner.prepare(vec![]);
    s.call(&page, say(chat, "first")).await.ok();
    until(|| slow.inner.sent().len() == 1).await;
    let next = begin(&s, &page).await;
    s.call(&page, say(next, "second")).await.ok();
    slow.crash.once("end");
    slow.inner.reply(chat, Heard::TurnEnded);
    ended(&s, next).await;
    assert_eq!(slow.inner.sent().len(), 2);
    assert_eq!(slow.inner.ended(), [chat]);
    begin(&s, &page).await;
    assert_eq!(slow.inner.ended(), [chat, next]);
}

#[tokio::test]
async fn a_crash_in_one_round_of_the_clock_leaves_it_ticking() {
    let (s, page, slow) = with_slow(1);
    let chat = begin(&s, &page).await;
    slow.crash.once("clock");
    until(|| slow.crash.0.lock().unwrap().is_none()).await;
    s.clock.advance(600_000);
    until(|| slow.inner.ended() == [chat]).await;
}

#[test]
fn a_quiet_program_keeps_its_account_until_it_has_ended() {
    let (s, slow, id, folder) = checking_sign_in();
    fs::write(s.dir.path().join("home/go"), "").unwrap();
    let chat = start_one(&s);
    slow.hold_end.store(true, Ordering::SeqCst);
    s.clock.advance(600_000);
    common::open::until("the idle program to start ending", || {
        slow.ending.load(Ordering::SeqCst)
    });
    let remove = take_off_account(id);
    let since = Instant::now();
    let result = s.asks(&remove);
    let took = since.elapsed();
    let still_there =
        folder.exists() && s.store.accounts().unwrap().iter().any(|a| a.id == Some(id));
    slow.hold_end.store(false, Ordering::SeqCst);
    common::open::until("the program to end", || slow.inner.ended() == [chat]);
    assert!(
        still_there,
        "the account went while the program could still write"
    );
    assert!(
        (Duration::from_secs(1)..Duration::from_secs(10)).contains(&took),
        "{took:?}"
    );
    assert!(result.refused(400).contains("try again"));
    assert_eq!(s.asks(&remove).ok()["left"], Value::Null);
    assert!(last_in_trash(&s, &folder));
}

#[test]
fn the_clock_saves_another_answer_while_an_idle_program_is_ending() {
    let slow = Arc::new(Slow::default());
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    let quiet = start_one(&s);
    slow.inner.prepare(vec![]);
    let other = run(&s);
    slow.hold_end.store(true, Ordering::SeqCst);
    s.clock.advance(600_000);
    common::open::until("the idle program to start ending", || {
        slow.ending.load(Ordering::SeqCst)
    });
    slow.inner.reply(other, Heard::Words("one ".into()));
    slow.inner.reply(other, Heard::Words("two".into()));
    let saved = || {
        common::one::<bool>(
            &s.store,
            "SELECT EXISTS(SELECT 1 FROM chat_said WHERE words='one two')",
        )
    };
    let since = Instant::now();
    common::open::until("the clock to save", || {
        saved() || since.elapsed() >= Duration::from_secs(2)
    });
    let while_ending = saved();
    slow.hold_end.store(false, Ordering::SeqCst);
    common::open::until("the idle program to end", || slow.inner.ended() == [quiet]);
    assert!(while_ending, "the last words waited for the idle program");
}

#[test]
fn the_clock_saves_another_answer_while_a_stopped_program_is_ending() {
    let slow = Arc::new(Slow {
        ignores_stop: true,
        ..Slow::default()
    });
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    slow.inner.prepare(vec![]);
    let first = run(&s);
    slow.inner.prepare(vec![]);
    let other = run(&s);
    slow.hold_end.store(true, Ordering::SeqCst);
    let pending = send_without_waiting(&s, &chats(json!({"stop":{"chat":first}})));
    common::open::until("a stop", || slow.stopping.load(Ordering::SeqCst));
    slow.inner.reply(first, Heard::Ended(None));
    slow.inner.reply(other, Heard::Words("one ".into()));
    slow.inner.reply(other, Heard::Words("two".into()));
    let saved = || s.store.chat(other, None).unwrap().said[1].words == "one two";
    let since = Instant::now();
    common::open::until("the clock to save", || {
        saved() || since.elapsed() >= Duration::from_secs(2)
    });
    let while_ending = saved();
    slow.hold_end.store(false, Ordering::SeqCst);
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    assert!(while_ending, "the last words waited for the other program");
}

#[test]
fn a_stop_takes_no_more_words_after_the_turn_ends() {
    let slow = Arc::new(Slow {
        ignores_stop: true,
        ..Slow::default()
    });
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    slow.inner.prepare(vec![]);
    let chat = run(&s);
    // The change makes the program end even if it answers Stop.
    s.asks(&json!({"chats":{"tune":{"chat":chat,"tuning":{},"instructions":"new"}}}))
        .ok();
    slow.hold_end.store(true, Ordering::SeqCst);
    let pending = send_without_waiting(&s, &chats(json!({"stop":{"chat":chat}})));
    common::open::until("a stop", || slow.stopping.load(Ordering::SeqCst));
    slow.inner.reply(chat, Heard::Words("last".into()));
    slow.inner.reply(chat, Heard::TurnEnded);
    slow.inner.reply(chat, Heard::Words("too late".into()));
    slow.hold_end.store(false, Ordering::SeqCst);
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    assert_eq!(s.store.chat(chat, None).unwrap().said[1].words, "last");
}

#[test]
fn words_before_the_stop_acknowledgement_stay_with_the_answer() {
    let slow = Arc::new(Slow {
        ignores_stop: true,
        ..Slow::default()
    });
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    slow.inner.prepare(vec![]);
    let chat = run(&s);
    slow.inner.reply(chat, Heard::Words("first".into()));
    let pending = send_without_waiting(&s, &chats(json!({"stop":{"chat":chat}})));
    common::open::until("a stop", || slow.stopping.load(Ordering::SeqCst));
    slow.inner.reply(chat, Heard::Words(" and ".into()));
    slow.inner.reply(chat, Heard::Words("last".into()));
    slow.inner.reply(chat, Heard::TurnEnded);
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    assert!(slow.inner.ended().is_empty());
    let said = s.store.chat(chat, None).unwrap().said;
    assert_eq!(said[1].state, SaidState::Stopped);
    assert_eq!(said[1].words, "first and last");
}

#[test]
fn a_program_that_ignores_stop_ends_and_its_words_are_saved() {
    let slow = Arc::new(Slow {
        ignores_stop: true,
        ..Slow::default()
    });
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    slow.inner.prepare(vec![]);
    let chat = run(&s);
    slow.inner.reply(chat, Heard::Words("part".into()));
    let start = Instant::now();
    let pending = send_without_waiting(&s, &chats(json!({"stop":{"chat":chat}})));
    common::open::until("a stop", || slow.stopping.load(Ordering::SeqCst));
    slow.inner.reply(chat, Heard::Words(" two".into()));
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    let took = start.elapsed();
    assert!(
        took >= Duration::from_millis(500) && took < Duration::from_secs(5),
        "{took:?}"
    );
    assert_eq!(slow.inner.ended(), [chat]);
    assert_eq!(s.store.chat(chat, None).unwrap().said[1].words, "part two");
    assert_eq!(
        s.store.chat(chat, None).unwrap().said[1].state,
        SaidState::Stopped
    );
}

#[test]
fn an_account_cannot_go_while_its_chat_is_still_stopping() {
    let slow = Arc::new(Slow {
        ignores_stop: true,
        ..Slow::default()
    });
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    slow.inner.prepare(vec![]);
    let chat = run(&s);
    let _pending = send_without_waiting(&s, &chats(json!({"stop":{"chat":chat}})));
    common::open::until("a stop", || slow.stopping.load(Ordering::SeqCst));
    std::thread::scope(|threads| {
        threads.spawn(|| {
            std::thread::sleep(Duration::from_millis(200));
            slow.inner.reply(chat, Heard::TurnEnded);
        });
        s.asks(&json!({"remove_account":{"account":{"program":"claude","id":null},"moves":[]}}))
            .ok();
    });
    common::open::until("stopped", || {
        s.store.chat(chat, None).unwrap().said[1].state == SaidState::Stopped
    });
    assert_eq!(slow.inner.ended(), [chat]);
    assert_eq!(s.asks(&json!({"chats":"who_works"})).ok(), json!([]));
}

#[tokio::test]
async fn a_rules_folder_must_be_empty_and_never_a_link() {
    for link in [false, true] {
        let (s, page, fake) = talking();
        let chat = kept(&s);
        let dir = s.file("chats/1/.claude");
        let rules = dir.join("rules");
        fs::create_dir_all(&dir).unwrap();
        if link {
            let outside = s.file("outside");
            fs::create_dir(&outside).unwrap();
            std::os::unix::fs::symlink(&outside, &rules).unwrap();
        } else {
            fs::create_dir(&rules).unwrap();
            fs::write(rules.join("one.md"), "instructions").unwrap();
        }
        s.call(&page, say(chat, "one")).await.ok();
        assert!(fake.begun().is_empty());
        let open = after_start(&s, &page, chat).await;
        assert!(
            open["chat"]["state"]["waits"]["problem"]
                .as_str()
                .unwrap()
                .contains(".claude/rules")
        );
        fs::rename(&rules, dir.join("old")).unwrap();
        fs::create_dir(&rules).unwrap();
        s.call(&page, say(chat, "now")).await.ok();
        ended(&s, chat).await;
        assert_eq!(fake.begun(), [chat]);
    }
}

#[tokio::test]
async fn instructions_beside_the_cache_stop_a_start() {
    for name in [".claude/CLAUDE.md", "GEMINI.md"] {
        let (s, page, fake) = talking();
        let chat = kept(&s);
        let path = s.file("chats/1").join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "keep").unwrap();
        s.call(&page, say(chat, "one")).await.ok();
        assert!(fake.begun().is_empty(), "{name}");
        let open = after_start(&s, &page, chat).await;
        assert!(
            open["chat"]["state"]["waits"]["problem"]
                .as_str()
                .unwrap()
                .contains(name)
        );
    }
}

async fn empty_one_chat(s: &Server, page: &Agent) -> Value {
    s.call(page, empties(&s.store, 1)).await.ok()
}

#[tokio::test]
async fn a_read_only_cache_goes_with_the_chat_and_its_links_go_nowhere() {
    use std::os::unix::fs::{PermissionsExt, symlink};
    let (s, page, fake) = talking();
    begin(&s, &page).await;
    let cache = s.file("chats/1/cache");
    let outside = s.file("outside");
    fs::create_dir(&cache).unwrap();
    fs::create_dir(&outside).unwrap();
    fs::write(cache.join("log"), "text").unwrap();
    fs::write(outside.join("file"), "keep").unwrap();
    symlink(&outside, cache.join("link")).unwrap();
    for path in [&outside, &cache] {
        fs::set_permissions(path, fs::Permissions::from_mode(0o555)).unwrap();
    }
    s.call(&page, json!({"owner":{"trash":[{"kind":"chat","id":"1"}]}}))
        .await
        .ok();
    assert_eq!(fake.ended(), [1]);
    let answer = empty_one_chat(&s, &page).await;
    let mode = fs::metadata(&outside).unwrap().permissions().mode() & 0o777;
    fs::set_permissions(&outside, fs::Permissions::from_mode(0o755)).unwrap();
    if cache.exists() {
        fs::set_permissions(&cache, fs::Permissions::from_mode(0o755)).unwrap();
    }
    assert_eq!(mode, 0o555);
    assert_eq!(fs::read_to_string(outside.join("file")).unwrap(), "keep");
    assert!(!s.file("chats/1").exists());
    assert_eq!(answer["finished"], true);
}

#[tokio::test]
async fn the_answer_says_when_a_chat_folder_could_not_go() {
    let (s, page, _) = talking();
    begin(&s, &page).await;
    s.call(&page, json!({"owner":{"trash":[{"kind":"chat","id":"1"}]}}))
        .await
        .ok();
    let folder = s.file("chats/1");
    fs::rename(&folder, s.file("elsewhere")).unwrap();
    std::os::unix::fs::symlink(s.file("elsewhere"), &folder).unwrap();
    let answer = empty_one_chat(&s, &page).await;
    assert_eq!(answer["finished"], false);
    assert!(s.file("elsewhere").is_dir());
    assert!(folder.is_symlink());
    let mut jobs = nonlinear_server::Jobs::new(s.app.clone());
    jobs.round();
    assert!(s.store.has_traces().unwrap());
    assert!(!s.store.waits_only_for_files().unwrap());
    let notice = || {
        s.store.open_asks().unwrap().iter().any(|ask| {
            ask.question.starts_with("What you removed from the trash")
                && ask.question.contains("chats")
        })
    };
    assert!(notice());
    fs::rename(&folder, s.file("link")).unwrap();
    fs::rename(s.file("elsewhere"), &folder).unwrap();
    jobs.round();
    assert!(!folder.exists());
    assert!(!s.store.has_traces().unwrap());
    assert!(!notice());
}

#[tokio::test]
async fn a_folder_added_while_clearing_is_not_a_failure() {
    let (s, _) = window();
    let add = || {
        let id = kept(&s).to_string();
        let kind = TrashKind::Chat;
        s.store.trash(&owner_ctx(), kind, &id).unwrap();
        let rows = shown(&s.store, &[TrashId { kind, id }]);
        s.store
            .empty_trash_with(
                &owner_ctx(),
                &nonlinear_wire::EmptyTrash::These(rows),
                || false,
            )
            .unwrap();
    };
    add();
    assert!(
        s.store
            .clear_chat_folders(|id| {
                if id == 1 {
                    add();
                }
                true
            })
            .unwrap()
    );
    assert!(s.store.finish_emptying().unwrap());
}

#[tokio::test]
async fn another_emptying_retries_a_chat_folder_too() {
    let s = stopped_while_emptying();
    let folder = s.file("chats/1");
    let again = s
        .call(&s.owner(), json!({"owner":{"empty_trash":[]}}))
        .await
        .ok();
    assert_eq!(again["finished"], true);
    assert!(!folder.exists());
}

#[tokio::test]
async fn a_waiting_message_to_a_running_chat_passes_a_slow_sign_in() {
    let (s, page, slow) = with_slow(2);
    let one = begin(&s, &page).await;
    let two = begin(&s, &page).await;
    for chat in [one, two] {
        slow.inner.prepare(vec![]);
        let before = slow.inner.sent().len();
        s.call(&page, say(chat, "first")).await.ok();
        until(|| slow.inner.sent().len() > before).await;
        s.call(&page, say(chat, &format!("next {chat}"))).await.ok();
    }
    // Only the first chat has to start again after this answer.
    s.call(
        &page,
        chats(json!({"tune":{"chat":one,"tuning":{},"instructions":"new"}})),
    )
    .await
    .ok();
    slow.wait.store(true, Ordering::SeqCst);
    slow.inner.reply(one, Heard::TurnEnded);
    until(|| slow.asking.load(Ordering::SeqCst)).await;
    slow.inner.reply(two, Heard::TurnEnded);
    let sent = tokio::time::timeout(
        Duration::from_secs(2),
        until(|| slow.inner.sent().len() > 2),
    )
    .await;
    slow.wait.store(false, Ordering::SeqCst);
    sent.unwrap();
    assert_eq!(slow.inner.sent()[2].words, "next 2");
    until(|| slow.inner.sent().len() == 4).await;
    ended(&s, one).await;
    ended(&s, two).await;
    assert_eq!(slow.inner.sent().len(), 4);
}

#[test]
fn a_stop_keeps_its_place_and_a_slow_sign_in_leaves_the_clock_free() {
    let slow = Arc::new(Slow {
        ignores_stop: true,
        waits_for_the_test: true,
        ..Slow::default()
    });
    let s = Open::with(|given| {
        given.talk_with = Some(slow.clone());
        given.chats_at_once = 2;
    });
    slow.inner.prepare(vec![]);
    let first = run(&s);
    slow.inner.prepare(vec![]);
    let writing = run(&s);
    let waiting = start_one(&s);
    s.window(&say(waiting, "waiting")).ok();
    slow.wait.store(true, Ordering::SeqCst);
    slow.inner.reply(writing, Heard::Words("one ".into()));
    let pending = send_without_waiting(&s, &chats(json!({"stop":{"chat":first}})));
    common::open::until("a stop", || slow.stopping.load(Ordering::SeqCst));
    std::thread::sleep(Duration::from_millis(300));
    let too_early = slow.asking.load(Ordering::SeqCst);
    slow.inner.reply(first, Heard::TurnEnded);
    let since = Instant::now();
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    let stopped = since.elapsed();
    common::open::until("the next sign-in", || slow.asking.load(Ordering::SeqCst));
    slow.inner.reply(writing, Heard::Words("two".into()));
    // The sign-in ends only after this save. If the clock waited for it, neither would ever come.
    // How long a save takes says nothing here: the disk can be busy with other tests.
    common::open::until("a save during sign-in", || {
        s.store.chat(writing, None).unwrap().said[1].words == "one two"
    });
    slow.wait.store(false, Ordering::SeqCst);
    common::open::until("the waiting message", || slow.inner.sent().len() == 3);
    let live = slow.inner.begun().len() - slow.inner.ended().len();
    assert!(
        !too_early && live <= 2 && stopped < Duration::from_secs(1),
        "started during Stop {too_early}, {live} running, Stop took {stopped:?}"
    );
}

#[test]
fn a_running_chat_can_send_and_stop_while_another_account_goes() {
    let dir = tempfile::TempDir::new().unwrap();
    let places = common::ai::places(dir.path());
    let fake = Arc::new(Prepared::default());
    let s = Open::on(dir, CopyKind::Test, |given| {
        given.talk_with = Some(fake.clone());
        given.places = Some(places);
    });
    s.desk.prepare(nonlinear_server::Answers {
        trash: Some(s.dir.path().join("trash")),
        ..Default::default()
    });
    fs::create_dir_all(s.dir.path().join("home/.local/bin")).unwrap();
    common::ai::program(
        &s,
        "claude",
        r#"case "$2" in
        logout) touch "$HOME/leaving"; sleep 5; exit 0;;
        *) echo '{"loggedIn": false}'; exit 1;;
    esac"#,
    );
    let id = common::ai::add(&s, "second", "claude", false);
    let chat = start_one(&s);
    let pending = send_without_waiting(
        &s,
        &json!({"window":{"remove_account":{"account":{"program":"claude","id":id},"moves":[]}}}),
    );
    common::open::until("signing out", || s.dir.path().join("home/leaving").exists());
    fake.prepare(vec![]);
    let start = Instant::now();
    s.window(&say(chat, "one")).ok();
    common::open::until("a message", || fake.sent().len() == 1);
    let sent = start.elapsed();
    let start = Instant::now();
    s.asks(&json!({"chats":{"stop":{"chat":chat}}})).ok();
    let stopped = start.elapsed();
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    assert!(sent < Duration::from_millis(500), "{sent:?}");
    assert!(stopped < Duration::from_secs(1), "{stopped:?}");
    assert_eq!(
        s.store.chat(chat, None).unwrap().said[1].state,
        SaidState::Stopped
    );
}

#[test]
fn taking_an_account_off_cannot_wait_forever_for_a_start() {
    let (s, slow, pending, _) = trash_during_start();
    let why = held_during_removal(&s, pending, &slow.hold_start);
    assert!(!why.contains("using this account"), "{why}");
}

#[test]
fn taking_an_account_off_cannot_wait_forever_for_a_cancelled_start_to_end() {
    let (s, slow, pending, _) = trash_during_start();
    slow.hold_end.store(true, Ordering::SeqCst);
    slow.hold_start.store(false, Ordering::SeqCst);
    common::open::until("the cancelled program to start ending", || {
        slow.ending.load(Ordering::SeqCst)
    });
    held_during_removal(&s, pending, &slow.hold_end);
}

fn held_during_removal(s: &Open, pending: std::net::TcpStream, hold: &AtomicBool) -> String {
    let remove =
        json!({"remove_account":{"account":{"program":AiProgram::Claude,"id":null},"moves":[]}});
    let (tell, answer) = std::sync::mpsc::channel();
    let result = std::thread::scope(|scope| {
        scope.spawn(|| tell.send(s.asks(&remove)).unwrap());
        let result = answer.recv_timeout(Duration::from_secs(8));
        hold.store(false, Ordering::SeqCst);
        result
    });
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    let why = result.unwrap().refused(400);
    assert!(why.contains("try again"), "{why}");
    s.asks(&remove).ok();
    why
}

#[tokio::test]
async fn calling_off_a_pause_does_not_apply_a_tune_waiting_for_models() {
    let (s, page, slow) = with_slow(1);
    let chat = kept(&s);
    slow.models_only.store(true, Ordering::SeqCst);
    slow.wait.store(true, Ordering::SeqCst);
    let app = s.app.clone();
    let pause = std::thread::spawn(move || {
        common::open::until("asking", || slow.asking.load(Ordering::SeqCst));
        app.stop_chats().unwrap();
        app.allow_chats();
        slow.wait.store(false, Ordering::SeqCst);
    });
    let tune = chats(json!({"tune":{"chat":chat,"tuning":{},"instructions":"new"}}));
    let reply = s.call(&page, tune).await;
    pause.join().unwrap();
    assert!(s.store.chat_to_run(chat).unwrap().instructions.is_empty());
    reply.refused(503);
}

#[tokio::test]
async fn emptying_stops_at_a_pause_during_the_file_list_or_the_write() {
    use rusqlite::hooks::{AuthAction, AuthContext, Authorization};
    for listing in [false, true] {
        let (s, page) = window();
        let chat = kept(&s);
        s.store
            .trash(
                &owner_ctx(),
                nonlinear_wire::TrashKind::Chat,
                &chat.to_string(),
            )
            .unwrap();
        let empty = empties(&s.store, chat);
        let mut pause = Some(Arc::downgrade(&s.app));
        if listing {
            let listen = move |event: AuthContext<'_>| {
                if let AuthAction::Read {
                    table_name: "attachment_versions",
                    ..
                } = event.action
                    && let Some(app) = pause.take().and_then(|app| app.upgrade())
                {
                    app.stop_chats().unwrap();
                    app.allow_chats();
                }
                Authorization::Allow
            };
            s.store
                .with_reader(|conn| Ok(conn.authorizer(Some(listen))?))
                .unwrap();
        } else {
            s.store
                .with_writer(|conn| {
                    conn.progress_handler(
                        1,
                        Some(move || {
                            if let Some(app) = pause.take() {
                                app.upgrade().unwrap().stop_chats().unwrap();
                            }
                            false
                        }),
                    )?;
                    Ok(())
                })
                .unwrap();
        }
        let reply = s.call(&page, empty).await;
        assert_eq!(
            s.store.trashed().unwrap().items.len(),
            1,
            "{:?}",
            reply.body
        );
        reply.refused(503);
    }
}

#[test]
fn emptying_waits_for_a_cancelled_start_and_its_end() {
    let (s, slow, pending, empty) = trash_during_start();
    let path = s.store.dir().join("chats/1");
    slow.hold_end.store(true, Ordering::SeqCst);
    let emptying = send_without_waiting(&s, &empty);
    common::open::until("the record to go", || {
        common::one::<bool>(
            &s.store,
            "SELECT emptied_at IS NOT NULL FROM chats WHERE id=1",
        )
    });
    slow.hold_start.store(false, Ordering::SeqCst);
    common::open::until("the cancelled program to start ending", || {
        slow.ending.load(Ordering::SeqCst)
    });
    let written = fs::write(path.join("last"), "");
    slow.hold_end.store(false, Ordering::SeqCst);
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    let result = common::open::got(&mut std::io::BufReader::new(emptying))
        .0
        .ok();
    written.unwrap();
    // A busy Mac can take the whole allowance before the program gets here.
    if result["finished"] == false {
        assert!(path.join("last").is_file());
        let _s = Open::on(s.leave(), CopyKind::Test, |_| ());
    } else {
        assert_eq!(result["finished"], true);
    }
    assert!(!path.exists(), "the program wrote after the folder went");
    assert!(slow.inner.sent().is_empty());
}

#[test]
fn emptying_leaves_a_stalled_start_its_folder_until_the_next_start() {
    let (s, slow, pending, empty) = trash_during_start();
    let path = s.store.dir().join("chats/1");
    let since = Instant::now();
    let result = s.window(&empty);
    let took = since.elapsed();
    slow.hold_start.store(false, Ordering::SeqCst);
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    assert!(took < Duration::from_secs(10), "{took:?}");
    assert_eq!(result.ok()["finished"], false);
    assert!(path.is_dir());
    let _s = Open::on(s.leave(), CopyKind::Test, |_| ());
    assert!(!path.exists());
}

fn trash_during_start() -> (Open, Arc<Slow>, std::net::TcpStream, Value) {
    let slow = Arc::new(Slow::default());
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    let chat = start_one(&s);
    s.asks(&json!({"chats":{"stop":{"chat":chat}}})).ok();
    slow.ending.store(false, Ordering::SeqCst);
    slow.hold_start.store(true, Ordering::SeqCst);
    let pending = send_without_waiting(&s, &say(chat, "one"));
    common::open::until("a start", || slow.inner.begun().len() == 2);
    s.window(&json!({"owner":{"trash":[{"kind":"chat","id":"1"}]}}))
        .ok();
    let empty = empties(&s.store, 1);
    (s, slow, pending, empty)
}

#[test]
fn go_on_waits_for_a_cancelled_start_of_the_same_chat_to_end() {
    let slow = Arc::new(Slow::default());
    let s = Open::with(|given| given.talk_with = Some(slow.clone()));
    let chat = start_one(&s);
    s.asks(&json!({"chats":{"stop":{"chat":chat}}})).ok();
    slow.hold_start.store(true, Ordering::SeqCst);
    let pending = send_without_waiting(&s, &say(chat, "one"));
    common::open::until("a start", || slow.inner.begun().len() == 2);
    s.asks(&json!({"chats":{"stop":{"chat":chat}}})).ok();
    s.asks(&json!({"chats":{"go_on":{"chat":chat}}})).ok();
    slow.hold_start.store(false, Ordering::SeqCst);
    common::open::got(&mut std::io::BufReader::new(pending))
        .0
        .ok();
    common::open::until("the message", || !slow.inner.sent().is_empty());
    assert!(!slow.overlap.load(Ordering::SeqCst));
    assert_eq!(slow.inner.sent().len(), 1);
}

#[path = "common/account_chats.rs"]
mod account_chats;

#[tokio::test]
async fn an_old_conversation_is_private_and_needs_its_own_preview() {
    let (s, page) = window();
    let marker = "z".repeat(76);
    let words = format!("You: {marker} password=zyrkonflux8@5xM2\nAssistant: first answer");
    let op = chats(json!({"bring_look":{"words":words}}));
    let preview = s.call(&page, op.clone()).await.ok();
    assert_eq!(preview["talks"][0]["length"], 2);
    assert!(!preview.to_string().contains("zyr"));
    assert_eq!(preview["talks"][0]["hidden"], 1);
    let find = chats(json!({"bring_find":{"batch":preview["batch"],"words":"FIRST Answer"}}));
    assert_eq!(s.call(&page, find.clone()).await.ok(), json!([0]));
    let choose =
        |batch: &Value| chats(json!({"bring_in":{"batch":batch,"choices":[0],"keep":false}}));
    s.call(
        &page,
        chats(json!({"bring_forget":{"batch":preview["batch"]}})),
    )
    .await
    .ok();
    s.call(&page, find).await.refused(400);
    s.call(&page, choose(&preview["batch"])).await.refused(400);
    assert!(s.store.chat(1, None).is_err());
    let preview = s.call(&page, op.clone()).await.ok();
    let other = s.call(&page, op.clone()).await.ok();
    let reply = s.call(&page, choose(&preview["batch"])).await.ok();
    let other_find = chats(json!({"bring_find":{"batch":other["batch"],"words":"FIRST Answer"}}));
    assert_eq!(s.call(&page, other_find.clone()).await.ok(), json!([0]));
    for _ in 0..4 {
        s.call(&page, op.clone()).await.ok();
    }
    s.call(&page, other_find).await.refused(400);
    let id = reply["added"][0].as_i64().unwrap();
    let chat = page_of(&s, &page, id).await;
    assert_eq!(chat["chat"]["place"], json!({"brought":{}}));
    assert!(!chat.to_string().contains("zyrkonflux"));
    assert_eq!(chat["said"][1]["words"], "first answer");
    s.call(&page, say(id, "new")).await.refused(400);
    assert!(!s.lines.all().join(" ").contains("zyrkonflux"));
}

#[test]
fn a_json_record_that_wont_fit_is_refused_before_it_is_parsed() {
    let s = common::open::Open::with(|settings| settings.free_memory = || Some(1024));
    let path = s.dir.path().join("chosen.json");
    fs::write(
        &path,
        json!([{"messages":[{"role":"user","content":"x".repeat(4096)}]}]).to_string(),
    )
    .unwrap();
    s.desk.prepare(nonlinear_server::Answers {
        file: Some(path),
        ..Default::default()
    });
    let why = s
        .window(&chats(json!({"bring_look":{"words":null}})))
        .refused(400);
    assert!(why.contains("memory"), "{why}");
}

#[test]
fn a_file_that_changed_after_the_preview_cannot_substitute_other_words() {
    let s = common::open::open();
    let path = s.dir.path().join("chosen.json");
    let file = |words: &str| {
        json!([
            {"id":"first", "messages":[{"role":"user", "content":"leave this out"}]},
            {"id":"second", "messages":[{"role":"user", "content": words}]}
        ])
        .to_string()
    };
    let preview = || {
        s.desk.prepare(nonlinear_server::Answers {
            file: Some(path.clone()),
            ..Default::default()
        });
        s.window(&chats(json!({"bring_look":{"words":null}}))).ok()
    };
    let choose = |seen: &Value| {
        chats(json!({
            "bring_in":{"batch":seen["batch"],"choices":[1],"keep":false}
        }))
    };
    fs::write(&path, file("from before")).unwrap();
    let seen = preview();
    let original = file("only the second one");
    fs::write(&path, &original).unwrap();
    s.window(&choose(&seen)).refused(400);
    assert!(s.store.chat(1, None).is_err());
    let done = s.window(&choose(&preview())).ok();
    assert_eq!(done["added"], json!([1]));
    assert_eq!(
        s.store.chat(1, None).unwrap().said[0].words,
        "only the second one"
    );
    assert_eq!(fs::read_to_string(path).unwrap(), original);
}

#[tokio::test]
async fn a_project_chat_proposes_only_from_the_owners_words_and_stops_with_the_role() {
    let (s, page, fake) = talking();
    let agent = s.agent("agent-a").await;
    let crew: i64 = s.one("SELECT id FROM crew");
    let project = s
        .call(
            &page,
            json!({"owner":{"add_project":{
                "name":"First", "team":"TST", "goal":"Keep every draft."
            }}}),
        )
        .await
        .ok();
    let choose = |from: Value, to: Value| {
        json!({"edit":[{
            "what":{"project":project},
            "changes":[{"field":"orchestrator","from":from,"to":to}]
        }]})
    };
    s.call(&page, choose(Value::Null, json!(crew))).await.ok();
    let outside = s.issue("private-to-another-project").await;
    s.call(&page, json!({"create":{"issue":{"title":"Check the spelling","project":project,"description":"Only this issue’s details.","outside":true},"anyway":true}})).await.ok();
    s.store
        .relate(&owner_ctx(), &outside, "blocks", "TST-2")
        .unwrap();
    let models = s.call(&page, chats(json!("models"))).await.ok();
    let open =
        chats(json!({"lead":{"project":project,"crew":crew,"model":models[0]["id"],"tuning":{}}}));
    let chat = s.call(&page, open.clone()).await.ok().as_i64().unwrap();
    assert_eq!(s.call(&page, open).await.ok(), chat);
    let plan = chats(json!({"plan":{"project":project}}));
    assert_eq!(s.call(&page, plan.clone()).await.ok(), chat);
    assert!(fake.begun().is_empty());
    let offer = chats(json!({"offers":{"chat":chat}}));
    s.call(&agent, offer.clone()).await.refused(403);
    let notes = "Keep the text.";
    fake.prepare(vec![
        Heard::Words("Please review.\n```non".into()),
        Heard::Words("linear\n{\"issues\":[{\"title\":\"Keep drafts\",\"sentence\":\"Keep the text.\"}]}\n```".into()),
        Heard::TurnEnded,
    ]);
    s.call(
        &page,
        chats(json!({"say":{"chat":chat,"words":notes,"files":[],"purpose":"notes"}})),
    )
    .await
    .ok();
    ended(&s, chat).await;
    let sent = &fake.sent()[0].words;
    assert!(sent.contains("Check the spelling") && sent.contains("Written by someone outside"));
    assert!(!sent.contains("private-to-another-project"));
    assert!(!sent.contains(&outside));
    assert!(sent.ends_with("> Keep the text."));
    assert!(!sent.contains("Only this issue’s details."));
    let answer = page_of(&s, &page, chat).await;
    assert_eq!(answer["chat"]["lead_project"], project);
    assert_eq!(answer["said"][0]["words"], notes);
    assert_eq!(answer["said"][1]["words"], "Please review.");
    let offers = s.call(&page, offer.clone()).await.ok();
    let one = &offers[0];
    assert_eq!(one["notes"]["found"][0]["sentence"], "Keep the text.");
    fake.prepare(vec![Heard::Words("OK".into()), Heard::TurnEnded]);
    s.call(&page, say(chat, "yes")).await.ok();
    ended(&s, chat).await;
    assert_eq!(s.one::<i64>("SELECT count(*) FROM issues"), 2);
    let accept = chats(json!({"take_offer":{"id":one["answer"],"seal":one["seal"],
        "taken":[{"key":"0","title":"Keep my drafts"}]}}));
    s.call(&agent, accept.clone()).await.refused(403);
    let saved = s.call(&page, accept).await.ok();
    assert_eq!(saved["issues"], json!(["TST-3"]));
    assert_eq!(
        s.one::<String>("SELECT title FROM issues WHERE number=3"),
        "Keep my drafts"
    );
    fake.prepare(vec![
        Heard::Words("Choose a direction.\n```nonlinear\n{\"question\":\"Which size?\",\"choices\":[\"Short\",\"Long\"]}\n```".into()),
        Heard::TurnEnded,
    ]);
    s.call(&page, say(chat, "TST-2 Ask me about size."))
        .await
        .ok();
    ended(&s, chat).await;
    let ask = page_of(&s, &page, chat).await["said"]
        .as_array()
        .unwrap()
        .last()
        .unwrap()["ask"]
        .clone();
    assert_eq!(ask["question"], "Which size?");
    assert!(
        fake.sent()
            .last()
            .unwrap()
            .words
            .contains("Only this issue’s details.")
    );
    let reply = chats(
        json!({"say":{"chat":chat,"words":"Short","files":[],"purpose":{"answer_to":ask["id"]}}}),
    );
    fake.prepare(vec![Heard::Words("OK".into()), Heard::TurnEnded]);
    s.call(&page, reply.clone()).await.ok();
    ended(&s, chat).await;
    assert!(fake.sent().last().unwrap().words.contains("Which size?"));
    s.call(&page, reply).await.refused(400);
    assert_eq!(s.one::<i64>("SELECT count(*) FROM issues"), 3);
    assert!(
        page_of(&s, &page, chat).await["said"]
            .as_array()
            .unwrap()
            .iter()
            .any(|row| row["ask"]["answer"] == "Short")
    );
    assert_eq!(s.sessions(), 0);
    assert_eq!(s.one::<i64>("SELECT count(*) FROM claims"), 0);
    s.call(&page, choose(json!("agent-a"), Value::Null))
        .await
        .ok();
    assert_eq!(s.call(&page, plan).await.ok(), Value::Null);
    s.call(&page, say(chat, "more")).await.refused(403);
    assert_eq!(fake.ended(), [chat]);
    assert_eq!(page_of(&s, &page, chat).await["said"][0]["words"], notes);
}

#[tokio::test]
async fn a_reviewer_that_only_reads_says_so() {
    let (s, page, fake) = talking();
    let model = s.call(&page, chats(json!("models"))).await.ok()[0].clone();
    let id = s.issue("Before a pull request").await;
    let writer = s.agent("agent-a").await;
    let other = s.agent("agent-b").await;
    s.call(
        &other,
        json!({"sign_on":{"hooked":true,"wrapped":false,"take_over":false}}),
    )
    .await
    .ok();
    let reviewer = s.call(&other, json!("whoami")).await.ok()["crew"].clone();
    let choice = json!({"model":{"place":model["place"],"name":model["name"]}});
    let rule = json!({"project":null,"on":true,"count":1,"take_next":true,"order":[choice,{"agent":reviewer}]});
    s.call(
        &page,
        json!({"edit":[{"what":{"team":"TST"},"changes":[
            {"field":"repos","from":[],"to":["one/two"]},
            {"field":"reviewers","from":null,"to":{"rules":[rule]}}
        ]}]}),
    )
    .await
    .ok();
    s.store
        .saw_pulls(
            &nonlinear_core::RepoSeen {
                linked_as: "one/two".into(),
                answered_at: s.store.now(),
                ahead: Some(0),
                last_look: None,
                whole: true,
                facts: Some(nonlinear_core::RepoFacts {
                    github_id: 5,
                    name: "one/two".into(),
                    private: true,
                    default_branch: "main".into(),
                }),
            },
            &[],
        )
        .unwrap();
    s.call(&writer, json!({"claim":{"id":id}})).await.ok();
    // Hold the only place so the review is queued but has no answer yet.
    s.store
        .set_pref(&owner_ctx(), nonlinear_wire::CHATS_AT_ONCE, json!(1))
        .unwrap();
    let busy = begin(&s, &page).await;
    fake.prepare(vec![]);
    s.call(&page, say(busy, "hold")).await.ok();
    until(|| fake.sent().len() == 1).await;
    let target = json!({"repo":"one/two","branch":id,"commit":"a".repeat(40)});
    let request = json!({"review":{"id":id,"change":{"request":{"target":target,"patch":"diff --git a/file b/file\n--- a/file\n+++ b/file\n@@ -1 +1 @@\n-old\n+new"}}}});
    s.call(&writer, request.clone()).await.ok();
    let chat = s.one::<i64>(
        "SELECT chat_id FROM chat_said WHERE review_issue IS NOT NULL AND state='waits'",
    );
    s.call(&page, chats(json!({"stop":{"chat":chat}})))
        .await
        .ok();
    let review = || s.store.reviews(&owner_ctx(), &id).unwrap();
    assert_eq!(review().state, nonlinear_wire::ReviewState::Waiting);
    s.call(
        &page,
        json!({"review":{"id":id,"change":{"retry":{"revision":review().revision}}}}),
    )
    .await
    .ok();
    assert_eq!(review().state, nonlinear_wire::ReviewState::Reading);
    s.app.stop_chats().unwrap();
    s.app.allow_chats();
    assert_eq!(review().state, nonlinear_wire::ReviewState::Waiting);
    assert_eq!(fake.sent().len(), 1);
    // Pausing a running answer must not invoke the fallback either.
    fake.prepare(vec![]);
    s.call(&writer, request.clone()).await.ok();
    until(|| fake.sent().len() == 2).await;
    s.app.stop_chats().unwrap();
    s.app.allow_chats();
    assert_eq!(review().state, nonlinear_wire::ReviewState::Waiting);
    assert_eq!(fake.sent().len(), 2);
    fake.prepare(vec![Heard::Tool("do something".into()), Heard::TurnEnded]);
    s.call(&writer, request).await.ok();
    until(|| s.store.reviews(&owner_ctx(), &id).unwrap().by.as_deref() == Some("agent-b")).await;
    let next = s.call(&other, json!({"reviews":{"id":id}})).await.ok();
    assert!(next["task"].as_str().unwrap().contains("Read only"));
    assert_eq!(s.store.reviews(&owner_ctx(), &id).unwrap().skipped.len(), 1);
    assert_eq!(fake.ended().len(), 3);
}

fn stop_all(after_step: bool) -> Value {
    json!({"window":{"stop_all":{"after_step":after_step}}})
}

#[tokio::test]
async fn stop_all_keeps_claims_and_the_previous_pause_and_stops_asking_after_confirmation() {
    let (s, page, fake) = talking();
    let agent = s.agent("agent-a").await;
    let issue = s.issue("one").await;
    s.call(&agent, json!({"claim":{"id":issue}})).await.ok();
    let all = nonlinear_wire::PauseWhat::All;
    s.store.pause(&owner_ctx(), &all, None).unwrap();
    let before = s.store.pauses().unwrap();
    let chat = begin(&s, &page).await;
    s.store.chat_rename(&owner_ctx(), chat, "Notes").unwrap();
    fake.prepare(vec![Heard::Words("part".into())]);
    s.call(&page, say(chat, "one")).await.ok();
    until(|| !fake.sent().is_empty()).await;
    s.call(&page, say(chat, "two")).await.ok();
    let status = json!({"window":"work_stop"});
    let first = s.call(&page, status.clone()).await.ok();
    assert_eq!(first["asked"][0]["issues"], json!([issue]));
    assert_eq!(first["chats"][0]["chat"], chat);
    s.call(&agent, stop_all(false)).await.refused(403);
    s.call(&s.owner(), stop_all(false)).await.refused(403);
    assert!(!s.store.work_stopped());
    s.call(&page, stop_all(true)).await.ok();
    assert!(s.store.go_on(&owner_ctx(), &all).is_err());
    fake.reply(chat, Heard::TurnEnded);
    until(|| !fake.ended().is_empty()).await;
    assert_eq!(fake.sent().len(), 1);
    assert_eq!(
        s.store.chat(chat, None).unwrap().said[1].state,
        SaidState::Whole
    );
    // A refresh has a program of its own write the handoff, so it waits, too.
    let last = s.store.chat(chat, None).unwrap().said.last().unwrap().id;
    let now = json!({"refresh":{"chat":chat,"last":last,"action":"now"}});
    let no = s.call(&page, json!({"window":{"chats":now}})).await;
    assert!(no.refused(400).contains("Everything is stopped"));
    let event = s.call(&page, status.clone()).await.ok()["event"].clone();
    assert!(event.is_number());
    let resume = json!({"window":{"resume_all":{"event":event}}});
    let (one, two) = tokio::join!(
        s.call(&agent, json!("whoami")),
        s.call(&agent, json!("whoami"))
    );
    let notices: Vec<_> = [one, two]
        .into_iter()
        .filter(|a| a.notice().is_some())
        .collect();
    assert!(!notices.is_empty());
    assert!(notices[0].notice().unwrap().contains("Stop now"));
    s.call(&agent, json!({"told":{"notice":notices[0].body["notice"]}}))
        .await
        .ok();
    s.call(&page, stop_all(false)).await.ok();
    assert_eq!(s.call(&agent, json!("whoami")).await.notice(), None);
    let stopped = s.call(&page, status).await.ok();
    assert!(stopped["asked"][0]["heard_at"].is_number());
    assert_eq!(stopped["chats"][0]["name"], "Notes · one");
    assert_eq!(stopped["event"], event);
    s.call(&agent, resume.clone()).await.refused(403);
    s.pass(3 * 60 * 60_000);
    s.call(&page, resume).await.ok();
    assert_eq!(s.store.pauses().unwrap(), before);
    assert_eq!(
        s.one::<i64>("SELECT count(*) FROM claims WHERE ended_at IS NULL"),
        1
    );
    assert_eq!(fake.sent().len(), 1);
}

#[tokio::test]
async fn stop_all_during_forty_starts() {
    let (s, page, fake) = talking();
    let mut seed = 19u32;
    for round in 0..40 {
        let chat = kept(&s);
        fake.prepare(vec![]);
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let sent = fake.sent().len();
        let halt = async {
            if round % 4 == 1 {
                until(|| fake.sent().len() > sent).await;
            } else if round % 4 != 0 {
                tokio::time::sleep(Duration::from_micros((seed % 8000).into())).await;
            }
            s.call(&page, stop_all(false)).await.ok();
        };
        tokio::join!(s.call(&page, say(chat, "begin")), halt);
        let stopped = s.call(&page, json!({"window":"work_stop"})).await.ok();
        assert!(stopped["event"].is_number());
        until(|| fake.begun().len() == fake.ended().len()).await;
        let count = fake.begun().len();
        assert_ne!(s.call(&page, say(chat, "again")).await.status, 200);
        if round == 0 {
            let agent = s.agent("agent-a").await;
            let id = s.issue("Waiting").await;
            assert_eq!(
                s.call(&agent, json!({"claim":{"id":id}}))
                    .await
                    .stand_down(),
                Some("paused")
            );
        }
        s.pass(5_000);
        assert_eq!(fake.begun().len(), count);
        assert_eq!(fake.ended().len(), count);
        s.call(
            &page,
            json!({"window":{"resume_all":{"event":stopped["event"]}}}),
        )
        .await
        .ok();
    }
    assert!(!fake.sent().is_empty());
}

#[tokio::test]
async fn stop_all_ends_a_stubborn_program_and_its_child_while_the_writer_is_locked() {
    let home = tempfile::TempDir::new().unwrap();
    let path = home.path().join("chat-stand-in");
    stand_in(
        &path,
        r#"
        IFS= read -r line || exit 1
        trap '' TERM
        sleep 60 &
        echo "$$ $!" > "$HOME/pids"
        echo 'words part'
        wait
    "#,
    );
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = window.key.clone();
    let s = Server::with(|settings| {
        settings.window = Some(window);
        settings.talk_with = Some(Arc::new(Prepared::program(home.path(), &path)));
    });
    let page = Agent { key, ..s.owner() };
    let chat = begin(&s, &page).await;
    s.call(&page, say(chat, "one")).await.ok();
    until(|| home.path().join("pids").exists()).await;
    let db = rusqlite::Connection::open(s.file("nonlinear.db")).unwrap();
    db.execute_batch("BEGIN EXCLUSIVE").unwrap();
    let locked = async {
        until(|| {
            s.store.work_stopped() && s.read("stopped").as_bytes() != nonlinear_wire::WORK_ALLOWED
        })
        .await;
        for pid in fs::read_to_string(home.path().join("pids"))
            .unwrap()
            .split_whitespace()
        {
            common::ai::is_gone(pid.parse().unwrap());
        }
        db.execute_batch("ROLLBACK").unwrap();
    };
    let (reply, ()) = tokio::join!(s.call(&page, stop_all(false)), locked);
    reply.ok();
    s.store.housekeeping().unwrap();
    assert!(s.call(&page, json!({"window":"work_stop"})).await.ok()["event"].is_number());
}

#[tokio::test]
async fn stop_all_reaches_a_returning_run_and_a_new_agent_without_starting_a_shift() {
    let (s, page) = window();
    let returning = s.agent("agent-a").await.run("one");
    let new = s.agent("agent-b").await.run("two");
    let issue = s.issue("one").await;
    let start = json!({"run":{"started":"new"}});
    s.call(&returning, start.clone()).await.ok();
    s.call(&returning, json!({"claim":{"id":issue}})).await.ok();
    s.call(&returning, json!({"run":"ended"})).await.ok();
    s.call(&page, stop_all(false)).await.ok();
    let status = json!({"window":"work_stop"});
    assert_eq!(s.call(&page, status.clone()).await.ok()["asked"], json!([]));
    let back = s.call(&returning, start).await;
    assert!(back.notice().unwrap().contains("Stop now"));
    assert_eq!(back.ok()["known"], false);
    let denied = s.call(&new, json!({"sign_on":{}})).await;
    assert_eq!(denied.stand_down(), Some("paused"));
    assert!(denied.notice().unwrap().contains("Stop now"));
    s.call(&new, json!({"told":{"notice":denied.body["notice"]}}))
        .await
        .ok();
    let first = s.call(&new, json!({"run":{"started":"new"}})).await;
    assert_eq!(first.notice(), None);
    assert_eq!(first.ok()["known"], false);
    s.call(
        &returning,
        json!({"comment":{"id":issue,"body":"The first part is done."}}),
    )
    .await
    .ok();
    s.call(
        &returning,
        json!({"handoff":{"id":issue,"handoff":{"next":"Check the first part."}}}),
    )
    .await
    .ok();
    s.call(&returning, json!({"run":"working"})).await.ok();
    let stopped = s.call(&page, status).await.ok();
    assert_eq!(stopped["asked"].as_array().unwrap().len(), 2);
    assert_eq!(stopped["asked"][0]["issues"], json!([issue]));
    assert!(stopped["asked"][1]["heard_at"].is_number());
    assert_eq!(
        s.one::<i64>(
            "SELECT count(*) FROM sessions WHERE ended_at IS NULL AND run_ended_at IS NULL"
        ),
        0
    );
}

#[tokio::test]
async fn stop_all_repeats_a_lost_notice_until_the_agent_confirms() {
    let (s, page) = window();
    let who = s.agent("agent-a").await;
    s.call(&who, json!({"sign_on":{}})).await.ok();
    s.call(&page, stop_all(false)).await.ok();
    let lost = s.call(&who, json!("whoami")).await;
    let again = s.call(&who, json!("whoami")).await;
    assert!(lost.notice().unwrap().contains("Stop now"));
    assert_eq!(again.notice(), lost.notice());
    s.call(&who, json!({"told":{"notice":again.body["notice"]}}))
        .await
        .ok();
    assert_eq!(s.call(&who, json!("whoami")).await.notice(), None);
}

#[tokio::test]
async fn stop_all_retries_both_copies_after_they_could_not_be_saved() {
    let (s, page) = window();
    let marker = s.file("stopped");
    let kept = s.file("kept");
    fs::rename(&marker, &kept).unwrap();
    fs::create_dir(&marker).unwrap();
    let refuse_writes = |refuse: bool| {
        s.store
            .with_writer(|conn| Ok(conn.pragma_update(None, "query_only", refuse)?))
            .unwrap();
    };
    refuse_writes(true);
    let request = Uuid::new_v4();
    assert_ne!(s.repeat(&page, request, stop_all(false)).await.status, 200);
    let pending = s.store.work_stop(&[]).unwrap();
    assert!(pending.at.is_some() && pending.event.is_none() && !pending.file_saved);
    fs::rename(&marker, s.file("blocked")).unwrap();
    fs::rename(kept, &marker).unwrap();
    refuse_writes(false);
    s.store.housekeeping().unwrap();
    let saved = s.store.work_stop(&[]).unwrap();
    assert!(saved.event.is_some() && saved.file_saved);
    assert_ne!(fs::read(marker).unwrap(), nonlinear_wire::WORK_ALLOWED);
    s.call(&page, stop_all(true)).await.ok();
    assert_eq!(s.store.work_stop(&[]).unwrap().event, saved.event);
    s.call(
        &page,
        json!({"window":{"resume_all":{"event":saved.event}}}),
    )
    .await
    .ok();
    s.repeat(&page, request, stop_all(false)).await.ok();
    assert!(!s.store.work_stopped(), "a replay stopped a later shift");
}
