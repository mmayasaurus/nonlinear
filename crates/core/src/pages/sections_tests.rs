//! Random pages with separate edits, moving sections and lists shared by two writers.

use std::collections::HashMap;

use super::join::join;
use super::pieces::{Piece, pieces};
use super::random_tests::{Dice, SHORT, rounds};

/// The words of a line, and whether its box is ticked.
type Line = (String, bool);

/// What a line looks like: a row, a point, a paragraph, a box.
fn show(shape: usize, (words, is_ticked): &Line) -> String {
    match shape {
        0 => format!("| {words} | - |\n"),
        1 => format!("- {words}\n"),
        2 => format!("{words}\n\n"),
        _ => format!("- [{}] {words}\n", if *is_ticked { "x" } else { " " }),
    }
}

struct Pen {
    /// 0: only short words, 1: only sentences, 2: both.
    kind: usize,
    /// How many words were there only once.
    own: usize,
}

impl Pen {
    fn line(&mut self, dice: &mut Dice) -> String {
        const COMMON: [&str; 6] = ["the", "of", "claim", "ends", "to", "page"];
        if self.kind == 0 || self.kind == 2 && dice.one_in(2) {
            return SHORT[dice.below(6)].to_owned();
        }
        let words = (0..4 + dice.below(5)).map(|at| {
            if at > 0 && dice.below(10) < 3 {
                return COMMON[dice.below(6)].to_owned();
            }
            self.own += 1;
            format!("w{}w", self.own)
        });
        words.collect::<Vec<_>>().join(" ")
    }
}

/// Puts something in, takes something out, writes one anew, ticks one, or moves one.
fn change(lines: &mut Vec<Line>, pen: &mut Pen, dice: &mut Dice) {
    let at = dice.below(lines.len());
    match dice.below(6) {
        0 | 1 => lines.insert(dice.below(lines.len() + 1), (pen.line(dice), false)),
        _ if lines.is_empty() => {}
        2 => drop(lines.remove(at)),
        3 => lines[at].0 = pen.line(dice),
        4 => lines[at].1 = !lines[at].1,
        _ => {
            let one = lines.remove(at);
            lines.insert(dice.below(lines.len() + 1), one);
        }
    }
}

#[test]
fn each_works_in_other_sections() {
    let mut dice = Dice::new("each_works_in_other_sections");
    let all = rounds(300);
    let (mut wrong, mut needless) = (0, 0);
    for _ in 0..all {
        let mut pen = Pen {
            kind: dice.below(3),
            own: 0,
        };
        // Who works in each section (nobody, the first or the second one), and its lines before
        // and after.
        let mut sections = Vec::new();
        for _ in 0..2 + dice.below(4) {
            let (shape, owner) = (dice.below(4), dice.below(3));
            let before: Vec<Line> = (0..=dice.below(6))
                .map(|_| (pen.line(&mut dice), dice.one_in(3)))
                .collect();
            let mut after = before.clone();
            for _ in 0..=dice.below(4) {
                change(&mut after, &mut pen, &mut dice);
            }
            sections.push((shape, owner, before, after));
        }
        let write = |owners: &[usize]| -> String {
            let sections = sections.iter().enumerate();
            let sections = sections.map(|(number, (shape, owner, before, after))| {
                let is_changed = owners.contains(owner);
                let lines = if is_changed { after } else { before };
                let lines: String = lines.iter().map(|line| show(*shape, line)).collect();
                let head = if *shape == 0 {
                    "| a | b |\n|---|---|\n"
                } else {
                    ""
                };
                format!("## Section number {number} of page\n\n{head}{lines}\n")
            });
            sections.collect()
        };
        let [base, first, second, right] = [&[][..], &[1], &[2], &[1, 2]].map(write);
        let joined = join(&base, &first, &second);
        let plain = |text: &str| -> Vec<String> {
            let lines = text.lines().filter(|line| !line.is_empty());
            lines.map(str::to_owned).collect()
        };
        needless += u64::from(!joined.places.is_empty());
        if joined.places.is_empty() && plain(&joined.text) != plain(&right) {
            wrong += 1;
            println!("wrong:\nbase {base:?}\nfirst {first:?}\nsecond {second:?}");
            println!("text {:?}\nright {right:?}\n", joined.text);
        }
    }
    println!("{all} rounds, {wrong} wrong, {needless} asked without need");
    assert_eq!(wrong, 0, "of {all}");
}

