//! What a pull request does to the issue that it finishes: opened is In review, merged is Done
//! or Needs a check, and closed without that takes back what the opening did.
//!
//! Only a change moves an issue, and only if it came after the last time that somebody moved the
//! issue by hand. How its pull requests are says nothing alone.

use nonlinear_wire::{MergedMove, OpenMove, PullState};
use rusqlite::{Connection, OptionalExtension, params};

use crate::claims::{self, NEEDS_CHECK, holder, status_kind};
use crate::inbox::{self, About};
use crate::issues::{is_there, issue_name, known_issue, proof_level};
use crate::proof::{nobody_has_to_look, only_the_owner_checks};
use crate::pull_ids::begins_with;
use crate::pulls::When;
use crate::teams::{Status, Way, first_status, move_issue, put_in, status_numbered};
use crate::{CoreError, Followed, InboxKind, Ms, Tx};

/// How a pull request counts for its issue.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Counts {
    /// It isn't ready for anybody to look at.
    Draft,
    Ready,
    /// Into the main branch.
    Merged,
    Closed,
    /// Anybody can have opened it, or a program did, so it says nothing about the issue.
    NotYet,
}

impl Counts {
    pub(crate) fn of(state: PullState, into_default: bool, only_shown: bool) -> Counts {
        match state {
            PullState::Merged if into_default => Counts::Merged,
            _ if only_shown => Counts::NotYet,
            PullState::Draft => Counts::Draft,
            // One that went into another branch still has to get into the main one.
            PullState::Open | PullState::Merged => Counts::Ready,
            PullState::Closed => Counts::Closed,
        }
    }
}

/// Whether this is a branch for the issue, as Nonlinear names them. A program takes the title of
/// its pull request from what others wrote, and "backport/tst-1" has its ID from there too. So
/// what a program opens is only shown, unless its branch begins with the ID.
pub(crate) fn is_its_branch(
    conn: &Connection,
    branch: &str,
    issue: i64,
) -> Result<bool, CoreError> {
    let Some(named) = begins_with(branch) else {
        return Ok(false);
    };
    match known_issue(conn, &named.id()) {
        Ok((found, _)) => Ok(found.id == issue),
        Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => Ok(false),
        Err(error) => Err(error),
    }
}

/// Whether what happens in a repository moves an issue. It does if a team has the repository that
/// isn't in the trash: those are the ones that `repos_to_ask` asks for, and about any other nobody
/// knows how it is by now. And it doesn't if the issue's own team took it off its list. A team
/// that never had it is another matter: its issue came from one that has.
pub(crate) fn moves_issues_of(
    conn: &Connection,
    repo: i64,
    issue: i64,
    merged_at: Option<Ms>,
) -> Result<bool, CoreError> {
    let sql = "SELECT EXISTS(SELECT 1 FROM repo_teams JOIN teams ON teams.id = team_id
                   WHERE repo_id = ?1 AND linked_at IS NOT NULL AND teams.trashed_at IS NULL)
               AND NOT EXISTS(SELECT 1 FROM repo_teams JOIN issues USING(team_id)
                   WHERE repo_id = ?1 AND issues.id = ?2
                     AND (linked_at IS NULL OR linked_at >= ?3))";
    Ok(conn.query_row(sql, params![repo, issue, merged_at], |r| r.get(0))?)
}

/// What changed about the pull requests of one issue since the last look.
#[derive(Debug, Clone, Default)]
pub(crate) struct Changed {
    /// The issue's number in the database.
    pub issue: i64,
    /// The pull request that the history names, by its number on GitHub.
    pub pull: u32,
    pub ready_at: When,
    pub draft_at: When,
    pub draft_closed_at: When,
    pub left_at: When,
}

fn rules_for_issue(conn: &Connection, issue: i64) -> Result<nonlinear_wire::MergeRules, CoreError> {
    let team = conn.query_row("SELECT team_id FROM issues WHERE id=?1", [issue], |r| {
        r.get(0)
    })?;
    crate::git_work::rules(conn, team)
}

