use std::sync::Arc;

use sha2::{Digest, Sha256};
use unicode_segmentation::UnicodeSegmentation;

use super::{Kind, Ref};
use crate::pages::{PieceKind, pieces_for_passages};

#[derive(Debug)]
pub struct Passage {
    pub at: Ref,
    pub heading: Arc<[Arc<str>]>,
    pub text: String,
    pub print: [u8; 32],
}

/// The trial put the name and headings before the words of every passage.
pub fn for_numbers(name: &str, passage: &Passage) -> String {
    let title = std::iter::once(name)
        .chain(passage.heading.iter().map(AsRef::as_ref))
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let title = if title.is_empty() { "none" } else { &title };
    format!("title: {title} | text: {}", passage.text)
}

struct Heading {
    level: u8,
    quote: usize,
    title: Arc<str>,
    print: [u8; 32],
}

/// Remove the marks on each line, including those of nested quotes.
fn heading(text: &str) -> Arc<str> {
    let text = text.trim_end();
    let first = text.trim_start_matches([' ', '\t', '>']);
    if first.starts_with('#') {
        let rest = first.trim_start_matches('#');
        let without_end = rest.trim_end_matches('#');
        if without_end.ends_with(char::is_whitespace) {
            return without_end.trim().into();
        }
        return rest.trim().into();
    }
    let title = text
        .rsplit_once(['\r', '\n'])
        .map_or(text, |(title, _)| title);
    title
        .split(['\r', '\n'])
        .map(|line| line.trim_start_matches([' ', '\t', '>']).trim_end())
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .into()
}

