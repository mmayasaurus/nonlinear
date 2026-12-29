//! What the page asks about the owner's own models. It names numbers and settings, and never a
//! path or a piece of a command. What it gets has no path either.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use nonlinear_core::{Ctx, MacModel, MacModelChange, ModelAt, NewMacModel, Store};
use nonlinear_wire::{
    ChatOp, EngineKind, EngineView, MacChange, MacModelView, MacModels, MacPick, MacPicked,
    MacState, Part, Tuning,
};
use serde_json::{Value, json};

use super::engine::{Doing, Door, Engine, Opens};
use super::own::{Own, at_once, line_of, opened};
use super::reach;
use super::run::{Is, Run};
use crate::App;
use crate::refusal::Refusal;

/// How long a program has for saying how it is doing. The list waits for it.
const PATIENCE: Duration = Duration::from_secs(1);
/// How far back the tokens go, in days.
const DAYS: u32 = 30;
/// The longest start script that is read, in bytes.
const SCRIPT: u64 = 256 * 1024;

const PICK_AGAIN: &str = "Choose it again. What you chose is forgotten when Nonlinear ends.";
const NO_ENGINE: &str = "Nonlinear can't use this program yet.";
const NO_YES: &str = "Nothing was changed, because you didn't say yes in the Mac's own window. Try again if you \
     want it after all.";

/// What the owner chose in the Mac's own window, by the number that the page has for it.
#[derive(Default)]
pub(crate) struct Picks(Mutex<BTreeMap<u32, Picked>>);

#[derive(Debug, Clone)]
enum Picked {
    Model {
        name: String,
        at: ModelAt,
        helper: Option<PathBuf>,
        start: Tuning,
    },
    Engine(PathBuf),
}

impl Picks {
    fn keep(&self, picked: Picked) -> u32 {
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let number = all.last_key_value().map_or(1, |(last, _)| last + 1);
        all.insert(number, picked);
        number
    }

    fn get(&self, number: u32) -> Result<Picked, Refusal> {
        let all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let picked = all.get(&number).cloned();
        picked.ok_or_else(|| Refusal::invalid(PICK_AGAIN))
    }
}

/// The line above the files or folders.
pub(crate) fn why(what: MacPick) -> &'static str {
    match what {
        MacPick::Folder => "Which folder has the model?",
        MacPick::File => "Which file is the model?",
        MacPick::Script => "Which script do you start the model with? It is read and never run.",
        MacPick::Engine => "Where is Splash?",
    }
}

pub(crate) fn is_a_folder(what: MacPick) -> bool {
    match what {
        MacPick::Folder => true,
        MacPick::File | MacPick::Script | MacPick::Engine => false,
    }
}

