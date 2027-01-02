//! Changing the fields of an issue.

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::board::{by_hand, place_before, set_order, stands_there};
use crate::claims::{as_it_was_shown, status_kind};
use crate::edit::{Purpose, changed, nobody_knows};
use crate::edit_events::Said;
use crate::edit_forms::{Diff, flag, flag_value, had, lines, object, status, status_seen, texts};
use crate::edit_rules::Rule;
use crate::issues::{
    chosen_level, clean_area, clean_title, clean_touches, clean_type, find_issue, fits_description,
    is_there, issue_name, not_filed_around, same_issue, touch,
};
use crate::label_names::own_look;
use crate::labels::{
    Labels, On, Worn, changed_in_trash, level_since, one_shows, own_level, own_looks, shown_now,
};
use crate::lines::{as_seen as lines_as_seen, as_wanted as lines_as_wanted, lines_now, set_lines};
use crate::people::{Person, person};
use crate::projects::in_this_team;
use crate::proof::same_choice;
use crate::search;
use crate::stuck::{Stuck, set_stuck, stuck_now};
use crate::teams::{Way, finishes, same_type, status_to_choose, status_value};
use crate::things::{Thing, same};
use crate::undo::Event;
use crate::{Actor, Change, CoreError, Field, Ms, Tx};

/// What is there, written as an edit takes it.
pub(crate) fn now(conn: &Connection, issue: &Thing, field: Field) -> Result<Value, CoreError> {
    let column = |name| issue.column(conn, name);
    Ok(match field {
        Field::Title => column("title")?,
        Field::Description => column("description")?,
        Field::Type => column("type")?,
        Field::Area => column("area")?,
        Field::Priority => column("priority")?,
        Field::Cycle => column("cycle_id")?,
        Field::Estimate => column("estimate")?,
        Field::StartsOn => column("starts_on")?,
        Field::DueOn => column("due_on")?,
        Field::Project => column("project_id")?,
        Field::Milestone => conn.query_row(
            &format!(
                "SELECT {} FROM issues i WHERE i.id = ?1",
                crate::milestones::SHOWN
            ),
            [issue.id],
            |r| Ok(json!(r.get::<_, Option<i64>>(0)?)),
        )?,
        Field::ProofLevel => column("proof_level")?,
        Field::Order => column("board_order")?,
        Field::Status => conn.query_row(
            "SELECT status_id, finished_at FROM issues WHERE id = ?1",
            [issue.id],
            |r| Ok(status_value(r.get(0)?, r.get(1)?)),
        )?,
        Field::Parent => match column("parent_id")?.as_i64() {
            // One in the trash doesn't show, and is there again once it comes back.
            Some(parent) if is_there(conn, parent)? => json!(issue_name(conn, parent)?),
            _ => Value::Null,
        },
        Field::Touches => serde_json::from_str(column("touches")?.as_str().unwrap_or("[]"))?,
        Field::Owners => {
            let owners = owners(conn, issue.id)?;
            owners.iter().map(|person| json!(person.name)).collect()
        }
        Field::Own => crate::own_fields::values(conn, issue.id)?,
        Field::Labels => shown_now(conn, On::Issue(issue.id))?,
        Field::DoneMeans => lines_now(conn, issue.id)?,
        Field::Flagged => flag_value(column("flagged_at")?.as_i64()),
        Field::NotStuck => json!(stuck_now(conn, issue.id)?),
        _ => return Err(nobody_knows(issue, field)),
    })
}

/// A value as it will be kept. See `edit::tidied`.
pub(crate) fn tidied(field: Field, to: &Value) -> Result<Option<Value>, CoreError> {
    let text = to.as_str();
    Ok(Some(match field {
        Field::Title => json!(clean_title(text.unwrap_or_default())?),
        Field::Type => json!(clean_type(text)?),
        Field::Area => json!(clean_area(text)?),
        Field::Touches => json!(clean_touches(&texts(to).unwrap_or_default())?),
        _ => return Ok(None),
    }))
}

