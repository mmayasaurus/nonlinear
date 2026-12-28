//! Axum reports whole messages. Only the transport knows when a byte last moved.
use axum::extract::connect_info::Connected;
use axum::serve::{IncomingStream, Listener};
use std::{
    io,
    net::SocketAddr,
    pin::Pin,
    task::{Context, Poll},
    time::Duration,
};
use tokio::{
    io::{AsyncRead, AsyncWrite, ReadBuf},
    net::{TcpListener, TcpStream},
    sync::watch,
    time::{Instant, sleep_until},
};

use tungstenite::protocol::frame::{FrameHeader, coding::OpCode};

pub struct Listening(pub TcpListener);
pub struct Stream {
    tcp: TcpStream,
    progress: Progress,
    before_upgrade: Option<[u8; 4]>,
    header: Vec<u8>,
    left: u64,
    fragmented: bool,
}

#[derive(Clone)]
pub struct Progress {
    pub heard: watch::Sender<Option<Instant>>,
    pub began: watch::Sender<Option<Instant>>,
    pub read: watch::Sender<Option<Instant>>,
    pub wrote: watch::Sender<Option<Instant>>,
}

impl Listener for Listening {
    type Io = Stream;
    type Addr = SocketAddr;
    fn local_addr(&self) -> io::Result<Self::Addr> {
        self.0.local_addr()
    }
    async fn accept(&mut self) -> (Stream, SocketAddr) {
        let (tcp, addr) = Listener::accept(&mut self.0).await;
        (
            Stream {
                tcp,
                before_upgrade: Some([0; 4]),
                header: Vec::new(),
                left: 0,
                fragmented: false,
                progress: Progress {
                    heard: watch::Sender::new(None),
                    began: watch::Sender::new(None),
                    read: watch::Sender::new(None),
                    wrote: watch::Sender::new(None),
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
    // Axum hands us a ping either way. Ask tungstenite where each frame
    // ends so we know whether the ping interrupted a longer message.
    fn incoming(&mut self, mut data: &[u8]) -> io::Result<()> {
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
                data = &data[cursor.position() as usize - before..];
                self.header.clear();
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
        Ok(())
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
            && self
                .before_upgrade
                .take()
                .is_some_and(|end| &end != b"\r\n\r\n")
        {
            return Poll::Ready(Err(io::ErrorKind::InvalidData.into()));
        }
        let before = buf.filled().len();
        let result = Pin::new(&mut self.tcp).poll_read(cx, buf);
        let data = &buf.filled()[before..];
        if let Some(end) = &mut self.before_upgrade {
            let n = data.len().min(4);
            end.rotate_left(n);
            end[4 - n..].copy_from_slice(&data[data.len() - n..]);
        } else if !data.is_empty() {
            self.incoming(data)?;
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
