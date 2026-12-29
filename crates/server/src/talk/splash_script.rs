//! Reads a script that somebody started Splash with until now. It is read as text, line by
//! line, and never run. What only a shell could work out is left out, and said.

use std::path::{Path, PathBuf};

use nonlinear_core::ModelAt;
use nonlinear_wire::{MORE, Tuning};
use serde_json::{Value, json};

use super::engine::Script;
use super::splash_options::{can_start, look, typed};

/// The options that have nothing to do with this one start, or that Nonlinear sets itself.
/// What is said about each.
const OURS: [(&str, &str); 7] = [
    ("--api-key", "Nonlinear makes a new key at each start."),
    (
        "--port",
        "It has no port at first. You can open one afterwards.",
    ),
    (
        "--host",
        "It has no port at first. You can open one afterwards.",
    ),
    (
        "--allowed-host",
        "It has no port at first. You can open one afterwards.",
    ),
    (
        "--allowed-origin",
        "It has no port at first. You can open one afterwards.",
    ),
    ("--no-webui", ""),
    ("--offline", ""),
];

pub(super) fn read(text: &str, home: &Path) -> Result<Script, String> {
    let mut left_out = Vec::new();
    let mut found: Option<Vec<String>> = None;
    for (number, line) in lines(text) {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let words = shlex::split(&line).unwrap_or_default();
        let serves = words
            .windows(2)
            .position(|two| is_splash(&two[0]) && two[1] == "serve");
        match serves {
            Some(at) if found.is_none() => {
                if at > 0 {
                    left_out.push(format!(
                        "Line {number}: what stands before Splash there wasn't taken over."
                    ));
                }
                found = Some(words[at + 2..].to_vec());
            }
            _ => left_out.push(format!(
                "Line {number} wasn't taken over. Nothing of it runs."
            )),
        }
    }
    let words = found.ok_or("There is no line with `splash serve` in this file.")?;
    let words = up_to_the_end(words, &mut left_out);
    let mut hub = None;
    let mut files = None;
    let mut helper = None;
    let mut start = Tuning::default();
    let mut more: Vec<String> = Vec::new();
    let options = typed(&words).map_err(|_| {
        "Nonlinear can't read the line with `splash serve` in this file. Add the model by its \
         folder instead."
    })?;
    for option in options {
        let name = option.name.to_ascii_lowercase();
        if let Some((_, why)) = OURS.iter().find(|(one, _)| *one == name) {
            if !why.is_empty() {
                left_out.push(format!("{name}: {why}"));
            }
            continue;
        }
        let value = match option.value.as_deref().map(|value| in_words(value, home)) {
            Some(None) => {
                left_out.push(format!("{name}: only a shell can tell what it stands for."));
                continue;
            }
            Some(value) => value,
            None => None,
        };
        match (&*name, value) {
            ("--model", Some(value)) => hub = Some(value),
            ("--model-dir", Some(value)) => files = Some(value),
            ("--draft-model", Some(value)) if value.starts_with('/') => {
                helper = Some(PathBuf::from(value));
            }
            ("--draft-model", _) => left_out.push(format!(
                "{name}: choose the folder of the model that makes it quicker yourself."
            )),
            (_, value) => {
                // Those that the page shows by themselves go there, if the value fits.
                let mut with = start.clone();
                let is_shown = can_start().iter().any(|one| one.name() == name);
                with.0.insert(name.clone(), as_value(value.as_deref()));
                if is_shown && look(&with).is_ok() {
                    start = with;
                } else {
                    more.push(one_line(&option.name, value.as_deref())?);
                }
            }
        }
    }
    if !more.is_empty() {
        start.0.insert(MORE.into(), json!(more.join("\n")));
    }
    // Also what nobody has looked at can be taken along. What can't be used at all is said.
    look(&start)?;
    let model = match files.map(PathBuf::from) {
        Some(path) if !path.is_absolute() || !path.exists() => {
            return Err(
                "The model of this script isn't where the script says. Add the model by its folder \
                 instead."
                    .into(),
            );
        }
        Some(path) if path.is_dir() => ModelAt::Folder(path),
        Some(path) => ModelAt::File(path),
        None => ModelAt::Hub(hub.clone().ok_or("This script names no model.")?),
    };
    let name = match &model {
        ModelAt::Folder(path) | ModelAt::File(path) => path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned()),
        ModelAt::Hub(name) | ModelAt::Named(name) => name.rsplit('/').next().map(str::to_owned),
    };
    Ok(Script {
        name: name.unwrap_or_default(),
        model,
        helper,
        start,
        left_out,
    })
}

/// Each line with the number of its first one: a line that ends with `\` goes on.
fn lines(text: &str) -> Vec<(usize, String)> {
    let mut all = Vec::new();
    let mut begun: Option<(usize, String)> = None;
    for (at, line) in text.lines().enumerate() {
        let line = line.trim();
        let goes_on = line.strip_suffix('\\');
        let (_, so_far) = begun.get_or_insert((at + 1, String::new()));
        so_far.push_str(goes_on.unwrap_or(line));
        if goes_on.is_some() {
            so_far.push(' ');
        } else if let Some(whole) = begun.take() {
            all.push(whole);
        }
    }
    all.extend(begun);
    all
}

fn is_splash(word: &str) -> bool {
    Path::new(word)
        .file_name()
        .is_some_and(|name| name == "splash")
}

/// A second command can stand on the same line. It ends the options, and is said.
fn up_to_the_end(words: Vec<String>, left_out: &mut Vec<String>) -> Vec<String> {
    let ends = |word: &String| {
        let marks = [";", "&", "|", ">", "<", "2>"];
        marks.iter().any(|mark| word.starts_with(mark)) || word.ends_with([';', '&', '|'])
    };
    let Some(at) = words.iter().position(ends) else {
        return words;
    };
    left_out.push("What stands behind the options of Splash wasn't taken over.".into());
    let mut kept: Vec<String> = words.into_iter().take(at + 1).collect();
    // The last one can have its mark right behind it.
    let last = kept.pop().unwrap_or_default();
    let word = last.trim_end_matches([';', '&', '|']);
    if !word.is_empty() && word.len() < last.len() && !word.contains(['>', '<']) {
        kept.push(word.to_owned());
    }
    kept
}

/// A value without a shell. The home folder is all that is put in for it.
fn in_words(value: &str, home: &Path) -> Option<String> {
    let home = home.to_str()?;
    let value = match value.strip_prefix("~/") {
        Some(rest) => format!("{home}/{rest}"),
        None => value
            .replace("${HOME}", home)
            .replace("$HOME/", &format!("{home}/")),
    };
    (!value.contains(['$', '`'])).then_some(value)
}

fn as_value(value: Option<&str>) -> Value {
    match value {
        None => json!(true),
        // The page has a number for this one.
        Some(value) => value
            .parse::<f64>()
            .ok()
            .filter(|_| !value.ends_with(|c: char| c.is_alphabetic()))
            .map_or_else(|| json!(value), |number| json!(number)),
    }
}

/// As the owner would write it into the free line.
fn one_line(name: &str, value: Option<&str>) -> Result<String, String> {
    let Some(value) = value else {
        return Ok(name.to_owned());
    };
    let value = shlex::try_quote(value).map_err(|_| "This script can't be read as text.")?;
    Ok(format!("{name} {value}"))
}

#[cfg(test)]
#[path = "splash_script_tests.rs"]
mod splash_script_tests;
