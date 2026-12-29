//! The one way in. A request is looked at in this order: its shape, its key, the day, its
//! size, and only then what it says.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::body::{Body, Bytes, HttpBody};
use axum::extract::{Request, State};
use axum::http::header::{
    ACCESS_CONTROL_ALLOW_HEADERS, ACCESS_CONTROL_ALLOW_METHODS, ACCESS_CONTROL_ALLOW_ORIGIN,
    ACCESS_CONTROL_EXPOSE_HEADERS, ACCESS_CONTROL_REQUEST_METHOD, AUTHORIZATION, CACHE_CONTROL,
    CONNECTION, CONTENT_TYPE, HOST, ORIGIN,
};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode};
use axum::response::Response;
use http_body_util::BodyExt;
use nonlinear_wire::Ms;
use nonlinear_wire::carry::{
    APP_HEADERS, About, Allowance, CARRY, CARRY_HEADER, CarrierPart, DoorKey, Frame, KeyHash, Mark,
    May, NUMBER_MOST, No as Words, Of, PlaceId, PlaceNow, PutAnswer, Up, WAIT_MOST, bundle,
    unbundle,
};
use serde::Serialize;
use tokio::time::{Instant, timeout, timeout_at};

use crate::Settings;
use crate::boxes::{Boxes, No};
use crate::progress::Progress;
use crate::strangers::{Done, Strangers};

/// A connection can go away while the request is asleep.
struct Looking(Arc<std::sync::atomic::AtomicI64>);
impl Drop for Looking {
    fn drop(&mut self) {
        self.0.store(now(), Ordering::Relaxed);
    }
}

/// The body of a request. It has to be read to its end before the answer, also if nobody needs
/// it, or its rest would be taken for the next request on that connection.
enum Coming {
    More(Body),
    AllHere,
    GivenUp,
}

/// The longest JSON that says how a place is.
const PLACE_MOST: u64 = 1024 * 1024;
/// What the first part of an exchange, and the lengths of all, may have beside the frames.
const BESIDE: u64 = 1024 * 1024;
/// How long a body may take.
const PATIENCE: Duration = Duration::from_secs(60);
const DAY: Ms = 24 * 60 * 60 * 1000;

pub(crate) struct App {
    boxes: Mutex<Boxes>,
    pub(crate) stopped: tokio::sync::watch::Sender<bool>,
    pub(crate) settings: Settings,
    pub(crate) waiting: Arc<Strangers>,
    strangers: AtomicU64,
    /// How many requests this day has had, and when it ends.
    day: Mutex<(u64, Ms)>,
}

impl App {
    pub(crate) fn new(settings: Settings) -> App {
        let boxes = Boxes::new(settings.homes.clone(), settings.limits.clone());
        let waiting = Arc::new(Strangers::new(settings.strangers, settings.stranger_bytes));
        App {
            boxes: Mutex::new(boxes),
            stopped: tokio::sync::watch::Sender::new(false),
            settings,
            waiting,
            strangers: AtomicU64::new(0),
            day: Mutex::new((0, 0)),
        }
    }

