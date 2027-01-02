//! The gate of the browser, against real servers on this Mac. Nothing here asks the internet: where
//! a test needs a website, `Elsewhere` says that a public address is one of our own servers, and
//! writes down every address that the gate really wanted to connect to.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::{HashMap, VecDeque};
use std::io;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use futures_util::future::BoxFuture;
use futures_util::{SinkExt, StreamExt};
use nonlinear_server::web::{
    Allows, CLOUDS, Gate, GateAt, Gates, Host, Lists, Network, NoLists, Ours, Outside, StoreId,
    TheMac, Through, Times, USER, WhyNot,
};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::Message;

const A: StoreId = StoreId([1; 16]);
const B: StoreId = StoreId([2; 16]);
/// Public, and nobody is asked there: `Elsewhere` has our own servers stand at them.
const SITE: &str = "45.67.89.10";
const OTHER: &str = "45.67.89.11";
/// A device in the same network, and this Mac's own address in it.
const PRINTER: &str = "192.168.7.20";
const SELF: &str = "192.168.7.5";

fn ip(text: &str) -> IpAddr {
    text.parse().unwrap()
}

// ---- Servers ----

/// Answers each request with its name, and counts the connections.
struct Site {
    port: u16,
    seen: Arc<AtomicUsize>,
}

impl Site {
    async fn start(name: &'static str) -> Site {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let seen = Arc::new(AtomicUsize::new(0));
        let count = Arc::clone(&seen);
        tokio::spawn(async move {
            while let Ok((mut stream, _)) = listener.accept().await {
                count.fetch_add(1, Ordering::SeqCst);
                tokio::spawn(async move {
                    let mut room = [0; 4096];
                    while let Ok(1..) = stream.read(&mut room).await {
                        if stream.write_all(name.as_bytes()).await.is_err() {
                            break;
                        }
                    }
                });
            }
        });
        Site { port, seen }
    }

    fn seen(&self) -> usize {
        self.seen.load(Ordering::SeqCst)
    }
}

/// A proxy as a company has it. It writes down what it was asked for.
struct Proxy {
    port: u16,
    asked: Arc<Mutex<Vec<String>>>,
}

impl Proxy {
    /// `to` is the server that it leads to, whatever it is asked for.
    async fn start(socks: bool, only_names: bool, to: u16) -> Proxy {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let asked: Arc<Mutex<Vec<String>>> = Arc::default();
        let notes = Arc::clone(&asked);
        tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                let notes = Arc::clone(&notes);
                tokio::spawn(async move {
                    let _ = if socks {
                        by_socks(stream, &notes, only_names, to).await
                    } else {
                        by_connect(stream, &notes, only_names, to).await
                    };
                });
            }
        });
        Proxy { port, asked }
    }

    fn asked(&self) -> Vec<String> {
        self.asked.lock().unwrap().clone()
    }

    fn http(&self) -> Through {
        Through::Http {
            host: "127.0.0.1".into(),
            port: self.port,
        }
    }

    fn socks(&self) -> Through {
        Through::Socks {
            host: "127.0.0.1".into(),
            port: self.port,
        }
    }
}

fn is_number(target: &str) -> bool {
    target.parse::<SocketAddr>().is_ok()
}

async fn by_connect(
    mut stream: TcpStream,
    notes: &Mutex<Vec<String>>,
    only_names: bool,
    to: u16,
) -> io::Result<()> {
    let mut head = Vec::new();
    while !head.ends_with(b"\r\n\r\n") {
        head.push(stream.read_u8().await?);
    }
    let head = String::from_utf8(head).unwrap();
    let target = head.split(' ').nth(1).unwrap().to_owned();
    assert!(head.starts_with("CONNECT "), "{head}");
    notes.lock().unwrap().push(target.clone());
    if only_names && is_number(&target) {
        return stream
            .write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n")
            .await;
    }
    stream
        .write_all(b"HTTP/1.1 200 OK\r\nX-Why: none\r\n\r\n")
        .await?;
    join(stream, to).await
}

async fn by_socks(
    mut stream: TcpStream,
    notes: &Mutex<Vec<String>>,
    only_names: bool,
    to: u16,
) -> io::Result<()> {
    let mut begins = [0; 3];
    stream.read_exact(&mut begins).await?;
    assert_eq!(begins, [5, 1, 0]);
    stream.write_all(&[5, 0]).await?;
    let mut four = [0; 4];
    stream.read_exact(&mut four).await?;
    let host = match four[3] {
        1 => Ipv4Addr::from(stream.read_u32().await?).to_string(),
        3 => {
            let mut name = vec![0; stream.read_u8().await?.into()];
            stream.read_exact(&mut name).await?;
            String::from_utf8(name).unwrap()
        }
        other => panic!("{other}"),
    };
    let target = format!("{host}:{}", stream.read_u16().await?);
    notes.lock().unwrap().push(target.clone());
    let refused = only_names && is_number(&target);
    let answer = [5, if refused { 2 } else { 0 }, 0, 1, 0, 0, 0, 0, 0, 0];
    stream.write_all(&answer).await?;
    if refused {
        Ok(())
    } else {
        join(stream, to).await
    }
}

async fn join(mut stream: TcpStream, to: u16) -> io::Result<()> {
    let mut server = TcpStream::connect(("127.0.0.1", to)).await?;
    tokio::io::copy_bidirectional(&mut stream, &mut server).await?;
    Ok(())
}

// ---- What is outside of this Mac, as a test says ----

type Script = Box<dyn Fn(&str) -> Vec<Through> + Send + Sync>;

struct Elsewhere {
    /// What a name leads to, one answer for each time that it is asked. The last one stays.
    names: Mutex<HashMap<String, VecDeque<Vec<IpAddr>>>>,
    /// Which of our servers stands at an address and port.
    at: Mutex<HashMap<SocketAddr, u16>>,
    /// Where the gate wanted to connect.
    went: Mutex<Vec<SocketAddr>>,
    looked_up: Mutex<Vec<String>>,
    script: Mutex<Script>,
}

impl Elsewhere {
    fn new() -> Arc<Elsewhere> {
        Arc::new(Elsewhere {
            names: Mutex::default(),
            at: Mutex::default(),
            went: Mutex::default(),
            looked_up: Mutex::default(),
            script: Mutex::new(Box::new(|_| vec![Through::Direct])),
        })
    }

    fn name(&self, name: &str, answers: &[&[&str]]) {
        let answers = answers
            .iter()
            .map(|all| all.iter().map(|one| ip(one)).collect());
        self.names
            .lock()
            .unwrap()
            .insert(name.into(), answers.collect());
    }

    fn stands(&self, address: &str, port: u16, site: &Site) {
        let at = SocketAddr::new(ip(address), port);
        self.at.lock().unwrap().insert(at, site.port);
    }

    fn proxy(&self, script: impl Fn(&str) -> Vec<Through> + Send + Sync + 'static) {
        *self.script.lock().unwrap() = Box::new(script);
    }

    fn went(&self) -> Vec<SocketAddr> {
        self.went.lock().unwrap().clone()
    }
}

impl Outside for Elsewhere {
    fn look_up(&self, name: String, port: u16) -> BoxFuture<'static, io::Result<Vec<SocketAddr>>> {
        self.looked_up.lock().unwrap().push(name.clone());
        let mut names = self.names.lock().unwrap();
        let found = names
            .get_mut(&name)
            .and_then(|answers| match answers.len() {
                0 | 1 => answers.front().cloned(),
                _ => answers.pop_front(),
            });
        Box::pin(async move {
            let found = found.ok_or(io::ErrorKind::NotFound)?;
            Ok(found
                .into_iter()
                .map(|ip| SocketAddr::new(ip, port))
                .collect())
        })
    }

    fn networks(&self) -> io::Result<Vec<Network>> {
        Ok(vec![
            Network {
                mine: ip("127.0.0.1"),
                bits: 8,
            },
            Network {
                mine: ip(SELF),
                bits: 24,
            },
            Network {
                mine: ip("2a01:db9:1:2::5"),
                bits: 64,
            },
        ])
    }

    fn connect(&self, to: SocketAddr) -> BoxFuture<'static, io::Result<TcpStream>> {
        self.went.lock().unwrap().push(to);
        let server = self.at.lock().unwrap().get(&to).copied();
        Box::pin(async move {
            match server {
                Some(port) => TcpStream::connect(("127.0.0.1", port)).await,
                // Only what is on this Mac is really called.
                None if to.ip().is_loopback() => TcpStream::connect(to).await,
                None => Err(io::ErrorKind::ConnectionRefused.into()),
            }
        })
    }

    fn ways(&self, url: String) -> BoxFuture<'static, Vec<Through>> {
        let ways = (self.script.lock().unwrap())(&url);
        Box::pin(async move { ways })
    }
}

