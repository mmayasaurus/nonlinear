//! Projects: making one, and changing it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{empty, put_back, trash};
use common::edits::{
    add, agent_in, all_there_is, change, change_it, invalid, kinds, left, new_project,
    nothing_changes, project, row, set, status, take_back,
};
use common::{DAY, create, new_issue, seed};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    CoreError, Ctx, Edit, Field, InboxFilter, InboxKind, NewIssue, NewProject, TrashKind, What,
};
use nonlinear_wire::{CourseWhich, MilestoneForm, ProjectHealth, UpdateWords};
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
    // The owner can lead a project too, and gives it back with an undo.
    let (_, events) = left(&b, || {
        to(Field::Lead, json!("agent-a"), json!("owner")).unwrap()
    });
    assert_eq!(project(&b, id).lead.as_deref(), Some("owner"));
    take_back(&b, &events).unwrap();
    assert_eq!(project(&b, id).lead.as_deref(), Some("agent-a"));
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
    // While it is there, it can be in a milestone of that project. The way back keeps the one that doesn't show.
    let theirs = milestone(&b, other, "Theirs", None);
    set(Field::Milestone, json!(null), json!(null)).unwrap();
    let put = set(Field::Milestone, json!(null), json!(theirs.id)).unwrap();
    let back = b.store.undo(&owner_ctx(), put[0], None).unwrap();
    let again = b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(row(&b, &id).milestone, Some(theirs.id));
    b.store.undo(&owner_ctx(), again.events[0], None).unwrap();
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
fn next_finds_the_present_milestone_once_per_project() {
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };
    let work = |milestones: usize, issues: usize| {
        let b = Bench::quick();
        let agent = b.agent("agent-a", "one");
        let project = b
            .store
            .add_project(&owner_ctx(), new_project("One"))
            .unwrap();
        seed(&b, "test.milestones", &format!(
            "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<{milestones})
             INSERT INTO milestones(id,project_id,name,position) SELECT x,{project},'Part '||x,x FROM n;
             WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<{issues})
             INSERT INTO issues(team_id,number,title,status_id,board_order,created_by,created_at,
                                updated_at,status_since,project_id,milestone_id)
             SELECT 1,x,'Issue '||x,(SELECT id FROM statuses WHERE kind=CASE WHEN x<{milestones}
                THEN 'done' ELSE 'todo' END LIMIT 1),0,'owner',0,0,0,{project},
                CASE WHEN x={milestones} THEN NULL ELSE min(x,{milestones}) END FROM n;
             UPDATE teams SET next_number={issues}+1"
        ));
        let steps = Arc::new(AtomicUsize::new(0));
        let count = Arc::clone(&steps);
        b.store
            .with_reader(|c| {
                c.progress_handler(
                    1000,
                    Some(move || {
                        count.fetch_add(1000, Ordering::Relaxed);
                        false
                    }),
                )?;
                Ok(())
            })
            .unwrap();
        let next = b.store.next_with_hold(&agent.ctx(), None, 1).unwrap();
        assert_eq!(next.items[0].issue.id, format!("TST-{}", milestones + 1));
        steps.load(Ordering::Relaxed)
    };
    // Doubling both counts should cost about twice as much, not four times.
    let small = work(50, 200);
    let large = work(100, 400);
    assert!(large < 3 * small, "{small} to {large}");
}

