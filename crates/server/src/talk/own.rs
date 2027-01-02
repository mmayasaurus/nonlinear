//! Talks with the owner's own models, whatever runs them. An engine keeps no conversation, so
//! each message goes out with all that was said before it, from Nonlinear's own database.
//!
//! **A conversation here isn't the engine.** Ten quiet minutes, a Stop or another setting end
//! the conversation, and the model stays in the memory. It ends by "Stop" at the model, when
//! another one takes its place, with Stop everything, or with the server.
//!
//! No tool is ever sent. A chat has none because none is built here.

use std::collections::{BTreeMap, VecDeque};
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::Duration;
use std::{fs, thread};

use axum::http::Method;
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use http_body_util::BodyExt;
use nonlinear_core::{ChatToRun, CoreError, MacEngine, MacModel, Store};
use nonlinear_wire::{
    ChatFile, ChatPlace, ChatSetting, ChatState, ChatWait, MODELS_AT_ONCE, MORE, MacWarning,
    ModelView, OwnUse, RunsWhere, SaidBy, SaidState, quoted_from,
};
use serde_json::{Map, Value};
use tokio::sync::watch;
use tokio::time::{Instant, sleep_until, timeout};

use super::engine::{
    Engine, EngineCan, EngineError, EngineModel, Opens, Reach, takes_this_macs_memory, where_line,
};
use super::forms::{self, End, Form, Picture, Piece, Question, Turn};
use super::line::{self, Asks, Line};
use super::reach::{self, NoReach};
use super::run::{Is, Run, Runs};
use super::{Heard, Said, Talk, TalkError};
use crate::App;

/// So much of this Mac's memory should be left for whoever builds and tests, in bytes.
const LEFT_FOR_OTHERS: u64 = 8 << 30;
/// How much of an engine's own sentence is shown.
const SENTENCE: usize = 600;
/// How long an answer that is whole may still bring its tokens, and one that was refused its
/// reason.
const LAST: Duration = Duration::from_secs(3);

const NO_FORM: &str =
    "This program supports none of Nonlinear’s chat formats. Choose another model.";
const SOMEBODY_ELSE: &str = "Another program answers at the port of this model, so nothing was \
     sent to it. Stop the model, set another port, and start it again.";
const NOT_SAID: &str = "This Mac didn't say which program answers at the port of this model, so \
     nothing was sent to it. Ask again.";
const LONGEST: &str =
    "The reply reached its length limit. Press \"Continue\" or increase the reply limit.";

/// Only for display. Concurrent windows share the same lookup without holding
/// the map lock while the program answers.
#[derive(Default)]
struct DisplayList {
    answer: OnceLock<(Instant, Arc<[EngineModel]>)>,
}

/// The owner's own models, for as long as the server runs.
pub(crate) struct Own {
    engines: Vec<Arc<dyn Engine>>,
    pub(crate) runs: Runs,
    lists: Mutex<BTreeMap<(i64, String), Arc<DisplayList>>>,
    pub(crate) setting: Mutex<()>,
    /// A pick is good only in this server. Its name and settings stay out of receipts.
    pub(crate) replies: Mutex<VecDeque<(uuid::Uuid, Value)>>,
    line: Arc<Line>,
    /// Which form a model answered in, or nothing if it has none of the three. A model that
    /// isn't here hasn't been asked yet.
    forms: Mutex<BTreeMap<i64, Option<Form>>>,
    /// Which chats are with which model.
    chats: Mutex<BTreeMap<(i64, i64), usize>>,
    /// Permission to load a model, tied to the engine the owner saw.
    allowed: Mutex<BTreeMap<i64, i64>>,
    /// A compatible server gives no load state. Warn before its first use, not on every turn.
    used: Mutex<BTreeMap<i64, i64>>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

const AWAY: &str = "This model was put away. Bring it back under Your own models.";

/// A missing model cannot start. Asking about its size would hide the problem.
pub(super) fn check_files(model: &MacModel) -> Result<(), String> {
    use nonlinear_core::ModelAt;
    if let ModelAt::Folder(path) | ModelAt::File(path) = &model.model
        && !path.exists()
    {
        return Err(
            "The model files are missing from their original location. Restore them or add \
                    the model again."
                .into(),
        );
    }
    Ok(())
}

fn unknown_load(model: &MacModel) -> bool {
    model.engine.kind == nonlinear_wire::EngineKind::Address && model.engine.listens.is_some()
}

impl Own {
    pub(crate) fn new(engines: Vec<Arc<dyn Engine>>) -> Own {
        Own {
            engines,
            runs: Runs::default(),
            lists: Mutex::default(),
            setting: Mutex::new(()),
            replies: Mutex::default(),
            line: Arc::default(),
            forms: Mutex::default(),
            chats: Mutex::default(),
            allowed: Mutex::default(),
            used: Mutex::default(),
        }
    }

