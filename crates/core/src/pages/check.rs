//! The last look at a joined text.
//!
//! It gets the three texts and the result, and nothing of what the join thinks it did. It counts
//! how often each piece has to be there, and looks at where the pieces stand. Rather one place
//! too many than something lost without a word.

use std::borrow::Cow;
use std::collections::{HashMap, HashSet};

use super::compare::{Part, Side, label, same_box, says, says_enough, tick};
use super::join::{Joined, LONG};
use super::pieces::PieceKind;
use super::words::{number_of, runs_of, words_of};

/// Where something is wrong: a part of the joined text, or one of a side that isn't in it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Wrong {
    There(usize),
    OfBase(usize),
    OfFirst(usize),
    OfSecond(usize),
    Together([usize; 3]),
}

impl Wrong {
    pub fn at(page: usize, part: usize) -> Self {
        [Self::OfBase, Self::OfFirst, Self::OfSecond, Self::There][page](part)
    }
}

/// The words of a part and its tick. What kind of piece it is doesn't count: a row that became a
/// paragraph is still what somebody took out.
type Key<'t> = (Cow<'t, str>, Option<bool>);

fn key<'t>(part: &Part<'t>) -> Key<'t> {
    (says(part), tick(part.kind))
}

// A phrase can belong to one line even when each word occurs elsewhere.
fn clues(text: &str) -> impl Iterator<Item = u64> {
    words_of(text).map(number_of).chain(runs_of(text))
}

/// The base, the first, the second and the joined text.
const TEXTS: usize = 4;
const BASE: usize = 0;
const FIRST: usize = 1;
const SECOND: usize = 2;
const NOW: usize = 3;

/// The four texts, each part as the number of its key.
struct Four<'s, 't> {
    sides: [&'s Side<'t>; TEXTS],
    parts: [Vec<usize>; TEXTS],
    /// Where each key stands in each text.
    places: Vec<[Vec<usize>; TEXTS]>,
    /// The first part with each key.
    samples: Vec<&'s Part<'t>>,
    numbers: HashMap<Key<'t>, usize>,
}

/// All that is wrong with a joined text. Nothing, if it is right.
pub(super) fn look<'t>(sides: [&Side<'t>; 3], joined: &Joined, now: &Side<'t>) -> Vec<Wrong> {
    let [base, first, second] = sides;
    let four = Four::of([base, first, second, now]);
    let still = Still::of(&four);
    let named = Named::of(&four, joined);
    let known = four.known_by_place(&still, &named);
    let mut wrong = four.miscounted(&still, &named, &known);
    wrong.extend(four.lost_or_doubled(joined, &named));
    wrong.extend(four.out_of_order(&still));
    wrong.extend(four.out_of_place(&still, &named));
    wrong
}

impl<'s, 't> Four<'s, 't> {
    fn of(sides: [&'s Side<'t>; TEXTS]) -> Self {
        let mut numbers: HashMap<Key<'t>, usize> = HashMap::new();
        let mut places: Vec<[Vec<usize>; TEXTS]> = Vec::new();
        let mut samples = Vec::new();
        let mut text = 0;
        let parts = sides.map(|side| {
            let all = side.parts.iter().enumerate();
            let numbered = all.map(|(at, part)| {
                let number = *numbers.entry(key(part)).or_insert(places.len());
                if number == places.len() {
                    places.push(Default::default());
                    samples.push(part);
                }
                places[number][text].push(at);
                number
            });
            let numbered = numbered.collect();
            text += 1;
            numbered
        });
        Four {
            sides,
            parts,
            places,
            samples,
            numbers,
        }
    }

    /// Some part with this key.
    fn part(&self, key: usize) -> &'s Part<'t> {
        self.samples[key]
    }

