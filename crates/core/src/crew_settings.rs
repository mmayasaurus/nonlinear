//! What the owner sets for a crew member.

use std::collections::BTreeMap;

use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::claims::team_prefix;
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
        Field::Teams => Ok(json!(teams(conn, crew.id, false)?)),
        _ => Err(nobody_knows(crew, field)),
    }
}

/// The prefixes of the teams it is limited to: those that show, or those in the trash.
fn teams(conn: &Connection, crew: i64, in_the_trash: bool) -> Result<Vec<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT prefix FROM crew_teams JOIN teams ON teams.id = team_id
         WHERE crew_id = ?1 AND (trashed_at IS NOT NULL) = ?2 ORDER BY prefix",
    )?;
    let teams = statement
        .query_map(params![crew, in_the_trash], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(teams)
}

/// A value as it will be kept. See `edit::tidied`.
pub(crate) fn tidied(field: Field, to: &Value) -> Result<Option<Value>, CoreError> {
    Ok(match field {
        Field::Name => Some(json!(clean_name(to.as_str().unwrap_or_default())?)),
        _ => None,
    })
}

/// Makes one change to a crew member.
pub(crate) fn set(tx: &Tx, crew: &Thing, rule: &Rule, change: &Change) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    let text = to.as_str();
    let column = match field {
        Field::Name => return set_name(tx, crew.id, text.unwrap_or_default()),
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
///
/// One in the trash stays, for when that team comes back. Only without any teams it may
/// work in all of them, so then that one goes too, and the history names it.
fn set_teams(tx: &Tx, crew: &Thing, rule: &Rule, to: &Value) -> Result<(), CoreError> {
    let given = texts(to).unwrap_or_default();
    let mut wanted = BTreeMap::new();
    for prefix in teams_once(&given)? {
        let id = team_id(tx.conn, prefix)?;
        wanted.insert(team_prefix(tx.conn, id)?, id);
    }
    let before = teams(tx.conn, crew.id, false)?;
    if before.iter().eq(wanted.keys()) {
        return Ok(());
    }
    let after: Vec<&String> = wanted.keys().collect();
    let mut said = crew.said().field(Field::Teams, json!(before), json!(after));
    let unseen = teams(tx.conn, crew.id, true)?;
    if wanted.is_empty() && !unseen.is_empty() {
        said = said.note("in_the_trash", json!(unseen), json!([]));
    }
    tx.conn.execute(
        "DELETE FROM crew_teams WHERE crew_id = ?1
             AND (?2 OR team_id IN (SELECT id FROM teams WHERE trashed_at IS NULL))",
        params![crew.id, wanted.is_empty()],
    )?;
    for team in wanted.values() {
        tx.conn.execute(
            "INSERT INTO crew_teams(crew_id, team_id) VALUES(?1, ?2)",
            params![crew.id, team],
        )?;
    }
    said.save(tx, rule.event)
}
