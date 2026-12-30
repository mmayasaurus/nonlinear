use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::process::Command;
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread::{self, ThreadId};
use std::time::{Duration, Instant};

use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{CantUse, Change, CoreError, Edit, Field, What};
use nonlinear_server::{Desk, Log, Places, StandIn};
use nonlinear_wire::{SERVER_FILE, ServerFile};
use serde_json::json;
use tempfile::TempDir;

use super::{
    Begun, Held, Hold, Running, answers, asks_github, at_work, begin, close_last, has_issue,
};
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

/// One that runs until the test stops it.
struct Started {
    is_new: bool,
    running: Running,
    hold: Hold,
    /// Gone without a word when the server is over and nobody was told that it ended by itself.
    ended: Receiver<(String, Option<CantUse>)>,
}

fn start(given: &Given) -> Started {
    let (tell, ended) = mpsc::channel();
    // A panic in here would be in the server's thread, where no test sees it.
    let by_itself = move |why: CoreError| {
        let words = why.to_string();
        let kind = match why {
            CoreError::CantUse { why, .. } => Some(why),
            _ => None,
        };
        tell.send((words, kind)).unwrap();
    };
    let hold = Hold::default();
    let desk = |_: &Path| -> Arc<dyn Desk> { Arc::new(StandIn::default()) };
    let begun = begin(
        given,
        hold.take(LONG).unwrap(),
        true,
        desk,
        quiet(),
        by_itself,
    );
    let Begun { running, is_new } = begun.unwrap();
    Started {
        is_new,
        running,
        hold,
        ended,
    }
}

impl Started {
    fn stop(self) {
        assert!(self.running.stop());
        let heard = self.ended.recv_timeout(LONG);
        assert_eq!(heard, Err(RecvTimeoutError::Disconnected));
        assert!(self.hold.end(LONG));
    }
}

/// What a server gets that knows of no other one.
fn free() -> Held {
    Hold::default().take(LONG).unwrap()
}

/// Why another one can't start.
fn refused(given: &Given) -> String {
    let desk = |_: &Path| -> Arc<dyn Desk> { Arc::new(StandIn::default()) };
    let begun = begin(given, free(), true, desk, quiet(), |_| ());
    begun.err().unwrap().to_string()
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
    let refused = refused(&given);
    assert!(refused.contains("already open"), "{refused}");
    begun.stop();
    assert_eq!(is_found(&data), None);
    // It isn't new any more, and the key is another one.
    let again = start(&given);
    assert!(!again.is_new);
    again.stop();
}

/// A connection can end without a word. Whoever took that for an answer would open a window on a
/// server that isn't there yet.
#[test]
fn only_a_word_from_the_server_is_an_answer() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let (tell, told) = mpsc::channel();
    let (go, gone) = mpsc::channel::<()>();
    let heard = tell.clone();
    thread::spawn(move || {
        for _ in 0..2 {
            drop(listener.accept().unwrap());
        }
        let (mut last, _) = listener.accept().unwrap();
        tell.send("asked again").unwrap();
        gone.recv().unwrap();
        last.write_all(b"H").unwrap();
    });
    let runtime = tokio::runtime::Runtime::new().unwrap();
    runtime.spawn(async move {
        answers(port).await;
        heard.send("an answer").unwrap();
    });
    assert_eq!(told.recv_timeout(LONG), Ok("asked again"));
    go.send(()).unwrap();
    assert_eq!(told.recv_timeout(LONG), Ok("an answer"));
}

/// Another program may have the usual port, or a copy for tests does.
#[test]
fn a_taken_port_gives_a_free_one_and_programs_find_it() {
    // Another test can let go between here and the start. Hold the port ourselves.
    let since = Instant::now();
    let taken = loop {
        match TcpListener::bind(("127.0.0.1", PORT)) {
            Ok(listener) => break listener,
            Err(error)
                if error.kind() == std::io::ErrorKind::AddrInUse && since.elapsed() < LONG =>
            {
                thread::sleep(Duration::from_millis(10));
            }
            Err(error) => panic!("Couldn't hold port {PORT} for the test: {error}"),
        }
    };
    let dir = TempDir::new().unwrap();
    let begun = start(&given(&dir, None));
    let port = is_found(&dir.path().join("data")).unwrap();
    assert_ne!(port, PORT);
    begun.stop();
    drop(taken);
}

/// Whoever names a port wants that one.
#[test]
fn a_port_that_was_named_is_the_only_one() {
    let taken = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = taken.local_addr().unwrap().port();
    let dir = TempDir::new().unwrap();
    let given = given(&dir, Some(port));
    let refused = refused(&given);
    assert!(refused.contains(&port.to_string()), "{refused}");
}

