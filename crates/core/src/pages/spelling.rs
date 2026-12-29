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
    Compared, Names, Origin, Part, Side, compare, only_line_end, plain_ends, quotes, with_ends,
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
            .map(|(says, part)| names.number(says.text.clone().into(), part.kind))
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
            NodeValue::TableRow(row) if !row.header => {
                if let Some(line) = lines.get(data.sourcepos.start.line.saturating_sub(1)) {
                    extra_cells(&mut text, line, child.children().count());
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

/// Comrak fills short rows up to the width of the head. Only the cells
/// beyond that have no XML and need their own words, without the padding.
fn extra_cells(text: &mut String, line: &str, width: usize) {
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
    for cell in line.split_terminator(bar).skip(width) {
        let _ = write!(text, " {:?}", cell.trim_matches([' ', '\t']));
    }
    text.push('\n');
}

struct Read<'t> {
    text: &'t str,
    side: Side<'t>,
    /// What each part means, taken by itself.
    meanings: Vec<Meaning>,
    meaning: String,
}

#[derive(Default)]
struct Meaning {
    text: String,
    /// The address of the list node, used only within this reading of the page.
    list: Option<usize>,
    /// Blanks that Markdown trims, by where the block starts in the XML
    /// and the line within it. The mark itself has no block in the XML.
    ends: Vec<(Option<usize>, usize, String)>,
}

fn trailing_blanks(line: &str) -> &str {
    &line[line.trim_end_matches([' ', '\t']).len()..]
}

impl Meaning {
    fn line_ends(&mut self, node: Node, lines: &[&str]) {
        let data = node.data();
        let first = data.sourcepos.start.line.saturating_sub(1);
        let end = data.sourcepos.end.line.min(lines.len());
        let fence = match &data.value {
            NodeValue::Paragraph
            | NodeValue::Heading(_)
            | NodeValue::ThematicBreak(_)
            | NodeValue::LinkReferenceDefinition(_) => false,
            NodeValue::CodeBlock(code) if code.fenced => true,
            // Code already includes its blanks. A table can be lined up anew.
            _ => return,
        };
        let Some(block) = lines.get(first..end) else {
            return;
        };
        // A backslash can also be part of a link or the last word above an underline.
        let mut breaks = node
            .descendants()
            .filter_map(|child| {
                let data = child.data();
                matches!(data.value, NodeValue::LineBreak).then_some(data.sourcepos.start.line)
            })
            .peekable();
        for (i, line) in block.iter().enumerate() {
            if fence && i != 0 && i + 1 != block.len() {
                continue;
            }
            let suffix = if i + 1 < block.len()
                && breaks.next_if_eq(&(first + i + 1)).is_some()
                && line.ends_with('\\')
            {
                "\\"
            } else {
                trailing_blanks(line)
            };
            if !suffix.is_empty() {
                self.ends
                    .push((Some(self.text.len()), i, suffix.to_owned()));
            }
        }
    }

    /// The XML already agrees about where the hard breaks are. A backslash
    /// can spell one too, but a change in the number of blanks alone stays.
    fn same_ends(&self, other: &Self) -> bool {
        let spaces = |s: &str| s.len() >= 2 && s.bytes().all(|b| b == b' ');
        self.ends.len() == other.ends.len()
            && self
                .ends
                .iter()
                .zip(&other.ends)
                .all(|((block, line, a), (there, at, b))| {
                    block == there
                        && line == at
                        && (a == b || (a == "\\" && spaces(b)) || (b == "\\" && spaces(a)))
                })
    }
}

impl<'t> Read<'t> {
    fn of<'a>(arena: &'a Arena<'a>, text: &'t str) -> Self {
        let plain = plain_ends(text);
        let page = parse_document(arena, &plain, &options());
        let lines: Vec<_> = plain.lines().collect();
        let mut of_piece: HashMap<usize, Meaning> = HashMap::new();
        let mut mark = None;
        let pieces = cut(text, page, |piece, node| {
            let meaning = of_piece.entry(piece).or_default();
            if let NodeValue::Item(_) | NodeValue::TaskItem(_) = node.data().value {
                meaning.list = node.parent().map(|list| std::ptr::from_ref(list).addr());
                mark = Some((piece, node.data().sourcepos.start.line));
                return;
            }
            // cut skips the lists, quotes, footnotes and callouts around the first block.
            // If it starts below the mark, the mark's line has its own blanks.
            if let Some((point, line)) = mark.take()
                && point == piece
                && line < node.data().sourcepos.start.line
                && let Some(text) = lines.get(line.saturating_sub(1))
            {
                let blanks = trailing_blanks(text);
                if !blanks.is_empty() {
                    meaning.ends.push((None, 0, blanks.to_owned()));
                }
            }
            meaning.line_ends(node, &lines);
            let says = &mut meaning.text;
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
                let mut meaning = of_piece.remove(&number).unwrap_or_default();
                // All properties are one block, so each goes by its own words.
                meaning.text = if kind == PieceKind::Property || meaning.text.is_empty() {
                    format!("{kind:?} {}", plain_ends(part.words))
                } else {
                    format!("{kind:?} {}", meaning.text)
                };
                meaning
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
            .enumerate()
            .map(|(now, origin)| match origin {
                Origin::Same(was) | Origin::Moved(was) => {
                    let before = old.side.parts[*was].words;
                    let after = new.side.parts[now].words;
                    // Reading can change words, such as the case of a footnote label,
                    // or leave them out, as with later numbers in a list.
                    (before == after
                        || (old.meanings[*was].same_ends(&new.meanings[now])
                            && words_of(before).eq(words_of(after))))
                    .then_some(*was)
                }
                _ => None,
            })
            .collect();
        let formed = models(&old.side, new, compared)
            .into_iter()
            .enumerate()
            .map(|(now, model)| {
                if same[now].is_some() {
                    return None;
                }
                in_form_of(old.side.parts[model?].words, new.side.parts[now].words)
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

/// Depth, number of quotes and the sign after a number. All bullets go together.
fn mark_kind<'t>(part: &Part<'t>) -> Option<(u8, usize, Option<&'t str>)> {
    let PieceKind::Item { depth, .. } = part.kind else {
        return None;
    };
    let mark = Mark::of(part.words)?;
    let sign = (!mark.digits.is_empty()).then_some(mark.sign);
    Some((depth, quotes(mark.indent), sign))
}

/// Look back, then ahead, within the same list on the new page.
fn models(old: &Side, new: &Read, compared: &Compared) -> Vec<Option<usize>> {
    let mut models: Vec<_> = compared
        .origins
        .iter()
        .map(|origin| match origin {
            Origin::Same(was) | Origin::Moved(was) => Some(*was),
            _ => None,
        })
        .collect();
    for change in &compared.changes {
        for (&now, &was) in change.now.iter().zip(&change.was) {
            models[now] = Some(was);
        }
    }

    let mut lists = HashMap::new();
    for (now, part) in new.side.parts.iter().enumerate() {
        let (Some(list), Some(kind)) = (new.meanings[now].list, mark_kind(part)) else {
            models[now] = None;
            continue;
        };
        let (last, waiting) = lists.entry(list).or_insert((None, Vec::new()));
        if let Some(was) = models[now]
            && mark_kind(&old.parts[was]) == Some(kind)
        {
            *last = Some(was);
            for point in waiting.drain(..) {
                models[point] = *last;
            }
        } else if last.is_none() {
            waiting.push(now);
        }
        models[now] = *last;
    }
    models
}

/// A point with the indent, the mark and the blanks behind it as another one has them. Its
/// number and its words are its own.
fn in_form_of(model: &str, words: &str) -> Option<String> {
    let (theirs, ours) = (Mark::of(model)?, Mark::of(words)?);
    let body = &words[ours.len()..];
    // Only the space between a mark and its words follows the model.
    let blanks = if body.is_empty() || body.starts_with(['\n', '\r', '\t']) {
        ours.blanks
    } else {
        theirs.blanks
    };
    let lead = format!("{}{}{}{}", theirs.indent, ours.digits, theirs.sign, blanks);
    let mut text = lead.clone();
    let mut lines = body.split_inclusive(['\n', '\r']);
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
