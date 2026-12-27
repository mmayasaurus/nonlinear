//! How long things took: work, questions, and being stuck.

use rusqlite::{Connection, params};

use crate::edit_events::name_of;
use crate::{CoreError, Field, Ms};

/// From one moment to another.
pub(crate) type Time = (Ms, Ms);

/// How long all of these take together, without what is in `gaps`. What is in several of them
/// counts once.
pub(crate) fn length(times: Vec<Time>, gaps: &[Time]) -> Ms {
    let mut long = 0;
    for (from, to) in put_together(times) {
        let inside = gaps
            .iter()
            .map(|(begins, ends)| (ends.min(&to) - begins.max(&from)).max(0));
        long += to - from - inside.sum::<Ms>();
    }
    long
}

/// The same time without anything twice, in order.
pub(crate) fn put_together(mut times: Vec<Time>) -> Vec<Time> {
    times.retain(|(from, to)| from < to);
    times.sort_unstable();
    let mut together: Vec<Time> = Vec::new();
    for (from, to) in times {
        match together.last_mut() {
            Some((_, end)) if from <= *end => *end = to.max(*end),
            _ => together.push((from, to)),
        }
    }
    together
}

/// When the Mac slept, or Nonlinear didn't run. Each is one jump of the clock. Where the clock
/// was set back, no time is missing.
pub(crate) fn gaps(conn: &Connection) -> Result<Vec<Time>, CoreError> {
    let mut statement = conn
        .prepare("SELECT after ->> 'from', after ->> 'to' FROM events WHERE kind = 'clock.gap'")?;
    let gaps = statement
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    Ok(put_together(gaps))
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
         WHERE issue_id IS NOT NULL AND answered_at IS NOT NULL",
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

/// One time that an issue was stuck.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Stay {
    from: Ms,
    to: Option<Ms>,
    /// The calls that began and ended it.
    began: Option<i64>,
    ended: Option<i64>,
}

/// When an issue was stuck, each time once, in order. The last one goes on until `now` if it
/// still is. Another reason is no other time. A mark that was taken back was never there, and
/// one whose end was taken back goes on.
pub(crate) fn stuck_times(conn: &Connection, issue: i64, now: Ms) -> Result<Vec<Time>, CoreError> {
    let mark = format!("$.fields.{}", name_of(Field::NotStuck));
    let mut statement = conn.prepare(
        "SELECT at, step, undoes, coalesce(json_type(before, ?2) = 'object', 0),
             coalesce(json_type(after, ?2) = 'object', 0)
         FROM events WHERE issue_id = ?1 AND kind IN ('issue.status', 'issue.stuck')
         ORDER BY id",
    )?;
    let mut rows = statement.query(params![issue, mark])?;
    let mut stays: Vec<Stay> = Vec::new();
    // The last one that was taken back, and by which call.
    let mut never: Option<(Option<i64>, Stay)> = None;
    while let Some(row) = rows.next()? {
        let (at, step): (Ms, Option<i64>) = (row.get(0)?, row.get(1)?);
        let undoes: Option<i64> = row.get(2)?;
        let last_ended = stays.last().and_then(|stay| stay.ended);
        match (row.get(3)?, row.get(4)?) {
            (false, true) => match never.take() {
                Some((by, stay)) if undoes.is_some() && undoes == by => stays.push(stay),
                _ if undoes.is_some() && undoes == last_ended => {
                    if let Some(stay) = stays.last_mut() {
                        (stay.to, stay.ended) = (None, None);
                    }
                }
                _ => stays.push(Stay {
                    from: at,
                    to: None,
                    began: step,
                    ended: None,
                }),
            },
            (true, false) => {
                let Some(mut stay) = stays.pop() else {
                    continue;
                };
                if undoes.is_some() && undoes == stay.began {
                    never = Some((step, stay));
                } else {
                    (stay.to, stay.ended) = (Some(at), step);
                    stays.push(stay);
                }
            }
            _ => {}
        }
    }
    let time = |stay: Stay| (stay.from, stay.to.unwrap_or(now).max(stay.from));
    Ok(stays.into_iter().map(time).collect())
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
}

/// Every verdict that there ever was, in order.
pub(crate) fn verdicts(conn: &Connection) -> Result<Vec<Verdict>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, at, issue_id, actor, kind = 'check.pass' FROM events
         WHERE kind IN ('check.fail', 'check.pass', 'issue.stuck') AND kind IN ('check.fail', 'check.pass')
         ORDER BY id",
    )?;
    let verdicts = statement
        .query_map([], |r| {
            Ok(Verdict {
                event: r.get(0)?,
                at: r.get(1)?,
                issue: r.get(2)?,
                by: r.get(3)?,
                passed: r.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(verdicts)
}
