//! Something that listens in a server's place and does what a test says. It
//! understands only as much HTTP as `non` speaks.

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use nonlinear_wire::{CHALLENGE_HEADER, FolderId, Health, SERVER_FILE, ServerFile, hex};
use serde_json::{Value, json};

/// A request as it arrived.
#[derive(Debug, Clone)]
pub struct Seen {
    /// Such as `POST /v1/call`.
    pub line: String,
    /// By their names in small letters.
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Seen {
    pub fn header(&self, name: &str) -> Option<&str> {
        let found = self.headers.iter().find(|(there, _)| there == name);
        found.map(|(_, value)| value.as_str())
    }

    pub fn json(&self) -> Value {
        serde_json::from_slice(&self.body).unwrap_or(Value::Null)
    }

    pub fn is_health(&self) -> bool {
        self.line == "GET /v1/health"
    }
}

/// What is done about a request.
pub enum Answer {
    Json(u16, Value),
    /// A status with a header of its own and a body.
    With(u16, String, Vec<u8>),
    /// Exactly these bytes, and then the connection ends.
    Bytes(Vec<u8>),
    /// The connection ends without a word.
    HangUp,
    /// It stays open, and nothing comes.
    Silence,
}

impl Answer {
    pub fn ok(value: Value) -> Answer {
        Answer::Json(200, json!({ "ok": value, "notice": null }))
    }
}

pub struct Fake {
    pub port: u16,
    pub file: ServerFile,
    seen: Arc<Mutex<Vec<Seen>>>,
}

impl Fake {
    /// Listens for a data folder and says so in it, as a server does. It proves who
    /// it is, and gives every other request to `answer`.
    pub fn on(home: &Path, answer: impl FnMut(&Seen) -> Answer + Send + 'static) -> Fake {
        Fake::start(home, true, answer)
    }

    /// The same, but the health checks are for `answer` too.
    pub fn without_proof(
        home: &Path,
        answer: impl FnMut(&Seen) -> Answer + Send + 'static,
    ) -> Fake {
        Fake::start(home, false, answer)
    }

    fn start(
        home: &Path,
        proves: bool,
        mut answer: impl FnMut(&Seen) -> Answer + Send + 'static,
    ) -> Fake {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let lock = home.join("nonlinear.lock");
        if !lock.exists() {
            fs::write(&lock, "").unwrap();
        }
        let file = ServerFile {
            port,
            pid: 1,
            folder: FolderId::of(home).unwrap(),
            secret: hex(&[7; 32]),
        };
        write_server_file(home, &file);
        let mine = file.clone();
        let answer = move |seen: &Seen| {
            if proves && seen.is_health() {
                health(&mine, seen)
            } else {
                answer(seen)
            }
        };
        let seen = Arc::default();
        listen(listener, Arc::clone(&seen), answer);
        Fake { port, file, seen }
    }

    pub fn seen(&self) -> Vec<Seen> {
        self.seen.lock().unwrap().clone()
    }

