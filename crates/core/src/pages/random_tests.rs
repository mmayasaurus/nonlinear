//! Many random pages, each changed by two sides. New ones at each run. The seed is printed if
//! something fails. `PAGES_SEED=…` runs that one again, and `PAGES_ROUNDS=100000` runs more.
#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::cast_possible_truncation
)]

use std::collections::{HashMap, HashSet};

use super::join::{Joined, join};
use super::pieces::{PieceKind, pieces};
use super::samples::SAMPLES;
use super::spelling::{keep_spelling, means};

pub(super) fn rounds(usual: u64) -> u64 {
    std::env::var("PAGES_ROUNDS").map_or(usual, |number| number.parse().unwrap())
}

/// Numbers that look random, and are the same again for the same seed.
pub(super) struct Dice(u64);

impl Dice {
    pub fn new(test: &str) -> Self {
        let seed = std::env::var("PAGES_SEED")
            .map_or_else(|_| rand::random(), |number| number.parse().unwrap());
        println!("{test}: PAGES_SEED={seed}");
        Dice(seed)
    }

    fn next(&mut self) -> u64 {
        // SplitMix64.
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut one = self.0;
        one = (one ^ (one >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        one = (one ^ (one >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        one ^ (one >> 31)
    }

    pub fn below(&mut self, end: usize) -> usize {
        (self.next() % end.max(1) as u64) as usize
    }

    fn one_in(&mut self, many: usize) -> bool {
        self.below(many) == 0
    }

    fn pick<'a, T: ?Sized>(&mut self, of: &[&'a T]) -> &'a T {
        of[self.below(of.len())]
    }

    /// A place between two letters.
    fn place_in(&mut self, text: &str) -> usize {
        let all: Vec<usize> = text.char_indices().map(|(at, _)| at).collect();
        all.get(self.below(all.len())).copied().unwrap_or(0)
    }

    /// Bits of Markdown in any order, mostly nonsense.
    pub fn scribble(&mut self) -> String {
        const BITS: &[&str] = &[
            "a",
            "word",
            "日本",
            "ا",
            "👩‍👧",
            " ",
            "  ",
            "    ",
            "\t",
            "\n",
            "\n",
            "\n",
            "\n\n",
            "\r\n",
            "\r",
            "- ",
            "* ",
            "1. ",
            "[ ] ",
            "[x] ",
            "> ",
            ">",
            "# ",
            "## ",
            "---",
            "===",
            "```",
            "~~~",
            "`",
            "|",
            "| a | b |\n|---|---|\n",
            "<div>",
            "</div>",
            "<!--",
            "-->",
            "[^1]: ",
            "[a]: /b",
            "[!note] ",
            "\\",
            "&amp;",
            "key: v",
            "*",
            "_",
            "[",
            "]",
            "(",
            ")",
            "\u{0}",
            "\u{feff}",
            "$$",
            "%%",
        ];
        let len = self.below(40);
        (0..len).map(|_| self.pick(BITS)).collect()
    }
}

/// A piece of a page that the test wrote, so that it knows what became of it. Each has a word
/// that is nowhere else.
#[derive(Debug, Clone, PartialEq)]
struct Line {
    /// Of the piece it was at first.
    id: usize,
    /// Its newest word that is nowhere else.
    mark: String,
    text: String,
}

struct Writer<'d> {
    dice: &'d mut Dice,
    words: usize,
    /// Whether somebody made two paragraphs of one, or one of two.
    is_halved: bool,
}

const WORDS: &[&str] = &[
    "claim",
    "agent",
    "page",
    "ends",
    "after",
    "quiet",
    "minutes",
    "the",
    "owner",
    "says",
    "so",
    "it",
    "waits",
    "until",
    "everybody",
    "has",
    "read",
    "what",
    "was",
    "there",
    "before",
    "一",
    "二",
    "請求",
    "نص",
    "👍🏽",
];

