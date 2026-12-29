//! HTTP to an engine on this Mac, over a socket file or a port. No redirect is followed and
//! no proxy is asked: each connection goes to the one door and nowhere else.
//!
//! `hyper` comes with axum. Its page about `client::conn::http1` says that whoever drops the
//! connection ends what was asked, which is how an answer is stopped.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::time::Duration;

use axum::body::Bytes;
use axum::http::header::{ACCEPT, AUTHORIZATION, CONTENT_TYPE, HOST};
use axum::http::{HeaderValue, Method, Request, Response};
use http_body_util::{BodyExt, Full, Limited};
use hyper::body::Incoming;
use hyper::client::conn::http1::handshake;
use hyper_util::rt::TokioIo;
use serde_json::Value;
use tokio::io::{AsyncRead, AsyncWrite};
use tokio::net::{TcpStream, UnixStream};
use tokio::runtime::{Builder, Runtime};

use super::engine::{Door, Reach};

/// The most that is read of an answer that isn't a model's.
const SHORT: usize = 4 << 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NoReach {
    /// Nothing listens there.
    NotThere,
    /// It broke off before it answered.
    BrokeOff,
}

/// What one thread needs to talk with an engine. Dropping it ends every connection of it.
pub fn runtime() -> std::io::Result<Runtime> {
    Builder::new_current_thread().enable_all().build()
}

/// Asks, and gives back the answer as soon as it begins.
pub async fn send(
    reach: &Reach,
    method: Method,
    path: &str,
    body: Option<&Value>,
) -> Result<Response<Incoming>, NoReach> {
    match &reach.door {
        Door::Socket(at) => {
            let stream = UnixStream::connect(at).await;
            let stream = stream.map_err(|_| NoReach::NotThere)?;
            over(stream, "localhost".into(), reach, method, path, body).await
        }
        Door::Here { v6, port } => {
            let to = match v6 {
                true => IpAddr::from(Ipv6Addr::LOCALHOST),
                false => IpAddr::from(Ipv4Addr::LOCALHOST),
            };
            let to = std::net::SocketAddr::from((to, *port));
            let stream = TcpStream::connect(to).await;
            let stream = stream.map_err(|_| NoReach::NotThere)?;
            over(stream, to.to_string(), reach, method, path, body).await
        }
    }
}

async fn over(
    stream: impl AsyncRead + AsyncWrite + Send + Unpin + 'static,
    host: String,
    reach: &Reach,
    method: Method,
    path: &str,
    body: Option<&Value>,
) -> Result<Response<Incoming>, NoReach> {
    let broke = |_| NoReach::BrokeOff;
    let bytes = body.map(Value::to_string).unwrap_or_default();
    let mut request = Request::builder()
        .method(method)
        .uri(path)
        .header(HOST, host)
        .header(ACCEPT, "application/json, text/event-stream");
    if body.is_some() {
        request = request.header(CONTENT_TYPE, "application/json");
    }
    if let Some(key) = &reach.key {
        let bearer = [b"Bearer ", key.open()].concat();
        let mut bearer = HeaderValue::from_bytes(&bearer).map_err(|_| NoReach::BrokeOff)?;
        bearer.set_sensitive(true);
        request = request.header(AUTHORIZATION, bearer);
    }
    let request = request
        .body(Full::new(Bytes::from(bytes)))
        .map_err(|_| NoReach::BrokeOff)?;
    let (mut sender, connection) = handshake(TokioIo::new(stream)).await.map_err(broke)?;
    // It ends with the answer, or with the runtime of whoever asked.
    tokio::spawn(connection);
    sender.send_request(request).await.map_err(broke)
}

/// The whole of a short answer.
pub async fn whole(answer: Response<Incoming>) -> Vec<u8> {
    let body = Limited::new(answer.into_body(), SHORT).collect().await;
    body.map(|body| body.to_bytes().to_vec())
        .unwrap_or_default()
}

/// Asks for something short and waits for it, but not longer than this. Not from a thread that
/// already runs something asynchronous.
pub fn look(reach: &Reach, path: &str, patience: Duration) -> Option<(u16, Vec<u8>)> {
    runtime().ok()?.block_on(async {
        let asked = async {
            let answer = send(reach, Method::GET, path, None).await.ok()?;
            let status = answer.status().as_u16();
            Some((status, whole(answer).await))
        };
        tokio::time::timeout(patience, asked).await.ok().flatten()
    })
}