/// A draft and another writer may have changed different pieces. Leave a real
/// disagreement to the usual comparison, which shows both whole texts.
pub(crate) fn join_description(
    tx: &Tx,
    issue: &Thing,
    change: &mut std::borrow::Cow<'_, Change>,
) -> Result<(), CoreError> {
    let current = now(tx.conn, issue, Field::Description)?;
    if current != change.from
        && current != change.to
        && let (Some(base), Some(first), Some(second)) =
            (change.from.as_str(), current.as_str(), change.to.as_str())
    {
        fits_description(base)?;
        fits_description(second)?;
        let joined = crate::pages::join(base, first, second);
        if joined.places.is_empty() {
            let change = change.to_mut();
            change.from = current;
            change.to = Value::String(joined.text);
        }
    }
    Ok(())
}

/// Whether what is there is what the asker saw, or already what they want.
pub(crate) fn as_seen(
    tx: &Tx,
    issue: &Thing,
    change: &Change,
    purpose: Purpose,
) -> Result<bool, CoreError> {
    let conn = tx.conn;
    let (from, to) = (&change.from, &change.to);
    let there = |seen: &Value| -> Result<bool, CoreError> {
        let now = now(conn, issue, change.field)?;
        Ok(match change.field {
            // Whoever saw only the number, or only the reason, saw enough.
            Field::Status if seen.is_number() || seen.get("had").is_some() => {
                status_seen(seen).map(|then| then.status) == status(&now).map(|then| then.status)
            }
            Field::NotStuck if seen.is_string() => now["reason"] == *seen,
            Field::Flagged if seen.is_boolean() => {
                flag(seen).map(|then| then.0) == flag(&now).map(|then| then.0)
            }
            // It may be called by an ID that it had before.
            Field::Parent => match (seen.as_str(), now.as_str()) {
                (Some(seen), Some(now)) => same_issue(conn, seen, now)?,
                (seen, now) => seen == now,
            },
            _ => same(&now, seen),
        })
    };
    match change.field {
        Field::Own => crate::own_fields::as_seen(conn, issue.id, from, to),
        Field::Order if let Purpose::TakeBack { event, .. } = purpose => {
            stands_there(conn, issue.id, event, from.as_f64().unwrap_or_default())
        }
        // Coming back to the same status is a later choice, unless the issue is
        // already where the undo would put it. An older event has no time to compare.
        Field::Status if let Purpose::TakeBack { event, .. } = purpose => {
            let number = |value: &Value| status(value).map(|then| then.status);
            if number(to) == number(&now(conn, issue, change.field)?) {
                return Ok(true);
            }
            Ok(there(from)?
                && conn.query_row(
                    "SELECT coalesce((after ->> 'status_since') = status_since, 1)
                 FROM events JOIN issues ON issues.id = events.issue_id
                 WHERE events.id = ?1",
                    [event],
                    |r| r.get::<_, bool>(0),
                )?)
        }
        // One that went into the trash since doesn't show, and nobody has changed the parent.
        Field::Parent if let Purpose::TakeBack { event, .. } = purpose => {
            Ok(is_below_it_still(conn, issue.id, event)? || there(to)?)
        }
        // One of another project or in the trash doesn't show, and somebody may have chosen it since.
        Field::Milestone if let Purpose::TakeBack { event, .. } = purpose => {
            Ok(milestone_is_from(conn, issue.id, event)?)
        }
        // Whoever would end a claim by it has to have seen that claim.
        Field::Status => {
            if !(there(from)? || there(to)?) {
                return Ok(false);
            }
            // What can't be chosen is refused where it is set, in its own words.
            let to = status(to).map(|then| status_to_choose(conn, &issue.as_issue(), then.status));
            if let Some(Ok(to)) = to {
                as_it_was_shown(conn, issue.id, &to, had(from).as_ref())?;
            }
            Ok(true)
        }
        // Count later choices, including one in the same step. Read through
        // this undo too, since it may already have taken that choice back.
        Field::ProofLevel if let Purpose::TakeBack { event, .. } = purpose => Ok(there(to)?
            || there(from)?
                && !level_since(conn, issue.id, event, i64::MAX)?
                    .is_some_and(|change| change.chosen)),
        // Two who change different ones don't undo each other.
        Field::Owners => Ok(true),
        Field::Labels => labels(tx, issue)?.as_seen(change, purpose),
        Field::DoneMeans => Ok(
            lines_as_seen(conn, issue.id, &lines(from).unwrap_or_default())?
                || lines_as_wanted(tx, &issue.as_issue(), &lines(to).unwrap_or_default())?,
        ),
        _ => Ok(there(from)? || there(to)?),
    }
}

