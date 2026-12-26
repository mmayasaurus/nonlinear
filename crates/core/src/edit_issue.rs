//! Changing the fields of an issue.

use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::board::{by_hand, set_order};
use crate::edit::nobody_knows;
use crate::edit_events::Said;
use crate::edit_forms::{Diff, lines, object, status, texts};
use crate::edit_rules::Rule;
use crate::issues::{
    clean_area, clean_title, clean_touches, clean_type, find_issue, fits_description, issue_name,
    proof_level, same_issue, touch,
};
use crate::labels::{Labels, On, shown_now, worn};
use crate::lines::{as_seen as lines_as_seen, lines_now, set_lines};
use crate::people::{Person, person};
use crate::search;
use crate::stuck::{Stuck, set_stuck, stuck_now};
use crate::teams::{Way, finishes, status_to_choose, status_value};
use crate::things::{Thing, same};
use crate::{Change, CoreError, Field, Tx};

/// What is there, written as an edit takes it.
pub(crate) fn now(conn: &Connection, issue: &Thing, field: Field) -> Result<Value, CoreError> {
    let column = |name| issue.column(conn, name);
    Ok(match field {
        Field::Title => column("title")?,
        Field::Description => column("description")?,
        Field::Type => column("type")?,
        Field::Area => column("area")?,
        Field::Priority => column("priority")?,
        Field::Estimate => column("estimate")?,
        Field::DueOn => column("due_on")?,
        Field::Project => column("project_id")?,
        Field::ProofLevel => column("proof_level")?,
        Field::Order => column("board_order")?,
        Field::Status => conn.query_row(
            "SELECT status_id, finished_at FROM issues WHERE id = ?1",
            [issue.id],
            |r| Ok(status_value(r.get(0)?, r.get(1)?)),
        )?,
        Field::Parent => match column("parent_id")?.as_i64() {
            Some(parent) => json!(issue_name(conn, parent)?),
            None => Value::Null,
        },
        Field::Touches => serde_json::from_str(column("touches")?.as_str().unwrap_or("[]"))?,
        Field::Owners => {
            let owners = owners(conn, issue.id)?;
            owners.iter().map(|person| json!(person.name)).collect()
        }
        Field::Labels => shown_now(conn, On::Issue(issue.id))?,
        Field::DoneMeans => lines_now(conn, issue.id)?,
        Field::Flagged => json!(!column("flagged_at")?.is_null()),
        Field::NotStuck => json!(stuck_now(conn, issue.id)?),
        _ => return Err(nobody_knows(issue, field)),
    })
}

/// Whether what is there is what the asker saw, or already what they want.
pub(crate) fn as_seen(tx: &Tx, issue: &Thing, change: &Change) -> Result<bool, CoreError> {
    let conn = tx.conn;
    let (from, to) = (&change.from, &change.to);
    let there = |seen: &Value| -> Result<bool, CoreError> {
        let now = now(conn, issue, change.field)?;
        Ok(match change.field {
            // Whoever saw only the number, or only the reason, saw enough.
            Field::Status if seen.is_number() => {
                status(seen).map(|then| then.status) == status(&now).map(|then| then.status)
            }
            Field::NotStuck if seen.is_string() => now["reason"] == *seen,
            // It may be called by an ID that it had before.
            Field::Parent => match (seen.as_str(), now.as_str()) {
                (Some(seen), Some(now)) => same_issue(conn, seen, now)?,
                (seen, now) => seen == now,
            },
            _ => same(&now, seen),
        })
    };
    match change.field {
        // Two who change different ones don't undo each other.
        Field::Owners => Ok(true),
        Field::Labels => {
            let (Some(seen), Some(diff)) = (object::<Diff>(from), object::<Diff>(to)) else {
                return Ok(true);
            };
            let labels = labels(tx, issue)?;
            Ok(!labels.takes_more_off(&labels.asked(&diff)?, &diff, &seen))
        }
        Field::DoneMeans => lines_as_seen(conn, issue.id, &lines(from).unwrap_or_default()),
        _ => Ok(there(from)? || there(to)?),
    }
}

fn labels(tx: &Tx, issue: &Thing) -> Result<Labels, CoreError> {
    let mut labels = Labels::of_team(tx.conn, issue.as_issue().team)?;
    labels.worn = worn(tx.conn, On::Issue(issue.id))?;
    Ok(labels)
}

