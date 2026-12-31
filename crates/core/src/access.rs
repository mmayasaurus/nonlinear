//! Which issues an agent may change: one that it works on, or one that it filed, as long as
//! nobody else has it and it is still to do. The owner may change all of them.

use serde_json::json;

use crate::claims::{
    NEEDS_CHECK, ended_in_the_trash, free_or_mine, holder, may_work_in, status_kind, wrong_team,
};
use crate::issues::{Found, find_issue, known_issue};
use crate::teams::finishes;
use crate::{Actor, CoreError, StandDownCode, Tx};

/// Looks up an issue for whoever wants to do something with it. If the owner put it in the
/// trash while this agent had it, the refusal says so.
pub(crate) fn find_to_change(tx: &Tx, id: &str) -> Result<Found, CoreError> {
    let refused = match find_issue(tx.conn, id) {
        Err(refused @ CoreError::NotFound(_)) => refused,
        found => return found,
    };
    match known_issue(tx.conn, id) {
        Ok((issue, _)) => Err(ended_in_the_trash(tx, &issue)?.unwrap_or(refused)),
        Err(_) => Err(refused),
    }
}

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
        if claim.crew == crew && claim.check {
            return Err(CoreError::Forbidden(format!(
                "You have {} to check it, so leave it as it is. Say in your verdict what should \
                 change.",
                issue.name
            )));
        }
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
        return still_to_do(tx, issue);
    }
    // One that had it hears how that ended. One that never did passes here.
    free_or_mine(tx, issue.id)?;
    Err(CoreError::Forbidden(format!(
        "You neither have {0} nor filed it, so you can't change it. Claim it first, or leave a \
         comment.",
        issue.name
    )))
}

/// Refuses to change what an issue asks for once somebody says that it is done. Whoever
/// checks it looks at the same words as whoever did it.
fn still_to_do(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    let kind = status_kind(tx.conn, issue.id)?;
    let (is, instead) = if kind == NEEDS_CHECK {
        (
            "waits for a check",
            "something in it should change, leave a comment",
        )
    } else if finishes(&kind) {
        (
            "is finished",
            "something is still to do, file another issue",
        )
    } else {
        return Ok(());
    };
    Err(CoreError::Forbidden(format!(
        "{} {is}, so leave it as it is. If {instead}.",
        issue.name
    )))
}

/// Refuses an agent that may not work in the issue's team, unless it has the
/// claim: the owner may have changed its teams since, and its notes must not be
/// lost.
pub(crate) fn in_the_team(tx: &Tx, issue: &Found) -> Result<(), CoreError> {
    let Actor::Crew(crew) = tx.ctx.actor else {
        return Ok(());
    };
    if in_team_or_holds(tx.conn, crew, issue)? {
        return Ok(());
    }
    Err(wrong_team(tx.conn, issue, "change")?)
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

pub(crate) fn in_team_or_holds(
    conn: &rusqlite::Connection,
    crew: i64,
    issue: &Found,
) -> Result<bool, CoreError> {
    Ok(may_work_in(conn, crew, issue.team)?
        || holder(conn, issue.id)?.is_some_and(|c| c.crew == crew))
}