/// Move whole sections as well as individual lines. One writer moves a neighbour
/// away, the other adds a line after it. The same short line can occur under
/// several headings, so check each line together with its heading.
#[test]
fn lines_stay_with_their_sections_as_both_move() {
    fn homes(page: &str, include: impl Fn(usize) -> bool) -> Vec<(&str, &str)> {
        let mut lines = Vec::new();
        let mut heading = "";
        for (at, line) in page.lines().filter(|s| !s.is_empty()).enumerate() {
            if line.starts_with('#') {
                heading = line.trim_end_matches(" today");
            } else if include(at) {
                lines.push((heading, line));
            }
        }
        lines
    }

    let mut dice = Dice::new("lines_stay_with_their_sections_as_both_move");
    let all = rounds(1_000);
    let (mut wrong, mut asked) = (0, 0);
    for round in 0..all {
        let shape = if dice.one_in(2) { 1 } else { 3 };
        let point = |words: &str| show(shape, &(words.to_owned(), false));
        let repeat = point(SHORT[dice.below(6)]);
        let mut sections = vec![
            vec![point("keep the middle")],
            vec![point("move this")],
            vec![point("take this"), point("last")],
        ];
        // Prose keeps a moving section out of the shortcut for lists.
        if dice.one_in(2) {
            sections[1].push("\nSome prose.\n\n".to_owned());
        }
        let twins = dice.one_in(3);
        if twins {
            sections[0].insert(0, repeat.clone());
            sections[0].push(repeat.clone());
        }
        for i in 0..dice.below(4) {
            sections.push(vec![
                repeat.clone(),
                point(&format!("line {i}")),
                repeat.clone(),
            ]);
        }
        for i in 0..dice.below(4) {
            let at = 1 + dice.below(2);
            sections[at].push(show(
                1 + 2 * dice.below(2),
                &(format!("stay {i}"), dice.one_in(2)),
            ));
        }
        let mut a = sections.clone();
        let mut b = sections.clone();
        let neighbour = a[2].remove(0);
        a[0].insert(usize::from(twins) + 1, neighbour);
        if twins {
            a[0].remove(0);
            b[0].pop();
            a[2].push(repeat.clone());
        }
        let moved = b[1].remove(0);
        b[2].insert(0, moved);
        b[2].insert(2, if twins { repeat.clone() } else { point("new") });
        let note = "A note beside it.";
        let has_note = dice.one_in(2);
        if has_note {
            b[2].insert(2 + dice.below(2), format!("\n{note}\n\n"));
        }
        let mut order: Vec<_> = (0..sections.len()).collect();
        let rename = dice.one_in(3);
        let write = |sections: &[Vec<String>], order: &[usize], rename: bool| -> String {
            order
                .iter()
                .map(|&i| {
                    let name = if rename && i == 2 { " today" } else { "" };
                    format!(
                        "## Section number {i} of page{name}\n\n{}\n",
                        sections[i].concat()
                    )
                })
                .collect()
        };
        let base = write(&sections, &order, false);
        let first = write(&a, &order, false);
        if dice.one_in(2) {
            order.remove(2);
            let to = dice.below(order.len());
            order.insert(if to < 2 { to } else { to + 1 }, 2);
        }
        let second = write(&b, &order, rename);
        let [old, left, right] = [&base, &first, &second].map(|s| homes(s, |_| true));
        // Only one writer moves any given line. Start with its new home,
        // or keep the old one if neither moved it.
        let mut wanted = left.clone();
        wanted.retain(|p| !old.contains(p) || right.contains(p));
        wanted.extend(right.iter().filter(|p| !old.contains(p)).copied());
        // The writers took out opposite copies, one on each side of the middle.
        if twins {
            wanted.retain(|&pair| pair != ("## Section number 0 of page", repeat.trim_end()));
        }
        for (one, other) in [(&first, &second), (&second, &first)] {
            let joined = join(&base, one, other);
            asked += u64::from(!joined.places.is_empty());
            // Each nonempty line here is one part. Read its heading from
            // the source page even when only the line was quoted.
            let mut named = Vec::new();
            for (i, page) in [one, other].into_iter().enumerate() {
                named.extend(homes(page, |at| {
                    joined.places.iter().any(|p| p.parts[i].contains(&at))
                }));
            }
            let saved = homes(&joined.text, |_| true);
            let missing = wanted.iter().any(|p| {
                wanted.iter().filter(|q| *q == p).count()
                    != saved.iter().filter(|q| *q == p).count()
                    && !named.contains(p)
            });
            let misplaced = saved
                .iter()
                .any(|p| !wanted.contains(p) && !named.contains(p));
            // Try every pair here. The generated sections are short.
            let reversed = saved.iter().enumerate().any(|(i, a)| {
                saved[..i].iter().any(|b| {
                    a.0 == b.0
                        && !named.contains(a)
                        && !named.contains(b)
                        && [&old, &left, &right].iter().all(|page| {
                            let last_a = page.iter().rposition(|p| p == a);
                            let first_b = page.iter().position(|p| p == b);
                            matches!((last_a, first_b), (Some(x), Some(y)) if x < y)
                        })
                })
            });
            if misplaced || missing || reversed {
                wrong += 1;
                if wrong <= 3 {
                    println!("round {round}\n{base:?}\n{one:?}\n{other:?}\n{joined:?}");
                }
            }
        }
    }
    println!("{all} rounds both ways, {wrong} wrong, {asked} asked");
    assert_eq!(wrong, 0);
    assert_eq!(asked, all * 2);
}

