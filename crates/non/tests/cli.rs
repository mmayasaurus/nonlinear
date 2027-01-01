//! What agents and scripts depend on.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::sync::Arc;
use std::time::{Duration, Instant};

use common::fake::{Answer, Seen, listen};
use common::{NOT_RUNNING, Server, Team, last, non, run};
use serde_json::{Value, json};
use tempfile::TempDir;

#[test]
fn identity_order() {
    let team = Team::new();
    let a = team.agent("agent-a");
    for name in ["agent-b", "agent-c"] {
        team.agent(name);
    }
    let inner = a.folder.join("inner");
    fs::create_dir(&inner).unwrap();
    let mut me = team.nobody().at(&inner);
    let is = |who: &common::Agent, words: &[&str], name: &str| {
        let me = who.ok(&[words, &["whoami"]].concat());
        assert_eq!(me["name"], name);
    };
    fs::write(a.folder.join(".fleet-agent"), team.real("agent-a\n")).unwrap();
    is(&me, &[], "agent-a");
    me = me.with("FLEET_AGENT", "agent-b");
    is(&me, &[], "agent-b");
    me = me.with("NONLINEAR_AGENT", "agent-c");
    is(&me, &[], "agent-c");
    is(&me, &["--agent", "agent-a"], "agent-a");
    is(&me, &["--agent=AGENT-B"], "agent-b");
    // Empty is not set.
    is(&me.with("NONLINEAR_AGENT", ""), &["--agent", ""], "agent-b");
}

#[test]
fn no_identity_reads_but_never_guesses() {
    let team = Team::new();
    let id = team.issue("Something to read");
    let nobody = team.nobody();
    assert!(nobody.does(&["list"]).contains("> Something to read\n"));
    assert!(
        nobody
            .does(&["view", &id])
            .contains("> Something to read\n")
    );
    let why = nobody.fails(1, &["claim", &id]);
    let mut lines = why.lines();
    assert_eq!(
        lines.next(),
        Some("Nonlinear couldn't identify your agent.")
    );
    for way in ["--agent", "NONLINEAR_AGENT", "FLEET_AGENT", ".fleet-agent"] {
        assert_eq!(why.matches(way).count(), 1, "{way}: {why}");
    }
    assert_eq!(nobody.ok(&["view", &id])["claim"], Value::Null);
}

#[test]
fn claim_exit_codes() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("One of them gets it");
    assert!(a.does(&["claim", &id]).starts_with("TST-1 is yours."));
    assert!(
        a.does(&["claim", "tst-1".replace("tst", "TST").as_str()])
            .contains("already")
    );
    let why = b.fails(2, &["claim", &id]);
    assert!(why.starts_with("\"agent-a\" has TST-1, claimed "), "{why}");
    let why = b.fails(1, &["claim", "TST-99"]);
    assert_eq!(why, "There is no issue TST-99.\n");
}

#[test]
fn several_claims_report_each_line_and_exit_2_if_any_is_refused() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    for title in ["The first", "The second", "The third"] {
        team.issue(title);
    }
    a.does(&["claim", "TST-2"]);
    let said = b.non(&["claim", "TST-1", "TST-2", "TST-99", "TST-3"]);
    assert_eq!(said.code, Some(2), "{said:?}");
    assert!(said.out.contains("TST-1 is yours.") && said.out.contains("TST-3 is yours."));
    assert!(said.err.contains("\"agent-a\" has TST-2,"), "{said:?}");
    assert!(said.err.contains("There is no issue TST-99."), "{said:?}");
    // Nobody stood in the way, but one of them doesn't exist.
    let said = b.non(&["claim", "TST-1", "TST-99"]);
    assert_eq!(said.code, Some(1), "{said:?}");
}

