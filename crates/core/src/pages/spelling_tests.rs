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
fn a_changed_sign_inside_brackets_stays() {
    let old = "- [/] one\n";
    let changed = "- [!] one\n";
    keeps(old, changed, changed);
    keeps(old, "* [!] one\n", changed);
}

#[test]
fn blanks_at_the_end_of_a_line_stay() {
    for old in ["---\n", "~~~\nwords\n~~~\n", "# Heading\n", "[a]: /here\n"] {
        let new = old.replacen('\n', "  \n", 1);
        keeps(old, &new, &new);
        keeps(&new, old, old);
    }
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
        "5.  one\n2.  two\n\nThe end.\n",
    );
    let new = "5. one\n6. two\n\nThe end.\n";
    keeps(old, new, "5.  one\n6.  two\n\nThe end.\n");
}

#[test]
fn a_table_keeps_the_spelling_inside_its_cells() {
    let old = "|*a*|b|\n|-|-|\n|*one*|[[two]]|\n|**three**|four|*extra*|\n";
    let new =
        "| _a_ | b |\n| --- | --- |\n| _one_ | \\[\\[two]] |\n| __three__ | four | *extra* |\n";
    keeps(old, new, old);
    keeps(
        old,
        &new.replace("*extra*", "_extra_"),
        &old.replace("|**three**|four|*extra*|", "| __three__ | four | _extra_ |"),
    );
}

#[test]
fn a_short_row_can_be_filled_in() {
    let old = "|a|b|\n|-|-|\n|only one|\n";
    keeps(old, "| a | b |\n| --- | --- |\n| only one |  |\n", old);
    let extra = old.replace("|only one|", "|only one|||");
    keeps(old, &extra, &extra);
    keeps(&extra, old, old);
}

#[test]
fn a_table_can_begin_on_the_first_line_of_a_point_or_note() {
    for (before, after, indent) in [("- ", "* ", "  "), ("[^1]: ", "[^1]: ", "    ")] {
        let old = format!("{before}|a|b|\n{indent}|-|-|\n{indent}|1|2|extra|\n");
        let new = format!("{after}a | b\n{indent}--- | ---\n{indent}1 | 2 | extra\n");
        keeps(&old, &new, &old);
        keeps(
            &old,
            &new.replace("extra", "more"),
            &old.replace("|1|2|extra|", "1 | 2 | more"),
        );
    }
}

#[test]
fn a_change_that_reads_the_same_keeps_the_marks_of_the_list() {
    for (before, after) in [
        ("[X] two", "[x] two"),
        ("two &amp; more", "two & more"),
        ("two", "two "),
    ] {
        let old = format!("- one\n- {before}\n- three\n");
        let new = format!("* one\n* {after}\n* three\n");
        keeps(&old, &new, &old.replace(before, after));
    }
}

#[test]
fn shifting_the_numbers_keeps_the_blanks_and_the_depth() {
    keeps(
        "1.  alpha\n2.  beta\n",
        "1. zero\n2. alpha\n3. beta\n",
        "1.  zero\n2.  alpha\n3.  beta\n",
    );
    keeps(
        "- a\n  - b\n    1. alpha\n    2. beta\n",
        "* a\n    * b\n        1. zero\n        2. alpha\n        3. beta\n",
        "- a\n  - b\n    1. zero\n    2. alpha\n    3. beta\n",
    );
}

#[test]
fn a_hard_break_can_be_written_both_ways() {
    for (old, new) in [
        ("one  \ntwo\n", "one\\\ntwo\n"),
        ("- one   \n  two\n", "* one\\\n  two\n"),
    ] {
        keeps(old, new, old);
        keeps(new, old, new);
    }
    keeps("one  \ntwo\n", "one   \ntwo\n", "one   \ntwo\n");
}

#[test]
fn indented_code_keeps_its_form_with_blanks_at_the_ends_of_lines() {
    for (old, new) in [
        ("    first\n    second  \n", "~~~\nfirst\nsecond  \n~~~\n"),
        (
            "    first\n    \n    second\n",
            "~~~\nfirst\n\nsecond\n~~~\n",
        ),
    ] {
        keeps(old, new, old);
        keeps(new, old, new);
    }
}

