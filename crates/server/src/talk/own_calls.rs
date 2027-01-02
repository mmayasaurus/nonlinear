//! What the page asks about the owner's own models. It names numbers and settings, and never a
//! path or a piece of a command. What it gets has no path either.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use nonlinear_core::{Ctx, MacEngine, MacModel, MacModelChange, ModelAt, NewMacModel};
use nonlinear_wire::{
    ChatOp, EngineView, MacChange, MacModelView, MacModels, MacPick, MacPicked, MacState, Part,
    Tuning,
};
use serde_json::{Value, json};
use unicode_normalization::UnicodeNormalization;

use super::engine::{Doing, Door, Engine, EngineModel, Opens, StartLine};
use super::own::{as_it_runs, at_once, in_words, line_of, opened};
use super::reach;
use super::run::{Is, Run};
use super::splash_options::shows_itself;
use crate::App;
use crate::refusal::Refusal;

/// How long a program has for saying how it is doing. The list waits for it.
const PATIENCE: Duration = Duration::from_secs(1);
/// How far back the tokens go, in days.
const DAYS: u32 = 30;
/// The longest start script that is read, in bytes.
const SCRIPT: u64 = 256 * 1024;

const PICK_AGAIN: &str = "Choose it again. Nonlinear forgets this choice when it quits.";
const NO_ENGINE: &str = "Nonlinear can't use this program yet.";
const NO_YES: &str = "Nothing changed. The Mac didn’t receive confirmation. To continue, try again \
                      and confirm in the dialog.";

/// What the owner chose in the Mac's own window, by the number that the page has for it.
#[derive(Default)]
pub(crate) struct Picks {
    choices: Mutex<Choices>,
    adding: Mutex<()>,
}

#[derive(Default)]
struct Choices {
    next: u32,
    catalog: Option<nonlinear_wire::MacCatalog>,
    all: BTreeMap<u32, Picked>,
    // The native field supplies this for one list only. No key goes in a pick,
    // its debug output or the reply. Drop it together with the list.
    key: Option<(String, Arc<crate::Secret>)>,
}

impl Choices {
    fn keep(&mut self, picked: Picked) -> u32 {
        self.next += 1;
        self.all.insert(self.next, picked);
        self.next
    }

    fn clear_list(&mut self) {
        self.all
            .retain(|_, pick| !matches!(pick, Picked::Running { .. }));
        self.catalog = None;
        self.key = None;
    }
}

#[derive(Debug, Clone)]
enum Picked {
    Running {
        engine: MacEngine,
        model: String,
        reconnect: Option<(i64, i64)>,
    },
    Model {
        engine: i64,
        name: String,
        at: ModelAt,
        helper: Option<PathBuf>,
        start: Tuning,
    },
    Engine {
        engine: i64,
        at: PathBuf,
    },
}

impl Picks {
    fn choices(&self) -> std::sync::MutexGuard<'_, Choices> {
        self.choices.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn keep(&self, picked: Picked) -> u32 {
        self.choices().keep(picked)
    }

    fn get(&self, number: u32) -> Result<Picked, Refusal> {
        self.choices()
            .all
            .get(&number)
            .cloned()
            .ok_or_else(|| Refusal::invalid(PICK_AGAIN))
    }

    fn key_for(&self, name: &str) -> Option<Arc<crate::Secret>> {
        self.choices()
            .key
            .as_ref()
            .filter(|(item, _)| item == name)
            .map(|(_, key)| Arc::clone(key))
    }

    fn dismiss(&self, number: u32) {
        let mut choices = self.choices();
        if matches!(choices.all.get(&number), Some(Picked::Running { .. })) {
            choices.clear_list();
        }
    }
}

/// The line above the files or folders, or why nothing can be chosen there.
pub(crate) fn why(app: &App, engine: i64, what: MacPick) -> Result<String, Refusal> {
    let (row, _) = started(app, engine, what)?;
    Ok(match what {
        MacPick::Folder => "Choose the model folder".into(),
        MacPick::File => "Choose the model file".into(),
        MacPick::Script => {
            "Choose the model’s startup script. Nonlinear reads it and never runs it.".into()
        }
        MacPick::Engine => format!("Where is {}?", row.name),
    })
}

/// A program that Nonlinear starts, if this can be chosen for it.
fn started(app: &App, engine: i64, what: MacPick) -> Result<(MacEngine, Arc<dyn Engine>), Refusal> {
    let row = row_of(app, engine)?;
    let engine = app.own.engine(&row).cloned();
    let engine = engine.ok_or_else(|| Refusal::invalid(NO_ENGINE))?;
    let picks = engine.ours().map(|ours| ours.picks()).unwrap_or_default();
    if picks.contains(&what) {
        return Ok((row, engine));
    }
    Err(Refusal::invalid(format!(
        "{} doesn't take this. Nothing was chosen.",
        row.name
    )))
}

