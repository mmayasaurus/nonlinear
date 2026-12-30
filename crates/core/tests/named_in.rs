//! An issue names another in its words. Only a choice makes it a tie.
#![allow(clippy::unwrap_used)]
mod common;

use common::asked::undo;
use common::bin::{empty, put_back, trash};
use common::edits::{agent_in, change_it, set};
use common::{create, new_issue, newest_event, question};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Field, IssueView, TrashKind, What};
use serde_json::json;

fn view(b: &Bench) -> IssueView {
    b.store.view_issue("TST-1").unwrap()
}

fn pair() -> Bench {
    let b = Bench::quick();
    b.issue("First");
    b.issue("Second");
    b
}

fn on(b: &Bench) -> i64 {
    change_it(
        b,
        What::Team("TST".into()),
        Field::RelatedByName,
        json!(false),
        json!(true),
    )
    .unwrap()[0]
}

#[test]
fn ten_comments_are_one_line_with_a_number() {
    let b = pair();
    let at = newest_event(&b);
    for _ in 0..10 {
        b.store
            .comment(
                &owner_ctx(),
                "TST-2",
                "[tst-1](TST-1) and TST-2, [the bug](/issue/TST-1) and [TST-1](/issue/TST-1)\n[plan][p] and [file](/issue/TST-1/file/1) and [x](/issue/TST-1?x)\n\n[p]: /issue/TST-1\n\n```\nTST-1\n```",
            )
            .unwrap();
    }
    assert_eq!(newest_event(&b), at + 10);
    assert_eq!(view(&b).named_in[0].times, 40);
    assert_eq!(view(&b).named_in_total, 1);
    assert!(
        b.store
            .changes_since(at)
            .unwrap()
            .issues
            .contains(&"TST-1".into())
    );
    assert!(b.store.view_issue("TST-2").unwrap().named_in.is_empty());
}

#[test]
fn a_number_taken_out_of_the_text_is_gone() {
    let b = pair();
    let mut new = new_issue("See TST-1");
    new.description = "TST-1".into();
    new.done_means = vec!["Check TST-1".into()];
    let id = create(&b, new);
    let a = b.agent("agent-a", "one");
    let ask = b.store.ask(&a.ctx(), question(&id)).unwrap();
    b.store.answer(&owner_ctx(), ask, "TST-1").unwrap();
    assert_eq!(view(&b).named_in[0].times, 3);
    b.store.answer(&owner_ctx(), ask, "Neither").unwrap();
    let event = set(&b, &id, Field::Description, json!("TST-1"), json!("")).unwrap()[0];
    assert_eq!(view(&b).named_in[0].times, 1);
    let line = b.store.view_issue(&id).unwrap().done_means[0].id;
    let removed = set(&b, &id, Field::DoneMeans, json!([{"id": line}]), json!([])).unwrap()[0];
    assert!(view(&b).named_in.is_empty());
    undo(&b, removed).unwrap();
    undo(&b, event).unwrap();
    assert_eq!(view(&b).named_in[0].times, 2);
    let comment = b.store.comment(&owner_ctx(), "TST-2", "TST-1").unwrap();
    change_it(
        &b,
        What::Comment(comment),
        Field::Body,
        json!("TST-1"),
        json!("Gone"),
    )
    .unwrap();
    assert_eq!(view(&b).named_in_total, 1);
}

#[test]
fn an_old_number_finds_the_issue() {
    let b = pair();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let ids = ["TST-1".to_owned()];
    b.store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    b.store
        .comment(&owner_ctx(), "TST-2", "TST-1 and OTH-1")
        .unwrap();
    assert_eq!(view(&b).named_in[0].times, 2);
}

#[test]
fn the_brief_leaves_it_out() {
    let b = pair();
    b.store.comment(&owner_ctx(), "TST-2", "TST-1").unwrap();
    assert!(
        !b.store
            .brief(&owner_ctx(), "TST-1", Some("related"))
            .unwrap()
            .contains("TST-2")
    );
    assert!(!view(&b).named_in[0].related);
}

#[test]
fn an_agent_sees_only_issues_of_its_teams() {
    let b = pair();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let a = agent_in(&b, "agent-a", &["TST"]);
    let mut new = new_issue("Hidden");
    new.team = Some("OTH".into());
    new.description = "TST-1".into();
    create(&b, new);
    assert_eq!(view(&b).named_in_total, 1);
    on(&b);
    let shown = || b.store.view_issue_for(&a.ctx(), "TST-1").unwrap();
    assert_eq!(shown().named_in_total, 0);
    let brief = || b.store.brief(&a.ctx(), "TST-1", None).unwrap();
    assert!(!json!(shown()).to_string().contains("OTH-1"));
    assert!(!brief().contains("OTH-1"));
    // What was tied on purpose is shown to everybody. Else nobody would know that it is blocked.
    b.store
        .relate(&owner_ctx(), "OTH-1", "blocks", "TST-1")
        .unwrap();
    assert_eq!(shown().blocked_by, ["OTH-1"]);
    assert!(brief().contains("OTH-1"));
}

