//! Axum reports whole messages. Only the transport knows when a byte last moved.
use crate::strangers::Strangers;
use axum::extract::connect_info::Connected;
use axum::serve::{IncomingStream, Listener};
use std::{
    future::Future,
    io,
    net::{IpAddr, SocketAddr},
    pin::Pin,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    task::{Context, Poll},
    time::Duration,
};
use tokio::{
    io::{AsyncRead, AsyncWrite, ReadBuf},
    net::{TcpListener, TcpStream},
    sync::{oneshot, watch},
    time::{Instant, Sleep, sleep, sleep_until},
};

use tungstenite::protocol::frame::{FrameHeader, coding::OpCode};

/// Maximum bytes in the first WebSocket door-list message before admission.
pub(crate) const LIST_MOST: u64 = 1024 * 1024;
/// Cap one unauthenticated HTTP request head before hyper buffers up to ~408 KiB.
const HTTP_HEAD_MOST: u64 = 16 * 1024;

pub struct Listening {
    listener: TcpListener,
    strangers: Arc<Strangers>,
    patience: Option<Duration>,
}

impl Listening {
    pub(crate) fn new(
        listener: TcpListener,
        strangers: Arc<Strangers>,
        patience: Option<Duration>,
    ) -> Listening {
        Listening {
            listener,
            strangers,
            patience,
        }
    }
}

pub struct Stream {
    tcp: TcpStream,
    progress: Progress,
    before_upgrade: Option<[u8; 4]>,
    in_head: bool,
    head_tail: [u8; 3],
    head_tail_len: usize,
    head_bytes: u64,
    head_patience: Option<Duration>,
    head_sleep: Option<Pin<Box<Sleep>>>,
    http_evict: Option<oneshot::Receiver<()>>,
    header: Vec<u8>,
    left: u64,
    fragmented: bool,
    first_data: u64,
}

#[derive(Clone)]
pub struct Progress {
    pub heard: watch::Sender<Option<Instant>>,
    pub began: watch::Sender<Option<Instant>>,
    pub read: watch::Sender<Option<Instant>>,
    pub wrote: watch::Sender<Option<Instant>>,
    gate: Arc<Gate>,
}

struct Gate {
    id: u64,
    ip: IpAddr,
    strangers: Arc<Strangers>,
    evicted: Arc<AtomicBool>,
    admitted: AtomicBool,
    next_head: AtomicBool,
}

impl Progress {
    pub(crate) fn admit(&self) {
        if !self.gate.admitted.swap(true, Ordering::AcqRel) {
            self.gate.strangers.release(self.gate.id);
        }
    }

    pub(crate) fn upgrade_line(&self) -> oneshot::Receiver<()> {
        self.gate
            .strangers
            .upgrade_line(self.gate.id, self.gate.ip, &self.gate.evicted)
    }

    pub(crate) fn reset_bytes(&self) {
        if !self.gate.admitted.load(Ordering::Acquire) {
            self.gate.strangers.reset_bytes(self.gate.id);
        }
    }

    pub(crate) fn reset_http(&self) {
        if !self.gate.admitted.load(Ordering::Acquire) {
            self.gate.strangers.reset_bytes(self.gate.id);
            self.gate.next_head.store(true, Ordering::Release);
        }
    }

    fn release(&self) {
        self.gate.strangers.release(self.gate.id);
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        self.progress.release();
    }
}

impl Listener for Listening {
    type Io = Stream;
    type Addr = SocketAddr;
    fn local_addr(&self) -> io::Result<Self::Addr> {
        self.listener.local_addr()
    }
    async fn accept(&mut self) -> (Stream, SocketAddr) {
        let (tcp, addr) = Listener::accept(&mut self.listener).await;
        let ticket = self.strangers.register(addr.ip());
        (
            Stream {
                tcp,
                before_upgrade: Some([0; 4]),
                in_head: true,
                head_tail: [0; 3],
                head_tail_len: 0,
                head_bytes: 0,
                head_patience: self.patience,
                head_sleep: None,
                http_evict: Some(ticket.stop),
                header: Vec::new(),
                left: 0,
                fragmented: false,
                first_data: 0,
                progress: Progress {
                    heard: watch::Sender::new(None),
                    began: watch::Sender::new(None),
                    read: watch::Sender::new(None),
                    wrote: watch::Sender::new(None),
                    gate: Arc::new(Gate {
                        id: ticket.id,
                        ip: ticket.ip,
                        strangers: self.strangers.clone(),
                        evicted: ticket.evicted,
                        admitted: AtomicBool::new(false),
                        next_head: AtomicBool::new(false),
                    }),
                },
            },
            addr,
        )
    }
}

