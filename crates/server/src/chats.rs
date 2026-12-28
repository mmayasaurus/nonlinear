//! A window's call and a program's answer meet here. Only these short turns
//! hold the lock. No pipe, page or reply from a model is waited for under it.
//! The queue is only for presses in this life of the server. A restart never
//! goes looking for a message to send.

use std::collections::{BTreeMap, VecDeque};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{ChatToRun, CoreError, Ctx, Store};
use nonlinear_wire::{
    ChatOp, ChatPlace, ChatSaid, ChatSetting, ChatState, ChatWait, MAX_TEXT, ModelView, NewChat,
    Part, SaidBy, SaidState, SignedIn, Tuning,
};
use serde_json::{Value, json};
use tokio::sync::watch;

use crate::App;
use crate::refusal::Refusal;
use crate::talk::{Heard, ReplyTo, Said, Talk, TalkError};

const ROOM: &str = "All the other chats are busy. This message will go when one finishes.";
const FAILED: &str = "The program couldn't answer. Try again or choose another model.";
const COPY: &str = "This chat went on from Nonlinear's copy.";
const CHOOSE: &str = "That choice isn't on the list. Look at the models again.";

#[derive(Default)]
pub(crate) struct Talks {
    book: Mutex<Book>,
    pub(crate) news: watch::Sender<()>,
}

#[derive(Default)]
struct Book {
    paused: bool,
    models: Vec<ModelView>,
    looked_at: Option<Instant>,
    last_model: u32,
    running: BTreeMap<i64, Running>,
    waiting: VecDeque<(i64, Request)>,
    states: BTreeMap<i64, ChatState>,
    answers: BTreeMap<i64, Answer>,
    last: BTreeMap<i64, (i64, u32)>,
    save_at: Option<Instant>,
    ticking: bool,
}

struct Running {
    program: Box<dyn Talk>,
    account: Option<nonlinear_wire::WhichAccount>,
    spoke: bool,
    quiet_since: i64,
}

struct Answer {
    id: i64,
    piece: u32,
    words: String,
    letters: usize,
    ending: Option<SaidState>,
}

#[derive(Clone, Copy)]
enum Request {
    Begin,
    Message(i64),
    Again { answer: i64, go_on: bool },
}

