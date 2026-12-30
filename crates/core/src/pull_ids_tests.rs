use PullKind::{Finishes, Not, Part, Related};
use nonlinear_wire::{PullKind, PullState};

use super::{kind_of, named_in};
use crate::SeenPull;

fn pull(branch: &str, title: &str, body: &str) -> SeenPull {
    SeenPull {
        number: 1,
        title: title.into(),
        body: body.into(),
        branch: branch.into(),
        base: "main".into(),
        stack_base: None,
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
    named.iter().map(|(one, _)| one.id()).collect()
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
        "Fixes_TST-12",
        "Fixes. TST-12",
        "Fixes\nTST-12",
        "Fixing TST-12",
    ] {
        assert_eq!(named("", "", body), [""; 0], "{body}");
    }
}

fn kinds(branch: &str, title: &str, body: &str) -> Vec<PullKind> {
    named_in(&pull(branch, title, body), false)
        .into_iter()
        .map(|(_, kind)| kind)
        .collect()
}

#[test]
fn each_word_gives_its_kind() {
    for (kind, words) in [
        (
            Finishes,
            "fix|fixes|fixed|close|closes|closed|resolve|resolves|resolved|complete|completes|completed|implement|implements|implemented",
        ),
        (Part, "part of|ref|refs|references|contributes to|toward"),
        (Related, "relates to|related to"),
        (Not, "skip|ignore"),
    ] {
        for word in words.split('|') {
            let before = format!("**{}:** ", word.to_ascii_uppercase());
            assert_eq!(kind_of(&before), Some(kind), "{word}");
            assert_eq!(kinds("", "", &format!("{before}tst-1")), [kind], "{word}");
        }
    }
    for before in [
        "",
        "fixing ",
        "prefixes ",
        "unrelated to ",
        "part of\n",
        "part-of ",
        "ref_",
        "xref ",
        "https://a.b/part of ",
    ] {
        assert_eq!(kind_of(before), None, "{before}");
        assert!(
            named("", "", &format!("{before}TST-1")).is_empty(),
            "{before}"
        );
    }
    assert!(kinds("", "", "").is_empty());
    assert_eq!(kinds("tst-1", "TST-2", "TST-3"), [Finishes, Finishes]);
}

#[test]
fn a_word_beats_a_bare_number() {
    for (word, kind) in [
        ("fixes", Finishes),
        ("part of", Part),
        ("related to", Related),
        ("skip", Not),
    ] {
        let said = format!("{word} tst-1");
        for (branch, title, body) in [
            ("TST-1", said.as_str(), ""),
            (&said, "TST-1", ""),
            ("TST-1", "", &said),
            ("", "TST-1", &said),
            ("", &said, "TST-1"),
            (&said, "", "TST-1"),
        ] {
            assert_eq!(
                kinds(branch, title, body),
                [kind],
                "{branch} {title} {body}"
            );
        }
    }
}

#[test]
fn a_branch_can_say_it_without_spaces() {
    assert_eq!(kinds("part-of-tst-1", "TST-1", ""), [Part]);
    assert_eq!(kinds("related-to/tst-1", "", "Fixes TST-1"), [Related]);
    assert_eq!(kinds("skip/tst-1", "", ""), [Not]);
}

#[test]
fn only_a_word_on_its_own_counts() {
    for token in [
        "test_skip",
        "head_ref",
        "--ignore",
        "--skip",
        "git-ref",
        "pre-fix",
        "config.skip",
        "src/fix.rs",
        "src/fix",
        "src/core/skip",
        "non-related to",
        "test_part of",
        "https://a.b/ignore",
        "a.b/Fixes",
        "Fixes/other/skip",
        "src/Closes/Fixes",
    ] {
        let before = format!("Update {token}: ");
        assert_eq!(kind_of(&before), None, "{token}");
        let text = format!("{before}TST-1");
        assert!(kinds("", "", &text).is_empty(), "{token}");
        assert_eq!(kinds("tst-1", &text, "Fixes TST-1"), [Finishes], "{token}");
    }
    assert!(kinds("", "", "Update `test_skip` TST-1").is_empty());
    for text in [
        "(fixes TST-1)",
        "*Fixes* TST-1",
        "\"Closes TST-1\"",
        "Closes/Fixes TST-1",
    ] {
        assert_eq!(kinds("", "", text), [Finishes], "{text}");
    }
}