    /// Nothing is gone, nothing is there too often, nothing is back.
    fn miscounted(&self, still: &Still, named: &Named, known: &[bool]) -> Vec<Wrong> {
        let mut wrong = Vec::new();
        // If one only ticked a box and the other wrote other words into it, the box has both. So
        // the words of the one are there with another tick, and the tick with other words.
        let mut mixed: HashMap<(Cow<str>, bool), usize> = HashMap::new();
        let mut new_ticks = [[0_usize; 2]; 3];
        for (key, at) in self.places.iter().enumerate() {
            let part = self.part(key);
            if let Some(ticked) = tick(part.kind)
                && at[BASE].is_empty()
                && self.other_ticks(key).is_empty()
            {
                // A tick with new words either came from one side or was
                // put together here. A box both wrote is already spoken for.
                let writer = match (at[FIRST].is_empty(), at[SECOND].is_empty()) {
                    (true, true) => Some(0),
                    (false, true) => Some(FIRST),
                    (true, false) => Some(SECOND),
                    (false, false) => None,
                };
                if let Some(writer) = writer {
                    new_ticks[writer][usize::from(ticked)] += at[NOW].len();
                }
            }
            let is_nobodys = at[BASE].len() + at[FIRST].len() + at[SECOND].len() == 0;
            if !is_nobodys {
                continue;
            }
            match tick(part.kind) {
                Some(ticked) if self.is_known(part, ticked) => {
                    *mixed.entry((says(part), !ticked)).or_default() += at[NOW].len();
                }
                _ => wrong.extend(at[NOW].iter().map(|&at| Wrong::There(at))),
            }
        }
        for (key, at) in self.places.iter().enumerate() {
            // Those that are known to stand where they have to don't count.
            let [base, first, second, now] = [BASE, FIRST, SECOND, NOW].map(|text| {
                let open = at[text].iter().filter(|&&at| !known[still.gap(text, at)]);
                open.count()
            });
            let both = (first + second).saturating_sub(base);
            // Both can have written the same at the same spot. Then it is there once.
            let shared = if first > base && second > base && now < both {
                self.shared(key, still).min(first.min(second) - base)
            } else {
                0
            };
            let mut missing = (both - shared).saturating_sub(now);
            missing = missing.saturating_sub(named.first[key] + named.second[key]);
            if missing > 0
                && let Some(ticked) = tick(self.part(key).kind)
            {
                if let Some(count) = mixed.get_mut(&(says(self.part(key)), ticked)) {
                    let used = missing.min(*count);
                    *count -= used;
                    missing -= used;
                }
                if !self.other_ticks(key).is_empty() {
                    // Whoever ticked it can't also have written the new words.
                    // Use each tick once, saving the ones we joined for last.
                    for (writer, extra) in [
                        (SECOND, first.saturating_sub(base + shared)),
                        (FIRST, second.saturating_sub(base + shared)),
                        (0, missing),
                    ] {
                        let left = &mut new_ticks[writer][usize::from(ticked)];
                        let used = missing.min(extra).min(*left);
                        *left -= used;
                        missing -= used;
                    }
                }
            }
            if missing > 0 {
                wrong.extend(at[SECOND].iter().map(|&at| Wrong::OfSecond(at)));
                wrong.extend(at[FIRST].iter().map(|&at| Wrong::OfFirst(at)));
            }
            // What one of them took out or wrote anew is gone. At a place it can still be there.
            let (_, most) = super::places::bounds(base, first, second);
            if base + first + second > 0 && now > most + named.first[key] {
                wrong.extend(at[NOW].iter().map(|&at| Wrong::There(at)));
            }
        }
        wrong
    }

    /// Where each word occurs. Several uses in one point count once.
    fn points(&self) -> HashMap<u64, [Option<usize>; TEXTS]> {
        let mut points = HashMap::new();
        for ((words, _), &key) in &self.numbers {
            let text = match self.part(key).kind {
                PieceKind::Item { .. } => label(words),
                PieceKind::Text => words.as_ref(),
                _ => continue,
            };
            clues(text).for_each(|word| {
                let at = points.entry(word).or_insert([None; TEXTS]);
                for (text, positions) in self.places[key].iter().enumerate() {
                    for &pos in positions {
                        if at[text] != Some(pos) {
                            at[text] = Some(if at[text].is_none() { pos } else { usize::MAX });
                        }
                    }
                }
            });
        }
        points
    }