    pub(super) fn clear_lists(&self) {
        lock(&self.lists).clear();
    }

    pub(super) fn display_list(&self, row: &MacEngine, listens: &str) -> Arc<[EngineModel]> {
        let list = {
            let mut lists = lock(&self.lists);
            lists.retain(|_, list| {
                list.answer
                    .get()
                    .is_none_or(|(at, _)| at.elapsed() < Duration::from_secs(5))
            });
            Arc::clone(lists.entry((row.id, listens.to_owned())).or_default())
        };
        let (_, models) = list.answer.get_or_init(|| {
            let models = self
                .engine(row)
                .and_then(|engine| engine.models(row).ok())
                .unwrap_or_default();
            (Instant::now(), models.into())
        });
        Arc::clone(models)
    }

    /// Whoever had none of the forms is asked again. An update can have brought one.
    pub(crate) fn look_again(&self) {
        lock(&self.forms).retain(|_, form| form.is_some());
    }

    /// A different program may have taken the same port. It inherits no
    /// permission to start and no assumptions about its protocol.
    pub(crate) fn forget_connection(&self, model: i64) {
        lock(&self.forms).remove(&model);
        lock(&self.allowed).remove(&model);
        lock(&self.used).remove(&model);
    }

    /// Context limits are in tokens. Use at most one character per token when
    /// budgeting project data, since the model's tokenizer isn't available here.
    pub(crate) fn context_limit(&self, store: &Store, id: i64) -> Option<usize> {
        let model = store.mac_model(id).ok()?;
        let engine = self.engine(&model.engine)?;
        if let nonlinear_core::ModelAt::Named(name) = &model.model {
            let listed = engine.models(&model.engine).ok()?;
            let tokens = listed.iter().find(|one| &one.name == name)?.keeps_in_mind?;
            return usize::try_from(tokens).ok().filter(|n| *n > 0);
        }
        let (model, _, _) = as_it_runs(model, self.runs.of(id).as_deref());
        Self::start_limit(&model)
    }

    fn start_limit(model: &MacModel) -> Option<usize> {
        if model.engine.kind == nonlinear_wire::EngineKind::LlamaCpp {
            return super::llama::context_limit(&model.start);
        }
        let options = super::splash_options::look(&model.start).ok()?;
        let value = options.after("--max-context")?;
        let (digits, scale) = if let Some(n) = value.strip_suffix(['k', 'K']) {
            (n, 1024.)
        } else if let Some(n) = value.strip_suffix(['m', 'M']) {
            (n, 1024. * 1024.)
        } else {
            (value, 1.)
        };
        let tokens = (digits.parse::<f64>().ok()? * scale) as usize;
        (tokens > 0).then_some(tokens)
    }

    /// What can be set for a message.
    pub(crate) fn settings(&self, engine: &dyn Engine, model: &MacModel) -> Vec<ChatSetting> {
        let mut all = engine.settings(model);
        let is_there = all.iter().any(|one| one.name() == forms::LONGEST_ANSWER);
        if !is_there && engine.can(model).messages != Some(false) {
            all.push(forms::longest_answer());
        }
        all
    }

    /// Nothing, if this Nonlinear doesn't know such a program yet.
    pub(crate) fn engine(&self, engine: &MacEngine) -> Option<&Arc<dyn Engine>> {
        self.engines.iter().find(|one| one.kind() == engine.kind)
    }

    /// What is known of its forms: what its program says, and what it showed since.
    pub(crate) fn can(&self, engine: &dyn Engine, model: &MacModel) -> EngineCan {
        let mut can = engine.can(model);
        match lock(&self.forms).get(&model.id) {
            None => {}
            Some(None) => {
                (can.chat, can.messages, can.responses) = (Some(false), Some(false), Some(false));
            }
            Some(Some(Form::Chat)) => can.chat = Some(true),
            Some(Some(Form::Messages)) => can.messages = Some(true),
            Some(Some(Form::Responses)) => can.responses = Some(true),
        }
        can
    }

    pub(crate) fn chats_with(&self, model: i64) -> Vec<i64> {
        let chats = lock(&self.chats);
        chats
            .keys()
            .filter_map(|&(chat, with)| (with == model).then_some(chat))
            .collect()
    }

    /// What the picker offers. One that was put away isn't there, and neither is one that
    /// can't answer.
    pub(crate) fn offered(&self, store: &Store) -> Result<Vec<ModelView>, CoreError> {
        let models = store.mac_models()?.into_iter().filter(|m| !m.is_away);
        Ok(models
            .filter_map(|model| {
                let engine = self.engine(&model.engine)?;
                let run = self.runs.of(model.id);
                let (model, needs_restart, is) = as_it_runs(model, run.as_deref());
                if self.can(&**engine, &model).can_chat() == Some(false) {
                    return None;
                }
                Some(ModelView {
                    can_work: None,
                    id: 0,
                    place: ChatPlace::Mac { model: model.id },
                    can: self.settings(&**engine, &model),
                    usual: model.usual.clone(),
                    note: Some(line_of(&**engine, &model, needs_restart, &is)),
                    name: model.name,
                })
            })
            .collect())
    }

