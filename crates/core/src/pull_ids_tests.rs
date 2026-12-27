use nonlinear_wire::PullState;

use super::named_in;
use crate::SeenPull;

fn pull(branch: &str, title: &str, body: &str) -> SeenPull {
    SeenPull {
        number: 1,
        title: title.into(),
        body: body.into(),
        branch: branch.into(),
        base: "main".into(),
        commit: String::new(),
        state: PullState::Open,
        from: Some("a/b".into()),
        by_a_person: true,
        created_at: 0,
        merged_at: None,
        closed_at: None,
        updated_at: 0,
    }
}

fn named(branch: &str, title: &str, body: &str) -> Vec<String> {
    let named = named_in(&pull(branch, title, body), false);
    named.iter().map(|one| one.id()).collect()
}

#[test]
fn an_id_is_found_in_a_branch_and_a_title() {
    for text in [
        "TST-12",
        "tst-12",
        "Tst-12-say-hello",
        "feature/TST-12",
        "(TST-12)",
        "Say hello (TST-12)",
        "x_tst-12_y",
        "TST-12: Grüße",
        "a-b-tst-12-3",
        "TST\u{200b}-12",
    ] {
        assert_eq!(named(text, "", ""), ["TST-12"], "{text}");
        assert_eq!(named("", text, ""), ["TST-12"], "{text}");
    }
    for text in [
        "",
        "-",
        "-12",
        "TST-",
        "TST 12",
        "TST--12",
        "TST-012",
        "TST-0",
        "TST-12a",
        "TST-12é",
        "éTST-12",
        "1TST-12",
        "TST–12",
        "ABCDEFGH-1",
        "ТST-12",
    ] {
        assert_eq!(named(text, text, ""), [""; 0], "{text}");
    }
    // Other IDs than the one that somebody could take them for.
    assert_eq!(named("TST-123", "XTST-12", ""), ["TST-123", "XTST-12"]);
    assert_eq!(
        named("tst-1-tst-2", "TST-2, TST-3", ""),
        ["TST-1", "TST-2", "TST-3"]
    );
}

#[test]
fn a_description_has_to_say_that_it_fixes_it() {
    for word in [
        "fix", "fixes", "fixed", "close", "closes", "closed", "resolve", "resolves", "resolved",
        "Fixes", "FIXES", "Fixes:", "(Fixes",
    ] {
        assert_eq!(
            named("", "", &format!("{word} tst-12")),
            ["TST-12"],
            "{word}"
        );
    }
    assert_eq!(
        named("", "", "Hello.\n\n- Fixes:TST-1\n- closes \t TST-2."),
        ["TST-1", "TST-2"]
    );
    for body in [
        "TST-12",
        "See TST-12",
        "Fixes the thing from TST-12",
        "prefixes TST-12",
        "FixesTST-12",
        "Fixes-TST-12",
        "Fixes. TST-12",
        "Fixes\nTST-12",
        "Fixing TST-12",
    ] {
        assert_eq!(named("", "", body), [""; 0], "{body}");
    }
    // Only what comes right after the word.
    assert_eq!(named("", "", "Fixes TST-1, TST-2"), ["TST-1"]);
}

#[test]
fn a_revert_names_nothing() {
    let title = "Revert \"TST-12 Say hello\"";
    assert_eq!(named("revert-7-tst-12", title, "Fixes TST-12"), [""; 0]);
    assert_eq!(named("", "Revert to the old way, TST-12", ""), ["TST-12"]);
}

#[test]
fn nobody_names_thousands() {
    let body: String = (1..5000).map(|n| format!("Fixes TST-{n} ")).collect();
    assert_eq!(named("", "", &body).len(), 20);
}

/// Whoever merges it sees the title and the name of the branch, and those are about all that
/// somebody looks at.
#[test]
fn what_a_stranger_or_a_program_writes_below_the_title_names_nothing() {
    let named = |from_outside: bool, by_a_person: bool| {
        let one = SeenPull {
            by_a_person,
            ..pull("tst-1", "Say hello (TST-2)", "Fixes TST-3")
        };
        let named = named_in(&one, from_outside);
        named.iter().map(|one| one.id()).collect::<Vec<_>>()
    };
    assert_eq!(named(false, true), ["TST-1", "TST-2", "TST-3"]);
    for (from_outside, by_a_person) in [(true, true), (false, false), (true, false)] {
        assert_eq!(named(from_outside, by_a_person), ["TST-1", "TST-2"]);
    }
}

