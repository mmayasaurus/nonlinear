//! Two texts that come from one, joined piece by piece.
//!
//! The first text is what the page has afterwards, and what the second one did is done to it.
//! Where both did something to the same piece, the first one's words stay and both are named.
//! At the end the result is cut into pieces again and looked at (`check`). If something isn't in
//! it, or is in it twice, or has become something else, what the second one did there isn't done
//! but named. Here it is decided what happens with each change; `draft` writes the text.

use std::borrow::Cow;
use std::collections::{BTreeSet, HashMap, HashSet};

use super::aside::{self, Aside, Posts, Stretches};
use super::check::{self, Wrong};
use super::compare::{
    Change, Compared, Fate, Names, Origin, Part, Side, compare, only_line_end, same_box, says,
    says_enough, tick, tick_at, with_ends,
};
use super::pieces::{PieceKind, pieces};
use super::{numbers, places};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Joined {
    pub text: String,
    /// Where both changed the same. `text` has the first one's words there.
    pub places: Vec<Place>,
    /// These numbers in `pieces` mark what the second one wrote or moved, except where both
    /// did the same.
    pub second: Vec<u32>,
}

/// What stood there before and what each made of it. `None`: nothing, or taken out.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Place {
    /// The first piece of `Joined::text` that this is about. `None` if the first one took it
    /// out, or if only the second one wrote something here.
    pub piece: Option<u32>,
    /// The parts quoted from each page. Their meaning can depend on what came before.
    pub(super) parts: [Vec<usize>; 2],
    pub was: Option<String>,
    pub first: Option<String>,
    pub second: Option<String>,
}

/// Joins `first` and `second`, which both come from `base`. At a place, `text` has the first
/// one's words. The page keeps the line ends that it has: a program that writes others didn't
/// change every line.
pub fn join(base: &str, first: &str, second: &str) -> Joined {
    let joined = proposal(base, first, second);
    checked(base, first, second, joined)
}

pub(super) fn checked(base: &str, first: &str, second: &str, mut joined: Joined) -> Joined {
    // A verbatim copy of the only change already has that writer's
    // headings and order. Check the text itself before taking this shortcut.
    if (second == base || first == second) && joined.text == first
        || first == base && joined.text == with_ends(second, only_line_end(first))
    {
        return joined;
    }
    // Look at the original pages, even if the join reordered whole lists
    // or set something aside. Never retry a move that fails this check.
    let sides = Sides::of(cut_all([base, first, second]));
    let now = Side::of(&joined.text);
    let inspect = |now: &Side, questions: &mut Vec<Place>| {
        let pages = [&sides.base, &sides.first, &sides.second, now];
        let mut order = Vec::new();
        let (wrong, mut spans) = places::inspect(pages, questions, &mut order);
        let prior = questions.len();
        for &[row, _] in &order {
            // The line itself can read alike. Show where each writer had it.
            let parts = row.map(|at| (at.saturating_sub(1)..=at).collect::<Vec<_>>());
            let [was, first, second] = [0, 1, 2].map(|i| super::draft::spoken(pages[i], &parts[i]));
            if first == second {
                // Identical words at the line need both ends of the
                // reversal in one question. Keep the edits outside it.
                questions.truncate(prior);
                let spans = spans.get_or_insert_with(|| pages.map(|p| p.parts.len()..0));
                for pair in order.iter().flatten() {
                    for (span, &at) in spans.iter_mut().zip(pair) {
                        span.start = span.start.min(at);
                        span.end = span.end.max(at + 1);
                    }
                }
                break;
            }
            questions.push(Place {
                piece: Some(now.parts[row[3]].piece),
                parts: [parts[1].clone(), parts[2].clone()],
                was,
                first,
                second,
            });
        }
        (wrong, spans.or_else(|| places::doubled(pages)))
    };
    let (wrong, spans) = inspect(&now, &mut joined.places);
    if wrong.is_empty() && spans.is_none() {
        return joined;
    }
    let stretches = Stretches::of(&sides, Posts::Any);
    if let Some(mut asked) = stretches.ask_about(&now, &joined, &wrong, spans) {
        let page = Side::of(&asked.text);
        let (wrong, spans) = inspect(&page, &mut asked.places);
        if spans.is_none()
            && wrong.is_empty()
            && check::look([&sides.base, &sides.first, &sides.second], &asked, &page).is_empty()
        {
            return asked;
        }
    }
    whole(base, first, second)
}

