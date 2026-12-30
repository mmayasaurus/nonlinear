//! How much may wait for the owner before agents stop taking new work.

use nonlinear_wire::WaitingOnYou;
use rusqlite::{Connection, OptionalExtension, named_params, params};
use serde_json::json;

use crate::claims::{ON_SHIFT, awake_until};
use crate::store::newest_event;
use crate::undo::Event;
use crate::undo_rules::events_of_step;
use crate::{Actor, ChangedSince, CoreError, Ctx, Store, Tx};

/// No limit at first. Zero holds even when the list is empty.
pub fn holds(waiting: u32, limit: Option<u32>) -> bool {
    limit.is_some_and(|n| waiting >= n)
}

pub(crate) fn limit(conn: &Connection) -> Result<Option<u32>, CoreError> {
    let sql = "SELECT value FROM settings WHERE key = 'waits_for_me'";
    let kept: Option<String> = conn
        .prepare_cached(sql)?
        .query_row([], |r| r.get(0))
        .optional()?;
    Ok(match kept {
        Some(value) => serde_json::from_str(&value)?,
        None => None,
    })
}

/// Count questions, not issues: two questions on one issue need two answers.
/// A notice needs one too. Only checks marked for the owner belong here.
fn waiting(conn: &Connection) -> Result<u32, CoreError> {
    let sql = format!(
        "SELECT count(*) FROM asks a
         LEFT JOIN issues i ON i.id = a.issue_id
         LEFT JOIN teams t ON t.id = i.team_id WHERE {}",
        crate::asks::OPEN
    );
    let asks: u32 = conn.query_row(&sql, [], |r| r.get(0))?;
    Ok(asks.saturating_add(crate::rows::checks_for_owner(conn)?))
}

/// On the usual path don't look at a single question or check.
pub(crate) fn held(conn: &Connection, limit: Option<u32>) -> Result<Option<u32>, CoreError> {
    let Some(limit) = limit else { return Ok(None) };
    let n = waiting(conn)?;
    Ok(holds(n, Some(limit)).then_some(n))
}

/// A brief and a claim must agree on which work can go on during a hold.
pub(crate) fn held_back(
    conn: &Connection,
    issue: i64,
    crew: i64,
    limit: Option<u32>,
) -> Result<Option<u32>, CoreError> {
    if let Some(waiting) = held(conn, limit)?
        && crate::next::news(conn, issue, crew)?.is_none()
        && !crate::proof::begun(conn, issue)?
    {
        return Ok(Some(waiting));
    }
    Ok(None)
}

impl Store {
    /// The window and the agents take their number from the same list.
    pub fn waiting_on_you(&self) -> Result<WaitingOnYou, CoreError> {
        self.read(|conn| {
            let waits_for_me = limit(conn)?;
            let waiting = waiting(conn)?;
            let held_agents = if holds(waiting, waits_for_me) {
                let now = awake_until(conn, self.now(), self.limits())?;
                let sql = format!("SELECT count(DISTINCT crew_id) FROM sessions WHERE {ON_SHIFT}");
                conn.query_row(&sql, named_params! { ":now": now }, |r| r.get(0))?
            } else {
                0
            };
            Ok(WaitingOnYou {
                waiting,
                waits_for_me,
                held_agents,
            })
        })
    }

    /// Returns the events to take back, none if the limit was already so.
    pub fn set_waits_for_me(&self, ctx: &Ctx, n: Option<u32>) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change the limit on new work.".into(),
            ));
        }
        self.write(ctx, "set_waits_for_me", &n, |tx| {
            let since = newest_event(tx.conn)?;
            set(tx, limit(tx.conn)?, n)?;
            events_of_step(tx.conn, since)
        })
    }
}

fn set(tx: &Tx, before: Option<u32>, after: Option<u32>) -> Result<(), CoreError> {
    if before == after {
        return Ok(());
    }
    tx.conn.execute(
        "INSERT INTO settings(key, value) VALUES('waits_for_me', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [json!(after).to_string()],
    )?;
    tx.event(
        "owner.waits_for_me",
        None,
        json!({ "limit": before }),
        json!({ "limit": after }),
    )
}

pub(crate) fn words(n: Option<u32>) -> String {
    n.map_or_else(|| "No limit".into(), |n| n.to_string())
}

pub(crate) fn take_back(
    tx: &Tx,
    event: &Event,
    last: i64,
) -> Result<(String, Option<ChangedSince>), CoreError> {
    let was = serde_json::from_value(event.before["limit"].clone())?;
    // Only to say whether somebody changed it since. What can't be read counts as changed.
    let left = serde_json::from_value::<Option<u32>>(event.after["limit"].clone()).ok();
    let now = limit(tx.conn)?;
    let since = if now == was || Some(now) == left {
        None
    } else {
        let sql = "SELECT at FROM events WHERE kind = 'owner.waits_for_me'
                       AND id > ?1 AND id <= ?2 ORDER BY id DESC LIMIT 1";
        let at = tx
            .conn
            .query_row(sql, params![event.id, last], |r| r.get(0))
            .optional()?;
        Some(ChangedSince {
            what: "new work".into(),
            field: None,
            called: "limit".into(),
            now: Some(words(now)),
            back: Some(words(was)),
            by: Some("owner".into()),
            at,
            also: None,
        })
    };
    set(tx, now, was)?;
    Ok((
        "Took back the change to the limit on new work.".into(),
        since,
    ))
}
