//! An issue that the owner gave an agent while it wasn't on shift. It waits for that agent,
//! nobody else gets it meanwhile, and the agent has it as soon as it signs on.
//!
//! It counts only while the agent is in the crew, works in the issue's team, and the issue is
//! open. So whoever retires an agent or moves an issue has nothing to clear here.

use nonlinear_wire::NextFor;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::json;

use crate::claims::{NEEDS_CHECK, can_be_given, holder, start, status_kind};
use crate::issues::{Found, issue_name, touch};
use crate::proof::may_take_check;
use crate::undo::Event;
use crate::{CoreError, StandDownCode, Tx};

/// The number of the agent that an issue `i` waits for.
pub(crate) const KEPT_FOR: &str = "(SELECT k.id FROM crew k WHERE k.id = i.next_for
     AND k.trashed_at IS NULL AND i.finished_at IS NULL
     AND (NOT EXISTS(SELECT 1 FROM crew_teams x WHERE x.crew_id = k.id)
          OR EXISTS(SELECT 1 FROM crew_teams x WHERE x.crew_id = k.id AND x.team_id = i.team_id)))";

/// Who an issue waits for, with the agent's number.
pub(crate) fn of(conn: &Connection, issue: i64) -> Result<Option<(i64, NextFor)>, CoreError> {
    let sql = format!(
        "SELECT crew.id, crew.name, i.next_since FROM issues i JOIN crew ON crew.id = {KEPT_FOR}
         WHERE i.id = ?1"
    );
    Ok(conn
        .prepare_cached(&sql)?
        .query_row([issue], |r| {
            let (crew, since) = (r.get(1)?, r.get(2)?);
            Ok((r.get(0)?, NextFor { crew, since }))
        })
        .optional()?)
}

/// Keeps an issue for an agent, or for nobody.
pub(crate) fn keep(tx: &Tx, issue: i64, crew: Option<i64>) -> Result<(), CoreError> {
    let before = of(tx.conn, issue)?.map(|(crew, _)| crew);
    if before == crew {
        return Ok(());
    }
    tx.conn.execute(
        "UPDATE issues SET next_for = ?2, next_since = iif(?2 IS NULL, NULL, ?3) WHERE id = ?1",
        params![issue, crew, tx.now],
    )?;
    touch(tx, issue)?;
    tx.event(
        "issue.next_for",
        Some(issue),
        json!({ "crew": before }),
        json!({ "crew": crew }),
    )
}

/// Somebody has the issue now, so it waits for nobody. The start of the claim says the rest.
pub(crate) fn is_taken(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE issues SET next_for = NULL, next_since = NULL WHERE id = ?1 AND next_for IS NOT NULL",
        [issue],
    )?;
    Ok(())
}

/// Refuses an issue that waits for another agent.
pub(crate) fn check(conn: &Connection, crew: i64, issue: &Found) -> Result<(), CoreError> {
    match of(conn, issue.id)? {
        Some((other, kept)) if other != crew => Err(CoreError::StandDown {
            code: StandDownCode::Claimed,
            message: format!(
                "The owner reserved {} for \"{}\". Choose another issue.",
                issue.name, kept.crew
            ),
            detail: json!({ "crew": kept.crew, "since": kept.since }),
        }),
        _ => Ok(()),
    }
}

/// The agent has just signed on, so it gets what waited for it. What it can't have at this
/// moment, because of a pause for example, goes on waiting, and `next` offers it first.
pub(crate) fn hand_over(tx: &Tx, crew: i64, session: &str) -> Result<(), CoreError> {
    let waiting: Vec<(i64, i64)> = tx
        .conn
        .prepare_cached(&format!(
            "SELECT i.id, i.team_id FROM issues i JOIN teams t ON t.id = i.team_id
             WHERE i.next_for = ?1 AND {KEPT_FOR} = ?1
               AND i.trashed_at IS NULL AND t.trashed_at IS NULL
             ORDER BY CASE i.priority WHEN 0 THEN 5 ELSE i.priority END, i.id"
        ))?
        .query_map([crew], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (id, team) in waiting {
        let name = issue_name(tx.conn, id)?;
        let issue = Found { id, team, name };
        let kind = status_kind(tx.conn, id)?;
        if kind == "triage" || holder(tx.conn, id)?.is_some() {
            continue;
        }
        let needs_check = kind == NEEDS_CHECK;
        let may = || {
            crate::resting::check_new(tx, crew, session)?;
            crate::pause::check(tx, crew, session, &issue)?;
            if needs_check {
                may_take_check(tx.conn, tx.now, crew, &issue)?;
            }
            Ok(())
        };
        match may() {
            Ok(()) => drop(start(tx, id, session, needs_check, true)?),
            Err(CoreError::StandDown { .. } | CoreError::Forbidden(_) | CoreError::Invalid(_)) => {}
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let issue = event
        .issue
        .ok_or_else(|| CoreError::Invalid("Open the issue and try again.".into()))?;
    let name = issue_name(tx.conn, issue)?;
    // Nothing of an issue changes while it or its team is in Trash.
    let found = crate::issues::find_issue(tx.conn, &name)?;
    let now = of(tx.conn, issue)?.map(|(crew, _)| crew);
    if now != event.after["crew"].as_i64() || holder(tx.conn, issue)?.is_some() {
        return Err(CoreError::Invalid(format!(
            "{name} has been claimed, or who it’s reserved for has changed. Open the issue to change the assignment."
        )));
    }
    let before = event.before["crew"].as_i64();
    if let Some(crew) = before {
        crate::people::person(tx.conn, &json!(crew))?.can_be_chosen()?;
        // It may be closed by now, or in another team.
        can_be_given(tx, crew, &found)?;
    }
    keep(tx, issue, before)?;
    Ok(match of(tx.conn, issue)? {
        Some((_, kept)) => format!("{name} is reserved for \"{}\" again.", kept.crew),
        None => format!("Any agent can take {name}."),
    })
}
