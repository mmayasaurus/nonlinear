//! What an issue was made of: the design on a canvas with the version that it had then, and the way
//! back to it. The version isn't written down a second time. It is what the design was at the last
//! change before the event that made the issue.
use nonlinear_wire::{CanvasPiece, Change, Edit, Field, What};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use super::{get, screens, thing, undo};
use crate::edit::{Purpose, edit_in};
use crate::{Actor, CoreError, Ctx, Store, Tx};

/// A design that an issue is about.
pub(crate) struct Design {
    pub thing: u32,
    pub name: String,
    /// What the issue was made of. Nothing for a drawing, and for a design that was only linked.
    pub version: Option<u32>,
    /// What the canvas shows by now. Nothing for a drawing, and once the design was removed.
    pub now: Option<u32>,
    pub gone: bool,
}

/// Shows the canvas on the issue, as the owner’s own link does. Nothing for a canvas that belongs to
/// that issue already. What was removed since can’t be linked by itself, so then it is the whole canvas.
pub(crate) fn link(
    tx: &Tx,
    canvas: i64,
    on: Option<u32>,
    issue: &crate::issues::Found,
) -> Result<(), CoreError> {
    if get(tx.conn, tx.ctx.actor, canvas)?.issue == Some(issue.id) {
        return Ok(());
    }
    let mut there = None;
    if let Some(n) = on
        && thing(tx.conn, canvas, &format!("#{n}"))?.is_some_and(|item| !item.gone)
    {
        there = Some(n);
    }
    let link = json!({"to": {"issue": issue.name}, "thing": there});
    let change = Change {
        field: Field::Links,
        from: Value::Null,
        to: json!({"add": [link]}),
    };
    let what = What::Canvas(canvas);
    edit_in(
        tx,
        &[Edit {
            what,
            changes: vec![change],
        }],
        Purpose::Change,
    )
}

/// The owner saw this version in the preview. Nothing is made of another one.
pub(crate) fn is_still(tx: &Tx, canvas: i64, design: u32, version: u32) -> Result<(), CoreError> {
    get(tx.conn, tx.ctx.actor, canvas)?;
    let item = screens::is_there(tx.conn, canvas, &format!("#{design}"))?;
    match screens::html_of(&item) {
        Some((_, now)) if now == version => Ok(()),
        Some((_, now)) => Err(CoreError::Invalid(format!(
            "This design changed. It’s at version {now} now, and you were looking at version \
             {version}. Close this, look at the design and try again."
        ))),
        None => Err(screens::no_html(design)),
    }
}

/// The designs on this canvas that the issue is about: what it was made of first. A canvas that belongs
/// to the issue has no link to it, so what names the issue counts too.
pub(crate) fn designs(
    conn: &Connection,
    canvas: i64,
    issue: i64,
) -> Result<Vec<Design>, CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT thing,(SELECT max(id) FROM events WHERE issue_id=?2 AND kind IN ('canvas.issue','canvas.filed')
             AND after ->> 'canvas'=?1 AND after ->> 'thing'=l.thing AND after ->> 'there' IS NOT 0) AS made
         FROM (SELECT thing FROM canvas_links WHERE canvas_id=?1 AND to_kind='issue' AND to_ref=?2 AND thing>0
             UNION SELECT n FROM canvas_things WHERE canvas_id=?1 AND made_issue=?2) l
         ORDER BY made IS NULL,thing",
    )?;
    let mut rows = statement.query([canvas, issue])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        let (n, made): (u32, Option<i64>) = (row.get(0)?, row.get(1)?);
        let Some(item) = thing(conn, canvas, &format!("#{n}"))? else {
            continue;
        };
        let (name, gone) = (item.name.clone(), item.gone);
        let now = screens::html_of(&item)
            .filter(|_| !gone)
            .map(|(_, version)| version);
        let version = match made {
            Some(event) => version_before(conn, canvas, item, event)?,
            None => None,
        };
        all.push(Design {
            thing: n,
            name,
            version,
            now,
            gone,
        });
    }
    Ok(all)
}

/// The same for the card on the issue.
pub(super) fn shown(
    conn: &Connection,
    canvas: i64,
    issue: i64,
) -> Result<Vec<nonlinear_wire::IssueDesign>, CoreError> {
    designs(conn, canvas, issue)?
        .into_iter()
        .map(|one| {
            let notes = open_notes(conn, canvas, Some(one.thing))?;
            Ok(nonlinear_wire::IssueDesign {
                thing: one.thing,
                name: one.name,
                version: one.version,
                now: one.now,
                gone: one.gone,
                notes: u32::try_from(notes).unwrap_or(u32::MAX),
            })
        })
        .collect()
}

fn version_before(
    conn: &Connection,
    canvas: i64,
    item: nonlinear_wire::CanvasThing,
    event: i64,
) -> Result<Option<u32>, CoreError> {
    let change: Option<i64> = conn
        .prepare_cached("SELECT max(n) FROM canvas_changes WHERE canvas_id=?1 AND event<?2")?
        .query_row(params![canvas, event], |r| r.get(0))
        .optional()?
        .flatten();
    let then = undo::thing_at(conn, canvas, item, change.unwrap_or(0))?;
    Ok(screens::html_of(&then).map(|(_, version)| version))
}

/// How many open notes are on a design, or on all of the canvas.
pub(crate) fn open_notes(
    conn: &Connection,
    canvas: i64,
    on: Option<u32>,
) -> Result<usize, CoreError> {
    let count: i64 = conn
        .prepare_cached(
            "SELECT count(*) FROM notes n WHERE pin_kind='canvas' AND pin_ref=?1 AND trashed_at IS NULL
             AND state<>'settled' AND (?2 IS NULL OR EXISTS(
                 SELECT 1 FROM json_each(n.pin,'$.canvas.spot.on') WHERE value ->> 'thing'=?2))",
        )?
        .query_row(params![canvas, on], |r| r.get(0))?;
    Ok(usize::try_from(count).unwrap_or_default())
}