#[test]
fn the_server_being_closed_is_plain() {
    let dir = Server::start().stop();
    let home = dir.path().join("data");
    let mut commands = Vec::new();
    for words in [&["list"][..], &["--json", "list"]] {
        let mut command = non(&home, dir.path());
        command.args(words);
        commands.push(std::thread::spawn(move || {
            let since = Instant::now();
            (run(command, None), since.elapsed())
        }));
    }
    let said: Vec<_> = commands.into_iter().map(|c| c.join().unwrap()).collect();
    // How long it is at most is measured in `away.rs`, where starting a program
    // doesn't count.
    for (_, took) in &said {
        assert!(*took >= Duration::from_secs(5), "{took:?}");
    }
    let plain = &said[0].0;
    assert_eq!((plain.code, plain.out.as_str()), (Some(1), ""));
    assert_eq!(plain.err, NOT_RUNNING);
    let json = &said[1].0;
    assert_eq!((json.code, json.err.as_str()), (Some(1), ""));
    let error: Value = serde_json::from_str(&json.out).unwrap();
    let message = NOT_RUNNING.trim_end();
    assert_eq!(
        error,
        json!({
            "error": { "stand_down": null, "message": message, "detail": null },
            "notice": null,
        })
    );
}

#[test]
fn a_reply_lost_on_the_way_is_safe() {
    let server = Arc::new(Server::start());
    let team = Team::on(Arc::clone(&server));
    let a = team.agent("agent-a");
    // Something in between hands everything on, and loses the first answer.
    let real = server.file();
    let between = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let mut file = real.clone();
    file.port = between.local_addr().unwrap().port();
    let asked = Arc::default();
    let mut lost = false;
    listen(between, Arc::clone(&asked), move |seen| {
        let answer = handed_on(real.port, seen);
        if !seen.is_health() && !std::mem::replace(&mut lost, true) {
            return Answer::HangUp;
        }
        answer
    });
    common::fake::write_server_file(&server.home, &file);
    let out = a.does(&["create", "Only", "once"]);
    assert_eq!(out.lines().next(), Some("TST-1"));
    let calls: Vec<Value> = asked.lock().unwrap().iter().map(Seen::json).collect();
    let calls: Vec<&Value> = calls.iter().filter(|call| !call.is_null()).collect();
    assert_eq!(calls.len(), 2);
    assert_eq!(calls[0]["request_id"], calls[1]["request_id"]);
    let there = a.ok(&["list", "--limit", "0"]);
    assert_eq!(there.as_array().unwrap().len(), 1, "{there}");
}

/// Asks the server at a port the same, and gives back what it says.
fn handed_on(port: u16, seen: &Seen) -> Answer {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .proxy(None)
        .http_status_as_error(false)
        .build()
        .into();
    let (method, path) = seen.line.split_once(' ').unwrap();
    let at = format!("http://127.0.0.1:{port}{path}");
    let headers = seen
        .headers
        .iter()
        .filter(|(name, _)| !matches!(name.as_str(), "host" | "content-length"));
    let answer = match method {
        "GET" => {
            let request = agent.get(at);
            headers
                .fold(request, |r, (name, value)| r.header(name, value))
                .call()
        }
        _ => {
            let request = agent.post(at);
            headers
                .fold(request, |r, (name, value)| r.header(name, value))
                .send(&seen.body)
        }
    };
    let mut answer = answer.unwrap();
    let body = answer.body_mut().read_to_vec().unwrap();
    Answer::Json(
        answer.status().as_u16(),
        serde_json::from_slice(&body).unwrap(),
    )
}

#[test]
fn awkward_text_arrives_unchanged() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("Awkward");
    let bodies = || {
        let comments = a.ok(&["comments", &id]);
        let last = comments.as_array().unwrap().last().unwrap().clone();
        last["body"].as_str().unwrap().to_owned()
    };
    for text in [
        "-x",
        "$(date) `date` \\n %s",
        "\"double\" and 'single'",
        "one\ntwo\r\n\n\tthree  ",
        "é 日本語 👩\u{200d}💻",
        "say --json and --help",
    ] {
        a.does(&["comment", &id, text]);
        assert_eq!(bodies(), text);
    }
    a.does(&["comment", &id, "-x", "--nocapture", "$(date)", "  two  "]);
    assert_eq!(bodies(), "-x --nocapture $(date)   two  ");

    // 1 MB from standard input, with everything in it that a shell would touch.
    let piece = "-x $(date) \"quoted\" 'single' \\ é\r\n\n";
    let long = piece.repeat(1024 * 1024 / piece.len() + 1);
    let said = a.non_with(&["comment", &id, "-"], Some(long.as_bytes()));
    assert_eq!(said.code, Some(0), "{}", said.err);
    // The last line break isn't a part of it. The one before is.
    assert_eq!(bodies(), long.strip_suffix('\n').unwrap());
}

