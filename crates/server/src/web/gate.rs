//! One gate for each storage of the browser.

use std::collections::{BTreeMap, VecDeque};
use std::fmt;
use std::io;
use std::net::{IpAddr, SocketAddr, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use futures_util::future::BoxFuture;
use nix::ifaddrs::getifaddrs;
use nonlinear_core::{CoreError, new_key};
use rustix::process::{Resource, Rlimit, getrlimit, setrlimit};
use tokio::io::{AsyncReadExt, AsyncWriteExt, Interest};
use tokio::net::tcp::{ReadHalf, WriteHalf};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{Notify, OwnedSemaphorePermit, Semaphore, watch};
use tokio::task::{AbortHandle, JoinSet, spawn_blocking};
use tokio::time::{Instant, sleep, sleep_until, timeout};

use super::address::{Host, Network, Place, is_loopback, place};
use super::socks::{self, Says, Target};

// Every number here protects this Mac: its open files, its threads and its memory, which the
// database, the window and the agents need, too. None of them says what the owner may open, how much
// a page may load or how long it may stay.

/// How long somebody may take to show the word and to say where they want to go. WebKit does
/// both at once. Without it, a program that only holds the door would keep a page out.
const PATIENCE: Duration = Duration::from_secs(10);
/// So many can stand at the door of one gate: who hasn't shown the word, and who waits for a place.
/// Each holds an open file, and all doors share what the places leave over (`room`). The others stay
/// outside, where the Mac itself keeps them waiting.
const STRANGERS: usize = 64;
/// So many connections one gate carries at once, and so many all of them together. Each holds open
/// files. A page that wants more waits until one ends: nothing is refused or cut off.
const ONE_GATE: usize = 512;
const ALL_GATES: usize = 1536;
/// The most files that one connection holds: the page's side, and two addresses that are being called.
/// Later it is two.
const FILES_EACH: u64 = 1 + AT_ONCE as u64;
/// What this program may have open then, and what stays free for everything else.
const FILES: u64 = 6144;
const SPARE: u64 = 1024;
/// Once one side has ended, the other one may say nothing for so long. Then the place is free: a
/// website that never hangs up would hold it, and its files, for a page that left long ago. Whatever
/// still moves begins the time anew, and while the page takes its time to read, it isn't the website
/// that is silent. So no download is cut off.
const SILENCE: Duration = Duration::from_secs(30);
/// A website may leave what a page sends unread for so long, if nothing moves the other way either.
/// As long as our hands are full we can't hear that the page has left, so without an end such an
/// upload would hold its place for good. Two minutes are our own choice: a website that is busy with
/// the first part of a big upload may pause for a while, and a place may be away for a while.
const UNREAD: Duration = Duration::from_secs(120);
/// So many names are looked up at once. Each look-up holds a thread until the Mac gives up, and the
/// database works with threads from the same pool: a page full of dead names would keep everybody
/// waiting. The others wait for their turn.
const LOOK_UPS: usize = 64;
/// So many addresses of one name are looked at, and so many of them called at the same time. A name can
/// have hundreds, and each call holds an open file, each look a question to the database.
const ADDRESSES: usize = 8;
const AT_ONCE: usize = 2;
/// If one of several addresses doesn't answer, the next one is tried beside it after this long.
const NEXT: Duration = Duration::from_millis(250);
/// An address that stays silent for so long makes room for the next one. While none waits for its
/// turn, it has as long as the Mac gives it.
const MAKES_ROOM: Duration = Duration::from_secs(5);
/// How many reasons are kept in memory for the bar.
const REASONS: usize = 64;

/// The number of a storage: an agent's, a project's, a copy's, or that of one near address or one
/// ticked website.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct StoreId(pub [u8; 16]);

/// What a storage may reach. Whoever starts a gate has had the owner's yes for it. The web is open
/// to all three. Nonlinear's own ports are open to none.
#[derive(Clone)]
pub enum Allows {
    /// `near` is the tick "It may load from my own network". It opens the network, not this Mac.
    Web { near: bool },
    /// One address of this Mac or its network, and one port of it.
    Near { host: Host, port: u16 },
    /// An app under work: the ports of its own copy on this Mac, and the address that the owner typed.
    OwnApp {
        ports: Vec<u16>,
        typed: Option<(Host, u16)>,
    },
}

/// What the owner refused. It is asked for each connection, so it may look into the database.
pub trait Lists: Send + Sync + 'static {
    /// Whether this host stands under "Never open" for anybody who shares this storage. For each
    /// connection this is asked without a port, for what holds for the whole host, and with its port.
    /// Both are asked for the name that the page used and for the number that it leads to.
    fn never(&self, store: StoreId, host: &Host, port: Option<u16>) -> bool;
    /// The owner's choice "Go by the name", behind a proxy that takes only names.
    fn by_name(&self) -> bool;
}

