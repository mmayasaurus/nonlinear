//! What became of each piece of a text in a later version of it.

use std::borrow::Cow;
use std::collections::{HashMap, HashSet};
use std::mem::{Discriminant, discriminant};
use std::ops::Range;

use similar::{Algorithm, DiffOp, capture_diff_slices};

use super::pieces::{Piece, PieceKind, pieces};
use super::words::{is_half, number_of, words_of};

/// A piece without its last line end, and without the blank lines around it.
#[derive(Debug, Clone)]
pub(super) struct Part<'t> {
    pub words: &'t str,
    pub kind: PieceKind,
    /// Where this stood before lists were put in order, without and with gaps.
    pub original: usize,
    pub piece: u32,
}

/// A text as its parts and what stands between them.
#[derive(Debug, Clone)]
pub(super) struct Side<'t> {
    pub parts: Vec<Part<'t>>,
    /// What stands before each part, and last what stands behind them all. So there is one more
    /// of these. Line ends and blank lines, nothing else.
    pub gaps: Vec<&'t str>,
}

impl<'t> Side<'t> {
    pub fn of(text: &'t str) -> Self {
        Self::from_pieces(text, &pieces(text))
    }

    pub fn from_pieces(text: &'t str, pieces: &[Piece]) -> Self {
        let mut side = Side {
            parts: Vec::new(),
            gaps: Vec::new(),
        };
        let mut from = 0;
        for (number, piece) in (0u32..).zip(pieces) {
            if piece.kind == PieceKind::Gap {
                continue;
            }
            let words = without_line_end(&text[piece.from..piece.to]);
            side.gaps.push(&text[from..piece.from]);
            side.parts.push(Part {
                words,
                kind: piece.kind,
                original: side.parts.len(),
                piece: number,
            });
            from = piece.from + words.len();
        }
        side.gaps.push(&text[from..]);
        side
    }
}

fn without_line_end(line: &str) -> &str {
    let line = line.strip_suffix('\n').unwrap_or(line);
    line.strip_suffix('\r').unwrap_or(line)
}

/// The same with `\n` at the end of each line.
pub(super) fn plain_ends(words: &str) -> Cow<'_, str> {
    if words.contains('\r') {
        Cow::Owned(words.replace("\r\n", "\n").replace('\r', "\n"))
    } else {
        Cow::Borrowed(words)
    }
}

/// The line end of a text that has only one kind.
pub(super) fn only_line_end(text: &str) -> Option<&'static str> {
    if !text.contains(['\r', '\n']) {
        return None;
    }
    let all = text.matches('\n').count();
    let windows = text.matches("\r\n").count();
    let returns = text.matches('\r').count();
    match (all, windows, returns) {
        (_, _, 0) => Some("\n"),
        (0, _, _) => Some("\r"),
        _ if windows == all && returns == all => Some("\r\n"),
        _ => None,
    }
}

/// The same words with these line ends, or as they are.
pub(super) fn with_ends<'w>(words: &'w str, line_end: Option<&str>) -> Cow<'w, str> {
    match line_end {
        Some("\n") => plain_ends(words),
        Some(end) if words.contains(['\r', '\n']) => {
            Cow::Owned(plain_ends(words).replace('\n', end))
        }
        _ => Cow::Borrowed(words),
    }
}

/// The first row of a table has the line of dashes with it.
pub(super) fn is_head(part: &Part) -> bool {
    part.kind == PieceKind::Row && part.words.contains(['\n', '\r'])
}

/// What a part says: without the form of its line ends, without the number of its point, since
/// Markdown counts by itself, and without the tick in its box, which is joined apart.
pub(super) fn says<'t>(part: &Part<'t>) -> Cow<'t, str> {
    let words = plain_ends(part.words);
    let PieceKind::Item { tick, .. } = part.kind else {
        return words;
    };
    let mut changed: Option<String> = None;
    if tick.is_some()
        && let Some(at) = tick_at(&words)
    {
        let mut own = words.to_string();
        own.replace_range(at, " ");
        changed = Some(own);
    }
    if let Some(at) = number_at(changed.as_deref().unwrap_or(&words)) {
        let mut own = changed.unwrap_or_else(|| words.to_string());
        own.replace_range(at, "1");
        changed = Some(own);
    }
    changed.map_or(words, Cow::Owned)
}

/// Where the mark of a point begins: behind the blanks and the marks of quotes.
fn mark_at(words: &str) -> usize {
    words.len() - words.trim_start_matches([' ', '\t', '>', '\u{feff}']).len()
}

/// A box and a plain point can have the same label.
pub(super) fn label(words: &str) -> &str {
    let from = number_at(words).map_or(mark_at(words), |n| n.end) + 1;
    let label = words.get(from..).unwrap_or_default().trim_start();
    label
        .strip_prefix("[ ] ")
        .or_else(|| label.strip_prefix("[ ]\t"))
        .or_else(|| label.strip_prefix("[ ]\n"))
        .unwrap_or(label)
}

/// How many quotes a part lies in.
pub(super) fn quotes(words: &str) -> usize {
    words[..mark_at(words)].matches('>').count()
}

/// The number of a numbered point.
pub(super) fn number_at(words: &str) -> Option<Range<usize>> {
    let from = mark_at(words);
    let digits = words[from..].bytes().take_while(u8::is_ascii_digit).count();
    (digits > 0).then_some(from..from + digits)
}

/// The one letter between the brackets of a box.
pub(super) fn tick_at(words: &str) -> Option<Range<usize>> {
    let from = mark_at(words);
    let open = from + words[from..].find('[')? + 1;
    let inside = words[open..].chars().next()?;
    let end = open + inside.len_utf8();
    words[end..].starts_with(']').then_some(open..end)
}

/// Gives equal keys the same number, so that they are compared quickly.
#[derive(Default)]
pub(super) struct Names<'t>(HashMap<Key<'t>, u32>);

/// The words, the tick and the kind.
type Key<'t> = (Cow<'t, str>, Option<bool>, Discriminant<PieceKind>);

impl<'t> Names<'t> {
    /// The same words can be something else, such as a point of a list that is code once it lies
    /// under a paragraph.
    pub fn number(&mut self, says: Cow<'t, str>, kind: PieceKind) -> u32 {
        let next = u32::try_from(self.0.len()).unwrap_or(u32::MAX);
        let key = (says, tick(kind), discriminant(&kind));
        *self.0.entry(key).or_insert(next)
    }

    pub fn of(&mut self, side: &Side<'t>) -> Vec<u32> {
        side.parts
            .iter()
            .map(|part| self.number(says(part), part.kind))
            .collect()
    }
}

