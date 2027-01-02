//! The real program: its settings, how it starts and stops, and the owner's door.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeSet;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::{Duration, Instant};

use jiff::Timestamp;
use nonlinear_core::testing::{built, stand_in};
use nonlinear_wire::{EVERYDAY_FOLDER, FolderId, SERVER_FILE, ServerFile};
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};
use tempfile::TempDir;

const LONG: Duration = Duration::from_secs(60);

/// The program with nothing in its environment that could lead it to anybody's
/// real data.
fn program(user: &Path) -> Command {
    let mut command = Command::new(built(env!("CARGO_BIN_EXE_nonlinear-server")));
    command.env_clear().env("HOME", user);
    command
}

struct Place {
    user: TempDir,
    data: PathBuf,
}

impl Place {
    fn new() -> Place {
        let user = TempDir::new().unwrap();
        let data = user.path().join("data");
        Place { user, data }
    }

    fn command(&self) -> Command {
        let mut command = program(self.user.path());
        command.env("NONLINEAR_HOME", &self.data);
        command
    }

    fn start(&self) -> Running {
        self.start_with(|_| ())
    }

    fn start_with(&self, change: impl FnOnce(&mut Command)) -> Running {
        let mut command = self.command();
        command.env("NONLINEAR_PORT", "0").stderr(Stdio::piped());
        change(&mut command);
        let mut child = command.spawn().unwrap();
        let stderr = BufReader::new(child.stderr.take().unwrap());
        let (line, lines) = mpsc::channel();
        thread::spawn(move || {
            for one in stderr.lines().map_while(Result::ok) {
                if line.send(one).is_err() {
                    break;
                }
            }
        });
        let running = Running { child, lines };
        running.wait_for("is listening on 127.0.0.1:");
        running
    }

    fn owner(&self, call: &Value) -> Output {
        let mut command = self.command();
        command.args(["owner", &call.to_string()]).output().unwrap()
    }

    fn server_file(&self) -> PathBuf {
        self.data.join(SERVER_FILE)
    }
}

struct Running {
    child: Child,
    lines: Receiver<String>,
}

impl Running {
    fn wait_for(&self, words: &str) -> String {
        loop {
            let line = self.lines.recv_timeout(LONG).expect(words);
            if line.contains(words) {
                return line;
            }
        }
    }

    fn signal(&self, name: &str) {
        let pid = self.child.id().to_string();
        assert!(
            Command::new("/bin/kill")
                .args([name, &pid])
                .status()
                .unwrap()
                .success()
        );
    }

