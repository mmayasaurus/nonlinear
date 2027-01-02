use nonlinear_server::MacNotice;
use nonlinear_wire::InboxKind;
use nonlinear_wire::is_readable_line;

use super::{Card, clean};

pub fn notice(line: i64, kind: InboxKind) -> MacNotice {
    MacNotice {
        account: None,
        ask: (kind == InboxKind::Reported).then_some(line),
        line,
        at: 1_000 + line,
        kind,
        by: Some("agent-a".into()),
        issue: Some(format!("TST-{line}")),
        title: Some(format!("The issue {line}")),
        corrected: false,
    }
}

#[test]
fn a_notice_says_what_happened_and_the_issue() {
    let above = Some("Test copy");
    assert_eq!(
        Card::of(&[notice(4, InboxKind::Asked)], "one", above).above,
        above
    );
    let with_an_issue = InboxKind::ALL
        .iter()
        .filter(|kind| **kind != InboxKind::NewFolder);
    let titles = with_an_issue.map(|&kind| {
        let card = Card::of(&[notice(4, kind)], "one", None);
        assert_eq!(card.text, "TST-4, The issue 4");
        assert_eq!(card.above, None);
        assert_eq!(
            card.address,
            if kind == InboxKind::Reported {
                "/waiting?open=ask-4"
            } else {
                "/issue/TST-4"
            }
        );
        assert_eq!(
            (&*card.name, &*card.lines),
            ("one-4-4-4037027726", &[4][..])
        );
        card.title
    });
    assert_eq!(
        titles.collect::<Vec<_>>(),
        [
            "agent-a has a question for you",
            "agent-a passed on your answer",
            "agent-a is stuck",
            "Work needs your review",
            "An issue is unclaimed",
            "Nonlinear encountered a problem",
            "agent-a sent work back",
            "agent-a completed an issue",
            "A snoozed issue is back",
            "An agent reacted",
            "A pull request was merged",
            "agent-a sent you a message in Rooms",
            "Two agents need your help in Rooms",
            "New in Triage",
            "Automation",
            "agent-a drafted a project update",
            "agent-a added a note or reply on a page",
            "Voting ended. Open the issue to review the results.",
            "The last round of opinions ended.",
            "agent-a updated an issue",
            "Issues added to a saved view",
            "agent-a suggested changes to a page",
            "AI account usage",
            "agent-a replied on a canvas",
        ]
    );
}

#[test]
fn what_isnt_known_is_left_out() {
    let mut bare = notice(4, InboxKind::Stuck);
    (bare.by, bare.title) = (None, None);
    let card = Card::of(std::slice::from_ref(&bare), "one", None);
    assert_eq!((&*card.title, &*card.text), ("An agent is stuck", "TST-4"));
    // A name that shows as nothing is none.
    bare.by = Some(" \u{200b}".into());
    bare.title = Some("\u{202e}\n".into());
    assert_eq!(Card::of(std::slice::from_ref(&bare), "one", None), card);
    let mut own = notice(5, InboxKind::FromNonlinear);
    (own.by, own.issue, own.title) = (None, None, None);
    let card = Card::of(&[own], "one", None);
    assert_eq!(card.text, "Open Nonlinear for details.");
    assert_eq!(card.address, "/waiting");
}

/// Anybody can have named a folder, and the file in it. A locked screen shows neither of them, also
/// if they come along by mistake.
#[test]
fn a_new_folder_is_never_named() {
    let bare = MacNotice {
        account: None,
        ask: None,
        line: 4,
        at: 1_000,
        kind: InboxKind::NewFolder,
        by: None,
        issue: None,
        title: None,
        corrected: false,
    };
    let card = Card::of(std::slice::from_ref(&bare), "one", None);
    assert_eq!(card.title, "Confirm an agent’s identity");
    assert_eq!(card.text, "An agent has started in a new folder.");
    assert_eq!(card.address, "/waiting");
    let named = MacNotice {
        by: Some("agent-a".into()),
        issue: Some("TST-4".into()),
        title: Some("/Users/somebody/A secret plan".into()),
        ..bare.clone()
    };
    assert_eq!(Card::of(&[named], "one", None), card);
    assert_ne!(
        super::destination(&bare),
        super::destination(&notice(5, InboxKind::Finished))
    );
}

