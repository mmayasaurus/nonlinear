//! Two texts that come from one, joined piece by piece.
//!
//! The first text is what the page has afterwards, and what the second one did is done to it.
//! Where both did something to the same piece, the first one's words stay and both are named.
//! At the end the result is cut into pieces again and looked at. If something isn't in it, or is
//! in it twice, or has become something else, what the second one did there isn't done but named.

use std::borrow::Cow;
use std::collections::{BTreeSet, HashMap, HashSet};

use super::compare::{
    Compared, Fate, Names, Origin, Part, Side, Step, compare, only_line_end, plain_ends,
    property_name, runs_of, says, tick, tick_at, with_ends,
};
use super::pieces::{PieceKind, pieces};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Joined {
    pub text: String,
    /// Where both changed the same. `text` has the first one's words there.
    pub places: Vec<Place>,
    /// The pieces of `text` that the second one wrote or moved, by their number in `pieces`.
    pub second: Vec<u32>,
}

/// What stood there before and what each made of it. `None`: nothing, or taken out.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Place {
    /// The first piece of `Joined::text` that this is about. `None` if the first one took it
    /// out, or if only the second one wrote something here.
    pub piece: Option<u32>,
    pub was: Option<String>,
    pub first: Option<String>,
    pub second: Option<String>,
}

/// Joins `first` and `second`, which both come from `base`. At a place, `text` has the first
/// one's words. The page keeps the line ends that it has: a program that writes others didn't
/// change every line.
pub fn join(base: &str, first: &str, second: &str) -> Joined {
    join_if(base, first, second, holds)
}

/// How often it tries again with one thing less of the second one's.
const TRIES: usize = 24;

/// What `join` does, with a check of the caller's.
pub(super) fn join_if(
    base: &str,
    first: &str,
    second: &str,
    check: impl Fn(&Sides, &Joined, &Side) -> bool,
) -> Joined {
    if second == base || first == second {
        return Joined {
            text: first.to_owned(),
            places: Vec::new(),
            second: Vec::new(),
        };
    }
    let texts = [base, first, second];
    let sides = Sides::of(cut_all(texts));
    if first == base {
        return only_second(&sides, &with_ends(second, only_line_end(first)));
    }
    let work = Work::new(&sides, [first, base, second]);
    let mut left_out = BTreeSet::new();
    for _ in 0..TRIES {
        let draft = work.draft(&left_out);
        let cut = pieces(&draft.text);
        let again = Side::from_pieces(&draft.text, &cut);
        let wrong = match draft.first_wrong(&again) {
            Some(wrong) => draft.nearest_deed(wrong).into_iter().collect(),
            None => work.said_twice(&draft, &left_out, texts),
        };
        if wrong.is_empty() {
            let joined = draft.finish(&cut);
            if draft.first_wrong(&again).is_none() && check(&sides, &joined, &again) {
                return joined;
            }
            break;
        }
        let before = left_out.len();
        left_out.extend(wrong);
        if left_out.len() == before {
            break;
        }
    }
    whole(base, first, second)
}

/// Nothing is joined: the first text stays, and the second one lies beside it, all of it.
fn whole(base: &str, first: &str, second: &str) -> Joined {
    let some = |text: &str| (!text.is_empty()).then(|| text.to_owned());
    Joined {
        text: first.to_owned(),
        places: vec![Place {
            piece: (!first.is_empty()).then_some(0),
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
    base: Side<'t>,
    first: Side<'t>,
    second: Side<'t>,
    /// The same number for the same words, with the tick.
    keys: [Vec<u32>; 3],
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
        }
    }
}

/// The first one changed nothing, so the text is the second one's, with the line ends of the page.
fn only_second(sides: &Sides, second: &str) -> Joined {
    let compared = compare(&sides.base, &sides.keys[0], &sides.second, &sides.keys[2]);
    let numbers = numbers_of(&pieces(second));
    let changed = compared.origins.iter().zip(numbers);
    Joined {
        text: second.to_owned(),
        places: Vec::new(),
        second: changed
            .filter(|(origin, _)| !matches!(origin, Origin::Same(_)))
            .map(|(_, number)| number)
            .collect(),
    }
}

/// The number of each piece that isn't a gap.
fn numbers_of(cut: &[super::pieces::Piece]) -> Vec<u32> {
    let numbered = (0_u32..).zip(cut);
    numbered
        .filter(|(_, piece)| piece.kind != PieceKind::Gap)
        .map(|(number, _)| number)
        .collect()
}

// ---- What each did ----

/// Something the second one did, which can be done or left out by itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Deed {
    /// One of its changes.
    Change(usize),
    /// A part that it wrote or moved, by its number in the second text.
    Part(usize),
}

