//! A window's call and a program's answer meet here. Only these short turns
//! hold the lock. No pipe, page or reply from a model is waited for under it.
//! The queue is only for presses in this life of the server. After a restart only
//! what waited for an allowance to start again goes on, because the chat promised
//! it. Every other message waits for the owner.

use std::collections::{BTreeMap, VecDeque};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError, RwLock, TryLockError, Weak};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{ChatToRun, CoreError, Ctx, HeldChat, Store};
use nonlinear_wire::{
    CHATS_AT_ONCE, CHATS_KEEP, ChatEngine, ChatOp, ChatPlace, ChatSaid, ChatSetting, ChatState,
    ChatWait, MAX_TEXT, MORE, ModelView, NewChat, Part, SaidBy, SaidState, SignedIn, Tuning,
    UNTIL_QUIT,
};
use serde_json::{Value, json};
use tokio::sync::watch;

use crate::App;
use crate::refusal::Refusal;
use crate::talk::{Heard, ReplyTo, Said, Talk, TalkError, forms, own_calls};

#[path = "refresh.rs"]
mod refresh;
#[path = "runner.rs"]
pub(crate) mod runner;
#[path = "stop_all.rs"]
mod stop_all;

const ROOM: &str = "All other chats are busy. Nonlinear will send this message when one finishes.";
pub(crate) const FAILED: &str = "The program couldn't finish its reply. You can retry with this model or switch to another one.";
const COPY: &str = "This chat continued from Nonlinear's copy.";
const CHOOSE: &str = "That model isn't listed. Check the model list again.";
// Allow the whole Stop reply time and two more seconds for the system to
// end the group and reap the child. The reader drains separately.
pub(crate) const WAIT_FOR_PROGRAM: Duration =
    crate::programs::LAST_WORDS.saturating_add(Duration::from_secs(2));

#[derive(Default)]
pub(crate) struct Talks {
    book: Mutex<Book>,
    presses: Mutex<()>,
    ended: Condvar,
    looking: Mutex<()>,
    // Around each look at what is held and its save, so that an older look is never saved
    // after a newer one. Taken after a chat's gate and before the book.
    keeping: Mutex<()>,
    launching: RwLock<()>,
    pub(crate) news: watch::Sender<()>,
}

#[derive(Default)]
struct Book {
    #[cfg(test)]
    waiting_for_end: Option<std::sync::mpsc::Sender<()>>,
    paused: bool,
    // Calls and words in one chat have an order. Other chats never wait for it.
    gates: BTreeMap<i64, Weak<Mutex<()>>>,
    // A cancelled start keeps its place until its program has ended.
    starting: BTreeMap<i64, Arc<AtomicBool>>,
    // Until end returns the program can still write in both folders.
    stopping: BTreeMap<i64, Option<nonlinear_wire::WhichAccount>>,
    limits: BTreeMap<i64, Vec<(i64, nonlinear_wire::LimitView)>>,
    save_failed: bool,
    models: Vec<ModelView>,
    looked_at: Option<Instant>,
    invalidated: Option<Instant>,
    last_model: u32,
    // A Codex account has one process, however many threads it has.
    codex: BTreeMap<i64, Option<i64>>,
    running: BTreeMap<i64, Running>,
    work: BTreeMap<i64, Arc<runner::Work>>,
    reviews: BTreeMap<i64, (String, i64)>,
    rights: runner::Rights,
    waiting: VecDeque<(i64, Request)>,
    states: BTreeMap<i64, ChatState>,
    // The existing queue owns these messages until reset, Stop or a deliberate switch.
    held_for_limit: BTreeMap<i64, Held>,
    // As it was last saved, for the next start. Nothing until it is known.
    held_saved: Option<Vec<HeldChat>>,
    // Before the start has read what was saved, nothing may be written over it.
    held_read: bool,
    answers: BTreeMap<i64, Answer>,
    last: BTreeMap<i64, (i64, u32)>,
    refresh_at: BTreeMap<i64, Instant>,
    lookup: BTreeMap<i64, (i64, String)>,
    save_at: Option<Instant>,
    wake: Option<std::sync::mpsc::SyncSender<()>>,
}

struct Held {
    place: ChatPlace,
    /// Elapsed milliseconds, which no change of the clock moves.
    since: i64,
}

// Nobody said when it starts again. Ask once in a while, or the message would wait forever.
const ASK_AGAIN: i64 = 20 * 60_000;

struct Running {
    context: nonlinear_core::ChatContext,
    chat: i64,
    program: Box<dyn Talk>,
    root: Option<nonlinear_wire::Process>,
    account: Option<nonlinear_wire::WhichAccount>,
    spoke: bool,
    /// Its program went on in a copy of the chat that this one began in, so it knows the words.
    knows: bool,
    retire: bool,
    /// Elapsed milliseconds including sleep, also used to choose the quietest program.
    quiet_since: i64,
}

struct Answer {
    // Only stateless continuations need the preceding quoted lookup results.
    quotes: String,
    report: Option<nonlinear_core::fill::Report>,
    context: nonlinear_core::ChatContext,
    id: i64,
    piece: u32,
    words: String,
    letters: usize,
    ending: Option<SaidState>,
    note: Option<String>,
    refused: bool,
    // A reply may finish after the owner switched to a different account, key or Mac model.
    other_account: bool,
    // While say has the program in hand, it isn't in running.
    sending: Option<nonlinear_wire::WhichAccount>,
    // Stop holds the gate. From this byte on, it saves the words itself.
    stopping: Option<(std::sync::mpsc::SyncSender<bool>, usize)>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Request {
    Begin,
    Message(i64),
    Again { answer: i64, go_on: bool },
}

fn can_start(app: &App) -> bool {
    !app.asked.is_over() && !app.store.work_stopped() && app.store.permission_clock_ready()
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn try_gate(gate: &Mutex<()>) -> Option<MutexGuard<'_, ()>> {
    match gate.try_lock() {
        Ok(one) => Some(one),
        Err(TryLockError::WouldBlock) => None,
        Err(TryLockError::Poisoned(error)) => Some(error.into_inner()),
    }
}

impl Talks {
    pub(crate) fn reconsider_limit(&self, app: &App, place: ChatPlace) {
        let held: Vec<_> = {
            let book = self.book();
            book.held_for_limit
                .iter()
                .filter(|(_, held)| held.place == place)
                .map(|(&chat, _)| {
                    let promised = matches!(
                        book.state(chat),
                        ChatState::Waits(ChatWait::Limit { until: Some(_) })
                    );
                    (chat, promised)
                })
                .collect()
        };
        // A failed refresh must not shorten a known wait. An early reset does.
        let free: Vec<_> = held
            .into_iter()
            .filter(|&(chat, promised)| {
                !promised
                    || matches!(place, ChatPlace::Key { .. })
                    || app
                        .store
                        .chat_to_run(chat)
                        .and_then(|run| app.store.chat_has_room(&run))
                        .unwrap_or(false)
            })
            .collect();
        let mut book = self.book();
        for (chat, _) in free {
            // The owner can have stopped or switched it meanwhile.
            if book
                .held_for_limit
                .get(&chat)
                .is_some_and(|held| held.place == place)
            {
                book.held_for_limit.remove(&chat);
                book.set(app, chat, ChatState::Quiet);
            }
        }
        book.wake();
    }

    fn gate(&self, chat: i64) -> Arc<Mutex<()>> {
        let mut book = self.book();
        book.gates.retain(|_, gate| gate.strong_count() != 0);
        if let Some(gate) = book.gates.get(&chat).and_then(Weak::upgrade) {
            return gate;
        }
        let gate = Arc::new(Mutex::new(()));
        book.gates.insert(chat, Arc::downgrade(&gate));
        gate
    }

    fn refresh(&self, app: &App, chat: Option<(&ChatToRun, &AtomicBool)>) {
        let stop = chat.map_or(&app.asked.stop, |(_, stop)| stop);
        let needed = || {
            let book = self.book();
            !book.paused
                && can_start(app)
                && match chat {
                    Some((run, _)) => {
                        book.model_of(run).is_err()
                            || (is_an_own(&run.place) && book.looked_at.is_none())
                    }
                    None => {
                        book.models.is_empty()
                            || book
                                .looked_at
                                .is_none_or(|at| at.elapsed() >= Duration::from_secs(30))
                    }
                }
        };
        // A picker in another window can be waiting for a reply.
        if !needed() {
            return;
        }
        let Ok(_one) = crate::talk::while_running(&self.looking, stop) else {
            return;
        };
        if !needed() {
            return;
        }
        let started = Instant::now();
        // Whoever doesn't answer keeps what it offered last.
        let mut complete = true;
        let of_accounts = match &app.settings.talk_with {
            Some(provider) => app.store.accounts().ok().and_then(|accounts| {
                let mut all = Vec::new();
                for account in accounts {
                    if stop.load(Ordering::Relaxed) || !can_start(app) {
                        break;
                    }
                    // Mark this folder before checking that it is still listed.
                    let _checking = account.id.map(|id| app.asked.checking_sign_in(id));
                    if account.id.is_some() && !app.store.accounts().ok()?.contains(&account) {
                        continue;
                    }
                    match provider.models(&account, stop) {
                        Ok(models) => all.extend(models),
                        Err(_) => {
                            complete = false;
                            let place = ChatPlace::Account {
                                program: account.program,
                                account: account.id,
                            };
                            all.extend(
                                self.book()
                                    .models
                                    .iter()
                                    .filter(|m| m.place == place)
                                    .cloned(),
                            );
                        }
                    }
                }
                Some(all)
            }),
            None => Some(Vec::new()),
        };
        if stop.load(Ordering::Relaxed) {
            return;
        }
        let own = app.own.offered(&app.store).ok();
        let keyed = crate::keys::offered(&app.store);
        if of_accounts.is_none() && own.is_none() && keyed.is_err() {
            return;
        }
        let mut book = self.book();
        // One that didn't answer is asked again with the next look.
        let is_whole = complete && of_accounts.is_some() && own.is_some() && keyed.is_ok();
        let last = book.looked_at;
        let mut offered = Vec::new();
        for (is_own, new) in [(false, of_accounts), (true, own)] {
            offered.extend(new.unwrap_or_else(|| {
                let last = book.models.iter().filter(|m| is_an_own(&m.place) == is_own);
                last.cloned().collect()
            }));
        }
        offered.retain(|m| !matches!(m.place, ChatPlace::Key { .. }));
        if let Ok(keyed) = keyed {
            offered.extend(keyed);
        }
        let was = (!book.work.is_empty()).then(|| book.models.clone());
        book.offer(offered);
        // An open chat that works in a folder says what each new model may do there.
        if was.is_some_and(|was| was != book.models) {
            app.live.name(Part::Chats);
        }
        // A sign-in can finish while a different account is still being asked.
        if !is_whole || book.invalidated.is_some_and(|at| at >= started) {
            book.looked_at = last;
        }
    }

    pub(crate) fn picked(&self, app: &App, id: i64, name: &str) -> Result<ModelView, Refusal> {
        self.look_again();
        self.refresh(app, None);
        let mut picked = self
            .book()
            .models
            .iter()
            .find(|m| m.place == ChatPlace::Key { id } && m.name == name)
            .cloned()
            .ok_or_else(|| Refusal::invalid(CHOOSE))?;
        picked.usual = app.store.tuning_usual(&picked.place, name)?;
        Ok(picked)
    }

    /// After a change to the models or the settings they support.
    pub(crate) fn look_again(&self) {
        let mut book = self.book();
        book.looked_at = None;
        book.invalidated = Some(Instant::now());
    }

    /// The owner has started a model after all. Its chats don't ask any more.
    pub(crate) fn no_longer_waits_for(&self, app: &App, model: i64) {
        let mut book = self.book();
        let asks = ChatState::Waits(ChatWait::Start { model });
        let chats: Vec<_> = book.states.iter().filter(|(_, is)| **is == asks).collect();
        let chats: Vec<_> = chats.into_iter().map(|(chat, _)| *chat).collect();
        for chat in chats {
            book.set(app, chat, ChatState::Quiet);
        }
    }

    fn book(&self) -> MutexGuard<'_, Book> {
        lock(&self.book)
    }
}

fn is_an_own(place: &ChatPlace) -> bool {
    matches!(place, ChatPlace::Mac { .. })
}

impl App {
    /// Close the door before a window can hear that the server is stopping.
    pub(crate) fn stop_programs(&self) {
        let book = self.talks.book();
        book.cancel_starts();
        self.store.pause_removals(true);
        self.asked.stop();
        self.talks.ended.notify_all();
    }

    /// Call before preparing to go back to a backup, on the same blocking thread.
    /// Even if saving fails, nothing more starts until explicitly allowed.
    pub fn stop_chats(&self) -> Result<(), CoreError> {
        let (chats, running) = {
            let mut book = self.talks.book();
            self.store.pause_removals(self.asked.is_over());
            book.paused = true;
            book.work.clear();
            book.rights = runner::Rights::default();
            self.live.name(Part::Chats);
            self.talks.ended.notify_all();
            book.cancel_starts();
            for answer in book.answers.values() {
                if let Some((ack, _)) = &answer.stopping {
                    // Stop is waiting with the program in hand. End it now.
                    let _ = ack.try_send(false);
                }
            }
            let chats = book
                .gates
                .keys()
                .chain(book.running.keys())
                .chain(book.answers.keys())
                .chain(book.reviews.keys())
                .chain(book.waiting.iter().map(|(chat, _)| chat))
                .copied()
                .collect::<std::collections::BTreeSet<_>>();
            // A send may already be taking its message on disk. Leave it
            // its program until we have the chat's gate below.
            let runs = chats
                .iter()
                .filter_map(|&chat| {
                    if book.starting.contains_key(&chat) {
                        return None;
                    }
                    book.take_program(chat)
                })
                .collect::<Vec<_>>();
            (chats, runs)
        };
        // A stalled save must not leave the other programs running.
        for run in running {
            end_program(self, run);
        }
        // A call already in progress can still have a last word to save.
        let mut result = Ok(());
        for chat in chats {
            let gate = self.talks.gate(chat);
            let _one = lock(&gate);
            let how = if self.asked.is_over() {
                Stop::End
            } else {
                Stop::Pause
            };
            result = result.and(stop(self, chat, how));
        }
        // A program that was still starting has now seen the cancellation and ended.
        drop(
            self.talks
                .launching
                .write()
                .unwrap_or_else(PoisonError::into_inner),
        );
        // The clock or another start may already have taken a quiet program
        // out of the list. Its children must have ended before the copy too.
        let mut book = self.talks.book();
        while !book.stopping.is_empty() {
            book = self
                .talks
                .ended
                .wait(book)
                .unwrap_or_else(PoisonError::into_inner);
        }
        book.states.clear();
        book.held_for_limit.clear();
        // Keep the timer for a cancelled restore. A restored store clears pending jobs.
        drop(book);
        self.talks.news.send_replace(());
        result.and(self.store.chat_save().map(|_| ()))
    }

    /// Messages that waited for an allowance when the server ended. They wait on until the
    /// same moment, and nothing starts before.
    pub(crate) fn resume_held_chats(self: &Arc<Self>) {
        let read = self.queue_held_chats();
        if read.is_err() {
            self.settings
                .log
                .line("Couldn’t check which chats are waiting for more usage. Open those chats to send your messages.");
        }
        let mut book = self.talks.book();
        book.held_read = read.is_ok();
        if !book.waiting.is_empty() && book.clock(self).is_err() {
            drop(book);
            self.settings
                .log
                .line("Queued chats couldn't start. Press Continue to try again.");
        }
    }

    fn queue_held_chats(&self) -> Result<(), CoreError> {
        for chat in self.store.held_chats()?.into_iter().map(|one| one.chat) {
            // Stop has the gate until its press is saved. So look again in here.
            let gate = self.talks.gate(chat);
            let _one = lock(&gate);
            let held = self.store.held_chats()?;
            let Some(one) = held.into_iter().find(|one| one.chat == chat) else {
                continue;
            };
            let since = self.store.elapsed().1;
            let mut book = self.talks.book();
            if book.paused || self.asked.is_over() {
                return Ok(());
            }
            // Stop all blocks the work under this same lock.
            if self.store.work_stopped() {
                drop(book);
                return forget_held(self, None);
            }
            // A window can have been quicker.
            if book.waiting.iter().any(|(id, _)| *id == chat) {
                continue;
            }
            let place = one.place;
            book.remember(chat, place);
            for id in one.said {
                book.enqueue(chat, Request::Message(id));
            }
            book.held_for_limit.insert(chat, Held { place, since });
            let wait = ChatWait::Limit { until: one.until };
            book.set(self, chat, ChatState::Waits(wait));
        }
        Ok(())
    }

    /// Only presses still in this server's queue can go on.
    pub fn allow_chats(self: &Arc<Self>) {
        let mut book = self.talks.book();
        if !self.asked.is_over() && !self.store.is_going_back() {
            self.store.allow_removals();
            book.paused = false;
            // A first message can have been saved just as the pause began.
            if (!book.waiting.is_empty() || !book.refresh_at.is_empty())
                && book.clock(self).is_err()
            {
                drop(book);
                self.settings
                    .log
                    .line("Queued chats couldn't start. Press Continue to try again.");
                return;
            }
            book.wake();
        }
    }
}

