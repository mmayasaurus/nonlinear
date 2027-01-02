//! Two versions of a page beside each other, in stretches that begin at the same height.
use nonlinear_wire::{PageCompare, PageStretch, StretchPlace};

use super::compare::{Compared, Fate, Names, Origin, Side, compare, plain_ends, quotes};
use super::pieces::PieceKind;
use super::{pieces, tree::find, write::version};
use crate::views::shown;
use crate::{Actor, CoreError, Ctx, Store};

/// A text with where each of its parts begins.
struct Text<'t> {
    text: &'t str,
    side: Side<'t>,
    from: Vec<usize>,
}

impl<'t> Text<'t> {
    fn of(text: &'t str) -> Self {
        let cut = pieces(text);
        let side = Side::from_pieces(text, &cut);
        let from = side
            .parts
            .iter()
            .map(|part| cut[part.piece as usize].from)
            .collect();
        Text { text, side, from }
    }

    fn at(&self, part: usize) -> usize {
        self.from.get(part).copied().unwrap_or(self.text.len())
    }

    /// Whether both halves still mean the same if the text is cut before this part. A row without
    /// its head is no table any more, and a point cut from its list begins another one.
    fn can_cut(&self, part: usize) -> bool {
        let Some(next) = self.side.parts.get(part) else {
            return true;
        };
        let Some(before) = part.checked_sub(1).map(|i| &self.side.parts[i]) else {
            return true;
        };
        let stands_alone = |kind| matches!(kind, PieceKind::Heading(_) | PieceKind::Rule);
        let in_list = |kind| matches!(kind, PieceKind::Item { .. });
        if next.words.starts_with([' ', '\t'])
            || (in_list(before.kind) && in_list(next.kind))
            || before.kind == PieceKind::Property && next.kind == PieceKind::Property
            || (quotes(before.words) > 0 && quotes(next.words) > 0)
        {
            return false;
        }
        // Without a blank line a paragraph still goes on.
        self.side.gaps[part].matches('\n').count() > 1
            || stands_alone(before.kind)
            || stands_alone(next.kind)
    }

    fn line(&self, from: usize, part: usize) -> u32 {
        let lines = self.text[from..self.at(part)].matches('\n').count();
        lines.try_into().unwrap_or(u32::MAX)
    }
}

/// Links and footnotes are looked up in the whole text, so it can't be shown in parts.
fn looks_up(text: &str) -> bool {
    text.lines()
        .any(|line| line.trim_start().starts_with('[') && line.contains("]:"))
}

/// The parts that belong together, in the order of both texts.
fn together(diff: &Compared) -> Vec<(usize, usize)> {
    let stayed = |i: usize| match diff.fates[i] {
        Fate::Same(j) => Some(j),
        _ => None,
    };
    let count = diff.fates.len();
    // The next one that stayed, seen from each part. Whatever is put between must not pass it.
    let mut limit = vec![usize::MAX; count + 1];
    for i in (0..count).rev() {
        limit[i] = stayed(i).unwrap_or(limit[i + 1]);
    }
    let mut pairs: Vec<(usize, usize)> = Vec::new();
    for i in 0..count {
        let j = match diff.fates[i] {
            Fate::Same(j) => j,
            Fate::Changed(n) if diff.changes[n].is_one_for_one() => diff.changes[n].now[0],
            _ => continue,
        };
        if pairs.last().is_none_or(|(_, last)| *last < j) && j <= limit[i] {
            pairs.push((i, j));
        }
    }
    pairs
}

/// `writers` says who wrote each part of the newer text.
pub(super) fn stretches(was: &str, now: &str, writers: &[String]) -> Vec<PageStretch> {
    let (old, new) = (Text::of(was), Text::of(now));
    let mut names = Names::default();
    let (old_keys, new_keys) = (names.of(&old.side), names.of(&new.side));
    let diff = compare(&old.side, &old_keys, &new.side, &new_keys);
    let ends = (old.side.parts.len(), new.side.parts.len());
    let mut cuts = Vec::new();
    if !looks_up(was) && !looks_up(now) {
        for (i, j) in together(&diff) {
            for (i, j) in [(i, j), (i + 1, j + 1)] {
                if old.can_cut(i) && new.can_cut(j) {
                    cuts.push((i, j));
                }
            }
        }
    }
    cuts.push(ends);
    let mut all: Vec<PageStretch> = Vec::new();
    // Where the last stretch began, to put the same words behind it into it.
    let mut begins = (0, 0);
    let mut from = (0, 0);
    for to in cuts {
        if to == from {
            continue;
        }
        let places = places(&old, &new, &diff, writers, from, to);
        let goes_on = places.is_empty() && all.last().is_some_and(|last| last.places.is_empty());
        if goes_on {
            all.pop();
        } else {
            begins = from;
        }
        let part = |text: &Text, from, to| {
            (from < to).then(|| text.text[text.at(from)..text.at(to)].to_owned())
        };
        all.push(PageStretch {
            was: part(&old, begins.0, to.0),
            now: part(&new, begins.1, to.1),
            places,
        });
        from = to;
    }
    all
}

