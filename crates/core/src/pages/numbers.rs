//! Where numbered lists begin.
//!
//! Markdown counts the points of a list by itself, so their numbers aren't compared with their
//! words. But the first number says where the list begins, and that is something that somebody
//! can change. So it is joined here, for each list of the joined text.

use std::collections::{HashMap, HashSet};

use super::compare::{Compared, Origin, Side, number_at, quotes};
use super::join::version;
use super::pieces::PieceKind;

/// A part of the joined text, and which part of the base, the first and the second text it is.
pub(super) struct Point<'a> {
    pub words: &'a str,
    pub kind: PieceKind,
    pub parts: [Option<usize>; 3],
}

/// What has to be done about where a list begins.
#[derive(Default)]
pub(super) struct Beginning {
    /// Parts of the joined text that get other words, and whether those are the second one's.
    pub words: Vec<(usize, String, bool)>,
    /// If somebody has to look: a part of the joined text, and what it is in each of the three.
    pub clash: Option<(usize, [Option<usize>; 3])>,
}

/// For each part that is a point with a number, the first point of its list.
fn firsts<'w>(parts: impl Iterator<Item = (&'w str, PieceKind)>) -> Vec<Option<usize>> {
    // For each depth the list that goes on there: its first point, and what its marks look like.
    let mut open: Vec<Option<(usize, _)>> = Vec::new();
    let all = parts.enumerate().map(|(at, (words, kind))| {
        let PieceKind::Item { depth, .. } = kind else {
            // A row of a table can stand in a point. Then it is indented.
            if !words.starts_with([' ', '\t']) {
                open.clear();
            }
            return None;
        };
        let depth = usize::from(depth);
        open.resize(depth + 1, None);
        let first = number_at(words).map(|digits| {
            let mark = (words[digits.end..].chars().next(), quotes(words));
            match open[depth] {
                Some((first, same)) if same == mark => (first, mark),
                _ => (at, mark),
            }
        });
        open[depth] = first;
        first.map(|(first, _)| first)
    });
    all.collect()
}

impl Side<'_> {
    pub fn list_starts(&self) -> Vec<Option<usize>> {
        firsts(self.parts.iter().map(|part| (part.words, part.kind)))
    }

    /// The number of a point, without zeros in front.
    fn number(&self, at: usize) -> &str {
        let words = self.parts[at].words;
        let digits = number_at(words).map_or("", |digits| &words[digits]);
        digits.trim_start_matches('0')
    }
}

/// If the first point kept its own number, only those before it were taken out.
pub(super) fn changed_start(
    base: &Side,
    side: &Side,
    compared: &Compared,
    points: [Option<usize>; 2],
) -> bool {
    let [Some(start), Some(now)] = points else {
        return false;
    };
    let number = side.number(now);
    let had_it = match compared.origins[now] {
        Origin::Same(was) | Origin::Moved(was) => number == base.number(was),
        Origin::Changed(_) | Origin::New => false,
    };
    number != base.number(start) && !had_it
}

/// The points of each list, by its first one, for each of the three texts.
type Members = [HashMap<usize, Vec<usize>>; 3];

/// The first point of a list that another text has too, by the two texts and the list. Each point
/// of a long list would go through all of it again.
type Known = HashMap<(usize, usize, usize), Option<usize>>;

/// The numbered lists of the three texts.
pub(super) struct Lists<'s, 't> {
    pub sides: [&'s Side<'t>; 3],
    /// `firsts` of each.
    pub firsts: &'s [Vec<Option<usize>>; 3],
    /// What the first and the second one did.
    pub compared: [&'s Compared; 2],
}

impl Lists<'_, '_> {
    /// Which part of the base a part of the first or second text was.
    fn was(&self, text: usize, now: usize) -> Option<usize> {
        let compared = self.compared[text - 1];
        match compared.origins[now] {
            Origin::Same(was) | Origin::Moved(was) => Some(was),
            Origin::Changed(change) => compared.changes[change].was.first().copied(),
            Origin::New => None,
        }
    }

    /// With which points a list of the joined text begins in the base, the first and the second
    /// text, as far as this point of it tells. If the point isn't in one of them, the others of its
    /// list say which list that is.
    fn begins_with(
        &self,
        [base, first, second]: [Option<usize>; 3],
        members: &Members,
        known: &mut Known,
    ) -> Option<[usize; 3]> {
        let all = |text: usize, list: usize| members[text].get(&list).into_iter().flatten();
        let list_in = |text: usize, at: Option<usize>| at.and_then(|at| self.firsts[text][at]);
        let mut base_of = |text: usize, at: Option<usize>| {
            at.and_then(|at| self.was(text, at)).or_else(|| {
                let list = list_in(text, at)?;
                *known
                    .entry((text, 0, list))
                    .or_insert_with(|| all(text, list).find_map(|&now| self.was(text, now)))
            })
        };
        let base = base
            .or_else(|| base_of(1, first))
            .or_else(|| base_of(2, second));
        let base = list_in(0, base)?;
        let mut begin = |text: usize, at: Option<usize>| {
            list_in(text, at).or_else(|| {
                *known.entry((0, text, base)).or_insert_with(|| {
                    all(0, base)
                        .flat_map(|&was| version(self.compared[text - 1], &[was]))
                        .find_map(|now| self.firsts[text][now])
                })
            })
        };
        Some([base, begin(1, first)?, begin(2, second)?])
    }