// Opening settings must not start a program, ask it about a sign-in, or call a provider.
// Prefer the model names already offered for each account. Until the first catalog is
// available, use the programs configured here and installed on this Mac.
fn permission_settings(app: &App) -> Result<nonlinear_wire::PermissionSettings, CoreError> {
    use nonlinear_core::permissions::family;
    let mut ais = std::collections::BTreeSet::new();
    let places = app.settings.places.as_ref();
    let catalogs = {
        let book = app.talks.book();
        book.models
            .iter()
            .filter_map(|m| match m.place {
                ChatPlace::Account { .. } => Some((m.place, family(m.place, &m.name))),
                _ => None,
            })
            .collect::<Vec<_>>()
    };
    for account in app.store.accounts()? {
        let program = account.program;
        if app.asked.signed_out(program, account.id) {
            continue;
        }
        let place = ChatPlace::Account {
            program,
            account: account.id,
        };
        let mut known = catalogs
            .iter()
            .filter(|(p, _)| *p == place)
            .filter_map(|(_, ai)| *ai)
            .peekable();
        if known.peek().is_some() {
            ais.extend(known);
        } else if places.is_some_and(|p| p.has(program))
            && let Some(ai) = family(place, "")
        {
            ais.insert(ai);
        }
    }
    for (id, model, _) in app.store.key_picks()? {
        if let Some(ai) = family(ChatPlace::Key { id }, &model) {
            ais.insert(ai);
        }
    }
    if let Some(model) = app.store.mac_models()?.iter().find(|m| !m.is_away) {
        ais.extend(family(ChatPlace::Mac { model: model.id }, &model.name));
    }
    Ok(nonlinear_wire::PermissionSettings {
        can_work: runner::trial(app),
        ais: ais.into_iter().map(str::to_owned).collect(),
    })
}

pub(crate) fn answer(app: &Arc<App>, ctx: &Ctx, op: ChatOp) -> Result<Value, Refusal> {
    let talks = &app.talks;
    let store = &app.store;
    let number = match &op {
        ChatOp::List(find) => {
            let mut list = store.chats(find)?;
            let book = talks.book();
            let working: Vec<_> = list
                .chats
                .iter_mut()
                .filter_map(|row| {
                    row.state = book.state(row.id);
                    book.work.get(&row.id).map(|work| (row, Arc::clone(work)))
                })
                .collect();
            drop(book);
            fill_work(store, working)?;
            return Ok(json!(list));
        }
        ChatOp::Open {
            chat,
            before,
            if_here,
        } => {
            let mut page = match store.chat(*chat, *before) {
                Err(CoreError::NotFound(_)) if *if_here == Some(true) => return Ok(Value::Null),
                result => result?,
            };
            let book = talks.book();
            page.chat.state = book.state(*chat);
            if let Some(((at, limit), others)) =
                book.limits.get(chat).and_then(|all| all.split_last())
            {
                page.limit = Some(limit.clone());
                page.limit_at = Some(*at);
                page.other_limits = others
                    .iter()
                    .filter(|(then, _)| {
                        store.now().saturating_sub(*then) <= nonlinear_wire::USAGE_OLD
                    })
                    .map(|(_, one)| one.clone())
                    .collect();
            }
            if let Some(answer) = book.answers.get(chat)
                && let Some(said) = page.said.iter_mut().find(|s| s.id == answer.id)
            {
                said.words.clone_from(&answer.words);
                if let Some(report) = &answer.report
                    && page.chat.place == report.usage.place
                    && page.chat.model == report.usage.requested
                    && let Some(reading) = report.readings.last()
                {
                    page.fill = match reading {
                        nonlinear_core::fill::Reading::Current(fill) => {
                            Some(nonlinear_wire::Fill {
                                shortened: page.fill.as_ref().map_or(0, |f| f.shortened),
                                ..fill.clone()
                            })
                        }
                        nonlinear_core::fill::Reading::Shortened { .. } => None,
                    };
                }
            }
            let work = book.work.get(chat).cloned();
            let live = book
                .answers
                .get(chat)
                .and_then(|a| Some((a.id, a.report.clone()?)));
            drop(book);
            if page.refresh.is_none()
                && let Some((said, report)) = live
                && page.chat.place == report.usage.place
                && page.chat.model == report.usage.requested
            {
                page.refresh = app.store.refresh_soon(*chat, said, &report)?;
            }
            if let Some(work) = work {
                fill_work(store, vec![(&mut page.chat, Arc::clone(&work))])?;
                work.fill(app, &mut page);
                if before.is_none() && page.chat.work.is_some() {
                    page.switch_off = store.switch_off(*chat)?.map(str::to_owned);
                    if page.switch_off.is_none() {
                        page.switches = Some(work.switches(app)?);
                    }
                }
                if let Some(note) = page.boundary {
                    page.can_go_back = store
                        .chat_to_run_in(*chat, Some(work.project()))
                        .ok()
                        .and_then(|run| work.earlier(note, work.limited(run.context)))
                        .map(|_| true);
                }
            }
            return Ok(json!(page));
        }
        ChatOp::Permissions => return Ok(json!(permission_settings(app)?)),
        ChatOp::WhoWorks => return Ok(json!(talks.book().running.keys().collect::<Vec<_>>())),
        ChatOp::Models => {
            if talks.book().paused || app.is_only_looked_at() {
                return Ok(json!([]));
            }
            talks.refresh(app, None);
            let mut models = talks.book().models.clone();
            for model in &mut models {
                model.can_work = runner::available(app, model.place).then_some(true);
                let usual = store.tuning_usual(&model.place, &model.name)?;
                model.usual.0.extend(usual.0);
            }
            return Ok(json!(models));
        }
        ChatOp::WorkPane { chat, project } => return runner::show(app, ctx, *chat, *project),
        ChatOp::Plan { project } => return Ok(json!(store.plan_chat(ctx, *project)?)),
        ChatOp::Offers { chat } => return Ok(json!(store.offers(ctx, *chat)?)),
        ChatOp::TakeOffer { id, seal, taken } => {
            return Ok(json!(store.take_offer(ctx, *id, seal, taken.clone())?));
        }
        ChatOp::LeaveOffer { id, seal } => {
            return Ok(json!(store.leave_offer(ctx, *id, seal)?));
        }
        // Neither asks a program anything, so neither waits for an answer that is coming.
        ChatOp::Branch { chat, said } => {
            return Ok(json!(store.chat_branch(ctx, *chat, *said)?));
        }
        ChatOp::TurnFile { chat, said, path } => {
            return Ok(json!(crate::code::of_turn(store, *chat, *said, path)?));
        }
        ChatOp::TurnFiles { chat, said, from } => {
            return Ok(json!(store.turn_files(*chat, *said, *from)?));
        }
        ChatOp::Suggestion { id, put } => {
            return Ok(json!(store.chat_suggestion(ctx, id, put.as_ref())?));
        }
        ChatOp::SaidAt { said } => return Ok(json!(store.said_at(ctx, *said)?)),
        ChatOp::Chapter {
            chat,
            said,
            was,
            name,
        } => return Ok(json!(store.chat_chapter(ctx, *chat, *said, was, name)?)),
        ChatOp::New { .. } | ChatOp::Usual { .. } | ChatOp::Lead { .. } => 0,
        ChatOp::Refresh { chat, .. }
        | ChatOp::Say { chat, .. }
        | ChatOp::GoOn { chat }
        | ChatOp::AskAgain { chat }
        | ChatOp::Stop { chat }
        | ChatOp::Rename { chat, .. }
        | ChatOp::Tune { chat, .. }
        | ChatOp::Model { chat, .. } => *chat,
        ChatOp::BringLook { .. } => {
            return Err(Refusal::invalid("Choose the conversations in the window."));
        }
        ChatOp::BringIn {
            batch,
            choices,
            keep,
        } => return crate::bring::bring(app, ctx, batch, choices, *keep),
        ChatOp::BringFind { batch, words } => return crate::bring::find(app, batch, words),
        ChatOp::BringForget { batch } => {
            crate::bring::forget(app, batch);
            return Ok(Value::Null);
        }
        ChatOp::KeepConversations { seen } => {
            let changes = store.keep_conversations(ctx, seen)?;
            if !seen.due.is_empty() {
                app.talks.after_undo(app);
            }
            return Ok(json!(changes));
        }
        ChatOp::Kept {
            days,
            also_begun_here,
        } => return Ok(json!(store.kept_chats(*days, *also_begun_here)?)),
        ChatOp::MacEngines
        | ChatOp::MacModels
        | ChatOp::MacRefresh
        | ChatOp::MacPick { .. }
        | ChatOp::MacAdd { .. }
        | ChatOp::MacChange { .. }
        | ChatOp::MacStart { .. }
        | ChatOp::MacStop { .. }
        | ChatOp::MacUnload { .. }
        | ChatOp::MacBefore { .. }
        | ChatOp::MacDismiss { .. }
        | ChatOp::MacDiscover { .. }
        | ChatOp::MacLlama
        | ChatOp::MacKey { .. } => return own_calls::answer(app, ctx, op),
    };
    let before = store.before_pause();
    // This look only warms the list. The first call may finish and the
    // chat go to the trash before we reach the gate.
    if matches!(op, ChatOp::Tune { .. })
        && !store.has_answered(ctx)?
        && let Ok(run) = store.chat_to_run(number)
    {
        talks.refresh(app, Some((&run, &app.asked.stop)));
    }
    let gate = talks.gate(number);
    let one = lock(&gate);
    if talks.book().paused || app.asked.is_over() {
        return Err(CoreError::Stopping.into());
    }
    // A repeated call gets its first receipt, even after a restart. It gives
    // no permission to start a second program or send another message.
    let repeat = store.has_answered(ctx)?;
    let choice = |model, tuning: Option<&Tuning>| -> Result<_, Refusal> {
        if repeat {
            return Ok(None);
        }
        let m = talks.book().choice(model)?.clone();
        if let Some(tuning) = tuning {
            check(&m, tuning)?;
        }
        Ok(Some(NewChat {
            model: m.name,
            place: m.place,
        }))
    };
    // Both the project picker and the chat picker can change the account.
    let switching = |chat, run: &ChatToRun, new: &NewChat| -> Result<bool, Refusal> {
        let different = run.place != new.place || run.model != new.model;
        if different && talks.book().work.contains_key(&chat) {
            return Err(Refusal::invalid(
                "This chat has folder access. Open the chat and click the model name to choose another model.",
            ));
        }
        Ok(different)
    };
    let in_background = matches!(op, ChatOp::New { .. } | ChatOp::Say { .. });
    let mut send_to = match op {
        ChatOp::Say { chat, .. } | ChatOp::GoOn { chat } | ChatOp::AskAgain { chat } => Some(chat),
        _ => None,
    };
    if !repeat
        && let Some(chat) = send_to
        && let Ok(run) = store.chat_to_run(chat)
    {
        talks.book().remember(chat, run.place);
    }
    let result = match op {
        ChatOp::Refresh { chat, last, action } => {
            refresh::act(app, ctx, chat, last, &action, repeat)?;
            Value::Null
        }
        ChatOp::Lead {
            project,
            crew,
            model,
            tuning,
        } => {
            let new = choice(model, Some(&Tuning::default().changed(&tuning)))?;
            // Gate zero serializes creation. An existing chat also has its own
            // gate so its next message cannot go to the previous account.
            let current = if repeat {
                None
            } else {
                store.plan_chat(ctx, project)?
            };
            let gate = current.map(|id| talks.gate(id));
            let _hold = gate.as_ref().map(|gate| lock(gate));
            let was = current.map(|id| store.chat_to_run(id)).transpose()?;
            if let (Some(chat), Some(run), Some(new)) = (current, &was, &new) {
                switching(chat, run, new)?;
            }
            let chat = store.lead_chat(ctx, project, crew, model, new.as_ref(), &tuning)?;
            if let Some(new) = new {
                let different = was.is_some() && was != Some(store.chat_to_run(chat)?);
                chose_model(app, chat, new.place, different);
            }
            json!(chat)
        }
        ChatOp::New {
            model,
            tuning,
            for_work,
        } => {
            let settings = tuning
                .as_ref()
                .map(|change| Tuning::default().changed(change));
            let new = choice(model, settings.as_ref())?;
            let chat = store.chat_new_from_list(ctx, model, new.as_ref(), tuning.as_ref())?;
            let mut book = talks.book();
            if !repeat && !book.paused && !store.work_stopped() {
                if let Some(new) = new {
                    book.remember(chat, new.place);
                }
                if for_work != Some(true) {
                    book.waiting.push_back((chat, Request::Begin));
                    send_to = Some(chat);
                }
            }
            json!(chat)
        }
        ChatOp::Say {
            chat,
            words,
            files,
            drawings,
            purpose,
        } => {
            let sent = store.chat_reply(
                ctx,
                chat,
                &words,
                &files,
                drawings.as_deref().unwrap_or_default(),
                purpose,
            )?;
            if !repeat {
                let mut book = talks.book();
                if store.work_stopped() {
                    return Ok(json!(sent));
                }
                for &id in sent.waiting.iter().chain([&sent.said]) {
                    book.enqueue(chat, Request::Message(id));
                }
            }
            json!(sent)
        }
        ChatOp::GoOn { chat } | ChatOp::AskAgain { chat } => {
            let (chosen, waiting) = store.chat_resume(ctx, chat)?;
            if !repeat {
                queue_resume(
                    app,
                    chat,
                    chosen,
                    waiting,
                    matches!(op, ChatOp::GoOn { .. }),
                )?;
            }
            json!(chosen)
        }
        ChatOp::Stop { chat } => {
            stop(app, chat, Stop::Turn)?;
            Value::Null
        }
        ChatOp::Rename { chat, name } => json!(store.chat_rename(ctx, chat, &name)?),
        ChatOp::Usual { model, tuning } => {
            let new = choice(model, Some(&tuning))?;
            json!(store.set_tuning_usual_from_list(ctx, model, new.as_ref(), &tuning)?)
        }
        ChatOp::Tune {
            chat,
            tuning,
            instructions,
        } => {
            let different = if repeat {
                false
            } else {
                let run = store.chat_to_run(chat)?;
                check(
                    talks.book().model_of(&run)?,
                    &Tuning::default().changed(&tuning),
                )?;
                run.tuning.changed(&tuning) != run.tuning
                    || instructions
                        .as_ref()
                        .is_some_and(|text| *text != run.instructions)
            };
            if !repeat {
                before()?;
            }
            store.chat_tune(ctx, chat, &tuning, instructions.as_deref())?;
            if different {
                changed(app, chat);
            }
            Value::Null
        }
        ChatOp::Model { chat, model, .. } => {
            let new = choice(model, None)?;
            let different = if let Some(m) = &new {
                switching(chat, &store.chat_to_run(chat)?, m)?
            } else {
                false
            };
            store.chat_set_model_from_list(ctx, chat, model, new.as_ref())?;
            if let Some(new) = new {
                chose_model(app, chat, new.place, different);
            }
            Value::Null
        }
        // Answered above.
        _ => unreachable!(),
    };
    drop(one);
    if !repeat && let Some(chat) = send_to {
        // New and Say acknowledge the save. The queue starts the program and
        // reports any trouble in the chat, even if the window has closed.
        dispatch(app, if in_background { None } else { Some(chat) });
    }
    talks.book().wake();
    Ok(result)
}

fn check(model: &ModelView, tuning: &Tuning) -> Result<(), Refusal> {
    for (key, value) in &tuning.0 {
        let known = model.can.iter().any(|setting| match setting {
            ChatSetting::Steps { name, steps, .. }
            | ChatSetting::Pick {
                name,
                choices: steps,
                ..
            } => name == key && steps.iter().any(|s| value == &s.value),
            ChatSetting::Switch { name, .. } => name == key && value.is_boolean(),
            ChatSetting::Number { name, from, to, .. } => {
                name == key && value.as_f64().is_some_and(|n| *from <= n && n <= *to)
            }
            ChatSetting::Words { name, .. } => name == key && value.is_string(),
        });
        if key == "ultrafast"
            && value == true
            && matches!(
                model.place,
                ChatPlace::Account { program, .. } if program.facts().chat == Some(ChatEngine::Codex)
            )
        {
            return Err(Refusal::invalid(
                "Ultrafast can cost real money. Choose standard speed or Fast.",
            ));
        }
        if !known {
            return Err(Refusal::invalid(CHOOSE));
        }
        // What the owner writes there is sent as it is, but never a tool.
        if key == MORE
            && is_an_own(&model.place)
            && let Some(typed) = value.as_str()
        {
            forms::free_fields(typed).map_err(Refusal::invalid)?;
        }
    }
    Ok(())
}

/// How many chats may have a program at once, as the owner set it.
fn chats_at_once(app: &App) -> usize {
    let set = app.store.pref(CHATS_AT_ONCE).ok().flatten();
    let set = set.and_then(|n| n.as_u64()).filter(|n| *n > 0);
    set.map_or(app.settings.chats_at_once, |n| {
        usize::try_from(n).unwrap_or(usize::MAX)
    })
}

