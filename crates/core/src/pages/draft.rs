//! The joined text, put together from the first one's parts and what the second one did.
//!
//! Each part knows where it is from: which part of the base it was, and which of each side it is.
//! Nothing here takes two parts for one because they say the same.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque};

use super::aside::Posts;
use super::compare::{
    Compared, Fate, Origin, Side, Step, only_line_end, plain_ends, property_name, quotes,
    says_enough, with_ends,
};
use super::join::{Deed, Joined, LONG, Place, Verdict, Work, numbers_of, version};
use super::numbers::{Lists, Point};
use super::pieces::{Piece, PieceKind};
use super::words::{runs_of, words_of};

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
    is_moved_in_first: bool,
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
    skipped: Option<(usize, usize)>,
}

const START: usize = 0;

impl<'a> Chain<'a> {
    fn put_behind(&mut self, before: usize, mut node: Node<'a>) -> usize {
        if !self.nodes[before].is_there {
            self.skipped = None;
        }
        let at = self.nodes.len();
        node.next = self.nodes[before].next.replace(at);
        self.nodes.push(node);
        at
    }

    /// Gives back the new spot and the node just before it.
    fn take_along(
        &mut self,
        twins: &mut Twins,
        places: &mut [DraftPlace],
        last: usize,
        was: usize,
        now: usize,
        deed: Deed,
    ) -> (usize, usize) {
        let stood = self.of_base[was];
        let mut node = self.nodes[stood].clone();
        self.nodes[stood].is_there = false;
        self.nodes[stood].deed = Some(deed);
        node.second = Some(now);
        node.from_second = true;
        node.is_new_in_first = false;
        node.is_moved_in_first = false;
        node.deed = Some(deed);
        let before = self.spot(last, &node);
        twins.know(last, &node);
        let at = self.put_behind(before, node);
        self.of_base[was] = at;
        if let Some(first) = self.nodes[at].first {
            self.of_first[first] = at;
        }
        for place in places.iter_mut().filter(|place| place.node == Some(stood)) {
            place.node = Some(at);
        }
        (at, before)
    }

    fn in_order(&self) -> impl Iterator<Item = usize> {
        std::iter::successors(self.nodes[START].next, |&at| self.nodes[at].next)
    }
}

/// For what is left out: two that say the same are nothing to ask about.
fn ask(places: &mut Vec<DraftPlace>, place: DraftPlace) {
    let plain =
        |words: &Option<String>| words.as_deref().map(|words| plain_ends(words).into_owned());
    if plain(&place.first) != plain(&place.second) {
        places.push(place);
    }
}

struct DraftPlace {
    parts: [Vec<usize>; 2],
    node: Option<usize>,
    was: Option<String>,
    first: Option<String>,
    second: Option<String>,
}

pub(super) struct Draft<'a> {
    pub text: String,
    chain: Chain<'a>,
    /// The nodes that are in `text`, in order.
    there: Vec<usize>,
    places: Vec<DraftPlace>,
}

