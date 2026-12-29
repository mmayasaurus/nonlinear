//! What an editor writes in its own way gets its old form back, and what a person changed stays.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use super::samples::SAMPLES;
use super::spelling::{keep_spelling, means};

fn keeps(old: &str, new: &str, text: &str) {
    let kept = keep_spelling(old, new);
    assert_eq!(kept, text, "old {old:?}, new {new:?}");
    assert_eq!(means(&kept), means(new), "old {old:?}, new {new:?}");
}

#[test]
fn an_indent_and_a_list_mark_get_their_old_form_back() {
    let old = "- one\n  - below\n- two\n- [ ] three\n";
    // Only written in another way.
    keeps(old, "* one\n    * below\n* two\n* [ ] three\n", old);
    // One word is another one, one point is new, and one is ticked.
    keeps(
        old,
        "*   one\n    *   below 2\n    *   new\n*   two\n*   [x] three\n",
        "- one\n  - below 2\n  - new\n- two\n- [x] three\n",
    );
    // What belongs to a point goes along with it.
    keeps(
        "- one\n\n  more\n- two\n",
        "*   one\n\n    more 2\n*   two\n",
        "- one\n\n  more 2\n- two\n",
    );
    keeps(
        "1) one\n2) two\n",
        "1. one\n2. two 2\n",
        "1. one\n2. two 2\n",
    );
}

#[test]
fn a_table_and_a_heading_get_their_old_form_back() {
    let old = "Name\n====\n\n|a|b|\n|-|:-:|\n|1|`x`|\n|3|4|\n\n***\n\n~~~\ncode\n~~~\n";
    let new = "# Name\n\n| a | b |\n| - | :-: |\n| 1 | `x` |\n| 3 | 4 |\n\n---\n\n```\ncode\n```\n";
    keeps(old, new, old);
    keeps(
        old,
        &new.replace("| 3 | 4 |", "| 3 | 5 |"),
        &old.replace("|3|4|", "| 3 | 5 |"),
    );
}

#[test]
fn links_of_a_notes_program_get_their_old_form_back() {
    let old = "See [[How claims work]] ==now== and ^this\n\nother\n";
    let new = "See \\[\\[How claims work]] ==now== and ^this\n\nother 2\n";
    keeps(old, new, &old.replace("other", "other 2"));
}

#[test]
fn a_change_beyond_the_head_of_a_table_stays() {
    let old = "|a|b|\n|-|:-:|\n|one|two|three|\n|one|two|five|\n";
    let lined = "a | b\n--- | :---:\none | two | three\none | two | five\n";
    keeps(old, lined, old);
    for cell in ["four", "three | four", ""] {
        keeps(
            old,
            &lined.replace("three", cell),
            &old.replace("|one|two|three|", &format!("one | two | {cell}")),
        );
    }
    let short = old.replace("three|", "");
    keeps(old, &short, &short);
    keeps(&short, old, old);
    let swapped = lined.replace("three", "four").replace("five", "three");
    keeps(
        old,
        &swapped,
        "|a|b|\n|-|:-:|\none | two | four\n|one|two|three|\n",
    );
}

#[test]
fn the_whole_page_counts_the_cells_in_each_row() {
    let old = "> |a|b|\r\n> |-|:-:|\r\n> |x\\|y|z|first|\r\n> |x\\|y|z|last|\r\n";
    let lined = "> | a | b |\n> | --- | :--: |\n> | x\\|y | z | first\n> | x\\|y | z | last\n";
    assert_eq!(means(old), means(lined));
    keeps(old, lined, old);
    for cell in ["other", "first|more", "first|", "first\\|", "first !"] {
        let new = old.replace("first", cell);
        assert_ne!(means(old), means(&new), "{new:?}");
        keeps(old, &new, &new);
    }
    let moved = old.replace("first|", "").replace("last|", "first|last|");
    assert_ne!(means(old), means(&moved));
}

