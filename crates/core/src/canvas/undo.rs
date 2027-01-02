//! A move of a long stroke saves just its previous position. Walking back to an
//! earlier change never needs a second copy of the points.
use std::collections::BTreeMap;

use nonlinear_wire::{CanvasRow, CanvasThing, Drawn};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::{draw::Save, get};
use crate::{Actor, ChangedSince, CoreError, Ctx, Store, Tx, undo::mark_of, views::shown};

#[derive(Serialize, Deserialize)]
pub(super) struct Before {
    n: u32,
    change: i64,
    by: String,
    gone: bool,
    whole: bool,
    fields: Map<String, Value>,
    absent: Vec<String>,
}

impl Before {
    pub(super) fn of(old: Option<&CanvasThing>, new: &CanvasThing) -> Self {
        let mut before = Self {
            n: new.n,
            change: 0,
            by: String::new(),
            gone: true,
            whole: false,
            fields: Map::new(),
            absent: Vec::new(),
        };
        if let Some(old) = old {
            before.change = old.change;
            before.by = old.by.clone();
            before.whole = old.whole;
            before.gone = old.gone;
            for (k, v) in old.body.as_object().into_iter().flatten() {
                if new.body.get(k) != Some(v) {
                    before.fields.insert(k.clone(), v.clone());
                }
            }
            for k in new.body.as_object().into_iter().flat_map(|o| o.keys()) {
                if old.body.get(k).is_none() {
                    before.absent.push(k.clone());
                }
            }
        }
        before
    }

    fn restore(self, item: &mut CanvasThing) {
        item.change = self.change;
        item.by = self.by;
        item.gone = self.gone;
        item.whole = self.whole;
        if let Some(body) = item.body.as_object_mut() {
            for key in self.absent {
                body.remove(&key);
            }
            body.extend(self.fields);
        }
        item.name = item.body["name"].as_str().unwrap_or_default().trim().into();
    }
}

/// A thing as it was before its last change.
fn step_back(conn: &Connection, canvas: i64, item: &mut CanvasThing) -> Result<(), CoreError> {
    let touched: String = conn
        .prepare_cached("SELECT touched FROM canvas_changes WHERE canvas_id=?1 AND n=?2")?
        .query_row((canvas, item.change), |r| r.get(0))?;
    let before = serde_json::from_str::<Vec<Before>>(&touched)?
        .into_iter()
        .find(|old| old.n == item.n)
        .ok_or_else(super::missing)?;
    before.restore(item);
    Ok(())
}

/// A thing as it was at an earlier change. Only its own changes are read.
pub(super) fn thing_at(
    conn: &Connection,
    canvas: i64,
    mut item: CanvasThing,
    at: i64,
) -> Result<CanvasThing, CoreError> {
    while item.change > at {
        step_back(conn, canvas, &mut item)?;
    }
    Ok(item)
}

/// Follow just this frame back past moves and resizes. Undo and redo can
/// show older HTML, so its creation alone doesn't say who put it here last.
pub(super) fn shown_since(
    conn: &Connection,
    canvas: i64,
    item: &CanvasThing,
    made: i64,
) -> Result<(String, i64), CoreError> {
    let mut frame = item.clone();
    while frame.change > made {
        let shown = (frame.by.clone(), frame.change);
        step_back(conn, canvas, &mut frame)?;
        if frame.gone || frame.body["customData"]["screen"] != item.body["customData"]["screen"] {
            return Ok(shown);
        }
    }
    Ok((frame.by, frame.change))
}

pub(super) fn as_of(
    conn: &Connection,
    row: &CanvasRow,
    end: i64,
    since: Option<i64>,
) -> Result<Vec<CanvasThing>, CoreError> {
    let mut things = BTreeMap::new();
    let mut stmt = conn.prepare(
        "SELECT thing,finished FROM canvas_things WHERE canvas_id=?1 AND change_no>?2
        AND (gone=0 OR ?3 OR change_no>?4)",
    )?;
    let mut rows = stmt.query(params![row.id, since.unwrap_or(0), since.is_some(), end])?;
    while let Some(r) = rows.next()? {
        let mut item: CanvasThing = serde_json::from_str(&r.get::<_, String>(0)?)?;
        if end == row.change
            && let Some(finished) = r.get::<_, Option<String>>(1)?
        {
            item.body = serde_json::from_str(&finished)?;
            item.whole = true;
        }
        things.insert(item.n, item);
    }
    rewind(conn, row.id, end, &mut things)?;
    Ok(things
        .into_values()
        .filter(|i| since.is_some() || !i.gone)
        .collect())
}

type Things = BTreeMap<u32, CanvasThing>;

/// Everything that was changed after this change, as it is now and as it was then. What was added
/// since is there as gone.
pub(super) fn changed_since(
    conn: &Connection,
    canvas: i64,
    change: i64,
) -> Result<(Things, Things), CoreError> {
    let mut now = BTreeMap::new();
    let mut query =
        conn.prepare_cached("SELECT thing FROM canvas_things WHERE canvas_id=?1 AND change_no>?2")?;
    for text in query.query_map([canvas, change], |r| r.get::<_, String>(0))? {
        let item: CanvasThing = serde_json::from_str(&text?)?;
        now.insert(item.n, item);
    }
    let mut was = now.clone();
    rewind(conn, canvas, change, &mut was)?;
    Ok((now, was))
}