#[test]
fn discarding_a_saved_update_keeps_its_history_and_frees_its_place() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("One"))
        .unwrap();
    let write = || {
        b.store
            .draft_update(&agent.ctx(), "One", None, ProjectHealth::OnTrack, "First")
    };
    let first = write().unwrap();
    let saved = b
        .store
        .draft_update(
            &owner_ctx(),
            "One",
            Some(first),
            ProjectHealth::OnTrack,
            "Second",
        )
        .unwrap();
    assert!(write().is_err());
    assert!(
        b.store
            .discard_update(&agent.ctx(), project, saved, None)
            .is_err()
    );
    assert!(
        b.store
            .discard_update(&owner_ctx(), project, first, None)
            .is_err()
    );
    let discard = || {
        b.store
            .discard_update(&owner_ctx(), project, saved, None)
            .unwrap()
    };
    let notice = || {
        b.store
            .inbox(InboxFilter::Happened, None, 1)
            .unwrap()
            .lines
            .remove(0)
    };
    let event = discard();
    assert!(notice().done_at.is_some());
    let draft = || b.store.project_plan(&owner_ctx(), "One").unwrap().draft;
    assert!(draft().is_none());
    b.store.undo(&owner_ctx(), event, None).unwrap();
    assert!(notice().done_at.is_none());
    assert_eq!(draft().unwrap().text, "Second");
    seed(
        &b,
        "seed",
        "UPDATE inbox SET done_at = 1 WHERE kind = 'update_drafted'",
    );
    b.store.undo(&owner_ctx(), discard(), None).unwrap();
    assert_eq!(notice().done_at, Some(1));
    let event = discard();
    let again = write().unwrap();
    assert!(b.store.undo(&owner_ctx(), event, None).is_err());
    assert_eq!(draft().unwrap().text, "First");

    // Words that weren't saved go with it, and come back with it. If it can't go, they aren't saved.
    let words = UpdateWords {
        health: ProjectHealth::AtRisk,
        text: "Third".into(),
    };
    let with = |draft| {
        b.store
            .discard_update(&owner_ctx(), project, draft, Some(&words))
    };
    assert!(with(saved).is_err());
    assert_eq!(draft().unwrap().text, "First");
    let event = with(again).unwrap();
    assert!(draft().is_none());
    b.store.undo(&owner_ctx(), event, None).unwrap();
    assert_eq!(draft().unwrap().text, "Third");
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

    let refused = b.store.draft_update(
        &elsewhere.ctx(),
        "Shop",
        None,
        ProjectHealth::OnTrack,
        "Fine.",
    );
    assert!(
        matches!(refused, Err(CoreError::NotFound(_))),
        "{refused:?}"
    );
    let stops = |text| {
        b.store
            .draft_update(&a.ctx(), "Shop", None, ProjectHealth::AtRisk, text)
            .unwrap()
    };
    let (read, draft) = (stops("The import runs."), stops("The import stops."));
    // The owner never publishes a draft that they haven't seen, nor saves over one.
    {
        let over = Some(read);
        let fine = ProjectHealth::OnTrack;
        let publish = b
            .store
            .publish_update(&owner_ctx(), shop, over, fine, "Fine.");
        assert!(invalid(publish).starts_with("The draft changed"));
        let save = b
            .store
            .draft_update(&owner_ctx(), "Shop", over, fine, "Fine.");
        assert!(invalid(save).starts_with("The draft changed"));
    }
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
    // The notice on the Mac has no issue to name, so it names the project.
    let on = "mac_notices.update_drafted";
    b.store.set_pref(&owner_ctx(), on, json!(true)).unwrap();
    let notices = b.store.worth_a_notice(0, 9).unwrap();
    assert_eq!(notices[0].title.as_deref(), Some("Shop"));
    b.store
        .publish_update(
            &owner_ctx(),
            shop,
            Some(draft),
            ProjectHealth::AtRisk,
            "The import stops.",
        )
        .unwrap();

    // The next count begins right after this one, and this one stays as it was read. What goes from one status
    // for done to another was done before.
    done(&two);
    let shipped = b
        .store
        .add_status(&owner_ctx(), "TST", "Shipped", "done")
        .unwrap();
    let from = json!(row(&b, &one).status);
    change_it(
        &b,
        What::Issue(one.clone()),
        Field::Status,
        from,
        json!(shipped),
    )
    .unwrap();
    let there = plan();
    assert_eq!((&there.draft, there.since.done), (&None, vec![two]));
    let out = &there.updates.updates[0];
    assert_eq!((&*out.drafted_by, &*out.published_by), ("agent-a", "owner"));
    assert_eq!((&out.facts.done, out.facts.added.len()), (&vec![one], 2));
    assert_eq!(there.planned.said.unwrap().health, ProjectHealth::AtRisk);
    let line = &b.store.projects(&a.ctx()).unwrap()[0];
    assert_eq!(line.health, Some(ProjectHealth::AtRisk));
}

