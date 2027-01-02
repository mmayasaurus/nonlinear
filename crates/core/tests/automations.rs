//! The owner's automations share the change, but never get to refuse it.
#![allow(clippy::unwrap_used)]
mod common;
use common::{
    asked::undo,
    bin::{put_back, trash},
    edits::{edit, row, set, status, status_from},
    new_issue,
};
use nonlinear_core::{
    Actor, CoreError, Field, NewIssue, TrashKind,
    testing::{Bench, owner_ctx},
};
use nonlinear_wire::{Automation, Change, Edit, What};
use serde_json::{Value, json};

fn rule(b: &Bench, name: &str, when: Value, then: Value) -> i64 {
    let rule: Automation = serde_json::from_value(json!({
        "id":0,"name":name,"team":"TST","when":when,"then":then,
        "only_if":[],"on":true,"minute":200,"hour":10
    }))
    .unwrap();
    b.store
        .save_automation(&owner_ctx(), None, &rule, None)
        .unwrap()
        .id
}

fn undo_last_run(b: &Bench) {
    let run = &b.store.automation_runs("TST").unwrap()[0];
    b.store
        .undo_automation(&owner_ctx(), run.automation, &[run.event], None)
        .unwrap();
}

#[test]
fn moving_open_work_triggers_cycle_rules_once_at_each_boundary() {
    let b = Bench::quick();
    common::edits::change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        Value::Null,
        json!({"weeks":1,"weekday":1,"ahead":2,"carry":true}),
    )
    .unwrap();
    let id = b.issue("Open");
    let cycles = || b.store.cycles(Actor::Owner, "TST").unwrap();
    set(&b, &id, Field::Cycle, Value::Null, json!(cycles()[0].id)).unwrap();
    rule(
        &b,
        "Moved",
        json!({"changed":"cycle"}),
        json!([{"comment":"New cycle"}]),
    );
    b.clock.sleep(7 * common::DAY);
    b.store.tick().unwrap();
    let after_tick = row(&b, &id).comments;
    let now = cycles();
    let next = &now[2];
    b.store
        .cycle_dates(
            &owner_ctx(),
            next.id,
            &now[1].days.last().unwrap().day,
            &next.ends_on,
            &(next.starts_on.clone(), next.ends_on.clone()),
        )
        .unwrap();
    assert_eq!((after_tick, row(&b, &id).comments), (1, 2));
}

#[test]
fn first_wins_and_one_undo_reverses_the_whole_chain() {
    let b = Bench::quick();
    let id = b.issue("Original");
    for (name, to) in [("First", 1), ("Second", 3)] {
        rule(
            &b,
            name,
            json!({"changed":"title"}),
            json!([{"set":{"field":"priority","to":to}}]),
        );
    }
    rule(
        &b,
        "Follow",
        json!({"changed":"priority"}),
        json!([{"comment":"Changed"},{"set":{"field":"owners","to":{"add":["owner"],"remove":[]}}}]),
    );
    let event = set(&b, &id, Field::Title, json!("Original"), json!("Edited")).unwrap()[0];
    assert_eq!(row(&b, &id).priority, 1);
    assert_eq!(row(&b, &id).comments, 1);
    assert_eq!(row(&b, &id).owners, ["owner"]);
    assert!(
        b.store
            .automations(Actor::Owner, "TST")
            .unwrap()
            .iter()
            .all(|rule| rule.on)
    );
    let back = undo(&b, event).unwrap();
    let r = row(&b, &id);
    assert_eq!(
        (r.title.as_str(), r.priority, r.comments),
        ("Original", 0, 0)
    );
    let redo = undo(&b, back.events[0]).unwrap();
    let r = row(&b, &id);
    assert_eq!((r.title.as_str(), r.priority, r.comments), ("Edited", 1, 1));
    let comment = b.store.view_issue(&id).unwrap().comments[0].id;
    trash(&b, TrashKind::Comment, comment);
    assert!(!b.store.automation_runs("TST").unwrap()[0].can_undo);
    put_back(&b, TrashKind::Comment, comment);
    undo_last_run(&b);
    undo(&b, redo.events[0]).unwrap();
    assert_eq!(row(&b, &id).title, "Original");
    // Undo from the run log first, then take the original edit back.
    let event = set(&b, &id, Field::Title, json!("Original"), json!("Again")).unwrap()[0];
    undo_last_run(&b);
    undo(&b, event).unwrap();
    assert_eq!(row(&b, &id).title, "Original");
    rule(&b, "Discard", json!({"changed":"title"}), json!(["trash"]));
    let changed = set(&b, &id, Field::Title, json!("Original"), json!("Discarded")).unwrap()[0];
    let back = undo(&b, changed).unwrap();
    let r = row(&b, &id);
    assert_eq!((r.title.as_str(), r.priority), ("Original", 0));
    let redo = undo(&b, back.events[0]).unwrap();
    undo_last_run(&b);
    assert_eq!(row(&b, &id).title, "Discarded");
    undo(&b, redo.events[0]).unwrap();
    assert_eq!(row(&b, &id).title, "Original");
}

