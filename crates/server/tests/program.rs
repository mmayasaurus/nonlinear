//! The real program: its settings, how it starts and stops, and the owner's door.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::{Duration, Instant};

use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};
use tempfile::TempDir;

const LONG: Duration = Duration::from_secs(60);

/// The program with nothing in its environment that could lead it to anybody's
/// real data.
fn program(user: &Path) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_nonlinear-server"));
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
        self.data.join("server.json")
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
    assert_eq!(said.lines().count(), 1, "{said}");
    assert_eq!(answered, "");
}

#[test]
fn it_needs_a_folder_and_never_takes_the_real_one() {
    let user = TempDir::new().unwrap();
    refuses(&mut program(user.path()), "NONLINEAR_HOME isn't set");
    let mut empty = program(user.path());
    refuses(empty.env("NONLINEAR_HOME", ""), "NONLINEAR_HOME isn't set");
    let real = user.path().join("Library/Application Support/Nonlinear");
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
    assert_eq!(text(&added.stdout), "{\"ok\":1,\"notice\":null}\n");
    let twice = place.owner(&team);
    assert_eq!(twice.status.code(), Some(1));
    let refused: Value = serde_json::from_slice(&twice.stdout).unwrap();
    assert!(
        refused["message"]
            .as_str()
            .unwrap()
            .contains("already used")
    );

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
fn stranger(body: String) -> (u16, Receiver<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let (heard, hears) = mpsc::channel();
    thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            let mut piece = [0; 4096];
            let read = stream.read(&mut piece).unwrap();
            let _ = write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            if heard.send(text(&piece[..read])).is_err() {
                break;
            }
        }
    });
    (port, hears)
}

#[test]
fn the_owners_key_goes_to_nobody_else() {
    let place = Place::new();
    drop(place.start());
    let key = fs::read_to_string(place.data.join("owner.key")).unwrap();
    // The server crashed, and something else listens where it was.
    let health = json!({ "name": "nonlinear", "version": "0.1.0", "pid": 1 });
    let (port, hears) = stranger(health.to_string());
    fs::write(
        place.server_file(),
        json!({ "port": port, "pid": 2 }).to_string(),
    )
    .unwrap();
    let asked = place.owner(&json!("back_up_now"));
    assert!(text(&asked.stderr).contains("isn't running"));
    let heard = hears.recv_timeout(LONG).unwrap();
    assert!(heard.starts_with("GET /v1/health "), "{heard}");
    assert!(!heard.contains(&key) && !heard.to_lowercase().contains("authorization"));
    assert!(hears.try_recv().is_err());

    // Nor to a proxy, whatever the environment says.
    let (proxy, hears) = stranger(String::new());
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
