//! The one way in. Every request goes through `door`: where it was sent, whose
//! key it brought, what it asks for, what is written down about it.

use std::panic::AssertUnwindSafe;
use std::sync::Arc;
use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

use axum::body::{Body, Bytes};
use axum::extract::{ConnectInfo, Request, State};
use axum::http::header::{
    CACHE_CONTROL, CONTENT_LENGTH, CONTENT_TYPE, EXPECT, WWW_AUTHENTICATE, X_CONTENT_TYPE_OPTIONS,
};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode};
use axum::response::Response;
use futures_util::FutureExt;
use http_body_util::{BodyExt, LengthLimitError, Limited};
use nonlinear_core::{CoreError, Spot, Store, random_bytes, without_path};
use nonlinear_wire::{
    CHALLENGE_HEADER, ErrorBody, FolderId, Health, MAX_CALL, MAX_FILE, Notice, Place, Reply,
    ServerFile, hex,
};
use serde::Serialize;
use serde_json::Value;
use tokio::sync::{Notify, RwLock, Semaphore};
use tokio::task;
use tokio::time::timeout;

use crate::auth::{self, Caller};
use crate::call::Arrived;
use crate::keyring::KeyRing;
use crate::listen::Link;
use crate::log::Log;
use crate::refusal::Refusal;
use crate::turns::Turns;
use crate::watch::Watching;
use crate::{blobs, call};

/// How many files may be on their way in at once. Each one keeps a thread busy,
/// and calls need threads too.
const FILES_AT_ONCE: usize = 16;

/// How many calls are worked on at once. A connection that ends makes room for
/// the next one, but what it asked for is still done.
const CALLS_AT_ONCE: usize = 100;

/// What the log calls a health check.
const HEALTH: &str = "health";

/// What can differ from one server to another. The usual values are what the
/// program uses. Tests need others.
#[derive(Debug, Clone)]
pub struct Settings {
    pub log: Log,
    /// The largest call and the largest file, in bytes.
    pub max_call: usize,
    pub max_file: u64,
    /// How long a sender may say nothing in the middle of something.
    pub patience: Duration,
    /// How long a connection may stay open with nothing moving on it, while no
    /// request is being answered.
    pub silence: Duration,
    /// How long one may stay open with one and the same request, in case that
    /// never gets an answer.
    pub longest: Duration,
    /// How long is waited for the calls that are still running when it stops.
    pub grace: Duration,
    /// How often there is a round of the regular jobs.
    pub every: Duration,
    /// Looks up where a request comes from.
    pub look_up: fn(&Place) -> Result<Spot, CoreError>,
    /// How the files are watched where agents work.
    pub watching: Watching,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            log: Log::standard(),
            max_call: MAX_CALL,
            max_file: MAX_FILE,
            patience: Duration::from_secs(30),
            silence: Duration::from_secs(60),
            longest: Duration::from_secs(10 * 60),
            grace: Duration::from_secs(5),
            every: Duration::from_secs(30),
            look_up: Spot::look_up,
            watching: Watching::default(),
        }
    }
}

/// Everything a request needs.
pub struct App {
    pub(crate) store: Arc<Store>,
    pub(crate) keys: KeyRing,
    pub(crate) settings: Settings,
    pub(crate) files: Semaphore,
    pub(crate) turns: Turns,
    /// A place for each call that is worked on.
    pub(crate) at_once: Arc<Semaphore>,
    /// Held to read by every request that is being answered, so that stopping can
    /// wait for the last one.
    pub(crate) at_work: Arc<RwLock<()>>,
    /// Told when a request finds that the data folder was moved.
    pub(crate) moved: Arc<Notify>,
    /// Told when a watch has something to say.
    pub(crate) news: Arc<Notify>,
    /// The note about what the owner has been told couldn't be taken away, and the log says
    /// why.
    pub(crate) couldnt_forget: AtomicBool,
    /// What `server.json` says about this server.
    pub(crate) here: ServerFile,
}

/// What the line in the log says about a request.
struct Seen {
    caller: Option<Caller>,
    name: &'static str,
}

/// What a request gets if it isn't refused.
pub(crate) enum Good {
    /// Goes into a `Reply`, which carries a notice for an agent.
    Answer(Value),
    /// As it is.
    Whole(Response),
}

impl App {
    /// Makes the keys that are missing. `port` is the one that requests come in
    /// on, which they have to name.
    pub fn new(store: Arc<Store>, port: u16, settings: Settings) -> Result<App, CoreError> {
        let folder =
            FolderId::of(store.dir()).map_err(|error| CoreError::Invalid(error.to_string()))?;
        let here = ServerFile {
            port,
            pid: std::process::id(),
            folder,
            secret: hex(&random_bytes()?),
        };
        Ok(App {
            keys: KeyRing::open(&store, &settings.log)?,
            store,
            settings,
            files: Semaphore::new(FILES_AT_ONCE),
            turns: Turns::default(),
            at_once: Arc::new(Semaphore::new(CALLS_AT_ONCE)),
            at_work: Arc::default(),
            moved: Arc::default(),
            news: Arc::default(),
            couldnt_forget: AtomicBool::default(),
            here,
        })
    }