pub(super) fn tick(kind: PieceKind) -> Option<bool> {
    match kind {
        PieceKind::Item { tick, .. } => tick,
        _ => None,
    }
}

/// What became of a part of the older text.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Fate {
    Same(usize),
    /// Word for word the same, at another place.
    Moved(usize),
    Changed(usize),
}

/// Where a part of the newer text is from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Origin {
    Same(usize),
    Moved(usize),
    Changed(usize),
    New,
}

/// Parts that went, and those that came in their stead: one for one if they are alike, and
/// otherwise all that went and came at one spot. If none came, one part that was taken out.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Change {
    pub was: Vec<usize>,
    pub now: Vec<usize>,
    /// The words helped match the pieces, even if they stayed in order.
    pub by_words: bool,
    /// It stands at another place too.
    pub is_moved: bool,
}

impl Change {
    pub fn is_one_for_one(&self) -> bool {
        (self.was.len(), self.now.len()) == (1, 1)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Step {
    /// A part of the newer text.
    Now(usize),
    /// Here stood a part of the older one.
    Gone(usize),
}

#[derive(Debug, Clone)]
pub(super) struct Compared {
    pub fates: Vec<Fate>,
    pub origins: Vec<Origin>,
    pub changes: Vec<Change>,
    /// The newer text in its order, and where in it something is missing.
    pub steps: Vec<Step>,
    /// Which parts of the older text are properties.
    is_property: Vec<bool>,
    /// Lines of a list that was sorted. It is chance which of them count as the ones that stayed.
    pub unsure: HashSet<usize>,
}

/// What went and what came between two parts that stayed.
struct Stretch {
    went: Range<usize>,
    came: Range<usize>,
    /// Whether it was looked at as a whole, so that what is alike in it and in order is found.
    is_aligned: bool,
}

/// `old_keys` and `new_keys` say which parts are the same.
pub(super) fn compare(old: &Side, old_keys: &[u32], new: &Side, new_keys: &[u32]) -> Compared {
    let mut all = Compared {
        // Each gets its real one below.
        fates: vec![Fate::Changed(usize::MAX); old_keys.len()],
        origins: vec![Origin::New; new_keys.len()],
        changes: Vec::new(),
        steps: Vec::with_capacity(new_keys.len()),
        unsure: HashSet::new(),
        is_property: old
            .parts
            .iter()
            .map(|part| part.kind == PieceKind::Property)
            .collect(),
    };
    let firm = Firm::of(old, old_keys, new, new_keys);
    let mut stretches = stretches(old, old_keys, new, new_keys, &firm);
    let (mut was, mut now) = (0, 0);
    let end = Stretch {
        went: old_keys.len()..old_keys.len(),
        came: new_keys.len()..new_keys.len(),
        is_aligned: true,
    };
    for stretch in stretches.iter().chain([&end]) {
        // What stands between two stretches stayed.
        for (was, now) in (was..stretch.went.start).zip(now..stretch.came.start) {
            all.fates[was] = Fate::Same(now);
            all.origins[now] = Origin::Same(was);
        }
        (was, now) = (stretch.went.end, stretch.came.end);
    }
    let mut known = Known::of([old, new], [old_keys, new_keys]);
    known.boxes([old, new], &mut all, &stretches);
    for stretch in &mut stretches {
        stretch.is_aligned = all.align(old, new, [old_keys, new_keys], &firm, &known, stretch);
    }
    stretches.push(end);
    // Where the words stayed, the alignment already answered which
    // of two similar boxes it was. A tick alone leaves the words intact.
    all.unsure.retain(|&was| match all.fates[was] {
        Fate::Same(_) | Fate::Moved(_) => false,
        Fate::Changed(i) => all.changes.get(i).is_none_or(|c| {
            !c.is_one_for_one() || says(&old.parts[was]) != says(&new.parts[c.now[0]])
        }),
    });
    all.move_known(&known, [old_keys, new_keys]);
    all.find_moved(old, new, old_keys, new_keys);
    all.find_alike(old, new, &stretches);
    all.find_halves(old, new);
    let mut now = 0;
    for stretch in stretches {
        // Those between the last stretch and this one stayed.
        all.steps.extend((now..stretch.came.start).map(Step::Now));
        now = stretch.came.end;
        all.settle(old, new, stretch);
    }
    all
}

pub(super) fn title<'t>(part: &Part<'t>) -> &'t str {
    part.words.trim_start_matches('#').trim()
}

/// Short headings in the same order still separate two lists. Otherwise
/// a point that crossed a heading can look as if the heading moved.
fn stretches(
    old: &Side,
    old_keys: &[u32],
    new: &Side,
    new_keys: &[u32],
    firm: &Firm,
) -> Vec<Stretch> {
    let headings = |side: &Side, keys: &[u32]| {
        side.parts
            .iter()
            .enumerate()
            .filter(|(_, p)| matches!(p.kind, PieceKind::Heading(_)))
            .map(|(i, _)| (i, keys[i]))
            .collect::<Vec<_>>()
    };
    let (a, b) = (headings(old, old_keys), headings(new, new_keys));
    let mut stretches = Vec::new();
    let (mut from, mut to) = (0, 0);
    let mut separate = |i: usize, j: usize| {
        stretch_between(&mut stretches, old_keys, new_keys, firm, from..i, to..j);
        if old_keys[i] != new_keys[j] {
            stretch_between(&mut stretches, old_keys, new_keys, firm, i..i + 1, j..j + 1);
        }
        (from, to) = (i + 1, j + 1);
    };
    // A rewritten heading can still separate the lists. Don't pair it
    // by position if its words survived somewhere else.
    if a.len() == b.len()
        && a.iter().zip(&b).any(|(&(i, x), &(_, y))| {
            firm.old(i) == 0.0
                || x != y
                    && old
                        .parts
                        .get(i + 1)
                        .is_some_and(|p| matches!(p.kind, PieceKind::Item { .. }))
        })
        && a.iter().zip(&b).all(|(&(i, x), &(j, y))| {
            x == y
                || old.parts[i].kind == new.parts[j].kind
                    && firm.counts[x as usize][1] == 0
                    && firm.counts[y as usize][0] == 0
        })
    {
        for ((i, _), (j, _)) in a.into_iter().zip(b) {
            separate(i, j);
        }
    } else if a.iter().any(|&(_, x)| firm.counts[x as usize] == [1, 0]) {
        // A change of level still separates the lists. Keep the page title
        // apart from a subheading that happens to repeat it.
        let left: Vec<_> = a.iter().map(|&(i, _)| title(&old.parts[i])).collect();
        let right: Vec<_> = b.iter().map(|&(i, _)| title(&new.parts[i])).collect();
        for op in capture_diff_slices(Algorithm::Patience, &left, &right) {
            if matches!(op, DiffOp::Equal { .. }) {
                for (u, v) in op.old_range().zip(op.new_range()) {
                    let ((i, x), (j, y)) = (a[u], b[v]);
                    if (i == 0) == (j == 0)
                        && firm.counts[x as usize] == [1, 0]
                        && firm.counts[y as usize] == [0, 1]
                    {
                        separate(i, j);
                    }
                }
            }
        }
    }
    stretch_between(
        &mut stretches,
        old_keys,
        new_keys,
        firm,
        from..old_keys.len(),
        to..new_keys.len(),
    );
    stretches
}

