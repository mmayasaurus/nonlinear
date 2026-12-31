//! Time away must not move an issue twice or change last week's result.
#![allow(clippy::unwrap_used)]
mod common;
use common::edits::{change_it, drag, row, set, status};
use nonlinear_core::{
    Actor, Field, What,
    testing::{Bench, owner_ctx},
};
use serde_json::{Value, json};

#[test]
fn two_ends_while_asleep() {
    let b = Bench::quick();
    assert!(b.store.cycles(Actor::Owner, "TST").unwrap().is_empty());
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        json!(null),
        json!({"weeks":1,"weekday":1,"ahead":2,"carry":true}),
    )
    .unwrap();
    let first = b.store.cycles(Actor::Owner, "TST").unwrap();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let away = common::edits::agent_in(&b, "agent-b", &["OTH"]);
    assert!(b.store.cycles(away.ctx().actor, "TST").unwrap().is_empty());
    let second = &first[1];
    let from = (second.starts_on.clone(), second.ends_on.clone());
    let shorter = second
        .ends_on
        .parse::<jiff::civil::Date>()
        .unwrap()
        .yesterday()
        .unwrap()
        .to_string();
    let dates = b
        .store
        .cycle_dates(&owner_ctx(), second.id, &second.starts_on, &shorter, &from)
        .unwrap();
    b.store.undo(&owner_ctx(), dates[0], None).unwrap();
    assert_eq!(b.store.cycles(Actor::Owner, "TST").unwrap(), first);
    let mut denied = common::new_issue("Outside the plan");
    denied.cycle = Some(first[0].id);
    let agent = b.agent("agent-a", "one");
    assert!(b.store.create_issue(&agent.ctx(), denied, true).is_err());
    let open = b.issue("Open");
    let done = b.issue("Finished");
    for id in [&open, &done] {
        set(&b, id, Field::Cycle, json!(null), json!(first[0].id)).unwrap();
    }
    b.clock.sleep(86_400_000);
    drag(&b, &done, status(&b, "TST", "done"), None).unwrap();
    b.clock.sleep(13 * 86_400_000);
    b.store.tick().unwrap();
    b.store.tick().unwrap();
    assert_eq!(row(&b, &open).cycle, Some(first[2].id));
    assert_eq!(row(&b, &done).cycle, Some(first[0].id));
    drag(&b, &done, status(&b, "TST", "todo"), None).unwrap();
    let now = b.store.cycles(Actor::Owner, "TST").unwrap();
    assert_eq!(now.len(), 5);
    assert_eq!(now[0].days.last().unwrap().done, 1);
    assert_eq!(now[0].days.iter().find(|day| day.all == 2).unwrap().done, 0);
    assert_eq!(now[0].done, std::slice::from_ref(&done));
    assert!(now[0].days.iter().any(|day| {
        day.changes
            .contains(&(done.clone(), Some(nonlinear_wire::CycleProgress::Done)))
    }));
    assert_eq!(now[0].moved, std::slice::from_ref(&open));
    assert_eq!(now[1].moved, std::slice::from_ref(&open));
    let inbox = b
        .store
        .inbox(nonlinear_core::InboxFilter::Happened, None, 20)
        .unwrap();
    assert_eq!(
        inbox
            .lines
            .iter()
            .filter(|line| line.kind == nonlinear_wire::InboxKind::Automation)
            .count(),
        2
    );
    let upcoming = &now[3];
    let shorter = upcoming
        .ends_on
        .parse::<jiff::civil::Date>()
        .unwrap()
        .yesterday()
        .unwrap()
        .to_string();
    b.store
        .cycle_dates(
            &owner_ctx(),
            upcoming.id,
            &upcoming.starts_on,
            &shorter,
            &(upcoming.starts_on.clone(), upcoming.ends_on.clone()),
        )
        .unwrap();
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        json!({"weeks":1,"weekday":1,"ahead":2,"carry":true}),
        json!({"weeks":1,"weekday":1,"ahead":2,"carry":false}),
    )
    .unwrap();
    assert_eq!(
        b.store.cycles(Actor::Owner, "TST").unwrap()[3].ends_on,
        shorter
    );
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        json!({"weeks":1,"weekday":1,"ahead":2,"carry":false}),
        json!({"weeks":1,"weekday":1,"ahead":1,"carry":false}),
    )
    .unwrap();
    assert_eq!(b.store.cycles(Actor::Owner, "TST").unwrap().len(), 4);
    b.clock.sleep(7 * 86_400_000);
    b.store.tick().unwrap();
    assert_eq!(row(&b, &open).cycle, Some(first[2].id));
    let moved = set(
        &b,
        &open,
        Field::Cycle,
        json!(first[2].id),
        json!(upcoming.id),
    )
    .unwrap();
    b.store.undo(&owner_ctx(), moved[0], None).unwrap();
    assert_eq!(row(&b, &open).cycle, Some(first[2].id));
    assert!(
        set(
            &b,
            &open,
            Field::Cycle,
            json!(first[2].id),
            json!(first[0].id)
        )
        .is_err()
    );
    let settings = json!({"weeks":1,"weekday":1,"ahead":1,"carry":false});
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        settings.clone(),
        Value::Null,
    )
    .unwrap();
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        Value::Null,
        settings,
    )
    .unwrap();
    let again = b.store.cycles(Actor::Owner, "TST").unwrap();
    let next = &again[4];
    let from = (next.starts_on.clone(), next.ends_on.clone());
    assert!(
        b.store
            .cycle_dates(
                &owner_ctx(),
                next.id,
                &again[3].ends_on,
                &next.ends_on,
                &from
            )
            .is_err()
    );
    b.store
        .cycle_dates(
            &owner_ctx(),
            next.id,
            &next.starts_on,
            &next.starts_on,
            &from,
        )
        .unwrap();
}

