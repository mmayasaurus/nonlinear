//! Screens that somebody was asked to make. Waiting for one always ends with a reason: the screen came,
//! somebody stopped it and said why, or the one who was asked is gone. The reason stands in the body
//! of the frame, so an undo takes the end back like any other change. What comes late is never
//! lost: it still fills the frame, as long as nobody else was asked for it.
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

/// After this long without the screen anybody may fill it. Whoever was asked still may, too.
const LONG: Ms = 24 * 60 * 60_000;

/// Since when somebody waits for it. Nothing for a screen that an older version asked for.
pub(super) fn since(item: &CanvasThing) -> Option<Ms> {
    item.body["customData"]["asked_at"].as_i64()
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
pub(super) fn is_kept_for(tx: &Tx, item: &CanvasThing, who: &str) -> Result<bool, CoreError> {
    if since(item).is_some_and(|at| tx.now - at >= LONG) {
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

/// The note with which the owner asked for this frame: the last one. Its number and its words.
fn request(conn: &Connection, canvas: i64, thing: u32) -> Result<Option<(i64, String)>, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT id,body FROM notes n WHERE pin_kind='canvas' AND pin_ref=?1 AND trashed_at IS NULL
             AND author='owner' AND for_who LIKE 'crew:%' AND EXISTS(
                 SELECT 1 FROM json_each(n.pin,'$.canvas.spot.on') WHERE value ->> 'thing'=?2)
             AND EXISTS(SELECT 1 FROM events e JOIN events mine ON mine.step=e.step
                 WHERE e.kind='note.add' AND e.after ->> 'note'=n.id
                 AND mine.op IN ('ask_screens','ask_instead') AND mine.kind='canvas.change')
             ORDER BY id DESC LIMIT 1",
        )?
        .query_row((canvas, thing), |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?)
}

impl Store {
    /// Ends the waiting for a screen, with the reason. The owner can, and the agent that was asked. The
    /// empty frame stays.
    pub fn end_wait(
        &self,
        ctx: &Ctx,
        canvas: i64,
        thing: &str,
        why: &str,
    ) -> Result<Drawn, CoreError> {
        self.write(ctx, "canvas_release", &(canvas, thing, why), |tx| {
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
            if let Some((note, _)) = request(tx.conn, canvas, item.n)? {
                crate::notes::reply_with(tx, &place, note, &format!("{say}: {why}"))?;
            }
            Ok(done)
        })
    }

    /// Asks somebody else for a screen that is still empty, in the words of the first request. Answers
    /// the number of the note.
    pub fn ask_instead(&self, ctx: &Ctx, ask: AskInstead) -> Result<i64, CoreError> {
        self.write(ctx, "ask_instead", &ask, |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden("Only the owner can do this.".into()));
            }
            let canvas = get(tx.conn, ctx.actor, ask.canvas)?;
            let item = is_there(tx.conn, ask.canvas, &format!("#{}", ask.thing))?;
            if html_of(&item).is_some() {
                return Err(CoreError::Invalid(format!(
                    "{} is there by now. Nobody else has to make it.",
                    item.name
                )));
            }
            let (_, text) = request(tx.conn, ask.canvas, item.n)?.ok_or_else(|| {
                invalid("The first request is gone. Ask for a new version instead.")
            })?;
            let who = crate::notes::member(tx.conn, |who| canvas.allowed(tx.conn, who), &ask.who)?;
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
            crate::notes::add_for(tx, &canvas, &pin, &text, Some(&author))
        })
    }
}