/// What happens with one change of the second one's.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Verdict {
    /// Only the second one touched it.
    Do,
    /// The first one did the same.
    Done,
    /// The tick and the words come from different sides.
    Mixed(String),
    /// Both touched it, see `Work::clashes`.
    Clash,
}

struct Clash {
    base: Vec<usize>,
    /// The words of the first one's box with the tick that both together make.
    ticked: Option<(usize, String)>,
}

struct Work<'a, 't> {
    sides: &'a Sides<'t>,
    by_first: Compared,
    by_second: Compared,
    verdicts: Vec<Verdict>,
    clashes: Vec<Clash>,
    /// Parts of the base that the second one moved, and that go along with it.
    movable: HashSet<usize>,
    /// The line end that the first text has everywhere, if it has only one kind.
    line_end: Option<&'static str>,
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
        for (was, fates) in self
            .by_first
            .fates
            .iter()
            .zip(&self.by_second.fates)
            .enumerate()
        {
            match fates {
                (Fate::Changed(a), Fate::Changed(b)) => groups.unite(*a, firsts + b),
                // Where it stands isn't what it says. So the words that one side has now, or
                // that it has none, count wherever the other one moved it.
                (Fate::Changed(a), Fate::Moved(_)) => {
                    let change = &self.by_first.changes[*a];
                    if change.was.len() == 1 && change.now.len() == 1 && !change.is_moved {
                        self.movable.insert(was);
                    }
                }
                (Fate::Same(_), Fate::Moved(_)) => {
                    self.movable.insert(was);
                }
                _ => {}
            }
        }
        for (_, group) in groups.all() {
            let (a, b): (Vec<usize>, Vec<usize>) =
                group.into_iter().partition(|change| *change < firsts);
            let b: Vec<usize> = b.into_iter().map(|change| change - firsts).collect();
            if a.is_empty() || b.is_empty() {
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
            let verdict = self.verdict(&base);
            if verdict == Verdict::Clash {
                let ticked = self.ticked(&base);
                self.clashes.push(Clash { base, ticked });
            }
            for change in b {
                self.verdicts[change] = verdict.clone();
            }
        }
    }

    fn verdict(&self, base: &[usize]) -> Verdict {
        let first = version(&self.by_first, base);
        let second = version(&self.by_second, base);
        let keys = |side: usize, parts: &[usize]| -> Vec<u32> {
            parts.iter().map(|&i| self.sides.keys[side][i]).collect()
        };
        if keys(1, &first) == keys(2, &second) {
            return Verdict::Done;
        }
        let Some([was, first, second]) = self.boxes(base) else {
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
    fn boxes(&self, base: &[usize]) -> Option<[&Part<'t>; 3]> {
        let [was] = base else { return None };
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
        parts
            .iter()
            .all(|part| tick(part.kind).is_some())
            .then_some(parts)
    }

    /// Where the words clash, the tick doesn't.
    fn ticked(&self, base: &[usize]) -> Option<(usize, String)> {
        let [was, first, second] = self.boxes(base)?;
        let ticked = both_ticks(was, first, second);
        if tick(first.kind) == Some(ticked) {
            return None;
        }
        let at = *version(&self.by_first, base).first()?;
        Some((at, with_tick(first.words, ticked)))
    }
}

/// What a side has instead of these parts of the base, in its own numbers.
fn version(compared: &Compared, base: &[usize]) -> Vec<usize> {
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

// ---- Putting it together ----

/// A part of the text to come, or where one stood.
#[derive(Debug, Clone)]
struct Node<'a> {
    words: Cow<'a, str>,
    kind: PieceKind,
    is_there: bool,
    /// The same part in each text.
    base: Option<usize>,
    first: Option<usize>,
    second: Option<usize>,
    /// The first one wrote it, and nothing went for it.
    is_new_in_first: bool,
    /// It has the second one's words, or stands where the second one put it.
    from_second: bool,
    deed: Option<Deed>,
    next: Option<usize>,
}

/// The parts of the text to come, each knowing the next one. The first of them stands for the
/// beginning of the text and says nothing.
struct Chain<'a> {
    nodes: Vec<Node<'a>>,
    /// Where each part of the base stands now, or where it stood.
    of_base: Vec<usize>,
    of_first: Vec<usize>,
}

const START: usize = 0;

impl<'a> Chain<'a> {
    fn put_behind(&mut self, before: usize, mut node: Node<'a>) -> usize {
        let at = self.nodes.len();
        node.next = self.nodes[before].next.replace(at);
        self.nodes.push(node);
        at
    }

    fn in_order(&self) -> impl Iterator<Item = usize> {
        std::iter::successors(self.nodes[START].next, |&at| self.nodes[at].next)
    }
}

struct DraftPlace {
    node: Option<usize>,
    was: Option<String>,
    first: Option<String>,
    second: Option<String>,
}

struct Draft<'a> {
    text: String,
    chain: Chain<'a>,
    /// The nodes that are in `text`, in order.
    there: Vec<usize>,
    places: Vec<DraftPlace>,
}