pub(crate) fn labels(tx: &Tx, issue: &Thing) -> Result<Labels, CoreError> {
    Labels::on(tx.conn, On::Issue(issue.id), issue.as_issue().team)
}

/// Where in its column an edit puts an issue. `to` is the status that it gets by the same
/// edit, if any.
pub(crate) fn place(
    tx: &Tx,
    issue: &Thing,
    order: f64,
    to: Option<&Value>,
    purpose: Purpose,
) -> Result<f64, CoreError> {
    let Purpose::TakeBack { event, .. } = purpose else {
        return Ok(order);
    };
    let column = match to.and_then(status) {
        Some(then) => then.status,
        None => {
            let there = issue.column(tx.conn, "status_id")?;
            there.as_i64().unwrap_or_default()
        }
    };
    place_before(tx, issue.id, event, column, order)
}

/// Makes one change to an issue. `place` is where in its column the same edit puts it.
pub(crate) fn set(
    tx: &Tx,
    issue: &Thing,
    rule: &Rule,
    change: &Change,
    place: Option<f64>,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let (field, to) = (change.field, &change.to);
    let text = to.as_str();
    let (column, value) = match field {
        Field::Title => ("title", to.clone()),
        Field::Description => {
            fits_description(text.unwrap_or_default())?;
            ("description", to.clone())
        }
        Field::Type => ("type", to.clone()),
        Field::Area => ("area", to.clone()),
        Field::Priority => ("priority", to.clone()),
        Field::Cycle => {
            if let Some(id) = to.as_i64() {
                // Undo can put an issue back where it waited for a decision.
                // The event that closed the cycle still fixes its results.
                crate::cycles::check(
                    tx,
                    issue.team,
                    id,
                    matches!(purpose, Purpose::TakeBack { .. }).then_some(issue.id),
                )?;
            }
            return crate::cycles::assign(tx, issue.id, to.as_i64(), None);
        }
        Field::Estimate => {
            // One that was there before the scale can always come back.
            if let (Purpose::Change, Some(size), Some(team)) = (purpose, to.as_f64(), issue.team)
                && !same(to, &issue.column(tx.conn, "estimate")?)
            {
                crate::estimates::can_be_chosen(tx.conn, team, size)?;
            }
            ("estimate", to.clone())
        }
        Field::StartsOn => ("starts_on", to.clone()),
        Field::DueOn => ("due_on", to.clone()),
        Field::ProofLevel => return set_proof_level(tx, issue.id, to),
        Field::Project => {
            if let Some(project) = to.as_i64() {
                in_this_team(tx.conn, project, issue.team, &issue.name)?;
            }
            if let (Actor::Crew(_), Some(team)) = (tx.ctx.actor, issue.team) {
                let kind = issue.column(tx.conn, "type")?;
                if !same_choice(tx.conn, issue.id, team, to.as_i64(), kind.as_str())? {
                    return Err(CoreError::Forbidden(format!(
                        "The owner chose somebody else there to check an agent's work, so only \
                         the owner can move {} there. Leave a comment if it belongs there.",
                        issue.name
                    )));
                }
            }
            ("project_id", to.clone())
        }
        Field::Milestone => return set_milestone(tx, issue, rule, to.as_i64(), purpose),
        Field::Touches => {
            let (before, after) = (now(tx.conn, issue, field)?, to.clone());
            if before != after {
                issue.store(tx, "touches", &after)?;
                touch(tx, issue.id)?;
                let said = issue.said().field(field, before, after);
                said.save(tx, rule.event)?;
            }
            return Ok(());
        }
        Field::Status => return set_status(tx, issue, to, place, purpose),
        // One that comes with a status was put there already.
        Field::Order => return place.map_or(Ok(()), |place| set_order(tx, issue.id, place)),
        Field::Parent => return set_parent(tx, issue, rule, text, purpose),
        Field::Owners => return set_owners(tx, issue, rule, to, purpose),
        Field::Labels => {
            let diff: Diff = object(to).unwrap_or_default();
            let mut labels = labels(tx, issue)?;
            let swap = labels.asked(&diff)?;
            let level = now(tx.conn, issue, Field::ProofLevel)?;
            if labels.swap_on_issue(tx, &issue.as_issue(), swap, purpose)? {
                touch(tx, issue.id)?;
            }
            // By hand it comes with the label. On the way back somebody has set it since.
            if matches!(purpose, Purpose::TakeBack { .. })
                && level != now(tx.conn, issue, Field::ProofLevel)?
            {
                changed(issue, Field::ProofLevel, level, purpose)?;
            }
            return Ok(());
        }
        Field::DoneMeans => {
            return set_lines(tx, &issue.as_issue(), &lines(to).unwrap_or_default());
        }
        Field::Own => return crate::own_fields::fill(tx, &issue.as_issue(), to),
        Field::Flagged => return set_flag(tx, issue, rule, to),
        Field::NotStuck => return not_stuck(tx, issue, to),
        _ => return Err(nobody_knows(issue, field)),
    };
    let prior = if matches!(field, Field::Type | Field::Project) {
        crate::reviews::before_move(tx, issue.id)?
    } else {
        None
    };
    if issue.set_column(tx, rule.event, field, column, value)? {
        crate::reviews::keep(tx, issue.id, prior)?;
        touch(tx, issue.id)?;
        if matches!(field, Field::Type | Field::Project) {
            crate::inbox::rules_changed(tx, None, Some(issue.id))?;
        }
        if field == Field::Estimate {
            let taken_back = match purpose {
                Purpose::TakeBack { event, .. } => Some(event),
                _ => None,
            };
            crate::votes::estimated(tx, issue.id, taken_back)?;
        }
        if field == Field::Description {
            crate::named_in::issue(tx.conn, issue.id)?;
        }
        if matches!(field, Field::Title | Field::Description) {
            search::refresh_issue(tx.conn, issue.id)?;
        }
    }
    Ok(())
}

