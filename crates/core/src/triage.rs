//! Triage is a status. Showing it turns on intake, hiding it never moves an issue.
use std::collections::HashSet;

use crate::snooze::{check_away, put_away, save_away, snoozed, today};
use nonlinear_wire::{InTriage, Snoozed, Triage, TriageAnswer, TriageRule, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::json;

use crate::access::{can_see_team, visible_issue_id};
use crate::claims::{held_by, may_work_in, quiet_before, status_kind};
use crate::issues::{Found, add_comment, find_issue};
use crate::store::newest_event;
use crate::teams::{Status, Way, first_status, status_numbered, team_id};
use crate::undo::Event;
use crate::undo_rules::events_of_step;
use crate::{Actor, CoreError, Ctx, Ms, Store, Tx};

/// An issue with outside text begins here whenever the team uses Triage.
pub(crate) fn for_outside(conn: &Connection, team: i64) -> Result<Option<Status>, CoreError> {
    let status = first_status(conn, team, "triage")?;
    Ok((!status.hidden).then_some(status))
}

pub(crate) fn arrival(
    tx: &Tx,
    team: i64,
    parent: Option<i64>,
    outside: bool,
) -> Result<(Option<i64>, Option<i64>), CoreError> {
    let agent = matches!(tx.ctx.actor, Actor::Crew(_));
    if !outside && !agent {
        return Ok((None, None));
    }
    let Some(status) = for_outside(tx.conn, team)? else {
        return Ok((None, None));
    };
    if !outside && !rule(tx.conn, team)?.agents_wait {
        return Ok((None, None));
    }
    let mut found_at = None;
    if let (Actor::Crew(crew), Some(session)) = (tx.ctx.actor, &tx.ctx.session) {
        for claim in held_by(tx.conn, session)? {
            if claim.crew != crew || claim.check {
                continue;
            }
            if !outside
                && parent == Some(claim.issue)
                && tx.conn.query_row(
                    "SELECT team_id = ?1 FROM issues WHERE id = ?2",
                    (team, claim.issue),
                    |r| r.get::<_, bool>(0),
                )?
            {
                return Ok((None, None));
            }
            found_at = Some(claim.issue);
        }
    }
    Ok((Some(status.id), found_at))
}

pub(crate) fn rule(conn: &Connection, team: i64) -> Result<TriageRule, CoreError> {
    let (agents_wait, sorted_by, needs, also) = conn.query_row(
        "SELECT agents_wait, sorted_by, triage_needs, also_sort FROM teams WHERE id=?1 AND trashed_at IS NULL",
        [team],
        |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?)),
    ).optional()?.ok_or_else(|| CoreError::NotFound("Restore the team before changing Triage settings.".into()))?;
    Ok(TriageRule {
        agents_wait,
        sorted_by,
        needs: serde_json::from_str(&needs)?,
        also: serde_json::from_str(&also)?,
    })
}

fn set_rule(tx: &Tx, team: i64, from: &TriageRule, to: &TriageRule) -> Result<(), CoreError> {
    if rule(tx.conn, team)? != *from {
        return Err(CoreError::Invalid(
            "Triage settings changed. Review them and try again.".into(),
        ));
    }
    if from == to {
        return Ok(());
    }
    let before: HashSet<i64> = from.sorters().collect();
    let mut named = HashSet::new();
    for crew in to.sorters() {
        if !named.insert(crew) {
            return Err(CoreError::Invalid(
                "An agent appears twice. Select each agent only once.".into(),
            ));
        }
        if before.contains(&crew) {
            continue;
        }
        crate::people::person(tx.conn, &json!(crew))?.can_be_chosen()?;
        if !may_work_in(tx.conn, crew, team)? {
            return Err(CoreError::Invalid(
                "Choose an agent who works on this team.".into(),
            ));
        }
    }
    tx.conn.execute(
        "UPDATE teams SET agents_wait=?2, sorted_by=?3, triage_needs=?4, also_sort=?5 WHERE id=?1",
        params![
            team,
            to.agents_wait,
            to.sorted_by,
            serde_json::to_string(&to.needs)?,
            serde_json::to_string(&to.also)?
        ],
    )?;
    tx.event(
        "team.triage",
        None,
        json!({"team":team,"rule":from}),
        json!({"team":team,"rule":to}),
    )
}

