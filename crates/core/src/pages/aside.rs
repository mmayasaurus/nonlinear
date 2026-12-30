//! Sections that have to be put to the writer together. Work in the
//! original order, before the join lines up lists by their headings.

use super::compare::{Compared, Fate, Side};
use super::join::{Groups, Sides};
use super::pieces::PieceKind;

pub(super) struct Sections {
    /// Which group each part belongs to, on the three pages.
    pub group: [Vec<usize>; 3],
    pub ask: Vec<bool>,
}

impl Sections {
    pub fn of(sides: &Sides, by: [&Compared; 2]) -> Self {
        let pages = [&sides.base, &sides.first, &sides.second];
        let heading = |page: &Side, at: usize| matches!(page.parts[at].kind, PieceKind::Heading(_));
        // A heading that went on one page leaves the two sections together.
        // A new heading splits a section, so keep both halves together too.
        let mut missing = Vec::new();
        let mut cuts = [const { Vec::new() }; 3];
        for was in 0..pages[0].parts.len() {
            if !heading(pages[0], was) {
                continue;
            }
            let at = [0, 1].map(|i| {
                let side = by[i];
                let n = match side.fates[was] {
                    Fate::Same(n) | Fate::Moved(n) => n,
                    Fate::Changed(c) if side.changes[c].is_one_for_one() => side.changes[c].now[0],
                    _ => return None,
                };
                heading(pages[i + 1], n).then_some(n)
            });
            if let [Some(a), Some(b)] = at {
                for (list, at) in cuts.iter_mut().zip([was, a, b]) {
                    list.push(at);
                }
            } else {
                missing.push((was, at));
            }
        }
        // Number by position. A heading carried to another position will
        // join its old and new sections just as a line does.
        let count = cuts[0].len() + 1;
        let mut groups = Groups::new(count);
        let mut moved = vec![[false; 2]; count];
        let mut boundary = vec![[false; 2]; count];
        let mut extra = pages.map(|page| vec![false; page.parts.len()]);
        let mut group = [0, 1, 2].map(|i| {
            cuts[i].sort_unstable();
            let mut section = 0;
            (0..pages[i].parts.len())
                .map(|at| {
                    if cuts[i].get(section) == Some(&at) {
                        section += 1;
                    } else if heading(pages[i], at) {
                        extra[i][at] = true;
                    }
                    section
                })
                .collect::<Vec<_>>()
        });
        for (was, at) in missing {
            for (i, now) in at.into_iter().enumerate() {
                if let Some(n) = now {
                    extra[i + 1][n] = false;
                } else {
                    moved[group[0][was]][i] = true;
                }
            }
        }
        // A swap of two short lines can compare as two rewrites.
        // The exact words still tell us that the order changed.
        let once = |keys: &[u32]| {
            let mut positions = std::collections::HashMap::new();
            for (at, &key) in keys.iter().enumerate() {
                positions
                    .entry(key)
                    .and_modify(|p| *p = None)
                    .or_insert(Some(at));
            }
            positions
        };
        let old = once(&sides.keys[0]);
        let mut through = vec![0; count];
        for (i, side) in by.into_iter().enumerate() {
            let j = i + 1;
            for (at, &added) in extra[j].iter().enumerate() {
                if added {
                    moved[group[j][at]][i] = true;
                }
            }
            let mut last = vec![0; count];
            let mut link = |was: usize, now: usize| {
                let (from, to) = (group[0][was], group[j][now]);
                if from != to {
                    groups.unite(from, to);
                    moved[from][i] = true;
                    moved[to][i] = true;
                    if heading(pages[0], was) {
                        boundary[from][i] = true;
                        let start = from.min(to);
                        through[start] = through[start].max(from.max(to));
                    }
                } else {
                    moved[from][i] |= now < last[from];
                    last[from] = last[from].max(now);
                    if heading(pages[0], was) && heading(pages[j], now) {
                        boundary[from][i] |= sides.keys[0][was] != sides.keys[j][now];
                    }
                }
            };
            let new = once(&sides.keys[j]);
            for (was, fate) in side.fates.iter().enumerate() {
                match *fate {
                    Fate::Same(now) | Fate::Moved(now) => link(was, now),
                    Fate::Changed(c) => {
                        let change = &side.changes[c];
                        let key = sides.keys[0][was];
                        if old[&key].is_some()
                            && let Some(&Some(now)) = new.get(&key)
                        {
                            link(was, now);
                        }
                        // A heading can move past an edit that stayed in order.
                        // Keep the two sections together if the words match,
                        // even when only some of them stayed.
                        if let Some(&now) = change.now.first()
                            && (change.by_words
                                || group[0][was] == group[j][now]
                                || heading(pages[0], was)
                                || super::compare::says(&pages[0].parts[was])
                                    == super::compare::says(&pages[j].parts[now]))
                        {
                            link(was, now);
                            if was == change.was[0] {
                                for &other in &change.now[1..] {
                                    link(was, other);
                                }
                            }
                        }
                    }
                }
            }
        }
        // A heading ends the preceding section too. Independent changes
        // of two titles alone don't change where either list stands.
        let mut end = 0;
        for n in 1..count {
            end = end.max(through[n - 1]);
            if n <= end
                || (0..2).any(|i| {
                    boundary[n][i] && (moved[n - 1][1 - i] || moved[n][i] && boundary[n - 1][1 - i])
                })
            {
                groups.unite(n - 1, n);
            }
        }
        let mut touched = vec![[false; 2]; count];
        for n in 0..count {
            for i in 0..2 {
                touched[groups.top(n)][i] |= moved[n][i] || boundary[n][i];
            }
        }
        for parts in &mut group {
            for n in parts {
                *n = groups.top(*n);
            }
        }
        let ask = touched
            .into_iter()
            .map(|both| both == [true, true])
            .collect();
        Self { group, ask }
    }

    // Restoring a section can bring back a passage that moved elsewhere.
    // Ask about both ends of that move together.
    pub fn link_copies(&mut self, copies: Vec<[usize; 3]>) -> bool {
        let mut changed = false;
        let mut groups = Groups::new(self.ask.len());
        for [old, a, b] in copies {
            let from = self.group[0][old];
            changed |= !self.ask[from] || self.group[1][a] != from || self.group[2][b] != from;
            groups.unite(from, self.group[1][a]);
            groups.unite(from, self.group[2][b]);
            self.ask[from] = true;
        }
        for page in &mut self.group {
            for group in page {
                let top = groups.top(*group);
                self.ask[top] |= self.ask[*group];
                *group = top;
            }
        }
        changed
    }

    pub fn asked(&self, page: usize, at: usize) -> bool {
        self.ask[self.group[page][at]]
    }

    /// Collect all three versions in page order, once for each question.
    pub fn questions(&self) -> Vec<[Vec<usize>; 3]> {
        if !self.ask.contains(&true) {
            return Vec::new();
        }
        let mut parts = vec![[const { Vec::new() }; 3]; self.ask.len()];
        for (i, page) in self.group.iter().enumerate() {
            for (at, &g) in page.iter().enumerate() {
                if self.ask[g] {
                    parts[g][i].push(at);
                }
            }
        }
        parts
            .into_iter()
            .filter(|[_, a, b]| !a.is_empty() || !b.is_empty())
            .collect()
    }
}
