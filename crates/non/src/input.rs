//! Text from standard input, for whatever a shell would change on its way.

use std::fs::File;
use std::io::{self, IsTerminal, Read};
use std::path::{Path, PathBuf};

use nonlinear_wire::{MAX_CALL, MAX_TEXT, quoted};

use crate::args::{Asks, CanvasCommand, Command, NoteCommand, PageCommand};
use crate::from_where::{ReadFrom, may_be_read};
use crate::output::{To, What, print};
use crate::words::{attach_line, id_of};

/// The one place where `-` stands for the text on standard input.
const DASH: &str = "-";

/// Puts what is on standard input in the place of a `-`, if there is one, and what is in
/// a file where its path was named. `dash_is_text` says that one among the words stands
/// for itself. Nothing is read from `home`, the data folder. Gives back which file it was, and
/// nothing may be sent before somebody has looked where that is.
pub(crate) fn fill(
    command: &mut Command,
    home: &Path,
    dash_is_text: bool,
    quietly: bool,
    non: &str,
) -> Result<Option<ReadFrom>, String> {
    if matches!(command, Command::Page { .. })
        && let Some((file, text)) = description(command)
        && text.is_none()
        && file.is_none()
    {
        *text = Some(DASH.into());
    }
    let (written, from) = from_file(command, home, non)?.unzip();
    let is_dash = |desc: &Option<String>| desc.as_deref() == Some(DASH);
    let describes = description(command).is_some_and(|(_, desc)| is_dash(desc));
    let read = from_input(command, home, dash_is_text, quietly, non)?;
    // A program that failed leaves nothing too, and a pipe that somebody forgot. Then a text
    // that is there would be gone.
    let nothing = |text: &String| text.trim().is_empty();
    let (no_file, no_input) = (
        written.as_ref().is_some_and(nothing),
        read.as_ref().is_some_and(nothing),
    );
    if no_file || no_input {
        let mut why = "No text was provided. Nothing was done.".to_owned();
        if (no_file || describes) && matches!(command, Command::Edit { .. }) {
            why.push_str(" To leave the description empty: --desc \"\"");
        }
        return Err(why);
    }
    // Only now: a file with nothing but a - in it says just that.
    if let (Some(text), Some((_, desc))) = (written, description(command)) {
        *desc = Some(text);
    }
    Ok(from.flatten())
}

/// The path of a file and the text that a command can take for a description.
fn description(command: &mut Command) -> Option<(&mut Option<PathBuf>, &mut Option<String>)> {
    match command {
        Command::Page {
            what:
                Some(
                    PageCommand::Write { words, .. }
                    | PageCommand::New { words, .. }
                    | PageCommand::Add { words, .. },
                ),
            ..
        } => Some((&mut words.file, &mut words.text)),
        Command::Review { file, answer, .. } => Some((file, answer)),
        Command::Edit { edits, .. } => Some((&mut edits.description_file, &mut edits.desc)),
        Command::Create {
            description_file,
            desc,
            ..
        } => Some((description_file, desc)),
        Command::Canvas {
            what: Some(CanvasCommand::Screen { file, html, .. }),
            ..
        } => Some((file, html)),
        _ => None,
    }
}

/// A text, and the file that it is from.
type Written = (String, Option<ReadFrom>);

/// The text of the file that the command names for a description, if it names one. As
/// elsewhere, a path that is only a - is standard input.
fn from_file(command: &mut Command, home: &Path, non: &str) -> Result<Option<Written>, String> {
    let page = matches!(command, Command::Page { .. });
    let Some((file, desc)) = description(command) else {
        return Ok(None);
    };
    let Some(path) = file.take() else {
        return Ok(None);
    };
    if path.as_os_str() == DASH {
        *desc = Some(DASH.into());
        return Ok(None);
    }
    let name = quoted("", &path.to_string_lossy());
    let file = File::open(&path).map_err(|error| {
        format!("This file can't be opened, so nothing was done. Details: {error}\n{name}")
    })?;
    may_be_read(&file, home)?;
    let from = ReadFrom::of(&file, &path);
    let place = "this file";
    let text = all_of(file, place)
        .and_then(|all| {
            all.map(|all| {
                if page {
                    markdown(all)
                } else {
                    as_text(all, place, non)
                }
            })
            .transpose()
        })
        .map_err(|why| format!("{why}\n{name}"))?;
    if let Some(text) = text.filter(|text| text.chars().count() <= MAX_TEXT) {
        return Ok(Some((text, from)));
    }
    if page {
        return Err("This page is too long. Write one section at a time.".into());
    }
    if matches!(command, Command::Canvas { .. }) {
        return Err("This screen is too large. Use smaller pictures and try again.".into());
    }
    // A new one has no ID yet.
    let id = id_of(command).unwrap_or("ABC-12");
    Err(format!(
        "The file is too long for a description. Nothing changed. Attach it instead: {}",
        attach_line(non, id, &path, "")
    ))
}