/// What the owner refused, for each storage by those who share it.
#[derive(Default)]
struct Refuses {
    sharers: HashMap<StoreId, Vec<&'static str>>,
    never: Mutex<Vec<(&'static str, Host, Option<u16>)>>,
    by_name: bool,
    asked: Mutex<Vec<(StoreId, Host, Option<u16>)>>,
}

impl Lists for Refuses {
    fn never(&self, store: StoreId, host: &Host, port: Option<u16>) -> bool {
        self.asked.lock().unwrap().push((store, host.clone(), port));
        let sharers = self.sharers.get(&store).cloned().unwrap_or_default();
        self.never.lock().unwrap().iter().any(|(who, never, at)| {
            sharers.contains(who) && never == host && (at.is_none() || *at == port)
        })
    }
    fn by_name(&self) -> bool {
        self.by_name
    }
}

fn refuses(never: Vec<(&'static str, Host, Option<u16>)>) -> Arc<Refuses> {
    Arc::new(Refuses {
        sharers: HashMap::from([(A, vec!["agent-a"]), (B, vec!["agent-a", "agent-b"])]),
        never: Mutex::new(never),
        ..Refuses::default()
    })
}

fn by_name() -> Arc<Refuses> {
    Arc::new(Refuses {
        by_name: true,
        ..Refuses::default()
    })
}

// ---- Whoever asks the gate, as WebKit does ----

async fn knock(at: &GateAt) -> TcpStream {
    TcpStream::connect(("127.0.0.1", at.port)).await.unwrap()
}

/// Shows the name and the word. `Err` is the gate's answer, or 255 if it only hung up.
async fn show(stream: &mut TcpStream, user: &str, word: &str) -> Result<(), u8> {
    stream.write_all(&[5, 2, 0, 2]).await.map_err(|_| 255)?;
    let mut two = [0; 2];
    stream.read_exact(&mut two).await.map_err(|_| 255)?;
    if two != [5, 2] {
        return Err(two[1]);
    }
    let mut words = vec![1, u8::try_from(user.len()).unwrap()];
    words.extend(user.as_bytes());
    words.push(u8::try_from(word.len()).unwrap());
    words.extend(word.as_bytes());
    stream.write_all(&words).await.map_err(|_| 255)?;
    stream.read_exact(&mut two).await.map_err(|_| 255)?;
    if two == [1, 0] { Ok(()) } else { Err(two[1]) }
}

async fn ask(at: &GateAt, host: &str, port: u16) -> Result<TcpStream, u8> {
    let mut stream = knock(at).await;
    show(&mut stream, USER, &at.word).await?;
    let mut words = vec![5, 1, 0];
    match host.trim_matches(['[', ']']).parse::<IpAddr>() {
        Ok(IpAddr::V4(four)) => {
            words.push(1);
            words.extend(four.octets());
        }
        Ok(IpAddr::V6(six)) => {
            words.push(4);
            words.extend(six.octets());
        }
        Err(_) => {
            words.extend([3, u8::try_from(host.len()).unwrap()]);
            words.extend(host.as_bytes());
        }
    }
    words.extend(port.to_be_bytes());
    stream.write_all(&words).await.map_err(|_| 255)?;
    let mut answer = [0; 10];
    let read = timeout(Duration::from_secs(20), stream.read_exact(&mut answer)).await;
    read.expect("an answer in time").map_err(|_| 255)?;
    if answer[1] == 0 {
        Ok(stream)
    } else {
        Err(answer[1])
    }
}

/// What a server says through the gate.
async fn get(at: &GateAt, host: &str, port: u16) -> Result<String, u8> {
    let mut stream = ask(at, host, port).await?;
    stream.write_all(b"hello").await.map_err(|_| 255)?;
    let mut room = [0; 64];
    let many = stream.read(&mut room).await.map_err(|_| 255)?;
    Ok(String::from_utf8_lossy(&room[..many]).into_owned())
}

fn all(outside: &Arc<Elsewhere>) -> Arc<Gates> {
    Gates::new(
        Arc::new(Ours::default()),
        Arc::clone(outside) as Arc<dyn Outside>,
    )
}

async fn gate(outside: &Arc<Elsewhere>, allows: Allows) -> Gate {
    all(outside)
        .start(A, allows, Arc::new(NoLists))
        .await
        .unwrap()
}

/// With a second of silence, and of leaving something unread, instead of the real times.
fn short(outside: &Arc<Elsewhere>) -> Arc<Gates> {
    Gates::with_times(
        Arc::new(Ours::default()),
        Arc::clone(outside) as Arc<dyn Outside>,
        Times {
            silence: Duration::from_secs(1),
            unread: Duration::from_secs(1),
            ..Times::default()
        },
    )
}

const WEB: Allows = Allows::Web { near: false };
const REFUSED: u8 = 2;

// ---- The tests ----

#[tokio::test]
async fn a_host_under_never_open_gets_nothing_whoever_asks() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    outside.name("bad.example", &[&[SITE]]);
    outside.name("good.example", &[&[OTHER]]);
    outside.stands(SITE, 443, &site);
    outside.stands(OTHER, 443, &site);
    let gates = all(&outside);
    let lists = refuses(vec![
        ("agent-a", Host::name("bad.example"), None),
        ("agent-a", Host::Ip(ip("45.67.89.12")), None),
    ]);
    outside.name("by-number.example", &[&["45.67.89.12"]]);
    for allows in [
        WEB,
        Allows::Web { near: true },
        Allows::Near {
            host: Host::name("bad.example"),
            port: 443,
        },
        Allows::OwnApp {
            ports: vec![443],
            typed: Some((Host::name("bad.example"), 443)),
        },
    ] {
        let gate = gates.start(A, allows, lists.clone()).await.unwrap();
        // However it is written, and also if only its number is on the list.
        for host in [
            "bad.example",
            "BAD.example",
            "bad.example.",
            "by-number.example",
        ] {
            assert_eq!(get(gate.at(), host, 443).await, Err(REFUSED), "{host}");
            assert_eq!(gate.why(&Host::name(host), 443), Some(WhyNot::NeverOpen));
        }
        assert_eq!(get(gate.at(), "good.example", 443).await.unwrap(), "site");
    }
    assert!(outside.went().iter().all(|at| at.ip() == ip(OTHER)));

    // A stricter choice holds at once, also for a connection that is open.
    let gate = gates.start(A, WEB, lists.clone()).await.unwrap();
    let mut open = ask(gate.at(), "good.example", 443).await.unwrap();
    lists
        .never
        .lock()
        .unwrap()
        .push(("agent-a", Host::name("good.example"), None));
    gate.look_again();
    let read = timeout(Duration::from_secs(5), open.read(&mut [0; 8]))
        .await
        .unwrap();
    assert!(matches!(read, Ok(0) | Err(_)), "{read:?}");
}

#[tokio::test]
async fn a_public_name_that_leads_home_isnt_followed() {
    let outside = Elsewhere::new();
    let gate = gate(&outside, WEB).await;
    for home in [
        "127.0.0.1",
        "0.0.0.0",
        "::1",
        "::",
        SELF,
        PRINTER,
        "10.0.0.1",
        "172.16.9.9",
        "100.64.0.1",
        "169.254.7.7",
        "fe80::1",
        "fd12::1",
        "::ffff:192.168.7.20",
        "::ffff:127.0.0.1",
        "::127.0.0.1",
        // This Mac's own public address, and another device in the same network.
        "2a01:db9:1:2::5",
        "2a01:db9:1:2::77",
        // The older kind inside the newer one.
        "64:ff9b::7f00:1",
        "64:ff9b::c0a8:714",
        "2002:7f00:1::",
        "2001:0:1::1",
        "224.0.0.1",
        "255.255.255.255",
        "240.0.0.1",
        "ff02::1",
        // Only for examples.
        "2001:db8::1",
        "3fff::1",
    ] {
        outside.name("home.example", &[&[home]]);
        assert_eq!(
            get(gate.at(), "home.example", 80).await,
            Err(REFUSED),
            "{home}"
        );
    }
    assert_eq!(outside.went(), [], "nothing was even tried");

    // One that leads home and out is only followed out.
    let site = Site::start("site").await;
    outside.stands(SITE, 80, &site);
    outside.name("both.example", &[&["127.0.0.1", SITE, PRINTER]]);
    assert_eq!(get(gate.at(), "both.example", 80).await.unwrap(), "site");
    assert_eq!(outside.went(), [SocketAddr::new(ip(SITE), 80)]);
    // Where a network has only the newer kind, a website's older address comes inside one.
    outside.stands("64:ff9b::2d43:590a", 80, &site);
    outside.name("new.example", &[&["64:ff9b::2d43:590a"]]);
    assert_eq!(get(gate.at(), "new.example", 80).await.unwrap(), "site");
}

#[tokio::test]
async fn a_name_that_changes_its_address_reaches_only_the_first() {
    let outside = Elsewhere::new();
    let (site, home) = (Site::start("site").await, Site::start("home").await);
    outside.stands(SITE, home.port, &site);
    outside.name("turns.example", &[&[SITE], &["127.0.0.1"]]);
    let gate = gate(&outside, WEB).await;
    // One connection looks the name up once and goes to just what it looked at.
    assert_eq!(
        get(gate.at(), "turns.example", home.port).await.unwrap(),
        "site"
    );
    assert_eq!(outside.looked_up.lock().unwrap().len(), 1);
    // The next one looks anew, and is refused.
    assert_eq!(
        get(gate.at(), "turns.example", home.port).await,
        Err(REFUSED)
    );
    assert_eq!(home.seen(), 0);
}

/// With the Mac's own look-up, and its own addresses.
#[tokio::test]
async fn every_way_to_write_this_mac_counts_as_this_mac() {
    let home = Site::start("home").await;
    let mac = Arc::new(TheMac::new(Arc::new(|_: &str| vec![Through::Direct])));
    let gates = Gates::new(Arc::new(Ours::default()), mac.clone());
    let gate = gates
        .start(A, Allows::Web { near: true }, Arc::new(NoLists))
        .await
        .unwrap();
    let mut ways: Vec<String> = [
        "127.0.0.1",
        "127.1",
        "127.0.1",
        "2130706433",
        "0x7f.1",
        "0x7f000001",
        "0177.0.0.1",
        "127.0.0.1.",
        "127.9.9.9",
        "[::1]",
        "[::ffff:127.0.0.1]",
        "[::127.0.0.1]",
        "0.0.0.0",
        "0",
        "[::]",
        "localhost",
        "localhost.",
        "LocalHost",
    ]
    .map(str::to_owned)
    .into();
    let networks = mac.networks().unwrap();
    assert!(
        networks.iter().any(|one| one.mine.is_loopback()),
        "{networks:?}"
    );
    ways.extend(networks.iter().map(|one| one.mine.to_string()));
    for way in &ways {
        assert_eq!(get(gate.at(), way, home.port).await, Err(REFUSED), "{way}");
    }
    assert_eq!(home.seen(), 0);
}

#[tokio::test]
async fn a_gate_for_the_web_reaches_nothing_of_this_mac_or_its_network() {
    let outside = Elsewhere::new();
    let home = Site::start("home").await;
    outside.stands(PRINTER, 80, &home);
    outside.name("printer.local", &[&[PRINTER]]);
    let gate = gate(&outside, WEB).await;
    for (host, port) in [
        ("127.0.0.1", home.port),
        ("localhost", home.port),
        ("app.localhost", home.port),
        (PRINTER, 80),
        ("printer.local", 80),
        (SELF, home.port),
    ] {
        outside.name("app.localhost", &[&["127.0.0.1"]]);
        outside.name("localhost", &[&["127.0.0.1"]]);
        assert_eq!(get(gate.at(), host, port).await, Err(REFUSED), "{host}");
    }
    assert_eq!(outside.went(), []);
    assert_eq!(home.seen(), 0);
}

#[tokio::test]
async fn a_yes_to_one_port_of_this_mac_opens_no_other() {
    let outside = Elsewhere::new();
    let (one, two) = (Site::start("one").await, Site::start("two").await);
    outside.name("localhost", &[&["127.0.0.1"]]);
    let gate = gate(
        &outside,
        Allows::Near {
            host: Host::Ip(ip("127.0.0.1")),
            port: one.port,
        },
    )
    .await;
    assert_eq!(get(gate.at(), "127.0.0.1", one.port).await.unwrap(), "one");
    assert_eq!(get(gate.at(), "localhost", one.port).await.unwrap(), "one");
    assert_eq!(get(gate.at(), "127.0.0.1", two.port).await, Err(REFUSED));
    assert_eq!(get(gate.at(), SELF, one.port).await, Err(REFUSED));
    assert_eq!(two.seen(), 0);
}

#[tokio::test]
async fn no_gate_of_any_kind_reaches_nonlinear() {
    let outside = Elsewhere::new();
    let server = Site::start("nonlinear").await;
    outside.name("localhost", &[&["127.0.0.1"]]);
    outside.name("home.example", &[&["127.0.0.1"]]);
    let ours = Arc::new(Ours::default());
    let held = ours.hold(server.port);
    let gates = Gates::new(Arc::clone(&ours), Arc::clone(&outside) as Arc<dyn Outside>);
    let first = gates.start(B, WEB, Arc::new(NoLists)).await.unwrap();
    // Its own ports and those of the other gates, too.
    for port in [server.port, first.at().port] {
        for allows in [
            WEB,
            Allows::Web { near: true },
            Allows::Near {
                host: Host::Ip(ip("127.0.0.1")),
                port,
            },
            Allows::Near {
                host: Host::name("localhost"),
                port,
            },
            Allows::OwnApp {
                ports: vec![port],
                typed: Some((Host::name("localhost"), port)),
            },
        ] {
            let gate = gates.start(A, allows, Arc::new(NoLists)).await.unwrap();
            for host in ["127.0.0.1", "localhost", "home.example", SELF, "[::1]"] {
                assert_eq!(get(gate.at(), host, port).await, Err(REFUSED), "{host}");
            }
            let own = gate.at().port;
            assert_eq!(get(gate.at(), "127.0.0.1", own).await, Err(REFUSED));
        }
    }
    assert_eq!((server.seen(), outside.went()), (0, vec![]));
    // A port that Nonlinear gave back is an ordinary one again.
    drop(held);
    let allows = Allows::Near {
        host: Host::Ip(ip("127.0.0.1")),
        port: server.port,
    };
    let gate = gates.start(A, allows, Arc::new(NoLists)).await.unwrap();
    assert!(get(gate.at(), "127.0.0.1", server.port).await.is_ok());
}

#[tokio::test]
async fn a_name_that_leads_to_an_allowed_near_address_reaches_that_one_and_no_other() {
    let outside = Elsewhere::new();
    let (printer, other, site) = (
        Site::start("printer").await,
        Site::start("other").await,
        Site::start("site").await,
    );
    outside.stands(PRINTER, 80, &printer);
    outside.stands(PRINTER, 81, &other);
    outside.stands("192.168.7.21", 80, &other);
    outside.stands(SITE, 80, &site);
    outside.name("printer.local", &[&[PRINTER]]);
    outside.name("neighbor.local", &[&["192.168.7.21"]]);
    outside.name("good.example", &[&[SITE]]);
    let by_number = gate(
        &outside,
        Allows::Near {
            host: Host::Ip(ip(PRINTER)),
            port: 80,
        },
    )
    .await;
    assert_eq!(get(by_number.at(), PRINTER, 80).await.unwrap(), "printer");
    assert_eq!(get(by_number.at(), PRINTER, 81).await, Err(REFUSED));
    // The owner said yes to the number. Whatever name leads there is another one.
    assert_eq!(get(by_number.at(), "printer.local", 80).await, Err(REFUSED));
    assert_eq!(
        get(by_number.at(), "neighbor.local", 80).await,
        Err(REFUSED)
    );
    assert_eq!(
        get(by_number.at(), "good.example", 80).await.unwrap(),
        "site"
    );

    let called = gate(
        &outside,
        Allows::Near {
            host: Host::name("printer.local"),
            port: 80,
        },
    )
    .await;
    assert_eq!(
        get(called.at(), "printer.local", 80).await.unwrap(),
        "printer"
    );
    assert_eq!(get(called.at(), "neighbor.local", 80).await, Err(REFUSED));
    // Somebody in the network says that the printer is this Mac.
    outside.name("printer.local", &[&["127.0.0.1"]]);
    assert_eq!(get(called.at(), "printer.local", 80).await, Err(REFUSED));
    assert_eq!(other.seen(), 0);
}

#[tokio::test]
async fn with_the_tick_a_websites_own_gate_reaches_the_network() {
    let outside = Elsewhere::new();
    let (printer, home) = (Site::start("printer").await, Site::start("home").await);
    outside.stands(PRINTER, 80, &printer);
    outside.stands("2a01:db9:1:2::77", 80, &printer);
    outside.name("printer.local", &[&[PRINTER]]);
    outside.name("nas.example", &[&["2a01:db9:1:2::77"]]);
    outside.name("home.example", &[&["127.0.0.1"]]);
    outside.name("self.local", &[&[SELF]]);
    let gate = gate(&outside, Allows::Web { near: true }).await;
    assert_eq!(
        get(gate.at(), "printer.local", 80).await.unwrap(),
        "printer"
    );
    assert_eq!(get(gate.at(), "nas.example", 80).await.unwrap(), "printer");
    // The network, and not this Mac. Nor where clouds hand out their own sign-ins.
    for host in ["home.example", "self.local", "127.0.0.1"] {
        assert_eq!(
            get(gate.at(), host, home.port).await,
            Err(REFUSED),
            "{host}"
        );
    }
    for cloud in CLOUDS {
        outside.name("cloud.example", &[&[cloud]]);
        for host in [cloud, "cloud.example"] {
            assert_eq!(get(gate.at(), host, 80).await, Err(REFUSED), "{cloud}");
            let why = gate.why(&Host::name(host), 80);
            assert_eq!(why, Some(WhyNot::Cloud), "{cloud}");
        }
    }
    assert_eq!(home.seen(), 0);
}

#[tokio::test]
async fn never_open_is_asked_for_each_storage_and_the_strictest_of_its_sharers_counts() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    outside.stands(SITE, 443, &site);
    outside.stands(PRINTER, 80, &site);
    outside.name("site.example", &[&[SITE]]);
    outside.name("printer.local", &[&[PRINTER]]);
    let gates = all(&outside);
    // Only agent-b refused these. Storage A is agent-a's alone, and B belongs to both.
    let lists = refuses(vec![
        ("agent-b", Host::name("site.example"), None),
        ("agent-b", Host::Ip(ip(PRINTER)), Some(80)),
    ]);
    let near = || Allows::Web { near: true };
    let alone = gates.start(A, near(), lists.clone()).await.unwrap();
    let shared = gates.start(B, near(), lists.clone()).await.unwrap();
    assert!(get(alone.at(), "site.example", 443).await.is_ok());
    assert!(get(alone.at(), "printer.local", 80).await.is_ok());
    assert_eq!(get(shared.at(), "site.example", 443).await, Err(REFUSED));
    assert_eq!(get(shared.at(), "printer.local", 80).await, Err(REFUSED));
    // Each is asked for without a port and with it, by its name and by its number.
    let asked = lists.asked.lock().unwrap();
    for (host, port) in [
        (Host::name("site.example"), 443),
        (Host::Ip(ip(SITE)), 443),
        (Host::name("printer.local"), 80),
        (Host::Ip(ip(PRINTER)), 80),
    ] {
        for port in [None, Some(port)] {
            assert!(asked.contains(&(A, host.clone(), port)), "{asked:?}");
        }
    }
}

