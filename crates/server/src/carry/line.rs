//! A line to the same checked address as the short calls. No redirect or proxy.
use super::{CarryError, Line, over_http::response};
use futures_util::{SinkExt, StreamExt};
use nonlinear_wire::carry::{ANSWER_MOST, AtDoor, Frame, News, Say, bundle, unbundle};
use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
    mpsc,
};
use std::time::{Duration, Instant};
use tokio::{
    net::TcpStream,
    sync::{Notify, mpsc as queue},
    time::{sleep, timeout},
};
use tokio_tungstenite::{
    client_async_with_config,
    tungstenite::{
        Error, Message,
        client::IntoClientRequest,
        protocol::{WebSocketConfig, frame::coding::CloseCode},
    },
};

type Packet = (News, Vec<Frame>);
type Out = (Message, mpsc::SyncSender<()>);

struct Connection {
    stop: Arc<Notify>,
    send: queue::Sender<Out>,
    incoming: mpsc::Receiver<Result<Packet, CarryError>>,
    bytes: Arc<AtomicUsize>,
    patience: Option<Duration>,
}

pub(super) fn open(
    address: &str,
    patience: Option<Duration>,
    doors: &[AtDoor],
    origin: Option<&str>,
) -> Result<Box<dyn Line>, CarryError> {
    let began = Instant::now();
    let host = address
        .strip_prefix("http://")
        .ok_or(CarryError::NotThere)?;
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
        .max_write_buffer_size(2 * ANSWER_MOST as usize)
        .max_message_size(most)
        .max_frame_size(most);

    let first = serde_json::to_string(doors).map_err(gone)?;
    let (send, out) = queue::channel(1);
    let (answer, incoming) = mpsc::sync_channel(512);
    let stop = Arc::new(Notify::new());
    let bytes = Arc::new(AtomicUsize::new(0));
    let mut line = Connection {
        stop: stop.clone(),
        send,
        incoming,
        bytes: bytes.clone(),
        patience,
    };
    std::thread::Builder::new()
        .name("carrier line".into())
        .spawn(move || {
            let Ok(runtime) = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
            else {
                return;
            };
            runtime.block_on(async {
                let run = async {
                    let uri = request.uri();
                    let host = uri
                        .host()
                        .ok_or(CarryError::NotThere)?
                        .trim_matches(['[', ']']);
                    let stream = TcpStream::connect((host, uri.port_u16().unwrap_or(80)))
                        .await
                        .map_err(gone)?;
                    stream.set_nodelay(true).map_err(gone)?;
                    let heard = Notify::new();
                    let stream = watch_reads(stream, &heard);
                    let (mut socket, reply) =
                        match client_async_with_config(request, stream, Some(config)).await {
                            Ok(pair) => pair,
                            Err(Error::Http(reply)) => {
                                let (parts, body) = reply.into_parts();
                                return response(
                                    parts.status.as_u16(),
                                    &parts.headers,
                                    body.unwrap_or_default(),
                                    true,
                                )
                                .map(drop);
                            }
                            Err(_) => return Err(CarryError::NotThere),
                        };
                    response(101, reply.headers(), Vec::new(), true)?;
                    socket.send(Message::text(first)).await.map_err(gone)?;
                    serve(socket, out, &answer, &bytes, &heard).await
                };
                tokio::select! {
                    _ = stop.notified() => (),
                    Err(e) = run => {
                        // The caller may already have ended the line.
                        let _ = answer.try_send(Err(e));
                    }
                }
            });
        })
        .map_err(gone)?;
    match line.take(patience.map(|d| d.saturating_sub(began.elapsed())))? {
        Some((News::Open, v)) if v.is_empty() => Ok(Box::new(line)),
        Some((News::Full, _)) => Err(CarryError::Full),
        _ => Err(CarryError::NotThere),
    }
}

// A whole WebSocket message can take longer than the silence limit.
fn watch_reads<S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin>(
    stream: S,
    heard: &Notify,
) -> impl tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin {
    tokio_util::io::InspectReader::new(stream, |bytes| {
        if !bytes.is_empty() {
            heard.notify_one();
        }
    })
}

async fn serve<S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin>(
    socket: tokio_tungstenite::WebSocketStream<S>,
    mut out: queue::Receiver<Out>,
    answer: &mpsc::SyncSender<Result<Packet, CarryError>>,
    bytes: &AtomicUsize,
    heard: &Notify,
) -> Result<(), CarryError> {
    let (mut writer, mut reader) = socket.split();
    let sending = async {
        loop {
            tokio::select! {
                Some((message, sent)) = out.recv() => {
                    writer.send(message).await.map_err(gone)?;
                    sent.send(()).map_err(gone)?;
                }
                () = sleep(Duration::from_secs(30)) => writer.send(Message::text("here")).await.map_err(gone)?,
            }
        }
    };
    let reading = async {
        loop {
            let packet = reader
                .next()
                .await
                .ok_or(CarryError::NotThere)?
                .map_err(gone)?;
            match packet {
                Message::Binary(data) => {
                    let Some((news, frames)) = unbundle::<News>(&data) else {
                        if nonlinear_wire::carry::unknown_line_message(&data) {
                            continue;
                        }
                        return Err(CarryError::NotThere);
                    };
                    if let News::UsedUp { until } = news {
                        return Err(CarryError::UsedUp { until: Some(until) });
                    }
                    let size = frames.iter().map(|f| f.0.len()).sum::<usize>();
                    if bytes.fetch_add(size, Ordering::Relaxed) + size > ANSWER_MOST as usize {
                        return Err(CarryError::NotThere);
                    }
                    answer.try_send(Ok((news, frames))).map_err(gone)?;
                }
                Message::Close(close) => {
                    return Err(if close.is_some_and(|c| c.code == CloseCode::Policy) {
                        CarryError::NotOurs
                    } else {
                        CarryError::NotThere
                    });
                }
                Message::Text(t) if t == "here" => (),
                Message::Ping(_) | Message::Pong(_) => (),
                _ => return Err(CarryError::NotThere),
            }
        }
    };
    let silence = async {
        while timeout(Duration::from_secs(90), heard.notified())
            .await
            .is_ok()
        {}
        Err(CarryError::NotThere)
    };
    let result = tokio::select! {
        result = silence => result,
        result = reading => result,
        result = sending => result,
    };
    // Reading a close queued the reply. A vanished peer may never read it.
    let _ = timeout(Duration::from_millis(100), writer.flush()).await;
    result
}

