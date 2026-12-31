//! Many random pages, each changed by two sides. New ones at each run. The seed is printed if
//! something fails. `PAGES_SEED=…` runs that one again, and `PAGES_ROUNDS=100000` runs more.
//! On GitHub a pull request always gets the same ones: see `ci.yml`.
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
use super::words::words_of;

pub(super) fn rounds(usual: u64) -> u64 {
    std::env::var("PAGES_ROUNDS").map_or(usual, |number| number.parse().unwrap())
}

/// Each page gets a turn on both sides. Try every pair on the longer runs.
pub(super) fn pairs() -> impl Iterator<Item = (&'static str, &'static str)> {
    let stride = if std::env::var_os("PAGES_ROUNDS").is_some() {
        1
    } else {
        SAMPLES.len().div_ceil(6)
    };
    SAMPLES.iter().enumerate().flat_map(move |(i, &one)| {
        (0..SAMPLES.len())
            .step_by(stride)
            .map(move |j| (one, SAMPLES[(i + j + 1) % SAMPLES.len()]))
    })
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

    pub fn one_in(&mut self, many: usize) -> bool {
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
    for place in &joined.places {
        assert_ne!(place.first, place.second, "nothing to ask about\n{}", say());
    }
    nothing_mixed(base, first, second, joined);
}

#[test]
fn a_dispute_can_be_about_a_note_alone() {
    let middle = "## A\n\n## B\n\nnote\n\n## C\n";
    let left = "## A\n\nnote\n\n## B\n\n## C\n";
    let right = "## A\n\n## B\n\n## C\n\nnote\n";
    for (a, b) in [(left, right), (right, left)] {
        let draft = Joined {
            text: a.to_owned(),
            places: vec![],
            second: vec![],
        };
        assert!(heading_or_order_dispute([middle, a, b], &draft));
    }
    let base = "## Start\n\none\n\n## End\n\ntwo\n";
    let first = base.replace("one", "one\n\nnote");
    let second = base.replace("two", "two today");
    let wrong = second.replace("today", "today\n\nnote");
    for (a, b) in [(&first, &second), (&second, &first)] {
        let inputs = [base, a.as_str(), b.as_str()];
        let draft = Joined {
            text: wrong.clone(),
            places: vec![],
            second: vec![],
        };
        assert!(heading_or_order_dispute(inputs, &draft));
        assert!(!heading_or_order_dispute(inputs, &join(base, a, b)));
    }
}

#[test]
fn a_new_line_can_disagree_with_a_move_on_the_other_page() {
    let base = "## A\n\none\n\ntwo\n";
    let added = "## A\n\none\n\nnew\n\ntwo\n";
    let moved = "## A\n\ntwo\n\none\n";
    let draft = Joined {
        text: format!("{moved}\nnew\n"),
        places: vec![],
        second: vec![],
    };
    for (a, b) in [(added, moved), (moved, added)] {
        assert!(heading_or_order_dispute([base, a, b], &draft));
    }
}

// Count a question as necessary only with evidence from the pages.
// Here the random writers use ## headings and give each line its own words.
fn heading_or_order_dispute([base, a, b]: [&str; 3], draft: &Joined) -> bool {
    let saved = draft.text.as_str();
    let surviving: HashSet<_> = saved.lines().filter(|s| s.starts_with("## ")).collect();
    let [old, left, right, now] = [base, a, b, saved].map(|text| {
        let mut title = "";
        let mut lines = Vec::new();
        for line in text.lines().filter(|s| !s.is_empty()) {
            lines.push((line, title));
            if surviving.contains(line) {
                title = line;
            }
        }
        lines
    });
    let named = |line: &str| {
        draft
            .places
            .iter()
            .flat_map(|p| [&p.first, &p.second])
            .flatten()
            .any(|s| s.lines().any(|l| l == line))
    };
    now.iter().enumerate().any(|(i, &(line, home))| {
        if line.starts_with("## ") && base.lines().any(|s| s == line) || named(line) {
            return false;
        }
        // A move can cross a line that only the other writer added.
        // Try every pair independently on these short pages.
        if !line.starts_with("## ")
            && now[..i].iter().any(|&(earlier, title)| {
                if title != home || earlier.starts_with("## ") || named(earlier) {
                    return false;
                }
                let mut together = false;
                for page in [&old, &left, &right] {
                    if let (Some(x), Some(y)) = (
                        page.iter().rposition(|p| p.0 == line),
                        page.iter().position(|p| p.0 == earlier),
                    ) {
                        if x >= y {
                            return false;
                        }
                        together = true;
                    }
                }
                together
            })
        {
            return true;
        }
        let [was, first, second] =
            [&old, &left, &right].map(|page| page.iter().find(|p| p.0 == line).map(|p| p.1));
        if let (Some(before), Some(x), Some(y)) = (was, first, second) {
            if x == y {
                return home != x;
            }
            if x != before && y != before && [x, y].iter().all(|h| old.iter().any(|p| p.0 == *h)) {
                return true;
            }
        }
        if [first, second].contains(&Some(home)) {
            return was == Some(home) && [first, second].into_iter().flatten().any(|h| h != home);
        }
        // An earlier line shared with the other writer can bring a
        // note under a new heading that split the section.
        if home.is_empty() || old.iter().any(|p| p.0 == home) {
            return first.is_some() || second.is_some();
        }
        for (writer, other) in [(&left, &right), (&right, &left)] {
            if let Some(at) = writer.iter().position(|p| p.0 == line)
                && writer[..at]
                    .iter()
                    .rev()
                    .take_while(|p| !p.0.starts_with("## "))
                    .any(|p| other.contains(&(p.0, home)) && old.contains(p))
            {
                return false;
            }
        }
        first.is_some() || second.is_some()
    })
}

// Between the same two headings, compare the order of the surviving
// lines by their original numbers. A changed boundary touches both sides.
fn rearranged_together(page: &[Line], first: &[Line], second: &[Line]) -> bool {
    let heading = |line: &Line| line.text.starts_with("## ");
    let surviving = |lines: &[Line], other: &[Line]| {
        let mut ids: Vec<_> = lines
            .iter()
            .map(|l| l.id)
            .filter(|&id| other.iter().any(|l| l.id == id))
            .collect();
        ids.dedup(); // A paragraph can be cut in two.
        ids
    };
    let mut start = 0;
    for end in (0..page.len())
        .filter(|&i| heading(&page[i]))
        .chain([page.len()])
    {
        let rearranged = |side: &[Line]| {
            let position = |at: usize| side.iter().position(|l| l.text == page[at].text);
            let from = if start == 0 {
                Some(0)
            } else {
                position(start - 1).map(|n| n + 1)
            };
            let to = if end == page.len() {
                Some(side.len())
            } else {
                position(end)
            };
            let Some(lines) = from.zip(to).and_then(|(a, b)| side.get(a..b)) else {
                return true;
            };
            lines.iter().any(heading)
                || surviving(lines, page) != surviving(&page[start..end], side)
        };
        if rearranged(first) && rearranged(second) {
            return true;
        }
        start = end + 1;
    }
    false
}

#[test]
fn nothing_is_ever_lost_or_doubled() {
    let mut dice = Dice::new("nothing_is_ever_lost_or_doubled");
    // The allowed rate of giving up is one in a thousand.
    let all = rounds(1_000);
    // How often nothing was joined, and how often a place was named though the two had touched
    // different pieces.
    let (mut given_up, mut needless) = (0, 0);
    let (mut asked, mut questions) = (0, 0);
    let (mut required_whole, mut required) = (0, 0);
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
        let both_moved = rearranged_together(&page, &first, &second);
        let (page, first, mut second) = (write(&page), write(&first), write(&second));
        if dice.one_in(10) {
            // From a program that writes other line ends.
            second = second.replace('\n', "\r\n");
        }
        let joined = join(&page, &first, &second);
        nothing_lost_doubled_or_mixed([&page, &first, &second], &joined, is_halved);
        asked += usize::from(!joined.places.is_empty());
        questions += joined.places.len();
        let is_whole = joined.places.len() == 1
            && joined.places[0].second.as_deref() == Some(second.as_str())
            && joined.places[0].first.as_deref() == Some(first.as_str());
        given_up += u64::from(is_whole && !page.is_empty());
        if is_whole && !page.is_empty() {
            println!("given up:\n{page:?}\n{first:?}\n{second:?}\n");
        }
        // One took all properties away, and the other wrote one more: there is no top to put it.
        let has_top = |text: &str| text.starts_with("---");
        let is_topless = has_top(&page) && has_top(&first) != has_top(&second);
        // Something new under a heading that the other one took out has nowhere to stand.
        let headings = |text: &str| text.lines().filter(|line| line.starts_with("## ")).count();
        let is_headless = joined.places.iter().all(|place| place.was.is_none())
            && headings(&first) < headings(&page);
        let disjoint =
            touched.is_disjoint(&also) && !is_headless && !is_topless && !joined.places.is_empty();
        needless += u64::from(disjoint);
        if disjoint || is_whole && !page.is_empty() {
            // Keep the old totals. Separate questions that the four texts
            // require even when the two writers touched different lines.
            let draft = super::join::proposal(&page, &first, &second);
            if both_moved
                || !points_agree([&page, &first, &second], &draft)
                || heading_or_order_dispute([&page, &first, &second], &draft)
            {
                required += u64::from(disjoint);
                required_whole += u64::from(is_whole && !page.is_empty());
            }
        }
    }
    println!(
        "{all} rounds, {asked} asked, {questions} questions, {given_up} given up ({required_whole} with a list, heading or order dispute), {needless} asked on separate edits ({required} required by the lists, headings or order)"
    );
    assert!(
        (given_up - required_whole) * 1_000 <= all,
        "{given_up} of {all} given up"
    );
    assert!(
        (needless - required) * 100 <= all,
        "{needless} of {all} asked on separate edits"
    );
}

