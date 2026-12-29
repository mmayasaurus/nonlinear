//! The real program on a data folder of its own, stopped hard when a test lets go of it.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, BufRead, BufReader, ErrorKind, Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::testing::built;

use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

/// The program. The tests in `crates/proof` have it under a name of their own.
const PROGRAM: &str = match (
    option_env!("CARGO_BIN_EXE_nonlinear-server"),
    option_env!("CARGO_BIN_EXE_proof-server"),
) {
    (Some(program), _) | (None, Some(program)) => program,
    (None, None) => panic!("Cargo names one of the two to every test that needs it"),
};

pub const LONG: Duration = Duration::from_secs(60);
pub const DATABASE: &str = "nonlinear.db";
pub const LOG: &str = "nonlinear.db-wal";
/// What SQLite keeps beside the database for everybody who has it open.
pub const INDEX: &str = "nonlinear.db-shm";

/// The program on a data folder in `top`, with nothing in its environment that
/// could lead it to anybody's real data.
pub struct Running {
    pub child: Child,
    pub said: BufReader<std::process::ChildStderr>,
    /// What it said until it took calls.
    pub heard: String,
    pub port: u16,
    pub key: String,
}

impl Running {
    /// Only just begun, so it may still be refused.
    pub fn begin(top: &Path) -> Running {
        Running::begin_on(top, 0)
    }

    pub fn begin_on(top: &Path, port: u16) -> Running {
        let mut child = Command::new(built(PROGRAM))
            .env_clear()
            .env("HOME", top)
            .env("NONLINEAR_HOME", top.join("data"))
            .env("NONLINEAR_PORT", port.to_string())
            // Or it would write its times in another time zone than whoever has set one here.
            .envs(std::env::var_os("TZ").map(|zone| ("TZ", zone)))
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        Running {
            said: BufReader::new(child.stderr.take().unwrap()),
            heard: String::new(),
            child,
            port: 0,
            key: String::new(),
        }
    }

    pub fn start(top: &Path) -> Running {
        Running::begin(top).comes_up(top)
    }

    /// Waits until it takes calls.
    pub fn comes_up(self, top: &Path) -> Running {
        self.comes_up_or_ends(top).expect("a start that goes on")
    }

    /// The same, or nothing if it is refused.
    pub fn comes_up_or_ends(self, top: &Path) -> Option<Running> {
        let running = self.listens(top)?;
        // The first backup reads the database too, and takes long on a busy disk. As
        // long as it does, not all of the log may get into the database.
        let since = Instant::now();
        while !has_a_backup(&top.join("data/backups")) {
            assert!(since.elapsed() < LONG, "it makes no backup");
            thread::sleep(Duration::from_millis(5));
        }
        Some(running)
    }

    /// Only until it takes calls, while its first backup may still be on its way.
    pub fn listens(mut self, top: &Path) -> Option<Running> {
        let mut line = String::new();
        while !line.contains("is listening on 127.0.0.1:") {
            line.clear();
            if self.said.read_line(&mut line).unwrap() == 0 {
                return None;
            }
            self.heard.push_str(&line);
        }
        self.port = line.trim().rsplit(':').next().unwrap().parse().unwrap();
        self.key = fs::read_to_string(top.join("data/owner.key")).unwrap();
        Some(self)
    }

    /// Waits until a first start has nothing more to save by itself. Its first backup
    /// saves something once it is in its place, and is written down after that.
    pub fn is_quiet(&mut self) {
        let mut line = String::new();
        while !line.contains("backup made") {
            line.clear();
            assert!(self.said.read_line(&mut line).unwrap() > 0, "it ended");
        }
    }

    /// Adds a team as the owner, and gives back the status and the answer.
    pub fn add_team(&self, prefix: &str) -> (u16, Value) {
        self.ask(json!({ "owner": { "add_team": { "prefix": prefix, "name": prefix } } }))
    }

    /// Adds a team with one issue, and gives back its ID.
    pub fn add_issue(&self) -> String {
        assert_eq!(self.add_team("TST").0, 200);
        let (status, made) = self.ask(json!({ "create": { "issue": { "title": "one" } } }));
        assert_eq!(status, 200, "{made}");
        made["ok"].as_str().unwrap().into()
    }

    /// Says something on an issue that is as long as this.
    pub fn say(&self, id: &str, what: &str, length: usize) {
        let body = format!("{what} {}", "x".repeat(length));
        let (status, answer) = self.ask(json!({ "comment": { "id": id, "body": body } }));
        assert_eq!(status, 200, "{answer}");
    }

    /// What was said on an issue.
    pub fn said_on(&self, id: &str) -> Vec<String> {
        let (status, answer) = self.ask(json!({ "comments": { "id": id } }));
        assert_eq!(status, 200, "{answer}");
        let comments = answer["ok"].as_array().unwrap().iter();
        comments
            .map(|one| in_short(one["body"].as_str().unwrap()))
            .collect()
    }

    /// What the owner is told or asked at the moment.
    pub fn asks(&self) -> Vec<String> {
        let (status, answer) = self.ask(json!("ask_list"));
        assert_eq!(status, 200, "{answer}");
        let asks = answer["ok"].as_array().unwrap().iter();
        asks.map(|one| one["question"].as_str().unwrap().into())
            .collect()
    }

