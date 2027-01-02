//! Screens: a frame on the canvas with HTML in it. The frame is a thing like any other, so its
//! place, its number, the history and undo are those of every thing. In its body it only names a
//! line of `canvas_screens`, and nobody but this file ever changes that name. A drag that began
//! before an agent's new version came would else bring the old one back.
use std::collections::{BTreeMap, HashSet};

use nonlinear_wire::{
    AskScreens, CanvasMark, CanvasThing, ChangePart, Drawn, Found, On, PinnedTo, PutPicture,
    PutScreen, ScreenMark, ScreenPart, ScreenSaved, ScreenVersion, ScreenView, ScreensAsked, Spot,
    StoodAs, name_key,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use uuid::Uuid;

use super::draw::{Save, check_note, invalid};
use super::{Canvas, get, html, spots, thing};
use crate::sizes::{LINE, WHOLE, at_most};
use crate::{Actor, CoreError, Ctx, Field, Store, Tx, views::shown};

/// As big as a phone.
const USUAL: (u32, u32) = (390, 844);
/// The room between two screens. Their names stand above them.
const APART: f64 = 80.;
/// So many can be asked for at once.
const MOST: usize = 6;

/// The line in `canvas_screens`, and which version of its screen that is.
pub(super) fn html_of(item: &CanvasThing) -> Option<(i64, u32)> {
    let mark = &item.body["customData"]["screen"];
    Some((
        mark["id"].as_i64()?,
        u32::try_from(mark["version"].as_u64()?).ok()?,
    ))
}
/// How big it is, in whole pixels, and in which mode it shows.
pub(super) fn stands(item: &CanvasThing) -> StoodAs {
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    let side = |key: &str| item.body[key].as_f64().unwrap_or_default().round() as u32;
    StoodAs {
        size: (side("width"), side("height")),
        dark: item.body["customData"]["dark"] == true,
    }
}

/// How a version stood there before the next one came.
fn stood(
    conn: &Connection,
    canvas: i64,
    item: &CanvasThing,
    of: &Kept,
) -> Result<StoodAs, CoreError> {
    if html_of(item).is_some_and(|(id, _)| id == of.id) {
        return Ok(stands(item));
    }
    let next: Option<i64> = conn.query_row(
        "SELECT min(change_no) FROM canvas_screens WHERE canvas_id=?1 AND n=?2 AND change_no>?3",
        params![canvas, item.n, of.change],
        |r| r.get(0),
    )?;
    let last = next.map_or(of.change, |next| next - 1);
    let at = super::undo::thing_at(conn, canvas, item.clone(), last)?;
    Ok(stands(&at))
}

/// The author that was asked to fill it, while it is empty.
pub(super) fn waits_for(item: &CanvasThing) -> Option<&str> {
    item.body["customData"]["asked"].as_str()
}

pub(super) fn check_reservation(tx: &Tx, canvas: i64, item: &CanvasThing) -> Result<(), CoreError> {
    if let Some(who) = waits_for(item)
        && tx.ctx.actor != Actor::Owner
        && who != tx.ctx.actor.author()?
        && super::waits::is_kept_for(tx, canvas, item, who)?
    {
        return Err(CoreError::Invalid(format!(
            "Screen #{} is reserved for {}. Choose another screen.",
            item.n,
            shown(tx.conn, who.to_owned())?
        )));
    }
    Ok(())
}

/// The owner copies a screen, on this canvas or from another: its HTML comes along as the first version of a
/// screen of its own, by whoever designed it. Only for the owner, who sees every canvas. An agent could name
/// a screen of a team that it can't see.
pub(super) fn bring(tx: &Tx, canvas: &Canvas, n: u32, body: &mut Value) -> Result<(), CoreError> {
    let Some(from) = body["customData"]["screen"]["id"].as_i64() else {
        return Ok(());
    };
    if tx.ctx.actor != Actor::Owner {
        return Ok(());
    }
    let made = tx.conn.execute(
        "INSERT INTO canvas_screens(canvas_id,n,version,change_no,author,at,html,parts)
         SELECT ?1,?2,1,?3,coalesce((SELECT o.author FROM canvas_screens o WHERE o.canvas_id=s.canvas_id AND o.n=s.n
             AND o.id<=s.id AND o.author<>'owner' ORDER BY o.id DESC LIMIT 1),s.author),?4,s.html,s.parts
         FROM canvas_screens s WHERE s.id=?5",
        params![canvas.row.id, n, canvas.row.change + 1, tx.now, from],
    )?;
    if made > 0 {
        body["customData"]["screen"]["id"] = json!(tx.conn.last_insert_rowid());
        // The names of versions are those of the screen that was copied.
        if let Some(own) = body["customData"].as_object_mut() {
            own.remove("versions");
        }
    } else {
        // Its canvas was deleted for good. The window says why the frame is empty.
        body["customData"]["gone"] = json!(true);
    }
    Ok(())
}

/// What stands in the body belongs to the server. Whatever a window sends there, the thing keeps its
/// own. Only a copy brings a name along, which `bring` has made for it on this canvas.
pub(super) fn keep_mark(
    conn: &Connection,
    canvas: i64,
    old: Option<&CanvasThing>,
    body: &mut Value,
) -> Result<(), CoreError> {
    let sent = body["customData"]["screen"].clone();
    for key in ["screen"].into_iter().chain(super::waits::KEPT) {
        let its = old.map(|old| old.body["customData"][key].clone());
        let its = match its {
            Some(its) => its,
            None if key == "screen" && !sent.is_null() => {
                let there: Option<u32> = conn
                    .query_row(
                        "SELECT version FROM canvas_screens WHERE id=?1 AND canvas_id=?2",
                        params![sent["id"].as_i64(), canvas],
                        |r| r.get(0),
                    )
                    .optional()?;
                there.map_or(
                    Value::Null,
                    |version| json!({"id":sent["id"],"version":version}),
                )
            }
            None => Value::Null,
        };
        if let Some(own) = body.get_mut("customData").and_then(Value::as_object_mut) {
            own.remove(key);
        }
        if !its.is_null() {
            if !body["customData"].is_object() {
                body["customData"] = json!({});
            }
            body["customData"][key] = its;
        }
    }
    Ok(())
}

/// `until`: the last change of the canvas that counts, if it is shown as it was.
pub(super) fn mark(
    conn: &Connection,
    canvas: i64,
    item: &CanvasThing,
    until: i64,
) -> Result<Option<ScreenMark>, CoreError> {
    if let Some((id, version)) = html_of(item) {
        let by = match made_by(conn, item)? {
            Some(by) => Some(by),
            None => conn
                .prepare_cached("SELECT author FROM canvas_screens WHERE id=?1")?
                .query_row([id], |r| r.get(0))
                .optional()?,
        };
        return Ok(Some(ScreenMark {
            html: Some(id),
            version,
            by: by.map(|by| shown(conn, by)).transpose()?,
            waits_for: None,
            since: None,
            request: None,
            ended: None,
        }));
    }
    let ended = super::waits::ended(conn, item)?;
    let who = waits_for(item);
    if who.is_none() && ended.is_none() {
        return Ok(None);
    }
    Ok(Some(ScreenMark {
        html: None,
        version: 0,
        by: None,
        waits_for: who.map(|who| shown(conn, who.to_owned())).transpose()?,
        since: super::waits::since(conn, canvas, item)?,
        request: super::waits::request(conn, canvas, item.n, until)?.and_then(|last| last.note),
        ended,
    }))
}

/// Who made what is on it now. For a screen that isn't the same as who put the frame there.
pub(super) fn made_by(conn: &Connection, item: &CanvasThing) -> Result<Option<String>, CoreError> {
    let Some((id, _)) = html_of(item) else {
        return Ok(None);
    };
    designer(conn, id)
}

/// Who made one version of it.
pub(super) fn made_version(
    conn: &Connection,
    canvas: i64,
    n: u32,
    version: u32,
) -> Result<Option<String>, CoreError> {
    let id: Option<i64> = conn
        .query_row(
            "SELECT id FROM canvas_screens WHERE canvas_id=?1 AND n=?2 AND version=?3",
            params![canvas, n, version],
            |r| r.get(0),
        )
        .optional()?;
    id.map_or(Ok(None), |id| designer(conn, id))
}

pub(crate) fn designer(conn: &Connection, id: i64) -> Result<Option<String>, CoreError> {
    // The owner may have changed a word in it. It is still the agent's screen.
    Ok(conn
        .query_row(
            "SELECT author FROM canvas_screens WHERE id<=?1 AND canvas_id=(SELECT canvas_id FROM canvas_screens WHERE id=?1)
             AND n=(SELECT n FROM canvas_screens WHERE id=?1) AND author<>'owner' ORDER BY id DESC LIMIT 1",
            [id],
            |r| r.get(0),
        )
        .optional()?)
}

/// Its number, with its width and height.
pub(crate) type Empty = (u32, (u32, u32));

/// The screens that are still empty, and for which this note is the request, wherever it is by now. Once
/// they were given to somebody else, they are in the note of that one.
pub(crate) fn to_fill(conn: &Connection, canvas: i64, note: i64) -> Result<Vec<Empty>, CoreError> {
    let mut empty = Vec::new();
    for n in super::waits::asked_for(conn, note)? {
        if let Some(item) = thing(conn, canvas, &format!("#{n}"))?
            && !item.gone
            && waits_for(&item).is_some()
            && super::waits::request(conn, canvas, item.n, i64::MAX)?
                .is_some_and(|last| last.note == Some(note))
        {
            // Whole pixels, as `PutScreen::size` takes them.
            let side = |key: &str| item.body[key].as_f64().unwrap_or_default().round() as u32;
            empty.push((item.n, (side("width"), side("height"))));
        }
    }
    Ok(empty)
}

pub(super) fn has_html(item: &CanvasThing) -> bool {
    html_of(item).is_some()
}

pub(crate) fn last_version(
    conn: &Connection,
    canvas: i64,
    thing: u32,
) -> Result<Option<u32>, CoreError> {
    Ok(conn.query_row(
        "SELECT max(version) FROM canvas_screens WHERE canvas_id=?1 AND n=?2",
        params![canvas, thing],
        |r| r.get(0),
    )?)
}

/// The version that the first screen under a note had when the note was written, and the one it has now.
pub(crate) fn versions(
    conn: &Connection,
    canvas: i64,
    spot: &Spot,
) -> Result<Option<(u32, u32)>, CoreError> {
    for on in &spot.on {
        let Some(item) = thing(conn, canvas, &format!("#{}", on.thing))?.filter(|item| !item.gone)
        else {
            continue;
        };
        let Some((_, now)) = html_of(&item) else {
            continue;
        };
        let was = match on.html {
            // With a part the note says itself which HTML that was.
            Some(html) => conn
                .prepare_cached("SELECT version FROM canvas_screens WHERE id=?1")?
                .query_row([html], |r| r.get(0))
                .optional()?,
            // The newest one of that day can have been undone since, or before.
            None => html_of(&super::undo::thing_at(conn, canvas, item, spot.change)?)
                .map(|(_, version)| version),
        };
        return Ok(was.map(|was| (was, now)));
    }
    Ok(None)
}

pub(super) struct Kept {
    pub(super) from_file: bool,
    pub(super) id: i64,
    change: i64,
    pub(super) html: String,
    pub(super) parts: Vec<ScreenPart>,
    pub(super) removed: Vec<String>,
    pub(super) missing_links: Vec<String>,
}

// Older versions kept the list alone. A removal also needs the names
// which must stay absent, even when the screen has no parts left.
#[derive(serde::Deserialize)]
#[serde(untagged)]
enum Parts {
    List(Vec<ScreenPart>),
    WithDetails(Details),
}

#[derive(serde::Deserialize)]
struct Details {
    #[serde(default)]
    from_file: bool,
    parts: Vec<ScreenPart>,
    removed: Vec<String>,
    #[serde(default)]
    missing_links: Vec<String>,
}

fn read_parts(text: &str) -> Result<Details, CoreError> {
    Ok(match serde_json::from_str(text)? {
        Parts::List(parts) => Details {
            from_file: false,
            parts,
            removed: vec![],
            missing_links: vec![],
        },
        Parts::WithDetails(details) => details,
    })
}

fn kept(conn: &Connection, id: i64) -> Result<Kept, CoreError> {
    let sql = "SELECT change_no,html,parts FROM canvas_screens WHERE id=?1";
    let (change, html, parts): (_, _, String) = conn
        .prepare_cached(sql)?
        .query_row([id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    let Details {
        from_file,
        parts,
        removed,
        missing_links,
    } = read_parts(&parts)?;
    Ok(Kept {
        from_file,
        id,
        change,
        html,
        parts,
        removed,
        missing_links,
    })
}

/// A file remains outside text when somebody changes a label or copies its screen.
pub(crate) fn from_file(conn: &Connection, id: i64) -> Result<bool, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT coalesce(parts ->> '$.from_file', 0) FROM canvas_screens WHERE id=?1",
        )?
        .query_row([id], |r| r.get(0))
        .optional()?
        .unwrap_or(false))
}