    /// The boxes as they are now, without those whose time is over.
    pub(crate) fn boxes(&self) -> MutexGuard<'_, Boxes> {
        let mut boxes = lock(&self.boxes);
        boxes.sweep(now());
        boxes
    }

    pub(crate) fn refused(&self) {
        self.strangers.fetch_add(1, Ordering::Relaxed);
    }

    /// The day so far.
    pub(crate) fn day(&self) -> MutexGuard<'_, (u64, Ms)> {
        let mut day = lock(&self.day);
        if now() >= day.1 {
            *day = (0, (now() / DAY + 1) * DAY);
        }
        day
    }

    /// Counts one more. Strangers don't count, or they could use up a day.
    fn count(&self, key: &KeyHash, wants: &Wants) -> Result<(), No> {
        let mut day = self.day();
        if self
            .settings
            .requests_a_day
            .is_some_and(|most| day.0 >= most)
            // The home can still find and shut the door that used up the day.
            && !matches!(wants, Wants::Open(_) | Wants::Close(_))
            && !(matches!(wants, Wants::About) && self.settings.homes.contains(key))
        {
            return Err(No::UsedUp(day.1));
        }
        day.0 += 1;
        if wants.at_a_door().is_some() || matches!(wants, Wants::About) {
            self.boxes().count(key, wants.at_a_door(), day.1);
        }
        Ok(())
    }

    fn about(&self, key: &KeyHash) -> About {
        let mut parts = vec![
            CarrierPart::Box,
            CarrierPart::Wait,
            CarrierPart::Log,
            CarrierPart::Line,
            CarrierPart::Room,
        ];
        if self.settings.app.is_some() {
            parts.push(CarrierPart::App);
        }
        let mut limits = self.settings.limits.clone();
        let day = *self.day();
        if let Some(most) = self.settings.requests_a_day {
            limits.allowance.push(Allowance {
                of: Of::Requests,
                most,
                used: Some(day.0),
                ends_at: day.1,
            });
        }
        if !self.settings.homes.contains(key) {
            for allowance in &mut limits.allowance {
                allowance.used = None;
            }
        }
        let (live, live_today) = self.boxes().live_today(key, now());
        About {
            numbered: true,
            measured: true,
            live_today,
            live,
            requests_today: self.boxes().requests_today(key, day.1),
            speaks: vec![CARRY],
            program: "nonlinear-carrier".into(),
            version: env!("CARGO_PKG_VERSION").into(),
            parts,
            limits,
        }
    }
}

fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

pub(crate) fn now() -> Ms {
    let since = SystemTime::now().duration_since(UNIX_EPOCH);
    since.map_or(0, |since| {
        Ms::try_from(since.as_millis()).unwrap_or(Ms::MAX)
    })
}

/// What somebody wants, by the address alone.
enum Wants {
    About,
    Exchange,
    Open(PlaceId),
    Close(PlaceId),
    Put(PlaceId),
    After {
        place: PlaceId,
        from: Mark,
        looking: bool,
        wait: u64,
    },
    /// The question of a browser beforehand.
    Before(PlaceId),
}

impl Wants {
    fn read(parts: &Parts) -> Option<Wants> {
        let name = |text: &str| PlaceId::try_from(text.to_owned()).ok();
        let number = |text: &str| {
            if text.starts_with('+') || (text.starts_with('0') && text.len() > 1) {
                return None;
            }
            text.parse().ok().filter(|&n: &u64| n <= NUMBER_MOST)
        };
        let path: Vec<&str> = parts.uri.path().split('/').skip(1).collect();
        match (&parts.method, path.as_slice()) {
            (&Method::GET, ["v1", "about"]) => Some(Wants::About),
            (&Method::POST, ["v1", "exchange"]) => Some(Wants::Exchange),
            (&Method::PUT, ["v1", "place", place]) => name(place).map(Wants::Open),
            (&Method::DELETE, ["v1", "place", place]) => name(place).map(Wants::Close),
            (&Method::POST, ["v1", "place", place]) => name(place).map(Wants::Put),
            (&Method::OPTIONS, ["v1", "place", place]) => name(place).map(Wants::Before),
            (&Method::OPTIONS, ["v1", "place", place, "after", series, n]) => {
                number(series)?;
                number(n)?;
                name(place).map(Wants::Before)
            }
            (&Method::GET, ["v1", "place", place, "after", series, n]) => {
                let query = parts.uri.query().unwrap_or("");
                let asked = |name: &str| {
                    let mut pairs = query.split('&').filter_map(|pair| pair.split_once('='));
                    pairs.find(|(key, _)| *key == name).map(|(_, value)| value)
                };
                let wait = asked("wait").and_then(|wait| wait.parse().ok());
                Some(Wants::After {
                    place: name(place)?,
                    from: Mark {
                        series: i64::try_from(number(series)?).ok()?,
                        n: number(n)?,
                    },
                    looking: asked("looking") == Some("1"),
                    wait: wait.unwrap_or(0).min(WAIT_MOST),
                })
            }
            _ => None,
        }
    }