fn row_of(app: &App, engine: i64) -> Result<MacEngine, Refusal> {
    let mut all = app.store.mac_engines()?.into_iter();
    let row = all.find(|one| one.id == engine);
    row.ok_or_else(|| Refusal::invalid(NO_ENGINE))
}

pub(crate) fn is_a_folder(what: MacPick) -> bool {
    match what {
        MacPick::Folder => true,
        MacPick::File | MacPick::Script | MacPick::Engine => false,
    }
}

/// Keeps what was chosen, and gives the page a number and a name for it.
pub(crate) fn picked(
    app: &App,
    engine: i64,
    what: MacPick,
    path: &Path,
) -> Result<MacPicked, Refusal> {
    let (row, program) = started(app, engine, what)?;
    let name = short_name(path);
    let mut start = Tuning::default();
    let mut left_out = Vec::new();
    let model = |at: ModelAt| Picked::Model {
        engine,
        name: name.clone(),
        at,
        helper: None,
        start: Tuning::default(),
    };
    let picked = match what {
        MacPick::Folder => model(ModelAt::Folder(path.into())),
        MacPick::File
            if row.kind == nonlinear_wire::EngineKind::LlamaCpp
                && (!path.is_file()
                    || !path
                        .extension()
                        .is_some_and(|ext| ext.eq_ignore_ascii_case("gguf"))) =>
        {
            return Err(Refusal::invalid(
                "Choose a downloaded model file (.gguf) for llama.cpp.",
            ));
        }
        MacPick::File => model(ModelAt::File(path.into())),
        MacPick::Engine
            if row.kind == nonlinear_wire::EngineKind::LlamaCpp
                && path.file_name().is_none_or(|name| name != "llama-server") =>
        {
            return Err(Refusal::invalid("Choose llama-server itself."));
        }
        MacPick::Engine if !crate::programs::can_run(path) => {
            return Err(Refusal::invalid(format!(
                "This isn't a program. Choose {} itself.",
                row.name
            )));
        }
        MacPick::Engine => Picked::Engine {
            engine,
            at: path.into(),
        },
        MacPick::Script => {
            let text = script(path)?;
            let ours = program.ours().ok_or_else(|| Refusal::invalid(NO_ENGINE))?;
            let read = ours.read_script(&text).map_err(Refusal::invalid)?;
            start.clone_from(&read.start);
            left_out = read.left_out;
            Picked::Model {
                engine,
                name: read.name,
                at: read.model,
                helper: read.helper,
                start: read.start,
            }
        }
    };
    Ok(MacPicked {
        picked: app.picks.keep(picked),
        name,
        start,
        left_out,
    })
}

fn script(path: &Path) -> Result<String, Refusal> {
    let about = path.metadata().ok().filter(|about| about.is_file());
    if about.is_none_or(|about| about.len() > SCRIPT) {
        return Err(Refusal::invalid(
            "This isn't a start script. Choose another file.",
        ));
    }
    std::fs::read_to_string(path)
        .map_err(|_| Refusal::invalid("This file can't be read as text. Choose another one."))
}

fn short_name(path: &Path) -> String {
    let name = path.file_name().map(|name| name.to_string_lossy());
    name.map(|name| name.into_owned()).unwrap_or_default()
}

/// What the Mac's own window asks. A yes counts for exactly this.
#[derive(PartialEq, Eq)]
pub(crate) struct Question {
    pub(crate) shown: Option<String>,
    model: MacModel,
    was: Tuning,
    /// The whole line, also what was cut in the question.
    line: Option<StartLine>,
}

/// How much of what does no harm is shown there: of a name, of one word of the line, and of the
/// whole line. The rest is cut, and it says so.
const NAME: usize = 60;
const WORD: usize = 120;
const LINE: usize = 800;
/// How much of what the yes is about fits into one question, in signs and in lines. None of it
/// is ever cut. What is more than this isn't asked, and isn't done.
pub(super) const SIGNS: usize = 1500;
const LINES: usize = 30;

/// Merge edits before both the native question and the write under the settings lock.
fn change_start(model: &mut MacModel, change: &MacChange) -> Tuning {
    let next = match change {
        MacChange::Start(all) => all.clone(),
        MacChange::EditStart(edit) => model.start.changed(edit),
        _ => unreachable!(),
    };
    std::mem::replace(&mut model.start, next)
}

