//! Undo and the trash when more than one thing is on its way: several in one call, something
//! that is in the trash already, and what others do in between.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{attach, empty, put_back, these, trash};
use common::edits::{
    add, all_there_is, difference, invalid, new_project, nothing_changes, row, set,
};
use common::{create, new_issue, newest_event};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Field, NewLabel, TrashId, TrashKind};
use serde_json::{Value, json};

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
        put_back(&b, one.kind, &one.id);
    }
}

// ---- A parent in the trash ----

/// It doesn't show then, and whoever gives the issue another one hears nothing of it. Once
/// that is taken back and the parent comes back, the issue is below it again.
#[test]
fn a_parent_in_the_trash_is_there_again_when_another_one_goes_back() {
    let b = Bench::quick();
    let (above, other) = (b.issue("Above"), b.issue("Another one"));
    let id = b.issue("Below");
    let parent = |from: Value, to: Value| set(&b, &id, Field::Parent, from, to).unwrap();
    let undo = |events: &[i64]| b.store.undo(&owner_ctx(), events[0], false).unwrap().events;
    parent(json!(null), json!(above));
    trash(&b, TrashKind::Issue, &above);
    let before = all_there_is(&b);
    assert_eq!(row(&b, &id).parent, None);

    let events = parent(json!(null), json!(other));
    let there = all_there_is(&b);
    let events = undo(&events);
    same(&before, &b, "back");
    // As often as somebody likes.
    let events = undo(&events);
    same(&there, &b, "there again");
    undo(&events);
    same(&before, &b, "back again");
    put_back(&b, TrashKind::Issue, &above);
    assert_eq!(row(&b, &id).parent.as_deref(), Some(&*above));

    // It can be back by then, and it is what was there all the same.
    trash(&b, TrashKind::Issue, &above);
    let events = parent(json!(null), json!(other));
    put_back(&b, TrashKind::Issue, &above);
    undo(&events);
    assert_eq!(row(&b, &id).parent.as_deref(), Some(&*above));
}

/// Whoever says that there should be none sees none, so they don't mean this one.
#[test]
fn no_parent_where_none_shows_changes_nothing() {
    let b = Bench::quick();
    let (above, id) = (b.issue("Above"), b.issue("Below"));
    set(&b, &id, Field::Parent, json!(null), json!(above)).unwrap();
    trash(&b, TrashKind::Issue, &above);
    let (before, at) = (all_there_is(&b), newest_event(&b));
    let events = set(&b, &id, Field::Parent, json!(null), json!(null)).unwrap();
    assert_eq!((events, newest_event(&b)), (vec![], at));
    same(&before, &b, "nothing");
}

/// Its number still stands in the history.
#[test]
fn a_parent_that_was_removed_for_good_doesnt_come_back() {
    let b = Bench::quick();
    let (above, other) = (b.issue("Above"), b.issue("Another one"));
    let id = b.issue("Below");
    set(&b, &id, Field::Parent, json!(null), json!(above)).unwrap();
    trash(&b, TrashKind::Issue, &above);
    let events = set(&b, &id, Field::Parent, json!(null), json!(other)).unwrap();
    empty(&b, &[(TrashKind::Issue, &above)]);
    b.store.undo(&owner_ctx(), events[0], false).unwrap();
    let kept: Option<i64> = b
        .store
        .read(|c| {
            let sql = "SELECT parent_id FROM issues WHERE title = 'Below'";
            Ok(c.query_row(sql, [], |r| r.get(0))?)
        })
        .unwrap();
    assert_eq!((row(&b, &id).parent, kept), (None, None));
}

/// Somebody can have put it below the issue meanwhile.
#[test]
fn a_parent_that_comes_back_makes_no_circle() {
    let b = Bench::quick();
    let (above, other) = (b.issue("Above"), b.issue("Another one"));
    let id = b.issue("Below");
    set(&b, &id, Field::Parent, json!(null), json!(above)).unwrap();
    trash(&b, TrashKind::Issue, &above);
    let events = set(&b, &id, Field::Parent, json!(null), json!(other)).unwrap();
    put_back(&b, TrashKind::Issue, &above);
    set(&b, &above, Field::Parent, json!(null), json!(id)).unwrap();
    let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, events[0], true));
    let words = "That would make a circle: TST-1 is below TST-3.";
    assert_eq!(e.to_string(), words);
}

// ---- A label in the trash ----

/// An issue with "Kind › Bug", which is in the trash, and one with "Kind › Slow". The numbers
/// of the two labels.
fn one_label_in_the_trash() -> (Bench, String, [i64; 2]) {
    let b = Bench::quick();
    let (id, other) = (b.issue("Has a bug"), b.issue("Is slow"));
    b.store.add_label(&owner_ctx(), &id, "Kind › Bug").unwrap();
    b.store
        .add_label(&owner_ctx(), &other, "Kind › Slow")
        .unwrap();
    let labels = [&id, &other].map(|id| row(&b, id).labels[0]);
    trash(&b, TrashKind::Label, labels[0]);
    assert_eq!(row(&b, &id).labels, [0; 0]);
    (b, id, labels)
}

/// Whoever puts another one of its group on sees no label there, says so, and is never
/// refused for one that they can't see. That one stays on, whatever way the other comes.
#[test]
fn a_label_in_the_trash_is_in_nobodys_way() {
    let nothing = json!({ "add": [], "remove": [] });
    let ways: [&dyn Fn(&Bench, &str, i64); 4] = [
        &|b, id, slow| {
            set(b, id, Field::Labels, nothing.clone(), add(json!([slow]))).unwrap();
        },
        &|b, id, slow| {
            let off = json!({ "add": [], "remove": [slow] });
            set(b, id, Field::Labels, off, add(json!([slow]))).unwrap();
        },
        &|b, id, slow| {
            set(b, id, Field::Labels, json!(null), add(json!([slow]))).unwrap();
        },
        &|b, id, _| {
            b.store.add_label(&owner_ctx(), id, "kind › slow").unwrap();
        },
    ];
    for (n, way) in ways.iter().enumerate() {
        let (b, id, [bug, slow]) = one_label_in_the_trash();
        let before = all_there_is(&b);
        way(&b, &id, slow);
        assert_eq!(row(&b, &id).labels, [slow], "way {n}");
        let event = newest_event(&b);

        // Both would show, and the group allows one.
        let e = b
            .store
            .put_back(&owner_ctx(), TrashKind::Label, &bug.to_string());
        let words = invalid(e);
        assert!(words.contains("allows only one"), "way {n}: {words}");

        b.store.undo(&owner_ctx(), event, false).unwrap();
        same(&before, &b, &format!("way {n}"));
        put_back(&b, TrashKind::Label, bug);
        assert_eq!(row(&b, &id).labels, [bug], "way {n}");
    }
}

/// Its number says nothing to a person.
#[test]
fn a_label_that_cant_be_put_on_because_it_is_in_the_trash_is_named() {
    let (b, id, [bug, slow]) = one_label_in_the_trash();
    put_back(&b, TrashKind::Label, bug);
    set(&b, &id, Field::Labels, json!(null), add(json!([slow]))).unwrap();
    let event = newest_event(&b);
    trash(&b, TrashKind::Label, bug);
    let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, event, true));
    let words = "The label \"Kind › Bug\" is in the trash. Put it back first.";
    assert_eq!(e.to_string(), words);
    let on = add(json!([bug]));
    assert_eq!(invalid(set(&b, &id, Field::Labels, json!(null), on)), words);
}
