//! What may be seen of a canvas right now, for an agent that wants a picture or measurements of it.
//! A window makes those, and that takes a moment. So this is asked before, and once more before
//! anything is given out.
use nonlinear_wire::{Area, CanvasMark, Found, On, ProjectLook, Spot};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value;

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
    /// The last change of the whole canvas.
    pub newest: i64,
    pub look: Option<ProjectLook>,
    /// It is a screen with HTML.
    pub html: bool,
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

/// The corners of a shape on the canvas. A line can go to the left or up from where it begins, and
/// any shape can be turned around its middle.
fn corners(body: &Value) -> [(f64, f64); 4] {
    let side = |key: &str| body[key].as_f64().unwrap_or_default();
    let (mut from, mut to) = ((0., 0.), (side("width"), side("height")));
    let points: Vec<(f64, f64)> = body["points"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|point| Some((point[0].as_f64()?, point[1].as_f64()?)))
        .collect();
    if let Some(first) = points.first() {
        (from, to) = (*first, *first);
        for (x, y) in &points {
            from = (from.0.min(*x), from.1.min(*y));
            to = (to.0.max(*x), to.1.max(*y));
        }
    }
    let (middle_x, middle_y) = ((from.0 + to.0) / 2., (from.1 + to.1) / 2.);
    let (sin, cos) = side("angle").sin_cos();
    [from, (to.0, from.1), to, (from.0, to.1)].map(|(x, y)| {
        let (dx, dy) = (x - middle_x, y - middle_y);
        (
            side("x") + middle_x + dx * cos - dy * sin,
            side("y") + middle_y + dx * sin + dy * cos,
        )
    })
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
                    "{what} has been updated since change {seen}. Review the latest version, then retry with --seen {changed}."
                )));
            }
            let by = match &item {
                Some(item) => screens::made_by(conn, item)?,
                None => None,
            };
            let file = match item.as_ref().and_then(screens::html_of) {
                Some((id, _)) => screens::from_file(conn, id)?,
                None => false,
            };
            Ok(CanvasTarget {
                html: item.as_ref().is_some_and(screens::has_html),
                thing: item.map(|item| item.n),
                changed,
                newest: canvas.row.change,
                look: look::of_project(conn, canvas.project)?,
                by: by.map(|by| shown(conn, by)).transpose()?,
                outside: canvas.row.outside || file,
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
                for (x, y) in corners(&item.body) {
                    (left, top) = (left.min(x), top.min(y));
                    (right, bottom) = (right.max(x), bottom.max(y));
                }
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
