//! Every change that an edit can make, once each, for the walk through everything that
//! can happen.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use std::cell::Cell;

use nonlinear_core::testing::{Agent, Bench, owner_ctx, shown};
use nonlinear_core::{Actor, Ctx, Field, NewLabel, Spot, ToTrash, TrashId, TrashKind, What};
use serde_json::{Value, json};

use super::edits::{add, basics, change_it, drag, new_project, row, set, status, status_from};
use super::{create, new_issue, question, row_id, seed, who};

/// Who did it, which kind of event it is, and what can be read of it before and after.
pub type Said<'a> = (&'a str, &'a str, &'a str, &'a str);

/// Lets one thing happen, and holds that it left these lines in the history.
pub type Says<'a> = &'a mut dyn FnMut(&dyn Fn(), &[Said]);

/// Where the bench signs its agents on.
pub fn spot(b: &Bench, agent: &Agent) -> Spot {
    Spot::look_up(&nonlinear_wire::Place {
        program: "codex".into(),
        folder: b.dir.path().join(format!("crew-{}", agent.id)),
        worktree: None,
        session: None,
        program_run: None,
        settings: None,
    })
    .unwrap()
}

/// What comes with the next reply, and the agent hears it.
pub fn hears(b: &Bench, agent: &Agent) -> Option<String> {
    let at = spot(b, agent);
    let notice = b.store.notice_to_send(agent.id, Some(&at), None).unwrap();
    let notice = notice?;
    b.store.told_in(agent.id, Some(&at), &notice).unwrap();
    Some(notice.line)
}

/// A rule for every agent.
pub fn house_rule(b: &Bench, words: &str) -> nonlinear_wire::HouseRule {
    let mut rule = nonlinear_wire::HouseRule {
        id: 0,
        words: words.into(),
        is_for: vec![nonlinear_wire::RuleFor::Everybody],
        on: true,
    };
    let saved = b.store.save_house_rule(&owner_ctx(), None, &rule, false);
    rule.id = saved.unwrap().id;
    rule
}

pub fn automation(name: &str) -> nonlinear_wire::Automation {
    nonlinear_wire::Automation {
        id: 0,
        name: name.into(),
        team: "TST".into(),
        when: nonlinear_wire::When::Filed,
        only_if: vec![],
        then: vec![nonlinear_wire::Effect::Tell(name.into())],
        on: false,
        minute: Some(1),
        hour: None,
        next_at: None,
        why: None,
        stopped_at: None,
    }
}

