//! Where a key can go, and what happens when a request fails or has to wait.

use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_linear::stand_in::{KEY, Reply, Server};
use nonlinear_linear::{Error, Memory, Secret, Stop};
use serde_json::json;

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
    let who = client.who(&Stop::default()).unwrap();
    assert_eq!(who.teams[0].id, "TST");
    assert_eq!(*waits.lock().unwrap(), [7, 60, 60, 60]);
}

#[test]
fn the_key_goes_to_linear_and_nowhere_else() {
    let other = Server::new(|_| Reply::text(200, "wrong place")).unwrap();
    let location = other.url("/stolen");
    let server = Server::new(move |r| match r.path.as_str() {
        "/file" => Reply::text(200, "abc"),
        "/upload" | "/twice" | "/signed?test=2" => {
            let next = if r.path == "/twice" {
                "/signed?test=2"
            } else {
                "/signed?test=1"
            };
            Reply::text(302, "ignore")
                .header("Location", &format!("http://{}{next}", r.headers["host"]))
        }
        "/signed?test=1" => {
            assert!(!r.headers.contains_key("authorization"));
            Reply::text(200, "xyz")
        }
        _ => Reply::text(307, "").header("Location", &location),
    })
    .unwrap();
    let client = server.linear();
    assert!(client.who(&Stop::default()).is_err());
    let mut out = Vec::new();
    assert_eq!(
        client
            .file(&server.url("/file"), &mut out, &Stop::default())
            .unwrap(),
        3
    );
    assert_eq!(out, b"abc");
    assert!(
        client
            .file(&server.url("/redirect"), &mut out, &Stop::default())
            .is_err()
    );
    assert!(
        client
            .file(&other.url("/file"), &mut out, &Stop::default())
            .is_err()
    );
    assert_eq!(other.calls(), 0);
    assert_eq!(server.calls(), 3);
    assert_eq!(
        client.file(&server.url("/upload"), &mut out, &Stop::default()),
        Ok(3)
    );
    assert_eq!(out, b"abcxyz");
    assert_eq!(
        client.file(&server.url("/twice"), &mut out, &Stop::default()),
        Err(Error::Redirect)
    );
    assert!(
        !server
            .requests()
            .last()
            .unwrap()
            .headers
            .contains_key("authorization")
    );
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
    log::set_max_level(log::LevelFilter::Trace);
    let server = Server::new(|_| {
        Reply::json(
            400,
            json!({"errors":[{"message":format!("{KEY} private-words")}]}),
        )
        .header("Server", "private-words")
    })
    .unwrap();
    let client = server.linear();
    let key = Secret::new(KEY.into()).unwrap();
    assert_eq!(format!("{key:?}"), "a key");
    for error in [
        client.check_key().unwrap_err().0,
        client.who(&Stop::default()).err().unwrap(),
        client
            .file(
                &server.url("/private-words"),
                &mut Vec::new(),
                &Stop::default(),
            )
            .unwrap_err(),
        Secret::new(format!("{KEY}\nprivate-words")).unwrap_err(),
    ] {
        let text = format!("{error} {error:?} {}", LOGS.0.lock().unwrap());
        assert!(!text.contains(KEY) && !text.contains("private-words"));
    }
    assert!(server.calls() >= 2);
}

