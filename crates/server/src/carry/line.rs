//! A line to the same checked address as the short calls. No redirect or proxy.
use super::{CarryError, Line, over_http::response};
use futures_util::{SinkExt, StreamExt};
use nonlinear_wire::carry::{
    ANSWER_MOST, AtDoor, Frame, MESSAGE_HEADER, MESSAGE_SECONDS, News, PIECE_BYTES, PIECE_HEADER,
    Say, bundle, message_time, unbundle,
};
use std::collections::VecDeque;
use std::sync::{
    Arc, Mutex,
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
type Out = (Message, Option<u64>, mpsc::SyncSender<()>);
const WAITING: usize = 512;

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
    let (answer, incoming) = mpsc::sync_channel(WAITING);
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
                                // No key has gone out yet: they are in the first message.
                                return response(
                                    parts.status.as_u16(),
                                    &parts.headers,
                                    body.unwrap_or_default(),
                                    true,
                                    None,
                                )
                                .map(drop);
                            }
                            Err(_) => return Err(CarryError::NotThere),
                        };
                    response(101, reply.headers(), Vec::new(), true, None)?;
                    let single = |name: &'static str| {
                        let mut values = reply.headers().get_all(name).iter();
                        values
                            .next()
                            .filter(|_| values.next().is_none())?
                            .to_str()
                            .ok()
                    };
                    let limit = single(MESSAGE_HEADER)
                        .and_then(message_time)
                        .unwrap_or(Duration::from_secs(MESSAGE_SECONDS));
                    let piece = single(PIECE_HEADER)
                        .and_then(|v| v.parse().ok())
                        .filter(|&n| n > 0)
                        .unwrap_or(PIECE_BYTES);
                    socket.send(Message::text(first)).await.map_err(gone)?;
                    serve(socket, out, &answer, &bytes, &heard, limit, piece).await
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
    limit: Duration,
    piece: u64,
) -> Result<(), CarryError> {
    const QUIET: Duration = Duration::from_secs(90);
    // Receipts come in order. Later writes mustn't keep a silent line alive.
    let pending = Mutex::new(VecDeque::new());
    let (mut writer, mut reader) = socket.split();
    let sending = async {
        loop {
            tokio::select! {
                Some((message, mail, sent)) = out.recv() => {
                    // The next "here" has to wait behind this write. Finishing
                    // the write only tells us the local system took the bytes.
                    if let Some(size) = mail {
                        let mut waits = pending.lock().map_err(gone)?;
                        if waits.len() == WAITING {
                            return Err(CarryError::NotThere);
                        }
                        if waits.is_empty() {
                            heard.notify_one();
                        }
                        waits.push_back(if limit == Duration::MAX {
                            Duration::MAX
                        } else {
                            let share = size.min(piece) as f64 / piece as f64;
                            QUIET + Duration::from_secs_f64(limit.as_secs_f64() * share)
                        });
                    }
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
                    if matches!(news, News::Posted(_) | News::Full) {
                        pending.lock().map_err(gone)?.pop_front();
                        heard.notify_one();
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
        loop {
            let wait = pending
                .lock()
                .map_err(gone)?
                .front()
                .copied()
                .unwrap_or(QUIET);
            if timeout(wait, heard.notified()).await.is_err() {
                return Err(CarryError::NotThere);
            }
        }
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
        let mail = frame.filter(|_| *what == Say::Mail).map(Frame::len);
        self.send
            .try_send((Message::binary(bytes), mail, done))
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

    struct TestLine {
        peer: WebSocketStream<tokio::io::DuplexStream>,
        send: queue::Sender<Out>,
        answers: mpsc::Receiver<Result<Packet, CarryError>>,
        run: tokio::task::JoinHandle<Result<(), CarryError>>,
    }

    async fn connected(seconds: &str) -> TestLine {
        let (a, b) = tokio::io::duplex(4096);
        let peer = WebSocketStream::from_raw_socket(b, Role::Server, None).await;
        let (send, recv) = queue::channel(1);
        let (tx, answers) = mpsc::sync_channel(4);
        let limit = message_time(seconds).unwrap();
        let run = tokio::spawn(async move {
            let heard = Notify::new();
            let socket =
                WebSocketStream::from_raw_socket(watch_reads(a, &heard), Role::Client, None).await;
            serve(
                socket,
                recv,
                &tx,
                &AtomicUsize::new(0),
                &heard,
                limit,
                PIECE_BYTES,
            )
            .await
        });
        TestLine {
            peer,
            send,
            answers,
            run,
        }
    }

    impl TestLine {
        async fn send(&mut self, what: Say, size: usize) {
            let send = self.send.clone();
            let sent = tokio::task::spawn_blocking(move || {
                let mut line = Connection {
                    stop: Arc::new(Notify::new()),
                    send,
                    incoming: mpsc::sync_channel(1).1,
                    bytes: Arc::new(AtomicUsize::new(0)),
                    patience: None,
                };
                line.send(&what, Some(&Frame(vec![0; size])))
            });
            assert!(matches!(
                self.peer.next().await,
                Some(Ok(Message::Binary(_)))
            ));
            sent.await.unwrap().unwrap();
        }
    }

    #[tokio::test(start_paused = true)]
    async fn live_and_look_without_a_pace_end_after_ninety_seconds() {
        for what in [Say::Live, Say::Look] {
            let mut line = connected("none").await;
            line.send(what, 200).await;
            let start = tokio::time::Instant::now();
            let end = timeout(Duration::from_secs(91), line.run).await.unwrap();
            assert_eq!(end.unwrap(), Err(CarryError::NotThere));
            assert_eq!(start.elapsed().as_secs(), 90);
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_pace_cannot_take_the_place_of_a_mail_receipt() {
        let mut line = connected("none").await;
        line.send(Say::Mail, 200).await;
        let pace = News::Pace {
            ms: 100,
            accepted: true,
        };
        line.peer
            .send(Message::binary(bundle(&pace, &[]).unwrap()))
            .await
            .unwrap();
        sleep(Duration::from_secs(91)).await;
        assert!(!line.run.is_finished());
        line.peer
            .send(Message::binary(bundle(&News::Full, &[]).unwrap()))
            .await
            .unwrap();
        let start = tokio::time::Instant::now();
        assert_eq!(line.run.await.unwrap(), Err(CarryError::NotThere));
        assert_eq!(start.elapsed().as_secs(), 90);
    }

    #[tokio::test(start_paused = true)]
    async fn a_small_mail_gets_its_share_of_the_message_time() {
        let mut line = connected("3600").await;
        line.send(Say::Mail, 200).await;
        let start = tokio::time::Instant::now();
        assert_eq!(line.run.await.unwrap(), Err(CarryError::NotThere));
        assert!(
            (91_171..=91_174).contains(&start.elapsed().as_millis()),
            "{:?}",
            start.elapsed()
        );
    }

    #[tokio::test(start_paused = true)]
    async fn a_short_message_time_still_allows_ninety_seconds() {
        let mut line = connected("1").await;
        line.send(Say::Mail, 600 * 1024).await;
        let start = tokio::time::Instant::now();
        assert_eq!(line.run.await.unwrap(), Err(CarryError::NotThere));
        assert_eq!(start.elapsed().as_secs(), 91);
    }

    #[tokio::test(start_paused = true)]
    async fn a_slow_message_keeps_the_client_listening() {
        use tokio_tungstenite::tungstenite::protocol::frame::{
            Frame,
            coding::{Data, OpCode},
        };
        let mut line = connected("3600").await;
        let bytes = bundle(&News::Looking, &[]).unwrap();
        for i in 0..4 {
            let part = if i == 3 {
                &bytes[3..]
            } else {
                &bytes[i..i + 1]
            };
            let kind = if i == 0 { Data::Binary } else { Data::Continue };
            line.peer
                .send(Message::Frame(Frame::message(
                    part.to_vec(),
                    OpCode::Data(kind),
                    i == 3,
                )))
                .await
                .unwrap();
            sleep(Duration::from_secs(40)).await;
        }
        assert_eq!(
            line.answers.try_recv().unwrap().unwrap(),
            (News::Looking, vec![])
        );
        line.run.abort();
    }

    #[tokio::test(start_paused = true)]
    async fn a_slow_upload_gets_its_receipt_then_silence_ends_the_line() {
        let mut line = connected("3600").await;
        let (done, _sent) = mpsc::sync_channel(1);
        let piece = Message::binary(vec![1; 8192]);
        line.send
            .send((piece.clone(), Some(8192), done))
            .await
            .unwrap();
        sleep(Duration::from_secs(100)).await;
        assert!(!line.run.is_finished(), "the upload is still in progress");
        assert_eq!(line.peer.next().await.unwrap().unwrap(), piece);
        line.peer
            .send(Message::binary(bundle(&News::Looking, &[]).unwrap()))
            .await
            .unwrap();
        sleep(Duration::from_secs(110)).await;
        assert!(
            !line.run.is_finished(),
            "looking is not a receipt for the piece"
        );
        let posted = News::Posted(nonlinear_wire::carry::Taken::New);
        line.peer
            .send(Message::binary(bundle(&posted, &[]).unwrap()))
            .await
            .unwrap();
        let start = tokio::time::Instant::now();
        assert_eq!(line.run.await.unwrap(), Err(CarryError::NotThere));
        assert_eq!(start.elapsed().as_secs(), 90);
        assert_eq!(line.answers.try_recv().unwrap().unwrap().0, News::Looking);
        assert_eq!(line.answers.try_recv().unwrap().unwrap().0, posted);
    }

    #[tokio::test(start_paused = true)]
    async fn an_unanswered_piece_gets_the_carriers_message_time() {
        for (seconds, expected) in [("124", 214), ("3600", 3690), ("none", 7200)] {
            let mut line = connected(seconds).await;
            line.send(Say::Mail, 600 * 1024).await;
            let start = tokio::time::Instant::now();
            if seconds == "none" {
                sleep(Duration::from_secs(7200)).await;
                assert!(!line.run.is_finished());
                drop(line.peer);
            }
            assert_eq!(line.run.await.unwrap(), Err(CarryError::NotThere));
            assert_eq!(start.elapsed().as_secs(), expected);
        }
    }

    #[tokio::test(start_paused = true)]
    async fn the_client_says_here_and_notices_a_silent_carrier() {
        let mut line = connected("3600").await;
        let start = tokio::time::Instant::now();
        for n in [30, 60] {
            assert_eq!(
                line.peer.next().await.unwrap().unwrap(),
                Message::text("here")
            );
            assert_eq!(start.elapsed().as_secs(), n);
        }
        assert_eq!(line.run.await.unwrap(), Err(CarryError::NotThere));
        assert_eq!(start.elapsed().as_secs(), 90);
    }
}
