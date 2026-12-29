//! Undo and the trash, as the server has a hand in them: the keys of whoever is retired, the
//! copies of files, and finishing what was cut off.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs::{self, File, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, SystemTime};

use axum::body::Body;
use axum::http::Method;
use common::open::{Open, open};
use common::{Agent, Server, request};
use futures_util::stream;
use http_body_util::BodyExt;
use nonlinear_core::testing::{owner_ctx, shown};
use nonlinear_core::{CoreError, Home, Limits, Spot, Store, Trouble};
use nonlinear_server::{AskedOfMac, Jobs};
use nonlinear_wire::{PLACE_HEADER, Place, TrashId, TrashKind, name_key};
use rusqlite::Connection;
use serde_json::{Value, json};
use uuid::Uuid;

// ---- The keys of the crew ----

fn retired(on: &str, id: i64) -> Value {
    json!({ "owner": { on: [{ "kind": "crew", "id": id.to_string() }] } })
}

/// Whether a key opens anything.
async fn opens(s: &Server, key: &str) -> bool {
    let who = Agent {
        key: key.into(),
        ..s.owner()
    };
    s.call(&who, json!("whoami")).await.status == 200
}

#[tokio::test]
async fn whoever_is_retired_has_no_key_and_whoever_comes_back_a_new_one() {
    let s = Server::new();
    let old = s.agent("agent-a").await.key;
    s.agent("agent-b").await;
    let owner = s.owner();
    let there = || s.keys().get(&name_key("agent-a")).cloned();
    let undo = async |events: Value| {
        let undo = json!({ "owner": { "undo": { "event": events[0] } } });
        s.call(&owner, undo).await.ok()["events"].clone()
    };

    let events = s.call(&owner, retired("trash", 1)).await.ok();
    assert_eq!(there(), None);
    assert!(!opens(&s, &old).await);
    // Taking that back is the same as bringing them back.
    let events = undo(events).await;
    let second = there().unwrap();
    assert_ne!(second, old);
    assert!(opens(&s, &second).await && !opens(&s, &old).await);
    undo(events).await;
    assert_eq!(there(), None);
    assert!(!opens(&s, &second).await);
    let request = Uuid::new_v4();
    let reply = s.repeat(&owner, request, retired("put_back", 1)).await.ok();
    assert_eq!(
        reply["needs_account"],
        json!([{ "id": 1, "name": "agent-a" }])
    );
    // A repeat gets the same answer even if somebody has chosen one since.
    let usual = nonlinear_wire::WhichAccount {
        program: nonlinear_wire::AiProgram::Claude,
        id: None,
    };
    s.store.move_crew(&owner_ctx(), &[1], usual).unwrap();
    assert_eq!(
        s.repeat(&owner, request, retired("put_back", 1)).await.ok(),
        reply
    );
    let third = there().unwrap();
    assert!(opens(&s, &third).await && !opens(&s, &second).await);
    // Nobody else hears of any of it.
    assert_eq!(s.keys().len(), 2);
    assert!(opens(&s, &s.key_of("agent-b")).await);
    // The next start finds all of it in order.
    let keys = s.keys();
    let s = s.again();
    assert_eq!(s.keys(), keys);
}

#[tokio::test]
async fn a_name_that_is_taken_back_goes_back_in_the_file_with_the_keys_too() {
    let s = Server::new();
    let key = s.agent("agent-a").await.key;
    let name = json!({ "field": "name", "from": "agent-a", "to": "agent-m" });
    let edit = json!({ "edit": [{ "what": { "crew": 1 }, "changes": [name] }] });
    let events = s.call(&s.owner(), edit).await.ok();
    assert_eq!(s.key_of("agent-m"), key);
    let undo = json!({ "owner": { "undo": { "event": events[0] } } });
    s.call(&s.owner(), undo).await.ok();
    assert_eq!(s.key_of("agent-a"), key);
    assert_eq!(s.keys().len(), 1);
}

