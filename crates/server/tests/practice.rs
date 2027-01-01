//! Two boards can have the same issue number. Neither takes the other's keys.
#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;

use common::open::{Sender, crew, issue, open};
use nonlinear_core::{Home, Store, SystemClock, testing::owner_ctx};
use nonlinear_server::Answers;
use serde_json::{Value, json};
use std::{fs, sync::Arc};

#[test]
fn the_owner_and_the_crew_try_things_only_in_the_copy() {
    let s = open();
    assert_eq!(s.asks(&json!("practice_look")).ok(), Value::Null);
    let folder = s.dir.path().join("data Practice");
    let id = s.issue("real");
    let old = {
        let copy = Store::open(Home::open(&folder).unwrap(), Arc::new(SystemClock)).unwrap();
        copy.add_team(&owner_ctx(), "TST", "Test").unwrap();
        let (_, key) = copy.add_crew(&owner_ctx(), crew("agent-a")).unwrap();
        assert_eq!(issue(&copy, "copy"), id);
        let after: i64 = common::one(&copy, "SELECT max(id) FROM events");
        let note = json!({"since":1,"filled":"made_up","agents":false,"after":after});
        fs::write(folder.join("practice.json"), note.to_string()).unwrap();
        key
    };
    s.asks(&json!("practice_open")).ok();
    let copy = s.desk.windows_of_copies().pop().unwrap();
    let page = Sender::page_of(&copy);
    let view = json!({"view":{"id":id}});
    let comment = json!({"comment":{"id":id,"body":"only here","outside":false}});
    assert_eq!(page.call(&view).ok()["title"], "copy");
    page.call(&comment).ok();
    page.asks(&json!({"open_link":{"url":"https://linear.app/test/issue/TST-1"}}))
        .ok();
    for op in [
        json!({"open_file":{"id":1,"version":null,"as_it_is":false}}),
        json!({"save_as":{"id":1,"version":null,"as_it_is":false}}),
        json!({"show_in_finder":{"id":1,"version":null,"as_it_is":false}}),
    ] {
        assert_ne!(page.asks(&op).status, 403, "{op}");
    }
    page.asks(&json!("practice_open")).refused(403);
    page.asks(&json!("ask_for_notices")).refused(403);
    page.call(&json!({"owner":"back_up_now"})).refused(403);
    let program = |key: &str, op: &Value| {
        Sender {
            port: copy.port,
            key,
            is_page: false,
        }
        .call(op)
    };
    program(&s.crew_key(), &view).refused(401);
    program(&old, &comment).refused(401);
    let read = fs::read_to_string(folder.join("read.key")).unwrap();
    program(&read, &view).ok();
    program(&read, &comment).refused(403);
    assert!(!folder.join("keys.json").exists());
    s.asks(&json!({"practice_agents":{"on":true,"since":1}}))
        .ok();
    let keys: Value = serde_json::from_slice(&fs::read(folder.join("keys.json")).unwrap()).unwrap();
    let agent = keys["AGENT-A"].as_str().unwrap();
    s.call(agent, &view).refused(401);
    program(agent, &comment).ok();
    s.asks(&json!({"practice_agents":{"on":false,"since":1}}))
        .ok();
    program(agent, &comment).refused(401);
    let look = s.asks(&json!("practice_look")).ok();
    assert_eq!(look["comments"], 2);
    assert_eq!(look["agents"], false);
    assert_eq!(s.window(&view).ok()["comments"], json!([]));
    let trash = s.dir.path().join("trash");
    s.desk.prepare(Answers {
        fails: Some("A draft is still open.".into()),
        ..Answers::default()
    });
    s.asks(&json!({"practice_throw_away":{"since":1}}))
        .refused(400);
    assert_eq!(page.call(&view).ok()["title"], "copy");
    s.desk.prepare(Answers {
        trash: Some(trash.clone()),
        ..Answers::default()
    });
    s.asks(&json!({"practice_throw_away":{"since":1}})).ok();
    assert!(trash.join("data Practice/nonlinear.db").is_file());
    assert!(s.desk.windows_of_copies().is_empty());
    assert_eq!(s.window(&view).ok()["title"], "real");
}

