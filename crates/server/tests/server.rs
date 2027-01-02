//! Who gets in, what they may do, and what is written down about it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, Permissions};
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::body::Body;
use axum::http::Method;
use common::window_ops::{all_calls, call_name, places, window_ops};
use common::{Agent, Answer, PORT, Server, request};
use nonlinear_core::testing::{TestClock, owner_ctx};
use nonlinear_core::{Clock, Home, Ms, Store, given_back, restore_into, without_path};
use nonlinear_server::{AskedOfMac, Jobs, StandIn, Window, listen};
use nonlinear_wire::{
    AiProgram, Change, ChatOp, CopyKind, Edit, Field, ListFilter, Look, LookMode, NewAsk, NewCrew,
    NewHandoff, NewIssue, NewLabel, NewProject, Notice, Op, OwnerOp, Process, ReadLines, Report,
    RowHeight, SERVER_FILE, ShownInTrash, Sides, Sign, SignInTo, Start, TrashId, TrashKind, What,
    WindowOp, name_key,
};
use serde_json::{Value, json};
use tempfile::TempDir;
use tokio::sync::Barrier;
use uuid::Uuid;

const MINUTE: Ms = 60_000;

fn mode(path: &std::path::Path) -> u32 {
    fs::metadata(path).unwrap().permissions().mode() & 0o777
}

// ---- The plan's twelve ----

#[tokio::test]
async fn no_key_is_refused() {
    let s = Server::new();
    for (method, path) in [
        (Method::POST, "/v1/call"),
        (Method::PUT, "/v1/blobs"),
        (Method::GET, "/v1/blobs/00"),
        (Method::GET, "/"),
        (Method::GET, "/v1/health/"),
    ] {
        let answer = s
            .raw(request(method, path, None).body(Body::empty()).unwrap())
            .await;
        assert_eq!(answer.status(), 401, "{path}");
        assert_eq!(answer.headers()["www-authenticate"], "Bearer");
    }
    // Anyone may ask whether it runs, and hears nothing else.
    let health = request(Method::GET, "/v1/health", None);
    let health = s.send(health.body(Body::empty()).unwrap()).await;
    assert_eq!(health.status, 200);
    let expected = json!({
        "name": "nonlinear",
        "version": env!("CARGO_PKG_VERSION"),
    });
    assert_eq!(health.body, expected);
}

#[tokio::test]
async fn a_revoked_key_is_refused() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    s.call(&a, json!("whoami")).await.ok();
    s.store.issue_keys(&[1]).unwrap();
    let why = s.call(&a, json!("whoami")).await.refused(401);
    assert!(why.contains("keys.json"), "{why}");
}

#[tokio::test]
async fn a_retired_key_can_only_report_on_the_run_it_started() {
    let s = Server::new();
    let old = s.agent("agent-a").await.run("run-1");
    // Even keys issued in the same millisecond must be told apart.
    let a = Agent {
        key: s.store.issue_keys(&[1]).unwrap().remove(0).1,
        ..old.clone()
    };
    let b = s.agent("agent-b").await.run("run-2");
    let on = json!({"sign_on": {"hooked": false, "wrapped": true, "take_over": false}});
    s.call(&a, on.clone()).await.ok();
    s.call(&b, on).await.ok();
    s.call(&a, json!("sign_off")).await.ok();
    let retire =
        json!({"owner": {"trash": [{"kind":"crew", "id":"1"}, {"kind":"crew", "id":"2"}]}});
    s.call(&s.owner(), retire).await.ok();
    let s = s.again();
    let before: i64 = s.one("SELECT count(*) FROM events");
    let others = agent_ops()
        .into_iter()
        .map(|(op, _)| op)
        .chain(owner_ops().into_iter().map(Op::Owner))
        .chain(window_ops("one").into_iter().map(Op::Window))
        .chain(
            [
                Report::Started(Start::New),
                Report::Started(Start::Cleared),
                Report::Started(Start::Compacted),
                Report::Stopping,
                Report::Cleared,
            ]
            .map(Op::Run),
        );
    for op in others {
        let answer = s.call(&a, json!(op)).await;
        assert_eq!(answer.status, 401, "{op:?}");
        assert!(answer.notice().is_none());
    }
    for (method, path) in [
        (Method::GET, "/v1/blobs/00"),
        (Method::PUT, "/v1/blobs"),
        (Method::GET, "/v1/changes"),
    ] {
        let ask = request(method, path, Some(&a.key));
        assert_eq!(s.raw(ask.body(Body::empty()).unwrap()).await.status(), 401);
    }
    let running = json!(Op::Run(Report::Running));
    let ended = json!(Op::Run(Report::Ended));
    for wrong in [old, a.run("run-2"), a.run("not-known"), b.run("run-1")] {
        for op in [&running, &ended] {
            s.call(&wrong, op.clone()).await.refused(401);
        }
    }
    let heard = || s.one::<Option<i64>>("SELECT companion_heard FROM sessions WHERE crew_id = 1");
    let last = heard().unwrap();
    s.clock.advance(MINUTE);
    for op in [running.clone(), ended] {
        let answer = s.call(&a, op.clone()).await;
        assert!(answer.notice().is_none());
        assert_eq!(answer.ok(), json!({"known":true,"issues":[]}));
        assert_eq!(heard(), (op == running).then_some(last + MINUTE));
    }
    s.call(&a, running).await.refused(401);
    assert_eq!(s.one::<i64>("SELECT count(*) FROM events"), before);
    assert_eq!(
        s.one::<i64>("SELECT count(*) FROM sessions WHERE ended_at IS NULL"),
        0
    );
    assert_eq!(
        s.one::<i64>("SELECT count(companion_heard) FROM sessions"),
        1
    );
}

#[tokio::test]
async fn a_companion_keeps_only_its_run_when_the_agent_comes_back() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("run-1");
    let account = s.store.accounts().unwrap()[0].which();
    s.store.move_crew(&owner_ctx(), &[1], account).unwrap();
    s.call(&a, json!({"sign_on": {"wrapped": true}})).await.ok();
    for action in ["trash", "put_back"] {
        let change = json!({"owner": {action: [{"kind": "crew", "id": "1"}]}});
        s.call(&s.owner(), change).await.ok();
    }
    s.call(&a, json!("whoami")).await.refused(401);
    let running = json!(Op::Run(Report::Running));
    s.call(&a.run("run-2"), running.clone()).await.refused(401);
    let other = s.store.accounts().unwrap()[1].which();
    s.store.move_crew(&owner_ctx(), &[1], other).unwrap();
    s.pass(20 * MINUTE);
    s.call(&a, running.clone()).await.ok();
    s.pass(20 * MINUTE);
    let remove = || s.store.remove_account(&owner_ctx(), account, &[]);
    assert!(remove().is_err());
    s.call(&a, json!(Op::Run(Report::Ended))).await.ok();
    remove().unwrap();
    s.call(&a, running).await.refused(401);
}

#[tokio::test]
async fn a_companion_can_end_its_run_before_the_retired_key_leaves_the_file() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("run-1");
    s.call(&a, json!({"sign_on": {"wrapped": true}})).await.ok();
    // The database has changed, but the keyring still has the old list.
    s.store.trash(&owner_ctx(), TrashKind::Crew, "1").unwrap();
    s.call(&a, json!(Op::Run(Report::Ended))).await.ok();
    assert_eq!(
        s.one::<i64>("SELECT count(companion_heard) FROM sessions"),
        0
    );
}

/// A companion can be stopped together with its program. The next round notices, and only what has
/// really ended is over.
#[tokio::test]
async fn a_round_ends_the_run_of_a_program_that_has_ended_without_a_word() {
    let s = Server::new();
    let mut jobs = Jobs::new(Arc::clone(&s.app));
    let mut runs = Vec::new();
    let on = json!({"sign_on": {"wrapped": true}});
    for name in ["agent-a", "agent-b"] {
        let program = Command::new("/bin/cat").stdin(Stdio::piped()).spawn();
        let program = program.unwrap();
        let process = Process::find(program.id()).expect("the system says what runs");
        let agent = s.agent(name).await.run(&format!("run of {name}"));
        s.call(&agent, on.clone()).await.ok();
        let runs_as = json!({"runs_as": {"process": process}});
        assert_eq!(s.call(&agent, runs_as).await.ok(), true);
        runs.push((agent, program));
    }
    jobs.round();
    for (agent, _) in &runs {
        let next = agent.run("the next one");
        let refused = s.call(&next, on.clone()).await;
        assert_eq!(refused.stand_down(), Some("name_in_use"));
    }
    let (a, mut ended) = runs.remove(0);
    let (b, mut goes_on) = runs.remove(0);
    ended.kill().unwrap();
    ended.wait().unwrap();
    jobs.round();
    s.call(&a.run("the next one"), on.clone()).await.ok();
    let refused = s.call(&b.run("the next one"), on).await;
    assert_eq!(refused.stand_down(), Some("name_in_use"));
    goes_on.kill().unwrap();
    goes_on.wait().unwrap();
}

/// What says it is in a container can have the number of any other process here. The end of that
/// one says nothing about the agent.
#[tokio::test]
async fn a_process_that_isnt_the_one_it_is_said_to_be_is_not_followed() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("run-1");
    let mut other = Command::new("/bin/cat")
        .stdin(Stdio::piped())
        .spawn()
        .unwrap();
    let process = json!({"pid": other.id(), "began": "at another time"});
    let on = json!({"sign_on": {"wrapped": true}});
    s.call(&a, on.clone()).await.ok();
    let runs_as = json!({"runs_as": {"process": process}});
    assert_eq!(s.call(&a, runs_as).await.ok(), false);
    other.kill().unwrap();
    other.wait().unwrap();
    Jobs::new(Arc::clone(&s.app)).round();
    let next = s.call(&a.run("run-2"), on).await;
    assert_eq!(next.stand_down(), Some("name_in_use"));
}

/// Where `ps` isn't allowed, or says nothing, only the companion shows that the program is there.
/// While it does, the run goes on. Once it says nothing any more, the next one can start.
#[tokio::test]
async fn a_run_whose_process_nobody_can_name_goes_by_what_its_companion_says() {
    let s = Server::with(|settings| settings.companion = Duration::from_millis(1));
    let mut jobs = Jobs::new(Arc::clone(&s.app));
    let a = s.agent("agent-a").await.run("run-1");
    let on = json!({"sign_on": {"wrapped": true}});
    s.call(&a, on.clone()).await.ok();
    let next = a.run("run-2");
    for _ in 0..3 {
        // It was heard since the last round, so its time begins anew in this one.
        s.clock.advance(1);
        s.call(&a, json!(Op::Run(Report::Running))).await.ok();
        jobs.round();
        std::thread::sleep(Duration::from_millis(5));
        let refused = s.call(&next, on.clone()).await;
        assert_eq!(refused.stand_down(), Some("name_in_use"));
    }
    jobs.round();
    s.call(&next, on).await.ok();
}

/// The log says so for each program that runs and that nobody can name, and once for each. Not if
/// this server only couldn't check what it heard: the companion says that again. And not about a
/// program that is over, or whose process is known by now.
#[tokio::test]
async fn the_log_says_once_of_each_running_program_that_nobody_can_name_it() {
    let s = Server::with(|settings| settings.what_runs = |_| None);
    let about = || {
        let lines = s.lines.all();
        let about = lines.iter().filter(|line| line.contains("which process"));
        about.count()
    };
    let on = json!({"sign_on": {"wrapped": true}});
    let nobody_can_say = json!({"runs_as": {"process": null}});
    let mut runs = Vec::new();
    for (at, name) in ["agent-a", "agent-b", "agent-c"].into_iter().enumerate() {
        let run = s.agent(name).await.run(&format!("run of {name}"));
        s.call(&run, on.clone()).await.ok();
        let named = Process {
            pid: 7,
            began: "at some time".into(),
        };
        let named = json!(Op::RunsAs {
            process: Some(named)
        });
        assert_eq!(s.call(&run, named).await.ok(), false);
        runs.push(run);
        if at == 2 {
            break;
        }
        assert_eq!(
            about(),
            at,
            "this server couldn't check it, and that is all"
        );
        for _ in 0..2 {
            assert_eq!(s.call(&runs[at], nobody_can_say.clone()).await.ok(), false);
        }
        assert_eq!(about(), at + 1);
    }
    s.call(&runs[2], json!(Op::Run(Report::Ended))).await.ok();
    assert_eq!(s.call(&runs[2], nobody_can_say).await.ok(), false);
    assert_eq!(about(), 2);
}

/// The Mac was started again, and the number of a program from before is another one's by now. If
/// the system says nothing at the first look, the next round looks again as closely.
#[tokio::test]
async fn the_close_look_is_repeated_until_the_system_has_answered() {
    static ANSWERS: AtomicBool = AtomicBool::new(false);
    let s = Server::with(|settings| {
        settings.what_runs = |pids| match ANSWERS.load(Ordering::SeqCst) {
            true => Process::find_all(pids),
            false => None,
        };
    });
    let mut jobs = Jobs::new(Arc::clone(&s.app));
    let a = s.agent("agent-a").await.run("run-1");
    let on = json!({"sign_on": {"wrapped": true}});
    s.call(&a, on.clone()).await.ok();
    let from_before = Process {
        pid: std::process::id(),
        began: "before the Mac was started again".into(),
    };
    assert!(s.store.runs_as(1, "run-1", &from_before).unwrap());
    let next = a.run("run-2");
    for _ in 0..2 {
        jobs.round();
        let refused = s.call(&next, on.clone()).await;
        assert_eq!(refused.stand_down(), Some("name_in_use"));
    }
    ANSWERS.store(true, Ordering::SeqCst);
    jobs.round();
    s.call(&next, on).await.ok();
}

/// The number is still taken, by another program or by one whose end nobody has asked for.
#[tokio::test]
async fn ten_minutes_after_a_full_look_the_number_alone_isnt_enough() {
    for reused in [true, false] {
        let s = Server::with(|settings| {
            settings.what_runs = if reused {
                |pids| {
                    Some(vec![Process {
                        pid: pids[0],
                        began: "later".into(),
                    }])
                }
            } else {
                |_| Some(Vec::new())
            };
        });
        let mut jobs = Jobs::new(Arc::clone(&s.app));
        jobs.round();
        let a = s.agent("agent-a").await.run("run-1");
        s.call(&a, json!({"sign_on": {"wrapped": true}})).await.ok();
        let process = Process {
            pid: std::process::id(),
            began: "earlier".into(),
        };
        assert!(s.store.runs_as(1, "run-1", &process).unwrap());
        s.clock.advance(10 * MINUTE - 1);
        jobs.round();
        assert_eq!(s.store.launched().unwrap().len(), 1);
        s.clock.advance(1);
        jobs.round();
        assert!(s.store.launched().unwrap().is_empty(), "reused: {reused}");
    }
}

#[tokio::test]
async fn sign_on_names_a_missing_account_folder_in_the_refusal() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("run-1");
    let mut place = a.place();
    place["settings"] = json!({"folder":"/accounts/gone"});
    let call =
        json!({"request_id": Uuid::new_v4(), "place": place, "op": {"sign_on":{"wrapped":true}}});
    let answer = s.post(&a.key, serde_json::to_vec(&call).unwrap()).await;
    assert_eq!(answer.status, 400, "{}", answer.body);
    assert_eq!(
        answer.body["detail"]["account_folder_gone"], true,
        "{}",
        answer.body
    );
}

#[tokio::test]
async fn a_late_sign_on_holds_the_usual_sign_in_instead_of_the_assigned_folder() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("run-1");
    let new = nonlinear_wire::NewAccount {
        label: "Second".into(),
        program: AiProgram::Claude,
        own_key: false,
        usual: false,
    };
    s.store.add_account(&owner_ctx(), &new, "second").unwrap();
    let second = s.store.accounts().unwrap().pop().unwrap().which();
    s.store.move_crew(&owner_ctx(), &[1], second).unwrap();
    let mut place = a.place();
    place["program"] = json!("claude");
    place["settings"] = json!("usual");
    let on = json!({"sign_on": {"wrapped": true}});
    let call = json!({"request_id": Uuid::new_v4(), "place": place, "op": on});
    s.post(&a.key, serde_json::to_vec(&call).unwrap())
        .await
        .ok();
    s.call(&a, json!("sign_off")).await.ok();
    let held = s.store.at_work_on().unwrap();
    assert_eq!(held.len(), 1);
    assert_eq!(held[0].0, s.store.accounts().unwrap()[0].which());
    assert!(!held[0].1.on_shift);
}

#[tokio::test]
async fn another_website_is_refused() {
    let s = Server::new();
    let key = s.owner().key;
    for origin in [
        "https://example.com",
        "null",
        "",
        "http://127.0.0.1:4321",
        "http://localhost:4321",
    ] {
        for (method, path) in [
            (Method::POST, "/v1/call"),
            (Method::GET, "/v1/health"),
            (Method::OPTIONS, "/v1/call"),
        ] {
            let asked = request(method, path, Some(&key)).header("origin", origin);
            let answer = s.raw(asked.body(Body::empty()).unwrap()).await;
            assert_eq!(answer.status(), 403, "{origin} {path}");
            // Nothing that would let a browser show the page any of it.
            let headers = answer.headers();
            assert!(!headers.keys().any(|h| h.as_str().contains("allow")));
        }
    }
}

#[tokio::test]
async fn whatever_a_browser_sends_is_refused() {
    let s = Server::new();
    let key = s.owner().key;
    for path in ["/v1/health", "/v1/call", "/v1/blobs", "/v1/blobs/00", "/"] {
        // A page that shows a picture from here says no origin, only this. So
        // does an address that somebody typed.
        for site in ["cross-site", "same-origin", "none", ""] {
            let asked = request(Method::GET, path, Some(&key)).header("sec-fetch-site", site);
            let answer = s.send(asked.body(Body::empty()).unwrap()).await;
            let why = answer.refused(403);
            assert!(why.contains("web pages"), "{path} {site}: {why}");
        }
    }
}

#[tokio::test]
async fn a_borrowed_name_is_refused() {
    let s = Server::new();
    let key = s.owner().key;
    let ask = async |path: &str, hosts: &[&str]| {
        let mut asked = axum::http::Request::builder()
            .uri(path)
            .header("authorization", format!("Bearer {key}"));
        for host in hosts {
            asked = asked.header("host", *host);
        }
        s.raw(asked.body(Body::empty()).unwrap()).await.status()
    };
    for ours in ["127.0.0.1:4321", "localhost:4321", "LOCALHOST:4321"] {
        assert_eq!(ask("/v1/health", &[ours]).await, 200, "{ours}");
    }
    for theirs in [
        "evil.example",
        "evil.example:4321",
        "127.0.0.1",
        "127.0.0.1:80",
        "127.0.0.1:04321",
        "localhost.evil.example:4321",
        "[::1]:4321",
        "",
    ] {
        assert_eq!(ask("/v1/health", &[theirs]).await, 403, "{theirs}");
    }
    assert_eq!(ask("/v1/health", &[]).await, 403);
    let twice = ["127.0.0.1:4321", "evil.example"];
    assert_eq!(ask("/v1/health", &twice).await, 403);
    // A whole address in the first line counts as much as the header.
    let whole = "http://evil.example/v1/health";
    assert_eq!(ask(whole, &["127.0.0.1:4321"]).await, 403);
}

/// How the door refuses the key that may only look.
const LOOKS: &str = "This key is read-only.";

fn number_field(name: &str) -> nonlinear_wire::OwnField {
    nonlinear_wire::OwnField {
        id: 0,
        revision: 0,
        team: None,
        name: name.into(),
        kind: nonlinear_wire::FieldKind::Number,
        choices: vec![],
        agents_may_set: true,
        position: 1,
    }
}

