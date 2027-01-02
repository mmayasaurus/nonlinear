//! The one way in. Every request goes through `door`: where it was sent, which page
//! it comes from, whose key it brought, what it asks for, what is written down about it.

use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet};
use std::panic::AssertUnwindSafe;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI64};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::body::{Body, Bytes};
use axum::extract::{ConnectInfo, Request, State};
use axum::http::header::{
    CACHE_CONTROL, CONNECTION, CONTENT_LENGTH, CONTENT_TYPE, EXPECT, WWW_AUTHENTICATE,
    X_CONTENT_TYPE_OPTIONS,
};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode};
use axum::response::Response;
use futures_util::FutureExt;
use http_body_util::{BodyExt, LengthLimitError, Limited};
use nonlinear_core::{
    Actor, CoreError, Spot, StandDownCode, Store, cloud_folder, for_agent, random_bytes,
    without_path,
};
use nonlinear_wire::{
    CHALLENGE_HEADER, CopyKind, ErrorBody, FolderId, Health, MAX_CALL, MAX_FILE, Newest, Notice,
    Place, Process, Reply, ServerFile, hex,
};
use serde::Serialize;
use tokio::sync::{Notify, RwLock, Semaphore};
use tokio::time::timeout;
use tokio::{task, task_local};

use crate::accounts::Asked;
use crate::auth::{self, Address, Caller, No, Source, judge};
use crate::call::{Arrived, Beside, LookingUp, allowed, can_change};
use crate::copies::{Copies, When};
use crate::desk::Busy;
use crate::github::{Asking, GitHub};
use crate::inside::Inside;
use crate::keyring::KeyRing;
use crate::listen::Link;
use crate::live::Live;
use crate::log::Log;
use crate::look::Look;
use crate::programs::Places;
use crate::refusal::Refusal;
use crate::talk::own::Own;
use crate::turns::Turns;
use crate::usage::Counting;
use crate::watch::Watching;
use crate::window::Window;
use crate::{blobs, call, live, pages};

task_local! {
    /// Whether the request that is being answered is from somebody who isn't a window.
    static FOR_AGENT: Cell<bool>;
}

/// How many calls are worked on at once. A connection that ends makes room for
/// the next one, but what it asked for is still done.
const CALLS_AT_ONCE: usize = 100;

/// See `Process::find_all`.
pub type WhatRuns = fn(&[u32]) -> Option<Vec<Process>>;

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
    /// How long the companion of `non run` may say nothing, which speaks every minute, until its
    /// run counts as over. Only if nobody could say which process the program is.
    pub companion: Duration,
    /// How often a page that follows the changes gets a sign that all is well, while
    /// nothing changes.
    pub beat: Duration,
    /// Asks the system which of these processes run. Nothing if it doesn't say.
    pub what_runs: WhatRuns,
    /// An optional run for the browser's test copy.
    pub example_tasks: Option<(i64, Vec<nonlinear_wire::HookTask>)>,
    /// Looks up where a request comes from.
    pub look_up: fn(&Place) -> Result<Spot, CoreError>,
    /// How the files are watched where agents work.
    pub watching: Watching,
    /// Nonlinear's own window. Without one there is no page, and no key for it.
    pub window: Option<Window>,
    /// Where iCloud Drive is on this Mac, if anybody can say. The page about the backups
    /// looks whether that folder is there.
    pub cloud: Option<PathBuf>,
    /// How GitHub is asked. Usually nobody asks it.
    pub github: Asking,
    /// Where the AI programs and their settings are. Without it, no program is started and no
    /// settings are opened: only the finished app gets the real ones.
    pub places: Option<Places>,
    /// How often is looked for something new in the session files of the AI programs, as long as
    /// the owner wants tokens counted.
    pub counting: Duration,
    /// Without a provider the window can still read its chats.
    pub talk_with: Option<Arc<dyn crate::talk::TalkWith>>,
    /// What runs the owner's own models, besides what `places` has. For tests.
    pub engines: Vec<Arc<dyn crate::talk::engine::Engine>>,
    /// How much memory this computer has, in bytes, if it says so.
    pub memory: fn() -> Option<u64>,
    pub free_memory: fn() -> Option<u64>,
    /// How many at first. The owner can set another number.
    pub chats_at_once: usize,
    /// At first, as above. None keeps a quiet program until the server ends.
    pub keep_chat: Option<Duration>,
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
            companion: Duration::from_secs(3 * 60),
            beat: Duration::from_secs(15),
            what_runs: Process::find_all,
            example_tasks: None,
            look_up: Spot::look_up,
            watching: Watching::default(),
            window: None,
            cloud: cloud_folder(),
            github: Asking::default(),
            places: None,
            counting: Duration::from_secs(3 * 60),
            talk_with: None,
            engines: Vec::new(),
            memory: this_macs_memory,
            free_memory: crate::talk::run::free_memory,
            chats_at_once: 6,
            keep_chat: Some(Duration::from_secs(600)),
        }
    }
}