/// A project can be shared, and wait for one that isn't. What an agent may not see is only counted.
#[test]
fn an_agent_learns_nothing_of_teams_that_it_may_not_see() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "SEC", "Secret").unwrap();
    let new = |team: &str, name: &str| {
        let new = NewProject {
            team: team.into(),
            ..new_project(name)
        };
        b.store.add_project(&owner_ctx(), new).unwrap()
    };
    let (shared, theirs) = (new("SEC", "Shared"), new("SEC", "Sealed"));
    let sql = "INSERT INTO project_teams(project_id, team_id) SELECT 1, id FROM teams WHERE prefix = 'TST'";
    seed(&b, "seed", sql);
    milestone(&b, theirs, "Sealed step", None);
    let filed = |team: &str| {
        create(
            &b,
            NewIssue {
                team: Some(team.into()),
                project: Some(shared),
                ..new_issue("One")
            },
        )
    };
    let (hidden, ours) = (filed("SEC"), filed("TST"));
    let waits = json!({"add": [theirs]});
    change_it(
        &b,
        What::Project(shared),
        Field::WaitsFor,
        json!(null),
        waits,
    )
    .unwrap();
    let a = agent_in(&b, "agent-a", &["TST"]);
    let plan = || b.store.project_plan(&a.ctx(), "Shared");
    let give = |id| {
        change_it(
            &b,
            What::Project(id),
            Field::Orchestrator,
            json!(null),
            json!(a.id),
        )
    };
    assert!(give(theirs).is_err());
    give(shared).unwrap();
    let priority = |id: &str| {
        let edit = common::edits::edit(What::Issue(id.into()), Field::Priority, json!(0), json!(1));
        b.store.edit(&a.ctx(), &[edit])
    };
    priority(&ours).unwrap();
    assert!(priority(&hidden).is_err());
    let seen = plan().unwrap();
    assert_eq!(
        (&seen.since.added, seen.since.unseen),
        (&vec![ours.clone()], 1)
    );
    assert_eq!(seen.planned.waits_for_unseen, 1);
    let brief = b.store.brief(&a.ctx(), &ours, None).unwrap();
    assert!(brief.contains("1 that you can't see"), "{brief}");
    for text in [json!(seen).to_string(), brief] {
        assert!(!text.contains("SEC") && !text.contains("Sealed"), "{text}");
    }
    // The owner sees one of another team too, and can take it off.
    let far = new("TST", "Far");
    let waits = json!({"add": [far]});
    change_it(
        &b,
        What::Project(shared),
        Field::WaitsFor,
        json!(null),
        waits,
    )
    .unwrap();
    let all = b.store.project_plan(&owner_ctx(), "Shared").unwrap();
    let others: Vec<i64> = all.others.iter().map(|one| one.project.id).collect();
    assert_eq!(
        (others, all.since.added),
        (vec![theirs, far], vec![hidden, ours])
    );

    // What lies in the trash counts nowhere, and gives nobody a way in.
    trash(&b, TrashKind::Team, "TST");
    assert!(b.store.orchestrator(shared).unwrap().is_none());
    assert!(matches!(plan(), Err(CoreError::NotFound(_))));
    let all = b.store.project_plan(&owner_ctx(), "Shared").unwrap();
    assert_eq!((all.planned.all, all.since.added.len()), (1, 1));
    let today = b.store.project_course(shared).unwrap().points;
    assert_eq!(today.last().unwrap().all, 1);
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
    assert_eq!(
        (last.all, last.done, &last.came),
        (1, 0, &vec![three.clone()])
    );
    let went: Vec<&String> = course.points.iter().flat_map(|point| &point.went).collect();
    assert_eq!(went, [&one]);
    // It was only planned all the time, so none of its weeks counts for how fast it goes.
    assert!(course.points[1..].iter().all(|point| point.rested));
    let open = b.store.project_day(shop, &first.day, CourseWhich::Open);
    assert_eq!(open.unwrap(), [one.clone(), two]);

    // One that was finished again counts once, in the week of the last time. One removed for good leaves its number.
    put_back(&b, TrashKind::Issue, &one);
    for kind in ["todo", "done"] {
        b.pass(8 * DAY);
        let from = json!(row(&b, &one).status);
        set(&one, Field::Status, from, json!(status(&b, "TST", kind)));
    }
    trash(&b, TrashKind::Issue, &three);
    empty(&b, &[(TrashKind::Issue, &three)]);
    let course = b.store.project_course(shop).unwrap();
    let went: Vec<_> = course.points.iter().map(|point| point.went.len()).collect();
    assert_eq!((went.iter().sum::<usize>(), went.last()), (1, Some(&1)));
    assert_eq!(course.emptied, 1);
    // The weeks before the project began don't count. Active weeks keep
    // counting even when they no longer fit on the chart.
    assert_eq!(course.whole_weeks, 0);
    change_it(
        &b,
        What::Project(shop),
        Field::State,
        json!("planned"),
        json!("started"),
    )
    .unwrap();
    b.clock.advance(27 * 7 * DAY);
    let course = b.store.project_course(shop).unwrap();
    assert!(course.whole_weeks >= 26);
    assert!(course.points.len() <= 27);
    // The clock is put back to before all of that. It still stands as it does now.
    b.clock.set(1_600_000_000_000);
    let course = b.store.project_course(shop).unwrap();
    assert_eq!((course.points[0].all, course.points[0].done), (1, 1));
}

