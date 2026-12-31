//! Milestones: parts of a project with an end of their own. And which project waits for which.

use nonlinear_wire::{DueBy, Milestone, MilestoneForm, SavedMilestone, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::access::visible_projects;
use crate::edit::Purpose;
use crate::edit_forms::{Diff, is_day, object};
use crate::edit_rules::Rule;
use crate::issues::clean_title;
use crate::sizes::{LINE, SHORTER, at_most};
use crate::things::Thing;
use crate::trash::Binned;
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, Field, Store, TrashKind, Tx, What};

/// The milestone that an issue `i` shows, as a value in a query. One of another project than the
/// issue's, or one in the trash, isn't shown, and is there again once that is taken back.
pub(crate) const SHOWN: &str =
    "(SELECT shown.id FROM milestones shown WHERE shown.id = i.milestone_id
    AND shown.project_id = i.project_id AND shown.trashed_at IS NULL)";

impl Store {
    /// Adds a milestone, changes one, or gives it another place: before that other one, or last.
    /// Owner only.
    pub fn save_milestone(
        &self,
        ctx: &Ctx,
        from: Option<&MilestoneForm>,
        to: &MilestoneForm,
        before: Option<i64>,
    ) -> Result<SavedMilestone, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner changes milestones. Leave a comment to suggest a change.".into(),
            ));
        }
        self.write(ctx, "save_milestone", &(from, to, before), |tx| {
            let at = crate::store::newest_event(tx.conn)?;
            let id = save(tx, from, to.clone(), before)?;
            Ok(SavedMilestone {
                id,
                events: crate::undo_rules::events_of_step(tx.conn, at)?,
            })
        })
    }
}

/// How its due date is said, from the word in the database. The table takes no other.
fn due_by(word: String) -> DueBy {
    serde_json::from_value(json!(word)).unwrap_or_default()
}

/// The milestones of some projects, those of each in their order.
pub(crate) fn list(conn: &Connection, projects: &[i64]) -> Result<Vec<Milestone>, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT m.id, m.project_id, m.name, m.note, m.due_on, m.due_by,
             count(s.id), count(iif(s.kind IN ('progress','review','needs_check'), 1, NULL)),
             count(iif(s.kind = 'done', 1, NULL)), max(iif(s.kind = 'done', i.finished_at, NULL))
         FROM milestones m
         LEFT JOIN issues i ON i.milestone_id = m.id AND i.project_id = m.project_id AND i.trashed_at IS NULL
             AND i.team_id IN (SELECT id FROM teams WHERE trashed_at IS NULL)
         LEFT JOIN statuses s ON s.id = i.status_id AND s.kind NOT IN ('canceled','duplicate')
         WHERE m.trashed_at IS NULL AND m.project_id IN (SELECT value FROM json_each(?1))
         GROUP BY m.id ORDER BY m.project_id, m.position, m.id",
    )?;
    let zone = jiff::tz::TimeZone::system();
    let mut rows = query.query([json!(projects).to_string()])?;
    let mut all = Vec::new();
    while let Some(r) = rows.next()? {
        let (issues, done): (u32, u32) = (r.get(6)?, r.get(8)?);
        let last: Option<i64> = r.get(9)?;
        all.push(Milestone {
            id: r.get(0)?,
            project: r.get(1)?,
            name: r.get(2)?,
            note: r.get(3)?,
            due_on: r.get(4)?,
            due_by: due_by(r.get(5)?),
            all: issues,
            begun: r.get(7)?,
            done,
            finished_on: last
                .filter(|_| issues == done)
                .and_then(|at| crate::days::day_of(at, &zone))
                .map(|day| day.to_string()),
        });
    }
    Ok(all)
}

fn form(one: &Milestone) -> MilestoneForm {
    MilestoneForm {
        id: one.id,
        project: one.project,
        name: one.name.clone(),
        note: one.note.clone(),
        due_on: one.due_on.clone(),
        due_by: one.due_by,
    }
}

fn stale() -> CoreError {
    CoreError::Invalid("The milestones changed. Review them and try again.".into())
}