/// The parts of the screen as it is now, with the number of its HTML.
pub(super) fn parts_now(
    conn: &Connection,
    item: &CanvasThing,
) -> Result<Option<(i64, Vec<ScreenPart>)>, CoreError> {
    let Some((id, _)) = html_of(item) else {
        return Ok(None);
    };
    let parts: String = conn
        .prepare_cached("SELECT parts FROM canvas_screens WHERE id=?1")?
        .query_row([id], |r| r.get(0))?;
    Ok(Some((id, read_parts(&parts)?.parts)))
}

pub(super) fn unique(
    conn: &Connection,
    id: i64,
    parts: &[ScreenPart],
    name: &str,
) -> Result<bool, CoreError> {
    let html: String = conn
        .prepare_cached("SELECT html FROM canvas_screens WHERE id=?1")?
        .query_row([id], |r| r.get(0))?;
    html::unique(&html, parts, name)
}

pub(super) fn meant<'a>(
    parts: &'a [ScreenPart],
    said: &ScreenPart,
) -> Result<&'a ScreenPart, CoreError> {
    let by = if said.path.is_empty() {
        said.name.as_deref().unwrap_or_default()
    } else {
        &said.path
    };
    html::meant(parts, by)
}

pub(super) fn is_there(
    conn: &Connection,
    canvas: i64,
    said: &str,
) -> Result<CanvasThing, CoreError> {
    thing(conn, canvas, said)?
        .filter(|item| !item.gone)
        .ok_or_else(not_here)
}