pub(super) const SHORT: [&str; 6] = ["done", "yes", "no", "to do", "open", "dropped"];

/// Each line keeps a word of its own. Two more can have the very same words
/// under different headings. Then we know them by where we wrote them.
#[test]
fn every_box_keeps_its_own_tick_and_words() {
    #[derive(Clone)]
    struct Line {
        id: usize,
        section: usize,
        words: String,
        tick: Option<bool>,
    }
    let mark = |tick| match tick {
        Some(true) => "- [x] ",
        Some(false) => "- [ ] ",
        None => "- ",
    };
    let mut dice = Dice::new("every_box_keeps_its_own_tick_and_words");
    for round in 0..rounds(300) {
        let sections = 1 + dice.below(4);
        let mut next = 0;
        let mut fresh = |dice: &mut Dice| {
            let id = next;
            next += 1;
            let words = match dice.below(6) {
                0 => format!("w{id}w"),
                1 => format!("box w{id}w"),
                2 => format!("w{id}w box"),
                3 => format!("check the w{id}w"),
                4 => format!("check w{id}w today"),
                _ => format!("write the w{id}w"),
            };
            Line {
                id,
                section: dice.below(sections),
                words,
                tick: (!dice.one_in(4)).then(|| dice.one_in(2)),
            }
        };
        let base: Vec<_> = (0..2 + dice.below(6)).map(|_| fresh(&mut dice)).collect();
        let mut sides = [base.clone(), base.clone()];
        for (side, word) in sides.iter_mut().zip(["today", "later"]) {
            for _ in 0..=dice.below(7) {
                let at = dice.below(side.len());
                match dice.below(8) {
                    0 | 1 => side.insert(at, fresh(&mut dice)),
                    _ if side.is_empty() => {}
                    2 => drop(side.remove(at)),
                    3 => {
                        let mut moved = side.remove(at);
                        moved.section = dice.below(sections);
                        side.insert(dice.below(side.len() + 1), moved);
                    }
                    4 if dice.one_in(3) => side[at].words = format!("{word} w{}w", side[at].id),
                    4 if dice.one_in(2) => side[at].words = format!("{word} {}", side[at].words),
                    4 => side[at].words += &format!(" {word}"),
                    5 => side[at].tick = side[at].tick.is_none().then(|| dice.one_in(2)),
                    _ => side[at].tick = Some(!side[at].tick.unwrap_or(false)),
                }
            }
        }
        let twins = sections > 1 && dice.one_in(4);
        // Make the two sides meet at a box or its heading, as well
        // as letting their independent edits meet by chance.
        let mut order: Vec<_> = (0..sections).collect();
        let mut changed = None;
        if sections > 1 {
            let section = dice.below(sections);
            let other = (section + 1 + dice.below(sections - 1)) % sections;
            match dice.below(4) {
                0 => {
                    if let Some(line) = base.iter().find(|line| line.tick.is_some()) {
                        for side in &mut sides {
                            side.retain(|l| l.id != line.id);
                            side.push(line.clone());
                        }
                        sides[0].last_mut().unwrap().words += " today";
                        sides[1].last_mut().unwrap().section = (line.section + 1) % sections;
                    }
                }
                1 => changed = Some(section),
                2 => {
                    order.swap(section, other);
                    let mut new = fresh(&mut dice);
                    new.section = section;
                    sides[1].push(new);
                }
                _ => {}
            }
        }
        let mut expected = [false; 2];
        let [mut before, mut a, mut b] = [(&base, ""), (&sides[0], " left"), (&sides[1], " right")]
            .map(|(lines, name)| {
                let mut page = String::new();
                for (at, &moved) in order.iter().enumerate() {
                    let section = if name == " left" { moved } else { at };
                    if sections > 1 {
                        let level = if section % 2 == 0 { "#" } else { "##" };
                        let edit = if changed == Some(section) { name } else { "" };
                        page += &format!("{level} h{section}h{edit}\n");
                    }
                    if twins && let Some(expected) = expected.get_mut(section) {
                        let tick = !name.is_empty() && dice.one_in(3);
                        *expected |= tick;
                        page += &format!("{}same words\n", mark(Some(tick)));
                    }
                    for line in lines.iter().filter(|line| line.section == section) {
                        page += &format!("{}{}\n", mark(line.tick), line.words);
                    }
                }
                page
            });
        // Sometimes both rewrite the last heading and one adds a subheading.
        if sections == 1 && round % 2 == 1 {
            before += "# end notes\n";
            a += "# end changes\n";
            b += "# end of the new list\n## details\n";
        }
        for (first, second, writers) in [
            (&a, &b, [&sides[0], &sides[1]]),
            (&b, &a, [&sides[1], &sides[0]]),
        ] {
            let joined = join(&before, first, second);
            let say = || format!("round {round}\n{before:?}\n{first:?}\n{second:?}\n{joined:?}");
            let asked = beside(&joined);
            let mut here = Vec::new();
            let mut headings = HashSet::new();
            let mut heading = if sections == 1 { "h0h" } else { "" };
            for line in joined.text.lines() {
                if line.starts_with('#') {
                    let name = line.split_whitespace().nth(1).unwrap();
                    assert!(headings.insert(name), "heading twice\n{}", say());
                    heading = name;
                } else {
                    here.push((heading, line));
                }
            }
            if twins {
                assert!(joined.text.matches("same words").count() <= 2, "{}", say());
                let mut missing = [0; 2];
                for (section, tick) in expected.into_iter().enumerate() {
                    let name = format!("h{section}h");
                    let want = format!("{}same words", mark(Some(tick)));
                    let found = here
                        .iter()
                        .filter(|(h, line)| *h == name && line.ends_with("same words"));
                    assert!(found.clone().count() <= 1, "twice in {name}\n{}", say());
                    if !found.clone().any(|(_, line)| *line == want) {
                        missing[usize::from(tick)] += 1;
                    }
                }
                for tick in [false, true] {
                    let want = format!("{}same words", mark(Some(tick)));
                    let named: usize = joined
                        .places
                        .iter()
                        .map(|place| {
                            let count = |part: &Option<String>| {
                                part.as_deref().unwrap_or_default().matches(&want).count()
                            };
                            count(&place.first).max(count(&place.second))
                        })
                        .sum();
                    assert!(
                        missing[usize::from(tick)] <= named,
                        "twin {want}\n{}",
                        say()
                    );
                }
            }
            for id in 0..next {
                let tag = format!("w{id}w");
                let mut found = here.iter().filter(|(_, line)| line.contains(&tag));
                let present = found.next();
                assert!(found.next().is_none(), "twice {tag}\n{}", say());
                let named = asked.lines().filter(|line| line.contains(&tag));
                let kept = present
                    .map(|(_, line)| *line)
                    .into_iter()
                    .chain(named.clone());
                let has_tick = |tick| {
                    kept.clone().any(|l| match tick {
                        Some(_) => l.starts_with(mark(tick)),
                        None => !l.starts_with("- ["),
                    })
                };
                let old = base.get(id);
                let mut both = true;
                let mut changed_tick = false;
                for (writer, side) in writers.iter().enumerate() {
                    let Some(line) = side.iter().find(|line| line.id == id) else {
                        both = false;
                        continue;
                    };
                    if old.is_some_and(|was| was.section != line.section) {
                        let section = format!("h{}h", line.section);
                        assert!(
                            present.is_some_and(|(h, _)| *h == section)
                                || joined.places.iter().any(|p| [&p.first, &p.second][writer]
                                    .as_deref()
                                    .is_some_and(|words| words.contains(&tag))),
                            "move {tag}\n{}",
                            say()
                        );
                    }
                    if old.is_none() {
                        let section = format!("h{}h", line.section);
                        let want = format!("{}{}", mark(line.tick), line.words);
                        assert!(
                            present.is_some_and(|(h, l)| *h == section && *l == want)
                                || named.clone().any(|l| l == want),
                            "new {tag}\n{}",
                            say()
                        );
                    }
                    if old.is_none_or(|was| was.words != line.words) {
                        assert!(
                            kept.clone().any(|l| {
                                l.strip_prefix("- [x] ")
                                    .or_else(|| l.strip_prefix("- [ ] "))
                                    .or_else(|| l.strip_prefix("- "))
                                    == Some(line.words.as_str())
                            }),
                            "words {tag}\n{}",
                            say()
                        );
                    }
                    if old.is_none_or(|was| was.tick != line.tick) {
                        changed_tick = true;
                        assert!(has_tick(line.tick), "tick {tag}\n{}", say());
                    }
                }
                if both
                    && !changed_tick
                    && let Some(line) = old
                {
                    assert!(has_tick(line.tick), "changed {tag}\n{}", say());
                }
                assert!(!both || kept.count() > 0, "gone {tag}\n{}", say());
            }
        }
    }

    // A moved tick must be shown by its own writer. A question about
    // a twin with another list sign cannot answer for it.
    for round in 0..rounds(300) {
        let task = dice.pick(&["server", "mail", "front door", "test results"]);
        let words = format!("check the {task}");
        let [sign, one, other] = [["-", "+", "*"], ["+", "*", "-"], ["*", "-", "+"]][dice.below(3)];
        let tick = format!("{sign} [x] {words}");
        let unticked = format!("{sign} [ ] {words}");
        let mut pages = [String::new(), String::new(), String::new()];
        let aside = dice.one_in(2);
        if aside {
            // A short number can pull the following paragraph into
            // the point when the old stretch is put back.
            let wide = 10 + dice.below(90);
            let narrow = 1 + dice.below(9);
            let indent = " ".repeat(2 + dice.below(3));
            let child = dice.pick(&["child text to move", "other words to move"]);
            pages = [
                format!(
                    "{wide}. top item\n\n{indent}old paragraph\n\n- !\n  - !\n    - {child}\n\nMiddle.\n\n- parent\n  - next\n\n"
                ),
                format!(
                    "{}. top item\n\nnew paragraph\n\n- !\n  - !\n    - {child} again\n\nMiddle changed.\n\n",
                    wide + 1
                ),
                format!(
                    "{narrow}. top item\n\nmore prose\n\n- !\n  - !\n\nMiddle.\n\n- parent\n  - next\n    - {child}\n\n"
                ),
            ];
        }
        let twin = dice.one_in(2) || !aside;
        // The two headings can have the same words, even at the same level.
        let earlier = dice.pick(&["# Earlier", "# Later", "## Later"]);
        let edit = dice.below(3);
        if twin {
            pages[0] += &format!("{earlier}\n{one} [x] {words}\n\n");
            pages[1] += &format!("{earlier}\n\n");
            pages[2] += &format!("{earlier}\n{other} [x] {words}\n\n");
            if edit == 0 {
                pages[1] += &format!("{one} [ ] check the notes\n");
            }
        }
        pages[1] += &format!("# Here\n{unticked}\n\n# Later\n");
        if twin && edit == 1 {
            pages[1] += &format!("{one} [ ] check the notes\n");
        }
        pages[0] += &format!("# Here\n{tick}\n\n# Later\n");
        pages[2] += &format!("# Here\n\n# Later\n{tick}\n");
        if aside {
            for (page, number) in pages.iter_mut().zip([1, 2, 3 + dice.below(7)]) {
                *page += &format!("\n{number}. last item\n");
            }
        }
        let [old, edit, moved] = pages;
        for (a, b, writer) in [(&edit, &moved, 1), (&moved, &edit, 0)] {
            let joined = join(&old, a, b);
            let kept = joined
                .text
                .rsplit_once("\n# Later\n")
                .is_some_and(|(_, list)| {
                    list.lines()
                        .take_while(|l| !l.starts_with('#'))
                        .any(|l| l == tick)
                });
            let asked = joined.places.iter().any(|p| {
                [&p.first, &p.second][writer]
                    .as_ref()
                    .is_some_and(|s| s.lines().any(|l| l == tick))
            });
            assert!(
                kept || asked,
                "round {round}\n{old:?}\n{a:?}\n{b:?}\n{joined:?}"
            );
        }
    }
}

