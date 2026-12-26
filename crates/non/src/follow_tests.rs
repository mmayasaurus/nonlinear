use std::env;
use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::process::{Command, Stdio, id};
use std::time::{Duration, Instant};

use tempfile::TempDir;

use super::{NAME, Program, start};

const LONG: Duration = Duration::from_secs(60);

#[test]
fn the_end_of_a_program_is_noticed_at_once() {
    let mut sleeps = Command::new("sleep").arg("600").spawn().unwrap();
    let program = Program::find(sleeps.id().try_into().unwrap()).unwrap();
    assert!(!program.has_ended_within(Duration::from_millis(50)));
    sleeps.kill().unwrap();
    // Also before anybody has asked what became of it.
    let since = Instant::now();
    assert!(program.has_ended_within(LONG));
    assert!(since.elapsed() < LONG / 2);
    sleeps.wait().unwrap();
    // One that isn't there can't be followed.
    assert!(Program::find(sleeps.id().try_into().unwrap()).is_none());
    // This one is, and its waiting comes to an end.
    let this = Program::find(id().try_into().unwrap()).unwrap();
    assert!(!this.has_ended_within(Duration::from_millis(1)));
}

/// Something in its place says what it was given.
#[test]
fn the_companion_gets_nothing_that_it_doesnt_need() {
    let dir = TempDir::new().unwrap();
    let stand_in = dir.path().join("stand-in");
    let text = "#!/bin/sh\necho \"$*\"; pwd; env; cat";
    fs::write(&stand_in, text).unwrap();
    fs::set_permissions(&stand_in, Permissions::from_mode(0o700)).unwrap();
    // The test itself was started with much more than this.
    assert!(env::vars_os().count() > 3);
    let child = start(&stand_in, &["7"], b"what it reads", Stdio::piped()).unwrap();
    let output = child.wait_with_output().unwrap();
    let said = String::from_utf8(output.stdout).unwrap();
    let (first, rest) = said.split_once("\n/\n").unwrap();
    assert_eq!(first, format!("{NAME} 7"));
    assert!(rest.ends_with("what it reads"), "{said}");
    // The shell sets these by itself.
    let own = ["PWD", "SHLVL", "_", "OLDPWD", "NONLINEAR_HOME", "PATH"];
    let names = rest.lines().filter_map(|line| line.split_once('='));
    for (name, _) in names {
        assert!(own.contains(&name), "{name}: {said}");
    }
}
