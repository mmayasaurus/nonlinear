//! Two versions of a page joined, case by case.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::time::{Duration, Instant};

use super::check::Wrong;
use super::compare::{Side, property_name};
use super::join::{Joined, Place, join, join_if};
use super::pieces::{PieceKind, pieces};
use super::samples::SAMPLES;
use super::spelling::keep_spelling;

/// Nothing to ask about, and this is the text.
fn joins(base: &str, first: &str, second: &str, text: &str) -> Joined {
    let joined = join(base, first, second);
    assert_eq!(joined.text, text, "from {base:?}, {first:?} and {second:?}");
    assert_eq!(joined.places, [], "from {base:?}, {first:?} and {second:?}");
    joined
}

/// The draft can put two changes together. If that gives a label a
/// tick or a home nobody gave it, both versions must be put to the owner.
fn proposed_then_asked(base: &str, first: &str, second: &str, text: &str) -> Joined {
    let draft = super::join::proposal(base, first, second);
    assert_eq!(draft.text, text);
    assert!(draft.places.is_empty(), "{draft:?}");
    let joined = join(base, first, second);
    let [place] = joined.places.as_slice() else {
        panic!("{joined:?}")
    };
    for (page, named) in [(first, &place.first), (second, &place.second)] {
        let words = named.as_deref().unwrap();
        assert!(
            page.contains(words) && words.lines().any(|l| l.starts_with("- ")),
            "{joined:?}"
        );
    }
    draft
}

/// One place with these words, and this is the text.
fn asks(
    [base, first, second]: [&str; 3],
    text: &str,
    [was, ours, theirs]: [Option<&str>; 3],
) -> Joined {
    let joined = join(base, first, second);
    assert_eq!(joined.text, text, "from {base:?}, {first:?} and {second:?}");
    let own = |words: Option<&str>| words.map(str::to_owned);
    let places: Vec<_> = joined
        .places
        .iter()
        .map(|place| (place.was.clone(), place.first.clone(), place.second.clone()))
        .collect();
    assert_eq!(places, [(own(was), own(ours), own(theirs))]);
    joined
}

/// The words of a piece of the joined text.
fn piece(joined: &Joined, number: u32) -> &str {
    let piece = pieces(&joined.text)[number as usize];
    joined.text[piece.from..piece.to].trim_end()
}

fn from_second(joined: &Joined) -> Vec<&str> {
    let all = joined.second.iter();
    all.map(|&number| piece(joined, number)).collect()
}

#[test]
fn different_pieces_both_go_in() {
    // What was there, what each made of it, and what comes out. No place is named in any.
    let table: &[[&str; 4]] = &[
        // Words.
        [
            "a a\n\nb b\n",
            "a 1\n\nb b\n",
            "a a\n\nb 2\n",
            "a 1\n\nb 2\n",
        ],
        [
            "a a\n\nb b\n",
            "a a\n\nb 2\n",
            "a 1\n\nb b\n",
            "a 1\n\nb 2\n",
        ],
        ["a\n\nb\n\nc\n", "a\n\nc\n", "a\n\nb\n\nc c\n", "a\n\nc c\n"],
        ["a\n\nb\n\nc\n", "a\n\nb\n", "b\n\nc\n", "b\n"],
        ["a\n", "a\n\nb\n", "c\n\na\n", "c\n\na\n\nb\n"],
        ["", "a\n", "b\n", "a\n\nb\n"],
        ["a\n", "", "a\n\nb\n", "b\n"],
        ["a\n\nb\n", "b\n", "a\n", ""],
        // Headings.
        [
            "# A\n\nb\n",
            "# A 1\n\nb\n",
            "# A\n\nb 2\n",
            "# A 1\n\nb 2\n",
        ],
        ["# A\n\nb\n", "## A\n\nb\n", "# A\n\nb 2\n", "## A\n\nb 2\n"],
        // New words under a heading stay under it.
        [
            "# A\n\n# B\n",
            "# A\n\n# New\n\nnew\n\n# B\n",
            "# A\n\nof A\n\n# B\n",
            "# A\n\nof A\n\n# New\n\nnew\n\n# B\n",
        ],
        // Lists.
        [
            "- a\n- b\n",
            "- a 1\n- b\n",
            "- a\n- b 2\n",
            "- a 1\n- b 2\n",
        ],
        [
            "- a\n- b\n",
            "- a\n- n\n- b\n",
            "- a\n- b\n- m\n",
            "- a\n- n\n- b\n- m\n",
        ],
        [
            "- a\n- b\n",
            "- a\n- n\n- b\n",
            "- a\n- m\n- b\n",
            "- a\n- n\n- m\n- b\n",
        ],
        [
            "- a\n- b\n",
            "- a\n- n\n- b\n",
            "- a\n  - m\n- b\n",
            "- a\n  - m\n- n\n- b\n",
        ],
        [
            "- a\n- b\n",
            "- a\n  - n\n- b\n",
            "- a\n- m\n- b\n",
            "- a\n  - n\n- m\n- b\n",
        ],
        [
            "- a\n  - b\n",
            "- a 1\n  - b\n",
            "- a\n  - b 2\n",
            "- a 1\n  - b 2\n",
        ],
        // A new paragraph below a list doesn't come between its points.
        [
            "- a\n\nz\n",
            "- a\n\nn\n\nz\n",
            "- a\n- m\n\nz\n",
            "- a\n- m\n\nn\n\nz\n",
        ],
        // Numbers count by themselves, so a new point in front changes none of those behind it.
        [
            "1. a\n2. b\n",
            "1. n\n2. a\n3. b\n",
            "1. a\n2. b 2\n",
            "1. n\n2. a\n2. b 2\n",
        ],
        // Boxes.
        [
            "- [ ] a\n- [ ] b\n",
            "- [x] a\n- [ ] b\n",
            "- [ ] a\n- [x] b\n",
            "- [x] a\n- [x] b\n",
        ],
        // Quotes and callouts.
        [
            "> a a\n>\n> b b\n",
            "> a 1\n>\n> b b\n",
            "> a a\n>\n> b 2\n",
            "> a 1\n>\n> b 2\n",
        ],
        [
            "> [!note] A\n> b b\n",
            "> [!note] A 1\n> b b\n",
            "> [!note] A\n> b 2\n",
            "> [!note] A 1\n> b 2\n",
        ],
        [
            "> a\n\nz\n",
            "> a\n\nn\n\nz\n",
            "> a\n>\n> m\n\nz\n",
            "> a\n>\n> m\n\nn\n\nz\n",
        ],
        // Tables.
        [
            "| a |\n|---|\n| 1 |\n",
            "| a |\n|---|\n| 1 |\n| 2 |\n",
            "| b |\n|---|\n| 1 |\n",
            "| b |\n|---|\n| 1 |\n| 2 |\n",
        ],
        // A new row stays with its table, also beside a new paragraph below it.
        [
            "| a |\n|---|\n| 1 |\n\nz\n",
            "| a |\n|---|\n| 1 |\n\nn\n\nz\n",
            "| a |\n|---|\n| 1 |\n| 2 |\n\nz\n",
            "| a |\n|---|\n| 1 |\n| 2 |\n\nn\n\nz\n",
        ],
        // Two new tables at one spot are two.
        [
            "a\n",
            "a\n\n| n |\n|---|\n| 1 |\n",
            "a\n\n| m |\n|---|\n| 1 |\n",
            "a\n\n| n |\n|---|\n| 1 |\n\n| m |\n|---|\n| 1 |\n",
        ],
        // Code and HTML.
        [
            "```\na\n\nb\n```\n\nz z\n",
            "```\na\n\nb 1\n```\n\nz z\n",
            "```\na\n\nb\n```\n\nz 2\n",
            "```\na\n\nb 1\n```\n\nz 2\n",
        ],
        [
            "<details>\n\na a\n\n</details>\n",
            "<details>\n\na 1\n\n</details>\n",
            "<details>\n\na a\n\nb\n\n</details>\n",
            "<details>\n\na 1\n\nb\n\n</details>\n",
        ],
        [
            "a\n\n---\n\nb\n",
            "a\n\nb\n",
            "a\n\n---\n\nb 2\n",
            "a\n\nb 2\n",
        ],
        // Properties.
        [
            "---\na: 1\n---\nz\n",
            "---\na: 1\nn: 1\n---\nz\n",
            "---\na: 1\nm: 1\n---\nz\n",
            "---\na: 1\nn: 1\nm: 1\n---\nz\n",
        ],
        [
            "z\n",
            "---\nn: 1\n---\nz\n",
            "---\nm: 1\n---\nz\n",
            "---\nn: 1\nm: 1\n---\nz\n",
        ],
        [
            "z\n",
            "n\n\nz\n",
            "---\nm: 1\n---\nz\n",
            "---\nm: 1\n---\n\nn\n\nz\n",
        ],
        // Also if they came in the stead of something.
        [
            "z\n",
            "---\nn: 1\n---\n\nn n\n",
            "m\n\nz\n",
            "---\nn: 1\n---\n\nm\n\nn n\n",
        ],
        // Notes and targets of links.
        [
            "a[^1] [b]\n\n[^1]: c c\n\n[b]: /d\n",
            "a[^1] [b]\n\n[^1]: c 1\n\n[b]: /d\n",
            "a[^1] [b]\n\n[^1]: c c\n\n[b]: /e\n",
            "a[^1] [b]\n\n[^1]: c 1\n\n[b]: /e\n",
        ],
        // Other languages.
        [
            "請求\n\nنص\n",
            "請求一\n\nنص\n",
            "請求\n\nنص ثان\n",
            "請求一\n\nنص ثان\n",
        ],
        ["👩‍👩‍👧‍👦\n\n🇦🇹\n", "👩‍👩‍👧\n\n🇦🇹\n", "👩‍👩‍👧‍👦\n\n🇦🇹🇩🇪\n", "👩‍👩‍👧\n\n🇦🇹🇩🇪\n"],
        // Blank lines are nobody's words.
        ["a\n\nb\n", "a\n\n\n\nb\n", "a\n\nb 2\n", "a\n\n\n\nb 2\n"],
        ["a\n\nb\n", "a 1\n\nb\n", "a\n\n\n\nb\n", "a 1\n\n\n\nb\n"],
        // The end.
        ["a\n\nb\n", "a 1\n\nb\n", "a\n\nb", "a 1\n\nb"],
        ["a\n\nb", "a 1\n\nb", "a\n\nb\n", "a 1\n\nb\n"],
        ["a\n\nb", "a 1\n\nb", "a\n\nb\n\nc", "a 1\n\nb\n\nc"],
    ];
    assert_eq!(table.len(), 41);
    for [base, first, second, text] in table {
        joins(base, first, second, text);
    }
}

#[test]
fn a_new_paragraph_beside_a_changed_one_is_no_clash() {
    let base = "one one\n\ntwo two\n";
    let added = "one one\n\nnew\n\ntwo two\n";
    for changed in ["one 1\n\ntwo two\n", "one one\n\ntwo 2\n"] {
        let text = changed.replacen("\n\n", "\n\nnew\n\n", 1);
        joins(base, added, changed, &text);
        joins(base, changed, added, &text);
    }
}

#[test]
fn two_new_ones_at_one_spot_both_stay() {
    let joined = joins(
        "a\n\nb\n",
        "a\n\nfirst\n\nb\n",
        "a\n\nsecond\n\nb\n",
        "a\n\nfirst\n\nsecond\n\nb\n",
    );
    assert_eq!(from_second(&joined), ["second"]);
}

#[test]
fn identical_texts_have_nothing_from_the_second_alone() {
    let both = "We leave on Sunday.\n";
    assert!(
        joins("We leave on Monday.\n", both, both, both)
            .second
            .is_empty()
    );
}

#[test]
fn a_shared_change_is_left_out_of_the_second_ones_pieces() {
    let base = "We leave on Monday.\n\nBring the keys.\n";
    let first = "We leave on Sunday.\n\nBring the keys.\n";
    let second = "We leave on Sunday.\n\nBring the tickets.\n";
    assert_eq!(
        from_second(&joins(base, first, second, second)),
        ["Bring the tickets."]
    );
}

#[test]
fn the_same_change_is_in_once() {
    let base = "a a\n\nb b\n\nc\n";
    joins(
        base,
        "a 1\n\nb b\n\nc\n\nnew\n",
        "a 1\n\nb 2\n\nc\n\nnew\n",
        "a 1\n\nb 2\n\nc\n\nnew\n",
    );
    // Both wrote the same new one, among others.
    joins(
        "a\n",
        "a\n\np\n\nq\n",
        "a\n\nq\n\nr\n",
        "a\n\np\n\nq\n\nr\n",
    );
    // One just wrote it, the other wrote it instead of the next.
    let (wrote, instead) = ("a\n\nThis is new.\n\nc\n", "a\n\nThis is new.\n");
    joins("a\n\nc\n", wrote, instead, instead);
    joins("a\n\nc\n", instead, wrote, instead);
    // A short word doesn't tell. So one of them was new, and the other one came from "c".
    joins(
        "- a\n- c\n",
        "- a\n- x\n- c\n",
        "- a\n- x\n",
        "- a\n- x\n- x\n",
    );
    // Both took the same out.
    joins(base, "a a\n\nc\n", "b b\n\nc\n", "c\n");
}

/// Each of them set another one to the same words. That is no change that both made.
#[test]
fn two_pieces_that_come_to_say_the_same_stay_two() {
    let table = |a: &str, c: &str| {
        format!("| step | when |\n|---|---|\n| {a} |\n| read it | later |\n| {c} |\n")
    };
    let (write_it, send_it, dropped) = ("write it | early", "send it | never", "dropped | -");
    joins(
        &table(write_it, send_it),
        &table(dropped, send_it),
        &table(write_it, dropped),
        &table(dropped, dropped),
    );
    joins(
        "- write the plan\n- ask the owner\n- ship it\n",
        "- done\n- ask the owner\n- ship it\n",
        "- write the plan\n- done\n- ship it\n",
        "- done\n- done\n- ship it\n",
    );
    joins(
        "Write the plan.\n\nAsk the owner.\n\nz\n",
        "To do.\n\nAsk the owner.\n\nz\n",
        "Write the plan.\n\nTo do.\n\nz\n",
        "To do.\n\nTo do.\n\nz\n",
    );
    // To words that another one had before.
    joins(
        "- yes\n- open\n- no\n- open\n",
        "- no\n- open\n- no\n- open\n",
        "- yes\n- open\n- no\n- yes\n",
        "- no\n- open\n- no\n- yes\n",
    );
}

#[test]
fn two_equal_boxes_ticked_by_each() {
    let page = |a: &str, b: &str| format!("Intro.\n\n- [{a}] Test\n- [{b}] Test\n\nEnd.\n");
    joins(
        &page(" ", " "),
        &page("x", " "),
        &page(" ", "x"),
        &page("x", "x"),
    );
    joins(
        &page(" ", " "),
        &page(" ", "x"),
        &page("x", " "),
        &page("x", "x"),
    );
    // Also if the second one does more than that.
    joins(
        &page(" ", " "),
        &page("x", " "),
        &format!(
            "{}\nmore\n",
            page(" ", "x").replace("- [x]", "- new\n- [x]")
        ),
        &format!(
            "{}\nmore\n",
            page("x", "x").replacen("Test\n", "Test\n- new\n", 1)
        ),
    );
}

#[test]
fn the_same_row_at_two_spots_is_two_rows() {
    let table = |top: &str, end: &str| format!("| when |\n|---|\n{top}| early |\n| later |\n{end}");
    let row = "| nobody |\n";
    joins(
        &table("", ""),
        &table(row, ""),
        &table("", row),
        &table(row, row),
    );
    joins(
        &table("", ""),
        &table("", row),
        &table("", row),
        &table("", row),
    );
}

#[test]
fn a_sentence_written_anew_behind_a_paragraph_cut_in_two() {
    let long = "We count the time from the last word, and we ask nobody about it.";
    let halves = "We count the time from the last word.\n\nWe ask nobody about it, ever.";
    let (limit, other) = ("The limit is 30 minutes.", "The limit is 45 minutes.");
    let anew = "Claims end when an agent went silent.";
    asks(
        [
            &format!("{long}\n\n{limit}\n"),
            &format!("{long}\n\n{other}\n"),
            &format!("{halves}\n\n{anew}\n"),
        ],
        &format!("{halves}\n\n{other}\n"),
        [Some(limit), Some(other), Some(anew)],
    );
    asks(
        [
            &format!("{long}\n\n{limit}\n"),
            &format!("{long}\n"),
            &format!("{halves}\n\n{anew}\n"),
        ],
        &format!("{halves}\n"),
        [Some(limit), None, Some(anew)],
    );
}

#[test]
fn a_short_answer_at_two_places_is_two_answers() {
    let base = "# Now?\n\n# Later?\n";
    joins(
        base,
        "# Now?\n\n- yes\n\n# Later?\n",
        "# Now?\n\n# Later?\n\n- yes\n",
        "# Now?\n\n- yes\n\n# Later?\n\n- yes\n",
    );
    // A long one that both wrote is there once, where the first one put it.
    let long = "Everybody who reads this page can see what the other one wrote.";
    joins(
        base,
        &format!("# Now?\n\n{long}\n\n# Later?\n"),
        &format!("# Now?\n\n# Later?\n\n{long}\n"),
        &format!("# Now?\n\n{long}\n\n# Later?\n"),
    );
}

#[test]
fn the_same_sentence_is_a_place_and_never_a_mixture() {
    for [base, first, second] in [
        [
            "A claim ends after 30 quiet minutes.",
            "A claim ends after 45 quiet minutes, or when you say so.",
            "Claims end when an agent has been silent for half an hour.",
        ],
        [
            "The limit is 30.",
            "The limit is 45.",
            "The limit is 45 minutes.",
        ],
        ["- [ ] one", "- [x] one 1", "- [x] one 2"],
    ] {
        asks(
            [base, first, second],
            first,
            [Some(base), Some(first), Some(second)],
        );
    }
    // Both made the same of it.
    joins(
        "The limit is 30.",
        "The limit is 45.",
        "The limit is 45.",
        "The limit is 45.",
    );
    joins("- [ ] one", "- [x] one", "- [x] one", "- [x] one");
}

#[test]
fn a_sentence_written_anew_is_a_place_and_not_two_sentences() {
    let base = "# A\n\nThe owner decides.\n\nz\n";
    let first = "# A\n\nNobody waits here.\n\nz\n";
    let second = "# A\n\nEach agent asks before.\n\nz\n";
    let joined = asks(
        [base, first, second],
        first,
        [
            Some("The owner decides."),
            Some("Nobody waits here."),
            Some("Each agent asks before."),
        ],
    );
    assert_eq!(
        piece(&joined, joined.places[0].piece.unwrap()),
        "Nobody waits here."
    );
    assert!(joined.second.is_empty());
}

#[test]
fn what_came_in_the_stead_of_others_belongs_to_the_place() {
    // Two paragraphs became three others. The other side changed one of the two.
    let base = "top\n\none old thing\n\nmore of that\n\nend\n";
    let anew = "top\n\nfirst\n\nsecond\n\nthird\n\nend\n";
    let changed = "top\n\none old thing\n\nmore of this\n\nend\n";
    asks(
        [base, changed, anew],
        changed,
        [
            Some("one old thing\n\nmore of that"),
            Some("one old thing\n\nmore of this"),
            Some("first\n\nsecond\n\nthird"),
        ],
    );
    asks(
        [base, anew, changed],
        anew,
        [
            Some("one old thing\n\nmore of that"),
            Some("first\n\nsecond\n\nthird"),
            Some("one old thing\n\nmore of this"),
        ],
    );
}

#[test]
fn taken_out_here_and_changed_there_is_a_place() {
    let (base, without, changed) = ("a\n\nb b\n\nc\n", "a\n\nc\n", "a\n\nb 2\n\nc\n");
    let joined = asks(
        [base, without, changed],
        without,
        [Some("b b"), None, Some("b 2")],
    );
    assert_eq!(joined.places[0].piece, None);
    let joined = asks(
        [base, changed, without],
        changed,
        [Some("b b"), Some("b 2"), None],
    );
    assert_eq!(piece(&joined, joined.places[0].piece.unwrap()), "b 2");
}

#[test]
fn a_question_about_a_removed_paragraph_doesnt_take_in_the_next_one() {
    let base = "First.\n\nSecond.\n";
    let edited = "First changed.\n\nSecond.\n";
    let removed = "Second changed.\n\n- new\n";
    let both = "First changed.\n\nSecond changed.\n\n- new\n";
    asks(
        [base, removed, edited],
        removed,
        [Some("First."), None, Some("First changed.")],
    );
    asks(
        [base, edited, removed],
        both,
        [Some("First."), Some("First changed."), None],
    );
}

#[test]
fn a_paragraph_made_two_and_two_made_one() {
    let one = "top\n\nAgents ask before they start. Nobody waits for an answer.\n\nend\n";
    let two = "top\n\nAgents ask before they start.\n\nNobody waits for an answer.\n\nend\n";
    // Beside other changes, it is just done.
    joins(
        one,
        &one.replace("top", "top 1"),
        two,
        &two.replace("top", "top 1"),
    );
    joins(
        two,
        &two.replace("end", "end 1"),
        one,
        &one.replace("end", "end 1"),
    );
    // If the other side changed words in it, those would be there twice.
    let reworded = one.replace("an answer", "a reply");
    asks(
        [one, &reworded, two],
        &reworded,
        [
            Some("Agents ask before they start. Nobody waits for an answer."),
            Some("Agents ask before they start. Nobody waits for a reply."),
            Some("Agents ask before they start.\n\nNobody waits for an answer."),
        ],
    );
    let reworded = two.replace("an answer", "a reply");
    asks(
        [two, &reworded, one],
        &reworded,
        [
            Some("Agents ask before they start.\n\nNobody waits for an answer."),
            Some("Agents ask before they start.\n\nNobody waits for a reply."),
            Some("Agents ask before they start. Nobody waits for an answer."),
        ],
    );
}

/// Nobody can tell that these halves are from one paragraph, so they are found by their words.
#[test]
fn a_half_is_never_there_twice() {
    let twice = |joined: &Joined, words: &str| joined.text.matches(words).count() > 1;
    let base = "Agents ask before they start and nobody ever waits for an answer.\n";
    let first = "Agents ask before they start and nobody ever waits for a quick answer.\n";
    let second = "Agents ask before anything that costs money or takes long.\n\n\
                  After that they start and nobody ever waits for an answer.\n";
    for (first, second) in [(first, second), (second, first)] {
        let joined = join(base, first, second);
        assert!(!twice(&joined, "Agents ask before"), "{joined:?}");
        assert!(!twice(&joined, "nobody ever waits"), "{joined:?}");
        assert!(!joined.places.is_empty());
    }
    // One half was put far away, and what stood beside it was taken out by the first one.
    let base = "<div>\nold\n</div>\n\nEverybody waits for an answer here.\n\n\
                a\n\nb\n\nc\n\nd\n\nThese are the last words.\n";
    let first = base.replace("<div>\nold\n</div>\n\n", "");
    let second = "```\ncode\n```\n\na\n\nb\n\nc\n\nd\n\n\
                  These are the last words. Everybody waits for an answer here.\n";
    let joined = join(base, &first, second);
    assert!(!twice(&joined, "Everybody waits"), "{joined:?}");
    assert!(!joined.places.is_empty());
}

