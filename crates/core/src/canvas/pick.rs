//! The name of a canvas, the design that was picked on it, and where it is linked. All are edits like
//! any other, so the history, undo and "changed since" are those of an edit.
use nonlinear_wire::{CanvasPick, Field};
use rusqlite::Connection;
use serde_json::{Value, json};

use super::{links, thing};
use crate::edit_forms::object;
use crate::edit_rules::Rule;
use crate::issues::clean_title;
use crate::sizes::{LINE, NAME, at_most};
use crate::things::Thing;
use crate::{Change, CoreError, Tx, edit::nobody_knows};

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