fn not_here() -> CoreError {
    invalid("That screen isn’t on this canvas. Check its number or name.")
}

pub(super) fn no_html(n: u32) -> CoreError {
    CoreError::Invalid(format!(
        "#{n} has no HTML yet. Send it with non canvas screen."
    ))
}

pub(super) fn screen(
    conn: &Connection,
    canvas: i64,
    said: &str,
) -> Result<(CanvasThing, Kept), CoreError> {
    let item = is_there(conn, canvas, said)?;
    let Some((id, _)) = html_of(&item) else {
        return Err(no_html(item.n));
    };
    let kept = kept(conn, id)?;
    Ok((item, kept))
}

/// Where the next thing goes: to the right of everything, with its top where the others have theirs.
fn free_place(conn: &Connection, canvas: i64) -> Result<(f64, f64), CoreError> {
    let sql = "SELECT max(max(coalesce(thing ->> '$.body.x',0),coalesce(thing ->> '$.body.x',0)+coalesce(thing ->> '$.body.width',0))),
        min(coalesce(thing ->> '$.body.y',0)) FROM canvas_things WHERE canvas_id=?1 AND NOT gone";
    let (right, top): (Option<f64>, Option<f64>) =
        conn.query_row(sql, [canvas], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok((right.map_or(0., |right| right + APART), top.unwrap_or(0.)))
}

fn fits(size: (u32, u32)) -> Result<(u32, u32), CoreError> {
    let fine = |side| nonlinear_wire::SCREEN_SIDE.contains(&side);
    if fine(size.0) && fine(size.1) {
        return Ok(size);
    }
    Err(invalid(
        "Choose a width and height between 40 and 8,000 pixels, such as 390x844.",
    ))
}

/// A new thing beside everything else. It gets its number from `save`.
fn beside(
    save: &mut Save,
    canvas: i64,
    name: &str,
    (w, h): (u32, u32),
    more: Value,
) -> Result<CanvasThing, CoreError> {
    let (x, y) = free_place(save.tx.conn, canvas)?;
    save.last += 1;
    let id = Uuid::new_v4().to_string();
    let mut body = json!({"id":id,"name":name.trim(),"x":x,"y":y,"width":w,"height":h});
    for (key, value) in more.as_object().into_iter().flatten() {
        body[key] = value.clone();
    }
    Ok(CanvasThing {
        id,
        n: save.last,
        name: name.trim().into(),
        body,
        whole: false,
        by: String::new(),
        change: 0,
        gone: false,
        screen: None,
    })
}

/// An agent says what it has seen. What somebody else did since would be lost without a word.
fn has_seen(
    tx: &Tx,
    canvas: &Canvas,
    item: &CanvasThing,
    made: (&str, i64),
    seen: Option<i64>,
) -> Result<(), CoreError> {
    let (author, change) = made;
    if author == tx.ctx.actor.author()? || seen.is_some_and(|seen| seen >= change) {
        return Ok(());
    }
    let by = shown(tx.conn, author.to_owned())?;
    Err(CoreError::Changed {
        what: format!("Screen #{} on canvas {}", item.n, canvas.row.id),
        field: Field::Body,
        now: json!({"thing":item.n,"by":by,"change":canvas.row.change,"screen":true}),
        asked: None,
    })
}

/// Puts a version on its thing. Everybody who changes a screen comes through here.
fn put(
    tx: &Tx,
    canvas: &Canvas,
    old: Option<&CanvasThing>,
    (name, size): (&str, Option<(u32, u32)>),
    page: &html::Page,
    (say, note): (&str, Option<i64>),
) -> Result<ScreenSaved, CoreError> {
    let id = canvas.row.id;
    let mut save = Save::new(tx, canvas)?;
    let mut item = match old {
        Some(old) => old.clone(),
        None => beside(
            &mut save,
            id,
            name,
            size.unwrap_or(USUAL),
            json!({"type":"frame"}),
        )?,
    };
    if let (Some((w, h)), Some(_)) = (size, old) {
        item.body["width"] = json!(w);
        item.body["height"] = json!(h);
    }
    let version = last_version(tx.conn, id, item.n)?
        .max(html_of(&item).map(|(_, version)| version))
        .unwrap_or(0)
        + 1;
    let parts = if !page.from_file && page.removed.is_empty() && page.missing_links.is_empty() {
        serde_json::to_string(&page.parts)?
    } else {
        json!({"from_file":page.from_file,"parts":page.parts,"removed":page.removed,"missing_links":page.missing_links})
            .to_string()
    };
    tx.conn.execute(
        "INSERT INTO canvas_screens(canvas_id,n,version,change_no,author,at,html,parts) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
        params![id, item.n, version, canvas.row.change + 1, tx.ctx.actor.author()?, tx.now, page.html, parts],
    )?;
    if !item.body["customData"].is_object() {
        item.body["customData"] = json!({});
    }
    if let Some(own) = item.body["customData"].as_object_mut() {
        for key in super::waits::KEPT {
            own.remove(key);
        }
        own.remove("gone");
        own.insert(
            "screen".into(),
            json!({"id":tx.conn.last_insert_rowid(),"version":version}),
        );
    }
    let n = item.n;
    save.put(old, item)?;
    let drawn = save.finish(say, note, None)?;
    Ok(ScreenSaved {
        separate: None,
        outside: canvas.row.outside || page.from_file,
        change: drawn.change,
        event: drawn.event,
        thing: n,
        version,
        parts: u32::try_from(page.parts.len()).unwrap_or(u32::MAX),
        left_out: page.left_out.clone(),
        notes: notes_on(tx.conn, id, n)?,
        twice: page.twice.clone(),
    })
}

/// The open notes on parts of a screen, and whether each still finds its part.
fn notes_on(conn: &Connection, canvas: i64, n: u32) -> Result<Vec<(i64, Found)>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id,pin FROM notes WHERE pin_kind='canvas' AND pin_ref=?1 AND trashed_at IS NULL AND state<>'settled' ORDER BY id",
    )?;
    let mut rows = statement.query([canvas])?;
    let mut found = Vec::new();
    while let Some(row) = rows.next()? {
        let PinnedTo::Canvas { mut spot, .. } = serde_json::from_str(&row.get::<_, String>(1)?)?
        else {
            continue;
        };
        if spot.on.iter().any(|on| on.thing == n && on.part.is_some()) {
            found.push((row.get(0)?, spots::locate(conn, canvas, &mut spot)?));
        }
    }
    Ok(found)
}

