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
    for issue in issues {
        tx.conn.execute(
            "DELETE FROM issue_owners WHERE issue_id = ?1 AND crew_id = ?2",
            [issue, crew],
        )?;
        touch(tx, issue)?;
        Said::of_issue(issue)
            .field(
                Field::Owners,
                json!({ "add": [crew], "remove": [] }),
                json!({ "add": [], "remove": [crew] }),
            )
            .save(tx, "issue.owners")?;
    }
    Ok(())
}