#[test]
fn a_table_and_the_properties_stay_whole() {
    // The first one wrote everything anew, and the middle of that is in its table.
    joins(
        "This was the first of it.\n\nAnd that was the rest.\n",
        "eins\n\n| h |\n|---|\n| 1 |\n| 2 |\n",
        "This was the first of it.\n\nnew\n\nAnd that was the rest.\n",
        "eins\n\n| h |\n|---|\n| 1 |\n| 2 |\n\nnew\n",
    );
    // Properties didn't come in the stead of the heading that went.
    joins(
        "## a\n",
        "## n\n\n## a\n",
        "---\np: 1\n---\n",
        "---\np: 1\n---\n\n## n\n",
    );
    // Nor did a new row in the stead of what stood below the table.
    joins(
        "| h |\n|---|\n| 1 |\n\nbelow\n",
        "| h |\n|---|\n| 1 |\n\nn\n\nbelow\n",
        "| h |\n|---|\n| 1 |\n| 2 |\n",
        "| h |\n|---|\n| 1 |\n| 2 |\n\nn\n",
    );
    // A row with the words of a paragraph isn't that paragraph, or it would leave its table.
    joins(
        "x\n\na b c d\n",
        "x\n\nn\n\na b c d\n",
        "x\n\n| h |\n|---|\n| 1 |\n| a b c d e |\n",
        "x\n\nn\n\n| h |\n|---|\n| 1 |\n| a b c d e |\n",
    );
}

#[test]
fn the_same_words_as_something_else_are_a_change() {
    // Under a paragraph it is code, and under a point it is a point.
    let base = "a\n\n    - b\n\nc c\n";
    let second = "- a\n\n    - b\n\nc c\n";
    let first = base.replace("c c", "c 1");
    joins(base, &first, second, &second.replace("c c", "c 1"));
}

#[test]
fn a_moved_piece_takes_the_others_words_along() {
    let [one, two, three] = ["One of us asks.", "Nobody waits long.", "That is all here."];
    let page = |parts: [&str; 3]| parts.join("\n\n") + "\n";
    let base = page([one, two, three]);
    let moved = page([two, three, one]);
    let changed = page(["One of us always asks.", two, "That is all here now."]);
    let text = page([two, "That is all here now.", "One of us always asks."]);
    joins(&base, &moved, &changed, &text);
    let joined = joins(&base, &changed, &moved, &text);
    assert_eq!(from_second(&joined), ["One of us always asks."]);
    // A tick goes along too, however short the words are.
    let list = "- [ ] milk\n- [ ] bread\n- [ ] eggs\n";
    let moved = "- [ ] bread\n- [ ] eggs\n- [ ] milk\n";
    let ticked = "- [x] milk\n- [ ] bread\n- [ ] eggs\n";
    let text = "- [ ] bread\n- [ ] eggs\n- [x] milk\n";
    joins(list, moved, ticked, text);
    joins(list, ticked, moved, text);
    joins(list, moved, moved, moved);
}

/// The words of a sentence are back in another piece, though the first one took them out.
#[test]
fn half_a_sentence_doesnt_come_back_unasked() {
    let line = "> The first line of it says this.\n";
    let base = format!("{line}> The second one names the price of all.\n");
    let cut = format!(
        "{line}# New\n> But then, the second one names the price\n\
         and goes on about many other things that nobody asked about.\n"
    );
    let joined = join(&base, line, &cut);
    assert!(!joined.text.contains("names the price"), "{joined:?}");
    let named = joined
        .places
        .iter()
        .filter_map(|place| place.second.as_deref());
    assert!(
        named
            .into_iter()
            .any(|words| words.contains("names the price"))
    );
}

/// Each side set another one to the same long sentence.
#[test]
fn the_same_long_sentence_in_the_stead_of_two_is_there_twice() {
    let long = "We don't know this yet, so we ask everybody who was there on that day.";
    let page = |a: &str, c: &str| format!("{a}\n\nThis stays as it is.\n\n{c}\n");
    let (a, c) = ("Who opened the door?", "When was it closed?");
    joins(
        &page(a, c),
        &page(long, c),
        &page(a, long),
        &page(long, long),
    );
}

/// One writer has two copies of "no". The draft kept only one.
#[test]
fn short_words_that_change_places_can_change_the_count() {
    proposed_then_asked(
        "# A\n\n- done\n- no\n- done\n\nThe end of it.\n",
        "# A\n\n- no\n- no\n- done\n\nThe end of it.\n",
        "# A\n\n- no\n- done\n- done\n\nThe end of it.\n",
        "# A\n\n- no\n- done\n- done\n\nThe end of it.\n",
    );
}

/// Two were written anew, and the other side changed one of them. Only that one is a place.
#[test]
fn as_many_as_went_came_in_their_stead_one_by_one() {
    let page = |a: &str, b: &str| format!("top\n\n{a}\n\n{b}\n\nThis is the end.\n");
    let (one, two) = (
        "The owner decides that alone.",
        "Claims end after half an hour.",
    );
    let (anew, also) = (
        "Whoever is awake may choose.",
        "Nothing lasts longer than lunch.",
    );
    let changed = "Claims end after one hour.";
    asks(
        [&page(one, two), &page(one, changed), &page(anew, also)],
        &page(anew, changed),
        [Some(two), Some(changed), Some(also)],
    );
}

/// The first one moved a sentence to where one stood that is much like it.
#[test]
fn a_sentence_that_was_moved_isnt_taken_for_another() {
    let [one, two, three] = [
        "Ask them about the first door.",
        "Nobody waits here for long.",
        "Ask them about the last door.",
    ];
    let page = |parts: [&str; 3]| parts.join("\n\n") + "\n";
    joins(
        &page([one, two, three]),
        &page([three, "Something new stands here.", two]),
        &page([one, two, "Ask them about the last door today."]),
        &page([
            "Ask them about the last door today.",
            "Something new stands here.",
            two,
        ]),
    );
}

/// "open" that went and "open" that came in the stead of "dropped" are no halves of one.
#[test]
fn single_words_have_no_halves() {
    let page = |lines: &str| format!("- done\n{lines}\nThe end of it.\n");
    let joined = join(
        &page("- open\n- ask everybody about it\n- no\n- dropped\n"),
        &page("- open\n- ask everybody about it\n- write it all down\n- no\n"),
        &page("- ask everybody about it\n- no\n- open\n"),
    );
    assert_eq!(joined.places.len(), 1, "{joined:?}");
}

/// It may be another one. So the tick doesn't go there by itself.
#[test]
fn a_box_that_was_moved_and_reworded_gets_no_tick_unasked() {
    let rest = "- [ ] close the windows\n- [ ] lock the front door\n";
    let base = format!("- [ ] ask them about it\n{rest}");
    let moved = format!("{rest}- [ ] ask here about it\n");
    let ticked = base.replacen("[ ]", "[x]", 1);
    asks(
        [&base, &moved, &ticked],
        &moved,
        [
            Some("- [ ] ask them about it"),
            Some("- [ ] ask here about it"),
            Some("- [x] ask them about it"),
        ],
    );
}

/// Most of it stands somewhere else now, and both changed words in it.
#[test]
fn a_page_turned_around_isnt_given_up() {
    let page = |order: &dyn Fn(usize) -> usize, more: &dyn Fn(usize) -> &'static str| {
        let all = (0..200).map(order);
        all.map(|i| format!("Text {i} is here now{}{}.\n\n", i * 3, more(i)))
            .collect::<String>()
    };
    let as_is = |i: usize| i;
    let base = page(&as_is, &|_| "");
    let first = page(&as_is, &|i| if i % 2 == 0 { " mine" } else { "" });
    let mixed = |i: usize| (i * 7_919) % 200;
    let second = page(&mixed, &|i| if i % 4 == 0 { " theirs" } else { "" });
    let joined = join(&base, &first, &second);
    assert!(joined.places.len() > 1);
    let named = |place: &Place| place.first.as_ref().map_or(0, String::len);
    assert!(joined.places.iter().all(|place| named(place) < 200));
}

/// The two have half of their words in common, but each has a far better match: itself.
#[test]
fn two_that_change_places_arent_taken_for_each_other() {
    let point =
        |more: &str| format!("- quiet was has the price now many{more} so after what of read\n");
    let code = |more: &str| format!("```\nwork{more} was of the price now\n```\n");
    let base = format!("The top.\n\n{}\n{}", point(""), code(""));
    let first = format!("The top of it.\n\n{}\n{}", point(""), code(" one"));
    let second = format!("The top.\n\n{}\n{}", code(" two three"), point(" four"));
    let joined = join(&base, &first, &second);
    assert_eq!(joined.text.matches("```\nwork").count(), 1, "{joined:?}");
    assert_eq!(joined.text.matches("- quiet").count(), 1, "{joined:?}");
    assert_eq!(joined.places.len(), 1);
}

/// The second one's ticked box at the top can be the one that was at the end, or another one. The
/// first one ticked the one at the end. Show both versions without adding a third copy.
#[test]
fn a_short_box_that_is_ticked_elsewhere_is_asked_about() {
    let long = "- [ ] close the windows\n";
    let boxes = "- [ ] open\n- [ ] done\n- [ ] open\n";
    let base = format!("{long}{boxes}- [ ] done\n");
    let first = format!("{long}{boxes}- [x] done\n");
    let second = format!("{long}- [x] done\n{boxes}");
    let draft = super::join::proposal(&base, &first, &second);
    assert_eq!(draft.text.matches("- [x] done").count(), 2);
    let joined = join(&base, &first, &second);
    assert_eq!(joined.text, first);
    assert_eq!(joined.places.len(), 1);
    let place = &joined.places[0];
    assert_eq!(place.first.as_deref(), Some(first[long.len()..].trim()));
    assert_eq!(place.second.as_deref(), Some(second[long.len()..].trim()));
    let joined = join(&base, &second, &first);
    assert_eq!(joined.text, second);
    assert_eq!(joined.places.len(), 1);
}

#[test]
fn a_moved_box_stays_before_the_new_box_beside_it() {
    let base = "## Section number 0 of page\n\n- [ ] yes\n\n\
                ## Section number 1 of page\n\n- [x] done\n- [ ] to do\n- [x] dropped\n- [ ] open\n\n\
                ## Section number 2 of page\n\ndropped\n\nno\n\nyes\n\n\n\
                ## Section number 3 of page\n\n- [ ] no\n\n\
                ## Section number 4 of page\n\n- [ ] done\n- [ ] dropped\n\n";
    let second = "## Section number 0 of page\n\n- [ ] yes\n\n\
                  ## Section number 1 of page\n\n- [x] to do\n- [ ] to do\n- [x] dropped\n- [ ] open\n- [x] done\n\n\
                  ## Section number 2 of page\n\ndropped\n\nno\n\nyes\n\n\n\
                  ## Section number 3 of page\n\n\n\
                  ## Section number 4 of page\n\n- [ ] no\n- [x] to do\n- [ ] done\n- [x] dropped\n\n";
    let first = base.replace("\n\ndropped\n", "\n\nto do\n");
    let right = second.replace("\n\ndropped\n", "\n\nto do\n");
    let check = |base: &str, first: &str, second: &str, right: &str| {
        joins(base, first, second, right);
        joins(base, second, first, right);
    };
    check(base, &first, second, &right);

    // The writer who moved the box also ticked it.
    let tick = |page: &str| page.replace("[ ] no", "[x] no");
    check(base, &first, &tick(second), &tick(&right));

    // The other writer ticked a box in the list it moved into.
    let done = |page: &str| page.replace("[ ] done", "[x] done");
    check(base, &done(base), second, &done(second));

    let numbered = |page: &str| {
        page.replace("- [ ] no", "1. no")
            .replace("- [ ] done\n- [ ] dropped", "1. done\n2. dropped")
            .replace(
                "- [x] to do\n- [ ] done\n- [x] dropped",
                "2. to do\n3. done\n4. dropped",
            )
    };
    check(
        &numbered(base),
        &numbered(&first),
        &numbered(second),
        &numbered(&right),
    );
}

// Give the last check a deliberately scrambled draft, moving its sources with it.
fn check_order(base: &str, first: &str, second: &str, draft: Joined, order: &[usize]) -> Joined {
    let (_, mut sources) = super::join::propose(base, first, second);
    if !order.is_empty() {
        sources.rows = order.iter().map(|&n| sources.rows[n]).collect();
    }
    assert_eq!(Side::of(&draft.text).parts.len(), sources.rows.len());
    super::join::checked(base, first, second, draft, sources)
}

#[test]
fn the_last_check_catches_a_lost_move_and_a_reversed_pair() {
    let base = "## A\n\nfirst\n\nsecond\n\nthird\n\n## B\n\nlast\n";
    let a = base.replace("last", "changed");
    let b = base
        .replace("second\n\n", "")
        .replace("last", "second\n\nlast");
    let added = base.replace("first", "first\n\nnew");
    for (other, wrong, line, order) in [
        (&b, a.clone(), "second", &[0, 1, 4, 2, 3, 5][..]),
        (
            &added,
            a.replace(
                "first\n\nsecond\n\nthird",
                "third\n\nnew\n\nsecond\n\nfirst",
            ),
            "first",
            &[0, 4, 2, 3, 1, 5, 6],
        ),
        (&added, format!("{a}\nnew\n"), "new", &[0, 1, 3, 4, 5, 6, 2]),
    ] {
        for (first, second) in [(&a, other), (other, &a)] {
            let draft = Joined {
                text: wrong.clone(),
                places: vec![],
                second: vec![],
            };
            let joined = check_order(base, first, second, draft, order);
            assert!(
                joined.places.iter().any(|p| [&p.first, &p.second]
                    .into_iter()
                    .flatten()
                    .any(|words| words.lines().any(|s| s == line))),
                "{joined:?}"
            );
        }
    }
}

#[test]
fn a_copy_elsewhere_cant_hide_a_reversed_pair() {
    let base = "# First\n\nsame\n\nkeep\n\n# Second\n\nsame\n\nend\n";
    let a = base.replace("end", "finish");
    let b = base.replace("keep", "keep\n\nanother");
    let wrong = b
        .replace("end", "finish")
        .replace("same\n\nkeep", "keep\n\nsame");
    for (first, second) in [(&a, &b), (&b, &a)] {
        let draft = Joined {
            text: wrong.clone(),
            places: Vec::new(),
            second: Vec::new(),
        };
        let joined = check_order(base, first, second, draft, &[0, 2, 1, 3, 4, 5, 6]);
        assert!(!joined.places.is_empty(), "{joined:?}");
    }
}

#[test]
fn a_note_stays_behind_a_line_after_two_new_headings() {
    let base = "one\n\ntwo\n\nthree\n\n## End\n";
    let a = base.replace("two", "two\n\nnew note");
    let b = base.replace("two", "## More\n\n### Details\n\ntwo");
    let want = b.replace("two", "two\n\nnew note");
    same_lines_both_ways(base, &a, &b, &want);
}

#[test]
fn a_question_about_list_order_leaves_the_sentences_outside_alone() {
    let page = |points: &str| {
        format!(
            "# Week\n\nWe go on Saturday, all of us.\n\nThis is what we need.\n\n{points}\nIt is all that we need.\n\nAbout 80 for the week.\n"
        )
    };
    let base = page(
        "- [x] w1w w2w ends w3w the w4w w5w\n- [ ] dropped\n- [ ] to do\n- [ ] w6w w7w w8w w9w w10w\n- [ ] w11w w12w w13w the\n- [ ] yes\n- [ ] done\n",
    );
    let a = page(
        "- [ ] dropped\n- [ ] to do\n- [ ] w6w w7w w8w w9w w10w\n- [ ] w11w w12w w13w the\n- [ ] done\n",
    );
    let b = page("- [ ] w18w w19w the w20w w21w w22w w23w\n- [ ] dropped\n- [ ] to do\n- [ ] w11w w12w w13w the\n- [x] w1w w2w ends w3w the w4w w5w\n- [ ] w6w w7w w8w w9w w10w\n- [ ] w14w w15w ends w16w page w17w\n- [ ] yes\n").replace("Saturday","Sunday").replace("80","95");
    for (first, second) in [(&a, &b), (&b, &a)] {
        let joined = join(&base, first, second);
        assert!(
            joined.text.contains("Sunday") && joined.text.contains("95"),
            "{joined:?}"
        );
        if joined.places.is_empty() {
            assert!(joined.text.find("dropped") < joined.text.find("w6w"));
        }
    }
}

#[test]
fn a_sort_with_two_pairs_of_equal_boxes_leaves_other_edits_alone() {
    let page = |list: &str| {
        format!(
            "# Week\n\nWe go on Saturday, all of us.\n\n## List\n\n{list}\n\n## Costs\n\nAbout 80 for the week.\n"
        )
    };
    let base = page("- [ ] open\n- [x] open\n- [ ] dropped\n- [ ] dropped");
    let a = base.replacen("[ ] dropped", "[x] dropped", 1);
    let b = page("- [ ] dropped\n- [ ] dropped\n- [ ] open\n- [ ] done\n- [x] open")
        .replace("Saturday", "Sunday")
        .replace("80", "95");
    for (first, second) in [(&a, &b), (&b, &a)] {
        let joined = join(&base, first, second);
        assert!(
            joined.text.contains("Sunday") && joined.text.contains("95"),
            "{joined:?}"
        );
    }
}

#[test]
fn a_question_about_a_repeated_box_leaves_the_surrounding_edits_alone() {
    let start = "# Week\n\nWe go on Saturday, all of us.\n\n## List\n\n";
    let end = "\n## Costs\n\nAbout 80 for the week.\n";
    let base = format!(
        "{start}- [x] to do\n- [ ] dropped\n- [x] done\n- [x] to do\n- [x] yes\n- [x] open\n- [x] open\n{end}"
    );
    let a = base.replace("[ ] dropped", "[x] dropped");
    let b = format!(
        "{start}- [x] done\n- [ ] dropped\n- [x] dropped\n- [x] open\n- [x] to do\n- [x] yes\n{end}"
    )
    .replace("Saturday", "Sunday")
    .replace("80", "95");
    for (first, second) in [(&a, &b), (&b, &a)] {
        let joined = join(&base, first, second);
        assert!(
            joined.text.contains("Sunday") && joined.text.contains("95"),
            "{joined:?}"
        );
        assert!(
            joined
                .places
                .iter()
                .all(|p| p.second.as_deref() != Some(second))
        );
    }
}

#[test]
fn a_copy_elsewhere_cant_hide_two_different_moves() {
    let base = "# A\n\nnote\n\n# B\n\nleft\n\n# C\n\nright\n\n# D\n\nnote\n";
    let moved = |after: &str| {
        base.replacen("note\n\n", "", 1)
            .replace(after, &format!("{after}\n\nnote"))
    };
    let a = moved("left");
    let b = moved("right");
    for (first, second) in [(&a, &b), (&b, &a)] {
        let draft = Joined {
            text: first.clone(),
            places: vec![],
            second: vec![],
        };
        let joined = check_order(base, first, second, draft, &[]);
        assert!(!joined.places.is_empty(), "{joined:?}");
        assert_eq!(joined.text.matches("note").count(), 2);
    }
}

#[test]
fn equal_boxes_on_opposite_sides_of_a_line_both_move() {
    let one = "## Section number 0 of page\n\n";
    let two = "## Section number 1 of page\n\n";
    let three = "## Section number 2 of page\n\n";
    let repeat = "- [ ] dropped\n";
    let keep = "- [ ] keep the middle\n";
    let moved = "- [ ] move this\n";
    let take = "- [ ] take this\n";
    let end = "- [ ] last\n- stay 0\n- stay 1\n- [ ] stay 2\n";
    let prose = "\nSome prose.\n\n\n";
    let note = "\nA note beside it.\n\n";
    let base = format!("{one}{repeat}{keep}{repeat}\n{two}{moved}{prose}{three}{take}{end}\n");
    let a = format!("{one}{keep}{take}{repeat}\n{two}{moved}{prose}{three}{end}{repeat}\n");
    let b = format!("{three}{moved}{take}{repeat}{note}{end}\n{one}{repeat}{keep}\n{two}{prose}");
    let want =
        format!("{three}{moved}{repeat}{note}{end}{repeat}\n{one}{keep}{take}\n{two}{prose}");
    same_lines_both_ways(&base, &a, &b, &want);
}

#[test]
fn moving_a_long_list_to_the_top_leaves_the_other_sections_together() {
    let a = "## Section number 0 of page\n\n- keep the middle\n";
    let b = "## Section number 1 of page\n\n";
    let c = "## Section number 2 of page\n\n";
    let end = "- last\n- stay 0\n\n";
    let prose = "\nSome prose.\n\n\n";
    let extra = "## Section number 3 of page\n\n- open\n- line 0\n- open\n\n## Section number 4 of page\n\n- open\n- line 1\n- open\n\n## Section number 5 of page\n\n- open\n- line 2\n- open\n\n";
    let base = format!("{a}\n{b}- move this\n{prose}{c}- take this\n{end}{extra}");
    let one = format!("{c}- move this\n- take this\n- new\n{end}{a}\n{b}{prose}{extra}");
    let other = format!("{a}- take this\n\n{b}- move this\n{prose}{c}{end}{extra}");
    let want = format!("{c}- move this\n- new\n{end}{a}- take this\n\n{b}{prose}{extra}");
    same_lines_both_ways(&base, &one, &other, &want);
    for (stay, note) in [("", "\nA note beside it.\n\n"), ("- stay 2\n", "")] {
        let base = format!(
            "{a}\n{b}- move this\n{prose}{stay}{c}- take this\n- last\n- stay 0\n- stay 1\n\n"
        );
        let take = |s: &str| {
            s.replace("- take this\n", "")
                .replace("- keep the middle\n", "- keep the middle\n- take this\n")
        };
        let other = format!(
            "{c}- move this\n- take this\n- new\n{note}- last\n- stay 0\n- stay 1\n\n{a}\n{b}{prose}{stay}"
        );
        same_lines_both_ways(&base, &take(&base), &other, &take(&other));
    }
}

#[test]
fn split_section_keeps_the_lines_after_the_split() {
    let one = "## S1\n\np1\n\n";
    let middle = "p2\n\np3\n\n## S2\n\n";
    let moved = "Move this paragraph here.\n\n";
    let end = "q1\n";
    let split = "### Part 2\n\n";
    let base = format!("{one}{middle}{moved}{end}");
    let a = format!("{one}{split}{middle}{moved}{end}");
    let b = format!("{one}p2\n\n{moved}p3\n\n## S2\n\n{end}");
    let want = b.replace("p2", &format!("{split}p2"));
    same_lines_both_ways(&base, &a, &b, &want);
    for after in ["p2", "p3", "p2 edited"] {
        for new in ["A note here.", "#### Details\n- [ ] d1"] {
            let old = after.split_whitespace().next().unwrap();
            let b = base.replace(old, &format!("{after}\n\n{new}"));
            let want = a.replace(old, &format!("{after}\n\n{new}"));
            same_lines_both_ways(&base, &a, &b, &want);
        }
    }
    let base = base.replace("p2", "Title line here");
    let a = base.replace("Title line here", "### Title line here");
    for new in ["- [ ] new", "A note here."] {
        let b = base.replace("p3", &format!("{new}\n\np3"));
        let want = a.replace("p3", &format!("{new}\n\np3"));
        same_lines_both_ways(&base, &a, &b, &want);
    }
}

