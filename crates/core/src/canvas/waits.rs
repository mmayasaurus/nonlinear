//! Screens that somebody was asked to make. Waiting for one always ends with a reason: the screen came,
//! somebody stopped it and said why, or the one who was asked is gone. The reason stands in the body
//! of the frame, so an undo takes the end back like any other change. What comes late is never
//! lost: it still fills the frame, as long as nobody else was asked for it.
use std::collections::BTreeSet;

use nonlinear_wire::{
    Area, AskInstead, CanvasMark, CanvasThing, Drawn, On, PinnedTo, Spot, WaitEnded,
};
use rusqlite::{Connection, OptionalExtension};
use serde_json::{Value, json};

use super::draw::{Save, invalid};
use super::screens::{html_of, is_there, waits_for};
use super::{Canvas, get};
use crate::sizes::{LINE, at_most};
use crate::{Actor, CoreError, Ctx, Ms, Store, Tx, views::shown};

/// What the body of a frame says about waiting. No window may change any of it.
pub(super) const KEPT: [&str; 3] = ["asked", "asked_at", "ended"];

/// Whom it waits for is not a part of how the canvas looked. Somebody else can have been asked since.
pub(super) fn keep(now: &CanvasThing, item: &mut CanvasThing) {
    for key in KEPT {
        let its = &now.body["customData"][key];
        if let Some(own) = item.body["customData"].as_object_mut() {
            own.remove(key);
            if !its.is_null() {
                own.insert(key.into(), its.clone());
            }
        }
    }
}

/// After this long without the screen anybody may fill it. Whoever was asked still may, too.
const LONG: Ms = 24 * 60 * 60_000;

/// Since when somebody waits for it. An older version asked without writing that down. Then it is the
/// time of the change that asked. If that can’t be found, it is the last change of the frame.
pub(super) fn since(
    conn: &Connection,
    canvas: i64,
    item: &CanvasThing,
) -> Result<Option<Ms>, CoreError> {
    if let Some(at) = item.body["customData"]["asked_at"].as_i64() {
        return Ok(Some(at));
    }
    if waits_for(item).is_none() {
        return Ok(None);
    }
    Ok(conn
        .prepare_cached(
            "SELECT e.at FROM canvas_changes c JOIN events e ON e.id=c.event
             WHERE c.canvas_id=?1 AND (c.n=?3 OR (e.op='ask_screens' AND EXISTS(
                 SELECT 1 FROM json_each(c.things) WHERE value=?2)))
             ORDER BY e.op='ask_screens' DESC,c.n DESC LIMIT 1",
        )?
        .query_row((canvas, item.n, item.change), |r| r.get(0))
        .optional()?)
}

/// Why nobody makes it anymore.
pub(super) fn ended(conn: &Connection, item: &CanvasThing) -> Result<Option<WaitEnded>, CoreError> {
    let ended = &item.body["customData"]["ended"];
    let text = |key: &str| ended[key].as_str().map(str::to_owned);
    let (Some(who), Some(by), Some(why)) = (text("who"), text("by"), text("why")) else {
        return Ok(None);
    };
    Ok(Some(WaitEnded {
        who: shown(conn, who)?,
        by: shown(conn, by)?,
        why,
    }))
}

/// Whether it is still only for the one who was asked.
pub(super) fn is_kept_for(
    tx: &Tx,
    canvas: i64,
    item: &CanvasThing,
    who: &str,
) -> Result<bool, CoreError> {
    if since(tx.conn, canvas, item)?.is_some_and(|at| tx.now - at >= LONG) {
        return Ok(false);
    }
    let Some(crew) = who.strip_prefix("crew:") else {
        return Ok(true);
    };
    Ok(tx
        .conn
        .prepare_cached("SELECT 1 FROM crew WHERE id=?1 AND trashed_at IS NULL")?
        .exists([crew])?)
}

/// Another frame on the canvas, with this said about waiting.
fn say_so(
    tx: &Tx,
    canvas: &Canvas,
    item: &CanvasThing,
    about: Value,
    say: &str,
) -> Result<Drawn, CoreError> {
    let mut new = item.clone();
    if !new.body["customData"].is_object() {
        new.body["customData"] = json!({});
    }
    if let Some(own) = new.body["customData"].as_object_mut() {
        for key in KEPT {
            own.remove(key);
        }
        own.extend(about.as_object().cloned().unwrap_or_default());
    }
    let mut save = Save::new(tx, canvas)?;
    save.put(Some(item), new)?;
    save.finish(say, None, None)
}

