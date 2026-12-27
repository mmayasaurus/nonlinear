//! What a pull request does to the issue that it finishes: opened is In review, merged is Done
//! or Needs a check, and closed without that is a step back.
//!
//! Only a change moves an issue. How its pull requests are says nothing alone, so whatever the
//! owner did by hand since stays.

use nonlinear_wire::PullState;
use rusqlite::Connection;

use crate::claims::{self, NEEDS_CHECK, holder, status_kind};
use crate::issues::{is_there, issue_name, proof_level};
use crate::teams::{Way, move_issue};
use crate::{CoreError, Followed, Tx};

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
    /// One of them is ready now and wasn't before.
    pub is_ready: bool,
    /// One of them was ready before and isn't now.
    pub was_ready: bool,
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
    let all = those_that_count(tx.conn, issue)?;
    let has = |what: Counts| all.iter().any(|(counts, _)| *counts == what);
    let way = Way {
        pull: Some(changed.pull),
        ..Way::default()
    };
    if has(Counts::Ready) {
        if !is_early || !changed.is_ready {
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
        if is_early || !changed.was_ready {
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

/// How each pull request that finishes an issue counts, and its number, in the repositories that somebody
/// still looks at.
///
/// One that was merged only counts if it named the issue by then, and that is what the history
/// has. A merge into the main branch also has to be newer than the issue's status: an older one
/// has had its effect, and somebody has put the issue elsewhere since. That a pull request
/// brought it to In review is no such change.
fn those_that_count(conn: &Connection, issue: i64) -> Result<Vec<(Counts, u32)>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT pull_requests.state, into_default, from_outside, pull_requests.number
         FROM issue_pulls JOIN pull_requests ON pull_requests.id = pull_id
         WHERE issue_id = ?1 AND kind = 'finishes'
             AND EXISTS(SELECT 1 FROM repo_teams WHERE repo_teams.repo_id = pull_requests.repo_id)
             AND (pull_requests.state <> 'merged' OR EXISTS(
                 SELECT 1 FROM events WHERE events.issue_id = ?1
                     AND events.kind IN ('pull.new', 'pull.change')
                     AND after ->> 'pull' = pull_id
                     AND (after ->> 'what' = 'merged elsewhere'
                         OR after ->> 'what' = 'merged' AND events.id > (
                             SELECT coalesce(max(moves.id), 0) FROM events moves
                             WHERE moves.issue_id = ?1 AND moves.kind = 'issue.status'
                                 AND NOT (moves.after ->> 'kind' = 'review'
                                     AND moves.after ->> 'pull' IS NOT NULL)))))",
    )?;
    let mut rows = statement.query([issue])?;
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
