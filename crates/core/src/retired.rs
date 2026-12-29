//! Retiring somebody and bringing them back. Nothing of what they did changes: their name
//! stays on all of it.

use rusqlite::{Connection, OptionalExtension, Params, params};
use serde_json::json;

use crate::claims::holding;
use crate::crew::end_all;
use crate::edit::now;
use crate::edit_events::Said;
use crate::edit_rules::Kind;
use crate::issues::{issue_name, touch};
use crate::left_out::is_in_the_crew_again;
use crate::store::newest_event;
use crate::teams::open_condition;
use crate::things::Thing;
use crate::undo::who_changed;
use crate::undo_rules::held_after;
use crate::views::shown;
use crate::{Actor, ChangedSince, CoreError, Field, TrashKind, Tx};

/// Takes a crew member out of the crew. Its work ends as if it had let go of it, and only
/// its companion can still say whether the program is open.
pub(crate) fn retire(tx: &Tx, crew: i64) -> Result<(), CoreError> {
    let had = holding(tx.conn, TrashKind::Crew, crew)?;
    let had: Vec<&str> = had.iter().map(|one| one.id.as_str()).collect();
    end_all(tx, crew)?;
    owns_no_open_issue(tx, crew)?;
    tx.conn.execute(
        "UPDATE crew_keys SET revoked_at = ?1 WHERE crew_id = ?2 AND revoked_at IS NULL",
        params![tx.now, crew],
    )?;
    tx.conn.execute(
        "UPDATE crew SET trashed_at = ?1 WHERE id = ?2",
        params![tx.now, crew],
    )?;
    Said::of("crew", crew)
        .note("issues", json!(had), json!([]))
        .save(tx, "crew.retire")
}

/// Puts a crew member back into the crew, without a key. Whoever keeps the file with the
/// keys gives it a new one. What it had stays where it went.
pub(crate) fn bring_back(tx: &Tx, crew: i64) -> Result<(), CoreError> {
    tx.conn
        .execute("UPDATE crew SET trashed_at = NULL WHERE id = ?1", [crew])?;
    // If Nonlinear went back to a backup that has them as retired, that is over now.
    let key = "SELECT name_key FROM crew WHERE id = ?1";
    let key: Option<String> = tx.conn.query_row(key, [crew], |r| r.get(0)).optional()?;
    if let Some(key) = key {
        is_in_the_crew_again(tx, &key)?;
    }
    // An old list may name an account that never existed. Leave the choice to the owner.
    if !crate::accounts::without_account(tx.conn, &[crew])?.is_empty() {
        tx.conn
            .execute("UPDATE crew SET account_label = NULL WHERE id = ?1", [crew])?;
    }
    Said::of("crew", crew).save(tx, "crew.bring_back")
}

/// Takes everybody who is retired off a finished issue that is about to be opened again.
/// Before that, so that it is finished again by the time that they come back, if it is taken
/// back.
pub(crate) fn owned_by_somebody_here(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    let sql = "SELECT crew_id FROM issue_owners JOIN crew ON crew.id = crew_id
               WHERE issue_id = ?1 AND trashed_at IS NOT NULL ORDER BY crew_id";
    let gone = numbers(tx.conn, sql, [issue])?;
    if gone.is_empty() {
        return Ok(());
    }
    own_no_more(tx, issue, &gone)
}

/// Whoever does something next has to be somebody who is there. A finished issue still says
/// whose it was.
fn owns_no_open_issue(tx: &Tx, crew: i64) -> Result<(), CoreError> {
    open_ones_of(tx.conn, crew)?
        .into_iter()
        .try_for_each(|issue| own_no_more(tx, issue, &[crew]))
}

fn open_ones_of(conn: &Connection, crew: i64) -> Result<Vec<i64>, CoreError> {
    let sql = format!(
        "SELECT issue_id FROM issue_owners JOIN issues ON issues.id = issue_id
         JOIN statuses ON statuses.id = status_id WHERE crew_id = ?1 AND {} ORDER BY issue_id",
        open_condition("kind")
    );
    numbers(conn, &sql, [crew])
}

fn own_no_more(tx: &Tx, issue: i64, crew: &[i64]) -> Result<(), CoreError> {
    tx.conn.execute(
        "DELETE FROM issue_owners WHERE issue_id = ?1
             AND crew_id IN (SELECT value FROM json_each(?2))",
        params![issue, json!(crew).to_string()],
    )?;
    owned(tx, issue, &[], crew)
}

