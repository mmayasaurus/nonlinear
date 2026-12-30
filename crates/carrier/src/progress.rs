//! Axum reports whole messages. Only the transport knows when a byte last moved, and what a
//! stranger makes us hold.
use crate::strangers::{Done, Guest, Strangers};
use axum::extract::connect_info::Connected;
use axum::serve::{IncomingStream, Listener};
use rustix::net::{RecvFlags, recv};
use std::{
    io::{self, IoSlice},
    net::SocketAddr,
    pin::Pin,
    sync::{Arc, atomic::Ordering},
    task::{Context, Poll, ready},
    time::Duration,
};
use tokio::{
    io::{AsyncRead, AsyncWrite, ReadBuf},
    net::{TcpListener, TcpStream},
    sync::watch,
    time::{Instant, Sleep, sleep, sleep_until},
};

use tungstenite::protocol::frame::{FrameHeader, coding::OpCode};

/// Maximum bytes in the first WebSocket door-list message before admission.
pub(crate) const LIST_MOST: u64 = 1024 * 1024;
/// The longest head of a request. Hyper alone would take about 408 KiB.
pub(crate) const HEAD_MOST: u64 = 16 * 1024;
/// How many blank lines may come before a request. Some old programs send one.
const BLANK_MOST: u32 = 4;
/// How much of a stranger's body is read at once. Hyper would take more each time.
const READ_MOST: usize = 8 * 1024;

pub struct Listening {
    listener: TcpListener,
    strangers: Arc<Strangers>,
    patience: Option<Duration>,
    answer: Option<Duration>,
}

impl Listening {
    pub(crate) fn new(
        listener: TcpListener,
        strangers: Arc<Strangers>,
        patience: Option<Duration>,
        answer: Option<Duration>,
    ) -> Listening {
        Listening {
            listener,
            strangers,
            patience,
            answer,
        }
    }
}

type Clock = Option<Pin<Box<Sleep>>>;

pub struct Stream {
    tcp: TcpStream,
    progress: Progress,
    patience: Option<Duration>,
    answer: Option<Duration>,
    head: Head,
    /// So many bytes of the head are counted already and still have to be read.
    counted: usize,
    /// More came before the answer to a request.
    came_early: bool,
    /// Runs while a stranger's request isn't whole.
    asking: Clock,
    /// Runs while a stranger takes nothing of its answer.
    stuck: Clock,
    header: Vec<u8>,
    left: u64,
    is_data: bool,
    fragmented: bool,
    first_data: u64,
    first_here: u64,
}

#[derive(Clone)]
pub struct Progress {
    pub heard: watch::Sender<Option<Instant>>,
    pub began: watch::Sender<Option<Instant>>,
    pub read: watch::Sender<Option<Instant>>,
    pub wrote: watch::Sender<Option<Instant>>,
    turn: watch::Sender<Turn>,
    pub(crate) guest: Arc<Guest>,
}

/// Where the present request stands. Only the door knows when it is whole.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Turn {
    Head,
    Asked,
    Body,
    Answered,
}

impl Progress {
    /// The head of a request is whole.
    pub(crate) fn asked(&self, has_body: bool) {
        self.guest.has_done(Done::Asked, 0);
        self.guest.has_shown_a_key.store(false, Ordering::Release);
        self.turn
            .send_replace(if has_body { Turn::Body } else { Turn::Asked });
        if has_body {
            // The transport held it back.
            self.guest.waker.wake();
        }
    }

    /// The door has looked at the request. Without a good key it is a stranger's.
    pub(crate) fn has_shown_no_key(&self) {
        if !self.guest.has_shown_a_key.load(Ordering::Acquire) && !self.guest.is_stranger() {
            self.guest.is_a_stranger_again();
            self.guest.has_done(Done::Asked, 0);
        }
    }

    /// The answer is made, but it hasn't gone out yet. After an upgrade no other request comes.
    pub(crate) fn answered(&self, is_line: bool) {
        if is_line {
            // The request is gone. From here on the line counts.
            self.guest.holds_nothing();
        } else {
            self.turn.send_replace(Turn::Answered);
        }
    }
}

/// The part of a request's head that is here, with the blank lines before it.
#[derive(Clone, Copy)]
struct Head {
    bytes: u64,
    blank: u32,
    began: bool,
    line_is_empty: bool,
    is_whole: bool,
}

impl Head {
    const fn new() -> Head {
        Head {
            bytes: 0,
            blank: 0,
            began: false,
            line_is_empty: true,
            is_whole: false,
        }
    }

