//! Undo and the trash when more than one thing is on its way: several in one call, something
//! that is in the trash already, and what others do in between.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeMap;
use std::slice;

use common::asked::{undo, undo_anyway};
use common::bin::{attach, empty, put_back, these, to_trash, trash, trashed};
use common::edits::{
    add, agent_in, all_there_is, basics, change, change_it, column, difference, drag, edit,
    events_after, invalid, kinds, left, new_project, nothing_changes, remove, row, set, status,
};
use common::{create, new_issue, newest_event, row_number, seed, who};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    ChangedSince, CoreError, Ctx, Edit, Field, HadIt, NewLabel, SignOn, TrashId, TrashKind, Tx,
    What,
};
use rusqlite::Connection;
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
    new.labels = vec!["Another label".into()];
    let issue = create(&b, new);
    let comment = b.store.comment(&owner(), &issue, "The comment").unwrap();
    let file = attach(&b, &owner(), &issue, "file.csv", b"1");
    let link = b
        .store
        .add_link(&owner(), &issue, "https://example.org", "More")
        .unwrap();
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
        (TrashKind::Link, &link),
        (TrashKind::Fact, &fact),
        (TrashKind::Label, &label),
        (TrashKind::Crew, &crew),
    ]);
    (b, all)
}

fn sign_on(b: &Bench) -> SignOn {
    SignOn {
        program: "test".into(),
        folder: b.dir.path().into(),
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: false,
    }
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
    let undo = |event: &i64| b.store.undo(&owner(), *event, None).unwrap().events;
    for one in &all {
        for other in &all {
            let what = format!("{one:?}, then {other:?}");
            let both = [one.clone(), other.clone()];
            let there = b.store.trash_all(&owner(), &to_trash(&both)).expect(&what);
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
    let moved = b.store.move_to_team(
        &owner_ctx(),
        slice::from_ref(&old),
        "OTH",
        &b.shown_all(slice::from_ref(&old)),
    );
    let new = moved.unwrap().issues.remove(0).to;
    let before = all_there_is(&b);
    let both = these(&[(TrashKind::Issue, &old), (TrashKind::Issue, &new)]);
    let events = b.store.trash_all(&owner_ctx(), &to_trash(&both)).unwrap();
    assert_eq!(events.len(), 1);
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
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

/// What is on or in something can be in the trash by itself, and before that. It stays there
/// until the other one is back, however far up that is.
#[test]
fn nothing_comes_back_alone_into_something_that_is_in_the_trash() {
    let (b, all) = one_of_each();
    let [team, project, issue, comment, file, link, fact, label, _] = &all[..] else {
        panic!("one of each")
    };
    for (one, called, others) in [
        (
            team,
            "The team OTH",
            &[project, issue, comment, file, link, fact, label][..],
        ),
        (project, "The project \"The project\"", &[fact]),
        (issue, "OTH-1", &[comment, file, link]),
    ] {
        for other in others {
            trash(&b, other.kind, &other.id);
            trash(&b, one.kind, &one.id);
            let e = nothing_changes(&b, &owner_ctx(), |ctx| {
                b.store.put_back(ctx, other.kind, &other.id)
            });
            let words = invalid::<()>(Err(e));
            assert!(
                words.starts_with(&format!(
                    "{called} is in Trash. Restore it before restoring "
                )),
                "{other:?}: {words}"
            );
            assert!(words.ends_with('.'));
            put_back(&b, one.kind, &one.id);
            put_back(&b, other.kind, &other.id);
        }
    }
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
        _ => matches!(
            other.kind,
            TrashKind::Comment | TrashKind::File | TrashKind::Link
        ),
    };
    for (one, called) in [
        (team, "The team OTH is in Trash, and "),
        (project, "The project \"The project\" is in Trash, and "),
        (issue, "OTH-1 is in Trash, and "),
    ] {
        trash(&b, one.kind, &one.id);
        for other in all.iter().filter(|other| holds(one, other)) {
            let e = nothing_changes(&b, &owner_ctx(), |ctx| {
                b.store.trash(ctx, other.kind, &other.id)
            });
            let words = invalid::<()>(Err(e));
            let its_own = one.kind == TrashKind::Project && other.kind == TrashKind::Issue;
            match its_own {
                true => assert_eq!(words, "OTH-1 is already in Trash."),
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
    let undo = |events: &[i64]| b.store.undo(&owner_ctx(), events[0], None).unwrap().events;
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

/// The parent that an issue got went into the trash since. Nobody has changed anything about
/// the issue, so nothing is asked, and it isn't below that one when it comes back.
#[test]
fn a_parent_that_went_into_the_trash_since_is_taken_off_too() {
    let b = Bench::quick();
    let [above, other, id] = ["Above", "Another one", "Below"].map(|title| b.issue(title));
    let parent = |from: Value, to: Value| set(&b, &id, Field::Parent, from, to).unwrap()[0];
    let undo = |event: i64| {
        let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
        assert_eq!(undone.over, []);
        undone.events[0]
    };
    for first in [json!(null), json!(other)] {
        let before = all_there_is(&b);
        let first_one = parent(first.clone(), json!(above));
        let there = all_there_is(&b);
        trash(&b, TrashKind::Issue, &above);
        let undone = undo(first_one);
        put_back(&b, TrashKind::Issue, &above);
        same(&before, &b, "it was never below it");
        trash(&b, TrashKind::Issue, &above);
        undo(undone);
        put_back(&b, TrashKind::Issue, &above);
        same(&there, &b, "there again");
        undo(first_one);
        if first.is_null() {
            parent(json!(null), json!(other));
        }
    }

    // One that somebody else has given it since goes only once the owner knows.
    let none = parent(json!(other), json!(null));
    parent(json!(null), json!(above));
    trash(&b, TrashKind::Issue, &above);
    let (over, _) = asked(&b, none);
    assert_eq!(over.len(), 1);
    assert_eq!(
        (over[0].field, over[0].by.as_deref()),
        (Some(Field::Parent), Some("owner"))
    );
    assert_eq!(
        (over[0].now.as_deref(), over[0].back.as_deref()),
        (None, Some(&*other))
    );
    undo_anyway(&b, none).unwrap();
    put_back(&b, TrashKind::Issue, &above);
    assert_eq!(row(&b, &id).parent, Some(other));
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
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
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
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.undo(ctx, events[0], Some("yes"))
    });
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
    type Way<'a> = &'a dyn Fn(&Bench, &str, i64);
    let ways: [Way; 4] = [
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

        b.store.undo(&owner_ctx(), event, None).unwrap();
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
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.undo(ctx, event, Some("yes"))
    });
    let words = "The label \"Kind › Bug\" is in Trash. Restore it first.";
    assert_eq!(e.to_string(), words);
    let on = add(json!([bug]));
    assert_eq!(invalid(set(&b, &id, Field::Labels, json!(null), on)), words);
}

/// Two labels can have the same name, if one of them is in the trash. Nobody sees that one, so
/// nobody means it.
#[test]
fn a_name_means_only_the_label_that_shows() {
    let b = Bench::quick();
    let id = b.issue("One");
    let off = |name: &str| set(&b, &id, Field::Labels, json!(null), remove(json!([name])));
    let labels = || row(&b, &id).labels;
    b.store.add_label(&owner_ctx(), &id, "Blue").unwrap();
    let old = labels()[0];
    trash(&b, TrashKind::Label, old);
    // With that name there is nothing that anybody could take off.
    let e = nothing_changes(&b, &owner_ctx(), |_| off("Blue"));
    assert_eq!(e.to_string(), "This team has no label \"Blue\".");
    b.store.add_label(&owner_ctx(), &id, "Blue").unwrap();
    let new = labels()[0];
    assert_ne!(new, old);

    let before = all_there_is(&b);
    let events = off("Blue").unwrap();
    assert_eq!(labels(), [0; 0]);
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    same(&before, &b, "back");
    // The old one is still on it, whatever became of the new one.
    off("Blue").unwrap();
    trash(&b, TrashKind::Label, new);
    put_back(&b, TrashKind::Label, old);
    assert_eq!(labels(), [old]);
}

// ---- What somebody has begun since ----

/// What is asked before something is taken back.
fn asked(b: &Bench, event: i64) -> (Vec<ChangedSince>, String) {
    match nothing_changes(b, &owner_ctx(), |ctx| b.store.undo(ctx, event, None)) {
        error @ CoreError::ChangedSince { .. } => {
            let words = error.to_string();
            let CoreError::ChangedSince { changed, .. } = error else {
                panic!("{words}")
            };
            (changed, words)
        }
        other => panic!("{other}"),
    }
}

fn dragged(b: &Bench, id: &str, to: &str) -> i64 {
    *drag(b, id, status(b, "TST", to), None)
        .unwrap()
        .last()
        .unwrap()
}

/// Something that is taken back, and what an agent has begun by then: the event, the issue as
/// it is called by then and once it is back, who has it, and whether that is a check.
type Began = (i64, String, String, Agent, bool);

/// The status of the issue is still the one that the owner gave it, so nothing else shows that
/// somebody went on from there.
#[test]
fn a_claim_that_began_since_only_ends_once_the_owner_knows() {
    type Way<'a> = &'a dyn Fn(&Bench) -> Began;
    let ways: [(&str, Way); 5] = [
        ("a drag", &|b| {
            let (id, a) = (b.issue("One"), b.agent("agent-a", "one"));
            let event = dragged(b, &id, "progress");
            b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
            (event, id.clone(), id, a, false)
        }),
        ("one edit of two fields", &|b| {
            let (id, a) = (b.issue("One"), b.agent("agent-a", "one"));
            let (todo, progress) = (status(b, "TST", "todo"), status(b, "TST", "progress"));
            let both = Edit {
                what: What::Issue(id.clone()),
                changes: vec![
                    change(Field::Priority, json!(0), json!(2)),
                    change(Field::Status, json!(todo), json!(progress)),
                ],
            };
            let events = b.store.edit(&owner_ctx(), &[both]).unwrap();
            b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
            (events[0], id.clone(), id, a, false)
        }),
        ("a drag to be checked", &|b| {
            let (id, a) = (b.issue("One"), b.agent("agent-a", "one"));
            let event = dragged(b, &id, "needs_check");
            b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
            (event, id.clone(), id, a, true)
        }),
        ("a move to another team", &|b| {
            b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
            let (id, a) = (b.issue("One"), agent_in(b, "agent-a", &["OTH"]));
            dragged(b, &id, "progress");
            let moved = b.store.move_to_team(
                &owner_ctx(),
                slice::from_ref(&id),
                "OTH",
                &b.shown_all(slice::from_ref(&id)),
            );
            let (event, there) = (newest_event(b), moved.unwrap().issues.remove(0).to);
            b.store.claim(&a.ctx(), &there, false, &[]).unwrap();
            (event, there, id, a, false)
        }),
        ("somebody who came back", &|b| {
            let (id, mut a) = (b.issue("One"), b.agent("agent-a", "one"));
            trash(b, TrashKind::Crew, a.id);
            put_back(b, TrashKind::Crew, a.id);
            let event = newest_event(b);
            a.session = b.store.start_session(a.id, sign_on(b)).unwrap();
            b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
            (event, id.clone(), id, a, false)
        }),
    ];
    for (way, begin) in ways {
        let b = Bench::quick();
        let (event, now_called, then_called, a, checks) = begin(&b);
        let started = b.store.now();
        b.clock.advance(1000);
        let (changed, words) = asked(&b, event);
        let does = if checks { "checks" } else { "works on" };
        let who = format!("agent-a {does} {now_called} by now, and that would end.");
        let claim = ChangedSince {
            what: now_called.clone(),
            field: None,
            called: "claim".into(),
            now: Some(
                if checks {
                    "agent-a, to check it"
                } else {
                    "agent-a"
                }
                .into(),
            ),
            back: None,
            by: Some("agent-a".into()),
            at: Some(started),
            also: Some(who.clone()),
        };
        assert_eq!(changed, slice::from_ref(&claim), "{way}");
        assert_eq!(
            words,
            format!(
                "Undoing this would affect other changes, so nothing was saved. {who} Review the \
                 current value before deciding."
            ),
            "{way}"
        );
        let has_it = |id: &str| b.store.view_issue(id).unwrap().claim;
        assert_eq!(has_it(&now_called).unwrap().crew, "agent-a", "{way}");

        let undone = undo_anyway(&b, event).unwrap();
        assert!(has_it(&then_called).is_none(), "{way}");
        assert_eq!(undone.over, [claim], "{way}");
        let status = row(&b, &then_called).status;
        let statuses = basics(&b).teams.into_iter().flat_map(|team| team.statuses);
        let status = statuses
            .into_iter()
            .find(|one| one.id == status)
            .unwrap()
            .name;
        let had = HadIt {
            issue: then_called.clone(),
            status: status.clone(),
            crew: "agent-a".into(),
        };
        assert_eq!(undone.had, [had], "{way}");
        let nobody = format!(
            "{then_called} is back in {status}. Nobody is working on it now: agent-a had it \
             before."
        );
        assert!(
            undone.message.contains(&nobody),
            "{way}: {}",
            undone.message
        );
        assert!(
            !undone.message.contains("claim"),
            "{way}: {}",
            undone.message
        );
        drop(a);
    }
}

/// A finished issue isn't stuck, so that would go without a word.
#[test]
fn that_an_issue_is_stuck_since_only_ends_once_the_owner_knows() {
    let b = Bench::quick();
    let (id, a) = (b.issue("One"), b.agent("agent-a", "one"));
    dragged(&b, &id, "done");
    let event = dragged(&b, &id, "progress");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let why = "The key is missing.";
    b.store.stuck(&a.ctx(), &id, Some(why)).unwrap();
    let stuck = ChangedSince {
        what: id.clone(),
        field: Some(Field::NotStuck),
        called: "reason why it is stuck".into(),
        now: Some(why.into()),
        back: None,
        by: Some("agent-a".into()),
        at: Some(b.store.now()),
        also: Some("TST-1 is stuck by now, and wouldn't be any more.".into()),
    };
    let (changed, words) = asked(&b, event);
    assert_eq!(changed.len(), 2);
    assert_eq!((&changed[0], &*changed[1].called), (&stuck, "claim"));
    let (_, mark) = question(&b, event, None);
    b.clock.advance(1);
    b.store.stuck(&a.ctx(), &id, None).unwrap();
    b.store.stuck(&a.ctx(), &id, Some(why)).unwrap();
    assert_eq!(question(&b, event, None).1, mark);
    assert_eq!(
        words,
        "Undoing this would affect other changes, so nothing was saved. TST-1 is stuck by \
         now, and wouldn't be any more. agent-a works on TST-1 by now, and that would end. Review \
         the current value before deciding."
    );
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(
        undone.message,
        "TST-1 is back in Done. Nobody is working on it now: agent-a had it before. TST-1 was \
         later marked as stuck. Undo cleared that flag. The value was “The key is missing.”"
    );
    // It is there again, and it was there before that, so taking it away once more asks
    // nothing.
    let undone = b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    assert_eq!(b.store.view_issue(&id).unwrap().stuck.as_deref(), Some(why));
    b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
}

/// Whoever changes many issues at once has none of their cards in view. So each of them is
/// looked at, and not only the first one.
#[test]
fn each_issue_of_a_call_is_asked_about() {
    let b = Bench::quick();
    let agents = ["agent-a", "agent-c"].map(|name| b.agent(name, name));
    let ids = ["One", "Two", "Three"].map(|title| b.issue(title));
    for id in &ids {
        dragged(&b, id, "done");
    }
    let [done, progress] = ["done", "progress"].map(|kind| json!(status(&b, "TST", kind)));
    let edits = ids.each_ref().map(|id| {
        let what = What::Issue(id.clone());
        edit(what, Field::Status, done.clone(), progress.clone())
    });
    let event = b.store.edit(&owner_ctx(), &edits).unwrap()[0];
    for (agent, id) in agents.iter().zip(&ids) {
        b.store.claim(&agent.ctx(), id, false, &[]).unwrap();
        let why = format!("{id} waits.");
        b.store.stuck(&agent.ctx(), id, Some(&why)).unwrap();
    }
    let (changed, _) = asked(&b, event);
    let also: Vec<_> = changed
        .iter()
        .map(|one| one.also.as_deref().unwrap())
        .collect();
    assert_eq!(
        also,
        [
            "TST-1 is stuck by now, and wouldn't be any more.",
            "TST-2 is stuck by now, and wouldn't be any more.",
            "agent-c works on TST-2 by now, and that would end.",
            "agent-a works on TST-1 by now, and that would end.",
        ]
    );
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(undone.over, changed);
    assert_eq!(
        undone.message,
        "Undid the change to the status of TST-3. TST-2 is back in Done. Nobody is working \
         on it now: agent-c had it before. TST-1 is back in Done. Nobody is working on it now: \
         agent-a had it before. TST-1 was later marked as stuck. Undo cleared that flag. The value \
         was “TST-1 waits.” TST-2 was later marked as stuck. Undo cleared that flag. The value was \
         “TST-2 waits.”"
    );
    let had: Vec<_> = undone
        .had
        .iter()
        .map(|had| (&*had.issue, &*had.crew))
        .collect();
    assert_eq!(had, [("TST-2", "agent-c"), ("TST-1", "agent-a")]);
}

/// Where it goes on being stuck, there is nothing to ask. And whoever takes back that very
/// mark means it.
#[test]
fn an_issue_that_stays_stuck_needs_no_question() {
    let b = Bench::quick();
    let id = b.issue("One");
    let event = dragged(&b, &id, "backlog");
    b.store.stuck(&owner_ctx(), &id, Some("Hm.")).unwrap();
    let mark = newest_event(&b);
    let is_stuck = || b.store.view_issue(&id).unwrap().stuck.is_some();
    b.store.undo(&owner_ctx(), event, None).unwrap();
    assert!(is_stuck());
    b.store.undo(&owner_ctx(), mark, None).unwrap();
    assert!(!is_stuck());
}

/// An issue that went on to another status has another place too, and one question is enough.
/// If only the place is another, it is said in words.
#[test]
fn a_place_in_a_column_is_only_spoken_of_when_that_is_all() {
    let b = Bench::quick();
    let [one, two, three] = ["One", "Two", "Three"].map(|title| b.issue(title));
    let todo = status(&b, "TST", "todo");
    // The newest is at the top.
    assert_eq!(column(&b, todo), [&*three, &*two, &*one]);
    let event = dragged(&b, &one, "progress");
    dragged(&b, &one, "review");
    let (changed, _) = asked(&b, event);
    let fields: Vec<_> = changed.iter().map(|one| one.field).collect();
    assert_eq!(fields, [Some(Field::Status)]);
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(
        undone.message,
        "Undid the change to the status of TST-1. Undo overwrote a later edit \
         (TST-1, status). The value was “In review”."
    );

    let event = *drag(&b, &one, todo, None).unwrap().last().unwrap();
    drag(&b, &one, todo, Some(&three)).unwrap();
    let (changed, _) = asked(&b, event);
    let all_said = |changed: &[ChangedSince]| -> Vec<(String, String)> {
        let said = |one: &ChangedSince| (one.now.clone().unwrap(), one.back.clone().unwrap());
        changed.iter().map(said).collect()
    };
    assert_eq!(
        all_said(&changed),
        [("below TST-3".into(), "below TST-2".into())]
    );
    let undone = undo_anyway(&b, event).unwrap();
    assert!(
        undone.message.ends_with("The value was “below TST-3”."),
        "{}",
        undone.message
    );
    assert_eq!(column(&b, todo), [&*three, &*two, &*one]);
    // Below one in the trash is below nothing that anybody sees.
    let event = *drag(&b, &one, todo, None).unwrap().last().unwrap();
    drag(&b, &one, todo, Some(&three)).unwrap();
    trash(&b, TrashKind::Issue, &three);
    let (changed, _) = asked(&b, event);
    assert_eq!(
        all_said(&changed),
        [("at the top".into(), "below TST-2".into())]
    );

    // It is at the top of another column, and would only be put there once more.
    let event = *drag(&b, &one, todo, None).unwrap().last().unwrap();
    dragged(&b, &one, "backlog");
    b.store.undo(&owner_ctx(), event, None).unwrap();
}

// ---- Opened again ----

/// Whoever does something next has to be somebody who is there. While it was finished, the
/// issue still said whose it was, and it says so again if that is taken back.
#[test]
fn an_issue_that_is_opened_again_belongs_to_nobody_who_is_retired() {
    type Opens = dyn Fn(&Bench, &str, i64);
    let ways: [(&str, &Opens); 4] = [
        ("the drag is taken back", &|b, _, done| {
            b.store.undo(&owner_ctx(), done, None).unwrap();
        }),
        ("it is dragged", &|b, id, _| {
            dragged(b, id, "progress");
        }),
        ("it gets a status", &|b, id, _| {
            b.store.set_status(&owner_ctx(), id, "todo").unwrap();
        }),
        ("a move is taken back", &|b, id, _| {
            // It was open in its first team, and was finished in the other one.
            undo_anyway(b, event_of_the_move(b, id)).unwrap();
        }),
    ];
    for (way, opens) in ways {
        let b = Bench::quick();
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "two"));
        let mut id = b.issue("One");
        let both = add(json!(["owner", "agent-a", "agent-z"]));
        set(&b, &id, Field::Owners, json!(null), both).unwrap();
        if way == "a move is taken back" {
            let moved = b.store.move_to_team(
                &owner_ctx(),
                std::slice::from_ref(&id),
                "OTH",
                &b.shown_all(std::slice::from_ref(&id)),
            );
            id = moved.unwrap().issues.remove(0).to;
        }
        let team = &id[..3];
        let done = drag(&b, &id, status(&b, team, "done"), None).unwrap();
        trash(&b, TrashKind::Crew, a.id);
        assert_eq!(
            row(&b, &id).owners,
            ["owner", "agent-a", "agent-z"],
            "{way}"
        );
        let before = all_there_is(&b);

        opens(&b, &id, done[0]);
        let now = b.store.view_issue(&id).unwrap().id;
        assert_eq!(row(&b, &now).owners, ["owner", "agent-z"], "{way}");
        let step = newest_event(&b);
        let (undone, events) = left(&b, || undo(&b, step));
        undone.expect(way);
        assert!(
            kinds(&events).contains(&"issue.owners"),
            "{way}: {events:?}"
        );
        same(&before, &b, way);
        drop(z);
    }
}

fn event_of_the_move(b: &Bench, id: &str) -> i64 {
    let sql = "SELECT max(events.id) FROM events JOIN issues ON issues.id = issue_id
               JOIN teams ON teams.id = team_id
               WHERE kind = 'issue.team' AND teams.prefix || '-' || number = ?1";
    b.store
        .read(|c| Ok(c.query_row(sql, [id], |r| r.get(0))?))
        .unwrap()
}

/// Only what is finished says whose it was.
#[test]
fn nobody_who_is_retired_gets_an_open_issue_back() {
    for back_again in [true, false] {
        let b = Bench::quick();
        let (a, id) = (b.agent("agent-a", "one"), b.issue("One"));
        set(&b, &id, Field::Owners, json!(null), add(json!(["agent-a"]))).unwrap();
        let off = remove(json!(["agent-a"]));
        let events = set(&b, &id, Field::Owners, json!(null), off).unwrap();
        trash(&b, TrashKind::Crew, a.id);
        let undo = |ctx: &Ctx| b.store.undo(ctx, events[0], Some("yes"));
        let e = nothing_changes(&b, &owner_ctx(), undo);
        // There is nobody to choose here.
        let words = "\"agent-a\" isn't in the crew any more. TST-1 can't be reassigned to that \
                     agent. Nothing changed. Reinstate the agent first or choose the owners \
                     yourself.";
        assert_eq!(invalid::<()>(Err(e)), words);
        // Once it is back, or the issue is finished, it can.
        if back_again {
            put_back(&b, TrashKind::Crew, a.id);
        } else {
            dragged(&b, &id, "done");
        }
        undo(&owner_ctx()).unwrap();
        assert_eq!(row(&b, &id).owners, ["agent-a"]);
    }
}

/// The return is taken back, and somebody gave them something to do in between. The owner has
/// to know it before. Whoever takes that back again has it as it was.
#[test]
fn whoever_is_retired_again_loses_open_issues_only_once_the_owner_knows() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    b.agent("agent-b", "two");
    let ids = ["One", "Two", "Three", "Four", "Five"].map(|title| b.issue(title));
    let gives = |id: &str, to: &str| {
        set(&b, id, Field::Owners, json!(null), add(json!([to]))).unwrap();
        b.clock.advance(1);
    };
    let owners = || {
        let all = ids.each_ref().map(|id| {
            let sql = "SELECT coalesce(group_concat(coalesce(name, 'owner'), ', '
                           ORDER BY crew_id IS NOT NULL, name), '')
                       FROM issue_owners LEFT JOIN crew ON crew.id = crew_id WHERE issue_id = ?1";
            let id = row_number(&b, id);
            let read = |c: &Connection| Ok(c.query_row(sql, [id], |r| r.get::<_, String>(0))?);
            b.store.read(read).unwrap()
        });
        all.join(" | ")
    };
    // This one belongs to them since before. It is finished, so it stays with them.
    gives(&ids[4], "agent-a");
    dragged(&b, &ids[4], "done");
    trash(&b, TrashKind::Crew, a.id);
    put_back(&b, TrashKind::Crew, a.id);
    let back = newest_event(&b);
    let undone = b.store.undo(&owner_ctx(), back, None).unwrap();
    assert_eq!(undone.message, "\"agent-a\" is retired again.");
    b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    assert_eq!(owners(), " |  |  |  | agent-a");

    trash(&b, TrashKind::Crew, a.id);
    put_back(&b, TrashKind::Crew, a.id);
    let back = newest_event(&b);
    gives(&ids[1], "owner");
    ids[..4].iter().for_each(|id| gives(id, "agent-a"));
    // Nobody gave them this one. It was opened again.
    dragged(&b, &ids[4], "todo");
    // One in the trash belongs to them too.
    trash(&b, TrashKind::Issue, &ids[3]);
    let before = "agent-a | owner, agent-a | agent-a | agent-a | agent-a";
    assert_eq!(owners(), before);

    let (over, words) = asked(&b, back);
    let of = |at: usize, by: Option<&str>, back: Option<&str>| ChangedSince {
        what: ids[at].clone(),
        field: Some(Field::Owners),
        called: "list of owners".into(),
        now: Some(back.map_or("agent-a".into(), |back| format!("{back}, agent-a"))),
        back: back.map(Into::into),
        by: by.map(Into::into),
        at: by.map(|_| 1_700_000_000_002 + i64::try_from(at).unwrap()),
        also: Some(format!(
            "agent-a owns {} by now, and that would end.",
            ids[at]
        )),
    };
    let owner = Some("owner");
    let all = [
        of(0, owner, None),
        of(1, owner, owner),
        of(2, owner, None),
        of(3, owner, None),
        of(4, None, None),
    ];
    assert_eq!(over, all);
    assert!(words.starts_with("4 things have changed since then, so nothing was saved."));
    assert!(
        words.contains("agent-a owns TST-5 by now, and that would end."),
        "{words}"
    );

    let undone = undo_anyway(&b, back).unwrap();
    assert_eq!(
        undone.message,
        "\"agent-a\" is retired again. It doesn't own these any more: TST-1, TST-2, TST-3, TST-4, \
         TST-5."
    );
    assert_eq!(undone.over, all);
    assert_eq!(owners(), " | owner |  |  | ");

    // They have it back with that, but not what belongs to somebody else by now.
    gives(&ids[2], "agent-b");
    let again = b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    assert_eq!(
        again.message,
        "\"agent-a\" is back in the crew. Its key is a new one, and what it had stays where it \
         went. Only this is its own again: TST-1, TST-2, TST-4, TST-5. TST-3 stays with those who own it \
         now."
    );
    assert_eq!(
        owners(),
        "agent-a | owner, agent-a | agent-b | agent-a | agent-a"
    );
    // What came with this goes with it, and nobody has to be asked.
    let undone = b.store.undo(&owner_ctx(), again.events[0], None).unwrap();
    assert_eq!(
        undone.message,
        "\"agent-a\" is retired again. It doesn't own these any more: TST-1, TST-2, TST-4, TST-5."
    );
    let again = b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    assert_eq!(
        owners(),
        "agent-a | owner, agent-a | agent-b | agent-a | agent-a"
    );
    // All of it is told, so that it is there in another window too.
    let (_, events) = left(&b, || {
        b.store.undo(&owner_ctx(), again.events[0], None).unwrap()
    });
    let each = "issue.owners";
    assert_eq!(kinds(&events), [each, each, each, each, "crew.retire"]);
}

