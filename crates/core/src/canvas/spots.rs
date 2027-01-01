//! Marks are separate from the drawing. Keep the original coordinates even if
//! the thing disappears, so undo can bring its pin back too.
use nonlinear_wire::{Area, CanvasMark, CanvasThing, Found, Spot};
use rusqlite::Connection;

use super::{Canvas, screens, thing};
use crate::CoreError;

/// So many points a drawing over a part can have. That is some minutes of drawing.
const POINTS: usize = 20_000;

// Where an area of a shape is on the canvas. `area` counts from the corner of the shape, in the
// pixels of the shape. A turned shape takes the middle of the area along. The area itself stays
// upright, as in the window (`marks.ts`).
fn placed(item: &CanvasThing, area: &Area) -> Area {
    let number = |key: &str| item.body[key].as_f64().unwrap_or_default();
    let (width, height) = (number("width"), number("height"));
    let (sin, cos) = number("angle").sin_cos();
    let dx = area.x + (area.w - width) / 2.;
    let dy = area.y + (area.h - height) / 2.;
    Area {
        x: number("x") + width / 2. + dx * cos - dy * sin - area.w / 2.,
        y: number("y") + height / 2. + dx * sin + dy * cos - area.h / 2.,
        w: area.w,
        h: area.h,
    }
}

fn bounds(item: &CanvasThing, part: Option<&Area>, within: &Area) -> Area {
    let size = |key: &str| item.body[key].as_f64().unwrap_or_default();
    let shape = Area {
        x: 0.,
        y: 0.,
        w: size("width"),
        h: size("height"),
    };
    let at = part.unwrap_or(&shape);
    let area = Area {
        x: at.x + at.w * within.x,
        y: at.y + at.h * within.y,
        w: at.w * within.w,
        h: at.h * within.h,
    };
    placed(item, &area)
}

pub(crate) fn check(
    conn: &Connection,
    canvas: &Canvas,
    spot: &mut Spot,
) -> Result<Option<String>, CoreError> {
    if spot.change < 0
        || spot.change > canvas.row.change
        || spot.on.len() > 8
        || matches!(&spot.mark,CanvasMark::Loop(points) if points.is_empty())
        || matches!(&spot.mark,CanvasMark::Strokes(all) if all.iter().all(Vec::is_empty))
        || (spot.mark == CanvasMark::Whole && !spot.on.is_empty())
    {
        return Err(CoreError::Invalid(
            "Choose a spot on up to eight shapes.".into(),
        ));
    }
    if let CanvasMark::Strokes(all) = &spot.mark
        && all.iter().map(Vec::len).sum::<usize>() > POINTS
    {
        return Err(CoreError::Invalid(
            "This drawing is too large for one note. Split it into several notes.".into(),
        ));
    }
    let mut made_by = None;
    for on in &mut spot.on {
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
        if let Some(preview) = &on.preview
            && (preview.width == 0
                || screens::html_of(&item) != on.html.map(|id| (id, preview.version))
                || on.html.is_none())
        {
            return Err(CoreError::Invalid(
                "This preview changed. Reopen the screen and check where the note belongs.".into(),
            ));
        }
        // The words of the part are those on the screen, whatever came with the note.
        if let Some(said) = &on.part {
            let (html, parts) = screens::parts_now(conn, &item)?.ok_or_else(|| {
                CoreError::Invalid(format!("#{} isn’t a screen with parts.", item.n))
            })?;
            let mut part = screens::meant(&parts, said)?.clone();
            if on.html.is_some_and(|saved| html != saved)
                || said
                    .name
                    .as_ref()
                    .is_some_and(|name| part.name.as_ref() != Some(name))
                || match &part.name {
                    Some(name) => !screens::unique(conn, html, &parts, name)?,
                    None => false,
                }
            {
                return Err(CoreError::Invalid("This screen changed or the part’s name isn’t unique. Check where the note belongs and try again.".into()));
            }
            part.at = said.at.clone();
            (on.part, on.html) = (Some(part), Some(html));
        }
        if made_by.is_none() {
            made_by = screens::made_by(conn, &item)?;
        }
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
    for on in &mut spot.on {
        let Some(item) = thing(conn, id, &format!("#{}", on.thing))? else {
            return Ok(Found::Lost);
        };
        if let Some(part) = &mut on.part {
            match screens::parts_now(conn, &item)? {
                Some((html, _)) if on.html == Some(html) => (),
                Some((html, parts)) => {
                    // A renamed or duplicated button must never inherit a note by position.
                    let (place, sure) = if let Some(name) = &part.name {
                        let mut matches = parts
                            .iter()
                            .enumerate()
                            .filter(|(_, p)| p.name.as_ref() == Some(name));
                        match (matches.next(), matches.next()) {
                            (Some((i, _)), None) if screens::unique(conn, html, &parts, name)? => {
                                (Some(i), Found::Sure)
                            }
                            _ => (None, Found::Lost),
                        }
                    } else {
                        super::find_again(part, &parts)
                    };
                    found = worse(found, sure);
                    // One that is lost keeps its words, so that everybody still knows what was meant.
                    if let Some(now) = place.and_then(|place| parts.get(place)) {
                        let at = part.at.clone();
                        *part = now.clone();
                        part.at = at;
                        on.html = Some(html);
                    }
                }
                None => found = Found::Lost,
            }
        }
        // Only the window knows where a screen part is now. Use its original position here.
        let part = on.part.as_ref().map(|p| &p.at);
        // A removed shape still gives the last place the note was seen.
        if item.gone {
            found = Found::Lost;
            // Only the first shape anchors strokes. While it exists the window needs the
            // original shares, since only it knows where a screen part is now.
            if area.is_none()
                && let CanvasMark::Strokes(all) = &mut spot.mark
            {
                for (x, y) in all.iter_mut().flatten() {
                    let at = bounds(
                        &item,
                        part,
                        &Area {
                            x: *x,
                            y: *y,
                            w: 0.,
                            h: 0.,
                        },
                    );
                    (*x, *y) = (at.x, at.y);
                }
            }
        }
        let next = bounds(&item, part, &on.within);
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
        CanvasMark::Whole | CanvasMark::Strokes(_) => (),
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

fn worse(one: Found, other: Found) -> Found {
    match (one, other) {
        (Found::Lost, _) | (_, Found::Lost) => Found::Lost,
        (Found::Guess, _) | (_, Found::Guess) => Found::Guess,
        _ => Found::Sure,
    }
}