/// Until the lists are there: nothing is refused by name, and nothing goes by a name alone.
pub struct NoLists;

impl Lists for NoLists {
    fn never(&self, _: StoreId, _: &Host, _: Option<u16>) -> bool {
        false
    }
    fn by_name(&self) -> bool {
        false
    }
}

/// One way out, as the Mac's own settings or a script in them name it.
#[derive(Clone, PartialEq, Eq)]
pub enum Through {
    Direct,
    Http { host: String, port: u16 },
    Socks { host: String, port: u16 },
}

/// Everything that lies outside of the gate. `TheMac` is the real one.
pub trait Outside: Send + Sync + 'static {
    /// The addresses of a name, each with this port.
    fn look_up(&self, name: String, port: u16) -> BoxFuture<'static, io::Result<Vec<SocketAddr>>>;
    /// The addresses of this Mac as they are now.
    fn networks(&self) -> io::Result<Vec<Network>>;
    /// Connects to just this address, and looks up nothing.
    fn connect(&self, to: SocketAddr) -> BoxFuture<'static, io::Result<TcpStream>>;
    /// Which ways the Mac's proxy settings name for an address, in their order. None if they don't say:
    /// then nothing goes out, because going past a proxy isn't ours to decide.
    fn ways(&self, url: String) -> BoxFuture<'static, Vec<Through>>;
}

/// Asks the Mac's own settings for a proxy. That needs calls that this crate may not make, so the
/// app brings it along. A script can decide it, so it may take a while.
pub type Ways = Arc<dyn Fn(&str) -> Vec<Through> + Send + Sync>;

pub struct TheMac {
    ways: Ways,
    look_ups: Arc<Semaphore>,
}

impl TheMac {
    pub fn new(ways: Ways) -> TheMac {
        let look_ups = Arc::new(Semaphore::new(LOOK_UPS));
        TheMac { ways, look_ups }
    }

    /// In a thread of its own. It keeps its place until it is really done, also if nobody waits for
    /// it any more.
    fn in_turn<T: Send + 'static>(
        &self,
        work: impl FnOnce() -> T + Send + 'static,
    ) -> BoxFuture<'static, Option<T>> {
        let line = Arc::clone(&self.look_ups);
        Box::pin(async move {
            let place = place_in(&line).await?;
            let done = spawn_blocking(move || {
                let _place = place;
                work()
            });
            done.await.ok()
        })
    }
}

impl Outside for TheMac {
    fn look_up(&self, name: String, port: u16) -> BoxFuture<'static, io::Result<Vec<SocketAddr>>> {
        let asked = self.in_turn(move || Ok((name, port).to_socket_addrs()?.collect()));
        Box::pin(async move {
            asked
                .await
                .unwrap_or_else(|| Err(io::ErrorKind::Other.into()))
        })
    }

    fn networks(&self) -> io::Result<Vec<Network>> {
        let all = getifaddrs().map_err(io::Error::from)?;
        Ok(all
            .filter_map(|one| {
                let mine = ip_of(one.address?)?;
                let bits = match one.netmask.and_then(ip_of) {
                    Some(IpAddr::V4(mask)) => u32::from(mask).leading_ones(),
                    Some(IpAddr::V6(mask)) => u128::from(mask).leading_ones(),
                    // Then it is only known to be this Mac's own.
                    None if mine.is_ipv4() => 32,
                    None => 128,
                };
                let bits = u8::try_from(bits).unwrap_or(128);
                Some(Network { mine, bits })
            })
            .collect())
    }

    fn connect(&self, to: SocketAddr) -> BoxFuture<'static, io::Result<TcpStream>> {
        Box::pin(TcpStream::connect(to))
    }

    fn ways(&self, url: String) -> BoxFuture<'static, Vec<Through>> {
        let ways = Arc::clone(&self.ways);
        let asked = self.in_turn(move || ways(&url));
        Box::pin(async move { asked.await.unwrap_or_default() })
    }
}

fn ip_of(at: nix::sys::socket::SockaddrStorage) -> Option<IpAddr> {
    let four = at.as_sockaddr_in().map(|at| at.ip().into());
    four.or_else(|| at.as_sockaddr_in6().map(|at| at.ip().into()))
}

