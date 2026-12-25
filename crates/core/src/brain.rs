//! The shared brain: decisions, things learned and rules.

use rusqlite::{OptionalExtension, params};
use serde_json::{Value, json};

use crate::crew::name_key;
use crate::issues::optional;
use crate::search;
use crate::{Actor, CoreError, Ctx, Store, Tx};

const KINDS: [&str; 3] = ["learned", "decision", "rule"];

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

impl Store {
    /// Adds to the shared brain and gives back the row's number. With a project
    /// it counts in that project, and without one everywhere. The same words
    /// again give back the first row. An agent may only add what it learned.
    pub fn learn(
        &self,
        ctx: &Ctx,
        kind: &str,
        text: &str,
        source: Option<&str>,
        project: Option<i64>,
    ) -> Result<i64, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if !KINDS.contains(&kind) {
            return Err(CoreError::Invalid(format!(
                "There is no kind of fact called \"{kind}\". Choose one of: {}.",
                KINDS.join(", ")
            )));
        }
        if matches!(ctx.actor, Actor::Crew(_)) && kind != "learned" {
            return Err(CoreError::Forbidden(
                "Decisions and rules are the owner's, so you can only add what you learned. \
                 If the owner needs to decide something, ask them a question."
                    .into(),
            ));
        }
        self.write(ctx, "learn", &(kind, text, source, project), |tx| {
            // Nothing to read, whether or not there are characters in it.
            let key = name_key(text);
            if key.is_empty() {
                return Err(CoreError::Invalid("A fact can't be empty.".into()));
            }
            let team = project.map(|project| team_of(tx, project)).transpose()?;
            if let Some(there) = same(tx, kind, &key, project)? {
                return Ok(there);
            }
            let entry = Entry {
                team,
                project,
                kind,
                text,
                source: optional(source),
                author: &tx.ctx.actor.author()?,
            };
            add(tx, None, &entry)
        })
    }
}

/// The team of a project that isn't in the trash.
fn team_of(tx: &Tx, project: i64) -> Result<i64, CoreError> {
    tx.conn
        .query_row(
            "SELECT projects.team_id FROM projects JOIN teams ON teams.id = projects.team_id
             WHERE projects.id = ?1 AND projects.trashed_at IS NULL AND teams.trashed_at IS NULL",
            [project],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| CoreError::NotFound(format!("There is no project {project}.")))
}

/// The row of this kind, in this place, that says the same. The place is a
/// project, or everywhere.
fn same(tx: &Tx, kind: &str, key: &str, project: Option<i64>) -> Result<Option<i64>, CoreError> {
    let mut statement = tx.conn.prepare(
        "SELECT id, text FROM brain
         WHERE kind = ?1 AND project_id IS ?2 AND (?2 IS NOT NULL OR team_id IS NULL)
           AND trashed_at IS NULL
         ORDER BY id",
    )?;
    let mut rows = statement.query(params![kind, project])?;
    while let Some(row) = rows.next()? {
        if name_key(&row.get::<_, String>(1)?) == key {
            return Ok(Some(row.get(0)?));
        }
    }
    Ok(None)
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
    let body = match entry.source {
        Some(source) => format!("{}\n{source}", entry.text),
        None => entry.text.to_owned(),
    };
    search::add_row(tx.conn, entry.kind, id, "", &body)?;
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