#[test]
fn a_project_named_after_an_issue_never_gets_its_message_by_mistake() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let b = team.agent("agent-b");
    let id = team.issue("One");
    let project = json!({ "team": "TST", "name": id });
    let number = team.owner(json!({ "owner": { "add_project": project } }));
    let why = a.fails(1, &["say", &id, "For the issue"]);
    assert!(why.contains("project:NUMBER"));
    a.does(&["say", &format!("project:{number}"), "For the project"]);
    let read = b.does(&["read", &format!("project:{number}")]);
    assert!(read.contains("For the project"));
    assert!(!read.contains("For the issue"));
}

#[test]
fn json_is_valid_for_every_command() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let file = a.folder.join("a file.txt");
    fs::write(&file, "what is in it").unwrap();
    let copy = a.folder.join("copy");
    let (file, copy) = (file.to_str().unwrap(), copy.to_str().unwrap());
    let mut done = std::collections::BTreeSet::new();
    let mut json = |who: &common::Agent, words: &[&str]| {
        let (code, value) = who.json(words);
        let keys: Vec<&String> = value.as_object().unwrap().keys().collect();
        // A search also says how much it found and how it looked, beside its hits.
        let beside: &[&str] = match words[0] {
            "search" => &[
                "by_words_only",
                "closest",
                "more_from",
                "progress",
                "reading_pdfs",
                "total",
            ],
            _ => &[],
        };
        let mut wanted = [&["notice", "ok"], beside].concat();
        wanted.sort_unstable();
        assert_eq!(keys, wanted, "{words:?}: {value}");
        assert_eq!(code, 0, "{words:?}: {value}");
        let name = match words {
            ["ask", second @ ("list" | "answered"), ..] => format!("ask {second}"),
            _ => words[0].to_owned(),
        };
        done.insert(name);
        value["ok"].clone()
    };
    json(&a, &["sign-on"]);
    assert_eq!(json(&a, &["whoami"])["name"], "agent-a");
    let id = json(&a, &["create", "A new thing", "--done-means", "It works"]);
    assert_eq!(id, "TST-1");
    json(&a, &["claim", "TST-1"]);
    let canvas = json(&a, &["canvas", "new", "TST-1", "Sketch"]).to_string();
    json(
        &a,
        &[
            "canvas",
            "draw",
            &canvas,
            "--seen",
            "0",
            r#"[{"type":"rectangle","x":1,"y":2,"label":"Box"}]"#,
        ],
    );
    assert_eq!(json(&a, &["canvas", &canvas])["canvas"]["change"], 1);
    let note = json(
        &a,
        &["note", "new", "--canvas", &canvas, "--thing", "1", "Here"],
    )
    .to_string();
    json(&a, &["note", &note, "Moved", "--did"]);
    assert_eq!(json(&a, &["notes", "--canvas", &canvas])[0]["state"], "did");
    let begun = std::process::Command::new("git")
        .args(["init", "-q"])
        .current_dir(&a.folder)
        .env("GIT_CONFIG_SYSTEM", "/dev/null")
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .status();
    assert!(begun.unwrap().success());
    let on_code = [
        "note",
        "new",
        "--issue",
        "TST-1",
        "--file",
        "a file.txt:1",
        "Why?",
    ];
    let on_code = json(&a, &on_code).to_string();
    json(&a, &["note", &on_code, "Because.", "--did"]);
    fs::write(file, "a new line\nwhat is in it").unwrap();
    let notes = a.does(&["notes", "--issue", "TST-1"]);
    let place = format!(
        "Code note {on_code} on TST-1, marked done: line 2\n> File: a file.txt\n\
         Code when the note was written\n{}\n> what is in it\n",
        nonlinear_wire::FROM_A_FILE
    );
    assert!(notes.contains(&place), "{notes}");
    fs::write(file, "what is in it").unwrap();
    let sketch = b.does(&["canvas", &canvas]);
    let warning = nonlinear_wire::by_an_agent("agent-a");
    for words in ["Box", "Here", "Moved"] {
        assert!(
            sketch.contains(&format!("{warning}\n> {words}")),
            "{sketch}"
        );
    }
    let conflict = b.non(&[
        "canvas",
        "draw",
        &canvas,
        "--seen",
        "0",
        r##"[{"remove":{"thing":"#1"}}]"##,
    ]);
    assert!(
        conflict.err.contains(&warning) && conflict.err.contains("Box"),
        "{}",
        conflict.err
    );
    json(&a, &["wait", &canvas, "--for", "0s"]);
    let events = json(&a, &["edit", "TST-1", "--priority", "2"]);
    assert_eq!(events.as_array().unwrap().len(), 1);
    json(&a, &["mine"]);
    json(&a, &["areas"]);
    assert_eq!(json(&a, &["projects"]), json!([]));
    json(&a, &["list"]);
    json(&a, &["comment", "TST-1", "Going on."]);
    let attached = json(&a, &["attach", "TST-1", file]);
    let number = attached["id"].to_string();
    json(&a, &["save", &number, "--to", copy]);
    json(
        &a,
        &[
            "prove", "TST-1", "It does.", "--line", "1", "--file", &number,
        ],
    );
    json(&a, &["handoff", "TST-1", "--tried", "This"]);
    json(&a, &["stuck", "TST-1", "Because"]);
    json(&a, &["stuck", "TST-1", "--clear"]);
    let ask = json(
        &a,
        &["ask", "TST-1", "Which?", "--choice", "One", "--pick", "One"],
    );
    json(&a, &["ask", "list"]);
    json(&a, &["ask", "answered", &ask.to_string(), "One"]);
    // A choice with what explains it below its first line. The pick names it by that line.
    let day = "A day\nThen they go by themselves.";
    let explained = json(
        &a,
        &[
            "ask",
            "TST-1",
            "For how long?",
            "--choice",
            day,
            "--choice",
            "Never",
            "--pick",
            "A day",
        ],
    );
    let open = json(&a, &["ask", "list"]);
    let mut asked = open.as_array().unwrap().iter();
    let asked = asked.rfind(|one| one["id"] == explained).unwrap();
    assert_eq!(asked["choices"], json!([day, "Never"]));
    assert_eq!(asked["pick"], "A day");
    json(&a, &["ask", "answered", &explained.to_string(), day]);
    let answered = json(&a, &["view", "TST-1"]);
    assert_eq!(answered["asks"][1]["answer"], "A day");
    json(&a, &["resolve", "TST-1", "Like this"]);
    json(&a, &["view", "TST-1"]);
    assert_eq!(
        json(&a, &["comments", "TST-1"]).as_array().unwrap().len(),
        2
    );
    json(&a, &["rooms"]);
    let saved = json(&a, &["say", "agent-b", "Take a look"]);
    let read = json(&b, &["read", "new"]);
    assert_eq!(read["said"][0]["id"], saved["id"]);
    assert_eq!(read["said"][0]["text"], "Take a look");
    json(&a, &["search", "Going"]);
    json(&a, &["brief", "TST-1"]);
    json(&a, &["learn", "A fact", "--source", "TST-1"]);
    let outcome = json(&a, &["done", "TST-1", "It is there"]);
    assert_eq!(outcome, json!({ "needs_check": { "level": "agent" } }));
    json(&b, &["sign-on"]);
    assert_eq!(json(&b, &["next"])[0]["why"], "check");
    json(&b, &["claim", "TST-1"]);
    assert_eq!(json(&b, &["check", "TST-1", "--pass", "I saw it"]), "done");
    team.issue("Another");
    json(&b, &["claim", "TST-2"]);
    json(&b, &["unclaim", "TST-2"]);
    json(&b, &["sign-off"]);
    let store = &team.server.store;
    let prefix = team.real("TST");
    let basics = store.basics(nonlinear_wire::CopyKind::Test).unwrap();
    let ours = basics
        .teams
        .iter()
        .find(|one| one.prefix == prefix)
        .unwrap();
    let status = ours
        .statuses
        .iter()
        .find(|one| one.kind == "triage")
        .unwrap();
    team.owner(json!({"edit":[{"what":{"status":status.id},
        "changes":[{"field":"hidden","from":true,"to":false}]}]}));
    let template = nonlinear_wire::IssueTemplate {
        name: "Bug".into(),
        team: Some(prefix),
        shape: nonlinear_wire::IssueShape {
            title: "No sound".into(),
            ..Default::default()
        },
        ..Default::default()
    };
    store
        .save_template(&nonlinear_core::testing::owner_ctx(), None, &template)
        .unwrap();
    assert_eq!(json(&a, &["templates", "--team", "TST"])[0]["name"], "Bug");
    let id = json(&a, &["create", "--template", "Bug"]);
    let queue = json(&a, &["triage", "--team", "TST"]);
    assert_eq!(queue["waiting"][0]["issue"]["id"], id);
    assert_eq!(queue["waiting"][0]["issue"]["title"], "No sound");
    assert_eq!(done.len(), 38, "{done:?}");

    // Refusals, wrong command lines and help are documents too.
    let error = |code: i32, stand_down: Value, words: &[&str]| {
        let (exit, value) = b.json(words);
        assert_eq!(exit, code, "{words:?}: {value}");
        let error = value["error"].as_object().unwrap();
        let keys: Vec<&String> = error.keys().collect();
        assert_eq!(keys, ["detail", "message", "stand_down"], "{value}");
        assert_eq!(error["stand_down"], stand_down, "{value}");
        assert!(!error["message"].as_str().unwrap().is_empty());
    };
    a.does(&["claim", "TST-2"]);
    error(2, json!("claimed"), &["claim", "TST-2"]);
    error(1, Value::Null, &["view", "TST-99"]);
    error(1, Value::Null, &["clam", "TST-2"]);
    error(1, Value::Null, &["done", "TST-2", "--help"]);
    assert!(b.ok(&["--help"]).as_str().unwrap().contains("Usage: non"));

    // For several claims there is a result for each.
    let (code, value) = b.json(&["claim", "TST-2", "TST-99", "TST-1"]);
    assert_eq!(code, 2, "{value}");
    let results = value["ok"].as_array().unwrap();
    assert_eq!(results.len(), 3);
    assert_eq!(results[0]["id"], "TST-2");
    assert_eq!(results[0]["error"]["stand_down"], "claimed");
    assert_eq!(results[1]["error"]["message"], "There is no issue TST-99.");
    assert_eq!(results[2]["error"]["message"], "TST-1 is already done.");
}

