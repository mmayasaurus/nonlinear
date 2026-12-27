//! What a pull request does to the issue that it finishes: opened is In review, merged is Done
//! or Needs a check, and closed without that is a step back.
//!
//! Only a change moves an issue, and only if it came after the last time that somebody moved the
//! issue by hand. How its pull requests are says nothing alone.

use nonlinear_wire::PullState;
use rusqlite::{Connection, OptionalExtension, params};

use crate::claims::{self, NEEDS_CHECK, holder, status_kind};
use crate::issues::{is_there, issue_name, proof_level};
use crate::teams::{Way, move_issue};
use crate::{CoreError, Followed, Ms, Tx};

/// How a pull request counts for its issue.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Counts {
    /// It isn't ready for anybody to look at.
    Draft,
    Ready,
    /// Into the main branch.
    Merged,
    Closed,
    /// Anybody can have opened it, so it says nothing about the issue.
    NotYet,
}

impl Counts {
    pub(crate) fn of(state: PullState, into_default: bool, from_outside: bool) -> Counts {
        match state {
            PullState::Merged if into_default => Counts::Merged,
            _ if from_outside => Counts::NotYet,
            PullState::Draft => Counts::Draft,
            // One that went into another branch still has to get into the main one.
            PullState::Open | PullState::Merged => Counts::Ready,
            PullState::Closed => Counts::Closed,
        }
    }
}

/// What changed about the pull requests of one issue since the last look.
#[derive(Debug, Clone)]
pub(crate) struct Changed {
    /// The issue's number in the database.
    pub issue: i64,
    /// The pull request that the history names, by its number on GitHub.
    pub pull: u32,
    /// When one of them became ready, by the Mac's clock. Nothing also if nobody can tell.
    pub ready_at: Option<Ms>,
    /// When one of them stopped being ready. The same.
    pub left_at: Option<Ms>,
}

/// Moves an issue along, if what changed is a reason to.
pub(crate) fn follow(tx: &Tx, changed: &Changed) -> Result<Option<Followed>, CoreError> {
    let issue = changed.issue;
    if !is_there(tx.conn, issue)? {
        return Ok(None);
    }
    let from = status_kind(tx.conn, issue)?;
    let is_early = matches!(from.as_str(), "backlog" | "todo" | "progress");
    if !is_early && from != "review" {
        return Ok(None);
    }
    let by_hand = moved_by_hand(tx.conn, issue)?;
    let is_newer = |at: Option<Ms>| at.is_some_and(|at| by_hand.is_none_or(|then| at > then));
    let all = those_that_count(tx.conn, issue, by_hand)?;
    let has = |what: Counts| all.iter().any(|(counts, _)| *counts == what);
    let way = Way {
        pull: Some(changed.pull),
        ..Way::default()
    };
    if has(Counts::Ready) {
        if !is_early || !is_newer(changed.ready_at) {
            return Ok(None);
        }
        move_issue(tx, issue, "review", way)?;
    } else if has(Counts::Merged) {
        // A draft is still to come.
        if has(Counts::Draft) {
            return Ok(None);
        }
        // What changed last may be another one that was closed.
        let merged = all.iter().filter(|(counts, _)| *counts == Counts::Merged);
        let merged = merged.map(|(_, number)| *number);
        let is_it = merged.clone().any(|number| number == changed.pull);
        let last = merged.max().filter(|_| !is_it);
        finish(tx, issue, way, last.unwrap_or(changed.pull))?;
    } else {
        if is_early || !is_newer(changed.left_at) {
            return Ok(None);
        }
        // Nobody can check an issue that is in review, so whoever has it works on it.
        let at_work = holder(tx.conn, issue)?.is_some();
        move_issue(tx, issue, if at_work { "progress" } else { "todo" }, way)?;
    }
    Ok(Some(Followed {
        issue: issue_name(tx.conn, issue)?,
        pull: changed.pull,
        from,
        to: status_kind(tx.conn, issue)?,
    }))
}

/// When somebody last gave the issue another status by hand: the owner or an agent, also by
/// claiming it, letting it go, or taking back a move to another team. What a pull request did
/// isn't by hand, and neither is what Nonlinear does by itself, such as ending a claim that
/// nobody was heard from.
fn moved_by_hand(conn: &Connection, issue: i64) -> Result<Option<Ms>, CoreError> {
    let kind = |side: &str| {
        format!("(SELECT statuses.kind FROM statuses WHERE statuses.id = {side} ->> 'status')")
    };
    let sql = format!(
        "SELECT at FROM events WHERE issue_id = ?1 AND actor <> 'system'
             AND (events.kind = 'issue.status'
                 OR events.kind = 'issue.team' AND {} IS NOT {})
         ORDER BY id DESC LIMIT 1",
        kind("before"),
        kind("after")
    );
    let at = conn.query_row(&sql, [issue], |r| r.get(0));
    Ok(at.optional()?)
}

/// How each pull request that finishes an issue counts, and its number, in the repositories that
/// somebody still looks at.
///
/// A merge into the main branch only counts if it is newer than what somebody did by hand. An
/// older one has had its effect, or came too late for it.
fn those_that_count(
    conn: &Connection,
    issue: i64,
    by_hand: Option<Ms>,
) -> Result<Vec<(Counts, u32)>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT pull_requests.state, into_default, from_outside, pull_requests.number
         FROM issue_pulls JOIN pull_requests ON pull_requests.id = pull_id
         WHERE issue_id = ?1 AND kind = 'finishes'
             AND EXISTS(SELECT 1 FROM repo_teams WHERE repo_teams.repo_id = pull_requests.repo_id)
             AND (pull_requests.state <> 'merged' OR NOT into_default
                 OR merged_at IS NOT NULL AND (?2 IS NULL OR merged_at > ?2))",
    )?;
    let mut rows = statement.query(params![issue, by_hand])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        let state = crate::pulls::state_of(&row.get::<_, String>(0)?)?;
        all.push((Counts::of(state, row.get(1)?, row.get(2)?), row.get(3)?));
    }
    Ok(all)
}

/// The work is in the main branch. What the issue needs then goes by the same rules as when an
/// agent says that it is done. Whoever has it by now hasn't said so, and maybe opened another
/// one or none at all. So its claim ends with a handoff that says what happened.
fn finish(tx: &Tx, issue: i64, way: Way, merged: u32) -> Result<(), CoreError> {
    let unproven: bool = tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM done_means WHERE issue_id = ?1 AND met_at IS NULL)",
        [issue],
        |r| r.get(0),
    )?;
    let is_done = proof_level(tx.conn, issue)? == "checks" && !unproven;
    let to = if is_done { "done" } else { NEEDS_CHECK };
    claims::end_by_a_merge(tx, issue, merged, to)?;
    let way = Way {
        unstick: true,
        ..way
    };
    move_issue(tx, issue, to, way)
}
