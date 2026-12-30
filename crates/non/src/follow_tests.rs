use std::env;
use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::{Command, Stdio, id};
use std::time::{Duration, Instant};

use tempfile::TempDir;

use nonlinear_wire::Process;

use super::{Follow, NAME, Program, start, which_one};
use crate::place;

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

/// A program can run for only a moment. That it is gone by the first look doesn't mean that nobody
/// can say which one it was, which would be in the log for the owner to read.
#[test]
fn a_program_that_is_gone_is_not_one_that_nobody_can_name() {
    let mut sleeps = Command::new("sleep").arg("600").spawn().unwrap();
    let pid = sleeps.id();
    let named = which_one(Process::find_all(&[pid])).unwrap().unwrap();
    assert_eq!(named.pid, pid);
    sleeps.kill().unwrap();
    sleeps.wait().unwrap();
    assert_eq!(which_one(Process::find_all(&[pid])), None);
    assert_eq!(which_one(None), Some(None));
}

#[test]
fn a_companion_speaks_at_least_once_a_minute() {
    // What `non run` hands over. After 30 minutes without a word a claim ends.
    let place = place::of_a_hook(&env::temp_dir(), "a program", "run-1").unwrap();
    let follow = Follow::new(&place);
    assert!((1000..=60_000).contains(&follow.every), "{}", follow.every);
}

/// Something in its place says what it was given: nothing but the data folder that it
/// was started for, whatever the surroundings name.
#[test]
fn the_companion_gets_the_data_folder_and_nothing_that_it_doesnt_need() {
    let dir = TempDir::new().unwrap();
    let stand_in = dir.path().join("stand-in");
    let text = "#!/bin/sh\necho \"$*\"; pwd; env; cat";
    fs::write(&stand_in, text).unwrap();
    fs::set_permissions(&stand_in, Permissions::from_mode(0o700)).unwrap();
    // The test itself was started with much more than this.
    assert!(env::vars_os().count() > 3);
    let home = Path::new("/a folder/that non run found");
    let piped = Stdio::piped();
    let child = start(&stand_in, &["7"], b"what it reads", piped, home).unwrap();
    let output = child.wait_with_output().unwrap();
    let said = String::from_utf8(output.stdout).unwrap();
    let (first, rest) = said.split_once("\n/\n").unwrap();
    assert_eq!(first, format!("{NAME} 7"));
    assert!(rest.ends_with("what it reads"), "{said}");
    // The shell sets the others by itself.
    let own = ["PWD", "SHLVL", "_", "OLDPWD", "PATH"];
    let names: Vec<_> = rest.lines().filter_map(|l| l.split_once('=')).collect();
    let told = ("NONLINEAR_HOME", "/a folder/that non run found");
    assert!(names.contains(&told), "{said}");
    for (name, _) in names {
        assert!(name == told.0 || own.contains(&name), "{name}: {said}");
    }
}