/// Whoever is retired by hand has seen what they own. That stays where it went.
#[test]
fn whoever_was_retired_by_hand_gets_no_issue_back() {
    let b = Bench::quick();
    let (a, id) = (b.agent("agent-a", "one"), b.issue("One"));
    set(&b, &id, Field::Owners, json!(null), add(json!(["agent-a"]))).unwrap();
    trash(&b, TrashKind::Crew, a.id);
    let undone = b.store.undo(&owner_ctx(), newest_event(&b), None).unwrap();
    assert_eq!(
        undone.message,
        "\"agent-a\" is back in the crew. Its key is a new one, and what it had stays where it went."
    );
    assert_eq!(row(&b, &id).owners, [""; 0]);
}

/// A finished issue can go back to somebody who is retired. Then it is their own already, and not
/// somebody else's.
#[test]
fn whoever_comes_back_can_own_an_issue_already() {
    let b = Bench::quick();
    let (a, id, other) = (b.agent("agent-a", "one"), b.issue("One"), b.issue("Two"));
    let owners = |id: &str, on: &[&str], off: &[&str]| {
        let to = json!({ "add": on, "remove": off });
        set(&b, id, Field::Owners, json!(null), to).unwrap()[0]
    };
    trash(&b, TrashKind::Crew, a.id);
    put_back(&b, TrashKind::Crew, a.id);
    let back = newest_event(&b);
    owners(&other, &["agent-a"], &[]);
    owners(&id, &["agent-a"], &[]);
    let taken_off = owners(&id, &[], &["agent-a"]);
    owners(&id, &["agent-a"], &[]);
    let retired = undo_anyway(&b, back).unwrap();
    dragged(&b, &id, "done");
    undo(&b, taken_off).unwrap();
    assert_eq!(row(&b, &id).owners, ["agent-a"]);

    let again = undo(&b, retired.events[0]).unwrap();
    assert_eq!(
        again.message,
        "\"agent-a\" is back in the crew. Its key is a new one, and what it had stays where it \
         went. Only this is its own again: TST-1, TST-2."
    );
    assert_eq!(row(&b, &id).owners, ["agent-a"]);
}

/// Agents "agent-a" and "agent-b" who are in the crew again, and the line of each that says so.
fn two_who_came_back(b: &Bench) -> [i64; 2] {
    [b.agent("agent-a", "one"), b.agent("agent-b", "two")].map(|agent| {
        trash(b, TrashKind::Crew, agent.id);
        put_back(b, TrashKind::Crew, agent.id);
        newest_event(b)
    })
}

/// Retiring a co-owner and bringing them back leaves the choice of owners alone.
#[test]
fn two_who_owned_an_issue_together_both_get_it_back() {
    for with_the_owner in [false, true] {
        let b = Bench::quick();
        let id = b.issue("One");
        let came = two_who_came_back(&b);
        let mut all = vec!["agent-a", "agent-b"];
        all.extend(with_the_owner.then_some("owner"));
        set(&b, &id, Field::Owners, json!(null), add(json!(all))).unwrap();
        let before = row(&b, &id).owners;
        assert_eq!(before.len(), all.len());
        let retired = came.map(|event| undo_anyway(&b, event).unwrap().events[0]);
        assert_eq!(row(&b, &id).owners.len(), all.len() - 2);
        for (event, name) in retired.into_iter().zip(["agent-a", "agent-b"]).rev() {
            assert_eq!(
                undo(&b, event).unwrap().message,
                format!(
                    "\"{name}\" is back in the crew. Its key is a new one, and what it had stays \
                     where it went. Only this is its own again: TST-1."
                )
            );
        }
        assert_eq!(row(&b, &id).owners, before);
    }
}

#[test]
fn the_first_to_leave_can_come_back_first_even_with_the_issue_in_the_trash() {
    let b = Bench::quick();
    let id = b.issue("One");
    let came = two_who_came_back(&b);
    let all = add(json!(["owner", "agent-a", "agent-b"]));
    set(&b, &id, Field::Owners, json!(null), all).unwrap();
    trash(&b, TrashKind::Issue, &id);
    let [first, second] = came.map(|event| undo_anyway(&b, event).unwrap().events[0]);
    let back = undo(&b, first).unwrap();
    assert!(back.message.ends_with("Only this is its own again: TST-1."));
    put_back(&b, TrashKind::Issue, &id);
    assert_eq!(row(&b, &id).owners, ["owner", "agent-a"]);

    // Take that return back too. Neither agent has been given anything new.
    let again = undo(&b, back.events[0]).unwrap();
    assert_eq!(row(&b, &id).owners, ["owner"]);
    undo(&b, second).unwrap();
    undo(&b, again.events[0]).unwrap();
    assert_eq!(row(&b, &id).owners, ["owner", "agent-a", "agent-b"]);
}

#[test]
fn a_choice_of_owners_that_was_taken_back_no_longer_counts() {
    let b = Bench::quick();
    let id = b.issue("One");
    let [came, _] = two_who_came_back(&b);
    let owners = |to| set(&b, &id, Field::Owners, json!(null), to).unwrap()[0];
    owners(add(json!(["agent-a", "owner"])));
    let retired = undo_anyway(&b, came).unwrap().events[0];
    let given = owners(add(json!(["agent-b"])));
    undo(&b, given).unwrap();
    undo(&b, retired).unwrap();
    assert_eq!(row(&b, &id).owners, ["owner", "agent-a"]);
}

#[test]
fn an_issue_left_without_owners_by_hand_stays_that_way() {
    let b = Bench::quick();
    let id = b.issue("One");
    let [came, _] = two_who_came_back(&b);
    let both = add(json!(["agent-a", "owner"]));
    set(&b, &id, Field::Owners, json!(null), both).unwrap();
    let retired = undo_anyway(&b, came).unwrap().events[0];
    let off = remove(json!(["owner"]));
    set(&b, &id, Field::Owners, json!(null), off).unwrap();
    let back = undo(&b, retired).unwrap();
    assert_eq!(row(&b, &id).owners, [""; 0]);
    assert!(back.message.ends_with("Nobody owns TST-1 now."));
}

#[test]
fn an_older_co_owner_can_leave_without_costing_the_returning_agent_its_issue() {
    for other in ["owner", "agent-b"] {
        let b = Bench::quick();
        let id = b.issue("One");
        let [came, _] = two_who_came_back(&b);
        let give = |to| set(&b, &id, Field::Owners, json!(null), add(json!([to]))).unwrap()[0];
        give("agent-a");
        let joined = give(other);
        let retired = undo_anyway(&b, came).unwrap().events[0];
        undo(&b, joined).unwrap();
        undo(&b, retired).unwrap();
        assert_eq!(row(&b, &id).owners, ["agent-a"]);
    }
}

#[test]
fn taking_back_a_gift_while_somebody_is_away_has_a_line_of_its_own() {
    for together in [false, true] {
        let b = Bench::quick();
        let id = b.issue("One");
        let [came, _] = two_who_came_back(&b);
        let mut to = Vec::new();
        to.extend(together.then_some("owner"));
        to.push("agent-a");
        let gift = set(&b, &id, Field::Owners, json!(null), add(json!(to))).unwrap()[0];
        let retired = undo_anyway(&b, came).unwrap().events[0];
        let (taken, lines) = left(&b, || undo(&b, gift).unwrap());
        assert_eq!(kinds(&lines), ["issue.owners"]);
        assert_eq!(
            taken.message,
            "Undid the change to the list of owners of TST-1. It won't go back to agent-a \
             when they return."
        );
        let again = taken.events[0];
        assert!(
            invalid(undo(&b, again))
                .ends_with("Reinstate the agent first or choose the owners yourself.")
        );
        assert_eq!(row(&b, &id).owners, [""; 0]);
        undo(&b, retired).unwrap();
        assert_eq!(row(&b, &id).owners, [""; 0]);
        undo(&b, again).unwrap();
        assert_eq!(row(&b, &id).owners, to);
    }
}

#[test]
fn taken_off_by_hand_before_retirement_leaves_no_gift_to_undo() {
    for next in [json!([]), json!(["agent-b"])] {
        let b = Bench::quick();
        let id = b.issue("One");
        let [came, _] = two_who_came_back(&b);
        let owners = |to| set(&b, &id, Field::Owners, json!(null), to).unwrap()[0];
        let gift = owners(add(json!(["agent-a"])));
        owners(json!({"add": next, "remove": ["agent-a"]}));
        let retired = undo(&b, came).unwrap().events[0];
        let (taken, lines) = left(&b, || undo(&b, gift).unwrap());
        assert_eq!(
            taken.message,
            "The previous value is already in place. Nothing changed."
        );
        assert!(taken.events.is_empty() && lines.is_empty());
        undo(&b, retired).unwrap();
        assert_eq!(json!(row(&b, &id).owners), next);
    }
}

#[test]
fn taking_back_a_gift_after_a_hand_edit_skips_the_later_history() {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    let b = Bench::quick();
    let id = b.issue("One");
    let [came, _] = two_who_came_back(&b);
    let owners = |to| set(&b, &id, Field::Owners, json!(null), to).unwrap()[0];
    let gift = owners(add(json!(["agent-a"])));
    owners(json!({"add": ["agent-b"], "remove": ["agent-a"]}));
    seed(
        &b,
        "later",
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000)
         INSERT INTO events(at, actor, kind, before, after)
         SELECT i, 'owner', 'later', '{}', '{}' FROM n",
    );
    undo(&b, came).unwrap();

    let instructions = Arc::new(AtomicUsize::new(0));
    let count = Arc::clone(&instructions);
    b.store
        .with_writer(|c| {
            c.progress_handler(
                1,
                Some(move || {
                    count.fetch_add(1, Ordering::Relaxed);
                    false
                }),
            )?;
            Ok(())
        })
        .unwrap();
    assert!(undo(&b, gift).unwrap().events.is_empty());
    // Even one instruction per unrelated event would be too many.
    let used = instructions.load(Ordering::Relaxed);
    assert!(used < 10_000, "SQLite ran {used} instructions");
}

#[test]
fn an_old_gift_to_a_co_owner_can_be_done_again_while_somebody_is_away() {
    let b = Bench::quick();
    let id = b.issue("One");
    let [came, _] = two_who_came_back(&b);
    let give = |to| set(&b, &id, Field::Owners, json!(null), add(to)).unwrap()[0];
    give(json!(["owner", "agent-a"]));
    let back = undo(&b, give(json!(["agent-b"]))).unwrap();
    let retired = undo_anyway(&b, came).unwrap().events[0];
    undo(&b, back.events[0]).unwrap();
    undo(&b, retired).unwrap();
    assert_eq!(row(&b, &id).owners, ["owner", "agent-a", "agent-b"]);
}

#[test]
fn a_refused_redo_leaves_every_priority_alone() {
    let b = Bench::quick();
    let [came, _] = two_who_came_back(&b);
    let ids = ["One", "Two"].map(|title| b.issue(title));
    let edits = ids.each_ref().map(|id| Edit {
        what: What::Issue(id.clone()),
        changes: vec![
            change(Field::Priority, json!(0), json!(1)),
            change(Field::Owners, json!(null), add(json!(["agent-a"]))),
        ],
    });
    let gift = b.store.edit(&owner_ctx(), &edits).unwrap()[0];
    let retired = undo_anyway(&b, came).unwrap().events[0];
    let back = undo(&b, gift).unwrap().events[0];
    let why = invalid(undo(&b, back));
    assert_eq!(
        why,
        "\"agent-a\" isn't in the crew any more. TST-1 can't be reassigned to that agent. Nothing \
         changed. Reinstate the agent first or choose the owners yourself."
    );
    for id in &ids {
        assert_eq!(row(&b, id).priority, 0);
    }
    undo(&b, retired).unwrap();
    assert_eq!(undo(&b, back).unwrap().events.len(), 4);
    for id in &ids {
        assert_eq!(row(&b, id).priority, 1);
        assert_eq!(row(&b, id).owners, ["agent-a"]);
    }
}

#[test]
fn many_withdrawn_gifts_are_said_in_one_sentence() {
    let b = Bench::quick();
    let [came, _] = two_who_came_back(&b);
    let ids: Vec<_> = (0..30).map(|_| b.issue("One")).collect();
    let edits: Vec<_> = ids
        .iter()
        .map(|id| {
            edit(
                What::Issue(id.clone()),
                Field::Owners,
                json!(null),
                add(json!(["agent-a"])),
            )
        })
        .collect();
    let gift = b.store.edit(&owner_ctx(), &edits).unwrap()[0];
    undo_anyway(&b, came).unwrap();
    let taken = undo(&b, gift).unwrap();
    assert_eq!(
        taken.message,
        format!(
            "Undid the change to the list of owners of 30 issues. {} won't go back to agent-a when \
             they return.",
            ids.join(", ")
        )
    );
}

#[test]
fn a_withdrawn_gift_allows_the_old_owner_back_instead() {
    let b = Bench::quick();
    let id = b.issue("One");
    let [a, other] = two_who_came_back(&b);
    let give = |to| set(&b, &id, Field::Owners, json!(null), add(json!([to]))).unwrap()[0];
    give("agent-a");
    let first = undo_anyway(&b, a).unwrap().events[0];
    let gift = give("agent-b");
    let second = undo_anyway(&b, other).unwrap().events[0];
    undo(&b, gift).unwrap();
    undo(&b, first).unwrap();
    undo(&b, second).unwrap();
    assert_eq!(row(&b, &id).owners, ["agent-a"]);
}

#[test]
fn opening_again_by_menu_or_drag_is_no_choice_of_owners() {
    for menu in [true, false] {
        let b = Bench::quick();
        let id = b.issue("One");
        let [a, other] = two_who_came_back(&b);
        let both = add(json!(["agent-a", "agent-b"]));
        set(&b, &id, Field::Owners, json!(null), both).unwrap();
        let retired = undo_anyway(&b, a).unwrap().events[0];
        dragged(&b, &id, "done");
        undo(&b, other).unwrap();
        if menu {
            let from = common::edits::status_from(&row(&b, &id));
            set(
                &b,
                &id,
                Field::Status,
                from,
                json!(status(&b, "TST", "todo")),
            )
            .unwrap();
        } else {
            dragged(&b, &id, "todo");
        }
        assert_eq!(row(&b, &id).owners, [""; 0]);
        undo(&b, retired).unwrap();
        assert_eq!(row(&b, &id).owners, ["agent-a"]);
    }
}

