#![allow(clippy::unwrap_used)]

use std::net::TcpListener;
use std::sync::Arc;
use std::time::Instant;

use super::*;

#[test]
fn it_isnt_waited_for_ever_until_somebody_answers() {
    // It listens, and never takes a connection. So nobody can say whose it is.
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let program = Arc::new(Begun::default());
    program.set(std::process::id().cast_signed());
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
        proves(&hangs_up, SAYS_WHO, || false),
        Err(NoReach::BrokeOff)
    );
    gone.join().unwrap();
    let short = Duration::from_millis(300);
    let (tell, told) = std::sync::mpsc::channel();
    let asked = reach.clone();
    std::thread::spawn(move || tell.send(proves(&asked, short, || false)));
    let said = told.recv_timeout(SAYS_WHO / 3);
    assert_eq!(said, Ok(Err(NoReach::NotSaid)));
    // And whoever stops it doesn't wait at all.
    assert_eq!(proves(&reach, SAYS_WHO, || true), Err(NoReach::BrokeOff));
    assert!(since.elapsed() < SAYS_WHO / 2);
}
