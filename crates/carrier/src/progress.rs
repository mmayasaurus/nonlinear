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

pub struct Listening(pub TcpListener);
pub struct Stream(TcpStream, Progress);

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
            Stream(
                tcp,
                Progress {
                    heard: watch::Sender::new(None),
                    began: watch::Sender::new(None),
                    read: watch::Sender::new(None),
                    wrote: watch::Sender::new(None),
                },
            ),
            addr,
        )
    }
}

impl Connected<IncomingStream<'_, Listening>> for Progress {
    fn connect_info(stream: IncomingStream<'_, Listening>) -> Self {
        stream.io().1.clone()
    }
}

impl AsyncRead for Stream {
    fn poll_read(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        let before = buf.filled().len();
        let result = Pin::new(&mut self.0).poll_read(cx, buf);
        if buf.filled().len() > before {
            let now = Some(Instant::now());
            self.1.heard.send_replace(now);
            self.1.read.send_replace(now);
            if self.1.began.borrow().is_none() {
                self.1.began.send_replace(now);
            }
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
        let result = Pin::new(&mut self.0).poll_write(cx, buf);
        if matches!(result, Poll::Ready(Ok(1..))) && self.1.wrote.borrow().is_some() {
            self.1.wrote.send_replace(Some(Instant::now()));
        }
        result
    }
    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.0).poll_flush(cx)
    }
    fn poll_shutdown(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.0).poll_shutdown(cx)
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
