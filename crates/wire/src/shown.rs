//! The step that a text goes through before somebody reads it. What others wrote can hold
//! characters that move the cursor, change colors, turn the direction or can't be seen. `�`
//! stands for each of them. `non` prints nothing else, and what the window copies of an issue
//! goes through here too, so that the two never differ in what they let through.

use std::borrow::Cow;
use std::io::{self, Write};

use crate::{as_seen, hidden_in, is_hidden, is_invisible};

fn marked(text: &str) -> impl Iterator<Item = (char, bool)> {
    hidden_in(text).into_iter().map(|(c, why)| {
        // These two break a line without being control characters.
        let breaks = matches!(c, '\u{2028}' | '\u{2029}');
        (c, why.is_some() || is_hidden(c) || breaks)
    })
}

/// Whether a whole line can be taken for what it looks like.
pub fn is_readable_line(text: &str) -> bool {
    marked(text).all(|(_, odd)| !odd)
}

/// Each character of a text, and whether it could hide something. The text is taken for a
/// piece out of the middle of a line, so a joiner at its beginning counts as one that
/// nothing needs.
pub fn hides_in(text: &str) -> Vec<(char, bool)> {
    marked(&format!("x{text}")).skip(1).collect()
}

/// What shows of a name on one line. Between backticks, omit backticks too and put
/// a space for each control character. In chat names only whitespace gets a space.
pub fn stripped(text: &str, between_ticks: bool) -> String {
    let mut words = if between_ticks {
        text.to_owned()
    } else {
        text.replace(char::is_whitespace, " ")
    };
    // Removing a character can leave the next joiner beside a different letter.
    // Stop after four passes even if each takes out only one character.
    for _ in 0..4 {
        let quoted;
        let source = if between_ticks {
            quoted = format!("`{words}");
            &quoted
        } else {
            &words
        };
        let mut seen: String = marked(source)
            .filter_map(|(c, odd)| {
                if between_ticks && (c.is_control() || c.is_whitespace()) {
                    Some(' ')
                } else if odd || (between_ticks && c == '`') {
                    None
                } else {
                    Some(c)
                }
            })
            .collect();
        if between_ticks {
            seen = seen.split_whitespace().collect::<Vec<_>>().join(" ");
        }
        if seen == words {
            return words;
        }
        words = seen;
    }
    if between_ticks {
        as_seen(&words)
    } else {
        words.retain(|c| !is_invisible(c));
        words
    }
}

/// Whether a text is plain ASCII that can be seen, with tabs. Nothing hides in such a one.
pub fn is_plain(text: &str) -> bool {
    text.bytes().all(|b| matches!(b, b' '..=b'~' | b'\t'))
}

/// One line as it is shown: `�` stands for each character that could hide something. A tab
/// stays.
pub fn line_shown(line: &str) -> Cow<'_, str> {
    if is_plain(line) {
        return Cow::Borrowed(line);
    }
    let shown = |(c, odd): (char, bool)| if odd && c != '\t' { '\u{fffd}' } else { c };
    Cow::Owned(hides_in(line).into_iter().map(shown).collect())
}

/// A text as it is shown, line by line.
pub fn text_shown(text: &str) -> String {
    let lines: Vec<Cow<str>> = text.split('\n').map(line_shown).collect();
    lines.join("\n")
}

/// Write a fragment of compact JSON for a terminal or header. The extra escapes
/// must give back exactly the same text when the JSON is read.
pub fn write_escaped<W: Write + ?Sized>(
    to: &mut W,
    text: &str,
    marks: fn(&str) -> Vec<(char, bool)>,
) -> io::Result<()> {
    if is_plain(text) {
        return to.write_all(text.as_bytes());
    }
    for (c, escape) in marks(text) {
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