/// Everything about issues. `one` and `other` work there, as `agent-a` and `agent-b`, and
/// there is a project with the number 1.
pub fn issues_are_edited(b: &Bench, [one, other]: [&Ctx; 2], says: Says) {
    let new = |title: &str, parent: Option<&str>, touches: &str| {
        let mut new = new_issue(title);
        new.kind = Some("docs".into());
        new.parent = parent.map(Into::into);
        new.touches = vec![touches.into()];
        create(b, new)
    };
    // It leaves one and comes to the other: both count what is below them.
    let (above, instead) = (new("Above", None, "a"), new("Instead", None, "a"));
    let id = new("An issue", Some(&above), "lib");
    // Before, the first of these is on the same files, and after that the second.
    let old_files = new("On the old files", None, "lib/a.rs");
    let new_files = new("On the new ones", None, "app");
    for id in [&old_files, &new_files] {
        b.store.claim(other, id, false, &[]).unwrap();
    }
    b.store.claim(one, &id, false, &[]).unwrap();
    b.store.stuck(one, &id, Some("No idea.")).unwrap();

    let line = |text: &str| json!([{ "text": text }]);
    let done_means = |b: &Bench| {
        let line = &b.store.view_issue(&id).unwrap().done_means[0];
        json!([{ "id": line.id }])
    };
    let null = || json!(null);
    for (field, from, to, kind, before, after) in [
        (
            Field::Title,
            json!("An issue"),
            json!("It"),
            "issue.title",
            "An issue",
            "It",
        ),
        (
            Field::Description,
            json!(""),
            json!("How."),
            "issue.description",
            "",
            "How.",
        ),
        (
            Field::Type,
            json!("docs"),
            json!("bug"),
            "issue.type",
            "docs",
            "bug",
        ),
        (Field::Area, null(), json!("Here"), "issue.area", "", "Here"),
        (
            Field::Priority,
            json!(0),
            json!(2),
            "issue.priority",
            "No priority",
            "High",
        ),
        (
            Field::Estimate,
            null(),
            json!(2.5),
            "issue.estimate",
            "",
            "2.5",
        ),
        (
            Field::StartsOn,
            null(),
            json!("2026-12-01"),
            "issue.starts_on",
            "",
            "2026-12-01",
        ),
        (
            Field::DueOn,
            null(),
            json!("2027-01-31"),
            "issue.due_on",
            "",
            "2027-01-31",
        ),
        (
            Field::Project,
            null(),
            json!(1),
            "issue.project",
            "",
            "A project",
        ),
        (
            Field::Parent,
            json!(above),
            json!(instead),
            "issue.parent",
            &above,
            &instead,
        ),
        // By the team's rules it is `agent` for this type.
        (
            Field::ProofLevel,
            null(),
            json!("owner"),
            "issue.proof_level",
            "agent",
            "owner",
        ),
        (
            Field::Touches,
            json!(["lib"]),
            json!(["app"]),
            "issue.touches",
            "lib",
            "app",
        ),
        (
            Field::Owners,
            null(),
            add(json!(["agent-b"])),
            "issue.owners",
            "",
            "agent-b",
        ),
        (
            Field::Labels,
            null(),
            add(json!(["Size › Big"])),
            "issue.label",
            "",
            "Size › Big",
        ),
        (
            Field::DoneMeans,
            json!([]),
            line("It is."),
            "issue.done_means",
            "",
            "It is.",
        ),
        (Field::Order, null(), json!(40), "issue.order", "", ""),
        (
            Field::Flagged,
            json!(false),
            json!(true),
            "issue.flag",
            "",
            "Flagged",
        ),
        (
            Field::NotStuck,
            json!("No idea."),
            null(),
            "issue.stuck",
            "No idea.",
            "",
        ),
    ] {
        let from = match field {
            Field::Order => json!(row(b, &id).order),
            _ => from,
        };
        says(
            &|| drop(set(b, &id, field, from.clone(), to.clone()).unwrap()),
            &[("owner", kind, before, after)],
        );
    }
    says(
        &|| drop(set(b, &id, Field::DoneMeans, done_means(b), json!([])).unwrap()),
        &[("owner", "issue.done_means", "It is.", "")],
    );
    // Nobody works on it there.
    let backlog = json!(status(b, "TST", "backlog"));
    let progress = status_from(&row(b, &id));
    says(
        &|| drop(set(b, &id, Field::Status, progress.clone(), backlog.clone()).unwrap()),
        &[
            (
                "owner",
                "claim.end",
                "agent-a",
                "It was given another status",
            ),
            ("owner", "issue.status", "In progress", "Backlog"),
        ],
    );
    let ties = format!("{id} blocks {above}");
    let both = ("owner", "issue.relate", "", &*ties);
    says(
        &|| drop(b.store.relate(&owner_ctx(), &id, "blocks", &above).unwrap()),
        &[both, both],
    );
    let both = ("owner", "issue.unrelate", &*ties, "");
    says(
        &|| {
            drop(
                b.store
                    .unrelate(&owner_ctx(), &id, "blocks", &above)
                    .unwrap(),
            )
        },
        &[both, both],
    );

    // Between two places that are next to each other there is no room.
    let todo = status(b, "TST", "todo");
    let tight = format!(
        "UPDATE issues SET board_order = 1 WHERE id = {};
         UPDATE issues SET board_order = {:?} WHERE id = {}",
        row_id(b, &above),
        1.0_f64.next_up(),
        row_id(b, &instead)
    );
    seed(b, "seed", &tight);
    let between = new("Between the two", None, "a");
    let place = || drag(b, &between, todo, Some(&above));
    says(
        &|| drop(place().unwrap()),
        &[
            ("system", "board.renumber", "", ""),
            ("owner", "issue.order", "", ""),
        ],
    );
    for id in [&old_files, &new_files] {
        b.store.unclaim(other, id, None).unwrap();
    }
}

/// One change to each field of something: the field, what is there, what it gets, and what
/// the history says of it, as in `Said`.
type Changed<'a> = (Field, Value, Value, &'a str, &'a str, &'a str);

/// All of these, one after the other, by the owner.
fn change_each(b: &Bench, what: &What, changes: Vec<Changed>, says: Says) {
    for (field, from, to, kind, before, after) in changes {
        says(
            &|| drop(change_it(b, what.clone(), field, from.clone(), to.clone()).unwrap()),
            &[("owner", kind, before, after)],
        );
    }
}

