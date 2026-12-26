use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};

use nonlinear_server::{Log, StandIn};
use nonlinear_wire::ServerFile;
use tempfile::TempDir;

use super::{Begun, Data as Found, at_work, begin, look};
use crate::given::{Data, Given, PORT};
use crate::quit::AtWork;

const LONG: Duration = Duration::from_secs(30);

fn given(dir: &TempDir, port: Option<u16>) -> Given {
    Given {
        data: Data::Test(dir.path().join("data")),
        port,
    }
}

fn quiet() -> Log {
    Log::new(|_| ())
}

fn start(given: &Given) -> Begun {
    let ended = |why| panic!("it ended by itself: {why}");
    begin(given, |_| Arc::new(StandIn::default()), quiet(), ended).unwrap()
}

/// Asks for the health as `non` does, and gives back whether this server answers.
fn is_found(data: &Path) -> Option<u16> {
    let ask = |port: u16, challenge: &str| {
        let mut to = TcpStream::connect(("127.0.0.1", port)).ok()?;
        let words = format!(
            "GET /v1/health HTTP/1.1\r\nhost: 127.0.0.1:{port}\r\nnonlinear-challenge: \
             {challenge}\r\nconnection: close\r\n\r\n"
        );
        to.write_all(words.as_bytes()).ok()?;
        let mut answer = String::new();
        to.read_to_string(&mut answer).ok()?;
        Some(answer.split_once("\r\n\r\n")?.1.to_owned())
    };
    ServerFile::find(data, ask).ok().map(|there| there.port)
}

#[test]
fn it_runs_until_it_is_told_to_stop_and_then_lets_go_of_the_folder() {
    let dir = TempDir::new().unwrap();
    let given = given(&dir, Some(0));
    let begun = start(&given);
    assert!(begun.is_new);
    let data = dir.path().join("data");
    let port = is_found(&data).expect("a server that can be found");
    assert_eq!(
        begun.running.ours.origin(),
        format!("http://127.0.0.1:{port}")
    );
    assert!(begun.running.key.starts_with("nlw_"));
    // Nobody else gets the folder meanwhile.
    let second = begin(&given, |_| Arc::new(StandIn::default()), quiet(), |_| ());
    let refused = second.err().unwrap().to_string();
    assert!(refused.contains("already open"), "{refused}");
    assert!(begun.running.stop());
    assert_eq!(is_found(&data), None);
    // It isn't new any more, and the key is another one.
    let again = start(&given);
    assert!(!again.is_new);
    assert!(again.running.stop());
}

/// Another program may have the usual port, or a copy for tests does.
#[test]
fn a_taken_port_gives_a_free_one_and_programs_find_it() {
    // Whoever has it: this test, or somebody else on this Mac.
    let taken = TcpListener::bind(("127.0.0.1", PORT));
    let dir = TempDir::new().unwrap();
    let begun = start(&given(&dir, None));
    let port = is_found(&dir.path().join("data")).unwrap();
    assert_ne!(port, PORT);
    assert!(begun.running.stop());
    drop(taken);
}

/// Whoever names a port wants that one.
#[test]
fn a_port_that_was_named_is_the_only_one() {
    let taken = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = taken.local_addr().unwrap().port();
    let dir = TempDir::new().unwrap();
    let given = given(&dir, Some(port));
    let refused = begin(&given, |_| Arc::new(StandIn::default()), quiet(), |_| ());
    let refused = refused.err().unwrap().to_string();
    assert!(refused.contains(&port.to_string()), "{refused}");
}

#[test]
fn a_folder_that_cant_be_used_is_told_before_anything_runs() {
    let dir = TempDir::new().unwrap();
    std::fs::write(dir.path().join("data"), "a file").unwrap();
    let ended = |_| panic!("it never ran");
    let refused = begin(
        &given(&dir, Some(0)),
        |_| Arc::new(StandIn::default()),
        quiet(),
        ended,
    );
    assert!(refused.is_err());
}

/// The folder is moved away while it runs.
#[test]
fn whoever_shows_the_windows_hears_that_it_ended_by_itself() {
    let dir = TempDir::new().unwrap();
    let (tell, told) = mpsc::channel();
    let tell = Mutex::new(tell);
    let given = given(&dir, Some(0));
    let begun = begin(
        &given,
        |_| Arc::new(StandIn::default()),
        quiet(),
        move |why| tell.lock().unwrap().send(why.to_string()).unwrap(),
    )
    .unwrap();
    let data = dir.path().join("data");
    std::fs::rename(&data, dir.path().join("elsewhere")).unwrap();
    // Any call notices it at once. Without one it would be the next round of the regular jobs.
    let port: u16 = begun
        .running
        .ours
        .origin()
        .rsplit_once(':')
        .unwrap()
        .1
        .parse()
        .unwrap();
    let words = format!(
        "POST /v1/call HTTP/1.1\r\nhost: 127.0.0.1:{port}\r\nauthorization: Bearer {}\r\n\
         content-type: application/json\r\nconnection: close\r\n",
        begun.running.key
    );
    let call = r#"{"request_id":"8c5b1a9e-6a4f-4a35-9f3c-0f2f9b3f6d11","place":{"program":"window","folder":"/"},"op":{"window":"basics"}}"#;
    let mut to = TcpStream::connect(("127.0.0.1", port)).unwrap();
    write!(to, "{words}content-length: {}\r\n\r\n{call}", call.len()).unwrap();
    let mut answer = String::new();
    to.read_to_string(&mut answer).unwrap();
    assert!(!answer.starts_with("HTTP/1.1 200"), "{answer}");
    let why = told.recv_timeout(LONG).unwrap();
    assert!(why.contains("moved"), "{why}");
    // There is nothing left to stop, and nobody waits.
    let since = Instant::now();
    assert!(begun.running.stop());
    assert!(since.elapsed() < Duration::from_secs(1));
}

#[test]
fn it_knows_who_would_be_left_alone() {
    let dir = TempDir::new().unwrap();
    let begun = start(&given(&dir, Some(0)));
    assert_eq!(at_work(&begun.running.store), AtWork::Agents(0));
    // The app itself never holds on to the folder. Something that is just ending may, for a
    // moment.
    let store = begun.running.store.clone();
    assert!(begun.running.stop());
    let since = Instant::now();
    while store.upgrade().is_some() {
        assert!(since.elapsed() < LONG);
        std::thread::yield_now();
    }
}

#[test]
fn looking_for_the_data_makes_nothing() {
    let dir = TempDir::new().unwrap();
    let data = dir.path().join("data");
    assert_eq!(look(&data), Found::NoFolder);
    assert!(!data.exists());
    std::fs::create_dir(&data).unwrap();
    assert_eq!(look(&data), Found::NoDatabase);
    // A folder that leads to a disk which isn't there.
    let link = dir.path().join("link");
    std::os::unix::fs::symlink(dir.path().join("disk"), &link).unwrap();
    assert_eq!(look(&link), Found::NoFolder);
    let begun = start(&given(&dir, Some(0)));
    assert_eq!(look(&data), Found::There);
    assert!(begun.running.stop());
    assert_eq!(look(&data), Found::There);
    std::fs::write(dir.path().join("a file"), "").unwrap();
    assert_eq!(look(&dir.path().join("a file")), Found::CantTell);
}
