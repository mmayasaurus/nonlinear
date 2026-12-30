//! If one stretch of a page can't be joined, only that stretch isn't.
//!
//! A piece that stands once in all three texts, in the same order, is a post. Between two posts
//! lies a stretch. Where something is wrong, the first one's stretch stays as it is, the second
//! one's lies beside it as one place, and all the rest is joined.

use std::collections::{BTreeSet, HashMap};

use super::check::Wrong;
use super::compare::{Compared, Part, Side, in_order, plain_ends};
use super::draft::spoken;
use super::join::{Joined, Place, Sides, numbers_of, version};
use super::pieces::{PieceKind, pieces};
use super::words::words_of;

/// Which pieces can be posts. The fewer, the longer the stretches.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Posts {
    /// All that have a word.
    Any,
    Headings,
}

const BASE: usize = 0;
const FIRST: usize = 1;
const SECOND: usize = 2;

/// The posts of three texts, and with that their stretches: one before each, and one behind them
/// all.
pub(super) struct Stretches<'s, 't> {
    sides: &'s Sides<'t>,
    /// Where each post stands in each text.
    posts: Vec<[usize; 3]>,
}

/// A stretch of the second text that isn't joined.
pub(super) struct Aside {
    /// The words of the post before it.
    behind: Option<String>,
    is_in_first: bool,
    place: Place,
}

impl<'s, 't> Stretches<'s, 't> {
    pub fn of(sides: &'s Sides<'t>, which: Posts) -> Self {
        let mut found: HashMap<u32, [Vec<usize>; 3]> = HashMap::new();
        for (text, keys) in sides.keys.iter().enumerate() {
            for (at, &key) in keys.iter().enumerate() {
                found.entry(key).or_default()[text].push(at);
            }
        }
        let is_post = |part: &Part| {
            let is_heading = matches!(part.kind, PieceKind::Heading(_));
            words_of(part.words).next().is_some()
                && match which {
                    Posts::Any => true,
                    Posts::Headings => is_heading,
                }
        };
        let once = found.into_values().filter_map(|at| match at {
            [base, first, second] if [&base, &first, &second].iter().all(|at| at.len() == 1) => {
                Some([base[0], first[0], second[0]])
            }
            _ => None,
        });
        let mut posts: Vec<_> = once
            .filter(|at| is_post(&sides.base.parts[at[BASE]]))
            .collect();
        posts.sort_unstable();
        for text in [FIRST, SECOND] {
            let pairs: Vec<_> = posts.iter().map(|at| at[text]).enumerate().collect();
            posts = in_order(&pairs).iter().map(|&(i, _)| posts[i]).collect();
        }
        Stretches { sides, posts }
    }

    fn side(&self, text: usize) -> &'s Side<'t> {
        [&self.sides.base, &self.sides.first, &self.sides.second][text]
    }

    /// The parts of a stretch.
    fn range(&self, text: usize, stretch: usize) -> std::ops::Range<usize> {
        let from = stretch
            .checked_sub(1)
            .map_or(0, |i| self.posts[i][text] + 1);
        let to = self.posts.get(stretch).map(|at| at[text]);
        from..to.unwrap_or(self.side(text).parts.len())
    }

    fn is_changed(&self, stretch: usize) -> bool {
        let keys = |text: usize| &self.sides.keys[text][self.range(text, stretch)];
        keys(BASE) != keys(SECOND)
    }

    /// The stretches where these are, as far as the second one changed something there.
    pub fn around(&self, wrong: &[Wrong], now: &Side) -> BTreeSet<usize> {
        let mut names: HashMap<&str, usize> = HashMap::new();
        for (i, post) in self.posts.iter().enumerate() {
            names.insert(self.sides.first.parts[post[FIRST]].words, i + 1);
        }
        let of = |wrong: &Wrong| match *wrong {
            Wrong::OfFirst(at) => self.stretch_of(FIRST, at),
            Wrong::OfSecond(at) => self.stretch_of(SECOND, at),
            Wrong::There(at) => {
                let before = now.parts.iter().take(at + 1).rev();
                let mut posts = before.filter_map(|part| names.get(part.words));
                posts.next().copied().unwrap_or(0)
            }
        };
        let all = wrong.iter().map(of);
        all.filter(|&stretch| self.is_changed(stretch)).collect()
    }

    /// The stretch in which a part stands. A post counts to the one behind it.
    fn stretch_of(&self, text: usize, at: usize) -> usize {
        self.posts.partition_point(|post| post[text] <= at)
    }

    /// Between which stretches something was moved, by one of both. It can have other words now.
    fn moves(&self, compared: [&Compared; 2]) -> Vec<BTreeSet<usize>> {
        let mut moves = Vec::new();
        for (text, compared) in [FIRST, SECOND].into_iter().zip(compared) {
            for was in 0..compared.fates.len() {
                let home = self.stretch_of(BASE, was);
                let now = version(compared, &[was]);
                let all = now.into_iter().map(|now| self.stretch_of(text, now));
                let mut all: BTreeSet<usize> = all.collect();
                if all.iter().any(|&other| other != home) {
                    all.insert(home);
                    moves.push(all);
                }
            }
        }
        moves
    }