/// Which agent sorts an issue, with its name. Each goes to one of them, so that no two look at the
/// same one, and never to whoever filed it. What came from outside is the owner's alone.
fn sorter(
    conn: &Connection,
    rule: &TriageRule,
    issue: i64,
) -> Result<Option<(i64, String)>, CoreError> {
    let sorters: Vec<i64> = rule.sorters().collect();
    let mut can = conn.prepare_cached(
        "SELECT c.id, c.name FROM json_each(?2) s JOIN crew c ON c.id = s.value
         JOIN issues i ON i.id = ?1
         WHERE c.trashed_at IS NULL AND NOT i.outside AND i.created_by <> 'crew:' || c.id
           AND (NOT EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = c.id)
                OR EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = c.id AND team_id = i.team_id))
         ORDER BY s.key",
    )?;
    let mut can: Vec<(i64, String)> = can
        .query_map(params![issue, json!(sorters).to_string()], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?
        .collect::<Result<_, _>>()?;
    Ok(match usize::try_from(issue) {
        Ok(number) if !can.is_empty() => Some(can.swap_remove(number % can.len())),
        _ => None,
    })
}

impl Store {
    pub fn set_triage_rule(
        &self,
        ctx: &Ctx,
        team: &str,
        from: &TriageRule,
        to: &TriageRule,
    ) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change Triage settings.".into(),
            ));
        }
        self.write(ctx, "set_triage_rule", &(team, from, to), |tx| {
            let since = newest_event(tx.conn)?;
            set_rule(tx, team_id(tx.conn, team)?, from, to)?;
            events_of_step(tx.conn, since)
        })
    }

    pub fn triage(&self, ctx: &Ctx, team: Option<&str>) -> Result<Triage, CoreError> {
        self.read(|conn| {
            let team = team.map(|p| team_id(conn, p)).transpose()?;
            let mut teams = conn.prepare(
                "SELECT id,prefix FROM teams WHERE trashed_at IS NULL AND (?1 IS NULL OR id=?1)",
            )?;
            let mut rules = std::collections::BTreeMap::new();
            for pair in teams.query_map([team], |r| Ok((r.get(0)?, r.get(1)?)))? {
                let (id, prefix) = pair?;
                if can_see_team(conn, ctx.actor, id)? {
                    rules.insert(prefix, rule(conn, id)?);
                }
            }
            let mut rows = conn.prepare(
                "SELECT i.id, i.found_at, t.prefix FROM issues i JOIN teams t ON t.id=i.team_id
                JOIN statuses s ON s.id=i.status_id WHERE s.kind='triage' AND i.trashed_at IS NULL
                AND t.trashed_at IS NULL AND (?1 IS NULL OR t.id=?1) ORDER BY i.created_at, i.id",
            )?;
            let mut waiting = Vec::new();
            let now = self.now();
            let before = quiet_before(conn, now, self.limits())?;
            let mut rows = rows.query([team])?;
            while let Some(row) = rows.next()? {
                if !rules.contains_key(&row.get::<_, String>(2)?) {
                    continue;
                }
                let id = row.get(0)?;
                let sorter = match rules.get(&row.get::<_, String>(2)?) {
                    Some(rule) => sorter(conn, rule, id)?.map(|(_, name)| name),
                    None => None,
                };
                let found_at = visible_issue_id(conn, ctx.actor, row.get(1)?)?;
                waiting.push(InTriage {
                    issue: crate::views::issue_view(self, conn, id, before, ctx.actor)?,
                    found_at,
                    away: snoozed(conn, id, now)?,
                    sorter,
                });
            }
            Ok(Triage { rules, waiting })
        })
    }

    pub fn judge(
        &self,
        ctx: &Ctx,
        ids: &[String],
        verdict: &TriageAnswer,
    ) -> Result<Vec<i64>, CoreError> {
        self.write(ctx, "judge", &(ids, verdict), |tx| {
            crate::sizes::changed_at_once(ids.len())?;
            if ids.is_empty() {
                return Err(CoreError::Invalid("Choose an issue in Triage.".into()));
            }
            let since = newest_event(tx.conn)?;
            for id in ids {
                let issue = find_issue(tx.conn, id)?;
                if issue.name != id.to_ascii_uppercase()
                    || status_kind(tx.conn, issue.id)? != "triage"
                {
                    return Err(CoreError::Invalid(format!(
                        "{id} moved. Check Triage and try again."
                    )));
                }
                let outside: bool = tx.conn.query_row(
                    "SELECT outside FROM issues WHERE id=?1",
                    [issue.id],
                    |r| r.get(0),
                )?;
                // Snoozing decides nothing: it stays in Triage and comes back.
                let only_away = matches!(verdict, TriageAnswer::PutAway { .. });
                if outside && ids.len() > 1 && !only_away {
                    return Err(CoreError::Invalid(
                        "Review each outside issue separately.".into(),
                    ));
                }
                if ctx.actor != Actor::Owner {
                    let rule = rule(tx.conn, issue.team)?;
                    let sorts = matches!(ctx.actor, Actor::Crew(crew)
                        if rule.sorters().any(|one| one == crew)
                            && may_work_in(tx.conn, crew, issue.team)?)
                        && !first_status(tx.conn, issue.team, "triage")?.hidden;
                    let other = match sorter(tx.conn, &rule, issue.id)? {
                        Some((crew, name)) if sorts => {
                            (ctx.actor != Actor::Crew(crew)).then_some((crew, name))
                        }
                        _ => {
                            return Err(CoreError::Forbidden(format!(
                                "Leave {id} in Triage for the owner to review."
                            )));
                        }
                    };
                    // Nobody waits for one that isn't there.
                    if let Some((crew, name)) = other
                        && (ctx.actor.author()? == author(tx.conn, issue.id)?
                            || crate::claims::on_shift(tx, crew)?.is_some())
                    {
                        return Err(CoreError::Forbidden(format!(
                            "{id} goes to \"{name}\" for review. Choose another issue in Triage."
                        )));
                    }
                }
                decide(tx, &issue, verdict)?;
            }
            events_of_step(tx.conn, since)
        })
    }
}

