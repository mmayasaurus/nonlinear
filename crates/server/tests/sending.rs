//! Over a real connection: files in and out, senders that are slow, stop halfway
//! or send too much, and stopping while a call runs.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeSet;
use std::fs::{self, Permissions};
use std::io::{self, ErrorKind, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Barrier, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use common::Lines;
use nonlinear_core::testing::{TestClock, owner_ctx};
use nonlinear_core::{Clock, CoreError, Home, Ms, NewCrew, Spot, Store};
use nonlinear_server::{Settings, StandIn, Window, listen, serve_until};
use nonlinear_wire::{CopyKind, FolderId, Health, Place, SERVER_FILE, ServerFile};
use rusqlite::Connection;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tempfile::TempDir;
use tokio::sync::oneshot;
use uuid::Uuid;

/// Long enough for any computer, and never waited for when all is well.
const LONG: Duration = Duration::from_secs(60);

/// A server on a free port, in a thread of its own.
struct Running {
    port: u16,
    key: String,
    reader: String,
    store: Arc<Store>,
    lines: Lines,
    stop: Option<oneshot::Sender<()>>,
    served: Option<JoinHandle<Result<(), CoreError>>>,
    dir: TempDir,
}

/// Waits until something is so.
fn until(what: &str, so: impl Fn() -> bool) {
    let since = Instant::now();
    while !so() {
        assert!(since.elapsed() < LONG, "waited too long for: {what}");
        thread::sleep(Duration::from_millis(5));
    }
}

/// Waits until this many have come. Each of them may wait for a busy disk, and all of
/// them together for much longer than one. So it gives up only once no more have come
/// for a long time.
fn until_come(what: &str, many: usize, come: impl Fn() -> usize) {
    let (mut before, mut since) = (come(), Instant::now());
    while before < many {
        assert!(
            since.elapsed() < LONG,
            "waited too long for: {what}. There are {before} of {many}, and no more come"
        );
        thread::sleep(Duration::from_millis(5));
        let now = come();
        if now != before {
            (before, since) = (now, Instant::now());
        }
    }
}

/// The system ended the connection before the server had seen it.
fn turned_away(error: &io::Error) -> bool {
    matches!(
        error.kind(),
        ErrorKind::ConnectionReset | ErrorKind::BrokenPipe
    )
}

/// What became of many calls at once, each of which was sent from a thread of its own
/// on a `patient` connection.
fn all_ended<T>(calls: Vec<JoinHandle<T>>) -> Vec<thread::Result<T>> {
    until_come("the answers", calls.len(), || {
        calls.iter().filter(|call| call.is_finished()).count()
    });
    calls.into_iter().map(JoinHandle::join).collect()
}

fn start(clock: Arc<dyn Clock>, change: impl FnOnce(&mut Settings)) -> Running {
    let dir = TempDir::new().unwrap();
    let store = Arc::new(Store::open(Home::open(dir.path()).unwrap(), clock).unwrap());
    let lines = Lines::default();
    let new = NewCrew {
        name: "agent-a".into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    };
    store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    store.add_crew(&owner_ctx(), new).unwrap();
    let mut settings = Settings {
        log: lines.log(),
        ..Settings::default()
    };
    change(&mut settings);
    let (stop, stopped) = oneshot::channel();
    let served = {
        let store = Arc::clone(&store);
        thread::spawn(move || {
            let runtime = tokio::runtime::Runtime::new().unwrap();
            let served = runtime.block_on(async {
                let listener = listen(0).await?;
                let stop = async { drop(stopped.await) };
                serve_until(store, listener, settings, stop).await
            });
            runtime.shutdown_background();
            served
        })
    };
    // `server.json` is there a moment earlier, while the start still needs its
    // folder where it is.
    until("it to listen", || {
        let lines = lines.all();
        lines.iter().any(|line| line.contains(" is listening on "))
    });
    let place = store.dir().join(SERVER_FILE);
    let there: Value = serde_json::from_str(&fs::read_to_string(&place).unwrap()).unwrap();
    assert_eq!(there["pid"], std::process::id());
    let read = |name: &str| fs::read_to_string(store.dir().join(name)).unwrap();
    let keys: Value = serde_json::from_str(&read("keys.json")).unwrap();
    Running {
        port: u16::try_from(there["port"].as_u64().unwrap()).unwrap(),
        key: keys["AGENT-A"].as_str().unwrap().into(),
        reader: read("read.key"),
        store,
        lines,
        stop: Some(stop),
        served: Some(served),
        dir,
    }
}

fn running(change: impl FnOnce(&mut Settings)) -> Running {
    start(Arc::new(TestClock::new()), change)
}

/// An answer: its status, its headers in small letters, and its body.
struct Answer {
    status: u16,
    headers: String,
    body: Vec<u8>,
}

impl Answer {
    fn json(&self) -> Value {
        serde_json::from_slice(&self.body).expect("JSON")
    }

    fn message(&self) -> String {
        self.json()["message"].as_str().unwrap().into()
    }
}

impl Running {
    fn connect(&self) -> TcpStream {
        let stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        stream.set_read_timeout(Some(LONG)).unwrap();
        stream
    }

    /// A connection that waits for its answer however long that takes. For one of many
    /// calls at once, where the last one waits for all the others. `all_ended` sees to
    /// it that nobody waits for ever.
    fn patient(&self) -> TcpStream {
        let stream = self.connect();
        stream.set_read_timeout(None).unwrap();
        stream
    }

    /// The first lines of a request, without the empty one that ends them.
    fn head(&self, what: &str, key: &str, more: &str) -> String {
        format!(
            "{what} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nAuthorization: Bearer {key}\r\n\
             Connection: close\r\n{more}",
            self.port
        )
    }

    fn put(&self, more: &str) -> TcpStream {
        let mut stream = self.connect();
        let head = self.head("PUT /v1/blobs", &self.key, more);
        write!(stream, "{head}\r\n").unwrap();
        stream
    }

    fn save(&self, bytes: &[u8]) -> Answer {
        let mut stream = self.put(&format!("Content-Length: {}\r\n", bytes.len()));
        stream.write_all(bytes).unwrap();
        answer(stream)
    }

    fn call_as_json(&self, op: &Value) -> Vec<u8> {
        let place = json!({ "program": "test", "folder": self.dir.path() });
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
        serde_json::to_vec(&call).unwrap()
    }

    fn call(&self, op: &Value) -> Answer {
        let mut stream = self.connect();
        let body = self.call_as_json(op);
        let length = format!("Content-Length: {}\r\n", body.len());
        let head = self.head("POST /v1/call", &self.key, &length);
        write!(stream, "{head}\r\n").unwrap();
        stream.write_all(&body).unwrap();
        answer(stream)
    }

    /// Sends a call on a connection that stays open after it.
    fn write_on(&self, stream: &mut TcpStream, key: &str, call: &[u8]) {
        self.write_or_not(stream, key, call).unwrap();
    }

    fn write_or_not(&self, stream: &mut TcpStream, key: &str, call: &[u8]) -> io::Result<()> {
        let head = format!(
            "POST /v1/call HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nAuthorization: Bearer {key}\r\n\
             Content-Length: {}\r\n\r\n",
            self.port,
            call.len()
        );
        // At once, or a sender that goes away would leave half of it.
        stream.write_all(&[head.as_bytes(), call].concat())
    }

    /// The status of a call on a connection that stays open after it.
    fn ask_on(&self, stream: &mut TcpStream, key: &str, call: &[u8]) -> u16 {
        self.write_on(stream, key, call);
        answer(stream).status
    }

    fn fetch(&self, sha: &str, key: &str) -> Answer {
        let mut stream = self.connect();
        let head = self.head(&format!("GET /v1/blobs/{sha}"), key, "");
        write!(stream, "{head}\r\n").unwrap();
        answer(stream)
    }

    /// The files that are kept, and the ones that are being written.
    fn kept(&self) -> (Vec<PathBuf>, usize) {
        let files = self.store.dir().join("files");
        let mut kept = Vec::new();
        let mut unfinished = 0;
        for folder in fs::read_dir(files).into_iter().flatten().flatten() {
            for file in fs::read_dir(folder.path()).into_iter().flatten().flatten() {
                if folder.file_name() == "tmp" {
                    unfinished += 1;
                } else {
                    kept.push(file.path());
                }
            }
        }
        (kept, unfinished)
    }

    /// From here on nothing waits until it is safely on the disk. That may be
    /// busy, and is no part of what some tests are about.
    fn without_the_disk(&self) {
        self.store
            .with_writer(|conn| Ok(conn.pragma_update(None, "synchronous", false)?))
            .unwrap();
    }

    fn stop(&mut self) -> Result<(), CoreError> {
        drop(self.stop.take());
        self.ended()
    }

    /// Waits until it has stopped, and gives back what it says about that.
    fn ended(&mut self) -> Result<(), CoreError> {
        let served = self.served.take().unwrap();
        until("the server to stop", || served.is_finished());
        served.join().unwrap()
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        drop(self.stop.take());
    }
}

/// Reads an answer to its end. The body has its length said in these tests.
fn answer(stream: impl Read) -> Answer {
    answer_or_not(stream).unwrap()
}

/// The same for whoever may be turned away before there is an answer.
fn answer_or_not(mut stream: impl Read) -> io::Result<Answer> {
    let mut all = Vec::new();
    let mut piece = [0; 64 * 1024];
    let (end, length) = loop {
        let read = stream.read(&mut piece)?;
        assert!(read > 0, "no answer: {}", String::from_utf8_lossy(&all));
        all.extend_from_slice(&piece[..read]);
        // What comes before the answer to a careful sender isn't the answer.
        if let Some(rest) = all.strip_prefix(b"HTTP/1.1 100 Continue\r\n\r\n") {
            all = rest.to_vec();
        }
        let Some(end) = all.windows(4).position(|four| four == b"\r\n\r\n") else {
            continue;
        };
        let head = String::from_utf8(all[..end].to_vec())
            .unwrap()
            .to_lowercase();
        let length: usize = head
            .lines()
            .find_map(|line| line.strip_prefix("content-length: "))
            .map_or(0, |length| length.parse().unwrap());
        break (end + 4, length);
    };
    while all.len() < end + length {
        let read = stream.read(&mut piece)?;
        assert!(read > 0, "the answer was cut off");
        all.extend_from_slice(&piece[..read]);
    }
    let headers = String::from_utf8(all[..end].to_vec())
        .unwrap()
        .to_lowercase();
    Ok(Answer {
        status: headers[9..12].parse().unwrap(),
        body: all[end..end + length].to_vec(),
        headers,
    })
}

fn sha(bytes: &[u8]) -> String {
    let hash = Sha256::digest(bytes);
    hash.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Bytes that aren't text and don't repeat with the size of a piece.
fn some_bytes(size: usize) -> Vec<u8> {
    (0..size)
        .map(|at| u8::try_from(at % 251).unwrap())
        .collect()
}

#[test]
fn a_file_comes_back_as_it_was_and_never_as_a_page() {
    let s = running(|_| ());
    for size in [0, 1, 64 * 1024, 3_000_001] {
        let bytes = some_bytes(size);
        let saved = s.save(&bytes);
        assert_eq!(saved.status, 200, "{size}");
        let sha = sha(&bytes);
        let expected = json!({ "ok": { "sha": sha, "size": size }, "notice": null });
        assert_eq!(saved.json(), expected);
        for key in [&s.key, &s.reader] {
            let back = s.fetch(&sha, key);
            assert_eq!(back.status, 200);
            assert!(back.body == bytes, "{size}");
            for header in [
                "content-type: application/octet-stream",
                "content-disposition: attachment",
                "x-content-type-options: nosniff",
                "content-security-policy: sandbox; default-src 'none'",
                "cache-control: no-store",
            ] {
                assert!(back.headers.contains(&format!("{header}\r\n")), "{header}");
            }
        }
    }
    // One that looks like a page is no different, and one that isn't there is
    // said to be missing.
    let page = b"<html><script>alert(1)</script>";
    s.save(page);
    let back = s.fetch(&sha(page), &s.key);
    assert!(back.headers.contains("application/octet-stream"));
    assert_eq!(s.fetch(&"0".repeat(64), &s.key).status, 404);
}

#[test]
fn whoever_may_only_look_saves_nothing() {
    let s = running(|_| ());
    let mut stream = s.connect();
    let head = s.head("PUT /v1/blobs", &s.reader, "Content-Length: 5\r\n");
    write!(stream, "{head}\r\nhello").unwrap();
    let refused = answer(stream);
    assert_eq!(refused.status, 403);
    // By the door, before the core hears of it. That would refuse it too, in other words.
    assert!(refused.message().starts_with("This key is read-only"));
    assert_eq!(s.kept(), (Vec::new(), 0));
}

#[test]
fn a_body_may_come_in_pieces_or_ask_first() {
    let s = running(|_| ());
    // A file, without saying how long it is.
    let mut stream = s.put("Transfer-Encoding: chunked\r\n");
    for piece in ["hel", "lo"] {
        write!(stream, "{:x}\r\n{piece}\r\n", piece.len()).unwrap();
    }
    write!(stream, "0\r\n\r\n").unwrap();
    let saved = answer(stream);
    assert_eq!(saved.json()["ok"]["sha"], sha(b"hello"));

    // A call, from a sender that waits until it is told to go on.
    let body = s.call_as_json(&json!("whoami"));
    let more = format!("Content-Length: {}\r\nExpect: 100-continue\r\n", body.len());
    let mut stream = s.connect();
    let head = s.head("POST /v1/call", &s.key, &more);
    write!(stream, "{head}\r\n").unwrap();
    let mut go_on = [0; 25];
    stream.read_exact(&mut go_on).unwrap();
    assert_eq!(&go_on, b"HTTP/1.1 100 Continue\r\n\r\n");
    stream.write_all(&body).unwrap();
    assert_eq!(answer(stream).json()["ok"]["name"], "agent-a");

    // One that would be refused isn't told to send it all first.
    for (key, length, status) in [
        ("nobody", 5_000_000, "401"),
        (&s.reader, 5_000_000, "403"),
        (&s.key, 600_000_000, "413"),
    ] {
        let mut stream = s.connect();
        let head = s.head(
            "PUT /v1/blobs",
            key,
            &format!("Content-Length: {length}\r\n"),
        );
        write!(stream, "{head}Expect: 100-continue\r\n\r\n").unwrap();
        let mut first = [0; 12];
        stream.read_exact(&mut first).unwrap();
        assert_eq!(first, *format!("HTTP/1.1 {status}").as_bytes());
    }
}

#[test]
fn a_sender_that_goes_away_halfway_leaves_nothing_behind() {
    let s = running(|_| ());
    let half = some_bytes(300_000);
    for more in [
        "Content-Length: 600000\r\n",
        "Transfer-Encoding: chunked\r\n",
    ] {
        let mut stream = s.put(more);
        if more.starts_with('T') {
            write!(stream, "{:x}\r\n", 600_000).unwrap();
        }
        stream.write_all(&half).unwrap();
        until("the file to be started", || s.kept().1 == 1);
        drop(stream);
        until("the half to be gone", || s.kept().1 == 0);
        assert_eq!(s.kept().0, [] as [PathBuf; 0]);
    }
    // The server is none the worse for it.
    assert_eq!(s.save(b"hello").status, 200);
}

#[test]
fn a_sender_that_stops_halfway_is_not_waited_for_for_ever() {
    let s = running(|settings| settings.patience = Duration::from_millis(300));
    let mut file = s.put("Content-Length: 600000\r\n");
    file.write_all(&some_bytes(300_000)).unwrap();
    let refused = answer(file);
    assert_eq!(refused.status, 408);
    assert!(refused.message().contains("Send the request again"));
    assert_eq!(s.kept(), (Vec::new(), 0));

    let mut call = s.connect();
    let head = s.head("POST /v1/call", &s.key, "Content-Length: 50\r\n");
    write!(call, "{head}\r\n{{\"request_id\"").unwrap();
    assert_eq!(answer(call).status, 408);
}

#[test]
fn a_slow_sender_holds_nobody_up() {
    let s = running(|settings| settings.patience = LONG);
    let bytes = some_bytes(300_000);
    let mut slow = s.put(&format!("Content-Length: {}\r\n", bytes.len()));
    slow.write_all(&bytes[..200_000]).unwrap();
    until("the file to be started", || s.kept().1 == 1);
    // Reading, writing, and another file, all while the first is on its way.
    let new = json!({ "create": { "issue": { "title": "one" } } });
    assert_eq!(s.call(&new).json()["ok"], "TST-1");
    let view = json!({ "view": { "id": "TST-1" } });
    assert_eq!(s.call(&view).status, 200);
    assert_eq!(s.save(b"hello").status, 200);
    slow.write_all(&bytes[200_000..]).unwrap();
    assert_eq!(answer(slow).json()["ok"]["sha"], sha(&bytes));
}

#[test]
fn too_many_files_at_once_leave_room_for_calls_and_for_the_others() {
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let windows_key = window.key.clone();
    let s = running(|settings| {
        settings.patience = LONG;
        settings.window = Some(window);
    });
    let mut started = 0;
    let mut half = |key: &str| {
        let mut stream = s.connect();
        let head = s.head("PUT /v1/blobs", key, "Content-Length: 10\r\n");
        write!(stream, "{head}\r\nhalf").unwrap();
        started += 1;
        until("the file to be started", || s.kept().1 == started);
        stream
    };
    let whole = |key: &str| {
        let mut stream = s.connect();
        let head = s.head("PUT /v1/blobs", key, "Content-Length: 8\r\n");
        write!(stream, "{head}\r\none more").unwrap();
        answer(stream)
    };
    let mut slow: Vec<TcpStream> = (0..4).map(|_| half(&s.key)).collect();
    let refused = whole(&s.key);
    assert_eq!(refused.status, 503);
    assert!(refused.message().contains("in a moment"));
    assert_eq!(s.call(&json!("whoami")).status, 200);
    // That was one agent. Some places are left for windows, however many others send.
    let others = fs::read_to_string(s.store.dir().join("owner.key")).unwrap();
    let _others: Vec<TcpStream> = (0..8).map(|_| half(&others)).collect();
    assert_eq!(whole(&others).status, 503);
    assert_eq!(whole(&windows_key).status, 200);
    // One that is through makes room for the next, also for one that waits already.
    let mut first = slow.remove(0);
    thread::scope(|scope| {
        let waits = scope.spawn(|| whole(&s.key));
        thread::sleep(Duration::from_millis(200));
        first.write_all(b"done!!").unwrap();
        assert_eq!(answer(first).status, 200);
        assert_eq!(waits.join().unwrap().status, 200);
    });
}

#[test]
fn too_much_is_refused_in_words_that_arrive() {
    let s = running(|settings| {
        settings.max_file = 2_599_999;
        settings.max_call = 1_099_999;
    });
    // To the last byte that fits.
    assert_eq!(s.save(&some_bytes(2_599_999)).status, 200);
    let (before, _) = s.kept();
    let bytes = some_bytes(2_600_000);
    let refused = s.save(&bytes);
    assert_eq!(refused.status, 413);
    assert!(
        refused
            .message()
            .contains("The file exceeds the 2.5 MB limit.")
    );
    // Without saying it first, it is only found out on the way.
    let mut stream = s.put("Transfer-Encoding: chunked\r\n");
    write!(stream, "{:x}\r\n", bytes.len()).unwrap();
    stream.write_all(&bytes).unwrap();
    write!(stream, "\r\n0\r\n\r\n").unwrap();
    assert_eq!(answer(stream).status, 413);
    assert_eq!(s.kept(), (before, 0));

    let long = json!({ "comment": { "id": "TST-1", "body": "x".repeat(8_000_000) } });
    let refused = s.call(&long);
    assert_eq!(refused.status, 413);
    assert!(
        refused
            .message()
            .contains("The request exceeds the 1 MB limit.")
    );
}

#[test]
fn sending_a_file_is_a_sign_of_life_if_it_says_from_where() {
    let clock = Arc::new(TestClock::new());
    let s = start(clock.clone(), |_| ());
    s.call(&json!({ "sign_on": {} }));
    let heard = || common::one::<Ms>(&s.store, "SELECT last_heard FROM sessions");
    let before = heard();
    clock.advance(60_000);
    assert_eq!(s.save(b"hello").status, 200);
    assert_eq!(heard(), before);

    let send = |place: &str| {
        let more = format!("Content-Length: 5\r\nNonlinear-Place: {place}\r\n");
        let mut stream = s.put(&more);
        stream.write_all(b"hello").unwrap();
        answer(stream)
    };
    let here = json!({ "program": "test", "folder": s.dir.path(), "session": "run-1" });
    assert_eq!(send(&here.to_string()).status, 200);
    assert_eq!(heard(), before + 60_000);
    // A second run is no sign of the first one, and can't send as if it were.
    clock.advance(60_000);
    let other = json!({ "program": "test", "folder": s.dir.path(), "session": "run-2" });
    let refused = send(&other.to_string());
    assert_eq!(refused.json()["stand_down"], "name_in_use");
    assert_eq!(send("nonsense").status, 400);
    assert_eq!(heard(), before + 60_000);
}

#[test]
fn fifty_at_once_all_get_an_answer() {
    let s = Arc::new(running(|_| ()));
    let calls: Vec<_> = (0..50)
        .map(|turn| {
            let s = Arc::clone(&s);
            thread::spawn(move || {
                let title = format!("Number {turn}");
                let issue = json!({ "issue": { "title": title }, "anyway": true });
                let call = s.call_as_json(&json!({ "create": issue }));
                s.ask_on(&mut s.patient(), &s.key, &call)
            })
        })
        .collect();
    for call in all_ended(calls) {
        assert_eq!(call.unwrap(), 200);
    }
    let issues: i64 = common::one(&s.store, "SELECT count(*) FROM issues");
    assert_eq!(issues, 50);
}

#[test]
fn more_calls_at_once_than_there_is_room_for_all_get_an_answer() {
    let create = json!({ "create": { "issue": { "title": "" }, "anyway": true } });
    for (many, op, health_first) in [
        (90, &create, false),
        (110, &create, false),
        (150, &create, false),
        (150, &create, true),
        (300, &json!("whoami"), true),
    ] {
        let s = Arc::new(running(|_| ()));
        let all_ready = Arc::new(Barrier::new(many));
        // Since macOS 27 a Mac turns away whoever comes while 128 wait already. Before, they waited
        // outside. `non` asks again with the same request then, which is never done twice.
        let may_be_turned_away = cfg!(target_os = "macos") && many > 128;
        let calls: Vec<_> = (0..many)
            .map(|turn| {
                let (s, all_ready, mut op) = (s.clone(), all_ready.clone(), op.clone());
                if let Some(title) = op.pointer_mut("/create/issue/title") {
                    *title = json!(format!("Number {turn}"));
                }
                thread::spawn(move || {
                    let call = s.call_as_json(&op);
                    let ask = || -> io::Result<u16> {
                        // It waits for its answer however long that takes, as a `patient` one does.
                        let mut stream = TcpStream::connect(("127.0.0.1", s.port))?;
                        if health_first {
                            let head = "GET /v1/health HTTP/1.1\r\nHost: 127.0.0.1:";
                            write!(stream, "{head}{}\r\n\r\n", s.port)?;
                            assert_eq!(answer_or_not(&stream)?.status, 200);
                        }
                        s.write_or_not(&mut stream, &s.key, &call)?;
                        Ok(answer_or_not(&stream)?.status)
                    };
                    all_ready.wait();
                    loop {
                        match ask() {
                            Err(error) if may_be_turned_away && turned_away(&error) => {
                                thread::sleep(Duration::from_millis(20));
                            }
                            asked => break asked.unwrap(),
                        }
                    }
                })
            })
            .collect();
        // Whoever is told to go in the middle gets none.
        let answered = all_ended(calls).into_iter().filter_map(Result::ok);
        let good = answered.filter(|status| *status == 200).count();
        assert_eq!(good, many, "{op}, health first: {health_first}");
        let issues: i64 = common::one(&s.store, "SELECT count(*) FROM issues");
        let made = if op.is_string() { 0 } else { many };
        assert_eq!(usize::try_from(issues).unwrap(), made);
    }
}

#[test]
fn whoever_has_no_good_key_makes_way_when_there_is_no_room() {
    // None of this may wait for somebody to have been silent for too long.
    let s = running(|settings| settings.silence = 10 * LONG);
    let whoami = s.call_as_json(&json!("whoami"));
    let mut known: Vec<TcpStream> = (0..98).map(|_| s.connect()).collect();
    for stream in &mut known {
        assert_eq!(s.ask_on(stream, &s.key, &whoami), 200);
    }
    // One that says nothing, and one that has no key that works.
    let mut silent = s.connect();
    let mut stranger = s.connect();
    assert_eq!(s.ask_on(&mut stranger, "nlc_wrong", &whoami), 401);
    // The one that came first makes way first.
    // Once all are known, one agent has nearly all places, and gives up the one that was
    // silent the longest.
    let mut first = known.remove(0);
    for old in [&mut silent, &mut stranger, &mut first] {
        let mut new = s.connect();
        assert_eq!(s.ask_on(&mut new, &s.reader, &whoami), 200);
        let ended = match old.read(&mut [0; 1]) {
            Ok(read) => read == 0,
            Err(error) => error.kind() == ErrorKind::ConnectionReset,
        };
        assert!(ended);
        known.push(new);
    }
    for stream in &mut known {
        assert_eq!(s.ask_on(stream, &s.key, &whoami), 200);
    }
}

#[test]
fn a_flood_of_silent_connections_makes_no_agent_wait() {
    // The disk may be busy with something else, and then every call takes longer.
    // So the same calls go to a second server, which nobody floods.
    let servers = [(); 2].map(|()| {
        let s = running(|_| ());
        s.without_the_disk();
        s.call(&json!({ "create": { "issue": { "title": "one" } } }));
        Arc::new(s)
    });
    let port = servers[0].port;
    let over = Arc::new(AtomicBool::new(false));
    let flood: Vec<_> = (0..150)
        .map(|_| {
            let over = over.clone();
            thread::spawn(move || {
                while !over.load(Ordering::SeqCst) {
                    // Until it is told to go. Then it comes back at once.
                    let mut silent = TcpStream::connect(("127.0.0.1", port)).unwrap();
                    let _ = silent.read(&mut [0; 1]);
                }
            })
        })
        .collect();
    let comment = json!({ "comment": { "id": "TST-1", "body": "Hello." } });
    // What the flood costs three agents, in the middle.
    let costs = || {
        let agents = [(); 3].map(|()| {
            let (servers, comment) = (servers.clone(), comment.clone());
            thread::spawn(move || {
                let mut took = Vec::new();
                let since = Instant::now();
                while since.elapsed() < Duration::from_secs(3) {
                    took.push(servers.each_ref().map(|s| {
                        let asked = Instant::now();
                        assert_eq!(s.call(&comment).status, 200);
                        asked.elapsed()
                    }));
                }
                took
            })
        });
        let took: Vec<_> = agents.into_iter().flat_map(|a| a.join().unwrap()).collect();
        let [flooded, calm] = [0, 1].map(|server| {
            let mut took: Vec<Duration> = took.iter().map(|both| both[server]).collect();
            took.sort();
            took[took.len() / 2]
        });
        flooded.saturating_sub(calm)
    };
    // If none of them made way, a call would wait until one has been silent for a minute.
    // Usually it costs a tenth of a second. A Mac that is busy with much else can make that
    // a few, but not five times in a row.
    let mut all = Vec::new();
    let little = (0..5).any(|_| {
        let cost = costs();
        all.push(cost);
        cost < Duration::from_secs(5)
    });
    over.store(true, Ordering::SeqCst);
    assert!(little, "{all:?}");
    // Those that are still open end with the server.
    drop(servers);
    for one in flood {
        one.join().unwrap();
    }
}

/// Each of them asks how the server is, again and again, and doesn't wait for the answers. So the
/// server always finds something to read there.
#[test]
fn a_flood_of_requests_without_a_key_keeps_no_agent_out() {
    let s = running(|_| ());
    let port = s.port;
    let over = Arc::new(AtomicBool::new(false));
    let flood: Vec<_> = (0..130)
        .map(|_| {
            let over = over.clone();
            thread::spawn(move || {
                let health = format!("GET /v1/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n");
                let many = health.repeat(40);
                while !over.load(Ordering::SeqCst) {
                    // Until it is told to go. Then it comes back at once.
                    let Ok(mut asks) = TcpStream::connect(("127.0.0.1", port)) else {
                        continue;
                    };
                    let mut hears = asks.try_clone().unwrap();
                    let hearing = thread::spawn(move || {
                        let _ = io::copy(&mut hears, &mut io::sink());
                    });
                    while !over.load(Ordering::SeqCst) && asks.write_all(many.as_bytes()).is_ok() {}
                    let _ = asks.shutdown(Shutdown::Both);
                    hearing.join().unwrap();
                }
            })
        })
        .collect();
    // The flood is there once the server has no room left for it.
    thread::sleep(Duration::from_secs(1));
    let whoami = s.call_as_json(&json!("whoami"));
    let mut all = Vec::new();
    // The middle one of three calls. Usually it takes half a second. A Mac that is busy with much
    // else can make that more, but not five times in a row.
    let gets_in = (0..5).any(|_| {
        let mut took = [(); 3].map(|()| {
            let asked = Instant::now();
            assert_eq!(s.ask_on(&mut s.connect(), &s.key, &whoami), 200);
            asked.elapsed()
        });
        took.sort();
        all.push(took);
        took[1] < Duration::from_secs(1)
    });
    over.store(true, Ordering::SeqCst);
    for one in flood {
        one.join().unwrap();
    }
    assert!(gets_in, "{all:?}");
}

/// A clock that keeps whoever looks at it waiting, when it is told to.
struct Slow {
    clock: TestClock,
    hold: AtomicBool,
    /// The same, for backups and nobody else.
    hold_backups: AtomicBool,
    held: AtomicBool,
}

impl Clock for Slow {
    fn now(&self) -> Ms {
        let hold = match thread::current().name() {
            Some("backup") => &self.hold_backups,
            _ => &self.hold,
        };
        while hold.load(Ordering::SeqCst) {
            self.held.store(true, Ordering::SeqCst);
            thread::sleep(Duration::from_millis(5));
        }
        self.clock.now()
    }
}

fn slow() -> Arc<Slow> {
    Arc::new(Slow {
        clock: TestClock::new(),
        hold: AtomicBool::new(false),
        hold_backups: AtomicBool::new(false),
        held: AtomicBool::new(false),
    })
}

/// The folders that somebody called from, once the server has read that and looked them up.
static CAME_FROM: Mutex<BTreeSet<PathBuf>> = Mutex::new(BTreeSet::new());

fn look_up_and_note(place: &Place) -> Result<Spot, CoreError> {
    let spot = Spot::look_up(place);
    CAME_FROM.lock().unwrap().insert(place.folder.clone());
    spot
}

/// A server with a call in it that doesn't get on. It files TST-2. TST-1 is there already, for
/// whoever calls meanwhile: nobody knows which of several calls gets its turn first.
fn held(change: impl FnOnce(&mut Settings)) -> (Arc<Slow>, Running, TcpStream) {
    let clock = slow();
    let s = start(clock.clone(), |settings| {
        settings.look_up = look_up_and_note;
        // The replies to what was done until now are old, so the first round has
        // something to clear away. That is the last thing it does.
        clock.clock.advance(8 * 24 * 60 * 60_000);
        change(settings);
    });
    until("the end of the first round", || {
        let cleared = "SELECT count(*) FROM events WHERE kind = 'requests.forget'";
        common::one::<i64>(&s.store, cleared) == 1
    });
    s.without_the_disk();
    let one = serde_json::from_value(json!({ "title": "one" })).unwrap();
    let one = s.store.create_issue(&owner_ctx(), one, false).unwrap();
    assert_eq!(one, "TST-1");
    // From here on whoever looks at the clock waits. The call does, and so do the regular jobs
    // and whatever watches the files. So that somebody waits there says nothing about the call.
    clock.hold.store(true, Ordering::SeqCst);
    let mut stream = s.connect();
    let two = json!({ "create": { "issue": { "title": "two" } } });
    s.write_on(&mut stream, &s.key, &s.call_as_json(&two));
    until("the call to begin", || {
        CAME_FROM.lock().unwrap().contains(s.dir.path())
    });
    until("the clock", || clock.held.load(Ordering::SeqCst));
    (clock, s, stream)
}

#[test]
fn a_running_call_is_finished_before_it_stops() {
    let (clock, mut s, stream) = held(|settings| settings.grace = LONG);
    let place = s.store.dir().join(SERVER_FILE);
    drop(s.stop.take());
    // Nobody new is sent here, and nobody new gets in.
    until(&format!("{SERVER_FILE} to go"), || !place.exists());
    until("the door to close", || {
        TcpStream::connect(("127.0.0.1", s.port)).is_err()
    });
    clock.hold.store(false, Ordering::SeqCst);
    assert_eq!(answer(stream).json()["ok"], "TST-2");
    s.stop().unwrap();
}

#[test]
fn a_call_goes_on_and_gets_its_line_when_nobody_waits_for_it() {
    let (clock, mut s, stream) = held(|settings| settings.grace = LONG);
    drop(stream);
    let place = s.store.dir().join(SERVER_FILE);
    drop(s.stop.take());
    until(&format!("{SERVER_FILE} to go"), || !place.exists());
    // Stopping waits for it all the same.
    clock.hold.store(false, Ordering::SeqCst);
    s.stop().unwrap();
    let issues: i64 = common::one(&s.store, "SELECT count(*) FROM issues");
    assert_eq!(issues, 2);
    let lines = s.lines.all();
    let of_it = lines.iter().filter(|line| line.contains(" crew 1 create "));
    assert_eq!(of_it.count(), 1, "{lines:?}");
}

#[test]
fn a_failed_last_chat_save_is_reported_even_if_the_log_folds() {
    for moved in [false, true] {
        let mut s = running(|settings| settings.every = 10 * LONG);
        let new = nonlinear_core::NewChat {
            place: nonlinear_core::ChatPlace::Account {
                program: nonlinear_wire::AiProgram::ALL[0],
                account: None,
            },
            model: "model-a".into(),
        };
        let chat = s.store.chat_new(&owner_ctx(), &new).unwrap();
        let said = s.store.chat_say(&owner_ctx(), chat, "Go.", &[]).unwrap();
        let answer = s.store.chat_take(said).unwrap().unwrap();
        s.store.chat_add(&[(answer, "One".into())]).unwrap();
        s.store
            .with_writer(|c| {
                Ok(c.query_row("PRAGMA max_page_count = 1", [], |r| r.get::<_, i64>(0))?)
            })
            .unwrap();
        s.store.chat_add(&[(answer, "x".repeat(400_000))]).unwrap();
        let mut log = s.dir.path().join("nonlinear.db-wal");
        if moved {
            let aside = s.dir.path().join("aside");
            fs::rename(&log, &aside).unwrap();
            log = aside;
        }
        let error = s.stop().unwrap_err().to_string();
        assert!(error.contains("disk is full"), "{error}");
        let lines = s.lines.all().join("\n");
        assert!(lines.contains("last words of a chat"), "{lines}");
        assert!(!lines.contains("everything is saved"), "{lines}");
        assert!(!lines.contains("Keep nonlinear.db-wal"), "{lines}");
        assert_eq!(
            lines.contains("Don't put the old log back"),
            moved,
            "{lines}"
        );
        assert_eq!(fs::metadata(log).unwrap().len(), 0);
    }
}

/// Whatever is still at work goes on saving until it is told no. All that it was told
/// yes for is in the database itself then, and doesn't need the log.
#[test]
fn every_yes_is_in_the_database_itself_once_it_has_stopped() {
    for turn in 0..8 {
        let mut s = running(|_| ());
        s.without_the_disk();
        let create = json!({ "create": { "issue": { "title": "one" } } });
        assert_eq!(s.call(&create).status, 200);
        let over = Arc::new(AtomicBool::new(false));
        let at_work: Vec<_> = (0..4)
            .map(|writer| {
                let (store, over) = (Arc::clone(&s.store), Arc::clone(&over));
                thread::spawn(move || {
                    let mut yes = Vec::new();
                    while !over.load(Ordering::SeqCst) {
                        let body = format!("Comment {} from {writer}", yes.len());
                        match store.comment(&owner_ctx(), "TST-1", &body) {
                            Ok(id) => yes.push((id, body)),
                            Err(CoreError::Stopping) => break,
                            Err(error) => panic!("{error}"),
                        }
                    }
                    yes
                })
            })
            .collect();
        let count = "SELECT count(*) FROM comments";
        until_come("a few of them", 21, || {
            let come: i64 = common::one(&s.store, count);
            usize::try_from(come).unwrap()
        });
        let place = TempDir::new().unwrap();
        let alone = place.path().join("nonlinear.db");
        s.stop().unwrap();
        over.store(true, Ordering::SeqCst);
        // A reader of the newest work can keep the log from being emptied.
        // Copy just the database as soon as the server stops, before the store closes.
        fs::copy(s.store.dir().join("nonlinear.db"), &alone).unwrap();
        let mut yes: Vec<_> = at_work
            .into_iter()
            .flat_map(|one| one.join().unwrap())
            .collect();
        yes.sort_unstable();
        let db = Connection::open(&alone).unwrap();
        let mut comments = db
            .prepare("SELECT id, body FROM comments ORDER BY id")
            .unwrap();
        let rows = comments
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .unwrap();
        let there: Vec<(i64, String)> = rows.collect::<Result<_, _>>().unwrap();
        assert_eq!(there, yes, "{turn}: {:?}", s.lines.all());
    }
}

#[test]
fn a_call_that_never_ends_does_not_keep_it_from_stopping() {
    let ends = |stays: bool| {
        let (clock, mut s, stream) = held(|settings| settings.grace = Duration::from_millis(200));
        let _still_there = stays.then_some(stream);
        let since = Instant::now();
        s.stop().unwrap();
        assert!(since.elapsed() < LONG / 2);
        clock.hold.store(false, Ordering::SeqCst);
    };
    ends(true);
    ends(false);
}

#[test]
fn an_agent_that_hangs_up_a_lot_holds_up_nobody_else() {
    let (clock, mut s, first) = held(|settings| settings.grace = LONG);
    // One after another they wait for their turn, and their senders are gone.
    let comment = json!({ "comment": { "id": "TST-1", "body": "Good bye." } });
    // Never more at once than there is room for. If there were none, whoever is silent for a
    // moment before they write would have to go, and a busy computer makes anybody silent.
    for _ in 0..30 {
        let gone = [(); 50].map(|()| {
            let mut stream = s.connect();
            s.write_on(&mut stream, &s.key, &s.call_as_json(&comment));
            stream.shutdown(Shutdown::Write).unwrap();
            stream
        });
        // The server lets go of them at once, although none of their calls is done.
        for mut stream in gone {
            assert_eq!(stream.read(&mut [0; 1]).unwrap(), 0);
        }
    }
    // Not one of them ends before the clock goes on. So whoever gets an answer now
    // has waited for none of them.
    let mut other = s.connect();
    let whoami = s.call_as_json(&json!("whoami"));
    assert_eq!(s.ask_on(&mut other, &s.reader, &whoami), 200);
    assert!(clock.hold.load(Ordering::SeqCst));
    // They are all done in the end.
    clock.hold.store(false, Ordering::SeqCst);
    assert_eq!(answer(first).status, 200);
    let done = || {
        let lines = s.lines.all();
        let of_them = lines
            .iter()
            .filter(|line| line.contains(" crew 1 comment 200 "));
        of_them.count()
    };
    until_come("all of them", 1500, done);
    assert_eq!(done(), 1500);
    let comments: i64 = common::one(&s.store, "SELECT count(*) FROM comments");
    assert_eq!(comments, 1500);
    s.stop().unwrap();
}

/// Whether the disk answers that every folder called `gone` is on.
static ANSWERS: AtomicBool = AtomicBool::new(false);

fn look_up_on_a_bad_disk(place: &Place) -> Result<Spot, CoreError> {
    while place.folder.ends_with("gone") && !ANSWERS.load(Ordering::SeqCst) {
        thread::sleep(Duration::from_millis(5));
    }
    Spot::look_up(place)
}

#[test]
fn a_folder_that_does_not_answer_holds_up_only_whoever_is_in_it() {
    let s = running(|settings| settings.look_up = look_up_on_a_bad_disk);
    s.without_the_disk();
    let create = json!({ "create": { "issue": { "title": "one" } } });
    assert_eq!(s.call(&create).status, 200);
    let place = json!({ "program": "test", "folder": s.dir.path().join("gone") });
    let comment = json!({ "comment": { "id": "TST-1", "body": "Hello." } });
    let from_there = || {
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": comment });
        let mut stream = s.connect();
        s.write_on(&mut stream, &s.key, &serde_json::to_vec(&call).unwrap());
        stream
    };
    let since = Instant::now();
    let mut waits = from_there();
    let file = s.put(&format!(
        "Content-Length: 0\r\nNonlinear-Place: {place}\r\n"
    ));
    // More of them than there are places for all calls.
    for _ in 0..120 {
        drop(from_there());
    }
    // The same agent goes on in another folder, and so does everybody else.
    assert_eq!(s.call(&comment).status, 200);
    let whoami = s.call_as_json(&json!("whoami"));
    assert_eq!(s.ask_on(&mut s.connect(), &s.reader, &whoami), 200);
    // None of them waited for the one that is still being looked up.
    waits.set_nonblocking(true).unwrap();
    let error = waits.read(&mut [0; 1]).unwrap_err();
    assert_eq!(error.kind(), ErrorKind::WouldBlock);
    waits.set_nonblocking(false).unwrap();

    for stream in [waits, file] {
        let refused = answer(stream);
        let took = since.elapsed();
        assert!(
            took >= Duration::from_secs(4) && took < LONG / 2,
            "{took:?}"
        );
        assert_eq!(refused.status, 400);
        let why = refused.message();
        assert!(why.contains("didn't respond"), "{why}");
        assert!(why.contains("Nothing was done"), "{why}");
    }
    // That stays so when the disk is back.
    let refused = || {
        let lines = s.lines.all();
        let of_them = lines
            .iter()
            .filter(|line| line.contains(" crew 1 comment 400 "));
        of_them.count()
    };
    until_come("their lines", 121, refused);
    assert_eq!(refused(), 121);
    ANSWERS.store(true, Ordering::SeqCst);
    assert_eq!(answer(from_there()).status, 200);
    let comments: i64 = common::one(&s.store, "SELECT count(*) FROM comments");
    assert_eq!(comments, 2);
    assert_eq!(s.kept(), (Vec::new(), 0));
}

#[test]
fn every_request_that_was_read_gets_its_line() {
    let mut s = running(|_| ());
    let issue = json!({ "create": { "issue": { "title": "one" } } });
    s.call(&issue);
    let comment = json!({ "comment": { "id": "TST-1", "body": "Good bye." } });
    let team = json!({ "owner": { "add_team": { "prefix": "NEW", "name": "New" } } });
    for (key, op, line) in [
        (s.key.as_str(), &comment, " crew 1 comment 200 "),
        (s.key.as_str(), &team, " crew 1 add team 403 "),
        (s.reader.as_str(), &comment, " read only comment 403 "),
        ("nlc_wrong", &comment, " nobody call 401 "),
    ] {
        for turn in 0..80 {
            let mut stream = s.connect();
            s.write_on(&mut stream, key, &s.call_as_json(op));
            // Gone at once, or while it is being answered.
            thread::sleep(Duration::from_millis(turn % 2));
            drop(stream);
        }
        let lines = || s.lines.all().iter().filter(|l| l.contains(line)).count();
        until_come(line, 80, lines);
        assert_eq!(lines(), 80, "{line}");
    }
    // One without a body has been read whole when the sender turns out to be gone.
    let refused = " nobody fetch file 401 ";
    for _ in 0..80 {
        let head = s.head("GET /v1/blobs/00", "nlc_wrong", "");
        write!(s.connect(), "{head}\r\n").unwrap();
    }
    let lines = || {
        let all = s.lines.all();
        all.iter().filter(|line| line.contains(refused)).count()
    };
    until_come(refused, 80, lines);
    s.stop().unwrap();
    let comments: i64 = common::one(&s.store, "SELECT count(*) FROM comments");
    assert_eq!(comments, 80);
}

#[test]
fn a_backup_that_hangs_holds_up_neither_calls_nor_stopping() {
    let clock = slow();
    clock.hold_backups.store(true, Ordering::SeqCst);
    let mut s = start(clock.clone(), |settings| settings.grace = LONG);
    until("the backup to hang", || clock.held.load(Ordering::SeqCst));
    let create = json!({ "create": { "issue": { "title": "one" } } });
    assert_eq!(s.call(&create).status, 200);
    let since = Instant::now();
    s.stop().unwrap();
    assert!(since.elapsed() < LONG / 2);
    clock.hold_backups.store(false, Ordering::SeqCst);
}

#[test]
fn a_connection_with_nothing_moving_on_it_ends() {
    // Many times the pause below, or a busy computer would make it a silence.
    let silence = Duration::from_millis(500);
    let s = running(|settings| settings.silence = silence);
    let mut silent = s.connect();
    assert_eq!(silent.read(&mut [0; 1]).unwrap(), 0);
    // One that sends now and then is left alone, however long it takes.
    let bytes = some_bytes(30);
    let mut slow = s.put("Content-Length: 30\r\n");
    let since = Instant::now();
    for byte in bytes.chunks(1) {
        thread::sleep(silence / 25);
        slow.write_all(byte).unwrap();
    }
    assert!(since.elapsed() > silence);
    assert_eq!(answer(slow).status, 200);
}

#[test]
fn silence_is_counted_from_what_was_said_last() {
    let silence = Duration::from_millis(500);
    let s = running(|settings| settings.silence = silence);
    let mut never = s.connect();
    let mut once = s.connect();
    let since = Instant::now();
    assert_eq!(
        s.ask_on(&mut once, &s.key, &s.call_as_json(&json!("whoami"))),
        200
    );
    for (name, stream) in [("never", &mut never), ("once", &mut once)] {
        assert_eq!(stream.read(&mut [0; 1]).unwrap(), 0, "{name}");
        let after = since.elapsed();
        assert!(
            after >= silence / 2 && after < silence * 9 / 5,
            "{name}: {after:?}"
        );
    }
}

#[test]
fn a_connection_that_is_used_now_and_then_stays() {
    let silence = Duration::from_millis(500);
    let s = running(|settings| settings.silence = silence);
    let whoami = s.call_as_json(&json!("whoami"));
    let (mut asks, mut writes) = (s.connect(), s.connect());
    let since = Instant::now();
    // One asks again and again. The other takes its time with its first lines. It
    // doesn't wait for the calls, because one can take so long on a busy disk that
    // it would really be silent.
    let head = s.head("GET /v1/health", "", "");
    thread::scope(|both| {
        both.spawn(|| {
            while since.elapsed() < 2 * silence {
                assert_eq!(s.ask_on(&mut asks, &s.key, &whoami), 200);
                thread::sleep(silence / 4);
            }
        });
        for piece in head.as_bytes().chunks(head.len().div_ceil(10)) {
            writes.write_all(piece).unwrap();
            thread::sleep(silence / 4);
        }
    });
    assert!(since.elapsed() > 2 * silence);
    writes.write_all(b"\r\n").unwrap();
    assert_eq!(answer(writes).status, 200);
}

#[test]
fn an_answer_that_takes_long_is_not_a_silence() {
    let silence = Duration::from_millis(300);
    let (clock, s, stream) = held(|settings| settings.silence = silence);
    thread::sleep(2 * silence);
    clock.hold.store(false, Ordering::SeqCst);
    assert_eq!(answer(stream).json()["ok"], "TST-2");
    drop(s);
}

#[test]
fn a_connection_does_not_wait_for_ever_for_one_answer() {
    let (clock, s, mut stream) = held(|settings| settings.longest = Duration::from_millis(500));
    // Without a word, because whoever answers is still at it.
    assert_eq!(stream.read(&mut [0; 1]).unwrap(), 0);
    clock.hold.store(false, Ordering::SeqCst);
    until("its line", || {
        let lines = s.lines.all();
        lines
            .iter()
            .any(|line| line.contains(" crew 1 create 200 "))
    });
}

#[test]
fn whoever_does_not_take_what_it_asked_for_is_silent() {
    let silence = Duration::from_millis(500);
    let s = running(|settings| settings.silence = silence);
    // More than the two ends of a connection keep for each other.
    let bytes = some_bytes(30 * 1024 * 1024);
    let saved = s.save(&bytes).json();
    let sha = saved["ok"]["sha"].as_str().unwrap();
    let mut stream = s.connect();
    let head = s.head(&format!("GET /v1/blobs/{sha}"), &s.key, "");
    write!(stream, "{head}\r\n").unwrap();
    // The server reads the whole file before its first byte, which takes long on a busy disk.
    stream.peek(&mut [0]).unwrap();
    thread::sleep(3 * silence);
    let mut got = Vec::new();
    let _ = stream.read_to_end(&mut got);
    assert!(got.len() < bytes.len(), "all {} bytes came", got.len());
}

#[test]
fn it_stops_when_the_data_folder_is_moved() {
    let mut s = running(|settings| settings.every = Duration::from_millis(20));
    let data = s.store.dir().to_owned();
    let moved = data.with_extension("moved");
    fs::rename(&data, &moved).unwrap();
    let error = s.ended().unwrap_err();
    assert!(error.to_string().contains("was moved or replaced"));
    assert!(TcpStream::connect(("127.0.0.1", s.port)).is_err());
    fs::rename(&moved, &data).unwrap();
}

#[test]
fn it_stops_at_the_first_call_after_its_folder_was_moved() {
    // No round of its regular jobs finds out before.
    let mut s = running(|settings| settings.every = 10 * LONG);
    until("the first round", || {
        s.lines.all().iter().any(|line| line.contains("backup"))
    });
    // A file that is on its way meanwhile isn't kept in either place.
    let mut slow = s.put("Content-Length: 6\r\n");
    slow.write_all(b"a f").unwrap();
    until("the file to begin", || s.kept().1 == 1);
    let data = s.store.dir().to_owned();
    let elsewhere = TempDir::new().unwrap();
    let moved = elsewhere.path().join("moved");
    fs::rename(&data, &moved).unwrap();
    fs::create_dir(&data).unwrap();
    fs::File::create(data.join("nonlinear.lock")).unwrap();
    fs::create_dir(data.join("files")).unwrap();
    slow.write_all(b"ile").unwrap();
    let refused = answer(slow);
    assert_eq!(refused.status, 503, "{}", refused.message());
    let error = s.ended().unwrap_err();
    assert!(error.to_string().contains("was moved or replaced"));
    let inside = |folder: &str| fs::read_dir(data.join(folder)).unwrap().count();
    assert_eq!((inside(""), inside("files")), (2, 0));
    fs::rename(&data, elsewhere.path().join("other")).unwrap();
    fs::rename(&moved, &data).unwrap();
    assert_eq!(s.kept().0, [] as [PathBuf; 0]);
}

#[test]
fn health_proves_that_this_server_wrote_server_json() {
    let s = running(|_| ());
    let read = |s: &Running| -> ServerFile {
        let text = fs::read_to_string(s.store.dir().join(SERVER_FILE)).unwrap();
        serde_json::from_str(&text).unwrap()
    };
    let there = read(&s);
    let lock = fs::metadata(s.store.dir().join("nonlinear.lock")).unwrap();
    let (device, inode) = (lock.dev(), lock.ino());
    assert_eq!(there.folder, FolderId { device, inode });
    assert!(there.is_about(s.store.dir()).unwrap());
    // Files on two disks can have the same number.
    for folder in [(device + 1, inode), (device, inode + 1)] {
        let (device, inode) = folder;
        let folder = FolderId { device, inode };
        let other = ServerFile {
            folder,
            ..there.clone()
        };
        assert!(!other.is_about(s.store.dir()).unwrap());
    }
    let ask = |more: &str| {
        let mut stream = s.connect();
        let head = s.head("GET /v1/health", "", more);
        write!(stream, "{head}\r\n").unwrap();
        answer(stream)
    };
    // Whoever brings nothing gets what everybody gets.
    let plain = ask("").json();
    let expected = json!({ "name": "nonlinear", "version": "0.1.0" });
    assert_eq!(plain, expected);
    let mut proofs = Vec::new();
    for challenge in ["0a".repeat(32), "0b".repeat(32)] {
        let health = ask(&format!("Nonlinear-Challenge: {challenge}\r\n"));
        assert!(!String::from_utf8_lossy(&health.body).contains(&there.secret));
        let health: Health = serde_json::from_slice(&health.body).unwrap();
        assert_eq!(health.proof, there.proof(&challenge));
        assert_eq!(health.pid, Some(std::process::id()));
        assert!(there.is_from(&health, &challenge));
        assert!(!there.is_from(&health, &"0c".repeat(32)));
        proofs.push(health.proof.unwrap());
    }
    assert_ne!(proofs[0], proofs[1]);
    let twice = format!("Nonlinear-Challenge: {}\r\n", "0a".repeat(32)).repeat(2);
    for odd in [
        "Nonlinear-Challenge: \r\n".to_owned(),
        format!("Nonlinear-Challenge: {}\r\n", "0a".repeat(31)),
        format!("Nonlinear-Challenge: {}\r\n", "0g".repeat(32)),
        twice,
    ] {
        assert_eq!(ask(&odd).status, 400, "{odd}");
    }
    // It is new at each start, and nowhere but in the file.
    assert_ne!(read(&running(|_| ())).secret, there.secret);
    assert!(!format!("{there:?}").contains(&there.secret));
    let lines = s.lines.all().join("\n");
    assert!(!lines.contains(&there.secret), "{lines}");
}

/// Which folder is meant goes by the file that carries the lock, so that has to be
/// one file in one place.
#[test]
fn a_folder_is_known_only_by_a_lock_of_its_own() {
    let top = TempDir::new().unwrap();
    let folder = top.path().join("data");
    fs::create_dir(&folder).unwrap();
    let lock = folder.join("nonlinear.lock");
    fs::write(&lock, "").unwrap();
    let there = ServerFile {
        port: 1,
        pid: 1,
        folder: FolderId::of(&folder).unwrap(),
        secret: String::new(),
    };
    assert!(there.is_about(&folder).unwrap());
    let refused = |words: &str| {
        for error in [
            FolderId::of(&folder).unwrap_err(),
            there.is_about(&folder).unwrap_err(),
        ] {
            let said = error.to_string();
            assert!(said.contains(words), "{said}");
            assert!(said.ends_with("and try again."), "{said}");
            assert!(!said.contains("os error"), "{said}");
        }
    };
    let second = top.path().join("second");
    fs::hard_link(&lock, &second).unwrap();
    refused("shared by multiple folders");

    // A folder without one is no folder that a server runs on.
    fs::rename(&lock, top.path().join("first")).unwrap();
    assert!(!there.is_about(&folder).unwrap());
    let missing = FolderId::of(&folder).unwrap_err();
    assert_eq!(missing.kind(), ErrorKind::NotFound);
    symlink(&second, &lock).unwrap();
    refused("isn't a regular file");
    fs::rename(&lock, top.path().join("link")).unwrap();
    fs::create_dir(&lock).unwrap();
    refused("isn't a regular file");
    let mode = |mode| fs::set_permissions(&folder, Permissions::from_mode(mode)).unwrap();
    mode(0o000);
    let closed = FolderId::of(&folder).unwrap_err().to_string();
    mode(0o700);
    assert!(closed.contains("Check your read permissions"), "{closed}");
}

#[test]
fn it_leaves_the_place_of_another_server_alone() {
    let mut s = running(|_| ());
    let place = s.store.dir().join(SERVER_FILE);
    // Only its secret is another one. The rest could be the same by chance.
    let there = fs::read_to_string(&place).unwrap();
    let mut other: ServerFile = serde_json::from_str(&there).unwrap();
    other.secret = "0b".repeat(32);
    let other = serde_json::to_string(&other).unwrap();
    fs::write(&place, &other).unwrap();
    s.stop().unwrap();
    assert_eq!(fs::read_to_string(&place).unwrap(), other);
}

/// The same for the folders in here, and how many threads wait for them.
static ANSWERS_AT_LAST: AtomicBool = AtomicBool::new(false);
static WAITING: AtomicUsize = AtomicUsize::new(0);

fn look_up_on_a_disk_that_hangs(place: &Place) -> Result<Spot, CoreError> {
    let hangs = place.folder.to_string_lossy().contains("hangs");
    if hangs {
        WAITING.fetch_add(1, Ordering::SeqCst);
        while !ANSWERS_AT_LAST.load(Ordering::SeqCst) {
            thread::sleep(Duration::from_millis(5));
        }
        WAITING.fetch_sub(1, Ordering::SeqCst);
    }
    Spot::look_up(place)
}

/// A disk may never answer, and a thread that asks it can't be called back. There are 512 for
/// everybody. So neither one folder nor many of them on such a disk can use them all up.
#[test]
fn folders_that_never_answer_leave_threads_for_everybody_else() {
    let mut s = running(|settings| settings.look_up = look_up_on_a_disk_that_hangs);
    let ask_from = |folder: &str| {
        let place = json!({ "program": "test", "folder": s.dir.path().join(folder) });
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": "whoami" });
        let call = serde_json::to_vec(&call).unwrap();
        s.write_on(&mut s.connect(), &s.key, &call);
    };
    let whoami = s.call_as_json(&json!("whoami"));
    // An agent in a folder that is fine, which is looked at too.
    let healthy = || s.call(&json!("whoami"));
    let others_are_answered = || {
        let mut other = s.connect();
        other
            .set_read_timeout(Some(Duration::from_secs(20)))
            .unwrap();
        assert_eq!(s.ask_on(&mut other, &s.reader, &whoami), 200);
    };
    for _ in 0..600 {
        ask_from("hangs");
    }
    others_are_answered();
    // On a busy computer the first of them can come later than that answer.
    until("one of them to hang", || WAITING.load(Ordering::SeqCst) > 0);
    let of_one = WAITING.load(Ordering::SeqCst);
    assert!((1..=8).contains(&of_one), "{of_one}");
    assert_eq!(healthy().status, 200);
    for number in 0..600 {
        ask_from(&format!("hangs {number}"));
    }
    others_are_answered();
    let of_all = WAITING.load(Ordering::SeqCst);
    assert!(of_all <= 256, "{of_all}");
    // Then nobody's folder can be looked at. An agent hears that it isn't about its own.
    until("all of them to hang", || {
        WAITING.load(Ordering::SeqCst) == 256
    });
    let refused = healthy();
    assert_eq!(refused.status, 400);
    let why = refused.message();
    assert!(why.contains("Too many other folders"), "{why}");
    assert!(why.contains("Nothing was done"), "{why}");
    // It stops as well, while the disk still says nothing.
    s.stop().unwrap();
    ANSWERS_AT_LAST.store(true, Ordering::SeqCst);
}
