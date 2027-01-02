//! Snoozing changes the owner's lists. An agent still sees the same work.
use jiff::tz::TimeZone;
use nonlinear_wire::{InboxKind, Ms, Snooze, Snoozed};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::json;

use crate::claims::{self, Ending};
use crate::inbox::{self, About};
use crate::store::newest_event;
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, Store, Tx};

/// The owner hasn't put the issue `i` out of sight. Whatever lists or counts what waits for the
/// owner goes by this, or a number leads to a page with nothing on it.
pub(crate) const IN_SIGHT: &str = "NOT EXISTS(SELECT 1 FROM snoozed z
    WHERE z.whose='owner' AND z.issue_id=i.id AND z.woke_at IS NULL)";

impl Store {
    pub fn snoozed(&self) -> Result<Vec<(String, Option<Ms>)>, CoreError> {
        self.read(|conn| {
            let mut q = conn.prepare(
                "SELECT t.prefix||'-'||i.number, s.until_ms, s.until FROM snoozed s
                 JOIN issues i ON i.id=s.issue_id JOIN teams t ON t.id=i.team_id
                 WHERE s.whose='owner' AND s.woke_at IS NULL
                   AND i.trashed_at IS NULL AND t.trashed_at IS NULL",
            )?;
            let zone = TimeZone::system();
            let rows = q.query_map([], |row| {
                let day: Option<String> = row.get(2)?;
                let until: Option<Ms> = row.get(1)?;
                Ok((
                    row.get(0)?,
                    until.or_else(|| crate::days::beginning_of(day?.parse().ok()?, &zone)),
                ))
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    pub fn snooze(&self, ctx: &Ctx, change: Snooze) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can snooze an issue.".into(),
            ));
        }
        self.write(ctx, "snooze", &change, |tx| {
            let issue = crate::access::find_to_change(tx, &change.id)?.id;
            let before = snoozed(tx.conn, issue, tx.now)?;
            let after = if change.wake {
                None
            } else {
                Some(Snoozed {
                    until: None,
                    until_ms: change.until,
                })
            };
            if after.is_some()
                && let Some(claim) = claims::holder(tx.conn, issue)?
            {
                claims::was_shown(tx.conn, &claim, change.end_claim.as_ref())?;
                claims::end(tx, &claim, Ending::Overruled, None)?;
            }
            if before == after {
                return Ok(vec![]);
            }
            save_away(tx, issue, before.as_ref(), after.as_ref())?;
            Ok(vec![newest_event(tx.conn)?])
        })
    }
}

pub(crate) fn today(now: Ms) -> Result<String, CoreError> {
    crate::days::day_of(now, &TimeZone::system())
        .map(|day| day.to_string())
        .ok_or_else(|| CoreError::Invalid("Check the date on your Mac.".into()))
}

/// Activity after the snooze wakes the issue. A question written in the same step
/// comes before the snooze, so it can't answer itself.
pub(crate) fn snoozed(
    conn: &Connection,
    issue: i64,
    now: Ms,
) -> Result<Option<Snoozed>, CoreError> {
    let away = conn
        .prepare_cached("SELECT until, until_ms FROM snoozed WHERE whose='owner' AND issue_id=?1
            AND woke_at IS NULL AND (until IS NULL OR until > ?2) AND (until_ms IS NULL OR until_ms > ?3)")?
        .query_row(params![issue,today(now)?,now], |r| Ok(Snoozed { until: r.get(0)?, until_ms: r.get(1)? }))
        .optional()?;
    Ok(away)
}

pub(crate) fn check_away(tx: &Tx, issue: i64, from: Option<&Snoozed>) -> Result<(), CoreError> {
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

pub(crate) fn save_away(
    tx: &Tx,
    issue: i64,
    from: Option<&Snoozed>,
    to: Option<&Snoozed>,
) -> Result<(), CoreError> {
    if let Some(to) = to {
        if let Some(day) = &to.until
            && (to.until_ms.is_some()
                || !crate::edit_forms::is_day(&json!(day))
                || day <= &today(tx.now)?)
        {
            return Err(CoreError::Invalid("Choose a future date.".into()));
        }
        if to.until_ms.is_some_and(|time| time <= tx.now) {
            return Err(CoreError::Invalid("Choose a time in the future.".into()));
        }
        if crate::teams::finishes(&claims::status_kind(tx.conn, issue)?)
            || claims::holder(tx.conn, issue)?.is_some()
        {
            return Err(CoreError::Invalid(
                "Open the issue to check its status and claim before snoozing it.".into(),
            ));
        }
    }
    let kind = if [from, to]
        .into_iter()
        .flatten()
        .any(|s| s.until_ms.is_some())
    {
        "issue.snooze_time"
    } else {
        "issue.snooze"
    };
    tx.event(kind, Some(issue), json!(from), json!(to))?;
    if let Some(to) = to {
        tx.conn.execute("INSERT INTO snoozed (whose,issue_id,until,since_event,until_ms) VALUES ('owner',?1,?2,?3,?4)
           ON CONFLICT(whose,issue_id) DO UPDATE SET until=excluded.until,since_event=excluded.since_event,until_ms=excluded.until_ms,woke_at=NULL",
            params![issue, to.until, newest_event(tx.conn)?,to.until_ms])?;
    } else {
        tx.conn.execute(
            "DELETE FROM snoozed WHERE whose='owner' AND issue_id=?1",
            [issue],
        )?;
    }
    Ok(())
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let issue = event
        .issue
        .ok_or_else(|| CoreError::Invalid("Open the issue and try again.".into()))?;
    crate::issues::find_issue(tx.conn, &crate::issues::issue_name(tx.conn, issue)?)?;
    let from: Option<Snoozed> = serde_json::from_value(event.after.clone())?;
    let to: Option<Snoozed> = serde_json::from_value(event.before.clone())?;
    put_away(tx, issue, from.as_ref(), to.as_ref())?;
    Ok("Restored the previous snooze setting.".into())
}

pub(crate) fn wake_due(tx: &Tx) -> Result<(), CoreError> {
    // Upgrade tests write to older databases before opening them with the current tables.
    #[cfg(test)]
    if !tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('snoozed') WHERE name='woke_at')",
        [],
        |row| row.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    let mut q = tx.conn.prepare(
        "SELECT s.issue_id,s.until,s.until_ms,
        (SELECT kind FROM events e WHERE e.issue_id=s.issue_id AND e.id>s.since_event
          AND e.op IS NOT 'automation_run' AND e.op IS NOT 'undo_automation'
          AND (e.undoes IS NULL OR NOT EXISTS (
            SELECT 1 FROM events original WHERE original.step=e.undoes AND original.issue_id=e.issue_id
              AND original.kind=e.kind AND original.op='automation_run'))
          AND e.kind IN ('comment.add','attachment.add','ask.new','ask.answer','ask.report','pull.new','pull.change','issue.status')
          ORDER BY e.id LIMIT 1) AS activity
        FROM snoozed s JOIN issues i ON i.id=s.issue_id JOIN teams t ON t.id=i.team_id
        WHERE s.whose='owner' AND s.woke_at IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL
          AND (s.until_ms<=?1 OR s.until<=?2 OR activity IS NOT NULL)",
    )?;
    let due = q
        .query_map(params![tx.now, today(tx.now)?], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                Snoozed {
                    until: r.get(1)?,
                    until_ms: r.get(2)?,
                },
                r.get::<_, Option<String>>(3)?,
            ))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    for (issue, until, activity) in due {
        let reason = match activity.as_deref() {
            Some("comment.add") => "New comment",
            Some("attachment.add") => "New attachment",
            Some("ask.new") => "New question",
            Some("ask.answer" | "ask.report") => "New answer",
            Some("issue.status") => "Status changed",
            Some(_) => "Pull request updated",
            None => "The snooze ended.",
        };
        tx.conn.execute(
            "UPDATE snoozed SET woke_at=?1 WHERE whose='owner' AND issue_id=?2",
            params![tx.now, issue],
        )?;
        tx.event(
            "issue.woke",
            Some(issue),
            json!(until),
            json!({"reason":reason}),
        )?;
        inbox::tell_anyway(tx, InboxKind::Woke, About::issue(issue))?;
    }
    Ok(())
}
