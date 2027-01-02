//! The one way to change what is there: issues, projects, teams, statuses, labels, crew,
//! facts and comments.
//!
//! First everything is looked at, then everything is written. So an edit that finds
//! something else than it expects leaves all as it was, and whoever asked hears what is
//! there now.

use std::borrow::Cow;
use std::cell::RefCell;
use std::collections::{BTreeSet, HashSet};

use nonlinear_wire::name_key;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::access::{find_to_change, may_change, may_organize};
use crate::board::place_in_words;
use crate::canvas;
use crate::crew_settings::{has_the_same_teams, teams_in_words};
use crate::edit_events::name_of;
use crate::edit_forms::{Side, fits};
use crate::edit_rules::{Kind, May, Rule, rule_for, says_what_agents_may_do};
use crate::label_settings::Comes;
use crate::people::person_or_nobody;
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::things::{Thing, same};
use crate::undo_rules::{events_of_step, held_after};
use crate::{Actor, Change, CoreError, Ctx, Edit, Field, Store, Tx, What};
use crate::{
    crew_settings, edit_forms, edit_issue, label_settings, projects, team_settings, texts,
};

/// What an edit is made for.
#[derive(Clone, Copy)]
pub(crate) enum Purpose<'a> {
    /// Somebody asks for something else than what is there.
    Change,
    /// It takes back what this event did. That is nobody's verdict on anything, so no rule
    /// that goes by such a verdict takes it for one.
    ///
    /// What has changed since then is noted in `since`, and written over. Without that it is
    /// refused.
    TakeBack {
        event: i64,
        since: Option<&'a RefCell<Vec<Since>>>,
    },
}

/// Something that isn't any more what an event made of it.
pub(crate) struct Since {
    /// That event.
    pub event: i64,
    pub thing: Thing,
    pub field: Field,
    /// As `CoreError::Changed` has it.
    pub now: Value,
}

/// The changes to one thing, in the order in which they are made. What each is to get is
/// written as it will be kept.
struct Planned<'a> {
    thing: Thing,
    changes: Vec<(&'static Rule, Cow<'a, Change>)>,
}

impl Store {
    /// Makes all of these changes or none of them, as one step. Gives back the numbers of
    /// the events that can be taken back: each says what was there and what is there now.
    ///
    /// The owner may change everything. An agent may change some fields of an issue that
    /// it works on, that it filed or whose project it leads. `access.rs` says when.
    pub fn edit(&self, ctx: &Ctx, edits: &[Edit]) -> Result<Vec<i64>, CoreError> {
        self.write(ctx, "edit", &edits, |tx| {
            // What one is about is looked up even if it changes nothing.
            changed_at_once(edits.iter().map(|edit| edit.changes.len().max(1)).sum())?;
            let since = newest_event(tx.conn)?;
            edit_in(tx, edits, Purpose::Change)?;
            events_of_step(tx.conn, since)
        })
    }
}

/// The same inside a change that has begun already, and without a limit.
///
/// Whoever takes back what a request did calls this once for each of its events, the
/// last one first. One edit for all of them wouldn't do: what an event says was there is
/// what the one before it left, and one request can change a field twice.
pub(crate) fn edit_in(tx: &Tx, edits: &[Edit], purpose: Purpose) -> Result<(), CoreError> {
    edit_these(tx, edits, false, purpose)
}

/// The same for an issue that is being filed in this very step. Whoever may file it may say
/// what it has from the start, also in a team where they don't work themselves. Which fields
/// are the owner's to say is as ever.
pub(crate) fn edit_new(tx: &Tx, edit: Edit) -> Result<(), CoreError> {
    edit_these(tx, &[edit], true, Purpose::Change)
}

fn edit_these(tx: &Tx, edits: &[Edit], is_new: bool, purpose: Purpose) -> Result<(), CoreError> {
    let mut planned = plan(tx, edits, is_new)?;
    if !is_new && matches!(purpose, Purpose::Change) {
        for one in &mut planned {
            for (_, change) in &mut one.changes {
                if one.thing.kind == Kind::Issue && change.field == Field::Description {
                    edit_issue::join_description(tx, &one.thing, change)?;
                }
            }
        }
    }
    // One for each edit, in their order: so a refusal can say which of them it was about.
    let each = || planned.iter().zip(edits);
    for (one, edit) in each() {
        for (_, change) in &one.changes {
            if !goes_by_others(one.thing.kind, change.field) {
                compare(tx, &one.thing, change, Comes::With(None), purpose)
                    .map_err(|error| asked_as(error, &edit.what))?;
            }
        }
    }
    for (one, edit) in each() {
        make(tx, one, purpose).map_err(|error| asked_as(error, &edit.what))?;
    }
    if matches!(purpose, Purpose::Change) {
        for one in &planned {
            if one
                .changes
                .iter()
                .any(|(_, change)| matches!(change.field, Field::StartsOn | Field::DueOn))
            {
                check_dates(tx.conn, &one.thing)?;
            }
        }
    }
    Ok(())
}

