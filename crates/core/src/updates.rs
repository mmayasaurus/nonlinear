//! The overview of a project, and what was said about how it is going.
//!
//! An update has three parts that never mix: what somebody chose ("On track"), their words, and
//! what Nonlinear counted. An agent writes a draft, and only the owner publishes one. What was
//! counted is kept as it was then, because a reader has to find what was read. The next count begins
//! right after the last event of that one, so nothing is counted twice and nothing is missed.

use std::collections::HashMap;

use nonlinear_wire::{
    HealthSaid, LateMilestone, Milestone, PlannedProject, ProjectHealth, ProjectPlan,
    ProjectUpdate, UpdateDraft, UpdateFacts, name_key,
};
use rusqlite::{Connection, OptionalExtension, Params, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::sizes::{LONG, SHORTER, at_most};
use crate::store::newest_event;
use crate::things::Thing;
use crate::views::shown;
use crate::{
    Actor, CoreError, Ctx, InboxKind, Ms, ProjectView, Store, What, error::given_back, inbox,
};

/// How `Counted` is written. Whoever changes it takes the next number and still reads this one.
const FORM: i64 = 1;

/// How many updates the overview brings.
const SHOWN: u32 = 50;

/// What is kept of a count: the numbers of issues and milestones, and no word.
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
struct Counted {
    from: Ms,
    to: Ms,
    done: Vec<i64>,
    added: Vec<i64>,
    canceled: Vec<i64>,
    sent_back: Vec<i64>,
    stuck: Vec<i64>,
    waits_for_owner: Vec<i64>,
    late: Vec<Late>,
}

/// A milestone whose day had gone by.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Late {
    milestone: i64,
    due_on: String,
    due_by: nonlinear_wire::DueBy,
    all: u32,
    done: u32,
}

impl Store {
    /// The overview of a project, by its number or its name. An agent sees those of its teams.
    pub fn project_plan(&self, ctx: &Ctx, project: &str) -> Result<ProjectPlan, CoreError> {
        self.read(|conn| {
            let one = find(conn, ctx, project)?;
            let planned = planned_projects(conn)?;
            let team = one.team.clone();
            let (mut mine, others): (Vec<_>, Vec<_>) = planned
                .into_iter()
                .filter(|other| other.project.team == team)
                .partition(|other| other.project.id == one.id);
            let planned = mine.pop().ok_or_else(|| {
                CoreError::Internal(format!("The project number {} isn't on its list.", one.id))
            })?;
            let since = last_count(conn, one.id)?;
            Ok(ProjectPlan {
                updates: updates(conn, one.id)?,
                draft: draft(conn, one.id)?,
                since: named(
                    conn,
                    &count(conn, one.id, since, self.now(), &planned.milestones)?,
                )?,
                planned,
                others,
            })
        })
    }

