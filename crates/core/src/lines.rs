//! Changing what counts as done on an issue: its lines, each with its proof.
//!
//! A line that is taken away is only in the history from then on, with all that was
//! known of it. Its number is never given to another, so it can come back under it.

use std::collections::HashSet;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value, json};

use crate::edit_events::Said;
use crate::issues::{Found, quoted, touch};
use crate::search;
use crate::sizes::DONE_MEANS;
use crate::{CoreError, Field, Ms, Tx};

/// What shows that a line is met.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Met {
    at: Ms,
    proof: Option<String>,
    attachment: Option<i64>,
    version: Option<u32>,
    /// Written as a comment's author is.
    by: Option<String>,
}

/// A line as an edit has it.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Line {
    id: Option<i64>,
    text: Option<String>,
    still_met: Option<bool>,
    /// The whole proof, or that there is none. Nothing if it isn't said.
    #[serde(default, deserialize_with = "said")]
    met: Option<Option<Met>>,
}

/// That a field is `null` is something else than that it isn't there.
fn said<'de, D: Deserializer<'de>>(value: D) -> Result<Option<Option<Met>>, D::Error> {
    Option::deserialize(value).map(Some)
}

/// A line as it is stored.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Stored {
    /// Zero for one that is new.
    id: i64,
    text: String,
    met: Option<Met>,
}

impl Stored {
    /// Everything about it.
    fn whole(&self) -> Value {
        json!({ "id": self.id, "text": self.text, "met": self.met })
    }
}

fn stored(conn: &Connection, issue: i64) -> Result<Vec<Stored>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, text, met_at, proof, attachment_id, attachment_version, author
         FROM done_means WHERE issue_id = ?1 ORDER BY position, id",
    )?;
    let lines = statement
        .query_map([issue], |r| {
            let at: Option<Ms> = r.get(2)?;
            let met = at.map(|at| {
                Ok::<_, rusqlite::Error>(Met {
                    at,
                    proof: r.get(3)?,
                    attachment: r.get(4)?,
                    version: r.get(5)?,
                    by: r.get(6)?,
                })
            });
            Ok(Stored {
                id: r.get(0)?,
                text: r.get(1)?,
                met: met.transpose()?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(lines)
}

/// The lines as an edit takes them, with all that is known of each.
pub(crate) fn lines_now(conn: &Connection, issue: i64) -> Result<Value, CoreError> {
    Ok(stored(conn, issue)?.iter().map(Stored::whole).collect())
}

/// Whether the lines are the ones that somebody saw: the same in the same order, and
/// each as far as it was said.
pub(crate) fn as_seen(conn: &Connection, issue: i64, seen: &[Line]) -> Result<bool, CoreError> {
    let now = stored(conn, issue)?;
    let same = |(seen, now): (&Line, &Stored)| {
        seen.id == Some(now.id)
            && seen.text.as_ref().is_none_or(|text| *text == now.text)
            && seen.met.as_ref().is_none_or(|met| *met == now.met)
    };
    Ok(seen.len() == now.len() && seen.iter().zip(&now).all(same))
}

/// Gives an issue these lines, in this order.
pub(crate) fn set_lines(tx: &Tx, issue: &Found, wanted: &[Line]) -> Result<(), CoreError> {
    let before = stored(tx.conn, issue.id)?;
    let mut after = Vec::new();
    let mut named = HashSet::new();
    for line in wanted {
        if let Some(id) = line.id
            && !named.insert(id)
        {
            return Err(CoreError::Invalid(format!(
                "The list of \"done means\" lines names line number {id} twice."
            )));
        }
        after.push(wanted_line(tx, issue, &before, line)?);
    }
    let texts: Vec<String> = after.iter().map(|line| line.text.clone()).collect();
    let texts = DONE_MEANS.read(&texts, |line| line)?;
    let texts: Vec<String> = texts.into_iter().map(str::to_owned).collect();
    for (line, text) in after.iter_mut().zip(texts) {
        line.text = text;
    }
    if before == after {
        return Ok(());
    }
    save(tx, issue.id, &before, &mut after)?;
    touch(tx, issue.id)?;
    search::refresh_issue(tx.conn, issue.id)?;
    let changed = |line: &Stored, others: &[Stored]| !others.contains(line);
    let told = |lines: &[Stored], others: &[Stored]| -> Value {
        let each = lines.iter().map(|line| {
            // One that is as it was only keeps its place.
            if changed(line, others) {
                line.whole()
            } else {
                json!({ "id": line.id })
            }
        });
        each.collect()
    };
    let (old, new) = (told(&before, &after), told(&after, &before));
    Said::of_issue(issue.id)
        .field(Field::DoneMeans, old, new)
        .save(tx, "issue.done_means")
}

/// What a line that is asked for comes to.
fn wanted_line(
    tx: &Tx,
    issue: &Found,
    before: &[Stored],
    line: &Line,
) -> Result<Stored, CoreError> {
    let needs_words = || {
        CoreError::Invalid("A new \"done means\" line needs words. Give it a \"text\".".to_owned())
    };
    let Some(id) = line.id else {
        return Ok(Stored {
            id: 0,
            text: line.text.clone().ok_or_else(needs_words)?,
            met: None,
        });
    };
    let Some(there) = before.iter().find(|there| there.id == id) else {
        // One that was taken away comes back.
        was_given(tx.conn, issue, id)?;
        let met = line.met.clone().flatten();
        if let Some(met) = &met {
            proof_is_there(tx.conn, issue, met)?;
        }
        return Ok(Stored {
            id,
            text: line.text.clone().ok_or_else(needs_words)?,
            met,
        });
    };
    let text = line.text.clone().unwrap_or_else(|| there.text.clone());
    let met = match (&line.met, line.still_met, &there.met) {
        (Some(met), _, now) => {
            if let Some(met) = met.as_ref().filter(|met| Some(*met) != now.as_ref()) {
                proof_is_there(tx.conn, issue, met)?;
            }
            met.clone()
        }
        (None, Some(false), _) => None,
        // Whoever says that it still is saw it met, and that is over.
        (None, Some(true), None) => {
            return Err(CoreError::Changed {
                what: issue.name.clone(),
                field: Field::DoneMeans,
                now: lines_now(tx.conn, issue.id)?,
            });
        }
        (None, None, Some(_)) if text.trim() != there.text => {
            return Err(CoreError::Invalid(format!(
                "This line was met before you changed it. Say whether it is still met.\n{}",
                quoted("", &there.text)
            )));
        }
        (None, _, met) => met.clone(),
    };
    Ok(Stored { id, text, met })
}

/// Refuses a number that this issue's lines never had, as far as that can be told.
fn was_given(conn: &Connection, issue: &Found, id: i64) -> Result<(), CoreError> {
    let free: bool = conn.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM done_means WHERE id = ?1)
             AND EXISTS(SELECT 1 FROM events, json_each(events.before, '$.fields.done_means') line
                 WHERE events.issue_id = ?2 AND events.kind = 'issue.done_means'
                   AND line.value ->> 'id' = ?1)",
        [id, issue.id],
        |r| r.get(0),
    )?;
    if free {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "{} has no line number {id}.",
        issue.name
    )))
}

