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
    change_link(tx, canvas, "add", &issue.name, there)
}

/// What the window showed is what is filed: the design that is picked, in the version that is there. Its
/// files were made of that one. Only a drawing has no version, and what was removed since it was picked:
/// the decision still counts then.
pub(crate) fn is_still(
    tx: &Tx,
    canvas: i64,
    design: u32,
    version: Option<u32>,
) -> Result<(), CoreError> {
    let picked = get(tx.conn, tx.ctx.actor, canvas)?.row.picked;
    let item = thing(tx.conn, canvas, &format!("#{design}"))?.filter(|item| !item.gone);
    if picked.is_none_or(|pick| pick.thing != design) {
        return Err(CoreError::Invalid(
            "The picked design changed while this was open. Close this, look at the canvas and try \
             again."
                .into(),
        ));
    }
    let now = item.as_ref().and_then(screens::html_of).map(|(_, now)| now);
    if now == version {
        return Ok(());
    }
    let Some(now) = now else {
        screens::is_there(tx.conn, canvas, &format!("#{design}"))?;
        return Err(screens::no_html(design));
    };
    let seen = match version {
        Some(version) => format!(", and you were looking at version {version}"),
        None => String::new(),
    };
    Err(CoreError::Invalid(format!(
        "This design changed. It’s at version {now} now{seen}. Close this, look at the design and try \
         again."
    )))
}

/// A note or a design that an issue was made of, or that was added to it. What was taken back is none.
struct Filing {
    canvas: i64,
    thing: Option<u32>,
    note: Option<i64>,
}

fn filings(conn: &Connection, issue: i64) -> Result<Vec<Filing>, CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT canvas,thing,note FROM (
             SELECT after ->> 'canvas' AS canvas,after ->> 'thing' AS thing,after ->> 'note' AS note,
                 after ->> 'there' AS there,max(id) FROM events
             WHERE issue_id=?1 AND kind IN ('canvas.issue','canvas.filed','note.issue') GROUP BY 1,2,3)
         WHERE canvas IS NOT NULL AND there IS NOT 0 ORDER BY note,thing",
    )?;
    let all = statement.query_map([issue], |r| {
        Ok(Filing {
            canvas: r.get(0)?,
            thing: r.get(1)?,
            note: r.get(2)?,
        })
    })?;
    Ok(all.collect::<Result<_, _>>()?)
}

impl Filing {
    fn about(&self) -> Value {
        match self.note {
            Some(note) => json!({"canvas": self.canvas, "note": note}),
            None => json!({"canvas": self.canvas, "thing": self.thing}),
        }
    }
}

/// Whether anything on this canvas was put into the issue.
pub(crate) fn has_filings(conn: &Connection, canvas: i64, issue: i64) -> Result<bool, CoreError> {
    Ok(filings(conn, issue)?.iter().any(|one| one.canvas == canvas))
}

/// What another issue has by now: which note, if it is one, what it is on, and the name of that issue
/// for whoever may see it.
pub(crate) type Elsewhere = (Option<i64>, Option<u32>, Option<String>);

/// What this issue was made of and another one has now. That one came while this one was in the trash,
/// and this one came back all the same.
pub(crate) fn elsewhere(
    conn: &Connection,
    actor: Actor,
    canvas: i64,
    issue: i64,
) -> Result<Vec<Elsewhere>, CoreError> {
    let mut all = Vec::new();
    for one in filings(conn, issue)? {
        if one.canvas != canvas {
            continue;
        }
        let about = one.about();
        let Some(now) = made_issue(conn, &about)?.filter(|now| *now != issue) else {
            continue;
        };
        if issue_now(conn, &about)?.is_none() {
            continue;
        }
        let on = match one.note {
            Some(note) => first_on(conn, note)?,
            None => one.thing,
        };
        let name = crate::access::visible_issue_id(conn, actor, Some(now))?;
        all.push((one.note, on, name));
    }
    Ok(all)
}