/// Moves an issue along, if what changed is a reason to.
pub(crate) fn follow(
    tx: &Tx,
    changed: &Changed,
    first_time: bool,
) -> Result<Option<Followed>, CoreError> {
    let issue = changed.issue;
    if !is_there(tx.conn, issue)? {
        return Ok(None);
    }
    let from = status_kind(tx.conn, issue)?;
    let is_early = matches!(from.as_str(), "backlog" | "todo" | "progress");
    if !is_early && from != "review" {
        return Ok(None);
    }
    let (by_hand, restored) = moved_by_hand(tx.conn, issue)?;
    if restored && first_time {
        return Ok(None);
    }
    let is_newer = |when: When| {
        let at = if restored { when.github } else { when.mac };
        at.is_some_and(|at| by_hand.is_none_or(|then| at > then))
    };
    let all = those_that_count(tx.conn, issue, by_hand, restored)?;
    let has = |what: Counts| all.iter().any(|(counts, _, _)| *counts == what);
    let way = Way {
        pull: Some(changed.pull),
        ..Way::default()
    };
    let on = rules_for_issue(tx.conn, issue)?.on_pull;
    let open = if has(Counts::Ready) {
        Some((on.open, changed.ready_at))
    } else if has(Counts::Draft) && on.draft != OpenMove::Leave && is_newer(changed.draft_at) {
        Some((on.draft, changed.draft_at))
    } else {
        None
    };
    if let Some((choice, when)) = open {
        if !is_newer(when) {
            return Ok(None);
        }
        let target = match choice {
            OpenMove::Leave => return Ok(None),
            OpenMove::Review => "review",
            OpenMove::Progress => "progress",
        };
        if from == target || (!is_early && before_the_pull(tx.conn, issue)?.is_none()) {
            return Ok(None);
        }
        move_issue(tx, issue, target, way)?;
    } else if has(Counts::Merged) {
        // A draft is still to come.
        if has(Counts::Draft) {
            return Ok(None);
        }
        // What changed last may be another one that was closed.
        let merged = all
            .iter()
            .filter(|(counts, _, _)| *counts == Counts::Merged);
        let ids: Vec<i64> = merged.clone().map(|(_, _, id)| *id).collect();
        let merged = merged.map(|(_, number, _)| *number);
        let is_it = merged.clone().any(|number| number == changed.pull);
        let last = merged.max().filter(|_| !is_it);
        if on.merged == MergedMove::Leave {
            crate::merged::evidence(tx, issue, &ids)?;
            return Ok(None);
        }
        finish(
            tx,
            issue,
            way,
            last.unwrap_or(changed.pull),
            &ids,
            on.merged,
        )?;
    } else {
        // A draft that never moved the issue cannot undo an earlier review.
        let draft_closed =
            on.draft != OpenMove::Leave && !has(Counts::Draft) && is_newer(changed.draft_closed_at);
        if !is_newer(changed.left_at) && !draft_closed {
            return Ok(None);
        }
        let Some(back) = before_the_pull(tx.conn, issue)? else {
            return Ok(None);
        };
        put_in(tx, issue, &back, way)?;
    }
    Ok(Some(Followed {
        issue: issue_name(tx.conn, issue)?,
        pull: changed.pull,
        from,
        to: status_kind(tx.conn, issue)?,
    }))
}

/// Where an issue goes back to: to where it was before a pull request took it there.
/// Nothing if that isn't how it came there, because then somebody wants it there.
fn before_the_pull(conn: &Connection, issue: i64) -> Result<Option<Status>, CoreError> {
    let sql = format!(
        "SELECT id, before ->> 'column', before ->> 'kind',
             events.kind = 'issue.status' AND after ->> 'pull' IS NOT NULL
                 AND after ->> 'kind' IN ('progress','review')
         FROM events WHERE issue_id = ?1 AND {MOVED} ORDER BY id DESC LIMIT 1"
    );
    let last = conn.query_row(&sql, [issue], |r| {
        let of_a_pull: bool = r.get(3)?;
        let from: (i64, Option<i64>, Option<String>) = (r.get(0)?, r.get(1)?, r.get(2)?);
        Ok(of_a_pull.then_some(from))
    });
    let Some((event, Some(column), Some(kind))) = last.optional()?.flatten() else {
        return Ok(None);
    };
    let team: i64 = conn.query_row("SELECT team_id FROM issues WHERE id = ?1", [issue], |r| {
        r.get(0)
    })?;
    // Whoever has it is at work on it, also if that began while it was in review.
    let is_held = holder(conn, issue)?.is_some();
    if is_held && kind != "progress" {
        return first_status(conn, team, "progress").map(Some);
    }
    // And whoever had it may have let it go there.
    let sql = "SELECT EXISTS(SELECT 1 FROM claims
                   WHERE issue_id = ?1 AND after_event < ?2 AND ended_event >= ?2)";
    let let_go = || conn.query_row(sql, [issue, event], |r| r.get::<_, bool>(0));
    if kind == "progress" && !is_held && let_go()? {
        return first_status(conn, team, "todo").map(Some);
    }
    // The very column, unless it is gone or the issue belongs to another team by now.
    let sql = "SELECT EXISTS(SELECT 1 FROM statuses WHERE id = ?1 AND team_id = ?2 AND kind = ?3)";
    let is_there = conn.query_row(sql, params![column, team, kind], |r| r.get(0))?;
    match is_there {
        true => status_numbered(conn, column).map(Some),
        false => first_status(conn, team, &kind).map(Some),
    }
}

