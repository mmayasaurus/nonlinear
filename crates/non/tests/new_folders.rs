//! A file in a folder says who an agent is, and the owner hasn't said yet whether that counts
//! there: what a command, a tool, a hook and `non run` do then, and once there is an answer.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::io::Write;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use common::events::{Session, claude, codex};
use common::fake::{Answer, Fake, Seen};
use common::mcp::Mcp;
use common::{Agent, Said, Server, Team, non, program, run};
use nonlinear_core::testing::owner_ctx;
use nonlinear_wire::{AskView, NameFolder, ServerFile};
use serde_json::{Value, json};
use tempfile::TempDir;

const YES: &str = "Yes, that is them";

/// A team whose owner has turned on that they are asked about new folders.
fn team() -> Team {
    let server = Server::start();
    server.store.ask_about_folders(&owner_ctx(), true).unwrap();
    Team::on(Arc::new(server))
}

/// A folder of somebody else's, whose file names this agent. Nobody else says who is there.
fn brought_along<'a>(a: &Agent<'a>, name: &str) -> Agent<'a> {
    let folder = a.team.server.folder(&a.team.real(name));
    let who = a.team.real(a.name.as_deref().unwrap());
    fs::write(folder.join(".fleet-agent"), format!("{who}\n")).unwrap();
    let mut there = a.at(&folder);
    there.name = None;
    let temporary = a.team.server.folder("temporary");
    // It may take longer than in earnest, because the Mac can be busy.
    let there = there.with("TMPDIR", temporary.to_str().unwrap());
    there.with("NON_TEST_LONGEST", "60")
}

/// The open questions about folders. Nonlinear has something else to say too.
fn open(team: &Team) -> Vec<AskView> {
    let mut asked = team.server.store.open_asks().unwrap();
    asked.retain(|asked| asked.folder.is_some());
    asked
}

fn folders(team: &Team) -> Vec<NameFolder> {
    team.server.store.name_folders().unwrap().folders
}

/// The owner answers the only question that is open.
fn owner_says(team: &Team, answer: &str) {
    let asked = open(team);
    let [asked] = asked.as_slice() else {
        panic!("{asked:?}")
    };
    let store = &team.server.store;
    store.answer(&owner_ctx(), asked.id, answer).unwrap();
}

/// How many are on shift.
fn on_shift(team: &Team) -> i64 {
    let sql = "SELECT count(*) FROM sessions WHERE ended_at IS NULL";
    let store = &team.server.store;
    store
        .read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?))
        .unwrap()
}

/// Whoever is somebody else needs to know what to do.
const OTHER_NAME: &str = "If the owner gave you another name, use that one.";

/// What stands in every text about it: who, and in which file.
fn names(there: &Agent) -> String {
    let file = there.folder.join(".fleet-agent");
    let file = there.team.plain(&file.display().to_string());
    format!("\n> agent-a\nIt is in this file:\n> {file}\n")
}

#[test]
fn a_command_does_nothing_under_that_name_until_the_owner_says_yes() {
    let team = team();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let there = brought_along(&a, "new");
    for words in [
        &["claim", &id][..],
        &["sign-on"],
        &["mine"],
        &["comment", &id, "Hm."],
    ] {
        let why = there.fails(1, words);
        assert!(
            why.starts_with("A file gives you a name, and the owner hasn't said yet"),
            "{why}"
        );
        assert!(why.contains(&names(&there)), "{why}");
        assert!(why.ends_with("So nothing was done.\n"), "{why}");
        assert!(why.contains(OTHER_NAME), "{why}");
        assert!(!why.contains("whether that was done"), "{why}");
    }
    // What anybody may read it can read too, and hears why it only reads.
    let said = there.non(&["view", &id]);
    assert_eq!(said.code, Some(0), "{said:?}");
    assert!(said.out.contains("> One"), "{said:?}");
    assert!(said.err.contains(&names(&there)), "{said:?}");
    assert!(said.err.contains("\nSo this only reads.\n"), "{said:?}");
    let (code, me) = there.json(&["whoami"]);
    assert_eq!((code, &me["ok"]["role"]), (0, &json!("read_only")), "{me}");
    // That was one question, and nobody came on shift by any of it.
    assert_eq!(open(&team).len(), 1);
    assert_eq!(on_shift(&team), 0);

    owner_says(&team, YES);
    there.does(&["claim", &id]);
    assert_eq!(
        a.at(&there.folder).ok(&["view", &id])["claim"]["crew"],
        "agent-a"
    );
    assert_eq!(open(&team).len(), 0);
}

#[test]
fn after_a_no_the_name_counts_as_none() {
    let team = team();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let there = brought_along(&a, "new");
    there.fails(1, &["claim", &id]);
    owner_says(&team, "No");
    let why = there.fails(1, &["claim", &id]);
    assert!(
        why.starts_with("A file gives you a name, and the owner said that it doesn't count"),
        "{why}"
    );
    assert!(why.contains(&names(&there)), "{why}");
    assert!(why.contains(OTHER_NAME), "{why}");
    // It stays so, and every look would say it. One line is enough for that.
    let once = "A file here gives you a name, and the owner said that it doesn't count. So this \
                only reads.\n";
    let said = there.non(&["view", &id]);
    assert_eq!((said.code, said.err.as_str()), (Some(0), once), "{said:?}");
    let mut mcp = Mcp::start(&there);
    let said = mcp.does("view", json!({ "id": id, "folder": there.folder }));
    assert!(said.starts_with(&format!("{once}\n")), "{said}");
    assert!(said.contains("> One"), "{said}");
    let refused = mcp.fails("claim", json!({ "ids": [id], "folder": there.folder }));
    assert!(refused.contains(&names(&there)), "{refused}");
    assert_eq!((open(&team).len(), on_shift(&team)), (0, 0));
    // They can change their mind.
    let row = folders(&team)[0].id;
    let store = &team.server.store;
    store.answer_name_folder(&owner_ctx(), row, true).unwrap();
    there.does(&["claim", &id]);
}

