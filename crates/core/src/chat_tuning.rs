//! How a model is set: in one chat, and what a new chat with it begins with.
//!
//! Which settings a model has is its program's business. Here they are names and values,
//! and only three things are looked at: how much it is, that no key is among them, and that
//! no new chat ever begins with a model that works by itself.

use nonlinear_wire::{AiProgram, BY_ITSELF};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::chats::{chosen, model_name, owner_only};
use crate::sizes::TUNING;
use crate::{ChatPlace, CoreError, Ctx, NewChat, Store, Tuning};

/// What a setting is called that would hold a key, by its letters: all of its name,
const KEYS: [&str; 3] = ["key", "token", "bearer"];
/// or the end of it. Not "key" or "token" at the end alone: `max_tokens` and
/// `prompt_cache_key` are settings as any other.
const KEYS_AT_THE_END: [&str; 14] = [
    "apikey",
    "secretkey",
    "privatekey",
    "accesskey",
    "apitoken",
    "authtoken",
    "accesstoken",
    "refreshtoken",
    "sessiontoken",
    "bearertoken",
    "password",
    "passwd",
    "secret",
    "authorization",
];

impl Store {
    /// Says how a new chat with this model begins from now on. Chats that are there stay as
    /// they are. Owner only.
    ///
    /// For a model on an account it counts for every account of that program. For a model
    /// of this Mac it is kept with that model.
    pub fn set_tuning_usual(
        &self,
        ctx: &Ctx,
        place: &ChatPlace,
        model: &str,
        tuning: &Tuning,
    ) -> Result<(), CoreError> {
        self.set_usual(ctx, &(place, model, tuning), Ok((place, model)), tuning)
    }

    /// Keep the number and settings the window sent, even if the list changes.
    pub fn set_tuning_usual_from_list(
        &self,
        ctx: &Ctx,
        choice: u32,
        new: Option<&NewChat>,
        tuning: &Tuning,
    ) -> Result<(), CoreError> {
        self.set_usual(ctx, &(choice, tuning), chosen(new), tuning)
    }

    fn set_usual(
        &self,
        ctx: &Ctx,
        input: &impl serde::Serialize,
        selected: Result<(&ChatPlace, &str), CoreError>,
        tuning: &Tuning,
    ) -> Result<(), CoreError> {
        owner_only(ctx)?;
        let checked = selected.and_then(|(place, name)| {
            let model = model_name(name)?;
            never_by_itself(tuning)?;
            Ok((place, model, as_text(tuning)?))
        });
        self.write(ctx, "set_tuning_usual", input, |tx| {
            let (place, model, text) = checked?;
            if usual_of(tx.conn, place, &model)? == *tuning {
                return Ok(());
            }
            let about = match place {
                ChatPlace::Brought {} => return Err(crate::chats::read_only()),
                place @ (ChatPlace::Account { .. } | ChatPlace::Key { .. }) => {
                    tx.conn.execute(
                        "INSERT INTO tuning_usual(program, model, tuning, updated_at)
                         VALUES(?1, ?2, ?3, ?4)
                         ON CONFLICT(program, model) DO UPDATE SET tuning = excluded.tuning,
                             updated_at = excluded.updated_at",
                        params![tuning_name(place), model, text, tx.now],
                    )?;
                    json!({ "program": tuning_name(place) })
                }
                ChatPlace::Mac { model } => {
                    let sql = "UPDATE mac_models SET usual = ?1 WHERE id = ?2";
                    tx.conn.execute(sql, params![text, model])?;
                    json!({ "mac_model": model })
                }
            };
            // Which model it is stays out: a name can be anything.
            tx.event("tuning.usual", None, Value::Null, about)
        })
    }

    /// How a new chat with this model begins.
    pub fn tuning_usual(&self, place: &ChatPlace, model: &str) -> Result<Tuning, CoreError> {
        let model = model_name(model)?;
        self.read(|conn| usual_of(conn, place, &model))
    }
}

pub(crate) fn tuning_name(place: &ChatPlace) -> String {
    match place {
        ChatPlace::Key { id } => format!("key:{id}"),
        ChatPlace::Account { program, .. } => program_name(*program),
        ChatPlace::Mac { .. } | ChatPlace::Brought {} => unreachable!(),
    }
}

/// How a program is written down.
pub(crate) fn program_name(program: AiProgram) -> String {
    match json!(program) {
        Value::String(name) => name,
        other => other.to_string(),
    }
}

