//! If one stretch of a page can't be joined, only that stretch isn't.
//!
//! A piece that stands once in all three texts, in the same order, is a post. Between two posts
//! lies a stretch. Where something is wrong, the first one's stretch stays as it is, the second
//! one's lies beside it as one place, and all the rest is joined.

use std::collections::{BTreeSet, HashMap, HashSet};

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

    /// The final check has no record of moves. Keep everything outside
    /// the nearest posts that enclose the passages or disputed points on
    /// all four pages. Inside, show the first version and ask about both.
    pub fn ask_about(
        &self,
        now: &Side,
        joined: &Joined,
        words: &HashSet<String>,
        doubled: Option<[std::ops::Range<usize>; 4]>,
    ) -> Option<Joined> {
        let pages = [self.side(BASE), self.side(FIRST), self.side(SECOND), now];
        // A point with the same words under another heading needn't
        // widen the question if all four pages agree on it there.
        let mut copies = HashMap::new();
        for (i, page) in pages.iter().enumerate() {
            let mut title = None;
            for part in &page.parts {
                if matches!(part.kind, PieceKind::Heading(_)) {
                    title = Some(part.words);
                } else if matches!(part.kind, PieceKind::Item { .. })
                    && words.contains(&super::places::words(part))
                {
                    copies.entry((title, part.words)).or_insert([0; 4])[i] += 1;
                }
            }
        }
        copies.retain(|_, n| n.iter().any(|&count| count != n[0]));
        let titles: HashSet<_> = copies.keys().map(|(title, _)| title).collect();
        let mut spans = pages.map(|page| {
            let mut heading = None;
            let mut title = None;
            let mut span = page.parts.len()..0;
            for (at, part) in page.parts.iter().enumerate() {
                if matches!(part.kind, PieceKind::Heading(_)) {
                    title = Some(part.words);
                    heading = (titles.len() > 1).then_some(at);
                } else if copies.contains_key(&(title, part.words)) {
                    span.start = span.start.min(heading.unwrap_or(at));
                    span.end = at + 1;
                }
            }
            span
        });
        if let Some(doubled) = doubled {
            for (span, passage) in spans.iter_mut().zip(doubled) {
                span.start = span.start.min(passage.start);
                span.end = span.end.max(passage.end);
            }
        }
        let mut once = HashMap::new();
        for (at, part) in now.parts.iter().enumerate() {
            once.entry(plain_ends(part.words))
                .and_modify(|one| *one = None)
                .or_insert(Some(at));
        }
        let pairs: Vec<_> = self
            .posts
            .iter()
            .enumerate()
            .filter_map(|(i, post)| {
                let name = plain_ends(pages[BASE].parts[post[BASE]].words);
                Some((i, (*once.get(&name)?)?))
            })
            .collect();
        let posts: Vec<_> = in_order(&pairs)
            .iter()
            .map(|&(i, at)| {
                let [b, a, c] = self.posts[i];
                [b, a, c, at]
            })
            .collect();
        // A move can cross what looked like a safe cut. A word that
        // occurs once on each side must stay on the same side of the
        // cut, even in a paragraph whose other words have changed.
        let mut locations = HashMap::new();
        for (i, page) in pages.iter().enumerate() {
            for (at, part) in page.parts.iter().enumerate() {
                for word in words_of(part.words) {
                    let line = &mut locations.entry(word).or_insert([None; 4])[i];
                    *line = Some(if line.is_some() { usize::MAX } else { at });
                }
            }
        }
        let mut crossed = vec![0; posts.len() + 1];
        for line in locations.values() {
            let stops = line.iter().enumerate().filter_map(|(i, &at)| {
                let at = at.filter(|&pos| pos != usize::MAX)?;
                Some(posts.partition_point(|post| post[i] <= at))
            });
            if let Some(from) = stops.clone().min()
                && let Some(to) = stops.max()
            {
                crossed[from] = crossed[from].max(to);
            }
        }
        let mut start = [0; 4];
        let mut end = pages.map(|page| page.parts.len());
        let mut until = 0;
        for (i, post) in posts.into_iter().enumerate() {
            until = until.max(crossed[i]);
            if i < until {
                continue;
            }
            if post.iter().zip(&spans).all(|(&i, span)| i < span.start) {
                start = post.map(|i| i + 1);
            } else if post.iter().zip(&spans).all(|(&i, span)| i >= span.end) {
                end = post;
                break;
            }
        }
        if start[3] > end[3] {
            return None;
        }
        // A change just before the list can belong to the other writer.
        // Leave it alone if the page already has that change.
        if (0..4).all(|i| {
            start[i] + 1 < end[i]
                && start[i] < spans[i].start
                && pages[i].parts[start[i]].kind == PieceKind::Text
                && matches!(pages[i].parts[start[i] + 1].kind, PieceKind::Item { .. })
        }) {
            let [base, first, second, now] =
                std::array::from_fn(|i| pages[i].parts[start[i]].words);
            let moved = locations.values().any(|line| {
                let mut before = line.iter().enumerate().filter_map(|(i, &at)| {
                    at.filter(|&pos| pos != usize::MAX)
                        .map(|pos| pos <= start[i])
                });
                before.next().is_some_and(|one| before.any(|b| b != one))
            });
            if !moved && (base == first && second == now || base == second && first == now) {
                start = start.map(|at| at + 1);
            }
        }
        let said = |i: usize| spoken(pages[i], &(start[i]..end[i]).collect::<Vec<_>>());
        let (first, second) = (said(FIRST), said(SECOND));
        if first.as_deref().map(plain_ends) == second.as_deref().map(plain_ends) {
            return None;
        }
        let mut text = String::new();
        for (page, range) in [
            (now, 0..start[3]),
            (pages[FIRST], start[FIRST]..end[FIRST]),
            (now, end[3]..now.parts.len()),
        ] {
            for i in range {
                text.push_str(page.gaps[i]);
                text.push_str(page.parts[i].words);
            }
        }
        text.push_str(now.gaps.last()?);
        let old = numbers_of(&pieces(&joined.text));
        let numbers = numbers_of(&pieces(&text));
        let inserted = end[FIRST] - start[FIRST];
        if numbers.len() != start[3] + inserted + old.len() - end[3] {
            return None;
        }
        // Piece numbers include the gaps, which can have changed too.
        let remap = |piece: u32| {
            let i = old.binary_search(&piece).ok()?;
            if i < start[3] {
                Some(numbers[i])
            } else if i >= end[3] {
                Some(numbers[start[3] + inserted + (i - end[3])])
            } else {
                None
            }
        };
        // Index the lines once. Two questions may quote the same old
        // line when a list was split in two. Each smaller question
        // may extend past its first piece, even across the cut.
        let lines = [&first, &second].map(|text| {
            let mut lines = HashMap::<_, Vec<_>>::new();
            if let Some(text) = text {
                for (at, line) in text.split(['\r', '\n']).enumerate() {
                    if !line.is_empty() {
                        lines.entry(line).or_default().push(at);
                    }
                }
            }
            lines
        });
        // With no piece to locate it, only swallow a question if its
        // entire second part occurs exclusively inside this stretch.
        let mut inside = HashMap::new();
        for part in &pages[SECOND].parts[start[SECOND]..end[SECOND]] {
            *inside.entry(part.words).or_insert(0usize) += 1;
        }
        for part in pages[SECOND].parts[..start[SECOND]]
            .iter()
            .chain(&pages[SECOND].parts[end[SECOND]..])
        {
            inside.remove(part.words);
        }
        let mut places = Vec::new();
        for place in &joined.places {
            if let Some(piece) = place.piece {
                if let Some(at) = remap(piece) {
                    let mut kept = place.clone();
                    kept.piece = Some(at);
                    places.push(kept);
                    continue;
                }
            } else if !place
                .second
                .as_deref()
                .is_some_and(|text| inside.contains_key(text))
            {
                places.push(place.clone());
                continue;
            }
            if let Some(text) = &place.second
                && let Some(count) = inside.get_mut(text.as_str())
            {
                *count = count.checked_sub(1)?;
            }
            for (side, before) in lines.iter().zip([&place.first, &place.second]) {
                let Some(before) = before else { continue };
                let mut from = 0;
                for line in before.split(['\r', '\n']).filter(|line| !line.is_empty()) {
                    let at = side.get(line)?;
                    from = at.get(at.partition_point(|&i| i < from))? + 1;
                }
            }
        }
        places.push(Place {
            piece: first.as_ref().and_then(|_| numbers.get(start[3]).copied()),
            was: said(BASE),
            first,
            second,
        });
        places.sort_by_key(|p| p.piece.unwrap_or(u32::MAX));
        Some(Joined {
            text,
            places,
            second: joined.second.iter().copied().filter_map(remap).collect(),
        })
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
        (text, all)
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