/// Check both ends after the whole step. A move can pass the old due date.
pub(crate) fn check_dates(conn: &Connection, thing: &Thing) -> Result<(), CoreError> {
    let start = thing.column(conn, "starts_on")?;
    let due = thing.column(conn, "due_on")?;
    dates_in_order(&thing.name, start.as_str(), due.as_str())
}

pub(crate) fn dates_in_order(
    name: &str,
    start: Option<&str>,
    due: Option<&str>,
) -> Result<(), CoreError> {
    if let (Some(start), Some(due)) = (start, due)
        && start > due
    {
        return Err(CoreError::Invalid(format!(
            "The due date for {name} is before the start date. Choose {start} or later, or change the start date."
        )));
    }
    Ok(())
}

/// Says in a refusal which thing somebody else changed first, as the call named it.
pub(crate) fn asked_as(error: CoreError, what: &What) -> CoreError {
    match error {
        CoreError::Changed {
            what: name,
            field,
            now,
            asked: None,
        } => CoreError::Changed {
            what: name,
            field,
            now,
            asked: Some(what.clone()),
        },
        other => other,
    }
}

/// Finds what each edit is about, and refuses what can't be asked for or may not be.
/// `is_new` is for an issue that this very step has filed.
fn plan<'a>(tx: &Tx, edits: &'a [Edit], is_new: bool) -> Result<Vec<Planned<'a>>, CoreError> {
    let mut planned = Vec::new();
    let mut named = HashSet::new();
    for edit in edits {
        let kind = Kind::of(&edit.what);
        if let What::Issue(id) = &edit.what {
            find_to_change(tx, id)?;
        } else if let What::Comment(id) = &edit.what
            && matches!(tx.ctx.actor, Actor::Crew(_))
        {
            crate::texts::comment_in_reach(tx, *id)?;
        } else if tx.ctx.actor != Actor::Owner {
            // Even an empty edit must say nothing about a thing in the trash.
            let why = match edit.changes.first().and_then(|c| rule_for(kind, c.field)) {
                Some(Rule {
                    may: May::Owner(why),
                    ..
                }) => *why,
                _ => "Only the owner changes this. Choose an issue to edit.",
            };
            return Err(CoreError::Forbidden(why.into()));
        }
        let thing = Thing::find(tx.conn, &edit.what)?;
        // The role alone never gives the right to change what the issue asks for.
        // A mixed edit still needs the right to every other field in it.
        let leads = kind == Kind::Issue && may_organize(tx, &thing.as_issue())?;
        let organizing = leads
            && !edit.changes.is_empty()
            && edit.changes.iter().all(|change| {
                matches!(
                    change.field,
                    Field::Priority | Field::Labels | Field::Order | Field::Owners
                )
            });
        if kind == Kind::Issue && !is_new && !organizing {
            may_change(tx, &thing.as_issue())?;
        }
        let mut changes = Vec::new();
        for change in &edit.changes {
            let rule = rule_for(kind, change.field).ok_or_else(|| {
                CoreError::Invalid(format!(
                    "{} has no field \"{}\".",
                    kind.called(),
                    name_of(change.field)
                ))
            })?;
            if tx.ctx.actor != Actor::Owner {
                match rule.may {
                    May::Agents => (),
                    May::Leads(_) if leads => (),
                    May::Leads(instead) | May::Owner(instead) => {
                        return Err(CoreError::Forbidden(instead.into()));
                    }
                }
            }
            fits(change.field, &change.from, Side::From)?;
            fits(change.field, &change.to, Side::To)?;
            changes.push((rule, Cow::Borrowed(change)));
        }
        for (_, change) in &mut changes {
            if let Some(tidy) = tidied(kind, change.field, &change.to)? {
                change.to_mut().to = tidy;
            }
            // A window that goes on from what it saved a moment ago knows only what was written.
            // What can't be kept was never there, and is compared as it is.
            if !change.from.is_null()
                && let Ok(Some(tidy)) = tidied(kind, change.field, &change.from)
            {
                change.to_mut().from = tidy;
            }
            if !named.insert((kind, thing.id, change.field)) {
                return Err(CoreError::Invalid(format!(
                    "This asks twice for {} to have another {}. Say once what it should be.",
                    thing.name,
                    change.field.called()
                )));
            }
        }
        changes.sort_by_key(|(_, change)| change.field);
        planned.push(Planned { thing, changes });
    }
    Ok(planned)
}

