//! Projects: making one, and changing it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{put_back, trash};
use common::edits::{
    add, agent_in, all_there_is, change, change_it, invalid, kinds, left, new_project,
    nothing_changes, project, row, set, status, take_back,
};
use common::{DAY, create, new_issue, seed};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    CoreError, Edit, Field, InboxFilter, InboxKind, NewIssue, NewProject, TrashKind, What,
};
use nonlinear_wire::{CourseWhich, MilestoneForm, ProjectHealth};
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
        "The project \"A project\" is in Trash."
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

fn milestone(b: &Bench, project: i64, name: &str, due: Option<&str>) -> MilestoneForm {
    let mut form = MilestoneForm {
        project,
        name: name.into(),
        due_on: due.map(str::to_owned),
        ..MilestoneForm::default()
    };
    form.id = b
        .store
        .save_milestone(&owner_ctx(), None, &form, None)
        .unwrap()
        .id;
    form
}

#[test]
fn an_issue_is_in_a_milestone_of_its_own_project_only() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let add_one = |name| {
        b.store
            .add_project(&owner_ctx(), new_project(name))
            .unwrap()
    };
    let (shop, other) = (add_one("Shop"), add_one("Other"));
    let plan = || b.store.project_plan(&owner_ctx(), "shop").unwrap().planned;
    let names = || {
        plan()
            .milestones
            .into_iter()
            .map(|one| one.name)
            .collect::<Vec<_>>()
    };
    let first = milestone(&b, shop, "First", None);
    let second = milestone(&b, shop, "Second", Some("2027-02-28"));
    // The second one goes before the first, and undo puts it back behind it.
    let ordered = b
        .store
        .save_milestone(&owner_ctx(), Some(&second), &second, Some(first.id))
        .unwrap();
    assert_eq!(names(), ["Second", "First"]);
    b.store.undo(&owner_ctx(), ordered.events[0], None).unwrap();
    assert_eq!(names(), ["First", "Second"]);

    let id = create(&b, new_issue("One"));
    let set =
        |field, from: Value, to: Value| change_it(&b, What::Issue(id.clone()), field, from, to);
    assert!(
        invalid(set(Field::Milestone, json!(null), json!(first.id))).contains("another project")
    );
    set(Field::Project, json!(null), json!(shop)).unwrap();
    set(Field::Milestone, json!(null), json!(first.id)).unwrap();
    assert_eq!(row(&b, &id).milestone, Some(first.id));
    assert_eq!((plan().milestones[0].all, plan().all), (1, 1));

    // It leaves the milestone with its project, and one undo brings back both.
    let moved = set(Field::Project, json!(shop), json!(other)).unwrap();
    assert_eq!(
        (row(&b, &id).milestone, plan().milestones[0].all),
        (None, 0)
    );
    b.store.undo(&owner_ctx(), moved[0], None).unwrap();
    assert_eq!(row(&b, &id).milestone, Some(first.id));

    // In the trash it shows nowhere. Its issues stay, and are in it again once it is back.
    trash(&b, TrashKind::Milestone, first.id);
    assert_eq!(
        (row(&b, &id).milestone, names()),
        (None, vec!["Second".to_owned()])
    );
    put_back(&b, TrashKind::Milestone, first.id);
    assert_eq!(row(&b, &id).milestone, Some(first.id));

    // An agent puts an issue into one, and doesn't change the milestones.
    let mine = b
        .store
        .create_issue(&a.ctx(), new_issue("Two"), false)
        .unwrap();
    let edit = Edit {
        what: What::Issue(mine.clone()),
        changes: vec![
            change(Field::Milestone, json!(null), json!(second.id)),
            change(Field::Project, json!(null), json!(shop)),
        ],
    };
    b.store.edit(&a.ctx(), &[edit]).unwrap();
    assert_eq!(row(&b, &mine).milestone, Some(second.id));
    let refused = b.store.save_milestone(&a.ctx(), None, &first, None);
    assert!(
        matches!(refused, Err(CoreError::Forbidden(_))),
        "{refused:?}"
    );

    // Projects never wait in a circle, and what waits is offered last.
    let waits = |of, on| {
        change_it(
            &b,
            What::Project(of),
            Field::WaitsFor,
            json!(null),
            json!({"add": [on]}),
        )
    };
    waits(shop, other).unwrap();
    assert_eq!(plan().waits_for, [other]);
    assert!(invalid(waits(other, shop)).contains("Other → Shop → Other"));
    let free = create(&b, new_issue("Three"));
    let next = b.store.next(&a.ctx(), None, 0).unwrap();
    let ids: Vec<_> = next.iter().map(|one| one.issue.id.as_str()).collect();
    assert_eq!(ids, [free.as_str(), &id, &mine]);
}