fn owner_ops() -> Vec<OwnerOp> {
    let opinions = || nonlinear_wire::OpinionOptions {
        code: true,
        docs: true,
        brain: true,
        second: false,
        question: None,
        source: None,
    };
    let crew = NewCrew {
        name: "agent-x".into(),
        family: "x".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    };
    let id = || "TST-1".to_owned();
    let issue = || TrashId {
        kind: TrashKind::Issue,
        id: id(),
    };
    let look = || Look {
        v: 1,
        theme: "indigo".into(),
        mode: LookMode::Dark,
        rows: RowHeight::Compact,
        icons: "yarn".into(),
        fonts: BTreeMap::new(),
        own: BTreeMap::new(),
        on: None,
        paint: Sides::default(),
    };
    // What an agent's call has added, if there was one.
    let learned = || TrashId {
        kind: TrashKind::Fact,
        id: "1".into(),
    };
    vec![
        OwnerOp::MergeRules {
            team:"TST".into(),from:nonlinear_wire::MergeRules{who:nonlinear_wire::MergeWho::Agent,how:nonlinear_wire::MergeHow::Merge,no_checks:false,on_pull:Default::default(),wait_hours:Some(24)},
            rules:nonlinear_wire::MergeRules{who:nonlinear_wire::MergeWho::Owner,how:nonlinear_wire::MergeHow::Merge,no_checks:false,on_pull:Default::default(),wait_hours:Some(24)},
        },
        OwnerOp::WorkRepo {repo:"a/b".into(),was:nonlinear_wire::WorkRepo{name:"a/b".into(),public_title:false,trust_push:false,remove_branch:false,folders:vec![],suggestions:vec![],trusted:vec![],quiet_hours:Some(24),disposable:vec![],lock_files:vec![]},public_title:false,trust_push:false,remove_branch:false,quiet_hours:None,disposable:vec![],lock_files:vec![]},
        OwnerOp::WorkFolder {repo:"a/b".into(),folder:"/missing".into(),add:false},
        OwnerOp::MayMerge {target:"test".into(),default_branch:"main".into(),pull:1,commit:"1".into(),yes:true},
        OwnerOp::TrustAuthor {repo:"a/b".into(),author_id:"1".into(),pull:Some(1)},
        OwnerOp::GoesFirst {first:id(),then:"TST-999".into(),pull:Some(1)},
        OwnerOp::LinkPull {issue:id(),repo:"a/b".into(),number:1,kind:nonlinear_wire::PullKind::Not},
        OwnerOp::SaveMilestone {
            from: None,
            to: nonlinear_wire::MilestoneForm {
                project: 1,
                name: "The first half".into(),
                ..Default::default()
            },
            before: None,
        },
        // The one that the calls of the agents left there.
        OwnerOp::DiscardUpdate { project: 1, draft: 0, unsaved: None },
        OwnerOp::PublishUpdate {
            project: 1,
            draft: None,
            health: nonlinear_wire::ProjectHealth::OnTrack,
            text: "It goes on.".into(),
        },
        OwnerOp::SettleNote {
            note: 1,
            settled: true,
        },
        OwnerOp::PlaceNote {
            note: 1,
            at: serde_json::from_value(
                json!({"issue":"TST-1","path":"a.rs","side":"now","from":1,"to":1}),
            )
            .unwrap(),
        },
        OwnerOp::ChangePart(
            serde_json::from_value(
                json!({"canvas":1,"thing":2,"version":1,"edits":[{"name":"go","path":"0","to":{"hidden":true}}]}),
            )
            .unwrap(),
        ),
        OwnerOp::CanvasBack {
            canvas: 1,
            to: 1,
            seen: 2,
        },
        OwnerOp::ScreenBack {
            canvas: 1,
            thing: 2,
            version: 1,
            seen: None,
        },
        OwnerOp::AskScreens(
            serde_json::from_value(
                json!({"canvas":1,"text":"x","who":["agent-a"],"size":[390,844]}),
            )
            .unwrap(),
        ),
        OwnerOp::AskOpinions(
            serde_json::from_value(
                json!({"canvas":1,"spot":{"change":1,"mark":"whole","on":[]},"asks":[{"who":"agent-a","text":"x"}]}),
            )
            .unwrap(),
        ),
        OwnerOp::NoteToIssue {
            note: 1,
            issue: serde_json::from_value(json!({"title": "Made of a note"})).unwrap(),
            anyway: false,
        },
        OwnerOp::PickToIssue {
            canvas: 1,
            thing: 2,
            kept: None,
            notes: Vec::new(),
            issue: serde_json::from_value(json!({"title": "Made of a design"})).unwrap(),
            anyway: false,
        },
        OwnerOp::GiveNote {
            note: 2,
            who: "agent-a".into(),
        },
        OwnerOp::AskInstead(
            serde_json::from_value(json!({"canvas":1,"thing":3,"request":2,"who":"agent-a"})).unwrap(),
        ),
        OwnerOp::AddToIssue {
            what: nonlinear_wire::CanvasPiece::Note(2),
            issue: "TST-1".into(),
            words: "Made of a note".into(),
            notes: Vec::new(),
        },
        OwnerOp::AddTeam {
            prefix: "TSU".into(),
            name: "Another".into(),
        },
        OwnerOp::AddCrew(crew),
        OwnerOp::SaveField(number_field("Cost")),
        OwnerOp::Follow {
            what: nonlinear_wire::BellTarget::Project(1),
            level: nonlinear_wire::Bell::Everything,
        },
        OwnerOp::SaveView(nonlinear_wire::SavedView {
            id: 0,
            revision: 0,
            name: "By size".into(),
            icon: "list".into(),
            team: None,
            project: None,
            view: json!({"v":2,"filter":[]}),
            table: json!({}),
        }),
        OwnerOp::ViewBell { view: 1, begins: Some(true), finished: None },
        OwnerOp::SetFavorites(nonlinear_wire::SetFavorites {
            layout: None,
            from: vec![],
            to: vec![],
        }),
        OwnerOp::Snooze(nonlinear_wire::Snooze {
            ids: vec!["TST-2".into()],
            until: None,
            wake: false,
        }),
        OwnerOp::ChangePage {
            page: 1,
            change: nonlinear_wire::PageAction::Owner(None),
        },
        OwnerOp::MovePage {
            page: 1,
            parent: None,
            above: None,
        },
        OwnerOp::DuplicatePage { page: 1 },
        OwnerOp::RenameCrew {
            id: 1,
            name: "agent-y".into(),
        },
        OwnerOp::Answer {
            ask: 1,
            answer: "Yes.".into(),
        },
        OwnerOp::RejectReport { ask: 1 },
        OwnerOp::EndClaim {
            id: id(),
            move_to: None,
            had: None,
        },
        OwnerOp::MarkDone {
            id: id(),
            text: "Done.".into(),
            had: None,
        },
        OwnerOp::SetSecondBackupFolder {
            folder: None,
            from: None,
        },
        OwnerOp::BackUpNow,
        OwnerOp::AddProject(NewProject {
            team: "TST".into(),
            name: "A project".into(),
            goal: String::new(),
            color: None,
            state: None,
            priority: 0,
            lead: None,
            starts_on: None,
            due_on: None,
        }),
        OwnerOp::AddStatus {
            team: "TST".into(),
            name: "Soon".into(),
            kind: "todo".into(),
        },
        OwnerOp::AddLabelToTeam(NewLabel {
            team: None,
            group: None,
            name: "Red".into(),
            color: None,
        }),
        OwnerOp::Place {
            id: id(),
            // Done, which is what the calls before this one made it.
            from: 7,
            status: 2,
            after: None,
            had: None,
        },
        OwnerOp::MoveToTeam {
            ids: vec![id()],
            team: "TST".into(),
            had: BTreeMap::new(),
        },
        OwnerOp::Pause {
            what: nonlinear_wire::PauseWhat::All,
            until: None,
        },
        OwnerOp::GoOn {
            what: nonlinear_wire::PauseWhat::All,
        },
        OwnerOp::UndoSince {
            crew: 1,
            since: 0,
            before: None,
            shown: String::new(),
            also: vec![],
        },
        OwnerOp::Undo {
            event: 1_000_000,
            anyway: None,
        },
        OwnerOp::Trash(vec![issue().into(), learned().into()]),
        OwnerOp::PutBack(vec![issue()]),
        OwnerOp::RestoreShown(vec![ShownInTrash {
            kind: TrashKind::Issue, id: issue().id, event: 1, shared_projects: vec![],
        }]),
        OwnerOp::EmptyTrash(nonlinear_wire::EmptyTrash::These(vec![ShownInTrash {
            kind: TrashKind::Fact,
            id: "1".into(),
            event: 1,
            shared_projects: vec![],
        }])),
        OwnerOp::SaveInitiative {
            from: None,
            to: nonlinear_wire::Initiative {
                id: 0, name: "Goal".into(), goal: String::new(), projects: vec![], parent: None,
            },
        },
        OwnerOp::CycleDates {
            cycle: 1, from: ("2027-01-04".into(), "2027-01-10".into()),
            starts_on: "2027-01-04".into(), ends_on: "2027-01-09".into(), beside: None,
        },
        OwnerOp::SaveAutomation {
            from: None,
            to: common::window_ops::automation("Welcome"),
            before: None,
        },
        OwnerOp::RequestOpinions {
            id: id(),
            who: vec![],
            until: None,
            options: opinions(),
        },
        OwnerOp::BuildOpinion(nonlinear_wire::OpinionPlan {
            id: id(),
            round: 1,
            from: String::new(),
            description: "Plan".into(),
            existing: vec![],
            done_means: vec![],
            parts: vec![],
        }),
        OwnerOp::AskAboutIdea(nonlinear_wire::OpinionIdea {
            team: "TST".into(),
            project: 1,
            idea: String::new(),
            who: vec![],
            until: None,
            options: opinions(),
        }),
        OwnerOp::EndOpinions { round: 0 },
        OwnerOp::ChooseSummaryWriter { round: 0, name: "agent-a".into() },
        OwnerOp::AskForVote {
            ids: vec!["TST-1".into()],
            who: vec!["agent-a".into()],
            until: None,
        },
        OwnerOp::EndVote { vote: 1 },
        OwnerOp::SettleVote { vote: 1 },
        OwnerOp::SkipAutomation { rule: 1, at: 1 },
        OwnerOp::UndoAutomation {
            anyway: None,
            rule: 1,
            events: vec![1],
        },
        OwnerOp::SaveHouseRule {
            from: None,
            to: nonlinear_wire::HouseRule {
                id: 0,
                words: "Let me merge".into(),
                is_for: vec![nonlinear_wire::RuleFor::Everybody],
                on: true,
            },
            not_a_key: true,
        },
        OwnerOp::SaveTemplate {
            replace: None,
            from: None,
            to: nonlinear_wire::IssueTemplate {
                name: "Bug".into(),
                ..Default::default()
            },
        },
        OwnerOp::TriageRule {
            team: "TST".into(),
            from: nonlinear_wire::TriageRule {
                needs: vec![],
                agents_wait: true,
                sorted_by: None,
                also: vec![],
            },
            to: nonlinear_wire::TriageRule {
                needs: vec![],
                agents_wait: false,
                sorted_by: None,
                also: vec![],
            },
        },
        OwnerOp::CallOwner {
            name: Some("Skipper".into()),
            from: Some(None),
        },
        OwnerOp::JoinLabels {
            from: 1,
            into: 2,
            seen: None,
        },
        OwnerOp::FileIssue {
            template: None,
            issue: NewIssue {
                fields: Vec::new(),
                team: Some("TST".into()),
                title: "For the window".into(),
                description: String::new(),
                kind: None,
                area: None,
                priority: 0,
                project: None,
                milestone: None,
                parent: None,
                labels: Vec::new(),
                done_means: Vec::new(),
                touches: Vec::new(),
                outside: false,
                status: None,
                owners: Vec::new(),
                cycle: None,
                estimate: None,
                starts_on: None,
                due_on: None,
                files: Vec::new(),
            },
            anyway: true,
            blocked_by: Vec::new(),
        },
        OwnerOp::NotRelated {
            from: "TST-99".into(),
            to: "TST-1".into(),
        },
        OwnerOp::AddTeamLike {
            prefix: "TSV".into(),
            name: "Next".into(),
            like: "TST".into(),
        },
        OwnerOp::MarkRead(ReadLines::All { page_at: 1 }),
        OwnerOp::SetWaitsForMe { limit: Some(6) },
        OwnerOp::SetLook(look()),
        OwnerOp::SaveLook {
            name: "Evening".into(),
            look: look(),
        },
        OwnerOp::RenameLook {
            id: 1,
            name: "Night".into(),
        },
        OwnerOp::AddFont {
            sha: "0".repeat(64),
            file_name: "a-font.ttf".into(),
        },
        OwnerOp::RenameFont {
            id: 1,
            name: "Round".into(),
        },
    ]
}

#[tokio::test]
async fn an_agent_cannot_use_owner_ops() {
    let s = Server::new();
    s.issue("one").await;
    let a = s.agent("agent-a").await;
    let before: i64 = s.one("SELECT count(*) FROM events");
    let mut not_tried = all_calls::<OwnerOp>();
    for op in owner_ops() {
        not_tried.remove(&call_name(&op));
        let op = serde_json::to_value(Op::Owner(op)).unwrap();
        // The door says so itself. The core would too, for most of them.
        for (who, words) in [(&a, "Only the owner can do this."), (&s.reader(), LOOKS)] {
            let why = s.call(who, op.clone()).await.refused(403);
            assert!(why.starts_with(words), "{op}: {why}");
        }
    }
    assert_eq!(s.one::<i64>("SELECT count(*) FROM events"), before);
    assert!(not_tried.is_empty(), "{not_tried:?}");
    assert_eq!(s.sessions(), 0);
}

/// Every call that isn't the owner's, and whether it only looks.
fn agent_ops() -> Vec<(Op, bool)> {
    let id = || "TST-1".to_owned();
    let text = || "Some words.".to_owned();
    let notice = Notice {
        stop: None,
        screens: Vec::new(),
        picks: Vec::new(),
        overlaps: Vec::new(),
        reviews: Vec::new(),
        votes: Vec::new(),
        code: vec![],
        pulls: Vec::new(),
        notes: Vec::new(),
        rules: Vec::new(),
        triage: Vec::new(),
        line: String::new(),
        asks: Vec::new(),
        moves: Vec::new(),
        news: Vec::new(),
        rooms: Vec::new(),
        from_owner: false,
    };
    let ask = NewAsk {
        issue: id(),
        question: text(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    };
    let issue = NewIssue {
        fields: Vec::new(),
        team: None,
        title: "Another one".into(),
        description: String::new(),
        kind: None,
        area: None,
        priority: 0,
        project: None,
        milestone: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: Vec::new(),
        outside: false,
        status: None,
        owners: Vec::new(),
        cycle: None,
        estimate: None,
        starts_on: None,
        due_on: None,
        files: Vec::new(),
    };
    let handoff = NewHandoff {
        tried: text(),
        ..NewHandoff::default()
    };
    let edit = Edit {
        what: What::Issue("TST-2".into()),
        changes: vec![Change {
            field: Field::Priority,
            from: json!(0),
            to: json!(1),
        }],
    };
    vec![
        (Op::Whoami, true),
        (
            Op::Next {
                area: None,
                limit: 5,
            },
            true,
        ),
        (
            Op::Opinions {
                id: id(),
                limit: None,
                offset: None,
            },
            true,
        ),
        (
            Op::Opinion {
                id: id(),
                round: 0,
                reply: nonlinear_wire::OpinionReply::Summary(nonlinear_wire::OpinionSummary {
                    agree: vec![],
                    differ: vec![],
                    questions: vec![],
                }),
            },
            false,
        ),
        (Op::Roadmap, true),
        (Op::Reviews { id: id() }, true),
        (
            Op::Review {
                id: id(),
                change: nonlinear_wire::ReviewAction::Stop { revision: 0 },
            },
            false,
        ),
        (
            Op::Votes {
                id: None,
                rounds: None,
                after: None,
            },
            true,
        ),
        (
            Op::Vote {
                id: id(),
                size: None,
                why: String::new(),
            },
            false,
        ),
        (
            Op::Cycles {
                team: "TST".into(),
                show: None,
            },
            true,
        ),
        (
            Op::CyclesPage {
                team: "TST".into(),
                after: None,
            },
            true,
        ),
        (Op::Automations { team: "TST".into() }, true),
        (Op::Templates { team: None }, true),
        (Op::Rules, true),
        (Op::Triage { team: None }, true),
        (
            Op::Judge {
                ids: vec![id()],
                verdict: nonlinear_wire::TriageAnswer::Take { to: "To do".into() },
            },
            false,
        ),
        (Op::List(ListFilter::default()), true),
        (Op::Areas { team: None }, true),
        (Op::Mine, true),
        (Op::Repo { name: "a/b".into() }, true),
        (
            Op::ToMerge {
                repo: "a/b".into(),
                branch: "tst-1".into(),
                number: None,
            },
            false,
        ),
        (
            Op::Started {
                id: id(),
                repo: "a/b".into(),
                branch: "tst-1".into(),
                folder: "/missing".into(),
                made: false,
                on: None,
            },
            false,
        ),
        (Op::View { id: id() }, true),
        (Op::Comments { id: id() }, true),
        (
            Op::Search {
                words: "one".into(),
                limit: 5,
            },
            true,
        ),
        (
            Op::Brief {
                id: id(),
                part: None,
            },
            true,
        ),
        (Op::AskList, true),
        (
            Op::SignOn {
                hooked: false,
                wrapped: false,
                take_over: false,
            },
            false,
        ),
        (
            Op::Claim {
                id: id(),
                anyway: false,
                with: Vec::new(),
            },
            false,
        ),
        (
            Op::Heard {
                sign: Sign::Command,
            },
            false,
        ),
        (Op::Told { notice }, false),
        (Op::Fields { team: None }, true),
        (
            Op::SetField {
                id: id(),
                field: "Size".into(),
                value: Some("4".into()),
            },
            false,
        ),
        (
            Op::React(nonlinear_wire::React {
                id: id(),
                comment: None,
                emoji: "👍".into(),
                add: None,
            }),
            false,
        ),
        (
            Op::CanvasNew(nonlinear_wire::NewCanvas {
                of: nonlinear_wire::CanvasOf::Issue(id()),
                title: text(),
            }),
            false,
        ),
        (Op::CanvasList(nonlinear_wire::CanvasOf::All), true),
        (Op::Canvas { id: 1, at: None }, true),
        (
            Op::CanvasDraw(nonlinear_wire::Draw {
                canvas: 1,
                seen: 0,
                say: text(),
                note: None,
                picture_was: None,
                steps: vec![nonlinear_wire::CanvasStep::Add(
                    json!({"type":"rectangle","x":1,"y":2}),
                )],
            }),
            false,
        ),
        (
            Op::CanvasRelease {
                canvas: 1,
                thing: "#1".into(),
                why: text(),
                request: None,
            },
            false,
        ),
        (
            Op::CanvasUndo {
                canvas: 1,
                change: None,
                anyway: None,
            },
            false,
        ),
        (
            Op::CanvasScreen(
                serde_json::from_value(
                    json!({"canvas":1,"name":"One","html":"<p data-name=go>x</p>"}),
                )
                .unwrap(),
            ),
            false,
        ),
        (
            Op::CanvasHtml {
                canvas: 1,
                thing: "One".into(),
                version: None,
                part: None,
                to_save: None,
                beside: None,
            },
            true,
        ),
        (Op::CanvasLook(1), true),
        (
            Op::CanvasShot(serde_json::from_value(json!({"canvas":1})).unwrap()),
            true,
        ),
        (
            Op::CanvasCheck(serde_json::from_value(json!({"canvas":1,"thing":"One"})).unwrap()),
            true,
        ),
        (
            Op::CanvasPicture(
                serde_json::from_value(json!({"canvas":1,"name":"Logo","sha":"0".repeat(64)}))
                    .unwrap(),
            ),
            false,
        ),
        (
            Op::AddNote(
                serde_json::from_value(json!({"pin":{"canvas":{"canvas":1,
            "spot":{"change":2,"mark":{"point":{"x":1,"y":2}},"on":[]}}},"body":text()}))
                .unwrap(),
            ),
            false,
        ),
        (
            Op::AnswerNote {
                note: 1,
                text: text(),
                did: true,
                change_ref: Some("2".into()),
            },
            false,
        ),
        (Op::Notes(nonlinear_wire::NotesOf::All), true),
        (
            Op::Wait {
                canvas: None,
                after: Some(0),
                hold_ms: None,
            },
            true,
        ),
        (
            Op::Comment {
                outside: false,
                id: id(),
                body: text(),
            },
            false,
        ),
        (Op::Handoff { id: id(), handoff }, false),
        (
            Op::Attach {
                issue: id(),
                name: "a.txt".into(),
                sha: "0".repeat(64),
                file: None,
                from: None,
            },
            false,
        ),
        (
            Op::Prove {
                id: id(),
                line: None,
                text: text(),
                attachment: None,
            },
            false,
        ),
        (Op::Ask(ask), false),
        (
            Op::AskAnswered {
                issue: id(),
                answer: Some(text()),
            },
            false,
        ),
        (Op::AskNotNeeded { ask: 1 }, false),
        (
            Op::Stuck {
                id: id(),
                why: Some(text()),
            },
            false,
        ),
        (
            Op::Submit {
                template: None,
                issue: issue.clone(),
                anyway: true,
                blocked_by: Vec::new(),
            },
            false,
        ),
        (
            Op::Create {
                issue: Box::new(issue.clone()),
                anyway: true,
                blocked_by: Vec::new(),
            },
            false,
        ),
        (
            Op::Resolve {
                id: id(),
                text: text(),
            },
            false,
        ),
        (
            Op::Learn {
                kind: "learned".into(),
                text: text(),
                source: None,
                project: None,
            },
            false,
        ),
        (
            Op::Done {
                had: None,
                id: id(),
                text: text(),
            },
            false,
        ),
        (
            Op::Check {
                had: None,
                id: id(),
                pass: true,
                text: text(),
            },
            false,
        ),
        (
            Op::Unclaim {
                id: id(),
                reason: None,
            },
            false,
        ),
        (Op::SignOff, false),
        (
            Op::File {
                id: 1,
                version: None,
            },
            true,
        ),
        // On the issue that it filed above, because it has let go of the other one.
        (Op::Edit(vec![edit]), false),
        (
            Op::Relate {
                from: "TST-2".into(),
                kind: "blocks".into(),
                to: id(),
            },
            false,
        ),
        (
            Op::Unrelate {
                from: "TST-2".into(),
                kind: "blocks".into(),
                to: id(),
            },
            false,
        ),
        (Op::Run(Report::Working), false),
        (Op::Runs(nonlinear_wire::RunsSaid::All(vec![])), false),
        (Op::WhoseRun, true),
        (
            Op::Retired {
                name: "agent-b".into(),
                crew: None,
            },
            true,
        ),
        (Op::RunsOn, true),
        (
            Op::EditIssue {
                outside: false,
                id: "TST-2".into(),
                changes: Vec::new(),
                blocked_by: vec![id()],
                related: Vec::new(),
                not_related: Vec::new(),
                duplicate: Vec::new(),
                not_duplicate: Vec::new(),
                not_blocked_by: Vec::new(),
            },
            false,
        ),
        (Op::Projects, true),
        (
            Op::ProjectPlan {
                before: None,
                project: "1".into(),
            },
            true,
        ),
        (
            Op::EditUpdate {
                project: "1".into(),
                revision: 1,
                health: nonlinear_wire::ProjectHealth::AtRisk,
                text: "A correction.".into(),
            },
            false,
        ),
        (
            Op::DraftUpdate {
                project: "1".into(),
                over: None,
                health: nonlinear_wire::ProjectHealth::AtRisk,
                text: "It waits.".into(),
            },
            false,
        ),
        (Op::Folders, true),
        (
            Op::EditFolder {
                name: "absent".into(),
                path: "test.md".into(),
                from: String::new(),
                text: String::new(),
            },
            false,
        ),
        (
            Op::Folder {
                name: "absent".into(),
                path: String::new(),
                offset: 0,
            },
            true,
        ),
        (
            Op::Pages {
                project: None,
                words: String::new(),
            },
            true,
        ),
        (
            Op::Page {
                page: 1,
                version: None,
                section: None,
            },
            true,
        ),
        (Op::PageVersions { page: 1 }, true),
        (
            Op::IssuesBlock {
                offset: 0,
                extra: None,
                text: "priority: urgent".into(),
            },
            true,
        ),
        (
            Op::AttachText {
                file: 9999,
                from: 1,
                text: "Revised".into(),
            },
            false,
        ),
        (
            Op::AttachToPage {
                page: 1,
                name: "a.png".into(),
                sha: "0".repeat(64),
                file: None,
                from: None,
            },
            false,
        ),
        (
            Op::NewPage(nonlinear_wire::NewPage {
                name: "Notes".into(),
                ..Default::default()
            }),
            false,
        ),
        (
            Op::WritePage(nonlinear_wire::WritePage {
                page: 1,
                ..Default::default()
            }),
            false,
        ),
        (
            Op::Suggestions {
                of: nonlinear_wire::SuggestionsOf::Page(1),
                past: 1,
            },
            true,
        ),
        (
            Op::AnswerSuggestions(nonlinear_wire::AnswerSuggestions {
                ids: vec![1],
                answer: nonlinear_wire::SuggestionAnswer::Withdraw,
                why: None,
                version: None,
                revisions: vec![],
            }),
            false,
        ),
        (
            Op::CheckPage {
                page: 2,
                until: None,
                how: text(),
            },
            false,
        ),
        (
            Op::PageWrong {
                page: 2,
                words: text(),
            },
            false,
        ),
        (
            Op::LeftOut {
                name: "agent-z".into(),
            },
            true,
        ),
        (
            Op::NameInFolder {
                name: "agent-b".into(),
                folder: "/work/new".into(),
                repo: Some("/work/repo/.git".into()),
                repo_unknown: false,
            },
            true,
        ),
        (Op::RunsAs { process: None }, false),
        (
            Op::CreateMany {
                issues: vec![issue],
                under: vec![None],
                anyway: true,
            },
            false,
        ),
        (Op::Rooms, true),
        (
            Op::Say(nonlinear_wire::Say {
                room: nonlinear_wire::RoomId::Everyone,
                text: text(),
                names: vec![],
                answers: None,
                files: vec![],
            }),
            false,
        ),
        (Op::ReadNew, false),
        (
            Op::ReadRoom {
                room: nonlinear_wire::RoomId::Everyone,
                before: None,
            },
            false,
        ),
        (Op::Links { id: id() }, true),
        (
            Op::Find {
                words: text(),
                limit: Some(5),
                how: nonlinear_wire::How::Best,
                expand: false,
            },
            true,
        ),
        (
            Op::Map {
                name: None,
                all: false,
            },
            true,
        ),
    ]
}

/// Makes the issue that these calls are about, with a file on it.
async fn with_a_file(s: &Server) {
    s.store
        .save_field(&owner_ctx(), number_field("Size"))
        .unwrap();
    s.store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                name: "Notes".into(),
                ..Default::default()
            },
        )
        .unwrap();
    let project = NewProject {
        team: "TST".into(),
        name: "The project".into(),
        goal: String::new(),
        color: None,
        state: None,
        priority: 0,
        lead: None,
        starts_on: None,
        due_on: None,
    };
    s.store.add_project(&owner_ctx(), project).unwrap();
    let id = s.issue("one").await;
    let (sha, _) = s.store.save_blob(&owner_ctx(), &b"a file"[..]).unwrap();
    s.store.attach(&owner_ctx(), &id, "b.txt", &sha).unwrap();
}