impl<'a, 't> Work<'a, 't> {
    fn draft(&'a self, left_out: &BTreeSet<Deed>) -> Draft<'a> {
        let mut chain = self.first_as_chain();
        let mut places: Vec<DraftPlace> = Vec::new();
        for clash in &self.clashes {
            let (first, second) = (
                version(&self.by_first, &clash.base),
                version(&self.by_second, &clash.base),
            );
            if let Some((part, words)) = &clash.ticked {
                let node = &mut chain.nodes[chain.of_first[*part]];
                node.words = Cow::Borrowed(words);
                node.from_second = true;
            }
            places.push(DraftPlace {
                node: first.first().map(|&part| chain.of_first[part]),
                was: spoken(&self.sides.base, &clash.base),
                first: spoken(&self.sides.first, &first),
                second: spoken(&self.sides.second, &second),
            });
        }
        let of_second = self.do_changes(&mut chain, left_out, &mut places);
        self.put_new_ones(&mut chain, of_second, left_out, &mut places);
        let there: Vec<usize> = chain
            .in_order()
            .filter(|&at| chain.nodes[at].is_there)
            .collect();
        let text = self.write(&chain, &there);
        let mut order = vec![usize::MAX; chain.nodes.len()];
        for (i, &at) in there.iter().enumerate() {
            order[at] = i;
        }
        places.sort_by_key(|place| place.node.map_or(usize::MAX, |at| order[at]));
        Draft {
            text,
            chain,
            there,
            places,
        }
    }

    /// The first text, and where in it something of the base is missing.
    fn first_as_chain(&'a self) -> Chain<'a> {
        let empty = Node {
            words: Cow::Borrowed(""),
            kind: PieceKind::Property,
            is_there: false,
            base: None,
            first: None,
            second: None,
            is_new_in_first: false,
            from_second: false,
            deed: None,
            next: None,
        };
        let mut chain = Chain {
            nodes: vec![empty.clone()],
            of_base: vec![START; self.sides.base.parts.len()],
            of_first: vec![START; self.sides.first.parts.len()],
        };
        let mut last = START;
        for step in &self.by_first.steps {
            last = match *step {
                Step::Gone(was) => {
                    let node = Node {
                        base: Some(was),
                        ..empty.clone()
                    };
                    let at = chain.put_behind(last, node);
                    chain.of_base[was] = at;
                    at
                }
                Step::Now(now) => {
                    let part = &self.sides.first.parts[now];
                    let origin = self.by_first.origins[now];
                    let base = match origin {
                        Origin::Same(was) | Origin::Moved(was) => Some(was),
                        Origin::Changed(change) => {
                            let change = &self.by_first.changes[change];
                            let is_it = change.was.len() == 1 && change.now[0] == now;
                            is_it.then(|| change.was[0])
                        }
                        _ => None,
                    };
                    let node = Node {
                        words: self.words_of_first(now, origin),
                        kind: part.kind,
                        is_there: true,
                        base,
                        first: Some(now),
                        is_new_in_first: origin == Origin::New,
                        ..empty.clone()
                    };
                    let at = chain.put_behind(last, node);
                    chain.of_first[now] = at;
                    if let Some(was) = base {
                        chain.of_base[was] = at;
                    }
                    at
                }
            };
        }
        chain
    }

    /// What counts as the same can still be written in another way: another number in front, or
    /// other line ends. If only the second one changed that, its way counts.
    fn words_of_first(&'a self, now: usize, origin: Origin) -> Cow<'a, str> {
        let words = self.sides.first.parts[now].words;
        if let Origin::Same(was) | Origin::Moved(was) = origin
            && let Fate::Same(theirs) | Fate::Moved(theirs) = self.by_second.fates[was]
        {
            let was = plain_ends(self.sides.base.parts[was].words);
            let theirs = self.sides.second.parts[theirs].words;
            if plain_ends(words) == was && plain_ends(theirs) != was {
                return self.in_our_ends(theirs);
            }
        }
        Cow::Borrowed(words)
    }

    /// The second one's changes. Gives back where each of its parts stands.
    fn do_changes(
        &'a self,
        chain: &mut Chain<'a>,
        left_out: &BTreeSet<Deed>,
        places: &mut Vec<DraftPlace>,
    ) -> Vec<Option<usize>> {
        let mut of_second = vec![None; self.sides.second.parts.len()];
        for (was, fate) in self.by_second.fates.iter().enumerate() {
            if let Fate::Same(now) = *fate {
                of_second[now] = Some(chain.of_base[was]);
                chain.nodes[chain.of_base[was]].second = Some(now);
            }
        }
        for (i, change) in self.by_second.changes.iter().enumerate() {
            let deed = Deed::Change(i);
            let stood = chain.of_base[self.spot_of(&change.was)];
            let is_left_out = left_out.contains(&deed);
            if self.verdicts[i] != Verdict::Do || is_left_out {
                for (j, &now) in change.now.iter().enumerate() {
                    let was = change.was[j.min(change.was.len() - 1)];
                    of_second[now] = Some(chain.of_base[was]);
                }
                if let Verdict::Mixed(words) = &self.verdicts[i] {
                    let node = &mut chain.nodes[stood];
                    if node.words != *words {
                        node.words = self.in_our_ends(words);
                        node.from_second = true;
                        node.second = change.now.first().copied();
                    }
                } else if is_left_out {
                    let first = version(&self.by_first, &change.was);
                    places.push(DraftPlace {
                        node: first.first().map(|&part| chain.of_first[part]),
                        was: spoken(&self.sides.base, &change.was),
                        first: spoken(&self.sides.first, &first),
                        second: spoken(&self.sides.second, &change.now),
                    });
                }
                continue;
            }
            for &was in &change.was {
                let node = &mut chain.nodes[chain.of_base[was]];
                node.is_there = false;
                node.deed = Some(deed);
            }
            if self.goes_elsewhere(i) {
                continue;
            }
            let mut last = stood;
            for &now in &change.now {
                let mut node = self.node_of_second(now, deed);
                if change.was.len() == 1 && change.now[0] == now {
                    node.base = Some(change.was[0]);
                    node.first = chain.nodes[stood].first;
                }
                last = chain.put_behind(last, node);
                of_second[now] = Some(last);
            }
        }
        of_second
    }

    /// Where the words go that came in the stead of others: where the first of them stands that
    /// the first one didn't move away.
    fn spot_of(&self, was: &[usize]) -> usize {
        let is_there = |was: &&usize| !matches!(self.by_first.fates[**was], Fate::Moved(_));
        *was.iter().find(is_there).unwrap_or(&was[0])
    }

    /// Whether the second one's words go where the second one put them. If the first one moved
    /// that part too, its spot counts.
    fn goes_elsewhere(&self, change: usize) -> bool {
        let change = &self.by_second.changes[change];
        change.is_moved && matches!(self.by_first.fates[change.was[0]], Fate::Same(_))
    }

    fn node_of_second(&'a self, now: usize, deed: Deed) -> Node<'a> {
        let part = &self.sides.second.parts[now];
        Node {
            words: self.in_our_ends(part.words),
            kind: part.kind,
            is_there: true,
            base: None,
            first: None,
            second: Some(now),
            is_new_in_first: false,
            from_second: true,
            deed: Some(deed),
            next: None,
        }
    }

    /// What the second one wrote anew, and what it moved. Each hangs on the part before it.
    fn put_new_ones(
        &'a self,
        chain: &mut Chain<'a>,
        of_second: Vec<Option<usize>>,
        left_out: &BTreeSet<Deed>,
        places: &mut Vec<DraftPlace>,
    ) {
        let mut twins = Twins::of(self, chain);
        twins.take_out(self, chain, &of_second);
        let mut last = START;
        for (now, origin) in self.by_second.origins.iter().enumerate() {
            let deed = Deed::Part(now);
            match *origin {
                Origin::Changed(change) if of_second[now].is_none() => {
                    let was = self.by_second.changes[change].was[0];
                    let mut node = self.node_of_second(now, Deed::Change(change));
                    let is_one = self.by_second.changes[change].was.len() == 1;
                    node.base = is_one.then_some(was);
                    let before = chain.spot(last, &node);
                    twins.know(last, &node);
                    last = chain.put_behind(before, node);
                    chain.of_base[was] = last;
                }
                Origin::Same(_) | Origin::Changed(_) => {
                    last = of_second[now].unwrap_or(last);
                }
                Origin::Moved(was) => {
                    let stood = chain.of_base[was];
                    if !self.movable.contains(&was) || left_out.contains(&deed) {
                        last = stood;
                        continue;
                    }
                    let mut node = chain.nodes[stood].clone();
                    chain.nodes[stood].is_there = false;
                    chain.nodes[stood].deed = Some(deed);
                    node.second = Some(now);
                    node.from_second = true;
                    node.is_new_in_first = false;
                    node.deed = Some(deed);
                    let before = chain.spot(last, &node);
                    twins.know(last, &node);
                    last = chain.put_behind(before, node);
                    chain.of_base[was] = last;
                    if let Some(first) = chain.nodes[last].first {
                        chain.of_first[first] = last;
                    }
                    for place in places.iter_mut().filter(|place| place.node == Some(stood)) {
                        place.node = Some(last);
                    }
                }
                Origin::New => {
                    let node = self.node_of_second(now, deed);
                    if let Some(twin) = twins.find(self.sides.keys[2][now], last, &node) {
                        chain.nodes[twin].second = Some(now);
                        last = twin;
                        continue;
                    }
                    let other = self.other_value(chain, &node);
                    if other.is_some() || left_out.contains(&deed) {
                        let part = &self.sides.second.parts[now];
                        places.push(DraftPlace {
                            node: other,
                            was: None,
                            first: other.map(|at| chain.nodes[at].words.clone().into_owned()),
                            second: Some(part.words.to_owned()),
                        });
                        continue;
                    }
                    let before = chain.spot(last, &node);
                    twins.know(last, &node);
                    last = chain.put_behind(before, node);
                }
            }
        }
    }

    /// A property can't be there twice. Both added it, with different values.
    fn other_value(&self, chain: &Chain, node: &Node) -> Option<usize> {
        if node.kind != PieceKind::Property || !node.words.contains(':') {
            return None;
        }
        let name = property_name(&node.words);
        self.by_first
            .origins
            .iter()
            .zip(&self.sides.first.parts)
            .enumerate()
            .take_while(|(_, (_, part))| part.kind == PieceKind::Property)
            .find(|(_, (origin, part))| {
                **origin == Origin::New && property_name(part.words) == name
            })
            .map(|(now, _)| chain.of_first[now])
    }

    /// The second one's words with the line ends of the page.
    fn in_our_ends(&self, words: &'a str) -> Cow<'a, str> {
        with_ends(words, self.line_end)
    }
}

/// Some parts of a text, as they stand there. `None` if there are none.
fn spoken(side: &Side, parts: &[usize]) -> Option<String> {
    let mut text = String::new();
    let mut before: Option<usize> = None;
    for &part in parts {
        if let Some(before) = before {
            let is_next = before + 1 == part;
            text.push_str(if is_next { side.gaps[part] } else { "\n\n" });
        }
        text.push_str(side.parts[part].words);
        before = Some(part);
    }
    before.map(|_| text)
}

// ---- What both wrote ----

/// From this many bytes on, the same new words at two places are one thing that both wrote. Two
/// short ones, such as "- yes" under two questions, are two.
const LONG: usize = 60;

/// New parts of the first one, for finding those that the second one wrote too.
struct Twins {
    by_key: HashMap<u32, Vec<usize>>,
    /// How many parts that stayed stand before each node, one for each node of the chain.
    stayed: Vec<usize>,
    /// The first row of the table that each node comes after, and `START` for none.
    tables: Vec<usize>,
}

impl Twins {
    fn of(work: &Work, chain: &Chain) -> Self {
        let mut stayed = vec![0; chain.nodes.len()];
        let mut tables = vec![START; chain.nodes.len()];
        let (mut count, mut table) = (0, START);
        for at in chain.in_order() {
            let node = &chain.nodes[at];
            let did_stay = node.is_there
                && !node.from_second
                && node
                    .first
                    .is_some_and(|now| matches!(work.by_first.origins[now], Origin::Same(_)));
            count += usize::from(did_stay);
            stayed[at] = count;
            if node.is_there && is_head(node) {
                table = at;
            }
            tables[at] = table;
        }
        let mut by_key: HashMap<u32, Vec<usize>> = HashMap::new();
        for (now, origin) in work.by_first.origins.iter().enumerate() {
            if matches!(origin, Origin::New | Origin::Changed(_)) {
                let key = work.sides.keys[1][now];
                by_key.entry(key).or_default().push(chain.of_first[now]);
            }
        }
        Twins {
            by_key,
            stayed,
            tables,
        }
    }

    /// To be called before a new node is put into the chain, somewhere behind `hook`.
    fn know(&mut self, hook: usize, node: &Node) {
        self.stayed.push(self.stayed[hook]);
        let new = self.tables.len();
        let table = if is_head(node) {
            new
        } else {
            self.tables[hook]
        };
        self.tables.push(table);
    }

    /// Each twin counts once.
    fn find(&mut self, key: u32, at: usize, node: &Node) -> Option<usize> {
        let twins = self.by_key.get_mut(&key)?;
        let stayed = self.stayed[at];
        let table = self.tables[at];
        let found = twins.iter().position(|&twin| match node.kind {
            // A property can be there once only.
            PieceKind::Property => true,
            // The same row in two tables is two rows.
            PieceKind::Row if !is_head(node) => self.tables[twin] == table,
            _ => node.words.len() >= LONG || self.stayed[twin] == stayed,
        })?;
        Some(twins.remove(found))
    }

    /// What the second one wrote in the stead of something, and the first one just wrote.
    fn take_out(&mut self, work: &Work, chain: &mut Chain, of_second: &[Option<usize>]) {
        for (now, origin) in work.by_second.origins.iter().enumerate() {
            let Origin::Changed(change) = *origin else {
                continue;
            };
            let Some(at) = of_second[now] else { continue };
            if work.verdicts[change] != Verdict::Do || chain.nodes[at].second != Some(now) {
                continue;
            }
            let node = chain.nodes[at].clone();
            if let Some(twin) = self.find(work.sides.keys[2][now], at, &node) {
                chain.nodes[at].is_there = false;
                chain.nodes[twin].second = Some(now);
            }
        }
    }
}

// ---- Where something new goes ----

impl Chain<'_> {
    /// Behind which node something new goes that hangs on `before`. If the first one wrote
    /// something there too, that stands in front, unless the new one belongs closer: a row to
    /// its table, a point to its list, words to the heading above them.
    fn spot(&self, before: usize, new: &Node) -> usize {
        let hook = &self.nodes[before];
        let close = closeness(hook, before == START, new);
        let mut at = self.behind_the_whole(before, new);
        while let Some(next) = self.nodes[at].next {
            let node = &self.nodes[next];
            if !node.is_new_in_first || close > closeness(hook, before == START, node) {
                break;
            }
            at = next;
        }
        at
    }
}

impl Chain<'_> {
    /// Properties are the top of a page: with anything in front they would be words. And rows
    /// follow each other: with anything between, those behind it would be no rows.
    fn behind_the_whole(&self, before: usize, new: &Node) -> usize {
        let is_row = |node: &Node| node.kind == PieceKind::Row && !is_head(node);
        let (mut last, mut at) = (before, before);
        while let Some(next) = self.nodes[at].next {
            let node = &self.nodes[next];
            if node.is_there {
                let property = node.kind == PieceKind::Property && new.kind != node.kind;
                if !property && (!is_row(node) || is_row(new)) {
                    break;
                }
                last = next;
            }
            at = next;
        }
        last
    }
}

/// How much a part belongs to the one before it. More is closer.
fn closeness(hook: &Node, is_start: bool, node: &Node) -> (u8, usize, u8, bool) {
    let property = match node.kind {
        PieceKind::Property if !(is_start || hook.kind == PieceKind::Property) => 0,
        PieceKind::Property if node.words.contains(':') => 2,
        PieceKind::Property => 1,
        _ => 0,
    };
    let quote = if is_start {
        0
    } else {
        quotes(&hook.words).min(quotes(&node.words))
    };
    let group = match (hook.kind, node.kind) {
        (PieceKind::Row, PieceKind::Row) if !is_head(node) => 1,
        (PieceKind::Item { .. }, PieceKind::Item { depth, .. }) => depth.saturating_add(1),
        _ => 0,
    };
    let is_words = !matches!(node.kind, PieceKind::Heading(_));
    (property, quote, group, is_words)
}

/// The first row of a table has the line of dashes with it.
fn is_head(node: &Node) -> bool {
    node.kind == PieceKind::Row && node.words.contains(['\n', '\r'])
}

/// How many quotes a part lies in.
fn quotes(words: &str) -> usize {
    let mark = words.len() - words.trim_start_matches([' ', '\t', '>']).len();
    words[..mark].matches('>').count()
}

// ---- Writing it down ----

impl<'a> Work<'a, '_> {
    fn write(&'a self, chain: &Chain<'a>, there: &[usize]) -> String {
        let nodes = &chain.nodes;
        let (first, second) = (&self.sides.first, &self.sides.second);
        let size = there.iter().map(|&at| nodes[at].words.len() + 2).sum();
        let mut text = String::with_capacity(size);
        let mut before = START;
        for &at in there {
            text.push_str(&self.gap(chain, before, at));
            text.push_str(&nodes[at].words);
            before = at;
        }
        let ends = |side: &Side<'a>| side.gaps.last().copied().unwrap_or_default();
        if there.is_empty() {
            return text;
        }
        let tail = if first.parts.is_empty() {
            // Without words, there is no end that the first one chose.
            self.in_our_ends(ends(second))
        } else {
            self.of_both(ends(&self.sides.base), ends(first), ends(second))
        };
        text.push_str(&tail);
        text
    }

    /// Of something that is only there for the look: the second one's if only it changed it.
    fn of_both(&self, base: &str, first: &'a str, second: &'a str) -> Cow<'a, str> {
        if plain_ends(first) == plain_ends(base) && plain_ends(second) != plain_ends(base) {
            self.in_our_ends(second)
        } else {
            Cow::Borrowed(first)
        }
    }

    /// What stands between two parts. If they stood beside each other in one of the texts, what
    /// stood between them there.
    fn gap(&'a self, chain: &Chain<'a>, before: usize, at: usize) -> Cow<'a, str> {
        let (a, b) = (&chain.nodes[before], &chain.nodes[at]);
        let is_start = before == START;
        let between = |a: Option<usize>, b: Option<usize>| match (a, b) {
            (None, Some(0)) if is_start => Some(0),
            (Some(a), Some(b)) if a + 1 == b => Some(b),
            _ => None,
        };
        // If one of the two has become something else since, that tells nothing.
        let fits = |side: &Side, part: Option<usize>, node: &Node| {
            part.is_none_or(|part| is_same_kind(side.parts[part].kind, node.kind))
        };
        let gap_in = |side: &Side<'a>, first: Option<usize>, second: Option<usize>| {
            between(first, second)
                .filter(|_| fits(side, first, a) && fits(side, second, b))
                .map(|gap| side.gaps[gap])
        };
        let base = gap_in(&self.sides.base, a.base, b.base);
        let first = gap_in(&self.sides.first, a.first, b.first);
        let second = gap_in(&self.sides.second, a.second, b.second);
        match (base, first, second) {
            (Some(base), Some(first), Some(second)) => return self.of_both(base, first, second),
            (_, Some(first), _) => return Cow::Borrowed(first),
            (_, None, Some(second)) => return self.in_our_ends(second),
            _ => {}
        }
        if is_start {
            return Cow::Borrowed("");
        }
        // They never stood side by side. What stood before the second of them counts, and a
        // blank line has to be there if they could run together without one.
        let own = match (b.first, b.second) {
            (Some(now), _) if !b.from_second => Cow::Borrowed(self.sides.first.gaps[now]),
            (_, Some(now)) => self.in_our_ends(self.sides.second.gaps[now]),
            _ => Cow::Borrowed(""),
        };
        let end = self.line_end.unwrap_or("\n");
        let ends = plain_ends(&own).matches('\n').count();
        if ends > 1 || ends == 1 && stay_apart(a, b) {
            return own;
        }
        if stay_apart(a, b) {
            return Cow::Borrowed(end);
        }
        // Without a blank line both stood in one quote, and stay in it.
        let around = if ends == 1 {
            quotes(&a.words).min(quotes(&b.words))
        } else {
            0
        };
        Cow::Owned(format!("{end}{}{end}", "> ".repeat(around).trim_end()))
    }
}