    /// Writes the draft of an update, or writes it anew. Gives back its number.
    pub fn draft_update(
        &self,
        ctx: &Ctx,
        project: &str,
        health: ProjectHealth,
        text: &str,
    ) -> Result<i64, CoreError> {
        fits(text)?;
        self.write(ctx, "draft_update", &(project, health, text), |tx| {
            let project = find(tx.conn, tx.ctx, project)?;
            let was: Option<(i64, String, String, String)> = tx
                .conn
                .query_row(
                    "SELECT id, health, text, drafted_by FROM updates
                     WHERE project_id = ?1 AND state = 'draft'",
                    [project.id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()?;
            let author = tx.ctx.actor.author()?;
            if let Some((_, _, _, by)) = &was
                && by == "owner"
                && tx.ctx.actor != Actor::Owner
            {
                return Err(CoreError::Invalid(
                    "The owner is writing an update for this project. Leave a comment with what \
                     they should know."
                        .into(),
                ));
            }
            let word = word_of(health);
            let id = match &was {
                Some((id, ..)) => {
                    tx.conn.execute(
                        "UPDATE updates SET health = ?2, text = ?3, drafted_by = ?4, at = ?5
                         WHERE id = ?1",
                        params![id, word, text, author, tx.now],
                    )?;
                    *id
                }
                None => {
                    tx.conn.execute(
                        "INSERT INTO updates(project_id, state, health, text, drafted_by, at)
                         VALUES(?1, 'draft', ?2, ?3, ?4, ?5)",
                        params![project.id, word, text, author, tx.now],
                    )?;
                    tx.conn.last_insert_rowid()
                }
            };
            // The history keeps the words of a draft that another one takes the place of.
            let side = |health: &str, text: &str| json!({ "project": project.id, "update": id, "health": health, "text": text });
            tx.event(
                "update.draft",
                None,
                was.map_or(Value::Null, |(_, health, text, _)| side(&health, &text)),
                side(&word, text),
            )?;
            // What was done since a draft was written is counted from here.
            tx.conn.execute(
                "UPDATE updates SET upto = ?2 WHERE id = ?1",
                (id, newest_event(tx.conn)?),
            )?;
            inbox::tell(tx, InboxKind::UpdateDrafted, inbox::About::default())?;
            Ok(id)
        })
    }

    /// Publishes an update with what was counted since the last one. `draft` is the one that the
    /// owner began with: if there is another one by now, they are asked to look again.
    pub fn publish_update(
        &self,
        ctx: &Ctx,
        project: i64,
        draft: Option<i64>,
        health: ProjectHealth,
        text: &str,
    ) -> Result<i64, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner publishes an update. Save it as a draft, and the owner will see it."
                    .into(),
            ));
        }
        fits(text)?;
        self.write(ctx, "publish_update", &(project, draft, health, text), |tx| {
            Thing::find(tx.conn, &What::Project(project))?;
            let there: Option<(i64, String)> = tx
                .conn
                .query_row(
                    "SELECT id, drafted_by FROM updates WHERE project_id = ?1 AND state = 'draft'",
                    [project],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            if there.as_ref().map(|(id, _)| *id) != draft {
                return Err(CoreError::Invalid(
                    "The draft changed while you were writing. Review it and try again.".into(),
                ));
            }
            let since = last_count(tx.conn, project)?;
            let milestones = crate::milestones::list(tx.conn, Some(project))?;
            let counted = count(tx.conn, project, since, tx.now, &milestones)?;
            let upto = newest_event(tx.conn)?;
            let facts = serde_json::to_string(&counted)?;
            let word = word_of(health);
            let id = match there {
                Some((id, _)) => {
                    tx.conn.execute(
                        "UPDATE updates SET state = 'out', health = ?2, text = ?3, facts = ?4,
                             facts_form = ?5, upto = ?6, published_by = 'owner', at = ?7
                         WHERE id = ?1",
                        params![id, word, text, facts, FORM, upto, tx.now],
                    )?;
                    id
                }
                None => {
                    tx.conn.execute(
                        "INSERT INTO updates(project_id, state, health, text, facts, facts_form, upto,
                             drafted_by, published_by, at)
                         VALUES(?1, 'out', ?2, ?3, ?4, ?5, ?6, 'owner', 'owner', ?7)",
                        params![project, word, text, facts, FORM, upto, tx.now],
                    )?;
                    tx.conn.last_insert_rowid()
                }
            };
            // Its words stand in its row, which never changes again.
            tx.event(
                "update.publish",
                None,
                Value::Null,
                json!({ "project": project, "update": id, "health": word }),
            )?;
            Ok(id)
        })
    }
}

fn fits(text: &str) -> Result<(), CoreError> {
    at_most(LONG, text, "An update", SHORTER)?;
    if text.trim().is_empty() {
        return Err(CoreError::Invalid(
            "Write a few words for the update.".into(),
        ));
    }
    Ok(())
}

/// As it is stored.
fn word_of(health: ProjectHealth) -> String {
    json!(health).as_str().unwrap_or_default().to_owned()
}

pub(crate) fn health_of(word: String) -> Result<ProjectHealth, CoreError> {
    Ok(serde_json::from_value(json!(word))?)
}

/// A project by its number or its name. An agent finds those of the teams that it works in.
fn find(conn: &Connection, ctx: &Ctx, named: &str) -> Result<ProjectView, CoreError> {
    let named = named.trim();
    let crew = match ctx.actor {
        Actor::Crew(id) => Some(id),
        _ => None,
    };
    let mut found = Vec::new();
    for one in crate::rows::projects(conn)? {
        if one.id.to_string() != named && name_key(&one.name) != name_key(named) {
            continue;
        }
        let of = Thing::find(conn, &What::Project(one.id))?;
        let may = match crew {
            Some(crew) => conn.query_row(
                "SELECT NOT EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1)
                     OR EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1 AND (team_id = ?2
                         OR team_id IN (SELECT team_id FROM project_teams WHERE project_id = ?3)))",
                params![crew, of.team, one.id],
                |r| r.get(0),
            )?,
            None => true,
        };
        if may {
            found.push(one);
        }
    }
    // A number is never a guess, even if another project is called like that.
    if let Some(i) = found.iter().position(|one| one.id.to_string() == named) {
        return Ok(found.swap_remove(i));
    }
    match found.len() {
        1 => Ok(found.remove(0)),
        0 => Err(CoreError::NotFound(format!(
            "There is no project “{}” in your teams. Run non projects to see them.",
            given_back(named)
        ))),
        _ => {
            let all: Vec<String> = found
                .iter()
                .map(|one| format!("{} ({})", one.id, one.team))
                .collect();
            Err(CoreError::Invalid(format!(
                "Several projects have that name. Use a number instead: {}.",
                all.join(", ")
            )))
        }
    }
}