/// How long a quiet one keeps its program. Nothing: until the server ends.
fn keep_chat(app: &App) -> Option<Duration> {
    match app.store.pref(CHATS_KEEP).ok().flatten() {
        Some(set) if set == UNTIL_QUIT => None,
        Some(set) if set.as_u64().is_some_and(|n| n > 0) => {
            let minutes = set.as_u64().unwrap_or(u64::MAX);
            Some(Duration::from_secs(minutes.saturating_mul(60)))
        }
        _ => app.settings.keep_chat,
    }
}

// Snapshot the live folders with the chat states. The book is free while the
// store looks up the permissions for the whole page.
fn fill_work(
    store: &Store,
    working: Vec<(&mut nonlinear_wire::ChatRow, Arc<runner::Work>)>,
) -> Result<(), CoreError> {
    let listed: Vec<_> = working
        .iter()
        .map(|(row, work)| (&**row, work.project()))
        .collect();
    let mut rights = store.chat_permissions(&listed)?;
    for (row, work) in working {
        row.work = rights
            .remove(&row.id)
            .map(|decision| work.view(work.effective(decision)));
    }
    Ok(())
}

impl Book {
    fn state(&self, chat: i64) -> ChatState {
        self.states.get(&chat).cloned().unwrap_or(ChatState::Quiet)
    }

    fn set(&mut self, app: &App, chat: i64, state: ChatState) {
        if self.state(chat) == state {
            return;
        }
        if state == ChatState::Quiet {
            self.states.remove(&chat);
        } else {
            self.states.insert(chat, state);
        }
        app.talks.news.send_replace(());
        app.live.name(Part::Chats);
    }

    fn note_limit(&mut self, app: &App, chat: i64, limit: nonlinear_wire::LimitView) {
        let all = self.limits.entry(chat).or_default();
        all.retain(|(_, old)| old.name != limit.name);
        all.push((app.store.now(), limit));
        app.live.name(Part::Chats);
    }

    fn remember(&mut self, chat: i64, place: ChatPlace) {
        if let ChatPlace::Account { program, account } = place
            && program.facts().chat == Some(ChatEngine::Codex)
        {
            self.codex.insert(chat, account);
        } else {
            self.codex.remove(&chat);
        }
    }

    fn enqueue(&mut self, chat: i64, request: Request) {
        if !self.waiting.contains(&(chat, request)) {
            self.waiting.push_back((chat, request));
        }
    }

    fn offer(&mut self, mut offered: Vec<ModelView>) {
        // A model can move in the list or disappear while a picker is open in
        // another window. Never give its number to a new one.
        offered.retain_mut(|model| {
            if let Some(was) = self
                .models
                .iter()
                .find(|m| m.place == model.place && (m.name == model.name || is_an_own(&m.place)))
            {
                model.id = was.id;
            } else {
                let Some(next) = self.last_model.checked_add(1) else {
                    return false;
                };
                self.last_model = next;
                model.id = next;
            }
            true
        });
        self.models = offered;
        self.looked_at = Some(Instant::now());
    }

    fn choice(&self, id: u32) -> Result<&ModelView, Refusal> {
        self.models
            .iter()
            .find(|m| m.id == id)
            .ok_or_else(|| Refusal::invalid(CHOOSE))
    }

    fn model_of(&self, run: &ChatToRun) -> Result<&ModelView, Refusal> {
        self.models
            .iter()
            // One of the owner's own can have got another name since. Its number is its own.
            .find(|m| m.place == run.place && (m.name == run.model || is_an_own(&m.place)))
            .ok_or_else(|| Refusal::invalid(CHOOSE))
    }

    fn current(&self, app: &App, chat: i64) -> bool {
        !self.paused
            && can_start(app)
            && self
                .starting
                .get(&chat)
                .is_some_and(|stop| !stop.load(Ordering::Relaxed))
    }

    fn cancel_start(&self, chat: i64) {
        if let Some(stop) = self.starting.get(&chat) {
            stop.store(true, Ordering::Relaxed);
        }
    }

    fn cancel_starts(&self) {
        for stop in self.starting.values() {
            stop.store(true, Ordering::Relaxed);
        }
    }

    /// What a restart may send by itself. A grant to work in a folder ends with the
    /// server, and a review has its own way to go on, so those wait for the owner.
    fn held(&self) -> Vec<HeldChat> {
        self.held_for_limit
            .iter()
            .filter(|&(chat, _)| !self.work.contains_key(chat) && !self.reviews.contains_key(chat))
            .filter_map(|(&chat, held)| {
                let said: Vec<_> = self
                    .waiting
                    .iter()
                    .filter_map(|&(id, what)| match what {
                        Request::Message(said) if id == chat => Some(said),
                        _ => None,
                    })
                    .collect();
                match self.state(chat) {
                    ChatState::Waits(ChatWait::Limit { until }) if !said.is_empty() => {
                        Some(HeldChat {
                            chat,
                            said,
                            place: held.place,
                            until,
                        })
                    }
                    _ => None,
                }
            })
            .collect()
    }

    // Keep the request in the queue during a lookup. Stop can cancel it, and
    // another Send can see that the message already has a place.
    fn next_request(
        &mut self,
        app: &App,
        only: Option<i64>,
        at_once: usize,
    ) -> Option<(i64, Request, Vec<Running>)> {
        if self.paused || !can_start(app) {
            return None;
        }
        for at in 0..self.waiting.len() {
            let (chat, request) = self.waiting[at];
            if only.is_some_and(|id| id != chat)
                || self.answers.contains_key(&chat)
                || self.starting.contains_key(&chat)
                || self.stopping.contains_key(&chat)
            {
                continue;
            }
            if let Some(held) = self.held_for_limit.get(&chat) {
                if let ChatState::Waits(ChatWait::Limit { until }) = self.state(chat)
                    && until.map_or_else(
                        || app.store.elapsed().1 - held.since < ASK_AGAIN,
                        |at| at > app.store.now(),
                    )
                {
                    continue;
                }
                self.held_for_limit.remove(&chat);
            }
            let mut evicted = Vec::new();
            #[derive(Clone, Copy, Eq, Ord, PartialEq, PartialOrd)]
            enum Program {
                Codex(Option<i64>),
                Chat(i64),
            }
            let queued = |id: &i64| {
                if self.work.contains_key(id) {
                    return Program::Chat(*id);
                }
                self.codex
                    .get(id)
                    .copied()
                    .map_or(Program::Chat(*id), Program::Codex)
            };
            // A retiring program still occupies its old account until it ends.
            let slot = |id: &i64| {
                if self.work.contains_key(id) {
                    return Program::Chat(*id);
                }
                let account = self
                    .running
                    .get(id)
                    .map(|r| r.account)
                    .or_else(|| self.stopping.get(id).copied())
                    .or_else(|| self.answers.get(id)?.sending.map(Some));
                match account {
                    Some(Some(which)) if which.program.facts().chat == Some(ChatEngine::Codex) => {
                        Program::Codex(which.id)
                    }
                    Some(_) => Program::Chat(*id),
                    None => queued(id),
                }
            };
            let busy = self
                .starting
                .keys()
                .chain(self.stopping.keys())
                .chain(self.answers.keys())
                .map(slot)
                .collect::<std::collections::BTreeSet<_>>();
            let mut programs = BTreeMap::new();
            for (id, run) in &self.running {
                let last = programs.entry(slot(id)).or_insert(run.quiet_since);
                *last = (*last).max(run.quiet_since);
            }
            // An answer waiting for a retry on disk occupies no place.
            let taken = self
                .running
                .keys()
                .chain(self.starting.keys())
                .chain(self.stopping.keys())
                .map(slot)
                .collect::<std::collections::BTreeSet<_>>();
            if !taken.contains(&queued(&chat)) && taken.len() >= at_once {
                let quiet = programs
                    .iter()
                    .filter(|(key, _)| !busy.contains(*key))
                    .min_by_key(|(_, since)| *since);
                let Some((&quiet, _)) = quiet else {
                    self.set(app, chat, ChatState::Waits(ChatWait::Problem(ROOM.into())));
                    continue;
                };
                let all: Vec<_> = self
                    .running
                    .keys()
                    .filter(|id| slot(id) == quiet)
                    .copied()
                    .collect();
                evicted.extend(all.into_iter().filter_map(|id| self.take_program(id)));
            }
            self.starting.insert(chat, Arc::default());
            self.set(app, chat, ChatState::Starts);
            return Some((chat, request, evicted));
        }
        None
    }

    // Only a new program comes through here. Sending and stopping a turn put the same one back.
    fn activate(&mut self, app: &App, run: Running) {
        if let (Some(root), Some(account)) = (&run.root, run.account) {
            crate::running::chat_began(app, run.chat, account.program, root.clone());
        }
        self.running.insert(run.chat, run);
    }

    fn take_program(&mut self, chat: i64) -> Option<Running> {
        // Stop may have put it back just before giving up its place.
        if self.stopping.contains_key(&chat) {
            return None;
        }
        let run = self.running.remove(&chat)?;
        self.stopping.insert(chat, run.account);
        Some(run)
    }
}

// Even a crash in the program must give the place back.
enum Place<'a> {
    Starting(&'a Talks, i64),
    Stopping(&'a Talks, i64),
}

impl Drop for Place<'_> {
    fn drop(&mut self) {
        match self {
            Self::Starting(talks, chat) => {
                talks.book().starting.remove(chat);
                talks.ended.notify_all();
            }
            Self::Stopping(talks, chat) => {
                talks.book().stopping.remove(chat);
                talks.ended.notify_all();
            }
        }
    }
}

impl Running {
    // Ask the system before taking the book. Shared programs give no PID.
    fn root(program: &dyn Talk) -> Option<nonlinear_wire::Process> {
        let pid = program.pid()?;
        crate::still_runs::in_time(move || nonlinear_wire::Process::find(pid)).flatten()
    }

    fn end(self, app: &App) {
        if let Some(root) = self.root {
            crate::running::chat_ended(app, self.chat, &root);
        }
        if catch_unwind(AssertUnwindSafe(|| self.program.end())).is_err()
            && let Some(answer) = app.talks.book().answers.get_mut(&self.chat)
        {
            answer.ending = Some(SaidState::Failed(FAILED.into()));
        }
    }
}

fn end_program(app: &App, run: Running) {
    let _place = Place::Stopping(&app.talks, run.chat);
    run.end(app);
}

// The clock must keep saving while a quiet program closes. Hand the
// program over only once there is a thread to end it.
fn end_quietly(app: &Arc<App>, run: Running) {
    let (give, take) = std::sync::mpsc::sync_channel(1);
    let closing = Arc::clone(app);
    let _ = thread::Builder::new().spawn(move || {
        if let Ok(run) = take.recv() {
            end_program(&closing, run);
            closing.live.name(Part::Chats);
        }
    });
    // If the thread couldn't start, the receiver is gone.
    if let Err(error) = give.send(run) {
        end_program(app, error.0);
        app.live.name(Part::Chats);
    }
}

fn chose_model(app: &App, chat: i64, place: ChatPlace, different: bool) {
    {
        let mut book = app.talks.book();
        book.remember(chat, place);
        if let Some(who) = book.running.get(&chat).and_then(|run| run.account)
            && let Some(answer) = book.answers.get_mut(&chat)
        {
            let original = ChatPlace::Account {
                program: who.program,
                account: who.id,
            };
            answer.other_account = original != place;
        }
        if different
            && matches!(book.state(chat), ChatState::Waits(_))
            && !book.answers.contains_key(&chat)
        {
            book.set(app, chat, ChatState::Quiet);
        }
    }
    if different {
        changed(app, chat);
    }
}

fn changed(app: &App, chat: i64) {
    let mut book = app.talks.book();
    book.cancel_start(chat);
    book.limits.remove(&chat);
    book.held_for_limit.remove(&chat);
    if book.answers.contains_key(&chat) {
        if let Some(run) = book.running.get_mut(&chat) {
            run.retire = true;
        }
    } else if let Some(run) = book.take_program(chat) {
        drop(book);
        end_program(app, run);
    }
}

/// An ordinary text chat, without a work pane, tools or a working folder.
pub(crate) fn review(app: &Arc<App>, id: &str) {
    if queue_review(app, id) {
        dispatch(app, None);
    }
}

fn queue_review(app: &App, id: &str) -> bool {
    let pause = |said| {
        if app.store.pause_review(id, said).is_err() {
            app.settings
                .log
                .line("Couldn’t pause the review. Check the issue before asking again.");
        }
        false
    };
    let paused = app.talks.book().paused;
    if paused || app.asked.is_over() {
        return pause(None);
    }
    match app.store.review_message(id) {
        Ok(Some((chat, said, place))) => {
            let mut book = app.talks.book();
            if book.paused || app.asked.is_over() {
                drop(book);
                return pause(Some(said));
            }
            book.remember(chat, place);
            book.reviews.insert(chat, (id.into(), said));
            book.enqueue(chat, Request::Message(said));
            book.wake();
            true
        }
        Ok(None) => false,
        Err(_) => {
            app.settings
                .log
                .line("Couldn’t queue a review. Check the issue and ask again.");
            pause(None)
        }
    }
}

fn review_ended(app: &App, chat: i64) -> Result<(), CoreError> {
    let review = app.talks.book().reviews.get(&chat).cloned();
    if let Some((id, said)) = review {
        if app.talks.book().paused || app.asked.is_over() {
            app.store.pause_review(&id, Some(said))?;
            app.talks.book().reviews.remove(&chat);
            return Ok(());
        }
        app.store.review_answer(&id, chat, said)?;
        app.talks.book().reviews.remove(&chat);
        queue_review(app, &id);
    }
    Ok(())
}

fn finish(app: &App, chat: i64, end: SaidState) -> Result<(), CoreError> {
    let (id, end, last, note, report) = {
        let mut book = app.talks.book();
        let Some(answer) = book.answers.get_mut(&chat) else {
            return Ok(());
        };
        let last = match &answer.stopping {
            Some((_, at)) => answer.words[*at..].to_owned(),
            None => String::new(),
        };
        (
            answer.id,
            answer.ending.get_or_insert(end).clone(),
            last,
            answer.note.clone(),
            answer.report.clone(),
        )
    };
    app.store
        .chat_said_with_report(id, end, last, note.as_deref(), report.as_ref())?;
    review_ended(app, chat)?;
    let waiting = app
        .store
        .refresh_pending(chat)?
        .is_some_and(|j| j.stage == nonlinear_wire::RefreshStage::Waiting);
    let mut book = app.talks.book();
    if waiting {
        book.refresh_at
            .insert(chat, Instant::now() + Duration::from_secs(2));
    }
    book.save_failed = false;
    if let Some(work) = book.work.get(&chat) {
        work.end_question();
    }
    if let Some(answer) = book.answers.remove(&chat) {
        // The core may turn a blank answer into an empty one on the last save.
        book.last.insert(chat, (answer.id, answer.piece + 1));
        app.talks.news.send_replace(());
        app.talks.ended.notify_all();
    }
    if app.store.work_stopped() {
        app.own.runs.stop_except(|model| {
            app.own
                .chats_with(model)
                .iter()
                .any(|id| book.answers.contains_key(id))
        });
        app.live.name(Part::Crew);
    }
    if let Some(run) = book.running.get_mut(&chat) {
        run.quiet_since = app.store.elapsed().1;
    }
    if !matches!(book.state(chat), ChatState::Waits(_)) {
        book.set(app, chat, ChatState::Quiet);
    }
    Ok(())
}

// A waiting owner message stays on disk. An extra answer already has a row
// and needs an end even if the program was never started.
fn cancel(book: &mut Book, chat: i64) {
    book.held_for_limit.remove(&chat);
    book.cancel_start(chat);
    book.lookup.remove(&chat);
    book.waiting.retain(|&(id, request)| {
        if id != chat {
            return true;
        }
        if let Request::Again { answer, .. } = request {
            book.answers
                .entry(chat)
                .or_insert_with(|| Answer::new(answer));
        }
        false
    });
}

/// The end of the server clears the book. What was promised stays saved.
fn save_held(app: &App) {
    let _one = lock(&app.talks.keeping);
    let held = {
        let book = app.talks.book();
        let held = book.held();
        let new = book.held_saved.as_ref() != Some(&held);
        (new && book.held_read && !book.paused && !app.asked.is_over()).then_some(held)
    };
    if let Some(held) = held
        && app.store.keep_held_chats(&held).is_ok()
    {
        app.talks.book().held_saved = Some(held);
    }
}

/// What the owner stopped, one chat or all, never goes on by itself. Saved before the press
/// is answered, whatever becomes of the server then.
fn forget_held(app: &App, chat: Option<i64>) -> Result<(), CoreError> {
    let _one = lock(&app.talks.keeping);
    app.store.let_chats_go(chat)?;
    if let Some(saved) = &mut app.talks.book().held_saved {
        saved.retain(|one| chat.is_some_and(|id| one.chat != id));
    }
    Ok(())
}

enum Stop {
    Turn,
    All(Instant),
    End,
    // Keep the queue in case the owner calls off going back.
    Pause,
}