    fn ends_with(&mut self) -> Option<i32> {
        let since = Instant::now();
        loop {
            if let Some(status) = self.child.try_wait().unwrap() {
                return status.code();
            }
            assert!(since.elapsed() < LONG, "it doesn't stop");
            thread::sleep(Duration::from_millis(5));
        }
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// The server's answer as `non` prints it. The order of its parts means nothing.
fn told(asked: &Output) -> Value {
    serde_json::from_slice(&asked.stdout).unwrap()
}

fn text(bytes: &[u8]) -> String {
    String::from_utf8(bytes.to_vec()).unwrap()
}

/// It stops with exit code 1 and one line that says why, and nothing else.
fn refuses(command: &mut Command, words: &str) {
    let command = command.stdout(Stdio::piped()).stderr(Stdio::piped());
    // Not `output`, which would wait for ever for one that does start.
    let mut running = Running {
        child: command.spawn().unwrap(),
        lines: mpsc::channel().1,
    };
    let code = running.ends_with();
    let (mut said, mut answered) = (String::new(), String::new());
    let child = &mut running.child;
    let stderr = child.stderr.as_mut().unwrap();
    stderr.read_to_string(&mut said).unwrap();
    let stdout = child.stdout.as_mut().unwrap();
    stdout.read_to_string(&mut answered).unwrap();
    assert_eq!(code, Some(1), "{said}");
    assert!(said.contains(words), "{said}");
    // The folder that it is about stands below that.
    let ours = said.lines().filter(|line| !line.starts_with("> "));
    assert_eq!(ours.count(), 1, "{said}");
    assert_eq!(answered, "");
}

#[test]
fn it_needs_a_folder_and_never_takes_the_real_one() {
    let user = TempDir::new().unwrap();
    refuses(&mut program(user.path()), "NONLINEAR_HOME isn't set");
    let mut empty = program(user.path());
    refuses(empty.env("NONLINEAR_HOME", ""), "NONLINEAR_HOME isn't set");
    let real = user.path().join(PathBuf::from_iter(EVERYDAY_FOLDER));
    for arguments in [&[][..], &["owner", "\"back_up_now\""]] {
        let mut command = program(user.path());
        command.env("NONLINEAR_HOME", &real).args(arguments);
        refuses(&mut command, "is the real data folder");
        assert!(!real.exists());
    }
    assert_eq!(fs::read_dir(user.path()).unwrap().count(), 0);
}

#[test]
fn settings_that_make_no_sense_are_refused() {
    let place = Place::new();
    for minutes in [
        "0",
        "121",
        "-5",
        "+5",
        "1.5",
        "ten",
        " 5",
        "99999999999999999999",
    ] {
        let mut command = place.command();
        command.env("NONLINEAR_QUIET_MINUTES", minutes);
        refuses(&mut command, "a whole number from 1 to 120");
    }
    for port in ["-1", "65536", "http", "+80"] {
        let mut command = place.command();
        command.env("NONLINEAR_PORT", port);
        refuses(&mut command, "a whole number from 0 to 65535");
    }
    for arguments in [&["serve"][..], &["owner"], &["owner", "{}", "more"]] {
        refuses(place.command().args(arguments), "Run `nonlinear-server`");
    }
    assert!(!place.data.exists());
}

#[test]
fn it_says_where_it_is_and_tidies_up_when_asked_to_stop() {
    for signal in ["-TERM", "-INT"] {
        let place = Place::new();
        let mut server = place.start();
        let there: Value = serde_json::from_slice(&fs::read(place.server_file()).unwrap()).unwrap();
        assert_eq!(there["pid"], server.child.id());
        let mode = std::os::unix::fs::PermissionsExt::mode(
            &fs::metadata(place.server_file()).unwrap().permissions(),
        );
        assert_eq!(mode & 0o777, 0o600);
        // One server for one folder.
        refuses(&mut place.command(), "already open on the folder");
        assert!(place.server_file().exists());

        server.signal(signal);
        assert_eq!(server.ends_with(), Some(0), "{signal}");
        assert!(!place.server_file().exists());
        // It can start again at once.
        place.start();
    }
}

#[test]
fn a_port_that_is_taken_is_left_alone() {
    let place = Place::new();
    let other = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = other.local_addr().unwrap().port().to_string();
    let mut command = place.command();
    command.env("NONLINEAR_PORT", &port);
    refuses(&mut command, &format!("Port {port} is already in use"));
    assert!(!place.server_file().exists());
}

#[test]
fn a_log_that_nobody_reads_holds_up_nothing() {
    let place = Place::new();
    let mut command = place.command();
    command.env("NONLINEAR_PORT", "0").stderr(Stdio::piped());
    let mut child = command.spawn().unwrap();
    let mut unread = child.stderr.take().unwrap();
    let mut running = Running {
        child,
        lines: mpsc::channel().1,
    };
    let since = Instant::now();
    let there: Value = loop {
        assert!(since.elapsed() < LONG, "it doesn't start");
        thread::sleep(Duration::from_millis(5));
        if let Ok(there) = fs::read(place.server_file()) {
            break serde_json::from_slice(&there).unwrap();
        }
    };
    let port = u16::try_from(there["port"].as_u64().unwrap()).unwrap();
    // Each gets a line, and all of them are several times what a pipe holds.
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream.set_read_timeout(Some(LONG)).unwrap();
    let ask = format!(
        "GET /v1/blobs/{} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n",
        "0".repeat(64)
    );
    let mut answers = BufReader::new(stream.try_clone().unwrap());
    for turn in 0..5000 {
        stream.write_all(ask.as_bytes()).unwrap();
        let mut length = 0;
        loop {
            let mut line = String::new();
            assert!(answers.read_line(&mut line).unwrap() > 0, "turn {turn}");
            if let Some(given) = line.to_lowercase().strip_prefix("content-length: ") {
                length = given.trim().parse().unwrap();
            }
            if line == "\r\n" {
                break;
            }
        }
        answers.read_exact(&mut vec![0; length]).unwrap();
    }
    running.signal("-TERM");
    assert_eq!(running.ends_with(), Some(0));
    assert!(!place.server_file().exists());
    // What was written before the pipe was full are whole lines.
    let mut log = Vec::new();
    unread.read_to_end(&mut log).unwrap();
    let log = text(&log);
    assert!(log.len() > 10_000, "{}", log.len());
    let said = log.lines().map(|line| {
        let (time, said) = line.split_once(' ').expect(line);
        assert!(time.parse::<Timestamp>().is_ok(), "{line}");
        said
    });
    // None is left out as long as there is room, and there is for far more than these.
    let left_out = "lines left out here, because nobody took them in time: ";
    let said = said.take_while(|said| !said.starts_with(left_out));
    let (calls, others): (Vec<_>, Vec<_>) = said.partition(|said| {
        let took = said.strip_prefix("nobody fetch file 401 ");
        let took = took.and_then(|took| took.strip_suffix(" ms"));
        took.is_some_and(|took| took.parse::<u32>().is_ok())
    });
    assert!(calls.len() >= 100, "{} calls", calls.len());
    // The first backup is made meanwhile. On a slow computer it may be done before the
    // first call, on a fast one after hundreds of them.
    let starts = format!(
        "Nonlinear {} is listening on 127.0.0.1:{port}",
        env!("CARGO_PKG_VERSION")
    );
    for other in others {
        assert!([&*starts, "backup made"].contains(&other), "{other}");
    }
}

#[test]
fn quiet_minutes_decide_how_long_a_claim_lasts() {
    let place = Place::new();
    let _server = place.start_with(|command| {
        command.env("NONLINEAR_QUIET_MINUTES", "7");
    });
    let crew = json!({ "add_crew": { "name": "agent-a", "family": "one" } });
    assert!(place.owner(&crew).status.success());
    let keys: Value =
        serde_json::from_slice(&fs::read(place.data.join("keys.json")).unwrap()).unwrap();
    let there: Value = serde_json::from_slice(&fs::read(place.server_file()).unwrap()).unwrap();
    let body = json!({
        "request_id": uuid::Uuid::new_v4(),
        "place": { "program": "test", "folder": place.data },
        "op": { "sign_on": { "hooked": true } },
    })
    .to_string();
    let port = there["port"].as_u64().unwrap();
    let mut stream = TcpStream::connect(format!("127.0.0.1:{port}")).unwrap();
    write!(
        stream,
        "POST /v1/call HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\
         Authorization: Bearer {}\r\nContent-Length: {}\r\n\r\n{body}",
        keys["AGENT-A"].as_str().unwrap(),
        body.len()
    )
    .unwrap();
    let mut answer = String::new();
    stream.read_to_string(&mut answer).unwrap();
    assert!(answer.starts_with("HTTP/1.1 200"), "{answer}");
    let database = place.data.join("nonlinear.db");
    let database = Connection::open_with_flags(database, OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
    let lasts: i64 = database
        .query_row("SELECT expires_at - last_heard FROM sessions", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(lasts, 7 * 60_000);
}

#[test]
fn the_owner_can_ask_from_the_command_line() {
    let place = Place::new();
    let not_running = place.owner(&json!("back_up_now"));
    assert_eq!(not_running.status.code(), Some(1));
    assert!(text(&not_running.stderr).contains("isn't running"));

    let _server = place.start();
    let team = json!({ "add_team": { "prefix": "TST", "name": "Test" } });
    let added = place.owner(&team);
    assert!(added.status.success(), "{}", text(&added.stderr));
    assert_eq!(told(&added), json!({ "ok": 1, "notice": null }));
    let twice = place.owner(&team);
    assert_eq!(twice.status.code(), Some(1));
    let refused: Value = serde_json::from_slice(&twice.stdout).unwrap();
    assert!(
        refused["message"]
            .as_str()
            .unwrap()
            .contains("already used")
    );

    // The terminal shows the escape, but whoever reads the JSON gets the exact name.
    let kind = "a\u{200b}b\u{1}\u{fe0f} 1\u{fe0f}\u{20e3}";
    let bad = place.owner(&json!({"add_status": {"team": "TST", "name": "new", "kind": kind}}));
    let reply: Value = serde_json::from_slice(&bad.stdout).unwrap();
    assert!(reply["message"].as_str().unwrap().contains(kind));
    assert!(text(&bad.stdout).contains(r"a\u200bb\u0001\ufe0f"));
    assert!(text(&bad.stdout).contains("1\u{fe0f}\u{20e3}"));

    // It sends the owner's calls and nothing else.
    for call in [
        json!("whoami"),
        json!({ "claim": { "id": "TST-1" } }),
        json!({}),
    ] {
        let ended = place.owner(&call);
        assert_eq!(ended.status.code(), Some(1));
        assert!(text(&ended.stderr).contains("isn't a call for the owner"));
        assert!(ended.stdout.is_empty());
    }
}

/// Something else that listens, and tells what it was sent. It answers with
/// `body`, as somebody who wants a key would.
fn stranger(port: u16, body: String) -> (u16, Receiver<String>) {
    listens(port, move |_| body.clone())
}

/// Listens, tells what it was sent, and answers that.
fn listens(port: u16, says: impl Fn(&str) -> String + Send + 'static) -> (u16, Receiver<String>) {
    let listener = TcpListener::bind(("127.0.0.1", port)).unwrap();
    let port = listener.local_addr().unwrap().port();
    let (heard, hears) = mpsc::channel();
    thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            // The head and what is sent with it can come one after the other. Whoever is hung up
            // on in between never hears the answer.
            let mut read = BufReader::new(&stream);
            let mut asked = String::new();
            let mut follows = 0;
            while !asked.ends_with("\r\n\r\n") && read.read_line(&mut asked).unwrap() > 0 {
                let line = asked.lines().last().unwrap().to_lowercase();
                if let Some(size) = line.strip_prefix("content-length: ") {
                    follows = size.parse().unwrap();
                }
            }
            read.take(follows).read_to_string(&mut asked).unwrap();
            let body = says(&asked);
            let _ = write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            if heard.send(asked).is_err() {
                break;
            }
        }
    });
    (port, hears)
}

/// What a server says about itself to anybody who asks.
fn health(port: u16, challenge: &str) -> Value {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    write!(
        stream,
        "GET /v1/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\
         Nonlinear-Challenge: {challenge}\r\n\r\n"
    )
    .unwrap();
    let mut answer = String::new();
    stream.read_to_string(&mut answer).unwrap();
    serde_json::from_str(answer.split_once("\r\n\r\n").unwrap().1).unwrap()
}

#[test]
fn the_owners_key_goes_to_nobody_else() {
    let mut asked_with = BTreeSet::new();
    for turn in ["no proof", "a made-up one", "one from before"] {
        let place = Place::new();
        let mut server = place.start();
        let key = fs::read_to_string(place.data.join("owner.key")).unwrap();
        let there = fs::read_to_string(place.server_file()).unwrap();
        let there: Value = serde_json::from_str(&there).unwrap();
        let port = u16::try_from(there["port"].as_u64().unwrap()).unwrap();
        // All that a stranger can know: it asked while the server still ran.
        let mut says = health(port, &"0a".repeat(32));
        assert_eq!(says["pid"], there["pid"]);
        match turn {
            "no proof" => drop(says.as_object_mut().unwrap().remove("proof")),
            "a made-up one" => says["proof"] = json!("0".repeat(64)),
            _ => assert!(says["proof"].is_string()),
        }
        // The server crashes, and the stranger listens where it was.
        server.signal("-KILL");
        server.ends_with();
        let (_, hears) = stranger(port, says.to_string());
        let asked = place.owner(&json!("back_up_now"));
        assert_eq!(asked.status.code(), Some(1), "{turn}");
        assert!(text(&asked.stderr).contains("isn't running"), "{turn}");
        let heard = hears.recv_timeout(LONG).unwrap();
        assert!(heard.starts_with("GET /v1/health "), "{heard}");
        assert!(!heard.contains(&key) && !heard.to_lowercase().contains("authorization"));
        assert!(!heard.contains(there["secret"].as_str().unwrap()));
        assert!(hears.try_recv().is_err(), "{turn}");
        // Never with the same challenge twice, or an answer from before would do.
        let heard = heard.to_lowercase();
        let mut lines = heard.lines();
        let challenge = lines.find_map(|line| line.strip_prefix("nonlinear-challenge: "));
        let challenge = challenge.expect("a challenge").to_owned();
        assert_eq!(challenge.len(), 64);
        assert!(asked_with.insert(challenge), "{turn}");
    }

    let place = Place::new();
    // Nor to a proxy, whatever the environment says.
    let (proxy, hears) = stranger(0, String::new());
    let _server = place.start();
    let mut command = place.command();
    for name in ["HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"] {
        command.env(name, format!("http://127.0.0.1:{proxy}"));
    }
    let team = json!({ "add_team": { "prefix": "TST", "name": "Test" } });
    let added = command.args(["owner", &team.to_string()]).output().unwrap();
    assert!(added.status.success(), "{}", text(&added.stderr));
    assert!(hears.try_recv().is_err());
}

/// Copies a folder and everything in it, as somebody does who wants to try
/// something without touching the real one.
fn copy(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let there = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy(&entry.path(), &there);
        } else {
            fs::copy(entry.path(), there).unwrap();
        }
    }
}