    /// A word that belongs to one line on each page must survive either
    /// answer. Two separate questions can lose it just as easily as a bad join.
    fn lost_or_doubled(&self, joined: &Joined, named: &Named) -> Vec<Wrong> {
        let boxes = self.samples.iter().any(|p| tick(p.kind).is_some());
        let mut asked = [FIRST, SECOND].map(|i| vec![None; self.parts[i].len()]);
        let mut settled = HashMap::<_, Vec<_>>::new();
        for (n, place) in joined.places.iter().enumerate() {
            for (page, parts) in asked.iter_mut().zip(&place.parts) {
                for &at in parts {
                    page[at] = Some(n);
                }
            }
            if let Some(was) = place.was.as_deref()
                && place.first.is_some()
                && place.second.is_some()
            {
                settled.entry(was).or_default().push(&place.parts);
            }
        }
        let homes = [BASE, FIRST, SECOND].map(|i| {
            let mut heading = None;
            self.parts[i]
                .iter()
                .map(|&key| {
                    if matches!(self.part(key).kind, PieceKind::Heading(_)) {
                        heading = Some(key);
                    }
                    heading
                })
                .collect::<Vec<_>>()
        });
        let mut doubts = HashMap::<_, Vec<_>>::new();
        let mut certain = HashMap::new();
        for (word, [was, a, b, now]) in self.points() {
            let Some(was) = was.filter(|&n| n != usize::MAX) else {
                continue;
            };
            let old = &self.sides[BASE].parts[was];
            let kept = |i: usize, n: usize| {
                self.parts[i][n] == self.parts[BASE][was]
                    || says(old) == says(&self.sides[i].parts[n])
            };
            let wrong = match (a, b) {
                (Some(a), Some(b)) if a != usize::MAX && b != usize::MAX => {
                    let split = asked[0][a] != asked[1][b];
                    let missing = (now.is_none() || split) && (kept(FIRST, a) || kept(SECOND, b));
                    let doubled =
                        now == Some(usize::MAX) && (boxes || named.removed.contains(old.words));
                    if !missing && !doubled && !(split && settled.contains_key(old.words)) {
                        continue;
                    }
                    let places = [was, a, b];
                    // A third, similar point can't explain away two edits of this one.
                    if doubled || split {
                        certain.entry(places).or_insert_with(|| {
                            same_box(old, &self.sides[FIRST].parts[a])
                                && same_box(old, &self.sides[SECOND].parts[b])
                        });
                    }
                    Wrong::Together(places)
                }
                // A deletion in place is fine. A move to another existing
                // list must be shown to the writer who made it.
                (Some(at), None) | (None, Some(at)) if at != usize::MAX && now.is_none() => {
                    let writer = if a.is_some() { FIRST } else { SECOND };
                    let from = homes[BASE][was];
                    let to = homes[writer][at];
                    if !matches!(old.kind, PieceKind::Item { .. })
                        || !kept(writer, at)
                        || asked[writer - 1][at].is_some()
                        || from == to
                        || from.is_some_and(|key| self.places[key][writer].len() != 1)
                        || to.is_some_and(|key| self.places[key][BASE].len() != 1)
                    {
                        continue;
                    }
                    Wrong::at(writer, at)
                }
                _ => continue,
            };
            doubts.entry(was).or_default().push((word, wrong));
        }
        if doubts.is_empty() {
            return Vec::new();
        }

        // If the old point still exists without a word, two new points
        // can use that word independently. Check all its words together.
        let mut parts: Vec<_> = doubts.keys().copied().collect();
        parts.sort_unstable();
        let mut account = |was, part: &Part| {
            let text = says(part);
            let kept: HashSet<_> = clues(label(&text)).collect();
            if let Some(words) = doubts.get_mut(&was) {
                words.retain(|(word, _)| kept.contains(word));
            }
        };
        for (was, now) in super::compare::matching_points(self.sides[BASE], &parts, self.sides[NOW])
        {
            account(was, &self.sides[NOW].parts[now]);
        }
        for was in parts {
            let old = &self.sides[BASE].parts[was];
            for sources in settled.get(old.words).into_iter().flatten() {
                for (parts, side) in sources.iter().zip([FIRST, SECOND]) {
                    if let [at] = parts.as_slice()
                        && let part = &self.sides[side].parts[*at]
                        && matches!(part.kind, PieceKind::Item { .. })
                        && same_box(old, part)
                    {
                        account(was, part);
                    }
                }
            }
        }
        doubts
            .into_values()
            .flatten()
            .map(|(_, wrong)| wrong)
            .chain(
                certain
                    .into_iter()
                    .filter_map(|(at, both)| both.then_some(Wrong::Together(at))),
            )
            .collect()
    }