#[test]
fn a_text_in_the_trash_names_nothing() {
    let b = pair();
    let comment = b.store.comment(&owner_ctx(), "TST-2", "TST-1").unwrap();
    on(&b);
    trash(&b, TrashKind::Comment, comment);
    assert_eq!(view(&b).named_in_total, 0);
    assert!(b.store.not_related(&owner_ctx(), "TST-2", "TST-1").is_err());
    put_back(&b, TrashKind::Comment, comment);
    assert_eq!(view(&b).named_in_total, 1);
    trash(&b, TrashKind::Issue, "TST-2");
    assert_eq!(view(&b).named_in_total, 0);
    put_back(&b, TrashKind::Issue, "TST-2");
    assert_eq!(view(&b).named_in_total, 1);
    let event = b.store.not_related(&owner_ctx(), "TST-2", "TST-1").unwrap()[0];
    trash(&b, TrashKind::Issue, "TST-1");
    assert!(undo(&b, event).is_err());
    put_back(&b, TrashKind::Issue, "TST-1");
    let back = undo(&b, event).unwrap().events[0];
    trash(&b, TrashKind::Issue, "TST-2");
    empty(&b, &[(TrashKind::Issue, &"TST-2")]);
    assert!(undo(&b, back).is_err());
    assert_eq!(view(&b).named_in_total, 0);
}

#[test]
fn from_outside_it_is_marked_and_never_related() {
    let b = pair();
    b.store
        .comment_from(&owner_ctx(), "TST-2", "TST-1", true)
        .unwrap();
    on(&b);
    let line = &view(&b).named_in[0];
    assert!(line.outside);
    assert!(!line.related);
    b.store.comment(&owner_ctx(), "TST-2", "TST-1").unwrap();
    let mixed = &view(&b).named_in[0];
    assert!(mixed.related && !mixed.outside);
    assert_eq!(mixed.times, 2);
}

#[test]
fn make_it_related_is_a_relation_like_any_other() {
    let b = pair();
    b.store.comment(&owner_ctx(), "TST-2", "TST-1").unwrap();
    let events = b
        .store
        .relate(&owner_ctx(), "TST-1", "related", "TST-2")
        .unwrap();
    assert_eq!(view(&b).named_in_total, 0);
    assert_eq!(view(&b).links[0].issue, "TST-2");
    undo(&b, events[0]).unwrap();
    assert_eq!(view(&b).named_in_total, 1);
}

#[test]
fn with_the_setting_on_it_counts_as_related_until_taken_away() {
    let b = pair();
    let comment = || b.store.comment(&owner_ctx(), "TST-2", "TST-1").unwrap();
    comment();
    let setting = on(&b);
    let shown = || {
        b.store
            .brief(&owner_ctx(), "TST-1", Some("related"))
            .unwrap()
            .contains("TST-2")
    };
    assert!(shown());
    assert!(view(&b).links.is_empty());
    assert!(view(&b).named_in[0].related);
    let events = b.store.not_related(&owner_ctx(), "TST-2", "TST-1").unwrap();
    comment();
    assert!(!shown());
    assert!(!view(&b).named_in[0].related);
    undo(&b, events[0]).unwrap();
    assert!(shown());
    undo(&b, setting).unwrap();
    assert!(!shown());
}

#[test]
fn only_fifty_of_five_hundred_come_with_the_issue() {
    let b = Bench::quick();
    b.issue("First");
    let mut new = new_issue("Another");
    new.description = "TST-1".into();
    for i in 0..500 {
        new.outside = i == 499;
        create(&b, new.clone());
    }
    let seen = view(&b);
    assert_eq!(seen.named_in_total, 500);
    assert_eq!(seen.named_in.len(), 50);
    let all = b.store.named_in("TST-1").unwrap();
    assert_eq!(all.len(), 500);
    assert_eq!(all[0].id, "TST-501");
    b.store.comment(&owner_ctx(), "TST-2", "TST-1").unwrap();
    assert_eq!(b.store.named_in("TST-1").unwrap()[0].id, "TST-2");

    // Both headings need their first lines, even when the only outside text came last.
    on(&b);
    let seen = view(&b);
    assert_eq!(seen.related_by_name, 499);
    assert!(seen.named_in.iter().any(|line| line.outside));
    let related = b
        .store
        .brief(&owner_ctx(), "TST-1", Some("related"))
        .unwrap();
    assert_eq!(related.matches("Related to TST-").count(), 499);
    create(&b, new);
    let expanded = b.store.named_in("TST-1").unwrap();
    assert_eq!(expanded.len(), 500);
    assert!(expanded[0].related && !expanded[499].related);
}
