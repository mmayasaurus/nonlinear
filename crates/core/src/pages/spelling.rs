//! Gives a text that an editor wrote the form back that it had before.
//!
//! The same table or list can be written in many ways, and an editor writes all of a list anew
//! when one word in it changes. What means the same as before gets its old bytes back.

use std::collections::HashMap;
use std::fmt::Write;
use std::ops::Range;

use comrak::nodes::NodeValue;
use comrak::{Arena, Node, format_xml, parse_document};

use super::compare::{
    Change, Compared, Names, Origin, Part, Side, compare, only_line_end, plain_ends, with_ends,
};
use super::pieces::{PieceKind, cut, options};
use super::words::words_of;

/// `new` with the old spelling wherever it says the same as `old`. The whole always means what
/// `new` means. If that can't be had, a piece stays as it is in `new`.
pub fn keep_spelling(old: &str, new: &str) -> String {
    if old == new || [old, new].into_iter().any(is_too_deep) {
        return new.to_owned();
    }
    let (arena_old, arena_new) = (Arena::new(), Arena::new());
    let old = Read::of(&arena_old, old);
    let new = Read::of(&arena_new, new);
    let mut names = Names::default();
    let mut keys = |read: &Read| -> Vec<u32> {
        let parts = read.meanings.iter().zip(&read.side.parts);
        parts
            .map(|(says, part)| names.number(says.clone().into(), part.kind))
            .collect()
    };
    let (old_keys, new_keys) = (keys(&old), keys(&new));
    let compared = compare(&old.side, &old_keys, &new.side, &new_keys);
    Respelled::new(&old, &new, &compared).best()
}

/// Nobody writes a hundred quotes in quotes. A file from outside can have thousands, and then
/// comrak's XML of it takes gigabytes: it names all of them again for each line.
const DEEP: usize = 100;

fn is_too_deep(text: &str) -> bool {
    text.split(['\n', '\r']).any(|line| {
        // List marks can come before quotes and between them. Count before even building
        // the tree: each quote would need a node of its own.
        let mark = |c| {
            matches!(
                c,
                ' ' | '\t' | '>' | '-' | '*' | '+' | '0'..='9' | '.' | ')' | '\u{feff}'
            )
        };
        let rest = line.trim_start_matches(mark);
        // A footnote can open another list. Count the rest too rather than read its label here.
        let marks = if rest.starts_with("[^") {
            line
        } else {
            &line[..line.len() - rest.len()]
        };
        marks.matches('>').nth(DEEP).is_some()
    })
}

/// What a whole text means: what comrak makes of it, but where it stands.
fn meaning(text: &str) -> String {
    let arena = Arena::new();
    let text = plain_ends(text);
    let page = parse_document(&arena, &text, &options());
    xml(page, &text.lines().collect::<Vec<_>>())
}

/// Use the same additions to the XML for a single piece and for the whole page.
fn xml(node: Node, lines: &[&str]) -> String {
    let mut text = String::new();
    // Writing into a string can't fail.
    let _ = format_xml(node, &options(), &mut text);
    for child in node.descendants() {
        let data = child.data();
        match &data.value {
            NodeValue::TableRow(_) => {
                if let Some(line) = lines.get(data.sourcepos.start.line.saturating_sub(1)) {
                    row(&mut text, line);
                }
            }
            // Two definitions can have the same address and title today.
            NodeValue::Link(link) | NodeValue::Image(link) => {
                let _ = writeln!(text, "link {:?}", link.reference);
            }
            _ => {}
        }
    }
    text
}

/// Comrak stops at the width of the head. Keep every cell, even an empty one,
/// but let the editor line them up. The XML already gives the alignment of the dashes.
fn row(text: &mut String, line: &str) {
    let line = line
        .trim_start_matches([' ', '\t', '>'])
        .trim_end_matches([' ', '\t']);
    let line = line.strip_prefix('|').unwrap_or(line);
    let mut escaped = false;
    let bar = |c| {
        let ends = c == '|' && !escaped;
        escaped = c == '\\' && !escaped;
        ends
    };
    text.push_str("row");
    for cell in line.split_terminator(bar) {
        let _ = write!(text, " {:?}", cell.trim_matches([' ', '\t']));
    }
    text.push('\n');
}

