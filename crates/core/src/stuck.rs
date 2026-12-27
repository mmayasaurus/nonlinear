//! That an issue is stuck, and why.

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::edit_events::Said;
use crate::inbox::{self, About};
use crate::issues::touch;
use crate::{CoreError, Field, InboxKind, Ms, Tx};

/// Why an issue is stuck, as it is stored, and as the history keeps it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Stuck {
    pub reason: String,
    pub at: Ms,
    /// Written as a comment's author is.
    pub by: String,
}

pub(crate) fn stuck_now(conn: &Connection, issue: i64) -> Result<Option<Stuck>, CoreError> {
    Ok(conn
        .query_row(
            "SELECT stuck_reason, coalesce(stuck_at, 0), coalesce(stuck_by, 'system')
             FROM issues WHERE id = ?1 AND stuck_reason IS NOT NULL",
            [issue],
            |r| {
                Ok(Stuck {
                    reason: r.get(0)?,
                    at: r.get(1)?,
                    by: r.get(2)?,
                })
            },
        )
        .optional()?)
}

/// Marks an issue as stuck, or with nothing takes the mark away. Saying the same reason
/// again changes nothing.
pub(crate) fn set_stuck(tx: &Tx, issue: i64, stuck: Option<Stuck>) -> Result<(), CoreError> {
    let before = stuck_now(tx.conn, issue)?;
    let reason = |stuck: &Option<Stuck>| stuck.as_ref().map(|stuck| stuck.reason.clone());
    let (was, is) = (reason(&before), reason(&stuck));
    if was == is {
        return Ok(());
    }
    tx.conn.execute(
        "UPDATE issues SET stuck_reason = ?1, stuck_at = ?2, stuck_by = ?3 WHERE id = ?4",
        params![
            is,
            stuck.as_ref().map(|stuck| stuck.at),
            stuck.as_ref().map(|stuck| &stuck.by),
            issue
        ],
    )?;
    touch(tx, issue)?;
    let is_stuck = stuck.is_some();
    Said::of_issue(issue)
        .note("reason", json!(was), json!(is))
        .field(Field::NotStuck, json!(before), json!(stuck))
        .save(tx, "issue.stuck")?;
    if is_stuck {
        inbox::tell(tx, InboxKind::Stuck, About::issue(issue))?;
    }
    Ok(())
}