#[test]
fn taking_back_an_agents_edits_shows_the_automations_too() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Original");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    rule(
        &b,
        "Follow",
        json!({"changed":"title"}),
        json!([{"set":{"field":"priority","to":1}},{"comment":"Changed"}]),
    );
    let change = |id: &str, field, from, to| {
        let edit = edit(What::Issue(id.into()), field, from, to);
        b.store.edit(&a.ctx(), &[edit]).unwrap();
    };
    change(&id, Field::Title, json!("Original"), json!("Edited"));
    let other = b.issue("Other");
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    change(&other, Field::Title, json!("Other"), json!("More"));
    // The same agent's next edit isn't an intervening owner edit.
    change(&other, Field::Priority, json!(1), json!(2));
    let preview = || {
        b.store
            .undo_since(&owner_ctx(), a.id, 0, None, None)
            .unwrap()
    };
    let all = preview();
    assert!(all.moved_on.is_empty());
    let priority = all
        .back
        .iter()
        .find(|line| line.what == "issue.priority" && line.issue.as_ref() == Some(&id))
        .unwrap();
    assert!(all.back.iter().any(|line| line.what == "comment.add"));
    set(&b, &id, Field::Priority, json!(1), json!(3)).unwrap();
    let all = preview();
    let conflict = &all.moved_on[0];
    assert_eq!(conflict.set, priority.after);
    assert!(conflict.automated);
    assert!(
        conflict
            .together
            .as_ref()
            .unwrap()
            .iter()
            .any(|line| line.what == "issue.title")
    );
    let taken = b
        .store
        .undo_since(
            &owner_ctx(),
            a.id,
            0,
            None,
            Some((&all.shown, &[conflict.event])),
        )
        .unwrap();
    assert_eq!(row(&b, &id).title, "Original");
    assert_eq!(row(&b, &other).priority, 0);
    undo(&b, taken.events[0]).unwrap();
    assert_eq!(row(&b, &other).priority, 2);
    let r = row(&b, &id);
    assert_eq!((r.title.as_str(), r.priority, r.comments), ("Edited", 3, 1));

    let runs = b.store.automation_runs("TST").unwrap();
    let run = runs.iter().find(|r| r.issue.as_ref() == Some(&id)).unwrap();
    let take = |mark| {
        b.store
            .undo_automation(&owner_ctx(), run.automation, &[run.event], mark)
    };
    let Err(CoreError::ChangedSince { shown, .. }) = take(None) else {
        panic!("The new priority needs confirmation")
    };
    take(Some(&shown)).unwrap();
    let again = preview();
    assert!(
        !again
            .back
            .iter()
            .any(|line| line.by == "system" && line.issue.as_ref() == Some(&id))
    );
}

