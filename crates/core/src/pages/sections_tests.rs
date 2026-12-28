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