/// Every project that isn't in the trash, with what is counted of it.
pub(crate) fn planned_projects(conn: &Connection) -> Result<Vec<PlannedProject>, CoreError> {
    let mut milestones: HashMap<i64, Vec<Milestone>> = HashMap::new();
    for one in crate::milestones::list(conn, None)? {
        milestones.entry(one.project).or_default().push(one);
    }
    let mut counts: HashMap<i64, [u32; 3]> = HashMap::new();
    let mut query = conn.prepare(
        "SELECT i.project_id, count(*), count(iif(s.kind IN ('progress','review','needs_check'), 1, NULL)),
             count(iif(s.kind = 'done', 1, NULL))
         FROM issues i JOIN statuses s ON s.id = i.status_id
         WHERE i.project_id IS NOT NULL AND i.trashed_at IS NULL AND s.kind NOT IN ('canceled','duplicate')
         GROUP BY i.project_id",
    )?;
    let mut rows = query.query([])?;
    while let Some(r) = rows.next()? {
        counts.insert(r.get(0)?, [r.get(1)?, r.get(2)?, r.get(3)?]);
    }
    let mut said: HashMap<i64, HealthSaid> = HashMap::new();
    let mut query = conn.prepare(
        "SELECT project_id, health, published_by, at FROM updates
         WHERE id IN (SELECT max(id) FROM updates WHERE state = 'out' GROUP BY project_id)",
    )?;
    let mut rows = query.query([])?;
    while let Some(r) = rows.next()? {
        said.insert(
            r.get(0)?,
            HealthSaid {
                health: health_of(r.get(1)?)?,
                by: shown(conn, r.get(2)?)?,
                at: r.get(3)?,
            },
        );
    }
    crate::rows::projects(conn)?
        .into_iter()
        .map(|project| {
            let id = project.id;
            let [all, begun, done] = counts.remove(&id).unwrap_or_default();
            Ok(PlannedProject {
                outside: crate::imported::from_outside(conn, "project", id)?,
                milestones: milestones.remove(&id).unwrap_or_default(),
                all,
                begun,
                done,
                said: said.remove(&id),
                waits_for: crate::milestones::waits_for(conn, id)?,
                project,
            })
        })
        .collect()
}

/// The event that the last published count ended with, and when. Nothing if there is none.
fn last_count(conn: &Connection, project: i64) -> Result<Option<(i64, Ms)>, CoreError> {
    Ok(conn
        .query_row(
            "SELECT upto, at FROM updates WHERE project_id = ?1 AND state = 'out'
             ORDER BY id DESC LIMIT 1",
            [project],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?)
}

/// What happened to the issues that are in the project now, since an event. The order of the history
/// decides and never a clock. What was done and opened again isn't done.
fn count(
    conn: &Connection,
    project: i64,
    since: Option<(i64, Ms)>,
    now: Ms,
    milestones: &[Milestone],
) -> Result<Counted, CoreError> {
    let (after, from) = match since {
        Some(since) => since,
        None => {
            let first: Option<Ms> = conn.query_row(
                // Said as the index `edits_of_project` says it.
                "SELECT min(at) FROM events
                 WHERE kind GLOB 'project.*' AND kind = 'project.add' AND after ->> 'project' = ?1",
                [project],
                |r| r.get(0),
            )?;
            (0, first.unwrap_or(now))
        }
    };
    let ids =
        |sql: &str, values: &dyn Fn(&mut rusqlite::Statement) -> rusqlite::Result<Vec<i64>>| {
            let mut statement = conn.prepare_cached(sql)?;
            Ok::<_, CoreError>(values(&mut statement)?)
        };
    let happened = |condition: &str| -> Result<Vec<i64>, CoreError> {
        ids(
            &format!(
                "SELECT DISTINCT i.id FROM issues i JOIN statuses s ON s.id = i.status_id
                 JOIN events e ON e.issue_id = i.id AND e.id > ?2
                 WHERE i.project_id = ?1 AND i.trashed_at IS NULL AND {condition} ORDER BY i.id"
            ),
            &|statement| all(statement, (project, after)),
        )
    };
    let changed_to = |kinds: &str| {
        happened(&format!(
            "s.kind IN ({kinds}) AND e.kind = 'issue.status' AND e.after ->> 'kind' IN ({kinds})"
        ))
    };
    let to_check = inbox::to_check(conn, true)?;
    let mut waits_for_owner = ids(
        "SELECT i.id FROM issues i WHERE i.project_id = ?1 AND i.trashed_at IS NULL
             AND (i.id IN (SELECT value FROM json_each(?2))
                  OR EXISTS(SELECT 1 FROM asks a WHERE a.issue_id = i.id AND a.closed_at IS NULL))
         ORDER BY i.id",
        &|statement| all(statement, (project, json!(to_check).to_string())),
    )?;
    waits_for_owner.dedup();
    let today = crate::days::day_of(now, &jiff::tz::TimeZone::system()).map(|day| day.to_string());
    let late = milestones
        .iter()
        .filter(|one| one.all == 0 || one.done < one.all)
        .filter_map(|one| {
            let due_on = one
                .due_on
                .clone()
                .filter(|day| Some(day) < today.as_ref())?;
            Some(Late {
                milestone: one.id,
                due_on,
                due_by: one.due_by,
                all: one.all,
                done: one.done,
            })
        })
        .collect();
    Ok(Counted {
        from,
        to: now,
        done: changed_to("'done'")?,
        added: happened(
            "(e.kind = 'issue.create' OR e.kind = 'issue.project'
                 AND e.after -> 'fields' ->> 'project' = i.project_id)",
        )?,
        canceled: changed_to("'canceled', 'duplicate'")?,
        sent_back: happened("e.kind = 'check.fail'")?,
        stuck: ids(
            "SELECT i.id FROM issues i WHERE i.project_id = ?1 AND i.trashed_at IS NULL
                 AND i.stuck_reason IS NOT NULL ORDER BY i.id",
            &|statement| all(statement, [project]),
        )?,
        waits_for_owner,
        late,
    })
}