#[tokio::test]
async fn an_app_reaches_its_own_ports_the_typed_address_and_the_web_but_nothing_under_never_open_and_never_ours()
 {
    let outside = Elsewhere::new();
    let (app, helper, typed, other, ours) = (
        Site::start("app").await,
        Site::start("helper").await,
        Site::start("typed").await,
        Site::start("other").await,
        Site::start("ours").await,
    );
    outside.name("localhost", &[&["127.0.0.1"]]);
    outside.name("site.example", &[&[SITE]]);
    outside.name("bad.example", &[&[SITE]]);
    outside.stands(SITE, 443, &other);
    outside.stands(PRINTER, 8080, &typed);
    let held = Arc::new(Ours::default());
    let _held = held.hold(ours.port);
    let gates = Gates::new(Arc::clone(&held), Arc::clone(&outside) as Arc<dyn Outside>);
    let allows = Allows::OwnApp {
        ports: vec![app.port, helper.port, ours.port],
        typed: Some((Host::Ip(ip(PRINTER)), 8080)),
    };
    let lists = refuses(vec![
        ("agent-a", Host::name("bad.example"), None),
        ("agent-a", Host::Ip(ip("127.0.0.1")), Some(helper.port)),
    ]);
    let gate = gates.start(A, allows, lists).await.unwrap();
    assert_eq!(get(gate.at(), "localhost", app.port).await.unwrap(), "app");
    assert_eq!(get(gate.at(), PRINTER, 8080).await.unwrap(), "typed");
    assert_eq!(get(gate.at(), "site.example", 443).await.unwrap(), "other");
    for (host, port) in [
        ("bad.example", 443),
        ("localhost", helper.port),
        ("localhost", other.port),
        (PRINTER, 80),
        ("localhost", ours.port),
        (SELF, app.port),
    ] {
        assert_eq!(
            get(gate.at(), host, port).await,
            Err(REFUSED),
            "{host} {port}"
        );
    }
    assert_eq!((helper.seen(), ours.seen()), (0, 0));
}

