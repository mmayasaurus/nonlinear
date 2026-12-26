use std::env;
use std::process::{Command, exit};

use serde_json::{Value, json};

/// Says to the test program that it is to crash, and how it is asked to say so.
const CRASH: &str = "NON_TEST_CRASH";

/// Does nothing by itself. The test below starts it in a process of its own.
#[test]
fn crashes_when_told_to() {
    if let Ok(how) = env::var(CRASH) {
        let words = String::from("something private");
        let code = match how.as_str() {
            // Before anybody could know how it is to be said.
            "early" => super::run_with(&["--json".into()], |_| panic!("{words}")),
            how => super::guarded(|json| {
                json.set(how == "json");
                panic!("{words}")
            }),
        };
        exit(code.into());
    }
}

#[test]
fn a_crash_is_an_error_like_any_other() {
    let crash = |how: &str| {
        let mut command = Command::new(env::current_exe().unwrap());
        command.args(["--exact", "lib_tests::crashes_when_told_to", "--nocapture"]);
        let said = command.env(CRASH, how).output().unwrap();
        // Not 101, and never 2, which would say that somebody has to stand down.
        assert_eq!(said.status.code(), Some(1));
        let out = String::from_utf8(said.stdout).unwrap();
        let err = String::from_utf8(said.stderr).unwrap();
        assert!(!format!("{out}{err}").contains("private"), "{out}{err}");
        (out, err)
    };
    for how in ["text", "early"] {
        let (_, err) = crash(how);
        assert!(
            err.starts_with("Something went wrong inside `non`"),
            "{err}"
        );
        assert!(
            err.contains("lib_tests.rs:") && err.lines().count() == 1,
            "{err}"
        );
    }
    let (out, err) = crash("json");
    assert_eq!(err, "");
    let document = out
        .lines()
        .find_map(|line| line.find('{').map(|at| &line[at..]));
    let document: Value = serde_json::from_str(document.unwrap()).unwrap();
    assert_eq!(document["error"]["stand_down"], json!(null));
    assert_eq!(document["notice"], json!(null));
}