/// What an agent sends. By the time it arrives, its key has been looked at, and it is retired.
fn sent_too_late(s: &Server, crew: i64, bytes: Vec<u8>) -> Body {
    let store = Arc::clone(&s.store);
    Body::from_stream(stream::once(async move {
        store.trash(&owner_ctx(), TrashKind::Crew, &crew.to_string())?;
        Ok::<_, CoreError>(bytes)
    }))
}

#[tokio::test]
async fn whoever_is_retired_while_their_request_arrives_is_nobody_that_is_known() {
    let s = Server::new();
    let (a, b) = (s.agent("agent-a").await, s.agent("agent-b").await);
    let id = s.issue("one").await;
    // There is something that the agent hasn't heard yet.
    let ask = json!({ "ask": { "issue": id, "question": "Which one?" } });
    let ask = s.call(&a, ask).await.ok();
    let answer = json!({ "owner": { "answer": { "ask": ask, "answer": "That one." } } });
    s.call(&s.owner(), answer).await.ok();
    let look = json!({ "view": { "id": id } });
    assert!(s.call(&a, look.clone()).await.notice().is_some());

    let look = json!({ "request_id": Uuid::new_v4(), "place": a.place(), "op": look });
    let look = sent_too_late(&s, 1, serde_json::to_vec(&look).unwrap());
    let call = request(Method::POST, "/v1/call", Some(&a.key));
    let refused = s.send(call.body(look).unwrap()).await;
    assert_eq!(refused.notice(), None);
    assert_eq!(refused.stand_down(), Some("retired"));
    assert_eq!(refused.refused(409), nonlinear_wire::retired("agent-a"));
    let file = request(Method::PUT, "/v1/blobs", Some(&b.key));
    let file = file.body(sent_too_late(&s, 2, b"hello".into())).unwrap();
    assert_eq!(
        s.send(file).await.refused(409),
        nonlinear_wire::retired("agent-b")
    );
    assert_eq!(s.one::<i64>("SELECT count(*) FROM sent_files"), 0);
}

#[tokio::test]
async fn a_retired_agent_gets_no_word_about_an_earlier_try() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    let claim = json!({ "claim": { "id": s.issue("one").await } });
    let call = json!({ "request_id": Uuid::new_v4(), "place": a.place(), "op": claim });
    let body = sent_too_late(&s, 1, serde_json::to_vec(&call).unwrap());
    let request = request(Method::POST, "/v1/call", Some(&a.key));
    let refused = s.send(request.body(body).unwrap()).await;
    assert_eq!(refused.stand_down(), Some("retired"));
    assert_eq!(refused.body.get("nothing_done"), None, "{}", refused.body);
}

/// Whether the disk that every folder called `asleep` is on was asked for something, and
/// whether it answers.
static ASKED: AtomicBool = AtomicBool::new(false);
static ANSWERS: AtomicBool = AtomicBool::new(false);

fn look_up_on_a_slow_disk(place: &Place) -> Result<Spot, CoreError> {
    if place.folder.ends_with("asleep") {
        ASKED.store(true, Ordering::SeqCst);
        while !ANSWERS.load(Ordering::SeqCst) {
            thread::sleep(Duration::from_millis(1));
        }
    }
    Spot::look_up(place)
}