/// The ports of this Mac at which Nonlinear itself listens. No gate leads to one.
#[derive(Default)]
pub struct Ours(Mutex<BTreeMap<u16, usize>>);

/// A port is ours as long as this is there.
pub struct Held {
    ours: Arc<Ours>,
    port: u16,
}

impl Ours {
    pub fn hold(self: &Arc<Ours>, port: u16) -> Held {
        *lock(&self.0).entry(port).or_default() += 1;
        let ours = Arc::clone(self);
        Held { ours, port }
    }

    fn has(&self, port: u16) -> bool {
        lock(&self.0).contains_key(&port)
    }
}

impl Drop for Held {
    fn drop(&mut self) {
        let mut all = lock(&self.ours.0);
        if let Some(many) = all.get_mut(&self.port) {
            *many -= 1;
            if *many == 0 {
                all.remove(&self.port);
            }
        }
    }
}

fn lock<T>(of: &Mutex<T>) -> MutexGuard<'_, T> {
    of.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Why a page didn't get somewhere, for the bar above it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WhyNot {
    NeverOpen,
    /// One of Nonlinear's own ports.
    Nonlinear,
    OnThisMac,
    InYourNetwork,
    /// Where a cloud hands out its own sign-ins.
    Cloud,
    /// The address belongs to nobody.
    Nowhere,
    NoSuchName,
    /// It may be a name that only the proxy knows. "Go by the name" would try it.
    NoSuchNameBehindAProxy,
    /// It may take only names. "Go by the name" would try it.
    ProxyRefused,
    /// It wants a name and a password, and the gate has none to give yet. Its name wouldn't help.
    ProxyWantsASignIn,
    NoAnswer,
    /// The Mac didn't say which addresses are its own, or which way leads out.
    CantTell,
}

impl WhyNot {
    fn answer(self) -> u8 {
        match self {
            WhyNot::NoSuchName | WhyNot::NoSuchNameBehindAProxy => socks::NO_SUCH_HOST,
            WhyNot::NoAnswer => socks::REFUSED,
            WhyNot::ProxyRefused | WhyNot::ProxyWantsASignIn | WhyNot::CantTell => socks::FAILED,
            _ => socks::NOT_ALLOWED,
        }
    }
}

/// Where a storage of the browser finds its gate.
#[derive(Clone)]
pub struct GateAt {
    /// On `127.0.0.1`.
    pub port: u16,
    /// Goes with the name `USER`.
    pub word: String,
}

impl fmt::Debug for GateAt {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "GateAt({})", self.port)
    }
}

/// How long a gate waits for somebody. Only tests, which can't wait that long, have others.
#[derive(Clone, Copy)]
pub struct Times {
    pub patience: Duration,
    pub silence: Duration,
    pub unread: Duration,
}

impl Default for Times {
    fn default() -> Times {
        Times {
            patience: PATIENCE,
            silence: SILENCE,
            unread: UNREAD,
        }
    }
}

/// All gates of this program, and what they share.
pub struct Gates {
    ours: Arc<Ours>,
    outside: Arc<dyn Outside>,
    places: Arc<Semaphore>,
    doors: Arc<Semaphore>,
    /// How many of those at all doors can stand at one of them.
    one_door: usize,
    times: Times,
}

impl Gates {
    pub fn new(ours: Arc<Ours>, outside: Arc<dyn Outside>) -> Arc<Gates> {
        Gates::with_times(ours, outside, Times::default())
    }

    pub fn with_times(ours: Arc<Ours>, outside: Arc<dyn Outside>, times: Times) -> Arc<Gates> {
        let (places, doors) = room();
        Arc::new(Gates {
            ours,
            outside,
            places: Arc::new(Semaphore::new(places)),
            doors: Arc::new(Semaphore::new(doors)),
            // So one full door never shuts all the others, however few there are.
            one_door: STRANGERS.min(doors / 2).max(1),
            times,
        })
    }