#[tokio::test]
async fn without_its_word_the_gate_answers_nobody() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    outside.stands(SITE, 80, &site);
    outside.name("site.example", &[&[SITE]]);
    let gates = all(&outside);
    let gate = gates.start(A, WEB, Arc::new(NoLists)).await.unwrap();
    let other = gates.start(B, WEB, Arc::new(NoLists)).await.unwrap();
    assert_ne!(gate.at().word, other.at().word);
    for (user, word) in [
        (USER, ""),
        (USER, "wrong"),
        (USER, &*other.at().word),
        ("somebody", &*gate.at().word),
    ] {
        assert_eq!(
            show(&mut knock(gate.at()).await, user, word).await,
            Err(1),
            "{user} {word}"
        );
    }
    // Whoever hears no and asks all the same.
    let mut stream = knock(gate.at()).await;
    assert!(show(&mut stream, USER, "wrong").await.is_err());
    let _ = stream
        .write_all(b"\x05\x01\x00\x03\x0csite.example\x00\x50")
        .await;
    let read = timeout(Duration::from_secs(5), stream.read(&mut [0; 8]))
        .await
        .unwrap();
    assert!(matches!(read, Ok(0) | Err(_)), "{read:?}");
    // Whoever offers no word, asks at once, or speaks another language.
    for words in [
        &b"\x05\x01\x00"[..],
        b"\x05\x01\x00\x05\x01\x00\x03\x0csite.example\x00\x50",
        b"GET http://site.example/ HTTP/1.1\r\n\r\n",
        b"CONNECT site.example:80 HTTP/1.1\r\n\r\n",
        b"\x04\x01\x00\x50\x01\x02\x03\x04\x00",
    ] {
        let mut stream = knock(gate.at()).await;
        stream.write_all(words).await.unwrap();
        let mut said = Vec::new();
        let _ = timeout(Duration::from_secs(5), stream.read_to_end(&mut said))
            .await
            .unwrap();
        assert!(said.is_empty() || said == [5, 255], "{said:?}");
    }
    assert_eq!(
        (site.seen(), outside.looked_up.lock().unwrap().len()),
        (0, 0)
    );
    assert!(get(gate.at(), "site.example", 80).await.is_ok());
    // Nobody who only holds the door keeps a page out for ever.
    let (port, word) = (gate.at().port, gate.at().word.clone());
    assert!(!format!("{gate:?} {:?}", gate.at()).contains(&word));
    drop(gate);
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(
        TcpStream::connect(("127.0.0.1", port)).await.is_err(),
        "a gate that is gone is shut"
    );
}

/// Those who say nothing go after a while, and a page comes through meanwhile.
#[tokio::test]
async fn whoever_holds_the_door_without_a_word_has_to_go() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    outside.stands(SITE, 80, &site);
    outside.name("site.example", &[&[SITE]]);
    let gates = Gates::with_times(
        Arc::new(Ours::default()),
        Arc::clone(&outside) as Arc<dyn Outside>,
        Times {
            patience: Duration::from_millis(300),
            ..Times::default()
        },
    );
    let gate = gates.start(A, WEB, Arc::new(NoLists)).await.unwrap();
    let mut silent = Vec::new();
    for _ in 0..70 {
        silent.push(knock(gate.at()).await);
    }
    let read = timeout(Duration::from_secs(5), silent[0].read(&mut [0; 4]))
        .await
        .unwrap();
    assert!(matches!(read, Ok(0) | Err(_)), "{read:?}");
    assert_eq!(get(gate.at(), "site.example", 80).await.unwrap(), "site");
}

