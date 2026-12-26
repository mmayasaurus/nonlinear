//! What the owner sets for a crew member.

use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::crew::{clean_name, set_name, teams_once};
use crate::edit::nobody_knows;
use crate::edit_forms::texts;
use crate::edit_rules::Rule;
use crate::sizes::{LONG, NAME, PATH, SHORTER, at_most, at_most_if_any};
use crate::teams::team_id;
use crate::things::Thing;
use crate::{Change, CoreError, Field, Tx};

/// What is there, written as an edit takes it.
pub(crate) fn now(conn: &Connection, crew: &Thing, field: Field) -> Result<Value, CoreError> {
    match field {
        Field::Name => crew.column(conn, "name"),
        Field::Portrait => crew.column(conn, "portrait"),
        Field::Family => crew.column(conn, "family"),
        Field::Strengths => crew.column(conn, "strengths"),
        Field::Account => crew.column(conn, "account_label"),
        Field::Teams => Ok(json!(teams(conn, crew.id)?)),
        _ => Err(nobody_knows(crew, field)),
    }
}

/// The prefixes of the teams it is limited to. One in the trash isn't shown.
fn teams(conn: &Connection, crew: i64) -> Result<Vec<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT prefix FROM crew_teams JOIN teams ON teams.id = team_id
         WHERE crew_id = ?1 AND trashed_at IS NULL ORDER BY prefix",
    )?;
    let teams = statement
        .query_map([crew], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(teams)
}

/// Makes one change to a crew member.
pub(crate) fn set(tx: &Tx, crew: &Thing, rule: &Rule, change: &Change) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    let text = to.as_str();
    let column = match field {
        Field::Name => return set_name(tx, crew.id, &clean_name(text.unwrap_or_default())?),
        Field::Teams => return set_teams(tx, crew, rule, to),
        Field::Portrait => {
            fits_portrait(text)?;
            "portrait"
        }
        Field::Family => {
            fits_family(text.unwrap_or_default())?;
            "family"
        }
        Field::Strengths => {
            fits_strengths(text.unwrap_or_default())?;
            "strengths"
        }
        Field::Account => {
            fits_account(text)?;
            "account_label"
        }
        _ => return Err(nobody_knows(crew, *field)),
    };
    crew.set_column(tx, rule.event, *field, column, to.clone())?;
    Ok(())
}

pub(crate) fn fits_family(family: &str) -> Result<(), CoreError> {
    at_most(NAME, family, "The name of a model family", SHORTER)
}

pub(crate) fn fits_account(account: Option<&str>) -> Result<(), CoreError> {
    at_most_if_any(NAME, account, "The name of an account", SHORTER)
}

pub(crate) fn fits_portrait(portrait: Option<&str>) -> Result<(), CoreError> {
    let instead = "Give the name of the picture, not the picture itself.";
    at_most_if_any(PATH, portrait, "A portrait", instead)
}

pub(crate) fn fits_strengths(strengths: &str) -> Result<(), CoreError> {
    at_most(LONG, strengths, "A list of strengths", SHORTER)
}

/// What it has claimed in a team it leaves stays with it. It only gets nothing new there.
fn set_teams(tx: &Tx, crew: &Thing, rule: &Rule, to: &Value) -> Result<(), CoreError> {
    let given = texts(to).unwrap_or_default();
    let mut ids = Vec::new();
    for prefix in teams_once(&given)? {
        ids.push(team_id(tx.conn, prefix)?);
    }
    let before = teams(tx.conn, crew.id)?;
    tx.conn.execute(
        "DELETE FROM crew_teams WHERE crew_id = ?1
             AND team_id IN (SELECT id FROM teams WHERE trashed_at IS NULL)",
        [crew.id],
    )?;
    for team in ids {
        tx.conn.execute(
            "INSERT INTO crew_teams(crew_id, team_id) VALUES(?1, ?2)",
            params![crew.id, team],
        )?;
    }
    let after = teams(tx.conn, crew.id)?;
    if before == after {
        return Ok(());
    }
    let said = crew.said().field(Field::Teams, json!(before), json!(after));
    said.save(tx, rule.event)
}