impl Writer<'_> {
    /// A word that nobody has yet.
    fn mark(&mut self) -> String {
        self.words += 1;
        format!("w{}w", self.words)
    }

    fn sentence(&mut self) -> String {
        let len = 4 + self.dice.below(9);
        let mut words: Vec<String> = (0..len).map(|_| self.dice.pick(WORDS).to_owned()).collect();
        let at = self.dice.below(len + 1);
        words.insert(at, self.mark());
        words.join(" ")
    }

    fn line(&mut self) -> Line {
        let words = self.sentence();
        let id = self.words;
        let mark = format!("w{id}w");
        let text = match self.dice.below(22) {
            0..=6 => words,
            7..=8 => format!("## {words}"),
            9..=10 => format!("- {words}"),
            11..=12 => format!("  - {words}"),
            13..=14 => format!("- [{}] {words}", self.dice.pick(&[" ", "x"])),
            15 => format!("```\n{words}\n\n---\n```"),
            16 => format!("> {words}"),
            17 => format!("<div>\n{words}\n</div>"),
            18 => format!("{words}\n{}", self.sentence()),
            19 => format!("1. {words}"),
            20 => format!("p{id}: {words}"),
            _ => {
                let mut table = format!("| {words} | b |\n|---|---|");
                for _ in 0..self.dice.below(4) {
                    table += &format!("\n| {} | c |", self.sentence());
                }
                table
            }
        };
        Line { id, mark, text }
    }

    fn page(&mut self) -> Vec<Line> {
        (0..self.dice.below(14)).map(|_| self.line()).collect()
    }

    /// Makes two paragraphs of one, or one of two.
    fn halve_or_join(&mut self, page: &mut Vec<Line>, at: usize, touched: &mut HashSet<usize>) {
        let is_words = |line: &Line| {
            let has_mark = line.text.contains(": ") || line.text.starts_with("1. ");
            line.text.starts_with(char::is_alphanumeric) && !has_mark
        };
        if !is_words(&page[at]) {
            return;
        }
        if self.dice.one_in(2) {
            let id = page[at].id;
            let words = page[at].text.clone();
            let middle = words.len() / 2;
            let Some(half) = words.char_indices().map(|(at, _)| at).find(|&at| {
                at >= middle
                    && words[at..].starts_with([' ', '\n'])
                    && !words[at..].starts_with(" w")
            }) else {
                return;
            };
            touched.insert(id);
            self.is_halved = true;
            let mark = self.mark();
            page[at].text = words[..half].to_owned();
            let text = format!("{mark} {}", &words[half + 1..]);
            page.insert(at + 1, Line { id, mark, text });
        } else if at + 1 < page.len() && is_words(&page[at + 1]) {
            self.is_halved = true;
            let next = page.remove(at + 1);
            touched.extend([page[at].id, next.id]);
            page[at].text += &format!(" {}", next.text);
        }
    }

    /// Up to eight changes. Gives back which pieces of the page it touched.
    fn change(&mut self, page: &mut Vec<Line>) -> HashSet<usize> {
        let mut touched = HashSet::new();
        if self.dice.one_in(15) {
            // Everything anew.
            touched.extend(page.iter().map(|line| line.id));
            *page = self.page();
            return touched;
        }
        for _ in 0..self.dice.below(9) {
            let at = self.dice.below(page.len());
            match self.dice.below(14) {
                0..=2 => {
                    let line = self.line();
                    page.insert(self.dice.below(page.len() + 1), line);
                }
                _ if page.is_empty() => {}
                3..=5 => {
                    touched.insert(page[at].id);
                    let mark = self.mark();
                    let line = &mut page[at];
                    let both = format!("{} {mark}", line.mark);
                    line.text = line.text.replacen(&line.mark, &both, 1);
                    line.mark = mark;
                }
                6 => {
                    let id = page[at].id;
                    touched.insert(id);
                    page[at] = Line { id, ..self.line() };
                }
                7 => {
                    touched.insert(page.remove(at).id);
                }
                8 => {
                    let line = page.remove(at);
                    touched.insert(line.id);
                    page.insert(self.dice.below(page.len() + 1), line);
                }
                9 => self.halve_or_join(page, at, &mut touched),
                10..=11 if page[at].text.starts_with('|') => {
                    touched.insert(page[at].id);
                    page[at].text += &format!("\n| {} | d |", self.sentence());
                }
                _ => {
                    let line = &mut page[at];
                    if let Some(rest) = line.text.strip_prefix("- [ ] ") {
                        touched.insert(line.id);
                        line.text = format!("- [x] {rest}");
                    }
                }
            }
        }
        touched
    }
}

/// Properties stand at the top, and numbered points are counted.
fn write(page: &[Line]) -> String {
    let (top, rest): (Vec<&Line>, Vec<&Line>) = page
        .iter()
        .partition(|line| line.text.starts_with('p') && line.text.contains(": "));
    let mut text = String::new();
    if !top.is_empty() {
        let lines: Vec<&str> = top.iter().map(|line| line.text.as_str()).collect();
        text = format!("---\n{}\n---\n\n", lines.join("\n"));
    }
    let mut before = "";
    let mut number = 0;
    for line in &rest {
        let is_point = |text: &str| text.trim_start().starts_with("- ");
        let is_numbered = |text: &str| text.starts_with("1. ");
        if !before.is_empty() {
            let is_list = is_point(&line.text) && is_point(before)
                || is_numbered(&line.text) && is_numbered(before);
            text.push_str(if is_list { "\n" } else { "\n\n" });
        }
        if let Some(words) = line.text.strip_prefix("1. ") {
            number += 1;
            text += &format!("{number}. {words}");
        } else {
            number = 0;
            text.push_str(&line.text);
        }
        before = &line.text;
    }
    if !rest.is_empty() {
        text.push('\n');
    }
    text
}

