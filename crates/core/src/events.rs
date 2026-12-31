//! Who is asking, and the history of what changed.

use rusqlite::params;
use serde_json::Value;
use uuid::Uuid;

use crate::{CoreError, Tx};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Actor {
    Owner,
    Crew(i64),
    ReadOnly,
    System,
}

impl Actor {
    /// How this actor is written down: `owner`, `system` or `crew:<id>`, so
    /// that renaming an agent never rewrites history.
    pub(crate) fn author(self) -> Result<String, CoreError> {
        match self {
            Actor::Owner => Ok("owner".into()),
            Actor::System => Ok("system".into()),
            Actor::Crew(id) => Ok(format!("crew:{id}")),
            Actor::ReadOnly => Err(CoreError::Forbidden(
                "This connection can only look, not change anything.".into(),
            )),
        }
    }
}

/// Who is asking for a change.
#[derive(Debug, Clone)]
pub struct Ctx {
    pub actor: Actor,
    pub session: Option<String>,
    /// Repeating a request with the same id changes nothing the second time.
    pub request_id: Option<Uuid>,
}

impl Tx<'_> {
    /// Adds a row to the history. Every change needs one.
    pub fn event(
        &self,
        kind: &str,
        issue: Option<i64>,
        before: Value,
        after: Value,
    ) -> Result<(), CoreError> {
        self.conn.execute(
            "INSERT INTO events(at, actor, session_id, request_id, op, step, undoes, kind, issue_id,
                 before, after)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                self.now,
                if self.call.is_some_and(|call| call.op == "automation_run") { Actor::System } else { self.ctx.actor }.author()?,
                self.ctx.session,
                self.ctx.request_id.map(|id| id.to_string()),
                self.call.map(|call| call.op),
                self.call.map(|call| call.step),
                self.call.and_then(|call| call.undoes),
                kind,
                issue,
                before.to_string(),
                after.to_string(),
            ],
        )?;
        Ok(())
    }
}
