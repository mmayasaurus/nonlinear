//! What of a description counts as said by whoever wrote it. GitHub shows a description as
//! Markdown and HTML, so much can stand in it that nobody sees: comments, definitions, words
//! that are folded away. And much is somebody else's: quotes, code, the notes of a package.
//!
//! This is no reader of Markdown. It names what is surely in sight, and lets go of the rest:
//! plain words, up to the first sign in their paragraph that could mean something else. What
//! it can't tell for sure takes everything after it along. Then a tie is missing, and the ID can go
//! into the title. The other way round, somebody would finish an issue with words that whoever
//! merged them never saw.
//!
//! The rules are those of CommonMark (<https://spec.commonmark.org/0.31.2/>), and GitHub's own
//! on top of them (<https://github.github.com/gfm/>).

/// The pieces of a description that are in sight, one on a line.
pub(crate) fn in_sight(body: &str) -> String {
    let body = body.replace("\r\n", "\n").replace('\r', "\n");
    let mut shown = String::new();
    let mut within = Within::Text;
    for line in body.split('\n') {
        match &within {
            Within::Code(fence) => {
                if ends(line, fence) {
                    within = Within::Text;
                }
                continue;
            }
            Within::Comment => {
                // What stands behind the end on this line belongs to it.
                if line.contains(COMMENT_ENDS) {
                    within = Within::Text;
                }
                continue;
            }
            Within::Text | Within::Lost => {}
        }
        let words = behind_markers(line);
        if is_fence(words) {
            let Some(fence) = fence_of(line) else {
                // Nobody can tell where this one ends without knowing all lists around it.
                return shown;
            };
            within = Within::Code(fence);
            continue;
        }
        if let Some(rest) = line.strip_prefix(COMMENT) {
            within = match rest.contains(COMMENT_ENDS) {
                true => Within::Text,
                false => Within::Comment,
            };
            continue;
        }
        if is_blank(line) {
            within = Within::Text;
            continue;
        }
        let is_code = is_indented(line);
        // Both can go on for some lines without another sign.
        let is_of_another = words.starts_with(['>', '[']);
        if matches!(within, Within::Lost) || is_code || is_of_another {
            if has_tag(line) {
                return shown;
            }
            if is_of_another {
                within = Within::Lost;
            }
            continue;
        }
        let (all_of_it, ends) = plain(words, &mut shown);
        shown.push('\n');
        if !all_of_it {
            within = Within::Lost;
        }
        if ends {
            return shown;
        }
    }
    shown
}

const COMMENT: &str = "<!--";
const COMMENT_ENDS: &str = "-->";

/// Where a line is.
enum Within {
    Text,
    /// In a paragraph of which the rest doesn't count.
    Lost,
    /// Between two lines like this one.
    Code(String),
    Comment,
}

/// Adds the plain words at the beginning of a line. Says whether that was all of it, and
/// whether nothing after it can count.
fn plain(line: &str, into: &mut String) -> (bool, bool) {
    let mut rest = line;
    loop {
        // A stroke takes away the meaning of what comes next. The others begin a link, a
        // picture, a formula, a cell of a table, or something that is struck out.
        let Some(at) = rest.find(['<', '`', '\\', '[', '$', '|', '~']) else {
            into.push_str(rest);
            return (true, false);
        };
        let (before, from) = rest.split_at(at);
        into.push_str(before);
        let behind = match from.as_bytes()[0] {
            b'`' => behind_code(from),
            b'<' if from.starts_with(COMMENT) => {
                let end = from.find(COMMENT_ENDS);
                end.map(|end| &from[end + COMMENT_ENDS.len()..])
            }
            // A sign for "less than".
            b'<' if !has_tag(from) => {
                into.push('<');
                rest = &from[1..];
                continue;
            }
            _ => None,
        };
        let Some(behind) = behind else {
            return (false, has_tag(from));
        };
        // So that the words before it and after it are no sentence.
        into.push('`');
        rest = behind;
    }
}

/// What comes after a piece of code that begins here, if it ends on the same line.
fn behind_code(from: &str) -> Option<&str> {
    let ticks = |text: &str| text.len() - text.trim_start_matches('`').len();
    let long = ticks(from);
    let mut rest = &from[long..];
    while let Some(at) = rest.find('`') {
        let count = ticks(&rest[at..]);
        rest = &rest[at + count..];
        if count == long {
            return Some(rest);
        }
    }
    None
}

/// Something in it could be a tag of HTML or the beginning of a comment. What comes after such
/// a tag can be folded away, until another one that can stand anywhere.
fn has_tag(text: &str) -> bool {
    let mut behind = text.split('<').skip(1);
    behind.any(|behind| behind.starts_with(|c: char| c.is_ascii_alphabetic() || "/!?".contains(c)))
}

/// Without the signs that make a line a part of a list, and the spaces around them.
fn behind_markers(line: &str) -> &str {
    let mut words = line.trim_start_matches(SPACES);
    loop {
        let number = words.trim_start_matches(|c: char| c.is_ascii_digit());
        let behind = match number.len() < words.len() {
            true => number.strip_prefix(['.', ')']),
            false => words.strip_prefix(['-', '*', '+']),
        };
        match behind.filter(|behind| behind.starts_with(SPACES)) {
            Some(behind) => words = behind.trim_start_matches(SPACES),
            None => return words,
        }
    }
}

const SPACES: [char; 2] = [' ', '\t'];

/// Other characters that nobody sees make no empty line.
fn is_blank(line: &str) -> bool {
    line.trim_matches(SPACES).is_empty()
}

/// It can be code because of the spaces before it, or behind the sign of a list.
fn is_indented(line: &str) -> bool {
    let words = behind_markers(line);
    let before = &line[..line.len() - words.len()];
    before.contains('\t') || before.contains("    ")
}

fn is_fence(words: &str) -> bool {
    words.starts_with("```") || words.starts_with("~~~")
}

/// The signs that begin a block of code, if they stand at the very beginning of the line.
fn fence_of(line: &str) -> Option<String> {
    let sign = line.chars().next().filter(|c| matches!(c, '`' | '~'))?;
    let behind = line.trim_start_matches(sign);
    let fence = &line[..line.len() - behind.len()];
    // Those would make it code in a line.
    (fence.len() >= 3 && !behind.contains('`')).then(|| fence.to_owned())
}

fn ends(line: &str, fence: &str) -> bool {
    let words = line.trim_start_matches(' ');
    let is_near = line.len() - words.len() < 4;
    let behind = words.strip_prefix(fence);
    let sign = fence.chars().next().unwrap_or_default();
    is_near && behind.is_some_and(|behind| is_blank(behind.trim_start_matches(sign)))
}