/// The frames that were asked for together with this note. Nothing for any other note, and nothing once it
/// was emptied: then no event says its number anymore.
pub(super) fn asked_for(conn: &Connection, note: i64) -> Result<Vec<u32>, CoreError> {
    let things: Option<String> = conn
        .prepare_cached(
            // Both were written in one step, so at the same time. Only for that is there an index, and the
            // joins stay in this order because of it.
            "SELECT mine.after -> '$.things' FROM notes n
             CROSS JOIN events e ON e.at=n.at AND e.kind='note.add' AND e.after ->> 'note'=n.id
             CROSS JOIN events mine ON mine.at=e.at AND mine.step=e.step AND mine.kind='canvas.change'
                 AND mine.op IN ('ask_screens','ask_instead')
             WHERE n.id=?1",
        )?
        .query_row([note], |r| r.get(0))
        .optional()?;
    Ok(match things {
        Some(things) => serde_json::from_str(&things)?,
        None => Vec::new(),
    })
}

/// How the owner asked for a frame the last time.
pub(super) struct Request {
    /// The note with which they did. Whoever stops, reminds or asks somebody else names it. Nothing once it
    /// was emptied from the trash.
    pub(super) note: Option<i64>,
    /// What it says, unless it is in the trash.
    words: Option<String>,
    at: Ms,
}

/// The last request for this frame, whatever became of its note, or the one before would count again. The
/// change that asked says which frames it was for, and it stays when a note is moved or emptied. `until`: the
/// last change that counts, for a canvas as it was.
pub(super) fn request(
    conn: &Connection,
    canvas: i64,
    thing: u32,
    until: i64,
) -> Result<Option<Request>, CoreError> {
    let last: Option<(Ms, i64, i64, String)> = conn
        .prepare_cached(
            // Each request wrote a note at the same time, and the row of that note always stays. So the notes
            // lead to the changes by an index. Which of them wrote which is asked below.
            "SELECT mine.at,mine.step,mine.after ->> 'change',mine.after -> '$.things' FROM notes n
             CROSS JOIN events mine ON mine.at=n.at AND mine.kind='canvas.change'
                 AND mine.op IN ('ask_screens','ask_instead') AND mine.after ->> 'canvas'=n.pin_ref
             WHERE n.pin_kind='canvas' AND n.pin_ref=?1 AND mine.after ->> 'change'<=?3 AND EXISTS(
                 SELECT 1 FROM json_each(mine.after,'$.things') WHERE value=?2)
             ORDER BY n.id DESC,mine.id DESC LIMIT 1",
        )?
        .query_row((canvas, thing, until), |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })
        .optional()?;
    let Some((at, step, change, things)) = last else {
        return Ok(None);
    };
    let mut notes: Vec<Request> = conn
        .prepare_cached(
            "SELECT e.after ->> 'note',iif(n.trashed_at IS NULL,n.body,NULL) FROM events e
             LEFT JOIN notes n ON n.id=e.after ->> 'note'
             WHERE e.at=?1 AND e.step=?2 AND e.kind='note.add' ORDER BY e.id",
        )?
        .query_map([at, step], |r| {
            Ok(Request {
                note: r.get(0)?,
                words: r.get(1)?,
                at,
            })
        })?
        .collect::<Result<_, _>>()?;
    if notes.len() < 2 {
        return Ok(notes.pop());
    }
    // Several agents were asked at once. Each has one note, in the order of `ask_screens`, and each frame
    // says whom it was for at that change.
    let things: Vec<u32> = serde_json::from_str(&things)?;
    let (mut agents, mut own) = (BTreeSet::new(), None);
    for n in things {
        let Some(item) = super::thing(conn, canvas, &format!("#{n}"))? else {
            continue;
        };
        let then = super::undo::thing_at(conn, canvas, item, change)?;
        if let Some(who) = waits_for(&then) {
            if n == thing {
                own = Some(who.to_owned());
            }
            agents.insert(who.to_owned());
        }
    }
    let place = own.and_then(|own| agents.iter().position(|who| *who == own));
    Ok(place
        .filter(|place| *place < notes.len())
        .map(|place| notes.swap_remove(place)))
}

/// A window or an agent that still goes by an older request changes nothing. One that was open all the
/// while still names a note that was emptied since. That one is the last request, too, if it was for the
/// agent of this frame: others can have been asked in the same moment.
fn is_current(
    conn: &Connection,
    canvas: i64,
    item: &CanvasThing,
    asked: i64,
) -> Result<(), CoreError> {
    let Some(last) = request(conn, canvas, item.n, i64::MAX)? else {
        return Ok(());
    };
    let own = &item.body["customData"];
    let agent = waits_for(item).or_else(|| own["ended"]["who"].as_str());
    let is_last = match last.note {
        Some(note) => note == asked,
        None => conn
            .prepare_cached(
                "SELECT 1 FROM notes WHERE id=?1 AND pin_kind='canvas' AND pin_ref=?2 AND at=?3
                 AND for_who=?4 AND emptied_at IS NOT NULL",
            )?
            .exists((asked, canvas, last.at, agent))?,
    };
    if is_last {
        return Ok(());
    }
    let place = match (last.note, last.words) {
        (Some(note), Some(_)) => format!(", in note {note}"),
        _ => String::new(),
    };
    Err(CoreError::Invalid(format!(
        "There is a newer request for {} (#{}) by now{place}. Look at the canvas and try again.",
        item.name, item.n
    )))
}

