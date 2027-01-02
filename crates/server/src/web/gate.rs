//! One gate for each storage of the browser.

use std::collections::{BTreeMap, VecDeque};
use std::fmt;
use std::io;
use std::net::{IpAddr, SocketAddr, ToSocketAddrs};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use futures_util::future::BoxFuture;
use nix::ifaddrs::getifaddrs;
use nonlinear_core::{CoreError, new_key};
use rustix::process::{Resource, Rlimit, getrlimit, setrlimit};
use tokio::io::{AsyncWriteExt, copy_bidirectional};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{OwnedSemaphorePermit, Semaphore, watch};
use tokio::task::{JoinSet, spawn_blocking};
use tokio::time::{sleep, timeout};

use super::address::{Host, Network, Place, place};
use super::socks::{self, Target};

/// How long somebody may take to show the word and to say where they want to go. WebKit does
/// both at once. Without it, a program that only holds the door would keep a page out.
const PATIENCE: Duration = Duration::from_secs(10);
/// So many can stand at one gate without having shown the word.
const STRANGERS: usize = 64;
/// So many connections one gate carries at once, and so many all of them together. Each needs two
/// open files, and the database, the window and the agents need some, too. A page that wants more
/// waits until one ends: nothing is refused or cut off.
const ONE_GATE: usize = 512;
const ALL_GATES: usize = 1536;
/// What this program may have open then, and what stays free for everything else.
const FILES: u64 = 4096;
const SPARE: u64 = 1024;
/// So many names are looked up at once. Each look-up holds a thread until the Mac gives up, and the
/// database works with threads from the same pool: a page full of dead names would keep everybody
/// waiting. The others wait for their turn.
const LOOK_UPS: usize = 64;
/// If one of several addresses doesn't answer, the next one is tried beside it after this long.
const NEXT: Duration = Duration::from_millis(250);
/// How many reasons are kept for the bar.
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
    /// Whether this host stands under "Never open" for anybody who shares this storage. The port is
    /// there for an address of this Mac or its network.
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
    NoAnswer,
    /// The Mac didn't say which addresses are its own, or which way leads out.
    CantTell,
}