#[tokio::test]
async fn the_read_only_key_can_read_but_not_change() {
    let s = Server::new();
    with_a_file(&s).await;
    let reader = s.reader();
    let before: i64 = s.one("SELECT count(*) FROM events");
    let mut not_tried = all_calls::<Op>();
    not_tried.retain(|name| name != "owner" && name != "window");
    // Only a Mac dialog can authorize a request from the terminal.
    let pause = Op::AskPause {
        what: nonlinear_wire::PauseWhat::All,
        until: None,
        resume: false,
    };
    s.call(&reader, json!(pause)).await.refused(403);
    not_tried.remove(&call_name(&pause));
    for (op, looks) in agent_ops() {
        not_tried.remove(&call_name(&op));
        let answer = s.call(&reader, serde_json::to_value(&op).unwrap()).await;
        match (&op, looks) {
            // It isn't on shift, so there is nothing to offer it.
            (Op::Rooms | Op::Reviews { .. }, _) => assert_eq!(answer.status, 403),
            (Op::Repo { .. }, _) => assert_eq!(answer.status, 404),
            (Op::Next { .. } | Op::Folder { .. }, _) => assert_eq!(answer.status, 400, "{op:?}"),
            // The read-only call to create it was refused.
            (
                Op::Canvas { .. }
                | Op::CanvasHtml { .. }
                | Op::CanvasLook(_)
                | Op::CanvasShot(_)
                | Op::CanvasCheck(_),
                _,
            ) => assert_eq!(answer.status, 404),
            (_, true) => assert_eq!(answer.status, 200, "{op:?}: {}", answer.body),
            (_, false) => {
                let why = answer.refused(403);
                assert!(why.starts_with(LOOKS), "{op:?}: {why}");
            }
        }
    }
    assert!(not_tried.is_empty(), "{not_tried:?}");
    assert_eq!(s.one::<i64>("SELECT count(*) FROM events"), before);
}

async fn finish_claimed(s: &Server, id: &str) {
    let claim = s.store.view_issue(id).unwrap().claim.unwrap();
    let had = json!({ "crew": claim.crew, "since": claim.since });
    let done = json!({ "id": id, "text": "Fine.", "had": had });
    s.call(&s.owner(), json!({ "owner": { "mark_done": done } }))
        .await
        .ok();
}

/// An answer can get lost on its way, and then the same request comes again. If that is
/// refused, whoever sent it has to know whether the first one changed anything.
#[tokio::test]
async fn a_refusal_says_when_no_earlier_try_was_done() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    let id = s.issue("one").await;
    let claim = json!({ "claim": { "id": id } });
    let mark_done = json!({ "owner": { "mark_done": { "id": id, "text": "Fine." } } });
    s.call(&s.owner(), mark_done).await.ok();
    // The claim was sent before, and no answer came. By now the issue is finished.
    let request = Uuid::new_v4();
    let refused = s.repeat(&a, request, claim.clone()).await;
    assert_eq!(refused.status, 400, "{}", refused.body);
    assert_eq!(refused.body["nothing_done"], true, "{}", refused.body);
    assert_eq!(s.one::<i64>("SELECT count(*) FROM sessions"), 0);
    // One that was done gets its first answer again, whatever has happened since.
    let other = s.issue("two").await;
    let claim = json!({ "claim": { "id": other } });
    let request = Uuid::new_v4();
    let first = s.repeat(&a, request, claim.clone()).await.ok();
    finish_claimed(&s, &other).await;
    assert_eq!(s.repeat(&a, request, claim).await.ok(), first);
    // Under its number something else is refused, and that says nothing about the first.
    let comment = json!({ "comment": { "id": other, "body": "Hm." } });
    let refused = s.repeat(&a, request, comment).await;
    assert_eq!(refused.status, 400, "{}", refused.body);
    assert_eq!(refused.body.get("nothing_done"), None, "{}", refused.body);
    // It is only said about what an agent would have changed.
    let missing = json!({ "view": { "id": "TST-99" } });
    let refused = s.call(&a, missing).await;
    assert_eq!(refused.body.get("nothing_done"), None, "{}", refused.body);
    let again = json!({ "owner": { "mark_done": { "id": other, "text": "Fine." } } });
    let refused = s.call(&s.owner(), again).await;
    assert!(refused.status >= 400, "{}", refused.body);
    assert_eq!(refused.body.get("nothing_done"), None, "{}", refused.body);
    // Nor about a shift. What a hook says about one doesn't wait its turn, so an earlier
    // try of it can still be on its way.
    s.call(&a, json!({ "sign_on": {} })).await.ok();
    let elsewhere = a.at(&s.folder("elsewhere"));
    let refused = s.call(&elsewhere, json!({ "sign_on": {} })).await;
    assert!(refused.status >= 400, "{}", refused.body);
    assert_eq!(refused.body.get("nothing_done"), None, "{}", refused.body);
}

#[tokio::test]
async fn forgetting_a_reply_does_not_mean_the_claim_was_never_made() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    let id = s.issue("one").await;
    let claim = json!({ "claim": { "id": id } });
    let request = Uuid::new_v4();
    let first = s.repeat(&a, request, claim.clone()).await.ok();
    finish_claimed(&s, &id).await;
    s.clock.advance(7 * 24 * 60 * MINUTE);
    s.store.forget_old_replies().unwrap();
    assert_eq!(s.repeat(&a, request, claim.clone()).await.ok(), first);
    s.clock.advance(1);
    s.store.forget_old_replies().unwrap();
    let refused = s.repeat(&a, request, claim.clone()).await;
    assert_eq!(refused.status, 400, "{}", refused.body);
    assert_eq!(refused.body.get("nothing_done"), None, "{}", refused.body);
    // The history of this request says nothing about another agent's try.
    let other = s.agent("agent-b").await;
    let theirs = s.repeat(&other, request, claim.clone()).await;
    assert_eq!(theirs.body["nothing_done"], true, "{}", theirs.body);
    // A different request for the same issue still gets a definite answer.
    assert_eq!(s.call(&a, claim).await.body["nothing_done"], true);
}

#[tokio::test]
async fn every_call_does_its_work_for_an_agent_and_none_of_it_as_nonlinear() {
    let s = Server::new();
    with_a_file(&s).await;
    let a = s.agent("agent-a").await;
    for (op, _) in agent_ops() {
        let answer = s.call(&a, serde_json::to_value(&op).unwrap()).await;
        let expected = match op {
            // No linked repository or issue worktree in this copy.
            Op::Repo { .. } | Op::ToMerge { .. } => 404,
            Op::Started { .. } => 400,
            // Nothing to offer before the agent is on shift.
            Op::Next { .. } | Op::Judge { .. } => 400,
            // No vote and no review runs.
            Op::Opinion { .. } => 404,
            Op::Vote { .. } | Op::Review { .. } => 400,
            // The question has its answer by then.
            Op::AskNotNeeded { .. } => 400,
            // Nobody was asked for that screen.
            Op::CanvasRelease { .. } => 400,
            // There is no such folder.
            Op::Folder { .. } | Op::EditFolder { .. } => 400,
            // Nothing is kept under that hash, its own work is no work to check,
            // and it has let go of the issue by saying that it's done.
            Op::Attach { .. }
            | Op::AttachToPage { .. }
            | Op::AttachText { .. }
            | Op::CanvasPicture(_)
            | Op::AnswerSuggestions(_) => 404,
            // No update has been published yet.
            Op::EditUpdate { .. } => 400,
            // No window is open that could draw it.
            Op::CanvasShot(_) | Op::CanvasCheck(_) => 503,
            Op::Check { .. } => 409,
            Op::Unclaim { .. } => 409,
            _ => 200,
        };
        assert_eq!(answer.status, expected, "{op:?}: {}", answer.body);
    }
    let others: i64 = s.one(
        "SELECT count(*) FROM events WHERE actor NOT IN ('owner', 'crew:1')
         AND kind NOT LIKE 'issue.%'",
    );
    assert_eq!(others, 0);
}

#[tokio::test]
async fn the_owner_may_do_what_agents_do_and_its_own() {
    let s = Server::new();
    with_a_file(&s).await;
    s.agent("agent-a").await;
    let owner = s.owner();
    for (op, _) in agent_ops() {
        let answer = s.call(&owner, serde_json::to_value(&op).unwrap()).await;
        let expected = match op {
            // What only makes sense for an agent, the core says so.
            Op::Repo { .. } | Op::ToMerge { .. } => 404,
            // Nobody has asked anything, because the owner can't.
            Op::AskNotNeeded { .. } => 404,
            Op::Started { .. }
            | Op::SignOn { .. }
            | Op::SignOff
            | Op::RunsAs { .. }
            | Op::Heard { .. }
            | Op::Run(_)
            | Op::Runs(_)
            | Op::Told { .. }
            | Op::Claim { .. }
            | Op::Unclaim { .. }
            | Op::Ask(_)
            | Op::AskAnswered { .. } => 403,
            Op::Opinion { .. } => 403,
            Op::ReadNew
            | Op::Next { .. }
            | Op::Check { .. }
            | Op::Judge { .. }
            | Op::Review { .. }
            | Op::Vote { .. }
            | Op::CanvasRelease { .. }
            | Op::Folder { .. }
            | Op::EditFolder { .. } => 400,
            Op::Attach { .. }
            | Op::AttachToPage { .. }
            | Op::AttachText { .. }
            | Op::CanvasPicture(_)
            | Op::AnswerSuggestions(_) => 404,
            // No update has been published yet.
            Op::EditUpdate { .. } => 400,
            // No window is open that could draw it.
            Op::CanvasShot(_) | Op::CanvasCheck(_) => 503,
            _ => 200,
        };
        assert_eq!(answer.status, expected, "{op:?}: {}", answer.body);
    }
    for mut op in owner_ops() {
        if let OwnerOp::EmptyTrash(nonlinear_wire::EmptyTrash::These(these)) = &mut op {
            // Which line of the history put it there, the list says.
            let items = s.store.trashed().unwrap().items;
            these[0].event = items
                .iter()
                .find(|item| item.kind == these[0].kind)
                .unwrap()
                .event;
        }
        if let OwnerOp::PublishUpdate { draft, .. } = &mut op {
            *draft = Some(s.one("SELECT upto FROM updates WHERE state = 'draft'"));
        }
        if let OwnerOp::PickToIssue { kept: seen, .. } = &mut op {
            // Only what is picked, as the window saw it.
            let last: u32 =
                s.one("SELECT max(version) FROM canvas_screens WHERE canvas_id = 1 AND n = 2");
            let change: i64 = s.one("SELECT max(n) FROM canvas_changes WHERE canvas_id = 1");
            let kept = json!({"change": change, "version": last, "size": [390, 844]});
            let to = json!({"thing": 2, "name": "A", "why": "", "kept": &kept});
            let changes = json!([{"field": "picked", "from": null, "to": to}]);
            let pick = json!({"edit": [{"what": {"canvas": 1}, "changes": changes}]});
            let answer = s.call(&owner, pick).await;
            assert_eq!(answer.status, 200, "{}", answer.body);
            *seen = Some(serde_json::from_value(kept).unwrap());
        }
        let expected = match op {
            OwnerOp::WorkRepo { .. }
            | OwnerOp::WorkFolder { .. }
            | OwnerOp::LinkPull { .. }
            | OwnerOp::GoesFirst { .. }
            | OwnerOp::TrustAuthor { .. } => 404,
            OwnerOp::MayMerge { .. } => 400,
            OwnerOp::Answer { .. } | OwnerOp::RejectReport { .. } | OwnerOp::Undo { .. } => 404,
            // Cycles and estimates are off.
            OwnerOp::CycleDates { .. }
            | OwnerOp::AskForVote { .. }
            | OwnerOp::DiscardUpdate { .. } => 400,
            OwnerOp::BuildOpinion(_)
            | OwnerOp::AskAboutIdea(_)
            | OwnerOp::RequestOpinions { .. } => 400,
            OwnerOp::EndOpinions { .. } | OwnerOp::ChooseSummaryWriter { .. } => 404,
            OwnerOp::EndVote { .. } | OwnerOp::SettleVote { .. } => 404,
            // This rule has no schedule or runs yet.
            OwnerOp::SkipAutomation { .. } | OwnerOp::UndoAutomation { .. } => 400,
            // Nobody has worked on the issue in a folder.
            OwnerOp::PlaceNote { .. } => 400,
            // The canvas isn't at the change that this preview showed.
            OwnerOp::CanvasBack { .. } => 400,
            // No font was sent.
            OwnerOp::AddFont { .. } | OwnerOp::RenameFont { .. } => 404,
            // There is one label only.
            OwnerOp::JoinLabels { .. } | OwnerOp::NotRelated { .. } => 404,
            // It came back a moment ago.
            OwnerOp::RestoreShown(_) => 400,
            // Nobody has it, and it is done already.
            OwnerOp::EndClaim { .. } | OwnerOp::MarkDone { .. } => 400,
            _ => 200,
        };
        let named = format!("{op:?}");
        let op = serde_json::to_value(Op::Owner(op)).unwrap();
        let answer = s.call(&owner, op).await;
        assert_eq!(answer.status, expected, "{named}: {}", answer.body);
    }
    assert_eq!(s.sessions(), 0);
}

#[tokio::test]
async fn stand_down_is_409_with_its_code() {
    let s = Server::new();
    let id = s.issue("one").await;
    let (a, b) = (s.agent("agent-a").await, s.agent("agent-b").await);
    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    let answer = s.call(&b, json!({ "claim": { "id": id } })).await;
    assert_eq!(answer.stand_down(), Some("claimed"));
    assert_eq!(answer.body["detail"]["crew"], "agent-a");
    let why = answer.refused(409);
    assert!(why.contains("agent-a"), "{why}");

    // Other kinds have a status of their own, and no code.
    for (op, status) in [
        (json!({ "view": { "id": "TST-99" } }), 404),
        (json!({ "view": { "id": "nonsense" } }), 400),
    ] {
        let answer = s.call(&b, op).await;
        assert_eq!(answer.stand_down(), None);
        answer.refused(status);
    }
}

#[tokio::test]
async fn the_first_changing_command_starts_a_session() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    // Looking never does.
    for op in [
        json!("whoami"),
        json!("mine"),
        json!({ "view": { "id": id } }),
    ] {
        s.call(&a, op).await.ok();
    }
    assert_eq!(s.sessions(), 0);

    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    let session: String = s.one("SELECT id FROM sessions");
    let seen: bool = s.one("SELECT hooked OR wrapped FROM sessions");
    assert!(!seen);
    let program: String = s.one("SELECT program FROM sessions");
    assert_eq!(program, "test");

    let comment = json!({ "comment": { "id": id, "body": "Started." } });
    s.call(&a, comment).await.ok();
    assert_eq!(s.one::<i64>("SELECT count(*) FROM sessions"), 1);
    let me = s.call(&a, json!("whoami")).await.ok();
    assert_eq!(me["name"], "agent-a");
    assert_eq!(me["session"]["id"], session);
}

#[tokio::test]
async fn an_agent_that_only_said_something_can_go_on_anywhere() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    s.call(&a.run("run-1"), comment.clone()).await.ok();
    // Its program was closed, and the next one starts.
    let next = a.at(&s.folder("there"));
    for who in [a.run("run-2"), next.clone(), next.run("run-3")] {
        let me = s.call(&who, json!("whoami")).await.ok();
        assert_eq!(me["name"], "agent-a");
        s.call(&who, comment.clone()).await.ok();
        assert_eq!(s.sessions(), 1);
    }
    // One that holds an issue keeps the others out.
    s.call(&next.run("run-3"), json!({ "claim": { "id": id } }))
        .await
        .ok();
    for who in [a.clone(), next.run("run-4")] {
        let answer = s.call(&who, comment.clone()).await;
        assert_eq!(answer.stand_down(), Some("name_in_use"));
    }
}

/// An agent with one question on TST-1, which the owner has answered.
async fn answered() -> (Server, Agent) {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    let ask = json!({ "ask": { "issue": id, "question": "Which one?" } });
    let ask = s.call(&a, ask).await.ok();
    let answer = json!({ "owner": { "answer": { "ask": ask, "answer": "That one." } } });
    s.call(&s.owner(), answer).await.ok();
    (s, a)
}

#[tokio::test]
async fn the_notice_comes_once() {
    let (s, a) = answered().await;
    let line = "Answered: TST-1. Run `non view TST-1`.";
    // Until the agent has really got to see it. Refusals carry it as well.
    let first = s.call(&a, json!("whoami")).await;
    assert_eq!(first.notice(), Some(line));
    for op in [
        json!({ "view": { "id": "TST-9" } }),
        json!({ "owner": "back_up_now" }),
        json!("launch"),
    ] {
        let refused = s.call(&a, op).await;
        assert_ne!(refused.status, 200);
        assert_eq!(refused.notice(), Some(line));
    }
    let nowhere = request(Method::GET, "/v1/nowhere", Some(&a.key));
    let nowhere = s.send(nowhere.body(Body::empty()).unwrap()).await;
    assert_eq!((nowhere.status, nowhere.notice()), (404, None));

    let told = json!({ "told": { "notice": first.body["notice"] } });
    let told = s.call(&a, told).await;
    assert_eq!((told.status, told.notice()), (200, None));
    assert_eq!(s.call(&a, json!("whoami")).await.notice(), None);
    // Nobody else hears any of it.
    let b = s.agent("agent-b").await;
    for who in [&b, &s.owner(), &s.reader()] {
        assert_eq!(s.call(who, json!("whoami")).await.notice(), None);
    }
}

#[tokio::test]
async fn hearing_a_notice_for_somebody_else_does_nothing() {
    let (s, a) = answered().await;
    let b = s.agent("agent-b").await;
    let notice = s.call(&a, json!("whoami")).await.body["notice"].clone();
    s.call(&b, json!({ "told": { "notice": notice } }))
        .await
        .ok();
    assert!(s.call(&a, json!("whoami")).await.notice().is_some());
    // Nor does another run get to say so for one that has an issue.
    let claim = json!({ "claim": { "id": "TST-1" } });
    let first = a.run("run-1");
    s.call(&first, claim).await.ok();
    let other = a.run("run-2");
    s.call(&other, json!({ "told": { "notice": notice } }))
        .await
        .refused(409);
    // An unnamed command here still goes to the first run's session.
    let here = s.call(&a, json!("whoami")).await;
    let named = s.call(&first, json!("whoami")).await;
    assert!(named.body["ok"]["session"]["id"].is_string());
    assert_eq!(here.body["ok"]["session"], named.body["ok"]["session"]);
    assert_eq!(here.body["notice"], notice);
    assert_eq!(named.body["notice"], notice);
}

/// Every text in a value is replaced with a made-up word, each another one.
fn made_up(value: &mut Value, words: &mut Vec<String>) {
    match value {
        Value::String(text) => {
            let word = format!("madeup{}word", words.len());
            text.clone_from(&word);
            words.push(word);
        }
        Value::Array(all) => all.iter_mut().for_each(|one| made_up(one, words)),
        Value::Object(all) => all.values_mut().for_each(|one| made_up(one, words)),
        _ => {}
    }
}

#[tokio::test]
async fn no_key_or_message_text_in_the_logs() {
    let s = Server::new();
    s.issue("a title that matters").await;
    let a = s.agent("agent-a").await;
    let mut words = vec![
        "a title that matters".to_owned(),
        "agent-a".to_owned(),
        "TST-1".to_owned(),
        "Some words".to_owned(),
        s.dir.path().to_str().unwrap().to_owned(),
        s.store.dir().to_str().unwrap().to_owned(),
        a.folder.to_str().unwrap().to_owned(),
    ];
    let agent_ops = || agent_ops().into_iter().map(|(op, _)| op);
    let calls = s.lines.all().len();
    let mut sent = 0;
    for (who, ops) in [
        (&a, agent_ops().collect::<Vec<_>>()),
        (
            &s.owner(),
            agent_ops()
                .chain(owner_ops().into_iter().map(Op::Owner))
                .collect(),
        ),
        (&s.reader(), agent_ops().collect()),
    ] {
        for op in ops {
            // Once as it works, and once with rubbish in every text.
            let op = serde_json::to_value(&op).unwrap();
            let mut rubbish = op.clone();
            if op.is_object() {
                made_up(&mut rubbish, &mut words);
            }
            for op in [op, rubbish] {
                s.call(who, op).await;
                sent += 1;
            }
        }
    }
    // What can't be read, isn't there, or doesn't get in.
    let mut odd = a.clone();
    odd.run = Some("madeuprun".into());
    s.call(&odd, json!("madeupcall")).await;
    s.call(&odd, json!({ "madeupcall": "madeuptext" })).await;
    // Folders that aren't there, aren't folders, or can't be.
    let file = s.dir.path().join("madeupfile");
    fs::write(&file, "x").unwrap();
    let long = format!("/{}", "madeup".repeat(1000));
    for folder in [
        "/madeupfolder/inside".as_ref(),
        "madeupfolder".as_ref(),
        "/madeupfolder/../other".as_ref(),
        "/madeup\0folder".as_ref(),
        long.as_ref(),
        file.join("inside").as_path(),
        file.as_path(),
    ] {
        for place in [
            a.at(folder),
            Agent {
                worktree: Some(folder.into()),
                ..a.clone()
            },
        ] {
            let comment = json!({ "comment": { "id": "TST-1", "body": "madeuptext" } });
            let status = s.call(&place, comment).await.status;
            // The log quotes what a 500 says.
            assert!(status < 500, "{status} for {folder:?}");
            sent += 1;
        }
    }
    s.post(&a.key, b"madeupjunk".to_vec()).await.refused(400);
    s.post("madeupkey", b"{}".to_vec()).await.refused(401);
    let nowhere = request(Method::GET, "/madeuppath?madeupquery", Some(&a.key));
    s.send(nowhere.body(Body::empty()).unwrap()).await;
    sent += 5;
    words.push("madeup".into());
    words.extend(s.keys().into_values());
    words.extend([s.owner().key, s.reader().key, a.key.clone()]);

    let lines = s.lines.all();
    // One line for each call, and one for each backup.
    let made = lines[calls..]
        .iter()
        .filter(|l| l.ends_with(" backup made"));
    assert_eq!(lines.len() - calls, sent + made.count());
    for line in &lines {
        for word in &words {
            assert!(!line.contains(word.as_str()), "{word} in {line}");
        }
    }
}

#[tokio::test]
async fn a_line_says_who_what_how_it_went_and_how_long() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    s.call(&a, json!({ "view": { "id": "TST-1" } })).await;
    let line = s.lines.last();
    let parts: Vec<&str> = line.split(' ').collect();
    assert!(parts[0].parse::<jiff::Timestamp>().is_ok(), "{line}");
    assert_eq!(parts[1..5], ["crew", "1", "view", "404"], "{line}");
    assert!(parts[5].parse::<u64>().is_ok(), "{line}");
    assert_eq!(parts[6..], ["ms"], "{line}");

    for (who, says) in [
        (s.owner(), " owner whoami 200 "),
        (s.reader(), " read only whoami 200 "),
    ] {
        s.call(&who, json!("whoami")).await;
        assert!(s.lines.last().contains(says), "{}", s.lines.last());
    }
    s.post("nothing", Vec::new()).await;
    assert!(s.lines.last().contains(" nobody call 401 "));
    let nowhere = request(Method::GET, "/keys.json", None);
    s.raw(nowhere.body(Body::empty()).unwrap()).await;
    assert!(s.lines.last().contains(" nobody unknown address 401 "));
}