fn save(
    tx: &Tx,
    from: Option<&MilestoneForm>,
    mut to: MilestoneForm,
    before: Option<i64>,
) -> Result<i64, CoreError> {
    // Refused if the project is in the trash.
    Thing::find(tx.conn, &What::Project(to.project))?;
    let mut all: Vec<MilestoneForm> = list(tx.conn, &[to.project])?.iter().map(form).collect();
    let old = all.iter().position(|one| one.id == to.id);
    if (to.id == 0) != from.is_none() || old.map(|i| &all[i]) != from {
        return Err(stale());
    }
    to.name = clean_title(&to.name)?.to_owned();
    to.note = to.note.trim().to_owned();
    at_most(LINE, &to.note, "A note on a milestone", SHORTER)?;
    match &to.due_on {
        Some(day) if !is_day(&json!(day)) => {
            return Err(CoreError::Invalid(
                "Write the due date as a day such as 2026-12-31.".into(),
            ));
        }
        Some(_) => {}
        None => to.due_by = DueBy::Day,
    }
    if all
        .iter()
        .any(|one| one.id != to.id && name_key(&one.name) == name_key(&to.name))
    {
        return Err(CoreError::Invalid(
            "This project already has a milestone with that name. Choose a different name.".into(),
        ));
    }
    let was = old.and_then(|i| all.get(i + 1)).map(|one| one.id);
    if from == Some(&to) && was == before {
        return Ok(to.id);
    }
    if let Some(i) = old {
        all.remove(i);
    }
    let place = match before {
        Some(id) => all.iter().position(|one| one.id == id).ok_or_else(stale)?,
        None => all.len(),
    };
    let word = json!(to.due_by);
    if to.id == 0 {
        tx.conn.execute(
            "INSERT INTO milestones(project_id, name, note, due_on, due_by, position)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                to.project,
                to.name,
                to.note,
                to.due_on,
                word.as_str(),
                place as i64
            ],
        )?;
        to.id = tx.conn.last_insert_rowid();
    } else {
        tx.conn.execute(
            "UPDATE milestones SET name = ?2, note = ?3, due_on = ?4, due_by = ?5 WHERE id = ?1",
            params![to.id, to.name, to.note, to.due_on, word.as_str()],
        )?;
    }
    all.insert(place, to.clone());
    for (i, one) in all.iter().enumerate() {
        tx.conn.execute(
            "UPDATE milestones SET position = ?2 WHERE id = ?1 AND position <> ?2",
            (one.id, i as i64),
        )?;
    }
    let side = |one: &MilestoneForm, next: Option<i64>| json!({ "milestone": one.id, "name": one.name, "value": one, "before": next });
    tx.event(
        "milestone.save",
        None,
        from.map_or(Value::Null, |one| side(one, was)),
        side(&to, before),
    )?;
    Ok(to.id)
}

/// A name that another one has taken meanwhile would be there twice.
pub(crate) fn can_restore(conn: &Connection, id: i64) -> Result<(), CoreError> {
    let (project, name): (i64, String) = conn.query_row(
        "SELECT project_id, name FROM milestones WHERE id = ?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if list(conn, &[project])?
        .iter()
        .any(|one| name_key(&one.name) == name_key(&name))
    {
        return Err(CoreError::Invalid(
            "Its project already has another milestone with that name. Rename that one first."
                .into(),
        ));
    }
    Ok(())
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let from: MilestoneForm = serde_json::from_value(event.after["value"].clone())?;
    if event.before.is_null() {
        let now = list(tx.conn, &[from.project])?;
        if !now.iter().any(|one| form(one) == from) {
            return Err(stale());
        }
        let item = Binned::numbered(tx.conn, TrashKind::Milestone, from.id)?.outside(tx.conn)?;
        crate::trash::put_in(tx, &item, None)?;
        return Ok("Moved the milestone to Trash.".into());
    }
    // The one that it stood before can be gone by now. Then it stands last.
    let before = event.before["before"].as_i64();
    let there = list(tx.conn, &[from.project])?;
    let before = before.filter(|id| there.iter().any(|one| one.id == *id));
    save(
        tx,
        Some(&from),
        serde_json::from_value(event.before["value"].clone())?,
        before,
    )?;
    Ok("Restored the milestone.".into())
}

/// Whether an issue may be in this milestone: only in one of its own project.
pub(crate) fn fits_issue(
    conn: &Connection,
    milestone: i64,
    project: Option<i64>,
    issue: &str,
) -> Result<(), CoreError> {
    let found: Option<(i64, bool)> = conn
        .query_row(
            "SELECT project_id, trashed_at IS NOT NULL FROM milestones WHERE id = ?1",
            [milestone],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    match found {
        None => Err(CoreError::NotFound(format!(
            "There is no milestone number {milestone}."
        ))),
        Some((_, true)) => Err(CoreError::NotFound("The milestone is in Trash.".into())),
        Some((of, _)) if Some(of) != project => Err(CoreError::Invalid(format!(
            "That milestone belongs to another project. Move {issue} to that project first, or \
             choose a milestone of its own project."
        ))),
        Some(_) => Ok(()),
    }
}

// ---- Which project waits for which ----

/// The projects that this one waits for, without those in the trash or of a team there. The others that are over
/// hold nobody back, but stay on the list.
pub(crate) fn waits_for(conn: &Connection, project: i64) -> Result<Vec<i64>, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT first_id FROM project_links JOIN projects p ON p.id = first_id
         JOIN teams t ON t.id = p.team_id
         WHERE then_id = ?1 AND p.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY first_id",
    )?;
    let all = query
        .query_map([project], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(all)
}

/// Whether the project of an issue `i` waits for another one that isn't over, as a condition.
pub(crate) const HELD_BACK: &str = "EXISTS(SELECT 1 FROM project_links l JOIN projects first ON first.id = l.first_id
    JOIN teams ft ON ft.id = first.team_id
    WHERE l.then_id = i.project_id AND first.trashed_at IS NULL AND ft.trashed_at IS NULL AND first.state NOT IN ('completed', 'canceled'))";