    /// What it was asked besides how it is.
    pub fn asked(&self) -> Vec<Seen> {
        let mut seen = self.seen();
        seen.retain(|seen| !seen.is_health());
        seen
    }
}

/// As when the app starts on a backup, the port stays and the folder and keys change.
pub fn go_back(home: &Path) {
    let mut file = ServerFile::read(home).unwrap();
    fs::rename(home, home.with_extension(file.folder.inode.to_string())).unwrap();
    fs::create_dir(home).unwrap();
    fs::write(home.join("nonlinear.lock"), "").unwrap();
    file.folder = FolderId::of(home).unwrap();
    let keys = json!({"crew:2":"AGENT-A", "AGENT-A":format!("key-{}",file.folder.inode)});
    fs::write(home.join("keys.json"), keys.to_string()).unwrap();
    fs::write(home.join("read.key"), format!("read-{}", file.folder.inode)).unwrap();
    write_server_file(home, &file);
}

pub fn write_server_file(home: &Path, file: &ServerFile) {
    fs::write(home.join(SERVER_FILE), serde_json::to_vec(file).unwrap()).unwrap();
}

/// What the server that wrote this file says to a health check.
pub fn health(file: &ServerFile, seen: &Seen) -> Answer {
    let challenge = seen.header(CHALLENGE_HEADER).unwrap_or_default();
    let proof = file.proof(challenge);
    let health = Health {
        name: "nonlinear".into(),
        version: "0.1.0".into(),
        // Only whoever can check the proof is told.
        pid: proof.is_some().then_some(file.pid),
        proof,
    };
    Answer::Json(200, serde_json::to_value(health).unwrap())
}

/// Answers what comes in, one connection beside the other, for as long as the test
/// program runs.
pub fn listen(
    listener: TcpListener,
    seen: Arc<Mutex<Vec<Seen>>>,
    answer: impl FnMut(&Seen) -> Answer + Send + 'static,
) {
    let answer = Arc::new(Mutex::new(answer));
    thread::spawn(move || {
        for stream in listener.incoming().map_while(Result::ok) {
            let (seen, answer) = (Arc::clone(&seen), Arc::clone(&answer));
            thread::spawn(move || {
                let mut reader = BufReader::new(stream);
                while let Some(request) = read_request(&mut reader) {
                    seen.lock().unwrap().push(request.clone());
                    let answer = (answer.lock().unwrap())(&request);
                    if !give(reader.get_mut(), answer) {
                        return;
                    }
                }
            });
        }
    });
}

fn read_request(from: &mut BufReader<TcpStream>) -> Option<Seen> {
    let mut line = || {
        let mut line = String::new();
        let read = from.read_line(&mut line).ok()?;
        (read > 0).then(|| line.trim_end().to_owned())
    };
    let first = line()?;
    let mut headers = Vec::new();
    loop {
        let header = line()?;
        let Some((name, value)) = header.split_once(':') else {
            break;
        };
        headers.push((name.to_ascii_lowercase(), value.trim().to_owned()));
    }
    let mut seen = Seen {
        line: first.trim_end_matches(" HTTP/1.1").into(),
        headers,
        body: Vec::new(),
    };
    if seen.header("expect").is_some() {
        let go_on = b"HTTP/1.1 100 Continue\r\n\r\n";
        from.get_mut().write_all(go_on).ok()?;
    }
    let length = seen.header("content-length").unwrap_or("0");
    let mut body = vec![0; length.parse().ok()?];
    from.read_exact(&mut body).ok()?;
    seen.body = body;
    Some(seen)
}

/// Says whether the connection goes on.
fn give(to: &mut TcpStream, answer: Answer) -> bool {
    let (status, header, body) = match answer {
        Answer::Json(status, value) => (status, String::new(), serde_json::to_vec(&value).unwrap()),
        Answer::With(status, header, body) => (status, format!("{header}\r\n"), body),
        Answer::Bytes(bytes) => {
            let _ = to.write_all(&bytes);
            return false;
        }
        Answer::HangUp => return false,
        Answer::Silence => {
            thread::sleep(Duration::from_secs(20));
            return false;
        }
    };
    let head = format!(
        "HTTP/1.1 {status} Some words\r\nContent-Length: {}\r\n{header}\r\n",
        body.len()
    );
    to.write_all(head.as_bytes()).is_ok() && to.write_all(&body).is_ok()
}

/// Asks the server at a port the same, and gives back what it says.
#[allow(dead_code)] // Also compiled by client tests that have no real server.
pub fn handed_on(port: u16, seen: &Seen) -> Answer {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .proxy(None)
        .http_status_as_error(false)
        .build()
        .into();
    let (method, path) = seen.line.split_once(' ').unwrap();
    let at = format!("http://127.0.0.1:{port}{path}");
    let headers = seen.headers.iter();
    let headers = headers.filter(|(name, _)| !matches!(name.as_str(), "host" | "content-length"));
    let answer = if method == "GET" {
        let request = agent.get(at);
        headers
            .fold(request, |r, (name, value)| r.header(name, value))
            .call()
    } else {
        let request = agent.post(at);
        headers
            .fold(request, |r, (name, value)| r.header(name, value))
            .send(&seen.body)
    };
    let mut answer = answer.unwrap();
    let body = answer.body_mut().read_to_vec().unwrap();
    Answer::Json(
        answer.status().as_u16(),
        serde_json::from_slice(&body).unwrap(),
    )
}
