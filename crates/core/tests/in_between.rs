//! Undo and the trash when more than one thing is on its way: several in one call, something
//! that is in the trash already, and what others do in between.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::slice;

use common::bin::{attach, empty, put_back, these, trash};
use common::edits::{
    add, agent_in, all_there_is, basics, change, column, difference, drag, invalid, kinds, left,
    new_project, nothing_changes, remove, row, set, status,
};
use common::{create, new_issue, newest_event};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    ChangedSince, CoreError, Ctx, Edit, Field, HadIt, NewLabel, SignOn, TrashId, TrashKind, What,
};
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

// ---- What somebody has begun since ----

/// What is asked before something is taken back.
fn asked(b: &Bench, event: i64) -> (Vec<ChangedSince>, String) {
    match nothing_changes(b, &owner_ctx(), |ctx| b.store.undo(ctx, event, false)) {
        error @ CoreError::ChangedSince(_) => {
            let words = error.to_string();
            let CoreError::ChangedSince(changed) = error else {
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
    let ways: [(&str, &dyn Fn(&Bench) -> Began); 5] = [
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
            let moved = b.store.move_to_team(&owner_ctx(), &[id.clone()], "OTH");
            let (event, there) = (newest_event(b), moved.unwrap().remove(0).to);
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
                "The claim of {now_called} has changed since then, so nothing was saved. {who} \
                 Look at what is there now, then decide."
            ),
            "{way}"
        );
        let has_it = |id: &str| b.store.view_issue(id).unwrap().claim;
        assert_eq!(has_it(&now_called).unwrap().crew, "agent-a", "{way}");

        let undone = b.store.undo(&owner_ctx(), event, true).unwrap();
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
    assert_eq!(
        words,
        "2 things have changed since then, so nothing was saved. TST-1 is stuck by now, and \
         wouldn't be any more. agent-a works on TST-1 by now, and that would end. Look at what \
         is there now, then decide."
    );
    let undone = b.store.undo(&owner_ctx(), event, true).unwrap();
    assert_eq!(
        undone.message,
        "TST-1 is back in Done. Nobody is working on it now: agent-a had it before. TST-1 was \
         stuck since then, and isn't any more. It was: The key is missing."
    );
    // It is there again, and it was there before that, so taking it away once more asks
    // nothing.
    let undone = b.store.undo(&owner_ctx(), undone.events[0], false).unwrap();
    assert_eq!(b.store.view_issue(&id).unwrap().stuck.as_deref(), Some(why));
    b.store.undo(&owner_ctx(), undone.events[0], false).unwrap();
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
    b.store.undo(&owner_ctx(), event, false).unwrap();
    assert!(is_stuck());
    b.store.undo(&owner_ctx(), mark, false).unwrap();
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
    let undone = b.store.undo(&owner_ctx(), event, true).unwrap();
    assert_eq!(
        undone.message,
        "Took back the change to the status of TST-1. TST-1 had another status since then, and \
         that was written over. It was: In review."
    );

    let event = *drag(&b, &one, todo, None).unwrap().last().unwrap();
    drag(&b, &one, todo, Some(&three)).unwrap();
    let (changed, _) = asked(&b, event);
    let said = |one: &ChangedSince| (one.now.clone().unwrap(), one.back.clone().unwrap());
    let all: Vec<_> = changed.iter().map(said).collect();
    assert_eq!(all, [("below TST-3".into(), "below TST-2".into())]);
    let undone = b.store.undo(&owner_ctx(), event, true).unwrap();
    assert!(
        undone.message.ends_with("It was: below TST-3."),
        "{}",
        undone.message
    );
    assert_eq!(column(&b, todo), [&*three, &*two, &*one]);
    // Below one in the trash is below nothing that anybody sees.
    let event = *drag(&b, &two, todo, None).unwrap().last().unwrap();
    drag(&b, &two, todo, Some(&three)).unwrap();
    trash(&b, TrashKind::Issue, &three);
    let (changed, _) = asked(&b, event);
    assert_eq!(changed[0].now.as_deref(), Some("at the top"));
}

// ---- Opened again ----

/// Whoever does something next has to be somebody who is there. While it was finished, the
/// issue still said whose it was, and it says so again if that is taken back.
#[test]
fn an_issue_that_is_opened_again_belongs_to_nobody_who_is_retired() {
    type Opens = dyn Fn(&Bench, &str, i64);
    let ways: [(&str, &Opens); 4] = [
        ("the drag is taken back", &|b, _, done| {
            b.store.undo(&owner_ctx(), done, false).unwrap();
        }),
        ("it is dragged", &|b, id, _| {
            dragged(b, id, "progress");
        }),
        ("it gets a status", &|b, id, _| {
            b.store.set_status(&owner_ctx(), id, "todo").unwrap();
        }),
        ("a move is taken back", &|b, id, _| {
            // It was open in its first team, and was finished in the other one.
            b.store
                .undo(&owner_ctx(), event_of_the_move(b, id), true)
                .unwrap();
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
            let moved = b.store.move_to_team(&owner_ctx(), &[id], "OTH");
            id = moved.unwrap().remove(0).to;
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
        let (undone, events) = left(&b, || b.store.undo(&owner_ctx(), step, true));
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
    let b = Bench::quick();
    let (a, id) = (b.agent("agent-a", "one"), b.issue("One"));
    set(&b, &id, Field::Owners, json!(null), add(json!(["agent-a"]))).unwrap();
    let off = remove(json!(["agent-a"]));
    let events = set(&b, &id, Field::Owners, json!(null), off).unwrap();
    trash(&b, TrashKind::Crew, a.id);
    let undo = |ctx: &Ctx| b.store.undo(ctx, events[0], true);
    let e = nothing_changes(&b, &owner_ctx(), undo);
    assert!(invalid::<()>(Err(e)).contains("agent-a"));
    dragged(&b, &id, "done");
    undo(&owner_ctx()).unwrap();
    assert_eq!(row(&b, &id).owners, ["agent-a"]);
}