#[tokio::test]
async fn whoever_is_retired_while_their_folder_is_looked_up_gets_no_file() {
    let s = Server::with(|settings| settings.look_up = look_up_on_a_slow_disk);
    let a = s.agent("agent-a").await;
    let file = request(Method::PUT, "/v1/blobs", Some(&a.key));
    let sent = s.send(file.body(Body::from("hello")).unwrap()).await.ok();
    let path = format!("/v1/blobs/{}", sent["sha"].as_str().unwrap());
    let fetch = |place: Value| {
        let file = request(Method::GET, &path, Some(&a.key));
        let file = file.header(PLACE_HEADER, place.to_string());
        file.body(Body::empty()).unwrap()
    };
    assert_eq!(s.raw(fetch(a.place())).await.status(), 200);

    let fetch = fetch(a.at(&s.folder("asleep")).place());
    let retire = async {
        // Its key has been looked at by then.
        while !ASKED.load(Ordering::SeqCst) {
            tokio::time::sleep(Duration::from_millis(1)).await;
        }
        let trashed = s.store.trash(&owner_ctx(), TrashKind::Crew, "1");
        ANSWERS.store(true, Ordering::SeqCst);
        trashed.unwrap();
    };
    let (refused, ()) = tokio::join!(s.raw(fetch), retire);
    assert_eq!(refused.status(), 409);
    let why = refused.into_body().collect().await.unwrap().to_bytes();
    let why: Value = serde_json::from_slice(&why).unwrap();
    assert_eq!(why["message"], nonlinear_wire::retired("agent-a"));
}

/// As long as the file still has the key of somebody who is retired, nobody comes back.
#[tokio::test]
async fn a_key_that_could_not_be_taken_out_of_the_file_goes_as_soon_as_it_can() {
    let s = Server::new();
    let old = s.agent("agent-a").await.key;
    let owner = s.owner();
    let close = |mode| {
        fs::set_permissions(s.store.dir(), Permissions::from_mode(mode)).unwrap();
    };
    close(0o500);
    let why = s.call(&owner, retired("trash", 1)).await.refused(500);
    assert!(why.starts_with("The agent is retired"), "{why}");
    assert!(why.contains("every 30 seconds"), "{why}");
    assert!(!opens(&s, &old).await);
    let why = s.call(&owner, retired("put_back", 1)).await.refused(500);
    assert!(why.starts_with("Nothing was done"), "{why}");
    close(0o700);
    Jobs::new(Arc::clone(&s.app)).round();
    assert_eq!(s.keys().len(), 0);
    s.call(&owner, retired("put_back", 1)).await.ok();
    assert!(opens(&s, &s.key_of("agent-a")).await);
}

// ---- What is left of a file ----

/// A word that is nowhere else, and what the file system can still tell of it.
const WORD: &str = "Zyrkonfluxes";
const TRACE: &[u8] = b"yrkonflux";

/// Every file in a folder, however deep, in which the word is, or that is called like it.
fn traces(dir: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for entry in fs::read_dir(dir).unwrap().map(Result::unwrap) {
        let path = entry.path();
        if entry.file_name().to_string_lossy().contains(WORD) {
            found.push(path.clone());
        }
        if entry.file_type().unwrap().is_dir() {
            found.extend(traces(&path));
        } else if let Ok(bytes) = fs::read(&path)
            && bytes.windows(TRACE.len()).any(|part| part == TRACE)
        {
            found.push(path);
        }
    }
    found
}

/// Has the Mac show or open a copy of an attachment, and gives back where that is.
fn copy_of(s: &Open, how: &str, id: i64) -> PathBuf {
    s.asks(&json!({ how: { "id": id } })).ok();
    match s.desk.asked().pop() {
        Some(AskedOfMac::OpenFile { path } | AskedOfMac::ShowInFinder { path }) => path,
        other => panic!("{other:?}"),
    }
}

fn of_the_owner(s: &Open, op: &str, these: &[(&str, String)]) -> Value {
    let these: Vec<TrashId> = these
        .iter()
        .map(|(kind, id)| TrashId {
            kind: serde_json::from_value(json!(kind)).unwrap(),
            id: id.clone(),
        })
        .collect();
    let these = match op {
        "empty_trash" => json!(shown(&s.store, &these)),
        _ => json!(these),
    };
    s.window(&json!({ "owner": { op: these } })).ok()
}