/// The stretches in which the two texts differ.
///
/// "- yes" that stands between two differences says little about who is who: perhaps the one
/// before it became "- yes", and it became the one behind it. So such stretches are one.
fn stretch_between(
    all: &mut Vec<Stretch>,
    old_keys: &[u32],
    new_keys: &[u32],
    firm: &Firm,
    old: Range<usize>,
    new: Range<usize>,
) {
    let begin = all.len();
    for op in capture_diff_slices(
        Algorithm::Patience,
        &old_keys[old.clone()],
        &new_keys[new.clone()],
    ) {
        if matches!(op, DiffOp::Equal { .. }) {
            continue;
        }
        let (a, b) = (op.old_range(), op.new_range());
        let (went, came) = (
            old.start + a.start..old.start + a.end,
            new.start + b.start..new.start + b.end,
        );
        if all.len() > begin
            && let Some(last) = all.last_mut()
        {
            let between = last.went.end..went.start;
            let cells = (went.end - last.went.start) * (came.end - last.came.start);
            if between.len() <= BRIDGE
                && cells <= CELLS
                && between.into_iter().all(|was| firm.old(was) == 0.0)
            {
                last.went.end = went.end;
                last.came.end = came.end;
                continue;
            }
        }
        all.push(Stretch {
            went,
            came,
            is_aligned: false,
        });
    }
}

/// So many parts that say little can stand between two differences that are looked at as one.
const BRIDGE: usize = 64;
/// A stretch is looked at as a whole up to this many parts of one text times those of the other.
const CELLS: usize = 1 << 16;

/// How sure it is that equal words are the same part: from 0 for words that are short, or in a
/// text twice, to 1 for a sentence.
struct Firm {
    old: Vec<f32>,
    new: Vec<f32>,
    /// By their keys: whether the words are once in each text and say enough. Then they are the
    /// same part, wherever they stand, and it is taken for no other.
    is_in_both: Vec<bool>,
    counts: Vec<[u32; 2]>,
}

impl Firm {
    fn of(old: &Side, old_keys: &[u32], new: &Side, new_keys: &[u32]) -> Self {
        let keys = old_keys.iter().chain(new_keys);
        let len = keys.max().map_or(0, |&last| last as usize + 1);
        let mut counts = vec![[0_u32; 2]; len];
        for (side, keys) in [old_keys, new_keys].into_iter().enumerate() {
            for &key in keys {
                counts[key as usize][side] += 1;
            }
        }
        let firm = |side: &Side, keys: &[u32]| {
            let parts = side.parts.iter().zip(keys);
            parts
                .map(|(part, &key)| {
                    let is_twice = counts[key as usize].iter().any(|&count| count > 1);
                    match count_words(part, 6) {
                        _ if is_twice => 0.0,
                        0..=2 => 0.0,
                        3 => 0.25,
                        4 => 0.5,
                        5 => 0.75,
                        _ => 1.0,
                    }
                })
                .collect()
        };
        let weights: Vec<f32> = firm(old, old_keys);
        let mut is_in_both = vec![false; len];
        for (i, &key) in old_keys.iter().enumerate() {
            is_in_both[key as usize] = (weights[i] > 0.0
                || matches!(old.parts[i].kind, PieceKind::Heading(_)))
                && counts[key as usize] == [1, 1];
        }
        Firm {
            old: weights,
            new: firm(new, new_keys),
            is_in_both,
            counts,
        }
    }

    fn old(&self, was: usize) -> f32 {
        self.old[was]
    }
}

/// What it costs that a part went or came. Two that have nothing in common cost a little less
/// than one that went and one that came, if neither says much.
const ALONE: f32 = 1.1;

/// What it costs to take one part for the other. `None` if that can't be.
fn cost(a: &Look, b: &Look, kinds: [PieceKind; 2], firm: f32) -> Option<f32> {
    let is_same_kind = discriminant(&kinds[0]) == discriminant(&kinds[1]);
    if a.says == b.says {
        return Some(0.3);
    }
    let is_property = a.name.is_some() || b.name.is_some();
    let alike = a.alike(b);
    // A new title can have no words in common with the old one.
    // Look at its level first, then at how much of the title stayed.
    if let [PieceKind::Heading(a), PieceKind::Heading(b)] = kinds {
        return Some(if a == b { 0.6 } else { 0.9 } - 0.2 * alike);
    }
    if alike >= 0.5 {
        return Some(0.3 + (1.0 - alike) * 0.5);
    }
    if a.is_row != b.is_row || is_property {
        return None;
    }
    if is_beginning(&a.says, &b.says) || is_beginning(&b.says, &a.says) {
        return Some(0.9);
    }
    // An unrelated change of kind never beats keeping an exact match.
    Some(1.04 + firm * 0.9 + if is_same_kind { 0.0 } else { 0.9 })
}

/// Whether the long one is the short one with more behind it: "Buy milk" and "Buy milk, but only
/// the one with the blue cap". Few of its words are the same, but nothing else is meant.
fn is_beginning(short: &str, long: &str) -> bool {
    let more = long.strip_prefix(short);
    more.is_some_and(|more| !more.starts_with(char::is_alphanumeric))
}

/// How much each part of a stretch is like the one that it is most like.
struct Best {
    went: Vec<f32>,
    came: Vec<f32>,
}

impl Best {
    fn of(went: &[Look], came: &[Look]) -> Self {
        let mut best = Best {
            went: vec![0.0; went.len()],
            came: vec![0.0; came.len()],
        };
        for (row, a) in went.iter().enumerate() {
            for (col, b) in came.iter().enumerate() {
                // A short word is like many.
                if a.words.len().min(b.words.len()) >= ENOUGH {
                    let alike = a.alike(b);
                    best.went[row] = best.went[row].max(alike);
                    best.came[col] = best.came[col].max(alike);
                }
            }
        }
        best
    }

    /// Whether each of the two is far more like another one. Then they changed places.
    fn are_others(&self, row: usize, col: usize, alike: f32) -> bool {
        self.went[row].min(self.came[col]) > alike + 0.3
    }
}