/// How wide and high a picture is, from its first bytes. Nothing for a kind that isn't known here.
fn picture_size(bytes: &[u8]) -> Option<(u32, u32)> {
    let two = |at: usize| {
        Some(u32::from(u16::from_be_bytes(
            bytes.get(at..at + 2)?.try_into().ok()?,
        )))
    };
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        let four = |at: usize| Some(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
        return Some((four(16)?, four(20)?));
    }
    if bytes.starts_with(b"GIF8") {
        let small = |at: usize| {
            Some(u32::from(u16::from_le_bytes(
                bytes.get(at..at + 2)?.try_into().ok()?,
            )))
        };
        return Some((small(6)?, small(8)?));
    }
    if bytes.starts_with(&[0xff, 0xd8]) {
        let mut at = 2;
        // The size stands in the piece that begins the picture, behind those with other things.
        while *bytes.get(at)? == 0xff {
            let kind = *bytes.get(at + 1)?;
            if matches!(kind, 0xc0..=0xcf) && !matches!(kind, 0xc4 | 0xc8 | 0xcc) {
                return Some((two(at + 7)?, two(at + 5)?));
            }
            at += 2 + two(at + 2)? as usize;
        }
    }
    None
}

impl Store {
    /// A new screen beside the others, or a new version of the one with that name.
    pub fn put_screen(&self, ctx: &Ctx, new: PutScreen) -> Result<ScreenSaved, CoreError> {
        at_most(WHOLE, &new.html, "A screen", "Use smaller images.")?;
        let whole = if new.part.is_none() {
            Some(html::read_as(
                &new.html,
                new.as_new && ctx.actor == Actor::Owner,
            )?)
        } else {
            None
        };
        self.write(ctx, "canvas_screen", &new, |tx| {
            let canvas = get(tx.conn, ctx.actor, new.canvas)?;
            at_most(LINE, &new.say, "A summary", "Use a shorter summary.")?;
            check_note(tx.conn, new.canvas, new.note)?;
            let size = new.size.map(fits).transpose()?;
            let old = thing(tx.conn, new.canvas, &new.name)?.filter(|item| !item.gone);
            if new.as_new && old.is_some() {
                return Err(invalid(
                    "That name is already on the canvas. Rename the file and drop it again.",
                ));
            }
            if old.is_none() && new.name.trim_start().starts_with('#') {
                return Err(invalid(
                    "That screen isn’t on this canvas. Check its number.",
                ));
            }
            if let Some(item) = &old {
                if item.body["type"] != "frame" {
                    return Err(CoreError::Invalid(format!(
                        "#{} isn’t a screen. Choose another name.",
                        item.n
                    )));
                }
                check_reservation(tx, new.canvas, item)?;
                if let Some((id, _)) = html_of(item)
                    && new.seen.is_none_or(|seen| seen < item.change)
                {
                    let there = kept(tx.conn, id)?;
                    let (by, change) =
                        super::undo::shown_since(tx.conn, new.canvas, item, there.change)?;
                    has_seen(tx, &canvas, item, (&by, change), new.seen)?;
                }
            }
            let mut page = match (whole, &new.part) {
                (Some(whole), _) => whole,
                (None, part) => {
                    let (_, there) = screen(tx.conn, new.canvas, &new.name)?;
                    let part = html::meant(&there.parts, part.as_deref().unwrap_or_default())?;
                    html::with_part(&there.html, &part.path, &new.html)?
                }
            };
            if let Some((id, _)) = old.as_ref().and_then(html_of) {
                let previous = kept(tx.conn, id)?;
                html::keep_hand(&previous, &mut page, ctx.actor == Actor::Owner)?;
                page.from_file = previous.from_file;
            }
            let say = if new.say.trim().is_empty() {
                match (&old, &new.part) {
                    (Some(item), Some(_)) => format!("Changed a part of {}", item.name),
                    (Some(item), None) if html_of(item).is_some() => {
                        format!("Made a new version of {}", item.name)
                    }
                    (Some(item), None) => format!("Made {}", item.name),
                    (None, _) => format!("Added the screen {}", new.name.trim()),
                }
            } else {
                new.say.clone()
            };
            put(
                tx,
                &canvas,
                old.as_ref(),
                (&new.name, size),
                &page,
                (&say, new.note),
            )
        })
    }

