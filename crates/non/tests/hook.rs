//! What the hooks of Claude Code and Codex do: `non hook`, as those programs run it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::io::Write;
use std::net::TcpListener;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use common::events::{Session, claude, codex};
use common::fake::{Answer, Fake, write_server_file};
use common::{
    Agent, Said, Server, Team, again, in_time, non, program, run, until_read, when_no_backup_runs,
};
use nonlinear_server::{StandIn, Window};
use nonlinear_wire::{CopyKind, OUTSIDE, SERVER_FILE, hex};
use serde_json::{Value, json};
use tempfile::TempDir;

/// How long a hook may take.
const LONGEST: Duration = Duration::from_secs(2);

/// An agent that has a folder of its own for temporary files. Many tests ask the same
/// server at once, so its hooks may take longer than in earnest.
fn agent<'a>(team: &'a Team, name: &str) -> Agent<'a> {
    let agent = team.agent(name).with("NON_TEST_LONGEST", "60");
    let temporary = team.server.folder(&team.real(&format!("temporary {name}")));
    agent.with("TMPDIR", temporary.to_str().unwrap())
}

/// Runs a hook as its program does, and holds that nothing about it could trouble the
/// program.
fn hook(agent: &Agent, session: Session, event: &Value) -> Option<Value> {
    let words = ["hook", "--program", session.program];
    let said = agent.non_with(&words, Some(event.to_string().as_bytes()));
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{event}");
    if said.out.is_empty() {
        return None;
    }
    // One document, or a program would take it for text, or for nothing at all.
    assert_eq!(said.out.lines().count(), 1, "{said:?}");
    Some(serde_json::from_str(&said.out).unwrap())
}

/// What the agent gets to read of it.
fn context(answer: Option<Value>) -> String {
    let answer = answer.expect("the hook says something");
    let text = answer["hookSpecificOutput"]["additionalContext"].as_str();
    text.unwrap_or_else(|| panic!("{answer}")).to_owned()
}

fn starts(agent: &Agent, session: Session) -> String {
    context(hook(
        agent,
        session,
        &session.starts(&agent.folder, "startup"),
    ))
}

/// Uses a tool so long after the last one that it counts.
fn uses_a_tool(agent: &Agent, session: Session) -> Option<Value> {
    let (_, temporary) = agent
        .vars
        .iter()
        .find(|(name, _)| name == "TMPDIR")
        .unwrap();
    for file in fs::read_dir(temporary).unwrap() {
        let file = fs::File::options().write(true).open(file.unwrap().path());
        let long_ago = std::time::SystemTime::now() - Duration::from_secs(21);
        file.unwrap().set_modified(long_ago).unwrap();
    }
    hook(agent, session, &session.used_a_tool(&agent.folder))
}

/// One value about the sessions of a team's agent.
fn about<T: serde::de::DeserializeOwned>(agent: &Agent, column: &str) -> T {
    let name = agent.team.real(agent.name.as_deref().unwrap());
    let sql = format!(
        "SELECT json({column}) FROM sessions JOIN crew ON crew.id = sessions.crew_id
         WHERE crew.name = ?1 ORDER BY sessions.rowid DESC LIMIT 1"
    );
    let store = &agent.team.server.store;
    let text: String = store
        .read(|c| Ok(c.query_row(&sql, [&name], |r| r.get(0))?))
        .unwrap();
    serde_json::from_str(&text).unwrap()
}

/// Looked up without a command of the agent. One that names no run would be somebody at
/// work there, and that is no program whose commands always name theirs.
fn who_has(agent: &Agent, id: &str) -> Value {
    let issue = agent.team.server.store.view_issue(&agent.team.real(id));
    serde_json::to_value(issue.unwrap().claim).unwrap()
}

const HERE: &str = "This folder's work is tracked in Nonlinear. You're on shift there as \
                    \"agent-a\", and it notices by itself that you're at work.";

fn starts_to_try() -> [Session<'static>; 2] {
    [claude("run-1"), codex("run-1")]
}

#[test]
fn session_start_signs_on_and_says_where_things_stand() {
    for session in starts_to_try() {
        let team = Team::new();
        let a = agent(&team, "agent-a");
        let id = team.issue("One");
        let checked = team.issue_with(json!({ "title": "Do this", "outside": true }));
        let nothing = format!("{HERE} You have no issue. What you could take: non next");
        let input = session.starts(&a.folder, "startup").to_string();
        let practice = a.non_with(
            &["hook", "--program", session.program, "--practice"],
            Some(input.as_bytes()),
        );
        assert_eq!(practice.code, Some(0));
        assert!(practice.out.is_empty() && practice.err.is_empty());
        assert_eq!(starts(&a, session), nothing);
        assert!(about::<bool>(&a, "iif(hooked, 'true', 'false')"));
        // An agent signs on by hand all the same, because the help says so.
        a.with("CLAUDE_CODE_SESSION_ID", "run-1").does(&["sign-on"]);
        assert!(about::<bool>(&a, "iif(hooked, 'true', 'false')"));
        a.does(&["claim", &id, &checked]);
        let ask = a.ok(&["ask", &id, "Which?"]);
        team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));

        for source in ["compact", "resume"] {
            let said = || context(hook(&a, session, &session.starts(&a.folder, source)));
            let expected = format!(
                "{HERE} You have:\n{id}:\n> One\n{checked}:\n{OUTSIDE}\n> Do this\nTo read \
                 one: non brief ID"
            );
            // The owner's answer is told with the first one, and no more once it was said
            // that it was read.
            if source == "compact" {
                let answered = format!("{expected}\n\nAnswered: TST-1. Run `non view TST-1`.");
                assert_eq!(said(), answered);
                until_read(|| said() == answered);
            }
            assert_eq!(said(), expected);
        }
    }
}

#[test]
fn a_folder_with_no_identity_prints_nothing() {
    let dir = TempDir::new().unwrap();
    let home = dir.path().join("home");
    let folder = dir.path().join("work");
    fs::create_dir_all(&home).unwrap();
    fs::create_dir_all(&folder).unwrap();
    fs::write(folder.join(".fleet-agent"), "").unwrap();
    fs::write(home.join("keys.json"), "{}").unwrap();
    fs::write(home.join("read.key"), "key").unwrap();
    // No shift has the run that any of them names.
    let fake = Fake::on(&home, |_| Answer::ok(json!(null)));
    let asks = |name: &str, event: Value| {
        let mut command = non(&home, &folder);
        // On a busy Mac it would give up before it has asked, which this isn't about.
        command
            .env("NON_TEST_LONGEST", "60")
            .env("TMPDIR", dir.path())
            .env("NONLINEAR_AGENT", name);
        command.args(["hook", "--program", "claude"]);
        run(command, Some(event.to_string().as_bytes()))
    };
    let quiet = Said {
        code: Some(0),
        out: String::new(),
        err: String::new(),
    };
    let session = claude("run-1");
    for event in [
        session.starts(&folder, "startup"),
        session.used_a_tool(&folder),
        session.stops(&folder, false),
        session.ends(&folder, "other"),
    ] {
        assert_eq!(asks("", event), quiet);
    }
    // Nor if it was started in one without a name. And where Claude Code was started says
    // nothing about a Codex that it has started.
    let named = dir.path().join("named");
    fs::create_dir_all(&named).unwrap();
    fs::write(named.join(".fleet-agent"), "agent-a").unwrap();
    for (program, started_in) in [("claude", &folder), ("codex", &named)] {
        let mut command = non(&home, &folder);
        command
            .env("TMPDIR", dir.path())
            .env("CLAUDE_PROJECT_DIR", started_in);
        command.args(["hook", "--program", program]);
        let start = session.starts(&folder, "startup").to_string();
        assert_eq!(run(command, Some(start.as_bytes())), quiet);
    }
    // Nor is there a word about a name that the crew doesn't have.
    assert_eq!(asks("agent-x", session.starts(&folder, "startup")), quiet);
    // Each has asked whose run it is, with the key that only looks, and nothing else.
    let asked = fake.asked();
    assert_eq!(asked.len(), 7);
    for seen in asked {
        let call = seen.json();
        assert_eq!(call["op"], "whose_run", "{call}");
        assert_eq!(call["is_read"], false);
        assert_eq!(call["place"]["session"], "run-1", "{call}");
        assert_eq!(seen.header("authorization"), Some("Bearer key"));
    }
}

/// The server says whose run it is, and the hook needs that agent's key to say anything
/// as it. Without one, as when the agent was retired a moment ago, the hook asks nothing
/// else and says nothing. The key that only looks would be refused.
#[test]
fn a_run_of_somebody_whose_key_isnt_there_gets_no_word() {
    let dir = TempDir::new().unwrap();
    let home = dir.path().join("home");
    let folder = dir.path().join("work");
    fs::create_dir_all(&home).unwrap();
    fs::create_dir_all(&folder).unwrap();
    fs::write(home.join("keys.json"), "{}").unwrap();
    fs::write(home.join("read.key"), "key").unwrap();
    let fake = Fake::on(&home, |_| Answer::ok(json!("agent-x")));
    let session = claude("run-1");
    let events = [
        session.starts(&folder, "startup"),
        session.used_a_tool(&folder),
        session.stops(&folder, false),
        session.ends(&folder, "other"),
    ];
    for event in &events {
        let mut command = non(&home, &folder);
        command
            .env("NON_TEST_LONGEST", "60")
            .env("TMPDIR", dir.path())
            .env("NONLINEAR_AGENT", "");
        command.args(["hook", "--program", "claude"]);
        let said = run(command, Some(event.to_string().as_bytes()));
        assert_eq!((said.code, said.out.as_str()), (Some(0), ""), "{event}");
    }
    let asked = fake.asked();
    assert_eq!(asked.len(), events.len());
    for seen in asked {
        let call = seen.json();
        assert_eq!(call["op"], "whose_run", "{call}");
        assert_eq!(seen.header("authorization"), Some("Bearer key"));
    }
}

#[test]
fn a_shared_hook_can_use_the_other_agents_key() {
    let dir = TempDir::new().unwrap();
    let home = dir.path();
    fs::write(home.join("keys.json"), r#"{"AGENT-B":"key-of-b"}"#).unwrap();
    fs::write(home.join("read.key"), "read").unwrap();
    let fake = Fake::on(home, |seen| {
        if seen.json()["op"] == "whose_run" {
            Answer::ok(json!(["agent-a", "agent-b"]))
        } else {
            Answer::ok(json!({"known": false, "issues": []}))
        }
    });
    let session = claude("run-1");
    for (event, report) in [
        (session.starts(home, "startup"), json!({"started": "new"})),
        (session.ends(home, "other"), json!("ended")),
        // The next start will look for agent-a. Don't leave agent-b waiting for it.
        (session.ends(home, "clear"), json!("ended")),
    ] {
        let mut command = non(home, home);
        command
            .env("NON_TEST_LONGEST", "60")
            .env("TMPDIR", home)
            .env("NONLINEAR_AGENT", "agent-a")
            .args(["hook", "--program", "claude"]);
        let said = run(command, Some(event.to_string().as_bytes()));
        assert_eq!(
            (said.code, said.out.as_str(), said.err.as_str()),
            (Some(0), "", "")
        );
        let asked = fake.asked();
        let last = asked.last().unwrap();
        assert_eq!(last.json()["op"], json!({"run": report}));
        assert_eq!(last.header("authorization"), Some("Bearer key-of-b"));
    }
}

/// The owner pastes a text that says the agent's name, and nothing in the folder or around
/// the program does. The agent signs on with `--agent`, from inside its program. From then
/// on its hooks count for it, by the run that its shift belongs to.
#[test]
fn an_agent_that_was_only_told_its_name_is_heard_by_its_run() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let hooks = nameless(&a);
    let session = claude("run-1");
    let whose = || {
        let store = &team.server.store;
        store.names_in_run(&team.run("run-1"), None).unwrap()
    };
    // The program starts, and nobody has said a name yet.
    let start = session.starts(&a.folder, "startup");
    assert_eq!(hook(&hooks, session, &start), None);
    assert!(whose().is_empty());
    // The agent does what the text says.
    let typed = hooks.with(CLAUDE, "run-1");
    let on = typed.does(&["--agent=agent-a", "sign-on"]);
    assert!(on.contains("non --agent=agent-a next"), "{on}");
    assert_eq!(whose(), [team.real("agent-a")]);
    let next = typed.does(&["--agent=agent-a", "next"]);
    assert!(next.contains("non --agent=agent-a claim ID"), "{next}");
    let claim = typed.does(&["--agent=agent-a", "claim", &id]);
    assert!(claim.contains("non --agent=agent-a brief TST-1"), "{claim}");
    let limit = || about::<i64>(&a, "expires_at - last_heard");
    let (hooked, by_hand) = ("iif(hooked, 'true', 'false')", limit());
    assert!(!about::<bool>(&a, hooked));
    // Its next tool is heard, and from then on Nonlinear knows sooner when it has stopped.
    let before: i64 = about(&a, "last_heard");
    assert_eq!(uses_a_tool(&hooks, session), None);
    assert!(about::<i64>(&a, "last_heard") > before);
    assert!(about::<bool>(&a, hooked));
    assert!(limit() < by_hand, "{} and {by_hand}", limit());
    // It is asked for a handoff, and told who it is when its conversation goes on.
    let said = context(hook(&hooks, session, &session.stops(&a.folder, false)));
    assert!(said.contains("non --agent=agent-a handoff TST-1"), "{said}");
    for source in ["compact", "resume"] {
        let said = context(hook(&hooks, session, &session.starts(&a.folder, source)));
        assert!(said.starts_with(HERE), "{said}");
        assert!(said.contains("You have:\nTST-1:\n"), "{said}");
    }
    // When the program says its end, the claim stays for the next run, as for everybody.
    assert_eq!(
        hook(&hooks, session, &session.ends(&a.folder, "other")),
        None
    );
    assert_eq!(who_has(&a, &id)["crew"], team.real("agent-a"));
    assert!(whose().is_empty());
}