fn looks<'t>(side: &Side<'t>, parts: &Range<usize>) -> Vec<Look<'t>> {
    let all = side.parts.iter().enumerate();
    let some = all.skip(parts.start).take(parts.len());
    some.map(|(at, part)| Look::of(part, at, 0)).collect()
}

/// The words of a part without a point's number in front.
pub(super) fn without_number(says: &str, kind: PieceKind) -> &str {
    match kind {
        PieceKind::Item { .. } => &says[number_at(says).map_or(0, |at| at.end)..],
        _ => says,
    }
}

/// How many words a part has, counted up to `most`. The number of a point and the tick in its
/// box are none.
fn count_words(part: &Part, most: usize) -> usize {
    let says = says(part);
    words_of(without_number(&says, part.kind))
        .take(most)
        .count()
}

/// Whether a part says enough to be known by its words alone.
pub(super) fn says_enough(part: &Part) -> bool {
    count_words(part, ENOUGH) == ENOUGH
}

/// One word in common, such as "buy" in "buy tea" and "buy milk", isn't enough
/// to carry a tick from one box to another. Most of the shorter label has to stay.
pub(super) fn same_box(a: &Part, b: &Part) -> bool {
    let [a, b] = [a, b].map(|part| Look::of(part, 0, 0));
    same_words(&a, &b)
}

fn same_words(a: &Look, b: &Look) -> bool {
    let few = a.words.len().min(b.words.len());
    let shared = a.shared_words(b);
    // Two short tasks can differ only in the thing to do.
    shared >= 2 && (shared == few || few > 3 && shared * 2 > few) && a.alike(b) >= 0.5
}

/// Compare each point once, even if many of its words came up twice.
/// In a long list the same rare words as in the join lead to likely matches.
pub(super) fn matching_points(base: &Side, was: &[usize], now: &Side) -> Vec<(usize, usize)> {
    let old: Vec<_> = was
        .iter()
        .map(|&i| Look::of(&base.parts[i], i, 0))
        .collect();
    let new: Vec<_> = now
        .parts
        .iter()
        .enumerate()
        .filter(|(_, p)| matches!(p.kind, PieceKind::Item { .. }))
        .map(|(i, p)| Look::of(p, i, 0))
        .collect();
    if old.len().saturating_mul(new.len()) <= CELLS {
        let mut pairs = Vec::new();
        for a in &old {
            for b in &new {
                if same_words(a, b) {
                    pairs.push((a.part, b.part));
                }
            }
        }
        return pairs;
    }
    candidates(&old, &new, Some(base.parts.len()))
        .into_iter()
        .filter_map(|pair| {
            let (a, b) = (&old[pair.was], &new[pair.now]);
            same_words(a, b).then_some((a.part, b.part))
        })
        .collect()
}

/// Lines that can be told apart even if they are short and have changed places.
struct Known {
    /// Where each line of them is now.
    old: HashMap<usize, usize>,
    /// Those lines in the new text.
    new: HashSet<usize>,
    /// Lines of the old text of which nobody can tell whether they or others were moved.
    unsure: HashSet<usize>,
}

impl Known {
    /// Lists and tables that have the same lines in both texts, each once, only in another order.
    /// If only two short lines changed places, they can as well have been written anew.
    /// But nobody does that with boxes.
    fn of(sides: [&Side; 2], keys: [&[u32]; 2]) -> Self {
        // The lists of a text by their lines, and `None` if two have the same.
        let lists = |text: usize| {
            let parts = &sides[text].parts;
            let is_line = |part: &Part| matches!(part.kind, PieceKind::Item { .. }) || is_row(part);
            let mut lists: HashMap<Vec<u32>, Option<Vec<usize>>> = HashMap::new();
            let mut from = 0;
            for list in parts.chunk_by(|a, b| is_line(a) && is_line(b) && same_kind(a, b)) {
                let mut list: Vec<usize> = (from..from + list.len()).collect();
                from += list.len();
                if list.len() < 2 {
                    continue;
                }
                list.sort_unstable_by_key(|&at| keys[text][at]);
                let lines: Vec<u32> = list.iter().map(|&at| keys[text][at]).collect();
                // Without their ticks: two boxes with the same words are the same line twice.
                let words: HashSet<Cow<str>> = list.iter().map(|&at| says(&parts[at])).collect();
                if words.len() == list.len() {
                    lists
                        .entry(lines)
                        .and_modify(|known| *known = None)
                        .or_insert(Some(list));
                }
            }
            lists
        };
        let (old, new) = (lists(0), lists(1));
        let mut sorted = Known {
            old: HashMap::new(),
            new: HashSet::new(),
            unsure: HashSet::new(),
        };
        for (lines, was) in old {
            if let (Some(was), Some(Some(now))) = (was, new.get(&lines))
                && let is_box = tick(sides[0].parts[was[0]].kind).is_some()
                && count_displaced(&was, now) >= if is_box { 2 } else { 3 }
            {
                let mut lines: Vec<(usize, usize)> = was.into_iter().zip(now.clone()).collect();
                lines.sort_unstable();
                sorted.unsure.extend(maybe_moved(&lines));
                sorted.old.extend(lines);
                sorted.new.extend(now);
            }
        }
        sorted
    }

