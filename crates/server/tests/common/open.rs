//! A server with a window, on a real port, and somebody who sends it exactly what a test
//! says.

use std::collections::BTreeMap;
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use nonlinear_core::testing::{TestClock, owner_ctx};
use nonlinear_core::{Clock, CoreError, Home, NewCrew, NewIssue, Store};
use nonlinear_server::{Desk, Opened, Settings, StandIn, Window, listen, serve_until};
use nonlinear_wire::CopyKind;
use serde_json::{Value, json};
use tempfile::TempDir;
use tokio::net::TcpSocket;
use tokio::sync::oneshot;
use uuid::Uuid;

use super::Lines;

/// Long enough for any computer, and never waited for when all is well.
pub const LONG: Duration = Duration::from_secs(60);

/// Waits until something is so.
pub fn until(what: &str, so: impl Fn() -> bool) {
    until_every(Duration::from_millis(5), what, so);
}

/// The same for something that takes new connections to find out. Each one keeps a port of
/// this Mac for half a minute after it has ended, and there are only 16,000 for everybody.
pub fn until_it_answers(what: &str, so: impl Fn() -> bool) {
    until_every(Duration::from_millis(100), what, so);
}

fn until_every(pause: Duration, what: &str, so: impl Fn() -> bool) {
    let since = Instant::now();
    while !so() {
        assert!(since.elapsed() < LONG, "waited too long for: {what}");
        thread::sleep(pause);
    }
}

/// A running server with a window, the team `TST` and the crew member `agent-a`.
pub struct Open {
    pub port: u16,
    /// The window's key.
    pub key: String,
    pub desk: Arc<StandIn>,
    pub store: Arc<Store>,
    pub clock: Arc<TestClock>,
    pub lines: Lines,
    stop: Option<oneshot::Sender<()>>,
    served: Option<JoinHandle<Result<(), CoreError>>>,
    // Last, when nothing uses it any more.
    pub dir: TempDir,
}

/// What came back.
#[derive(Debug, Clone)]
pub struct Got {
    pub status: u16,
    /// By their names in small letters.
    pub headers: BTreeMap<String, String>,
    pub body: Vec<u8>,
}

impl Got {
    pub fn json(&self) -> Value {
        serde_json::from_slice(&self.body)
            .unwrap_or_else(|_| panic!("no JSON: {}", String::from_utf8_lossy(&self.body)))
    }

    /// What a call that worked gives back.
    pub fn ok(&self) -> Value {
        assert_eq!(self.status, 200, "{}", self.json());
        self.json()["ok"].clone()
    }

    /// The words of one that was refused with this status.
    pub fn refused(&self, status: u16) -> String {
        assert_eq!(self.status, status, "{}", self.json());
        self.json()["message"].as_str().expect("words").to_owned()
    }

    /// Everything that came, as text.
    pub fn all(&self) -> String {
        let body = String::from_utf8_lossy(&self.body);
        format!("{} {:?} {body}", self.status, self.headers)
    }
}

/// Whoever sends something to a server of this Mac, with a key or without one.
pub struct Sender<'a> {
    pub port: u16,
    pub key: &'a str,
    /// Whether it is our own page that sends it, as a browser says so.
    pub is_page: bool,
}

