//! The list as both the window and the command read it.

use serde::{Deserialize, Serialize};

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

/// Read without looking anything up. Keep indentation as a stack of earlier lines,
/// so even a list that keeps going deeper needs no recursion.
pub fn read(text: &str) -> Vec<Listed> {
    let mut list: Vec<Listed> = Vec::new();
    let mut parents = Vec::new();
    let mut lines = text.lines().peekable();
    let mut heading = None;
    while let Some(raw) = lines.next() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        let indent = indentation(raw);
        // A fence or a table is an example, even when it contains list markers.
        let fence = ['`', '~'].into_iter().find_map(|mark| {
            let width = line.len() - line.trim_start_matches(mark).len();
            (width >= 3).then_some((mark, width))
        });
        let table = line.contains('|')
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
            while let Some(next) = lines.peek() {
                if table && !next.contains('|') {
                    break;
                }
                block.push('\n');
                block.push_str(next);
                let end = fence.is_some_and(|(mark, width)| {
                    let end = next.trim();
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
        if list.is_empty() && heading.is_none() && !marked {
            let mut following = lines.clone().filter(|s| !s.trim().is_empty());
            let bullet = |s: &str| item(s.trim()).0 != s.trim();
            // An unmarked line above indented bullets can itself be their parent.
            if let Some(first) = following.next()
                && bullet(first)
                && (line.starts_with('#')
                    || line.ends_with(':')
                    || (indentation(first) == indent
                        && (lines.peek().is_some_and(|s| s.trim().is_empty())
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
        if let Some(title) = heading.take() {
            next.append(title);
        }
        parents.push((indent, list.len()));
        list.push(next);
    }
    list
}

fn indentation(raw: &str) -> usize {
    raw.chars()
        .take_while(|c| c.is_whitespace())
        .fold(0, |n, c| if c == '\t' { n + 4 - n % 4 } else { n + 1 })
}

/// Only a separate marker counts. Keep "1.5", "-word" and empty markers intact.
fn item(line: &str) -> (&str, bool) {
    let Some((first, rest)) = line.split_once(char::is_whitespace) else {
        return (line, false);
    };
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
        if let Some(after) = words.strip_prefix(mark)
            && after.starts_with(char::is_whitespace)
        {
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
            let Some((url, tail)) = after.split_once(')') else {
                break;
            };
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
        if line.title.is_empty() {
            line.title = "Link".into();
        }
        if let Some((end, _)) = line.title.char_indices().nth(TITLE_LIMIT) {
            let rest = line.title.split_off(end);
            line.append(&rest);
        }
        line
    }
}

fn is_link(word: &str) -> bool {
    let word = word
        .strip_prefix('<')
        .and_then(|s| s.strip_suffix('>'))
        .unwrap_or(word);
    word.starts_with("https://") || word.starts_with("http://")
}