#[test]
fn before_the_first_heading_is_a_section_too() {
    let moved = "- [ ] intro1\n";
    let rest = "- [ ] intro2\n## Section 1\n- [ ] s1\n";
    for (before, after) in [("", ""), ("## Start\n", ""), ("## Start\n", "Start\n\n")] {
        let base = format!("{before}{moved}{rest}");
        let a = format!("{after}{rest}{moved}");
        for new in [
            "### Details\n- [ ] d1\n",
            "\nA note here.\n\n",
            "- [ ] new\n",
        ] {
            let b = format!("{before}{moved}{new}{rest}");
            let want = format!("{after}{new}{rest}{moved}");
            same_lines_both_ways(&base, &a, &b, &want);
        }
    }
}

#[test]
fn a_changed_line_before_a_move_doesnt_cancel_it() {
    let one = "## Section 1\nSome prose.\n\n- first\n- second\n- third\n- fourth\n";
    let two = "## Section 2\n";
    let end = "## Section 3\n- [ ] end\n\n";
    for line in ["A paragraph to move.\n\n", "- [ ] done\n"] {
        let rest = "- [ ] dropped\n";
        let keep = "- [ ] keep\n\n";
        let base = format!("{one}{two}{keep}{line}{rest}{end}");
        let b = format!("{one}{two}{keep}{rest}{end}{line}");
        for before in [
            "- [ ] keep\n\nA note here.\n\n",
            "- [ ] keep\n- [ ] new\n\n",
            "- [x] keep\n\n",
            "- [ ] keep today\n\n",
            "",
        ] {
            let a = format!("{two}{before}{line}{rest}{one}{end}");
            let want = format!("{two}{before}{rest}{one}{end}{line}");
            same_lines_both_ways(&base, &a, &b, &want);
        }
    }
}

#[test]
fn a_heading_leaves_the_last_paragraph_in_its_section() {
    let one = "## S1\n\nprose1\n\np1\n\n";
    let two = "## S2\n\n";
    let rest = "p2\n\np3\n\np4\n\n";
    let three = "## S3\n\nprose3\n\nc1\n\n";
    for (old, new, gone) in [
        (
            "A paragraph to move.\n\n",
            "A paragraph to move today.\n\n",
            "",
        ),
        ("- [ ] P\n\n", "- [x] P\n\n", ""),
        ("P\n\n", "P\n\n", "gone1\n\n"),
        ("", "New in first.\n\n", "gone1\n\n"),
    ] {
        let base = format!("{one}{gone}{two}{old}{rest}{three}");
        let a = format!("{one}{gone}{new}{two}{rest}{three}");
        for (heading, tail) in [(three, ""), ("## Added\n\n", three)] {
            let b = format!("{one}{heading}{two}{old}{rest}{tail}");
            let want = format!("{one}{new}{heading}{two}{rest}{tail}");
            same_lines_both_ways(&base, &a, &b, &want);
            if !gone.is_empty() {
                let zero = "## S0\n\nbegin\n\n";
                same_lines_both_ways(
                    &format!("{zero}{base}"),
                    &format!("{zero}{a}"),
                    &format!("{zero}{gone}{b}"),
                    &format!("{zero}{gone}{want}"),
                );
            }
        }
    }
}

#[test]
fn two_different_destinations_need_a_choice_at_the_paragraph() {
    let a = "## Left\n\nleft\n\n";
    let b = "## Middle\n\nmiddle\n\n";
    let c = "## Right\n\nright\n\n";
    let line = "A paragraph to move.\n\n";
    let base = format!("{a}{b}{line}{c}");
    let left = format!("{a}{line}{b}{c}");
    let right = format!("{a}{b}{c}{line}");
    for (first, second) in [(&left, &right), (&right, &left)] {
        let joined = join(&base, first, second);
        assert_eq!(joined.text.matches(line.trim()).count(), 1);
        assert!(
            joined.places.iter().any(|p| [&p.first, &p.second]
                .into_iter()
                .flatten()
                .any(|s| s.contains(line.trim()))),
            "{joined:?}"
        );
    }
}

fn same_lines_both_ways(base: &str, a: &str, b: &str, want: &str) {
    for (first, second) in [(a, b), (b, a)] {
        let joined = join(base, first, second);
        assert!(joined.places.is_empty(), "{joined:?}");
        assert_eq!(nonempty_lines(&joined.text), nonempty_lines(want));
    }
}

#[test]
fn a_note_or_subsection_stays_when_its_neighbour_leaves_a_moving_section() {
    let top = "## Section 0\n- [ ] keep\n";
    let middle = "## Section 1\nSome prose.\n\n- [ ] s1\n- [ ] s2\n";
    let end = "## Section 2\n";
    for done in ["- [ ] done\n", "\nA paragraph to move.\n"] {
        let notes = "\nNote 1.\n\nNote 2.\n";
        let base = format!("{top}{middle}{end}{done}{notes}");
        let a = format!("{top}{done}{middle}{end}{notes}");
        for new in [
            "\nA note here.\n",
            "### Details\n- [ ] d1\n",
            "\nA note here.\n\n- [ ] new\n",
        ] {
            let b = format!("{end}{done}{new}{notes}{top}{middle}");
            let want = format!("{end}{new}{notes}{top}{done}{middle}");
            same_lines_both_ways(&base, &a, &b, &want);
        }
    }
}

#[test]
fn a_line_doesnt_follow_its_neighbour_into_a_new_section() {
    let base = "## Section 1\n- [ ] a1\n## Section 2\n- [ ] b1\n- [ ] b2\n- [ ] b3\n";
    let a = "## Section 1\n- [ ] a1\n## Section 2\n- [ ] b2\n- [ ] b3\n## Section 3\n- [ ] c1\n- [ ] b1\n";
    for new in ["- [ ] new\n", "\nA note here.\n\n"] {
        let b = base.replace("- [ ] b2", &format!("{new}- [ ] b2"));
        let want = a.replace("- [ ] b2", &format!("{new}- [ ] b2"));
        same_lines_both_ways(base, a, &b, &want);
    }
}

#[test]
fn a_paragraph_moved_to_the_end_of_a_section_stays_above_the_next_heading() {
    let one = "## S1\n\nprose1\n\np1\n\n";
    let two = "## S2\n\n";
    let rest = "p2\n\np3\n\np4\n\n";
    let three = "## S3\n\nprose3\n\nc1\n\n";
    let base = format!("{one}{two}P\n\n{rest}{three}");
    let a = format!("{one}P\n\n{two}{rest}{three}");
    let b = format!("{one}{three}{two}P\n\n{rest}");
    let want = format!("{one}P\n\n{three}{two}{rest}");
    same_lines_both_ways(&base, &a, &b, &want);
    let b = format!("{one}## Added\n\n{two}P\n\n{rest}{three}");
    let want = format!("{one}P\n\n## Added\n\n{two}{rest}{three}");
    same_lines_both_ways(&base, &a, &b, &want);
    for new in ["- [ ] new\n\n", "A note here.\n\n"] {
        let b = format!("{one}{two}### Sub\n\nP\n\n{new}{rest}{three}");
        let want = format!("{one}P\n\n{two}### Sub\n\n{new}{rest}{three}");
        same_lines_both_ways(&base, &a, &b, &want);
    }
}

#[test]
fn reversing_five_thousand_headings_doesnt_walk_the_whole_page_for_each() {
    let limit = Duration::from_secs(if cfg!(debug_assertions) { 40 } else { 2 });
    for n in [1_000, 5_000] {
        let section = |i| format!("## H {i}\n\nline {i}\n\n");
        let forward: String = (1..=n).map(section).collect();
        let reverse: String = (1..=n).rev().map(section).collect();
        // With a long stretch that stays put, every heading has to move past it.
        let body: String = (1..=n).map(|i| format!("paragraph {i}\n\n")).collect();
        for stretch in ["", body.as_str()] {
            let base = section(0) + stretch + &forward;
            let b = section(0) + &reverse + stretch;
            let a = base.replace("line 0\n", "edited\n");
            let want = b.replace("line 0\n", "edited\n");
            for (first, second) in [(&a, &b), (&b, &a)] {
                let start = Instant::now();
                let joined = join(&base, first, second);
                let elapsed = start.elapsed();
                println!(
                    "{n} headings and {} extra lines in {elapsed:?}",
                    stretch.lines().count() / 2
                );
                assert!(joined.places.is_empty() && joined.text == want);
                assert!(elapsed < limit, "{elapsed:?}");
            }
        }
    }
}

// Where a neighbour left the list, neither writer chose the gap it left.
fn nonempty_lines(text: &str) -> Vec<&str> {
    text.lines().filter(|l| !l.is_empty()).collect()
}

/// The two writers deleted different copies of "check". The new copies
/// belong either side of "dropped", even when "done" went elsewhere.
#[test]
fn a_box_under_a_moved_heading_doesnt_follow_its_neighbour_away() {
    let page = |top: &str, middle: &str, bottom: &str| {
        format!(
            "## Section number 0 of page\n\n{top}\n\n\
                 ## Section number 3 of page\n\n{middle}\n\
                 ## Section number 4 of page\n\n{bottom}\n"
        )
    };
    for (old, new, note) in [
        ("", "- [ ] new", ""),
        ("- [ ] check\n", "- [ ] check", ""),
        ("- [ ] check\n", "- [ ] check", "\n\nA note here.\n"),
    ] {
        let middle = "- [ ] keep the middle\n";
        let done = "- [ ] done\n";
        let no = "- [ ] no\n";
        let last = "- [ ] dropped\n";
        let base = page(&format!("{old}{middle}{old}"), no, &format!("{done}{last}"));
        let a = page(&format!("{middle}{done}{old}"), no, &format!("{last}{old}"));
        let b = page(
            &format!("{old}{middle}"),
            "",
            &format!("{no}{done}{new}{note}\n{last}"),
        );
        let want = page(
            &format!("{middle}{done}"),
            "",
            &format!("{no}{new}{note}\n{last}{old}"),
        );
        same_lines_both_ways(&base, &a, &b, &want);
    }
}

#[test]
fn a_whole_section_moves_while_a_box_leaves_it() {
    let before = "- [ ] done\n- [ ] end\n";
    let after = "- [ ] end\n- [ ] done\n";
    // A different title can need a choice.
    for (note, extra, title, list, clear) in [
        ("Some prose.\n\n", "", "Section 2", before, true),
        ("Some prose.\n\n", "", "Section 2", after, true),
        ("", "## Added\n", "Section 2", before, true),
        ("", "## Added\n", "Section 2", after, true),
        ("", "", "Section 2 today", before, false),
        ("", "", "Section 2 today", after, false),
    ] {
        let one = format!("## Section 1\n{note}- first\n- second\n- third\n- fourth\n");
        let two = "## Section 2\n- [ ] done\n- [ ] dropped\n";
        let three = "## Section 3\n- [ ] end\n";
        let base = format!("{one}{two}{three}");
        let b = format!("## {title}\n- [ ] done\n- [ ] new\n- [ ] dropped\n{one}{three}{extra}");
        let a = format!("{one}## Section 2\n- [ ] dropped\n## Section 3\n{list}");
        let want =
            format!("## {title}\n- [ ] new\n- [ ] dropped\n{one}## Section 3\n{list}{extra}");
        for (first, second) in [(&a, &b), (&b, &a)] {
            let joined = join(&base, first, second);
            if joined.places.is_empty() {
                assert_eq!(nonempty_lines(&joined.text), nonempty_lines(&want));
            } else {
                assert!(!clear, "{joined:?}");
                assert!(
                    joined.places.iter().any(|p| [&p.first, &p.second]
                        .into_iter()
                        .flatten()
                        .any(|s| s.contains("- [ ] done"))),
                    "{joined:?}"
                );
            }
        }
    }
}

#[test]
fn a_box_under_a_heading_both_moved_keeps_its_place() {
    for moved in ["- [ ] no\n", "- [ ] no\n- [ ] maybe\n"] {
        let start = "## Section number 2 of page\n\ndropped\n\n## Section number 3 of page\n\n";
        let heading = "## Section number 4 of page\n\n";
        let end = "- [ ] done\n- [ ] dropped\n";
        let base = format!("{start}{moved}\n{heading}{end}");
        let a = format!("{start}\n{heading}{moved}{end}").replace("\n\ndropped", "\n\nto do");
        let b = format!("{start}\n{heading}{moved}- [x] to do\n{end}");
        let want = b.replace("\n\ndropped", "\n\nto do");
        joins(&base, &a, &b, &want);
        joins(&base, &b, &a, &want);
    }
}

/// The second one moved a short line and wrote something else where it stood. Nobody else
/// touched the list, so it is as the second one has it.
#[test]
fn a_short_line_that_was_moved_stays_where_it_was_put() {
    let page = |lines: &[&str], end: &str| {
        let lines: String = lines.iter().map(|line| format!("{line}\n")).collect();
        format!("# Today\n\n{lines}\n{end}\n")
    };
    let (bank, rent) = ("- Call the bank today", "- Pay the rent for January");
    let heating = "- Write to the landlord about the heating";
    let head = [
        "| What | State |\n|---|---|",
        "| Call the bank today | open |",
    ];
    let (key, lamp) = ("| Key | - |", "| Buy a lamp for the hall | open |");
    let lists: [[Vec<&str>; 2]; 4] = [
        [
            vec![bank, "- Milk", rent],
            vec![bank, heating, rent, "- Milk"],
        ],
        [
            vec![bank, "- Milk", rent],
            vec!["- Milk", bank, rent, heating],
        ],
        [
            vec![bank, "- Milk", rent, "- Milk"],
            vec!["- Milk", bank, heating, rent, "- Milk"],
        ],
        [
            vec![head[0], head[1], key],
            vec![head[0], key, head[1], lamp],
        ],
    ];
    let (end, other) = ("The end of it all.", "The end of it all, for now.");
    for [was, now] in lists {
        let [base, first] = [end, other].map(|end| page(&was, end));
        let [second, both] = [end, other].map(|end| page(&now, end));
        joins(&base, &first, &second, &both);
        joins(&base, &second, &first, &both);
    }
}

/// "to do" has a word of the sentence that went, and "yes" is all that "- yes" said. Neither is
/// half of it. Both are something new, and stand where they were written.
#[test]
fn a_new_short_word_is_no_half_of_a_sentence() {
    let page = |lines: &str, end: &str| format!("{lines}\n## The end\n\n{end}\n");
    let (end, other) = ("The end of it all.", "The end of it all, for now.");
    for [was, now] in [
        [
            "- to do\n- Bring the bags to the car\n- Call them about it\n",
            "- to do\n- dropped\n- Call them about it\n- to do\n",
        ],
        // Two of four words are in the sentence that went. But "yes" came for all of it.
        [
            "- Ask them to the party\n- Buy bread and milk\n- yes\n",
            "- yes\n- Buy bread and milk\n- yes\n- going to the beach\n",
        ],
        // The long line has a word of "to do" and two of the first sentence. It is made of neither.
        [
            "- Read one page aloud\n- Buy bread and milk\n- to do\n- Call the bank today\n",
            "- Clean every window in our house\n- Buy bread and milk\n\
             - Bring that page aloud to them at noon, not later\n- Call the bank today\n",
        ],
        [
            "## Did it rain?\n\n- yes\n",
            "yes\n\nyes\n\n## Did it rain?\n\n- it rained all day long\n",
        ],
    ] {
        // And the same backwards.
        for [was, now] in [[was, now], [now, was]] {
            let (base, first) = (page(was, end), page(was, other));
            let (second, both) = (page(now, end), page(now, other));
            joins(&base, &first, &second, &both);
            joins(&base, &second, &first, &both);
        }
    }
}

/// One sorts the list and the other ticks it. A place or two at the list are fine. But what was
/// changed elsewhere has nothing to do with it.
#[test]
fn a_list_that_is_sorted_here_and_ticked_there_keeps_the_rest_joined() {
    let page = |day: &str, list: &str, costs: &str| {
        format!(
            "# Week\n\nWe go on {day}, all of us.\n\n## Shopping\n\n{list}\n\
             ## Costs\n\nAbout {costs} for the week.\n"
        )
    };
    let base = "- [ ] Milk\n- [x] Bread\n- [ ] Eggs\n- [x] Apples\n- [ ] Cheese\n";
    let ticked = "- [x] Milk\n- [ ] Eggs\n- [ ] Cheese\n";
    let sorted = "- [x] Apples\n- [x] Bread\n- [ ] Cheese\n- [ ] Eggs\n- [ ] Milk\n- [ ] Tea\n";
    let only_milk = base.replacen("[ ]", "[x]", 1);
    let around = "- [ ] Cheese\n- [x] Apples\n- [ ] Eggs\n- [x] Bread\n- [ ] Milk\n";
    for [first, second] in [[ticked, sorted], [&only_milk, around], [&only_milk, sorted]] {
        let base = page("Saturday", base, "80");
        let (here, there) = (page("Saturday", first, "80"), page("Sunday", second, "95"));
        for joined in [join(&base, &here, &there), join(&base, &there, &here)] {
            assert!(
                joined.text.contains("We go on Sunday, all of us."),
                "{joined:?}"
            );
            assert!(joined.text.contains("About 95 for the week."), "{joined:?}");
            assert!(joined.places.len() <= 3, "{joined:?}");
            let named = joined
                .places
                .iter()
                .filter_map(|place| place.second.as_deref());
            let all = named.fold(joined.text.clone(), |all, words| all + words);
            for name in ["Milk", "Eggs", "Cheese"] {
                assert!(all.contains(name), "{name}: {joined:?}");
            }
            // Nobody ticked these.
            for name in ["Eggs", "Cheese", "Tea"] {
                assert!(!joined.text.contains(&format!("[x] {name}")), "{joined:?}");
            }
        }
    }
}

/// The same lines, each once, in another order: somebody sorted them, and each is itself.
#[test]
fn a_line_of_a_sorted_list_is_itself() {
    let page = |list: &str| format!("# Shopping\n\n{list}\nThe end.\n");
    joins(
        &page("- [ ] Apples\n- [ ] Cheese\n- [ ] Salt\n- [ ] Milk\n"),
        &page("- [x] Apples\n- [ ] Cheese\n- [x] Salt\n- [ ] Milk\n"),
        &page("- [ ] Milk\n- [ ] Salt\n- [ ] Cheese\n- [ ] Apples\n"),
        &page("- [ ] Milk\n- [x] Salt\n- [ ] Cheese\n- [x] Apples\n"),
    );
    // Two boxes are enough.
    joins(
        &page("- [ ] Tea\n- [ ] Milk\n"),
        &page("- [x] Tea\n- [ ] Milk\n"),
        &page("- [ ] Milk\n- [ ] Tea\n"),
        &page("- [ ] Milk\n- [x] Tea\n"),
    );
    // Only Salt was moved, so the first one plainly wrote Milk anew.
    joins(
        &page("- Milk\n- Tea\n- Rice\n- Salt\n"),
        &page("- Oil\n- Tea\n- Rice\n- Salt\n"),
        &page("- Salt\n- Milk\n- Tea\n- Rice\n"),
        &page("- Salt\n- Oil\n- Tea\n- Rice\n"),
    );
    // Two rows changed places, or both were written anew. The one between them is no question.
    let table = |rows: [&str; 3]| {
        let rows = rows.map(|row| format!("| {row} | - |\n"));
        page(&format!("| a | b |\n|---|---|\n{}", rows.concat()))
    };
    joins(
        &table(["done", "to do", "dropped"]),
        &table(["done", "yes", "dropped"]),
        &table(["dropped", "to do", "done"]),
        &table(["dropped", "yes", "done"]),
    );
    // Turned around, and one of them written anew: which one counts as moved is chance, so it asks.
    let (list, turned) = (
        page("- Salt\n- Milk\n- Tea\n- Rice\n"),
        page("- Rice\n- Tea\n- Milk\n- Salt\n"),
    );
    for word in ["Salt", "Milk", "Tea", "Rice"] {
        let anew = list.replace(word, "Oil");
        assert_eq!(join(&list, &anew, &turned).places.len(), 1, "{word}");
        assert_eq!(join(&list, &turned, &anew).places.len(), 1, "{word}");
    }
    // Some of it also stands somewhere else.
    let twice = |list: &str| {
        format!(
            "{}\n## Later\n\n- [ ] Milk\n- [ ] Soap\n- [ ] Salt\n",
            page(list)
        )
    };
    joins(
        &twice("- [ ] Milk\n- [ ] Tea\n- [ ] Salt\n"),
        &twice("- [x] Milk\n- [ ] Tea\n- [x] Salt\n"),
        &twice("- [ ] Salt\n- [ ] Tea\n- [ ] Milk\n"),
        &twice("- [x] Salt\n- [ ] Tea\n- [x] Milk\n"),
    );
    // Two boxes with the same words aren't told apart by their ticks. So nobody sorted these: the
    // first one took a tick off and set one, and the second one set the same.
    proposed_then_asked(
        &page("- [x] open\n- [ ] open\n"),
        &page("- [ ] open\n- [x] open\n"),
        &page("- [x] open\n- [x] open\n"),
        &page("- [ ] open\n- [x] open\n"),
    );
}

/// Both cut a point in the same way, and the second one wrote something between the halves.
#[test]
fn a_point_that_both_cut_doesnt_give_up_the_page() {
    let page = |day: &str, middle: &str, costs: &str| {
        format!(
            "# Week\n\nWe go on {day}, all of us.\n\n- a point with words\n{middle}  \
             that go on here\n\n## Costs\n\nAbout {costs} for the week.\n"
        )
    };
    let base = page("Saturday", "", "80");
    let cut = page("Saturday", "\n", "80");
    let more = page("Sunday", "\nsomething new\n\n", "95");
    let windows = |text: &str| text.replace('\n', "\r\n");
    let joined = join(&windows(&base), &windows(&cut), &windows(&more));
    for words in joined
        .places
        .iter()
        .filter_map(|place| place.second.as_ref())
    {
        assert!(!words.replace("\r\n", "").contains('\n'), "{words:?}");
    }
    for joined in [join(&base, &cut, &more), join(&base, &more, &cut)] {
        assert!(
            joined.text.contains("We go on Sunday, all of us."),
            "{joined:?}"
        );
        assert!(joined.text.contains("About 95 for the week."), "{joined:?}");
        let named = joined
            .places
            .iter()
            .filter_map(|place| place.second.as_deref());
        let named: Vec<_> = named.collect();
        let is_there = |words: &str| {
            joined.text.contains(words) || named.iter().any(|place| place.contains(words))
        };
        assert!(
            is_there("something new") && is_there("that go on here"),
            "{joined:?}"
        );
    }
}

/// "Buy milk" got longer in both, and in one of them something new stands in front of it. The place
/// is about the milk.
#[test]
fn a_short_point_that_got_long_is_still_the_same() {
    let base = "- Buy milk\n- Call the bank about the card\n";
    let first = base.replace("milk", "milk today");
    let long = "- Buy milk, but only the one with the blue cap, from the shop at the corner";
    let second = base.replace("- Buy milk", &format!("- Eggs\n{long}"));
    let joined = join(base, &first, &second);
    let [place] = joined.places.as_slice() else {
        panic!("{joined:?}")
    };
    assert_eq!(place.first.as_deref(), Some("- Buy milk today"));
    assert_eq!(place.second.as_deref(), Some(long));
    assert!(joined.text.contains("- Eggs\n"), "{joined:?}");
    // "no" is not the beginning of "nobody".
    let long = "- no, not at all, says somebody from the bank";
    asks(
        [
            "- no\n\nThe end.\n",
            "- maybe\n\nThe end.\n",
            &format!("{long}\n- nobody knows\n\nThe end.\n"),
        ],
        "- maybe\n- nobody knows\n\nThe end.\n",
        [Some("- no"), Some("- maybe"), Some(long)],
    );
}