#[test]
fn only_runs_that_can_still_go_back_are_offered() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let id = b.issue("Original");
    rule(&b, "Discard", json!({"changed":"title"}), json!(["trash"]));
    set(&b, &id, Field::Title, json!("Original"), json!("Edited")).unwrap();
    let offered = || b.store.automation_runs("TST").unwrap()[0].can_undo;
    assert!(offered());
    put_back(&b, TrashKind::Issue, &id);
    assert!(!offered());
    // Moving it to Trash by hand later is a different decision.
    trash(&b, TrashKind::Issue, &id);
    assert!(!offered());
    put_back(&b, TrashKind::Issue, &id);

    rule(
        &b,
        "Move",
        json!({"changed":"priority"}),
        json!([{"to_team":"OTH"}]),
    );
    let event = set(&b, &id, Field::Priority, json!(0), json!(1)).unwrap()[0];
    let back = undo(&b, event).unwrap();
    let redo = undo(&b, back.events[0]).unwrap();
    assert!(offered());
    trash(&b, TrashKind::Team, "OTH");
    assert!(!offered());
    put_back(&b, TrashKind::Team, "OTH");
    undo_last_run(&b);
    undo(&b, redo.events[0]).unwrap();
    assert_eq!(row(&b, &id).priority, 0);
    set(&b, &id, Field::Priority, json!(0), json!(2)).unwrap();
    let moved = b.store.automation_runs("TST").unwrap()[0]
        .issue
        .clone()
        .unwrap();
    b.store
        .move_to_team(&owner_ctx(), &[moved], "TST", &Default::default())
        .unwrap();
    assert!(!offered());
}

#[test]
fn redoing_an_edit_does_not_bring_back_an_undone_notification() {
    let b = Bench::quick();
    let id = b.issue("Original");
    rule(
        &b,
        "Notice",
        json!({"changed":"title"}),
        json!([{"tell":"Changed"}]),
    );
    let event = set(&b, &id, Field::Title, json!("Original"), json!("Edited")).unwrap()[0];
    let told = || {
        b.store
            .inbox(nonlinear_core::InboxFilter::Everything, None, 10)
            .unwrap()
            .lines
            .len()
    };
    assert_eq!(told(), 1);
    undo_last_run(&b);
    assert_eq!(told(), 0);
    let back = undo(&b, event).unwrap();
    undo(&b, back.events[0]).unwrap();
    assert_eq!(told(), 0);
}

#[test]
fn an_undone_status_change_reopens_the_waiting_check() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Check");
    common::seed(&b, "seed", common::OWNER_CHECKS);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Done.").unwrap();
    let waiting = || {
        b.store
            .inbox(nonlinear_core::InboxFilter::Everything, None, 10)
            .unwrap()
            .lines
            .iter()
            .filter(|line| {
                line.kind == nonlinear_core::InboxKind::NeedsYourCheck && line.done_at.is_none()
            })
            .count()
    };
    assert_eq!(waiting(), 1);
    rule(
        &b,
        "Move",
        json!({"changed":"labels"}),
        json!([{"set":{"field":"status","to":status(&b,"TST","todo")}}]),
    );
    b.store.add_label(&owner_ctx(), &id, "bug").unwrap();
    assert_eq!(waiting(), 0);
    undo_last_run(&b);
    assert_eq!(waiting(), 1);
}

#[test]
fn several_sub_issues_that_close_together_close_their_parent_once() {
    let b = Bench::quick();
    let above = b.issue("Above");
    let below = ["One", "Two"].map(|title| {
        let id = b.issue(title);
        set(&b, &id, Field::Parent, Value::Null, json!(above)).unwrap();
        id
    });
    rule(
        &b,
        "All",
        json!("parts_ended"),
        json!([{"comment":"All done"}]),
    );
    let done = json!({ "status": status(&b, "TST", "done") });
    let edits = below.map(|id| Edit {
        changes: vec![Change {
            field: Field::Status,
            from: status_from(&row(&b, &id)),
            to: done.clone(),
        }],
        what: What::Issue(id),
    });
    b.store.edit(&owner_ctx(), &edits).unwrap();
    assert_eq!(row(&b, &above).comments, 1);
}

