//! The same sketch and note commands serve the shell and MCP.
use nonlinear_wire::{
    Area, CanvasMark, CanvasOf, CanvasRow, CanvasStep, CanvasView, Draw, Drawn, Found, NewCanvas,
    NewNote, NoteState, NoteView, NotesOf, On, Op, PinnedTo, Spot, quoted,
};
use serde_json::Value;

use crate::args::{CanvasCommand, Command, NoteCommand};
use crate::commands::Ready;
use crate::ending::{Done, Failed};

fn parent(id: &str) -> CanvasOf {
    id.parse()
        .map_or_else(|_| CanvasOf::Issue(id.into()), CanvasOf::Project)
}

fn row(c: &CanvasRow) -> String {
    let mut text = format!(
        "Canvas {} at change {}\n{}",
        c.id,
        c.change,
        quoted("", &c.title)
    );
    if let Some(pick) = &c.picked {
        text.push_str(&format!(
            "\nThe owner picked #{}\n{}",
            pick.thing,
            quoted("", &pick.name)
        ));
        if !pick.why.is_empty() {
            text.push_str(&format!("\n{}", quoted("Why: ", &pick.why)));
        }
    }
    text
}

fn thread(note: &NoteView) -> String {
    let PinnedTo::Canvas { canvas, spot } = &note.pin;
    let state = match note.state {
        NoteState::Open => "open",
        NoteState::Did => "marked done",
        NoteState::Settled => "settled",
    };
    let mut text = format!("Note {} on canvas {canvas}, {state}", note.id);
    for on in &spot.on {
        text.push_str(&format!(" on #{}", on.thing));
    }
    if note.found == Found::Lost {
        text.push_str(" (shape removed)");
    }
    if spot.mark == CanvasMark::Whole {
        text.push_str(" about the whole canvas");
    }
    if spot.on.is_empty() {
        let at = match &spot.mark {
            CanvasMark::Point { x, y } => Some((*x, *y)),
            CanvasMark::Box(area) => Some((area.x, area.y)),
            CanvasMark::Loop(points) => points.first().copied(),
            CanvasMark::Whole => None,
        };
        if let Some((x, y)) = at {
            text.push_str(&format!(" at {x},{y}"));
        }
    }
    text.push_str(&format!(
        "\n{}\n{}",
        quoted("By ", &note.author),
        quoted("", &note.body)
    ));
    for reply in &note.replies {
        text.push_str(&format!(
            "\n{}\n{}",
            quoted("Reply by ", &reply.author),
            quoted("", &reply.body)
        ));
    }
    text
}

fn sketch(view: CanvasView, notes: Vec<NoteView>) -> String {
    let mut text = format!(
        "{}\n{}, {}.",
        row(&view.canvas),
        nonlinear_wire::counted(view.things.len(), "shape"),
        nonlinear_wire::counted(notes.len(), "note")
    );
    let shapes = view.things.iter().map(|thing| {
        let b = &thing.body;
        let size = |key: &str| {
            b[key]
                .as_f64()
                .map_or_else(|| "?".into(), |v| v.to_string())
        };
        let kind = b["type"].as_str().unwrap_or("shape");
        let mut line = format!(
            "#{} {kind}, {} × {} at {},{}\n{}",
            thing.n,
            size("width"),
            size("height"),
            size("x"),
            size("y"),
            quoted("By ", &thing.by)
        );
        for value in [
            Some(thing.name.as_str()),
            b["text"].as_str(),
            b["label"].as_str(),
            b["label"]["text"].as_str(),
        ]
        .into_iter()
        .flatten()
        .filter(|s| !s.is_empty())
        {
            line.push('\n');
            line.push_str(&quoted("", value));
        }
        line
    });
    let mut budget = 1470_usize.saturating_sub(text.split_whitespace().count());
    let mut omitted = 0;
    for line in notes.iter().map(thread).chain(shapes) {
        let count = line.split_whitespace().count();
        if count > budget || text.len() + line.len() > 24_000 {
            omitted += 1;
            continue;
        }
        budget -= count;
        text.push('\n');
        text.push_str(&line);
    }
    if omitted > 0 {
        text.push_str(&format!("\nOmitted {omitted} entries. Use --json for all shapes and non notes --canvas {} for notes.", view.canvas.id));
    }
    text
}

fn steps(text: &str) -> Result<Vec<CanvasStep>, Failed> {
    let list: Vec<Value> = serde_json::from_str(text)
        .map_err(|e| Failed::new(format!("Send a JSON array of shapes or steps. {e}")))?;
    list.into_iter()
        .map(|v| {
            if v.get("type").is_some() {
                return Ok(CanvasStep::Add(v));
            }
            match serde_json::from_value(v) {
                Ok(CanvasStep::Whole(_)) | Err(_) => Err(Failed::new(
                    "Use a shape or an add, change or remove step. See non canvas draw --help.",
                )),
                Ok(step) => Ok(step),
            }
        })
        .collect()
}

