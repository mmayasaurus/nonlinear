//! The name of a canvas, the design that was picked on it, and where it is linked. All are edits like
//! any other, so the history, undo and "changed since" are those of an edit.
use std::collections::{BTreeMap, BTreeSet};

use nonlinear_wire::{CanvasLink, CanvasPick, CanvasRow, CanvasThing, Field, LinkedTo, PickedNow};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use super::{links, look, screens, thing, undo};
use crate::edit_forms::{Diff, object};
use crate::edit_rules::Rule;
use crate::issues::clean_title;
use crate::sizes::{LINE, NAME, at_most};
use crate::things::Thing;
use crate::{Actor, Change, CoreError, Tx, edit::nobody_knows};

pub(crate) fn tidied(field: Field, to: &Value) -> Result<Option<Value>, CoreError> {
    if field == Field::Title {
        return Ok(Some(json!(clean_title(to.as_str().unwrap_or_default())?)));
    }
    if field == Field::Links {
        return Ok(None);
    }
    Ok(object::<CanvasPick>(to).map(|pick| {
        json!(CanvasPick {
            name: pick.name.trim().into(),
            why: pick.why.trim().into(),
            ..pick
        })
    }))
}

pub(crate) fn now(conn: &Connection, canvas: &Thing, field: Field) -> Result<Value, CoreError> {
    match field {
        Field::Title => canvas.column(conn, "title"),
        Field::Picked => match canvas.column(conn, "picked")?.as_str() {
            Some(pick) => Ok(serde_json::from_str(pick)?),
            None => Ok(Value::Null),
        },
        Field::Links => Ok(json!(links::of(conn, canvas.id)?)),
        _ => Err(nobody_knows(canvas, field)),
    }
}

/// A design becomes one issue at a time, as a note does.
pub(crate) fn becomes(tx: &Tx, canvas: i64, design: u32, issue: i64) -> Result<(), CoreError> {
    super::get(tx.conn, tx.ctx.actor, canvas)?;
    let made: Option<i64> = tx
        .conn
        .query_row(
            "SELECT made_issue FROM canvas_things WHERE canvas_id=?1 AND n=?2",
            [canvas, i64::from(design)],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| {
            CoreError::Invalid("That design isn’t on the canvas. Pick another one.".into())
        })?;
    if let Some(there) = crate::access::visible_issue_id(tx.conn, tx.ctx.actor, made)? {
        return Err(CoreError::Invalid(format!(
            "An issue already exists for this design. Add your changes to {there}."
        )));
    }
    tx.conn.execute(
        "UPDATE canvas_things SET made_issue=?1 WHERE canvas_id=?2 AND n=?3",
        [issue, canvas, i64::from(design)],
    )?;
    tx.event(
        "canvas.issue",
        Some(issue),
        Value::Null,
        json!({"canvas":canvas,"thing":design}),
    )
}

pub(crate) fn set(tx: &Tx, canvas: &Thing, rule: &Rule, change: &Change) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    if *field == Field::Links {
        return links::set(tx, canvas, rule, to);
    }
    let to = &match object::<CanvasPick>(to) {
        // What is taken back says what was decided that day.
        Some(pick)
            if *field == Field::Picked && tx.call.is_none_or(|call| call.undoes.is_none()) =>
        {
            json!(considered(tx.conn, canvas.id, pick)?)
        }
        _ => to.clone(),
    };
    let before = now(tx.conn, canvas, *field)?;
    if before == *to {
        return Ok(());
    }
    match field {
        Field::Title => canvas.store(tx, "title", to)?,
        _ => {
            if let Some(pick) = object::<CanvasPick>(to) {
                at_most(NAME, &pick.name, "A name", "Use a shorter name.")?;
                at_most(LINE, &pick.why, "A reason", "Use a shorter reason.")?;
                // Taking a change back can lead to a design that was deleted since. The
                // decision still counts then, and says what it was called.
                if tx.call.is_none_or(|call| call.undoes.is_none())
                    && thing(tx.conn, canvas.id, &format!("#{}", pick.thing))?
                        .is_none_or(|one| one.gone)
                {
                    return Err(CoreError::Invalid(
                        "That design isn’t on the canvas anymore. Pick another one.".into(),
                    ));
                }
                // The same for what is taken back: it says what was decided that day.
                if tx.call.is_none_or(|call| call.undoes.is_none()) {
                    is_whole(tx, canvas.id, &pick)?;
                }
            }
            canvas.store(tx, "picked", to)?;
        }
    }
    let was = object::<CanvasPick>(&before);
    canvas
        .said()
        .field(*field, before, to.clone())
        .save(tx, rule.event)?;
    if *field == Field::Picked {
        tell(tx, canvas.id, was, object::<CanvasPick>(to))?;
    }
    Ok(())
}