/// The words of a line and its tick.
type Short = (String, bool);

/// Which line of the side each line of the base became, if it is still there.
type Story = Vec<Option<usize>>;

/// Another story counts too if it needs hardly more: less than one line that goes and one that
/// comes, with a tick.
const SLACK: usize = 15;

/// All ways in which a side can have come from the base with hardly more changes than needed,
/// the shortest first. Nobody can tell from the texts which of them it was.
fn stories(base: &[Short], side: &[Short]) -> Vec<Story> {
    fn go(
        (base, side): (&[Short], &[Short]),
        (at, to): (usize, usize),
        cost: usize,
        most: usize,
        story: &mut Story,
        found: &mut Vec<(usize, Story)>,
    ) {
        // At least so many still have to come or go.
        let rest = (base.len() - at).abs_diff(side.len() - to) * 11;
        if cost + rest > most {
            return;
        }
        if at == base.len() {
            found.push((cost + rest, story.clone()));
            return;
        }
        for now in to..side.len() {
            let is_same = usize::from(base[at].0 != side[now].0) * 10
                + usize::from(base[at].1 != side[now].1) * 3;
            story.push(Some(now));
            let cost = cost + (now - to) * 11 + is_same;
            go((base, side), (at + 1, now + 1), cost, most, story, found);
            story.pop();
        }
        story.push(None);
        go((base, side), (at + 1, to), cost + 11, most, story, found);
        story.pop();
    }
    let mut most = base.len().abs_diff(side.len()) * 11;
    loop {
        let mut found = Vec::new();
        go((base, side), (0, 0), 0, most, &mut Vec::new(), &mut found);
        if let Some(least) = found.iter().map(|(cost, _)| *cost).min() {
            found.retain(|(cost, _)| *cost <= least + SLACK);
            if most >= least + SLACK {
                found.sort();
                return found.into_iter().map(|(_, story)| story).collect();
            }
            most = least + SLACK;
        } else {
            most += 10;
        }
    }
}