impl<'a> Sender<'a> {
    /// The page in the window of a copy of a backup.
    pub fn page_of(copy: &'a Opened) -> Sender<'a> {
        Sender {
            port: copy.port,
            key: &copy.key,
            is_page: true,
        }
    }

    pub fn send(&self, line: &str, body: &[u8]) -> Got {
        let here = format!("127.0.0.1:{}", self.port);
        let mut head = format!("{line} HTTP/1.1\r\nHost: {here}\r\n");
        head.push_str(&format!("Authorization: Bearer {}\r\n", self.key));
        if self.is_page {
            head.push_str(&format!(
                "Origin: http://{here}\r\nSec-Fetch-Site: same-origin\r\n"
            ));
        }
        head.push_str(&format!(
            "Content-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        ));
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        stream.set_read_timeout(Some(LONG)).unwrap();
        let _ = stream.write_all(&[head.as_bytes(), body].concat());
        got(&mut BufReader::new(stream)).0
    }

    pub fn call(&self, op: &Value) -> Got {
        let place = json!({ "program": "window", "folder": "/" });
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
        self.send("POST /v1/call", &serde_json::to_vec(&call).unwrap())
    }

    pub fn asks(&self, op: &Value) -> Got {
        self.call(&json!({ "window": op }))
    }
}

pub fn open() -> Open {
    Open::with(|_| ())
}

impl Open {
    pub fn with(change: impl FnOnce(&mut Settings)) -> Open {
        Open::of(CopyKind::Test, change)
    }

    pub fn of(copy: CopyKind, change: impl FnOnce(&mut Settings)) -> Open {
        Open::on(TempDir::new().unwrap(), copy, change)
    }

    /// On a folder that may have something in it.
    pub fn on(dir: TempDir, copy: CopyKind, change: impl FnOnce(&mut Settings)) -> Open {
        let desk = Arc::new(StandIn::default());
        Open::at(dir, "data", copy, desk.clone(), desk, change)
    }

    pub fn at(
        dir: TempDir,
        name: &str,
        copy: CopyKind,
        desk: Arc<StandIn>,
        asked: Arc<dyn Desk>,
        change: impl FnOnce(&mut Settings),
    ) -> Open {
        let clock = Arc::new(TestClock::new());
        let read_by: Arc<dyn Clock> = clock.clone();
        let home = Home::open(&dir.path().join(name)).unwrap();
        let store = Arc::new(Store::open(home, read_by).unwrap());
        let is_new = super::one::<i64>(&store, "SELECT count(*) FROM teams") == 0;
        if is_new {
            store.add_team(&owner_ctx(), "TST", "Test").unwrap();
            store.add_crew(&owner_ctx(), crew("agent-a")).unwrap();
        }
        // Nothing here is about the disk, and that may be busy.
        store
            .with_writer(|conn| Ok(conn.pragma_update(None, "synchronous", false)?))
            .unwrap();
        let window = Window::new(asked, copy).unwrap();
        let key = window.key.clone();
        let lines = Lines::default();
        let mut settings = Settings {
            log: lines.log(),
            window: Some(window),
            // Never the owner's own iCloud Drive. A test that needs one names a folder.
            cloud: None,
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
        until("it to listen", || {
            assert!(!served.is_finished(), "it doesn't start");
            let lines = lines.all();
            lines.iter().any(|line| line.contains(" is listening on "))
        });
        // From what it says, because a backup that is looked into writes no `server.json`.
        let said = lines.all();
        let said = said.iter().find(|line| line.contains(" is listening on "));
        let port = said.unwrap().rsplit(':').next().unwrap().parse().unwrap();
        let s = Open {
            port,
            key,
            desk,
            store,
            clock,
            lines,
            stop: Some(stop),
            served: Some(served),
            dir,
        };
        // On a new folder it makes a backup at once, and that is news. A test that waits for
        // news of its own begins after that.
        if is_new && matches!(copy, CopyKind::Everyday | CopyKind::Test) {
            until_it_answers("the first backup", || {
                let since = json!({ "changes_since": { "at": 0 } });
                names(&s.asks(&since).ok(), "parts").contains(&"backups".to_owned())
            });
        }
        s
    }

    pub fn file(&self, name: &str) -> String {
        fs::read_to_string(self.store.dir().join(name)).unwrap()
    }

    pub fn owner_key(&self) -> String {
        self.file("owner.key")
    }

    pub fn reader_key(&self) -> String {
        self.file("read.key")
    }

    /// The key of `agent-a`.
    pub fn crew_key(&self) -> String {
        let keys: Value = serde_json::from_str(&self.file("keys.json")).unwrap();
        keys["AGENT-A"].as_str().unwrap().into()
    }

    /// The key of another agent, who is added for it.
    pub fn another_key(&self) -> String {
        self.window(&json!({ "owner": { "add_crew": { "name": "agent-b", "family": "two" } } }))
            .ok();
        let keys: Value = serde_json::from_str(&self.file("keys.json")).unwrap();
        keys["AGENT-B"].as_str().unwrap().into()
    }

    pub fn here(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    pub fn connect(&self) -> TcpStream {
        let stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        stream.set_read_timeout(Some(LONG)).unwrap();
        stream
    }

    /// The first lines of a request. `Host` is ours unless the headers say one.
    pub fn head(&self, line: &str, headers: &[(&str, &str)]) -> String {
        let mut head = format!("{line} HTTP/1.1\r\n");
        if !headers.iter().any(|(name, _)| *name == "Host") {
            head.push_str(&format!("Host: 127.0.0.1:{}\r\n", self.port));
        }
        for (name, value) in headers {
            head.push_str(&format!("{name}: {value}\r\n"));
        }
        head + "\r\n"
    }

    /// Sends one request on a connection of its own.
    pub fn send(&self, line: &str, headers: &[(&str, &str)], body: &[u8]) -> Got {
        let length = body.len().to_string();
        let more = [("Content-Length", length.as_str()), ("Connection", "close")];
        let head = self.head(line, &[headers, &more].concat());
        if line.starts_with("HEAD ") {
            // Such an answer is only its first lines.
            let mut stream = self.connect();
            stream.write_all(head.as_bytes()).unwrap();
            return got_head(&mut BufReader::new(stream)).0;
        }
        self.bytes(&[head.as_bytes(), body].concat())
    }

    /// Sends these bytes, and nothing else.
    pub fn bytes(&self, bytes: &[u8]) -> Got {
        let mut stream = self.connect();
        // It may be refused before all of it is there.
        let _ = stream.write_all(bytes);
        got(&mut BufReader::new(stream)).0
    }

    pub fn call_as_json(&self, op: &Value) -> Vec<u8> {
        let place = json!({ "program": "window", "folder": "/" });
        let call =
            json!({ "request_id": Uuid::new_v4(), "place": place, "is_read": true, "op": op });
        serde_json::to_vec(&call).unwrap()
    }

    /// A call by a program, with this key.
    pub fn call(&self, key: &str, op: &Value) -> Got {
        let key = format!("Bearer {key}");
        let body = self.call_as_json(op);
        self.send("POST /v1/call", &[("Authorization", &key)], &body)
    }

    /// A call by our own page, as a browser sends it.
    pub fn window(&self, op: &Value) -> Got {
        self.page_sends("POST /v1/call", &self.call_as_json(op))
    }

    /// One of the window's own calls, by our own page.
    pub fn asks(&self, op: &Value) -> Got {
        self.window(&json!({ "window": op }))
    }

    /// Any request by our own page.
    pub fn page_sends(&self, line: &str, body: &[u8]) -> Got {
        let (key, here) = (format!("Bearer {}", self.key), self.here());
        let headers = [
            ("Authorization", key.as_str()),
            ("Origin", &here),
            ("Sec-Fetch-Site", "same-origin"),
        ];
        self.send(line, &headers, body)
    }

    /// Follows the changes as our own page does.
    pub fn follow(&self, at: i64) -> Following {
        let following = self.try_to_follow(at);
        assert_eq!(following.head.status, 200, "{}", following.head.all());
        following
    }

    pub fn try_to_follow(&self, at: i64) -> Following {
        self.follow_on(self.connect(), at)
    }

    /// The same as the window with this word.
    pub fn follow_as(&self, word: &str) -> Following {
        self.follow_on(self.connect(), format!("0&window={word}"))
    }

    /// Follows the changes on a connection for which this Mac keeps next to nothing on the
    /// page's side, so that one that isn't read is soon full.
    pub fn follow_narrowly(&self, at: i64) -> Following {
        let address = SocketAddr::from(([127, 0, 0, 1], self.port));
        let runtime = tokio::runtime::Runtime::new().unwrap();
        let stream = runtime.block_on(async {
            let socket = TcpSocket::new_v4().unwrap();
            socket.set_recv_buffer_size(4096).unwrap();
            socket.connect(address).await.unwrap().into_std().unwrap()
        });
        stream.set_nonblocking(false).unwrap();
        stream.set_read_timeout(Some(LONG)).unwrap();
        self.follow_on(stream, at)
    }

    fn follow_on(&self, mut stream: TcpStream, at: impl std::fmt::Display) -> Following {
        let key = format!("Bearer {}", self.key);
        let headers = [
            ("Authorization", key.as_str()),
            ("Sec-Fetch-Site", "same-origin"),
        ];
        let head = self.head(&format!("GET /v1/changes?at={at}"), &headers);
        stream.write_all(head.as_bytes()).unwrap();
        let mut from = BufReader::new(stream);
        let (head, chunked) = got_head(&mut from);
        let (head, over) = if chunked {
            (head, false)
        } else {
            (with_body(head, &mut from), true)
        };
        Following {
            from,
            head,
            text: String::new(),
            beats: 0,
            over,
            cut: false,
        }
    }

    /// An issue of the owner's.
    pub fn issue(&self, title: &str) -> String {
        issue(&self.store, title)
    }

    /// Puts a file on an issue and gives back its number.
    pub fn attach(&self, issue: &str, name: &str, bytes: &[u8]) -> i64 {
        let (sha, _) = self.store.save_blob(&owner_ctx(), bytes).unwrap();
        let attached = self.store.attach(&owner_ctx(), issue, name, &sha).unwrap();
        attached.id
    }

    /// Asks it to stop, and says how long that took.
    pub fn stop(&mut self) -> Duration {
        let since = Instant::now();
        drop(self.stop.take());
        self.ended().unwrap();
        since.elapsed()
    }

    /// Waits until it has stopped, and gives back what it says about that.
    pub fn ended(&mut self) -> Result<(), CoreError> {
        let served = self.served.take().unwrap();
        until("the server to stop", || served.is_finished());
        served.join().unwrap()
    }

    /// Stops it and gives back its folder, with nothing holding on to that any more.
    pub fn leave(mut self) -> TempDir {
        if self.served.is_some() {
            self.stop();
        }
        super::wait_for_the_last_hold(&self.store);
        std::mem::replace(&mut self.dir, TempDir::new().unwrap())
    }
}

impl Drop for Open {
    fn drop(&mut self) {
        drop(self.stop.take());
    }
}

pub fn issue(store: &Store, title: &str) -> String {
    let new = NewIssue {
        fields: Vec::new(),
        team: None,
        title: title.into(),
        description: String::new(),
        kind: None,
        area: None,
        priority: 0,
        project: None,
        milestone: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: Vec::new(),
        outside: false,
        status: None,
        owners: Vec::new(),
        cycle: None,
        estimate: None,
        starts_on: None,
        due_on: None,
        files: Vec::new(),
    };
    store.create_issue(&owner_ctx(), new, true).unwrap()
}

pub fn crew(name: &str) -> NewCrew {
    NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    }
}

/// One connection for many requests, one after the other.
pub struct Line<'a> {
    s: &'a Open,
    on: Option<BufReader<TcpStream>>,
}

impl Line<'_> {
    pub fn to(s: &Open) -> Line<'_> {
        Line { s, on: None }
    }

    /// Sends a request and gives back what came. Of a stream that begins, only its first
    /// lines.
    pub fn send(&mut self, line: &str, headers: &[(&str, &str)], body: &[u8]) -> Got {
        let length = body.len().to_string();
        let more = [("Content-Length", length.as_str())];
        let head = self.s.head(line, &[headers, &more].concat());
        let request = [head.as_bytes(), body].concat();
        // The server may have ended the connection after the last one.
        for _ in 0..2 {
            let s = self.s;
            let on = self.on.get_or_insert_with(|| BufReader::new(s.connect()));
            let sent = on.get_mut().write_all(&request).is_ok();
            if sent && on.fill_buf().is_ok_and(|came| !came.is_empty()) {
                let (head, streams) = got_head(on);
                if streams {
                    self.on = None;
                    return head;
                }
                return with_body(head, on);
            }
            self.on = None;
        }
        panic!("no answer to {line} {headers:?}");
    }
}

/// Reads the first lines of an answer, and says whether its body comes in pieces.
fn got_head(from: &mut impl BufRead) -> (Got, bool) {
    let mut line = String::new();
    from.read_line(&mut line).unwrap();
    let status = line.split(' ').nth(1).and_then(|s| s.parse().ok());
    let status = status.unwrap_or_else(|| panic!("no answer: {line:?}"));
    let mut headers = BTreeMap::new();
    loop {
        line.clear();
        from.read_line(&mut line).unwrap();
        let Some((name, value)) = line.trim_end().split_once(": ") else {
            break;
        };
        let before = headers.insert(name.to_ascii_lowercase(), value.to_owned());
        assert!(before.is_none(), "{name} twice");
    }
    let chunked = headers
        .get("transfer-encoding")
        .is_some_and(|how| how == "chunked");
    let got = Got {
        status,
        headers,
        body: Vec::new(),
    };
    (got, chunked)
}

fn with_body(mut got: Got, from: &mut impl BufRead) -> Got {
    let length = got.headers.get("content-length");
    let length = length.map_or(0, |length| length.parse().unwrap());
    got.body = vec![0; length];
    from.read_exact(&mut got.body).unwrap();
    got
}

/// Reads one answer to its end, and says whether that end came as it should.
pub fn got(from: &mut impl BufRead) -> (Got, bool) {
    let (mut head, chunked) = got_head(from);
    if !chunked {
        return (with_body(head, from), true);
    }
    loop {
        match piece(from) {
            Piece::Some(bytes) => head.body.extend(bytes),
            Piece::End => return (head, true),
            Piece::Cut => return (head, false),
        }
    }
}

enum Piece {
    Some(Vec<u8>),
    End,
    Cut,
}

fn piece(from: &mut impl BufRead) -> Piece {
    let mut size = String::new();
    match from.read_line(&mut size) {
        Ok(1..) => {}
        Ok(_) | Err(_) => return Piece::Cut,
    }
    let size = usize::from_str_radix(size.trim_end(), 16).unwrap();
    // With the two bytes that end a piece.
    let mut bytes = vec![0; size + 2];
    if from.read_exact(&mut bytes).is_err() {
        return Piece::Cut;
    }
    if size == 0 {
        Piece::End
    } else {
        Piece::Some(bytes[..size].to_vec())
    }
}

/// A page that follows the changes.
pub struct Following {
    pub from: BufReader<TcpStream>,
    pub head: Got,
    text: String,
    /// How many signs came that all is well.
    pub beats: usize,
    over: bool,
    /// It ended in the middle.
    pub cut: bool,
}

impl Following {
    /// The next message, or nothing once it is over.
    pub fn next(&mut self) -> Option<Value> {
        let since = Instant::now();
        loop {
            // Signs that all is well would go on for ever.
            assert!(since.elapsed() < LONG, "waited too long for a message");
            if let Some(end) = self.text.find("\n\n") {
                let message: String = self.text.drain(..end + 2).collect();
                match message.trim_end().strip_prefix("data: ") {
                    Some(json) => return Some(serde_json::from_str(json).unwrap()),
                    None => {
                        assert_eq!(message, ":\n\n");
                        self.beats += 1;
                        continue;
                    }
                }
            }
            if self.over {
                return None;
            }
            match piece(&mut self.from) {
                Piece::Some(bytes) => self.text.push_str(str::from_utf8(&bytes).unwrap()),
                Piece::End => self.over = true,
                Piece::Cut => (self.over, self.cut) = (true, true),
            }
        }
    }

    /// The next message's changes.
    pub fn changes(&mut self) -> Value {
        self.next().expect("a message")["ok"].clone()
    }

    /// Reads on until an issue is named, and gives back everything that was named by then.
    pub fn until_issue(&mut self, id: &str) -> Vec<String> {
        let mut named = Vec::new();
        while !named.iter().any(|one| one == id) {
            named.extend(names(&self.changes(), "issues"));
        }
        named
    }
}

/// The names in one of the lists of `Changes`.
pub fn names(changes: &Value, list: &str) -> Vec<String> {
    let list = changes[list].as_array().unwrap();
    list.iter()
        .map(|one| one.as_str().unwrap().into())
        .collect()
}

/// Every file under a folder, with what is in it.
pub fn files_in(folder: &Path) -> Vec<(PathBuf, Vec<u8>)> {
    let mut all = Vec::new();
    for entry in fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            all.extend(files_in(&path));
        } else if path.is_file() {
            all.push((path.clone(), fs::read(&path).unwrap()));
        }
    }
    all
}

pub fn holds(bytes: &[u8], what: &str) -> bool {
    bytes
        .windows(what.len())
        .any(|there| there == what.as_bytes())
}