/// Keep what the change was based on, also when there is nothing new to ask about.
pub(crate) fn question(app: &App, ctx: &Ctx, op: &ChatOp) -> Result<Option<Question>, Refusal> {
    // Whoever repeats a call gets what it gave the first time.
    if app.store.has_answered(ctx)? {
        return Ok(None);
    }
    let (model, was) = match op {
        ChatOp::MacAdd { picked } => match app.picks.get(*picked)? {
            Picked::Model {
                engine,
                name,
                at,
                helper,
                start,
            } => (
                new_one(app, engine, name, at, helper, start)?,
                Tuning::default(),
            ),
            Picked::Running { .. } | Picked::Engine { .. } => return Ok(None),
        },
        ChatOp::MacChange {
            model,
            change: change @ (MacChange::Start(_) | MacChange::EditStart(_)),
        } => {
            let mut model = app.store.mac_model(*model)?;
            let was = change_start(&mut model, change);
            // A start finishing or a change to new chats leaves this question the same.
            model.last_start_secs = None;
            model.usual = Tuning::default();
            (model, was)
        }
        _ => return Ok(None),
    };
    let (new, before) = opened_by(app, &model, &was)?;
    if new.is_empty() {
        // Even without a dialog, a second window can change what is already allowed.
        return Ok(Some(Question {
            shown: None,
            model,
            was,
            line: None,
        }));
    }
    let engine = engine_of(app, &model)?;
    let ours = engine.ours().ok_or_else(|| Refusal::invalid(NO_ENGINE))?;
    // The place of the socket file and the number are others at each start.
    let line = ours
        .line(&model, Path::new("(a private connection)"), 0)
        .map_err(Refusal::invalid)?;
    let words = std::iter::once(line.program.to_string_lossy().into_owned())
        .chain(
            line.args
                .iter()
                .map(|word| word.to_string_lossy().into_owned()),
        )
        .collect::<Vec<_>>();
    let named: Vec<&String> = new
        .iter()
        .chain(&before)
        .filter_map(|one| one.with.as_ref())
        .collect();
    let is_named = |word: &str| {
        let is_it = |one: &&String| word == **one || word.ends_with(&format!("={one}"));
        named.iter().any(is_it)
    };
    // Whatever the program is and gets, also where nothing is opened by it.
    let mut uses: Vec<&str> = words[1..].iter().map(String::as_str).collect();
    uses.retain(|word| names_a_place(word) && !is_named(word));
    uses.insert(0, &words[0]);
    if let ModelAt::Hub(name) | ModelAt::Named(name) = &model.model {
        uses.push(name);
    }
    // First all that the yes is about, whole. What the page has brought along besides stands
    // behind it, in quotes, and can be cut: it does no harm.
    let mut top = says(&new);
    if !before.is_empty() {
        top.extend([String::new(), "You allowed this before:".into()]);
        top.extend(says(&before));
    }
    top.extend([String::new(), "It uses:".into()]);
    top.extend(uses.iter().map(|one| whole(one)));
    let signs: usize = top.iter().map(|line| line.chars().count()).sum();
    if signs > SIGNS || top.len() > LINES {
        // As they would stand there, because that is what has to fit.
        let all = named.iter().map(|one| one.as_str()).chain(uses);
        let all: Vec<String> = all.map(written_out).collect();
        let longest = all.iter().max_by_key(|one| one.chars().count());
        let longest = longest.map(String::as_str).unwrap_or_default();
        return Err(Refusal::invalid(format!(
            "This is too much for one question. The Mac has to show you all of it before you say \
             yes, and it names {} things. Shorten the longest one, or take some out. The longest \
             has {} signs: {}",
            all.len(),
            longest.chars().count(),
            seen(longest, NAME)
        )));
    }
    let words: Vec<_> = words.iter().map(|word| seen(word, WORD)).collect();
    let joined = shlex::try_join(words.iter().map(String::as_str)).unwrap_or_default();
    Ok(Some(Question {
        shown: Some(format!(
            "{}\n\nThis is about the model \"{}\", which will start with this line:\n\n\"{}\"",
            top.join("\n"),
            seen(&model.name, NAME).replace('"', "'"),
            seen(&joined, LINE)
        )),
        model,
        was,
        line: Some(line),
    }))
}

/// What is opened, one sentence for each kind, with all that it names below it. What nobody has
/// looked at comes last.
fn says(opens: &[Opens]) -> Vec<String> {
    let mut all = Vec::new();
    let mut say = |sentence: &str, of: Vec<&Opens>| {
        let mut names: Vec<String> = Vec::new();
        for one in of.iter().filter_map(|one| one.with.as_deref()).map(whole) {
            if !names.contains(&one) {
                names.push(one);
            }
        }
        let end = if names.is_empty() { '.' } else { ':' };
        all.push(format!("{sentence}{end}"));
        all.append(&mut names);
    };
    let (unknown, known): (Vec<_>, Vec<_>) = opens.iter().partition(|one| one.is_unknown);
    for words in in_words(known.iter().copied()) {
        let same = known.iter().copied().filter(|one| one.words == words);
        say(&format!("It {words}"), same.collect());
    }
    if !unknown.is_empty() {
        let sentence = "It uses unreviewed options. They may not work";
        say(sentence, unknown);
    }
    all
}

