//! Marks are separate from the drawing. Keep the original coordinates even if
//! the thing disappears, so undo can bring its pin back too.
use nonlinear_wire::{Area, CanvasMark, CanvasThing, Found, Spot};
use rusqlite::Connection;

use super::{Canvas, thing};
use crate::CoreError;

// A turned shape takes the middle of the mark along. The mark itself stays upright, as in the
// window (`marks.ts`).
fn bounds(item: &CanvasThing, within: &Area) -> Area {
    let number = |key: &str| item.body[key].as_f64().unwrap_or_default();
    let (width, height) = (number("width"), number("height"));
    let (w, h) = (width * within.w, height * within.h);
    let (sin, cos) = number("angle").sin_cos();
    let dx = width * (within.x + within.w / 2. - 0.5);
    let dy = height * (within.y + within.h / 2. - 0.5);
    Area {
        x: number("x") + width / 2. + dx * cos - dy * sin - w / 2.,
        y: number("y") + height / 2. + dx * sin + dy * cos - h / 2.,
        w,
        h,
    }
}

pub(crate) fn check(
    conn: &Connection,
    canvas: &Canvas,
    spot: &Spot,
) -> Result<Option<String>, CoreError> {
    if spot.change < 0
        || spot.change > canvas.row.change
        || spot.on.len() > 8
        || matches!(&spot.mark,CanvasMark::Loop(points) if points.is_empty())
    {
        return Err(CoreError::Invalid(
            "Choose a spot on up to eight shapes.".into(),
        ));
    }
    let mut made_by = None;
    for on in &spot.on {
        let a = &on.within;
        if [a.x, a.y, a.w, a.h].iter().any(|v| !(0.0..=1.).contains(v))
            || a.x + a.w > 1.000001
            || a.y + a.h > 1.000001
        {
            return Err(CoreError::Invalid("Keep the mark within the shape.".into()));
        }
        let item = thing(conn, canvas.row.id, &format!("#{}", on.thing))?
            .filter(|i| !i.gone && i.change <= spot.change)
            .ok_or_else(|| {
                CoreError::Invalid("The shape changed. Check the spot and try again.".into())
            })?;
        if made_by.is_none() {
            made_by = Some(conn.query_row(
                "SELECT e.actor FROM canvas_changes c JOIN events e ON c.event=e.id
                WHERE c.canvas_id=?1 AND EXISTS (SELECT 1 FROM json_each(c.things) WHERE value=?2) ORDER BY c.n LIMIT 1",
                (canvas.row.id, item.n),
                |r| r.get(0),
            )?);
        }
    }
    Ok(made_by)
}

pub(crate) fn locate(conn: &Connection, id: i64, spot: &mut Spot) -> Result<Found, CoreError> {
    let mut area: Option<Area> = None;
    let mut found = Found::Sure;
    for on in &spot.on {
        let Some(item) = thing(conn, id, &format!("#{}", on.thing))? else {
            return Ok(Found::Lost);
        };
        // A removed shape still gives the last place the note was seen.
        if item.gone {
            found = Found::Lost;
        }
        let next = bounds(&item, &on.within);
        area = Some(match area {
            None => next,
            Some(a) => {
                let (x, y) = (a.x.min(next.x), a.y.min(next.y));
                Area {
                    x,
                    y,
                    w: (a.x + a.w).max(next.x + next.w) - x,
                    h: (a.y + a.h).max(next.y + next.h) - y,
                }
            }
        });
    }
    let Some(a) = area else {
        return Ok(Found::Sure);
    };
    match &mut spot.mark {
        CanvasMark::Point { x, y } => {
            *x = a.x;
            *y = a.y;
        }
        CanvasMark::Box(rect) => *rect = a,
        CanvasMark::Loop(points) => {
            let range = |axis: fn(&(f64, f64)) -> f64| {
                points
                    .iter()
                    .map(axis)
                    .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), v| {
                        (lo.min(v), hi.max(v))
                    })
            };
            let (left, right) = range(|p| p.0);
            let (top, bottom) = range(|p| p.1);
            for (x, y) in points {
                *x = a.x + (*x - left) * a.w / (right - left).max(f64::EPSILON);
                *y = a.y + (*y - top) * a.h / (bottom - top).max(f64::EPSILON);
            }
        }
    }
    Ok(found)
}
