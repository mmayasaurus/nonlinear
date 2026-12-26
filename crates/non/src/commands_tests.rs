use super::{for_a_shell, summed_up};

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
            None,
            &["A-1", "A-2"][..],
            "You got none of them. These weren't tried: A-1, A-2.",
        ),
        (
            &[],
            Some("A-1"),
            &["A-2"],
            "It isn't known whether you got A-1. These weren't tried: A-2.",
        ),
        (
            &["A-1", "A-2"],
            Some("A-3"),
            &[],
            "You got A-1, A-2. It isn't known whether you got A-3.",
        ),
        (
            &["A-1"],
            None,
            &["A-2"],
            "You got A-1. These weren't tried: A-2.",
        ),
    ] {
        assert_eq!(summed_up(got, unsure, untried), expected);
    }
}