#[test]
fn a_megabyte_of_new_points_takes_its_form_from_the_last_one() {
    use std::time::{Duration, Instant};
    let old = "1. a\n\n- last\n";
    let new = format!("1. a\n\n{}* last\n", "* another new point\n".repeat(50_000));
    assert!(new.len() >= 1_000_000);
    let start = Instant::now();
    let kept = keep_spelling(old, &new);
    println!("New points in {:?}", start.elapsed());
    let slower = if cfg!(debug_assertions) { 40 } else { 1 };
    assert!(start.elapsed() < Duration::from_secs(5 * slower));
    assert_eq!(kept.matches("- another new point\n").count(), 50_000);
    assert!(kept.ends_with("- last\n"));
}

#[test]
fn one_edit_in_a_megabyte_of_lists_keeps_the_other_marks() {
    let mut old = String::new();
    for i in 0..100 {
        old += &format!(
            "# Part {i}\n\n- first\n- [X] two\n- last\n\n{}\n\n",
            "paragraph ".repeat(1000)
        );
    }
    let new = old.replace("\n- ", "\n* ").replacen("[X]", "[x]", 1);
    let kept = keep_spelling(&old, &new);
    assert_eq!(kept.matches("\n- ").count(), 300);
    assert!(kept == old.replacen("[X]", "[x]", 1));
}

#[test]
fn indented_code_in_a_point_can_get_a_fence() {
    let old = "- one\n\n      code  \n\n- two\n";
    let new = "* one\n\n  ~~~\n  code  \n  ~~~\n\n* two\n";
    keeps(old, new, old);
}

#[test]
fn a_table_on_a_point_can_have_padding_after_the_last_bar() {
    let old = "- |a|b|\n  |-|-|\n  |1|2|\n";
    let new = "* | a | b |  \n  | --- | --- |  \n  | 1 | 2 |  \n";
    keeps(old, new, old);
}

#[test]
fn a_new_bullet_after_a_number_looks_ahead() {
    keeps(
        "1. a\n2. b\n\n- c\n- d\n",
        "1. a\n2. b\n\n* new\n* c\n* d\n",
        "1. a\n2. b\n\n- new\n- c\n- d\n",
    );
}

#[test]
fn a_new_bullet_under_a_point_looks_for_another_bullet() {
    keeps(
        "- a\n  1. x\n- b\n  - c\n  - d\n",
        "* a\n    1. x\n* b\n    * new\n    * c\n    * d\n",
        "- a\n  1. x\n- b\n  - new\n  - c\n  - d\n",
    );
}

#[test]
fn a_point_outside_a_quote_stays_outside() {
    keeps(
        "> - a\n> - b\n\n- c\n- d\n",
        "> * a\n> * b\n\n* new\n* c\n* d\n",
        "> - a\n> - b\n\n- new\n- c\n- d\n",
    );
}

#[test]
fn a_point_in_a_quote_keeps_the_quote() {
    keeps(
        "- a\n- b\n\n> - c\n> - d\n",
        "* a\n* b\n\n> * new\n> * c\n> * d\n",
        "- a\n- b\n\n> - new\n> - c\n> - d\n",
    );
}

#[test]
fn a_new_point_doesnt_leave_two_kinds_of_number_in_one_list() {
    let new = "1. a\n2. new\n3. b\n";
    keeps("1) a\n2) b\n", new, new);
}

#[test]
fn a_number_takes_its_spacing_from_one_with_the_same_sign() {
    keeps(
        "1) a\n2) b\n\n1.  c\n2.  d\n",
        "1) a\n2) b\n\n1. new\n2. c\n3. d\n",
        "1) a\n2) b\n\n1.  new\n2.  c\n3.  d\n",
    );
}

#[test]
fn a_tabbed_point_can_stay_without_giving_its_form_to_a_new_one() {
    keeps("-\ta\n- b\n", "* a\n* new\n* b\n", "-\ta\n- new\n- b\n");
}

