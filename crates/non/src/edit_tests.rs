use super::number_of;

#[test]
fn other_texts_have_another_number() {
    let number = number_of("One title", "One text");
    assert_eq!(number, number_of("One title", "One text"));
    for (title, description) in [
        ("One title", "One text "),
        ("One title", ""),
        ("one title", "One text"),
        // The same letters, but not in the same place.
        ("One titleOne", " text"),
        ("", "One titleOne text"),
    ] {
        assert_ne!(
            number_of(title, description),
            number,
            "{title}|{description}"
        );
    }
    // It stays so in a new version of `non`, because somebody can have read it before that.
    // Worked out by another program, from the first 4 bytes of the SHA-256.
    assert_eq!(number, 3430821354);
}