    /// Adds what belongs to this head, and says how much that is. A line may end without `\r`.
    fn add(&mut self, data: &[u8]) -> usize {
        for (i, byte) in data.iter().enumerate() {
            match byte {
                b'\n' if self.line_is_empty && self.began => {
                    self.is_whole = true;
                    self.bytes += i as u64 + 1;
                    return i + 1;
                }
                b'\n' if self.line_is_empty => self.blank += 1,
                b'\n' => self.line_is_empty = true,
                b'\r' => (),
                _ => {
                    self.began = true;
                    self.line_is_empty = false;
                }
            }
        }
        self.bytes += data.len() as u64;
        data.len()
    }

    fn is_too_much(&self) -> bool {
        self.bytes > HEAD_MOST || self.blank > BLANK_MOST
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        self.progress.guest.is_gone();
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
        let stream = Stream {
            tcp,
            progress: Progress {
                heard: watch::Sender::new(None),
                began: watch::Sender::new(None),
                read: watch::Sender::new(None),
                wrote: watch::Sender::new(None),
                turn: watch::Sender::new(Turn::Head),
                guest: Guest::new(self.strangers.clone(), addr.ip()),
            },
            patience: self.patience,
            answer: self.answer,
            head: Head::new(),
            counted: 0,
            came_early: false,
            asking: None,
            stuck: None,
            header: Vec::new(),
            left: 0,
            is_data: false,
            fragmented: false,
            first_data: 0,
            first_here: 0,
        };
        (stream, addr)
    }
}

impl Connected<IncomingStream<'_, Listening>> for Progress {
    fn connect_info(stream: IncomingStream<'_, Listening>) -> Self {
        stream.io().progress.clone()
    }
}

/// Starts the clock if it doesn't run yet, and fails once the time is over.
fn in_time(clock: &mut Clock, limit: Option<Duration>, cx: &mut Context<'_>) -> io::Result<()> {
    if let Some(limit) = limit {
        let clock = clock.get_or_insert_with(|| Box::pin(sleep(limit)));
        if clock.as_mut().poll(cx).is_ready() {
            return Err(io::ErrorKind::TimedOut.into());
        }
    }
    Ok(())
}

impl Stream {
    /// `lines::run` says so before it reads or writes.
    fn is_line(&self) -> bool {
        self.progress.heard.borrow().is_some()
    }

    fn turn(&self) -> Turn {
        *self.progress.turn.borrow()
    }

    /// Whether a head begins in what lies there and wasn't read yet. This asks the system and
    /// waits for nothing. Tokio says "not yet" until it has heard that something came.
    fn has_unread_head(&self) -> bool {
        // Room for the blank lines that may come before it.
        let mut look = [0; 2 * BLANK_MOST as usize + 1];
        let flags = RecvFlags::PEEK | RecvFlags::DONTWAIT;
        let Ok((size, _)) = recv(&self.tcp, &mut look, flags) else {
            return false;
        };
        let mut head = Head::new();
        head.add(&look[..size]);
        head.began && !head.is_too_much()
    }

    /// Whether it was sent away and has to go. On a busy computer many can come before anybody
    /// reads what the first of them said. So whoever was sent away as one that says nothing is
    /// looked at once more. The question is asked only here, so nobody can be sent away between
    /// the look and the end.
    fn has_to_go(&self) -> bool {
        let guest = &self.progress.guest;
        if !guest.is_sent_away() {
            return false;
        }
        if self.turn() == Turn::Head && self.head.bytes == 0 && self.has_unread_head() {
            guest.comes_back();
            return guest.is_sent_away();
        }
        true
    }

    /// Whether a request may go on. Asked at each read and each write, because hyper doesn't
    /// always do both. A line looks after itself.
    fn may_go_on(&mut self, cx: &mut Context<'_>) -> io::Result<()> {
        let guest = &self.progress.guest;
        guest.waker.register(cx.waker());
        if self.has_to_go() {
            return Err(io::ErrorKind::ConnectionAborted.into());
        }
        // After a good key only what has begun has a clock.
        if self.turn() == Turn::Head && (guest.is_stranger() || self.head.bytes > 0) {
            in_time(&mut self.asking, self.patience, cx)?;
        }
        Ok(())
    }

