//! The one way to change what is there: issues, projects, teams, statuses, labels, crew,
//! facts and comments.
//!
//! First everything is looked at, then everything is written. So an edit that finds
//! something else than it expects leaves all as it was, and whoever asked hears what is
//! there now.

use std::collections::{BTreeSet, HashSet};

use rusqlite::Connection;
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
use crate::{
    crew_settings, edit_forms, edit_issue, label_settings, projects, team_settings, texts,
};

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
                    if !goes_by_others(one.thing.kind, change.field) {
                        compare(tx, &one.thing, change)?;
                    }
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

/// Whether a change can only be judged once those before it are made. Which labels can
/// stand side by side goes by their group, and that can change in the same step. If such
/// a change is refused then, the ones before it are undone with it.
fn goes_by_others(kind: Kind, field: Field) -> bool {
    match field {
        Field::Labels => true,
        Field::Group | Field::PickOne => kind == Kind::Label,
        _ => false,
    }
}

/// Refuses a change that expects to find something else than what is there.
fn compare(tx: &Tx, thing: &Thing, change: &Change) -> Result<(), CoreError> {
    let field = change.field;
    let as_seen = match (thing.kind, field) {
        (Kind::Issue, _) => edit_issue::as_seen(tx, thing, change)?,
        (Kind::Project, Field::Labels) => projects::labels(tx.conn, thing)?.as_seen(change)?,
        (Kind::Label, Field::Group | Field::PickOne) => {
            let now = label_settings::not_as_seen(tx, thing, change)?;
            return now.map_or(Ok(()), |now| Err(changed(thing, field, now)));
        }
        _ => {
            let now = now(tx.conn, thing, field)?;
            // Or somebody else did the same already.
            means(tx, field, &now, &change.from)? || means(tx, field, &now, &change.to)?
        }
    };
    if as_seen {
        return Ok(());
    }
    Err(changed(thing, field, now(tx.conn, thing, field)?))
}

fn changed(thing: &Thing, field: Field, now: Value) -> CoreError {
    CoreError::Changed {
        what: thing.name.clone(),
        field,
        now,
    }
}

/// Whether what is there is what somebody wrote.
fn means(tx: &Tx, field: Field, now: &Value, written: &Value) -> Result<bool, CoreError> {
    let who = |named: &Value| person_or_nobody(tx.conn, named);
    Ok(match field {
        Field::Lead | Field::Orchestrator | Field::CheckedBy => who(now)? == who(written)?,
        // In any order and any capitals.
        Field::Teams => teams(now) == teams(written),
        _ => same(now, written),
    })
}

fn teams(written: &Value) -> BTreeSet<String> {
    let teams = edit_forms::texts(written).unwrap_or_default().into_iter();
    teams.map(|prefix| prefix.to_ascii_uppercase()).collect()
}

/// What is there, written as an edit takes it.
fn now(conn: &Connection, thing: &Thing, field: Field) -> Result<Value, CoreError> {
    let now = match thing.kind {
        Kind::Issue => edit_issue::now,
        Kind::Project => projects::now,
        Kind::Team => team_settings::team_now,
        Kind::Status => team_settings::status_now,
        Kind::Label => label_settings::now,
        Kind::Crew => crew_settings::now,
        Kind::Fact => texts::fact_now,
        Kind::Comment => texts::comment_now,
    };
    now(conn, thing, field)
}

fn make(tx: &Tx, planned: &Planned) -> Result<(), CoreError> {
    let Planned { thing, changes } = planned;
    // Where in its column the same edit puts an issue.
    let place = changes.iter().find(|(_, c)| c.field == Field::Order);
    let place = place.and_then(|(_, change)| change.to.as_f64());
    for (rule, change) in changes {
        if goes_by_others(thing.kind, change.field) {
            compare(tx, thing, change)?;
        }
        let set = match thing.kind {
            Kind::Issue => {
                edit_issue::set(tx, thing, rule, change, place)?;
                continue;
            }
            Kind::Project => projects::set,
            Kind::Team => team_settings::set_team,
            Kind::Status => team_settings::set_status,
            Kind::Label => label_settings::set,
            Kind::Crew => crew_settings::set,
            Kind::Fact => texts::set_fact,
            Kind::Comment => texts::set_comment,
        };
        set(tx, thing, rule, change)?;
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