#[test]
fn undo_keeps_shared_projects_and_a_parent_cannot_be_a_child() {
    use nonlinear_wire::Initiative;
    let b = Bench::quick();
    let project = b
        .store
        .add_project(&owner_ctx(), common::edits::new_project("Shared"))
        .unwrap();
    let mut goal = Initiative {
        id: 0,
        name: "First".into(),
        goal: String::new(),
        parent: None,
        projects: vec![project],
    };
    b.store.save_initiative(&owner_ctx(), None, &goal).unwrap();
    let first = b.store.roadmap(Actor::Owner).unwrap().initiatives.remove(0);
    goal.parent = Some(first.id);
    goal.name = "Second".into();
    goal.goal = "Keep both views in sync".into();
    let events = b.store.save_initiative(&owner_ctx(), None, &goal).unwrap();
    let id = b.issue("Watch the dates");
    set(&b, &id, Field::Project, json!(null), json!(project)).unwrap();
    let agent = b.agent("agent-a", "one");
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let away = common::edits::agent_in(&b, "agent-b", &["OTH"]);
    let hidden = b.store.roadmap(away.ctx().actor).unwrap();
    assert!(
        hidden.initiatives.is_empty() && hidden.projects.is_empty() && hidden.counts.is_empty()
    );
    let brief = || b.store.brief(&agent.ctx(), &id, None).unwrap();
    assert!(brief().contains(&goal.goal));
    let mut changed = first.clone();
    changed.parent = Some(b.store.roadmap(Actor::Owner).unwrap().initiatives[1].id);
    assert!(
        b.store
            .save_initiative(&owner_ctx(), Some(&first), &changed)
            .is_err()
    );
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(b.store.roadmap(Actor::Owner).unwrap().initiatives, [first]);
    assert!(!brief().contains(&goal.goal));
    let trash = b.store.trashed().unwrap();
    assert_eq!(trash.items.len(), 1);
    let item = &trash.items[0];
    b.store.put_back(&owner_ctx(), item.kind, &item.id).unwrap();
    assert_eq!(
        b.store.roadmap(Actor::Owner).unwrap().initiatives[1].projects,
        [project]
    );
    let parent = goal.parent.unwrap().to_string();
    common::bin::trash(&b, item.kind, &parent);
    let child = b.store.roadmap(Actor::Owner).unwrap().initiatives.remove(0);
    let mut edited = child.clone();
    edited.name = "A new name".into();
    b.store
        .save_initiative(&owner_ctx(), Some(&child), &edited)
        .unwrap();
    b.store.put_back(&owner_ctx(), item.kind, &parent).unwrap();
    assert_eq!(
        b.store.roadmap(Actor::Owner).unwrap().initiatives[1],
        edited
    );
    common::bin::trash(&b, item.kind, &item.id);
    common::bin::empty(&b, &[(item.kind, &item.id)]);
    let left = b.store.roadmap(Actor::Owner).unwrap();
    assert_eq!(left.initiatives.len(), 1);
    assert_eq!(left.initiatives[0].projects, [project]);
}
