//! The owner's automations share the change, but never get to refuse it.
#![allow(clippy::unwrap_used)]
mod common;
use common::{
    edits::{row, set, status},
    new_issue,
};
use nonlinear_core::{
    Field,
    testing::{Bench, owner_ctx},
};
use nonlinear_wire::Automation;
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
    b.store.undo(&owner_ctx(), event, None).unwrap();
    let r = row(&b, &id);
    assert_eq!(
        (r.title.as_str(), r.priority, r.comments),
        ("Original", 0, 0)
    );
    // Undo from the run log first, then take the original edit back.
    let event = set(&b, &id, Field::Title, json!("Original"), json!("Again")).unwrap()[0];
    let run = &b.store.automation_runs("TST").unwrap()[0];
    b.store
        .undo_automation(&owner_ctx(), run.automation, &[run.event])
        .unwrap();
    b.store.undo(&owner_ctx(), event, None).unwrap();
    assert_eq!(row(&b, &id).title, "Original");
    rule(&b, "Discard", json!({"changed":"title"}), json!(["trash"]));
    let changed = set(&b, &id, Field::Title, json!("Original"), json!("Discarded")).unwrap()[0];
    b.store.undo(&owner_ctx(), changed, None).unwrap();
    let r = row(&b, &id);
    assert_eq!((r.title.as_str(), r.priority), ("Original", 0));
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
    assert!(!b.store.automations("TST").unwrap()[0].on);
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
        .try_automation(&b.store.automations("TST").unwrap()[1])
        .unwrap();
    assert_eq!(trial.changed.len(), 2);
    let runs = b.store.automation_runs("TST").unwrap();
    assert!(runs[0].can_undo);
    b.store
        .undo_automation(&owner_ctx(), good, &[runs[0].event])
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
}

#[test]
fn a_circle_stops_both_rules_and_each_failure_is_told_once() {
    let b = Bench::quick();
    let id = b.issue("Circle");
    rule(
        &b,
        "First",
        json!({"changed":"title"}),
        json!([{"set":{"field":"priority","to":1}}]),
    );
    rule(
        &b,
        "Second",
        json!({"changed":"priority"}),
        json!([{"set":{"field":"title","to":"Again"}}]),
    );
    set(&b, &id, Field::Title, json!("Circle"), json!("Start")).unwrap();
    assert!(
        b.store
            .automations("TST")
            .unwrap()
            .iter()
            .all(|one| !one.on)
    );
    set(&b, &id, Field::Title, json!("Again"), json!("End")).unwrap();
    assert_eq!(
        b.store
            .read(|conn| Ok(conn.query_row(
                "SELECT count(*) FROM inbox WHERE kind='automation'",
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
    let b = Bench::quick();
    let template = IssueTemplate {
        team: Some("TST".into()),
        name: "Review".into(),
        shape: IssueShape {
            title: "Check the list".into(),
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
        json!({"clock":{"every":"day","at":"09:00","template":template}}),
        json!([]),
    );
    b.clock.advance(4 * 86_400_000);
    b.store.tick().unwrap();
    b.store.tick().unwrap();
    let runs = b.store.automation_runs("TST").unwrap();
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].title.as_deref(), Some("Check the list"));
    let next = b.store.automations("TST").unwrap()[0].next_at.unwrap();
    b.store.skip_automation(&owner_ctx(), id, next).unwrap();
    assert!(b.store.skip_automation(&owner_ctx(), id, next).is_err());
    b.clock.advance(86_400_000);
    b.store.tick().unwrap();
    assert_eq!(b.store.automation_runs("TST").unwrap().len(), 1);
}

#[test]
fn a_sensitive_action_only_matches_the_words_the_owner_chose() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "test");
    let mut new = new_issue("Review");
    new.done_means = vec!["First".into(), "Second".into()];
    let id = common::create(&b, new);
    b.store.ask(&a.ctx(), common::question(&id)).unwrap();
    rule(
        &b,
        "Review",
        json!({"changed":"title"}),
        json!([{"accept":"Second"},{"answer":{"question":"Which one?","text":"The second."}}]),
    );
    set(&b, &id, Field::Title, json!("Review"), json!("Reviewed")).unwrap();
    let issue = b.store.view_issue(&id).unwrap();
    assert!(issue.done_means[0].met_at.is_none());
    assert!(issue.done_means[1].met_at.is_some());
    assert!(
        issue.asks[0]
            .answer
            .as_deref()
            .is_some_and(|s| s.contains("The second.") && s.contains("Review"))
    );
}