#[test]
fn several_are_a_number_and_no_titles() {
    let of = |all: &[(i64, InboxKind)]| {
        let all: Vec<_> = all.iter().map(|&(line, kind)| notice(line, kind)).collect();
        let card = Card::of(&all, "one", None);
        (card.title, card.text, card.address, card.lines)
    };
    let four = |title: &str, text: &str, address: &str, lines: &[i64]| {
        (title.into(), text.into(), address.into(), lines.to_vec())
    };
    use InboxKind::{Asked, Finished, PullMerged, Stuck};
    assert_eq!(
        of(&[(4, Asked), (5, Asked), (9, Asked)]),
        four(
            "3 items need your attention",
            "Open Nonlinear for details.",
            "/waiting",
            &[4, 5, 9]
        )
    );
    // Nothing that is stuck stands under "Waiting on you".
    assert_eq!(of(&[(4, Stuck), (5, Stuck)]).2, "/inbox");
    assert_eq!(
        of(&[(4, Finished), (5, PullMerged)]),
        four(
            "2 updates",
            "Open Nonlinear for details.",
            "/inbox",
            &[4, 5]
        )
    );
    assert_ne!(
        super::destination(&notice(4, Asked)),
        super::destination(&notice(5, Finished))
    );
    // All about one issue: there it is.
    let mut same = [notice(4, Finished), notice(5, Stuck)];
    same[1].issue = same[0].issue.clone();
    assert_eq!(Card::of(&same, "one", None).address, "/issue/TST-4");
}

/// Else the second would take the place of the first, and the Mac couldn't tell them apart.
#[test]
fn two_that_stand_for_other_lines_have_other_names() {
    let name = |lines: [i64; 3]| {
        let all = lines.map(|line| notice(line, InboxKind::Asked));
        Card::of(&all, "one", None).name
    };
    // Written out, so that it can't change unnoticed: a later start of the app has to make it again.
    assert_eq!(name([1, 2, 4]), "one-1-4-469374214");
    assert_eq!(name([1, 2, 4]), name([1, 2, 4]));
    assert_ne!(name([1, 3, 4]), name([1, 2, 4]));
}

/// The address goes into the notice, and comes back with a click.
#[test]
fn an_issue_that_is_none_leads_nowhere_else() {
    for odd in [
        "",
        "TST-1/../x",
        "TST 1",
        "//example.com",
        "TST-1?a",
        "TST-é",
    ] {
        let mut one = notice(4, InboxKind::Asked);
        one.issue = Some(odd.into());
        assert_eq!(Card::of(&[one], "one", None).address, "/waiting", "{odd}");
    }
}

/// Also for a single one: not everything stands under "Waiting on you".
#[test]
fn without_an_issue_the_kind_says_where_a_notice_leads() {
    let mut low = notice(4, InboxKind::AccountLow);
    low.issue = None;
    low.account = Some("key/1".into());
    let card = Card::of(&[low], "one", None);
    assert_eq!(card.address, "/settings/accounts?account=key/1");
    assert!(super::opens_account(&card.address));
    let waits = [
        InboxKind::Asked,
        InboxKind::Reported,
        InboxKind::NeedsYourCheck,
        InboxKind::FromNonlinear,
        InboxKind::NewFolder,
    ];
    for kind in InboxKind::ALL {
        let mut one = notice(4, kind);
        one.issue = None;
        one.ask = None;
        let leads = if kind == InboxKind::AccountLow {
            "/settings/accounts"
        } else if waits.contains(&kind) {
            "/waiting"
        } else {
            "/inbox"
        };
        assert_eq!(Card::of(&[one], "one", None).address, leads, "{kind:?}");
        if kind == InboxKind::Reported {
            continue;
        }
        let pair = [notice(4, kind), notice(5, kind)];
        assert_eq!(Card::of(&pair, "one", None).address, leads, "{kind:?}");
    }
}