    /// Look at all points together. A box may now be a plain point with the same
    /// words. Reserve only pairs, so nothing here can tie two sections together.
    fn boxes(&mut self, sides: [&Side; 2], all: &mut Compared, stretches: &[Stretch]) {
        if !sides
            .iter()
            .any(|side| side.parts.iter().any(|part| tick(part.kind).is_some()))
        {
            return;
        }
        let [mut went, mut came] = sides.map(|side| {
            side.parts
                .iter()
                .enumerate()
                .filter(|(_, part)| matches!(part.kind, PieceKind::Item { .. }))
                .map(|(at, part)| Look::of(part, at, 0))
                .collect::<Vec<_>>()
        });
        let once = |points: &[Look]| {
            let mut once = HashMap::new();
            for point in points {
                once.entry(number_of(label(&point.says)))
                    .and_modify(|one| *one = None)
                    .or_insert(Some(point.part));
            }
            once
        };
        let has_box = |was: usize, now: usize| {
            tick(sides[0].parts[was].kind).is_some() || tick(sides[1].parts[now].kind).is_some()
        };
        let new = once(&came);
        for (label, was) in once(&went) {
            if let (Some(was), Some(&Some(now))) = (was, new.get(&label))
                && has_box(was, now)
                && all.is_open(was)
                && all.origins[now] == Origin::New
                && !self.old.contains_key(&was)
                && !self.new.contains(&now)
            {
                self.old.insert(was, now);
                self.new.insert(now);
            }
        }
        went.retain(|a| all.is_open(a.part) && !self.old.contains_key(&a.part));
        came.retain(|b| all.origins[b.part] == Origin::New && !self.new.contains(&b.part));
        for point in &mut went {
            point.stretch = stretches.partition_point(|s| s.went.end <= point.part);
        }
        for point in &mut came {
            point.stretch = stretches.partition_point(|s| s.came.end <= point.part);
        }
        let mut pairs = candidates(&went, &came, None);
        pairs.retain(|pair| {
            let (a, b) = (&went[pair.was], &came[pair.now]);
            a.stretch == b.stretch && has_box(a.part, b.part) && a.shared_words(b) >= 2
        });
        // Leave close calls on either side to the comparison in order.
        let mut old = vec![[0.0_f32; 2]; went.len()];
        let mut new = vec![[0.0_f32; 2]; came.len()];
        for pair in &pairs {
            for best in [&mut old[pair.was], &mut new[pair.now]] {
                best[1] = best[1].max(best[0].min(pair.alike));
                best[0] = best[0].max(pair.alike);
            }
        }
        // A close second isn't a rival if it fits another box better.
        // Check both ways: two old boxes may also claim one new line.
        let rival = |score: f32, [best, next]: [f32; 2]| score <= next && score + 0.1 >= best;
        let mut disputed = HashSet::new();
        for &Pair { was, now, alike } in &pairs {
            if alike >= new[now][0] && rival(alike, old[was]) {
                all.unsure.insert(went[was].part);
            }
            if alike >= old[was][0] && rival(alike, new[now]) {
                disputed.insert(now);
            }
        }
        for Pair { was, now, alike } in pairs {
            let (a, b) = (went[was].part, came[now].part);
            if alike > old[was][1] + 0.1 && alike > new[now][1] + 0.1 {
                self.old.insert(a, b);
                self.new.insert(b);
            } else if disputed.contains(&now) && alike + 0.1 >= new[now][0] {
                all.unsure.insert(a);
            }
        }
    }
}

/// The lines without which as many can still have stayed in their order. If one line was moved, that
/// is only this one. If two beside each other changed places, it is both. The lines are sorted by
/// where they were, and come with where they are.
fn maybe_moved(lines: &[(usize, usize)]) -> Vec<usize> {
    // The length of the longest run in order that ends with each line.
    let runs = |lines: &mut dyn Iterator<Item = usize>| -> Vec<usize> {
        let mut ends: Vec<usize> = Vec::new();
        let each = lines.map(|now| {
            let at = ends.partition_point(|&end| end < now);
            if at == ends.len() {
                ends.push(now);
            } else {
                ends[at] = now;
            }
            at + 1
        });
        each.collect()
    };
    let last = lines.iter().map(|line| line.1).max().unwrap_or(0);
    let to = runs(&mut lines.iter().map(|line| line.1));
    let mut from = runs(&mut lines.iter().rev().map(|line| last - line.1));
    from.reverse();
    let longest = to.iter().copied().max().unwrap_or(0);
    let is_in_one = |i: usize| to[i] + from[i] == longest + 1;
    // A line that no other one can stand for is in all of the longest runs.
    let mut at_rank = vec![0_usize; longest + 1];
    for i in (0..lines.len()).filter(|&i| is_in_one(i)) {
        at_rank[to[i]] += 1;
    }
    let all = lines.iter().enumerate();
    all.filter(|&(i, _)| !is_in_one(i) || at_rank[to[i]] > 1)
        .map(|(_, line)| line.0)
        .collect()
}

/// How many of these lines stand at another place of the list now.
fn count_displaced(was: &[usize], now: &[usize]) -> usize {
    let begin = |list: &[usize]| list.iter().copied().min().unwrap_or(0);
    let (from, to) = (begin(was), begin(now));
    let both = was.iter().zip(now);
    both.filter(|&(&was, &now)| was - from != now - to).count()
}

fn is_row(part: &Part) -> bool {
    part.kind == PieceKind::Row && !is_head(part)
}

pub(super) fn same_kind(a: &Part, b: &Part) -> bool {
    discriminant(&a.kind) == discriminant(&b.kind)
}

impl Compared {
    /// Matching the words of a box doesn't mean its tick stayed the same.
    fn matched(&mut self, was: usize, now: usize, keys: [&[u32]; 2], is_moved: bool) {
        if keys[0][was] != keys[1][now] {
            self.pair(was, now, is_moved);
        } else if is_moved {
            self.fates[was] = Fate::Moved(now);
            self.origins[now] = Origin::Moved(was);
        } else {
            self.fates[was] = Fate::Same(now);
            self.origins[now] = Origin::Same(was);
        }
    }

    /// Known lines that couldn't be paired in order were moved.
    fn move_known(&mut self, known: &Known, keys: [&[u32]; 2]) {
        self.unsure.extend(&known.unsure);
        for was in 0..self.fates.len() {
            if self.is_open(was)
                && let Some(&now) = known.old.get(&was)
                && self.origins[now] == Origin::New
            {
                self.matched(was, now, keys, true);
            }
        }
    }