impl Store {
    /// Ends the waiting for a screen, with the reason. The owner can, and the agent that was asked. The
    /// empty frame stays. `asked`: the request that is meant.
    pub fn end_wait(
        &self,
        ctx: &Ctx,
        canvas: i64,
        thing: &str,
        why: &str,
        asked: Option<i64>,
    ) -> Result<Drawn, CoreError> {
        self.write(ctx, "canvas_release", &(canvas, thing, why, asked), |tx| {
            let place = get(tx.conn, ctx.actor, canvas)?;
            let why = why.trim();
            if why.is_empty() {
                return Err(invalid("Say why this screen won’t be made."));
            }
            at_most(LINE, why, "A reason", "Use a shorter reason.")?;
            let item = is_there(tx.conn, canvas, thing)?;
            let Some(who) = waits_for(&item).map(str::to_owned) else {
                return Err(CoreError::Invalid(format!(
                    "Nobody is making #{} right now.",
                    item.n
                )));
            };
            if let Some(asked) = asked {
                is_current(tx.conn, canvas, &item, asked)?;
            }
            let by = ctx.actor.author()?;
            if ctx.actor != Actor::Owner && by != who {
                return Err(CoreError::Invalid(format!(
                    "Only {} or the owner can say that #{} won’t be made.",
                    shown(tx.conn, who)?,
                    item.n
                )));
            }
            let say = format!("Stopped waiting for {}", item.name);
            let about = json!({"ended": {"who": who, "by": by, "why": why}});
            let done = say_so(tx, &place, &item, about, &say)?;
            // Whoever asked hears why it won’t come, and whoever was asked that they needn’t go on.
            if let Some(Request {
                note: Some(note),
                words: Some(_),
                ..
            }) = request(tx.conn, canvas, item.n, i64::MAX)?
            {
                crate::notes::reply_with(tx, &place, note, &format!("{say}: {why}"))?;
            }
            Ok(done)
        })
    }

    /// Asks somebody else for a screen that is still empty, in the words of the first request, and tells
    /// whoever was asked before. Without a name it reminds that one. Answers the number of the note.
    pub fn ask_instead(&self, ctx: &Ctx, ask: AskInstead) -> Result<i64, CoreError> {
        self.write(ctx, "ask_instead", &ask, |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden("Only the owner can do this.".into()));
            }
            let canvas = get(tx.conn, ctx.actor, ask.canvas)?;
            let item = is_there(tx.conn, ask.canvas, &format!("#{}", ask.thing))?;
            if html_of(&item).is_some() {
                return Err(CoreError::Invalid(format!(
                    "{} is already on the canvas. You don’t need to ask another agent.",
                    item.name
                )));
            }
            is_current(tx.conn, ask.canvas, &item, ask.request)?;
            let Some(Request {
                note: Some(first),
                words: Some(text),
                ..
            }) = request(tx.conn, ask.canvas, item.n, i64::MAX)?
            else {
                return Err(invalid(
                    "The original request is no longer available. Request a new version instead.",
                ));
            };
            let before = waits_for(&item).map(str::to_owned);
            let Some(who) = &ask.who else {
                if before.is_none() {
                    return Err(CoreError::Invalid(format!(
                        "Nobody is making #{} right now.",
                        item.n
                    )));
                }
                let say = "This screen is still empty. Please make it, or say why you can’t.";
                crate::notes::reply_with(tx, &canvas, first, say)?;
                return Ok(first);
            };
            let who = crate::notes::member(tx.conn, |who| canvas.allowed(tx.conn, who), who)?;
            let Some(crew) = who.crew else {
                return Err(invalid("Choose an agent."));
            };
            let author = Actor::Crew(crew).author()?;
            let about = json!({"asked": author, "asked_at": tx.now});
            let say = format!("Asked somebody else for {}", item.name);
            let change = say_so(tx, &canvas, &item, about, &say)?.change;
            let side = |key: &str| item.body[key].as_f64().unwrap_or_default();
            let mark = CanvasMark::Box(Area {
                x: side("x"),
                y: side("y"),
                w: side("width"),
                h: side("height"),
            });
            let on = vec![On {
                thing: item.n,
                within: Area {
                    x: 0.,
                    y: 0.,
                    w: 1.,
                    h: 1.,
                },
                part: None,
                preview: None,
                html: None,
            }];
            let pin = PinnedTo::Canvas {
                canvas: ask.canvas,
                spot: Spot { change, mark, on },
            };
            let canvas = get(tx.conn, ctx.actor, ask.canvas)?;
            let note = crate::notes::add_for(tx, &canvas, &pin, &text, Some(&author))?;
            if before.is_some_and(|before| before != author) {
                let say = format!(
                    "{} (#{}) was given to {} in note {note}. You don’t have to make it.",
                    item.name,
                    item.n,
                    shown(tx.conn, author)?
                );
                crate::notes::reply_with(tx, &canvas, first, &say)?;
            }
            Ok(note)
        })
    }
}