/// A project of its own, with everything there is.
pub fn projects_are_edited(b: &Bench, says: Says) {
    let id = Cell::new(0);
    let add_it = || {
        id.set(
            b.store
                .add_project(&owner_ctx(), new_project("New"))
                .unwrap(),
        )
    };
    says(&add_it, &[("owner", "project.add", "", "New")]);
    let null = || json!(null);
    let (a, z) = (|| json!("agent-a"), || json!("agent-b"));
    #[rustfmt::skip]
    let changes = vec![
        (Field::Name, json!("New"), json!("Newer"), "project.name", "New", "Newer"),
        (Field::Goal, json!(""), json!("Done."), "project.goal", "", "Done."),
        (Field::Color, null(), json!("plum"), "project.color", "", "plum"),
        (Field::Lead, null(), a(), "project.lead", "", "agent-a"),
        (Field::StartsOn, null(), json!("2026-12-01"), "project.starts_on", "", "2026-12-01"),
        (Field::DueOn, null(), json!("2027-01-31"), "project.due_on", "", "2027-01-31"),
        (Field::Health, null(), json!("Good"), "project.health", "", "Good"),
        (Field::Agreement, json!(""), json!("Ask."), "project.agreement", "", "Ask."),
        (Field::Orchestrator, null(), a(), "project.orchestrator", "", "agent-a"),
        (Field::ShownName, null(), json!("The boss"), "project.shown_name", "", "The boss"),
        (Field::Orchestrator, a(), z(), "project.orchestrator", "agent-a", "agent-b"),
        (Field::OrchestratorFace, null(), json!("cat"), "project.orchestrator_face", "", "cat"),
        (Field::OrchestratorModel, null(), json!("small"), "project.orchestrator_model", "", "small"),
        (Field::OrchestratorTuning, json!({}), json!({"effort":"high"}), "project.orchestrator_tuning", "", "effort: high"),
        (Field::Look, null(), json!({"colors":[{"name":"accent","light":"#123456","dark":"#abcdef"}],"fonts":[],"sizes":[],"corners":[]}),
            "project.look", "", "accent #123456 / #abcdef"),
        (Field::State, json!("planned"), json!("paused"), "project.state", "planned", "paused"),
        (Field::Priority, json!(0), json!(1), "project.priority", "No priority", "Urgent"),
        (Field::Labels, null(), add(json!(["Size › Big"])), "project.labels", "", "Size › Big"),
    ];
    change_each(b, &What::Project(id.get()), changes, says);
}