    /// The gate is there until what this gives back is dropped. Then all its connections end.
    pub async fn start(
        &self,
        store: StoreId,
        allows: Allows,
        lists: Arc<dyn Lists>,
    ) -> Result<Gate, CoreError> {
        let word = new_key("")?;
        let bound = async {
            let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
            let port = listener.local_addr()?.port();
            io::Result::Ok((listener, port))
        };
        let (listener, port) = bound.await.map_err(|why| {
            CoreError::Internal(format!(
                "The browser couldn’t get a port on this Mac. Close some apps, then try again. \
                 Details: {why}"
            ))
        })?;
        let inner = Arc::new(Inner {
            store,
            allows,
            lists,
            ours: Arc::clone(&self.ours),
            outside: Arc::clone(&self.outside),
            reasons: Mutex::default(),
        });
        let (again, signs) = watch::channel(());
        let door = Door {
            word: word.clone(),
            times: self.times,
            strangers: Arc::new(Semaphore::new(self.one_door)),
            all_doors: Arc::clone(&self.doors),
            here: Arc::new(Semaphore::new(ONE_GATE)),
            all: Arc::clone(&self.places),
            signs,
            inner: Arc::clone(&inner),
        };
        let held = self.ours.hold(port);
        tokio::spawn(stand(listener, door, held));
        Ok(Gate {
            at: GateAt { port, word },
            inner,
            again,
        })
    }
}

/// How many connections all gates can carry, and how many can stand at all doors. A Mac gives a
/// program 256 open files at first, and a single page can need that many. So this asks for more, as a
/// program may. If it gets none, both are fewer, and what is spare for the rest of Nonlinear stays.
fn room() -> (usize, usize) {
    let now = getrlimit(Resource::Nofile);
    let most = now.maximum.unwrap_or(u64::MAX).min(FILES);
    let mut files = now.current.unwrap_or(u64::MAX);
    if files < most {
        let more = Rlimit {
            current: Some(most),
            maximum: now.maximum,
        };
        if setrlimit(Resource::Nofile, more).is_ok() {
            files = most;
        }
    }
    let ours = files.min(FILES) - SPARE.min(files / 2);
    // Nine parts of ten for the places. The doors get what is left.
    let places = (ours / 10 * 9 / FILES_EACH).min(ALL_GATES as u64);
    let doors = ours - places * FILES_EACH;
    let many = |one| usize::try_from(one).unwrap_or(1).max(1);
    (many(places), many(doors))
}

pub struct Gate {
    at: GateAt,
    inner: Arc<Inner>,
    /// Each sign has the open connections look again. When it goes, they end.
    again: watch::Sender<()>,
}

impl fmt::Debug for Gate {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Gate({})", self.at.port)
    }
}

impl Gate {
    pub fn at(&self) -> &GateAt {
        &self.at
    }

    /// Call it after the owner refused something: whoever is connected to that is cut off now.
    pub fn look_again(&self) {
        self.again.send_replace(());
    }

    /// Why this host wasn't reached the last time. Kept in memory, for the newest few.
    pub fn why(&self, host: &Host, port: u16) -> Option<WhyNot> {
        let reasons = lock(&self.inner.reasons);
        let found = reasons
            .iter()
            .rev()
            .find(|(one, at, _)| one == host && *at == port);
        found.map(|(.., why)| *why)
    }
}

/// What each connection at one gate needs.
#[derive(Clone)]
struct Door {
    word: String,
    times: Times,
    strangers: Arc<Semaphore>,
    all_doors: Arc<Semaphore>,
    here: Arc<Semaphore>,
    all: Arc<Semaphore>,
    signs: watch::Receiver<()>,
    inner: Arc<Inner>,
}

/// Waits for a place. These are never closed, so there is always one in the end.
async fn place_in(line: &Arc<Semaphore>) -> Option<OwnedSemaphorePermit> {
    Arc::clone(line).acquire_owned().await.ok()
}

async fn stand(listener: TcpListener, door: Door, held: Held) {
    let mut signs = door.signs.clone();
    let let_in = async {
        loop {
            let Some(place) = place_in(&door.strangers).await else {
                return;
            };
            match listener.accept().await {
                Ok((stream, _)) => {
                    // Only once somebody is there: a door where nobody stands takes nothing from others.
                    let of_all = place_in(&door.all_doors).await;
                    tokio::spawn(serve(stream, door.clone(), (place, of_all)));
                }
                // Too many files are open, for one. It gets better when somebody leaves.
                Err(_) => sleep(Duration::from_millis(50)).await,
            }
        }
    };
    tokio::select! {
        () = let_in => {}
        () = ended(&mut signs) => {}
    }
    drop((listener, held));
}

/// Waits until the gate itself is gone.
async fn ended(signs: &mut watch::Receiver<()>) {
    while signs.changed().await.is_ok() {}
}

/// Waits until whoever asked has hung up. They say nothing before they have their answer, and if
/// they do all the same, it stays for the website. Then the end stands behind their words, where
/// only the system sees it, so it is asked every now and then.
async fn hung_up(client: &TcpStream) {
    if let Ok(1..) = client.peek(&mut [0]).await {
        while let Ok(now) = client.ready(Interest::READABLE).await
            && !now.is_read_closed()
        {
            sleep(NEXT).await;
        }
    }
}