/// The 15 forms that agents and scripts have used for a long time, each as they
/// type it.
#[test]
fn the_old_verbs_still_work() {
    let team = Team::new();
    let a = team.agent("agent-a");
    for (number, title) in ["One", "Two", "Three"].iter().enumerate() {
        let area = if number == 0 {
            json!("voice")
        } else {
            Value::Null
        };
        team.issue_with(json!({ "title": title, "area": area }));
    }
    a.does(&["whoami"]);
    a.does(&["view", "TST-1"]);
    a.does(&["comments", "TST-1"]);
    let list = a.does(&["list", "--area", "voice", "--limit", "5"]);
    assert!(list.contains("TST-1") && !list.contains("TST-2"), "{list}");
    a.does(&["areas"]);
    a.does(&["claim", "TST-1"]);
    a.does(&["claim", "TST-1", "TST-2"]);
    let mine = a.does(&["list", "--mine"]);
    assert!(mine.contains("TST-2") && !mine.contains("TST-3"), "{mine}");
    a.does(&["unclaim", "TST-2"]);
    a.does(&["claim", "TST-2"]);
    a.does(&["unclaim", "TST-2", "not", "for", "me"]);
    a.does(&["mine"]);
    a.does(&["comment", "TST-1", "words", "without", "quotes"]);
    a.does(&["resolve", "TST-1", "it", "was", "this"]);
    a.does(&["done", "TST-1", "all", "of", "it"]);
    let comments = a.ok(&["comments", "TST-1"]);
    let bodies: Vec<&str> = comments
        .as_array()
        .unwrap()
        .iter()
        .map(|comment| comment["body"].as_str().unwrap())
        .collect();
    assert_eq!(bodies, ["words without quotes", "it was this", "all of it"]);

    let new = a.does(&[
        "create",
        "A bigger button",
        "--desc",
        "Too small",
        "--type",
        "bug",
        "--area",
        "voice",
        "--platform",
        "iPhone",
        "--priority",
        "2",
    ]);
    assert_eq!(new.lines().next(), Some("TST-4"));
    let issue = a.ok(&["view", "TST-4"]);
    assert_eq!(issue["title"], "A bigger button");
    assert_eq!(issue["description"], "Too small");
    assert_eq!(
        (&issue["type"], &issue["area"]),
        (&json!("bug"), &json!("voice"))
    );
    assert_eq!(issue["labels"], json!(["Platform › iPhone"]));
    assert_eq!(issue["priority"], 2);

    a.does(&["ask", "TST-4", "How big?"]);
    assert!(a.does(&["ask", "list"]).contains("> How big?\n"));
    a.does(&["ask", "answered", "TST-4", "Very", "big"]);
    assert_eq!(a.ok(&["view", "TST-4"])["asks"][0]["answer"], "Very big");
    a.does(&["ask", "TST-3", "Which color?"]);
    a.does(&["ask", "answered", "TST-3"]);
    assert_eq!(
        a.ok(&["view", "TST-3"])["asks"][0]["answer"],
        "Answered in chat"
    );
}