    /// Reads for a request. Hyper gets the head and the body, and what follows only when it is
    /// its turn. So nothing waits there uncounted.
    fn read_request(
        &mut self,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        self.may_go_on(cx)?;
        let turn = self.turn();
        if turn == Turn::Body && !self.progress.guest.is_stranger() {
            return Pin::new(&mut self.tcp).poll_read(cx, buf);
        }
        let room = buf.remaining().min(READ_MOST);
        let mut part = ReadBuf::new(buf.initialize_unfilled_to(room));
        // Tokio can say "not yet" to a read right after a look. What was counted then isn't again.
        if turn != Turn::Body && self.counted == 0 {
            let waits = turn != Turn::Head || self.head.is_whole;
            if ready!(self.tcp.poll_peek(cx, &mut part))? == 0 {
                return Poll::Ready(Ok(()));
            }
            self.came_early = waits;
            if waits {
                // Whoever ends this turn wakes us.
                return Poll::Pending;
            }
            let guest = &self.progress.guest;
            let had_begun = self.head.began;
            let size = self.head.add(part.filled());
            if self.head.is_too_much() || guest.is_stranger() && !guest.holds(size as u64) {
                return Poll::Ready(Err(io::ErrorKind::ConnectionAborted.into()));
            }
            // Only the beginning counts, or a head that drips would never get older.
            if self.head.began && !had_begun {
                guest.has_done(Done::HeadBegun, 0);
            }
            self.counted = size;
        }
        if turn != Turn::Body {
            part = ReadBuf::new(buf.initialize_unfilled_to(self.counted.min(room)));
        }
        ready!(Pin::new(&mut self.tcp).poll_read(cx, &mut part))?;
        let read = part.filled().len();
        self.counted = self.counted.saturating_sub(read);
        buf.advance(read);
        Poll::Ready(Ok(()))
    }

    fn has_sent(
        &mut self,
        cx: &mut Context<'_>,
        result: Poll<io::Result<usize>>,
    ) -> Poll<io::Result<usize>> {
        let is_request = !self.is_line() && self.progress.guest.is_stranger();
        match result {
            Poll::Ready(Ok(1..)) => {
                self.stuck = None;
                if self.progress.wrote.borrow().is_some() {
                    self.progress.wrote.send_replace(Some(Instant::now()));
                }
                if is_request {
                    self.progress.guest.has_done(Done::Asked, 0);
                }
            }
            Poll::Pending if is_request => in_time(&mut self.stuck, self.answer, cx)?,
            _ => (),
        }
        result
    }

    // Axum hands us a ping either way. Ask tungstenite where each frame
    // ends so we know whether the ping interrupted a longer message.
    fn incoming(&mut self, mut data: &[u8], stranger: bool) -> io::Result<bool> {
        let now = Instant::now();
        let mut began = *self.progress.began.borrow();
        let here_before = self.first_here;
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
                self.is_data = matches!(head.opcode, OpCode::Data(_));
                if stranger {
                    if self.is_data {
                        self.first_data = self.first_data.saturating_add(size);
                        if self.first_data > LIST_MOST {
                            self.progress.guest.send_away();
                            return Ok(false);
                        }
                    }
                    // Tungstenite reserves `size` bytes as soon as it parses the header,
                    // so count the declared length and header bytes before handing them on.
                    if !self.progress.guest.holds(size.saturating_add(header_len)) {
                        return Ok(false);
                    }
                }
                self.left = size;
                if self.is_data {
                    self.fragmented = !head.is_final;
                }
            }
            let skip = self.left.min(data.len() as u64);
            data = &data[skip as usize..];
            self.left -= skip;
            if stranger && self.is_data {
                self.first_here += skip;
            }
            if self.left == 0 && !self.fragmented {
                began = None;
            }
        }
        if self.first_here != here_before {
            // Without its last piece nobody can say how long a message will be.
            let (done, useful) = if self.fragmented {
                (Done::Begun, 0)
            } else if self.first_here * 2 > self.first_data {
                (Done::MostlyHere, self.first_here)
            } else {
                (Done::Begun, self.first_here)
            };
            self.progress.guest.has_done(done, useful);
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
        if !self.is_line() {
            return self.read_request(cx, buf);
        }
        // Nothing of a line may come before the answer to its upgrade.
        if self.came_early {
            return Poll::Ready(Err(io::ErrorKind::InvalidData.into()));
        }
        // `lines::run` hears of it too, sends its 1008 and drops the socket.
        if self.progress.guest.is_sent_away() {
            return Poll::Pending;
        }
        let stranger = self.progress.guest.is_stranger();
        let before = buf.filled().len();
        let result = Pin::new(&mut self.tcp).poll_read(cx, buf);
        let data = &buf.filled()[before..];
        if !data.is_empty() && !self.incoming(data, stranger)? {
            buf.set_filled(before);
            cx.waker().wake_by_ref();
            return Poll::Pending;
        }
        result
    }
}

