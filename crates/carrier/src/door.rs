//! The one way in. A request is looked at in this order: its shape, its key, the day, its
//! size, and only then what it says.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::body::{Body, Bytes};
use axum::extract::{Request, State};
use axum::http::header::{
    ACCESS_CONTROL_ALLOW_HEADERS, ACCESS_CONTROL_ALLOW_METHODS, ACCESS_CONTROL_ALLOW_ORIGIN,
    ACCESS_CONTROL_EXPOSE_HEADERS, ACCESS_CONTROL_REQUEST_METHOD, AUTHORIZATION, CACHE_CONTROL,
    CONTENT_TYPE, HOST, ORIGIN,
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
use crate::boxes::{Boxes, No, looks_until};

/// The longest JSON that says how a place is.
const PLACE_MOST: u64 = 1024 * 1024;
/// What the first part of an exchange, and the lengths of all, may have beside the frames.
const BESIDE: u64 = 1024 * 1024;
/// How long a body may take.
const PATIENCE: Duration = Duration::from_secs(60);
const DAY: Ms = 24 * 60 * 60 * 1000;

pub(crate) struct App {
    boxes: Mutex<Boxes>,
    settings: Settings,
    strangers: AtomicU64,
    /// How many requests this day has had, and when it ends.
    day: Mutex<(u64, Ms)>,
}

impl App {
    pub(crate) fn new(settings: Settings) -> App {
        let boxes = Boxes::new(settings.homes.clone(), settings.limits.clone());
        App {
            boxes: Mutex::new(boxes),
            settings,
            strangers: AtomicU64::new(0),
            day: Mutex::new((0, 0)),
        }
    }

    /// The boxes as they are now, without those whose time is over.
    fn boxes(&self) -> MutexGuard<'_, Boxes> {
        let mut boxes = lock(&self.boxes);
        boxes.sweep(now());
        boxes
    }

    /// The day so far.
    fn day(&self) -> MutexGuard<'_, (u64, Ms)> {
        let mut day = lock(&self.day);
        if now() >= day.1 {
            *day = (0, (now() / DAY + 1) * DAY);
        }
        day
    }

    /// Counts one more. Strangers don't count, or they could use up a day.
    fn count(&self) -> Result<(), No> {
        let mut day = self.day();
        if self
            .settings
            .requests_a_day
            .is_some_and(|most| day.0 >= most)
        {
            return Err(No::UsedUp(day.1));
        }
        day.0 += 1;
        Ok(())
    }

    fn about(&self) -> About {
        let mut parts = vec![CarrierPart::Box, CarrierPart::Wait];
        if self.settings.app.is_some() {
            parts.push(CarrierPart::App);
        }
        let mut limits = self.settings.limits.clone();
        if let Some(most) = self.settings.requests_a_day {
            let day = self.day();
            limits.allowance.push(Allowance {
                of: Of::Requests,
                most,
                used: Some(day.0),
                ends_at: day.1,
            });
        }
        About {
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

fn now() -> Ms {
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
        let path: Vec<&str> = parts.uri.path().split('/').skip(1).collect();
        match (&parts.method, path.as_slice()) {
            (&Method::GET, ["v1", "about"]) => Some(Wants::About),
            (&Method::POST, ["v1", "exchange"]) => Some(Wants::Exchange),
            (&Method::PUT, ["v1", "place", place]) => name(place).map(Wants::Open),
            (&Method::DELETE, ["v1", "place", place]) => name(place).map(Wants::Close),
            (&Method::POST, ["v1", "place", place]) => name(place).map(Wants::Put),
            (&Method::OPTIONS, ["v1", "place", place] | ["v1", "place", place, "after", _, _]) => {
                name(place).map(Wants::Before)
            }
            (&Method::GET, ["v1", "place", place, "after", series, n]) => {
                let number = |text: &str| text.parse().ok().filter(|&n: &u64| n <= NUMBER_MOST);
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
    let (parts, mut body) = request.into_parts();
    let path = parts.uri.path();
    if !path.starts_with("/v1/")
        && matches!(parts.method, Method::GET | Method::HEAD)
        && let Some(file) = file(&app, path)
    {
        return file;
    }
    let mut page = None;
    let answer = match Wants::read(&parts) {
        Some(wants) => answer(&app, &parts.headers, wants, &mut body, &mut page).await,
        None => Err(No::Nobody),
    };
    let mut answer = answer.unwrap_or_else(refusal);
    if answer.status() == StatusCode::NOT_FOUND {
        app.strangers.fetch_add(1, Ordering::Relaxed);
        // Whatever was found out about a page until then isn't said.
        page = None;
        let _ = read(&mut body, 0, &app).await;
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
    body: &mut Body,
    page: &mut Option<HeaderValue>,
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
    app.count()?;
    let limits = &app.settings.limits;
    let piece = limits.piece.unwrap_or(u64::MAX);
    match wants {
        Wants::About => json(&app.about()),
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
            app.boxes().empty(&key, &place, last, now())?;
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
            let (up, frames) = unbundle::<Up>(&up).ok_or(No::Misfit(
                "That isn't a bundle, or a part of it is missing.",
            ))?;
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
            let looks = |wait| if looking { looks_until(now(), wait) } else { 0 };
            app.boxes().looks(&place, looks(wait));
            loop {
                let (frames, mut changed) = app.boxes().after(&key, &place, from, now())?;
                if !frames.frames.is_empty() || Instant::now() >= until {
                    app.boxes().looks(&place, looks(0));
                    return bundled(&frames, &frames.frames);
                }
                // It changed, the place is gone, or the time is over: look again.
                let _ = timeout_at(until, changed.changed()).await;
            }
        }
        Wants::Before(_) => Err(No::Nobody),
    }
}

/// Whether this key may do that at all.
fn who(app: &App, key: &KeyHash, wants: &Wants) -> Result<(), No> {
    let mut boxes = app.boxes();
    match wants {
        Wants::About => boxes.knows(key).then_some(()).ok_or(No::Nobody),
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
fn is_own(origin: &HeaderValue, headers: &HeaderMap) -> bool {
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
async fn read(body: &mut Body, most: u64, app: &App) -> Result<Bytes, No> {
    let together = app.settings.limits.together().unwrap_or(0);
    let patience = together.max(most).saturating_add(BESIDE);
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
        if count > most {
            return Err(No::TooBig(most));
        }
        Ok(kept.into())
    };
    let late = No::Misfit("It took too long to arrive. Send it again.");
    timeout(PATIENCE, all).await.unwrap_or(Err(late))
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

fn with(bytes: Vec<u8>, kind: &'static str) -> Response {
    let mut answer = Response::new(Body::from(bytes));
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
    let mut answer = with(bytes.to_vec(), kind);
    for (name, value) in APP_HEADERS {
        let name = HeaderName::from_static(name);
        let value = HeaderValue::from_static(value);
        answer.headers_mut().insert(name, value);
    }
    Some(answer)
}
