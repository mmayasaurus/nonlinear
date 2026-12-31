//! The shared brain: decisions, things learned and rules.

use nonlinear_wire::name_key;
use rusqlite::params;
use serde_json::{Value, json};

use crate::claims::{may_work_in, wrong_team_for_a_fact};
use crate::issues::optional;
use crate::search;
use crate::sizes::{LINE, NAME, SHORTER, at_most, at_most_if_any};
use crate::texts::fits_fact;
use crate::things::Thing;
use crate::{Actor, CoreError, Ctx, Store, Tx, What};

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
    /// again give back the first row. An agent may only add what it learned, and
    /// only where it may work: without a project, one that is limited to a team
    /// adds to that team.
    pub fn learn(
        &self,
        ctx: &Ctx,
        kind: &str,
        text: &str,
        source: Option<&str>,
        project: Option<i64>,
    ) -> Result<i64, CoreError> {
        // Checked here because a repeated request never reaches the change.
        let choose = format!("Choose one of: {}.", KINDS.join(", "));
        at_most(NAME, kind, "A kind of fact", &choose)?;
        if !KINDS.contains(&kind) {
            return Err(CoreError::Invalid(format!(
                "There is no kind of fact called \"{kind}\". {choose}"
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
            keep(tx, kind, text, source, project, None)
        })
    }
}

pub(crate) fn keep(
    tx: &Tx,
    kind: &str,
    text: &str,
    source: Option<&str>,
    project: Option<i64>,
    from: Option<(crate::SaidId, bool)>,
) -> Result<i64, CoreError> {
    fits_fact(text)?;
    at_most_if_any(LINE, source, "A source", SHORTER)?;
    let team = filed_under(tx, project)?;
    let outside = from.is_some_and(|(_, outside)| outside);
    if let Some(there) = same(tx, kind, &name_key(text), team, project, outside)? {
        if from.is_some() {
            return Err(CoreError::Invalid(
                "This decision already exists. Open the shared brain to review it.".into(),
            ));
        }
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
    let id = add(tx, None, &entry)?;
    if let Some((post, outside)) = from {
        let (comment, message) = match post {
            crate::SaidId::Comment(c) => (Some(c), None),
            crate::SaidId::Message(m) => (None, Some(m)),
        };
        tx.conn.execute(
            "UPDATE brain SET from_comment=?2,from_message=?3,outside=?4 WHERE id=?1",
            params![id, comment, message, outside],
        )?;
    }
    Ok(id)
}

/// The team a fact is filed under: its project's, or without a project the only
/// one the agent works in. None is for everywhere.
fn filed_under(tx: &Tx, project: Option<i64>) -> Result<Option<i64>, CoreError> {
    let Some(project) = project else {
        return only_team(tx);
    };
    let team = team_of(tx, project)?;
    if let Actor::Crew(crew) = tx.ctx.actor
        && !may_work_in(tx.conn, crew, team)?
    {
        return Err(wrong_team_for_a_fact(tx.conn, team)?);
    }
    Ok(Some(team))
}

/// The one team an agent is limited to. None for the owner and for an agent that
/// isn't limited. One with several teams has to say which project it means. A team in the
/// trash gets nothing more: whoever removes it for good has seen all that is in it.
fn only_team(tx: &Tx) -> Result<Option<i64>, CoreError> {
    let Actor::Crew(crew) = tx.ctx.actor else {
        return Ok(None);
    };
    let mut statement = tx.conn.prepare(
        "SELECT team_id, trashed_at IS NOT NULL FROM crew_teams
         JOIN teams ON teams.id = team_id WHERE crew_id = ?1",
    )?;
    let limited: Vec<(i64, bool)> = statement
        .query_map([crew], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    let there: Vec<i64> = limited
        .iter()
        .filter_map(|(team, trashed)| (!trashed).then_some(*team))
        .collect();
    match there.as_slice() {
        [] if limited.is_empty() => Ok(None),
        [] => Err(CoreError::Invalid(
            "The team that you work in is in the trash, so nothing can be saved for it. Ask the \
             owner where you should work."
                .into(),
        )),
        [team] => Ok(Some(*team)),
        _ => Err(CoreError::Invalid(
            "You work in more than one team, so say which project this fact belongs to.".into(),
        )),
    }
}

/// The team of a project that isn't in the trash.
fn team_of(tx: &Tx, project: i64) -> Result<i64, CoreError> {
    // As everybody else looks for one, so that a refusal has the same words.
    let found = Thing::find(tx.conn, &What::Project(project))?;
    found
        .team
        .ok_or_else(|| CoreError::Internal(format!("The project {project} is in no team.")))
}

/// The row of this kind, in this place, that says the same. The place is a
/// project, a team without a project, or everywhere.
fn same(
    tx: &Tx,
    kind: &str,
    key: &str,
    team: Option<i64>,
    project: Option<i64>,
    outside: bool,
) -> Result<Option<i64>, CoreError> {
    let mut statement = tx.conn.prepare(
        "SELECT id, text FROM brain
         WHERE kind = ?1 AND project_id IS ?2 AND (?2 IS NOT NULL OR team_id IS ?3)
           AND trashed_at IS NULL AND outside=?4
         ORDER BY id",
    )?;
    let mut rows = statement.query(params![kind, project, team, outside])?;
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
    let body = search::fact_body(entry.text, entry.source);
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