/// The milestone of the project before stays on the issue and doesn't show there. So nobody sees it when an undo
/// takes it for another one.
#[test]
fn an_undo_never_loses_a_milestone_that_does_not_show() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let add_one = |name| {
        b.store
            .add_project(&owner_ctx(), new_project(name))
            .unwrap()
    };
    let (one, two) = (add_one("One"), add_one("Two"));
    let first = milestone(&b, one, "First", None);
    let next = milestone(&b, one, "Next", None);
    let far = milestone(&b, two, "Far", None);
    let id = create(&b, new_issue("An issue"));
    let set = |field, to: Value| {
        let now = row(&b, &id);
        let from = match field {
            Field::Project => json!(now.project),
            _ => json!(now.milestone),
        };
        change_it(&b, What::Issue(id.clone()), field, from, to).unwrap()[0]
    };
    let undo = |event| b.store.undo(&owner_ctx(), event, None);
    set(Field::Project, json!(one));
    let put_first = set(Field::Milestone, json!(first.id));
    set(Field::Project, json!(two));
    let put_far = set(Field::Milestone, json!(far.id));
    set(Field::Project, json!(null));
    // The second one was chosen since, and would go. The question names both.
    match undo(put_first) {
        Err(CoreError::ChangedSince { changed, .. }) => {
            let far = (changed[0].now.as_deref(), changed[0].by.as_deref());
            assert_eq!(far, (Some("Far"), Some("owner")));
        }
        other => panic!("{other:?}"),
    }
    undo(put_far).unwrap();
    set(Field::Project, json!(one));
    assert_eq!(row(&b, &id).milestone, Some(first.id));

    // Nobody chose another one since, so nobody is asked.
    let put_next = set(Field::Milestone, json!(next.id));
    set(Field::Project, json!(two));
    undo(put_next).unwrap();
    set(Field::Project, json!(one));
    assert_eq!(row(&b, &id).milestone, Some(first.id));

    // Nor is it lost on the way to another team and back, if there was another one meanwhile.
    let third = NewProject {
        team: "OTH".into(),
        ..new_project("Third")
    };
    let third = b.store.add_project(&owner_ctx(), third).unwrap();
    let theirs = milestone(&b, third, "Theirs", None);
    let ids = [id.clone()];
    let moved = b
        .store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    let there = moved.issues[0].to.clone();
    let put = |field, from: Value, to: Value| {
        change_it(&b, What::Issue(there.clone()), field, from, to).unwrap()
    };
    put(Field::Project, json!(null), json!(third));
    put(Field::Milestone, json!(null), json!(theirs.id));
    put(Field::Project, json!(third), json!(null));
    let Err(CoreError::ChangedSince { changed, shown }) = undo(moved.events[0]) else {
        panic!("nobody was asked")
    };
    let asked: Vec<_> = changed.iter().map(|one| one.now.as_deref()).collect();
    assert_eq!(asked, [Some("Theirs")]);
    b.store
        .undo(&owner_ctx(), moved.events[0], Some(&shown))
        .unwrap();
    assert_eq!(row(&b, &id).milestone, Some(first.id));
    // Going back is coming in again, for whoever counts since the last update.
    let since = b.store.project_plan(&owner_ctx(), "One").unwrap().since;
    assert_eq!(since.added, [id.as_str()]);

    // What was removed for good doesn't come back as a number that means nothing.
    let cleared = set(Field::Milestone, json!(null));
    trash(&b, TrashKind::Milestone, first.id);
    empty(&b, &[(TrashKind::Milestone, &first.id)]);
    let refused = undo(cleared).unwrap_err();
    assert!(
        refused.to_string().contains("removed for good"),
        "{refused}"
    );
}

