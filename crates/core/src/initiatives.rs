//! An initiative groups projects. Moving or undoing a goal never moves a project.
use crate::{Actor, CoreError, Ctx, Store, Tx, store::newest_event};
use nonlinear_wire::{Initiative, Roadmap, RoadmapProject};
use rusqlite::{Connection, params};
use serde_json::json;
use std::collections::HashSet;

fn stale() -> CoreError {
    CoreError::Invalid("The roadmap changed. Review it and try again.".into())
}

fn list(conn: &Connection) -> Result<Vec<Initiative>, CoreError> {
    let mut goals = conn.prepare(
        "SELECT id,name,goal,parent FROM initiatives WHERE trashed_at IS NULL ORDER BY id",
    )?;
    let mut projects = conn
        .prepare("SELECT project FROM initiative_projects WHERE initiative=?1 ORDER BY project")?;
    let mut all = goals
        .query_map([], |r| {
            Ok(Initiative {
                id: r.get(0)?,
                name: r.get(1)?,
                goal: r.get(2)?,
                parent: r.get(3)?,
                projects: vec![],
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    for goal in &mut all {
        goal.projects = projects
            .query_map([goal.id], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
    }
    Ok(all)
}

impl Store {
    pub fn roadmap(&self, actor: Actor) -> Result<Roadmap, CoreError> {
        self.read(|conn| {
            // Shared projects are visible to partner teams, their other teams’ issues are not.
            let teams = crate::teams::limits_for(conn, actor)?;
            let mut query = conn.prepare(
                "SELECT p.id, p.name, p.starts_on, p.due_on, p.team_id,
                        EXISTS(SELECT 1 FROM imported_ids WHERE kind='project' AND ours=p.id)
                 FROM projects p JOIN teams t ON p.team_id=t.id
                 WHERE p.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY p.id"
            )?;
            let mut rows = query.query([])?;
            let mut projects = Vec::new();
            while let Some(row) = rows.next()? {
                let id = row.get(0)?;
                if crate::access::can_see_parent(conn, actor, row.get(4)?, Some(id))? {
                    projects.push(RoadmapProject {
                        id,
                        name: row.get(1)?,
                        starts_on: row.get(2)?,
                        due_on: row.get(3)?,
                        outside: row.get(5)?,
                    });
                }
            }
            let visible: HashSet<_> = projects.iter().map(|p| p.id).collect();
            let mut initiatives = list(conn)?;
            for goal in &mut initiatives {
                goal.projects.retain(|p| visible.contains(p));
            }
            if !teams.is_empty() {
                initiatives.retain(|goal| !goal.projects.is_empty());
                let ids: HashSet<_> = initiatives.iter().map(|goal| goal.id).collect();
                for goal in &mut initiatives {
                    goal.parent = goal.parent.filter(|p| ids.contains(p));
                }
            }
            let crew = match actor {
                Actor::Crew(id) if !teams.is_empty() => Some(id),
                _ => None,
            };
            let mut q = conn.prepare(
                "SELECT i.project_id, count(*), sum(s.kind IN ('progress','review','needs_check')), sum(s.kind='done')
                 FROM issues i JOIN statuses s ON s.id=i.status_id JOIN teams t ON t.id=i.team_id
                 WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL AND i.project_id IS NOT NULL
                   AND (?1 IS NULL OR i.team_id IN (SELECT team_id FROM crew_teams WHERE crew_id=?1))
                   AND s.kind NOT IN ('duplicate','canceled') GROUP BY i.project_id"
            )?;
            let mut counts = vec![];
            for row in q.query_map([crew], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))? {
                let row = row?;
                if visible.contains(&row.0) {
                    counts.push(row);
                }
            }
            let planned = if actor == Actor::Owner {
                let all = crate::access::visible_projects(conn, actor)?;
                crate::updates::planned_projects(conn, &all, all.clone())?
            } else {
                vec![]
            };
            Ok(Roadmap { initiatives, projects, counts, planned })
        })
    }

    pub fn save_initiative(
        &self,
        ctx: &Ctx,
        from: Option<&Initiative>,
        to: &Initiative,
    ) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change initiatives.".into(),
            ));
        }
        self.write(ctx, "save_initiative", &(from, to), |tx| {
            let at = newest_event(tx.conn)?;
            save(tx, from, to.clone())?;
            crate::undo_rules::events_of_step(tx.conn, at)
        })
    }
}