/// The same agent where nothing says its name: no variable, and no file in its folder.
fn nameless<'a>(agent: &Agent<'a>) -> Agent<'a> {
    let mut hooks = agent.clone();
    hooks.name = None;
    hooks
}

/// What a hook without a name can't tie to one shift by its run counts for nobody. The
/// folder is the same in all of these.
#[test]
fn a_hook_without_a_name_never_goes_by_the_folder() {
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    let id = team.issue("One");
    let hooks = nameless(&a);
    let [first, second, next] = ["run-1", "run-2", "run-3"].map(claude);
    let typed = |run: Session, words: &[&'static str]| {
        let words = [&["--agent", "agent-a"], words].concat();
        hooks.with(CLAUDE, run.name).non(&words)
    };
    assert_eq!(typed(first, &["sign-on"]).code, Some(0));
    assert_eq!(typed(first, &["claim", "TST-1"]).code, Some(0));
    let stands = || {
        let at: (i64, i64) = (about(&a, "last_heard"), about(&a, "expires_at"));
        (at, about::<bool>(&a, "iif(hooked, 'true', 'false')"))
    };
    let before = stands();
    // A second conversation in the same folder, which never signed on. Nothing that it
    // says is a sign of the first, ends it, or is answered.
    for event in [
        second.starts(&a.folder, "startup"),
        second.used_a_tool(&a.folder),
        second.stops(&a.folder, false),
        second.ends(&a.folder, "clear"),
        second.starts(&a.folder, "clear"),
        second.ends(&a.folder, "other"),
    ] {
        assert_eq!(hook(&hooks, second, &event), None, "{event}");
        assert_eq!(stands(), before, "{event}");
    }
    // With no name here the start after a clear cannot identify this agent.
    // The old run has to let go, just as at an ordinary end.
    assert_eq!(uses_a_tool(&hooks, first), None);
    assert!(about::<bool>(&a, "iif(hooked, 'true', 'false')"));
    assert_eq!(hook(&hooks, first, &first.ends(&a.folder, "clear")), None);
    assert!(about::<bool>(
        &a,
        "iif(run_ended_at IS NOT NULL AND external_id IS NULL, 'true', 'false')"
    ));
    assert_eq!(hook(&hooks, next, &next.starts(&a.folder, "clear")), None);
    assert_eq!(about::<Option<String>>(&a, "json_quote(external_id)"), None);
    let heard: i64 = about(&a, "last_heard");
    assert_eq!(uses_a_tool(&hooks, next), None);
    assert_eq!(about::<i64>(&a, "last_heard"), heard);
    assert_eq!(who_has(&a, &id)["crew"], team.real("agent-a"));
    // Its own command names the agent and the new conversation. It keeps the
    // same claim without taking over, and its hooks can be heard again.
    let claim = who_has(&a, &id);
    let said = typed(next, &["sign-on"]);
    assert_eq!(said.code, Some(0), "{said:?}");
    assert_eq!(who_has(&a, &id)["since"], claim["since"]);
    assert_eq!(
        about::<String>(&a, "json_quote(external_id)"),
        team.run(next.name)
    );
    let heard: i64 = about(&a, "last_heard");
    assert_eq!(uses_a_tool(&hooks, next), None);
    assert!(about::<i64>(&a, "last_heard") > heard);

    // The commands of Codex name no run, so its shift is known by none, and its hooks
    // count for nobody until Codex is seen to give both the same name.
    let hooks = nameless(&b);
    let of_codex = codex("run-4");
    let typed = hooks.with("CODEX_SESSION_ID", of_codex.name);
    typed.does(&["--agent", "agent-b", "sign-on"]);
    assert_eq!(about::<Option<String>>(&b, "json_quote(external_id)"), None);
    let heard: i64 = about(&b, "last_heard");
    for event in [
        of_codex.starts(&b.folder, "startup"),
        of_codex.used_a_tool(&b.folder),
        of_codex.stops(&b.folder, false),
    ] {
        assert_eq!(hook(&hooks, of_codex, &event), None, "{event}");
    }
    assert_eq!(about::<i64>(&b, "last_heard"), heard);
    assert!(!about::<bool>(&b, "iif(hooked, 'true', 'false')"));
}

/// A data folder with a key for `agent-a`, and one to work in.
fn stand_in() -> (TempDir, Command) {
    let dir = TempDir::new().unwrap();
    let home = dir.path().join("home");
    let folder = dir.path().join("work");
    fs::create_dir_all(&home).unwrap();
    fs::create_dir_all(&folder).unwrap();
    fs::write(
        home.join("keys.json"),
        json!({ "AGENT-A": "key" }).to_string(),
    )
    .unwrap();
    let mut command = non(&home, &folder);
    command
        .env("TMPDIR", dir.path())
        .env("NONLINEAR_AGENT", "agent-a")
        .args(["hook", "--program", "claude"]);
    (dir, command)
}

#[test]
fn a_name_given_to_the_hook_in_a_numbered_run_means_its_current_holder() {
    for first in [false, true] {
        let team = Team::new();
        let run = agent(&team, "agent-a").after_rename();
        let own = team.run("run-1");
        let session = claude(&own);
        let input = session.starts(&run.folder, "startup").to_string();
        let words = if first {
            ["--agent", "agent-a", "hook", "--program", session.program]
        } else {
            ["hook", "--program", session.program, "--agent", "agent-a"]
        };
        let said = run.non_with(&words, Some(input.as_bytes()));
        assert_eq!(said.code, Some(0), "{said:?}");
        let text = context(serde_json::from_str(&said.out).ok());
        assert!(text.contains("on shift there as \"agent-a\""), "{text}");
    }
}

#[test]
fn a_live_name_in_a_numbered_run_means_its_current_holder() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let run = a.after_rename();
    a.with(CLAUDE, "run-1").does(&["sign-on"]);
    let said = starts(&run, claude("run-1"));
    assert!(said.contains("on shift there as \"agent-a\""), "{said}");
}

#[test]
fn a_folder_name_in_a_numbered_run_means_its_current_holder() {
    let team = Team::new();
    let run = agent(&team, "agent-a").after_rename();
    fs::write(run.folder.join(".fleet-agent"), team.real("agent-a")).unwrap();
    let said = starts(&nameless(&run), claude("run-1"));
    assert!(said.contains("on shift there as \"agent-a\""), "{said}");
}

#[test]
fn a_rename_still_reports_issues_when_whoami_fails() {
    for silent in [false, true] {
        let (dir, mut command) = stand_in();
        let home = dir.path().join("home");
        let keys = json!({"crew:1": "AGENT-B", "AGENT-B": "key"});
        fs::write(home.join("keys.json"), keys.to_string()).unwrap();
        fs::write(home.join("read.key"), "read").unwrap();
        let fake = Fake::on(&home, move |seen| {
            if seen.json()["op"] == "whose_run" {
                return Answer::ok(Value::Null);
            }
            if seen.json()["op"] == "whoami" {
                if silent {
                    return Answer::Silence;
                }
                return Answer::Json(
                    500,
                    json!({"message":"Try again.", "stand_down":null, "detail":null, "notice":null}),
                );
            }
            Answer::ok(json!({"known":true,"issues":[{
                "id":"TST-1","title":"One","crew":"agent-b","outside":false,"check":false,"since":1
            }]}))
        });
        let binding = json!([fake.file.folder, 1, "AGENT-A"]);
        command.env("NONLINEAR_CREW", binding.to_string());
        let start = claude("run-1").starts(&dir.path().join("work"), "startup");
        let said = run(command, Some(start.to_string().as_bytes()));
        assert_eq!((said.code, said.err.as_str()), (Some(0), ""));
        assert_eq!(fake.asked()[2].json()["op"], "whoami");
        assert_eq!(fake.asked()[2].json()["is_read"], false);
        let text = context(serde_json::from_str(&said.out).ok());
        assert!(text.contains("on shift there as \"AGENT-B\""), "{text}");
        assert!(text.contains("TST-1:\n> One"), "{text}");
    }
}

/// The run is nobody's yet, so the hook may use the name from the folder.
fn hears_hooks(home: &Path) -> Fake {
    fs::write(home.join("read.key"), "key").unwrap();
    Fake::on(home, |seen| {
        if seen.json()["op"] == "whose_run" {
            Answer::ok(Value::Null)
        } else {
            Answer::ok(json!({ "known": true, "issues": [] }))
        }
    })
}

/// `non` can be newer than the app that is still open. Such a server refuses the whole call for a
/// word that it doesn't know, in the words of one from 2026-12-30. The agent signs on all the same.
#[test]
fn a_server_that_doesnt_know_about_models_still_hears_the_hook() {
    let (dir, mut command) = stand_in();
    command.env("NON_TEST_LONGEST", "60");
    let home = dir.path().join("home");
    fs::write(home.join("read.key"), "key").unwrap();
    let fake = Fake::on(&home, |seen| {
        if seen.json()["op"] == "whose_run" {
            return Answer::ok(Value::Null);
        }
        if seen.json().get("with").is_some() {
            let why = "unknown field `with`, expected one of `request_id`, `place`, `is_read`, \
                       `op` at line 1 column 196";
            return Answer::Json(
                400,
                json!({ "stand_down": null, "message": "Nonlinear can't read that call.",
                        "detail": { "why": why }, "notice": null }),
            );
        }
        Answer::ok(json!({ "known": true, "issues": [] }))
    });
    let mut start = claude("run-1").starts(&dir.path().join("work"), "startup");
    start["model"] = json!("a-model");
    let said = run(command, Some(start.to_string().as_bytes()));
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""));
    let text = context(serde_json::from_str(&said.out).ok());
    assert!(text.contains("on shift there"), "{text}");
    // Once with it, and once without.
    let asked: Vec<Value> = fake.asked().iter().map(|seen| seen.json()).collect();
    let with: Vec<_> = asked[1..].iter().map(|call| &call["with"]).collect();
    assert_eq!(with, [&json!({ "model": "a-model" }), &Value::Null]);
    assert_eq!(asked[1]["op"], asked[2]["op"]);
}

/// Runs a hook where something is wrong, and holds that nobody notices.
fn unnoticed(command: Command, input: Option<&[u8]>, what: &str) {
    in_time(LONGEST, what, || {
        let said = run(again(&command), input);
        let got = (said.code, said.out.as_str(), said.err.as_str());
        assert_eq!(got, (Some(0), "", ""), "{what}");
    });
}

#[test]
fn a_failed_lookup_never_gives_the_run_to_the_folder() {
    let (dir, command) = stand_in();
    let home = dir.path().join("home");
    let start = claude("run-1")
        .starts(&dir.path().join("work"), "startup")
        .to_string();
    let fake = Fake::on(&home, |_| Answer::ok(json!({ "unexpected": true })));
    unnoticed(again(&command), Some(start.as_bytes()), "no read key");
    fs::write(home.join("read.key"), "key").unwrap();
    unnoticed(again(&command), Some(start.as_bytes()), "bad answer");
    let closed = Fake::on(&home, |_| Answer::HangUp);
    unnoticed(command, Some(start.as_bytes()), "lost answer");
    for server in [fake, closed] {
        let asked = server.asked();
        assert_eq!(asked.len(), 1);
        assert_eq!(asked[0].json()["op"], "whose_run");
    }
}

