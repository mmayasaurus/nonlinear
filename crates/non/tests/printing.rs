//! Where what is printed goes, and what becomes of it if it can't get there.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::process::{Command, Stdio};

use common::{Agent, Said, Team, run};
use serde_json::{Value, json};

/// Runs a command whose output or errors nobody reads.
fn unread(agent: &Agent, words: &[&str], errors_too: bool) -> Option<i32> {
    let mut child = agent.command(words).spawn().unwrap();
    drop(child.stdout.take());
    if errors_too {
        drop(child.stderr.take());
    }
    let said = child.wait_with_output().unwrap();
    assert_eq!(String::from_utf8(said.stderr).unwrap(), "", "{words:?}");
    said.status.code()
}

#[test]
fn whoever_stops_reading_ends_it_quietly() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    for number in 1..=30 {
        team.issue(&format!("Number {number} {}", "x".repeat(200)));
    }
    // As with `head`.
    assert_eq!(unread(&a, &["list"], false), Some(0));
    assert_eq!(unread(&a, &["--json", "list"], false), Some(0));
    // What was done stays done, and is no failure.
    assert_eq!(unread(&a, &["comment", "TST-1", "Hello"], false), Some(0));
    assert_eq!(unread(&a, &["claim", "TST-1", "TST-2"], false), Some(0));
    assert_eq!(a.ok(&["view", "TST-1"])["comments"][0]["body"], "Hello");
    assert_eq!(a.ok(&["mine"]).as_array().unwrap().len(), 2);
    // What wasn't is one, with the same number.
    assert_eq!(unread(&b, &["claim", "TST-1"], true), Some(2));
    assert_eq!(unread(&b, &["view", "TST-99"], true), Some(1));
}

/// Runs a command with an output that takes nothing, as a full disk does.
fn onto_a_full_disk(agent: &Agent, words: &[&str]) -> Said {
    let real = agent.command(words);
    let mut shell = Command::new("/bin/sh");
    // The shell must not bring a run name from outside the test.
    shell.env_clear();
    for (name, value) in real.get_envs() {
        if let Some(value) = value {
            shell.env(name, value);
        }
    }
    // No file may grow, and nobody is stopped for trying.
    shell
        .args(["-c", r#"trap "" XFSZ; ulimit -f 0; exec "$0" "$@" > out"#])
        .arg(real.get_program())
        .args(real.get_args())
        .current_dir(&agent.folder)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let said = run(shell, None);
    assert_eq!(fs::read(agent.folder.join("out")).unwrap(), b"");
    said
}

#[test]
fn what_cant_be_written_out_is_said() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let said = onto_a_full_disk(&a, &["list"]);
    assert_eq!(said.code, Some(1), "{said:?}");
    let expected = "The answer couldn't be written out. Details: ";
    assert!(said.err.starts_with(expected), "{said:?}");

    let ask = a.ok(&["ask", &id, "Which?"]);
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    let said = onto_a_full_disk(&a, &["comment", &id, "Hello"]);
    assert_eq!(said.code, Some(0), "{said:?}");
    let expected = "It was done, but what came of it couldn't be written out. Details: ";
    assert!(said.err.starts_with(expected), "{said:?}");
    // Nobody could read the notice either, so it comes again.
    let said = a.does(&["whoami"]);
    assert!(said.contains("\n\nAnswered: TST-1."), "{said}");
    assert_eq!(a.ok(&["view", &id])["comments"][0]["body"], "Hello");

    // In JSON nothing goes anywhere else, and the exit code says it.
    let said = onto_a_full_disk(&a, &["--json", "list"]);
    assert_eq!((said.code, said.err.as_str()), (Some(1), ""));
}

#[test]
fn there_are_no_colors_whoever_asks_for_them() {
    let team = Team::new();
    let colorful = team
        .agent("agent-a")
        .with("CLICOLOR_FORCE", "1")
        .with("FORCE_COLOR", "1")
        .with("TERM", "xterm-256color");
    team.issue("One");
    for words in [
        &["--help"][..],
        &["claim", "--help"],
        &["clam"],
        &["claim"],
        &["list"],
    ] {
        let said = colorful.non(words);
        assert!(!(said.out + &said.err).contains('\u{1b}'), "{words:?}");
    }
}

#[test]
fn help_and_the_version_are_no_errors() {
    // Neither needs a name, a server or a data folder.
    let dir = tempfile::TempDir::new().unwrap();
    let ask = |words: &[&str]| {
        let mut command = common::non(dir.path(), dir.path());
        command.env_remove("NONLINEAR_HOME").args(words);
        run(command, None)
    };
    let mut help = Vec::new();
    for words in [
        &[][..],
        &["help"],
        &["--help"],
        &["-h"],
        &["--version"],
        &["help", "claim"],
    ] {
        let said = ask(words);
        assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{words:?}");
        help.push(said.out);
    }
    assert!(help[0].starts_with("Find, claim and finish issues in Nonlinear"));
    assert!(help[..4].iter().all(|text| *text == help[0]));
    assert_eq!(help[4], format!("non {}\n", env!("CARGO_PKG_VERSION")));
    assert!(help[5].contains("Usage: non claim"));
    // Wherever JSON is asked for, the answer is a document.
    for (words, code, field) in [
        (&["--json", "claim", "--help"][..], 0, "ok"),
        (&["help", "claim", "--json"], 0, "ok"),
        (&["help", "--json"], 0, "ok"),
        (&["help", "clam", "--json"], 1, "error"),
    ] {
        let said = ask(words);
        assert_eq!(
            (said.code, said.err.as_str()),
            (Some(code), ""),
            "{words:?}"
        );
        let document: Value = serde_json::from_str(&said.out).unwrap();
        assert!(!document[field].is_null(), "{words:?}: {document}");
        if words.contains(&"claim") {
            assert!(
                document[field]
                    .as_str()
                    .unwrap()
                    .contains("Usage: non claim")
            );
        }
    }
}