    /// What to think about before it starts, over all programs on this Mac. Nothing for one
    /// that runs elsewhere.
    pub(crate) fn before(&self, app: &App, model: &MacModel) -> Result<Vec<MacWarning>, CoreError> {
        if model.is_away {
            return Err(CoreError::Invalid(AWAY.into()));
        }
        let mut all = Vec::new();
        let Some(engine) = self.engine(&model.engine) else {
            return Ok(all);
        };
        if !takes_this_macs_memory(&engine.runs(model)) {
            return Ok(all);
        }
        // Use one answer for the load state, the size and the other models
        // held by this server. A second request could give a different list.
        let mut current = None;
        let size = if let nonlinear_core::ModelAt::Named(name) = &model.model
            && model.engine.listens.is_some()
        {
            let list = engine.models(&model.engine).unwrap_or_default();
            let selected = list.iter().find(|one| one.name == *name);
            if selected.is_some_and(|one| one.is_loaded) {
                return Ok(all);
            }
            let size = selected.and_then(|one| one.size);
            current = Some(list);
            size
        } else {
            let is_there = match engine.ours() {
                Some(_) => self.runs.is_up(model.id),
                None => engine.is_loaded(model) == Some(true),
            };
            if is_there {
                return Ok(all);
            }
            engine.size(model)
        };
        if size.is_none() {
            check_files(model).map_err(CoreError::Invalid)?;
            all.push(MacWarning::UnknownSize);
        }
        let agents = app.store.agents_at_work()?;
        if let Some(size) = size
            && let Some(free) = (app.settings.free_memory)()
            && size > free
        {
            all.push(MacWarning::ShortOfMemory { size, free });
        }
        if let (Some(size), Some(memory)) = (size, (app.settings.memory)()) {
            if size.saturating_mul(2) > memory {
                all.push(MacWarning::Big { size, memory });
            }
            let left = memory.saturating_sub(size);
            if left < LEFT_FOR_OTHERS {
                all.push(MacWarning::LittleLeft { left });
            }
        }
        if agents > 0 {
            all.push(MacWarning::AgentsWork { agents });
        }
        let models = app.store.mac_models()?;
        let stopping = self.runs.in_the_way(model.id, at_once(&app.store)?);
        for other in &stopping {
            let name = models.iter().find(|one| one.id == other.model);
            let chats = self.chats_with(other.model);
            // One that nobody is with only gives its place back.
            if !chats.is_empty() {
                all.push(MacWarning::Stops {
                    model: other.model,
                    name: name.map(|one| one.name.clone()).unwrap_or_default(),
                    chats,
                });
            }
        }
        for other in &models {
            if other.id != model.id
                && !other.is_away
                && self.runs.is_up(other.id)
                && !stopping.iter().any(|run| run.model == other.id)
                && let Some(engine) = self.engine(&other.engine)
            {
                let (running, _, _) = as_it_runs(other.clone(), self.runs.of(other.id).as_deref());
                all.push(MacWarning::Held {
                    model: None,
                    engine: other.engine.name.clone(),
                    name: other.name.clone(),
                    size: engine.size(&running),
                });
            }
        }
        for held in app.store.mac_engines()? {
            let Some(engine) = self.engine(&held).filter(|one| one.ours().is_none()) else {
                continue;
            };
            // One that doesn't answer holds nothing that anybody could name.
            if held.listens.is_some()
                && !models
                    .iter()
                    .any(|one| !one.is_away && one.engine.id == held.id)
            {
                continue;
            }
            let loaded = if held.id == model.engine.id {
                current.take()
            } else {
                None
            }
            .unwrap_or_else(|| engine.models(&held).unwrap_or_default());
            for one in loaded.into_iter().filter(|one| one.is_loaded) {
                let chosen = models.iter().find(|row| {
                    !row.is_away
                        && row.engine.id == held.id
                        && matches!(&row.model, nonlinear_core::ModelAt::Named(name) if name == &one.name)
                        && super::running::can_unload(&row.engine)
                });
                all.push(MacWarning::Held {
                    model: chosen.map(|row| row.id),
                    engine: held.name.clone(),
                    name: one.name,
                    size: one.memory.or(one.size),
                });
            }
        }
        Ok(all)
    }

    /// Starts a model, whatever there is to think about. One of a program that runs already is
    /// loaded by the next message to it, and that may go then.
    pub(crate) fn launch(&self, app: &Arc<App>, model: &MacModel) -> Result<(), String> {
        let engine = self
            .engine(&model.engine)
            .ok_or("Nonlinear can't use this program yet.")?;
        if model.is_away {
            return Err(AWAY.into());
        }
        if engine.ours().is_none() && (unknown_load(model) || engine.is_loaded(model).is_some()) {
            lock(&self.allowed).insert(model.id, model.engine.id);
            return Ok(());
        }
        let at_once = at_once(&app.store).map_err(|error| error.to_string())?;
        self.runs.start(app, engine, model, at_once)?;
        // Its program can be a newer one than last time.
        lock(&self.forms).remove(&model.id);
        app.live.name(nonlinear_wire::Part::Chats);
        Ok(())
    }

