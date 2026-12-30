//! Look only at the four pages. Nothing here knows which pieces were paired.
//! Code blocks aren't list points. When neither writer kept the old words
//! there is no way to follow that point through the two rewrites.

use std::collections::{HashMap, HashSet};
use std::ops::Range;

use super::compare::{Side, label, says};
use super::join::Place;
use super::pieces::PieceKind;
use super::words::words_of;

// None stands for the text before the first heading.
pub(super) type Heading<'t> = Option<(&'t str, u8, usize)>;

pub(super) fn words(part: &super::compare::Part) -> String {
    label(&says(part))
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn title(words: &str) -> &str {
    words
        .lines()
        .next()
        .unwrap_or_default()
        .trim_start_matches([' ', '>', '#'])
        .trim()
}

#[derive(Default, Clone, Copy)]
struct Count {
    points: usize,
    ticks: usize,
}

struct Point<'t> {
    heading: Heading<'t>,
    words: String,
    ticked: bool,
}

/// Only settle a doubt if all four pages account for that point exactly
/// once. The saved words, heading and tick must already be right.
fn transfers<'a>(pages: &'a [Vec<Point>; 4]) -> (HashSet<&'a str>, HashSet<&'a str>) {
    let mut copies = HashMap::new();
    let mut lists = HashMap::new();
    for (i, page) in pages.iter().enumerate() {
        for point in page {
            let label = point.words.as_str();
            copies
                .entry(label)
                .or_insert_with(|| [const { Vec::new() }; 4])[i]
                .push(point);
            lists
                .entry(point.heading)
                .or_insert_with(|| [const { Vec::new() }; 4])[i]
                .push(label);
        }
    }

    let mut clear = HashSet::new();
    let mut restored = HashSet::new();
    for lists in lists.values() {
        let base = &lists[0];
        for (writer, other) in [(1, 2), (2, 1)] {
            let edited = &lists[writer];
            if base.len() != edited.len() || base == edited {
                continue;
            }
            let mut difference = HashMap::new();
            for (&old, &new) in base.iter().zip(edited) {
                *difference.entry(old).or_insert(0) += 1;
                *difference.entry(new).or_insert(0) -= 1;
            }
            // A changed neighbor or two identical pairs of neighbors
            // leave us unable to say which replacement belongs where.
            let changes = |list: &[&'a str]| {
                let mut slots = HashMap::new();
                for (i, &label) in list.iter().enumerate() {
                    if difference[label] == 0 {
                        continue;
                    }
                    let before = i.checked_sub(1).map(|n| list[n]);
                    let after = list.get(i + 1).copied();
                    if slots.insert((before, after), label).is_some() {
                        return None;
                    }
                }
                Some(slots)
            };
            let (Some(before), Some(mut after)) = (changes(base), changes(edited)) else {
                continue;
            };
            let mut pairs = Vec::new();
            let mut put_back = Vec::new();
            let certain = before.into_iter().all(|(neighbors, old)| {
                let Some(new) = after.remove(&neighbors) else {
                    return false;
                };
                let order = [0, writer, other, 3];
                let [[original], [], [kept], []] = order.map(|n| copies[old][n].as_slice()) else {
                    return false;
                };
                let [[], [changed], [], [saved]] = order.map(|n| copies[new][n].as_slice()) else {
                    return false;
                };
                // Neither transfer a tick to the wrong heading nor put
                // back a tick that one writer explicitly took off.
                if original.ticked && changed.ticked != kept.ticked {
                    if saved.ticked {
                        put_back.push(new);
                    }
                } else if saved.heading == kept.heading
                    && saved.ticked == (changed.ticked || kept.ticked)
                {
                    pairs.extend([old, new]);
                }
                true
            });
            if certain && after.is_empty() {
                clear.extend(pairs);
                restored.extend(put_back);
            }
        }
    }
    (clear, restored)
}