    /// The place, for the two calls that a page may make.
    fn at_a_door(&self) -> Option<&PlaceId> {
        match self {
            Wants::Put(place) | Wants::After { place, .. } => Some(place),
            _ => None,
        }
    }
}

pub(crate) async fn door(State(app): State<Arc<App>>, request: Request) -> Response {
    let progress = request
        .extensions()
        .get::<axum::extract::ConnectInfo<Progress>>()
        .map(|info| info.0.clone());
    let (parts, body) = request.into_parts();
    let mut body = if body.is_end_stream() {
        Coming::AllHere
    } else {
        Coming::More(body)
    };
    if let Some(progress) = &progress {
        progress.asked(!matches!(body, Coming::AllHere));
    }
    let mut answer = at_the_door(&app, parts, &mut body, progress.as_ref()).await;
    if let Some(progress) = &progress {
        progress.has_shown_no_key();
    }
    // Don't close on a sender that is still writing. A reset would hide the
    // refusal, including when the day starts again.
    let not_found = answer.status() == StatusCode::NOT_FOUND;
    let is_stranger = progress.as_ref().is_some_and(|it| it.guest.is_stranger());
    let wait = if not_found || is_stranger {
        app.settings.patience.unwrap_or(PATIENCE)
    } else {
        PATIENCE
    };
    let _ = read_with(&mut body, 0, &app, wait).await;
    if not_found || matches!(body, Coming::GivenUp) {
        let close = HeaderValue::from_static("close");
        answer.headers_mut().insert(CONNECTION, close);
    }
    if let Some(progress) = &progress {
        progress.answered(answer.status() == StatusCode::SWITCHING_PROTOCOLS);
    }
    answer
}

async fn at_the_door(
    app: &Arc<App>,
    mut parts: Parts,
    body: &mut Coming,
    progress: Option<&Progress>,
) -> Response {
    if parts.method == Method::GET
        && parts
            .uri
            .path_and_query()
            .is_some_and(|path| path.as_str() == "/v1/line")
        // What comes with it would be taken for the line's first bytes.
        && matches!(body, Coming::AllHere)
        && let Some(mut reply) = crate::boxes::lines::upgrade(app, &mut parts, progress).await
    {
        let headers = reply.headers_mut();
        headers.insert(CARRY_HEADER, HeaderValue::from(CARRY));
        let seconds = app
            .settings
            .message
            .map_or(HeaderValue::from_static("none"), |time| {
                HeaderValue::from(
                    time.as_secs()
                        .saturating_add(u64::from(time.subsec_nanos() != 0)),
                )
            });
        headers.insert(nonlinear_wire::carry::MESSAGE_HEADER, seconds);
        let piece = app
            .settings
            .limits
            .piece
            .unwrap_or(nonlinear_wire::carry::ANSWER_MOST);
        headers.insert(
            nonlinear_wire::carry::PIECE_HEADER,
            HeaderValue::from(piece),
        );
        headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
        return reply;
    }
    let path = parts.uri.path();
    if !path.starts_with("/v1/")
        && matches!(parts.method, Method::GET | Method::HEAD)
        && let Some(file) = file(app, path)
    {
        return file;
    }
    let mut page = None;
    let answer = match Wants::read(&parts) {
        Some(wants) => answer(app, &parts.headers, wants, body, &mut page, progress).await,
        None => Err(No::Nobody),
    };
    let mut answer = answer.unwrap_or_else(refusal);
    if answer.status() == StatusCode::NOT_FOUND {
        app.refused();
        if let Some(progress) = progress {
            progress.guest.is_a_stranger_again();
            progress.guest.has_done(Done::Nothing, 0);
        }
        // Whatever was found out about a page until then isn't said.
        page = None;
    }
    let headers = answer.headers_mut();
    headers.insert(CARRY_HEADER, HeaderValue::from(CARRY));
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    if let Some(page) = page {
        headers.insert(ACCESS_CONTROL_ALLOW_ORIGIN, page);
        let ours = HeaderValue::from_static(CARRY_HEADER);
        headers.insert(ACCESS_CONTROL_EXPOSE_HEADERS, ours);
    }
    answer
}

