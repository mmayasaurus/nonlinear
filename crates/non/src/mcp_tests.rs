use std::env;
use std::io::Write;
use std::process::{Command, exit};
use std::time::Duration;

use tokio::runtime::Builder;

use super::{LONGEST, WORKED, apart, which_conversation};
use crate::output::for_a_protocol;

#[test]
fn a_refused_tool_never_tells_you_to_use_the_tool() {
    let said = which_conversation(None).text();
    assert!(!said.contains("Use the tool"), "{said}");
    assert!(
        said.contains("Only the tool can send this text. Send it again once the tool works."),
        "{said}"
    );
}

/// Codex waits for a tool this long, if nothing else is in its settings.
const CODEX_WAITS: Duration = Duration::from_secs(60);

/// What is under way when the time is up gets another second or two.
#[test]
fn a_tool_ends_before_codex_stops_waiting() {
    assert!(LONGEST + Duration::from_secs(5) < CODEX_WAITS);
}

/// Says to the test program that it is to crash in the middle of a tool.
const CRASH: &str = "NON_TEST_CRASH_IN_A_TOOL";

/// Does nothing by itself. The test below starts it in a process of its own.
#[test]
fn crashes_when_told_to() {
    if env::var(CRASH).is_err() {
        return;
    }
    let code = crate::guarded(|_| {
        let mut protocol = for_a_protocol().unwrap();
        let runtime = Builder::new_current_thread().build().unwrap();
        let came = runtime.block_on(apart(|| panic!("something private")));
        // As a library could do it by mistake.
        std::io::stdout().write_all(b"a stray line\n").unwrap();
        writeln!(protocol, "answer {}: {}", came.code, came.text).unwrap();
        WORKED
    });
    exit(code.into());
}

#[test]
fn a_crash_ends_one_call_and_nothing_else_gets_into_the_protocol() {
    let mut command = Command::new(env::current_exe().unwrap());
    command.args([
        "--exact",
        "mcp::mcp_tests::crashes_when_told_to",
        "--nocapture",
    ]);
    let said = command.env(CRASH, "yes").output().unwrap();
    // It goes on after that.
    assert_eq!(said.status.code(), Some(0), "{said:?}");
    let out = String::from_utf8(said.stdout).unwrap();
    let err = String::from_utf8(said.stderr).unwrap();
    assert!(!format!("{out}{err}").contains("private"), "{out}{err}");
    let answer = "answer 1: Something went wrong inside `non`, and it isn't known what was done.";
    assert!(out.contains(answer), "{out}");
    assert!(!out.contains("a stray line"), "{out}");
    let (crash, stray) = err.split_once('\n').unwrap();
    let place = crash.strip_prefix("non mcp: something went wrong at ");
    assert!(place.unwrap().contains("mcp_tests.rs:"), "{err}");
    assert_eq!(stray, "a stray line\n");
}
