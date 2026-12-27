//! What the owner chose in the window, such as what a list shows, and what they have
//! written there but not sent yet.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::sizes::{ATTACH, PREF, PREF_KEY, WHOLE, at_most, at_once};
use crate::{Actor, CoreError, Ctx, DraftView, Store};

/// What the name of a draft begins with.
const DRAFT: &str = "draft.";
/// The names of all drafts and nothing else, in a way that finds them by the index: `/` is
/// the sign that comes after `.`.
const DRAFTS: &str = "key >= 'draft.' AND key < 'draft/'";

impl Store {
    /// Keeps what the owner chose, or a draft of theirs. `null` is nothing, so it takes away
    /// what was there. Owner only.
    pub fn set_pref(&self, ctx: &Ctx, key: &str, value: Value) -> Result<(), CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change how the window looks and works.".into(),
            ));
        }
        let text = value.to_string();
        let fits = fits(key, &value, &text);
        self.write(ctx, "set_pref", &(key, &value), |tx| {
            fits?;
            let there = pref(tx.conn, key)?;
            if there.as_ref().unwrap_or(&Value::Null) == &value {
                return Ok(());
            }
            if value.is_null() {
                tx.conn.execute("DELETE FROM prefs WHERE key = ?1", [key])?;
            } else {
                tx.conn.execute(
                    "INSERT INTO prefs(key, value, updated_at) VALUES(?1, ?2, ?3)
                     ON CONFLICT(key) DO UPDATE SET value = excluded.value,
                         updated_at = excluded.updated_at",
                    params![key, text, tx.now],
                )?;
            }
            // Only which one. A text that somebody is writing is saved again and again,
            // and the history would keep every one of them for good.
            let kind = if key.starts_with(DRAFT) {
                "draft.set"
            } else {
                "pref.set"
            };
            tx.event(kind, None, Value::Null, json!({ "pref": key }))
        })
    }

    /// One of the things that the owner chose, if they did.
    pub fn pref(&self, key: &str) -> Result<Option<Value>, CoreError> {
        self.read(|conn| pref(conn, key))
    }

    /// What the owner has begun to write and not sent, the one that was saved last first.
    pub fn drafts(&self) -> Result<Vec<DraftView>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(&format!(
                "SELECT key, value, updated_at FROM prefs WHERE {DRAFTS}
                 ORDER BY updated_at DESC, key"
            ))?;
            let mut rows = statement.query([])?;
            let mut drafts = Vec::new();
            while let Some(row) = rows.next()? {
                drafts.push(DraftView {
                    key: row.get(0)?,
                    value: serde_json::from_str(&row.get::<_, String>(1)?)?,
                    at: row.get(2)?,
                });
            }
            Ok(drafts)
        })
    }

    /// The drafts with these names, as many of them as there are. What isn't a draft doesn't
    /// come from here, whatever it is called.
    pub fn drafts_named(&self, keys: &[String]) -> Result<Vec<DraftView>, CoreError> {
        at_once(keys.len(), "drafts")?;
        let keys = serde_json::to_string(keys)?;
        self.read(|conn| {
            let mut statement = conn.prepare(&format!(
                "SELECT key, value, updated_at FROM prefs
                 WHERE {DRAFTS} AND key IN (SELECT value FROM json_each(?1))
                 ORDER BY updated_at DESC, key"
            ))?;
            let mut rows = statement.query([&keys])?;
            let mut drafts = Vec::new();
            while let Some(row) = rows.next()? {
                drafts.push(DraftView {
                    key: row.get(0)?,
                    value: serde_json::from_str(&row.get::<_, String>(1)?)?,
                    at: row.get(2)?,
                });
            }
            Ok(drafts)
        })
    }
}

fn pref(conn: &Connection, key: &str) -> Result<Option<Value>, CoreError> {
    let sql = "SELECT value FROM prefs WHERE key = ?1";
    let text: Option<String> = conn.query_row(sql, [key], |r| r.get(0)).optional()?;
    Ok(text.as_deref().map(serde_json::from_str).transpose()?)
}

fn fits(key: &str, value: &Value, text: &str) -> Result<(), CoreError> {
    let refuse = |why: String| Err(CoreError::Invalid(why));
    if key.trim().is_empty() {
        return refuse("What is chosen needs a name to be kept under.".into());
    }
    if key.len() > PREF_KEY {
        return refuse(format!(
            "The name that something is kept under can be {PREF_KEY} bytes at most."
        ));
    }
    // A draft can be as long as what it is a draft of, and so can what stood there before.
    if key.starts_with(DRAFT) {
        return each_text(value, &|text| {
            at_most(WHOLE, text, "What you began to write", ATTACH)
        });
    }
    if text.len() > PREF {
        return refuse(format!(
            "What is kept under one name can be {} KB at most. Make it shorter.",
            PREF / 1024
        ));
    }
    Ok(())
}

/// Looks at every text in a value, however deep it is in there.
fn each_text(
    value: &Value,
    fits: &impl Fn(&str) -> Result<(), CoreError>,
) -> Result<(), CoreError> {
    match value {
        Value::String(text) => fits(text),
        Value::Array(all) => all.iter().try_for_each(|one| each_text(one, fits)),
        Value::Object(all) => all.values().try_for_each(|one| each_text(one, fits)),
        Value::Null | Value::Bool(_) | Value::Number(_) => Ok(()),
    }
}

/// All but the drafts, which have a list of their own.
pub(crate) fn all_prefs(conn: &Connection) -> Result<BTreeMap<String, Value>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT key, value FROM prefs WHERE NOT ({DRAFTS})"
    ))?;
    let mut rows = statement.query([])?;
    let mut prefs = BTreeMap::new();
    while let Some(row) = rows.next()? {
        prefs.insert(
            row.get(0)?,
            serde_json::from_str(&row.get::<_, String>(1)?)?,
        );
    }
    Ok(prefs)
}