/// A place at this door, and one of those at all doors.
type AtTheDoor = (OwnedSemaphorePermit, Option<OwnedSemaphorePermit>);

async fn serve(mut client: TcpStream, door: Door, stranger: AtTheDoor) {
    let mut signs = door.signs.clone();
    // Its own ear: a refusal that comes while the far computer is being called isn't missed.
    let mut again = door.signs.clone();
    let heard = tokio::select! {
        heard = timeout(door.times.patience, socks::hear(&mut client, &door.word)) => heard,
        () = ended(&mut signs) => return,
    };
    let Ok(Ok((host, port))) = heard else {
        return;
    };
    let found = async {
        let places = (place_in(&door.here).await, place_in(&door.all).await);
        // Only now: whoever waits for a place still stands at the door.
        drop(stranger);
        (door.inner.reach(&host, port).await, places)
    };
    // While a far computer takes its time, the page can have left long ago.
    let (reached, _places) = tokio::select! {
        found = found => found,
        () = hung_up(&client) => return,
        () = ended(&mut signs) => return,
    };
    let (mut far, at) = match reached {
        Ok(far) => far,
        Err(why) => {
            door.inner.keep(host, port, why);
            // If the page has gone meanwhile, nobody misses the answer.
            let _ = socks::answer(&mut client, why.answer()).await;
            let _ = client.shutdown().await;
            return;
        }
    };
    if socks::answer(&mut client, socks::WORKED).await.is_err() {
        return;
    }
    // How either of them ends, both have heard it from the other one. There is nobody to tell.
    let carried = carry(&mut client, &mut far, door.times);
    tokio::pin!(carried);
    loop {
        // A sign comes first, also one from before the answer. While the list is asked, nothing is
        // carried, so what was refused gets not one more byte.
        tokio::select! {
            biased;
            sign = again.changed() => {
                if sign.is_err() || door.inner.never_now(&host, port, at).await {
                    return;
                }
            }
            () = &mut carried => return,
        }
    }
}

/// What one connection is doing.
struct Moves {
    /// When something last moved, either way.
    last: Mutex<Instant>,
    /// The page has something to read, and hasn't yet.
    page_reads: AtomicBool,
    one_ended: Notify,
}

impl Moves {
    fn now(&self) {
        *lock(&self.last) = Instant::now();
    }

    fn have_stopped_for(&self, time: Duration) -> bool {
        *lock(&self.last) + time <= Instant::now()
    }

    /// Waits until nothing has moved for this long.
    async fn stop_for(&self, time: Duration) {
        while !self.have_stopped_for(time) {
            let until = *lock(&self.last) + time;
            sleep_until(until).await;
        }
    }
}

/// Carries both ways until both sides have ended or one of them breaks off. It also ends if one side
/// has ended and the other is silent, or if the website leaves unread what the page sends.
async fn carry(client: &mut TcpStream, far: &mut TcpStream, times: Times) {
    let (from_client, to_client) = client.split();
    let (from_far, to_far) = far.split();
    let moves = &Moves {
        last: Mutex::new(Instant::now()),
        page_reads: AtomicBool::new(false),
        one_ended: Notify::new(),
    };
    let both = async {
        tokio::try_join!(
            pour(from_client, to_far, moves, Some(times.unread)),
            pour(from_far, to_client, moves, None),
        )
    };
    let silent = async {
        moves.one_ended.notified().await;
        loop {
            moves.stop_for(times.silence).await;
            // The time once more, and after that question: the page may have read on just now.
            if !moves.page_reads.load(Ordering::Acquire) && moves.have_stopped_for(times.silence) {
                return;
            }
            sleep(times.silence).await;
        }
    };
    tokio::select! {
        _ = both => {}
        () = silent => {}
    }
}

/// One of the two ways. To the website, a write has an end, `unread`. The page has all the time it
/// wants. An error ends both ways: whoever is gone for good takes nothing more.
async fn pour(
    mut from: ReadHalf<'_>,
    mut to: WriteHalf<'_>,
    moves: &Moves,
    unread: Option<Duration>,
) -> io::Result<()> {
    let mut room = vec![0; 8 * 1024];
    loop {
        let many = from.read(&mut room).await?;
        moves.now();
        if many == 0 {
            break;
        }
        let write = to.write_all(&room[..many]);
        match unread {
            Some(time) => {
                tokio::select! {
                    done = write => done?,
                    () = moves.stop_for(time) => return Err(io::ErrorKind::TimedOut.into()),
                }
                moves.now();
            }
            None => {
                moves.page_reads.store(true, Ordering::Relaxed);
                write.await?;
                // In this order, or the silence could seem to be older than it is.
                moves.now();
                moves.page_reads.store(false, Ordering::Release);
            }
        }
    }
    moves.one_ended.notify_one();
    to.shutdown().await
}