#[test]
fn a_call_for_a_copied_folder_never_reaches_the_original() {
    let original = Place::new();
    let server = original.start();
    let add = |prefix: &str| json!({ "add_team": { "prefix": prefix, "name": prefix } });
    assert!(original.owner(&add("TST")).status.success());
    // Until then a folder is there that gets another name.
    server.wait_for(" backup made");
    let copied = Place::new();
    copy(&original.data, &copied.data);
    let refused = || {
        let asked = copied.owner(&add("CPY"));
        assert_eq!(asked.status.code(), Some(1), "{}", text(&asked.stdout));
        let said = text(&asked.stderr);
        assert!(said.contains("isn't running on this data folder"), "{said}");
    };
    refused();
    // A copy without the file that carries the lock says nothing about itself.
    let lock = copied.data.join("nonlinear.lock");
    fs::rename(&lock, copied.data.join("elsewhere")).unwrap();
    refused();

    // The original never heard of it, and with a server of its own the copy
    // takes the same call.
    let added = original.owner(&add("CPY"));
    assert_eq!(told(&added), json!({ "ok": 2, "notice": null }));
    let _own = copied.start();
    let added = copied.owner(&add("CPY"));
    assert_eq!(told(&added), json!({ "ok": 2, "notice": null }));
}

/// The same with hard links: the files have a second name and are no copies, the
/// one that carries the lock included.
fn copy_with_hard_links(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let there = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_with_hard_links(&entry.path(), &there);
        } else {
            fs::hard_link(entry.path(), there).unwrap();
        }
    }
}