impl Talks {
    fn book(&self) -> MutexGuard<'_, Book> {
        self.book.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl App {
    /// Call before preparing to go back to a backup, on the same blocking thread.
    /// Even if saving fails, nothing more starts until explicitly allowed.
    pub fn stop_chats(&self) -> Result<(), CoreError> {
        let mut book = self.talks.book();
        book.paused = true;
        for (_, run) in std::mem::take(&mut book.running) {
            run.program.end();
        }
        for (_, request) in std::mem::take(&mut book.waiting) {
            if let Request::Again { answer, .. } = request {
                self.store.chat_said(answer, SaidState::Stopped)?;
            }
        }
        book.states.clear();
        for chat in book.answers.keys().copied().collect::<Vec<_>>() {
            book.finish(self, chat, SaidState::Stopped)?;
        }
        self.store.chat_save()?;
        self.talks.news.send_replace(());
        Ok(())
    }

    /// Only if going back was called off. Old messages stay where they were.
    pub fn allow_chats(&self) {
        self.talks.book().paused = false;
    }
}

pub(crate) fn answer(app: &Arc<App>, ctx: &Ctx, op: ChatOp) -> Result<Value, Refusal> {
    let mut book = app.talks.book();
    let store = &app.store;
    match op {
        ChatOp::List(find) => {
            let mut list = store.chats(&find)?;
            for row in &mut list.chats {
                row.state = book.state(row.id);
            }
            return Ok(json!(list));
        }
        ChatOp::Open { chat, before } => {
            let mut page = store.chat(chat, before)?;
            page.chat.state = book.state(chat);
            if let Some(answer) = book.answers.get(&chat)
                && let Some(said) = page.said.iter_mut().find(|s| s.id == answer.id)
            {
                said.words.clone_from(&answer.words);
            }
            return Ok(json!(page));
        }
        ChatOp::WhoWorks => return Ok(json!(book.running.keys().collect::<Vec<_>>())),
        ChatOp::Models => {
            if book.paused || app.is_only_looked_at() {
                return Ok(json!([]));
            }
            let mut models = book.models(app).to_vec();
            for model in &mut models {
                let usual = store.tuning_usual(&model.place, &model.name)?;
                model.usual.0.extend(usual.0);
            }
            return Ok(json!(models));
        }
        _ if book.paused || app.asked.is_over() => return Err(CoreError::Stopping.into()),
        _ => {}
    }
    // The core returns the original number on a repeat, including after a
    // restart. Only the call that created the row may put it in the queue.
    let repeat = store.has_answered(ctx)?;
    let result = match op {
        ChatOp::New { model } => {
            let m = book.choice(model)?;
            let chat = store.chat_new(
                ctx,
                &NewChat {
                    model: m.name.clone(),
                    place: m.place,
                },
            )?;
            if !repeat {
                book.waiting.push_back((chat, Request::Begin));
            }
            json!(chat)
        }
        ChatOp::Say { chat, words, files } => {
            let said = store.chat_say(ctx, chat, &words, &files)?;
            if !repeat {
                book.waiting.push_back((chat, Request::Message(said)));
            }
            json!(said)
        }
        ChatOp::GoOn { chat } | ChatOp::AskAgain { chat } => {
            let answer = store.chat_again(ctx, chat)?;
            if let Some(answer) = answer
                && !repeat
            {
                book.waiting.push_back((
                    chat,
                    Request::Again {
                        answer,
                        go_on: matches!(op, ChatOp::GoOn { .. }),
                    },
                ));
            }
            json!(answer)
        }
        ChatOp::Stop { chat } => {
            book.stop(app, chat)?;
            Value::Null
        }
        ChatOp::Rename { chat, name } => json!(store.chat_rename(ctx, chat, &name)?),
        ChatOp::Usual { model, tuning } => {
            let m = book.choice(model)?;
            check(m, &tuning)?;
            json!(store.set_tuning_usual(ctx, &m.place, &m.name, &tuning)?)
        }
        ChatOp::Tune {
            chat,
            tuning,
            instructions,
        } => {
            let run = store.chat_to_run(chat)?;
            let m = book.model_of(&run)?;
            check(m, &tuning)?;
            store.chat_tune(ctx, chat, &tuning, &instructions)?;
            if !repeat && (run.tuning != tuning || run.instructions != instructions) {
                book.stop(app, chat)?;
            }
            Value::Null
        }
        ChatOp::Model { chat, model } => {
            let m = book.choice(model)?;
            let run = store.chat_to_run(chat)?;
            store.chat_set_model(ctx, chat, &m.place, &m.name)?;
            if !repeat && (run.place != m.place || run.model != m.name) {
                book.stop(app, chat)?;
            }
            Value::Null
        }
        ChatOp::Models | ChatOp::List(_) | ChatOp::Open { .. } | ChatOp::WhoWorks => unreachable!(),
    };
    book.dispatch(app);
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
        if !known {
            return Err(Refusal::invalid(CHOOSE));
        }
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

    fn models(&mut self, app: &App) -> &[ModelView] {
        if self
            .looked_at
            .is_some_and(|at| at.elapsed() < Duration::from_secs(30))
        {
            return &self.models;
        }
        let mut offered = app
            .settings
            .talk_with
            .as_ref()
            .map_or_else(Vec::new, |p| p.models());
        // A model can move in the list or disappear while a picker is open in
        // another window. Never give its number to a new one.
        offered.retain_mut(|model| {
            if let Some(was) = self
                .models
                .iter()
                .find(|m| m.place == model.place && m.name == model.name)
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
        &self.models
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
            .find(|m| m.place == run.place && m.name == run.model)
            .ok_or_else(|| Refusal::invalid(CHOOSE))
    }

    fn end(&mut self, chat: i64) {
        if let Some(run) = self.running.remove(&chat) {
            run.program.end();
        }
    }

    fn stop(&mut self, app: &App, chat: i64) -> Result<(), CoreError> {
        if let Some(run) = self.running.get_mut(&chat) {
            // Even a program that can't interrupt a turn must end.
            let _ = run.program.stop_turn();
        }
        self.end(chat);
        for &(id, request) in &self.waiting {
            if chat == id
                && let Request::Again { answer, .. } = request
            {
                app.store.chat_said(answer, SaidState::Stopped)?;
            }
        }
        self.waiting.retain(|(id, _)| *id != chat);
        self.finish(app, chat, SaidState::Stopped)?;
        self.set(app, chat, ChatState::Quiet);
        Ok(())
    }

    fn finish(&mut self, app: &App, chat: i64, state: SaidState) -> Result<(), CoreError> {
        if let Some(answer) = self.answers.get_mut(&chat) {
            let state = answer.ending.get_or_insert(state);
            app.store.chat_said(answer.id, state.clone())?;
            self.last.insert(chat, (answer.id, answer.piece));
            self.answers.remove(&chat);
        }
        if let Some(run) = self.running.get_mut(&chat) {
            run.quiet_since = app.store.now();
        }
        self.set(app, chat, ChatState::Quiet);
        Ok(())
    }

    // One answer at a time per chat, including when Ask again and Send arrive
    // together. Pass over a busy chat so the others can still take a turn.
    fn dispatch(&mut self, app: &Arc<App>) {
        if self.paused || app.asked.is_over() {
            return;
        }
        let mut at = 0;
        while let Some(&(chat, request)) = self.waiting.get(at) {
            if self.answers.contains_key(&chat) {
                at += 1;
                continue;
            }
            if !self.running.contains_key(&chat) && self.running.len() >= app.settings.chats_at_once
            {
                let quiet = self
                    .running
                    .iter()
                    .filter(|(id, _)| !self.answers.contains_key(id))
                    .min_by_key(|(_, run)| run.quiet_since)
                    .map(|(&id, _)| id);
                let Some(quiet) = quiet else {
                    self.set(app, chat, ChatState::Waits(ChatWait::Problem(ROOM.into())));
                    at += 1;
                    continue;
                };
                self.end(quiet);
            }
            self.waiting.remove(at);
            if let Err(wait) = self.begin(app, chat, request) {
                self.end(chat);
                if let Request::Again { answer, .. } = request {
                    self.answers
                        .entry(chat)
                        .or_insert_with(|| Answer::new(answer));
                }
                if self.finish(app, chat, SaidState::Stopped).is_err() {
                    save_failed(app);
                }
                self.set(app, chat, ChatState::Waits(wait));
                self.waiting.retain(|(id, _)| *id != chat);
            }
        }
    }

    fn begin(&mut self, app: &Arc<App>, chat: i64, request: Request) -> Result<(), ChatWait> {
        let store = &app.store;
        let provider = app.settings.talk_with.as_ref().ok_or(ChatWait::NoProgram)?;
        let mut run = store.chat_to_run(chat).map_err(|_| problem())?;
        // Only what the server has offered can run, including after restoring older settings.
        let model = self
            .model_of(&run)
            .map_err(|_| ChatWait::Problem(CHOOSE.into()))?;
        check(model, &run.tuning).map_err(|_| ChatWait::Problem(CHOOSE.into()))?;
        let _alone = match run.place {
            ChatPlace::Account {
                program,
                account: Some(id),
            } => Some(app.asked.alone(nonlinear_wire::WhichAccount {
                program,
                id: Some(id),
            })),
            _ => None,
        };
        let account = match run.place {
            ChatPlace::Mac { .. } => None,
            ChatPlace::Account { program, account } => {
                let found = store
                    .accounts()
                    .map_err(|_| problem())?
                    .into_iter()
                    .find(|a| a.program == program && a.id == account)
                    .ok_or(ChatWait::SignIn)?;
                if !found.own_key && provider.sign_in(&found) != SignedIn::Plan {
                    return Err(ChatWait::SignIn);
                }
                Some(found)
            }
        };
        self.clock(app)?;
        self.set(app, chat, ChatState::Starts);
        let mut copy = false;
        if let std::collections::btree_map::Entry::Vacant(entry) = self.running.entry(chat) {
            let folder = folder(store, chat)?;
            let start = |run: &ChatToRun| provider.start(chat, &folder, run, account.as_ref());
            let program = match start(&run) {
                Err(TalkError::Forgotten) if run.their_id.is_some() => {
                    store.chat_their_id(chat, None).map_err(|_| problem())?;
                    run.their_id = None;
                    copy = true;
                    start(&run).map_err(wait)?
                }
                other => other.map_err(wait)?,
            };
            entry.insert(Running {
                program,
                account: account.as_ref().map(|a| a.which()),
                spoke: false,
                quiet_since: store.now(),
            });
        }
        if matches!(request, Request::Begin) {
            self.set(app, chat, ChatState::Quiet);
            return Ok(());
        }
        let (id, go_on) = match request {
            Request::Message(said) => (Some(said), false),
            Request::Again { go_on, .. } => (None, go_on),
            Request::Begin => unreachable!(),
        };
        let owner = question(store, chat, id).map_err(|_| problem())?;
        let mut words = if go_on { "Go on.".into() } else { owner.words };
        if run.their_id.is_none() && !self.running[&chat].spoke {
            let prior = store.chat_so_far(chat, MAX_TEXT).map_err(|_| problem())?;
            if !prior.is_empty() {
                words = format!("{prior}\n\n{words}");
                copy = true;
            }
        }
        if copy {
            store.chat_note(chat, COPY).map_err(|_| problem())?;
        }
        let answer = match request {
            Request::Message(said) => store
                .chat_take(said)
                .map_err(|_| problem())?
                .ok_or_else(problem)?,
            Request::Again { answer, .. } => answer,
            Request::Begin => unreachable!(),
        };
        self.answers.insert(chat, Answer::new(answer));
        self.set(app, chat, ChatState::Writes);
        let said = Said {
            words,
            files: if go_on { Vec::new() } else { owner.files },
            their_id: run.their_id,
            answer: ReplyTo {
                chat,
                said: answer,
                app: Arc::downgrade(app),
            },
        };
        let running = self.running.get_mut(&chat).ok_or_else(problem)?;
        running.program.say(&said).map_err(wait)?;
        running.spoke = true;
        Ok(())
    }
}

impl Answer {
    fn new(id: i64) -> Self {
        Self {
            id,
            piece: 0,
            words: String::new(),
            letters: 0,
            ending: None,
        }
    }
}

fn wait(error: TalkError) -> ChatWait {
    match error {
        TalkError::SignIn => ChatWait::SignIn,
        TalkError::NoProgram => ChatWait::NoProgram,
        TalkError::Failed | TalkError::Forgotten => problem(),
    }
}
fn problem() -> ChatWait {
    ChatWait::Problem(FAILED.into())
}

fn question(store: &Store, chat: i64, id: Option<i64>) -> Result<ChatSaid, CoreError> {
    let mut before = None;
    loop {
        let page = store.chat(chat, before)?;
        before = page.said.first().map(|s| s.id);
        if let Some(owner) = page
            .said
            .into_iter()
            .rev()
            .find(|s| s.by == SaidBy::Owner && id.is_none_or(|id| s.id == id))
        {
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
    if fs::read_dir(&path).map_err(|_| problem())?.next().is_some() {
        return Err(ChatWait::Problem(
            "This chat's folder isn't empty. Start a new chat.".into(),
        ));
    }
    Ok(path)
}

fn save_failed(app: &App) {
    app.settings
        .log
        .line("The last words of a chat couldn't be saved. Nonlinear will try again.");
}

impl Book {
    // One clock for all the chats. It never owns the app while it sleeps.
    fn clock(&mut self, app: &Arc<App>) -> Result<(), ChatWait> {
        if self.ticking {
            return Ok(());
        }
        let weak = Arc::downgrade(app);
        thread::Builder::new()
            .spawn(move || {
                loop {
                    thread::sleep(Duration::from_millis(50));
                    let Some(app) = weak.upgrade() else { break };
                    let mut book = app.talks.book();
                    book.tick(&app);
                    if book.running.is_empty() && book.answers.is_empty() && book.save_at.is_none()
                    {
                        book.ticking = false;
                        break;
                    }
                }
            })
            .map_err(|_| problem())?;
        self.ticking = true;
        Ok(())
    }

    fn tick(&mut self, app: &Arc<App>) {
        if self.save_at.is_some_and(|at| Instant::now() >= at) {
            match app.store.chat_save() {
                Ok(refused) => {
                    self.save_at = None;
                    self.refused(app, &refused);
                }
                Err(_) => {
                    save_failed(app);
                    self.save_at = Some(Instant::now() + Duration::from_millis(500));
                }
            }
        }
        let retry: Vec<_> = self
            .answers
            .iter()
            .filter_map(|(&chat, a)| a.ending.clone().map(|end| (chat, end)))
            .collect();
        for (chat, end) in retry {
            if self.finish(app, chat, end).is_ok() {
                self.dispatch(app);
            }
        }
        if !self.waiting.is_empty() {
            self.dispatch(app);
        }
        if let Some(after) = app.settings.keep_chat {
            let now = app.store.now();
            let done: Vec<_> = self
                .running
                .iter()
                .filter_map(|(&chat, run)| {
                    let quiet = now.saturating_sub(run.quiet_since).max(0) as u128;
                    (quiet >= after.as_millis() && !self.answers.contains_key(&chat))
                        .then_some(chat)
                })
                .collect();
            for chat in done {
                self.end(chat);
                app.live.name(Part::Chats);
            }
        }
    }

    fn refused(&mut self, app: &Arc<App>, ids: &[i64]) {
        for id in ids {
            if let Some((&chat, _)) = self.answers.iter().find(|(_, a)| a.id == *id) {
                self.end(chat);
                if self.finish(app, chat, SaidState::Stopped).is_err() {
                    save_failed(app);
                }
            }
        }
    }
}

/// Called from the program's reader, never from a request that holds the book.
pub(crate) fn heard(app: &Arc<App>, chat: i64, id: i64, heard: Heard) -> bool {
    let mut book = app.talks.book();
    if book.paused
        || !book
            .answers
            .get(&chat)
            .is_some_and(|a| a.id == id && a.ending.is_none())
    {
        return false;
    }
    let mut wait = None;
    let end = match heard {
        Heard::Started { their_id, model: _ } => {
            if app.store.chat_their_id(chat, Some(&their_id)).is_ok() {
                return true;
            }
            SaidState::Stopped
        }
        Heard::Thinks => return true,
        Heard::Words(mut words) => {
            words.retain(|c| c != '\0');
            let Some(answer) = book.answers.get_mut(&chat) else {
                return false;
            };
            let room = MAX_TEXT.saturating_sub(answer.letters);
            let too_long = words.char_indices().nth(room).map(|(at, _)| at);
            if let Some(at) = too_long {
                words.truncate(at);
            }
            if !words.is_empty() {
                answer.words.push_str(&words);
                answer.letters += words.chars().count();
                answer.piece += 1;
                book.save_at = Some(Instant::now() + Duration::from_millis(500));
                match app.store.chat_add(&[(id, words)]) {
                    Ok(refused) => book.refused(app, &refused),
                    Err(CoreError::Stopping) => return false,
                    // The core still has them. Giving it the words again would double them.
                    Err(_) => save_failed(app),
                }
                app.talks.news.send_replace(());
            }
            if too_long.is_none() {
                return book.answers.contains_key(&chat);
            }
            SaidState::Failed("The answer is too long. Ask for a shorter one.".into())
        }
        Heard::TurnEnded => SaidState::Whole,
        Heard::Ended(None) => SaidState::Stopped,
        Heard::Ended(Some(_)) => SaidState::Failed(FAILED.into()),
        Heard::Limit(limit) => {
            wait = Some(ChatWait::Limit {
                until: limit.full_again,
            });
            SaidState::Stopped
        }
        Heard::Tool(_) => SaidState::Failed(
            "The program tried to use a tool, so the chat stopped. Choose another model.".into(),
        ),
    };
    if end != SaidState::Whole {
        book.end(chat);
        // A limit or broken program must not start the next message by itself.
        book.waiting.retain(|(id, _)| *id != chat);
    }
    if book.finish(app, chat, end).is_err() {
        save_failed(app);
    }
    if let Some(wait) = wait {
        book.set(app, chat, ChatState::Waits(wait));
    }
    book.dispatch(app);
    false
}

impl Talks {
    pub(crate) fn next(
        &self,
        store: &Store,
        seen: &mut crate::words::Seen,
    ) -> Result<Option<nonlinear_wire::ChatNews>, CoreError> {
        let book = self.book();
        let chat = seen.chat;
        let current = book
            .answers
            .get(&chat)
            .map(|a| a.id)
            .or_else(|| book.last.get(&chat).map(|(id, _)| *id));
        if seen.said > 0
            && let Some(current) = current
            && seen.said < current
            && let Some((said, words)) =
                store.chat_words_before(chat, seen.said, seen.bytes, current)?
        {
            // Old piece boundaries aren't kept. Replace the whole answer.
            let piece = if seen.said == said { seen.piece + 1 } else { 1 };
            seen.piece = 0;
            return Ok(Some(seen.words(said, piece, &words)));
        }
        if let Some(answer) = book.answers.get(&chat) {
            if answer.piece > 0 && (seen.said, seen.piece) != (answer.id, answer.piece) {
                return Ok(Some(seen.words(answer.id, answer.piece, &answer.words)));
            }
        } else if let Some(&(said, piece)) = book.last.get(&chat)
            && piece > 0
            && (seen.said, seen.piece) != (said, piece)
            && let Ok(page) = store.chat(chat, Some(said + 1))
            && let Some(last) = page.said.last().filter(|s| s.id == said)
        {
            return Ok(Some(seen.words(said, piece, &last.words)));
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
        let state = book.state(chat);
        if seen.state.as_ref() == Some(&state) {
            return Ok(None);
        }
        seen.state = Some(state.clone());
        Ok(Some(nonlinear_wire::ChatNews::State { chat, state }))
    }
}

impl Talks {
    /// Account removal and starting a chat must see each other.
    pub(crate) fn without_account(
        &self,
        which: nonlinear_wire::WhichAccount,
        remove: impl FnOnce() -> Result<(), CoreError>,
    ) -> Result<(), Refusal> {
        let book = self.book();
        if book.running.values().any(|run| run.account == Some(which)) {
            return Err(Refusal::invalid(
                "A chat is using this account. Stop the chat first.",
            ));
        }
        Ok(remove()?)
    }

    pub(crate) fn trashed(&self, app: &App, chat: i64) {
        let mut book = self.book();
        // A repeat of Trash can arrive after Put back.
        if matches!(app.store.chat_to_run(chat), Err(CoreError::NotFound(_))) {
            if book.stop(app, chat).is_err() {
                save_failed(app);
            }
            book.last.remove(&chat);
        }
    }
}

/// Only take away empty folders that have no chat. Work relative to the open
/// folder, so even replacing it with a link can't lead us somewhere else.
pub(crate) fn clear_folders(store: &Store, log: &crate::Log) {
    use rustix::fs::{AtFlags, Dir, Mode, OFlags, open, unlinkat};
    use rustix::io::Errno;
    let Ok(root) = open(
        store.dir().join("chats"),
        OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
        Mode::empty(),
    ) else {
        return;
    };
    let Ok(entries) = Dir::read_from(&root) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(name) = entry.file_name().to_str() else {
            continue;
        };
        let Ok(id) = name.parse::<i64>() else {
            continue;
        };
        if id <= 0 || id.to_string() != name {
            continue;
        }
        let kept = store.read(|conn| {
            Ok(conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM chats WHERE id=?1 AND emptied_at IS NULL)",
                [id],
                |r| r.get::<_, bool>(0),
            )?)
        });
        if matches!(kept, Ok(false))
            && let Err(why) = unlinkat(&root, name, AtFlags::REMOVEDIR)
            && !matches!(why, Errno::NOENT | Errno::NOTEMPTY | Errno::NOTDIR)
        {
            log.line(
                "A chat folder couldn't be taken away. Nonlinear will try again at the next start.",
            );
        }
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
    let mut book = app.talks.book();
    let mut old = book.models(&app).to_vec();
    let unchanged = old[1].id;
    let gone = old[0].id;
    // The program used to have another model in the first place.
    old[0].name = "3".into();
    book.models = old;
    book.looked_at = Some(Instant::now() - Duration::from_secs(31));
    let refreshed = book.models(&app);
    assert_eq!(refreshed[1].id, unchanged);
    assert!(book.choice(gone).is_err());
}
