//! A carrier that lies, to try out whoever speaks with one. It stands before a real one, either
//! as a `Carrier` (`Lying`) or as a program at an address of its own (`stand_before`), so that
//! it lies to a page too.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::Response;
use http_body_util::BodyExt;
use hyper_util::rt::TokioIo;
use nonlinear_server::carry::{Asking, Carrier, CarryError, Line};
use nonlinear_wire::carry::{
    About, CARRY_HEADER, DoorKey, Down, Frame, Frames, Mark, News, PlaceId, PlaceNow, Say, Taken,
    Up, bundle, unbundle,
};
use rand::rngs::StdRng;
use rand::{RngExt, SeedableRng};
use serde_json::Value;
use tokio::net::TcpListener;
use tokio::task;

/// The longest that `Lie::Delay` holds something back.
const DELAY: u64 = 300;
/// So many of its earlier answers it remembers for each place.
const REMEMBERED: usize = 50;
/// The longest body that it hands on.
const BODY: usize = 64 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Lie {
    /// Gives or takes a frame twice.
    Repeat,
    /// Loses one, and says nothing.
    Drop,
    /// Changes the order of two.
    Swap,
    /// Takes its time.
    Delay,
    /// Gives what belongs to another place.
    Mix,
    /// Gives an answer from before.
    Yesterday,
}

impl Lie {
    pub const ALL: [Lie; 6] = [
        Lie::Repeat,
        Lie::Drop,
        Lie::Swap,
        Lie::Delay,
        Lie::Mix,
        Lie::Yesterday,
    ];
}

/// Decides when to lie, and remembers what it needs for that. The same seed and the same
/// questions give the same lies.
#[derive(Clone)]
pub struct Liar {
    lies: Vec<Lie>,
    /// How often, from 0 to 1.
    often: f64,
    nonlinear: Option<Option<String>>,
    memory: Arc<Mutex<Memory>>,
}

struct Memory {
    random: StdRng,
    /// What was really there, for each place, or for the home's mail.
    earlier: BTreeMap<String, Vec<Vec<Frame>>>,
    told: BTreeMap<Lie, u64>,
}

impl Liar {
    pub fn new(lies: &[Lie], often: f64, seed: u64) -> Liar {
        Liar {
            lies: lies.to_vec(),
            often: often.clamp(0.0, 1.0),
            nonlinear: None,
            memory: Arc::new(Mutex::new(Memory {
                random: StdRng::seed_from_u64(seed),
                earlier: BTreeMap::new(),
                told: BTreeMap::new(),
            })),
        }
    }

    /// Replaces the `nonlinear` response header, or removes it when `None`.
    pub fn with_nonlinear(mut self, value: Option<&str>) -> Liar {
        self.nonlinear = Some(value.map(str::to_owned));
        self
    }

    fn rewrite_nonlinear(&self, headers: &mut HeaderMap) {
        let Some(value) = &self.nonlinear else {
            return;
        };
        headers.remove(CARRY_HEADER);
        if let Some(value) = value
            && let Ok(value) = axum::http::HeaderValue::from_str(value)
        {
            headers.insert(CARRY_HEADER, value);
        }
    }

    /// How often each lie was told so far.
    pub fn told(&self) -> BTreeMap<Lie, u64> {
        self.memory().told.clone()
    }

    fn memory(&self) -> MutexGuard<'_, Memory> {
        self.memory.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Does something to the frames on their way. `from` is whose answer this is, and `None`
    /// is for what goes in: there it can only repeat, lose, swap and wait.
    fn touch(&self, from: Option<&str>, frames: &mut Vec<Frame>) {
        let mut memory = self.memory();
        let Memory {
            random,
            earlier,
            told,
        } = &mut *memory;
        let others: Vec<Vec<Frame>> = earlier
            .iter()
            .filter(|(of, _)| from.is_some_and(|from| from != of.as_str()))
            .flat_map(|(_, all)| all.iter().filter(|one| !one.is_empty()).cloned())
            .collect();
        let before = from.and_then(|from| earlier.get(from)).cloned();
        let before = before.unwrap_or_default();
        if let Some(from) = from {
            let all = earlier.entry(from.to_owned()).or_default();
            if all.last() != Some(frames) && all.len() < REMEMBERED {
                all.push(frames.clone());
            }
        }
        if !random.random_bool(self.often) {
            return;
        }
        let can = |lie: &Lie| match lie {
            Lie::Repeat | Lie::Drop => !frames.is_empty(),
            Lie::Swap => frames.len() > 1,
            Lie::Delay => true,
            Lie::Mix => !others.is_empty(),
            Lie::Yesterday => before.iter().any(|one| one != frames),
        };
        let can: Vec<Lie> = self.lies.iter().copied().filter(can).collect();
        if can.is_empty() {
            return;
        }
        let lie = can[random.random_range(0..can.len())];
        *told.entry(lie).or_default() += 1;
        let mut wait = 0;
        match lie {
            Lie::Repeat => {
                let again = frames[random.random_range(0..frames.len())].clone();
                frames.insert(random.random_range(0..=frames.len()), again);
            }
            Lie::Drop => drop(frames.remove(random.random_range(0..frames.len()))),
            Lie::Swap => {
                let first = random.random_range(0..frames.len() - 1);
                let second = random.random_range(first + 1..frames.len());
                frames.swap(first, second);
            }
            Lie::Delay => wait = random.random_range(1..=DELAY),
            Lie::Mix => *frames = others[random.random_range(0..others.len())].clone(),
            Lie::Yesterday => {
                let other: Vec<_> = before.iter().filter(|one| *one != frames).collect();
                *frames = other[random.random_range(0..other.len())].clone();
            }
        }
        drop(memory);
        thread::sleep(Duration::from_millis(wait));
    }
}