#[test]
fn removing_unsent_words_needs_a_yes_to_the_same_drafts() {
    let s = open();
    let id = s.issue("One");
    of_the_owner(&s, "trash", &[("issue", id.clone())]);
    let these = shown(
        &s.store,
        &[TrashId {
            kind: TrashKind::Issue,
            id: id.clone(),
        }],
    );
    let key = format!("draft.{id}.comment");
    let write = |key: &str, there, text| {
        s.store
            .set_draft(
                &owner_ctx(),
                key,
                there,
                json!({"from":"", "text":text}),
                None,
            )
            .unwrap()
    };
    write(&key, None, "One");
    let ask = |op: Value| {
        let answer = s.window(&json!({"owner":{"empty_trash":op}}));
        let message = answer.refused(409);
        assert!(!message.contains("draft."), "{message}");
        (
            message,
            answer.json()["detail"]["shown"]
                .as_str()
                .unwrap()
                .to_owned(),
        )
    };
    let (message, mark) = ask(json!(these));
    assert!(
        message.contains(&format!("You had begun to write a comment on {id}.")),
        "{message}"
    );
    let confirm = |mark: &str| json!({"these":these,"anyway":mark});
    write(&key, Some("One"), "Two");
    let (_, second) = ask(confirm(&mark));
    assert_ne!(mark, second);
    for n in 1..=12 {
        write(&format!("draft.{id}.line {n}"), None, "A line");
    }
    let (message, last) = ask(confirm(&second));
    assert_eq!(message.matches("You had begun").count(), 10, "{message}");
    assert!(message.contains("and 3 more"), "{message}");
    assert_ne!(second, last);
    let ok = s
        .window(&json!({"owner":{"empty_trash":confirm(&last)}}))
        .ok();
    assert_eq!(ok, json!({"removed":1,"finished":true,"changed_copies":0}));
    assert!(s.store.drafts().unwrap().is_empty());
}

#[test]
fn the_copies_of_a_file_go_when_it_is_removed_for_good() {
    let s = open();
    let words = format!("{WORD}\n");
    let (gone, stays) = (s.issue("one"), s.issue("two"));
    let its = s.attach(&gone, &format!("{WORD}.text"), words.as_bytes());
    // The same file under another name, on something that stays.
    let other = s.attach(&stays, "a.b.TXT", words.as_bytes());
    let copies = ["open_file", "show_in_finder"].map(|how| copy_of(&s, how, its));
    let theirs = ["open_file", "show_in_finder"].map(|how| copy_of(&s, how, other));
    assert_ne!(theirs[0], theirs[1]);
    // One that the owner has written into is theirs, and the next one is another copy.
    let changed = copies[0].clone();
    fs::set_permissions(&changed, Permissions::from_mode(0o600)).unwrap();
    fs::write(&changed, "My own words.").unwrap();
    let again = copy_of(&s, "open_file", its);
    assert_ne!(again, changed);

    let one = [("issue", gone)];
    of_the_owner(&s, "trash", &one);
    // In the trash it can come back, and so it is all still there. So can the other one, also
    // after this one was removed.
    assert!(again.exists());
    of_the_owner(&s, "trash", &[("file", other.to_string())]);
    let emptied = of_the_owner(&s, "empty_trash", &one);
    let answer = json!({ "removed": 1, "finished": true, "changed_copies": 1 });
    assert_eq!(emptied, answer);
    assert!(!again.exists() && !again.parent().unwrap().exists());
    assert_eq!(fs::read_to_string(&changed).unwrap(), "My own words.");
    for copy in &theirs {
        assert_eq!(fs::read_to_string(copy).unwrap(), words);
    }
    // One that was told of before isn't told of again with something else.
    let one = [("issue", s.issue("three"))];
    of_the_owner(&s, "trash", &one);
    let emptied = of_the_owner(&s, "empty_trash", &one);
    let answer = json!({ "removed": 1, "finished": true, "changed_copies": 0 });
    assert_eq!(emptied, answer);
}

