use sha2::{Digest, Sha256};

use super::{Kind, Ref};
use crate::pages::{PieceKind, pieces};

#[derive(Debug)]
pub struct Passage {
    pub at: Ref,
    pub heading: Vec<String>,
    pub text: String,
    pub print: [u8; 32],
}

/// The trial put the name and headings before the words of every passage.
pub fn for_numbers(name: &str, passage: &Passage) -> String {
    let title = std::iter::once(name)
        .chain(passage.heading.iter().map(String::as_str))
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let title = if title.is_empty() { "none" } else { &title };
    format!("title: {title} | text: {}", passage.text)
}

/// The name of an underlined heading or one marked with #.
fn heading(text: &str) -> &str {
    let text = text.trim().trim_start_matches('>').trim_start();
    if text.starts_with('#') {
        let rest = text.trim_start_matches('#');
        let without_end = rest.trim_end_matches('#');
        if without_end.ends_with(char::is_whitespace) {
            return without_end.trim();
        }
        rest.trim()
    } else {
        text.rsplit_once(['\r', '\n'])
            .map_or(text, |(title, _)| title.trim())
    }
}

/// Where a word starts, its size in half words, and whether a sentence begins.
/// As in the trial, two Japanese characters count as one word.
fn starts(text: &str) -> impl Iterator<Item = (usize, usize, bool)> {
    let mut inside = false;
    let mut sentence = false;
    text.char_indices().filter_map(move |(at, c)| {
        if c.is_whitespace() {
            inside = false;
            return None;
        }
        if matches!(c, '。' | '！' | '？') {
            inside = false;
            sentence = true;
            return None;
        }
        let half = matches!(c, '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{9fff}');
        let begins = half || !inside;
        let after = sentence;
        sentence = matches!(c, '.' | '?' | '!');
        inside = !half;
        begins.then_some((at, if half { 1 } else { 2 }, after))
    })
}

pub fn passages(
    kind: Kind,
    id: i64,
    version: i64,
    name: &str,
    text: &str,
    words: usize,
) -> Vec<Passage> {
    // An address must fit the whole text. Never let one wrap onto an earlier word.
    if u32::try_from(text.len()).is_err() {
        return Vec::new();
    }
    let limit = if words == 0 {
        usize::MAX
    } else {
        words.saturating_mul(2)
    };
    let mut out = Vec::new();
    let mut heads = Vec::new();
    let mut from = 0;
    let mut finish = |to: usize, heads: &[(u8, &str)]| {
        if to > from {
            let mut p = Passage {
                at: Ref {
                    kind,
                    id,
                    version,
                    from: from as u32,
                    to: to as u32,
                },
                heading: heads.iter().map(|(_, title)| (*title).to_owned()).collect(),
                text: text[from..to].to_owned(),
                print: [0; 32],
            };
            p.print = Sha256::digest(for_numbers(name, &p)).into();
            out.push(p);
            from = to;
        }
    };

    let mut held = 0;
    for piece in pieces(text) {
        let part = &text[piece.from..piece.to];
        match piece.kind {
            PieceKind::Heading(level) => {
                finish(piece.from, &heads);
                heads.retain(|&(before, _)| before < level);
                heads.push((level, heading(part)));
                held = 0;
                continue;
            }
            PieceKind::Gap => continue,
            _ => {}
        }
        let length = starts(part).map(|(_, size, _)| size).sum::<usize>();
        if held > 0 && held + length > limit {
            finish(piece.from, &heads);
            held = 0;
        }
        if length <= limit || !matches!(piece.kind, PieceKind::Text) {
            held += length;
            continue;
        }

        // Prefer the last complete sentence. Remember how much of the next
        // one we already counted so a long sentence is never read again.
        let mut last = None;
        for (at, size, sentence) in starts(part) {
            if sentence && held > 0 {
                last = Some((at, held));
            }
            if held + size > limit {
                let (end, used) = last.take().unwrap_or((at, held));
                finish(piece.from + end, &heads);
                held -= used;
            }
            held += size;
        }
    }
    finish(text.len(), &heads);
    out
}