#[test]
fn a_branch_word_comes_first_or_just_before_the_id() {
    for branch in [
        "skip-the-change-tst-1",
        "feature/skip_tst-1",
        "topic-skip/tst-1",
    ] {
        assert_eq!(kinds(branch, "", ""), [Not], "{branch}");
    }
    assert_eq!(kinds("part-of-the-change-tst-1", "", ""), [Part]);
    assert_eq!(kinds("feature-skip-the-change-tst-1", "", ""), [Finishes]);
    assert_eq!(kinds("feature-nonskip-tst-1", "", ""), [Finishes]);
    assert_eq!(kinds("", "Skip the change TST-1", ""), [Finishes]);
}

#[test]
fn a_branch_word_reaches_each_id_in_its_list() {
    for (branch, kind) in [
        ("part-of-tst-1-and-tst-2", Part),
        ("skip/tst-1-and-tst-2", Not),
        ("feature/related_to_tst-1/and/tst-2", Related),
        ("topic/refs-tst-1_and_tst-2", Part),
    ] {
        assert_eq!(kinds(branch, "", ""), [kind, kind], "{branch}");
    }
    assert_eq!(kinds("skip/tst-1-then-tst-2", "", ""), [Not, Finishes]);
}

#[test]
fn the_weakest_word_wins() {
    let words = [
        ("Fixes", Finishes),
        ("Part of", Part),
        ("Related to", Related),
        ("Ignore", Not),
    ];
    for (i, &(first, _)) in words.iter().enumerate() {
        for &(second, kind) in &words[i + 1..] {
            for (a, b) in [(first, second), (second, first)] {
                let title = format!("{a} TST-1");
                let body = format!("{b} TST-1");
                assert_eq!(kinds("", &title, &body), [kind]);
                assert_eq!(
                    kinds("", "", &format!("{title}. {body}")),
                    [kind],
                    "{a} {b}"
                );
            }
        }
    }
    let mut many: String = (1..5000).map(|n| format!("Fixes TST-{n} ")).collect();
    many.push_str("Ignore TST-1");
    let found = kinds("", "", &many);
    assert_eq!(found.len(), 20);
    assert_eq!(found[0], Not);
}

#[test]
fn several_numbers_after_one_word() {
    let text = "Fixes TST-1, TST-2, and TST-3. TST-4. Refs TST-5 and TST-6.\nIgnore TST-7,\nTST-8";
    assert_eq!(
        named("", "", text),
        ["TST-1", "TST-2", "TST-3", "TST-5", "TST-6", "TST-7"]
    );
    assert_eq!(
        kinds("", "", text),
        [Finishes, Finishes, Finishes, Part, Part, Not]
    );
    assert_eq!(
        kinds("", "Ignore TST-1, TST-2. TST-3", ""),
        [Not, Not, Finishes]
    );
    assert_eq!(named("", "", "Fixes TST-1, see TST-2 and TST-3"), ["TST-1"]);
    assert_eq!(
        named("", "", "Fixes TST-1, `TST-2`, TST-3"),
        ["TST-1", "TST-2", "TST-3"]
    );
    assert_eq!(named("", "", "Fixes TST-1, `see TST-2`, TST-3"), ["TST-1"]);
}

/// GitHub shows a backslash unless a sign comes after it, and it parts the words beside it.
#[test]
fn a_stroke_goes_away_only_before_a_sign() {
    for body in [
        "Fi\\xes TST-1",
        "Fixes T\\ST-1",
        "Fixes TST\\ -1",
        "Fix\\é TST-1",
        "Fixes\\\nTST-1",
    ] {
        assert_eq!(named("", "", body), [""; 0], "{body}");
    }
    for body in ["Fixes TST\\-1", "Fixes\\: TST-1", "Fixes TST-1\\2"] {
        assert_eq!(named("", "", body), ["TST-1"], "{body}");
    }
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
        named.iter().map(|(one, _)| one.id()).collect::<Vec<_>>()
    };
    assert_eq!(named(false, true), ["TST-1", "TST-2", "TST-3"]);
    for (from_outside, by_a_person) in [(true, true), (false, false), (true, false)] {
        assert_eq!(named(from_outside, by_a_person), ["TST-1", "TST-2"]);
    }
}

