//! The replies kept for requests that are repeated.

use rusqlite::params;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::sizes::at_once;
use crate::store::SYSTEM;
use crate::undo_rules::verdict_on;
use crate::{Actor, CoreError, Ctx, MadeIssue, MadeNow, Ms, Store};

/// How long the answer itself is kept. The request number stays for good.
const KEPT: Ms = 7 * 24 * 60 * 60_000;

impl Store {
    /// Whether this request was answered before, so that repeating it changes
    /// nothing.
    pub fn has_answered(&self, ctx: &Ctx) -> Result<bool, CoreError> {
        let Some(id) = ctx.request_id else {
            return Ok(false);
        };
        let actor = ctx.actor.author()?;
        self.read(|conn| {
            Ok(conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM requests WHERE id = ?1 AND actor = ?2)",
                params![id.to_string(), actor],
                |r| r.get(0),
            )?)
        })
    }

    /// A reply can be forgotten after seven days. A change stays in the history
    /// with the request that made it, even after the trash is emptied.
    pub fn request_changed_nothing(&self, crew: i64, request: Uuid) -> Result<bool, CoreError> {
        self.nothing_saved_by(Actor::Crew(crew), request)
    }

    pub fn nothing_saved_by(&self, actor: Actor, request: Uuid) -> Result<bool, CoreError> {
        self.read(|conn| {
            crate::crew::still_here(conn, actor)?;
            Ok(conn.query_row(
                "SELECT NOT EXISTS(SELECT 1 FROM requests WHERE id = ?1 AND actor = ?2)
                    AND NOT EXISTS(SELECT 1 FROM events WHERE request_id = ?1 AND actor = ?2)",
                params![request.to_string(), actor.author()?],
                |r| r.get(0),
            )?)
        })
    }

    /// Whether this request was answered before as this kind of change. What there is to do
    /// about a request can depend on the moment that it comes in, and then it is saved as
    /// one of several kinds. Only the kind that it was saved as gives it its first answer
    /// again: asked for as another one, it would be refused as a used request.
    pub(crate) fn has_answered_as(&self, ctx: &Ctx, op: &str) -> Result<bool, CoreError> {
        let Some(id) = ctx.request_id else {
            return Ok(false);
        };
        let actor = ctx.actor.author()?;
        self.read(|conn| {
            Ok(conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM requests WHERE id = ?1 AND actor = ?2 AND op = ?3)",
                params![id.to_string(), actor, op],
                |r| r.get(0),
            )?)
        })
    }

    /// The event of this request, even on a retry or when another window has saved since.
    /// The item number in the answer is unrelated to its history number.
    /// Of `end_claim` only if it can go back: that reserves an issue, or ends a claim.
    pub fn owner_event(&self, request: Uuid) -> Result<Option<i64>, CoreError> {
        self.read(|conn| {
            let (event, op): (Option<i64>, Option<String>) = conn.query_row(
                "SELECT min(id), op FROM events
                 WHERE request_id=?1 AND actor='owner' AND step IS NOT NULL",
                [request.to_string()],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            Ok(match event {
                Some(event) if op.as_deref() == Some("end_claim") => {
                    verdict_on(conn, event)?.is_ok().then_some(event)
                }
                event => event,
            })
        })
    }

    /// The issues that these requests of the owner's filed, and what has become of each, all at
    /// one moment. It goes by the history, so it still knows after an answer was forgotten.
    pub fn made_by(&self, requests: &[Uuid]) -> Result<Vec<MadeIssue>, CoreError> {
        at_once(requests.len(), "requests")?;
        let requests = serde_json::to_string(requests)?;
        self.read(|conn| {
            let mut statement = conn.prepare_cached(
                "SELECT teams.prefix || '-' || issues.number, coalesce(events.step, events.id),
                     issues.trashed_at IS NOT NULL OR teams.trashed_at IS NOT NULL,
                     issues.emptied_at IS NOT NULL, events.request_id
                 FROM events JOIN issues ON issues.id = events.issue_id
                     JOIN teams ON teams.id = issues.team_id
                 WHERE events.request_id IN (SELECT value FROM json_each(?1))
                     AND events.actor = ?2 AND events.kind = 'issue.create'
                 ORDER BY events.id",
            )?;
            let mut rows = statement.query(params![requests, Actor::Owner.author()?])?;
            let mut made = Vec::new();
            while let Some(row) = rows.next()? {
                made.push(MadeIssue {
                    id: row.get(0)?,
                    event: row.get(1)?,
                    now: match (row.get(2)?, row.get(3)?) {
                        (_, true) => MadeNow::Removed,
                        (true, false) => MadeNow::InTrash,
                        (false, false) => MadeNow::There,
                    },
                    // Kept as text, and only ever written from a `Uuid`.
                    request: row.get::<_, String>(4)?.parse().map_err(|_| {
                        CoreError::Internal("The history has a request without a number.".into())
                    })?,
                });
            }
            Ok(made)
        })
    }

    /// Clears away the replies older than seven days. They are only copies, kept for repeated
    /// requests: what the requests did stays. Keep the number, who asked and when, even after
    /// the answer goes. A window can be away for longer than a week.
    pub fn forget_old_replies(&self) -> Result<(), CoreError> {
        self.write(&SYSTEM, "forget_old_replies", &(), |tx| {
            if self.is_going_back() {
                return Ok(());
            }
            let gone = tx.conn.execute(
                "UPDATE requests SET reply = NULL, input_hash = NULL, op = NULL
                      WHERE at < ?1 AND reply IS NOT NULL",
                [tx.now - KEPT],
            )?;
            if gone > 0 {
                tx.event(
                    "requests.forget",
                    None,
                    Value::Null,
                    json!({ "replies": gone }),
                )?;
            }
            Ok(())
        })
    }
}