/// History records the choice even when a verdict waits. Without one of its own
/// that is what the team's rules say. It also says whether a label for the owner's own look was
/// there to see, for whoever takes this back.
pub(crate) fn set_proof_level(tx: &Tx, issue: i64, to: &Value) -> Result<(), CoreError> {
    let own = json!(own_level(tx.conn, issue)?);
    if own == *to {
        return Ok(());
    }
    let before = chosen_level(tx.conn, issue)?;
    crate::issues::write_level(tx, issue, to.as_str())?;
    touch(tx, issue)?;
    let after = chosen_level(tx.conn, issue)?;
    let looks = own_looks(tx.conn, issue)?;
    let was_there = one_was_there(tx, issue, &looks)?;
    Said::of_issue(issue)
        .note("proof_level", json!(before), json!(after))
        .note("own_look", json!(was_there), json!(one_shows(&looks)))
        .field(Field::ProofLevel, own, to.clone())
        .save(tx, "issue.proof_level")
}

/// A label that will show after the undo needs the owner's level, even if
/// the label and the level go back on separate lines. A choice made beside
/// a visible label before the step is the exception.
pub(crate) fn stays_for_the_owner(
    conn: &Connection,
    issue: i64,
    event: &Event,
) -> Result<bool, CoreError> {
    if event.before["own_look"] == true {
        return Ok(false);
    }
    // The label may already have been hidden by the time this step
    // replaced a choice made while it still showed.
    if level_since(conn, issue, 0, event.id)?
        .is_some_and(|change| change.chosen && change.beside_label)
    {
        return Ok(false);
    }
    // The level can go back before the move or edit that took a hidden
    // label off. By now the label may be out of the trash again.
    let mut statement = conn.prepare(
        "SELECT made.id, labels.id, labels.grp, labels.name
         FROM events it JOIN events made ON made.issue_id = ?1 AND made.step = it.step
         JOIN json_each(coalesce(made.before -> 'fields' -> 'labels' -> 'add',
                                 made.before -> 'labels')) old JOIN labels ON labels.id = old.value
         WHERE it.id = ?2 AND made.kind IN ('issue.team', 'issue.label')
           AND labels.trashed_at IS NULL",
    )?;
    let mut rows = statement.query([issue, event.id])?;
    while let Some(row) = rows.next()? {
        let (group, name): (Option<String>, String) = (row.get(2)?, row.get(3)?);
        if own_look(group.as_deref(), &name)
            && changed_in_trash(conn, issue, row.get(1)?, row.get(0)?)?
        {
            return Ok(true);
        }
    }
    let looks = own_looks(conn, issue)?;
    let came = came_in_this_step(conn, issue, event.id)?;
    // Those that come off again with the same step don't count.
    let mut looks = looks.iter().filter(|look| look.shows);
    Ok(looks.any(|look| !came.contains(&look.id)))
}

