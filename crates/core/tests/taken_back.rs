//! Taking back what was changed: one event after the other, the last one first, and made
//! only from what the history says. Undo stands on this.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::edits::{
    Event, add, all_there_is, change, change_it, difference, edit, events_after, kinds, left,
    remove, set, status, take_back,
};
use common::{EDITS, LABELS, Step, World, an_edit, create, new_issue, newest_event, step};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Edit, Field, NewLabel, What};
use proptest::prelude::*;
use serde_json::json;

fn issue(id: &str) -> What {
    What::Issue(id.into())
}

/// Does something, takes it back, and does it again by taking that back. Each time all is
/// as it was.
fn there_and_back(b: &Bench, change: impl FnOnce()) -> Vec<Event> {
    let before = all_there_is(b);
    let ((), events) = left(b, change);
    let after = all_there_is(b);
    assert_ne!(difference(&before, &after), [""; 0], "{:?}", kinds(&events));
    let ((), undone) = left(b, || take_back(b, &events).unwrap());
    assert_eq!(difference(&before, &all_there_is(b)), [""; 0]);
    let ((), redone) = left(b, || take_back(b, &undone).unwrap());
    assert_eq!(difference(&after, &all_there_is(b)), [""; 0]);
    take_back(b, &redone).unwrap();
    assert_eq!(difference(&before, &all_there_is(b)), [""; 0]);
    events
}

/// Out of "Needs a check" by hand means that somebody looked and said no, and then an
/// agent has to look next time. Taking a drag back says nothing of the kind.
#[test]
fn a_card_that_went_to_needs_a_check_by_mistake_keeps_its_level() {
    let b = Bench::quick();
    let mut new = new_issue("A chore");
    new.kind = Some("chore".into());
    let id = create(&b, new);
    assert_eq!(b.store.view_issue(&id).unwrap().proof_level, "checks");
    let to = status(&b, "TST", "needs_check");
    there_and_back(&b, || {
        b.store.place(&owner_ctx(), &id, to, None).unwrap();
    });

    // By hand it does mean that. Both of its events go back then.
    b.store.place(&owner_ctx(), &id, to, None).unwrap();
    let todo = status(&b, "TST", "todo");
    let events = there_and_back(&b, || {
        b.store.place(&owner_ctx(), &id, todo, None).unwrap();
    });
    assert_eq!(kinds(&events), ["issue.proof_level", "issue.status"]);
}

/// There is a limit for what can be asked for at once, and none for taking it back.
#[test]
fn a_big_change_goes_back_as_one() {
    let b = Bench::quick();
    let ids: Vec<String> = (0..501).map(|n| b.issue(&format!("Issue {n}"))).collect();
    let (todo, backlog) = (status(&b, "TST", "todo"), status(&b, "TST", "backlog"));
    let to = |id: &String| edit(issue(id), Field::Status, json!(todo), json!(backlog));
    let edits: Vec<Edit> = ids.iter().map(to).collect();
    let before = all_there_is(&b);
    // Each has a status and a place, so there are 1,002 changes in it.
    let (_, events) = left(&b, || b.store.edit(&owner_ctx(), &edits).unwrap());
    take_back(&b, &events).unwrap();
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
}