struct Inner {
    store: StoreId,
    allows: Allows,
    lists: Arc<dyn Lists>,
    ours: Arc<Ours>,
    outside: Arc<dyn Outside>,
    reasons: Mutex<VecDeque<(Host, u16, WhyNot)>>,
}

/// A connection, and the address that we know it leads to.
type Reached = (TcpStream, Option<SocketAddr>);

/// The first few addresses of a name, the two kinds in turn: in a network where one kind leads
/// nowhere, the other one still has its try.
fn first_few(found: Vec<SocketAddr>) -> Vec<SocketAddr> {
    let (mut older, mut newer) = (0, 0);
    let mut turns: Vec<(usize, SocketAddr)> = found
        .into_iter()
        .map(|at| {
            let turn = if at.is_ipv4() { &mut older } else { &mut newer };
            *turn += 1;
            (*turn, at)
        })
        .collect();
    turns.sort_by_key(|(turn, _)| *turn);
    turns
        .into_iter()
        .take(ADDRESSES)
        .map(|(_, at)| at)
        .collect()
}

impl Inner {
    fn keep(&self, host: Host, port: u16, why: WhyNot) {
        let mut reasons = lock(&self.reasons);
        reasons.retain(|(one, at, _)| (one, *at) != (&host, port));
        if reasons.len() == REASONS {
            reasons.pop_front();
        }
        reasons.push_back((host, port, why));
    }

    /// Asks the owner's list, without the port and with it. It may look into the database, so it has
    /// a thread of its own. If it can't answer, that counts as no.
    async fn never(&self, host: &Host, port: u16) -> bool {
        let (lists, store, host) = (Arc::clone(&self.lists), self.store, host.clone());
        let asked = spawn_blocking(move || {
            lists.never(store, &host, None) || lists.never(store, &host, Some(port))
        });
        asked.await.unwrap_or(true)
    }

    async fn never_now(&self, host: &Host, port: u16, at: Option<SocketAddr>) -> bool {
        if self.never(host, port).await {
            return true;
        }
        match at {
            Some(at) => self.look_at(host, port, at).await.is_err(),
            None => false,
        }
    }

    /// Looks at an address, right before it is called, and says where it stands. On the web it counts
    /// alone. At home the name that led there has to be allowed, too.
    async fn look_at(&self, host: &Host, port: u16, at: SocketAddr) -> Result<Place, WhyNot> {
        let networks = self.outside.networks().map_err(|_| WhyNot::CantTell)?;
        let place = place(at.ip(), &networks);
        if place == Place::ThisMac && self.ours.has(port) {
            return Err(WhyNot::Nonlinear);
        }
        // What the page itself wrote was asked for already.
        let number = Host::ip(at.ip());
        if *host != number && self.never(&number, port).await {
            return Err(WhyNot::NeverOpen);
        }
        // Else a network could show a website under such a name first, and an app of this Mac later.
        if host.is_localhost() && !is_loopback(at.ip()) {
            return Err(WhyNot::NoSuchName);
        }
        match place {
            Place::Web => Ok(place),
            Place::Cloud => Err(WhyNot::Cloud),
            Place::Nowhere => Err(WhyNot::Nowhere),
            Place::Near if matches!(self.allows, Allows::Web { near: true }) => Ok(place),
            Place::Near | Place::ThisMac if self.is_named(host, port, at.ip(), place) => Ok(place),
            Place::Near => Err(WhyNot::InYourNetwork),
            Place::ThisMac => Err(WhyNot::OnThisMac),
        }
    }