/// Taking the restoration of a project back puts all of it into Trash, also what is new in it.
#[test]
fn new_milestones_are_named_before_their_project_goes_again() {
    let b = Bench::quick();
    let id = b
        .store
        .add_project(&owner_ctx(), new_project("Shop"))
        .unwrap();
    milestone(&b, id, "There before", None);
    trash(&b, TrashKind::Project, id);
    let ((), events) = left(&b, || put_back(&b, TrashKind::Project, id));
    milestone(&b, id, "New one", None);
    let Err(CoreError::ChangedSince { changed, .. }) =
        b.store.undo(&owner_ctx(), events[0].id, None)
    else {
        panic!("nobody was asked")
    };
    let now = changed[0].now.as_deref().unwrap_or_default();
    assert!(now.contains("New one") && !now.contains("before"), "{now}");
}

/// Such a notice has no issue, and doesn't show while its project lies in the trash.
#[test]
fn a_notice_of_a_restored_project_stays_unread_until_somebody_saw_it() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b
        .store
        .add_project(&owner_ctx(), new_project("Shop"))
        .unwrap();
    let fine = ProjectHealth::OnTrack;
    b.store
        .draft_update(&a.ctx(), "Shop", None, fine, "It goes on.")
        .unwrap();
    let number = id.to_string();
    b.store
        .add_project(&owner_ctx(), new_project(&number))
        .unwrap();
    trash(&b, TrashKind::Project, id);
    // A late save by number must not become a draft on the namesake.
    let late = b
        .store
        .draft_update(&owner_ctx(), &number, None, fine, "Still going.");
    assert!(matches!(late, Err(CoreError::NotFound(_))));
    let page = b.store.inbox(InboxFilter::Happened, None, 9).unwrap();
    put_back(&b, TrashKind::Project, id);
    let all = |page_at| nonlinear_wire::ReadLines::All { page_at };
    assert_eq!(b.store.mark_read(&owner_ctx(), &all(page.at)).unwrap(), 0);
    let page = b.store.inbox(InboxFilter::Happened, None, 9).unwrap();
    assert_eq!(b.store.mark_read(&owner_ctx(), &all(page.at)).unwrap(), 1);
}