/// The settings as they are kept, refused if they are too much or one of them is called
/// like a key, however deep inside it is.
pub(crate) fn as_text(tuning: &Tuning) -> Result<String, CoreError> {
    let text = serde_json::to_string(tuning)?;
    if text.len() > TUNING {
        return Err(CoreError::Invalid(
            "Chat settings can use up to 20,000 bytes. Remove some settings and try again.".into(),
        ));
    }
    let mut all = tuning.0.iter();
    if all.any(|(name, value)| is_called_like_a_key(name) || has_a_key(value)) {
        return Err(CoreError::Invalid(
            "Nonlinear never stores keys, tokens or passwords in model settings.".into(),
        ));
    }
    Ok(text)
}

/// Whether a setting would hold a key, by what it is called. It is a guard against a
/// mistake, and no more: a key under another name is not seen.
fn is_called_like_a_key(name: &str) -> bool {
    let name = letters(name);
    KEYS.contains(&&*name) || KEYS_AT_THE_END.iter().any(|end| name.ends_with(end))
}

/// Whether a value has a setting anywhere inside it that is called like a key.
fn has_a_key(value: &Value) -> bool {
    match value {
        Value::Array(all) => all.iter().any(has_a_key),
        Value::Object(all) => {
            let mut all = all.iter();
            all.any(|(name, value)| is_called_like_a_key(name) || has_a_key(value))
        }
        _ => false,
    }
}

/// Settings as they were kept. What can't be read counts as none.
pub(crate) fn from_text(text: &str) -> Tuning {
    serde_json::from_str(text).unwrap_or_default()
}

/// How a new chat with a model begins. A setting that lets it work by itself is never
/// among them, however it got there.
pub(crate) fn usual_of(
    conn: &Connection,
    place: &ChatPlace,
    model: &str,
) -> Result<Tuning, CoreError> {
    let kept: Option<String> = match place {
        ChatPlace::Brought {} => return Err(crate::chats::read_only()),
        ChatPlace::Account { .. } | ChatPlace::Key { .. } => conn
            .query_row(
                "SELECT tuning FROM tuning_usual WHERE program = ?1 AND model = ?2",
                params![tuning_name(place), model],
                |r| r.get(0),
            )
            .optional()?,
        ChatPlace::Mac { model } => {
            let sql = "SELECT usual FROM mac_models WHERE id = ?1 AND trashed_at IS NULL";
            let usual = conn.query_row(sql, [model], |r| r.get(0)).optional()?;
            Some(usual.ok_or_else(|| {
                CoreError::NotFound(format!("There is no model number {model} on this Mac."))
            })?)
        }
    };
    let mut usual = kept.as_deref().map(from_text).unwrap_or_default();
    usual
        .0
        .retain(|name, value| !is_by_itself(name) && !says_by_itself(value));
    Ok(usual)
}

/// Refuses settings that let a model work by itself.
pub(crate) fn never_by_itself(tuning: &Tuning) -> Result<(), CoreError> {
    let mut all = tuning.0.iter();
    if all.any(|(name, value)| is_by_itself(name) || says_by_itself(value)) {
        return Err(CoreError::Invalid(
            "A model never works by itself in a new chat. That is chosen for one chat, in the \
             chat itself."
                .into(),
        ));
    }
    Ok(())
}

/// The one setting that a line in the list of reviewers changes, as a new chat takes it.
pub(crate) fn of_effort(effort: &nonlinear_wire::ReviewEffort) -> Tuning {
    Tuning([(effort.setting.clone(), json!(effort.value))].into())
}

pub(crate) fn fits_effort(effort: &nonlinear_wire::ReviewEffort) -> bool {
    let tuning = of_effort(effort);
    let all = [&effort.setting, &effort.value, &effort.label];
    matches!(effort.setting.as_str(), "effort" | "reasoning_effort")
        && all.iter().all(|text| !text.trim().is_empty())
        && effort.label.len() <= crate::sizes::NAME
        && never_by_itself(&tuning).is_ok()
        && as_text(&tuning).is_ok()
}

/// The letters of a name, small, so that it is the same however it is written.
fn letters(name: &str) -> String {
    let letters = name.chars().filter(|c| c.is_alphanumeric());
    letters.flat_map(char::to_lowercase).collect()
}

fn is_by_itself(text: &str) -> bool {
    letters(text) == letters(BY_ITSELF)
}

/// Whether a value is that word, or has it anywhere in it as a name or a value.
fn says_by_itself(value: &Value) -> bool {
    match value {
        Value::String(text) => is_by_itself(text),
        Value::Array(all) => all.iter().any(says_by_itself),
        Value::Object(all) => {
            let mut all = all.iter();
            all.any(|(name, value)| is_by_itself(name) || says_by_itself(value))
        }
        _ => false,
    }
}
