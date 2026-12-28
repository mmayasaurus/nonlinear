//! A line to the same checked address as the short calls. No redirect or proxy.
use super::{CarryError, Line};
use nonlinear_wire::carry::{AtDoor, Frame, News, Say, bundle, socket, unbundle};
use std::io::{self, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};

struct Connection {
    stream: TcpStream,
    reader: socket::Reader,
}

pub(super) fn open(
    address: &str,
    patience: Option<Duration>,
    doors: &[AtDoor],
    origin: Option<&str>,
) -> Result<Box<dyn Line>, CarryError> {
    let host = address
        .strip_prefix("http://")
        .ok_or(CarryError::NotThere)?;
    let uri = host
        .parse::<ureq::http::uri::Authority>()
        .map_err(|_| CarryError::NotThere)?;
    let at = (
        uri.host().trim_matches(['[', ']']),
        uri.port_u16().unwrap_or(80),
    )
        .to_socket_addrs()
        .map_err(gone)?
        .next()
        .ok_or(CarryError::NotThere)?;
    let mut stream = match patience {
        None => TcpStream::connect(at),
        Some(t) => TcpStream::connect_timeout(&at, t),
    }
    .map_err(gone)?;
    stream.set_write_timeout(patience).map_err(gone)?;
    stream.set_read_timeout(patience).map_err(gone)?;
    stream.set_nodelay(true).map_err(gone)?;
    let origin = match origin {
        None => String::new(),
        Some(s) if s.bytes().all(|b| b.is_ascii_graphic()) => format!("Origin: {s}\r\n"),
        _ => return Err(CarryError::NotOurs),
    };
    let key = socket::nonce().map_err(gone)?;
    write!(
        stream,
        "GET /v1/line HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\n\
         Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\n\
         Sec-WebSocket-Key: {key}\r\n{origin}\r\n"
    )
    .map_err(gone)?;
    let mut conn = Connection {
        stream,
        reader: socket::Reader::default(),
    };
    let began = Instant::now();
    loop {
        let mut headers = [httparse::EMPTY_HEADER; 64];
        let mut reply = httparse::Response::new(&mut headers);
        let bytes = &mut conn.reader.bytes;
        if let Ok(httparse::Status::Complete(end)) = reply.parse(bytes) {
            let header = |name: &str| {
                let mut found = reply
                    .headers
                    .iter()
                    .filter(|h| h.name.eq_ignore_ascii_case(name));
                let value = std::str::from_utf8(found.next()?.value).ok()?;
                found.next().is_none().then_some(value)
            };
            if reply.code != Some(101)
                || !header("upgrade").is_some_and(|s| s.eq_ignore_ascii_case("websocket"))
                || !header("connection").is_some_and(|s| {
                    s.split(',')
                        .any(|t| t.trim().eq_ignore_ascii_case("upgrade"))
                })
                || header("sec-websocket-accept") != socket::accept(&key).as_deref()
                || !header("nonlinear").is_some_and(|s| s.split(',').any(|n| n.trim() == "1"))
            {
                return Err(CarryError::NotOurs);
            }
            bytes.drain(..end);
            break;
        }
        if bytes.len() >= 65536 || !conn.read(began, patience)? {
            return Err(CarryError::NotThere);
        }
    }
    let first = serde_json::to_vec(doors).map_err(|_| CarryError::NotOurs)?;
    conn.write(1, &first)?;
    match conn.hear(began, patience)? {
        Some((News::Open, v)) if v.is_empty() => Ok(Box::new(conn)),
        Some((News::Full, _)) => Err(CarryError::Full),
        _ => Err(CarryError::NotThere),
    }
}

fn gone(_: io::Error) -> CarryError {
    CarryError::NotThere
}

impl Connection {
    fn write(&mut self, op: u8, data: &[u8]) -> Result<(), CarryError> {
        let bytes = socket::packet(op, data, true).map_err(gone)?;
        self.stream.write_all(&bytes).map_err(gone)
    }
    fn read(&mut self, began: Instant, wait: Option<Duration>) -> Result<bool, CarryError> {
        let left = wait.map(|d| d.saturating_sub(began.elapsed()));
        if left == Some(Duration::ZERO) {
            return Ok(false);
        }
        self.stream.set_read_timeout(left).map_err(gone)?;
        let mut buf = [0; 8192];
        match self.stream.read(&mut buf) {
            Ok(0) => Err(CarryError::NotThere),
            Ok(n) => {
                self.reader.bytes.extend_from_slice(&buf[..n]);
                Ok(true)
            }
            Err(e)
                if matches!(
                    e.kind(),
                    io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
                ) =>
            {
                Ok(false)
            }
            Err(_) => Err(CarryError::NotThere),
        }
    }
    fn hear(
        &mut self,
        began: Instant,
        wait: Option<Duration>,
    ) -> Result<Option<(News, Vec<Frame>)>, CarryError> {
        loop {
            match self
                .reader
                .next(false, super::over_http::ANSWER_MOST as usize)
                .map_err(gone)?
            {
                Some((2, bytes)) => {
                    return match unbundle(&bytes) {
                        Some((News::UsedUp { until }, _)) => {
                            Err(CarryError::UsedUp { until: Some(until) })
                        }
                        Some(news) => Ok(Some(news)),
                        None => Err(CarryError::NotThere),
                    };
                }
                Some((8, bytes)) if bytes.starts_with(&1008u16.to_be_bytes()) => {
                    return Err(CarryError::NotOurs);
                }
                Some((9, data)) => self.write(10, &data)?,
                Some((10, _)) => (),
                Some(_) => return Err(CarryError::NotThere),
                None => {
                    if !self.read(began, wait)? {
                        return Ok(None);
                    }
                }
            }
        }
    }
}
impl Line for Connection {
    fn send(&mut self, what: &Say, frame: Option<&Frame>) -> Result<(), CarryError> {
        let bytes = bundle(what, frame.map(std::slice::from_ref).unwrap_or_default())
            .map_err(|_| CarryError::NotThere)?;
        self.write(2, &bytes)
    }
    fn receive(&mut self, wait: Duration) -> Result<Option<(News, Vec<Frame>)>, CarryError> {
        self.hear(Instant::now(), Some(wait))
    }
}
