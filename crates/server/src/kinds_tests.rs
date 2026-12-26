//! What decides whether a file may be opened, apart from the names that are tried through
//! the door.

use super::{START, opens_as};

#[test]
fn a_text_that_is_longer_than_what_is_looked_at_is_still_text() {
    // The last letter that is looked at is cut in half.
    let mut text = vec![b'a'; START - 1];
    text.extend("\u{e4}".as_bytes());
    assert_eq!(opens_as("a.txt", &text[..START]), Some("txt"));
    // In a short one the same is a mistake, and so it is in the middle.
    assert_eq!(opens_as("a.txt", b"a\xc3"), None);
    text[10] = 0xc3;
    assert_eq!(opens_as("a.txt", &text[..START]), None);
}

#[test]
fn the_shortest_files_are_no_trouble() {
    for name in [
        "a.png", "a.webp", "a.heic", "a.mp3", "a.mov", "a.aac", "a.wav", "a.pdf",
    ] {
        for length in 0..12 {
            assert_eq!(
                opens_as(name, &b"\xff\0\0\0ftypheic"[..length]),
                None,
                "{name}"
            );
        }
    }
    for name in ["", ".", "..", "a", "a.", ".png"] {
        assert_eq!(opens_as(name, b"\x89PNG\r\n\x1a\n"), None, "{name}");
    }
}