/// Such a copy can't be told from the original by the lock, so the call would
/// change that one.
#[test]
fn a_call_for_a_copy_made_with_hard_links_goes_nowhere() {
    let add = |prefix: &str| json!({ "add_team": { "prefix": prefix, "name": prefix } });
    let original = Place::new();
    let mut server = original.start();
    assert!(original.owner(&add("TST")).status.success());
    // Until then a folder is there that gets another name.
    server.wait_for(" backup made");
    let copied = Place::new();
    copy_with_hard_links(&original.data, &copied.data);
    let history = || -> i64 {
        let database = original.data.join("nonlinear.db");
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY;
        let database = Connection::open_with_flags(database, flags).unwrap();
        let sql = "SELECT count(*) FROM events";
        database.query_row(sql, [], |row| row.get(0)).unwrap()
    };
    let refused = |place: &Place| {
        let asked = place.owner(&add("CPY"));
        assert_eq!(asked.status.code(), Some(1), "{}", text(&asked.stdout));
        let said = text(&asked.stderr);
        assert!(said.contains("shared by multiple folders"), "{said}");
        assert!(
            said.contains("Copy the folder again without hard links"),
            "{said}"
        );
        assert_eq!(said.lines().count(), 1, "{said}");
    };
    let before = history();
    refused(&copied);
    // From here it could be the copy that is meant just as well.
    refused(&original);
    assert_eq!(history(), before);

    // Not even something that passes for the server gets to hear of it.
    let there = fs::read_to_string(original.server_file()).unwrap();
    let there: ServerFile = serde_json::from_str(&there).unwrap();
    server.signal("-KILL");
    server.ends_with();
    let (port, folder) = (there.port, there.folder);
    let answer = json!({"ok": "a\u{200b}b", "more": {"size": 1.5}});
    let body = answer.to_string();
    let (_, hears) = listens(port, move |asked| {
        if asked.starts_with("POST ") {
            return body.clone();
        }
        let asked = asked.to_lowercase();
        let mut lines = asked.lines();
        let challenge = lines.find_map(|line| line.strip_prefix("nonlinear-challenge: "));
        let proof = challenge.and_then(|challenge| there.proof(challenge));
        json!({ "name": "nonlinear", "version": "", "pid": there.pid, "proof": proof }).to_string()
    });
    refused(&copied);
    refused(&original);
    assert!(hears.try_recv().is_err(), "it was asked something");
    // It would have got the key if there were no such copy.
    drop(copied);
    assert_eq!(FolderId::of(&original.data).unwrap(), folder);
    let asked = original.owner(&add("CPY"));
    let heard: Vec<String> = hears.try_iter().collect();
    let key = fs::read_to_string(original.data.join("owner.key")).unwrap();
    assert_eq!(heard.len(), 2, "{heard:?}");
    assert!(heard[1].contains(&key));

    // A server of another version can say more than we know. A program gets all of it.
    let printed: Value = serde_json::from_slice(&asked.stdout).unwrap();
    assert_eq!(printed, answer);
    assert!(text(&asked.stdout).contains(r"a\u200bb"));

    // And the original is as it was.
    let _server = original.start();
    let added = original.owner(&add("CPY"));
    assert_eq!(told(&added), json!({ "ok": 2, "notice": null }));
}