/// The name under which it remembers the home's mail.
const MAIL: &str = "mail";

/// Any carrier, with a liar before it.
pub struct Lying<C> {
    pub carrier: C,
    pub liar: Liar,
}

impl<C: Carrier> Carrier for Lying<C> {
    fn line(
        &self,
        doors: &[nonlinear_wire::carry::AtDoor],
        origin: Option<&str>,
    ) -> Result<Box<dyn nonlinear_server::carry::Line>, CarryError> {
        Ok(Box::new(LyingLine {
            line: self.carrier.line(doors, origin)?,
            liar: self.liar.clone(),
            held: None,
            again: None,
        }))
    }

    fn about(&self, key: &DoorKey) -> Result<About, CarryError> {
        self.carrier.about(key)
    }

    fn place(&self, home: &DoorKey, place: &PlaceId, now: &PlaceNow) -> Result<(), CarryError> {
        self.carrier.place(home, place, now)
    }

    fn empty(
        &self,
        home: &DoorKey,
        place: &PlaceId,
        last: Option<&Frame>,
    ) -> Result<(), CarryError> {
        self.carrier.empty(home, place, last)
    }

    fn exchange(&self, home: &DoorKey, up: &Up) -> Result<Down, CarryError> {
        let mut up = up.clone();
        self.liar.touch(None, &mut up.frames);
        let mut down = self.carrier.exchange(home, &up)?;
        self.liar.touch(Some(MAIL), &mut down.mail);
        Ok(down)
    }

    fn after(
        &self,
        key: &DoorKey,
        place: &PlaceId,
        from: Mark,
        how: &Asking,
    ) -> Result<Frames, CarryError> {
        let mut got = self.carrier.after(key, place, from, how)?;
        self.liar.touch(Some(place.as_str()), &mut got.frames);
        Ok(got)
    }

    fn put(&self, key: &DoorKey, place: &PlaceId, frame: &Frame) -> Result<Taken, CarryError> {
        let mut frames = vec![frame.clone()];
        self.liar.touch(None, &mut frames);
        let mut taken = Taken::New;
        for (which, frame) in frames.iter().enumerate() {
            let got = self.carrier.put(key, place, frame)?;
            if which == 0 {
                taken = got;
            }
        }
        Ok(taken)
    }
}

type Packet = (News, Vec<Frame>);

impl Liar {
    // A line carries just one frame in a message. A swap has to wait for the next one.
    fn on_line(&self, (news, mut frames): Packet, held: &mut Option<Packet>) -> Vec<Packet> {
        let Some(head) = frames.first().and_then(Frame::head) else {
            return vec![(news, frames)];
        };
        if let Some(previous) = held.take() {
            return vec![(news, frames), previous];
        }
        if self.lies.contains(&Lie::Swap) {
            let mut memory = self.memory();
            if memory
                .random
                .random_bool(self.often / self.lies.len() as f64)
            {
                *memory.told.entry(Lie::Swap).or_default() += 1;
                *held = Some((news, frames));
                return vec![];
            }
        }
        self.touch(Some(&head.mailbox), &mut frames);
        frames
            .into_iter()
            .map(|f| (news.clone(), vec![f]))
            .collect()
    }
}

struct LyingLine {
    line: Box<dyn Line>,
    liar: Liar,
    held: Option<Packet>,
    again: Option<Packet>,
}
impl Line for LyingLine {
    fn ender(&self) -> Arc<dyn Fn() + Send + Sync> {
        self.line.ender()
    }
    fn send(&mut self, what: &Say, frame: Option<&Frame>) -> Result<(), CarryError> {
        self.line.send(what, frame)
    }
    fn receive(&mut self, wait: Duration) -> Result<Option<Packet>, CarryError> {
        if self.again.is_some() {
            return Ok(self.again.take());
        }
        let began = std::time::Instant::now();
        while let Some(packet) = self.line.receive(wait.saturating_sub(began.elapsed()))? {
            let mut out = self.liar.on_line(packet, &mut self.held).into_iter();
            if let Some(first) = out.next() {
                self.again = out.next();
                return Ok(Some(first));
            }
            if began.elapsed() >= wait {
                break;
            }
        }
        Ok(None)
    }
}