    /// Finds who is who in one stretch, so that all of it together costs the least. If as many
    /// came as went, those that have nothing in common belong together too, by their order.
    fn align(
        &mut self,
        old: &Side,
        new: &Side,
        keys: [&[u32]; 2],
        firm: &Firm,
        known: &Known,
        stretch: &Stretch,
    ) -> bool {
        let (rows, cols) = (stretch.went.len(), stretch.came.len());
        if rows == 0 || cols == 0 {
            return true;
        }
        if rows * cols > CELLS {
            // We skip the full comparison here. Keep the known lines that are
            // still in order, or every tick in a long list looks like a move.
            let pairs: Vec<_> = stretch
                .went
                .clone()
                .filter_map(|was| {
                    let &now = known.old.get(&was)?;
                    stretch.came.contains(&now).then_some((was, now))
                })
                .collect();
            for (was, now) in in_order(&pairs) {
                self.matched(was, now, keys, false);
            }
            return false;
        }
        let went = looks(old, &stretch.went);
        let came = looks(new, &stretch.came);
        let best = Best::of(&went, &came);
        let pair = |row: usize, col: usize| {
            let (was, now) = (went[row].part, came[col].part);
            if !self.is_open(was) || self.origins[now] != Origin::New {
                return None;
            }
            if known.old.contains_key(&was) || known.new.contains(&now) {
                return (known.old.get(&was) == Some(&now)).then_some(0.0);
            }
            if keys[0][was] == keys[1][now] {
                return Some(0.0);
            }
            if best.are_others(row, col, went[row].alike(&came[col])) {
                return None;
            }
            if [keys[0][was], keys[1][now]]
                .iter()
                .any(|&key| firm.is_in_both[key as usize])
            {
                return None;
            }
            let kinds = [old.parts[was].kind, new.parts[now].kind];
            let firm = firm.old[was] + firm.new[now];
            cost(&went[row], &came[col], kinds, firm)
        };
        // `least[row][col]`: what the first `row` and the first `col` cost at least.
        #[expect(clippy::cast_precision_loss, reason = "there are few")]
        let mut least: Vec<Vec<f32>> = vec![(0..=cols).map(|col| col as f32 * ALONE).collect()];
        let mut are_pairs = vec![vec![None; cols + 1]];
        for row in 1..=rows {
            let mut line = Vec::with_capacity(cols + 1);
            let mut pairs = Vec::with_capacity(cols + 1);
            line.push(least[row - 1][0] + ALONE);
            pairs.push(None);
            for col in 1..=cols {
                let alone = least[row - 1][col].min(line[col - 1]) + ALONE;
                let cost = pair(row - 1, col - 1);
                let both = cost.map(|cost| least[row - 1][col - 1] + cost);
                // A hair's breadth isn't a reason. If both cost the same, they belong together.
                let is_pair = both.is_some_and(|both| both <= alone + 0.001);
                line.push(both.filter(|_| is_pair).unwrap_or(alone));
                pairs.push(cost.filter(|_| is_pair));
            }
            least.push(line);
            are_pairs.push(pairs);
        }
        let (mut row, mut col) = (rows, cols);
        while row > 0 && col > 0 {
            if let Some(cost) = are_pairs[row][col] {
                let (was, now) = (went[row - 1].part, came[col - 1].part);
                if cost < 1.0 {
                    self.matched(was, now, keys, false);
                } else if rows == cols || firm.old[was] + firm.new[now] == 0.0 {
                    self.link(vec![was], vec![now], false, false);
                }
                (row, col) = (row - 1, col - 1);
            } else if least[row - 1][col] <= least[row][col - 1] {
                row -= 1;
            } else {
                col -= 1;
            }
        }
        true
    }

    fn is_open(&self, was: usize) -> bool {
        self.fates[was] == Fate::Changed(usize::MAX)
    }

    /// Word for word the same at another place, if it is there once in both texts and says
    /// something. A line of dashes that went here and came there is no such thing.
    fn find_moved(&mut self, old: &Side, new: &Side, old_keys: &[u32], new_keys: &[u32]) {
        let went: HashMap<u32, usize> = (0..old_keys.len())
            .filter(|&was| self.is_open(was))
            .map(|was| (old_keys[was], was))
            .collect();
        if went.is_empty() {
            return;
        }
        // A paragraph left in place already accounts for its copy. A repeat
        // beside it cannot be the only copy that left another section.
        let mut count = HashMap::new();
        for (was, &key) in old_keys.iter().enumerate() {
            if self.is_open(was) || old.parts[was].kind != PieceKind::Text {
                count.entry(key).or_insert([0, 0])[0] += 1;
            }
        }
        let candidate = |now: usize, origin| {
            origin == Origin::New
                && (new.parts[now].kind != PieceKind::Text
                    || !(now > 0 && new_keys[now - 1] == new_keys[now]
                        || new_keys.get(now + 1) == Some(&new_keys[now])))
        };
        for (now, &key) in new_keys.iter().enumerate() {
            if candidate(now, self.origins[now]) || new.parts[now].kind != PieceKind::Text {
                count.entry(key).or_insert([0, 0])[1] += 1;
            }
        }
        // "no" that is ticked and "no" that isn't are the same short word twice.
        let mut boxes: HashMap<Cow<str>, [usize; 2]> = HashMap::new();
        for (text, side) in [old, new].into_iter().enumerate() {
            for part in side.parts.iter().filter(|part| tick(part.kind).is_some()) {
                boxes.entry(says(part)).or_default()[text] += 1;
            }
        }
        let is_other_box = |part: &Part| {
            let is_box = tick(part.kind).is_some();
            is_box && !says_enough(part) && boxes[&says(part)].iter().any(|&count| count > 1)
        };
        for (now, key) in new_keys.iter().enumerate() {
            if candidate(now, self.origins[now])
                && let Some(&was) = went.get(key)
                && count[key] == [1, 1]
                && old.parts[was].words.contains(char::is_alphanumeric)
                && !is_other_box(&old.parts[was])
            {
                self.fates[was] = Fate::Moved(now);
                self.origins[now] = Origin::Moved(was);
            }
        }
    }

    /// Finds the parts that are at least half alike, the most alike first.
    fn find_alike(&mut self, old: &Side, new: &Side, stretches: &[Stretch]) {
        let mut went = Vec::new();
        let mut came = Vec::new();
        for (number, stretch) in stretches.iter().enumerate() {
            let open = stretch.went.clone().filter(|&was| self.is_open(was));
            went.extend(open.map(|was| Look::of(&old.parts[was], was, number)));
            let fresh = stretch.came.clone();
            let fresh = fresh.filter(|&now| self.origins[now] == Origin::New);
            came.extend(fresh.map(|now| Look::of(&new.parts[now], now, number)));
        }
        let mut pairs = candidates(&went, &came, None);
        // The order never depends on chance.
        pairs.sort_by(|a, b| {
            b.alike
                .total_cmp(&a.alike)
                .then((a.was, a.now).cmp(&(b.was, b.now)))
        });
        let mut in_place: HashMap<usize, Vec<(usize, usize)>> = HashMap::new();
        for pair in pairs {
            let (a, b) = (&went[pair.was], &came[pair.now]);
            if !self.is_open(a.part) || self.origins[b.part] != Origin::New {
                continue;
            }
            // Looked at as a whole, the two are no pair. For a short word, that is the end of it:
            // it can be another one.
            let is_short = a.words.len().min(b.words.len()) < ENOUGH && a.name.is_none();
            if is_short && a.stretch == b.stretch && stretches[a.stretch].is_aligned {
                continue;
            }
            self.pair(a.part, b.part, true);
            if a.stretch == b.stretch && !stretches[a.stretch].is_aligned {
                in_place
                    .entry(a.stretch)
                    .or_default()
                    .push((a.part, b.part));
            }
        }
        // Those that stand in the same order as before stayed where they were.
        for mut pairs in in_place.into_values() {
            pairs.sort_unstable();
            for (was, _) in in_order(&pairs) {
                if let Fate::Changed(change) = self.fates[was] {
                    self.changes[change].is_moved = false;
                }
            }
        }
    }