/// Does it. `page` becomes the address of the page that may read the answer.
async fn answer(
    app: &App,
    headers: &HeaderMap,
    wants: Wants,
    body: &mut Coming,
    page: &mut Option<HeaderValue>,
    progress: Option<&Progress>,
) -> Result<Response, No> {
    let origin = headers.get(ORIGIN);
    if let Wants::Before(place) = &wants {
        return before(app, place, headers);
    }
    let key = key(headers).ok_or(No::Nobody)?;
    who(app, &key, &wants)?;
    if let Some(origin) = origin {
        let place = wants.at_a_door().ok_or(No::Nobody)?;
        if is_named(app, place, origin) {
            *page = Some(origin.clone());
        } else if !is_own(origin, headers) {
            return Err(No::Nobody);
        }
    }
    if let Some(progress) = progress {
        progress.guest.is_known();
    }
    app.count(&key, &wants)?;
    let limits = &app.settings.limits;
    let piece = limits.piece.unwrap_or(u64::MAX);
    match wants {
        Wants::About => json(&app.about(&key)),
        Wants::Open(place) => {
            let as_it_is = read(body, PLACE_MOST, app).await?;
            let as_it_is: PlaceNow = serde_json::from_slice(&as_it_is)
                .map_err(|_| No::Misfit("That doesn't say how the place should be."))?;
            app.boxes().place(&key, place, as_it_is)?;
            Ok(nothing())
        }
        Wants::Close(place) => {
            let last = read(body, piece, app).await?;
            let last = (!last.is_empty()).then(|| Frame(last.into()));
            app.boxes().empty(&key, &place, last)?;
            Ok(nothing())
        }
        Wants::Put(place) => {
            let frame = Frame(read(body, piece, app).await?.into());
            // Its door may have been closed while this came in. `put` looks once more.
            let taken = app.boxes().put(&key, &place, frame)?;
            json(&PutAnswer { taken })
        }
        Wants::Exchange => {
            let most = limits.together().unwrap_or(u64::MAX);
            let up = read(body, most.saturating_add(BESIDE), app).await;
            let up = up.map_err(|no| match no {
                No::TooBig(_) => No::TooBig(most),
                no => no,
            })?;
            let size = up.len() as u64;
            let (up, frames) = unbundle::<Up>(&up).ok_or(No::Misfit(
                "That isn't a bundle, or a part of it is missing.",
            ))?;
            if size - frames.iter().map(Frame::len).sum::<u64>() > BESIDE {
                return Err(No::TooBig(most));
            }
            let mut down = app.boxes().exchange(&key, Up { frames, ..up }, now())?;
            down.strangers = app.strangers.load(Ordering::Relaxed);
            bundled(&down, &down.mail)
        }
        Wants::After {
            place,
            from,
            looking,
            wait,
        } => {
            let until = Instant::now() + Duration::from_secs(wait);
            let _looking = app.boxes().looks(&place, &key, looking).map(Looking);
            loop {
                let (frames, mut changed, deadline) = {
                    let boxes = app.boxes();
                    let (frames, changed) = boxes.after(&key, &place, from, now())?;
                    let deadline = boxes.until(&place).map_or(until, |end| {
                        let left = end.saturating_sub(now()).clamp(0, wait as Ms * 1000);
                        until.min(Instant::now() + Duration::from_millis(left as u64))
                    });
                    (frames, changed, deadline)
                };
                if !frames.frames.is_empty() || Instant::now() >= until {
                    return bundled(&frames, &frames.frames);
                }
                // It changed, the place is gone, or the time is over: look again.
                let _ = timeout_at(deadline, changed.changed()).await;
            }
        }
        Wants::Before(_) => Err(No::Nobody),
    }
}