/// The issue is back from the trash. What it was made of is its own again, unless another issue that
/// is there has it by now.
pub(crate) fn comes_back(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    for one in filings(tx.conn, issue)? {
        let about = one.about();
        if issue_now(tx.conn, &about)?.is_none() {
            set_issue(tx, &about, None, Some(issue))?;
        }
    }
    Ok(())
}

/// Whether anything else that is on the issue needs this link. `except`: the events that are being
/// taken back.
fn is_needed(
    conn: &Connection,
    canvas: i64,
    issue: i64,
    on: Option<u32>,
    except: &str,
) -> Result<bool, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT EXISTS(SELECT 1 FROM (
                 SELECT n AS thing,NULL AS note FROM canvas_things WHERE canvas_id=?1 AND made_issue=?2
                 UNION ALL SELECT pin ->> '$.canvas.spot.on[0].thing',id FROM notes
                     WHERE pin_kind='canvas' AND pin_ref=?1 AND made_issue=?2) l
             WHERE (l.thing IS ?3 OR (?3 IS NULL AND EXISTS(
                     SELECT 1 FROM canvas_things WHERE canvas_id=?1 AND n=l.thing AND gone)))
                 AND NOT EXISTS(SELECT 1 FROM json_each(?4) its JOIN events e ON e.id=its.value
                     WHERE e.issue_id=?2 AND e.kind IN ('canvas.filed','canvas.issue','note.issue')
                     AND e.after ->> 'note' IS l.note
                     AND (l.note IS NOT NULL OR e.after ->> 'thing'=l.thing)))",
        )?
        .query_row(params![canvas, issue, on, except], |r| r.get(0))?)
}

/// Leaves out of a change that is taken back what something else on the issue still needs. That one may
/// have found the link already there, so nothing in its own step says so.
pub(crate) fn keep_needed(
    conn: &Connection,
    back: &mut Edit,
    except: &[i64],
) -> Result<(), CoreError> {
    let What::Canvas(canvas) = back.what else {
        return Ok(());
    };
    let except = json!(except).to_string();
    for change in &mut back.changes {
        if change.field != Field::Links {
            continue;
        }
        let Some(links) = change.to["remove"].as_array_mut() else {
            continue;
        };
        let mut go = Vec::new();
        for link in links.drain(..) {
            let its: nonlinear_wire::CanvasLink = serde_json::from_value(link.clone())?;
            if let nonlinear_wire::LinkedTo::Issue(name) = &its.to {
                let issue = crate::issues::known_issue(conn, name)?.0.id;
                if is_needed(conn, canvas, issue, its.thing, &except)? {
                    continue;
                }
            }
            go.push(link);
        }
        *links = go;
    }
    Ok(())
}

/// Whether the owner made this link by hand, and it still counts.
fn is_by_hand(
    conn: &Connection,
    canvas: i64,
    issue: i64,
    on: Option<u32>,
) -> Result<bool, CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT e.id,added.value ->> '$.to.issue' FROM events e, json_each(e.after,'$.fields.links.add') added
         WHERE e.kind='canvas.link' AND e.after ->> 'canvas'=?1 AND added.value ->> 'thing' IS ?2
             AND added.value ->> '$.to.issue' IS NOT NULL ORDER BY e.id DESC",
    )?;
    let mut rows = statement.query(params![canvas, on])?;
    while let Some(row) = rows.next()? {
        let (event, name): (i64, String) = (row.get(0)?, row.get(1)?);
        if crate::issues::known_issue(conn, &name)?.0.id != issue {
            continue;
        }
        let Some(first) = crate::undo_rules::original_step(conn, event)? else {
            return Ok(false);
        };
        let op: Option<String> =
            conn.query_row("SELECT op FROM events WHERE id=?1", [first], |r| r.get(0))?;
        let by_itself = matches!(op.as_deref(), Some("add_to_issue" | "create_issue"));
        return Ok(!by_itself
            && crate::undo_rules::last_about(conn, first, i64::MAX, None)?
                .is_some_and(|(_, holds)| holds));
    }
    Ok(false)
}

