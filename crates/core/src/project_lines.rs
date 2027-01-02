//! The projects as somebody needs them who wants to put an issue into one.

use nonlinear_wire::{ProjectLine, name_key};

use crate::teams::open_condition;
use crate::{Actor, CoreError, Ctx, Store};

impl Store {
    /// The projects of the teams that an agent works in, by team and name, each with how
    /// many of its issues are open. For everybody else those of all teams.
    pub fn projects(&self, ctx: &Ctx) -> Result<Vec<ProjectLine>, CoreError> {
        let crew = match ctx.actor {
            Actor::Crew(id) => Some(id),
            _ => None,
        };
        self.read(|conn| {
            let open = open_condition("s.kind");
            let mut statement = conn.prepare(&format!(
                "SELECT projects.id, teams.prefix, projects.name, state,
                     (SELECT count(*) FROM issues JOIN statuses s ON s.id = status_id
                      WHERE project_id = projects.id AND issues.trashed_at IS NULL
                        AND issues.team_id IN (SELECT id FROM teams WHERE trashed_at IS NULL) AND {open}),
                     EXISTS(SELECT 1 FROM imported_ids WHERE kind='project' AND ours=projects.id),
                     (SELECT health FROM updates WHERE project_id = projects.id AND state = 'out'
                      ORDER BY upto DESC LIMIT 1)
                 FROM projects JOIN teams ON teams.id = projects.team_id OR teams.id IN
                     (SELECT team_id FROM project_teams WHERE project_id = projects.id)
                 WHERE projects.trashed_at IS NULL AND teams.trashed_at IS NULL
                   -- As `may_work_in` says it.
                   AND (NOT EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1)
                        OR EXISTS(SELECT 1 FROM crew_teams
                                  WHERE crew_id = ?1 AND team_id = teams.id))"
            ))?;
            let mut projects: Vec<ProjectLine> = statement
                .query_map([crew], |r| {
                    Ok(ProjectLine {
                        outside: r.get(5)?,
                        id: r.get(0)?,
                        team: r.get(1)?,
                        name: r.get(2)?,
                        state: r.get(3)?,
                        open: r.get(4)?,
                        health: r
                            .get::<_, Option<String>>(6)?
                            .and_then(|word| crate::updates::health_of(word).ok()),
                    })
                })?
                .collect::<Result<_, _>>()?;
            projects.sort_by_cached_key(|one| (one.team.clone(), name_key(&one.name), one.id));
            Ok(projects)
        })
    }
}
