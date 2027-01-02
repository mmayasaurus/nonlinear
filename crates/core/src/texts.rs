//! Changing what somebody wrote down: an entry of the shared brain, and a comment.

use nonlinear_wire::name_key;
use rusqlite::{Connection, OptionalExtension};
use serde_json::{Value, json};

use crate::edit::{Purpose, nobody_knows};
use crate::edit_rules::Rule;
use crate::issues::touch;
use crate::people::{Person, person, person_or_nobody};
use crate::sizes::{ATTACH, LONG, SHORTER, WHOLE, at_most};
use crate::things::Thing;
use crate::views::shown;
use crate::{Actor, Change, CoreError, Field, Tx, search};

// ---- The shared brain ----

/// A fact as it is stored: refused if it is too long, or if there is nothing to read,
/// whether or not there are characters in it.
pub(crate) fn fits_fact(text: &str) -> Result<(), CoreError> {
    at_most(LONG, text, "A fact", SHORTER)?;
    if name_key(text).is_empty() {
        return Err(CoreError::Invalid("A fact can't be empty.".into()));
    }
    Ok(())
}

/// What is there, written as an edit takes it.
pub(crate) fn fact_now(conn: &Connection, fact: &Thing, field: Field) -> Result<Value, CoreError> {
    match field {
        Field::Text => fact.column(conn, "text"),
        Field::CheckedBy => Ok(json!(checked_by(conn, fact)?.map(|person| person.name))),
        Field::CheckAgainOn => fact.column(conn, "check_again_on"),
        _ => Err(nobody_knows(fact, field)),
    }
}

/// Who checked it. That is stored as a comment's author is.
fn checked_by(conn: &Connection, fact: &Thing) -> Result<Option<Person>, CoreError> {
    let stored = fact.column(conn, "checked_by")?;
    let Some(who) = stored.as_str() else {
        return Ok(None);
    };
    let crew = who.strip_prefix("crew:").and_then(|id| id.parse().ok());
    let kept = crew.map_or_else(|| json!(who), |id: i64| json!(id));
    person(conn, &kept).map(Some)
}

/// When a check was on this side of an event (`before` or `after`). An event that doesn't say
/// has no time: that is better than a wrong one.
fn checked_at_in(conn: &Connection, event: i64, side: &str) -> Result<Value, CoreError> {
    let sql = format!("SELECT {side} ->> 'checked_at' FROM events WHERE id = ?1");
    let at: Option<i64> = conn.query_row(&sql, [event], |r| r.get(0))?;
    Ok(json!(at))
}

/// Whether a fact still has the same check — both who and when — as on this side of an event
/// (`before` or `after`), where `who` is the value in `fields.checked_by`.
pub(crate) fn has_the_same_check(
    conn: &Connection,
    fact: &Thing,
    who: &Value,
    event: i64,
    side: &str,
) -> Result<bool, CoreError> {
    Ok(checked_by(conn, fact)? == person_or_nobody(conn, who)?
        && fact.column(conn, "checked_at")? == checked_at_in(conn, event, side)?)
}

/// Makes one change to an entry of the shared brain.
pub(crate) fn set_fact(
    tx: &Tx,
    fact: &Thing,
    rule: &Rule,
    change: &Change,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    match field {
        Field::Text => {
            fits_fact(to.as_str().unwrap_or_default())?;
            if fact.set_column(tx, rule.event, *field, "text", to.clone())? {
                search::refresh_fact(tx.conn, fact.id)?;
            }
        }
        Field::CheckedBy => {
            let before = checked_by(tx.conn, fact)?;
            let after = person_or_nobody(tx.conn, to)?;
            // When that was stands beside it in the history, so that a check which comes
            // back has the day that it had.
            let was = fact.column(tx.conn, "checked_at")?;
            let at = match purpose {
                Purpose::Change if after.is_some() => json!(tx.now),
                Purpose::Change => Value::Null,
                Purpose::TakeBack { event, .. } => checked_at_in(tx.conn, event, "before")?,
            };
            // The same name again is a new check, with a day of its own. Only what has the
            // name and the day already says nothing new.
            if before == after && was == at {
                return Ok(());
            }
            let after = after.map(|person| person.chosen_for(purpose)).transpose()?;
            let author = |person: &Person| person.crew.map_or(Actor::Owner, Actor::Crew).author();
            let stored = after.as_ref().map(author).transpose()?;
            fact.store(tx, "checked_by", &json!(stored))?;
            fact.store(tx, "checked_at", &at)?;
            let kept = |person: Option<Person>| json!(person.map(|person| person.kept()));
            let said = fact.said().field(*field, kept(before), kept(after));
            said.note("checked_at", was, at).save(tx, rule.event)?;
        }
        Field::CheckAgainOn => {
            fact.set_column(tx, rule.event, *field, "check_again_on", to.clone())?;
        }
        _ => return Err(nobody_knows(fact, *field)),
    }
    Ok(())
}