/// What else happened to the projects of an initiative is no part of what an undo takes back.
#[test]
fn a_change_of_an_initiative_goes_back_around_a_project_in_the_trash() {
    let b = Bench::quick();
    let add_one = |name| {
        b.store
            .add_project(&owner_ctx(), new_project(name))
            .unwrap()
    };
    let (one, two, three) = (add_one("One"), add_one("Two"), add_one("Three"));
    let there = || {
        let all = b.store.roadmap(nonlinear_core::Actor::Owner).unwrap();
        all.initiatives[0].clone()
    };
    let save = |from: Option<&nonlinear_wire::Initiative>, name: &str, projects: Vec<i64>| {
        let to = nonlinear_wire::Initiative {
            id: from.map_or(0, |from| from.id),
            name: name.into(),
            goal: String::new(),
            parent: None,
            projects,
        };
        b.store.save_initiative(&owner_ctx(), from, &to).unwrap()[0]
    };
    save(None, "Goal", vec![one, two]);
    let change = save(Some(&there()), "Another", vec![one, two, three]);
    trash(&b, TrashKind::Project, two);
    trash(&b, TrashKind::Project, three);
    b.store.undo(&owner_ctx(), change, None).unwrap();
    assert_eq!((&*there().name, there().projects), ("Goal", vec![one]));
    put_back(&b, TrashKind::Project, two);
    put_back(&b, TrashKind::Project, three);
    assert_eq!(there().projects, [one, two]);
}

#[test]
fn a_draft_goes_by_the_project_setting() {
    use nonlinear_wire::{Bell, BellTarget, InboxFilter};
    for level in [Bell::Nothing, Bell::NeedsMe, Bell::Everything] {
        let b = Bench::quick();
        let agent = b.agent("agent-a", "one");
        let project = b
            .store
            .add_project(&owner_ctx(), new_project("One"))
            .unwrap();
        b.store
            .set_bell(&owner_ctx(), &BellTarget::Project(project), level)
            .unwrap();
        b.store
            .draft_update(&agent.ctx(), "One", None, ProjectHealth::OnTrack, "First")
            .unwrap();
        let lines = b
            .store
            .inbox(InboxFilter::Happened, None, 10)
            .unwrap()
            .lines;
        assert_eq!(lines.len(), usize::from(level == Bell::Everything));
        assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), lines.len());
        if level == Bell::Everything {
            assert_eq!(lines[0].reason.as_deref(), Some("In One"));
        }
    }
}