/// What the join would save before the independent checks of the four pages.
pub(super) fn proposal(base: &str, first: &str, second: &str) -> Joined {
    join_if(base, first, second, |sides, joined, now| {
        check::look(sides, joined, now)
    })
}

/// How often it tries again with one thing less of the second one's.
const TRIES: usize = 24;

/// What `join` does, with a check of the caller's.
pub(super) fn join_if(
    base: &str,
    first: &str,
    second: &str,
    check: impl Fn([&Side; 3], &Joined, &Side) -> Vec<Wrong>,
) -> Joined {
    // If a stretch can't be joined, only that one isn't. The longer they are, the surer it is.
    'retry: for posts in [Posts::Any, Posts::Headings] {
        let (rest, all_aside, original) = match try_to_join([base, first, second], posts, &check) {
            Ok(joined) => return joined,
            Err(Some(without)) => without,
            Err(None) => continue,
        };
        if let Ok(mut joined) = try_to_join([base, first, &rest], posts, &check) {
            // Parts put back from the base have no place on the second page.
            for place in &mut joined.places {
                for at in &mut place.parts[1] {
                    let Some(&Some(source)) = original.get(*at) else {
                        continue 'retry;
                    };
                    *at = source;
                }
            }
            aside::name(&mut joined, all_aside);
            let [base, first, second] = &cut_all([base, first, second]);
            let now = Side::of(&joined.text);
            if check([base, first, second], &joined, &now).is_empty() {
                return joined;
            }
        }
    }
    whole(base, first, second)
}

/// The second text without what can't be joined, and that.
pub(super) type Without = (String, Vec<Aside>, Vec<Option<usize>>);

/// If something stays wrong, gives back what to try instead, if there is something.
fn try_to_join(
    texts: [&str; 3],
    posts: Posts,
    check: &impl Fn([&Side; 3], &Joined, &Side) -> Vec<Wrong>,
) -> Result<Joined, Option<Without>> {
    let [base, first, second] = texts;
    if second == base || first == second {
        return Ok(Joined {
            text: first.to_owned(),
            places: Vec::new(),
            second: Vec::new(),
        });
    }
    let mut sides = Sides::of(cut_all(texts));
    if first == base {
        return Ok(only_second(
            &sides,
            &with_ends(second, only_line_end(first)),
        ));
    }
    sides.order_lists();
    let work = Work::new(&sides, [first, base, second]);
    let mut left_out = BTreeSet::new();
    // Where something was wrong at first. What comes later comes from leaving things out.
    let mut without = None;
    for _ in 0..TRIES {
        let draft = work.draft(&left_out);
        let cut = pieces(&draft.text);
        let again = Side::from_pieces(&draft.text, &cut);
        let first_wrong = draft.first_wrong(&again);
        let mut found: Vec<Wrong> = first_wrong.map(Wrong::There).into_iter().collect();
        let mut wrong: Vec<Deed> = match first_wrong {
            Some(wrong) => draft.nearest_deed(wrong, posts).into_iter().collect(),
            None => work.said_twice(&draft, &left_out, texts),
        };
        if wrong.is_empty() && first_wrong.is_none() {
            let mut made = draft.finish(&cut);
            found = check([&sides.base, &sides.first, &sides.second], &made, &again);
            if found.is_empty() {
                for place in &mut made.places {
                    for (parts, side) in place.parts.iter_mut().zip([&sides.first, &sides.second]) {
                        for at in parts {
                            *at = side.parts[*at].original;
                        }
                    }
                }
                return Ok(made);
            }
            let deeds = found.iter().filter_map(|wrong| match *wrong {
                Wrong::There(at) => draft.nearest_deed(at, posts),
                Wrong::OfFirst(part) => draft.deed_at(part),
                Wrong::OfSecond(part) => work.deed_of(part),
            });
            wrong = deeds.collect();
        }
        // Skipping a move leaves the old words in place, with nothing
        // to show where they went. Ask about the two stretches together.
        let count = found.len();
        for &deed in &wrong {
            if let Deed::Part(now) = deed
                && matches!(work.by_second.origins[now], Origin::Moved(_))
            {
                found.push(Wrong::OfSecond(now));
            }
        }
        let moved = found.len() != count;
        if moved || without.is_none() && !found.is_empty() {
            let stretches = Stretches::of(&sides, posts);
            let here = stretches.around(&found, &again);
            let compared = [&work.by_first, &work.by_second];
            without = Some(stretches.set_aside(here, compared));
        }
        if moved {
            break;
        }
        let before = left_out.len();
        left_out.extend(wrong);
        if left_out.len() == before {
            break;
        }
    }
    Err(without.flatten())
}