fn once(lines: &[Short], words: &str) -> Option<usize> {
    let mut all = (0..lines.len()).filter(|&at| lines[at].0 == words);
    all.next().filter(|_| all.next().is_none())
}

/// The same story, but lines that are gone here and there with the same words, once in both
/// texts, were moved.
fn with_moves(base: &[Short], side: &[Short], story: &Story) -> Story {
    let mut story = story.clone();
    for (at, was) in base.iter().enumerate() {
        if story[at].is_none()
            && once(base, &was.0).is_some()
            && let Some(now) = once(side, &was.0)
            && !story.contains(&Some(now))
        {
            story[at] = Some(now);
        }
    }
    story
}

#[test]
fn a_sort_can_also_tick_a_box_and_replace_one_line() {
    let base = [
        ("dropped".to_owned(), false),
        ("no".to_owned(), false),
        ("open".to_owned(), false),
    ];
    let other = [
        ("open".to_owned(), true),
        ("no".to_owned(), false),
        ("to do".to_owned(), false),
    ];
    assert!(after_moves(&base, &other).contains(&vec![Some(2), Some(1), Some(0)]));
}

#[test]
fn unchanged_ends_can_hide_a_swap() {
    let mut base =
        ["to do", "no", "no", "open", "to do", "done"].map(|words| (words.to_owned(), false));
    base[0].1 = true;
    let mut first = base.clone();
    first.swap(2, 4);
    first[3].1 = true;
    let mut second = base.clone();
    second[4].1 = true;
    let swapped = [0, 1, 4, 3, 2, 5].map(Some).to_vec();
    assert!(after_moves(&base, &first).contains(&swapped));
    let stayed = (0..6).map(Some).collect();
    let mut want = first.to_vec();
    want[2].1 = true;
    want.sort();
    let a = (first.as_slice(), &swapped);
    let b = (second.as_slice(), &stayed);
    for sides in [[a, b], [b, a]] {
        assert_eq!(told(&base, sides, true).as_ref(), Some(&want));
    }
}

/// A sort can go with other changes. First put the unique labels back
/// together, even across other lines. Try the same short stories on the
/// lines left over. A move doesn't need a deletion and an insertion.
fn after_moves(base: &[Short], side: &[Short]) -> Vec<Story> {
    // Equal lines at either end are already paired, ticks and all.
    // Their words can still be unique among the lines that changed.
    let front = base.iter().zip(side).take_while(|(a, b)| a == b).count();
    let back = base[front..]
        .iter()
        .rev()
        .zip(side[front..].iter().rev())
        .take_while(|(a, b)| a == b)
        .count();
    let was = &base[front..base.len() - back];
    let now = &side[front..side.len() - back];
    let mut fixed: Story = (0..front).map(Some).collect();
    fixed.extend(was.iter().map(|(words, _)| {
        once(was, words)
            .and_then(|_| once(now, words))
            .map(|i| front + i)
    }));
    fixed.extend((side.len() - back..side.len()).map(Some));
    if fixed
        .iter()
        .enumerate()
        .all(|(i, at)| at.is_none_or(|n| n == i))
    {
        return Vec::new();
    }
    let old: Vec<_> = (0..base.len()).filter(|&i| fixed[i].is_none()).collect();
    let new: Vec<_> = (0..side.len())
        .filter(|i| !fixed.contains(&Some(*i)))
        .collect();
    let left = |lines: &[Short], indices: &[usize]| {
        indices
            .iter()
            .map(|&i| lines[i].clone())
            .collect::<Vec<_>>()
    };
    stories(&left(base, &old), &left(side, &new))
        .into_iter()
        .map(|story| {
            let mut all = fixed.clone();
            for (&was, at) in old.iter().zip(story) {
                all[was] = at.map(|n| new[n]);
            }
            all
        })
        .collect()
}

/// What the page has to have by these two stories, in any order. `None` if both changed the same
/// line. Then there has to be a place.
fn told(base: &[Short], sides: [(&[Short], &Story); 2], is_once: bool) -> Option<Vec<Short>> {
    let [(first, a), (second, b)] = sides;
    let mut page = Vec::new();
    for (at, was) in base.iter().enumerate() {
        let (a, b) = (a[at].map(|now| &first[now]), b[at].map(|now| &second[now]));
        page.extend(match (a, b) {
            (None, None) => None,
            (Some(one), None) | (None, Some(one)) if one == was => None,
            (Some(a), Some(b)) => {
                let words = match (a.0 == was.0, b.0 == was.0) {
                    (true, _) => &b.0,
                    (_, true) => &a.0,
                    _ if a.0 == b.0 => &a.0,
                    _ => return None,
                };
                Some((words.clone(), if a.1 == was.1 { b.1 } else { a.1 }))
            }
            _ => return None,
        });
    }
    let new = |side: &[Short], story: &Story| -> Vec<Short> {
        let is_new = |now: &usize| !story.contains(&Some(*now));
        let all = (0..side.len()).filter(is_new);
        all.map(|now| side[now].clone()).collect()
    };
    let ours = new(first, a);
    let mut theirs = new(second, b);
    if is_once {
        for one in &ours {
            if let Some(at) = theirs.iter().position(|other| other == one) {
                theirs.remove(at);
            }
        }
    }
    page.extend(ours.into_iter().chain(theirs));
    page.sort();
    Some(page)
}

/// Whether all of the few are among the many, each as often. Both are sorted.
fn holds(many: &[String], few: &[String]) -> bool {
    let mut many = many.iter();
    few.iter().all(|line| many.any(|other| other == line))
}