/// A marked removal says why it happened without help from the following line.
#[test]
fn a_marked_removal_needs_no_status_line() {
    let b = Bench::quick();
    let id = b.issue("One");
    let [a, other] = two_who_came_back(&b);
    let both = add(json!(["agent-a", "agent-b"]));
    set(&b, &id, Field::Owners, json!(null), both).unwrap();
    let retired = undo_anyway(&b, a).unwrap().events[0];
    let (_, lines) = left(&b, || undo_anyway(&b, other).unwrap());
    let off = &lines[0];
    assert_eq!(off.kind, "issue.owners");
    b.store
        .write(&owner_ctx(), "edit", &(), |tx| {
            tx.event(&off.kind, off.issue, off.before.clone(), off.after.clone())
        })
        .unwrap();
    undo(&b, retired).unwrap();
    assert_eq!(row(&b, &id).owners, ["agent-a"]);
}

#[test]
fn taking_an_active_owner_off_while_opening_an_issue_is_a_choice() {
    let b = Bench::quick();
    let id = b.issue("One");
    let [came, _] = two_who_came_back(&b);
    let both = add(json!(["agent-a", "agent-b"]));
    set(&b, &id, Field::Owners, json!(null), both).unwrap();
    let retired = undo_anyway(&b, came).unwrap().events[0];
    dragged(&b, &id, "done");
    let issue = What::Issue(id.clone());
    let off = remove(json!(["agent-b"]));
    let from = common::edits::status_from(&row(&b, &id));
    let todo = json!(status(&b, "TST", "todo"));
    let changes = [
        edit(issue.clone(), Field::Owners, json!(null), off),
        edit(issue, Field::Status, from, todo),
    ];
    b.store.edit(&owner_ctx(), &changes).unwrap();
    undo(&b, retired).unwrap();
    assert_eq!(row(&b, &id).owners, [""; 0]);
}

/// Opening the issue would have taken it off anyway. But the owner did it by hand.
#[test]
fn taking_an_owner_who_is_away_off_while_opening_an_issue_is_a_choice() {
    let b = Bench::quick();
    let id = b.issue("One");
    let [a, other] = two_who_came_back(&b);
    let both = add(json!(["agent-a", "agent-b"]));
    set(&b, &id, Field::Owners, json!(null), both).unwrap();
    let retired = undo_anyway(&b, a).unwrap().events[0];
    dragged(&b, &id, "done");
    undo(&b, other).unwrap();
    assert_eq!(row(&b, &id).owners, ["agent-b"]);
    let issue = What::Issue(id.clone());
    let off = remove(json!(["agent-b"]));
    let from = common::edits::status_from(&row(&b, &id));
    let todo = json!(status(&b, "TST", "todo"));
    let changes = [
        edit(issue.clone(), Field::Owners, json!(null), off),
        edit(issue, Field::Status, from, todo),
    ];
    let (_, lines) = left(&b, || b.store.edit(&owner_ctx(), &changes).unwrap());
    assert_eq!(kinds(&lines), ["issue.owners", "issue.status"]);
    undo(&b, retired).unwrap();
    assert_eq!(row(&b, &id).owners, [""; 0]);
}

#[test]
fn the_issue_stays_with_whoever_owned_it_all_along() {
    for count in [1, 2] {
        let b = Bench::quick();
        let [came, _] = two_who_came_back(&b);
        let ids: Vec<_> = (0..count).map(|_| b.issue("One")).collect();
        for id in &ids {
            let all = add(json!(["owner", "agent-a", "agent-b"]));
            set(&b, id, Field::Owners, json!(null), all).unwrap();
        }
        let retired = undo_anyway(&b, came).unwrap().events[0];
        for id in &ids {
            let off = remove(json!(["agent-b"]));
            set(&b, id, Field::Owners, json!(null), off).unwrap();
        }
        let back = undo(&b, retired).unwrap();
        for id in &ids {
            assert_eq!(row(&b, id).owners, ["owner"]);
        }
        let words = if count == 1 {
            "TST-1 stays with those who own it now."
        } else {
            "TST-1, TST-2 stay with those who own them now."
        };
        assert!(back.message.ends_with(words), "{}", back.message);
    }
}

/// Whoever comes back gets no issue that the owner has given to somebody else, also if it went
/// there because something was taken back or done again.
#[test]
fn whoever_comes_back_owns_nothing_beside_one_who_was_given_it() {
    let gone = " TST-1 stays with those who own it now.";
    let owners = |b: &Bench, on: &[&str], off: &[&str]| {
        let to = json!({ "add": on, "remove": off });
        set(b, "TST-1", Field::Owners, json!(null), to).unwrap()[0]
    };
    // It went to the other one, that was taken back, and now it is done again.
    let b = Bench::quick();
    let id = b.issue("One");
    let [came, _] = two_who_came_back(&b);
    owners(&b, &["agent-a"], &[]);
    let given = owners(&b, &["agent-b"], &["agent-a"]);
    let given_back = undo(&b, given).unwrap().events[0];
    let retired = undo_anyway(&b, came).unwrap().events[0];
    undo(&b, given_back).unwrap();
    let back = undo(&b, retired).unwrap();
    assert!(back.message.ends_with(gone), "{}", back.message);
    assert_eq!(row(&b, &id).owners, ["agent-b"]);

    // It came from the other one, and that is taken back.
    let b = Bench::quick();
    b.issue("One");
    let [came, _] = two_who_came_back(&b);
    owners(&b, &["agent-b"], &[]);
    let given = owners(&b, &["agent-a"], &["agent-b"]);
    let retired = undo_anyway(&b, came).unwrap().events[0];
    undo(&b, given).unwrap();
    let back = undo(&b, retired).unwrap();
    assert!(back.message.ends_with(gone), "{}", back.message);
    assert_eq!(row(&b, &id).owners, ["agent-b"]);

    // Each had it alone. The last choice stands even while both are retired.
    let b = Bench::quick();
    b.issue("One");
    let [came, other_came] = two_who_came_back(&b);
    owners(&b, &["agent-b"], &[]);
    let other_retired = undo_anyway(&b, other_came).unwrap().events[0];
    owners(&b, &["agent-a"], &[]);
    let retired = undo_anyway(&b, came).unwrap().events[0];
    let back = undo(&b, other_retired).unwrap();
    assert_eq!(row(&b, &id).owners, [""; 0]);
    assert!(back.message.ends_with("Nobody owns TST-1 now."));
    let back = undo(&b, retired).unwrap();
    assert!(back.message.ends_with("Only this is its own again: TST-1."));
    assert_eq!(row(&b, &id).owners, ["agent-a"]);
}

// ---- What came in since it is back ----

#[test]
fn undoing_a_restoration_asks_about_a_new_page_file() {
    use nonlinear_wire::NewPage;
    let b = Bench::quick();
    let s = &b.store;
    let project = s.add_project(&owner_ctx(), new_project("Win")).unwrap();
    let page = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Pictures".into(),
                project: Some(project),
                ..Default::default()
            },
        )
        .unwrap();
    trash(&b, TrashKind::Project, project);
    put_back(&b, TrashKind::Project, project);
    let back = newest_event(&b);
    let (sha, _) = s.save_blob(&owner_ctx(), &b"diagram"[..]).unwrap();
    let file = s
        .attach_to_page(&owner_ctx(), page, "diagram.png", &sha, None, None)
        .unwrap();
    let (over, _) = asked(&b, back);
    assert!(over[0].now.as_deref().unwrap().contains("diagram.png"));
    assert!(s.page(&owner_ctx(), page, None).is_ok());
    assert!(s.page_file(&owner_ctx(), file.id).is_ok());

    // With a second live page the file stays accessible.
    s.new_page(
        &owner_ctx(),
        &NewPage {
            name: "Elsewhere".into(),
            text: format!("[diagram](/file/{})", file.id),
            ..Default::default()
        },
    )
    .unwrap();
    s.undo(&owner_ctx(), back, None).unwrap();
    assert!(s.page_file(&owner_ctx(), file.id).is_ok());
}

#[test]
fn undoing_a_restoration_asks_about_new_project_updates() {
    let b = Bench::quick();
    let s = &b.store;
    let project = s.add_project(&owner_ctx(), new_project("Win")).unwrap();
    trash(&b, TrashKind::Project, project);
    put_back(&b, TrashKind::Project, project);
    let back = newest_event(&b);
    let fine = nonlinear_wire::ProjectHealth::OnTrack;
    s.publish_update(&owner_ctx(), project, None, fine, "Published")
        .unwrap();
    let draft = s
        .draft_update(&owner_ctx(), "Win", None, fine, "Draft")
        .unwrap();
    let (over, _) = asked(&b, back);
    let names = over[0].now.as_deref().unwrap();
    assert_eq!(names.matches("update").count(), 2, "{names}");
    assert!(names.contains("draft"), "{names}");

    trash(&b, TrashKind::Project, project);
    put_back(&b, TrashKind::Project, project);
    let back = newest_event(&b);
    s.draft_update(&owner_ctx(), "Win", Some(draft), fine, "Revised")
        .unwrap();
    let (over, _) = asked(&b, back);
    assert!(over[0].now.as_deref().unwrap().contains("draft"));
}

/// Whoever puts a project into the trash by hand sees what goes along. Whoever takes back that
/// it came out sees only an old line, and an agent can have filed the work of an hour since.
#[test]
fn a_project_goes_with_what_came_in_since_only_once_the_owner_knows() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Win"))
        .unwrap();
    let file = |title: &str, ctx: &Ctx| {
        let mut new = new_issue(title);
        new.project = Some(project);
        b.store.create_issue(ctx, new, true).unwrap()
    };
    let (was_there, went) = (file("Was there", &owner_ctx()), file("Goes", &owner_ctx()));
    let (moves, by_itself) = (b.issue("Moves in"), file("By itself", &owner_ctx()));
    let learn = |words: &str| {
        let project = Some(project);
        b.store.learn(&a.ctx(), "learned", words, None, project)
    };
    let (_, note) = common::bin::annotated(&b, &was_there);
    let old_fact = learn("The old one").unwrap();
    trash(&b, TrashKind::Issue, &by_itself);
    let goes_and_comes_back = || {
        let it = these(&[(TrashKind::Project, &project)]);
        b.store.trash_all(&owner_ctx(), &to_trash(&it)).unwrap();
        b.store.put_all_back(&owner_ctx(), &it).unwrap().events[0]
    };
    let back = goes_and_comes_back();

    // Nothing came in, so nobody has to be asked. One that left has nothing to do with it.
    let none = json!(null);
    set(&b, &went, Field::Project, json!(project), none.clone()).unwrap();
    let undone = b.store.undo(&owner_ctx(), back, None).unwrap();
    assert_eq!(undone.message, "The project \"Win\" is in Trash again.");
    let back = b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    let back = back.events[0];

    let filed = file("Filed since", &a.ctx());
    set(&b, &moves, Field::Project, none, json!(project)).unwrap();
    put_back(&b, TrashKind::Issue, &by_itself);
    let fact = learn("The fact").unwrap();
    // These were there when it came back, and went away only for a while.
    let away = these(&[(TrashKind::Issue, &was_there), (TrashKind::Fact, &old_fact)]);
    b.store.trash_all(&owner_ctx(), &to_trash(&away)).unwrap();
    b.store.put_all_back(&owner_ctx(), &away).unwrap();
    let before = all_there_is(&b);
    let (over, words) = asked(&b, back);
    let which = format!("{moves}, {by_itself}, {filed}, fact number {fact}");
    let also = format!(
        "The project \"Win\" has 4 more things by now, and they would go with it: {which}."
    );
    let more = ChangedSince {
        what: "the project \"Win\"".into(),
        field: None,
        called: "contents".into(),
        now: Some(which.clone()),
        back: None,
        by: None,
        at: None,
        also: Some(also.clone()),
    };
    assert_eq!(over, [more]);
    assert_eq!(
        words,
        format!(
            "Undoing this would affect other changes, so nothing was saved. {also} Review the \
             current value before deciding."
        )
    );

    let undone = undo_anyway(&b, back).unwrap();
    assert_eq!(
        undone.message,
        format!("The project \"Win\" is in Trash again. With it went what came in since: {which}.")
    );
    // It is no row of its own there, and comes back with the project, by hand or by undo.
    assert_eq!(trashed(&b).len(), 1);
    b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    same(&before, &b, "by undo");
    let back = goes_and_comes_back();
    same(&before, &b, "by hand");
    // All of it was there when it came back this time.
    let undone = b.store.undo(&owner_ctx(), back, None).unwrap();
    assert_eq!(undone.message, "The project \"Win\" is in Trash again.");
    assert!(b.store.view_issue(&was_there).is_err());

    let back = b
        .store
        .undo(&owner_ctx(), undone.events[0], None)
        .unwrap()
        .events[0];
    b.store
        .answer_note(&owner_ctx(), note, "New reply", false, None)
        .unwrap();
    let (over, _) = asked(&b, back);
    assert!(over[0].now.as_deref().unwrap().contains("reply"));
}

/// Only the team itself is marked then, so nothing says of what is in it that it went along.
#[test]
fn a_team_goes_with_what_came_in_since_only_once_the_owner_knows() {
    let b = two_teams();
    let owner = owner_ctx;
    let file = |title: &str| {
        let mut new = new_issue(title);
        new.team = Some("OTH".into());
        create(&b, new)
    };
    let theirs = |name: &str| {
        let mut new = new_project(name);
        new.team = "OTH".into();
        b.store.add_project(&owner(), new).unwrap()
    };
    let was_there = theirs("Was there");
    let (stays, by_itself) = (file("Was there"), file("By itself"));
    trash(&b, TrashKind::Issue, &by_itself);
    let old_label = label_for(&b, Some("OTH"), "Old");
    let learn = |words: &str| {
        let project = Some(was_there);
        b.store.learn(&owner(), "rule", words, None, project)
    };
    let old_fact = learn("The old one").unwrap();
    // This one is there already too, only in another team.
    let moves = b.issue("Moves in");
    trash(&b, TrashKind::Team, "OTH");
    put_back(&b, TrashKind::Team, "OTH");
    let back = newest_event(&b);
    let undone = b.store.undo(&owner(), back, None).unwrap();
    assert_eq!(undone.message, "The team OTH is in Trash again.");
    let back = b.store.undo(&owner(), undone.events[0], None).unwrap();
    let back = back.events[0];

    let filed = file("Filed since");
    let moved = b.store.move_to_team(
        &owner(),
        std::slice::from_ref(&moves),
        "OTH",
        &b.shown_all(std::slice::from_ref(&moves)),
    );
    let moved = moved.unwrap().issues.remove(0).to;
    put_back(&b, TrashKind::Issue, &by_itself);
    let project = theirs("New");
    let label = label_for(&b, Some("OTH"), "New");
    let fact = learn("The fact").unwrap();
    // These were all there when the team came back, and went away only for a while.
    let away = these(&[
        (TrashKind::Issue, &stays),
        (TrashKind::Project, &was_there),
        (TrashKind::Label, &old_label),
        (TrashKind::Fact, &old_fact),
    ]);
    b.store.trash_all(&owner(), &to_trash(&away)).unwrap();
    b.store.put_all_back(&owner(), &away).unwrap();
    let left = b.store.move_to_team(
        &owner(),
        slice::from_ref(&stays),
        "TST",
        &b.shown_all(slice::from_ref(&stays)),
    );
    left.unwrap();
    b.store.undo(&owner(), newest_event(&b), None).unwrap();
    assert!(b.store.view_issue(&stays).is_ok());
    // This only changed.
    let edit = |what, field, from: &str, to: &str| {
        change_it(&b, what, field, json!(from), json!(to)).unwrap();
    };
    edit(
        What::Project(was_there),
        Field::Name,
        "Was there",
        "Another",
    );
    let before = all_there_is(&b);
    let (over, _) = asked(&b, back);
    let which = format!(
        "{by_itself}, {moved}, {filed}, the project \"New\", the label \"Size › New\", \
         fact number {fact}"
    );
    assert_eq!(over.len(), 1);
    assert_eq!(over[0].now.as_ref(), Some(&which));
    let undone = undo_anyway(&b, back).unwrap();
    assert!(undone.message.contains(&which), "{}", undone.message);
    put_back(&b, TrashKind::Team, "OTH");
    same(&before, &b, "by hand");
    let _ = (project, label);

    // One thing is said in other words.
    trash(&b, TrashKind::Team, "OTH");
    put_back(&b, TrashKind::Team, "OTH");
    let back = newest_event(&b);
    let filed = file("One more");
    let also = asked(&b, back).0[0].also.clone().unwrap();
    assert_eq!(
        also,
        format!("The team OTH has 1 more thing by now, and it would go with it: {filed}.")
    );
}

// ---- What is said of what is in the trash ----

#[test]
fn a_team_in_the_trash_is_said_to_be_there() {
    let b = Bench::quick();
    let team = || What::Team("TST".into());
    let events = change_it(&b, team(), Field::Name, json!("Test"), json!("Tests")).unwrap();
    trash(&b, TrashKind::Team, "TST");
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.undo(ctx, events[0], Some("yes"))
    });
    assert_eq!(e.to_string(), "The team TST is in Trash.");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    let e = change_it(&b, team(), Field::Name, json!("Tests"), json!("Test")).unwrap_err();
    assert_eq!(e.to_string(), "The team TST was permanently removed.");
}

/// That couldn't be taken back, because an edit refuses it.
#[test]
fn whoever_is_retired_keeps_the_name() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    trash(&b, TrashKind::Crew, a.id);
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.rename_crew(ctx, a.id, "agent-z")
    });
    assert_eq!(e.to_string(), "\"agent-a\" isn't in the crew any more.");
}

/// The history says that there was another text, and not which, as the comment itself does.
#[test]
fn what_a_comment_said_isnt_read_while_it_is_in_the_trash() {
    let b = Bench::quick();
    let id = b.issue("One");
    let comment = b
        .store
        .comment(&owner_ctx(), &id, "The first words")
        .unwrap();
    let (first, second) = (json!("The first words"), json!("The second ones"));
    change_it(&b, What::Comment(comment), Field::Body, first, second).unwrap();
    let lines = || {
        let lines = b.store.history(None, None, 100).unwrap();
        let of_it = lines.into_iter().filter(|line| line.what == "comment.body");
        of_it
            .map(|line| (line.before, line.after))
            .collect::<Vec<_>>()
    };
    let words = |text: &str| Some(text.to_owned());
    let there = [(words("The first words"), words("The second ones"))];
    assert_eq!(lines(), there);
    trash(&b, TrashKind::Comment, comment);
    assert_eq!(lines(), [(None, None)]);
    put_back(&b, TrashKind::Comment, comment);
    assert_eq!(lines(), there);
}

/// Nobody could find those of a team in the trash.
#[test]
fn a_label_counts_only_what_shows() {
    let (b, all) = one_of_each();
    let new = NewLabel {
        team: None,
        group: None,
        name: "For every team".into(),
        color: None,
    };
    let label = b.store.add_label_to_team(&owner_ctx(), new).unwrap();
    let project = What::Project(all[1].id.parse().unwrap());
    for what in [project, What::Issue(all[2].id.clone())] {
        change_it(&b, what, Field::Labels, json!(null), add(json!([label]))).unwrap();
    }
    let holds = || {
        let holds = b.store.before_trash(TrashKind::Label, &label.to_string());
        let holds = holds.unwrap().holds;
        (holds.open_issues, holds.projects)
    };
    assert_eq!(holds(), (1, 1));
    trash(&b, TrashKind::Team, "OTH");
    assert_eq!(holds(), (0, 0));
    trash(&b, TrashKind::Label, label);
    let there = trashed(&b)
        .into_iter()
        .find(|one| one.kind == TrashKind::Label);
    let there = there.unwrap().holds;
    assert_eq!((there.open_issues, there.projects), (0, 0));
}

/// The rule of a group stands on its labels, also on one that goes into the trash.
#[test]
fn a_group_allows_what_it_did_after_a_label_was_in_the_trash() {
    let b = Bench::quick();
    let new = |team: Option<&str>, name: &str| {
        let new = NewLabel {
            team: team.map(Into::into),
            group: Some("Mood".into()),
            name: name.into(),
            color: None,
        };
        b.store.add_label_to_team(&owner_ctx(), new).unwrap()
    };
    let (bad, good) = (new(Some("TST"), "Bad"), new(None, "Good"));
    let what = What::Label(good);
    let several = change_it(&b, what, Field::PickOne, json!(true), json!(false)).unwrap();
    let before = all_there_is(&b);
    trash(&b, TrashKind::Label, bad);
    b.store.undo(&owner_ctx(), newest_event(&b), None).unwrap();
    same(&before, &b, "back");
    // Nobody has changed anything since, so nothing is asked.
    b.store.undo(&owner_ctx(), several[0], None).unwrap();
}

