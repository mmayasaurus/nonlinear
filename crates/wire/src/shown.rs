//! The step that a text goes through before somebody reads it. What others wrote can hold
//! characters that move the cursor, change colors, turn the direction or can't be seen. `�`
//! stands for each of them. `non` prints nothing else, and what the window copies of an issue
//! goes through here too, so that the two never differ in what they let through.

use std::borrow::Cow;
use std::io::{self, Write};

use serde::Serialize;
use serde_json::ser::{Formatter, Serializer};

use crate::{as_seen, hidden_in, is_hidden, is_invisible};

fn marked(text: &str) -> impl Iterator<Item = (char, bool)> {
    // A leading selector or joiner has no letter of its own before it.
    hidden_in(&format!("x{text}"))
        .into_iter()
        .skip(1)
        .map(|(c, why)| {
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
    marked(text).collect()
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
        let mut seen: String = marked(&words)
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

/// Says of each character of a text whether it has to be escaped.
type Marks = fn(&str) -> Vec<(char, bool)>;

/// Write compact JSON for a terminal or header. Check the text before escaping it,
/// so a digit in an escape can't make the next character look like part of a keycap.
pub fn write_json(
    value: &impl Serialize,
    to: &mut impl Write,
    marks: Marks,
) -> serde_json::Result<()> {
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
        if is_plain(text) {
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
mod tests {
    use super::*;

    #[test]
    fn a_selector_at_the_start_has_no_letter_to_go_with() -> serde_json::Result<()> {
        let text = "\u{fe0f}a";
        assert_eq!(hides_in(text), [('\u{fe0f}', true), ('a', false)]);
        assert_eq!(line_shown(text), "�a");
        assert_eq!(text_shown(text), "�a");
        assert!(!is_readable_line(text));
        assert_eq!(stripped(text, true), "a");
        assert_eq!(stripped(text, false), "a");

        let mut json = Vec::new();
        write_json(&text, &mut json, hides_in)?;
        assert_eq!(json, br#""\ufe0fa""#);
        assert_eq!(serde_json::from_slice::<String>(&json)?, text);
        Ok(())
    }

    #[test]
    fn what_only_hides_once_another_is_gone_goes_too() {
        // Each round takes one away, and only then the next one has nothing to go with.
        let astray = |many: usize| "\u{fe0f}\u{200d}".chars().cycle().take(many);
        let named = |many| {
            ['a']
                .into_iter()
                .chain(astray(many))
                .chain("👩\u{200d}💻".chars())
        };
        for between_ticks in [true, false] {
            let few: String = named(3).collect();
            assert_eq!(stripped(&few, between_ticks), "a👩\u{200d}💻");
            // After the last round nothing that can't be seen is left, wanted or not.
            let many: String = named(12).collect();
            assert_eq!(stripped(&many, between_ticks), "a👩💻");
        }
    }
}