/// Whether a word of the line leads to a file, a folder or a page on the web.
fn names_a_place(word: &str) -> bool {
    let value = word.split_once('=').map_or(word, |(_, value)| value);
    value.starts_with(['/', '~', '.']) || value.contains(":/")
}

/// In quotes and never cut. With letters of other alphabets in it, it stands in a place of its own:
/// what reads from the right, such as Hebrew, can't move the quotes or what is around them then.
pub(super) fn whole(text: &str) -> String {
    let all = written_out(text);
    if all.is_ascii() {
        format!("\"{all}\"")
    } else {
        format!("\"\u{2066}{all}\u{2069}\"")
    }
}

/// What doesn't show itself, and what would end the quotes or make their end unclear, is written
/// out. An accent that stands behind its letter becomes one with it first.
fn written_out(text: &str) -> String {
    let mut all = String::new();
    for c in text.nfc() {
        match c {
            '"' | '\\' => all.extend(['\\', c]),
            c if shows_itself(c) => all.push(c),
            c => all.extend(c.escape_unicode()),
        }
    }
    all
}

/// On one line, without anything that can't be seen, and not longer than this.
fn seen(text: &str, most: usize) -> String {
    let words = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let all: Vec<char> = words.nfc().filter(|c| shows_itself(*c)).collect();
    let mut seen: String = all.iter().take(most).collect();
    if all.len() > most {
        seen.push_str(&format!("… ({} more)", all.len() - most));
    }
    seen
}

/// As it would be if it were added, to look at its line.
fn new_one(
    app: &App,
    engine: i64,
    name: String,
    model: ModelAt,
    helper: Option<PathBuf>,
    start: Tuning,
) -> Result<MacModel, Refusal> {
    Ok(MacModel {
        id: 0,
        engine: row_of(app, engine)?,
        name,
        model,
        helper,
        projector: None,
        start,
        usual: Tuning::default(),
        last_start_secs: None,
        is_away: false,
    })
}

fn engine_of(app: &App, model: &MacModel) -> Result<Arc<dyn Engine>, Refusal> {
    let engine = app.own.engine(&model.engine).cloned();
    engine.ok_or_else(|| Refusal::invalid(NO_ENGINE))
}

/// What the settings of a model open: first what wasn't open before in exactly this way, then
/// what was. Another value of the same option is new, too.
fn opened_by(
    app: &App,
    model: &MacModel,
    was: &Tuning,
) -> Result<(Vec<Opens>, Vec<Opens>), Refusal> {
    let engine = engine_of(app, model)?;
    let Some(ours) = engine.ours() else {
        return Ok((Vec::new(), Vec::new()));
    };
    let opens = ours.opens(&model.start).map_err(Refusal::invalid)?;
    let before = ours.opens(was).unwrap_or_default();
    Ok(opens.into_iter().partition(|one| !before.contains(one)))
}

/// Everything but the dialogs, which `window.rs` shows first. `approved` is what stood in the
/// Mac's own window when the owner said yes.
pub(crate) fn set(
    app: &Arc<App>,
    ctx: &Ctx,
    op: ChatOp,
    approved: Option<&Question>,
) -> Result<Value, Refusal> {
    // An add can race a retry from another window. Never wait for the
    // Keychain holding the settings lock or a database transaction.
    let ChatOp::MacAdd { picked } = &op else {
        return save(app, ctx, op, approved);
    };
    if app.store.has_answered(ctx)? {
        return save(app, ctx, op, approved);
    }
    let Picked::Running {
        engine, reconnect, ..
    } = app.picks.get(*picked)?
    else {
        return save(app, ctx, op, approved);
    };
    let _adding =
        app.picks.adding.try_lock().map_err(|_| {
            Refusal::invalid("Another model is being added. Try again in a moment.")
        })?;
    let before = app.store.mac_engines()?;
    let retired = reconnect
        .and_then(|(_, old)| before.iter().find(|one| one.id == old))
        .and_then(super::running::item);
    let mut fresh = None;
    if let Some(item) = super::running::item(&engine) {
        let key = app
            .picks
            .key_for(&item)
            .ok_or_else(|| Refusal::invalid(PICK_AGAIN))?;
        let known = before
            .iter()
            .any(|old| super::running::item(old).as_ref() == Some(&item));
        let existing = if known {
            app.safe.get(&item).map_err(crate::linear_key::keychain)?
        } else {
            None
        };
        if let Some(existing) = existing {
            if existing.open() != key.open() {
                return Err(Refusal::invalid(
                    "The key differs from the one saved for this program. Check the key or restart the program and reconnect.",
                ));
            }
        } else {
            if !known {
                fresh = Some(item.clone());
            }
            if let Err(why) = app.safe.put(&item, &key) {
                forget_unused(app, fresh);
                return Err(crate::linear_key::keychain(why));
            }
        }
    }
    let saved = save(app, ctx, op, approved);
    forget_unused(app, if saved.is_err() { fresh } else { retired });
    saved
}