/// The first one took the section out. All that the second one wrote in it is asked about, also
/// below a heading of its own.
#[test]
fn a_new_heading_in_a_section_that_is_gone_keeps_its_words() {
    let page = |costs: &str| format!("# Week\n\n## Plan\n\nWe go on Saturday.\n\n{costs}");
    let costs = "## Costs\n\nAbout 80 for the week.\n";
    let more = "\nIt was less last week.\n\n### Who pays\n\nWork pays for all of us.\n";
    let joined = join(&page(costs), &page(""), &page(&format!("{costs}{more}")));
    assert_eq!(joined.text, page(""), "{joined:?}");
    let named: Vec<_> = joined
        .places
        .iter()
        .filter_map(|place| place.second.as_deref())
        .collect();
    assert_eq!(
        named,
        [
            "It was less last week.",
            "### Who pays",
            "Work pays for all of us."
        ]
    );
}

/// The second half got as many new words as it had, and the first one changed the paragraph.
#[test]
fn a_half_with_many_new_words_is_still_a_half() {
    let base = "The owner decides that alone on Monday.\n";
    let first = "The owner decides that alone on Monday, or somebody does.\n";
    let second = "The owner decides that,\n\nalone on some days.\n";
    let joined = join(base, first, second);
    assert_eq!(joined.text, first);
    assert_eq!(joined.places.len(), 1, "{joined:?}");
}

/// Two boxes say the same. One was ticked, and the other side wrote other words into it.
#[test]
fn one_of_two_equal_boxes_is_reworded_and_ticked() {
    proposed_then_asked(
        "- [ ] Test\n- [ ] Test\n\nThe end.\n",
        "- [x] Test\n- [ ] Test\n\nThe end.\n",
        "- [ ] Try\n- [ ] Test\n\nThe end.\n",
        "- [x] Try\n- [ ] Test\n\nThe end.\n",
    );
}

/// The check says no as long as the train is in, or beside the bus alone. The second one moved the
/// bread from there to another stretch, so that one is a place too, and the bread is there once.
#[test]
fn only_the_stretch_that_cant_be_joined_is_set_aside() {
    let page = |bus: &str, way: &str, day: &str| {
        format!("# Costs\n\n{bus}\n\n# Way\n\n{way}\n\n# Day\n\n{day}\n")
    };
    let (bus, bread) = ("Work pays for the bus.", "Mail brings the bread.");
    let (way, both) = ("Luck knows the way.", format!("{bus}\n\n{bread}"));
    let base = page(&both, way, "We go on Saturday.");
    let first = page(&both, way, "We go on Saturday.\n\nWe meet at nine.");
    let train = "Work pays for the train.";
    let second = page(train, &format!("{way}\n\n{bread}"), "We go on Sunday.");
    let joined = join_if(&base, &first, &second, |_, joined, _| {
        let alone = |place: &Place| place.was.as_deref() == Some(bus);
        let is_wrong = joined.text.contains(train) || joined.places.iter().any(alone);
        is_wrong.then_some(Wrong::OfSecond(1)).into_iter().collect()
    });
    assert_eq!(
        joined.text,
        page(&both, way, "We go on Sunday.\n\nWe meet at nine.")
    );
    let [costs, moved] = joined.places.as_slice() else {
        panic!("{joined:?}")
    };
    assert_eq!(piece(&joined, costs.piece.unwrap()), bus);
    assert_eq!(costs.first.as_ref(), Some(&both));
    assert_eq!(costs.second.as_deref(), Some(train));
    assert_eq!(
        (&moved.piece, &moved.was, &moved.first),
        (&None, &None, &None)
    );
    assert_eq!(moved.second.as_deref(), Some(bread));
}

#[test]
fn a_chain_of_moves_is_set_aside_together() {
    let base = "a\n\n- 0\n- 1\n- 2\n- 3\n- 4\n- 5\n\n# End\n";
    let first = base.replace("a\n", "b\n");
    let second = "a\n\n- 1\n- 0\n- 3\n- 2\n- 5\n- 4\n\n# End\n\nMore.\n";
    // Each even point moved over the odd one after it. Only the first stretch fails.
    let joined = join_if(base, &first, second, |_, joined, _| {
        if joined.text.contains("- 1\n- 0\n") {
            vec![Wrong::OfFirst(0)]
        } else {
            Vec::new()
        }
    });
    assert_eq!(joined.text, format!("{first}\nMore.\n"));
    assert_eq!(joined.places.len(), 4);
    assert_eq!(from_second(&joined), ["More."]);
}

/// If the text is still wrong with one stretch beside it, nothing is joined.
#[test]
fn a_stretch_set_aside_is_looked_at_too() {
    let page = |bus: &str, end: &str| format!("# Costs\n\n{bus}\n\n# Day\n\n{end}\n");
    let base = page("Work pays.", "The end.");
    let first = page("Work pays.", "The end.\n\nMore.");
    let second = page("Mail does it.", "The very end.");
    let joined = join_if(&base, &first, &second, |_, joined, _| {
        let is_wrong = joined.text.contains("Mail") || !joined.places.is_empty();
        is_wrong.then_some(Wrong::OfSecond(1)).into_iter().collect()
    });
    assert_eq!(joined.text, first);
    assert_eq!(joined.places[0].second.as_ref(), Some(&second));
}

/// What the second one moved out of the stretch also has other words now.
#[test]
fn a_moved_and_changed_sentence_keeps_two_stretches_together() {
    let page =
        |bus: &str, way: &str| format!("# Costs\n\n{bus}\n\n# Way\n\n{way}\n\n# Day\n\nThe end.\n");
    let (bread, way) = (
        "Mail brings the bread for all of us.",
        "Luck knows the way.",
    );
    let base = page(&format!("Work pays.\n\n{bread}"), way);
    let first = base.replace("The end.", "The very end.");
    let second = page(
        "Rain does.",
        &format!("{way}\n\n{}", bread.replace("bread", "cheese")),
    );
    let joined = join_if(&base, &first, &second, |_, joined, _| {
        let is_wrong = joined.text.contains("Rain") || joined.text.contains("Work pays.\n\n#");
        let alone = |place: &Place| place.was.as_deref() == Some("Work pays.");
        let is_wrong = is_wrong || joined.places.iter().any(alone);
        is_wrong.then_some(Wrong::OfSecond(1)).into_iter().collect()
    });
    assert_eq!(joined.text, first);
    assert_eq!(joined.places.len(), 2, "{joined:?}");
}

/// A short word that went from one stretch to the other keeps them together too.
#[test]
fn a_short_word_isnt_there_twice_if_a_stretch_is_set_aside() {
    let page = |buy: &str, bring: &str, end: &str| {
        format!("# Buy\n\n{buy}\n\n# Bring\n\n{bring}\n\n# Day\n\n{end}\n")
    };
    let (bread, bus) = ("- Bread for all of us", "- The card for the bus");
    let base = page(&format!("{bread}\n- Milk"), bus, "The end.");
    let first = base.replace("The end.", "The very end.");
    let second = page(
        "- Cheese for all of us",
        &format!("{bus}\n- Milk"),
        "The end.",
    );
    let joined = join_if(&base, &first, &second, |_, joined, _| {
        let is_wrong = joined.text.contains("Cheese")
            || joined
                .places
                .iter()
                .any(|place| place.was.as_deref() == Some(bread));
        is_wrong.then_some(Wrong::OfSecond(1)).into_iter().collect()
    });
    assert_eq!(joined.text, first);
    assert_eq!(joined.places.len(), 2, "{joined:?}");
}

/// Both took the same stretch out, or wrote the same there. That is nothing to ask about.
#[test]
fn a_stretch_that_both_made_the_same_is_no_place() {
    let page = |bus: &str, end: &str| format!("# Costs\n\n{bus}# Day\n\n{end}\n");
    let base = page("Work pays.\n\nMail too.\n\n", "The end.");
    let first = page("", "The end.\n\nMore.");
    let second = page("", "The very end.");
    let is_first_look = std::cell::Cell::new(true);
    let joined = join_if(&base, &first, &second, |_, _, _| {
        let is_wrong = is_first_look.replace(false);
        is_wrong.then_some(Wrong::OfFirst(0)).into_iter().collect()
    });
    assert!(!is_first_look.get());
    assert_eq!(joined.text, page("", "The very end.\n\nMore."));
    assert_eq!(joined.places, []);
}

/// The same at the top of a page with Windows line ends.
#[test]
fn a_stretch_at_the_top_is_set_aside_too() {
    let page = |top: &str, end: &str| format!("{top}\r\n\r\n# Day\r\n\r\n{end}\r\n");
    let base = page("One.\r\n\r\nTwo.", "The end.");
    let first = page("One.\r\n\r\nTwo.", "The end.\r\n\r\nMore.");
    let second = page("Three.\r\n\r\nFour.", "The very end.").replace("\r\n", "\n");
    let joined = join_if(&base, &first, &second, |_, joined, _| {
        let alone = |place: &Place| place.was.as_deref() == Some("One.");
        let is_wrong = joined.text.contains("Three") || joined.places.iter().any(alone);
        is_wrong.then_some(Wrong::OfSecond(0)).into_iter().collect()
    });
    let text = page("One.\r\n\r\nTwo.", "The very end.\r\n\r\nMore.");
    assert_eq!(joined.text, text);
    assert_eq!(joined.places[0].piece, Some(0));
    assert_eq!(joined.places[0].second.as_deref(), Some("Three.\n\nFour."));
}

/// Both ticked it, and one of them also moved it to the top.
#[test]
fn a_move_counts_though_both_changed_the_same() {
    let base = "- [ ] close the windows\n- [ ] lock the front door\n- [ ] ask them about it\n";
    let ticked = base.replace("[ ] ask", "[x] ask");
    let moved = "- [x] ask them about it\n- [ ] close the windows\n- [ ] lock the front door\n";
    joins(base, &ticked, moved, moved);
    joins(base, moved, &ticked, moved);
}

/// An open box "no" at another spot isn't the one that was there, if there is another "no".
#[test]
fn a_short_box_isnt_known_by_its_tick() {
    let page = |top: &str, end: &str| {
        let kept = "- [ ] open\n- [ ] ask everybody about it\n- [ ] done\n";
        format!("{top}{kept}{end}- [ ] write it all down\n")
    };
    let base = page("", "- [ ] no\n");
    let first = page("- [x] no\n- [ ] no\n", "");
    let second = page("", "- [x] no\n- [ ] to do\n");
    let joined = join(&base, &first, &second);
    assert!(!joined.places.is_empty(), "{joined:?}");
}

/// "milk" that is gone here and there can be the same one, or the one and a new one.
#[test]
fn short_words_at_another_spot_are_asked_about() {
    let list = "- milk\n- bread\n- eggs\n";
    let moved = "- bread\n- eggs\n- milk\n";
    let other = "- oil\n- bread\n- eggs\n";
    let [was, oil] = ["- milk", "- oil"].map(Some);
    asks([list, moved, other], moved, [was, was, oil]);
    asks([list, other, moved], other, [was, oil, was]);
}

#[test]
fn who_changed_the_first_number_of_a_list() {
    let (base, three, five) = ("1. one\n", "3. one\n", "5. one\n");
    assert_eq!(joins(base, base, five, five).second, [0]);
    assert!(joins(base, five, base, five).second.is_empty());
    assert!(joins(base, five, five, five).second.is_empty());
    let both = asks(
        [base, three, five],
        three,
        [Some("1. one"), Some("3. one"), Some("5. one")],
    );
    assert_eq!(both.places[0].piece, Some(0));
    assert!(both.second.is_empty());
}

#[test]
fn only_the_first_point_gets_credit_for_a_new_start() {
    let base = "1. one\n2. two\n\nEnd.\n";
    let five = "5. one\n6. two\n\nEnd.\n";
    let other = "1. one\n2. two\n\nMore.\n";
    let both = "5. one\n6. two\n\nMore.\n";
    assert_eq!(from_second(&joins(base, other, five, both)), ["5. one"]);
    assert_eq!(from_second(&joins(base, five, other, both)), ["More."]);
    let above = "1. new\n2. one\n3. two\n\nEnd.\n";
    assert_eq!(from_second(&joins(base, base, above, above)), ["1. new"]);
    assert!(joins(above, above, base, base).second.is_empty());
}

/// The number of a point is no word of it. But if only the second one changed it, it counts.
#[test]
fn another_number_is_kept() {
    let page = |a: u8, b: u8, end: &str| {
        format!("{a}. Close the windows here.\n{b}. Lock the front door.\n\n{end}\n")
    };
    let (end, other) = ("The end of it all.", "The end of it all, for now.");
    joins(
        &page(1, 2, end),
        &page(1, 2, other),
        &page(3, 4, end),
        &page(3, 4, other),
    );
    joins(
        &page(1, 2, end),
        &page(3, 4, end),
        &page(1, 2, other),
        &page(3, 4, other),
    );
}

/// The first number of a list says where it begins. The others only count, and Markdown does that
/// by itself.
#[test]
fn where_a_list_begins_is_a_change() {
    let page = |list: &str| format!("Do this:\n\n{list}\nThe end.\n");
    let base = "1. Close the windows here.\n2. Lock the front door.\n3. Put out the lights.\n";
    let five = "5. Close the windows here.\n6. Lock the front door.\n7. Put out the lights.\n";
    let only_first = base.replace("1. ", "5. ");
    for (first, second, right) in [
        // The first one wrote other words into the point that it begins with.
        (
            base.replace("here", "there"),
            five,
            five.replace("here", "there"),
        ),
        (
            base.replace("here", "there"),
            &only_first,
            only_first.replace("here", "there"),
        ),
        // It took that point out, with and without counting anew.
        (
            "1. Lock the front door.\n2. Put out the lights.\n".to_owned(),
            five,
            "5. Lock the front door.\n7. Put out the lights.\n".to_owned(),
        ),
        (
            base[27..].to_owned(),
            &only_first,
            "5. Lock the front door.\n3. Put out the lights.\n".to_owned(),
        ),
        // It put something new in front.
        (
            format!("1. Take the key.\n{base}"),
            &only_first,
            format!("5. Take the key.\n{only_first}"),
        ),
        // It took the second point out.
        (
            base.replace("2. Lock the front door.\n", ""),
            five,
            five.replace("6. Lock the front door.\n", ""),
        ),
    ] {
        let begins = |text: &str| -> Vec<String> {
            let lines = text
                .lines()
                .filter(|line| line.starts_with(|c: char| c.is_ascii_digit()));
            // The number of the first one, and the words of all.
            let mut lines: Vec<String> = lines.map(str::to_owned).collect();
            for line in lines.iter_mut().skip(1) {
                *line = line[3..].to_owned();
            }
            lines
        };
        for (here, there) in [(first.as_str(), second), (second, first.as_str())] {
            let joined = join(&page(base), &page(here), &page(there));
            assert_eq!(begins(&joined.text), begins(&right), "{here:?} {there:?}");
            assert_eq!(joined.places, [], "{here:?} {there:?}");
        }
    }
}

#[test]
fn two_other_beginnings_of_a_list_are_a_place() {
    let base = "1. Close the windows here.\n2. Lock the front door.\n\nThe end.\n";
    let (three, five) = (base.replace("1. ", "3. "), base.replace("1. ", "5. "));
    let [was, first, second] =
        ["1.", "3.", "5."].map(|number| format!("{number} Close the windows here."));
    asks(
        [base, &three, &five],
        &three,
        [Some(&was), Some(&first), Some(&second)],
    );
    // Both the same.
    joins(
        base,
        &three,
        &three.replace("The end", "The very end"),
        &three.replace("The end", "The very end"),
    );
    // Both wrote its words anew too. Then it is one place, and both numbers can be seen there.
    let (shut, bolt) = (
        three.replace("Close", "Shut"),
        five.replace("Close", "Bolt"),
    );
    assert_eq!(join(base, &shut, &bolt).places.len(), 1);
    // Only the second one wrote its words anew. The text has the first one's words all the same.
    let bolted = "5. Bolt the windows here.";
    let joined = asks(
        [base, &three, &five.replace("Close", "Bolt")],
        &three,
        [Some(&was), Some(&first), Some(bolted)],
    );
    assert_eq!(from_second(&joined), [""; 0]);
    // Only the first one did.
    let shut = "3. Shut the windows here.";
    asks(
        [base, &three.replace("Close", "Shut"), &five],
        &three.replace("Close", "Shut"),
        [Some(&was), Some(shut), Some(&second)],
    );
    // One put a point in above. It stays as it is, and the place is about the first one of both.
    let above = format!(
        "8. Go to the station.\n{}",
        base.replace("1. Close", "9. Close")
    );
    let nine = "9. Close the windows here.";
    let text = above.replace("9. Close", "3. Close");
    asks(
        [base, &three, &above],
        &text,
        [Some(&was), Some(&first), Some(nine)],
    );
    asks(
        [base, &above, &three],
        &above,
        [Some(&was), Some(nine), Some(&first)],
    );
    // The other one gave it the number that it has there anyway.
    let nine = base.replace("1. Close", "9. Close");
    joins(base, &nine, &above, &above);
    joins(base, &above, &nine, &above);
    // The first one's number stands at a point that is gone. So the next one gets it.
    let list = "1. Close the windows here.\n2. Lock the front door.\n3. Put out the lights.\n";
    let from_five = list.replace("1. ", "5. ");
    let from_nine = "9. Lock the front door.\n10. Put out the lights.\n";
    let joined = join(list, &from_five, from_nine);
    assert_eq!(joined.places.len(), 1, "{joined:?}");
    assert!(
        joined.text.starts_with("5. Lock the front door."),
        "{joined:?}"
    );
    // The point that one of them begins with was taken out. Both gave the next one the same number.
    let list = "3. Close the windows here.\n4. Lock the front door.\n5. Put out the lights.\n";
    let from_one = "1. Close the windows here.\n2. Lock the front door.\n3. Put out the lights.\n";
    let from_two = "2. Lock the front door, and the other one.\n3. Put out the lights.\n";
    joins(list, from_one, from_two, from_two);
    joins(list, from_two, from_one, from_two);
    // The first point goes on below it. With a wider number, that would have to stand further in.
    let base = "9. Close the windows here.\n10. Lock the front door.\n";
    let first = base.replace("here.\n", "there.\n\n   All of them.\n");
    let joined = join(base, &first, &base.replace("9. ", "12. "));
    assert_eq!(
        (joined.text.as_str(), joined.places.len()),
        (first.as_str(), 1)
    );
    // Points were taken out at the top, and nobody said where the list begins.
    let list = "1. Close the windows here.\n2. Lock the front door.\n\nThe end.\n";
    let (from_two, end) = (&list[27..], list.replace("The end", "The very end"));
    joins(
        list,
        from_two,
        &end,
        &from_two.replace("The end", "The very end"),
    );
    // Each took points out at the top, and nobody said where the list begins.
    let list = "1. Close the windows here.\n2. Lock the front door.\n3. Put out the lights.\n4. Go home at last.\n";
    let (from_two, from_three) = (&list[27..], &list[51..]);
    let joined = join(list, from_two, from_three);
    assert_eq!(
        (joined.text.as_str(), joined.places.as_slice()),
        (from_three, [].as_slice())
    );
}

/// The second list on a page: behind a paragraph, or with another mark.
#[test]
fn each_list_begins_by_itself() {
    let top = "1. Close the windows here.\n2. Lock the front door.\n";
    for between in ["\nAnd then this:\n\n", ""] {
        let page = |list: &str| format!("{top}{between}{list}");
        let list = "1) Go to the station.\n2) Take the first train.\n";
        let (anew, five) = (list.replace("Go", "Walk"), list.replace("1)", "5)"));
        let both = anew.replace("1)", "5)");
        let joined = joins(&page(list), &page(&anew), &page(&five), &page(&both));
        assert_eq!(from_second(&joined), ["5) Walk to the station."]);
        joins(&page(list), &page(&five), &page(&anew), &page(&both));
        // The same marks, with words between the lists.
        if !between.is_empty() {
            let dots = |list: &str| page(&list.replace(')', "."));
            joins(&dots(list), &dots(&anew), &dots(&five), &dots(&both));
        }
    }
}

/// One puts a paragraph into the middle of a list, and the other lets the list begin at five. That
/// is said about the top of it, and not about what goes on below the paragraph.
#[test]
fn half_a_list_doesnt_begin_like_the_whole() {
    let base = "1. Close the windows here.\n2. Lock the front door.\n3. Put out the lights.\n";
    let five = "5. Close the windows here.\n6. Lock the front door.\n7. Put out the lights.\n";
    let cut = |list: &str, new: &str| {
        let at = list.len() - "3. Put out the lights.\n".len();
        format!("{}\nMuch later:\n\n{new}{}", &list[..at], &list[at..])
    };
    let both = cut(five, "");
    joins(base, five, &cut(base, ""), &both);
    joins(base, &cut(base, ""), five, &both);
    // The first point below the paragraph is written anew too, with the number that it had.
    let anew = |list: &str| list.replace("Put out", "Blow out");
    joins(base, five, &anew(&cut(base, "")), &anew(&both));
    joins(base, &anew(&cut(base, "")), five, &anew(&both));
    // Below the paragraph, it goes on with a point that only one of them has.
    let new = "3. Go to the station.\n";
    let gone = |list: &str| list.replace("3. Put out the lights.\n", "4. Put out the lights.\n");
    let joined = joins(base, five, &gone(&cut(base, new)), &cut(five, new));
    assert_eq!(from_second(&joined).len(), 2);
    joins(
        base,
        &gone(&cut(base, new)),
        five,
        &cut(five, new).replace("7. Put", "4. Put"),
    );
    // The paragraph stands where the first point was, and the other put one in below that.
    let page = |list: &str| format!("# Evening\n\n{list}");
    let went = "Much later:\n\n4. Lock the front door.\n5. Put out the lights.\n";
    let come = base.replace("2. Lock", "2. Go to the station.\n2. Lock");
    let both = went.replace("4. Lock", "4. Go to the station.\n4. Lock");
    joins(&page(base), &page(&come), &page(went), &page(&both));
    // Both have a paragraph, and between them stands the point with which one's lower half begins.
    let base = "1. Close the windows here.\n2. Water the plants.\n3. Lock the front door.\n4. Put out the lights.\n";
    let first = "5. Close the windows here.\n\nMuch later:\n\n6. Lock the front door.\n7. Put out the lights.\n";
    let second = "1. Close the windows here.\n2. Water the plants.\n3. Go to the station.\n3. Lock the front door.\n\nAt night:\n\n4. Put out the lights.\n";
    let both = "5. Close the windows here.\n\nMuch later:\n\n3. Go to the station.\n6. Lock the front door.\n\nAt night:\n\n7. Put out the lights.\n";
    joins(base, first, second, both);
    // Both let it begin elsewhere, below a paragraph that stands where a point was.
    let points = |points: &[(&str, &str)]| -> String {
        let point = |(number, words): &(&str, &str)| {
            let blanks = " ".repeat(number.len() + 2);
            format!("{number}. {words}\n\n{blanks}more\n")
        };
        points.iter().map(point).collect()
    };
    let [close, lock, lights, home, sleep] = [
        "Close windows",
        "Lock doors",
        "Put out all the lights",
        "Go home by the last train",
        "Sleep until nine",
    ];
    let rest = [("2", lock), ("3", lights), ("4", home), ("5", sleep)];
    let base = points(&[("1", close)]) + &points(&rest);
    let first = format!(
        "\nMuch later:\n\n{}{}",
        points(&[("8", close)]),
        points(&rest)
    );
    let second = points(&[("10", close), ("11", home), ("12", sleep)]);
    let second = format!("\nMuch later:\n\n{second}");
    let joined = join(&page(&base), &page(&first), &page(&second));
    assert!(!joined.places.is_empty(), "{joined:?}");
    // With a number that is less wide, both moved the same words to the left. The first point went.
    let base =
        "9. Close the windows here.\n10. Lock the front door.\n\n    Both of them.\n11. Go home.\n";
    let went = "9. Lock the front door.\n\n   Both of them.\n10. Go home.\n";
    let from_eight = "8. Lock the front door.\n\n   Both of them.\n9. Go home.\n";
    let cut = format!("7. Close the windows here.\n\nMuch later:\n\n{from_eight}");
    let both = format!("Much later:\n\n{}", from_eight.replace("9. Go", "10. Go"));
    joins(&page(base), &page(went), &page(&cut), &page(&both));
}