/// Teams, statuses, labels, crew, facts and comments. `crew` is the number of `agent-a`.
/// An issue waits to be checked meanwhile, because its row goes by its team's rules.
pub fn the_rest_is_edited(b: &Bench, crew: i64, says: Says) {
    let owner = owner_ctx;
    let mut waits = new_issue("Waits for a check");
    waits.kind = Some("bug".into());
    let waits = create(b, waits);
    b.store.set_status(&owner(), &waits, "needs_check").unwrap();
    b.store.add_label(&owner(), &waits, "Size › Big").unwrap();
    let comment = b.store.comment(&owner(), &waits, "Hm.").unwrap();
    let fact = b
        .store
        .learn(&owner(), "rule", "Be kind.", None, None)
        .unwrap();
    let null = || json!(null);

    let ids = [Cell::new(0), Cell::new(0)];
    let add_status = || ids[0].set(b.store.add_status(&owner(), "TST", "Soon", "todo").unwrap());
    says(&add_status, &[("owner", "status.add", "", "Soon")]);
    let new = NewLabel {
        team: Some("TST".into()),
        group: None,
        name: "Green".into(),
        color: None,
    };
    let add_label = || ids[1].set(b.store.add_label_to_team(&owner(), new.clone()).unwrap());
    says(&add_label, &[("owner", "label.create", "", "Green")]);

    let rules = json!({ "*": "agent", "chore": "checks", "docs": "checks" });
    let named = "everything else: agent, chore: checks, docs: checks";
    let (yes, no) = (|| json!(true), || json!(false));
    let agents = "Different model if available";
    #[rustfmt::skip]
    let team = vec![
        (Field::Name, json!("Test"), json!("Tests"), "team.name", "Test", "Tests"),
        (Field::ProofRules, rules, json!({ "*": "owner" }), "team.proof_rules", named,
            "everything else: owner"),
        (Field::ProofRules, json!({ "*": "owner" }), json!({}), "team.proof_rules",
            "everything else: owner", ""),
        (Field::WhoChecks, who("other_kind"), who("owner"), "team.who_checks", agents,
            "Only me"),
        (Field::RelatedByName, no(), yes(), "team.related_by_name", "Named in", "Tied"),
        (Field::Repos, json!([]), json!(["a/b", "c/d"]), "team.repos", "", "a/b, c/d"),
    ];
    change_each(b, &What::Team("TST".into()), team, says);
    b.store.comment(&owner(), &waits, "TST-1").unwrap();
    says(
        &|| drop(b.store.not_related(&owner(), &waits, "TST-1").unwrap()),
        &[("owner", "issue.not_related", "", &waits)],
    );
    #[rustfmt::skip]
    let status = vec![
        (Field::Type, json!("todo"), json!("review"), "status.type", "todo", "review"),
        (Field::Name, json!("Soon"), json!("Next"), "status.rename", "Soon", "Next"),
        (Field::Hidden, no(), yes(), "status.hidden", "Shown", "Hidden"),
        (Field::Position, json!(3), json!(0), "status.position", "Place 4", "Place 1"),
    ];
    change_each(b, &What::Status(ids[0].get()), status, says);
    #[rustfmt::skip]
    let label = vec![
        (Field::Name, json!("Green"), json!("Lime"), "label.name", "Green", "Lime"),
        (Field::Color, null(), json!("leaf"), "label.color", "", "leaf"),
        (Field::Group, null(), json!("Size"), "label.group", "", "Size"),
        (Field::PickOne, yes(), no(), "label.pick_one", "One label at most",
            "Any number of labels"),
    ];
    let what = What::Label(ids[1].get());
    change_each(b, &what, label, says);
    // Then it has two of the group, and loses the older one.
    b.store.add_label(&owner(), &waits, "Size › Lime").unwrap();
    let seen = super::edits::changed(change_it(b, what.clone(), Field::PickOne, no(), yes())).2;
    says(
        &|| drop(change_it(b, what.clone(), Field::PickOne, seen.clone(), yes()).unwrap()),
        &[
            ("owner", "issue.label", "Size › Big", ""),
            (
                "owner",
                "label.pick_one",
                "Any number of labels",
                "One label at most",
            ),
        ],
    );
    #[rustfmt::skip]
    let member = vec![
        (Field::Portrait, null(), json!("cat"), "crew.portrait", "", "cat"),
        (Field::Family, json!("one"), json!("three"), "crew.family", "one", "three"),
        (Field::Strengths, json!(""), json!("Tests"), "crew.strengths", "", "Tests"),
        (Field::Account, null(), json!("Claude"), "crew.account", "", "Claude"),
        (Field::Teams, json!([]), json!(["TST"]), "crew.teams", "Every team", "TST"),
    ];
    change_each(b, &What::Crew(crew), member, says);
    #[rustfmt::skip]
    let brain = vec![
        (Field::Text, json!("Be kind."), json!("Be nice."), "brain.text", "Be kind.", "Be nice."),
        (Field::CheckedBy, null(), json!("agent-a"), "brain.checked_by", "", "agent-a"),
        (Field::CheckedBy, json!("agent-a"), json!("owner"), "brain.checked_by", "agent-a",
            "owner"),
        (Field::CheckAgainOn, null(), json!("2027-06-01"), "brain.check_again_on", "",
            "2027-06-01"),
    ];
    change_each(b, &What::Fact(fact), brain, says);
    let body = (
        Field::Body,
        json!("Hm."),
        json!("Aha."),
        "comment.body",
        "Hm.",
        "Aha.",
    );
    change_each(b, &What::Comment(comment), vec![body], says);

    let (canvas, _) = super::bin::annotated(b, &waits);
    let drawing = json!({"canvas":canvas,"seen":0,"steps":[{"add":{"type":"frame","name":"Two buttons","x":0,"y":0}}]});
    let draw = |step: &Value| serde_json::from_value(step.clone()).unwrap();
    b.store.draw(&owner(), draw(&drawing)).unwrap();
    let pick = |why| json!({"thing": 1, "name": "Two buttons", "why": why});
    #[rustfmt::skip]
    let named = vec![
        (Field::Title, json!("Sketch"), json!("The lock"), "canvas.title", "Sketch", "The lock"),
        (Field::Picked, null(), pick(""), "canvas.pick", "", "Two buttons"),
        (Field::Picked, pick(""), pick("Easy."), "canvas.pick", "Two buttons", "Two buttons: Easy."),
        (Field::Links, null(), add(json!([{"to": {"issue": waits}, "thing": 1}])), "canvas.link", "", &waits),
    ];
    change_each(b, &What::Canvas(canvas), named, says);
    use nonlinear_wire::{FavoriteItem, FieldKind, OwnField, SavedView, SetFavorites, Snooze};
    let view = SavedView {
        id: 0,
        revision: 0,
        name: "By day".into(),
        icon: "list".into(),
        team: None,
        project: None,
        view: json!({"v":2,"filter":[]}),
        table: json!({}),
    };
    says(
        &|| drop(b.store.save_view(&owner(), view.clone()).unwrap()),
        &[("owner", "view.save", "", "By day")],
    );
    let list = SetFavorites {
        layout: None,
        from: Vec::new(),
        to: vec![FavoriteItem {
            id: 1,
            name: String::new(),
            href: Some("/view/1".into()),
            folder: None,
            position: 1,
        }],
    };
    says(
        &|| drop(b.store.set_favorites(&owner(), list.clone()).unwrap()),
        &[(
            "owner",
            "owner.favorites",
            "0 sidebar pins",
            "1 sidebar pin",
        )],
    );
    says(
        &|| {
            drop(
                b.store
                    .set_chat_context(
                        &owner(),
                        "chat-context.work.memory.all",
                        &Value::Null,
                        &json!("off"),
                    )
                    .unwrap(),
            )
        },
        &[(
            "owner",
            "owner.chat_context",
            "Memory · Project chats · All agents · Use the AI program’s settings",
            "Memory · Project chats · All agents · Off",
        )],
    );
    let sidebar = SetFavorites {
        from: list.to.clone(),
        to: list.to.clone(),
        layout: Some((
            Default::default(),
            nonlinear_wire::SidebarLayout {
                hidden: vec!["/inbox".into()],
                ..Default::default()
            },
        )),
    };
    says(
        &|| drop(b.store.set_favorites(&owner(), sidebar.clone()).unwrap()),
        &[(
            "owner",
            "owner.sidebar",
            "0 hidden places",
            "1 hidden place",
        )],
    );
    let pair = nonlinear_wire::ToolPair {
        one: "a".repeat(64),
        other: "b".repeat(64),
        same: None,
    };
    says(
        &|| drop(b.store.same_tool(&owner(), &pair, Some(true)).unwrap()),
        &[("owner", "owner.tools", "No answer", "Same tool")],
    );
    let field = OwnField {
        id: 0,
        revision: 0,
        team: None,
        name: "Checked".into(),
        kind: FieldKind::YesNo,
        choices: Vec::new(),
        agents_may_set: true,
        position: 1,
    };
    says(
        &|| drop(b.store.save_field(&owner(), field.clone()).unwrap()),
        &[("owner", "own_field.save", "", "Checked")],
    );
    says(
        &|| {
            drop(
                b.store
                    .set_field(&owner(), &waits, "Checked", Some("no"))
                    .unwrap(),
            )
        },
        &[("owner", "issue.own", "", "Checked: No")],
    );
    let op = Snooze {
        id: waits.clone(),
        until: Some(b.store.now() + 1000),
        wake: false,
        end_claim: None,
    };
    says(
        &|| drop(b.store.snooze(&owner(), op.clone()).unwrap()),
        &[(
            "owner",
            "issue.snooze_time",
            "",
            &format!(
                "Until {}",
                nonlinear_wire::Times::here().at(op.until.unwrap())
            ),
        )],
    );
    says(
        &|| b.pass(1001),
        &[("system", "issue.woke", "", "The snooze ended.")],
    );
    let mark = nonlinear_wire::React {
        id: waits.clone(),
        comment: Some(comment),
        emoji: "👍".into(),
        add: None,
    };
    says(
        &|| assert!(b.store.react(&owner(), mark.clone()).unwrap()),
        &[("owner", "issue.reaction", "", "👍")],
    );
    for (kind, out, back, name) in [
        (TrashKind::View, "view.trash", "view.put_back", "By day"),
        (
            TrashKind::OwnField,
            "own_field.trash",
            "own_field.put_back",
            "Checked",
        ),
    ] {
        says(
            &|| b.store.trash(&owner(), kind, "1").unwrap(),
            &[("owner", out, name, "")],
        );
        says(
            &|| b.store.put_back(&owner(), kind, "1").unwrap(),
            &[("owner", back, "", name)],
        );
    }

    // What the agents call the owner.
    let call = || drop(b.store.call_owner(&owner(), Some("Skipper"), None).unwrap());
    says(&call, &[("owner", "owner.name", "", "Skipper")]);
    let limit = || drop(b.store.set_waits_for_me(&owner(), Some(6)).unwrap());
    says(&limit, &[("owner", "owner.waits_for_me", "No limit", "6")]);
    // How the window looks.
    let mut look = super::plain_look();
    look.mode = nonlinear_wire::LookMode::Dark;
    says(
        &|| drop(b.store.set_look(&owner(), &look).unwrap()),
        &[("owner", "look.wear", "Built-in look", "Fleece, dark")],
    );
    says(
        &|| {
            b.store.save_look(&owner(), "Mine", &look).unwrap();
        },
        &[("owner", "look.add", "", "Mine")],
    );
    says(
        &|| drop(b.store.rename_look(&owner(), 1, "Ours").unwrap()),
        &[("owner", "look.name", "Mine", "Ours")],
    );
    says(
        &|| {
            super::own_font(b);
        },
        &[("owner", "font.add", "", "Lexend")],
    );
    says(
        &|| drop(b.store.rename_font(&owner(), 1, "Round").unwrap()),
        &[("owner", "font.name", "Lexend", "Round")],
    );
    // Two labels become one, and are two again.
    let label = |name: &str| {
        let new = NewLabel {
            team: Some("TST".into()),
            group: None,
            name: name.into(),
            color: None,
        };
        b.store.add_label_to_team(&owner(), new).unwrap()
    };
    let (red, rose) = (label("Red"), label("Rose"));
    b.store.add_label(&owner(), &waits, "Red").unwrap();
    let joined = Cell::new(0);
    let join = || joined.set(b.store.join_labels(&owner(), red, rose, None).unwrap()[0]);
    says(
        &join,
        &[
            ("owner", "label.join", "Red", "Rose"),
            ("owner", "issue.label", "Red", "Rose"),
            ("owner", "label.trash", "Red", ""),
        ],
    );
    says(
        &|| drop(b.store.undo(&owner(), joined.get(), None).unwrap()),
        &[
            ("owner", "label.put_back", "", "Red"),
            ("owner", "issue.label", "Rose", "Red"),
            ("owner", "label.unjoin", "Red", "Rose"),
        ],
    );
}

