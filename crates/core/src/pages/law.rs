//! Check each line against its sources, in the original order of the three pages.
use std::collections::BTreeMap;
use std::mem::discriminant;
use std::ops::Range;

use super::compare::{Side, says, tick};
use super::join::Place;
use super::pieces::PieceKind;

#[derive(Default, Clone)]
pub(super) struct Sources {
    /// Base, first and second part for each part written, without the gaps.
    pub rows: Vec<[Option<usize>; 3]>,
    /// Also keep the destinations of lines that didn't make it into the draft.
    pub old: Vec<[Option<usize>; 2]>,
}

pub(super) fn wrong(
    pages: [&Side; 4],
    questions: &[Place],
    sources: &Sources,
) -> Option<[Range<usize>; 4]> {
    let [base, first, second, now] = pages;
    let mut spans = pages.map(|page| page.parts.len()..0);
    let mut mark = |i: usize, at: usize| {
        spans[i].start = spans[i].start.min(at);
        spans[i].end = spans[i].end.max(at + 1);
    };
    if sources.rows.len() != now.parts.len() || sources.old.len() != base.parts.len() {
        return Some(pages.map(|p| 0..p.parts.len()));
    }
    let mut named = [first, second].map(|side| vec![false; side.parts.len()]);
    for q in questions {
        for (parts, named) in q.parts.iter().zip(&mut named) {
            for &at in parts {
                named[at] = true;
            }
        }
    }
    let mut saved = [base, first, second].map(|side| vec![None; side.parts.len()]);
    for (n, row) in sources.rows.iter().enumerate() {
        for (i, &at) in row.iter().enumerate() {
            if let Some(at) = at {
                let Some(place) = saved[i].get_mut(at) else {
                    return Some(pages.map(|p| 0..p.parts.len()));
                };
                if let Some(other) = place.replace(n) {
                    mark(3, other);
                    mark(3, n);
                    mark(i, at);
                }
            }
        }
    }
    // Number a heading by its position in the result. A removed heading
    // leaves the lines below it with the last surviving heading above it.
    let heading = |i: usize, at: usize| matches!(pages[i].parts[at].kind, PieceKind::Heading(_));
    let homes = [0, 1, 2].map(|i| {
        let mut home = None;
        saved[i]
            .iter()
            .enumerate()
            .map(|(at, &pos)| {
                if heading(i, at) {
                    if pos.is_some_and(|p| heading(3, p)) {
                        home = pos;
                    } else if i != 0 && named[i - 1][at] {
                        // A disputed heading isn't a deletion. Its new lines
                        // mustn't silently fall under the previous heading.
                        home = Some(now.parts.len());
                    }
                }
                home
            })
            .collect::<Vec<_>>()
    });
    // An absent line must have been taken out. Only the unchanged
    // counterpart can go with it without a question.
    for (was, &[a, b]) in sources.old.iter().enumerate() {
        let kept = saved[0][was];
        if let [Some(x), Some(y)] = [a, b]
            && kept.is_none()
            && !named[0][x]
            && !named[1][y]
        {
            mark(0, was);
        }
        for (i, at) in [a, b].into_iter().enumerate() {
            let Some(at) = at else { continue };
            if let Some(pos) = saved[i + 1][at] {
                if Some(pos) != kept && !named[i][at] {
                    mark(0, was);
                    mark(3, pos);
                }
            } else {
                let part = &pages[i + 1].parts[at];
                named[i][at] |= says(part) == says(&base.parts[was])
                    && tick(part.kind) == tick(base.parts[was].kind);
            }
        }
    }
    for i in [1, 2] {
        for (at, pos) in saved[i].iter().enumerate() {
            if pos.is_none() && !named[i - 1][at] {
                mark(i, at);
            }
        }
    }
    let mut above = [None; 2];
    let mut order = Vec::new();
    for (n, &[was, a, b]) in sources.rows.iter().enumerate() {
        let asked = a.is_some_and(|p| named[0][p]) || b.is_some_and(|p| named[1][p]);
        let part = &now.parts[n];
        let from = [0, 1, 2].map(|i| sources.rows[n][i].map(|at| &pages[i].parts[at]));
        let words = from.map(|p| p.map(|p| (discriminant(&p.kind), says(p))));
        let ticks = from.map(|p| p.and_then(|p| tick(p.kind)));
        // The tick and the words can come from different writers.
        let take = |unchanged| {
            if !asked && (a.is_none() || unchanged && b.is_some()) {
                2
            } else {
                1
            }
        };
        let clash = a.is_some()
            && b.is_some()
            && words[0] != words[1]
            && words[0] != words[2]
            && words[1] != words[2];
        if !asked && (clash || was.is_some() && (a.is_none() || b.is_none()))
            || words[take(words[0] == words[1])].as_ref()
                != Some(&(discriminant(&part.kind), says(part)))
            || ticks[take(ticks[0] == ticks[1])] != tick(part.kind)
        {
            mark(3, n);
        }
        if heading(3, n) {
            crossed(&order, |at| mark(3, at));
            for (i, at) in [a, b].into_iter().enumerate() {
                if at.is_some_and(|p| heading(i + 1, p)) || was.is_some_and(|w| heading(0, w)) {
                    above[i] = Some(n);
                }
            }
            order.clear();
            continue;
        }
        if asked {
            continue;
        }
        let old = was.map(|p| homes[0][p]);
        let homes = [a.map(|p| homes[1][p]), b.map(|p| homes[2][p])].map(|home| {
            if old.is_some() && home == Some(Some(now.parts.len())) {
                old
            } else {
                home
            }
        });
        // Look past a heading only the other writer added. When a line
        // changed sections, the writer who moved it chooses its new home.
        let moved = homes.map(|h| h.is_some() && old.is_some() && h != old);
        let split = homes.map(|h| {
            h.flatten()
                .and_then(|p| sources.rows.get(p))
                .is_some_and(|row| row[0].is_none_or(|w| !heading(0, w)))
        });
        let both_new = was.is_none() && a.is_some() && b.is_some();
        for i in 0..2 {
            if both_new && homes[1 - i] == Some(above[1 - i]) {
                continue;
            }
            if (!moved[1 - i] || moved[i] && (!split[i] || split[1 - i]))
                && homes[i].is_some_and(|h| h != above[i])
            {
                mark(3, n);
            }
        }
        order.push((n, a, b));
    }
    crossed(&order, |at| mark(3, at));
    for n in spans[3].clone() {
        for (i, &at) in sources.rows[n].iter().enumerate() {
            if let Some(at) = at {
                spans[i].start = spans[i].start.min(at);
                spans[i].end = spans[i].end.max(at + 1);
            }
        }
    }
    spans.iter().any(|s| !s.is_empty()).then_some(spans)
}

