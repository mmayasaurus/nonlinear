//! Projects: making one, and changing it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::edits::{
    add, all_there_is, change, change_it, invalid, kinds, left, new_project, nothing_changes,
    project, row, set, take_back,
};
use common::{create, new_issue, seed};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Edit, Field, NewProject, What};
use serde_json::{Value, json};

#[test]
fn a_project_is_made_and_changed() {
    let b = Bench::quick();
    let (a, _) = (b.agent("agent-a", "one"), b.agent("agent-b", "one"));
    let new = NewProject {
        goal: "To be done.".into(),
        color: Some("plum".into()),
        state: Some("started".into()),
        priority: 2,
        lead: Some("AGENT-A".into()),
        starts_on: Some("2026-12-01".into()),
        due_on: Some("2027-01-31".into()),
        ..new_project("  A project ")
    };
    let ctx = owner_ctx();
    let (id, events) = left(&b, || b.store.add_project(&ctx, new.clone()).unwrap());
    assert_eq!(kinds(&events), ["project.add"]);
    // Asked twice it is there once.
    assert_eq!(b.store.add_project(&ctx, new).unwrap(), id);
    let there = serde_json::to_value(project(&b, id)).unwrap();
    assert_eq!(
        there,
        json!({
            "id": id, "team": "TST", "name": "A project", "goal": "To be done.", "color": "plum",
            "state": "started", "priority": 2, "labels": [], "lead": "agent-a",
            "starts_on": "2026-12-01", "due_on": "2027-01-31", "health": null, "agreement": "",
            "orchestrator": null, "shown_name": null,
        })
    );
    let refused = |change: &dyn Fn(&mut NewProject)| {
        let mut new = new_project("Another");
        change(&mut new);
        let error = nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.add_project(ctx, new.clone())
        });
        error.to_string()
    };
    assert_eq!(
        refused(&|new| new.name = " ".into()),
        "A name can't be empty."
    );
    assert!(refused(&|new| new.team = "NO".into()).contains("no team with the prefix"));
    assert!(refused(&|new| new.state = Some("over".into())).starts_with("The state has to be "));
    assert!(refused(&|new| new.due_on = Some("soon".into())).starts_with("The due date has to"));
    assert!(refused(&|new| new.priority = 5).contains("0 to 4"));
    let nobody = "There's nobody called \"agent-x\" in the crew.";
    assert_eq!(refused(&|new| new.lead = Some("agent-x".into())), nobody);
    let refused = b.store.add_project(&a.ctx(), new_project("Mine"));
    assert!(
        matches!(refused, Err(CoreError::Forbidden(_))),
        "{refused:?}"
    );

    // Who gives out the work, and what they are called there.
    let to = |field, from: Value, to: Value| change_it(&b, What::Project(id), field, from, to);
    assert_eq!(
        invalid(to(Field::ShownName, json!(null), json!("The boss"))),
        "Nobody gives out the work of the project \"A project\" yet. Choose who does first."
    );
    let both = Edit {
        what: What::Project(id),
        changes: vec![
            change(Field::ShownName, json!(null), json!("The boss")),
            change(Field::Orchestrator, json!(null), json!("agent-a")),
        ],
    };
    b.store.edit(&owner_ctx(), &[both]).unwrap();
    let who = |b: &Bench| (project(b, id).orchestrator, project(b, id).shown_name);
    assert_eq!(who(&b), (Some("agent-a".into()), Some("The boss".into())));
    // It is held to what every other name is.
    let unreadable = to(Field::ShownName, json!("The boss"), json!("a\nb"));
    assert!(invalid(unreadable).starts_with("A name "));
    // Somebody else isn't called by that name.
    let (_, events) = left(&b, || {
        to(Field::Orchestrator, json!("agent-a"), json!("agent-b")).unwrap()
    });
    assert_eq!(who(&b), (Some("agent-b".into()), None));
    take_back(&b, &events).unwrap();
    assert_eq!(who(&b), (Some("agent-a".into()), Some("The boss".into())));
    assert_eq!(
        invalid(to(Field::Lead, json!("agent-a"), json!("owner"))),
        "Only a crew member can be chosen for that, not the owner."
    );
    // By name, also when somebody isn't in the crew any more.
    seed(
        &b,
        "seed",
        &format!("UPDATE crew SET trashed_at = 1 WHERE id = {}", a.id),
    );
    to(Field::Lead, json!("agent-a"), json!("agent-b")).unwrap();
    assert_eq!(
        invalid(to(Field::Lead, json!("agent-b"), json!("agent-a"))),
        "\"agent-a\" isn't in the crew any more. Choose somebody else."
    );

    to(Field::Orchestrator, json!("agent-a"), json!("agent-b")).unwrap();
    assert_eq!(
        invalid(to(Field::Orchestrator, json!("agent-b"), json!("agent-a"))),
        "\"agent-a\" isn't in the crew any more. Choose somebody else."
    );

    let mut led = new_project("Led by nobody any more");
    led.lead = Some("agent-a".into());
    assert_eq!(
        invalid(b.store.add_project(&owner_ctx(), led)),
        "\"agent-a\" isn't in the crew any more. Choose somebody else."
    );

    // An issue goes into a project of its own team only.
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut new = new_issue("Theirs");
    new.team = Some("OTH".into());
    let theirs = create(&b, new);
    let refused = set(&b, &theirs, Field::Project, json!(null), json!(id)).unwrap_err();
    assert_eq!(
        refused.to_string(),
        "The project \"A project\" belongs to another team than OTH-1."
    );
    // Nor into one in the trash.
    let ours = b.issue("Ours");
    seed(&b, "seed", "UPDATE projects SET trashed_at = 1");
    let refused = set(&b, &ours, Field::Project, json!(null), json!(id)).unwrap_err();
    assert_eq!(
        refused.to_string(),
        "The project \"A project\" is in the trash."
    );
}