struct Read<'t> {
    text: &'t str,
    side: Side<'t>,
    /// What each part means, taken by itself.
    meanings: Vec<String>,
    meaning: String,
}

impl<'t> Read<'t> {
    fn of<'a>(arena: &'a Arena<'a>, text: &'t str) -> Self {
        let plain = plain_ends(text);
        let page = parse_document(arena, &plain, &options());
        let lines: Vec<_> = plain.lines().collect();
        let mut of_piece: HashMap<usize, String> = HashMap::new();
        let pieces = cut(text, page, |piece, node| {
            let says = of_piece.entry(piece).or_default();
            // What a block lies in isn't in the block.
            for around in node.ancestors().skip(1) {
                match &around.data().value {
                    NodeValue::BlockQuote | NodeValue::Callout(_) => says.push('>'),
                    NodeValue::FootnoteDefinition(note) => {
                        let _ = write!(says, "[^{}]", note.name);
                    }
                    _ => {}
                }
            }
            says.push_str(&xml(node, &lines));
        });
        let side = Side::from_pieces(text, &pieces);
        let numbered = pieces.iter().enumerate();
        let meanings = numbered
            .filter(|(_, piece)| piece.kind != PieceKind::Gap)
            .zip(&side.parts)
            .map(|((number, _), part)| {
                let kind = part.kind;
                match of_piece.get(&number) {
                    // All properties are one block, so each goes by its own words.
                    Some(says) if kind != PieceKind::Property => format!("{kind:?} {says}"),
                    _ => format!("{kind:?} {}", plain_ends(part.words)),
                }
            })
            .collect();
        Read {
            text,
            side,
            meanings,
            meaning: xml(page, &lines),
        }
    }
}

/// About how many bytes it reads to find out what can be put back under one heading.
const EFFORT: usize = 4 * 1024 * 1024;

struct Respelled<'a, 't> {
    old: &'a Read<'t>,
    new: &'a Read<'t>,
    /// The same part in the old text, for each part of the new one.
    same: Vec<Option<usize>>,
    /// Parts of the new text that aren't in the old one, in the form of those around them.
    formed: Vec<Option<String>>,
    /// The line end of the old text, if it has only one kind.
    line_end: Option<&'static str>,
}

impl<'a, 't> Respelled<'a, 't> {
    fn new(old: &'a Read<'t>, new: &'a Read<'t>, compared: &Compared) -> Self {
        let same: Vec<Option<usize>> = compared
            .origins
            .iter()
            .zip(&new.side.parts)
            .map(|(origin, part)| match origin {
                Origin::Same(was) | Origin::Moved(was) => {
                    same_words(&old.side.parts[*was], part).then_some(*was)
                }
                _ => None,
            })
            .collect();
        let formed = (0..same.len())
            .map(|now| {
                let model = model(old, new, compared, now)?;
                in_form_of(old.side.parts[model].words, new.side.parts[now].words)
            })
            .collect();
        Respelled {
            old,
            new,
            same,
            formed,
            line_end: only_line_end(old.text),
        }
    }

    fn best(&self) -> String {
        let count = self.same.len();
        let mut taken = Taken::all(count);
        let text = self.write(0..count, &taken);
        if meaning(&text) == self.new.meaning {
            return text;
        }
        // Somewhere the old form means something else. What stands under one heading rarely
        // changes what stands under another, so each such part of the page is tried by itself.
        for part in self.under_headings() {
            let means = meaning(&self.write(part.clone(), &Taken::none(count)));
            self.settle(part.clone(), &mut taken, |taken| {
                meaning(&self.write(part.clone(), taken)) == means
            });
        }
        let text = self.write(0..count, &taken);
        if meaning(&text) == self.new.meaning {
            return text;
        }
        // It does if a link has its target there.
        self.settle(0..count, &mut taken, |taken| {
            meaning(&self.write(0..count, taken)) == self.new.meaning
        });
        self.write(0..count, &taken)
    }

