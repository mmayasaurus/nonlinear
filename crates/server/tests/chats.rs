//! The owner's chats, through the window's door.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use axum::{body::Body, http::Method};
use common::open::Open;
use common::{Agent, Server, request};
use nonlinear_core::testing::owner_ctx;
use nonlinear_core::testing::stand_in;
use nonlinear_server::talk::{Heard, Prepared};
use nonlinear_server::{StandIn, Window};
use nonlinear_wire::{AiProgram, ChatPlace, CopyKind, NewChat, NewChatFile, SaidState};
use nonlinear_wire::{ChatOp, LimitView, Op, OwnerOp, SignedIn, WindowOp};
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
    s.store.chat_say(&owner_ctx(), chat, "", &[file]).unwrap();
    let get = |who: &Agent, hash: &str| {
        s.raw(
            request(Method::GET, &format!("/v1/blobs/{hash}"), Some(&who.key))
                .body(Body::empty())
                .unwrap(),
        )
    };
    assert_eq!(get(&page, &sha).await.status(), 200);
    let others = [s.owner(), s.reader(), s.agent("agent-a").await];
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
    s.store.attach(&owner_ctx(), &issue, "a.txt", &sha).unwrap();
    for who in &others {
        assert_eq!(get(who, &sha).await.status(), 200);
    }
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
            if matches!(call, WindowOp::Chats(_)) {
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
    s.store.chat_say(&owner_ctx(), chat, "", &[file]).unwrap();
    for op in [
        json!({"attach":{"issue":issue,"name":"a.txt","sha":sha}}),
        json!({"create":{"issue":{"title":"two","files":[{"name":"a.txt","sha":sha}]},"anyway":true}}),
    ] {
        s.call(&s.owner(), op).await.refused(404);
    }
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
        assert!(s.call(&page, op).await.refused(403).contains("backup"));
    }
    assert_eq!(s.call(&page, chats(json!("models"))).await.ok(), json!([]));
    assert_eq!(fake.looks(), 0);
    assert!(fake.begun().is_empty());
    assert!(fake.sent().is_empty());
}

#[tokio::test]
async fn only_numbers_and_settings_from_the_list_can_be_chosen() {
    let (s, page) = window();
    for op in [
        json!({"new":{"model":"--other"}}),
        json!({"new":{"model":1,"path":"/"}}),
        json!({"new":{"model":999}}),
        json!({"usual":{"model":999,"tuning":{"unknown":true}}}),
    ] {
        s.call(&page, chats(op)).await.refused(400);
    }
    assert_eq!(
        s.call(&page, chats(json!({"list":{"words":"","limit":0}})))
            .await
            .ok()["chats"],
        json!([])
    );
}

