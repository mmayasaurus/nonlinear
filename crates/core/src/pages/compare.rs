//! What became of each piece of a text in a later version of it.

use std::borrow::Cow;
use std::collections::HashMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::mem::{Discriminant, discriminant};
use std::ops::Range;

use similar::{Algorithm, DiffOp, capture_diff_slices};

use super::pieces::{Piece, PieceKind, pieces};

/// A piece without its last line end, and without the blank lines around it.
#[derive(Debug, Clone)]
pub(super) struct Part<'t> {
    pub words: &'t str,
    pub kind: PieceKind,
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
        for piece in pieces.iter().filter(|piece| piece.kind != PieceKind::Gap) {
            let words = without_line_end(&text[piece.from..piece.to]);
            side.gaps.push(&text[from..piece.from]);
            side.parts.push(Part {
                words,
                kind: piece.kind,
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
    if returns == 0 {
        Some("\n")
    } else if windows == all && returns == all {
        Some("\r\n")
    } else {
        None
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
    words.len() - words.trim_start_matches([' ', '\t', '>']).len()
}

/// The number of a numbered point.
fn number_at(words: &str) -> Option<Range<usize>> {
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
    /// It stands at another place too.
    pub is_moved: bool,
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
}

/// What went and what came between two parts that stayed.
struct Stretch {
    went: Range<usize>,
    came: Range<usize>,
}

/// `old_keys` and `new_keys` say which parts are the same.
pub(super) fn compare(old: &Side, old_keys: &[u32], new: &Side, new_keys: &[u32]) -> Compared {
    let mut all = Compared {
        // Each gets its real one below.
        fates: vec![Fate::Changed(usize::MAX); old_keys.len()],
        origins: vec![Origin::New; new_keys.len()],
        changes: Vec::new(),
        steps: Vec::with_capacity(new_keys.len()),
    };
    let mut stretches = Vec::new();
    let (mut old_at, mut new_at) = (0, 0);
    let ops = capture_diff_slices(Algorithm::Patience, old_keys, new_keys);
    for op in ops {
        if let DiffOp::Equal {
            old_index,
            new_index,
            len,
        } = op
        {
            stretches.push(Stretch {
                went: old_at..old_index,
                came: new_at..new_index,
            });
            for i in 0..len {
                all.fates[old_index + i] = Fate::Same(new_index + i);
                all.origins[new_index + i] = Origin::Same(old_index + i);
            }
            (old_at, new_at) = (old_index + len, new_index + len);
        }
    }
    stretches.push(Stretch {
        went: old_at..old_keys.len(),
        came: new_at..new_keys.len(),
    });
    all.find_moved(old, old_keys, new_keys);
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

impl Compared {
    fn is_open(&self, was: usize) -> bool {
        self.fates[was] == Fate::Changed(usize::MAX)
    }

    /// Word for word the same at another place, if it is there once in both texts and says
    /// something. A line of dashes that went here and came there is no such thing.
    fn find_moved(&mut self, old: &Side, old_keys: &[u32], new_keys: &[u32]) {
        let went: HashMap<u32, usize> = (0..old_keys.len())
            .filter(|&was| self.is_open(was))
            .map(|was| (old_keys[was], was))
            .collect();
        if went.is_empty() {
            return;
        }
        let count = |keys: &[u32]| {
            let mut counts: HashMap<u32, u32> = HashMap::new();
            for key in keys {
                *counts.entry(*key).or_default() += 1;
            }
            counts
        };
        let (in_old, in_new) = (count(old_keys), count(new_keys));
        for (now, key) in new_keys.iter().enumerate() {
            if self.origins[now] == Origin::New
                && let Some(&was) = went.get(key)
                && in_old[key] == 1
                && in_new[key] == 1
                && old.parts[was].words.contains(char::is_alphanumeric)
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
        let mut pairs = candidates(&went, &came);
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
            self.pair(a.part, b.part);
            if a.stretch == b.stretch {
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
            let (was, now) = (was[0], now[0]);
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
            for at in new_ones {
                let half = Look::of(&new.parts[at], at, 0).words;
                if is_half(&half, &old_words, &new_words) {
                    self.origins[at] = Origin::Changed(i);
                    self.changes[i].now.push(at);
                }
            }
            for at in open_ones {
                let half = Look::of(&old.parts[at], at, 0).words;
                if is_half(&half, &new_words, &old_words) {
                    self.fates[at] = Fate::Changed(i);
                    self.changes[i].was.push(at);
                }
            }
            self.changes[i].was.sort_unstable();
            self.changes[i].now.sort_unstable();
        }
    }

    fn pair(&mut self, was: usize, now: usize) {
        self.fates[was] = Fate::Changed(self.changes.len());
        self.origins[now] = Origin::Changed(self.changes.len());
        self.changes.push(Change {
            was: vec![was],
            now: vec![now],
            is_moved: true,
        });
    }

    /// What is left between two that belong together went and came together.
    fn settle(&mut self, old: &Side, new: &Side, stretch: Stretch) {
        let (mut went, mut came) = (Vec::new(), Vec::new());
        let mut olds = stretch.went;
        for now in stretch.came {
            match self.origins[now] {
                Origin::New => came.push(now),
                Origin::Changed(change) if !self.changes[change].is_moved => {
                    let own = self.changes[change].was[0];
                    went.extend(olds.by_ref().take_while(|&was| was != own));
                    self.groups(old, new, &mut went, &mut came);
                    self.changed(change, now);
                }
                Origin::Changed(change) => {
                    self.groups(old, new, &mut went, &mut came);
                    self.changed(change, now);
                }
                // It came from somewhere else and belongs to nobody here.
                _ => {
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
                    is_moved: false,
                });
                self.steps.push(Step::Gone(was));
            }
            return;
        }
        for &was in &went {
            self.fates[was] = Fate::Changed(self.changes.len());
        }
        for &now in &came {
            self.origins[now] = Origin::Changed(self.changes.len());
        }
        // Each that went stands where it would stand if all were spread evenly. What the other
        // side wrote behind it then has a place.
        if let ([_], [now]) = (went.as_slice(), came.as_slice()) {
            self.steps.push(Step::Now(*now));
        } else {
            let mut gone = 0;
            for (j, &now) in came.iter().enumerate() {
                self.steps.push(Step::Now(now));
                while gone < went.len() && (gone + 1) * came.len() <= (j + 1) * went.len() {
                    self.steps.push(Step::Gone(went[gone]));
                    gone += 1;
                }
            }
        }
        self.changes.push(Change {
            was: went,
            now: came,
            is_moved: false,
        });
    }
}

/// The longest run of pairs, sorted by their first, that is in order by their second too.
fn in_order(pairs: &[(usize, usize)]) -> Vec<(usize, usize)> {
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
/// Parts at different spots are compared from this many words on, or if they have a word in
/// common that no other part has. "- yes" here and "- yes" there is no clue.
const ENOUGH: usize = 3;

/// How far from each other the two halves of a part are looked for.
const NEAR: usize = 3;

/// The work grows with the length of the text, and not with its square.
fn candidates(went: &[Look], came: &[Look]) -> Vec<Pair> {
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
            let first = went.partition_point(|other| other.stretch < look.stretch);
            let end = went.partition_point(|other| other.stretch <= look.stretch);
            let middle = from + (was - first) * (to - from) / (end - first);
            seen.extend(middle.saturating_sub(AROUND).max(from)..(middle + AROUND).min(to));
        }
        let mut clues: Vec<&Vec<usize>> = look
            .words
            .iter()
            .filter_map(|word| having.get(word))
            .filter(|parts| parts.len() <= RARE)
            .collect();
        clues.sort_by_key(|parts| parts.len());
        let only: Vec<usize> = clues
            .iter()
            .take_while(|parts| parts.len() == 1)
            .map(|parts| parts[0])
            .collect();
        for parts in clues.into_iter().take(CLUES) {
            seen.extend(parts);
        }
        seen.sort_unstable();
        seen.dedup();
        for &now in &seen {
            let other = &came[now];
            let is_here = other.stretch == look.stretch;
            let few = look.words.len().min(other.words.len());
            if !is_here && look.name.is_none() && few < ENOUGH && !only.contains(&now) {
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
    /// The name of a property.
    name: Option<&'t str>,
    /// Each word as a number, sorted.
    words: Vec<u64>,
}

impl<'t> Look<'t> {
    fn of(of: &Part<'t>, part: usize, stretch: usize) -> Self {
        let mut words: Vec<u64> = words_of(&says(of)).map(number_of).collect();
        words.sort_unstable();
        Look {
            part,
            stretch,
            is_row: of.kind == PieceKind::Row,
            name: (of.kind == PieceKind::Property).then(|| property_name(of.words)),
            words,
        }
    }

    /// From 0 for no word in common to 1 for all of them.
    fn alike(&self, other: &Look) -> f32 {
        if self.is_row != other.is_row {
            return 0.0;
        }
        if self.name.is_some() || other.name.is_some() {
            return f32::from(u8::from(self.name == other.name));
        }
        let (few, many) = if self.words.len() < other.words.len() {
            (&self.words, &other.words)
        } else {
            (&other.words, &self.words)
        };
        if few.is_empty() || few.len() * 3 < many.len() {
            return 0.0;
        }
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
        #[expect(clippy::cast_precision_loss, reason = "a rough share is enough")]
        let share = (2 * same) as f32 / (few.len() + many.len()) as f32;
        share
    }
}

/// The words of a text. Where nobody writes blanks between words, each letter counts as one.
fn words_of(text: &str) -> impl Iterator<Item = &str> {
    let mut rest = text;
    std::iter::from_fn(move || {
        rest = rest.trim_start_matches(|letter: char| !letter.is_alphanumeric());
        let first = rest.chars().next()?;
        let end = if has_no_blanks(first) {
            first.len_utf8()
        } else {
            let ends = |letter: char| !letter.is_alphanumeric() || has_no_blanks(letter);
            rest.find(ends).unwrap_or(rest.len())
        };
        let (word, behind) = rest.split_at(end);
        rest = behind;
        Some(word)
    })
}

fn number_of(word: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    word.hash(&mut hasher);
    hasher.finish()
}

/// As many words as say something: at least three, with at least ten letters or signs.
const RUN: (usize, usize) = (3, 10);

/// All runs of words, each as a number.
pub(super) fn runs_of(text: &str) -> impl Iterator<Item = u64> {
    let words: Vec<&str> = words_of(text).collect();
    let numbers: Vec<u64> = words.iter().copied().map(number_of).collect();
    (0..words.len()).filter_map(move |from| {
        let (mut letters, mut to) = (0, from);
        while to - from < RUN.0 || letters < RUN.1 {
            letters += words.get(to)?.chars().count();
            to += 1;
        }
        let run = numbers[from..to].iter();
        Some(run.fold(0, |all: u64, one| all.rotate_left(7).wrapping_mul(31) ^ one))
    })
}

/// Whether at least half of these words are in the whole and no longer in what became of it. All
/// three are sorted.
fn is_half(half: &[u64], whole: &[u64], rest: &[u64]) -> bool {
    let (mut found, mut in_whole, mut in_rest) = (0, 0, 0);
    let count = |all: &[u64], at: &mut usize, word: u64| {
        while all.get(*at).is_some_and(|&other| other < word) {
            *at += 1;
        }
        all[*at..]
            .iter()
            .take_while(|&&other| other == word)
            .count()
    };
    for words in half.chunk_by(|a, b| a == b) {
        let word = words[0];
        let left =
            count(whole, &mut in_whole, word).saturating_sub(count(rest, &mut in_rest, word));
        found += left.min(words.len());
    }
    found > 0 && found * 2 >= half.len()
}

/// Chinese, Japanese, Korean, Thai, Lao, Burmese and Khmer.
fn has_no_blanks(letter: char) -> bool {
    matches!(letter,
        '\u{e00}'..='\u{eff}' | '\u{1000}'..='\u{109f}' | '\u{1780}'..='\u{17ff}'
        | '\u{2e80}'..='\u{9fff}' | '\u{ac00}'..='\u{d7af}' | '\u{f900}'..='\u{faff}'
        | '\u{ff66}'..='\u{ff9d}' | '\u{20000}'..='\u{3ffff}')
}

/// What stands before the colon.
pub(super) fn property_name(words: &str) -> &str {
    let line = words.lines().next().unwrap_or_default();
    line.split_once(':').map_or(line, |(name, _)| name).trim()
}