// ---- With a page for a browser ----

/// Starts it with its page, and gives back the lines that it prints. Its log goes into a
/// file, so that not one line of it is missed.
fn with_a_page(place: &Place, picks: &Path) -> (Running, Receiver<String>) {
    with_a_page_and(place, &[("NONLINEAR_PICKS", picks)])
}

/// The same with these in its environment.
fn with_a_page_and(place: &Place, set: &[(&str, &Path)]) -> (Running, Receiver<String>) {
    let (line, lines) = mpsc::channel();
    let log = fs::File::create(place.user.path().join("log")).unwrap();
    let mut command = place.command();
    command.arg("--window-for-tests");
    command.env("NONLINEAR_PORT", "0").envs(set.iter().copied());
    let mut running = Running {
        child: command.stdout(Stdio::piped()).stderr(log).spawn().unwrap(),
        lines: mpsc::channel().1,
    };
    let stdout = BufReader::new(running.child.stdout.take().unwrap());
    thread::spawn(move || {
        for one in stdout.lines().map_while(Result::ok) {
            if line.send(one).is_err() {
                break;
            }
        }
    });
    (running, lines)
}

/// What the Mac was asked for next, of this kind. In between it is told how many wait on the owner,
/// and that there is no second folder for backups yet.
fn asked(printed: &Receiver<String>, kind: &str) -> Value {
    loop {
        let one: Value = serde_json::from_str(&printed.recv_timeout(LONG).unwrap()).unwrap();
        if let Some(what) = one.get(kind) {
            return what.clone();
        }
        let is_said = one.get("badge").is_some() || one.get("tell").is_some();
        assert!(is_said, "{one}");
    }
}

/// The page of a running program, and what it may do with its key.
struct Page {
    here: String,
    key: String,
    agent: ureq::Agent,
}

impl Page {
    fn at(printed: &Receiver<String>) -> Page {
        let address = printed.recv_timeout(LONG).unwrap();
        let (here, key) = address.split_once("#key=").unwrap();
        assert_eq!(key.len(), 47, "{address}");
        Page {
            here: here.into(),
            key: key.into(),
            agent: ureq::Agent::config_builder()
                .http_status_as_error(false)
                .build()
                .into(),
        }
    }

    fn ask(&self, key: &str, op: &Value) -> (u16, Value) {
        self.repeat(key, op, uuid::Uuid::new_v4()).unwrap()
    }

    // A hard stop can cut the connection at any byte.
    fn repeat(&self, key: &str, op: &Value, id: uuid::Uuid) -> Option<(u16, Value)> {
        let call = json!({
            "request_id": id,
            "place": { "program": "window", "folder": "/" },
            "op": op,
        });
        let mut answer = self
            .agent
            .post(format!("{}v1/call", self.here))
            .header("Authorization", format!("Bearer {key}"))
            .header("Origin", self.here.trim_end_matches('/'))
            .send(call.to_string())
            .ok()?;
        let text = answer.body_mut().read_to_string().ok()?;
        let said = serde_json::from_str(&text).ok()?;
        Some((answer.status().as_u16(), said))
    }

    /// What a call that worked gives back.
    fn does(&self, op: &Value) -> Value {
        let (status, said) = self.ask(&self.key, op);
        assert_eq!(status, 200, "{said}");
        said["ok"].clone()
    }

    /// Puts a file on an issue and gives back its number.
    fn attach(&self, issue: &str, name: &str, bytes: &[u8]) -> i64 {
        let mut sent = self
            .agent
            .put(format!("{}v1/blobs", self.here))
            .header("Authorization", format!("Bearer {}", self.key))
            .send(bytes)
            .unwrap();
        let said: Value = serde_json::from_str(&sent.body_mut().read_to_string().unwrap()).unwrap();
        let file = json!({ "issue": issue, "name": name, "sha": said["ok"]["sha"] });
        self.does(&json!({ "attach": file }))["id"]
            .as_i64()
            .unwrap()
    }
}