/// An agent that is limited to two teams still is when one of them is in the trash, and when
/// it is there again.
#[test]
fn a_team_that_went_into_the_trash_since_is_no_change_of_an_agent() {
    let b = two_teams();
    let a = agent_in(&b, "agent-a", &[]);
    let limit = |from: Value, to: Value| {
        change_it(&b, What::Crew(a.id), Field::Teams, from, to).unwrap()[0]
    };
    let undo = |event: i64| b.store.undo(&owner_ctx(), event, None).unwrap();
    let before = all_there_is(&b);
    let both = limit(json!([]), json!(["OTH", "TST"]));
    trash(&b, TrashKind::Team, "OTH");
    let undone = undo(both);
    assert_eq!(undone.over, []);
    // While it is away the agent gets both again, and one of them doesn't show.
    undo(undone.events[0]);
    put_back(&b, TrashKind::Team, "OTH");
    let teams = || basics(&b).crew[0].teams.clone();
    assert_eq!(teams(), ["OTH", "TST"]);
    let undone = undo(both);
    same(&before, &b, &undone.message);
}

/// It doesn't show there, but it would be the agent's again as soon as it came back.
#[test]
fn a_team_that_went_into_the_trash_since_is_taken_off_an_agent_too() {
    let b = two_teams();
    let a = agent_in(&b, "agent-a", &["TST"]);
    let teams = || basics(&b).crew[0].teams.clone();
    let what = What::Crew(a.id);
    let events = change_it(&b, what, Field::Teams, json!(["TST"]), json!(["OTH"])).unwrap();
    trash(&b, TrashKind::Team, "OTH");
    let undone = b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(teams(), ["TST"]);
    put_back(&b, TrashKind::Team, "OTH");
    assert_eq!(teams(), ["TST"]);
    // And there again.
    b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    assert_eq!(teams(), ["OTH"]);
}

/// What an agent may do goes by what the owner decided last. An older change can have been made
/// while a team of the agent was in the trash. If the owner has taken that team away since, what
/// shows now looks just like what that change began with, and the team would be there again.
#[test]
fn an_older_undo_gives_back_no_team_that_the_owner_has_taken_away_since() {
    for is_back in [true, false] {
        let b = two_teams();
        b.store.add_team(&owner_ctx(), "AAA", "Another").unwrap();
        let a = agent_in(&b, "agent-a", &["OTH", "TST"]);
        let limit = |from: Value, to: Value| {
            change_it(&b, What::Crew(a.id), Field::Teams, from, to).unwrap()[0]
        };
        let teams = || {
            let one = basics(&b).crew.remove(0);
            (one.teams.join(", "), one.teams_in_trash.join(", "))
        };
        trash(&b, TrashKind::Team, "OTH");
        let older = limit(json!(["TST"]), json!(["AAA", "TST"]));
        if is_back {
            put_back(&b, TrashKind::Team, "OTH");
            limit(json!(["AAA", "OTH", "TST"]), json!(["TST"]));
        } else {
            // Whoever may work everywhere has no team that doesn't show either.
            limit(json!(["AAA", "TST"]), json!([]));
            limit(json!([]), json!(["TST"]));
        }
        assert_eq!(teams(), ("TST".into(), String::new()));
        b.clock.advance(1);

        let (over, _) = asked(&b, older);
        let back = if is_back {
            "OTH, TST"
        } else {
            "TST, OTH (in Trash)"
        };
        let since = ChangedSince {
            what: "\"agent-a\"".into(),
            field: Some(Field::Teams),
            called: "list of teams".into(),
            now: Some("TST".into()),
            back: Some(back.into()),
            by: Some("owner".into()),
            at: Some(b.store.now() - 1),
            also: None,
        };
        assert_eq!(over, [since], "{is_back}");
        // The owner can still want it, and it can be taken back.
        let undone = undo_anyway(&b, older).unwrap();
        let there = if is_back {
            ("OTH, TST", "")
        } else {
            ("TST", "OTH")
        };
        assert_eq!(teams(), (there.0.into(), there.1.into()));
        let undone = undo(&b, undone.events[0]).unwrap();
        assert_eq!(teams(), ("TST".into(), String::new()), "{undone:?}");
    }
}

/// Something that says what agents may do, with three values: what it was, what an older
/// decision made of it, and something else.
type Ruled = (What, Field, [Value; 3], [&'static str; 2]);

fn rulings(b: &Bench) -> Vec<Ruled> {
    b.store.add_team(&owner_ctx(), "AAA", "Another").unwrap();
    let [a, c, d] = ["agent-a", "agent-c", "agent-d"].map(|name| {
        let teams: &[&str] = if name == "agent-d" {
            &[]
        } else {
            &["OTH", "TST"]
        };
        What::Crew(agent_in(b, name, teams).id)
    });
    let teams = |a: What, values: [Value; 3], words| (a, Field::Teams, values, words);
    let both = || json!(["OTH", "TST"]);
    vec![
        teams(a, [both(), json!(["TST"]), both()], ["TST", "OTH, TST"]),
        teams(
            c,
            [both(), json!(["TST"]), json!(["AAA", "TST"])],
            ["TST", "OTH, TST"],
        ),
        teams(
            d,
            [json!([]), json!(["TST"]), json!(["OTH"])],
            ["TST", "Every team"],
        ),
        (
            What::Team("TST".into()),
            Field::WhoChecks,
            [who("other_kind"), who("owner"), who("other_kind")],
            ["Only me", "Different model if available"],
        ),
        // How much proof is needed: "owner" keeps every agent from taking a check.
        (
            What::Team("OTH".into()),
            Field::ProofRules,
            [
                json!({ "*": "agent", "chore": "checks", "docs": "checks" }),
                json!({ "*": "owner" }),
                json!({ "*": "agent" }),
            ],
            [
                "everything else: owner",
                "everything else: agent, chore: checks, docs: checks",
            ],
        ),
    ]
}

/// What an agent may do goes by what the owner decided last. Here the owner limits something,
/// lifts that and limits it again. All is as the first limit left it then, and taking that one
/// back would lift the last one too. So it asks first, whatever the line that is taken back
/// names.
#[test]
fn an_older_undo_lifts_no_limit_that_the_owner_has_set_again_since() {
    let b = two_teams();
    for (what, field, [was, limited, other], [now, back]) in rulings(&b) {
        let to = |from: &Value, to: &Value| {
            b.clock.advance(1);
            change_it(&b, what.clone(), field, from.clone(), to.clone()).unwrap()[0]
        };
        let older = to(&was, &limited);
        // Something that is taken back in between is no decision that stands. The two after it
        // are.
        undo(&b, to(&limited, &other)).unwrap();
        to(&limited, &other);
        to(&other, &limited);
        let last = b.store.now();
        b.clock.advance(1);

        let (over, _) = asked(&b, older);
        assert_eq!(over.len(), 1, "{what:?}: {over:?}");
        let ChangedSince {
            field: which,
            now: is,
            back: then,
            by,
            at,
            ..
        } = &over[0];
        assert_eq!(
            (*which, by.as_deref(), *at),
            (Some(field), Some("owner"), Some(last))
        );
        assert_eq!([is.as_deref(), then.as_deref()], [Some(now), Some(back)]);
        // The owner can still want it. Nothing came after that, so doing it again asks nobody.
        let undone = undo_anyway(&b, older).unwrap();
        let lifted = [edit(what.clone(), field, was.clone(), was.clone())];
        b.store.edit(&owner_ctx(), &lifted).unwrap();
        let again = undo(&b, undone.events[0]).unwrap();
        assert_eq!(again.over, [], "{what:?}");
        let limits = [edit(what.clone(), field, limited.clone(), limited.clone())];
        b.store.edit(&owner_ctx(), &limits).unwrap();
    }
    // The name of a team allows nothing and refuses nothing. There it is enough that all is as
    // the older change left it.
    let name = |from: &str, to: &str| {
        let what = What::Team("TST".into());
        change_it(&b, what, Field::Name, json!(from), json!(to)).unwrap()[0]
    };
    let teams = basics(&b).teams;
    let was = &teams.iter().find(|team| team.prefix == "TST").unwrap().name;
    let older = name(was, "One");
    name("One", "Two");
    name("Two", "One");
    assert_eq!(undo(&b, older).unwrap().over, []);
}

/// Nobody is asked where the owner has decided nothing else since: about the newest decision,
/// and about one that somebody has lifted in the same way already.
#[test]
fn taking_back_the_last_word_on_what_agents_may_do_asks_nobody() {
    let b = two_teams();
    for (what, field, [was, limited, other], _) in rulings(&b) {
        let to = |from: &Value, to: &Value| {
            change_it(&b, what.clone(), field, from.clone(), to.clone()).unwrap()[0]
        };
        let is = |value: &Value, when: &str| {
            let same = [edit(what.clone(), field, value.clone(), value.clone())];
            let found = b.store.edit(&owner_ctx(), &same);
            assert!(found.is_ok(), "{what:?} {when}: {found:?}");
        };
        // There, back, there again and back again.
        let mut event = to(&was, &limited);
        for (round, value) in [&was, &limited, &was].into_iter().enumerate() {
            let undone = undo(&b, event).unwrap();
            assert_eq!(undone.over, [], "{what:?}");
            is(value, &format!("in round {round}"));
            event = undone.events[0];
        }
        // Somebody has lifted it by hand already, so there is nothing to lift.
        let older = to(&was, &limited);
        to(&limited, &was);
        let undone = undo(&b, older).unwrap();
        assert_eq!((undone.events, undone.over), (vec![], vec![]), "{what:?}");
        is(&was, "after nothing");

        // Two decisions, taken back one after the other and done again, as a chain of undos
        // does it. What was taken back doesn't stand, and taking it back is no new decision.
        let first = to(&was, &limited);
        let second = to(&limited, &other);
        let mut back = Vec::new();
        for (event, value) in [(second, &limited), (first, &was)] {
            let undone = undo(&b, event).unwrap();
            assert_eq!(undone.over, [], "{what:?}");
            is(value, "on the way back");
            back.push(undone.events[0]);
        }
        for (event, value) in [(back[1], &limited), (back[0], &other)] {
            assert_eq!(undo(&b, event).unwrap().over, [], "{what:?}");
            is(value, "on the way there again");
        }
        // And back once more, by the lines of the two decisions themselves.
        for (event, value) in [(second, &limited), (first, &was)] {
            assert_eq!(undo(&b, event).unwrap().over, [], "{what:?}");
            is(value, "on the way back again");
        }
    }
}

/// The owner changes something twice, takes both changes back and does both again. Then both go
/// back once more, the later one first, each by its own line or by the one that did it again.
/// Nobody has decided anything else on the way, so nobody is asked, whichever lines the owner
/// takes.
#[test]
fn two_changes_that_were_done_again_go_back_by_any_of_their_lines() {
    let b = two_teams();
    let mut asked = Vec::new();
    for (what, field, [was, limited, other], _) in rulings(&b) {
        for lines in [[0, 0], [0, 1], [1, 0], [1, 1]] {
            let to = |from: &Value, to: &Value| {
                change_it(&b, what.clone(), field, from.clone(), to.clone()).unwrap()[0]
            };
            let back = |event: i64| undo(&b, event).unwrap().events[0];
            let first = to(&was, &limited);
            let second = to(&limited, &other);
            let (second_back, first_back) = (back(second), back(first));
            let (first_again, second_again) = (back(first_back), back(second_back));

            let earlier = [first, first_again][lines[0]];
            let later = [second, second_again][lines[1]];
            for (event, value) in [(later, &limited), (earlier, &was)] {
                if undo(&b, event).is_err() {
                    asked.push(format!("{what:?} by the lines {lines:?}"));
                    undo_anyway(&b, event).unwrap();
                }
                let same = [edit(what.clone(), field, value.clone(), value.clone())];
                b.store.edit(&owner_ctx(), &same).unwrap();
            }
        }
    }
    assert_eq!(asked, [""; 0]);
}

/// A limit was taken back by its first line, although another line had done it again. Then the
/// owner sets the same limit by hand, and after that brings the older one back too. So both
/// hold, and the newer one isn't lifted without a question.
#[test]
fn an_older_limit_that_came_back_since_holds_too() {
    let b = two_teams();
    for (what, field, [was, limited, _], _) in rulings(&b) {
        let to = |from: &Value, to: &Value| {
            change_it(&b, what.clone(), field, from.clone(), to.clone()).unwrap()[0]
        };
        let back = |event: i64| undo(&b, event).unwrap().events[0];
        let older = to(&was, &limited);
        let again = back(back(older));
        back(older);
        let newer = to(&was, &limited);
        // The older one had been taken back, and the newer one stands. So this asks.
        let lifted = undo_anyway(&b, again).unwrap().events[0];
        back(lifted);

        let (over, _) = asked(&b, newer);
        assert_eq!(over.len(), 1, "{what:?}: {over:?}");
        assert_eq!(over[0].field, Some(field));
        // The next one begins with what was there.
        to(&limited, &was);
    }
}

/// A call that is taken back or done again counts for all that it was about, also for what it
/// finds as it wants it and so has no new line for. Here one call is about something that says
/// what agents may do and about something else: another agent, or the name of a team.
#[test]
fn a_call_about_two_things_counts_for_both_of_them() {
    let b = two_teams();
    let other = |at: usize| {
        let name = json!(format!("Name {at}"));
        let other = What::Crew(b.agent(&format!("other-{at}"), "one").id);
        match at % 2 {
            0 => edit(What::Team("OTH".into()), Field::Name, json!("Other"), name),
            _ => edit(other, Field::Teams, json!([]), json!(["OTH"])),
        }
    };
    for (at, (what, field, [was, limited, _], _)) in rulings(&b).into_iter().enumerate() {
        for other in [other(2 * at), other(2 * at + 1)] {
            let one =
                |from: &Value, to: &Value| edit(what.clone(), field, from.clone(), to.clone());
            let make = |edits: &[Edit]| b.store.edit(&owner_ctx(), edits).unwrap()[0];
            let is = |value: &Value| {
                assert_eq!(
                    b.store.edit(&owner_ctx(), &[one(value, value)]).unwrap(),
                    [0; 0]
                )
            };

            // A call limits both and is taken back. The owner limits the one by hand, and does
            // the call again. So the first limit holds too, and the newer one isn't lifted
            // without a question.
            let call = make(&[one(&was, &limited), other.clone()]);
            let back = undo(&b, call).unwrap().events[0];
            let by_hand = make(&[one(&was, &limited)]);
            assert_eq!(undo(&b, back).unwrap().events.len(), 1);
            let (over, _) = asked(&b, by_hand);
            assert_eq!((over.len(), over[0].field), (1, Some(field)), "{what:?}");
            undo_anyway(&b, by_hand).unwrap();
            is(&was);
            // The call still holds for the other one.
            assert_eq!(undo(&b, call).unwrap().events.len(), 1);
        }
    }
}

/// The other way round: a call lifts two limits, the owner sets the one again, and takes the
/// call back. Nothing holds any more that lifts it, so the newer limit stays unless the owner
/// says yes.
#[test]
fn a_limit_stays_once_the_call_that_lifted_two_is_taken_back() {
    let b = two_teams();
    let [one, two] = ["agent-a", "agent-b"].map(|name| What::Crew(b.agent(name, "one").id));
    let both = |from: Value, to: Value| {
        let edits = [&one, &two].map(|what| {
            let what = what.clone();
            edit(what, Field::Teams, from.clone(), to.clone())
        });
        b.store.edit(&owner_ctx(), &edits).unwrap()[0]
    };
    let (all, limited) = (|| json!([]), || json!(["TST"]));
    both(all(), limited());
    let lifted = both(limited(), all());
    let again = change_it(&b, one.clone(), Field::Teams, all(), limited()).unwrap()[0];
    // Only what was written is spoken of.
    let undone = undo(&b, lifted).unwrap();
    assert_eq!(undone.events.len(), 1);
    assert_eq!(
        undone.message,
        "Undid the change to the list of teams of \"agent-b\"."
    );

    let (over, _) = asked(&b, again);
    assert_eq!((over.len(), over[0].field), (1, Some(Field::Teams)));
}

/// What the same undo has taken back already is no other decision. Here a call changed what an
/// agent may do and the name of a team, and the name goes back first.
#[test]
fn what_goes_back_in_the_same_undo_asks_nobody() {
    let b = two_teams();
    for (what, field, [was, limited, _], _) in rulings(&b) {
        let other = What::Team("OTH".into());
        let both = [
            edit(what.clone(), field, was, limited),
            edit(other, Field::Name, json!("Other"), json!("Renamed")),
        ];
        let made = b.store.edit(&owner_ctx(), &both).unwrap();
        // Back, there again, and back by the line of the call itself.
        let back = undo(&b, made[0]).unwrap();
        let again = undo(&b, back.events[0]).unwrap();
        let once_more = undo(&b, made[0]).unwrap();
        for undone in [back, again, once_more] {
            assert_eq!((undone.events.len(), undone.over), (2, vec![]), "{what:?}");
        }
    }
}

/// The owner limits something, lifts that and limits it again, takes all of it back and does all
/// of it again. The last limit stands then, whichever line says so. So the first one isn't
/// lifted without a question, neither by its own line nor by the one that did it again.
#[test]
fn a_limit_that_was_done_again_still_stands() {
    let b = two_teams();
    for (what, field, [was, limited, _], _) in rulings(&b) {
        for line in [0, 1] {
            let to = |from: &Value, to: &Value| {
                change_it(&b, what.clone(), field, from.clone(), to.clone()).unwrap()[0]
            };
            let back = |event: i64| undo(&b, event).unwrap().events[0];
            let first = to(&was, &limited);
            let made = [first, to(&limited, &was), to(&was, &limited)];
            let mut taken_back = made.map(|_| 0);
            for at in [2, 1, 0] {
                taken_back[at] = back(made[at]);
            }
            let again = taken_back.map(back);

            let (over, _) = asked(&b, [first, again[0]][line]);
            assert_eq!(over.len(), 1, "{what:?} by line {line}: {over:?}");
            assert_eq!(over[0].field, Some(field));
            // The next one begins with what was there.
            to(&limited, &was);
        }
    }
}

/// What says nothing about what agents may do never asks as long as it is as the change left
/// it. So it doesn't matter there by which line something goes back.
#[test]
fn names_and_titles_go_back_by_any_of_their_lines() {
    let b = two_teams();
    let issue = create(&b, new_issue("Zero"));
    let project = b.store.add_project(&owner_ctx(), new_project("Zero"));
    let label = NewLabel {
        team: None,
        group: None,
        name: "Zero".into(),
        color: None,
    };
    let label = b.store.add_label_to_team(&owner_ctx(), label);
    for (what, field) in [
        (What::Issue(issue), Field::Title),
        (What::Project(project.unwrap()), Field::Name),
        (What::Label(label.unwrap()), Field::Name),
    ] {
        for lines in [[0, 0], [0, 1], [1, 0], [1, 1]] {
            let to = |from: &str, to: &str| {
                change_it(&b, what.clone(), field, json!(from), json!(to)).unwrap()[0]
            };
            let back = |event: i64| {
                let undone = undo(&b, event).unwrap();
                assert_eq!(undone.over, [], "{what:?} by the lines {lines:?}");
                undone.events[0]
            };
            let (first, second) = (to("Zero", "One"), to("One", "Two"));
            let (second_back, first_back) = (back(second), back(first));
            let (first_again, second_again) = (back(first_back), back(second_back));
            back([second, second_again][lines[1]]);
            back([first, first_again][lines[0]]);
            let same = [edit(what.clone(), field, json!("Zero"), json!("Zero"))];
            b.store.edit(&owner_ctx(), &same).unwrap();
        }
    }
}

/// The owner limits something again by taking back two older changes, with a yes to each.
/// Those are the owner's last words on it, and they stand. So a still older limit that left
/// the same isn't lifted without a question.
#[test]
fn a_limit_that_came_back_by_undo_is_the_owners_last_word_too() {
    let b = two_teams();
    for (what, field, [was, limited, _], _) in rulings(&b) {
        let to = |from: &Value, to: &Value| {
            change_it(&b, what.clone(), field, from.clone(), to.clone()).unwrap()[0]
        };
        let is = |value: &Value, when: &str| {
            let same = [edit(what.clone(), field, value.clone(), value.clone())];
            let found = b.store.edit(&owner_ctx(), &same);
            assert!(found.is_ok(), "{what:?} {when}: {found:?}");
        };
        to(&was, &limited);
        let lifted = to(&limited, &was);
        let limited_again = to(&was, &limited);
        to(&limited, &was);
        let older = to(&was, &limited);
        // Both were changed since, so both ask.
        undo_anyway(&b, limited_again).unwrap();
        is(&was, "after the first");
        undo_anyway(&b, lifted).unwrap();
        is(&limited, "after the second");

        let (over, _) = asked(&b, older);
        assert_eq!(over[0].field, Some(field), "{what:?}");
        undo_anyway(&b, older).unwrap();
        is(&was, "at the end");
    }
}

/// A label that comes back takes over what its group allows by now. Once that is taken back,
/// it has again in the trash what it had there, and so it does whatever it would have done.
#[test]
fn a_label_that_goes_into_the_trash_again_is_there_as_it_was() {
    let b = two_teams();
    for [first, second] in [
        [Some("TST"), Some("TST")],
        [Some("TST"), None],
        [None, Some("TST")],
        [None, None],
    ] {
        let one = label_for(&b, first, "Bad");
        let two = label_for(&b, second, "Good");
        trash(&b, TrashKind::Label, one);
        allow_one(&b, two, false);
        let before = all_there_is(&b);
        put_back(&b, TrashKind::Label, one);
        let (there, after) = (newest_event(&b), all_there_is(&b));
        let undone = b.store.undo(&owner_ctx(), there, None).unwrap();
        same(&before, &b, &undone.message);
        b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
        same(&after, &b, "there again");
        for one in [one, two] {
            trash(&b, TrashKind::Label, one);
        }
    }
}

/// Unless somebody has changed the group in between: then that is what counts.
#[test]
fn a_group_that_was_changed_since_a_label_came_back_stays_so() {
    let b = two_teams();
    let label = label_for(&b, None, "Good");
    trash(&b, TrashKind::Label, label);
    put_back(&b, TrashKind::Label, label);
    let there = newest_event(&b);
    allow_one(&b, label, false);
    b.store.undo(&owner_ctx(), there, None).unwrap();
    put_back(&b, TrashKind::Label, label);
    assert!(!basics(&b).labels[0].pick_one);
}

/// An issue is as new as the last thing that happened to what is on it.
#[test]
fn an_issue_is_new_again_when_something_on_it_goes_or_comes_back() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let comment = b.store.comment(&owner_ctx(), &id, "Hm.").unwrap();
    let file = attach(&b, &owner_ctx(), &id, "a.csv", b"1");
    for (kind, number) in [(TrashKind::Comment, comment), (TrashKind::File, file)] {
        let is_new = || assert_eq!(row(&b, &id).updated_at, b.store.now(), "{kind:?}");
        b.clock.advance(1000);
        trash(&b, kind, number);
        is_new();
        b.clock.advance(1000);
        put_back(&b, kind, number);
        is_new();
    }
}

/// Whoever put something there last counts. Today that is always the owner.
#[test]
fn the_trash_says_who_put_something_there_last() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    let number = row_number(&b, &id);
    let once = |tx: &Tx| tx.event("issue.trash", Some(number), json!({}), json!({}));
    b.store.write(&a.ctx(), "trash", &id, once).unwrap();
    trash(&b, TrashKind::Issue, &id);
    assert_eq!(trashed(&b)[0].by, "owner");
}

