//! Snoozing changes the owner's lists. An agent still sees the same work.
use nonlinear_wire::{InboxKind, Ms, Snooze};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::claims::{self, Ending};
use crate::inbox::{self, About};
use crate::store::newest_event;
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, Store, Tx};

impl Store {
    pub fn snoozed(&self) -> Result<Vec<(String, Option<Ms>)>, CoreError> {
        self.read(|conn| {
            let mut q = conn.prepare(
                "SELECT t.prefix||'-'||i.number, s.until FROM snoozed s
                 JOIN issues i ON i.id=s.issue_id JOIN teams t ON t.id=i.team_id
                 WHERE s.whose='owner' AND s.woke_at IS NULL
                   AND i.trashed_at IS NULL AND t.trashed_at IS NULL",
            )?;
            let rows = q.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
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
            let before = current(tx.conn, issue)?;
            let after = if change.wake {
                Value::Null
            } else {
                if change.until.is_some_and(|time| time <= tx.now) {
                    return Err(CoreError::Invalid("Choose a time in the future.".into()));
                }
                if crate::teams::finishes(&claims::status_kind(tx.conn, issue)?) {
                    return Err(CoreError::Invalid(
                        "Reopen this issue before snoozing it.".into(),
                    ));
                }
                if let Some(claim) = claims::holder(tx.conn, issue)? {
                    claims::was_shown(tx.conn, &claim, change.end_claim.as_ref())?;
                    claims::end(tx, &claim, Ending::Overruled, None)?;
                }
                json!({"until":change.until})
            };
            if before == after {
                return Ok(vec![]);
            }
            set(tx, issue, before, after)?;
            Ok(vec![newest_event(tx.conn)?])
        })
    }
}

fn current(conn: &Connection, issue: i64) -> Result<Value, CoreError> {
    let when: Option<Option<Ms>> = conn
        .query_row(
            "SELECT until FROM snoozed WHERE whose='owner' AND issue_id=?1 AND woke_at IS NULL",
            [issue],
            |r| r.get(0),
        )
        .optional()?;
    Ok(json!(when.map(|until| json!({"until":until}))))
}

fn set(tx: &Tx, issue: i64, before: Value, after: Value) -> Result<(), CoreError> {
    let until = after["until"].as_i64();
    let woke = after.is_null().then_some(tx.now);
    tx.event("issue.snooze", Some(issue), before, after)?;
    tx.conn.execute("INSERT INTO snoozed(whose,issue_id,until,since,woke_at) VALUES('owner',?1,?2,?3,?4)
        ON CONFLICT(whose,issue_id) DO UPDATE SET until=excluded.until,since=excluded.since,woke_at=excluded.woke_at",
        params![issue,until,newest_event(tx.conn)?,woke])?;
    Ok(())
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let issue = event
        .issue
        .ok_or_else(|| CoreError::Invalid("Open the issue and try again.".into()))?;
    crate::issues::find_issue(tx.conn, &crate::issues::issue_name(tx.conn, issue)?)?;
    if !event.before.is_null()
        && (crate::teams::finishes(&claims::status_kind(tx.conn, issue)?)
            || claims::holder(tx.conn, issue)?.is_some())
    {
        return Err(CoreError::Invalid(
            "Open the issue to check its status and claim before snoozing it.".into(),
        ));
    }
    if current(tx.conn, issue)? != event.after
        || event.before["until"]
            .as_i64()
            .is_some_and(|time| time <= tx.now)
    {
        return Err(CoreError::Invalid(
            "This snooze has changed. Open the issue to check it.".into(),
        ));
    }
    set(tx, issue, event.after.clone(), event.before.clone())?;
    Ok("Restored the previous snooze setting.".into())
}

pub(crate) fn wake_due(tx: &Tx) -> Result<(), CoreError> {
    let mut q = tx.conn.prepare(
        "SELECT s.issue_id,s.until,
        (SELECT kind FROM events e WHERE e.issue_id=s.issue_id AND e.id>s.since
          AND e.kind IN ('comment.add','attachment.add','ask.new','ask.answer','pull.new','pull.change','issue.status')
          ORDER BY e.id LIMIT 1) AS activity
        FROM snoozed s JOIN issues i ON i.id=s.issue_id JOIN teams t ON t.id=i.team_id
        WHERE s.whose='owner' AND s.woke_at IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL
          AND (s.until<=?1 OR activity IS NOT NULL)",
    )?;
    let due = q
        .query_map([tx.now], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, Option<Ms>>(1)?,
                r.get::<_, Option<String>>(2)?,
            ))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    for (issue, until, activity) in due {
        let reason = match activity.as_deref() {
            Some("comment.add") => "New comment",
            Some("attachment.add") => "New attachment",
            Some("ask.new") => "New question",
            Some("ask.answer") => "New answer",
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
            json!({"until":until}),
            json!({"reason":reason}),
        )?;
        inbox::tell_anyway(tx, InboxKind::Woke, About::issue(issue))?;
    }
    Ok(())
}
