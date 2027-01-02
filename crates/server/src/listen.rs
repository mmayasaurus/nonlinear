//! Taking connections: from this Mac only, not too many at once, and none that
//! stay open without a word. Every one costs an open file, and the database needs
//! some too.

use std::cmp::Reverse;
use std::collections::BTreeMap;
use std::future::Future;
use std::io::{self, ErrorKind};
use std::net::{Ipv4Addr, SocketAddr};
use std::pin::{Pin, pin};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::task::{Context, Poll};
use std::time::Duration;

use axum::extract::connect_info::Connected;
use axum::serve::{IncomingStream, Listener};
use futures_util::task::AtomicWaker;
use nonlinear_core::CoreError;
use rustix::net::{RecvFlags, recv};
use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use tokio::net::{TcpListener, TcpSocket, TcpStream};
use tokio::sync::{Notify, OwnedSemaphorePermit, Semaphore};
use tokio::time::{Instant, Sleep, sleep, timeout};

use crate::auth::Caller;

/// A Mac lets a program have 256 files open unless told otherwise.
const CONNECTIONS: usize = 100;
/// Whoever has more than that gives up a silent one before any window does. An agent alone may
/// well have as many.
const MANY: usize = 60;
/// How long a connection on which something happens has to show a good key before
/// it can be told to make way for another. Of many calls that begin at once, the
/// first ones would otherwise go while theirs are still being read. Only the time
/// counts in which the server waits for what the other end has to say. Whoever has
/// said it can't help it if the server is slow.
const YOUNG: Duration = Duration::from_secs(1);
/// So many answers a connection is sure of in that time without a good key. Whoever always has
/// one more question never lets the server wait, and would stay for ever.
///
/// It is 12 because of the window's page. That takes itself and its files without a key, 11
/// together, and maybe all over one connection. When this was 3, some of them got no answer
/// while many agents crowded in. `tests/pages.rs` counts them. `non` asks one question before
/// it shows its key.
///
/// The count never begins anew. It was tried to let it, each time that the server had to wait.
/// Then a flood of wrong keys kept agents out for five seconds and longer.
pub const STRANGE: u32 = 12;
/// Nothing happens on one that has been silent for this long. A flood of them,
/// or a web page, would otherwise keep every agent waiting.
const SILENT: Duration = Duration::from_millis(100);
/// Counted anew whenever something happens, so it never comes.
const FOR_EVER: Duration = Duration::from_secs(24 * 60 * 60);
/// How often whoever waits for room asks again.
const AGAIN: Duration = Duration::from_millis(50);

/// So many connections can wait until the server takes them. Usually it is 128. When Linux has
/// no room for one more, it tells the sender that all went well, and can throw away what they
/// send: of 400 at once, about 80 to 115 never came. A Mac never has more than 128 here. Up to
/// macOS 26 it lets the others wait outside. Since macOS 27 it ends their connection at once, and
/// `non` asks again with the same request.
const QUEUE: u32 = 1024;

