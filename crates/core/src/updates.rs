//! The overview of a project, and what was said about how it is going.
//!
//! An update has three parts that never mix: what somebody chose ("On track"), their words, and
//! what Nonlinear counted. An agent writes a draft, and only the owner publishes one. What was
//! counted is kept as it was then, because a reader has to find what was read. The next count begins
//! right after the last event of that one, so nothing is counted twice and nothing is missed.

use std::collections::HashMap;

use nonlinear_wire::{
    HealthSaid, LateMilestone, Milestone, PlannedProject, ProjectHealth, ProjectPlan,
    ProjectUpdate, UpdateDraft, UpdateFacts, UpdateVersion, UpdateWords, UpdatesPage, name_key,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::access::{visible_names, visible_projects};
use crate::sizes::{LONG, SHORTER, at_most};
use crate::snooze::IN_SIGHT;
use crate::store::newest_event;
use crate::things::Thing;
use crate::views::shown;
use crate::{
    Actor, CoreError, Ctx, InboxKind, Ms, ProjectView, Store, What, error::given_back, inbox,
};

/// How `Counted` is written. Whoever changes it takes the next number and still reads this one.
const FORM: i64 = 1;

/// How many updates come at once. The older ones come when somebody asks for them.
const SHOWN: usize = 20;

/// How many earlier versions come along with an update.
const VERSIONS: i64 = 5;

/// How many older ones come at once after that.
const OLDER_VERSIONS: i64 = 20;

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
        self.project_plan_before(ctx, project, None)
    }

    pub fn project_plan_before(
        &self,
        ctx: &Ctx,
        project: &str,
        before: Option<i64>,
    ) -> Result<ProjectPlan, CoreError> {
        self.read(|conn| {
            let actor = ctx.actor;
            let all = visible_projects(conn, actor)?;
            let one = find(&all, project)?;
            let mut query = conn.prepare(
                "SELECT iif(then_id = ?1, first_id, then_id) FROM project_links WHERE ?1 IN (first_id, then_id)",
            )?;
            // The owner works across teams, so one of another team shows here once one of the two waits for the
            // other. Otherwise nobody could take that off again.
            let tied: Vec<i64> = query
                .query_map([one.id], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            let near = all
                .iter()
                .filter(|other| other.team == one.team || tied.contains(&other.id));
            let (mut mine, others): (Vec<_>, Vec<_>) =
                planned_projects(conn, &all, near.cloned().collect())?
                    .into_iter()
                    .partition(|other| other.project.id == one.id);
            let planned = mine.pop().ok_or_else(|| {
                CoreError::Internal(format!("The project number {} isn't on its list.", one.id))
            })?;
            let since = last_count(conn, one.id)?;
            let since = count(conn, one.id, since, self.now(), &planned.milestones)?;
            let mut drafts = drafts(conn, actor, one.id)?.into_iter();
            Ok(ProjectPlan {
                updates: updates(conn, actor, one.id, before)?,
                draft: drafts.next(),
                other_drafts: drafts.collect(),
                since: named(&since, &visible_names(conn, actor, &since.issues())?),
                planned,
                others,
            })
        })
    }

    /// Those that came out before that one, the newest first.
    pub fn project_updates(&self, project: i64, before: i64) -> Result<UpdatesPage, CoreError> {
        self.read(|conn| updates(conn, Actor::Owner, project, Some(before)))
    }

    /// What an update said before the version with this number, the newest first.
    pub fn update_versions(
        &self,
        update: i64,
        before: i64,
    ) -> Result<Vec<UpdateVersion>, CoreError> {
        self.read(|conn| versions(conn, update, before, OLDER_VERSIONS))
    }

    /// Correct only the words and health. Counts, date and authors stay as published.
    pub fn edit_update(
        &self,
        ctx: &Ctx,
        project: &str,
        revision: i64,
        health: ProjectHealth,
        text: &str,
    ) -> Result<i64, CoreError> {
        fits(text)?;
        self.write(
            ctx,
            "edit_update",
            &(project, revision, health, text),
            |tx| {
                let project = find(&visible_projects(tx.conn, tx.ctx.actor)?, project)?.id;
                correct(tx, project, revision, health, text)
            },
        )
    }

    /// Writes the draft of an update, or writes it anew. Gives back its number, which is another one each time:
    /// so nobody saves over words that they haven't seen, or publishes them. `over` is the one that the owner
    /// began with. An agent writes only its own draft.
    pub fn draft_update(
        &self,
        ctx: &Ctx,
        project: &str,
        over: Option<i64>,
        health: ProjectHealth,
        text: &str,
    ) -> Result<i64, CoreError> {
        fits(text)?;
        self.write(ctx, "draft_update", &(project, over, health, text), |tx| {
            let project = find(&visible_projects(tx.conn, tx.ctx.actor)?, project)?.id;
            save_draft(tx, project, over, health, text)
        })
    }

    /// `unsaved` goes into the draft before that is discarded, so Undo brings it back too. Either
    /// both happen or nothing does.
    ///
    /// This changes the Rust API. Callers of the former three-argument method pass `None`
    /// last and set `unsaved: None` in `OwnerOp::DiscardUpdate`. Serialized requests can
    /// still omit the field.
    pub fn discard_update(
        &self,
        ctx: &Ctx,
        project: i64,
        draft: i64,
        unsaved: Option<&UpdateWords>,
    ) -> Result<i64, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can discard a project update.".into(),
            ));
        }
        if let Some(words) = unsaved {
            fits(&words.text)?;
        }
        self.write(ctx, "discard_update", &(project, draft, unsaved), |tx| {
            let newest = match unsaved {
                Some(words) => save_draft(tx, project, Some(draft), words.health, &words.text)?,
                None => draft,
            };
            discard(tx, project, newest, true)?;
            Ok(newest_event(tx.conn)?)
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
                "Only the owner can publish updates. Save a draft for the owner to review.".into(),
            ));
        }
        fits(text)?;
        self.write(ctx, "publish_update", &(project, draft, health, text), |tx| {
            Thing::find(tx.conn, &What::Project(project))?;
            let there = current_draft(tx, project, draft)?.map(|row| row.id);
            let since = last_count(tx.conn, project)?;
            let milestones = crate::milestones::list(tx.conn, &[project])?;
            let counted = count(tx.conn, project, since, tx.now, &milestones)?;
            let upto = newest_event(tx.conn)?;
            let facts = serde_json::to_string(&counted)?;
            let word = word_of(health);
            let id = match there {
                Some(id) => {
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
            // Corrections leave the publication date and the counted facts alone.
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

fn correct(
    tx: &crate::Tx,
    project: i64,
    revision: i64,
    health: ProjectHealth,
    text: &str,
) -> Result<i64, CoreError> {
    Thing::find(tx.conn, &What::Project(project))?;
    let stale = || CoreError::Invalid("This update has changed. Review it before editing.".into());
    let (id, author, was, previous): (i64, String, String, String) = tx
        .conn
        .query_row(
            "SELECT u.id,u.drafted_by,u.health,u.text FROM events e
         JOIN updates u ON u.id=e.after->>'update'
         WHERE e.id=?1 AND e.kind IN ('update.publish','update.edit')
           AND u.project_id=?2 AND u.state='out' AND e.id=(
             SELECT max(id) FROM events WHERE kind IN ('update.publish','update.edit')
             AND json_extract(after,'$.update')=u.id)",
            params![revision, project],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?
        .ok_or_else(stale)?;
    if tx.ctx.actor != Actor::Owner && tx.ctx.actor.author()? != author {
        return Err(CoreError::Forbidden(
            "Only the author or the owner can edit this update. Ask either one to make the correction."
                .into(),
        ));
    }
    let word = word_of(health);
    if previous == text && was == word {
        return Err(CoreError::Invalid(
            "The update is unchanged. Edit the text or project health first.".into(),
        ));
    }
    tx.conn.execute(
        "UPDATE updates SET health=?2,text=?3 WHERE id=?1",
        params![id, word, text],
    )?;
    let side = |health: &str, text: &str| json!({"project":project,"update":id,"health":health,"text":text});
    tx.event(
        "update.edit",
        None,
        side(&was, &previous),
        side(&word, text),
    )?;
    let written = newest_event(tx.conn)?;
    // The owner published these words, and can have changed them before that.
    inbox::tell(
        tx,
        InboxKind::UpdateDrafted,
        inbox::About::default().project(project),
    )?;
    Ok(written)
}

fn save_draft(
    tx: &crate::Tx,
    project: i64,
    over: Option<i64>,
    health: ProjectHealth,
    text: &str,
) -> Result<i64, CoreError> {
    let was = current_draft(tx, project, over)?;
    let author = tx.ctx.actor.author()?;
    let word = word_of(health);
    let id = match &was {
        Some(old) => {
            tx.conn.execute(
                "UPDATE updates SET health = ?2, text = ?3, at = ?4
                 WHERE id = ?1",
                params![old.id, word, text, tx.now],
            )?;
            old.id
        }
        None => {
            tx.conn.execute(
                "INSERT INTO updates(project_id, state, health, text, drafted_by, at)
                 VALUES(?1, 'draft', ?2, ?3, ?4, ?5)",
                params![project, word, text, author, tx.now],
            )?;
            tx.conn.last_insert_rowid()
        }
    };
    // The history keeps the words of a draft that another one takes the place of.
    let side = |health: &str, text: &str| json!({ "project": project, "update": id, "health": health, "text": text });
    tx.event(
        "update.draft",
        None,
        was.map_or(Value::Null, |old| side(&old.health, &old.text)),
        side(&word, text),
    )?;
    // What was done since a draft was written is counted from here. It is the number of these words, too.
    let written = newest_event(tx.conn)?;
    tx.conn
        .execute("UPDATE updates SET upto = ?2 WHERE id = ?1", (id, written))?;
    inbox::tell(
        tx,
        InboxKind::UpdateDrafted,
        inbox::About::default().project(project),
    )?;
    Ok(written)
}

fn discard(tx: &crate::Tx, project: i64, draft: i64, away: bool) -> Result<(), CoreError> {
    Thing::find(tx.conn, &What::Project(project))?;
    let at = away.then_some(tx.now);
    let (id, before) = tx
        .conn
        .query_row(
            "SELECT id, trashed_at FROM updates u WHERE project_id = ?1 AND upto = ?2
             AND state = 'draft' AND (trashed_at IS NULL) = ?3
             AND (?3 OR NOT EXISTS (SELECT 1 FROM updates newer WHERE newer.project_id = ?1
                AND newer.drafted_by = u.drafted_by AND newer.state = 'draft' AND newer.trashed_at IS NULL))",
            params![project, draft, away],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<i64>>(1)?)),
        )
        .optional()?
        .ok_or_else(another_draft)?;
    tx.conn.execute(
        "UPDATE updates SET trashed_at = ?1 WHERE id = ?2",
        params![at, id],
    )?;
    // An owner's edit keeps the update number but has a new event. Resolve only
    // the notices for that update, including the suggestion it began with.
    tx.conn.execute(
        "UPDATE inbox SET done_at = ?1 WHERE whose = 'owner' AND kind = 'update_drafted'
         AND done_at IS ?3 AND EXISTS (SELECT 1 FROM events e WHERE e.id = inbox.event_id
                     AND e.kind = 'update.draft' AND e.after ->> 'update' = ?2)",
        params![at, id, before],
    )?;
    let side =
        |discarded| json!({"project":project, "update":id, "draft":draft, "discarded":discarded});
    tx.event("update.discard", None, side(!away), side(away))?;
    Ok(())
}

pub(crate) fn take_back(tx: &crate::Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let project = event.after["project"].as_i64().ok_or_else(newer)?;
    if event.kind == "update.edit" {
        let words: UpdateWords = serde_json::from_value(event.before.clone())?;
        let stands = still(tx, event.id, &event.after, "out")?;
        correct(tx, project, stands, words.health, &words.text)?;
        return Ok("Restored the previous version of the update.".into());
    }
    if event.kind == "update.draft" {
        let stands = still(tx, event.id, &event.after, "draft")?;
        if event.before.is_null() {
            discard(tx, project, stands, true)?;
        } else {
            let words: UpdateWords = serde_json::from_value(event.before.clone())?;
            save_draft(tx, project, Some(stands), words.health, &words.text)?;
        }
        return Ok("Undid the change to the draft.".into());
    }
    let mut draft = event.after["draft"].as_i64().ok_or_else(newer)?;
    let away = event.before["discarded"] == true;
    if away {
        let written = crate::undo::Event::read(tx.conn, draft)?;
        draft = still(tx, written.id, &written.after, "draft")?;
    }
    discard(tx, project, draft, away)?;
    Ok(if away {
        "Discarded the draft."
    } else {
        "Restored the draft."
    }
    .into())
}

/// The newest version of an update, if it is the one that `change` left there. An undo of a later change writes the
/// words of `change` again under another number, and so it still is. Somebody who wrote the same words again made a
/// choice of their own, and no older undo goes over that.
fn still(tx: &crate::Tx, change: i64, left: &Value, state: &str) -> Result<i64, CoreError> {
    let newest: i64 = tx
        .conn
        .query_row(
            "SELECT iif(state = 'draft', upto, (SELECT max(id) FROM events
                 WHERE kind IN ('update.publish','update.edit') AND json_extract(after,'$.update') = u.id))
             FROM updates u WHERE id = ?1 AND state = ?2 AND trashed_at IS NULL AND health = ?3 AND text = ?4",
            params![
                left["update"].as_i64(),
                state,
                left["health"].as_str(),
                left["text"].as_str()
            ],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(newer)?;
    let mut version = newest;
    while version > change {
        // What an undo leaves is the version before the one that it took back.
        let undone: Option<i64> =
            tx.conn
                .query_row("SELECT undoes FROM events WHERE id = ?1", [version], |r| {
                    r.get(0)
                })?;
        let earlier: Option<i64> = tx.conn.query_row(
            "SELECT max(id) FROM events WHERE id >= ?1 AND id < ?2
                 AND kind IN ('update.draft','update.publish','update.edit')
                 AND json_extract(after,'$.update') = ?3",
            params![change, undone.ok_or_else(newer)?, left["update"].as_i64()],
            |r| r.get(0),
        )?;
        version = earlier.ok_or_else(newer)?;
    }
    if version == change {
        Ok(newest)
    } else {
        Err(newer())
    }
}

fn newer() -> CoreError {
    CoreError::Invalid(
        "This update has since been edited, discarded, or published. Review it on the project’s Updates tab."
            .into(),
    )
}

fn fits(text: &str) -> Result<(), CoreError> {
    at_most(LONG, text, "An update", SHORTER)?;
    if text.trim().is_empty() {
        return Err(CoreError::Invalid("Enter an update.".into()));
    }
    Ok(())
}

struct SavedDraft {
    id: i64,
    health: String,
    text: String,
}

// A revision identifies one exact draft. Without one, look in the caller's
// own place only. An owner reviewing a suggestion keeps its original author.
fn current_draft(
    tx: &crate::Tx,
    project: i64,
    over: Option<i64>,
) -> Result<Option<SavedDraft>, CoreError> {
    let author = tx.ctx.actor.author()?;
    let owner = tx.ctx.actor == Actor::Owner;
    let found = tx
        .conn
        .query_row(
            "SELECT id,health,text,upto FROM updates
         WHERE project_id=?1 AND state='draft' AND trashed_at IS NULL
         AND (drafted_by=?2 OR (?3 AND ?4 IS NOT NULL)) AND (?4 IS NULL OR upto=?4)",
            params![project, author, owner, over],
            |r| {
                Ok((
                    SavedDraft {
                        id: r.get(0)?,
                        health: r.get(1)?,
                        text: r.get(2)?,
                    },
                    r.get::<_, i64>(3)?,
                ))
            },
        )
        .optional()?;
    // An agent that only hears "try again" would be refused again.
    let changed = |what: &str| {
        if owner {
            return another_draft();
        }
        CoreError::Invalid(format!(
            "{what} Run `non projects PROJECT` to check for a draft. If there’s a draft, use \
             `--over VERSION` with the version shown. Otherwise, omit `--over`."
        ))
    };
    let other = "Your draft was changed or discarded.";
    if over.is_some() && found.is_none() || owner && over.is_none() && found.is_some() {
        return Err(changed(other));
    }
    if let Some((_, revision)) = &found
        && over.is_none()
    {
        let (by, session): (String, Option<String>) = tx.conn.query_row(
            "SELECT actor,session_id FROM events WHERE id=?1",
            [revision],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        if by != author {
            return Err(changed(other));
        }
        // Two sessions of one agent can write at the same time.
        if session != tx.ctx.session {
            return Err(changed("You saved a draft in another session."));
        }
    }
    Ok(found.map(|row| row.0))
}

fn another_draft() -> CoreError {
    CoreError::Invalid("The draft changed while you were writing. Review it and try again.".into())
}

/// As it is stored.
fn word_of(health: ProjectHealth) -> String {
    json!(health).as_str().unwrap_or_default().to_owned()
}

pub(crate) fn health_of(word: String) -> Result<ProjectHealth, CoreError> {
    Ok(serde_json::from_value(json!(word))?)
}

/// A project by its number or its name, among those that somebody may see.
fn find<'a>(all: &'a [ProjectView], named: &str) -> Result<&'a ProjectView, CoreError> {
    let named = named.trim();
    // A number is never a guess. If the project went to Trash while a draft was on its
    // way, the words must not go to a different project named after that number.
    if let Ok(id) = named.parse::<i64>()
        && id > 0
        && id.to_string() == named
    {
        return all.iter().find(|one| one.id == id).ok_or_else(|| {
            CoreError::NotFound(format!(
                "Couldn’t find project {id}. Check the project number and try again."
            ))
        });
    }
    let key = name_key(named);
    let found: Vec<&ProjectView> = all
        .iter()
        .filter(|one| name_key(&one.name) == key)
        .collect();
    match found[..] {
        [one] => Ok(one),
        [] => Err(CoreError::NotFound(format!(
            "No project named “{}” on your teams. Run non projects to see the list.",
            given_back(named)
        ))),
        _ => {
            let all: Vec<String> = found
                .iter()
                .map(|one| format!("{} ({})", one.id, one.team))
                .collect();
            Err(CoreError::Invalid(format!(
                "Several projects have that name. Choose a project number: {}.",
                all.join(", ")
            )))
        }
    }
}

/// Some projects with what is counted of them. `all`: those that whoever asks may see.
pub(crate) fn planned_projects(
    conn: &Connection,
    all: &[ProjectView],
    these: Vec<ProjectView>,
) -> Result<Vec<PlannedProject>, CoreError> {
    let ids: Vec<i64> = these.iter().map(|one| one.id).collect();
    let mut milestones: HashMap<i64, Vec<Milestone>> = HashMap::new();
    for one in crate::milestones::list(conn, &ids)? {
        milestones.entry(one.project).or_default().push(one);
    }
    let ids = json!(ids).to_string();
    let mut counts: HashMap<i64, [u32; 3]> = HashMap::new();
    let mut query = conn.prepare(
        "SELECT i.project_id, count(*), count(iif(s.kind IN ('progress','review','needs_check'), 1, NULL)),
             count(iif(s.kind = 'done', 1, NULL))
         FROM json_each(?1) these CROSS JOIN issues i ON i.project_id = these.value
         JOIN statuses s ON s.id = i.status_id JOIN teams t ON t.id = i.team_id
         WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL AND s.kind NOT IN ('canceled','duplicate')
         GROUP BY i.project_id",
    )?;
    let mut rows = query.query([&ids])?;
    while let Some(r) = rows.next()? {
        counts.insert(r.get(0)?, [r.get(1)?, r.get(2)?, r.get(3)?]);
    }
    let mut said: HashMap<i64, HealthSaid> = HashMap::new();
    let mut query = conn.prepare(
        "SELECT project_id, health, published_by, at FROM updates
         WHERE state = 'out' AND (project_id,upto) IN (SELECT project_id,max(upto) FROM updates WHERE state = 'out'
             AND project_id IN (SELECT value FROM json_each(?1)) GROUP BY project_id)",
    )?;
    let mut rows = query.query([&ids])?;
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
    these
        .into_iter()
        .map(|project| {
            let id = project.id;
            let [in_all, begun, done] = counts.remove(&id).unwrap_or_default();
            let (seen, unseen): (Vec<_>, Vec<_>) = crate::milestones::waits_for(conn, id)?
                .into_iter()
                .partition(|first| all.iter().any(|one| one.id == *first));
            Ok(PlannedProject {
                outside: crate::imported::from_outside(conn, "project", id)?,
                milestones: milestones.remove(&id).unwrap_or_default(),
                all: in_all,
                begun,
                done,
                said: said.remove(&id),
                waits_for_unseen: u32::try_from(unseen.len()).unwrap_or(u32::MAX),
                waits_for: seen,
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
             ORDER BY upto DESC LIMIT 1",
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
    let now_so = |condition: &str, value: Value| {
        let mut statement = conn.prepare_cached(&format!(
            "SELECT i.id FROM issues i JOIN teams t ON t.id = i.team_id
             WHERE i.project_id = ?1 AND i.trashed_at IS NULL AND t.trashed_at IS NULL AND {condition}
             ORDER BY i.id"
        ))?;
        let all = statement.query_map(params![project, value.to_string()], |r| r.get(0))?;
        Ok::<Vec<i64>, CoreError>(all.collect::<Result<_, _>>()?)
    };
    let [done, added, canceled, sent_back] = happened(conn, project, after)?;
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
        done,
        added,
        canceled,
        sent_back,
        stuck: now_so("i.stuck_reason IS NOT NULL AND ?2 = 'null'", Value::Null)?,
        waits_for_owner: now_so(
            &format!(
                "(i.id IN (SELECT value FROM json_each(?2)) OR ({IN_SIGHT}
                     AND EXISTS(SELECT 1 FROM asks a WHERE a.issue_id = i.id AND a.closed_at IS NULL)))"
            ),
            json!(inbox::to_check(conn, true)?),
        )?,
        late,
    })
}

/// The issues that were done, added, canceled and sent back after an event. One that goes from one status for
/// done to another was done before, and counts there.
fn happened(conn: &Connection, project: i64, after: i64) -> Result<[Vec<i64>; 4], CoreError> {
    let came_to = |kinds: &str| {
        format!(
            "max(CASE WHEN e.kind = 'issue.status' AND s.kind IN ({kinds})
                 THEN e.after ->> 'kind' IN ({kinds}) AND coalesce(e.before ->> 'kind', '') NOT IN ({kinds}) ELSE 0 END)"
        )
    };
    let mut query = conn.prepare_cached(&format!(
        "SELECT i.id, {},
             max(CASE e.kind WHEN 'issue.create' THEN 1
                 WHEN 'issue.project' THEN e.after -> 'fields' ->> 'project' IS i.project_id
                 WHEN 'issue.team' THEN e.after ->> 'project' IS i.project_id ELSE 0 END),
             {}, max(e.kind = 'check.fail')
         FROM issues i JOIN statuses s ON s.id = i.status_id JOIN teams t ON t.id = i.team_id
         JOIN events e ON e.issue_id = i.id AND e.id > ?2
         WHERE i.project_id = ?1 AND i.trashed_at IS NULL AND t.trashed_at IS NULL
           AND e.kind IN ('issue.status','issue.create','issue.project','issue.team','check.fail')
         GROUP BY i.id ORDER BY i.id",
        came_to("'done'"),
        came_to("'canceled','duplicate'")
    ))?;
    let mut rows = query.query((project, after))?;
    let mut all: [Vec<i64>; 4] = Default::default();
    while let Some(r) = rows.next()? {
        for (i, ids) in all.iter_mut().enumerate() {
            if r.get::<_, Option<bool>>(i + 1)? == Some(true) {
                ids.push(r.get(0)?);
            }
        }
    }
    Ok(all)
}