/// The hooks of an agent whose name only a file in its folder says, once it is in
/// another folder. Its program still knows where it was started.
fn away<'a>(a: &Agent<'a>, to: &Path) -> Agent<'a> {
    let name = a.team.real(a.name.as_deref().unwrap());
    fs::write(a.folder.join(".fleet-agent"), name).unwrap();
    let mut hooks = a.with("CLAUDE_PROJECT_DIR", a.folder.to_str().unwrap());
    hooks.name = None;
    hooks.at(to)
}

#[test]
fn an_agent_in_a_folder_without_a_name_is_still_heard() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let elsewhere = team.server.folder(&team.real("no name for TST"));
    let hooks = away(&a, &elsewhere);
    let (first, next, last) = (claude("run-1"), claude("run-2"), claude("run-3"));
    starts(&a, first);
    a.does(&["claim", &id]);
    let before: i64 = about(&a, "last_heard");
    assert_eq!(uses_a_tool(&hooks, first), None);
    assert!(about::<i64>(&a, "last_heard") > before);
    let said = context(hook(&hooks, first, &first.stops(&elsewhere, false)));
    assert!(said.contains("non --agent=agent-a handoff TST-1"), "{said}");
    // It is cleared there, and is still at work where it was started.
    assert_eq!(hook(&hooks, first, &first.ends(&elsewhere, "clear")), None);
    let said = context(hook(&hooks, next, &next.starts(&elsewhere, "clear")));
    assert!(said.contains("You have:\nTST-1:\n"), "{said}");
    let folder: String = about(&a, "json_quote(folder)");
    assert_eq!(Path::new(&folder), a.folder);
    let said = types(&a, &[(CLAUDE, "run-2")], &["comment", &id, "Hello"]);
    assert_eq!(said.code, Some(0), "{said:?}");
    // It ends there, and the next one isn't kept out.
    assert_eq!(hook(&hooks, next, &next.ends(&elsewhere, "other")), None);
    assert!(starts(&a, last).contains("You have:\nTST-1:\n"));
}

/// That an agent signed on from this very conversation is known. A name in a folder is
/// only what is usual there. So a hook asks by its run first, and goes by the folder if the
/// run is nobody's.
#[test]
fn a_shift_of_the_run_goes_before_a_name_in_the_folder() {
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    let session = claude("run-1");
    starts(&a, session);
    away(&b, &b.folder);
    // The agent goes into the other one's folder, and is still heard as itself.
    let hooks = away(&a, &b.folder);
    let before: i64 = about(&a, "last_heard");
    assert_eq!(uses_a_tool(&hooks, session), None);
    assert!(about::<i64>(&a, "last_heard") > before);
    // A conversation that nobody signed on from is the other agent's there.
    let other = claude("run-2");
    assert!(starts(&hooks, other).contains("on shift there as \"agent-b\""));
}

/// The file in a folder names one agent, and a conversation there is told to be another
/// one: it signs on with `--agent`. Its hooks are its own then, and the agent of the folder
/// isn't put on shift in somebody else's conversation.
#[test]
fn a_conversation_that_signed_on_under_another_name_than_the_folders_has_its_own_hooks() {
    for folders_agent_is_at_work in [false, true] {
        let team = Team::new();
        let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
        let id = team.issue("One");
        let elsewhere = team.server.folder(&team.real("elsewhere for TST"));
        if folders_agent_is_at_work {
            b.at(&elsewhere).with(CLAUDE, "run-9").does(&["sign-on"]);
        }
        // The folder is agent-b's, by its file. Nothing else names anybody.
        fs::write(b.folder.join(".fleet-agent"), team.real("agent-b")).unwrap();
        let hooks = nameless(&b);
        let session = claude("run-1");
        let typed = hooks.with(CLAUDE, "run-1");
        typed.does(&["--agent", "agent-a", "sign-on"]);
        typed.does(&["--agent", "agent-a", "claim", &id]);
        let sessions_of_b = || -> i64 {
            let name = team.real("agent-b");
            let sql = "SELECT count(*) FROM sessions JOIN crew ON crew.id = crew_id
                       WHERE crew.name = ?1 AND ended_at IS NULL";
            let store = &team.server.store;
            store
                .read(|c| Ok(c.query_row(sql, [&name], |r| r.get(0))?))
                .unwrap()
        };
        let before = sessions_of_b();
        // When its conversation goes on, it reads its own name and what it has.
        let said = context(hook(&hooks, session, &session.starts(&b.folder, "compact")));
        assert!(said.contains("on shift there as \"agent-a\""), "{said}");
        assert!(said.contains("You have:\nTST-1:\n"), "{said}");
        assert_eq!(sessions_of_b(), before);
        // Its tools are signs of it, and it is asked for a handoff.
        let heard: i64 = about(&a, "last_heard");
        assert_eq!(uses_a_tool(&hooks, session), None);
        assert!(about::<i64>(&a, "last_heard") > heard);
        assert!(about::<bool>(&a, "iif(hooked, 'true', 'false')"));
        let said = context(hook(&hooks, session, &session.stops(&b.folder, false)));
        assert!(said.contains("non --agent=agent-a handoff TST-1"), "{said}");
        // The agent of the folder can still sign on where it is.
        if !folders_agent_is_at_work {
            b.at(&elsewhere).with(CLAUDE, "run-9").does(&["sign-on"]);
        }
    }
}

/// The agent of a folder left an issue there, and its conversation ended. The next one in
/// that folder starts, and its hook goes by the folder: nobody has signed on from it yet.
/// Then it is told to be another agent, and signs on with `--agent`. That takes the run away
/// from the shift of the folder's agent, which only a hook had put into it. From then on
/// the tools of the conversation are its own agent's, and they don't keep the issue for the
/// other one any more: that one counts as last heard from when it really was.
#[test]
fn a_conversation_that_went_by_the_folder_first_is_its_own_once_it_signs_on() {
    // What the new conversation types under the folder's name before it is told who it is,
    // or what its start has to tell the folder's agent.
    for typed_first in ["", "a notice", "mine", "comment"] {
        let team = Team::new();
        let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
        let id = team.issue("One");
        fs::write(b.folder.join(".fleet-agent"), team.real("agent-b")).unwrap();
        let hooks = nameless(&b);
        let (first, next) = (claude("run-1"), claude("run-2"));
        assert!(starts(&hooks, first).contains("on shift there as \"agent-b\""));
        hooks.with(CLAUDE, "run-1").does(&["claim", &id]);
        if typed_first == "a notice" {
            let ask = hooks.with(CLAUDE, "run-1").ok(&["ask", &id, "Which?"]);
            team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
        }
        assert_eq!(hook(&hooks, first, &first.ends(&b.folder, "other")), None);
        let last_real: i64 = about(&b, "last_heard");

        let said = starts(&hooks, next);
        assert!(said.contains("on shift there as \"agent-b\""), "{said}");
        assert!(said.contains("You have:\nTST-1:\n"), "{said}");
        // The hook says that it printed the notice. The agent itself is still silent.
        let told = said.contains("Answered: TST-1.");
        assert_eq!(told, typed_first == "a notice", "{said}");
        assert_eq!(uses_a_tool(&hooks, next), None);
        assert!(about::<i64>(&b, "last_heard") > last_real);
        let run = "json_quote(external_id)";
        assert_eq!(about::<String>(&b, run), team.run("run-2"));
        let typed = hooks.with(CLAUDE, "run-2");
        match typed_first {
            "mine" => drop(typed.does(&["mine"])),
            "comment" => drop(typed.does(&["comment", &id, "More"])),
            _ => {}
        }

        typed.does(&["--agent", "agent-a", "sign-on"]);
        let heard: i64 = about(&a, "last_heard");
        if matches!(typed_first, "mine" | "comment") {
            // The folder's agent has said something from this conversation itself, so
            // it stays in it. The run has two names then, and its hooks count for neither.
            //
            // A look is such a word as much as a comment is. It is a sign of life
            // everywhere else, and the start hook itself tells the agent to read its
            // issue. An agent that reads for hours must not lose the issue to a helper's
            // sign-on. The price: a conversation that looked before it learned that it
            // is somebody else leaves both names in the run, and the folder's agent
            // keeps its issue for 2 hours from that look at most.
            assert_eq!(about::<String>(&b, run), team.run("run-2"), "{typed_first}");
            let last_word: i64 = about(&b, "last_heard");
            assert!(last_word > last_real, "{typed_first}");
            assert_eq!(uses_a_tool(&hooks, next), None);
            assert_eq!(about::<i64>(&a, "last_heard"), heard, "{typed_first}");
            assert_eq!(about::<i64>(&b, "last_heard"), last_word, "{typed_first}");
            continue;
        }
        let stands =
            "iif(external_id IS NULL AND NOT hooked AND ended_at IS NULL, 'true', 'false')";
        assert!(about::<bool>(&b, stands), "{typed_first}");
        assert_eq!(about::<i64>(&b, "last_heard"), last_real);
        assert_ne!(who_has(&b, &id), Value::Null);
        // What the conversation does now is a sign of its own agent, and of nobody else.
        assert_eq!(uses_a_tool(&hooks, next), None);
        assert!(about::<i64>(&a, "last_heard") > heard);
        assert_eq!(about::<i64>(&b, "last_heard"), last_real);
        let said = context(hook(&hooks, next, &next.starts(&b.folder, "compact")));
        assert!(said.contains("on shift there as \"agent-a\""), "{said}");
        assert_eq!(about::<i64>(&b, "last_heard"), last_real);
    }
}

#[test]
fn each_agent_goes_on_with_its_issue_after_a_shared_conversation() {
    for named in [true, false] {
        for (reason, source) in [("other", "startup"), ("clear", "clear")] {
            let team = Team::new();
            let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
            if named {
                fs::write(b.folder.join(".fleet-agent"), team.real("agent-b")).unwrap();
            }
            let hooks = nameless(&b);
            let (first, next) = (claude("run-1"), claude("run-2"));
            let typed = hooks.with(CLAUDE, first.name);
            let (mine, theirs) = (team.issue("One"), team.issue("Two"));
            if named {
                starts(&hooks, first);
            }
            typed.does(&["--agent", "agent-b", "claim", &mine]);
            typed.does(&["--agent", "agent-a", "claim", &theirs]);
            let before = [&a, &b].map(|who| about::<i64>(who, "last_heard"));
            assert_eq!(hook(&hooks, first, &first.ends(&b.folder, reason)), None);
            assert_eq!([&a, &b].map(|who| about::<i64>(who, "last_heard")), before);
            let said = hook(&hooks, next, &next.starts(&b.folder, source));
            if named {
                assert!(context(said).contains(&mine));
            } else {
                assert_eq!(said, None);
            }
            for (name, run, issue) in [("agent-b", "run-2", mine), ("agent-a", "run-3", theirs)] {
                let typed = hooks.with(CLAUDE, run);
                assert!(typed.does(&["mine", "--agent", name]).contains(&issue));
                typed.does(&["--agent", name, "done", &issue, "It works"]);
                typed.does(&["--agent", name, "sign-off"]);
            }
        }
    }
}