/// Count separate changes first. Both writers can have added the same
/// copy, or both can have taken out the same one.
pub(super) fn bounds(old: usize, a: usize, b: usize) -> (usize, usize) {
    let separate = (a + b).saturating_sub(old);
    (separate.min(a.max(b)), separate.max(a.min(b)))
}

#[cfg(test)]
pub(super) fn unanswered(pages: [&Side; 4], questions: &[Place]) -> HashSet<String> {
    inspect(pages, questions, &mut Vec::new()).0
}

/// Each writer can rename one heading in an otherwise unchanged sequence of headings.
pub(super) fn inspect(
    pages: [&Side; 4],
    questions: &[Place],
    order: &mut Vec<[[usize; 4]; 2]>,
) -> (HashSet<String>, Option<[Range<usize>; 4]>) {
    let titles = pages.map(|page| {
        page.parts
            .iter()
            .filter(|p| matches!(p.kind, PieceKind::Heading(_)))
            .map(|p| title(p.words))
            .collect::<Vec<_>>()
    });
    let mut lines = [const { Vec::new() }; 4];
    // Keep the counts under their original headings when merging two
    // lists would make equal points indistinguishable.
    let mut labels = HashSet::new();
    let distinct = pages[0]
        .parts
        .iter()
        .filter(|p| matches!(p.kind, PieceKind::Item { .. }))
        .all(|p| labels.insert(words(p)));
    let renamed = titles.each_ref().map(|names| {
        let mut changes = names.iter().zip(&titles[3]).filter(|(a, b)| a != b);
        match (changes.next(), changes.next()) {
            (Some((&from, &to)), None)
                if names.len() == titles[3].len()
                    && names.len() == titles[0].len()
                    && !(titles[0].contains(&from) && titles[0].contains(&to))
                    && !names.contains(&to)
                    && !titles[3].contains(&from)
                    && !(distinct
                        && titles[1..3]
                            .iter()
                            .any(|side| side.contains(&from) && side.contains(&to)))
                    && names.iter().filter(|&&n| n == from).count() == 1
                    && titles[3].iter().filter(|&&n| n == to).count() == 1 =>
            {
                Some((from, to))
            }
            _ => None,
        }
    });
    // The base can differ twice when each writer renamed a different
    // heading. Both changes must be visible separately on the two sides.
    let both = titles[0].len() == titles[3].len()
        && titles[0]
            .iter()
            .zip(&titles[3])
            .all(|(&from, &to)| from == to || renamed[1..3].contains(&Some((from, to))));
    let mut homes = [const { Vec::new() }; 4];
    let surviving: HashSet<_> = titles[3].iter().copied().collect();
    let old: HashSet<_> = titles[0].iter().copied().collect();
    let promoted: HashSet<_> = surviving.difference(&old).copied().collect();
    for (text, page) in pages.iter().enumerate() {
        let names = if renamed[text].is_some() || text == 0 && both {
            &titles[3]
        } else {
            &titles[text]
        };
        // A heading can change level. Only repeated titles need the level
        // and their order within that level to tell their lists apart.
        let mut counts = HashMap::new();
        for &name in names {
            *counts.entry(name).or_insert(0) += 1;
        }
        let mut seen = HashMap::new();
        let mut names = names.iter().copied();
        let mut heading = None;
        for part in &page.parts {
            match part.kind {
                PieceKind::Heading(level) => {
                    heading = names.next().and_then(|name| {
                        if distinct && old.contains(name) && !surviving.contains(name) {
                            return heading;
                        }
                        if counts[name] == 1 {
                            return Some((name, 0, 0));
                        }
                        let n = seen.entry((name, level)).or_insert(0);
                        *n += 1;
                        Some((name, level, *n))
                    });
                }
                PieceKind::Text if promoted.contains(part.words) => {
                    heading = Some((part.words, 0, 0));
                }
                PieceKind::Item { tick, .. } => {
                    lines[text].push(Point {
                        heading,
                        words: words(part),
                        ticked: tick == Some(true),
                    });
                }
                _ => {}
            }
            homes[text].push(heading);
        }
    }
    let mut points = HashMap::new();
    for (text, page) in lines.iter().enumerate() {
        for point in page {
            let counts = points
                .entry((point.heading, point.words.as_str()))
                .or_insert([Count::default(); 4]);
            counts[text].points += 1;
            counts[text].ticks += usize::from(point.ticked);
        }
    }
    // The question can stand under a different heading from the point it quotes.
    let mut named = [HashMap::new(), HashMap::new()];
    for question in questions {
        for (i, parts) in question.parts.iter().enumerate() {
            for &at in parts {
                let part = &pages[i + 1].parts[at];
                if let PieceKind::Item { tick, .. } = part.kind {
                    let key = (homes[i + 1][at], words(part));
                    let n = named[i].entry(key).or_insert(Count::default());
                    n.points += 1;
                    n.ticks += usize::from(tick == Some(true));
                }
            }
        }
    }
    // If both took the same words out from under one heading, putting
    // them back in different places (or only on one side) needs a choice.
    let both_took: HashSet<_> = points
        .iter()
        .filter_map(|((_, words), counts)| {
            let [old, a, b, _] = counts.map(|c| c.points);
            (old > a && old > b).then_some(*words)
        })
        .collect();
    let (clear, restored) = transfers(&lines);
    let mut wrong = HashSet::new();
    for ((heading, words), [old, a, b, now]) in points {
        if clear.contains(words) {
            continue;
        }
        let (few, most) = bounds(old.points, a.points, b.points);
        let (on, ticks) = bounds(old.ticks, a.ticks, b.ticks);
        let missing = [(a, b), (b, a)].map(|(one, other)| {
            let mut need = few.min(one.points).saturating_sub(now.points);
            if both_took.contains(words) {
                need = need.max(one.points.saturating_sub(other.points.max(old.points)));
            }
            Count {
                points: need,
                ticks: on.min(one.ticks).saturating_sub(now.ticks),
            }
        });
        // Even a question can't supply an extra copy of a shared line.
        let unwritten = now.points > a.points + b.points - old.points.min(a.points).min(b.points)
            || now.ticks > a.ticks + b.ticks - old.ticks.min(a.ticks).min(b.ticks);
        let extra_points = now.points.saturating_sub(most);
        let extra_ticks = if restored.contains(words) {
            now.ticks
        } else {
            now.ticks.saturating_sub(ticks)
        };
        let mut extra = extra_points.max(extra_ticks);
        if !unwritten && extra == 0 && missing.iter().all(|n| n.points == 0 && n.ticks == 0) {
            continue;
        }
        let key = (heading, words.to_owned());
        let mut short = unwritten;
        for (i, need) in missing.iter().enumerate() {
            let said = named[i].get(&key).copied().unwrap_or_default();
            short |= said.ticks < need.ticks || said.points < need.points;
            extra = extra.saturating_sub(said.points);
        }
        if short || extra > 0 {
            wrong.insert(key.1);
        }
    }
    let spans = super::law::wrong(pages, &homes, questions, &clear, order);
    (wrong, spans)
}