/// A project has labels as an issue does, and only those of its own team or of all.
#[test]
fn a_project_has_labels() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let id = b
        .store
        .add_project(&owner_ctx(), new_project("A project"))
        .unwrap();
    let to = |from: Value, to: Value| change_it(&b, What::Project(id), Field::Labels, from, to);
    let (_, events) = left(&b, || {
        to(json!(null), add(json!(["Size › Big", "Red"]))).unwrap()
    });
    assert_eq!(
        kinds(&events),
        ["label.create", "label.create", "project.labels"]
    );
    assert_eq!(events[2].after["project"], json!(id));
    let labels = || project(&b, id).labels;
    let [big, red] = labels()[..] else { panic!() };
    // Nobody has seen the one that would go.
    let error = to(add(json!([])), add(json!(["Size › Small"]))).unwrap_err();
    assert!(matches!(error, CoreError::Changed { .. }), "{error:?}");
    let before = all_there_is(&b);
    let (_, events) = left(&b, || {
        to(add(json!([big])), add(json!(["Size › Small"]))).unwrap()
    });
    let small = labels()[1];
    assert_eq!(labels(), [red, small]);
    assert_eq!(
        events[1].before["fields"]["labels"],
        json!({ "add": [big], "remove": [small] })
    );
    take_back(&b, &events).unwrap();
    assert_eq!(before["project_labels"], all_there_is(&b)["project_labels"]);
    assert_eq!(labels(), [big, red]);
    // Nothing of this is on an issue of the same number.
    let issue = b.issue("An issue");
    assert_eq!(row(&b, &issue).labels, [0; 0]);

    let theirs = create(&b, {
        let mut new = new_issue("Theirs");
        new.team = Some("OTH".into());
        new.labels = vec!["Theirs".into()];
        new
    });
    let theirs = row(&b, &theirs).labels[0];
    let refused = invalid(to(json!(null), add(json!([theirs]))));
    assert_eq!(
        refused,
        "The label \"Theirs\" belongs to the team OTH. A project of another team can't have it."
    );
    let many: Vec<String> = (0..49).map(|n| format!("Label {n}")).collect();
    let refused = invalid(to(json!(null), add(json!(many))));
    assert!(
        refused.starts_with("A project can have 50 labels at most"),
        "{refused}"
    );
    // One in the trash doesn't show any more.
    seed(
        &b,
        "seed",
        &format!("UPDATE labels SET trashed_at = 1 WHERE id = {red}"),
    );
    assert_eq!(labels(), [big]);
}