/// Everything that a file, an issue and a comment leave behind while the server runs: the
/// database and its log, the events, the saved replies, the files, the copies, and what the
/// server writes down.
#[test]
fn nothing_in_the_folder_says_what_was_removed() {
    let mut s = open();
    let id = s.issue(WORD);
    let word = |n: u32| format!("{WORD} number {n}");
    let file = s.attach(&id, &format!("{WORD}.txt"), word(1).as_bytes());
    for how in ["open_file", "show_in_finder"] {
        copy_of(&s, how, file);
    }
    let key = s.crew_key();
    s.call(&key, &json!({ "claim": { "id": id } })).ok();
    for n in 2..20 {
        let comment = json!({ "comment": { "id": id, "body": word(n) } });
        s.call(&key, &comment).ok();
    }
    s.call(&key, &json!({ "unclaim": { "id": id, "reason": null } }))
        .ok();
    s.asks(&json!({ "history": { "issue": id, "before": null, "limit": 100 } }))
        .ok();
    assert!(traces(s.store.dir()).len() >= 3);

    let one = [("issue", id)];
    of_the_owner(&s, "trash", &one);
    let emptied = of_the_owner(&s, "empty_trash", &one);
    assert_eq!(emptied["finished"], true);
    // The backup at the start was made before there was any of it.
    assert_eq!(traces(s.store.dir()), [] as [PathBuf; 0]);
    assert!(!s.lines.all().iter().any(|line| line.contains(WORD)));
    s.stop();
    assert_eq!(traces(s.store.dir()), [] as [PathBuf; 0]);
}

/// An agent sends a file, and then it may not attach it. Nobody empties anything after that.
#[tokio::test]
async fn a_file_that_nobody_attached_goes_by_itself() {
    let s = Server::new();
    let (sha, _) = s
        .store
        .save_blob(&owner_ctx(), &b"Never attached"[..])
        .unwrap();
    let path = s.store.blob_path(&sha).unwrap();
    let mut jobs = Jobs::new(Arc::clone(&s.app));
    let mut round = |hours: i64| {
        s.clock.advance(hours * 3_600_000);
        jobs.round();
        if let Some(backup) = jobs.last_backup() {
            backup.recv().unwrap().unwrap();
        }
        path.exists()
    };
    assert!(round(0));
    assert!(round(23));
    // It is looked for once a day.
    assert!((0..25).any(|_| !round(1)));
}

/// Somebody else reads the database meanwhile, such as a backup. The words are gone for
/// everybody at once, and the regular jobs take the traces away as soon as they can.
#[tokio::test]
async fn the_jobs_finish_an_emptying_that_was_held_up() {
    let s = Server::new();
    let id = s.issue(WORD).await;
    s.call(&s.owner(), json!({ "comment": { "id": id, "body": WORD } }))
        .await
        .ok();
    let reader = Connection::open(s.file("nonlinear.db")).unwrap();
    reader.execute_batch("BEGIN").unwrap();
    let look = "SELECT title FROM issues";
    let title: String = reader.query_row(look, [], |r| r.get(0)).unwrap();
    assert_eq!(title, WORD);

    let these = json!([{ "kind": "issue", "id": id }]);
    s.call(&s.owner(), json!({ "owner": { "trash": these } }))
        .await
        .ok();
    let these = serde_json::from_value::<Vec<TrashId>>(these).unwrap();
    let these = json!({ "owner": { "empty_trash": shown(&s.store, &these) } });
    let emptied = s.call(&s.owner(), these).await.ok();
    let answer = json!({ "removed": 1, "finished": false, "changed_copies": 0 });
    assert_eq!(emptied, answer);
    let trash = || s.store.trashed().unwrap();
    assert_eq!((trash().items.len(), trash().unfinished), (0, true));
    // Something was wrong before. Whether that is over nobody can say as long as this waits.
    s.store.tell_trouble(Trouble::Emptying, true).unwrap();
    let mut jobs = Jobs::new(Arc::clone(&s.app));
    jobs.round();
    assert!(trash().unfinished);
    assert_eq!(notices(&s.store), 1);
    // That it has to wait is no trouble to tell of.
    let lines = s.lines.all();
    assert!(
        !lines.iter().any(|line| line.contains("failed")),
        "{lines:?}"
    );
    // The first backup, which began in that round, is somebody who reads too.
    jobs.last_backup().unwrap().recv().unwrap().unwrap();
    drop(reader);
    jobs.round();
    assert!(!trash().unfinished);
    assert_eq!(notices(&s.store), 0);
    let backups = s.store.dir().join("backups");
    let mut left = traces(s.store.dir());
    left.retain(|path| !path.starts_with(&backups));
    assert_eq!(left, [] as [PathBuf; 0]);
    assert_eq!(s.store.search(WORD, 10).unwrap(), []);
}

