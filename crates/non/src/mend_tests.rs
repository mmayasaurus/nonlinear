use super::{LONGEST, Mending};

/// What comes out of pieces.
fn mended(pieces: &[&[u8]]) -> Vec<u8> {
    let (mut mending, mut mended) = (Mending::default(), Vec::new());
    for piece in pieces {
        mending.feed(piece, &mut mended);
    }
    mending.end(&mut mended);
    mended
}

/// Whatever a line holds, and what has to come of it.
const LINES: [(&[u8], &[u8]); 21] = [
    (b"{\"a\": [1, true]}\n", b"{\"a\": [1, true]}\n"),
    (
        "\"Größe \u{1f600} \u{fffd}\"\n".as_bytes(),
        "\"Größe \u{1f600} \u{fffd}\"\n".as_bytes(),
    ),
    // Whole ones stay, in either kind of letters.
    (
        br#""\ud83d\ude00\uD83D\uDE00 \u00e9\n""#,
        br#""\ud83d\ude00\uD83D\uDE00 \u00e9\n""#,
    ),
    // Halves: the first, the second, both in the wrong order, and one before a whole one.
    (br#""half \ud83d""#, br#""half \ufffd""#),
    (br#""half \uDE00""#, br#""half \ufffd""#),
    (br#""\ude00\ud83d""#, br#""\ufffd\ufffd""#),
    (br#""\ud83d\ud83d\ude00""#, br#""\ufffd\ud83d\ude00""#),
    (br#""\ud83d\u0041\ud83dA""#, br#""\ufffd\u0041\ufffdA""#),
    (br#""\ud83d\n\ud83d\\ude00""#, br#""\ufffd\n\ufffd\\ude00""#),
    // Somebody writes about escapes. That is text.
    (br#""\\ud83d \\\\ud83d""#, br#""\\ud83d \\\\ud83d""#),
    (br#""\\\ud83d""#, br#""\\\ufffd""#),
    // At the end of a line nothing goes on.
    (b"\\ud83d\n\\ude00\n", b"\\ufffd\n\\ufffd\n"),
    (b"\\ud8\n\\u\n\\\n", b"\\ud8\n\\u\n\\\n"),
    (b"\\ud83d", b"\\ufffd"),
    (b"\\", b"\\"),
    // What isn't UTF-8.
    (b"\"\xff\"\n", "\"\u{fffd}\"\n".as_bytes()),
    (b"\xe2\x82\n\xe2\x82", "\u{fffd}\n\u{fffd}".as_bytes()),
    (b"\xf0\x9f\x98\"", "\u{fffd}\"".as_bytes()),
    // Half of an emoji written as if it were a character of its own.
    (b"\xed\xa0\xbd", "\u{fffd}\u{fffd}\u{fffd}".as_bytes()),
    (b"\\\xff\\\xe2\x82\xac", "\\\u{fffd}\\\u{20ac}".as_bytes()),
    (b"", b""),
];

fn shown(bytes: &[u8]) -> String {
    bytes.escape_ascii().to_string()
}

#[test]
fn only_halves_are_replaced() {
    for (line, expected) in LINES {
        assert_eq!(shown(&mended(&[line])), shown(expected), "{}", shown(line));
    }
}

#[test]
fn it_doesnt_matter_where_the_pieces_are_cut() {
    let all: Vec<u8> = LINES
        .iter()
        .flat_map(|(line, _)| [line, &b"\n"[..]].concat())
        .collect();
    let whole = mended(&[&all]);
    for at in 0..=all.len() {
        let (first, second) = all.split_at(at);
        assert_eq!(shown(&mended(&[first, second])), shown(&whole), "{at}");
    }
    let bytes: Vec<&[u8]> = all.chunks(1).collect();
    assert_eq!(shown(&mended(&bytes)), shown(&whole));
}

/// However long a line is, no more of it is kept than it takes to decide about its end.
#[test]
fn hardly_anything_is_held_back() {
    let line: Vec<u8> = LINES.iter().flat_map(|(line, _)| line.to_vec()).collect();
    let line = [line, "word \u{1f600} \\ud83d".repeat(100).into_bytes()].concat();
    for length in 1..=40 {
        let (mut mending, mut mended) = (Mending::default(), Vec::new());
        for piece in line.chunks(length) {
            mending.feed(piece, &mut mended);
            assert!(mending.held.len() < LONGEST, "{length}");
        }
    }
}

/// Whoever sends a line waits for the answer, and sends nothing more until then.
#[test]
fn a_line_that_ended_is_never_held_back() {
    for (line, _) in LINES {
        let (mut mending, mut mended) = (Mending::default(), Vec::new());
        mending.feed(&[line, b"\n"].concat(), &mut mended);
        assert_eq!(mended.last(), Some(&b'\n'), "{}", shown(line));
        assert!(mending.held.is_empty(), "{}", shown(line));
    }
}