fn save(tx: &Tx, from: Option<&Initiative>, mut to: Initiative) -> Result<(), CoreError> {
    let all = list(tx.conn)?;
    let existing = all.iter().find(|g| g.id == to.id);
    if (to.id == 0) != from.is_none() || (to.id != 0 && existing.is_none()) {
        return Err(stale());
    }
    to.name = crate::issues::clean_title(&to.name)?.into();
    crate::issues::fits_description(&to.goal)?;
    if let Some(id) = to.parent
        && existing.and_then(|g| g.parent) != Some(id)
    {
        if !all.iter().any(|g| g.id == id) {
            return Err(stale());
        }
        // An ancestor in the Trash still has its place when it comes back.
        let inside_itself: bool = tx.conn.query_row(
            "WITH RECURSIVE up(id) AS (
                VALUES(?1) UNION SELECT parent FROM initiatives JOIN up ON initiatives.id=up.id
             ) SELECT EXISTS(SELECT 1 FROM up WHERE id=?2)",
            params![id, to.id],
            |r| r.get(0),
        )?;
        if inside_itself {
            return Err(CoreError::Invalid(
                "Choose a parent other than this initiative or one of its sub-initiatives.".into(),
            ));
        }
    }
    to.projects.sort_unstable();
    to.projects.dedup();
    // Keep hidden links intact while a project or its team is in Trash.
    let available: HashSet<_> = crate::rows::projects(tx.conn)?
        .iter()
        .map(|p| p.id)
        .collect();
    if to.projects.iter().any(|p| !available.contains(p)) {
        return Err(stale());
    }
    let before = existing.cloned().map(|mut g| {
        g.projects.retain(|p| available.contains(p));
        g
    });
    if before.as_ref() != from {
        return Err(stale());
    }
    if before.as_ref() == Some(&to) {
        return Ok(());
    }
    if to.id == 0 {
        tx.conn.execute(
            "INSERT INTO initiatives(name,goal,parent) VALUES(?1,?2,?3)",
            params![to.name, to.goal, to.parent],
        )?;
        to.id = tx.conn.last_insert_rowid();
    } else {
        tx.conn.execute(
            "UPDATE initiatives SET name=?1,goal=?2,parent=?3 WHERE id=?4",
            params![to.name, to.goal, to.parent, to.id],
        )?;
    }
    if let Some(old) = &before {
        for p in &old.projects {
            if !to.projects.contains(p) {
                tx.conn.execute(
                    "DELETE FROM initiative_projects WHERE initiative=?1 AND project=?2",
                    params![to.id, p],
                )?;
            }
        }
    }
    for p in &to.projects {
        tx.conn.execute(
            "INSERT OR IGNORE INTO initiative_projects(initiative,project) VALUES(?1,?2)",
            params![to.id, p],
        )?;
    }
    let side = |goal: &Initiative| json!({"initiative": goal.id, "value": goal});
    tx.event(
        "initiative.save",
        None,
        before.as_ref().map_or(serde_json::Value::Null, side),
        side(&to),
    )
}

pub(crate) fn take_back(tx: &Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let mut from: Initiative = serde_json::from_value(event.after["value"].clone())?;
    if event.before.is_null() {
        let all = list(tx.conn)?;
        if !all.contains(&from) || all.iter().any(|g| g.parent == Some(from.id)) {
            return Err(stale());
        }
        let item = crate::trash::Binned::numbered(tx.conn, crate::TrashKind::Initiative, from.id)?
            .outside(tx.conn)?;
        crate::trash::put_in(tx, &item, None)?;
        return Ok("Moved the initiative to Trash.".into());
    }
    let mut to: Initiative = serde_json::from_value(event.before["value"].clone())?;
    // A project can have gone into the trash since, or come back. Only what this change did to the projects is
    // taken back, and the others stay as they are now.
    let only_in = |some: &[i64], others: &[i64]| -> Vec<i64> {
        some.iter()
            .copied()
            .filter(|p| !others.contains(p))
            .collect()
    };
    let (added, removed) = (
        only_in(&from.projects, &to.projects),
        only_in(&to.projects, &from.projects),
    );
    let all = crate::rows::projects(tx.conn)?;
    let shows = |p: &i64| all.iter().any(|one| one.id == *p);
    let now = list(tx.conn)?.into_iter().find(|g| g.id == from.id);
    let mut now = now.ok_or_else(stale)?.projects;
    now.retain(shows);
    if added.iter().any(|p| shows(p) && !now.contains(p)) || removed.iter().any(|p| now.contains(p))
    {
        return Err(stale());
    }
    // Those in the trash too, or they would be here again with their project.
    for (sql, some) in [
        (
            "DELETE FROM initiative_projects WHERE initiative=?1 AND project=?2",
            &added,
        ),
        (
            "INSERT OR IGNORE INTO initiative_projects(initiative,project) VALUES(?1,?2)",
            &removed,
        ),
    ] {
        for p in some.iter().filter(|p| !shows(p)) {
            tx.conn.execute(sql, params![from.id, p])?;
        }
    }
    to.projects = only_in(&now, &added);
    to.projects.extend(removed.iter().filter(|p| shows(p)));
    from.projects = now;
    save(tx, Some(&from), to)?;
    Ok("Restored the initiative.".into())
}
