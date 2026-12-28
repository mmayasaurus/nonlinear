//! A loopback server for tests. Every POST has to pass the GraphQL parser first.

mod query;
mod sample;

pub use query::{List, Request, inspect};

use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde_json::Value;

use crate::{Key, Linear};

pub const KEY: &str = "marker-for-key";

pub struct Server {
    port: u16,
    calls: Arc<AtomicUsize>,
    handle: Option<thread::JoinHandle<()>>,
}

impl Server {
    pub fn new(mut answer: impl FnMut(&Request) -> Reply + Send + 'static) -> io::Result<Self> {
        let listener = TcpListener::bind(("127.0.0.1", 0))?;
        let port = listener.local_addr()?.port();
        let calls = Arc::new(AtomicUsize::new(0));
        let count = calls.clone();
        let handle = thread::Builder::new().spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { break };
                let Ok(request) = read(&stream) else { break };
                count.fetch_add(1, Ordering::Relaxed);
                let reply = answer(&request);
                // A test can stop while the server is still answering.
                let _ = reply.write(&mut stream);
            }
        })?;
        Ok(Self {
            port,
            calls,
            handle: Some(handle),
        })
    }

    pub fn linear(&self) -> Linear {
        let mut client = Linear::new(Key::new(KEY.into()).unwrap_or_else(|_| unreachable!()));
        client.port = Some(self.port);
        client
    }

    pub fn calls(&self) -> usize {
        self.calls.load(Ordering::Relaxed)
    }

    pub fn url(&self, path: &str) -> String {
        format!("http://127.0.0.1:{}{path}", self.port)
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        // An empty connection ends the loop.
        drop(TcpStream::connect(("127.0.0.1", self.port)));
        if let Some(handle) = self.handle.take()
            && let Err(panic) = handle.join()
            && !thread::panicking()
        {
            std::panic::resume_unwind(panic);
        }
    }
}

impl Linear {
    pub fn record_waits(&mut self, now_ms: u64, waits: Arc<Mutex<Vec<u64>>>) {
        self.clock = Some((now_ms, waits));
    }
}

fn read(stream: &TcpStream) -> io::Result<Request> {
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    let mut input = BufReader::new(stream.take(1024 * 1024));
    let mut line = String::new();
    if input.read_line(&mut line)? == 0 {
        return Err(io::ErrorKind::UnexpectedEof.into());
    }
    let mut parts = line.split_whitespace();
    let method = parts.next();
    let path = parts.next().ok_or(io::ErrorKind::InvalidData)?;
    let mut authorized = false;
    let mut length = 0;
    for header in input.by_ref().lines() {
        let header = header?;
        if header.is_empty() {
            break;
        }
        let (name, value) = header.split_once(':').ok_or(io::ErrorKind::InvalidData)?;
        match name.to_ascii_lowercase().as_str() {
            "content-length" => {
                length = value
                    .trim()
                    .parse::<usize>()
                    .map_err(|_| io::ErrorKind::InvalidData)?
            }
            "authorization" => authorized = value.trim() == KEY,
            _ => {}
        }
    }
    if !authorized || length > 1024 * 1024 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    if method == Some("GET") {
        return Ok(Request {
            path: path.into(),
            ..Request::default()
        });
    }
    if method != Some("POST") || path != "/graphql" {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut bytes = vec![0; length];
    input.read_exact(&mut bytes)?;
    let body: Value = serde_json::from_slice(&bytes).map_err(|_| io::ErrorKind::InvalidData)?;
    let query = body["query"].as_str().ok_or(io::ErrorKind::InvalidData)?;
    inspect(query, &body["variables"]).ok_or_else(|| io::ErrorKind::InvalidData.into())
}

pub enum Reply {
    Disconnect,
    Send {
        status: u16,
        headers: String,
        body: String,
    },
}

impl Reply {
    pub fn json(status: u16, body: Value) -> Self {
        Self::text(status, &body.to_string())
    }

    pub fn text(status: u16, body: &str) -> Self {
        Self::Send {
            status,
            headers: String::new(),
            body: body.into(),
        }
    }

    pub fn header(mut self, name: &str, value: &str) -> Self {
        if let Self::Send { headers, .. } = &mut self {
            headers.push_str(&format!("{name}: {value}\r\n"));
        }
        self
    }

    fn write(self, stream: &mut TcpStream) -> io::Result<()> {
        if let Self::Send {
            status,
            headers,
            body,
        } = self
        {
            write!(
                stream,
                "HTTP/1.1 {status} Answer\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )?;
        }
        Ok(())
    }
}