#[test]
fn a_title_is_one_line_that_can_be_read() {
    for (title, shown) in [
        ("two\nlines\tand\r\nmore", "two lines and more"),
        (
            "one\u{2028}two\u{2029}three\u{85}four",
            "one two three four",
        ),
        ("a \u{202e}back\u{202c}wards", "a backwards"),
        ("a\u{2066}b\u{2069}c\u{200f}", "abc"),
        ("\u{1b}[31mred\0", "[31mred"),
        ("hid\u{200b}den\u{feff}", "hidden"),
        ("tag\u{e0041}\u{e0042}", "tag"),
        ("  spaces   everywhere ", "spaces everywhere"),
        ("שלום and مرحبا", "שלום and مرحبا"),
        (
            "a family 👩\u{200d}👩\u{200d}👧",
            "a family 👩\u{200d}👩\u{200d}👧",
        ),
        ("a heart ❤\u{fe0f}", "a heart ❤\u{fe0f}"),
        // Only what hides goes, and not the family with it.
        ("hid\u{200b}den 👩\u{200d}👧", "hidden 👩\u{200d}👧"),
        // One joiner goes, and then another one stands where none may.
        ("a\u{200d}\u{200b}\u{200d}b", "ab"),
    ] {
        assert_eq!(clean(title, 100), shown, "{title:?}");
    }
    assert_eq!(clean(&"a".repeat(100), 100), "a".repeat(100));
    assert_eq!(clean(&"a".repeat(101), 100), format!("{}…", "a".repeat(99)));
    assert_eq!(clean("one two three", 8), "one two…");
    // At the last space, if that is near. A sign that is made of several isn't cut in two then.
    let long = "word ".repeat(23);
    let family = "👩\u{200d}👩\u{200d}👧\u{200d}👦";
    let flag = "\u{1f1e6}\u{1f1f9}";
    for last in [family, flag, "abcdefgh"] {
        assert_eq!(
            clean(&format!("{long}{last} and more"), 117),
            format!("{}…", long.trim_end())
        );
    }
    let one_word = format!("begin {}", "a".repeat(200));
    assert_eq!(clean(&one_word, 100).chars().count(), 100);
}

/// Whatever somebody writes. The characters are those that turn, hide, join or break.
#[test]
fn no_title_gets_around_that() {
    let odd: Vec<char> = "ab \n\r\t\0\u{1b}\u{85}\u{ad}\u{61c}\u{180e}\u{200b}\u{200c}\u{200d}\
        \u{200e}\u{202a}\u{202e}\u{2028}\u{2029}\u{2060}\u{2066}\u{2069}\u{fe0f}\u{feff}\
        \u{e0001}\u{e0067}\u{e007f}\u{e0100}🏴❤漢ا"
        .chars()
        .collect();
    let mut number: u64 = 7;
    for _ in 0..20_000 {
        let mut next = || {
            // Marsaglia's xorshift.
            number ^= number << 13;
            number ^= number >> 7;
            number ^= number << 17;
            usize::try_from(number >> 33).unwrap()
        };
        let long = next() % 30;
        let title: String = (0..long).map(|_| odd[next() % odd.len()]).collect();
        let shown = clean(&title, 12);
        assert!(is_readable_line(&shown), "{title:?} became {shown:?}");
        assert!(shown.chars().count() <= 12, "{title:?} became {shown:?}");
        assert_eq!(shown.trim(), shown);
    }
}

/// A crew that is busy all night makes many.
#[test]
fn the_name_of_a_notice_doesnt_grow() {
    let all: Vec<_> = (1_000..3_000)
        .map(|line| notice(line, InboxKind::Asked))
        .collect();
    let card = Card::of(&all, "one", None);
    assert_eq!(card.name, "one-1000-2999-3904027875");
    assert_eq!(card.lines.len(), 2_000);
}

/// The Mac shows much less of it, and whoever wrote it can write as much as they like.
#[test]
fn neither_a_title_nor_a_name_takes_more_than_its_place() {
    let mut one = notice(4, InboxKind::Stuck);
    one.title = Some("a".repeat(10_000));
    one.by = Some("b".repeat(10_000));
    let card = Card::of(&[one], "one", None);
    assert_eq!(card.text, format!("TST-4, {}…", "a".repeat(119)));
    assert_eq!(card.title, format!("{}… is stuck", "b".repeat(39)));
}
