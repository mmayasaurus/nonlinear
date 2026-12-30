//! The last look gets joined texts that are wrong, one for each thing that it has to notice.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use super::check::look;
use super::compare::Side;
use super::join::{Joined, Place, join};
use super::pieces::{PieceKind, pieces};
use super::random_tests::pairs;

/// Whether something is wrong with this text, if these places are named with it.
fn is_wrong([base, first, second]: [&str; 3], text: &str, places: &[Place]) -> bool {
    let joined = Joined {
        text: text.to_owned(),
        places: places.to_vec(),
        second: Vec::new(),
    };
    let sides = [base, first, second].map(Side::of);
    let [base, first, second] = &sides;
    !look([base, first, second], &joined, &Side::of(text)).is_empty()
}

fn place(was: &str, first: &str, second: &str, at: [usize; 2]) -> Place {
    let some = |words: &str| (!words.is_empty()).then(|| words.to_owned());
    Place {
        parts: [0, 1].map(|i| {
            if [first, second][i].is_empty() {
                vec![]
            } else {
                vec![at[i]]
            }
        }),
        piece: None,
        was: some(was),
        first: some(first),
        second: some(second),
    }
}

/// The right text passes, and the wrong one doesn't.
fn tells(sides: [&str; 3], right: &str, wrong: &str) {
    assert!(!is_wrong(sides, right, &[]), "{right:?} is right");
    assert!(is_wrong(sides, wrong, &[]), "{wrong:?} is wrong");
}

#[test]
fn a_piece_that_is_gone_is_noticed() {
    // What the second one wrote.
    tells(
        ["a\n\nb\n", "a 1\n\nb\n", "a\n\nb\n\nnew\n"],
        "a 1\n\nb\n\nnew\n",
        "a 1\n\nb\n",
    );
    // What nobody touched.
    tells(
        ["a\n\nb\n\nc\n", "a 1\n\nb\n\nc\n", "a\n\nb\n\nc 2\n"],
        "a 1\n\nb\n\nc 2\n",
        "a 1\n\nc 2\n",
    );
}

#[test]
fn equal_pieces_are_counted() {
    let table = |rows: [&str; 3]| {
        let rows = rows.map(|row| format!("| {row} |\n"));
        format!("| when |\n|---|\n{}", rows.concat())
    };
    let base = table(["early", "later", "never"]);
    let first = table(["-", "later", "never"]);
    let second = table(["early", "later", "-"]);
    let right = table(["-", "later", "-"]);
    let wrong = right.replacen("| - |\n", "", 1);
    tells([&base, &first, &second], &right, &wrong);
    // Three equal rows are three.
    let base = table(["-", "-", "-"]) + "\nend\n";
    let (first, second) = (base.clone() + "\nn\n", base.replace("end", "end 2"));
    let right = second.clone() + "\nn\n";
    let wrong = right.replacen("| - |\n", "", 1);
    tells([&base, &first, &second], &right, &wrong);
}

/// A mixture of both, or two that ran together.
#[test]
fn words_that_nobody_wrote_are_noticed() {
    let sides = ["a\n\nb\n", "a 1\n\nb\n", "a\n\nb 2\n"];
    tells(sides, "a 1\n\nb 2\n", "a 1\n\nb 2\n\na 1 b 2\n");
}

#[test]
fn a_lost_tick_is_noticed() {
    let page = |a: &str, b: &str| format!("- [{a}] Test\n- [{b}] Test\n");
    tells(
        [&page(" ", " "), &page("x", " "), &page(" ", "x")],
        &page("x", "x"),
        &page("x", " "),
    );
    // One ticked it, the other wrote other words. Neither is all that there has to be.
    let sides = ["- [ ] one two\n", "- [x] one two\n", "- [ ] one 2\n"];
    tells(sides, "- [x] one 2\n", "- [ ] one 2\n");
    let sides = [
        "- [ ] first box\n- [ ] box four\n- point five\n",
        "- [ ] first box\n- [x] box four\n- point five\n",
        "- new\n- [x] first box\n- [ ] box four seen\n",
    ];
    tells(
        sides,
        "- new\n- [x] first box\n- [x] box four seen\n",
        sides[2],
    );
}

#[test]
fn old_words_beside_the_new_ones_are_noticed() {
    tells(
        [
            "one two three\n\nend\n",
            "one two three\n\nend 1\n",
            "one two four\n\nend\n",
        ],
        "one two four\n\nend 1\n",
        "one two three\n\none two four\n\nend 1\n",
    );
    // Two that came in the stead of the same one, and no place.
    let sides = ["a\n\nold\n\nz\n", "a\n\nmine\n\nz\n", "a\n\nyours\n\nz\n"];
    let clash = place("old", "mine", "yours", [1, 1]);
    assert!(!is_wrong(sides, "a\n\nmine\n\nz\n", &[clash]));
    assert!(is_wrong(sides, "a\n\nmine\n\nz\n", &[]));
    assert!(is_wrong(sides, "a\n\nmine\n\nyours\n\nz\n", &[]));
}

