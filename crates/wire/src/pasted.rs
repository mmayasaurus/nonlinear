//! The list as both the window and the command read it.

use serde::{Deserialize, Serialize};
use unicode_segmentation::UnicodeSegmentation;

use crate::{breaks_line, hidden_in, is_hidden, is_invisible};

/// One possible issue. A tick is shown, but left out when filing by default.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Listed {
    pub title: String,
    pub text: String,
    /// Zero-based index of the parent in this list.
    pub under: Option<usize>,
    pub ticked: bool,
}

/// What the window shows before the owner chooses which lines to file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ListPreview {
    pub line: Listed,
    /// Existing issue IDs, closest first.
    pub duplicates: Vec<String>,
}

/// The same limit applies when a title is filed.
pub const TITLE_LIMIT: usize = 500;

/// Read without looking anything up.
pub fn read(text: &str) -> Vec<Listed> {
    read_with_heading(text).0
}

/// Also tell the command which line went into a description as a heading.
pub fn read_with_heading(text: &str) -> (Vec<Listed>, Option<String>) {
    let mut list: Vec<Listed> = Vec::new();
    // Keep a stack so even a list that keeps going deeper needs no recursion.
    let mut parents = Vec::new();
    let text = text.replace("\r\n", "\n");
    let mut lines = text.split(breaks_line).peekable();
    let mut heading = None;
    let mut taken = None;
    while let Some(raw) = lines.next() {
        let line = trimmed(raw);
        if line.is_empty() {
            continue;
        }
        let indent = indentation(raw);
        // A fence or a table is an example, even when it contains list markers.
        let fence = ['`', '~'].into_iter().find_map(|mark| {
            let width = line.len() - line.trim_start_matches(mark).len();
            (width >= 3 && (mark != '`' || !line[width..].contains('`'))).then_some((mark, width))
        });
        let table = fence.is_none()
            && line.contains('|')
            && (line.starts_with('|')
                || lines.peek().is_some_and(|row| {
                    row.contains('|')
                        && row.contains('-')
                        && row
                            .chars()
                            .all(|c| matches!(c, '|' | '-' | ':') || c.is_whitespace())
                }));
        if fence.is_some() || table {
            let mut block = raw.to_owned();
            // Without outer pipes the next row is the divider, even if it looks like "- | -".
            let mut divider = table && !line.starts_with('|');
            while let Some(next) = lines.peek() {
                if table && !divider {
                    let row = trimmed(next);
                    let bullet = item(row).0 != row;
                    if !row.contains('|')
                        || (bullet && (indentation(next) <= indent || line.starts_with('|')))
                    {
                        break;
                    }
                }
                divider = false;
                block.push('\n');
                block.push_str(next);
                let end = fence.is_some_and(|(mark, width)| {
                    let end = trimmed(next);
                    end.len() >= width && end.trim_matches(mark).is_empty()
                });
                lines.next();
                if end {
                    break;
                }
            }
            if let Some(last) = list.last_mut() {
                last.append(&block);
                continue;
            }
            let mut first = Listed::new(line, None, false);
            first.text = block;
            list.push(first);
            parents.push((indent, 0));
            continue;
        }
        let (words, ticked) = item(line);
        let marked = words != line;
        let words = trimmed(words);
        if words.is_empty() {
            continue;
        }
        if list.is_empty() && heading.is_none() && !marked {
            let mut following = lines
                .clone()
                .filter(|s| !trimmed(item(trimmed(s)).0).is_empty());
            let bullet = |s: &str| item(trimmed(s)).0 != trimmed(s);
            // An unmarked line above indented bullets can itself be their parent.
            if let Some(first) = following.next()
                && bullet(first)
                && (line.starts_with('#')
                    || line.ends_with(':')
                    || (indentation(first) == indent
                        && (lines.peek().is_some_and(|s| trimmed(s).is_empty())
                            || following.next().is_some_and(bullet))))
            {
                heading = Some(line);
                continue;
            }
        }
        while parents.last().is_some_and(|(level, _)| *level >= indent) {
            parents.pop();
        }
        let under = parents.last().map(|&(_, i)| i);
        if !marked && let Some(i) = under {
            list[i].append(line);
            continue;
        }
        let mut next = Listed::new(words, under, ticked);
        if !ticked && let Some(title) = heading.take() {
            next.append(title);
            taken = Some(title.to_owned());
        }
        parents.push((indent, list.len()));
        list.push(next);
    }
    if let Some(title) = heading {
        match list.first_mut() {
            Some(first) => first.append(title),
            None => list.push(Listed::new(title, None, false)),
        }
    }
    (list, taken)
}

// A variation selector or the last tag of a flag belongs to the letter before it.
fn trimmed(line: &str) -> &str {
    line.trim_start_matches(|c: char| c.is_whitespace() || is_invisible(c) || c.is_control())
        .trim_end_matches(|c: char| c.is_whitespace() || is_hidden(c) || c.is_control())
}