/// An event that gave an issue another status: a move to another team can do that too.
pub(crate) const MOVED: &str = "(events.kind = 'issue.status' OR events.kind = 'issue.team'
    AND (SELECT kind FROM statuses WHERE statuses.id = before ->> 'status')
        IS NOT (SELECT kind FROM statuses WHERE statuses.id = after ->> 'status'))";

/// When somebody last gave the issue another status by hand: the owner or an agent, also by
/// claiming it, by a verdict, or by taking back a move to another team. What a pull request did
/// isn't by hand. Neither is the way back to To do when a claim ends, whoever ended it: most
/// agents are gone right after they opened their pull request, and that says nothing about the
/// work.
fn moved_by_hand(conn: &Connection, issue: i64) -> Result<(Option<Ms>, bool), CoreError> {
    // Going back chooses the status of every issue then in the backup. History
    // numbers keep their order even when the clock is set back. Until the first
    // start has recorded the exchange, no news can move an issue.
    let sql = format!(
        "SELECT CASE WHEN kind <> 'issue.create' THEN at END, id, 0 FROM events
         WHERE issue_id = ?1 AND actor <> 'system'
             AND ({MOVED} AND after ->> 'let_go' IS NULL OR kind = 'issue.create')
         UNION ALL
         SELECT coalesce((SELECT CAST(value AS INTEGER) FROM settings
                          WHERE key = 'pulls.github' AND value <> ''), ?2),
             CASE WHEN value = '-1' THEN ?2 ELSE CAST(value AS INTEGER) END, 1
             FROM settings WHERE key = 'pulls.restore_event'
         ORDER BY id DESC LIMIT 1"
    );
    let at = conn.query_row(&sql, [issue, Ms::MAX], |r| Ok((r.get(0)?, r.get(2)?)));
    Ok(at.optional()?.unwrap_or_default())
}

pub(crate) fn merged_in_triage(conn: &Connection, issue: i64) -> Result<bool, CoreError> {
    let (by_hand, restored) = moved_by_hand(conn, issue)?;
    Ok(those_that_count(conn, issue, by_hand, restored)?
        .iter()
        .any(|(what, _, _)| *what == Counts::Merged))
}

/// How each pull request that finishes an issue counts, and its number, in the repositories that
/// move it.
///
/// A merge into the main branch only counts if it is newer than what somebody did by hand. An
/// older one has had its effect, or came too late for it. And none can finish an issue that was
/// filed after it. Filing is the first choice of status. A later choice replaces that
/// time even if the clock was set back.
fn those_that_count(
    conn: &Connection,
    issue: i64,
    by_hand: Option<Ms>,
    restored: bool,
) -> Result<Vec<(Counts, u32, i64)>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT pull_requests.state, into_default, pull_requests.number, from_outside, by_a_person,
             branch, pull_requests.repo_id,pull_requests.id
         FROM issue_pulls JOIN pull_requests ON pull_requests.id = pull_id
         WHERE issue_id = ?1 AND kind = 'finishes' AND pull_requests.counts_here
             AND (issue_pulls.by IS NULL OR pull_requests.state <> 'merged'
                 OR NOT EXISTS(SELECT 1 FROM events WHERE events.issue_id = ?1
                     AND events.kind = 'pull.change' AND events.after ->> 'missed_merge'
                     AND events.after ->> 'pull' = pull_requests.id))
             AND (pull_requests.state <> 'merged' OR NOT into_default
                 OR CASE WHEN ?3 THEN github_merged ELSE merged_at END > coalesce(?2,
                     (SELECT created_at FROM issues WHERE issues.id = ?1)))",
    )?;
    let mut rows = statement.query(params![issue, by_hand, restored])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        if !moves_issues_of(conn, row.get(6)?, issue, None)? {
            continue;
        }
        let state = crate::pulls::state_of(&row.get::<_, String>(0)?)?;
        let (from_outside, by_a_person): (bool, bool) = (row.get(3)?, row.get(4)?);
        let is_own = by_a_person || is_its_branch(conn, &row.get::<_, String>(5)?, issue)?;
        let counts = Counts::of(state, row.get(1)?, from_outside || !is_own);
        all.push((counts, row.get(2)?, row.get(7)?));
    }
    Ok(all)
}