/// Says who owns an issue now that didn't before, and who doesn't any more.
fn owned(tx: &Tx, issue: i64, on: &[i64], off: &[i64]) -> Result<(), CoreError> {
    touch(tx, issue)?;
    Said::of_issue(issue)
        // Opening a finished issue from the status menu is itself an edit.
        .note("automatic", json!(null), json!(true))
        .field(
            Field::Owners,
            json!({ "add": off, "remove": on }),
            json!({ "add": on, "remove": off }),
        )
        .save(tx, "issue.owners")
}

// ---- When that is taken back ----

/// Retires somebody whose return is taken back, which was `event` in this step. `name` is what a
/// sentence calls them. Says which open issues they own no more by that. Whoever takes it back
/// has only seen an older line of the history, so what they were given since is asked about.
pub(crate) fn retire_again(
    tx: &Tx,
    name: &str,
    crew: i64,
    event: i64,
    step: &[i64],
) -> Result<(String, Vec<ChangedSince>), CoreError> {
    let conn = tx.conn;
    let last = newest_event(conn)?;
    let who = shown(conn, Actor::Crew(crew).author()?)?;
    let came_with_them = turned_in(conn, step, crew, "add")?;
    let (mut over, mut names) = (Vec::new(), Vec::new());
    for issue in open_ones_of(conn, crew)? {
        let what = issue_name(conn, issue)?;
        names.push(what.clone());
        if came_with_them.contains(&issue) {
            continue;
        }
        // It can be in the trash. They own it all the same.
        let thing = Thing {
            kind: Kind::Issue,
            id: issue,
            team: None,
            name: what.clone(),
            issue: Some(issue),
        };
        let owners: Vec<String> = serde_json::from_value(now(conn, &thing, Field::Owners)?)?;
        let others = owners.iter().filter(|owner| **owner != who);
        let others: Vec<&str> = others.map(String::as_str).collect();
        let (by, at) = who_changed(conn, [event, last], &thing, Field::Owners)?;
        over.push(ChangedSince {
            also: Some(format!("{who} owns {what} by now, and that would end.")),
            what,
            field: Some(Field::Owners),
            called: Field::Owners.called().into(),
            now: Some(owners.join(", ")),
            back: (!others.is_empty()).then(|| others.join(", ")),
            by,
            at,
        });
    }
    retire(tx, crew)?;
    let no_more = match names.as_slice() {
        [] => String::new(),
        [one] => format!(" It doesn't own {one} any more."),
        all => format!(" It doesn't own these any more: {}.", all.join(", ")),
    };
    Ok((format!("{name} is retired again.{no_more}"), over))
}

/// Whether an entry is about what somebody owns who would be retired again.
pub(crate) fn is_about_an_owner(one: &ChangedSince) -> bool {
    one.field == Some(Field::Owners) && one.also.is_some()
}

/// Puts somebody back into the crew who was retired in this step, and says so. If that was
/// itself an undo, they get back what they owned unless a different choice of owners stands.
pub(crate) fn bring_back_again(
    tx: &Tx,
    name: &str,
    crew: i64,
    step: &[i64],
) -> Result<String, CoreError> {
    let conn = tx.conn;
    bring_back(tx, crew)?;
    let mut said = format!(
        "{name} is back in the crew. Its key is a new one, and what it had stays where it went."
    );
    let (mut again, mut others, mut nobody) = (Vec::new(), Vec::new(), Vec::new());
    let then = step.iter().max().copied().unwrap_or_default();
    let last = tx.call.map_or(i64::MAX, |call| call.step - 1);
    for issue in turned_in(conn, step, crew, "remove")? {
        // A finished one can have gone back to them in the meantime.
        let owners = "SELECT count(*) > 0, count(*) FILTER (WHERE crew_id = ?2) > 0
                      FROM issue_owners WHERE issue_id = ?1";
        let (has_owner, theirs): (bool, bool) =
            conn.query_row(owners, [issue, crew], |r| Ok((r.get(0)?, r.get(1)?)))?;
        if theirs {
            again.push(issue_name(conn, issue)?);
            continue;
        }
        if owners_chosen_since(conn, issue, crew, then, last)? {
            let kept = if has_owner { &mut others } else { &mut nobody };
            kept.push(issue_name(conn, issue)?);
            continue;
        }
        conn.execute(
            "INSERT INTO issue_owners(issue_id, crew_id) VALUES(?1, ?2)",
            [issue, crew],
        )?;
        owned(tx, issue, &[crew], &[])?;
        again.push(issue_name(conn, issue)?);
    }
    if !again.is_empty() {
        said.push_str(&format!(
            " Only this is its own again: {}.",
            again.join(", ")
        ));
    }
    match others.as_slice() {
        [] => {}
        [one] => said.push_str(&format!(" {one} stays with those who own it now.")),
        all => said.push_str(&format!(
            " {} stay with those who own them now.",
            all.join(", ")
        )),
    }
    if !nobody.is_empty() {
        said.push_str(&format!(" Nobody owns {} now.", nobody.join(", ")));
    }
    Ok(said)
}