/// The owner removes an issue while an agent is at work on it, in a folder that is called like
/// it. The regular jobs take that name away once the agent has signed off.
#[tokio::test]
async fn the_jobs_forget_the_folder_of_an_agent_that_has_left() {
    let s = Server::new();
    let id = s.issue(&format!("Find {WORD}")).await;
    let work = tempfile::tempdir().unwrap();
    let folder = work
        .path()
        .join(s.store.view_issue(&id).unwrap().branch_name);
    fs::create_dir(&folder).unwrap();
    let agent = s.agent("agent-a").await.at(&folder.canonicalize().unwrap());
    let on = json!({ "sign_on": { "hooked": false, "wrapped": false, "take_over": false } });
    s.call(&agent, on).await.ok();
    s.call(&agent, json!({ "claim": { "id": id } })).await.ok();
    let since = s.store.view_issue(&id).unwrap().claim.unwrap().since;
    let held_by = json!({ "crew": "agent-a", "since": since });
    let goes = json!([{ "kind": "issue", "id": id, "held_by": held_by }]);
    s.call(&s.owner(), json!({ "owner": { "trash": goes } }))
        .await
        .ok();
    let these = [TrashId {
        kind: TrashKind::Issue,
        id,
    }];
    let these = json!({ "owner": { "empty_trash": shown(&s.store, &these) } });
    let emptied = s.call(&s.owner(), these).await.ok();
    assert_eq!(emptied["finished"], true);

    let mut jobs = Jobs::new(Arc::clone(&s.app));
    let mut round = || {
        jobs.round();
        // It reads the database, and nothing of it can be written over as long.
        if let Some(backup) = jobs.last_backup() {
            backup.recv().unwrap().unwrap();
            fs::remove_dir_all(s.file("backups")).unwrap();
        }
        traces(s.store.dir()).len()
    };
    assert!((0..3).all(|_| round() > 0));
    assert_eq!(notices(&s.store), 0);
    s.call(&agent, json!("sign_off")).await.ok();
    assert_eq!(round(), 0);
}