/// How much memory this Mac has, in bytes. It never changes while Nonlinear runs.
fn this_macs_memory() -> Option<u64> {
    #[cfg(target_os = "macos")]
    {
        use std::sync::OnceLock;

        use objc2_foundation::NSProcessInfo;

        static MEMORY: OnceLock<u64> = OnceLock::new();
        Some(*MEMORY.get_or_init(|| NSProcessInfo::processInfo().physicalMemory()))
    }
    #[cfg(not(target_os = "macos"))]
    None
}

/// Everything a request needs.
pub struct App {
    pub(crate) store: Arc<Store>,
    pub(crate) keys: KeyRing,
    pub(crate) safe: Arc<dyn crate::Safe>,
    pub(crate) settings: Settings,
    pub(crate) files: blobs::Places,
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
    /// Whether `after_going_back` has succeeded once in this run. Until then, each round tries
    /// again.
    pub(crate) settled_going_back: AtomicBool,
    /// Last answer still coming at startup, if marking it had to wait for a warning.
    pub(crate) interrupted_through: AtomicI64,
    pub(crate) review_through: i64,
    /// The runs of which nobody can say which process they are. The log has a line about each.
    pub(crate) unnamed: Mutex<BTreeSet<String>>,
    /// When the last full look at the running programs was saved, or -1 before the first.
    pub(crate) last_look: AtomicI64,
    /// What `server.json` says about this server.
    pub(crate) here: ServerFile,
    /// Says to every page what changed.
    pub(crate) live: Arc<Live>,
    pub(crate) running: crate::running::Tasks,
    /// What the Mac is busy with.
    pub(crate) busy: Busy,
    /// Copies of attachments, for other programs.
    pub(crate) copies: Copies,
    /// The backup that is open to look into, if one is.
    pub(crate) inside: Inside,
    pub(crate) practice: Arc<crate::practice::Practice>,
    pub(crate) practice_calls: tokio::sync::RwLock<()>,
    /// The link to GitHub.
    pub(crate) github: GitHub,
    /// What the AI programs said last.
    pub(crate) asked: Asked,
    /// The looks at the session files of the AI programs.
    pub(crate) counting: Counting,
    pub(crate) talks: crate::chats::Talks,
    pub(crate) previews: crate::bring::Previews,
    pub(crate) key_turns: crate::talk::keyed::Active,
    pub(crate) hosts: crate::keys::hosts::Hosts,
    pub(crate) balances: crate::keys::Asked,
    /// The owner's own models.
    pub(crate) own: Arc<Own>,
    /// What the owner chose for them in the Mac's own window.
    pub(crate) docs_pick: Mutex<Option<(String, nonlinear_core::docs_folders::DocsFolder)>>,
    pub(crate) picks: crate::talk::own_calls::Picks,
    /// Where requests come from, while that is looked up.
    pub(crate) looking_up: LookingUp,
    /// Which pages the owner opened lately, in `lately.json`.
    pub(crate) lately: crate::lately::Lately,
    pub(crate) find_code: crate::code::find::Searches,
    pub(crate) code_answers: Mutex<BTreeMap<crate::code::save::Target, bool>>,
    pub(crate) finder: crate::find::Finder,
}

/// What the log and the notice need to know about a request.
struct Seen {
    /// Only for choosing a notice. The log never sees it.
    spot: Option<Spot>,
    caller: Option<Caller>,
    name: &'static str,
    /// Whoever asked reads the answer. Without it, what the answer tells an agent doesn't
    /// count as told.
    is_read: bool,
}