fn all(statement: &mut rusqlite::Statement, values: impl Params) -> rusqlite::Result<Vec<i64>> {
    statement.query_map(values, |r| r.get(0))?.collect()
}

/// The same with the IDs that the issues have today.
fn named(conn: &Connection, counted: &Counted) -> Result<UpdateFacts, CoreError> {
    let names = |ids: &[i64]| -> Result<Vec<String>, CoreError> {
        ids.iter()
            .map(|id| crate::issues::issue_name(conn, *id))
            .collect()
    };
    Ok(UpdateFacts {
        from: counted.from,
        to: counted.to,
        done: names(&counted.done)?,
        added: names(&counted.added)?,
        canceled: names(&counted.canceled)?,
        sent_back: names(&counted.sent_back)?,
        stuck: names(&counted.stuck)?,
        waits_for_owner: names(&counted.waits_for_owner)?,
    })
}

fn updates(conn: &Connection, project: i64) -> Result<Vec<ProjectUpdate>, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT id, health, text, facts, facts_form, drafted_by, published_by, at FROM updates
         WHERE project_id = ?1 AND state = 'out' ORDER BY id DESC LIMIT ?2",
    )?;
    let mut rows = query.query((project, SHOWN))?;
    let mut updates = Vec::new();
    while let Some(r) = rows.next()? {
        // One that a later version wrote says nothing here, rather than something wrong.
        let counted: Counted = match r.get::<_, Option<i64>>(4)? {
            Some(FORM) => serde_json::from_str(&r.get::<_, String>(3)?)?,
            _ => Counted::default(),
        };
        let mut late = Vec::new();
        for one in &counted.late {
            // A name of today, and nothing of one that was removed for good.
            let name: Option<String> = conn
                .query_row(
                    "SELECT name FROM milestones WHERE id = ?1 AND emptied_at IS NULL",
                    [one.milestone],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(name) = name {
                late.push(LateMilestone {
                    id: one.milestone,
                    name,
                    due_on: one.due_on.clone(),
                    due_by: one.due_by,
                    all: one.all,
                    done: one.done,
                });
            }
        }
        updates.push(ProjectUpdate {
            id: r.get(0)?,
            health: health_of(r.get(1)?)?,
            text: r.get(2)?,
            facts: named(conn, &counted)?,
            late,
            drafted_by: shown(conn, r.get(5)?)?,
            published_by: shown(conn, r.get(6)?)?,
            at: r.get(7)?,
        });
    }
    Ok(updates)
}

fn draft(conn: &Connection, project: i64) -> Result<Option<UpdateDraft>, CoreError> {
    type Row = (i64, String, String, String, Ms, i64);
    let found: Option<Row> = conn
        .query_row(
            "SELECT id, health, text, drafted_by, at, upto FROM updates WHERE project_id = ?1 AND state = 'draft'",
            [project],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )
        .optional()?;
    let Some((id, health, text, by, at, event)) = found else {
        return Ok(None);
    };
    let since = count(conn, project, Some((event, at)), at, &[])?;
    Ok(Some(UpdateDraft {
        id,
        health: health_of(health)?,
        text,
        drafted_by: shown(conn, by)?,
        at,
        done_since: named(conn, &since)?.done,
    }))
}
