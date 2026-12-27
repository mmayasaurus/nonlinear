//! Small programs that stand for the owner's AI programs, in a folder of the test. The real
//! ones are never looked for: a server knows only the folder that a test gives it.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use nonlinear_server::Places;
use nonlinear_wire::Accounts;
use serde_json::json;

use super::open::{Open, until};

/// What a program could say of whoever is signed in.
pub const EMAIL: &str = "somebody@example.com";
pub const PLAN: &str =
    r#"echo '{"loggedIn": true, "authMethod": "claude.ai", "email": "somebody@example.com"}'"#;

/// Long enough that a program which answers does so in time on a busy Mac.
pub const PATIENT: Duration = Duration::from_secs(60);

pub fn places(dir: &Path) -> Places {
    Places {
        patience: PATIENT,
        ..Places::under(&dir.join("home"))
    }
}

/// Puts a small program into the folder where programs are looked for.
pub fn program(s: &Open, name: &str, script: &str) -> PathBuf {
    let version = format!("echo '1.2.3 ({EMAIL})'");
    program_with(s, name, &version, script)
}

/// The same with other words for its version.
pub fn program_with(s: &Open, name: &str, version: &str, script: &str) -> PathBuf {
    let path = s.dir.path().join("home/.local/bin").join(name);
    let script = format!(
        "#!/bin/sh\ncase \"$1\" in first) exit;; --version) {version}; exit;; esac\n{script}\n"
    );
    // Under another name first: a program that is still open for writing can't be started.
    let new = path.with_extension("new");
    fs::write(&new, script).unwrap();
    fs::set_permissions(&new, Permissions::from_mode(0o755)).unwrap();
    // The Mac looks at each new program when it starts for the first time, at one after the
    // other. With many of them that can take longer than anybody here waits for an answer.
    let first = Command::new(&new).arg("first").status().unwrap();
    assert!(first.success(), "{first}");
    fs::rename(new, &path).unwrap();
    path
}

pub fn accounts(s: &Open) -> Accounts {
    serde_json::from_value(s.asks(&json!("accounts")).ok()).unwrap()
}

pub fn add(s: &Open, label: &str, program: &str, own_key: bool) -> i64 {
    let new = json!({ "label": label, "program": program, "own_key": own_key });
    let added = s.asks(&json!({ "add_account": new })).ok();
    added.as_i64().unwrap()
}

pub fn is_gone(pid: i32) {
    let pid = rustix::process::Pid::from_raw(pid).unwrap();
    // A sandbox refuses to say anything about a process, and that isn't "gone".
    let gone = Err(rustix::io::Errno::SRCH);
    until("it is gone", || {
        rustix::process::test_kill_process(pid) == gone
    });
}
