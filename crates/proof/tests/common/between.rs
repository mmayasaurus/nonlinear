//! Somebody between `non` and the server, who hands on what each says to the other. Only from
//! there can be seen which request was sent twice, and only there can an answer get lost for
//! certain, or 200 requests wait for each other.
//!
//! It puts its own port into `server.json`, and the server's into the line `Host` of each
//! request. Everything else goes through as it is. So `non` still makes sure that it is the right
//! server, and the server that it is somebody of the crew.

use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;

use nonlinear_wire::{SERVER_FILE, ServerFile};
use serde_json::Value;

use super::running::Place;

/// A request, as it went by.
pub struct Asked {
    /// A call, or nothing for a file or a question how the server is.
    pub call: Value,
}

impl Asked {
    /// The name that the request keeps however often it is sent.
    pub fn id(&self) -> Option<&str> {
        self.call["request_id"].as_str()
    }

    /// What it asks for, such as `claim`.
    pub fn op(&self) -> Option<&str> {
        match &self.call["op"] {
            Value::String(op) => Some(op),
            Value::Object(op) => op.keys().next().map(String::as_str),
            _ => None,
        }
    }
}

/// An answer, as it came from the server.
pub struct Answer {
    pub status: u16,
    pub body: Value,
}

/// What a test does with what goes by.
pub trait Watch: Send + Sync + 'static {
    /// All of a request is here. It goes on once this returns.
    fn asked(&self, _: &Asked) {}

    /// All of its answer is here. If this says no, nobody ever gets it.
    fn answered(&self, _: &Asked, _: &Answer) -> bool {
        true
    }

    /// The server was gone before all of its answer came.
    fn cut_off(&self, _: &Asked) {}
}

pub struct Between {
    port: u16,
    /// Where the server is, while there is one.
    server: Arc<Mutex<Option<u16>>>,
}

impl Between {
    pub fn new(watch: Arc<impl Watch>) -> Between {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = Arc::new(Mutex::new(None));
        let there = Arc::clone(&server);
        thread::spawn(move || {
            for client in listener.incoming().map_while(Result::ok) {
                let (there, watch) = (Arc::clone(&there), Arc::clone(&watch));
                // However it ends, both sides only see that the connection is gone.
                thread::spawn(move || hands_on(client, &there, &*watch));
            }
        });
        Between { port, server }
    }

    /// From now on it stands before this server, and `server.json` sends everybody here.
    pub fn stands_before(&self, place: &Place, port: u16) {
        *self.server.lock().unwrap() = Some(port);
        sends_everybody_to(place, self.port);
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    /// The server is gone.
    pub fn stands_alone(&self) {
        *self.server.lock().unwrap() = None;
    }
}

/// Changes the port in `server.json`, and nothing else.
pub fn sends_everybody_to(place: &Place, port: u16) {
    let mut file = ServerFile::read(&place.data).unwrap();
    file.port = port;
    // Whole at once, because `non` may be reading it.
    let new = place.top.join(SERVER_FILE);
    fs::write(&new, serde_json::to_vec(&file).unwrap()).unwrap();
    fs::rename(&new, place.data.join(SERVER_FILE)).unwrap();
}

/// Everything that comes over one connection, one request after the other.
fn hands_on(client: TcpStream, server: &Mutex<Option<u16>>, watch: &dyn Watch) -> io::Result<()> {
    client.set_nodelay(true)?;
    let mut client = BufReader::new(client);
    loop {
        let head = head(&mut client)?;
        let length = length(&head)?;
        // Whoever sends a file asks first whether to.
        let asks_first = field(&head, "expect").is_some();
        let is_the_last = field(&head, "connection").as_deref() == Some("close");
        let body = match asks_first {
            true => Vec::new(),
            false => exactly(&mut client, length)?,
        };
        let asked = Asked {
            call: serde_json::from_slice(&body).unwrap_or_default(),
        };
        watch.asked(&asked);
        let port = server.lock().unwrap().ok_or(io::ErrorKind::NotConnected)?;
        let request = [for_port(&head, port), body].concat();
        let server = TcpStream::connect(("127.0.0.1", port))?;
        server.set_nodelay(true)?;
        let mut server = BufReader::new(server);
        let mut answer = || {
            server.get_mut().write_all(&request)?;
            let mut first = self::head(&mut server)?;
            if asks_first && first.starts_with(b"HTTP/1.1 100 ") {
                client.get_mut().write_all(&first)?;
                io::copy(&mut client.by_ref().take(length), server.get_mut())?;
                first = self::head(&mut server)?;
            }
            let body = exactly(&mut server, self::length(&first)?)?;
            io::Result::Ok((first, body))
        };
        let (head, body) = answer().inspect_err(|_| watch.cut_off(&asked))?;
        let answer = Answer {
            status: status(&head)?,
            body: serde_json::from_slice(&body).unwrap_or_default(),
        };
        if !watch.answered(&asked, &answer) {
            return Ok(());
        }
        client.get_mut().write_all(&[head, body].concat())?;
        if is_the_last {
            return Ok(());
        }
    }
}

/// Everything up to the empty line, with it.
fn head(from: &mut impl BufRead) -> io::Result<Vec<u8>> {
    let mut head = Vec::new();
    while !head.ends_with(b"\r\n\r\n") {
        if from.read_until(b'\n', &mut head)? == 0 {
            return Err(io::ErrorKind::UnexpectedEof.into());
        }
    }
    Ok(head)
}

fn exactly(from: &mut impl Read, length: u64) -> io::Result<Vec<u8>> {
    let mut all = Vec::new();
    from.take(length).read_to_end(&mut all)?;
    match all.len() as u64 == length {
        true => Ok(all),
        false => Err(io::ErrorKind::UnexpectedEof.into()),
    }
}

/// The same with the server's own address, which it makes sure of.
fn for_port(head: &[u8], port: u16) -> Vec<u8> {
    let mut new = Vec::new();
    for line in head.split_inclusive(|byte| *byte == b'\n') {
        match line.to_ascii_lowercase().starts_with(b"host:") {
            true => new.extend(format!("Host: 127.0.0.1:{port}\r\n").bytes()),
            false => new.extend(line),
        }
    }
    new
}

/// What a header says.
fn field(head: &[u8], name: &str) -> Option<String> {
    let head = String::from_utf8_lossy(head);
    let mut lines = head.lines().filter_map(|line| line.split_once(':'));
    let found = lines.find(|(there, _)| there.eq_ignore_ascii_case(name));
    found.map(|(_, value)| value.trim().to_owned())
}

fn length(head: &[u8]) -> io::Result<u64> {
    let length = field(head, "content-length").map_or(Ok(0), |length| length.parse());
    length.map_err(io::Error::other)
}

fn status(head: &[u8]) -> io::Result<u16> {
    let head = String::from_utf8_lossy(head);
    let status = head.split(' ').nth(1).unwrap_or_default().parse();
    status.map_err(io::Error::other)
}
