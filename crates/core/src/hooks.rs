//! When the owner had hooks put into the settings of an agent program, and when one of them
//! last spoke. The files themselves are the server's: see `hooks.rs` there.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::{Actor, CoreError, Ctx, Ms, Store};

/// Since when they are there.
const ADDED: &str = "hooks";
/// When one last spoke.
const SIGNS: &str = "hook_signs";

impl Store {
    /// Since when there are hooks in each place, by what the server calls the
    /// place. One where somebody put them in by hand isn't in here.
    pub fn hooks_added(&self) -> Result<BTreeMap<String, Ms>, CoreError> {
        self.read(|conn| kept(conn, ADDED))
    }

    /// When a hook last said something out of the settings of each place.
    pub fn hook_signs(&self) -> Result<BTreeMap<String, Ms>, CoreError> {
        self.read(|conn| kept(conn, SIGNS))
    }

    /// Notes that a hook in this place has just spoken. It is a time at which something was
    /// heard, so the history has no line about it.
    pub fn note_hook_sign(&self, place: &str) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let mut all = kept(tx.conn, SIGNS)?;
            all.insert(place.into(), tx.now);
            keep(tx.conn, SIGNS, &all)
        })
    }

    /// Notes that hooks were put into a place just now, or taken away. `name` is what the
    /// history calls the place. Owner only.
    pub fn note_hooks(
        &self,
        ctx: &Ctx,
        place: &str,
        name: &str,
        added: bool,
    ) -> Result<(), CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change the settings of an AI program.".into(),
            ));
        }
        self.write(ctx, "note_hooks", &(place, added), |tx| {
            let mut all = kept(tx.conn, ADDED)?;
            match added {
                true => all.insert(place.into(), tx.now),
                false => all.remove(place),
            };
            keep(tx.conn, ADDED, &all)?;
            let place = json!({ "place": name });
            match added {
                true => tx.event("hooks.add", None, Value::Null, place),
                false => tx.event("hooks.take_away", None, place, Value::Null),
            }
        })
    }
}

fn keep(conn: &Connection, setting: &str, all: &BTreeMap<String, Ms>) -> Result<(), CoreError> {
    conn.execute(
        "INSERT INTO settings(key, value) VALUES(?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![setting, serde_json::to_string(all)?],
    )?;
    Ok(())
}

fn kept(conn: &Connection, setting: &str) -> Result<BTreeMap<String, Ms>, CoreError> {
    let kept: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [setting],
            |r| r.get(0),
        )
        .optional()?;
    Ok(kept
        .map(|kept| serde_json::from_str(&kept))
        .transpose()?
        .unwrap_or_default())
}