#[tokio::test]
async fn a_websocket_goes_the_same_way() {
    let outside = Elsewhere::new();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    tokio::spawn(async move {
        let (stream, _) = listener.accept().await.unwrap();
        let mut socket = tokio_tungstenite::accept_async(stream).await.unwrap();
        while let Some(Ok(said)) = socket.next().await {
            if said.is_text() {
                socket.send(said).await.unwrap();
            }
        }
    });
    outside.name("site.example", &[&[SITE]]);
    outside
        .at
        .lock()
        .unwrap()
        .insert(SocketAddr::new(ip(SITE), 80), port);
    let gate = gate(&outside, WEB).await;
    let stream = ask(gate.at(), "site.example", 80).await.unwrap();
    let (mut socket, _) = tokio_tungstenite::client_async("ws://site.example/", stream)
        .await
        .unwrap();
    for words in ["one", "two"] {
        socket.send(Message::text(words)).await.unwrap();
        assert_eq!(socket.next().await.unwrap().unwrap(), Message::text(words));
    }
    // And no other way: without the gate's yes there is none.
    outside.name("home.example", &[&["127.0.0.1"]]);
    assert_eq!(
        ask(gate.at(), "home.example", port).await.err(),
        Some(REFUSED)
    );
}

#[tokio::test]
async fn it_goes_on_through_the_macs_own_proxy() {
    let outside = Elsewhere::new();
    let (site, direct) = (
        Site::start("by the proxy").await,
        Site::start("direct").await,
    );
    let company = Proxy::start(false, false, site.port).await;
    let socks = Proxy::start(true, false, site.port).await;
    outside.name("site.example", &[&[SITE]]);
    outside.name("inner.example", &[&[OTHER]]);
    outside.stands(OTHER, 443, &direct);
    let gate = gate(&outside, WEB).await;
    for way in [company.http(), socks.socks()] {
        outside.proxy(move |_| vec![way.clone()]);
        assert_eq!(
            get(gate.at(), "site.example", 443).await.unwrap(),
            "by the proxy"
        );
    }
    // A script decides for each address, and can name more than one way. The first that answers counts.
    let (way, gone) = (
        company.http(),
        Through::Http {
            host: "127.0.0.1".into(),
            port: 1,
        },
    );
    outside.proxy(move |url| match url {
        "https://inner.example/" => vec![Through::Direct],
        "http://site.example/" | "http://site.example:8080/" => vec![gone.clone(), way.clone()],
        other => panic!("{other}"),
    });
    assert_eq!(
        get(gate.at(), "inner.example", 443).await.unwrap(),
        "direct"
    );
    assert_eq!(
        get(gate.at(), "site.example", 80).await.unwrap(),
        "by the proxy"
    );
    assert_eq!(
        get(gate.at(), "site.example", 8080).await.unwrap(),
        "by the proxy"
    );
    // Without "direct" in the answer nothing goes past the proxy.
    outside.proxy(|_| {
        vec![Through::Http {
            host: "127.0.0.1".into(),
            port: 1,
        }]
    });
    outside.went.lock().unwrap().clear();
    assert!(get(gate.at(), "inner.example", 443).await.is_err());
    assert!(
        outside.went().iter().all(|at| at.port() == 1),
        "{:?}",
        outside.went()
    );
    // Nor if the Mac doesn't say which way.
    outside.proxy(|_| Vec::new());
    outside.went.lock().unwrap().clear();
    assert!(get(gate.at(), "inner.example", 443).await.is_err());
    assert_eq!(outside.went(), []);
}

#[tokio::test]
async fn behind_a_proxy_it_looks_the_name_up_itself_and_asks_for_that_address() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    let (http, socks) = (
        Proxy::start(false, false, site.port).await,
        Proxy::start(true, false, site.port).await,
    );
    outside.name("site.example", &[&[SITE]]);
    outside.name("six.example", &[&["2a02:1:2::3"]]);
    // Also where the owner chose "Go by the name": the number comes first.
    for lists in [Arc::new(NoLists) as Arc<dyn Lists>, by_name()] {
        let gate = all(&outside).start(A, WEB, lists).await.unwrap();
        for way in [http.http(), socks.socks()] {
            outside.proxy(move |_| vec![way.clone()]);
            assert!(get(gate.at(), "site.example", 443).await.is_ok());
        }
    }
    let number = format!("{SITE}:443");
    assert_eq!(http.asked(), [&*number, &number]);
    assert_eq!(socks.asked(), [&*number, &number]);
    let gate = gate(&outside, WEB).await;
    let way = http.http();
    outside.proxy(move |_| vec![way.clone()]);
    assert!(get(gate.at(), "six.example", 443).await.is_ok());
    assert_eq!(http.asked().last().unwrap(), "[2a02:1:2::3]:443");
    // A name brings no port and no words of its own into what the proxy is told.
    let gate = all(&outside).start(A, WEB, by_name()).await.unwrap();
    let many = http.asked().len();
    for name in [
        "site.example:25",
        "site.example\r\nX-More: 1",
        "a@site.example",
        "",
        "site.example/",
    ] {
        assert!(get(gate.at(), name, 443).await.is_err(), "{name}");
    }
    assert_eq!(http.asked().len(), many);
}

#[tokio::test]
async fn behind_a_proxy_a_public_name_that_leads_home_isnt_followed_either() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    let proxy = Proxy::start(false, false, site.port).await;
    let way = proxy.http();
    outside.proxy(move |_| vec![way.clone()]);
    for lists in [Arc::new(NoLists) as Arc<dyn Lists>, by_name()] {
        let gate = all(&outside).start(A, WEB, lists).await.unwrap();
        for home in ["127.0.0.1", PRINTER, SELF, "169.254.169.254", "::1"] {
            outside.name("home.example", &[&[home]]);
            assert_eq!(
                get(gate.at(), "home.example", 80).await,
                Err(REFUSED),
                "{home}"
            );
        }
        // Names that can only mean this Mac or its network aren't handed on, whoever knows them.
        for home in [
            "localhost",
            "app.localhost",
            "printer.local",
            "intranet",
            "metadata.google.internal",
            "router.home.arpa",
        ] {
            assert!(get(gate.at(), home, 80).await.is_err(), "{home}");
        }
    }
    assert_eq!(proxy.asked(), [] as [&str; 0]);
    // What is on this Mac is never asked from a proxy: there it would be the proxy's own.
    let app = Site::start("app").await;
    let gate = gate(
        &outside,
        Allows::OwnApp {
            ports: vec![app.port],
            typed: None,
        },
    )
    .await;
    assert_eq!(get(gate.at(), "127.0.0.1", app.port).await.unwrap(), "app");
    assert_eq!(proxy.asked(), [] as [&str; 0]);
}

#[tokio::test]
async fn a_proxy_that_takes_only_names_opens_nothing_until_the_owner_chose_it() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    outside.name("site.example", &[&[SITE]]);
    for socks in [false, true] {
        let proxy = Proxy::start(socks, true, site.port).await;
        let way = if socks { proxy.socks() } else { proxy.http() };
        outside.proxy(move |_| vec![way.clone()]);
        let number = format!("{SITE}:443");

        let gate = gate(&outside, WEB).await;
        assert!(get(gate.at(), "site.example", 443).await.is_err());
        assert_eq!(
            gate.why(&Host::name("site.example"), 443),
            Some(WhyNot::ProxyRefused)
        );
        // The network tells names only to its proxy.
        assert!(
            get(gate.at(), "only-the-proxy-knows.example", 443)
                .await
                .is_err()
        );
        let why = gate.why(&Host::name("only-the-proxy-knows.example"), 443);
        assert_eq!(why, Some(WhyNot::NoSuchNameBehindAProxy));
        assert_eq!(proxy.asked(), [&*number]);

        let chose = all(&outside).start(A, WEB, by_name()).await.unwrap();
        assert_eq!(get(chose.at(), "site.example", 443).await.unwrap(), "site");
        assert!(
            get(chose.at(), "only-the-proxy-knows.example", 443)
                .await
                .is_ok()
        );
        assert_eq!(
            proxy.asked()[1..],
            [
                &*number,
                "site.example:443",
                "only-the-proxy-knows.example:443"
            ]
        );

        // One address is refused, and for the other one the proxy can't be reached, in both orders.
        outside.name("site.example", &[&[SITE, OTHER]]);
        let (host, port) = ("proxy.example".to_owned(), proxy.port);
        let way = match socks {
            true => Through::Socks { host, port },
            false => Through::Http { host, port },
        };
        outside.proxy(move |_| vec![way.clone()]);
        let (up, down): ([&str; 1], [&str; 1]) = (["127.0.0.1"], ["45.67.89.12"]);
        for order in [[&up[..], &down, &up], [&down, &up, &up]] {
            outside.name("proxy.example", &order);
            assert_eq!(get(chose.at(), "site.example", 443).await.unwrap(), "site");
            assert_eq!(proxy.asked().last().unwrap(), "site.example:443");
        }
        outside.name("site.example", &[&[SITE]]);
    }
}