struct Before {
    /// Such as `http://127.0.0.1:8080`.
    address: String,
    agent: ureq::Agent,
    liar: Arc<Liar>,
}

/// Stands before the carrier at this address, and lies to whoever comes to the listener. All
/// that isn't a frame goes through as it is, also what a browser asks beforehand.
pub async fn stand_before(
    listener: TcpListener,
    address: &str,
    liar: Arc<Liar>,
) -> std::io::Result<()> {
    let agent = ureq::Agent::config_builder()
        .proxy(None)
        .max_redirects(0)
        .http_status_as_error(false)
        .build();
    let before = Arc::new(Before {
        address: address.trim_end_matches('/').into(),
        agent: agent.into(),
        liar,
    });
    let router = Router::new().fallback(through).with_state(before);
    axum::serve(listener, router).await
}

async fn through(State(before): State<Arc<Before>>, request: Request) -> Response {
    let done = async {
        if request.method() == Method::GET && request.uri().path() == "/v1/line" {
            return before.line(request).await;
        }
        let (parts, body) = request.into_parts();
        let body = http_body_util::Limited::new(body, BODY).collect().await;
        let body = body.ok()?.to_bytes();
        let path = parts.uri.path_and_query()?.to_string();
        let work = move || before.pass_on(&parts.method, &path, &parts.headers, body);
        task::spawn_blocking(work).await.ok()?
    };
    done.await.unwrap_or_else(|| {
        let mut broken = Response::new(Body::from("The liar can't reach the carrier.\n"));
        *broken.status_mut() = StatusCode::BAD_GATEWAY;
        broken
    })
}

impl Before {
    // Forward the original upgrade so the carrier checks the real Origin.
    async fn line(&self, mut request: Request) -> Option<Response> {
        let at = crate::raw::host_and_port(self.address.strip_prefix("http://")?)?;
        let stream = task::spawn_blocking(move || crate::sockets::small_stream(at))
            .await
            .ok()??;
        stream.set_nonblocking(true).ok()?;
        let stream = tokio::net::TcpStream::from_std(stream).ok()?;
        let (mut send, conn) = hyper::client::conn::http1::handshake(TokioIo::new(stream))
            .await
            .ok()?;
        task::spawn(conn.with_upgrades());
        let client = hyper::upgrade::on(&mut request);
        let mut reply = send.send_request(request).await.ok()?;
        self.liar.rewrite_nonlinear(reply.headers_mut());
        if reply.status() == StatusCode::SWITCHING_PROTOCOLS {
            let server = hyper::upgrade::on(&mut reply);
            let liar = self.liar.clone();
            task::spawn(async move {
                let (Ok(a), Ok(b)) = tokio::join!(client, server) else {
                    return;
                };
                let (mut a, mut b) = (TokioIo::new(a), TokioIo::new(b));
                // With no lies, pass even malformed frames on to the actual carrier.
                if liar.often == 0.0 || liar.lies.is_empty() {
                    let _ = tokio::io::copy_bidirectional(&mut a, &mut b).await;
                    return;
                }
                if liar.lies.iter().all(|lie| *lie == Lie::Delay) {
                    // Keep fragments intact. Reassembling a step here would hide
                    // where the carrier cut off a reader who lost access.
                    use tokio::io::{AsyncReadExt, AsyncWriteExt, copy, split};
                    let (mut from_client, mut to_client) = split(a);
                    let (mut from_server, mut to_server) = split(b);
                    let back = async {
                        let mut buf = vec![0; 64 * 1024];
                        while let Ok(n @ 1..) = from_server.read(&mut buf).await {
                            let pause = {
                                let mut memory = liar.memory();
                                if memory.random.random_bool(liar.often) {
                                    *memory.told.entry(Lie::Delay).or_default() += 1;
                                    Some(memory.random.random_range(1..=DELAY))
                                } else {
                                    None
                                }
                            };
                            if let Some(ms) = pause {
                                tokio::time::sleep(Duration::from_millis(ms)).await;
                            }
                            if to_client.write_all(&buf[..n]).await.is_err() {
                                break;
                            }
                        }
                    };
                    tokio::select! {
                        _ = copy(&mut from_client, &mut to_server) => (),
                        () = back => (),
                    }
                    return;
                }
                use futures_util::{SinkExt, StreamExt};
                use tokio_tungstenite::WebSocketStream;
                use tungstenite::{
                    Message,
                    protocol::{Role, WebSocketConfig},
                };
                let config = WebSocketConfig::default()
                    .write_buffer_size(0)
                    .max_write_buffer_size(BODY * 2);
                let mut client =
                    WebSocketStream::from_raw_socket(a, Role::Server, Some(config)).await;
                let mut server =
                    WebSocketStream::from_raw_socket(b, Role::Client, Some(config)).await;
                let mut held = None;
                loop {
                    tokio::select! {
                        msg=client.next()=>{
                            let Some(Ok(msg))=msg else{return;};
                            if server.send(msg).await.is_err(){return;}
                        }
                        msg=server.next()=>{
                            let Some(Ok(msg))=msg else{return;};
                            if let Message::Binary(ref bytes)=msg && let Some(packet)=unbundle::<News>(bytes){
                                let liar=liar.clone();
                                let Ok((out,keep))=task::spawn_blocking(move ||(liar.on_line(packet,&mut held),held)).await else{return;};
                                held=keep;
                                for (news,frames) in out{
                                    let Ok(bytes)=bundle(&news,&frames) else{return;};
                                    if client.send(Message::binary(bytes)).await.is_err(){return;}
                                }
                            }else if client.send(msg).await.is_err(){return;}
                        }
                    }
                }
            });
        }
        Some(reply.map(Body::new))
    }