/// Nothing is joined: the first text stays, and the second one lies beside it, all of it.
fn whole(base: &str, first: &str, second: &str) -> Joined {
    let some = |text: &str| (!text.is_empty()).then(|| text.to_owned());
    let pages = [first, second].map(Side::of);
    Joined {
        text: first.to_owned(),
        places: vec![Place {
            piece: pages[0].parts.first().map(|p| p.piece),
            parts: pages.map(|page| (0..page.parts.len()).collect()),
            was: some(base),
            first: some(first),
            second: some(second),
        }],
        second: Vec::new(),
    }
}

/// Above this many bytes in all three texts, more than one thread works on them.
const BIG: usize = 64 * 1024;

fn cut_all(texts: [&str; 3]) -> [Side<'_>; 3] {
    let is_big = texts.iter().map(|text| text.len()).sum::<usize>() > BIG;
    let [base, first, second] = texts;
    let ((base, first), second) = side_by_side(
        is_big,
        || side_by_side(is_big, || Side::of(base), || Side::of(first)),
        || Side::of(second),
    );
    [base, first, second]
}

/// Does two things, at the same time if they are big.
fn side_by_side<A: Send, B>(
    is_big: bool,
    one: impl Fn() -> A + Sync,
    other: impl FnOnce() -> B,
) -> (A, B) {
    if !is_big {
        return (one(), other());
    }
    std::thread::scope(|scope| {
        let thread = std::thread::Builder::new().spawn_scoped(scope, &one);
        let other = other();
        // The Mac may have no thread left. Then it takes longer.
        let done = thread.ok().and_then(|thread| thread.join().ok());
        (done.unwrap_or_else(&one), other)
    })
}

/// The three texts as parts, and which parts are the same.
pub(super) struct Sides<'t> {
    pub base: Side<'t>,
    pub first: Side<'t>,
    pub second: Side<'t>,
    /// The same number for the same words, with the tick.
    pub keys: [Vec<u32>; 3],
    /// Headings that the second one moved with their lists.
    pub moved: HashSet<usize>,
}