/// Takes the link off again, once nothing needs it and nobody made it by hand.
fn let_link_go(
    tx: &Tx,
    canvas: i64,
    on: Option<u32>,
    issue: i64,
    except: &[i64],
) -> Result<(), CoreError> {
    let is_linked = tx
        .conn
        .prepare_cached(
            "SELECT 1 FROM canvas_links WHERE canvas_id=?1 AND to_kind='issue' AND to_ref=?2 AND thing=?3",
        )?
        .exists(params![canvas, issue, on.unwrap_or(0)])?;
    if !is_linked
        || is_needed(tx.conn, canvas, issue, on, &json!(except).to_string())?
        || is_by_hand(tx.conn, canvas, issue, on)?
    {
        return Ok(());
    }
    let name = crate::issues::issue_name(tx.conn, issue)?;
    change_link(tx, canvas, "remove", &name, on)
}

/// `how`: `add` or `remove`.
fn change_link(
    tx: &Tx,
    canvas: i64,
    how: &str,
    issue: &str,
    on: Option<u32>,
) -> Result<(), CoreError> {
    let change = Change {
        field: Field::Links,
        from: Value::Null,
        to: json!({how: [{"to": {"issue": issue}, "thing": on}]}),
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
        // Taken back and done again it is still what it was made of the first time.
        let made = match made {
            Some(event) => crate::undo_rules::original_step(conn, event)?,
            None => None,
        };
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
            let notes = open_notes(conn, canvas, Some(one.thing), None)?;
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

/// How many open notes are on a design, or on all of the canvas. `of`: only those that belong to this
/// issue. The others aren’t a part of its work.
pub(crate) fn open_notes(
    conn: &Connection,
    canvas: i64,
    on: Option<u32>,
    of: Option<i64>,
) -> Result<usize, CoreError> {
    let count: i64 = conn
        .prepare_cached(
            "SELECT count(*) FROM notes n WHERE pin_kind='canvas' AND pin_ref=?1 AND trashed_at IS NULL
             AND state<>'settled' AND (?3 IS NULL OR made_issue=?3) AND (?2 IS NULL OR EXISTS(
                 SELECT 1 FROM json_each(n.pin,'$.canvas.spot.on') WHERE value ->> 'thing'=?2))",
        )?
        .query_row(params![canvas, on, of], |r| r.get(0))?;
    Ok(usize::try_from(count).unwrap_or_default())
}

pub(crate) fn is_on(tx: &Tx, note: i64, canvas: i64) -> Result<(), CoreError> {
    if of_note(tx.conn, tx.ctx.actor, note)?.is_some_and(|(on, _)| on == canvas) {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "Note {note} isn’t on this canvas. Close this and try again."
    )))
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
    Ok(Some((canvas.row.id, first_on(conn, note)?)))
}

/// What a note is about first.
fn first_on(conn: &Connection, note: i64) -> Result<Option<u32>, CoreError> {
    Ok(conn
        .prepare_cached("SELECT pin ->> '$.canvas.spot.on[0].thing' FROM notes WHERE id=?1")?
        .query_row([note], |r| r.get(0))
        .optional()?
        .flatten())
}

/// Writes the issue into `notes` or `canvas_things`, and says whether it did. `from`: only if it still
/// names that one.
fn set_issue(
    tx: &Tx,
    about: &Value,
    from: Option<i64>,
    to: Option<i64>,
) -> Result<bool, CoreError> {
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
    Ok(changed > 0)
}

fn name_it(tx: &Tx, about: &Value, from: Option<i64>, to: Option<i64>) -> Result<(), CoreError> {
    if set_issue(tx, about, from, to)? {
        return Ok(());
    }
    Err(CoreError::Invalid(
        "This belongs to another issue by now. Open the canvas to see which.".into(),
    ))
}

