use std::collections::BTreeSet;

use nonlinear_wire::{CanvasStep, CanvasThing, Draw, Drawn, Overtaken, name_key};
use rusqlite::{Connection, params};
use serde_json::{Value, json};
use uuid::Uuid;

use super::{Canvas, get, thing, undo::Before};
use crate::sizes::{LINE, NAME, at_most};
use crate::{Actor, CoreError, Ctx, Field, Store, Tx, views::shown};

const SCREEN: &str = "Send a screen as an HTML file with non canvas screen.";

pub(super) fn invalid(message: &str) -> CoreError {
    CoreError::Invalid(message.into())
}

pub(super) fn id_of(body: &Value) -> Result<&str, CoreError> {
    body["id"]
        .as_str()
        .filter(|s| {
            !s.trim().is_empty()
                && s.len() <= 256
                && !s.starts_with('#')
                && nonlinear_wire::is_readable_line(s)
        })
        .ok_or_else(|| invalid("Choose a short shape ID that doesn’t start with #."))
}

/// A picture that was touched up has its original with it, and what was cut out of that. Both have to
/// stay for as long as the picture, also where only a copy of it was pasted.
fn files_of(body: &Value) -> impl Iterator<Item = &str> {
    let touched = &body["customData"]["touched"];
    [&body["fileId"], &touched["from"], &touched["cut"]]
        .into_iter()
        .filter_map(Value::as_str)
}

// The window expands sketches. Agents must not be able to pass a full
// element or an embedded object through one of the sketch fields.
fn sketch(body: &Value) -> Result<(), CoreError> {
    if body["type"] == "screen" {
        return Err(invalid(SCREEN));
    }
    let fields = body
        .as_object()
        .ok_or_else(|| invalid("Send a shape or its changed fields as a JSON object."))?;
    for (name, value) in fields {
        let ok = match name.as_str() {
            "id" | "name" | "type" | "text" | "strokeColor" | "backgroundColor" | "fillStyle"
            | "strokeStyle" | "textAlign" | "verticalAlign" => value.is_string(),
            "x" | "y" | "width" | "height" | "fontSize" | "angle" | "strokeWidth" | "roughness"
            | "opacity" | "fontFamily" => value.is_number(),
            "points" => value.is_array(),
            "start" | "end" => {
                value.is_null()
                    || value.is_string()
                    || value
                        .as_object()
                        .is_some_and(|o| o.len() == 1 && value["id"].is_string())
            }
            "label" => {
                value.is_string()
                    || value.as_object().is_some_and(|o| {
                        value["text"].is_string()
                            && o.iter().all(|(k, v)| match k.as_str() {
                                "text" | "strokeColor" | "textAlign" | "verticalAlign" => {
                                    v.is_string()
                                }
                                "fontSize" | "fontFamily" => v.is_number(),
                                _ => false,
                            })
                    })
            }
            _ => false,
        };
        if !ok {
            return Err(invalid(
                "Use simple shape fields. See non canvas draw --help for an example.",
            ));
        }
    }
    Ok(())
}

pub(super) fn validate(body: &Value, whole: bool) -> Result<(), CoreError> {
    match body["type"].as_str() {
        Some("rectangle" | "ellipse" | "diamond" | "text" | "line" | "arrow" | "frame") => (),
        Some("freedraw") if whole => (),
        // An agent can't name a file in a step: `sketch` refuses it. Its pictures come by `put_picture`.
        Some("image") if whole || body["fileId"].is_string() => (),
        Some("screen") => return Err(invalid(SCREEN)),
        _ => {
            return Err(invalid(
                "Choose a rectangle, ellipse, diamond, text, line, arrow or frame.",
            ));
        }
    }
    if !body["link"].is_null() || body["isDeleted"] == true {
        return Err(invalid(
            "Remove links and embedded content. Use a remove step to delete a shape.",
        ));
    }
    if (body["type"] == "image") != body["fileId"].is_string()
        || (!body["fileId"].is_null() && body["type"] != "image")
    {
        return Err(invalid(
            "Use the hash of an uploaded picture as the image’s fileId.",
        ));
    }
    for key in [
        "x",
        "y",
        "width",
        "height",
        "angle",
        "strokeWidth",
        "opacity",
        "fontSize",
    ] {
        if let Some(value) = body.get(key)
            && !value.is_number()
        {
            return Err(CoreError::Invalid(format!("Use a number for {key}.")));
        }
    }
    if let Some(points) = body.get("points")
        && !points.as_array().is_some_and(|points| {
            points.iter().all(|point| {
                point
                    .as_array()
                    .is_some_and(|p| p.len() == 2 && p.iter().all(Value::is_number))
            })
        })
    {
        return Err(invalid("Enter x and y coordinates for each point."));
    }
    if body.get("name").is_some_and(|v| !v.is_string())
        || body.get("text").is_some_and(|v| !v.is_string())
    {
        return Err(invalid("Use plain text for a shape’s name and text."));
    }
    Ok(())
}

