//! A loopback server for tests. Every POST has to pass the GraphQL parser first.

mod fields;
pub mod memory;
mod query;
mod sample;
pub use sample::Workspace;

pub use query::{List, Request, inspect};

use std::collections::BTreeMap;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde_json::Value;

use crate::{Linear, Secret};

pub const KEY: &str = "marker-for-key";

pub struct Server {
    port: u16,
    calls: Arc<Mutex<Vec<Request>>>,
    handle: Option<thread::JoinHandle<()>>,
    closing: Arc<AtomicBool>,
}

impl Server {
    pub fn new(mut answer: impl FnMut(&Request) -> Reply + Send + 'static) -> io::Result<Self> {
        let listener = TcpListener::bind(("127.0.0.1", 0))?;
        let port = listener.local_addr()?.port();
        let calls = Arc::new(Mutex::new(Vec::new()));
        let count = calls.clone();
        let closing = Arc::new(AtomicBool::new(false));
        let finished = closing.clone();
        let handle = thread::Builder::new().spawn(move || {
            let mut points = 0usize;
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                if finished.load(Ordering::Relaxed) {
                    break;
                }
                let (request, authorized) = match read(&stream) {
                    Ok(Some(request)) => request,
                    Ok(None) => continue,
                    Err(_) => {
                        let _ = Reply::error(400, "BAD_REQUEST").write(&mut stream);
                        continue;
                    }
                };
                let number = {
                    let Ok(mut log) = count.lock() else { break };
                    log.push(request.clone());
                    log.len()
                };
                points += request.points;
                let reply = if !authorized {
                    Reply::error(401, "UNAUTHENTICATED")
                } else if request.name.is_empty() && request.path == "/graphql" {
                    Reply::error(400, "GRAPHQL_VALIDATION_FAILED")
                } else if request.points > 10000 {
                    Reply::error(400, "TOO_COMPLEX")
                } else {
                    answer(&request)
                };
                let reset = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis()
                    + 3600000;
                let reply = reply
                    .header("X-Complexity", &request.points.to_string())
                    .header("X-RateLimit-Requests-Limit", "2500")
                    .header(
                        "X-RateLimit-Requests-Remaining",
                        &2500usize.saturating_sub(number).to_string(),
                    )
                    .header("X-RateLimit-Complexity-Limit", "3000000")
                    .header(
                        "X-RateLimit-Complexity-Remaining",
                        &3000000usize.saturating_sub(points).to_string(),
                    );
                let reply = if !reply.needs_reset() {
                    reply
                } else {
                    reply
                        .header("X-RateLimit-Requests-Reset", &reset.to_string())
                        .header("X-RateLimit-Complexity-Reset", &reset.to_string())
                };
                // A test can stop while the server is still answering.
                let _ = reply.write(&mut stream);
            }
        })?;
        Ok(Self {
            port,
            calls,
            handle: Some(handle),
            closing,
        })
    }

    pub fn linear(&self) -> Linear {
        Linear::testing(
            self.port,
            Secret::new(KEY.into()).unwrap_or_else(|_| unreachable!()),
        )
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    pub fn requests(&self) -> Vec<Request> {
        self.calls.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    pub fn calls(&self) -> usize {
        self.calls.lock().unwrap_or_else(|e| e.into_inner()).len()
    }

    pub fn url(&self, path: &str) -> String {
        format!("http://127.0.0.1:{}{path}", self.port)
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        // Wake accept. A browser can also open a connection and send nothing.
        self.closing.store(true, Ordering::Relaxed);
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
    pub fn testing(port: u16, key: Secret) -> Self {
        let mut client = Self::new(key);
        client.port = Some(port);
        client
    }

    pub fn record_waits(&mut self, now_ms: u64, waits: Arc<Mutex<Vec<u64>>>) {
        self.clock = Some((now_ms, waits));
    }
}

fn read(stream: &TcpStream) -> io::Result<Option<(Request, bool)>> {
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    let mut input = BufReader::new(stream.take(1024 * 1024));
    let mut line = String::new();
    if input.read_line(&mut line)? == 0 {
        return Ok(None);
    }
    let mut parts = line.split_whitespace();
    let method = parts.next();
    let path = parts.next().ok_or(io::ErrorKind::InvalidData)?;
    let mut authorized = false;
    let mut length = 0;
    let mut headers = BTreeMap::new();
    for header in input.by_ref().lines() {
        let header = header?;
        if header.is_empty() {
            break;
        }
        let (name, value) = header.split_once(':').ok_or(io::ErrorKind::InvalidData)?;
        let name = name.to_ascii_lowercase();
        headers.insert(
            name.clone(),
            if name == "authorization" {
                "a key".into()
            } else {
                value.trim().to_owned()
            },
        );
        match name.as_str() {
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
    if length > 1024 * 1024 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    if method == Some("GET") {
        // A signed download needs no key.
        let authorized = authorized || matches!(path, "/signed?test=1" | "/signed?test=2");
        return Ok(Some((
            Request {
                headers,
                path: path.into(),
                ..Request::default()
            },
            authorized,
        )));
    }
    if method != Some("POST") || path != "/graphql" {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut bytes = vec![0; length];
    input.read_exact(&mut bytes)?;
    let body: Value = serde_json::from_slice(&bytes).map_err(|_| io::ErrorKind::InvalidData)?;
    let query = body["query"].as_str().ok_or(io::ErrorKind::InvalidData)?;
    let mut request = inspect(query, &body["variables"]).unwrap_or_else(|| Request {
        path: path.into(),
        query: query.into(),
        ..Request::default()
    });
    request.headers = headers;
    Ok(Some((request, authorized)))
}

pub enum Reply {
    Disconnect,
    Send {
        status: u16,
        headers: String,
        body: String,
        cut: Option<usize>,
        pace: Option<(usize, Duration)>,
    },
}

impl Reply {
    pub fn error(status: u16, code: &str) -> Self {
        Self::json(
            status,
            serde_json::json!({"errors":[{"extensions":{"code":code}}]}),
        )
    }
    fn needs_reset(&self) -> bool {
        matches!(self,Self::Send{status:200,headers,body,..} if !headers.to_ascii_lowercase().contains("-reset:") && !body.contains("RATELIMITED"))
    }

    pub fn json(status: u16, body: Value) -> Self {
        Self::text(status, &body.to_string())
    }

    pub fn text(status: u16, body: &str) -> Self {
        Self::Send {
            status,
            headers: String::new(),
            body: body.into(),
            cut: None,
            pace: None,
        }
    }

    pub fn header(mut self, name: &str, value: &str) -> Self {
        if let Self::Send { headers, .. } = &mut self {
            headers.push_str(&format!("{name}: {value}\r\n"));
        }
        self
    }

    pub fn cut(mut self, n: usize) -> Self {
        if let Self::Send { cut, .. } = &mut self {
            *cut = Some(n);
        }
        self
    }

    pub fn slow(mut self, n: usize, interval: Duration) -> Self {
        if let Self::Send { pace, .. } = &mut self {
            *pace = Some((n.max(1), interval));
        }
        self
    }

    fn write(self, stream: &mut TcpStream) -> io::Result<()> {
        if let Self::Send {
            status,
            headers,
            body,
            cut,
            pace,
        } = self
        {
            write!(
                stream,
                "HTTP/1.1 {status} Answer\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            )?;
            let bytes = &body.as_bytes()[..cut.unwrap_or(body.len()).min(body.len())];
            if let Some((n, pause)) = pace {
                for (i, chunk) in bytes.chunks(n).enumerate() {
                    if i > 0 {
                        thread::sleep(pause);
                    }
                    stream.write_all(chunk)?;
                }
            } else {
                stream.write_all(bytes)?;
            }
        }
        Ok(())
    }
}