/// Refuses a proof with a file or an author that isn't there.
fn proof_is_there(conn: &Connection, issue: &Found, met: &Met) -> Result<(), CoreError> {
    let refuse = |why: &str| {
        Err(CoreError::Invalid(format!(
            "The proof of a line on {} names {why}.",
            issue.name
        )))
    };
    if met.attachment.is_some() || met.version.is_some() {
        let there: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM attachment_versions
                 JOIN attachments ON attachments.id = attachment_id
                 WHERE attachment_id = ?1 AND version = ?2 AND issue_id = ?3)",
            params![met.attachment, met.version, issue.id],
            |r| r.get(0),
        )?;
        if !there {
            return refuse("a file that isn't on it");
        }
    }
    let known = match met.by.as_deref() {
        None | Some("owner" | "system") => true,
        Some(by) => conn
            .query_row("SELECT 1 FROM crew WHERE 'crew:' || id = ?1", [by], |_| {
                Ok(())
            })
            .optional()?
            .is_some(),
    };
    if known {
        Ok(())
    } else {
        refuse("somebody who isn't known here")
    }
}

/// Writes the lines, and gives the new ones their numbers.
fn save(tx: &Tx, issue: i64, before: &[Stored], after: &mut [Stored]) -> Result<(), CoreError> {
    for line in before {
        if !after.iter().any(|kept| kept.id == line.id) {
            tx.conn
                .execute("DELETE FROM done_means WHERE id = ?1", [line.id])?;
        }
    }
    for (place, line) in (0_i64..).zip(after) {
        let met = line.met.as_ref();
        let there = before.iter().any(|there| there.id == line.id);
        let values = params![
            (line.id > 0).then_some(line.id),
            issue,
            place,
            line.text,
            met.map(|met| met.at),
            met.and_then(|met| met.proof.as_ref()),
            met.and_then(|met| met.attachment),
            met.and_then(|met| met.version),
            met.and_then(|met| met.by.as_ref()),
        ];
        if there {
            tx.conn.execute(
                "UPDATE done_means SET position = ?3, text = ?4, met_at = ?5, proof = ?6,
                     attachment_id = ?7, attachment_version = ?8, author = ?9
                 WHERE id = ?1 AND issue_id = ?2",
                values,
            )?;
        } else {
            tx.conn.execute(
                "INSERT INTO done_means(id, issue_id, position, text, met_at, proof,
                     attachment_id, attachment_version, author)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                values,
            )?;
            line.id = tx.conn.last_insert_rowid();
        }
    }
    Ok(())
}

/// The words of the lines that one side of an event says something about.
pub(crate) fn words_of(side: &Value) -> Option<String> {
    let lines = side.as_array()?.iter().filter_map(Value::as_object);
    let texts: Vec<&str> = lines
        .filter_map(|line: &Map<String, Value>| line.get("text")?.as_str())
        .collect();
    (!texts.is_empty()).then(|| texts.join("\n"))
}