impl<'a, 't> Work<'a, 't> {
    pub fn draft(&'a self, left_out: &BTreeSet<Deed>) -> Draft<'a> {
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
            // Even if both read the same: one can be a point of two paragraphs, and the other two
            // pieces with something between them.
            places.push(DraftPlace {
                node: first.first().map(|&part| chain.of_first[part]),
                was: spoken(&self.sides.base, &clash.base),
                first: spoken(&self.sides.first, &first),
                second: spoken(&self.sides.second, &second),
                parts: [first, second],
            });
        }
        let of_second = self.do_changes(&mut chain, left_out, &mut places);
        self.put_new_ones(&mut chain, of_second, left_out, &mut places);
        let there: Vec<usize> = chain
            .in_order()
            .filter(|&at| chain.nodes[at].is_there)
            .collect();
        self.begin_lists(&mut chain, &there, &mut places);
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

    /// Gives each numbered list the number that it begins with.
    fn begin_lists(&self, chain: &mut Chain, there: &[usize], places: &mut Vec<DraftPlace>) {
        if self.lists.iter().flatten().all(Option::is_none) {
            return;
        }
        let points: Vec<Point> = there
            .iter()
            .map(|&at| {
                let node = &chain.nodes[at];
                Point {
                    words: &node.words,
                    kind: node.kind,
                    parts: [node.base, node.first, node.second],
                }
            })
            .collect();
        let sides = [&self.sides.base, &self.sides.first, &self.sides.second];
        let lists = Lists {
            sides,
            firsts: &self.lists,
            compared: [&self.by_first, &self.by_second],
        };
        let mut known: HashSet<usize> = places.iter().filter_map(|place| place.node).collect();
        for beginning in lists.beginnings(&points) {
            for (point, words, is_second) in beginning.words {
                let node = &mut chain.nodes[there[point]];
                node.words = Cow::Owned(words);
                let is_place = beginning.clash.is_some_and(|(at, _)| at == point);
                node.from_second = is_second || node.from_second && !is_place;
            }
            // If the words are a place already, both numbers can be seen there.
            if let Some((point, [base, first, second])) = beginning.clash
                && known.insert(there[point])
            {
                places.push(DraftPlace {
                    node: Some(there[point]),
                    was: spoken(sides[0], base.as_slice()),
                    first: spoken(sides[1], first.as_slice()),
                    second: spoken(sides[2], second.as_slice()),
                    parts: [first, second].map(|part| part.into_iter().collect()),
                });
            }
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
            is_moved_in_first: false,
            from_second: false,
            deed: None,
            next: None,
        };
        let mut chain = Chain {
            nodes: vec![empty.clone()],
            of_base: vec![START; self.sides.base.parts.len()],
            of_first: vec![START; self.sides.first.parts.len()],
            skipped: None,
        };
        let mut last = START;
        for step in &self.by_first.steps {
            last = match *step {
                Step::Gone(was) => {
                    let node = Node {
                        base: Some(was),
                        kind: self.sides.base.parts[was].kind,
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
                        is_moved_in_first: matches!(origin, Origin::Moved(_))
                            || matches!(origin, Origin::Changed(c) if self.by_first.changes[c].is_moved),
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
                let node = &mut chain.nodes[chain.of_base[was]];
                node.second = Some(now);
                node.from_second |= self.sides.moved.contains(&now);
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
                if let Verdict::Mixed(words) = &self.verdicts[i]
                    && !is_left_out
                {
                    let node = &mut chain.nodes[stood];
                    node.deed = Some(deed);
                    if node.words != *words {
                        node.words = self.in_our_ends(words);
                        node.from_second = true;
                        node.second = change.now.first().copied();
                    }
                } else if is_left_out {
                    let first = version(&self.by_first, &change.was);
                    ask(
                        places,
                        DraftPlace {
                            node: first.first().map(|&part| chain.of_first[part]),
                            was: spoken(&self.sides.base, &change.was),
                            first: spoken(&self.sides.first, &first),
                            second: spoken(&self.sides.second, &change.now),
                            parts: [first, change.now.clone()],
                        },
                    );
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
    fn goes_elsewhere(&self, number: usize) -> bool {
        let change = &self.by_second.changes[number];
        // A new section can replace the line that went. Its heading
        // and the lines it brought along need their own spots.
        let follows_move = change.is_one_for_one()
            && {
                let now = change.now[0];
                matches!(self.sides.second.parts[now].kind, PieceKind::Heading(_))
                    && !matches!(
                        self.sides.base.parts[change.was[0]].kind,
                        PieceKind::Heading(_)
                    )
                    && self.sides.second.parts[now]
                        .words
                        .trim_start_matches('#')
                        .trim()
                        != self.sides.base.parts[change.was[0]].words.trim()
                    || now > 0
                        && matches!(self.by_second.origins[now - 1], Origin::Moved(was) if self.movable.contains(&was) && was + 1 != change.was[0])
            };
        (change.is_moved || follows_move)
            && matches!(self.by_first.fates[change.was[0]], Fate::Same(_))
            || self.only_second_moved(number)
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
            is_moved_in_first: false,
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
        let without_heading = self.without_heading();
        let mut twins = Twins::of(self, chain);
        twins.take_out(self, chain, &of_second, left_out);
        let moves = |now, was| self.movable.contains(&was) && !left_out.contains(&Deed::Part(now));
        // Even numbers are the lines already here, odd ones the gaps between them.
        // A heading can then move without a walk over every line below it.
        let mut section = vec![(0, None); chain.nodes.len()];
        let mut headings = BTreeMap::new();
        let mut shared = BTreeMap::new();
        for (i, at) in chain.in_order().enumerate() {
            let rank = 2 * (i + 1);
            section[at].0 = rank;
            let node = &chain.nodes[at];
            if node.is_there
                && matches!(node.kind, PieceKind::Heading(_))
                && !node.base.is_some_and(
                    |was| matches!(self.by_second.fates[was], Fate::Moved(now) if moves(now, was)),
                )
            {
                headings.insert(rank, at);
                // A heading the first writer added can split a section
                // without moving any of the lines that follow it.
                if node.base.is_some_and(|was| {
                    matches!(self.sides.base.parts[was].kind, PieceKind::Heading(_))
                }) {
                    shared.insert(rank, at);
                }
            }
        }
        let (mut here, mut heading) = (START, START);
        for (now, origin) in self.by_second.origins.iter().enumerate() {
            let kind = self.sides.second.parts[now].kind;
            // A neighbour that left this section can't take the next line along.
            let mut last = here;
            let mut placed = None;
            let deed = Deed::Part(now);
            match *origin {
                Origin::Changed(change) if of_second[now].is_none() => {
                    let was = self.by_second.changes[change].was[0];
                    let mut node = self.node_of_second(now, Deed::Change(change));
                    let is_one = self.by_second.changes[change].was.len() == 1;
                    node.base =
                        (is_one && self.by_second.changes[change].now[0] == now).then_some(was);
                    let before = chain.spot(last, &node);
                    twins.know(last, &node);
                    last = chain.put_behind(before, node);
                    placed = Some(before);
                    chain.of_base[was] = last;
                }
                Origin::Moved(was) => {
                    last = if moves(now, was) {
                        let (at, before) =
                            chain.take_along(&mut twins, places, last, was, now, deed);
                        placed = Some(before);
                        at
                    } else {
                        chain.of_base[was]
                    };
                }
                // A disputed move stays at the first writer's spot. The
                // lines that follow it mustn't move back there with it.
                Origin::Changed(c)
                    if self.by_second.changes[c].is_moved
                        && self.verdicts[c] == Verdict::Clash
                        && !matches!(kind, PieceKind::Heading(_)) =>
                {
                    continue;
                }
                Origin::Same(_) | Origin::Changed(_) => {
                    last = of_second[now].unwrap_or(last);
                }
                Origin::New => {
                    let node = self.node_of_second(now, deed);
                    let is_left_out = left_out.contains(&deed) || without_heading[now];
                    if !is_left_out && let Some(twin) = twins.find(self, now, twins.tables[last]) {
                        let twin = chain.of_first[twin];
                        chain.nodes[twin].second = Some(now);
                        last = twin;
                    } else {
                        let other = self.other_value(chain, &node);
                        if other.is_some() || is_left_out {
                            let part = &self.sides.second.parts[now];
                            ask(
                                places,
                                DraftPlace {
                                    node: other,
                                    was: None,
                                    first: other
                                        .map(|at| chain.nodes[at].words.clone().into_owned()),
                                    second: Some(part.words.to_owned()),
                                    parts: [
                                        other
                                            .and_then(|at| chain.nodes[at].first)
                                            .into_iter()
                                            .collect(),
                                        vec![now],
                                    ],
                                },
                            );
                            continue;
                        }
                        let before = chain.spot(last, &node);
                        twins.know(last, &node);
                        last = chain.put_behind(before, node);
                        placed = Some(before);
                    }
                }
            }
            let node = &chain.nodes[last];
            let is_heading = node.is_there && matches!(node.kind, PieceKind::Heading(_));
            let (rank, own) = section[placed.unwrap_or(last)];
            let mut home = own.unwrap_or_else(|| {
                headings
                    .range(..=rank)
                    .next_back()
                    .map_or(START, |(_, &at)| at)
            });
            if placed.is_some() {
                let gap = rank | 1;
                // Only the last heading in a gap heads the old lines behind it.
                // Each new line remembers which heading it actually followed.
                if is_heading {
                    if headings.get(&gap).is_none_or(|&at| at == home) {
                        headings.insert(gap, last);
                        shared.insert(gap, last);
                    }
                    home = last;
                }
                section.push((gap, Some(home)));
            }
            if matches!(kind, PieceKind::Heading(_)) {
                heading = if is_heading { last } else { home };
                here = last;
            } else if home == heading
                || (!node.is_new_in_first
                    && !node.is_moved_in_first
                    && (!is_heading
                        || node.words.trim_start_matches('#').trim()
                            == self.sides.second.parts[now].words.trim())
                    && shared
                        .range(..=rank)
                        .next_back()
                        .map_or(START, |(_, &at)| at)
                        == heading)
            {
                here = last;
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
pub(super) fn spoken(side: &Side, parts: &[usize]) -> Option<String> {
    let mut text = String::new();
    let mut before: Option<usize> = None;
    for &part in parts {
        if let Some(before) = before {
            let is_next = before + 1 == part;
            let gap = side.gaps[part];
            if is_next {
                text.push_str(gap);
            } else {
                text.push_str(&only_line_end(gap).unwrap_or("\n").repeat(2));
            }
        }
        text.push_str(side.parts[part].words);
        before = Some(part);
    }
    before.map(|_| text)
}

impl Work<'_, '_> {
    /// For each part of the second text, whether the first one took out the heading above it, and
    /// what it hangs on too. Something new would stand under another heading then, where nobody
    /// wrote it.
    fn without_heading(&self) -> Vec<bool> {
        let is_gone = |origin: &Origin| {
            let was = match *origin {
                Origin::Same(was) | Origin::Moved(was) => was,
                Origin::Changed(change) => self.by_second.changes[change].was[0],
                Origin::New => return None,
            };
            Some(match self.by_first.fates[was] {
                Fate::Changed(change) => self.by_first.changes[change].now.is_empty(),
                Fate::Same(_) | Fate::Moved(_) => false,
            })
        };
        let (mut hook, mut heading) = (None, None);
        let parts = self.sides.second.parts.iter();
        let each = parts.zip(&self.by_second.origins).map(|(part, origin)| {
            let is_lost = hook == Some(true) && heading == Some(true);
            let own = is_gone(origin);
            hook = own.or(hook);
            if matches!(part.kind, PieceKind::Heading(_)) {
                // A new one is left out like all that is new here, and what is below it too.
                heading = own.or(Some(is_lost));
            }
            is_lost
        });
        each.collect()
    }
}

// ---- What both wrote ----

/// The new parts of the first one, for finding those that the second one wrote too: the same
/// words at the same spot. The same words at two spots are two parts.
struct Twins {
    /// By their words and the part of the base before them, or behind them.
    before: HashMap<(u32, usize), VecDeque<usize>>,
    behind: HashMap<(u32, usize), VecDeque<usize>>,
    /// By their words alone: long ones, and properties.
    anywhere: HashMap<u32, VecDeque<usize>>,
    is_taken: Vec<bool>,
    of_second: Vec<Around>,
    /// The first row of the table that each node comes after, and `START` for none.
    tables: Vec<usize>,
    /// The same for each part of the first text.
    of_first: Vec<usize>,
}

/// Which parts of the base stand before and behind a part and stayed where they are.
#[derive(Debug, Clone, Copy)]
struct Around {
    before: usize,
    behind: usize,
}

fn around(compared: &Compared) -> Vec<Around> {
    let count = compared.origins.len();
    let end = compared.fates.len() + 1;
    let mut all = vec![
        Around {
            before: 0,
            behind: end
        };
        count
    ];
    let stands_for = |now: usize| match compared.origins[now] {
        Origin::Same(was) => Some((was + 1, was + 1)),
        Origin::Changed(change) if !compared.changes[change].is_moved => {
            let was = &compared.changes[change].was;
            Some((was[0] + 1, was[was.len() - 1] + 1))
        }
        _ => None,
    };
    let mut before = 0;
    for (now, one) in all.iter_mut().enumerate() {
        one.before = before;
        before = stands_for(now).map_or(before, |(_, last)| last);
    }
    let mut behind = end;
    for (now, one) in all.iter_mut().enumerate().rev() {
        one.behind = behind;
        behind = stands_for(now).map_or(behind, |(first, _)| first);
    }
    all
}

impl Twins {
    fn of(work: &Work, chain: &Chain) -> Self {
        let mut tables = vec![START; chain.nodes.len()];
        let mut table = START;
        for at in chain.in_order() {
            let node = &chain.nodes[at];
            if node.is_there && is_head(node) {
                table = at;
            }
            tables[at] = table;
        }
        let of_first = chain.of_first.iter().map(|&at| tables[at]).collect();
        let mut twins = Twins {
            before: HashMap::new(),
            behind: HashMap::new(),
            anywhere: HashMap::new(),
            is_taken: vec![false; work.by_first.origins.len()],
            of_second: around(&work.by_second),
            tables,
            of_first,
        };
        let around = around(&work.by_first);
        for (now, origin) in work.by_first.origins.iter().enumerate() {
            if !matches!(origin, Origin::New | Origin::Changed(_)) {
                continue;
            }
            let key = work.sides.keys[1][now];
            let part = &work.sides.first.parts[now];
            let Around { before, behind } = around[now];
            twins
                .before
                .entry((key, before))
                .or_default()
                .push_back(now);
            twins
                .behind
                .entry((key, behind))
                .or_default()
                .push_back(now);
            let is_long = part.words.len() >= LONG && part.kind != PieceKind::Row;
            if is_long || part.kind == PieceKind::Property {
                twins.anywhere.entry(key).or_default().push_back(now);
            }
        }
        twins
    }

    /// To be called before a new node is put into the chain, somewhere behind `hook`.
    fn know(&mut self, hook: usize, node: &Node) {
        let new = self.tables.len();
        let table = if is_head(node) {
            new
        } else {
            self.tables[hook]
        };
        self.tables.push(table);
    }

    /// The same part of the first text. Each counts once.
    fn find(&mut self, work: &Work, now: usize, table: usize) -> Option<usize> {
        let part = &work.sides.second.parts[now];
        let key = work.sides.keys[2][now];
        let is_change = matches!(work.by_second.origins[now], Origin::Changed(_));
        let is_row = part.kind == PieceKind::Row && !part.words.contains(['\n', '\r']);
        let Around { before, behind } = self.of_second[now];
        let lists = [
            self.before.get_mut(&(key, before)),
            self.behind.get_mut(&(key, behind)),
            self.anywhere.get_mut(&key),
        ];
        for list in lists.into_iter().flatten() {
            while list.front().is_some_and(|&twin| self.is_taken[twin]) {
                list.pop_front();
            }
            let Some(&twin) = list.front() else { continue };
            // If one wrote it in the stead of something and the other just wrote it, it takes
            // more than a short word to call it the same. And if each wrote it in the stead of
            // another part, it is two.
            let is_same = match (is_change, work.by_first.origins[twin]) {
                (true, Origin::Changed(_)) => false,
                (false, Origin::New) => true,
                _ => says_enough(part),
            };
            if is_same && (!is_row || self.of_first[twin] == table) {
                self.is_taken[twin] = true;
                return Some(twin);
            }
        }
        None
    }

    /// What the second one wrote in the stead of something, and the first one just wrote.
    fn take_out(
        &mut self,
        work: &Work,
        chain: &mut Chain,
        of_second: &[Option<usize>],
        left_out: &BTreeSet<Deed>,
    ) {
        for (now, origin) in work.by_second.origins.iter().enumerate() {
            let Origin::Changed(change) = *origin else {
                continue;
            };
            let Some(at) = of_second[now] else { continue };
            let is_done = work.verdicts[change] == Verdict::Do
                && !left_out.contains(&Deed::Change(change))
                && chain.nodes[at].second == Some(now);
            if is_done && let Some(twin) = self.find(work, now, self.tables[at]) {
                chain.nodes[at].is_there = false;
                let kept = chain.of_first[twin];
                chain.nodes[kept].base = chain.nodes[at].base;
                chain.nodes[kept].second = Some(now);
            }
        }
    }
}

// ---- Where something new goes ----

impl Chain<'_> {
    /// Behind which node something new goes that hangs on `before`. If the first one wrote
    /// something there too, that stands in front, unless the new one belongs closer: a row to
    /// its table, a point to its list, words to the heading above them.
    fn spot(&mut self, before: usize, new: &Node) -> usize {
        // Insert before the removed lines. A later part can still hang
        // on one of them. Remember the run for the next insertion here.
        let hook = &self.nodes[before];
        let close = closeness(hook, before == START, new);
        let skip = match self.skipped {
            Some((from, to)) if hook.next == Some(from) => to,
            _ => before,
        };
        let mut cursor = self.behind_the_whole(skip, new);
        let mut at = if cursor == skip { before } else { cursor };
        while let Some(next) = self.nodes[cursor].next {
            let node = &self.nodes[next];
            cursor = next;
            if !node.is_there && !matches!(node.kind, PieceKind::Heading(_)) {
                self.skipped = self.nodes[at].next.map(|first| (first, next));
                continue;
            }
            // A heading must leave a line moved to the end of this section in it.
            let other = closeness(hook, before == START, node);
            if !(node.is_new_in_first && close <= other || node.is_moved_in_first && close < other)
            {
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
    pub fn first_wrong(&self, again: &Side) -> Option<usize> {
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

    /// What the second one did closest to a part, first of all before it. What stands behind
    /// a heading or a sentence that nobody touched has nothing to do with it.
    pub fn nearest_deed(&self, wrong: usize, posts: Posts) -> Option<Deed> {
        let wrong = self.there.get(wrong).copied();
        let mut before = None;
        let mut is_behind = false;
        for at in self.chain.in_order() {
            let node = &self.chain.nodes[at];
            let deed = node.deed;
            let says_enough = posts == Posts::Any && words_of(&node.words).nth(2).is_some();
            let is_heading = matches!(node.kind, PieceKind::Heading(_));
            let is_post = deed.is_none() && node.is_there && (says_enough || is_heading);
            if is_behind && (before.is_some() || is_post) {
                break;
            }
            if is_post && Some(at) != wrong {
                before = None;
            }
            before = deed.or(before);
            is_behind |= Some(at) == wrong;
        }
        before
    }

    /// What the second one did to a part of the first text.
    pub fn deed_at(&self, part: usize) -> Option<Deed> {
        self.chain.nodes[self.chain.of_first[part]].deed
    }

    /// A move can leave one of the node's numbers behind. Take it from
    /// the comparison, before the list order and the removed nodes go away.
    pub fn sources(&self, work: &Work) -> super::law::Sources {
        let sides = [&work.sides.base, &work.sides.first, &work.sides.second];
        let mut old = vec![[None; 2]; sides[0].parts.len()];
        for (i, by) in [&work.by_first, &work.by_second].into_iter().enumerate() {
            for (base, fate) in by.fates.iter().enumerate() {
                // In a split only the first part takes the old number.
                // The other parts still have their own writer's numbers.
                let at = match *fate {
                    Fate::Same(at) | Fate::Moved(at) => Some(at),
                    Fate::Changed(c) if by.changes[c].was.len() == 1 => {
                        by.changes[c].now.first().copied()
                    }
                    _ => None,
                };
                old[sides[0].parts[base].original][i] =
                    at.map(|at| sides[i + 1].parts[at].original);
            }
        }
        let mut shared = vec![None; sides[1].parts.len()];
        for (c, change) in work.by_second.changes.iter().enumerate() {
            if work.verdicts[c] == Verdict::Done
                && !change.now.is_empty()
                && !change.is_one_for_one()
            {
                let ours = version(&work.by_first, &change.was);
                for (a, &b) in ours.into_iter().zip(&change.now) {
                    shared[a] = Some(b);
                }
            }
        }
        let rows = self
            .there
            .iter()
            .map(|&at| {
                let node = &self.chain.nodes[at];
                let base = node.base.map(|n| sides[0].parts[n].original);
                let [a, b] = base.map_or([None; 2], |n| old[n]);
                [
                    base,
                    node.first.map(|n| sides[1].parts[n].original).or(a),
                    node.second
                        .or_else(|| node.first.and_then(|n| shared[n]))
                        .map(|n| sides[2].parts[n].original)
                        .or(b),
                ]
            })
            .collect();
        super::law::Sources { rows, old }
    }

    pub fn finish(&self, cut: &[Piece]) -> Joined {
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
                    parts: place.parts.clone(),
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
    /// With which deed a part of the second text comes in.
    pub fn deed_of(&self, part: usize) -> Option<Deed> {
        match self.by_second.origins[part] {
            Origin::New | Origin::Moved(_) => Some(Deed::Part(part)),
            Origin::Changed(change) => Some(Deed::Change(change)),
            Origin::Same(_) => None,
        }
    }

    /// If one of them cut a paragraph in two, or made one of two, and then moved a half or wrote
    /// a lot into it, nobody can tell where that half is from. It is taken for something new, and
    /// its words are there once from each, or are back though the first one took them out. Gives
    /// back what the second one did there.
    pub fn said_twice(
        &self,
        draft: &Draft,
        left_out: &BTreeSet<Deed>,
        texts: [&str; 3],
    ) -> Vec<Deed> {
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
        let mut runs: HashSet<u64> = of_first.flat_map(|node| runs_of(&node.words)).collect();
        // What the first one took out or wrote anew.
        let changes = self.by_first.changes.iter();
        for was in changes.flat_map(|change| &change.was) {
            runs.extend(runs_of(self.sides.base.parts[*was].words));
        }
        let mut found: Vec<(u64, Deed)> = Vec::new();
        for node in there {
            let origin = node.second.map(|now| self.by_second.origins[now]);
            let is_new = match origin {
                Some(Origin::Changed(change)) => {
                    // One ticked it and the other wrote other words: both meant the same box.
                    let is_mixed = matches!(self.verdicts[change], Verdict::Mixed(_));
                    !is_mixed && !self.only_second_moved(change)
                }
                other => other == Some(Origin::New),
            };
            if let Some(deed) = node.deed.filter(|_| node.from_second && is_new) {
                let both = runs_of(&node.words).filter(|run| runs.contains(run));
                found.extend(both.map(|run| (run, deed)));
            }
        }
        if found.is_empty() {
            return Vec::new();
        }
        // Common phrases are in many places. These are the words of one place in the base. The
        // second one still has them once, and the first one too or not at all.
        let mut counts: HashMap<u64, [usize; 3]> =
            found.iter().map(|(run, _)| (*run, [0; 3])).collect();
        for (side, text) in texts.into_iter().enumerate() {
            for run in runs_of(text) {
                if let Some(count) = counts.get_mut(&run) {
                    count[side] += 1;
                }
            }
        }
        found.retain(|(run, _)| matches!(counts[run], [1, 0 | 1, 1]));
        found.into_iter().map(|(_, deed)| deed).collect()
    }
}
