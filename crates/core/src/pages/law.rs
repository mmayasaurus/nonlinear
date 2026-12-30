//! Read the four pages as written. No matches or moves from the draft.
use std::collections::{HashMap, HashSet};
use std::ops::Range;

use super::compare::{Side, says};
use super::join::Place;
use super::pieces::PieceKind;
use super::places::{Heading, words};

struct Line {
    part: usize,
    home: usize,
    key: usize,
}

/// The stretches to put to the owner if a line changed sections or two
/// lines changed order without either writer saying so.
pub(super) fn wrong(
    pages: [&Side; 4],
    homes: &[Vec<Heading>; 4],
    questions: &[Place],
    transfers: &HashSet<&str>,
    order_questions: &mut Vec<[[usize; 4]; 2]>,
) -> Option<[Range<usize>; 4]> {
    let mut named = pages.map(|page| vec![false; page.parts.len()]);
    for question in questions {
        for (i, parts) in question.parts.iter().enumerate() {
            for &at in parts {
                if let Some(mark) = named[i + 1].get_mut(at) {
                    *mark = true;
                }
            }
        }
    }
    let mut titles = HashMap::from([(None, 0)]);
    let mut alternatives = HashMap::new();
    let mut replaced = HashMap::new();
    for q in questions {
        if let [[a], [b]] = q.parts.each_ref().map(Vec::as_slice)
            && matches!(pages[1].parts[*a].kind, PieceKind::Heading(_))
            && matches!(pages[2].parts[*b].kind, PieceKind::Heading(_))
        {
            alternatives.insert(homes[2][*b], homes[1][*a]);
            if let Some(was) = &q.was {
                replaced.insert(was.as_str(), homes[1][*a]);
            }
        }
    }
    let mut split = HashMap::new();
    let mut promoted = HashMap::new();
    let mut rows = [const { Vec::new() }; 4];
    let mut keys = HashMap::new();
    let mut positions: Vec<[Vec<usize>; 4]> = Vec::new();
    // Number the surviving headings first. A missing heading leaves its
    // lines under the last one above it that still stands.
    for i in [3, 0, 1, 2] {
        let mut home = 0;
        for (at, part) in pages[i].parts.iter().enumerate() {
            let above = home;
            let heading = matches!(part.kind, PieceKind::Heading(_));
            if heading {
                let mut title = homes[i][at];
                if i == 0 {
                    title = replaced.get(part.words).copied().unwrap_or(title);
                }
                if i == 2 {
                    title = alternatives.get(&title).copied().unwrap_or(title);
                }
                if i == 3 {
                    let next = titles.len();
                    titles.insert(title, next);
                    split.insert(next, above);
                }
                if let Some(&id) = titles.get(&title) {
                    home = id;
                    if i == 0 {
                        split.remove(&id);
                    }
                    if i == 3
                        && let Some((name, _, _)) = title
                    {
                        promoted.insert(name, id);
                    }
                }
            }
            for text in says(part).lines().map(str::trim).filter(|s| !s.is_empty()) {
                let key = *keys.entry(text.to_owned()).or_insert_with(|| {
                    positions.push(Default::default());
                    positions.len() - 1
                });
                positions[key][i].push(rows[i].len());
                rows[i].push(Line {
                    part: at,
                    home: if heading { above } else { home },
                    key,
                });
            }
        }
    }

    // Several new headings in a row all divide the same old section.
    for id in 1..titles.len() {
        if let Some(&parent) = split.get(&id)
            && let Some(&above) = split.get(&parent)
        {
            split.insert(id, above);
        }
    }
    // A new heading can divide a section in two. A line behind an
    // unchanged neighbour follows the split, even on the unsplit page.
    // A line that changed order as well as heading was moved on its own.
    let mut inherited = vec![None; positions.len()];
    for (i, side) in [(1, &rows[1]), (2, &rows[2])] {
        let mut furthest = HashMap::new();
        for line in side {
            if matches!(pages[i].parts[line.part].kind, PieceKind::Heading(_)) {
                continue;
            }
            if let &[at] = positions[line.key][0].as_slice() {
                let h = rows[0][at].home;
                let last = furthest.entry(h).or_insert(0);
                if split.get(&line.home) == Some(&h) && at >= *last {
                    inherited[line.key] = Some(line.home);
                }
                *last = (*last).max(at);
            }
        }
    }
    let [base, left, right, _] = &mut rows;
    for (i, side) in [(1, left), (2, right)] {
        let mut side_parts = vec![0; pages[i].parts.len()];
        for (j, row) in side.iter().enumerate() {
            side_parts[row.part] = j;
        }
        let mut section = 0;
        let mut here = 0;
        for (j, line) in side.iter_mut().enumerate() {
            let part = &pages[i].parts[line.part];
            if line.home != section {
                section = line.home;
                here = section;
            }
            let location = &positions[line.key];
            if location[0].is_empty()
                || matches!(location[0].as_slice(), &[at] if base[at].home != section)
            {
                line.home = here;
            }
            if let Some(h) = inherited[line.key]
                && split.get(&h) == Some(&section)
            {
                here = h;
            } else if location[0].is_empty()
                && let Some(old) = base.get(j)
                && positions[old.key][i].is_empty()
                && let Some(h) = inherited[old.key]
                && split.get(&h) == Some(&section)
            {
                here = h;
                line.home = h;
            } else if side_parts[line.part] == j
                && let Some(&id) = promoted.get(part.words)
                && split.get(&id) == Some(&section)
            {
                here = id;
            }
        }
    }

    let mut spans = pages.map(|page| page.parts.len()..0);
    let mut last: HashMap<usize, Vec<[usize; 4]>> = HashMap::new();
    let mut repeated: HashMap<_, [Vec<usize>; 4]> = HashMap::new();
    let mut seen = vec![false; positions.len()];
    for (key, locations) in positions.iter().enumerate() {
        if locations.iter().any(|v| v.len() > 1) {
            for i in 0..4 {
                for &at in &locations[i] {
                    let home = rows[i][at].home;
                    repeated.entry((key, home)).or_default()[i].push(at);
                }
            }
        }
    }
    // A copy left elsewhere can't stand for one moved to two different
    // sections. Look for an empty destination as well as an extra copy.
    let mut missing = HashSet::new();
    for (&(key, _), at) in &repeated {
        let [old, a, b, now] = at.each_ref().map(Vec::len);
        if now < super::places::bounds(old, a, b).0
            && positions[key]
                .iter()
                .all(|v| v.len() == positions[key][0].len())
            && [1, 2]
                .iter()
                .all(|&i| at[i].iter().all(|&j| !named[i][rows[i][j].part]))
        {
            missing.insert(key);
        }
    }
    let mut copies = HashMap::new();
    let transferred: Vec<_> = pages[3]
        .parts
        .iter()
        .map(|part| {
            !transfers.is_empty()
                && matches!(part.kind, PieceKind::Item { .. })
                && transfers.contains(words(part).as_str())
        })
        .collect();
    for line in &rows[3] {
        let home = line.home;
        let local = repeated.get(&(line.key, home));
        let at = local.unwrap_or(&positions[line.key]);
        let part = &pages[3].parts[line.part];
        if matches!(part.kind, PieceKind::Heading(_))
            && !split.contains_key(&titles[&homes[3][line.part]])
        {
            continue;
        }
        let mut copy = 0;
        if local.is_some() {
            let n = copies.entry((line.key, home)).or_insert(0);
            copy = *n;
            *n += 1;
        }
        if transferred[line.part]
            || [1, 2]
                .iter()
                .any(|&i| at[i].get(copy).is_some_and(|&j| named[i][rows[i][j].part]))
        {
            continue;
        }
        let [old, a, b, n] = at.each_ref().map(Vec::len);
        let wrong = if local.is_some() && (old != n || a != n || b != n) {
            // A question can keep a writer's copy in its own section.
            // An extra copy or a move between sections still needs a look.
            (n > a.max(b) || [old, a, b, n] != positions[line.key].each_ref().map(Vec::len))
                && n > super::places::bounds(old, a, b).1
        } else {
            let [old, a, b] = [0, 1, 2].map(|i| at[i].get(copy).map(|&j| rows[i][j].home));
            match (old, a, b) {
                (Some(h), Some(x), Some(y)) if x == h && y == h => {
                    let order = [0, 1, 2, 3].map(|i| at[i][copy]);
                    // Only the furthest positions matter. Bound the cost on
                    // a long shuffle by keeping their upper bounds when in doubt.
                    let high = last.entry(h).or_default();
                    let crossed = high
                        .iter()
                        .find(|p| (0..3).all(|i| order[i] < p[i]))
                        .copied();
                    high.retain(|p| (0..3).any(|i| p[i] > order[i]));
                    if high.len() < 32 {
                        high.push(order);
                    } else {
                        for i in 0..3 {
                            high[0][i] = high[0][i].max(order[i]);
                        }
                    }
                    if let Some(other) = crossed
                        && order_questions.last().is_none_or(|p| p[0][3] != line.part)
                    {
                        order_questions.push(
                            [order, other].map(|pair| [0, 1, 2, 3].map(|i| rows[i][pair[i]].part)),
                        );
                    }
                    home != h
                }
                (Some(h), Some(x), Some(y)) if x != h && y != h => {
                    let root = |t| split.get(&t).copied().unwrap_or(t);
                    if root(x) == h && root(y) == h {
                        home != x && home != y
                    } else if root(x) == h {
                        home != y
                    } else if root(y) == h {
                        home != x
                    } else {
                        x != y || home != x
                    }
                }
                (Some(h), Some(x), Some(y)) => home != if x == h { y } else { x },
                (_, Some(x), Some(y)) => home != x && home != y,
                (_, Some(x), _) | (_, _, Some(x)) => home != x,
                _ => false,
            }
        };
        if (wrong || missing.contains(&line.key)) && !seen[line.key] {
            seen[line.key] = true;
            for i in 0..4 {
                for &j in &positions[line.key][i] {
                    let pos = rows[i][j].part;
                    spans[i].start = spans[i].start.min(pos);
                    spans[i].end = spans[i].end.max(pos + 1);
                }
            }
        }
    }
    (!spans[3].is_empty()).then_some(spans)
}
