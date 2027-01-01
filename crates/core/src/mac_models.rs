//! The owner's own models: which there are, what runs each, how it is started, and what it
//! used. Whether one runs is only known to the server.
//!
//! The history has the number of a model and never its name or where it is. What was opened
//! for one stands there in words of Nonlinear's own.

use std::path::{Path, PathBuf};

use jiff::tz::TimeZone;
use nonlinear_wire::ChatOp;
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::chat_tuning::{as_text, from_text};
use crate::days::day_of;
use crate::issues::one_line;
use crate::sizes::{MODEL, NAME, PATH, SHORTER, at_most};
use crate::{Actor, CoreError, Ctx, EngineKind, OwnTokens, OwnUse, Store, Tuning, Tx};

/// A program that runs models.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MacEngine {
    pub id: i64,
    pub kind: EngineKind,
    pub name: String,
    /// Where the owner said that it is, or answers. Nothing: where it usually is.
    pub address: Option<String>,
    pub listens: Option<String>,
}

/// Where a model is. A folder or a file comes from the Mac's own window only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub enum ModelAt {
    Folder(PathBuf),
    File(PathBuf),
    /// The name that it has where such models are fetched from.
    Hub(String),
    /// What an engine that runs already calls it.
    Named(String),
}

/// One of the owner's own models. It has paths, so it is for the server only: a page gets a
/// `MacModelView`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MacModel {
    pub id: i64,
    pub engine: MacEngine,
    pub name: String,
    pub model: ModelAt,
    /// A second model that makes it quicker.
    pub helper: Option<PathBuf>,
    /// The GGUF that lets llama.cpp read pictures.
    pub projector: Option<PathBuf>,
    pub start: Tuning,
    pub usual: Tuning,
    pub last_start_secs: Option<u32>,
    pub is_away: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct NewMacModel {
    pub engine: i64,
    pub name: String,
    pub model: ModelAt,
    pub helper: Option<PathBuf>,
    pub start: Tuning,
    /// What `start` opens, in words such as "may use the internet". The owner has said yes to
    /// it in the Mac's own window. That isn't looked at here.
    pub opens: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub enum MacModelChange {
    Name(String),
    /// `opens`: as in `NewMacModel`, only what is new.
    Start {
        start: Tuning,
        // These are made from the previous settings. A repeat has the same request
        // even though by then the owner has allowed what it opens.
        #[serde(skip)]
        opens: Vec<String>,
    },
    Helper(Option<PathBuf>),
    Projector(Option<PathBuf>),
    Away(bool),
}

const SHOWN: &str = "SELECT m.id, m.name, m.folder, m.file, m.hub, m.their_name, m.helper, m.start,
        m.usual, m.last_start_secs, m.trashed_at IS NOT NULL, e.id, e.kind, e.name, e.address, e.listens, m.projector
    FROM mac_models m JOIN mac_engines e ON e.id = m.engine WHERE m.emptied_at IS NULL";

impl Store {
    /// The programs that run models, but for those that the owner took off the list.
    pub fn mac_engines(&self) -> Result<Vec<MacEngine>, CoreError> {
        self.read(|conn| {
            let sql = "SELECT id, kind, name, address, listens FROM mac_engines
                       WHERE gone_at IS NULL ORDER BY id";
            let mut statement = conn.prepare(sql)?;
            let rows = statement.query_map([], |r| engine_of(r, 0))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// All of the owner's own models, also those that were put away, in the order in which
    /// they were added.
    pub fn mac_models(&self) -> Result<Vec<MacModel>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(&format!("{SHOWN} ORDER BY m.id"))?;
            let rows = statement.query_map([], model_of)?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    pub fn mac_model(&self, id: i64) -> Result<MacModel, CoreError> {
        self.read(|conn| one(conn, id))
    }

    /// A pick is forgotten when the server ends. Check a repeat against what the
    /// window sent, before looking for the files or the engine that it meant.
    pub fn mac_model_reply(&self, ctx: &Ctx, op: &ChatOp) -> Result<Value, CoreError> {
        owner_only(ctx)?;
        let kind = match op {
            ChatOp::MacAdd { .. } if self.has_answered_as(ctx, "mac_engine_at")? => "mac_engine_at",
            ChatOp::MacAdd { .. } => "mac_model_add",
            _ => "mac_model_change",
        };
        self.write(ctx, kind, op, |_| {
            Err(CoreError::Invalid(
                "There is no saved answer. Try again.".into(),
            ))
        })
    }

    /// Adding the launcher again (also from another window) uses its existing row.
    pub fn mac_llama(&self, ctx: &Ctx) -> Result<i64, CoreError> {
        owner_only(ctx)?;
        self.write(ctx, "mac_llama", &(), |tx| {
            let kind = word(&EngineKind::LlamaCpp)?;
            let existing = tx.conn.query_row(
                "SELECT id FROM mac_engines WHERE kind = ?1 AND gone_at IS NULL",
                [&kind], |row| row.get(0),
            ).optional()?;
            if let Some(id) = existing { return Ok(id); }
            let (id, name): (i64, String) = tx.conn.query_row(
                "INSERT INTO mac_engines(kind, name, added_at) VALUES(?1, 'llama.cpp', ?2) RETURNING id, name",
                params![kind, tx.now], |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            tx.event("mac_engine.change", None, Value::Null, json!({"engine":name}))?;
            Ok(id)
        })
    }

    /// The identity came from the Mac. Only a temporary pick number came from the page.
    pub fn mac_running(
        &self,
        ctx: &Ctx,
        input: &ChatOp,
        row: &MacEngine,
        model: &str,
        reconnect: Option<(i64, i64)>,
    ) -> Result<i64, CoreError> {
        owner_only(ctx)?;
        self.write(ctx, "mac_model_add", input, |tx| {
            let kind = word(&row.kind)?;
            let program = name_of(&row.name)?;
            places(&ModelAt::Named(model.into()))?;
            let sql = "SELECT id FROM mac_engines
                       WHERE kind=?1 AND address=?2 AND listens=?3 AND gone_at IS NULL";
            let found: Option<i64> = tx
                .conn
                .query_row(sql, params![kind, row.address, row.listens], |r| r.get(0))
                .optional()?;
            let engine = if let Some(id) = found {
                id
            } else {
                tx.conn.execute(
                    "INSERT INTO mac_engines(kind, name, address, listens, added_at)
                     VALUES(?1, ?2, ?3, ?4, ?5)",
                    params![kind, program, row.address, row.listens, tx.now],
                )?;
                tx.conn.last_insert_rowid()
            };
            // A press on Reconnect only changes this model. Other models and
            // their chats keep using the identity the owner chose for them.
            if let Some((id, previous)) = reconnect {
                let old = one(tx.conn, id)?;
                if old.is_away
                    || old.engine.id != previous
                    || old.engine.kind != row.kind
                    || old.engine.address != row.address
                    || old.model != ModelAt::Named(model.into())
                {
                    return Err(CoreError::Invalid(
                        "This model changed. Look at the models again before reconnecting.".into(),
                    ));
                }
                tx.conn
                    .execute("UPDATE mac_models SET engine=?1 WHERE id=?2", (engine, id))?;
                tx.conn.execute(
                    "UPDATE mac_engines SET gone_at=?1 WHERE id=?2 AND NOT EXISTS
                     (SELECT 1 FROM mac_models WHERE engine=?2 AND emptied_at IS NULL)",
                    (tx.now, previous),
                )?;
                said_of(tx, "mac_model.change", id)?;
                return Ok(id);
            }
            let sql = "SELECT id FROM mac_models WHERE engine=?1 AND their_name=?2
                       AND emptied_at IS NULL AND trashed_at IS NULL";
            if let Some(id) = tx
                .conn
                .query_row(sql, params![engine, model], |r| r.get(0))
                .optional()?
            {
                return Ok(id);
            }
            let name = name_of(&model.trim().chars().take(NAME).collect::<String>())?;
            tx.conn.execute(
                "INSERT INTO mac_models(engine, name, their_name, added_at) VALUES(?1, ?2, ?3, ?4)",
                params![engine, name, model, tx.now],
            )?;
            let id = tx.conn.last_insert_rowid();
            said_of(tx, "mac_model.add", id)?;
            Ok(id)
        })
    }

    /// Adds a model, and gives back its number. Owner only, as every change here.
    pub fn mac_model_add(&self, ctx: &Ctx, new: &NewMacModel) -> Result<i64, CoreError> {
        self.mac_model_add_as(ctx, new, new)
    }

    pub fn mac_model_add_as(
        &self,
        ctx: &Ctx,
        input: &impl Serialize,
        new: &NewMacModel,
    ) -> Result<i64, CoreError> {
        owner_only(ctx)?;
        let checked = (|| {
            Ok::<_, CoreError>((
                name_of(&new.name)?,
                places(&new.model)?,
                new.helper.as_deref().map(path_text).transpose()?,
                as_text(&new.start)?,
            ))
        })();
        self.write(ctx, "mac_model_add", input, |tx| {
            let (name, [folder, file, hub, their_name], helper, start) = checked?;
            engine_there(tx.conn, new.engine)?;
            tx.conn.execute(
                "INSERT INTO mac_models(engine, name, folder, file, hub, their_name, helper, start,
                     added_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    new.engine, name, folder, file, hub, their_name, helper, start, tx.now
                ],
            )?;
            let id = tx.conn.last_insert_rowid();
            said_of(tx, "mac_model.add", id)?;
            opened(tx, id, &new.opens)?;
            Ok(id)
        })
    }

    /// Only a new change may stop a running model. A saved reply stays the same.
    pub fn mac_model_change(
        &self,
        ctx: &Ctx,
        id: i64,
        change: &MacModelChange,
    ) -> Result<bool, CoreError> {
        self.mac_model_change_as(ctx, &(id, change), id, change)
    }

    pub fn mac_model_change_as(
        &self,
        ctx: &Ctx,
        input: &impl Serialize,
        id: i64,
        change: &MacModelChange,
    ) -> Result<bool, CoreError> {
        owner_only(ctx)?;
        let mut changed = false;
        self.write(ctx, "mac_model_change", input, |tx| {
            let was = one(tx.conn, id)?;
            let mut set = |column: &str, value: &dyn rusqlite::ToSql| {
                let sql = format!("UPDATE mac_models SET {column} = ?1 WHERE id = ?2");
                changed = true;
                tx.conn.execute(&sql, params![value, id])
            };
            match change {
                MacModelChange::Name(name) => {
                    let name = name_of(name)?;
                    if was.name == name {
                        return Ok(());
                    }
                    set("name", &name)?;
                }
                MacModelChange::Start { start, opens } => {
                    let text = as_text(start)?;
                    if was.start == *start {
                        return Ok(());
                    }
                    set("start", &text)?;
                    said_of(tx, "mac_model.change", id)?;
                    return opened(tx, id, opens);
                }
                MacModelChange::Helper(helper) => {
                    if was.helper == *helper {
                        return Ok(());
                    }
                    set("helper", &helper.as_deref().map(path_text).transpose()?)?;
                }
                MacModelChange::Projector(path) => {
                    if was.engine.kind != EngineKind::LlamaCpp {
                        return Err(CoreError::Invalid(
                            "Choose a llama.cpp model for this picture file.".into(),
                        ));
                    }
                    if was.projector == *path {
                        return Ok(());
                    }
                    set("projector", &path.as_deref().map(path_text).transpose()?)?;
                }
                MacModelChange::Away(away) => {
                    if was.is_away == *away {
                        return Ok(());
                    }
                    set("trashed_at", &away.then_some(tx.now))?;
                    let kind = if *away {
                        "mac_model.away"
                    } else {
                        "mac_model.back"
                    };
                    return said_of(tx, kind, id);
                }
            }
            said_of(tx, "mac_model.change", id)
        })?;
        Ok(changed)
    }

    /// Notes where the owner said that a program is. Nothing: where it usually is.
    pub fn mac_engine_at(
        &self,
        ctx: &Ctx,
        engine: i64,
        at: Option<&Path>,
    ) -> Result<bool, CoreError> {
        self.mac_engine_at_as(ctx, &(engine, at), engine, at)
    }

    pub fn mac_engine_at_as(
        &self,
        ctx: &Ctx,
        input: &impl Serialize,
        engine: i64,
        at: Option<&Path>,
    ) -> Result<bool, CoreError> {
        owner_only(ctx)?;
        let checked = at.map(path_text).transpose();
        let mut changed = false;
        self.write(ctx, "mac_engine_at", input, |tx| {
            let at = checked?;
            let was = engine_there(tx.conn, engine)?;
            if was.address == at {
                return Ok(());
            }
            let sql = "UPDATE mac_engines SET address = ?1 WHERE id = ?2";
            tx.conn.execute(sql, params![at, engine])?;
            changed = true;
            // The name is Nonlinear's own for a program that it starts itself.
            let about = json!({ "engine": was.name });
            tx.event("mac_engine.change", None, Value::Null, about)
        })?;
        Ok(changed)
    }

    /// Notes how long a start took. Nothing that anybody decided, so the history has no line.
    pub fn mac_model_started(&self, id: i64, secs: u32) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let sql = "UPDATE mac_models SET last_start_secs = ?1 WHERE id = ?2";
            tx.conn.execute(sql, params![secs, id])?;
            Ok(())
        })
    }

    /// Counts what one answer took. Without a line in the history, as all tokens.
    pub fn own_tokens_add(
        &self,
        model: i64,
        what: OwnUse,
        input: i64,
        output: i64,
    ) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let day = day_of(tx.now, &TimeZone::system())
                .ok_or_else(|| CoreError::Internal("The clock of this Mac is wrong.".into()))?;
            tx.conn.execute(
                "INSERT INTO own_tokens(day, mac_model, what, input, output)
                 VALUES(?1, ?2, ?3, ?4, ?5) ON CONFLICT DO UPDATE SET
                     input = input + excluded.input, output = output + excluded.output",
                params![
                    day.to_string(),
                    model,
                    word(&what)?,
                    input.max(0),
                    output.max(0)
                ],
            )?;
            Ok(())
        })
    }

    /// What the owner's own models used in the last so many days, today among them, the
    /// oldest day first.
    pub fn own_tokens(&self, days: u32) -> Result<Vec<OwnTokens>, CoreError> {
        let from = crate::days::last_days(days, self.now(), &TimeZone::system())
            .and_then(|at| day_of(at, &TimeZone::system()))
            .map(|day| day.to_string())
            .unwrap_or_default();
        self.read(|conn| {
            let sql = "SELECT t.day, t.mac_model, m.engine, t.what, t.input, t.output
                       FROM own_tokens t JOIN mac_models m ON m.id = t.mac_model
                       WHERE t.day >= ?1 ORDER BY t.day, t.mac_model, t.what";
            let mut statement = conn.prepare(sql)?;
            let rows = statement.query_map([from], |r| {
                Ok(OwnTokens {
                    day: r.get(0)?,
                    model: r.get(1)?,
                    engine: r.get(2)?,
                    what: read_word(r, 3)?,
                    input: r.get(4)?,
                    output: r.get(5)?,
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }
}

fn owner_only(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor == Actor::Owner {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Only the owner sets up their own models.".into(),
    ))
}

fn said_of(tx: &Tx, kind: &str, model: i64) -> Result<(), CoreError> {
    tx.event(kind, None, Value::Null, json!({ "mac_model": model }))
}

fn opened(tx: &Tx, model: i64, opens: &[String]) -> Result<(), CoreError> {
    if opens.is_empty() {
        return Ok(());
    }
    let after = json!({ "mac_model": model, "opens": opens.join(", ") });
    tx.event("mac_model.open", None, Value::Null, after)
}

fn name_of(given: &str) -> Result<String, CoreError> {
    let name = given.trim();
    at_most(NAME, name, "The name of a model", SHORTER)?;
    one_line(name, "The name of a model")?;
    if name.is_empty() {
        return Err(CoreError::Invalid("A model needs a name.".into()));
    }
    Ok(name.to_owned())
}

/// A path as it is kept: whole, and one that can be written down.
fn path_text(path: &Path) -> Result<String, CoreError> {
    let text = path.to_str().filter(|_| path.is_absolute());
    let text = text.ok_or_else(|| {
        CoreError::Invalid(
            "Nonlinear can't use a file with this name. Give it a plain name, then choose it again."
                .into(),
        )
    })?;
    at_most(
        PATH,
        text,
        "The path of a model",
        "Move it somewhere nearer.",
    )?;
    Ok(text.to_owned())
}

/// Folder, file, hub and their own name: one of them.
fn places(model: &ModelAt) -> Result<[Option<String>; 4], CoreError> {
    let named = |name: &str| {
        at_most(MODEL, name, "The name of a model", SHORTER)?;
        one_line(name, "The name of a model")?;
        if name.trim().is_empty() {
            return Err(CoreError::Invalid("A model needs a name.".into()));
        }
        Ok(name.to_owned())
    };
    Ok(match model {
        ModelAt::Folder(path) => [Some(path_text(path)?), None, None, None],
        ModelAt::File(path) => [None, Some(path_text(path)?), None, None],
        ModelAt::Hub(name) => [None, None, Some(named(name)?), None],
        ModelAt::Named(name) => [None, None, None, Some(named(name)?)],
    })
}

fn one(conn: &Connection, id: i64) -> Result<MacModel, CoreError> {
    let sql = format!("{SHOWN} AND m.id = ?1");
    let found = conn.query_row(&sql, [id], model_of).optional()?;
    found.ok_or_else(|| CoreError::NotFound(format!("There is no model number {id} on this Mac.")))
}

fn engine_there(conn: &Connection, id: i64) -> Result<MacEngine, CoreError> {
    let sql = "SELECT id, kind, name, address, listens FROM mac_engines WHERE id = ?1 AND gone_at IS NULL";
    let found = conn.query_row(sql, [id], |r| engine_of(r, 0)).optional()?;
    found.ok_or_else(|| CoreError::NotFound(format!("There is no program number {id} for models.")))
}

fn engine_of(row: &Row, at: usize) -> rusqlite::Result<MacEngine> {
    Ok(MacEngine {
        id: row.get(at)?,
        kind: read_word(row, at + 1)?,
        name: row.get(at + 2)?,
        address: row.get(at + 3)?,
        listens: row.get(at + 4)?,
    })
}

fn model_of(row: &Row) -> rusqlite::Result<MacModel> {
    let text = |at: usize| row.get::<_, Option<String>>(at);
    let model = match (text(2)?, text(3)?, text(4)?, text(5)?) {
        (Some(folder), ..) => ModelAt::Folder(folder.into()),
        (_, Some(file), ..) => ModelAt::File(file.into()),
        (_, _, Some(hub), _) => ModelAt::Hub(hub),
        (.., name) => ModelAt::Named(name.unwrap_or_default()),
    };
    Ok(MacModel {
        id: row.get(0)?,
        name: row.get(1)?,
        model,
        helper: text(6)?.map(PathBuf::from),
        projector: text(16)?.map(PathBuf::from),
        start: from_text(&row.get::<_, String>(7)?),
        usual: from_text(&row.get::<_, String>(8)?),
        last_start_secs: row.get(9)?,
        is_away: row.get(10)?,
        engine: engine_of(row, 11)?,
    })
}

/// How one of a few is written down.
fn word(what: &impl Serialize) -> Result<String, CoreError> {
    match serde_json::to_value(what)? {
        Value::String(word) => Ok(word),
        other => Ok(other.to_string()),
    }
}

fn read_word<T: for<'de> Deserialize<'de>>(row: &Row, at: usize) -> rusqlite::Result<T> {
    let word: String = row.get(at)?;
    serde_json::from_value(Value::String(word)).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(at, rusqlite::types::Type::Text, Box::new(error))
    })
}