    /// Boxes with the same words and the other tick in the base.
    fn other_ticks(&self, key: usize) -> &[usize] {
        let part = self.part(key);
        let Some(ticked) = tick(part.kind) else {
            return &[];
        };
        let other = self.numbers.get(&(says(part), Some(!ticked)));
        other.map_or(&[], |&other| &self.places[other][BASE])
    }

    /// Whether somebody wrote a box with these words and another tick.
    fn is_known(&self, part: &Part<'t>, ticked: bool) -> bool {
        let other = self.numbers.get(&(says(part), Some(!ticked)));
        other.is_some_and(|&other| {
            let written = &self.places[other][..NOW];
            written.iter().any(|at| !at.is_empty())
        })
    }

    /// How many of the same words both wrote at the same spot.
    fn shared(&self, key: usize, still: &Still) -> usize {
        let part = self.part(key);
        let says_enough = says_enough(part);
        // Two short boxes ticked at different spots can be two new boxes.
        // Trust the old one if at least one side still has it where it stood.
        if let [was] = self.other_ticks(key) {
            let stayed = |side: usize| {
                self.places[key][side]
                    .iter()
                    .any(|&at| still.gap(side, at) == still.gap(BASE, *was))
            };
            if says_enough || stayed(FIRST) || stayed(SECOND) {
                return usize::MAX;
            }
        }
        if part.kind == PieceKind::Property || part.words.len() >= LONG {
            return usize::MAX;
        }
        // How many of the second one's stand at each spot, seen from before and from behind.
        // Between two still ones where nothing stood before, any spot is as good as another.
        let mut spots: [HashMap<(usize, usize), usize>; 2] = Default::default();
        let spots_of = |text: usize, at: usize| {
            let gap = still.gap(text, at);
            let is_any = says_enough || still.range(BASE, gap).is_empty();
            let [before, behind] = still.around(text, at);
            [before, behind].map(|away| (gap, if is_any { 0 } else { away }))
        };
        let at = &self.places[key];
        for &second in &at[SECOND] {
            for (spots, spot) in spots.iter_mut().zip(spots_of(SECOND, second)) {
                *spots.entry(spot).or_default() += 1;
            }
        }
        let shared = |side: usize| {
            let mut open = spots[side].clone();
            let firsts = at[FIRST].iter();
            firsts
                .filter(|&&first| {
                    let count = open.entry(spots_of(FIRST, first)[side]).or_default();
                    let is_there = *count > 0;
                    *count = count.saturating_sub(1);
                    is_there
                })
                .count()
        };
        shared(0).max(shared(1))
    }

    /// No two stand in an order that neither side had.
    fn out_of_order(&self, still: &Still) -> Vec<Wrong> {
        // Where more was moved than stayed, nobody can say which of them stayed.
        let in_order = still.moved <= still.of[BASE].len();
        let mut wrong = Vec::new();
        for two in still.of[NOW].windows(2) {
            if in_order && two[0] > two[1] {
                wrong.push(Wrong::There(two[1]));
            }
        }
        if !wrong.is_empty() {
            return wrong;
        }
        for at in &self.places {
            // Something new that is there once stands between the same two as where it was
            // written.
            let writer = match [BASE, FIRST, SECOND, NOW].map(|text| at[text].len()) {
                [0, 1, 0, 1] => FIRST,
                [0, 0, 1, 1] => SECOND,
                _ => continue,
            };
            let (was, now) = (at[writer][0], at[NOW][0]);
            let gap = still.gap(writer, was);
            if in_order
                && gap != still.gap(NOW, now)
                && self.hangs_on_still(still, writer, was, gap)
            {
                wrong.push(Wrong::There(now));
            }
        }
        wrong
    }

