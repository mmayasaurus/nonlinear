//! Which issues an agent may change: one that it works on, or one that it filed, as long as
//! nobody else has it and it is still to do. A project's orchestrator can also
//! organize its issues. The owner may change all of them.

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension};
use serde_json::json;

use crate::claims::{
    NEEDS_CHECK, ended_in_the_trash, free_or_mine, holder, may_work_in, status_kind, wrong_team,
};
use crate::issues::{Found, find_issue, issue_name, known_issue};
use crate::teams::finishes;
use crate::{Actor, CoreError, ProjectView, StandDownCode, Tx};

pub(crate) fn can_see_team(conn: &Connection, actor: Actor, team: i64) -> Result<bool, CoreError> {
    match actor {
        Actor::Crew(id) => may_work_in(conn, id, team),
        _ => Ok(true),
    }
}

/// A project room or canvas is shared with its other active teams. An issue
/// in that project still belongs to its own team alone.
pub(crate) fn can_see_parent(
    conn: &Connection,
    actor: Actor,
    team: i64,
    project: Option<i64>,
) -> Result<bool, CoreError> {
    if can_see_team(conn, actor, team)? {
        return Ok(true);
    }
    let (Actor::Crew(crew), Some(project)) = (actor, project) else {
        return Ok(false);
    };
    Ok(conn.prepare_cached(
        "SELECT 1 FROM project_teams p JOIN crew_teams c USING(team_id)
         JOIN teams t ON t.id=p.team_id WHERE p.project_id=?1 AND c.crew_id=?2 AND t.trashed_at IS NULL",
    )?.exists((project, crew))?)
}

/// A related issue can move to another team or go into Trash while the link stays.
pub(crate) fn visible_issue_id(
    conn: &Connection,
    actor: Actor,
    issue: Option<i64>,
) -> Result<Option<String>, CoreError> {
    let Some(id) = issue else { return Ok(None) };
    let team: Option<i64> = conn
        .prepare_cached(
            "SELECT t.id FROM issues i JOIN teams t ON t.id=i.team_id
             WHERE i.id=?1 AND i.trashed_at IS NULL AND t.trashed_at IS NULL",
        )?
        .query_row([id], |r| r.get(0))
        .optional()?;
    match team {
        Some(team) if can_see_team(conn, actor, team)? => issue_name(conn, id).map(Some),
        _ => Ok(None),
    }
}

/// The IDs of many issues at once, each under its number. Without those that an agent may not see. The owner
/// gets all of them, also of those in the trash: an old update still says what was counted.
pub(crate) fn visible_names(
    conn: &Connection,
    actor: Actor,
    issues: &[i64],
) -> Result<HashMap<i64, String>, CoreError> {
    let teams = visible_teams(conn, actor)?;
    let mut query = conn.prepare_cached(
        "SELECT i.id, t.prefix, i.number, i.trashed_at IS NULL FROM json_each(?1) these
         JOIN issues i ON i.id = these.value JOIN teams t ON t.id = i.team_id",
    )?;
    let mut rows = query.query([json!(issues).to_string()])?;
    let mut names = HashMap::new();
    while let Some(r) = rows.next()? {
        let (prefix, number, is_there): (String, i64, bool) = (r.get(1)?, r.get(2)?, r.get(3)?);
        if teams
            .as_ref()
            .is_none_or(|teams| is_there && teams.contains(&prefix))
        {
            names.insert(r.get(0)?, format!("{prefix}-{number}"));
        }
    }
    Ok(names)
}

/// The prefixes of the teams that an agent may see, without those in the trash. Nothing for whoever sees all.
fn visible_teams(conn: &Connection, actor: Actor) -> Result<Option<HashSet<String>>, CoreError> {
    let Actor::Crew(crew) = actor else {
        return Ok(None);
    };
    let mut query = conn.prepare_cached(
        "SELECT prefix FROM teams WHERE trashed_at IS NULL
           -- As `may_work_in` says it.
           AND (NOT EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1)
                OR EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1 AND team_id = teams.id))",
    )?;
    let teams = query
        .query_map([crew], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(Some(teams))
}

/// The projects that somebody may see. For an agent each stands under a team of its own, and no other team is named.
pub(crate) fn visible_projects(
    conn: &Connection,
    actor: Actor,
) -> Result<Vec<ProjectView>, CoreError> {
    let mut projects = crate::rows::projects(conn)?;
    let Some(teams) = visible_teams(conn, actor)? else {
        return Ok(projects);
    };
    projects.retain_mut(|project| {
        // A model can have settings with the owner's own words in them.
        project.orchestrator_tuning = None;
        let mut partners = project.partner_teams.take().unwrap_or_default();
        partners.retain(|team| teams.contains(team));
        if !teams.contains(&project.team) {
            if partners.is_empty() {
                return false;
            }
            project.team = partners.remove(0);
        }
        project.partner_teams = (!partners.is_empty()).then_some(partners);
        true
    });
    Ok(projects)
}

/// Looks up an issue for whoever wants to do something with it. If the owner put it in the
/// trash while this agent had it, the refusal says so.
pub(crate) fn find_to_change(tx: &Tx, id: &str) -> Result<Found, CoreError> {
    let refused = match find_issue(tx.conn, id) {
        Err(refused @ CoreError::NotFound(_)) => refused,
        found => return found,
    };
    match known_issue(tx.conn, id) {
        Ok((issue, _)) => Err(ended_in_the_trash(tx, &issue)?.unwrap_or(refused)),
        Err(_) => Err(refused),
    }
}