fn is_same_kind(a: PieceKind, b: PieceKind) -> bool {
    std::mem::discriminant(&a) == std::mem::discriminant(&b)
}

/// Whether two parts stay two without a blank line between them.
fn stay_apart(a: &Node, b: &Node) -> bool {
    match (a.kind, b.kind) {
        (PieceKind::Row, PieceKind::Row) => !is_head(b),
        (PieceKind::Item { .. }, PieceKind::Item { .. })
        | (PieceKind::Property, PieceKind::Property) => quotes(&a.words) == quotes(&b.words),
        _ => false,
    }
}

// ---- Looking at it once more ----

impl Draft<'_> {
    /// The first part that isn't in the text as it was meant.
    fn first_wrong(&self, again: &Side) -> Option<usize> {
        let same = |i: usize| {
            let node = &self.chain.nodes[self.there[i]];
            again
                .parts
                .get(i)
                .is_some_and(|part| part.words == node.words && is_same_kind(part.kind, node.kind))
        };
        let wrong = (0..self.there.len()).find(|&i| !same(i));
        let too_many = again.parts.len() > self.there.len();
        wrong.or_else(|| too_many.then_some(self.there.len()))
    }

    /// What the second one did closest to a part, first of all before it.
    fn nearest_deed(&self, wrong: usize) -> Option<Deed> {
        let wrong = self.there.get(wrong).copied();
        let mut before = None;
        let mut is_behind = false;
        for at in self.chain.in_order() {
            let deed = self.chain.nodes[at].deed;
            if is_behind && before.is_some() {
                break;
            }
            before = deed.or(before);
            is_behind |= Some(at) == wrong;
        }
        before
    }

    fn finish(&self, cut: &[super::pieces::Piece]) -> Joined {
        let numbers = numbers_of(cut);
        let mut of_node = vec![None; self.chain.nodes.len()];
        for (&at, &number) in self.there.iter().zip(&numbers) {
            of_node[at] = Some(number);
        }
        Joined {
            places: self
                .places
                .iter()
                .map(|place| Place {
                    piece: place.node.and_then(|at| of_node[at]),
                    was: place.was.clone(),
                    first: place.first.clone(),
                    second: place.second.clone(),
                })
                .collect(),
            second: self
                .there
                .iter()
                .filter(|&&at| self.chain.nodes[at].from_second)
                .filter_map(|&at| of_node[at])
                .collect(),
            text: self.text.clone(),
        }
    }
}