fn forget_unused(app: &App, item: Option<String>) {
    if let Some(item) = item
        && let Ok(current) = app.store.mac_engines()
        && !current
            .iter()
            .any(|one| super::running::item(one).as_ref() == Some(&item))
        && app.safe.take_away(&item).is_err()
    {
        app.settings
            .log
            .line("An unused local model key couldn’t be removed from the Keychain.");
    }
}

fn save(
    app: &Arc<App>,
    ctx: &Ctx,
    op: ChatOp,
    approved: Option<&Question>,
) -> Result<Value, Refusal> {
    // The dialog is over. No other window may change the model or its program between
    // this last look and the write.
    let _setting = app
        .own
        .setting
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    // A retry can have got its question before the first copy was saved.
    // The store checks the request and its contents before giving back the reply.
    if question(app, ctx, &op)?.as_ref() != approved && !app.store.has_answered(ctx)? {
        return Err(Refusal::invalid(
            "This model changed. Check its settings and try again.",
        ));
    }
    answer(app, ctx, op)
}

pub(crate) fn no_yes() -> Refusal {
    Refusal::invalid(NO_YES)
}

/// Take the request before opening a window or touching a program. Only one caller
/// gets through the write, even when two copies arrive together.
pub(crate) fn previous(app: &App, ctx: &Ctx, op: &ChatOp) -> Result<Option<Value>, Refusal> {
    let mut first = false;
    app.store.write(ctx, "mac_once", op, |_| {
        first = true;
        Ok(())
    })?;
    if first {
        return Ok(None);
    }
    let replies = app
        .own
        .replies
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    ctx.request_id
        .and_then(|id| {
            replies
                .iter()
                .find(|(key, _)| *key == id)
                .map(|(_, reply)| reply.clone())
        })
        .map(Some)
        .ok_or_else(|| {
            Refusal::invalid(
                "Nonlinear already received this request. Check what changed before trying again.",
            )
        })
}

pub(crate) fn remember(app: &App, ctx: &Ctx, reply: Value) -> Value {
    if let Some(id) = ctx.request_id {
        // The store still recognizes older request IDs. A late repeat gets
        // a refusal above and can never show the pane a second time.
        let mut replies = app
            .own
            .replies
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if replies.len() >= 256 {
            replies.pop_front();
        }
        replies.push_back((id, reply.clone()));
    }
    reply
}