/// Whether one of these labels for the owner's own look was there to see before this step.
pub(crate) fn one_was_there(tx: &Tx, issue: i64, looks: &[Worn]) -> Result<bool, CoreError> {
    let came = match tx.call {
        // A step has the number of its first event.
        Some(call) => came_in_this_step(tx.conn, issue, call.step)?,
        None => Vec::new(),
    };
    let mut looks = looks.iter().filter(|look| look.shows);
    Ok(looks.any(|look| !came.contains(&look.id)))
}

/// The labels for the owner's own look that an issue got in the same step as this event.
fn came_in_this_step(conn: &Connection, issue: i64, event: i64) -> Result<Vec<i64>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT DISTINCT label.value, labels.grp, labels.name
         FROM events it JOIN events made ON made.issue_id = ?1 AND made.id >= it.step
             AND made.step = it.step
         JOIN json_each(coalesce(made.after -> 'fields' -> 'labels' -> 'add',
                                 made.after -> 'labels')) label
         JOIN labels ON labels.id = label.value
         WHERE it.id = ?2 AND made.kind IN ('issue.label', 'issue.team')
           AND label.value NOT IN (SELECT value FROM json_each(coalesce(made.before -> 'labels', '[]')))",
    )?;
    let mut rows = statement.query([issue, event])?;
    let mut came = Vec::new();
    while let Some(row) = rows.next()? {
        let (group, name): (Option<String>, String) = (row.get(1)?, row.get(2)?);
        if own_look(group.as_deref(), &name) {
            came.push(row.get(0)?);
        }
    }
    Ok(came)
}