/// Whether this key may do that at all.
fn who(app: &App, key: &KeyHash, wants: &Wants) -> Result<(), No> {
    let mut boxes = app.boxes();
    match wants {
        Wants::About => boxes.knows(key, now()).then_some(()).ok_or(No::Nobody),
        Wants::Exchange | Wants::Open(_) | Wants::Close(_) => boxes.home(key, now()),
        Wants::Put(place) => boxes.may(key, place, May::Put),
        Wants::After { place, .. } => boxes.may(key, place, May::Take),
        Wants::Before(_) => Err(No::Nobody),
    }
}

fn key(headers: &HeaderMap) -> Option<KeyHash> {
    let key = headers.get(AUTHORIZATION)?.to_str().ok()?;
    let key = DoorKey::try_from(key.strip_prefix("Bearer ")?.to_owned());
    Some(key.ok()?.hash())
}

/// Whether the home has named this address for its place.
fn is_named(app: &App, place: &PlaceId, origin: &HeaderValue) -> bool {
    let boxes = app.boxes();
    boxes
        .app_at(place)
        .is_some_and(|at| at.as_bytes() == origin.as_bytes())
}

/// Whether the page came from here.
pub(crate) fn is_own(origin: &HeaderValue, headers: &HeaderMap) -> bool {
    let origin = origin.to_str().ok();
    let origin = origin.and_then(|origin| Some(origin.split_once("://")?.1));
    origin.is_some() && origin == headers.get(HOST).and_then(|host| host.to_str().ok())
}

fn before(app: &App, place: &PlaceId, headers: &HeaderMap) -> Result<Response, No> {
    let origin = headers.get(ORIGIN).ok_or(No::Nobody)?;
    let method = headers.get(ACCESS_CONTROL_REQUEST_METHOD);
    let fits = method.is_some_and(|method| method == "GET" || method == "POST");
    if !fits || !is_named(app, place, origin) {
        return Err(No::Nobody);
    }
    let mut answer = nothing();
    let headers = answer.headers_mut();
    headers.insert(ACCESS_CONTROL_ALLOW_ORIGIN, origin.clone());
    let methods = HeaderValue::from_static("GET, POST");
    headers.insert(ACCESS_CONTROL_ALLOW_METHODS, methods);
    let allowed = HeaderValue::from_static("Authorization, Content-Type");
    headers.insert(ACCESS_CONTROL_ALLOW_HEADERS, allowed);
    Ok(answer)
}

/// The whole body, if it has at most so many bytes. What is too much is read and thrown away,
/// up to four pieces and a little, or the connection would break before the answer arrives.
async fn read(body: &mut Coming, most: u64, app: &App) -> Result<Bytes, No> {
    read_with(body, most, app, PATIENCE).await
}

async fn read_with(coming: &mut Coming, most: u64, app: &App, wait: Duration) -> Result<Bytes, No> {
    let together = app.settings.limits.together().unwrap_or(0);
    // Take it once. What wasn't read to its end by then never will be.
    let mut body = match std::mem::replace(coming, Coming::GivenUp) {
        Coming::More(body) => body,
        Coming::AllHere => {
            *coming = Coming::AllHere;
            return Ok(Bytes::new());
        }
        Coming::GivenUp => return Err(No::Nobody),
    };
    let patience = together.saturating_add(BESIDE).max(most);
    let all = async {
        let (mut kept, mut count) = (Vec::new(), 0);
        while let Some(part) = body.frame().await {
            let part = part.map_err(|_| No::Misfit("Not all of it arrived. Send it again."))?;
            let Ok(part) = part.into_data() else { continue };
            count += part.len() as u64;
            if count > patience {
                break;
            }
            if count <= most {
                kept.extend_from_slice(&part);
            } else {
                kept = Vec::new();
            }
        }
        if count <= patience {
            *coming = Coming::AllHere;
        }
        if count > most {
            return Err(No::TooBig(most));
        }
        Ok(kept.into())
    };
    let late = No::Misfit("It took too long to arrive. Send it again.");
    timeout(wait, all).await.unwrap_or(Err(late))
}