#[tokio::test]
async fn only_a_refused_health_check_is_worth_a_line() {
    let s = Server::new();
    let ask = async |method: Method, origin: Option<&str>| {
        let mut asks = request(method, "/v1/health", None);
        if let Some(origin) = origin {
            asks = asks.header("origin", origin);
        }
        let before = s.lines.all().len();
        let response = s.raw(asks.body(Body::empty()).unwrap()).await;
        let lines = s.lines.all().split_off(before);
        (response.status().as_u16(), lines)
    };
    assert_eq!(ask(Method::GET, None).await, (200, Vec::new()));
    for (method, origin, status) in [
        (Method::GET, Some("https://example.com"), 403),
        (Method::POST, None, 405),
    ] {
        let (got, lines) = ask(method, origin).await;
        assert_eq!(got, status);
        assert_eq!(lines.len(), 1, "{lines:?}");
        let says = format!(" nobody health {status} ");
        assert!(lines[0].contains(&says), "{lines:?}");
    }
}

#[tokio::test]
async fn it_listens_on_this_mac_only() {
    let listener = listen(0).await.unwrap();
    let address = listener.local_addr().unwrap();
    assert_eq!(address.ip().to_string(), "127.0.0.1");
    // One that is taken is left to whoever has it.
    let error = listen(address.port()).await.unwrap_err().to_string();
    assert!(error.contains("already in use"), "{error}");
    assert!(error.contains("NONLINEAR_PORT"), "{error}");
}

/// The server on another folder.
fn opens(s: &Server, dir: TempDir, home: &std::path::Path) -> Server {
    let clock = Arc::new(TestClock::new());
    let store = Arc::new(Store::open(Home::open(home).unwrap(), clock.clone()).unwrap());
    let settings = nonlinear_server::Settings {
        log: s.lines.log(),
        ..Default::default()
    };
    let app = nonlinear_server::App::new(Arc::clone(&store), PORT, settings);
    let app = Arc::new(app.unwrap());
    Server {
        router: Arc::clone(&app).router(),
        app,
        store,
        clock,
        lines: s.lines.clone(),
        dir,
    }
}

/// Only the database is put back by hand, and the file with the keys of that day is still
/// beside it, or came back too. Somebody who was retired since has a key in there. No key from
/// before opens anything, and everybody in the crew has a new one.
#[tokio::test]
async fn an_old_key_opens_nothing_after_a_backup_was_put_back_by_hand() {
    let s = Server::new();
    let (a, b) = (s.agent("agent-a").await, s.agent("agent-b").await);
    let snapshot = s.store.back_up().unwrap();
    let new = TempDir::new().unwrap();
    let home = new.path().join("by-hand");
    fs::create_dir(&home).unwrap();
    for (from, name) in [
        (snapshot.dir.join("nonlinear.db"), "nonlinear.db"),
        (s.file("keys.json"), "keys.json"),
    ] {
        fs::copy(from, home.join(name)).unwrap();
    }
    let back = opens(&s, new, &home);
    for old in [&a, &b] {
        back.call(old, json!("whoami")).await.refused(401);
    }
    for (name, old) in [("agent-a", &a.key), ("agent-b", &b.key)] {
        let new = back.key_of(name);
        assert_ne!(&new, old);
        let answer = back
            .call(
                &Agent {
                    key: new,
                    ..a.clone()
                },
                json!("whoami"),
            )
            .await;
        assert_eq!(answer.status, 200, "{name}: {}", answer.body);
    }
}

#[tokio::test]
async fn a_restored_copy_gives_agents_new_keys() {
    let s = Server::new();
    let id = s.issue("one").await;
    let (a, b) = (s.agent("agent-a").await, s.agent("agent-b").await);
    let made = s
        .call(&s.owner(), json!({ "owner": "back_up_now" }))
        .await
        .ok();
    let snapshot = made["made"]["dir"].as_str().unwrap().to_owned();
    let new = TempDir::new().unwrap();
    let home = new.path().join("restored");
    restore_into(snapshot.as_ref(), &home).unwrap();
    // A backup holds no keys, not even an old one.
    let keys = [&a.key, &b.key, &s.owner().key, &s.reader().key];
    for file in fs::read_dir(&home).unwrap() {
        let name = file.unwrap().file_name().into_string().unwrap();
        assert!(!name.contains("key") && name != SERVER_FILE, "{name}");
    }
    let database = fs::read(home.join("nonlinear.db")).unwrap();
    for key in keys {
        let key = key.as_bytes();
        assert!(!database.windows(key.len()).any(|there| there == key));
    }

    let restored = opens(&s, new, &home);
    for old in [&a, &b] {
        restored.call(old, json!("whoami")).await.refused(401);
    }
    assert_eq!(restored.keys().len(), 2);
    let a = Agent {
        key: restored.key_of("agent-a"),
        ..a
    };
    restored
        .call(&a, json!({ "claim": { "id": id } }))
        .await
        .ok();
    let live: i64 = restored.one("SELECT count(*) FROM crew_keys WHERE revoked_at IS NULL");
    assert_eq!(live, 2);
}

// ---- Keys ----

#[tokio::test]
async fn a_key_is_only_taken_from_its_one_place() {
    let s = Server::new();
    let key = s.owner().key;
    let ask = async |uri: &str, headers: &[(&str, String)]| {
        let mut asked = request(Method::POST, uri, None);
        for (name, value) in headers {
            asked = asked.header(*name, value.as_str());
        }
        s.raw(asked.body(Body::empty()).unwrap()).await.status()
    };
    // Past the door an empty body is a call that can't be read.
    let good = ("authorization", format!("Bearer {key}"));
    assert_eq!(ask("/v1/call", std::slice::from_ref(&good)).await, 400);
    let small = ("authorization", format!("bearer {key}"));
    assert_eq!(ask("/v1/call", &[small]).await, 400);
    for (uri, headers) in [
        (
            format!("/v1/call?key={key}&authorization=Bearer%20{key}"),
            vec![],
        ),
        ("/v1/call".into(), vec![("authorization", key.clone())]),
        (
            "/v1/call".into(),
            vec![("authorization", format!("Basic {key}"))],
        ),
        (
            "/v1/call".into(),
            vec![("authorization", format!("Bearer  {key}"))],
        ),
        (
            "/v1/call".into(),
            vec![("authorization", format!("Bearer {key} "))],
        ),
        ("/v1/call".into(), vec![("authorization", "Bearer ".into())]),
        ("/v1/call".into(), vec![("authorization", "Bearer".into())]),
        ("/v1/call".into(), vec![("x-api-key", key.clone())]),
        (
            "/v1/call".into(),
            vec![("cookie", format!("authorization=Bearer {key}"))],
        ),
        ("/v1/call".into(), vec![good.clone(), good.clone()]),
        (
            "/v1/call".into(),
            vec![("authorization", format!("Bearer {}", key.to_uppercase()))],
        ),
        (
            "/v1/call".into(),
            vec![("authorization", format!("Bearer {}", &key[..key.len() - 1]))],
        ),
    ] {
        assert_eq!(ask(&uri, &headers).await, 401, "{uri} {headers:?}");
    }
}

#[tokio::test]
async fn the_files_with_keys_are_for_the_owners_account_alone() {
    let dir = TempDir::new().unwrap();
    let clock = Arc::new(TestClock::new());
    let s = Server::on(dir, clock.clone(), clock, |_| ());
    let a = s.agent("agent-a").await;
    let files = ["owner.key", "read.key", "keys.json"];
    for file in files {
        assert_eq!(mode(&s.file(file)), 0o600, "{file}");
    }
    // What was open to others is closed, and the keys stay.
    let before: Vec<String> = files.map(|file| s.read(file)).into();
    for file in files {
        fs::set_permissions(s.file(file), Permissions::from_mode(0o644)).unwrap();
    }
    let s = s.again();
    for (file, before) in files.iter().zip(before) {
        assert_eq!(mode(&s.file(file)), 0o600, "{file}");
        assert_eq!(s.read(file), before, "{file}");
    }
    s.call(&a, json!("whoami")).await.ok();
    // Nothing half-written is left beside them.
    for entry in fs::read_dir(s.store.dir()).unwrap() {
        let name = entry.unwrap().file_name().into_string().unwrap();
        assert!(!name.starts_with('.'), "{name}");
    }
}

#[tokio::test]
async fn nobody_ever_reads_half_a_key_file() {
    let s = Server::new();
    s.agent("agent-a").await;
    let path = s.file("keys.json");
    let over = Arc::new(AtomicBool::new(false));
    let reading = {
        let over = Arc::clone(&over);
        std::thread::spawn(move || {
            let mut read = 0;
            while !over.load(Ordering::SeqCst) {
                let text = fs::read_to_string(&path).unwrap();
                let keys: BTreeMap<String, String> = serde_json::from_str(&text).unwrap();
                assert_eq!(keys.len(), 2);
                assert!(keys.contains_key(&keys["crew:1"]));
                read += 1;
            }
            read
        })
    };
    for turn in 0..30 {
        let rename = json!({ "rename_crew": { "id": 1, "name": format!("agent {turn}") } });
        s.call(&s.owner(), json!({ "owner": rename })).await.ok();
    }
    over.store(true, Ordering::SeqCst);
    assert!(reading.join().unwrap() > 0);
}

#[tokio::test]
async fn the_key_file_keeps_in_step_with_the_crew() {
    let s = Server::new();
    let new = json!({ "owner": { "add_crew": { "name": "agent-é", "family": "one" } } });
    let (request, owner) = (Uuid::new_v4(), s.owner());
    let added = s.repeat(&owner, request, new.clone()).await;
    // The answer has the number and nothing of the key.
    assert_eq!(added.clone().ok(), 1);
    assert_eq!(added.body, json!({ "ok": 1, "notice": null }));
    let first = s.key_of("agent-é");
    let agent = |key: &str| Agent {
        key: key.into(),
        ..s.owner()
    };
    s.call(&agent(&first), json!("whoami")).await.ok();

    // Repeating it replaces the key, and the file has the one that works.
    s.repeat(&owner, request, new).await.ok();
    let second = s.key_of("AGENT-É");
    assert_ne!(first, second);
    s.call(&agent(&first), json!("whoami")).await.refused(401);
    s.call(&agent(&second), json!("whoami")).await.ok();

    // A new name has the same key, and the old name none.
    let rename = json!({ "owner": { "rename_crew": { "id": 1, "name": "agent-b" } } });
    s.call(&owner, rename).await.ok();
    let expected = BTreeMap::from([(name_key("agent-b"), second.clone())]);
    assert_eq!(s.keys(), expected);
    // One that is refused changes nothing.
    let refused = json!({ "owner": { "rename_crew": { "id": 1, "name": "owner" } } });
    s.call(&owner, refused).await.refused(400);
    assert_eq!(s.keys(), expected);
    s.call(&agent(&second), json!("whoami")).await.ok();
}

/// A name in the file never leads to the key of somebody else.
async fn every_key_is_its_owners(s: &Server) {
    for (name, key) in s.keys() {
        let agent = Agent { key, ..s.owner() };
        let me = s.call(&agent, json!("whoami")).await.ok();
        let known = name_key(me["name"].as_str().unwrap());
        let taken: bool = s.one(&format!(
            "SELECT EXISTS(SELECT 1 FROM crew WHERE name_key = '{name}')"
        ));
        assert!(known == name || !taken, "{name} leads to {known}");
    }
}

fn told_about_keys(s: &Server) -> usize {
    let asks = s.store.open_asks().unwrap();
    let about = asks
        .iter()
        .filter(|ask| ask.question.contains("agents' keys"));
    about.count()
}

#[tokio::test]
async fn a_key_file_that_cannot_be_saved_is_owed_and_tried_again() {
    let s = Server::new();
    s.agent("agent-a").await;
    s.agent("agent-b").await;
    let (a, b) = (s.key_of("agent-a"), s.key_of("agent-b"));
    let owner = s.owner();
    let mut jobs = Jobs::new(Arc::clone(&s.app));
    let data = s.store.dir().to_owned();
    let close = |mode: u32| {
        fs::set_permissions(&data, Permissions::from_mode(mode)).unwrap();
    };
    let rename = |id: i64, name: &str| {
        s.call(
            &owner,
            json!({ "owner": { "rename_crew": { "id": id, "name": name } } }),
        )
    };
    let add = |name: &str| {
        s.call(
            &owner,
            json!({ "owner": { "add_crew": { "name": name, "family": "f" } } }),
        )
    };

    close(0o500);
    let why = rename(1, "agent-c").await.refused(500);
    assert!(why.contains("has its new name"), "{why}");
    assert!(why.contains("every 30 seconds"), "{why}");
    // The next ones would make it worse: this name still leads to the first key.
    for refused in [rename(2, "agent-a").await, add("agent-d").await] {
        let why = refused.refused(500);
        assert!(why.starts_with("Nothing was done"), "{why}");
        every_key_is_its_owners(&s).await;
    }
    let names: String = s.one("SELECT group_concat(name) FROM crew");
    assert_eq!(names, "agent-c,agent-b");
    // The owner is told, once, for as long as it lasts.
    for _ in 0..3 {
        jobs.round();
        assert_eq!(told_about_keys(&s), 1);
    }
    assert!(!s.lines.all().iter().any(|line| line.contains("agent-")));
    close(0o700);
    jobs.round();
    assert_eq!(told_about_keys(&s), 0);
    let expected = BTreeMap::from([
        (name_key("agent-b"), b.clone()),
        (name_key("agent-c"), a.clone()),
    ]);
    assert_eq!(s.keys(), expected);
    // Nothing is owed any more, so nothing is written.
    fs::write(s.file("keys.json"), "{}").unwrap();
    jobs.round();
    assert_eq!(s.read("keys.json"), "{}");

    rename(2, "agent-a").await.ok();
    close(0o500);
    let why = add("agent-d").await.refused(500);
    assert!(why.starts_with("The agent was added"), "{why}");
    let id: i64 = s.one("SELECT id FROM crew WHERE name = 'agent-d'");
    assert_eq!(id, 3);
    close(0o700);
    // It doesn't take a round: whatever comes next saves what is owed first.
    let refused = rename(3, "owner").await;
    refused.refused(400);
    let keys = s.keys();
    assert_eq!(keys.len(), 3);
    assert_eq!((&keys["AGENT-A"], &keys["AGENT-C"]), (&b, &a));
    every_key_is_its_owners(&s).await;
    add("agent-e").await.ok();
    assert_eq!(s.keys().len(), 4);
    every_key_is_its_owners(&s).await;
}

#[tokio::test]
async fn half_written_key_files_go_at_the_start_and_nothing_else_does() {
    let s = Server::new();
    s.agent("agent-a").await;
    let ours = [
        ".owner.key-aB3xYz",
        ".read.key-000000",
        ".keys.json-ABCDEF",
        &format!(".{SERVER_FILE}-zzzzzz"),
    ];
    let others = [
        ".keys.json-aB3xY",
        ".keys.json-aB3xYzz",
        ".keys.json-aB3xY_",
        ".keys.json-aB3x\u{e9}",
        ".keys.jsonaB3xYz",
        "keys.json-aB3xYz",
        ".notes.txt-aB3xYz",
        ".keys.json-aB3xYz.txt",
    ];
    for name in ours.iter().chain(&others) {
        fs::write(s.file(name), "half").unwrap();
    }
    // Only a file can be one, whatever it is called.
    fs::create_dir(s.file(".owner.key-folder")).unwrap();
    symlink("elsewhere", s.file(".read.key-a1ink0")).unwrap();
    let s = s.again();
    for name in ours {
        assert!(!s.file(name).exists(), "{name}");
    }
    for name in others
        .iter()
        .chain(&[".owner.key-folder", ".read.key-a1ink0"])
    {
        assert!(fs::symlink_metadata(s.file(name)).is_ok(), "{name}");
    }
}

#[tokio::test]
async fn at_the_start_everyone_gets_a_key_that_works() {
    let s = Server::new();
    let (a, _, c) = (
        s.agent("agent-a").await,
        s.agent("agent-b").await,
        s.agent("agent-c").await,
    );
    let gone = s.key_of("agent-b");
    // agent-a's is as from before the newest one, agent-b's is missing and
    // agent-c's is somebody else's.
    let mut keys = s.keys();
    let old = keys[&name_key("agent-a")].clone();
    s.store.issue_keys(&[1]).unwrap();
    keys.remove(&name_key("agent-b"));
    keys.insert(name_key("agent-c"), old.clone());
    fs::write(s.file("keys.json"), serde_json::to_vec(&keys).unwrap()).unwrap();
    let mut s = s.again();
    for old in [&a.key, &gone, &c.key] {
        let old = Agent {
            key: old.clone(),
            ..a.clone()
        };
        s.call(&old, json!("whoami")).await.refused(401);
    }
    for swapped in [false, true] {
        if swapped {
            // Two that work, each under the other's name.
            let mut keys = s.keys();
            let (one, two) = (s.key_of("agent-a"), s.key_of("agent-b"));
            keys.insert(name_key("agent-a"), two);
            keys.insert(name_key("agent-b"), one);
            fs::write(s.file("keys.json"), serde_json::to_vec(&keys).unwrap()).unwrap();
            s = s.again();
        }
        for name in ["agent-a", "agent-b", "agent-c"] {
            let who = Agent {
                key: s.key_of(name),
                ..a.clone()
            };
            let me = s.call(&who, json!("whoami")).await.ok();
            assert_eq!(me["name"], name);
        }
    }

    // The next start changes nothing, and forgets who isn't in the crew.
    let before = s.keys();
    let trash = "UPDATE crew SET trashed_at = 1 WHERE id = 2";
    let s = {
        s.store
            .write(&nonlinear_core::testing::owner_ctx(), "trash", &(), |tx| {
                tx.conn.execute(trash, [])?;
                tx.event("crew.trash", None, Value::Null, Value::Null)
            })
            .unwrap();
        s.again()
    };
    let mut expected = before;
    expected.remove(&name_key("agent-b"));
    assert_eq!(s.keys(), expected);
}

#[tokio::test]
async fn a_key_file_that_cannot_be_read_is_set_aside() {
    let broken = "{ \"agent-a\": \"nlc_half";
    for turn in 1..=2 {
        let s = Server::new();
        let a = s.agent("agent-a").await;
        if turn == 2 {
            // One that was set aside before is never written over.
            fs::write(s.file("keys.json.set-aside"), "the first").unwrap();
        }
        fs::write(s.file("keys.json"), broken).unwrap();
        fs::write(s.file("owner.key"), "guess me").unwrap();
        fs::write(s.file("read.key"), "").unwrap();
        let s = s.again();
        let aside = match turn {
            1 => "keys.json.set-aside",
            _ => "keys.json.set-aside-2",
        };
        assert_eq!(s.read(aside), broken);
        assert_eq!(mode(&s.file(aside)), 0o600);
        if turn == 2 {
            assert_eq!(s.read("keys.json.set-aside"), "the first");
        }
        s.call(&a, json!("whoami")).await.refused(401);
        let new = Agent {
            key: s.key_of("agent-a"),
            ..a
        };
        s.call(&new, json!("whoami")).await.ok();
        // A key that Nonlinear didn't make is nobody's.
        for weak in ["guess me", ""] {
            s.post(weak, Vec::new()).await.refused(401);
        }
        assert_eq!(s.read("owner.key.set-aside"), "guess me");
        for whole in [s.owner(), s.reader()] {
            assert_eq!(whole.key.len(), "nlo_".len() + 43);
            s.call(&whole, json!("whoami")).await.ok();
        }
        assert!(s.lines.all()[0].contains("keys"), "{:?}", s.lines.all());
    }
}

#[tokio::test]
async fn a_link_in_the_place_of_a_key_file_is_not_followed() {
    let s = Server::new();
    s.agent("agent-a").await;
    let elsewhere = s.dir.path().join("elsewhere");
    let keys = s.read("keys.json");
    fs::write(&elsewhere, &keys).unwrap();
    fs::rename(s.file("keys.json"), s.file("moved away")).unwrap();
    symlink(&elsewhere, s.file("keys.json")).unwrap();
    let s = s.again();
    assert!(fs::symlink_metadata(s.file("keys.json")).unwrap().is_file());
    assert_ne!(s.read("keys.json"), keys);
    assert_eq!(fs::read_to_string(&elsewhere).unwrap(), keys);
}

// ---- Calls that make no sense ----

#[tokio::test]
async fn what_the_server_cannot_read_is_refused_in_plain_words() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    let whole = json!({ "request_id": Uuid::new_v4(), "place": a.place(), "op": "whoami" });
    let change = |change: fn(&mut Value)| {
        let mut call = whole.clone();
        change(&mut call);
        serde_json::to_vec(&call).unwrap()
    };
    for body in [
        Vec::new(),
        b"{".to_vec(),
        b"\xff\xfe".to_vec(),
        b"[]".to_vec(),
        "[".repeat(100_000).into_bytes(),
        change(|call| call["op"] = json!("launch")),
        change(|call| call["op"] = json!({ "claim": { "id": "TST-1", "force": true } })),
        change(|call| call["op"] = json!({ "claim": {} })),
        change(|call| call["request_id"] = json!("1")),
        change(|call| call["actor"] = json!("system")),
        change(|call| call["place"]["actor"] = json!("owner")),
    ] {
        let why = s.post(&a.key, body).await.refused(400);
        assert!(why.contains("may be older than the command"), "{why}");
        // It may be the app that runs, and then another server beside it helps nobody.
        assert!(
            why.contains(
                "Ask the owner to quit Nonlinear and open it again. Carry on with your work."
            ),
            "{why}"
        );
    }
    // Places that say nothing or too much.
    for body in [
        change(|call| call["place"]["session"] = json!("")),
        change(|call| call["place"]["session"] = json!("a\nb")),
        change(|call| call["place"]["session"] = json!("x".repeat(201))),
        change(|call| call["place"]["program"] = json!(" ")),
        change(|call| call["place"]["folder"] = json!("relative")),
    ] {
        s.post(&a.key, body).await.refused(400);
    }
    // The other addresses, and the other ways to ask for these.
    for (method, path, status) in [
        (Method::GET, "/v1/call", 405),
        (Method::DELETE, "/v1/blobs/00", 405),
        (Method::POST, "/v1/health", 405),
        (Method::GET, "/v1/call/", 404),
        (Method::GET, "/keys.json", 404),
        (Method::GET, "/v1/blobs/../../keys.json", 400),
        (Method::GET, "/v1/blobs/%2e%2e%2fkeys.json", 400),
    ] {
        let asked = request(method, path, Some(&a.key));
        s.send(asked.body(Body::empty()).unwrap())
            .await
            .refused(status);
    }
}

#[tokio::test]
async fn a_place_has_to_be_readable() {
    let s = Server::new();
    let (a, owner) = (s.agent("agent-a").await, s.owner());
    let ask = async |who: &Agent, field: &str, text: &str| {
        let mut place = a.place();
        place[field] = json!(text);
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": "whoami" });
        s.post(&who.key, serde_json::to_vec(&call).unwrap()).await
    };
    let here = a.folder.to_str().unwrap();
    for (field, limit) in [
        ("program", 200),
        ("session", 200),
        ("program_run", 200),
        ("folder", 1024),
        ("worktree", 1024),
    ] {
        for who in [&a, &owner] {
            for odd in [
                "\n",
                "\r",
                "\t",
                "\u{0}",
                "\u{85}",
                "\u{2028}",
                "\u{2029}",
                "\u{202e}",
                "\u{200b}",
                "\u{e0041}",
                "a\u{fe0f}",
            ] {
                let why = ask(who, field, &format!("{here}/x{odd}y"))
                    .await
                    .refused(400);
                assert!(why.contains(&format!("\"{field}\"")), "{odd:?}: {why}");
                assert!(!why.contains(here), "{why}");
            }
            for long in ["", " ", &"/a".repeat(limit / 2 + 1)] {
                let why = ask(who, field, long).await.refused(400);
                assert!(why.contains(&limit.to_string()), "{why}");
            }
        }
        // What only looks unusual is fine.
        let answer = ask(
            &a,
            field,
            &format!("{here}/\u{fc}ber \u{1f469}\u{200d}\u{1f4bb}"),
        )
        .await;
        assert_eq!(answer.status, 200, "{field}: {}", answer.body);
    }
}