/// The start hook after `/clear` can be slow. A second window that types in the meantime
/// must not get the issue, also if a helper had signed on in the conversation.
#[test]
fn a_second_window_gets_nothing_while_the_start_after_a_clear_is_slow() {
    let team = Team::new();
    let (_a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    fs::write(b.folder.join(".fleet-agent"), team.real("agent-b")).unwrap();
    let hooks = nameless(&b);
    let (first, next) = (claude("run-1"), claude("run-2"));
    let (id, theirs) = (team.issue("One"), team.issue("Two"));
    starts(&hooks, first);
    let typed = hooks.with(CLAUDE, "run-1");
    typed.does(&["claim", &id]);
    typed.does(&["--agent", "agent-a", "claim", &theirs]);
    let window = hooks.with(CLAUDE, "run-9");
    window.fails(2, &["mine"]);
    assert_eq!(hook(&hooks, first, &first.ends(&b.folder, "clear")), None);
    let why = window.fails(2, &["mine"]);
    assert!(
        why.contains("/clear") && why.contains("Wait") && why.contains("--take-over"),
        "{why}"
    );
    window.fails(2, &["done", &id, "It works."]);
    let said = context(hook(&hooks, next, &next.starts(&b.folder, "clear")));
    assert!(said.contains(&id) && !said.contains(&theirs), "{said}");
    let real = hooks.with(CLAUDE, "run-2");
    real.does(&["comment", &id, "Hm."]);
    window.fails(2, &["mine"]);
    assert!(real.does(&["--agent", "agent-a", "mine"]).contains(&theirs));
}

#[test]
fn a_shared_conversation_after_compacting_tells_both_agents_how_to_go_on() {
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    let hooks = nameless(&b);
    let run = claude("run-1");
    let typed = hooks.with(CLAUDE, run.name);
    typed.does(&["--agent", "agent-a", "claim", &team.issue("One")]);
    typed.does(&["--agent", "agent-b", "sign-on"]);
    let before = [&a, &b].map(|who| about::<i64>(who, "last_heard"));
    assert_eq!(hook(&hooks, run, &run.stops(&b.folder, false)), None);
    let said = context(hook(&hooks, run, &run.starts(&b.folder, "compact")));
    for words in [
        "Two agents have signed on here",
        "non mine --agent agent-a",
        "non mine --agent agent-b",
    ] {
        assert!(said.contains(words), "{said}");
    }
    assert!(!said.contains("TST-1"));
    assert_eq!([&a, &b].map(|who| about::<i64>(who, "last_heard")), before);
}

#[test]
fn the_guide_and_hooks_show_say_how_to_keep_a_claim_in_a_shared_conversation() {
    let guide = include_str!("../../../docs/guide/for-agents.md");
    let team = Team::new();
    let show = |program| team.nobody().does(&["hooks", "show", "--program", program]);
    for text in [guide, &show("claude"), &show("codex")] {
        let words = text.split_whitespace().collect::<Vec<_>>().join(" ");
        for part in ["hooks count for neither", "every 2 hours", "signed off"] {
            assert!(words.contains(part), "{part} missing from {words}");
        }
    }
}

/// An ordinary day: an agent has an issue and its folder's name. It goes on with the issue
/// in a new conversation, or after `/clear`, and has typed nothing yet when a helper in
/// that conversation signs on under a name of its own. That takes the run from the agent's
/// shift. Nobody works in that shift then, so the agent's next command goes on with it:
/// from this conversation or from its next one, and without `--take-over`, which would
/// let go of the issue. The helper keeps its own shift for as long as its conversation
/// lives.
#[test]
fn whoever_a_run_is_taken_from_goes_on_with_its_issue() {
    let wheres = [
        "here",
        "in its next one beside this",
        "in its next one after this",
    ];
    for (cleared, goes_on) in [false, true]
        .into_iter()
        .flat_map(|c| wheres.map(|w| (c, w)))
    {
        let case = format!("after /clear: {cleared}, {goes_on}");
        let team = Team::new();
        let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
        let id = team.issue("One");
        fs::write(b.folder.join(".fleet-agent"), team.real("agent-b")).unwrap();
        let hooks = nameless(&b);
        let (first, next, third) = (claude("run-1"), claude("run-2"), claude("run-3"));
        assert!(starts(&hooks, first).contains("on shift there as \"agent-b\""));
        hooks.with(CLAUDE, "run-1").does(&["claim", &id]);
        let (reason, source) = if cleared {
            ("clear", "clear")
        } else {
            ("other", "startup")
        };
        assert_eq!(hook(&hooks, first, &first.ends(&b.folder, reason)), None);
        let said = context(hook(&hooks, next, &next.starts(&b.folder, source)));
        assert!(
            said.contains("on shift there as \"agent-b\""),
            "{case}: {said}"
        );
        assert!(said.contains("You have:\nTST-1:\n"), "{case}: {said}");

        let helper = hooks.with(CLAUDE, "run-2");
        helper.does(&["--agent", "agent-a", "sign-on"]);
        // The agent of the folder goes on, as itself.
        let helper_has_ended = goes_on == "in its next one after this";
        if helper_has_ended {
            assert_eq!(hook(&hooks, next, &next.ends(&b.folder, "other")), None);
        }
        let (run, session) = if goes_on == "here" {
            ("run-2", next)
        } else {
            let said = starts(&hooks, third);
            assert!(
                said.contains("on shift there as \"agent-b\""),
                "{case}: {said}"
            );
            assert!(said.contains("You have:\nTST-1:\n"), "{case}: {said}");
            ("run-3", third)
        };
        let typed = hooks.with(CLAUDE, run);
        let mine = typed.non(&["mine"]);
        assert_eq!(mine.code, Some(0), "{case}: {mine:?}");
        assert!(mine.out.contains("TST-1"), "{case}: {mine:?}");
        let done = typed.non(&["done", &id, "It works"]);
        assert_eq!(done.code, Some(0), "{case}: {done:?}");
        let off = typed.non(&["sign-off"]);
        assert_eq!(off.code, Some(0), "{case}: {off:?}");
        let open = "iif(ended_at IS NULL, 'true', 'false')";
        assert!(!about::<bool>(&b, open), "{case}");
        // The helper is still on shift under its own name, unless its conversation has
        // said its end: it holds nothing, so its shift ended with that.
        assert_eq!(about::<bool>(&a, open), !helper_has_ended, "{case}");
        if !helper_has_ended {
            let whoami = helper.does(&["--agent", "agent-a", "whoami"]);
            assert!(whoami.contains("agent-a"), "{case}: {whoami}");
        }
        // What the agent's program says afterwards troubles nobody.
        hook(&hooks, session, &session.stops(&b.folder, false));
    }
}

/// A program can name the folder by a link. The name is looked for above the real folder,
/// as for a command that is typed there. What is above the link is another place.
#[test]
fn a_folder_that_a_link_leads_to_has_the_name_of_the_real_one() {
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    let inside = a.folder.join("inside");
    fs::create_dir_all(&inside).unwrap();
    let link = b.folder.join("link");
    std::os::unix::fs::symlink(&inside, &link).unwrap();
    for named in [&a, &b] {
        let name = team.real(named.name.as_deref().unwrap());
        fs::write(named.folder.join(".fleet-agent"), name).unwrap();
    }
    let mut hooks = a.at(&link);
    hooks.name = None;
    let said = starts(&hooks, claude("run-1"));
    assert!(said.contains("on shift there as \"agent-a\""), "{said}");
    // The same for the folder that the program was started in.
    let nobodys = team.server.folder(&team.real("nobody's for TST"));
    let mut hooks = a
        .with("CLAUDE_PROJECT_DIR", link.to_str().unwrap())
        .at(&nobodys);
    hooks.name = None;
    let before: i64 = about(&a, "last_heard");
    assert_eq!(uses_a_tool(&hooks, claude("run-1")), None);
    assert!(about::<i64>(&a, "last_heard") > before);
}

#[test]
fn a_shared_hook_hears_only_the_stop_and_confirms_it_for_both_agents() {
    let team = Team::on(Arc::new(Server::start()));
    let _a = agent(&team, "agent-a");
    let b = agent(&team, "agent-b");
    let hooks = nameless(&b);
    let run = claude("run-1");
    let typed = hooks.with(CLAUDE, run.name);
    typed.does(&["--agent", "agent-a", "claim", &team.issue("One")]);
    typed.does(&["--agent", "agent-b", "sign-on"]);
    let store = &team.server.store;
    let owner = nonlinear_core::testing::owner_ctx();
    store.block_work(&owner, vec![]).unwrap();
    store.save_stop_file().unwrap();
    store.save_stop(&owner).unwrap();
    let text = context(uses_a_tool(&hooks, run));
    assert!(
        text.starts_with("Everything is stopped. Stop now."),
        "{text}"
    );
    assert!(
        !text.contains("TST-1") && !text.contains("agent-"),
        "{text}"
    );
    let asked = store.work_stop(&[]).unwrap().asked;
    assert_eq!(asked.len(), 2);
    assert!(asked.iter().all(|one| one.heard_at.is_some()), "{asked:?}");
    assert_eq!(uses_a_tool(&hooks, run), None);
}

#[test]
fn a_shared_hook_neither_shows_nor_marks_one_agents_news_as_heard() {
    let (dir, mut command) = stand_in();
    command.env("NON_TEST_LONGEST", "60");
    let home = dir.path().join("home");
    fs::write(home.join("read.key"), "key").unwrap();
    // One agent may have signed off between the lookup and the report. Even a
    // known run's answer then belongs to just one of the two.
    let fake = Fake::on(&home, |seen| {
        if seen.json()["op"] == "whose_run" {
            return Answer::ok(json!(["agent-a", "agent-b"]));
        }
        Answer::Json(
            200,
            json!({
                "ok": { "known": true, "issues": [] },
                "notice": { "line": "The owner gave you TST-1.", "asks": [],
                            "news": [{ "claim": 1, "given": true }] }
            }),
        )
    });
    let event = claude("run-1").starts(&dir.path().join("work"), "compact");
    let said = run(command, Some(event.to_string().as_bytes()));
    let text = context(Some(serde_json::from_str(&said.out).unwrap()));
    assert!(
        text.contains("Two agents") && !text.contains("TST-1"),
        "{text}"
    );
    let calls = fake.asked();
    assert_eq!(calls.len(), 2, "no acknowledgment");
    assert_eq!(calls[0].json()["op"], "whose_run");
    assert!(calls[1].json()["op"]["run"].is_object());
    assert_eq!(calls[1].json()["is_read"], false);
}

#[test]
fn the_hook_says_whether_it_will_show_the_answer() {
    let (dir, mut command) = stand_in();
    command.env("NON_TEST_LONGEST", "60");
    let fake = hears_hooks(&dir.path().join("home"));
    let session = claude("run-1");
    let work = dir.path().join("work");
    for event in [session.starts_a_command(&work), session.used_a_tool(&work)] {
        unnoticed(
            again(&command),
            Some(event.to_string().as_bytes()),
            "a tool",
        );
    }
    let mut calls = fake.asked();
    calls.retain(|call| call.json()["op"] != "whose_run");
    assert_eq!(calls.len(), 2);
    for (call, shown) in calls.iter().zip([false, true]) {
        assert_eq!(call.json()["op"], json!({ "run": "working" }));
        assert_eq!(call.json()["is_read"], shown);
    }
}

#[test]
fn tool_use_is_a_sign_of_life_at_most_every_20_seconds() {
    let (dir, mut command) = stand_in();
    command.env("NON_TEST_LONGEST", "60");
    let home = dir.path().join("home");
    let fake = hears_hooks(&home);
    let used = |name: &str| {
        claude(name)
            .used_a_tool(&dir.path().join("work"))
            .to_string()
    };
    // Several at once too: an agent can use tools side by side.
    let at_once: Vec<_> = (0..4)
        .map(|_| {
            let commands: Vec<Command> = (0..25).map(|_| again(&command)).collect();
            let used = used("run-1");
            thread::spawn(move || {
                for command in commands {
                    unnoticed(command, Some(used.as_bytes()), "a tool");
                }
            })
        })
        .collect();
    let since = Instant::now();
    for thread in at_once {
        thread.join().unwrap();
    }
    let most = 1 + since.elapsed().as_secs() / 20;
    let reports = || {
        fake.asked()
            .into_iter()
            .filter(|seen| seen.json()["op"] != "whose_run")
            .collect::<Vec<_>>()
    };
    let asked = reports();
    assert!(
        (1..=most).contains(&(asked.len() as u64)),
        "{}",
        asked.len()
    );
    assert_eq!(asked[0].json()["op"], json!({ "run": "working" }));
    // Another session has a count of its own.
    let before = asked.len();
    unnoticed(again(&command), Some(used("run-2").as_bytes()), "a tool");
    assert_eq!(reports().len(), before + 1);
    // Nobody can read out of the file which session it is about.
    let names: Vec<String> = fs::read_dir(dir.path())
        .unwrap()
        .map(|file| file.unwrap().file_name().into_string().unwrap())
        .filter(|name| name.starts_with("nonlinear-hook-"))
        .collect();
    assert_eq!(names.len(), 2, "{names:?}");
    assert!(!names.concat().contains("run"), "{names:?}");
    // It goes with the session.
    let ends = claude("run-1").ends(&dir.path().join("work"), "other");
    unnoticed(
        again(&command),
        Some(ends.to_string().as_bytes()),
        "the end",
    );
    let left = fs::read_dir(dir.path()).unwrap();
    let left = left.filter(|file| {
        let name = file.as_ref().unwrap().file_name();
        name.to_str().unwrap().starts_with("nonlinear-hook-")
    });
    assert_eq!(left.count(), 1);
}

/// Every hook of a session in a data folder of its own, beside whatever `begins` puts there. That is
/// there until the last hook is over.
fn each_goes_on<There>(what: &str, begins: impl FnOnce(&Path) -> There) {
    let (dir, command) = stand_in();
    let (home, work) = (dir.path().join("home"), dir.path().join("work"));
    fs::write(home.join("read.key"), "key").unwrap();
    let _there = begins(&home);
    let session = claude("run-1");
    let mut many = session.stops(&work, false);
    many["background_tasks"] = Value::Array(
        (0..60)
            .map(|n| json!({"type":"subagent", "id": format!("task-{n}"), "status":"running"}))
            .collect(),
    );
    for event in [
        many,
        session.starts(&work, "startup"),
        session.starts_a_command(&work),
        session.used_a_tool(&work),
        session.stops(&work, false),
        session.ends(&work, "other"),
    ] {
        unnoticed(again(&command), Some(event.to_string().as_bytes()), what);
    }
}

/// A hook gives up on most of these only after all of the time that it has. So they are tried at
/// the same time.
#[test]
fn a_closed_server_never_slows_the_agent() {
    let listens = || TcpListener::bind("127.0.0.1:0").unwrap();
    // As one that was there left its file, but with another port or another secret.
    let names = |home: &Path, port: Option<u16>, secret: Option<String>| {
        let there = Fake::on(home, |_| Answer::HangUp);
        let mut file = there.file.clone();
        file.port = port.unwrap_or(file.port);
        file.secret = secret.unwrap_or(file.secret);
        write_server_file(home, &file);
        there
    };
    let port_of = |one: &TcpListener| Some(one.local_addr().unwrap().port());
    thread::scope(|all| {
        all.spawn(|| each_goes_on("there is no server", |_| ()));
        all.spawn(|| {
            each_goes_on("it breaks off each time", |home| {
                Fake::on(home, |_| Answer::HangUp)
            });
        });
        // Nobody has its port now.
        all.spawn(|| {
            each_goes_on("it is gone", |home| {
                names(home, port_of(&listens()), None);
            });
        });
        all.spawn(|| {
            each_goes_on("it never answers", |home| {
                Fake::on(home, |_| Answer::Silence)
            });
        });
        all.spawn(|| {
            each_goes_on("it doesn't even say who it is", |home| {
                Fake::without_proof(home, |_| Answer::Silence)
            });
        });
        // It takes the connection and nothing else.
        all.spawn(|| {
            each_goes_on("it takes the connection and never reads", |home| {
                let deaf = listens();
                names(home, port_of(&deaf), None);
                deaf
            });
        });
        all.spawn(|| {
            each_goes_on("it answers nonsense", |home| {
                Fake::on(home, |_| Answer::Bytes(vec![7; 1000]))
            });
        });
        all.spawn(|| {
            each_goes_on("it is another one", |home| {
                names(home, None, Some(hex(&[1; 32])))
            });
        });
    });
}

/// Whose settings a hook stands in shows which of the owner's files works.
#[test]
fn a_hook_says_which_settings_its_program_was_given() {
    let (dir, _) = stand_in();
    let (home, work) = (dir.path().join("home"), dir.path().join("work"));
    let fake = hears_hooks(&home);
    let says = |session: Session, set: &[(&str, &str)]| {
        let mut command = non(&home, &work);
        command
            .env("TMPDIR", dir.path())
            .env("NONLINEAR_AGENT", "agent-a")
            .env_remove("CLAUDE_CONFIG_DIR")
            .env_remove("CLAUDE_CODE_SUBPROCESS_ENV_SCRUB")
            .env_remove("CODEX_HOME")
            .envs(set.iter().copied())
            .args(["hook", "--program", session.program]);
        let ends = session.ends(&work, "other").to_string();
        unnoticed(command, Some(ends.as_bytes()), "an end");
        let place = fake.asked().last().unwrap().json()["place"].clone();
        assert_eq!(place["program"], session.program);
        place.get("settings").cloned()
    };
    let both = [("CLAUDE_CONFIG_DIR", "/one"), ("CODEX_HOME", "/two")];
    assert_eq!(says(claude("run-1"), &[]), Some(json!("usual")));
    assert_eq!(
        says(claude("run-1"), &both),
        Some(json!({ "folder": "/one" }))
    );
    assert_eq!(
        says(codex("run-1"), &both),
        Some(json!({ "folder": "/two" }))
    );
    assert_eq!(says(codex("run-1"), &both[..1]), Some(json!("usual")));
    // Nobody else could tell where that is.
    let odd = [("CLAUDE_CONFIG_DIR", "beside")];
    assert_eq!(says(claude("run-1"), &odd), None);
    // With this switch Claude Code takes the folder out of what its hooks see. So that there is
    // none says nothing then, and Codex doesn't know it.
    let scrub = ("CLAUDE_CODE_SUBPROCESS_ENV_SCRUB", "1");
    for on in ["1", "true", "TRUE", "True"] {
        assert_eq!(says(claude("run-1"), &[(scrub.0, on)]), None, "{on}");
    }
    // Whoever has switched it off has a sign from the usual settings.
    for off in ["0", "false", "", "no", "2"] {
        let said = says(claude("run-1"), &[(scrub.0, off)]);
        assert_eq!(said, Some(json!("usual")), "{off:?}");
    }
    let folder = Some(json!({ "folder": "/one" }));
    assert_eq!(says(claude("run-1"), &[scrub, both[0]]), folder);
    assert_eq!(says(codex("run-1"), &[scrub]), Some(json!("usual")));
}

/// Which model did the work and how hard it thought is said by the program's own hooks, and
/// nowhere else once its files are gone. A row comes only when one of them changes.
#[test]
fn a_hook_says_with_which_model_its_program_works() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let noted = |session: Session| -> Vec<(Option<String>, Option<String>, String)> {
        // The tests share a server, and each team has names of its own.
        let sql = "SELECT model, effort, said_by FROM run_models
                   JOIN session_runs USING(run) JOIN sessions ON sessions.id = session_id
                   JOIN crew ON crew.id = crew_id
                   WHERE run GLOB ?1 || '@*' AND crew.name = ?2 ORDER BY run_models.id";
        let read = team.server.store.read(|c| {
            let mut rows = c.prepare(sql)?;
            let of = [session.name, &team.real("agent-a")];
            let rows = rows.query_map(of, |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
            Ok(rows.collect::<Result<_, _>>()?)
        });
        read.unwrap()
    };
    let row = |model: &str, effort: Option<&str>| {
        let effort = effort.map(str::to_owned);
        (Some(model.to_owned()), effort, "hook".to_owned())
    };
    // Its start says neither. Codex never says how hard it thinks.
    for (session, effort) in [(claude("run-1"), Some("high")), (codex("run-2"), None)] {
        starts(&a, session);
        assert_eq!(noted(session), []);
        uses_a_tool(&a, session);
        uses_a_tool(&a, session);
        assert_eq!(noted(session), [row("a-model", effort)]);
        hook(&a, session, &session.ends(&a.folder, "other"));
    }
    // The owner chooses another one in the middle, and a helper of the agent has its own.
    let session = claude("run-3");
    starts(&a, session);
    uses_a_tool(&a, session);
    let mut event = session.stops(&a.folder, false);
    event["agent_id"] = json!("helper-1");
    event["model"] = json!("a-small-model");
    hook(&a, session, &event);
    event["agent_id"] = json!(null);
    event["model"] = json!("another-model");
    event["effort"] = json!(null);
    hook(&a, session, &event);
    // An effort can stand there as just the word.
    event["effort"] = json!("low");
    hook(&a, session, &event);
    // What can be no name of a model isn't one, and no word of it is kept.
    event["model"] = json!("What the owner has said");
    hook(&a, session, &event);
    assert_eq!(
        noted(session),
        [
            row("a-model", Some("high")),
            row("another-model", None),
            row("another-model", Some("low"))
        ]
    );
}

#[test]
fn rubbish_input_is_harmless() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let command = || a.command(&["hook", "--program", "claude"]);
    let deep = format!("{}{}", "[".repeat(100_000), "]".repeat(100_000));
    let mut nameless = claude("x").starts(&a.folder, "startup");
    nameless["session_id"] = json!("");
    let mut odd = claude("x").starts(&a.folder, "startup");
    odd["session_id"] = json!("a\u{202e}b");
    for input in [
        &b""[..],
        b"\n",
        b"rubbish",
        b"\xff\xfe\x00",
        b"[]",
        b"7",
        b"{}",
        b"{\"hook_event_name\": 7}",
        b"{\"hook_event_name\": \"SessionStart\", \"session_id\": [1]}",
        &vec![b'x'; 5 * 1024 * 1024],
        deep.as_bytes(),
        nameless.to_string().as_bytes(),
        odd.to_string().as_bytes(),
    ] {
        unnoticed(command(), Some(input), "rubbish");
    }
    // Nor does it matter how it is called.
    for words in [
        &["hook"][..],
        &["hook", "--program"],
        &["hook", "--program", "clam"],
        &["hook", "--clam"],
        &["hook", "--json", "--program", "clam"],
    ] {
        let start = claude("x").starts(&a.folder, "startup").to_string();
        unnoticed(a.command(words), Some(start.as_bytes()), "the words");
    }
    assert_eq!(a.ok(&["whoami"])["session"], Value::Null);
    // What a tool gave back can be long. The rest of it counts all the same.
    let session = claude("run-1");
    starts(&a, session);
    let mut long = session.starts(&a.folder, "resume");
    long["tool_response"] = json!({ "stdout": "\u{e9}\n".repeat(2 * 1024 * 1024) });
    long["cwd"] = json!({ "not": "a path" });
    assert!(context(hook(&a, session, &long)).starts_with(HERE));
}