/// The first one lets the list begin at 7 and splits it; the second puts a paragraph above it
/// and takes out the second point. The first point keeps 7 and stays above the first one's split.
#[test]
fn a_list_keeps_its_start_when_the_other_adds_a_paragraph_above_it() {
    let base =
        "## The list\r\r0. w1w\r\r   more\r1. w2w w3w w4w\r\r   more\r\r## The end\r\rThe end.\r";
    let first = "## The list\r\r7. w1w\r\r   more\r\rMuch later:\r\r8. w2w w3w w4w\r\r   more\r\r## The end\r\rThe end.\r";
    let second =
        "## The list\r\r\rMuch later:\r\r0. w1w\r\r   more\r\r## The end\r\rThe very end.\r";
    let right = "## The list\r\r\rMuch later:\r\r7. w1w\r\r   more\r\rMuch later:\r\r## The end\r\rThe very end.\r";
    let joined = joins(base, first, second, right);
    assert_eq!(from_second(&joined), ["Much later:", "The very end."]);
    // Also when the taken-out point is just as short, with or without a second paragraph,
    // and with bullets instead of numbers.
    let short_base = base.replace("w2w w3w w4w", "w2w");
    let short_first = first.replace("w2w w3w w4w", "w2w");
    let joined = joins(&short_base, &short_first, second, right);
    assert_eq!(from_second(&joined), ["Much later:", "The very end."]);
    let plain = |text: &str| text.replace("\r\r   more", "");
    let joined = joins(
        &plain(&short_base),
        &plain(&short_first),
        &plain(second),
        &plain(right),
    );
    assert_eq!(from_second(&joined), ["Much later:", "The very end."]);
    let bullets = |text: &str| {
        text.replace("0. ", "- ")
            .replace("1. ", "- ")
            .replace("7. ", "- ")
            .replace("8. ", "- ")
            .replace("   more", "  more")
    };
    let joined = joins(
        &bullets(&short_base),
        &bullets(&short_first),
        &bullets(second),
        &bullets(right),
    );
    assert_eq!(from_second(&joined), ["Much later:", "The very end."]);
}

/// Old Macs ended a line with a return alone.
#[test]
fn a_page_with_returns_alone_keeps_them() {
    let base = "# A page\n\n- one of them\n- two of them\n\nThe end.\n";
    let first = base.replace("one of", "each of").replace('\n', "\r");
    let second = base.replace("The end.", "The end.\n\nMore.\n\n> Quoted.\n> Again.");
    let text = second.replace("one of", "each of").replace('\n', "\r");
    joins(&base.replace('\n', "\r"), &first, &second, &text);
    assert_eq!(property_name("tags\r  - a: b"), "tags");
    joins(
        &base.replace('\n', "\r"),
        &base.replace('\n', "\r"),
        &second,
        &second.replace('\n', "\r"),
    );
}

/// Nothing could be joined. The place is about the first piece that says something.
#[test]
fn a_whole_page_as_a_place_names_no_blank_lines() {
    let no = |_: [&Side; 3], _: &Joined, _: &Side| vec![Wrong::There(0)];
    let (base, second) = ("a\n\nb\n", "a\n\nb 2\n");
    for (first, piece) in [
        ("a 1\n\nb\n", Some(0)),
        ("\n\na 1\n\nb\n", Some(1)),
        ("\n\n", None),
        ("", None),
    ] {
        let joined = join_if(base, first, second, no);
        assert_eq!(joined.text, first);
        assert_eq!(joined.places[0].piece, piece, "{first:?}");
    }
}

/// "[x] not now" and "3. not now" are two words, and not three.
#[test]
fn a_tick_and_a_number_are_no_words() {
    for (mark, one, two) in [("- [x]", "- [ ]", "- [ ]"), ("3.", "1.", "2.")] {
        let rest = format!("{one} close the windows\n{two} lock the front door\n");
        let base = format!("{rest}{mark} not now\n");
        let moved = format!("{mark} not now\n{rest}");
        let reworded = base.replace("not now", "ask them");
        let joined = join(&base, &moved, &reworded);
        assert_eq!(joined.places.len(), 1, "{joined:?}");
    }
    // A point's number is no shared word either, so two-word points across a paragraph stay apart.
    let keep = "Close the windows and lock the front door.\n";
    let base = format!("1. not now\n\n{keep}\nThe end.\n");
    let first = format!("1. ask them\n\n{keep}\nThe end.\n");
    let second = format!("{keep}\n1. not soon\n\nThe end.\n");
    let joined = asks(
        [&base, &first, &second],
        &format!("1. ask them\n\n{keep}\n1. not soon\n\nThe end.\n"),
        [Some("1. not now"), Some("1. ask them"), None],
    );
    assert_eq!(from_second(&joined), ["1. not soon"]);
}

#[test]
fn a_piece_that_was_moved_and_changed_is_in_once() {
    let base = "- one two three\n- b\n- c\n- d\n";
    let moved = "- b\n- c\n- d\n- one two three four\n";
    joins(
        base,
        moved,
        "- one two three\n- b 2\n- c\n- d\n",
        "- b 2\n- c\n- d\n- one two three four\n",
    );
    joins(
        base,
        "- one two three\n- b 2\n- c\n- d\n",
        moved,
        "- b 2\n- c\n- d\n- one two three four\n",
    );
    asks(
        [base, "- one two three five\n- b\n- c\n- d\n", moved],
        "- one two three five\n- b\n- c\n- d\n",
        [
            Some("- one two three"),
            Some("- one two three five"),
            Some("- one two three four"),
        ],
    );
}

#[test]
fn a_piece_that_both_moved_is_in_once() {
    let base = "one\n\ntwo\n\nthree\n\nfour\n\nfive\n";
    joins(
        base,
        "two\n\nthree\n\none\n\nfour\n\nfive\n",
        "two\n\nthree\n\nfour\n\nfive\n\none\n",
        "two\n\nthree\n\none\n\nfour\n\nfive\n",
    );
    // Moved here, taken out there: the same words, so nobody has to be asked.
    let [one, two, three] = ["One of us asks.", "Nobody waits long.", "That is all here."];
    let page = |parts: &[&str]| parts.join("\n\n") + "\n";
    let base = page(&[one, two, three]);
    let (moved, without) = (page(&[two, three, one]), page(&[two, three]));
    joins(&base, &moved, &without, &without);
    joins(&base, &without, &moved, &without);
}

#[test]
fn a_short_box_unticked_at_two_different_spots_is_a_question() {
    let base = "- [ ] no\n- [x] to do\n- [x] open\n";
    let a = "- [ ] no\n- [ ] open\n- [x] to do\n";
    let b = "- [ ] open\n- [ ] no\n- [x] to do\n";
    for (first, second) in [(a, b), (b, a)] {
        let joined = join(base, first, second);
        assert!(!joined.places.is_empty(), "{joined:?}");
        assert_eq!(joined.text.matches("open").count(), 1, "{joined:?}");
    }
}

#[test]
fn a_new_point_above_and_one_less_below_dont_take_a_tick() {
    let base = "- [ ] first box\n- [ ] box four\n- point five\n";
    let ticked = "- [ ] first box\n- [x] box four\n- point five\n";
    let changed = "- new\n- [x] first box\n- [ ] box four seen\n";
    let both = "- new\n- [x] first box\n- [x] box four seen\n";
    proposed_then_asked(base, changed, ticked, both);
    proposed_then_asked(base, ticked, changed, both);
}

#[test]
fn a_new_point_doesnt_take_the_place_of_a_box() {
    let base = "- [ ] one\n- two\n";
    let ticked = "- [x] one\n- two\n";
    let changed = "- new\n- [ ] one\n";
    let both = "- new\n- [x] one\n";
    joins(base, changed, ticked, both);
    joins(base, ticked, changed, both);
}

#[test]
fn a_box_can_be_the_only_one_with_its_words_together() {
    let rest = "- [ ] red door\n- [ ] blue box\n";
    let base = format!("- [ ] red box\n- gone\n{rest}");
    let ticked = base.replace("[ ] red box", "[x] red box");
    let changed = format!("- new\n- [ ] red box\n{rest}");
    let both = changed.replace("[ ] red box", "[x] red box");
    joins(&base, &ticked, &changed, &both);
    joins(&base, &changed, &ticked, &both);
}

/// The two words of the old box went to different boxes. Neither is a new
/// point to put beside the old one when the tick is in question.
#[test]
fn the_words_of_a_box_point_to_two_others() {
    let base = "- [x] red box\n- [x] one\n";
    let unticked = "- [ ] red box\n";
    let changed = "- [x] one\n- [ ] blue box\n- [x] red door\n";
    for (first, second) in [(unticked, changed), (changed, unticked)] {
        let joined = join(base, first, second);
        assert_eq!(joined.text.matches("red").count(), 1, "{joined:?}");
        assert_eq!(joined.text.matches("box").count(), 1, "{joined:?}");
        assert!(!joined.places.is_empty(), "{joined:?}");
    }
}

#[test]
fn two_unrelated_boxes_cant_both_be_the_old_one() {
    let (base, ticked, other) = ("- [ ] one\n", "- [x] one\n", "- [ ] two\n- [ ] three\n");
    for (first, second) in [(ticked, other), (other, ticked)] {
        let joined = join(base, first, second);
        assert!(!joined.places.is_empty(), "{joined:?}");
        assert!(
            !joined.text.contains("[x] two") && !joined.text.contains("[x] three"),
            "{joined:?}"
        );
    }
}

#[test]
fn many_boxes_can_all_be_ticked_and_reworded_in_order() {
    let base: String = (0..257).map(|n| format!("- [ ] box {n}\n")).collect();
    let ticked = base.replace("[ ]", "[x]");
    let changed = base.replace('\n', " seen\n");
    let both = ticked.replace('\n', " seen\n");
    proposed_then_asked(&base, &ticked, &changed, &both);
    proposed_then_asked(&base, &changed, &ticked, &both);
}

#[test]
fn a_tick_isnt_for_an_unrelated_box() {
    let base = "- [x] one\n- [x] two\n";
    let unticked = "- [x] one\n- [ ] two\n";
    let other = "- [x] three\n";
    for (first, second) in [(unticked, other), (other, unticked)] {
        let joined = join(base, first, second);
        assert!(!joined.text.contains("[ ] three"), "{joined:?}");
        assert!(
            joined.places.iter().any(|place| {
                [&place.first, &place.second]
                    .into_iter()
                    .flatten()
                    .any(|text| text.lines().any(|line| line == "- [ ] two"))
            }),
            "{joined:?}"
        );
    }
}

#[test]
fn two_different_boxes_for_the_same_plain_point_are_a_question() {
    let (base, a, b) = ("- one", "- [x] one", "- [ ] one");
    for (first, second) in [(a, b), (b, a)] {
        asks(
            [base, first, second],
            first,
            [Some(base), Some(first), Some(second)],
        );
    }
}

#[test]
fn a_paragraph_below_a_rewritten_heading_isnt_the_heading() {
    let (base, short, long) = ("# Page", "# Our page", "# The other changes to this page");
    let more = format!("{long}\n\nPasted");
    asks(
        [base, &more, short],
        &more,
        [Some(base), Some(long), Some(short)],
    );
    asks(
        [base, short, &more],
        "# Our page\n\nPasted",
        [Some(base), Some(short), Some(long)],
    );
}

#[test]
fn two_new_paragraphs_below_a_rewritten_heading_both_stay() {
    let (base, a, b) = ("# Old page", "# Our new page", "# A much longer new page");
    let more = "\n\nPasted words.\n\nNew words.";
    let second = format!("{b}{more}");
    asks(
        [base, a, &second],
        &format!("{a}{more}"),
        [Some(base), Some(a), Some(b)],
    );
    asks([base, &second, a], &second, [Some(base), Some(b), Some(a)]);
}

#[test]
fn one_ticks_while_the_other_rewords() {
    let (base, ticked, reworded) = ("- [ ] one two\n", "- [x] one two\n", "- [ ] one 2\n");
    let text = "- [x] one 2\n";
    let joined = joins(base, ticked, reworded, text);
    assert_eq!(joined.second, [0]);
    let joined = joins(base, reworded, ticked, text);
    assert_eq!(joined.second, [0]);
    // The same with a whole sentence in the box.
    let long = "- [ ] ask everybody who was there about the door\n";
    let (ticked, reworded) = (long.replace("[ ]", "[x]"), long.replace("door", "window"));
    let text = ticked.replace("door", "window");
    joins(long, &ticked, &reworded, &text);
    joins(long, &reworded, &ticked, &text);
    // Both changed the words. The draft gave the first label a tick
    // nobody gave it. Show each writer's own words and tick together.
    let draft = super::join::proposal(base, "- [ ] one 1\n", "- [x] one 2\n");
    assert_eq!(draft.text, "- [x] one 1\n");
    asks(
        [base, "- [ ] one 1\n", "- [x] one 2\n"],
        "- [ ] one 1\n",
        [
            Some("- [ ] one two"),
            Some("- [ ] one 1"),
            Some("- [x] one 2"),
        ],
    );
    // Taken off again.
    proposed_then_asked(
        "- [x] one two\n",
        "- [x] one 2\n",
        "- [ ] one two\n",
        "- [ ] one 2\n",
    );
}

#[test]
fn two_rows_of_one_table() {
    let table = "| name | time |\n|------|------|\n| `a \\| b` | 30 |\n| c | 45 |\n| d | 60 |\n";
    joins(
        table,
        &table.replace("30", "31"),
        &table.replace("60", "61"),
        &table.replace("30", "31").replace("60", "61"),
    );
    // One adds a column, and the other changes a row.
    let wider = "| name | time | who |\n|------|------|---|\n| `a \\| b` | 30 | x |\n\
                 | c | 45 | y |\n| d | 60 | z |\n";
    asks(
        [table, &table.replace("45", "46"), wider],
        &wider.replace("| c | 45 | y |", "| c | 46 |"),
        [
            Some("| c | 45 |"),
            Some("| c | 46 |"),
            Some("| c | 45 | y |"),
        ],
    );
}

#[test]
fn two_properties() {
    let base = "---\nstatus: open\ntags:\n  - a\n---\n\nz\n";
    joins(
        base,
        "---\nstatus: closed\ntags:\n  - a\n---\n\nz\n",
        "---\nstatus: open\ntags:\n  - a\n  - b\n---\n\nz\n",
        "---\nstatus: closed\ntags:\n  - a\n  - b\n---\n\nz\n",
    );
    // Both added the same one with another value. It can't be there twice.
    let first = base.replace("tags", "owner: agent-a\ntags");
    let second = base.replace("\n---\n\n", "\nowner: agent-b\n---\n\n");
    asks(
        [base, &first, &second],
        &first,
        [None, Some("owner: agent-a"), Some("owner: agent-b")],
    );
}

#[test]
fn a_rewrite_of_everything_keeps_what_was_added() {
    let base =
        "# Claims\n\nA claim ends after thirty minutes.\n\nAgents ask first.\n\nThat is all.\n";
    let owner = "# Claims\n\nA claim ends after forty minutes.\n\nAgents ask first.\n\n\
                 This is new and mine.\n\nThat is all.\n";
    let agent = "# How work is taken\n\nWhoever takes an issue has it for half an hour.\n\n\
                 Before that they look whether somebody else does.\n\nNothing more to say here.\n";
    let joined = join(base, owner, agent);
    assert!(joined.text.contains("This is new and mine."));
    assert!(joined.text.contains("after forty minutes"));
    let of_agent = joined.places.iter().find_map(|place| place.second.clone());
    assert!(of_agent.unwrap().contains("for half an hour"));
    // The other way round, the new one goes into the rewritten page.
    let joined = join(base, agent, owner);
    assert!(joined.text.contains("This is new and mine."));
    assert!(joined.text.contains("for half an hour"));
    let of_owner = joined.places.iter().find_map(|place| place.second.clone());
    assert!(of_owner.unwrap().contains("after forty minutes"));
}

/// Both did the same to one piece. There is nothing to ask about it.
#[test]
fn a_place_never_has_the_same_words_twice() {
    let base = "- one two three four five six\n- b\n";
    let cut = "- one two three\n- four five six\n- b\n";
    let more = format!("{cut}\nmore\n");
    joins(base, cut, &more, &more);
    joins(base, &more, cut, &more);
}

/// With a blank line in front, a row is words. A new line above it then makes one piece of both.
#[test]
fn a_row_or_a_property_inside_of_words_is_still_the_same() {
    let head = "| Name | Says |\n|---|---|\n";
    let (row, new) = ("| Key | wants it soon |", "| Lamp | would rather wait |");
    let base = format!("{head}{row}\n");
    let words = format!("{head}\n{new}\n{row}\n");
    asks(
        [&base, &words, head],
        &words,
        [Some(row), Some(&format!("{new}\n{row}")), None],
    );
    asks(
        [&base, head, &words],
        head,
        [Some(row), None, Some(&format!("{new}\n{row}"))],
    );
    let (property, below) = (
        "owner: whoever asks first",
        "Something that stands below it.",
    );
    let words = format!("{property}\n{below}\n");
    asks(
        [
            &format!("---\n{property}\n---\n\nThe end.\n"),
            &format!("{words}\nThe end.\n"),
            "The end.\n",
        ],
        &format!("{words}\nThe end.\n"),
        [Some(property), Some(words.trim_end()), None],
    );
}

/// Both made one of two. One wrote something in front of it, the other one behind it. So the
/// same words are the second of two here and the first of two there.
#[test]
fn the_same_words_a_little_further_down_are_no_clash() {
    let (one, two) = (
        "Work quiet door has everybody ends price",
        "Mail all yes yes claim there",
    );
    let point = "  - Luck door owner so door has was\n\n## The end\n";
    let base = format!("{one}\n\n{two}\n\n{point}");
    let new = "  - they all so what price before claim read it they all\n";
    joins(
        &base,
        &format!("Rain waits until minutes\n\n{one} {two}\n\n{point}"),
        &format!("{one} {two}\n\n{new}{point}"),
        &format!("Rain waits until minutes\n\n{one} {two}\n\n{new}{point}"),
    );
}

/// The words are the same, so it is what the first one took out, and not something new.
#[test]
fn what_became_another_kind_of_piece_is_still_the_same() {
    let base = "| a |\n|---|\n| 1 |\n| 2 |\n";
    let without = "| a |\n|---|\n| 1 |\n";
    let apart = "| a |\n|---|\n| 1 |\n\n| 2 |\n";
    asks(
        [base, without, apart],
        without,
        [Some("| 2 |"), None, Some("| 2 |")],
    );
    // Without the lines around them, properties are words.
    let base = "---\na: 1\n---\n\nz\n";
    joins(base, "a: 1\n\nz\n", "a: 1\n\nn\n\nz\n", "a: 1\n\nn\n\nz\n");
}

#[test]
fn new_words_dont_land_under_another_heading() {
    let base = "# A\n\na\n\n# Costs\n\nIt is cheap.\n\n# Z\n\nz\n";
    let without = "# A\n\na\n\n# Z\n\nz\n";
    let more = base.replace("cheap.\n", "cheap.\n\nIt costs nothing.\n");
    asks(
        [base, without, &more],
        without,
        [None, None, Some("It costs nothing.")],
    );
    // If only the heading went, the words below it are still there.
    let no_heading = base.replace("# Costs\n\n", "");
    joins(
        base,
        &no_heading,
        &more,
        &no_heading.replace("cheap.\n", "cheap.\n\nIt costs nothing.\n"),
    );
}

#[test]
fn a_failed_check_keeps_the_second_text_whole() {
    let (base, first, second) = ("a\n\nb\n", "a 1\n\nb\n", "a\n\nb 2\n");
    let joined = join_if(base, first, second, |_, _, _| vec![Wrong::There(0)]);
    assert_eq!(joined.text, first);
    assert!(joined.second.is_empty());
    assert_eq!(
        joined.places,
        [Place {
            parts: [vec![0, 1], vec![0, 1]],
            piece: Some(0),
            was: Some(base.to_owned()),
            first: Some(first.to_owned()),
            second: Some(second.to_owned()),
        }]
    );
}

#[test]
fn what_would_be_swallowed_lies_beside_the_page() {
    // The owner has just typed the first line of a piece of code. All below it is code now.
    let base = "a\n\nb\n\nc\n";
    let first = "a\n\n```\nb\n\nc\n";
    let second = "a\n\nb\n\nc\n\nnew\n";
    let joined = asks([base, first, second], first, [None, None, Some("new")]);
    assert_eq!(joined.places[0].piece, None);
}

#[test]
fn joining_with_no_change_changes_nothing() {
    for sample in SAMPLES {
        for other in SAMPLES {
            for joined in [join(sample, other, sample), join(sample, other, other)] {
                assert_eq!(joined.text, *other, "from {sample:?}");
                assert_eq!(joined.places, []);
            }
            // The page keeps its line ends, whatever the second one writes.
            let joined = join(sample, sample, other);
            assert_eq!(joined.places, []);
            let plain = |text: &str| text.replace("\r\n", "\n").replace('\r', "\n");
            assert_eq!(plain(&joined.text), plain(other));
            if !sample.contains('\r') && !other.contains('\r') {
                assert_eq!(joined.text, *other, "from {sample:?}");
            }
        }
    }
    let windows = "a\r\n\r\nb\r\n";
    joins(windows, windows, "a\n\nb 2\n", "a\r\n\r\nb 2\r\n");
    joins(windows, windows, "a\n\nb\n", windows);
    // Only what the second one changed is named as its own.
    let joined = join("a\n\nb b\n\nc\n", "a\n\nb b\n\nc\n", "a\n\nb 2\n\nc\n\nd\n");
    assert_eq!(from_second(&joined), ["b 2", "d"]);
}

