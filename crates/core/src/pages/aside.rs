//! If one stretch of a page can't be joined, only that stretch isn't.
//!
//! A piece that stands once in all three texts, in the same order, is a post. Between two posts
//! lies a stretch. Where something is wrong, the first one's stretch stays as it is, the second
//! one's lies beside it as one place, and all the rest is joined.

use std::borrow::Cow;
use std::collections::{BTreeSet, HashMap};

use super::check::Wrong;
use super::compare::{Compared, Part, Side, in_order, only_line_end, plain_ends, says, with_ends};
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

    /// Between which stretches something was moved, by one of both. A sentence can have other words
    /// now, and only the comparison knows it. Of a short word that only knows that it went here and
    /// came there.
    fn moves(&self, compared: [&Compared; 2]) -> Vec<BTreeSet<usize>> {
        let mut homes: HashMap<Cow<str>, [Vec<usize>; 3]> = HashMap::new();
        for text in [BASE, FIRST, SECOND] {
            for stretch in 0..=self.posts.len() {
                for part in &self.side(text).parts[self.range(text, stretch)] {
                    homes.entry(says(part)).or_default()[text].push(stretch);
                }
            }
        }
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
        for [base, first, second] in homes.into_values() {
            for side in [first, second] {
                // Both are in order.
                let more_in = |one: &[usize], other: &[usize]| -> BTreeSet<usize> {
                    let here = one.chunk_by(|a, b| a == b).filter(|here| {
                        let from = other.partition_point(|&at| at < here[0]);
                        let to = other.partition_point(|&at| at <= here[0]);
                        here.len() > to - from
                    });
                    here.map(|here| here[0]).collect()
                };
                if base == side {
                    continue;
                }
                let (from, to) = (more_in(&base, &side), more_in(&side, &base));
                if !from.is_empty() && !to.is_empty() {
                    moves.push(&from | &to);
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
        loop {
            let (near, others): (Vec<_>, Vec<_>) = moves
                .into_iter()
                .partition(|all| !all.is_disjoint(&stretches));
            if near.is_empty() {
                return stretches;
            }
            let more = near.into_iter().flatten();
            stretches.extend(more.filter(|&stretch| self.is_changed(stretch)));
            moves = others;
        }
    }

    /// The second text with these stretches as the base has them, and what isn't joined by that.
    pub fn set_aside(
        &self,
        stretches: BTreeSet<usize>,
        compared: [&Compared; 2],
    ) -> (String, Vec<Aside>) {
        let stretches = self.with_moved(stretches, compared);
        let mut text = String::new();
        let mut all = Vec::new();
        for stretch in 0..=self.posts.len() {
            let is_aside = stretches.contains(&stretch);
            let from = if is_aside { BASE } else { SECOND };
            let side = self.side(from);
            for at in self.range(from, stretch) {
                text.push_str(side.gaps[at]);
                text.push_str(side.parts[at].words);
            }
            if let Some(post) = self.posts.get(stretch) {
                text.push_str(side.gaps[post[from]]);
                text.push_str(self.sides.second.parts[post[SECOND]].words);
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
                        was: said(BASE),
                        first,
                        second,
                    },
                });
            }
        }
        let own = self.sides.second.gaps.concat();
        (with_ends(&text, only_line_end(&own)).into_owned(), all)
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
