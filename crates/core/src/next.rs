//! What an agent should pick up next. It only offers what `claim` would take.

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use crate::claims::{NEEDS_PROOF, awake_until, holder, may_work_in, quiet_before};
use crate::crew::name_key;
use crate::issues::Found;
use crate::overlaps::overlaps;
use crate::proof::may_take_check;
use crate::views::{BY_URGENCY, blockers, issue_view};
use crate::{Actor, CoreError, Ctx, IssueView, Ms, Overlap, Store};

/// Why an issue is offered, in the order they come.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum NextKind {
    /// A question on it was answered and nobody has had it since.
    Answered,
    /// Somebody's work waits to be checked.
    Check,
    Work,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NextItem {
    pub why: NextKind,
    pub issue: IssueView,
    /// As a claim would report them. None for a check, which changes no files.
    pub overlaps: Vec<Overlap>,
}

/// An issue that could be offered.
struct Candidate {
    issue: Found,
    area: Option<String>,
    status_kind: String,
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
        let Actor::Crew(crew) = ctx.actor else {
            return Err(CoreError::Invalid(
                "Only an agent is offered what to do next. To see the open issues, list them."
                    .into(),
            ));
        };
        self.read(|conn| {
            on_shift(conn, crew, ctx.session.as_deref())?;
            // Time the computer slept doesn't count, as for a claim.
            let now = awake_until(conn, self.now(), self.limits())?;
            let area = area.map(name_key).filter(|area| !area.is_empty());
            let mut offered = Vec::new();
            for candidate in candidates(conn)? {
                if area.is_some() && candidate.area.as_deref().map(name_key) != area {
                    continue;
                }
                if let Some(rank) = rank(conn, now, crew, &candidate)? {
                    offered.push((rank, candidate));
                }
            }
            // Keeps the order by urgency within each rank.
            offered.sort_by_key(|(rank, _)| *rank);
            let wanted = if limit == 0 { usize::MAX } else { limit };
            let quiet_before = quiet_before(conn, self.now(), self.limits())?;
            // Only what is given back is read in full.
            offered
                .into_iter()
                .take(wanted)
                .map(|((why, _), candidate)| {
                    Ok(NextItem {
                        why,
                        issue: issue_view(conn, candidate.issue.id, quiet_before)?,
                        overlaps: match why {
                            NextKind::Check => Vec::new(),
                            _ => overlaps(conn, &candidate.issue)?,
                        },
                    })
                })
                .collect()
        })
    }
}

/// Refuses an agent that couldn't claim anything, as a claim does.
fn on_shift(conn: &Connection, crew: i64, session: Option<&str>) -> Result<(), CoreError> {
    let live: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sessions
             WHERE id = ?1 AND crew_id = ?2 AND ended_at IS NULL)",
        params![session, crew],
        |r| r.get(0),
    )?;
    if live {
        Ok(())
    } else {
        Err(CoreError::Invalid(
            "You're only offered work while you're on shift. Sign on first, then try again.".into(),
        ))
    }
}

/// The issues that are ready for somebody, urgent first: started on purpose, not
/// stuck and with no open question.
fn candidates(conn: &Connection) -> Result<Vec<Candidate>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT i.id, i.team_id, t.prefix || '-' || i.number, i.area, s.kind FROM issues i
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL
           AND s.kind IN ('todo', 'progress', 'review', 'needs_proof')
           AND i.stuck_reason IS NULL
           AND NOT EXISTS(SELECT 1 FROM asks a WHERE a.issue_id = i.id AND a.closed_at IS NULL)
         ORDER BY {BY_URGENCY}"
    ))?;
    let candidates = statement
        .query_map([], |r| {
            Ok(Candidate {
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
    candidate: &Candidate,
) -> Result<Option<(NextKind, bool)>, CoreError> {
    let issue = &candidate.issue;
    if !may_work_in(conn, crew, issue.team)? || holder(conn, issue.id)?.is_some() {
        return Ok(None);
    }
    if candidate.status_kind == NEEDS_PROOF {
        return match may_take_check(conn, now, crew, issue) {
            Ok(()) => Ok(Some((NextKind::Check, false))),
            // It may not check this one.
            Err(CoreError::StandDown { .. } | CoreError::Forbidden(_) | CoreError::Invalid(_)) => {
                Ok(None)
            }
            Err(error) => Err(error),
        };
    }
    if !blockers(conn, issue.id)?.is_empty() {
        return Ok(None);
    }
    Ok(Some(match news(conn, issue.id, crew)? {
        Some(asked_it) => (NextKind::Answered, !asked_it),
        None => (NextKind::Work, false),
    }))
}

/// Whether an answer on the issue is news: no claim on it has started or ended
/// since the newest one. If so, says whether this agent asked a question there.
/// Goes by the order of the history, never by the clock.
fn news(conn: &Connection, issue: i64, crew: i64) -> Result<Option<bool>, CoreError> {
    let (answered, asked_it): (bool, bool) = conn.query_row(
        "SELECT count(*) > 0, ifnull(max(crew_id = ?2), 0) FROM asks
         WHERE issue_id = ?1 AND answer IS NOT NULL",
        [issue, crew],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if !answered {
        return Ok(None);
    }
    let since: bool = conn.query_row(
        "WITH newest(id) AS (SELECT max(id) FROM events
             WHERE issue_id = ?1 AND kind IN ('ask.answer', 'ask.report'))
         SELECT EXISTS(SELECT 1 FROM claims, newest WHERE claims.issue_id = ?1
             AND (claims.after_event >= newest.id OR claims.ended_event >= newest.id))",
        [issue],
        |r| r.get(0),
    )?;
    Ok((!since).then_some(asked_it))
}