/// One that others name in every way: as their parent, as what they wait for, in a
/// question, and as one on the same files. `one` may work in the other team and has it,
/// and `other` is on the same files.
pub fn an_issue_goes_to_another_team(b: &Bench, [one, other]: [&Ctx; 2], says: Says) {
    let Actor::Crew(crew) = one.actor else {
        panic!("an agent")
    };
    let any = change_it(b, What::Crew(crew), Field::Teams, json!(["TST"]), json!([]));
    any.unwrap();
    let new = |title: &str, parent: Option<&str>| {
        let mut new = new_issue(title);
        new.parent = parent.map(Into::into);
        new.touches = vec!["shared".into()];
        create(b, new)
    };
    let id = new("Goes to another team", None);
    new("Below it", Some(&id));
    let waits = new("Waits for it", None);
    b.store.relate(&owner_ctx(), &id, "blocks", &waits).unwrap();
    let beside = new("On the same files", None);
    b.store.claim(one, &id, false, &[]).unwrap();
    b.store.ask(one, question(&id)).unwrap();
    b.store.claim(other, &beside, false, &[]).unwrap();
    // Whatever else it hasn't heard by now is told before, so that the next one is about
    // this move alone.
    if let Some(notice) = b.store.notice_for(crew).unwrap() {
        b.store.told(crew, &notice).unwrap();
    }
    says(
        &|| {
            let ids = [id.clone()];
            drop(
                b.store
                    .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
                    .unwrap(),
            );
        },
        &[("owner", "issue.team", &id, "OTH-1")],
    );
    let whose = basics(b).crew.into_iter().find(|one| one.id == crew);
    let whose = whose.unwrap().name;
    says(
        &|| {
            let notice = b.store.notice_for(crew).unwrap().unwrap();
            b.store.told(crew, &notice).unwrap();
        },
        &[("system", "claim.told", "", &whose)],
    );
    let ask = b.store.open_asks().unwrap()[0].id;
    b.store.answer(&owner_ctx(), ask, "Yes.").unwrap();
    b.store.unclaim(one, &id, None).unwrap();
    b.store.unclaim(other, &beside, None).unwrap();
}