fn stop(app: &App, chat: i64, how: Stop) -> Result<(), CoreError> {
    let (ack, receive) = std::sync::mpsc::sync_channel(1);
    let (run, interrupt, review) = {
        let mut book = app.talks.book();
        let review = book.reviews.remove(&chat);
        if review.is_some() || !matches!(how, Stop::Pause) {
            cancel(&mut book, chat);
        }
        let interrupt = matches!(how, Stop::Turn | Stop::All(_))
            && book.answers.get_mut(&chat).is_some_and(|answer| {
                if answer.ending.is_some() {
                    return false;
                }
                answer.stopping = Some((ack, answer.words.len()));
                true
            });
        book.set(app, chat, ChatState::Quiet);
        (book.take_program(chat), interrupt, review)
    };
    if let Some(mut run) = run {
        let _place = Place::Stopping(&app.talks, chat);
        // Leave time to end a silent program and save within the same second.
        let until = match how {
            Stop::All(deadline) => deadline,
            _ => Instant::now() + crate::programs::LAST_WORDS - Duration::from_millis(100),
        };
        let keep = interrupt
            && run.program.stop_turn().is_ok()
            && receive.recv_timeout(until.saturating_duration_since(Instant::now())) == Ok(true)
            && !run.retire
            && !app.asked.is_over();
        let mut book = app.talks.book();
        if keep && !book.paused && !app.store.work_stopped() {
            book.running.insert(chat, run);
        } else {
            drop(book);
            run.end(app);
        }
    }
    // The end of the server is no wish of the owner's: what waits goes on after it.
    let keeps = matches!(how, Stop::Pause) || (matches!(how, Stop::End) && app.asked.is_over());
    let forgotten = if keeps {
        Ok(())
    } else {
        forget_held(app, Some(chat))
    };
    let ended = finish(app, chat, SaidState::Stopped).and(forgotten);
    if let Some((id, said)) = review {
        app.store.pause_review(&id, Some(said))?;
    }
    ended
}

fn queue_resume(
    app: &App,
    chat: i64,
    chosen: Option<i64>,
    waiting: Vec<i64>,
    go_on: bool,
) -> Result<(), CoreError> {
    let mut book = app.talks.book();
    if app.store.work_stopped() {
        drop(book);
        // A queued owner message is not a new answer. The answer
        // already in the book may still be finishing its step.
        if waiting.is_empty()
            && let Some(id) = chosen
        {
            app.store.chat_said(id, SaidState::Stopped)?;
        }
        return Ok(());
    }
    if !waiting.is_empty() {
        for id in waiting {
            book.enqueue(chat, Request::Message(id));
        }
    } else if let Some(answer) = chosen {
        book.enqueue(chat, Request::Again { answer, go_on });
    } else if matches!(book.state(chat), ChatState::Waits(_)) {
        book.enqueue(chat, Request::Begin);
    }
    Ok(())
}

fn dispatch(app: &Arc<App>, only: Option<i64>) {
    loop {
        // Read before the lock: the store can be busy.
        let at_once = chats_at_once(app);
        let next = app.talks.book().next_request(app, only, at_once);
        let Some((chat, request, evicted)) = next else {
            return;
        };
        for run in evicted {
            end_program(app, run);
        }
        // A sign-in can still be waiting when another answer ends. Each
        // queued start already has one of the limited places in the book.
        if only.is_none() {
            let queued = Arc::clone(app);
            if thread::Builder::new()
                .spawn(move || start(&queued, chat, request))
                .is_ok()
            {
                continue;
            }
        }
        start(app, chat, request);
    }
}

fn start(app: &Arc<App>, chat: i64, request: Request) {
    let place = Place::Starting(&app.talks, chat);
    if catch_unwind(AssertUnwindSafe(|| begin(app, chat, request))).is_err() {
        let gate = app.talks.gate(chat);
        let _one = lock(&gate);
        if app.talks.book().current(app, chat) {
            failed(app, chat, problem(), SaidState::Failed(FAILED.into()));
        }
    }
    drop(place);
    if app.store.work_stopped() {
        app.live.name(Part::Chats);
    }
}

fn begin(app: &Arc<App>, chat: i64, request: Request) {
    let talks = &app.talks;
    let gate = talks.gate(chat);
    // Another chat can be waiting for this place even if the very first
    // program never starts.
    let clock = talks.book().clock(app);
    if !talks.book().current(app, chat) {
        return;
    }
    let work = talks.book().work.get(&chat).cloned();
    let stop = talks.book().starting[&chat].clone();
    let reload = match work.as_ref().map(|w| w.prepare(app, &stop)).transpose() {
        Ok(reload) => reload.unwrap_or(false),
        Err(why) => {
            let _one = lock(&gate);
            if talks.book().current(app, chat) {
                failed(app, chat, wait(why), SaidState::Stopped);
            }
            return;
        }
    };
    let read_run = || {
        app.store
            .chat_to_run_in(chat, work.as_ref().map(|w| w.project()))
            .map(|mut run| {
                if let Some(work) = &work {
                    run.context = work.limited(run.context);
                }
                run
            })
    };
    let initial = read_run();
    if clock.is_ok()
        && matches!(request, Request::Message(_))
        && let Ok(run) = &initial
    {
        let limited = app.store.chat_limit(run);
        if !matches!(limited, Ok(None)) {
            let _one = lock(&gate);
            if talks.book().current(app, chat) {
                match limited {
                    Ok(Some(why)) => hold_for_limit(app, chat, run.place, why),
                    Err(_) => failed(app, chat, problem(), SaidState::Stopped),
                    Ok(None) => {}
                }
            }
            return;
        }
    }
    let gone = {
        let mut book = talks.book();
        if book.running.get(&chat).is_some_and(|r| {
            reload
                || work.as_ref().is_some_and(|w| w.needs_restart(app))
                || r.program.has_ended()
                || initial
                    .as_ref()
                    .is_ok_and(|now| !now.context.same_start(r.context))
        }) {
            book.take_program(chat)
        } else {
            None
        }
    };
    if let Some(run) = gone {
        end_program(app, run);
    }
    let (new, check_again, check_plan) = match talks.book().running.get(&chat) {
        Some(run) => (false, run.program.needs_sign_in(), run.program.check_plan()),
        None => (true, false, None),
    };
    let mut using_folder = None;
    let mut launching = None;
    let prepared = (|| {
        clock?;
        let mut run = initial.map_err(|_| problem())?;
        let provider = app.settings.talk_with.as_ref();
        if provider.is_none() && matches!(run.place, ChatPlace::Account { .. }) {
            return Err(ChatWait::NoProgram);
        }
        if !new && !check_again {
            return Ok((run, None));
        }
        if new {
            if !talks.book().current(app, chat) {
                return Err(problem());
            }
            talks.refresh(app, Some((&run, &stop)));
            if !talks.book().current(app, chat) {
                return Err(problem());
            }
        }
        // A running program can outlive its sign-in. Check before taking
        // another message, while it can still wait untouched in the store.
        let account = match run.place {
            ChatPlace::Brought {} | ChatPlace::Mac { .. } | ChatPlace::Key { .. } => None,
            ChatPlace::Account { program, account } => {
                let find = || {
                    app.store
                        .accounts()
                        .map_err(|_| problem())?
                        .into_iter()
                        .find(|a| a.program == program && a.id == account)
                        .ok_or(ChatWait::SignIn)
                };
                // Mark it before looking. Either removal sees the check,
                // or the check finds the account gone and asks nothing.
                let checking = account.map(|id| app.asked.checking_sign_in(id));
                let found = find()?;
                let provider = provider.ok_or(ChatWait::NoProgram)?;
                if found.own_key || program.facts().chat.is_none() {
                    return Err(ChatWait::NoProgram);
                }
                if !talks.book().current(app, chat) {
                    return Err(problem());
                }
                match provider.sign_in(&found, &stop) {
                    None => return Err(ChatWait::NoProgram),
                    Some(SignedIn::Unknown(why)) => return Err(ChatWait::Problem(why)),
                    Some(SignedIn::No | SignedIn::PaidKey) => return Err(ChatWait::SignIn),
                    Some(SignedIn::Plan) => (),
                }
                drop(checking);
                // The account may have gone during sign-in. Keep it from
                // going between this last look and listing the new program.
                using_folder = Some(app.asked.using_folder());
                Some(find()?)
            }
        };
        if !new {
            return Ok((run, None));
        }
        // A missing program or a sign-in problem can itself leave the model off the list.
        let model = talks
            .book()
            .model_of(&run)
            .cloned()
            .map_err(|_| ChatWait::Problem(CHOOSE.into()))?;
        // A saved choice may predate the first refusal of answer length.
        // The engine omits it, without changing the owner's saved settings.
        let mut tuning = run.tuning.clone();
        if matches!(
            model.place,
            ChatPlace::Account { program, .. } if program.facts().chat == Some(ChatEngine::Codex)
        ) && !model
            .can
            .iter()
            .any(|setting| setting.name() == "model_verbosity")
        {
            tuning.0.remove("model_verbosity");
        }
        check(&model, &tuning).map_err(|_| ChatWait::Problem(CHOOSE.into()))?;
        launching = Some(
            talks
                .launching
                .read()
                .unwrap_or_else(PoisonError::into_inner),
        );
        let current = |run: &ChatToRun| {
            talks.book().current(app, chat) && read_run().is_ok_and(|now| now == *run)
        };
        if !current(&run) {
            return Err(problem());
        }
        let folder = match &work {
            Some(work) => {
                work.check(app).map_err(wait)?;
                work.path().to_owned()
            }
            None => folder(&app.store, chat)?,
        };
        let start = |run: &ChatToRun, fork: Option<&str>| {
            if !current(run) {
                return Err(TalkError::Failed);
            }
            let copied = fork.map(|id| ChatToRun {
                their_id: Some(id.to_owned()),
                fork: true,
                ..run.clone()
            });
            let run = copied.as_ref().unwrap_or(run);
            if let Some(work) = &work {
                let provider = provider.ok_or(TalkError::NoProgram)?;
                let account = account.as_ref().ok_or(TalkError::SignIn)?;
                let mut working = run.clone();
                working.their_id = work.session(run.context);
                work.starting(app);
                provider.start_work(account, &working, &stop, work.clone())
            } else {
                match (run.place, provider) {
                    (ChatPlace::Key { id }, _) => crate::talk::keyed::talk(id, run),
                    (ChatPlace::Mac { model }, _) => app.own.talk(app, chat, model, run),
                    (_, Some(provider)) => {
                        provider.start(chat, &folder, run, account.as_ref(), &stop)
                    }
                    (_, None) => Err(TalkError::NoProgram),
                }
            }
            .inspect_err(|error| {
                if *error == TalkError::NoLength {
                    talks.look_again();
                }
            })
        };
        // Without an earlier conversation there is nothing to copy, and the chat begins with our words.
        let fork = (work.is_none() && run.their_id.is_none() && run.context == Default::default())
            .then(|| app.store.chat_branch_of(chat).ok().flatten())
            .flatten();
        let forked = fork.as_deref().and_then(|id| match start(&run, Some(id)) {
            Err(TalkError::Forgotten) => None,
            // Claude resumes a session by ID. If it advanced while opening, discard the
            // fork before sending any words and start again with our saved transcript.
            Ok(program) if app.store.chat_branch_of(chat).ok().flatten().as_deref() != Some(id) => {
                program.end();
                None
            }
            other => Some(other),
        });
        let knows = matches!(forked, Some(Ok(_)));
        let program = match forked.unwrap_or_else(|| start(&run, None)) {
            Err(TalkError::Forgotten) if work.is_some() && current(&run) => {
                if let Some(work) = &work {
                    work.forget_session();
                }
                start(&run, None).map_err(wait)?
            }
            Err(TalkError::Forgotten) if run.their_id.is_some() && current(&run) => {
                app.store.chat_their_id(chat, None).map_err(|_| problem())?;
                run.their_id = None;
                start(&run, None).map_err(wait)?
            }
            other => other.map_err(wait)?,
        };
        let context = run.context;
        Ok((
            run,
            Some(Running {
                context,
                chat,
                root: Running::root(&*program),
                program,
                account: account.as_ref().map(|a| a.which()),
                spoke: false,
                knows,
                retire: false,
                quiet_since: app.store.elapsed().1,
            }),
        ))
    })();
    // Check the actual connection before chat_take. A refusal leaves the
    // owner's message waiting, even if the app quits before the next press.
    let reading = match &prepared {
        Ok((_, started)) if request != Request::Begin => check_plan
            .or_else(|| started.as_ref()?.program.check_plan())
            .map(|check| check(&stop, app.store.now()))
            .transpose(),
        _ => Ok(None),
    };
    let reading = reading.and_then(|limit| {
        if let Some(work) = &work
            && request != Request::Begin
            && prepared.is_ok()
            && limit
                .as_ref()
                .is_none_or(|rates| rates.iter().all(|rate| rate.used < 100.))
            && talks.book().current(app, chat)
        {
            work.check(app)?;
            let said = match request {
                Request::Message(said) => said,
                Request::Again {
                    answer,
                    go_on: true,
                } => answer,
                Request::Again {
                    answer,
                    go_on: false,
                } => {
                    question(&app.store, chat, answer)
                        .map_err(|_| TalkError::Failed)?
                        .id
                }
                Request::Begin => unreachable!(),
            };
            work.keep(app, said, None, &stop)?;
            work.check(app)?;
            work.verify_rules(app, &stop)?;
        }
        Ok(limit)
    });
    let _one = lock(&gate);
    if !talks.book().current(app, chat) {
        if let Ok((_, Some(run))) = prepared {
            // Removal can now wait for this program alone, with a deadline.
            talks.book().stopping.insert(chat, run.account);
            drop(using_folder);
            end_program(app, run);
        }
        return;
    }
    let place = prepared.as_ref().ok().map(|(run, _)| run.place);
    let result = prepared.and_then(|(run, started)| {
        let mut book = talks.book();
        if let Some(started) = started {
            book.activate(app, started);
        }
        drop(book);
        drop(using_folder);
        if let Some(limits) = reading.map_err(wait)? {
            let last = limits.last().ok_or_else(problem)?;
            let full = last.used >= 100.;
            let until = last.full_again;
            let at = app.store.now();
            talks
                .book()
                .limits
                .insert(chat, limits.into_iter().map(|one| (at, one)).collect());
            app.live.name(Part::Chats);
            if full {
                return Err(ChatWait::Limit { until });
            }
        }
        if !read_run().is_ok_and(|now| now == run) {
            return Err(problem());
        }
        if matches!(request, Request::Begin) {
            let mut book = talks.book();
            book.waiting.retain(|&item| item != (chat, request));
            book.set(app, chat, ChatState::Quiet);
            Ok(())
        } else {
            let mut run = run;
            if let Some(work) = &work {
                run.their_id = work.session(run.context);
            }
            send(app, chat, request, run)
        }
    });
    if let Err(wait) = result {
        if matches!(request, Request::Message(_) | Request::Begin)
            && matches!(wait, ChatWait::Limit { .. })
            && let Some(place) = place
        {
            if matches!(request, Request::Begin) {
                talks.book().waiting.retain(|&item| item != (chat, request));
            }
            hold_for_limit(app, chat, place, wait);
        } else {
            failed(app, chat, wait, SaidState::Stopped);
        }
    }
}

fn hold_for_limit(app: &App, chat: i64, place: ChatPlace, wait: ChatWait) {
    let mut book = app.talks.book();
    let since = app.store.elapsed().1;
    book.held_for_limit.insert(chat, Held { place, since });
    book.set(app, chat, ChatState::Waits(wait));
}

fn failed(app: &App, chat: i64, wait: ChatWait, end: SaidState) {
    let mut book = app.talks.book();
    if book.paused {
        // The pause ends any answer and keeps the requests still waiting.
        return;
    }
    cancel(&mut book, chat);
    let run = book.take_program(chat);
    book.set(app, chat, ChatState::Waits(wait));
    drop(book);
    if let Some(run) = run {
        end_program(app, run);
    }
    if finish(app, chat, end)
        .and_then(|()| review_ended(app, chat))
        .is_err()
    {
        save_failed(app);
    }
}