    /// Whether the owner allowed just this host and this port. That an allowed address stands behind a
    /// name isn't enough: a page keeps its rights when its name begins to lead somewhere else, so a
    /// stranger's page would become one of the app that the owner allowed.
    fn is_named(&self, host: &Host, port: u16, ip: IpAddr, place: Place) -> bool {
        // A number leads only to itself, and these names only to this Mac.
        let is_sure = match host {
            Host::Ip(_) => true,
            Host::Name(_) => host.is_localhost() && is_loopback(ip),
        };
        let named = match &self.allows {
            Allows::Web { .. } => return false,
            Allows::Near { host, port } => Some((host, *port)),
            Allows::OwnApp { ports, typed } => {
                if ports.contains(&port) && is_sure && is_loopback(ip) {
                    return true;
                }
                typed.as_ref().map(|(host, port)| (host, *port))
            }
        };
        named.is_some_and(|(allowed, at)| {
            at == port
                && match allowed {
                    Host::Ip(_) => is_sure && *allowed == Host::ip(ip),
                    Host::Name(_) if allowed.is_localhost() => is_sure && is_loopback(ip),
                    // Whoever answers for a name in the network could say that it is this Mac.
                    Host::Name(_) => allowed == host && place == Place::Near,
                }
        })
    }

    async fn reach(self: &Arc<Self>, host: &Host, port: u16) -> Result<Reached, WhyNot> {
        if self.never(host, port).await {
            return Err(WhyNot::NeverOpen);
        }
        let ways = self.ways(host, port).await;
        let proxied = ways.iter().any(|way| *way != Through::Direct);
        let found = match host {
            Host::Ip(ip) => vec![SocketAddr::new(*ip, port)],
            Host::Name(name) => {
                let found = self.outside.look_up(name.clone(), port).await;
                found.unwrap_or_default()
            }
        };
        if found.is_empty() {
            return match host {
                Host::Name(name) if proxied && !host.is_of_home() => {
                    if !self.lists.by_name() {
                        return Err(WhyNot::NoSuchNameBehindAProxy);
                    }
                    self.by_proxies(&ways, Target::Name(name, port)).await
                }
                _ => Err(WhyNot::NoSuchName),
            };
        }
        let (mut here, mut good, mut why) = (Vec::new(), Vec::new(), None);
        for at in first_few(found.clone()) {
            match self.look_at(host, port, at).await {
                Ok(Place::ThisMac) => here.push(at),
                Ok(_) => good.push(at),
                Err(one) => why = why.or(Some(one)),
            }
        }
        // Whatever else the name leads to: for a proxy, "this Mac" would be the proxy itself.
        if !here.is_empty() {
            return self.direct(host, port, here).await;
        }
        if let Some(why) = why.filter(|_| good.is_empty()) {
            return Err(why);
        }
        if ways.is_empty() {
            return Err(WhyNot::CantTell);
        }
        let mut last = WhyNot::NoAnswer;
        for way in &ways {
            let reached = match way {
                Through::Direct => self.direct(host, port, good.clone()).await,
                _ => self.by_proxy(way, host, &good, &found).await,
            };
            match reached {
                // Only a way that doesn't answer leads on to the next one.
                Err(WhyNot::NoAnswer) => {}
                Err(why) => last = why,
                reached => return reached,
            }
            if last != WhyNot::NoAnswer {
                break;
            }
        }
        Err(last)
    }

    async fn ways(&self, host: &Host, port: u16) -> Vec<Through> {
        let name = match host {
            Host::Name(name) => name.clone(),
            Host::Ip(IpAddr::V6(six)) => format!("[{six}]"),
            Host::Ip(ip) => ip.to_string(),
        };
        let url = match port {
            443 => format!("https://{name}/"),
            80 => format!("http://{name}/"),
            _ => format!("http://{name}:{port}/"),
        };
        self.outside.ways(url).await
    }

    /// Calls these addresses, never more than two at the same time, the next one a moment after the
    /// one before. The first that answers counts. Each is looked at once more right before it is called.
    async fn direct(
        self: &Arc<Self>,
        host: &Host,
        port: u16,
        all: Vec<SocketAddr>,
    ) -> Result<Reached, WhyNot> {
        let (mut waiting, mut calls) = (all.into_iter(), JoinSet::new());
        // Those that are being called, the oldest one first.
        let mut since: VecDeque<(AbortHandle, Instant)> = VecDeque::new();
        let mut why = WhyNot::NoAnswer;
        loop {
            if calls.len() < AT_ONCE
                && let Some(at) = waiting.next()
            {
                let (inner, host) = (Arc::clone(self), host.clone());
                let call = calls.spawn(async move {
                    inner.look_at(&host, port, at).await?;
                    let called = inner.outside.connect(at).await;
                    called
                        .map(|far| (far, Some(at)))
                        .map_err(|_| WhyNot::NoAnswer)
                });
                since.push_back((call, Instant::now()));
            }
            since.retain(|(call, _)| !call.is_finished());
            let is_full = calls.len() == AT_ONCE;
            let next = match since.front() {
                Some((_, begun)) if is_full => *begun + MAKES_ROOM,
                _ => Instant::now() + NEXT,
            };
            tokio::select! {
                call = calls.join_next() => match call {
                    Some(Ok(Ok(reached))) => return Ok(reached),
                    Some(Ok(Err(one))) => why = one,
                    Some(Err(_)) => {}
                    None => return Err(why),
                },
                () = sleep_until(next), if waiting.len() > 0 => {
                    if is_full && let Some((oldest, _)) = since.pop_front() {
                        oldest.abort();
                    }
                }
            }
        }
    }