#[test]
fn an_input_that_never_ends_isnt_waited_for() {
    let (_dir, command) = stand_in();
    in_time(LONGEST, "one that never ends", || {
        let mut child = again(&command).stdin(Stdio::piped()).spawn().unwrap();
        let mut open = child.stdin.take().unwrap();
        open.write_all(b"{").unwrap();
        let said = child.wait_with_output().unwrap();
        let got = (said.status.code(), said.stdout, said.stderr);
        assert_eq!(got, (Some(0), vec![], vec![]));
        drop(open);
    });
}

/// Runs a hook in a shell that takes something away first.
fn in_a_shell(agent: &Agent, before: &str, event: &Value) -> Said {
    let real = agent.command(&["hook", "--program", "claude"]);
    let mut shell = Command::new("/bin/sh");
    // An inherited session would give the shell's hook a second file for the same test.
    shell.env_clear();
    for (name, value) in real.get_envs() {
        if let Some(value) = value {
            shell.env(name, value);
        }
    }
    shell
        .args(["-c", &format!(r#"{before} "$0" "$@""#)])
        .arg(real.get_program())
        .args(real.get_args())
        .current_dir(&agent.folder)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    run(shell, Some(event.to_string().as_bytes()))
}

#[test]
fn nothing_that_is_full_or_missing_or_closed_troubles_the_program() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    // Some of these events go to the program as they are written here, so with the run's
    // whole name. With two names for one run, two files would count its tools, and the
    // one that is swapped below could be the other one's.
    let run = team.run("run-1");
    let session = claude(&run);
    starts(&a, session);
    a.does(&["claim", &id]);
    let (used, start) = (
        session.used_a_tool(&a.folder),
        session.starts(&a.folder, "resume"),
    );
    // An output that takes nothing, as on a full disk. Nobody is stopped for trying.
    let full = r#"trap "" XFSZ; ulimit -f 0; exec > out;"#;
    for event in [&start, &used] {
        let said = in_a_shell(&a, full, event);
        assert_eq!((said.code, said.err.as_str()), (Some(0), ""));
    }
    // Nobody reads it, or there is nowhere to write to at all.
    for closed in ["exec 0<&0 >&- ;", "exec 2>&- ;", "exec >&- 2>&- ;"] {
        let said = in_a_shell(&a, closed, &start);
        assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{closed}");
    }
    let mut unread = a.command(&["hook", "--program", "claude"]);
    let mut child = unread.stdin(Stdio::piped()).spawn().unwrap();
    drop(child.stdout.take());
    let mut stdin = child.stdin.take().unwrap();
    stdin.write_all(start.to_string().as_bytes()).unwrap();
    drop(stdin);
    let said = child.wait_with_output().unwrap();
    assert_eq!((said.status.code(), said.stderr), (Some(0), vec![]));

    // Without a folder for temporary files it can't count, and says it each time.
    let heard = || about::<i64>(&a, "last_heard");
    for missing in [
        "/nowhere",
        "/dev/null",
        a.folder.join("shut").to_str().unwrap(),
    ] {
        let a = a.with("TMPDIR", missing);
        for _ in 0..2 {
            let before = heard();
            assert_eq!(hook(&a, session, &used), None);
            assert!(heard() > before, "{missing}");
        }
    }
    // Something that isn't its own file is left as it is.
    let temporary = team.server.folder(&team.real("temporary agent-a"));
    hook(&a, session, &used);
    let mut files = fs::read_dir(&temporary).unwrap();
    let file = files.next().unwrap().unwrap().path();
    assert!(
        files.next().is_none(),
        "one run should have just one counter"
    );
    fs::remove_file(&file).unwrap();
    let elsewhere = temporary.join("elsewhere");
    std::os::unix::fs::symlink(&elsewhere, &file).unwrap();
    let before = heard();
    hook(&a, session, &used);
    assert!(heard() > before);
    assert!(!elsewhere.exists() && file.symlink_metadata().unwrap().is_symlink());
}

#[test]
fn stop_asks_for_a_handoff_once_per_claim() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let session = claude("run-1");
    starts(&a, session);
    let stops = |again| hook(&a, session, &session.stops(&a.folder, again));
    assert_eq!(stops(false), None);
    let (one, two) = (team.issue("One"), team.issue("Two"));
    a.does(&["claim", &one]);
    // It goes on because of a hook already.
    assert_eq!(stops(true), None);
    let said = context(stops(false));
    assert_eq!(
        said,
        "You're stopping, and nobody would know yet where these stand:\nTST-1:\n> One\nIf you \
         don't come back to one, somebody else goes on from its handoff. To leave one: non \
         handoff TST-1 --tried TEXT --works TEXT --next TEXT\nIt stays yours, and this is asked \
         once for each."
    );
    assert_eq!((stops(true), stops(false)), (None, None));
    a.does(&["claim", &two]);
    let said = context(stops(false));
    assert!(said.contains("TST-2") && !said.contains("TST-1"), "{said}");
    assert_eq!(stops(false), None);
    assert_ne!(who_has(&a, &one), Value::Null);
    // An answer alone is no reason to go on, and isn't lost.
    let ask = a.ok(&["ask", &one, "Which?"]);
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    assert_eq!(stops(false), None);
    let answered = "Answered: TST-1. Run `non view TST-1`.";
    assert_eq!(context(uses_a_tool(&a, session)), answered);
    // No more once it was said that it was read.
    until_read(|| uses_a_tool(&a, session).is_some_and(|again| context(Some(again)) == answered));
    assert_eq!(uses_a_tool(&a, session), None);

    // A peer can leave a message, but can't keep this run going.
    let b = agent(&team, "agent-b");
    b.does(&["say", "agent-a", "A detail"]);
    assert_eq!(stops(false), None);
    let line = context(uses_a_tool(&a, session));
    assert!(
        line.contains("non read new") && !line.contains("A detail"),
        "{line}"
    );
    assert!(a.does(&["read", "new"]).contains("> A detail"));

    team.owner(json!({"say":{"room":{"issue":one},"text":"A change of plan","names":["holder"],"answers":null,"files":[]}}));
    assert_eq!(stops(true), None);
    let line = context(stops(false));
    assert!(
        line.contains("from the owner") && !line.contains("A change of plan"),
        "{line}"
    );
    until_read(|| stops(false).is_some());
    assert_eq!(stops(false), None);
    assert!(a.does(&["read", "new"]).contains("> A change of plan"));
}

#[test]
fn stop_speaks_each_programs_language() {
    for session in [claude("run-1"), codex("run-1")] {
        let team = Team::new();
        let a = agent(&team, "agent-a");
        let id = team.issue("One");
        let start = session.starts(&a.folder, "startup");
        let answer = hook(&a, session, &start).unwrap();
        let mut fields = answer["hookSpecificOutput"].as_object().unwrap().clone();
        assert_eq!(answer.as_object().unwrap().len(), 1);
        assert_eq!(fields.remove("hookEventName"), Some(json!("SessionStart")));
        assert_eq!(fields.keys().collect::<Vec<_>>(), ["additionalContext"]);

        a.does(&["claim", &id]);
        let answer = hook(&a, session, &session.stops(&a.folder, false)).unwrap();
        let text = match session.program {
            "codex" => {
                assert_eq!(answer["decision"], "block");
                assert_eq!(answer.as_object().unwrap().len(), 2);
                &answer["reason"]
            }
            _ => {
                assert_eq!(answer.as_object().unwrap().len(), 1);
                assert_eq!(answer["hookSpecificOutput"]["hookEventName"], "Stop");
                &answer["hookSpecificOutput"]["additionalContext"]
            }
        };
        assert!(
            text.as_str().unwrap().contains("non handoff TST-1"),
            "{answer}"
        );
    }
}

#[test]
fn session_end_keeps_the_claim() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let (first, next) = (claude("run-1"), claude("run-2"));
    starts(&a, first);
    a.does(&["claim", &id]);
    assert_eq!(hook(&a, first, &first.ends(&a.folder, "other")), None);
    assert_ne!(who_has(&a, &id), Value::Null);
    // The next one here goes on with it. Without that it would be refused.
    let said = starts(&a, next);
    assert!(said.contains("You have:\nTST-1:\n> One\n"), "{said}");
}