    /// Whether nothing but new parts stands between this one and the still one before it. If it
    /// hangs on something that the other side moved, it goes along. The same if something that
    /// the other side moved stood where it is now.
    fn hangs_on_still(&self, still: &Still, writer: usize, at: usize, gap: usize) -> bool {
        let other = FIRST + SECOND - writer;
        let from = still.range(writer, gap).start;
        let are_new = self.parts[writer][from..at]
            .iter()
            .all(|&key| self.places[key][BASE].is_empty());
        let stayed = self.parts[BASE][still.range(BASE, gap)].iter().all(|&key| {
            let there = &self.places[key][other];
            !there.is_empty() && there.iter().all(|&at| still.gap(other, at) == gap)
        });
        are_new && stayed
    }

    /// Between which still ones everything is right, part by part: all four texts have as many
    /// there, and each is the one of whoever changed it. Counting could be wrong about them,
    /// since one can take a "yes" out here and write one there.
    fn known_by_place(&self, still: &Still, named: &Named) -> Vec<bool> {
        let is_right = |gap: usize| {
            let ranges = [BASE, FIRST, SECOND, NOW].map(|text| still.range(text, gap));
            // If both made the same rewrite, count it here. Otherwise
            // what they both took out can cancel a new copy elsewhere.
            let words = |i: usize| &self.parts[i][ranges[i].clone()];
            if !words(FIRST).is_empty()
                && words(FIRST) == words(SECOND)
                && words(NOW) == words(FIRST)
            {
                return true;
            }
            let count = ranges[BASE].len();
            let part = |text: usize, i: usize| self.parts[text][ranges[text].start + i];
            ranges.iter().all(|range| range.len() == count)
                && (0..count).all(|i| {
                    let [base, first, second, now] =
                        [BASE, FIRST, SECOND, NOW].map(|text| part(text, i));
                    if first == base {
                        now == second
                    } else if second == base || first == second {
                        now == first
                    } else {
                        now == first && named.second[second] > 0
                    }
                })
        };
        (0..=still.of[BASE].len()).map(is_right).collect()
    }

    /// Where all three have as many parts between two still ones, each stands where it stood. So
    /// two different ones that came in the stead of the same part are a clash.
    fn out_of_place(&self, still: &Still, named: &Named) -> Vec<Wrong> {
        let mut wrong = Vec::new();
        for gap in 0..=still.of[BASE].len() {
            let ranges = [BASE, FIRST, SECOND].map(|text| still.range(text, gap));
            let count = ranges[BASE].len();
            if count == 0 || ranges.iter().any(|range| range.len() != count) {
                continue;
            }
            let at = |text: usize, i: usize| self.parts[text][ranges[text].start + i];
            let is_named = |key: usize| named.first[key] + named.second[key] > 0;
            let (mut clashes, mut unnamed) = (0, Vec::new());
            for i in 0..count {
                let [base, first, second] = [BASE, FIRST, SECOND].map(|text| at(text, i));
                let is_clash = first != base && second != base && first != second;
                // If one of them has it somewhere else, it was moved, and this is something new.
                let is_gone = [FIRST, SECOND]
                    .into_iter()
                    .all(|side| self.places[base][side].len() < self.places[base][BASE].len());
                let are_new = [(FIRST, first), (SECOND, second)]
                    .iter()
                    .all(|&(side, key)| {
                        let at = &self.places[key];
                        at[side].len() > at[BASE].len() && self.other_ticks(key).is_empty()
                    });
                // Both wrote the same here, one of them a little further down.
                let is_shared =
                    [(first, SECOND), (second, FIRST)]
                        .into_iter()
                        .any(|(key, other)| {
                            says_enough(self.part(key))
                                && self.places[key][other]
                                    .iter()
                                    .any(|at| ranges[other].contains(at))
                        });
                if is_clash
                    && !is_shared
                    && is_gone
                    && are_new
                    && !self.is_mixture([base, first, second])
                {
                    // The question already covers this removal. The other
                    // version of the piece may have moved out of this gap.
                    if self.places[base][BASE].len() == 1
                        && named.removed.contains(self.part(base).words)
                    {
                        continue;
                    }
                    clashes += 1;
                    if !is_named(second) {
                        unnamed.push(Wrong::OfSecond(ranges[SECOND].start + i));
                    }
                }
            }
            // If the second one also changed their order, another one of its new parts is named.
            let news = (0..count).filter(|&i| at(SECOND, i) != at(BASE, i));
            if news.filter(|&i| is_named(at(SECOND, i))).count() < clashes {
                wrong.extend(unnamed);
            }
        }
        wrong
    }