pub(crate) fn answer(app: &Arc<App>, ctx: &Ctx, op: ChatOp) -> Result<Value, Refusal> {
    let store = &app.store;
    // The setting lock covers this look and the write. A repeat needs neither
    // the original pick nor the program that knew what the settings opened.
    if matches!(op, ChatOp::MacAdd { .. } | ChatOp::MacChange { .. }) && store.has_answered(ctx)? {
        return Ok(store.mac_model_reply(ctx, &op)?);
    }
    match op {
        ChatOp::MacEngines => {
            app.own.look_again();
            Ok(json!(engines(app)?))
        }
        ChatOp::MacModels => Ok(json!(models(app)?)),
        ChatOp::MacRefresh => {
            app.own.clear_lists();
            Ok(Value::Null)
        }
        ChatOp::MacDismiss { picked } => {
            app.picks.dismiss(picked);
            Ok(Value::Null)
        }
        ChatOp::MacLlama => Ok(json!(store.mac_llama(ctx)?)),
        ChatOp::MacBefore { model } => {
            let model = store.mac_model(model)?;
            Ok(json!(app.own.before(app, &model)?))
        }
        ChatOp::MacKey { model } => {
            let run = app.own.runs.of(store.mac_model(model)?.id);
            let run = run.filter(|run| run.is_up() && matches!(run.reach.door, Door::Here(_)));
            let key = run.and_then(|run| run.reach.key.clone());
            let key = key.ok_or_else(|| {
                Refusal::invalid(
                    "This model has no port right now, so no other program can use a key for it.",
                )
            })?;
            Ok(json!(String::from_utf8_lossy(key.open())))
        }
        ChatOp::MacAdd { picked } => {
            let added = match app.picks.get(picked) {
                Ok(Picked::Running {
                    engine,
                    model,
                    reconnect,
                }) => {
                    let id = store.mac_running(ctx, &op, &engine, &model, reconnect)?;
                    app.picks.dismiss(picked);
                    app.own.forget_connection(id);
                    app.own.clear_lists();
                    json!(id)
                }
                Ok(Picked::Engine { engine, at }) => {
                    if !store.mac_engine_at_as(ctx, &op, engine, Some(&at))? {
                        return Ok(Value::Null);
                    }
                    Value::Null
                }
                Ok(Picked::Model {
                    engine,
                    name,
                    at,
                    helper,
                    start,
                }) => {
                    let model = new_one(app, engine, name, at, helper, start)?;
                    let (opens, _) = opened_by(app, &model, &Tuning::default())?;
                    json!(store.mac_model_add_as(
                        ctx,
                        &op,
                        &NewMacModel {
                            engine: model.engine.id,
                            name: model.name,
                            model: model.model,
                            helper: model.helper,
                            start: model.start,
                            opens: in_words(opens.iter()),
                        }
                    )?)
                }
                Err(why) => return Err(why),
            };
            app.own.look_again();
            app.talks.look_again();
            Ok(added)
        }
        ChatOp::MacChange { model, ref change } => {
            let change = match change.clone() {
                MacChange::Name(name) => MacModelChange::Name(name),
                MacChange::Away(away) => MacModelChange::Away(away),
                MacChange::QuickerBy(pick) | MacChange::Projector(pick) => {
                    let picture = matches!(change, MacChange::Projector(_));
                    let path = match pick {
                        None => None,
                        Some(picked) => match app.picks.get(picked)? {
                            Picked::Model { engine, at, .. }
                                if engine == store.mac_model(model)?.engine.id =>
                            {
                                match at {
                                    ModelAt::File(path) => Some(path),
                                    ModelAt::Folder(path) if !picture => Some(path),
                                    _ => return Err(Refusal::invalid(PICK_AGAIN)),
                                }
                            }
                            _ => {
                                return Err(Refusal::invalid(
                                    "Choose a file for the program that runs this model.",
                                ));
                            }
                        },
                    };
                    if picture {
                        MacModelChange::Projector(path)
                    } else {
                        MacModelChange::Helper(path)
                    }
                }
                MacChange::Start(_) | MacChange::EditStart(_) => {
                    let mut now = store.mac_model(model)?;
                    let was = change_start(&mut now, change);
                    let (opens, _) = opened_by(app, &now, &was)?;
                    MacModelChange::Start {
                        start: now.start,
                        opens: in_words(opens.iter()),
                    }
                }
            };
            if !store.mac_model_change_as(ctx, &op, model, &change)? {
                return Ok(Value::Null);
            }
            if matches!(change, MacModelChange::Away(true)) {
                app.own.forget_connection(model);
                app.own.runs.end(model);
            }
            app.own.look_again();
            app.talks.look_again();
            Ok(Value::Null)
        }
        ChatOp::MacStart { model } | ChatOp::MacStop { model } => {
            if let Some(reply) = previous(app, ctx, &op)? {
                return Ok(reply);
            }
            let row = store.mac_model(model)?;
            if matches!(op, ChatOp::MacStart { .. }) {
                app.own.launch(app, &row).map_err(Refusal::invalid)?;
                app.talks.no_longer_waits_for(app, model);
            } else {
                app.own.runs.end(model);
                app.live.name(Part::Chats);
            }
            Ok(remember(app, ctx, Value::Null))
        }
        // `window.rs` has shown the Mac's own window for this one, and `chats.rs` has all
        // the others.
        _ => Err(Refusal::invalid("This has to be asked by the window.")),
    }
}

pub(crate) fn unload_question(app: &App, model: i64) -> Result<(MacModel, String), Refusal> {
    let row = app.store.mac_model(model)?;
    let ModelAt::Named(name) = &row.model else {
        return Err(Refusal::invalid("Choose a model in Ollama or LM Studio."));
    };
    if row.is_away || !super::running::can_unload(&row.engine) {
        return Err(Refusal::invalid(
            "Choose a model that runs on this Mac in Ollama or LM Studio.",
        ));
    }
    let address = row
        .engine
        .address
        .as_deref()
        .ok_or_else(|| Refusal::invalid(PICK_AGAIN))?;
    let count = app.own.chats_with(model).len();
    let uses = match count {
        0 => String::new(),
        1 => "One chat is using it. ".into(),
        _ => format!("{count} chats are using it. "),
    };
    let question = format!(
        "Unload {} from {} at {address}?\n\n{uses}Another program may be using it. Answers in progress may stop. Your chats stay.",
        whole(name),
        whole(&row.engine.name)
    );
    if question.chars().count() > SIGNS {
        return Err(Refusal::invalid(
            "The name won’t fit in the confirmation. Unload this model in its program.",
        ));
    }
    Ok((row, question))
}