#[test]
fn a_link_or_image_can_point_to_another_definition_with_the_same_address() {
    for mark in ["", "!"] {
        let old = format!("{mark}[see][a-1]\n\n[a-1]: /here\n[a.1]: /here\n");
        let new = old.replace("[see][a-1]", "[see][a.1]");
        keeps(&old, &new, &new);
        assert_ne!(means(&old), means(&new));
    }
}

#[test]
fn a_later_number_can_change_too() {
    keeps("1. one\n2. two\n", "1. one\n9. two\n", "1. one\n9. two\n");
}

#[test]
fn the_case_of_a_footnote_reference_stays() {
    let old = "See [^here].\n\n[^here]: A note.\n";
    let new = old.replace("here].", "Here].");
    keeps(old, &new, &new);
}

#[test]
fn the_case_of_a_callout_in_a_list_stays() {
    let old = "- > [!tip] Title\n  > words\n";
    let new = old.replace("tip", "Tip");
    keeps(old, &new, &new);
}

#[test]
fn the_words_of_an_entity_stay() {
    keeps("a &amp; b\n", "a &#38; b\n", "a &#38; b\n");
}

#[test]
fn the_letter_in_a_box_stays() {
    keeps("- [x] done\n", "- [X] done\n", "- [X] done\n");
}

#[test]
fn blanks_at_the_end_of_a_line_stay() {
    for new in ["one \ntwo\n", "one\ntwo  \n", "one\t\ntwo\n"] {
        keeps("one\ntwo\n", new, new);
        keeps(new, "one\ntwo\n", "one\ntwo\n");
    }
}

/// Some changes show only in the source.
#[test]
fn a_change_that_nobody_sees_is_a_change() {
    for (old, new) in [
        ("---\na: 1\n---\n\nz\n", "---\na: 2\n---\n\nz\n"),
        ("z\n\n[b]: /one\n", "z\n\n[b]: /two\n"),
        ("[a]: /one\n[a]: /two\n", "[a]: /one\n[a]: /three\n"),
        ("[a](/x 'one')\n", "[a](/x 'two')\n"),
        ("[a]: /x 'one'\n", "[a]: /x 'two'\n"),
        ("[^a]: one\n[^a]: two\n", "[^a]: one\n[^a]: three\n"),
        ("> [!tip] Title\n> Body\n", "> [!note] Title\n> Body\n"),
        ("> [!tip]+ Title\n", "> [!tip]- Title\n"),
        ("> [!tip|one] A\n", "> [!tip|two] A\n"),
        ("<!-- one -->\n", "<!-- two -->\n"),
        ("a <!-- one --> b\n", "a <!-- two --> b\n"),
        ("~~~unknown\nx\n~~~\n", "~~~other\nx\n~~~\n"),
        ("z\n\n[^1]: one\n", "z\n\n[^1]: two\n"),
        ("z\n\n[^1]: one\n", "z\n\n[^2]: one\n"),
        ("<script>1</script>\n", "<script>2</script>\n"),
        ("a <b>c</b>\n", "a <i>c</i>\n"),
        ("```js one\nx\n```\n", "```js two\nx\n```\n"),
        ("[a](javascript:b)\n", "[a](javascript:c)\n"),
        ("a\n\nb\n", "a\n\n> b\n"),
        ("- a\n- b\n", "1. a\n2. b\n"),
        ("a  \nb\n", "a\nb\n"),
    ] {
        keeps(old, new, new);
        keeps(new, old, old);
    }
}

#[test]
fn line_ends_and_blank_lines_get_their_old_form_back() {
    let old = "a\r\n\r\n\r\n- b\r\n- c";
    keeps(old, "a\n\n* b\n* c\n", old);
    keeps(old, "a\n\n* b\n* c 2\n", "a\r\n\r\n\r\n- b\r\n- c 2\r\n");
    // Blank lines between points mean something, so new ones stay.
    keeps("- a\n- b\n", "* a\n\n* b\n", "- a\n\n- b\n");
}