#[test]
fn an_issue_that_is_filed_into_triage_arrives_there_once() {
    let b = Bench::quick();
    common::seed(
        &b,
        "test.triage",
        "UPDATE statuses SET hidden=0 WHERE kind='triage'",
    );
    rule(
        &b,
        "New",
        json!("enters_triage"),
        json!([{"comment":"Hello"}]),
    );
    let new = NewIssue {
        status: Some(status(&b, "TST", "triage")),
        ..new_issue("Late")
    };
    let id = common::create(&b, new);
    assert_eq!(row(&b, &id).comments, 1);
}

#[test]
fn failed_effects_roll_back_without_losing_an_agents_filing() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "test");
    rule(
        &b,
        "Missing",
        json!("filed"),
        json!([{"comment":"Partial"},{"set":{"field":"project","to":99999}}]),
    );
    let id = b
        .store
        .create_issue(&agent.ctx(), new_issue("Report"), true)
        .unwrap();
    assert_eq!(row(&b, &id).comments, 0);
    assert!(!b.store.automations(Actor::Owner, "TST").unwrap()[0].on);
    let good = rule(
        &b,
        "Welcome",
        json!("filed"),
        json!([{"comment":"Welcome"}]),
    );
    let report = b
        .store
        .create_issue(&agent.ctx(), new_issue("Another"), true)
        .unwrap();
    let trial = b
        .store
        .try_automation(&b.store.automations(Actor::Owner, "TST").unwrap()[1])
        .unwrap();
    assert_eq!(trial.changed.len(), 2);
    let runs = b.store.automation_runs("TST").unwrap();
    assert!(runs[0].can_undo);
    b.store
        .undo_automation(&owner_ctx(), good, &[runs[0].event], None)
        .unwrap();
    assert_eq!(row(&b, &report).comments, 0);
    assert!(b.store.automation_runs("TST").unwrap()[0].undone);
}

#[test]
fn outside_reports_stay_in_triage_even_after_another_automation() {
    let b = Bench::quick();
    common::seed(
        &b,
        "test.triage",
        "UPDATE statuses SET hidden=0 WHERE kind='triage'",
    );
    rule(
        &b,
        "Sort",
        json!("enters_triage"),
        json!([{"set":{"field":"priority","to":2}}]),
    );
    rule(
        &b,
        "Accept",
        json!({"changed":"priority"}),
        json!([
            {"set":{"field":"status","to":status(&b,"TST","todo")}},
            {"set":{"field":"owners","to":{"add":["owner"],"remove":[]}}},
            {"set":{"field":"proof_level","to":"checks"}}
        ]),
    );
    common::seed(
        &b,
        "test.label",
        "INSERT INTO labels(id,name) VALUES(108,'I want to see it')",
    );
    rule(
        &b,
        "Indirect",
        json!("filed"),
        json!([{"set":{"field":"labels","to":{"add":[108],"remove":[]}}}]),
    );
    let mut new = new_issue("Outside");
    new.outside = true;
    let id = common::create(&b, new);
    let r = row(&b, &id);
    assert_eq!(r.priority, 2);
    assert_eq!(r.status_kind, "triage");
    assert!(r.owners.is_empty());
    assert!(b.store.view_issue(&id).unwrap().own_proof_level.is_none());
    assert!(
        b.store
            .try_automation(&b.store.automations(Actor::Owner, "TST").unwrap()[2])
            .unwrap()
            .changed
            .is_empty()
    );
}