fn places(
    old: &Text,
    new: &Text,
    diff: &Compared,
    writers: &[String],
    from: (usize, usize),
    to: (usize, usize),
) -> Vec<StretchPlace> {
    let gone = |i: usize| {
        (
            old.side.parts[i].words.to_owned(),
            old.line(old.at(from.0), i),
        )
    };
    // The other text of a part, if it was changed into it in this very stretch.
    let became = |change: usize| {
        let change = &diff.changes[change];
        let is_here = change.is_one_for_one()
            && (from.0..to.0).contains(&change.was[0])
            && (from.1..to.1).contains(&change.now[0]);
        is_here.then(|| change.was[0])
    };
    let mut places: Vec<StretchPlace> = (from.1..to.1)
        .filter_map(|j| {
            let before = match diff.origins[j] {
                Origin::Same(_) => return None,
                Origin::Changed(n) => became(n).map(gone),
                Origin::Moved(_) | Origin::New => None,
            };
            let (was, was_line) = before.unzip();
            Some(StretchPlace {
                was,
                was_line: was_line.unwrap_or(0),
                now: Some(new.side.parts[j].words.to_owned()),
                now_line: new.line(new.at(from.1), j),
                by: writers.get(j).cloned(),
            })
        })
        .collect();
    places.extend((from.0..to.0).filter_map(|i| {
        let is_shown = match diff.fates[i] {
            Fate::Same(_) => true,
            Fate::Changed(n) => became(n).is_some(),
            Fate::Moved(_) => false,
        };
        let (was, was_line) = gone(i);
        (!is_shown).then_some(StretchPlace {
            was: Some(was),
            was_line,
            now: None,
            now_line: 0,
            by: None,
        })
    }));
    places
}

impl Store {
    /// An older version of a page beside the page as it is now, for the window.
    pub fn page_compare(
        &self,
        ctx: &Ctx,
        page: i64,
        number: u32,
    ) -> Result<PageCompare, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can compare versions here. Read each one with non page.".into(),
            ));
        }
        self.read(|c| {
            find(c, ctx, page, self.now(), false)?;
            let was = version(c, page, Some(number))?;
            let now = version(c, page, None)?;
            let writers = now
                .writers
                .into_iter()
                .map(|author| shown(c, author))
                .collect::<Result<Vec<_>, _>>()?;
            Ok(PageCompare {
                version: number,
                stretches: stretches(&plain_ends(&was.text), &plain_ends(&now.text), &writers),
                sha: now.sha,
            })
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_stretch_never_cuts_a_table_or_a_list_and_leaves_no_word_out() {
        let was = "First has to wait.\n\nSame.\n\n# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n\nGoes away.\n\nStays, too.\n\n- [x] one\n- [x] two\n";
        let now = "First is told who has it.\n\nSame.\n\n# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| new | row |\n| 3 | 4 |\n\nStays, too.\n\n- [x] one\n- [x] two\n- [ ] three\n";
        let count = pieces(now)
            .iter()
            .filter(|p| p.kind != PieceKind::Gap)
            .count();
        let mut writers = vec!["owner".to_owned(); count];
        writers[5] = "agent-a".into();
        let all = stretches(was, now, &writers);
        let whole = |of: fn(&PageStretch) -> &Option<String>| {
            all.iter()
                .filter_map(|s| of(s).as_deref())
                .collect::<String>()
        };
        assert_eq!(whole(|s| &s.was), was);
        assert_eq!(whole(|s| &s.now), now);
        let table = all
            .iter()
            .find(|s| s.now.as_deref().is_some_and(|t| t.contains("| new")))
            .expect("the table");
        assert!(
            table
                .was
                .as_deref()
                .is_some_and(|t| t.starts_with("| a |") && t.contains("| 3 |"))
        );
        assert_eq!(table.places.len(), 1);
        assert_eq!(table.places[0].by.as_deref(), Some("agent-a"));
        assert_eq!(table.places[0].now_line, 3);
        let list = all.last().expect("the list");
        assert_eq!(list.places.len(), 1);
        assert!(
            list.was
                .as_deref()
                .is_some_and(|t| t.starts_with("- [x] one"))
        );
        let gone: Vec<_> = all
            .iter()
            .flat_map(|s| &s.places)
            .filter(|p| p.now.is_none())
            .collect();
        assert_eq!(gone.len(), 1);
        assert_eq!(gone[0].was.as_deref(), Some("Goes away."));
        // The same words before and after stand in one stretch, and so there are few of them.
        assert_eq!(all.len(), 6, "{all:#?}");
    }
}
