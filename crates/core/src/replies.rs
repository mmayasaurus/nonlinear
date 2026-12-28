//! The replies kept for requests that are repeated.

use rusqlite::params;
use serde_json::{Value, json};

use crate::store::SYSTEM;
use crate::{CoreError, Ctx, Ms, Store};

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

    /// Keep the number, who asked and when, even after the answer goes.
    /// A window can be away for longer than a week.
    pub fn forget_old_replies(&self) -> Result<(), CoreError> {
        self.write(&SYSTEM, "forget_old_replies", &(), |tx| {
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