// ---- What a change answers with ----

/// Whoever wants to take back what they have just done needs a number for that. So every call
/// that can be taken back gives one, and none when nothing has changed.
#[test]
fn whatever_can_be_taken_back_answers_with_its_events() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let a = b.agent("agent-a", "one");
    let (one, two) = (b.issue("One"), b.issue("Two"));
    let (todo, review) = (status(&b, "TST", "todo"), status(&b, "TST", "review"));
    let owner = owner_ctx;
    let store = &b.store;
    let title = [edit(
        What::Issue(one.clone()),
        Field::Title,
        json!("One"),
        json!("1"),
    )];
    let this = these(&[(TrashKind::Issue, &two)]);
    let calls: [(&str, &dyn Fn() -> Vec<i64>); 9] = [
        ("edit", &|| store.edit(&owner(), &title).unwrap()),
        ("place", &|| {
            store
                .place(&owner(), &one, todo, review, None, None)
                .unwrap()
        }),
        ("relate", &|| {
            store.relate(&owner(), &one, "blocks", &two).unwrap()
        }),
        ("stuck", &|| {
            store.stuck(&owner(), &one, Some("Hm.")).unwrap()
        }),
        ("rename_crew", &|| {
            store.rename_crew(&owner(), a.id, "agent-b").unwrap()
        }),
        ("trash", &|| {
            store.trash_all(&owner(), &to_trash(&this)).unwrap()
        }),
        ("put_back", &|| {
            store.trash_all(&owner(), &to_trash(&this)).unwrap();
            store.put_all_back(&owner(), &this).unwrap().events
        }),
        ("move_to_team", &|| {
            let moved = store
                .move_to_team(
                    &owner(),
                    std::slice::from_ref(&one),
                    "OTH",
                    &Default::default(),
                )
                .unwrap();
            assert_eq!(moved.issues[0].to, "OTH-1");
            moved.events
        }),
        ("unrelate", &|| {
            store.relate(&owner(), &one, "related", &two).unwrap();
            store.unrelate(&owner(), &two, "related", &one).unwrap()
        }),
    ];
    for (name, call) in calls {
        let before = all_there_is(&b);
        let events = call();
        assert!(!events.is_empty(), "{name}");
        // Each of them stands for all of it, as the history says too.
        let lines = store.history(None, None, 1000).unwrap();
        let steps: Vec<_> = lines
            .iter()
            .filter(|line| events.contains(&line.event))
            .map(|line| (line.step, line.can_undo))
            .collect();
        assert_eq!(steps.len(), events.len(), "{name}");
        assert!(
            steps.iter().all(|step| *step == steps[0] && step.1),
            "{name}: {steps:?}"
        );
        assert!(steps[0].0.is_some_and(|step| step <= events[0]), "{name}");
        let undone = store.undo(&owner(), *events.last().unwrap(), None).unwrap();
        // A number that an issue had in a team is never given to another one.
        if !["put_back", "unrelate", "move_to_team"].contains(&name) {
            same(&before, &b, name);
        }
        assert!(!undone.events.is_empty(), "{name}");
        if name == "put_back" {
            put_back(&b, TrashKind::Issue, &two);
        }
    }
    // Nothing changes, and there is nothing to take back.
    assert_eq!(
        store.unrelate(&owner(), &one, "blocks", &two).unwrap(),
        [0; 0]
    );
    assert_eq!(store.stuck(&owner(), &one, None).unwrap(), [0; 0]);
    assert_eq!(
        store.rename_crew(&owner(), a.id, "agent-a").unwrap(),
        [0; 0]
    );
    let there = store
        .move_to_team(
            &owner(),
            std::slice::from_ref(&one),
            "TST",
            &Default::default(),
        )
        .unwrap();
    assert_eq!((there.events, there.issues), (vec![], vec![]));
}

/// What nobody asked for has no step.
#[test]
fn a_line_that_nobody_asked_for_belongs_to_no_call() {
    let b = Bench::quick();
    let (a, id) = (b.agent("agent-a", "one"), b.issue("One"));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(24 * 60 * 60_000);
    b.store.tick().unwrap();
    let lines = b.store.history(Some(&id), None, 100).unwrap();
    let ended = lines.iter().find(|line| line.what == "claim.end").unwrap();
    assert_eq!(ended.step, None);
}

// ---- A group that allows only one by now ----

fn label_for(b: &Bench, team: Option<&str>, name: &str) -> i64 {
    let new = NewLabel {
        team: team.map(Into::into),
        group: Some("Size".into()),
        name: name.into(),
        color: None,
    };
    b.store.add_label_to_team(&owner_ctx(), new).unwrap()
}

/// Whether something can have several labels of the group of this one.
fn allow_one(b: &Bench, label: i64, one: bool) {
    change_it(
        b,
        What::Label(label),
        Field::PickOne,
        json!(!one),
        json!(one),
    )
    .unwrap();
}

/// Nobody is asked about what is in the trash when a group is changed. So whatever comes back
/// is looked at, also what comes along.
#[test]
fn whatever_comes_back_with_two_labels_of_a_group_for_one_is_refused() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let labels = ["Big", "Small"].map(|name| label_for(&b, None, name));
    allow_one(&b, labels[0], false);
    let mut new = new_project("With two");
    new.team = "OTH".into();
    let project = b.store.add_project(&owner_ctx(), new).unwrap();
    let mut new = new_issue("Has two");
    new.team = Some("OTH".into());
    let issue = create(&b, new);
    let both = add(json!(labels));
    let (its, with) = (What::Issue(issue), What::Project(project));
    let put_on = |what: &What, diff: Value| {
        change_it(&b, what.clone(), Field::Labels, json!(null), diff).unwrap();
    };
    for (what, kind, id, called) in [
        (
            &with,
            TrashKind::Project,
            project.to_string(),
            "The project",
        ),
        (&with, TrashKind::Team, "OTH".into(), "The project"),
        (&its, TrashKind::Team, "OTH".into(), "OTH-1"),
    ] {
        put_on(what, both.clone());
        let before = all_there_is(&b);
        trash(&b, kind, &id);
        allow_one(&b, labels[0], true);
        let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.put_back(ctx, kind, &id));
        let words = invalid::<()>(Err(e));
        assert!(words.starts_with(called), "{words}");
        assert!(words.contains("has more than one label of the group \"Size\""));
        allow_one(&b, labels[0], false);
        put_back(&b, kind, &id);
        same(&before, &b, called);
        put_on(what, remove(json!(labels)));
    }
}

// ---- A move that is taken back ----

/// The issue moves to the team OTH. Gives back the number of the event.
fn moved(b: &Bench, id: &str) -> i64 {
    let moved = b.store.move_to_team(
        &owner_ctx(),
        &[id.to_owned()],
        "OTH",
        &b.shown_all(&[id.to_owned()]),
    );
    moved.unwrap().events[0]
}

fn two_teams() -> Bench {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    b
}

/// The one that was put on last is the one that somebody chose last.
#[test]
fn of_two_labels_of_a_group_for_one_the_last_one_comes_back() {
    let b = two_teams();
    let [big, small] = ["Big", "Small"].map(|name| label_for(&b, Some("TST"), name));
    allow_one(&b, big, false);
    for (first, last, left) in [(big, small, "Size › Big"), (small, big, "Size › Small")] {
        let id = b.issue("Has two");
        for label in [first, last] {
            set(&b, &id, Field::Labels, json!(null), add(json!([label]))).unwrap();
        }
        let event = moved(&b, &id);
        allow_one(&b, big, true);
        let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
        assert_eq!(row(&b, &id).labels, [last]);
        assert_eq!(undone.moved[0].left_labels, [left]);
        allow_one(&b, big, false);
    }
}

/// Nobody has taken it off, so there is nothing to ask.
#[test]
fn a_label_that_went_into_the_trash_since_a_move_is_no_change_of_the_issue() {
    let b = two_teams();
    let id = b.issue("Red");
    b.store.add_label(&owner_ctx(), &id, "Red").unwrap();
    let new = NewLabel {
        team: Some("OTH".into()),
        group: None,
        name: "Red".into(),
        color: None,
    };
    let theirs = b.store.add_label_to_team(&owner_ctx(), new).unwrap();
    let before = row(&b, &id).labels;
    let event = moved(&b, &id);
    assert_eq!(row(&b, "OTH-1").labels, [theirs]);
    trash(&b, TrashKind::Label, theirs);
    b.store.undo(&owner_ctx(), event, None).unwrap();
    assert_eq!(row(&b, &id).labels, before);
}

/// The numbers of the places are other ones by then, so it goes below the card that it stood
/// below.
#[test]
fn a_move_goes_back_to_its_place_in_a_column_that_was_numbered_anew() {
    let b = two_teams();
    let ids: Vec<String> = (0..6).map(|n| b.issue(&format!("Card {n}"))).collect();
    let todo = status(&b, "TST", "todo");
    let before = column(&b, todo);
    let id = before[4].clone();
    let event = moved(&b, &id);
    let at = newest_event(&b);
    // Two are dragged to one spot by turns until there is no number left between two cards.
    for one in [&before[1], &before[2]].into_iter().cycle().take(200) {
        drag(&b, one, todo, Some(&before[0])).unwrap();
        if kinds(&events_after(&b, at)).contains(&"board.renumber") {
            break;
        }
    }
    assert!(kinds(&events_after(&b, at)).contains(&"board.renumber"));
    b.store.undo(&owner_ctx(), event, None).unwrap();
    let now = column(&b, todo);
    let place = now.iter().position(|one| *one == id).unwrap();
    assert_eq!((now.len(), &now[place - 1]), (ids.len(), &before[3]));
    assert_eq!(now.last(), before.last());
}

/// How many labels a group allows is about that group, and not about the label at which it was
/// set. If that one is in another group by now, the other group stays as it is, and the owner
/// hears that nothing was taken back. Once it is back, all is as usual.
#[test]
fn what_a_group_allows_goes_back_only_while_the_label_is_in_it() {
    // Into a group that begins with it, into one that is there already, and into none.
    for to in [Some("New"), Some("Mood"), None] {
        let b = two_teams();
        let [big, _, good] = [("Size", "Big"), ("Size", "Small"), ("Mood", "Good")]
            .map(|(group, name)| label_in(&b, group, name));
        let any = |what: &What| {
            let what = what.clone();
            change_it(&b, what, Field::PickOne, json!(true), json!(false)).unwrap()[0]
        };
        let event = any(&big);
        any(&good);
        let moves = |from: Value, to: Value| {
            change_it(&b, big.clone(), Field::Group, from, to).unwrap();
        };
        moves(json!("Size"), json!(to));

        let why = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, event, None));
        let called = to.map_or("Big".into(), |to| format!("{to} › Big"));
        assert_eq!(
            why.to_string(),
            format!(
                "The label \"{called}\" isn't in the group \"Size\" any more, so this can't be \
                 undone. What that group allows is set at any label that is in it."
            )
        );
        // In other capitals it is the same group.
        moves(json!(to), json!("size"));
        assert_eq!(undo(&b, event).unwrap().over, []);
        let labels = basics(&b).labels.into_iter();
        let allow_one = labels.map(|label| (label.name, label.pick_one));
        let allow_one: Vec<_> = allow_one.collect();
        for (name, one) in [("Big", true), ("Small", true), ("Good", false)] {
            assert!(
                allow_one.contains(&(name.into(), one)),
                "{to:?} {allow_one:?}"
            );
        }
    }
}

/// A label of the team TST, in a group.
fn label_in(b: &Bench, group: &str, name: &str) -> What {
    let label = NewLabel {
        team: Some("TST".into()),
        group: Some(group.into()),
        name: name.into(),
        color: None,
    };
    What::Label(b.store.add_label_to_team(&owner_ctx(), label).unwrap())
}

/// A whole group gets another name when all its labels go to a new one. Then nothing is left
/// where a setting could be put back. If the new group allows what the old one did, the rest of
/// the call goes back. If not, the owner hears that the old group is empty.
#[test]
fn a_call_goes_back_after_its_whole_group_got_another_name() {
    for (allows_one, refused) in [(true, false), (false, true)] {
        let b = two_teams();
        let [big, small] = ["Big", "Small"].map(|name| label_in(&b, "Size", name));
        let color = |b: &Bench| {
            let mut labels = basics(b).labels.into_iter();
            labels.find(|label| label.name == "Small").unwrap().color
        };
        let was = color(&b);
        let call = [
            edit(big.clone(), Field::PickOne, json!(true), json!(false)),
            edit(small.clone(), Field::Color, json!(was), json!("plum")),
        ];
        let made = b.store.edit(&owner_ctx(), &call).unwrap();
        for label in [&big, &small] {
            let what = label.clone();
            change_it(&b, what, Field::Group, json!("Size"), json!("Scale")).unwrap();
        }
        if !allows_one {
            change_it(&b, big, Field::PickOne, json!(true), json!(false)).unwrap();
        }

        if refused {
            let why = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, made[0], None));
            assert_eq!(
                why.to_string(),
                "The group \"Size\" has no labels any more, so this can't be undone. What \
                 another group allows is set at any label that is in it."
            );
            continue;
        }
        let undone = undo(&b, made[0]).unwrap();
        assert_eq!((undone.events.len(), undone.over), (1, vec![]));
        assert_eq!(color(&b), was);
    }
}

/// A group that is only written in other capitals by now is still the same one.
#[test]
fn a_group_in_other_capitals_is_the_same_group() {
    let b = two_teams();
    let big = label_in(&b, "Size", "Big");
    let set =
        |field, from: Value, to: Value| change_it(&b, big.clone(), field, from, to).unwrap()[0];
    let event = set(Field::PickOne, json!(true), json!(false));
    set(Field::Group, json!("Size"), json!("size"));
    assert_eq!(basics(&b).labels[0].group.as_deref(), Some("size"));
    assert_eq!(undo(&b, event).unwrap().events.len(), 1);
    assert!(basics(&b).labels[0].pick_one);
}

/// An issue that is canceled goes to another team, is opened again there and gets stuck. Taking
/// the move back cancels it again, so it isn't stuck any more, and the owner has said yes to
/// that. Whoever takes that back as well has the reason again, and who said it. If somebody has
/// given another one since then, the owner is asked first.
#[test]
fn why_an_issue_was_stuck_comes_back_when_the_way_back_of_a_move_is_taken_back() {
    for since in [None, Some("Something else.")] {
        let b = two_teams();
        let id = create(&b, new_issue("One"));
        let to = |id: &str, kind: &str| {
            b.store.set_status(&owner_ctx(), id, kind).unwrap();
        };
        to(&id, "canceled");
        // Nobody has it, so nobody was shown.
        let nobody = Default::default();
        let moved = b.store.move_to_team(&owner_ctx(), &[id], "OTH", &nobody);
        let moved = moved.unwrap();
        to("OTH-1", "todo");
        let a = b.agent("agent-a", "one");
        b.store.stuck(&a.ctx(), "OTH-1", Some("Hm.")).unwrap();
        let row = || {
            let issue = &all_there_is(&b)["issues"][0];
            ["stuck_reason", "stuck_at", "stuck_by"].map(|column| issue[column].clone())
        };
        let was = row();
        b.clock.advance(1000);

        let undone = undo_anyway(&b, moved.events[0]).unwrap();
        assert_eq!(b.store.view_issue("TST-1").unwrap().stuck, None);
        let Some(since) = since else {
            // There, back again, and there once more.
            let again = undo(&b, undone.events[0]).unwrap();
            assert_eq!((again.over, row()), (vec![], was.clone()));
            let back = undo(&b, again.events[0]).unwrap();
            assert_eq!(b.store.view_issue("TST-1").unwrap().stuck, None);
            undo(&b, back.events[0]).unwrap();
            assert_eq!(row(), was);
            continue;
        };
        to("TST-1", "todo");
        b.store.stuck(&owner_ctx(), "TST-1", Some(since)).unwrap();
        let (over, _) = asked(&b, undone.events[0]);
        let reason = over.iter().find(|one| one.field == Some(Field::NotStuck));
        let reason = reason.map(|one| [one.now.as_deref(), one.back.as_deref()]);
        assert_eq!(reason, Some([Some(since), Some("Hm.")]), "{over:?}");
    }
}

/// It was finished when it was before, and a finished issue isn't stuck.
#[test]
fn a_move_that_goes_back_finishes_an_issue_or_opens_it() {
    let b = two_teams();
    let there = |kind: &str| status(&b, "OTH", kind);
    let finished = |id: &str| row(&b, id).finished_at;
    // Open in its team, and finished in the other one.
    let id = b.issue("Open");
    let event = moved(&b, &id);
    drag(&b, "OTH-1", there("done"), None).unwrap();
    let then = finished("OTH-1");
    assert_eq!(then, Some(b.store.now()));
    b.clock.advance(1000);
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(finished(&id), None);
    b.clock.advance(1000);
    b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    assert_eq!(finished("OTH-1"), then);

    // And the other way round, where it is stuck by then.
    let id = b.issue("Finished");
    dragged(&b, &id, "done");
    let then = finished(&id);
    b.clock.advance(1000);
    let event = moved(&b, &id);
    drag(&b, "OTH-2", there("progress"), None).unwrap();
    b.store.stuck(&owner_ctx(), "OTH-2", Some("Hm.")).unwrap();
    assert_eq!(finished("OTH-2"), None);
    b.clock.advance(1000);
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!((finished(&id), then.is_some()), (then, true));
    assert_eq!(b.store.view_issue(&id).unwrap().stuck, None);
    assert!(
        undone.message.contains("OTH-2 was later marked as stuck"),
        "{}",
        undone.message
    );
}

/// Whoever finishes it once more in the other team does that at another time, and nobody is asked
/// about that. If the owner is asked about its status, the time goes with that.
#[test]
fn when_an_issue_was_finished_again_since_a_move_stays_unless_the_owner_is_asked() {
    let b = two_teams();
    b.store.add_team(&owner_ctx(), "THI", "Third").unwrap();
    let finished = |id: &str| row(&b, id).finished_at;
    let to = |id: &str, kind: &str| {
        b.clock.advance(1000);
        b.store.set_status(&owner_ctx(), id, kind).unwrap();
        finished(id)
    };
    let finished_and_moved = || {
        let id = b.issue("An issue");
        let first = to(&id, "done");
        b.clock.advance(1000);
        let moved =
            b.store
                .move_to_team(&owner_ctx(), slice::from_ref(&id), "OTH", &BTreeMap::new());
        let moved = moved.unwrap();
        let there = moved.issues[0].to.clone();
        assert_eq!(finished(&there), first);
        (id, there, moved.events[0], first)
    };

    // Opened there and finished again.
    let (id, there, event, first) = finished_and_moved();
    to(&there, "todo");
    let second = to(&there, "done");
    assert!(second > first);
    let undone = undo(&b, event).unwrap();
    assert_eq!((undone.over, finished(&id)), (vec![], second));
    assert_eq!(Some(row(&b, &id).status_since), second);
    undo(&b, undone.events[0]).unwrap();
    assert_eq!(finished(&there), second);

    // The same, and then it went on to a third team.
    let (id, there, event, _) = finished_and_moved();
    to(&there, "todo");
    let second = to(&there, "done");
    let on = [there.clone()];
    b.store
        .move_to_team(&owner_ctx(), &on, "THI", &BTreeMap::new())
        .unwrap();
    undo_anyway(&b, event).unwrap();
    assert_eq!(finished(&id), second);

    // Canceled there. That is another end, and it goes back to the first one.
    let (id, there, event, first) = finished_and_moved();
    let canceled = to(&there, "canceled");
    b.clock.advance(1000);
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(finished(&id), first);
    b.clock.advance(1000);
    undo(&b, undone.events[0]).unwrap();
    assert_eq!(finished(&there), canceled);

    // The same, and then it went on to a third team. So the question is only about the team.
    let (id, there, event, first) = finished_and_moved();
    to(&there, "canceled");
    b.store
        .move_to_team(&owner_ctx(), &[there], "THI", &BTreeMap::new())
        .unwrap();
    undo_anyway(&b, event).unwrap();
    assert_eq!(finished(&id), first);

    // Finished there in another status of the same kind.
    let released = b.store.add_status(&owner_ctx(), "OTH", "Released", "done");
    let released = released.unwrap();
    let (id, there, event, first) = finished_and_moved();
    drag(&b, &there, released, None).unwrap();
    let second = finished(&there);
    // That is still the same end.
    assert_eq!(second, first);
    b.clock.advance(1000);
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(finished(&id), first);
    undo(&b, undone.events[0]).unwrap();
    assert_eq!(finished(&there), second);

    // Open when it moved and finished there. That goes back, and it is finished once more before
    // that is taken back.
    let id = b.issue("An issue");
    let event = moved(&b, &id);
    let there = row(&b, &id).id;
    let first = to(&there, "done");
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(finished(&id), None);
    let second = to(&id, "done");
    assert_eq!(second, Some(b.store.now()));
    let (over, _) = asked(&b, undone.events[0]);
    assert_eq!((over[0].field, over[0].at), (Some(Field::Status), second));
    undo_anyway(&b, undone.events[0]).unwrap();
    assert_eq!(finished(&there), first);
}