#[test]
fn a_run_in_the_future_counts_toward_neither_limit() {
    for (minute, hour) in [(200, 1), (1, 10)] {
        let b = Bench::quick();
        let first = b.issue("One");
        let second = if hour == 1 {
            first.clone()
        } else {
            b.issue("Two")
        };
        let rule: Automation = serde_json::from_value(json!({
            "id":0,"name":"Note","team":"TST","when":{"changed":"title"},
            "then":[{"comment":"Changed"}],"only_if":[],"on":true,"minute":minute,"hour":hour
        }))
        .unwrap();
        b.store
            .save_automation(&owner_ctx(), None, &rule, None)
            .unwrap();
        set(&b, &first, Field::Title, json!("One"), json!("Two")).unwrap();
        assert_eq!(row(&b, &first).comments, 1);
        b.clock.advance(120_000);
        b.clock.advance(-3_600_000);
        set(&b, &second, Field::Title, json!("Two"), json!("Three")).unwrap();
        assert_eq!(row(&b, &second).comments, if hour == 1 { 2 } else { 1 });
        assert!(b.store.automations(Actor::Owner, "TST").unwrap()[0].on);
        b.clock.advance(-1);
        set(&b, &second, Field::Title, json!("Three"), json!("Four")).unwrap();
        assert!(!b.store.automations(Actor::Owner, "TST").unwrap()[0].on);
    }
}

#[test]
fn a_circle_stops_both_rules_and_each_failure_is_told_once() {
    let b = Bench::quick();
    let id = b.issue("Circle");
    common::seed(
        &b,
        "test.label",
        "INSERT INTO labels(id,name) VALUES(101,'Review')",
    );
    for (name, add, remove) in [("Add", vec![101], vec![]), ("Remove", vec![], vec![101])] {
        rule(
            &b,
            name,
            json!({"changed":"labels"}),
            json!([{"set":{"field":"labels","to":{"add":add,"remove":remove}}}]),
        );
    }
    let event = set(
        &b,
        &id,
        Field::Labels,
        Value::Null,
        json!({"add":[101],"remove":[]}),
    )
    .unwrap()[0];
    assert!(
        b.store
            .automations(Actor::Owner, "TST")
            .unwrap()
            .iter()
            .all(|one| !one.on)
    );
    let runs = b.store.automation_runs("TST").unwrap();
    assert_eq!(runs.iter().filter(|run| run.failed).count(), 2);
    undo(&b, event).unwrap();
    assert_eq!(
        b.store
            .read(|conn| Ok(conn.query_row(
                "SELECT count(*) FROM inbox WHERE kind='automation' AND count>0",
                [],
                |r| r.get::<_, i64>(0)
            )?))
            .unwrap(),
        2
    );
}