/// The work is in the main branch. What the issue needs then goes by the same rules as when an
/// agent says that it is done. Whoever has it by now hasn't said so, and maybe opened another
/// one or none at all. So its claim ends with a handoff that says what happened.
fn finish(
    tx: &Tx,
    issue: i64,
    way: Way,
    merged: u32,
    ids: &[i64],
    target: MergedMove,
) -> Result<(), CoreError> {
    let proven = crate::merged::evidence(tx, issue, ids)?;
    let is_done = target == MergedMove::Done && proven && nobody_has_to_look(tx.conn, issue)?;
    let to = if is_done { "done" } else { NEEDS_CHECK };
    claims::end_by_a_merge(tx, issue, merged, to)?;
    let way = Way {
        unstick: true,
        ..way
    };
    move_issue(tx, issue, to, way)?;
    if !is_done && (!proven || only_the_owner_checks(tx, issue, &proof_level(tx.conn, issue)?)?) {
        inbox::tell(tx, InboxKind::NeedsYourCheck, About::issue(issue))?;
    }
    Ok(())
}

/// A late result may complete only the handoff made by the merge. A later
/// choice, a new claim, a different link or a restore leaves it with the checker.
pub(crate) fn late(tx: &Tx, issue: i64, pull: i64, number: u32) -> Result<(), CoreError> {
    if !is_there(tx.conn, issue)?
        || status_kind(tx.conn, issue)? != NEEDS_CHECK
        || holder(tx.conn, issue)?.is_some()
    {
        return Ok(());
    }
    let rules = rules_for_issue(tx.conn, issue)?;
    let since = rules.wait_hours.map_or(Ms::MIN, |hours| {
        tx.now.saturating_sub(i64::from(hours) * 3_600_000)
    });
    let still_waiting=tx.conn.prepare_cached(
        "SELECT 1 FROM events e WHERE e.issue_id=?1 AND e.kind='issue.status' AND e.actor='system'
          AND e.after ->> 'pull' IS NOT NULL AND e.at BETWEEN ?2 AND ?3
          AND NOT EXISTS(SELECT 1 FROM events newer WHERE newer.issue_id=e.issue_id AND newer.id>e.id
            AND newer.kind IN ('issue.status','issue.team','claim.start','claim.end','pull.link','issue.trash'))
          AND e.id>coalesce((SELECT CAST(value AS INTEGER) FROM settings WHERE key='pulls.restore_event'),0)")?
        .exists(params![issue,since,tx.now])?;
    if !still_waiting {
        return Ok(());
    }
    let (by_hand, restored) = moved_by_hand(tx.conn, issue)?;
    let all = those_that_count(tx.conn, issue, by_hand, restored)?;
    if all
        .iter()
        .any(|(c, _, _)| matches!(c, Counts::Draft | Counts::Ready))
    {
        return Ok(());
    }
    let ids: Vec<i64> = all
        .iter()
        .filter(|(c, _, _)| *c == Counts::Merged)
        .map(|(_, _, id)| *id)
        .collect();
    if ids.contains(&pull)
        && crate::merged::evidence(tx, issue, &ids)?
        && rules.on_pull.merged == MergedMove::Done
        && nobody_has_to_look(tx.conn, issue)?
    {
        move_issue(
            tx,
            issue,
            "done",
            Way {
                pull: Some(number),
                unstick: true,
                ..Way::default()
            },
        )?;
    }
    Ok(())
}