#[test]
fn a_folder_that_cant_be_used_is_told_before_anything_runs() {
    let dir = TempDir::new().unwrap();
    std::fs::write(dir.path().join("data"), "a file").unwrap();
    let (tell, told) = mpsc::channel();
    let refused = begin(
        &given(&dir, Some(0)),
        free(),
        true,
        |_| Arc::new(StandIn::default()),
        quiet(),
        move |_| tell.send(()).unwrap(),
    );
    assert!(refused.is_err());
    // It never ran, so it didn't end either.
    assert_eq!(told.recv_timeout(LONG), Err(RecvTimeoutError::Disconnected));
}

/// `gh` has the owner's sign-in. Only the app that opens the everyday folder may use it, and
/// that has the places of the owner's programs.
#[test]
fn a_copy_never_asks_github() {
    let dir = TempDir::new().unwrap();
    let given = given(&dir, Some(0));
    assert!(asks_github(given.data.places().as_ref()).gh.is_empty());
    let begun = start(&given);
    let store = begun.running.store.upgrade().unwrap();
    store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    let link = Edit {
        what: What::Team("TST".into()),
        changes: vec![Change {
            field: Field::Repos,
            from: json!([]),
            to: json!(["somebody/something"]),
        }],
    };
    store.edit(&owner_ctx(), &[link]).unwrap();
    drop(store);
    // The page about it is open too.
    let port = port_of(&begun);
    let answer = calls(port, &begun.running.key, r#"{"window":"github"}"#).unwrap();
    assert!(answer.starts_with("HTTP/1.1 200"), "{answer}");
    assert!(answer.contains(r#""gh":"off""#), "{answer}");
    assert!(answer.contains("somebody/something"), "{answer}");
    begun.stop();

    // The owner's app looks for it where their other programs are.
    let places = Places::under(Path::new("/h"));
    let gh = asks_github(Some(&places)).gh;
    assert_eq!(gh, [Path::new("/h/.local/bin/gh")]);
}

fn port_of(begun: &Started) -> u16 {
    let origin = begun.running.ours.origin();
    origin.rsplit_once(':').unwrap().1.parse().unwrap()
}

/// A call by the window, and everything that comes back.
fn calls(port: u16, key: &str, op: &str) -> std::io::Result<String> {
    let id = "8c5b1a9e-6a4f-4a35-9f3c-0f2f9b3f6d11";
    let place = r#"{"program":"window","folder":"/"}"#;
    let call = format!(r#"{{"request_id":"{id}","place":{place},"op":{op}}}"#);
    let mut to = TcpStream::connect(("127.0.0.1", port))?;
    to.set_read_timeout(Some(LONG))?;
    write!(
        to,
        "POST /v1/call HTTP/1.1\r\nhost: 127.0.0.1:{port}\r\nauthorization: Bearer {key}\r\n\
         content-type: application/json\r\nconnection: close\r\n\
         content-length: {}\r\n\r\n{call}",
        call.len()
    )?;
    let mut answer = String::new();
    to.read_to_string(&mut answer)?;
    Ok(answer)
}

/// Something is moved away while it runs. The app has words of its own for each.
#[test]
fn whoever_shows_the_windows_hears_that_it_ended_by_itself() {
    let all_is_saved = true;
    for (what, expected) in [
        ("data", CantUse::FolderMoved),
        ("data/nonlinear.db", CantUse::FolderMoved),
        ("data/nonlinear.db-wal", CantUse::LogMoved { all_is_saved }),
    ] {
        let dir = TempDir::new().unwrap();
        let begun = start(&given(&dir, Some(0)));
        std::fs::rename(dir.path().join(what), dir.path().join("elsewhere")).unwrap();
        // Any call notices it at once. Without one it would be the next round of the regular jobs.
        let port = port_of(&begun);
        // Nobody answers if one of those jobs was faster.
        if let Ok(answer) = calls(port, &begun.running.key, r#"{"window":"basics"}"#) {
            assert!(!answer.starts_with("HTTP/1.1 200"), "{answer}");
            assert!(!answer.contains("NONLINEAR_HOME"), "{answer}");
        }
        let (why, kind) = begun.ended.recv_timeout(LONG).unwrap();
        assert!(why.contains("moved"), "{why}");
        assert_eq!(kind, Some(expected), "{what}");
        // There is nothing left to stop, and nobody waits.
        let since = Instant::now();
        assert!(begun.running.stop());
        assert!(since.elapsed() < Duration::from_secs(1));
        assert!(begun.hold.end(LONG));
    }
}

#[test]
fn it_knows_who_would_be_left_alone() {
    let dir = TempDir::new().unwrap();
    let begun = start(&given(&dir, Some(0)));
    assert_eq!(at_work(&begun.running.store), AtWork::Agents(0));
    // Looking doesn't keep the folder.
    let store = begun.running.store.clone();
    begun.stop();
    assert_eq!(at_work(&store), AtWork::Agents(0));
}

/// A round of the regular jobs waits for the disk, and the server is over before it.
#[test]
fn the_next_start_waits_until_the_last_one_has_let_go() {
    let dir = TempDir::new().unwrap();
    let given = given(&dir, Some(0));
    let Started { running, hold, .. } = start(&given);
    let round = running.store.upgrade().unwrap();
    assert!(running.stop());
    // Whoever opened it now would hear that another copy has it.
    assert!(hold.take(Duration::from_millis(100)).is_none());
    let refused = refused(&given);
    assert!(refused.contains("already open"), "{refused}");
    let (say, said) = mpsc::channel();
    let waiting = thread::spawn(move || {
        let held = hold.take(LONG);
        say.send(held.is_some()).unwrap();
        // It has it from the same moment on.
        assert!(!hold.end(Duration::from_millis(100)));
        drop(held);
        assert!(hold.end(LONG));
    });
    let early = said.recv_timeout(Duration::from_millis(200));
    assert_eq!(early, Err(RecvTimeoutError::Timeout));
    drop(round);
    assert_eq!(said.recv_timeout(LONG), Ok(true));
    waiting.join().unwrap();
    start(&given).stop();
}

/// The app ends, and a disk that never answers still holds up a thread that has the store. The
/// Mac can't end such a program. The next one may not hear that Nonlinear is already open.
#[test]
fn the_next_app_gets_the_folder_from_one_that_cant_end() {
    let dir = TempDir::new().unwrap();
    let given = given(&dir, Some(0));
    let Started { running, hold, .. } = start(&given);
    let stuck = running.store.upgrade().unwrap();
    assert!(running.stop());
    assert!(refused(&given).contains("already open"));
    assert!(!hold.end(Duration::from_millis(100)));
    let next = start(&given);
    assert!(!next.is_new);
    drop(stuck);
    next.stop();
}

/// Of many who wait, one gets it at a time.
#[test]
fn the_folder_is_never_given_to_two() {
    let (hold, inside) = (Hold::default(), AtomicU32::new(0));
    thread::scope(|all| {
        for _ in 0..4 {
            all.spawn(|| {
                for _ in 0..50 {
                    let held = hold.take(LONG).unwrap();
                    assert_eq!(inside.fetch_add(1, Ordering::SeqCst), 0);
                    thread::yield_now();
                    inside.fetch_sub(1, Ordering::SeqCst);
                    drop(held);
                }
            });
        }
    });
}

/// Whoever is waiting for the folder gives up at once, and nobody gets it any more.
#[test]
fn when_the_app_ends_no_server_begins() {
    let hold = Hold::default();
    let held = hold.take(LONG).unwrap();
    thread::scope(|all| {
        let waits = all.spawn(|| hold.take(LONG).is_none());
        thread::sleep(Duration::from_millis(50));
        let since = Instant::now();
        assert!(!hold.end(Duration::from_millis(100)));
        assert!(waits.join().unwrap());
        assert!(since.elapsed() < LONG / 2);
    });
    drop(held);
    assert!(hold.end(LONG));
    assert!(hold.take(LONG).is_none());
}

/// `server.json` can stay behind for a good reason: the next start has to look closer then. One
/// that fails before it has written its own leaves that to the start after it.
#[test]
fn a_server_that_never_came_up_leaves_the_file_of_the_one_before_it() {
    let dir = TempDir::new().unwrap();
    let given = given(&dir, Some(0));
    let data = dir.path().join("data");
    let file = data.join(SERVER_FILE);
    let begun = start(&given);
    let of_the_first = std::fs::read(&file).unwrap();
    begun.stop();
    assert!(!file.exists());
    // Both servers are of this process, so its number doesn't tell them apart.
    std::fs::write(&file, &of_the_first).unwrap();
    // Each start writes the keys anew. With that file locked, as the Finder does it, a start
    // opens the database and can't go on.
    let lock = |flag: &str| {
        let mut chflags = Command::new("/usr/bin/chflags");
        let done = chflags.arg(flag).arg(data.join("keys.json")).status();
        assert!(done.unwrap().success());
    };
    lock("uchg");
    let hold = Hold::default();
    let desk = |_: &Path| -> Arc<dyn Desk> { Arc::new(StandIn::default()) };
    let begun = begin(
        &given,
        hold.take(LONG).unwrap(),
        true,
        desk,
        quiet(),
        |_| (),
    );
    let has_ended = hold.end(LONG);
    lock("nouchg");
    assert!(has_ended);
    let why = begun.err().unwrap().to_string();
    assert!(why.contains("keys.json"), "{why}");
    let is_still_there = std::fs::read(&file).is_ok_and(|now| now == of_the_first);
    assert!(is_still_there);
}

/// Says which thread closes it.
struct Closed(Sender<ThreadId>);

impl Drop for Closed {
    fn drop(&mut self) {
        self.0.send(thread::current().id()).unwrap();
    }
}

/// Nobody has it any more while the last one is still closing it. So whoever says that it is
/// closed has to have done that.
#[test]
fn whoever_waits_for_it_closes_it() {
    let (tell, told) = mpsc::channel();
    let mine = Arc::new(Closed(tell));
    let other = Arc::clone(&mine);
    let waiting = thread::spawn(move || close_last(mine, drop));
    thread::sleep(Duration::from_millis(50));
    assert!(!waiting.is_finished());
    drop(other);
    let id = waiting.thread().id();
    waiting.join().unwrap();
    assert_eq!(told.try_recv(), Ok(id));
}

/// Somebody may put the backups back in the moment between the first look and the opening.
#[test]
fn what_comes_back_before_the_folder_is_held_counts_too() {
    let dir = TempDir::new().unwrap();
    let given = given(&dir, Some(0));
    let data = dir.path().join("data");
    std::fs::create_dir_all(data.join("backups/2026-12-24T10-12-00Z")).unwrap();
    let desk = |_: &Path| -> Arc<dyn Desk> { Arc::new(StandIn::default()) };
    let may_begin = true;
    let why = begin(&given, free(), may_begin, desk, quiet(), |_| ()).err();
    let nothing = CantUse::NothingThere;
    assert!(matches!(why, Some(CoreError::CantUse { why, .. }) if why == nothing));
    assert!(!data.join("nonlinear.db").exists());
}

/// Somebody has looked, and the folder went away in the moment after that. Opening makes it anew, so
/// it is looked at once more when nobody else has it.
#[test]
fn nothing_new_begins_unless_it_may() {
    let dir = TempDir::new().unwrap();
    let given = given(&dir, Some(0));
    let data = dir.path().join("data");
    let finds_nothing = || {
        let desk = |_: &Path| -> Arc<dyn Desk> { Arc::new(StandIn::default()) };
        let why = begin(&given, free(), false, desk, quiet(), |_| ()).err();
        let nothing = CantUse::NothingThere;
        assert!(matches!(why, Some(CoreError::CantUse { why, .. }) if why == nothing));
        for made in ["nonlinear.db-wal", "keys.json", SERVER_FILE] {
            assert!(!data.join(made).exists(), "{made}");
        }
    };
    finds_nothing();
    assert!(!data.join("nonlinear.db").exists());
    // As big as nothing, as a copy leaves it that broke off.
    std::fs::write(data.join("nonlinear.db"), "").unwrap();
    finds_nothing();
    assert_eq!(
        std::fs::metadata(data.join("nonlinear.db")).unwrap().len(),
        0
    );
    std::fs::remove_file(data.join("nonlinear.db")).unwrap();
    start(&given).stop();
    // One that is there is opened, whether or not a new one may begin.
    let hold = Hold::default();
    let desk = |_: &Path| -> Arc<dyn Desk> { Arc::new(StandIn::default()) };
    let begun = begin(
        &given,
        hold.take(LONG).unwrap(),
        false,
        desk,
        quiet(),
        |_| (),
    )
    .unwrap();
    assert!(!begun.is_new);
    assert!(begun.running.stop());
    assert!(hold.end(LONG));
}

/// Nobody can say it once the server is gone. Then the page finds out.
#[test]
fn an_issue_is_there_or_it_isnt_or_nobody_can_say() {
    let bench = nonlinear_core::testing::Bench::new();
    let id = bench.issue("one");
    let store = Arc::new(bench.store);
    let weak = Arc::downgrade(&store);
    assert_eq!(has_issue(&weak, &id), Some(true));
    assert_eq!(has_issue(&weak, "TST-99"), Some(false));
    assert_eq!(has_issue(&weak, "nothing"), Some(false));
    close_last(store, drop);
    assert_eq!(has_issue(&weak, &id), None);
}