/// The milestone that comes first in the project of an issue `i` and isn't finished: the present one.
pub(crate) const PRESENT: &str = "(SELECT m.id FROM milestones m WHERE m.project_id = i.project_id AND m.trashed_at IS NULL
    AND (EXISTS(SELECT 1 FROM issues o JOIN statuses os ON os.id = o.status_id WHERE o.milestone_id = m.id
             AND o.project_id = m.project_id AND o.trashed_at IS NULL
             AND o.team_id IN (SELECT id FROM teams WHERE trashed_at IS NULL) AND os.kind NOT IN ('done', 'canceled', 'duplicate'))
         OR NOT EXISTS(SELECT 1 FROM issues o JOIN statuses os ON os.id = o.status_id WHERE o.milestone_id = m.id
             AND o.project_id = m.project_id AND o.trashed_at IS NULL
             AND o.team_id IN (SELECT id FROM teams WHERE trashed_at IS NULL) AND os.kind = 'done'))
    ORDER BY m.position, m.id LIMIT 1)";

/// The names of the projects that hold this one back now. Those that an agent may not see are only counted.
/// And whether any of the names came from outside.
pub(crate) fn held_back_by(
    conn: &Connection,
    actor: Actor,
    project: i64,
) -> Result<(Vec<String>, bool), CoreError> {
    let mut first = Vec::new();
    for id in waits_for(conn, project)? {
        let sql = "SELECT state IN ('completed', 'canceled') FROM projects WHERE id = ?1";
        if !conn.query_row(sql, [id], |r| r.get(0))? {
            first.push(id);
        }
    }
    let (mut names, mut outside) = (Vec::new(), false);
    if first.is_empty() {
        return Ok((names, outside));
    }
    for one in visible_projects(conn, actor)? {
        if first.contains(&one.id) {
            outside |= crate::imported::from_outside(conn, "project", one.id)?;
            names.push(one.name);
        }
    }
    if names.len() < first.len() {
        names.push(nonlinear_wire::not_seen(
            first.len() - names.len(),
            !names.is_empty(),
        ));
    }
    Ok((names, outside))
}

pub(crate) fn set_waits_for(
    tx: &Tx,
    project: &Thing,
    rule: &Rule,
    to: &Value,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let diff: Diff = object(to).unwrap_or_default();
    let (mut added, mut removed) = (Vec::new(), Vec::new());
    for first in diff.remove.iter().filter_map(Value::as_i64) {
        if tx.conn.execute(
            "DELETE FROM project_links WHERE then_id = ?1 AND first_id = ?2",
            (project.id, first),
        )? > 0
        {
            removed.push(first);
        }
    }
    for first in diff.add.iter().filter_map(Value::as_i64) {
        // One that has gone meanwhile stays away when a change is taken back.
        match Thing::find(tx.conn, &What::Project(first)) {
            Ok(_) => {}
            Err(CoreError::NotFound(_)) if matches!(purpose, Purpose::TakeBack { .. }) => continue,
            Err(error) => return Err(error),
        }
        if first == project.id {
            return Err(CoreError::Invalid(
                "A project can’t depend on itself.".into(),
            ));
        }
        if let Some(way) = way_round(tx.conn, first, project.id)? {
            return Err(CoreError::Invalid(format!(
                "These projects would wait for each other: {way}. Remove one of those dependencies \
                 first."
            )));
        }
        if tx.conn.execute(
            "INSERT OR IGNORE INTO project_links(first_id, then_id) VALUES(?1, ?2)",
            (first, project.id),
        )? > 0
        {
            added.push(first);
        }
    }
    if added.is_empty() && removed.is_empty() {
        return Ok(());
    }
    let side = |add: &[i64], remove: &[i64]| json!({ "add": add, "remove": remove });
    project
        .said()
        .field(
            Field::WaitsFor,
            side(&removed, &added),
            side(&added, &removed),
        )
        .save(tx, rule.event)
}

/// The names along the way from a project to another one that it waits for in the end, that one
/// first and last. Nothing if it doesn't.
fn way_round(conn: &Connection, from: i64, to: i64) -> Result<Option<String>, CoreError> {
    let mut query = conn.prepare_cached("SELECT first_id FROM project_links WHERE then_id = ?1")?;
    // Each project that was reached, with the one that it was reached from.
    let mut reached = vec![(from, None)];
    let mut at = 0;
    while let Some(&(id, _)) = reached.get(at) {
        if id == to {
            let mut names = Vec::new();
            let mut one = Some(at);
            while let Some(i) = one {
                let (id, before) = reached[i];
                names.push(name(conn, id)?);
                one = before;
            }
            names.reverse();
            names.insert(0, name(conn, to)?);
            return Ok(Some(names.join(" → ")));
        }
        for next in query.query_map([id], |r| r.get(0))? {
            let next = next?;
            if !reached.iter().any(|(there, _)| *there == next) {
                reached.push((next, Some(at)));
            }
        }
        at += 1;
    }
    Ok(None)
}

fn name(conn: &Connection, project: i64) -> Result<String, CoreError> {
    let sql = "SELECT name FROM projects WHERE id = ?1";
    Ok(conn.query_row(sql, [project], |r| r.get(0))?)
}