/// Gives back what was read, if there was a place for it.
fn from_input(
    command: &mut Command,
    home: &Path,
    dash_is_text: bool,
    quietly: bool,
    non: &str,
) -> Result<Option<String>, String> {
    let page = matches!(command, Command::Page { .. });
    let mut dashes = dashes(command, dash_is_text);
    let Some(text) = dashes.pop() else {
        return Ok(None);
    };
    if !dashes.is_empty() {
        return Err(
            "There is more than one - in that command, and standard input can only be read once. \
             Nothing was done. Give one text that way, and the others as they are."
                .into(),
        );
    }
    let stdin = io::stdin();
    // The shell can have opened a file for it.
    may_be_read(&stdin, home)?;
    if let Some(hint) = hint(stdin.is_terminal(), quietly) {
        print(To::Errors, What::Text(hint));
    }
    *text = if page {
        markdown(
            all_of(stdin.lock(), "standard input")?
                .ok_or("This page is too long. Write one section at a time.")?,
        )?
    } else {
        read(stdin.lock(), non)?
    };
    Ok(Some(text.clone()))
}

/// What somebody has to know who types the text by hand. Otherwise it looks as if
/// nothing happened.
fn hint(terminal: bool, quietly: bool) -> Option<&'static str> {
    (terminal && !quietly)
        .then_some("Reading the text from here. End it with Ctrl-D on a line of its own.")
}