#[test]
fn a_key_that_was_taken_away_says_so() {
    let server = Server::new(|_| Reply::text(401, "")).unwrap();
    assert!(matches!(
        server.linear().who(&Stop::default()),
        Err(Error::Key)
    ));
    let server = Server::new(|_| {
        Reply::json(
            200,
            json!({"errors":[{"extensions":{"code":"UNAUTHENTICATED"}}]}),
        )
    })
    .unwrap();
    assert!(matches!(
        server.linear().who(&Stop::default()),
        Err(Error::Key)
    ));
    let server = Server::new(|r| r.sample(0, 0, 0)).unwrap();
    assert!(matches!(
        server.linear().fetch(
            &["other".into()],
            &Memory::default(),
            &|_| {},
            &Stop::default()
        ),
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
        let handle = thread::spawn(move || {
            client.fetch(&["TST".into()], &Memory::default(), &|_| {}, &signal)
        });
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
fn non_has_no_tls() {
    // Only the tests of non bring in the server, which uses TLS for Linear.
    let result = Command::new(env!("CARGO"))
        .args(["tree", "--locked", "-p", "non", "-e", "features,no-dev"])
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
    assert_eq!(
        client
            .file(&server.url("/file"), &mut out, &Stop::default())
            .unwrap(),
        3
    );
    assert_eq!(out, b"abc");
    assert_eq!(*waits.lock().unwrap(), [3]);
}

#[test]
fn waits_use_server_time_are_bounded_and_are_announced() {
    let mut n = 0;
    let server = Server::new(move |_| {
        n += 1;
        let limited = Reply::text(429, "").header("Date", "Fri, 15 May 2015 15:34:21 GMT");
        match n {
            1 => limited
                .header("X-RateLimit-Requests-Reset", "1431704071000")
                .header("X-RateLimit-Endpoint-Requests-Reset", "1431704091000"),
            2 => limited.header("Retry-After", "1"),
            3 => limited.header("Retry-After", "18446744073709551615"),
            4 => limited.header("X-RateLimit-Requests-Reset", "1431704061"),
            _ => Reply::error(401, "UNAUTHENTICATED"),
        }
    })
    .unwrap();
    let mut linear = server.linear();
    let waits = Arc::new(Mutex::new(Vec::new()));
    linear.record_waits(5000, waits.clone());
    let seen = std::cell::RefCell::new(Vec::new());
    assert!(matches!(
        linear.fetch(
            &["TST".into()],
            &Memory::default(),
            &|p| seen.borrow_mut().push(p.waits_until),
            &Stop::default()
        ),
        Err(Error::Key)
    ));
    assert_eq!(*waits.lock().unwrap(), [30, 60, 3900, 60]);
    assert_eq!(
        *seen.borrow(),
        [Some(35000), Some(95000), Some(3995000), Some(4055000)]
    );
}

#[test]
fn retry_after_can_be_a_date_on_the_servers_clock() {
    let mut limited = true;
    let server = Server::new(move |r| {
        if std::mem::take(&mut limited) {
            Reply::text(429, "")
                .header("Date", "Fri, 15 May 2015 15:34:21 GMT")
                .header("Retry-After", "Fri, 15 May 2015 15:34:32 GMT")
        } else {
            r.sample(0, 0, 0)
        }
    })
    .unwrap();
    let mut client = server.linear();
    let waits = Arc::new(Mutex::new(Vec::new()));
    client.record_waits(5000, waits.clone());
    client.who(&Stop::default()).unwrap();
    assert_eq!(*waits.lock().unwrap(), [11]);
}

#[test]
fn only_spent_limits_hold_up_the_copy() {
    let mut limited = true;
    let server = Server::new(move |r| {
        if std::mem::take(&mut limited) {
            Reply::text(429, "")
                .header("X-RateLimit-Complexity-Remaining", "0")
                .header("X-RateLimit-Complexity-Reset", "12001")
                .header("X-RateLimit-Requests-Remaining", "100")
                .header("X-RateLimit-Requests-Reset", "3605000")
        } else {
            r.sample(0, 0, 0)
        }
    })
    .unwrap();
    let mut client = server.linear();
    let waits = Arc::new(Mutex::new(Vec::new()));
    client.record_waits(5000, waits.clone());
    client.who(&Stop::default()).unwrap();
    assert_eq!(*waits.lock().unwrap(), [8]);
}

#[test]
fn a_dropped_connection_and_server_errors_have_separate_retries() {
    for drop_at in [1, 3] {
        let mut n = 0;
        let server = Server::new(move |r| {
            n += 1;
            match n {
                _ if n == drop_at => Reply::Disconnect,
                1..=3 => Reply::text(502, ""),
                _ => r.sample(0, 0, 0),
            }
        })
        .unwrap();
        let mut client = server.linear();
        let waits = Arc::new(Mutex::new(Vec::new()));
        client.record_waits(0, waits.clone());
        client.who(&Stop::default()).unwrap();
        assert_eq!(*waits.lock().unwrap(), [1, 2]);
        assert_eq!(server.calls(), 4);
    }
}

#[test]
fn a_server_failure_is_retried_and_named_if_it_persists() {
    for temporary in [true, false] {
        let mut n = 0;
        let server = Server::new(move |r| {
            n += 1;
            if temporary && n == 2 {
                r.sample(0, 0, 0)
            } else {
                Reply::text(502, "")
            }
        })
        .unwrap();
        let mut client = server.linear();
        client.record_waits(0, Default::default());
        if temporary {
            assert!(client.who(&Stop::default()).is_ok());
        } else {
            assert!(matches!(client.who(&Stop::default()), Err(Error::Server)));
        }
        assert_eq!(server.calls(), if temporary { 2 } else { 3 });
    }
}

#[test]
fn files_retry_into_an_empty_destination_and_distinguish_failures() {
    let (mut n, mut asked) = (0, 0);
    let server = Server::new(move |r| match r.path.as_str() {
        "/retry" => {
            n += 1;
            match n {
                1 => Reply::text(503, ""),
                2 => Reply::text(200, "abcdef").cut(3),
                _ => Reply::text(200, "abcdef"),
            }
        }
        "/gone" => Reply::text(410, "private-words"),
        "/unauthorized" => Reply::text(401, ""),
        "/denied" => Reply::text(403, ""),
        "/lost" => Reply::text(200, "abcd").cut(1),
        "/redirect" => Reply::text(302, "").header("Location", "https://elsewhere.invalid"),
        // Whether the key still works. The first time it does.
        _ if r.name == "KeyOwner" => {
            asked += 1;
            match asked {
                1 => Reply::text(
                    200,
                    r#"{"data":{"viewer":{"name":"A"},"organization":{"name":"B"}}}"#,
                ),
                _ => Reply::error(401, "UNAUTHENTICATED"),
            }
        }
        _ => Reply::text(200, "abc"),
    })
    .unwrap();
    let mut client = server.linear();
    client.record_waits(0, Default::default());
    let mut bytes = Vec::new();
    let stop = Stop::default();
    for (path, error) in [
        ("/gone", Error::Gone),
        ("/unauthorized", Error::Gone),
        ("/unauthorized", Error::Key),
        ("/denied", Error::Gone),
        ("/lost", Error::Connection),
        ("/redirect", Error::Redirect),
    ] {
        assert_eq!(
            client.file(&server.url(path), &mut bytes, &stop),
            Err(error)
        );
        assert!(bytes.is_empty());
    }
    assert_eq!(
        client.file(&server.url("/ok"), &mut &mut [0u8; 1][..], &stop),
        Err(Error::Disk)
    );
    assert_eq!(client.file(&server.url("/retry"), &mut bytes, &stop), Ok(6));
    assert_eq!(bytes, b"abcdef");
}

#[test]
fn who_and_files_can_stop_during_waits_and_silent_reads() {
    for path in ["/who", "/wait", "/silent"] {
        let (tx, rx) = std::sync::mpsc::channel();
        let server = Server::new(move |_| {
            tx.send(()).unwrap();
            if path == "/silent" {
                Reply::text(200, "ab").slow(1, Duration::from_secs(3))
            } else {
                Reply::text(429, "").header("Retry-After", "3600")
            }
        })
        .unwrap();
        let client = server.linear();
        let url = server.url(path);
        let stop = Arc::new(Stop::default());
        let signal = stop.clone();
        let worker = thread::spawn(move || {
            if path == "/who" {
                client.who(&signal).map(|_| ())
            } else {
                client.file(&url, &mut Vec::new(), &signal).map(|_| ())
            }
        });
        rx.recv_timeout(Duration::from_secs(10)).unwrap();
        if path != "/silent" {
            let start = Instant::now();
            while stop.waits_until().is_none() {
                assert!(start.elapsed() < Duration::from_secs(5));
                thread::sleep(Duration::from_millis(10));
            }
        }
        let start = Instant::now();
        stop.stop();
        assert_eq!(worker.join().unwrap(), Err(Error::Stopped));
        assert!(stop.waits_until().is_none());
        assert!(start.elapsed() < Duration::from_secs(2));
    }
}

#[test]
#[ignore = "deliberately takes more than a minute"]
fn a_file_can_take_more_than_a_minute() {
    let server =
        Server::new(|_| Reply::text(200, &"x".repeat(70000)).slow(1000, Duration::from_secs(1)))
            .unwrap();
    let mut bytes = Vec::new();
    assert_eq!(
        server
            .linear()
            .file(&server.url("/file"), &mut bytes, &Stop::default()),
        Ok(70000)
    );
    assert_eq!(bytes.len(), 70000);
}

#[test]
fn pasting_a_key_trims_only_the_edges() {
    assert!(Secret::new(format!("  {KEY}\r\n")).is_ok());
    for text in ["  ", "a b", "a\nb"] {
        assert!(Secret::new(text.into()).is_err());
    }
}

#[test]
fn a_refused_file_isnt_a_lost_connection() {
    for status in [400, 402, 408, 416, 451] {
        let server = Server::new(move |_| Reply::text(status, "")).unwrap();
        let mut client = server.linear();
        client.record_waits(0, Default::default());
        assert_eq!(
            client.file(&server.url("/file"), &mut Vec::new(), &Stop::default()),
            Err(Error::Refused),
            "{status}"
        );
        assert_eq!(server.calls(), 1);
    }
}
