//! What the owner sets for a crew member.

use std::collections::{BTreeMap, BTreeSet};

use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::accounts;
use crate::claims::team_prefix;
use crate::crew::{clean_name, set_name, teams_once};
use crate::edit::{Purpose, nobody_knows};
use crate::edit_forms::texts;
use crate::edit_rules::Rule;
use crate::history_fields::field_words;
use crate::sizes::{LONG, NAME, PATH, SHORTER, at_most, at_most_if_any};
use crate::teams::team_id;
use crate::things::Thing;
use crate::{Change, CoreError, Field, Tx};

/// Beside an agent's teams in the history: those of them that were in the trash then.
pub(crate) const IN_THE_TRASH: &str = "in_the_trash";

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
pub(crate) fn teams(
    conn: &Connection,
    crew: i64,
    in_the_trash: bool,
) -> Result<Vec<String>, CoreError> {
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
pub(crate) fn set(
    tx: &Tx,
    crew: &Thing,
    rule: &Rule,
    change: &Change,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    let text = to.as_str();
    let column = match field {
        Field::Name => return set_name(tx, crew.id, text.unwrap_or_default()),
        Field::Teams => return set_teams(tx, crew, rule, to, purpose),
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
            return accounts::set(tx, crew, to, None);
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
/// work in all of them, so then that one goes too. The history names those in the trash as
/// well, because with none that shows it is only they that say it can't work everywhere.
fn set_teams(
    tx: &Tx,
    crew: &Thing,
    rule: &Rule,
    to: &Value,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let given = texts(to).unwrap_or_default();
    let mut wanted = BTreeMap::new();
    for prefix in teams_once(&given)? {
        let id = team_id(tx.conn, prefix)?;
        wanted.insert(team_prefix(tx.conn, id)?, id);
    }
    let shown = teams(tx.conn, crew.id, false)?;
    let unseen = teams(tx.conn, crew.id, true)?;
    let stay = match purpose {
        // As it was then. One that this change has given goes, although nobody sees it there.
        Purpose::TakeBack { event, .. } => were_in_the_trash(tx.conn, event)?.unwrap_or_default(),
        Purpose::Change if wanted.is_empty() => Vec::new(),
        Purpose::Change => unseen.clone(),
    };
    if shown.iter().eq(wanted.keys()) && stay == unseen {
        return Ok(());
    }
    tx.conn
        .execute("DELETE FROM crew_teams WHERE crew_id = ?1", [crew.id])?;
    for prefix in wanted.keys().chain(&stay) {
        // One that was in the trash can be among those that show by now.
        tx.conn.execute(
            "INSERT OR IGNORE INTO crew_teams(crew_id, team_id)
             SELECT ?1, id FROM teams WHERE prefix = ?2",
            params![crew.id, prefix],
        )?;
    }
    let after = teams(tx.conn, crew.id, false)?;
    let mut said = crew.said().field(Field::Teams, json!(shown), json!(after));
    let still = teams(tx.conn, crew.id, true)?;
    if !unseen.is_empty() || !still.is_empty() {
        said = said.note(IN_THE_TRASH, json!(unseen), json!(still));
    }
    said.save(tx, rule.event)
}

/// Whether it is limited to the same teams as on this side of an event, `before` or `after`,
/// where these are the ones that showed. One that went into the trash since then doesn't show,
/// and nobody has changed anything about the crew member. One that was in the trash then can
/// have been taken away since, and nothing that shows says so.
pub(crate) fn has_the_same_teams(
    conn: &Connection,
    crew: &Thing,
    shown: &Value,
    event: i64,
    side: &str,
) -> Result<bool, CoreError> {
    let mut then = texts(shown).unwrap_or_default();
    then.extend(in_the_trash(conn, event, side)?.unwrap_or_default());
    let mut now = teams(conn, crew.id, false)?;
    now.extend(teams(conn, crew.id, true)?);
    Ok(BTreeSet::from_iter(then) == BTreeSet::from_iter(now))
}

/// All teams that it is limited to, for whoever has to see those in the trash too.
pub(crate) fn teams_in_words(conn: &Connection, crew: &Thing) -> Result<String, CoreError> {
    let mut all = teams(conn, crew.id, false)?;
    let unseen = teams(conn, crew.id, true)?;
    all.extend(unseen.iter().map(|team| format!("{team} (in the trash)")));
    let words = field_words(conn, Field::Teams, &json!(all))?;
    Ok(words.unwrap_or_default())
}

/// Which teams it was limited to that were in the trash when an event changed that.
/// Nothing if there were none.
fn were_in_the_trash(conn: &Connection, event: i64) -> Result<Option<Vec<String>>, CoreError> {
    in_the_trash(conn, event, "before")
}

fn in_the_trash(
    conn: &Connection,
    event: i64,
    side: &str,
) -> Result<Option<Vec<String>>, CoreError> {
    let sql = format!("SELECT {side} -> ?2 FROM events WHERE id = ?1");
    let teams: Option<String> = conn.query_row(&sql, params![event, IN_THE_TRASH], |r| r.get(0))?;
    Ok(teams
        .map(|teams| serde_json::from_str(&teams))
        .transpose()?)
}