#[test]
fn a_page_for_tests_has_its_key_where_no_server_sees_it() {
    let place = Place::new();
    let picks = place.user.path().join("picks");
    fs::create_dir(&picks).unwrap();
    let (mut server, printed) = with_a_page(&place, &picks);
    let page = Page::at(&printed);
    // The address is good as soon as it is printed: whoever comes too early waits.
    let status = page.agent.get(&page.here).call().unwrap().status();
    assert_eq!(status, if cfg!(feature = "pages") { 200 } else { 503 });
    let there = ServerFile::read(&place.data).unwrap();
    assert_eq!(page.here, format!("http://127.0.0.1:{}/", there.port));
    // The page shows by this that it isn't the one of every day.
    assert_eq!(page.does(&json!({ "window": "basics" }))["copy"], "test");
    let pick = json!({ "window": { "pick_folder": { "why": "Where to?" } } });
    assert_eq!(page.does(&pick), json!(picks));
    assert_eq!(
        asked(&printed, "pick_folder"),
        json!({ "why": "Where to?" })
    );
    assert_eq!(page.ask("nlw_wrong", &pick).0, 401);

    server.signal("-TERM");
    assert_eq!(server.ends_with(), Some(0));
    // Nowhere else is any of the key.
    let start = &page.key[..12];
    assert_eq!(printed.iter().count(), 0);
    let log = fs::read_to_string(place.user.path().join("log")).unwrap();
    assert!(log.contains(" is listening on "), "{log}");
    assert!(log.contains("window pick folder 200"), "{log}");
    assert!(!log.contains(start), "{log}");
    for file in fs::read_dir(&place.data).unwrap() {
        let path = file.unwrap().path();
        let bytes = fs::read(&path).unwrap_or_default();
        let found = bytes
            .windows(start.len())
            .any(|there| there == start.as_bytes());
        assert!(!found, "{}", path.display());
    }
    // The next one has another key.
    let (_server, printed) = with_a_page(&place, &picks);
    assert!(!printed.recv_timeout(LONG).unwrap().contains(start));
}

#[test]
fn a_hard_end_loses_nothing_that_the_owner_did_with_a_copy() {
    let place = Place::new();
    let (mut server, printed) = with_a_page(&place, place.user.path());
    let page = Page::at(&printed);
    page.does(&json!({ "owner": { "add_team": { "prefix": "TST", "name": "Test" } } }));
    let new = json!({
        "team": null, "title": "one", "description": "", "kind": null, "area": null,
        "priority": 0, "project": null, "parent": null, "labels": [], "done_means": [],
        "touches": [], "outside": false,
    });
    let issue = page.does(&json!({ "create": { "issue": new, "anyway": true } }));
    let issue = issue.as_str().unwrap();
    let shown = |name: &str, bytes: &[u8]| {
        let id = page.attach(issue, name, bytes);
        page.does(&json!({ "window": { "show_in_finder": { "id": id } } }));
        PathBuf::from(asked(&printed, "show_in_finder")["path"].as_str().unwrap())
    };
    let untouched = shown("diary.txt", b"Words of an agent.\n");
    // A real archive, unpacked where it is shown.
    let made = place.user.path().join("made");
    fs::create_dir_all(made.join("project")).unwrap();
    fs::write(made.join("project/chapter.txt"), "A first draft.\n").unwrap();
    let tar = |args: [&std::ffi::OsStr; 5]| {
        let done = Command::new("/usr/bin/tar").args(args).status();
        assert!(done.unwrap().success());
    };
    let packed = made.join("project.tar");
    tar([
        "-cf".as_ref(),
        packed.as_ref(),
        "-C".as_ref(),
        made.as_ref(),
        "project".as_ref(),
    ]);
    let archive = shown("project.tar", &fs::read(&packed).unwrap());
    let folder = archive.parent().unwrap();
    tar([
        "-xf".as_ref(),
        archive.as_ref(),
        "-C".as_ref(),
        folder.as_ref(),
        "project".as_ref(),
    ]);
    let chapter = folder.join("project/chapter.txt");
    fs::write(&chapter, "What the owner wrote all afternoon.\n").unwrap();
    // And one that is written into.
    let changed = shown("plan.txt", b"The plan of an agent.\n");
    fs::set_permissions(&changed, fs::Permissions::from_mode(0o600)).unwrap();
    fs::write(&changed, "The plan of the owner.\n").unwrap();

    server.child.kill().unwrap();
    server.child.wait().unwrap();
    assert!(untouched.exists() && archive.exists());

    let work_is_there = || {
        let words = fs::read_to_string(&chapter).unwrap();
        assert_eq!(words, "What the owner wrote all afternoon.\n");
        let words = fs::read_to_string(&changed).unwrap();
        assert_eq!(words, "The plan of the owner.\n");
        assert!(!untouched.exists() && !archive.exists());
    };
    for _ in 0..2 {
        let (mut server, printed) = with_a_page(&place, place.user.path());
        Page::at(&printed).does(&json!({ "window": "basics" }));
        let log = || fs::read_to_string(place.user.path().join("log")).unwrap();
        let said = "2 things stay in the folder \"copies\"";
        let since = Instant::now();
        while !log().contains(said) {
            assert!(since.elapsed() < LONG, "{}", log());
            thread::sleep(Duration::from_millis(5));
        }
        work_is_there();
        server.signal("-TERM");
        assert_eq!(server.ends_with(), Some(0));
        work_is_there();
        let log = log();
        assert_eq!(log.matches(said).count(), 2, "{log}");
        assert!(
            !log.contains("chapter") && !log.contains("plan.txt"),
            "{log}"
        );
    }
}