#[test]
fn each_author_keeps_a_draft_and_only_the_author_or_owner_can_correct_a_publication() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let other = b.agent("agent-b", "two");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("One"))
        .unwrap();
    let fine = ProjectHealth::OnTrack;
    let at_risk = ProjectHealth::AtRisk;
    let write = |by: &Ctx, over, words| b.store.draft_update(by, "One", over, fine, words);
    let first = write(&a.ctx(), None, "First").unwrap();
    let second = write(&other.ctx(), None, "Second").unwrap();
    let mine = write(&owner_ctx(), None, "Mine").unwrap();
    let plan = |by: &Ctx| b.store.project_plan(by, "One").unwrap();
    let view = plan(&owner_ctx());
    assert_eq!(view.draft.unwrap().id, mine);
    assert_eq!(view.other_drafts.len(), 2);
    let view = plan(&a.ctx());
    assert_eq!(view.draft.unwrap().id, first);
    assert!(view.other_drafts.is_empty());
    assert!(write(&a.ctx(), Some(second), "Wrong").is_err());
    // Another session of the same agent has to read the draft before it writes over it.
    let later = Ctx {
        session: Some("another".into()),
        request_id: None,
        ..a.ctx()
    };
    assert!(write(&later, None, "Unread").is_err());
    let first = write(&later, Some(first), "First").unwrap();
    let publish = |draft, text| {
        b.store
            .publish_update(&owner_ctx(), project, Some(draft), fine, text)
            .unwrap()
    };
    let older = publish(second, "Second");
    let newest = publish(first, "First");
    let current = || plan(&owner_ctx()).updates.updates.remove(0);
    let out = current();
    assert_eq!(out.id, newest);
    assert_eq!(
        b.store.project_updates(project, newest).unwrap().updates[0].id,
        older
    );
    let correct =
        |by: &Ctx, version, words| b.store.edit_update(by, "One", version, at_risk, words);
    assert!(matches!(
        correct(&other.ctx(), out.revision, "Wrong"),
        Err(CoreError::Forbidden(_))
    ));
    let revision = correct(&a.ctx(), out.revision, "Corrected").unwrap();
    assert!(correct(&owner_ctx(), out.revision, "Stale").is_err());
    let changed = current();
    let [was] = &changed.previous[..] else {
        panic!("{:?}", changed.previous);
    };
    assert_eq!(
        (was.health, &*was.text, changed.versions),
        (fine, "First", 1)
    );
    // The owner hears of it, and the notice names the update that was corrected.
    let told = || {
        let lines = b.store.inbox(InboxFilter::Happened, None, 9).unwrap().lines;
        lines
            .into_iter()
            .filter(|line| line.update.is_some())
            .collect::<Vec<_>>()
    };
    let lines = told();
    assert_eq!(lines.len(), 1);
    assert_eq!(
        (
            lines[0].kind,
            lines[0].project,
            lines[0].update,
            &lines[0].by,
            &lines[0].text
        ),
        (
            InboxKind::UpdateDrafted,
            Some(project),
            Some(out.id),
            &Some("agent-a".into()),
            &Some("Corrected".into())
        )
    );
    assert_eq!(changed.at, out.at);
    assert_eq!(changed.facts, out.facts);
    assert_eq!(plan(&owner_ctx()).planned.said.unwrap().health, at_risk);
    let edit = correct(&owner_ctx(), revision, "Reviewed").unwrap();
    b.store.undo(&owner_ctx(), edit, None).unwrap();
    let again = current();
    assert_eq!(again.text, "Corrected");
    assert_eq!((again.previous.len(), again.versions), (3, 3));
    for words in ["Four", "Five", "Six", "Seven"] {
        correct(&owner_ctx(), current().revision, words).unwrap();
    }
    // The first few come along, and the others when somebody asks for them.
    let many = current();
    assert_eq!((many.previous.len(), many.versions), (5, 7));
    let older = b
        .store
        .update_versions(many.id, many.previous[4].id)
        .unwrap();
    let older: Vec<&str> = older.iter().map(|one| &*one.text).collect();
    assert_eq!(older, ["Corrected", "First"]);
    // What the owner corrects makes no notice.
    assert_eq!(told().len(), 1);
    assert_eq!(plan(&owner_ctx()).draft.unwrap().id, mine);
}

#[test]
fn each_change_to_an_update_goes_back_one_after_the_other() {
    let b = Bench::quick();
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("One"))
        .unwrap();
    let fine = ProjectHealth::OnTrack;
    let plan = || b.store.project_plan(&owner_ctx(), "One").unwrap();
    let undo = |event| b.store.undo(&owner_ctx(), event, None).unwrap().events;
    let save = |over, text| {
        b.store
            .draft_update(&owner_ctx(), "One", over, fine, text)
            .unwrap()
    };
    let text = || plan().draft.map(|draft| draft.text);
    let first = save(None, "First");
    let second = save(Some(first), "Second");
    let back = undo(second);
    assert_eq!(text().as_deref(), Some("First"));
    let gone = undo(first);
    assert_eq!(text(), None);
    // And there again, in the same order.
    undo(gone[0]);
    undo(back[0]);
    assert_eq!(text().as_deref(), Some("Second"));
    let draft = plan().draft.unwrap().id;
    // Words that came since are never written over.
    let newer = save(Some(draft), "Newer");
    assert!(b.store.undo(&owner_ctx(), second, None).is_err());
    // Nor is a choice of the same words again.
    let newer = save(Some(newer), "Second");
    assert!(b.store.undo(&owner_ctx(), second, None).is_err());
    assert_eq!(plan().draft.unwrap().id, newer);

    b.store
        .publish_update(&owner_ctx(), project, Some(newer), fine, "One")
        .unwrap();
    let out = || plan().updates.updates.remove(0);
    let correct = |text| {
        b.store
            .edit_update(&owner_ctx(), "One", out().revision, fine, text)
            .unwrap()
    };
    let (two, three) = (correct("Two"), correct("Three"));
    undo(three);
    undo(two);
    assert_eq!(out().text, "One");
}
