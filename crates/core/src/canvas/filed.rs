//! What an issue was made of: the design on a canvas with the version that it had then, and the way
//! back to it. The version isn't written down a second time. It is the one of the pick that counted when
//! the issue was made.
use nonlinear_wire::{
    CanvasLink, CanvasPick, CanvasPiece, Change, Edit, Field, LinkedTo, PickedAs, What,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use super::{get, screens, thing};
use crate::edit::{Purpose, edit_in};
use crate::{Actor, CoreError, Ctx, Store, Tx};

/// A design that an issue is about.
pub(crate) struct Design {
    pub thing: u32,
    pub name: String,
    /// The issue was made of it. Otherwise it was only linked.
    pub made: bool,
    /// What the owner had picked then.
    pub pick: Option<CanvasPick>,
    /// Of that pick. Nothing for a drawing, for a pick from before versions were kept, and for a link.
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

/// What the owner picked is what is filed, as the pick keeps it, whatever the canvas shows by now. The
/// window says what it showed, because its files are of that. A pick from before this was kept says
/// nothing.
pub(crate) fn is_still(
    tx: &Tx,
    canvas: i64,
    design: u32,
    seen: Option<&PickedAs>,
) -> Result<(), CoreError> {
    let picked = get(tx.conn, tx.ctx.actor, canvas)?.row.picked;
    let Some(pick) = picked.filter(|pick| pick.thing == design) else {
        return Err(CoreError::Invalid(
            "You picked a different design while this was open. Close this window, review the design \
             and try again."
                .into(),
        ));
    };
    let now = pick.kept.as_ref();
    let is_same = match (seen, now) {
        (Some(seen), Some(now)) => seen.is_same(now),
        (None, None) => true,
        _ => false,
    };
    if is_same {
        return Ok(());
    }
    let version = |kept: Option<&PickedAs>| kept.and_then(|kept| kept.version);
    Err(CoreError::Invalid(match (version(seen), version(now)) {
        (Some(version), Some(now)) if version == now => format!(
            "You picked version {version} again with a different size, mode or look. Close this window, \
             review the design and try again."
        ),
        (Some(version), Some(now)) => format!(
            "Your pick changed from version {version} to version {now}. Close this window, review the \
             design and try again."
        ),
        (None, Some(now)) => format!(
            "You picked version {now} of this design. Close this window, review the design and try again."
        ),
        (Some(_), None) => {
            "This pick doesn’t say which version it was. Pick this version and try again.".into()
        }
        (None, None) => {
            "You picked this design again while this was open. Close this window, review the design \
             and try again."
                .into()
        }
    }))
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

/// An issue came or went. What it was made of belongs to one issue that is there, if there is any: to
/// the one that has it now, or else to the last one that had it. So nobody files it once more while an
/// older issue still is about it.
pub(crate) fn settle(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    for one in filings(tx.conn, issue)? {
        settle_one(tx, &one.about())?;
    }
    Ok(())
}

/// The same for all issues of a team. They come and go with it.
pub(crate) fn settle_team(tx: &Tx, team: i64) -> Result<(), CoreError> {
    let mut statement = tx.conn.prepare(
        "SELECT DISTINCT i.id FROM issues i JOIN events e ON e.issue_id=i.id
         WHERE i.team_id=?1 AND e.kind IN ('canvas.issue','canvas.filed','note.issue')",
    )?;
    let all: Vec<i64> = statement
        .query_map([team], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    for issue in all {
        settle(tx, issue)?;
    }
    Ok(())
}

fn settle_one(tx: &Tx, about: &Value) -> Result<(), CoreError> {
    if issue_now(tx.conn, about)?.is_some() {
        return Ok(());
    }
    let mut statement = tx.conn.prepare_cached(
        "SELECT issue_id FROM (
             SELECT issue_id,after ->> 'there' AS there,max(id) AS last FROM events
             WHERE kind IN ('canvas.issue','canvas.filed','note.issue') AND after ->> 'canvas'=?1
                 AND after ->> 'note' IS ?2 AND (?2 IS NOT NULL OR after ->> 'thing'=?3)
             GROUP BY issue_id)
         WHERE there IS NOT 0 ORDER BY last DESC",
    )?;
    let all: Vec<i64> = statement
        .query_map(
            params![
                about["canvas"].as_i64(),
                about["note"].as_i64(),
                about["thing"].as_i64()
            ],
            |r| r.get(0),
        )?
        .collect::<Result<_, _>>()?;
    for issue in all {
        if crate::access::visible_issue_id(tx.conn, Actor::Owner, Some(issue))?.is_some() {
            set_issue(tx, about, None, Some(issue))?;
            break;
        }
    }
    Ok(())
}

/// Where the link of a note leads that was put on this issue: to the one that came in the same step, or else
/// to what the note was on then, because that link was there already. The note can have been moved since.
/// `None`: to the whole canvas.
fn linked_on(conn: &Connection, issue: i64, note: i64) -> Result<Option<u32>, CoreError> {
    let filing: Option<(i64, i64, i64)> = conn
        .prepare_cached(
            "SELECT id,at,step FROM events WHERE issue_id=?1 AND kind IN ('canvas.filed','note.issue')
                 AND after ->> 'note'=?2 AND after ->> 'there' IS NOT 0 ORDER BY id DESC LIMIT 1",
        )?
        .query_row([issue, note], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .optional()?;
    let Some((filing, at, step)) = filing else {
        return first_on(conn, note);
    };
    let came: Option<Option<u32>> = conn
        .prepare_cached(
            "SELECT added.value ->> 'thing' FROM events e, json_each(e.after,'$.fields.links.add') added
             WHERE e.at=?1 AND e.step=?2 AND e.kind='canvas.link' LIMIT 1",
        )?
        .query_row([at, step], |r| r.get(0))
        .optional()?;
    if let Some(on) = came {
        return Ok(on);
    }
    let was: Option<Option<u32>> = conn
        .prepare_cached(
            "SELECT before ->> '$.spot.on[0].thing' FROM events
             WHERE id>?1 AND kind='note.pin' AND after ->> 'note'=?2 ORDER BY id LIMIT 1",
        )?
        .query_row([filing, note], |r| r.get(0))
        .optional()?;
    match was {
        Some(on) => Ok(on),
        None => first_on(conn, note),
    }
}

/// What was removed can’t be linked by itself, so then the link is to the whole canvas.
fn is_gone(conn: &Connection, canvas: i64, place: Option<u32>) -> Result<bool, CoreError> {
    Ok(conn
        .prepare_cached("SELECT 1 FROM canvas_things WHERE canvas_id=?1 AND n=?2 AND gone")?
        .exists(params![canvas, place])?)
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
    let mut statement = conn.prepare_cached(
        "SELECT l.thing,l.note FROM (
             SELECT n AS thing,NULL AS note FROM canvas_things WHERE canvas_id=?1 AND made_issue=?2
             UNION ALL SELECT NULL,id FROM notes
                 WHERE pin_kind='canvas' AND pin_ref=?1 AND made_issue=?2) l
         WHERE NOT EXISTS(SELECT 1 FROM json_each(?3) its JOIN events e ON e.id=its.value
             WHERE e.issue_id=?2 AND e.kind IN ('canvas.filed','canvas.issue','note.issue')
             AND e.after ->> 'note' IS l.note
             AND (l.note IS NOT NULL OR e.after ->> 'thing'=l.thing))",
    )?;
    let filed: Vec<(Option<u32>, Option<i64>)> = statement
        .query_map(params![canvas, issue, except], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?
        .collect::<Result<_, _>>()?;
    for (thing, note) in filed {
        let place = match note {
            Some(note) => linked_on(conn, issue, note)?,
            None => thing,
        };
        if place == on || (on.is_none() && is_gone(conn, canvas, place)?) {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Leaves out of a change that is taken back what something else on the issue still needs. That one may
/// have found the link already there, so nothing in its own step says so. The same for a link that the
/// owner took off and made again by hand since: that one is theirs.
pub(crate) fn keep_needed(
    conn: &Connection,
    back: &mut Edit,
    except: &[i64],
) -> Result<(), CoreError> {
    let What::Canvas(canvas) = back.what else {
        return Ok(());
    };
    let taken = json!(except).to_string();
    for change in &mut back.changes {
        if change.field != Field::Links {
            continue;
        }
        let Some(links) = change.to["remove"].as_array_mut() else {
            continue;
        };
        let mut go = Vec::new();
        for link in links.drain(..) {
            let its: CanvasLink = serde_json::from_value(link.clone())?;
            if let LinkedTo::Issue(name) = &its.to {
                let issue = crate::issues::known_issue(conn, name)?.0.id;
                if is_needed(conn, canvas, issue, its.thing, &taken)? {
                    continue;
                }
            }
            if is_by_hand(conn, canvas, &its, except)? {
                continue;
            }
            go.push(link);
        }
        *links = go;
    }
    Ok(())
}

/// Whether the owner made this link by hand, and it still counts. `taken`: the events that are being taken
/// back. A link that was made with one of them goes with it.
fn is_by_hand(
    conn: &Connection,
    canvas: i64,
    link: &CanvasLink,
    taken: &[i64],
) -> Result<bool, CoreError> {
    let issue_of = |to: &LinkedTo| -> Result<Option<i64>, CoreError> {
        Ok(match to {
            LinkedTo::Issue(name) => Some(crate::issues::known_issue(conn, name)?.0.id),
            LinkedTo::Chat(_) => None,
        })
    };
    let issue = issue_of(&link.to)?;
    let mut statement = conn.prepare_cached(
        "SELECT e.id,added.value -> '$.to' FROM events e, json_each(e.after,'$.fields.links.add') added
         WHERE e.kind='canvas.link' AND e.after ->> 'canvas'=?1 AND added.value ->> 'thing' IS ?2
         ORDER BY e.id DESC",
    )?;
    let mut rows = statement.query(params![canvas, link.thing])?;
    while let Some(row) = rows.next()? {
        let (event, to): (i64, String) = (row.get(0)?, row.get(1)?);
        let to: LinkedTo = serde_json::from_str(&to)?;
        // An issue can have another ID since.
        if to != link.to && (issue.is_none() || issue_of(&to)? != issue) {
            continue;
        }
        let Some(first) = crate::undo_rules::original_step(conn, event)? else {
            return Ok(false);
        };
        for one in taken {
            if crate::undo_rules::original_step(conn, *one)? == Some(first) {
                return Ok(false);
            }
        }
        let op: Option<String> =
            conn.query_row("SELECT op FROM events WHERE id=?1", [first], |r| r.get(0))?;
        if matches!(op.as_deref(), Some("add_to_issue" | "create_issue")) {
            return Ok(false);
        }
        if crate::undo_rules::last_about(conn, first, i64::MAX, None)?
            .is_some_and(|(_, holds)| holds)
        {
            return Ok(true);
        }
        // Somebody took it off, and that was taken back. So it is the link from before.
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
    if !is_linked || is_needed(tx.conn, canvas, issue, on, &json!(except).to_string())? {
        return Ok(());
    }
    let name = crate::issues::issue_name(tx.conn, issue)?;
    let link = CanvasLink {
        to: LinkedTo::Issue(name.clone()),
        thing: on,
    };
    if is_by_hand(tx.conn, canvas, &link, except)? {
        return Ok(());
    }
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
/// to the issue has no link to it, so what names the issue counts too. The last event says whether the
/// issue still is made of it. Once that was undone, a link that stayed is a link like any other.
pub(crate) fn designs(
    conn: &Connection,
    canvas: i64,
    issue: i64,
) -> Result<Vec<Design>, CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT thing,(SELECT iif(after ->> 'there' IS NOT 0,id,NULL) FROM events
             WHERE issue_id=?2 AND kind IN ('canvas.issue','canvas.filed')
             AND after ->> 'canvas'=?1 AND after ->> 'thing'=l.thing ORDER BY id DESC LIMIT 1) AS made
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
        let first = match made {
            Some(event) => crate::undo_rules::original_step(conn, event)?,
            None => None,
        };
        let pick = match first {
            Some(event) => pick_before(conn, canvas, event)?.filter(|pick| pick.thing == n),
            None => None,
        };
        let version = pick.as_ref().and_then(|pick| pick.kept.as_ref()?.version);
        all.push(Design {
            thing: n,
            name: pick.as_ref().map_or(name, |pick| pick.name.clone()),
            made: made.is_some(),
            pick,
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
                kept: one.pick.and_then(|pick| pick.kept),
                now: one.now,
                gone: one.gone,
                notes: u32::try_from(notes).unwrap_or(u32::MAX),
            })
        })
        .collect()
}

/// What was picked on the canvas before this event.
fn pick_before(
    conn: &Connection,
    canvas: i64,
    event: i64,
) -> Result<Option<CanvasPick>, CoreError> {
    let pick: Option<Option<String>> = conn
        .prepare_cached(
            "SELECT after -> '$.fields.picked' FROM events WHERE kind='canvas.pick' AND id<?2
             AND after ->> 'canvas'=?1 ORDER BY id DESC LIMIT 1",
        )?
        .query_row([canvas, event], |r| r.get(0))
        .optional()?;
    Ok(match pick.flatten() {
        Some(pick) => serde_json::from_str(&pick)?,
        None => None,
    })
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

/// Whether a note can still say what "done" means: open, and on this design or on all of the canvas. The
/// owner chose it while it was, and that can have changed since. Where it is on the design doesn't
/// matter, and nobody can change its words. `design`: nothing if it goes along with another note.
pub(crate) fn still_counts(
    tx: &Tx,
    note: i64,
    canvas: i64,
    design: Option<u32>,
) -> Result<(), CoreError> {
    let found: Option<(bool, bool, bool)> = tx
        .conn
        .prepare_cached(
            "SELECT trashed_at IS NOT NULL,state='settled',
                 ?3 IS NULL OR NOT EXISTS(SELECT 1 FROM json_each(n.pin,'$.canvas.spot.on'))
                 OR EXISTS(SELECT 1 FROM json_each(n.pin,'$.canvas.spot.on') WHERE value ->> 'thing'=?3)
             FROM notes n WHERE id=?1 AND pin_kind='canvas' AND pin_ref=?2 AND emptied_at IS NULL",
        )?
        .query_row(params![note, canvas, design], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .optional()?;
    let why = match found {
        Some((false, false, true)) => return Ok(()),
        None => format!("Note {note} isn’t on this canvas. Close this and try again."),
        Some((true, ..)) => {
            format!("Note {note} is in Trash. Put it back or leave it out, then try again.")
        }
        Some((_, true, _)) => {
            format!("Note {note} was resolved. Reopen it or leave it out, then try again.")
        }
        Some(_) => format!(
            "Note {note} is on another design now. Move it back or leave it out, then try again."
        ),
    };
    Err(CoreError::Invalid(why))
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
/// A note that was emptied from the trash gets none: its filing still has its number.
fn set_issue(
    tx: &Tx,
    about: &Value,
    from: Option<i64>,
    to: Option<i64>,
) -> Result<bool, CoreError> {
    let changed = match about["note"].as_i64() {
        Some(note) => tx.conn.execute(
            "UPDATE notes SET made_issue=?1 WHERE id=?2 AND (?3 IS NULL OR made_issue=?3)
             AND emptied_at IS NULL",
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
        "This is now linked to another issue. Open the canvas to see which one.".into(),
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
            "This is now linked to {other}. Open the canvas to see the link."
        )));
    }
    let (from, to) = if there {
        (None, Some(issue))
    } else {
        (Some(issue), None)
    };
    // Of a note that was emptied from the trash only the filing is left. That goes back, and the note stays
    // empty.
    let is_emptied = tx
        .conn
        .prepare_cached("SELECT 1 FROM notes WHERE id=?1 AND emptied_at IS NOT NULL")?
        .exists([event.before["note"].as_i64()])?;
    if !is_emptied {
        name_it(tx, &event.before, from, to)?;
    }
    let mut about = event.before.clone();
    if let Some(about) = about.as_object_mut() {
        about.remove("there");
    }
    filed(tx, &about, issue, there)?;
    if !there {
        settle_one(tx, &about)?;
    }
    if let Some(canvas) = about["canvas"].as_i64() {
        let note = about["note"].as_i64();
        let design = about["thing"].as_u64().and_then(|n| u32::try_from(n).ok());
        if !there {
            let on = match note {
                Some(note) => linked_on(tx.conn, issue, note)?,
                None => design,
            };
            let_link_go(tx, canvas, on, issue, step)?;
            if is_gone(tx.conn, canvas, on)? {
                let_link_go(tx, canvas, None, issue, step)?;
            }
        } else if about["along"] != true && !is_emptied && !has_link(tx.conn, step)? {
            // The step found the link already there, and that one can be gone since.
            let on = match note {
                Some(note) => first_on(tx.conn, note)?,
                None => design,
            };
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
            let (canvas, on, design, about) = match what {
                CanvasPiece::Note(note) => {
                    let note = *note;
                    let Some((canvas, on)) = of_note(tx.conn, ctx.actor, note)? else {
                        return Err(super::missing());
                    };
                    (canvas, on, None, json!({"canvas": canvas, "note": note}))
                }
                CanvasPiece::Design {
                    canvas,
                    thing: n,
                    kept,
                } => {
                    let (canvas, n) = (*canvas, *n);
                    is_still(tx, canvas, n, kept.as_ref())?;
                    let about = json!({"canvas": canvas, "thing": n});
                    (canvas, Some(n), Some(n), about)
                }
            };
            let outside = get(tx.conn, ctx.actor, canvas)?.row.outside;
            let found = crate::issues::find_issue(tx.conn, issue)?;
            let mut all = vec![about];
            for note in notes {
                still_counts(tx, *note, canvas, design)?;
                all.push(json!({"canvas": canvas, "note": note, "along": true}));
            }
            for about in all {
                if let Some(there) = issue_now(tx.conn, &about)? {
                    let what = match about["note"].as_i64() {
                        Some(note) if about["along"] == true => format!("Note {note}"),
                        _ => "This".into(),
                    };
                    return Err(CoreError::Invalid(format!(
                        "{what} is already linked to {there}. Open that issue to continue."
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