/// Somebody ends an issue in the same way once more, after an undo. That is another decision than
/// the one that the undo has brought back, so taking the undo back asks first.
#[test]
fn an_issue_that_was_canceled_again_after_an_undo_is_asked_about() {
    let b = two_teams();
    let finished = |id: &str| row(&b, id).finished_at;
    let to = |id: &str, kind: &str| {
        b.clock.advance(1000);
        b.store.set_status(&owner_ctx(), id, kind).unwrap();
        finished(id)
    };
    let status_of = |event: i64| {
        let (over, _) = asked(&b, event);
        let [one] = &over[..] else { panic!("{over:?}") };
        assert_eq!(
            (one.field, one.by.as_deref()),
            (Some(Field::Status), Some("owner"))
        );
        assert_eq!(one.at, Some(b.store.now()));
        [&one.now, &one.back].map(|words| words.clone().unwrap())
    };

    let id = b.issue("Canceled, and done in the other team");
    to(&id, "canceled");
    let event = moved(&b, &id);
    let there = row(&b, &id).id;
    let done = to(&there, "done");
    let undone = undo_anyway(&b, event).unwrap().events[0];
    to(&id, "todo");
    let again = to(&id, "canceled");
    assert_eq!(status_of(undone), ["Canceled", "Done"]);
    let redone = undo_anyway(&b, undone).unwrap();
    assert_eq!(finished(&there), done);
    assert!(
        redone.message.contains("The value was “Canceled”."),
        "{}",
        redone.message
    );
    undo(&b, redone.events[0]).unwrap();
    assert_eq!(
        (row(&b, &id).status_kind.as_str(), finished(&id)),
        ("canceled", again)
    );
}

/// The same if the way back leads to an open status. Then it would be opened again. A line from
/// before the history kept the time can't tell, and asks nobody, as it did then.
#[test]
fn an_issue_that_was_canceled_again_is_not_opened_without_a_question() {
    for older in [false, true] {
        let b = two_teams();
        let to = |id: &str, kind: &str| {
            b.clock.advance(1000);
            b.store.set_status(&owner_ctx(), id, kind).unwrap();
        };
        let id = b.issue("Open, and canceled in the other team");
        let event = moved(&b, &id);
        let there = row(&b, &id).id;
        to(&there, "canceled");
        let undone = undo_anyway(&b, event).unwrap().events[0];
        let redone = undo(&b, undone).unwrap().events[0];
        to(&there, "todo");
        to(&there, "canceled");
        if older {
            without(&b, "finished_at");
            assert_eq!(undo(&b, redone).unwrap().over, []);
            assert_eq!(row(&b, &id).status_kind, "todo");
            continue;
        }
        let (over, _) = asked(&b, redone);
        let words = |one: &ChangedSince| [one.now.clone(), one.back.clone()].map(Option::unwrap);
        let words: Vec<_> = over.iter().map(words).collect();
        assert_eq!(words, [["Canceled", "To do"]]);
    }
}

#[test]
fn an_open_status_chosen_again_is_another_decision() {
    let b = two_teams();
    let id = b.issue("Open");
    let todo = row(&b, &id).status;
    let to = |kind| {
        b.clock.advance(100);
        b.store.set_status(&owner_ctx(), &id, kind).unwrap();
    };
    to("progress");
    let first = newest_event(&b);
    to("review");
    to("progress");
    b.clock.advance(100);
    let (over, _) = asked(&b, first);
    assert_eq!(over[0].field, Some(Field::Status));
    undo_anyway(&b, first).unwrap();
    b.clock.advance(600);
    let totals = b.store.in_statuses(&id).unwrap();
    assert!(totals.contains(&(todo, 700)), "{totals:?}");
}

#[test]
fn an_older_status_change_starts_counting_again_at_undo() {
    let b = two_teams();
    let id = b.issue("An issue");
    b.store.set_status(&owner_ctx(), &id, "review").unwrap();
    let event = newest_event(&b);
    without(&b, "status_since");
    b.clock.advance(1000);
    undo(&b, event).unwrap();
    assert_eq!(row(&b, &id).status_since, b.store.now());
}

/// Makes the history of all moves and labels as it was before it kept this.
fn without(b: &Bench, kept: &str) {
    // Nothing of the history can be changed as long as this one is there.
    let forget = format!(
        "DROP TRIGGER IF EXISTS events_no_update;
         UPDATE events SET before = json_remove(before, '$.{kept}'),
             after = json_remove(after, '$.{kept}')
         WHERE kind IN ('issue.team', 'issue.label', 'issue.status')"
    );
    seed(b, "seed", &forget);
}

/// A move from before the history kept when an issue was finished goes back as it did then: with
/// the time that is there, or else the one of this moment. What takes that back has the time.
#[test]
fn an_older_move_goes_back_without_the_time() {
    for by_now in ["done", "canceled", "todo"] {
        let b = two_teams();
        let id = b.issue("An issue");
        b.store.set_status(&owner_ctx(), &id, "done").unwrap();
        b.clock.advance(1000);
        let event = moved(&b, &id);
        without(&b, "finished_at");
        without(&b, "status_since");
        let kept = |event: i64| {
            let of = &events_after(&b, event - 1)[0];
            [&of.before, &of.after].map(|side| side.get("finished_at").cloned())
        };
        assert_eq!(kept(event), [None, None]);
        b.clock.advance(1000);
        let finished = |id: &str| row(&b, id).finished_at;
        b.store.set_status(&owner_ctx(), "OTH-1", by_now).unwrap();
        let there = finished("OTH-1");
        assert_eq!(there.is_none(), by_now == "todo");
        b.clock.advance(1000);
        let undone = match by_now {
            "done" => undo(&b, event).unwrap(),
            _ => undo_anyway(&b, event).unwrap(),
        };
        assert_eq!(row(&b, &id).status_since, b.store.now());
        let back = there.or(Some(b.store.now()));
        assert_eq!(finished(&id), back);
        let sides = [there, back].map(|at| Some(json!(at)));
        assert_eq!(kept(undone.events[0]), sides);
        b.clock.advance(1000);
        let again = undo(&b, undone.events[0]).unwrap();
        assert_eq!(finished("OTH-1"), there);
        b.clock.advance(1000);
        undo(&b, again.events[0]).unwrap();
        assert_eq!(finished(&id), back);
    }
}

/// Whatever a change of status or team takes along is as it was: once that is taken back, and
/// once that is taken back too. Before the move an issue is of the first kind, and somebody gives
/// it the second kind afterwards.
#[test]
fn all_that_a_status_or_a_team_takes_along_comes_back() {
    const KINDS: [&str; 5] = ["todo", "progress", "needs_check", "done", "canceled"];
    let b = two_teams();
    let project = b.store.add_project(&owner_ctx(), new_project("A project"));
    let project = project.unwrap();
    let label = label_for(&b, Some("TST"), "Only here");
    let a = b.agent("agent-a", "one");
    let put = |id: &str, kind: &str| {
        b.clock.advance(1000);
        let team = row(&b, id).team;
        drag(&b, id, status(&b, &team, kind), None).unwrap();
    };
    let mut tried = 0;
    for by_team in [true, false] {
        for (first, then) in KINDS
            .iter()
            .flat_map(|first| KINDS.map(|then| (*first, then)))
        {
            if !by_team && first == then {
                // Somebody has done by hand what this would do.
                continue;
            }
            let id = b.issue("An issue");
            for (field, to) in [
                (Field::Project, json!(project)),
                (Field::Labels, add(json!([label]))),
                (Field::Owners, add(json!(["owner", "agent-a"]))),
            ] {
                set(&b, &id, field, json!(null), to).unwrap();
            }
            put(&id, first);
            if !["done", "canceled"].contains(&first) {
                b.store.stuck(&a.ctx(), &id, Some("Hm.")).unwrap();
            }
            b.clock.advance(1000);
            let was = all_there_is(&b);
            let event = if by_team {
                moved(&b, &id)
            } else {
                dragged(&b, &id, "review")
            };
            put(&id, then);
            let theirs = all_there_is(&b);
            b.clock.advance(1000);
            let undone = undo(&b, event).or_else(|_| undo_anyway(&b, event));
            let undone = undone.unwrap_or_else(|why| panic!("{first}, {then}: {why}"));
            let its = |all: &Value| {
                let number = row_number(&b, &id);
                let issues = all["issues"].as_array().unwrap().iter();
                let mut its = issues.filter(|one| one["id"] == number).cloned();
                its.next().unwrap()
            };
            let (mut before, mut now) = (its(&was), its(&all_there_is(&b)));
            for it in [&mut before, &mut now] {
                // Whoever finished it since took that away, and the change didn't.
                for column in ["stuck_reason", "stuck_at", "stuck_by"] {
                    if ["done", "canceled"].contains(&then) {
                        it[column].take();
                    }
                }
            }
            assert_eq!(before, now, "{first}, {then}, by team: {by_team}");
            b.clock.advance(1000);
            undo(&b, undone.events[0]).unwrap();
            let left = difference(&theirs, &all_there_is(&b));
            assert_eq!(left, [""; 0], "{first}, {then}, by team: {by_team}");
            tried += 1;
        }
    }
    assert_eq!(tried, 45);
}

// ---- The label for the owner's own look, and its level ----

const LOOK: &str = "I want to see it";

/// Puts that label on or takes it off, and gives back the event.
fn look(b: &Bench, id: &str, on: bool) -> i64 {
    let what = json!([LOOK]);
    let what = if on { add(what) } else { remove(what) };
    let events = set(b, id, Field::Labels, json!(null), what);
    *events.unwrap().last().unwrap()
}

/// Whether the label is on, and the issue's own level of proof.
fn pair(b: &Bench, id: &str) -> (bool, Option<String>) {
    let view = b.store.view_issue(id).unwrap();
    (
        view.labels.iter().any(|name| name == LOOK),
        view.own_proof_level,
    )
}

fn by_the_owner() -> (bool, Option<String>) {
    (true, Some("owner".into()))
}

/// One agent does the work, and another one can neither take the check nor say yes to it.
fn only_the_owner_passes(b: &Bench, id: &str) {
    assert_eq!(pair(b, id), by_the_owner());
    let (one, other) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    b.store.claim(&one.ctx(), id, false, &[]).unwrap();
    b.store.done(&one.ctx(), id, "Did it.").unwrap();
    let says = format!("Review pending. Only the owner can review {id}.");
    let refused = b.store.claim(&other.ctx(), id, false, &[]).unwrap_err();
    assert!(refused.to_string().contains(&says), "{refused}");
    let refused = b
        .store
        .check(&other.ctx(), id, true, "Looked.")
        .unwrap_err();
    assert!(refused.to_string().contains(&says), "{refused}");
    assert_eq!(b.store.view_issue(id).unwrap().status_kind, "needs_check");
    b.store.check(&owner_ctx(), id, true, "Looked.").unwrap();
    assert_eq!(b.store.view_issue(id).unwrap().status_kind, "done");
}

/// Nobody but the owner passes an issue with that label, also if it came back with a move. Also
/// where the rules of the teams say something else, and if the line is from before the history
/// kept the level.
#[test]
fn an_issue_that_the_owner_wants_to_see_waits_for_them_after_a_move_goes_back() {
    for rule in [None, Some("checks"), Some("owner")] {
        for older in [false, true] {
            let b = two_teams();
            if let Some(level) = rule {
                for team in basics(&b).teams {
                    let what = What::Team(team.prefix);
                    let (from, to) = (json!(team.proof_rules), json!({ "*": level }));
                    change_it(&b, what, Field::ProofRules, from, to).unwrap();
                }
            }
            let id = b.issue("An issue");
            look(&b, &id, true);
            let event = moved(&b, &id);
            look(&b, "OTH-1", false);
            assert_eq!(pair(&b, "OTH-1"), (false, None));
            if older {
                without(&b, "own_level");
            }

            let (over, _) = asked(&b, event);
            let fields: Vec<_> = over.iter().map(|one| one.field.unwrap()).collect();
            assert_eq!(fields, [Field::Labels, Field::ProofLevel]);
            assert!(over.iter().all(|one| one.by.as_deref() == Some("owner")));
            let undone = undo_anyway(&b, event).unwrap();
            assert_eq!(pair(&b, &id), by_the_owner());
            // And that goes back and there again.
            let back = undo(&b, undone.events[0]).unwrap();
            assert_eq!(pair(&b, "OTH-1"), (false, None));
            undo(&b, back.events[0]).unwrap();
            only_the_owner_passes(&b, &id);
        }
    }
}

/// The other way round, the level goes with the label that brought it. One that was there before
/// stays.
#[test]
fn the_level_goes_with_the_owners_label_when_a_move_goes_back() {
    for own in [None, Some("checks"), Some("owner")] {
        let b = two_teams();
        let id = b.issue("An issue");
        if own.is_some() {
            set(&b, &id, Field::ProofLevel, json!(null), json!(own)).unwrap();
        }
        let event = moved(&b, &id);
        look(&b, "OTH-1", true);
        let undone = undo_anyway(&b, event).unwrap();
        assert_eq!(pair(&b, &id), (false, own.map(Into::into)));
        undo(&b, undone.events[0]).unwrap();
        only_the_owner_passes(&b, "OTH-1");
    }
}

/// Somebody took the label off after it had come back. Whoever takes the move back once more by
/// its first line has it again, and its level.
#[test]
fn a_label_that_was_taken_off_since_brings_its_level_again() {
    let b = two_teams();
    let id = b.issue("An issue");
    look(&b, &id, true);
    let event = moved(&b, &id);
    let undone = undo(&b, event).unwrap();
    assert_eq!(pair(&b, &id), by_the_owner());
    let back = undo(&b, undone.events[0]).unwrap();
    // An agent can't, and the owner does.
    let a = b.agent("agent-c", "three");
    let off = [edit(
        What::Issue("OTH-1".into()),
        Field::Labels,
        json!(null),
        remove(json!([LOOK])),
    )];
    b.store.edit(&a.ctx(), &off).unwrap_err();
    look(&b, "OTH-1", false);
    // Somebody says by hand that checks are enough. That is written over, and asked about.
    set(&b, "OTH-1", Field::ProofLevel, json!(null), json!("checks")).unwrap();
    let (over, _) = asked(&b, back.events[0]);
    let level = over.iter().find(|one| one.field == Some(Field::ProofLevel));
    let words = level.map(|one| [one.now.as_deref(), one.back.as_deref()]);
    assert_eq!(words, Some([Some("checks"), Some("owner")]), "{over:?}");
    undo_anyway(&b, back.events[0]).unwrap();
    only_the_owner_passes(&b, &id);
}

/// A label that comes back without a move, by a line that says nothing about the level because it
/// stayed then. By now it is another one.
#[test]
fn an_undo_that_puts_the_owners_label_on_brings_the_level() {
    for older in [false, true] {
        let b = Bench::quick();
        let id = b.issue("An issue");
        set(&b, &id, Field::ProofLevel, json!(null), json!("owner")).unwrap();
        let on = look(&b, &id, true);
        let undone = undo(&b, on).unwrap().events[0];
        assert_eq!(pair(&b, &id), (false, Some("owner".into())));
        set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
        if older {
            without(&b, "own_level");
        }
        let (over, _) = asked(&b, undone);
        let [one] = &over[..] else { panic!("{over:?}") };
        assert_eq!(
            (one.field, one.back.as_deref()),
            (Some(Field::ProofLevel), Some("owner"))
        );
        let again = undo_anyway(&b, undone).unwrap();
        assert_eq!(pair(&b, &id), by_the_owner());
        undo(&b, again.events[0]).unwrap();
        assert_eq!(pair(&b, &id), (false, Some("agent".into())));
    }
}

/// If the level has a line of its own in the same undo, it goes by that. So nobody is asked, also if
/// the lines are from before the history kept the level with the label.
#[test]
fn an_older_undo_of_the_owners_label_goes_back_without_a_question() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let on = look(&b, &id, true);
    let undone = undo(&b, on).unwrap().events[0];
    without(&b, "own_level");
    assert_eq!(undo(&b, undone).unwrap().over, []);
    only_the_owner_passes(&b, &id);
}

/// The level was there first, and then came the label. Taking the first of the two back leaves
/// the level, because the label stands for it now.
#[test]
fn the_level_stays_while_the_owners_label_is_on() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let events = set(&b, &id, Field::ProofLevel, json!(null), json!("owner")).unwrap();
    look(&b, &id, true);
    let undone = undo(&b, events[0]).unwrap();
    assert_eq!((undone.over, undone.events), (vec![], vec![]));
    only_the_owner_passes(&b, &id);

    // Whoever has said with the label on that an agent is enough gets that back.
    let id = b.issue("Another issue");
    look(&b, &id, true);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    let events = set(&b, &id, Field::ProofLevel, json!("agent"), json!("owner")).unwrap();
    undo(&b, events[0]).unwrap();
    assert_eq!(pair(&b, &id), (true, Some("agent".into())));
}

/// One such label was on, and the owner had said beside it that an agent is enough. A second one
/// that comes later brings the owner's level, by itself or in one step with a line of its own.
/// Taking that back leaves the first label with what the owner had said beside it.
#[test]
fn a_second_label_for_the_owners_look_gives_back_what_was_chosen_beside_the_first() {
    let level = change(Field::ProofLevel, json!("agent"), json!("owner"));
    for (with_level, first) in [(false, false), (true, true), (true, false)] {
        let b = Bench::quick();
        let id = b.issue("An issue");
        look(&b, &id, true);
        let everywhere = NewLabel {
            team: None,
            group: None,
            name: LOOK.into(),
            color: None,
        };
        let everywhere = b.store.add_label_to_team(&owner_ctx(), everywhere).unwrap();
        set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();

        let label = change(Field::Labels, json!(null), add(json!([everywhere])));
        let mut changes = vec![label];
        if with_level {
            changes.insert(usize::from(!first), level.clone());
        }
        let what = What::Issue(id.clone());
        let edit = Edit { what, changes };
        let events = b.store.edit(&owner_ctx(), &[edit]).unwrap();
        assert_eq!(pair(&b, &id), by_the_owner());

        undo(&b, events[0]).unwrap();
        let so = format!("level: {with_level}, first: {first}");
        assert_eq!(pair(&b, &id), (true, Some("agent".into())), "{so}");
        assert_eq!(b.store.view_issue(&id).unwrap().labels, [LOOK], "{so}");
    }
}

/// In another team it is another label with the same name. So an older undo doesn't find the one
/// that it has put on, and leaves the label of the other team, with its level.
#[test]
fn an_older_undo_leaves_the_owners_label_of_another_team_and_its_level() {
    let b = two_teams();
    let id = b.issue("An issue");
    let on = look(&b, &id, true);
    let off = undo(&b, on).unwrap().events[0];
    let on_again = undo(&b, off).unwrap().events[0];
    moved(&b, &id);
    undo(&b, on_again).unwrap();
    only_the_owner_passes(&b, "OTH-1");
}

/// The number of that label in a team, also if it is in the trash.
fn look_of(b: &Bench, team: &str) -> i64 {
    let sql = "SELECT labels.id FROM labels JOIN teams ON teams.id = team_id
               WHERE labels.name = ?1 AND prefix = ?2";
    b.store
        .read(|c| Ok(c.query_row(sql, [LOOK, team], |r| r.get::<_, i64>(0))?))
        .unwrap()
}

/// The question about the level, as it is shown.
fn level_asked(over: &[ChangedSince]) -> Vec<[Option<&str>; 3]> {
    let level = over
        .iter()
        .filter(|one| one.field == Some(Field::ProofLevel));
    let words = level.map(|one| [&one.now, &one.back, &one.by].map(|words| words.as_deref()));
    words.collect()
}