    /// Begins to talk. Comes back at once: a model that has to start first does that meanwhile.
    pub(crate) fn talk(
        self: &Arc<Self>,
        app: &Arc<App>,
        chat: i64,
        model: i64,
        run: &ChatToRun,
    ) -> Result<Box<dyn Talk>, TalkError> {
        let model = app
            .store
            .mac_model(model)
            .map_err(|_| TalkError::NoProgram)?;
        if model.is_away {
            return Err(TalkError::NoProgram);
        }
        let engine = self.engine(&model.engine).ok_or(TalkError::NoProgram)?;
        let approved = lock(&self.allowed).remove(&model.id) == Some(model.engine.id);
        let starts = match engine.ours() {
            Some(ours) => {
                let starts = !self.runs.is_up(model.id);
                if starts && ours.program(&model.engine).is_none() {
                    return Err(TalkError::NoProgram);
                }
                starts
            }
            None if unknown_load(&model) => {
                engine.runs(&model) == RunsWhere::ThisMac
                    && lock(&self.used).get(&model.id) != Some(&model.engine.id)
            }
            // Only where it is known that this Mac's memory is what it takes.
            None if engine.runs(&model) == RunsWhere::ThisMac => {
                let loaded = engine.is_loaded(&model);
                if loaded.is_none() && model.engine.listens.is_some() {
                    return Err(TalkError::Says(
                        "Couldn’t find this model. Open its program and check Your own models."
                            .into(),
                    ));
                }
                loaded == Some(false)
            }
            None => false,
        };
        if starts {
            if !approved
                && !self
                    .before(app, &model)
                    .map_err(|error| match error {
                        CoreError::Invalid(says) => TalkError::Says(says),
                        _ => TalkError::Failed,
                    })?
                    .is_empty()
            {
                return Err(TalkError::AskFirst { model: model.id });
            }
            if engine.ours().is_some() {
                self.launch(app, &model).map_err(TalkError::Says)?;
            } else {
                if unknown_load(&model) {
                    lock(&self.used).insert(model.id, model.engine.id);
                }
                let limit = at_once(&app.store).map_err(|_| TalkError::Failed)?;
                for other in self.runs.in_the_way(model.id, limit) {
                    other.ask_to_end();
                    other.wait();
                }
            }
        }
        // A text-only handoff may be in flight alongside the quiet conversation.
        *lock(&self.chats).entry((chat, model.id)).or_default() += 1;
        Ok(Box::new(Conversation {
            own: Arc::clone(self),
            chat,
            model: model.id,
            is_ours: engine.ours().is_some(),
            check_each_turn: model.engine.listens.is_some(),
            run: run.clone(),
            stop: None,
        }))
    }

    fn settle(&self, model: i64, form: Option<Form>) {
        lock(&self.forms).insert(model, form);
    }

    /// The forms to try, the one that worked last first. One that its program doesn't have
    /// isn't among them.
    fn forms_to_try(&self, engine: &dyn Engine, model: &MacModel) -> Vec<Form> {
        let last = lock(&self.forms).get(&model.id).copied().flatten();
        let can = engine.can(model);
        let others = Form::ALL
            .into_iter()
            .filter(|form| Some(*form) != last && can.has(*form) != Some(false));
        let mut all: Vec<Form> = last.into_iter().chain(others).collect();
        // What it surely has goes before what nobody knows.
        all.sort_by_key(|form| (Some(*form) != last, can.has(*form) != Some(true)));
        all
    }
}

/// What is set for the next start can differ from what is running now.
pub(crate) fn as_it_runs(mut model: MacModel, run: Option<&Run>) -> (MacModel, bool, Is) {
    // Read the state once so the page describes the same moment as the settings.
    let is = run.map_or(Is::Ended, Run::is);
    // A request to stop can take a while. Until then it still has the same access.
    if let Some(run) = run
        && !is.is_over()
        && (&run.with.0, &run.with.1, &run.with.2)
            != (&model.start, &model.helper, &model.projector)
    {
        (model.start, model.helper, model.projector) = run.with.clone();
        return (model, true, is);
    }
    (model, false, is)
}

/// Where a model runs, as the page says it.
pub(crate) fn line_of(
    engine: &dyn Engine,
    model: &MacModel,
    needs_restart: bool,
    is: &Is,
) -> String {
    let ours = engine.ours();
    let mut line = where_line(
        &model.engine.name,
        &engine.runs(model),
        ours.is_some(),
        !opened(engine, model).is_empty(),
    );
    if *is == Is::Waiting {
        line.push_str(" Waiting for another model to stop.");
    }
    if needs_restart {
        line.push_str(" Changes take effect at the next start.");
    }
    line
}

/// What was opened for a model, in words.
pub(crate) fn opened(engine: &dyn Engine, model: &MacModel) -> Vec<String> {
    let opens = engine.ours().map(|ours| ours.opens(&model.start));
    let opens = opens.and_then(Result::ok).unwrap_or_default();
    in_words(opens.iter().filter(|one| !one.is_unknown))
}

/// The same thing once, however many settings do it.
pub(crate) fn in_words<'a>(opens: impl Iterator<Item = &'a Opens>) -> Vec<String> {
    let mut words: Vec<String> = Vec::new();
    for one in opens {
        if !words.contains(&one.words) {
            words.push(one.words.clone());
        }
    }
    words
}