/// Whoever starts a test copy from their own shell has their own things in its environment. The
/// small programs that stand for the AI programs get none of that.
#[test]
fn a_home_folder_for_tests_is_all_that_its_programs_hear_of() {
    let place = Place::new();
    let user = place.user.path().canonicalize().unwrap();
    let (home, theirs) = (user.join("pretends"), user.join("theirs"));
    let bin = home.join(".local/bin");
    fs::create_dir_all(&bin).unwrap();
    fs::create_dir_all(&theirs).unwrap();
    let names = [
        "CLAUDE_CONFIG_DIR",
        "CODEX_HOME",
        "CLAUDE_CODE_OAUTH_TOKEN",
        "CLAUDE_CODE_OAUTH_REFRESH_TOKEN",
        "CODEX_ACCESS_TOKEN",
    ];
    for name in ["claude", "codex", "agy"] {
        let (script, heard) = (bin.join(name), user.join(format!("{name}-heard")));
        let lines = format!(
            "echo \"given:$HOME:$CLAUDE_CONFIG_DIR:$CODEX_HOME\" >> '{0}'\n\
             env | cut -d= -f1 >> '{0}'\necho 'all of it' >> '{0}'; exit 1",
            heard.display()
        );
        stand_in(&script, &lines);
    }
    let mut set = names.map(|name| (name, theirs.as_path())).to_vec();
    set.push(("NONLINEAR_PRETENDS", &home));
    let (_server, printed) = with_a_page_and(&place, &set);
    let page = Page::at(&printed);
    // On a busy Mac one question can be over before a program has said all of it.
    let since = Instant::now();
    let heard = loop {
        page.does(&json!({ "window": "accounts" }));
        let all = ["claude", "codex", "agy"].map(|name| {
            let text = fs::read_to_string(user.join(format!("{name}-heard"))).ok()?;
            text.lines().any(|line| line == "all of it").then_some(text)
        });
        if let Some(all) = all.into_iter().collect::<Option<Vec<_>>>() {
            break all;
        }
        assert!(since.elapsed() < LONG, "not every program was asked");
        thread::sleep(Duration::from_millis(100));
    };
    let given = format!("given:{}::", home.display());
    for text in heard {
        let mut said = text.lines().filter(|line| line.starts_with("given:"));
        assert!(said.all(|line| line == given), "{text}");
        for name in names {
            assert!(!text.lines().any(|line| line == name), "{name}: {text}");
        }
    }
}

#[test]
fn a_page_for_tests_needs_a_test_copy() {
    let user = TempDir::new().unwrap();
    let real = user.path().join(PathBuf::from_iter(EVERYDAY_FOLDER));
    for (home, words) in [
        (None, "NONLINEAR_HOME isn't set"),
        (Some(&real), "is the real data folder"),
    ] {
        let mut command = program(user.path());
        command.arg("--window-for-tests");
        if let Some(home) = home {
            command.env("NONLINEAR_HOME", home);
        }
        // It prints nothing, and no address above all.
        refuses(&mut command, words);
    }
    assert_eq!(fs::read_dir(user.path()).unwrap().count(), 0);
    let place = Place::new();
    refuses(
        place.command().args(["--window-for-tests", "more"]),
        "Run `nonlinear-server`",
    );
}