/// The label of the other team went into the trash, and with nothing to see there the owner said
/// that an agent is enough. Once the move goes back, a label shows again.
#[test]
fn a_label_that_shows_again_after_a_move_goes_back_brings_its_level() {
    let b = two_teams();
    let id = b.issue("An issue");
    look(&b, &id, true);
    let event = moved(&b, &id);
    trash(&b, TrashKind::Label, look_of(&b, "OTH"));
    assert_eq!(pair(&b, "OTH-1"), (false, Some("owner".into())));
    set(
        &b,
        "OTH-1",
        Field::ProofLevel,
        json!("owner"),
        json!("agent"),
    )
    .unwrap();

    let (over, _) = asked(&b, event);
    assert_eq!(
        level_asked(&over),
        [[Some("agent"), Some("owner"), Some("owner")]]
    );
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(pair(&b, &id), by_the_owner());
    let back = undo(&b, undone.events[0]).unwrap();
    assert_eq!(pair(&b, "OTH-1"), (false, Some("agent".into())));
    undo(&b, back.events[0]).unwrap();
    only_the_owner_passes(&b, &id);
}

/// The label itself was in the trash, and meanwhile the owner said that an agent is enough. It
/// comes back with its level: by an undo, which asks, or by hand.
#[test]
fn the_owners_label_comes_out_of_the_trash_with_its_level() {
    for by_undo in [true, false] {
        let b = Bench::quick();
        let ids = ["One", "In the trash"].map(|title| b.issue(title));
        for id in &ids {
            look(&b, id, true);
        }
        // Here an agent was enough although the label was on. That stays.
        let chosen = b.issue("Chosen");
        look(&b, &chosen, true);
        set(
            &b,
            &chosen,
            Field::ProofLevel,
            json!("owner"),
            json!("agent"),
        )
        .unwrap();
        let label = look_of(&b, "TST");
        trash(&b, TrashKind::Label, label);
        let gone = newest_event(&b);
        for id in &ids {
            set(&b, id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
        }
        trash(&b, TrashKind::Issue, &ids[1]);
        let before = all_there_is(&b);

        let mut event = if by_undo {
            let (over, _) = asked(&b, gone);
            assert_eq!(
                level_asked(&over),
                [[Some("agent"), Some("owner"), Some("owner")]; 2]
            );
            undo_anyway(&b, gone).unwrap().events[0]
        } else {
            put_back(&b, TrashKind::Label, label);
            let lines = b.store.history(None, None, 10).unwrap();
            lines.iter().find(|line| line.can_undo).unwrap().event
        };
        let after = all_there_is(&b);
        assert_eq!(pair(&b, &ids[0]), by_the_owner());
        assert_eq!(pair(&b, &chosen), (true, Some("agent".into())));
        // There and back, and nobody is asked.
        for expected in [&before, &after] {
            event = undo(&b, event).unwrap().events[0];
            assert_eq!(difference(expected, &all_there_is(&b)), [""; 0]);
        }
        put_back(&b, TrashKind::Issue, &ids[1]);
        assert_eq!(pair(&b, &ids[1]), by_the_owner());
        only_the_owner_passes(&b, &ids[0]);
    }
}

#[test]
fn taking_back_a_label_return_asks_about_the_owners_level_chosen_again() {
    for by_undo in [false, true] {
        let b = Bench::quick();
        let id = b.issue("One");
        look(&b, &id, true);
        let label = look_of(&b, "TST");
        trash(&b, TrashKind::Label, label);
        let gone = newest_event(&b);
        set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
        let back = if by_undo {
            undo_anyway(&b, gone).unwrap().events[0]
        } else {
            put_back(&b, TrashKind::Label, label);
            newest_event(&b)
        };
        set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
        set(&b, &id, Field::ProofLevel, json!("agent"), json!("owner")).unwrap();
        if by_undo {
            trash(&b, TrashKind::Issue, &id);
        }
        let (over, _) = asked(&b, back);
        assert_eq!(
            level_asked(&over),
            [[Some("owner"), Some("agent"), Some("owner")]]
        );
        assert_eq!(over[0].what, id);
        assert!(over[0].at.is_some());
        let undone = undo_anyway(&b, back).unwrap();
        assert_eq!(undone.over, over);
        if by_undo {
            put_back(&b, TrashKind::Issue, &id);
        }
        assert_eq!(pair(&b, &id), (false, Some("agent".into())));
    }
}

#[test]
fn a_label_return_keeps_the_choice_from_before_the_trash_after_an_undo() {
    for by_undo in [false, true] {
        let b = Bench::quick();
        let id = b.issue("One");
        look(&b, &id, true);
        set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
        let label = look_of(&b, "TST");
        trash(&b, TrashKind::Label, label);
        let gone = newest_event(&b);
        let change = set(&b, &id, Field::ProofLevel, json!("agent"), json!("checks")).unwrap();
        let back = undo(&b, change[0]).unwrap().events[0];
        if by_undo {
            let again = undo(&b, back).unwrap().events[0];
            let (over, _) = asked(&b, gone);
            assert_eq!(
                level_asked(&over),
                [[Some("checks"), Some("owner"), Some("owner")]]
            );
            undo(&b, again).unwrap();
            undo(&b, gone).unwrap();
        } else {
            put_back(&b, TrashKind::Label, label);
        }
        assert_eq!(pair(&b, &id), (true, Some("agent".into())));
    }
}

#[test]
fn taking_back_a_label_return_after_taking_back_the_later_choice_needs_no_question() {
    let b = Bench::quick();
    let id = b.issue("One");
    look(&b, &id, true);
    let label = look_of(&b, "TST");
    trash(&b, TrashKind::Label, label);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    put_back(&b, TrashKind::Label, label);
    let back = newest_event(&b);
    let change = set(&b, &id, Field::ProofLevel, json!("owner"), json!("checks")).unwrap();
    undo(&b, change[0]).unwrap();
    let gone = undo(&b, back).unwrap().events[0];
    assert_eq!(pair(&b, &id), (false, Some("agent".into())));
    // Bringing the label back again would leave this choice alone.
    set(&b, &id, Field::ProofLevel, json!("agent"), json!("owner")).unwrap();
    undo(&b, gone).unwrap();
    assert_eq!(pair(&b, &id), by_the_owner());
}

/// Looking up later choices must not read the whole history for each issue.
#[test]
fn bringing_back_a_label_looks_up_each_issues_own_history() {
    let b = Bench::quick();
    b.fill(5);
    let label = NewLabel {
        team: Some("TST".into()),
        group: None,
        name: LOOK.into(),
        color: None,
    };
    let label = b.store.add_label_to_team(&owner_ctx(), label).unwrap();
    seed(
        &b,
        "worn",
        &format!(
            "INSERT INTO issue_labels(issue_id, label_id) SELECT id, {label} FROM issues WHERE id <= 5;
             UPDATE issues SET proof_level = 'agent' WHERE id <= 5"
        ),
    );
    trash(&b, TrashKind::Label, label);
    let heard = common::listen_to_writing(&b);
    put_back(&b, TrashKind::Label, label);
    assert_eq!(pair(&b, "TST-5"), (true, Some("agent".into())));
    let asked = heard.lock().unwrap();
    let sql = asked
        .iter()
        .find(|sql| sql.contains("FROM events") && sql.contains("own_look"))
        .unwrap();
    let plan = common::plan(&b, sql, Some(1)).join("\n");
    assert!(
        plan.contains("events_by_issue (issue_id=? AND rowid>? AND rowid<?)"),
        "{plan}"
    );
}

/// The other team's label was hidden when the move went back. It shows by the time
/// that undo goes back, so the level chosen without it can't come back with it.
#[test]
fn the_owners_label_is_out_of_the_trash_before_the_move_goes_there_again() {
    let b = two_teams();
    let id = b.issue("One");
    look(&b, &id, true);
    let event = moved(&b, &id);
    let label = look_of(&b, "OTH");
    trash(&b, TrashKind::Label, label);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    let home = undo_anyway(&b, event).unwrap().events[0];
    put_back(&b, TrashKind::Label, label);
    let there = undo(&b, home).unwrap().events[0];
    assert_eq!(pair(&b, "OTH-1"), by_the_owner());
    undo(&b, there).unwrap();
    only_the_owner_passes(&b, &id);
}

#[test]
fn the_owners_label_out_of_the_trash_after_a_level_was_taken_back() {
    let b = Bench::quick();
    let id = b.issue("One");
    let level = set(&b, &id, Field::ProofLevel, json!(null), json!("owner")).unwrap();
    look(&b, &id, true);
    let label = look_of(&b, "TST");
    trash(&b, TrashKind::Label, label);
    undo(&b, level[0]).unwrap();
    assert_eq!(pair(&b, &id), (false, None));
    put_back(&b, TrashKind::Label, label);
    only_the_owner_passes(&b, &id);
}

/// The undo took off the hidden label and changed the level on a separate
/// line. Taking that undo back puts the label on where it can be seen.
#[test]
fn taking_back_a_hidden_label_removal_after_the_label_returns() {
    let b = Bench::quick();
    let id = b.issue("One");
    let on = look(&b, &id, true);
    trash(&b, TrashKind::Label, look_of(&b, "TST"));
    let gone = newest_event(&b);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    let off = undo_anyway(&b, on).unwrap().events[0];
    assert_eq!(pair(&b, &id), (false, None));
    undo(&b, gone).unwrap();
    undo(&b, off).unwrap();
    only_the_owner_passes(&b, &id);
}

#[test]
fn a_level_chosen_after_taking_a_label_off_in_the_same_step() {
    for hidden in [false, true] {
        let b = Bench::quick();
        let id = b.issue("One");
        look(&b, &id, true);
        let label = look_of(&b, "TST");
        if hidden {
            trash(&b, TrashKind::Label, label);
            set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
        }
        let what = What::Issue(id.clone());
        let off = edit(
            what.clone(),
            Field::Labels,
            json!(null),
            remove(json!([label])),
        );
        let from = if hidden { "agent" } else { "owner" };
        let choice = edit(what, Field::ProofLevel, json!(from), json!("checks"));
        let (events, lines) = left(&b, || b.store.edit(&owner_ctx(), &[off, choice]).unwrap());
        assert_eq!(kinds(&lines), ["issue.label", "issue.proof_level"]);
        assert_eq!(pair(&b, &id), (false, Some("checks".into())));
        if hidden {
            put_back(&b, TrashKind::Label, label);
        }
        let back = undo(&b, events[0]).unwrap();
        assert_eq!(pair(&b, &id), by_the_owner(), "hidden: {hidden}");
        undo(&b, back.events[0]).unwrap();
        assert_eq!(pair(&b, &id), (false, Some("checks".into())));
    }
}

#[test]
fn undo_asks_once_about_a_choice_after_a_step_that_changed_the_level_twice() {
    let b = Bench::quick();
    let id = b.issue("One");
    let what = What::Issue(id.clone());
    let on = edit(what.clone(), Field::Labels, json!(null), add(json!([LOOK])));
    let choice = edit(what, Field::ProofLevel, json!(null), json!("checks"));
    let events = b.store.edit(&owner_ctx(), &[on, choice]).unwrap();
    assert_eq!(pair(&b, &id), (true, Some("checks".into())));
    set(&b, &id, Field::ProofLevel, json!("checks"), json!("agent")).unwrap();
    let last = *events.last().unwrap();
    let (over, _) = asked(&b, last);
    assert_eq!(level_asked(&over), [[Some("agent"), None, Some("owner")]]);
    let back = undo_anyway(&b, last).unwrap();
    assert_eq!(pair(&b, &id), (false, None));
    undo(&b, back.events[0]).unwrap();
    assert_eq!(pair(&b, &id), (true, Some("agent".into())));
}

#[test]
fn taking_back_a_hidden_label_removal_restores_a_choice_from_before_the_trash() {
    let b = Bench::quick();
    let id = b.issue("One");
    let on = look(&b, &id, true);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    trash(&b, TrashKind::Label, look_of(&b, "TST"));
    let gone = newest_event(&b);
    let off = undo_anyway(&b, on).unwrap().events[0];
    undo(&b, gone).unwrap();
    undo(&b, off).unwrap();
    assert_eq!(pair(&b, &id), (true, Some("agent".into())));
}

#[test]
fn the_question_names_the_level_that_will_come_back_with_the_label() {
    let b = Bench::quick();
    let id = b.issue("One");
    let on = look(&b, &id, true);
    let label = look_of(&b, "TST");
    trash(&b, TrashKind::Label, label);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    let off = undo_anyway(&b, on).unwrap().events[0];
    put_back(&b, TrashKind::Label, label);
    set(&b, &id, Field::ProofLevel, json!(null), json!("checks")).unwrap();
    let (over, _) = asked(&b, off);
    assert_eq!(
        level_asked(&over),
        [[Some("checks"), Some("owner"), Some("owner")]]
    );
    undo_anyway(&b, off).unwrap();
    only_the_owner_passes(&b, &id);
}

#[test]
fn taking_back_a_label_addition_asks_about_the_level_chosen_again() {
    let b = Bench::quick();
    let id = b.issue("One");
    let on = look(&b, &id, true);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    set(&b, &id, Field::ProofLevel, json!("agent"), json!("owner")).unwrap();
    let (over, _) = asked(&b, on);
    assert_eq!(level_asked(&over), [[Some("owner"), None, Some("owner")]]);
    undo_anyway(&b, on).unwrap();
    assert_eq!(pair(&b, &id), (false, None));
}

/// The first choice was made beside the label. A later one made without
/// it can't take that choice's place when the label comes back.
#[test]
fn a_choice_after_the_label_left_isnt_the_one_made_beside_it() {
    for (by_move, by_hand) in [(true, true), (false, true), (false, false)] {
        let b = two_teams();
        let id = b.issue("One");
        look(&b, &id, true);
        set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
        let off = if by_move {
            let event = moved(&b, &id);
            trash(&b, TrashKind::Label, look_of(&b, "OTH"));
            event
        } else {
            look(&b, &id, false)
        };
        let now = if by_hand {
            set(&b, &id, Field::ProofLevel, json!("agent"), json!("checks")).unwrap();
            Some("checks")
        } else {
            look(&b, &id, true);
            look(&b, &id, false);
            None
        };
        let (over, _) = asked(&b, off);
        assert_eq!(level_asked(&over), [[now, Some("owner"), Some("owner")]]);
        undo_anyway(&b, off).unwrap();
        only_the_owner_passes(&b, &id);
    }
}

/// The label left the issue while hidden. It comes out of the trash first and
/// only shows on the issue again when the move or the removal goes back.
fn taken_off_in_the_trash(by_move: bool) {
    let b = two_teams();
    let id = b.issue("One");
    look(&b, &id, true);
    let label = look_of(&b, "TST");
    trash(&b, TrashKind::Label, label);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    let off = if by_move {
        moved(&b, &id)
    } else {
        set(&b, &id, Field::Labels, json!(null), remove(json!([label]))).unwrap()[0]
    };
    put_back(&b, TrashKind::Label, label);
    let back = undo_anyway(&b, off).unwrap();
    assert_eq!(level_asked(&back.over).len(), 1);
    assert_eq!(pair(&b, &id), by_the_owner());
    undo(&b, back.events[0]).unwrap();
    assert_eq!(pair(&b, &id), (false, Some("agent".into())));
}

#[test]
fn a_label_taken_off_in_the_trash_by_a_move_comes_back_with_its_level() {
    taken_off_in_the_trash(true);
}

#[test]
fn a_label_taken_off_in_the_trash_by_number_comes_back_with_its_level() {
    taken_off_in_the_trash(false);
}

/// Another level that was chosen while the label was in the trash wasn't chosen beside it.
#[test]
fn an_older_level_doesnt_come_back_under_a_label_that_was_in_the_trash_then() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    look(&b, &id, true);
    let label = look_of(&b, "TST");
    trash(&b, TrashKind::Label, label);
    let events = set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    let undone = undo(&b, events[0]).unwrap().events[0];
    // There and back as long as it is in the trash.
    let again = undo(&b, undone).unwrap().events[0];
    assert_eq!(pair(&b, &id), (false, Some("agent".into())));
    let undone = undo(&b, again).unwrap().events[0];
    put_back(&b, TrashKind::Label, label);
    assert_eq!(undo(&b, undone).unwrap().events, [0_i64; 0]);
    only_the_owner_passes(&b, &id);
}

/// Then something is another than before, and the answer says why.
#[test]
fn a_level_that_stays_for_the_owners_label_is_spoken_of() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let says = "The level of proof of TST-1 stays, because the label \"I want to see it\" is on.";
    let level = set(&b, &id, Field::ProofLevel, json!(null), json!("owner")).unwrap();
    look(&b, &id, true);
    let undone = undo(&b, level[0]).unwrap();
    assert_eq!((undone.message.as_str(), undone.events), (says, vec![]));

    // Beside something else that does go back.
    let id = b.issue("Another issue");
    let both = Edit {
        what: What::Issue(id.clone()),
        changes: vec![
            change(Field::Title, json!("Another issue"), json!("New")),
            change(Field::ProofLevel, json!(null), json!("owner")),
        ],
    };
    let both = b.store.edit(&owner_ctx(), &[both]).unwrap();
    look(&b, &id, true);
    let undone = undo(&b, both[0]).unwrap();
    let says = format!(
        "Undid the change to the title of TST-2. {}",
        says.replace("TST-1", "TST-2")
    );
    assert_eq!(undone.message, says);
    assert_eq!(pair(&b, &id), by_the_owner());

    // Where nothing was left to take back, it says that.
    let title = set(&b, &id, Field::Title, json!("Another issue"), json!("New")).unwrap();
    set(&b, &id, Field::Title, json!("New"), json!("Another issue")).unwrap();
    let undone = undo(&b, title[0]).unwrap();
    assert_eq!(
        undone.message,
        "The previous value is already in place. Nothing changed."
    );
}

/// It looks as if the level stays while the first part of the step goes back. The move after that
/// takes the label along and the level with it.
#[test]
fn a_level_that_goes_with_a_later_part_of_the_step_isnt_said_to_stay() {
    let b = two_teams();
    b.store.add_team(&owner_ctx(), "THR", "Third").unwrap();
    let id = b.issue("An issue");
    look(&b, &id, true);
    let event = moved(&b, &id);
    look(&b, "OTH-1", false);
    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(pair(&b, &id), by_the_owner());
    b.store
        .move_to_team(&owner_ctx(), &[id], "THR", &BTreeMap::new())
        .unwrap();
    assert_eq!(pair(&b, "THR-1"), by_the_owner());

    let undone = undo_anyway(&b, undone.events[0]).unwrap();
    assert_eq!(pair(&b, "OTH-1"), (false, None));
    let says = undone.message;
    assert!(says.contains("The value was “owner”."), "{says}");
    assert!(!says.contains("stays"), "{says}");
}

/// A team can have this label and there can be one for every team too. An issue with both keeps
/// the level until the last of them is gone.
#[test]
fn of_two_labels_for_the_owners_look_the_last_one_takes_the_level() {
    let by_number = |b: &Bench, id: &str, label: i64, on: bool| {
        let what = json!([label]);
        let what = if on { add(what) } else { remove(what) };
        set(b, id, Field::Labels, json!(null), what).unwrap()[0]
    };
    let bench = || {
        let b = two_teams();
        let labels = [Some("TST"), None].map(|team| {
            let new = NewLabel {
                team: team.map(Into::into),
                group: None,
                name: LOOK.into(),
                color: None,
            };
            b.store.add_label_to_team(&owner_ctx(), new).unwrap()
        });
        let id = b.issue("An issue");
        let on = labels.map(|label| by_number(&b, &id, label, true));
        assert_eq!(pair(&b, &id), by_the_owner());
        (b, id, labels, on)
    };

    // By hand.
    let (b, id, [own, every], _) = bench();
    by_number(&b, &id, own, false);
    assert_eq!(pair(&b, &id), by_the_owner());
    let last = by_number(&b, &id, every, false);
    assert_eq!(pair(&b, &id), (false, None));
    undo(&b, last).unwrap();
    only_the_owner_passes(&b, &id);

    // By an undo of the first one.
    let (b, id, _, [first, second]) = bench();
    undo(&b, first).unwrap();
    assert_eq!(pair(&b, &id), by_the_owner());
    undo(&b, second).unwrap();
    assert_eq!(b.store.view_issue(&id).unwrap().labels, [""; 0]);

    // What was chosen with the team's label in sight still counts when
    // the other one comes back first, even after undoing a later choice.
    for (together, take_back) in [(true, false), (false, false), (false, true)] {
        let (b, id, [own, every], _) = bench();
        if together {
            by_number(&b, &id, own, false);
        }
        trash(&b, TrashKind::Label, every);
        let what = What::Issue(id.clone());
        let choice = edit(
            what.clone(),
            Field::ProofLevel,
            json!("owner"),
            json!("agent"),
        );
        if together {
            let on = edit(what, Field::Labels, json!(null), add(json!([own])));
            b.store.edit(&owner_ctx(), &[on, choice]).unwrap();
        } else {
            b.store.edit(&owner_ctx(), &[choice]).unwrap();
        }
        if take_back {
            let events = set(&b, &id, Field::ProofLevel, json!("agent"), json!("owner")).unwrap();
            undo(&b, events[0]).unwrap();
        }
        assert_eq!(pair(&b, &id), (true, Some("agent".into())));
        trash(&b, TrashKind::Label, own);
        put_back(&b, TrashKind::Label, every);
        assert_eq!(
            pair(&b, &id),
            (true, Some("agent".into())),
            "{together} {take_back}"
        );
    }

    // Taking back the addition restores a choice made while both were hidden.
    // The team's label still shows for the first part of that undo.
    let (b, id, [own, every], _) = bench();
    by_number(&b, &id, own, false);
    trash(&b, TrashKind::Label, every);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    let on = by_number(&b, &id, own, true);
    undo(&b, on).unwrap();
    assert_eq!(pair(&b, &id), (false, Some("agent".into())));
    put_back(&b, TrashKind::Label, every);
    assert_eq!(pair(&b, &id), by_the_owner());

    // Only one still shows. Taking it off takes the level, and the hidden
    // one brings it back when it shows again.
    let (b, id, [own, every], _) = bench();
    trash(&b, TrashKind::Label, every);
    by_number(&b, &id, own, false);
    assert_eq!(pair(&b, &id), (false, None));
    put_back(&b, TrashKind::Label, every);
    assert_eq!(pair(&b, &id), by_the_owner());

    // Around a move, which leaves one of them behind.
    let (b, id, _, _) = bench();
    let event = moved(&b, &id);
    assert_eq!(b.store.view_issue("OTH-1").unwrap().labels, [LOOK]);
    look(&b, "OTH-1", false);
    assert_eq!(pair(&b, "OTH-1"), (false, None));
    undo_anyway(&b, event).unwrap();
    assert_eq!(b.store.view_issue(&id).unwrap().labels.len(), 2);
    only_the_owner_passes(&b, &id);

    // Taking the move back again should give back the choice made beside
    // the visible label, even if the other one is out of the trash by then.
    let (b, id, [own, every], _) = bench();
    look(&b, &id, false);
    set(&b, &id, Field::ProofLevel, json!(null), json!("agent")).unwrap();
    let event = moved(&b, &id);
    look(&b, &id, true);
    let home = undo_anyway(&b, event).unwrap().events[0];
    by_number(&b, &id, own, true);
    by_number(&b, &id, every, true);
    trash(&b, TrashKind::Label, every);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    assert_eq!(pair(&b, &id), (true, Some("agent".into())));
    let there = undo_anyway(&b, home).unwrap().events[0];
    put_back(&b, TrashKind::Label, every);
    undo(&b, there).unwrap();
    assert_eq!(pair(&b, &id), (true, Some("agent".into())));
}