/// How many models of this Mac may be up at the same time, as the owner set it.
pub(crate) fn at_once(store: &Store) -> Result<usize, CoreError> {
    let set = store.pref(MODELS_AT_ONCE)?.and_then(|n| n.as_u64());
    Ok(set.map_or(1, |n| usize::try_from(n).unwrap_or(usize::MAX).max(1)))
}

struct Conversation {
    own: Arc<Own>,
    chat: i64,
    model: i64,
    is_ours: bool,
    // A separate program can unload its model between any two messages.
    check_each_turn: bool,
    run: ChatToRun,
    /// Stops the answer that is coming.
    stop: Option<watch::Sender<bool>>,
}

impl Conversation {
    fn stop(&mut self) {
        if let Some(stop) = self.stop.take() {
            stop.send_replace(true);
        }
    }
}

impl Talk for Conversation {
    fn say(&mut self, said: &Said) -> Result<(), TalkError> {
        let (stop, stopped) = watch::channel(false);
        let answer = Answer {
            own: Arc::clone(&self.own),
            model: self.model,
            run: self.run.clone(),
            said: said.clone(),
        };
        thread::Builder::new()
            .spawn(move || answer.come(stopped))
            .map_err(|_| TalkError::Failed)?;
        self.stop = Some(stop);
        Ok(())
    }

    fn stop_turn(&mut self) -> Result<(), TalkError> {
        self.stop();
        Ok(())
    }

    /// The model was stopped, or it failed. The next message begins anew, and starts it.
    fn has_ended(&self) -> bool {
        self.check_each_turn || (self.is_ours && !self.own.runs.is_up(self.model))
    }

    fn end(mut self: Box<Self>) {
        self.stop();
    }
}

impl Drop for Conversation {
    fn drop(&mut self) {
        self.stop();
        let mut chats = lock(&self.own.chats);
        let key = (self.chat, self.model);
        if let Some(n) = chats.get_mut(&key) {
            *n -= 1;
            if *n == 0 {
                chats.remove(&key);
            }
        }
    }
}

/// One message and its answer, on a thread of its own.
struct Answer {
    own: Arc<Own>,
    model: i64,
    run: ChatToRun,
    said: Said,
}

/// How an answer ended, if it didn't end well.
pub(super) enum Ended {
    /// Somebody pressed Stop, or nobody listens any more.
    Stopped,
    WorkStopped,
    Longest,
    /// It broke off, and nobody can say more.
    BrokeOff,
    /// In words for the owner.
    Says(String),
    Tool(String),
}

impl From<CoreError> for Ended {
    fn from(error: CoreError) -> Ended {
        Ended::Says(format!("The chat couldn't be read. {error}"))
    }
}

impl Answer {
    fn come(self, mut stopped: watch::Receiver<bool>) {
        let Ok(runtime) = reach::runtime() else {
            self.said.answer.send(Heard::Ended(None));
            return;
        };
        let ended = runtime.block_on(async {
            tokio::select! {
                ended = self.answer() => ended,
                // Also if the conversation is gone. This drops the connection, and an engine
                // stops writing then.
                _ = stopped.wait_for(|stop| *stop) => Err(Ended::Stopped),
            }
        });
        // An engine that was asked for its door may still be silent. Nobody waits for that.
        runtime.shutdown_background();
        self.said.answer.send(match ended {
            Ok(()) | Err(Ended::Stopped) => Heard::TurnEnded,
            Err(Ended::WorkStopped) => super::STOPPED,
            Err(Ended::Longest) => Heard::Stopped(LONGEST),
            Err(Ended::BrokeOff) => Heard::Ended(None),
            Err(Ended::Says(says)) => Heard::Problem(says),
            Err(Ended::Tool(name)) => Heard::Tool(name),
        });
    }

    /// Nothing of the server is held while something is waited for.
    fn app(&self) -> Result<Arc<App>, Ended> {
        self.said.answer.app.upgrade().ok_or(Ended::Stopped)
    }