/// Listens on this Mac's own address, where no other computer can reach it.
pub async fn listen(port: u16) -> Result<TcpListener, CoreError> {
    let bound = TcpSocket::new_v4().and_then(|socket| {
        // As `TcpListener::bind` does, so that a new start gets the port at once.
        socket.set_reuseaddr(true)?;
        socket.bind((Ipv4Addr::LOCALHOST, port).into())?;
        socket.listen(QUEUE)
    });
    bound.map_err(|error| {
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

/// How long a connection may stay open.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Patience {
    /// With nothing moving on it, while no request is being answered.
    pub silence: Duration,
    /// With one and the same request.
    pub longest: Duration,
}

/// A listener that holds no more than so many connections at once.
pub(crate) struct Few {
    listener: TcpListener,
    patience: Patience,
    room: Arc<Semaphore>,
    open: Arc<Open>,
    /// How many there have been.
    count: u64,
}

/// The connections that are open, the one that came first in front.
#[derive(Default)]
struct Open(Mutex<BTreeMap<u64, Link>>);

impl Open {
    fn all(&self) -> MutexGuard<'_, BTreeMap<u64, Link>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Makes room for one more, if anybody can go. Without `waited` a connection that nobody
    /// uses may not have been silent for long enough yet. So no agent gives one up until then.
    fn make_room(&self, waited: bool) {
        let open = self.all();
        let _ = open.values().any(Link::makes_way)
            || (waited && gives_one_up(&open, MANY))
            || open.values().any(Link::is_spare)
            || (waited && gives_one_up(&open, 0));
    }
}

/// Of those who hold more than so many, windows aside, whoever holds the most gives up the one
/// that has been silent the longest. Says whether there was one.
fn gives_one_up(open: &BTreeMap<u64, Link>, more_than: usize) -> bool {
    let mut held: Vec<(Caller, usize)> = Vec::new();
    let mut silent = Vec::new();
    for link in open.values() {
        let facts = link.facts();
        let Some(who) = facts.who.filter(|who| !who.is_a_window()) else {
            continue;
        };
        match held.iter_mut().find(|(one, _)| *one == who) {
            Some((_, many)) => *many += 1,
            None => held.push((who, 1)),
        }
        if facts.can_go(false) {
            silent.push((who, facts.moved, link));
        }
    }
    let many = |who| {
        let found = held.iter().find(|(one, _)| *one == who);
        found.map_or(0, |(_, many)| *many)
    };
    silent
        .into_iter()
        .map(|(who, moved, link)| (many(who), Reverse(moved), link))
        .filter(|(many, ..)| *many > more_than)
        .max_by_key(|(many, moved, _)| (*many, *moved))
        .is_some_and(|(.., link)| link.goes_if(|_| true))
}

impl Few {
    pub(crate) fn new(listener: TcpListener, patience: Patience) -> Few {
        Few {
            listener,
            patience,
            room: Arc::new(Semaphore::new(CONNECTIONS)),
            open: Arc::default(),
            count: 0,
        }
    }

    /// Waits for room for one more. Meanwhile whoever has said nothing with a
    /// good key yet makes way, the longest here first. A web page can open
    /// connections too, and would keep the agents out. Then comes an agent that holds more
    /// than its share. Then come the spare ones of our own windows: each window keeps some
    /// open, and many windows would keep the agents out too. At last comes whoever else
    /// holds the most. If something happens on all of them, it takes until one is silent
    /// or ends.
    async fn room(&self) -> Option<OwnedSemaphorePermit> {
        let since = Instant::now();
        loop {
            if let Ok(room) = Arc::clone(&self.room).try_acquire_owned() {
                return Some(room);
            }
            self.open.make_room(since.elapsed() > SILENT);
            let room = Arc::clone(&self.room).acquire_owned();
            if let Ok(room) = timeout(AGAIN, room).await {
                return room.ok();
            }
        }
    }
}

impl Listener for Few {
    type Io = Watched;
    type Addr = SocketAddr;

    async fn accept(&mut self) -> (Watched, SocketAddr) {
        let (stream, address) = Listener::accept(&mut self.listener).await;
        let room = self.room().await;
        self.count += 1;
        let link = Link(Arc::new(Shared {
            ends: stream.local_addr().ok().map(|here| (here, address)),
            ..Shared::default()
        }));
        self.open.all().insert(self.count, link.clone());
        let watched = Watched {
            stream,
            link,
            patience: self.patience,
            writing: false,
            ending: false,
            over: Box::pin(sleep(self.patience.silence)),
            _seat: Seat {
                open: Arc::clone(&self.open),
                number: self.count,
                _room: room,
            },
        };
        (watched, address)
    }

    fn local_addr(&self) -> io::Result<SocketAddr> {
        self.listener.local_addr()
    }
}

/// A place among the open connections, given back when the connection ends.
struct Seat {
    open: Arc<Open>,
    number: u64,
    _room: Option<OwnedSemaphorePermit>,
}

impl Drop for Seat {
    fn drop(&mut self) {
        self.open.all().remove(&self.number);
    }
}

/// What has to be known about a connection on both sides: where its bytes come
/// in, and where its requests are answered.
#[derive(Clone, Default)]
pub(crate) struct Link(Arc<Shared>);

#[derive(Default)]
struct Shared {
    ends: Option<(SocketAddr, SocketAddr)>,
    facts: Mutex<Facts>,
    /// Wakes whatever drives the connection.
    driver: AtomicWaker,
    /// Told when nobody waits for an answer any more.
    gone: Notify,
}

struct Facts {
    /// When it came. Later by as long as the server has worked on what it said.
    came: Instant,
    /// When something was last read or written.
    moved: Instant,
    /// When the server last found that nothing lay there, so that it had to wait. What
    /// comes in after that can lie there for a while before a slow server reads it. It stands
    /// still while the server works on what was said, and is then later by as long as that took,
    /// as `came` is.
    waited: Instant,
    /// Whose good key its last request with a key had, if that was a good one.
    who: Option<Caller>,
    /// How many answers it has had without a good key.
    strange: u32,
    /// It was told to make way for another one.
    told: bool,
    /// Since when a request is being read or answered.
    answering: Option<Instant>,
    /// Since when the server works on a request, so that the other end can only wait. That
    /// is over once there is an answer to take.
    working: Option<Instant>,
    /// That one takes as long as it takes: it follows the changes, or waits for the
    /// owner.
    takes_its_time: bool,
    /// The server stops, and that one is over.
    over: bool,
    /// Its wait had to end for a newer one of the same agent.
    waited_enough: bool,
}

impl Default for Facts {
    fn default() -> Self {
        let now = Instant::now();
        Facts {
            came: now,
            moved: now,
            waited: now,
            who: None,
            strange: 0,
            told: false,
            answering: None,
            working: None,
            takes_its_time: false,
            over: false,
            waited_enough: false,
        }
    }
}

impl Facts {
    /// Whether it can go when there is no room for another one. `unread` says that something
    /// lies there that the server hasn't read yet. Then it isn't the other end that is silent.
    fn can_go(&self, unread: bool) -> bool {
        let busy = self.answering.is_some() || unread || self.moved.elapsed() < SILENT;
        let waited = self.waited.saturating_duration_since(self.came);
        let is_young = waited < YOUNG && self.strange <= STRANGE;
        let spared = self.working.is_some() || (busy && is_young);
        if self.who.is_some() { !busy } else { !spared }
    }
}

impl Link {
    pub(crate) fn ends(&self) -> Option<(SocketAddr, SocketAddr)> {
        self.0.ends
    }

    fn facts(&self) -> MutexGuard<'_, Facts> {
        self.0.facts.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Notes whose good key a request had, or that its key was refused. Then nobody knows
    /// any more who is at the other end.
    pub(crate) fn is_from(&self, who: Option<Caller>) {
        self.facts().who = who;
    }

    /// Notes that the request that is being answered may take for ever. Whoever asked
    /// still has to take what comes.
    pub(crate) fn takes_its_time(&self) {
        self.facts().takes_its_time = true;
    }

    pub(crate) fn disconnected(&self) -> bool {
        let facts = self.facts();
        facts.working.is_none() || facts.over
    }

    /// Waits until nobody waits for the answer any more: the other end has hung up.
    pub(crate) async fn has_gone(&self) {
        let mut gone = pin!(self.0.gone.notified());
        gone.as_mut().enable();
        if self.facts().working.is_some() {
            gone.await;
        }
    }

    /// Notes that the answer that is on its way is the last one here. Whoever waits again
    /// comes in again, behind those who wait for room.
    pub(crate) fn waits_no_longer(&self) {
        self.facts().waited_enough = true;
    }

    pub(crate) fn has_waited_enough(&self) -> bool {
        self.facts().waited_enough
    }

    /// Ends the connection if its last answer waits for somebody to take it. Otherwise
    /// the answer comes to its end by itself.
    pub(crate) fn is_over(&self) {
        self.facts().over = true;
        self.0.driver.wake();
    }

    /// Notes that a request is being answered, for as long as what this gives
    /// back is there.
    pub(crate) fn answering(&self) -> Answering {
        self.facts().answering = Some(Instant::now());
        Answering(self.clone())
    }

    /// Notes that the server works on a request, for as long as what this gives back is
    /// there.
    pub(crate) fn working(&self) -> Working {
        self.facts().working = Some(Instant::now());
        Working(self.clone())
    }

    /// Tells the connection to go if it can and has shown no good key, and says whether
    /// it was told.
    fn makes_way(&self) -> bool {
        self.goes_if(|facts| facts.who.is_none())
    }

    /// The same for one that a window keeps open and doesn't use.
    fn is_spare(&self) -> bool {
        self.goes_if(|facts| facts.who.is_some_and(Caller::is_a_window))
    }

    fn goes_if(&self, right: impl Fn(&Facts) -> bool) -> bool {
        let mut facts = self.facts();
        // What lies there unread is looked for before it goes: see `goes_on`.
        if !right(&facts) || !facts.can_go(false) {
            return false;
        }
        facts.told = true;
        drop(facts);
        self.0.driver.wake();
        true
    }
}

impl Connected<IncomingStream<'_, Few>> for Link {
    fn connect_info(stream: IncomingStream<'_, Few>) -> Link {
        stream.io().link.clone()
    }
}

/// A request is being answered while this is there.
pub(crate) struct Answering(Link);

impl Drop for Answering {
    fn drop(&mut self) {
        let mut facts = self.0.facts();
        facts.answering = None;
        facts.takes_its_time = false;
    }
}

/// The server works on a request while this is there.
pub(crate) struct Working(Link);

impl Drop for Working {
    fn drop(&mut self) {
        let mut facts = self.0.facts();
        if facts.who.is_none() {
            facts.strange = facts.strange.saturating_add(1);
        }
        if let Some(since) = facts.working.take() {
            // Both, so that how long the server had waited before stays what it was.
            let took = since.elapsed();
            facts.came += took;
            facts.waited += took;
        }
        drop(facts);
        self.0.0.gone.notify_waiters();
    }
}

/// A connection that ends when it has been open for too long, or has to make
/// room.
pub(crate) struct Watched {
    stream: TcpStream,
    link: Link,
    patience: Patience,
    /// Since something last moved, something waits to be written that nobody takes.
    writing: bool,
    /// The other end has gone, or stopped sending.
    ending: bool,
    over: Pin<Box<Sleep>>,
    _seat: Seat,
}

impl Watched {
    /// Whether something lies there that the server hasn't read yet. This asks the system. The
    /// library that reads here says "nothing yet" until it has heard from the system that
    /// something came, and on a busy computer that can take longer than anybody may be silent.
    fn has_unread(&self) -> bool {
        let look = RecvFlags::PEEK | RecvFlags::DONTWAIT;
        matches!(recv(&self.stream, &mut [0_u8; 1], look), Ok((_, 1..)))
    }

    /// Passes on what came of trying to read or write, unless this connection has
    /// to end.
    fn watch<T>(
        &mut self,
        context: &mut Context,
        tried: Poll<io::Result<T>>,
        writing: bool,
    ) -> Poll<io::Result<T>> {
        if tried.is_ready() {
            self.link.facts().moved = Instant::now();
        } else if !writing && !self.has_unread() {
            let mut facts = self.link.facts();
            // While it works, it is the other end that waits.
            if facts.working.is_none() {
                facts.waited = Instant::now();
            }
        }
        self.writing = tried.is_pending() && (writing || self.writing);
        self.goes_on(context)?;
        tried
    }

    /// An error once this connection has to end. Until then whatever drives it is
    /// woken when that may be so. The time is counted from when something last
    /// moved: the library that reads and writes here doesn't ask again right
    /// after an answer, but only when something wakes it.
    fn goes_on(&mut self, context: &mut Context) -> io::Result<()> {
        self.link.0.driver.register(context.waker());
        let until = {
            let mut facts = self.link.facts();
            // Not if something has come in after all, whether or not it was read yet. Whoever
            // doesn't take their answers gets no further by sending more.
            if facts.told && facts.can_go(!self.writing && self.has_unread()) {
                return Err(ErrorKind::ConnectionAborted.into());
            }
            facts.told = false;
            if facts.over && self.writing {
                return Err(ErrorKind::ConnectionAborted.into());
            }
            let silent = facts.moved + self.patience.silence;
            match facts.answering {
                None => silent,
                Some(since) => {
                    // The other end has nothing to say while it waits. But it has
                    // to take what it asked for.
                    let longest = if facts.takes_its_time {
                        Instant::now() + FOR_EVER
                    } else {
                        since + self.patience.longest
                    };
                    if self.writing {
                        silent.min(longest)
                    } else {
                        longest
                    }
                }
            }
        };
        self.over.as_mut().reset(until);
        match self.over.as_mut().poll(context) {
            Poll::Ready(()) => Err(ErrorKind::TimedOut.into()),
            Poll::Pending => Ok(()),
        }
    }
}

impl AsyncRead for Watched {
    fn poll_read(
        mut self: Pin<&mut Self>,
        context: &mut Context,
        into: &mut ReadBuf,
    ) -> Poll<io::Result<()>> {
        let before = into.filled().len();
        let tried = Pin::new(&mut self.stream).poll_read(context, into);
        let ends = match &tried {
            Poll::Ready(Ok(())) => into.filled().len() == before,
            Poll::Ready(Err(_)) => true,
            Poll::Pending => false,
        };
        if ends && !self.ending {
            // Held back for one more round. The library drops a request when the
            // end comes right behind it, and nobody would have seen it.
            self.ending = true;
            context.waker().wake_by_ref();
            return Poll::Pending;
        }
        self.watch(context, tried, false)
    }
}

impl AsyncWrite for Watched {
    fn poll_write(
        mut self: Pin<&mut Self>,
        context: &mut Context,
        bytes: &[u8],
    ) -> Poll<io::Result<usize>> {
        let tried = Pin::new(&mut self.stream).poll_write(context, bytes);
        self.watch(context, tried, true)
    }

    fn poll_write_vectored(
        mut self: Pin<&mut Self>,
        context: &mut Context,
        pieces: &[io::IoSlice],
    ) -> Poll<io::Result<usize>> {
        let tried = Pin::new(&mut self.stream).poll_write_vectored(context, pieces);
        self.watch(context, tried, true)
    }

    fn is_write_vectored(&self) -> bool {
        self.stream.is_write_vectored()
    }

    fn poll_flush(mut self: Pin<&mut Self>, context: &mut Context) -> Poll<io::Result<()>> {
        // Nothing moves here, but this is asked in every round.
        self.goes_on(context)?;
        Pin::new(&mut self.stream).poll_flush(context)
    }

    fn poll_shutdown(mut self: Pin<&mut Self>, context: &mut Context) -> Poll<io::Result<()>> {
        Pin::new(&mut self.stream).poll_shutdown(context)
    }
}

#[cfg(test)]
#[path = "listen_tests.rs"]
mod listen_tests;