    /// One undoable version, or none when the steps cancel each other out.
    pub fn change_part(
        &self,
        ctx: &Ctx,
        change: ChangePart,
    ) -> Result<Option<ScreenSaved>, CoreError> {
        only_the_owner(ctx)?;
        self.write(ctx, "change_part", &change, |tx| {
            let canvas = get(tx.conn, ctx.actor, change.canvas)?;
            let (item, there) = screen(tx.conn, change.canvas, &format!("#{}", change.thing))?;
            let version = html_of(&item).ok_or_else(|| no_html(item.n))?.1;
            let original = if version == change.version {
                None
            } else {
                Some(version_of(
                    tx.conn,
                    change.canvas,
                    &item,
                    Some(change.version),
                )?)
            };
            let Some((page, separate)) =
                html::edited(original.as_ref().unwrap_or(&there), &there, &change.edits)?
            else {
                return Ok(None);
            };
            let details = change
                .edits
                .iter()
                .map(html::description)
                .collect::<Vec<_>>()
                .join(", ");
            let mut say = format!(
                "Changed by hand on #{} · {}",
                item.n,
                crate::search::cut(&details, 800)
            );
            if separate {
                say.push_str(&format!(
                    ". Kept version {version} separately. These edits started on version {}.",
                    change.version
                ));
            }
            let mut saved = put(tx, &canvas, Some(&item), ("", None), &page, (&say, None))?;
            saved.separate = separate.then_some(version);
            // Keep only numbers here. The text belongs to the canvas and is
            // read after checking access again, even for a delayed notice.
            if let Some(by) = designer(tx.conn, there.id)? {
                tx.conn.execute(
                    "INSERT INTO settings(key,value) SELECT ?1 || id,id FROM canvas_screens
                    WHERE canvas_id=?2 AND n=?3 AND version=?4",
                    params![format!("hand:{by}:"), change.canvas, item.n, saved.version],
                )?;
            }
            Ok(Some(saved))
        })
    }