impl<'t> Sides<'t> {
    fn of([base, first, second]: [Side<'t>; 3]) -> Self {
        let mut names = Names::default();
        let keys = [names.of(&base), names.of(&first), names.of(&second)];
        Sides {
            base,
            first,
            second,
            keys,
            moved: HashSet::new(),
        }
    }

    // Compare the lists under their own headings, even if one side
    // put the sections in a different order. Otherwise an addition
    // on the other side can be left behind when its heading moves.
    fn order_lists(&mut self) {
        let headings = |side: &Side, keys: &[u32]| {
            side.parts
                .iter()
                .enumerate()
                .filter_map(|(at, part)| {
                    matches!(part.kind, PieceKind::Heading(_)).then_some((keys[at], at))
                })
                .collect::<Vec<_>>()
        };
        let [base, first, second] = [(&self.base, 0), (&self.first, 1), (&self.second, 2)]
            .map(|(side, i)| headings(side, &self.keys[i]));
        let order = |list: &[(u32, usize)]| list.iter().map(|&(key, _)| key).collect::<Vec<_>>();
        let [old, a, b] = [&base, &first, &second].map(|list| order(list));
        if old.len() < 2
            || old.len() != a.len()
            || old.len() != b.len()
            || (old == a && old == b)
            || (old != a && old != b && a != b)
        {
            return;
        }
        let wanted = if a == old { &b } else { &a };
        let rank: HashMap<_, _> = wanted
            .iter()
            .copied()
            .enumerate()
            .map(|(i, key)| (key, i))
            .collect();
        if rank.len() != old.len()
            || old.iter().copied().collect::<HashSet<_>>().len() != old.len()
            || !old.iter().all(|key| rank.contains_key(key))
        {
            return;
        }
        let pairs: Vec<_> = old.iter().enumerate().map(|(i, k)| (i, rank[k])).collect();
        let kept = super::compare::in_order(&pairs);
        let mixed = base.iter().enumerate().any(|(i, &(key, start))| {
            let end = base.get(i + 1).map_or(self.base.parts.len(), |h| h.1);
            rank[&key] != i
                && self.base.parts[start + 1..end]
                    .iter()
                    .any(|part| !matches!(part.kind, PieceKind::Item { .. }))
        });
        if mixed {
            // A heading in prose can move on its own. Keep lists together
            // if repeated points obscure a move or following individual
            // points would move more headings than the writers did.
            let mut seen = HashSet::new();
            let repeated = self.base.parts.iter().enumerate().any(|(i, part)| {
                matches!(part.kind, PieceKind::Item { .. }) && !seen.insert(self.keys[0][i])
            });
            if !repeated {
                let (side, keys) = if a == old {
                    (&self.second, &self.keys[2])
                } else {
                    (&self.first, &self.keys[1])
                };
                let by = compare(&self.base, &self.keys[0], side, keys);
                if base
                    .iter()
                    .filter(|&&(_, at)| matches!(by.fates[at], Fate::Same(_)))
                    .count()
                    >= kept.len()
                {
                    return;
                }
            }
            let prose = |side: &Side, keys: &[u32]| {
                let mut heading = None;
                let mut paragraphs = HashMap::new();
                for (part, &key) in side.parts.iter().zip(keys) {
                    match part.kind {
                        PieceKind::Heading(_) => heading = Some(key),
                        PieceKind::Item { .. } => {}
                        _ => paragraphs.entry(heading).or_insert_with(Vec::new).push(key),
                    }
                }
                paragraphs
            };
            let paragraphs = prose(&self.base, &self.keys[0]);
            for (side, i) in [(&self.first, 1), (&self.second, 2)] {
                let now = prose(side, &self.keys[i]);
                if paragraphs
                    .iter()
                    .any(|(key, lines)| now.get(key) != Some(lines))
                {
                    return;
                }
            }
        }
        if a == old {
            self.moved.extend(second.iter().map(|&(_, at)| at));
            for (_, i) in kept {
                self.moved.remove(&second[i].1);
            }
        }
        for (i, (side, heads)) in [
            (&mut self.base, base),
            (&mut self.first, first),
            (&mut self.second, second),
        ]
        .into_iter()
        .enumerate()
        {
            if order(&heads) == *wanted {
                continue;
            }
            let mut sections: Vec<_> = heads
                .iter()
                .enumerate()
                .map(|(i, &(key, from))| {
                    let end = heads.get(i + 1).map_or(side.parts.len(), |h| h.1);
                    (rank[&key], from..end)
                })
                .collect();
            sections.sort_by_key(|s| s.0);
            let mut to = heads[0].1;
            let prior = side.clone();
            let keys = self.keys[i].clone();
            for ((_, range), (_, at)) in sections.into_iter().zip(heads) {
                // The gap at the beginning of the page stays there.
                side.gaps[to] = prior.gaps[at];
                for from in range {
                    if !matches!(prior.parts[from].kind, PieceKind::Heading(_)) {
                        side.gaps[to] = prior.gaps[from];
                    }
                    side.parts[to] = prior.parts[from].clone();
                    self.keys[i][to] = keys[from];
                    to += 1;
                }
            }
        }
    }
}

/// The first one changed nothing, so the text is the second one's, with the line ends of the page.
fn only_second(sides: &Sides, second: &str) -> Joined {
    let (base, side) = (&sides.base, &sides.second);
    let compared = compare(base, &sides.keys[0], side, &sides.keys[2]);
    let numbers = numbers_of(&pieces(second));
    let [before, starts] = [base, side].map(Side::list_starts);
    let changed = |(now, origin): (usize, &Origin)| match *origin {
        Origin::Same(was) => {
            starts[now] == Some(now)
                && numbers::changed_start(base, side, &compared, [before[was], Some(now)])
        }
        _ => true,
    };
    Joined {
        text: second.to_owned(),
        places: Vec::new(),
        second: compared
            .origins
            .iter()
            .enumerate()
            .zip(numbers)
            .filter_map(|(part, number)| changed(part).then_some(number))
            .collect(),
    }
}

/// The number of each piece that isn't a gap.
pub(super) fn numbers_of(cut: &[super::pieces::Piece]) -> Vec<u32> {
    let numbered = (0_u32..).zip(cut);
    numbered
        .filter(|(_, piece)| piece.kind != PieceKind::Gap)
        .map(|(number, _)| number)
        .collect()
}

// ---- What each did ----

/// From this many bytes on, the same new words at two places are one thing that both wrote. Two
/// short ones, such as "- yes" under two questions, are two.
pub(super) const LONG: usize = 60;

/// Something the second one did, which can be done or left out by itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum Deed {
    /// One of its changes.
    Change(usize),
    /// A part that it wrote or moved, by its number in the second text.
    Part(usize),
}