impl AsyncWrite for Stream {
    fn poll_write(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<io::Result<usize>> {
        self.poll_write_vectored(cx, &[IoSlice::new(buf)])
    }
    // Hyper makes a copy of each answer for whoever can't do this.
    fn is_write_vectored(&self) -> bool {
        self.tcp.is_write_vectored()
    }
    fn poll_write_vectored(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        bufs: &[IoSlice<'_>],
    ) -> Poll<io::Result<usize>> {
        // Hyper reads no more if it already holds what comes after a body.
        if !self.is_line() {
            self.may_go_on(cx)?;
        }
        let result = Pin::new(&mut self.tcp).poll_write_vectored(cx, bufs);
        self.has_sent(cx, result)
    }
    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        ready!(Pin::new(&mut self.tcp).poll_flush(cx))?;
        // Hyper passes this on only when nothing is left to write, and our answers are in one
        // piece. So the answer has gone out whole, and the time for the next request begins.
        if self.turn() == Turn::Answered {
            self.progress.turn.send_replace(Turn::Head);
            self.head = Head::new();
            self.asking = None;
            self.progress.guest.begins_again();
            // Reading was put off until now.
            cx.waker().wake_by_ref();
        }
        Poll::Ready(Ok(()))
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

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use std::future::poll_fn;

    use tokio::io::AsyncWriteExt;

    use super::*;

    /// Tokio lets a task do only so much at once. Then it says "not yet", also between a look at
    /// what has come and the reading of it.
    #[tokio::test]
    async fn each_byte_of_a_head_counts_once() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let at = listener.local_addr().unwrap();
        let strangers = Arc::new(Strangers::new(None, None));
        let mut listening = Listening {
            listener,
            strangers,
            patience: None,
            answer: None,
        };
        let mut phone = TcpStream::connect(at).await.unwrap();
        let (mut stream, _) = Listener::accept(&mut listening).await;
        let head = format!("GET / HTTP/1.1\r\nx: {}\r\n\r\n", "a".repeat(1_000));
        phone.write_all(head.as_bytes()).await.unwrap();
        let mut got: Vec<u8> = Vec::new();
        // A look and a read take two of it, so one more makes it end between them.
        tokio::task::consume_budget().await;
        poll_fn(|cx| {
            while got.len() < head.len() {
                let mut one = [0];
                let mut buf = ReadBuf::new(&mut one);
                ready!(Pin::new(&mut stream).poll_read(cx, &mut buf))?;
                got.extend(buf.filled());
            }
            Poll::Ready(io::Result::Ok(()))
        })
        .await
        .unwrap();
        assert_eq!(got, head.as_bytes());
        assert_eq!(stream.head.bytes, head.len() as u64);
    }

    /// Somebody who has said this much, all of it unread.
    async fn comes(listening: &mut Listening, says: &str) -> (TcpStream, Stream) {
        let at = Listener::local_addr(listening).unwrap();
        let mut phone = TcpStream::connect(at).await.unwrap();
        phone.write_all(says.as_bytes()).await.unwrap();
        let (stream, _) = Listener::accept(listening).await;
        if !says.is_empty() {
            stream.tcp.readable().await.unwrap();
        }
        (phone, stream)
    }

    async fn room_for(most: usize) -> Listening {
        Listening {
            listener: TcpListener::bind("127.0.0.1:0").await.unwrap(),
            strangers: Arc::new(Strangers::new(Some(most), None)),
            patience: None,
            answer: None,
        }
    }

    async fn reads(stream: &mut Stream) -> io::Result<Vec<u8>> {
        let mut bytes = [0; 64];
        let mut buf = ReadBuf::new(&mut bytes);
        let read = poll_fn(|cx| Pin::new(&mut *stream).poll_read(cx, &mut buf));
        let read = tokio::time::timeout(Duration::from_secs(10), read).await;
        read.expect("something to read, or the end")?;
        Ok(buf.filled().to_vec())
    }

    /// Nobody reads here until all have come, as on a busy computer.
    #[tokio::test]
    async fn a_head_that_nobody_has_read_yet_keeps_its_place() {
        for says in ["GET", "\r\n\r\nGET"] {
            let mut listening = room_for(2).await;
            let (_a, mut begun) = comes(&mut listening, says).await;
            let (_b, mut older) = comes(&mut listening, "").await;
            let (_c, newer) = comes(&mut listening, "").await;
            assert!(begun.progress.guest.is_sent_away());
            assert_eq!(reads(&mut begun).await.unwrap(), says.as_bytes());
            // The one that has said nothing for the longest goes in its place.
            assert!(reads(&mut older).await.is_err());
            assert!(!newer.progress.guest.is_sent_away());
        }
    }

    #[tokio::test]
    async fn whoever_has_begun_nothing_or_the_least_stays_away() {
        for (says, others) in [
            ("", Done::Nothing),
            ("\r\n", Done::Nothing),
            ("\n\n\n\n\nGET", Done::Nothing),
            ("GET", Done::HeadBegun),
            ("GET", Done::Asked),
        ] {
            let mut listening = room_for(2).await;
            let (_a, mut first) = comes(&mut listening, says).await;
            let (_b, second) = comes(&mut listening, "").await;
            let (_c, third) = comes(&mut listening, "").await;
            for other in [&second, &third] {
                other.progress.guest.has_done(others, 0);
            }
            assert!(reads(&mut first).await.is_err(), "{says:?}");
            for other in [&second, &third] {
                assert!(!other.progress.guest.is_sent_away(), "{says:?}");
            }
        }
    }
}
