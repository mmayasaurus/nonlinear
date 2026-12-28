//! Gives a text that an editor wrote the form back that it had before.
//!
//! The same table or list can be written in many ways, and an editor writes all of a list anew
//! when one word in it changes. What means the same as before gets its old bytes back.

use std::collections::HashMap;
use std::fmt::Write;

use comrak::nodes::NodeValue;
use comrak::{Arena, Node, format_xml, parse_document};

use super::compare::{
    Change, Compared, Names, Origin, Side, compare, only_line_end, plain_ends, tick, with_ends,
};
use super::pieces::{PieceKind, cut, options};

/// `new` with the old spelling wherever it says the same as `old`. The whole always means what
/// `new` means. If that can't be had, a piece stays as it is in `new`.
pub fn keep_spelling(old: &str, new: &str) -> String {
    if old == new {
        return new.to_owned();
    }
    let (arena_old, arena_new) = (Arena::new(), Arena::new());
    let old = Read::of(&arena_old, old);
    let new = Read::of(&arena_new, new);
    let mut names = Names::default();
    let mut keys = |read: &Read| -> Vec<u32> {
        let parts = read.meanings.iter().zip(&read.side.parts);
        parts
            .map(|(says, part)| names.number(says.clone().into(), tick(part.kind)))
            .collect()
    };
    let (old_keys, new_keys) = (keys(&old), keys(&new));
    let compared = compare(&old.side, &old_keys, &new.side, &new_keys);
    Respelled::new(&old, &new, &compared).best()
}

/// What a whole text means: what comrak makes of it, but where it stands.
fn meaning(text: &str) -> String {
    let arena = Arena::new();
    let text = plain_ends(text);
    let page = parse_document(&arena, &text, &options());
    xml(page)
}

/// comrak's XML names all that is in a text. Its HTML leaves some of that out, such as
/// properties and the targets of links, and a change there would be taken back unseen.
fn xml(node: Node) -> String {
    let mut text = String::new();
    // Writing into a string can't fail.
    let _ = format_xml(node, &options(), &mut text);
    text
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
        let page = parse_document(arena, text, &options());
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
            says.push_str(&plain_ends(&xml(node)));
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
            meaning: meaning(text),
        }
    }
}

/// How many bytes it reads at most to find out what can be put back. A short page is tried in
/// many ways, a very long one in a few.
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
            .map(|origin| match origin {
                Origin::Same(was) | Origin::Moved(was) => Some(*was),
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
        let all = 0..self.same.len();
        let mut tries = 6 + EFFORT / self.new.text.len().max(1);
        // First everything. Then only the pieces, with the blank lines as they are now. Then
        // half of it, and half of that.
        for with_gaps in [true, false] {
            let text = self.write(&|_| true, with_gaps);
            tries -= 1;
            if meaning(&text) == self.new.meaning {
                return text;
            }
        }
        let mut taken = vec![false; self.same.len()];
        let mut best = self.new.text.to_owned();
        let mut open = vec![all];
        while let Some(range) = open.pop() {
            if range.is_empty() || tries == 0 {
                continue;
            }
            tries -= 1;
            let text = self.write(&|now| taken[now] || range.contains(&now), true);
            if meaning(&text) == self.new.meaning {
                taken[range].fill(true);
                best = text;
            } else if range.len() > 1 {
                let middle = usize::midpoint(range.start, range.end);
                open.push(middle..range.end);
                open.push(range.start..middle);
            }
        }
        best
    }

    /// The new text, with the old form of every part that `takes` says yes to.
    fn write(&self, takes: &dyn Fn(usize) -> bool, with_gaps: bool) -> String {
        let (old, new) = (&self.old.side, &self.new.side);
        let taken = |now: usize| self.same[now].filter(|_| takes(now));
        let mut text = String::with_capacity(self.new.text.len());
        for now in 0..=new.parts.len() {
            // The blank lines between two that stood side by side, and those at both ends.
            let before = now.checked_sub(1).map(&taken);
            let this = (now < new.parts.len()).then(|| taken(now));
            let gap = match (before, this) {
                (None, Some(Some(0))) => Some(0),
                (Some(Some(a)), Some(Some(b))) if a + 1 == b => Some(b),
                (Some(Some(a)), None) if a + 1 == old.parts.len() => Some(a + 1),
                _ => None,
            };
            match gap.filter(|_| with_gaps) {
                Some(gap) => text.push_str(old.gaps[gap]),
                None => self.push(&mut text, new.gaps[now]),
            }
            if now == new.parts.len() {
                break;
            }
            match (taken(now), &self.formed[now]) {
                (Some(was), _) => text.push_str(old.parts[was].words),
                (None, Some(formed)) if takes(now) => self.push(&mut text, formed),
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
    let mut lines = words[ours.len()..].split_inclusive('\n');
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