/// Everything that can go into the trash, back out of it and away for good. `one` works in
/// every team. What it does that is no edit is said here too.
pub fn all_goes_into_the_trash(b: &Bench, one: &Ctx, says: Says) {
    let owner = owner_ctx;
    let (store, there) = (&b.store, "There and back");
    let above = b.issue("Has it below");
    let mut new = new_issue(there);
    new.parent = Some(above.clone());
    new.labels = vec!["For the trash".into()];
    let id = create(b, new);
    let mut new = new_issue("Below that");
    new.parent = Some(id.clone());
    create(b, new);
    let waits = b.issue("Waits for that");
    store.relate(&owner(), &id, "blocks", &waits).unwrap();
    store.claim(one, &id, false, &[]).unwrap();
    let ask = store.ask(one, question(&id)).unwrap();
    store.unclaim(one, &id, None).unwrap();
    let comment = store.comment(&owner(), &id, "Hm.").unwrap();
    let (sha, _) = store.save_blob(&owner(), &b"1"[..]).unwrap();
    let file = store.attach(&owner(), &id, "a.csv", &sha).unwrap().id;
    says(
        &|| {
            store
                .add_link(&owner(), &id, "https://example.org", "More")
                .unwrap();
        },
        &[("owner", "link.add", "", "More")],
    );
    let link = store.links(&id).unwrap()[0].id;
    let fact = store.learn(&owner(), "rule", "Be quick.", None, None);
    let labels = basics(b).labels;
    let label = labels.iter().find(|one| one.name == "For the trash");
    let label = label.unwrap().id;
    let project = store.add_project(&owner(), new_project("With one issue"));
    let project = project.unwrap();
    let mut new = new_issue("In that project");
    new.project = Some(project);
    create(b, new);
    store.add_team(&owner(), "BIN", "To go").unwrap();
    let mut new = new_issue("In that team");
    new.team = Some("BIN".into());
    new.parent = Some(above);
    let in_it = create(b, new);
    // Issues of other teams show what it is to them.
    let mut new = new_issue("Below the one in that team");
    new.parent = Some(in_it.clone());
    create(b, new);
    let waits = b.issue("Waits for the one in that team");
    store.relate(&owner(), &in_it, "blocks", &waits).unwrap();

    let with_it = [("owner", "issue.trash", "In that project", "")];
    let back_with_it = [("owner", "issue.put_back", "", "In that project")];
    for (kind, id, name, [event, back], also) in [
        (
            TrashKind::Issue,
            id.clone(),
            there,
            ["issue.trash", "issue.put_back"],
            None,
        ),
        (
            TrashKind::Comment,
            comment.to_string(),
            "Hm.",
            ["comment.trash", "comment.put_back"],
            None,
        ),
        (
            TrashKind::Link,
            link.to_string(),
            "More",
            ["link.trash", "link.put_back"],
            None,
        ),
        (
            TrashKind::File,
            file.to_string(),
            "a.csv",
            ["attachment.trash", "attachment.put_back"],
            None,
        ),
        (
            TrashKind::Fact,
            fact.unwrap().to_string(),
            "Be quick.",
            ["brain.trash", "brain.put_back"],
            None,
        ),
        (
            TrashKind::Label,
            label.to_string(),
            "For the trash",
            ["label.trash", "label.put_back"],
            None,
        ),
        (
            TrashKind::Project,
            project.to_string(),
            "With one issue",
            ["project.trash", "project.put_back"],
            Some((&with_it, &back_with_it)),
        ),
        (
            TrashKind::Team,
            "BIN".into(),
            "To go (BIN)",
            ["team.trash", "team.put_back"],
            None,
        ),
    ] {
        // What a comment says isn't read while it is in the trash.
        let before = if kind == TrashKind::Comment { "" } else { name };
        let (gone, come) = also.map_or((&[][..], &[][..]), |(gone, come)| (gone, come));
        says(
            &|| store.trash(&owner(), kind, &id).unwrap(),
            &[&[("owner", event, before, "")], gone].concat(),
        );
        says(
            &|| store.put_back(&owner(), kind, &id).unwrap(),
            &[&[("owner", back, "", name)], come].concat(),
        );
    }

    // Somebody who has something and owns it.
    let gone = b.agent("agent-r", "one");
    let its = b.issue("Has to be let go");
    store.claim(&gone.ctx(), &its, false, &[]).unwrap();
    change_it(
        b,
        What::Issue(its),
        Field::Owners,
        json!(null),
        add(json!(["agent-r"])),
    )
    .unwrap();
    let id = gone.id.to_string();
    let place = "SELECT program || ' in ' || folder FROM sessions WHERE id = ?1";
    let place = store.read(|c| Ok(c.query_row(place, [&gone.session], |r| r.get(0))?));
    let place: String = place.unwrap();
    says(
        &|| super::bin::trash(b, TrashKind::Crew, &id),
        &[
            ("owner", "session.end", &place, ""),
            (
                "owner",
                "claim.end",
                "agent-r",
                "The owner retired its agent",
            ),
            ("owner", "issue.status", "In progress", "To do"),
            ("owner", "issue.owners", "agent-r", ""),
            ("owner", "crew.retire", "agent-r", ""),
        ],
    );
    says(
        &|| store.put_back(&owner(), TrashKind::Crew, &id).unwrap(),
        &[("owner", "crew.bring_back", "", "agent-r")],
    );

    store.answer(&owner(), ask, "Yes.").unwrap();
    let these = [
        (TrashKind::File, file.to_string()),
        (TrashKind::Label, label.to_string()),
        (TrashKind::Team, "BIN".to_owned()),
    ];
    let these = these.map(|(kind, id)| TrashId { kind, id });
    let to_trash: Vec<ToTrash> = these.iter().cloned().map(Into::into).collect();
    store.trash_all(&owner(), &to_trash).unwrap();
    let names = format!("File number {file}, Label number {label}, The team BIN");
    says(
        &|| {
            assert!(
                store
                    .empty_trash(&owner(), &shown(store, &these))
                    .unwrap()
                    .finished
            )
        },
        &[
            // First what stays loses its ties to what goes.
            ("owner", "issue.parent", "BIN-1", ""),
            ("owner", "issue.unrelate", "BIN-1 blocks TST-25", ""),
            (
                "owner",
                "issue.label",
                "a label that was permanently removed",
                "",
            ),
            ("owner", "trash.empty", "", &names),
            ("system", "trash.finished", "", "Nothing of it is left"),
        ],
    );
}