#[test]
fn waking_files_only_one_and_skipping_survives_another_tick() {
    use nonlinear_wire::{IssueShape, IssueTemplate};
    let mut b = Bench::quick();
    let template = IssueTemplate {
        team: Some("TST".into()),
        name: "Review".into(),
        shape: IssueShape {
            title: "Check the list".into(),
            owner: Some("owner".into()),
            ..Default::default()
        },
        ..Default::default()
    };
    let template = b
        .store
        .save_template(&owner_ctx(), None, &template)
        .unwrap()
        .id;
    let id = rule(
        &b,
        "Daily",
        json!({"clock":{"every":"day","at":"09:00","template":template,"due_after_days":2,"wait":true}}),
        json!([]),
    );
    // The cached instant could be yesterday evening after a change of time zone.
    let due = b.store.automations(Actor::Owner, "TST").unwrap()[0]
        .next_at
        .unwrap();
    common::seed(
        &b,
        "test.clock",
        "UPDATE automations SET next_at=next_at-86400000",
    );
    b.store.tick().unwrap();
    assert!(b.store.automation_runs("TST").unwrap().is_empty());
    assert_eq!(
        b.store.automations(Actor::Owner, "TST").unwrap()[0].next_at,
        Some(due)
    );
    b.clock.set(due + 4 * 86_400_000 - 3_600_000);
    let schedule = &b.store.automations(Actor::Owner, "TST").unwrap()[0];
    let preview = b.store.try_automation(schedule).unwrap();
    b.store.tick().unwrap();
    b.store.tick().unwrap();
    let runs = b.store.automation_runs("TST").unwrap();
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].title.as_deref(), Some("Check the list"));
    let issue = row(&b, runs[0].issue.as_deref().unwrap());
    assert_eq!(issue.owners, ["owner"]);
    assert!(issue.due_on.is_some());
    b.store
        .undo_automation(&owner_ctx(), id, &[runs[0].event], None)
        .unwrap();
    let next = b.store.automations(Actor::Owner, "TST").unwrap()[0]
        .next_at
        .unwrap();
    assert_eq!(preview.next[1], next);
    assert!(next >= due + 5 * 86_400_000 - 3_600_000);
    b.store.skip_automation(&owner_ctx(), id, next).unwrap();
    assert!(b.store.skip_automation(&owner_ctx(), id, next).is_err());
    let skipped = common::newest_event(&b);
    b = common::bin::restart(b);
    let restored = undo(&b, skipped).unwrap();
    assert_eq!(
        b.store.automations(Actor::Owner, "TST").unwrap()[0].next_at,
        Some(next)
    );
    assert!(undo(&b, skipped).is_err());
    undo(&b, restored.events[0]).unwrap();
    // The first line of the history still takes it back after a redo.
    let restored = undo(&b, skipped).unwrap();
    let skipped_again = undo(&b, restored.events[0]).unwrap().events[0];
    b.clock.advance(86_400_000);
    b.store.tick().unwrap();
    assert_eq!(b.store.automation_runs("TST").unwrap().len(), 1);
    let at = b.store.automations(Actor::Owner, "TST").unwrap()[0]
        .next_at
        .unwrap();
    b.clock.set(at);
    b.store.tick().unwrap();
    assert!(undo(&b, skipped_again).is_err());
    let new = &b.store.automation_runs("TST").unwrap()[0];
    let issue = new.issue.as_deref().unwrap();
    let agent = b.agent("agent-a", "test");
    b.store.claim(&agent.ctx(), issue, false, &[]).unwrap();
    b.clock.advance(86_400_000);
    b.store.tick().unwrap();
    let runs = b.store.automation_runs("TST").unwrap();
    assert_eq!(runs.len(), 2);
    assert!(!runs[0].can_undo);
    assert!(
        b.store
            .undo_automation(&owner_ctx(), id, &[new.event], None)
            .is_err()
    );
    assert!(b.store.view_issue(issue).unwrap().claim.is_some());
}

#[test]
fn a_sensitive_action_only_matches_the_words_the_owner_chose() {
    let b = Bench::quick();
    let mut new = new_issue("Review");
    new.done_means = vec!["First".into(), "Second".into()];
    let id = common::create(&b, new);
    rule(
        &b,
        "Review",
        json!({"changed":"title"}),
        json!([{"accept":"Second"}]),
    );
    set(&b, &id, Field::Title, json!("Review"), json!("Reviewed")).unwrap();
    let issue = b.store.view_issue(&id).unwrap();
    assert!(issue.done_means[0].met_at.is_none());
    assert!(issue.done_means[1].met_at.is_some());
    assert!(issue.asks.is_empty());
}

