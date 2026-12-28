use std::io::{self, Write};

use serde_json::{Value, json};

use super::{What, as_text, ascii, write};

fn text(text: &str) -> String {
    let mut to = Vec::new();
    write(&mut to, What::Text(text)).unwrap();
    String::from_utf8(to).unwrap()
}

fn json(value: &Value) -> String {
    let mut to = Vec::new();
    write(&mut to, What::Json(value)).unwrap();
    String::from_utf8(to).unwrap()
}

/// One of each kind that can't be taken for what it looks like.
const HIDDEN: [char; 16] = [
    '\u{1b}',
    '\u{7}',
    '\u{8}',
    '\r',
    '\u{b}',
    '\u{7f}',
    '\u{85}',
    '\u{9b}',
    '\u{2028}',
    '\u{2029}',
    '\u{200b}',
    '\u{feff}',
    '\u{ad}',
    '\u{202e}',
    '\u{2066}',
    '\u{e0041}',
];

#[test]
fn what_could_hide_something_shows_that_it_is_there() {
    for c in HIDDEN {
        assert_eq!(text(&format!("a{c}b")), "a\u{fffd}b\n", "{c:?}");
        assert_eq!(
            text(&format!("{c}b\n{c}")),
            "\u{fffd}b\n\u{fffd}\n",
            "{c:?}"
        );
    }
    // A color, and the title of a window.
    assert_eq!(text("\u{1b}[31mred"), "\u{fffd}[31mred\n");
    assert_eq!(text("\u{1b}]0;x\u{7}"), "\u{fffd}]0;x\u{fffd}\n");
    // Joiners and selectors where nothing needs one, also as the first of a line.
    assert_eq!(text("a\u{200d}b\u{fe0f}"), "a\u{fffd}b\u{fffd}\n");
    assert_eq!(text("\u{200d}\n\u{fe0f}x"), "\u{fffd}\n\u{fffd}x\n");
}

/// Inside of JSON a character that hides something would be written as an escape, and
/// come out again as it was where somebody reads it.
#[test]
fn what_goes_out_inside_of_json_hides_nothing_either() {
    for c in HIDDEN {
        let shown = as_text(&format!("a{c}b\n{c}"));
        assert_eq!(shown, "a\u{fffd}b\n\u{fffd}", "{c:?}");
    }
    for kept in [
        "",
        "plain",
        "two\nlines\n",
        "tab\t",
        "\u{fc}ber \u{1f469}\u{200d}\u{1f4bb}",
    ] {
        assert_eq!(as_text(kept), kept);
    }
}

#[test]
fn everything_else_stays() {
    for kept in [
        "plain",
        "two\nlines\n\n\tand a tab",
        "café, 日本語, \u{645}\u{6cc}\u{200c}\u{62e}\u{648}\u{627}\u{647}\u{645}",
        "👩\u{200d}💻 1\u{fe0f}\u{20e3} \u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}",
    ] {
        assert_eq!(text(kept), format!("{kept}\n"));
    }
    // It ends with one line break, whether or not the text has one.
    assert_eq!(text("one\n"), "one\n");
    assert_eq!(text(""), "\n");
}

#[test]
fn json_keeps_everything_and_shows_what_is_hidden() {
    for c in HIDDEN {
        for before in ["", "a", "\"", "\n", "é"] {
            let value = json!({ "title": format!("{before}{c}b") });
            let written = json(&value);
            assert!(!written.trim_end().contains(c), "{c:?}: {written}");
            assert_eq!(serde_json::from_str::<Value>(&written).unwrap(), value);
        }
    }
    let value = json!(["a\u{200d}", "\u{200d}", "\u{e0041}é👩\u{200d}💻", { "\u{202e}": 1 }]);
    let written = json(&value);
    assert_eq!(
        written,
        "[\"a\\u200d\",\"\\u200d\",\"\\udb40\\udc41é👩\u{200d}💻\",{\"\\u202e\":1}]\n"
    );
    assert_eq!(serde_json::from_str::<Value>(&written).unwrap(), value);
}

#[test]
fn a_header_gets_nothing_but_plain_characters() {
    let value = json!({ "folder": "/work/é \u{7f}\u{1f3f4}\n\"" });
    let written = ascii(&value).unwrap();
    assert_eq!(
        written,
        r#"{"folder":"/work/\u00e9 \u007f\ud83c\udff4\n\""}"#
    );
    assert_eq!(serde_json::from_str::<Value>(&written).unwrap(), value);
}

#[test]
fn trouble_with_writing_is_given_back() {
    struct Full;
    impl Write for Full {
        fn write(&mut self, _: &[u8]) -> io::Result<usize> {
            Err(io::ErrorKind::StorageFull.into())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }
    for what in [What::Text("x"), What::Json(&json!(1))] {
        let error = write(Full, what).unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::StorageFull);
    }
}