/// The name of somebody who was retired says "stop working". A file that came along with
/// somebody else's repository mustn't say that to whoever starts there.
#[test]
fn a_retired_name_in_a_file_stops_nobody_without_a_yes() {
    let team = team();
    let b = team.agent("agent-b");
    let id = team.issue("One");
    let [yes, no, new] = ["yes", "no", "new"].map(|name| brought_along(&b, name));
    for (there, says) in [(&yes, YES), (&no, "No")] {
        there.fails(1, &["mine"]);
        owner_says(&team, says);
    }
    let name = nonlinear_wire::name_key(&team.real("agent-b"));
    let crew = team.server.store.crew_keys_by_name().unwrap();
    let (crew, _) = crew.into_iter().find(|(_, key)| *key == name).unwrap();
    team.owner(json!({ "owner": { "trash": [{ "kind": "crew", "id": crew.to_string() }] } }));

    for there in [&no, &new] {
        let said = there.non(&["view", &id]);
        assert_eq!(said.code, Some(0), "{said:?}");
        assert!(said.out.contains("> One"), "{said:?}");
        assert!(!said.err.contains("STAND DOWN"), "{said:?}");
        let why = there.fails(1, &["claim", &id]);
        assert!(why.starts_with("A file gives you a name, and"), "{why}");
        assert!(why.contains(OTHER_NAME), "{why}");
        assert!(!why.contains("STAND DOWN"), "{why}");
    }
    assert_eq!(starts(&no, claude("run-1")), None);
    let said = context(starts(&new, claude("run-2")));
    assert!(!said.contains("STAND DOWN"), "{said}");
    let said = said_by(&new, SHOW);
    assert_eq!((said.code, &*said.out), (Some(0), "none|none|a run\n"));
    assert_eq!(open(&team).len(), 0);

    // Where the owner said that it is them, they have to stop.
    let why = yes.fails(2, &["view", &id]);
    assert!(why.contains("STAND DOWN"), "{why}");
}

