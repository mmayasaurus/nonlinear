//! How long things took: work, questions, and being stuck.

use std::collections::HashMap;

use rusqlite::{Connection, params};

use crate::edit_events::name_of;
use crate::undo_rules::held_after;
use crate::{CoreError, Field, Ms};

/// From one moment to another.
pub(crate) type Time = (Ms, Ms);

/// How long all of these take together. What is in several of them counts once.
pub(crate) fn length(mut times: Vec<Time>) -> Ms {
    times.sort_unstable();
    let (mut long, mut end) = (0, Ms::MIN);
    for (from, to) in times {
        let from = from.max(end);
        if from < to {
            long += to - from;
            end = to;
        }
    }
    long
}

// ---- At work ----

/// One jump of the clock: the Mac slept, Nonlinear didn't run, or somebody set the clock.
struct Jump {
    event: i64,
    from: Ms,
    to: Ms,
}

/// Jumps of the clock, in order.
pub(crate) struct Jumps(Vec<Jump>);

/// A time without a jump in it.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Stretch {
    /// By the clock.
    pub time: Time,
    /// How far the clock had jumped by then, all in all.
    pub jumped: Ms,
}

impl Stretch {
    /// The same time without any jump before it. So nothing lies in between what was one after
    /// the other, and what the clock showed twice is there twice.
    pub(crate) fn awake(self) -> Time {
        let (from, to) = self.time;
        (from - self.jumped, to - self.jumped)
    }
}

/// A claim: from when to when it was, and the newest events from before it and from its end.
pub(crate) struct Held {
    pub time: Time,
    pub after_event: i64,
    pub ended_event: Option<i64>,
}

impl Jumps {
    /// Those that came after an event, up to another one.
    pub(crate) fn of(conn: &Connection, after: i64, until: i64) -> Result<Jumps, CoreError> {
        let mut statement = conn.prepare(
            "SELECT id, after ->> 'from', after ->> 'to' FROM events
             WHERE kind = 'clock.gap' AND id > ?1 AND id <= ?2 ORDER BY id",
        )?;
        let jumps = statement
            .query_map([after, until], |r| {
                Ok(Jump {
                    event: r.get(0)?,
                    from: r.get(1)?,
                    to: r.get(2)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        Ok(Jumps(jumps))
    }

    /// The time in which somebody had something, without the jumps. Which ones were in it goes
    /// by their place in the history and not by the clock, which was wrong before one of them.
    /// Up to two minutes either way are no jump (`Limits::gap`), so it can be off by that much.
    pub(crate) fn between(&self, held: &Held) -> Vec<Stretch> {
        let first = (self.0).partition_point(|jump| jump.event <= held.after_event);
        let last = held.ended_event.unwrap_or(i64::MAX);
        let last = self.0.partition_point(|jump| jump.event <= last);
        let far = |jumps: &[Jump]| jumps.iter().map(|jump| jump.to - jump.from).sum::<Ms>();
        let mut jumped = far(&self.0[..first]);
        let (mut from, to) = held.time;
        let mut stretches = Vec::new();
        for jump in self.0.get(first..last).unwrap_or_default() {
            stretches.push(Stretch {
                time: (from, jump.from),
                jumped,
            });
            jumped += jump.to - jump.from;
            from = jump.to;
        }
        stretches.push(Stretch {
            time: (from, to),
            jumped,
        });
        stretches
    }
}

// ---- Questions ----

/// A question that has an answer: its issue, and from when to when it waited for that.
pub(crate) struct Answered {
    pub issue: i64,
    pub waited: Time,
}

/// Every question of an agent that the owner has answered, or whose answer an agent passed on.
/// Nonlinear's own notices are about no issue, and aren't among them.
/// The first answer counts, not a better one that came later. If the owner said that they never
/// gave it, the question waited from then on.
pub(crate) fn answered(conn: &Connection) -> Result<Vec<Answered>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, issue_id, asked_at, answered_at, reopened_at FROM asks
         WHERE issue_id IS NOT NULL AND answered_at IS NOT NULL AND withdrawn_by IS NULL",
    )?;
    let mut opened = conn.prepare(
        "SELECT coalesce(max(id), 0) FROM events
         WHERE issue_id = ?1 AND kind = 'ask.reopen' AND after ->> 'ask' = ?2",
    )?;
    let mut first = conn.prepare(
        "SELECT at FROM events
         WHERE issue_id = ?1 AND kind IN ('ask.answer', 'ask.report') AND id > ?3
           AND after ->> 'ask' = ?2
         ORDER BY id LIMIT 1",
    )?;
    let mut rows = statement.query([])?;
    let mut found = Vec::new();
    while let Some(row) = rows.next()? {
        let (ask, issue): (i64, i64) = (row.get(0)?, row.get(1)?);
        let (asked, answered): (Ms, Ms) = (row.get(2)?, row.get(3)?);
        let reopened: Option<Ms> = row.get(4)?;
        let since: i64 = match reopened {
            None => 0,
            Some(_) => opened.query_row([issue, ask], |r| r.get(0))?,
        };
        let mut at = first.query_map(params![issue, ask, since], |r| r.get(0))?;
        let at = at.next().transpose()?.unwrap_or(answered);
        let from = reopened.unwrap_or(asked);
        found.push(Answered {
            issue,
            waited: (from, at.max(from)),
        });
    }
    Ok(found)
}

// ---- Stuck ----

/// When an issue was stuck, each time once, in order. The last one goes on until `now` if it
/// still is. Another reason is no other time. A mark that was taken back was never there, and
/// one whose end was taken back goes on.
pub(crate) fn stuck_times(conn: &Connection, issue: i64, now: Ms) -> Result<Vec<Time>, CoreError> {
    fn apply(times: &mut Vec<Time>, began: &mut Option<Ms>, at: Ms, stuck: bool) {
        if stuck {
            began.get_or_insert(at);
        } else if let Some(from) = began.take() {
            times.push((from, at.max(from)));
        }
    }

    let mark = format!("$.fields.{}", name_of(Field::NotStuck));
    // Follow the whole step. An undo can leave the mark as it is and write
    // only a title, even one on a different issue. A move or a status change
    // can first affect the mark when taken back.
    let mut statement = conn.prepare(
        "WITH RECURSIVE marks AS MATERIALIZED (
             SELECT id, coalesce(step, id) AS first, undoes, json_type(after, ?2) = 'object' AS stuck
             FROM events WHERE issue_id = ?1 AND kind IN ('issue.status', 'issue.stuck', 'issue.team')),
         steps(step, original, held) AS (
             SELECT first, first, 1 FROM marks WHERE undoes IS NULL
             UNION SELECT it.step, original, NOT held FROM steps
             JOIN events it ON it.undoes = steps.step)
         SELECT e.at, original, held, marks.stuck, e.undoes IS NOT NULL
         FROM steps JOIN events e ON e.id = steps.step
         LEFT JOIN marks ON marks.first = steps.step AND marks.stuck IS NOT NULL
         ORDER BY steps.step, marks.id",
    )?;
    let mut rows = statement.query(params![issue, mark])?;
    let mut times = Vec::new();
    let mut began = None;
    let mut changes = Vec::new();
    let mut holds = HashMap::new();
    while let Some(row) = rows.next()? {
        let (at, original, held): (Ms, i64, bool) = (row.get(0)?, row.get(1)?, row.get(2)?);
        let stuck = row.get::<_, Option<bool>>(3)?.unwrap_or(began.is_some());
        if row.get::<_, bool>(4)? {
            holds.insert(original, held);
            times.clear();
            began = None;
            for &(which, when, at, stuck) in &changes {
                if holds.get(&which).copied().unwrap_or(true) == when {
                    apply(&mut times, &mut began, at, stuck);
                }
            }
        }
        // Whatever taking back the original didn't account for happened now.
        // Even a change of reason can leave a mark that would otherwise be gone.
        if began.is_some() != stuck {
            changes.push((original, held, at, stuck));
            apply(&mut times, &mut began, at, stuck);
        }
    }
    if let Some(from) = began {
        times.push((from, now.max(from)));
    }
    Ok(times)
}

/// The issues that ever were stuck.
pub(crate) fn once_stuck(conn: &Connection) -> Result<Vec<i64>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT DISTINCT issue_id FROM events
         WHERE kind IN ('check.fail', 'check.pass', 'issue.stuck') AND kind = 'issue.stuck'",
    )?;
    let issues = statement.query_map([], |r| r.get(0))?;
    Ok(issues.collect::<Result<_, _>>()?)
}