    /// Whether one only ticked what the other wrote anew. Then both are in.
    fn is_mixture(&self, keys: [usize; 3]) -> bool {
        let [base, first, second] = keys.map(|key| self.part(key));
        let are_boxes = [base, first, second]
            .iter()
            .all(|part| tick(part.kind).is_some());
        let base = says(base);
        are_boxes && (says(first) == base || says(second) == base || says(first) == says(second))
    }
}

/// The parts that are once in each of the four texts, and in the same order in the first three.
/// Between them, everything else has its place.
struct Still {
    of: [Vec<usize>; TEXTS],
    lens: [usize; TEXTS],
    /// How many others are once in each text, and somebody moved them.
    moved: usize,
}

impl Still {
    fn of(four: &Four) -> Self {
        // A line that crossed a heading cannot tell us where the
        // other lines stayed when the whole section moved too.
        let sections = [BASE, FIRST, SECOND].map(|i| {
            let mut heading = None;
            four.parts[i]
                .iter()
                .map(|&key| {
                    if matches!(four.part(key).kind, super::pieces::PieceKind::Heading(_))
                        && four.places[key][..3].iter().all(|at| at.len() == 1)
                    {
                        heading = Some(key);
                    }
                    heading
                })
                .collect::<Vec<_>>()
        });
        let mut all: Vec<[usize; TEXTS]> = four
            .places
            .iter()
            .filter(|at| at.iter().all(|at| at.len() == 1))
            .filter(|at| {
                [FIRST, SECOND]
                    .iter()
                    .all(|&i| sections[i][at[i][0]] == sections[BASE][at[BASE][0]])
            })
            .map(|at| [at[BASE][0], at[FIRST][0], at[SECOND][0], at[NOW][0]])
            .collect();
        all.sort_unstable();
        let once = all.len();
        for side in [FIRST, SECOND] {
            let pairs: Vec<(usize, usize)> = all.iter().map(|at| at[side]).enumerate().collect();
            let kept = super::compare::in_order(&pairs);
            all = kept.into_iter().map(|(i, _)| all[i]).collect();
        }
        Still {
            moved: once - all.len(),
            of: [BASE, FIRST, SECOND, NOW].map(|text| all.iter().map(|at| at[text]).collect()),
            lens: [BASE, FIRST, SECOND, NOW].map(|text| four.parts[text].len()),
        }
    }

    /// How many still ones stand before a part.
    fn gap(&self, text: usize, at: usize) -> usize {
        self.of[text].partition_point(|&still| still < at)
    }

    /// The parts between two still ones.
    fn range(&self, text: usize, gap: usize) -> std::ops::Range<usize> {
        let from = gap.checked_sub(1).map_or(0, |gap| self.of[text][gap] + 1);
        let to = self.of[text].get(gap).copied().unwrap_or(self.lens[text]);
        from..to.max(from)
    }

    /// How far a part is from the still ones before and behind it.
    fn around(&self, text: usize, at: usize) -> [usize; 2] {
        let range = self.range(text, self.gap(text, at));
        [at - range.start, range.end.saturating_sub(at)]
    }
}

/// How often each key is named in the places, as the first one's and as the second one's.
struct Named<'a> {
    first: Vec<usize>,
    second: Vec<usize>,
    /// The old words where one side took the piece out.
    removed: HashSet<&'a str>,
}

impl<'a> Named<'a> {
    fn of(four: &Four, joined: &'a Joined) -> Self {
        let mut named = Named {
            first: vec![0; four.places.len()],
            second: vec![0; four.places.len()],
            removed: joined
                .places
                .iter()
                .filter(|place| place.first.is_none() != place.second.is_none())
                .filter_map(|place| place.was.as_deref())
                .collect(),
        };
        for place in &joined.places {
            for (parts, (side, counts)) in place
                .parts
                .iter()
                .zip([(FIRST, &mut named.first), (SECOND, &mut named.second)])
            {
                for &at in parts {
                    counts[four.parts[side][at]] += 1;
                }
            }
        }
        named
    }
}