fn drawn(_: &nonlinear_wire::Show, done: Drawn) -> String {
    let shapes = done
        .things
        .iter()
        .map(|n| format!("#{n}"))
        .collect::<Vec<_>>();
    format!("Saved change {} for {}.", done.change, shapes.join(", "))
}

impl Ready {
    pub(crate) fn drawing(
        &mut self,
        command: &Command,
        what: Option<&CanvasCommand>,
        id: Option<i64>,
    ) -> Result<Done, Failed> {
        match what {
            None => {
                let id = id.ok_or_else(|| Failed::new("Enter a canvas number."))?;
                let notes = self.before(command, Op::Notes(NotesOf::Canvas(id)))?;
                self.look(command, Op::Canvas { id, at: None }, |_, view| {
                    sketch(view, notes)
                })
            }
            Some(CanvasCommand::List { of }) => self.look(
                command,
                Op::CanvasList(of.as_deref().map_or(CanvasOf::All, parent)),
                |_, rows: Vec<CanvasRow>| {
                    if rows.is_empty() {
                        "No canvases found.".into()
                    } else {
                        rows.iter().map(row).collect::<Vec<_>>().join("\n")
                    }
                },
            ),
            Some(CanvasCommand::New { of, title }) => self.change(
                command,
                Op::CanvasNew(NewCanvas {
                    of: parent(of),
                    title: title.clone(),
                }),
                |_, id: i64| format!("Created canvas {id} at change 0."),
            ),
            Some(CanvasCommand::Draw {
                canvas,
                seen,
                say,
                note,
                steps: text,
            }) => {
                let draw = Draw {
                    canvas: *canvas,
                    seen: *seen,
                    say: say.clone().unwrap_or_default(),
                    note: *note,
                    steps: steps(text)?,
                };
                self.change(command, Op::CanvasDraw(draw), drawn).map_err(|mut error| {
                    let now = &error.detail["now"];
                    if let (Some(n), Some(change)) = (now["thing"].as_u64(), now["change"].as_i64()) {
                        let current = if now["gone"] == true { "Removed".into() } else { now["body"].to_string() };
                        error.message = format!("Shape #{n} changed. Nothing was saved. Review it before using --seen {change}.\n{}", quoted("", &current));
                    }
                    error
                })
            }
            Some(CanvasCommand::Undo { canvas }) => self.change(
                command,
                Op::CanvasUndo {
                    canvas: *canvas,
                    change: None,
                    anyway: None,
                },
                drawn,
            ),
        }
    }

    pub(crate) fn threads(
        &mut self,
        command: &Command,
        canvas: Option<i64>,
    ) -> Result<Done, Failed> {
        self.look(
            command,
            Op::Notes(canvas.map_or(NotesOf::All, NotesOf::Canvas)),
            |_, notes: Vec<NoteView>| {
                if notes.is_empty() {
                    "No notes found.".into()
                } else {
                    notes.iter().map(thread).collect::<Vec<_>>().join("\n")
                }
            },
        )
    }

    pub(crate) fn new_note(
        &mut self,
        command: &Command,
        NoteCommand::New {
            canvas,
            thing,
            text,
        }: &NoteCommand,
    ) -> Result<Done, Failed> {
        let view: CanvasView = self.before(
            command,
            Op::Canvas {
                id: *canvas,
                at: None,
            },
        )?;
        let mut spot = Spot {
            change: view.canvas.change,
            mark: CanvasMark::Point { x: 0., y: 0. },
            on: vec![],
        };
        if let Some(n) = thing {
            let shape =
                view.things.iter().find(|s| s.n == *n).ok_or_else(|| {
                    Failed::new(format!("Choose a shape from non canvas {canvas}."))
                })?;
            let v = |key: &str| shape.body[key].as_f64().unwrap_or_default();
            spot.mark = CanvasMark::Point {
                x: v("x") + v("width") / 2.,
                y: v("y") + v("height") / 2.,
            };
            spot.on.push(On {
                thing: *n,
                within: Area {
                    x: 0.5,
                    y: 0.5,
                    w: 0.,
                    h: 0.,
                },
            });
        }
        let note = NewNote {
            pin: PinnedTo::Canvas {
                canvas: *canvas,
                spot,
            },
            body: text.clone(),
            for_who: None,
            picture: None,
        };
        self.change(command, Op::AddNote(note), |_, id: i64| {
            format!("Added note {id} to canvas {canvas}.")
        })
    }
}