#[test]
fn order_matters_only_at_places() {
    let base = "# A\n\none one\n\ntwo two\n\n- [ ] three\n- four four\n";
    let first = "# A 1\n\none one\n\ntwo two\n\n- [x] three\n- four four\n- five\n";
    let second = "# A\n\none 2\n\nnew\n\ntwo two\n\n- [ ] three\n- four 4\n";
    let one = join(base, first, second);
    let other = join(base, second, first);
    assert_eq!(one.text, other.text);
    assert_eq!((one.places, other.places), (vec![], vec![]));
    let clash = "# A 2\n\none one\n\ntwo two\n\n- [ ] three\n- four four\n";
    let one = join(base, first, clash);
    let other = join(base, clash, first);
    assert!(one.text.starts_with("# A 1\n") && other.text.starts_with("# A 2\n"));
    let swapped = |place: &Place| (place.was.clone(), place.second.clone(), place.first.clone());
    let as_is = |place: &Place| (place.was.clone(), place.first.clone(), place.second.clone());
    assert_eq!(
        one.places.iter().map(as_is).collect::<Vec<_>>(),
        other.places.iter().map(swapped).collect::<Vec<_>>()
    );
    assert_eq!(one.places.len(), 1);
}

#[test]
fn windows_line_ends_stay() {
    let windows = |text: &str| text.replace('\n', "\r\n");
    let base = "a a\n\n- b b\n- c\n\n```\nd\n\ne\n```\n";
    let first = base.replace("a a", "a 1");
    let second = base.replace("b b", "b 2\n- new");
    let text = first.replace("b b", "b 2\n- new");
    joins(
        &windows(base),
        &windows(&first),
        &windows(&second),
        &windows(&text),
    );
    // An agent sends the plain ones. The page keeps its own.
    joins(&windows(base), &windows(&first), &second, &windows(&text));
    joins(base, &first, &windows(&second), &text);
    // Half of the page has them. Those pieces that nobody touched keep what they have.
    let half = "a a\r\n\r\nb b\r\n\r\nc c\n\nd d\n";
    joins(
        half,
        &half.replace("a a", "a 1"),
        &half.replace("d d", "d 2"),
        &half.replace("a a", "a 1").replace("d d", "d 2"),
    );
    joins(
        half,
        &half.replace("a a", "a 1"),
        &half.replace('\r', "").replace("d d", "d 2"),
        &half.replace("a a", "a 1").replace("d d", "d 2"),
    );
}

#[test]
fn a_text_without_a_last_line_end_stays_so() {
    joins("a a\n\nb b", "a 1\n\nb b", "a a\n\nb 2", "a 1\n\nb 2");
    joins("a a", "a a\n\nn", "a a\n\nm", "a a\n\nn\n\nm");
    joins("- a", "- a\n- n", "- a\n- m", "- a\n- n\n- m");
}

#[test]
fn a_piece_is_never_named_in_a_gap() {
    for base in SAMPLES {
        for second in SAMPLES {
            let first = format!("new\n\n{base}");
            let joined = join(base, &first, second);
            let all = pieces(&joined.text);
            let named = joined.places.iter().filter_map(|place| place.piece);
            for number in joined.second.iter().copied().chain(named) {
                assert_ne!(all[number as usize].kind, PieceKind::Gap);
            }
        }
    }
}

/// A page of 1 MB and 20,000 pieces, not counting the blank lines.
fn long_page() -> String {
    let mut page = String::new();
    for i in 0..4_000 {
        page += &format!(
            "## Part {i}\n\nThe first paragraph of part {i} says what it is about, and why anybody \
             should read on until the end of it.\n\n- [ ] point {i} is still open\n- point {i} has \
             a few more words than the one before\n\nThe last paragraph, number {i}, has *some* \
             words in italics and `code` too.\n\n"
        );
    }
    page
}

/// An editor that writes every list and every table in its own way.
#[test]
fn a_text_of_1_mb_gets_its_spelling_back() {
    let slower = if cfg!(debug_assertions) { 40 } else { 1 };
    let old = long_page();
    let all_new = old.replace("\n- ", "\n* ");
    let one_word = all_new.replace("part 77 ", "chapter 77 ");
    // This list means something else with the old marks, so the page is tried in parts.
    let two_lists = all_new.replace("* point 77 has", "+ point 77 has");
    for new in [all_new, one_word, two_lists] {
        let start = Instant::now();
        let kept = keep_spelling(&old, &new);
        println!("spelled in {:?}", start.elapsed());
        assert!(start.elapsed() < Duration::from_millis(5_000 * slower));
        assert!(kept.matches("\n* ").count() < 100);
    }
}

/// The limit holds for the finished program. Here nothing is made fast, and other work is going
/// on, so only a way of joining that takes far too long fails.
#[test]
fn a_text_of_1_mb_is_joined_in_no_time() {
    let base = long_page();
    let count = pieces(&base).len();
    assert!(
        base.len() > 1_000_000 && count > 30_000,
        "{} {count}",
        base.len()
    );
    let first = base.replace("point 7", "point seven");
    let second = base.replace("paragraph of part 3", "paragraph of the part 3") + "new\n";
    let anew = base.replace(' ', " x ");
    let slower = if cfg!(debug_assertions) { 40 } else { 1 };
    for (second, limit) in [(second, 250), (anew, 1_000)] {
        // The quickest of three: whatever else the Mac does then counts least.
        let quickest = (0..3)
            .map(|_| {
                let start = Instant::now();
                let joined = join(&base, &first, &second);
                assert!(joined.text.len() > 1_000_000);
                start.elapsed()
            })
            .min()
            .unwrap();
        println!("joined in {quickest:?}");
        assert!(quickest < Duration::from_millis(limit * slower));
    }
}

/// All of it is one piece, so any two changes in it are a place.
#[test]
fn one_line_of_1_mb_is_joined_too() {
    // On a busy Mac a debug build is very slow. With the square of the length it would take hours.
    let slower = if cfg!(debug_assertions) { 100 } else { 1 };
    for line in ["word ".repeat(200_000), "日本語。".repeat(80_000)] {
        let base = format!("{line}end");
        let first = format!("first {base}");
        let second = format!("{base} second");
        let start = Instant::now();
        let joined = join(&base, &first, &second);
        let joining = start.elapsed();
        assert_eq!((joined.text, joined.places.len()), (first, 1));
        let start = Instant::now();
        assert_eq!(keep_spelling(&base, &second), second);
        let spelling = start.elapsed();
        println!("joined in {joining:?}, spelled in {spelling:?}");
        assert!(joining + spelling < Duration::from_millis(1_000 * slower));
    }
}

/// Pages of which nobody could say which piece belongs to which: the work has to grow with
/// their length, and not with its square.
#[test]
fn pages_that_are_hard_to_compare_dont_take_long() {
    let slower = if cfg!(debug_assertions) { 40 } else { 1 };
    let lines = |line: &dyn Fn(usize) -> String| (0..20_000).map(line).collect::<String>();
    let same = lines(&|_| "- the same\n".to_owned());
    let numbers = lines(&|i| format!("- point {i} of many\n"));
    let turned = lines(&|i| format!("- point {} of many\n", 20_000 - i));
    let others = lines(&|i| format!("- another {i} of them\n"));
    let reworded = lines(&|i| format!("- point {} of so many\n", (i * 7_919) % 20_000));
    let rows = lines(&|i| format!("| point {i} | {i} |\n"));
    let (table, words) = (
        format!("| a | b |\n|---|---|\n{rows}"),
        format!("words\n{rows}"),
    );
    let boxes = lines(&|i| format!("- [ ] box {i} of a long list\n"));
    let more = boxes.replace("a long", "another long");
    let equal = lines(&|_| "- [ ] the same box\n".to_owned());
    let third = |rest: usize| {
        let line = |i: usize| {
            if i % 3 == rest {
                "- [x] the same box\n"
            } else {
                "- [ ] the same box\n"
            }
        };
        lines(&|i| line(i).to_owned())
    };
    let anew = format!(
        "{}\n",
        (0..20_000)
            .map(|i| format!("new {i}\n\n"))
            .collect::<String>()
    );
    let numbered = lines(&|i| format!("1. point {i} of many\n"));
    let others_numbered = numbered.replace("many", "them");
    let lists = |number: usize, word: &str| {
        lines(&|i| format!("List {i}:\n\n{number}. {word}{i} one of them\n2. another {i}\n\n"))
    };
    let around = |list: [&str; 3], tick: char| {
        let list =
            list.map(|name| format!("- [{}] {name}\n", if name == "Milk" { tick } else { ' ' }));
        let end = if tick == 'x' { "The end." } else { "" };
        format!(
            "{numbers}\n# List\n\n{}\n# More\n\n{others}\n{end}{}\n",
            list.concat(),
            list[0]
        )
    };
    for [base, first, second] in [
        ["", &same, &same.replace("same", "other")],
        [&same, "a\n", &same.replace("same\n- the", "same\n- a")],
        [&numbers, &turned, &others],
        [&numbers, &reworded, &turned],
        ["", &numbers, &turned],
        [&numbers, &numbers.replace("many", "all"), &reworded],
        [&boxes, &boxes.replace("[ ]", "[x]"), &more],
        [&equal, &third(0), &third(1)],
        [
            "# A\n\nThe end.\n",
            "# A\n\nThe very end.\n",
            &format!("# A\n\n{anew}The end.\n"),
        ],
        [
            &equal,
            &format!("Mine.\n\n{}", third(0)),
            &format!("{}\nYours.\n", third(1).replacen("the same", "another", 9)),
        ],
        // As many numbered lists, and each begins somewhere else for one of both.
        [&lists(1, "x"), &lists(1, "y"), &lists(5, "x")],
        [&lists(1, "x"), &lists(3, "x"), &lists(5, "x")],
        // One took a long numbered list out, the other put as many new points into it. And both
        // put a list of their own there.
        [&numbered, "a\n", &numbered.replace("1. ", "1. new\n1. ")],
        [
            "a\n",
            &format!("a\n\n{numbered}"),
            &format!("a\n\n{others_numbered}"),
        ],
        // It can't be joined at the first try.
        [
            &around(["Milk", "Bread", "Eggs"], ' '),
            &around(["Milk", "Bread", "Eggs"], 'x'),
            &around(["Eggs", "Bread", "Milk"], ' '),
        ],
        [&table, &words, &table.replace("9 |", "ten |")],
    ] {
        let start = Instant::now();
        join(base, first, second);
        let took = start.elapsed();
        println!("{took:?} for {:?}", first.lines().next());
        assert!(took < Duration::from_millis(2_000 * slower), "{took:?}");
    }
}

#[test]
fn a_word_in_another_section_doesnt_move_a_new_box() {
    let base = "## Release\n- [ ] check the build\n- [ ] write release notes\n\n## Later\n- [ ] notify team\n";
    let changed = base.replace("check the build", "check build") + "- [ ] update the docs\n";
    let ticked = base.replacen("[ ]", "[x]", 1);
    let more = base.replace("the build", "the build\n- [ ] run smoke test");
    let both = changed.replacen("[ ]", "[x]", 1);
    joins(base, &changed, &ticked, &both);
    joins(base, &ticked, &changed, &both);
    let both = changed.replace("check build", "check build\n- [ ] run smoke test");
    joins(base, &changed, &more, &both);
    joins(base, &more, &changed, &both);
}

#[test]
fn a_box_that_became_a_point_isnt_a_new_box() {
    let base = "- [ ] buy milk\n- [ ] walk the dog\n";
    let ticked = "- [x] buy milk\n- [ ] walk the dog\n";
    let plain = "- buy milk\n- [ ] walk the dog\n- [ ] buy bread\n";
    let both = "- [x] buy milk\n- [ ] walk the dog\n- [ ] buy bread\n";
    asks(
        [base, ticked, plain],
        both,
        [
            Some("- [ ] buy milk"),
            Some("- [x] buy milk"),
            Some("- buy milk"),
        ],
    );
    asks(
        [base, plain, ticked],
        plain,
        [
            Some("- [ ] buy milk"),
            Some("- buy milk"),
            Some("- [x] buy milk"),
        ],
    );
}

#[test]
fn a_new_heading_below_the_title_isnt_the_new_title() {
    let body = "\n\nBody stays here.\n";
    let (old, ours, theirs) = ("# Old page", "# Our new page", "# A much longer new page");
    for added in ["# Summary", "## Old page", "## Summary"] {
        let base = format!("{old}{body}");
        let first = format!("{ours}{body}");
        let second = format!("{theirs}\n\n{added}{body}");
        let both = format!("{ours}\n\n{added}{body}");
        asks(
            [&base, &first, &second],
            &both,
            [Some(old), Some(ours), Some(theirs)],
        );
        asks(
            [&base, &second, &first],
            &second,
            [Some(old), Some(theirs), Some(ours)],
        );
    }
}

#[test]
fn a_removed_heading_below_the_title_isnt_the_old_title() {
    let base = "# Alpha\n## Beta\n\nBody stays here.\n";
    let first = "# Alpha revised\n## Beta\n\nBody stays here.\n";
    let second = "# Delta\n\nBody stays here.\n";
    let both = "# Alpha revised\n\nBody stays here.\n";
    asks(
        [base, first, second],
        both,
        [Some("# Alpha"), Some("# Alpha revised"), Some("# Delta")],
    );
    asks(
        [base, second, first],
        second,
        [Some("# Alpha"), Some("# Delta"), Some("# Alpha revised")],
    );
}

#[test]
fn an_unsure_move_leaves_the_tick_in_the_question() {
    let base = "- [ ] a\n- [ ] keep one\n- [ ] keep two\n";
    let moved = "- [ ] keep one\n- [ ] keep two\n- [ ] a\n";
    let ticked = "- [x] a b\n- [ ] keep one\n- [ ] keep two\n";
    for (first, second, ours, theirs) in [
        (moved, ticked, "- [ ] a", "- [x] a b"),
        (ticked, moved, "- [x] a b", "- [ ] a"),
    ] {
        let joined = asks(
            [base, first, second],
            first,
            [Some("- [ ] a"), Some(ours), Some(theirs)],
        );
        assert_eq!(piece(&joined, joined.places[0].piece.unwrap()), ours);
    }
}

#[test]
fn a_word_twice_in_the_same_box_still_belongs_to_it() {
    let base = "- [ ] check check\n- gone\n";
    let ticked = "- [x] check check\n- gone\n";
    let changed = "- new\n- [ ] check check now\n";
    let both = "- new\n- [x] check check now\n";
    proposed_then_asked(base, changed, ticked, both);
    proposed_then_asked(base, ticked, changed, both);
}

#[test]
fn a_question_about_a_moved_paragraph_doesnt_take_in_the_new_point() {
    let base = "First paragraph here.\n\nSecond paragraph here.\n\nKeep me steady.\n\nThird paragraph here.\n";
    let first =
        "Second paragraph revised.\n\n- new item\n\nKeep me steady.\n\nThird paragraph here.\n";
    let second = "- added at top\n\nSecond paragraph here.\n\nKeep me steady.\n\nThird paragraph here.\n\nFirst paragraph edited.\n";
    for (a, b) in [(first, second), (second, first)] {
        let joined = join(base, a, b);
        assert_eq!(joined.places.len(), 1, "{joined:?}");
        assert_eq!(
            joined.places[0].was.as_deref(),
            Some("First paragraph here.")
        );
        for line in ["- added at top", "Second paragraph revised.", "- new item"] {
            assert_eq!(joined.text.matches(line).count(), 1, "{joined:?}");
        }
    }
}

#[test]
fn two_nearly_equal_matches_leave_the_tick_in_question() {
    let base = "- [ ] check the build now\n";
    let ticked = "- [x] check the build now\n";
    let changed = "- [ ] check the build now twice\n- [ ] check the build now again today\n";
    for (a, b) in [(ticked, changed), (changed, ticked)] {
        let joined = join(base, a, b);
        assert!(
            joined
                .places
                .iter()
                .any(|p| p.was.as_deref() == Some(base.trim_end())),
            "{joined:?}"
        );
        assert!(
            !joined.text.contains("[x] check the build now "),
            "{joined:?}"
        );
    }
}

#[test]
fn a_box_cant_take_half_a_label_from_a_distant_point() {
    let base = "## Today\n- [ ] check the build\n\n## Later\n- [ ] something else\n";
    let ticked = base.replace("[ ] check", "[x] check");
    let changed = base.replace("check the build", "check build") + "- [ ] the\n";
    for (a, b) in [(&ticked, &changed), (&changed, &ticked)] {
        joins(base, a, b, &changed.replace("[ ] check", "[x] check"));
    }
}

#[test]
fn one_shared_word_isnt_enough_to_choose_between_two_boxes() {
    let base = "- [ ] buy\n";
    let ticked = "- [x] buy\n";
    let changed = "- [ ] buy bread\n- [ ] buy milk\n";
    let joined = [join(base, ticked, changed), join(base, changed, ticked)];
    for result in &joined {
        assert!(
            result
                .places
                .iter()
                .any(|place| place.was.as_deref() == Some("- [ ] buy")),
            "{joined:?}"
        );
        assert!(!result.text.contains("[x] buy "), "{joined:?}");
    }
}

#[test]
fn a_point_without_its_box_cant_take_a_word_from_another_section() {
    let base = "## Today\n- [ ] check the build\n\n## Later\n- [ ] something else\n";
    let ticked = base.replace("[ ] check", "[x] check");
    let changed = base.replace("[ ] check the build", "check build") + "- [ ] the\n";
    let both = [join(base, &ticked, &changed), join(base, &changed, &ticked)];
    for joined in &both {
        assert_eq!(joined.places.len(), 1, "{both:?}");
        assert!(joined.text.ends_with("- [ ] the\n"), "{both:?}");
        let place = &joined.places[0];
        assert_eq!(place.was.as_deref(), Some("- [ ] check the build"));
        assert!(
            [place.first.as_deref(), place.second.as_deref()].contains(&Some("- check build")),
            "{both:?}"
        );
    }
}

#[test]
fn a_new_point_stays_under_its_heading_when_its_neighbour_moves() {
    let base = "# Now\n- [ ] one\n## Later\n- [ ] two\n";
    let moved = "# Now\n- [ ] one\n- [ ] two\n## Later\n";
    let added = format!("{base}- [ ] new\n");
    for (first, second) in [(moved, added.as_str()), (added.as_str(), moved)] {
        let joined = join(base, first, second);
        assert_eq!(joined.places, []);
        let lines = joined.text.lines().filter(|line| !line.is_empty());
        assert_eq!(
            lines.collect::<Vec<_>>(),
            ["# Now", "- [ ] one", "- [ ] two", "## Later", "- [ ] new"]
        );
    }
}

#[test]
fn a_reworded_box_follows_the_move_across_a_heading() {
    let base = "# Now\n- [ ] check the server\n# Later\n- [ ] write release notes\n";
    let words = base.replace("the server", "the production server");
    let moved = "# Now\n# Later\n- [ ] write release notes\n- [ ] check the server\n";
    let want = moved.replace("the server", "the production server");
    joins(base, &words, moved, &want);
    joins(base, moved, &words, &want);
}

#[test]
fn a_rejected_move_leaves_a_question() {
    let base = "# Now\n- [ ] check the server\n# Later\n- [ ] write release notes\n";
    let words = base.replace("write release notes", "write new release notes");
    let moved = "# Now\n# Later\n- [ ] write release notes\n- [ ] check the server\n";
    let mut both = Vec::new();
    for (first, second) in [(words.as_str(), moved), (moved, words.as_str())] {
        both.push(join_if(base, first, second, |_, joined, _| {
            if joined.text.ends_with("check the server\n") && joined.text.contains("new release") {
                vec![Wrong::There(3)]
            } else {
                Vec::new()
            }
        }));
    }
    for joined in &both {
        assert!(!joined.places.is_empty(), "{both:?}");
    }
}

#[test]
fn plain_points_sharing_a_word_are_not_one_box_twice() {
    let base = "- fix the bug\n- deploy app\n";
    let changed = "- fix bug\n- deploy app\n";
    let a = format!("{changed}- read the manual\n");
    let b = format!("{changed}- write the notes\n");
    let both = [join(base, &a, &b), join(base, &b, &a)];
    for joined in &both {
        assert!(joined.places.is_empty(), "{both:?}");
        for line in ["- read the manual", "- write the notes"] {
            assert_eq!(joined.text.matches(line).count(), 1, "{both:?}");
        }
    }
}

#[test]
fn equal_boxes_between_other_changes_still_stand_where_they_were() {
    let base = "- [ ] a\n- [ ] buy milk\n- [ ] b\n- [ ] buy milk\n- [ ] c\n";
    let changed = base.replacen("milk", "milk today", 1);
    let others = "- [ ] a1\n- [ ] buy milk\n- [ ] b1\n- [ ] buy milk\n- [ ] c1\n";
    let want = others.replacen("milk", "milk today", 1);
    let both = [join(base, &changed, others), join(base, others, &changed)];
    for joined in &both {
        assert_eq!(joined.text, want, "{both:?}");
        assert!(joined.places.is_empty(), "{both:?}");
    }
}

#[test]
fn equal_boxes_under_different_headings_keep_their_ticks() {
    let base = "## A\n- [ ] run the tests\n## B\n- [ ] run the tests\n";
    let changed = base.replacen("tests", "tests today", 1);
    let ticked = base.replace("[ ]", "[x]");
    proposed_then_asked(base, &changed, &ticked, &changed.replace("[ ]", "[x]"));
    proposed_then_asked(base, &ticked, &changed, &changed.replace("[ ]", "[x]"));
}

#[test]
fn two_similar_tasks_each_have_a_better_match() {
    let base = "- [ ] check the full list of changes today for the server\n- [ ] check the full list of changes today for the client\n";
    let changed = base.replace("today", "tomorrow");
    let ticked = base.replacen("[ ]", "[x]", 1);
    proposed_then_asked(base, &changed, &ticked, &changed.replacen("[ ]", "[x]", 1));
    proposed_then_asked(base, &ticked, &changed, &changed.replacen("[ ]", "[x]", 1));
}

#[test]
fn a_new_box_below_a_heading_both_changed_stays_there() {
    let base = "# Now\n- [ ] one\n## Later\n- [ ] two\n";
    let a = "# Now\n- [ ] one\n- [ ] two\n## Later (a)\n";
    let b = "# Now\n- [ ] one\n## Later (b)\n- [ ] two\n- [ ] new\n";
    let both = [join(base, a, b), join(base, b, a)];
    for joined in &both {
        assert_eq!(joined.places.len(), 1, "{both:?}");
        assert_eq!(joined.places[0].was.as_deref(), Some("## Later"));
        let (before, after) = joined.text.split_once("## Later").unwrap();
        assert!(
            before.contains("- [ ] two") && after.contains("- [ ] new"),
            "{both:?}"
        );
    }
}

#[test]
fn a_new_box_below_a_moved_heading_stays_there() {
    for end in ["", "\nA note at the end.\n"] {
        let base = format!("# Now\n- [ ] one\n## Later\n- [ ] two\n# End\n{end}");
        let a = format!("## Later\n# Now\n- [ ] two\n- [ ] one\n# End\n{end}");
        let b = base.replace("# End", "- [ ] new\n# End");
        let want = a.replace("# Now", "- [ ] new\n# Now");
        let both = [join(&base, &a, &b), join(&base, &b, &a)];
        for joined in &both {
            assert!(joined.places.is_empty(), "{both:?}");
            let lines = joined.text.lines().filter(|line| !line.is_empty());
            assert!(
                lines.eq(want.lines().filter(|line| !line.is_empty())),
                "{both:?}"
            );
        }
    }
}