pub(crate) fn unload(app: &App, ctx: &Ctx, row: MacModel) -> Result<Value, Refusal> {
    let model = row.id;
    let engine = engine_of(app, &row)?;
    if app.store.mac_model(model)? != row {
        return Err(Refusal::invalid(
            "The model changed. Check it and try again.",
        ));
    }
    engine.unload(&row).map_err(|error| match error {
        super::engine::EngineError::Says(why) => Refusal::invalid(why),
        _ => Refusal::invalid("Nonlinear couldn’t confirm the model was unloaded. Check the program before trying again."),
    })?;
    app.own.clear_lists();
    app.live.name(Part::Chats);
    Ok(remember(app, ctx, Value::Null))
}

pub(crate) fn key_question(row: &MacEngine) -> Result<crate::AskFor, Refusal> {
    if row.kind == nonlinear_wire::EngineKind::Ollama {
        return Err(Refusal::invalid(
            "Choose a local model in Ollama without a key.",
        ));
    }
    let address = row
        .address
        .as_deref()
        .ok_or_else(|| Refusal::invalid(PICK_AGAIN))?;
    Ok(crate::AskFor {
        title: format!("Enter the key for {}", row.name),
        why: format!("Only the program you chose at {address} gets this key. It can pass it on."),
        below: "The key is saved when you add a model. Reconnect if the program restarts.".into(),
        button: "Use key",
    })
}

pub(crate) fn discover(
    app: &App,
    mut row: MacEngine,
    typed: Option<Result<crate::Secret, crate::NotTyped>>,
) -> Result<Value, Refusal> {
    app.picks.choices().clear_list();
    let typed = if let Some(key) = typed {
        let item = super::running::name_key(&mut row, &app.store.mac_engines()?)
            .ok_or_else(|| Refusal::invalid(PICK_AGAIN))?;
        let key = key.and_then(crate::Secret::trimmed);
        match key {
            Ok(key) if key.open().iter().all(u8::is_ascii_graphic) => Some((item, Arc::new(key))),
            Err(crate::NotTyped::Cancelled) => return Err(no_yes()),
            Err(crate::NotTyped::NotShown(why)) => return Err(Refusal::invalid(why)),
            _ => return Err(Refusal::invalid("Enter the whole key without spaces.")),
        }
    } else {
        None
    };
    let key = typed.as_ref().map(|(_, key)| Arc::clone(key));
    let catalog = super::running::discover(&row, key).map_err(|error| match error {
        super::engine::EngineError::Says(why) => Refusal::invalid(why),
        _ => Refusal::invalid("This program didn’t give a model list. Check its server settings."),
    })?;
    app.own.clear_lists();
    let (exposed, web_access) = super::running::access(&row);
    let known = app.store.mac_models()?;
    let mut choices = app.picks.choices();
    choices.clear_list();
    if !catalog.models.is_empty() {
        choices.key = typed;
    }
    let mut models: Vec<_> = catalog
        .models
        .into_iter()
        .map(|one| {
            let reconnect = known
                .iter()
                .find(|old| {
                    !old.is_away
                        && old.engine.kind == row.kind
                        && old.engine.address == row.address
                        && old.engine.listens != row.listens
                        && matches!(&old.model, ModelAt::Named(name) if *name == one.name)
                })
                .map(|old| (old.id, old.engine.id));
            let picked = choices.keep(Picked::Running {
                engine: catalog.engine.clone(),
                model: one.name.clone(),
                reconnect,
            });
            nonlinear_wire::MacOffer {
                name: one.name,
                picked,
                reconnect: reconnect.is_some(),
                size: one.size,
                loaded: one.is_loaded,
                context: one.keeps_in_mind,
                pictures: one.pictures,
                tools: one.tools,
            }
        })
        .collect();
    models.sort_by_key(|one| (!one.reconnect, !one.loaded));
    let list = nonlinear_wire::MacCatalog {
        total: models.len(),
        models,
        hidden: catalog.hidden,
        exposed,
        web_access,
    };
    let first = offers(&list, 0);
    choices.catalog = Some(list);
    Ok(first)
}

fn offers(list: &nonlinear_wire::MacCatalog, from: usize) -> Value {
    json!(nonlinear_wire::MacCatalog {
        total: list.total,
        hidden: list.hidden,
        exposed: list.exposed,
        web_access: list.web_access,
        models: list.models.iter().skip(from).take(100).cloned().collect(),
    })
}

pub(crate) fn more(app: &App, first: u32, from: usize) -> Result<Value, Refusal> {
    let choices = app.picks.choices();
    let catalog = choices
        .catalog
        .as_ref()
        .filter(|list| list.models.first().is_some_and(|one| one.picked == first))
        .ok_or_else(|| Refusal::invalid("The list changed. Check it again."))?;
    Ok(offers(catalog, from))
}

