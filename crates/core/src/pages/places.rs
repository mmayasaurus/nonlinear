//! Look only at the four pages. Nothing here knows which pieces were paired.
//! Code blocks aren't list points. When neither writer kept the old words
//! there is no way to follow that point through the two rewrites.

use std::collections::{HashMap, HashSet};

use super::compare::{Side, label, says};
use super::join::Place;
use super::pieces::PieceKind;

// None stands for the text before the first heading.
type Heading<'t> = Option<&'t str>;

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

struct Doubt<'t> {
    words: String,
    heading: [Heading<'t>; 2],
    // How many copies each writer must be asked about.
    missing: [Count; 2],
    unwritten: bool,
    extra_ticks: usize,
}

/// Compare the words on the pages themselves. The only title we can
/// recognise by position is a single change in an otherwise identical list.
fn check<'t>(pages: [&Side<'t>; 4]) -> Vec<Doubt<'t>> {
    let titles = pages.map(|page| {
        page.parts
            .iter()
            .filter(|p| matches!(p.kind, PieceKind::Heading(_)))
            .map(|p| title(p.words))
            .collect::<Vec<_>>()
    });
    let mut points = HashMap::new();
    let mut renamed = [None; 4];
    for (text, page) in pages.iter().enumerate() {
        let names = &titles[text];
        let mut changes = names.iter().zip(&titles[3]).filter(|(a, b)| a != b);
        let rename = match (changes.next(), changes.next()) {
            (Some((&from, &to)), None)
                if names.len() == titles[3].len()
                    && names.len() == titles[0].len()
                    && !(titles[0].contains(&from) && titles[0].contains(&to))
                    && !names.contains(&to)
                    && !titles[3].contains(&from)
                    && names.iter().filter(|&&n| n == from).count() == 1
                    && titles[3].iter().filter(|&&n| n == to).count() == 1 =>
            {
                Some((from, to))
            }
            _ => None,
        };
        renamed[text] = rename;
        let mut heading = None;
        for part in &page.parts {
            match part.kind {
                PieceKind::Heading(_) => {
                    let name = title(part.words);
                    heading = Some(match rename {
                        Some((from, to)) if name == from => to,
                        _ => name,
                    });
                }
                PieceKind::Item { tick, .. } => {
                    let words = words(part);
                    let counts = points
                        .entry((heading, words))
                        .or_insert([Count::default(); 4]);
                    counts[text].points += 1;
                    counts[text].ticks += usize::from(tick == Some(true));
                }
                _ => {}
            }
        }
    }
    // If both took the same words out from under one heading, putting
    // them back in different places (or only on one side) needs a choice.
    let both_took: HashSet<_> = points
        .iter()
        .filter_map(|((_, words), counts)| {
            let [old, a, b, _] = counts.map(|c| c.points);
            (old > a && old > b).then(|| words.clone())
        })
        .collect();
    let mut wrong = Vec::new();
    for ((heading, words), [old, a, b, now]) in points {
        let missing = [(a, b), (b, a)].map(|(one, other)| {
            let mut need = 0;
            if one.points > old.points {
                // The other writer may have removed some of the old copies.
                let kept = old.points.min(other.points);
                need = need.max((kept + one.points - old.points).saturating_sub(now.points));
                if both_took.contains(&words) {
                    need = need.max(one.points.saturating_sub(other.points.max(old.points)));
                }
            }
            Count {
                points: need,
                ticks: one.ticks.saturating_sub(now.ticks),
            }
        });
        let unwritten = now.points > a.points + b.points;
        let extra_ticks = now.ticks.saturating_sub(a.ticks + b.ticks);
        if unwritten || extra_ticks > 0 || missing.iter().any(|n| n.points > 0 || n.ticks > 0) {
            let heading = [1, 2].map(|i| match renamed[i] {
                Some((from, to)) if Some(to) == heading => Some(from),
                _ => heading,
            });
            wrong.push(Doubt {
                words,
                heading,
                missing,
                unwritten,
                extra_ticks,
            });
        }
    }
    wrong
}

/// Questions are evidence only for the words actually named on that side.
/// One occurrence in a question can account for only one missing point.
pub(super) fn unanswered(pages: [&Side; 4], questions: &[Place]) -> HashSet<String> {
    let doubts = check(pages);
    if doubts.is_empty() {
        return HashSet::new();
    }
    // A question can start in the middle of a list. Infer the missing
    // heading only if all copies on that side are under the same one.
    let homes = [pages[1], pages[2]].map(|page| {
        let mut homes = HashMap::new();
        let mut heading = None;
        for part in &page.parts {
            match part.kind {
                PieceKind::Heading(_) => heading = Some(title(part.words)),
                PieceKind::Item { .. } => {
                    let home = homes.entry(words(part)).or_insert(Some(heading));
                    if *home != Some(heading) {
                        *home = None;
                    }
                }
                _ => {}
            }
        }
        homes
    });
    let mut named = [HashMap::new(), HashMap::new()];
    for question in questions {
        for (i, text) in [&question.first, &question.second].into_iter().enumerate() {
            let Some(text) = text else { continue };
            let mut heading = None;
            for part in Side::of(text).parts {
                match part.kind {
                    PieceKind::Heading(_) => heading = Some(title(part.words)),
                    PieceKind::Item { tick, .. } => {
                        let label = words(&part);
                        let home = match heading {
                            Some(name) => Some(name),
                            None => match homes[i].get(&label) {
                                Some(Some(home)) => *home,
                                _ => continue,
                            },
                        };
                        let n = named[i].entry((home, label)).or_insert(Count::default());
                        n.points += 1;
                        n.ticks += usize::from(tick == Some(true));
                    }
                    _ => {}
                }
            }
        }
    }
    let mut wrong = HashSet::new();
    for doubt in doubts {
        let mut short = doubt.unwritten;
        let mut extra = doubt.extra_ticks;
        for (i, names) in named.iter().enumerate() {
            let need = doubt.missing[i];
            let said = names
                .get(&(doubt.heading[i], doubt.words.clone()))
                .copied()
                .unwrap_or_default();
            short |= said.ticks < need.ticks || said.points < need.points;
            extra = extra.saturating_sub(said.points);
        }
        if short || extra > 0 {
            wrong.insert(doubt.words);
        }
    }
    wrong
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rejects([base, a, b]: [&str; 3], page: &str) {
        for (first, second) in [(a, b), (b, a)] {
            let sides = [base, first, second, page].map(Side::of);
            assert!(!check(sides.each_ref()).is_empty(), "{page}");
        }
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
    fn a_question_about_one_twin_doesnt_account_for_the_other() {
        let base = "# A\n- [ ] same\n# B\n- [ ] same\n";
        let both = base.replace("[ ]", "[x]");
        let kept = base.replacen("[ ]", "[x]", 1);
        let pages = [base, &both, base, &kept].map(Side::of);
        let place = Place {
            piece: Some(1),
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