#[test]
fn a_question_about_a_removal_counts_only_for_that_paragraph() {
    let sides = [
        "First.\n\nSecond.\n\nThird.\n",
        "Changed.\n\nSecond.\n\nChanged.\n",
        "Second changed.\n\n- new\n\nDifferent.\n",
    ];
    let removed = place("First.", "Changed.", "", [0, 0]);
    let third = place("Third.", "Changed.", "Different.", [2, 2]);
    let right = "Changed.\n\nSecond changed.\n\n- new\n\nChanged.\n";
    let wrong = format!("{right}\nDifferent.\n");
    assert!(is_wrong(sides, &wrong, std::slice::from_ref(&removed)));
    assert!(!is_wrong(sides, right, &[removed, third]));
}

#[test]
fn a_piece_that_is_back_is_noticed() {
    tells(
        ["a\n\nb\n\nc\n", "a\n\nb\n\nc 1\n", "a\n\nc\n"],
        "a\n\nc 1\n",
        "a\n\nb\n\nc 1\n",
    );
    // Also if the other side made something else of the same words.
    let sides = [
        "| a |\n|---|\n| 1 |\n",
        "| a |\n|---|\n",
        "| a |\n|---|\n\n| 1 |\n",
    ];
    assert!(is_wrong(sides, sides[2], &[]));
}

#[test]
fn an_order_that_nobody_had_is_noticed() {
    tells(
        ["a\n\nb\n\nc\n", "a 1\n\nb\n\nc\n", "a\n\nb\n\nc 2\n"],
        "a 1\n\nb\n\nc 2\n",
        "c 2\n\nb\n\na 1\n",
    );
    tells(
        ["a\n\nb\n\nc\n", "a\n\nb\n\nc\n\nd\n", "n\n\na\n\nb\n\nc\n"],
        "n\n\na\n\nb\n\nc\n\nd\n",
        "n\n\nb\n\na\n\nc\n\nd\n",
    );
}

#[test]
fn a_place_has_to_name_the_whole_piece() {
    // "it" is nowhere. A place has the word "quit", and that is another one.
    let sides = [
        "I quit now.\n\nend\n",
        "I quit today.\n\nend\n",
        "I quit soon.\n\nend\n\nit\n",
    ];
    let clash = place("I quit now.", "I quit today.", "I quit soon.", [0, 0]);
    let text = "I quit today.\n\nend\n";
    assert!(is_wrong(sides, text, std::slice::from_ref(&clash)));
    assert!(!is_wrong(
        sides,
        text,
        &[clash, place("", "", "it", [0, 2])]
    ));
    assert!(!is_wrong(
        sides,
        "I quit today.\n\nend\n\nit\n",
        &[place(
            "I quit now.",
            "I quit today.",
            "I quit soon.",
            [0, 0]
        )]
    ));
}

#[test]
fn what_the_join_makes_passes() {
    for (base, second) in pairs() {
        for first in [format!("{base}\n\nMine.\n"), format!("new\n\n{base}")] {
            let joined = join(base, &first, second);
            let all = pieces(&joined.text);
            let named = joined.places.iter().filter_map(|place| place.piece);
            for number in joined.second.iter().copied().chain(named) {
                assert_ne!(all[number as usize].kind, PieceKind::Gap);
            }
            // If everything was given up, the text is the first one's.
            assert!(
                joined.text == first
                    || !is_wrong([base, &first, second], &joined.text, &joined.places),
                "{base:?}\n{second:?}\n{joined:?}"
            );
        }
    }
}

#[test]
fn a_tick_on_new_words_only_counts_once() {
    let base = "- [ ] a\n- [ ] b\n";
    let ticked = "- [x] a\n- [x] b\n";
    let words = "- [ ] a 2\n- [ ] b 2\n";
    let right = "- [x] a 2\n- [x] b 2\n";
    let wrong = "- [x] a 2\n- [ ] b 2\n";
    for (a, b) in [(ticked, words), (words, ticked)] {
        tells([base, a, b], right, wrong);
    }
}

#[test]
fn a_new_box_by_the_one_who_ticked_cant_take_that_tick() {
    for (base, ticked, words, right, wrong) in [
        (
            "- [ ] a\n",
            "- [x] a\n- [x] b\n",
            "- [ ] a 2\n",
            "- [x] a 2\n- [x] b\n",
            "- [ ] a 2\n- [x] b\n",
        ),
        (
            "- [x] a\n",
            "- [ ] a\n- [ ] new\n",
            "- [x] a 2\n",
            "- [ ] a 2\n- [ ] new\n",
            "- [x] a 2\n- [ ] new\n",
        ),
    ] {
        for (a, b) in [(ticked, words), (words, ticked)] {
            tells([base, a, b], right, wrong);
        }
    }
}

#[test]
fn a_shared_rewrite_cannot_cancel_new_copies_above_it() {
    let base = "## Keep\n\nold\n\n## Work\n\none two three\n\nfour five red\n";
    let a = "## Keep\n\nold\n\n## Work\n\nnew words\n";
    let b = "## Keep\n\nnew\n\none two three\n\none two three\n\n## Work\n\nnew words\n";
    for (first, second) in [(a, b), (b, a)] {
        tells(
            [base, first, second],
            b,
            &b.replacen("one two three\n\n", "", 1),
        );
    }
}