#[test]
fn a_hard_stop_leaves_no_program_behind_and_the_last_save_stays() {
    let place = Place::new();
    let home = place.user.path().join("pretends");
    let bin = home.join(".local/bin");
    fs::create_dir_all(&bin).unwrap();
    let script = bin.join("chat-stand-in");
    stand_in(
        &script,
        r#"
    IFS= read -r message || exit 1
    env | cut -d= -f1 > "$HOME/names"
    printf %s "$ANTHROPIC_CONFIG_DIR" > "$HOME/profiles"
    sleep 60 & child=$!
    echo "$$ $child" > "$HOME/pids"
    echo 'words one'
    echo 'words two'
    while IFS= read -r line; do :; done
    kill "$child"
    wait "$child"
    "#,
    );
    let mut given: Vec<_> = nonlinear_wire::paid()
        .chain(["FLEET_AGENT", "NONLINEAR_OTHER"])
        .map(|name| (name, Path::new("unused")))
        .collect();
    given.push(("NONLINEAR_PRETENDS", &home));
    let (mut server, printed) = with_a_page_and(&place, &given);
    let page = Page::at(&printed);
    let model = page.does(&json!({"window":{"chats":"models"}}))[0]["id"].clone();
    assert!(model.is_number(), "a stand-in for the test window");
    let chat = page.does(&json!({"window":{"chats":{"new":{"model":model}}}}));
    page.does(&json!({"window":{"chats":{"say":{"chat":chat,"words":"keep","files":[]}}}}));
    let db = Connection::open_with_flags(
        place.data.join("nonlinear.db"),
        OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .unwrap();
    let since = Instant::now();
    loop {
        let saved: i64 = db
            .query_row(
                "SELECT count(*) FROM chat_said WHERE state='coming' AND words='onetwo'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        if saved == 1 {
            break;
        }
        assert!(since.elapsed() < LONG);
        thread::sleep(Duration::from_millis(5));
    }
    drop(db);
    let names = fs::read_to_string(home.join("names")).unwrap();
    let names: Vec<_> = names
        .lines()
        .filter(|name| {
            name.starts_with("NONLINEAR_") || given.iter().any(|(removed, _)| name == removed)
        })
        .collect();
    // This one stays, but points to a folder with no saved profile that costs money.
    assert_eq!(names, ["ANTHROPIC_CONFIG_DIR"]);
    let profiles = fs::read_to_string(home.join("profiles")).unwrap();
    assert_eq!(profiles, nonlinear_wire::NO_PROFILES);
    let pids = fs::read_to_string(home.join("pids")).unwrap();
    server.child.kill().unwrap();
    server.child.wait().unwrap();
    for number in pids.split_whitespace() {
        let pid = rustix::process::Pid::from_raw(number.parse().unwrap()).unwrap();
        let since = Instant::now();
        while rustix::process::test_kill_process(pid) != Err(rustix::io::Errno::SRCH) {
            assert!(
                since.elapsed() < Duration::from_secs(5),
                "still there or the Mac won't say"
            );
            thread::sleep(Duration::from_millis(10));
        }
    }
    let (_server, printed) = with_a_page(&place, place.user.path());
    let again = Page::at(&printed);
    let open = again.does(&json!({"window":{"chats":{"open":{"chat":chat,"before":null}}}}));
    assert_eq!(open["said"][0]["words"], "keep");
    assert_eq!(open["said"][1]["words"], "onetwo");
    assert_eq!(open["said"][1]["state"], "stopped");
}

#[test]
fn a_hard_stop_never_sends_a_message_twice() {
    let place = Place::new();
    let home = place.user.path().join("pretends");
    let bin = home.join(".local/bin");
    fs::create_dir_all(&bin).unwrap();
    stand_in(
        &bin.join("chat-stand-in"),
        "while IFS= read -r line; do printf '%s\\n' \"$line\" >> \"$HOME/heard\"; echo 'words one'; echo 'words two'; echo end; done",
    );
    let set: [(&str, &Path); 1] = [("NONLINEAR_PRETENDS", &home)];
    let rounds = std::env::var("HARD_STOPS")
        .ok()
        .and_then(|n| n.parse().ok())
        .unwrap_or(3);
    for round in 0..rounds {
        let (mut server, printed) = with_a_page_and(&place, &set);
        let page = Page::at(&printed);
        let model = page.does(&json!({"window":{"chats":"models"}}))[0]["id"].clone();
        let chat = page.does(&json!({"window":{"chats":{"new":{"model":model}}}}));
        let word = format!("m{round}m");
        let say = json!({"window":{"chats":{"say":{"chat":chat,"words":word,"files":[]}}}});
        let id = uuid::Uuid::new_v4();
        thread::scope(|all| {
            all.spawn(|| page.repeat(&page.key, &say, id));
            thread::sleep(Duration::from_micros(400 * round));
            server.child.kill().unwrap();
            server.child.wait().unwrap();
        });
        let (_server, printed) = with_a_page_and(&place, &set);
        let page = Page::at(&printed);
        // See what survived the stop before replaying the call. If the first
        // server never got the message, the replay starts it in the background.
        let open = || page.does(&json!({"window":{"chats":{"open":{"chat":chat,"before":null}}}}));
        let before = open();
        let waited = before["said"][0]["state"] == "waits";
        let (_, again) = page.repeat(&page.key, &say, id).unwrap();
        assert!(again["ok"]["said"].is_number(), "{again}");
        let open = open();
        let said = open["said"].as_array().unwrap();
        assert_eq!(said.iter().filter(|one| one["words"] == word).count(), 1);
        if waited {
            assert_eq!(said[0]["state"], "waits");
            assert!(
                !fs::read_to_string(home.join("heard"))
                    .unwrap_or_default()
                    .contains(&word)
            );
            assert_eq!(
                page.does(&json!({"window":{"chats":{"go_on":{"chat":chat}}}})),
                said[0]["id"]
            );
        }
        assert_eq!(
            page.repeat(&page.key, &say, id).unwrap().1["ok"],
            again["ok"]
        );
        thread::sleep(Duration::from_millis(250));
        let heard = fs::read_to_string(home.join("heard")).unwrap_or_default();
        let count = heard.matches(&word).count();
        assert!(count <= 1, "round {round}");
        if waited || before["said"] == json!([]) {
            assert_eq!(count, 1, "round {round}");
        }
    }
}

#[test]
fn stop_all_survives_a_hard_stop_before_the_database_can_save_it() {
    let place = Place::new();
    let (mut server, printed) = with_a_page_and(&place, &[]);
    let page = Page::at(&printed);
    assert!(page.does(&json!({"window":"work_stop"}))["at"].is_null());
    let db = Connection::open(place.data.join("nonlinear.db")).unwrap();
    db.execute_batch("BEGIN IMMEDIATE").unwrap();
    let marker = place.data.join("stopped");
    let before = fs::read(&marker).unwrap();
    thread::scope(|all| {
        all.spawn(|| {
            page.repeat(
                &page.key,
                &json!({"window":{"stop_all":{"after_step":false}}}),
                uuid::Uuid::new_v4(),
            )
        });
        let start = Instant::now();
        while fs::read(&marker).unwrap() == before {
            assert!(start.elapsed() < Duration::from_secs(5));
            thread::sleep(Duration::from_millis(5));
        }
        server.child.kill().unwrap();
        server.child.wait().unwrap();
    });
    drop(db);
    let (mut server, printed) = with_a_page_and(&place, &[]);
    let page = Page::at(&printed);
    let stopped = page.does(&json!({"window":"work_stop"}));
    assert!(
        stopped["at"].is_number() && stopped["event"].is_number(),
        "{stopped}"
    );
    // The other disagreement: the file changed, but a resume never committed.
    server.child.kill().unwrap();
    server.child.wait().unwrap();
    fs::write(&marker, before).unwrap();
    let (_server, printed) = with_a_page_and(&place, &[]);
    let page = Page::at(&printed);
    assert_eq!(page.does(&json!({"window":"work_stop"})), stopped);
    assert_ne!(fs::read(&marker).unwrap(), nonlinear_wire::WORK_ALLOWED);
}