#[tokio::test]
async fn the_window_can_look_and_write_even_without_a_program() {
    let (s, page) = window();
    let chat = kept(&s);
    s.call(&page, chats(json!({"rename":{"chat":chat,"name":"kept"}})))
        .await
        .ok();
    let id = s.call(&page, say(chat, "zyrkonflux")).await.ok();
    let open = page_of(&s, &page, chat).await;
    assert_eq!(open["chat"]["name"], "kept");
    assert_eq!(open["said"][0]["id"], id);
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

fn talking() -> (Server, Agent, Arc<Prepared>) {
    let win = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = win.key.clone();
    let fake = Arc::new(Prepared::default());
    let s = Server::with(|settings| {
        settings.window = Some(win);
        settings.talk_with = Some(fake.clone());
    });
    let who = Agent { key, ..s.owner() };
    (s, who, fake)
}

async fn begin(s: &Server, page: &Agent) -> i64 {
    let models = s.call(page, chats(json!("models"))).await.ok();
    let model = &models[0]["id"];
    s.call(page, chats(json!({"new":{"model":model}})))
        .await
        .ok()
        .as_i64()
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
        said.last()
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
async fn no_plan_no_message_and_no_program() {
    let (s, page, fake) = talking();
    fake.signed_in(SignedIn::Unknown("unknown".into()));
    let chat = begin(&s, &page).await;
    s.call(&page, say(chat, "kept")).await.ok();
    let open = page_of(&s, &page, chat).await;
    assert_eq!(open["chat"]["state"], json!({"waits":"sign_in"}));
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
    s.call(&page, chats(json!({"go_on":{"chat":chat}})))
        .await
        .ok();
    ended(&s, chat).await;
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
    for _ in 0..7 {
        begin(&s, &page).await;
        s.clock.advance(1);
    }
    assert_eq!(fake.ended(), [1]);
    assert_eq!(fake.begun().len(), 7);
    for id in 2..=7 {
        fake.prepare(vec![]);
        s.call(&page, say(id, "one")).await.ok();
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
    s.clock.advance(600_000);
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
        said.ok();
        expected += 1 + usize::from(!asked.ok().is_null());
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
            Op::Whoami
            | Op::SignOn { .. }
            | Op::RunsOn
            | Op::SignOff
            | Op::WhoseRun
            | Op::Retired { .. }
            | Op::Next { .. }
            | Op::List(_)
            | Op::Areas { .. }
            | Op::Projects
            | Op::Mine
            | Op::View { .. }
            | Op::Comments { .. }
            | Op::File { .. }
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
            | Op::Create { .. }
            | Op::Edit(_)
            | Op::EditIssue { .. }
            | Op::Relate { .. }
            | Op::Unrelate { .. }
            | Op::Resolve { .. }
            | Op::Done { .. }
            | Op::Learn { .. }
            | Op::Heard { .. }
            | Op::Run(_)
            | Op::Told { .. } => "nothing",
            Op::Owner(one) => match one {
                OwnerOp::AddTeam { .. }
                | OwnerOp::AddProject(_)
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
                | OwnerOp::Undo { .. }
                | OwnerOp::Trash(_)
                | OwnerOp::PutBack(_)
                | OwnerOp::EmptyTrash(_)
                | OwnerOp::JoinLabels { .. }
                | OwnerOp::FileIssue { .. }
                | OwnerOp::CallOwner { .. }
                | OwnerOp::SetSecondBackupFolder { .. }
                | OwnerOp::BackUpNow => "nothing",
            },
            Op::Window(one) => match one {
                WindowOp::Rows(_)
                | WindowOp::Basics
                | WindowOp::History { .. }
                | WindowOp::ChangesSince { .. }
                | WindowOp::Trash
                | WindowOp::BeforeTrash(_)
                | WindowOp::BeforeJoin { .. }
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
                | WindowOp::Hooks
                | WindowOp::HookChange { .. }
                | WindowOp::ChangeHooks { .. }
                | WindowOp::PickFolder { .. }
                | WindowOp::SaveAs { .. }
                | WindowOp::OpenLink { .. }
                | WindowOp::OpenFile { .. }
                | WindowOp::ShowInFinder { .. }
                | WindowOp::NewWindow { .. }
                | WindowOp::SignIn { .. }
                | WindowOp::GitHub
                | WindowOp::ReposToChoose
                | WindowOp::AtLogin { .. }
                | WindowOp::MacShows
                | WindowOp::AskForNotices
                | WindowOp::OpenNoticeSettings => "nothing",
                WindowOp::Chats(chat) => match chat {
                    ChatOp::New { .. }
                    | ChatOp::Say { .. }
                    | ChatOp::GoOn { .. }
                    | ChatOp::AskAgain { .. } => "starts",
                    ChatOp::Models => "asks",
                    ChatOp::List(_)
                    | ChatOp::Open { .. }
                    | ChatOp::Stop { .. }
                    | ChatOp::Tune { .. }
                    | ChatOp::Model { .. }
                    | ChatOp::Rename { .. }
                    | ChatOp::Usual { .. }
                    | ChatOp::WhoWorks => "nothing",
                },
            },
        }
    }
    let (s, page, fake) = talking();
    let mut starts = Vec::new();
    let mut asks = Vec::new();
    for op in common::window_ops::window_ops("word") {
        let index = common::window_ops::window_place(&op);
        let op = Op::Window(op);
        let may = kind(&op);
        if may == "starts" && !fake.begun().is_empty() {
            // Even a follow-up must start one here, so each is seen by itself.
            s.call(&page, chats(json!({"stop":{"chat":1}}))).await.ok();
        }
        let before = (fake.begun().len(), fake.sent().len(), fake.looks());
        let answer = s.call(&page, json!(op)).await;
        let after = (fake.begun().len(), fake.sent().len(), fake.looks());
        match may {
            "starts" => {
                answer.ok();
                starts.push(index);
                let sends = !matches!(op, Op::Window(WindowOp::Chats(ChatOp::New { .. })));
                assert_eq!(
                    after,
                    (before.0 + 1, before.1 + usize::from(sends), before.2),
                    "{op:?}"
                );
            }
            "asks" => {
                answer.ok();
                asks.push(index);
                assert_eq!(after, (before.0, before.1, before.2 + 1));
            }
            _ => assert_eq!(after, before, "{op:?}"),
        }
    }
    assert_eq!(starts, [39, 40, 41, 42]);
    assert_eq!(asks, [36]);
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
    let data = tokio::time::timeout(Duration::from_secs(5), body.frame())
        .await
        .unwrap()
        .unwrap()
        .unwrap()
        .into_data()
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
async fn a_page_that_stands_still_gets_the_whole_answer_after_a_gap() {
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
    assert_eq!(last["whole"], true);
    assert_eq!(last["words"], format!("a{}", "b".repeat(5000)));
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
    s.call(
        &page,
        json!({"owner":{"empty_trash":[{"kind":"chat","id":"1","at":s.store.now()}]}}),
    )
    .await
    .ok();
    assert!(!path.exists());
}

#[tokio::test]
async fn a_start_clears_only_empty_numbered_folders_and_never_follows_a_link() {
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
    assert!(!s.file("chats/2").exists());
    for name in ["1", "3/kept", "04", "other", "5"] {
        assert!(s.file(&format!("chats/{name}")).exists());
    }
}

#[tokio::test]
async fn an_account_in_use_by_a_chat_cannot_be_removed() {
    let (s, page, _) = talking();
    let chat = begin(&s, &page).await;
    let remove =
        json!({"window":{"remove_account":{"account":{"program":"claude","id":null},"moves":[]}}});
    let result = s.call(&page, remove.clone()).await;
    assert!(
        result.status >= 400 && result.body["message"].as_str().unwrap().contains("chat"),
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
    let model = s.asks(&json!({"chats":"models"})).ok()[0]["id"].clone();
    let chat = s
        .asks(&json!({"chats":{"new":{"model":model}}}))
        .ok()
        .as_i64()
        .unwrap();
    s.window(&say(chat, "private words")).ok();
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
                && !nonlinear_wire::paid().any(|key| key == name)
        );
    }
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
    let folder = s.store.dir().join("chats/1");
    fs::create_dir_all(&folder).unwrap();
    fs::write(folder.join("AGENTS.md"), "kept").unwrap();
    let chat = begin(&s, &page).await;
    s.call(&page, say(chat, "one")).await.ok();
    assert!(fake.begun().is_empty());
    assert_eq!(page_of(&s, &page, chat).await["said"][0]["state"], "waits");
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
