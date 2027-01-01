//! HTTP to an engine on this Mac, over a socket file or a port. No redirect is followed and
//! no proxy is asked: each connection goes to the one door and nowhere else.
//!
//! `hyper` comes with axum. Its page about `client::conn::http1` says that whoever drops the
//! connection ends what was asked, which is how an answer is stopped.

use std::net::SocketAddr;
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
use tokio::task::spawn_blocking;
use tokio::time::sleep;

use super::engine::{Begun, Door, Reach};
use super::who;

/// The most that is read of an answer that isn't a model's.
const SHORT: usize = 4 << 20;
const AGAIN: Duration = Duration::from_millis(50);
/// How long it may take until it is known who answers at a port.
pub const SAYS_WHO: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NoReach {
    /// Nothing listens there.
    NotThere,
    /// It broke off before it answered.
    BrokeOff,
    /// Another program has taken the place of the right one. It got nothing.
    SomebodyElse,
    /// It couldn't be found out who answers there. Nothing was sent.
    NotSaid,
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
        Door::Here(to) => {
            let stream = at_port(reach, to, SAYS_WHO).await?;
            over(stream, to.to_string(), reach, method, path, body).await
        }
    }
}

async fn at_port(reach: &Reach, to: &SocketAddr, patience: Duration) -> Result<TcpStream, NoReach> {
    let program = reach.only.as_ref().ok_or(NoReach::NotSaid)?;
    if let Some(pin) = &program.1 {
        let (at, pin) = (*to, pin.clone());
        let same =
            spawn_blocking(move || who::listener(at).is_some_and(|(process, _, _)| process == pin))
                .await;
        if !matches!(same, Ok(true)) {
            return Err(NoReach::SomebodyElse);
        }
    }
    let stream = TcpStream::connect(to)
        .await
        .map_err(|_| NoReach::NotThere)?;
    is_at_the_other_end(&stream, program, patience).await?;
    Ok(stream)
}

/// Waits until somebody has taken this connection, and only comes back well if that is this
/// program or a child of it. An engine that is busy can take a while, but not for ever.
async fn is_at_the_other_end(
    stream: &TcpStream,
    program: &Begun,
    patience: Duration,
) -> Result<(), NoReach> {
    let broke = |_| NoReach::BrokeOff;
    let ends = (
        stream.local_addr().map_err(broke)?,
        stream.peer_addr().map_err(broke)?,
    );
    let look = async {
        loop {
            // It has ended, so nobody can be the right one.
            let ours = program.now().ok_or(NoReach::BrokeOff)?;
            let has = spawn_blocking(move || who::has_the_other_end(ends.0, ends.1)).await;
            let has = has.ok().flatten().unwrap_or_default();
            if let Some(pin) = &program.1 {
                if !has.is_empty() && has.iter().all(|one| one.pid == ours) {
                    let pin = pin.clone();
                    let same =
                        spawn_blocking(move || nonlinear_wire::Process::find(pin.pid) == Some(pin))
                            .await;
                    return if matches!(same, Ok(true)) {
                        Ok(())
                    } else {
                        Err(NoReach::SomebodyElse)
                    };
                }
            } else if has.iter().any(|one| one.pid == ours || one.parent == ours) {
                return Ok(());
            }
            if !has.is_empty() {
                return Err(NoReach::SomebodyElse);
            }
            sleep(AGAIN).await;
        }
    };
    let mut early = [0; 1];
    tokio::select! {
        is = look => is,
        // Nobody has asked for anything yet, so whatever comes is an end, and it can't be said
        // any more who that was.
        _ = stream.peek(&mut early) => Err(NoReach::NotSaid),
        () = sleep(patience) => Err(NoReach::NotSaid),
    }
}

/// Ask on the very connection that was checked. The readiness check needs no key.
pub fn ready(
    reach: &Reach,
    path: &str,
    proof: Duration,
    patience: Duration,
    stop: impl Fn() -> bool,
) -> Result<bool, NoReach> {
    let check = Reach {
        key: None,
        ..reach.clone()
    };
    let Door::Here(to) = &check.door else {
        return Ok(matches!(look(&check, path, patience), Some((200, _))));
    };
    let runtime = runtime().map_err(|_| NoReach::BrokeOff)?;
    let is = runtime.block_on(async {
        let ask = async {
            let stream = at_port(&check, to, proof).await?;
            let answer = over(stream, to.to_string(), &check, Method::GET, path, None);
            let answer = tokio::time::timeout(patience, answer)
                .await
                .map_err(|_| NoReach::BrokeOff)??;
            Ok(answer.status() == 200)
        };
        let stopped = async {
            while !stop() {
                sleep(AGAIN).await;
            }
        };
        tokio::select! {
            is = ask => is,
            () = stopped => Err(NoReach::BrokeOff),
        }
    });
    runtime.shutdown_background();
    is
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
    let preflight = method == Method::OPTIONS;
    let mut request = Request::builder()
        .method(method)
        .uri(path)
        .header(HOST, host)
        .header(ACCEPT, "application/json, text/event-stream");
    if preflight {
        request = request
            .header("Origin", "null")
            .header("Access-Control-Request-Method", "POST")
            .header("Access-Control-Request-Headers", "content-type");
    }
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

/// Only during a discovery the owner has confirmed. A preflight has no
/// message, no key and no model name. Silence doesn't prove anything.
pub(super) fn web_access(reach: &Reach) -> bool {
    let Ok(runtime) = runtime() else { return false };
    let check = Reach {
        key: None,
        ..reach.clone()
    };
    let allowed = runtime.block_on(async {
        let ask = send(
            &check,
            Method::OPTIONS,
            super::forms::Form::Chat.path(),
            None,
        );
        let Ok(Ok(answer)) = tokio::time::timeout(Duration::from_secs(3), ask).await else {
            return false;
        };
        answer.status().is_success()
            && answer
                .headers()
                .get("access-control-allow-origin")
                .is_some_and(|value| value == "*" || value == "null")
    });
    runtime.shutdown_background();
    allowed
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
    request(reach, Method::GET, path, None, patience)
}

pub(super) fn request(
    reach: &Reach,
    method: Method,
    path: &str,
    body: Option<&Value>,
    patience: Duration,
) -> Option<(u16, Vec<u8>)> {
    let runtime = runtime().ok()?;
    let said = runtime.block_on(async {
        let asked = async {
            let answer = send(reach, method, path, body).await.ok()?;
            let status = answer.status().as_u16();
            Some((status, whole(answer).await))
        };
        tokio::time::timeout(patience, asked).await.ok().flatten()
    });
    // Somebody may still be looking who is at the other end. Nobody waits for that.
    runtime.shutdown_background();
    said
}

#[cfg(test)]
#[path = "reach_tests.rs"]
mod reach_tests;