/// One ticks boxes of a list, and perhaps takes the ticked ones out. The other one sorts it, turns
/// it around, or changes it in other ways, and writes into two sentences elsewhere. What becomes
/// of the list can be a question. Only sentences in its own section can be part of it.
#[test]
fn a_list_that_both_work_on_doesnt_give_up_the_page() {
    let mut dice = Dice::new("a_list_that_both_work_on_doesnt_give_up_the_page");
    // The allowed rate of giving up is one in a thousand.
    let all = rounds(1_000);
    let mut given_up = 0;
    for _ in 0..all {
        let mut pen = Pen {
            kind: dice.below(3),
            own: 0,
        };
        let base: Vec<Line> = (0..3 + dice.below(5))
            .map(|_| (pen.line(&mut dice), dice.one_in(3)))
            .collect();
        let mut ticked = base.clone();
        for _ in 0..=dice.below(2) {
            let at = dice.below(ticked.len());
            ticked[at].1 = true;
        }
        if dice.one_in(3) {
            ticked.retain(|(_, is_ticked)| !is_ticked);
        }
        let mut sorted = base.clone();
        match dice.below(3) {
            0 => sorted.sort(),
            1 => sorted.reverse(),
            _ => {}
        }
        for _ in 0..=dice.below(2) {
            change(&mut sorted, &mut pen, &mut dice);
        }
        let [above, below] = if dice.one_in(2) {
            ["## List", "## Costs"]
        } else {
            ["This is what we need.", "It is all that we need."]
        };
        let write = |day: &str, lines: &[Line], costs: &str| {
            let lines: String = lines.iter().map(|line| show(3, line)).collect();
            format!(
                "# Week\n\nWe go on {day}, all of us.\n\n{above}\n\n{lines}\n\
                 {below}\n\nAbout {costs} for the week.\n"
            )
        };
        let base = write("Saturday", &base, "80");
        let here = write("Saturday", &ticked, "80");
        let there = write("Sunday", &sorted, "95");
        for (first, second) in [(&here, &there), (&there, &here)] {
            let joined = join(&base, first, second);
            let is_in = ["We go on Sunday, all of us.", "About 95 for the week."]
                .iter()
                .all(|sentence| {
                    joined.text.contains(sentence)
                        || !above.starts_with('#')
                            && joined
                                .places
                                .iter()
                                .any(|p| p.second.as_deref().is_some_and(|s| s.contains(sentence)))
                });
            let is_whole = joined
                .places
                .iter()
                .any(|place| place.second.as_ref() == Some(second));
            if is_whole && above.starts_with('#') || !is_in {
                given_up += 1;
                println!(
                    "given up:\nbase {base:?}\nfirst {first:?}\nsecond {second:?}\n{joined:?}\n"
                );
            }
        }
    }
    println!("{all} rounds, {given_up} given up");
    assert!(given_up * 1_000 <= all, "{given_up} of {all}");
}