/// Nobody writes a description for a program that reads it.
#[test]
fn whatever_way_somebody_writes_it_a_description_counts() {
    for (what, shown) in [
        ("alone", "Fixes TST-1"),
        ("after a sentence", "It says hello now. Fixes TST-1."),
        (
            "bold, in a paragraph of its own",
            "## Summary\n\nIt says hello.\n\n**Fixes TST-1**\n",
        ),
        ("in a list", "- Says hello\n- Fixes TST-1"),
        (
            "in a list with boxes",
            "## Done\n\n- [x] Tests pass\n- [x] Closes TST-1",
        ),
        (
            "in the line after one with a link",
            "See [the notes](https://example.com/a).\nCloses TST-1",
        ),
        (
            "in the line after one with a stroke",
            "Uses a | b.\nCloses TST-1",
        ),
        (
            "in the line after one with a tilde",
            "It takes ~5 ms.\nCloses TST-1",
        ),
        (
            "in the line after one with a dollar",
            "It reads $HOME.\nCloses TST-1",
        ),
        (
            "in a list after a point with a link",
            "- See [this](https://a.b)\n- Closes TST-1",
        ),
        (
            "after a picture",
            "<img width=\"400\" alt=\"A window\" src=\"https://a.b/c\" />\n\nCloses TST-1",
        ),
        (
            "after what is folded",
            "<details>\n<summary>Log</summary>\n\n```\nok\n```\n\n</details>\n\nCloses TST-1",
        ),
        (
            "after what is folded, all in HTML",
            "<details><summary>Log</summary>\n<pre>\nok\n\nok\n</pre>\n</details>\n\nCloses TST-1",
        ),
        ("after a type", "It gives a Vec<String> back. Closes TST-1"),
        ("with a bold word", "**Closes:** TST-1"),
        ("with the ID in code", "Closes `TST-1`"),
        (
            "with the ID as a link",
            "Closes [TST-1](https://example.com/TST-1)",
        ),
        (
            "behind a link",
            "See [this](https://a.b/c_(d) \"A title\"). Closes TST-1",
        ),
        ("behind a picture", "![a](https://a.b/c.png)\nFixes TST-1"),
        (
            "behind one with a stroke in it",
            "![a \\[b](/c) Fixes TST-1",
        ),
        ("behind one with two at its end", "![a\\\\](/c) Fixes TST-1"),
        (
            "behind a link that isn't one",
            "See [the plan](The plan.md). Fixes TST-1",
        ),
        (
            "behind one with a space",
            "See [the plan](<The plan.md>). Fixes TST-1",
        ),
        (
            "behind one on two lines",
            "See [this](\n/a\n\"b\"). Fixes TST-1",
        ),
        ("behind an address", "See https://a.b/c. Fixes TST-1"),
        (
            "with a link of its own",
            "Fixes [TST-1](/a), [the notes](/b) say",
        ),
        ("between two words", "Closes/Fixes TST-1"),
        ("in words of a link", "[Fixes TST-1](https://a.b/c)"),
        ("behind a box", "- [x](/a) one\n- [ ] Fixes TST-1"),
        (
            "below a comment",
            "<!-- What does it do? -->\n\nFixes TST-1",
        ),
        (
            "below a long one",
            "<!--\nWhat\n\ndoes <details> do?\n-->\nFixes TST-1",
        ),
        (
            "after one in the line",
            "One <!-- two --> three. Fixes TST-1",
        ),
        ("after code", "Renames `a` to ``b`c``. Fixes TST-1."),
        (
            "after a tag in code",
            "It is about `<details>`. Fixes TST-1",
        ),
        ("after a comment in code", "It is about `<!--`. Fixes TST-1"),
        (
            "after a block of code",
            "```html\n<details>\n<!--\n```\nFixes TST-1",
        ),
        (
            "after one in a list",
            "1. Run it:\n   ```sh\n   cargo test\n   ```\n2. Fixes TST-1",
        ),
        ("after a quote", "> Somebody said so.\n\nFixes TST-1"),
        (
            "after a definition",
            "[a]: https://example.com\nFixes TST-1",
        ),
        ("after one with a title", "[a]: /b \"c\"\nFixes TST-1"),
        ("after a footnote", "[^1]: See there.\n\nFixes TST-1"),
        (
            "behind half of code",
            "a ` b\n\nIt is about `<!--`. Fixes TST-1",
        ),
        ("far in a paragraph", "It says\n    hello. Fixes TST-1"),
        ("in HTML behind a quote", "> a\n<div>Fixes TST-1</div>"),
        (
            "after the end behind half of code",
            "<details>\na ` b\n</details>\n\nFixes TST-1",
        ),
        ("in HTML, between signs", "<p>`a Fixes TST-1 b`</p>"),
        (
            "after a fence in long HTML",
            "<pre>\n\n```\n</pre>\n\nFixes TST-1",
        ),
        ("after a fence in HTML", "<div>\n```\n</div>\n\nFixes TST-1"),
        ("far in a list", "- a\n\n    Fixes TST-1"),
        ("right behind a line break", "Hello<br>Fixes TST-1"),
        (
            "after something folded in a quote",
            "> <details>\n\nFixes TST-1",
        ),
        (
            "after an end in a line",
            "<details>\n\nlog</details>\n\nFixes TST-1",
        ),
        (
            "after the end of a tag in code",
            "<kbd>K</kbd> is `</b>`. Fixes TST-1",
        ),
        (
            "after a comment in HTML",
            "<div>\n<!--\na\n-->\n</div>\n\nFixes TST-1",
        ),
        ("after an odd tag", "<p><a b\"c> Fixes TST-1</p>"),
        ("after no definition", "[a [b]: Fixes TST-1"),
        (
            "after a tag on some lines of a list",
            "- a\n  <img\n  src=\"b\">\n  Fixes TST-1",
        ),
        (
            "after a sign in code in a quote",
            "> See `<!--`.\n\nFixes TST-1",
        ),
        (
            "after HTML in a quote",
            "> <b>a</b>\n\nIt is about `<!--`. Fixes TST-1",
        ),
        ("after a sign for programs", "<?a b?>\n\nFixes TST-1"),
        ("deep in a list", "- One\n  - Two\n    - Fixes TST-1"),
        ("in a cell", "| What | |\n|---|---|\n| Closes TST-1 | yes |"),
        ("less than", "2 < 3, and a <b. Fixes TST-1"),
        ("with a line break", "Hello.<br>Fixes TST-1"),
        (
            "after code in HTML",
            "Renames <code>a b</code>. Fixes TST-1",
        ),
        (
            "after a block of it",
            "<pre>\na\n\nb\n</pre>\n\nFixes TST-1",
        ),
        (
            "after code in a table",
            "| <code>a</code> | b |\n|---|---|\n| c | <code>d</code> |\n\nFixes TST-1",
        ),
        (
            "after a sign like that of a picture",
            "It is `a`, or vec![1]. Fixes TST-1",
        ),
        ("with a letter in bold", "Fi<b>x</b>es TST-1"),
        (
            "with tags around both",
            "<b>Fixes</b> <a href='/a'>TST-1</a>",
        ),
        ("with other ends of lines", "Hello.\r\n\r\nFixes TST-1\r\n"),
        ("with a character that nobody sees", "Fixes T\u{200b}ST-1"),
    ] {
        assert_eq!(named("", "", shown), ["TST-1"], "{what}: {shown:?}");
    }
}