impl Store {
    pub fn draw(&self, ctx: &Ctx, draw: Draw) -> Result<Drawn, CoreError> {
        let hashes: Vec<_> = draw
            .steps
            .iter()
            .filter_map(|step| match step {
                CanvasStep::Whole(v) if ctx.actor == Actor::Owner => Some(files_of(v)),
                _ => None,
            })
            .flatten()
            .collect();
        let checked: Vec<_> = hashes.iter().map(|sha| self.checked(sha)).collect();
        self.write_naming(ctx, "canvas_draw", &draw, &hashes, |tx| {
            let canvas = get(tx.conn, ctx.actor, draw.canvas)?;
            if draw.seen < 0 || draw.seen > canvas.row.change {
                return Err(invalid("Refresh the canvas and try again."));
            }
            if draw.steps.is_empty() || (ctx.actor != Actor::Owner && draw.steps.len() > 500) {
                return Err(invalid("Send 1 to 500 drawing steps at a time."));
            }
            at_most(LINE, &draw.say, "A summary", "Use a shorter summary.")?;
            check_note(tx.conn, draw.canvas, draw.note)?;
            if draw.picture_was.is_some()
                && !matches!(draw.steps.as_slice(), [CanvasStep::Whole(_)])
            {
                return Err(invalid("Save one picture at a time."));
            }
            let mut save = Save::new(tx, &canvas)?;
            for step in &draw.steps {
                save.step(step, draw.seen, draw.picture_was.as_deref())?;
            }
            for (sha, check) in hashes.iter().zip(checked) {
                self.keep_canvas_file(tx, draw.canvas, 0, sha, check)?;
            }
            save.finish(&draw.say, draw.note, None)
        })
    }

    pub(crate) fn keep_canvas_file(
        &self,
        tx: &Tx,
        canvas: i64,
        note: i64,
        sha: &str,
        checked: Result<Option<u64>, CoreError>,
    ) -> Result<(), CoreError> {
        let (hash, size) = crate::files::whole_file(tx.conn, self.dir(), sha, checked)?;
        if hash != sha {
            return Err(invalid("Use the file hash exactly as it was returned."));
        }
        crate::sent::is_named_from_now(tx, self.dir(), sha)?;
        tx.conn.execute(
            "INSERT OR IGNORE INTO canvas_files(canvas_id,note_id,sha,size) VALUES(?1,?2,?3,?4)",
            params![canvas, note, sha, i64::try_from(size).unwrap_or(i64::MAX)],
        )?;
        crate::sent::is_attached(tx, sha)
    }
}

pub(super) fn check_note(
    conn: &Connection,
    canvas: i64,
    note: Option<i64>,
) -> Result<(), CoreError> {
    if let Some(note) = note
        && !conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM notes WHERE id=?1 AND pin_kind='canvas' AND pin_ref=?2 AND trashed_at IS NULL)",
            params![note, canvas],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Err(invalid("Choose a note on this canvas."));
    }
    Ok(())
}

pub(super) struct Save<'a> {
    pub(super) tx: &'a Tx<'a>,
    canvas: &'a Canvas,
    pub(super) last: u32,
    ids: BTreeSet<String>,
    before: Vec<Before>,
    numbers: Vec<u32>,
    overtook: Vec<Overtaken>,
    corrected: Vec<CanvasThing>,
    arrows: Vec<Value>,
}

impl<'a> Save<'a> {
    pub(super) fn new(tx: &'a Tx, canvas: &'a Canvas) -> Result<Self, CoreError> {
        let last = tx.conn.query_row(
            "SELECT coalesce(max(n),0) FROM canvas_things WHERE canvas_id=?1",
            [canvas.row.id],
            |r| r.get(0),
        )?;
        Ok(Self {
            tx,
            canvas,
            last,
            ids: BTreeSet::new(),
            before: vec![],
            numbers: vec![],
            overtook: vec![],
            corrected: vec![],
            arrows: vec![],
        })
    }