/// One numbered list. Each side can say that it begins somewhere else, and can write points anew,
/// put some in and take some out, with and without counting the others anew, and can put a
/// paragraph into the middle. Whoever is the only one to say where the list begins is right, and if
/// both say something else, there is a place. Each other point has a number that somebody gave it.
#[test]
fn a_list_begins_where_somebody_said() {
    /// A point: its number and its words.
    type Points = Vec<(usize, String)>;
    let mut dice = Dice::new("a_list_begins_where_somebody_said");
    let all = rounds(300);
    let (mut places, mut needless) = (0, 0);
    for _ in 0..all {
        let mut pen = Pen { kind: 1, own: 0 };
        // Two points that share words can look like one. That is for the other tests.
        let own_words = |pen: &mut Pen, dice: &mut Dice| -> String {
            let line = pen.line(dice);
            let own = line
                .split(' ')
                .filter(|word| word.contains(|c: char| c.is_ascii_digit()));
            own.collect::<Vec<_>>().join(" ")
        };
        let begin = [0, 1, 1, 1, 7, 9][dice.below(6)];
        let has_more = dice.one_in(4);
        let base: Points = (0..2 + dice.below(5))
            .map(|at| (begin + at, own_words(&mut pen, &mut dice)))
            .collect();
        // Which point each words are about, also if they were written anew.
        let mut about: HashMap<String, usize> = HashMap::new();
        about.extend(base.iter().cloned().map(|(number, words)| (words, number)));
        let mut side = || {
            let mut points = base.clone();
            // One kind of change, or all kinds. One written anew can't be told from one that was
            // put in where another was taken out, so nobody knows then which are the same.
            let (kind, changes) = (dice.below(4), dice.below(3));
            let is_mixed = dice.one_in(3) || kind == 0 && changes > 1;
            for _ in 0..changes {
                let at = dice.below(points.len());
                match if is_mixed { dice.below(4) } else { kind } {
                    0 => {
                        let words = own_words(&mut pen, &mut dice);
                        about.insert(words.clone(), about[&points[at].1]);
                        points[at].1 = words;
                    }
                    1 => {
                        let words = own_words(&mut pen, &mut dice);
                        about.insert(words.clone(), 1_000 + about.len());
                        points.insert(at, (points[at].0, words));
                    }
                    _ if points.len() < 2 => {}
                    _ => drop(points.remove(at)),
                }
            }
            // Whether the points were counted anew, and from where on.
            let said = dice.one_in(2).then(|| 1 + dice.below(12));
            if said.is_some() || dice.one_in(2) {
                let from = said.unwrap_or(begin);
                let count = if dice.one_in(3) { 1 } else { points.len() };
                for (at, point) in points.iter_mut().take(count).enumerate() {
                    point.0 = from + at;
                }
            }
            // If a point has the number that it had, only those before it were taken out.
            let is_told = !base.contains(&points[0]);
            let cut = dice.one_in(3).then(|| dice.below(points.len()));
            let said = said.filter(|&from| from != begin && is_told);
            ((points, said, cut), is_mixed)
        };
        let ((first, is_first_mixed), (second, is_second_mixed)) = (side(), side());
        let is_mixed = is_first_mixed || is_second_mixed;
        let end = ["\n", "\r\n", "\r"][dice.below(3)];
        let write = |points: &Points, cut: Option<usize>, last: &str| {
            let list = points.iter().enumerate().map(|(at, (number, words))| {
                let blanks = " ".repeat(number.to_string().len() + 2);
                let more = if has_more { "\n\nBLANKSmore" } else { "" };
                let between = if cut == Some(at) {
                    "\nMuch later:\n\n"
                } else {
                    ""
                };
                format!(
                    "{between}{number}. {words}{}\n",
                    more.replace("BLANKS", &blanks)
                )
            });
            let list: String = list.collect();
            format!("## The list\n\n{list}\n## The end\n\n{last}\n").replace('\n', end)
        };
        let texts = [
            write(&base, None, "The end."),
            write(&first.0, first.2, "The end."),
            write(&second.0, second.2, "The very end."),
        ];
        let joined = join(&texts[0], &texts[1], &texts[2]);
        let numbers = |text: &str| -> Vec<(usize, usize)> {
            let lines = text.split(['\n', '\r']);
            let points = lines.filter_map(|line| line.split_once(". "));
            let known = points
                .filter_map(|(number, words)| Some((*about.get(words)?, number.parse().ok()?)));
            known.collect()
        };
        let given: Vec<_> = texts.iter().flat_map(|text| numbers(text)).collect();
        let points = numbers(&joined.text);
        // The first point of each list: at the top, and below the paragraph.
        let lists = joined.text.split("Much later:").map(numbers);
        let heads: Vec<_> = lists.filter_map(|list| list.first().copied()).collect();
        // A point has a number that somebody gave it. The first one of a list can also have another
        // point's, which says where the list begins. But if that point stands further up, it was
        // said about another list.
        let is_known = |point: &(usize, usize)| {
            let is_free = |line: &str| {
                let number = line.split_once(". ").and_then(|it| it.0.parse().ok());
                let words = line.split_once(". ").map_or("", |it| it.1);
                let place = |point: &(usize, usize)| {
                    let mut all = points.iter();
                    all.position(|other| other == point)
                };
                let above = place(point).unwrap_or(0);
                let stands = joined.text.split(['\n', '\r']);
                let mut stands = stands.filter(|line| numbers(line).len() == 1).take(above);
                number == Some(point.1) && !stands.any(|line| line.ends_with(words))
            };
            let mut lines = texts.iter().flat_map(|text| text.split(['\n', '\r']));
            given.contains(point) || heads.contains(point) && lines.any(is_free)
        };
        let strange = points.iter().skip(1).find(|point| !is_known(point));
        let [_, ours, theirs] = texts.each_ref().map(|text| numbers(text));
        let is_cut = first.2.is_some() || second.2.is_some();
        // With two lists, what somebody says about another point than the top one is about the
        // other list. If the point was also written anew, nobody can know that it is the same.
        let is_anew = first.0[0].1 != second.0[0].1;
        let is_right = points.first().is_none_or(|top| {
            let is_other = |side: &[(usize, usize)]| {
                is_cut && (is_anew || top.0 != side[0].0) && is_known(top)
            };
            // Each can begin with another point. If both gave the first one that they share the same
            // number, there is nothing to ask.
            let is_in =
                |side: &[(usize, usize)], point: usize| side.iter().any(|other| other.0 == point);
            let mut all = points.iter();
            let shared = all.find(|it| is_in(&ours, it.0) && is_in(&theirs, it.0));
            let is_in_both = |it: &(usize, usize)| ours.contains(it) && theirs.contains(it);
            let is_same = is_known(top) && (is_mixed || shared.is_some_and(is_in_both));
            // A number that is wider or less wide doesn't go in if the point has more lines.
            let width = |number: usize| number.to_string().len();
            let is_wide = |said: usize| has_more && width(said) != width(top.1);
            match (first.1, second.1) {
                (Some(a), Some(b)) if a != b => is_same || is_other(&ours) || is_other(&theirs),
                (Some(said), _) => top.1 == said || is_other(&ours) || is_wide(said) && is_same,
                (None, Some(said)) => {
                    top.1 == said || is_other(&theirs) || is_wide(said) && is_same
                }
                // Then only points went or came.
                (None, None) => true,
            }
        });
        let has_place = !joined.places.is_empty();
        assert!(
            has_place || is_right,
            "first {:?}, second {:?}\n{texts:?}\n{joined:?}",
            first.1,
            second.1
        );
        assert!(
            has_place || strange.is_none(),
            "{strange:?}\n{texts:?}\n{joined:?}"
        );
        let parts = pieces(&joined.text);
        // The second paragraph of a point still belongs to it.
        let is_alone = |piece: &Piece| joined.text[piece.from..piece.to].trim() == "more";
        assert!(!parts.iter().any(is_alone), "{texts:?}\n{joined:?}");
        // At a place, the text has the first one's words. Only the number can be another one.
        for place in &joined.places {
            if let (Some(piece), Some(first)) = (place.piece, &place.first) {
                let piece = &parts[piece as usize];
                let words = |text: &str| -> String {
                    let text = text.trim_start_matches(|c: char| c.is_ascii_digit());
                    text.trim_end().to_owned()
                };
                let there = words(&joined.text[piece.from..piece.to]);
                assert!(
                    words(first).starts_with(&there),
                    "{place:?}\n{texts:?}\n{joined:?}"
                );
            }
        }
        if end != "\n" {
            let rest = joined.text.replace(end, "");
            assert!(!rest.contains(['\n', '\r']), "{texts:?}\n{joined:?}");
        }
        assert!(joined.text.contains("The very end."), "{joined:?}");
        places += u64::from(has_place);
        needless += u64::from(has_place && (first.1.is_none() || second.1.is_none()));
    }
    println!(
        "{all} rounds, {places} with places, {needless} of them where only one said something"
    );
}