    fn now(&self, state: ChatState) {
        self.said.answer.send(Heard::Now(state));
    }

    async fn answer(&self) -> Result<(), Ended> {
        let model = self.app()?.store.mac_model(self.model)?;
        if model.is_away {
            return Err(Ended::Says(AWAY.into()));
        }
        let engine = self.own.engine(&model.engine).ok_or(Ended::BrokeOff)?;
        let reach = if engine.ours().is_some() {
            Some(self.reach(engine, &model).await?)
        } else {
            None
        };
        let (model, _, _) = as_it_runs(model, self.own.runs.of(self.model).as_deref());
        let can = engine.can(&model);
        let place = line::ask(
            &self.own.line,
            Asks::Owner,
            &engine.runs(&model),
            model.id,
            can.at_once,
        );
        place
            .turn(|before| self.now(ChatState::Waits(ChatWait::Turn { before })))
            .await;
        self.now(ChatState::Writes);
        let mut shorter = Vec::new();
        let mut question = self.question(&**engine, &model, &mut shorter)?;
        let forms = self.own.forms_to_try(&**engine, &model);
        let mut forms = forms.into_iter().peekable();
        while let Some(&form) = forms.peek() {
            let body = form.body(&question);
            // A queued request or a second form can be much later. Check
            // the current catalog just before sending any words.
            let still_chosen = || -> Result<(), Ended> {
                let app = self.app()?;
                if app.store.work_stopped() {
                    return Err(Ended::WorkStopped);
                }
                let current = app.store.mac_model(self.model)?;
                if current.is_away {
                    return Err(Ended::Says(AWAY.into()));
                }
                if current.engine != model.engine {
                    return Err(Ended::Says(super::running::RECONNECT.into()));
                }
                Ok(())
            };
            still_chosen()?;
            let (door, window) = match &reach {
                Some(door) => door,
                None => &self.reach(engine, &model).await?,
            };
            still_chosen()?;
            let asked = reach::send(door, Method::POST, form.path(), Some(&body)).await;
            let answer = asked.map_err(|error| match error {
                NoReach::NotThere => Ended::Says(format!(
                    "{} doesn't answer. Open it, then ask again.",
                    model.engine.name
                )),
                NoReach::BrokeOff => Ended::BrokeOff,
                NoReach::SomebodyElse if model.engine.listens.is_some() => {
                    Ended::Says(super::running::RECONNECT.into())
                }
                NoReach::SomebodyElse => Ended::Says(SOMEBODY_ELSE.into()),
                NoReach::NotSaid => Ended::Says(NOT_SAID.into()),
            })?;
            let status = answer.status().as_u16();
            if answer.status().is_success() {
                self.own.settle(model.id, Some(form));
                super::fill::included(&self.said, &question);
                return self.listen(form, answer.into_body(), door, *window).await;
            }
            let said = timeout(LAST, reach::whole(answer)).await;
            let said = said.unwrap_or_default();
            let said: Value = serde_json::from_slice(&said).unwrap_or_default();
            // Only a clear refusal before an answer permits another try. A smaller model
            // may have room for the conversation only without the old files.
            if !shorter.is_empty()
                && (status == 413
                    || matches!(status, 400 | 422)
                        && said["error"]["code"] == "context_length_exceeded")
            {
                for (index, turn) in shorter.drain(..) {
                    question.turns[index] = turn;
                }
                continue;
            }
            // An engine that doesn't have a form says that there is no such page. No model has
            // seen the message then, so the next form is no second sending.
            let has_no_such_model = said["error"]["code"] == "model_not_found";
            if matches!(status, 404 | 405 | 501) && !has_no_such_model {
                forms.next();
                continue;
            }
            // An authenticated third-party server can echo its request headers in an error.
            if model.engine.listens.is_some() && door.key.is_some() {
                return Err(Ended::Says(format!(
                    "The program refused the message ({status}). Check the model and its key."
                )));
            }
            return Err(Ended::Says(refused(&model.engine.name, status, &said)));
        }
        self.own.settle(model.id, None);
        Err(Ended::Says(NO_FORM.into()))
    }