/// The words that are there once only, and how often each is in a text.
fn marks(text: &str) -> HashMap<&str, usize> {
    let mut all = HashMap::new();
    for word in text.split(|letter: char| !letter.is_ascii_alphanumeric()) {
        if word.len() > 2 && word.starts_with('w') && word.as_bytes()[1].is_ascii_digit() {
            *all.entry(word).or_default() += 1;
        }
    }
    all
}

/// Six words behind each other that say something, and how often they are in a text.
fn runs(text: &str) -> HashMap<String, usize> {
    let mut all = HashMap::new();
    for piece in pieces(text) {
        let words: Vec<&str> = text[piece.from..piece.to].split_whitespace().collect();
        for run in words.windows(6) {
            let says = |word: &&&str| word.contains(char::is_alphanumeric);
            let count = run.iter().filter(says).count();
            let run = run.join(" ");
            let letters = run.chars().filter(|letter| letter.is_alphanumeric());
            if letters.count() >= 10 && count >= 3 {
                *all.entry(run).or_default() += 1;
            }
        }
    }
    all
}

fn beside(joined: &Joined) -> String {
    let mut text = String::new();
    for place in &joined.places {
        for words in [&place.first, &place.second].into_iter().flatten() {
            text += words;
            text += "\n\n";
        }
    }
    text
}

/// Every piece of `text` by its words. The tick, the number of a point and the line ends can
/// come from the other side, and blank lines are nobody's words.
fn written(text: &str) -> HashSet<String> {
    let mut all = HashSet::new();
    for piece in pieces(text) {
        let mut words = text[piece.from..piece.to]
            .replace("\r\n", "\n")
            .replace('\r', "\n");
        if matches!(piece.kind, PieceKind::Item { .. }) {
            let number = |letter: char| letter.is_ascii_digit() || " >\t".contains(letter);
            words = words
                .trim_start_matches(number)
                .replace("[x]", "[ ]")
                .replace("[X]", "[ ]");
        }
        if piece.kind != PieceKind::Gap {
            all.insert(words.strip_suffix('\n').unwrap_or(&words).to_owned());
        }
    }
    all
}

/// Each piece is one that somebody wrote, and not half of each.
fn nothing_mixed(base: &str, first: &str, second: &str, joined: &Joined) {
    let (ours, theirs) = (written(first), written(second));
    for piece in written(&joined.text) {
        assert!(
            ours.contains(&piece) || theirs.contains(&piece),
            "{piece:?} is a mixture\nbase {base:?}\nfirst {first:?}\nsecond {second:?}\n{joined:?}"
        );
    }
}

/// What has to be true of every join, seen from the texts alone.
fn nothing_lost_doubled_or_mixed(
    [base, first, second]: [&str; 3],
    joined: &Joined,
    is_halved: bool,
) {
    let say = || format!("base {base:?}\nfirst {first:?}\nsecond {second:?}\n{joined:?}");
    let there = marks(&joined.text);
    let beside = beside(joined);
    let beside = marks(&beside);
    let (was, a, b) = (marks(base), marks(first), marks(second));
    let twice = there.iter().filter(|(_, count)| **count > 1).count();
    if !is_halved {
        assert_eq!(twice, 0, "something is there twice\n{}", say());
    } else if twice > 0 {
        // If a paragraph was cut in two, a word or two of it can be in both halves with much
        // around it that is new. More than that is there once.
        let (in_base, in_first, in_second) = (runs(base), runs(first), runs(second));
        for (run, count) in runs(&joined.text) {
            let once = |all: &HashMap<String, usize>| all.get(&run).copied() == Some(1);
            let is_twice = count > 1 && once(&in_base) && once(&in_first) && once(&in_second);
            assert!(!is_twice, "{run:?} is there twice\n{}", say());
        }
    }
    for word in a.keys().chain(b.keys()) {
        let is_kept = there.contains_key(word) || beside.contains_key(word);
        let is_new = !was.contains_key(word);
        let is_in_both = a.contains_key(word) && b.contains_key(word);
        assert!(
            is_kept || !(is_new || is_in_both),
            "{word} is lost\n{}",
            say()
        );
    }
    nothing_mixed(base, first, second, joined);
}