fn set_status(
    tx: &Tx,
    issue: &Thing,
    to: &Value,
    order: Option<f64>,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let Some(then) = status(to) else {
        return Err(nobody_knows(issue, Field::Status));
    };
    let status = status_to_choose(tx.conn, &issue.as_issue(), then.status)?;
    let (status_since, kind): (Option<Ms>, Option<String>) = match purpose {
        Purpose::Change => (None, None),
        Purpose::TakeBack { event, .. } => tx.conn.query_row(
            "SELECT before ->> 'status_since', before ->> 'kind' FROM events WHERE id = ?1",
            [event],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?,
    };
    // Only here is it clear that the issue could go there, and isn't there yet.
    if let Some(kind) = kind
        && issue.column(tx.conn, "status_id")? != json!(status.id)
    {
        same_type(&status, &kind)?;
    }
    let way = Way {
        order,
        finished_at: then.finished_at,
        status_since,
        by_hand: matches!(purpose, Purpose::Change),
        ..Way::default()
    };
    by_hand(tx, issue.id, &status, way)
}

fn set_parent(
    tx: &Tx,
    issue: &Thing,
    rule: &Rule,
    to: Option<&str>,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let shows = now(tx.conn, issue, Field::Parent)?;
    // There may be one in the trash. Whoever says that there should be none doesn't see it, so
    // they only mean that one if it is what they take back.
    let means_it = match purpose {
        _ if !shows.is_null() => true,
        Purpose::TakeBack { event, .. } => is_below_it_still(tx.conn, issue.id, event)?,
        Purpose::Change => false,
    };
    let parent = match (to, purpose) {
        (Some(id), _) => Some(find_issue(tx.conn, id)?.id),
        (None, _) if !means_it => return Ok(()),
        (None, Purpose::TakeBack { event, .. }) => hidden_parent(tx.conn, event)?,
        (None, Purpose::Change) => None,
    };
    let (before, after) = (issue.column(tx.conn, "parent_id")?, json!(parent));
    if before == after {
        return Ok(());
    }
    if let Some(parent) = parent {
        not_below(tx, issue, parent)?;
    }
    // A copy may have been allowed only because it was part of the original.
    if let (Actor::Crew(_), Some(team)) = (tx.ctx.actor, issue.team) {
        let (project, kind, title): (Option<i64>, Option<String>, String) = tx.conn.query_row(
            "SELECT project_id, type, title FROM issues WHERE id = ?1",
            [issue.id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let prior = not_filed_around(tx, team, project, kind.as_deref(), &title, parent)?;
        crate::reviews::keep(tx, issue.id, prior)?;
    }
    issue.store(tx, "parent_id", &after)?;
    touch(tx, issue.id)?;
    issue
        .said()
        // Both of them count what is below them.
        .note("parent", before, after)
        .field(Field::Parent, shows, now(tx.conn, issue, Field::Parent)?)
        .save(tx, rule.event)
}

/// As with a parent, there may be one that doesn't show: that of the project before, or one in the trash. Whoever
/// says that there should be none doesn't see it, and the way back keeps it.
fn set_milestone(
    tx: &Tx,
    issue: &Thing,
    rule: &Rule,
    to: Option<i64>,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let shows = now(tx.conn, issue, Field::Milestone)?;
    let to = match (to, purpose) {
        // What a change is taken back to can be one of the project before, too.
        (Some(milestone), Purpose::TakeBack { .. }) => {
            let sql = "SELECT emptied_at IS NOT NULL FROM milestones WHERE id = ?1";
            if tx.conn.query_row(sql, [milestone], |r| r.get(0))? {
                return Err(CoreError::NotFound(format!(
                    "The milestone that {} had was removed for good.",
                    issue.name
                )));
            }
            to
        }
        (Some(milestone), Purpose::Change) => {
            let project = issue.column(tx.conn, "project_id")?.as_i64();
            crate::milestones::fits_issue(tx.conn, milestone, project, &issue.name)?;
            to
        }
        (None, Purpose::Change) if shows.is_null() => return Ok(()),
        (None, Purpose::Change) => None,
        // The one that didn't show before that, unless it was removed for good.
        (None, Purpose::TakeBack { event, .. }) => tx.conn.query_row(
            "SELECT (SELECT id FROM milestones WHERE id = before ->> 'milestone' AND emptied_at IS NULL)
             FROM events WHERE id = ?1",
            [event],
            |r| r.get(0),
        )?,
    };
    let (before, after) = (issue.column(tx.conn, "milestone_id")?, json!(to));
    if before == after {
        return Ok(());
    }
    issue.store(tx, "milestone_id", &after)?;
    touch(tx, issue.id)?;
    issue
        .said()
        .note("milestone", before, after)
        .field(
            Field::Milestone,
            shows,
            now(tx.conn, issue, Field::Milestone)?,
        )
        .save(tx, rule.event)
}

/// Whether an issue has the milestone that an event left it with, or already the one from before it, also if that
/// doesn't show. One that was removed for good is gone from the issue.
fn milestone_is_from(conn: &Connection, issue: i64, event: i64) -> Result<bool, CoreError> {
    let sql =
        "SELECT milestone_id IS after ->> 'milestone' OR milestone_id IS before ->> 'milestone'
                   OR milestone_id IS NULL AND EXISTS(SELECT 1 FROM milestones gone
                       WHERE gone.id = after ->> 'milestone' AND gone.emptied_at IS NOT NULL)
               FROM issues, events WHERE issues.id = ?1 AND events.id = ?2";
    Ok(conn.query_row(sql, [issue, event], |r| r.get(0))?)
}

/// Whether an issue still has the parent that an event left it with, also if that is in the
/// trash by now or was removed for good.
fn is_below_it_still(conn: &Connection, issue: i64, event: i64) -> Result<bool, CoreError> {
    let sql = "SELECT parent_id IS after ->> 'parent' OR parent_id IS NULL AND EXISTS(
                   SELECT 1 FROM issues gone
                   WHERE gone.id = after ->> 'parent' AND gone.emptied_at IS NOT NULL)
               FROM issues, events WHERE issues.id = ?1 AND events.id = ?2";
    Ok(conn.query_row(sql, [issue, event], |r| r.get(0))?)
}

/// The parent that an issue had before an event and that was in the trash by then. It isn't in
/// the field, because it didn't show.
fn hidden_parent(conn: &Connection, event: i64) -> Result<Option<i64>, CoreError> {
    let sql = "SELECT issues.id FROM events JOIN issues ON issues.id = before ->> 'parent'
               WHERE events.id = ?1 AND issues.emptied_at IS NULL";
    Ok(conn.query_row(sql, [event], |r| r.get(0)).optional()?)
}

/// Refuses a parent that is the issue itself or somewhere below it.
pub(crate) fn not_below(tx: &Tx, issue: &Thing, parent: i64) -> Result<(), CoreError> {
    if parent == issue.id {
        return Err(CoreError::Invalid(format!(
            "{} can't be its own parent.",
            issue.name
        )));
    }
    let mut statement = tx.conn.prepare(
        "WITH RECURSIVE above(id, steps) AS (
             VALUES(?1, 0)
             UNION SELECT issues.parent_id, steps + 1 FROM above JOIN issues USING(id)
             WHERE issues.parent_id IS NOT NULL AND above.id <> ?2)
         SELECT id FROM above ORDER BY steps",
    )?;
    let above: Vec<i64> = statement
        .query_map([parent, issue.id], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    if above.last() != Some(&issue.id) {
        return Ok(());
    }
    let names = above.iter().map(|id| issue_name(tx.conn, *id));
    let names: Vec<String> = names.collect::<Result<_, _>>()?;
    let mut message = format!("That would make a circle: {} is below ", names[0]);
    message.push_str(&names[1..].join(", which is below "));
    message.push('.');
    Err(CoreError::Invalid(message))
}

/// The owner first, then crew by name.
fn owners(conn: &Connection, issue: i64) -> Result<Vec<Person>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT coalesce(crew_id, 'owner') FROM issue_owners
         LEFT JOIN crew ON crew.id = crew_id
         WHERE issue_id = ?1 ORDER BY crew_id IS NOT NULL, name_key",
    )?;
    let mut rows = statement.query([issue])?;
    let mut owners = Vec::new();
    while let Some(row) = rows.next()? {
        let kept = match row.get_ref(0)?.as_i64() {
            Ok(id) => json!(id),
            Err(_) => json!("owner"),
        };
        owners.push(person(conn, &kept)?);
    }
    Ok(owners)
}