#[test]
fn an_answered_question_is_the_last_line() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("A question on it");
    let answered = |answer: &str| {
        let ask = a.ok(&["ask", &id, &format!("Before {answer}?")]);
        team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": answer } } }));
    };
    const LINE: &str = "Answered: TST-1. Run `non view TST-1`.";
    answered("one");
    // Not to somebody else.
    assert!(!b.does(&["areas"]).contains("Answered"));
    let out = a.does(&["whoami"]);
    assert_eq!(last(&out), LINE);
    assert!(out.ends_with('\n') && out.matches("Answered").count() == 1);
    // It was told, so it doesn't come again.
    stops(&a);
    // What it leads to has the answer.
    assert!(a.does(&["view", &id]).contains("> one\n"));

    // With a refusal it goes where that goes.
    answered("two");
    let err = a.fails(1, &["view", "TST-99"]);
    assert_eq!(
        err.lines().collect::<Vec<_>>(),
        ["There is no issue TST-99.", "", LINE]
    );
    stops(&a);

    answered("three");
    let (_, value) = a.json(&["areas"]);
    assert_eq!(value["notice"]["line"], LINE);
    stops(&a);
    assert_eq!(a.json(&["areas"]).1["notice"], Value::Null);
}

/// The owner moved the issue while the agent works on it. The old ID still works, so
/// nothing else would tell the agent.
#[test]
fn an_issue_with_another_id_is_the_last_line() {
    let team = Team::on(Arc::new(Server::start()));
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("It goes to another team");
    a.does(&["claim", &id]);
    team.owner(json!({ "owner": { "add_team": { "prefix": "OTH", "name": "Other" } } }));
    // Where it may work too, so it goes on.
    let both = json!({ "field": "teams", "from": ["TST"], "to": ["TST", "OTH"] });
    let who = json!({ "crew": a.ok(&["whoami"])["crew"] });
    team.owner(json!({ "edit": [{ "what": who, "changes": [both] }] }));
    team.owner(json!({ "owner": { "move_to_team": { "ids": [id], "team": "OTH", "had": { &id: team.shown(&id) } } } }));
    const LINE: &str = "TST-1 is OTH-1 now.";
    assert!(!b.does(&["areas"]).contains(LINE));
    let out = a.does(&["comment", &id, "Half of it is done."]);
    assert_eq!(last(&out), LINE);
    stops(&a);
    a.does(&["comment", "OTH-1", "The other half is done."]);
}