/// A shared project gives no rights in another team's issues. The role is
/// checked where it is used, even if a session began before it changed.
pub(crate) fn leads(conn: &Connection, crew: i64, issue: &Found) -> Result<bool, CoreError> {
    let project: Option<i64> = conn
        .prepare_cached("SELECT project_id FROM issues WHERE id = ?1")?
        .query_row([issue.id], |r| r.get(0))?;
    let Some(project) = project else {
        return Ok(false);
    };
    Ok(may_work_in(conn, crew, issue.team)?
        && crate::orchestrator::active(conn, project)?.is_some_and(|role| role.crew == crew))
}

/// Even the orchestrator has to respect its own claims. Another session
/// cannot speak for the one doing the work, and a reviewer changes nothing.
pub(crate) fn may_organize(tx: &Tx, issue: &Found) -> Result<bool, CoreError> {
    let Actor::Crew(crew) = tx.ctx.actor else {
        return Ok(false);
    };
    if !leads(tx.conn, crew, issue)? {
        return Ok(false);
    }
    if holder(tx.conn, issue.id)?.is_some_and(|claim| claim.crew == crew) {
        may_change(tx, issue)?;
    }
    Ok(true)
}

/// Refuses an agent that may not change this issue. `edit_rules.rs` says which of its
/// fields an agent may change at all.
pub(crate) fn may_change(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    let crew = match tx.ctx.actor {
        Actor::Crew(id) => id,
        Actor::Owner => return Ok(()),
        Actor::System | Actor::ReadOnly => {
            return Err(CoreError::Forbidden(format!(
                "Only the owner or an agent can change {}.",
                issue.name
            )));
        }
    };
    if let Some(claim) = holder(tx.conn, issue.id)? {
        if claim.crew == crew && claim.check {
            return Err(CoreError::Forbidden(format!(
                "You claimed {} for review. Leave it unchanged and describe any needed changes in \
                 your verdict.",
                issue.name
            )));
        }
        if claim.crew == crew {
            // Refuses another session of its own, in words that say what to do.
            return free_or_mine(tx, issue.id);
        }
        if may_work_in(tx.conn, crew, issue.team)? {
            return Err(CoreError::StandDown {
                code: StandDownCode::Claimed,
                message: format!(
                    "\"{0}\" has {1}, so only \"{0}\" and the owner can change it now. Leave a \
                     comment instead.",
                    claim.name, issue.name
                ),
                detail: json!({ "crew": claim.name, "claim": claim.id, "since": claim.since }),
            });
        }
    }
    if !may_work_in(tx.conn, crew, issue.team)? {
        return Err(wrong_team(tx.conn, issue, "change")?);
    }
    let filed_by: String = tx.conn.query_row(
        "SELECT created_by FROM issues WHERE id = ?1",
        [issue.id],
        |r| r.get(0),
    )?;
    if filed_by == tx.ctx.actor.author()? {
        return still_to_do(tx, issue);
    }
    // One that had it hears how that ended. One that never did passes here.
    free_or_mine(tx, issue.id)?;
    Err(CoreError::Forbidden(format!(
        "You didn't file {0} or claim it. Claim it before editing, or leave a comment.",
        issue.name
    )))
}

/// Refuses to change what an issue asks for once somebody says that it is done. Whoever
/// checks it looks at the same words as whoever did it.
fn still_to_do(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    let kind = status_kind(tx.conn, issue.id)?;
    let (is, instead) = if kind == NEEDS_CHECK {
        (
            "waits for a check",
            "something in it should change, leave a comment",
        )
    } else if finishes(&kind) {
        (
            "is finished",
            "something is still to do, file another issue",
        )
    } else {
        return Ok(());
    };
    Err(CoreError::Forbidden(format!(
        "{} {is}, so leave it as it is. If {instead}.",
        issue.name
    )))
}

/// Refuses an agent that may not work in the issue's team, unless it has the
/// claim: the owner may have changed its teams since, and its notes must not be
/// lost.
pub(crate) fn in_the_team(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    let Actor::Crew(crew) = tx.ctx.actor else {
        return Ok(());
    };
    if in_team_or_holds(tx.conn, crew, issue)? {
        return Ok(());
    }
    Err(wrong_team(tx.conn, issue, "change")?)
}

/// Refuses an agent that may change neither of two issues. If it may change neither, it
/// is told about the first.
pub(crate) fn may_change_one_of(tx: &Tx, one: &Found, other: &Found) -> Result<(), CoreError> {
    let Err(refused) = may_change(tx, one) else {
        return Ok(());
    };
    match may_change(tx, other) {
        Ok(()) => Ok(()),
        // Something else went wrong than a refusal.
        Err(broken @ CoreError::Internal(_)) => Err(broken),
        Err(_) => Err(refused),
    }
}

pub(crate) fn in_team_or_holds(
    conn: &rusqlite::Connection,
    crew: i64,
    issue: &Found,
) -> Result<bool, CoreError> {
    Ok(may_work_in(conn, crew, issue.team)?
        || holder(conn, issue.id)?.is_some_and(|c| c.crew == crew))
}
