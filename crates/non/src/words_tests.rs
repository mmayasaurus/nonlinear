use std::time::Duration;

use nonlinear_wire::for_a_shell;

use super::{failed, summed_up};
use crate::args::Command;
use crate::client::{ClientError, PATIENCE};

#[test]
fn a_word_stays_one_word_in_a_shell() {
    for (word, written) in [
        ("voice", "voice"),
        ("src/a.rs", "src/a.rs"),
        ("café", "café"),
        ("voice input", "'voice input'"),
        ("$(date)", "'$(date)'"),
        ("it's", r"'it'\''s'"),
        ("", "''"),
    ] {
        assert_eq!(for_a_shell(word), written);
    }
}

#[test]
fn none_is_only_said_if_it_is_known() {
    for (got, unsure, untried, expected) in [
        (
            &[][..],
            &[][..],
            &["A-1", "A-2"][..],
            "You got none of them. These weren't tried: A-1, A-2.",
        ),
        (
            &[],
            &["A-1"],
            &["A-2"],
            "It isn't known whether you got A-1. These weren't tried: A-2.",
        ),
        (
            &["A-1", "A-2"],
            &["A-3"],
            &[],
            "You got A-1, A-2. It isn't known whether you got A-3.",
        ),
        (
            &["A-1"],
            &[],
            &["A-2"],
            "You got A-1. These weren't tried: A-2.",
        ),
    ] {
        assert_eq!(summed_up(got, unsure, untried), expected);
    }
}

#[test]
fn an_answer_that_never_comes_says_how_to_find_out() {
    let comment = Command::Comment {
        id: "TST-1".into(),
        text: vec!["Hello".into()],
    };
    assert_eq!(
        failed(ClientError::Late(PATIENCE), &comment).message,
        "Nonlinear hasn't answered for 60 seconds.\nIt isn't known whether that was done. Look \
         before you repeat it: non view TST-1"
    );
    let view = Command::View { id: "TST-1".into() };
    let briefly = ClientError::Late(Duration::from_millis(1_200));
    let said = failed(briefly, &view).message;
    assert!(
        said.starts_with("Nonlinear hasn't answered for 1 second.\n"),
        "{said}"
    );
    assert_eq!(
        failed(ClientError::Late(PATIENCE), &view).message,
        "Nonlinear hasn't answered for 60 seconds.\nThis only looks, so nothing was changed. Try \
         again in a moment."
    );
}