pub(crate) fn set_owners(
    tx: &Tx,
    issue: &Thing,
    rule: &Rule,
    to: &Value,
    purpose: Purpose,
) -> Result<(), CoreError> {
    // One that is finished goes on saying whose it was, also if that is somebody who is
    // retired by now.
    let anybody =
        matches!(purpose, Purpose::TakeBack { .. }) && finishes(&status_kind(tx.conn, issue.id)?);
    let diff: Diff = object(to).unwrap_or_default();
    let there = owners(tx.conn, issue.id)?;
    let mut off: Vec<Person> = Vec::new();
    let mut away = Vec::new();
    for named in &diff.remove {
        let person = person(tx.conn, named)?;
        if off.contains(&person) {
            continue;
        }
        if !there.contains(&person) {
            // Retirement took them off the list, but the gift still stands until this undo.
            if !person.retired
                || !matches!(purpose, Purpose::TakeBack { .. })
                || !crate::retired::left_with_it(tx.conn, issue.id, person.crew)?
            {
                continue;
            }
            away.push(person.kept());
        }
        off.push(person);
    }
    let mut on: Vec<Person> = Vec::new();
    for named in &diff.add {
        let person = person(tx.conn, named)?;
        let is_there = there.contains(&person) && !off.contains(&person);
        if !is_there && !on.contains(&person) {
            on.push(match purpose {
                _ if anybody => person,
                // Nobody chooses anybody here.
                Purpose::TakeBack { .. } if person.retired => {
                    return Err(CoreError::Invalid(format!(
                        "\"{}\" isn't in the crew any more. {} can't be reassigned to that agent. \
                         Nothing changed. Reinstate the agent first or choose the owners yourself.",
                        person.name, issue.name
                    )));
                }
                _ => person.can_be_chosen()?,
            });
        }
    }
    if on.is_empty() && off.is_empty() {
        return Ok(());
    }
    for person in &off {
        tx.conn.execute(
            "DELETE FROM issue_owners WHERE issue_id = ?1 AND crew_id IS ?2",
            params![issue.id, person.crew],
        )?;
    }
    for person in &on {
        tx.conn.execute(
            "INSERT INTO issue_owners(issue_id, crew_id) VALUES(?1, ?2)",
            params![issue.id, person.crew],
        )?;
    }
    touch(tx, issue.id)?;
    let kept = |people: &[Person]| -> Value { people.iter().map(Person::kept).collect() };
    let (on, off) = (kept(&on), kept(&off));
    let mut said = issue.said();
    if !away.is_empty() {
        said = said.note("away", Value::Null, json!(away));
    }
    said.field(
        Field::Owners,
        json!({ "add": off, "remove": on }),
        json!({ "add": on, "remove": off }),
    )
    .save(tx, rule.event)
}

