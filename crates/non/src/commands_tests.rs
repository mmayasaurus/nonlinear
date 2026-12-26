use super::for_a_shell;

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