/// Makes the changes to one issue.
pub(crate) fn make(
    tx: &Tx,
    issue: &Thing,
    changes: &[(&'static Rule, &Change)],
) -> Result<(), CoreError> {
    let place = changes
        .iter()
        .find(|(_, change)| change.field == Field::Order)
        .and_then(|(_, change)| change.to.as_f64());
    for (rule, change) in changes {
        set(tx, issue, rule, change, place)?;
    }
    Ok(())
}

/// Makes one of them. `place` is where in its column the same edit puts it.
fn set(
    tx: &Tx,
    issue: &Thing,
    rule: &Rule,
    change: &Change,
    place: Option<f64>,
) -> Result<(), CoreError> {
    let (field, to) = (change.field, &change.to);
    let text = to.as_str();
    let (column, value) = match field {
        Field::Title => ("title", json!(clean_title(text.unwrap_or_default())?)),
        Field::Description => {
            fits_description(text.unwrap_or_default())?;
            ("description", to.clone())
        }
        Field::Type => ("type", json!(clean_type(text)?)),
        Field::Area => ("area", json!(clean_area(text)?)),
        Field::Priority => ("priority", to.clone()),
        Field::Estimate => ("estimate", to.clone()),
        Field::DueOn => ("due_on", to.clone()),
        Field::ProofLevel => return set_proof_level(tx, issue, rule, to),
        Field::Project => {
            if let Some(project) = to.as_i64() {
                in_this_team(tx, issue, project)?;
            }
            ("project_id", to.clone())
        }
        Field::Touches => {
            let paths = texts(to).unwrap_or_default();
            let before = now(tx.conn, issue, field)?;
            let after = json!(clean_touches(&paths)?);
            if before != after {
                issue.store(tx, "touches", &after)?;
                touch(tx, issue.id)?;
                let said = issue.said().field(field, before, after);
                said.save(tx, rule.event)?;
            }
            return Ok(());
        }
        Field::Status => return set_status(tx, issue, to, place),
        // One that comes with a status was put there already.
        Field::Order => return set_order(tx, issue.id, to.as_f64().unwrap_or_default()),
        Field::Parent => return set_parent(tx, issue, rule, text),
        Field::Owners => return set_owners(tx, issue, rule, to),
        Field::Labels => {
            let diff: Diff = object(to).unwrap_or_default();
            let mut labels = labels(tx, issue)?;
            let swap = labels.asked(&diff)?;
            if labels.swap_on_issue(tx, &issue.as_issue(), swap)? {
                touch(tx, issue.id)?;
            }
            return Ok(());
        }
        Field::DoneMeans => {
            return set_lines(tx, &issue.as_issue(), &lines(to).unwrap_or_default());
        }
        Field::Flagged => return set_flag(tx, issue, rule, *to == json!(true)),
        Field::NotStuck => return not_stuck(tx, issue, to),
        _ => return Err(nobody_knows(issue, field)),
    };
    if issue.set_column(tx, rule.event, field, column, value)? {
        touch(tx, issue.id)?;
        if matches!(field, Field::Title | Field::Description) {
            search::refresh_issue(tx.conn, issue.id)?;
        }
    }
    Ok(())
}

/// The history says which level counted before and which does now. Without one of its own
/// that is what the team's rules say.
fn set_proof_level(tx: &Tx, issue: &Thing, rule: &Rule, to: &Value) -> Result<(), CoreError> {
    let own = issue.column(tx.conn, "proof_level")?;
    if own == *to {
        return Ok(());
    }
    let before = proof_level(tx.conn, issue.id)?;
    issue.store(tx, "proof_level", to)?;
    touch(tx, issue.id)?;
    let after = proof_level(tx.conn, issue.id)?;
    issue
        .said()
        .note("proof_level", json!(before), json!(after))
        .field(Field::ProofLevel, own, to.clone())
        .save(tx, rule.event)
}

fn set_status(tx: &Tx, issue: &Thing, to: &Value, order: Option<f64>) -> Result<(), CoreError> {
    let Some(then) = status(to) else {
        return Err(nobody_knows(issue, Field::Status));
    };
    let status = status_to_choose(tx.conn, &issue.as_issue(), then.status)?;
    let way = Way {
        order,
        finished_at: then.finished_at,
        ..Way::default()
    };
    by_hand(tx, issue.id, &status, way)
}

fn in_this_team(tx: &Tx, issue: &Thing, project: i64) -> Result<(), CoreError> {
    let there: bool = tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM projects
             WHERE id = ?1 AND team_id = ?2 AND trashed_at IS NULL)",
        params![project, issue.team],
        |r| r.get(0),
    )?;
    if there {
        return Ok(());
    }
    Err(CoreError::NotFound(format!(
        "There is no project {project} in the team of {}.",
        issue.name
    )))
}

fn set_parent(tx: &Tx, issue: &Thing, rule: &Rule, to: Option<&str>) -> Result<(), CoreError> {
    let parent = to.map(|id| find_issue(tx.conn, id)).transpose()?;
    let before = issue.column(tx.conn, "parent_id")?;
    let after = json!(parent.as_ref().map(|parent| parent.id));
    if before == after {
        return Ok(());
    }
    if let Some(parent) = &parent {
        not_below(tx, issue, parent.id)?;
    }
    let name = now(tx.conn, issue, Field::Parent)?;
    issue.store(tx, "parent_id", &after)?;
    touch(tx, issue.id)?;
    issue
        .said()
        // Both of them count what is below them.
        .note("parent", before, after)
        .field(Field::Parent, name, json!(parent.map(|parent| parent.name)))
        .save(tx, rule.event)
}

/// Refuses a parent that is the issue itself or somewhere below it.
fn not_below(tx: &Tx, issue: &Thing, parent: i64) -> Result<(), CoreError> {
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

fn set_owners(tx: &Tx, issue: &Thing, rule: &Rule, to: &Value) -> Result<(), CoreError> {
    let diff: Diff = object(to).unwrap_or_default();
    let there = owners(tx.conn, issue.id)?;
    let mut off: Vec<Person> = Vec::new();
    for named in &diff.remove {
        let person = person(tx.conn, named)?;
        if there.contains(&person) && !off.contains(&person) {
            off.push(person);
        }
    }
    let mut on: Vec<Person> = Vec::new();
    for named in &diff.add {
        let person = person(tx.conn, named)?;
        let is_there = there.contains(&person) && !off.contains(&person);
        if !is_there && !on.contains(&person) {
            on.push(person.can_be_chosen()?);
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
    issue
        .said()
        .field(
            Field::Owners,
            json!({ "add": off, "remove": on }),
            json!({ "add": on, "remove": off }),
        )
        .save(tx, rule.event)
}

fn set_flag(tx: &Tx, issue: &Thing, rule: &Rule, flagged: bool) -> Result<(), CoreError> {
    let before = now(tx.conn, issue, Field::Flagged)?;
    let after = json!(flagged);
    if before == after {
        return Ok(());
    }
    issue.store(tx, "flagged_at", &json!(flagged.then_some(tx.now)))?;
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