    fn step(
        &mut self,
        step: &CanvasStep,
        seen: i64,
        picture_was: Option<&str>,
    ) -> Result<(), CoreError> {
        let actor = self.tx.ctx.actor;
        let conn = self.tx.conn;
        let canvas = self.canvas.row.id;
        let (key, mut body, whole, gone) = match step {
            CanvasStep::Add(v) => {
                sketch(v)?;
                let mut body = v.clone();
                if body.get("id").is_none() {
                    body["id"] = json!(Uuid::new_v4().to_string())
                }
                (id_of(&body)?.to_owned(), body, false, false)
            }
            CanvasStep::Whole(v) if actor == Actor::Owner => {
                (id_of(v)?.to_owned(), v.clone(), true, false)
            }
            CanvasStep::Whole(_) => {
                return Err(CoreError::Forbidden(
                    "Send a shape with an add or change step.".into(),
                ));
            }
            CanvasStep::Change { thing, to } => (thing.clone(), to.clone(), false, false),
            CanvasStep::Remove { thing } => (thing.clone(), Value::Null, false, true),
        };
        let old = thing(conn, canvas, &key)?;
        if let Some(was) = picture_was {
            let Some(item) = old.as_ref().filter(|item| !item.gone) else {
                return Err(invalid(
                    "This picture was deleted from the canvas meanwhile. Choose “Save as a copy” to keep your changes.",
                ));
            };
            if item.body["fileId"] != was {
                return Err(invalid(
                    "This picture was changed in another window or by an agent. Choose “Save as a copy” to keep both.",
                ));
            }
        }
        if let Some(item) = &old {
            if matches!(step, CanvasStep::Add(_)) || (whole && key != item.id) {
                return Err(CoreError::Invalid(format!(
                    "Shape #{} already uses that ID or name. Choose another.",
                    item.n
                )));
            }
            super::screens::check_reservation(self.tx, self.canvas.row.id, item)?;
            if item.change > seen {
                let by = shown(conn, item.by.clone())?;
                if actor != Actor::Owner {
                    return Err(CoreError::Changed {
                        what: format!("Shape #{} on canvas {canvas}", item.n),
                        field: Field::Body,
                        now: json!({"thing":item.n,"body":item.body,"gone":item.gone,"by":by,"outside":self.canvas.row.outside,"change":self.canvas.row.change}),
                        asked: None,
                    });
                }
                self.overtook.push(Overtaken {
                    thing: item.n,
                    name: item.name.clone(),
                    by,
                    change: item.change,
                });
            }
            if item.gone && !whole {
                return Err(invalid("The shape was removed. Refresh the canvas."));
            }
            if let CanvasStep::Change { to, .. } = step {
                sketch(to)?;
                let fields = to
                    .as_object()
                    .ok_or_else(|| invalid("Send the fields to change as a JSON object."))?;
                if fields.keys().any(|k| matches!(k.as_str(), "id" | "type")) {
                    return Err(invalid(
                        "Keep the shape’s ID, type, file and version. Use a remove step to delete the shape.",
                    ));
                }
                body = item.body.clone();
                for (k, v) in fields {
                    body[k] = v.clone();
                }
                // A full text keeps the unwrapped words too. The window uses
                // them the next time the box moves or the text is edited.
                if item.whole
                    && body["type"] == "text"
                    && let Some(text) = fields.get("text")
                {
                    body["originalText"] = text.clone();
                }
            }
            if gone {
                body = item.body.clone();
            }
        } else if !matches!(step, CanvasStep::Add(_) | CanvasStep::Whole(_)) {
            return Err(invalid(
                "This shape isn’t on the canvas. Check its number or name.",
            ));
        }
        let n = if let Some(item) = &old {
            item.n
        } else {
            self.last += 1;
            self.last
        };
        let whole = whole || old.as_ref().is_some_and(|i| i.whole);
        if old.is_none() {
            super::screens::bring(self.tx, self.canvas, n, &mut body)?;
        }
        super::screens::keep_mark(conn, canvas, old.as_ref(), &mut body)?;
        validate(&body, whole)?;
        if actor != Actor::Owner && body.to_string().len() > 200_000 {
            return Err(invalid("Keep each shape under 200 KB."));
        }
        let id = id_of(&body)?.to_owned();
        let name = body["name"].as_str().unwrap_or_default().trim().to_owned();
        let item = CanvasThing {
            id,
            n,
            name,
            body,
            whole,
            gone,
            by: String::new(),
            change: 0,
            screen: None,
        };
        // An old endpoint can outlive its target. Only new bindings have to resolve.
        if item.body["type"] == "arrow" && !gone {
            for key in ["start", "end"] {
                if let Some(v) = item.body.get(key)
                    && !v.is_null()
                    && old.as_ref().is_none_or(|was| was.body[key] != *v)
                {
                    self.arrows.push(v.clone());
                }
            }
        }
        // The window counts the save as seen. Give it any newer fields kept
        // during a rename, just as for a screen that changed during a drag.
        let corrected = match step {
            CanvasStep::Whole(sent) => sent["customData"] != item.body["customData"],
            CanvasStep::Change { .. } => {
                actor == Actor::Owner && old.as_ref().is_some_and(|was| was.change > seen)
            }
            _ => false,
        };
        self.put(old.as_ref(), item)?;
        if corrected && let Some(mut saved) = thing(conn, canvas, &key)? {
            saved.screen = super::screens::mark(conn, canvas, &saved, i64::MAX)?;
            self.corrected.push(saved);
        }
        Ok(())
    }