fn gone<T>(_: T) -> CarryError {
    CarryError::NotThere
}

impl Drop for Connection {
    fn drop(&mut self) {
        self.stop.notify_one();
    }
}
impl Connection {
    fn take(&mut self, wait: Option<Duration>) -> Result<Option<Packet>, CarryError> {
        let (news, frames) = match wait {
            None => self.incoming.recv().map_err(gone)?,
            Some(t) => match self.incoming.recv_timeout(t) {
                Ok(packet) => packet,
                Err(mpsc::RecvTimeoutError::Timeout) => return Ok(None),
                Err(_) => return Err(CarryError::NotThere),
            },
        }?;
        self.bytes.fetch_sub(
            frames.iter().map(|f| f.0.len()).sum::<usize>(),
            Ordering::Relaxed,
        );
        Ok(Some((news, frames)))
    }
}
impl Line for Connection {
    fn ender(&self) -> Arc<dyn Fn() + Send + Sync> {
        let stop = self.stop.clone();
        Arc::new(move || stop.notify_one())
    }
    fn send(&mut self, what: &Say, frame: Option<&Frame>) -> Result<(), CarryError> {
        let began = Instant::now();
        let bytes =
            bundle(what, frame.map(std::slice::from_ref).unwrap_or_default()).map_err(gone)?;
        let (done, ack) = mpsc::sync_channel(1);
        self.send
            .try_send((Message::binary(bytes), done))
            .map_err(gone)?;
        match self.patience {
            Some(t) => ack
                .recv_timeout(t.saturating_sub(began.elapsed()))
                .map_err(gone),
            None => ack.recv().map_err(gone),
        }
        .inspect_err(|_| self.stop.notify_one())
    }
    fn receive(&mut self, wait: Duration) -> Result<Option<Packet>, CarryError> {
        self.take(Some(wait))
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use tokio_tungstenite::{WebSocketStream, tungstenite::protocol::Role};

    #[tokio::test(start_paused = true)]
    async fn a_slow_message_keeps_the_client_listening() {
        use tokio_tungstenite::tungstenite::protocol::frame::{
            Frame,
            coding::{Data, OpCode},
        };
        let (a, b) = tokio::io::duplex(4096);
        let mut peer = WebSocketStream::from_raw_socket(b, Role::Server, None).await;
        let (_send, recv) = queue::channel(1);
        let (tx, rx) = mpsc::sync_channel(1);
        let run = tokio::spawn(async move {
            let heard = Notify::new();
            let socket =
                WebSocketStream::from_raw_socket(watch_reads(a, &heard), Role::Client, None).await;
            serve(socket, recv, &tx, &AtomicUsize::new(0), &heard).await
        });
        let bytes = bundle(&News::Looking, &[]).unwrap();
        for i in 0..4 {
            let part = if i == 3 {
                &bytes[3..]
            } else {
                &bytes[i..i + 1]
            };
            let kind = if i == 0 { Data::Binary } else { Data::Continue };
            peer.send(Message::Frame(Frame::message(
                part.to_vec(),
                OpCode::Data(kind),
                i == 3,
            )))
            .await
            .unwrap();
            sleep(Duration::from_secs(40)).await;
        }
        assert_eq!(rx.try_recv().unwrap().unwrap(), (News::Looking, vec![]));
        run.abort();
    }

    #[tokio::test(start_paused = true)]
    async fn the_client_says_here_and_notices_a_silent_carrier() {
        let (a, b) = tokio::io::duplex(4096);
        let mut peer = WebSocketStream::from_raw_socket(b, Role::Server, None).await;
        let (_send, recv) = queue::channel(1);
        let (tx, _rx) = mpsc::sync_channel(1);
        let start = tokio::time::Instant::now();
        let run = tokio::spawn(async move {
            let heard = Notify::new();
            let socket =
                WebSocketStream::from_raw_socket(watch_reads(a, &heard), Role::Client, None).await;
            serve(socket, recv, &tx, &AtomicUsize::new(0), &heard).await
        });
        for n in [30, 60] {
            assert_eq!(peer.next().await.unwrap().unwrap(), Message::text("here"));
            assert_eq!(start.elapsed().as_secs(), n);
        }
        assert_eq!(run.await.unwrap(), Err(CarryError::NotThere));
        assert_eq!(start.elapsed().as_secs(), 90);
    }
}