fn author(conn: &Connection, issue: i64) -> Result<String, CoreError> {
    let sql = "SELECT created_by FROM issues WHERE id = ?1";
    Ok(conn.query_row(sql, [issue], |r| r.get(0))?)
}

fn decide(tx: &Tx, issue: &Found, answer: &TriageAnswer) -> Result<(), CoreError> {
    let comment = |text: &str| {
        if text.trim().is_empty() {
            return Err(CoreError::Invalid(
                "Enter a reason or question first.".into(),
            ));
        }
        let comment = add_comment(tx, issue.id, "comment", text, None)?;
        tx.conn.execute("UPDATE comments SET triage_for=(SELECT crew.id FROM issues JOIN crew
            ON issues.created_by = 'crew:' || crew.id WHERE issues.id=?1 AND crew.trashed_at IS NULL)
            WHERE id=?2", (issue.id, comment))?;
        Ok::<_, CoreError>(())
    };
    let to = match answer {
        TriageAnswer::Take { to } => {
            let mut choices = tx.conn.prepare(
                "SELECT id, name FROM statuses WHERE trashed_at IS NULL AND team_id=?1
                 AND kind IN ('todo','backlog') AND NOT hidden",
            )?;
            let mut chosen = None;
            for row in
                choices.query_map([issue.team], |r| Ok((r.get(0)?, r.get::<_, String>(1)?)))?
            {
                let (id, name) = row?;
                if name_key(&name) == name_key(to) {
                    chosen = Some(id);
                    break;
                }
            }
            let id = chosen.ok_or_else(|| {
                CoreError::Invalid("Choose a visible To do or Backlog status.".into())
            })?;
            let target = status_numbered(tx.conn, id)?;
            if target.kind == "todo" {
                use nonlinear_wire::TriageNeed;
                let needs = rule(tx.conn, issue.team)?.needs;
                if !needs.is_empty() {
                    let (kind, project, priority, means): (bool, bool, bool, bool) = tx.conn.query_row(
                        "SELECT type IS NOT NULL, project_id IS NOT NULL, priority > 0,
                         EXISTS(SELECT 1 FROM done_means WHERE issue_id=?1) FROM issues WHERE id=?1",
                        [issue.id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
                    for need in needs {
                        let missing = match need {
                            TriageNeed::Type if !kind => "a type",
                            TriageNeed::Project if !project => "a project",
                            TriageNeed::Priority if !priority => "a priority",
                            TriageNeed::DoneMeans if !means => "a requirement under “Done means”",
                            _ => continue,
                        };
                        return Err(CoreError::Invalid(format!(
                            "Add {missing} to {} before moving it to To do.",
                            issue.name
                        )));
                    }
                }
            }
            if crate::pull_moves::merged_in_triage(tx.conn, issue.id)? {
                first_status(tx.conn, issue.team, "needs_check")?
            } else {
                target
            }
        }
        TriageAnswer::Decline { why } => {
            if let Some(away) = snoozed(tx.conn, issue.id, tx.now)? {
                put_away(tx, issue.id, Some(&away), None)?;
            }
            comment(why)?;
            first_status(tx.conn, issue.team, "canceled")?
        }
        TriageAnswer::Duplicate { of } => {
            crate::relations::set_relations(tx, issue, "duplicate", std::slice::from_ref(of), &[])?;
            first_status(tx.conn, issue.team, "duplicate")?
        }
        TriageAnswer::PutAway {
            until,
            until_ms,
            from,
        } => {
            return put_away(
                tx,
                issue.id,
                from.as_ref(),
                Some(&Snoozed {
                    until: until.clone(),
                    until_ms: *until_ms,
                }),
            );
        }
        TriageAnswer::AskBack { question, from } => {
            check_away(tx, issue.id, from.as_ref())?;
            comment(question)?;
            return save_away(
                tx,
                issue.id,
                from.as_ref(),
                Some(&Snoozed {
                    until: None,
                    until_ms: None,
                }),
            );
        }
    };
    crate::board::by_hand(
        tx,
        issue.id,
        &to,
        Way {
            by_hand: true,
            ..Way::default()
        },
    )
}

pub(crate) fn count(conn: &Connection, now: Ms) -> Result<u32, CoreError> {
    Ok(conn.prepare_cached(
        "SELECT count(*) FROM statuses s JOIN issues i ON i.status_id=s.id JOIN teams t ON t.id=i.team_id
         WHERE s.kind='triage' AND i.trashed_at IS NULL AND t.trashed_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM snoozed WHERE whose='owner' AND issue_id=i.id
         AND woke_at IS NULL AND (until IS NULL OR until > ?1)
         AND (until_ms IS NULL OR until_ms > ?2))"
    )?.query_row(params![today(now)?,now], |r| r.get(0))?)
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let team = event.after["team"].as_i64().unwrap_or_default();
    set_rule(
        tx,
        team,
        &serde_json::from_value(event.after["rule"].clone())?,
        &serde_json::from_value(event.before["rule"].clone())?,
    )?;
    Ok("Restored the team’s Triage settings.".into())
}