/// One ticks boxes of a list, and the other one only sorts it or turns it around. Each thing is
/// there once, so the right page is known: the order of the one and the ticks of the other.
#[test]
fn a_sorted_list_keeps_the_ticks_of_the_other() {
    const THINGS: [&str; 9] = [
        "Milk", "Bread", "Eggs", "Tea", "Apples", "Rice", "Cheese", "Salt", "Soap",
    ];
    let mut dice = Dice::new("a_sorted_list_keeps_the_ticks_of_the_other");
    let all = rounds(300);
    let (mut wrong, mut needless) = (0, 0);
    for _ in 0..all {
        let is_long = dice.one_in(3);
        let mut things = THINGS.map(|thing| {
            let more = if is_long { " for all of us today" } else { "" };
            format!("{thing}{more}")
        });
        for at in (1..things.len()).rev() {
            things.swap(at, dice.below(at + 1));
        }
        let count = 2 + dice.below(6);
        let base: Vec<Line> = things[..count]
            .iter()
            .map(|thing| (thing.clone(), dice.one_in(4)))
            .collect();
        let mut ticked = base.clone();
        for _ in 0..=dice.below(2) {
            ticked[dice.below(count)].1 = true;
        }
        let mut order: Vec<usize> = (0..count).collect();
        if dice.one_in(2) {
            order.sort_by_key(|&at| &base[at].0);
        } else {
            order.reverse();
        }
        let write = |day: &str, order: &[usize], lines: &[Line]| {
            let lines: String = order.iter().map(|&at| show(3, &lines[at])).collect();
            format!("# Week\n\nWe go on {day}.\n\n## List\n\n{lines}\n## Costs\n\nAbout 80.\n")
        };
        let as_is: Vec<usize> = (0..count).collect();
        let page = write("Saturday", &as_is, &base);
        let here = write("Saturday", &as_is, &ticked);
        let there = write("Sunday", &order, &base);
        let right = write("Sunday", &order, &ticked);
        for (first, second) in [(&here, &there), (&there, &here)] {
            let joined = join(&page, first, second);
            needless += u64::from(!joined.places.is_empty());
            if joined.text != right {
                wrong += 1;
                println!("wrong:\nbase {page:?}\nfirst {first:?}\nsecond {second:?}");
                println!("text {:?}\nright {right:?}\n", joined.text);
            }
        }
    }
    println!("{all} rounds, {wrong} wrong, {needless} asked without need");
    assert_eq!((wrong, needless), (0, 0), "of {all}");
}