fn engines(app: &App) -> Result<Vec<EngineView>, Refusal> {
    let all = app.store.mac_engines()?.into_iter().map(|row| {
        let engine = app.own.engine(&row);
        let look = engine.map(|engine| engine.look(&row, &app.asked.stop));
        let look = look.unwrap_or_default();
        let ours = engine.and_then(|engine| engine.ours());
        EngineView {
            id: row.id,
            kind: row.kind,
            name: row.name,
            is_there: look.is_there,
            version: look.version,
            is_ours: ours.is_some(),
            picks: ours.map(|ours| ours.picks().to_vec()).unwrap_or_default(),
        }
    });
    Ok(all.collect())
}

fn models(app: &App) -> Result<MacModels, Refusal> {
    let store = &app.store;
    // A single list per running program, even if the owner chose many of its models.
    // Don't contact a program for a model the owner put away.
    let mut lists = BTreeMap::new();
    let all = store.mac_models()?.into_iter().map(|model| {
        let known = if let ModelAt::Named(name) = &model.model
            && let Some(listens) = &model.engine.listens
            && !model.is_away
        {
            lists
                .entry(model.engine.id)
                .or_insert_with(|| app.own.display_list(&model.engine, listens))
                .iter()
                .find(|one| one.name == *name)
        } else {
            None
        };
        view(app, model, known)
    });
    let at_once = at_once(store)?;
    let models: Vec<_> = all.collect();
    let may_load_here = models.iter().any(|model| {
        model.runs == nonlinear_wire::RunsWhere::MaybeElsewhere
            && model.loaded == Some(false)
            && model.size.is_some()
    });
    Ok(MacModels {
        free: if may_load_here {
            (app.settings.free_memory)()
        } else {
            None
        },
        memory: (app.settings.memory)(),
        at_once: u32::try_from(at_once).unwrap_or(u32::MAX),
        models,
        tokens: store.own_tokens(DAYS)?,
    })
}

fn view(app: &App, model: MacModel, known: Option<&EngineModel>) -> MacModelView {
    let engine = app.own.engine(&model.engine);
    let ours = engine.and_then(|engine| engine.ours());
    let run = app.own.runs.of(model.id);
    let start = model.start.clone();
    let quicker_by = model.helper.as_deref().map(short_name);
    let projector = model.projector.as_deref().map(short_name);
    let (model, needs_restart, is) = as_it_runs(model, run.as_deref());
    let line = engine.map_or_else(
        || NO_ENGINE.into(),
        |one| line_of(&**one, &model, needs_restart, &is),
    );
    let state = run.map_or(MacState::NotRunning, |run| {
        let doing = |status: &Value| ours.map(|ours| ours.doing(status)).unwrap_or_default();
        state(&run, is, ours.map_or("/", |ours| ours.status()), doing)
    });
    let can = engine.map(|engine| app.own.can(&**engine, &model));
    MacModelView {
        id: model.id,
        engine: model.engine.id,
        from: match &model.model {
            ModelAt::Folder(path) | ModelAt::File(path) => short_name(path),
            ModelAt::Hub(name) | ModelAt::Named(name) => name.clone(),
        },
        quicker_by,
        projector,
        size: if model.engine.listens.is_some() {
            known.and_then(|one| one.size)
        } else {
            engine.and_then(|engine| engine.size(&model))
        },
        loaded: known.map(|one| one.is_loaded),
        pictures: known.and_then(|one| one.pictures),
        context: known.and_then(|one| one.keeps_in_mind),
        tools: known.and_then(|one| one.tools),
        state,
        runs: engine.map_or(nonlinear_wire::RunsWhere::ThisMac, |one| one.runs(&model)),
        line,
        can_start: ours.map(|ours| ours.can_start()).unwrap_or_default(),
        opened: engine.map(|one| opened(&**one, &model)).unwrap_or_default(),
        needs_restart,
        last_start_secs: model.last_start_secs,
        chats: app.own.chats_with(model.id),
        can_chat: can.map_or(Some(false), |can| can.can_chat()),
        crew_in: can.map(|can| can.crew_in()).unwrap_or_default(),
        is_away: model.is_away,
        start,
        name: model.name,
    }
}

fn state(run: &Run, is: Is, status: &str, doing: impl Fn(&Value) -> Doing) -> MacState {
    let since = run.since;
    match is {
        Is::Ended => MacState::NotRunning,
        Is::Failed { says, lines } => MacState::Failed { says, lines },
        Is::Waiting | Is::Starting => MacState::Starting { since },
        Is::Ready => {
            let said = reach::look(&run.reach, status, PATIENCE);
            let said = said.filter(|(status, _)| *status == 200);
            let said = said.and_then(|(_, body)| serde_json::from_slice::<Value>(&body).ok());
            let doing = said.as_ref().map(doing).unwrap_or_default();
            MacState::Running {
                since,
                asleep: doing.is_asleep,
                memory: doing.memory,
            }
        }
    }
}

#[cfg(test)]
#[path = "own_calls_tests.rs"]
mod own_calls_tests;