    /// If a part was cut in two, or two were made one, the other half belongs to the change too.
    /// Taken for something new, its words could come out twice.
    fn find_halves(&mut self, old: &Side, new: &Side) {
        for i in 0..self.changes.len() {
            let Change { was, now, .. } = &self.changes[i];
            let ([was], [now]) = (was.as_slice(), now.as_slice()) else {
                continue;
            };
            let (was, now) = (*was, *now);
            if !says_enough(&old.parts[was]) && !says_enough(&new.parts[now]) {
                continue;
            }
            let near = |at: usize| (at.saturating_sub(NEAR)..=at + NEAR).filter(move |&i| i != at);
            let new_ones: Vec<usize> = near(now)
                .filter(|&at| self.origins.get(at) == Some(&Origin::New))
                .collect();
            let open_ones: Vec<usize> = near(was)
                .filter(|&at| at < self.fates.len() && self.is_open(at))
                .collect();
            if new_ones.is_empty() && open_ones.is_empty() {
                continue;
            }
            let old_words = Look::of(&old.parts[was], was, 0).words;
            let new_words = Look::of(&new.parts[now], now, 0).words;
            // A box and what became of it can't reach past another
            // piece for the rest of their words, even if the box is gone.
            let has_box =
                tick(old.parts[was].kind).is_some() || tick(new.parts[now].kind).is_some();
            for at in new_ones {
                let half = Look::of(&new.parts[at], at, 0).words;
                // With all of the old words it is no half. It is the piece itself, moved.
                if (at.abs_diff(now) == 1 || !has_box && tick(new.parts[at].kind).is_none())
                    && half != old_words
                    && is_half(&half, &old_words, &new_words)
                {
                    self.origins[at] = Origin::Changed(i);
                    self.changes[i].now.push(at);
                }
            }
            for at in open_ones {
                let half = Look::of(&old.parts[at], at, 0).words;
                if (at.abs_diff(was) == 1 || !has_box && tick(old.parts[at].kind).is_none())
                    && half != new_words
                    && is_half(&half, &new_words, &old_words)
                {
                    self.fates[at] = Fate::Changed(i);
                    self.changes[i].was.push(at);
                }
            }
            self.changes[i].was.sort_unstable();
            self.changes[i].now.sort_unstable();
        }
    }

    fn pair(&mut self, was: usize, now: usize, is_moved: bool) {
        self.link(vec![was], vec![now], true, is_moved);
    }

    fn link(&mut self, was: Vec<usize>, now: Vec<usize>, by_words: bool, is_moved: bool) {
        for &at in &was {
            self.fates[at] = Fate::Changed(self.changes.len());
        }
        for &at in &now {
            self.origins[at] = Origin::Changed(self.changes.len());
        }
        self.changes.push(Change {
            was,
            now,
            by_words,
            is_moved,
        });
    }

    /// What is left between two that belong together went and came together.
    fn settle(&mut self, old: &Side, new: &Side, stretch: Stretch) {
        let (mut went, mut came) = (Vec::new(), Vec::new());
        let mut olds = stretch.went;
        for now in stretch.came {
            match self.origins[now] {
                Origin::New => came.push(now),
                Origin::Same(own) => {
                    went.extend(olds.by_ref().take_while(|&was| was != own));
                    self.groups(old, new, &mut went, &mut came);
                    self.steps.push(Step::Now(now));
                }
                Origin::Changed(change) => {
                    let Change { was, is_moved, .. } = &self.changes[change];
                    let own = was[0];
                    // The second half of a paragraph finds it already behind itself.
                    if !is_moved && olds.contains(&own) {
                        went.extend(olds.by_ref().take_while(|&was| was != own));
                    }
                    self.groups(old, new, &mut went, &mut came);
                    self.changed(change, now);
                }
                // It came from somewhere else and belongs to nobody here.
                Origin::Moved(_) => {
                    self.groups(old, new, &mut went, &mut came);
                    self.steps.push(Step::Now(now));
                }
            }
        }
        went.extend(olds);
        self.groups(old, new, &mut went, &mut came);
    }

    /// Behind the last part of a change that isn't one for one stands what went for it.
    fn changed(&mut self, change: usize, at: usize) {
        self.steps.push(Step::Now(at));
        let Change { was, now, .. } = &self.changes[change];
        if (was.len(), now.len()) != (1, 1) && now.last() == Some(&at) {
            self.steps.extend(was.iter().map(|&was| Step::Gone(was)));
        }
    }

    /// Properties never come in the stead of words, nor words in the stead of properties. And a
    /// new row at the end of a table has nothing to do with what went below it.
    fn groups(&mut self, old: &Side, new: &Side, went: &mut Vec<usize>, came: &mut Vec<usize>) {
        let split = |side: &Side, parts: &mut Vec<usize>, is_top: fn(&Part) -> bool| {
            let is_other = |part: &usize| !is_top(&side.parts[*part]);
            let at = parts.iter().position(is_other).unwrap_or(parts.len());
            let rest = parts.split_off(at);
            std::mem::replace(parts, rest)
        };
        let is_row = |part: &Part| part.kind == PieceKind::Row && !is_head(part);
        let is_property = |part: &Part| part.kind == PieceKind::Property;
        for is_top in [is_property as fn(&Part) -> bool, is_row] {
            let top = (split(old, went, is_top), split(new, came, is_top));
            self.group(top.0, top.1);
        }
        self.group(std::mem::take(went), std::mem::take(came));
    }

    fn group(&mut self, mut went: Vec<usize>, came: Vec<usize>) {
        went.retain(|&was| self.is_open(was));
        if went.is_empty() {
            self.steps.extend(came.into_iter().map(Step::Now));
            return;
        }
        if came.is_empty() {
            for was in went {
                self.fates[was] = Fate::Changed(self.changes.len());
                self.changes.push(Change {
                    was: vec![was],
                    now: Vec::new(),
                    by_words: false,
                    is_moved: false,
                });
                self.steps.push(Step::Gone(was));
            }
            return;
        }
        // As many as went: each came in the stead of one, in their order.
        let is_top = |&was: &usize| self.is_property[was];
        if went.len() == came.len() && !went.iter().any(is_top) {
            for (was, now) in went.into_iter().zip(came) {
                self.link(vec![was], vec![now], false, false);
                self.steps.push(Step::Now(now));
            }
            return;
        }
        // Each that went stands where it would stand if all were spread evenly. What the other
        // side wrote behind it then has a place.
        let mut gone = 0;
        for (j, &now) in came.iter().enumerate() {
            self.steps.push(Step::Now(now));
            while gone < went.len() && (gone + 1) * came.len() <= (j + 1) * went.len() {
                self.steps.push(Step::Gone(went[gone]));
                gone += 1;
            }
        }
        self.link(went, came, false, false);
    }
}