impl WhyNot {
    fn answer(self) -> u8 {
        match self {
            WhyNot::NoSuchName | WhyNot::NoSuchNameBehindAProxy => socks::NO_SUCH_HOST,
            WhyNot::NoAnswer => socks::REFUSED,
            WhyNot::ProxyRefused | WhyNot::CantTell => socks::FAILED,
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

/// All gates of this program, and what they share.
pub struct Gates {
    ours: Arc<Ours>,
    outside: Arc<dyn Outside>,
    room: Arc<Semaphore>,
    patience: Duration,
}

impl Gates {
    pub fn new(ours: Arc<Ours>, outside: Arc<dyn Outside>) -> Arc<Gates> {
        Gates::with_patience(ours, outside, PATIENCE)
    }

    /// For tests, which can't wait that long.
    pub fn with_patience(
        ours: Arc<Ours>,
        outside: Arc<dyn Outside>,
        patience: Duration,
    ) -> Arc<Gates> {
        let room = Arc::new(Semaphore::new(room()));
        Arc::new(Gates {
            ours,
            outside,
            room,
            patience,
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
            patience: self.patience,
            strangers: Arc::new(Semaphore::new(STRANGERS)),
            here: Arc::new(Semaphore::new(ONE_GATE)),
            all: Arc::clone(&self.room),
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

/// How many connections all gates can carry. A Mac gives a program 256 open files at first, and a
/// single page can need that many. So this asks for more, as a program may.
fn room() -> usize {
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
    let spare = SPARE.min(files / 2);
    let pairs = usize::try_from((files - spare) / 2).unwrap_or(ALL_GATES);
    pairs.min(ALL_GATES)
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
    patience: Duration,
    strangers: Arc<Semaphore>,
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
                    tokio::spawn(serve(stream, door.clone(), place));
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
/// they do all the same, it stays for the website.
async fn hung_up(client: &TcpStream) {
    if let Ok(1..) = client.peek(&mut [0]).await {
        std::future::pending::<()>().await;
    }
}

async fn serve(mut client: TcpStream, door: Door, stranger: OwnedSemaphorePermit) {
    let mut signs = door.signs.clone();
    // Its own ear: a refusal that comes while the far computer is being called isn't missed.
    let mut again = door.signs.clone();
    let heard = tokio::select! {
        heard = timeout(door.patience, socks::hear(&mut client, &door.word)) => heard,
        () = ended(&mut signs) => return,
    };
    drop(stranger);
    let Ok(Ok((host, port))) = heard else {
        return;
    };
    let found = async {
        let places = (place_in(&door.here).await, place_in(&door.all).await);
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
    let refused = async {
        while again.changed().await.is_ok() {
            if door.inner.never_now(&host, port, at).await {
                return;
            }
        }
    };
    // How either of them ends, both have heard it from the other one. There is nobody to tell.
    tokio::select! {
        _ = copy_bidirectional(&mut client, &mut far) => {}
        () = refused => {}
    }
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

impl Inner {
    fn keep(&self, host: Host, port: u16, why: WhyNot) {
        let mut reasons = lock(&self.reasons);
        reasons.retain(|(one, at, _)| (one, *at) != (&host, port));
        if reasons.len() == REASONS {
            reasons.pop_front();
        }
        reasons.push_back((host, port, why));
    }

    /// Asks the owner's list. It may look into the database, so it has a thread of its own. If it
    /// can't answer, that counts as no.
    async fn never(&self, host: Host, port: Option<u16>) -> bool {
        let (lists, store) = (Arc::clone(&self.lists), self.store);
        let asked = spawn_blocking(move || lists.never(store, &host, port));
        asked.await.unwrap_or(true)
    }

    async fn never_now(&self, host: &Host, port: u16, at: Option<SocketAddr>) -> bool {
        if self.never(host.clone(), None).await {
            return true;
        }
        match at {
            Some(at) => self.look_at(host, port, at).await.is_err(),
            None => false,
        }
    }

    /// Looks at an address, right before it is called. What counts is the address itself, whatever
    /// name led there.
    async fn look_at(&self, host: &Host, port: u16, at: SocketAddr) -> Result<(), WhyNot> {
        let networks = self.outside.networks().map_err(|_| WhyNot::CantTell)?;
        let place = place(at.ip(), &networks);
        if place == Place::ThisMac && self.ours.has(port) {
            return Err(WhyNot::Nonlinear);
        }
        let number = Host::ip(at.ip());
        let in_sight = matches!(place, Place::ThisMac | Place::Near).then_some(port);
        // By its name the host was asked for already.
        let is_new = *host != number || in_sight.is_some();
        if is_new && self.never(number.clone(), in_sight).await {
            return Err(WhyNot::NeverOpen);
        }
        match place {
            Place::Web => Ok(()),
            Place::Cloud => Err(WhyNot::Cloud),
            Place::Nowhere => Err(WhyNot::Nowhere),
            Place::Near if matches!(self.allows, Allows::Web { near: true }) => Ok(()),
            Place::Near | Place::ThisMac if self.is_named(host, port, at.ip(), place) => Ok(()),
            Place::Near => Err(WhyNot::InYourNetwork),
            Place::ThisMac => Err(WhyNot::OnThisMac),
        }
    }

    /// Whether the owner allowed just this address and this port.
    fn is_named(&self, host: &Host, port: u16, ip: IpAddr, place: Place) -> bool {
        let named = match &self.allows {
            Allows::Web { .. } => return false,
            Allows::Near { host, port } => Some((host, *port)),
            Allows::OwnApp { ports, typed } => {
                if ports.contains(&port) && ip.is_loopback() {
                    return true;
                }
                typed.as_ref().map(|(host, port)| (host, *port))
            }
        };
        named.is_some_and(|(allowed, at)| {
            at == port
                && match allowed {
                    Host::Ip(_) => *allowed == Host::ip(ip),
                    Host::Name(_) if allowed.is_localhost() => ip.is_loopback(),
                    // Whoever answers for a name in the network could say that it is this Mac.
                    Host::Name(_) => allowed == host && place == Place::Near,
                }
        })
    }

    async fn reach(self: &Arc<Self>, host: &Host, port: u16) -> Result<Reached, WhyNot> {
        if self.never(host.clone(), None).await {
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
        let (mut good, mut why) = (Vec::new(), None);
        for at in found {
            match self.look_at(host, port, at).await {
                Ok(()) => good.push(at),
                Err(one) => why = why.or(Some(one)),
            }
        }
        if let Some(why) = why.filter(|_| good.is_empty()) {
            return Err(why);
        }
        // For a proxy, "this Mac" would be the proxy itself.
        let here = good.iter().all(|at| at.ip().is_loopback());
        if here {
            return self.direct(host, port, good).await;
        }
        if ways.is_empty() {
            return Err(WhyNot::CantTell);
        }
        let mut last = WhyNot::NoAnswer;
        for way in &ways {
            let reached = match way {
                Through::Direct => self.direct(host, port, good.clone()).await,
                _ => self.by_proxy(way, host, &good).await,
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

    /// Calls each of these addresses, the next one a moment after the one before. The first that
    /// answers counts. Each is looked at once more right before it is called.
    async fn direct(
        self: &Arc<Self>,
        host: &Host,
        port: u16,
        all: Vec<SocketAddr>,
    ) -> Result<Reached, WhyNot> {
        let mut calls = JoinSet::new();
        for (turn, at) in (0..).zip(all) {
            let (inner, host) = (Arc::clone(self), host.clone());
            calls.spawn(async move {
                sleep(NEXT * turn).await;
                inner.look_at(&host, port, at).await?;
                let called = inner.outside.connect(at).await;
                called
                    .map(|far| (far, Some(at)))
                    .map_err(|_| WhyNot::NoAnswer)
            });
        }
        let mut why = WhyNot::NoAnswer;
        while let Some(call) = calls.join_next().await {
            match call {
                Ok(Ok(reached)) => return Ok(reached),
                Ok(Err(one)) => why = one,
                Err(_) => {}
            }
        }
        Err(why)
    }

    /// Asks one proxy for an address that we looked at. Only if it refuses, and the owner chose that,
    /// it gets the name.
    async fn by_proxy(
        &self,
        way: &Through,
        host: &Host,
        good: &[SocketAddr],
    ) -> Result<Reached, WhyNot> {
        let mut last = WhyNot::NoAnswer;
        for at in good {
            match self.ask_proxy(way, Target::Number(*at)).await {
                Ok(far) => return Ok((far, Some(*at))),
                Err(why) => last = why,
            }
        }
        let (Host::Name(name), Some(first), true) = (host, good.first(), last != WhyNot::NoAnswer)
        else {
            return Err(last);
        };
        // What is in the network was allowed by its address. A name could lead somewhere else there.
        let networks = self.outside.networks().map_err(|_| WhyNot::CantTell)?;
        let is_web = place(first.ip(), &networks) == Place::Web;
        if !is_web || host.is_of_home() || !self.lists.by_name() {
            return Err(last);
        }
        let far = self
            .ask_proxy(way, Target::Name(name, first.port()))
            .await?;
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
    /// a gate that leads to a gate would never end.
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
            return match asked {
                Ok(true) => Ok(proxy),
                _ => Err(WhyNot::ProxyRefused),
            };
        }
        Err(WhyNot::NoAnswer)
    }
}