#[test]
fn everyday_pairs() {
    let mut dice = Dice::new("everyday_pairs");
    let all = rounds(1_000);
    let mut asked = [0; 4];
    let mut questions = 0;
    for _ in 0..all {
        let n = 3 + dice.below(6);
        let at = dice.below(n);
        let list: String = (0..n)
            .map(|i| format!("- [ ] task {i} for today\n"))
            .collect();
        let one = format!("## Work\n\n{list}");
        let two = "## Later\n\nLeave this here.\n";
        let page = format!("{one}\n{two}");
        let moved = format!("{two}\n{one}");
        let tick = |s: &str| s.replace(&format!("[ ] task {at}"), &format!("[x] task {at}"));
        let edit = |s: &str| s.replace(&format!("{at} for today"), &format!("{at} for tomorrow"));
        let add = |s: &str, what| s.replace("\n## Later", &format!("- {what}\n\n## Later"));
        let split = page.replace(
            &format!("- [ ] task {at}"),
            &format!("### Next\n\n- [ ] task {at}"),
        );
        for (i, (a, b, want)) in [
            (tick(&page), moved.clone(), tick(&moved)),
            (edit(&page), moved.clone(), edit(&moved)),
            (
                add(&page, "one"),
                add(&page, "two"),
                add(&add(&page, "one"), "two"),
            ),
            (edit(&page), split.clone(), edit(&split)),
        ]
        .into_iter()
        .enumerate()
        {
            for (first, second) in [(&a, &b), (&b, &a)] {
                let joined = join(&page, first, second);
                questions += joined.places.len();
                asked[i] += usize::from(!joined.places.is_empty());
                if joined.places.is_empty() {
                    let want = if i == 2 && first == &b {
                        add(&b, "one")
                    } else {
                        want.clone()
                    };
                    let lines = |s: &str| {
                        s.lines()
                            .filter(|s| !s.is_empty())
                            .collect::<Vec<_>>()
                            .join("\n")
                    };
                    assert_eq!(
                        lines(&joined.text),
                        lines(&want),
                        "{page:?} {first:?} {second:?}"
                    );
                }
            }
        }
    }
    println!("{all} rounds both ways, {asked:?} asked, {questions} questions");
    assert_eq!(asked, [0; 4]);
}