    /// What answers requests.
    pub fn router(self: Arc<Self>) -> axum::Router {
        // One handler for everything, so that no address can miss a check.
        axum::Router::new().fallback(door).with_state(self)
    }

    /// Refuses to do anything once the data folder was moved or replaced, and has
    /// the server stopped. The database that is open and the files beside it
    /// would be in two places, and one of them may be somebody else's.
    pub(crate) fn in_place(&self) -> Result<(), Refusal> {
        let Some(moved) = self.store.moved() else {
            return Ok(());
        };
        self.moved.notify_one();
        Err(Refusal::moved(moved))
    }

    /// Looks up who sent a request, and gives it to whatever it asks for.
    async fn answer(
        self: &Arc<Self>,
        request: &Parts,
        body: &mut Body,
        link: Option<&Link>,
        seen: &mut Seen,
    ) -> Result<Good, Refusal> {
        auth::at_the_right_door(request, self.here.port)?;
        let path = request.uri.path();
        if path == "/v1/health" {
            only_by(request, &Method::GET)?;
            let health = self.health(&request.headers)?;
            return Ok(Good::Whole(json(StatusCode::OK, &health)));
        }
        let key = auth::key(&request.headers)?.to_owned();
        let app = Arc::clone(self);
        let whose = move || {
            app.in_place()?;
            app.keys.whose(&app.store, &key).map_err(Refusal::from)
        };
        let caller = blocking(whose).await??.ok_or_else(auth::unknown_key)?;
        seen.caller = Some(caller);
        if let Some(link) = link {
            link.has_good_key();
        }

        if path == "/v1/call" {
            only_by(request, &Method::POST)?;
            let bytes = self.whole_call(&request.headers, body).await?;
            let call = blocking(move || Arrived::read(&bytes)).await?;
            // Before anything can go wrong with it.
            seen.name = call.as_ref().map_or(call::UNREADABLE, |call| call.name);
            return call::answer(self, caller, call?).await.map(Good::Answer);
        }
        if path == "/v1/blobs" {
            only_by(request, &Method::PUT)?;
            return blobs::save(self, caller, &request.headers, body).await;
        }
        if let Some(sha) = path.strip_prefix("/v1/blobs/") {
            only_by(request, &Method::GET)?;
            return blobs::fetch(self, caller, &request.headers, sha).await;
        }
        Err(Refusal::new(
            StatusCode::NOT_FOUND,
            "Nonlinear has nothing at that address. The server may be older than the command that \
             asked. Stop the server, and start `nonlinear-server` again from the same version.",
        ))
    }

    /// What this server says about itself. Whoever brings a challenge learns
    /// whether it is the one that wrote `server.json`, if they can read that.
    fn health(&self, headers: &HeaderMap) -> Result<Health, Refusal> {
        let name = HeaderName::from_static(CHALLENGE_HEADER);
        let proof = if headers.contains_key(&name) {
            let proof = auth::only(headers, name).and_then(|bytes| self.here.proof(bytes));
            Some(proof.ok_or_else(|| {
                Refusal::invalid(format!(
                    "The header \"{CHALLENGE_HEADER}\" has to be there once, with 64 characters \
                     from 0 to 9 and a to f, or not at all."
                ))
            })?)
        } else {
            None
        };
        Ok(Health {
            name: "nonlinear".into(),
            version: env!("CARGO_PKG_VERSION").into(),
            pid: self.here.pid,
            proof,
        })
    }

    /// The whole body of a call, if it isn't too long and arrives in time.
    async fn whole_call(&self, headers: &HeaderMap, body: &mut Body) -> Result<Bytes, Refusal> {
        let max = self.settings.max_call;
        let too_large = || {
            Refusal::too_large(format!(
                "That is too long, so nothing was done. A call can be {} MB at most. Send a long \
                 text as a file, and attach that.",
                max.div_ceil(1024 * 1024)
            ))
        };
        if length(headers).is_some_and(|length| length > max as u64) {
            return Err(too_large());
        }
        let whole = Limited::new(body, max).collect();
        match timeout(self.settings.patience, whole).await {
            Err(_) => Err(Refusal::too_slow()),
            Ok(Ok(whole)) => Ok(whole.to_bytes()),
            Ok(Err(error)) if error.is::<LengthLimitError>() => Err(too_large()),
            Ok(Err(_)) => Err(Refusal::cut_off()),
        }
    }

    /// What an agent hasn't heard yet. Trouble with that never spoils an answer.
    async fn notice(self: &Arc<Self>, caller: Option<Caller>) -> Option<Notice> {
        let Some(Caller::Crew(crew)) = caller else {
            return None;
        };
        let app = Arc::clone(self);
        blocking(move || app.store.notice_for(crew))
            .await
            .ok()?
            .ok()?
    }
}

/// Text without the path of the data folder, for the log.
pub(crate) fn without_folder(store: &Store, message: &str) -> String {
    without_path(message, store.dir(), "(the data folder)")
}