/// The longest run of pairs, sorted by their first, that is in order by their second too.
pub(super) fn in_order(pairs: &[(usize, usize)]) -> Vec<(usize, usize)> {
    // `ends[n]`: the pair with the smallest second that a run of n + 1 can end with.
    let mut ends: Vec<usize> = Vec::new();
    let mut before = vec![None; pairs.len()];
    for (i, pair) in pairs.iter().enumerate() {
        let at = ends.partition_point(|&end| pairs[end].1 < pair.1);
        before[i] = at.checked_sub(1).map(|at| ends[at]);
        if at == ends.len() {
            ends.push(i);
        } else {
            ends[at] = i;
        }
    }
    let last = ends.last().copied();
    let mut run: Vec<_> = std::iter::successors(last, |&i| before[i])
        .map(|i| pairs[i])
        .collect();
    run.reverse();
    run
}

/// Two that could belong together, by their numbers among those that went and that came.
struct Pair {
    was: usize,
    now: usize,
    alike: f32,
}

/// Up to this many that came in one stretch are compared with each that went there.
const FULL: usize = 64;
/// In a longer stretch, only so many before and behind the same spot.
const AROUND: usize = 8;
/// A word that more parts have than this finds nobody: it would find everybody.
const RARE: usize = 16;
/// This many of the rarest words of a part are looked for in the whole text.
const CLUES: usize = 6;
/// Parts at different spots are compared from this many words on. "- yes" here and "- yes" there
/// is no clue.
const ENOUGH: usize = 3;

/// How far from each other the two halves of a part are looked for.
const NEAR: usize = 3;

/// The work grows with the length of the text, and not with its square.
fn candidates(went: &[Look], came: &[Look], base_len: Option<usize>) -> Vec<Pair> {
    let mut pairs = Vec::new();
    if went.is_empty() || came.is_empty() {
        return pairs;
    }
    let mut having: HashMap<u64, Vec<usize>> = HashMap::new();
    for (now, look) in came.iter().enumerate() {
        let mut last = None;
        for &word in &look.words {
            if last.replace(word) != Some(word) {
                having.entry(word).or_default().push(now);
            }
        }
    }
    let mut seen: Vec<usize> = Vec::new();
    let mut from = 0;
    for (was, look) in went.iter().enumerate() {
        seen.clear();
        // Those in the same stretch. Both lists go through the stretches in their order.
        if was == 0 || went[was - 1].stretch != look.stretch {
            from = came.partition_point(|other| other.stretch < look.stretch);
        }
        let to = from + came[from..].partition_point(|other| other.stretch == look.stretch);
        if to - from <= FULL {
            seen.extend(from..to);
        } else {
            let middle = if let Some(len) = base_len {
                // The check only passes the doubtful points. Their positions
                // in that short list say nothing about where they stood.
                look.part * came.len() / len
            } else {
                let first = went.partition_point(|other| other.stretch < look.stretch);
                let end = went.partition_point(|other| other.stretch <= look.stretch);
                from + (was - first) * (to - from) / (end - first)
            };
            seen.extend(middle.saturating_sub(AROUND).max(from)..(middle + AROUND).min(to));
        }
        let mut clues: Vec<&Vec<usize>> = look
            .words
            .iter()
            .filter_map(|word| having.get(word))
            .filter(|parts| parts.len() <= RARE)
            .collect();
        clues.sort_by_key(|parts| parts.len());
        for parts in clues.into_iter().take(CLUES) {
            seen.extend(parts);
        }
        seen.sort_unstable();
        seen.dedup();
        for &now in &seen {
            let other = &came[now];
            let is_here = other.stretch == look.stretch;
            let few = look.words.len().min(other.words.len());
            if !is_here && look.name.is_none() && few < ENOUGH {
                continue;
            }
            let alike = look.alike(other);
            if alike >= 0.5 {
                // Of two that are as much alike, the one at the same spot.
                let alike = if is_here { alike + 0.1 } else { alike };
                pairs.push(Pair { was, now, alike });
            }
        }
    }
    pairs
}

/// The words of a part, for comparing it with another one.
struct Look<'t> {
    part: usize,
    stretch: usize,
    is_row: bool,
    says: Cow<'t, str>,
    /// The name of a property.
    name: Option<&'t str>,
    /// Each word as a number, sorted.
    words: Vec<u64>,
    /// The same for whole lines, if there are several.
    lines: Vec<u64>,
}

impl<'t> Look<'t> {
    fn of(of: &Part<'t>, part: usize, stretch: usize) -> Self {
        let says = says(of);
        let mut words: Vec<u64> = words_of(without_number(&says, of.kind))
            .map(number_of)
            .collect();
        words.sort_unstable();
        let mut lines = Vec::new();
        if says.contains('\n') {
            lines.extend(says.lines().map(|line| number_of(line.trim())));
            lines.sort_unstable();
        }
        Look {
            part,
            stretch,
            is_row: of.kind == PieceKind::Row,
            says,
            name: (of.kind == PieceKind::Property).then(|| property_name(of.words)),
            words,
            lines,
        }
    }

    /// Whether the other one is a row or a property, and stands in these words as a whole line. With
    /// a blank line in front, a row is no row any more, and runs together with what is around it.
    fn holds(&self, other: &Look) -> bool {
        let is_line = |look: &Look| look.is_row || look.name.is_some();
        !is_line(self)
            && is_line(other)
            && other.words.len() >= ENOUGH
            && self
                .lines
                .binary_search(&number_of(other.says.trim()))
                .is_ok()
    }

    /// From 0 for no word in common to 1 for all of them.
    fn alike(&self, other: &Look) -> f32 {
        if self.holds(other) || other.holds(self) {
            return 0.6;
        }
        if self.is_row != other.is_row {
            return 0.0;
        }
        if self.name.is_some() && other.name.is_some() {
            return f32::from(u8::from(self.name == other.name));
        }
        let few = self.words.len().min(other.words.len());
        let many = self.words.len().max(other.words.len());
        if few == 0 || few * 3 < many {
            return 0.0;
        }
        #[expect(clippy::cast_precision_loss, reason = "a rough share is enough")]
        let share = (2 * self.shared_words(other)) as f32 / (few + many) as f32;
        share
    }

    fn shared_words(&self, other: &Look) -> usize {
        let (few, many) = (&self.words, &other.words);
        let (mut same, mut at) = (0_usize, 0);
        for word in few {
            while at < many.len() && many[at] < *word {
                at += 1;
            }
            if many.get(at) == Some(word) {
                same += 1;
                at += 1;
            }
        }
        same
    }
}

/// What stands before the colon.
pub(super) fn property_name(words: &str) -> &str {
    let line = words.split(['\n', '\r']).next().unwrap_or_default();
    line.split_once(':').map_or(line, |(name, _)| name).trim()
}
