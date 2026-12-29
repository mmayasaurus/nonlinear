//! What the agents call the owner.
//!
//! It is the owner's own line in the crew, so it goes by the rules for a crew member's name,
//! and no two of them are the same. Everything that says who did something still says `owner`:
//! that is how the owner is told apart from the crew, and no name can stand in for it. The
//! name is said beside it, to whoever asks who they are, and in the brief of an issue.

use nonlinear_wire::{as_seen, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::crew::clean_name;
use crate::store::newest_event;
use crate::undo::Event;
use crate::undo_rules::events_of_step;
use crate::views::shown;
use crate::{Actor, ChangedSince, CoreError, Ctx, Field, Ms, Store, Tx};

/// Where it is kept, as JSON: a text, or `null` for none.
const KEY: &str = "owner.name";

impl Store {
    /// Says what the agents call the owner, or with nothing that they have no name for them.
    /// Gives back the numbers of the events that can be taken back, none if it was so
    /// already. Owner only.
    ///
    /// `from` is the name that was shown when this one was written. If it is another one by
    /// now, nothing is saved. Without it nobody looks.
    pub fn call_owner(
        &self,
        ctx: &Ctx,
        name: Option<&str>,
        from: Option<Option<&str>>,
    ) -> Result<Vec<i64>, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner says what they are called. Leave a comment if you need a name \
                 for them."
                    .into(),
            ));
        }
        let cleaned = name.map(clean_name).transpose();
        // "They had none" and "nobody looks" are two requests, and would both be `null`.
        let asked = match from {
            Some(from) => json!([name, from]),
            None => json!([name]),
        };
        // As it is kept: without the spaces around it.
        let from = from.map(|from| from.map(str::trim));
        self.write(ctx, "call_owner", &asked, |tx| {
            let name = cleaned?;
            let now = owner_name(tx.conn)?;
            if now != name && from.is_some_and(|from| from != now.as_deref()) {
                return Err(CoreError::Changed {
                    what: "the owner".into(),
                    field: Field::Name,
                    now: json!(now),
                    asked: None,
                });
            }
            let since = newest_event(tx.conn)?;
            set(tx, name.as_deref())?;
            events_of_step(tx.conn, since)
        })
    }

    /// What the agents call the owner, if anything.
    pub fn owner_name(&self) -> Result<Option<String>, CoreError> {
        self.read(owner_name)
    }
}

/// What the agents call the owner, if anything.
pub(crate) fn owner_name(conn: &Connection) -> Result<Option<String>, CoreError> {
    let sql = "SELECT value FROM settings WHERE key = ?1";
    let kept: Option<String> = conn.query_row(sql, [KEY], |r| r.get(0)).optional()?;
    Ok(match kept {
        Some(kept) => serde_json::from_str(&kept)?,
        None => None,
    })
}

/// Refuses a name for a crew member that is the owner's, so that nobody passes for them.
pub(crate) fn not_the_owners(conn: &Connection, name: &str) -> Result<(), CoreError> {
    let Some(owners) = owner_name(conn)? else {
        return Ok(());
    };
    if name_key(&owners) != name_key(name) {
        return Ok(());
    }
    let mut message = format!("The name \"{name}\" is what your agents call you. Choose another.");
    if as_seen(&owners) != as_seen(name) {
        message.push_str(" Capital letters don't make a name different.");
    }
    Err(CoreError::Invalid(message))
}

/// Refuses a name for the owner that somebody of the crew has, also somebody who is retired:
/// they keep their names.
fn not_of_the_crew(conn: &Connection, name: &str) -> Result<(), CoreError> {
    let sql = "SELECT name, trashed_at IS NOT NULL FROM crew WHERE name_key = ?1";
    let holder: Option<(String, bool)> = conn
        .query_row(sql, [name_key(name)], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let Some((held, retired)) = holder else {
        return Ok(());
    };
    let mut message = format!("The name \"{name}\" is already used by \"{held}\"");
    message.push_str(if retired { ", who is retired." } else { "." });
    if as_seen(&held) != as_seen(name) {
        message.push_str(" Capital letters don't make a name different.");
    }
    Err(CoreError::Invalid(message))
}

/// Keeps the name, which is clean by now, and says so in the history. Nothing if it is so
/// already.
fn set(tx: &Tx, name: Option<&str>) -> Result<(), CoreError> {
    let before = owner_name(tx.conn)?;
    if before.as_deref() == name {
        return Ok(());
    }
    if let Some(name) = name {
        not_of_the_crew(tx.conn, name)?;
    }
    tx.conn.execute(
        "INSERT INTO settings(key, value) VALUES(?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![KEY, json!(name).to_string()],
    )?;
    tx.event(
        "owner.name",
        None,
        json!({ "name": before }),
        json!({ "name": name }),
    )
}

/// Takes back what an event did to the name, and says what is so again. If it is another one
/// by now than that event left, also what whoever takes it back has to see first.
pub(crate) fn called_again(
    tx: &Tx,
    event: &Event,
    last: i64,
) -> Result<(String, Option<ChangedSince>), CoreError> {
    let name = |side: &Value| side["name"].as_str().map(str::to_owned);
    let (was, left) = (name(&event.before), name(&event.after));
    let now = owner_name(tx.conn)?;
    let since = if now == left || now == was {
        None
    } else {
        let sql = "SELECT actor, at FROM events WHERE kind = 'owner.name' AND id > ?1 AND id <= ?2
                   ORDER BY id DESC LIMIT 1";
        let by: Option<(String, Ms)> = tx
            .conn
            .query_row(sql, [event.id, last], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        let (by, at) = by.unzip();
        Some(ChangedSince {
            what: "the owner".into(),
            field: Some(Field::Name),
            called: Field::Name.called().into(),
            now,
            back: was.clone(),
            by: by.map(|by| shown(tx.conn, by)).transpose()?,
            at,
            also: None,
        })
    };
    set(tx, was.as_deref())?;
    let so = match was {
        Some(name) => format!("Your agents call you \"{name}\" again."),
        None => "Your agents have no name for you again.".into(),
    };
    Ok((so, since))
}
