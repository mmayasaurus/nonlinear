//! Undo and the trash when more than one thing is on its way: several in one call, something
//! that is in the trash already, and what others do in between.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{attach, these, trash};
use common::edits::{all_there_is, difference, invalid, new_project, nothing_changes};
use common::{create, new_issue};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{NewLabel, TrashId, TrashKind};
use serde_json::Value;

/// One thing of each kind, all of them on or in each other as far as that goes.
fn one_of_each() -> (Bench, Vec<TrashId>) {
    let b = Bench::quick();
    let owner = owner_ctx;
    b.store.add_team(&owner(), "OTH", "Other").unwrap();
    let mut new = new_project("The project");
    new.team = "OTH".into();
    let project = b.store.add_project(&owner(), new).unwrap();
    let mut new = new_issue("The issue");
    (new.team, new.project) = (Some("OTH".into()), Some(project));
    new.labels = vec!["For every team".into()];
    let issue = create(&b, new);
    let comment = b.store.comment(&owner(), &issue, "The comment").unwrap();
    let file = attach(&b, &owner(), &issue, "file.csv", b"1");
    let fact = b
        .store
        .learn(&owner(), "rule", "The fact", None, Some(project))
        .unwrap();
    let new = NewLabel {
        team: Some("OTH".into()),
        group: None,
        name: "The label".into(),
        color: None,
    };
    let label = b.store.add_label_to_team(&owner(), new).unwrap();
    let crew = b.agent("agent-a", "one").id;
    let all = these(&[
        (TrashKind::Team, &"OTH"),
        (TrashKind::Project, &project),
        (TrashKind::Issue, &issue),
        (TrashKind::Comment, &comment),
        (TrashKind::File, &file),
        (TrashKind::Fact, &fact),
        (TrashKind::Label, &label),
        (TrashKind::Crew, &crew),
    ]);
    (b, all)
}

fn same(before: &Value, b: &Bench, what: &str) {
    let other = difference(before, &all_there_is(b));
    assert!(other.is_empty(), "{what}: {}", other.join("\n"));
}

/// Whatever holds the other, and whichever of them is named first. One that is named twice
/// goes once.
#[test]
fn any_two_things_go_into_the_trash_and_come_back_in_any_order() {
    let (b, all) = one_of_each();
    let before = all_there_is(&b);
    let owner = owner_ctx;
    let undo = |event: &i64| b.store.undo(&owner(), *event, false).unwrap().events;
    for one in &all {
        for other in &all {
            let what = format!("{one:?}, then {other:?}");
            let both = [one.clone(), other.clone()];
            let there = b.store.trash_all(&owner(), &both).expect(&what);
            let gone = all_there_is(&b);
            assert_ne!(gone, before, "{what}");
            let back = undo(there.last().unwrap());
            same(&before, &b, &what);
            // There once more, and back by hand.
            undo(&back[0]);
            same(&gone, &b, &what);
            b.store.put_all_back(&owner(), &both).expect(&what);
            same(&before, &b, &what);
        }
    }
}

#[test]
fn an_issue_that_is_named_by_its_old_id_and_its_new_one_goes_once() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let old = b.issue("Moves");
    let moved = b.store.move_to_team(&owner_ctx(), &[old.clone()], "OTH");
    let new = moved.unwrap().remove(0).to;
    let before = all_there_is(&b);
    let both = these(&[(TrashKind::Issue, &old), (TrashKind::Issue, &new)]);
    let events = b.store.trash_all(&owner_ctx(), &both).unwrap();
    assert_eq!(events.len(), 1);
    b.store.undo(&owner_ctx(), events[0], false).unwrap();
    same(&before, &b, "back");
}

/// Its project brought it along, and brings it back.
#[test]
fn an_issue_comes_back_with_its_project_also_if_it_is_named() {
    let (b, all) = one_of_each();
    let before = all_there_is(&b);
    trash(&b, TrashKind::Project, &all[1].id);
    let both = [all[2].clone(), all[1].clone()];
    b.store.put_all_back(&owner_ctx(), &both).unwrap();
    same(&before, &b, "back");
}

/// It can't be seen any more without what it is on or in, and it couldn't come back alone.
#[test]
fn what_is_in_something_that_is_in_the_trash_is_there_already() {
    let (b, all) = one_of_each();
    let [team, project, issue, ..] = &all[..] else {
        panic!("one of each")
    };
    let holds = |one: &TrashId, other: &TrashId| match one.kind {
        TrashKind::Team => !matches!(other.kind, TrashKind::Team | TrashKind::Crew),
        TrashKind::Project => matches!(other.kind, TrashKind::Issue | TrashKind::Fact),
        _ => matches!(other.kind, TrashKind::Comment | TrashKind::File),
    };
    for (one, called) in [
        (team, "The team OTH is in the trash, and "),
        (project, "The project \"The project\" is in the trash, and "),
        (issue, "OTH-1 is in the trash, and "),
    ] {
        trash(&b, one.kind, &one.id);
        for other in all.iter().filter(|other| holds(one, other)) {
            let e = nothing_changes(&b, &owner_ctx(), |ctx| {
                b.store.trash(ctx, other.kind, &other.id)
            });
            let words = invalid::<()>(Err(e));
            let its_own = one.kind == TrashKind::Project && other.kind == TrashKind::Issue;
            match its_own {
                true => assert_eq!(words, "OTH-1 is in the trash already."),
                false => {
                    assert!(words.starts_with(called), "{other:?}: {words}");
                    assert!(words.ends_with(" went there with it."), "{words}");
                }
            }
        }
        common::bin::put_back(&b, one.kind, &one.id);
    }
}