#[test]
fn clearing_a_conversation_keeps_the_claim() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let (first, next) = (claude("run-1"), claude("run-2"));
    starts(&a, first);
    let types = |session: Session, words: &[&str]| {
        a.with("CLAUDE_CODE_SESSION_ID", session.name).non(words)
    };
    assert_eq!(types(first, &["claim", &id]).code, Some(0));
    assert_eq!(hook(&a, first, &first.ends(&a.folder, "clear")), None);
    // Until the start says so, the new name is somebody else's.
    assert_eq!(types(next, &["comment", &id, "Hello"]).code, Some(2));
    let said = context(hook(&a, next, &next.starts(&a.folder, "clear")));
    assert!(said.contains("You have:\nTST-1:\n"), "{said}");
    assert_eq!(types(next, &["comment", &id, "Hello"]).code, Some(0));
    assert_eq!(types(first, &["comment", &id, "Hello"]).code, Some(2));
}

/// It claimed in one folder and went on in another, such as a worktree that it made for
/// the work. Claude Code says where its agent is, also when the conversation is cleared.
#[test]
fn clearing_a_conversation_in_another_folder_keeps_the_claim() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let (first, next) = (claude("run-1"), claude("run-2"));
    starts(&a, first);
    let types = |agent: &Agent, session: Session, words: &[&str]| {
        agent
            .with("CLAUDE_CODE_SESSION_ID", session.name)
            .non(words)
    };
    assert_eq!(types(&a, first, &["claim", &id]).code, Some(0));
    let there = a.at(&team.server.folder(&team.real("a worktree of agent-a")));
    assert_eq!(hook(&there, first, &first.used_a_tool(&there.folder)), None);
    let cleared = first.ends(&there.folder, "clear");
    assert_eq!(hook(&there, first, &cleared), None);
    let said = context(hook(&there, next, &next.starts(&there.folder, "clear")));
    assert!(said.contains("You have:\nTST-1:\n"), "{said}");
    assert_eq!(
        types(&there, next, &["comment", &id, "Hello"]).code,
        Some(0)
    );
    assert_ne!(who_has(&a, &id), Value::Null);
}

/// The agent's own program has no hooks, and its commands name no run. Claude Code under
/// the same name beside it is a helper that it started, or a window that was open. Its
/// own commands would have named the session, so nothing here is its own.
#[test]
fn claude_code_takes_nothing_from_an_agent_whose_commands_name_no_run() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let helper = claude("helper");
    let said = context(hook(&a, helper, &helper.starts(&a.folder, "startup")));
    let first = "\"agent-a\" is on shift in this same place, the folder below, by a command \
                 that didn't say which run it came from. ";
    assert!(said.starts_with(first), "{said}");
    for part in [
        " It has TST-1, and was last heard from less than a minute ago. ",
        " If another program is at work here, leave this as it is and do what you were asked \
         to do. ",
        " it makes way by itself in 2 hours.\n",
        "\nTo end that shift from here: non sign-on --take-over\n",
    ] {
        assert!(said.contains(part), "{part}: {said}");
    }
    assert!(said.ends_with(": non claim TST-1"), "{said}");
    // Nor do its commands, which name its run, or what its hooks say later.
    let as_helper = a.with("CLAUDE_CODE_SESSION_ID", helper.name);
    let typed = as_helper.non(&["comment", &id, "Hello"]);
    assert_eq!(typed.code, Some(2), "{typed:?}");
    for event in [
        helper.used_a_tool(&a.folder),
        helper.stops(&a.folder, false),
        helper.ends(&a.folder, "other"),
    ] {
        assert_eq!(hook(&a, helper, &event), None);
    }
    let as_it_was = "external_id IS NULL AND NOT hooked AND run_ended_at IS NULL";
    assert!(about::<bool>(
        &a,
        &format!("iif({as_it_was}, 'true', 'false')")
    ));
    // The agent goes on as before.
    a.does(&["comment", &id, "Still here"]);
    assert_ne!(who_has(&a, &id), Value::Null);
}

#[test]
fn another_run_is_told_who_is_there_and_what_to_do() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let first = claude("run-1");
    starts(&a, first);
    a.does(&["claim", &id]);
    // After a crash, a second program, or a copy of the conversation: all the same.
    let second = claude("run-2");
    for source in ["startup", "resume", "fork", "clear"] {
        let said = context(hook(&a, second, &second.starts(&a.folder, source)));
        // It can be a helper of the one that is there, which must not end that one.
        let first = "If another agent started you, leave this as it is and do what you were \
                     asked to do. \"agent-a\" is already working in this same place, the folder \
                     below, in another run, last heard from less than a minute ago. ";
        assert!(said.starts_with(first), "{said}");
        for part in [
            " It has TST-1. ",
            " it makes way by itself in 30 minutes. ",
            ": non sign-on --take-over\nThat lets go of TST-1. ",
        ] {
            assert!(said.contains(part), "{part}: {said}");
        }
        assert!(said.ends_with(": non claim TST-1"), "{said}");
        let path = format!("\n> {}\n", team.plain(a.folder.to_str().unwrap()));
        assert!(said.contains(&path), "{said}");
    }
    // Whatever else it says is nothing, and ends nothing.
    for event in [
        second.used_a_tool(&a.folder),
        second.stops(&a.folder, false),
        second.ends(&a.folder, "other"),
    ] {
        assert_eq!(hook(&a, second, &event), None);
    }
    assert!(starts(&a, first).contains("You have:\nTST-1:\n"));
    // What it was told to type works.
    let there = a.with("CLAUDE_CODE_SESSION_ID", second.name);
    there.does(&["sign-on", "--take-over"]);
    assert!(starts(&a, second).starts_with(HERE));
}

#[test]
fn a_session_that_the_codex_app_makes_for_itself_is_nobody() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let (real, own) = (codex("run-1"), codex("run-2"));
    starts(&a, real);
    a.does(&["claim", &id]);
    let before: i64 = about(&a, "last_heard");
    let start = own.starts_without_a_transcript(&a.folder);
    assert_eq!(hook(&a, own, &start), None);
    assert_eq!(hook(&a, own, &own.ends(&a.folder, "other")), None);
    assert_eq!(about::<i64>(&a, "last_heard"), before);
    assert!(starts(&a, real).contains("You have:\nTST-1:\n"));
}

/// What a hook does in a program that `non run` started.
#[test]
fn inside_a_wrapper_only_its_own_program_counts() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let wrapped = a.with("NONLINEAR_SESSION", "wrapper-1");
    let types = |session: Session, words: &[&str]| {
        let agent = wrapped.with("CLAUDE_CODE_SESSION_ID", session.name);
        agent.non(words)
    };
    let (own, inner) = (claude("run-1"), claude("run-2"));
    assert!(starts(&wrapped, own).starts_with(HERE));
    assert_eq!(types(own, &["claim", &id]).code, Some(0));
    for event in [
        inner.starts(&a.folder, "startup"),
        inner.used_a_tool(&a.folder),
        inner.stops(&a.folder, false),
        inner.ends(&a.folder, "other"),
    ] {
        assert_eq!(hook(&wrapped, inner, &event), None);
    }
    for words in [&["unclaim", &id][..], &["sign-off"], &["done", &id, "Yes"]] {
        let said = types(inner, words);
        assert_eq!((said.code, said.out.as_str()), (Some(2), ""), "{words:?}");
        // Which of the two started the other can't be seen, so it reads both.
        for case in [
            " as another program in the same run of `non run` as you. It has TST-1. ",
            " If the other one started you, the issues are for it: ",
            " If you started the other one, or you are the same agent after a crash or after \
             your conversation was cleared, it has your place, and you can take over. ",
        ] {
            assert!(said.err.contains(case), "{case}: {said:?}");
        }
        let last = "\nTo take over from here: non sign-on --take-over\nThat lets go of TST-1. To \
                    go on with it, claim it again: non claim TST-1\n";
        assert!(said.err.ends_with(last), "{said:?}");
    }
    assert_ne!(who_has(&a, &id), Value::Null);
    let said = context(hook(&wrapped, own, &own.stops(&a.folder, false)));
    assert!(said.contains("non handoff TST-1"), "{said}");
    assert_eq!(types(own, &["comment", &id, "Hello"]).code, Some(0));
}

/// A command as an agent types it whose program, or one around that, has set these.
fn types(agent: &Agent, set: &[(&str, &str)], words: &[&str]) -> Said {
    let there = set
        .iter()
        .fold(agent.at(&agent.folder), |agent, (name, value)| {
            agent.with(name, value)
        });
    there.non(words)
}