/// A proxy that says the same to everybody and hangs up. It keeps what it hears.
async fn says(words: &'static [u8]) -> (u16, Arc<Mutex<Vec<u8>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let heard: Arc<Mutex<Vec<u8>>> = Arc::default();
    let notes = Arc::clone(&heard);
    tokio::spawn(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            let mut room = [0; 4096];
            let many = stream.read(&mut room).await.unwrap_or(0);
            notes.lock().unwrap().extend(&room[..many]);
            let _ = stream.write_all(words).await;
        }
    });
    (port, heard)
}

#[tokio::test]
async fn a_proxy_that_wants_a_sign_in_says_so_and_never_gets_the_name() {
    let outside = Elsewhere::new();
    outside.name("site.example", &[&[SITE, OTHER]]);
    let gate = all(&outside).start(A, WEB, by_name()).await.unwrap();
    let host = || "127.0.0.1".to_owned();
    let (http, by_http) = says(b"HTTP/1.1 407 Proxy Authentication Required\r\n\r\n").await;
    let (none, by_none) = says(&[5, 255]).await;
    let (word, by_word) = says(&[5, 2]).await;
    for (way, heard) in [
        (
            Through::Http {
                host: host(),
                port: http,
            },
            by_http,
        ),
        (
            Through::Socks {
                host: host(),
                port: none,
            },
            by_none,
        ),
        (
            Through::Socks {
                host: host(),
                port: word,
            },
            by_word,
        ),
    ] {
        outside.proxy(move |_| vec![way.clone()]);
        assert!(get(gate.at(), "site.example", 443).await.is_err());
        let why = gate.why(&Host::name("site.example"), 443);
        assert_eq!(why, Some(WhyNot::ProxyWantsASignIn));
        let heard = heard.lock().unwrap();
        assert!(!heard.is_empty());
        assert!(!String::from_utf8_lossy(&heard).contains("site.example"));
    }
}

#[tokio::test]
async fn a_proxy_with_a_broken_address_is_asked_at_its_next_one() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    outside.name("site.example", &[&[SITE]]);
    outside.name("proxy.example", &[&["45.67.89.21", "45.67.89.22"]]);
    let at = |address, port| {
        let proxy = SocketAddr::new(ip(address), 3128);
        outside.at.lock().unwrap().insert(proxy, port);
    };
    let gate = gate(&outside, WEB).await;
    let (host, port) = ("proxy.example".to_owned(), 3128);
    for socks in [false, true] {
        let host = host.clone();
        let way = match socks {
            true => Through::Socks { host, port },
            false => Through::Http { host, port },
        };
        outside.proxy(move |_| vec![way.clone()]);
        let good = Proxy::start(socks, false, site.port).await;
        at("45.67.89.22", good.port);
        // It hangs up, or speaks another language.
        for words in [&b""[..], b"SSH-2.0-other\r\n\r\n"] {
            at("45.67.89.21", says(words).await.0);
            assert_eq!(get(gate.at(), "site.example", 443).await.unwrap(), "site");
        }
        assert_eq!(good.asked().len(), 2);
        // A clear no is one, whoever else could be asked.
        at(
            "45.67.89.21",
            Proxy::start(socks, true, site.port).await.port,
        );
        assert!(get(gate.at(), "site.example", 443).await.is_err());
        assert_eq!(good.asked().len(), 2);
    }
}

/// The proxy would look the name up for itself, and could take the other address.
#[tokio::test]
async fn a_name_with_one_refused_address_goes_to_no_proxy() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    let proxy = Proxy::start(false, true, site.port).await;
    let way = proxy.http();
    outside.proxy(move |_| vec![way.clone()]);
    let lists = Arc::new(Refuses {
        by_name: true,
        ..Arc::into_inner(refuses(vec![("agent-a", Host::Ip(ip(OTHER)), None)])).unwrap()
    });
    let gate = all(&outside).start(A, WEB, lists).await.unwrap();
    // Also if it stands behind more addresses than the gate would call.
    for first in [1, 12] {
        for refused in ["169.254.169.254", PRINTER, "127.0.0.1", OTHER] {
            let mut both = vec![SITE; first];
            both.push(refused);
            outside.name("both.example", &[&both]);
            let got = get(gate.at(), "both.example", 443).await;
            assert_eq!(got, Err(REFUSED), "{refused}");
        }
    }
    assert!(proxy.asked().iter().all(|one| is_number(one)));
    outside.name("both.example", &[&[SITE, "45.67.89.12"]]);
    assert!(get(gate.at(), "both.example", 443).await.is_ok());
}

/// Everything that anybody in this program writes with the crate `log`, which libraries use.
struct Hears(Mutex<Vec<String>>);

impl log::Log for Hears {
    fn enabled(&self, _: &log::Metadata<'_>) -> bool {
        true
    }
    fn log(&self, record: &log::Record<'_>) {
        self.0
            .lock()
            .unwrap()
            .push(format!("{} {}", record.target(), record.args()));
    }
    fn flush(&self) {}
}

#[tokio::test]
async fn it_writes_down_no_address() {
    static HEARS: Hears = Hears(Mutex::new(Vec::new()));
    log::set_logger(&HEARS).unwrap();
    log::set_max_level(log::LevelFilter::Trace);
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    outside.stands(SITE, 443, &site);
    outside.name("a-secret-host.example", &[&[SITE]]);
    outside.name("another-secret-host.example", &[&["127.0.0.1"]]);
    let gate = gate(&outside, WEB).await;
    assert!(get(gate.at(), "a-secret-host.example", 443).await.is_ok());
    assert!(
        get(gate.at(), "another-secret-host.example", 443)
            .await
            .is_err()
    );
    assert!(get(gate.at(), "no-secret-host.example", 443).await.is_err());
    // Nor does it stand in what the gate says about itself, which a log could take.
    let all = format!("{:?} {gate:?}", HEARS.0.lock().unwrap());
    assert!(!all.contains("secret-host") && !all.contains(SITE), "{all}");
    // It isn't given the server's log, so it can't write there.
    for file in ["mod", "gate", "address", "socks"] {
        let path = format!("{}/src/web/{file}.rs", env!("CARGO_MANIFEST_DIR"));
        let code = std::fs::read_to_string(path).unwrap();
        for word in [
            "crate::log",
            "log::",
            "println!",
            "eprint",
            "std::fs",
            "fs::",
        ] {
            assert!(!code.contains(word), "{file}.rs has {word}");
        }
    }
}

// ---- What somebody found who tried to get around it ----

/// "Go by the name", and a proxy on this Mac. The name doesn't exist when the gate asks, and leads to
/// this Mac when the proxy does.
#[tokio::test]
async fn no_proxy_is_asked_by_name_for_a_port_of_nonlinear() {
    let outside = Elsewhere::new();
    let server = Site::start("nonlinear").await;
    let ours = Arc::new(Ours::default());
    let _held = ours.hold(server.port);
    for socks in [false, true] {
        let proxy = Proxy::start(socks, false, server.port).await;
        let way = if socks { proxy.socks() } else { proxy.http() };
        outside.proxy(move |_| vec![way.clone()]);
        let gates = Gates::new(Arc::clone(&ours), Arc::clone(&outside) as Arc<dyn Outside>);
        let gate = gates.start(A, WEB, by_name()).await.unwrap();
        let got = get(gate.at(), "turns.example", server.port).await;
        assert_eq!(got, Err(REFUSED));
        assert_eq!(proxy.asked(), [] as [&str; 0]);
    }
    assert_eq!(server.seen(), 0);
}

/// The same name is a website first, and then what the owner allowed: one and the same page for WebKit.
#[tokio::test]
async fn a_strangers_name_never_becomes_what_the_owner_allowed() {
    let outside = Elsewhere::new();
    let (site, app) = (Site::start("site").await, Site::start("app").await);
    outside.stands(SITE, app.port, &site);
    outside.stands(PRINTER, app.port, &app);
    let port = app.port;
    let near = |host| Allows::Near { host, port };
    let own = |typed| Allows::OwnApp {
        ports: vec![port],
        typed,
    };
    for (allows, home) in [
        (own(None), "127.0.0.1"),
        (near(Host::Ip(ip("127.0.0.1"))), "127.0.0.1"),
        (near(Host::name("localhost")), "127.0.0.1"),
        (near(Host::Ip(ip(PRINTER))), PRINTER),
        (near(Host::name("printer.local")), PRINTER),
        (own(Some((Host::Ip(ip(PRINTER)), port))), PRINTER),
        // Whoever answers for the allowed name in a network can't make it mean this Mac.
        (near(Host::name("turns.local")), "127.0.0.1"),
    ] {
        // Names in a network are given by whoever stands in it.
        for name in ["turns.example", "turns.local", "turns"] {
            outside.name(name, &[&[SITE], &[home]]);
            let gate = gate(&outside, allows.clone()).await;
            assert_eq!(get(gate.at(), name, port).await.unwrap(), "site");
            assert_eq!(get(gate.at(), name, port).await, Err(REFUSED), "{name}");
        }
    }
    assert_eq!(app.seen(), 0);
    // A name that always means this Mac means no website, whatever a network says.
    for name in ["localhost", "app.localhost"] {
        outside.name(name, &[&[SITE], &["127.0.0.1"]]);
        let gate = gate(&outside, own(None)).await;
        assert!(get(gate.at(), name, port).await.is_err(), "{name}");
        assert_eq!(get(gate.at(), name, port).await.unwrap(), "app");
    }
    assert_eq!(site.seen(), 7 * 3);
}