#[test]
fn an_agent_drafts_an_update_and_the_owner_publishes_it() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "ELSE", "Elsewhere").unwrap();
    let a = b.agent("agent-a", "one");
    let elsewhere = agent_in(&b, "agent-b", &["ELSE"]);
    let shop = b
        .store
        .add_project(&owner_ctx(), new_project("Shop"))
        .unwrap();
    let of_shop = |title: &str| NewIssue {
        project: Some(shop),
        ..new_issue(title)
    };
    let (one, two) = (create(&b, of_shop("One")), create(&b, of_shop("Two")));
    let done = |id: &str| {
        let from = row(&b, id).status;
        let to = json!(status(&b, "TST", "done"));
        change_it(&b, What::Issue(id.into()), Field::Status, json!(from), to).unwrap();
    };
    done(&one);
    let plan = || {
        b.store
            .project_plan(&owner_ctx(), &shop.to_string())
            .unwrap()
    };
    assert_eq!(
        (plan().since.done, plan().since.added.len()),
        (vec![one.clone()], 2)
    );

    let refused = b
        .store
        .draft_update(&elsewhere.ctx(), "Shop", ProjectHealth::OnTrack, "Fine.");
    assert!(
        matches!(refused, Err(CoreError::NotFound(_))),
        "{refused:?}"
    );
    let draft = b
        .store
        .draft_update(&a.ctx(), "Shop", ProjectHealth::AtRisk, "The import stops.")
        .unwrap();
    let refused =
        b.store
            .publish_update(&a.ctx(), shop, Some(draft), ProjectHealth::OnTrack, "Fine.");
    assert!(
        matches!(refused, Err(CoreError::Forbidden(_))),
        "{refused:?}"
    );
    let line = &b.store.inbox(InboxFilter::Happened, None, 1).unwrap().lines[0];
    assert_eq!(
        (line.kind, line.project),
        (InboxKind::UpdateDrafted, Some(shop))
    );
    // The owner never publishes over a draft that they haven't seen.
    invalid(
        b.store
            .publish_update(&owner_ctx(), shop, None, ProjectHealth::OnTrack, "Fine."),
    );
    b.store
        .publish_update(
            &owner_ctx(),
            shop,
            Some(draft),
            ProjectHealth::AtRisk,
            "The import stops.",
        )
        .unwrap();

    // The next count begins right after this one, and this one stays as it was read.
    done(&two);
    let there = plan();
    assert_eq!((&there.draft, there.since.done), (&None, vec![two]));
    let out = &there.updates[0];
    assert_eq!((&*out.drafted_by, &*out.published_by), ("agent-a", "owner"));
    assert_eq!((&out.facts.done, out.facts.added.len()), (&vec![one], 2));
    assert_eq!(there.planned.said.unwrap().health, ProjectHealth::AtRisk);
    let line = &b.store.projects(&a.ctx()).unwrap()[0];
    assert_eq!(line.health, Some(ProjectHealth::AtRisk));
}

/// Nobody would see that a line of the graph is wrong: nothing else shows how it was.
#[test]
fn an_earlier_day_is_as_it_was_then() {
    let b = Bench::quick();
    let add_one = |name| {
        b.store
            .add_project(&owner_ctx(), new_project(name))
            .unwrap()
    };
    let (shop, other) = (add_one("Shop"), add_one("Other"));
    let of_shop = |title: &str| NewIssue {
        project: Some(shop),
        ..new_issue(title)
    };
    let (one, two) = (create(&b, of_shop("One")), create(&b, of_shop("Two")));
    let set = |id: &str, field, from: Value, to: Value| {
        change_it(&b, What::Issue(id.into()), field, from, to).unwrap()
    };
    b.pass(10 * DAY);
    set(
        &one,
        Field::Status,
        json!(row(&b, &one).status),
        json!(status(&b, "TST", "done")),
    );
    b.pass(10 * DAY);
    set(&two, Field::Project, json!(shop), json!(other));
    let three = create(&b, of_shop("Three"));
    trash(&b, TrashKind::Issue, &one);

    let course = b.store.project_course(shop).unwrap();
    let (first, last) = (&course.points[0], course.points.last().unwrap());
    assert_eq!((first.all, first.begun, first.done), (2, Some(0), 0));
    assert_eq!((last.all, last.done, &last.came), (1, 0, &vec![three]));
    let went: Vec<&String> = course.points.iter().flat_map(|point| &point.went).collect();
    assert_eq!(went, [&one]);
    // It was only planned all the time, so none of its weeks counts for how fast it goes.
    assert!(course.points[1..].iter().all(|point| point.rested));
    let open = b.store.project_day(shop, &first.day, CourseWhich::Open);
    assert_eq!(open.unwrap(), [one, two]);
}