/// What one of a request's events found is what the one before it left.
#[test]
fn what_follows_from_each_other_goes_back_in_turn() {
    let b = Bench::quick();
    let statuses = common::edits::basics(&b).teams[0].statuses.clone();
    let moved = |at: usize, from: u32, to: u32| {
        let what = What::Status(statuses[at].id);
        edit(what, Field::Position, json!(from), json!(to))
    };
    let both = [moved(1, 1, 3), moved(2, 2, 5)];
    there_and_back(&b, || {
        b.store.edit(&owner_ctx(), &both).unwrap();
    });

    // The same field twice: the first time because of the status, then because it was
    // asked for.
    let mut new = new_issue("A chore");
    new.kind = Some("chore".into());
    let id = create(&b, new);
    let (todo, check) = (status(&b, "TST", "todo"), status(&b, "TST", "needs_check"));
    set(&b, &id, Field::Status, json!(todo), json!(check)).unwrap();
    let both = [Edit {
        what: issue(&id),
        changes: vec![
            change(Field::Status, json!(check), json!(todo)),
            change(Field::ProofLevel, json!(null), json!("owner")),
        ],
    }];
    let events = there_and_back(&b, || {
        b.store.edit(&owner_ctx(), &both).unwrap();
    });
    let levels = kinds(&events);
    let levels = levels.iter().filter(|kind| **kind == "issue.proof_level");
    assert_eq!(levels.count(), 2);

    // Labels, their names and their groups, all in one.
    let label = |group: Option<&str>, name: &str| {
        let new = NewLabel {
            team: Some("TST".into()),
            group: group.map(Into::into),
            name: name.into(),
            color: None,
        };
        b.store.add_label_to_team(&owner_ctx(), new).unwrap()
    };
    let (big, small, red) = (
        label(Some("Size"), "Big"),
        label(Some("Size"), "Small"),
        label(None, "Red"),
    );
    for worn in [big, red] {
        set(&b, &id, Field::Labels, json!(null), add(json!([worn]))).unwrap();
    }
    let seen = json!({ "pick_one": false, "issues": 1, "projects": 0 });
    let all = [
        edit(What::Label(big), Field::PickOne, json!(true), json!(false)),
        edit(issue(&id), Field::Labels, json!(null), add(json!([small]))),
        edit(What::Label(red), Field::Group, json!(null), json!("Size")),
        edit(What::Label(red), Field::Name, json!("Red"), json!("Huge")),
        edit(What::Label(small), Field::PickOne, seen, json!(true)),
    ];
    there_and_back(&b, || {
        b.store.edit(&owner_ctx(), &all).unwrap();
    });
}

/// The label for the owner's own look brings a level along and takes it away. If the level
/// was another one, or was there already, then it is that one that comes back.
#[test]
fn the_owners_look_leaves_the_level_that_was_there() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    let level = |from, to| set(&b, &id, Field::ProofLevel, json!(from), json!(to)).unwrap();
    let label = |what: serde_json::Value| {
        there_and_back(&b, || {
            set(&b, &id, Field::Labels, json!(null), what).unwrap();
        });
    };
    let seen = || json!(["I want to see it"]);
    label(remove(seen()));
    level(Some("owner"), Some("agent"));
    label(remove(seen()));

    set(&b, &id, Field::Labels, json!(null), remove(seen())).unwrap();
    label(add(seen()));
    level(Some("agent"), Some("owner"));
    label(add(seen()));
}

/// What says since when something is so comes back with the time it had.
#[test]
fn a_flag_that_comes_back_is_as_old_as_it_was() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let flag = |from: bool, to: bool| {
        set(&b, &id, Field::Flagged, json!(from), json!(to)).unwrap();
        // Later than this for all that follows.
        b.clock.advance(60_000);
    };
    there_and_back(&b, || flag(false, true));
    flag(false, true);
    there_and_back(&b, || flag(true, false));
}

/// A group is there as long as a label is in it. So the last one takes along what holds
/// for the group, and brings it back.
#[test]
fn the_last_label_of_a_group_brings_the_groups_setting_back() {
    let b = Bench::quick();
    let new = NewLabel {
        team: Some("TST".into()),
        group: Some("Where".into()),
        name: "Here".into(),
        color: None,
    };
    let here = b.store.add_label_to_team(&owner_ctx(), new).unwrap();
    let set = |field, from, to| change_it(&b, What::Label(here), field, from, to).unwrap();
    set(Field::PickOne, json!(true), json!(false));
    there_and_back(&b, || {
        set(Field::Group, json!("Where"), json!(null));
    });

    // The same for one that is for every team, beside a team's own group of that name.
    let new = NewLabel {
        team: None,
        group: Some("Size".into()),
        name: "Big".into(),
        color: None,
    };
    let big = b.store.add_label_to_team(&owner_ctx(), new).unwrap();
    let set = |field, from, to| change_it(&b, What::Label(big), field, from, to).unwrap();
    set(Field::PickOne, json!(true), json!(false));
    let new = NewLabel {
        team: Some("TST".into()),
        group: Some("Size".into()),
        name: "Small".into(),
        color: None,
    };
    let small = b.store.add_label_to_team(&owner_ctx(), new).unwrap();
    let team = |from: bool, to: bool| {
        let (from, to) = (json!(from), json!(to));
        change_it(&b, What::Label(small), Field::PickOne, from, to).unwrap();
    };
    team(false, true);
    there_and_back(&b, || {
        set(Field::Group, json!("Size"), json!(null));
    });
}

