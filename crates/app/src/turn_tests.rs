use std::os::unix::fs::symlink;
use std::process::Command;
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc;

use tempfile::TempDir;
use uuid::Uuid;

use super::*;

const LONG: Duration = Duration::from_secs(30);

fn name() -> String {
    format!("org.example.{}", Uuid::new_v4())
}

fn file(name: &str) -> PathBuf {
    PathBuf::from(format!("/tmp/{name}.starting"))
}

#[test]
fn one_start_goes_after_the_other() {
    let name = name();
    let first = Turn::wait(&name);
    assert!(file(&name).exists());
    // Another app has its own turn.
    assert!(Turn::wait_until(&format!("{name}.other"), Instant::now()).is_some());
    // Whoever has waited long enough goes on without one.
    assert!(Turn::wait_until(&name, Instant::now()).is_none());
    let (say, said) = mpsc::channel();
    let waiting = {
        let name = name.clone();
        thread::spawn(move || {
            let turn = Turn::wait_until(&name, Instant::now() + LONG);
            say.send(turn.is_some()).unwrap();
        })
    };
    assert!(said.recv_timeout(Duration::from_millis(200)).is_err());
    drop(first);
    assert_eq!(said.recv_timeout(LONG), Ok(true));
    waiting.join().unwrap();
    // Nothing stays behind.
    assert!(!file(&name).exists());
    assert!(!file(&format!("{name}.other")).exists());
}

/// Somebody opened the file, and then the one before took it away.
#[test]
fn a_file_that_is_gone_is_nobodys_turn() {
    let name = name();
    let path = file(&name);
    let before = Turn::wait(&name).unwrap();
    let opened = open(&path).unwrap();
    drop(before);
    let other = Turn::wait(&name).unwrap();
    assert!(Turn::take(opened, &path).is_none());
    // And the other one's file is still there.
    assert!(other.is_there());
}

/// The file goes away with each turn, and the next one makes a new one.
#[test]
fn never_two_at_a_time() {
    let (name, inside) = (name(), Arc::new(AtomicU32::new(0)));
    let all: Vec<_> = (0..6)
        .map(|_| {
            let (name, inside) = (name.clone(), Arc::clone(&inside));
            thread::spawn(move || {
                for _ in 0..40 {
                    let turn = Turn::wait_until(&name, Instant::now() + LONG).unwrap();
                    assert_eq!(inside.fetch_add(1, Ordering::SeqCst), 0);
                    thread::yield_now();
                    inside.fetch_sub(1, Ordering::SeqCst);
                    drop(turn);
                }
            })
        })
        .collect();
    for one in all {
        one.join().unwrap();
    }
    assert!(!file(&name).exists());
}

#[test]
fn a_link_that_somebody_put_there_is_not_followed() {
    let (name, dir) = (name(), TempDir::new().unwrap());
    let to = dir.path().join("something");
    symlink(&to, file(&name)).unwrap();
    assert!(Turn::wait_until(&name, Instant::now()).is_none());
    assert!(!to.exists());
    fs::remove_file(file(&name)).unwrap();
}

/// Opening one waits until somebody reads from it, and nobody ever does.
#[test]
fn a_pipe_that_somebody_put_there_holds_nobody_up() {
    let name = name();
    let made = Command::new("/usr/bin/mkfifo").arg(file(&name)).status();
    assert!(made.unwrap().success());
    let (say, said) = mpsc::channel();
    let asked = name.clone();
    thread::spawn(move || {
        let turn = Turn::wait_until(&asked, Instant::now());
        say.send(turn.is_none()).unwrap();
    });
    let came = said.recv_timeout(LONG / 3);
    fs::remove_file(file(&name)).unwrap();
    assert_eq!(came, Ok(true));
}