#[tokio::test]
async fn a_call_that_is_too_long_is_refused() {
    let s = Server::with(|settings| settings.max_call = 2000);
    let a = s.agent("agent-a").await;
    let id = s.issue("one").await;
    let mut call = json!({
        "request_id": Uuid::new_v4(),
        "place": a.place(),
        "op": { "comment": { "id": id, "body": "" } },
    });
    let room = 2000 - serde_json::to_vec(&call).unwrap().len();
    for (more, fits) in [(0, true), (1, false)] {
        call["request_id"] = json!(Uuid::new_v4());
        call["op"]["comment"]["body"] = json!("x".repeat(room + more));
        let body = serde_json::to_vec(&call).unwrap();
        let said =
            request(Method::POST, "/v1/call", Some(&a.key)).header("content-length", body.len());
        for asked in [said, request(Method::POST, "/v1/call", Some(&a.key))] {
            let answer = s.send(asked.body(Body::from(body.clone())).unwrap()).await;
            if fits {
                answer.ok();
            } else {
                let why = answer.refused(413);
                assert!(why.contains("The request exceeds the 2 KB limit."), "{why}");
            }
        }
    }
}

// ---- Sessions ----

#[tokio::test]
async fn an_agent_on_shift_elsewhere_is_told_so() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    let there = a.at(&s.folder("there"));
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    let answer = s.call(&there, comment).await;
    assert_eq!(answer.stand_down(), Some("name_in_use"));
    // Looking works from anywhere, and is no sign from here.
    s.clock.advance(MINUTE);
    let heard = "SELECT last_heard FROM sessions";
    let before: Ms = s.one(heard);
    s.call(&there, json!({ "view": { "id": id } })).await.ok();
    assert_eq!(s.one::<Ms>(heard), before);
    assert_eq!(s.sessions(), 1);
}

#[tokio::test]
async fn a_worktree_is_one_place_whatever_folder_of_it_an_agent_is_in() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    let within = |worktree: &str, folder: &str| Agent {
        folder: s.folder(&format!("{worktree}/{folder}")),
        worktree: Some(s.folder(worktree)),
        ..a.clone()
    };
    let claim = json!({ "claim": { "id": id } });
    s.call(&within("tree-1", "src"), claim).await.ok();
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    let elsewhere_in_it = within("tree-1", "docs");
    let me = s.call(&elsewhere_in_it, json!("whoami")).await.ok();
    assert_ne!(me["session"], Value::Null);
    let heard = json!({ "heard": { "sign": "hook" } });
    s.call(&elsewhere_in_it, heard).await.ok();
    s.call(&elsewhere_in_it, comment.clone()).await.ok();
    assert_eq!(s.sessions(), 1);
    let answer = s.call(&within("tree-2", "src"), comment).await;
    assert_eq!(answer.stand_down(), Some("name_in_use"));
}

#[tokio::test]
async fn an_agent_that_changes_its_folder_is_not_refused_against_itself() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await.run("run-1");
    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    let there = Agent {
        folder: s.folder("tree/src"),
        worktree: Some(s.folder("tree")),
        ..a.clone()
    };
    let heard = "SELECT last_heard FROM claims";
    for op in [
        json!({ "view": { "id": id } }),
        json!({ "comment": { "id": id, "body": "From over there." } }),
        json!({ "heard": { "sign": "hook" } }),
    ] {
        s.clock.advance(MINUTE);
        let before: Ms = s.one(heard);
        s.call(&there, op).await.ok();
        assert_eq!(s.one::<Ms>(heard), before + MINUTE);
    }
    assert_eq!(s.one::<i64>("SELECT count(*) FROM sessions"), 1);
    // Without git and without a run, a folder in there is still the same place.
    let b = s.agent("agent-b").await;
    let other = s.issue("two").await;
    s.call(&b, json!({ "claim": { "id": other } })).await.ok();
    let inside = b.at(&b.folder.join("src"));
    let comment = json!({ "comment": { "id": other, "body": "From in there." } });
    s.call(&inside, comment).await.ok();
    assert_eq!(s.sessions(), 2);

    // It is where it signed on last.
    s.call(&there, json!({ "sign_on": {} })).await.ok();
    let me = s.call(&there, json!("whoami")).await.ok();
    assert_eq!(me["session"]["worktree"], json!(there.worktree));
    assert_eq!(s.sessions(), 2);
}

/// Whoever looks something up in another repository doesn't work there.
#[tokio::test]
async fn only_a_change_moves_a_shift_to_another_worktree() {
    let s = Server::new();
    let id = s.issue("one").await;
    let in_tree = |agent: &Agent, tree: &str| Agent {
        folder: s.folder(tree),
        worktree: Some(s.folder(tree)),
        ..agent.clone()
    };
    let a = s.agent("agent-a").await.run("run-1");
    let (here, there) = (in_tree(&a, "tree-1"), in_tree(&a, "tree-2"));
    s.call(&here, json!({ "claim": { "id": id } })).await.ok();
    let works_in = "SELECT worktree FROM sessions";
    let heard = "SELECT last_heard FROM claims";
    let text = |agent: &Agent| {
        agent
            .worktree
            .as_ref()
            .unwrap()
            .to_str()
            .unwrap()
            .to_owned()
    };
    for look in [json!("whoami"), json!({ "view": { "id": id } })] {
        s.clock.advance(MINUTE);
        let before: Ms = s.one(heard);
        s.call(&there, look).await.ok();
        // It is a sign of life all the same.
        assert_eq!(s.one::<Ms>(heard), before + MINUTE);
        assert_eq!(s.one::<String>(works_in), text(&here));
    }
    let comment = json!({ "comment": { "id": id, "body": "From over there." } });
    s.call(&there, comment).await.ok();
    assert_eq!(s.one::<String>(works_in), text(&there));
}

#[tokio::test]
async fn another_run_never_counts_as_the_first() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    // The session didn't know its run yet, and takes the first that says so.
    let first = a.run("run-1");
    s.call(&first, json!("whoami")).await.ok();
    s.clock.advance(MINUTE);
    let before: Ms = s.one("SELECT last_heard FROM sessions");
    let second = a.run("run-2");
    for op in [
        json!("whoami"),
        json!({ "done": { "id": id, "text": "Not mine to say." } }),
        json!("sign_off"),
        json!({ "heard": { "sign": "hook" } }),
    ] {
        let answer = s.call(&second, op).await;
        assert_eq!(answer.stand_down(), Some("name_in_use"));
    }
    assert_eq!(s.one::<Ms>("SELECT last_heard FROM sessions"), before);
    // It can take over, and then the first is the other one.
    let take = json!({ "sign_on": { "take_over": true } });
    s.call(&second, take).await.ok();
    let answer = s.call(&first, json!("whoami")).await;
    assert_eq!(answer.stand_down(), Some("name_in_use"));
}

/// The place is the same, and so is the name that `non run` gave the run. Only the
/// program's own name tells one that was started inside from the one around it.
#[tokio::test]
async fn what_is_said_about_a_run_is_for_that_run_alone() {
    let (s, a) = answered().await;
    let around = a.run("wrapper-1");
    s.call(&a, json!("sign_off")).await.ok();
    let on = json!({ "sign_on": { "wrapped": true } });
    let session = s.call(&around, on).await.ok();
    let says = async |program: &str, op: Value| {
        let mut place = around.place();
        place["program"] = json!("claude");
        place["program_run"] = json!(program);
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
        s.post(&a.key, serde_json::to_vec(&call).unwrap()).await
    };
    let start = || json!({ "run": { "started": "new" } });
    let started = says("run-1", start()).await;
    let helper = json!({"runs": {"began": {"id": "one", "what": "Read"}}});
    assert_eq!(says("run-1", helper.clone()).await.ok(), true);
    assert_eq!(says("run-2", helper).await.ok(), false);
    assert_eq!(started.body["ok"], json!({ "known": true, "issues": [] }));
    s.clock.advance(MINUTE);
    let heard = "SELECT last_heard FROM sessions WHERE ended_at IS NULL";
    let before: Ms = s.one(heard);
    for op in [
        start(),
        json!({ "run": "working" }),
        json!({ "run": "ended" }),
    ] {
        let answer = says("run-2", op).await;
        // The question came from a different shift.
        assert_eq!(answer.body["notice"], Value::Null);
        assert_eq!(answer.body["ok"], json!({ "known": false, "issues": [] }));
    }
    for op in [
        json!("whoami"),
        json!("sign_off"),
        json!({ "heard": { "sign": "hook" } }),
    ] {
        let answer = says("run-2", op).await;
        assert_eq!(answer.stand_down(), Some("name_in_use"));
    }
    assert_eq!(s.one::<Ms>(heard), before);
    assert_eq!(
        says("run-1", json!("whoami")).await.ok()["session"]["id"],
        session
    );
    says("run-1", json!({ "run": "working" })).await.ok();
    assert_eq!(s.one::<Ms>(heard), before + MINUTE);
}

#[tokio::test]
async fn every_call_is_a_sign_of_life_whatever_comes_of_it() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    let b = s.agent("agent-b").await;
    s.call(&b, json!({ "claim": { "id": id } })).await.ok();
    s.call(&a, json!("sign_on")).await.refused(400);
    s.call(&a, json!({ "sign_on": {} })).await.ok();
    let heard = "SELECT last_heard FROM sessions WHERE crew_id = 1";
    for op in [
        json!({ "view": { "id": id } }),
        json!({ "view": { "id": "TST-99" } }),
        json!({ "claim": { "id": id } }),
        json!({ "owner": "back_up_now" }),
        // One that a newer command might send.
        json!({ "launch": { "at": "once" } }),
    ] {
        s.clock.advance(MINUTE);
        let now = s.store.now();
        s.call(&a, op.clone()).await;
        assert_eq!(s.one::<Ms>(heard), now, "{op}");
    }
    // A repeated request changes nothing, but somebody sent it.
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    let request = Uuid::new_v4();
    let first = s.repeat(&a, request, comment.clone()).await.ok();
    s.clock.advance(MINUTE);
    let now = s.store.now();
    assert_eq!(s.repeat(&a, request, comment).await.ok(), first);
    assert_eq!(s.one::<Ms>(heard), now);
}

#[tokio::test]
async fn a_program_that_only_runs_does_not_look_busy() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    let wrapped = json!({ "sign_on": { "wrapped": true } });
    s.call(&a, wrapped).await.ok();
    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    let moved: Ms = s.one("SELECT last_moved FROM claims");
    s.clock.advance(MINUTE);
    let now = s.store.now();
    let running = json!({ "heard": { "sign": "running" } });
    s.call(&a, running).await.ok();
    assert_eq!(s.one::<Ms>("SELECT last_heard FROM claims"), now);
    assert_eq!(s.one::<Ms>("SELECT last_moved FROM claims"), moved);
    let hook = json!({ "heard": { "sign": "hook" } });
    s.call(&a, hook.clone()).await.ok();
    assert_eq!(s.one::<Ms>("SELECT last_moved FROM claims"), now);
    // With no session there is nothing to keep going, and none starts.
    s.call(&a, json!("sign_off")).await.ok();
    s.call(&a, hook).await.refused(400);
    assert_eq!(s.sessions(), 0);

    // Noting which run it is counts as no more than the sign it came with.
    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    let moved: Ms = s.one("SELECT last_moved FROM sessions WHERE ended_at IS NULL");
    s.clock.advance(MINUTE);
    let running = json!({ "heard": { "sign": "running" } });
    s.call(&a.run("run-1"), running).await.ok();
    let run: String = s.one("SELECT external_id FROM sessions WHERE ended_at IS NULL");
    assert_eq!(run, "run-1");
    let now_moved: Ms = s.one("SELECT last_moved FROM sessions WHERE ended_at IS NULL");
    assert_eq!(now_moved, moved);
}

#[tokio::test]
async fn a_sign_of_life_that_was_not_noted_is_not_a_yes() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    let hook = json!({ "heard": { "sign": "hook" } });
    // Its claim runs out in this very call, and the session goes with it.
    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    s.pass(119 * MINUTE);
    s.clock.advance(2 * MINUTE - 1);
    let why = s.call(&a, hook.clone()).await.refused(400);
    assert!(why.contains("Sign on first"), "{why}");
    assert_eq!(s.sessions(), 0);

    s.call(&a, json!({ "sign_on": {} })).await.ok();
    s.call(&a, hook.clone()).await.ok();
    s.store
        .with_writer(|conn| Ok(conn.pragma_update(None, "query_only", true)?))
        .unwrap();
    s.call(&a, hook).await.refused(500);
}

#[tokio::test]
async fn signing_off_is_fine_however_often() {
    let s = Server::new();
    let (one, two) = (s.issue("one").await, s.issue("two").await);
    let a = s.agent("agent-a").await;
    let claim = |id: &str| json!({ "claim": { "id": id } });
    // One that never signed on, whose last issue ended its session.
    s.call(&a, claim(&one)).await.ok();
    let done = json!({ "done": { "id": one, "text": "It works." } });
    s.call(&a, done).await.ok();
    s.call(&a, json!("sign_off")).await.ok();

    s.call(&a, json!({ "sign_on": {} })).await.ok();
    let request = Uuid::new_v4();
    let first = s.repeat(&a, request, json!("sign_off")).await.ok();
    assert_eq!(s.repeat(&a, request, json!("sign_off")).await.ok(), first);
    // By then it may have started again, here or as another run. That one stays.
    for next in [a.clone(), a.run("run-2")] {
        let take = json!({ "sign_on": { "take_over": true } });
        s.call(&next, take).await.ok();
        s.call(&next, claim(&two)).await.ok();
        let again = s.repeat(&a.run("run-1"), request, json!("sign_off")).await;
        assert_eq!(again.ok(), first);
        assert_eq!(s.sessions(), 1);
    }
}

#[tokio::test]
async fn signing_off_from_elsewhere_is_no_yes_while_the_agent_is_on_shift() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await.run("run-1");
    let nameless = Agent {
        run: None,
        ..a.clone()
    };
    let elsewhere = s.folder("elsewhere");
    let live = "SELECT count(*) FROM claims WHERE ended_at IS NULL";
    let request = Uuid::new_v4();
    // Whether it signed on, or only holds something.
    for signs_on in [true, false] {
        if signs_on {
            s.call(&a, json!({ "sign_on": {} })).await.ok();
        }
        s.call(&a, json!({ "claim": { "id": id } })).await.ok();
        for from in [
            nameless.at(&elsewhere),
            a.run("run-2").at(&elsewhere),
            nameless.at(&a.folder.join("inside")),
            a.run("run-2"),
        ] {
            // The same request each time: one that was refused isn't answered.
            let answer = s.repeat(&from, request, json!("sign_off")).await;
            assert_eq!(answer.stand_down(), Some("name_in_use"));
            let why = answer.refused(409);
            assert!(why.contains(a.folder.to_str().unwrap()), "{why}");
            assert_eq!((s.sessions(), s.one::<i64>(live)), (1, 1));
        }
        // The same run is the same session from anywhere.
        s.call(&a.at(&elsewhere), json!("sign_off")).await.ok();
        assert_eq!((s.sessions(), s.one::<i64>(live)), (0, 0));
    }
    // One that only said something is ended, and then it is a yes for good.
    for from in [nameless.at(&elsewhere), a.run("run-2")] {
        let comment = json!({ "comment": { "id": id, "body": "Hello." } });
        s.call(&a, comment).await.ok();
        assert_eq!(s.sessions(), 1);
        let request = Uuid::new_v4();
        let first = s.repeat(&from, request, json!("sign_off")).await.ok();
        assert_eq!(s.sessions(), 0);
        s.call(&a, json!({ "claim": { "id": id } })).await.ok();
        let again = s.repeat(&from, request, json!("sign_off")).await.ok();
        assert_eq!((again, s.sessions()), (first, 1));
        s.call(&a, json!("sign_off")).await.ok();
    }
}

#[tokio::test]
async fn a_repeated_call_gets_its_first_answer_whoever_is_on_shift_by_then() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    let request = Uuid::new_v4();
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    let first = a.run("run-1");
    let number = s.repeat(&first, request, comment.clone()).await.ok();
    let take = json!({ "sign_on": { "take_over": true } });
    s.call(&a.run("run-2"), take).await.ok();
    let again = s.repeat(&first, request, comment.clone()).await.ok();
    assert_eq!(again, number);
    assert_eq!(s.one::<i64>("SELECT count(*) FROM comments"), 1);
    // A new one is still refused.
    let answer = s.call(&first, comment).await;
    assert_eq!(answer.stand_down(), Some("name_in_use"));
}

#[tokio::test]
async fn only_signing_on_again_needs_a_folder_that_can_be_looked_at() {
    let s = Server::new();
    let id = s.issue("one").await;
    let above = s.folder("above");
    let a = s.agent("agent-a").await.at(&above.join("inside"));
    let (one, two) = (Uuid::new_v4(), Uuid::new_v4());
    let sign_on = json!({ "sign_on": {} });
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    s.repeat(&a, one, sign_on.clone()).await.ok();
    let number = s.repeat(&a, two, comment.clone()).await.ok();
    fs::set_permissions(&above, Permissions::from_mode(0o000)).unwrap();
    let on = s.repeat(&a, one, sign_on).await;
    let said = s.repeat(&a, two, comment).await;
    fs::set_permissions(&above, Permissions::from_mode(0o700)).unwrap();
    let why = on.refused(400);
    assert!(why.contains("can't look at the folder"), "{why}");
    assert_eq!(said.ok(), number);
}

#[tokio::test]
async fn a_session_that_nobody_signed_on_to_ends_with_its_last_claim() {
    let s = Server::new();
    let (one, two) = (s.issue("one").await, s.issue("two").await);
    let a = s.agent("agent-a").await;
    let claim = |id: &str| json!({ "claim": { "id": id } });
    let done = |id: &str| json!({ "done": { "id": id, "text": "It works." } });
    s.call(&a, claim(&one)).await.ok();
    s.call(&a, claim(&two)).await.ok();
    s.call(&a, done(&one)).await.ok();
    assert_eq!(s.sessions(), 1);
    // The answer gets lost, so the command sends it again.
    let request = Uuid::new_v4();
    let first = s.repeat(&a, request, done(&two)).await.ok();
    assert_eq!(first, json!({ "needs_check": { "level": "agent" } }));
    assert_eq!(s.sessions(), 0);
    assert_eq!(s.repeat(&a, request, done(&two)).await.ok(), first);
    // Which is no reason to start another one, and hearing a notice isn't either.
    let notice = json!({ "line": "", "asks": [] });
    s.call(&a, json!({ "told": { "notice": notice } }))
        .await
        .ok();
    assert_eq!(s.sessions(), 0);

    // So it can go on somewhere else at once.
    let there = a.at(&s.folder("there"));
    let three = s.issue("three").await;
    s.call(&there, json!({ "sign_on": {} })).await.ok();
    s.call(&there, claim(&three)).await.ok();
    s.call(&there, done(&three)).await.ok();
    assert_eq!(s.sessions(), 1);
}

#[tokio::test]
async fn an_agent_that_was_quiet_for_too_long_can_go_on() {
    let s = Server::new();
    let (one, two) = (s.issue("one").await, s.issue("two").await);
    let a = s.agent("agent-a").await;
    s.call(&a, json!({ "claim": { "id": one } })).await.ok();
    // Time runs out, and nothing has noticed yet when it comes back.
    s.pass(119 * MINUTE);
    s.clock.advance(2 * MINUTE - 1);
    let reply = s.call(&a, json!({ "claim": { "id": two } })).await.ok();
    assert_eq!(reply["already_yours"], false);
    let late = json!({ "done": { "id": one, "text": "Late." } });
    let answer = s.call(&a, late).await;
    assert_eq!(answer.stand_down(), Some("claim_ended"));
}

#[tokio::test]
async fn signing_on_again_starts_again_if_that_session_has_ended() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("run-1");
    let on = json!({ "sign_on": { "take_over": true } });
    let request = Uuid::new_v4();
    let first = s.repeat(&a, request, on.clone()).await.ok();
    // While it is open, the same request gives back the same one.
    assert_eq!(s.repeat(&a, request, on.clone()).await.ok(), first);
    s.call(&a, json!("sign_off")).await.ok();
    let second = s.repeat(&a, request, on.clone()).await.ok();
    assert_ne!(second, first);
    let open: String = s.one("SELECT id FROM sessions WHERE ended_at IS NULL");
    assert_eq!(second, open);

    // It never takes over from whoever came after the first answer.
    let other = a.run("run-2").at(&s.folder("there"));
    let theirs = s.call(&other, on.clone()).await.ok();
    let answer = s.repeat(&a, request, on).await;
    assert_eq!(answer.stand_down(), Some("name_in_use"));
    let open: String = s.one("SELECT id FROM sessions WHERE ended_at IS NULL");
    assert_eq!(theirs, open);
}

#[tokio::test]
async fn first_calls_at_once_start_one_session() {
    let s = Arc::new(Server::new());
    let a = s.agent("agent-a").await;
    let mut ids = Vec::new();
    for turn in 0..8 {
        ids.push(s.issue(&format!("issue {turn}")).await);
    }
    let calls = ids.into_iter().map(|id| {
        let (s, a) = (Arc::clone(&s), a.clone());
        tokio::spawn(async move { s.call(&a, json!({ "claim": { "id": id } })).await.ok() })
    });
    for call in calls.collect::<Vec<_>>() {
        call.await.unwrap();
    }
    assert_eq!(s.one::<i64>("SELECT count(*) FROM sessions"), 1);
    let held = s.call(&a, json!("mine")).await.ok();
    assert_eq!(held.as_array().unwrap().len(), 8);
}