impl Work<'_, '_> {
    /// If one of them cut a paragraph in two, or made one of two, and then moved a half or wrote
    /// a lot into it, nobody can tell where that half is from. It is taken for something new, and
    /// its words are there once from each. Gives back what the second one did there.
    fn said_twice(&self, draft: &Draft, left_out: &BTreeSet<Deed>, texts: [&str; 3]) -> Vec<Deed> {
        let there = draft.there.iter().map(|&at| &draft.chain.nodes[at]);
        // What the first one wrote, and what is still there though the second one changed it.
        let stayed = |change: usize| {
            self.verdicts[change] == Verdict::Clash || left_out.contains(&Deed::Change(change))
        };
        let of_first =
            there.clone().filter(
                |node| match node.first.map(|now| self.by_first.origins[now]) {
                    Some(Origin::New | Origin::Changed(_)) => true,
                    Some(Origin::Same(was) | Origin::Moved(was)) => {
                        matches!(self.by_second.fates[was], Fate::Changed(change) if stayed(change))
                    }
                    None => false,
                },
            );
        let mut runs: HashMap<u64, usize> = HashMap::new();
        for node in of_first {
            runs.extend(runs_of(&node.words).map(|run| (run, 0)));
        }
        let mut found: Vec<(u64, Deed)> = Vec::new();
        if runs.is_empty() {
            return Vec::new();
        }
        for node in there {
            let origin = node.second.map(|now| self.by_second.origins[now]);
            let is_new = matches!(origin, Some(Origin::New | Origin::Changed(_)));
            if let Some(deed) = node.deed.filter(|_| node.from_second && is_new) {
                let both = runs_of(&node.words).filter(|run| runs.contains_key(run));
                found.extend(both.map(|run| (run, deed)));
            }
        }
        // Common phrases are in many places. These are the words of one place in the base, and
        // each of the two still has them once.
        for text in texts {
            if found.is_empty() {
                break;
            }
            runs = found.iter().map(|(run, _)| (*run, 0)).collect();
            for run in runs_of(text) {
                if let Some(count) = runs.get_mut(&run) {
                    *count += 1;
                }
            }
            found.retain(|(run, _)| runs[run] == 1);
        }
        found.into_iter().map(|(_, deed)| deed).collect()
    }
}

