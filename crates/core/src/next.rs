//! What an agent should pick up next. It only offers what `claim` would take.

use nonlinear_wire::{HeldForOwner, Next, name_key};
use rusqlite::{Connection, OptionalExtension};

use crate::claims::{NEEDS_CHECK, awake_until, holder, may_work_in, own_session, quiet_before};
use crate::issues::{Found, area_key};
use crate::overlaps::overlaps;
use crate::proof::may_take_check;
use crate::views::{BY_URGENCY, blockers, issue_view};
use crate::{Actor, CoreError, Ctx, Ms, NextItem, NextKind, Store};

/// An issue that could be offered.
struct Candidate {
    issue: Found,
    area: Option<String>,
    status_kind: String,
    asked_by: Option<String>,
}

impl Store {
    /// What the agent that asks could claim now: answered questions first, its
    /// own before others, then checks, then work, each by urgency. 0 means no
    /// limit.
    pub fn next(
        &self,
        ctx: &Ctx,
        area: Option<&str>,
        limit: usize,
    ) -> Result<Vec<NextItem>, CoreError> {
        Ok(self.next_with_hold(ctx, area, limit)?.items)
    }

    /// The same offers with the reason why there may be no new work.
    pub fn next_with_hold(
        &self,
        ctx: &Ctx,
        area: Option<&str>,
        limit: usize,
    ) -> Result<Next, CoreError> {
        let Actor::Crew(crew) = ctx.actor else {
            return Err(CoreError::Invalid(
                "Only an agent is offered what to do next. To see the open issues, list them."
                    .into(),
            ));
        };
        let area = area_key(area)?;
        self.read(|conn| {
            // As a claim asks it, so that the two can't disagree.
            let Some((session, waits_for_me)) = own_session(conn, ctx, true)? else {
                return Err(CoreError::Invalid(
                    "You're only offered work while you're on shift. Sign on first, then try \
                     again."
                        .into(),
                ));
            };
            let waiting = crate::waits_for_me::held(conn, waits_for_me)?;
            // Time the computer slept doesn't count, as for a claim.
            let now = awake_until(conn, self.now(), self.limits())?;
            let mut offered = Vec::new();
            for mut candidate in candidates(conn)? {
                if area.is_some() && candidate.area.as_deref().map(name_key) != area {
                    continue;
                }
                if let Some(rank) = rank(conn, now, crew, &mut candidate)? {
                    if waiting.is_some()
                        && rank.0 == NextKind::Work
                        && !sent_back(conn, candidate.issue.id)?
                    {
                        continue;
                    }
                    offered.push((rank, candidate));
                }
            }
            // Keeps the order by urgency within each rank.
            offered.sort_by_key(|(rank, _)| *rank);
            let wanted = if limit == 0 { usize::MAX } else { limit };
            let quiet_before = quiet_before(conn, self.now(), self.limits())?;
            // Only what is given back is read in full.
            let items = offered
                .into_iter()
                .take(wanted)
                .map(|((why, _), candidate)| {
                    Ok(NextItem {
                        asked_by: candidate.asked_by,
                        why,
                        issue: issue_view(conn, candidate.issue.id, quiet_before)?,
                        // An answered one may be a check too.
                        overlaps: if candidate.status_kind == NEEDS_CHECK {
                            Vec::new()
                        } else {
                            overlaps(conn, &candidate.issue)?
                        },
                    })
                })
                .collect::<Result<_, CoreError>>()?;
            let held = if let Some(waiting) = waiting {
                let claims = crate::claims::held_by(conn, session)?;
                let ids: Vec<_> = claims.iter().map(|claim| claim.issue).collect();
                let still_open = if ids.is_empty() {
                    Vec::new()
                } else {
                    crate::rows::rows_in_order(conn, &ids, quiet_before)?
                };
                Some(HeldForOwner {
                    waiting,
                    still_open,
                })
            } else {
                None
            };
            Ok(Next { items, held })
        })
    }
}