const CLAUDE: &str = "CLAUDE_CODE_SESSION_ID";
const CODEX: &str = "CODEX_SESSION_ID";

#[test]
fn a_program_that_an_agent_starts_cant_let_go_of_its_claims() {
    for wrapped in [false, true] {
        for (own, set) in [
            // Codex hands on what it was started with, and Claude Code does too.
            (claude("c-1"), &[(CLAUDE, "c-1"), (CODEX, "x-2")][..]),
            (codex("x-1"), &[(CODEX, "x-1"), (CLAUDE, "c-2")]),
        ] {
            let team = Team::new();
            let a = agent(&team, "agent-a");
            let a = match wrapped {
                true => a.with("NONLINEAR_SESSION", "wrapper-1"),
                false => a,
            };
            let id = team.issue("One");
            assert!(starts(&a, own).starts_with(HERE));
            let mine = |words: &[&str]| types(&a, &set[..1], words);
            assert_eq!(mine(&["claim", &id]).code, Some(0));
            for words in [
                &["comment", &id, "Hello"][..],
                &["unclaim", &id],
                &["sign-off"],
                &["done", &id, "Yes"],
            ] {
                let said = types(&a, set, words);
                assert_eq!(said.code, Some(2), "{own:?}, {words:?}: {said:?}");
            }
            assert_ne!(who_has(&a, &id), Value::Null);
            assert_eq!(mine(&["comment", &id, "Hello"]).code, Some(0));
        }
    }
}

#[test]
fn a_program_that_another_one_starts_can_be_an_agent_of_its_own() {
    // One agent starts another one in a folder of its own, under a name of its own.
    // The names are as long as real ones, because both together are one here.
    let around = "0198f3a2-7c41-7d10-9b5e-2f6a8c0d1e34";
    let inside = "5b1c9e70-42ad-4f38-8a6d-c3e7f1029b84";
    for (own, set) in [
        (claude(inside), [(CODEX, around), (CLAUDE, inside)]),
        (codex(inside), [(CLAUDE, around), (CODEX, inside)]),
    ] {
        let team = Team::new();
        let a = agent(&team, "agent-a");
        let id = team.issue("One");
        // What the other one has set is there for its hooks too.
        let hooks = a.with(set[0].0, set[0].1);
        assert!(starts(&hooks, own).starts_with(HERE));
        for words in [&["claim", &id][..], &["comment", &id, "Hello"]] {
            let said = types(&a, &set, words);
            assert_eq!(said.code, Some(0), "{own:?}, {words:?}: {said:?}");
        }
        // Each program has another form for this.
        let said = hook(&hooks, own, &own.stops(&a.folder, false)).unwrap();
        assert!(said.to_string().contains("non handoff TST-1"), "{said}");
    }
}

#[test]
fn the_plan_warning_reaches_next_and_a_limit_hook_stays_silent() {
    use nonlinear_core::{AiProgram, Limit, WhichAccount, testing::owner_ctx};
    let team = Team::on(Arc::new(Server::start()));
    let a = agent(&team, "agent-a");
    let store = &team.server.store;
    let crew = store.crew_at_work().unwrap()[0].crew.id;
    let program = AiProgram::Claude;
    store
        .move_crew(&owner_ctx(), &[crew], WhichAccount { program, id: None })
        .unwrap();
    let session = claude("run-1");
    starts(&a, session);
    let id = team.issue("One");
    let reset = store.now() + 3_600_000;
    let read = |used| {
        store
            .save_allowances(
                program,
                None,
                &[Limit {
                    name: "Included".into(),
                    used,
                    window: None,
                    full_again: Some(reset),
                }
                .into()],
            )
            .unwrap()
    };
    read(90.0);
    let next = a.with(CLAUDE, "run-1").does(&["next"]);
    assert!(
        next.contains("Take something small") && next.contains(&id),
        "{next}"
    );
    a.with(CLAUDE, "run-1").does(&["claim", &id]);
    let mut event = session.used_a_tool(&a.folder);
    event["hook_event_name"] = json!("StopFailure");
    event["error"] = json!("rate_limit");
    assert_eq!(hook(&a, session, &event), None);
    let plan = store.member_at_work(crew).unwrap().plan.unwrap();
    assert!(matches!(
        plan.left,
        nonlinear_wire::PlanLeft::Out {
            allowance: None,
            ..
        }
    ));
    read(100.0);
    assert_eq!(who_has(&a, &id)["ends_at"], reset + 30 * 60_000);
}

/// Before a prompt and before a command. What an agent does with either can be to start
/// another program, and until then nothing would have been heard from it.
#[test]
fn what_comes_before_is_a_sign_of_life_and_gets_no_answer() {
    for session in [claude("run-1"), codex("run-1")] {
        for event in [Session::is_told, Session::starts_a_command] {
            let team = Team::new();
            let a = agent(&team, "agent-a").with("NONLINEAR_SESSION", "wrapper-1");
            starts(&a, session);
            let id = team.issue("One");
            a.with(CLAUDE, "run-1").does(&["claim", &id]);
            let ask = a.with(CLAUDE, "run-1").ok(&["ask", &id, "Which?"]);
            team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
            let before: i64 = about(&a, "program_heard");
            let since = Instant::now();
            // Whatever is printed there goes to the agent as if it had been typed too, or
            // could stop the command.
            let event = event(session, &a.folder);
            assert_eq!(hook(&a, session, &event), None);
            let first: i64 = about(&a, "program_heard");
            assert!(first > before);
            // It counts at most every 20 seconds too.
            assert_eq!(hook(&a, session, &event), None);
            let again: i64 = about(&a, "program_heard");
            assert!(again == first || since.elapsed() >= Duration::from_secs(20));
            // What there is to say comes with the next tool, however soon that is. An
            // agent that types one command after the other would never hear it otherwise.
            let said = context(hook(&a, session, &session.used_a_tool(&a.folder)));
            assert_eq!(said, "Answered: TST-1. Run `non view TST-1`.");
            // Once it has ended, nothing is left of what they were counted with.
            let temporary = team.server.folder(&team.real("temporary agent-a"));
            let files = || fs::read_dir(&temporary).unwrap().count();
            assert_eq!(files(), 2);
            assert_eq!(hook(&a, session, &session.ends(&a.folder, "other")), None);
            assert_eq!(files(), 0);
        }
    }
}

#[test]
fn a_helper_in_the_program_keeps_it_going_and_hears_nothing() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let session = claude("run-1");
    starts(&a, session);
    let ask = a.ok(&["ask", &id, "Which?"]);
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    let before: i64 = about(&a, "last_heard");
    let mut used = session.used_a_tool(&a.folder);
    used["agent_id"] = json!("helper-1");
    used["agent_type"] = json!("Explore");
    assert_eq!(hook(&a, session, &used), None);
    assert!(about::<i64>(&a, "last_heard") > before);
    // The agent itself does.
    let said = context(uses_a_tool(&a, session));
    assert_eq!(said, "Answered: TST-1. Run `non view TST-1`.");
}

#[test]
fn an_agent_with_many_issues_gets_a_short_answer() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let long = format!("Fix it {}", "x".repeat(450));
    let ids: Vec<String> = (0..12).map(|_| team.issue(&long)).collect();
    let session = claude("run-1");
    starts(&a, session);
    for id in &ids {
        a.does(&["claim", id]);
    }
    let said = starts(&a, session);
    let cut = format!("\n> Fix it {}…\n", "x".repeat(193));
    assert!(said.contains(&cut), "{said}");
    assert!(said.contains("\nAnd 4 more: non mine\n"), "{said}");
    // The programs cut off what is longer, or put it in a file.
    assert!(said.chars().count() < 5000, "{}", said.chars().count());
}

#[test]
fn a_server_that_comes_back_hears_from_the_agent_again() {
    let server = Arc::new(Server::start());
    let (hook, stop) = {
        let team = Team::on(Arc::clone(&server));
        let a = agent(&team, "agent-a");
        // The event goes to the program as it is written here, so with the run's whole name.
        let run = team.run("run-1");
        let session = claude(&run);
        assert!(starts(&a, session).starts_with(HERE));
        let id = team.issue("One");
        a.ok(&["claim", &id]);
        let hook = a.command(&["hook", "--program", "claude"]);
        (hook, session.stops(&a.folder, false).to_string())
    };
    let dir = Arc::into_inner(server).unwrap().stop();
    unnoticed(again(&hook), Some(stop.as_bytes()), "nobody is there");
    // It hasn't been asked for a handoff yet, and nobody needs to say anew who it is.
    let _server = Server::on(dir);
    let said = run(again(&hook), Some(stop.as_bytes()));
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{said:?}");
    assert!(said.out.contains("You're stopping"), "{said:?}");
}

/// Somebody has opened a backup to look into it. No program of an agent's finds that server,
/// not even one whose data folder it is: it says in no file where it listens, and an agent's
/// key opens nothing there. So to such a program Nonlinear isn't running.
#[test]
fn a_backup_that_is_looked_into_is_never_found_by_an_agents_program() {
    let server = Arc::new(Server::start());
    let (hook, start, events, mark) = {
        let team = Team::on(Arc::clone(&server));
        let a = agent(&team, "agent-a");
        let session = claude("run-1");
        starts(&a, session);
        a.ok(&["claim", &team.issue("One")]);
        let hook = a.command(&["hook", "--program", "claude"]);
        let mark = a.folder.join("started");
        let start = a.command(&["run", "--", "/usr/bin/touch", mark.to_str().unwrap()]);
        let events = [
            session.starts(&a.folder, "startup"),
            session.starts_a_command(&a.folder),
            session.used_a_tool(&a.folder),
            session.stops(&a.folder, false),
            session.ends(&a.folder, "clear"),
            session.ends(&a.folder, "other"),
            claude("run-2").starts(&a.folder, "startup"),
        ];
        (hook, start, events, mark)
    };
    let dir = Arc::into_inner(server).unwrap().stop();
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Backup { of: 1 });
    let server = Server::with(dir, Some(window.unwrap()));
    assert!(!server.home.join(SERVER_FILE).exists());
    let about = || -> String {
        let all = "SELECT (SELECT max(id) FROM events) || (SELECT json_group_array(json_array(
                       id, folder, external_id, hooked, wrapped, last_heard, expires_at, ended_at,
                       run_ended_at, program_heard, cleared_at, cleared_in)) FROM sessions)";
        let read = server
            .store
            .read(|c| Ok(c.query_row(all, [], |r| r.get(0))?));
        read.unwrap()
    };
    let before = about();
    for event in &events {
        let said = run(again(&hook), Some(event.to_string().as_bytes()));
        let got = (said.code, said.out.as_str(), said.err.as_str());
        assert_eq!(got, (Some(0), "", ""), "{event}");
    }
    // As with no Nonlinear at all: the agent's program isn't held up.
    let said = run(again(&start), None);
    let words = "Nonlinear isn't running. Carry on with your work and try again later. The program \
                 still starts with its usual sign-in. This run won't use a separate account \
                 folder, even if the agent has one.\n";
    assert_eq!((said.code, said.out.as_str()), (Some(0), ""), "{said:?}");
    assert_eq!(said.err, words);
    assert!(mark.exists());
    // And nothing in the backup has changed.
    assert_eq!(about(), before);
    assert!(!server.home.join(SERVER_FILE).exists());
}

/// From the press on "Go back" to the stop, Nonlinear takes no changes: they would be gone
/// without a word. A command says so, and when to try again. A hook says nothing and holds
/// nobody up. Looking goes on.
#[test]
fn while_nonlinear_goes_back_to_a_backup_a_command_says_so_and_a_hook_says_nothing() {
    const WAIT: &str = "Nonlinear is restoring a backup. Nothing was saved. Try again in a minute.";
    // A server of its own: nobody else's test may meet this.
    let server = Arc::new(Server::start());
    let team = Team::on(Arc::clone(&server));
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let session = claude("run-1");
    starts(&a, session);
    a.does(&["claim", &id]);
    let snapshot = when_no_backup_runs(|| server.store.back_up());
    let ready = when_no_backup_runs(|| server.store.get_ready_to_go_back(&snapshot.dir));

    // An error like any other: nobody has to stand down, and nothing is unsure.
    assert_eq!(a.fails(1, &["comment", &id, "Hello"]), format!("{WAIT}\n"));
    let (code, value) = a.json(&["done", &id, "--summary", "It is done."]);
    assert_eq!(code, 1, "{value}");
    assert_eq!(value["error"]["stand_down"], Value::Null);
    // A report that wasn't saved is one to keep, as with every other refusal.
    let kept = format!("{WAIT}\nYour report wasn't saved, so keep it.");
    assert_eq!(value["error"]["message"], kept);
    let events = [
        session.starts_a_command(&a.folder),
        session.used_a_tool(&a.folder),
        session.ends(&a.folder, "other"),
        session.starts(&a.folder, "resume"),
    ];
    for event in &events {
        // `hook` holds that it ends with 0 and writes no error.
        hook(&a, session, event);
    }
    // Looking still works, and the claim is as it was.
    assert_eq!(a.ok(&["view", &id])["comments"], json!([]));
    assert_ne!(who_has(&a, &id), Value::Null);

    // Nothing comes of it: changes go on at once.
    ready.give_up();
    a.does(&["comment", &id, "Hello"]);
}