/// Lines with few words, many of them equal, and both write into them, tick them, take some out
/// and put new ones between them. If the join names no place, there has to be a story of who
/// did what from which its page follows. Otherwise something was lost, doubled or mixed.
#[test]
fn every_page_without_a_place_has_a_story() {
    let mut dice = Dice::new("every_page_without_a_place_has_a_story");
    let all = rounds(300);
    // How often there was a place, and how often the shortest story knows of none.
    let (mut with_places, mut needless) = (0, 0);
    for _ in 0..all {
        let shape = dice.below(4);
        let mut next = 0;
        let mut line = |dice: &mut Dice| {
            next += 1;
            // Nothing in it is in another line.
            let own = format!("w{next}a w{next}b w{next}c w{next}d");
            let is_own = dice.one_in(3);
            let words = if is_own {
                own
            } else {
                SHORT[dice.below(6)].to_owned()
            };
            (words, shape == 3 && dice.one_in(4))
        };
        let base: Vec<Short> = (0..1 + dice.below(6)).map(|_| line(&mut dice)).collect();
        let mut sides = [base.clone(), base.clone()];
        for side in &mut sides {
            for _ in 0..=dice.below(3) {
                let at = dice.below(side.len());
                match dice.below(6) {
                    0..=1 => side.insert(at, line(&mut dice)),
                    _ if side.is_empty() => {}
                    2 => {
                        side.remove(at);
                    }
                    3 if shape == 3 => side[at].1 = !side[at].1,
                    _ => SHORT[dice.below(6)].clone_into(&mut side[at].0),
                }
            }
        }
        let show = |(words, is_ticked): &Short| match shape {
            0 => format!("| {words} | - |"),
            1 => format!("- {words}"),
            2 => words.clone(),
            _ => format!("- [{}] {words}", if *is_ticked { "x" } else { " " }),
        };
        let write = |lines: &[Short]| {
            let head = if shape == 0 {
                "| a | b |\n|---|---|\n"
            } else {
                ""
            };
            let end = if shape == 2 { "\n\n" } else { "\n" };
            let lines: String = lines.iter().map(|line| show(line) + end).collect();
            format!("# Page\n\n{head}{lines}\nThe last words of the page.\n")
        };
        let [first, second] = &sides;
        let texts = [write(&base), write(first), write(second)];
        let joined = join(&texts[0], &texts[1], &texts[2]);
        let all_stories = |side: &[Short]| -> Vec<Story> {
            let told = stories(&base, side).into_iter();
            told.flat_map(|story| [with_moves(&base, side, &story), story])
                .chain(after_moves(&base, side))
                .collect()
        };
        let (by_first, by_second) = (all_stories(first), all_stories(second));
        if !joined.places.is_empty() {
            with_places += 1;
            let shortest = [(first.as_slice(), &by_first[0]), (second, &by_second[0])];
            needless += u64::from(told(&base, shortest, true).is_some());
            continue;
        }
        let lines = |text: &str| -> Vec<String> {
            let mut lines: Vec<String> = text
                .lines()
                .filter(|line| !line.is_empty())
                .map(str::to_owned)
                .collect();
            lines.sort();
            lines
        };
        let there = lines(&joined.text);
        let is_told = by_first.iter().any(|a| {
            by_second.iter().any(|b| {
                let sides = [(first.as_slice(), a), (second.as_slice(), b)];
                let [least, most] = [true, false]
                    .map(|is_once| told(&base, sides, is_once).map(|page| lines(&write(&page))));
                // What both wrote is there once or twice, each by itself.
                least.is_some_and(|least| holds(&there, &least))
                    && most.is_some_and(|most| holds(&most, &there))
            })
        });
        assert!(
            is_told,
            "nobody can have meant this\nbase {:?}\nfirst {:?}\nsecond {:?}\n{joined:?}",
            texts[0], texts[1], texts[2]
        );
    }
    println!("{all} rounds, {with_places} with places, {needless} of them perhaps without need");
}

/// What each of both made of lines that stay where they are, so that the right page is known line
/// by line: whoever changed one is right, and where both did, there has to be a place.
///
/// The words are few and short, on purpose. Two lines often say the same, before or after.
#[test]
fn short_lines_that_say_the_same_stay_apart() {
    let mut dice = Dice::new("short_lines_that_say_the_same_stay_apart");
    let all = rounds(300);
    let mut needless = 0;
    for _ in 0..all {
        let (shape, has_own_words) = (dice.below(4), dice.one_in(2));
        let count = 3 + dice.below(6);
        let base: Vec<(String, bool)> = (0..count)
            .map(|k| {
                let own = format!("step {k} of w{k}w here");
                let short = SHORT[dice.below(6)].to_owned();
                (if has_own_words { own } else { short }, false)
            })
            .collect();
        let mut sides = [base.clone(), base.clone()];
        for side in &mut sides {
            for _ in 0..=dice.below(2) {
                let line = &mut side[dice.below(count)];
                if shape == 3 {
                    line.1 = true;
                } else {
                    SHORT[dice.below(6)].clone_into(&mut line.0);
                }
            }
        }
        let write = |lines: &[(String, bool)]| {
            let lines = lines.iter().map(|(words, is_ticked)| match shape {
                0 => format!("| {words} | - |\n"),
                1 => format!("- {words}\n"),
                2 => format!("{words}\n\n"),
                _ => format!("- [{}] {words}\n", if *is_ticked { "x" } else { " " }),
            });
            let head = if shape == 0 {
                "| a | b |\n|---|---|\n"
            } else {
                ""
            };
            let lines: String = lines.collect();
            format!("# Page\n\n{head}{lines}\nThe last words of the page.\n")
        };
        let [first, second] = &sides;
        let both = |k: &usize| first[*k] != base[*k] && second[*k] != base[*k];
        let is_clash = (0..count).any(|k| both(&k) && first[k] != second[k]);
        let right: Vec<(String, bool)> = (0..count)
            .map(|k| {
                if first[k] == base[k] {
                    &second[k]
                } else {
                    &first[k]
                }
            })
            .cloned()
            .collect();
        let (base, first, second) = (write(&base), write(first), write(second));
        let joined = join(&base, &first, &second);
        let plain = |text: &str| text.replace("\n\n", "\n");
        let is_right = plain(&joined.text) == plain(&write(&right));
        let has_place = !joined.places.is_empty();
        assert!(
            has_place || is_right && !is_clash,
            "clash {is_clash}\nbase {base:?}\nfirst {first:?}\nsecond {second:?}\n{joined:?}"
        );
        needless += u64::from(has_place && !is_clash);
        if has_place && !is_clash {
            println!("in place:\n{base:?}\n{first:?}\n{second:?}\n");
        }
    }
    println!("{all} rounds, {needless} asked without need");
    assert!(needless * 100 <= all, "{needless} of {all} without need");
}