    /// Takes out of `taken` what can't stay in these parts. Nothing taken is always right.
    fn settle(&self, parts: Range<usize>, taken: &mut Taken, is_right: impl Fn(&Taken) -> bool) {
        if is_right(taken) {
            return;
        }
        // Perhaps it is only the blank lines.
        taken.gaps[parts.clone()].fill(false);
        if is_right(taken) {
            return;
        }
        let wanted = taken.words.clone();
        taken.words[parts.clone()].fill(false);
        let bytes: usize = self.new.side.parts[parts.clone()]
            .iter()
            .map(|part| part.words.len() + 1)
            .sum();
        let mut tries = (6 + EFFORT / bytes.max(1)).min(200);
        // All of it is wrong, so half of it, and half of that.
        let mut open = halves(parts);
        while let Some(half) = open.pop() {
            if tries == 0 {
                return;
            }
            tries -= 1;
            taken.words[half.clone()].copy_from_slice(&wanted[half.clone()]);
            if !is_right(taken) {
                taken.words[half.clone()].fill(false);
                open.extend(halves(half));
            }
        }
    }

    /// The parts of the page from one heading to the next.
    fn under_headings(&self) -> Vec<Range<usize>> {
        let parts = &self.new.side.parts;
        let mut all = Vec::new();
        let mut from = 0;
        for (now, part) in parts.iter().enumerate() {
            if matches!(part.kind, PieceKind::Heading(_)) && part.words.starts_with('#') {
                all.push(from..now);
                from = now;
            }
        }
        all.push(from..parts.len());
        all.retain(|part| !part.is_empty());
        all
    }

    /// These parts of the new text, with the old form of all that is taken.
    fn write(&self, parts: Range<usize>, takes: &Taken) -> String {
        let (old, new) = (&self.old.side, &self.new.side);
        let taken = |now: usize| self.same[now].filter(|_| takes.words[now]);
        let mut text = String::new();
        for now in parts.start..=parts.end {
            // The blank lines between two that stood side by side, and those at both ends.
            let before = now.checked_sub(1).map(taken);
            let this = (now < new.parts.len()).then(|| taken(now));
            let gap = match (before, this) {
                (None, Some(Some(0))) => Some(0),
                (Some(Some(a)), Some(Some(b))) if a + 1 == b => Some(b),
                (Some(Some(a)), None) if a + 1 == old.parts.len() => Some(a + 1),
                _ => None,
            };
            match gap.filter(|_| takes.gaps[now]) {
                Some(gap) => text.push_str(old.gaps[gap]),
                None => self.push(&mut text, new.gaps[now]),
            }
            if now == parts.end {
                break;
            }
            match (taken(now), &self.formed[now]) {
                (Some(was), _) => text.push_str(old.parts[was].words),
                (None, Some(formed)) if takes.words[now] => self.push(&mut text, formed),
                _ => self.push(&mut text, new.parts[now].words),
            }
        }
        text
    }

    /// Adds something new with the line ends of the old text.
    fn push(&self, text: &mut String, words: &str) {
        text.push_str(&with_ends(words, self.line_end));
    }
}

/// Reading Markdown can change words, for instance the case of a footnote label,
/// or leave them out, as with later numbers in a list. It also trims line ends.
fn same_words(old: &Part, new: &Part) -> bool {
    fn blanks(words: &str) -> impl Iterator<Item = (usize, &str)> {
        words.lines().enumerate().filter_map(|(at, line)| {
            let end = line.trim_end_matches([' ', '\t']).len();
            (end < line.len()).then_some((at, &line[end..]))
        })
    }
    if old.words == new.words {
        return true;
    }
    let (before, after) = (plain_ends(old.words), plain_ends(new.words));
    words_of(&before).eq(words_of(&after))
        && (new.kind == PieceKind::Row || blanks(&before).eq(blanks(&after)))
}

/// Two halves of these, the first one last. None if there is only one.
fn halves(parts: Range<usize>) -> Vec<Range<usize>> {
    let middle = usize::midpoint(parts.start, parts.end);
    if parts.len() < 2 {
        return Vec::new();
    }
    vec![middle..parts.end, parts.start..middle]
}