/// In each direction keep only pairs that reach further in at least
/// one writer's order. By increasing first number the second decreases,
/// so one lookup finds any reversal. Each pair leaves the map at most once.
fn crossed(lines: &[(usize, Option<usize>, Option<usize>)], mut mark: impl FnMut(usize)) {
    for back in [false, true] {
        let mut high = BTreeMap::new();
        let mut all = [None; 2];
        let mut alone = [None; 2];
        for i in 0..lines.len() {
            let (at, a, b) = lines[if back { lines.len() - 1 - i } else { i }];
            let [x, y] = [a, b].map(|p| p.map(|n| if back { usize::MAX - n } else { n }));
            for (j, n) in [x, y].into_iter().enumerate() {
                if let Some(n) = n {
                    let single = x.is_none() || y.is_none();
                    let last = if single { all[j] } else { alone[j] };
                    if last > Some(n) {
                        mark(at);
                    }
                    all[j] = all[j].max(Some(n));
                    if single {
                        alone[j] = alone[j].max(Some(n));
                    }
                }
            }
            let (Some(x), Some(y)) = (x, y) else { continue };
            if high.range(x..).next().is_some_and(|(_, &p)| p > y) {
                mark(at);
                continue;
            }
            while let Some((&key, &p)) = high.range(..x).next_back() {
                if p > y {
                    break;
                }
                high.remove(&key);
            }
            high.insert(x, y);
        }
    }
}