/// Texts that make no sense, where a piece of one can swallow what the other wrote.
#[test]
fn nonsense_is_never_lost_either() {
    let mut dice = Dice::new("nonsense_is_never_lost_either");
    for _ in 0..rounds(300) {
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
fn the_old_spelling_keeps_every_word_as_often_as_it_was_written() {
    let mut dice = Dice::new("the_old_spelling_keeps_every_word_as_often_as_it_was_written");
    for _ in 0..rounds(300) {
        let old = dice.pick(SAMPLES);
        let mut new = old.to_owned();
        let at = dice.place_in(old);
        let end = old[at..]
            .char_indices()
            .nth(1 + dice.below(4))
            .map_or(old.len(), |(len, _)| at + len);
        let letters = dice.pick(&["a", "two", "日", "É", "3"]);
        match dice.below(3) {
            0 => new.insert_str(at, letters),
            1 => new.replace_range(at..end, ""),
            _ => new.replace_range(at..end, letters),
        }
        let kept = keep_spelling(old, &new);
        assert!(
            words_of(&new).eq(words_of(&kept)),
            "old {old:?}\nnew {new:?}\nkept {kept:?}"
        );
    }
}

#[test]
fn the_old_spelling_never_changes_the_meaning() {
    let mut dice = Dice::new("the_old_spelling_never_changes_the_meaning");
    for _ in 0..rounds(300) {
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

#[test]
fn an_editor_changes_the_spelling_and_somebody_changes_the_words() {
    let mut dice = Dice::new("an_editor_changes_the_spelling_and_somebody_changes_the_words");
    for i in 0..rounds(300) {
        let mut old = String::new();
        let mut lined = String::new();
        let mut edited = String::new();
        let mut wanted = String::new();
        let change = 1 + dice.below(15);
        let mut add = |which: usize, source: &str, other: &str, from: &str, to: &str| {
            let writes = if dice.one_in(3) { source } else { other };
            old += source;
            lined += writes;
            if change & (1 << which) != 0 {
                edited += &writes.replace(from, to);
                wanted += &source.replace(from, to);
            } else {
                edited += writes;
                wanted += source;
            }
        };
        add(
            0,
            "Title\n=====\n\nfirst\n\n",
            "# Title\n\nfirst\n\n",
            "first",
            "start",
        );
        add(
            1,
            "- one\n  - [X] two\n- three\n\n",
            "* one\n    * [X] two\n* three\n\n",
            "[X]",
            "[x]",
        );
        add(
            2,
            "|a|b|\n|-|-|\n|*one*|\n|x|y|extra|\n\n",
            "a | b\n--- | ---\n| _one_ | |\n|x|y|extra|\n\n",
            "extra",
            &format!("more{i}"),
        );
        add(
            3,
            "one  \ntwo\n\n    code  \n\nend\n",
            "one\\\ntwo\n\n~~~\ncode  \n~~~\n\nend\n",
            "end",
            "last",
        );
        // A new point has to find its own list, even when another looks the same.
        let case = dice.below(13);
        let (before, after, mark, other) = match case {
            0 => (
                "- a\n  - x\n\n  after\n",
                "* a\n    * x\n\n  after\n",
                "- ",
                "* ",
            ),
            1 => ("> - a\n> - b\n\n", "> * a\n> * b\n\n", "-  ", "* "),
            2 => ("- a\n- b\n\n", "* a\n* b\n\n", "> - ", "> * "),
            3 => (
                "- a\n  1. x\n- b\n",
                "* a\n    1. x\n* b\n",
                "  - ",
                "    * ",
            ),
            4 => ("-\ta\n", "* a\n", "- ", "* "),
            5 => ("1) a\n2) b\n\n", "1) a\n2) b\n\n", "1.  ", "1. "),
            6 => ("1. a\n2. b\n\n", "1. a\n2. b\n\n", "- ", "* "),
            7 => (
                "- a\n  - x\n- b\n\n1. y\n",
                "* a\n    * x\n* b\n\n1. y\n",
                "   - ",
                "    * ",
            ),
            8 => (
                "1. a\n   - x\n10. b\n",
                "1. a\n    * x\n10. b\n",
                "    - ",
                "    * ",
            ),
            9 => ("* a\n* b\n\n1. x\n\n", "* a\n* b\n\n1. x\n\n", "- ", "* "),
            10 => (
                "[^1]:\n    - a\n    - b\n\n",
                "[^1]:\n    * a\n    * b\n\n",
                "- ",
                "* ",
            ),
            11 => (
                "- a\n- b\n\n[^1]: - x\n",
                "* a\n* b\n\n[^1]: * x\n",
                "    - ",
                "    * ",
            ),
            _ => (
                "- a\n  > - x\n- b\n\n> - y\n",
                "* a\n  > * x\n* b\n\n> * y\n",
                ">   - ",
                ">     * ",
            ),
        };
        let list = |lead: &str, sign: &str, insert: bool| {
            let mut text = format!("\n{lead}");
            if insert {
                text += &format!("{sign}new{i}\n");
            }
            // After the paragraph the new point comes last, so it has to look back.
            if case != 0 {
                text += &format!("{sign}c\n{sign}d\n");
            }
            text
        };
        old += &list(before, mark, false);
        lined += &list(after, other, false);
        edited += &list(after, other, true);
        wanted += &list(before, mark, true);
        // Move blanks between the mark and the words, or just change them on the mark.
        let (mark, words) = match dice.below(6) {
            0 => (
                "-",
                dice.pick(&["  words", "  # Heading", "  ---", "  [a]: /x", "  ```"]),
            ),
            1 => ("1.", "   words"),
            2 => ("- - ", "    words"),
            3 => ("- >", "  > words"),
            4 => ("- [^2]:", "      words"),
            _ => ("- > [!tip]", "  > words"),
        };
        let blanks = dice.pick(&[" ", "  ", "   "]);
        let below = if matches!(mark, "-" | "1.") {
            blanks
        } else {
            ""
        };
        let on_mark = format!("\nnext\n\n{mark}{blanks}\n{words}\n");
        let off_mark = format!("\nnext\n\n{mark}\n{words}{below}\n");
        let (before, after) = if dice.one_in(2) {
            (on_mark, off_mark)
        } else {
            (off_mark, on_mark)
        };
        old += &before;
        lined += &before;
        edited += &after;
        wanted += &after;
        assert_eq!(keep_spelling(&old, &lined), old, "lined {lined:?}");
        assert_eq!(
            keep_spelling(&old, &edited),
            wanted,
            "old {old:?}, edited {edited:?}"
        );
    }
}

/// A second reading of the lists in the random pages. Each point our
/// writers make is one line. No piece matching or Markdown parser here.
fn points_agree([base, first, second]: [&str; 3], joined: &Joined) -> bool {
    // A change of level alone keeps the list. But when two headings in
    // the result have the same title, their levels tell the lists apart.
    fn title(line: &str) -> &str {
        line.trim_start_matches('#').trim()
    }
    let mut seen = HashSet::new();
    let repeated: HashSet<_> = joined
        .text
        .lines()
        .filter(|line| line.starts_with('#'))
        .map(title)
        .filter(|name| !seen.insert(*name))
        .collect();
    fn titles<'a>(page: &'a str, repeated: &HashSet<&str>) -> Vec<&'a str> {
        page.lines()
            .filter(|line| line.starts_with('#'))
            .map(|line| {
                let name = title(line);
                if repeated.contains(name) { line } else { name }
            })
            .collect()
    }

    fn point(line: &str) -> Option<(&str, bool)> {
        let line = line.trim_start();
        let item = line.strip_prefix("- ").or_else(|| {
            line.trim_start_matches(|c: char| c.is_ascii_digit())
                .strip_prefix(". ")
        })?;
        let words = item
            .strip_prefix("[ ] ")
            .or_else(|| item.strip_prefix("[x] "))
            .unwrap_or(item);
        Some((words, item.starts_with("[x] ")))
    }

    let saved = titles(&joined.text, &repeated);
    let original = titles(base, &repeated);
    let inputs = [base, first, second, &joined.text];
    let names = inputs.map(|page| titles(page, &repeated));
    let mut use_saved = names.each_ref().map(|list| {
        let mut changed = list.iter().zip(&saved).filter(|(a, b)| a != b);
        let Some((&a, &b)) = changed.next() else {
            return false;
        };
        list.len() == original.len()
            && list.len() == saved.len()
            && changed.next().is_none()
            && !(original.contains(&a) && original.contains(&b))
            && !list.contains(&b)
            && !saved.contains(&a)
            && list.iter().filter(|&&s| s == a).count() == 1
            && saved.iter().filter(|&&s| s == b).count() == 1
    });
    if use_saved[1] && use_saved[2] {
        use_saved[0] |= (0..original.len()).all(|i| {
            original[i] == saved[i] || original[i] == names[1][i] || original[i] == names[2][i]
        });
    }
    let mut lists = [0, 1, 2, 3].map(|i| {
        let page = inputs[i];
        let mut titles = if use_saved[i] {
            saved.iter()
        } else {
            names[i].iter()
        };
        let mut title = "";
        let mut lines = Vec::new();
        for line in page.lines() {
            if line.starts_with('#') {
                title = titles.next().unwrap();
            } else if let Some((words, tick)) = point(line) {
                lines.push((title, words, tick));
            }
        }
        lines
    });

    let named = |writer: usize, word: &str, tick: bool| {
        joined
            .places
            .iter()
            .filter_map(|p| [&p.first, &p.second][writer].as_deref())
            .flat_map(str::lines)
            .filter_map(point)
            .filter(|&(label, on)| label == word && (!tick || on))
            .count()
    };
    // Try replacing the old line on paper. The remaining labels have
    // to balance, and each changed line must have a unique place.
    let mut replacements = Vec::new();
    for (writer, other) in [(1, 2), (2, 1)] {
        for &(home, old, on) in &lists[0] {
            let occurrences =
                |i: usize, word: &str| lists[i].iter().filter(|p| p.1 == word).count();
            if occurrences(0, old) != 1 || occurrences(other, old) != 1 {
                continue;
            }
            let &(to, _, tick) = lists[other].iter().find(|p| p.1 == old).unwrap();
            let under = |i: usize| {
                lists[i]
                    .iter()
                    .filter(|p| p.0 == home)
                    .map(|p| p.1)
                    .collect::<Vec<_>>()
            };
            let (before, after) = (under(0), under(writer));
            if occurrences(writer, old) != 0
                || occurrences(3, old) != 0
                || before.len() != after.len()
            {
                continue;
            }
            let mut left = after.clone();
            let mut pairs = Vec::new();
            for (i, &word) in before.iter().enumerate() {
                if let Some(at) = left.iter().position(|&s| s == word) {
                    left.remove(at);
                    continue;
                }
                let prev = i.checked_sub(1).map(|j| before[j]);
                let next = before.get(i + 1);
                let mut matches = after.iter().enumerate().filter(|&(j, label)| {
                    !before.contains(label)
                        && j.checked_sub(1).map(|k| after[k]) == prev
                        && after.get(j + 1) == next
                });
                if let Some((_, &new)) = matches.next()
                    && matches.next().is_none()
                    && occurrences(0, word) == 1
                    && occurrences(writer, word) == 0
                    && occurrences(other, word) == 1
                    && occurrences(3, word) == 0
                    && occurrences(0, new) == 0
                    && occurrences(writer, new) == 1
                    && occurrences(other, new) == 0
                    && occurrences(3, new) == 1
                    && let Some(at) = left.iter().position(|&s| s == new)
                {
                    pairs.push((word, new));
                    left.remove(at);
                } else {
                    break;
                }
            }
            if !left.is_empty() {
                continue;
            }
            if let Some(&(_, new)) = pairs.iter().find(|p| p.0 == old) {
                let changed = lists[writer].contains(&(home, new, true));
                if on && changed != tick {
                    if lists[3].contains(&(to, new, true)) && named(writer - 1, new, false) == 0 {
                        return false;
                    }
                } else if lists[3].contains(&(to, new, changed || tick)) {
                    replacements.push((writer, other, old, new, to));
                }
            }
        }
    }
    for (writer, other, old, new, to) in replacements {
        for (i, word) in [(0, old), (writer, new), (other, old)] {
            let line = lists[i].iter_mut().find(|p| p.1 == word).unwrap();
            line.0 = to;
            line.1 = new;
        }
    }
    let [old, a, b, now] = lists.map(|lines| {
        let mut seen = HashMap::new();
        for (title, words, tick) in lines {
            let counts = seen.entry((title, words)).or_insert((0usize, 0usize));
            counts.0 += 1;
            counts.1 += usize::from(tick);
        }
        seen
    });
    for &key in a.keys().chain(b.keys()).chain(now.keys()) {
        let [was, x, y, here] =
            [&old, &a, &b, &now].map(|map| map.get(&key).copied().unwrap_or_default());
        let (_, word) = key;
        let (few, most) = super::places::bounds(was.0, x.0, y.0);
        let (on, ticks) = super::places::bounds(was.1, x.1, y.1);
        let asked = named(0, word, false) + named(1, word, false);
        if here.0 > x.0 + y.0 - was.0.min(x.0).min(y.0)
            || here.1 > x.1 + y.1 - was.1.min(x.1).min(y.1)
            || here.0 > most + asked
            || here.1 > ticks + asked
        {
            return false;
        }
        for (i, (side, other)) in [(x, y), (y, x)].into_iter().enumerate() {
            if on.min(side.1) > here.1 + named(i, word, true)
                || few.min(side.0) > here.0 + named(i, word, false)
            {
                return false;
            }
            if side.0 <= was.0 {
                continue;
            }
            for (from, &(count, _)) in &old {
                if from.1 == word
                    && a.get(from).is_none_or(|v| v.0 < count)
                    && b.get(from).is_none_or(|v| v.0 < count)
                    && side.0 > was.0.max(other.0) + named(i, word, false)
                {
                    return false;
                }
            }
        }
    }
    true
}

#[test]
fn points_keep_their_heading_and_ticks() {
    let mut dice = Dice::new("points_keep_their_heading_and_ticks");
    for round in 0..rounds(300) {
        let mut base = vec![
            "# Now",
            "- [ ] same",
            "- one",
            "## Later",
            "- [ ] two",
            "- [ ] same",
            "# End",
            "- three",
        ];
        if dice.one_in(2) {
            base.insert(0, "- [ ] same");
        }
        let mut change = |extra, new| {
            let mut side = base.clone();
            if dice.one_in(2) {
                side.insert(dice.below(side.len() + 1), extra);
            }
            if dice.one_in(3) {
                let headings: Vec<_> = (0..side.len())
                    .filter(|&i| side[i].starts_with('#'))
                    .collect();
                side.remove(headings[dice.below(headings.len())]);
            }
            if dice.one_in(2)
                && let Some(title) = side.iter_mut().find(|line| **line == "## Later")
            {
                *title = "### Later";
            }
            for _ in 0..=dice.below(3) {
                let i = dice.below(side.len());
                if !side[i].starts_with('-') {
                    continue;
                }
                let line = side.remove(i);
                if !dice.one_in(5) {
                    side.insert(dice.below(side.len() + 1), line);
                }
            }
            side.insert(dice.below(side.len() + 1), new);
            for line in &mut side {
                if dice.one_in(3) {
                    *line = match *line {
                        "- [ ] same" => "- [x] same",
                        "- [ ] two" => "- [x] two",
                        other => other,
                    };
                }
            }
            side.insert(dice.below(side.len() + 1), "\nSome prose.\n");
            side.join("\n") + "\n"
        };
        let mut a = change("# Added", "- [ ] new");
        let mut b = change("## Extra", "- more");
        let mut base = base.join("\n") + "\n";
        if dice.one_in(2) {
            a = a.replace("] two\n", "] two again\n");
        }
        if dice.one_in(3) {
            base += "# Tasks\n- first\n- [ ] old\n- last\n";
            a += "# Tasks\n- first\n- [ ] rewritten\n- last\n";
            b += if dice.one_in(2) {
                "# Tasks\n- first\n- last\n## Moved\n- [x] old\n"
            } else {
                "# Tasks\n- first\n- [x] old\n- last\n"
            };
        }
        for (first, second) in [(&a, &b), (&b, &a)] {
            let joined = join(&base, first, second);
            assert!(
                points_agree([&base, first, second], &joined),
                "round {round}\n{base:?}\n{first:?}\n{second:?}\n{joined:?}"
            );
        }
    }
}

#[test]
fn the_oracle_follows_the_words_but_still_checks_the_move_and_tick() {
    let base = "# A\n- first\n- [ ] old\n- last\n# B\n";
    let edit = base.replace("old", "new");
    let moved = "# A\n- first\n- last\n# B\n- [x] old\n";
    let result = moved.replace("old", "new");
    for sides in [[base, &edit, moved], [base, moved, &edit]] {
        let agrees = |text: &str| {
            points_agree(
                sides,
                &Joined {
                    text: text.to_owned(),
                    places: Vec::new(),
                    second: Vec::new(),
                },
            )
        };
        assert!(agrees(&result));
        assert!(!agrees(&edit.replace("[ ]", "[x]")));
        assert!(!agrees(&result.replace("[x]", "[ ]")));
        assert!(!agrees(moved));
        assert!(!agrees(&(result.clone() + "- [ ] old\n")));
    }
}

#[test]
fn the_oracle_needs_a_question_about_the_tick_that_came_back() {
    let base = "- [x] old\n";
    let edit = "- [x] new\n";
    let clear = "- [ ] old\n";
    let joined = Joined {
        text: edit.to_owned(),
        places: vec![super::join::Place {
            parts: Default::default(),
            piece: None,
            was: None,
            first: None,
            second: Some("- something else".to_owned()),
        }],
        second: Vec::new(),
    };
    for sides in [[base, edit, clear], [base, clear, edit]] {
        assert!(!points_agree(sides, &joined));
    }
}

/// From a run on GitHub, 29 December: one side cuts a paragraph in two and takes the beginning
/// to the end of the page, the other one writes elsewhere.
#[test]
fn the_beginning_of_a_paragraph_that_moves_is_there_once() {
    let base = "---\np3: everybody so so 二 it it 👍🏽 until before everybody w3w read\n---\n\nw1w what until 一 agent\nw2w نص what agent read waits page the 👍🏽 waits waits has\n\n## 一 the before was 一 there 請求 before owner was quiet w4w\n\n## says 二 ends w5w ends until claim read after everybody quiet 一 the\n\n## claim 二 w6w read 👍🏽 ends has everybody the quiet 請求 minutes there\n\n<div>\nsays was w7w has so minutes what\n</div>\n\nhas w8w ends was 請求 👍🏽 page claim read agent page was page\n\nw9w claim after so waits 請求 before 請求 until page everybody 二 ends\n\n## before quiet claim after until w10w the 👍🏽 after\n";
    let first = "---\np3: everybody so so 二 it it 👍🏽 until before everybody w3w w11w read\n---\n\nw1w what until 一 agent\nw2w نص what agent read waits page the 👍🏽 waits waits has\n\n## 一 the before was 一 there 請求 before owner was quiet w4w\n\n## says 二 ends w5w ends until claim read after everybody quiet 一 the\n\n## claim 二 w6w read 👍🏽 ends has everybody the quiet 請求 minutes there\n\n<div>\nsays was w7w has so minutes what\n</div>\n\nhas w8w ends was 請求 👍🏽 page\n\nw13w claim read agent page was page\n\nw9w w12w claim after so waits 請求 before 請求 until page everybody 二 ends\n\n## before quiet claim after until w10w the 👍🏽 after\n";
    let second = "w14w read waits page the 👍🏽 waits waits has\n\n## 一 the before was 一 there 請求 before owner was quiet w4w\n\n## says 二 ends w5w ends until claim read after everybody quiet 一 the\n\n## claim 二 w6w read 👍🏽 ends has everybody the quiet 請求 minutes there\n\n<div>\nsays was w7w has so minutes what\n</div>\n\nw9w claim after so waits 請求 before 請求 until page everybody 二 ends\n\n## before quiet claim after until w10w the 👍🏽 after\n\nw1w what until 一 agent\nw2w نص what agent\n";
    for (first, second) in [(first, second), (second, first)] {
        let joined = join(base, first, second);
        nothing_lost_doubled_or_mixed([base, first, second], &joined, true);
    }
}

#[test]
fn a_question_about_a_doubled_passage_shows_it_once_on_each_side() {
    let opening = "one two three four five six";
    let base = "---\np3: words to take away here.\n---\n\none two three four five six\nmore of this read waits page the 👍🏽 waits waits has\n\n## Middle\n\n## Still here\n\n## Again\n\n## End\n\nBelow.\n\nEnd.\n";
    let edited = base.replace("away here", "away right here");
    let split = "new read waits page the 👍🏽 waits waits has\n\n## Middle\n\n## Still here\n\n## Again\n\none two three four five six\nmore of this\n\n## End\n\nBelow.\n\nEnd.\n";
    let joined = join(base, &edited, split);
    assert_eq!(joined.text.matches(opening).count(), 1, "{joined:?}");
    let [place] = joined.places.as_slice() else {
        panic!("{joined:?}")
    };
    for version in [&place.was, &place.first, &place.second] {
        let text = version.as_deref().unwrap();
        assert_eq!(text.matches(opening).count(), 1);
        assert!(!text.contains("Below."));
    }
    assert!(joined.text.ends_with("Below.\n\nEnd.\n"));
}

#[test]
fn counts_distinguish_unchanged_points_and_ticks_from_edits() {
    let one = "- [ ] deploy\n";
    let ticked = "- [x] deploy\n";
    let two = format!("{ticked}{one}");
    let cases = [
        ([one, one, one], ""),
        ([one, one, one], "- [ ] deploy\n- [ ] deploy\n"),
        ([&two, &two, &two], "- [x] deploy\n- [x] deploy\n"),
        ([ticked, one, ticked], ticked),
    ];
    for ([base, a, b], text) in cases {
        for inputs in [[base, a, b], [base, b, a]] {
            let joined = Joined {
                text: text.into(),
                places: vec![],
                second: vec![],
            };
            let pages = [inputs[0], inputs[1], inputs[2], text].map(super::compare::Side::of);
            assert!(
                !super::places::unanswered(pages.each_ref(), &[]).is_empty(),
                "{inputs:?} -> {text:?}"
            );
            assert!(!points_agree(inputs, &joined), "{inputs:?} -> {text:?}");
        }
    }
}

#[test]
fn named_copy_cannot_excuse_doubling_and_a_deletion_stays_deleted() {
    let line = "- [ ] deploy\n";
    let twice = line.repeat(2);
    let mut failed = vec![];
    for (a, b, now) in [
        ("", line, line),
        (line, "", line),
        (line, line, twice.as_str()),
    ] {
        let mut joined = Joined {
            text: now.into(),
            places: vec![],
            second: vec![],
        };
        if now == twice {
            joined.places.push(super::join::Place {
                parts: [vec![0], vec![]],
                was: Some(line.trim().into()),
                first: Some(line.trim().into()),
                second: None,
                piece: Some(0),
            });
        }
        let pages = [line, a, b, now].map(super::compare::Side::of);
        let passes = [
            super::places::unanswered(pages.each_ref(), &joined.places).is_empty(),
            points_agree([line, a, b], &joined),
        ];
        if passes != [false, false] {
            failed.push((a, b, now, passes));
        }
    }
    assert!(failed.is_empty(), "{failed:?}");
}

#[test]
fn both_move_lines_in_one_section() {
    let mut dice = Dice::new("both_move_lines_in_one_section");
    let mut asked = 0;
    let all = rounds(1_000);
    for round in 0..all {
        let n = 4 + dice.below(8);
        let order: Vec<_> = (0..n).collect();
        let mut moved = || {
            let mut order = order.clone();
            let from = dice.below(n);
            let to = (from + 1 + dice.below(n - 1)) % n;
            let line = order.remove(from);
            order.insert(to, line);
            order
        };
        let a = moved();
        let b = moved();
        let page = |lines: &[usize]| {
            let mut text = String::new();
            if round % 2 == 0 {
                text.push_str("## Work\n\n");
            }
            for i in lines {
                match round % 3 {
                    0 => text += &format!("- [ ] task w{i}w\n"),
                    1 => text += &format!("paragraph w{i}w goes here\n\n"),
                    _ => text += &format!("## Heading w{i}w\n\n"),
                }
            }
            text
        };
        let [base, a, b] = [&order, &a, &b].map(|s| page(s));
        for (first, second) in [(&a, &b), (&b, &a)] {
            let joined = join(&base, first, second);
            nothing_lost_doubled_or_mixed([&base, first, second], &joined, false);
            asked += usize::from(!joined.places.is_empty());
            if round % 3 == 2 {
                // Even when only headings move, a pair in the same order on
                // both pages must stay in that order or be in the question.
                for (i, line) in joined.text.lines().filter(|s| !s.is_empty()).enumerate() {
                    for earlier in joined.text.lines().filter(|s| !s.is_empty()).take(i) {
                        if [first, second]
                            .iter()
                            .all(|s| s.find(line) < s.find(earlier))
                        {
                            assert!(
                                joined.places.iter().any(|p| p
                                    .first
                                    .as_ref()
                                    .is_some_and(|s| s.contains(line) && s.contains(earlier))),
                                "{base:?} {a:?} {b:?} {joined:?}"
                            );
                        }
                    }
                }
            } else {
                assert_eq!(
                    joined.text, *first,
                    "round {round}: {base:?} {a:?} {b:?} {joined:?}"
                );
                assert_eq!(joined.places.len(), usize::from(a != b), "{joined:?}");
                if let [p] = joined.places.as_slice() {
                    assert_eq!(p.first.as_deref(), Some(first.trim_end()));
                    assert_eq!(p.second.as_deref(), Some(second.trim_end()));
                }
            }
        }
    }
    println!("{all} rounds both ways, {asked} asked");
}
