//! Taking connections: from this Mac only, not too many at once, and none that
//! stay open without a word. Every one costs an open file, and the database needs
//! some too.

use std::future::Future;
use std::io::{self, ErrorKind};
use std::net::{Ipv4Addr, SocketAddr};
use std::pin::Pin;
use std::sync::Arc;
use std::task::{Context, Poll};
use std::time::Duration;

use axum::serve::Listener;
use nonlinear_core::CoreError;
use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};
use tokio::time::{Instant, Sleep, sleep};

/// A Mac lets a program have 256 files open unless told otherwise.
const CONNECTIONS: usize = 100;

/// Listens on this Mac's own address, where no other computer can reach it.
pub async fn listen(port: u16) -> Result<TcpListener, CoreError> {
    TcpListener::bind((Ipv4Addr::LOCALHOST, port))
        .await
        .map_err(|error| {
            CoreError::Invalid(match error.kind() {
                ErrorKind::AddrInUse => format!(
                    "Port {port} is already in use on this Mac, so Nonlinear didn't start. If \
                     another copy of it is running, stop that one first. Otherwise set \
                     NONLINEAR_PORT to another number."
                ),
                _ => format!(
                    "Nonlinear can't listen on port {port}, so it didn't start. Set \
                     NONLINEAR_PORT to another number. Details: {error}"
                ),
            })
        })
}

/// A listener that holds no more than so many connections at once.
pub(crate) struct Few {
    listener: TcpListener,
    room: Arc<Semaphore>,
    silence: Duration,
}

impl Few {
    /// `silence` is how long a connection may stay open with nothing moving on it.
    pub(crate) fn new(listener: TcpListener, silence: Duration) -> Few {
        Few {
            listener,
            silence,
            room: Arc::new(Semaphore::new(CONNECTIONS)),
        }
    }
}

impl Listener for Few {
    type Io = Watched;
    type Addr = SocketAddr;

    async fn accept(&mut self) -> (Watched, SocketAddr) {
        // First the room, then the connection: until there is room the others
        // wait where they cost nothing here.
        let room = Arc::clone(&self.room).acquire_owned().await.ok();
        let (stream, address) = Listener::accept(&mut self.listener).await;
        let watched = Watched {
            stream,
            silence: self.silence,
            over: Box::pin(sleep(self.silence)),
            waiting: false,
            _room: room,
        };
        (watched, address)
    }

    fn local_addr(&self) -> io::Result<SocketAddr> {
        self.listener.local_addr()
    }
}

/// A connection that ends when nothing has moved on it for too long, either way.
pub(crate) struct Watched {
    stream: TcpStream,
    silence: Duration,
    over: Pin<Box<Sleep>>,
    /// The time runs. It only does while something is waited for, or a call that
    /// the disk holds up would count as silence.
    waiting: bool,
    _room: Option<OwnedSemaphorePermit>,
}

impl Watched {
    /// Passes on what came of trying to read or write, and ends the wait for it
    /// if that has gone on for too long.
    fn or_too_long<T>(
        &mut self,
        context: &mut Context,
        tried: Poll<io::Result<T>>,
    ) -> Poll<io::Result<T>> {
        if tried.is_ready() {
            self.waiting = false;
            return tried;
        }
        if !self.waiting {
            self.waiting = true;
            let over = Instant::now() + self.silence;
            self.over.as_mut().reset(over);
        }
        match self.over.as_mut().poll(context) {
            Poll::Ready(()) => Poll::Ready(Err(ErrorKind::TimedOut.into())),
            Poll::Pending => Poll::Pending,
        }
    }
}

impl AsyncRead for Watched {
    fn poll_read(
        mut self: Pin<&mut Self>,
        context: &mut Context,
        into: &mut ReadBuf,
    ) -> Poll<io::Result<()>> {
        let tried = Pin::new(&mut self.stream).poll_read(context, into);
        self.or_too_long(context, tried)
    }
}

impl AsyncWrite for Watched {
    fn poll_write(
        mut self: Pin<&mut Self>,
        context: &mut Context,
        bytes: &[u8],
    ) -> Poll<io::Result<usize>> {
        let tried = Pin::new(&mut self.stream).poll_write(context, bytes);
        self.or_too_long(context, tried)
    }

    fn poll_write_vectored(
        mut self: Pin<&mut Self>,
        context: &mut Context,
        pieces: &[io::IoSlice],
    ) -> Poll<io::Result<usize>> {
        let tried = Pin::new(&mut self.stream).poll_write_vectored(context, pieces);
        self.or_too_long(context, tried)
    }

    fn is_write_vectored(&self) -> bool {
        self.stream.is_write_vectored()
    }

    fn poll_flush(mut self: Pin<&mut Self>, context: &mut Context) -> Poll<io::Result<()>> {
        Pin::new(&mut self.stream).poll_flush(context)
    }

    fn poll_shutdown(mut self: Pin<&mut Self>, context: &mut Context) -> Poll<io::Result<()>> {
        Pin::new(&mut self.stream).poll_shutdown(context)
    }
}