/// Moving a check back to active work by hand says no too. Finishing it
/// again or putting it aside ends the mend, even if it is opened later.
pub(crate) fn sent_back(conn: &Connection, issue: i64) -> Result<bool, CoreError> {
    // Read the original decisions, newest first. Taking back a team move
    // can itself put the issue aside without a separate status change.
    let sql = "SELECT iif(kind = 'issue.team', NULL, step),
                      kind = 'check.fail' OR
                      (kind = 'issue.status' AND after ->> 'kind' IN ('todo', 'progress', 'review'))
               FROM events WHERE issue_id = ?1 AND (
                   (undoes IS NULL AND (kind IN ('check.fail', 'check.pass') OR
                       (kind = 'issue.status' AND (before ->> 'kind' = 'needs_check'
                           OR after ->> 'kind' NOT IN ('todo', 'progress', 'review')))))
                   OR (kind = 'issue.team' AND (SELECT kind FROM statuses WHERE id = after ->> 'status')
                       NOT IN ('todo', 'progress', 'review')))
               ORDER BY id DESC";
    let mut statement = conn.prepare_cached(sql)?;
    let mut rows = statement.query([issue])?;
    while let Some(row) = rows.next()? {
        if let Some(step) = row.get(0)?
            && !crate::undo_rules::held_after(conn, step, i64::MAX)?
        {
            continue;
        }
        return Ok(row.get(1)?);
    }
    Ok(false)
}

/// The issues that are ready for somebody, urgent first: started on purpose, not
/// stuck, with no open question, and of no project that the owner has paused. One that
/// only the human owner owns is theirs to do.
fn candidates(conn: &Connection) -> Result<Vec<Candidate>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT i.id, i.team_id, t.prefix || '-' || i.number, i.area, s.kind FROM issues i
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL
           AND s.kind IN ('todo', 'progress', 'review', 'needs_check')
           AND i.stuck_reason IS NULL
           AND NOT EXISTS(SELECT 1 FROM projects p WHERE p.id = i.project_id
                          AND p.state = 'paused' AND p.trashed_at IS NULL)
           AND NOT EXISTS(SELECT 1 FROM asks a WHERE a.issue_id = i.id AND a.closed_at IS NULL)
           AND ifnull((SELECT max(o.crew_id IS NOT NULL) FROM issue_owners o
                       WHERE o.issue_id = i.id), 1)
         ORDER BY {BY_URGENCY}"
    ))?;
    let candidates = statement
        .query_map([], |r| {
            Ok(Candidate {
                asked_by: None,
                issue: Found {
                    id: r.get(0)?,
                    team: r.get(1)?,
                    name: r.get(2)?,
                },
                area: r.get(3)?,
                status_kind: r.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(candidates)
}

/// Where an issue stands for this agent, if it can claim it: the reason, and
/// within answered ones whether somebody else asked.
fn rank(
    conn: &Connection,
    now: Ms,
    crew: i64,
    candidate: &mut Candidate,
) -> Result<Option<(NextKind, bool)>, CoreError> {
    let issue = &candidate.issue;
    if !may_work_in(conn, crew, issue.team)? || holder(conn, issue.id)?.is_some() {
        return Ok(None);
    }
    let otherwise = if candidate.status_kind == NEEDS_CHECK {
        match may_take_check(conn, now, crew, issue) {
            Ok(()) => NextKind::Check,
            // It may not check this one.
            Err(CoreError::StandDown { .. } | CoreError::Forbidden(_) | CoreError::Invalid(_)) => {
                return Ok(None);
            }
            Err(error) => return Err(error),
        }
    } else if blockers(conn, issue.id)?.is_empty() {
        NextKind::Work
    } else {
        return Ok(None);
    };
    Ok(Some(match news(conn, issue.id, crew)? {
        Some((asked_it, name)) => {
            candidate.asked_by = name;
            (NextKind::Answered, !asked_it)
        }
        None => (otherwise, false),
    }))
}

/// Whether an answer on the issue is news: no claim on it has started or ended
/// since the newest one. If so, says whether this agent asked the question that
/// got it, and names whoever asked. Goes by the order of the history, never by the clock.
pub(crate) fn news(
    conn: &Connection,
    issue: i64,
    crew: i64,
) -> Result<Option<(bool, Option<String>)>, CoreError> {
    let newest: Option<(i64, bool, Option<String>)> = conn
        .query_row(
            "WITH newest AS (SELECT e.id, a.crew_id FROM events e
                 JOIN asks a ON a.id = e.after ->> 'ask'
                 WHERE e.issue_id = ?1 AND e.kind IN ('ask.answer', 'ask.report')
                   AND a.answer IS NOT NULL
                 ORDER BY e.id DESC LIMIT 1)
             SELECT newest.id, ifnull(crew_id = ?2, 0), c.name
             FROM newest LEFT JOIN crew c ON c.id = newest.crew_id",
            [issue, crew],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let Some((answered, asked_it, name)) = newest else {
        return Ok(None);
    };
    let since: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM claims WHERE issue_id = ?1
             AND (after_event >= ?2 OR ended_event >= ?2))",
        [issue, answered],
        |r| r.get(0),
    )?;
    Ok((!since).then_some((asked_it, name)))
}
