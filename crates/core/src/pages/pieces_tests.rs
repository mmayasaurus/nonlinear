//! Where a piece ends, and that the pieces are always the whole text.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use super::pieces::PieceKind::{self, Code, Gap, Heading, Html, Property, Row, Rule, Text};
use super::pieces::{Piece, pieces};
use super::random_tests::{Dice, rounds};
use super::samples::SAMPLES;

fn point(depth: u8) -> PieceKind {
    PieceKind::Item { depth, tick: None }
}

fn task(depth: u8, tick: bool) -> PieceKind {
    PieceKind::Item {
        depth,
        tick: Some(tick),
    }
}

/// Without the blank lines.
fn kinds(text: &str) -> Vec<(PieceKind, &str)> {
    let all = pieces(text).into_iter();
    all.filter(|piece| piece.kind != Gap)
        .map(|piece| (piece.kind, text[piece.from..piece.to].trim_end()))
        .collect()
}

fn whole(text: &str) {
    let all = pieces(text);
    let mut at = 0;
    for Piece { from, to, kind } in &all {
        assert_eq!(*from, at, "a hole in {text:?}");
        assert!(to > from, "an empty piece in {text:?}");
        let words = &text[*from..*to];
        let is_blank = words
            .chars()
            .all(|letter| matches!(letter, ' ' | '\t' | '>' | '\r' | '\n'));
        // A `>` that is indented far enough is a word, or code.
        let is_indented = words.contains("    ") || words.contains('\t');
        let fits = (*kind == Gap) == is_blank || is_blank && is_indented;
        assert!(fits, "{words:?} in {text:?}");
        at = *to;
    }
    assert_eq!(at, text.len(), "{text:?}");
    let mut gaps = all.windows(2).filter(|two| two[0].kind == Gap);
    assert!(gaps.all(|two| two[1].kind != Gap), "{text:?}");
}

#[test]
fn the_pieces_are_the_whole_text() {
    for sample in SAMPLES {
        whole(sample);
        whole(&sample.replace('\n', "\r\n"));
        // Each beginning of it, as if somebody were typing.
        for (at, _) in sample.char_indices() {
            whole(&sample[..at]);
        }
    }
    let mut dice = Dice::new("the_pieces_are_the_whole_text");
    for _ in 0..rounds(5_000) {
        whole(&dice.scribble());
    }
}

#[test]
fn each_kind_of_piece_is_known() {
    let page = "---\ntitle: A\ntags:\n  - one\n---\n# Name\n\nWords\nover two lines.\n\n---\n\n\
                | a | b |\n|---|---|\n| 1 | 2 |\n\n<div>\n\n```\ncode\n```\n";
    assert_eq!(
        kinds(page),
        [
            (Property, "---"),
            (Property, "title: A"),
            (Property, "tags:\n  - one"),
            (Property, "---"),
            (Heading(1), "# Name"),
            (Text, "Words\nover two lines."),
            (Rule, "---"),
            (Row, "| a | b |\n|---|---|"),
            (Row, "| 1 | 2 |"),
            (Html, "<div>"),
            (Code, "```\ncode\n```"),
        ]
    );
}

#[test]
fn a_point_is_a_piece_without_the_points_under_it() {
    let list = "- one\n\n  more of it\n  - [ ] below\n    - [x] deeper\n\n  after\n- two\n";
    assert_eq!(
        kinds(list),
        [
            (point(0), "- one\n\n  more of it"),
            (task(1, false), "  - [ ] below"),
            (task(2, true), "    - [x] deeper"),
            (Text, "  after"),
            (point(0), "- two"),
        ]
    );
    // Two on one line are one piece, as the outer one.
    assert_eq!(
        kinds("- - a\n  - b\n"),
        [(point(0), "- - a"), (point(1), "  - b")]
    );
}

#[test]
fn a_list_in_a_quote_in_a_list() {
    assert_eq!(
        kinds("- a\n  > - b\n  >\n  >   more\n  > - c\n- d\n"),
        [
            (point(0), "- a"),
            (point(1), "  > - b\n  >\n  >   more"),
            (point(1), "  > - c"),
            (point(0), "- d"),
        ]
    );
}

#[test]
fn a_block_in_a_callout_is_a_piece() {
    assert_eq!(
        kinds("> [!note] Title\n> Words.\n>\n> - a\n"),
        [
            (Text, "> [!note] Title"),
            (Text, "> Words."),
            (point(0), "> - a"),
        ]
    );
}

#[test]
fn a_code_block_with_blank_lines_is_one_piece() {
    let code = "```\na\n\n---\n\n- b\n```";
    assert_eq!(
        kinds(&format!("x\n\n{code}\n\ny\n")),
        [(Text, "x"), (Code, code), (Text, "y")]
    );
    // One that is never closed goes to the end.
    assert_eq!(
        kinds("x\n\n```\na\n\n---\n\n- b\n\n"),
        [(Text, "x"), (Code, "```\na\n\n---\n\n- b")]
    );
}

#[test]
fn a_bar_in_code_ends_no_row() {
    assert_eq!(
        kinds("| a | b |\n|---|---|\n| `x \\| y` | 2 |\n"),
        [(Row, "| a | b |\n|---|---|"), (Row, "| `x \\| y` | 2 |")]
    );
}

#[test]
fn a_huge_line_and_a_deep_nest_are_cut_too() {
    let deep = (0..1_000).fold(String::new(), |all, i| all + &"  ".repeat(i) + "- a\n");
    for text in [
        "word ".repeat(200_000),
        "日本語。".repeat(80_000),
        ">".repeat(100_000),
        "- ".repeat(100_000),
        "[".repeat(100_000),
        deep,
    ] {
        whole(&text);
    }
}

#[test]
fn blank_lines_at_the_end_belong_to_nothing() {
    for text in [
        "```\ncode\n\n\n",
        "- a point\n\n\n",
        "<div>\nwords\n\n",
        "    code\n\n\n",
    ] {
        let last = pieces(text).pop().expect("there is a last piece");
        assert_eq!(last.kind, PieceKind::Gap, "{text:?}");
    }
}
