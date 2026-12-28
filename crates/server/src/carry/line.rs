//! A line to the same checked address as the short calls. No redirect or proxy.
use super::{CarryError, Line};
use nonlinear_wire::carry::{
    ANSWER_MOST, AtDoor, CARRY, CARRY_HEADER, Frame, News, Say, bundle, unbundle,
};
use std::io;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};
use tungstenite::{
    Error, HandshakeError, Message, WebSocket,
    client::{IntoClientRequest, client_with_config},
    protocol::{WebSocketConfig, frame::coding::CloseCode},
};

struct Connection(WebSocket<TcpStream>);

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
    let stream = match patience {
        None => TcpStream::connect(at),
        Some(t) => TcpStream::connect_timeout(&at, t),
    }
    .map_err(gone)?;
    stream.set_write_timeout(patience).map_err(gone)?;
    stream.set_read_timeout(patience).map_err(gone)?;
    stream.set_nodelay(true).map_err(gone)?;
    let mut request = format!("ws://{host}/v1/line")
        .into_client_request()
        .map_err(gone)?;
    if let Some(origin) = origin {
        if !origin.bytes().all(|b| b.is_ascii_graphic()) {
            return Err(CarryError::NotOurs);
        }
        request
            .headers_mut()
            .insert("origin", origin.parse().map_err(|_| CarryError::NotOurs)?);
    }
    let most = Some(ANSWER_MOST as usize);
    let config = WebSocketConfig::default()
        .read_buffer_size(8192)
        .write_buffer_size(0)
        .max_message_size(most)
        .max_frame_size(most);
    let began = Instant::now();
    let (socket, reply) =
        client_with_config(request, stream, Some(config)).map_err(|e| match e {
            HandshakeError::Failure(Error::Http(_) | Error::Protocol(_)) => CarryError::NotOurs,
            _ => CarryError::NotThere,
        })?;
    let mut versions = reply.headers().get_all(CARRY_HEADER).iter();
    let speaks = versions.next().and_then(|v| v.to_str().ok());
    if versions.next().is_some()
        || !speaks.is_some_and(|v| v.split(',').any(|n| n.trim().parse() == Ok(CARRY)))
    {
        return Err(CarryError::NotOurs);
    }
    let mut conn = Connection(socket);
    let first = serde_json::to_string(doors).map_err(gone)?;
    conn.0.send(Message::text(first)).map_err(gone)?;
    match conn.hear(began, patience)? {
        Some((News::Open, v)) if v.is_empty() => Ok(Box::new(conn)),
        Some((News::Full, _)) => Err(CarryError::Full),
        _ => Err(CarryError::NotThere),
    }
}

// Neither an error from a peer nor its reason for closing may reach a log.
fn gone<T>(_: T) -> CarryError {
    CarryError::NotThere
}

impl Connection {
    fn hear(
        &mut self,
        began: Instant,
        wait: Option<Duration>,
    ) -> Result<Option<(News, Vec<Frame>)>, CarryError> {
        loop {
            let left = wait.map(|d| d.saturating_sub(began.elapsed()));
            if left == Some(Duration::ZERO) {
                return Ok(None);
            }
            self.0.get_ref().set_read_timeout(left).map_err(gone)?;
            match self.0.read() {
                Ok(Message::Binary(bytes)) => {
                    return match unbundle(&bytes) {
                        Some((News::UsedUp { until }, _)) => {
                            Err(CarryError::UsedUp { until: Some(until) })
                        }
                        Some(news) => Ok(Some(news)),
                        None => Err(CarryError::NotThere),
                    };
                }
                Ok(Message::Close(close)) => {
                    // The reply is queued by read. The other end may already be gone.
                    let _ = self.0.flush();
                    return Err(if close.is_some_and(|c| c.code == CloseCode::Policy) {
                        CarryError::NotOurs
                    } else {
                        CarryError::NotThere
                    });
                }
                Ok(Message::Ping(_) | Message::Pong(_)) => continue,
                Err(Error::Io(e))
                    if matches!(
                        e.kind(),
                        io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut
                    ) =>
                {
                    return Ok(None);
                }
                _ => return Err(CarryError::NotThere),
            }
        }
    }
}

impl Line for Connection {
    fn send(&mut self, what: &Say, frame: Option<&Frame>) -> Result<(), CarryError> {
        let bytes =
            bundle(what, frame.map(std::slice::from_ref).unwrap_or_default()).map_err(gone)?;
        self.0.send(Message::binary(bytes)).map_err(gone)
    }

    fn receive(&mut self, wait: Duration) -> Result<Option<(News, Vec<Frame>)>, CarryError> {
        self.hear(Instant::now(), Some(wait))
    }
}