/// What happens with one change of the second one's.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Verdict {
    /// Only the second one touched it.
    Do,
    /// The first one did the same.
    Done,
    /// The tick and the words come from different sides.
    Mixed(String),
    /// Both touched it, see `Work::clashes`.
    Clash,
}

pub(super) struct Clash {
    pub base: Vec<usize>,
    /// The words of the first one's box with the tick that both together make.
    pub ticked: Option<(usize, String)>,
}

pub(super) struct Work<'a, 't> {
    pub sides: &'a Sides<'t>,
    pub by_first: Compared,
    pub by_second: Compared,
    pub verdicts: Vec<Verdict>,
    pub clashes: Vec<Clash>,
    /// Parts of the base that the second one moved, and that go along with it.
    pub movable: HashSet<usize>,
    /// The line end that the first text has everywhere, if it has only one kind.
    pub line_end: Option<&'static str>,
    /// The numbered lists of the three texts, see `numbers`.
    pub lists: [Vec<Option<usize>>; 3],
}

impl<'a, 't> Work<'a, 't> {
    fn new(sides: &'a Sides<'t>, by_weight: [&str; 3]) -> Self {
        let [base, first, second] = &sides.keys;
        let is_big = by_weight.iter().map(|text| text.len()).sum::<usize>() > BIG;
        let (by_first, by_second) = side_by_side(
            is_big,
            || compare(&sides.base, base, &sides.first, first),
            || compare(&sides.base, base, &sides.second, second),
        );
        let mut work = Work {
            sides,
            verdicts: vec![Verdict::Do; by_second.changes.len()],
            by_first,
            by_second,
            clashes: Vec::new(),
            movable: HashSet::new(),
            lists: [&sides.base, &sides.first, &sides.second].map(Side::list_starts),
            line_end: by_weight
                .into_iter()
                .find(|text| text.contains(['\r', '\n']))
                .and_then(only_line_end),
        };
        work.judge();
        work
    }