#[test]
fn what_is_shown_for_the_settings_runs_this_non_and_no_other() {
    let (dir, _) = stand_in();
    let (home, work) = (dir.path().join("home"), dir.path().join("work"));
    let fake = hears_hooks(&home);
    // A folder that a shell would take apart.
    let odd = dir.path().join("it's $HOME; \"here\"");
    fs::create_dir_all(&odd).unwrap();
    let this = odd.join("non");
    std::os::unix::fs::symlink(program(), &this).unwrap();
    // One that a repository has brought along, in a PATH that begins with it.
    let other = work.join("non");
    fs::write(&other, "#!/bin/sh\necho another").unwrap();
    fs::set_permissions(&other, fs::Permissions::from_mode(0o700)).unwrap();
    for name in ["claude", "codex"] {
        let mut show = Command::new(&this);
        show.args(["hooks", "show", "--program", name, "--json"]);
        let said: Value = serde_json::from_slice(&show.output().unwrap().stdout).unwrap();
        let start = &said["ok"]["settings"]["hooks"]["SessionStart"][0]["hooks"][0];
        let mut shell = Command::new("/bin/sh");
        shell
            .args(["-c", start["command"].as_str().unwrap()])
            .env_clear()
            .env("PATH", ".:/usr/bin:/bin")
            .env("NON_TEST_LONGEST", "60")
            .env("NONLINEAR_HOME", &home)
            .env("NONLINEAR_AGENT", "agent-a")
            .env("TMPDIR", dir.path())
            .current_dir(&work)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let session = Session {
            program: name,
            name: "run-1",
        };
        let event = session.starts(&work, "startup").to_string();
        let said = run(shell, Some(event.as_bytes()));
        assert!(said.out.contains("tracked in Nonlinear"), "{said:?}");
    }
    assert_eq!(fake.asked().len(), 4);
}

#[test]
fn whoever_asks_for_help_gets_it() {
    let team = Team::new();
    let said = team.nobody().does(&["hook", "--help"]);
    assert!(said.contains("Don’t run manually"), "{said}");
    assert!(said.contains("non hooks show"), "{said}");
}

#[test]
fn a_command_inside_a_wrapper_names_the_run_that_did_the_work() {
    for inner in [false, true] {
        let team = Team::new();
        let a = agent(&team, "agent-a").with("NONLINEAR_SESSION", "wrapper-1");
        let b = agent(&team, "agent-b").with("NONLINEAR_SESSION", "wrapper-1");
        let id = team.issue("One");
        let one = claude("run-1");
        starts(&a, one);
        let worker = a.with(CLAUDE, one.name);
        worker.does(&["claim", &id]);
        worker.does(&["done", &id, "Built."]);
        let checker = if inner {
            let two = claude("run-2");
            starts(&b, two);
            b.with(CLAUDE, two.name)
        } else {
            worker.clone()
        };
        checker.does(&["--agent", "agent-b", "sign-on"]);
        uses_a_tool(&a, one);
        let claim = checker.does(&["--agent", "agent-b", "claim", &id]);
        let pass = checker.does(&["--agent", "agent-b", "check", &id, "--pass", "Seen."]);
        assert_eq!(pass.contains("the owner must approve it"), !inner, "{pass}");
        assert_eq!(
            claim.contains("This run also did the work"),
            !inner,
            "{claim}"
        );
    }
}

#[test]
fn what_an_agent_reads_from_a_copy_is_marked() {
    use nonlinear_core::{
        Batch, By, IssueIn, LabelIn, LinkIn, PersonIn, ProjectIn, StatusIn, TeamIn,
        testing::owner_ctx,
    };
    let team = Team::on(Arc::new(Server::start()));
    let a = agent(&team, "agent-a");
    let s = &team.server.store;
    let by = By::Person("p".into());
    let data = Batch {
        source: "test".into(),
        teams: vec![TeamIn {
            theirs: "t".into(),
            prefix: "OTH".into(),
            name: "Outside team".into(),
            highest: 1,
            estimates: None,
        }],
        statuses: vec![StatusIn {
            theirs: "s".into(),
            team: "t".into(),
            kind: "todo".into(),
            name: "Outside status".into(),
            position: 1,
        }],
        labels: vec![LabelIn {
            theirs: "l".into(),
            team: Some("t".into()),
            name: "Outside label".into(),
            ..Default::default()
        }],
        people: vec![PersonIn {
            theirs: "p".into(),
            name: "agent-b".into(),
        }],
        projects: vec![ProjectIn {
            theirs: "pr".into(),
            teams: vec!["t".into()],
            name: "Outside project".into(),
            state: Some("paused".into()),
            ..Default::default()
        }],
        issues: vec![IssueIn {
            theirs: "i".into(),
            team: "t".into(),
            number: 1,
            title: "Outside title".into(),
            area: Some("Outside area".into()),
            labels: vec!["l".into()],
            status: "s".into(),
            project: Some("pr".into()),
            by: by.clone(),
            ..Default::default()
        }],
        links: vec![LinkIn {
            theirs: "a".into(),
            issue: "i".into(),
            by,
            url: "https://example.org".into(),
            title: "Outside link".into(),
            subtitle: None,
            at: 1,
            outside: false,
        }],
        ..Default::default()
    };
    s.import(&owner_ctx(), data).unwrap();
    let session = starts_to_try()[0];
    starts(&a, session);
    let both = json!({ "field": "teams", "from": ["TST"], "to": ["TST", "OTH"] });
    let who = json!({ "crew": a.ok(&["whoami"])["crew"] });
    team.owner(json!({ "edit": [{ "what": who, "changes": [both] }] }));
    let marked = |said: &str, what: &str| {
        assert!(
            said.contains(&format!("{OUTSIDE}\n> Outside {what}")),
            "{said}"
        );
    };
    marked(&a.does(&["projects"]), "project");
    let view = a.does(&["view", "OTH-1"]);
    for what in ["status", "label", "title"] {
        marked(&view, what);
    }
    assert!(view.contains("\"agent-b\" (from outside)"), "{view}");
    let brief = a.does(&["brief", "OTH-1"]);
    marked(&brief, "project");
    assert!(!a.does(&["areas"]).contains("Outside area"));
    let me = a.does(&["whoami"]);
    assert!(me.contains("OTH") && !me.contains("Outside team"), "{me}");
    let link = &s.links("OTH-1").unwrap()[0];
    assert!(link.outside && link.title == "Outside link");
    let claim = a.does(&["claim", "OTH-1"]);
    marked(&claim, "project");
    assert_eq!(a.ok(&["claim", "OTH-1"])["paused_project_outside"], true);
    let refused = a.fails(1, &["edit", "OTH-1", "--desc", "Changed", "--seen", "1"]);
    marked(&refused, "title");
    let ask = a.ok(&["ask", "OTH-1", "Which?"]);
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    let said = context(hook(&a, session, &session.starts(&a.folder, "compact")));
    marked(&said, "title");
    assert!(
        said.ends_with("Answered: OTH-1. Run `non view OTH-1`."),
        "{said}"
    );
}

/// What Grok Build sets for each hook, by the user guide in its repository. A program that
/// such a hook starts has it too.
fn set_by_grok(event: &str, folder: &Path) -> [(&'static str, String); 5] {
    let folder = folder.to_str().unwrap().to_owned();
    [
        ("GROK_HOOK_EVENT", event.to_owned()),
        ("GROK_HOOK_NAME", "settings".to_owned()),
        ("GROK_SESSION_ID", "run-1".to_owned()),
        ("GROK_WORKSPACE_ROOT", folder.clone()),
        ("CLAUDE_PROJECT_DIR", folder),
    ]
}

/// The hooks of an agent whose program was started in a Grok session.
fn in_grok<'a>(a: &Agent<'a>, event: &str) -> Agent<'a> {
    let set = set_by_grok(event, &a.folder);
    let with = |agent: Agent<'a>, (name, value): &(&str, String)| agent.with(name, value);
    set.iter().fold(a.with("NON_TEST_LONGEST", "60"), with)
}

#[test]
fn nobody_is_asked_about_a_grok_session() {
    for program in ["claude", "codex"] {
        let (dir, _) = stand_in();
        let (home, work) = (dir.path().join("home"), dir.path().join("work"));
        let fake = hears_hooks(&home);
        let command = |event: &str| {
            let mut command = non(&home, &work);
            command
                .env("TMPDIR", dir.path())
                .env("NONLINEAR_AGENT", "agent-a")
                .envs(set_by_grok(event, &work))
                .args(["hook", "--program", program]);
            command
        };
        let all = common::events::a_grok_session("run-1", &work);
        for event in &all {
            let own = event["hookEventName"].as_str().unwrap();
            unnoticed(command(own), Some(event.to_string().as_bytes()), own);
            assert!(fake.seen().is_empty(), "{program} was heard: {own}");
            // Nor is it counted. After the end nothing would be left to see of that.
            let counted = fs::read_dir(dir.path()).unwrap().filter(|file| {
                let name = file.as_ref().unwrap().file_name();
                name.to_str().unwrap().starts_with("nonlinear-hook-")
            });
            assert_eq!(counted.count(), 0, "{program}: {own}");
        }
        // What is on the standard input isn't enough. The variable has to be there, and
        // one that is empty says nothing.
        let ends = all.last().unwrap().to_string();
        for set in [Some(""), None] {
            let mut command = command("");
            command.env("NON_TEST_LONGEST", "60");
            if set.is_none() {
                command.env_remove("GROK_HOOK_EVENT");
            }
            let before = fake.asked().len();
            let said = run(command, Some(ends.as_bytes()));
            let got = (said.code, said.out.as_str(), said.err.as_str());
            assert_eq!(got, (Some(0), "", ""), "{set:?}");
            // Whose run it is gets asked first. Only what comes after that is the end.
            let asked = &fake.asked()[before..];
            let ended = |seen: &common::fake::Seen| seen.json()["op"] == json!({ "run": "ended" });
            assert!(asked.iter().any(ended), "{program} wasn't heard: {set:?}");
        }
    }
}

#[test]
fn a_grok_session_signs_nobody_on_but_a_program_that_it_starts_is_heard() {
    for session in [claude("run-2"), codex("run-2")] {
        let team = Team::new();
        let a = agent(&team, "agent-a");
        for event in common::events::a_grok_session("run-1", &a.folder) {
            let hooks = in_grok(&a, event["hookEventName"].as_str().unwrap());
            assert_eq!(hook(&hooks, session, &event), None, "{event}");
        }
        assert_eq!(a.ok(&["whoami"])["session"], Value::Null);
        // It has the variable from the hook that started it. But what it writes is its own.
        let hooks = in_grok(&a, "session_start");
        assert!(starts(&hooks, session).starts_with(HERE));
        assert!(about::<bool>(&a, "iif(hooked, 'true', 'false')"));
        let before: i64 = about(&a, "program_heard");
        let mut used = session.used_a_tool(&a.folder);
        // Whatever somebody works on isn't who somebody is.
        used["tool_input"] = json!({ "hookEventName": "post_tool_use" });
        assert_eq!(hook(&hooks, session, &used), None);
        assert!(about::<i64>(&a, "program_heard") > before);
    }
}

#[test]
fn in_a_grok_session_an_input_that_is_no_event_is_harmless_too() {
    let (dir, mut command) = stand_in();
    let fake = Fake::on(&dir.path().join("home"), |_| Answer::ok(json!(null)));
    command.envs(set_by_grok("session_start", &dir.path().join("work")));
    for input in [
        &b""[..],
        b"rubbish",
        b"[]",
        b"{\"hookEventName\": 7}",
        b"{\"hookEventName\": \"session_start\"",
        b"{\"hookEventName\": \"session_start\", \"sessionId\": \"run-1\"}",
    ] {
        unnoticed(again(&command), Some(input), "rubbish");
    }
    in_time(LONGEST, "one that never comes", || {
        let mut child = again(&command).stdin(Stdio::piped()).spawn().unwrap();
        let open = child.stdin.take().unwrap();
        let said = child.wait_with_output().unwrap();
        let got = (said.status.code(), said.stdout, said.stderr);
        assert_eq!(got, (Some(0), vec![], vec![]));
        drop(open);
    });
    assert!(fake.seen().is_empty(), "somebody was asked");
}