#[test]
fn a_list_under_a_number_keeps_its_own_indent() {
    keeps(
        "- a\n  - x\n- b\n\n1. c\n   - d\n   - e\n",
        "* a\n    * x\n* b\n\n1. c\n    * new\n    * d\n    * e\n",
        "- a\n  - x\n- b\n\n1. c\n   - new\n   - d\n   - e\n",
    );
}

#[test]
fn a_list_under_a_wider_number_keeps_its_own_indent() {
    keeps(
        "1. a\n   - x\n10. b\n    - d\n    - e\n",
        "1. a\n    * x\n10. b\n    * new\n    * d\n    * e\n",
        "1. a\n   - x\n10. b\n    - new\n    - d\n    - e\n",
    );
}

#[test]
fn bullets_on_either_side_of_a_numbered_list_keep_their_own_marks() {
    keeps(
        "* a\n* b\n\n1. x\n\n- c\n- d\n",
        "* a\n* b\n\n1. x\n\n* new\n* c\n* d\n",
        "* a\n* b\n\n1. x\n\n- new\n- c\n- d\n",
    );
}

#[test]
fn a_new_point_after_a_footnote_stays_outside_it() {
    keeps(
        "[^1]:\n    - a\n    - b\n\n- c\n- d\n",
        "[^1]:\n    * a\n    * b\n\n* new\n* c\n* d\n",
        "[^1]:\n    - a\n    - b\n\n- new\n- c\n- d\n",
    );
}

#[test]
fn a_new_point_in_a_footnote_stays_in_it() {
    keeps(
        "- a\n- b\n\n[^1]: - c\n    - d\n    - e\n",
        "* a\n* b\n\n[^1]: * c\n    * new\n    * d\n    * e\n",
        "- a\n- b\n\n[^1]: - c\n    - new\n    - d\n    - e\n",
    );
}

#[test]
fn a_list_in_a_quote_keeps_its_indent_after_a_quote_in_a_list() {
    keeps(
        "- a\n  > - x\n- b\n\n> - c\n>   - d\n>   - e\n",
        "* a\n  > * x\n* b\n\n> * c\n>     * new\n>     * d\n>     * e\n",
        "- a\n  > - x\n- b\n\n> - c\n>   - new\n>   - d\n>   - e\n",
    );
}

#[test]
fn a_point_can_look_back_past_a_paragraph_after_a_nested_list() {
    keeps(
        "- one\n  - below\n\n  after\n",
        "* one\n    * below\n\n  after\n* new\n",
        "- one\n  - below\n\n  after\n- new\n",
    );
}

#[test]
fn a_new_point_with_no_words_keeps_its_trailing_blanks() {
    keeps(
        "- one\n  - below\n\n  after\n",
        "* one\n    * below\n\n  after\n\n*   \n",
        "- one\n  - below\n\n  after\n\n-   \n",
    );
}

#[test]
fn a_point_with_its_words_below_keeps_blanks_after_the_mark() {
    keeps("- \n  one\n", "*   \n  one\n", "-   \n  one\n");
    keeps("-   \n  one\n", "* \n  one\n", "- \n  one\n");
    keeps("- \n  one\n", "-\t  \n  one\n", "-\t  \n  one\n");
}

fn keeps_blanks_both_ways(a: &str, b: &str) {
    assert_eq!([keep_spelling(a, b), keep_spelling(b, a)], [b, a]);
}

#[test]
fn a_blank_can_move_from_a_bullet_to_its_words() {
    keeps_blanks_both_ways("- \n  one\n", "-\n  one \n");
}

#[test]
fn two_blanks_can_move_from_a_bullet_to_its_words() {
    keeps_blanks_both_ways("-  \n  one\n", "-\n  one  \n");
}

#[test]
fn blanks_can_move_from_a_number_to_its_words() {
    keeps_blanks_both_ways("1.  \n   one\n", "1.\n   one  \n");
}