#[test]
fn resume_and_replace_an_open_copy() {
    use common::open::{Open, until_it_answers};
    use nonlinear_linear::stand_in::{KEY, Reply, Server, Workspace};
    use nonlinear_wire::CopyKind;
    use std::time::{Duration, Instant};
    let start = json!({"practice_start":{"teams":["TST"],"since":null}});
    let run = |s: &Open| {
        s.desk
            .type_secret(nonlinear_server::Secret::new(KEY.as_bytes().to_vec()));
        s.asks(&json!("ask_linear_key")).ok();
        assert_eq!(s.asks(&json!("practice_teams")).ok()[0]["id"], "TST");
        s.asks(&start).ok();
    };
    let progress = |s: &Open| s.asks(&json!("practice_progress")).ok();
    let wait_for_limit = |s: &Open| {
        until_it_answers("Linear's limit", || progress(s)["waits_until"].is_number());
    };
    if let Ok(port) = std::env::var("PRACTICE_TEST_PORT") {
        let desk = Arc::new(nonlinear_server::StandIn::default());
        let s = Open::at(
            tempfile::tempdir().unwrap(),
            std::env::current_dir()
                .unwrap()
                .join("data")
                .to_str()
                .unwrap(),
            CopyKind::Test,
            desk.clone(),
            desk,
            |settings| settings.window.as_mut().unwrap().linear_port = Some(port.parse().unwrap()),
        );
        run(&s);
        wait_for_limit(&s);
        // No server shutdown and no Rust destructors. The parent opens the same database.
        std::process::exit(42);
    }
    let mut workspace = Workspace::with(2, 3, 1);
    workspace.data["users"][0]["email"] = json!("person@example.com");
    workspace.data["issues"][0]["assignee"] = json!({"id":"person-1"});
    workspace.data["issues"][0]["url"] = json!("https://linear.app/test/issue/TST-1/test");
    let slow = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let first = slow.clone();
    let limited = Arc::new(std::sync::atomic::AtomicBool::new(true));
    let pause = limited.clone();
    let invalid = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let refuse = invalid.clone();
    let linear = Server::new(move |r| {
        if r.name == "Who" && first.swap(false, std::sync::atomic::Ordering::Relaxed) {
            return Reply::error(429, "RATELIMITED").header("Retry-After", "2");
        }
        if refuse.load(std::sync::atomic::Ordering::Relaxed) {
            return Reply::error(401, "UNAUTHENTICATED");
        }
        if r.name == "Comments" && pause.load(std::sync::atomic::Ordering::Relaxed) {
            return Reply::error(429, "RATELIMITED").header("Retry-After", "60");
        }
        workspace.answer(r)
    })
    .unwrap();
    let wait = |s: &Open, phase: &str| {
        until_it_answers(phase, || {
            let p = progress(s);
            assert!(p["problem"].is_null(), "{p}");
            p["phase"] == phase
        })
    };
    let connect = |settings: &mut nonlinear_server::Settings| {
        settings.window.as_mut().unwrap().linear_port = Some(linear.port())
    };
    let dir = tempfile::tempdir().unwrap();
    let child = std::process::Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "resume_and_replace_an_open_copy"])
        .env_clear()
        .current_dir(dir.path())
        .env("TMPDIR", dir.path())
        .env("PRACTICE_TEST_PORT", linear.port().to_string())
        .status()
        .unwrap();
    assert_eq!(child.code(), Some(42));
    let shm = dir
        .path()
        .join("data Practice, unfinished/nonlinear.db-shm");
    if shm.exists() {
        fs::rename(&shm, dir.path().join("old-shm")).unwrap();
    }
    let s = Open::on(dir, CopyKind::Test, connect);
    assert_eq!(progress(&s)["phase"], "stopped");
    assert_eq!(progress(&s)["steps"][1]["counts"]["issues"], 2);
    run(&s);
    wait_for_limit(&s);
    slow.store(true, std::sync::atomic::Ordering::Relaxed);
    s.asks(&json!("practice_teams")).refused(400);
    let before = Instant::now();
    s.asks(&json!("practice_stop")).ok();
    wait(&s, "stopped");
    assert!(before.elapsed() < Duration::from_secs(15));
    let other = s
        .asks(&json!({"practice_start":{"teams":["ABC"],"since":null}}))
        .refused(400);
    assert!(other.contains("same teams") && other.contains("Trash"));
    let work = s.dir.path().join("data Practice, unfinished");
    let saved = work.join("run.json");
    fs::rename(&saved, work.join("actual")).unwrap();
    std::os::unix::fs::symlink("actual", &saved).unwrap();
    s.asks(&start).refused(400);
    fs::rename(work.join("actual"), &saved).unwrap();
    limited.store(false, std::sync::atomic::Ordering::Relaxed);
    s.asks(&start).ok();
    wait(&s, "choosing");
    let offered = &progress(&s)["choose"];
    assert_eq!(offered["people"][0]["email"], "person@example.com");
    assert_eq!(offered["people"][0]["issue_count"], 1);
    assert_eq!(offered["statuses"][0]["issue_count"], 2);
    assert_eq!(offered["teams"][0]["name"], "Test");
    let choose = || {
        let choices = progress(&s)["choose"]["suggested"].clone();
        s.asks(&json!({"practice_choose":choices})).ok();
    };
    // A failed write must leave both the fetched pages and the choices in place.
    let blocked = s.dir.path().join("data Practice, unfinished/comparison.md");
    fs::create_dir(&blocked).unwrap();
    choose();
    until_it_answers("the disk problem", || {
        let p = progress(&s);
        p["phase"] == "stopped" && p["problem"].as_str().unwrap().contains("disk")
    });
    assert_eq!(s.asks(&json!("practice_look")).ok(), Value::Null);
    fs::rename(&blocked, s.dir.path().join("obstacle")).unwrap();
    s.asks(&start).ok();
    wait(&s, "done");
    let report = s.asks(&json!("practice_report")).ok();
    assert!(
        report["lines"]
            .as_array()
            .unwrap()
            .iter()
            .any(|l| l["kind"] == "issues" && l["here"] == 2)
    );
    let look = s.asks(&json!("practice_look")).ok();
    assert_eq!(look["teams"][0]["name"], "Test");
    let since = &look["since"];
    let link = json!({"practice_issue_url":{"id":"TST-1","since":since}});
    assert_eq!(
        s.asks(&link).ok(),
        "https://linear.app/test/issue/TST-1/test"
    );
    s.desk.prepare(Answers {
        folder: Some(s.dir.path().into()),
        ..Answers::default()
    });
    assert_eq!(
        s.asks(&json!({"practice_save_report":{"since":since}}))
            .ok(),
        true
    );
    assert_eq!(
        fs::read_to_string(s.dir.path().join("Practice.md")).unwrap(),
        report["theirs"]
    );
    assert!(
        report["theirs"]
            .as_str()
            .unwrap()
            .contains("| issues | 2 | 2 | 2 |")
    );
    assert_eq!(
        linear
            .requests()
            .iter()
            .filter(|r| r.name == "Issues")
            .count(),
        1
    );
    s.asks(&json!("practice_open")).ok();
    let copy = s.desk.windows_of_copies().pop().unwrap();
    let page = Sender::page_of(&copy);
    let view = page.call(&json!({"view":{"id":"TST-1"}})).ok();
    assert_eq!(view["comments"][0]["outside"], true);
    assert_eq!(
        page.asks(&json!({"practice_issue_url":{"id":"TST-1"}}))
            .ok(),
        "https://linear.app/test/issue/TST-1/test"
    );
    let trash = s.dir.path().join("trash");
    let replace = json!({"practice_start":{"teams":["TST"],"since":since}});
    s.asks(&replace).ok();
    wait(&s, "choosing");
    page.call(&json!({"comment":{"id":"TST-1","body":"old copy","outside":false}}))
        .ok();
    assert_eq!(s.asks(&json!("practice_look")).ok()["comments"], 1);
    let allow = json!({"practice_agents":{"on":true,"since":since}});
    s.asks(&allow).refused(400);
    choose();
    until_it_answers("failed cleanup", || progress(&s)["problem"].is_string());
    assert_eq!(progress(&s)["phase"], "done");
    for op in [
        allow,
        replace,
        json!({"practice_throw_away":{"since":since}}),
    ] {
        s.asks(&op).refused(400);
    }
    assert!(s.desk.windows_of_copies().is_empty());
    let current = s.asks(&json!("practice_look")).ok();
    assert_eq!(current["agents"], false);
    assert_eq!(current["comments"], 0);
    assert_eq!(s.asks(&link).ok(), Value::Null);
    let since = &current["since"];
    let discard = json!({"practice_throw_away":{"since":since}});
    s.asks(&discard).refused(502);
    // Starting from the new copy must do more than retry the Trash.
    s.desk.prepare(Answers {
        trash: Some(trash.join("first")),
        ..Answers::default()
    });
    s.asks(&json!({"practice_start":{"teams":["TST"],"since":since}}))
        .ok();
    wait(&s, "choosing");
    s.desk.prepare(Answers::default());
    choose();
    until_it_answers("failed cleanup again", || {
        progress(&s)["problem"].is_string()
    });
    let since = s.asks(&json!("practice_look")).ok()["since"].clone();
    let update = json!({"practice_start":{"teams":["TST"],"since":since}});
    let discard = json!({"practice_throw_away":{"since":since}});
    for line in s.lines.all() {
        assert!(
            !line.contains(KEY)
                && !line.contains("Issue 1")
                && !line.contains("Person 1")
                && !line.contains("person@example.com")
        );
    }
    let dir = s.leave();
    // The same disk may get a different device number after a restart.
    let path = dir.path().join("data Practice/run.json");
    let mut run_note: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    run_note["replaces"]["device"] = json!(0);
    fs::write(path, run_note.to_string()).unwrap();
    let desk = Arc::new(nonlinear_server::StandIn::default());
    desk.prepare(Answers {
        trash: Some(trash.clone()),
        ..Answers::default()
    });
    let s = Open::at(dir, "data", CopyKind::Test, desk.clone(), desk, connect);
    assert_eq!(progress(&s)["phase"], "done");
    until_it_answers("old copy in the Trash", || {
        trash
            .join("data Practice, unfinished/nonlinear.db")
            .is_file()
    });
    assert!(s.asks(&json!("practice_report")).ok()["theirs"].is_string());
    s.desk
        .type_secret(nonlinear_server::Secret::new(KEY.as_bytes().to_vec()));
    s.asks(&json!("ask_linear_key")).ok();
    invalid.store(true, std::sync::atomic::Ordering::Relaxed);
    s.asks(&update).ok();
    until_it_answers("a new key", || {
        let p = progress(&s);
        p["phase"] == "stopped" && p["problem"].as_str().unwrap().contains("Paste")
    });
    assert!(!work.exists());
    invalid.store(false, std::sync::atomic::Ordering::Relaxed);
    limited.store(true, std::sync::atomic::Ordering::Relaxed);
    s.asks(&update).ok();
    wait_for_limit(&s);
    s.asks(&json!("practice_discard")).refused(400);
    // A normal shutdown stops the worker and lets go of the unfinished database.
    s.asks(&json!("practice_open")).ok();
    let before = s.desk.clone();
    let dir = s.leave();
    assert!(before.asked().iter().any(|op| matches!(
        op,
        nonlinear_server::AskedOfMac::BeforeClosingPractice { .. }
    )));
    let s = Open::on(dir, CopyKind::Test, connect);
    assert_eq!(progress(&s)["phase"], "stopped");
    s.desk.prepare(Answers {
        trash: Some(trash.join("later")),
        ..Answers::default()
    });
    s.asks(&discard).ok();
    run(&s);
    wait_for_limit(&s);
    let resumed: Value = serde_json::from_slice(&fs::read(&saved).unwrap()).unwrap();
    assert_eq!(resumed["replaces"], Value::Null);
    s.asks(&json!("practice_stop")).ok();
    wait(&s, "stopped");
    s.asks(&json!("practice_discard")).ok();
    assert!(!work.exists());
    assert!(progress(&s).is_null());
}
