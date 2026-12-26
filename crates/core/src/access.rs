//! Which issues an agent may change: one that it has, or one that it filed and nobody
//! else has. The owner may change all of them.

use serde_json::json;

use crate::claims::{free_or_mine, holder, may_work_in, wrong_team};
use crate::issues::Found;
use crate::{Actor, CoreError, StandDownCode, Tx};

/// Refuses an agent that may not change this issue. `edit_rules.rs` says which of its
/// fields an agent may change at all.
pub(crate) fn may_change(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    let crew = match tx.ctx.actor {
        Actor::Crew(id) => id,
        Actor::Owner => return Ok(()),
        Actor::System | Actor::ReadOnly => {
            return Err(CoreError::Forbidden(format!(
                "Only the owner or an agent can change {}.",
                issue.name
            )));
        }
    };
    if let Some(claim) = holder(tx.conn, issue.id)? {
        if claim.crew == crew {
            // Refuses another session of its own, in words that say what to do.
            return free_or_mine(tx, issue.id);
        }
        if may_work_in(tx.conn, crew, issue.team)? {
            return Err(CoreError::StandDown {
                code: StandDownCode::Claimed,
                message: format!(
                    "\"{0}\" has {1}, so only \"{0}\" and the owner can change it now. Leave a \
                     comment instead.",
                    claim.name, issue.name
                ),
                detail: json!({ "crew": claim.name, "claim": claim.id, "since": claim.since }),
            });
        }
    }
    if !may_work_in(tx.conn, crew, issue.team)? {
        return Err(wrong_team(tx.conn, issue, "change")?);
    }
    let filed_by: String = tx.conn.query_row(
        "SELECT created_by FROM issues WHERE id = ?1",
        [issue.id],
        |r| r.get(0),
    )?;
    if filed_by == tx.ctx.actor.author()? {
        return Ok(());
    }
    // One that had it hears how that ended. One that never did passes here.
    free_or_mine(tx, issue.id)?;
    Err(CoreError::Forbidden(format!(
        "You neither have {0} nor filed it, so you can't change it. Claim it first, or leave a \
         comment.",
        issue.name
    )))
}

/// Refuses an agent that may change neither of two issues. If it may change neither, it
/// is told about the first.
pub(crate) fn may_change_one_of(tx: &Tx, one: &Found, other: &Found) -> Result<(), CoreError> {
    let Err(refused) = may_change(tx, one) else {
        return Ok(());
    };
    match may_change(tx, other) {
        Ok(()) => Ok(()),
        // Something else went wrong than a refusal.
        Err(broken @ CoreError::Internal(_)) => Err(broken),
        Err(_) => Err(refused),
    }
}