/// In some languages a word is one letter. Keep going until the
/// passage has both six words and ten letters.
fn passages<'a, 't>(words: &'a [&'t str]) -> impl Iterator<Item = &'a [&'t str]> {
    (0..words.len()).filter_map(|start| {
        let mut letters = 0;
        for (i, word) in words[start..].iter().enumerate() {
            letters += word.chars().count();
            if i >= 5 && letters >= 10 {
                return Some(&words[start..=start + i]);
            }
        }
        None
    })
}

/// A passage that both writers kept once must not end up in two places.
/// Look within each piece, including across line breaks in a paragraph.
pub(super) fn doubled(pages: [&Side; 4]) -> Option<[Range<usize>; 4]> {
    // For each writer, at least one copy must be in a piece that occurs
    // more often in the join. Usually those pieces share no runs at all.
    let mut copies = HashMap::new();
    for (i, page) in pages[1..].iter().enumerate() {
        for part in &page.parts {
            copies.entry(part.words).or_insert([0; 3])[i] += 1;
        }
    }
    let mut extra = [Vec::new(), Vec::new()];
    for (text, [first, second, now]) in copies {
        for (i, count) in [first, second].into_iter().enumerate() {
            if now > count {
                extra[i].push(words_of(text).collect::<Vec<_>>());
            }
        }
    }
    extra.sort_by_key(Vec::len);
    let mut possible = HashSet::new();
    for words in &extra[0] {
        possible.extend(passages(words));
    }
    let mut found = HashMap::new();
    for words in &extra[1] {
        for run in passages(words) {
            if possible.contains(run) {
                found.insert(run, [const { Vec::new() }; 4]);
            }
        }
    }
    let mut words = Vec::new();
    for (i, page) in pages.iter().enumerate() {
        if found.is_empty() {
            return None;
        }
        for (at, part) in page.parts.iter().enumerate() {
            words.clear();
            words.extend(words_of(part.words));
            for run in passages(&words) {
                if let Some(places) = found.get_mut(run) {
                    places[i].push(at);
                }
            }
        }
        found.retain(|_, at| {
            if i == 3 {
                at[i].len() > 1
            } else {
                at[i].len() == 1
            }
        });
    }
    let mut spans = pages.map(|page| page.parts.len()..0);
    for places in found.values() {
        for (span, at) in spans.iter_mut().zip(places) {
            span.start = span.start.min(at[0]);
            span.end = span.end.max(at[at.len() - 1] + 1);
        }
    }
    (!found.is_empty()).then_some(spans)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(pages: [&Side; 4]) -> HashSet<String> {
        unanswered(pages, &[])
    }

    #[test]
    fn counts_allow_shared_or_separate_changes() {
        for old in 0usize..=3 {
            for a in 0usize..=3 {
                for b in 0usize..=3 {
                    let removed = |n| old.saturating_sub(n);
                    let added = |n: usize| n.saturating_sub(old);
                    // The fewest if removals are separate and additions overlap.
                    // The most if removals overlap and additions are separate.
                    let few = old.saturating_sub(removed(a) + removed(b)) + added(a).max(added(b));
                    let many = old - removed(a).max(removed(b)) + added(a) + added(b);
                    assert_eq!(bounds(old, a, b), (few, many), "{old} {a} {b}");
                    for now in 0..=6 {
                        let rows = [old, a, b, now].map(|n| "- [x] same\n".repeat(n));
                        assert_eq!(
                            check(rows.each_ref().map(|s| Side::of(s)).each_ref()).is_empty(),
                            (few..=many).contains(&now),
                            "{old} {a} {b} -> {now}"
                        );
                    }
                }
            }
        }
    }

    fn rejects([base, a, b]: [&str; 3], page: &str) {
        for (first, second) in [(a, b), (b, a)] {
            let sides = [base, first, second, page].map(Side::of);
            assert!(!check(sides.each_ref()).is_empty(), "{page}");
        }
    }

    #[test]
    fn a_run_must_be_whole_and_unique_in_each_original() {
        let once = "one two three four five six";
        let twice = "one two three\nfour five six and one two three four five six";
        let pages = [once, once, once, twice].map(Side::of);
        assert_eq!(doubled(pages.each_ref()), Some([0..1, 0..1, 0..1, 0..1]));
        for i in 0..3 {
            for other in [twice, "one two three\n\nfour five six"] {
                let mut texts = [once, once, once, twice];
                texts[i] = other;
                assert!(doubled(texts.map(Side::of).each_ref()).is_none());
            }
        }
        for short in [
            "one two three four five",
            "a b c d e f",
            "longer words ! ! ! !",
        ] {
            let both = format!("{short}\n\n{short}");
            let pages = [short, short, short, &both].map(Side::of);
            assert!(doubled(pages.each_ref()).is_none());
        }
    }

    #[test]
    fn a_clear_rewording_can_take_the_other_writers_tick_and_move() {
        let base = "# A\n- before\n- [ ] old\n- after\n# B\n";
        let edit = base.replace("old", "new");
        for moved in [
            base.replace("[ ]", "[x]"),
            "# A\n- before\n- after\n# B\n- [x] old\n".into(),
        ] {
            let saved = moved.replace("old", "new");
            for (a, b) in [(&edit, &moved), (&moved, &edit)] {
                let pages = [base, a, b, &saved].map(Side::of);
                assert!(check(pages.each_ref()).is_empty(), "{saved}");
            }
            rejects([base, &edit, &moved], &saved.replace("[x]", "[ ]"));
            rejects([base, &edit, &moved], &moved);
            rejects([base, &edit, &moved], &(saved.clone() + "- old\n"));
            rejects([base, &edit, &moved], &(saved + "- new\n"));
        }
        rejects(
            [base, &edit, "# A\n- before\n- after\n# B\n- [ ] old\n"],
            &edit,
        );
    }

    #[test]
    fn a_tick_only_follows_one_clear_change_between_the_same_neighbors() {
        let base = "# A\n- before\n- [ ] old\n- after\n- end\n# B\n";
        let edit = base.replace("old", "new");
        let ticked = base.replace("[ ]", "[x]");
        let saved = edit.replace("[ ]", "[x]");
        for other in [
            edit.replace("- end\n", ""),
            edit.replace("- end\n", "- end\n- more\n"),
            edit.replace("- after\n- end", "- end\n- after"),
            edit.replace("- before\n- [ ] new", "- [ ] new\n- before"),
            edit.replace("- [ ] new\n", "") + "- [ ] new\n",
            edit.clone() + "- [ ] old\n",
            edit.clone() + "- [ ] new\n",
        ] {
            rejects(
                [base, &other, &ticked],
                &other.replace("[ ] new", "[x] new"),
            );
        }
        for extra in ["- old\n", "- new\n"] {
            rejects([&(base.to_owned() + extra), &edit, &ticked], &saved);
            rejects([base, &edit, &(ticked.clone() + extra)], &saved);
        }
        rejects([base, &edit, &ticked.replace("- [x] old\n", "")], &saved);
        rejects([base, &edit, base], &saved);
    }

    #[test]
    fn a_rewording_cannot_put_back_a_tick_somebody_took_off() {
        rejects(["- [x] old\n", "- [ ] new\n", "- [x] old\n"], "- [x] new\n");
        rejects(["- [x] old\n", "- [x] new\n", "- [ ] old\n"], "- [x] new\n");
    }

    #[test]
    fn the_same_neighbors_can_move_together() {
        let base = "- start\n- before\n- [ ] old\n- after\n";
        let edit = "- before\n- [ ] new\n- after\n- start\n";
        let ticked = base.replace("[ ]", "[x]");
        let saved = edit.replace("[ ]", "[x]");
        for (first, second) in [(edit, ticked.as_str()), (ticked.as_str(), edit)] {
            let pages = [base, first, second, &saved].map(Side::of);
            assert!(check(pages.each_ref()).is_empty());
        }
    }

    #[test]
    fn identical_neighbors_do_not_tell_two_rewordings_apart() {
        let base = "- before\n- [ ] one\n- after\n- before\n- [ ] two\n- after\n";
        let ticked = base.replacen("[ ]", "[x]", 1);
        let edit = base.replace("one", "new").replace("two", "other");
        rejects([base, &edit, &ticked], &edit.replacen("[ ]", "[x]", 1));
    }

    #[test]
    fn an_intact_tick_cannot_excuse_a_missing_or_disputed_move() {
        let base = "# A\n- [x] one\n# B\n# C\n";
        let moved = "# A\n# B\n- [x] one\n# C\n";
        let elsewhere = "# A\n# B\n# C\n- [x] one\n";
        rejects([base, moved, base], base);
        rejects([base, moved, base], elsewhere);
        rejects([base, moved, elsewhere], moved);
        rejects([base, moved, "# A\n# B\n# C\n"], moved);
        rejects([base, moved, base], &moved.replace("[x]", "[ ]"));
    }

    #[test]
    fn a_point_under_the_wrong_heading() {
        let base = "# One\nSome prose.\n\n- first\n# Two\n";
        let a = format!("{base}- last\n");
        rejects(
            [base, &a, base],
            "# One\nSome prose.\n\n- first\n- last\n# Two\n",
        );
        rejects(
            ["# One\n", "- first\n# One\n", "# One\n"],
            "# One\n- first\n",
        );
    }

    #[test]
    fn a_move_that_went_missing() {
        let base = "# One\n- same\n- same\n# Two\n";
        let moved = "# One\n- same\n# Two\n- same\n";
        rejects([base, base, moved], base);
        rejects([base, "# One\n- same\n# Two\n", moved], moved);
    }

    #[test]
    fn a_tick_too_many() {
        let base = "- [ ] same\n- [ ] same\n";
        let ticked = "- [x] same\n- [ ] same\n";
        rejects([base, base, ticked], "- [x] same\n- [x] same\n");
    }

    #[test]
    fn a_tick_that_went_missing() {
        let base = "# A\n- [ ] same\n# B\n- [ ] same\n";
        let ticked = "# A\n- [x] same\n# B\n- [ ] same\n";
        rejects([base, base, ticked], base);
        rejects([base, base, ticked], "# A\n- [ ] same\n# B\n- [x] same\n");
    }

    #[test]
    fn a_tick_follows_its_heading_level_when_equal_titles_swap() {
        let base = "# Tasks\n- [ ] same\n## Tasks\n- [ ] same\n";
        let moved = "## Tasks\n- [ ] same\n# Tasks\n- [ ] same\n";
        let ticked = base.replacen("[ ]", "[x]", 1);
        rejects([base, moved, &ticked], &moved.replacen("[ ]", "[x]", 1));
        let right = "## Tasks\n- [ ] same\n# Tasks\n- [x] same\n";
        let pages = [base, moved, &ticked, right].map(Side::of);
        assert!(check(pages.each_ref()).is_empty());
    }

    #[test]
    fn a_question_about_one_twin_doesnt_account_for_the_other() {
        let base = "# A\n- [ ] same\n# B\n- [ ] same\n";
        let both = base.replace("[ ]", "[x]");
        let kept = base.replacen("[ ]", "[x]", 1);
        let pages = [base, &both, base, &kept].map(Side::of);
        let place = Place {
            piece: Some(1),
            parts: [vec![1], vec![]],
            was: None,
            first: Some("- [x] same".into()),
            second: None,
        };
        assert!(!unanswered(pages.each_ref(), &[place]).is_empty());
    }

    #[test]
    fn a_question_after_a_heading_cant_cover_a_box_before_it() {
        let base = "- [ ] same\n# B\n- [ ] same\n";
        let both = base.replace("[ ]", "[x]");
        let kept = "- [ ] same\n# B\n- [x] same\n";
        let pages = [base, &both, base, kept].map(Side::of);
        let place = Place {
            piece: Some(2),
            parts: [vec![2], vec![]],
            was: None,
            first: Some("- [x] same".into()),
            second: None,
        };
        assert!(!unanswered(pages.each_ref(), &[place]).is_empty());
    }

    #[test]
    fn one_changed_title_and_lines_of_code() {
        let base = "# Before\nText here.\n\n- one\n# After\n";
        let renamed = base.replace("# Before", "## Today");
        let code = format!("{renamed}\n```\n# Inside\n- [x] one\n```\n");
        let pages = [base, base, &renamed, &code].map(Side::of);
        assert!(check(pages.each_ref()).is_empty());
    }
}