#[test]
fn an_automatic_update_keeps_the_snooze_and_uses_the_owners_fields() {
    use nonlinear_wire::{FieldKind, OwnField, Snooze};
    let b = Bench::quick();
    common::seed(
        &b,
        "test.triage",
        "UPDATE statuses SET hidden=0 WHERE kind='triage'",
    );
    let id = b.issue("Review");
    b.store.set_status(&owner_ctx(), &id, "triage").unwrap();
    b.store
        .snooze(
            &owner_ctx(),
            Snooze {
                id: id.clone(),
                until: None,
                wake: false,
                end_claim: None,
            },
        )
        .unwrap();
    let field = |name: &str| {
        b.store
            .save_field(
                &owner_ctx(),
                OwnField {
                    id: 0,
                    revision: 0,
                    team: Some("TST".into()),
                    name: name.into(),
                    kind: FieldKind::YesNo,
                    choices: vec![],
                    agents_may_set: false,
                    position: 1,
                },
            )
            .unwrap()
            .0
    };
    let checked = field("Checked");
    let kept = field("Kept");
    rule(
        &b,
        "Comment",
        json!({"changed":"title"}),
        json!([{"comment":"Updated"}]),
    );
    set(
        &b,
        &id,
        Field::Title,
        json!("Review"),
        json!("Review again"),
    )
    .unwrap();
    b.store.tick().unwrap();
    assert_eq!(b.store.snoozed().unwrap().len(), 1);
    let [_, keep, _] = [
        ("Check", checked, true),
        ("Keep", kept, true),
        ("Later", checked, false),
    ]
    .map(|(name, key, value)| {
        rule(
            &b,
            name,
            json!({"changed":"priority"}),
            json!([{"set":{"field":"own","to":{(key.to_string()):value}}}]),
        )
    });
    let follow: Automation = serde_json::from_value(json!({
        "id":0, "name":"Move", "team":"TST", "when":{"changed":"own"},
        "only_if":[{"by":{"own":checked},"is":true,"any":[true]}],
        "then":[{"set":{"field":"status","to":status(&b,"TST","todo")}}],"on":true
    }))
    .unwrap();
    b.store
        .save_automation(&owner_ctx(), None, &follow, None)
        .unwrap();
    let event = set(&b, &id, Field::Priority, json!(0), json!(2)).unwrap()[0];
    let card = row(&b, &id);
    assert_eq!(card.status_kind, "todo");
    let values = card.fields.unwrap();
    assert_eq!(values[&checked.to_string()], true);
    assert_eq!(values[&kept.to_string()], true);
    assert_eq!(b.store.snoozed().unwrap().len(), 1);
    undo(&b, event).unwrap();
    assert!(row(&b, &id).fields.unwrap_or_default().is_empty());
    assert_eq!(b.store.snoozed().unwrap().len(), 1);
    rule(&b, "Wake", json!({"changed":"title"}), json!(["wake"]));
    let event = set(&b, &id, Field::Title, json!("Review again"), json!("Open")).unwrap()[0];
    assert!(b.store.snoozed().unwrap().is_empty());
    let back = undo(&b, event).unwrap();
    assert_eq!(b.store.snoozed().unwrap().len(), 1);
    let redo = undo(&b, back.events[0]).unwrap();
    undo_last_run(&b);
    undo(&b, redo.events[0]).unwrap();
    assert_eq!(b.store.snoozed().unwrap().len(), 1);

    let other = b.issue("Another");
    for issue in [&id, &other] {
        set(&b, issue, Field::Priority, json!(0), json!(2)).unwrap();
    }
    let today: Vec<_> = b
        .store
        .automation_runs("TST")
        .unwrap()
        .iter()
        .filter(|r| r.automation == keep && r.today && r.can_undo)
        .map(|r| r.event)
        .collect();
    assert_eq!(today.len(), 2);
    b.store
        .set_field(&owner_ctx(), &id, "Kept", Some("no"))
        .unwrap();
    let undo_field = |mark| b.store.undo_automation(&owner_ctx(), keep, &today, mark);
    let Err(CoreError::ChangedSince { shown, .. }) = undo_field(None) else {
        panic!("The new value needs confirmation")
    };
    assert_eq!(row(&b, &id).fields.unwrap()[&kept.to_string()], false);
    assert_eq!(row(&b, &other).fields.unwrap()[&kept.to_string()], true);
    undo_field(Some(&shown)).unwrap();
    for issue in [&id, &other] {
        assert!(
            !row(&b, issue)
                .fields
                .unwrap()
                .contains_key(&kept.to_string())
        );
    }
}

#[test]
fn a_rule_can_set_its_own_field_without_starting_a_circle() {
    let b = Bench::quick();
    let id = b.issue("Sort");
    rule(
        &b,
        "Sort",
        json!({"changed":"priority"}),
        json!([{"set":{"field":"priority","to":1}}]),
    );
    set(&b, &id, Field::Priority, json!(0), json!(2)).unwrap();
    assert!(b.store.automations(Actor::Owner, "TST").unwrap()[0].on);
    assert_eq!(b.store.automation_runs("TST").unwrap().len(), 1);
}