/// Every `-` that stands for a text.
pub(crate) fn dashes(command: &mut Command, dash_is_text: bool) -> Vec<&mut String> {
    let (words, options): (Option<&mut Vec<String>>, Vec<&mut String>) = match command {
        Command::Note { .. }
        | Command::Canvas {
            what: Some(CanvasCommand::Draw { .. }),
            ..
        } if dash_is_text => (None, vec![]),
        Command::Canvas {
            what: Some(CanvasCommand::Draw { steps, .. }),
            ..
        } => (None, vec![steps]),
        Command::Canvas {
            what: Some(CanvasCommand::Screen { html, .. }),
            ..
        } => (None, html.iter_mut().collect()),
        Command::Note {
            what: Some(NoteCommand::New { text, .. }),
            ..
        } => (None, vec![text]),
        Command::EditFolder { text, .. } => (None, vec![text]),
        Command::Note { text, .. } => (None, text.iter_mut().collect()),
        Command::Wait { .. } | Command::Notes { .. } | Command::Canvas { .. } => (None, vec![]),
        Command::Say { text, .. }
        | Command::Comment { text, .. }
        | Command::Resolve { text, .. }
        | Command::Update { text, .. }
        | Command::Done { text, .. }
        | Command::Unclaim { reason: text, .. }
        | Command::Stuck { why: text, .. }
        | Command::Prove { text, .. }
        | Command::Ask {
            what: Some(Asks::Answered { answer: text, .. }),
            ..
        } => (Some(text), Vec::new()),
        Command::Ask {
            question,
            choices,
            pick,
            reason,
            meanwhile,
            ..
        } => {
            let given = [pick, reason, meanwhile].into_iter().flatten();
            (Some(question), choices.iter_mut().chain(given).collect())
        }
        Command::Create {
            title,
            desc,
            from,
            done_means,
            ..
        } => (
            Some(title),
            done_means.iter_mut().chain(desc).chain(from).collect(),
        ),
        Command::Pr { title, text, .. } => (None, title.iter_mut().chain(text).collect()),
        Command::Edit { edits, .. } => {
            let given = [&mut edits.title, &mut edits.desc];
            (None, given.into_iter().flatten().collect())
        }
        Command::Review { answer, .. } => (None, answer.iter_mut().collect()),
        Command::Opinion {
            answer, summary, ..
        } => (None, answer.iter_mut().chain(summary).collect()),
        Command::Vote { why, skip, .. } => (None, why.iter_mut().chain(skip).collect()),
        Command::Learn { fact, source, .. } => (Some(fact), vec![source]),
        Command::Handoff {
            tried, works, next, ..
        } => (None, [tried, works, next].into_iter().flatten().collect()),
        Command::Check { verdict, .. } => {
            let given = [&mut verdict.pass, &mut verdict.fail];
            (None, given.into_iter().flatten().collect())
        }
        Command::Page { .. } => (
            None,
            description(command)
                .and_then(|(_, text)| text.as_mut())
                .into_iter()
                .collect(),
        ),
        Command::Pause { .. }
        | Command::Resume { .. }
        | Command::Folders
        | Command::Folder { .. }
        | Command::Pages { .. }
        | Command::Suggestion { .. }
        | Command::SignOn { .. }
        | Command::SignOff
        | Command::Run { .. }
        | Command::Hooks { .. }
        | Command::Hook { .. }
        | Command::Mcp
        | Command::Whoami
        | Command::Next { .. }
        | Command::Cycles { .. }
        | Command::Opinions { .. }
        | Command::Votes { .. }
        | Command::Roadmap
        | Command::Automations { .. }
        | Command::Templates { .. }
        | Command::Rules
        | Command::Triage { .. }
        | Command::List { .. }
        | Command::Areas { .. }
        | Command::Projects { .. }
        | Command::Mine
        | Command::CheckLog { .. }
        | Command::View { .. }
        | Command::Fields { .. }
        | Command::Set { .. }
        | Command::React { .. }
        | Command::Rooms
        | Command::Read { .. }
        | Command::Comments { .. }
        | Command::Search { .. }
        | Command::Map { .. }
        | Command::Brief { .. }
        | Command::Start { .. }
        | Command::Merge { .. }
        | Command::Claim { .. }
        | Command::Attach { .. }
        | Command::Save { .. } => (None, Vec::new()),
    };
    // Among other words it is one of them.
    let alone = words.filter(|words| words.len() == 1 && !dash_is_text);
    let words = alone.into_iter().flatten();
    words.chain(options).filter(|text| *text == DASH).collect()
}

fn markdown(all: Vec<u8>) -> Result<String, String> {
    String::from_utf8(all).map_err(|_| "Save the Markdown as UTF-8 and try again.".to_owned())
}

fn read(from: impl Read, non: &str) -> Result<String, String> {
    let place = "standard input";
    let all = all_of(from, place)?.ok_or_else(|| {
        format!(
            "There is more than {} on {place}, so nothing was done. Put a long text in a file, \
             then attach it with {non} attach ABC-12 PATH",
            nonlinear_wire::size_down(MAX_CALL as u64)
        )
    })?;
    as_text(all, place, non)
}

/// All bytes, or nothing if it is more than fits into a call. `place` is what a sentence
/// calls where they come from.
pub(crate) fn all_of(from: impl Read, place: &str) -> Result<Option<Vec<u8>>, String> {
    let mut all = Vec::new();
    // One more than fits, to know whether there is more.
    from.take(MAX_CALL as u64 + 1)
        .read_to_end(&mut all)
        .map_err(|error| {
            format!("What is in {place} can't be read, so nothing was done. Details: {error}")
        })?;
    Ok((all.len() <= MAX_CALL).then_some(all))
}

fn as_text(all: Vec<u8>, place: &str, non: &str) -> Result<String, String> {
    let mut text = String::from_utf8(all).map_err(|_| {
        format!(
            "The input from {place} isn't UTF-8 text. Nothing was done. Convert it first, or \
             attach it as a file: {non} attach ABC-12 PATH"
        )
    })?;
    if text.ends_with('\n') {
        text.pop();
        if text.ends_with('\r') {
            text.pop();
        }
    }
    Ok(text)
}

#[cfg(test)]
#[path = "input_tests.rs"]
mod input_tests;