    /// An older version becomes the newest one. The versions between stay.
    pub fn screen_back(
        &self,
        ctx: &Ctx,
        canvas: i64,
        n: u32,
        version: u32,
        seen: Option<u32>,
    ) -> Result<ScreenSaved, CoreError> {
        only_the_owner(ctx)?;
        self.write(ctx, "screen_back", &(canvas, n, version, seen), |tx| {
            let place = get(tx.conn, ctx.actor, canvas)?;
            let item = is_there(tx.conn, canvas, &format!("#{n}"))?;
            let now = html_of(&item).map(|(_, version)| version);
            if seen.is_some() && seen != now {
                return Err(invalid(
                    "The screen changed. Review the current version before trying again.",
                ));
            }
            let there = version_of(tx.conn, canvas, &item, Some(version))?;
            let mut page = html::read(&there.html)?;
            html::carry(&there, &mut page);
            page.missing_links = there.missing_links;
            let say = format!("Went back to version {version} of {}", item.name);
            put(tx, &place, Some(&item), ("", None), &page, (&say, None))
        })
    }

    pub fn screen_view(
        &self,
        actor: Actor,
        canvas: i64,
        said: &str,
        version: Option<u32>,
        part: Option<&str>,
    ) -> Result<ScreenView, CoreError> {
        self.read(|conn| {
            let place = get(conn, actor, canvas)?;
            // A version that was picked can still be read after its screen was deleted.
            let item = match version {
                Some(_) => thing(conn, canvas, said)?.ok_or_else(not_here)?,
                None => is_there(conn, canvas, said)?,
            };
            let there = version_of(conn, canvas, &item, version)?;
            let stood = Some(stood(conn, canvas, &item, &there)?);
            let current = html_of(&item).map(|(id, _)| id);
            let mut statement = conn.prepare(
                "SELECT version,author,at,change_no FROM canvas_screens WHERE canvas_id=?1 AND (n=?2 OR id=?3) ORDER BY version",
            )?;
            let mut rows = statement.query(params![canvas, item.n, current])?;
            let mut versions = Vec::new();
            while let Some(row) = rows.next()? {
                versions.push(ScreenVersion {
                    version: row.get(0)?,
                    by: shown(conn, row.get(1)?)?,
                    at: row.get(2)?,
                    change: row.get(3)?,
                });
            }
            let version = conn.query_row(
                "SELECT version FROM canvas_screens WHERE id=?1",
                [there.id],
                |r| r.get(0),
            )?;
            let more_parts = html::has_more_parts(&there.html, there.parts.len());
            let html = match part {
                Some(part) => html::of_part(&there.html, &html::meant(&there.parts, part)?.path)?,
                None => there.html,
            };
            Ok(ScreenView {
                outside: place.row.outside || there.from_file,
                by: designer(conn, there.id)?.map(|by| shown(conn, by)).transpose()?,
                thing: item.n,
                name: item.name,
                change: place.row.change,
                version,
                html,
                parts: there.parts,
                missing_links: (!there.missing_links.is_empty()).then_some(there.missing_links),
                versions,
                stood,
                beside: None,
                more_parts,
            })
        })
    }

    /// The same, and which of its parts is which in another version or another screen there.
    pub fn screen_beside(
        &self,
        actor: Actor,
        canvas: i64,
        said: &str,
        version: Option<u32>,
        (other, its): (u32, u32),
    ) -> Result<ScreenView, CoreError> {
        let mut view = self.screen_view(actor, canvas, said, version, None)?;
        let before = self.screen_view(actor, canvas, &format!("#{other}"), Some(its), None)?;
        let mut beside: Vec<Option<String>> = vec![None; view.parts.len()];
        let found: Vec<_> = before
            .parts
            .iter()
            .map(|part| (part, super::find_again(part, &view.parts)))
            .collect();
        // A name or an ID says more than equal words, and a likely match never takes the place of
        // a certain one.
        let is_named = |one: &ScreenPart, other: &ScreenPart| {
            let same = |a: &Option<String>, b: &Option<String>| {
                a == b && a.as_ref().is_some_and(|said| !said.trim().is_empty())
            };
            same(&one.name, &other.name) || same(&one.id, &other.id)
        };
        for turn in 0..3 {
            for (part, (at, how)) in &found {
                if let Some(at) = at
                    && turn
                        == match how {
                            _ if is_named(part, &view.parts[*at]) => 0,
                            Found::Sure => 1,
                            _ => 2,
                        }
                    && beside[*at].is_none()
                {
                    beside[*at] = Some(part.path.clone());
                }
            }
        }
        view.beside = Some(beside);
        Ok(view)
    }

