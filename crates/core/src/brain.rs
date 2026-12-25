//! The shared brain. So far only what answering a question puts there.

use rusqlite::params;
use serde_json::{Value, json};

use crate::{CoreError, Tx};

/// A row to add.
pub(crate) struct Entry<'a> {
    pub team: Option<i64>,
    pub project: Option<i64>,
    /// `decision`, `learned` or `rule`.
    pub kind: &'a str,
    pub text: &'a str,
    pub source: Option<&'a str>,
    pub author: &'a str,
}

/// Adds a row and gives back its id. `issue` is the one the history files it
/// under.
pub(crate) fn add(tx: &Tx, issue: Option<i64>, entry: &Entry) -> Result<i64, CoreError> {
    tx.conn.execute(
        "INSERT INTO brain(team_id, project_id, kind, text, source, author, at)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            entry.team,
            entry.project,
            entry.kind,
            entry.text,
            entry.source,
            entry.author,
            tx.now
        ],
    )?;
    let id = tx.conn.last_insert_rowid();
    tx.event(
        "brain.add",
        issue,
        Value::Null,
        json!({ "brain": id, "kind": entry.kind }),
    )?;
    Ok(id)
}

/// Puts a row in the trash. One that is there already stays as it is.
pub(crate) fn trash(tx: &Tx, issue: Option<i64>, id: i64) -> Result<(), CoreError> {
    let trashed = tx.conn.execute(
        "UPDATE brain SET trashed_at = ?1 WHERE id = ?2 AND trashed_at IS NULL",
        [tx.now, id],
    )?;
    if trashed > 0 {
        tx.event("brain.trash", issue, json!({ "brain": id }), Value::Null)?;
    }
    Ok(())
}