/// Whether the last change about this agent on this issue took it off because it left.
/// Before the mark, the retirement itself was recorded later in the same step.
/// A step's lines are consecutive, so the first line outside it ends the search.
pub(crate) fn left_with_it(
    conn: &Connection,
    issue: i64,
    crew: Option<i64>,
) -> Result<bool, CoreError> {
    let sql = format!(
        "SELECT EXISTS(
             SELECT 1 FROM (
                 SELECT id, step, issue_id, after FROM events
                 WHERE issue_id = ?1 AND kind = 'issue.owners'
                   AND EXISTS(SELECT 1 FROM json_tree(after, '$.fields.owners') WHERE atom = ?2)
                 ORDER BY id DESC LIMIT 1
             ) it
             WHERE EXISTS(SELECT 1 FROM json_each(it.after, '$.fields.owners.remove') WHERE value = ?2)
               AND ({} OR it.step = (
                   SELECT step FROM events WHERE id > it.id
                     AND (step IS NOT it.step OR (kind = 'crew.retire' AND after ->> 'crew' = ?2))
                   ORDER BY id LIMIT 1)))",
        automatic_removal(),
    );
    Ok(conn.query_row(&sql, params![issue, crew], |r| r.get(0))?)
}

/// Older lines have no mark. Opening an issue took off only retired agents,
/// immediately before the status changed. A hand edit can be in the same step.
fn automatic_removal() -> String {
    format!(
        "it.after ->> 'automatic' IS NOT NULL OR EXISTS (
             SELECT 1 FROM events n WHERE n.id = it.id + 1 AND n.step = it.step
               AND n.issue_id = it.issue_id AND n.kind = 'issue.status'
               AND NOT ({}) AND {}
               AND json_array_length(it.after, '$.fields.owners.add') = 0
               AND NOT EXISTS (
                   SELECT 1 FROM json_each(it.after, '$.fields.owners.remove') off
                   WHERE (SELECT kind FROM events WHERE id < it.id
                          AND kind IN ('crew.retire', 'crew.bring_back')
                          AND after ->> 'crew' = off.value ORDER BY id DESC LIMIT 1)
                         IS NOT 'crew.retire'))",
        open_condition("(n.before ->> 'kind')"),
        open_condition("(n.after ->> 'kind')"),
    )
}

/// A new choice of owners stands even if it left the issue with nobody. A choice
/// from before the agent left can change only this agent's own part of the list.
fn owners_chosen_since(
    conn: &Connection,
    issue: i64,
    crew: i64,
    then: i64,
    last: i64,
) -> Result<bool, CoreError> {
    let sql = format!(
        "SELECT it.step, max(EXISTS(SELECT 1 FROM json_each(it.after, '$.fields.owners.add')
                                    WHERE value = ?2)),
                         max(EXISTS(SELECT 1 FROM json_each(it.after, '$.fields.owners.remove')
                                    WHERE value = ?2))
         FROM events it WHERE it.issue_id = ?1 AND it.kind = 'issue.owners' AND it.op = 'edit'
           AND NOT ({}) GROUP BY it.step",
        automatic_removal(),
    );
    let mut statement = conn.prepare(&sql)?;
    let mut rows = statement.query([issue, crew])?;
    while let Some(row) = rows.next()? {
        let (choice, gave_it, took_it): (i64, bool, bool) = (row.get(0)?, row.get(1)?, row.get(2)?);
        let holds = held_after(conn, choice, last)?;
        let counts = if holds {
            choice > then || took_it
        } else {
            gave_it
        };
        if counts && holds != held_after(conn, choice, then)? {
            return Ok(true);
        }
    }
    Ok(false)
}

/// The issues that somebody got in a step that took something back, or that they lost in it:
/// `how` is what the history calls that.
fn turned_in(conn: &Connection, step: &[i64], crew: i64, how: &str) -> Result<Vec<i64>, CoreError> {
    let sql = "SELECT issue_id FROM events
               WHERE id IN (SELECT value FROM json_each(?1)) AND op = 'undo'
                 AND kind = 'issue.owners' AND EXISTS(
                     SELECT 1 FROM json_each(after, '$.fields.owners.' || ?3) WHERE value = ?2)
               ORDER BY id";
    numbers(conn, sql, params![json!(step).to_string(), crew, how])
}

fn numbers(conn: &Connection, sql: &str, values: impl Params) -> Result<Vec<i64>, CoreError> {
    let mut statement = conn.prepare(sql)?;
    let numbers = statement.query_map(values, |r| r.get(0))?;
    Ok(numbers.collect::<Result<_, _>>()?)
}