// ---- Checks ----

/// What somebody said who checked an issue.
pub(crate) struct Verdict {
    pub event: i64,
    pub at: Ms,
    pub issue: i64,
    /// Written as a comment's author is.
    pub by: String,
    pub passed: bool,
    pub waits: bool,
}

/// Every verdict still on record, in order.
pub(crate) fn verdicts(conn: &Connection) -> Result<Vec<Verdict>, CoreError> {
    // Emptying the comment takes the verdict's words. Only a deciding pass moved the issue.
    let mut statement = conn.prepare(
        "SELECT id, at, issue_id, actor, kind = 'check.pass',
                kind = 'check.pass' AND step IS NOT NULL AND NOT EXISTS(
                    SELECT 1 FROM events moved WHERE moved.issue_id = events.issue_id
                      AND moved.step = events.step AND moved.kind = 'issue.status'), step FROM events
         WHERE kind IN ('check.fail', 'check.pass', 'issue.stuck') AND kind IN ('check.fail', 'check.pass')
         ORDER BY id",
    )?;
    let mut rows = statement.query([])?;
    let mut verdicts = Vec::new();
    while let Some(r) = rows.next()? {
        let waits = r.get::<_, bool>(5)?;
        if waits && !held_after(conn, r.get(6)?, i64::MAX)? {
            continue;
        }
        verdicts.push(Verdict {
            event: r.get(0)?,
            at: r.get(1)?,
            issue: r.get(2)?,
            by: r.get(3)?,
            passed: r.get(4)?,
            waits,
        });
    }
    Ok(verdicts)
}

#[cfg(test)]
#[path = "stats_times_tests.rs"]
mod tests;