    /// Puts together all changes that touch the same parts of the base, and decides for each
    /// such group.
    fn judge(&mut self) {
        let firsts = self.by_first.changes.len();
        let mut groups = Groups::new(firsts + self.by_second.changes.len());
        // Short words that one side took out here and wrote there can be the same or not. If the
        // other side made something else of them, somebody has to look.
        let mut unsure = HashSet::new();
        let section = |side: &Side, start: usize| {
            let from = start + 1;
            let count = side.parts[from..]
                .iter()
                .take_while(|p| !matches!(p.kind, PieceKind::Heading(_)))
                .count();
            from..from + count
        };
        let mut with_heading = None;
        let fates = self.by_first.fates.iter().zip(&self.by_second.fates);
        for (was, fates) in fates.enumerate() {
            let part = &self.sides.base.parts[was];
            // Moving a heading with its lines leaves them in their section.
            // The other writer can still move a line out of it.
            if matches!(part.kind, PieceKind::Heading(_)) {
                with_heading = match fates {
                    (Fate::Moved(a), Fate::Same(b)) => Some((
                        section(&self.sides.first, *a),
                        section(&self.sides.second, *b),
                        *a,
                    )),
                    _ => None,
                };
            }
            let is_unsure = |side: &Side, change: &Change| {
                if change.is_one_for_one() {
                    let other = &side.parts[change.now[0]];
                    if says(other) == says(part) {
                        return false;
                    }
                    // A new point at the old spot mustn't follow an unrelated
                    // one that the other side moved away.
                    if matches!(part.kind, PieceKind::Item { .. })
                        && matches!(other.kind, PieceKind::Item { .. })
                        && !same_box(part, other)
                    {
                        return true;
                    }
                }
                !says_enough(part)
            };
            match fates {
                (Fate::Changed(a), Fate::Changed(b)) => groups.unite(*a, firsts + b),
                // Where it stands isn't what it says. So the words that one side has now, or
                // that it has none, count wherever the other one moved it.
                (Fate::Changed(a), Fate::Moved(_)) => {
                    let change = &self.by_first.changes[*a];
                    if is_unsure(&self.sides.first, change) {
                        unsure.insert(*a);
                    } else if change.is_one_for_one() && !change.is_moved {
                        self.movable.insert(was);
                    }
                }
                (Fate::Moved(_), Fate::Changed(b)) => {
                    if is_unsure(&self.sides.second, &self.by_second.changes[*b]) {
                        unsure.insert(firsts + b);
                    }
                }
                // It is chance that this line counts as one that stayed.
                (Fate::Changed(a), Fate::Same(_))
                    if self.by_second.unsure.contains(&was)
                        && is_unsure(&self.sides.first, &self.by_first.changes[*a]) =>
                {
                    unsure.insert(*a);
                }
                (Fate::Same(_), Fate::Changed(b))
                    if self.by_first.unsure.contains(&was)
                        && is_unsure(&self.sides.second, &self.by_second.changes[*b]) =>
                {
                    unsure.insert(firsts + b);
                }
                (Fate::Moved(a), Fate::Moved(b)) => {
                    if let Some((ours, theirs, last)) = &mut with_heading
                        && ours.contains(a)
                    {
                        if !theirs.contains(b) || *a > *last {
                            self.movable.insert(was);
                        }
                        *last = (*last).max(*a);
                    }
                }
                (Fate::Same(_), Fate::Moved(_)) => {
                    self.movable.insert(was);
                }
                _ => {}
            }
        }
        let boxes = [&self.sides.base, &self.sides.first, &self.sides.second].map(boxes_of);
        for (_, group) in groups.all() {
            let is_unsure = group.iter().any(|change| unsure.contains(change));
            let (a, b): (Vec<usize>, Vec<usize>) =
                group.into_iter().partition(|change| *change < firsts);
            let b: Vec<usize> = b.into_iter().map(|change| change - firsts).collect();
            if !is_unsure && (a.is_empty() || b.is_empty()) {
                continue;
            }
            let mut base: Vec<usize> = a
                .iter()
                .flat_map(|&change| &self.by_first.changes[change].was)
                .chain(
                    b.iter()
                        .flat_map(|&change| &self.by_second.changes[change].was),
                )
                .copied()
                .collect();
            base.sort_unstable();
            base.dedup();
            let verdict = match self.verdict(&base, &boxes) {
                Verdict::Mixed(_) if is_unsure => Verdict::Clash,
                Verdict::Done if b.iter().any(|&change| self.only_second_moved(change)) => {
                    Verdict::Do
                }
                verdict => verdict,
            };
            if verdict == Verdict::Clash {
                let ticked = if is_unsure {
                    None
                } else {
                    self.ticked(&base, &boxes)
                };
                self.clashes.push(Clash { base, ticked });
            }
            for change in b {
                self.verdicts[change] = verdict.clone();
            }
        }
    }

    /// Whether both made the same of one part, and only the second one also moved it.
    pub(super) fn only_second_moved(&self, change: usize) -> bool {
        let change = &self.by_second.changes[change];
        change.is_moved
            && change.is_one_for_one()
            && matches!(self.by_first.fates[change.was[0]], Fate::Changed(first)
                if self.by_first.changes[first].is_one_for_one()
                    && !self.by_first.changes[first].is_moved)
    }

    fn verdict(&self, base: &[usize], boxes: &[Boxes; 3]) -> Verdict {
        let first = version(&self.by_first, base);
        let second = version(&self.by_second, base);
        let keys = |side: usize, parts: &[usize]| -> Vec<u32> {
            parts.iter().map(|&i| self.sides.keys[side][i]).collect()
        };
        if keys(1, &first) == keys(2, &second) {
            return Verdict::Done;
        }
        let Some([was, first, second]) = self.boxes(base, boxes) else {
            return Verdict::Clash;
        };
        let words = if says(second) == says(was) || says(second) == says(first) {
            first
        } else if says(first) == says(was) {
            second
        } else {
            return Verdict::Clash;
        };
        Verdict::Mixed(with_tick(words.words, both_ticks(was, first, second)))
    }

