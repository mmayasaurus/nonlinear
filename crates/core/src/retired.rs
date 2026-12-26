//! Retiring somebody and bringing them back. Nothing of what they did changes: their name
//! stays on all of it.

use rusqlite::params;
use serde_json::json;

use crate::claims::holding;
use crate::crew::end_all;
use crate::edit_events::Said;
use crate::issues::touch;
use crate::teams::open_condition;
use crate::{CoreError, Field, TrashKind, Tx};

/// Takes a crew member out of the crew. Its work ends as if it had let go of it, and from
/// this moment on its key opens nothing.
pub(crate) fn retire(tx: &Tx, crew: i64) -> Result<(), CoreError> {
    let had = holding(tx.conn, TrashKind::Crew, crew)?;
    let had: Vec<&str> = had.iter().map(|one| one.issue.as_str()).collect();
    end_all(tx, crew)?;
    owns_no_open_issue(tx, crew)?;
    tx.conn.execute(
        "UPDATE crew_keys SET revoked_at = ?1 WHERE crew_id = ?2 AND revoked_at IS NULL",
        params![tx.now, crew],
    )?;
    tx.conn.execute(
        "UPDATE crew SET trashed_at = ?1 WHERE id = ?2",
        params![tx.now, crew],
    )?;
    Said::of("crew", crew)
        .note("issues", json!(had), json!([]))
        .save(tx, "crew.retire")
}

/// Puts a crew member back into the crew, without a key. Whoever keeps the file with the
/// keys gives it a new one. What it had stays where it went.
pub(crate) fn bring_back(tx: &Tx, crew: i64) -> Result<(), CoreError> {
    tx.conn
        .execute("UPDATE crew SET trashed_at = NULL WHERE id = ?1", [crew])?;
    Said::of("crew", crew).save(tx, "crew.bring_back")
}

/// Takes everybody who is retired off a finished issue that is about to be opened again.
/// Before that, so that it is finished again by the time that they come back, if it is taken
/// back.
pub(crate) fn owned_by_somebody_here(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    let mut statement = tx.conn.prepare(
        "SELECT crew_id FROM issue_owners JOIN crew ON crew.id = crew_id
         WHERE issue_id = ?1 AND trashed_at IS NOT NULL ORDER BY crew_id",
    )?;
    let gone = statement
        .query_map([issue], |r| r.get(0))?
        .collect::<Result<Vec<i64>, _>>()?;
    if gone.is_empty() {
        return Ok(());
    }
    own_no_more(tx, issue, &gone)
}

/// Whoever does something next has to be somebody who is there. A finished issue still says
/// whose it was.
fn owns_no_open_issue(tx: &Tx, crew: i64) -> Result<(), CoreError> {
    let mut statement = tx.conn.prepare(&format!(
        "SELECT issue_id FROM issue_owners JOIN issues ON issues.id = issue_id
         JOIN statuses ON statuses.id = status_id WHERE crew_id = ?1 AND {} ORDER BY issue_id",
        open_condition("kind")
    ))?;
    let issues = statement
        .query_map([crew], |r| r.get(0))?
        .collect::<Result<Vec<i64>, _>>()?;
    issues
        .into_iter()
        .try_for_each(|issue| own_no_more(tx, issue, &[crew]))
}

fn own_no_more(tx: &Tx, issue: i64, crew: &[i64]) -> Result<(), CoreError> {
    tx.conn.execute(
        "DELETE FROM issue_owners WHERE issue_id = ?1
             AND crew_id IN (SELECT value FROM json_each(?2))",
        params![issue, json!(crew).to_string()],
    )?;
    touch(tx, issue)?;
    Said::of_issue(issue)
        .field(
            Field::Owners,
            json!({ "add": crew, "remove": [] }),
            json!({ "add": [], "remove": crew }),
        )
        .save(tx, "issue.owners")
}
