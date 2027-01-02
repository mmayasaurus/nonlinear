//! `GET /v1/changes?at=N`: the names of what changed, as soon as it did.
//!
//! There is no list of what each page still has to hear. Whoever changes something only
//! puts the number of the newest event where every page finds it. When a page can take
//! more, its own stream asks the store what changed since the number that it had last. So a
//! page that is slow, or hidden, costs nothing meanwhile and holds up nobody.

use std::collections::BTreeMap;
use std::convert::Infallible;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use axum::http::header::{CACHE_CONTROL, X_CONTENT_TYPE_OPTIONS};
use axum::http::{HeaderValue, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use futures_util::stream;
use nonlinear_core::{Changes, CoreError, Part, Store, random_bytes};
use nonlinear_wire::{Reply, hex};
use tokio::sync::{Notify, OwnedSemaphorePermit, Semaphore, watch};
use tokio::time::{Instant, sleep_until};
use uuid::Uuid;

use crate::door::{App, blocking, without_folder};
use crate::listen::Link;
use crate::refusal::Refusal;

/// A window follows changes on one connection and all its chats on another.
/// Leave room for the agents too.
const STREAMS: usize = 40;

/// How long a stream says nothing after it has said something. Many changes at once are
/// one message then, and nobody sees the difference.
const PAUSE: Duration = Duration::from_millis(50);

/// The one place that says that something changed.
pub(crate) struct Live {
    news: watch::Sender<News>,
    room: Arc<Semaphore>,
    /// The connections of the streams, so that none of them holds up the end.
    links: Arc<Mutex<BTreeMap<u64, Link>>>,
    /// A random word, another one at each start.
    pub(crate) life: String,
    /// Told when the regular jobs have something to do that shouldn't wait for their next round.
    pub(crate) jobs_wanted: Notify,
    pub(crate) waits: crate::waits::Waits,
    pub(crate) canvas_asks: crate::canvas_asks::CanvasAsks,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
struct News {
    /// The newest event that is known of.
    newest: i64,
    /// How often each part changed without an event.
    named: [u64; Part::ALL.len()],
    /// The server stops.
    over: bool,
}

impl Live {
    pub(crate) fn new() -> Result<Live, CoreError> {
        Ok(Live {
            news: watch::Sender::new(News::default()),
            room: Arc::new(Semaphore::new(STREAMS)),
            links: Arc::default(),
            life: hex(&random_bytes()?[..8]),
            jobs_wanted: Notify::new(),
            waits: crate::waits::Waits::default(),
            canvas_asks: Default::default(),
        })
    }

    /// Has every change told from now on.
    pub(crate) fn hear(self: &Arc<Self>, store: &Store) {
        let live = Arc::clone(self);
        store.when_changed(Box::new(move |newest| live.heard_of(newest)));
    }

    /// Notes the number of an event, and wakes every page. Whoever made the change waits
    /// for this, so it does nothing else. The numbers can come in any order.
    fn heard_of(&self, newest: i64) {
        self.news
            .send_modify(|news| news.newest = news.newest.max(newest));
    }

    /// Says that a part changed about which there is no event.
    pub(crate) fn name(&self, part: Part) {
        self.news.send_modify(|news| news.named[part as usize] += 1);
    }

    /// Ends all streams, and those that begin from now on.
    pub(crate) fn end(&self) {
        self.news.send_modify(|news| news.over = true);
        // One that nobody reads can't be told that it is over.
        let links = self.links.lock().unwrap_or_else(PoisonError::into_inner);
        links.values().for_each(Link::is_over);
    }

    /// A backup runs on its own thread and can stop looking between files.
    pub(crate) fn is_over(&self) -> bool {
        self.news.borrow().over
    }

    /// An event saved just before this subscription counts too.
    pub(crate) async fn after(&self, at: i64) {
        let mut news = self.news.subscribe();
        let _ = news.wait_for(|news| news.over || news.newest > at).await;
    }

    /// Waits until the server stops.
    pub(crate) async fn over(&self) {
        let mut news = self.news.subscribe();
        let _ = news.wait_for(|news| news.over).await;
    }

    /// What changed since an event, with the parts that changed without one since the
    /// server started.
    pub(crate) fn since(&self, store: &Store, at: i64) -> Result<Changes, CoreError> {
        let news = *self.news.borrow();
        let mut changes = store.changes_since(at)?;
        add_parts(&mut changes, &news.named, &[0; Part::ALL.len()]);
        Ok(changes)
    }
}

/// Adds the parts that were named since.
fn add_parts(changes: &mut Changes, now: &[u64], before: &[u64]) {
    for part in Part::ALL {
        if now[part as usize] != before[part as usize] && !changes.parts.contains(&part) {
            changes.parts.push(part);
        }
    }
    changes.parts.sort_unstable();
}

/// Refresh matches and drafts without sending the names of other issues or drafts.
pub(crate) fn for_quick(changes: &mut Changes) {
    changes.too_many |= !changes.issues.is_empty();
    changes.issues.clear();
    changes.drafts.clear();
    changes.said = None;
    changes.parts.retain(|part| {
        matches!(
            part,
            Part::Teams
                | Part::Projects
                | Part::Labels
                | Part::Crew
                | Part::Names
                | Part::Prefs
                | Part::Drafts
                | Part::Looks
        )
    });
}

/// One page that follows the changes.
struct Following {
    quick: bool,
    app: Arc<App>,
    news: watch::Receiver<News>,
    /// The last event that it was told of.
    at: i64,
    named: [u64; Part::ALL.len()],
    /// It has been told nothing yet. The first message comes at once, also if nothing
    /// changed: it says in which life of the server that is.
    first: bool,
    /// It hears nothing more before this.
    quiet_until: Instant,
    /// The small window draws nothing for anybody.
    _window: Option<crate::canvas_asks::AWindow>,
    _place: Place,
}

/// A stream's place among the others, given back when it ends.
pub(crate) struct Place {
    links: Arc<Mutex<BTreeMap<u64, Link>>>,
    number: u64,
    _room: OwnedSemaphorePermit,
}

impl Drop for Place {
    fn drop(&mut self) {
        let mut links = self.links.lock().unwrap_or_else(PoisonError::into_inner);
        links.remove(&self.number);
    }
}

/// Begins a stream with everything that changed since an event.
pub(crate) fn follow(
    app: &Arc<App>,
    query: Option<&str>,
    link: Option<&Link>,
    quick: bool,
) -> Result<Response, Refusal> {
    let (at, window) = at(query)?;
    let live = &app.live;
    let place = place(live, link)?;
    let following = Following {
        quick,
        app: Arc::clone(app),
        news: live.news.subscribe(),
        at,
        named: [0; Part::ALL.len()],
        first: true,
        quiet_until: Instant::now(),
        _window: (!quick).then(|| live.canvas_asks.a_window(window)),
        _place: place,
    };
    let messages = stream::unfold(following, |mut following| async move {
        let event = following.next().await?;
        Some((Ok::<_, Infallible>(event), following))
    });
    response(app, messages)
}

pub(crate) fn place(live: &Live, link: Option<&Link>) -> Result<Place, Refusal> {
    let room = Arc::clone(&live.room).try_acquire_owned().map_err(|_| {
        Refusal::new(
            StatusCode::SERVICE_UNAVAILABLE,
            format!(
                "Windows are using all {STREAMS} connections for updates. Close a window and try again."
            ),
        )
    })?;
    let place = {
        let mut links = live.links.lock().unwrap_or_else(PoisonError::into_inner);
        let number = links.last_key_value().map_or(0, |(last, _)| last + 1);
        let link = link.cloned().unwrap_or_default();
        link.takes_its_time();
        links.insert(number, link);
        Place {
            links: Arc::clone(&live.links),
            number,
            _room: room,
        }
    };
    Ok(place)
}

pub(crate) fn response(
    app: &App,
    messages: impl futures_util::Stream<Item = Result<Event, Infallible>> + Send + 'static,
) -> Result<Response, Refusal> {
    let beat = KeepAlive::new().interval(app.settings.beat);
    let mut response = Sse::new(messages).keep_alive(beat).into_response();
    let headers = response.headers_mut();
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    Ok(response)
}

/// The number in `?at=N`, which has to be there once. Our page adds the word that it goes by in
/// `PointAt`, as `&window=`, and nothing else can come with it.
fn at(query: Option<&str>) -> Result<(i64, Option<Uuid>), Refusal> {
    let query = query.and_then(|query| query.strip_prefix("at="));
    let (at, window) = match query.and_then(|query| query.split_once("&window=")) {
        Some((at, word)) => (Some(at), Some(Uuid::parse_str(word).ok())),
        None => (query, None),
    };
    at.filter(|at| !at.is_empty() && at.bytes().all(|b| b.is_ascii_digit()))
        .and_then(|at| at.parse().ok())
        .zip(window.map_or(Some(None), |word| word.map(Some)))
        .ok_or_else(|| {
            Refusal::invalid(
                "This address needs the number of the last event that is known, and nothing else, \
                 such as /v1/changes?at=0.",
            )
        })
}

impl Following {
    /// Waits for something to tell. Nothing once the stream is over.
    async fn next(&mut self) -> Option<Event> {
        loop {
            sleep_until(self.quiet_until).await;
            let news = *self.news.borrow_and_update();
            if news.over {
                return None;
            }
            if self.first || news.newest > self.at || news.named != self.named {
                return self.tell(news).await;
            }
            self.news.changed().await.ok()?;
        }
    }

    async fn tell(&mut self, news: News) -> Option<Event> {
        let (app, at) = (Arc::clone(&self.app), self.at);
        let changes = blocking(move || {
            app.in_place()?;
            let changes = app.store.changes_since(at).map_err(Refusal::from)?;
            // After the changes, so it is never older than they are.
            Ok((changes, app.store.newest().ok()))
        });
        let (mut changes, newest) = match changes.await {
            Ok(Ok(both)) => both,
            // The page asks again from the number it has, and hears why if it still
            // doesn't work.
            Ok(Err(why)) | Err(why) => {
                let why = without_folder(&self.app.store, &why.message);
                let log = &self.app.settings.log;
                log.line(format!("telling the window what changed failed: {why}"));
                return None;
            }
        };
        add_parts(&mut changes, &news.named, &self.named);
        if self.quick {
            for_quick(&mut changes);
        }
        (self.at, self.named, self.first) = (changes.at, news.named, false);
        self.quiet_until = Instant::now() + PAUSE;
        let message = Reply {
            filed: None,
            undo_event: None,
            nearly: false,
            held: None,
            ok: serde_json::to_value(changes).ok()?,
            notice: None,
            life: Some(self.app.live.life.clone()),
            newest,
        };
        Some(Event::default().data(serde_json::to_string(&message).ok()?))
    }
}

#[cfg(test)]
#[path = "live_tests.rs"]
mod live_tests;