    /// A point with a box that both changed, each into one point with a box.
    fn boxes(&self, base: &[usize], boxes: &[Boxes; 3]) -> Option<[&Part<'t>; 3]> {
        let [was] = base else { return None };
        // One that was moved and has other words may be another one.
        let is_moved = |compared: &Compared| match compared.fates[*was] {
            Fate::Changed(change) => compared.changes[change].is_moved,
            Fate::Same(_) | Fate::Moved(_) => false,
        };
        if [&self.by_first, &self.by_second]
            .iter()
            .any(|side| is_moved(side) || side.unsure.contains(was))
        {
            return None;
        }
        let (first, second) = (
            version(&self.by_first, base),
            version(&self.by_second, base),
        );
        let ([first], [second]) = (first.as_slice(), second.as_slice()) else {
            return None;
        };
        let parts = [
            &self.sides.base.parts[*was],
            &self.sides.first.parts[*first],
            &self.sides.second.parts[*second],
        ];
        if parts.iter().any(|part| tick(part.kind).is_none()) {
            return None;
        }
        let [was, first, second] = parts;
        let words = says(was);
        let count = |text: usize| boxes[text].get(&words).copied().unwrap_or(0);
        for (text, part) in [(1, first), (2, second)] {
            // If the old box is still there, this is another one. And with several
            // different boxes, position alone can't say which got the new words.
            let label = says(part);
            if label == words {
                continue;
            }
            let only_one = boxes[0].len() == 1
                && (count(0) > 1
                    || self.sides.base.parts.len() == 1
                        && self.sides.first.parts.len() == 1
                        && self.sides.second.parts.len() == 1)
                && count(text) + 1 == count(0)
                && boxes[text].values().sum::<usize>() == count(0);
            if count(text) >= count(0) || !only_one && !same_box(was, part) {
                return None;
            }
        }
        Some(parts)
    }

    /// Where the words clash, the tick doesn't.
    fn ticked(&self, base: &[usize], boxes: &[Boxes; 3]) -> Option<(usize, String)> {
        let [was, first, second] = self.boxes(base, boxes)?;
        let ticked = both_ticks(was, first, second);
        if tick(first.kind) == Some(ticked) {
            return None;
        }
        let at = *version(&self.by_first, base).first()?;
        Some((at, with_tick(first.words, ticked)))
    }
}

/// How often each box is in a text, whether it is ticked or not.
type Boxes<'t> = HashMap<Cow<'t, str>, usize>;

fn boxes_of<'t>(side: &Side<'t>) -> Boxes<'t> {
    let mut boxes = Boxes::new();
    for part in side.parts.iter().filter(|part| tick(part.kind).is_some()) {
        *boxes.entry(says(part)).or_default() += 1;
    }
    boxes
}

/// What a side has instead of these parts of the base, in its own numbers.
pub(super) fn version(compared: &Compared, base: &[usize]) -> Vec<usize> {
    let mut parts = Vec::new();
    let mut seen = HashSet::new();
    for &was in base {
        match compared.fates[was] {
            Fate::Same(now) | Fate::Moved(now) => parts.push(now),
            Fate::Changed(change) => {
                if seen.insert(change) {
                    parts.extend(&compared.changes[change].now);
                }
            }
        }
    }
    parts
}

fn both_ticks(was: &Part, first: &Part, second: &Part) -> bool {
    let changed = if tick(first.kind) == tick(was.kind) {
        second
    } else {
        first
    };
    tick(changed.kind) == Some(true)
}

fn with_tick(words: &str, ticked: bool) -> String {
    let mut words = words.to_owned();
    if let Some(at) = tick_at(&words)
        && (&words[at.clone()] == " ") == ticked
    {
        words.replace_range(at, if ticked { "x" } else { " " });
    }
    words
}

/// Which changes belong together.
struct Groups(Vec<usize>);

impl Groups {
    fn new(len: usize) -> Self {
        Groups((0..len).collect())
    }

    fn top(&mut self, mut of: usize) -> usize {
        while self.0[of] != of {
            self.0[of] = self.0[self.0[of]];
            of = self.0[of];
        }
        of
    }

    fn unite(&mut self, a: usize, b: usize) {
        let (a, b) = (self.top(a), self.top(b));
        // The smaller number is on top, so that the order never depends on chance.
        self.0[a.max(b)] = a.min(b);
    }

    fn all(&mut self) -> std::collections::BTreeMap<usize, Vec<usize>> {
        let mut groups = std::collections::BTreeMap::<usize, Vec<usize>>::new();
        for change in 0..self.0.len() {
            groups.entry(self.top(change)).or_default().push(change);
        }
        groups
    }
}