fn send(app: &Arc<App>, chat: i64, request: Request, run: ChatToRun) -> Result<(), ChatWait> {
    let store = &app.store;
    // Ask again belongs to the question before its answer. Later messages
    // can already be waiting by the time the program starts.
    let (before, go_on) = match request {
        Request::Message(said) => (said + 1, false),
        Request::Again { go_on, answer } => (answer, go_on),
        Request::Begin => unreachable!(),
    };
    let owner = question(store, chat, before).map_err(|_| problem())?;
    let mut usage = nonlinear_wire::TurnUse {
        place: run.place,
        agent: run.agent,
        project: app
            .talks
            .book()
            .work
            .get(&chat)
            .map(|w| w.project())
            .or(run.project_chat),
        requested: run.model.clone(),
        tokens: None,
        instructions: run.instructions.chars().count() as u32,
        project_text: 0,
        earlier: 0,
        files: if go_on { 0 } else { owner.files.len() as u32 },
        file_text: 0,
        changed: None,
    };
    let mut quotes = String::new();
    let mut words = if go_on {
        match app.talks.book().lookup.remove(&chat) {
            Some((id, text)) if id == before => {
                if !matches!(run.place, ChatPlace::Account { .. }) {
                    quotes.clone_from(&text);
                }
                text
            }
            _ => "Go on.".into(),
        }
    } else {
        owner.words
    };
    let spoke = app
        .talks
        .book()
        .running
        .get(&chat)
        .map(|run| run.spoke || run.knows)
        .ok_or_else(problem)?;
    // One of the owner's own models is told everything each time, so no copy goes ahead.
    if run.their_id.is_none() && !spoke && matches!(run.place, ChatPlace::Account { .. }) {
        let prior = match request {
            Request::Again { go_on: false, .. } => store.chat_before(chat, owner.id, MAX_TEXT),
            _ => store.chat_so_far(chat, MAX_TEXT),
        }
        .map_err(|_| problem())?;
        if !prior.is_empty() {
            usage.earlier = prior.chars().count() as u32;
            words = format!("{prior}\n\n{}", Store::chat_new_message(&words));
            store.chat_note(chat, COPY).map_err(|_| problem())?;
        }
    }
    if matches!(run.place, ChatPlace::Account { .. })
        && !spoke
        && run.their_id.is_none()
        && let Some(seed) = store.chat_seed(chat).map_err(|_| problem())?
    {
        usage.earlier = usage.earlier.saturating_add(seed.chars().count() as u32);
        words = format!("{seed}\n\n{words}");
    }
    // All chat providers receive the same project snapshot. It goes to this
    // turn only, never into the chat, a brief or the shared brain.
    if run.project_chat.is_some() {
        let limit = match run.place {
            ChatPlace::Mac { model } => app.own.context_limit(store, model),
            _ => None,
        };
        let context = store
            .plan_context(chat, owner.id, limit)
            .map_err(|_| problem())?;
        usage.project_text = context.chars().count() as u32;
        words = format!("{context}\n\n{words}");
    }
    if !app.talks.book().current(app, chat) {
        return Err(problem());
    }
    // The account could have filled while the program started.
    if matches!(request, Request::Message(_))
        && let Some(limit) = store.chat_limit(&run).map_err(|_| problem())?
    {
        return Err(limit);
    }
    let answer = match request {
        Request::Message(said) => store
            .chat_take(said)
            .map_err(|_| problem())?
            .ok_or_else(problem)?,
        Request::Again { answer, .. } => {
            // Ask again and Go on already have an answer, so chat_take won't check the role.
            if run.project_chat.is_some() {
                store.chat_to_run(chat).map_err(|_| problem())?;
            }
            answer
        }
        Request::Begin => unreachable!(),
    };
    let said = Said {
        before: if go_on { answer } else { owner.id },
        words,
        files: if go_on { Vec::new() } else { owner.files },
        their_id: run.their_id,
        answer: ReplyTo {
            handoff: None,
            chat,
            said: answer,
            app: Arc::downgrade(app),
        },
    };
    let mut book = app.talks.book();
    // Once taken, send it exactly once. A pause now waits for this gate.
    book.waiting.retain(|&item| item != (chat, request));
    let mut reply = Answer::new(answer);
    reply.quotes = quotes;
    reply.context = run.context;
    reply.report = Some(nonlinear_core::fill::Report {
        usage,
        session: None,
        resumed: said.their_id.is_some(),
        skip_refresh: false,
        thread_total: None,
        readings: Vec::new(),
        answered_as: None,
    });
    reply.sending = book.running.get(&chat).and_then(|run| run.account);
    book.answers.insert(chat, reply);
    if !can_start(app) {
        drop(book);
        if finish(app, chat, SaidState::Stopped).is_err() {
            save_failed(app);
        }
        return Ok(());
    }
    book.set(app, chat, ChatState::Writes);
    let mut running = book.running.remove(&chat).ok_or_else(problem)?;
    drop(book);
    // Put the program back so a failed start can still end it.
    let result = catch_unwind(AssertUnwindSafe(|| running.program.say(&said)));
    running.spoke = true;
    let mut book = app.talks.book();
    if let Some(reply) = book.answers.get_mut(&chat) {
        reply.sending = None;
    }
    book.running.insert(chat, running);
    drop(book);
    result
        .unwrap_or_else(|panic| std::panic::resume_unwind(panic))
        .map_err(wait)
}

impl Answer {
    fn record(&mut self, app: &App, heard: Heard) {
        let Some(report) = &mut self.report else {
            return;
        };
        use nonlinear_core::fill::Reading;
        match heard {
            Heard::Fill(fill) => {
                if !matches!(report.readings.last(), Some(Reading::Current(last)) if last == &fill)
                {
                    report.current(fill);
                    app.live.name(Part::Chats);
                }
            }
            Heard::Shortened { id, before } => {
                if !report
                    .readings
                    .iter()
                    .any(|r| matches!(r, Reading::Shortened { id: seen, .. } if *seen == id))
                {
                    report.readings.push(Reading::Shortened { id, before });
                    app.live.name(Part::Chats);
                }
            }
            Heard::TurnTokens(tokens) => report.usage.tokens = Some(tokens),
            Heard::Included { earlier, file_text } => {
                report.usage.earlier = earlier;
                report.usage.file_text = file_text;
            }
            Heard::ThreadTokens(tokens) => report.thread_total = Some(tokens),
            Heard::AnsweredAs(name) if nonlinear_core::is_a_models_name(&name) => {
                report.answered_as = Some(name)
            }
            _ => (),
        }
    }

    fn new(id: i64) -> Self {
        Self {
            id,
            quotes: String::new(),
            report: None,
            context: Default::default(),
            piece: 0,
            words: String::new(),
            letters: 0,
            ending: None,
            note: None,
            refused: false,
            other_account: false,
            sending: None,
            stopping: None,
        }
    }

    /// Keep only what fits, and say whether it all did.
    fn append(&mut self, words: &mut String) -> bool {
        words.retain(|c| c != '\0');
        let room = MAX_TEXT.saturating_sub(self.letters);
        let too_long = words.char_indices().nth(room).map(|(at, _)| at);
        if let Some(at) = too_long {
            words.truncate(at);
        }
        if !words.is_empty() {
            self.words.push_str(words);
            self.letters += words.chars().count();
            self.piece += 1;
        }
        too_long.is_none()
    }
}

fn wait(error: TalkError) -> ChatWait {
    match error {
        TalkError::SignIn => ChatWait::SignIn,
        TalkError::NoProgram => ChatWait::NoProgram,
        TalkError::NoLength => ChatWait::Problem(crate::talk::NO_LENGTH.into()),
        TalkError::AskFirst { model } => ChatWait::Start { model },
        TalkError::Says(says) => ChatWait::Problem(says),
        TalkError::Failed | TalkError::Forgotten => problem(),
    }
}
fn problem() -> ChatWait {
    ChatWait::Problem(FAILED.into())
}

fn question(store: &Store, chat: i64, before: i64) -> Result<ChatSaid, CoreError> {
    let mut before = Some(before);
    loop {
        let page = store.chat_for_model(chat, before)?;
        before = page.said.first().map(|s| s.id);
        if let Some(owner) = page.said.into_iter().rev().find(|s| s.by == SaidBy::Owner) {
            return Ok(owner);
        }
        if !page.more {
            return Err(CoreError::NotFound(
                "Open the chat again to see what was saved.".into(),
            ));
        }
    }
}

fn folder(store: &Store, chat: i64) -> Result<PathBuf, ChatWait> {
    use std::fs::{self, DirBuilder};
    use std::os::unix::fs::DirBuilderExt;
    let root = store.dir().join("chats");
    let path = root.join(chat.to_string());
    for dir in [&root, &path] {
        if let Err(error) = DirBuilder::new().mode(0o700).create(dir)
            && error.kind() != std::io::ErrorKind::AlreadyExists
        {
            return Err(problem());
        }
        if !fs::symlink_metadata(dir).is_ok_and(|m| m.is_dir()) {
            return Err(problem());
        }
    }
    // A program could follow instructions that somebody left in its folder.
    if let Some(name) = crate::chat_folders::instructions(store, chat).map_err(|_| problem())? {
        return Err(ChatWait::Problem(format!(
            "Move {name} out of this chat's folder, then try again."
        )));
    }
    Ok(path)
}

fn save_failed(app: &App) {
    if std::mem::replace(&mut app.talks.book().save_failed, true) {
        return;
    }
    app.settings
        .log
        .line("Couldn't save the end of the chat. Nonlinear will try again.");
}

impl Book {
    fn wake(&self) {
        if !self.waiting.is_empty()
            && let Some(wake) = &self.wake
        {
            // One wake is enough for the whole queue.
            let _ = wake.try_send(());
        }
    }

    // One clock for all the chats. It never owns the app while it sleeps.
    fn clock(&mut self, app: &Arc<App>) -> Result<(), ChatWait> {
        if self.wake.is_some() {
            return Ok(());
        }
        // A sign-in can take seconds. The clock must keep saving other chats.
        let (wake, work) = std::sync::mpsc::sync_channel(1);
        let weak = Arc::downgrade(app);
        thread::Builder::new()
            .spawn(move || {
                while work.recv().is_ok() {
                    let Some(app) = weak.upgrade() else { break };
                    dispatch(&app, None);
                }
            })
            .map_err(|_| problem())?;
        let weak = Arc::downgrade(app);
        thread::Builder::new()
            .spawn(move || {
                loop {
                    thread::sleep(Duration::from_millis(50));
                    let Some(app) = weak.upgrade() else { break };
                    if catch_unwind(AssertUnwindSafe(|| tick(&app))).is_err() {
                        app.settings
                            .log
                            .line("The chat clock missed a round. It will try again.");
                    }
                    let mut book = app.talks.book();
                    if book.running.is_empty()
                        && book.starting.is_empty()
                        && book.stopping.is_empty()
                        && book.waiting.is_empty()
                        && book.answers.is_empty()
                        && book.refresh_at.is_empty()
                        && book.save_at.is_none()
                        && (book.paused || book.held_saved.as_ref().is_none_or(Vec::is_empty))
                    {
                        book.wake = None;
                        break;
                    }
                }
            })
            .map_err(|_| problem())?;
        self.wake = Some(wake);
        Ok(())
    }
}

fn tick(app: &Arc<App>) {
    refresh::tick(app);
    save_held(app);
    let save = {
        let mut book = app.talks.book();
        book.save_at.take_if(|at| Instant::now() >= *at).is_some()
    };
    if save {
        match app.store.chat_save() {
            Ok(refused) => {
                app.talks.book().save_failed = false;
                refused_words(app, &refused);
            }
            Err(_) => {
                save_failed(app);
                app.talks.book().save_at = Some(Instant::now() + Duration::from_millis(500));
            }
        }
    }
    let retry: Vec<_> = app
        .talks
        .book()
        .answers
        .iter()
        .filter_map(|(&chat, a)| a.ending.clone().map(|end| (chat, a.id, end)))
        .collect();
    for (chat, id, end) in retry {
        let gate = app.talks.gate(chat);
        // Stop may still be ending the program. Try again next round.
        let Some(_one) = try_gate(&gate) else {
            continue;
        };
        let mut book = app.talks.book();
        let Some(answer) = book.answers.get_mut(&chat).filter(|a| a.id == id) else {
            continue;
        };
        let run = if std::mem::take(&mut answer.refused) {
            cancel(&mut book, chat);
            book.set(app, chat, ChatState::Quiet);
            book.take_program(chat)
        } else {
            None
        };
        drop(book);
        if let Some(run) = run {
            end_quietly(app, run);
        }
        if finish(app, chat, end).is_err() {
            save_failed(app);
        }
    }
    let now = app.store.elapsed().1;
    let keep = keep_chat(app);
    let done = {
        let mut book = app.talks.book();
        let quiet: Vec<_> = book
            .running
            .iter()
            .filter_map(|(&chat, run)| {
                let time = now.saturating_sub(run.quiet_since).max(0) as u128;
                let idle = keep.is_some_and(|after| time >= after.as_millis());
                (!book.answers.contains_key(&chat)
                    && !book.starting.contains_key(&chat)
                    && (idle || run.program.has_ended()))
                .then_some(chat)
            })
            .collect();
        quiet
            .into_iter()
            .filter_map(|chat| book.take_program(chat))
            .collect::<Vec<_>>()
    };
    for run in done {
        end_quietly(app, run);
    }
    app.talks.book().wake();
}

fn refused_words(app: &App, ids: &[i64]) {
    if ids.is_empty() {
        return;
    }
    // The store reports each refusal once. Keep it for the first round
    // when the gate is free, even if a different chat caused the save.
    for answer in app.talks.book().answers.values_mut() {
        if ids.contains(&answer.id) {
            if let Some((ack, _)) = &answer.stopping {
                // The reader stops here too, so no later reply can wake Stop.
                let _ = ack.try_send(false);
            }
            answer.refused = true;
            answer.ending.get_or_insert(SaidState::Stopped);
        }
    }
}