impl Connected<IncomingStream<'_, Listening>> for Progress {
    fn connect_info(stream: IncomingStream<'_, Listening>) -> Self {
        stream.io().progress.clone()
    }
}

impl Stream {
    fn scan_head_end(&mut self, data: &[u8]) -> (usize, bool) {
        let mut recent = [0u8; 7];
        let prev = self.head_tail_len;
        recent[..prev].copy_from_slice(&self.head_tail[..prev]);
        let take = data.len().min(4);
        recent[prev..prev + take].copy_from_slice(&data[..take]);
        if let Some(pos) = recent[..prev + take]
            .windows(4)
            .position(|w| w == b"\r\n\r\n")
        {
            return (pos + 4 - prev, true);
        }
        if let Some(pos) = data.windows(4).position(|w| w == b"\r\n\r\n") {
            return (pos + 4, true);
        }
        let mut tail = [0u8; 6];
        tail[..prev].copy_from_slice(&self.head_tail[..prev]);
        let keep = data.len().min(3);
        tail[prev..prev + keep].copy_from_slice(&data[data.len() - keep..]);
        let total = prev + keep;
        let new_len = total.min(3);
        self.head_tail[..new_len].copy_from_slice(&tail[total - new_len..total]);
        self.head_tail_len = new_len;
        (data.len(), false)
    }

    // Axum hands us a ping either way. Ask tungstenite where each frame
    // ends so we know whether the ping interrupted a longer message.
    fn incoming(&mut self, mut data: &[u8], stranger: bool) -> io::Result<bool> {
        let now = Instant::now();
        let mut began = *self.progress.began.borrow();
        while !data.is_empty() {
            began.get_or_insert(now);
            if self.left == 0 {
                // Even a split header fits in 14 bytes. Skip the payload.
                let before = self.header.len();
                let take = data.len().min(14 - before);
                self.header.extend_from_slice(&data[..take]);
                let mut cursor = io::Cursor::new(&self.header);
                let Some((head, size)) =
                    FrameHeader::parse(&mut cursor).map_err(io::Error::other)?
                else {
                    break;
                };
                let header_len = cursor.position();
                data = &data[header_len as usize - before..];
                self.header.clear();
                if stranger {
                    if matches!(head.opcode, OpCode::Data(_)) {
                        self.first_data = self.first_data.saturating_add(size);
                        if self.first_data > LIST_MOST {
                            self.progress
                                .gate
                                .strangers
                                .evict_self(self.progress.gate.id);
                            return Ok(false);
                        }
                    }
                    // Tungstenite reserves `size` bytes as soon as it parses the header,
                    // so charge the declared length and header bytes before handing them on.
                    if !self
                        .progress
                        .gate
                        .strangers
                        .charge(self.progress.gate.id, size.saturating_add(header_len))
                    {
                        return Ok(false);
                    }
                }
                self.left = size;
                if matches!(head.opcode, OpCode::Data(_)) {
                    self.fragmented = !head.is_final;
                }
            }
            let skip = self.left.min(data.len() as u64);
            data = &data[skip as usize..];
            self.left -= skip;
            if self.left == 0 && !self.fragmented {
                began = None;
            }
        }
        self.progress.heard.send_replace(Some(now));
        self.progress.read.send_replace(began.map(|_| now));
        if *self.progress.began.borrow() != began {
            self.progress.began.send_replace(began);
        }
        Ok(true)
    }
}