/// Which parts get their old words, and before which the old blank lines stand.
struct Taken {
    words: Vec<bool>,
    /// One more than there are parts: the last one is the end of the text.
    gaps: Vec<bool>,
}

impl Taken {
    fn all(count: usize) -> Self {
        Taken {
            words: vec![true; count],
            gaps: vec![true; count + 1],
        }
    }

    fn none(count: usize) -> Self {
        Taken {
            words: vec![false; count],
            gaps: vec![false; count + 1],
        }
    }
}

/// The old point whose indent and mark a new or changed one gets: the one that it was, or else
/// the closest one before it at the same depth, or after it.
fn model(old: &Read, new: &Read, compared: &Compared, now: usize) -> Option<usize> {
    let kind = new.side.parts[now].kind;
    let PieceKind::Item { depth, .. } = kind else {
        return None;
    };
    let fits = |was: usize| {
        matches!(old.side.parts[was].kind, PieceKind::Item { depth: own, .. } if own == depth)
            .then_some(was)
    };
    let was_of = |at: usize| match compared.origins[at] {
        Origin::Same(was) | Origin::Moved(was) => fits(was),
        Origin::Changed(change) => {
            let Change { was, now, .. } = &compared.changes[change];
            let place = now.iter().position(|&one| one == at)?;
            was.get(place).copied().and_then(fits)
        }
        Origin::New => None,
    };
    match compared.origins[now] {
        Origin::Same(_) | Origin::Moved(_) => return None,
        _ => {}
    }
    let is_point = |at: &usize| matches!(new.side.parts[*at].kind, PieceKind::Item { .. });
    was_of(now)
        .or_else(|| (0..now).rev().take_while(is_point).find_map(was_of))
        .or_else(|| {
            (now + 1..new.side.parts.len())
                .take_while(is_point)
                .find_map(was_of)
        })
}

/// A point with the indent, the mark and the blanks behind it as another one has them. Its
/// number and its words are its own.
fn in_form_of(model: &str, words: &str) -> Option<String> {
    let (theirs, ours) = (Mark::of(model)?, Mark::of(words)?);
    if theirs.digits.is_empty() != ours.digits.is_empty() {
        return None;
    }
    let lead = format!(
        "{}{}{}{}",
        theirs.indent, ours.digits, theirs.sign, theirs.blanks
    );
    let mut text = lead.clone();
    let mut lines = words[ours.len()..].split_inclusive(['\n', '\r']);
    text.push_str(lines.next().unwrap_or_default());
    for line in lines {
        let blanks = line.len() - line.trim_start_matches(' ').len();
        if blanks >= ours.len() {
            // It belongs to the point, so it goes along with it.
            text.push_str(&" ".repeat(lead.len()));
            text.push_str(&line[ours.len()..]);
        } else {
            text.push_str(line);
        }
    }
    Some(text)
}

/// What stands in front of the words of a point.
struct Mark<'t> {
    indent: &'t str,
    digits: &'t str,
    sign: &'t str,
    blanks: &'t str,
}

impl<'t> Mark<'t> {
    fn of(words: &'t str) -> Option<Self> {
        let split = |text: &'t str, is_in: fn(char) -> bool| {
            text.split_at(text.len() - text.trim_start_matches(is_in).len())
        };
        let (indent, rest) = split(words, |c| matches!(c, ' ' | '>'));
        let (digits, rest) = split(rest, |c| c.is_ascii_digit());
        let sign = rest.get(..1)?;
        let is_sign = if digits.is_empty() {
            matches!(sign, "-" | "*" | "+")
        } else {
            matches!(sign, "." | ")")
        };
        if !is_sign {
            return None;
        }
        let (blanks, _) = split(&rest[1..], |c| c == ' ');
        // With more than four, the words are code.
        (1..=4).contains(&blanks.len()).then_some(Mark {
            indent,
            digits,
            sign,
            blanks,
        })
    }

    fn len(&self) -> usize {
        self.indent.len() + self.digits.len() + self.sign.len() + self.blanks.len()
    }
}

#[cfg(test)]
pub(super) fn means(text: &str) -> String {
    meaning(text)
}