    /// The same for a file that leaves Nonlinear.
    pub fn screen_to_save(
        &self,
        actor: Actor,
        canvas: i64,
        said: &str,
        version: Option<u32>,
        part: Option<&str>,
    ) -> Result<ScreenView, CoreError> {
        let view = self.screen_view(actor, canvas, said, version, part)?;
        html::may_be_saved(&view.html)?;
        Ok(view)
    }

    /// A picture beside what is there. The name of one that is there means another picture in its place.
    pub fn put_picture(&self, ctx: &Ctx, new: PutPicture) -> Result<Drawn, CoreError> {
        let checked = self.checked(&new.sha);
        let size = match new.size {
            Some(size) => Some(size),
            None => self
                .blob_for(ctx.actor, &new.sha, false)
                .ok()
                .and_then(|blob| std::fs::File::open(blob.path).ok())
                .and_then(|file| {
                    use std::io::Read;
                    let mut first = Vec::new();
                    file.take(1024 * 1024).read_to_end(&mut first).ok()?;
                    picture_size(&first)
                }),
        };
        self.write_naming(ctx, "canvas_picture", &new, &[&*new.sha], |tx| {
            let (id, created) = match &new.canvas {
                nonlinear_wire::PictureOn::Canvas(id) => (*id, None),
                nonlinear_wire::PictureOn::New { issue } => {
                    only_the_owner(ctx)?;
                    let id = super::create(tx, &nonlinear_wire::NewCanvas {
                        of: nonlinear_wire::CanvasOf::Issue(issue.clone()),
                        title: new.name.clone(),
                    })?;
                    (id, Some((id, tx.conn.last_insert_rowid())))
                }
            };
            let canvas = get(tx.conn, ctx.actor, id)?;
            at_most(LINE, &new.say, "A summary", "Use a shorter summary.")?;
            check_note(tx.conn, id, new.note)?;
            let Some((w, h)) = size.filter(|(w, h)| *w > 0 && *h > 0) else {
                // If there is no such file, that is what it says.
                crate::files::whole_file(tx.conn, self.dir(), &new.sha, checked)?;
                return Err(invalid(
                    "Send a PNG, JPEG, or GIF. For other formats, include the dimensions with --size, such as --size 800x600.",
                ));
            };
            let old = thing(tx.conn, id, &new.name)?.filter(|item| !item.gone);
            let mut save = Save::new(tx, &canvas)?;
            // All of it is kept, and it can be pulled bigger.
            let share = (f64::from(w.max(h)) / 1440.).max(1.);
            let item = match &old {
                Some(item) if item.body["type"] == "image" => {
                    if item.change > new.seen.unwrap_or(0) && item.by != ctx.actor.author()? {
                        return Err(CoreError::Changed {
                            what: format!("Picture #{} on canvas {}", item.n, id),
                            field: Field::Body,
                            now: json!({"thing":item.n,"by":shown(tx.conn, item.by.clone())?,"change":canvas.row.change,"screen":true}),
                            asked: None,
                        });
                    }
                    let mut item = item.clone();
                    // It keeps its place and its width, and gets the shape of the new one.
                    let wide = item.body["width"].as_f64().unwrap_or(f64::from(w));
                    item.body["height"] = json!(wide * f64::from(h) / f64::from(w));
                    item.body["fileId"] = json!(new.sha);
                    if let Some(body) = item.body.as_object_mut() {
                        body.remove("crop");
                        if let Some(data) = body.get_mut("customData").and_then(Value::as_object_mut) {
                            data.remove("touched");
                        }
                    }
                    item
                }
                Some(item) => {
                    return Err(CoreError::Invalid(format!(
                        "#{} isn’t a picture. Choose another name.",
                        item.n
                    )));
                }
                None => {
                    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
                    let small = |side: u32| ((f64::from(side) / share).round() as u32).max(1);
                    let more = json!({"type":"image","fileId":new.sha,"status":"saved"});
                    beside(&mut save, id, &new.name, (small(w), small(h)), more)?
                }
            };
            save.put(old.as_ref(), item)?;
            self.keep_canvas_file(tx, id, 0, &new.sha, checked)?;
            let say = if new.say.trim().is_empty() {
                format!("Added the picture {}", new.name.trim())
            } else {
                new.say.clone()
            };
            let mut drawn = save.finish(&say, new.note, None)?;
            drawn.created = created;
            Ok(drawn)
        })
    }