/// The same changes run through both the live-window and the Undo walks.
pub fn git_choices(b: &Bench, repo: &str, mut each: impl FnMut(&dyn Fn())) {
    use nonlinear_wire::{MergeWho, PullKind, PullState};
    let issue = b.issue("A change to review");
    let mut pull = super::seen_pull(repo, 31, &issue, PullState::Open);
    pull.work.viewer = false;
    pull.work.login = Some("agent-a".into());
    pull.work.author_id = Some("2".into());
    pull.work.files = Some(vec!["source".into()]);
    let next = b.issue("The second change");
    let mut other = super::seen_pull(repo, 32, &next, PullState::Draft);
    other.work.files = pull.work.files.clone();
    b.store
        .saw_pulls(&super::seen_as(b, repo, repo), &[pull, other])
        .unwrap();
    let work = b
        .store
        .view_issue(&issue)
        .unwrap()
        .pulls
        .remove(0)
        .work
        .unwrap();
    let settings = b.store.git_work("TST").unwrap();
    let first = settings.repos.iter().find(|r| r.name == repo).unwrap();
    each(&|| {
        drop(
            b.store
                .work_folder(&owner_ctx(), repo, b.dir.path().to_str().unwrap(), true)
                .unwrap(),
        )
    });
    let mut rule = settings.rules.clone();
    rule.who = MergeWho::AfterYes;
    each(&|| {
        drop(
            b.store
                .merge_rules(&owner_ctx(), "TST", &settings.rules, &rule)
                .unwrap(),
        )
    });
    each(&|| {
        drop(
            b.store
                .work_repo(
                    &owner_ctx(),
                    repo,
                    first,
                    &nonlinear_wire::WorkRepo {
                        public_title: true,
                        trust_push: false,
                        quiet_hours: None,
                        lock_files: vec!["tool.lock".into()],
                        disposable: vec!["cache".into()],
                        ..first.clone()
                    },
                )
                .unwrap(),
        )
    });
    each(&|| {
        drop(
            b.store
                .trust_author(&owner_ctx(), repo, "2", Some(work.id))
                .unwrap(),
        )
    });
    for order in [Some(work.id), None] {
        each(&|| {
            drop(
                b.store
                    .goes_first(&owner_ctx(), &issue, &next, order)
                    .unwrap(),
            )
        });
    }
    each(&|| {
        drop(
            b.store
                .may_merge(
                    &owner_ctx(),
                    work.id,
                    &work.commit,
                    &work.default_branch,
                    b.store.view_issue(&issue).unwrap().pulls[0]
                        .work
                        .as_ref()
                        .unwrap()
                        .target
                        .as_deref()
                        .unwrap(),
                    true,
                )
                .unwrap(),
        )
    });
    each(&|| {
        drop(
            b.store
                .link_pull(&owner_ctx(), &issue, repo, 31, PullKind::Related)
                .unwrap(),
        )
    });
}
