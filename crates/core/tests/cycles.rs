//! Time away must not move an issue twice or change last week's result.
#![allow(clippy::unwrap_used)]
mod common;
use common::edits::{change_it, drag, row, set, status};
use nonlinear_core::{
    Actor, Clock, Field, What,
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
    let urgent = b.issue("Urgent");
    set(&b, &urgent, Field::Priority, json!(0), json!(1)).unwrap();
    assert_eq!(
        b.store.next(&agent.ctx(), None, 0).unwrap()[0].issue.id,
        urgent
    );
    b.clock.sleep(13 * 86_400_000);
    let basics = b.store.basics(nonlinear_core::CopyKind::Test).unwrap();
    let team = basics.teams.iter().find(|t| t.prefix == "TST").unwrap();
    assert!(team.cycle_choices.as_ref().unwrap()[0].2);
    let awake = b.store.cycles(Actor::Owner, "TST").unwrap();
    assert_eq!(
        awake
            .iter()
            .filter(|c| c.state == nonlinear_wire::CycleState::Running)
            .count(),
        1
    );
    b.store.tick().unwrap();
    b.store.tick().unwrap();
    assert_eq!(row(&b, &open).cycle, Some(first[2].id));
    assert_eq!(row(&b, &done).cycle, Some(first[0].id));
    assert!(
        b.store.cycles(Actor::Owner, "TST").unwrap()[0]
            .reopened
            .is_empty()
    );
    let reopened = (done.clone(), b.clock.now());
    drag(&b, &done, status(&b, "TST", "todo"), None).unwrap();
    // It is begun again a day later. It was reopened when it was reopened.
    b.clock.sleep(common::DAY);
    drag(&b, &done, status(&b, "TST", "progress"), None).unwrap();
    let now = b.store.cycles(Actor::Owner, "TST").unwrap();
    assert_eq!(now.len(), 5);
    assert_eq!(now[0].reopened, [reopened]);
    assert!(now[1..].iter().all(|cycle| cycle.reopened.is_empty()));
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
    let tab = b
        .store
        .cycles_showing(Actor::Owner, "TST", Some(now[2].id))
        .unwrap();
    assert_eq!(tab[0].completed, 1);
    assert!(tab[0].days.is_empty());
    assert_eq!(tab[2], now[2]);
    b.clock.sleep(-21 * common::DAY);
    assert_eq!(b.store.cycles(Actor::Owner, "TST").unwrap()[0], now[0]);
    b.clock.sleep(21 * common::DAY);
    let item = nonlinear_core::TrashKind::Issue;
    common::bin::trash(&b, item, &done);
    common::bin::empty(&b, &[(item, &done)]);
    let finished = &b.store.cycles(Actor::Owner, "TST").unwrap()[0];
    assert_eq!(
        (finished.days.last().unwrap().done, finished.emptied),
        (1, 1)
    );
    assert!(finished.done.is_empty());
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
    assert_eq!(again[3].state, nonlinear_wire::CycleState::Running);
    assert_eq!(again[3].id, upcoming.id);
    let next = &again[4];
    let from = (next.starts_on.clone(), next.ends_on.clone());
    assert!(
        b.store
            .cycle_dates(
                &owner_ctx(),
                next.id,
                &again[3].starts_on,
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
    // The change to one end doesn't move every future Monday.
    b.clock.sleep(21 * common::DAY);
    b.store.tick().unwrap();
    let after = b.store.cycles(Actor::Owner, "TST").unwrap();
    let start = after
        .last()
        .unwrap()
        .starts_on
        .parse::<jiff::civil::Date>()
        .unwrap();
    assert_eq!(start.weekday().to_sunday_zero_offset(), 1);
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

fn planned() -> (Bench, Vec<nonlinear_wire::Cycle>, String) {
    let b = Bench::quick();
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        Value::Null,
        json!({"weeks":1,"weekday":1,"ahead":2,"carry":true}),
    )
    .unwrap();
    let all = b.store.cycles(Actor::Owner, "TST").unwrap();
    let id = b.issue("Planned work");
    set(&b, &id, Field::Cycle, Value::Null, json!(all[0].id)).unwrap();
    (b, all, id)
}

#[test]
fn a_teams_cycle_notices_follow_it_into_the_trash() {
    let (b, _, _) = planned();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    b.clock.sleep(7 * common::DAY);
    b.store.tick().unwrap();
    let team = nonlinear_core::TrashKind::Team;
    common::bin::trash(&b, team, "TST");
    let seen = b
        .store
        .inbox(nonlinear_core::InboxFilter::Happened, None, 20)
        .unwrap()
        .lines
        .len();
    common::bin::empty(&b, &[(team, &"TST")]);
    let remaining: i64 = b
        .store
        .read(|c| {
            Ok(c.query_row(
                "SELECT (SELECT count(*) FROM cycles) + (SELECT count(*) FROM inbox) +
                (SELECT count(*) FROM events WHERE kind='cycle.end' AND after LIKE '%TST%')",
                [],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert_eq!((seen, remaining), (0, 0));
}

#[test]
fn restoring_skips_the_gap_in_one_move() {
    use nonlinear_core::{Home, Store, restore_into};
    for (carry, open) in [(true, true), (false, true), (true, false)] {
        let (b, first, id) = planned();
        if !carry {
            change_it(
                &b,
                What::Team("TST".into()),
                Field::Cycles,
                json!({"weeks":1,"weekday":1,"ahead":2,"carry":true}),
                json!({"weeks":1,"weekday":1,"ahead":2,"carry":false}),
            )
            .unwrap();
        }
        b.clock
            .sleep((7 - first[0].days.len() as i64) * common::DAY);
        let early = b.issue("Finished ahead of time");
        set(&b, &early, Field::Cycle, Value::Null, json!(first[1].id)).unwrap();
        drag(&b, &early, status(&b, "TST", "done"), None).unwrap();
        let done = b.issue("Done before the backup");
        set(&b, &done, Field::Cycle, Value::Null, json!(first[0].id)).unwrap();
        drag(&b, &done, status(&b, "TST", "done"), None).unwrap();
        let agent = b.agent("agent-a", "one");
        if open {
            b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
        } else {
            set(&b, &id, Field::Cycle, json!(first[0].id), Value::Null).unwrap();
        }
        let copy = b.store.back_up().unwrap();
        let dir = tempfile::TempDir::new().unwrap();
        let home = dir.path().join("restored");
        restore_into(&copy.dir, &home).unwrap();
        b.clock.sleep(21 * common::DAY);
        let store = Store::open(Home::open(&home).unwrap(), b.clock.clone()).unwrap();
        store.start_worked().unwrap();
        store.tick().unwrap();
        // A window can send an old draft before the backup has settled.
        let mut draft = common::new_issue("Old draft");
        draft.cycle = Some(first[0].id);
        assert!(store.create_issue(&owner_ctx(), draft, true).is_err());
        store.after_going_back().unwrap();
        store.tick().unwrap();
        let all = store.cycles(Actor::Owner, "TST").unwrap();
        assert_eq!(
            store.view_issue(&id).unwrap().cycle,
            open.then_some(if carry { all[3].id } else { all[0].id })
        );
        assert_eq!(
            store
                .inbox(nonlinear_core::InboxFilter::Happened, None, 20)
                .unwrap()
                .lines
                .iter()
                .filter(|l| l.kind == nonlinear_wire::InboxKind::Automation)
                .count(),
            usize::from(open)
        );
        assert_eq!(all[0].days.last().unwrap().begun, u32::from(open));
        assert_eq!(all[1].completed, 1);
        if !open || !carry {
            continue;
        }
        assert_eq!(all[0].completed, 1);
        assert_eq!(all[0].moved_to, Some(all[3].id));
        assert_eq!(all[3].days.first().unwrap().all, 0);
        assert_eq!(all[3].moves, [(id, 1)]);
        assert!(all[3].days.iter().all(|d| d.begun == 0 && d.done == 0));
    }
}

#[test]
fn undo_does_not_hide_an_issue_in_a_finished_cycle() {
    let (b, all, issue) = planned();
    let moved = set(&b, &issue, Field::Cycle, json!(all[0].id), Value::Null).unwrap();
    let other = b.issue("Moved to another team");
    set(&b, &other, Field::Cycle, Value::Null, json!(all[0].id)).unwrap();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let done = b.issue("Finished before the move");
    set(&b, &done, Field::Cycle, Value::Null, json!(all[0].id)).unwrap();
    drag(&b, &done, status(&b, "TST", "done"), None).unwrap();
    let ids = [other];
    let away = b
        .store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    b.clock.sleep(7 * common::DAY);
    assert!(b.store.undo(&owner_ctx(), moved[0], None).is_err());
    assert_eq!(row(&b, &issue).cycle, None);
    assert!(b.store.undo(&owner_ctx(), away.events[0], None).is_err());
    assert_eq!(row(&b, "OTH-1").cycle, None);

    // The old result includes work that moved away after the cycle ended.
    let ids = [done];
    let after = b
        .store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    assert_eq!(
        b.store.cycles(Actor::Owner, "TST").unwrap()[0].done,
        ["OTH-2"]
    );
    b.store.undo(&owner_ctx(), after.events[0], None).unwrap();
    assert_eq!(row(&b, &ids[0]).cycle, Some(all[0].id));
}

#[test]
fn restoring_a_team_carries_work_only_once() {
    let (b, _, issue) = planned();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let team = nonlinear_core::TrashKind::Team;
    common::bin::trash(&b, team, "TST");
    b.clock.sleep(42 * common::DAY);
    let restored = b
        .store
        .put_all_back(&owner_ctx(), &common::bin::these(&[(team, &"TST")]))
        .unwrap();
    let all = b.store.cycles(Actor::Owner, "TST").unwrap();
    let now = all
        .iter()
        .find(|c| c.state == nonlinear_wire::CycleState::Running)
        .unwrap();
    assert_eq!(now.moves, [(issue.clone(), 1)]);
    assert_eq!(
        b.store
            .history(None, None, 20)
            .unwrap()
            .iter()
            .filter(|line| line.what == "cycle.end")
            .count(),
        1
    );
    assert_eq!(
        b.store
            .inbox(nonlinear_core::InboxFilter::Happened, None, 20)
            .unwrap()
            .lines
            .len(),
        1
    );
    b.store
        .undo(&owner_ctx(), restored.events[0], None)
        .unwrap();
    common::bin::put_back(&b, team, "TST");
    assert_eq!(row(&b, &issue).cycle, Some(now.id));
}

#[test]
fn an_undo_cannot_end_the_current_cycle() {
    let (b, all, _) = planned();
    let next = &all[1];
    let start = next.starts_on.parse::<jiff::civil::Date>().unwrap();
    let later = start.tomorrow().unwrap().to_string();
    let events = b
        .store
        .cycle_dates(
            &owner_ctx(),
            next.id,
            &later,
            &next.ends_on,
            &(next.starts_on.clone(), next.ends_on.clone()),
        )
        .unwrap();
    b.clock.sleep((8 - all[0].days.len() as i64) * common::DAY);
    assert!(b.store.undo(&owner_ctx(), events[0], None).is_err());
    let now = b.store.cycles(Actor::Owner, "TST").unwrap();
    assert_eq!(now[0].state, nonlinear_wire::CycleState::Running);
    let today = &now[0].days.last().unwrap().day;
    let early = b
        .store
        .cycle_dates(
            &owner_ctx(),
            next.id,
            today,
            &next.ends_on,
            &(later, next.ends_on.clone()),
        )
        .unwrap();
    let lines = b.store.history(None, None, 10).unwrap();
    for event in early {
        assert!(!lines.iter().find(|l| l.event == event).unwrap().can_undo);
        assert!(b.store.undo(&owner_ctx(), event, None).is_err());
    }
}

#[test]
fn a_pause_ends_only_while_off_and_out_of_trash() {
    let (b, all, _) = planned();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let change =
        |from, to| change_it(&b, What::Team("TST".into()), Field::Cycles, from, to).unwrap();
    let on = json!({"weeks":1,"weekday":1,"ahead":2,"carry":true});
    let closed = || {
        b.store
            .read(|c| {
                Ok(c.query_row(
                    "SELECT end_event IS NOT NULL FROM cycles WHERE id=?1",
                    [all[0].id],
                    |r| r.get::<_, bool>(0),
                )?)
            })
            .unwrap()
    };
    change(on.clone(), Value::Null);
    let team = nonlinear_core::TrashKind::Team;
    common::bin::trash(&b, team, "TST");
    b.clock.sleep(common::DAY);
    b.store.tick().unwrap();
    assert!(!closed());
    b.clock.sleep(-common::DAY);
    common::bin::put_back(&b, team, "TST");
    b.clock.sleep(-common::DAY);
    change(Value::Null, on.clone());
    b.clock.sleep(2 * common::DAY);
    b.store.tick().unwrap();
    assert!(!closed());
    change(on.clone(), Value::Null);
    let enabled = change(Value::Null, on);
    b.store.undo(&owner_ctx(), enabled[0], None).unwrap();
    b.clock.sleep(common::DAY);
    b.store.tick().unwrap();
    assert!(closed());
}

#[test]
fn undoing_the_switch_resumes_today_with_the_same_work() {
    let (b, all, issue) = planned();
    let settings = json!({"weeks":1,"weekday":1,"ahead":2,"carry":true});
    let team = What::Team("TST".into());
    let off = change_it(
        &b,
        team.clone(),
        Field::Cycles,
        settings.clone(),
        Value::Null,
    )
    .unwrap();
    b.store.undo(&owner_ctx(), off[0], None).unwrap();
    let now = b.store.cycles(Actor::Owner, "TST").unwrap();
    let first = &now[0];
    assert_eq!(first.left, [issue]);
    b.clock.sleep(-7 * common::DAY);
    let error = b
        .store
        .cycle_dates(
            &owner_ctx(),
            now[1].id,
            &now[0].starts_on,
            &now[1].ends_on,
            &(now[1].starts_on.clone(), now[1].ends_on.clone()),
        )
        .unwrap_err();
    assert!(
        matches!(error, nonlinear_core::CoreError::Invalid(_)),
        "{error}"
    );
    assert_eq!(first.id, all[0].id);
    assert_eq!(first.state, nonlinear_wire::CycleState::Running);
}

#[test]
fn switched_on_again_the_same_day_the_next_cycles_follow_the_new_settings() {
    let (b, all, issue) = planned();
    let team = What::Team("TST".into());
    let was = json!({"weeks":1,"weekday":1,"ahead":2,"carry":true});
    change_it(&b, team.clone(), Field::Cycles, was, Value::Null).unwrap();
    let new = json!({"weeks":2,"weekday":1,"ahead":2,"carry":true});
    change_it(&b, team, Field::Cycles, Value::Null, new).unwrap();
    let now = b.store.cycles(Actor::Owner, "TST").unwrap();
    // Today's work stays together, in the cycle that it was in.
    assert_eq!((now[0].id, &now[0].ends_on), (all[0].id, &all[0].ends_on));
    assert_eq!(now[0].left, [issue]);
    let day = |text: &str| text.parse::<jiff::civil::Date>().unwrap();
    for pair in now.windows(2) {
        let begins = day(&pair[1].starts_on);
        assert_eq!(day(&pair[0].ends_on).tomorrow().unwrap(), begins);
        assert_eq!(begins.until(day(&pair[1].ends_on)).unwrap().get_days(), 13);
    }
}

/// As an import leaves one: no event says when it became done.
#[test]
fn what_was_done_from_the_start_says_when_it_was_reopened() {
    let b = Bench::quick();
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        json!(null),
        json!({"weeks":1,"weekday":1,"ahead":2,"carry":true}),
    )
    .unwrap();
    let first = b.store.cycles(Actor::Owner, "TST").unwrap()[0].id;
    let id = b.issue("Done from the start");
    let (done, now) = (status(&b, "TST", "done"), b.clock.now());
    b.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            tx.conn
                .execute("UPDATE issues SET status_id=?1,finished_at=?2", [done, now])?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    set(&b, &id, Field::Cycle, json!(null), json!(first)).unwrap();
    b.clock.sleep(8 * common::DAY);
    b.store.tick().unwrap();
    let at = b.clock.now();
    drag(&b, &id, status(&b, "TST", "todo"), None).unwrap();
    b.clock.sleep(common::DAY);
    drag(&b, &id, status(&b, "TST", "progress"), None).unwrap();
    let now = b.store.cycles(Actor::Owner, "TST").unwrap();
    assert_eq!(now[0].reopened, [(id, at)]);
}

#[test]
fn moving_a_later_cycle_changes_only_its_neighbors() {
    let b = Bench::quick();
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        Value::Null,
        json!({"weeks":1,"weekday":1,"ahead":4,"carry":true}),
    )
    .unwrap();
    let before = b.store.cycles(Actor::Owner, "TST").unwrap();
    let selected = &before[2];
    let first = selected
        .starts_on
        .parse::<jiff::civil::Date>()
        .unwrap()
        .yesterday()
        .unwrap()
        .to_string();
    let last = selected
        .ends_on
        .parse::<jiff::civil::Date>()
        .unwrap()
        .tomorrow()
        .unwrap()
        .to_string();
    let from = (selected.starts_on.clone(), selected.ends_on.clone());
    let events = b
        .store
        .cycle_dates(&owner_ctx(), selected.id, &first, &last, &from)
        .unwrap();
    let after = b.store.cycles(Actor::Owner, "TST").unwrap();
    assert_eq!(after[0], before[0]);
    assert_eq!(after[4], before[4]);
    assert_eq!(
        after[1]
            .ends_on
            .parse::<jiff::civil::Date>()
            .unwrap()
            .tomorrow()
            .unwrap()
            .to_string(),
        first
    );
    assert_eq!(
        after[3]
            .starts_on
            .parse::<jiff::civil::Date>()
            .unwrap()
            .yesterday()
            .unwrap()
            .to_string(),
        last
    );
    assert!(
        b.store
            .cycle_dates(&owner_ctx(), selected.id, &first, &last, &from)
            .is_err()
    );
    // The preview showed the next cycle too. With other dates it has to be looked at again.
    let beside = |next: &nonlinear_wire::Cycle| {
        b.store.cycle_dates_beside(
            &owner_ctx(),
            selected.id,
            &first,
            &selected.ends_on,
            &(first.clone(), last.clone()),
            &[(next.id, next.starts_on.clone(), next.ends_on.clone())],
        )
    };
    assert!(beside(&before[3]).is_err());
    assert_eq!(b.store.cycles(Actor::Owner, "TST").unwrap(), after);
    let again = beside(&after[3]).unwrap();
    b.store.undo(&owner_ctx(), again[0], None).unwrap();
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(b.store.cycles(Actor::Owner, "TST").unwrap(), before);
}

#[test]
fn the_running_cycle_keeps_its_start_and_can_end_today() {
    let (b, _, _) = planned();
    // Make sure today is neither the first nor the last day.
    let days = b.store.cycles(Actor::Owner, "TST").unwrap()[0].days.len();
    b.clock.sleep((9 - days as i64) * common::DAY);
    b.store.tick().unwrap();
    let all = || b.store.cycles(Actor::Owner, "TST").unwrap();
    let before = all();
    let (running, next) = (&before[1], &before[2]);
    let today = &running.days.last().unwrap().day;
    let tomorrow = today
        .parse::<jiff::civil::Date>()
        .unwrap()
        .tomorrow()
        .unwrap()
        .to_string();
    let from = (running.starts_on.clone(), running.ends_on.clone());
    assert!(
        b.store
            .cycle_dates(&owner_ctx(), running.id, today, &running.ends_on, &from)
            .is_err()
    );
    assert!(
        b.store
            .cycle_dates(&owner_ctx(), running.id, &from.0, &from.0, &from)
            .is_err()
    );
    let changed = b
        .store
        .cycle_dates(&owner_ctx(), running.id, &from.0, today, &from)
        .unwrap();
    let shortened = all();
    assert_eq!(shortened[1].ends_on, *today);
    assert_eq!(shortened[2].starts_on, tomorrow);
    b.store.undo(&owner_ctx(), changed[0], None).unwrap();
    assert_eq!(all(), before);
    let changed = b
        .store
        .cycle_dates(
            &owner_ctx(),
            next.id,
            &tomorrow,
            &next.ends_on,
            &(next.starts_on.clone(), next.ends_on.clone()),
        )
        .unwrap();
    assert_eq!(all(), shortened);
    b.store.undo(&owner_ctx(), changed[0], None).unwrap();
    assert_eq!(all(), before);
}

#[test]
fn a_long_plan_keeps_its_boundaries_and_undo() {
    let b = Bench::quick();
    let weekly = json!({"weeks":1,"weekday":1,"ahead":200,"carry":true});
    let team = What::Team("TST".into());
    change_it(&b, team.clone(), Field::Cycles, Value::Null, weekly.clone()).unwrap();
    let plan = || {
        b.store
            .cycles_showing(Actor::Owner, "TST", Some(0))
            .unwrap()
    };
    let before = plan();
    assert_eq!(before.len(), 201);
    let running = &before[0];
    let (first, last) = (&running.starts_on, &running.ends_on);
    let changed = b
        .store
        .cycle_dates(
            &owner_ctx(),
            running.id,
            first,
            &before[13].ends_on,
            &(first.clone(), last.clone()),
        )
        .unwrap();
    let later = plan();
    assert_eq!(later[1].starts_on, before[14].starts_on);
    assert_eq!(later[150].ends_on, before[163].ends_on);
    let undone = b.store.undo(&owner_ctx(), changed[0], None).unwrap();
    assert_eq!(plan(), before);
    b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    assert_eq!(plan(), later);
    b.store.undo(&owner_ctx(), changed[0], None).unwrap();
    assert_eq!(plan(), before);
    let quarterly = json!({"weeks":13,"weekday":1,"ahead":300,"carry":true});
    change_it(&b, team.clone(), Field::Cycles, weekly, quarterly.clone()).unwrap();
    let after = plan();
    assert_eq!(after.len(), 301);
    assert_eq!(after[1].ends_on, before[13].ends_on);
    assert!(
        change_it(
            &b,
            team,
            Field::Cycles,
            quarterly,
            json!({"weeks":4294967295_u32,"weekday":1,"ahead":300,"carry":true})
        )
        .is_err()
    );
    assert_eq!(plan(), after);
    // Of a long plan only the next ones come, with those that have issues and those beside the one that is shown.
    let far = b.issue("Far away");
    set(&b, &far, Field::Cycle, Value::Null, json!(after[280].id)).unwrap();
    let listed = |show, planned| -> Vec<i64> {
        let all = b.store.cycles_planned(Actor::Owner, "TST", show, planned);
        all.unwrap()
            .iter()
            .map(|one| one.number - after[0].number)
            .collect()
    };
    let first: Vec<i64> = (0..=100).chain([280]).collect();
    assert_eq!(listed(None, None), first);
    assert_eq!(
        listed(Some(after[200].id), Some(2)),
        vec![0_i64, 1, 2, 199, 200, 201, 280]
    );
    // Whoever reads the plan as a list gets all of it, in parts.
    let first = b.store.cycles_page(Actor::Owner, "TST", None).unwrap();
    assert_eq!((first.cycles.len(), first.total), (100, 301));
    let (mut read, mut next) = (first.cycles, first.next);
    while next.is_some() {
        let part = b.store.cycles_page(Actor::Owner, "TST", next).unwrap();
        assert_eq!(part.total, 301);
        read.extend(part.cycles);
        next = part.next;
    }
    assert!(
        read.iter()
            .map(|one| one.id)
            .eq(after.iter().map(|one| one.id))
    );
    let mut its = read[280].at_start.iter().chain(&read[280].later);
    assert!(its.any(|id| *id == far));
    // But all of them by name, for whoever chooses a cycle for an issue.
    let basics = b.store.basics(nonlinear_core::CopyKind::Test).unwrap();
    let team = basics.teams.iter().find(|t| t.prefix == "TST").unwrap();
    let choices = team.cycle_choices.as_ref().unwrap();
    assert!(
        choices
            .iter()
            .map(|one| one.0)
            .eq(after.iter().map(|one| one.id))
    );
}

#[test]
fn a_list_of_cycles_has_a_hundred_whatever_state_they_are_in() {
    let b = Bench::quick();
    let weekly = json!({"weeks":1,"weekday":1,"ahead":150,"carry":true});
    let team = What::Team("TST".into());
    change_it(&b, team, Field::Cycles, Value::Null, weekly).unwrap();
    b.clock.sleep(130 * 7 * 86_400_000);
    b.store.tick().unwrap();
    b.store.tick().unwrap();
    let all = b.store.cycles(Actor::Owner, "TST").unwrap();
    let now = all
        .iter()
        .position(|one| one.state != nonlinear_wire::CycleState::Over)
        .unwrap();
    assert!(now > 110 && all.len() > now + 90, "{now} of {}", all.len());
    let page = |after| b.store.cycles_page(Actor::Owner, "TST", after).unwrap();

    // The last ten that are over, then what runs and comes.
    let here = page(None);
    assert_eq!(here.cycles, all[now - 10..now + 90]);
    assert_eq!(here.before as usize, now - 10);
    assert_eq!(here.total as usize, all.len());
    assert_eq!(here.next, here.cycles.last().map(|one| one.number));

    // From the first one on all of them come, each once.
    let (mut read, mut next) = (Vec::new(), Some(0));
    while next.is_some() {
        let part = page(next);
        assert_eq!(part.before as usize, read.len());
        assert!(part.cycles.len() <= 100);
        read.extend(part.cycles);
        next = part.next;
    }
    assert_eq!(read, all);
    let after = page(all.last().map(|one| one.number));
    assert_eq!((after.cycles.len(), after.next), (0, None));
}