    pub(super) fn put(
        &mut self,
        old: Option<&CanvasThing>,
        mut item: CanvasThing,
    ) -> Result<(), CoreError> {
        let canvas = self.canvas.row.id;
        if !self.ids.insert(item.id.clone()) {
            return Err(invalid("Use one step per shape in a drawing change."));
        }
        let name = if item.name.is_empty() || item.gone {
            None
        } else {
            at_most(NAME, &item.name, "A shape name", "Use a shorter name.")?;
            if item.name.starts_with('#')
                || !nonlinear_wire::is_readable_line(&item.name)
                || name_key(&item.name).is_empty()
            {
                return Err(invalid("Choose a short name that doesn’t start with #."));
            }
            if let Some(other) = thing(self.tx.conn, canvas, &item.name)?
                && other.n != item.n
            {
                return Err(CoreError::Invalid(format!(
                    "Shape #{} already uses that name. Choose another.",
                    other.n
                )));
            }
            Some(name_key(&item.name))
        };
        item.by = self.tx.ctx.actor.author()?;
        item.change = self.canvas.row.change + 1;
        let version = old.and_then(|i| i.body["version"].as_u64()).unwrap_or(0) + 1;
        item.body["version"] = json!(version);
        let [a, b, c, d, ..] = crate::random_bytes()?;
        item.body["versionNonce"] = json!(u32::from_ne_bytes([a, b, c, d]) >> 1);
        self.before.push(Before::of(old, &item));
        self.numbers.push(item.n);
        self.tx.conn.execute(
            "INSERT INTO canvas_things(canvas_id,id,n,name_key,change_no,gone,thing)
            VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(canvas_id,id) DO UPDATE SET
            name_key=excluded.name_key,change_no=excluded.change_no,gone=excluded.gone,thing=excluded.thing,finished=NULL",
            params![canvas, item.id, item.n, name, item.change, item.gone, serde_json::to_string(&item)?],
        )?;
        Ok(())
    }

    pub(super) fn finish(
        self,
        say: &str,
        note: Option<i64>,
        undoes: Option<i64>,
    ) -> Result<Drawn, CoreError> {
        let canvas = self.canvas.row.id;
        let change = self.canvas.row.change + 1;
        for target in &self.arrows {
            check_target(self.tx.conn, canvas, target)?;
        }
        self.tx.conn.execute(
            "UPDATE canvases SET change_no=?1 WHERE id=?2",
            params![change, canvas],
        )?;
        self.tx.event(
            "canvas.change",
            self.canvas.issue,
            Value::Null,
            json!({"canvas":canvas,"change":change,"things":self.numbers}),
        )?;
        let event = self.tx.conn.last_insert_rowid();
        self.tx.conn.execute(
            "INSERT INTO canvas_changes(canvas_id,n,event,say,note_id,undoes,things,touched) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
            params![canvas, change, event, say, note, undoes, serde_json::to_string(&self.numbers)?, serde_json::to_string(&self.before)?],
        )?;
        Ok(Drawn {
            created: None,
            change,
            event,
            things: self.numbers,
            overtook: self.overtook,
            corrected: (!self.corrected.is_empty()).then_some(self.corrected),
        })
    }
}

fn check_target(conn: &Connection, canvas: i64, target: &Value) -> Result<(), CoreError> {
    let target = target.as_str().or_else(|| target["id"].as_str());
    if let Some(id) = target
        && !thing(conn, canvas, id)?.is_some_and(|i| !i.gone)
    {
        // Names can be words from different agents. The numbers alone identify the shapes.
        let numbers: Option<String> = conn.query_row(
            "SELECT group_concat('#'||n,', ') FROM
            (SELECT n FROM canvas_things WHERE canvas_id=?1 AND NOT gone ORDER BY n LIMIT 20)",
            [canvas],
            |r| r.get(0),
        )?;
        return Err(CoreError::Invalid(format!(
            "Choose an arrow endpoint on this canvas. Available shapes\n{}",
            numbers.as_deref().unwrap_or("none")
        )));
    }
    Ok(())
}
