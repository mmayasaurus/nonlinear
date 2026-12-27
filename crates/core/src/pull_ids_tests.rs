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
        from: None,
        merged_at: None,
        updated_at: 0,
    }
}

fn named(branch: &str, title: &str, body: &str) -> Vec<String> {
    let named = named_in(&pull(branch, title, body));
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