#[test]
fn nothing_is_ever_lost_or_doubled() {
    let mut dice = Dice::new("nothing_is_ever_lost_or_doubled");
    let all = rounds(10_000);
    // How often nothing was joined, and how often a place was named though the two had touched
    // different pieces.
    let (mut given_up, mut needless) = (0, 0);
    for _ in 0..all {
        let mut writer = Writer {
            dice: &mut dice,
            words: 0,
            is_halved: false,
        };
        let page = writer.page();
        let (mut first, mut second) = (page.clone(), page.clone());
        let touched = writer.change(&mut first);
        let also = writer.change(&mut second);
        let is_halved = writer.is_halved;
        let (page, first, mut second) = (write(&page), write(&first), write(&second));
        if dice.one_in(10) {
            // From a program that writes other line ends.
            second = second.replace('\n', "\r\n");
        }
        let joined = join(&page, &first, &second);
        nothing_lost_doubled_or_mixed([&page, &first, &second], &joined, is_halved);
        let is_whole = joined.places.len() == 1
            && joined.places[0].second.as_deref() == Some(second.as_str())
            && joined.places[0].first.as_deref() == Some(first.as_str());
        given_up += u64::from(is_whole && !page.is_empty());
        // One took all properties away, and the other wrote one more: there is no top to put it.
        let has_top = |text: &str| text.starts_with("---");
        let is_topless = has_top(&page) && has_top(&first) != has_top(&second);
        if touched.is_disjoint(&also) && !is_topless && !joined.places.is_empty() {
            needless += 1;
            println!(
                "without need:\n{page:?}\n{first:?}\n{second:?}\n{:?}\n",
                joined.places
            );
        }
    }
    println!("{all} rounds, {given_up} given up, {needless} asked without need");
    assert!(given_up * 1_000 <= all, "{given_up} of {all} given up");
    assert!(
        needless * 1_000 <= all,
        "{needless} of {all} asked without need"
    );
}

/// Texts that make no sense, where a piece of one can swallow what the other wrote.
#[test]
fn nonsense_is_never_lost_either() {
    let mut dice = Dice::new("nonsense_is_never_lost_either");
    for _ in 0..rounds(2_000) {
        let base = if dice.one_in(3) {
            dice.scribble()
        } else {
            dice.pick(SAMPLES).to_owned()
        };
        let mut side = || {
            let mut text = base.clone();
            for _ in 0..dice.below(4) {
                let at = dice.place_in(&text);
                if dice.one_in(3) {
                    text = text[..at].to_owned();
                } else {
                    text.insert_str(at, &dice.scribble());
                }
            }
            text
        };
        let (first, second) = (side(), side());
        let joined = join(&base, &first, &second);
        nothing_mixed(&base, &first, &second, &joined);
        // Each line that one of them wrote is somewhere, with its letters. The letter in a box
        // and the number of a point can come from the other side.
        let letters = |line: &str| {
            let only = line.chars().filter(|letter| letter.is_alphanumeric());
            only.collect::<String>()
                .trim_start_matches(|letter: char| {
                    letter.is_ascii_digit() || matches!(letter, 'x' | 'X')
                })
                .to_owned()
        };
        let lines =
            |text: &str| -> HashSet<String> { text.split(['\n', '\r']).map(letters).collect() };
        let (had, there) = (lines(&base), lines(&joined.text));
        let beside = lines(&beside(&joined));
        for line in lines(&first).union(&lines(&second)) {
            assert!(
                had.contains(line) || there.contains(line) || beside.contains(line),
                "{line:?} is lost\nbase {base:?}\nfirst {first:?}\nsecond {second:?}\n{joined:?}"
            );
        }
    }
}

#[test]
fn the_old_spelling_never_changes_the_meaning() {
    let mut dice = Dice::new("the_old_spelling_never_changes_the_meaning");
    for _ in 0..rounds(1_500) {
        let old = if dice.one_in(3) {
            dice.scribble()
        } else {
            dice.pick(SAMPLES).to_owned()
        };
        let mut new = old
            .replace("\n- ", "\n* ")
            .replace("\n  - ", "\n    - ")
            .replace("---|", " :-- |");
        if dice.one_in(2) {
            let at = dice.place_in(&new);
            new.insert_str(at, &dice.scribble());
        }
        let kept = keep_spelling(&old, &new);
        assert_eq!(
            means(&kept),
            means(&new),
            "old {old:?}\nnew {new:?}\n{kept:?}"
        );
    }
}

#[test]
fn every_kind_of_piece_was_in_the_random_pages() {
    let mut dice = Dice::new("every_kind_of_piece_was_in_the_random_pages");
    let mut writer = Writer {
        dice: &mut dice,
        words: 0,
        is_halved: false,
    };
    let mut kinds = HashSet::new();
    for _ in 0..200 {
        let page = write(&writer.page());
        let all = pieces(&page).into_iter();
        kinds.extend(all.map(|piece| std::mem::discriminant(&piece.kind)));
    }
    let tick = None;
    for kind in [
        PieceKind::Heading(2),
        PieceKind::Text,
        PieceKind::Item { depth: 0, tick },
        PieceKind::Row,
        PieceKind::Code,
        PieceKind::Html,
        PieceKind::Property,
        PieceKind::Gap,
    ] {
        assert!(kinds.contains(&std::mem::discriminant(&kind)), "{kind:?}");
    }
}