#[test]
fn a_long_twin_under_another_heading_isnt_a_hook_for_the_next_box() {
    let base = "# Now\n- [ ] one\n## Later\n- [ ] two\n";
    let long = "- [ ] write down all the changes since we last checked the list together\n";
    let first = base.replace("## Later", &format!("{long}## Later"));
    let second = format!("{base}{long}- [ ] new\n");
    let both = [(&first, &second), (&second, &first)].map(|(a, b)| {
        let joined = join(base, a, b);
        assert!(
            joined
                .places
                .iter()
                .any(|place| [&place.first, &place.second]
                    .into_iter()
                    .flatten()
                    .any(|words| words.contains(long.trim()))),
            "{joined:?}"
        );
        super::join::proposal(base, a, b)
    });
    for joined in &both {
        assert!(joined.places.is_empty(), "{both:?}");
        assert_eq!(joined.text.matches(long).count(), 1, "{both:?}");
        let (_, later) = joined.text.split_once("## Later").unwrap();
        assert!(later.contains("- [ ] new"), "{both:?}");
    }
}

#[test]
fn both_tick_and_one_rewords_the_second_equal_box() {
    let base = "- [ ] a\n- [ ] a\n";
    let a = "- [x] a\n- [x] a\n";
    let b = "- [x] a\n- [x] a 2\n";
    proposed_then_asked(base, a, b, b);
    proposed_then_asked(base, b, a, b);
}

#[test]
fn both_tick_and_each_rewords_a_different_equal_box() {
    let base = "## A\n- [ ] a\n## B\n- [ ] a\n";
    let a = "## A\n- [x] a\n## B\n- [x] a 2\n";
    let b = "## A\n- [x] a 1\n## B\n- [x] a\n";
    proposed_then_asked(base, a, b, "## A\n- [x] a 1\n## B\n- [x] a 2\n");
    proposed_then_asked(base, b, a, "## A\n- [x] a 1\n## B\n- [x] a 2\n");
}

#[test]
fn an_unrelated_box_doesnt_turn_a_shared_word_into_a_question() {
    let base = "- [ ] publish\n- fix the bug\n- deploy app\n";
    let changed = base.replace("the bug", "bug");
    let a = format!("{changed}- read the manual\n");
    let b = format!("{changed}- write the notes\n");
    let both = [join(base, &a, &b), join(base, &b, &a)];
    for result in &both {
        assert!(result.places.is_empty(), "{both:?}");
    }
}

#[test]
fn two_boxes_that_both_fit_one_revision_leave_the_tick_in_question() {
    let base = "- [ ] check the complete list before the build\n- [ ] check the complete list before the build today\n";
    let ticked = base.replacen("[ ]", "[x]", 1);
    let changed = "- [ ] check the complete list before the build again\n";
    let both = [join(base, &ticked, changed), join(base, changed, &ticked)];
    for result in &both {
        assert!(!result.places.is_empty(), "{both:?}");
        assert!(
            !result
                .text
                .contains("[x] check the complete list before the build again"),
            "{both:?}"
        );
    }
}

#[test]
fn a_new_heading_doesnt_pull_a_point_out_of_its_list() {
    let base = "First paragraph here.\n\nAnother paragraph here.\n\n- one point here\n";
    let a = base.replace("First", "First changed");
    let b = base.replace("Another", "## More words here\n\nAnother") + "- another point here\n";
    let both = [join(base, &a, &b), join(base, &b, &a)];
    for result in &both {
        assert_eq!(result.text, b.replace("First", "First changed"), "{both:?}");
        assert!(result.places.is_empty(), "{both:?}");
    }
}

#[test]
fn a_plain_point_both_reworded_is_not_two_points() {
    let base = "# A\n## B\n# C\n## D\n- one box\n- write the notes\n";
    let a = base.replace("notes", "notes today");
    let b = "# A\n- later notes\n## B\n# C\n## D\n- one box\n";
    let both = [join(base, &a, b), join(base, b, &a)];
    for result in &both {
        assert_eq!(result.text.matches("notes").count(), 1, "{both:?}");
    }
}

#[test]
fn a_long_heading_that_both_reworded_still_separates_the_lists() {
    let base = "# Things for today\n- [ ] one\n## Things for later\n- [ ] two\n";
    let a = "# Things for today\n- [ ] one\n- [ ] two\n## Things for next week\n";
    let b = "# Things for today\n- [ ] one\n## Things for next month\n- [ ] two\n- [ ] new\n";
    let both = [join(base, a, b), join(base, b, a)];
    for result in &both {
        assert_eq!(result.places.len(), 1, "{both:?}");
        let (before, after) = result.text.split_once("## Things").unwrap();
        assert!(
            before.contains("- [ ] two") && after.contains("- [ ] new"),
            "{both:?}"
        );
        assert_eq!(result.text.matches("## Things").count(), 1, "{both:?}");
    }
}

// A question about the heading alone cannot explain where the point went.
fn under_or_asked(base: &str, other: &str, writer: &str, heading: &str, point: &str) {
    let both = [join(base, other, writer), join(base, writer, other)];
    for (i, joined) in both.iter().enumerate() {
        let mut title = "";
        let there = joined.text.lines().any(|line| {
            if line.starts_with('#') {
                title = line;
            }
            line == point && title == heading
        });
        let asked = joined.places.iter().any(|p| {
            [&p.second, &p.first][i]
                .as_deref()
                .is_some_and(|text| text.lines().any(|line| line == point))
        });
        assert!(there || asked, "{both:?}");
    }
}

#[test]
fn heading_of_a_list_after_prose() {
    let base = "# Now\nIntro to now.\n\n- [ ] one\n## Later\n- [ ] two\n# End\n";
    let moved = "## Later\n- [ ] two\n# Now\nIntro to now.\n\n- [ ] one\n# End\n";
    let added = base.replace("# End", "- [ ] new\n# End");
    under_or_asked(base, moved, &added, "## Later", "- [ ] new");
}

#[test]
fn heading_of_a_point_beside_one_moved_to_a_new_section() {
    let base = "# Now\n- [ ] one\n## Later\n- [ ] two\n- [ ] three\n";
    let moved = "# Now\n- [ ] one\n## Later\n- [ ] three\n# Archive\n- [ ] two\n";
    let added = base.replace("- [ ] three", "- [ ] new\n- [ ] three");
    under_or_asked(base, moved, &added, "## Later", "- [ ] new");
}

#[test]
fn heading_of_a_point_after_a_box_became_prose() {
    let base = "# Now\n- [ ] one\n## Later\n- [ ] check the build\n- [ ] three\n";
    let moved = "# Now\n- [ ] one\n\ncheck the build\n\n## Later\n- [ ] three\n";
    let added = base.replace("- [ ] three", "- [ ] new\n- [ ] three");
    under_or_asked(base, moved, &added, "## Later", "- [ ] new");
}

fn ask_about_two(base: &str, a: &str, b: &str) {
    let both = [join(base, a, b), join(base, b, a)];
    for joined in &both {
        assert!(
            joined.places.iter().any(|p| [&p.first, &p.second]
                .into_iter()
                .flatten()
                .any(|words| words.contains("- [ ] two"))),
            "{both:?}"
        );
    }
}

#[test]
fn competing_places_with_a_new_heading() {
    let base = "# Now\n- [ ] one\n## Later\n- [ ] two\n- [ ] three\n";
    let a = "# Now\n- [ ] one\n## Later\n- [ ] three\n## New Section\n- [ ] two\n";
    let b = "# Now\n- [ ] one\n- [ ] two\n## Later\n- [ ] three\n";
    ask_about_two(base, a, b);
}

#[test]
fn competing_places_after_prose() {
    let base = "# Now\n- [ ] one\n## Later\n- [ ] two\n- [ ] three\n# End\n";
    let a = "# Now\n- [ ] one\n\nNotes:\n\n- [ ] two\n## Later\n- [ ] three\n# End\n";
    let b = "# Now\n- [ ] one\n## Later\n- [ ] three\n# End\n- [ ] two\n";
    ask_about_two(base, a, b);
}

#[test]
fn heading_of_a_point_when_a_title_changed_and_another_came() {
    let base = "# Now\n- [ ] one\n## Later\n- [ ] two\n";
    let a = "# Now\n- [ ] one\n- [ ] two\n## Later (a)\n# Extra\n";
    let b = "# Now\n- [ ] one\n## Later (b)\n- [ ] two\n- [ ] new\n";
    under_or_asked(base, a, b, "## Later (b)", "- [ ] new");
}

#[test]
fn heading_of_a_point_when_a_title_changed_level() {
    let base = "# Now\n- [ ] one\n## Later\n- [ ] two\n";
    let a = "# Now\n- [ ] one\n- [ ] two\n### Later (a)\n";
    let b = "# Now\n- [ ] one\n## Later (b)\n- [ ] two\n- [ ] new\n";
    under_or_asked(base, a, b, "## Later (b)", "- [ ] new");
}

#[test]
fn heading_of_a_point_when_a_long_title_changed_and_another_came() {
    let base = "# Things for today\n- [ ] one\n## Things for later\n- [ ] two\n";
    let a = "# Things for today\n- [ ] one\n- [ ] two\n## Things for next week\n# Extra\n";
    let b = "# Things for today\n- [ ] one\n## Things for next month\n- [ ] two\n- [ ] new\n";
    under_or_asked(base, b, a, "# Things for today", "- [ ] two");
}

#[test]
fn doubtful_tick_after_one_of_two_equal_boxes_went() {
    let base = "- [ ] check the server\n- [ ] write the release notes\n- [ ] check the server\n";
    let a = "- [x] check the server\n";
    let b = "- [ ] check the server\n- [ ] write the release notes\n- [ ] check the production server\n";
    let both = [join(base, a, b), join(base, b, a)];
    for joined in &both {
        assert!(
            joined.places.iter().any(|p| [&p.first, &p.second]
                .into_iter()
                .flatten()
                .any(|s| s.contains("[x] check the server"))),
            "{both:?}"
        );
        assert!(
            !joined.text.contains("[x] check the production server"),
            "{both:?}"
        );
    }
}

#[test]
fn doubtful_tick_with_a_rival_claimed_elsewhere() {
    let base = "- [ ] check the build script now\n- [ ] check the build script now again today for our whole release pipeline\n";
    let a = base.replacen("[ ]", "[x]", 1);
    let b = "- [ ] check the build script now twice over\n- [ ] check the build script now again today for\n- [ ] check the build script now again today for our whole release pipeline soon\n";
    let both = [join(base, &a, b), join(base, b, &a)];
    for joined in &both {
        assert!(
            joined.places.iter().any(|p| [&p.first, &p.second]
                .into_iter()
                .flatten()
                .any(|s| s.contains("[x] check the build script now"))),
            "{both:?}"
        );
        assert!(
            !joined.text.contains("[x] check the build script now twice"),
            "{both:?}"
        );
    }
}

#[test]
fn list_marks_do_not_contribute_words() {
    let base = "- [ ] fix x bug\n- [ ] deploy app\n";
    let a = "- [x] fix bug\n- [ ] deploy app\n- [ ] read x notes\n";
    let b = "- [x] fix bug\n- [ ] deploy app\n- [ ] write x docs\n";
    let both = [join(base, a, b), join(base, b, a)];
    for joined in &both {
        assert!(joined.places.is_empty(), "{both:?}");
    }
}

#[test]
fn list_marks_do_not_contribute_numbers() {
    let base = "1. [ ] fix 1 bug\n2. [ ] deploy app\n";
    let a = "1. [ ] fix bug\n2. [ ] deploy app\n3. [ ] read 1 notes\n";
    let b = "1. [ ] fix bug\n2. [ ] deploy app\n3. [ ] write 1 docs\n";
    let both = [join(base, a, b), join(base, b, a)];
    for joined in &both {
        assert!(joined.places.is_empty(), "{both:?}");
    }
}

#[test]
fn competing_places_leave_the_edits_outside_the_list_alone() {
    let base = "Start here.\n\nBefore the list.\n\n# Now\n- [ ] one\n## Later\n- [ ] two\n- [ ] three\n# End\n\nBehind the list.\n\nLast line.\n";
    let a = base
        .replace("Start here.", "Start earlier.")
        .replace("- [ ] two\n", "")
        .replace("# End", "## New Section\n- [ ] two\n# End");
    let b = base
        .replace("Last line.", "Last line changed.")
        .replace("## Later\n- [ ] two", "- [ ] two\n## Later");
    let both = [join(base, &a, &b), join(base, &b, &a)];
    for joined in &both {
        assert!(
            joined.text.contains("Start earlier.") && joined.text.contains("Last line changed."),
            "{both:?}"
        );
        let [place] = joined.places.as_slice() else {
            panic!("{both:?}")
        };
        for text in [&place.first, &place.second].into_iter().flatten() {
            assert!(
                text.contains("- [ ] two") && !text.contains("the list."),
                "{both:?}"
            );
        }
    }
}

#[test]
fn a_question_about_numbered_points_leaves_the_last_paragraph_alone() {
    let base = "## The list\r\r0. w1w w2w w3w w4w w5w w6w w7w\r1. w8w w9w w10w w11w\r\r## The end\r\rThe end.\r";
    let first = base.replace("0. ", "5. ").replace("1. ", "6. ");
    let second = "## The list\r\r8. w12w w13w w14w w15w\r\rMuch later:\r\r9. w16w w17w w18w w19w w20w\r10. w8w w9w w10w w11w\r\r## The end\r\rThe very end.\r";
    let both = [join(base, &first, second), join(base, second, &first)];
    for joined in &both {
        assert!(joined.text.contains("The very end."), "{both:?}");
    }
}

#[test]
fn clear_rewordings_between_unchanged_points_keep_the_ticks() {
    let base = "# Work\n- before\n- [ ] check the build\n- middle\n- [ ] write the notes\n- after\n# Later\n- tomorrow\n";
    let changed = base
        .replace("build", "new build")
        .replace("notes", "release notes");
    let ticked = base.replace("[ ]", "[x]").replace("tomorrow", "next week");
    let wanted = changed
        .replace("[ ]", "[x]")
        .replace("tomorrow", "next week");
    joins(base, &changed, &ticked, &wanted);
    joins(base, &ticked, &changed, &wanted);
}

#[test]
fn an_intact_ticked_box_can_move_to_another_heading() {
    let base = "# Work\n- [x] check the build\n# Later\n- tomorrow\n";
    let moved = "# Work\n# Later\n- tomorrow\n- [x] check the build\n";
    let other = base.replace("tomorrow", "next week");
    let wanted = moved.replace("tomorrow", "next week");
    joins(base, moved, &other, &wanted);
    joins(base, &other, moved, &wanted);
}

#[test]
fn many_words_split_between_points_are_checked_together() {
    let lines = |line: fn(usize) -> String| (0..5_000).map(line).collect::<String>();
    let old = lines(|i| format!("- fix a{i}a w{i}w bug\n"));
    let kept = lines(|i| format!("- fix a{i}a bug\n"));
    let read = lines(|i| format!("- read w{i}w manual\n"));
    let write = lines(|i| format!("- write w{i}w notes\n"));
    let words = lines(|i| format!(" w{i}"));
    let limit = Duration::from_secs(if cfg!(debug_assertions) { 40 } else { 1 });
    for (base, kept, read, write) in [
        (
            format!("- [ ] publish\n{old}"),
            format!("- [ ] publish\n{kept}"),
            read,
            write,
        ),
        (
            format!("- [ ] keep1 keep2 keep3{words}\n- [ ] other\n"),
            "- [ ] keep1 keep2 keep3\n- [ ] other\n".into(),
            format!("- read{words}\n"),
            format!("- write{words}\n"),
        ),
    ] {
        let first = format!("{kept}{read}");
        let second = format!("{kept}{write}");
        let draft = Joined {
            text: format!("{first}{write}"),
            places: Vec::new(),
            second: Vec::new(),
        };
        let sides = [&base, &first, &second, &draft.text].map(|text| Side::of(text));
        let start = Instant::now();
        let wrong = super::check::look([&sides[0], &sides[1], &sides[2]], &draft, &sides[3]);
        assert_eq!(wrong.is_empty(), base.starts_with("- [ ] publish"));
        assert!(start.elapsed() < limit);
    }
}

#[test]
fn many_questions_can_be_put_together_in_one_pass() {
    let items: String = (0..15_360).map(|i| format!("- [ ] item {i}\n")).collect();
    let base = format!("{items}- [ ] target box\n");
    let second =
        items.replace("item ", "second item ") + "- [ ] target box reworded\n- [ ] extra\n";
    let limit = Duration::from_secs(if cfg!(debug_assertions) { 80 } else { 2 });
    for mut first in [items.replace("item ", "first item "), String::new()] {
        first += "- [x] target box\n";
        let start = Instant::now();
        let joined = join(&base, &first, &second);
        assert_eq!(joined.places.len(), 1);
        assert!(start.elapsed() < limit);
    }
}

#[test]
fn a_repeated_note_cannot_take_an_unrelated_question_away() {
    let base =
        "Old paragraph\n\nKeep this steady post here.\n\n- [ ] check the server\n\nRepeated note\n";
    let a = "Keep this steady post here.\n\n- [x] check the server\n\nRepeated note\n";
    let b = "Repeated note\n\nKeep this steady post here.\n\n- [ ] check the production server\n- [ ] extra task\n\nRepeated note\n";
    for joined in [join(base, a, b), join(base, b, a)] {
        assert!(
            joined.places.iter().any(|p| {
                p.was.as_deref() == Some("Old paragraph")
                    && [p.first.as_deref(), p.second.as_deref()].contains(&Some("Repeated note"))
            }),
            "{joined:?}"
        );
    }
}

#[test]
fn a_doubled_passage_needs_no_spaces_between_words() {
    for opening in [
        "日本語の長い文章がここにあります。とても大切な内容です。",
        "日本語の長い文章がここに",
    ] {
        let base = format!(
            "---\np3: words to take away here.\n---\n\n{opening} read waits page the 👍🏽 waits waits has\n\n## Middle\n\n## Still here\n\n## Again\n\nBelow.\n\nEnd.\n"
        );
        let a = base.replace("away here", "away right here");
        let b = format!(
            "new read waits page the 👍🏽 waits waits has\n\n## Middle\n\n## Still here\n\n## Again\n\n{opening}\n\nBelow.\n\nEnd.\n"
        );
        for joined in [join(&base, &a, &b), join(&base, &b, &a)] {
            assert_eq!(joined.text.matches(opening).count(), 1, "{joined:?}");
        }
    }
}

#[test]
fn taking_a_tick_or_a_box_away_leaves_the_next_tick_alone() {
    let base = "- [x] deploy\n- [ ] test\n";
    let b = "- [x] deploy\n- [x] test\n";
    for first in ["- [ ] deploy\n", ""] {
        let a = format!("{first}- [ ] test\n");
        let want = format!("{first}- [x] test\n");
        for joined in [join(base, &a, b), join(base, b, &a)] {
            assert_eq!(joined.text, want, "{joined:?}");
            assert!(joined.places.is_empty(), "{joined:?}");
        }
    }
}

#[test]
fn a_deep_point_in_a_question_is_still_a_point() {
    for list in ["- p\n  - c\n\t", "- p\n  - c\n    ", "10. p\n    "] {
        let base = format!("# Intro\n\nFirst.\n\n{list}- [ ] deep\n\n# End\n\nLast.\n");
        let a = base.replace("First.", "First a.").replace("[ ]", "[x]");
        let b = base.replace("Last.", "Last b.").replace("deep", "other");
        for joined in [join(&base, &a, &b), join(&base, &b, &a)] {
            assert!(
                joined.text.contains("First a.") && joined.text.contains("Last b."),
                "{joined:?}"
            );
            assert_eq!(joined.places.len(), 1, "{joined:?}");
            assert_eq!(
                joined.places[0].was.as_deref().unwrap().trim(),
                "- [ ] deep"
            );
        }
    }
}

#[test]
fn a_repeated_label_does_not_draw_the_middle_into_a_question() {
    let base = "# A\n- [ ] review\n\n# Middle\nText.\n\n# B\n- [ ] review\n";
    let a = base.replacen("review", "rewrite", 1);
    let b = base
        .replacen("[ ]", "[x]", 1)
        .replace("Text.", "Text edited.");
    for joined in [join(base, &a, &b), join(base, &b, &a)] {
        assert!(joined.text.contains("Text edited."), "{joined:?}");
        assert_eq!(joined.places.len(), 1, "{joined:?}");
        assert_eq!(
            joined.places[0].was.as_deref(),
            Some("- [ ] review"),
            "{joined:?}"
        );
    }
}

#[test]
fn each_writer_can_rename_a_different_heading() {
    let base = "# Alpha\n- [ ] one\n# Beta\n- [ ] two\n";
    let a = "# Alpha 1\n# Beta\n- [ ] two\n";
    let b = "# Alpha\n- [ ] one\n# Beta 2\n- [ ] two edited\n";
    let want = "# Alpha 1\n# Beta 2\n- [ ] two edited\n";
    for joined in [join(base, a, b), join(base, b, a)] {
        assert_eq!(joined.text, want, "{joined:?}");
        assert!(joined.places.is_empty(), "{joined:?}");
    }
}

#[test]
fn repeated_headings_do_not_replace_a_removed_one() {
    let notes = "# Notes\n\nFirst section text here.\n\n# Notes\n\nSecond section text here.\n";
    let base = format!("# Old\n\nOld text here.\n\n{notes}");
    let a = base.replace("# Old", "# Old updated");
    let b = format!("{notes}\n# Extra\n\nExtra text here.\n");
    for joined in [join(&base, &a, &b), join(&base, &b, &a)] {
        assert!(joined.text.contains(notes), "{joined:?}");
        assert!(
            joined.text.contains("# Extra\n\nExtra text here."),
            "{joined:?}"
        );
        assert!(
            joined
                .places
                .iter()
                .any(|p| p.was.as_deref() == Some("# Old")
                    && (p.first.is_none() || p.second.is_none())),
            "{joined:?}"
        );
    }
}

#[test]
fn a_box_after_a_byte_order_mark_keeps_its_label() {
    let page = Side::of("\u{feff}- [ ] buy milk");
    let part = &page.parts[0];
    assert!(
        matches!(
            part.kind,
            PieceKind::Item {
                tick: Some(false),
                ..
            }
        ),
        "{part:?}"
    );
    assert_eq!(super::places::words(part), "buy milk");
}

#[test]
fn a_box_followed_by_a_tab_keeps_its_label() {
    let page = Side::of("- [ ]\tbuy milk");
    let part = &page.parts[0];
    assert!(
        matches!(
            part.kind,
            PieceKind::Item {
                tick: Some(false),
                ..
            }
        ),
        "{part:?}"
    );
    assert_eq!(super::places::words(part), "buy milk");
}

#[test]
fn a_change_to_the_same_checked_point_still_needs_a_choice() {
    let base = "# A\n- [x] deploy\n# B\n- [ ] test\n";
    for a in [
        base.replace("[x]", "[ ]"),
        base.replace("- [x] deploy\n", ""),
    ] {
        for b in [
            base.replace("deploy", "deploy tonight"),
            "# A\n# B\n- [ ] test\n- [x] deploy\n".into(),
        ] {
            for joined in [join(base, &a, &b), join(base, &b, &a)] {
                assert!(
                    joined.places.iter().any(|p| [&p.first, &p.second]
                        .into_iter()
                        .flatten()
                        .any(|t| t.contains("deploy"))),
                    "{a:?} {b:?} {joined:?}"
                );
            }
        }
    }
}