    /// The door of the model, once it is open.
    async fn reach(
        &self,
        engine: &Arc<dyn Engine>,
        model: &MacModel,
    ) -> Result<(Reach, Option<u64>), Ended> {
        if engine.ours().is_none() {
            // It may ask the program, so it does that beside this. Stop counts meanwhile, too.
            let (asked, about) = (Arc::clone(engine), model.clone());
            let door = tokio::task::spawn_blocking(move || asked.reach(&about)).await;
            let door = door.map_err(|_| Ended::BrokeOff)?;
            return door.map_err(|error| match error {
                EngineError::Says(says) => Ended::Says(says),
                EngineError::NotRunning | EngineError::Silent => Ended::Says(format!(
                    "{} isn't running. Open it, then ask again.",
                    model.engine.name
                )),
            });
        }
        let run = self.own.runs.of(model.id).ok_or(Ended::BrokeOff)?;
        let mut is = run.watch();
        let starting = |is: &Is| matches!(is, Is::Waiting | Is::Starting);
        if starting(&is.borrow()) {
            self.now(ChatState::Starts);
        }
        let is = is.wait_for(|is| !starting(is)).await;
        match is.map(|is| is.clone()) {
            Ok(Is::Ready) => {
                let (running, _, _) = as_it_runs(model.clone(), Some(&run));
                Ok((
                    run.reach.clone(),
                    Own::start_limit(&running).map(|n| n as u64),
                ))
            }
            Ok(Is::Failed { says, .. }) => Err(Ended::Says(says)),
            Ok(Is::Waiting | Is::Starting | Is::Ended) | Err(_) => Err(Ended::BrokeOff),
        }
    }

    async fn listen(
        &self,
        form: Form,
        mut body: hyper::body::Incoming,
        door: &Reach,
        window: Option<u64>,
    ) -> Result<(), Ended> {
        let answer = &self.said.answer;
        let mut reader = form.reader();
        let (mut end, mut used) = (None, (0, 0));
        let mut count = crate::keys::count::Count::default();
        // Once it has said how it ended, only its tokens are waited for. It needn't close.
        let mut until: Option<Instant> = None;
        while !reader.is_over() {
            let frame = tokio::select! {
                frame = body.frame() => frame,
                () = sleep_until(until.unwrap_or_else(Instant::now)), if until.is_some() => break,
            };
            let Some(Ok(frame)) = frame else { break };
            let Some(bytes) = frame.data_ref() else {
                continue;
            };
            for piece in reader.read_with_usage(bytes, |usage| {
                count.hear(form, usage);
            }) {
                let heard = match piece {
                    Piece::Model(name) => {
                        if let Some(key) = &door.key
                            && let Ok(word) = std::str::from_utf8(key.open())
                            && name.contains(word)
                        {
                            continue;
                        }
                        Heard::AnsweredAs(name)
                    }
                    Piece::Thinks => Heard::Thinks,
                    // Words after an end would belong to nothing.
                    Piece::Words(words) if end.is_none() => Heard::Words(words),
                    Piece::Words(_) => continue,
                    Piece::Tool(name) => return Err(Ended::Tool(name)),
                    Piece::Tokens { input, output } => {
                        used = (input.unwrap_or(used.0), output.unwrap_or(used.1));
                        continue;
                    }
                    Piece::End(how) => {
                        // Whatever is said about the end, the first bad news stays.
                        if !matches!(end, Some(End::Broken(_))) {
                            end = Some(how);
                        }
                        until.get_or_insert_with(|| Instant::now() + LAST);
                        continue;
                    }
                };
                if !answer.send(heard) {
                    return Err(Ended::Stopped);
                }
            }
        }
        if let Some(tokens) = count.tokens(form) {
            let of = window.and_then(|n| n.try_into().ok());
            super::fill::sent(answer, tokens, of);
        }
        if used != (0, 0) {
            let app = self.app()?;
            let counted = app
                .store
                .own_tokens_add(self.model, OwnUse::Chat, used.0, used.1);
            if counted.is_err() {
                app.settings
                    .log
                    .line("Tokens weren't counted for a reply from one of your own models.");
            }
        }
        match end {
            Some(End::Whole) => Ok(()),
            Some(End::Longest) => Err(Ended::Longest),
            Some(End::Broken(Some(says))) => Err(Ended::Says(short(&says))),
            // It ended without saying that it was done.
            Some(End::Broken(None)) | None => Err(Ended::BrokeOff),
        }
    }

    fn question(
        &self,
        engine: &dyn Engine,
        model: &MacModel,
        shorter: &mut Vec<(usize, Turn)>,
    ) -> Result<Question, Ended> {
        let app = self.app()?;
        let turns = turns_for(&app.store, &self.said, shorter)?;
        Ok(Question {
            model: match &model.model {
                nonlinear_core::ModelAt::Named(name) => Some(name.clone()),
                // One that Nonlinear starts runs one model only.
                _ => None,
            },
            instructions: self.run.instructions.clone(),
            turns,
            fields: fields(&self.own, engine, model, &self.run)?,
        })
    }
}

/// The settings of a chat as this engine's own fields. What the engine doesn't have isn't
/// sent.
fn fields(
    own: &Own,
    engine: &dyn Engine,
    model: &MacModel,
    run: &ChatToRun,
) -> Result<Map<String, Value>, Ended> {
    let (settings, theirs) = (own.settings(engine, model), engine.settings(model));
    let mut fields = Map::new();
    for (name, value) in &run.tuning.0 {
        if !settings.iter().any(|one| one.name() == name) {
            continue;
        }
        if name == MORE {
            let typed = value.as_str().unwrap_or_default();
            fields.extend(forms::free_fields(typed).map_err(Ended::Says)?);
        } else if theirs.iter().any(|one| one.name() == name) {
            fields.extend(engine.field(name, value));
        } else {
            // The one that is there for every engine has the same name in each form.
            let whole = value.as_f64().map_or(1, |n| n.max(1.0) as u64);
            fields.insert(name.clone(), whole.into());
        }
    }
    Ok(fields)
}