/// Counts once more, from the three texts alone, whatever the join thinks it did: nothing that
/// either wrote is missing, and nothing is there more often than both together had it.
pub(super) fn holds(sides: &Sides, joined: &Joined, again: &Side) -> bool {
    // How often the same words are in the base, the first, the second and the joined text.
    let mut counts: HashMap<Cow<str>, [usize; 4]> = HashMap::new();
    for (i, side) in [&sides.base, &sides.first, &sides.second, again]
        .into_iter()
        .enumerate()
    {
        for part in &side.parts {
            counts.entry(says(part)).or_default()[i] += 1;
        }
    }
    let mut is_missing = false;
    for (words, &[base, first, second, now]) in &counts {
        let both = (first + second).saturating_sub(base);
        if now > base.max(first).max(second).max(both) {
            return false;
        }
        // What all three have was touched by nobody, unless it is part of a place.
        if now < base.min(first).min(second) && !is_named(joined, words) {
            return false;
        }
        is_missing |= base == 0 && now == 0;
    }
    // What is new and not in the text lies beside it.
    !is_missing
        || [&sides.first, &sides.second].into_iter().all(|side| {
            let mut beside = Beside::of(joined);
            side.parts.iter().all(|part| {
                matches!(counts.get(&says(part)), Some([base, _, _, now]) if base + now > 0)
                    || beside.has(part.words)
            })
        })
}

fn is_named(joined: &Joined, words: &str) -> bool {
    joined.places.iter().any(|place| {
        [&place.was, &place.first, &place.second]
            .into_iter()
            .flatten()
            .any(|text| plain_ends(text).contains(words))
    })
}

/// The words beside the page. Most places are one piece, and those are found at once. The others
/// are searched in their order, so that a long page doesn't take long.
struct Beside<'j> {
    pieces: HashSet<&'j str>,
    text: String,
    at: usize,
}

impl<'j> Beside<'j> {
    fn of(joined: &'j Joined) -> Self {
        let mut beside = Beside {
            pieces: HashSet::new(),
            text: String::new(),
            at: 0,
        };
        for place in &joined.places {
            for words in [&place.first, &place.second].into_iter().flatten() {
                beside.pieces.insert(words);
                beside.text.push_str(words);
                beside.text.push('\n');
            }
        }
        beside
    }

    fn has(&mut self, words: &str) -> bool {
        if self.pieces.contains(words) {
            return true;
        }
        if let Some(found) = self.text[self.at..].find(words) {
            self.at += found + words.len();
            return true;
        }
        self.text.contains(words)
    }
}