/// A value as it will be kept, if that can be another than somebody wrote: without spaces
/// around a name, a type in small letters. So the same change once more finds what it
/// wants. Refuses what can't be kept.
fn tidied(kind: Kind, field: Field, to: &Value) -> Result<Option<Value>, CoreError> {
    match kind {
        Kind::Issue => edit_issue::tidied(field, to),
        Kind::Project => projects::tidied(field, to),
        Kind::Team | Kind::Status => team_settings::tidied(field, to),
        Kind::Label => label_settings::tidied(field, to),
        Kind::Crew => crew_settings::tidied(field, to),
        Kind::Canvas => canvas::tidied(field, to),
        Kind::Fact | Kind::Comment => Ok(None),
    }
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

/// The owner can pick an intermediate value, even by undoing a later edit.
/// Once this batch has undone an edit from before that choice, the owner
/// already agreed to replace it. An automation belongs to the step that ran it.
/// A different value needs confirmation even when the same person wrote it.
pub(crate) fn later_choice(
    tx: &Tx,
    event: i64,
    different: bool,
) -> Result<Option<(String, i64)>, CoreError> {
    let Some(call) = tx.call.filter(|call| different || call.op == "undo_since") else {
        return Ok(None);
    };
    Ok(tx
        .conn
        .prepare_cached(
            "SELECT later.actor, later.at FROM events later JOIN events first ON first.id=?1
         WHERE later.issue_id=first.issue_id AND later.id>?1 AND later.id<?2
           AND later.kind=first.kind AND (?3 OR
             iif(later.op='automation_run', (SELECT actor FROM events WHERE id=later.step), later.actor)
             <> iif(first.op='automation_run', (SELECT actor FROM events WHERE id=first.step), first.actor))
           AND (first.kind!='issue.own' OR later.after->>'own_field'=first.after->>'own_field')
           AND NOT EXISTS (SELECT 1 FROM events taken WHERE taken.id>=?2
             AND taken.issue_id=first.issue_id AND taken.kind=first.kind
             AND (first.kind!='issue.own' OR taken.after->>'own_field'=first.after->>'own_field')
             AND taken.undoes<later.id)
         ORDER BY later.id DESC LIMIT 1",
        )?
        .query_row((event, call.step, different), |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?)
}

/// Refuses a change that expects to find something else than what is there.
fn compare(
    tx: &Tx,
    thing: &Thing,
    change: &Change,
    comes: Comes,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let field = change.field;
    let as_seen = match (thing.kind, field) {
        (Kind::Issue, _) => edit_issue::as_seen(tx, thing, change, purpose)?,
        // Two who link it to different places don't undo each other.
        (Kind::Canvas, Field::Links) => true,
        // Neither do two who choose different projects that it waits for.
        (Kind::Project, Field::WaitsFor) => true,
        (Kind::Project, Field::Labels) => {
            projects::labels(tx.conn, thing)?.as_seen(change, purpose)?
        }
        (Kind::Label, Field::Group | Field::PickOne) => {
            if let (Field::PickOne, Purpose::TakeBack { event, .. }) = (field, purpose) {
                label_settings::is_in_that_group(tx.conn, thing, event, &change.to)?;
            }
            let now = label_settings::not_as_seen(tx, thing, change, comes)?;
            return now.map_or(Ok(()), |now| changed(thing, field, now, purpose));
        }
        _ => {
            // As it left it, or somebody else did the same already.
            let [as_left, as_wanted] = match (field, purpose) {
                (Field::Teams, Purpose::TakeBack { event, .. }) => {
                    let same = |teams, side| has_the_same_teams(tx.conn, thing, teams, event, side);
                    [same(&change.from, "after")?, same(&change.to, "before")?]
                }
                (Field::CheckedBy, Purpose::TakeBack { event, .. }) => {
                    let same =
                        |who, side| texts::has_the_same_check(tx.conn, thing, who, event, side);
                    [same(&change.from, "after")?, same(&change.to, "before")?]
                }
                _ => {
                    let now = now_there(tx.conn, thing, change)?;
                    let same = |side| means(tx, field, &now, side);
                    [same(&change.from)?, same(&change.to)?]
                }
            };
            as_wanted || as_left && !ruled_since(tx, thing, field, purpose)?
        }
    };
    if as_seen {
        if let Purpose::TakeBack { event, .. } = purpose
            && thing.kind == Kind::Issue
            && later_choice(tx, event, false)?.is_some()
        {
            let there = now_there(tx.conn, thing, change)?;
            let changes = if field == Field::Labels {
                let diff = crate::edit_forms::object(&change.to).unwrap_or_default();
                !edit_issue::labels(tx, thing)?.asked(&diff)?.is_nothing()
            } else {
                there == change.from && there != change.to
            };
            if changes {
                return changed(thing, field, there, purpose);
            }
        }
        return Ok(());
    }
    let now = match (field, purpose) {
        // Its number says nothing to a person, and what is around it can be another later.
        (Field::Order, Purpose::TakeBack { .. }) => json!(place_in_words(tx.conn, thing.id)?),
        // One in the trash doesn't show, and can be what makes the difference.
        (Field::Teams, Purpose::TakeBack { .. }) => json!(teams_in_words(tx.conn, thing)?),
        // So can one of another project.
        (Field::Milestone, Purpose::TakeBack { .. }) => thing.column(tx.conn, "milestone_id")?,
        _ => now_there(tx.conn, thing, change)?,
    };
    changed(thing, field, now, purpose)
}

/// What is there, where this change is about. Who checks is set line by line, so that two
/// who change different lines don't cross: what is there is the line that the change names.
fn now_there(conn: &Connection, thing: &Thing, change: &Change) -> Result<Value, CoreError> {
    if change.field == Field::WhoChecks {
        team_settings::names_one_line(change)?;
        return team_settings::who_checks_line(conn, thing, &change.to);
    }
    now(conn, thing, change.field)
}

pub(crate) const SAME_CHECK_LINE: &str = "made.after ->> '$.fields.who_checks.project'
               IS it.after ->> '$.fields.who_checks.project'
           AND made.after ->> '$.fields.who_checks.type' IS it.after ->> '$.fields.who_checks.type'";

/// Whether somebody has said since what agents may do here, and that still stands. Then all
/// can be just as an older decision left it, and that still isn't the owner's last word: taking
/// the older one back would lift the newer one too, and nobody would have been asked.
///
/// So another decision counts if it holds now and didn't right after this event, or the other
/// way round. One that was taken back meanwhile and done again, or made and taken back, is as
/// it was then, by whichever of its lines that was done. So a chain of changes goes back one by
/// one, and nobody is asked on the way.
fn ruled_since(tx: &Tx, thing: &Thing, field: Field, purpose: Purpose) -> Result<bool, CoreError> {
    let Purpose::TakeBack { event, .. } = purpose else {
        return Ok(false);
    };
    if !says_what_agents_may_do(thing.kind, field) {
        return Ok(false);
    }
    // Every decision about it, by the step that made it, and wherever it stands: one from before
    // can have come back or gone since. The step that did that doesn't always have a line about
    // this, because it writes none where it finds all as it wants it.
    // Who checks is decided line by line: a decision about another line is another decision.
    let (name, _) = thing.kind.in_events();
    let mut decisions = tx.conn.prepare(&format!(
        "SELECT DISTINCT made.step, it.step FROM events it, events made
         WHERE it.id = ?1 AND made.undoes IS NULL AND (made.step IS NOT NULL OR made.id > it.id)
           AND made.kind = it.kind AND made.after ->> ?2 = ?3
           AND {SAME_CHECK_LINE}"
    ))?;
    let mut rows = decisions.query(params![event, name, thing.id])?;
    // Before what this call has done so far.
    let last = tx.call.map_or(i64::MAX, |call| call.step - 1);
    while let Some(row) = rows.next()? {
        // Without a step nobody can take it back, so it stands.
        let (Some(step), Some(then)) = (row.get(0)?, row.get(1)?) else {
            return Ok(true);
        };
        if held_after(tx.conn, step, last)? != held_after(tx.conn, step, then)? {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Refuses it, or only notes it for whoever takes something back.
pub(crate) fn changed(
    thing: &Thing,
    field: Field,
    now: Value,
    purpose: Purpose,
) -> Result<(), CoreError> {
    if let Purpose::TakeBack {
        event,
        since: Some(since),
    } = purpose
    {
        since.borrow_mut().push(Since {
            event,
            thing: thing.clone(),
            field,
            now,
        });
        return Ok(());
    }
    Err(CoreError::Changed {
        what: thing.name.clone(),
        field,
        now,
        asked: None,
    })
}

/// Whether what is there is what somebody wrote.
fn means(tx: &Tx, field: Field, now: &Value, written: &Value) -> Result<bool, CoreError> {
    let who = |named: &Value| person_or_nobody(tx.conn, named);
    Ok(match field {
        Field::Lead | Field::Orchestrator | Field::CheckedBy => who(now)? == who(written)?,
        // As names of accounts are compared everywhere.
        Field::Account => match (now.as_str(), written.as_str()) {
            (Some(now), Some(written)) => name_key(now) == name_key(written),
            _ => same(now, written),
        },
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
pub(crate) fn now(conn: &Connection, thing: &Thing, field: Field) -> Result<Value, CoreError> {
    let now = match thing.kind {
        Kind::Issue => edit_issue::now,
        Kind::Project => projects::now,
        Kind::Team => team_settings::team_now,
        Kind::Status => team_settings::status_now,
        Kind::Label => label_settings::now,
        Kind::Crew => crew_settings::now,
        Kind::Fact => texts::fact_now,
        Kind::Comment => texts::comment_now,
        Kind::Canvas => canvas::now,
    };
    now(conn, thing, field)
}

fn make(tx: &Tx, planned: &Planned, purpose: Purpose) -> Result<(), CoreError> {
    let Planned { thing, changes } = planned;
    let also = |field| {
        let mut same = changes.iter().filter(|(_, change)| change.field == field);
        same.next().map(|(_, change)| &change.to)
    };
    // Some changes go by what else the same edit asks for: where in its new column an issue
    // stands, and what a group allows that begins with this label.
    let place = match also(Field::Order).and_then(Value::as_f64) {
        Some(order) => Some(edit_issue::place(
            tx,
            thing,
            order,
            also(Field::Status),
            purpose,
        )?),
        None => None,
    };
    let back = match purpose {
        Purpose::TakeBack { event, .. } if thing.kind == Kind::Label => {
            also(Field::Group).map(|_| Comes::back(tx.conn, event))
        }
        _ => None,
    };
    let comes = back.transpose()?;
    let with = Comes::With(also(Field::PickOne).and_then(Value::as_bool));
    for (rule, change) in changes {
        // An earlier field in this same step may have moved the issue to
        // another project. The old project's role no longer applies there.
        if let (Actor::Crew(crew), May::Leads(why)) = (tx.ctx.actor, rule.may)
            && !crate::access::leads(tx.conn, crew, &thing.as_issue())?
        {
            return Err(CoreError::Forbidden(why.into()));
        }
        // What the group allows came back with the label, as far as this event changed it.
        if comes.is_some() && change.field == Field::PickOne {
            continue;
        }
        let comes = comes.unwrap_or(with);
        if goes_by_others(thing.kind, change.field) {
            compare(tx, thing, change, comes, purpose)?;
        }
        match thing.kind {
            Kind::Issue => edit_issue::set(tx, thing, rule, change, place, purpose)?,
            Kind::Project => projects::set(tx, thing, rule, change, purpose)?,
            Kind::Team => team_settings::set_team(tx, thing, rule, change)?,
            Kind::Status => team_settings::set_status(tx, thing, rule, change)?,
            Kind::Label => label_settings::set(tx, thing, rule, change, comes, purpose)?,
            Kind::Crew => crew_settings::set(tx, thing, rule, change, purpose)?,
            Kind::Fact => texts::set_fact(tx, thing, rule, change, purpose)?,
            Kind::Comment => texts::set_comment(tx, thing, rule, change, purpose)?,
            Kind::Canvas => canvas::set(tx, thing, rule, change)?,
        }
    }
    Ok(())
}

/// The refusal for a field that a table has and no code does. A test goes through all of
/// them, so nobody should ever see it.
pub(crate) fn nobody_knows(thing: &Thing, field: Field) -> CoreError {
    CoreError::Internal(format!(
        "Nonlinear doesn't know how to change the {} of {}, so nothing was saved. This is a bug in \
         Nonlinear.",
        field.called(),
        thing.name
    ))
}