#[tokio::test]
async fn one_dot_at_the_end_changes_nothing_and_an_empty_part_is_refused() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    outside.stands(SITE, 80, &site);
    for name in [
        "bad.example",
        "bad.example.",
        "good.example",
        "good.example.",
    ] {
        outside.name(name, &[&[SITE]]);
    }
    let lists = refuses(vec![("agent-a", Host::name("bad.example."), None)]);
    let gate = all(&outside).start(A, WEB, lists).await.unwrap();
    assert_eq!(get(gate.at(), "good.example.", 80).await.unwrap(), "site");
    for name in [
        "bad.example",
        "bad.example.",
        "bad.example..",
        "bad..example",
        ".bad.example",
        "good.example..",
        ".",
        "..",
    ] {
        assert_eq!(get(gate.at(), name, 80).await, Err(REFUSED), "{name}");
    }
    assert_eq!(site.seen(), 1);
}

#[tokio::test]
async fn a_name_of_home_or_an_odd_number_goes_to_no_proxy_with_any_dots_at_its_end() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    let proxy = Proxy::start(false, false, site.port).await;
    let way = proxy.http();
    outside.proxy(move |_| vec![way.clone()]);
    let gate = all(&outside).start(A, WEB, by_name()).await.unwrap();
    for home in [
        "intranet",
        "printer.local",
        "localhost",
        "127.0.0.1",
        "127.1",
        "metadata.google.internal",
        // Too big, too long or not in eights. One program reads it as an address, the next one doesn't.
        "127.0.0.4294967297",
        "127.0.0.0.1",
        "127.0.0.08",
        "0x17f000001",
        "site.0x7f",
    ] {
        for dots in ["", ".", "..", "..."] {
            let name = format!("{home}{dots}");
            assert!(get(gate.at(), &name, 80).await.is_err(), "{name}");
        }
    }
    assert_eq!(proxy.asked(), [] as [&str; 0]);
}

/// A rule with a port stands at the name that the owner saw, not at its number.
#[tokio::test]
async fn never_open_for_one_port_holds_for_the_name_too() {
    let outside = Elsewhere::new();
    let site = Site::start("site").await;
    let near = Allows::Web { near: true };
    for (name, address) in [("printer.local", PRINTER), ("site.example", SITE)] {
        outside.stands(address, 80, &site);
        outside.stands(address, 81, &site);
        outside.name(name, &[&[address]]);
        let rule = ("agent-a", Host::name(name), Some(80));
        let lists = refuses(vec![rule.clone()]);
        let gate = all(&outside).start(A, near.clone(), lists).await.unwrap();
        assert_eq!(get(gate.at(), name, 80).await, Err(REFUSED));
        assert_eq!(get(gate.at(), name, 81).await.unwrap(), "site");

        // And for what is open when the owner says so.
        let lists = refuses(Vec::new());
        let gates = all(&outside);
        let gate = gates.start(A, near.clone(), lists.clone()).await.unwrap();
        let mut open = ask(gate.at(), name, 80).await.unwrap();
        lists.never.lock().unwrap().push(rule);
        gate.look_again();
        let read = timeout(Duration::from_secs(5), open.read(&mut [0; 8])).await;
        assert!(matches!(read, Ok(Ok(0) | Err(_))), "{read:?}");
    }
}

#[tokio::test]
async fn no_proxy_is_ever_asked_for_this_mac() {
    let outside = Elsewhere::new();
    let (app, site) = (Site::start("app").await, Site::start("site").await);
    let proxy = Proxy::start(false, false, site.port).await;
    let way = proxy.http();
    outside.proxy(move |_| vec![way.clone()]);
    let port = app.port;
    for address in [SELF, "0.0.0.0", "::"] {
        outside.stands(address, port, &app);
    }
    outside.name("localhost", &[&["127.0.0.1", SITE]]);
    // All of these are this Mac, and the owner allowed them.
    for host in [
        "localhost",
        "127.0.0.1",
        "[::ffff:127.0.0.1]",
        "0.0.0.0",
        "[::]",
        SELF,
    ] {
        let host_ = Host::name(host);
        let gate = gate(&outside, Allows::Near { host: host_, port }).await;
        assert_eq!(get(gate.at(), host, port).await.unwrap(), "app", "{host}");
    }
    assert_eq!(proxy.asked(), [] as [&str; 0]);
    // Of a stranger's name, the proxy hears only the address that is a website.
    outside.name("both.example", &[&["127.0.0.1", SITE, "::1", SELF]]);
    let ports = vec![port];
    let gate = gate(&outside, Allows::OwnApp { ports, typed: None }).await;
    assert_eq!(get(gate.at(), "both.example", port).await.unwrap(), "site");
    assert_eq!(proxy.asked(), [format!("{SITE}:{port}")]);
}

/// A website that takes connections and never hangs up. To whoever says something it sends a byte
/// every now and then, `bytes` of them.
async fn never_hangs_up(bytes: usize) -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    tokio::spawn(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            tokio::spawn(async move {
                if stream.read_u8().await.is_ok() {
                    for _ in 0..bytes {
                        tokio::time::sleep(Duration::from_millis(200)).await;
                        stream.write_all(b".").await.unwrap();
                    }
                }
                std::future::pending::<()>().await;
            });
        }
    });
    port
}

#[tokio::test]
async fn once_the_page_has_left_a_silent_website_gives_its_place_back() {
    let outside = Elsewhere::new();
    let good = Site::start("good").await;
    let keeps = SocketAddr::new(ip(SITE), 80);
    let port = never_hangs_up(20).await;
    outside.at.lock().unwrap().insert(keeps, port);
    outside.stands(OTHER, 80, &good);
    outside.name("keeps.example", &[&[SITE]]);
    outside.name("good.example", &[&[OTHER]]);
    let gates = short(&outside);
    let gate = gates.start(A, WEB, Arc::new(NoLists)).await.unwrap();
    // This one has said all that it wants to say, and its download takes longer than the silence.
    let mut runs = ask(gate.at(), "keeps.example", 80).await.unwrap();
    runs.write_all(b"!").await.unwrap();
    runs.shutdown().await.unwrap();
    // This one is only quiet. Both of its sides are there.
    let mut quiet = ask(gate.at(), "good.example", 80).await.unwrap();
    let mut page = Vec::new();
    for _ in 0..510 {
        page.push(ask(gate.at(), "keeps.example", 80).await.unwrap());
    }
    // All places are taken. Some more wait at the door, and after them nobody is let in.
    let mut waits = Vec::new();
    for _ in 0..64 {
        let mut one = knock(gate.at()).await;
        show(&mut one, USER, &gate.at().word).await.unwrap();
        one.write_all(b"\x05\x01\x00\x03\x0cgood.example\x00\x50")
            .await
            .unwrap();
        waits.push(one);
    }
    let mut late = knock(gate.at()).await;
    let shown = show(&mut late, USER, &gate.at().word);
    assert!(timeout(Duration::from_millis(300), shown).await.is_err());

    drop((page, late));
    let mut answer = [0; 10];
    let read = timeout(Duration::from_secs(8), waits[63].read_exact(&mut answer)).await;
    assert!(matches!(read, Ok(Ok(_))), "no place came free: {read:?}");
    assert_eq!(answer[1], 0);
    let mut got = Vec::new();
    let read = timeout(Duration::from_secs(10), runs.read_to_end(&mut got)).await;
    assert!(read.is_ok(), "nor does it stay once the download is done");
    assert_eq!(got, [b'.'; 20]);
    quiet.write_all(b"hello").await.unwrap();
    quiet.read_exact(&mut [0; 4]).await.unwrap();
}

/// Only who stands somewhere answers, after a while. The others are silent, as behind a wall, and it counts how many
/// are being called at the same time.
struct FewAnswer {
    names: Arc<Elsewhere>,
    after: Duration,
    calling: Arc<AtomicUsize>,
    most: AtomicUsize,
}