/// A notice that was read doesn't come again. The word that it was read has a second
/// to arrive, which can be too short on a Mac with a lot to do. Then it comes once more.
fn stops(agent: &common::Agent) {
    let again = |_: &i32| {
        let out = agent.does(&["whoami"]);
        out.contains("Answered") || out.contains(" now.")
    };
    let more = (0..10).take_while(again).count();
    assert!(more < 10, "it comes each time");
}

#[test]
fn create_refuses_a_duplicate_with_2_and_anyway_files_it() {
    let team = Team::new();
    let a = team.agent("agent-a");
    a.does(&["create", "The microphone stays on after a call"]);
    let why = a.fails(2, &["create", "Microphone stays on after the call"]);
    let there = "TST-1, whose status is To do:\n> The microphone stays on after a call\n";
    assert!(why.contains(there), "{why}");
    assert!(why.contains("--anyway"), "{why}");
    let there = a.ok(&["list", "--team", "TST"]);
    assert_eq!(there.as_array().unwrap().len(), 1, "{there}");
    let out = a.does(&["create", "Microphone stays on after the call", "--anyway"]);
    assert_eq!(out.lines().next(), Some("TST-2"));
}

#[test]
fn colors_and_control_characters_in_titles_are_not_printed() {
    let team = Team::new();
    let a = team.agent("agent-a");
    // A title can't have them, and what else is in an issue can.
    let odd = "\u{1b}[31mred\u{7}\u{1b}]0;window\u{7}\rover \u{202e}back\u{200b}";
    let id = team.issue_with(json!({ "title": "Plain", "description": odd, "outside": true }));
    let canvas = a.ok(&["canvas", "new", &id, "Drawing"]).to_string();
    a.does(&["note", "new", "--canvas", &canvas, "Here"]);
    assert!(
        a.does(&["notes", "--canvas", &canvas])
            .contains("Written by someone outside")
    );
    a.does(&["comment", &id, odd]);
    a.does(&["claim", &id]);
    a.does(&["stuck", &id, odd]);
    a.does(&["handoff", &id, "--tried", odd]);
    a.does(&["ask", &id, odd]);
    for words in [
        &["view", &id][..],
        &["comments", &id],
        &["brief", &id],
        &["ask", "list"],
        &["search", "red"],
        &["list"],
        &["mine"],
    ] {
        let out = a.does(words);
        let hidden = |c: char| c.is_control() && c != '\n' || "\u{202e}\u{200b}".contains(c);
        assert!(!out.contains(hidden), "{words:?}: {out:?}");
    }
    let view = a.does(&["view", &id]);
    // The break in the middle of the text makes a line of its own.
    assert!(view.contains("> \u{fffd}[31mred\u{fffd}\u{fffd}]0;window\u{fffd}\n> over"));
    // In JSON nothing is lost, and nothing is hidden either.
    let json = a.non(&["--json", "view", &id]);
    assert!(json.out.contains(r"\u001b[31mred\u0007") && json.out.contains(r"\u202eback\u200b"));
    assert!(!json.out.contains(|c: char| c.is_control() && c != '\n'));
    assert_eq!(a.ok(&["view", &id])["description"], odd);
}

