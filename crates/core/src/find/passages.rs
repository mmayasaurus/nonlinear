use std::sync::Arc;

use sha2::{Digest, Sha256};
use unicode_segmentation::UnicodeSegmentation;

use super::{Kind, Ref};
use crate::pages::{PieceKind, is_blank, pieces_for_passages};

#[derive(Debug)]
pub struct Passage {
    pub at: Ref,
    pub heading: Arc<[Arc<str>]>,
    pub(crate) heading_offsets: Vec<usize>,
    pub text: String,
    pub print: [u8; 32],
}

/// The trial put the name and headings before the words of every passage.
pub fn for_numbers(name: &str, passage: &Passage) -> String {
    format!("{}{}", prefix(name, passage), passage.text)
}

/// The trial's smaller model inputs, each with the same title. Search
/// continues to point to the original, uncut passage.
pub(super) fn model_inputs(name: &str, passage: &Passage) -> Vec<String> {
    let head = prefix(name, passage);
    // Even a byte per token fits the model, including in unbroken code.
    let add = |mut piece: &str, parts: &mut Vec<String>| {
        let room = 2000 - head.len();
        while piece.len() > room {
            let end = piece.floor_char_boundary(room);
            parts.push(format!("{head}{}", &piece[..end]));
            piece = &piece[end..];
        }
        if !piece.is_empty() || parts.is_empty() {
            parts.push(format!("{head}{piece}"));
        }
    };
    let mut parts = Vec::new();
    let text = &passage.text;
    let limit = if text
        .chars()
        .any(|c| matches!(c, '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{9fff}'))
    {
        200
    } else {
        240
    };
    let mut start = 0;
    split_words(text, limit, |end| {
        if end > start {
            add(&text[start..end], &mut parts);
        }
        start = end;
    });
    add(&text[start..], &mut parts);
    parts
}

fn prefix(name: &str, passage: &Passage) -> String {
    let mut title = String::new();
    for part in std::iter::once(name)
        .chain(passage.heading.iter().map(AsRef::as_ref))
        .filter(|s| !s.is_empty())
    {
        if !title.is_empty() {
            title.push(' ');
        }
        let take = part.floor_char_boundary(480 - title.len());
        title.push_str(&part[..take]);
        if take < part.len() || title.len() == 480 {
            break;
        }
    }
    if title.is_empty() {
        title.push_str("none");
    }
    format!("title: {title} | text: ")
}

struct Heading {
    from: usize,
    level: u8,
    quote: usize,
    through: usize,
    title: Arc<str>,
    print: [u8; 32],
}

/// Remove the marks on each line, including those of nested quotes.
fn heading(text: &str, depth: usize) -> Arc<str> {
    fn unquote(mut line: &str, depth: usize) -> &str {
        for _ in 0..depth {
            let Some(rest) = line.trim_start().strip_prefix('>') else {
                break;
            };
            line = rest;
        }
        line.trim()
    }
    let text = text.trim_end();
    let first = unquote(text, depth);
    let rest = first.trim_start_matches('#');
    // Up to six marks and a space. "#topic" above a line of dashes is a title with a mark in it.
    if (1..=6).contains(&(first.len() - rest.len()))
        && !rest.starts_with(|c: char| !c.is_whitespace())
    {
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
        .map(|line| unquote(line, depth))
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .into()
}

/// Where a word starts, its size in half words, and whether a sentence begins.
/// As in the trial, two Japanese characters count as one word.
fn starts(text: &str) -> impl Iterator<Item = (usize, usize, bool)> {
    let mut inside = false;
    let mut prefix = true;
    let mut quote = None;
    let mut sentence = false;
    text.grapheme_indices(true)
        .filter_map(move |(at, cluster)| {
            let c = cluster.chars().next()?;
            if c.is_whitespace() {
                inside = false;
                if matches!(c, '\n' | '\r') {
                    prefix = true;
                    quote = None;
                }
                return None;
            }
            // Keep the quote marks with the first word without counting them as words.
            if prefix && c == '>' {
                quote.get_or_insert(at);
                return None;
            }
            // A list mark can stand between two quote marks.
            prefix &= matches!(c, '-' | '+' | '*' | '0'..='9' | '.' | ')' | '[' | ']');
            if matches!(c, '。' | '！' | '？') {
                inside = false;
                sentence = true;
                return None;
            }
            let half = matches!(c, '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{9fff}');
            let at = quote.take().unwrap_or(at);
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
    if kind != Kind::Issue && text.trim().is_empty() {
        return Vec::new();
    }
    including_names(kind, id, version, name, text, words)
}

/// Search also needs a place for the name of a blank page or a file.
pub(super) fn including_names(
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
    // Only spaces and empty lines are no text.
    let text = if text.trim().is_empty() { "" } else { text };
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
        if to == from && !(text.is_empty() && !name.is_empty()) {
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
            heading_offsets: heads.iter().map(|h| h.from).collect(),
            text: body.to_owned(),
            print: hash.finalize().into(),
        });
        from = to;
    };

    let mut held = 0;
    let mut has_body = false;
    let parts = pieces_for_passages(text);
    let mut keep = parts.keep.into_iter().peekable();
    let mut line = 0;
    for (index, piece) in parts.pieces.into_iter().enumerate() {
        let part = &text[piece.from..piece.to];
        let first = line + 1;
        if !parts.quotes.is_empty() {
            line += line_ends(part).count();
        }
        // Leave blank lines with the preceding passage, even after a quote.
        if piece.kind == PieceKind::Gap {
            continue;
        }
        if heads.last().is_some_and(|h| h.through < first) {
            finish(piece.from, &heads, &titles);
            heads.retain(|h| h.through >= first);
            titles = heads.iter().map(|h| h.title.clone()).collect();
            held = 0;
            has_body = false;
        }
        match piece.kind {
            PieceKind::Heading(level) => {
                let (quote, through) = parts.quotes.get(&index).copied().unwrap_or((0, usize::MAX));
                // A bare parent and its first child belong to the same passage.
                if has_body
                    || heads
                        .last()
                        .is_some_and(|h| h.quote == quote && h.level >= level)
                {
                    finish(piece.from, &heads, &titles);
                }
                heads.retain(|h| h.quote < quote || h.level < level);
                let title = heading(part, quote);
                let print = Sha256::digest(title.as_bytes()).into();
                heads.push(Heading {
                    from: piece.from,
                    level,
                    quote,
                    through,
                    title,
                    print,
                });
                titles = heads.iter().map(|h| h.title.clone()).collect();
                held = 0;
                has_body = false;
                continue;
            }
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
            if block.is_some() || is_blank(&part[at..end]) || end == part.len() {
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