/// What a request gets if it isn't refused.
pub(crate) enum Good {
    /// Goes into a `Reply`, which carries a notice for an agent. With it, what else the
    /// agent has to hear because of this answer.
    Answer(call::Answered),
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
        let keys = KeyRing::open(&store, &settings.log, settings.window.as_ref())?;
        let live = Arc::new(Live::new()?);
        let mut interrupted_through = 0;
        let mut review_through = 0;
        if !matches!(
            settings.window.as_ref().map(|w| w.copy),
            Some(
                nonlinear_wire::CopyKind::Backup { .. } | nonlinear_wire::CopyKind::Practice { .. }
            )
        ) {
            let marker = if store.work_stopped() {
                store.save_stop_file()
            } else {
                store.prepare_stop_file()
            };
            if marker.is_err() {
                settings.log.line("Nonlinear couldn’t prepare the stop file. Check the data folder and available space.");
            }
            let kept = &store.found().kept_chat_folders;
            if !kept.is_empty() {
                let numbers = kept
                    .iter()
                    .map(i64::to_string)
                    .collect::<Vec<_>>()
                    .join(", ");
                settings
                    .log
                    .line(format!("Chat folders kept after going back: {numbers}."));
            }
            // Even with no interrupted chats this writes to the log. If the
            // empty log is the only sign of a loss, tell_what_was_found goes first.
            if store.found().not_noted.is_none() {
                store.chats_were_cut_off()?;
                crate::chat_folders::clear_folders(&store, folder, &settings.log, |_| true);
            } else {
                (interrupted_through,review_through) = store.read(|conn| {
                    // The newest number: no answer and no refresh of a context is later than it.
                    // A review can be between assignment and queueing. Its
                    // revision, unlike a message ID, exists by then.
                    let sql = "SELECT coalesce(max(id), -1), (SELECT coalesce(max(id),0) FROM events) FROM chat_said";
                    Ok(conn.query_row(sql, [], |row| Ok((row.get(0)?,row.get(1)?)))?)
                })?;
            }
            crate::talk::run::end_leftovers(store.dir(), &settings.log);
            crate::code::runs::end_leftovers(store.dir(), &settings.log);
        }
        let safe = crate::safe_for(&store, &settings.log);
        let mut engines = settings.engines.clone();
        if let Some(places) = &settings.places {
            engines.push(Arc::new(crate::talk::Splash::new(places.clone())));
            engines.push(Arc::new(crate::talk::Llama::new(places.clone())));
            // As for launchers, a backup preview or a server without Places
            // must never ask a program that happens to be running here.
            if settings.window.as_ref().is_some_and(|window| {
                matches!(
                    window.copy,
                    nonlinear_wire::CopyKind::Everyday | nonlinear_wire::CopyKind::Test
                )
            }) {
                for kind in [
                    nonlinear_wire::EngineKind::Ollama,
                    nonlinear_wire::EngineKind::LmStudio,
                    nonlinear_wire::EngineKind::Address,
                ] {
                    if !engines.iter().any(|engine| engine.kind() == kind) {
                        engines.push(Arc::new(crate::talk::running::Running(
                            kind,
                            Arc::clone(&safe),
                        )));
                    }
                }
            }
        }
        live.hear(&store);
        Ok(App {
            github: GitHub::new(settings.github.clone(), settings.window.as_ref()),
            keys,
            running: crate::running::Tasks::new(store.now(), &settings),
            safe,
            store,
            settings,
            files: blobs::Places::default(),
            turns: Turns::default(),
            at_once: Arc::new(Semaphore::new(CALLS_AT_ONCE)),
            at_work: Arc::default(),
            moved: Arc::default(),
            news: Arc::default(),
            couldnt_forget: AtomicBool::default(),
            settled_going_back: AtomicBool::default(),
            interrupted_through: AtomicI64::new(interrupted_through),
            review_through,
            unnamed: Mutex::default(),
            last_look: AtomicI64::new(-1),
            here,
            live,
            busy: Busy::default(),
            copies: Copies::default(),
            inside: Inside::default(),
            practice: Default::default(),
            practice_calls: Default::default(),
            asked: Asked::default(),
            counting: Counting::default(),
            talks: crate::chats::Talks::default(),
            previews: crate::bring::Previews::default(),
            key_turns: Default::default(),
            hosts: Default::default(),
            balances: Default::default(),
            own: Arc::new(Own::new(engines)),
            docs_pick: Mutex::default(),
            picks: crate::talk::own_calls::Picks::default(),
            looking_up: LookingUp::default(),
            lately: crate::lately::Lately::default(),
            find_code: Default::default(),
            code_answers: Default::default(),
            finder: crate::find::Finder::default(),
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

    /// Whether this is a backup that was opened to look into, which is always a copy of it.
    /// None of Nonlinear's data in it changes, not even by itself.
    pub(crate) fn is_only_looked_at(&self) -> bool {
        let window = self.settings.window.as_ref();
        window.is_some_and(|window| matches!(window.copy, CopyKind::Backup { .. }))
    }

    /// Takes away the copies of attachments that nobody has touched, and writes down how
    /// many things stay. In a folder that isn't the one that was opened, it touches nothing.
    pub(crate) fn clear_copies(&self, when: When) {
        if !self.store.is_in_place() {
            return;
        }
        let left = self.copies.clear(&self.store, when);
        let things = match left.things {
            1 => "1 thing stays".to_owned(),
            some => format!("{some} things stay"),
        };
        let log = &self.settings.log;
        match when {
            // The stop goes on with it.
            When::Start if !left.all_seen => {}
            When::Stop { .. } if !left.all_seen => log.line(
                "there was no time to look at everything in the folder \"copies\". The next start \
                 goes on with it",
            ),
            _ if left.things == 0 => {}
            _ => log.line(format!(
                "{things} in the folder \"copies\", because Nonlinear only takes away what is \
                 still as it put it there"
            )),
        }
    }

    /// Whose key a request brought.
    async fn whose(self: &Arc<Self>, headers: &HeaderMap, from: Source) -> Result<Caller, Refusal> {
        let key = auth::key(headers)?.to_owned();
        let app = Arc::clone(self);
        let whose = move || {
            app.in_place()?;
            app.keys.whose(&app.store, &key).map_err(Refusal::from)
        };
        blocking(whose)
            .await??
            .ok_or_else(|| auth::unknown_key(from))
    }

    /// In words, why somebody can't have what they asked for.
    fn why_not(&self, no: No, address: Address) -> Refusal {
        match no {
            No::WebPage if self.settings.window.is_some() => Refusal::forbidden(format!(
                "Nonlinear doesn't answer web pages other than its own, which is at \
                 http://127.0.0.1:{}. Programs use the command instead.",
                self.here.port
            )),
            No::WebPage => {
                Refusal::forbidden("Nonlinear doesn't answer web pages. Use the command instead.")
            }
            No::Key => auth::unknown_key(Source::Program),
            No::OnlyTheWindow => call::only_the_window(),
            No::Nothing if address == Address::NoPage => pages::nothing_there(),
            No::Nothing => Refusal::new(
                StatusCode::NOT_FOUND,
                "Nonlinear has nothing at that address. The server may be older than the command \
                 that asked. Ask the owner to quit Nonlinear and open it again. Carry on with your work.",
            ),
        }
    }

    /// Finds out who sent a request and from where, and gives it to whatever it asks for,
    /// if they may have that.
    async fn answer(
        self: &Arc<Self>,
        request: &Parts,
        body: &mut Body,
        link: Option<&Link>,
        seen: &mut Seen,
    ) -> Result<Good, Refusal> {
        let headers = &request.headers;
        auth::at_the_right_door(request, self.here.port)?;
        let address = Address::of(request.uri.path(), self.settings.window.is_some());
        let from = auth::from(headers, self.here.port);
        // Switching off waits for calls already allowed, including files, to finish.
        let _practice = if self.is_practice() && matches!(from, Source::Program) {
            Some(self.practice_calls.read().await)
        } else {
            None
        };
        // Another page is nobody, whatever it brings along.
        let who = if address.needs_a_key() && matches!(from, Source::Program | Source::OurPage) {
            self.whose(headers, from).await.map(Some)
        } else {
            Ok(None)
        };
        let known = who.as_ref().ok().copied().flatten();
        // Also if it is refused, so that the log says whose it was.
        seen.caller = known;
        let _ = FOR_AGENT.try_with(|it| it.set(known.is_some_and(|who| !who.is_a_window())));
        // A request that needs no key says nothing about who is there.
        if let Some(link) = link
            && !matches!(who, Ok(None))
        {
            link.is_from(known);
        }
        judge(address, from, known).map_err(|no| match (no, who) {
            (No::Key, Err(why)) => why,
            (no, _) => self.why_not(no, address),
        })?;
        if let Some(needs) = address.needs() {
            can_change(self, needs)?;
            let who = known.ok_or_else(|| self.why_not(No::Key, address))?;
            allowed(who, needs)?;
        }
        only_by(request, &address.method())?;

        match (address, known) {
            (Address::Health, _) => {
                let health = self.health(headers)?;
                Ok(Good::Whole(json(StatusCode::OK, &health)))
            }
            (Address::Page, _) => {
                let store = Arc::clone(&self.store);
                let look = blocking(move || Look::chosen(&store)).await?;
                Ok(Good::Whole(pages::page(look)))
            }
            (Address::Frame, _) => pages::frame(request.uri.path()).map(Good::Whole),
            // The one file that isn't built: it says how the owner wants the page.
            (Address::Asset("look.css"), _) => {
                let store = Arc::clone(&self.store);
                let look = blocking(move || Look::chosen(&store)).await?;
                Ok(Good::Whole(pages::look(&look)))
            }
            (Address::Asset(name), _) => pages::asset(name).map(Good::Whole),
            (Address::Call, Some(caller)) => {
                let bytes = self.whole_call(headers, body, caller).await?;
                let call = blocking(move || Arrived::read(&bytes)).await?;
                // Before anything can go wrong with it.
                seen.name = call.as_ref().map_or(call::UNREADABLE, |call| call.name);
                let call = call?;
                seen.is_read = call.reads_refusal();
                let request = call.needs_event();
                let mut answer = call::answer(self, caller, call, link, &mut seen.spot).await?;
                if caller == Caller::Window
                    && let Some(request) = request
                {
                    let store = Arc::clone(&self.store);
                    answer.3 = blocking(move || store.owner_event(request))
                        .await??
                        .map(Beside::Undo);
                }
                seen.is_read = answer.1;
                Ok(Good::Answer(answer))
            }
            (Address::SaveFile, Some(caller)) => blobs::save(self, caller, headers, body).await,
            (Address::FetchFile(sha), Some(caller)) => {
                blobs::fetch(self, caller, headers, sha, request.uri.query()).await
            }
            (Address::Folder(n), Some(_)) => {
                crate::code::follow(self, n, request.uri.query(), link)
                    .await
                    .map(Good::Whole)
            }
            (Address::Words, Some(_)) => {
                crate::words::follow(self, request.uri.query(), link).map(Good::Whole)
            }
            (Address::Changes, Some(caller)) => {
                live::follow(self, request.uri.query(), link, caller == Caller::Quick)
                    .map(Good::Whole)
            }
            // `judge` has refused all of these.
            (Address::NoCall | Address::NoPage, _) | (_, None) => {
                Err(self.why_not(No::Nothing, address))
            }
        }
    }

    /// What this server says about itself. Whoever brings a challenge learns
    /// whether it is the one that wrote `server.json`, if they can read that. Its
    /// process number is for them too: whoever only knocks has no use for it.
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
            pid: proof.is_some().then_some(self.here.pid),
            proof,
        })
    }

    pub(crate) fn window_call_size(&self) -> usize {
        // A draft carries the starting text, the previous draft and the new text.
        // JSON.stringify can use six bytes for one character, plus the key and envelope.
        if self.settings.max_call == MAX_CALL {
            3 * 6 * nonlinear_wire::MAX_TEXT + 4096
        } else {
            self.settings.max_call
        }
    }

    /// The whole body of a call, if it isn't too long and arrives in time.
    async fn whole_call(
        &self,
        headers: &HeaderMap,
        body: &mut Body,
        caller: Caller,
    ) -> Result<Bytes, Refusal> {
        let max = if matches!(caller, Caller::Window | Caller::Quick) {
            self.window_call_size()
        } else {
            self.settings.max_call
        };
        let too_large = || {
            Refusal::too_large(format!(
                "The request exceeds the {} limit. Nothing changed. Attach long text as a file.",
                nonlinear_wire::size_down(max as u64)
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

    /// What an agent hasn't heard yet, apart from what `said` tells it in the same answer.
    /// Trouble with that never spoils an answer. Whoever isn't in the crew any more hears
    /// nothing, as with a key that isn't known.
    async fn notice(self: &Arc<Self>, seen: &mut Seen, said: Option<&str>) -> Option<Notice> {
        let Some(Caller::Crew(crew)) = seen.caller else {
            return None;
        };
        let is_read = seen.is_read;
        let spot = seen.spot.take()?;
        let (app, said) = (Arc::clone(self), said.map(str::to_owned));
        let look = move || {
            app.store.still_here(Actor::Crew(crew))?;
            // That it was told is noted, but not in a backup that is only looked into.
            match is_read && !app.is_only_looked_at() {
                true => app.store.notice_to_send(crew, Some(&spot), said.as_deref()),
                false => app.store.notice_after(crew, Some(&spot), said.as_deref()),
            }
        };
        let notice = blocking(look).await.ok()?.ok()?;
        if notice.as_ref().is_some_and(|n| n.stop.is_some()) {
            self.live.name(nonlinear_core::Part::Crew);
        }
        notice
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
    let working = link.as_ref().map(Link::working);
    let at_work = Arc::clone(&app.at_work).read_owned().await;
    let work = async move {
        let mut response = respond(&app, request, link.as_ref()).await;
        if link.is_some_and(|link| link.has_waited_enough()) {
            let close = HeaderValue::from_static("close");
            response.headers_mut().insert(CONNECTION, close);
        }
        drop(at_work);
        response
    };
    let work = task::spawn(FOR_AGENT.scope(Cell::new(false), work));
    let response = match work.await {
        Ok(response) => response,
        Err(_) => refused(Refusal::crashed(), None, None),
    };
    drop(working);
    // It is being answered until the last piece of a file is on its way.
    response.map(|body| {
        Body::new(body.map_err(move |error| {
            let _until_then = &answering;
            error
        }))
    })
}

/// The newest event, for the window. If it can't be read, the window is told nothing, and
/// knows as much as before: that is no reason to keep an answer from it.
async fn newest_of(app: &Arc<App>) -> Option<Newest> {
    let app = Arc::clone(app);
    blocking(move || app.store.newest()).await.ok()?.ok()
}

/// Answers a request, whatever becomes of it, and writes one line about it,
/// unless it was a health check that went well.
async fn respond(app: &Arc<App>, request: Request, link: Option<&Link>) -> Response {
    let started = Instant::now();
    let (request, mut body) = request.into_parts();
    let mut seen = Seen {
        spot: None,
        caller: None,
        name: Address::of(request.uri.path(), app.settings.window.is_some()).name(),
        is_read: false,
    };
    let answer = AssertUnwindSafe(app.answer(&request, &mut body, link, &mut seen))
        .catch_unwind()
        .await
        .unwrap_or_else(|_| Err(Refusal::crashed()));
    let life =
        matches!(seen.caller, Some(Caller::Window | Caller::Quick)).then(|| app.live.life.clone());
    let mut trouble = String::new();
    let response = match answer {
        Ok(Good::Whole(response)) => response,
        Ok(Good::Answer((ok, _, at, beside))) => {
            // `non rules` prints them all, and the notice doesn't say them a second time.
            let said = ok["text"].as_str().filter(|_| seen.name == "rules");
            let said = said.map(str::to_owned);
            let notice = app.notice(&mut seen, said.as_deref()).await;
            // A view and its history each name the event they actually saw.
            let newest = match life {
                Some(_) if at.is_some() || seen.name == "view" => at,
                Some(_) => newest_of(app).await,
                None => None,
            };
            let (held, filed, nearly, undo_event) = match beside {
                Some(Beside::Next(held, nearly)) => (held, None, nearly, None),
                Some(Beside::Filed(filed)) => (None, Some(filed), false, None),
                Some(Beside::Undo(event)) => (None, None, false, Some(event)),
                None => (None, None, false, None),
            };
            let reply = Reply {
                nearly,
                undo_event,
                ok,
                held,
                filed,
                notice,
                life,
                newest,
            };
            json(StatusCode::OK, &reply)
        }
        Err(refusal) => {
            if refusal.status == StatusCode::INTERNAL_SERVER_ERROR
                && !app.is_practice()
                && !seen.name.starts_with("practice ")
            {
                trouble = format!(": {}", without_folder(&app.store, &refusal.message));
            }
            read_the_rest(&request.headers, body);
            // A run kept out under this name can't hear or confirm the other run's news.
            let notice = if refusal.stand_down == Some(StandDownCode::NameInUse.name()) {
                None
            } else {
                app.notice(&mut seen, Some(&refusal.message)).await
            };
            refused(refusal, notice, life)
        }
    };
    // Programs ask that before each call, and an answer says nothing new.
    if seen.name == Address::Health.name() && response.status() == StatusCode::OK {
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

fn refused(refusal: Refusal, notice: Option<Notice>, life: Option<String>) -> Response {
    let mut response = json(
        refusal.status,
        &ErrorBody {
            stand_down: refusal.stand_down.map(str::to_owned),
            message: refusal.message,
            detail: refusal.detail,
            notice,
            life,
            nothing_done: refusal.nothing_done,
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
    let for_an_agent = FOR_AGENT.try_with(Cell::get).unwrap_or(false);
    let work = move || match for_an_agent {
        true => for_agent(work),
        false => work(),
    };
    task::spawn_blocking(work)
        .await
        .map_err(|_| Refusal::crashed())
}