#[test]
fn it_is_never_said_who_somebody_is_by_a_file_further_up() {
    // The bench sees to it that no test can get at such a file. Here is the proof.
    let dir = TempDir::new().unwrap();
    let server = Server::on(dir);
    let above = server.folder("x");
    let empty = above.ancestors().nth(2).unwrap().join(".fleet-agent");
    assert_eq!(fs::read_to_string(empty).unwrap(), "");
}

#[test]
fn create_from_a_list_warns_when_the_number_of_ids_is_wrong() {
    let team = Team::on(Arc::new(Server::start()));
    let a = team.agent("agent-a");
    for ids in [json!(["TST-1"]), json!(["TST-1", "TST-2", "TST-3"])] {
        let sent = ids.clone();
        let _fake = common::fake::Fake::on(&team.server.home, move |_| Answer::ok(sent.clone()));
        let made = a.non_with(&["create", "--from", "-"], Some(b"- First\n- Second"));
        assert_eq!(made.code, Some(0), "{made:?}");
        assert!(made.out.contains("wrong number of issue IDs"), "{made:?}");
        assert!(made.out.contains("non list"), "{made:?}");
        assert!(!made.out.contains("TST-1"), "{made:?}");
        let words = ["--json", "create", "--from", "-"];
        let made = a.non_with(&words, Some(b"- First\n- Second"));
        let came: Value = serde_json::from_str(&made.out).unwrap();
        assert_eq!(came["ok"], ids);
    }
}