/// Called from the program's reader. A stop waits for the acknowledgement
/// with this chat's gate held, so keep the last words and let the reply through.
pub(crate) fn heard(app: &Arc<App>, chat: i64, id: i64, heard: Heard) -> bool {
    let gate = app.talks.gate(chat);
    let one = loop {
        if let Some(one) = try_gate(&gate) {
            break one;
        }
        let mut book = app.talks.book();
        if let Some(a) = book.answers.get_mut(&chat)
            && a.id == id
            && let Some((ack, _)) = &a.stopping
        {
            if a.ending.is_some() {
                return false;
            }
            match heard {
                Heard::Words(mut words) => {
                    a.append(&mut words);
                    return true;
                }
                Heard::TurnEnded | Heard::Stopped(_) => {
                    let _ = ack.try_send(true);
                }
                Heard::PermissionsEnded
                | Heard::Ended(_)
                | Heard::Problem(_)
                | Heard::Tool(_)
                | Heard::SignedOut => {
                    let _ = ack.try_send(false);
                }
                _ => {
                    // Usage can arrive with the last words, while Stop owns the gate.
                    a.record(app, heard);
                    return true;
                }
            }
            a.ending = Some(SaidState::Stopped);
            return false;
        }
        // Stop can begin while we wait. Its reply may be the very next line.
        drop(book);
        thread::sleep(Duration::from_millis(5));
    };
    let mut book = app.talks.book();
    if book.paused
        || !book
            .answers
            .get(&chat)
            .is_some_and(|a| a.id == id && a.ending.is_none())
    {
        return false;
    }
    let resume = matches!(heard, Heard::PermissionsEnded)
        && book.work.contains_key(&chat)
        && book.running.get(&chat).is_some_and(|r| !r.retire);
    let mut wait = None;
    let end = match heard {
        Heard::Fill(_)
        | Heard::Shortened { .. }
        | Heard::TurnTokens(_)
        | Heard::Included { .. }
        | Heard::ThreadTokens(_)
        | Heard::AnsweredAs(_) => {
            if let Some(answer) = book.answers.get_mut(&chat) {
                answer.record(app, heard);
            }
            return true;
        }
        Heard::Started { their_id, model } => {
            if let Some(report) = book
                .answers
                .get_mut(&chat)
                .and_then(|answer| answer.report.as_mut())
            {
                report.session = Some(their_id.clone());
            }
            let context = book.answers[&chat].context;
            let running = book.running.get(&chat);
            let retire = running.is_some_and(|r| r.retire);
            let account = running.and_then(|r| r.account);
            let work = book.work.get(&chat).cloned();
            drop(book);
            if app
                .store
                .chat_started(
                    chat,
                    (!retire
                        && work.is_none()
                        && context == nonlinear_core::ChatContext::default())
                    .then_some(their_id.as_str()),
                    account.map(|a| (id, model.as_str(), a.program)),
                )
                .is_ok()
            {
                if !retire && let Some(work) = work {
                    work.remember(context, their_id);
                }
                return true;
            }
            book = app.talks.book();
            SaidState::Stopped
        }
        Heard::Step(_) | Heard::Memory(_) => {
            let Some(work) = book.work.get(&chat).cloned() else {
                return false;
            };
            drop(book);
            let words = match &heard {
                Heard::Step(words) => *words,
                _ => "Saved a memory",
            };
            if let Ok(note) = app.store.chat_note(chat, words) {
                if let Heard::Memory(text) = heard {
                    work.preview(note, text);
                }
                app.live.name(Part::Chats);
                return true;
            }
            book = app.talks.book();
            SaidState::Stopped
        }
        Heard::Thinks => return true,
        Heard::Now(state) => {
            book.set(app, chat, state);
            return true;
        }
        Heard::Words(mut words) => {
            let Some(answer) = book.answers.get_mut(&chat) else {
                return false;
            };
            let fits = answer.append(&mut words);
            if !words.is_empty() {
                book.save_at = Some(Instant::now() + Duration::from_millis(500));
                drop(book);
                app.talks.news.send_replace(());
                match app.store.chat_add_and_save(&[(id, words)]) {
                    Ok((refused, _)) if !refused.is_empty() => {
                        drop(one);
                        refused_words(app, &refused);
                        return !refused.contains(&id);
                    }
                    Ok((_, true)) => app.talks.book().save_failed = false,
                    Ok(_) => {}
                    Err(CoreError::Stopping) => return false,
                    // The core kept the words. Giving them again would double them.
                    Err(_) => save_failed(app),
                }
                book = app.talks.book();
            }
            if fits {
                return true;
            }
            SaidState::Failed("The reply is too long. Ask for a shorter reply.".into())
        }
        Heard::TurnEnded => SaidState::Whole,
        Heard::PermissionsEnded => {
            if let Some(answer) = book.answers.get_mut(&chat) {
                answer.note = Some("Go ahead ended. The next step needs your permission.".into());
            }
            SaidState::Stopped
        }
        Heard::Stopped(why) => {
            if let Some(answer) = book.answers.get_mut(&chat) {
                answer.note = Some(match answer.note.take() {
                    Some(note) => format!("{note} {why}"),
                    None => why.into(),
                });
            }
            SaidState::Stopped
        }
        Heard::Reading(_) if book.answers[&chat].other_account => return true,
        Heard::SignedOut | Heard::Limit(_) if book.answers[&chat].other_account => {
            SaidState::Stopped
        }
        Heard::SignedOut => {
            wait = Some(ChatWait::SignIn);
            SaidState::Stopped
        }
        // Continue makes sense after an interruption only if the program said something.
        Heard::Ended(None)
            if book
                .running
                .get(&chat)
                .is_some_and(|run| run.account.is_some())
                && book.answers[&chat].words.trim().is_empty() =>
        {
            SaidState::Failed(FAILED.into())
        }
        Heard::Ended(None) => SaidState::Stopped,
        Heard::Ended(Some(_)) => SaidState::Failed(FAILED.into()),
        Heard::Problem(says) => SaidState::Failed(says),
        Heard::Reading(limit) => {
            book.note_limit(app, chat, limit);
            return true;
        }
        Heard::Limit(limit) => {
            let until = limit.full_again;
            book.note_limit(app, chat, limit);
            wait = Some(ChatWait::Limit { until });
            SaidState::Stopped
        }
        Heard::Tool(_) => SaidState::Failed(
            "The chat stopped because the program tried to use a tool. Choose another model."
                .into(),
        ),
    };
    if matches!(wait, Some(ChatWait::Limit { .. })) {
        // The answer that hit the limit stops. Later messages still belong to
        // the queue, even when the program reported the limit mid-answer.
        if let Some(who) = book.running.get(&chat).and_then(|run| run.account) {
            book.held_for_limit.insert(
                chat,
                Held {
                    place: ChatPlace::Account {
                        program: who.program,
                        account: who.id,
                    },
                    since: app.store.elapsed().1,
                },
            );
        }
    } else if end != SaidState::Whole && !resume {
        cancel(&mut book, chat);
    }
    let retire = app.store.work_stopped()
        || end != SaidState::Whole
        || book.running.get(&chat).is_some_and(|run| run.retire);
    let Some(reply) = book.answers.get_mut(&chat) else {
        return false;
    };
    let words = reply.words.trim_start();
    let lookup =
        (!retire && words.starts_with('{') && words.contains("\"look_up_earlier_messages\""))
            .then(|| std::mem::take(&mut reply.quotes));
    let run = if retire {
        book.take_program(chat)
    } else {
        None
    };
    if let Some(wait) = wait {
        book.set(app, chat, ChatState::Waits(wait));
    } else if matches!(
        book.state(chat),
        ChatState::Waits(ChatWait::Turn { .. } | ChatWait::Problem(_))
    ) {
        // The turn ended, so there is no longer a queue or retry to wait for.
        book.set(app, chat, ChatState::Writes);
    }
    drop(book);
    if let Some(run) = run {
        end_program(app, run);
    }
    let next = if finish(app, chat, end).is_err() {
        save_failed(app);
        None
    } else if app.talks.book().paused || !can_start(app) {
        None
    } else if resume {
        // Resume the same conversation, never replay an already executed command.
        // A newer queued message already starts the next turn in the stricter mode.
        let owner = Ctx {
            actor: nonlinear_core::Actor::Owner,
            session: None,
            request_id: None,
        };
        match app.store.chat_resume(&owner, chat) {
            Ok((Some(answer), waiting)) if waiting.is_empty() => Some((answer, None)),
            Err(_) => {
                app.talks.book().set(
                    app,
                    chat,
                    ChatState::Waits(ChatWait::Problem(
                        "Go ahead ended. Press Continue to resume the chat.".into(),
                    )),
                );
                None
            }
            _ => None,
        }
    } else if let Some(mut quotes) = lookup {
        match app.store.chat_lookup(chat, id) {
            Ok(Some((answer, text))) => {
                // chat_lookup allows five bounded results for this owner message.
                if !quotes.is_empty() {
                    quotes.push_str("\n\n");
                }
                quotes.push_str(&text);
                Some((answer, Some(quotes)))
            }
            Ok(None) => None,
            Err(_) => {
                save_failed(app);
                None
            }
        }
    } else {
        None
    };
    if let Some((answer, quotes)) = next {
        // The clock can have gone away while the store saved the new answer.
        let mut book = app.talks.book();
        if let Some(quotes) = quotes {
            book.lookup.insert(chat, (answer, quotes));
        }
        book.enqueue(
            chat,
            Request::Again {
                answer,
                go_on: true,
            },
        );
        if let Err(wait) = book.clock(app) {
            drop(book);
            failed(app, chat, wait, SaidState::Stopped);
        }
    }
    drop(one);
    app.talks.book().wake();
    false
}
impl Talks {
    pub(crate) fn next(
        &self,
        store: &Store,
        seen: &mut crate::words::Seen,
    ) -> Result<Option<nonlinear_wire::ChatNews>, CoreError> {
        let chat = seen.chat;
        let current = {
            let book = self.book();
            book.answers
                .get(&chat)
                .map(|a| a.id)
                .or_else(|| book.last.get(&chat).map(|(id, _)| *id))
        };
        if seen.said > 0
            && let Some(current) = current
            && seen.said < current
            && let Some((said, words)) =
                store.chat_words_before(chat, seen.said, seen.bytes, current)?
        {
            return Ok(Some(seen.words(said, 0, &words)));
        }
        let last = {
            let book = self.book();
            if let Some(answer) = book.answers.get(&chat) {
                if Some(answer.id) != current {
                    return Ok(None);
                }
                if answer.piece > 0 && (seen.said, seen.version) != (answer.id, answer.piece) {
                    return Ok(Some(seen.words(answer.id, answer.piece, &answer.words)));
                }
                None
            } else {
                book.last.get(&chat).copied()
            }
        };
        if let Some((said, piece)) = last
            && Some(said) == current
            && piece > 1
            && (seen.said, seen.version) != (said, piece)
            && let Some(last) = store
                .chat(chat, Some(said + 1))?
                .said
                .last()
                .filter(|s| s.id == said)
        {
            if seen.said != said || seen.bytes != last.words.len() {
                return Ok(Some(seen.words(said, piece, &last.words)));
            }
            seen.version = piece;
        }
        if seen.said == 0 {
            // Even before the first word, mark where this window began. Two
            // short turns can finish between one look and the next.
            seen.said = match current {
                Some(id) => id,
                None => store.read(|conn| {
                    let sql = "SELECT coalesce(max(id), 0) + 1 FROM chat_said
                               WHERE chat_id = ?1 AND said_by = 'model' AND state <> 'coming'";
                    Ok(conn.query_row(sql, [chat], |row| row.get(0))?)
                })?,
            };
        }
        let state = self.book().state(chat);
        if seen.state.as_ref() == Some(&state) {
            return Ok(None);
        }
        seen.state = Some(state.clone());
        Ok(Some(nonlinear_wire::ChatNews::State { chat, state }))
    }
}

impl Talks {
    fn wait_for_programs(&self, until: Instant, busy: impl Fn(&Book) -> bool) -> bool {
        let (book, _) = self
            .ended
            .wait_timeout_while(
                self.book(),
                until.saturating_duration_since(Instant::now()),
                |book| {
                    let wait = busy(book);
                    #[cfg(test)]
                    if wait && let Some(tell) = book.waiting_for_end.take() {
                        let _ = tell.send(());
                    }
                    wait
                },
            )
            .unwrap_or_else(PoisonError::into_inner);
        !busy(&book)
    }

    pub(crate) fn clear_folders(&self, app: &App) -> bool {
        let until = Instant::now() + WAIT_FOR_PROGRAM;
        let check = app.store.before_pause();
        let free = |chat| {
            self.wait_for_programs(until, |book| {
                check().is_ok()
                    && (book.starting.contains_key(&chat)
                        || book.running.contains_key(&chat)
                        || book.stopping.contains_key(&chat))
            }) && check().is_ok()
        };
        crate::chat_folders::clear_folders(&app.store, app.here.folder, &app.settings.log, free)
    }

    /// Keep a new start from slipping between the check and the change.
    pub(crate) fn without_account(
        &self,
        app: &Arc<App>,
        which: nonlinear_wire::WhichAccount,
        remove: impl FnOnce() -> Result<(), CoreError>,
    ) -> Result<(), Refusal> {
        let until = Instant::now() + WAIT_FOR_PROGRAM;
        let before = app.store.before_pause();
        let refused = |why| match why {
            CoreError::GoingBack => {
                Refusal::invalid("The account is still on the list. Wait a moment, then try again.")
            }
            other => Refusal::from(other),
        };
        let check = || {
            if app.asked.is_over() {
                return Err(CoreError::Stopping.into());
            }
            before().map_err(refused)
        };
        let closing = |book: &Book| {
            book.stopping
                .values()
                .any(|account| *account == Some(which))
        };
        loop {
            check()?;
            let alone = app.asked.changing_accounts(until, || check().is_err());
            let (chats, mut busy) = {
                let book = self.book();
                check()?;
                let chats = book
                    .running
                    .iter()
                    .filter_map(|(&chat, run)| (run.account == Some(which)).then_some(chat))
                    .collect::<Vec<_>>();
                let sending = book.answers.values().any(|a| a.sending == Some(which));
                (chats, sending || closing(&book))
            };
            let alone = alone.ok_or_else(|| {
                Refusal::invalid("The account folders are busy. Wait a moment, then try again.")
            })?;
            let mut active = Vec::new();
            for chat in chats {
                let gate = self.gate(chat);
                let Some(_one) = try_gate(&gate) else {
                    busy = true;
                    continue;
                };
                let mut book = self.book();
                if book
                    .running
                    .get(&chat)
                    .is_none_or(|run| run.account != Some(which))
                {
                    continue;
                }
                if book.starting.contains_key(&chat) {
                    // The next message has reserved this program, even
                    // before its start reaches the gate.
                    busy = true;
                } else if book.answers.contains_key(&chat) {
                    drop(book);
                    let name = app.store.chat(chat, None)?.chat.name;
                    active.push(if name.is_empty() {
                        format!("Chat {chat}")
                    } else {
                        name
                    });
                } else if let Some(run) = book.take_program(chat) {
                    drop(book);
                    end_quietly(app, run);
                }
            }
            if !active.is_empty() {
                return Err(Refusal::invalid(format!(
                    "Stop {} before removing this account.",
                    active.join(", ")
                )));
            }
            if !busy && !closing(&self.book()) {
                // The store checks again once it has the writer.
                check()?;
                return remove().map_err(refused);
            }
            // Let other accounts start while we wait. Check again afterwards:
            // a program may have started, or Stop may have kept one running.
            drop(alone);
            let ended = Instant::now() < until
                && self.wait_for_programs(until, |book| check().is_ok() && closing(book));
            check()?;
            if !ended {
                return Err(Refusal::invalid(
                    "A chat is still using this account. Wait for it to finish, then try again.",
                ));
            }
            if busy {
                thread::sleep(Duration::from_millis(5));
            }
        }
    }

    pub(crate) fn after_undo(&self, app: &App) {
        let chats = {
            let book = self.book();
            book.running
                .keys()
                .chain(book.waiting.iter().map(|(chat, _)| chat))
                .chain(book.answers.keys())
                .chain(book.work.keys())
                .chain(book.starting.keys())
                .copied()
                .collect::<std::collections::BTreeSet<_>>()
        };
        for chat in chats {
            self.trashed(app, chat);
        }
    }