/// Each attempt can write as much as the whole database twice. Here it is a file that can't
/// be removed.
#[tokio::test]
async fn an_emptying_that_fails_is_tried_less_and_less_often() {
    let s = Server::new();
    let id = s.issue("Has a file").await;
    let (sha, _) = s.store.save_blob(&owner_ctx(), &b"Locked"[..]).unwrap();
    s.store.attach(&owner_ctx(), &id, "a.csv", &sha).unwrap();
    let folder = s.store.blob_path(&sha).unwrap();
    let folder = folder.parent().unwrap();
    let lock = |mode| fs::set_permissions(folder, Permissions::from_mode(mode)).unwrap();
    let these = json!([{ "kind": "issue", "id": id }]);
    s.call(&s.owner(), json!({ "owner": { "trash": these } }))
        .await
        .ok();
    let these = serde_json::from_value::<Vec<TrashId>>(these).unwrap();
    let these = json!({ "owner": { "empty_trash": shown(&s.store, &these) } });
    lock(0o500);
    let emptied = s.call(&s.owner(), these).await.ok();
    assert_eq!(emptied["finished"], false);

    let mut jobs = Jobs::new(Arc::clone(&s.app));
    let mut round = || {
        jobs.round();
        if let Some(backup) = jobs.last_backup() {
            backup.recv().unwrap().unwrap();
        }
        s.clock.advance(30_000);
    };
    let name = "clearing away what was removed from the trash failed";
    let failed = || {
        s.lines
            .all()
            .iter()
            .filter(|line| line.contains(name))
            .count()
    };
    // In half minutes.
    let mut tried = Vec::new();
    for at in 0..=500 {
        let before = failed();
        round();
        if failed() > before {
            tried.push(at);
        }
    }
    assert_eq!(tried, [0, 1, 3, 7, 15, 31, 63, 127, 247, 367, 487]);

    // One notice in all that time, which says what it is about.
    let told = || -> Vec<String> {
        let asks = s.store.open_asks().unwrap().into_iter();
        asks.map(|ask| ask.question)
            .filter(|text| !text.contains("backup"))
            .collect()
    };
    let one = told();
    assert_eq!(one.len(), 1, "{one:?}");
    assert!(one[0].starts_with("What you removed from the trash is gone"));
    assert!(one[0].contains("no file in there is locked"), "{}", one[0]);

    lock(0o700);
    (0..120).for_each(|_| round());
    assert_eq!(told(), [""; 0]);
    assert!(!s.store.has_traces().unwrap());
}

/// How many notices there are that an emptying couldn't be finished.
fn notices(store: &Store) -> usize {
    let asks = store.open_asks().unwrap().into_iter();
    asks.filter(|ask| ask.question.starts_with("What you removed from the trash"))
        .count()
}

/// Why the second of two files stays for a while, or for good.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Stays {
    SentAgain,
    /// It may be of a newer copy of the data.
    AnotherTime,
}

/// The owner did what the notice asks for, or it was over by itself. A file that stays for
/// another reason is no reason to ask for it any longer: that can be for good.
#[tokio::test]
async fn a_notice_about_an_emptying_goes_although_a_file_stays() {
    for stays in [Stays::SentAgain, Stays::AnotherTime] {
        for no_room in [false, true] {
            let case = format!("{stays:?}, no room: {no_room}");
            let s = Server::new();
            let id = s.issue("Has two files").await;
            let files = ["the first", "the second"].map(|words| {
                let (sha, _) = s.store.save_blob(&owner_ctx(), words.as_bytes()).unwrap();
                s.store.attach(&owner_ctx(), &id, "a.csv", &sha).unwrap();
                s.store.blob_path(&sha).unwrap()
            });
            let lock = |file: &Path, mode| {
                fs::set_permissions(file.parent().unwrap(), Permissions::from_mode(mode)).unwrap();
            };
            let these = [TrashId {
                kind: TrashKind::Issue,
                id,
            }];
            s.store
                .trash(&owner_ctx(), TrashKind::Issue, &these[0].id)
                .unwrap();
            if stays == Stays::SentAgain {
                s.store.save_blob(&owner_ctx(), &b"the second"[..]).unwrap();
            }
            // For as long as nothing works, the second one can't go either.
            files.iter().for_each(|file| lock(file, 0o500));

            // The same folder on a disk that is as good as full.
            let Server {
                dir,
                clock,
                store,
                app,
                router,
                ..
            } = s;
            drop((store, app, router));
            let limits = Limits {
                keep_free: if no_room { 3_000_000_000_000_000 } else { 0 },
                ..Limits::default()
            };
            let home = Home::open(dir.path()).unwrap();
            let store = Store::open_with_limits(home, clock.clone(), limits).unwrap();
            store.start_worked().unwrap();
            let emptied = store.empty_trash(&owner_ctx(), &shown(&store, &these));
            assert!(!emptied.unwrap().finished, "{case}");
            store.tell_trouble(Trouble::Emptying, true).unwrap();
            drop(store);

            let s = Server::on(dir, clock.clone(), clock, |_| ());
            let mut jobs = Jobs::new(Arc::clone(&s.app));
            let mut round = |minutes: i64| {
                s.clock.advance(minutes * 60_000);
                jobs.round();
                if let Some(backup) = jobs.last_backup() {
                    backup.recv().unwrap().unwrap();
                }
            };
            (0..5).for_each(|_| round(60));
            assert_eq!(notices(&s.store), 1, "{case}: it is still locked");

            files.iter().for_each(|file| lock(file, 0o700));
            if stays == Stays::AnotherTime {
                let second = File::options().write(true).open(&files[1]).unwrap();
                second.set_modified(SystemTime::UNIX_EPOCH).unwrap();
            }
            round(60);
            assert_eq!(files.each_ref().map(|file| file.exists()), [false, true]);
            assert_eq!(notices(&s.store), 0, "{case}");
            // It still says that a file stays, and looks at it in every round.
            let trash = s.store.trashed().unwrap();
            let stay = trash.files_that_stay;
            let both = (stay.sent_again, stay.maybe_of_a_newer_copy);
            let sent = stays == Stays::SentAgain;
            assert_eq!(both, (sent.into(), (!sent).into()), "{case}");
            assert!(trash.unfinished, "{case}");
            fs::remove_file(&files[1]).unwrap();
            round(0);
            assert!(!s.store.has_traces().unwrap(), "{case}");
        }
    }
}