impl AsyncRead for Stream {
    fn poll_read(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        // If HTTP already read part of a frame, we can't time it from its start.
        if self.progress.heard.borrow().is_some()
            && let Some(end) = self.before_upgrade.take()
        {
            self.head_sleep = None;
            self.http_evict = None;
            if &end != b"\r\n\r\n" {
                return Poll::Ready(Err(io::ErrorKind::InvalidData.into()));
            }
        }
        let admitted = self.progress.gate.admitted.load(Ordering::Acquire);
        if !admitted {
            if self.before_upgrade.is_none() {
                // Yield so `lines::run` immediately sends 1008 and drops the socket.
                if self.progress.gate.evicted.load(Ordering::Acquire) {
                    return Poll::Pending;
                }
            } else {
                if self.progress.gate.next_head.swap(false, Ordering::AcqRel) {
                    self.in_head = true;
                    self.head_tail_len = 0;
                    self.head_bytes = 0;
                    self.head_sleep = None;
                }
                if let Some(evict) = &mut self.http_evict {
                    match Pin::new(evict).poll(cx) {
                        Poll::Ready(Ok(())) => {
                            return Poll::Ready(Err(io::ErrorKind::ConnectionAborted.into()));
                        }
                        Poll::Ready(Err(_)) => self.http_evict = None,
                        Poll::Pending => (),
                    }
                }
                if self.progress.gate.evicted.load(Ordering::Acquire) {
                    return Poll::Ready(Err(io::ErrorKind::ConnectionAborted.into()));
                }
                if self.in_head {
                    if self.head_sleep.is_none()
                        && let Some(limit) = self.head_patience
                    {
                        self.head_sleep = Some(Box::pin(sleep(limit)));
                    }
                    if let Some(wait) = &mut self.head_sleep
                        && wait.as_mut().poll(cx).is_ready()
                    {
                        return Poll::Ready(Err(io::ErrorKind::TimedOut.into()));
                    }
                }
            }
        }
        let before = buf.filled().len();
        let result = Pin::new(&mut self.tcp).poll_read(cx, buf);
        let data = &buf.filled()[before..];
        if let Some(end) = &mut self.before_upgrade {
            let n = data.len().min(4);
            end.rotate_left(n);
            end[4 - n..].copy_from_slice(&data[data.len() - n..]);
            if !admitted && self.in_head && !data.is_empty() {
                let (head_len, found_end) = self.scan_head_end(data);
                self.head_bytes = self.head_bytes.saturating_add(head_len as u64);
                if self.head_bytes > HTTP_HEAD_MOST
                    || !self
                        .progress
                        .gate
                        .strangers
                        .charge(self.progress.gate.id, head_len as u64)
                {
                    self.progress
                        .gate
                        .strangers
                        .evict_self(self.progress.gate.id);
                    buf.set_filled(before);
                    return Poll::Ready(Err(io::ErrorKind::ConnectionAborted.into()));
                }
                if found_end {
                    self.in_head = false;
                    self.head_sleep = None;
                }
            }
        } else if !data.is_empty() && !self.incoming(data, !admitted)? {
            buf.set_filled(before);
            cx.waker().wake_by_ref();
            return Poll::Pending;
        }
        result
    }
}

impl AsyncWrite for Stream {
    fn poll_write(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<io::Result<usize>> {
        let result = Pin::new(&mut self.tcp).poll_write(cx, buf);
        if matches!(result, Poll::Ready(Ok(1..))) && self.progress.wrote.borrow().is_some() {
            self.progress.wrote.send_replace(Some(Instant::now()));
        }
        result
    }
    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.tcp).poll_flush(cx)
    }
    fn poll_shutdown(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.tcp).poll_shutdown(cx)
    }
}

pub async fn stalled(last: &watch::Sender<Option<Instant>>, limit: Option<Duration>) {
    let Some(limit) = limit else {
        return std::future::pending().await;
    };
    let mut when = last.subscribe();
    loop {
        let at = *when.borrow_and_update();
        if let Some(end) = at.and_then(|t| t.checked_add(limit)) {
            tokio::select! {
                biased;
                _=when.changed()=>(),
                ()=sleep_until(end)=>return,
            }
        } else if when.changed().await.is_err() {
            return;
        }
    }
}