/// Where a word starts, its size in half words, and whether a sentence begins.
/// As in the trial, two Japanese characters count as one word.
fn starts(text: &str) -> impl Iterator<Item = (usize, usize, bool)> {
    let mut inside = false;
    let mut sentence = false;
    text.grapheme_indices(true)
        .filter_map(move |(at, cluster)| {
            let c = cluster.chars().next()?;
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

/// Zero words leaves the length unlimited. Headings still start new passages.
/// A text longer than u32::MAX bytes gives no passages because its places would wrap.
pub fn passages(
    kind: Kind,
    id: i64,
    version: i64,
    name: &str,
    text: &str,
    words: usize,
) -> Vec<Passage> {
    if u32::try_from(text.len()).is_err() {
        return Vec::new();
    }
    let limit = if words == 0 {
        usize::MAX
    } else {
        words.saturating_mul(2)
    };
    let mut out = Vec::new();
    let mut heads = Vec::<Heading>::new();
    let mut from = 0;
    let name_print = Sha256::digest(name);
    let mut titles: Arc<[Arc<str>]> = Arc::default();
    let mut finish = |to: usize, heads: &[Heading], titles: &Arc<[Arc<str>]>| {
        if to == from && !(kind == Kind::Issue && text.is_empty() && !name.is_empty()) {
            return;
        }
        // Each part has a fixed-size print. A long heading is read only once,
        // even when thousands of passages below it need the same words.
        let mut hash = Sha256::new_with_prefix(name_print);
        for head in heads {
            hash.update(head.print);
        }
        let body = &text[from..to];
        hash.update(Sha256::digest(body));
        out.push(Passage {
            at: Ref {
                kind,
                id,
                version,
                from: from as u32,
                to: to as u32,
            },
            heading: titles.clone(),
            text: body.to_owned(),
            print: hash.finalize().into(),
        });
        from = to;
    };

    let mut held = 0;
    let mut has_body = false;
    let (pieces, keep) = pieces_for_passages(text);
    let mut keep = keep.into_iter().peekable();
    for (index, piece) in pieces.into_iter().enumerate() {
        let part = &text[piece.from..piece.to];
        let quote = if piece.kind == PieceKind::Gap {
            // A gap can include a quoted blank line followed by an unquoted one.
            let mut at = 0;
            line_ends(part)
                .map(|end| {
                    let depth = quote_depth(&part[at..end]);
                    at = end;
                    depth
                })
                .min()
                .unwrap_or(0)
        } else {
            quote_depth(part)
        };
        if heads.last().is_some_and(|h| h.quote > quote) {
            finish(piece.from, &heads, &titles);
            heads.retain(|h| h.quote <= quote);
            titles = heads.iter().map(|h| h.title.clone()).collect();
            held = 0;
            has_body = false;
        }
        match piece.kind {
            PieceKind::Heading(level) => {
                // A bare parent and its first child belong to the same passage.
                if has_body
                    || heads
                        .last()
                        .is_some_and(|h| h.quote == quote && h.level >= level)
                {
                    finish(piece.from, &heads, &titles);
                }
                heads.retain(|h| h.quote < quote || h.level < level);
                let title = heading(part);
                let print = Sha256::digest(title.as_bytes()).into();
                heads.push(Heading {
                    level,
                    quote,
                    title,
                    print,
                });
                titles = heads.iter().map(|h| h.title.clone()).collect();
                held = 0;
                has_body = false;
                continue;
            }
            PieceKind::Gap => continue,
            _ => has_body = true,
        }
        let length = length_of(part);
        if held > 0 && held + length > limit {
            finish(piece.from, &heads, &titles);
            held = 0;
        }
        if length <= limit || matches!(piece.kind, PieceKind::Row | PieceKind::Code) {
            held += length;
            continue;
        }

        let mut end_at = |at| finish(piece.from + at, &heads, &titles);
        if piece.kind == PieceKind::Text {
            held = split_words(part, limit, end_at);
            continue;
        }
        while keep.peek().is_some_and(|(i, _)| *i < index) {
            keep.next();
        }
        // A point can contain several paragraphs, or even a block of code.
        let mut paragraph = 0;
        let mut at = 0;
        let mut lines = line_ends(part).enumerate();
        while let Some((line, mut end)) = lines.next() {
            let block = keep.next_if(|(i, span)| *i == index && span.start == line);
            let before = if block.is_some() { at } else { end };
            if block.is_some() || part[at..end].trim().is_empty() || end == part.len() {
                split_lines(&part[paragraph..before], limit, &mut held, |i| {
                    end_at(paragraph + i)
                });
                paragraph = before;
            }
            if let Some((_, span)) = block {
                for (_, next) in lines.by_ref().take(span.len().saturating_sub(1)) {
                    end = next;
                }
                let size = length_of(&part[at..end]);
                if held > 0 && held + size > limit {
                    end_at(at);
                    held = 0;
                }
                held += size;
                paragraph = end;
            }
            at = end;
        }
    }
    finish(text.len(), &heads, &titles);
    out
}

fn line_ends(text: &str) -> impl Iterator<Item = usize> {
    text.match_indices(['\r', '\n'])
        .filter(|&(i, e)| e != "\r" || text.as_bytes().get(i + 1) != Some(&b'\n'))
        .map(|(i, _)| i + 1)
        .chain((!text.ends_with(['\r', '\n'])).then_some(text.len()))
}

fn quote_depth(line: &str) -> usize {
    let rest = line.trim_start_matches([' ', '\t', '>']);
    line[..line.len() - rest.len()].matches('>').count()
}

fn length_of(text: &str) -> usize {
    starts(text).map(|(_, size, _)| size).sum()
}

/// Keep a paragraph together when it fits, then prefer whole lines.
fn split_lines(text: &str, limit: usize, held: &mut usize, mut finish: impl FnMut(usize)) {
    let length = length_of(text);
    if *held > 0 && *held + length > limit {
        finish(0);
        *held = 0;
    }
    if length <= limit {
        *held += length;
        return;
    }
    let mut start = 0;
    for end in line_ends(text) {
        let line = &text[start..end];
        let size = length_of(line);
        if *held > 0 && *held + size > limit {
            finish(start);
            *held = 0;
        }
        if size <= limit {
            *held += size;
        } else {
            *held = split_words(line, limit, |i| finish(start + i));
        }
        start = end;
    }
}

/// Keep the count after the last sentence so we never start over.
fn split_words(text: &str, limit: usize, mut finish: impl FnMut(usize)) -> usize {
    let mut held = 0;
    let mut last = None;
    for (at, size, sentence) in starts(text) {
        if sentence && held > 0 {
            last = Some((at, held));
        }
        if held + size > limit {
            let (end, used) = last.take().unwrap_or((at, held));
            finish(end);
            held -= used;
        }
        held += size;
    }
    held
}