    /// Which part of each text a point is. The joined text doesn't say all of it: what both changed
    /// in the same way counts as the first one's there.
    fn parts_of(&self, point: &Point) -> [Option<usize>; 3] {
        let [base, first, second] = point.parts;
        let was = |text: usize, now: Option<usize>| now.and_then(|now| self.was(text, now));
        let base = base.or(was(1, first)).or(was(2, second));
        let now = |text: usize| {
            let now = version(self.compared[text - 1], &[base?]);
            now.into_iter()
                .find(|&now| self.firsts[text][now].is_some())
        };
        [base, first.or_else(|| now(1)), second.or_else(|| now(2))]
    }

    /// Where the lists of the joined text begin, if that isn't right yet or has to be asked.
    pub fn beginnings(&self, points: &[Point]) -> Vec<Beginning> {
        let lists = firsts(points.iter().map(|point| (point.words, point.kind)));
        let members = [0, 1, 2].map(|text| {
            let mut members: HashMap<usize, Vec<usize>> = HashMap::new();
            for (at, first) in self.firsts[text].iter().enumerate() {
                if let Some(first) = first {
                    members.entry(*first).or_default().push(at);
                }
            }
            members
        });
        let parts: Vec<_> = points.iter().map(|point| self.parts_of(point)).collect();
        // For each list, the first point that the first and the second one have.
        let mut shared = HashMap::new();
        for (at, part) in parts.iter().enumerate() {
            if let (Some(list), &[was, Some(first), Some(second)]) = (lists[at], part) {
                shared.entry(list).or_insert((at, was, [first, second]));
            }
        }
        let mut known = Known::new();
        let mut done = HashSet::new();
        // The points that lists begin with in the first and second text, as far as they were used.
        let mut spoke = HashSet::new();
        let mut above = 0;
        let mut all = Vec::new();
        for (&point, first) in parts.iter().zip(&lists) {
            let Some(at) = first.filter(|at| !done.contains(at)) else {
                continue;
            };
            let Some([base, first, second]) = self.begins_with(point, &members, &mut known) else {
                continue;
            };
            done.insert(at);
            // If one put words into the middle of a list, two lists come from one of the other.
            // Where that one begins is said about the upper one, or where its first point went. In
            // the other list, the point that it begins with speaks for itself.
            for before in above..at {
                if lists[before].is_some() {
                    let [_, first, second] = parts[before];
                    spoke.extend([(1, first), (2, second)]);
                }
            }
            above = above.max(at);
            let is_said = [(1, Some(first)), (2, Some(second))].map(|begin| !spoke.insert(begin));
            let own = parts[at];
            let said = |text: usize, begin: usize| match is_said {
                [false, false] => [Some(base), Some(begin)],
                _ if is_said[text - 1] => [own[0], own[text]],
                _ => [self.was(text, begin), Some(begin)],
            };
            let (first, second) = (said(1, first), said(2, second));
            let [old, one, two] = self.sides;
            let ours = first[1].map(|at| one.number(at));
            let theirs = second[1].map(|at| two.number(at));
            let is_ours = changed_start(old, one, self.compared[0], first);
            let is_theirs = changed_start(old, two, self.compared[1], second);
            let is_same = ours == theirs;
            if !is_same && !is_ours && !is_theirs {
                continue;
            }
            let is_second = !is_same && !is_ours;
            let Some(number) = (if is_second { theirs } else { ours }) else {
                continue;
            };
            let words = with_number(points, at, points[at].words, number);
            if let Ok(words) = words
                && (is_same || !is_ours || !is_theirs)
            {
                // words_of_first may already have copied the second one's number.
                let words = words.or_else(|| is_second.then(|| points[at].words.to_owned()));
                all.extend(words.map(|words| Beginning {
                    words: vec![(at, words, is_second)],
                    clash: None,
                }));
                continue;
            }
            // Somebody has to look, at the first point of the list that both have. New ones above
            // it stay as they are, with the number that they came with.
            let mut beginning = Beginning::default();
            let is_firsts = own[1].is_some();
            let shared = shared.get(&at).copied();
            let mut number = if is_firsts { ours } else { theirs };
            if let Some((point, was, [first, second])) = shared {
                let same = one.number(first);
                if same != two.number(second) {
                    // At a place, the text has the first one's words.
                    let words = self.sides[1].parts[first].words;
                    let is_top = point == at && is_ours;
                    let anew = ours.filter(|_| is_top);
                    let anew = anew.and_then(|ours| with_number(points, at, words, ours).ok()?);
                    let words = anew.unwrap_or_else(|| words.to_owned());
                    beginning.words.push((point, words, false));
                    beginning.clash = Some((point, [was, Some(first), Some(second)]));
                } else if point == at {
                    // Each began with another point, but gave this one the same number.
                    number = Some(same);
                }
            }
            if beginning.words.iter().all(|(point, ..)| *point != at)
                && let Some(words) = number
                    .and_then(|number| with_number(points, at, points[at].words, number).ok()?)
            {
                beginning.words.push((at, words, !is_firsts));
            }
            all.push(beginning);
        }
        all
    }
}

/// These words for a point with another number, if it has another one. An error if what belongs to
/// the point would have to stand further in then: "10." is wider than "1."
fn with_number(
    points: &[Point],
    at: usize,
    words: &str,
    number: &str,
) -> Result<Option<String>, ()> {
    let Some(digits) = number_at(words) else {
        return Ok(None);
    };
    let old = &words[digits.clone()];
    if old.trim_start_matches('0') == number {
        return Ok(None);
    }
    let number = if number.is_empty() { "0" } else { number };
    let is_below = |next: &Point| next.words.starts_with([' ', '\t']);
    let has_more = words.contains(['\n', '\r']) || points.get(at + 1).is_some_and(is_below);
    if old.len() != number.len() && has_more {
        return Err(());
    }
    let mut words = words.to_owned();
    words.replace_range(digits, number);
    Ok(Some(words))
}