    /// Puts an empty screen there for each version that is asked for, and writes one note to each
    /// agent. All of it or nothing: a screen that waits for somebody who never heard of it would
    /// stay empty for good.
    pub fn ask_screens(&self, ctx: &Ctx, ask: AskScreens) -> Result<ScreensAsked, CoreError> {
        only_the_owner(ctx)?;
        self.write(ctx, "ask_screens", &ask, |tx| {
            let canvas = get(tx.conn, ctx.actor, ask.canvas)?;
            let size = fits(ask.size)?;
            if ask.who.is_empty() || ask.who.len() > MOST {
                return Err(CoreError::Invalid(format!(
                    "Ask for 1 to {MOST} alternatives at a time."
                )));
            }
            let mut save = Save::new(tx, &canvas)?;
            let names: Vec<Option<String>> = tx
                .conn
                .prepare("SELECT name_key FROM canvas_things WHERE canvas_id=?1 AND NOT gone")?
                .query_map([ask.canvas], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            let taken: HashSet<String> = names.into_iter().flatten().collect();
            let mut free = (0..)
                .map(|n| format!("Alternative {}", letters(n)))
                .filter(|name| !taken.contains(&name_key(name)));
            let mut asked: BTreeMap<String, Vec<On>> = BTreeMap::new();
            let (mut things, mut areas) = (Vec::new(), Vec::new());
            for name in &ask.who {
                let who = crate::notes::member(tx.conn, |who| canvas.allowed(tx.conn, who), name)?;
                let Some(crew) = who.crew else {
                    return Err(invalid("Choose an agent."));
                };
                let author = Actor::Crew(crew).author()?;
                let called = free.next().unwrap_or_default();
                let item = beside(
                    &mut save,
                    ask.canvas,
                    &called,
                    size,
                    json!({"type":"frame","customData":{"asked":author,"asked_at":tx.now}}),
                )?;
                let place = |key: &str| item.body[key].as_f64().unwrap_or_default();
                areas.push((place("x"), place("y")));
                things.push(item.n);
                let on = On {
                    thing: item.n,
                    within: nonlinear_wire::Area {
                        x: 0.,
                        y: 0.,
                        w: 1.,
                        h: 1.,
                    },
                    part: None,
                    preview: None,
                    html: None,
                };
                asked.entry(author).or_default().push(on);
                save.put(None, item)?;
            }
            let count = things.len();
            let what = if count == 1 {
                "a screen".to_owned()
            } else {
                format!("{count} alternatives")
            };
            let change = save
                .finish(&format!("Asked for {what}"), None, None)?
                .change;
            // An agent has to know what they are alternatives to, and the note only lies on the new ones.
            let text = match &ask.of {
                Some(of) => {
                    let item = is_there(tx.conn, ask.canvas, &format!("#{}", of.thing))?;
                    let screen = format!("#{} “{}”", item.n, item.name);
                    let part = match (&of.part, parts_now(tx.conn, &item)?) {
                        (Some(part), Some((_, parts))) => {
                            format!(
                                "the {} on {screen}. Keep the rest as it is",
                                meant(&parts, part)?.called()
                            )
                        }
                        _ => screen,
                    };
                    format!("{}\n\nMake alternatives to {part}.", ask.text.trim())
                }
                None => ask.text.trim().to_owned(),
            };
            let mut notes = Vec::new();
            // One note for each agent, in this order: `waits::request` goes by it.
            for (author, on) in asked {
                let (left, top) = areas
                    .iter()
                    .fold((f64::INFINITY, f64::INFINITY), |(x, y), at| {
                        (x.min(at.0), y.min(at.1))
                    });
                let area = nonlinear_wire::Area {
                    x: left,
                    y: top,
                    w: areas.iter().fold(0_f64, |right, at| right.max(at.0)) + f64::from(size.0)
                        - left,
                    h: f64::from(size.1),
                };
                let pin = PinnedTo::Canvas {
                    canvas: ask.canvas,
                    spot: Spot {
                        change,
                        mark: CanvasMark::Box(area),
                        on,
                    },
                };
                notes.push(crate::notes::add_for(
                    tx,
                    &get(tx.conn, ctx.actor, ask.canvas)?,
                    &pin,
                    &text,
                    Some(&author),
                )?);
            }
            Ok(ScreensAsked { things, notes })
        })
    }
}

/// A to Z, then AA. A version is the same screen later and has a number. Another idea has letters.
fn letters(mut n: u32) -> String {
    let mut text = String::new();
    loop {
        text.insert(
            0,
            char::from(b'A' + u8::try_from(n % 26).unwrap_or_default()),
        );
        if n < 26 {
            return text;
        }
        n = n / 26 - 1;
    }
}

fn only_the_owner(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor == Actor::Owner {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Only the owner can do this. Send a new version of the screen instead.".into(),
    ))
}

/// One version of a screen: the one that shows now, if nothing is said.
pub(super) fn version_of(
    conn: &Connection,
    canvas: i64,
    item: &CanvasThing,
    version: Option<u32>,
) -> Result<Kept, CoreError> {
    let current = html_of(item);
    let id = match (version, current) {
        (None, Some((id, _))) => Some(id),
        (Some(version), Some((id, now))) if version == now => Some(id),
        (Some(version), _) => conn
            .query_row(
                "SELECT id FROM canvas_screens WHERE canvas_id=?1 AND n=?2 AND version=?3",
                params![canvas, item.n, version],
                |r| r.get(0),
            )
            .optional()?,
        (None, None) => None,
    };
    let id = id.ok_or_else(|| {
        CoreError::Invalid(format!(
            "#{} has no {} yet.",
            item.n,
            version.map_or("HTML".into(), |version| format!("version {version}"))
        ))
    })?;
    kept(conn, id)
}
