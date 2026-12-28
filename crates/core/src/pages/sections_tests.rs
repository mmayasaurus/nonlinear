//! Random pages on which each of both works in other sections. Between them stand headings that
//! nobody touches, so the right page is known: each section as the one who changed it has it.

use super::join::join;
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
    let all = rounds(5_000);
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

/// One ticks boxes of a list, and perhaps takes the ticked ones out. The other one sorts it, turns
/// it around, or changes it in other ways, and writes into two sentences elsewhere. What becomes
/// of the list can be a question, but the sentences have nothing to do with it.
#[test]
fn a_list_that_both_work_on_doesnt_give_up_the_page() {
    let mut dice = Dice::new("a_list_that_both_work_on_doesnt_give_up_the_page");
    let all = rounds(3_000);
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
                .all(|sentence| joined.text.contains(sentence));
            let is_whole = joined
                .places
                .iter()
                .any(|place| place.second.as_ref() == Some(second));
            if is_whole || !is_in {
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
/// put some in and take some out, with and without counting the others anew. Whoever is the only
/// one to say where the list begins is right, and if both say something else, there is a place.
#[test]
fn a_list_begins_where_somebody_said() {
    /// A point: its number and its words.
    type Points = Vec<(usize, String)>;
    let mut dice = Dice::new("a_list_begins_where_somebody_said");
    let all = rounds(5_000);
    let (mut places, mut needless) = (0, 0);
    for _ in 0..all {
        let mut pen = Pen { kind: 1, own: 0 };
        let begin = [0, 1, 1, 1, 7, 9][dice.below(6)];
        let has_more = dice.one_in(4);
        let base: Points = (0..2 + dice.below(5))
            .map(|at| (begin + at, pen.line(&mut dice)))
            .collect();
        let mut side = || {
            let mut points = base.clone();
            for _ in 0..dice.below(3) {
                let at = dice.below(points.len());
                match dice.below(4) {
                    0 => points[at].1 = pen.line(&mut dice),
                    1 => points.insert(at, (points[at].0, pen.line(&mut dice))),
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
            (points, said.filter(|&from| from != begin && is_told))
        };
        let (first, second) = (side(), side());
        let end = ["\n", "\r\n", "\r"][dice.below(3)];
        let write = |points: &Points, last: &str| {
            let list = points.iter().map(|(number, words)| {
                let blanks = " ".repeat(number.to_string().len() + 2);
                let more = if has_more { "\n\nBLANKSmore of it" } else { "" };
                format!("{number}. {words}{}\n", more.replace("BLANKS", &blanks))
            });
            let list: String = list.collect();
            format!("## The list\n\n{list}\n## The end\n\n{last}\n").replace('\n', end)
        };
        let texts = [
            write(&base, "The end."),
            write(&first.0, "The end."),
            write(&second.0, "The very end."),
        ];
        let joined = join(&texts[0], &texts[1], &texts[2]);
        let begins = |text: &str| -> Option<usize> {
            let mut lines = text.split(['\n', '\r']);
            lines.find_map(|line| line.split_once(". ")?.0.parse().ok())
        };
        let is_clash = matches!((first.1, second.1), (Some(a), Some(b)) if a != b);
        let is_right = match (first.1, second.1) {
            // Together they took all points out.
            _ if begins(&joined.text).is_none() => true,
            _ if is_clash => false,
            (Some(said), _) | (None, Some(said)) => begins(&joined.text) == Some(said),
            // Then only points went or came.
            (None, None) => true,
        };
        let has_place = !joined.places.is_empty();
        assert!(
            has_place || is_right,
            "first {:?}, second {:?}\n{texts:?}\n{joined:?}",
            first.1,
            second.1
        );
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
    let all = rounds(5_000);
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