#[test]
fn nothing_changes_if_nothing_was_changed() {
    for sample in SAMPLES {
        keeps(sample, sample, sample);
        for other in SAMPLES {
            let kept = keep_spelling(sample, other);
            assert_eq!(means(&kept), means(other), "{sample:?} {other:?}");
        }
    }
}

#[test]
fn one_word_in_a_long_note_changes_one_piece() {
    let mut old = String::new();
    for i in 0..500 {
        old += &format!(
            "## Part {i}\n\nWords [[of]] it.\n\n- a {i}\n  - b\n- [ ] c\n\n|a|\n|-|\n|{i}|\n\n"
        );
    }
    let new = old
        .replace("[[", "\\[\\[")
        .replace("- ", "* ")
        .replace("  * b", "    * b")
        .replace("|a|\n|-|", "| a |\n| - |");
    keeps(&old, &new, &old);
    keeps(
        &old,
        &new.replace("* a 321\n", "* a 321 changed\n"),
        &old.replace("- a 321\n", "- a 321 changed\n"),
    );
}

#[test]
fn a_text_with_thousands_of_quotes_in_quotes_stays_as_it_is() {
    let quotes = |mark: &str| {
        let lines = (1..700).map(|i| format!("{} {mark} w{i}\n", ">".repeat(i)));
        lines.collect::<String>()
    };
    let (old, new) = (quotes("-"), quotes("*"));
    assert_eq!(keep_spelling(&old, &new), new);
}

#[test]
fn deep_quotes_in_lists_keep_the_new_text() {
    let before = "Heading\n=======\n\n";
    let after = "# Heading\n\n";
    for mark in [
        "- ",
        "* ",
        "+ ",
        "1. ",
        "1) ",
        "- * + 12) ",
        "> - > 2. > + ",
        "1.\t",
        "[^1]: - ",
    ] {
        let deep = format!("{mark}{} words\n", ">".repeat(200));
        let old = format!("{before}{deep}");
        let new = format!("{after}{deep}");
        assert_eq!(keep_spelling(&old, after), after, "{mark:?}");
        assert_eq!(keep_spelling(before, &new), new, "{mark:?}");
    }
    let mixed = format!("{}- {} words\r", ">".repeat(50), ">".repeat(51));
    let new = format!("{after}{mixed}");
    assert_eq!(keep_spelling(before, &new), new);
    // A hundred quotes still fit. Marks in the words don't count.
    let shallow = format!("- {} words {}\n", ">".repeat(100), ">".repeat(200));
    keeps(
        &format!("{before}{shallow}"),
        &format!("{after}{shallow}"),
        &format!("{before}{shallow}"),
    );
}

/// Old Macs ended a line with a return alone.
#[test]
fn returns_alone_end_lines_too() {
    let quotes = |mark: &str| {
        let lines = (1..700).map(|i| format!("{} {mark} w{i}\r", ">".repeat(i)));
        lines.collect::<String>()
    };
    let (old, new) = (quotes("-"), quotes("*"));
    assert_eq!(keep_spelling(&old, &new), new);
    let old = "-   one\n\n    more of it\n-   two\n".replace('\n', "\r");
    let new = "* one\n\n  more of it\n* two\n* three\n\n  and more\n";
    let text =
        "-   one\n\n    more of it\n-   two\n-   three\n\n    and more\n".replace('\n', "\r");
    keeps(&old, new, &text);
    keeps(&old, &new.replace('\n', "\r"), &text);
}

#[test]
fn a_list_begins_where_the_new_text_says() {
    let old = "1.  one\n2.  two\n\nThe end.\n";
    keeps(
        old,
        "5. one\n2. two\n\nThe end.\n",
        "5. one\n2.  two\n\nThe end.\n",
    );
    let new = "5. one\n6. two\n\nThe end.\n";
    keeps(old, new, new);
}