/// Where it stood before is said by the next one, and that can be gone.
#[test]
fn a_change_goes_back_when_the_next_rule_lies_in_the_trash() {
    let b = Bench::quick();
    let when = || json!({"changed":"title"});
    let to = |level: i64| json!([{"set":{"field":"priority","to":level}}]);
    let first = rule(&b, "First", when(), to(1));
    let next = rule(&b, "Next", when(), to(2));
    let from = b.store.automations(Actor::Owner, "TST").unwrap()[0].clone();
    let renamed = Automation {
        name: "Another".into(),
        ..from.clone()
    };
    let saved = b
        .store
        .save_automation(&owner_ctx(), Some(&from), &renamed, Some(next))
        .unwrap();
    common::bin::trash(&b, nonlinear_core::TrashKind::Automation, next);
    b.store.undo(&owner_ctx(), saved.events[0], None).unwrap();
    let left = b.store.automations(Actor::Owner, "TST").unwrap();
    assert_eq!((left[0].id, &*left[0].name), (first, "First"));
}

#[test]
fn trash_never_takes_an_agents_work() {
    let b = Bench::quick();
    let id = b.issue("Keep");
    let a = b.agent("agent-a", "test");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    rule(
        &b,
        "Discard",
        json!({"changed":"priority"}),
        json!(["trash"]),
    );
    set(&b, &id, Field::Priority, json!(0), json!(2)).unwrap();
    assert!(b.store.view_issue(&id).unwrap().claim.is_some());
    let runs = b.store.automation_runs("TST").unwrap();
    assert!(!runs[0].can_undo && !runs[0].changes.is_empty());
}

#[test]
fn preview_sees_the_labels_that_arrived_with_the_issue() {
    let b = Bench::quick();
    common::seed(
        &b,
        "test.label",
        "INSERT INTO labels(id,name) VALUES(101,'Review')",
    );
    let rule: Automation = serde_json::from_value(json!({"id":0,"team":"TST","name":"Review",
      "when":"filed","only_if":[{"by":"label","is":true,"any":[101]}],
      "then":[{"comment":"Review"}],"on":true}))
    .unwrap();
    b.store
        .save_automation(&owner_ctx(), None, &rule, None)
        .unwrap();
    let mut issue = new_issue("With label");
    issue.labels.push("Review".into());
    let id = common::create(&b, issue);
    b.issue("Without label");
    assert_eq!(row(&b, &id).comments, 1);
    let trial = b.store.try_automation(&rule).unwrap();
    assert_eq!(trial.changed, vec![(id, "With label".into())]);
    assert_eq!(trial.not_known, 0);

    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    common::seed(
        &b,
        "test.triage",
        "UPDATE statuses SET hidden=0 WHERE kind='triage'",
    );
    let triage = Automation {
        when: nonlinear_wire::When::EntersTriage,
        only_if: vec![],
        ..rule
    };
    let triage_id = b
        .store
        .save_automation(&owner_ctx(), None, &triage, None)
        .unwrap()
        .id;
    let mut todo = new_issue("To do");
    todo.status = Some(status(&b, "TST", "todo"));
    let todo = common::create(&b, todo);
    let mut arriving = new_issue("Arriving");
    arriving.team = Some("OTH".into());
    arriving.status = Some(status(&b, "OTH", "triage"));
    let ids = vec![common::create(&b, arriving)];
    b.store
        .move_to_team(&owner_ctx(), &ids, "TST", &b.shown_all(&ids))
        .unwrap();
    assert_eq!(row(&b, &todo).comments, 0);
    let trial = b.store.try_automation(&triage).unwrap();
    let actual = b
        .store
        .automation_runs("TST")
        .unwrap()
        .into_iter()
        .filter(|r| r.automation == triage_id)
        .map(|r| (r.issue.unwrap(), r.title.unwrap()))
        .collect::<Vec<_>>();
    assert_eq!(actual.len(), 1);
    assert_eq!(trial.changed, actual);
    assert_eq!(trial.not_known, 0);
}
