//! The step that a text goes through before somebody reads it. What others wrote can hold
//! characters that move the cursor, change colors, turn the direction or can't be seen. `�`
//! stands for each of them. `non` prints nothing else, and what the window copies of an issue
//! goes through here too, so that the two never differ in what they let through.

use std::borrow::Cow;

use crate::{hidden_in, is_hidden};

/// Each character of a text, and whether it could hide something. The text is taken for a
/// piece out of the middle of a line, so a joiner at its beginning counts as one that
/// nothing needs.
pub fn hides_in(text: &str) -> Vec<(char, bool)> {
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
