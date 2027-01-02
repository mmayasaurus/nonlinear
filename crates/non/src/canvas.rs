//! The same sketch and note commands serve the shell and MCP.
use std::path::Path;

use nonlinear_wire::{
    Area, CanvasMark, CanvasOf, CanvasRow, CanvasStep, CanvasView, CodeSide, CodeSpot, Draw, Drawn,
    Found, NewCanvas, NewNote, NoteState, NoteView, NotesOf, On, Op, PinnedTo, ProjectLook,
    PutPicture, PutScreen, QuotedCode, Saved, ScreenPart, ScreenSaved, ScreenView, Show, Spot,
    counted, hex, lines_called, quoted, quoted_by, quoted_code, quoted_from,
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::args::{CanvasCommand, Command, NoteCommand};
use crate::commands::Ready;
use crate::ending::{Done, Failed};
use crate::seeing;

fn parent(id: &str) -> CanvasOf {
    id.parse()
        .map_or_else(|_| CanvasOf::Issue(id.into()), CanvasOf::Project)
}

// On an outside issue the outside warning takes the place of the agent warning.
// Keep the author's name too when the heading doesn't already give it.
pub(crate) fn with_author(text: &str, outside: bool, by: Option<&str>) -> String {
    let words = quoted_by(text, outside, by);
    match by {
        Some(name) if outside => format!("{}\n{words}", quoted("By ", name)),
        _ => words,
    }
}

fn row(show: &Show, c: &CanvasRow) -> String {
    let mut text = format!(
        "Canvas {} at change {}\n{}",
        c.id,
        c.change,
        with_author(
            &c.title,
            c.outside,
            c.title_by.as_deref().and_then(|by| show.another(by))
        )
    );
    if let Some(pick) = &c.picked {
        text.push_str(&format!(
            "\nThe owner picked {}\n{}",
            pick.in_numbers(),
            quoted_from(&pick.name, c.outside)
        ));
        if !pick.why.is_empty() {
            text.push_str(&format!(
                "\n{}",
                quoted_from(&format!("Why: {}", pick.why), c.outside)
            ));
        }
        for more in [c.moved_on(), c.picked_as()].into_iter().flatten() {
            text.push_str(&format!("\n{more}"));
        }
    }
    text
}

/// So many lines of a file are printed with a note.
const CODE_LINES: usize = 40;

fn on_code(note: &NoteView, spot: &CodeSpot, state: &str) -> String {
    let lines = lines_called(spot.from, spot.to);
    let begin = format!("Code note {} on {}, {state}", note.id, spot.issue);
    let place = match (spot.side, note.found) {
        (CodeSide::Before, _) => format!("{lines} before work began"),
        (_, Found::Sure) => lines,
        (_, Found::Guess) => format!("likely match at {lines}. Check the location"),
        (_, Found::Lost) => format!("lines not found. Saved on {lines}"),
    };
    format!(
        "{begin}: {place}\n{}\nCode when the note was written\n{}",
        quoted("File: ", &spot.path),
        quoted_code(&spot.quote.lines, CODE_LINES)
    )
}

fn thread(show: &Show, note: &NoteView) -> String {
    let state = match note.state {
        NoteState::Open => "open",
        NoteState::Did => "marked done",
        NoteState::Settled => "resolved",
    };
    let text = match &note.pin {
        PinnedTo::Canvas { canvas, spot } => on_canvas(show, note, *canvas, spot, state),
        PinnedTo::Lines(spot) => on_code(note, spot, state),
        PinnedTo::Page {
            page,
            version,
            from,
            to,
            quote,
            ..
        } => {
            let place = match note.found {
                Found::Sure => nonlinear_wire::lines_called(*from, *to),
                Found::Guess => format!("{}?", nonlinear_wire::lines_called(*from, *to)),
                Found::Lost => "original passage not found".into(),
            };
            format!(
                "Note {} on page {page}, from version {version}, {place}, {state}\n{}",
                note.id,
                quoted("Original passage: ", &quote.lines)
            )
        }
    };
    said(show, note, text)
}

fn on_canvas(show: &Show, note: &NoteView, canvas: i64, spot: &Spot, state: &str) -> String {
    let non = &show.non;
    let mut text = format!("Note {} on canvas {canvas}, {state}", note.id);
    for on in &spot.on {
        text.push_str(&format!(" on #{}", on.thing));
        if let Some(preview) = &on.preview {
            text.push_str(&format!(" at {} px", preview.width));
        }
    }
    let part = spot.on.iter().find_map(|on| on.part.as_ref());
    match (note.found, part) {
        (Found::Lost, None) => text.push_str(" (shape removed)"),
        (Found::Lost, Some(_)) => text.push_str(" (its part isn't there anymore)"),
        (Found::Guess, _) => text.push_str(" (this may be another part by now)"),
        (Found::Sure, _) => (),
    }
    if spot.mark == CanvasMark::Whole {
        text.push_str(" about the whole canvas");
    }
    if spot.on.is_empty() {
        let at = match &spot.mark {
            CanvasMark::Point { x, y } => Some((*x, *y)),
            CanvasMark::Box(area) => Some((area.x, area.y)),
            CanvasMark::Loop(points) => points.first().copied(),
            CanvasMark::Strokes(all) => all.iter().flatten().next().copied(),
            CanvasMark::Whole => None,
        };
        if let Some((x, y)) = at {
            text.push_str(&format!(" at {x},{y}"));
        }
    }
    if let Some(part) = part {
        let by = note.part_by.as_deref().and_then(|by| show.another(by));
        // Only a window can measure it. A note of an agent comes without.
        let size = if part.at.w > 0. {
            format!(
                ", {:.0} × {:.0} when the note was written",
                part.at.w, part.at.h
            )
        } else {
            String::new()
        };
        text.push_str(&format!(
            "\nPart{size}\n{}",
            with_author(&part.called(), note.outside, by)
        ));
        if part.name.is_some() && !part.text.is_empty() {
            text.push_str(&format!(
                "\n{}",
                quoted_by(&format!("Its text: {}", part.text), note.outside, by)
            ));
        }
    }
    if !note.to_fill.is_empty() {
        let who = note.for_who.as_deref().unwrap_or("an agent");
        text.push_str(&format!(
            "\nScreens reserved for {who}: {}. First read the styles and a short guide with \
             {non} canvas look {canvas}. Then fill the first screen with {non} canvas screen {canvas} \
             '#{}' {}. If you can’t make one, say why with {non} canvas release {canvas} '#{}' \"Why\" --note {}.",
            seeing::reserved(note),
            note.to_fill[0],
            seeing::html(show).trim_end_matches('.'),
            note.to_fill[0],
            note.id
        ));
    }
    if let Some((was, now)) = note.versions {
        text.push_str(&format!(
            "\nNote added to screen version {was} at change {}. ",
            spot.change
        ));
        text.push_str(&if was == now {
            "The screen is on the same version.".into()
        } else {
            format!("The current screen version is {now}.")
        });
        // A part that is lost has no path that leads anywhere.
        if let (Some(part), Some(on), false) = (
            part,
            spot.on.iter().find(|on| on.part.is_some()),
            note.found == Found::Lost,
        ) {
            text.push_str(&format!(
                " Read the part with {non} canvas html {canvas} '#{}' --part {}",
                on.thing, part.path
            ));
        }
    }
    if note.picture.is_some() {
        // A tool can't open what a command saves.
        text.push_str(&match show.by_a_tool {
            true => format!(
                "\nSee its picture with {non} canvas shot {canvas} --note {}",
                note.id
            ),
            false => format!(
                "\nSave the picture with {non} note picture {} spot.png",
                note.id
            ),
        });
        if note.plain.is_some() {
            text.push_str(". Add --plain to leave out the annotations.");
        }
    }
    text
}

/// What was said comes after the place, whatever that is.
fn said(show: &Show, note: &NoteView, mut text: String) -> String {
    text.push_str(&format!(
        "\n{}\n{}",
        quoted("By ", &note.author),
        quoted_by(&note.body, note.outside, show.another(&note.author))
    ));
    for reply in &note.replies {
        text.push_str(&format!(
            "\n{}\n{}",
            quoted("Reply by ", &reply.author),
            quoted_by(&reply.body, note.outside, show.another(&reply.author))
        ));
    }
    text
}

fn sketch(show: &Show, view: CanvasView, notes: Vec<NoteView>) -> String {
    let mut text = format!(
        "{}\n{}, {}.",
        row(show, &view.canvas),
        nonlinear_wire::counted(view.things.len(), "shape"),
        nonlinear_wire::counted(notes.len(), "note")
    );
    if !view.pointing.is_empty() {
        let by = |n| {
            let its = view.things.iter().find(|thing| thing.n == n)?;
            its.screen.as_ref()?.by.clone()
        };
        text.push('\n');
        text.push_str(&seeing::selected(
            show,
            view.canvas.id,
            &view.pointing,
            view.canvas.outside,
            by,
        ));
    }
    if let Some(change) = view
        .changes
        .iter()
        .rev()
        .find(|c| c.by == "owner" && c.say.starts_with("Changed by hand on #"))
    {
        text.push_str(&format!(
            "\nOwner’s edits in change {}:\n{}",
            change.n,
            quoted_by(&change.say, view.canvas.outside, None)
        ));
    }
    let shapes = view.things.iter().map(|thing| {
        let b = &thing.body;
        let size = |key: &str| {
            b[key]
                .as_f64()
                .map_or_else(|| "?".into(), |v| v.to_string())
        };
        let kind = match (&thing.screen, b["type"].as_str().unwrap_or("shape")) {
            (Some(screen), _) => match &screen.waits_for {
                Some(who) => format!("empty screen waiting for {who}"),
                None if screen.html.is_none() => "empty screen that nobody is making".into(),
                None => format!("screen, version {}", screen.version),
            },
            (None, kind) => kind.to_owned(),
        };
        let by = thing
            .screen
            .as_ref()
            .and_then(|screen| screen.by.as_ref())
            .unwrap_or(&thing.by);
        let mut line = format!(
            "#{} {kind}, {} × {} at {},{}\n{}",
            thing.n,
            size("width"),
            size("height"),
            size("x"),
            size("y"),
            quoted("By ", by)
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
            line.push_str(&quoted_by(value, view.canvas.outside, show.another(by)));
        }
        line
    });
    let mut budget = 1470_usize.saturating_sub(text.split_whitespace().count());
    let mut omitted = 0;
    for line in notes.iter().map(|note| thread(show, note)).chain(shapes) {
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
        text.push_str(&format!("\nThis summary leaves out {omitted} of the shapes and notes. Use --json for all shapes. For notes, run {} notes --canvas {}.", show.non, view.canvas.id));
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

fn drawn(show: &Show, canvas: i64, done: &Drawn) -> String {
    let shapes = done
        .things
        .iter()
        .map(|n| format!("#{n}"))
        .collect::<Vec<_>>();
    format!(
        "Saved change {} for {}. See it with {} canvas shot {canvas}",
        done.change,
        shapes.join(", "),
        show.non
    )
}

fn size(text: Option<&str>) -> Result<Option<(u32, u32)>, Failed> {
    let Some(text) = text else { return Ok(None) };
    let sides = text.split_once(['x', 'X', '×']);
    let both = sides.and_then(|(w, h)| Some((w.trim().parse().ok()?, h.trim().parse().ok()?)));
    both.map(Some)
        .ok_or_else(|| Failed::new("Enter the width and height, such as 390x844."))
}

fn screen_saved(non: &str, canvas: i64, done: &ScreenSaved) -> String {
    let mut text = format!(
        "Saved version {} of screen #{} at change {} ({}).",
        done.version,
        done.thing,
        done.change,
        counted(done.parts as usize, "part")
    );
    if !done.left_out.is_empty() {
        text.push_str(&format!(
            "\nRemoved {}. Include all styles and images in the HTML file.",
            done.left_out.join(", ")
        ));
    }
    for (note, found) in &done.notes {
        let says = match found {
            Found::Sure => "is still on the same part",
            Found::Guess => "may point to a different part. Check its position",
            Found::Lost => "lost its place. Reply with the new location",
        };
        text.push_str(&format!("\nNote {note} {says}."));
    }
    if !done.twice.is_empty() {
        text.push_str(&format!(
            "\nGive each part a unique data-name. These names appear more than once.\n{}",
            quoted_from(&done.twice.join(", "), done.outside)
        ));
    }
    if done.parts == 0 {
        text.push_str(&format!(
            "\nThis screen has no parts to select. Scripts can’t run here. \
             Review the saved HTML with {non} canvas html {canvas} '#{}'",
            done.thing
        ));
    }
    text
}

/// What to do when somebody else was faster.
fn is_newer(mut error: Failed, read: &str) -> Failed {
    let now = &error.detail["now"];
    if let (Some(n), Some(change), true) = (
        now["thing"].as_u64(),
        now["change"].as_i64(),
        now["screen"] == true,
    ) {
        let by = quoted("", now["by"].as_str().unwrap_or_default());
        error.message = format!(
            "#{n} has changed. Nothing was saved. {read}, then use --seen {change}. Last edit by\n{by}"
        );
    }
    error
}

fn look(look: Option<&ProjectLook>) -> String {
    let Some(look) = look else {
        return "This project has no screen styles yet. Choose your own colors and fonts.".into();
    };
    let mut text =
        "Use these CSS variables to keep your screen up to date with the project’s styles."
            .to_owned();
    for color in &look.colors {
        text.push_str(&format!(
            "\nvar(--{}): {}, in dark {}",
            color.name, color.light, color.dark
        ));
    }
    for (kind, values) in [
        ("font", &look.fonts),
        ("size", &look.sizes),
        ("corner", &look.corners),
    ] {
        for one in values {
            text.push_str(&format!("\nvar(--{kind}-{}): {}", one.name, one.value));
        }
    }
    text
}

impl Ready {
    /// Saves a text of ours under a path where nothing is.
    fn keep(&self, text: &str, to: &Path) -> Result<(), Failed> {
        let sha = hex(&Sha256::digest(text.as_bytes()));
        crate::save::save(&mut text.as_bytes(), &sha, to)
            .map_err(Failed::new)?
            .ok_or_else(|| Failed::new("The file couldn't be written. Try again."))
    }

    pub(crate) fn drawing(
        &mut self,
        command: &Command,
        what: Option<&CanvasCommand>,
        (id, at): (Option<i64>, Option<i64>),
    ) -> Result<Done, Failed> {
        match what {
            None => {
                let id = id.ok_or_else(|| Failed::new("Enter a canvas number."))?;
                let notes = self.before(command, Op::Notes(NotesOf::Canvas(id)))?;
                self.look(command, Op::Canvas { id, at }, |show, view| {
                    sketch(show, view, notes)
                })
            }
            Some(CanvasCommand::List { of }) => self.look(
                command,
                Op::CanvasList(of.as_deref().map_or(CanvasOf::All, parent)),
                |show, rows: Vec<CanvasRow>| {
                    if rows.is_empty() {
                        "No canvases found.".into()
                    } else {
                        rows.iter()
                            .map(|canvas| row(show, canvas))
                            .collect::<Vec<_>>()
                            .join("\n")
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
                    picture_was: None,
                    steps: steps(text)?,
                };
                self.change(command, Op::CanvasDraw(draw), |show, done| drawn(show, *canvas, &done)).map_err(|mut error| {
                    let now = &error.detail["now"];
                    if let (Some(n), Some(change)) = (now["thing"].as_u64(), now["change"].as_i64()) {
                        let current = if now["gone"] == true { "Removed".into() } else { now["body"].to_string() };
                        let outside = now["outside"] == true;
                        let by = now["by"].as_str().and_then(|by| self.show.another(by));
                        error.message = format!("Shape #{n} changed. Nothing was saved. Review it before using --seen {change}.\n{}", with_author(&current, outside, by));
                    }
                    error
                })
            }
            Some(CanvasCommand::Screen {
                canvas,
                name,
                file,
                html,
                part,
                size: sides,
                seen,
                say,
                note,
            }) => {
                let html = html.clone().filter(|_| file.is_none()).ok_or_else(|| {
                    Failed::new("Enter the path to the HTML file or pass the HTML with --html.")
                })?;
                let new = PutScreen {
                    canvas: *canvas,
                    name: name.clone(),
                    html,
                    part: part.clone(),
                    size: size(sides.as_deref())?,
                    seen: *seen,
                    say: say.clone().unwrap_or_default(),
                    note: *note,
                };
                let read = format!(
                    "Read it with {} canvas html {canvas} {}",
                    self.show.non,
                    nonlinear_wire::for_a_shell(name)
                );
                let mut saved = None;
                let mut done = self
                    .change(command, Op::CanvasScreen(new), |show, done: ScreenSaved| {
                        saved = Some((*canvas, done.thing, done.change));
                        screen_saved(&show.non, *canvas, &done)
                    })
                    .map_err(|error| is_newer(error, &read))?;
                if let Some(saved) = saved {
                    done.text
                        .push_str(&self.after_a_screen(command, saved, *note));
                }
                Ok(done)
            }
            Some(CanvasCommand::Html {
                canvas,
                name,
                part,
                version,
                to,
            }) => {
                if let Some(to) = to {
                    crate::save::must_be_free(to).map_err(Failed::new)?;
                }
                let op = Op::CanvasHtml {
                    canvas: *canvas,
                    thing: name.clone(),
                    version: *version,
                    part: part.clone(),
                    to_save: to.is_some().then_some(true),
                    beside: None,
                };
                let mut done = self.look(command, op, |show, view: ScreenView| {
                    let by = view.by.as_deref().and_then(|by| show.another(by));
                    let parts: Vec<_> = view
                        .parts
                        .iter()
                        .filter_map(|part| part.name.as_deref())
                        .collect();
                    let mut text = format!(
                        "Screen #{}, version {}, at change {}.",
                        view.thing, view.version, view.change
                    );
                    let mut words = Vec::new();
                    if !parts.is_empty() {
                        words.push(format!("Named parts: {}", parts.join(", ")));
                    }
                    for part in &view.parts {
                        if let (Some(name), Some(fields)) = (&part.name, &part.hand) {
                            words.push(format!(
                                "The owner edited these properties of {name} directly: {}. Keep their values.",
                                fields.join(", ")
                            ));
                        }
                    }
                    if to.is_none() {
                        words.push(view.html);
                    }
                    if !words.is_empty() {
                        text.push('\n');
                        text.push_str(&with_author(&words.join("\n"), view.outside, by));
                    }
                    text
                })?;
                if let Some(to) = to {
                    self.keep(done.ok["html"].as_str().unwrap_or_default(), to)?;
                    let path = to.to_string_lossy();
                    done.text
                        .push_str(&format!("\nIts HTML is saved here:\n{}", quoted("", &path)));
                    done.ok["path"] = json!(path);
                }
                Ok(done)
            }
            Some(CanvasCommand::Picture {
                canvas,
                name,
                file: path,
                size: sides,
                seen,
                say,
                note,
            }) => {
                let sides = size(sides.as_deref())?;
                let (works, _) = self.works_in()?;
                let again = || "Copy the file to your working folder first.".to_owned();
                let file =
                    crate::from_where::look(path, &works, &crate::client::home()?, false, again)?;
                let sent = self
                    .client
                    .send_file(&self.place, &file, crate::client::WAIT);
                let sent =
                    sent.map_err(|error| crate::words::failed_for(&self.show.non, error, command))?;
                let Saved { sha, .. } = crate::commands::found(&sent.ok, None)?;
                let new = PutPicture {
                    canvas: nonlinear_wire::PictureOn::Canvas(*canvas),
                    name: name.clone(),
                    sha,
                    size: sides,
                    seen: *seen,
                    say: say.clone().unwrap_or_default(),
                    note: *note,
                };
                self.change(command, Op::CanvasPicture(new), |show, done| {
                    drawn(show, *canvas, &done)
                })
                .map_err(|error| {
                    is_newer(
                        error,
                        &format!("Review it with {} canvas {canvas}", self.show.non),
                    )
                })
            }
            Some(what @ (CanvasCommand::Shot { .. } | CanvasCommand::Check { .. })) => {
                self.see(command, what)
            }
            Some(CanvasCommand::Look { canvas }) => self.look(
                command,
                Op::CanvasLook(*canvas),
                |show, its: Option<ProjectLook>| look(its.as_ref()) + &seeing::guide(show),
            ),
            Some(CanvasCommand::Release {
                canvas,
                name,
                why,
                note,
            }) => self.change(
                command,
                Op::CanvasRelease {
                    canvas: *canvas,
                    thing: name.clone(),
                    why: why.clone(),
                    request: *note,
                },
                |show, done| drawn(show, *canvas, &done),
            ),
            Some(CanvasCommand::Undo { canvas }) => self.change(
                command,
                Op::CanvasUndo {
                    canvas: *canvas,
                    change: None,
                    anyway: None,
                },
                |show, done| drawn(show, *canvas, &done),
            ),
        }
    }

    pub(crate) fn threads(&mut self, command: &Command, of: NotesOf) -> Result<Done, Failed> {
        if let NotesOf::PagePart {
            page,
            limit,
            before,
            ..
        } = of
        {
            let part = self.look(
                command,
                Op::Notes(of),
                |show, notes: nonlinear_wire::NotesPart| {
                    let mut lines = vec![format!(
                        "Showing {} of {} notes.",
                        notes.lines.len(),
                        notes.total
                    )];
                    lines.extend(notes.lines.iter().map(|note| thread(show, note)));
                    if notes.more
                        && let Some(last) = notes.lines.last()
                    {
                        lines.push(format!(
                            "Continue with non notes --page {page} --before {} --limit {limit}.",
                            last.id
                        ));
                    }
                    lines.join("\n")
                },
            );
            return part.map_err(|mut error| {
                if before.is_some()
                    && let Some(what) = error.message.strip_suffix("Open the page again.")
                {
                    error.message = format!("{what}Start again without --before.");
                }
                error
            });
        }
        self.look(command, Op::Notes(of), |show, notes: Vec<NoteView>| {
            if notes.is_empty() {
                "No notes found.".into()
            } else {
                notes
                    .iter()
                    .map(|note| thread(show, note))
                    .collect::<Vec<_>>()
                    .join("\n")
            }
        })
    }

    pub(crate) fn new_note(
        &mut self,
        command: &Command,
        what: &NoteCommand,
    ) -> Result<Done, Failed> {
        let (canvas, thing, part, text) = match what {
            NoteCommand::New {
                file: Some(at),
                issue: Some(issue),
                text,
                ..
            } => return self.note_on_lines(command, at, issue, text),
            NoteCommand::New {
                canvas: Some(canvas),
                thing,
                part,
                text,
                ..
            } => (canvas, thing, part, text),
            NoteCommand::New { .. } => {
                return Err(Failed::new(
                    "Add --canvas NUMBER, or --issue ID and --file FILE:LINES.",
                ));
            }
            NoteCommand::Picture { note, file, plain } => {
                return self.note_picture(command, *note, file, *plain);
            }
        };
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
            let shape = view.things.iter().find(|s| s.n == *n).ok_or_else(|| {
                Failed::new(format!(
                    "Choose a shape from {} canvas {canvas}.",
                    self.show.non
                ))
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
                part: part.as_deref().map(ScreenPart::named),
                preview: None,
                html: None,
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
            plain: None,
        };
        self.change(command, Op::AddNote(note), |_, id: i64| {
            format!("Added note {id} to canvas {canvas}.")
        })
    }

    fn note_on_lines(
        &mut self,
        command: &Command,
        at: &str,
        issue: &str,
        text: &str,
    ) -> Result<Done, Failed> {
        let which = || Failed::new("Give the file and line numbers, like src/a.rs:40-42.");
        let (path, lines) = at.rsplit_once(':').ok_or_else(which)?;
        let (from, to) = lines.split_once('-').unwrap_or((lines, lines));
        let number = |text: &str| text.parse::<u32>().map_err(|_| which());
        let note = NewNote {
            pin: PinnedTo::Lines(CodeSpot {
                issue: issue.into(),
                folder: String::new(),
                path: path.strip_prefix("./").unwrap_or(path).into(),
                side: CodeSide::Now,
                from: number(from)?,
                to: number(to)?,
                quote: QuotedCode::default(),
                seen: None,
            }),
            body: text.into(),
            for_who: None,
            picture: None,
            plain: None,
        };
        self.change(command, Op::AddNote(note), |_, id: i64| {
            format!("Added note {id}.")
        })
    }

    fn note_picture(
        &mut self,
        command: &Command,
        id: i64,
        to: &Path,
        plain: bool,
    ) -> Result<Done, Failed> {
        crate::save::must_be_free(to).map_err(Failed::new)?;
        let notes: Vec<NoteView> = self.before(command, Op::Notes(NotesOf::All))?;
        let note = notes
            .into_iter()
            .find(|note| note.id == id)
            .ok_or_else(|| Failed::new("This note isn't available. Check the list of notes."))?;
        let picture = if plain { note.plain } else { note.picture };
        let sha = picture.ok_or_else(|| {
            if plain {
                return Failed::new(
                    "No unmarked picture is available. Omit --plain to request the marked picture.",
                );
            }
            Failed::new(format!(
                "This note has no picture. Read its text with {} notes.",
                self.show.non
            ))
        })?;
        let keep = |from: &mut dyn std::io::Read| crate::save::save(from, &sha, to);
        self.client
            .fetch(&self.place, &sha, crate::client::WAIT, keep)
            .map_err(|error| crate::words::failed_for(&self.show.non, error, command))?;
        let path = to.to_string_lossy();
        Ok(Done {
            ok: json!({"note":id,"path":path}),
            text: format!(
                "Saved the picture for note {id} here:\n{}",
                quoted("", &path)
            ),
            notice: None,
            more: None,
            held: None,
        })
    }
}
