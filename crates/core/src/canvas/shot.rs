//! What may be seen of a canvas right now, for an agent that wants a picture or measurements of it.
//! A window makes those, and that takes a moment. So this is asked before, and once more before
//! anything is given out.
use nonlinear_wire::{Area, CanvasMark, Found, On, ProjectLook, Spot};
use rusqlite::{Connection, OptionalExtension, params};

use super::{get, look, screens, spots, thing};
use crate::views::shown;
use crate::{Actor, CoreError, Store};

/// Around what is selected, as around the spot of a note.
const MARGIN: f64 = 24.;

#[derive(Debug)]
pub struct CanvasTarget {
    /// Its number. Nothing is the whole canvas.
    pub thing: Option<u32>,
    /// The last change that it was in.
    pub changed: i64,
    pub look: Option<ProjectLook>,
    /// Who made the screen.
    pub by: Option<String>,
    pub outside: bool,
}

fn changed(conn: &Connection, canvas: i64, n: u32) -> Result<i64, CoreError> {
    let sql = "SELECT c.n FROM canvas_changes c WHERE c.canvas_id=?1
        AND EXISTS(SELECT 1 FROM json_each(c.things) WHERE value=?2) ORDER BY c.n DESC LIMIT 1";
    let last: Option<i64> = conn
        .prepare_cached(sql)?
        .query_row(params![canvas, n], |r| r.get(0))
        .optional()?;
    Ok(last.unwrap_or_default())
}

impl Store {
    /// `said`: the number or name of one thing. `html`: it has to be a screen with HTML.
    pub fn canvas_target(
        &self,
        actor: Actor,
        id: i64,
        said: Option<&str>,
        html: bool,
        seen: Option<i64>,
    ) -> Result<CanvasTarget, CoreError> {
        self.read(|conn| {
            let canvas = get(conn, actor, id)?;
            let item = said
                .map(|said| match html {
                    true => screens::screen(conn, id, said).map(|(item, _)| item),
                    false => screens::is_there(conn, id, said),
                })
                .transpose()?;
            // An empty one would be a picture of nothing.
            if let Some(item) = &item
                && screens::waits_for(item).is_some()
            {
                return Err(screens::no_html(item.n));
            }
            let is_empty = || {
                let sql = "SELECT NOT EXISTS(SELECT 1 FROM canvas_things WHERE canvas_id=?1 AND NOT gone)";
                conn.query_row(sql, [id], |r| r.get::<_, bool>(0))
            };
            if item.is_none() && is_empty()? {
                return Err(CoreError::Invalid(format!(
                    "Nothing is drawn on canvas {id} yet."
                )));
            }
            let changed = match &item {
                Some(item) => changed(conn, id, item.n)?,
                None => canvas.row.change,
            };
            if let Some(seen) = seen
                && seen < changed
            {
                let what = item
                    .as_ref()
                    .map_or_else(|| format!("Canvas {id}"), |item| format!("#{}", item.n));
                return Err(CoreError::Invalid(format!(
                    "{what} changed at change {changed}, after the {seen} that you saw. Read it \
                     again, then use --seen {changed}."
                )));
            }
            let by = match &item {
                Some(item) => screens::made_by(conn, item)?,
                None => None,
            };
            Ok(CanvasTarget {
                thing: item.map(|item| item.n),
                changed,
                look: look::of_project(conn, canvas.project)?,
                by: by.map(|by| shown(conn, by)).transpose()?,
                outside: canvas.row.outside,
            })
        })
    }

    /// What is still there of what the owner selected, with each part where it is by now. A part that
    /// isn't surely the same one is left out, and its screen stays.
    pub fn pointed(&self, actor: Actor, id: i64, on: Vec<On>) -> Result<Vec<On>, CoreError> {
        self.read(|conn| {
            get(conn, actor, id)?;
            let mut there = Vec::new();
            for mut one in on {
                let item = thing(conn, id, &format!("#{}", one.thing))?;
                if item.is_none_or(|item| item.gone) {
                    continue;
                }
                let mut spot = Spot {
                    change: 0,
                    mark: CanvasMark::Whole,
                    on: vec![one.clone()],
                };
                match spots::locate(conn, id, &mut spot)? {
                    Found::Sure => one = spot.on.remove(0),
                    Found::Guess | Found::Lost => (one.part, one.html) = (None, None),
                }
                there.push(one);
            }
            Ok(there)
        })
    }

    /// The place on the canvas around several things.
    pub fn around_things(&self, actor: Actor, id: i64, all: &[u32]) -> Result<Area, CoreError> {
        self.read(|conn| {
            get(conn, actor, id)?;
            let (mut left, mut top) = (f64::INFINITY, f64::INFINITY);
            let (mut right, mut bottom) = (f64::NEG_INFINITY, f64::NEG_INFINITY);
            for n in all {
                let item = screens::is_there(conn, id, &format!("#{n}"))?;
                let side = |key: &str| item.body[key].as_f64().unwrap_or_default();
                let (x, y) = (side("x"), side("y"));
                (left, top) = (left.min(x), top.min(y));
                right = right.max(x + side("width"));
                bottom = bottom.max(y + side("height"));
            }
            Ok(Area {
                x: left - MARGIN,
                y: top - MARGIN,
                w: right - left + 2. * MARGIN,
                h: bottom - top + 2. * MARGIN,
            })
        })
    }
}
