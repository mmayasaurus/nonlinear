//! The one way to change what is there: issues, projects, teams, statuses, labels, crew,
//! facts and comments.
//!
//! First everything is looked at, then everything is written. So an edit that finds
//! something else than it expects leaves all as it was, and whoever asked hears what is
//! there now.

use std::collections::HashSet;

use serde_json::Value;

use crate::access::may_change;
use crate::edit_events::{can_be_taken_back, name_of};
use crate::edit_forms::{Side, fits};
use crate::edit_rules::{Kind, May, Rule, rule_for};
use crate::people::person_or_nobody;
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::things::{Thing, same};
use crate::{Actor, Change, CoreError, Ctx, Edit, Field, Store, Tx};
use crate::{edit_issue, projects};

/// The changes to one thing, in the order in which they are made.
struct Planned<'a> {
    thing: Thing,
    changes: Vec<(&'static Rule, &'a Change)>,
}

impl Store {
    /// Makes all of these changes or none of them, as one step. Gives back the numbers of
    /// the events that can be taken back: each says what was there and what is there now.
    ///
    /// The owner may change everything. An agent may change some fields of an issue that
    /// it has, or that it filed and nobody else has.
    pub fn edit(&self, ctx: &Ctx, edits: &[Edit]) -> Result<Vec<i64>, CoreError> {
        self.write(ctx, "edit", &edits, |tx| {
            let since = newest_event(tx.conn)?;
            let planned = plan(tx, edits)?;
            for one in &planned {
                for (_, change) in &one.changes {
                    compare(tx, &one.thing, change)?;
                }
            }
            for one in &planned {
                make(tx, one)?;
            }
            can_be_taken_back(tx.conn, since)
        })
    }
}

/// Finds what each edit is about, and refuses what can't be asked for or may not be.
fn plan<'a>(tx: &Tx, edits: &'a [Edit]) -> Result<Vec<Planned<'a>>, CoreError> {
    changed_at_once(edits.iter().map(|edit| edit.changes.len()).sum())?;
    let mut planned = Vec::new();
    let mut named = HashSet::new();
    for edit in edits {
        let kind = Kind::of(&edit.what);
        let mut changes = Vec::new();
        for change in &edit.changes {
            let rule = rule_for(kind, change.field).ok_or_else(|| {
                CoreError::Invalid(format!(
                    "{} has no field \"{}\".",
                    kind.called(),
                    name_of(change.field)
                ))
            })?;
            if tx.ctx.actor != Actor::Owner
                && let May::Owner(instead) = rule.may
            {
                return Err(CoreError::Forbidden(instead.into()));
            }
            fits(change.field, &change.from, Side::From)?;
            fits(change.field, &change.to, Side::To)?;
            changes.push((rule, change));
        }
        let thing = Thing::find(tx.conn, &edit.what)?;
        if kind == Kind::Issue {
            may_change(tx, &thing.as_issue())?;
        }
        for (_, change) in &changes {
            if !named.insert((kind, thing.id, change.field)) {
                return Err(CoreError::Invalid(format!(
                    "The {} of {} is named twice. Say once what it should be.",
                    change.field.called(),
                    thing.name
                )));
            }
        }
        changes.sort_by_key(|(_, change)| change.field);
        planned.push(Planned { thing, changes });
    }
    Ok(planned)
}

/// Refuses a change that expects to find something else than what is there.
fn compare(tx: &Tx, thing: &Thing, change: &Change) -> Result<(), CoreError> {
    let as_seen = match (thing.kind, change.field) {
        (Kind::Issue, _) => edit_issue::as_seen(tx, thing, change)?,
        (Kind::Project, Field::Labels) => projects::labels(tx.conn, thing)?.as_seen(change)?,
        (_, field) => {
            let now = now(tx, thing, field)?;
            // Or somebody else did the same already.
            means(tx, field, &now, &change.from)? || means(tx, field, &now, &change.to)?
        }
    };
    if as_seen {
        return Ok(());
    }
    Err(CoreError::Changed {
        what: thing.name.clone(),
        field: change.field,
        now: now(tx, thing, change.field)?,
    })
}

/// Whether what is there is what somebody wrote.
fn means(tx: &Tx, field: Field, now: &Value, written: &Value) -> Result<bool, CoreError> {
    let who = |named: &Value| person_or_nobody(tx.conn, named);
    Ok(match field {
        Field::Lead | Field::Orchestrator | Field::CheckedBy => who(now)? == who(written)?,
        _ => same(now, written),
    })
}

/// What is there, written as an edit takes it.
fn now(tx: &Tx, thing: &Thing, field: Field) -> Result<Value, CoreError> {
    match thing.kind {
        Kind::Issue => edit_issue::now(tx.conn, thing, field),
        Kind::Project => projects::now(tx.conn, thing, field),
        _ => Err(nobody_knows(thing, field)),
    }
}

fn make(tx: &Tx, planned: &Planned) -> Result<(), CoreError> {
    let Planned { thing, changes } = planned;
    if thing.kind == Kind::Issue {
        return edit_issue::make(tx, thing, changes);
    }
    for (rule, change) in changes {
        match thing.kind {
            Kind::Project => projects::set(tx, thing, rule, change)?,
            _ => return Err(nobody_knows(thing, change.field)),
        }
    }
    Ok(())
}

/// The refusal for a field that a table has and no code does. A test goes through all of
/// them, so nobody should ever see it.
pub(crate) fn nobody_knows(thing: &Thing, field: Field) -> CoreError {
    CoreError::Internal(format!(
        "Nonlinear doesn't know how to change the {} of {}, so nothing was saved. This is a bug \
         in Nonlinear.",
        field.called(),
        thing.name
    ))
}