// ---- Anything at all ----

/// One request that can be taken back.
#[derive(Debug, Clone)]
enum Asked {
    /// Several edits at once, each as in `Step::Edit`.
    Edits(Vec<(usize, usize, usize)>),
    One(Step),
}

fn asked() -> impl Strategy<Value = Asked> {
    let issue = || 0..12_usize;
    prop_oneof![
        6 => prop::collection::vec((issue(), 0..EDITS, issue()), 1..5).prop_map(Asked::Edits),
        2 => (issue(), 0..18_usize, prop::option::of(issue()))
            .prop_map(|(at, status, after)| Asked::One(Step::Place(at, status, after))),
        1 => (issue(), 0..9_usize).prop_map(|(at, kind)| Asked::One(Step::Status(at, kind))),
        1 => (issue(), 0..6_usize).prop_map(|(at, label)| Asked::One(Step::Label(at, label))),
    ]
}

/// Asks for it, as somebody would who sees what is there. A refusal is fine too.
fn ask(world: &mut World, asked: &Asked) {
    let edits = match asked {
        Asked::One(step) => return world.take(step),
        Asked::Edits(edits) => edits,
    };
    let b = &world.b;
    let edits = edits
        .iter()
        .filter_map(|(at, what, to)| an_edit(b, &world.issue(*at), *what, *to, &world.issue(*to)));
    let mut edits: Vec<Edit> = edits.collect();
    let first = b.store.edit(&owner_ctx(), &edits);
    // Whoever hears how many would lose a label says yes to that.
    if let Err(CoreError::Changed { field, now, .. }) = first {
        let mut changes = edits.iter_mut().flat_map(|edit| &mut edit.changes);
        if let Some(change) = changes.find(|change| change.field == field) {
            change.from = now;
        }
        let _ = b.store.edit(&owner_ctx(), &edits);
    }
}

proptest! {
    #![proptest_config(ProptestConfig {
        // What fails is printed. No file is kept.
        failure_persistence: None,
        // Each try is a whole world.
        max_shrink_iters: 300,
        ..ProptestConfig::with_cases(32)
    })]

    /// Whatever came before: what the owner changed goes back as it was, and there again.
    #[test]
    fn whatever_was_changed_goes_back_as_it_was(
        steps in prop::collection::vec((prop::collection::vec(step(), 0..8), asked()), 1..8)
    ) {
        let mut world = World::new();
        // A label that is made on the way stays there, so both teams have them all.
        let mut theirs = new_issue("With every label");
        theirs.team = Some("OTH".into());
        let theirs = create(&world.b, theirs);
        for (label, id) in LABELS.iter().flat_map(|label| [(label, "TST-1"), (label, &theirs)]) {
            world.b.store.add_label(&owner_ctx(), id, label).unwrap();
        }
        for (before, asked) in &steps {
            for step in before {
                world.take(step);
            }
            let there = all_there_is(&world.b);
            let at = newest_event(&world.b);
            ask(&mut world, asked);
            let events = events_after(&world.b, at);
            let after = all_there_is(&world.b);
            let ((), undone) = left(&world.b, || take_back(&world.b, &events).unwrap());
            prop_assert_eq!(difference(&there, &all_there_is(&world.b)), [""; 0], "{:?}", events);
            take_back(&world.b, &undone).unwrap();
            prop_assert_eq!(difference(&after, &all_there_is(&world.b)), [""; 0], "{:?}", undone);
        }
    }
}