#[test]
fn create_from_a_list_says_what_it_took_as_a_heading() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let form = nonlinear_wire::IssueTemplate {
        // The other tests here use the same server.
        team: Some(team.real("TST")),
        name: "Bug".into(),
        shape: nonlinear_wire::IssueShape {
            default_for: nonlinear_wire::DefaultFor::Agents,
            ..Default::default()
        },
        ..Default::default()
    };
    let owner = nonlinear_core::testing::owner_ctx();
    team.server
        .store
        .save_template(&owner, None, &form)
        .unwrap();
    let list = b"Fix login\n- Fix logout\n- Fix signup";
    let made = a.non_with(&["create", "--from", "-"], Some(list));
    assert_eq!(made.code, Some(0), "{made:?}");
    assert!(
        made.out.contains("Filed 2 issues.") && made.out.contains("Used template #"),
        "{made:?}"
    );
    assert!(
        made.out.contains("Taken as a heading:\n> Fix login"),
        "{made:?}"
    );
    assert_eq!(a.ok(&["view", "TST-1"])["description"], "Fix login");
}

#[test]
fn create_from_a_pipe_names_parts_and_refuses_the_whole_list_on_a_duplicate() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let parent = team.issue("Whole");
    team.issue("Already filed");
    let words = ["create", "--from", "-", "--outside", "--parent", &parent];
    let list = b"- First\n  - [x] Skip\n    - Part\n- Already filed";
    let refusal = a.non_with(&words, Some(list));
    assert_eq!(refusal.code, Some(2), "{refusal:?}");
    assert!(refusal.err.contains("TST-2") && refusal.err.contains("--anyway"));
    let made = a.non_with(&[&words[..], &["--anyway"]].concat(), Some(list));
    assert_eq!(made.code, Some(0), "{made:?}");
    assert!(
        made.out.contains("TST-3")
            && made.out.contains("> First")
            && made.out.contains("\n  TST-4")
            && made.out.contains("\n>   Part")
            && made.out.contains("TST-5")
            && !made.out.contains("Skip"),
        "{made:?}"
    );
    assert!(made.out.contains("Written by someone outside"));
    assert_eq!(a.ok(&["view", "TST-3"])["parent"], parent);
    let child = a.ok(&["view", "TST-4"]);
    assert_eq!(child["parent"], "TST-3");
    assert_eq!(child["outside"], true);
    for empty in [" ", "- [x] Done"] {
        assert_eq!(a.non_with(&words, Some(empty.as_bytes())).code, Some(1));
    }
}