#[test]
fn a_blank_can_move_from_a_bullet_to_a_heading() {
    keeps_blanks_both_ways("- \n  # Heading\n", "-\n  # Heading \n");
}

#[test]
fn a_blank_can_move_from_a_bullet_to_a_rule() {
    keeps_blanks_both_ways("- \n  ---\n", "-\n  --- \n");
}

#[test]
fn a_blank_can_move_from_a_bullet_to_a_link_definition() {
    keeps_blanks_both_ways("- \n  [a]: /x\n", "-\n  [a]: /x \n");
}

#[test]
fn a_blank_can_move_from_a_bullet_to_a_fence() {
    keeps_blanks_both_ways("- \n  ```\n  x\n  ```\n", "-\n  ``` \n  x\n  ```\n");
}

#[test]
fn blanks_after_a_nested_bullet_stay() {
    keeps_blanks_both_ways("- - \n    one\n", "- -   \n    one\n");
}

#[test]
fn blanks_after_a_quote_mark_in_a_point_stay() {
    keeps_blanks_both_ways("- >\n  > one\n", "- >   \n  > one\n");
}

#[test]
fn blanks_after_a_footnote_label_in_a_point_stay() {
    keeps_blanks_both_ways("- [^1]:\n      one\n", "- [^1]:   \n      one\n");
}

#[test]
fn blanks_after_a_callout_without_a_title_in_a_point_stay() {
    let a = "- > [!tip]\n  > words\n";
    let b = "- > [!tip]  \n  > words\n";
    assert_eq!(means(a), means(b));
    keeps_blanks_both_ways(a, b);
}

#[test]
fn a_point_can_look_ahead_past_a_table() {
    keeps(
        "- last\n",
        "* new\n\n  |a|\n  |-|\n  |x|\n\n* last\n",
        "- new\n\n  |a|\n  |-|\n  |x|\n\n- last\n",
    );
}

fn keeps_blanks_after_a_backslash(old: &str) {
    for blanks in ["  ", "\t  "] {
        let new = old.replacen("\\\n", &format!("\\{blanks}\n"), 1);
        keeps(old, &new, &new);
        keeps(&new, old, old);
    }
}

#[test]
fn a_backslash_before_an_underline_is_no_break() {
    keeps_blanks_after_a_backslash("Title\\\n=====\n");
    keeps_blanks_after_a_backslash("first  \nTitle\\\n=====\n");
}

#[test]
fn a_backslash_after_a_link_address_is_no_break() {
    keeps_blanks_after_a_backslash("[a]: /x\\\n't'\n");
}

#[test]
fn a_backslash_in_a_link_label_is_no_break() {
    keeps_blanks_after_a_backslash("[a\\\n]: /x\n");
}

#[test]
fn a_backslash_in_an_inline_link_is_no_break() {
    keeps_blanks_after_a_backslash("[x](/a\\\n't')\n");
    keeps_blanks_after_a_backslash("first  \n[x](/a\\\n't')\nlast\n");
}

#[test]
fn a_tab_before_a_hard_break_is_an_edit() {
    let slash = "one\\\ntwo\n";
    let tab = "one\t  \ntwo\n";
    assert_eq!(means(slash), means(tab));
    keeps(slash, tab, tab);
    keeps(tab, slash, slash);
}

#[test]
fn a_pair_of_backslashes_lets_the_bar_end_the_cell() {
    let old = "|a|b|\n|-|-|\n|x\\\\|*y*|z|\n";
    let lined = "| a | b |\n| - | - |\n| x\\\\ | _y_ | z |\n";
    assert!(means(old).contains(">y</text>"));
    keeps(old, lined, old);
    let new = old.replace('z', "more");
    assert_ne!(means(old), means(&new));
    keeps(old, &new, &new);
}

#[test]
fn a_callout_title_in_a_point_keeps_its_trailing_blanks() {
    let old = "- > [!tip] Title\n  > words\n";
    let new = "- > [!tip] Title  \n  > words\n";
    keeps(old, new, new);
    keeps(new, old, old);
}
