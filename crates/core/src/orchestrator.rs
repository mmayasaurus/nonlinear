//! The role belongs to a project. An assignment can stay in the history or on a
//! retired crew member without giving anybody the right to act on it.

use rusqlite::{Connection, OptionalExtension};

use crate::{CoreError, Store, Tuning};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Orchestrator {
    pub project: i64,
    pub crew: i64,
    pub shown_name: Option<String>,
    pub face: Option<String>,
    pub model: Option<String>,
    pub tuning: Tuning,
}

impl Store {
    /// Who can give out this project's work now.
    pub fn orchestrator(&self, project: i64) -> Result<Option<Orchestrator>, CoreError> {
        self.read(|conn| active(conn, project))
    }
}

/// The editor also needs the assignment while it gives no rights.
pub(crate) fn assigned(conn: &Connection, project: i64) -> Result<Option<Orchestrator>, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT crew_id, shown_name, face, model, tuning FROM project_roles
             WHERE project_id = ?1 AND role = 'orchestrator'",
        )?
        .query_row([project], |r| {
            Ok(Orchestrator {
                project,
                crew: r.get(0)?,
                shown_name: r.get(1)?,
                face: r.get(2)?,
                model: r.get(3)?,
                tuning: crate::chat_tuning::from_text(&r.get::<_, String>(4)?),
            })
        })
        .optional()?)
}

/// The active assignments, for one project or a whole chat list. No team
/// restriction means every team. A partner team must still be active.
pub(crate) const ACTIVE: &str = "SELECT r.project_id, r.crew_id FROM project_roles r
    JOIN projects p ON p.id = r.project_id
    JOIN teams t ON t.id = p.team_id
    JOIN crew c ON c.id = r.crew_id
    WHERE r.role = 'orchestrator' AND p.trashed_at IS NULL
      AND t.trashed_at IS NULL AND c.trashed_at IS NULL
      AND (NOT EXISTS (SELECT 1 FROM crew_teams WHERE crew_id = c.id)
        OR EXISTS (SELECT 1 FROM crew_teams WHERE crew_id = c.id AND team_id = t.id)
        OR EXISTS (SELECT 1 FROM project_teams pt JOIN crew_teams ct USING(team_id)
          JOIN teams partner ON partner.id = pt.team_id
          WHERE pt.project_id = p.id AND ct.crew_id = c.id AND partner.trashed_at IS NULL))";

/// Check again inside the transaction that uses the role.
pub(crate) fn active(conn: &Connection, project: i64) -> Result<Option<Orchestrator>, CoreError> {
    if conn
        .prepare_cached(&format!("{ACTIVE} AND r.project_id = ?1"))?
        .exists([project])?
    {
        assigned(conn, project)
    } else {
        Ok(None)
    }
}

/// A conversation stays with the crew member who began it. An ordinary chat
/// never gives access to a project.
pub(crate) fn chat_project(conn: &Connection, chat: i64) -> Result<i64, CoreError> {
    let who: Option<(i64, i64)> = conn
        .prepare_cached(
            "SELECT lead_project, lead_crew FROM chats WHERE id = ?1
               AND lead_project IS NOT NULL AND lead_crew IS NOT NULL
               AND trashed_at IS NULL AND emptied_at IS NULL",
        )?
        .query_row([chat], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    if let Some((project, crew)) = who
        && active(conn, project)?.is_some_and(|role| role.crew == crew)
    {
        return Ok(project);
    }
    Err(CoreError::Forbidden(
        "This chat can’t act for the project. Open the project to talk to its current orchestrator."
            .into(),
    ))
}
