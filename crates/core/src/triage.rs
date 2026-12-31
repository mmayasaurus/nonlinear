//! Triage is a status. Showing it turns on intake, hiding it never moves an issue.
use jiff::tz::TimeZone;
use nonlinear_wire::{InTriage, Snoozed, Triage, TriageAnswer, TriageRule, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::json;

use crate::claims::{held_by, may_work_in, quiet_before, status_kind};
use crate::issues::{Found, add_comment, find_issue, is_there, issue_name};
use crate::store::newest_event;
use crate::teams::{Way, first_status, status_numbered, team_id};
use crate::undo::Event;
use crate::undo_rules::events_of_step;
use crate::{Actor, CoreError, Ctx, Ms, Store, Tx};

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
    let status = first_status(tx.conn, team, "triage")?;
    if status.hidden || (!outside && !rule(tx.conn, team)?.agents_wait) {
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
    let (agents_wait, sorted_by, needs) = conn.query_row(
        "SELECT agents_wait, sorted_by, triage_needs FROM teams WHERE id=?1 AND trashed_at IS NULL",
        [team],
        |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, String>(2)?)),
    ).optional()?.ok_or_else(|| CoreError::NotFound("Restore the team before changing Triage settings.".into()))?;
    Ok(TriageRule {
        agents_wait,
        sorted_by,
        needs: serde_json::from_str(&needs)?,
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
    if let Some(crew) = to.sorted_by
        && from.sorted_by != to.sorted_by
    {
        crate::people::person(tx.conn, &json!(crew))?.can_be_chosen()?;
        if !may_work_in(tx.conn, crew, team)? {
            return Err(CoreError::Invalid(
                "Choose an agent who works on this team.".into(),
            ));
        }
    }
    tx.conn.execute(
        "UPDATE teams SET agents_wait=?2, sorted_by=?3, triage_needs=?4 WHERE id=?1",
        params![
            team,
            to.agents_wait,
            to.sorted_by,
            serde_json::to_string(&to.needs)?
        ],
    )?;
    tx.event(
        "team.triage",
        None,
        json!({"team":team,"rule":from}),
        json!({"team":team,"rule":to}),
    )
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
                rules.insert(prefix, rule(conn, id)?);
            }
            let mut rows = conn.prepare(
                "SELECT i.id, i.found_at FROM issues i JOIN teams t ON t.id=i.team_id
                JOIN statuses s ON s.id=i.status_id WHERE s.kind='triage' AND i.trashed_at IS NULL
                AND t.trashed_at IS NULL AND (?1 IS NULL OR t.id=?1) ORDER BY i.created_at, i.id",
            )?;
            let mut waiting = Vec::new();
            let now = self.now();
            let before = quiet_before(conn, now, self.limits())?;
            for row in rows.query_map([team], |r| Ok((r.get(0)?, r.get::<_, Option<i64>>(1)?)))? {
                let (id, source) = row?;
                let found_at = match source {
                    Some(source) if is_there(conn, source)? => Some(issue_name(conn, source)?),
                    _ => None,
                };
                waiting.push(InTriage {
                    issue: crate::views::issue_view(conn, id, before, ctx.actor)?,
                    found_at,
                    away: snoozed(conn, id, now)?,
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
                let (outside, author): (bool, String) = tx.conn.query_row(
                    "SELECT outside,created_by FROM issues WHERE id=?1",
                    [issue.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )?;
                if outside && ids.len() > 1 {
                    return Err(CoreError::Invalid(
                        "Review each outside issue separately.".into(),
                    ));
                }
                if ctx.actor != Actor::Owner {
                    let allowed = match ctx.actor {
                        Actor::Crew(crew) => {
                            !outside
                                && author != ctx.actor.author()?
                                && rule(tx.conn, issue.team)?.sorted_by == Some(crew)
                                && may_work_in(tx.conn, crew, issue.team)?
                                && !first_status(tx.conn, issue.team, "triage")?.hidden
                        }
                        _ => false,
                    };
                    if !allowed {
                        return Err(CoreError::Forbidden(format!(
                            "Leave {id} in Triage for the owner to review."
                        )));
                    }
                }
                decide(tx, &issue, verdict)?;
            }
            events_of_step(tx.conn, since)
        })
    }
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
                "SELECT id, name FROM statuses WHERE team_id=?1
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
        TriageAnswer::PutAway { until, from } => {
            if let Some(day) = until
                && (!crate::edit_forms::is_day(&json!(day)) || day <= &today(tx.now)?)
            {
                return Err(CoreError::Invalid("Choose a future date.".into()));
            }
            return put_away(
                tx,
                issue.id,
                from.as_ref(),
                Some(&Snoozed {
                    until: until.clone(),
                }),
            );
        }
        TriageAnswer::AskBack { question, from } => {
            check_away(tx, issue.id, from.as_ref())?;
            comment(question)?;
            return save_away(tx, issue.id, from.as_ref(), Some(&Snoozed { until: None }));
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

fn today(now: Ms) -> Result<String, CoreError> {
    crate::days::day_of(now, &TimeZone::system())
        .map(|day| day.to_string())
        .ok_or_else(|| CoreError::Invalid("Check the date on your Mac.".into()))
}

const ASLEEP: &str = "NOT EXISTS (SELECT 1 FROM events e WHERE e.issue_id=snoozed.issue_id
    AND e.id>snoozed.since_event AND e.kind IN ('comment.add','ask.answer','ask.report','attachment.add','pull.new','pull.change'))";

pub(crate) fn count(conn: &Connection, now: Ms) -> Result<u32, CoreError> {
    Ok(conn.prepare_cached(&format!(
        "SELECT count(*) FROM statuses s JOIN issues i ON i.status_id=s.id JOIN teams t ON t.id=i.team_id
         WHERE s.kind='triage' AND i.trashed_at IS NULL AND t.trashed_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM snoozed WHERE whose='owner' AND issue_id=i.id
         AND (until IS NULL OR until > ?1) AND {ASLEEP})"
    ))?.query_row([today(now)?], |r| r.get(0))?)
}