/// Two calls at the same moment, from threads of their own.
async fn at_once(s: &Arc<Server>, calls: [(Agent, Value); 2]) -> [Answer; 2] {
    let start = Arc::new(Barrier::new(2));
    let [one, two] = calls.map(|(who, op)| {
        let (s, start) = (Arc::clone(s), Arc::clone(&start));
        tokio::spawn(async move {
            start.wait().await;
            s.call(&who, op).await
        })
    });
    [one.await.unwrap(), two.await.unwrap()]
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn an_agent_lets_go_of_one_thing_and_takes_another_at_once() {
    let s = Arc::new(Server::new());
    let a = s.agent("agent-a").await;
    let claim = |id: &str| json!({ "claim": { "id": id } });
    let mut mine = s.issue("issue 0").await;
    s.call(&a, claim(&mine)).await.ok();
    for turn in 1..=100 {
        // It never signed on, so its session ends with the last claim.
        let next = s.issue(&format!("issue {turn}")).await;
        let over = match turn % 2 {
            0 => json!({ "unclaim": { "id": mine } }),
            _ => json!({ "done": { "id": mine, "text": "It works." } }),
        };
        let calls = [(a.clone(), over), (a.clone(), claim(&next))];
        for answer in at_once(&s, calls).await {
            answer.ok();
        }
        let held = s.call(&a, json!("mine")).await.ok();
        let held: Vec<_> = held.as_array().unwrap().iter().map(|i| &i["id"]).collect();
        assert_eq!(held, [&json!(next)], "turn {turn}");
        mine = next;
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn of_two_runs_that_claim_at_once_one_stands_down() {
    let s = Arc::new(Server::new());
    let (one, two) = (s.issue("one").await, s.issue("two").await);
    let a = s.agent("agent-a").await;
    let runs = [("run-1", &one), ("run-2", &two)];
    let calls = runs.map(|(run, id)| (a.run(run), json!({ "claim": { "id": id } })));
    for turn in 1..=150 {
        let answers = at_once(&s, calls.clone()).await;
        let mut got: Vec<_> = answers.iter().map(|a| (a.status, a.stand_down())).collect();
        got.sort();
        let want = [(200, None), (409, Some("name_in_use"))];
        assert_eq!(got, want, "turn {turn}: {answers:?}");
        let first = answers.iter().position(|a| a.status == 200).unwrap();
        let (who, op) = &calls[first];
        let id = &op["claim"]["id"];
        s.call(who, json!({ "unclaim": { "id": id } })).await.ok();
        assert_eq!(s.sessions(), 0, "turn {turn}");
    }
}

/// The content of a file that no backup needs any more is set aside, and goes a day later.
/// The log says how many, and nothing about which.
#[tokio::test]
async fn the_log_says_how_many_files_a_backup_let_go_and_names_none() {
    let s = Server::new();
    let (owner, now) = (s.owner(), json!({ "owner": "back_up_now" }));
    let content = b"madeupcontent of a file that goes";
    let (sha, _) = s.store.save_blob(&owner_ctx(), &content[..]).unwrap();
    let new = NewIssue {
        fields: Vec::new(),
        team: Some("TST".into()),
        title: "With a file".into(),
        description: String::new(),
        kind: Some("feature".into()),
        area: None,
        priority: 0,
        project: None,
        milestone: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: Vec::new(),
        outside: false,
        status: None,
        owners: Vec::new(),
        cycle: None,
        estimate: None,
        starts_on: None,
        due_on: None,
        files: vec![nonlinear_core::NewFile {
            name: "madeupname.txt".into(),
            sha: sha.clone(),
        }],
    };
    let issue = s.store.create_issue(&owner_ctx(), new, true).unwrap();
    let file = s.store.view_issue(&issue).unwrap().attachments[0]
        .id
        .to_string();
    s.call(&owner, now.clone()).await.ok();
    // Only that first backup has it.
    s.clock.advance(MINUTE);
    s.store.trash(&owner_ctx(), TrashKind::File, &file).unwrap();
    let gone = [TrashId {
        kind: TrashKind::File,
        id: file,
    }];
    let shown = nonlinear_core::testing::shown(&s.store, &gone);
    s.store.empty_trash(&owner_ctx(), &shown).unwrap();
    s.call(&owner, now.clone()).await.ok();
    let said = |s: &Server| -> Vec<String> {
        let lines = s.lines.all();
        let about = lines
            .iter()
            .filter(|line| line.contains("files of the backups"));
        // Without the time that each line begins with.
        about
            .map(|line| line.split_once(' ').unwrap().1.to_owned())
            .collect()
    };
    assert_eq!(said(&s), Vec::<String>::new());

    // Each day has one. If there were none for longer than a day, the first ones would stay.
    for _ in 0..3 {
        s.clock.advance(24 * 60 * MINUTE);
        s.call(&owner, now.clone()).await.ok();
    }
    assert_eq!(
        said(&s),
        [
            "files of the backups on this Mac: 1 set aside, 0 back in their place, 0 gone for \
             good, 0 waiting for their day, 0 left alone",
            "files of the backups on this Mac: 0 set aside, 0 back in their place, 1 gone for \
             good, 0 waiting for their day, 0 left alone",
        ]
    );
    let folder = s.store.dir().to_string_lossy().into_owned();
    for line in s.lines.all() {
        for word in [&sha[..], "madeup", &folder[..]] {
            assert!(!line.contains(word), "{word} in {line}");
        }
    }
    // A round that has nothing to say is no line.
    s.clock.advance(60 * MINUTE);
    s.call(&owner, now).await.ok();
    assert_eq!(said(&s).len(), 2);
}

// ---- What the calls carry ----

#[tokio::test]
async fn a_backup_can_be_asked_for_once_a_minute() {
    let s = Server::new();
    let (owner, now) = (s.owner(), json!({ "owner": "back_up_now" }));
    // One from a clock that once ran ahead says nothing about now.
    s.clock.advance(60_000 * MINUTE);
    s.store.back_up().unwrap();
    s.clock.advance(-60_000 * MINUTE);
    let first = s.call(&owner, now.clone()).await.ok();
    assert!(first["made"]["bytes"].is_u64(), "{first}");
    let before = s.store.snapshots().unwrap();
    for wait in [0, 30_000, 29_000] {
        s.clock.advance(wait);
        assert_eq!(
            s.call(&owner, now.clone()).await.refused(400),
            "A backup was made less than a minute ago. Wait a moment, then try again."
        );
    }
    assert_eq!(s.store.snapshots().unwrap(), before);
    s.clock.advance(1000);
    let second = s.call(&owner, now).await.ok();
    assert_ne!(second["made"]["dir"], first["made"]["dir"]);
}

#[tokio::test]
async fn mine_is_whatever_team_it_is_in() {
    let s = Server::new();
    let team = json!({ "owner": { "add_team": { "prefix": "TSU", "name": "Another" } } });
    s.call(&s.owner(), team).await.ok();
    let a = s.agent("agent-a").await;
    let mut expected = BTreeSet::new();
    for team in ["TST", "TSU"] {
        let issue = json!({ "team": team, "title": format!("In {team}") });
        let new = json!({ "create": { "issue": issue } });
        let id = s.call(&a, new).await.ok();
        s.call(&a, json!({ "claim": { "id": id } })).await.ok();
        expected.insert(id.as_str().unwrap().to_owned());
    }
    let mine = s.call(&a, json!("mine")).await.ok();
    let ids = mine.as_array().unwrap().iter().map(|issue| &issue["id"]);
    let ids: BTreeSet<String> = ids.map(|id| id.as_str().unwrap().into()).collect();
    assert_eq!(ids, expected);
    // Without a team it would be a guess here.
    let new = json!({ "create": { "issue": { "title": "Where?" } } });
    let why = s.call(&a, new).await.refused(400);
    assert!(why.contains("TST, TSU"), "{why}");
}

#[tokio::test]
async fn issues_of_one_command_are_claimed_together() {
    let s = Server::new();
    let (one, two) = (s.issue("one").await, s.issue("two").await);
    let a = s.agent("agent-a").await;
    s.call(&a, json!({ "claim": { "id": one } })).await.ok();
    let ask = json!({ "ask": { "issue": one, "question": "Which one?" } });
    s.call(&a, ask).await.ok();
    let claim = |with: &[&String]| json!({ "claim": { "id": two, "with": with } });
    let reply = s.call(&a, claim(&[&one])).await.ok();
    assert_eq!(reply["let_go"], json!([]));
    s.call(&a, json!({ "unclaim": { "id": two } })).await.ok();
    let reply = s.call(&a, claim(&[])).await.ok();
    assert_eq!(reply["let_go"], json!([one]));
}

#[tokio::test]
async fn a_check_says_what_came_of_it() {
    let s = Server::new();
    let id = s.issue("one").await;
    let (a, b) = (s.agent("agent-a").await, s.agent("agent-b").await);
    let done = json!({ "done": { "id": id, "text": "It works." } });
    let check = |pass: bool| json!({ "check": { "id": id, "pass": pass, "text": "I looked." } });
    for (pass, outcome) in [(false, "sent_back"), (true, "done")] {
        s.call(&a, json!({ "claim": { "id": id } })).await.ok();
        let waits = s.call(&a, done.clone()).await.ok();
        assert_eq!(waits, json!({ "needs_check": { "level": "agent" } }));
        let claimed = s.call(&b, json!({ "claim": { "id": id } })).await.ok();
        assert_eq!(claimed["kind"], "check");
        assert_eq!(s.call(&b, check(pass)).await.ok(), outcome);
    }
}

// ---- Trouble inside ----

/// A clock that can be told to crash whoever looks at it.
struct Trap {
    clock: Arc<TestClock>,
    set: AtomicBool,
}

impl Clock for Trap {
    fn now(&self) -> Ms {
        assert!(!self.set.load(Ordering::SeqCst), "a secret in a crash");
        self.clock.now()
    }
}

#[tokio::test]
async fn a_call_that_crashes_is_a_500_and_the_server_carries_on() {
    let clock = Arc::new(TestClock::new());
    let trap = Arc::new(Trap {
        clock: Arc::clone(&clock),
        set: AtomicBool::new(false),
    });
    let s = Server::on(TempDir::new().unwrap(), clock, trap.clone(), |_| ());
    let id = s.issue("one").await;
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    for _ in 0..3 {
        trap.set.store(true, Ordering::SeqCst);
        let why = s.call(&s.owner(), comment.clone()).await.refused(500);
        assert!(why.contains("Nonlinear encountered an error"), "{why}");
        assert!(!why.contains("secret"), "{why}");
        // It says which call that was.
        let line = s.lines.last();
        assert!(line.contains(" owner comment 500 "), "{line}");
        assert!(!s.lines.last().contains("secret"));
        trap.set.store(false, Ordering::SeqCst);
        s.call(&s.owner(), comment.clone()).await.ok();
    }
}

/// A clock that does something the next time somebody looks at it.
#[derive(Default)]
struct Meanwhile {
    clock: TestClock,
    then: Mutex<Option<Box<dyn FnOnce() + Send>>>,
}

impl Clock for Meanwhile {
    fn now(&self) -> Ms {
        let then = self.then.lock().unwrap().take();
        if let Some(then) = then {
            then();
        }
        self.clock.now()
    }
}

/// Moves this data folder away, and puts another one in its place, which has
/// keys too.
fn replace(data: &Path, moved: &Path) {
    fs::rename(data, moved).unwrap();
    fs::create_dir(data).unwrap();
    fs::copy(moved.join("nonlinear.lock"), data.join("nonlinear.lock")).unwrap();
    fs::write(data.join("keys.json"), "{\"OTHER\": \"theirs\"}").unwrap();
}

/// What is in a folder, with the text of each file.
fn all_in(folder: &Path) -> BTreeMap<PathBuf, String> {
    let entries = fs::read_dir(folder)
        .unwrap()
        .map(|entry| entry.unwrap().path());
    entries
        .map(|path| (path.clone(), fs::read_to_string(path).unwrap_or_default()))
        .collect()
}

#[tokio::test]
async fn nothing_is_done_once_another_folder_is_in_its_place() {
    let s = Server::new();
    let (a, owner) = (s.agent("agent-a").await, s.owner());
    let data = s.store.dir().to_owned();
    let changes = "SELECT count(*) FROM events";
    let before: i64 = s.one(changes);
    let elsewhere = TempDir::new().unwrap();
    replace(&data, &elsewhere.path().join("moved"));
    let theirs = all_in(&data);
    let new = json!({ "owner": { "add_crew": { "name": "agent-b", "family": "b" } } });
    for (who, op) in [
        (&owner, new),
        (&a, json!({ "sign_on": {} })),
        (&a, json!("whoami")),
    ] {
        let why = s.call(who, op).await.refused(503);
        assert!(why.contains("was moved or replaced"), "{why}");
        assert!(why.contains("nothing was done"), "{why}");
    }
    let one = format!("/v1/blobs/{}", "0".repeat(64));
    for (method, path) in [(Method::PUT, "/v1/blobs"), (Method::GET, &one)] {
        let place = a.place().to_string();
        let asked = request(method, path, Some(&a.key)).header("nonlinear-place", place);
        let asked = asked.body(Body::from("a file")).unwrap();
        s.send(asked).await.refused(503);
    }
    assert_eq!(all_in(&data), theirs);
    assert_eq!(s.one::<i64>(changes), before);
}

#[tokio::test]
async fn a_key_never_goes_into_a_folder_that_was_put_there_meanwhile() {
    for op in [
        json!({ "add_crew": { "name": "agent-b", "family": "b" } }),
        json!({ "rename_crew": { "id": 1, "name": "agent-c" } }),
        json!({ "edit": [{
            "what": { "crew": 1 },
            "changes": [{ "field": "name", "from": "agent-a", "to": "agent-c" }],
        }] }),
    ] {
        let clock = Arc::new(Meanwhile::default());
        let dir = TempDir::new().unwrap();
        let s = Server::on(dir, Arc::default(), clock.clone(), |_| ());
        s.agent("agent-a").await;
        let owner = s.owner();
        // It is there when the call begins, and another one before it ends.
        let elsewhere = TempDir::new().unwrap();
        let (data, moved) = (s.store.dir().to_owned(), elsewhere.path().join("moved"));
        *clock.then.lock().unwrap() = Some(Box::new(move || replace(&data, &moved)));
        let op = if op.get("edit").is_some() {
            op
        } else {
            json!({ "owner": op })
        };
        let why = s.call(&owner, op).await.refused(503);
        assert!(why.contains("was moved or replaced"), "{why}");
        assert!(why.contains("Put back what was there"), "{why}");
        assert!(!why.contains("nothing was done"), "{why}");
        assert_eq!(s.read("keys.json"), "{\"OTHER\": \"theirs\"}");
    }
}

/// A server that can't start saves nothing itself, so a log that went away between
/// opening and starting has to come back.
#[test]
fn a_start_whose_files_go_away_says_which_and_what_to_do() {
    for (file, words) in [
        ("nonlinear.db", "Set NONLINEAR_HOME to where it is now"),
        (
            "nonlinear.db-wal",
            "nonlinear.db-wal in it was moved. Put it back",
        ),
    ] {
        let dir = TempDir::new().unwrap();
        let data = dir.path().join("data");
        let home = Home::open(&data).unwrap();
        let store = Arc::new(Store::open(home, Arc::new(TestClock::new())).unwrap());
        fs::rename(data.join(file), dir.path().join("aside")).unwrap();
        let Err(e) = nonlinear_server::App::new(store, PORT, Default::default()) else {
            panic!("it starts without {file}")
        };
        let said = e.to_string();
        assert!(said.contains(words), "{file}: {said}");
        assert!(said.contains("then start Nonlinear again"), "{said}");
        assert!(!said.contains(dir.path().to_str().unwrap()), "{said}");
    }
}

/// The key is kept in the crew, so none is lost, and the words are those for the
/// log alone.
#[tokio::test]
async fn a_key_that_cant_be_saved_without_the_log_is_told_as_that() {
    let clock = Arc::new(Meanwhile::default());
    let dir = TempDir::new().unwrap();
    let s = Server::on(dir, Arc::default(), clock.clone(), |_| ());
    let elsewhere = TempDir::new().unwrap();
    let (log, gone) = (
        s.store.dir().join("nonlinear.db-wal"),
        elsewhere.path().join("log"),
    );
    *clock.then.lock().unwrap() = Some(Box::new(move || fs::rename(log, gone).unwrap()));
    let op = json!({ "add_crew": { "name": "agent-b", "family": "b" } });
    let why = s
        .call(&s.owner(), json!({ "owner": op }))
        .await
        .refused(503);
    assert!(why.contains("The file nonlinear.db-wal"), "{why}");
    assert!(why.contains("put the old file back first"), "{why}");
    assert!(!why.contains("Put back what was there"), "{why}");
    assert!(!why.contains("nothing was done"), "{why}");
    assert!(
        why.contains("every key that is missing when it starts"),
        "{why}"
    );
}

#[tokio::test]
async fn an_agent_can_look_when_nothing_can_be_saved() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    s.call(&a, json!({ "sign_on": {} })).await.ok();
    s.store
        .with_writer(|conn| Ok(conn.pragma_update(None, "query_only", true)?))
        .unwrap();
    // Neither the sign of life nor which run it is can be noted.
    for op in [
        json!({ "view": { "id": id } }),
        json!({ "next": { "limit": 0 } }),
    ] {
        s.call(&a.run("run-1"), op).await.ok();
    }
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    for who in [&a, &a.run("run-1")] {
        s.call(who, comment.clone()).await.refused(500);
    }
}

/// Calls that run on past the time that a stop waits for them.
#[tokio::test]
async fn a_call_that_comes_after_the_last_step_hears_that_it_stops() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    s.call(&a, json!({ "sign_on": {} })).await.ok();
    s.store.stop_saving().unwrap();
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    let team = json!({ "owner": { "add_team": { "prefix": "NEW", "name": "New" } } });
    for (who, op) in [
        (&a, &comment),
        (&a.run("run-1"), &comment),
        (&s.owner(), &team),
    ] {
        let why = s.call(who, op.clone()).await.refused(503);
        assert!(why.contains("Nonlinear is shutting down"), "{why}");
    }
    for who in [&a, &a.run("run-1")] {
        let view = s.call(who, json!({ "view": { "id": id } })).await.ok();
        assert_eq!(view["comments"], json!([]));
    }
}

#[tokio::test]
async fn a_change_waits_until_its_run_can_be_noted() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    let sent = |method: Method, path: String, key: &str, place: &Value| {
        request(method, &path, Some(key))
            .header("nonlinear-place", place.to_string())
            .body(Body::from("hello"))
            .unwrap()
    };
    let saved = s
        .send(sent(Method::PUT, "/v1/blobs".into(), &a.key, &a.place()))
        .await;
    let sha = saved.ok()["sha"].as_str().unwrap().to_owned();

    // Everything else can be saved, so nothing but this check stops a change.
    let change = |sql: &'static str| {
        s.store
            .write(&nonlinear_core::testing::owner_ctx(), "break", &(), |tx| {
                tx.conn.execute_batch(sql)?;
                tx.event("break", None, Value::Null, Value::Null)
            })
            .unwrap();
    };
    change(
        "CREATE TRIGGER no_run BEFORE UPDATE OF external_id ON sessions
         BEGIN SELECT RAISE(FAIL, 'broken'); END",
    );
    s.clock.advance(MINUTE);
    let run = a.run("run-1");
    let heard = "SELECT last_heard FROM sessions";
    let before: Ms = s.one(heard);
    for op in [
        json!({ "comment": { "id": id, "body": "Whose is this?" } }),
        json!({ "unclaim": { "id": id } }),
        json!({ "heard": { "sign": "hook" } }),
        json!("sign_off"),
    ] {
        s.call(&run, op).await.refused(500);
    }
    let put = sent(Method::PUT, "/v1/blobs".into(), &run.key, &run.place());
    s.send(put).await.refused(500);
    assert_eq!(s.one::<i64>("SELECT count(*) FROM comments"), 0);

    // Looking goes on in the session, and is no sign of life for it.
    let me = s.call(&run, json!("whoami")).await.ok();
    assert_ne!(me["session"], Value::Null);
    let get = sent(
        Method::GET,
        format!("/v1/blobs/{sha}"),
        &run.key,
        &run.place(),
    );
    assert_eq!(s.raw(get).await.status(), 200);
    assert_eq!(s.one::<Ms>(heard), before);
    assert_eq!(s.sessions(), 1);

    change("DROP TRIGGER no_run");
    let comment = json!({ "comment": { "id": id, "body": "It is mine." } });
    s.call(&run, comment).await.ok();
}

#[tokio::test]
async fn a_call_that_cannot_be_read_is_not_given_back() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    let whole = |op: Value| json!({ "request_id": Uuid::new_v4(), "place": a.place(), "op": op });
    for long in ["ø".repeat(300), "ø".repeat(100_000)] {
        let mut odd = whole(json!("whoami"));
        odd[&long] = json!(1);
        for call in [
            whole(json!(long)),
            whole(json!({ &long: {} })),
            whole(json!({ "heard": { "sign": long } })),
            whole(json!({ "view": { "id": "TST-1", &long: 1 } })),
            odd,
        ] {
            let answer = s.post(&a.key, serde_json::to_vec(&call).unwrap()).await;
            let why = answer.body["detail"]["why"].as_str().unwrap().to_owned();
            assert_eq!(why.chars().count(), 300, "{why}");
            // It begins with what is wrong, and says that it goes on.
            assert!(why.starts_with("unknown ") && why.ends_with('…'), "{why}");
            assert!(!answer.refused(400).contains('ø'));
        }
    }
    let half = &serde_json::to_vec(&whole(json!("whoami"))).unwrap()[..20];
    let why = s.post(&a.key, half.to_vec()).await.body["detail"]["why"].clone();
    assert!(why.as_str().unwrap().ends_with("column 20"), "{why}");
}

/// However long the path of the data folder is.
#[tokio::test]
async fn a_data_folder_with_a_long_name_stays_out_of_the_log() {
    let top = TempDir::new().unwrap();
    let top = top.path().canonicalize().unwrap();
    for length in [298, 299, 300, 301, 400] {
        let missing = length - top.to_str().unwrap().len();
        // One name can have 255 characters at most.
        let above = top.join("q".repeat(missing / 2 - 1));
        fs::create_dir_all(&above).unwrap();
        let last = "q".repeat(length - above.to_str().unwrap().len() - 1);
        let mut named = tempfile::Builder::new();
        let named = named.prefix(&last).rand_bytes(0).tempdir_in(&above);
        let clock = Arc::new(TestClock::new());
        let s = Server::on(named.unwrap(), clock.clone(), clock, |_| ());
        assert_eq!(s.store.dir().to_str().unwrap().len(), length);
        let owner = s.owner().at(Path::new("/"));
        let new = json!({ "create": { "issue": { "title": "one" } } });
        let id = s.call(&owner, new).await.ok();
        s.store
            .with_writer(|conn| Ok(conn.pragma_update(None, "query_only", true)?))
            .unwrap();
        let comment = json!({ "comment": { "id": id, "body": "Hello." } });
        let why = s.call(&owner, comment).await.refused(500);
        assert!(why.contains("qqq"), "{why}");
        let line = s.lines.last();
        assert!(line.contains("(the data folder)"), "{length}: {line}");
        assert!(!line.contains("qq"), "{length}: {line}");
        // The same where something in it is named.
        let file = s.store.dir().join("nonlinear.db");
        let named = format!("Look at it.\n> {}", given_back(file.to_str().unwrap()));
        let named = without_path(&named, s.store.dir(), "(here)");
        assert!(named.starts_with("Look at it.\n> (here)"), "{named}");
        assert!(!named.contains("qq"), "{length}: {named}");
    }
}

#[tokio::test]
async fn trouble_with_the_disk_is_written_down_without_the_folder() {
    let s = Server::new();
    let id = s.issue("one").await;
    let owner = s.owner();
    s.store
        .with_writer(|conn| Ok(conn.pragma_update(None, "query_only", true)?))
        .unwrap();
    let comment = json!({ "comment": { "id": id, "body": "Hello." } });
    let why = s.call(&owner, comment).await.refused(500);
    let folder = s.store.dir().to_str().unwrap();
    assert!(why.contains(folder), "{why}");
    let line = s.lines.last();
    assert!(line.contains("can't write to the folder"), "{line}");
    assert!(line.contains("(the data folder)"), "{line}");
    assert!(!line.contains(folder), "{line}");
}