/// The other designs that the owner could have picked: what stands on the canvas or stood there
/// then, each once.
fn considered(
    conn: &Connection,
    canvas: i64,
    mut pick: CanvasPick,
) -> Result<CanvasPick, CoreError> {
    let then = pick.kept.as_ref().map(|kept| kept.change.max(0));
    let mut named = BTreeSet::from([pick.thing]);
    let mut stood = Vec::new();
    for other in pick.instead.take().into_iter().flatten() {
        if !named.insert(other.thing) {
            continue;
        }
        let Some(item) = thing(conn, canvas, &format!("#{}", other.thing))? else {
            continue;
        };
        let was_there = match then {
            Some(then) if item.gone => !undo::thing_at(conn, canvas, item, then)?.gone,
            _ => !item.gone,
        };
        if was_there {
            stood.push(other);
        }
    }
    pick.instead = (!stood.is_empty()).then_some(stood);
    Ok(pick)
}

/// The window says which version the owner saw when they picked it. An agent can have sent a newer
/// one in that very moment, and that one wasn't picked.
fn is_whole(tx: &Tx, canvas: i64, pick: &CanvasPick) -> Result<(), CoreError> {
    for other in pick.instead.iter().flatten() {
        at_most(NAME, &other.name, "A name", "Use a shorter name.")?;
    }
    let Some(kept) = &pick.kept else {
        return Ok(());
    };
    let now = super::get(tx.conn, tx.ctx.actor, canvas)?.row.change;
    if !(0..=now).contains(&kept.change) {
        return Err(super::draw::invalid("Refresh the canvas and try again."));
    }
    if let Some(look) = &kept.look {
        look::check(look)?;
    }
    let item = screens::is_there(tx.conn, canvas, &format!("#{}", pick.thing))?;
    match kept.version {
        Some(version) => screens::version_of(tx.conn, canvas, &item, Some(version)).map(|_| ()),
        None if screens::has_html(&item) => Err(super::draw::invalid(
            "Say which version of the screen you pick.",
        )),
        None => Ok(()),
    }
}

/// What a drawing says of itself but nobody sees: how often it was saved, and where it is in the
/// list. A name is what it is called, and the place is compared on its own.
const UNSEEN: [&str; 16] = [
    "id",
    "name",
    "x",
    "y",
    "version",
    "versionNonce",
    "updated",
    "index",
    "seed",
    "boundElements",
    "groupIds",
    "frameId",
    "isDeleted",
    "link",
    "customData",
    "status",
];

fn place(item: &CanvasThing) -> [f64; 4] {
    ["x", "y", "width", "height"].map(|key| item.body[key].as_f64().unwrap_or_default())
}

/// Whether somebody who looks at both sees the same. A shape of an agent gets many more fields when
/// it is first moved by hand. Those only count if they aren't what nobody chose.
fn looks_the_same(was: &CanvasThing, now: &CanvasThing) -> bool {
    // Other letters can make a text a hair wider. Everything else is as somebody set it.
    let close = |key: &str, one: &Value, other: &Value| match (one.as_f64(), other.as_f64()) {
        (Some(one), Some(other)) => {
            let hair = if matches!(key, "width" | "height") {
                1.
            } else {
                0.001
            };
            (one - other).abs() < hair
        }
        _ => one == other,
    };
    // What the drawing takes where an agent said nothing.
    let arrow = (now.body["type"] == "arrow").then_some("arrow");
    let fields = was.body.as_object().into_iter().flatten();
    fields
        .filter(|(key, _)| !UNSEEN.contains(&key.as_str()))
        .all(|(key, before)| {
            now.body
                .get(key)
                .is_none_or(|after| close(key, before, after))
        })
        && [
            ("strokeColor", json!("#1e1e1e")),
            ("backgroundColor", json!("transparent")),
            ("fillStyle", json!("solid")),
            ("strokeWidth", json!(2)),
            ("strokeStyle", json!("solid")),
            ("roughness", json!(1)),
            ("roundness", Value::Null),
            ("angle", json!(0)),
            ("opacity", json!(100)),
            ("fontSize", json!(20)),
            ("fontFamily", json!(5)),
            ("textAlign", json!("left")),
            ("verticalAlign", json!("top")),
            ("startArrowhead", Value::Null),
            ("endArrowhead", json!(arrow)),
        ]
        .iter()
        .all(|(key, usual)| {
            was.body.get(key).is_some()
                || now.body.get(key).is_none_or(|now| close(key, usual, now))
        })
}

