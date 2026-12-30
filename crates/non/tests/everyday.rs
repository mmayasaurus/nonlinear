//! `non` when nobody says which data folder to use. In the copy that comes with the app that
//! is the everyday one. Every other copy asks, so that no test ever gets there:
//!
//! ```sh
//! cargo test --package non --test everyday
//! cargo test --package non --test everyday --release --features everyday
//! ```
//!
//! `HOME` is a folder made for the test in both.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::process::Child;
use std::thread;
use std::time::{Duration, Instant};

use common::fake::{Answer, Fake};
use common::{non, run, to_start};
use nonlinear_wire::{EVERYDAY_FOLDER, Process};
use serde_json::{Value, json};
use tempfile::TempDir;

#[test]
fn only_the_copy_in_the_app_goes_to_the_everyday_folder_by_itself() {
    let user = TempDir::new().unwrap();
    let everyday = EVERYDAY_FOLDER
        .iter()
        .fold(user.path().to_owned(), |path, name| path.join(name));
    fs::create_dir_all(&everyday).unwrap();
    fs::write(everyday.join("read.key"), "key-to-read\n").unwrap();
    let server = Fake::on(&everyday, |_| Answer::ok(json!([])));
    for value in [None, Some("")] {
        let mut command = non(&everyday, user.path());
        command.arg("list");
        match value {
            Some(value) => command.env("NONLINEAR_HOME", value),
            None => command.env_remove("NONLINEAR_HOME"),
        };
        let said = run(command, None);
        if cfg!(all(feature = "everyday", not(debug_assertions))) {
            assert_eq!(said.code, Some(0), "{said:?}");
            assert!(!server.seen().is_empty());
        } else {
            assert_eq!(said.code, Some(1), "{said:?}");
            assert!(said.err.contains("NONLINEAR_HOME"), "{said:?}");
            assert!(server.seen().is_empty());
        }
    }
}

/// Whoever sets the hooks up with the app's own copy isn't told to set what it doesn't need.
#[test]
fn only_a_copy_for_tests_says_that_the_hooks_need_a_named_folder() {
    let user = TempDir::new().unwrap();
    for program in ["claude", "codex"] {
        let mut command = non(user.path(), user.path());
        command.args(["hooks", "show", "--program", program]);
        let said = run(command, None);
        assert_eq!(said.code, Some(0), "{said:?}");
        assert_eq!(
            said.out
                .contains("The program needs the variable NONLINEAR_HOME."),
            !cfg!(all(feature = "everyday", not(debug_assertions))),
            "{said:?}"
        );
    }
}

/// Whoever names a folder means that one.
#[test]
fn a_folder_that_is_named_goes_first() {
    let user = TempDir::new().unwrap();
    let named = user.path().join("data");
    fs::create_dir(&named).unwrap();
    fs::write(named.join("read.key"), "key-to-read\n").unwrap();
    let server = Fake::on(&named, |_| Answer::ok(json!([])));
    let mut command = non(&named, user.path());
    command.arg("list");
    assert_eq!(run(command, None).code, Some(0));
    assert!(!server.seen().is_empty());
}

/// A program that doesn't outlive its test, whatever becomes of that.
struct Running(Option<Child>);

impl Drop for Running {
    fn drop(&mut self) {
        if let Some(mut child) = self.0.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn until(what: &str, mut is_so: impl FnMut() -> bool) {
    let since = Instant::now();
    while !is_so() {
        assert!(
            since.elapsed() < Duration::from_secs(60),
            "still not: {what}"
        );
        thread::sleep(Duration::from_millis(5));
    }
}

/// `non run` starts a companion whose surroundings are empty, `HOME` too. So the companion
/// can't find the data folder as `non run` did, and has to be told: by `HOME` in the copy
/// that comes with the app, and in every other copy by a name, which is a part of a path
/// here and means nothing in the folder where the companion starts.
#[test]
fn the_companion_of_non_run_looks_where_non_run_did() {
    let dir = TempDir::new().unwrap();
    let user = dir.path().canonicalize().unwrap();
    let by_itself = cfg!(all(feature = "everyday", not(debug_assertions)));
    let data = match by_itself {
        true => EVERYDAY_FOLDER
            .iter()
            .fold(user.clone(), |path, name| path.join(name)),
        false => user.join("data"),
    };
    fs::create_dir_all(&data).unwrap();
    let keys = json!({ "AGENT-A": "key" }).to_string();
    fs::write(data.join("keys.json"), keys).unwrap();
    let fake = Fake::on(&data, |seen| match seen.json()["op"].get("runs_as") {
        Some(_) => Answer::ok(json!(true)),
        None => Answer::ok(json!({ "known": true, "issues": [] })),
    });
    let ops = || -> Vec<Value> {
        let asked = fake.asked();
        asked.iter().map(|seen| seen.json()["op"].clone()).collect()
    };
    let mut command = non(&data, &user);
    match by_itself {
        true => command.env_remove("NONLINEAR_HOME"),
        false => command.env("NONLINEAR_HOME", "data"),
    };
    // The program says that it runs, and goes on until it is told to end, for a minute at
    // most.
    let waits = ": > runs; n=0; until [ -e go ] || [ $n -ge 600 ]; do sleep 0.1; n=$((n+1)); done";
    command
        .env("PATH", "/usr/bin:/bin")
        .env("NONLINEAR_AGENT", "agent-a")
        .args(["run", "--", "/bin/sh", "-c", waits]);
    // A computer can hold up the first start of a program that was just built for a long
    // time, most of all when many new programs start at once. Nothing here is about that.
    to_start();
    let mut program = Running(Some(command.spawn().unwrap()));
    until("the program runs", || user.join("runs").exists());
    // `non run` signs on and becomes the program. Its companion says which process that is, and
    // nobody can say whether that comes before the program's first words or after them.
    let on = json!({ "hooked": false, "wrapped": true, "take_over": false });
    let process = Process::find(program.0.as_ref().unwrap().id()).unwrap();
    let runs_as = json!({ "runs_as": { "process": process } });
    let before = [json!("runs_on"), json!({ "sign_on": on }), runs_as];
    until("the companion says which process it is", || {
        ops().len() >= before.len()
    });
    assert_eq!(ops(), before);
    fs::write(user.join("go"), "").unwrap();
    let output = program.0.take().unwrap().wait_with_output().unwrap();
    // It had nothing to say: its companion was started, and that one says the end.
    let said = String::from_utf8(output.stderr).unwrap();
    assert_eq!((output.status.code(), said.as_str()), (Some(0), ""));
    let over = json!({ "run": "ended" });
    until("the companion says that the program is over", || {
        ops().last() == Some(&over)
    });
    assert_eq!(ops(), [&before[..], &[over]].concat());
}