impl Counted {
    fn issues(&self) -> Vec<i64> {
        let lists = [
            &self.done,
            &self.added,
            &self.canceled,
            &self.sent_back,
            &self.stuck,
            &self.waits_for_owner,
        ];
        let mut all: Vec<i64> = lists.into_iter().flatten().copied().collect();
        all.sort_unstable();
        all.dedup();
        all
    }
}

/// The same with the IDs that the issues have today. `names`: of those that whoever asks may see.
fn named(counted: &Counted, names: &HashMap<i64, String>) -> UpdateFacts {
    let of = |ids: &[i64]| ids.iter().filter_map(|id| names.get(id).cloned()).collect();
    let all = counted.issues();
    let unseen = all.iter().filter(|id| !names.contains_key(id)).count();
    UpdateFacts {
        // The clock can have been set back in between.
        from: counted.from.min(counted.to),
        to: counted.to,
        done: of(&counted.done),
        added: of(&counted.added),
        canceled: of(&counted.canceled),
        sent_back: of(&counted.sent_back),
        stuck: of(&counted.stuck),
        waits_for_owner: of(&counted.waits_for_owner),
        unseen: u32::try_from(unseen).unwrap_or(u32::MAX),
    }
}

fn updates(
    conn: &Connection,
    actor: Actor,
    project: i64,
    before: Option<i64>,
) -> Result<UpdatesPage, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT id, health, text, facts, facts_form, drafted_by, published_by, at FROM updates
         WHERE project_id = ?1 AND state = 'out' AND upto < coalesce(
            (SELECT upto FROM updates WHERE id = ?2 AND project_id = ?1 AND state = 'out'),9223372036854775807)
         ORDER BY upto DESC LIMIT ?3",
    )?;
    let limit = i64::try_from(SHOWN + 1).unwrap_or(i64::MAX);
    let mut rows = query.query((project, before.unwrap_or(i64::MAX), limit))?;
    let mut found: Vec<(ProjectUpdate, Counted)> = Vec::new();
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
        let id: i64 = r.get(0)?;
        // One of these is its publication, and each of the others replaced an earlier version.
        let (revision, written): (Option<i64>, u32) = conn
            .prepare_cached(
                "SELECT max(id),count(*) FROM events WHERE kind IN ('update.publish','update.edit')
                 AND json_extract(after,'$.update')=?1",
            )?
            .query_row([id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let update = ProjectUpdate {
            id,
            previous: versions(conn, id, i64::MAX, VERSIONS)?,
            versions: written.saturating_sub(1),
            revision: revision
                .ok_or_else(|| CoreError::Internal("The publication event is missing.".into()))?,
            health: health_of(r.get(1)?)?,
            text: r.get(2)?,
            facts: UpdateFacts::default(),
            late,
            drafted_by: shown(conn, r.get(5)?)?,
            published_by: shown(conn, r.get(6)?)?,
            at: r.get(7)?,
        };
        found.push((update, counted));
    }
    let more = found.len() > SHOWN;
    let issues: Vec<i64> = found
        .iter()
        .flat_map(|(_, counted)| counted.issues())
        .collect();
    let names = visible_names(conn, actor, &issues)?;
    let with_facts = |(update, counted): (ProjectUpdate, Counted)| ProjectUpdate {
        facts: named(&counted, &names),
        ..update
    };
    Ok(UpdatesPage {
        updates: found.into_iter().take(SHOWN).map(with_facts).collect(),
        more,
    })
}