/// One that is there already stays from when it is. One that comes back is as old as it was.
fn set_flag(tx: &Tx, issue: &Thing, rule: &Rule, to: &Value) -> Result<(), CoreError> {
    let before = issue.column(tx.conn, "flagged_at")?.as_i64();
    let after = match flag(to) {
        Some((true, at)) => at.or(before).or(Some(tx.now)),
        _ => None,
    };
    if before == after {
        return Ok(());
    }
    issue.store(tx, "flagged_at", &json!(after))?;
    let (before, after) = (flag_value(before), flag_value(after));
    touch(tx, issue.id)?;
    let said: Said = issue.said().field(Field::Flagged, before, after);
    said.save(tx, rule.event)
}

/// Takes the mark away that an issue is stuck, or puts back one that was taken away.
fn not_stuck(tx: &Tx, issue: &Thing, to: &Value) -> Result<(), CoreError> {
    if to.is_string() {
        return Err(CoreError::Invalid(
            "The reason why it is stuck can only be taken away by an edit. To give one, say that \
             it is stuck."
                .into(),
        ));
    }
    let stuck: Option<Stuck> = object(to);
    let sql = "SELECT kind FROM statuses JOIN issues ON status_id = statuses.id
               WHERE issues.id = ?1";
    let kind: String = tx.conn.query_row(sql, [issue.id], |r| r.get(0))?;
    if stuck.is_some() && finishes(&kind) {
        return Err(CoreError::Invalid(format!(
            "{} is finished, so it can't be stuck.",
            issue.name
        )));
    }
    set_stuck(tx, issue.id, stuck)
}
