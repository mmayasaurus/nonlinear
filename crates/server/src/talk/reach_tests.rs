#![allow(clippy::unwrap_used)]

use std::net::TcpListener;
use std::sync::Arc;
use std::time::Instant;

use super::*;

#[test]
fn a_port_without_a_program_gets_no_request() {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let reach = Reach {
        door: Door::Here(listener.local_addr().unwrap()),
        key: None,
        only: None,
    };
    let short = Duration::from_millis(100);
    // Even a readiness check must name the program before asking.
    let _ = look(&reach, "/ready", short);
    listener.set_nonblocking(true).unwrap();
    assert!(listener.accept().is_err());
    assert_eq!(
        ready(&reach, "/ready", short, short, || false),
        Err(NoReach::NotSaid)
    );
}

#[test]
fn a_readiness_check_goes_only_to_the_program_that_took_the_connection() {
    use std::io::{BufRead, BufReader, Write};

    for ours in [false, true] {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let program = Arc::new(Begun::here());
        if !ours {
            program.set(i32::MAX);
        }
        let reach = Reach {
            door: Door::Here(listener.local_addr().unwrap()),
            key: Some(Arc::new(crate::safe::Secret::new(vec![b'x']))),
            only: Some(program),
        };
        let heard = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut lines = BufReader::new(&stream).lines().map(Result::unwrap);
            let request = lines
                .by_ref()
                .take_while(|line| !line.is_empty())
                .collect::<Vec<_>>();
            if !request.is_empty() {
                stream
                    .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n")
                    .unwrap();
            }
            request
        });
        let result = ready(&reach, "/ready", SAYS_WHO, SAYS_WHO, || false);
        let request = heard.join().unwrap();
        if ours {
            assert_eq!(result, Ok(true));
            assert_eq!(request[0], "GET /ready HTTP/1.1");
            assert!(!request.join(" ").to_lowercase().contains("authorization"));
        } else {
            assert_eq!(result, Err(NoReach::SomebodyElse));
            assert!(request.is_empty());
        }
    }
}

#[test]
fn it_isnt_waited_for_ever_until_somebody_answers() {
    // It listens, and never takes a connection. So nobody can say whose it is.
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let program = Arc::new(Begun::here());
    let reach = Reach {
        door: Door::Here(listener.local_addr().unwrap()),
        key: None,
        only: Some(program),
    };
    let since = Instant::now();
    // One that hangs up at once can't be known either.
    let short_one = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let hangs_up = Reach {
        door: Door::Here(short_one.local_addr().unwrap()),
        ..reach.clone()
    };
    let gone = std::thread::spawn(move || drop(short_one.accept()));
    assert_ne!(
        ready(&hangs_up, "/ready", SAYS_WHO, SAYS_WHO, || false),
        Err(NoReach::BrokeOff)
    );
    gone.join().unwrap();
    let short = Duration::from_millis(300);
    let (tell, told) = std::sync::mpsc::channel();
    let asked = reach.clone();
    std::thread::spawn(move || tell.send(ready(&asked, "/ready", short, short, || false)));
    let said = told.recv_timeout(SAYS_WHO / 3);
    assert_eq!(said, Ok(Err(NoReach::NotSaid)));
    // And whoever stops it doesn't wait at all.
    assert_eq!(
        ready(&reach, "/ready", SAYS_WHO, SAYS_WHO, || true),
        Err(NoReach::BrokeOff)
    );
    assert!(since.elapsed() < SAYS_WHO / 2);
}