fn refusal(no: No) -> Response {
    let (status, words) = match no {
        // The one that everybody gets. It is made nowhere else.
        No::Nobody => {
            let mut nobody = nothing();
            *nobody.status_mut() = StatusCode::NOT_FOUND;
            return nobody;
        }
        No::Misfit(why) => {
            let why = Some(why.to_owned());
            (
                StatusCode::BAD_REQUEST,
                Words {
                    why,
                    ..Words::default()
                },
            )
        }
        No::TooBig(most) => {
            let most = Some(most);
            (
                StatusCode::PAYLOAD_TOO_LARGE,
                Words {
                    most,
                    ..Words::default()
                },
            )
        }
        No::UsedUp(until) => {
            let until = Some(until);
            (
                StatusCode::TOO_MANY_REQUESTS,
                Words {
                    until,
                    ..Words::default()
                },
            )
        }
        No::Full => (StatusCode::INSUFFICIENT_STORAGE, Words::default()),
    };
    let mut answer = json(&words).unwrap_or_else(|_| nothing());
    *answer.status_mut() = status;
    answer
}

fn nothing() -> Response {
    let mut answer = Response::new(Body::empty());
    *answer.status_mut() = StatusCode::NO_CONTENT;
    answer
}

fn with(bytes: impl Into<Body>, kind: &'static str) -> Response {
    let mut answer = Response::new(bytes.into());
    let headers = answer.headers_mut();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static(kind));
    answer
}

fn json(what: &impl Serialize) -> Result<Response, No> {
    let unwritten = |_| No::Misfit("The answer couldn't be written.");
    let bytes = serde_json::to_vec(what).map_err(unwritten)?;
    Ok(with(bytes, "application/json"))
}

fn bundled(first: &impl Serialize, frames: &[Frame]) -> Result<Response, No> {
    let unwritten = |_| No::Misfit("The answer couldn't be written.");
    let bytes = bundle(first, frames).map_err(unwritten)?;
    Ok(with(bytes, "application/octet-stream"))
}