/// Whether what was picked still stands there as it was. Nothing for a pick that doesn't say
/// which version it was.
pub(super) fn since(
    conn: &Connection,
    canvas: i64,
    project: Option<i64>,
    pick: &CanvasPick,
) -> Result<Option<PickedNow>, CoreError> {
    let Some(kept) = &pick.kept else {
        return Ok(None);
    };
    let item = thing(conn, canvas, &format!("#{}", pick.thing))?.filter(|item| !item.gone);
    let Some(item) = item else {
        return Ok(Some(PickedNow {
            changed: true,
            gone: true,
            version: None,
        }));
    };
    let version = screens::html_of(&item).map(|(_, version)| version);
    let changed = if kept.version.is_some() {
        let stands = screens::stands(&item);
        version != kept.version
            || (stands.size, stands.dark) != (kept.size, kept.dark)
            || look::of_project(conn, project)? != kept.look
    } else {
        version.is_some() || is_redrawn(conn, canvas, &item, kept.change)?
    };
    Ok(Some(PickedNow {
        changed,
        gone: false,
        version,
    }))
}

/// A drawing, with what lies on it and the words in it.
fn is_redrawn(
    conn: &Connection,
    canvas: i64,
    item: &CanvasThing,
    change: i64,
) -> Result<bool, CoreError> {
    let (now, was) = undo::changed_since(conn, canvas, change)?;
    let before = was.get(&item.n).unwrap_or(item);
    // Which frames were there then, and which are there now, as far as they were changed.
    let frames = |all: &BTreeMap<u32, CanvasThing>| -> BTreeMap<String, bool> {
        let frames = all.values().filter(|one| one.body["type"] == "frame");
        frames.map(|one| (one.id.clone(), !one.gone)).collect()
    };
    let (then, today) = (frames(&was), frames(&now));
    let mut others = BTreeMap::new();
    let mut lies_on = |one: &CanvasThing, on: &CanvasThing, changed: &BTreeMap<String, bool>| {
        if one.gone {
            return Ok(false);
        }
        if one.n == on.n || one.body["containerId"] == on.id.as_str() {
            return Ok(true);
        }
        // As in the window: the frame that it was drawn in, as long as that is there, and else the
        // one that all of it lies on.
        if let Some(frame) = one.body["frameId"].as_str() {
            let is_there = match changed.get(frame).or_else(|| others.get(frame)) {
                Some(is_there) => *is_there,
                None => {
                    let found = thing(conn, canvas, frame)?
                        .is_some_and(|it| it.id == frame && !it.gone && it.body["type"] == "frame");
                    others.insert(frame.to_owned(), found);
                    found
                }
            };
            if is_there || frame == on.id {
                return Ok(frame == on.id);
            }
        }
        let ([x, y, w, h], [left, top, wide, high]) = (place(one), place(on));
        Ok::<_, CoreError>(
            on.body["type"] == "frame"
                && x >= left
                && y >= top
                && x + w <= left + wide
                && y + h <= top + high,
        )
    };
    let mut is_other = |old: &CanvasThing, one: &CanvasThing| {
        Ok::<_, CoreError>(
            match (lies_on(old, before, &then)?, lies_on(one, item, &today)?) {
                (false, false) => false,
                (true, true) => {
                    let moved = |at: usize| {
                        ((place(one)[at] - place(item)[at]) - (place(old)[at] - place(before)[at]))
                            .abs()
                            >= 1.
                    };
                    moved(0) || moved(1) || !looks_the_same(old, one)
                }
                _ => true,
            },
        )
    };
    for (n, one) in &now {
        if is_other(&was[n], one)? {
            return Ok(true);
        }
    }
    // What nobody touched since can only be left behind by a frame that went somewhere else, or
    // be taken over from one that was removed.
    let went = |at: usize| (place(item)[at] - place(before)[at]).abs() >= 1.;
    let has_heirs = then
        .iter()
        .any(|(id, was_there)| *was_there && today.get(id) == Some(&false));
    if item.body["type"] != "frame" || !(went(0) || went(1) || has_heirs) {
        return Ok(false);
    }
    let mut rest = conn.prepare_cached(
        "SELECT thing FROM canvas_things WHERE canvas_id=?1 AND change_no<=?2 AND NOT gone",
    )?;
    for text in rest.query_map([canvas, change], |r| r.get::<_, String>(0))? {
        let one: CanvasThing = serde_json::from_str(&text?)?;
        // The words in a box go along with it, and the box is looked at itself.
        if !one.body["containerId"].is_string() && is_other(&one, &one)? {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Behind the number of the event, for somebody who heard of an earlier pick on this canvas.
const KNOWS: &str = " knows";

/// Who made one of these ideas, and who made the version that was picked. Another agent can have
/// sent a newer one since.
fn makers(
    conn: &Connection,
    canvas: i64,
    pick: &CanvasPick,
) -> Result<BTreeSet<String>, CoreError> {
    let mut who = BTreeSet::new();
    let others = pick.instead.iter().flatten().map(|other| other.thing);
    for n in others.chain([pick.thing]) {
        if let Some(item) = thing(conn, canvas, &format!("#{n}"))? {
            who.insert(screens::made_by(conn, &item)?.unwrap_or(item.by));
        }
    }
    if let Some(version) = pick.kept.as_ref().and_then(|kept| kept.version) {
        who.extend(screens::made_version(conn, canvas, pick.thing, version)?);
    }
    Ok(who)
}

/// Everybody who made one of the ideas hears of it in their next answer, and so does whoever works
/// on the issue. Only the event is noted, and the words are read when they hear it.
fn tell(
    tx: &Tx,
    canvas: i64,
    was: Option<CanvasPick>,
    now: Option<CanvasPick>,
) -> Result<(), CoreError> {
    let event: i64 = tx.conn.query_row(
        "SELECT max(id) FROM events WHERE kind='canvas.pick'",
        [],
        |r| r.get(0),
    )?;
    // Who heard of a pick before this one, since the last time that nothing was picked. Each of
    // them confirmed it, and can have given the issue back since.
    let mut heard = BTreeSet::new();
    if was.is_some() {
        let mut picks = Vec::new();
        let mut earlier = tx.conn.prepare_cached(
            "SELECT id,after FROM events WHERE kind='canvas.pick' AND after ->> 'canvas'=?1 AND id<?2
             ORDER BY id DESC",
        )?;
        let mut rows = earlier.query([canvas, event])?;
        while let Some(row) = rows.next()? {
            let after: Value = serde_json::from_str(&row.get::<_, String>(1)?)?;
            if after["fields"]["picked"].is_null() {
                break;
            }
            picks.push(row.get::<_, i64>(0)?);
        }
        let mut confirmed = tx.conn.prepare_cached(
            "SELECT DISTINCT 'crew:' || (after ->> 'crew') FROM events WHERE kind='canvas.heard'
             AND after ->> 'pick' IN (SELECT value FROM json_each(?1))",
        )?;
        for name in confirmed.query_map([json!(picks).to_string()], |r| r.get::<_, String>(0))? {
            heard.insert(name?);
        }
    }
    let mut works = tx.conn.prepare_cached(
        "SELECT DISTINCT 'crew:' || crew_id FROM claims WHERE kind='work' AND ended_at IS NULL
         AND issue_id IN (SELECT issue_id FROM canvases WHERE id=?1
             UNION SELECT to_ref FROM canvas_links WHERE canvas_id=?1 AND to_kind='issue')",
    )?;
    let mut who = match &now {
        Some(pick) => makers(tx.conn, canvas, pick)?,
        None => BTreeSet::new(),
    };
    for name in works.query_map([canvas], |r| r.get::<_, String>(0))? {
        let name = name?;
        // Whoever began since then read of it in the issue.
        if was.is_some() {
            heard.insert(name.clone());
        }
        who.insert(name);
    }
    who.extend(heard.iter().cloned());
    // For some an earlier pick still waits. They hear of this one instead.
    let mut waits = tx
        .conn
        .prepare_cached("SELECT key FROM settings WHERE key GLOB 'pick:crew:*:' || ?1")?;
    for key in waits.query_map([canvas], |r| r.get::<_, String>(0))? {
        let key = key?;
        who.extend(key.split(':').nth(2).map(|crew| format!("crew:{crew}")));
    }
    for name in who.iter().filter(|name| name.starts_with("crew:")) {
        let key = format!("pick:{name}:{canvas}");
        let waiting: Option<String> = tx
            .conn
            .query_row("SELECT value FROM settings WHERE key=?1", [&key], |r| {
                r.get(0)
            })
            .optional()?;
        // Somebody can know of an earlier pick, and not yet of the last one. Nobody has to hear that
        // nothing is picked anymore if they never heard that something was.
        let knows = waiting.map_or(heard.contains(name), |value| value.ends_with(KNOWS));
        tx.conn
            .execute("DELETE FROM settings WHERE key=?1", [&key])?;
        if now.is_some() || knows {
            let value = format!("{event}{}", if knows { KNOWS } else { "" });
            tx.conn.execute(
                "INSERT INTO settings(key,value) VALUES(?1,?2)",
                params![key, value],
            )?;
        }
    }
    Ok(())
}

/// What an agent hears of picks, by the event: what was picked, why, and how to read exactly that.
pub(crate) fn unheard(
    conn: &Connection,
    crew: i64,
    most: usize,
) -> Result<Vec<(i64, String)>, CoreError> {
    let mut query = conn.prepare_cached(&format!(
        "SELECT CAST(k.value AS INTEGER),e.after ->> 'canvas' FROM settings k
         JOIN events e ON e.id=CAST(k.value AS INTEGER)
         WHERE k.key GLOB ?1 AND {} ORDER BY 1",
        crate::undo_rules::still_says("e")
    ))?;
    let mut rows = query.query([format!("pick:crew:{crew}:*")])?;
    let mut due = Vec::new();
    while let Some(row) = rows.next()? {
        let (event, id): (i64, i64) = (row.get(0)?, row.get(1)?);
        let canvas = match super::get(conn, Actor::Crew(crew), id) {
            Ok(canvas) => canvas.row,
            Err(CoreError::NotFound(_)) => continue,
            Err(error) => return Err(error),
        };
        let mut line = match &canvas.picked {
            None => format!("The owner cleared the design choice on canvas {id}."),
            Some(pick) => format!("On canvas {id} the owner picked {}.", pick.in_numbers()),
        };
        if let Some(pick) = &canvas.picked {
            if let Some(version) = pick.kept.as_ref().and_then(|kept| kept.version) {
                line.push_str(&format!(
                    " Read it with `non canvas html {id} '#{}' --version {version}`.",
                    pick.thing
                ));
            }
            let more = [canvas.moved_on(), canvas.picked_as()];
            line.extend(more.into_iter().flatten().map(|more| format!(" {more}")));
            let why = match pick.why.as_str() {
                "" => String::new(),
                why => format!("\nWhy: {}", crate::search::cut(why, 400)),
            };
            line.push('\n');
            line.push_str(&nonlinear_wire::quoted_by(
                &format!("{}{why}", pick.name),
                canvas.outside,
                None,
            ));
        }
        due.push((event, line));
        if due.len() == most {
            break;
        }
    }
    Ok(due)
}

/// Picks and links have events of their own between drawing changes. Stop
/// at the drawing's event, but still only show destinations visible today.
pub(super) fn as_of(
    conn: &Connection,
    actor: Actor,
    row: &mut CanvasRow,
    end: i64,
) -> Result<(), CoreError> {
    row.picked = None;
    row.picked_now = None;
    let mut links = BTreeMap::new();
    let mut filed = BTreeMap::new();
    let mut query = conn.prepare(
        "SELECT kind,after,issue_id FROM events WHERE id<=?1
         AND kind IN ('canvas.pick','canvas.issue','canvas.link') AND after ->> 'canvas'=?2 ORDER BY id",
    )?;
    let mut events = query.query((end, row.id))?;
    while let Some(event) = events.next()? {
        let after: Value = serde_json::from_str(&event.get::<_, String>(1)?)?;
        match event.get::<_, String>(0)?.as_str() {
            "canvas.pick" => {
                row.picked = serde_json::from_value(after["fields"]["picked"].clone())?
            }
            "canvas.issue" => {
                filed.insert(
                    serde_json::from_value::<u32>(after["thing"].clone())?,
                    event.get::<_, Option<i64>>(2)?,
                );
            }
            "canvas.link" if actor == Actor::Owner => {
                let diff: Diff = serde_json::from_value(after["fields"]["links"].clone())?;
                for (add, values) in [(false, diff.remove), (true, diff.add)] {
                    for value in values {
                        let mut link: CanvasLink = serde_json::from_value(value)?;
                        let target = match &link.to {
                            LinkedTo::Issue(id) => crate::issues::find_issue(conn, id)
                                .map(|issue| LinkedTo::Issue(issue.name)),
                            LinkedTo::Chat(id) => {
                                crate::chats::there(conn, *id).map(|_| LinkedTo::Chat(*id))
                            }
                        };
                        link.to = match target {
                            Err(CoreError::NotFound(_)) => continue,
                            other => other?,
                        };
                        let key = json!(link).to_string();
                        if add {
                            links.insert(key, link);
                        } else {
                            links.remove(&key);
                        }
                    }
                }
            }
            _ => (),
        }
    }
    row.links = links.into_values().collect();
    let made = row
        .picked
        .as_ref()
        .and_then(|pick| filed.remove(&pick.thing))
        .flatten();
    row.picked_issue = crate::access::visible_issue_id(conn, actor, made)?;
    Ok(())
}