    /// These stretches, and those that something was moved to from there, or from there to here.
    /// With only one of them set aside, it would be there twice, or not at all.
    fn with_moved(
        &self,
        mut stretches: BTreeSet<usize>,
        compared: [&Compared; 2],
    ) -> BTreeSet<usize> {
        let mut moves = self.moves(compared);
        let mut by_stretch = vec![Vec::new(); self.posts.len() + 1];
        for (i, all) in moves.iter().enumerate() {
            for &stretch in all {
                by_stretch[stretch].push(i);
            }
        }
        // A chain can run the length of the page. Take each stretch and each move only once.
        let mut left: Vec<_> = stretches.iter().copied().collect();
        while let Some(stretch) = left.pop() {
            let here = std::mem::take(&mut by_stretch[stretch]);
            if here.is_empty() || !self.is_changed(stretch) {
                continue;
            }
            stretches.insert(stretch);
            for i in here {
                left.extend(std::mem::take(&mut moves[i]));
            }
        }
        stretches
    }

    /// The second text with these stretches as the base has them, and what isn't joined by that.
    pub fn set_aside(
        &self,
        stretches: BTreeSet<usize>,
        compared: [&Compared; 2],
    ) -> Option<super::join::Without> {
        if stretches.is_empty() {
            return None;
        }
        let stretches = self.with_moved(stretches, compared);
        let mut text = String::new();
        let mut all = Vec::new();
        let mut written = Vec::new();
        for stretch in 0..=self.posts.len() {
            let is_aside = stretches.contains(&stretch);
            let from = if is_aside { BASE } else { SECOND };
            let side = self.side(from);
            for at in self.range(from, stretch) {
                text.push_str(side.gaps[at]);
                text.push_str(side.parts[at].words);
                written.push((from, &side.parts[at]));
            }
            if let Some(post) = self.posts.get(stretch) {
                text.push_str(side.gaps[post[from]]);
                let part = &self.sides.second.parts[post[SECOND]];
                text.push_str(part.words);
                written.push((SECOND, part));
            } else {
                text.push_str(side.gaps.last().copied().unwrap_or_default());
            }
            if is_aside {
                let said = |text: usize| {
                    let parts: Vec<usize> = self.range(text, stretch).collect();
                    spoken(self.side(text), &parts)
                };
                let (first, second) = (said(FIRST), said(SECOND));
                // Both made the same of it.
                if first.as_deref().map(plain_ends) == second.as_deref().map(plain_ends) {
                    continue;
                }
                let before = stretch.checked_sub(1).map(|i| self.posts[i][FIRST]);
                all.push(Aside {
                    behind: before
                        .map(|at| plain_ends(self.sides.first.parts[at].words).into_owned()),
                    is_in_first: first.is_some(),
                    place: Place {
                        piece: None,
                        parts: [FIRST, SECOND].map(|i| {
                            self.range(i, stretch)
                                .map(|at| self.side(i).parts[at].original)
                                .collect()
                        }),
                        was: said(BASE),
                        first,
                        second,
                    },
                });
            }
        }
        // A different list number can pull the next paragraph into the point.
        // Then the part numbers below it would name the wrong lines.
        let again = Side::of(&text);
        if again.parts.len() != written.len() {
            return None;
        }
        let mut original = Vec::new();
        for ((from, part), read) in written.into_iter().zip(&again.parts) {
            if part.words != read.words || !super::compare::same_kind(part, read) {
                return None;
            }
            original.push((from == SECOND).then_some(part.original));
        }
        Some((text, all, original))
    }
}

/// Names what isn't joined, each where it stands.
pub(super) fn name(joined: &mut Joined, all: Vec<Aside>) {
    let cut = pieces(&joined.text);
    let side = Side::from_pieces(&joined.text, &cut);
    let numbers = numbers_of(&cut);
    for aside in all {
        let mut place = aside.place;
        if aside.is_in_first {
            let at = aside.behind.map(|words| {
                let mut parts = side.parts.iter();
                parts.position(|part| plain_ends(part.words) == words)
            });
            let first = match at {
                None => Some(0),
                Some(before) => before.map(|before| before + 1),
            };
            place.piece = first.and_then(|at| numbers.get(at).copied());
        }
        joined.places.push(place);
    }
    let number = |place: &Place| place.piece.unwrap_or(u32::MAX);
    joined.places.sort_by_key(number);
}