#[tokio::test]
async fn a_data_folder_with_a_line_break_in_its_name_stays_out_of_the_log() {
    for odd in [
        "two\nparts",
        "two\rparts",
        "two\r\nparts",
        "two\u{85}parts",
        "two\u{2028}parts",
    ] {
        let dir = tempfile::Builder::new().prefix(odd).tempdir().unwrap();
        let clock = Arc::new(TestClock::new());
        let s = Server::on(dir, clock.clone(), clock, |_| ());
        // Nobody works in there, and yet every message about the disk names it.
        let owner = s.owner().at(Path::new("/"));
        let new = json!({ "create": { "issue": { "title": "one" } } });
        let id = s.call(&owner, new).await.ok();
        s.store
            .with_writer(|conn| Ok(conn.pragma_update(None, "query_only", true)?))
            .unwrap();
        let comment = json!({ "comment": { "id": id, "body": "Hello." } });
        s.call(&owner, comment).await.refused(500);
        let line = s.lines.last();
        assert!(line.contains(" owner comment 500 "), "{line:?}");
        assert!(line.contains("(the data folder)"), "{line:?}");
        for left in ["two", "parts", "\n", "\r", "\u{85}", "\u{2028}"] {
            assert!(!line.contains(left), "{left:?} in {line:?}");
        }
        // SQLite names its file as it is.
        let file = s.store.dir().join("nonlinear.db");
        let said = format!("unable to open database file: {}", file.display());
        let said = without_path(&said, s.store.dir(), "(here)");
        assert_eq!(said, "unable to open database file: (here)/nonlinear.db");
    }
}

// ---- With a window ----

/// A server with a window that isn't on a network, and the window's key.
fn with_a_window(copy: CopyKind) -> (Server, Agent, Arc<StandIn>) {
    let desk = Arc::new(StandIn::default());
    let window = Window::new(desk.clone(), copy).unwrap();
    let key = window.key.clone();
    let (dir, clock) = (TempDir::new().unwrap(), Arc::new(TestClock::new()));
    let places = places(&dir.path().join("home"));
    let s = Server::on(dir, clock.clone(), clock, |settings| {
        settings.window = Some(window);
        settings.places = Some(places);
        let chats = nonlinear_server::talk::Prepared::default();
        chats.signed_in(nonlinear_wire::SignedIn::Unknown("For tests.".into()));
        settings.talk_with = Some(Arc::new(chats));
    });
    let window = Agent {
        key,
        folder: "/".into(),
        worktree: None,
        run: None,
    };
    (s, window, desk)
}

#[tokio::test]
async fn the_window_key_opens_everything_the_owner_may_do() {
    // Each of the two on a server of its own, where the same things happen in the same
    // order.
    let (one, window, _) = with_a_window(CopyKind::Test);
    let (two, ..) = with_a_window(CopyKind::Test);
    let owner = two.owner();
    for s in [&one, &two] {
        with_a_file(s).await;
        s.agent("agent-a").await;
    }
    let ops = agent_ops().into_iter().map(|(op, _)| op);
    for op in ops.chain(owner_ops().into_iter().map(Op::Owner)) {
        let op = serde_json::to_value(op).unwrap();
        let (mine, theirs) = (
            one.call(&window, op.clone()).await,
            two.call(&owner, op.clone()).await,
        );
        assert_eq!(mine.status, theirs.status, "{op}: {}", mine.body);
        assert_eq!(mine.body["message"], theirs.body["message"], "{op}");
    }
    // It is the owner in the history too, and nobody else.
    let who = "SELECT group_concat(DISTINCT actor) FROM events WHERE actor <> 'system'";
    assert_eq!(one.one::<String>(who), two.one::<String>(who));
    // A name that it gives with an edit gets into the file with the keys, as the owner's does.
    one.agent("agent-k").await;
    let id: i64 = one.one("SELECT max(id) FROM crew");
    let key = one.key_of("agent-k");
    let name = json!({ "field": "name", "from": "agent-k", "to": "agent-m" });
    let edit = json!({ "edit": [{ "what": { "crew": id }, "changes": [name] }] });
    one.call(&window, edit).await.ok();
    assert_eq!(one.key_of("agent-m"), key);
    // And what is the window's own.
    for mut op in window_ops("word") {
        if let WindowOp::Chats(ChatOp::Refresh { last, .. }) = &mut op {
            // This stand-in reports an unknown sign-in, so Say is still waiting.
            // Finish that one answer before the window asks for a handoff.
            *last = one.store.chat_take(1).unwrap().unwrap();
            one.store
                .chat_said_with_last(
                    *last,
                    nonlinear_wire::SaidState::Whole,
                    "An answer.".into(),
                    None,
                )
                .unwrap();
        }
        // Not for want of a key: there is no such backup and no such folder from before, and
        // this is no window of a backup.
        let expected = match op {
            WindowOp::RunningText { .. }
            | WindowOp::StopRunning { .. }
            | WindowOp::LookInside { .. }
            | WindowOp::BeforeGoingBack { .. }
            | WindowOp::ShowFromBefore { .. }
            | WindowOp::GoBack { .. } => 404,
            WindowOp::ShowFolder { .. }
            | WindowOp::ShowDocsItem { .. }
            | WindowOp::AddDocsFolder { .. }
            | WindowOp::ChangeDocsFolder { .. }
            | WindowOp::WriteDocsText { .. }
            | WindowOp::DocsChanges { .. }
            | WindowOp::ReadDocsFolder { .. }
            | WindowOp::SaveCompanyKey { .. }
            | WindowOp::AskCompanyKey { .. }
            | WindowOp::ForgetCompanyKey { .. }
            | WindowOp::AllKeysLimit { .. }
            | WindowOp::KeyModels { .. }
            | WindowOp::PickKeyModel { .. }
            | WindowOp::CodeLook { .. }
            | WindowOp::PullReview { .. }
            | WindowOp::ReviewFile { .. }
            | WindowOp::SendReview(_)
            | WindowOp::IssueForPull { .. }
            | WindowOp::CodeFile { .. }
            | WindowOp::CodeFind { .. }
            | WindowOp::CodeOpen { .. }
            | WindowOp::CodeSave { .. }
            | WindowOp::CodeTree { .. }
            // Nothing has run here.
            | WindowOp::CodeRunText { .. }
            | WindowOp::CodeRunStop { .. }
            | WindowOp::CodeRunLast { .. }
            | WindowOp::CodeRunSend { .. }
            | WindowOp::OpenTool { .. }
            | WindowOp::ShowKeptCopies
            | WindowOp::NonLink
            | WindowOp::LinkNon
            | WindowOp::KeptInCopies
            | WindowOp::CloseCopy
            | WindowOp::PracticeStart { .. }
            | WindowOp::PracticeTeams
            | WindowOp::PracticeChoose(_)
            | WindowOp::PracticeOpen
            | WindowOp::PracticeDiscard
            | WindowOp::PracticeAgents { .. }
            | WindowOp::PracticeThrowAway { .. }
            | WindowOp::PracticeSaveReport { .. }
            | WindowOp::AskToGoBack => 400,
            // The word is no hash of a file, and only the everyday copy asks the internet for a picture.
            WindowOp::SaveMade { .. } | WindowOp::CutOut { .. } | WindowOp::FarPicture { .. } => {
                400
            }
            // There are no two labels to join, and the window hears that as the owner would.
            WindowOp::PageFile { .. }
            | WindowOp::CanvasSince { .. }
            | WindowOp::WhoWaits { .. }
            | WindowOp::FinishShapes { .. }
            | WindowOp::BeforeJoin { .. }
            | WindowOp::HistoryTexts { .. }
            | WindowOp::Chats(ChatOp::Open { .. })
            | WindowOp::AnswerNameFolder { .. } => 404,
            // No model of the owner's own is there, and nothing was picked for one.
            WindowOp::Chats(
                ChatOp::MacChange { .. }
                | ChatOp::MacStart { .. }
                | ChatOp::MacStop { .. }
                | ChatOp::MacUnload { .. }
                | ChatOp::MacBefore { .. }
                | ChatOp::MacKey { .. },
            ) => 404,
            WindowOp::Chats(
                ChatOp::MacAdd { .. }
                | ChatOp::MacDiscover { .. }
                | ChatOp::BringIn { .. }
                | ChatOp::BringFind { .. }
                | ChatOp::KeepConversations { .. }
                // The only message there hasn't been sent yet.
                | ChatOp::Branch { .. },
            ) => 400,
            // No reply changed a file.
            WindowOp::Chats(ChatOp::TurnFile { .. } | ChatOp::TurnFiles { .. }) => 404,
            // A window key alone cannot give a test server a native permission pane.
            WindowOp::Chats(ChatOp::WorkPane { .. }) | WindowOp::CodeRunPane { .. } => 403,
            // A window still needs this project’s current orchestrator.
            WindowOp::Chats(ChatOp::Lead { .. }) => 403,
            WindowOp::Chats(ChatOp::TakeOffer { .. } | ChatOp::LeaveOffer { .. }) => 400,
            // Nobody has seen the file that this one is about.
            WindowOp::ChangeHooks { .. } => 409,
            WindowOp::ResumeAll { .. } => 400,
            _ => 200,
        };
        let op = json!({ "window": op });
        let answer = one.call(&window, op.clone()).await;
        assert_eq!(answer.status, expected, "{op}: {}", answer.body);
        two.call(&owner, op).await.refused(403);
    }
}

/// Whether a call of the window changes something: in Nonlinear, on the Mac, or in the
/// settings of another program. A new one doesn't compile here until somebody has said so.
fn sets_something(op: &WindowOp) -> bool {
    use nonlinear_wire::Quick;
    match op {
        WindowOp::Chats(chat) => match chat {
            ChatOp::Models
            | ChatOp::List(_)
            | ChatOp::Open { .. }
            | ChatOp::Permissions
            | ChatOp::WhoWorks
            | ChatOp::MacEngines
            | ChatOp::MacModels
            | ChatOp::MacRefresh
            | ChatOp::MacBefore { .. }
            | ChatOp::Kept { .. }
            | ChatOp::Plan { .. }
            | ChatOp::Offers { .. }
            | ChatOp::TurnFile { .. }
            | ChatOp::TurnFiles { .. }
            | ChatOp::SaidAt { .. }
            | ChatOp::MacKey { .. } => false,
            ChatOp::Refresh { .. }
            | ChatOp::Lead { .. }
            | ChatOp::TakeOffer { .. }
            | ChatOp::LeaveOffer { .. }
            | ChatOp::Branch { .. }
            | ChatOp::Suggestion { .. }
            | ChatOp::Chapter { .. } => true,
            ChatOp::New { .. }
            | ChatOp::Say { .. }
            | ChatOp::GoOn { .. }
            | ChatOp::AskAgain { .. }
            | ChatOp::Stop { .. }
            | ChatOp::Tune { .. }
            | ChatOp::Model { .. }
            | ChatOp::Rename { .. }
            | ChatOp::Usual { .. }
            | ChatOp::MacDiscover { .. }
            | ChatOp::KeepConversations { .. }
            | ChatOp::BringLook { .. }
            | ChatOp::MacDismiss { .. }
            | ChatOp::BringFind { .. }
            | ChatOp::BringForget { .. }
            | ChatOp::BringIn { .. }
            | ChatOp::MacLlama
            | ChatOp::MacPick { .. }
            | ChatOp::MacAdd { .. }
            | ChatOp::MacChange { .. }
            | ChatOp::MacStart { .. }
            | ChatOp::MacStop { .. }
            | ChatOp::MacUnload { .. }
            | ChatOp::WorkPane { .. } => true,
        },
        WindowOp::CodeDraft { .. }
        | WindowOp::CodeRunPane { .. }
        | WindowOp::CodeRunStop { .. }
        | WindowOp::CodeRunSend { .. }
        | WindowOp::CodeSave { .. }
        | WindowOp::SendReview(_)
        | WindowOp::IssueForPull { .. }
        | WindowOp::StopRunning { .. }
        | WindowOp::FinishShapes { .. }
        | WindowOp::CutOut { .. }
        | WindowOp::CanvasWasSent { .. }
        | WindowOp::StopAll { .. }
        | WindowOp::ResumeAll { .. }
        | WindowOp::SetChatContext { .. }
        | WindowOp::SetPref { .. }
        | WindowOp::AddLink { .. }
        | WindowOp::SetDraft { .. }
        | WindowOp::AddAccount(_)
        | WindowOp::RenameAccount { .. }
        | WindowOp::RemoveAccount { .. }
        | WindowOp::MoveCrew { .. }
        | WindowOp::AskAboutFolders { .. }
        | WindowOp::AnswerNameFolder { .. }
        | WindowOp::AddDocsFolder { .. }
        | WindowOp::ChangeDocsFolder { .. }
        | WindowOp::WriteDocsText { .. }
        | WindowOp::ChangeHooks { .. }
        | WindowOp::SaveCompanyKey { .. }
        | WindowOp::AskCompanyKey { .. }
        | WindowOp::ForgetCompanyKey { .. }
        | WindowOp::AllKeysLimit { .. }
        | WindowOp::PickKeyModel { .. }
        | WindowOp::KeyModels { refresh: true, .. }
        | WindowOp::AskLinearKey
        | WindowOp::ForgetLinearKey
        | WindowOp::PracticeOpen
        | WindowOp::PracticeThrowAway { .. }
        | WindowOp::PracticeDiscard
        | WindowOp::PracticeAgents { .. }
        | WindowOp::PracticeStart { .. }
        | WindowOp::PracticeChoose(_)
        | WindowOp::PracticeStop
        | WindowOp::SignIn { .. }
        | WindowOp::LinkNon
        | WindowOp::Quick(
            Quick::Try { .. } | Quick::Check { .. } | Quick::Cancel { .. } | Quick::Off,
        )
        | WindowOp::AtLogin { on: Some(_) }
        | WindowOp::AskForNotices
        | WindowOp::SameTool { .. }
        | WindowOp::CountTokens { .. }
        | WindowOp::RefreshLimits
        | WindowOp::LookInside { .. }
        | WindowOp::TakeAwayLeftover
        | WindowOp::GoBack { .. }
        | WindowOp::DecideFrom { .. }
        | WindowOp::ListRoom { .. }
        | WindowOp::SeenRoom { .. }
        | WindowOp::SawPage { .. }
        | WindowOp::SetCrewTalk { .. }
        | WindowOp::PreviewUndo { .. }
        | WindowOp::ChangeFinding(_)
        | WindowOp::KeepTabs { .. }
        | WindowOp::KeepLately { .. } => true,
        WindowOp::ReadStyles { .. }
        | WindowOp::CanvasSince { .. }
        | WindowOp::FindInRooms { .. }
        | WindowOp::RoomPage { .. }
        | WindowOp::Rows(_)
        | WindowOp::Waiting
        | WindowOp::Inbox { .. }
        | WindowOp::Numbers
        | WindowOp::MacNotices
        | WindowOp::Basics
        | WindowOp::Bell(_)
        | WindowOp::SavedViews
        | WindowOp::Favorites
        | WindowOp::AutomationRuns { .. }
        | WindowOp::HouseRules
        | WindowOp::HouseRuleVersions { .. }
        | WindowOp::RulesOf { .. }
        | WindowOp::TryAutomation(_)
        | WindowOp::Snoozed
        | WindowOp::WaitingOnYou
        | WindowOp::ProjectCourse { .. }
        | WindowOp::ProjectDay { .. }
        | WindowOp::ProjectUpdates { .. }
        | WindowOp::UpdateVersions { .. }
        | WindowOp::NamedIn { .. }
        | WindowOp::PageCompare { .. }
        | WindowOp::PageFile { .. }
        | WindowOp::Finding
        | WindowOp::PagesMap { .. }
        | WindowOp::IssuesLines { .. }
        | WindowOp::FarPicture { .. }
        | WindowOp::PageSince { .. }
        | WindowOp::PageNamedIn { .. }
        | WindowOp::IssuePageLinks { .. }
        | WindowOp::TextPageLinks { .. }
        | WindowOp::ProjectFiles { .. }
        | WindowOp::History { .. }
        | WindowOp::CrewTalk
        | WindowOp::Pauses
        | WindowOp::WorkStop
        | WindowOp::CanGoBack { .. }
        | WindowOp::HistoryTexts { .. }
        | WindowOp::HasEvent(_)
        | WindowOp::ChangesSince { .. }
        | WindowOp::Brain { .. }
        | WindowOp::Alike { .. }
        | WindowOp::MadeBy { .. }
        | WindowOp::InStatuses { .. }
        | WindowOp::TimeSpent { .. }
        | WindowOp::AsText { .. }
        | WindowOp::PracticeLook
        | WindowOp::PracticeTeams
        | WindowOp::PracticeSaveReport { .. }
        | WindowOp::PracticeIssueUrl { .. }
        | WindowOp::PracticeReport
        | WindowOp::PracticeProgress
        | WindowOp::CompanyKeys
        | WindowOp::KeyModels { refresh: false, .. }
        | WindowOp::LinearKey
        | WindowOp::PickDocsFolder { .. }
        | WindowOp::ShowDocsItem { .. }
        | WindowOp::DocsChanges { .. }
        | WindowOp::ReadDocsFolder { .. }
        | WindowOp::ExportPages { .. }
        | WindowOp::PickFolder { .. }
        | WindowOp::SaveAs { .. }
        | WindowOp::SaveMade { .. }
        | WindowOp::CanvasesOfChat { .. }
        | WindowOp::OpenLink { .. }
        | WindowOp::OpenFile { .. }
        | WindowOp::ShowInFinder { .. }
        | WindowOp::Quick(
            Quick::Show | Quick::Hide | Quick::Open { .. } | Quick::Fit { .. } | Quick::Shortcut,
        )
        | WindowOp::NewWindow { .. }
        | WindowOp::Running(_)
        | WindowOp::RunningCounts
        | WindowOp::RunningText { .. }
        | WindowOp::Crew
        | WindowOp::WorkOf { .. }
        | WindowOp::Accounts
        | WindowOp::NameFolders
        | WindowOp::Hooks
        | WindowOp::HookChange { .. }
        | WindowOp::Looks
        | WindowOp::Trash
        | WindowOp::BeforeTrash(_)
        | WindowOp::BeforeJoin { .. }
        | WindowOp::GitHub
        | WindowOp::ReposToChoose
        | WindowOp::ReviewQueue { .. }
        | WindowOp::GitWork { .. }
        | WindowOp::WhereItWouldStart { .. }
        | WindowOp::SharedWork { .. }
        | WindowOp::ShowFolder { .. }
        | WindowOp::Worktrees
        | WindowOp::Fit { .. }
        | WindowOp::CodeFolders { .. }
        | WindowOp::CodeLook { .. }
        | WindowOp::PullReview { .. }
        | WindowOp::ReviewFile { .. }
        | WindowOp::CodeFile { .. }
        | WindowOp::CodeFind { .. }
        | WindowOp::CodeOpen { .. }
        | WindowOp::CodeDrafts { .. }
        | WindowOp::CodeTree { .. }
        | WindowOp::CodeRuns { .. }
        | WindowOp::CodeRunText { .. }
        | WindowOp::CodeRunLast { .. }
        | WindowOp::OpenTool { .. }
        | WindowOp::Drafts
        | WindowOp::DraftsNamed { .. }
        | WindowOp::MacShows
        | WindowOp::OpenNoticeSettings
        | WindowOp::Limits
        | WindowOp::Tokens { .. }
        | WindowOp::SessionFolders
        | WindowOp::WorkStats { .. }
        | WindowOp::KeptInCopies
        | WindowOp::ShowKeptCopies
        | WindowOp::NonLink
        | WindowOp::CloseCopy
        | WindowOp::AskToGoBack
        | WindowOp::Backups
        | WindowOp::LookAtFolder { .. }
        | WindowOp::ShowBackups
        | WindowOp::ShowFromBefore { .. }
        | WindowOp::BeforeGoingBack { .. }
        | WindowOp::InSettings { .. }
        | WindowOp::AtLogin { on: None }
        | WindowOp::ReadList { .. }
        | WindowOp::WhoWaits { .. }
        | WindowOp::CanvasAsks
        | WindowOp::AnswerCanvasAsk { .. }
        | WindowOp::PointAt(_)
        | WindowOp::Tabs { .. }
        | WindowOp::Lately => false,
        WindowOp::Tools => false,
    }
}

/// From the press on "Go back" to the stop nobody changes anything, and everybody can look.
/// This is every call that there is, from an agent, from the owner and from the window. One
/// that changes something says that Nonlinear is going back. One that only looks or shows
/// something is never held up by that.
#[tokio::test]
async fn while_nonlinear_goes_back_every_call_that_changes_is_refused_and_no_other() {
    const WAIT: &str = "Nonlinear is restoring a backup. Nothing was saved. Try again in a minute.";
    let (s, window, _desk) = with_a_window(CopyKind::Test);
    with_a_file(&s).await;
    let (a, owner) = (s.agent("agent-a").await, s.owner());
    let snapshot = s.store.back_up().unwrap();
    let ready = s.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let events = "SELECT count(*) FROM events WHERE actor <> 'system'";
    let before: i64 = s.one(events);

    let mut calls = Vec::new();
    for (op, looks) in agent_ops() {
        calls.push((&a, serde_json::to_value(&op).unwrap(), !looks));
    }
    for op in owner_ops() {
        calls.push((&owner, json!({ "owner": op }), true));
    }
    for op in window_ops("word") {
        let changes = sets_something(&op);
        calls.push((&window, json!({ "window": op }), changes));
    }
    for (who, op, changes) in &calls {
        let answer = s.call(who, op.clone()).await;
        match changes {
            true => assert_eq!(answer.refused(503), WAIT, "{op}"),
            false => assert_ne!(answer.status, 503, "{op}: {}", answer.body),
        }
    }
    assert_eq!(s.one::<i64>(events), before);
    // What shows who is at work, on which account and with which hooks is answered in full.
    for op in ["crew", "accounts", "hooks"] {
        let answer = s.call(&window, json!({ "window": op })).await;
        assert_eq!(answer.status, 200, "{op}: {}", answer.body);
    }
    assert_eq!(s.call(&a, json!("runs_on")).await.status, 200);

    // Nothing comes of it: changes go on at once.
    drop(ready);
    let comment = json!({ "comment": { "id": "TST-1", "body": "more" } });
    assert_eq!(s.call(&a, comment).await.status, 200);
}

#[tokio::test]
async fn no_call_can_put_words_into_a_terminal() {
    let (s, window, desk) = with_a_window(CopyKind::Test);
    with_a_file(&s).await;
    s.agent("agent-a").await;
    // Every text of every call is a word that would do something in a shell.
    let ops = agent_ops().into_iter().map(|(op, _)| op);
    let ops = ops
        .chain(owner_ops().into_iter().map(Op::Owner))
        .chain(window_ops("word").into_iter().map(Op::Window));
    for op in ops {
        let mut op = serde_json::to_value(op).unwrap();
        // As it is, and with its words made up.
        s.call(&window, op.clone()).await;
        fill_in(&mut op, "$(id)");
        s.call(&window, op).await;
    }
    let mut to_terminal = Vec::new();
    for asked in desk.asked() {
        if let AskedOfMac::SignIn { to, folder } = asked {
            // The name of an account's folder is one that Nonlinear has made up.
            let folder = folder.map(|folder| folder.file_name().unwrap().to_owned());
            let made_up = folder.is_none_or(|name| {
                let name = name.into_string().unwrap();
                let id = name.strip_prefix("claude-").unwrap();
                id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit())
            });
            assert!(made_up);
            to_terminal.push(to);
        }
    }
    let ai = SignInTo::Ai {
        program: AiProgram::Claude,
        account: Some(1),
    };
    // Each twice, because there is no word in it to fill in.
    let expected = [ai, ai, SignInTo::GitHub, SignInTo::GitHub];
    assert_eq!(to_terminal, expected);
    // What gets anywhere else is a folder's title, an address or a file of our own.
    for asked in desk.asked() {
        let said = format!("{asked:?}");
        let word = said.contains("$(id)");
        assert!(
            !word || matches!(asked, AskedOfMac::PickFolder { .. }),
            "{said}"
        );
    }
}