/// Only what a file says is asked about. Whoever is on shift is never thrown out, also where
/// the question is turned on in the middle of their work.
#[test]
fn a_name_said_in_another_way_and_whoever_is_at_work_are_left_alone() {
    let team = team();
    let (a, _b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("One");
    let there = brought_along(&a, "new");
    there.does(&["--agent", "agent-b", "comment", &id, "Mine"]);
    let named = there.with("NONLINEAR_AGENT", "agent-b");
    named.does(&["comment", &id, "Mine too"]);
    let named = there.with("FLEET_AGENT", "agent-b");
    named.does(&["comment", &id, "And this"]);
    assert_eq!(open(&team).len(), 0);

    let store = &team.server.store;
    store.ask_about_folders(&owner_ctx(), false).unwrap();
    let session = claude("run-1");
    let old = brought_along(&a, "old");
    assert!(context(starts(&old, session)).contains("on shift there as \"agent-a\""));
    let typed = old.with("CLAUDE_CODE_SESSION_ID", "run-1");
    typed.does(&["claim", &id]);
    store.ask_about_folders(&owner_ctx(), true).unwrap();
    // A command, one that names no run, and a hook.
    typed.does(&["comment", &id, "Still here"]);
    old.ok(&["view", &id]);
    assert_eq!(uses_a_tool(&old, session), None);
    let said = context(hook(&old, session, &session.starts(&old.folder, "compact")));
    assert!(said.contains("You have:\nTST-1:\n"), "{said}");
    // And after its conversation is cleared.
    let next = claude("run-2");
    assert_eq!(
        hook(&old, session, &session.ends(&old.folder, "clear")),
        None
    );
    let said = context(hook(&old, next, &next.starts(&old.folder, "clear")));
    assert!(said.contains("You have:\nTST-1:\n"), "{said}");
    assert_eq!(open(&team).len(), 0);
}

/// Runs a hook as its program does. Nothing about it may trouble the program.
fn hook(agent: &Agent, session: Session, event: &Value) -> Option<Value> {
    let words = ["hook", "--program", session.program];
    let said = agent.non_with(&words, Some(event.to_string().as_bytes()));
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{event}");
    (!said.out.is_empty()).then(|| serde_json::from_str(&said.out).unwrap())
}

/// What the agent gets to read of it.
fn context(answer: Option<Value>) -> String {
    let answer = answer.expect("the hook says something");
    let text = answer["hookSpecificOutput"]["additionalContext"].as_str();
    text.unwrap_or_else(|| panic!("{answer}")).to_owned()
}

fn starts(agent: &Agent, session: Session) -> Option<Value> {
    hook(agent, session, &session.starts(&agent.folder, "startup"))
}

/// Uses a tool so long after the last one that it counts.
fn uses_a_tool(agent: &Agent, session: Session) -> Option<Value> {
    a_while_later(agent);
    hook(agent, session, &session.used_a_tool(&agent.folder))
}

fn a_while_later(agent: &Agent) {
    let is_it = |(name, _): &&(String, String)| name == "TMPDIR";
    let (_, temporary) = agent.vars.iter().find(is_it).unwrap();
    for file in fs::read_dir(temporary).unwrap() {
        let file = fs::File::options().write(true).open(file.unwrap().path());
        let long_ago = SystemTime::now() - Duration::from_secs(21);
        file.unwrap().set_modified(long_ago).unwrap();
    }
}

#[test]
fn a_session_hears_once_that_the_owner_is_asked_and_then_what_they_said() {
    for session in [claude("run-1"), codex("run-1")] {
        let team = team();
        let a = team.agent("agent-a");
        let there = brought_along(&a, "new");
        let said = context(starts(&there, session));
        assert!(said.contains(&names(&there)), "{said}");
        assert!(
            said.ends_with("You will read here what they said."),
            "{said}"
        );
        // Not again with every tool, and nothing that would keep it from stopping.
        for _ in 0..2 {
            assert_eq!(uses_a_tool(&there, session), None);
        }
        let quiet = [
            session.is_told(&there.folder),
            session.starts_a_command(&there.folder),
            session.stops(&there.folder, false),
        ];
        for event in &quiet {
            a_while_later(&there);
            assert_eq!(hook(&there, session, event), None);
        }
        assert_eq!((open(&team).len(), on_shift(&team)), (1, 0));

        // The yes reaches it without a new start: with the next tool, and not before a hook
        // that can say so.
        owner_says(&team, YES);
        for event in &quiet {
            a_while_later(&there);
            assert_eq!(hook(&there, session, event), None);
        }
        assert_eq!(on_shift(&team), 0);
        let said = context(uses_a_tool(&there, session));
        assert!(
            said.starts_with("The owner said yes to this name:\n> agent-a\n"),
            "{said}"
        );
        assert!(said.contains("on shift there as \"agent-a\""), "{said}");
        assert_eq!(on_shift(&team), 1);
        let id = team.issue("One");
        // Only the commands of Claude Code name their run.
        let typed = match session.program {
            "claude" => there.with("CLAUDE_CODE_SESSION_ID", "run-1"),
            _ => there.clone(),
        };
        typed.does(&["claim", &id]);
        assert_eq!(uses_a_tool(&there, session), None);
        // Whoever starts there next goes by it at once.
        assert_eq!(
            hook(&there, session, &session.ends(&there.folder, "other")),
            None
        );
        let next = Session {
            name: "run-2",
            ..session
        };
        let said = context(starts(&there, next));
        assert!(said.starts_with("This folder's work is tracked"), "{said}");
        assert_eq!(open(&team).len(), 0);
    }
}

#[test]
fn a_session_hears_a_no_once_and_a_later_yes_too() {
    let team = team();
    let a = team.agent("agent-a");
    let there = brought_along(&a, "new");
    let (first, second) = (claude("run-1"), claude("run-2"));
    context(starts(&there, first));
    owner_says(&team, "No");
    let said = context(uses_a_tool(&there, first));
    assert!(
        said.contains("the owner said that it doesn't count"),
        "{said}"
    );
    assert!(said.contains(&names(&there)), "{said}");
    assert_eq!(uses_a_tool(&there, first), None);
    // The next one is in a folder like any other without a name.
    assert_eq!(starts(&there, second), None);
    assert_eq!(uses_a_tool(&there, second), None);
    assert_eq!((open(&team).len(), on_shift(&team)), (0, 0));

    let row = folders(&team)[0].id;
    let store = &team.server.store;
    store.answer_name_folder(&owner_ctx(), row, true).unwrap();
    let said = context(uses_a_tool(&there, second));
    assert!(said.contains("on shift there as \"agent-a\""), "{said}");
    // The other one is another run, and hears that somebody is there by now.
    let said = context(uses_a_tool(&there, first));
    assert!(
        said.contains("is already working in this same place"),
        "{said}"
    );
    assert_eq!(on_shift(&team), 1);
}

/// That it waited for a yes is over once it is on shift. What it does then is its own to say.
#[test]
fn whoever_signs_off_after_the_yes_isnt_signed_on_again() {
    let team = team();
    let a = team.agent("agent-a");
    let there = brought_along(&a, "new");
    let session = claude("run-1");
    context(starts(&there, session));
    owner_says(&team, YES);
    let typed = there.with("CLAUDE_CODE_SESSION_ID", "run-1");
    typed.does(&["sign-on"]);
    assert_eq!(uses_a_tool(&there, session), None);
    typed.does(&["sign-off"]);
    assert_eq!(uses_a_tool(&there, session), None);
    assert_eq!(on_shift(&team), 0);
}

/// The same if no hook came in between. In a run that `non run` has named, too.
#[test]
fn whoever_comes_and_goes_between_two_hooks_isnt_signed_on_again() {
    for run in [None, Some("a-run")] {
        let team = team();
        let a = team.agent("agent-a");
        let mut there = brought_along(&a, "new");
        if let Some(run) = run {
            there = there.with("NONLINEAR_SESSION", run);
        }
        let (first, second) = (claude("run-1"), claude("run-2"));
        context(starts(&there, first));
        owner_says(&team, YES);
        let typed = there.with("CLAUDE_CODE_SESSION_ID", "run-1");
        typed.does(&["sign-on"]);
        typed.does(&["sign-off"]);
        assert_eq!(uses_a_tool(&there, first), None, "{run:?}");
        assert_eq!(on_shift(&team), 0, "{run:?}");

        // Whoever only looks isn't on shift by that, so the hooks still have to bring it there.
        let row = folders(&team)[0].id;
        let store = &team.server.store;
        let says = |counts| store.answer_name_folder(&owner_ctx(), row, counts).unwrap();
        says(false);
        assert_eq!(starts(&there, second), None);
        says(true);
        there.with("CLAUDE_CODE_SESSION_ID", "run-2").ok(&["mine"]);
        assert_eq!(on_shift(&team), 0, "{run:?}");
        let said = context(uses_a_tool(&there, second));
        assert!(said.starts_with("The owner said yes"), "{run:?}: {said}");
        assert_eq!(on_shift(&team), 1, "{run:?}");
    }
}

/// Two in the same folder are one question, however they come there.
#[test]
fn the_real_folder_is_what_counts() {
    let team = team();
    let a = team.agent("agent-a");
    let there = brought_along(&a, "new");
    let link = team.server.folder("links").join("one");
    symlink(&there.folder, &link).unwrap();
    let (first, second) = (claude("run-1"), claude("run-2"));
    context(starts(&there, first));
    context(starts(&there.at(&link), second));
    fs::create_dir_all(there.folder.join("inside")).unwrap();
    there.at(&there.folder.join("inside")).fails(1, &["mine"]);
    assert_eq!(folders(&team).len(), 1);
    let folder = there.folder.to_str().unwrap();
    assert_eq!(folders(&team)[0].folder, folder);
    owner_says(&team, YES);
    there.at(&link).ok(&["mine"]);

    // Somewhere else it is another folder, and what comes to its place is the same one.
    let moved = team.server.folder("moved").join("new");
    fs::rename(&there.folder, &moved).unwrap();
    there.at(&moved).fails(1, &["mine"]);
    assert_eq!(folders(&team).len(), 2);
    let again = brought_along(&a, "new");
    assert_eq!(again.folder, there.folder);
    again.ok(&["mine"]);
    // Another name in the same file is another question.
    let b = team.agent("agent-b");
    let other = brought_along(&b, "new");
    other.fails(1, &["mine"]);
    let names: Vec<_> = folders(&team).into_iter().map(|one| one.counts).collect();
    assert_eq!(names, [None, None, Some(true)]);
}

fn git(folder: &Path, words: &[&str]) {
    let mut git = Command::new("/usr/bin/git");
    git.env_clear().env("PATH", "/usr/bin:/bin");
    git.env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1");
    git.args(["-c", "user.name=test", "-c", "user.email=test"])
        .args(words);
    let output = git.current_dir(folder).output().unwrap();
    assert!(output.status.success(), "{words:?}: {output:?}");
}

#[test]
fn a_repository_that_was_said_yes_to_asks_nothing_for_its_worktrees() {
    let team = team();
    let a = team.agent("agent-a");
    let there = brought_along(&a, "repo");
    git(&there.folder, &["init", "--quiet"]);
    git(&there.folder, &["add", ".fleet-agent"]);
    git(&there.folder, &["commit", "--quiet", "-m", "One"]);
    let trees: Vec<PathBuf> = (0..3)
        .map(|at| {
            let tree = there.folder.parent().unwrap().join(format!("tree-{at}"));
            git(
                &there.folder,
                &[
                    "worktree",
                    "add",
                    "--quiet",
                    "--detach",
                    tree.to_str().unwrap(),
                ],
            );
            tree
        })
        .collect();
    // Several can start before there is an answer.
    for (tree, name) in trees.iter().zip(["run-1", "run-2", "run-3"]) {
        context(starts(&there.at(tree), claude(name)));
    }
    assert_eq!(open(&team).len(), 1);
    owner_says(&team, YES);
    for folder in trees.iter().chain([&there.folder]) {
        there.at(folder).ok(&["mine"]);
    }
    assert_eq!(folders(&team).len(), 1);
    // A folder that only says that it is one of them is one of nobody's.
    let copy = brought_along(&a, "copy");
    fs::copy(trees[0].join(".git"), copy.folder.join(".git")).unwrap();
    copy.fails(1, &["mine"]);
    assert_eq!((folders(&team).len(), open(&team).len()), (2, 1));
}

#[test]
fn a_tool_says_the_same_and_works_after_a_yes_without_a_new_start() {
    let team = team();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let there = brought_along(&a, "new");
    let mut mcp = Mcp::start(&there);
    let why = mcp.fails("claim", json!({ "ids": [id], "folder": there.folder }));
    assert!(why.contains(&names(&there)), "{why}");
    assert!(why.contains("So nothing was done."), "{why}");
    let said = mcp.does("view", json!({ "id": id, "folder": there.folder }));
    assert!(said.starts_with("A file gives you a name"), "{said}");
    assert!(said.contains("So this only reads."), "{said}");
    assert!(said.contains("> One"), "{said}");
    assert_eq!((open(&team).len(), on_shift(&team)), (1, 0));
    owner_says(&team, YES);
    mcp.does("claim", json!({ "ids": [id], "folder": there.folder }));
    assert_eq!(on_shift(&team), 1);
}

const LONG: Duration = Duration::from_secs(60);

fn until(what: &str, mut is_so: impl FnMut() -> bool) {
    let since = Instant::now();
    while !is_so() {
        assert!(since.elapsed() < LONG, "still not: {what}");
        thread::sleep(Duration::from_millis(5));
    }
}

/// `non run` with a script as the program.
fn launches(there: &Agent, script: &str) -> Command {
    let there = there.with("PATH", "/usr/bin:/bin");
    there.command(&["run", "--", "/bin/sh", "-c", script])
}

/// What the program has in its environment, and with it everything that it starts.
const SHOW: &str =
    r#"echo "${NONLINEAR_AGENT-none}|${NONLINEAR_CREW-none}|${NONLINEAR_SESSION:+a run}""#;

fn said_by(there: &Agent, script: &str) -> Said {
    let said = run(launches(there, script), None);
    Said {
        out: there.team.plain(&said.out),
        err: there.team.plain(&said.err),
        ..said
    }
}

/// Nothing that `non run` starts has the name, in any way, or all of it would be named
/// otherwise and never be asked about.
#[test]
fn a_program_starts_without_the_name_until_the_owner_says_yes() {
    let team = team();
    let a = team.agent("agent-a");
    let there = brought_along(&a, "new");
    let said = said_by(&there, SHOW);
    assert_eq!(
        (said.code, said.out.as_str()),
        (Some(0), "none|none|a run\n"),
        "{said:?}"
    );
    assert!(said.err.contains(&names(&there)), "{said:?}");
    assert!(
        said.err.contains("The program starts all the same"),
        "{said:?}"
    );
    assert_eq!((open(&team).len(), on_shift(&team)), (1, 0));

    owner_says(&team, "No");
    let said = said_by(&there, SHOW);
    assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
    assert!(
        said.err.contains("the owner said that it doesn't count"),
        "{said:?}"
    );
    assert!(said.err.ends_with("\nNothing was started.\n"), "{said:?}");

    let row = folders(&team)[0].id;
    let store = &team.server.store;
    store.answer_name_folder(&owner_ctx(), row, true).unwrap();
    let said = said_by(&there, SHOW);
    let out = said.out.trim_end();
    assert!(
        out.starts_with("agent-a|[") && out.ends_with("|a run"),
        "{said:?}"
    );
    assert_eq!(said.err, "", "{said:?}");
}

/// Ends it if a test fails before its end.
struct Running(Child);

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// The program goes on, and its hooks and its companion each notice the yes.
#[test]
fn a_program_that_was_started_before_the_yes_comes_on_shift_after_it() {
    let team = team();
    let a = team.agent("agent-a");
    let there = brought_along(&a, "new");
    let script = "echo $NONLINEAR_SESSION > run; read -r done";
    let mut command = there
        .with("PATH", "/usr/bin:/bin")
        .command(&["run", "--stdin", "--", "/bin/sh", "-c", script]);
    let mut program = Running(command.stdin(Stdio::piped()).spawn().unwrap());
    let file = there.folder.join("run");
    until("the program is there", || {
        fs::read_to_string(&file).is_ok_and(|run| run.ends_with('\n'))
    });
    let own = fs::read_to_string(&file).unwrap().trim_end().to_owned();
    // As it is in the environment of the program's hooks.
    let mut inside = there.clone();
    inside
        .vars
        .push(("NONLINEAR_PROGRAM".into(), "claude".into()));
    let hooks = |event: &Value| {
        let mut command = inside.command(&["hook", "--program", "claude"]);
        command.env("NONLINEAR_SESSION", &own);
        let said = run(command, Some(event.to_string().as_bytes()));
        assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{said:?}");
        (!said.out.is_empty()).then(|| serde_json::from_str::<Value>(&said.out).unwrap())
    };
    let session = claude("run-1");
    context(hooks(&session.starts(&there.folder, "startup")));
    owner_says(&team, YES);
    a_while_later(&there);
    let said = context(hooks(&session.used_a_tool(&there.folder)));
    assert!(
        team.plain(&said).contains("on shift there as \"agent-a\""),
        "{said}"
    );
    let runs = "SELECT external_id FROM sessions WHERE ended_at IS NULL";
    let store = &team.server.store;
    let on = || store.read(|c| Ok(c.query_row(runs, [], |r| r.get::<_, String>(0))?));
    assert_eq!(on().unwrap(), own);
    // The companion finds the key at the latest when the program ends, and says so.
    writeln!(program.0.stdin.take().unwrap(), "done").unwrap();
    assert!(program.0.wait().unwrap().success());
    until("the end of the program", || on_shift(&team) == 0);
}

/// Starts the companion of a program as `non run` does if the name of `there` doesn't count yet.
/// It asks every 20 milliseconds.
fn companion_of(program: &Child, home: &Path, there: &Path, name: &str, run: &str) -> Running {
    let place = json!({
        "program": "sleep", "folder": there, "worktree": null, "session": run,
    });
    let follow = json!({
        "folder": null, "key": null, "place": place, "signed_on": false, "every": 20,
        "waits_for": { "name": name, "folder": there, "repo": null },
    });
    let mut companion = non(home, Path::new("/"));
    companion.args(["_follow", &program.id().to_string()]);
    let mut companion = companion.stdin(Stdio::piped()).spawn().unwrap();
    let mut to = companion.stdin.take().unwrap();
    to.write_all(follow.to_string().as_bytes()).unwrap();
    Running(companion)
}

#[test]
fn the_companion_signs_on_once_the_owner_has_said_yes() {
    let team = team();
    let a = team.agent("agent-a");
    let there = brought_along(&a, "new");
    let mut program = Running(Command::new("/bin/sleep").arg("600").spawn().unwrap());
    let (name, run) = (team.real("agent-a"), team.run("run-1"));
    let _companion = companion_of(&program.0, &team.server.home, &there.folder, &name, &run);
    until("the owner is asked", || open(&team).len() == 1);
    assert_eq!(on_shift(&team), 0);
    owner_says(&team, YES);
    until("the companion signs on", || on_shift(&team) == 1);
    // From then on it can say which process its program is.
    until("the process to be noted", || {
        let all = team.server.store.launched().unwrap();
        all.iter().any(|it| it.process.pid == program.0.id())
    });
    program.0.kill().unwrap();
    program.0.wait().unwrap();
    until("the end of the program", || on_shift(&team) == 0);
}

/// It asks each time with the key that only looks, and looks up the agent's own only after the
/// yes, because `non run` had no right to it.
#[test]
fn the_companion_uses_no_key_of_the_agent_before_the_yes() {
    let asked = AtomicU32::new(0);
    let (dir, fake) = with_a_stand_in(move || {
        let before = asked.fetch_add(1, Ordering::SeqCst);
        Answer::ok(json!(if before < 3 { "asked" } else { "yes" }))
    });
    let (home, work) = (dir.path().join("home"), dir.path().join("work"));
    let mut program = Running(Command::new("/bin/sleep").arg("600").spawn().unwrap());
    let mut companion = companion_of(&program.0, &home, &work, "agent-a", "run-1");
    until("it signs on", || fake.asked().len() > 4);
    let seen = calls(&fake);
    let question = ("name_in_folder".to_owned(), "Bearer read".to_owned());
    assert_eq!(seen[..4], vec![question; 4]);
    assert_eq!(seen[4], ("sign_on".into(), "Bearer key".into()));
    // Once it is on shift there is nothing left to ask, also not at the end.
    program.0.kill().unwrap();
    program.0.wait().unwrap();
    assert!(companion.0.wait().unwrap().success());
    let mut calls = calls(&fake);
    // It says this beside everything else, so it can come at any place.
    calls.retain(|(op, _)| op != "runs_as");
    assert_eq!(calls.last().unwrap().0, "run", "{calls:?}");
    let questions = calls.iter().filter(|(op, _)| op == "name_in_folder");
    assert_eq!(questions.count(), 4, "{calls:?}");
}

#[test]
fn a_companion_doesnt_say_ended_after_a_failed_sign_on_and_a_no() {
    let (dir, _) = with_a_stand_in(|| Answer::HangUp);
    let (home, work) = (dir.path().join("home"), dir.path().join("work"));
    let mut first = true;
    let fake = Fake::on(&home, move |seen| {
        if seen.json()["op"].get("name_in_folder").is_some() {
            return Answer::ok(json!(if first { "yes" } else { "no" }));
        }
        first = false;
        Answer::Json(503, json!({"message":"Try later.","detail":null}))
    });
    let mut program = Running(Command::new("/bin/sleep").arg("600").spawn().unwrap());
    let mut companion = companion_of(&program.0, &home, &work, "agent-a", "run-1");
    until("it tries to sign on", || fake.asked().len() >= 2);
    program.0.kill().unwrap();
    program.0.wait().unwrap();
    assert!(companion.0.wait().unwrap().success());
    let calls = calls(&fake);
    assert_eq!(calls[1], ("sign_on".into(), "Bearer key".into()));
    assert!(calls.len() >= 3);
    assert!(
        calls[2..]
            .iter()
            .all(|(op, key)| op == "name_in_folder" && key == "Bearer read"),
        "{calls:?}"
    );
}

/// A folder with a file and a server that stands in. It knows `agent-a`, and gives this answer
/// to the question whether the name counts.
fn with_a_stand_in(says: impl Fn() -> Answer + Send + Sync + 'static) -> (TempDir, Fake) {
    let dir = TempDir::new().unwrap();
    let (home, work) = (dir.path().join("home"), dir.path().join("work"));
    fs::create_dir_all(&home).unwrap();
    fs::create_dir_all(&work).unwrap();
    fs::write(work.join(".fleet-agent"), "agent-a").unwrap();
    fs::write(home.join("keys.json"), r#"{"AGENT-A":"key"}"#).unwrap();
    fs::write(home.join("read.key"), "read").unwrap();
    let fake = Fake::on(&home, move |seen| match &seen.json()["op"] {
        Value::Object(op) if op.contains_key("name_in_folder") => says(),
        op if op == "whose_run" => Answer::ok(Value::Null),
        _ => Answer::ok(json!([])),
    });
    (dir, fake)
}

/// What was asked for, and with which key.
fn calls(fake: &Fake) -> Vec<(String, String)> {
    let call = |seen: &Seen| {
        let op = seen.json()["op"].clone();
        let name = op.as_object().and_then(|op| op.keys().next().cloned());
        let key = seen.header("authorization").unwrap().to_owned();
        (name.unwrap_or_else(|| op.as_str().unwrap().into()), key)
    };
    fake.asked().iter().map(call).collect()
}

/// The look whether a server is there, and which one. It comes before everything else.
const HEALTH: &str = "health";

fn health_here(here: &Path, seen: &Seen) -> Answer {
    // A companion can still be asking after its test has finished.
    ServerFile::read(here).map_or(Answer::HangUp, |file| common::fake::health(&file, seen))
}

#[test]
fn a_late_health_check_after_the_test_folder_is_gone_gets_no_answer() {
    let dir = TempDir::new().unwrap();
    let home = dir.path().to_owned();
    let seen = Seen {
        line: "GET /v1/health".into(),
        headers: vec![],
        body: vec![],
    };
    drop(dir);
    assert!(matches!(health_here(&home, &seen), Answer::HangUp));
}

/// A folder with a file and a server that stands in. The first answer about its name is from
/// before Nonlinear goes back to a backup, which it does in the middle of this call. In the backup
/// the owner has said the second one.
fn that_goes_back(during: &'static str, says: [&'static str; 2]) -> (TempDir, Fake) {
    let (dir, _) = with_a_stand_in(|| Answer::HangUp);
    let home = dir.path().join("home");
    let here = home.clone();
    let mut went_back = false;
    let fake = Fake::without_proof(&home, move |seen| {
        let op = seen.json()["op"].clone();
        let is = |name: &str| match name {
            HEALTH => seen.is_health(),
            name => op == name || op.get(name).is_some(),
        };
        let answer = match () {
            () if is(HEALTH) => health_here(&here, seen),
            () if is("name_in_folder") => Answer::ok(json!(says[usize::from(went_back)])),
            () if is("runs_on") => Answer::ok(json!({
                "label": null, "known": true, "program": null, "folder": null, "all": "/work",
            })),
            () if is("whose_run") => Answer::ok(Value::Null),
            () => Answer::ok(json!("session-1")),
        };
        if !went_back && is(during) {
            went_back = true;
            common::fake::go_back(&here);
        }
        answer
    });
    (dir, fake)
}

/// Nonlinear can go back to a backup while a program is being started. The answer is that of the
/// data folder that the run signs on to, so another one is asked again.
#[test]
fn what_the_owner_said_before_nonlinear_went_back_starts_nobody() {
    for during in [HEALTH, "name_in_folder", "runs_on", "sign_on"] {
        for says in ["no", "asked", "yes"] {
            let what = format!("{during}, {says}");
            let (dir, fake) = that_goes_back(during, ["yes", says]);
            let mut command = non(&dir.path().join("home"), &dir.path().join("work"));
            command
                .env("PATH", "/usr/bin:/bin")
                .env("NON_TEST_LONGEST", "60")
                .args(["run", "--", "/bin/sh", "-c", SHOW]);
            let said = run(command, None);
            let calls = calls(&fake);
            let questions = calls.iter().filter(|(op, _)| op == "name_in_folder");
            let questions: Vec<_> = questions.map(|(_, key)| &**key).collect();
            // If it noticed that before it asked, it asked only in the new one.
            let before = usize::from(during != HEALTH);
            assert!(
                questions[..before].iter().all(|key| *key == "Bearer read"),
                "{what}: {calls:?}"
            );
            let again = questions.get(before);
            assert!(
                again.is_some_and(|key| key.starts_with("Bearer read-")),
                "{what}: {calls:?}, {said:?}"
            );
            let is_them = calls.iter().any(|(_, key)| key.starts_with("Bearer key-"));
            assert_eq!(is_them, says == "yes", "{what}: {calls:?}");
            match says {
                "no" => {
                    assert_eq!((said.code, &*said.out), (Some(1), ""), "{what}: {said:?}");
                    assert!(said.err.ends_with("Nothing was started.\n"), "{said:?}");
                }
                "asked" => assert_eq!(
                    (said.code, &*said.out),
                    (Some(0), "none|none|a run\n"),
                    "{what}: {said:?}"
                ),
                _ => assert!(
                    said.code == Some(0) && said.out.starts_with("agent-a|["),
                    "{what}: {said:?}"
                ),
            }
        }
    }
}

/// The companion has its yes, and Nonlinear goes back before it is on shift. Then it asks again,
/// too, until it is there.
#[test]
fn a_companion_asks_again_if_nonlinear_goes_back_during_its_sign_on() {
    for says in ["yes", "no"] {
        let (dir, fake) = that_goes_back("sign_on", ["yes", says]);
        let (home, work) = (dir.path().join("home"), dir.path().join("work"));
        let program = Running(Command::new("/bin/sleep").arg("600").spawn().unwrap());
        let _companion = companion_of(&program.0, &home, &work, "agent-a", "run-1");
        let in_the_new_one = |what: &str, key: &str| {
            let calls = calls(&fake).into_iter();
            calls
                .filter(|(op, its)| op == what && its.starts_with(key))
                .count()
        };
        // Often enough that it would have signed on after a no.
        until("it asks again", || {
            in_the_new_one("name_in_folder", "Bearer read-") > usize::from(says == "no") * 2
        });
        match says {
            "yes" => until("it signs on", || {
                in_the_new_one("sign_on", "Bearer key-") > 0
            }),
            _ => assert_eq!(in_the_new_one("sign_on", "Bearer key-"), 0),
        }
    }
}

/// Nor does a no from before keep anybody from starting who has a yes by now.
#[test]
fn a_no_from_before_nonlinear_went_back_keeps_nobody_from_starting() {
    let (dir, fake) = that_goes_back("name_in_folder", ["no", "yes"]);
    let mut command = non(&dir.path().join("home"), &dir.path().join("work"));
    command
        .env("PATH", "/usr/bin:/bin")
        .env("NON_TEST_LONGEST", "60")
        .args(["run", "--", "/bin/sh", "-c", SHOW]);
    let said = run(command, None);
    assert!(
        said.code == Some(0) && said.out.starts_with("agent-a|["),
        "{said:?}, {:?}",
        calls(&fake)
    );
}

/// After the yes it is a run like any other: it knows the number and the key of its agent, and
/// keeps both if the key file goes away or the server says nothing more. So its companion can
/// still speak for it.
#[test]
fn after_a_yes_a_run_keeps_who_it_is_without_a_key_file_and_without_an_answer() {
    for what in [
        "no key file",
        "no answer to the sign-in",
        "no answer after it",
    ] {
        let (dir, _) = with_a_stand_in(|| Answer::HangUp);
        let (home, work) = (dir.path().join("home"), dir.path().join("work"));
        let keys = json!({ "crew:1": "AGENT-A", "AGENT-A": "key" });
        fs::write(home.join("keys.json"), keys.to_string()).unwrap();
        let (here, mut looks, mut asked) = (home.clone(), 0, 0);
        let fake = Fake::without_proof(&home, move |seen| {
            let op = seen.json()["op"].clone();
            if seen.is_health() {
                looks += 1;
                // The first one is for the question. The key was looked up after it.
                if looks == 2 && what == "no key file" {
                    fs::rename(here.join("keys.json"), here.join("away")).unwrap();
                }
                if looks == 2 && what == "no answer to the sign-in" {
                    return Answer::Silence;
                }
                return health_here(&here, seen);
            }
            if op.get("name_in_folder").is_some() {
                return Answer::ok(json!("yes"));
            }
            asked += 1;
            match what == "no answer after it" && asked == 1 {
                true => Answer::Silence,
                false => Answer::ok(Value::Null),
            }
        });
        let mut command = non(&home, &work);
        let script = format!("{SHOW} > here; read -r done");
        command
            .env("PATH", "/usr/bin:/bin")
            .env("NON_TEST_LONGEST", "5")
            .args(["run", "--stdin", "--", "/bin/sh", "-c", &script])
            .stderr(Stdio::null());
        let mut program = Running(command.stdin(Stdio::piped()).spawn().unwrap());
        let there = work.join("here");
        until("the program is there", || {
            fs::read_to_string(&there).is_ok_and(|text| text.ends_with('\n'))
        });
        let number = json!([fake.file.folder, 1, "AGENT-A"]);
        assert_eq!(
            fs::read_to_string(&there).unwrap(),
            format!("agent-a|{number}|a run\n"),
            "{what}"
        );
        writeln!(program.0.stdin.take().unwrap(), "done").unwrap();
        assert!(program.0.wait().unwrap().success());
        until("the companion says that it is over", || {
            calls(&fake).iter().any(|(op, _)| op == "run")
        });
        let calls = calls(&fake);
        let (questions, others): (Vec<_>, Vec<_>) =
            calls.iter().partition(|(op, _)| op == "name_in_folder");
        assert_eq!(questions.len(), 1, "{what}: {calls:?}");
        assert!(
            others.iter().all(|(_, key)| key == "Bearer key"),
            "{what}: {calls:?}"
        );
    }
}

/// A command and a hook go on in the data folder that gave the answer, or not at all.
#[test]
fn a_yes_from_before_nonlinear_went_back_does_nothing_in_another_data_folder() {
    let start = claude("run-1");
    let commands: [&[&str]; 2] = [&["claim", "TST-1"], &["hook", "--program", "claude"]];
    for words in commands {
        let (dir, fake) = that_goes_back("name_in_folder", ["yes", "no"]);
        let (home, work) = (dir.path().join("home"), dir.path().join("work"));
        let mut command = non(&home, &work);
        command
            .env("TMPDIR", dir.path())
            .env("NON_TEST_LONGEST", "60")
            .args(words);
        let said = run(
            command,
            Some(start.starts(&work, "startup").to_string().as_bytes()),
        );
        let calls = calls(&fake);
        assert!(
            calls.iter().any(|(op, _)| op == "name_in_folder"),
            "{calls:?}"
        );
        assert!(
            calls.iter().all(|(_, key)| !key.contains("key")),
            "{calls:?}"
        );
        assert_eq!(
            said.code,
            Some(u8::from(words[0] == "claim").into()),
            "{said:?}"
        );
    }
}

/// Its companion has no key yet. So it is bound to no data folder, and a yes in the one that is
/// there now is as good.
#[test]
fn a_program_that_waits_can_get_its_yes_after_nonlinear_went_back() {
    let asked = AtomicU32::new(0);
    let (dir, fake) = with_a_stand_in(move || {
        let before = asked.fetch_add(1, Ordering::SeqCst);
        Answer::ok(json!(if before == 0 { "asked" } else { "yes" }))
    });
    let (home, work) = (dir.path().join("home"), dir.path().join("work"));
    let mut command = non(&home, &work);
    command
        .env("PATH", "/usr/bin:/bin")
        .env("NON_TEST_LONGEST", "60")
        .args([
            "run",
            "--stdin",
            "--",
            "/bin/sh",
            "-c",
            "echo > here; read -r done",
        ]);
    let mut program = Running(command.stdin(Stdio::piped()).spawn().unwrap());
    until("the program is there", || work.join("here").exists());
    common::fake::go_back(&home);
    // The companion looks once more when the program ends.
    writeln!(program.0.stdin.take().unwrap(), "done").unwrap();
    assert!(program.0.wait().unwrap().success());
    until("the companion says that it is over", || {
        let calls = calls(&fake);
        calls
            .iter()
            .any(|(op, key)| op == "run" && key.starts_with("Bearer key-"))
    });
}

/// A yes is only what is surely one. Whatever else comes back, or nothing, nobody is anybody,
/// the agent's own key is never used, and no program is kept from its work.
#[test]
fn without_an_answer_nothing_is_done_under_the_name() {
    let old = "Nonlinear can't read that call. The server may be older than the command.";
    let refusal = json!({ "stand_down": null, "message": old, "detail": null, "notice": null });
    type Says = fn(&Value) -> Answer;
    let answers: [(&str, Says); 4] = [
        ("an older server", |refusal| {
            Answer::Json(400, refusal.clone())
        }),
        ("a newer server", |_| Answer::ok(json!("perhaps"))),
        ("a broken line", |_| Answer::HangUp),
        ("not now", |_| Answer::ok(json!("not_now"))),
    ];
    for (what, answer) in answers {
        let refusal = refusal.clone();
        let (dir, fake) = with_a_stand_in(move || answer(&refusal));
        let (home, work) = (dir.path().join("home"), dir.path().join("work"));
        let types = |words: &[&str], input: Option<&[u8]>| {
            let mut command = non(&home, &work);
            command
                .env("TMPDIR", dir.path())
                .env("PATH", "/usr/bin:/bin")
                .args(words);
            command.env("NON_TEST_LONGEST", "60");
            run(command, input)
        };
        let said = types(&["claim", "TST-1"], None);
        assert_eq!(
            (said.code, said.out.as_str()),
            (Some(1), ""),
            "{what}: {said:?}"
        );
        assert!(
            !said.err.contains("whether that was done"),
            "{what}: {said:?}"
        );
        let start = claude("run-1").starts(&work, "startup").to_string();
        let said = types(&["hook", "--program", "claude"], Some(start.as_bytes()));
        assert_eq!(
            (said.code, said.err.as_str()),
            (Some(0), ""),
            "{what}: {said:?}"
        );
        assert_eq!(
            said.out.is_empty(),
            !matches!(what, "a newer server" | "not now"),
            "{what}: {said:?}"
        );
        let said = types(&["run", "--", "/bin/sh", "-c", SHOW], None);
        assert_eq!(
            (said.code, said.out.as_str()),
            (Some(0), "none|none|a run\n"),
            "{what}: {said:?}"
        );
        for seen in fake.asked() {
            assert_eq!(
                seen.header("authorization"),
                Some("Bearer read"),
                "{what}: {}",
                seen.json()
            );
        }
    }
    // Nor with nobody there at all.
    let (dir, fake) = with_a_stand_in(|| Answer::HangUp);
    drop(fake);
    let mut command = non(&dir.path().join("home"), &dir.path().join("work"));
    command
        .env("PATH", "/usr/bin:/bin")
        .args(["run", "--", "/bin/sh", "-c", SHOW]);
    let said = run(command, None);
    assert_eq!(
        (said.code, said.out.as_str()),
        (Some(0), "none|none|a run\n"),
        "{said:?}"
    );
}

/// A server that never answers holds up no program, whatever the hook is about.
#[test]
fn a_hook_is_over_in_time_when_nobody_answers_the_question() {
    let (dir, _fake) = with_a_stand_in(|| Answer::Silence);
    let (home, work) = (dir.path().join("home"), dir.path().join("work"));
    let start = claude("run-1").starts(&work, "startup").to_string();
    common::in_time(Duration::from_secs(2), "a hook", || {
        let mut command = non(&home, &work);
        command
            .env("TMPDIR", dir.path())
            .args(["hook", "--program", "claude"]);
        let said = run(command, Some(start.as_bytes()));
        assert_eq!(
            (said.code, said.out, said.err),
            (Some(0), String::new(), String::new())
        );
    });
    let _ = program();
}