/// Activity after the snooze wakes the issue. A question written in the same step
/// comes before the snooze, so it can't answer itself.
pub(crate) fn snoozed(
    conn: &Connection,
    issue: i64,
    now: Ms,
) -> Result<Option<Snoozed>, CoreError> {
    let away = conn
        .prepare_cached(&format!(
            "SELECT until FROM snoozed WHERE whose='owner' AND issue_id=?1 AND {ASLEEP}"
        ))?
        .query_row([issue], |r| Ok(Snoozed { until: r.get(0)? }))
        .optional()?;
    if let Some(day) = away.as_ref().and_then(|a| a.until.as_ref())
        && day <= &today(now)?
    {
        return Ok(None);
    }
    Ok(away)
}

fn check_away(tx: &Tx, issue: i64, from: Option<&Snoozed>) -> Result<(), CoreError> {
    if snoozed(tx.conn, issue, tx.now)?.as_ref() != from {
        return Err(CoreError::Invalid(
            "The snooze settings changed. Review the issue and try again.".into(),
        ));
    }
    Ok(())
}

pub(crate) fn put_away(
    tx: &Tx,
    issue: i64,
    from: Option<&Snoozed>,
    to: Option<&Snoozed>,
) -> Result<(), CoreError> {
    check_away(tx, issue, from)?;
    if from == to {
        return Ok(());
    }
    save_away(tx, issue, from, to)
}

fn save_away(
    tx: &Tx,
    issue: i64,
    from: Option<&Snoozed>,
    to: Option<&Snoozed>,
) -> Result<(), CoreError> {
    tx.event("issue.snooze", Some(issue), json!(from), json!(to))?;
    if let Some(to) = to {
        tx.conn.execute("INSERT INTO snoozed (whose,issue_id,until,since_event) VALUES ('owner',?1,?2,?3)
           ON CONFLICT(whose,issue_id) DO UPDATE SET until=excluded.until,since_event=excluded.since_event",
            params![issue, to.until, newest_event(tx.conn)?])?;
    } else {
        tx.conn.execute(
            "DELETE FROM snoozed WHERE whose='owner' AND issue_id=?1",
            [issue],
        )?;
    }
    Ok(())
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    if let Some(issue) = event.issue {
        let name = issue_name(tx.conn, issue)?;
        find_issue(tx.conn, &name)?;
        let from: Option<Snoozed> = serde_json::from_value(event.after.clone())?;
        let to: Option<Snoozed> = serde_json::from_value(event.before.clone())?;
        let day = today(tx.now)?;
        let active = |away: &Snoozed| away.until.as_ref().is_none_or(|until| until > &day);
        let to = to.filter(active);
        if snoozed(tx.conn, issue, tx.now)? != to {
            put_away(tx, issue, from.filter(active).as_ref(), to.as_ref())?;
        }
        Ok(format!("Restored the snooze settings for {name}."))
    } else {
        let team = event.after["team"].as_i64().unwrap_or_default();
        set_rule(
            tx,
            team,
            &serde_json::from_value(event.after["rule"].clone())?,
            &serde_json::from_value(event.before["rule"].clone())?,
        )?;
        Ok("Restored the team’s Triage settings.".into())
    }
}