struct Calls(Arc<AtomicUsize>);

impl Drop for Calls {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

impl Outside for FewAnswer {
    fn look_up(&self, name: String, port: u16) -> BoxFuture<'static, io::Result<Vec<SocketAddr>>> {
        self.names.look_up(name, port)
    }
    fn networks(&self) -> io::Result<Vec<Network>> {
        self.names.networks()
    }
    fn connect(&self, to: SocketAddr) -> BoxFuture<'static, io::Result<TcpStream>> {
        let now = self.calling.fetch_add(1, Ordering::SeqCst) + 1;
        self.most.fetch_max(now, Ordering::SeqCst);
        let calls = Calls(Arc::clone(&self.calling));
        let stands = self.names.at.lock().unwrap().contains_key(&to);
        let (answer, after) = (self.names.connect(to), self.after);
        Box::pin(async move {
            let _calls = calls;
            if stands {
                tokio::time::sleep(after).await;
                answer.await
            } else {
                std::future::pending().await
            }
        })
    }
    fn ways(&self, url: String) -> BoxFuture<'static, Vec<Through>> {
        self.names.ways(url)
    }
}

#[tokio::test]
async fn a_name_with_many_addresses_has_eight_tries_and_two_at_a_time() {
    let names = Elsewhere::new();
    let site = Site::start("site").await;
    let many: Vec<String> = (1..=300)
        .map(|one| format!("45.67.{}.{}", one / 200, one % 200))
        .chain(["2a02:1:2::3".to_owned()])
        .collect();
    let many: Vec<&str> = many.iter().map(String::as_str).collect();
    names.name("many.example", &[&many]);
    // Each says no at once.
    let gate = gate(&names, WEB).await;
    assert!(get(gate.at(), "many.example", 80).await.is_err());
    let went = names.went();
    assert_eq!(went.len(), 8, "{went:?}");
    assert_eq!(went[1].ip(), ip("2a02:1:2::3"), "both kinds have a try");

    // Nobody says anything, except the last one.
    names.name("silent.example", &[&[&many[..5], &[SITE]].concat()]);
    names.stands(SITE, 80, &site);
    let outside = Arc::new(FewAnswer {
        names,
        after: Duration::ZERO,
        calling: Arc::default(),
        most: AtomicUsize::new(0),
    });
    let gates = Gates::new(Arc::new(Ours::default()), outside.clone());
    let gate = gates.start(A, WEB, Arc::new(NoLists)).await.unwrap();
    let got = get(gate.at(), "silent.example", 80).await;
    assert_eq!(got.unwrap(), "site");
    assert_eq!(outside.most.load(Ordering::SeqCst), 2);
}

/// Without them, a neighbor's public address would count as the web.
#[tokio::test]
async fn it_reads_how_wide_the_macs_networks_are() {
    let mac = TheMac::new(Arc::new(|_: &str| vec![Through::Direct]));
    let all = mac.networks().unwrap();
    let bits = |mine: &str| all.iter().find(|one| one.mine == ip(mine)).unwrap().bits;
    assert_eq!(bits("127.0.0.1"), 8);
    // The address that the Mac gives itself has the same width as the newer ones of a network.
    let is_linked =
        |one: &&Network| matches!(one.mine, IpAddr::V6(six) if six.is_unicast_link_local());
    assert!(
        all.iter().filter(is_linked).all(|one| one.bits == 64),
        "{all:?}"
    );
}

/// Longer than an address has whose place another one is waiting for.
#[tokio::test]
async fn a_slow_address_has_its_time_while_no_other_waits() {
    let names = Elsewhere::new();
    let site = Site::start("site").await;
    names.stands(SITE, 80, &site);
    names.name("slow.example", &[&[SITE, OTHER]]);
    let outside = Arc::new(FewAnswer {
        names,
        after: Duration::from_secs(6),
        calling: Arc::default(),
        most: AtomicUsize::new(0),
    });
    let gates = Gates::new(Arc::new(Ours::default()), outside);
    let gate = gates.start(A, WEB, Arc::new(NoLists)).await.unwrap();
    let got = timeout(Duration::from_secs(12), get(gate.at(), "slow.example", 80)).await;
    assert_eq!(got.unwrap().unwrap(), "site");
}

/// As long as the gate has its hands full, it can't hear that the page has left.
#[tokio::test]
async fn an_upload_that_the_website_leaves_unread_ends() {
    let outside = Elsewhere::new();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let at = SocketAddr::new(ip(SITE), 80);
    outside.at.lock().unwrap().insert(at, port);
    outside.name("site.example", &[&[SITE]]);
    let gate = short(&outside)
        .start(A, WEB, Arc::new(NoLists))
        .await
        .unwrap();
    let mut page = ask(gate.at(), "site.example", 80).await.unwrap();
    let _never_reads = listener.accept().await.unwrap();
    let body = vec![0; 64 * 1024];
    let upload = async { while page.write(&body).await.is_ok() {} };
    let ended = timeout(Duration::from_secs(10), upload).await;
    assert!(ended.is_ok(), "it holds its place for good");
}

/// It spoke before it had its answer, so the end stands behind its words.
#[tokio::test]
async fn a_page_that_leaves_while_the_proxy_is_silent_gives_its_place_back() {
    let outside = Elsewhere::new();
    let proxy = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let (host, port) = ("127.0.0.1".into(), proxy.local_addr().unwrap().port());
    let way = Through::Http { host, port };
    outside.proxy(move |_| vec![way.clone()]);
    outside.name("site.example", &[&[SITE]]);
    let gate = gate(&outside, WEB).await;
    let mut page = knock(gate.at()).await;
    show(&mut page, USER, &gate.at().word).await.unwrap();
    page.write_all(b"\x05\x01\x00\x03\x0csite.example\x00\x50too early")
        .await
        .unwrap();
    let (mut asked, _) = proxy.accept().await.unwrap();
    asked.read_exact(&mut [0; 8]).await.unwrap();
    drop(page);
    let mut rest = Vec::new();
    let ended = timeout(Duration::from_secs(5), asked.read_to_end(&mut rest)).await;
    assert!(ended.is_ok(), "the gate still waits for the proxy");
}

/// The owner says no while the website is being called, and the page has sent something already.
#[tokio::test]
async fn a_refusal_while_it_connects_lets_no_byte_through() {
    let names = Elsewhere::new();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let at = SocketAddr::new(ip(SITE), 80);
    let port = listener.local_addr().unwrap().port();
    names.at.lock().unwrap().insert(at, port);
    names.name("site.example", &[&[SITE]]);
    let outside = Arc::new(FewAnswer {
        names,
        after: Duration::from_millis(500),
        calling: Arc::default(),
        most: AtomicUsize::new(0),
    });
    let gates = Gates::new(Arc::new(Ours::default()), outside.clone());
    let lists = refuses(Vec::new());
    let gate = gates.start(A, WEB, lists.clone()).await.unwrap();
    let mut page = knock(gate.at()).await;
    show(&mut page, USER, &gate.at().word).await.unwrap();
    page.write_all(b"\x05\x01\x00\x03\x0csite.example\x00\x50too early")
        .await
        .unwrap();
    while outside.calling.load(Ordering::SeqCst) == 0 {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    let rule = ("agent-a", Host::name("site.example"), None);
    lists.never.lock().unwrap().push(rule);
    gate.look_again();
    let (mut far, _) = listener.accept().await.unwrap();
    let mut got = Vec::new();
    let _ = timeout(Duration::from_secs(5), far.read_to_end(&mut got)).await;
    assert_eq!(got, b"");
}

/// It has said all it wants to say, and then it takes its time. The website isn't silent: its next
/// bytes wait for the page.
#[tokio::test]
async fn a_page_that_pauses_in_a_download_gets_all_of_it() {
    const ALL: usize = 8 * 1024 * 1024;
    let outside = Elsewhere::new();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    tokio::spawn(async move {
        let (mut stream, _) = listener.accept().await.unwrap();
        let _ = stream.write_all(&vec![1; ALL]).await;
        std::future::pending::<()>().await;
    });
    let at = SocketAddr::new(ip(SITE), 80);
    outside.at.lock().unwrap().insert(at, port);
    outside.name("site.example", &[&[SITE]]);
    let gate = short(&outside)
        .start(A, WEB, Arc::new(NoLists))
        .await
        .unwrap();
    let mut page = ask(gate.at(), "site.example", 80).await.unwrap();
    page.shutdown().await.unwrap();
    tokio::time::sleep(Duration::from_millis(3500)).await;
    let mut got = Vec::new();
    let _ = timeout(Duration::from_secs(10), page.read_to_end(&mut got)).await;
    assert_eq!(got.len(), ALL);
}