/// As an agent writes them. Only the first has the ID in the name of its branch.
#[test]
fn three_ordinary_pull_requests_each_name_their_issue() {
    let summary = "## Summary\n\n- Adds a button, see [the plan](docs/plan.md)\n- `cargo test` \
                   passes\n\n";
    let end = "\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n";
    for (branch, says) in [
        ("tst-1-add-a-button", ""),
        ("claude/happy-name", "**Fixes TST-1**"),
        (
            "claude/happy-name",
            "## Checks\n\n- [x] Tests pass\n- [x] Closes TST-1",
        ),
    ] {
        let body = format!("{summary}{says}{end}");
        assert_eq!(named(branch, "Add a button", &body), ["TST-1"], "{says}");
    }
}

/// What GitHub's page doesn't show, folds away, or shows as somebody else's words.
#[test]
fn a_description_only_counts_where_it_is_in_sight() {
    for (what, hidden) in [
        (
            "half in each of two blocks",
            "<div>Fi</div><div>xes TST-1</div>",
        ),
        ("the ID in the next one", "<p>Fixes </p><p>TST-1</p>"),
        (
            "half in each part of a list",
            "<ul><li>Fi<li>xes TST-1</ul>",
        ),
        ("a picture in the word", "Fi<img src='/a'>xes TST-1"),
        ("a tag in it that nobody knows", "Fi<abc>xes TST-1"),
        ("code in HTML", "<pre>Fixes TST-1</pre>"),
        ("the same in a line", "Hello <code>Fixes TST-1</code> there"),
        ("code between both", "Fixes <code>a</code> TST-1"),
        ("half a sign of code in the word", "Fi`xes TST-1"),
        ("the same in the ID", "Fixes TST`-1"),
        ("two in a row in it", "Fixes TS``T-1"),
        ("a second one in the word", "a ` b\nFi`xes TST-1"),
        ("code that never ends", "Hello <code>a\n\nFixes TST-1"),
        (
            "an end in another cell",
            "<code>a\nb | </code> |\n\nFixes TST-1",
        ),
        (
            "what a picture is called",
            "![Fixes TST-1](https://a.b/c.png)",
        ),
        ("the same with brackets", "![a [b] Fixes TST-1](/c)"),
        ("a stroke before one of them", "![a\\] Fixes TST-1](/c)"),
        (
            "two strokes before one that begins",
            "![a \\\\[b] Fixes TST-1](/c)",
        ),
        ("a picture from elsewhere", "![Fixes TST-1][a]\n\n[a]: /b"),
        ("the picture of a link", "[![Fixes TST-1](/a)](/b)"),
        ("its name on two lines", "![a\nFixes TST-1](/b)"),
        ("a comment", "<!-- fixes TST-1 fixes TST-2 -->"),
        ("one on some lines", "<!--\n\nfixes TST-1\n-->"),
        ("one in a line", "Hello <!-- fixes TST-1 --> there"),
        ("one that never ends", "Hello.\n\n<!-- one\n\nfixes TST-1"),
        (
            "one that begins in a line",
            "Hello <!-- one\nfixes TST-1 -->",
        ),
        ("one in a list", "- a\n  <!--\n-->\nfixes TST-1"),
        ("one that ends in code", "<!--\n`-->` <!--\nfixes TST-1"),
        ("another behind it", "<!-- a --> <!--\n\nfixes TST-1"),
        (
            "one in HTML that ends before it",
            "<div>\n<!--\n\na --> fixes TST-1",
        ),
        ("one in a quote", "> <!--\n\nfixes TST-1"),
        ("a sign for programs", "<?\nfixes TST-1\n?>"),
        ("a definition", "[//]: # (fixes TST-1)"),
        ("one on three lines", "[a]:\n/b\n\"fixes TST-1\""),
        ("where a link goes", "[notes](https://a.b/x,Fixes:TST-1)"),
        (
            "the same in a sentence",
            "See [the notes](https://a.b/Fixes:TST-1), please.",
        ),
        (
            "over the end of a line",
            "[notes](\nhttps://a.b/Fixes:TST-1)",
        ),
        (
            "with these around it",
            "[notes](<https://a.b/a Fixes: TST-1>)",
        ),
        ("with brackets in it", "[notes](/a(b)Fixes:TST-1)"),
        ("with a stroke before one", "[notes](/a\\)Fixes:TST-1)"),
        (
            "where a picture is",
            "![a picture](https://a.b/Fixes:TST-1)",
        ),
        ("a picture in a link", "[![a](/b)](https://a.b/Fixes:TST-1)"),
        ("the title of a link", "[notes](/a \"Fixes TST-1\")"),
        ("in other quotes", "[notes](/a 'Fixes TST-1')"),
        ("in brackets", "[notes](/a (Fixes TST-1))"),
        ("behind a bracket in it", "[a](/b \"c) Fixes TST-1\")"),
        ("the same in others", "[a](/b 'c) Fixes TST-1')"),
        ("the same in brackets", "[a](/b (c \\) Fixes TST-1))"),
        ("over two lines", "[notes](/a \"one\nFixes TST-1\")"),
        ("of a picture", "![a picture](/a \"Fixes TST-1\")"),
        (
            "behind where it goes on",
            "[notes](/a \"b\n> c\")\nFixes TST-1",
        ),
        (
            "what a link is called elsewhere",
            "[notes][Fixes TST-1]\n\n[Fixes TST-1]: /a",
        ),
        ("a list where it goes on", "[a](\n10) > fixes TST-1"),
        (
            "a link in what is none",
            "[a](b [c](/d \"e)\nfixes TST-1\")",
        ),
        (
            "half a tag behind a comment",
            "<!-- a --><a title=\"\n\">\nfixes TST-1",
        ),
        (
            "a tag in what it is called",
            "[a][<b title=\"] fixes TST-1\">",
        ),
        ("a tag in a title", "[a](/b \"<b title=\") fixes TST-1\">"),
        ("a tag in no link", "[a](b <b title=\") fixes TST-1\">"),
        ("a link without an end", "[notes](https://a.b/c Fixes TST-1"),
        (
            "the lines behind one",
            "[notes](https://a.b/c\n\nFixes TST-1",
        ),
        ("code in a link", "[notes](/a ` b) Fixes TST-1 ` c"),
        (
            "folded in a link",
            "<div>\n[a](<details>)\n</div>\n\nfixes TST-1",
        ),
        ("an address", "https://a.b/Fixes:TST-1"),
        ("two IDs in an address", "https://a.b/TST-2/Fixes:TST-1"),
        (
            "one that ends with the word",
            "See https://a.b/issues/Fixes: TST-1",
        ),
        (
            "one without a beginning",
            "See www.a.b/Fixes:TST-1 and a.b/Fixes:TST-1",
        ),
        ("one between signs", "<https://a.b/Fixes:TST-1>"),
        ("a title on two", "[a]: /b \"one\nfixes TST-1\""),
        ("a sign in the name", "[a\\]b]: /b \"fixes TST-1\""),
        (
            "a title with others in it",
            "[a]: /b 'c \"d\"\nfixes TST-1'",
        ),
        ("a name on two", "[a\nb]: /b \"fixes TST-1\""),
        ("one in a list", "- [a]: /b\n  'fixes TST-1'"),
        ("a footnote", "[^1]: fixes TST-1"),
        ("the rest of one", "[^1]: one\n\n    fixes TST-1"),
        ("the next line of one", "[^1]: one\nfixes TST-1"),
        (
            "one below a quote",
            "- a\n> b\n[^1]: one\n\n    fixes TST-1",
        ),
        ("folded away", "<details>\n\nfixes TST-1\n\n</details>"),
        (
            "in capitals",
            "<DETAILS open=''><summary>a</summary>\n\nfixes TST-1",
        ),
        (
            "one in another",
            "<details>\n<details>\n</details>\n\nfixes TST-1\n</details>",
        ),
        (
            "the end in code",
            "<details>\n\n`</details>`\n\nfixes TST-1",
        ),
        (
            "the end in a block of code",
            "<details>\n\n```\n</details>\n```\n\nfixes TST-1",
        ),
        (
            "the end in one in a list",
            "<details>\n\n- ```\n  </details>\n  ```\n\nfixes TST-1",
        ),
        (
            "the end behind half of code",
            "<details>\n\na ` b </details>\n`\n\nfixes TST-1",
        ),
        (
            "the end by spaces",
            "<details>\n\n    </details>\n\nfixes TST-1",
        ),
        (
            "the end in a comment",
            "<details>\n\n<!-- </details> -->\n\nfixes TST-1",
        ),
        (
            "the end in a quote",
            "<details>\n\n> </details>\n\nfixes TST-1",
        ),
        (
            "the end in a tag",
            "<details>\n\n<a title=\"</details>\">a</a>\n\nfixes TST-1",
        ),
        (
            "the end behind a stroke",
            "<details>\n\n\\</details>\n\nfixes TST-1",
        ),
        ("behind half of code", "a ` b <details>\n\nfixes TST-1"),
        ("behind half a sign in code", "- <pre> `<?`\n  fixes TST-1"),
        (
            "behind a stroke and in no code",
            "\\`<details>`\n\nfixes TST-1",
        ),
        (
            "behind half of code in no code",
            "a ` b\n`<details>` c\n\nfixes TST-1",
        ),
        ("in the words of a tag", "<a title=\"> fixes TST-1\">a</a>"),
        ("in half a tag", "<div>\n<a title=\"\n\nfixes TST-1\">"),
        (
            "behind half a tag that is none",
            "<a \"<details>\n\nfixes TST-1",
        ),
        (
            "the end with more in it",
            "<details>\n\na </details b>\n\nfixes TST-1",
        ),
        (
            "the end in a tag from a list",
            "- <blockquote><a title=\"\n\"></blockquote>\nfixes TST-1",
        ),
        (
            "the end in a tag from one of a list to the next",
            "- <b>\n- `<a title=\"\n  - > b\">fixes TST-1",
        ),
        (
            "a quote behind a comment with another end",
            "<!--\n--!>\n</div>\n<!--->\n- > fixes TST-1",
        ),
        (
            "in a sign for programs that goes on",
            "<? <b>\n\n> <details>\n\nfixes TST-1 ?>",
        ),
        (
            "a comment in HTML in a quote in a quote",
            ">> <b>`<!--`\n\nfixes TST-1",
        ),
        ("another sign that never ends", "<!B\n\nfixes TST-1"),
        ("a comment in HTML in a quote", "> <b>`<!--`\n\nfixes TST-1"),
        (
            "a footnote behind half a tag",
            "a <a title=\"\n[^1]: b\">fixes TST-1",
        ),
        ("behind a stroke", "\\` a ` <details> ` b `\n\nfixes TST-1"),
        ("behind a quote", "> a\n<details>\n\nfixes TST-1"),
        ("behind a comment", "<!-- a --> <details>\n\nfixes TST-1"),
        (
            "behind the end of one",
            "<!--\n--> <details>\n\nfixes TST-1",
        ),
        (
            "behind one that ends at once",
            "<!--> <details> -->\n\nfixes TST-1",
        ),
        (
            "behind another end",
            "<!--\n--!> <details>\n-->\nfixes TST-1",
        ),
        (
            "in HTML that looks like code",
            "<div>\n```\n<details>\n```\n</div>\n\nfixes TST-1",
        ),
        (
            "in HTML with a sign of code",
            "<div>\n`<details>`\n</div>\n\nfixes TST-1",
        ),
        (
            "in no block of code",
            "``` a`b\n<details>\n```\n\nfixes TST-1",
        ),
        (
            "where a list has ended",
            "- ```\n<details>\n```\n\nfixes TST-1",
        ),
        (
            "a quote in HTML",
            "<blockquote>\n\nfixes TST-1\n\n</blockquote>",
        ),
        ("a quote", "> fixes TST-1"),
        ("a quote in a quote", ">> fixes TST-1"),
        ("a quote in a list", "- > fixes TST-1"),
        ("a quote that goes on", "> a\nfixes TST-1"),
        ("behind a line that isn't empty", "> a\n\u{a0}\nfixes TST-1"),
        ("with single ends of lines", "> a\rfixes TST-1"),
        ("behind one", "a\r> fixes TST-1"),
        ("a tag for one in a quote", "> <blockquote>\n\nfixes TST-1"),
        (
            "folded behind the end of one",
            "> a</blockquote> <details>\n\nfixes TST-1",
        ),
        ("with a far comment", "> a\n    <!-- b -->\nfixes TST-1"),
        ("with no definition", "> a\n[b]: /c\nfixes TST-1"),
        (
            "with half a tag in HTML",
            "> <!-- a --><a title=\"\nb\">\n<pre>fixes TST-1",
        ),
        (
            "with half a tag",
            "> <a title=\"\n<pre title=\"b\">fixes TST-1",
        ),
        ("behind half a tag", "<a title=\"\n> b\"> fixes TST-1"),
        ("behind HTML", "<pre>\n</pre>\n> fixes TST-1"),
        ("behind HTML in other HTML", "<div>\n<pre>\n\n> fixes TST-1"),
        (
            "the end in a cell",
            "<details>\n\na | </details>\n\nfixes TST-1",
        ),
        (
            "the end in a cell behind HTML in a list",
            "- <pre>\n<details>\n\na | </details>\n\nfixes TST-1",
        ),
        (
            "the end far in a list",
            "<details>\n\n-     </details>\n\nfixes TST-1",
        ),
        (
            "the end of what is around it",
            "<blockquote>\n<details>\n</blockquote>\n\nfixes TST-1",
        ),
        ("code", "```\nfixes TST-1\n```"),
        ("code that never ends", "~~~\n\nfixes TST-1"),
        ("a shorter end", "````\n```\nfixes TST-1"),
        ("another end", "```\n~~~\nfixes TST-1"),
        ("an end with words", "```\n``` a\nfixes TST-1"),
        ("code in a list", "- ```\n  fixes TST-1\n  ```"),
        ("code by spaces", "a\n\n    fixes TST-1"),
        ("code by a tab", "a\n\n\tfixes TST-1"),
        ("code in a line", "Hello `fixes TST-1`"),
        ("code with two", "Hello ``fixes TST-1 ` a``"),
        ("words with code between them", "Fixes `one` TST-1"),
    ] {
        assert_eq!(named("", "", hidden), [""; 0], "{what}: {hidden:?}");
    }
}
