//! With real processes.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::io::{BufRead, BufReader, Write};
use std::os::unix::process::CommandExt;
use std::process::{self, Command, Stdio};
use std::time::{Duration, Instant};

use super::Process;

/// `non run` notes which process it is, and then becomes the program. That has to be the same
/// one for whoever looks later.
#[test]
fn a_process_that_becomes_another_program_stays_the_same_one() {
    let mut shell = Command::new("/bin/sh")
        .args(["-c", "echo here; read word; exec /bin/cat"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut says = BufReader::new(shell.stdout.take().unwrap()).lines();
    assert_eq!(says.next().unwrap().unwrap(), "here");
    let before = Process::find(shell.id()).expect("it runs");
    let mut to = shell.stdin.take().unwrap();
    writeln!(to, "go on\nfrom the other program").unwrap();
    assert_eq!(says.next().unwrap().unwrap(), "from the other program");
    assert_eq!(Process::find(shell.id()), Some(before.clone()));
    // It has ended, and nobody has asked how yet. So its number isn't free, but it runs no more.
    drop(to);
    assert!(says.next().is_none());
    let until = Instant::now() + Duration::from_secs(5);
    while Process::find(shell.id()).is_some() {
        assert!(
            Instant::now() < until,
            "the process still counts as running"
        );
        std::thread::sleep(Duration::from_millis(10));
    }
    shell.wait().unwrap();
    assert_eq!(Process::find_all(&[before.pid]), Some(Vec::new()));
}

/// Where somebody lives, and which language they speak, changes nothing.
#[test]
fn of_several_only_those_that_run_are_found() {
    let mut gone = Command::new("/bin/sleep")
        .arg0("sleep")
        .arg("0")
        .spawn()
        .unwrap();
    gone.wait().unwrap();
    let own = process::id();
    let found = Process::find_all(&[gone.id(), own]).unwrap();
    assert_eq!(found, [Process::find(own).unwrap()]);
    assert_eq!(found[0].pid, own);
    assert!(!found[0].began.is_empty());
    assert_eq!(Process::find_all(&[]), Some(Vec::new()));
}