#[tokio::test]
async fn five_thousand_folders_can_be_counted_and_taken_away_also_at_a_start() {
    use nonlinear_server::{StandIn, Window};
    use nonlinear_wire::{ChatPlace, CopyKind, NewChat};
    use rustix::fs::{Mode, OFlags, mkdirat, open, openat};
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = window.key.clone();
    let s = Server::with(|given| given.window = Some(window));
    let page = Agent { key, ..s.owner() };
    let chat = s
        .store
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Account {
                    program: nonlinear_wire::AiProgram::Claude,
                    account: None,
                },
                model: "1".into(),
            },
        )
        .unwrap();
    let id = chat.to_string();
    let folder = s.file(&format!("chats/{id}"));
    fs::create_dir_all(&folder).unwrap();
    s.store.trash(&owner_ctx(), TrashKind::Chat, &id).unwrap();
    let flags = OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let mut here = open(&folder, flags, Mode::empty()).unwrap();
    for _ in 0..5000 {
        mkdirat(&here, "d", Mode::RWXU).unwrap();
        here = openat(&here, "d", flags, Mode::empty()).unwrap();
    }
    drop(
        openat(
            &here,
            "file",
            OFlags::CREATE | OFlags::WRONLY,
            Mode::RUSR | Mode::WUSR,
        )
        .unwrap(),
    );

    drop(here);
    let trash = s.call(&page, json!({"window":"trash"})).await.ok();
    assert_eq!(trash["items"][0]["holds"]["folder"]["files"], 1);

    // The server ended between emptying the database and taking the folder away.
    let these = [TrashId {
        kind: TrashKind::Chat,
        id,
    }];
    s.store
        .empty_trash(&owner_ctx(), &shown(&s.store, &these))
        .unwrap();
    let _again = s.again();
    assert!(!folder.exists());
}

#[tokio::test]
async fn a_pause_before_taking_away_copies_is_quiet() {
    let s = Server::new();
    let id = Uuid::new_v4();
    let empty = json!({"owner":{"empty_trash":[]}});
    s.repeat(&s.owner(), id, empty.clone()).await.ok();
    // A repeated request can reach the copies even during a pause.
    s.app.stop_chats().unwrap();
    s.repeat(&s.owner(), id, empty).await.ok();
    let lines = s.lines.all();
    assert!(
        !lines.iter().any(|line| line.contains("taking away copies")),
        "{lines:?}"
    );
}