fn indentation(raw: &str) -> usize {
    raw.trim_start_matches(is_invisible)
        .chars()
        .take_while(|c| c.is_whitespace())
        .fold(0, |n, c| if c == '\t' { n + 4 - n % 4 } else { n + 1 })
}

/// Only a separate marker counts. Keep "1.5", "-word" and the like intact.
fn item(line: &str) -> (&str, bool) {
    let (first, rest) = line.split_once(char::is_whitespace).unwrap_or((line, ""));
    let numbered = first.strip_suffix(['.', ')']).is_some_and(|n| {
        !n.is_empty()
            && (n.bytes().all(|c| c.is_ascii_digit())
                || (first.ends_with(')') && n.len() == 1 && n.as_bytes()[0].is_ascii_alphabetic()))
    });
    let words = if numbered || matches!(first, "-" | "*" | "•" | "–" | "+") {
        rest.trim_start()
    } else {
        line
    };
    for mark in ["[ ]", "[x]", "[X]", "☐", "☑"] {
        let Some(mut after) = words.strip_prefix(mark) else {
            continue;
        };
        if matches!(mark, "☐" | "☑") {
            after = after
                .strip_prefix(['\u{fe0e}', '\u{fe0f}'])
                .unwrap_or(after);
        }
        if after.is_empty() || after.starts_with(char::is_whitespace) {
            return (after.trim_start(), !matches!(mark, "[ ]" | "☐"));
        }
    }
    (words, false)
}

impl Listed {
    fn append(&mut self, words: &str) {
        if !self.text.is_empty() {
            self.text.push('\n');
        }
        self.text.push_str(words);
    }

    fn new(words: &str, under: Option<usize>, ticked: bool) -> Self {
        let mut line = Self {
            title: String::new(),
            text: String::new(),
            under,
            ticked,
        };
        // Keep the visible words of a Markdown link. Nothing here opens an address.
        let mut rest = words;
        while let Some((before, after)) = rest.split_once("](") {
            let Some(end) = end_of_address(after, false) else {
                break;
            };
            let (url, tail) = (&after[..end], &after[end + 1..]);
            if let Some((start, label)) = before.rsplit_once('[')
                && is_link(url)
            {
                line.title.push_str(start);
                line.title.push_str(label);
                line.append(url);
            } else {
                line.title.push_str(&rest[..rest.len() - tail.len()]);
            }
            rest = tail;
        }
        line.title.push_str(rest);
        if line.title.split_whitespace().any(is_link) {
            let mut kept = Vec::new();
            let title = std::mem::take(&mut line.title);
            for word in title.split_whitespace() {
                if is_link(word) {
                    line.append(word);
                } else {
                    kept.push(word);
                }
            }
            line.title = kept.join(" ");
        }
        line.title = trimmed(&line.title).replace('\t', " ");
        if let Some((limit, _)) = line.title.char_indices().nth(TITLE_LIMIT) {
            // The filing limit counts characters, but a cut must keep a whole emoji together.
            let end = line
                .title
                .grapheme_indices(true)
                .take_while(|(at, _)| *at <= limit)
                .last()
                .map_or(0, |(at, _)| at);
            let rest = line.title.split_off(end);
            line.append(&rest);
        }
        // A cut can leave a joiner without its next letter. Removing a control can
        // also leave a selector next to a letter where it no longer belongs.
        while !line.title.is_ascii() || line.title.chars().any(char::is_control) {
            let before = line.title.len();
            line.title = hidden_in(line.title.trim_end_matches(['\u{200c}', '\u{200d}']))
                .into_iter()
                .filter_map(|(c, why)| why.is_none().then_some(c))
                .collect();
            if line.title.len() == before {
                break;
            }
        }
        if line.title.is_empty() {
            line.title = if is_link(&line.text) { "Link" } else { "Issue" }.into();
        }
        line
    }
}

/// Where the closing parenthesis of a Markdown link is. A reader that handles
/// the optional title separately stops at the space before it.
pub fn end_of_address(text: &str, stop_at_space: bool) -> Option<usize> {
    let (mut depth, mut is_escaped) = (0, false);
    for (at, c) in text.char_indices() {
        let is_sign = !is_escaped;
        is_escaped = is_sign && c == '\\';
        match c {
            _ if stop_at_space && (c == ' ' || c.is_ascii_control()) => {
                return (depth == 0).then_some(at);
            }
            '(' if is_sign => depth += 1,
            ')' if is_sign && depth == 0 => return Some(at),
            ')' if is_sign => depth -= 1,
            _ => {}
        }
    }
    None
}

fn is_link(word: &str) -> bool {
    let word = word
        .strip_prefix('<')
        .and_then(|s| s.strip_suffix('>'))
        .unwrap_or(word);
    word.starts_with("https://") || word.starts_with("http://")
}