// ---- Comments ----

/// What is there, written as an edit takes it.
pub(crate) fn comment_now(
    conn: &Connection,
    comment: &Thing,
    field: Field,
) -> Result<Value, CoreError> {
    match field {
        Field::Body => comment.column(conn, "body"),
        _ => Err(nobody_knows(comment, field)),
    }
}

/// Refuses a comment on an issue that this agent can't reach, as if it weren't there.
pub(crate) fn comment_in_reach(tx: &Tx, comment: i64) -> Result<(), CoreError> {
    let missing = || CoreError::NotFound(format!("There's no comment {comment}."));
    let issue: i64 = tx
        .conn
        .query_row(
            "SELECT issue_id FROM comments WHERE id = ?1 AND trashed_at IS NULL",
            [comment],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(missing)?;
    match crate::access::find_to_change(tx, &crate::issues::issue_name(tx.conn, issue)?) {
        Err(CoreError::StandDown { .. } | CoreError::NotFound(_)) => Err(missing()),
        result => result.map(drop),
    }
}

/// Changes the words of a comment. Only whoever wrote it may, or somebody would seem to
/// have said what they never did. Taking such a change back is the owner's, as everywhere.
pub(crate) fn set_comment(
    tx: &Tx,
    comment: &Thing,
    rule: &Rule,
    change: &Change,
    purpose: Purpose,
) -> Result<(), CoreError> {
    if change.field != Field::Body {
        return Err(nobody_knows(comment, change.field));
    }
    let author = comment.column(tx.conn, "author")?;
    let author = author.as_str().unwrap_or_default();
    if matches!(purpose, Purpose::Change) && author != tx.ctx.actor.author()? {
        let who = crate::brief_parts::author(
            &shown(tx.conn, author.into())?,
            author.starts_with("person:"),
        );
        // Somebody who came along with an import never writes here.
        return Err(CoreError::Forbidden(if author.starts_with("person:") {
            format!(
                "{who} wrote this comment, so it can’t be edited here. Add your own comment instead."
            )
        } else {
            format!("Only {who} can edit this comment. Add your own comment instead.")
        }));
    }
    // A check was decided by these words.
    if matches!(tx.ctx.actor, Actor::Crew(_))
        && comment.column(tx.conn, "kind")?.as_str() != Some("comment")
    {
        return Err(CoreError::Forbidden(
            "This is proof or a resolution. A reviewer may have relied on it. Add a comment to \
             correct it."
                .into(),
        ));
    }
    let body = change.to.as_str().unwrap_or_default();
    at_most(WHOLE, body, "One text", ATTACH)?;
    // One that came with a file may say nothing more.
    if body.trim().is_empty() && comment.column(tx.conn, "attachment_id")?.is_null() {
        return Err(CoreError::Invalid("A comment can't be empty.".into()));
    }
    let before = comment.column(tx.conn, "body")?;
    if !crate::things::same(&before, &change.to) {
        // Taken back, it is as it was before that change.
        let was = comment.column(tx.conn, "edited_at")?;
        let at = match purpose {
            Purpose::Change => json!(tx.now),
            Purpose::TakeBack { event, .. } => {
                let sql = "SELECT before ->> 'edited_at' FROM events WHERE id = ?1";
                let at: Option<i64> = tx.conn.query_row(sql, [event], |r| r.get(0))?;
                json!(at)
            }
        };
        comment.store(tx, "body", &change.to)?;
        comment.store(tx, "edited_at", &at)?;
        let said = comment
            .said()
            .field(change.field, before, change.to.clone());
        said.note("edited_at", was, at).save(tx, rule.event)?;
        search::refresh_comment(tx.conn, comment.id, body)?;
        let issue = comment.issue.unwrap_or_default();
        crate::named_in::comment(tx.conn, issue, comment.id, body, tx.now)?;
        touch(tx, issue)?;
    }
    Ok(())
}