/// Everything that was said in a chat before this message, the oldest first. Lines of
/// Nonlinear's own aren't among it, and neither is what still waits.
pub(super) fn turns_for(
    store: &Store,
    said: &Said,
    shorter: &mut Vec<(usize, Turn)>,
) -> Result<Vec<Turn>, Ended> {
    let mut turns = so_far(store, said.answer.chat, said.before, shorter)?;
    let mut current = Turn {
        is_owner: true,
        words: said.words.clone(),
        pictures: Vec::new(),
    };
    for file in &said.files {
        attach(store, &mut current, file)?;
    }
    turns.push(current);
    Ok(turns)
}

fn so_far(
    store: &Store,
    chat: i64,
    before: i64,
    shorter: &mut Vec<(usize, Turn)>,
) -> Result<Vec<Turn>, Ended> {
    let mut turns = Vec::new();
    // The writer (before == 0) already has its own bounded history.
    if before != 0
        && let Some(words) = store.chat_seed(chat)?
    {
        turns.push(Turn {
            is_owner: true,
            words,
            pictures: Vec::new(),
        });
    }
    for said in store.chat_turns_before(chat, before)? {
        let is_owner = match said.by {
            SaidBy::Owner if said.state == SaidState::Whole => true,
            SaidBy::Model if said.state != SaidState::Coming => false,
            _ => continue,
        };
        if said.words.trim().is_empty() && said.files.is_empty() {
            continue;
        }
        let mut turn = Turn {
            is_owner,
            words: said.words,
            pictures: Vec::new(),
        };
        if !said.files.is_empty() {
            let mut names = turn.clone();
            let mut sent = false;
            for file in said.files {
                let name = quoted_from(
                    &format!("A file was here that this model can't read: {}", file.name),
                    true,
                );
                append(&mut names, &name);
                if attach(store, &mut turn, &file).is_ok() {
                    sent = true;
                } else {
                    append(&mut turn, &name);
                }
            }
            if sent {
                shorter.push((turns.len(), names));
            }
        }
        turns.push(turn);
    }
    Ok(turns)
}

fn append(turn: &mut Turn, text: &str) {
    if !turn.words.is_empty() {
        turn.words.push_str("\n\n");
    }
    turn.words.push_str(text);
}

/// Nothing is added until the whole file is known to be readable.
fn attach(store: &Store, turn: &mut Turn, file: &ChatFile) -> Result<(), Ended> {
    let (_, sha) = store.chat_file(file.id)?;
    let bytes = read(&store.blob_path(&sha)?, &file.name)?;
    if let Some(kind) = picture(&bytes) {
        turn.pictures.push(Picture {
            kind,
            base64: STANDARD.encode(&bytes),
        });
        return Ok(());
    }
    let text = String::from_utf8(bytes)
        .ok()
        .filter(|text| !text.contains('\0'));
    let text = text.ok_or_else(|| {
        Ended::Says(format!(
            "\"{}\" is neither a text nor a picture that a model can look at. Send the \
             message again without it.",
            file.name
        ))
    })?;
    append(turn, &format!("The file \"{}\":\n{text}", file.name));
    Ok(())
}

fn read(path: &Path, name: &str) -> Result<Vec<u8>, Ended> {
    fs::read(path).map_err(|_| {
        Ended::Says(format!(
            "The file \"{name}\" couldn't be read. Send the message again with the file."
        ))
    })
}

/// By how it begins, because a name can say anything.
fn picture(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some("image/webp"),
        _ => None,
    }
}

/// What an engine said instead of an answer. Its own sentence stands there as it is, because
/// it knows what was wrong: which field, or by how much a conversation is too long.
fn refused(engine: &str, status: u16, said: &Value) -> String {
    let own = forms::error_in(said).map(|own| short(&own));
    let says = own.map(|own| format!("{engine} says: {own}"));
    if said["error"]["code"] == "context_length_exceeded" {
        let says = says.unwrap_or_default();
        return format!(
            "This chat is too long for this model, so nothing was sent to it. {says} Begin a new \
             chat, or let the model keep more in mind."
        );
    }
    says.unwrap_or_else(|| {
        format!("{engine} didn't take the message, and only gave the number {status}. Ask again.")
    })
}

/// A sentence that isn't Nonlinear's own, on one line, with an end to it.
fn short(text: &str) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut short: String = line.chars().take(SENTENCE).collect();
    if short.len() < line.len() {
        short.push('…');
    } else if !short.ends_with(['.', '!', '?']) {
        short.push('.');
    }
    short
}