/// Answers one request in a task of its own, which the connection only waits for.
/// If the sender goes away, the work goes on, and so it gets its line in the log.
async fn door(State(app): State<Arc<App>>, request: Request) -> Response {
    let link = request.extensions().get::<ConnectInfo<Link>>();
    let link = link.map(|ConnectInfo(link)| link.clone());
    let answering = link.as_ref().map(Link::answering);
    let at_work = Arc::clone(&app.at_work).read_owned().await;
    let work = task::spawn(async move {
        let response = respond(&app, request, link.as_ref()).await;
        drop(at_work);
        response
    });
    let response = match work.await {
        Ok(response) => response,
        Err(_) => refused(Refusal::crashed(), None),
    };
    // It is being answered until the last piece of a file is on its way.
    response.map(|body| {
        Body::new(body.map_err(move |error| {
            let _until_then = &answering;
            error
        }))
    })
}

/// Answers a request, whatever becomes of it, and writes one line about it,
/// unless it was a health check that went well.
async fn respond(app: &Arc<App>, request: Request, link: Option<&Link>) -> Response {
    let started = Instant::now();
    let (request, mut body) = request.into_parts();
    let mut seen = Seen {
        caller: None,
        name: address(request.uri.path()),
    };
    let answer = AssertUnwindSafe(app.answer(&request, &mut body, link, &mut seen))
        .catch_unwind()
        .await
        .unwrap_or_else(|_| Err(Refusal::crashed()));
    let mut trouble = String::new();
    let response = match answer {
        Ok(Good::Whole(response)) => response,
        Ok(Good::Answer(ok)) => {
            let notice = app.notice(seen.caller).await;
            json(StatusCode::OK, &Reply { ok, notice })
        }
        Err(refusal) => {
            if refusal.status == StatusCode::INTERNAL_SERVER_ERROR {
                trouble = format!(": {}", without_folder(&app.store, &refusal.message));
            }
            read_the_rest(&request.headers, body);
            let notice = app.notice(seen.caller).await;
            refused(refusal, notice)
        }
    };
    // Programs ask that before each call, and an answer says nothing new.
    if seen.name == HEALTH && response.status() == StatusCode::OK {
        return response;
    }
    let caller = seen.caller.map_or("nobody".into(), |who| who.to_string());
    app.settings.log.line(format!(
        "{caller} {} {} {} ms{trouble}",
        seen.name,
        response.status().as_u16(),
        started.elapsed().as_millis(),
    ));
    response
}

/// What the log calls an address, until it is known what the call is.
fn address(path: &str) -> &'static str {
    match path {
        "/v1/health" => HEALTH,
        "/v1/call" => "call",
        "/v1/blobs" => "save file",
        _ if path.starts_with("/v1/blobs/") => "fetch file",
        _ => "unknown address",
    }
}

/// Goes on taking what a refused sender is still sending, for a moment and into
/// nothing. If the connection closed on it instead, it might never see why.
fn read_the_rest(headers: &HeaderMap, mut body: Body) {
    const MOMENT: Duration = Duration::from_secs(2);
    // Whoever asked first whether to send it hasn't sent anything.
    if headers.contains_key(EXPECT) {
        return;
    }
    task::spawn(async move {
        let _ = timeout(MOMENT, async {
            while let Some(Ok(_)) = body.frame().await {}
        })
        .await;
    });
}

fn refused(refusal: Refusal, notice: Option<Notice>) -> Response {
    let mut response = json(
        refusal.status,
        &ErrorBody {
            stand_down: refusal.stand_down.map(str::to_owned),
            message: refusal.message,
            detail: refusal.detail,
            notice,
        },
    );
    if refusal.status == StatusCode::UNAUTHORIZED {
        let bearer = HeaderValue::from_static("Bearer");
        response.headers_mut().insert(WWW_AUTHENTICATE, bearer);
    }
    response
}

fn only_by(request: &Parts, method: &Method) -> Result<(), Refusal> {
    if request.method == method {
        return Ok(());
    }
    Err(Refusal::new(
        StatusCode::METHOD_NOT_ALLOWED,
        format!("That address only takes {method}."),
    ))
}

/// How long a body says it is, if it does.
pub(crate) fn length(headers: &HeaderMap) -> Option<u64> {
    headers.get(CONTENT_LENGTH)?.to_str().ok()?.parse().ok()
}

fn json(status: StatusCode, body: &impl Serialize) -> Response {
    let (status, bytes) = match serde_json::to_vec(body) {
        Ok(bytes) => (status, bytes),
        // Nothing that is sent holds what can't be written as JSON.
        Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, Vec::new()),
    };
    let mut response = Response::new(Body::from(bytes));
    *response.status_mut() = status;
    let headers = response.headers_mut();
    for (name, value) in [
        (CONTENT_TYPE, "application/json"),
        (X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (CACHE_CONTROL, "no-store"),
    ] {
        headers.insert(name, HeaderValue::from_static(value));
    }
    response
}

/// Runs what may wait for the disk away from what answers requests. A crash in
/// it is a refusal, and the server goes on.
pub(crate) async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> T + Send + 'static,
) -> Result<T, Refusal> {
    task::spawn_blocking(work)
        .await
        .map_err(|_| Refusal::crashed())
}