/// Keeps what was chosen, and gives the page a number and a name for it.
pub(crate) fn picked(app: &App, what: MacPick, path: &Path) -> Result<MacPicked, Refusal> {
    let name = short_name(path);
    let mut start = Tuning::default();
    let mut left_out = Vec::new();
    let model = |at: ModelAt| Picked::Model {
        name: name.clone(),
        at,
        helper: None,
        start: Tuning::default(),
    };
    let picked = match what {
        MacPick::Folder => model(ModelAt::Folder(path.into())),
        MacPick::File => model(ModelAt::File(path.into())),
        MacPick::Engine if !crate::programs::can_run(path) => {
            return Err(Refusal::invalid(
                "This isn't a program. Choose Splash itself.",
            ));
        }
        MacPick::Engine => Picked::Engine(path.into()),
        MacPick::Script => {
            let text = script(path)?;
            let engine = splash(&app.own, &app.store)?;
            let ours = engine.ours().ok_or_else(|| Refusal::invalid(NO_ENGINE))?;
            let read = ours.read_script(&text).map_err(Refusal::invalid)?;
            start.clone_from(&read.start);
            left_out = read.left_out;
            Picked::Model {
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

fn splash(own: &Own, store: &Store) -> Result<Arc<dyn Engine>, Refusal> {
    let engines = store.mac_engines()?;
    let row = engines.iter().find(|one| one.kind == EngineKind::Splash);
    let engine = row.and_then(|row| own.engine(row));
    engine.cloned().ok_or_else(|| Refusal::invalid(NO_ENGINE))
}

/// What has to stand in the Mac's own window before a call is done, or nothing if it needs no
/// yes. The words are made from exactly what will be saved.
pub(crate) fn question(app: &App, ctx: &Ctx, op: &ChatOp) -> Result<Option<String>, Refusal> {
    // Whoever repeats a call gets what it gave the first time.
    if app.store.has_answered(ctx)? {
        return Ok(None);
    }
    let (model, was) = match op {
        ChatOp::MacAdd { picked } => match app.picks.get(*picked)? {
            Picked::Model {
                name,
                at,
                helper,
                start,
            } => (new_one(app, name, at, helper, start)?, Tuning::default()),
            Picked::Engine(_) => return Ok(None),
        },
        ChatOp::MacChange {
            model,
            change: MacChange::Start(start),
        } => {
            let mut model = app.store.mac_model(*model)?;
            let was = std::mem::replace(&mut model.start, start.clone());
            (model, was)
        }
        _ => return Ok(None),
    };
    let new = newly_opened(app, &model, &was)?;
    if new.is_empty() {
        return Ok(None);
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
    let line = shlex::try_join(words.iter().map(String::as_str)).unwrap_or_default();
    let new = in_words(new)
        .into_iter()
        .map(|words| format!("It {words}."));
    let new: Vec<_> = new.collect();
    Ok(Some(format!(
        "{} will start with this line:\n\n{line}\n\n{}",
        model.name,
        new.join("\n")
    )))
}

/// As it would be if it were added, to look at its line.
fn new_one(
    app: &App,
    name: String,
    model: ModelAt,
    helper: Option<PathBuf>,
    start: Tuning,
) -> Result<MacModel, Refusal> {
    let engines = app.store.mac_engines()?;
    let engine = engines
        .into_iter()
        .find(|one| one.kind == EngineKind::Splash);
    Ok(MacModel {
        id: 0,
        engine: engine.ok_or_else(|| Refusal::invalid(NO_ENGINE))?,
        name,
        model,
        helper,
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

/// What the settings of a model open that wasn't open before in exactly this way: another
/// value of the same option is new, too.
fn newly_opened(app: &App, model: &MacModel, was: &Tuning) -> Result<Vec<Opens>, Refusal> {
    let engine = engine_of(app, model)?;
    let Some(ours) = engine.ours() else {
        return Ok(Vec::new());
    };
    let opens = ours.opens(&model.start).map_err(Refusal::invalid)?;
    let before = ours.opens(was).unwrap_or_default();
    Ok(opens
        .into_iter()
        .filter(|one| !before.contains(one))
        .collect())
}

/// The same thing once, however many options do it.
fn in_words(opens: Vec<Opens>) -> Vec<String> {
    let mut words: Vec<String> = Vec::new();
    for one in opens {
        if !words.contains(&one.words) {
            words.push(one.words);
        }
    }
    words
}

/// Everything but the dialogs, which `window.rs` shows first. `approved` is what stood in the
/// Mac's own window when the owner said yes.
pub(crate) fn set(
    app: &Arc<App>,
    ctx: &Ctx,
    op: ChatOp,
    approved: Option<&str>,
) -> Result<Value, Refusal> {
    // Somebody can have changed it meanwhile. A yes is only for what stood there.
    if question(app, ctx, &op)?.as_deref() != approved {
        return Err(Refusal::invalid(NO_YES));
    }
    answer(app, ctx, op)
}

pub(crate) fn no_yes() -> Refusal {
    Refusal::invalid(NO_YES)
}

pub(crate) fn answer(app: &Arc<App>, ctx: &Ctx, op: ChatOp) -> Result<Value, Refusal> {
    let store = &app.store;
    match op {
        ChatOp::MacEngines => Ok(json!(engines(app)?)),
        ChatOp::MacModels => Ok(json!(models(app)?)),
        ChatOp::MacBefore { model } => {
            let model = store.mac_model(model)?;
            Ok(json!(app.own.before(app, &model)?))
        }
        ChatOp::MacKey { model } => {
            let run = app.own.runs.of(store.mac_model(model)?.id);
            let run = run.filter(|run| run.is_up() && matches!(run.reach.door, Door::Here { .. }));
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
                Ok(Picked::Engine(path)) => {
                    let engines = store.mac_engines()?;
                    let splash = engines.iter().find(|one| one.kind == EngineKind::Splash);
                    let id = splash.ok_or_else(|| Refusal::invalid(NO_ENGINE))?.id;
                    store.mac_engine_at(ctx, id, Some(&path))?;
                    Value::Null
                }
                Ok(Picked::Model {
                    name,
                    at,
                    helper,
                    start,
                }) => {
                    let model = new_one(app, name, at, helper, start)?;
                    let opens = newly_opened(app, &model, &Tuning::default())?;
                    json!(store.mac_model_add(
                        ctx,
                        &NewMacModel {
                            engine: model.engine.id,
                            name: model.name,
                            model: model.model,
                            helper: model.helper,
                            start: model.start,
                            opens: in_words(opens),
                        }
                    )?)
                }
                Err(why) => return Err(why),
            };
            app.talks.look_again();
            Ok(added)
        }
        ChatOp::MacChange { model, change } => {
            let change = match change {
                MacChange::Name(name) => MacModelChange::Name(name),
                MacChange::Away(away) => MacModelChange::Away(away),
                MacChange::QuickerBy(None) => MacModelChange::Helper(None),
                MacChange::QuickerBy(Some(picked)) => match app.picks.get(picked)? {
                    Picked::Model {
                        at: ModelAt::Folder(path) | ModelAt::File(path),
                        ..
                    } => MacModelChange::Helper(Some(path)),
                    _ => return Err(Refusal::invalid("Choose the folder of a second model.")),
                },
                MacChange::Start(start) => {
                    let mut now = store.mac_model(model)?;
                    let was = std::mem::replace(&mut now.start, start.clone());
                    let opens = newly_opened(app, &now, &was)?;
                    MacModelChange::Start {
                        start,
                        opens: in_words(opens),
                    }
                }
            };
            store.mac_model_change(ctx, model, &change)?;
            if matches!(change, MacModelChange::Away(true)) {
                app.own.runs.end(model);
            }
            app.talks.look_again();
            Ok(Value::Null)
        }
        ChatOp::MacStart { model } => {
            // A repeat after a broken connection finds it up, and changes nothing.
            app.own
                .launch(app, &store.mac_model(model)?)
                .map_err(Refusal::invalid)?;
            app.talks.no_longer_waits_for(app, model);
            Ok(Value::Null)
        }
        ChatOp::MacStop { model } => {
            app.own.runs.end(store.mac_model(model)?.id);
            app.live.name(Part::Chats);
            Ok(Value::Null)
        }
        // `window.rs` has shown the Mac's own window for this one, and `chats.rs` has all
        // the others.
        _ => Err(Refusal::invalid("This has to be asked by the window.")),
    }
}

fn engines(app: &App) -> Result<Vec<EngineView>, Refusal> {
    let all = app.store.mac_engines()?.into_iter().map(|row| {
        let engine = app.own.engine(&row);
        let look = engine.map(|engine| engine.look(&row, &app.asked.stop));
        let look = look.unwrap_or_default();
        EngineView {
            id: row.id,
            kind: row.kind,
            name: row.name,
            is_there: look.is_there,
            version: look.version,
            is_ours: engine.is_some_and(|engine| engine.ours().is_some()),
        }
    });
    Ok(all.collect())
}

fn models(app: &App) -> Result<MacModels, Refusal> {
    let store = &app.store;
    let all = store
        .mac_models()?
        .into_iter()
        .map(|model| view(app, model));
    let at_once = at_once(store)?;
    Ok(MacModels {
        memory: (app.settings.memory)(),
        at_once: u32::try_from(at_once).unwrap_or(u32::MAX),
        models: all.collect(),
        tokens: store.own_tokens(DAYS)?,
    })
}

fn view(app: &App, model: MacModel) -> MacModelView {
    let engine = app.own.engine(&model.engine);
    let ours = engine.and_then(|engine| engine.ours());
    let run = app.own.runs.of(model.id);
    let needs_restart = run.as_ref().is_some_and(|run| {
        run.is_up() && (&run.with.0, &run.with.1) != (&model.start, &model.helper)
    });
    let state = run.map_or(MacState::NotRunning, |run| {
        let doing = |status: &Value| ours.map(|ours| ours.doing(status)).unwrap_or_default();
        state(&run, ours.map_or("/", |ours| ours.status()), doing)
    });
    let can = engine.map(|engine| app.own.can(&**engine, &model));
    MacModelView {
        id: model.id,
        engine: model.engine.id,
        from: match &model.model {
            ModelAt::Folder(path) | ModelAt::File(path) => short_name(path),
            ModelAt::Hub(name) | ModelAt::Named(name) => name.clone(),
        },
        quicker_by: model.helper.as_deref().map(short_name),
        size: engine.and_then(|engine| engine.size(&model)),
        state,
        runs: engine.map_or(nonlinear_wire::RunsWhere::ThisMac, |one| one.runs(&model)),
        line: engine.map_or_else(|| NO_ENGINE.into(), |one| line_of(&**one, &model)),
        can_start: ours.map(|ours| ours.can_start()).unwrap_or_default(),
        opened: engine.map(|one| opened(&**one, &model)).unwrap_or_default(),
        needs_restart,
        last_start_secs: model.last_start_secs,
        chats: app.own.chats_with(model.id),
        can_chat: can.map_or(Some(false), |can| can.can_chat()),
        crew_in: can.map(|can| can.crew_in()).unwrap_or_default(),
        is_away: model.is_away,
        start: model.start,
        name: model.name,
    }
}

fn state(run: &Run, status: &str, doing: impl Fn(&Value) -> Doing) -> MacState {
    let since = run.since;
    match run.is() {
        Is::Ended => MacState::NotRunning,
        Is::Failed { says, lines } => MacState::Failed { says, lines },
        _ if !run.is_up() => MacState::NotRunning,
        Is::Starting => MacState::Starting { since },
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