fn rewind(
    conn: &Connection,
    id: i64,
    end: i64,
    things: &mut BTreeMap<u32, CanvasThing>,
) -> Result<(), CoreError> {
    let mut stmt = conn.prepare(
        "SELECT touched FROM canvas_changes WHERE canvas_id=?1 AND n>?2 ORDER BY n DESC",
    )?;
    let mut rows = stmt.query(params![id, end])?;
    while let Some(row) = rows.next()? {
        let old: Vec<Before> = serde_json::from_str(&row.get::<_, String>(0)?)?;
        for before in old {
            if let Some(item) = things.get_mut(&before.n) {
                before.restore(item)
            }
        }
    }
    Ok(())
}

impl Store {
    pub fn canvas_undo(
        &self,
        ctx: &Ctx,
        id: i64,
        change: Option<i64>,
        anyway: Option<&str>,
    ) -> Result<Drawn, CoreError> {
        self.write(ctx, "canvas_undo", &(id, change, anyway), |tx| {
            get(tx.conn, ctx.actor, id)?;
            let mut changes = tx.conn.prepare(
                "SELECT c.event,c.n,e.step FROM canvas_changes c JOIN events e ON e.id=c.event
                 WHERE c.canvas_id=?1 AND ((?2 IS NOT NULL AND c.n=?2) OR
                 (?2 IS NULL AND e.actor=?3 AND c.undoes IS NULL AND e.op<>'ask_screens'))
                 ORDER BY c.n DESC",
            )?;
            let exact = change.filter(|_| ctx.actor == Actor::Owner);
            let mut rows = changes.query(params![id, exact, ctx.actor.author()?])?;
            let (event, n): (i64, i64) = loop {
                let row = rows.next()?.ok_or_else(|| {
                    CoreError::Invalid("There’s no drawing change to undo.".into())
                })?;
                if exact.is_some() {
                    break (row.get(0)?, row.get(1)?);
                }
                // The original tells whose change this is. After a redo, take back
                // the redo itself so its shapes still have the expected change number.
                let first = row.get(2)?;
                if let Some((last, true)) =
                    crate::undo_rules::last_about(tx.conn, first, i64::MAX, None)?
                {
                    if last == first {
                        break (row.get(0)?, row.get(1)?);
                    }
                    break tx.conn.query_row(
                        "SELECT c.event,c.n FROM canvas_changes c JOIN events e ON e.id=c.event
                         WHERE c.canvas_id=?1 AND e.step=?2",
                        (id, last),
                        |r| Ok((r.get(0)?, r.get(1)?)),
                    )?;
                }
            };
            if change.is_some_and(|wanted| wanted != n) {
                return Err(CoreError::Forbidden(
                    "You can only undo your own latest drawing change.".into(),
                ));
            }
            // What the history doesn't take back isn't taken back here either.
            if let Err(why) = crate::undo_rules::verdict_on(tx.conn, event)? {
                return Err(CoreError::Invalid(why.into()));
            }
            let tx = Tx {
                call: tx.call.map(|mut call| {
                    call.undoes = Some(event);
                    call
                }),
                ..*tx
            };
            undo_event(&tx, event, anyway)
        })
    }
}

impl Store {
    /// The canvas as it was at an earlier change, as one new change. What was added since stays, and
    /// so does a screen that somebody has filled since: bringing something back never takes anything
    /// away. `seen`: the change that the owner saw in the preview.
    pub fn canvas_back(&self, ctx: &Ctx, id: i64, to: i64, seen: i64) -> Result<Drawn, CoreError> {
        self.write(ctx, "canvas_back", &(id, to, seen), |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden(
                    "Only the owner can restore an earlier canvas.".into(),
                ));
            }
            let canvas = get(tx.conn, ctx.actor, id)?;
            if canvas.row.change != seen {
                return Err(super::draw::invalid(
                    "The canvas changed. Review the current version before trying again.",
                ));
            }
            if to < 1 || to >= canvas.row.change {
                return Err(super::draw::invalid("Choose an earlier change."));
            }
            let (now, was) = changed_since(tx.conn, id, to)?;
            let mut save = Save::new(tx, &canvas)?;
            let mut count = 0;
            for (n, mut item) in was {
                let old = &now[&n];
                if !old.gone {
                    super::waits::keep(old, &mut item);
                }
                let filled = super::screens::has_html(old) && !super::screens::has_html(&item);
                let same = old.gone == item.gone && is_same_body(&old.body, &item.body);
                if item.gone || filled || same {
                    continue;
                }
                // Its name can be somebody else's by now.
                let is_taken = |name: &str| {
                    super::thing(tx.conn, id, name).map(|other| {
                        other.is_some_and(|other| other.n != n && !other.gone && !name.is_empty())
                    })
                };
                if is_taken(&item.name)? {
                    // With what comes behind it, a long one would be too long.
                    let its: String = item.name.chars().take(crate::sizes::NAME - 40).collect();
                    let mut name = format!("{its} (from change {to})");
                    let mut more = 2;
                    while is_taken(&name)? {
                        name = format!("{its} (from change {to}, {more})");
                        more += 1;
                    }
                    item.body["name"] = serde_json::json!(name);
                    item.name = name;
                }
                save.put(Some(old), item)?;
                count += 1;
            }
            if count == 0 {
                return Err(super::draw::invalid(
                    "Nothing to restore. Everything from then is still on the canvas.",
                ));
            }
            save.finish(
                &format!("Restored the canvas to just after change {to}"),
                None,
                None,
            )
        })
    }
}