/// Puts a word into every text of a call, but not where only a few words can stand.
fn fill_in(value: &mut Value, word: &str) {
    match value {
        Value::String(text) if !["claude", "github"].contains(&text.as_str()) => {
            *text = word.into()
        }
        Value::Array(all) => all.iter_mut().for_each(|one| fill_in(one, word)),
        Value::Object(all) => all.values_mut().for_each(|one| fill_in(one, word)),
        _ => {}
    }
}

/// Everything that is in the database, one line for each row.
fn all_rows(s: &Server) -> Vec<String> {
    let tables = "SELECT group_concat(name) FROM sqlite_schema WHERE type = 'table'";
    let tables: String = s.one(tables);
    let mut all = Vec::new();
    for table in tables.split(',').filter(|name| !name.contains("search")) {
        let rows = s.store.read(|conn| {
            let mut rows = conn.prepare(&format!("SELECT * FROM {table}"))?;
            let count = rows.column_count();
            let mut rows = rows.query([])?;
            let mut said = Vec::new();
            while let Some(row) = rows.next()? {
                let row: Vec<String> = (0..count)
                    .map(|at| format!("{:?}", row.get_ref(at)))
                    .collect();
                said.push(format!("{table}: {}", row.join(" ")));
            }
            Ok(said)
        });
        all.extend(rows.unwrap());
    }
    all
}

#[tokio::test]
async fn a_copy_that_can_only_be_looked_at_changes_nothing() {
    // An ordinary server leaves a folder with work in it, and an agent in the middle of it.
    let s = Server::new();
    with_a_file(&s).await;
    let a = s.agent("agent-a").await;
    s.call(&a, json!({ "claim": { "id": "TST-1" } })).await.ok();
    s.agent("agent-b").await;
    // One of the two has lost its key, as in a restored backup.
    let mut keys = s.keys();
    keys.remove("AGENT-B").unwrap();
    fs::write(s.file("keys.json"), serde_json::to_vec(&keys).unwrap()).unwrap();
    // Already the start may change nothing, so this is from before.
    let before = all_rows(&s);
    assert!(before.len() > 20);
    let Server {
        router,
        app,
        store,
        clock,
        dir,
        ..
    } = s;
    drop((router, app, store));
    // Now is later, so whatever says when an agent was heard would show.
    clock.advance(3 * MINUTE);

    let desk = Arc::new(StandIn::default());
    let window = Window::new(desk.clone(), CopyKind::Backup { of: 1 }).unwrap();
    let key = window.key.clone();
    let s = Server::on(dir, clock.clone(), clock, |settings| {
        settings.window = Some(window);
    });
    let window = Agent { key, ..a.clone() };

    let only = "Backup previews are read-only";
    let mut refused = 0;
    // The key that may only look is from before, and opens nothing here.
    s.call(&s.reader(), json!("whoami")).await.refused(401);
    for (op, looks) in agent_ops() {
        let named = format!("{op:?}");
        let op = serde_json::to_value(op).unwrap();
        // An agent's key is in the database of every backup. It opens nothing here, not even
        // to look: a backup is for the owner alone.
        s.call(&a, op.clone()).await.refused(401);
        let answer = s.call(&window, op).await;
        if looks {
            assert_ne!(answer.status, 403, "{named}");
        } else {
            assert!(answer.refused(403).starts_with(only), "{named}");
            refused += 1;
        }
    }
    for op in owner_ops() {
        let op = serde_json::to_value(Op::Owner(op)).unwrap();
        s.call(&a, op.clone()).await.refused(401);
        let why = s.call(&window, op.clone()).await.refused(403);
        assert!(why.starts_with(only), "{op}: {why}");
        refused += 1;
    }
    let file = request(Method::PUT, "/v1/blobs", Some(&a.key));
    s.send(file.body(Body::from("new")).unwrap())
        .await
        .refused(401);
    let file = request(Method::PUT, "/v1/blobs", Some(&window.key));
    let file = s.send(file.body(Body::from("new")).unwrap()).await;
    assert!(file.refused(403).starts_with(only));
    assert!(refused > 25);
    for op in window_ops("word") {
        let changes = sets_something(&op);
        // Looking at what a join would do is looking, also where there are no labels.
        let expected = match op {
            WindowOp::PracticeLook
            | WindowOp::PracticeTeams
            | WindowOp::PracticeSaveReport { .. }
            | WindowOp::PracticeIssueUrl { .. }
            | WindowOp::PracticeReport
            | WindowOp::PracticeProgress
            | WindowOp::LinearKey
            // The folders of today have nothing to do with a copy from another day.
            | WindowOp::CodeLook { .. }
            | WindowOp::PullReview { .. }
            | WindowOp::ReviewFile { .. } | WindowOp::SendReview(_) | WindowOp::IssueForPull { .. }
            | WindowOp::CodeFile { .. }
            | WindowOp::CodeFind { .. }
            | WindowOp::CodeOpen { .. } | WindowOp::CodeDrafts { .. } | WindowOp::CodeDraft { .. } | WindowOp::CodeSave { .. } | WindowOp::CodeTree { .. }
            | WindowOp::OpenTool { .. } => 403,
            WindowOp::NonLink
            | WindowOp::CodeRunText { .. }
            | WindowOp::CodeRunLast { .. }
            | WindowOp::ShowFolder { .. }
            | WindowOp::SaveMade { .. }
            | WindowOp::KeyModels { .. }
            | WindowOp::FarPicture { .. }
            | WindowOp::PickDocsFolder { .. }
            | WindowOp::ShowDocsItem { .. }
            | WindowOp::DocsChanges { .. }
            | WindowOp::ReadDocsFolder { .. } => 400,
            WindowOp::RunningText { .. } | WindowOp::PageFile { .. } => 404,
            WindowOp::CanvasSince { .. }
            | WindowOp::WhoWaits { .. }
            | WindowOp::BeforeJoin { .. }
            | WindowOp::HistoryTexts { .. }
            | WindowOp::Chats(
                ChatOp::Open { .. } | ChatOp::MacBefore { .. } | ChatOp::MacKey { .. } | ChatOp::Offers { .. } | ChatOp::TurnFile { .. } | ChatOp::TurnFiles { .. },
            ) => 404,
            _ => 200,
        };
        let answer = s.call(&window, json!({ "window": op })).await;
        if matches!(op, WindowOp::HookChange { .. }) {
            // Nor does it look into the settings of anybody's programs.
            assert!(answer.refused(400).starts_with("This copy"));
        } else if changes {
            assert!(answer.refused(403).starts_with(only), "{op:?}");
        } else if matches!(
            op,
            WindowOp::BeforeGoingBack { .. } | WindowOp::ShowFromBefore { .. }
        ) {
            // The copy has no backups of its own, and no folder from before.
            answer.refused(404);
        } else if matches!(op, WindowOp::NewWindow { .. } | WindowOp::Quick(_)) {
            // The Mac would show that address in the Nonlinear of every day.
            let why = answer.refused(400);
            assert!(why.starts_with("You can only open one window"), "{why}");
        } else {
            assert_eq!(answer.status, expected, "{op:?}: {}", answer.body);
        }
    }
    // Neither does it change by itself, however long it is open.
    let mut jobs = Jobs::new(Arc::clone(&s.app));
    for _ in 0..3 {
        s.clock.advance(24 * 60 * MINUTE);
        jobs.round();
    }
    assert!(jobs.last_backup().is_none());
    assert_eq!(all_rows(&s), before);
    assert!(!desk.asked().is_empty());
}

/// Whatever an agent's program says of itself, and wherever its commands come from.
#[tokio::test]
async fn nobody_is_at_work_in_a_backup() {
    let s = Server::new();
    s.issue("one").await;
    let mut a = s.agent("agent-a").await.run("run-1");
    a.worktree = Some(a.folder.clone());
    s.call(&a, json!({ "claim": { "id": "TST-1" } })).await.ok();
    let (tree, plain) = (s.folder("tree"), s.folder("plain"));
    let elsewhere = Agent {
        worktree: Some(tree.clone()),
        ..a.at(&tree)
    };
    let nameless = Agent {
        run: None,
        ..elsewhere.clone()
    };
    let places = [
        a.clone(),
        elsewhere,
        nameless,
        Agent {
            worktree: None,
            ..a.at(&plain)
        },
    ];
    let before = all_rows(&s);
    let Server {
        router,
        app,
        store,
        clock,
        dir,
        ..
    } = s;
    drop((router, app));
    common::wait_for_the_last_hold(&store);
    drop(store);
    clock.advance(3 * MINUTE);
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Backup { of: 1 }).unwrap();
    let key = window.key.clone();
    let s = Server::on(dir, clock.clone(), clock, |settings| {
        settings.window = Some(window);
    });

    let only = "Backup previews are read-only";
    let sign_on = |hooked, wrapped, take_over| Op::SignOn {
        hooked,
        wrapped,
        take_over,
    };
    let changes = [
        Op::Run(Report::Started(Start::New)),
        Op::Run(Report::Started(Start::Cleared)),
        Op::Run(Report::Started(Start::Compacted)),
        Op::Run(Report::Running),
        Op::Run(Report::Working),
        Op::Run(Report::Stopping),
        Op::Run(Report::Cleared),
        Op::Run(Report::Ended),
        // By hand, by a hook, by `non run`, and in the place of another.
        sign_on(false, false, false),
        sign_on(true, false, false),
        sign_on(false, true, false),
        sign_on(false, false, true),
    ];
    // It is turned away before anything is noted about it: a backup is for the owner alone.
    // In an ordinary server each of these would be a sign of life, would move the session or
    // would give it more time.
    let looks = [
        json!("whoami"),
        json!("mine"),
        json!({ "view": { "id": "TST-1" } }),
    ];
    for who in &places {
        for op in &changes {
            let op = serde_json::to_value(op).unwrap();
            s.call(who, op).await.refused(401);
        }
        for op in &looks {
            s.call(who, op.clone()).await.refused(401);
        }
    }
    // Whoever does get in, the window, can't say such a thing for an agent either.
    let window = Agent {
        key,
        ..places[0].clone()
    };
    for op in &changes {
        let op = serde_json::to_value(op).unwrap();
        let why = s.call(&window, op.clone()).await.refused(403);
        assert!(why.starts_with(only), "{op}: {why}");
    }
    assert_eq!(all_rows(&s), before);
}

#[tokio::test]
async fn without_a_window_there_is_no_page_and_nothing_to_follow() {
    let s = Server::new();
    let (reader, owner) = (s.reader(), s.owner());
    for path in [
        "/",
        "/issues/TST-1",
        "/assets/index.js",
        "/v1/changes?at=0",
        "/a.b",
    ] {
        let asked = request(Method::GET, path, None);
        s.send(asked.body(Body::empty()).unwrap())
            .await
            .refused(401);
        for who in [&reader, &owner] {
            let asked = request(Method::GET, path, Some(&who.key));
            s.send(asked.body(Body::empty()).unwrap())
                .await
                .refused(404);
        }
    }
    for op in window_ops("word") {
        s.call(&owner, json!({ "window": op })).await.refused(403);
    }
}

#[tokio::test]
async fn the_pause_says_whether_an_agents_request_changed_anything() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    let id = s.issue("one").await;
    let claim = json!({"claim":{"id":id}});
    let request = Uuid::new_v4();
    let first = s.repeat(&a, request, claim.clone()).await.ok();
    let backup = s.store.back_up().unwrap();
    let ready = s.store.get_ready_to_go_back(&backup.dir).unwrap();
    let other = json!({"comment":{"id":id,"body":"new"}});
    let refused = s.call(&a, other.clone()).await;
    assert_eq!(refused.status, 503);
    assert_eq!(refused.body["nothing_done"], true, "{}", refused.body);
    assert_eq!(s.repeat(&a, request, claim).await.ok(), first);
    let reused = s.repeat(&a, request, other).await;
    assert_ne!(reused.status, 200);
    assert!(reused.body.get("nothing_done").is_none());
    ready.give_up();
}

/// Every way in (agent call, companion of `non run`, hook, MCP) refuses a key from a restored
/// backup from the first moment, both via `go_back` and when put into the folder by hand, and
/// no AI account stays locked by a program from the backup or after it.
#[tokio::test]
async fn an_old_key_of_a_backup_is_dead_every_way_in_and_locks_no_account() {
    use nonlinear_core::{NewAccount, WhichAccount, go_back};
    use nonlinear_wire::SettingsOf;

    for by_window in [true, false] {
        for signed_off in [false, true] {
            let s = Server::new();
            let add_acc = |label: &str| {
                let new = NewAccount {
                    label: label.into(),
                    program: AiProgram::Claude,
                    own_key: false,
                    usual: false,
                };
                let folder = format!("claude-{}", Uuid::new_v4().simple());
                let id = s.store.add_account(&owner_ctx(), &new, &folder).unwrap();
                WhichAccount {
                    id,
                    program: AiProgram::Claude,
                }
            };
            let acc_backup = add_acc("From backup");
            let acc_after = add_acc("After backup");

            let a = s.agent("agent-a").await.run("run-1");
            let b = s.agent("agent-b").await.run("run-after");
            s.store.move_crew(&owner_ctx(), &[1], acc_backup).unwrap();
            s.store.move_crew(&owner_ctx(), &[2], acc_after).unwrap();

            // `agent-a` runs under `non run` before the backup.
            s.call(&a, json!({"sign_on": {"wrapped": true}})).await.ok();
            if signed_off {
                s.call(&a, json!("sign_off")).await.ok();
            }
            let backup = s.store.back_up().unwrap();

            // `agent-b` starts a `non run` AFTER the backup, keeping the key it already had.
            s.call(&b, json!({"sign_on": {"wrapped": true}})).await.ok();
            // Advance past `Limits::gap` (2 min) so `catch_up` runs on restore.
            s.clock.advance(5 * MINUTE);

            let s = if by_window {
                let ready = s.store.get_ready_to_go_back(&backup.dir).unwrap();
                let Server {
                    router,
                    app,
                    store,
                    clock,
                    dir,
                    ..
                } = s;
                drop((router, app));
                drop(store);
                go_back(ready, Home::open(dir.path()).unwrap()).unwrap();
                Server::on(dir, clock.clone(), clock, |_| ())
            } else {
                // Copy backup DB into the data folder by hand (leaving old `keys.json` on disk).
                let Server {
                    router,
                    app,
                    store,
                    clock,
                    dir,
                    ..
                } = s;
                drop((router, app));
                drop(store);
                for beside in ["nonlinear.db-wal", "nonlinear.db-shm"] {
                    let _ = fs::remove_file(dir.path().join(beside));
                }
                fs::copy(
                    backup.dir.join("nonlinear.db"),
                    dir.path().join("nonlinear.db"),
                )
                .unwrap();
                Server::on(dir, clock.clone(), clock, |_| ())
            };

            // KeyRing::open must have replaced the old keys in `keys.json`.
            assert_ne!(s.key_of("agent-a"), a.key);
            assert_ne!(s.key_of("agent-b"), b.key);

            // Check both immediately on open (before `tick`/`after_going_back`) and after startup
            // settles: an old key must be dead from the very first moment.
            for settled in [false, true] {
                if settled {
                    s.store.tick().unwrap();
                    s.store.after_going_back().unwrap();
                }
                for old in [&a, &b] {
                    let tag = format!(
                        "by_window={by_window}, signed_off={signed_off}, settled={settled}, run={:?}",
                        old.run
                    );
                    // 1. As an agent (`non <cmd>` -> `/v1/call`, `/v1/blobs`, `/v1/changes`).
                    s.call(old, json!("whoami")).await.refused(401);
                    for (method, path) in [
                        (Method::PUT, "/v1/blobs"),
                        (Method::GET, "/v1/blobs/00"),
                        (Method::GET, "/v1/changes"),
                    ] {
                        let req = request(method.clone(), path, Some(&old.key));
                        assert_eq!(
                            s.raw(req.body(Body::empty()).unwrap()).await.status(),
                            401,
                            "{tag} {method} {path}"
                        );
                    }

                    // 2. As a companion of `non run` (`Report::Running`, `Report::Ended`, late `SignOn`).
                    for op in [
                        json!(Op::Run(Report::Running)),
                        json!(Op::Run(Report::Ended)),
                        json!({"sign_on": {"wrapped": true}}),
                    ] {
                        let ans = s.call(old, op.clone()).await;
                        assert_eq!(ans.status, 401, "{tag} companion {op}");
                    }

                    // 3. By hook (`program_run` + `settings`, and scrubbed hook without them).
                    let hook_place = json!({
                        "program": "claude",
                        "folder": old.folder,
                        "session": old.run,
                        "program_run": "prog-1",
                        "settings": SettingsOf::Usual,
                    });
                    for report in [Report::Started(Start::New), Report::Working, Report::Ended] {
                        let call = json!({
                            "request_id": Uuid::new_v4(),
                            "place": hook_place,
                            "op": Op::Run(report),
                        });
                        let ans = s.post(&old.key, serde_json::to_vec(&call).unwrap()).await;
                        assert_eq!(ans.status, 401, "{tag} hook {report:?}");
                    }
                    let scrubbed_hook = json!({
                        "request_id": Uuid::new_v4(),
                        "place": {
                            "program": "claude",
                            "folder": old.folder,
                            "session": old.run,
                        },
                        "op": Op::Run(Report::Ended),
                    });
                    let ans = s
                        .post(&old.key, serde_json::to_vec(&scrubbed_hook).unwrap())
                        .await;
                    assert_eq!(ans.status, 401, "{tag} scrubbed hook");

                    // 4. By MCP (tool call through `/v1/call` with a tool place).
                    let mcp_call = json!({
                        "request_id": Uuid::new_v4(),
                        "place": {
                            "program": "claude",
                            "folder": old.folder,
                            "session": "mcp-conv-1",
                        },
                        "op": Op::List(ListFilter::default()),
                    });
                    let ans = s
                        .post(&old.key, serde_json::to_vec(&mcp_call).unwrap())
                        .await;
                    assert_eq!(ans.status, 401, "{tag} mcp");
                }
            }

            // `Op::WhoseRun` (hook lookup with read key) sees no live session for old runs.
            let whose = json!({
                "request_id": Uuid::new_v4(),
                "place": { "program": "claude", "folder": a.folder, "session": "run-1" },
                "op": Op::WhoseRun,
            });
            assert_eq!(
                s.post(&s.reader().key, serde_json::to_vec(&whose).unwrap())
                    .await
                    .ok(),
                Value::Null
            );

            // Neither account stays locked (neither the backup's nor the after-backup program's).
            let usual = WhichAccount {
                id: None,
                program: AiProgram::Claude,
            };
            s.store
                .remove_account(
                    &owner_ctx(),
                    acc_backup,
                    &[nonlinear_wire::AccountMove {
                        crew: 1,
                        account: usual,
                    }],
                )
                .unwrap_or_else(|why| panic!("acc_backup locked (by_window={by_window}): {why}"));
            s.store
                .remove_account(
                    &owner_ctx(),
                    acc_after,
                    &[nonlinear_wire::AccountMove {
                        crew: 2,
                        account: usual,
                    }],
                )
                .unwrap_or_else(|why| panic!("acc_after locked (by_window={by_window}): {why}"));
        }
    }
}

/// "Who checks an agent's work" through the door: the owner sets it line by line, a change
/// that crosses another one comes back with what is there, and an agent can only read it.
#[tokio::test]
async fn who_checks_an_agents_work_is_the_owners_to_set_line_by_line() {
    let s = Server::new();
    let (a, b) = (s.agent("agent-a").await, s.agent("agent-b").await);
    let owner = s.owner();
    let project = json!({ "team": "TST", "name": "Website" });
    let project = s.call(&owner, json!({ "owner": { "add_project": project } }));
    let project = project.await.ok();
    let line = |project: Value, kind: Option<&str>, issues: Option<&str>| json!({ "project": project, "type": kind, "issues": issues, "pulls": null });
    let edit = |from: Value, to: Value| {
        let change = json!({ "field": "who_checks", "from": from, "to": to });
        json!({ "edit": [{ "what": { "team": "TST" }, "changes": [change] }] })
    };
    let lines = || {
        let basics = s.store.basics(nonlinear_core::CopyKind::Test).unwrap();
        serde_json::to_value(&basics.teams[0].who_checks).unwrap()
    };
    let none = || json!(null);
    assert_eq!(lines(), json!([line(none(), None, Some("other_kind"))]));

    // No agent changes it, in whichever line.
    let nobody = edit(
        line(none(), None, Some("other_kind")),
        line(none(), None, Some("nobody")),
    );
    let refused = s.call(&a, nobody.clone()).await.refused(403);
    assert!(
        refused.starts_with("Only the owner changes a team"),
        "{refused}"
    );
    assert_eq!(lines(), json!([line(none(), None, Some("other_kind"))]));

    // The owner does: a project, and a type of work.
    let site = edit(
        line(project.clone(), None, None),
        line(project.clone(), None, Some("owner")),
    );
    let events = s.call(&owner, site.clone()).await.ok();
    assert_eq!(events.as_array().unwrap().len(), 1, "{events}");
    let docs = edit(
        line(none(), Some("docs"), None),
        line(none(), Some("Docs"), Some("any_other")),
    );
    s.call(&owner, docs).await.ok();
    assert_eq!(
        lines(),
        json!([
            line(none(), None, Some("other_kind")),
            line(none(), Some("docs"), Some("any_other")),
            line(project.clone(), None, Some("owner")),
        ])
    );
    // A second window that saw the page before: nothing is written over, and it hears what
    // is there, so that it can ask.
    let late = edit(
        line(project.clone(), None, None),
        line(project.clone(), None, Some("nobody")),
    );
    let crossed = s.call(&owner, late).await;
    assert_eq!(crossed.status, 409, "{}", crossed.body);
    assert_eq!(
        crossed.body["message"],
        "The team TST now has a different setting for who checks. Nothing was saved. Review the \
         current value before deciding."
    );
    let detail = &crossed.body["detail"];
    assert_eq!(detail["now"], line(project.clone(), None, Some("owner")));
    assert_eq!(detail["field"], "who_checks");
    assert_eq!(detail["changed"], json!({ "team": "TST" }));
    // What can't be kept is refused in words.
    let odd = edit(
        line(none(), None, Some("other_kind")),
        line(none(), None, Some("anybody")),
    );
    let refused = s.call(&owner, odd).await.refused(400);
    assert!(
        refused.contains("other_kind, any_other, owner or nobody"),
        "{refused}"
    );

    // An agent reads it on the issue, and is refused by the line that says so.
    let new = json!({ "title": "one", "team": "TST", "project": project });
    let new = json!({ "create": { "issue": new, "anyway": true } });
    let id = s.call(&owner, new).await.ok();
    let id = id.as_str().unwrap().to_owned();
    let view = s.call(&a, json!({ "view": { "id": id } })).await.ok();
    assert_eq!(
        view["who_checks"],
        json!({ "who": "owner", "from": "project", "set_for": "the project Website" })
    );
    s.call(&a, json!({ "claim": { "id": id } })).await.ok();
    let done = s.call(&a, json!({ "done": { "id": id, "text": "Built it." } }));
    assert_eq!(
        done.await.ok(),
        json!({ "needs_check": { "level": "owner" } })
    );
    let refused = s
        .call(&b, json!({ "claim": { "id": id } }))
        .await
        .refused(400);
    assert_eq!(
        refused,
        format!("Review pending. Only the owner can review {id} (set for the project Website).")
    );
    // The history has each change in words.
    let said = s.store.history(None, None, 50).unwrap();
    let about: Vec<&str> = said
        .iter()
        .filter(|one| one.what == "team.who_checks")
        .filter_map(|one| one.after.as_deref())
        .collect();
    assert_eq!(about, ["docs: Any other agent", "Website: Only me"]);
}
