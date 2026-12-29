//! Taking back what was changed: one event after the other, the last one first, and made
//! only from what the history says. Undo stands on this.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::edits::{
    Event, add, all_there_is, basics, change, change_it, changed, column, difference, drag, edit,
    events_after, kinds, left, remove, row, set, status, take_back,
};
use common::{EDITS, LABELS, Step, World, an_edit, create, new_issue, newest_event, seed, step};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Edit, Field, NewLabel, What};
use proptest::prelude::*;
use serde_json::json;

fn issue(id: &str) -> What {
    What::Issue(id.into())
}

fn new_label(b: &Bench, team: Option<&str>, group: Option<&str>, name: &str) -> i64 {
    let label = NewLabel {
        team: team.map(Into::into),
        group: group.map(Into::into),
        name: name.into(),
        color: None,
    };
    b.store.add_label_to_team(&owner_ctx(), label).unwrap()
}

/// Lets the group of a label allow one of its labels at most, or several.
fn allows_one(b: &Bench, label: i64, from: bool, to: bool) {
    let (from, to) = (json!(from), json!(to));
    change_it(b, What::Label(label), Field::PickOne, from, to).unwrap();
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
        drag(&b, &id, to, None).unwrap();
    });

    // By hand it does mean that. Both of its events go back then.
    drag(&b, &id, to, None).unwrap();
    let todo = status(&b, "TST", "todo");
    let events = there_and_back(&b, || {
        drag(&b, &id, todo, None).unwrap();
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
    let mut all = [
        edit(What::Label(big), Field::PickOne, json!(true), json!(false)),
        edit(issue(&id), Field::Labels, json!(null), add(json!([small]))),
        edit(What::Label(red), Field::Group, json!(null), json!("Size")),
        edit(What::Label(red), Field::Name, json!("Red"), json!("Huge")),
        edit(
            What::Label(small),
            Field::PickOne,
            json!(false),
            json!(true),
        ),
    ];
    all[4].changes[0].from = changed(b.store.edit(&owner_ctx(), &all)).2;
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

    // Also if another team has a group of that name, written in another way.
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    seed(
        &b,
        "seed",
        "INSERT INTO labels(team_id, grp, pick_one, name)
         SELECT id, 'WHERE', 1, 'There' FROM teams WHERE prefix = 'OTH'",
    );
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

/// A team has its own setting for a group, beside the one of a label for every team. The
/// team's last label there takes it along and brings it back, whatever holds because of the
/// other one.
#[test]
fn a_teams_own_setting_comes_back_beside_the_one_for_every_team() {
    let b = Bench::quick();
    let new = |team, group, name| new_label(&b, team, Some(group), name);
    let set = |label, field, from, to| {
        change_it(&b, What::Label(label), field, from, to).unwrap();
    };
    let allows_one = |label, from, to| allows_one(&b, label, from, to);
    let all = new(None, "Kind", "For all");
    let ours = new(Some("TST"), "Kind", "Ours");
    new(Some("TST"), "Size", "Big");
    let leaves = || set(ours, Field::Group, json!("Kind"), json!("Size"));
    // Several for every team, and one at most in this one.
    allows_one(all, true, false);
    there_and_back(&b, leaves);
    // The other way round.
    allows_one(ours, true, false);
    allows_one(all, false, true);
    there_and_back(&b, leaves);

    // Somebody has given an issue both since. It would lose one, so that is asked about.
    let ((), events) = left(&b, leaves);
    let id = b.issue("An issue");
    for label in [all, ours] {
        change_it(
            &b,
            issue(&id),
            Field::Labels,
            json!(null),
            add(json!([label])),
        )
        .unwrap();
    }
    let refused = changed(take_back(&b, &events));
    let now = json!({ "group": "Size", "issues": 1, "projects": 0, "mark": refused.2["mark"] });
    assert_eq!((refused.1, refused.2), (Field::Group, now));
    let off = remove(json!([all]));
    change_it(&b, issue(&id), Field::Labels, json!(null), off).unwrap();
    take_back(&b, &events).unwrap();

    // What was set since for those that stayed isn't taken back with it.
    let stayed = new(Some("TST"), "Kind", "Stayed");
    allows_one(all, true, false);
    for (then, since) in [(true, false), (false, true)] {
        let ((), events) = left(&b, leaves);
        allows_one(stayed, then, since);
        take_back(&b, &events).unwrap();
        let labels = basics(&b).labels;
        let is = |id| labels.iter().find(|label| label.id == id).unwrap();
        assert_eq!(is(ours).group.as_deref(), Some("Kind"));
        assert_eq!((is(ours).pick_one, is(stayed).pick_one), (since, since));
    }
}

/// Who only writes a group in other capitals says nothing about how many it allows, whoever
/// else is in it. And the way back writes it as it was, not as the others write it.
#[test]
fn a_group_in_other_capitals_goes_back_as_it_was() {
    for (first, ours_allows_one, all_allows_one) in [
        ("kind", true, false),
        ("Kind", true, false),
        ("Kind", false, true),
    ] {
        let b = Bench::quick();
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        new_label(&b, Some("OTH"), Some("Kind"), "Theirs");
        let ours = new_label(&b, Some("TST"), Some(first), "Ours");
        let all = new_label(&b, None, Some("Kind"), "All");
        allows_one(&b, all, true, false);
        if !ours_allows_one {
            allows_one(&b, ours, true, false);
        }
        if all_allows_one {
            allows_one(&b, all, false, true);
        }
        let own = |b: &Bench| {
            let labels = all_there_is(b)["labels"].clone();
            let mut labels = labels.as_array().unwrap().iter();
            labels.find(|label| label["id"] == json!(ours)).unwrap()["pick_one"].clone()
        };
        let before = own(&b);
        assert_eq!(before, json!(i64::from(ours_allows_one)));
        let in_capitals = || {
            let to = json!("KIND");
            change_it(&b, What::Label(ours), Field::Group, json!(first), to).unwrap();
            assert_eq!(own(&b), before, "{first}");
        };
        if first == "kind" {
            there_and_back(&b, in_capitals);
        } else {
            // It is written as the others write it already.
            let there = all_there_is(&b);
            in_capitals();
            assert_eq!(difference(&there, &all_there_is(&b)), [""; 0]);
        }
    }
}

/// The labels of a group can differ in it: one that came into the group later took it from a
/// label for every team. So the event of the setting says which of them had it.
#[test]
fn the_setting_of_a_group_goes_back_to_the_labels_that_had_it() {
    for wears_two in [false, true] {
        let b = Bench::quick();
        let ours = ["A", "C"].map(|name| new_label(&b, Some("TST"), Some("Kind"), name));
        allows_one(&b, ours[0], true, false);
        let id = b.issue("An issue");
        let all = new_label(&b, None, Some("Kind"), "All");
        allows_one(&b, all, true, false);
        let later = new_label(&b, Some("TST"), None, "Later");
        if wears_two {
            let both = add(json!(ours));
            change_it(&b, issue(&id), Field::Labels, json!(null), both).unwrap();
        }
        let start = all_there_is(&b);
        let set = |label, field, from, to| change_it(&b, What::Label(label), field, from, to);
        let seen = if wears_two {
            changed(set(all, Field::PickOne, json!(false), json!(true))).2
        } else {
            json!(false)
        };
        let steps: [&dyn Fn() -> Result<Vec<i64>, CoreError>; 4] = [
            &|| set(all, Field::PickOne, seen.clone(), json!(true)),
            &|| set(later, Field::Group, json!(null), json!("Kind")),
            &|| set(all, Field::PickOne, json!(true), json!(false)),
            // The team is left with one at most because of the one that came later. The owner
            // lets it have several again, in one press.
            &|| set(ours[0], Field::PickOne, json!(true), json!(false)),
        ];
        let mut did: Vec<_> = steps
            .iter()
            .map(|step| (all_there_is(&b), left(&b, || step().unwrap()).1))
            .collect();
        while let Some((before, events)) = did.pop() {
            let after = all_there_is(&b);
            let ((), back) = left(&b, || take_back(&b, &events).unwrap());
            assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
            // There again and back.
            let ((), again) = left(&b, || take_back(&b, &back).unwrap());
            assert_eq!(difference(&after, &all_there_is(&b)), [""; 0]);
            take_back(&b, &again).unwrap();
        }
        assert_eq!(difference(&start, &all_there_is(&b)), [""; 0]);
    }
}

/// Nobody works on what is in the backlog. So the claim that somebody made since ends, as
/// if the card was dragged there.
#[test]
fn a_claim_that_no_longer_fits_ends_when_a_drag_goes_back() {
    let b = Bench::quick();
    let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
    drag(&b, &id, status(&b, "TST", "backlog"), None).unwrap();
    let progress = status(&b, "TST", "progress");
    let (_, dragged) = left(&b, || drag(&b, &id, progress, None).unwrap());
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    take_back(&b, &dragged).unwrap();
    let issue = b.store.view_issue(&id).unwrap();
    assert_eq!((&*issue.status_kind, issue.claim), ("backlog", None));
    let reason = issue.handoffs[0].reason.as_deref();
    assert_eq!(reason, Some("The owner moved it to \"Backlog\"."));
}

// ---- A column that was numbered anew ----

/// Six cards in "To do", and what they are called from the top down.
fn six_cards(b: &Bench) -> [String; 6] {
    let mut ids: Vec<String> = (0..6).map(|n| b.issue(&format!("Issue {n}"))).collect();
    ids.reverse();
    assert_eq!(column(b, status(b, "TST", "todo")), ids);
    ids.try_into().unwrap()
}

/// Two others are dragged to one spot by turns, until there is no number left between two
/// cards and the column is numbered anew.
fn number_anew(b: &Bench, below: &str, others: [&str; 2]) {
    let at = newest_event(b);
    let column = row(b, below).status;
    for id in others.iter().cycle().take(200) {
        drag(b, id, column, Some(below)).unwrap();
        if kinds(&events_after(b, at)).contains(&"board.renumber") {
            return;
        }
    }
    panic!("the column was not numbered anew");
}

/// The history has places as numbers, and after that they mean nothing any more. So a card
/// goes back below the one that it stood below.
#[test]
fn a_card_goes_back_to_its_place_after_the_column_was_numbered_anew() {
    let b = Bench::quick();
    let [top, x, above, away, inside, y] = six_cards(&b);
    let (todo, backlog) = (status(&b, "TST", "todo"), status(&b, "TST", "backlog"));
    let (_, in_column) = left(&b, || drag(&b, &inside, todo, Some(&top)).unwrap());
    let (_, to_backlog) = left(&b, || drag(&b, &away, backlog, None).unwrap());
    number_anew(&b, &top, [&x, &y]);

    let there = column(&b, todo);
    let ((), undone) = left(&b, || take_back(&b, &to_backlog).unwrap());
    let ((), and_undone) = left(&b, || take_back(&b, &in_column).unwrap());
    let now = column(&b, todo);
    let place = |id: &String| now.iter().position(|other| other == id).unwrap();
    let below = place(&above);
    assert_eq!((place(&away), place(&inside)), (below + 1, below + 2));
    assert_eq!(now.len(), 6);
    // And there again.
    take_back(&b, &and_undone).unwrap();
    take_back(&b, &undone).unwrap();
    assert_eq!(column(&b, todo), there);
}

/// The numbers of its own column still hold if another one was numbered anew. The card that
/// it stood below may be elsewhere by then, so that says less.
#[test]
fn a_card_goes_by_its_number_if_another_column_was_numbered_anew() {
    let b = Bench::quick();
    let [top, one, above, dragged, last, ..] = six_cards(&b);
    let (todo, backlog) = (status(&b, "TST", "todo"), status(&b, "TST", "backlog"));
    let others: Vec<String> = (0..3).map(|n| b.issue(&format!("Later {n}"))).collect();
    for id in &others {
        drag(&b, id, backlog, None).unwrap();
    }
    let (_, events) = left(&b, || drag(&b, &dragged, todo, Some(&top)).unwrap());
    // The last of them is on top.
    number_anew(&b, &others[2], [&others[0], &others[1]]);
    drag(&b, &above, todo, Some(&last)).unwrap();
    take_back(&b, &events).unwrap();
    assert_eq!(column(&b, todo)[..5], [top, one, dragged, last, above]);
}

/// Who came later is asked about, also then. What was taken back since is no reason.
#[test]
fn a_card_that_somebody_dragged_since_is_asked_about() {
    let b = Bench::quick();
    let [top, x, one, two, _, y] = six_cards(&b);
    let todo = status(&b, "TST", "todo");
    let (_, first) = left(&b, || drag(&b, &one, todo, Some(&two)).unwrap());
    let (_, second) = left(&b, || drag(&b, &one, todo, None).unwrap());
    // Not in this order: it isn't where the first one put it.
    let too_early = || {
        let there = all_there_is(&b);
        let refused = changed(take_back(&b, &first));
        assert_eq!((refused.0, refused.1), (one.clone(), Field::Order));
        assert_eq!(difference(&there, &all_there_is(&b)), [""; 0]);
    };
    too_early();
    number_anew(&b, &top, [&x, &y]);
    too_early();
    take_back(&b, &second).unwrap();
    take_back(&b, &first).unwrap();

    let (_, dragged) = left(&b, || drag(&b, &one, todo, None).unwrap());
    number_anew(&b, &top, [&x, &y]);
    drag(&b, &one, todo, Some(&y)).unwrap();
    assert_eq!(changed(take_back(&b, &dragged)).1, Field::Order);
}

/// A card that comes back from another team goes to the top. So it isn't where the drag
/// put it any more, also if the column was numbered anew since.
#[test]
fn a_card_that_was_in_another_team_since_is_asked_about() {
    for numbered_anew in [false, true] {
        let b = Bench::quick();
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        let [top, x, one, _, id, y] = six_cards(&b);
        let todo = status(&b, "TST", "todo");
        let (_, dragged) = left(&b, || drag(&b, &id, todo, Some(&one)).unwrap());
        if numbered_anew {
            number_anew(&b, &top, [&x, &y]);
        }
        for team in ["OTH", "TST"] {
            let ids = std::slice::from_ref(&id);
            b.store
                .move_to_team(&owner_ctx(), ids, team, &b.shown_all(ids))
                .unwrap();
        }
        assert_eq!(column(&b, todo)[0], id);
        let there = all_there_is(&b);
        let refused = changed(take_back(&b, &dragged));
        assert_eq!(
            (refused.0, refused.1),
            (id, Field::Order),
            "{numbered_anew}"
        );
        assert_eq!(difference(&there, &all_there_is(&b)), [""; 0]);
    }
}

/// Once a column is numbered anew, a card can get the same number at another place. That
/// isn't where it was then, so whoever put it there last is asked about.
#[test]
fn the_same_number_after_the_column_was_numbered_anew_is_another_place() {
    let b = Bench::quick();
    let [first, x, id, _, y, last] = six_cards(&b);
    let (todo, backlog) = (status(&b, "TST", "todo"), status(&b, "TST", "backlog"));
    let (_, to_the_bottom) = left(&b, || drag(&b, &id, todo, Some(&last)).unwrap());
    let there = row(&b, &id).order;
    number_anew(&b, &first, [&x, &y]);
    // The first one, and the one that came to stand between two numbers.
    for id in &column(&b, todo)[..2] {
        drag(&b, id, backlog, None).unwrap();
    }
    let (_, to_the_top) = left(&b, || drag(&b, &id, todo, None).unwrap());
    assert_eq!(row(&b, &id).order, there, "the same number by chance");

    let before = all_there_is(&b);
    let refused = changed(take_back(&b, &to_the_bottom));
    assert_eq!((refused.0, refused.1), (id.clone(), Field::Order));
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
    assert_eq!(column(&b, todo)[0], id);

    // In turn, both go back.
    take_back(&b, &to_the_top).unwrap();
    assert_eq!(column(&b, todo).last(), Some(&id));
    take_back(&b, &to_the_bottom).unwrap();
    assert_ne!(column(&b, todo).last(), Some(&id));
}

/// What was taken back is as if it never was. So a card that was brought back to its number
/// still stands there, whatever came between it and the card above since.
#[test]
fn a_card_that_was_brought_back_still_stands_there() {
    let b = Bench::quick();
    let [top, x, below, other, id, y] = six_cards(&b);
    let todo = status(&b, "TST", "todo");
    let (_, first) = left(&b, || drag(&b, &id, todo, Some(&below)).unwrap());
    let (_, second) = left(&b, || drag(&b, &id, todo, None).unwrap());
    take_back(&b, &second).unwrap();
    number_anew(&b, &top, [&x, &y]);
    drag(&b, &x, todo, Some(&below)).unwrap();
    take_back(&b, &first).unwrap();
    let now = column(&b, todo);
    let place = |id: &String| now.iter().position(|other| other == id).unwrap();
    assert_eq!(place(&id), place(&other) + 1);
}

/// If that card isn't in the column any more, it goes to the top, as whatever comes into a
/// column does.
#[test]
fn a_card_goes_to_the_top_if_the_one_above_it_is_gone() {
    let b = Bench::quick();
    let [top, x, above, away, _, y] = six_cards(&b);
    let (todo, backlog) = (status(&b, "TST", "todo"), status(&b, "TST", "backlog"));
    let (_, events) = left(&b, || drag(&b, &away, backlog, None).unwrap());
    drag(&b, &above, backlog, None).unwrap();
    number_anew(&b, &top, [&x, &y]);
    take_back(&b, &events).unwrap();
    assert_eq!(column(&b, todo)[..2], [away, top]);
}

/// A number from one column means nothing in another one, even if a card there happens to
/// have the same.
#[test]
fn a_place_goes_back_only_in_its_own_column() {
    let b = Bench::quick();
    let (one, two, three) = (b.issue("One"), b.issue("Two"), b.issue("Three"));
    let (todo, backlog) = (status(&b, "TST", "todo"), status(&b, "TST", "backlog"));
    drag(&b, &two, todo, Some(&one)).unwrap();
    drag(&b, &three, todo, Some(&two)).unwrap();
    drag(&b, &one, status(&b, "TST", "done"), None).unwrap();
    let (_, events) = left(&b, || drag(&b, &three, todo, None).unwrap());
    let there = row(&b, &three).order;
    drag(&b, &three, backlog, None).unwrap();
    assert_eq!(row(&b, &three).order, there, "the same number by chance");
    let refused = changed(take_back(&b, &events));
    assert_eq!((refused.0, refused.1), (three, Field::Order));
}

// ---- Anything at all ----

/// One request that can be taken back.
#[derive(Debug, Clone)]
enum Asked {
    /// Several edits at once, each as in `Step::Edit`.
    Edits(Vec<(usize, usize, usize)>),
    /// Another group for one of `MOVABLE`, or none.
    Group(usize, usize),
    /// Other teams for an agent.
    Teams(usize, usize),
    One(Step),
}

/// Labels that no step puts on by their names. One that has another group by then would be
/// made anew, and what is made stays.
const MOVABLE: [(Option<&str>, &str); 3] = [
    (None, "For all"),
    (None, "For all too"),
    (Some("TST"), "Ours"),
];
const GROUPS: [Option<&str>; 4] = [None, Some("Size"), Some("size"), Some("Kind")];
const TEAMS: [&[&str]; 4] = [&[], &["TST"], &["OTH"], &["OTH", "TST"]];

fn asked() -> impl Strategy<Value = Asked> {
    let issue = || 0..12_usize;
    prop_oneof![
        6 => prop::collection::vec((issue(), 0..EDITS, issue()), 1..5).prop_map(Asked::Edits),
        2 => (0..MOVABLE.len(), 0..GROUPS.len()).prop_map(|(label, to)| Asked::Group(label, to)),
        1 => (0..3_usize, 0..TEAMS.len()).prop_map(|(who, to)| Asked::Teams(who, to)),
        2 => (issue(), 0..18_usize, prop::option::of(issue()))
            .prop_map(|(at, status, after)| Asked::One(Step::Place(at, status, after))),
        1 => (issue(), 0..9_usize).prop_map(|(at, kind)| Asked::One(Step::Status(at, kind))),
        1 => (issue(), 0..6_usize).prop_map(|(at, label)| Asked::One(Step::Label(at, label))),
    ]
}

/// Asks for it, as somebody would who sees what is there. A refusal is fine too.
fn ask(world: &mut World, asked: &Asked) {
    let b = &world.b;
    let there = basics(b);
    let mut edits: Vec<Edit> = match asked {
        Asked::One(step) => return world.take(step),
        Asked::Edits(edits) => {
            let issue = |at: usize| world.issue(at);
            let edits = edits.iter();
            edits
                .filter_map(|(at, what, to)| an_edit(b, &issue(*at), *what, *to, &issue(*to)))
                .collect()
        }
        Asked::Group(label, to) => {
            let mut labels = there.labels.iter();
            let label = labels.find(|one| one.name == MOVABLE[*label].1).unwrap();
            let (from, to) = (json!(label.group), json!(GROUPS[*to]));
            vec![edit(What::Label(label.id), Field::Group, from, to)]
        }
        Asked::Teams(who, to) => {
            let crew = &there.crew[*who];
            let (from, to) = (json!(crew.teams), json!(TEAMS[*to]));
            vec![edit(What::Crew(crew.id), Field::Teams, from, to)]
        }
    };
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

/// The issues with several labels of a group that allows one at most in their team.
fn with_too_many(b: &Bench) -> Vec<(i64, String)> {
    let sql = "SELECT issues.id, lower(one.grp) AS written FROM issue_labels
                   JOIN labels one ON one.id = label_id JOIN issues ON issues.id = issue_id
               WHERE EXISTS(SELECT 1 FROM labels WHERE pick_one AND lower(grp) = lower(one.grp)
                                AND (team_id IS NULL OR team_id = issues.team_id))
               GROUP BY issues.id, written HAVING count(*) > 1";
    b.store
        .read(|c| {
            let mut statement = c.prepare(sql)?;
            let found = statement.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
            Ok(found.collect::<Result<_, _>>()?)
        })
        .unwrap()
}

proptest! {
    #![proptest_config(ProptestConfig {
        // What fails is printed. No file is kept.
        failure_persistence: None,
        // Each try is a whole world, and that is what takes time.
        max_shrink_iters: 300,
        ..ProptestConfig::with_cases(16)
    })]

    /// Whatever came before: what the owner changed goes back as it was, and there again.
    #[test]
    fn whatever_was_changed_goes_back_as_it_was(
        steps in prop::collection::vec((prop::collection::vec(step(), 0..8), asked()), 1..16)
    ) {
        let mut world = World::new();
        // A label that is made on the way stays there, so both teams have them all.
        let mut theirs = new_issue("With every label");
        theirs.team = Some("OTH".into());
        let theirs = create(&world.b, theirs);
        for (label, id) in LABELS.iter().flat_map(|label| [(label, "TST-1"), (label, &theirs)]) {
            world.b.store.add_label(&owner_ctx(), id, label).unwrap();
        }
        for (team, name) in MOVABLE {
            let label = NewLabel {
                team: team.map(Into::into),
                group: None,
                name: name.into(),
                color: None,
            };
            world.b.store.add_label_to_team(&owner_ctx(), label).unwrap();
            for id in ["TST-1", "TST-3", &theirs] {
                if team.is_none() || id.starts_with("TST") {
                    world.b.store.add_label(&owner_ctx(), id, name).unwrap();
                }
            }
        }
        // And an agent whose only team is in the trash.
        world.b.store.add_team(&owner_ctx(), "BIN", "Gone").unwrap();
        let limit = format!(
            "INSERT INTO crew_teams(crew_id, team_id) SELECT {}, id FROM teams WHERE prefix = 'BIN';
             UPDATE teams SET trashed_at = 5 WHERE prefix = 'BIN'",
            world.agents[2].id
        );
        seed(&world.b, "seed", &limit);
        for (before, asked) in &steps {
            for step in before {
                world.take(step);
            }
            let there = all_there_is(&world.b);
            let at = newest_event(&world.b);
            ask(&mut world, asked);
            let events = events_after(&world.b, at);
            let after = all_there_is(&world.b);
            prop_assert_eq!(with_too_many(&world.b), [], "{:?}", events);
            let ((), undone) = left(&world.b, || take_back(&world.b, &events).unwrap());
            prop_assert_eq!(difference(&there, &all_there_is(&world.b)), [""; 0], "{:?}", events);
            take_back(&world.b, &undone).unwrap();
            prop_assert_eq!(difference(&after, &all_there_is(&world.b)), [""; 0], "{:?}", undone);
        }
    }
}