    pub(crate) fn trashed(&self, app: &App, chat: i64) {
        let gate = self.gate(chat);
        let _one = lock(&gate);
        // A repeat of Trash can arrive after Put back.
        if matches!(
            app.store.chat_to_run(chat),
            Err(CoreError::NotFound(_) | CoreError::Forbidden(_))
        ) {
            if stop(app, chat, Stop::End).is_err() {
                save_failed(app);
            }
            let mut book = self.book();
            book.work.remove(&chat);
            book.last.remove(&chat);
            book.refresh_at.remove(&chat);
            book.codex.remove(&chat);
            book.limits.remove(&chat);
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
fn running_chat(app: &Arc<App>) -> i64 {
    let chat = answer(
        app,
        &nonlinear_core::testing::owner_ctx(),
        ChatOp::New {
            model: 1,
            for_work: None,
            tuning: None,
        },
    )
    .unwrap()
    .as_i64()
    .unwrap();
    until(|| {
        let book = app.talks.book();
        book.running.contains_key(&chat) && !book.starting.contains_key(&chat)
    });
    chat
}

#[cfg(test)]
const WAIT: Duration = Duration::from_secs(10);

#[cfg(test)]
fn until(so: impl Fn() -> bool) {
    let since = Instant::now();
    while !so() {
        assert!(since.elapsed() < WAIT);
        thread::sleep(Duration::from_millis(5));
    }
}

#[test]
#[allow(clippy::unwrap_used)]
fn an_old_choice_cannot_name_a_different_model_after_a_refresh() {
    let b = nonlinear_core::testing::Bench::new();
    let settings = crate::Settings {
        talk_with: Some(Arc::new(crate::talk::Prepared::default())),
        ..crate::Settings::default()
    };
    let app = App::new(Arc::new(b.store), 1, settings).unwrap();
    app.talks.refresh(&app, None);
    let mut book = app.talks.book();
    let mut old = book.models.clone();
    let unchanged = old[1].id;
    let gone = old[0].id;
    // The program used to have another model in the first place.
    old[0].name = "3".into();
    book.models = old;
    book.looked_at = Some(Instant::now() - Duration::from_secs(31));
    drop(book);
    app.talks.refresh(&app, None);
    let book = app.talks.book();
    let refreshed = &book.models;
    assert_eq!(refreshed[1].id, unchanged);
    assert!(book.choice(gone).is_err());
}

#[test]
#[allow(clippy::unwrap_used)]
fn a_word_waiting_at_the_gate_can_still_be_followed_by_the_stop_reply() {
    use nonlinear_core::testing::{Bench, owner_ctx};

    // A single reader must pass on the word before it can read the reply.
    struct Reading;
    impl Talk for Reading {
        fn say(&mut self, _: &Said) -> Result<(), TalkError> {
            unreachable!()
        }
        fn stop_turn(&mut self) -> Result<(), TalkError> {
            Ok(())
        }
        fn end(self: Box<Self>) {}
    }

    let b = Bench::new();
    let settings = crate::Settings {
        talk_with: Some(Arc::new(crate::talk::Prepared::default())),
        ..crate::Settings::default()
    };
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    app.talks.refresh(&app, None);
    let chat = running_chat(&app);
    let question = app.store.chat_say(&owner_ctx(), chat, "one", &[]).unwrap();
    let id = app.store.chat_take(question).unwrap().unwrap();
    app.talks.book().running.get_mut(&chat).unwrap().program = Box::new(Reading);
    app.talks.book().answers.insert(chat, Answer::new(id));
    assert!(heard(&app, chat, id, Heard::Words("first ".into())));
    let gate = app.talks.gate(chat);
    thread::scope(|scope| {
        let _one = lock(&gate);
        scope.spawn(|| {
            if heard(&app, chat, id, Heard::Words("last".into())) {
                heard(&app, chat, id, Heard::TurnEnded);
            }
        });
        // Only the reader can have taken a second handle to the gate.
        let since = Instant::now();
        while Arc::strong_count(&gate) == 1 {
            assert!(since.elapsed() < Duration::from_secs(5));
            thread::sleep(Duration::from_millis(5));
        }
        stop(&app, chat, Stop::Turn).unwrap();
    });
    let said = app.store.chat(chat, None).unwrap().said;
    assert_eq!(said[1].words, "first last");
    assert_eq!(said[1].state, SaidState::Stopped);
    assert!(app.talks.book().running.contains_key(&chat));
    app.stop_chats().unwrap();
}

#[test]
#[allow(clippy::unwrap_used)]
fn the_clock_only_wakes_the_thread_that_starts_chats() {
    let b = nonlinear_core::testing::Bench::new();
    let app = Arc::new(App::new(Arc::new(b.store), 1, crate::Settings::default()).unwrap());
    // Keep the receiver here so the other thread cannot get there first.
    let (wake, work) = std::sync::mpsc::sync_channel(1);
    app.talks.book().wake = Some(wake);
    app.talks.book().enqueue(1, Request::Begin);
    tick(&app);
    assert_eq!(work.try_recv(), Ok(()));
    assert_eq!(app.talks.book().waiting.len(), 1);
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod between_calls {
    use super::*;
    use crate::talk::Prepared;
    use nonlinear_core::testing::{Bench, owner_ctx};
    use nonlinear_wire::WhichAccount;
    use std::sync::mpsc;

    fn quiet(store: Store) -> (Arc<App>, i64, WhichAccount) {
        let settings = crate::Settings {
            talk_with: Some(Arc::new(Prepared::default())),
            ..crate::Settings::default()
        };
        let app = Arc::new(App::new(Arc::new(store), 1, settings).unwrap());
        // Drive the clock and the queue here, one step at a time.
        app.talks.book().wake = Some(mpsc::sync_channel(1).0);
        app.talks.refresh(&app, None);
        let chat = running_chat(&app);
        let which = app.talks.book().running[&chat].account.unwrap();
        (app, chat, which)
    }

    #[test]
    fn a_late_sign_out_does_not_block_the_new_account() {
        let b = Bench::new();
        let (app, chat, _) = quiet(b.store);
        let question = app.store.chat_say(&owner_ctx(), chat, "one", &[]).unwrap();
        let id = app.store.chat_take(question).unwrap().unwrap();
        app.talks.book().answers.insert(chat, Answer::new(id));
        app.talks.book().models[1].place = ChatPlace::Account {
            program: nonlinear_wire::AiProgram::Codex,
            account: None,
        };
        answer(
            &app,
            &owner_ctx(),
            ChatOp::Model {
                chat,
                model: 2,
                work: None,
            },
        )
        .unwrap();
        assert!(heard(&app, chat, id, Heard::Words("part".into())));
        assert!(!heard(&app, chat, id, Heard::SignedOut));
        assert_eq!(app.talks.book().state(chat), ChatState::Quiet);
        assert_eq!(app.store.chat(chat, None).unwrap().said[1].words, "part");
    }

    #[test]
    fn taking_an_account_off_leaves_a_reserved_program_in_place() {
        let b = Bench::new();
        let (app, chat, which) = quiet(b.store);
        let id = app.store.chat_say(&owner_ctx(), chat, "next", &[]).unwrap();
        let mut book = app.talks.book();
        book.enqueue(chat, Request::Message(id));
        let (_, request, _) = book.next_request(&app, Some(chat), 1).unwrap();
        drop(book);
        // The start owns the program but hasn't reached the gate yet.
        let result = app.talks.without_account(&app, which, || Ok(()));
        assert!(result.is_err());
        assert!(app.talks.book().running.contains_key(&chat));
        start(&app, chat, request);
        app.stop_chats().unwrap();
    }

    #[test]
    fn only_what_waits_for_a_reset_goes_on_after_a_restart() {
        let b = Bench::new();
        let clock = Arc::clone(&b.clock);
        let (app, chat, _) = quiet(b.store);
        app.resume_held_chats();
        let store = Arc::clone(&app.store);
        // One from before, which the owner never sent again.
        store.chat_say(&owner_ctx(), chat, "older", &[]).unwrap();
        let said = store.chat_say(&owner_ctx(), chat, "later", &[]).unwrap();
        let place = store.chat_to_run(chat).unwrap().place;
        let wait = ChatWait::Limit {
            until: Some(store.now() + 60_000),
        };
        app.talks.book().enqueue(chat, Request::Message(said));
        hold_for_limit(&app, chat, place, wait.clone());
        tick(&app);
        let restart = || {
            let settings = crate::Settings::default();
            let next = Arc::new(App::new(Arc::clone(&store), 1, settings).unwrap());
            next.talks.book().wake = Some(mpsc::sync_channel(1).0);
            next.resume_held_chats();
            next
        };
        let next = restart();
        assert_eq!(next.talks.book().state(chat), ChatState::Waits(wait));
        let waiting: Vec<_> = next.talks.book().waiting.iter().copied().collect();
        assert!(waiting == [(chat, Request::Message(said))]);
        let goes = || {
            let mut book = next.talks.book();
            book.next_request(&next, Some(chat), 1).is_some()
        };
        assert!(!goes());
        clock.advance(60_000);
        assert!(goes());
        // Stop is for good, also if the server ends before its clock looks again. The
        // message stays, for the owner to send.
        stop(&app, chat, Stop::Turn).unwrap();
        assert!(restart().talks.book().waiting.is_empty());
        tick(&app);
        assert!(restart().talks.book().waiting.is_empty());
        assert_eq!(store.chat(chat, None).unwrap().said[1].words, "later");
    }

    #[test]
    fn a_program_returned_by_stop_cannot_be_taken_twice() {
        let b = Bench::new();
        let (app, chat, _) = quiet(b.store);
        let mut book = app.talks.book();
        let run = book.take_program(chat).unwrap();
        let place = Place::Stopping(&app.talks, chat);
        book.running.insert(chat, run);
        // Going back can take programs even while Stop has the gate.
        let second = book.take_program(chat);
        drop(book);
        drop(place);
        assert!(second.is_none());
        app.stop_chats().unwrap();
    }

    #[test]
    fn another_account_can_go_during_a_send() {
        struct Sending(WhichAccount, mpsc::Sender<Result<(), Refusal>>);
        impl Talk for Sending {
            fn say(&mut self, words: &Said) -> Result<(), TalkError> {
                let app = words.answer.app.upgrade().unwrap();
                let other = WhichAccount {
                    id: Some(2),
                    ..self.0
                };
                for which in [other, self.0] {
                    self.1
                        .send(app.talks.without_account(&app, which, || Ok(())))
                        .unwrap();
                }
                Ok(())
            }
            fn stop_turn(&mut self) -> Result<(), TalkError> {
                unreachable!()
            }
            fn end(self: Box<Self>) {}
        }
        let b = Bench::new();
        let (app, chat, which) = quiet(b.store);
        let (tell, result) = mpsc::channel();
        app.talks.book().running.get_mut(&chat).unwrap().program = Box::new(Sending(which, tell));
        answer(
            &app,
            &owner_ctx(),
            ChatOp::Say {
                chat,
                words: "one".into(),
                files: vec![],
                drawings: None,
                purpose: None,
            },
        )
        .unwrap();
        result.recv_timeout(WAIT).unwrap().unwrap();
        assert!(result.recv_timeout(WAIT).unwrap().is_err());
        app.stop_chats().unwrap();
    }

    fn refused(store: Store) -> (Arc<App>, i64) {
        let (app, chat, _) = quiet(store);
        let question = app.store.chat_say(&owner_ctx(), chat, "one", &[]).unwrap();
        let id = app.store.chat_take(question).unwrap().unwrap();
        app.talks.book().answers.insert(chat, Answer::new(id));
        // The last piece is waiting in memory for an answer already closed on disk.
        app.store.chat_said(id, SaidState::Stopped).unwrap();
        app.store.chat_add(&[]).unwrap();
        assert!(
            app.store
                .chat_add(&[(id, "last".into())])
                .unwrap()
                .is_empty()
        );
        app.talks.book().save_at = Some(Instant::now());
        (app, chat)
    }

    #[test]
    fn refused_words_tell_a_waiting_stop_to_end_the_program() {
        let b = Bench::new();
        let (app, chat) = refused(b.store);
        let gate = app.talks.gate(chat);
        let one = lock(&gate);
        let (ack, receive) = mpsc::sync_channel(1);
        app.talks.book().answers.get_mut(&chat).unwrap().stopping = Some((ack, 0));
        tick(&app);
        assert_eq!(receive.try_recv(), Ok(false));
        drop(one);
        app.stop_chats().unwrap();
    }

    #[test]
    fn shutdown_interrupts_the_wait_for_an_account_folder() {
        let b = Bench::new();
        let (app, _, which) = quiet(b.store);
        let (tell, reply) = mpsc::channel();
        let (blocked, waiting) = mpsc::channel();
        *lock(&app.asked.waiting_for_folder) = Some(blocked);
        thread::scope(|scope| {
            let folder = app.asked.using_folder();
            scope.spawn(|| {
                tell.send(app.talks.without_account(&app, which, || Ok(())))
                    .unwrap()
            });
            waiting.recv_timeout(Duration::from_secs(10)).unwrap();
            app.asked.stop();
            let result = reply.recv_timeout(Duration::from_secs(2));
            drop(folder);
            assert_eq!(
                result.unwrap().unwrap_err().message,
                CoreError::Stopping.to_string()
            );
        });
        app.stop_chats().unwrap();
    }

    #[test]
    fn an_account_stays_when_a_pause_ends_its_program() {
        let b = Bench::new();
        let (app, _, which) = quiet(b.store);
        app.stop_chats().unwrap();
        let result = crate::removed::from_the_list(&app, &owner_ctx(), which, &[]);
        app.allow_chats();
        assert!(
            app.store
                .accounts()
                .unwrap()
                .iter()
                .any(|a| a.which() == which)
        );
        let why = result.unwrap_err().message;
        assert!(why.contains("still") && why.contains("try again"), "{why}");
    }

    #[test]
    fn the_clock_retries_refused_words_after_the_gate_opens() {
        let b = Bench::new();
        let (app, chat) = refused(b.store);
        let gate = app.talks.gate(chat);
        let (done, finished) = mpsc::channel();
        thread::scope(|scope| {
            let one = lock(&gate);
            scope.spawn(|| {
                tick(&app);
                done.send(()).unwrap();
            });
            let early = finished.recv_timeout(Duration::from_secs(2));
            drop(one);
            early.unwrap();
        });
        tick(&app);
        assert!(!app.talks.book().answers.contains_key(&chat));
        assert!(!app.talks.book().running.contains_key(&chat));
        app.stop_chats().unwrap();
    }

    #[test]
    fn the_clock_hands_off_the_end_after_refused_words() {
        struct Closing(mpsc::Sender<thread::ThreadId>);
        impl Talk for Closing {
            fn say(&mut self, _: &Said) -> Result<(), TalkError> {
                unreachable!()
            }
            fn stop_turn(&mut self) -> Result<(), TalkError> {
                unreachable!()
            }
            fn end(self: Box<Self>) {
                self.0.send(thread::current().id()).unwrap();
            }
        }
        let b = Bench::new();
        let (app, chat) = refused(b.store);
        let (tell, ended) = mpsc::channel();
        app.talks.book().running.get_mut(&chat).unwrap().program = Box::new(Closing(tell));
        tick(&app);
        app.stop_chats().unwrap();
        assert_ne!(ended.try_recv().unwrap(), thread::current().id());
    }

    #[test]
    fn a_tune_can_finish_between_the_first_look_and_the_gate() {
        use rusqlite::hooks::{AuthAction, AuthContext, Authorization, TransactionOperation};
        let b = Bench::new();
        let (app, chat, _) = quiet(b.store);
        let ctx = owner_ctx();
        let mut first = Some(ctx.clone());
        let store = Arc::downgrade(&app.store);
        // As the retry finishes its first read, let the first call and Trash go through.
        let listen = move |event: AuthContext<'_>| {
            if let AuthAction::Transaction {
                operation: TransactionOperation::Rollback,
            } = event.action
                && let Some(ctx) = first.take()
            {
                let store = store.upgrade().unwrap();
                store
                    .chat_tune(&ctx, chat, &Tuning::default(), Some("one"))
                    .unwrap();
                let kind = nonlinear_wire::TrashKind::Chat;
                let id = chat.to_string();
                store.trash(&owner_ctx(), kind, &id).unwrap();
                // The connection that reads is in the middle of its question.
                let event = store
                    .with_writer(|c| {
                        Ok(c.query_row("SELECT max(id) FROM events", [], |r| r.get(0))?)
                    })
                    .unwrap();
                let row = nonlinear_wire::ShownInTrash {
                    kind,
                    id,
                    event,
                    shared_projects: vec![],
                };
                store.empty_trash(&owner_ctx(), &[row]).unwrap();
            }
            Authorization::Allow
        };
        app.store
            .with_reader(|c| Ok(c.authorizer(Some(listen))?))
            .unwrap();
        let op = ChatOp::Tune {
            chat,
            tuning: Tuning::default(),
            instructions: Some("one".into()),
        };
        let reply = answer(&app, &ctx, op);
        assert!(app.store.has_answered(&ctx).unwrap());
        assert!(app.store.chat_to_run(chat).is_err());
        assert_eq!(reply.unwrap(), Value::Null);
        app.stop_chats().unwrap();
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod going_back {
    use super::*;
    use crate::talk::Prepared;
    use nonlinear_core::testing::{Bench, owner_ctx, shown};
    use std::sync::mpsc;

    fn chat_without_a_program(store: Store) -> (Arc<App>, Arc<Prepared>, i64) {
        let fake = Arc::new(Prepared::default());
        let settings = crate::Settings {
            talk_with: Some(fake.clone()),
            ..crate::Settings::default()
        };
        let app = Arc::new(App::new(Arc::new(store), 1, settings).unwrap());
        app.talks.refresh(&app, None);
        let place = app.talks.book().models[0].place;
        let new = NewChat {
            place,
            model: "1".into(),
        };
        let chat = app.store.chat_new(&owner_ctx(), &new).unwrap();
        (app, fake, chat)
    }

    // Let the pause begin inside the next write, while the chat still holds its gate.
    fn pause_at_write(app: &Arc<App>, work: impl FnOnce() + Send) {
        let (tell, heard) = mpsc::channel();
        let mut once = Some(tell);
        let weak = Arc::downgrade(app);
        app.store
            .with_writer(|conn| {
                conn.progress_handler(
                    1,
                    Some(move || {
                        if let Some(tell) = once.take() {
                            let app = weak.upgrade().unwrap();
                            tell.send(()).unwrap();
                            until(|| app.talks.book().paused);
                        }
                        false
                    }),
                )?;
                Ok(())
            })
            .unwrap();
        thread::scope(|scope| {
            scope.spawn(work);
            heard.recv_timeout(WAIT).unwrap();
            app.stop_chats().unwrap();
        });
    }

    #[test]
    fn a_second_go_back_waits_until_the_first_has_let_chats_go() {
        let b = Bench::quick();
        let (app, _, _) = chat_without_a_program(b.store);
        let backup = app.store.back_up().unwrap();
        app.stop_chats().unwrap();
        let mut ready = app.store.get_ready_to_go_back(&backup.dir).unwrap();
        let first = app.clone();
        let mac = Arc::new(crate::StandIn::default());
        let desk: Arc<dyn crate::Desk> = mac.clone();
        let second = desk.clone();
        let path = backup.dir.clone();
        ready.when_changes_resume(move || {
            // The writer is free, but the first pause still belongs to this call.
            assert!(!first.store.is_going_back());
            let result = crate::backups::go_back(&first, &second, &path);
            first.allow_chats();
            assert_eq!(
                result.unwrap_err().status,
                axum::http::StatusCode::SERVICE_UNAVAILABLE
            );
        });
        ready.give_up();
        assert!(!app.talks.book().paused);
        crate::backups::go_back(&app, &desk, &backup.dir).unwrap();
        assert!(app.talks.book().paused);
        mac.ready_to_go_back().unwrap().give_up();
        assert!(!app.talks.book().paused);
    }

    #[test]
    fn an_account_waiting_for_the_writer_stays_when_going_back() {
        let b = Bench::new();
        let (app, _, _) = chat_without_a_program(b.store);
        let which = app.store.accounts().unwrap()[0].which();
        pause_at_write(&app, || {
            let result = crate::removed::from_the_list(&app, &owner_ctx(), which, &[]);
            assert!(result.is_err(), "the account went during the pause");
        });
        app.allow_chats();
        assert!(
            app.store
                .accounts()
                .unwrap()
                .iter()
                .any(|a| a.which() == which)
        );
    }

    fn at_event(app: &Arc<App>, action: fn(&Arc<App>)) {
        use rusqlite::hooks::{AuthAction, AuthContext, Authorization};
        let mut once = Some((Arc::downgrade(app), action));
        // The change and its history are in the same transaction.
        let listen = move |event: AuthContext<'_>| {
            if let AuthAction::Insert {
                table_name: "events",
            } = event.action
                && let Some((app, action)) = once.take()
            {
                action(&app.upgrade().unwrap());
            }
            Authorization::Allow
        };
        app.store
            .with_writer(|conn| Ok(conn.authorizer(Some(listen))?))
            .unwrap();
    }

    #[test]
    fn shutdown_as_the_store_notes_a_tune_keeps_the_old_settings() {
        let b = Bench::new();
        let (app, _, chat) = chat_without_a_program(b.store);
        at_event(&app, |app| app.stop_programs());
        let op = ChatOp::Tune {
            chat,
            tuning: Tuning::default(),
            instructions: Some("new".into()),
        };
        let reply = answer(&app, &owner_ctx(), op);
        assert!(app.store.chat_to_run(chat).unwrap().instructions.is_empty());
        assert_eq!(reply.unwrap_err().message, CoreError::Stopping.to_string());
    }

    #[test]
    fn shutdown_as_the_store_notes_an_emptying_leaves_the_chat_in_the_trash() {
        let b = Bench::new();
        let (app, _, chat) = chat_without_a_program(b.store);
        let kind = nonlinear_wire::TrashKind::Chat;
        let id = chat.to_string();
        app.store.trash(&owner_ctx(), kind, &id).unwrap();
        let rows = shown(&app.store, &[nonlinear_core::TrashId { kind, id }]);
        at_event(&app, |app| app.stop_programs());
        let reply = app.store.empty_trash(&owner_ctx(), &rows);
        assert_eq!(app.store.trashed().unwrap().items.len(), 1);
        assert!(matches!(reply, Err(CoreError::Stopping)));
    }

    #[test]
    fn calling_off_the_pause_does_not_revive_a_removal() {
        let b = Bench::new();
        let (app, _, _) = chat_without_a_program(b.store);
        let which = app.store.accounts().unwrap()[0].which();
        at_event(&app, |app| {
            app.stop_chats().unwrap();
            app.allow_chats();
        });
        let result = crate::removed::from_the_list(&app, &owner_ctx(), which, &[]);
        assert!(
            result.is_err(),
            "the old request took the account off the list"
        );
        assert!(
            app.store
                .accounts()
                .unwrap()
                .iter()
                .any(|a| a.which() == which)
        );
    }

    #[test]
    fn a_tune_waiting_for_the_writer_stops_at_a_pause() {
        let b = Bench::new();
        let (app, _, chat) = chat_without_a_program(b.store);
        pause_at_write(&app, || {
            let op = ChatOp::Tune {
                chat,
                tuning: Tuning::default(),
                instructions: Some("new".into()),
            };
            assert!(
                answer(&app, &owner_ctx(), op).is_err(),
                "saved during the pause"
            );
        });
        assert!(app.store.chat_to_run(chat).unwrap().instructions.is_empty());
    }

    fn emptied_chat(store: Store) -> (Arc<App>, i64, PathBuf) {
        let (app, _, chat) = chat_without_a_program(store);
        let path = folder(&app.store, chat).unwrap();
        let kind = nonlinear_wire::TrashKind::Chat;
        let id = chat.to_string();
        app.store.trash(&owner_ctx(), kind, &id).unwrap();
        let rows = shown(&app.store, &[nonlinear_core::TrashId { kind, id }]);
        app.store.empty_trash(&owner_ctx(), &rows).unwrap();
        (app, chat, path)
    }

    #[test]
    fn emptying_waits_for_the_program_before_taking_the_folder() {
        let b = Bench::new();
        let (app, chat, path) = emptied_chat(b.store);
        let (tell, waiting) = mpsc::channel();
        app.talks.book().waiting_for_end = Some(tell);
        app.talks.book().stopping.insert(chat, None);
        let place = Place::Stopping(&app.talks, chat);
        thread::scope(|scope| {
            let done = scope.spawn(|| app.talks.clear_folders(&app));
            // Let the program finish only once the emptying has met it.
            waiting.recv_timeout(WAIT).unwrap();
            assert!(path.exists());
            drop(place);
            assert!(done.join().unwrap());
            assert!(!path.exists());
        });
    }

    #[test]
    fn a_replacement_data_folder_is_safe_while_emptying_waits() {
        let b = Bench::new();
        let (app, chat, path) = emptied_chat(b.store);
        let aside = tempfile::TempDir::new().unwrap();
        let (tell, waiting) = mpsc::channel();
        app.talks.book().waiting_for_end = Some(tell);
        app.talks.book().stopping.insert(chat, None);
        let place = Place::Stopping(&app.talks, chat);
        thread::scope(|scope| {
            let done = scope.spawn(|| app.talks.clear_folders(&app));
            waiting.recv_timeout(WAIT).unwrap();
            std::fs::rename(app.store.dir(), aside.path().join("old")).unwrap();
            std::fs::create_dir_all(&path).unwrap();
            let file = path.join("report.md");
            std::fs::write(&file, "kept").unwrap();
            drop(place);
            let cleared = done.join().unwrap();
            assert_eq!(std::fs::read_to_string(file).unwrap(), "kept");
            assert!(!cleared);
        });
    }

    #[test]
    fn two_emptyings_take_a_chat_folder_away_only_once() {
        let b = Bench::new();
        let (app, _, _) = emptied_chat(b.store);
        let (entered, inside) = mpsc::channel();
        let (release, wait) = mpsc::channel();
        let store = &app.store;
        thread::scope(|scope| {
            let first = scope.spawn(move || {
                store.clear_chat_folders(|_| {
                    entered.send(()).unwrap();
                    wait.recv_timeout(WAIT).unwrap();
                    true
                })
            });
            inside.recv_timeout(WAIT).unwrap();
            let (again, second) = mpsc::channel();
            let next = scope.spawn(move || {
                store.clear_chat_folders(|_| {
                    again.send(()).unwrap();
                    true
                })
            });
            let twice = second.recv_timeout(Duration::from_millis(100)).is_ok();
            release.send(()).unwrap();
            assert!(first.join().unwrap().unwrap());
            assert!(next.join().unwrap().unwrap());
            assert!(!twice);
        });
    }

    #[test]
    fn a_pause_while_waiting_for_a_chat_folder_is_quiet() {
        let b = Bench::new();
        let (app, _, path) = emptied_chat(b.store);
        let log = crate::Log::new(|line| panic!("{line}"));
        assert!(!crate::chat_folders::clear_folders(
            &app.store,
            app.here.folder,
            &log,
            |_| {
                app.store.pause_removals(false);
                false
            }
        ));
        assert!(path.exists());
    }

    #[test]
    fn a_pause_leaves_an_emptied_chat_folder_for_the_next_start() {
        let b = Bench::new();
        let (app, _, path) = emptied_chat(b.store);
        app.stop_chats().unwrap();
        assert!(!app.talks.clear_folders(&app));
        assert!(path.exists());
    }

    #[test]
    fn calling_it_off_wakes_a_message_saved_before_the_first_clock() {
        let b = Bench::new();
        let (app, fake, chat) = chat_without_a_program(b.store);
        pause_at_write(&app, || {
            let say = ChatOp::Say {
                chat,
                words: "one".into(),
                files: vec![],
                drawings: None,
                purpose: None,
            };
            answer(&app, &owner_ctx(), say).unwrap();
        });
        assert!(fake.begun().is_empty());
        assert!(app.talks.book().wake.is_none());
        app.allow_chats();
        until(|| !fake.sent().is_empty());
        app.stop_chats().unwrap();
        assert_eq!(fake.sent().len(), 1);
        assert_eq!(fake.sent()[0].words, "one");
    }

    #[test]
    fn stop_all_ends_the_program_while_the_marker_is_still_waiting() {
        let b = Bench::new();
        let (app, fake, chat) = chat_without_a_program(b.store);
        fake.prepare(vec![]);
        let said = app.store.chat_say(&owner_ctx(), chat, "one", &[]).unwrap();
        app.talks.book().enqueue(chat, Request::Message(said));
        dispatch(&app, Some(chat));
        until(|| !fake.sent().is_empty());
        thread::scope(|scope| {
            let hold = app.store.hold_stop_file();
            let press = scope.spawn(|| app.stop_all(&owner_ctx(), false));
            until(|| !fake.ended().is_empty());
            assert!(!press.is_finished());
            drop(hold);
            press.join().unwrap().unwrap();
        });
        app.stop_chats().unwrap();
    }

    #[test]
    fn stop_all_between_resume_and_queue_keeps_the_answer_finishing() {
        let b = Bench::new();
        let (app, fake, chat) = chat_without_a_program(b.store);
        fake.prepare(vec![]);
        let say = |words| app.store.chat_say(&owner_ctx(), chat, words, &[]).unwrap();
        let first = say("one");
        app.talks.book().enqueue(chat, Request::Message(first));
        dispatch(&app, Some(chat));
        until(|| !fake.sent().is_empty());
        let next = say("two");
        let (chosen, waiting) = app.store.chat_resume(&owner_ctx(), chat).unwrap();
        assert_eq!(chosen, Some(next));
        app.stop_all(&owner_ctx(), true).unwrap();
        queue_resume(&app, chat, chosen, waiting, true).unwrap();
        fake.reply(chat, Heard::Words("last".into()));
        fake.reply(chat, Heard::TurnEnded);
        until(|| !fake.ended().is_empty());
        let said = app.store.chat(chat, None).unwrap().said;
        assert_eq!(said[1].state, SaidState::Whole);
        assert_eq!(said[1].words, "last");
        assert_eq!(said[2].state, SaidState::Waits);
        assert_eq!(fake.sent().len(), 1);
        app.stop_chats().unwrap();
    }

    fn pause_during_send(with_history: bool) {
        let b = Bench::new();
        let (app, fake, chat) = chat_without_a_program(b.store);
        let say = |words| app.store.chat_say(&owner_ctx(), chat, words, &[]).unwrap();
        // With history the first write notes the copy, before taking the message.
        // Without history the first write takes the message itself.
        if with_history {
            let answer = app.store.chat_take(say("earlier")).unwrap().unwrap();
            app.store.chat_said(answer, SaidState::Stopped).unwrap();
        }
        for words in ["one", "two"] {
            let id = say(words);
            app.talks.book().enqueue(chat, Request::Message(id));
        }
        pause_at_write(&app, || dispatch(&app, Some(chat)));
        assert_eq!(fake.sent().len(), usize::from(!with_history));
        assert_eq!(
            app.talks.book().waiting.len(),
            if with_history { 2 } else { 1 }
        );
        app.allow_chats();
        until(|| fake.sent().len() >= 2);
        app.stop_chats().unwrap();
        let sent = fake.sent();
        assert_eq!(sent.len(), 2);
        assert!(sent[0].words.ends_with("one"));
        assert!(sent[1].words.ends_with("two"));
    }

    #[test]
    fn a_pause_before_taking_the_message_keeps_both_messages_waiting() {
        pause_during_send(true);
    }

    #[test]
    fn a_pause_while_taking_the_message_leaves_only_the_next_one_waiting() {
        pause_during_send(false);
    }

    #[test]
    fn going_back_waits_when_the_next_message_finds_the_program_gone() {
        struct Gone(mpsc::Sender<()>, mpsc::Receiver<()>);
        impl Talk for Gone {
            fn has_ended(&self) -> bool {
                true
            }
            fn say(&mut self, _: &Said) -> Result<(), TalkError> {
                unreachable!()
            }
            fn stop_turn(&mut self) -> Result<(), TalkError> {
                unreachable!()
            }
            fn end(self: Box<Self>) {
                self.0.send(()).unwrap();
                self.1.recv_timeout(WAIT).unwrap();
            }
        }

        let b = Bench::new();
        let (app, fake, chat) = chat_without_a_program(b.store);
        let (ending, in_end) = mpsc::channel();
        let (finish, wait) = mpsc::channel();
        let id = app.store.chat_say(&owner_ctx(), chat, "next", &[]).unwrap();
        let mut book = app.talks.book();
        book.running.insert(
            chat,
            Running {
                context: Default::default(),
                chat,
                program: Box::new(Gone(ending, wait)),
                root: None,
                account: None,
                spoke: true,
                knows: false,
                retire: false,
                quiet_since: app.store.elapsed().1,
            },
        );
        book.enqueue(chat, Request::Message(id));
        drop(book);
        thread::scope(|scope| {
            scope.spawn(|| dispatch(&app, Some(chat)));
            in_end.recv_timeout(WAIT).unwrap();
            let pause = scope.spawn(|| app.stop_chats());
            until(|| app.talks.book().paused);
            let stopping = app.talks.book().stopping.contains_key(&chat);
            finish.send(()).unwrap();
            pause.join().unwrap().unwrap();
            assert!(stopping);
        });
        assert!(fake.begun().is_empty());
    }
}

#[test]
#[allow(clippy::unwrap_used)]
fn going_back_waits_for_a_quiet_program_already_on_its_way_out() {
    let b = nonlinear_core::testing::Bench::new();
    let settings = crate::Settings {
        talk_with: Some(Arc::new(crate::talk::Prepared::default())),
        ..crate::Settings::default()
    };
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    app.talks.refresh(&app, None);
    let chat = running_chat(&app);
    // The clock has taken it out of the list but hasn't finished ending it.
    let run = app.talks.book().take_program(chat).unwrap();
    let (done, heard) = std::sync::mpsc::channel();
    thread::scope(|scope| {
        scope.spawn(|| done.send(app.stop_chats()).unwrap());
        let since = Instant::now();
        while !app.talks.book().paused {
            assert!(since.elapsed() < Duration::from_secs(5));
            thread::sleep(Duration::from_millis(5));
        }
        let early = heard.recv_timeout(Duration::from_secs(1));
        end_program(&app, run);
        assert!(early.is_err(), "{early:?}");
        heard.recv_timeout(Duration::from_secs(5)).unwrap().unwrap();
    });
}

#[test]
#[allow(clippy::unwrap_used)]
fn a_running_chat_needs_no_list_even_when_its_model_disappears() {
    let b = nonlinear_core::testing::Bench::new();
    let fake = Arc::new(crate::talk::Prepared::default());
    let settings = crate::Settings {
        talk_with: Some(fake.clone()),
        ..crate::Settings::default()
    };
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    app.talks.refresh(&app, None);
    let chat = running_chat(&app);
    app.talks.book().models.remove(0);
    app.talks.book().looked_at = Some(Instant::now() - Duration::from_secs(31));
    answer(
        &app,
        &nonlinear_core::testing::owner_ctx(),
        ChatOp::Say {
            chat,
            words: "one".into(),
            files: vec![],
            drawings: None,
            purpose: None,
        },
    )
    .unwrap();
    until(|| !fake.sent().is_empty());
    assert_eq!(fake.looks(), 1);
    assert_eq!(fake.sent().len(), 1);
    app.stop_chats().unwrap();
}

#[test]
#[allow(clippy::unwrap_used)]
fn a_failed_look_keeps_the_models_but_an_empty_list_replaces_them() {
    let b = nonlinear_core::testing::Bench::new();
    let fake = Arc::new(crate::talk::Prepared::default());
    let settings = crate::Settings {
        talk_with: Some(fake.clone()),
        ..crate::Settings::default()
    };
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    let models = || answer(&app, &nonlinear_core::testing::owner_ctx(), ChatOp::Models).unwrap();
    let before = models();
    assert!(!before.as_array().unwrap().is_empty());
    app.talks.book().looked_at = None;
    fake.list(Err(TalkError::Failed));
    assert_eq!(models(), before);
    fake.list(Ok(vec![]));
    assert_eq!(models(), json!([]));
}

#[test]
#[allow(clippy::unwrap_used)]
fn tuning_and_starting_ask_only_for_a_missing_model() {
    let b = nonlinear_core::testing::Bench::new();
    let fake = Arc::new(crate::talk::Prepared::default());
    let settings = crate::Settings {
        talk_with: Some(fake.clone()),
        ..crate::Settings::default()
    };
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    let ask = |op| answer(&app, &nonlinear_core::testing::owner_ctx(), op).unwrap();
    ask(ChatOp::Models);
    let chat = running_chat(&app);
    ask(ChatOp::Stop { chat });
    let tune = || {
        ask(ChatOp::Tune {
            chat,
            tuning: Tuning::default(),
            instructions: Some("short".into()),
        })
    };
    app.talks.book().looked_at = None;
    tune();
    assert_eq!(fake.looks(), 1);
    app.talks.book().models.remove(0);
    tune();
    assert_eq!(fake.looks(), 2);
    app.talks.book().models.retain(|m| m.name != "1");
    ask(ChatOp::Say {
        chat,
        words: "one".into(),
        files: vec![],
        drawings: None,
        purpose: None,
    });
    until(|| !fake.sent().is_empty());
    assert_eq!(fake.looks(), 3);
    assert_eq!(fake.sent().len(), 1);
    app.stop_chats().unwrap();
}

#[test]
#[allow(clippy::unwrap_used)]
fn stopping_the_first_start_frees_the_place_for_another_message() {
    use nonlinear_core::testing::owner_ctx;
    let b = nonlinear_core::testing::Bench::new();
    let fake = Arc::new(crate::talk::Prepared::default());
    let settings = crate::Settings {
        chats_at_once: 1,
        talk_with: Some(fake.clone()),
        ..crate::Settings::default()
    };
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    let new = || {
        app.store
            .chat_new(
                &owner_ctx(),
                &NewChat {
                    place: ChatPlace::Account {
                        program: nonlinear_wire::AiProgram::Claude,
                        account: None,
                    },
                    model: "1".into(),
                },
            )
            .unwrap()
    };
    let (one, two) = (new(), new());
    let say = |chat| {
        answer(
            &app,
            &owner_ctx(),
            ChatOp::Say {
                chat,
                words: chat.to_string(),
                files: vec![],
                drawings: None,
                purpose: None,
            },
        )
        .unwrap()
    };
    // Neither program has run yet. The first lookup is still in progress.
    let looking = lock(&app.talks.looking);
    thread::scope(|scope| {
        let pending = scope.spawn(|| say(one));
        let since = Instant::now();
        while !app.talks.book().starting.contains_key(&one) {
            assert!(since.elapsed() < Duration::from_secs(5));
            thread::sleep(Duration::from_millis(5));
        }
        say(two);
        answer(&app, &owner_ctx(), ChatOp::Stop { chat: one }).unwrap();
        drop(looking);
        pending.join().unwrap();
    });
    let since = Instant::now();
    while fake.sent().is_empty() && since.elapsed() < Duration::from_secs(5) {
        thread::sleep(Duration::from_millis(5));
    }
    assert_eq!(fake.begun(), [two]);
    assert_eq!(fake.sent()[0].words, two.to_string());
    app.stop_chats().unwrap();
}

#[test]
#[allow(clippy::unwrap_used)]
fn a_plain_file_cannot_hold_nested_instructions() {
    let b = nonlinear_core::testing::Bench::new();
    let path = folder(&b.store, 1).unwrap();
    std::fs::write(path.join(".claude"), "ordinary").unwrap();
    assert_eq!(folder(&b.store, 1).unwrap(), path);
}