/// Each save counts up these two. Nothing else about a shape changes by itself.
fn is_same_body(one: &Value, other: &Value) -> bool {
    let bare = |body: &Value| {
        let mut fields = body.as_object().cloned().unwrap_or_default();
        fields.remove("version");
        fields.remove("versionNonce");
        fields
    };
    bare(one) == bare(other)
}

fn summary(item: &CanvasThing) -> Option<String> {
    if item.gone {
        return None;
    }
    let body = &item.body;
    let kind = match body["type"].as_str()? {
        "freedraw" => "drawing",
        "image" => "picture",
        "frame" => "screen",
        kind => kind,
    };
    let mut description = format!("{kind} #{}", item.n);
    if let Some(version) = body["customData"]["screen"]["version"].as_u64() {
        description.push_str(&format!(", version {version}"));
    }
    let text = [
        item.name.as_str(),
        body["text"].as_str().unwrap_or_default(),
        body["label"]
            .as_str()
            .or_else(|| body["label"]["text"].as_str())
            .unwrap_or_default(),
    ];
    for words in text.into_iter().filter(|s| !s.is_empty()) {
        description.push_str(&format!(" “{}”", crate::search::cut(words, 60)));
    }
    if let (Some(x), Some(y)) = (body["x"].as_f64(), body["y"].as_f64()) {
        description.push_str(&format!(" at ({x:.0}, {y:.0})"));
    }
    Some(description)
}

pub(crate) fn undo_event(tx: &Tx, event: i64, anyway: Option<&str>) -> Result<Drawn, CoreError> {
    let (id, n, numbers): (i64, i64, String) = tx
        .conn
        .query_row(
            "SELECT canvas_id,n,things FROM canvas_changes WHERE event=?1",
            [event],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
        .ok_or_else(super::missing)?;
    let canvas = get(tx.conn, tx.ctx.actor, id)?;
    let mut current = BTreeMap::new();
    let mut query = tx.conn.prepare("SELECT thing FROM canvas_things WHERE canvas_id=?1 AND n IN (SELECT value FROM json_each(?2))")?;
    let mut rows = query.query(params![id, numbers])?;
    while let Some(r) = rows.next()? {
        let item: CanvasThing = serde_json::from_str(&r.get::<_, String>(0)?)?;
        current.insert(item.n, item);
    }
    let mut back = current.clone();
    rewind(tx.conn, id, n - 1, &mut back)?;
    let mut over = Vec::new();
    let mut exact = Vec::new();
    for item in current.values().filter(|t| t.change != n) {
        // An earlier undo in this call wrote a fresh version. Compare against the
        // version it restored, so the preview never depends on the time we ran it.
        let restored: Option<(i64, String)> = tx
            .conn
            .prepare_cached(
                "SELECT shape.value->>'change', shape.value->>'by'
             FROM canvas_changes applied JOIN canvas_changes original
               ON original.canvas_id=applied.canvas_id AND original.n=applied.undoes
             JOIN json_each(original.touched) shape
             WHERE applied.canvas_id=?1 AND applied.n=?2 AND applied.event>=?3
               AND shape.value->>'n'=?4",
            )?
            .query_row(
                params![id, item.change, tx.call.map(|call| call.step), item.n],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let (change, by) = restored.unwrap_or_else(|| (item.change, item.by.clone()));
        if change == n {
            continue;
        }
        exact.push(format!("{}:{change}", item.n));
        let old = &back[&item.n];
        let at = tx
            .conn
            .query_row("SELECT e.at FROM canvas_changes c JOIN events e ON e.id=c.event WHERE c.canvas_id=?1 AND c.n=?2", params![id, change], |r| {
                r.get(0)
            })?;
        over.push(ChangedSince {
            what: format!("Shape #{} on canvas {id}", item.n),
            field: None,
            called: "drawing".into(),
            now: summary(item),
            back: summary(old),
            by: Some(shown(tx.conn, by)?),
            at: Some(at),
            also: None,
        });
    }
    if !over.is_empty() {
        let shown = mark_of(&over, Some(event), exact);
        if tx.ctx.actor != Actor::Owner || anyway != Some(&shown) {
            return Err(CoreError::ChangedSince {
                changed: over,
                shown,
            });
        }
    }
    let mut save = Save::new(tx, &canvas)?;
    for (num, item) in back {
        save.put(current.get(&num), item)?;
    }
    save.finish("", None, Some(n))
}