/// Keep the first version between the nearest safe cuts on all four pages.
pub(super) fn ask_about(
    pages: [&Side; 4],
    joined: &Joined,
    spans: &[std::ops::Range<usize>; 4],
    sources: &mut super::law::Sources,
    in_list: bool,
) -> Option<Joined> {
    let now = pages[3];
    let mut disputed = vec![false; pages[FIRST].parts.len()];
    for question in &joined.places {
        for &at in &question.parts[0] {
            disputed[at] = true;
        }
    }
    // A cut is safe when no line crosses it in any of the three
    // originals. Even a repeated or edited line can bound a question.
    let mut start = [0; 4];
    let mut end = pages.map(|page| page.parts.len());
    let mut next = end;
    let mut after = vec![end; sources.rows.len()];
    for (n, row) in sources.rows.iter().enumerate().rev() {
        after[n] = next;
        for (i, &at) in row.iter().enumerate() {
            if let Some(at) = at {
                next[i] = next[i].min(at);
            }
        }
    }
    let mut before = [0; 4];
    for (n, row) in sources.rows.iter().enumerate() {
        // At an addition only one page may have a number. On the
        // others the cut lies between the preceding and following rows.
        let earlier = before;
        let mut left = after[n];
        left[3] = n;
        before[3] = n + 1;
        for (i, &at) in row.iter().enumerate() {
            if let Some(at) = at {
                left[i] = left[i].min(at);
                before[i] = before[i].max(at + 1);
            }
        }
        // A new point can be part of the same rewrite as its neighbours.
        let item = matches!(now.parts[n].kind, PieceKind::Item { .. });
        if item && !in_list
            || row[FIRST].is_some_and(|a| disputed.get(a) != Some(&false))
            || (item || row[BASE].is_some()) && row.contains(&None)
            // A missing number can also mean two paragraphs became
            // one. An addition stands in an empty gap on the other page.
            || (0..3).any(|i| earlier[i] > left[i] || before[i] > after[n][i]
                || row[i].is_none() && before[i] != after[n][i])
        {
            continue;
        }
        if before.iter().zip(spans).all(|(&i, span)| i <= span.start) {
            start = before;
        } else if left.iter().zip(spans).all(|(&i, span)| i >= span.end) {
            end = left;
            break;
        }
    }
    let said = |i: usize| spoken(pages[i], &(start[i]..end[i]).collect::<Vec<_>>());
    let (first, second) = (said(FIRST), said(SECOND));
    if first.as_deref().map(plain_ends) == second.as_deref().map(plain_ends) {
        return None;
    }
    let mut text = String::new();
    for (page, range, gap) in [
        (now, 0..start[3], now.gaps[0]),
        (pages[FIRST], start[FIRST]..end[FIRST], now.gaps[start[3]]),
        (now, end[3]..now.parts.len(), now.gaps[end[3]]),
    ] {
        for i in range.clone() {
            text.push_str(if i == range.start { gap } else { page.gaps[i] });
            text.push_str(page.parts[i].words);
        }
    }
    text.push_str(now.gaps.last()?);
    let numbers = numbers_of(&pieces(&text));
    let inserted = end[FIRST] - start[FIRST];
    if numbers.len() != start[3] + inserted + now.parts.len() - end[3] {
        return None;
    }
    // Piece numbers include the gaps, which can have changed too.
    let remap = |piece: u32| {
        let i = now.parts.binary_search_by_key(&piece, |p| p.piece).ok()?;
        if i < start[3] {
            Some(numbers[i])
        } else if i >= end[3] {
            Some(numbers[start[3] + inserted + (i - end[3])])
        } else {
            None
        }
    };
    let mut places = Vec::new();
    for place in &joined.places {
        // A smaller question must lie entirely inside or entirely outside.
        let mut inside = None;
        for (parts, i) in place.parts.iter().zip([FIRST, SECOND]) {
            for at in parts {
                let here = (start[i]..end[i]).contains(at);
                if inside.replace(here).is_some_and(|other| other != here) {
                    return None;
                }
            }
        }
        if inside != Some(true) {
            let mut kept = place.clone();
            if let Some(piece) = place.piece {
                kept.piece = Some(remap(piece)?);
            }
            places.push(kept);
        }
    }
    places.push(Place {
        parts: [FIRST, SECOND].map(|i| (start[i]..end[i]).collect()),
        piece: first.as_ref().and_then(|_| numbers.get(start[3]).copied()),
        was: said(BASE),
        first,
        second,
    });
    // Only these rows were replaced. Keep their original numbers for
    // the same checks on the repaired text.
    let mut rows: Vec<_> = (start[FIRST]..end[FIRST])
        .map(|a| [None, Some(a), None])
        .collect();
    for (was, &[a, b]) in sources.old.iter().enumerate() {
        if let Some(a) = a
            && (start[FIRST]..end[FIRST]).contains(&a)
        {
            rows[a - start[FIRST]] = [Some(was), Some(a), b];
        }
    }
    sources.rows.splice(start[3]..end[3], rows);
    places.sort_by_key(|p| p.piece.unwrap_or(u32::MAX));
    Some(Joined {
        text,
        places,
        second: joined.second.iter().copied().filter_map(remap).collect(),
    })
}