#[test]
fn code_in_a_question_cannot_account_for_a_moved_tick() {
    let base = "# A\n- [x] deploy the app\n\n# B\nNote:\n\n    - [ ] code\n";
    let a = "# A\n- [ ] deploy the app\n\n# B\nNote:\n\n    - [ ] code a\n";
    let b = "# A\n\n# B\n- [x] deploy the app\n\nNote:\n\n    - [x] deploy the app\n";
    for joined in [join(base, a, b), join(base, b, a)] {
        assert!(
            joined.places.iter().any(|p| [&p.first, &p.second]
                .into_iter()
                .flatten()
                .any(|text| text.lines().any(|line| line == "- [x] deploy the app"))),
            "{joined:?}"
        );
    }
}

#[test]
fn shared_removals_count_once() {
    let base = "# A\n- [x] deploy\n- [x] deploy\n\n# B\n- [ ] test\n";
    let mut failed = Vec::new();
    for edit in ["- [ ] deploy\n", ""] {
        let a = base.replacen("- [x] deploy\n", edit, 1);
        let b = a.replace("[ ] test", "[x] test");
        for joined in [join(base, &a, &b), join(base, &b, &a)] {
            if joined.text != b || !joined.places.is_empty() {
                failed.push(joined);
            }
        }
    }
    assert!(failed.is_empty(), "{failed:?}");
}

#[test]
fn two_identical_ticks_under_different_headings() {
    let base = "# A\n- [ ] review\n\n# Middle\nText.\n\n# B\n- [x] review\n- [ ] other\n";
    let b = base
        .replacen("[ ] review", "[x] review", 1)
        .replace("Text.", "Text edited.");
    let mut failed = Vec::new();
    for edit in ["- [ ] rewrite\n", ""] {
        let a = base.replacen("- [ ] review\n", edit, 1);
        for joined in [join(base, &a, &b), join(base, &b, &a)] {
            if !joined.text.contains("Text edited.")
                || joined.places.len() != 1
                || joined.places[0]
                    .was
                    .as_deref()
                    .is_none_or(|was| was.contains("Middle"))
            {
                failed.push(joined);
            }
        }
    }
    assert!(failed.is_empty(), "{failed:?}");
}

#[test]
fn one_question_for_all_parts_inside_the_stretch() {
    let base = "# Keep\n- [ ] alpha item\n- [ ] beta item\n- [ ] check the server\n\n# End\nEnd paragraph.\n";
    let a = "# Keep\n- [x] check the server\n\n# End\nEnd paragraph.\n";
    let b = "# Keep\n- [ ] one new thing\n- [ ] two new things\n- [ ] three new things\n- [ ] check the production server\n- [ ] extra task\n\n# End\nEnd paragraph.\n";
    for joined in [join(base, a, b), join(base, b, a)] {
        let [place] = joined.places.as_slice() else {
            panic!("{joined:?}")
        };
        assert!(
            !place.was.as_deref().unwrap().contains("# End"),
            "{joined:?}"
        );
        assert!(
            [&place.first, &place.second]
                .into_iter()
                .flatten()
                .any(|s| s.contains("one new thing")
                    && s.contains("three new things")
                    && s.contains("extra task")),
            "{joined:?}"
        );
    }
}

#[test]
fn a_deep_box_beside_a_paragraph_stays_a_box() {
    let base = "# Intro\n\nFirst sentence here.\n\n- p\n  - c\n    - [ ] deep nested task\n\nOld paragraph text.\n\n# End\n\nLast sentence here.\n";
    let a = "# Intro\n\nFirst sentence here.\n\n- p\n  - c\n    - [ ] completely different work\n\n# End\n\nLast sentence edited.\n";
    let b = "# Intro\n\nFirst sentence edited.\n\n- p\n  - c\n    - [x] deep nested task\n\nNew paragraph text.\n\n# End\n\nLast sentence here.\n";
    for joined in [join(base, a, b), join(base, b, a)] {
        assert!(
            joined.text.contains("First sentence edited.")
                && joined.text.contains("Last sentence edited."),
            "{joined:?}"
        );
        assert_eq!(joined.places.len(), 1);
    }
}

#[test]
fn small_comparisons_can_find_the_last_box_of_a_long_list() {
    let mut lines = String::new();
    for (task, n) in [
        ("check alpha beta", 17),
        ("the gamma delta", 17),
        ("server epsilon zeta", 17),
        ("task", 14),
    ] {
        for i in 0..n {
            lines += &format!("- [ ] {task} {i}\n");
        }
    }
    let base = format!("{lines}- [ ] check the server special\n");
    let a = format!("{lines}- [ ] check the server\n- [ ] read special notes\n");
    let b = format!("{lines}- [ ] check the server\n- [ ] write special notes\n");
    for joined in [join(&base, &a, &b), join(&base, &b, &a)] {
        assert!(
            joined.places.is_empty()
                && joined.text.contains("write special notes")
                && joined.text.contains("read special notes"),
            "{joined:?}"
        );
    }
}

#[test]
fn a_box_followed_by_a_line_break_keeps_its_label() {
    let page = Side::of("- [ ]\nbuy milk");
    let part = &page.parts[0];
    assert!(
        matches!(
            part.kind,
            PieceKind::Item {
                tick: Some(false),
                ..
            }
        ),
        "{part:?}"
    );
    assert_eq!(super::places::words(part), "buy milk");
}

#[test]
fn a_heading_only_one_wrote_does_not_hide_the_other_answer() {
    let base = "- [ ] read the report\n";
    let first = "## Today\n";
    let second = "- [x] read the report again\n";
    for (a, b) in [(first, second), (second, first)] {
        asks(
            [base, a, b],
            a,
            [Some(base.trim()), Some(a.trim()), Some(b.trim())],
        );
    }
}

#[test]
fn a_numbered_point_that_absorbs_a_paragraph_cannot_shift_a_tick() {
    let base = "10. post item\n\n   paragraph after\n\n- !\n  - !\n    - child line one two three\n\nMid text.\n\n- p2\n  - c2\n\n# A\n- [x] deploy the app\n\n# B\n\n1. start task\n";
    let first = "11. post item\n\nparagraph first\n\n- !\n  - !\n    - child line one two four\n\nMid text first.\n\n# A\n- [ ] deploy the app\n\n# B\n\n2. start task\n";
    let second = "1. post item\n\nparagraph second\n\n- !\n  - !\n\nMid text.\n\n- p2\n  - c2\n    - child line one two three\n\n# A\n\n# B\n- [x] deploy the app\n\n5. start task\n";
    for (a, b, writer) in [(first, second, 1), (second, first, 0)] {
        let joined = join(base, a, b);
        assert!(
            joined.text.contains("# B\n- [x] deploy the app\n")
                || joined.places.iter().any(|p| [&p.first, &p.second][writer]
                    .as_ref()
                    .is_some_and(|s| s.lines().any(|l| l == "- [x] deploy the app"))),
            "{joined:?}"
        );
    }
}

#[test]
fn a_tick_under_another_heading_cannot_answer_for_a_moved_box() {
    let base = "# A\n+ [x] deploy the app\n\n# B\n- [x] deploy the app\n\n# C\n";
    let first = "# A\n\n# B\n- [ ] deploy the app\n\n# C\n+ [ ] deploy the web\n";
    let second = "# A\n* [x] deploy the app\n\n# B\n\n# C\n- [x] deploy the app\n";
    for (a, b, writer) in [(first, second, 1), (second, first, 0)] {
        let joined = join(base, a, b);
        assert!(
            joined.text.contains("# C\n- [x] deploy the app\n")
                || joined.places.iter().any(|p| [&p.first, &p.second][writer]
                    .as_ref()
                    .is_some_and(|s| s.lines().any(|l| l == "- [x] deploy the app"))),
            "{joined:?}"
        );
    }
}

#[test]
fn sparse_changes_near_the_end_of_a_long_list_keep_both_additions() {
    let mut lines = String::new();
    for words in ["alpha beta gamma", "delta epsilon zeta"] {
        for i in 0..350 {
            lines += &format!("- [ ] {words} {i}\n");
        }
    }
    let [mut base, mut a, mut b] = [lines.clone(), lines.clone(), lines];
    for j in 0..95 {
        base += &format!("- [ ] alpha delta special{j}\n");
        a += &format!("- [ ] alpha delta\n- [ ] read special{j} notes\n");
        b += &format!("- [ ] alpha delta\n- [ ] write special{j} notes\n");
    }
    for joined in [join(&base, &a, &b), join(&base, &b, &a)] {
        assert!(
            joined.places.is_empty(),
            "{} questions, first {:?}",
            joined.places.len(),
            joined.places.first().map(|p| p.piece)
        );
        assert_eq!(joined.text.matches("- [ ] alpha delta\n").count(), 95);
        for j in 0..95 {
            for verb in ["read", "write"] {
                assert_eq!(
                    joined
                        .text
                        .matches(&format!("- [ ] {verb} special{j} notes\n"))
                        .count(),
                    1
                );
            }
        }
    }
}

#[test]
fn a_question_about_code_does_not_hide_one_about_a_box_with_the_same_text() {
    let base = "- p\n  - c\n    - [ ] fix x bug\n\n# Example\n\n    - [ ] fix x bug\n\n# Notes\n";
    let a = "- p\n  - c\n    - [ ] other work\n\n# Example\n\n    example one\n\n# Notes\n- read x notes\n";
    let b = "- p\n  - c\n    - [ ] fix bug\n\n# Example\n\n    example two\n\n# Notes\n- write x docs\n";
    for joined in [join(base, a, b), join(base, b, a)] {
        assert_eq!(joined.places.len(), 2, "{joined:?}");
        assert!(
            joined
                .places
                .iter()
                .all(|p| p.was.as_deref() == Some("    - [ ] fix x bug"))
        );
        assert!(
            joined.text.contains("read x notes") && joined.text.contains("write x docs"),
            "{joined:?}"
        );
    }
}

#[test]
fn a_moved_tick_cannot_be_answered_under_another_heading_of_the_same_name() {
    for later in ["# Tasks", "## Tasks"] {
        let base =
            format!("# Tasks\n+ [x] deploy the app\n\n# Here\n- [x] deploy the app\n\n{later}\n");
        let a =
            format!("# Tasks\n\n# Here\n- [ ] deploy the app\n\n{later}\n+ [ ] deploy the web\n");
        let b =
            format!("# Tasks\n* [x] deploy the app\n\n# Here\n\n{later}\n- [x] deploy the app\n");
        for (first, second, writer) in [(&a, &b, 1), (&b, &a, 0)] {
            let joined = join(&base, first, second);
            let shown = joined.places.iter().any(|p| {
                [&p.first, &p.second][writer]
                    .as_ref()
                    .is_some_and(|s| s.lines().any(|l| l == "- [x] deploy the app"))
            });
            let kept = joined
                .text
                .rsplit_once(&format!("\n{later}\n"))
                .is_some_and(|(_, items)| items.lines().any(|l| l == "- [x] deploy the app"));
            assert!(shown || kept, "{joined:?}");
        }
    }
}

#[test]
fn origins_order_question_shows_both_ends_in_the_first_order() {
    let page = |order: &str| {
        let list: String = order.chars().map(|c| format!("- [ ] {c}\n")).collect();
        format!("## List\n\n{list}")
    };
    let [base, a, b] = ["MPQXY", "PQXYM", "MXPQY"].map(page);
    for (first, second) in [(&a, &b), (&b, &a)] {
        let saved = join(&base, first, second);
        if first == &b && saved.places.is_empty() {
            assert_eq!(saved.text, page("XPQYM"));
        } else {
            assert_eq!(saved.text, *first, "{saved:?}");
            assert_eq!(saved.places.len(), 1);
        }
        let draft = Joined {
            text: page("PQYMX"),
            places: vec![],
            second: vec![],
        };
        let joined = check_order(
            &base,
            first,
            second,
            draft,
            if first == &a {
                &[]
            } else {
                &[0, 2, 3, 4, 5, 1]
            },
        );
        let [place] = joined.places.as_slice() else {
            panic!("{joined:?}")
        };
        assert_eq!(joined.text, *first, "{joined:?}");
        assert_eq!(place.piece, Some(2));
        for (words, page) in [
            (&place.was, &base),
            (&place.first, first),
            (&place.second, second),
        ] {
            assert_eq!(
                words.as_deref(),
                page.trim_end().strip_prefix("## List\n\n")
            );
        }
    }
}

#[test]
fn origins_a_long_shuffle_doesnt_invent_a_reversal() {
    let page = |order: Vec<usize>| {
        let list: String = order.iter().map(|n| format!("- [ ] {n}\n")).collect();
        format!("## List\n\n{list}")
    };
    let base = page((0..=34).collect());
    let a = page((0..=32).rev().chain([33, 34]).collect());
    let b = page([34].into_iter().chain(0..34).collect());
    let want = page([34].into_iter().chain((0..=32).rev()).chain([33]).collect());
    let joined = join(&base, &a, &b);
    assert!(joined.places.is_empty(), "{joined:?}");
    assert_eq!(nonempty_lines(&joined.text), nonempty_lines(&want));
    // Both orders of 34 and the reversed block occur in the originals.
    let other = join(&base, &b, &a);
    assert!(other.places.is_empty(), "{other:?}");
    assert_eq!(other.text.matches("- [ ] 34\n").count(), 1);
    assert_eq!(
        nonempty_lines(&other.text.replace("- [ ] 34\n", "")),
        nonempty_lines(&a.replace("- [ ] 34\n", ""))
    );
}

#[test]
fn origins_an_edit_doesnt_follow_a_neighbour_both_moved() {
    let page = |order: &str| {
        let body: String = order
            .chars()
            .map(|c| format!("\np{c} has four words\n"))
            .collect();
        format!("## A\n\np2 has four words\n\n## B\n{body}")
    };
    let base = page("345").replace("p2", "p1 has four words\n\np2");
    let edit = |s: &str| s.replace("p5 has four words\n", "p5 has four words edited\n");
    let a = page("1345");
    let b = edit(&page("3415"));
    for (first, second) in [(&a, &b), (&b, &a)] {
        let joined = join(&base, first, second);
        assert!(joined.places.is_empty(), "{joined:?}");
        assert_eq!(nonempty_lines(&joined.text), nonempty_lines(&edit(first)));
    }
}

#[test]
fn origins_each_can_append_a_section() {
    for base in ["## Intro\n\nhello\n", "hello\n", ""] {
        let a = "## First section\n\none\n";
        let b = "## Second section\n\ntwo\n";
        for (first, second) in [(a, b), (b, a)] {
            let joined = join(
                base,
                &format!("{base}\n{first}"),
                &format!("{base}\n{second}"),
            );
            assert!(joined.places.is_empty(), "{joined:?}");
            assert_eq!(
                nonempty_lines(&joined.text),
                nonempty_lines(&format!("{base}{first}{second}"))
            );
        }
    }
}

#[test]
fn origins_a_new_intro_doesnt_change_which_line_was_edited() {
    same_lines_both_ways(
        "hello\n",
        "## Title\n\nhello\n",
        "intro\n\nhello edited\n",
        "intro\n\n## Title\n\nhello edited\n",
    );
    let base = "## Intro\n\nhello\n\n## S1\n\np1\n\np2\n\np3\n";
    let a = base.replace("p2", "### Part 2\n\np2");
    let edit = |s: &str| {
        s.replace("hello", "hello\n\nextra")
            .replace("p2", "p2 edited\n\nnote")
    };
    same_lines_both_ways(base, &a, &edit(base), &edit(&a));
}

#[test]
fn origins_two_splits_keep_a_note_beside_its_line() {
    let base = "## S1\n\np1\n\np2\n\np3\n";
    let a = base.replace("p2", "### Split\n\np2");
    let edit = |s: &str| {
        s.replace("p1", "### Details\n\np1")
            .replace("p2", "p2\n\nnote")
    };
    same_lines_both_ways(base, &a, &edit(base), &edit(&a));
}

#[test]
fn origins_only_the_disputed_copy_is_a_question() {
    let base =
        "## A\n\n- [ ] same\n- keep\n- [ ] same\n\nUnrelated paragraph.\n\n## B\n\n- [ ] same\n";
    let a = base.replace("keep\n- [ ]", "keep\n- [x]");
    let b = base
        .replace("keep\n- [ ] same", "keep")
        .replace("paragraph.", "paragraph edited.");
    let tick = Some("- [x] same");
    for (first, second, ours, theirs) in [(&a, &b, tick, None), (&b, &a, None, tick)] {
        asks(
            [base, first, second],
            &first.replace("paragraph.", "paragraph edited."),
            [Some("- [ ] same"), ours, theirs],
        );
    }
}

#[test]
fn origins_a_paragraph_can_have_the_words_of_a_new_heading() {
    let base = "## A\n\nNotes\n\np1\n\np2\n";
    let a = base.replace("p2", "## Notes\n\np2");
    let edit = |s: &str| s.replacen("Notes", "Notes\n\nnew", 1);
    same_lines_both_ways(base, &a, &edit(base), &edit(&a));
    let base = "## A\n\nintro\n\n- [ ] task 1\n\n## B\n\n- [ ] task 2\n";
    let a = base.replacen("[ ]", "[x]", 1) + "\n## Notes\n\n- [ ] task 3\n";
    same_lines_both_ways(
        base,
        &a,
        &base.replace("intro", "Notes"),
        &a.replace("intro", "Notes"),
    );
}

#[test]
fn origins_an_extra_copy_cant_hide_a_disputed_move() {
    let base = "# A\n\nnote\n\n# B\n\nleft\n\n# C\n\nright\n\n# D\n\nnote\n";
    let moved = |after: &str| {
        base.replacen("note\n\n", "", 1)
            .replace(after, &format!("{after}\n\nnote"))
    };
    let a = moved("left") + "\nnote\n";
    let b = moved("right");
    for (first, second) in [(&a, &b), (&b, &a)] {
        let saved = join(base, first, second);
        assert_eq!(saved.places.len(), 1, "{saved:?}");
        assert_eq!(saved.text.matches("note").count(), 3, "{saved:?}");
        assert!(
            saved.places[0].first.is_some() && saved.places[0].second.is_some(),
            "{saved:?}"
        );
        let draft = Joined {
            text: a.clone(),
            places: vec![],
            second: vec![],
        };
        let joined = check_order(
            base,
            first,
            second,
            draft,
            if first == &a {
                &[]
            } else {
                &[0, 1, 2, 5, 3, 4, 6, 7, 8]
            },
        );
        let [place] = joined.places.as_slice() else {
            panic!("{joined:?}")
        };
        assert!(!place.first.as_ref().unwrap().contains("# D"), "{joined:?}");
        assert!(
            !place.second.as_ref().unwrap().contains("# D"),
            "{joined:?}"
        );
        assert_eq!(joined.text.matches("note").count(), 3);
        assert!(joined.text.contains(place.first.as_ref().unwrap()));
    }
}

#[test]
fn origins_inserting_before_many_removed_lines_takes_one_walk() {
    let n = if cfg!(debug_assertions) {
        2_000
    } else {
        50_000
    };
    let lines = |letter| {
        (0..n)
            .map(|i| format!("\n{letter}{i}\n"))
            .collect::<String>()
    };
    let a = "## A\n";
    let old = lines('p');
    let want = format!("{a}{}", lines('n'));
    let base = format!("{a}{old}");
    let b = format!("{want}{old}");
    for (first, second) in [(a, b.as_str()), (b.as_str(), a)] {
        let start = Instant::now();
        let joined = join(&base, first, second);
        let elapsed = start.elapsed();
        println!("{n} removals and additions in {elapsed:?}");
        assert!(joined.places.is_empty() && joined.text == want);
        assert!(
            cfg!(debug_assertions) || elapsed < Duration::from_secs(1),
            "{elapsed:?}"
        );
    }
}

#[test]
fn origins_a_heading_clash_can_use_a_removed_title() {
    let base = "## Keep\n\nk1\n\n## Old\n\no1\n\n## Gone\n\ng1\n";
    let a = "## Keep\n\nk1\n\n## First\n\no1\n";
    let b = base.replace("## Old", "## Gone");
    for (first, second, ours, theirs) in [
        (a, b.as_str(), "## First", "## Gone"),
        (b.as_str(), a, "## Gone", "## First"),
    ] {
        asks(
            [base, first, second],
            &a.replace("## First", ours),
            [Some("## Old"), Some(ours), Some(theirs)],
        );
    }
}

#[test]
fn origins_check_the_numbers_and_keep_the_neighbouring_edits() {
    let base = "head\n\nleft\n\nfirst\n\nsecond\n\nright\n\ntail\n";
    let a = base.replace("head", "start").replace("first", "one");
    let b = base.replace("left", "before").replace("right", "after");
    for (first, second) in [(&a, &b), (&b, &a)] {
        let (mut draft, sources) = super::join::propose(base, first, second);
        let keep = draft
            .text
            .replace("one", if first == &a { "one" } else { "first" });
        draft.text = draft.text.replace("one", "invented");
        let joined = super::join::checked(base, first, second, draft, sources);
        assert_eq!(joined.places.len(), 1, "{joined:?}");
        assert_eq!(joined.text, keep, "{joined:?}");
        let (draft, mut sources) = super::join::propose(base, first, second);
        sources.rows[2][0] = Some(3);
        sources.rows[3][0] = Some(2);
        let joined = super::join::checked(base, first, second, draft, sources);
        assert!(!joined.places.is_empty(), "{joined:?}");
    }
}

#[test]
fn origins_cannot_restore_a_deletion_or_choose_between_two_edits() {
    let base = "start\n\nold\n\nend\n";
    for (a, b) in [
        (base.to_owned(), "start\n\nend\n".to_owned()),
        (base.replace("old", "one"), base.replace("old", "two")),
    ] {
        for (first, second) in [(&a, &b), (&b, &a)] {
            let pages = [base, first, second, &a].map(Side::of);
            let mut sources = super::law::Sources::default();
            for i in 0..3 {
                let [x, y] = [first, second].map(|s| {
                    if s.contains("old") || s.contains("one") || s.contains("two") {
                        Some(i)
                    } else {
                        [Some(0), None, Some(1)][i]
                    }
                });
                sources.old.push([x, y]);
                sources.rows.push([Some(i), x, y]);
            }
            assert!(
                super::law::wrong(pages.each_ref(), &[], &sources).is_some(),
                "{first:?} {second:?}"
            );
        }
    }
}

#[test]
fn origins_a_question_in_the_middle_keeps_both_additions() {
    let base = "old words here\n";
    let a = "edited words here\n";
    let b = "new beginning\n\nold words here\n\nnew ending\n";
    for (first, second, middle) in [(a, b, "edited words here"), (b, a, "old words here")] {
        let (mut draft, sources) = super::join::propose(base, first, second);
        assert!(draft.places.is_empty(), "{draft:?}");
        draft.text = draft.text.replace("edited words here", "invented");
        let joined = super::join::checked(base, first, second, draft, sources);
        assert_eq!(
            joined.text,
            b.replace("old words here", middle),
            "{joined:?}"
        );
        let [place] = joined.places.as_slice() else {
            panic!("{joined:?}")
        };
        assert_eq!(place.first.as_deref(), Some(middle));
        assert_eq!(place.was.as_deref(), Some("old words here"));
    }
}