    /// Asks one proxy for an address that we looked at. Only if it refuses, and the owner chose that,
    /// it gets the name. Then it can take any address of it, so each has to be a website's.
    async fn by_proxy(
        &self,
        way: &Through,
        host: &Host,
        good: &[SocketAddr],
        found: &[SocketAddr],
    ) -> Result<Reached, WhyNot> {
        // Once is enough, whatever becomes of the addresses after that one.
        let mut has_refused = false;
        for at in good {
            match self.ask_proxy(way, Target::Number(*at)).await {
                Ok(far) => return Ok((far, Some(*at))),
                Err(WhyNot::ProxyRefused) => has_refused = true,
                Err(WhyNot::NoAnswer) => {}
                // Anything else is the same for each address, and for the name.
                Err(why) => return Err(why),
            }
        }
        if !has_refused {
            return Err(WhyNot::NoAnswer);
        }
        let last = WhyNot::ProxyRefused;
        let (Host::Name(name), Some(first)) = (host, good.first()) else {
            return Err(last);
        };
        if host.is_of_home() || !self.lists.by_name() {
            return Err(last);
        }
        let port = first.port();
        for at in found {
            // What is in the network was allowed by its address. A name could lead elsewhere there.
            if self.look_at(host, port, *at).await? != Place::Web {
                return Err(last);
            }
        }
        let far = self.ask_proxy(way, Target::Name(name, port)).await?;
        Ok((far, None))
    }

    async fn by_proxies(&self, ways: &[Through], target: Target<'_>) -> Result<Reached, WhyNot> {
        let mut last = WhyNot::NoAnswer;
        for way in ways.iter().filter(|way| **way != Through::Direct) {
            match self.ask_proxy(way, target).await {
                Ok(far) => return Ok((far, None)),
                Err(WhyNot::NoAnswer) => {}
                Err(why) => {
                    last = why;
                    break;
                }
            }
        }
        Err(last)
    }

    /// The proxy itself is the owner's own setting, so it may stand anywhere, except at our own ports:
    /// a gate that leads to a gate would never end. All that goes to a proxy goes through here, so here
    /// is the last look at what it is asked for.
    async fn ask_proxy(&self, way: &Through, target: Target<'_>) -> Result<TcpStream, WhyNot> {
        let (Through::Http { host, port } | Through::Socks { host, port }) = way else {
            return Err(WhyNot::NoAnswer);
        };
        let at = match Host::name(host) {
            Host::Ip(ip) => vec![SocketAddr::new(ip, *port)],
            Host::Name(name) => {
                let found = self.outside.look_up(name, *port).await;
                found.unwrap_or_default()
            }
        };
        let networks = self.outside.networks().map_err(|_| WhyNot::CantTell)?;
        match target {
            // The proxy can stand on this Mac, and only it knows where the name leads.
            Target::Name(_, port) if self.ours.has(port) => return Err(WhyNot::Nonlinear),
            Target::Number(to) if place(to.ip(), &networks) == Place::ThisMac => {
                return Err(WhyNot::OnThisMac);
            }
            _ => {}
        }
        let mut last = WhyNot::NoAnswer;
        for at in at {
            if self.ours.has(*port) && place(at.ip(), &networks) == Place::ThisMac {
                return Err(WhyNot::Nonlinear);
            }
            let Ok(mut proxy) = self.outside.connect(at).await else {
                continue;
            };
            let asked = match way {
                Through::Socks { .. } => socks::ask_socks(&mut proxy, target).await,
                _ => socks::ask_http(&mut proxy, target).await,
            };
            match asked {
                Ok(Says::Yes) => return Ok(proxy),
                Ok(Says::No) => return Err(WhyNot::ProxyRefused),
                Ok(Says::SignIn) => return Err(WhyNot::ProxyWantsASignIn),
                // It broke off or made no sense, so the same proxy may do better at its next address.
                // If none does: some hang up on a number instead of saying no.
                Err(_) => last = WhyNot::ProxyRefused,
            }
        }
        Err(last)
    }
}