fn file(app: &App, path: &str) -> Option<Response> {
    let (kind, bytes) = app.settings.app.as_ref()?.get(path)?;
    let mut answer = with(bytes, kind);
    for (name, value) in APP_HEADERS {
        let name = HeaderName::from_static(name);
        let value = HeaderValue::from_static(value);
        answer.headers_mut().insert(name, value);
    }
    Some(answer)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use nonlinear_wire::carry::{DoorHash, LOOKED_AT, PlaceKind};

    #[tokio::test]
    async fn only_plain_numbers_name_a_mark_in_an_address() {
        let key = DoorKey::random().unwrap();
        let name = PlaceId::random().unwrap();
        let app = Arc::new(App::new(Settings::new(vec![key.hash()])));
        let place = PlaceNow {
            kind: PlaceKind::Box,
            doors: vec![DoorHash {
                hash: key.hash(),
                may: May::Take,
                most: None,
                first: None,
                person: None,
            }],
            until: None,
            app_at: Some("https://app.example".into()),
        };
        app.boxes().place(&key.hash(), name.clone(), place).unwrap();
        for (mark, valid) in [
            ("0/0", true),
            ("5/7", true),
            ("+5/0", false),
            ("00/007", false),
            ("0/+5", false),
            ("0/07", false),
            ("0/9007199254740992", false),
        ] {
            for method in [Method::GET, Method::OPTIONS] {
                let request = Request::builder()
                    .method(method.clone())
                    .uri(format!("/v1/place/{}/after/{mark}", name.as_str()))
                    .header(ORIGIN, "https://app.example")
                    .header(ACCESS_CONTROL_REQUEST_METHOD, "GET")
                    .header(AUTHORIZATION, format!("Bearer {}", key.as_str()))
                    .body(Body::empty())
                    .unwrap();
                let answer = door(State(app.clone()), request).await;
                if valid {
                    assert!(answer.status().is_success());
                } else {
                    assert_eq!(answer.status(), StatusCode::NOT_FOUND, "{method} {mark}");
                    assert!(!answer.headers().contains_key(ACCESS_CONTROL_ALLOW_ORIGIN));
                }
            }
        }
    }

    #[tokio::test]
    async fn a_wait_that_was_dropped_counts_for_only_thirty_more_seconds() {
        let home = DoorKey::random().unwrap().hash();
        let key = DoorKey::random().unwrap();
        let name = PlaceId::random().unwrap();
        let app = Arc::new(App::new(Settings::new(vec![home.clone()])));
        let place = PlaceNow {
            kind: PlaceKind::Box,
            doors: vec![DoorHash {
                hash: key.hash(),
                may: May::Take,
                most: None,
                first: None,
                person: None,
            }],
            until: None,
            app_at: None,
        };
        app.boxes().place(&home, name.clone(), place).unwrap();
        let request = Request::builder()
            .uri(format!(
                "/v1/place/{}/after/0/0?wait=60&looking=1",
                name.as_str()
            ))
            .header(AUTHORIZATION, format!("Bearer {}", key.as_str()))
            .body(Body::empty())
            .unwrap();
        let waiting = door(State(app.clone()), request);
        assert!(timeout(Duration::from_millis(10), waiting).await.is_err());
        let looking = |at| {
            app.boxes()
                .exchange(&home, Up::default(), at)
                .unwrap()
                .looking
        };
        assert_eq!(looking(now()), [name]);
        assert!(looking(now() + LOOKED_AT).is_empty());
    }

    #[tokio::test]
    async fn everybody_gets_the_same_bytes_of_a_file() {
        let folder = std::env::temp_dir().join(PlaceId::random().unwrap().as_str());
        std::fs::create_dir(&folder).unwrap();
        std::fs::write(folder.join("index.html"), "x").unwrap();
        let mut settings = Settings::new(vec![]);
        settings.app = Some(crate::AppFiles::read(&folder).unwrap());
        std::fs::remove_dir_all(&folder).unwrap();
        let app = App::new(settings);
        // Both are held at once, or a second copy could get the address of the first.
        let mut held = Vec::new();
        for _ in 0..2 {
            let mut body = file(&app, "/").unwrap().into_body();
            held.push(body.frame().await.unwrap().unwrap().into_data().unwrap());
        }
        assert_eq!(held[0].as_ptr(), held[1].as_ptr());
    }

    #[tokio::test]
    async fn the_exchange_cant_spend_spare_frame_bytes_on_its_list() {
        let key = DoorKey::random().unwrap();
        let app = Arc::new(App::new(Settings::new(vec![key.hash()])));
        let mut json = vec![b' '; BESIDE as usize];
        json[..2].copy_from_slice(b"{}");
        let mut bytes = (json.len() as u32).to_be_bytes().to_vec();
        bytes.extend(json);
        let request = Request::builder()
            .uri("/v1/exchange")
            .method(Method::POST)
            .header(AUTHORIZATION, format!("Bearer {}", key.as_str()))
            .body(Body::from(bytes))
            .unwrap();
        let answer = door(State(app), request).await;
        assert_eq!(answer.status(), StatusCode::PAYLOAD_TOO_LARGE);
    }
}