fn versions(
    conn: &Connection,
    update: i64,
    before: i64,
    most: i64,
) -> Result<Vec<UpdateVersion>, CoreError> {
    // The publication itself replaced nothing.
    let mut query = conn.prepare_cached(
        "SELECT id,before FROM events WHERE kind IN ('update.publish','update.edit')
         AND json_extract(after,'$.update')=?1 AND id<?2 AND before<>'null' ORDER BY id DESC LIMIT ?3",
    )?;
    let mut rows = query.query([update, before, most])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        let words: UpdateWords = serde_json::from_str(&row.get::<_, String>(1)?)?;
        all.push(UpdateVersion {
            id: row.get(0)?,
            health: words.health,
            text: words.text,
        });
    }
    Ok(all)
}

fn drafts(conn: &Connection, actor: Actor, project: i64) -> Result<Vec<UpdateDraft>, CoreError> {
    let by = match actor {
        Actor::Owner => None,
        Actor::Crew(_) => Some(actor.author()?),
        Actor::ReadOnly | Actor::System => return Ok(Vec::new()),
    };
    let mut query = conn.prepare_cached(
        "SELECT health,text,drafted_by,at,upto,id FROM updates
         WHERE project_id=?1 AND state='draft' AND trashed_at IS NULL AND (?2 IS NULL OR drafted_by=?2)
         ORDER BY drafted_by='owner' DESC,id",
    )?;
    let mut rows = query.query(params![project, by])?;
    let mut drafts = Vec::new();
    while let Some(row) = rows.next()? {
        let written = row.get(4)?;
        let [done, ..] = happened(conn, project, written)?;
        let names = visible_names(conn, actor, &done)?;
        drafts.push(UpdateDraft {
            id: written,
            number: row.get(5)?,
            health: health_of(row.get(0)?)?,
            text: row.get(1)?,
            drafted_by: shown(conn, row.get(2)?)?,
            at: row.get(3)?,
            done_since: done
                .iter()
                .filter_map(|id| names.get(id).cloned())
                .collect(),
        });
    }
    Ok(drafts)
}