    fn pass_on(
        &self,
        method: &Method,
        path: &str,
        headers: &HeaderMap,
        body: Bytes,
    ) -> Option<Response> {
        let plain = path.split('?').next()?;
        let mut names = plain.strip_prefix("/v1/").unwrap_or("").split('/');
        let (first, place, then) = (names.next(), names.next(), names.next());
        let mut bodies = vec![body.to_vec()];
        let from = match (method, first, then) {
            (&Method::POST, Some("exchange"), None) => {
                if let Some((up, mut frames)) = unbundle::<Value>(&body) {
                    self.liar.touch(None, &mut frames);
                    bodies = vec![bundle(&up, &frames).ok()?];
                }
                Some(MAIL)
            }
            (&Method::POST, Some("place"), None)
                if place.is_some_and(|name| PlaceId::try_from(name.to_owned()).is_ok()) =>
            {
                let mut frames = vec![Frame(body.to_vec())];
                self.liar.touch(None, &mut frames);
                bodies = frames.into_iter().map(|frame| frame.0).collect();
                None
            }
            (&Method::GET, Some("place"), Some("after")) => place,
            _ => None,
        };
        let mut answer = None;
        for body in bodies {
            let got = self.send(method, path, headers, body)?;
            answer.get_or_insert(got);
        }
        let Some((mut parts, mut body)) = answer else {
            let mut reply = taken(headers);
            self.liar.rewrite_nonlinear(reply.headers_mut());
            return Some(reply);
        };
        if let Some(from) = from
            && let Some((said, mut frames)) = unbundle::<Value>(&body)
        {
            self.liar.touch(Some(from), &mut frames);
            body = bundle(&said, &frames).ok()?;
        }
        // The length may be another one now, and hyper says it by itself.
        parts.headers.remove("content-length");
        parts.headers.remove("transfer-encoding");
        self.liar.rewrite_nonlinear(&mut parts.headers);
        Some(Response::from_parts(parts, Body::from(body)))
    }

    fn send(
        &self,
        method: &Method,
        path: &str,
        headers: &HeaderMap,
        body: Vec<u8>,
    ) -> Option<(axum::http::response::Parts, Vec<u8>)> {
        let mut request = axum::http::Request::builder()
            .method(method)
            .uri(format!("{}{path}", self.address));
        for (name, value) in headers {
            // `Host` goes along, or the carrier couldn't tell its own page.
            if !["content-length", "transfer-encoding", "connection"].contains(&name.as_str()) {
                request = request.header(name, value);
            }
        }
        let request = request.body(body).ok()?;
        let request = self
            .agent
            .configure_request(request)
            .allow_non_standard_methods(true)
            .build();
        let (parts, mut body) = self.agent.run(request).ok()?.into_parts();
        let body = body.with_config().limit(BODY as u64).read_to_vec().ok()?;
        Some((parts, body))
    }
}

/// What a carrier says that took a frame, although this one lost it.
fn taken(asked: &HeaderMap) -> Response {
    let mut answer = Response::new(Body::from(r#"{"taken":"new"}"#));
    let headers = answer.headers_mut();
    let own = |text| axum::http::HeaderValue::from_static(text);
    headers.insert(CARRY_HEADER, own("1"));
    headers.insert("cache-control", own("no-store"));
    headers.insert("content-type", own("application/json"));
    if let Some(origin) = asked.get("origin") {
        headers.insert("access-control-allow-origin", origin.clone());
        headers.insert("access-control-expose-headers", own(CARRY_HEADER));
    }
    answer
}