/// The issue that it was put into last, wherever that is now.
fn made_issue(conn: &Connection, about: &Value) -> Result<Option<i64>, CoreError> {
    let made = match about["note"].as_i64() {
        Some(note) => conn
            .prepare_cached("SELECT made_issue FROM notes WHERE id=?1")?
            .query_row([note], |r| r.get(0))
            .optional()?,
        None => conn
            .prepare_cached("SELECT made_issue FROM canvas_things WHERE canvas_id=?1 AND n=?2")?
            .query_row(
                params![about["canvas"].as_i64(), about["thing"].as_i64()],
                |r| r.get(0),
            )
            .optional()?,
    };
    Ok(made.flatten())
}

/// The issue that it belongs to already, for the owner.
fn issue_now(conn: &Connection, about: &Value) -> Result<Option<String>, CoreError> {
    crate::access::visible_issue_id(conn, Actor::Owner, made_issue(conn, about)?)
}

fn filed(tx: &Tx, about: &Value, issue: i64, there: bool) -> Result<(), CoreError> {
    let side = |there: bool| {
        let mut side = about.clone();
        side["there"] = json!(there);
        side
    };
    tx.event("canvas.filed", Some(issue), side(!there), side(there))
}

/// The comment goes back by itself. This is what the note or the design says, and the link as far as no
/// event of this step stands for it. `step`: all that is taken back together.
pub(crate) fn take_back(
    tx: &Tx,
    event: &crate::undo::Event,
    step: &[i64],
) -> Result<String, CoreError> {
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
    if let Some(canvas) = about["canvas"].as_i64() {
        let on = match about["note"].as_i64() {
            Some(note) => first_on(tx.conn, note)?,
            None => about["thing"].as_u64().and_then(|n| u32::try_from(n).ok()),
        };
        if !there {
            let_link_go(tx, canvas, on, issue, step)?;
        } else if about["along"] != true && !has_link(tx.conn, step)? {
            // The step found the link already there, and that one can be gone since.
            let name = crate::issues::issue_name(tx.conn, issue)?;
            link(
                tx,
                canvas,
                on,
                &crate::issues::known_issue(tx.conn, &name)?.0,
            )?;
        }
    }
    Ok(if there {
        "Put it back on the issue.".into()
    } else {
        "Took it off the issue.".into()
    })
}

fn has_link(conn: &Connection, step: &[i64]) -> Result<bool, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT 1 FROM json_each(?1) its JOIN events e ON e.id=its.value WHERE e.kind='canvas.link'",
        )?
        .exists([json!(step).to_string()])?)
}

impl Store {
    /// Puts a note or a design on an issue that is there already, instead of filing another one: the
    /// words as a comment, and the link both ways. The `notes` that went into those words belong to the
    /// issue too. All of it goes back in one step.
    pub fn add_to_issue(
        &self,
        ctx: &Ctx,
        what: &CanvasPiece,
        issue: &str,
        words: &str,
        notes: &[i64],
    ) -> Result<Vec<i64>, CoreError> {
        self.write(ctx, "add_to_issue", &(what, issue, words, notes), |tx| {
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
                    is_still(tx, canvas, n, version)?;
                    (canvas, Some(n), json!({"canvas": canvas, "thing": n}))
                }
            };
            let outside = get(tx.conn, ctx.actor, canvas)?.row.outside;
            let found = crate::issues::find_issue(tx.conn, issue)?;
            let mut all = vec![about];
            for note in notes {
                is_on(tx, *note, canvas)?;
                all.push(json!({"canvas": canvas, "note": note, "along": true}));
            }
            for about in all {
                if let Some(there) = issue_now(tx.conn, &about)? {
                    let what = match about["note"].as_i64() {
                        Some(note) if about["along"] == true => format!("Note {note}"),
                        _ => "This".into(),
                    };
                    return Err(CoreError::Invalid(format!(
                        "{what} belongs to {there} already. Open that issue to go on with it."
                    )));
                }
                name_it(tx, &about, None, Some(found.id))?;
                filed(tx, &about, found.id, true)?;
            }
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
