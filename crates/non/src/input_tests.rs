use std::ffi::OsString;

use nonlinear_wire::MAX_CALL;

use super::{dashes, read};
use crate::args;

/// How many places of a command line are filled from standard input.
fn filled(words: &[&str]) -> usize {
    let words: Vec<OsString> = words.iter().map(OsString::from).collect();
    let mut read = args::read(&words).unwrap_or_else(|why| panic!("{words:?}: {why:?}"));
    dashes(&mut read.cli.command, read.dash_is_text).len()
}

#[test]
fn a_dash_stands_for_standard_input_wherever_text_is_kept() {
    for words in [
        &["comment", "TST-1", "-"][..],
        &["note", "4", "-"],
        &["note", "new", "--canvas", "1", "-"],
        &["canvas", "draw", "1", "--seen", "1", "-"],
        &["resolve", "TST-1", "-"],
        &["done", "TST-1", "-"],
        &["unclaim", "TST-1", "-"],
        &["stuck", "TST-1", "-"],
        &["ask", "answered", "TST-1", "-"],
        &["prove", "TST-1", "-", "--line", "1"],
        &["check", "TST-1", "--pass", "-"],
        &["check", "TST-1", "--fail", "-"],
        &["ask", "TST-1", "-"],
        &["ask", "TST-1", "Which?", "--choice", "a", "--choice", "-"],
        &["ask", "TST-1", "Which?", "--pick", "-"],
        &["ask", "TST-1", "Which?", "--reason", "-"],
        &["ask", "TST-1", "Which?", "--meanwhile", "-"],
        &["pr", "--text", "-"],
        &["create", "-"],
        &["create", "--from", "-"],
        &["create", "A title", "--desc", "-"],
        &["create", "A title", "--done-means", "-"],
        &["handoff", "TST-1", "--tried", "-"],
        &["handoff", "TST-1", "--works", "-"],
        &["handoff", "TST-1", "--next", "-"],
        &["learn", "-", "--source", "TST-1"],
        &["edit", "TST-1", "--title", "-"],
        &["edit", "TST-1", "--desc", "-"],
    ] {
        assert_eq!(filled(words), 1, "{words:?}");
    }
    for words in [
        &["comment", "TST-1", "a", "-", "b"][..],
        &["comment", "TST-1", "--", "-"],
        &["note", "4", "--", "-"],
        &["note", "new", "--canvas", "1", "--", "-"],
        &["canvas", "draw", "1", "--seen", "1", "--", "-"],
        &["comment", "TST-1", "--", "a", "-"],
        &["comment", "TST-1", "- a list"],
        &["prove", "TST-1", "--", "-"],
        &["search", "-", "x"],
    ] {
        assert_eq!(filled(words), 0, "{words:?}");
    }
    let twice = ["handoff", "TST-1", "--tried", "-", "--next", "-"];
    assert_eq!(filled(&twice), 2);
}

#[test]
fn what_comes_is_kept_but_for_one_line_break_at_the_end() {
    for (given, kept) in [
        ("", ""),
        ("\n", ""),
        ("one", "one"),
        ("one\n", "one"),
        ("one\r\n", "one"),
        ("one\n\n", "one\n"),
        (" one\r\r\n", " one\r"),
        ("\u{feff}é\0\n", "\u{feff}é\0"),
    ] {
        assert_eq!(read(given.as_bytes(), "non").unwrap(), kept, "{given:?}");
    }
    assert!(read(&b"caf\xe9"[..], "non").unwrap_err().contains("UTF-8"));
    let most = vec![b'x'; MAX_CALL];
    assert_eq!(read(&most[..], "non").unwrap().len(), MAX_CALL);
    let why = read(&[most, vec![b'x']].concat()[..], "non --practice").unwrap_err();
    assert!(why.contains("more than 5.2 MB"), "{why}");
    assert!(why.contains("non --practice attach"));
}

#[test]
fn only_somebody_who_types_it_by_hand_is_told_how_to_end_it() {
    assert!(super::hint(true, false).unwrap().contains("Ctrl-D"));
    for (terminal, quietly) in [(true, true), (false, false), (false, true)] {
        assert_eq!(super::hint(terminal, quietly), None);
    }
}
