//! Where a key can go, and what happens when a request fails or has to wait.

use std::collections::BTreeMap;
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_linear::stand_in::{KEY, Reply, Server};
use nonlinear_linear::{Error, Key, Keys, Kind, Mark, Page, Raw, Stop};
use serde_json::json;

struct Empty;

impl Raw for Empty {
    fn keep(&self, _: &Page) -> Result<(), Error> {
        panic!("nothing should be kept")
    }
    fn marks(&self) -> Result<BTreeMap<(Kind, String), Mark>, Error> {
        Ok(BTreeMap::new())
    }
}

#[test]
fn a_limit_is_waited_for() {
    let mut n = 0;
    let server = Server::new(move |r| {
        n += 1;
        let limited = json!({"errors":[{"extensions":{"code":"RATELIMITED"}}]});
        match n {
            1 => Reply::text(429, "slow down").header("Retry-After", "7"),
            2 => Reply::json(400, limited).header("X-RateLimit-Complexity-Reset", "1012010"),
            3 => Reply::json(200, limited),
            4 => Reply::text(429, "").header("X-RateLimit-Requests-Reset", "1020000"),
            _ => r.sample(0, 0, 0),
        }
    })
    .unwrap();
    let mut client = server.linear();
    let waits = Arc::new(Mutex::new(Vec::new()));
    client.record_waits(1_000_000, waits.clone());
    let who = client.who().unwrap();
    assert_eq!(who.teams[0].id, "TST");
    assert_eq!(*waits.lock().unwrap(), [7, 13, 60, 20]);
}

#[test]
fn the_key_goes_to_linear_and_nowhere_else() {
    let other = Server::new(|_| Reply::text(200, "wrong place")).unwrap();
    let location = other.url("/stolen");
    let server = Server::new(move |r| {
        if r.path == "/file" {
            Reply::text(200, "abc")
        } else {
            Reply::text(307, "").header("Location", &location)
        }
    })
    .unwrap();
    let client = server.linear();
    assert!(client.who().is_err());
    let mut out = Vec::new();
    assert_eq!(client.file(&server.url("/file"), &mut out).unwrap(), 3);
    assert_eq!(out, b"abc");
    assert!(client.file(&server.url("/redirect"), &mut out).is_err());
    assert!(client.file(&other.url("/file"), &mut out).is_err());
    assert_eq!(other.calls(), 0);
    assert_eq!(server.calls(), 3);
}

#[test]
fn the_key_is_in_no_log_and_no_error() {
    struct Logs(Mutex<String>);
    impl log::Log for Logs {
        fn enabled(&self, _: &log::Metadata) -> bool {
            true
        }
        fn log(&self, r: &log::Record) {
            self.0.lock().unwrap().push_str(&r.args().to_string());
        }
        fn flush(&self) {}
    }
    static LOGS: Logs = Logs(Mutex::new(String::new()));
    log::set_logger(&LOGS).unwrap();
    // More detailed HTTP logging prevents the request altogether (see lib.rs).
    log::set_max_level(log::LevelFilter::Info);
    let server = Server::new(|_| {
        Reply::json(
            400,
            json!({"errors":[{"message":format!("{KEY} private-words")}]}),
        )
        .header("Server", "private-words")
    })
    .unwrap();
    let client = server.linear();
    let key = Key::new(KEY.into()).unwrap();
    assert_eq!(format!("{key:?}"), "a key");
    let keys = Keys::memory().unwrap();
    assert!(keys.read().unwrap().is_none());
    keys.save(&key).unwrap();
    assert!(keys.read().unwrap().is_some());
    keys.forget().unwrap();
    assert!(keys.read().unwrap().is_none());
    for error in [
        client.who().err().unwrap(),
        client
            .file(&server.url("/private-words"), &mut Vec::new())
            .unwrap_err(),
        Key::new(format!("{KEY}\nprivate-words")).unwrap_err(),
    ] {
        let text = format!("{error} {error:?} {}", LOGS.0.lock().unwrap());
        assert!(!text.contains(KEY) && !text.contains("private-words"));
    }
    assert!(server.calls() >= 2);
}

#[test]
fn a_key_that_was_taken_away_says_so() {
    let server = Server::new(|_| Reply::text(401, "")).unwrap();
    assert!(matches!(server.linear().who(), Err(Error::Key)));
    let server = Server::new(|_| {
        Reply::json(
            200,
            json!({"errors":[{"extensions":{"code":"UNAUTHENTICATED"}}]}),
        )
    })
    .unwrap();
    assert!(matches!(server.linear().who(), Err(Error::Key)));
    let server = Server::new(|r| r.sample(0, 0, 0)).unwrap();
    assert!(matches!(
        server
            .linear()
            .fetch(&["other".into()], &Empty, &|_| {}, &Stop::default()),
        Err(Error::Team)
    ));
}

#[test]
fn stopping_stops_within_two_seconds() {
    for stall in [false, true] {
        let server = Server::new(move |_| {
            if stall {
                thread::sleep(Duration::from_secs(3));
            }
            Reply::text(429, "").header("Retry-After", "60")
        })
        .unwrap();
        let stop = Arc::new(Stop::default());
        let signal = stop.clone();
        let client = server.linear();
        let handle = thread::spawn(move || client.fetch(&["TST".into()], &Empty, &|_| {}, &signal));
        let start = Instant::now();
        while server.calls() == 0 {
            assert!(start.elapsed() < Duration::from_secs(5));
            thread::sleep(Duration::from_millis(10));
        }
        thread::sleep(Duration::from_millis(50));
        let now = Instant::now();
        stop.stop();
        assert!(matches!(handle.join().unwrap(), Err(Error::Stopped)));
        assert!(now.elapsed() < Duration::from_secs(2));
    }
}

#[test]
fn non_still_has_no_tls() {
    let result = Command::new(env!("CARGO"))
        .args(["tree", "--locked", "-p", "non", "-e", "features"])
        .output()
        .unwrap();
    assert!(result.status.success());
    let tree = String::from_utf8(result.stdout).unwrap();
    assert!(tree.contains("ureq v"));
    assert!(!tree.contains("native-tls") && !tree.contains("rustls"));
}

#[test]
fn a_file_waits_before_writing_anything() {
    let mut limited = true;
    let server = Server::new(move |_| {
        if std::mem::take(&mut limited) {
            Reply::text(429, "private-words").header("Retry-After", "3")
        } else {
            Reply::text(200, "abc")
        }
    })
    .unwrap();
    let mut client = server.linear();
    let waits = Arc::new(Mutex::new(Vec::new()));
    client.record_waits(0, waits.clone());
    let mut out = Vec::new();
    assert_eq!(client.file(&server.url("/file"), &mut out).unwrap(), 3);
    assert_eq!(out, b"abc");
    assert_eq!(*waits.lock().unwrap(), [3]);
}