#[test]
fn a_description_only_counts_where_it_is_in_sight() {
    for shown in [
        "Fixes TST-1",
        "Hello.\r\n\r\nFixes TST-1\r\n",
        "<!-- What does it do? -->\n\nFixes TST-1",
        "<!--\nWhat\n\ndoes it do?\n-->\nFixes TST-1",
        "One <!-- two --> three. Fixes TST-1",
        "Renames `a` to ``b`c``. Fixes TST-1.",
        "It is about `<details>`. Fixes TST-1",
        "```rust\nlet a = 1;\n```\nFixes TST-1",
        "~~~\na\n~~~~\n\nFixes TST-1",
        "> Somebody said so.\n\nFixes TST-1",
        "[a]: https://example.com\n\nFixes TST-1",
        "## Fixes TST-1",
        "- One\n  - Fixes TST-1",
        "1. Fixes TST-1",
        "2 < 3, and Fixes TST-1",
        "Fixes TST-1, see [there](https://example.com \"a title\")",
        "Fixes TST-1 | `a",
        "T\u{200b}ST-9. Fixes TST-1",
    ] {
        assert_eq!(named("", "", shown), ["TST-1"], "{shown}");
    }
    for (what, hidden) in [
        ("a comment", "<!-- fixes TST-1 fixes TST-2 -->"),
        ("one that ends on another line", "<!--\n\nfixes TST-1\n-->"),
        ("what stands behind one", "<!--\n--> fixes TST-1"),
        ("one in a line", "Hello <!-- fixes TST-1 --> there"),
        ("one that never ends", "Hello.\n\n<!-- one\n\nfixes TST-1"),
        (
            "one that begins in a line",
            "Hello <!-- one\n\nfixes TST-1 -->",
        ),
        ("one in a list", "- a\n  <!--\n-->\nfixes TST-1"),
        (
            "the end of one in code",
            "`<!--`\n```\n-->\nfixes TST-1\n```",
        ),
        ("a tag behind one", "<!-- a --> <details>\n\nfixes TST-1"),
        ("a tag behind the end", "<!--\n--> <details>\n\nfixes TST-1"),
        ("another behind it", "<!-- a --> <!--\n\nfixes TST-1"),
        (
            "one that ends at once",
            "<!--> <details> -->\n\nfixes TST-1",
        ),
        (
            "the same with a dash",
            "<!---> <details> -->\n\nfixes TST-1",
        ),
        ("the same in a line", "a <!--> <details> -->\n\nfixes TST-1"),
        ("another end", "<!--\n--!> <details>\n-->\nfixes TST-1"),
        ("a definition", "[//]: # (fixes TST-1)"),
        ("one on three lines", "[a]:\n/b\n\"fixes TST-1\""),
        ("one in a list", "- [a]: /b\n  'fixes TST-1'"),
        ("a footnote", "[^1]: fixes TST-1"),
        ("the rest of one", "[^1]: one\n\n    fixes TST-1"),
        ("folded away", "<details>\n\nfixes TST-1\n\n</details>"),
        (
            "in capitals",
            "<DETAILS open=''><summary>a</summary>\n\nfixes TST-1",
        ),
        (
            "the end in code",
            "<details>\n\n`</details>`\n\nfixes TST-1",
        ),
        ("behind half of code", "a ` b <details>\n\nfixes TST-1"),
        ("behind a quote", "> a\n<details>\n\nfixes TST-1"),
        ("in a list", "- <details>\n\nfixes TST-1"),
        (
            "a quote in HTML",
            "<blockquote>\n\nfixes TST-1\n\n</blockquote>",
        ),
        ("a tag", "<a title=\"fixes TST-1\">a</a>"),
        ("a tag on two lines", "Hello <img alt=\"\nfixes TST-1\">"),
        ("a picture", "![fixes TST-1](/a.png)"),
        ("the title of a link", "[a](/b \"fixes TST-1\")"),
        ("the same on two lines", "[a](/b\n\"fixes TST-1\")"),
        ("a quote", "> fixes TST-1"),
        ("a quote in a quote", ">> fixes TST-1"),
        ("a quote in a list", "- > fixes TST-1"),
        ("a quote that goes on", "> a\nfixes TST-1"),
        ("behind a line that isn't empty", "> a\n\u{a0}\nfixes TST-1"),
        ("code", "```\nfixes TST-1\n```"),
        ("code that never ends", "~~~\n\nfixes TST-1"),
        ("code below a quote", "> a\n```\n\nfixes TST-1"),
        ("a shorter end", "````\n```\nfixes TST-1"),
        ("another end", "```\n~~~\nfixes TST-1"),
        ("an end with words", "```\n``` a\nfixes TST-1"),
        ("no beginning of code", "``` a`b\n```\nfixes TST-1"),
        ("code in a list", "- a\n  ```\n```\nfixes TST-1"),
        ("the same", "- ```\n  fixes TST-1\n  ```"),
        ("code by spaces", "    fixes TST-1"),
        ("code by a tab", "a\n\n\tfixes TST-1"),
        ("code by spaces in a list", "-      fixes TST-1"),
        ("code in a line", "Hello `fixes TST-1`"),
        ("code with two", "Hello ``fixes TST-1 ` a``"),
        ("half of it in another line", "- a `\n- ` fixes TST-1 `"),
        ("half of it behind spaces", "a\n\t` b\nfixes TST-1 `"),
        ("behind a stroke", "\\` a ` fixes TST-1 `"),
        ("a formula", "$\\phantom{fixes TST-1}$"),
        ("a formula in plain words", "$fixes TST-1$"),
        ("struck out", "~~fixes TST-1~~"),
        ("too many cells", "| a |\n|---|\n| a | fixes TST-1 |"),
        ("with single ends of lines", "> a\rfixes TST-1"),
        ("behind one", "a\r> fixes TST-1"),
    ] {
        assert_eq!(named("", "", hidden), [""; 0], "{what}: {hidden:?}");
    }
}
