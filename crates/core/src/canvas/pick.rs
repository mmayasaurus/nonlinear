//! The name of a canvas, the design that was picked on it, and where it is linked. All are edits like
//! any other, so the history, undo and "changed since" are those of an edit.
use std::collections::BTreeMap;

use nonlinear_wire::{CanvasLink, CanvasPick, CanvasRow, Field, LinkedTo};
use rusqlite::{Connection, OptionalExtension};
use serde_json::{Value, json};

use super::{links, thing};
use crate::edit_forms::{Diff, object};
use crate::edit_rules::Rule;
use crate::issues::clean_title;
use crate::sizes::{LINE, NAME, at_most};
use crate::things::Thing;
use crate::{Actor, Change, CoreError, Tx, edit::nobody_knows};

pub(crate) fn tidied(field: Field, to: &Value) -> Result<Option<Value>, CoreError> {
    if field == Field::Title {
        return Ok(Some(json!(clean_title(to.as_str().unwrap_or_default())?)));
    }
    if field == Field::Links {
        return Ok(None);
    }
    Ok(object::<CanvasPick>(to).map(|pick| {
        json!(CanvasPick {
            name: pick.name.trim().into(),
            why: pick.why.trim().into(),
            ..pick
        })
    }))
}

pub(crate) fn now(conn: &Connection, canvas: &Thing, field: Field) -> Result<Value, CoreError> {
    match field {
        Field::Title => canvas.column(conn, "title"),
        Field::Picked => match canvas.column(conn, "picked")?.as_str() {
            Some(pick) => Ok(serde_json::from_str(pick)?),
            None => Ok(Value::Null),
        },
        Field::Links => Ok(json!(links::of(conn, canvas.id)?)),
        _ => Err(nobody_knows(canvas, field)),
    }
}

/// A design becomes one issue at a time, as a note does.
pub(crate) fn becomes(tx: &Tx, canvas: i64, design: u32, issue: i64) -> Result<(), CoreError> {
    super::get(tx.conn, tx.ctx.actor, canvas)?;
    let made: Option<i64> = tx
        .conn
        .query_row(
            "SELECT made_issue FROM canvas_things WHERE canvas_id=?1 AND n=?2",
            [canvas, i64::from(design)],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| {
            CoreError::Invalid("That design isn’t on the canvas. Pick another one.".into())
        })?;
    if let Some(there) = crate::access::visible_issue_id(tx.conn, tx.ctx.actor, made)? {
        return Err(CoreError::Invalid(format!(
            "An issue already exists for this design. Add your changes to {there}."
        )));
    }
    tx.conn.execute(
        "UPDATE canvas_things SET made_issue=?1 WHERE canvas_id=?2 AND n=?3",
        [issue, canvas, i64::from(design)],
    )?;
    tx.event(
        "canvas.issue",
        Some(issue),
        Value::Null,
        json!({"canvas":canvas,"thing":design}),
    )
}

pub(crate) fn set(tx: &Tx, canvas: &Thing, rule: &Rule, change: &Change) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    if *field == Field::Links {
        return links::set(tx, canvas, rule, to);
    }
    let before = now(tx.conn, canvas, *field)?;
    if before == *to {
        return Ok(());
    }
    match field {
        Field::Title => canvas.store(tx, "title", to)?,
        _ => {
            if let Some(pick) = object::<CanvasPick>(to) {
                at_most(NAME, &pick.name, "A name", "Use a shorter name.")?;
                at_most(LINE, &pick.why, "A reason", "Use a shorter reason.")?;
                // Taking a change back can lead to a design that was deleted since. The
                // decision still counts then, and says what it was called.
                if tx.call.is_none_or(|call| call.undoes.is_none())
                    && thing(tx.conn, canvas.id, &format!("#{}", pick.thing))?
                        .is_none_or(|one| one.gone)
                {
                    return Err(CoreError::Invalid(
                        "That design isn’t on the canvas anymore. Pick another one.".into(),
                    ));
                }
            }
            canvas.store(tx, "picked", to)?;
        }
    }
    canvas
        .said()
        .field(*field, before, to.clone())
        .save(tx, rule.event)
}

/// Picks and links have events of their own between drawing changes. Stop
/// at the drawing's event, but still only show destinations visible today.
pub(super) fn as_of(
    conn: &Connection,
    actor: Actor,
    row: &mut CanvasRow,
    end: i64,
) -> Result<(), CoreError> {
    row.picked = None;
    let mut links = BTreeMap::new();
    let mut filed = BTreeMap::new();
    let mut query = conn.prepare(
        "SELECT kind,after,issue_id FROM events WHERE id<=?1
         AND kind IN ('canvas.pick','canvas.issue','canvas.filed','canvas.link') AND after ->> 'canvas'=?2 ORDER BY id",
    )?;
    let mut events = query.query((end, row.id))?;
    while let Some(event) = events.next()? {
        let after: Value = serde_json::from_str(&event.get::<_, String>(1)?)?;
        match event.get::<_, String>(0)?.as_str() {
            "canvas.pick" => {
                row.picked = serde_json::from_value(after["fields"]["picked"].clone())?
            }
            "canvas.issue" => {
                filed.insert(
                    serde_json::from_value::<u32>(after["thing"].clone())?,
                    event.get::<_, Option<i64>>(2)?,
                );
            }
            "canvas.filed" => {
                // A note has an issue of its own, and no design has one by that.
                if let Some(design) = after["thing"].as_u64().and_then(|n| u32::try_from(n).ok()) {
                    let issue = event.get::<_, Option<i64>>(2)?;
                    filed.insert(design, issue.filter(|_| after["there"] == true));
                }
            }
            "canvas.link" if actor == Actor::Owner => {
                let diff: Diff = serde_json::from_value(after["fields"]["links"].clone())?;
                for (add, values) in [(false, diff.remove), (true, diff.add)] {
                    for value in values {
                        let mut link: CanvasLink = serde_json::from_value(value)?;
                        let target = match &link.to {
                            LinkedTo::Issue(id) => crate::issues::find_issue(conn, id)
                                .map(|issue| LinkedTo::Issue(issue.name)),
                            LinkedTo::Chat(id) => {
                                crate::chats::there(conn, *id).map(|_| LinkedTo::Chat(*id))
                            }
                        };
                        link.to = match target {
                            Err(CoreError::NotFound(_)) => continue,
                            other => other?,
                        };
                        let key = json!(link).to_string();
                        if add {
                            links.insert(key, link);
                        } else {
                            links.remove(&key);
                        }
                    }
                }
            }
            _ => (),
        }
    }
    row.links = links.into_values().collect();
    let made = row
        .picked
        .as_ref()
        .and_then(|pick| filed.remove(&pick.thing))
        .flatten();
    row.picked_issue = crate::access::visible_issue_id(conn, actor, made)?;
    Ok(())
}