    /// Asks for something as the owner, and gives back the status and the answer.
    pub fn ask(&self, op: Value) -> (u16, Value) {
        self.try_to_ask(op).unwrap()
    }

    /// The same, or an error if it is stopped before all of the answer is there.
    pub fn try_to_ask(&self, op: Value) -> io::Result<(u16, Value)> {
        self.ask_with(&self.key, op)
    }

    /// The same with somebody else's key.
    pub fn ask_with(&self, key: &str, op: Value) -> io::Result<(u16, Value)> {
        let body = json!({
            "request_id": Uuid::new_v4(),
            "place": { "program": "test", "folder": "/" },
            "op": op,
        })
        .to_string();
        send(self.port, key, &body)
    }

    /// Asks it to stop, and waits until everything it saved is in the database.
    pub fn stops(self) {
        self.ask_to_stop();
        let (code, said) = self.ends();
        assert_eq!(code, Some(0), "{said}");
    }

    /// Asks it to stop, as the system does.
    pub fn ask_to_stop(&self) {
        self.signal("-TERM");
    }

    /// Stops it hard, while something else may still be waiting for it.
    pub fn stop_hard(&self) {
        self.signal("-KILL");
    }

    fn signal(&self, name: &str) {
        let pid = self.child.id().to_string();
        let mut signal = Command::new("/bin/kill");
        assert!(signal.args([name, &pid]).status().unwrap().success());
    }

    /// Waits until it has stopped. Its exit code and its last words.
    pub fn ends(mut self) -> (Option<i32>, String) {
        let since = Instant::now();
        let code = loop {
            if let Some(status) = self.child.try_wait().unwrap() {
                break status.code();
            }
            assert!(since.elapsed() < LONG, "it doesn't stop");
            thread::sleep(Duration::from_millis(5));
        };
        let mut said = String::new();
        self.said.read_to_string(&mut said).unwrap();
        (code, said)
    }
}

/// Sends a whole call to a port, and gives back the status and the answer. An error if it is
/// gone before all of that is there.
pub fn send(port: u16, key: &str, body: &str) -> io::Result<(u16, Value)> {
    let mut stream = TcpStream::connect(("127.0.0.1", port))?;
    stream.set_read_timeout(Some(LONG))?;
    write!(
        stream,
        "POST /v1/call HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\
         Authorization: Bearer {key}\r\nContent-Length: {}\r\n\r\n{body}",
        body.len()
    )?;
    let mut answer = String::new();
    stream.read_to_string(&mut answer)?;
    let cut_off = || io::Error::from(ErrorKind::UnexpectedEof);
    let (head, body) = answer.split_once("\r\n\r\n").ok_or_else(cut_off)?;
    let status = head.split(' ').nth(1).unwrap().parse().unwrap();
    Ok((status, serde_json::from_str(body)?))
}

/// A folder for a program and its data folder, which isn't there yet.
pub struct Place {
    _dir: TempDir,
    pub top: PathBuf,
    pub data: PathBuf,
}

impl Place {
    pub fn new() -> Place {
        let dir = TempDir::new().unwrap();
        // What is refused names the folder as it really is.
        let top = fs::canonicalize(dir.path()).unwrap();
        let data = top.join("data");
        Place {
            _dir: dir,
            top,
            data,
        }
    }

    /// Moves a file of the data folder out of it, under a name that nothing has yet.
    pub fn takes_away(&self, name: &str) -> PathBuf {
        let mut number = 1;
        let aside = loop {
            let aside = self.top.join(format!("{name}-{number}"));
            if !aside.exists() {
                break aside;
            }
            number += 1;
        };
        fs::rename(self.data.join(name), &aside).unwrap();
        aside
    }

    /// Puts another file in the place of one of the data folder. Gives back where that is
    /// now.
    pub fn puts_instead(&self, name: &str, other: &Path) -> PathBuf {
        let aside = self.takes_away(name);
        fs::copy(other, self.data.join(name)).unwrap();
        aside
    }
}

/// A comment without what only makes it long.
pub fn in_short(body: &str) -> String {
    body.trim_end_matches('x').trim_end().into()
}

pub fn has_a_backup(backups: &Path) -> bool {
    let all = fs::read_dir(backups).into_iter().flatten().flatten();
    // Until it is finished, its name ends with more than the time.
    all.map(|one| one.file_name())
        .any(|name| name.to_string_lossy().ends_with('Z'))
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Copies a folder with another program. If this one opened the database as a file and
/// closed it again, it would let go of the locks that its own connection has there.
pub fn copy_folder(from: &Path, to: &Path) {
    let mut copy = Command::new("/bin/cp");
    assert!(copy.arg("-R").args([from, to]).status().unwrap().success());
}

pub type Content = BTreeMap<PathBuf, Vec<u8>>;

/// Every file in a folder, however deep, and what is in it.
pub fn content(folder: &Path) -> Content {
    let place = TempDir::new().unwrap();
    let copy = place.path().join("copy");
    copy_folder(folder, &copy);
    let (mut found, mut folders) = (BTreeMap::new(), vec![copy.clone()]);
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(&folder).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                folders.push(path);
            } else {
                let name = path.strip_prefix(&copy).unwrap().to_owned();
                found.insert(name, fs::read(&path).unwrap());
            }
        }
    }
    found
}