/// An agent can still work on something in a team that it isn't in any more. A move there and
/// back leaves it that.
#[test]
fn a_claim_from_before_a_move_stays_when_the_move_goes_back() {
    let b = two_teams();
    let a = agent_in(&b, "agent-a", &["TST"]);
    let id = b.issue("An issue");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let what = What::Crew(a.id);
    change_it(&b, what, Field::Teams, json!(["TST"]), json!(["OTH"])).unwrap();
    let before = all_there_is(&b);
    let event = moved(&b, &id);
    let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
    assert_eq!((undone.over, undone.had), (vec![], vec![]));
    let mut now = all_there_is(&b);
    // A number is never given out twice.
    now["teams"] = before["teams"].clone();
    assert_eq!(difference(&before, &now), [""; 0]);
    assert!(row(&b, &id).claim.is_some());

    // One that began there ends, once the owner has seen it.
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let event = moved(&b, &id);
    b.store.claim(&a.ctx(), "OTH-1", false, &[]).unwrap();
    let (over, _) = asked(&b, event);
    assert!(over.iter().any(|one| one.called == "claim"), "{over:?}");
}

/// The issue above counts those below it that are finished. One can be finished in one team and
/// open in the other, as it was there.
#[test]
fn the_issue_above_is_told_of_a_move_that_goes_back() {
    let b = two_teams();
    let above = b.issue("Above");
    let mut new = new_issue("Below");
    new.parent = Some(above.clone());
    let id = create(&b, new);
    let event = moved(&b, &id);
    b.store.set_status(&owner_ctx(), "OTH-1", "done").unwrap();
    let mut event = undo_anyway(&b, event).unwrap().events[0];
    for finished in [1, 0] {
        let at = newest_event(&b);
        event = b.store.undo(&owner_ctx(), event, None).unwrap().events[0];
        assert_eq!(row(&b, &above).children, (finished, 1));
        let told = b.store.changes_since(at).unwrap();
        assert!(told.issues.contains(&above), "{told:?}");
    }
}

/// Then the question is about what else would change, and it says so.
#[test]
fn nothing_is_called_changed_that_nobody_has_changed() {
    let b = Bench::quick();
    let id = b.issue("With one of them");
    let [small, big] = ["Small", "Big"].map(|name| label_for(&b, None, name));
    let group = |from: &str, to: &str| {
        change_it(&b, What::Label(small), Field::Group, json!(from), json!(to)).unwrap()[0]
    };
    let event = group("Size", "Mood");
    let what = What::Issue(id.clone());
    change_it(
        &b,
        what,
        Field::Labels,
        json!(null),
        add(json!([small, big])),
    )
    .unwrap();
    let (over, words) = asked(&b, event);
    assert_eq!(over[0].by, None);
    assert_eq!(
        words,
        "Undoing this would affect other changes, so nothing was saved. 1 issue has multiple \
         labels in this group. Only the last label added would be kept. Review the \
         current value before deciding."
    );

    let undone = undo_anyway(&b, event).unwrap();
    assert_eq!(
        undone.message,
        "Undid the change to the group of the label \"Size › Small\". Where there was more \
         than one label of that group, only the one that was put on last is still on."
    );
    assert_eq!(row(&b, &id).labels, [big]);
    b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    assert_eq!(row(&b, &id).labels.len(), 2);

    // If somebody has changed it too, it says so.
    group("Mood", "Look");
    let (_, words) = asked(&b, event);
    assert!(
        words.starts_with("The group of the label \"Look › Small\" has changed since then, "),
        "{words}"
    );
}

/// Two labels came off. Meanwhile somebody has put both into one group, and that allows one.
#[test]
fn labels_that_cant_all_come_back_are_spoken_of() {
    let b = Bench::quick();
    let labels = ["One", "Two"].map(|name| {
        let new = NewLabel {
            team: None,
            group: None,
            name: name.into(),
            color: None,
        };
        b.store.add_label_to_team(&owner_ctx(), new).unwrap()
    });
    let project = b.store.add_project(&owner_ctx(), new_project("P")).unwrap();
    let id = b.issue("An issue");
    let (issue, project) = (What::Issue(id.clone()), What::Project(project));
    let events = [&issue, &project].map(|what| {
        let change =
            |to: Value| change_it(&b, what.clone(), Field::Labels, json!(null), to).unwrap()[0];
        change(add(json!(labels)));
        change(remove(json!(labels)))
    });
    for label in labels {
        let what = What::Label(label);
        change_it(&b, what, Field::Group, json!(null), json!("Size")).unwrap();
    }
    for event in events {
        let (over, words) = asked(&b, event);
        assert_eq!((over.len(), over[0].field), (1, Some(Field::Labels)));
        assert_eq!(
            (
                over[0].now.as_deref(),
                over[0].back.as_deref(),
                over[0].by.as_deref()
            ),
            (None, Some("Size › Two"), None)
        );
        assert_eq!(
            words,
            "Undoing this would affect other changes, so nothing was saved. By now some of \
             these labels are in a group that allows only one, so only the last of those would be \
             on. Review the current value before deciding."
        );
        let undone = undo_anyway(&b, event).unwrap();
        let words = undone.message.split_once(". ").unwrap().1;
        assert_eq!(
            words,
            "By now some of these labels are in a group that allows only one, so only the last of \
             those is on."
        );
        assert_eq!(undone.over, over);
    }
    assert_eq!(row(&b, &id).labels, [labels[1]]);
}

/// Whoever finished it again has done what this would do.
#[test]
fn an_issue_that_was_finished_again_since_is_not_asked_about() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    b.store.set_status(&owner_ctx(), &id, "done").unwrap();
    b.clock.advance(1000);
    let event = dragged(&b, &id, "todo");
    b.clock.advance(1000);
    b.store.set_status(&owner_ctx(), &id, "done").unwrap();
    let before = all_there_is(&b);
    let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
    assert_eq!((undone.over, undone.events), (vec![], vec![]));
    same(&before, &b, "it is finished since then");
}

/// A project stays with whoever led it, and a fact still says who checked it, also when they
/// are retired. So that can come back too.
#[test]
fn what_stays_with_somebody_who_is_retired_goes_back_to_them() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    b.agent("agent-b", "two");
    let project = b.store.add_project(&owner_ctx(), new_project("P")).unwrap();
    let learn = b.store.learn(&owner_ctx(), "rule", "Be kind.", None, None);
    let (project, fact) = (What::Project(project), What::Fact(learn.unwrap()));
    let fields = [
        (&project, Field::Lead),
        (&project, Field::Orchestrator),
        (&fact, Field::CheckedBy),
    ];
    let set = |(what, field): (&What, Field), from: Value, to: Value| {
        change_it(&b, what.clone(), field, from, to).unwrap()[0]
    };
    for one in fields {
        set(one, json!(null), json!("agent-a"));
    }
    trash(&b, TrashKind::Crew, a.id);
    let before = all_there_is(&b);
    for one in fields {
        let event = set(one, json!("agent-a"), json!("agent-b"));
        b.store.undo(&owner_ctx(), event, None).unwrap();
        same(&before, &b, &format!("{one:?}"));
        // Nobody can choose them anew.
        set(one, json!("agent-a"), json!(null));
        let e = change_it(&b, one.0.clone(), one.1, json!(null), json!("agent-a"));
        let words = "\"agent-a\" isn't in the crew any more. Choose somebody else.";
        assert_eq!(invalid(e), words);
        b.store.undo(&owner_ctx(), newest_event(&b), None).unwrap();
        same(&before, &b, &format!("{one:?}"));
    }
}

// ---- What a yes is a yes to ----

/// What the owner is asked about before something is taken back, and the mark that a yes to it
/// has to bring back.
fn question(b: &Bench, event: i64, yes: Option<&str>) -> (Vec<ChangedSince>, String) {
    match nothing_changes(b, &owner_ctx(), |ctx| b.store.undo(ctx, event, yes)) {
        CoreError::ChangedSince { changed, shown } => (changed, shown),
        other => panic!("{other}"),
    }
}

/// Between the question and the yes others go on. Whatever is there by then that wasn't in the
/// question, nothing happens to it before the owner has seen it.
#[test]
fn a_yes_is_a_yes_only_to_what_was_shown() {
    // Something to take back, what is asked about it, and what somebody does before the yes.
    type Since<'a> = Box<dyn Fn(&Bench) + 'a>;
    type Way<'a> = &'a dyn Fn(&Bench) -> (i64, Since<'a>);
    let has = |b: &Bench, a: &Agent, id: &str| {
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
    };
    let another_has_it = |b: &Bench, id: String| -> Since<'static> {
        let [c, d] = ["agent-c", "agent-d"].map(|name| b.agent(name, "one"));
        has(b, &c, &id);
        Box::new(move |b| {
            b.store.unclaim(&c.ctx(), &id, None).unwrap();
            b.store.claim(&d.ctx(), &id, false, &[]).unwrap();
        })
    };
    let ways: [(&str, Way, &str); 6] = [
        (
            "an issue that would go there again",
            &|b| {
                let id = b.issue("One");
                trash(b, TrashKind::Issue, &id);
                put_back(b, TrashKind::Issue, &id);
                (newest_event(b), another_has_it(b, id))
            },
            "agent-d works on TST-1 by now, and that would end.",
        ),
        (
            "a drag",
            &|b| {
                let id = b.issue("One");
                (dragged(b, &id, "progress"), another_has_it(b, id))
            },
            "agent-d works on TST-1 by now, and that would end.",
        ),
        (
            "a project",
            &|b| {
                let project = b
                    .store
                    .add_project(&owner_ctx(), new_project("Win"))
                    .unwrap();
                trash(b, TrashKind::Project, project);
                put_back(b, TrashKind::Project, project);
                let back = newest_event(b);
                let file = move |b: &Bench, title: &str| {
                    let mut new = new_issue(title);
                    new.project = Some(project);
                    create(b, new);
                };
                file(b, "One");
                (back, Box::new(move |b| file(b, "Two")))
            },
            "The project \"Win\" has 2 more things by now, and they would go with it: TST-1, TST-2.",
        ),
        (
            "somebody who came back",
            &|b| {
                let (a, ids) = (
                    b.agent("agent-a", "one"),
                    ["One", "Two"].map(|one| b.issue(one)),
                );
                trash(b, TrashKind::Crew, a.id);
                put_back(b, TrashKind::Crew, a.id);
                let back = newest_event(b);
                let gives = |b: &Bench, id: &str| {
                    set(b, id, Field::Owners, json!(null), add(json!(["agent-a"]))).unwrap();
                };
                gives(b, &ids[0]);
                (back, Box::new(move |b| gives(b, &ids[1])))
            },
            "agent-a owns TST-2 by now, and that would end.",
        ),
        (
            "a priority",
            &|b| {
                let id = b.issue("One");
                let to = |b: &Bench, id: &str, [from, to]: [i64; 2]| {
                    set(b, id, Field::Priority, json!(from), json!(to)).unwrap()[0]
                };
                let event = to(b, &id, [0, 1]);
                to(b, &id, [1, 2]);
                (
                    event,
                    Box::new(move |b| assert!(to(b, &id, [2, 3]) > event)),
                )
            },
            "The priority of TST-1 has changed since then",
        ),
        (
            // Only the beginning of it is shown, and that is the same.
            "the end of a long text",
            &|b| {
                let id = b.issue("One");
                let long = |end: &str| json!(format!("{} {end}", "word ".repeat(80)));
                let event = set(b, &id, Field::Description, json!(""), long("one")).unwrap()[0];
                let to = move |b: &Bench, from: &str, to: &str| {
                    b.clock.advance(1);
                    let what = What::Issue(id.clone());
                    let one = edit(what, Field::Description, long(from), long(to));
                    b.store.edit(&owner_ctx(), &[one]).unwrap();
                };
                to(b, "one", "two");
                (event, Box::new(move |b| to(b, "two", "three")))
            },
            "The description of TST-1 has changed since then",
        ),
    ];
    for (way, begin, by_then) in ways {
        let b = Bench::quick();
        let (event, since) = begin(&b);
        let (first, mark) = question(&b, event, None);
        since(&b);
        // Nothing happens, and the new question has a mark of its own.
        let (second, other) = question(&b, event, Some(&mark));
        assert_ne!(mark, other, "{way}: {first:?}, then {second:?}");
        let refused = b.store.undo(&owner_ctx(), event, Some(&mark)).unwrap_err();
        assert!(refused.to_string().contains(by_then), "{way}: {refused}");
        let undone = b.store.undo(&owner_ctx(), event, Some(&other)).unwrap();
        assert_eq!(undone.over, second, "{way}");
    }
}

/// Time goes by, and something else happens. The question is the same, and so is its mark.
#[test]
fn a_yes_counts_as_long_as_the_question_is_the_same() {
    let b = Bench::quick();
    let (id, a) = (b.issue("One"), b.agent("agent-a", "one"));
    let event = dragged(&b, &id, "progress");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let (asked, mark) = question(&b, event, None);
    b.clock.advance(3 * 60_000);
    b.store
        .comment(&a.ctx(), &id, "Half of it is done.")
        .unwrap();
    b.issue("Two");
    assert_eq!(question(&b, event, None), (asked.clone(), mark.clone()));

    // A yes to nothing that was shown is no yes.
    for none in ["", "true", "yes", &mark[1..]] {
        assert_eq!(
            question(&b, event, Some(none)),
            (asked.clone(), mark.clone())
        );
    }
    let undone = b.store.undo(&owner_ctx(), event, Some(&mark)).unwrap();
    assert_eq!(undone.over, asked);

    // Somebody changed it once more and back again. That was at another time, and that is all.
    let to = |from: i64, to: i64| {
        b.clock.advance(1);
        set(&b, &id, Field::Priority, json!(from), json!(to)).unwrap()[0]
    };
    let event = to(0, 1);
    to(1, 2);
    let (asked, mark) = question(&b, event, None);
    to(2, 3);
    to(3, 2);
    let (again, same) = question(&b, event, None);
    assert_ne!(again[0].at, asked[0].at);
    assert_eq!((&again[0].now, same), (&asked[0].now, mark));

    // By now there is nothing left to ask about, so the yes does no harm.
    let event = dragged(&b, &id, "progress");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let (_, mark) = question(&b, event, None);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let undone = b.store.undo(&owner_ctx(), event, Some(&mark)).unwrap();
    assert_eq!(undone.over, []);
}

#[test]
fn the_time_an_issue_was_finished_is_not_part_of_the_question() {
    let b = Bench::quick();
    let id = b.issue("One");
    let event = dragged(&b, &id, "progress");
    dragged(&b, &id, "done");
    let (_, mark) = question(&b, event, None);
    b.clock.advance(1);
    dragged(&b, &id, "progress");
    dragged(&b, &id, "done");
    assert_eq!(question(&b, event, None).1, mark);
}

/// The question named a claim. That one is over when the yes comes, and the same agent has the
/// issue again: another claim, which began later and which nobody was asked about.
#[test]
fn a_yes_to_a_claim_is_no_yes_to_the_next_claim_of_the_same_agent() {
    let b = Bench::quick();
    let id = b.issue("One");
    let [c, d] = ["agent-c", "agent-d"].map(|name| b.agent(name, "one"));
    let has = |a: &Agent| b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    trash(&b, TrashKind::Issue, &id);
    put_back(&b, TrashKind::Issue, &id);
    let back = newest_event(&b);
    has(&c);
    let (first, mark) = question(&b, back, None);

    b.clock.advance(60_000);
    b.store.unclaim(&c.ctx(), &id, Some("Half.")).unwrap();
    has(&d);
    b.store.unclaim(&d.ctx(), &id, Some("More.")).unwrap();
    b.clock.advance(60_000);
    has(&c);

    // It reads as it did, word for word. Only when that claim began says that it is another.
    let (second, other) = question(&b, back, Some(&mark));
    let without_time = |list: &[ChangedSince]| {
        let mut list = list.to_vec();
        list[0].at = None;
        list
    };
    assert_eq!(without_time(&first), without_time(&second));
    assert_eq!(first[0].at.map(|at| at + 120_000), second[0].at);
    assert_ne!(mark, other);
    let undone = b.store.undo(&owner_ctx(), back, Some(&other)).unwrap();
    assert_eq!(undone.over, second);
}

/// Two calls can lead to the same question, word for word. A yes to one of them takes back
/// that one, and not the other. Which event of a call is named makes no difference.
#[test]
fn a_yes_is_a_yes_to_one_undo() {
    let b = Bench::quick();
    let (id, c) = (b.issue("One"), b.agent("agent-c", "one"));
    let first = dragged(&b, &id, "progress");
    dragged(&b, &id, "todo");
    let (from, to) = (row(&b, &id).status, status(&b, "TST", "progress"));
    let mut both = edit(
        What::Issue(id.clone()),
        Field::Status,
        json!(from),
        json!(to),
    );
    both.changes
        .push(change(Field::Title, json!("One"), json!("Another title")));
    let second = b.store.edit(&owner_ctx(), &[both]).unwrap();
    assert!(second.len() > 1, "{second:?}");
    b.store.claim(&c.ctx(), &id, false, &[]).unwrap();

    let (one, mark) = question(&b, first, None);
    let (two, other) = question(&b, second[0], None);
    assert_eq!(one, two);
    assert_ne!(mark, other);
    for event in &second {
        assert_eq!(
            question(&b, *event, Some(&mark)),
            (two.clone(), other.clone())
        );
    }
    assert_eq!(b.store.view_issue(&id).unwrap().title, "Another title");
    // Asked with one event of the call, and answered with another.
    let last = *second.last().unwrap();
    let undone = b.store.undo(&owner_ctx(), last, Some(&other)).unwrap();
    assert_eq!(undone.over, two);
    assert_eq!(b.store.view_issue(&id).unwrap().title, "One");
}

/// Where an issue stands is said in words that name its neighbour. If the neighbour goes
/// elsewhere, the words are others, and nobody has touched the issue. Nothing is lost when it
/// goes back from wherever it stands, so the yes still counts.
#[test]
fn a_yes_counts_wherever_the_issue_stands_by_then() {
    let b = Bench::quick();
    let ids = ["One", "Two", "Three", "Four", "Five"].map(|title| b.issue(title));
    let todo = status(&b, "TST", "todo");
    let below = |one: usize, other: usize| {
        let events = drag(&b, &ids[one], todo, Some(&ids[other])).unwrap();
        *events.last().unwrap()
    };
    let event = below(0, 2);
    below(0, 3);
    let (first, mark) = question(&b, event, None);
    assert_eq!(first[0].field, Some(Field::Order));
    assert_eq!(first[0].now.as_deref(), Some("below TST-4"));

    // The neighbour goes to another column.
    drag(&b, &ids[3], status(&b, "TST", "progress"), None).unwrap();
    let (second, same) = question(&b, event, None);
    assert_eq!(second[0].now.as_deref(), Some("below TST-5"));
    assert_eq!(mark, same);
    // And the issue itself is put elsewhere in its column.
    drag(&b, &ids[0], todo, None).unwrap();
    let (third, same) = question(&b, event, None);
    assert_eq!(third[0].now.as_deref(), Some("at the top"));
    assert_eq!(mark, same);

    // Where it would go is asked about again.
    assert_eq!(third[0].back.as_deref(), Some("below TST-2"));
    drag(&b, &ids[1], status(&b, "TST", "progress"), None).unwrap();
    let (fourth, other) = question(&b, event, Some(&mark));
    assert_ne!(third[0].back, fourth[0].back);
    assert_ne!(mark, other);
    let undone = b.store.undo(&owner_ctx(), event, Some(&other)).unwrap();
    assert_eq!(undone.over, fourth);
}
