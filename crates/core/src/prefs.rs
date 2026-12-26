//! What the owner chose in the window, such as what a list shows, and what they have
//! written there but not sent yet.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::sizes::{PREF, PREF_KEY};
use crate::{Actor, CoreError, Ctx, Store};

impl Store {
    /// Keeps what the owner chose. Owner only.
    pub fn set_pref(&self, ctx: &Ctx, key: &str, value: Value) -> Result<(), CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change how the window looks and works.".into(),
            ));
        }
        let text = value.to_string();
        let fits = fits(key, &text);
        self.write(ctx, "set_pref", &(key, &value), |tx| {
            fits?;
            let there: Option<String> = tx
                .conn
                .query_row("SELECT value FROM prefs WHERE key = ?1", [key], |r| {
                    r.get(0)
                })
                .optional()?;
            let there: Option<Value> = there.as_deref().map(serde_json::from_str).transpose()?;
            if there.as_ref() == Some(&value) {
                return Ok(());
            }
            tx.conn.execute(
                "INSERT INTO prefs(key, value, updated_at) VALUES(?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value,
                     updated_at = excluded.updated_at",
                params![key, text, tx.now],
            )?;
            // Only which one. A text that somebody is writing is saved again and again,
            // and the history would keep every one of them for good.
            tx.event("pref.set", None, Value::Null, json!({ "pref": key }))
        })
    }
}

fn fits(key: &str, text: &str) -> Result<(), CoreError> {
    let refuse = |why: String| Err(CoreError::Invalid(why));
    if key.trim().is_empty() {
        return refuse("What is chosen needs a name to be kept under.".into());
    }
    if key.len() > PREF_KEY {
        return refuse(format!(
            "The name that something is kept under can be {PREF_KEY} bytes at most."
        ));
    }
    if text.len() > PREF {
        return refuse(format!(
            "What is kept under one name can be {} KB at most. Make it shorter.",
            PREF / 1024
        ));
    }
    Ok(())
}

pub(crate) fn all_prefs(conn: &Connection) -> Result<BTreeMap<String, Value>, CoreError> {
    let mut statement = conn.prepare("SELECT key, value FROM prefs")?;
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