/// Which canvas a note is on, and what it is about first.
pub(crate) fn of_note(
    conn: &Connection,
    actor: Actor,
    note: i64,
) -> Result<Option<(i64, Option<u32>)>, CoreError> {
    let crate::notes::Place::Canvas(canvas) = crate::notes::place_of(conn, actor, note)? else {
        return Ok(None);
    };
    let on: Option<u32> = conn
        .prepare_cached("SELECT pin ->> '$.canvas.spot.on[0].thing' FROM notes WHERE id=?1")?
        .query_row([note], |r| r.get(0))?;
    Ok(Some((canvas.row.id, on)))
}

/// Which row names the issue: `notes` or `canvas_things`.
fn name_it(tx: &Tx, about: &Value, from: Option<i64>, to: Option<i64>) -> Result<(), CoreError> {
    let changed = match about["note"].as_i64() {
        Some(note) => tx.conn.execute(
            "UPDATE notes SET made_issue=?1 WHERE id=?2 AND (?3 IS NULL OR made_issue=?3)",
            params![to, note, from],
        )?,
        None => tx.conn.execute(
            "UPDATE canvas_things SET made_issue=?1 WHERE canvas_id=?2 AND n=?4
             AND (?3 IS NULL OR made_issue=?3)",
            params![to, about["canvas"].as_i64(), from, about["thing"].as_i64()],
        )?,
    };
    if changed == 0 {
        return Err(CoreError::Invalid(
            "This belongs to another issue by now. Open the canvas to see which.".into(),
        ));
    }
    Ok(())
}

/// The issue that it belongs to already, for the owner.
fn issue_now(conn: &Connection, about: &Value) -> Result<Option<String>, CoreError> {
    let made: Option<i64> = match about["note"].as_i64() {
        Some(note) => conn
            .prepare_cached("SELECT made_issue FROM notes WHERE id=?1")?
            .query_row([note], |r| r.get(0))?,
        None => conn
            .prepare_cached("SELECT made_issue FROM canvas_things WHERE canvas_id=?1 AND n=?2")?
            .query_row(
                params![about["canvas"].as_i64(), about["thing"].as_i64()],
                |r| r.get(0),
            )
            .optional()?
            .flatten(),
    };
    crate::access::visible_issue_id(conn, Actor::Owner, made)
}

fn filed(tx: &Tx, about: &Value, issue: i64, there: bool) -> Result<(), CoreError> {
    let side = |there: bool| {
        let mut side = about.clone();
        side["there"] = json!(there);
        side
    };
    tx.event("canvas.filed", Some(issue), side(!there), side(there))
}

/// The comment and the link go back by themselves. This is what the note or the design says.
pub(crate) fn take_back(tx: &Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let issue = event.issue.ok_or_else(super::missing)?;
    let there = event.before["there"] == true;
    if there && let Some(other) = issue_now(tx.conn, &event.before)? {
        return Err(CoreError::Invalid(format!(
            "This belongs to {other} by now. Open the canvas to see it."
        )));
    }
    let (from, to) = if there {
        (None, Some(issue))
    } else {
        (Some(issue), None)
    };
    name_it(tx, &event.before, from, to)?;
    let mut about = event.before.clone();
    if let Some(about) = about.as_object_mut() {
        about.remove("there");
    }
    filed(tx, &about, issue, there)?;
    Ok(if there {
        "Put it back on the issue.".into()
    } else {
        "Took it off the issue.".into()
    })
}

impl Store {
    /// Puts a note or a design on an issue that is there already, instead of filing another one: the
    /// words as a comment, and the link both ways. All of it goes back in one step.
    pub fn add_to_issue(
        &self,
        ctx: &Ctx,
        what: &CanvasPiece,
        issue: &str,
        words: &str,
    ) -> Result<Vec<i64>, CoreError> {
        self.write(ctx, "add_to_issue", &(what, issue, words), |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden(
                    "Only the owner can add a note or a design to an issue.".into(),
                ));
            }
            let since = crate::store::newest_event(tx.conn)?;
            let (canvas, on, about) = match *what {
                CanvasPiece::Note(note) => {
                    let Some((canvas, on)) = of_note(tx.conn, ctx.actor, note)? else {
                        return Err(super::missing());
                    };
                    (canvas, on, json!({"canvas": canvas, "note": note}))
                }
                CanvasPiece::Design {
                    canvas,
                    thing: n,
                    version,
                } => {
                    match version {
                        Some(version) => is_still(tx, canvas, n, version)?,
                        None => drop(screens::is_there(tx.conn, canvas, &format!("#{n}"))?),
                    }
                    (canvas, Some(n), json!({"canvas": canvas, "thing": n}))
                }
            };
            let outside = get(tx.conn, ctx.actor, canvas)?.row.outside;
            let found = crate::issues::find_issue(tx.conn, issue)?;
            if let Some(there) = issue_now(tx.conn, &about)? {
                return Err(CoreError::Invalid(format!(
                    "This belongs to {there} already. Open that issue to go on with it."
                )));
            }
            name_it(tx, &about, None, Some(found.id))?;
            filed(tx, &about, found.id, true)?;
            if !words.trim().is_empty() {
                crate::issues::add_comment(tx, found.id, "comment", words, None)?;
            }
            // Words of somebody outside stay marked, wherever they go.
            if outside {
                crate::edit_one::set_outside(tx, found.id, true, &[])?;
            }
            link(tx, canvas, on, &found)?;
            crate::undo_rules::events_of_step(tx.conn, since)
        })
    }
}
