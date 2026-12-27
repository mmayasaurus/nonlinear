//! Everything `non` prints goes through `print`. What others wrote can hold
//! characters that move the cursor, change colors or can't be seen, and none of
//! them gets to a terminal or an agent as it is.

use std::fs::File;
use std::io::{self, BufWriter, ErrorKind, Write};
use std::os::fd::AsFd;

use nix::unistd::dup2_stdout;
use nonlinear_wire::{hidden_in, is_hidden};
use serde::Serialize;
use serde_json::ser::{Formatter, Serializer};
use serde_json::{Error, Value};

/// Where something is printed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum To {
    Output,
    Errors,
}

/// What is printed. Each ends with a line break.
#[derive(Debug, Clone, Copy)]
pub(crate) enum What<'a> {
    /// In text, `�` stands for a character that could hide something.
    Text(&'a str),
    /// In JSON it is written as an escape, so nothing is lost.
    Json(&'a Value),
}

/// What came of printing something.
#[derive(Debug)]
pub(crate) enum Printed {
    Yes,
    /// Whoever was reading has stopped, as `head` does.
    NobodyReads,
    No(io::Error),
}

/// Standard output for a protocol alone. Whatever else prints from now on, a library or a
/// mistake, goes to the errors instead.
pub(crate) fn for_a_protocol() -> io::Result<File> {
    let own = io::stdout().as_fd().try_clone_to_owned()?;
    dup2_stdout(io::stderr())?;
    Ok(File::from(own))
}

/// The only function that prints.
pub(crate) fn print(to: To, what: What) -> Printed {
    // Not the macros: they end the program when nobody reads any more.
    let done = match to {
        To::Output => write(io::stdout().lock(), what),
        To::Errors => write(io::stderr().lock(), what),
    };
    match done {
        Ok(()) => Printed::Yes,
        Err(error) if error.kind() == ErrorKind::BrokenPipe => Printed::NobodyReads,
        Err(error) => Printed::No(error),
    }
}

fn write(to: impl Write, what: What) -> io::Result<()> {
    let mut to = BufWriter::new(to);
    match what {
        What::Text(text) => {
            for line in text.strip_suffix('\n').unwrap_or(text).split('\n') {
                safely(line, &mut to)?;
                to.write_all(b"\n")?;
            }
        }
        What::Json(value) => {
            json(value, &mut to, odd)?;
            to.write_all(b"\n")?;
        }
    }
    to.flush()
}

/// A text as `What::Text` would print it, for one that goes out inside of JSON, and
/// that somebody reads after that has been undone.
pub(crate) fn as_text(text: &str) -> String {
    let lines = text.split('\n').map(|line| {
        let mut shown = Vec::new();
        // Writing to memory never fails.
        let _ = safely(line, &mut shown);
        String::from_utf8_lossy(&shown).into_owned()
    });
    lines.collect::<Vec<_>>().join("\n")
}

/// A value as JSON in plain ASCII, for a header.
pub(crate) fn ascii(value: &impl Serialize) -> Result<String, Error> {
    let mut written = Vec::new();
    json(value, &mut written, |text| {
        text.chars().map(|c| (c, !matches!(c, ' '..='~'))).collect()
    })?;
    // Nothing else is in it.
    Ok(String::from_utf8_lossy(&written).into_owned())
}

/// Each character of a text, and whether it could hide something. The text is
/// taken for a piece out of the middle of a line, so a joiner at its beginning
/// counts as one that nothing needs.
fn odd(text: &str) -> Vec<(char, bool)> {
    let mut marked = hidden_in(&format!("x{text}")).into_iter();
    marked.next();
    marked
        .map(|(c, why)| {
            // These two break a line without being control characters.
            let breaks = matches!(c, '\u{2028}' | '\u{2029}');
            (c, why.is_some() || is_hidden(c) || breaks)
        })
        .collect()
}

fn plain(text: &str) -> bool {
    text.bytes().all(|b| matches!(b, b' '..=b'~' | b'\t'))
}

fn safely(line: &str, to: &mut impl Write) -> io::Result<()> {
    if plain(line) {
        return to.write_all(line.as_bytes());
    }
    for (c, odd) in odd(line) {
        let shown = if odd && c != '\t' { '\u{fffd}' } else { c };
        to.write_all(shown.encode_utf8(&mut [0; 4]).as_bytes())?;
    }
    Ok(())
}

/// Says of each character of a text whether it has to be escaped.
type Marks = fn(&str) -> Vec<(char, bool)>;

fn json(value: &impl Serialize, to: &mut impl Write, marks: Marks) -> Result<(), Error> {
    value.serialize(&mut Serializer::with_formatter(to, Escaped(marks)))
}

/// Writes JSON in one line, with escapes for what `Marks` says besides those that
/// JSON needs.
struct Escaped(Marks);

impl Formatter for Escaped {
    fn write_string_fragment<W>(&mut self, to: &mut W, text: &str) -> io::Result<()>
    where
        W: ?Sized + Write,
    {
        if plain(text) {
            return to.write_all(text.as_bytes());
        }
        for (c, escape) in (self.0)(text) {
            if escape {
                for unit in c.encode_utf16(&mut [0; 2]) {
                    write!(to, "\\u{unit:04x}")?;
                }
            } else {
                to.write_all(c.encode_utf8(&mut [0; 4]).as_bytes())?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
#[path = "output_tests.rs"]
mod output_tests;
