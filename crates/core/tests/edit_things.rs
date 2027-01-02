//! Changing what isn't an issue: projects, teams, statuses, labels, crew, facts and
//! comments. And adding what an edit can't add.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::edits::{
    Event, add, all_there_is, basics, change, change_it, changed, difference, edit, invalid,
    issue_fields, kinds, left, new_project, nothing_changes, remove, row, set, status, take_back,
};
use common::{create, new_issue, newest_event, seed, who};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    Actor, Change, CoreError, Ctx, Edit, Field, LabelView, NewLabel, StatusView, What,
};
use serde_json::{Value, json};

fn statuses(b: &Bench) -> Vec<StatusView> {
    let teams = basics(b).teams;
    teams
        .into_iter()
        .find(|t| t.prefix == "TST")
        .unwrap()
        .statuses
}

fn names(statuses: &[StatusView]) -> Vec<&str> {
    statuses.iter().map(|status| status.name.as_str()).collect()
}

fn label_of(b: &Bench, name: &str) -> LabelView {
    let labels = basics(b).labels;
    labels.into_iter().find(|label| label.name == name).unwrap()
}

fn new_label(team: Option<&str>, group: Option<&str>, name: &str) -> NewLabel {
    NewLabel {
        team: team.map(Into::into),
        group: group.map(Into::into),
        name: name.into(),
        color: None,
    }
}

/// Of something: a field, what is there, and what it gets.
type Case = (What, Field, Value, Value);

/// Two agents, two projects, some labels, a fact and a comment, and for each field of
/// each of them a change that can be made to it.
fn one_of_each() -> (Bench, Agent, Vec<Case>) {
    let b = Bench::quick();
    let owner = owner_ctx;
    let a = b.agent("agent-a", "one");
    b.agent("agent-b", "two");
    let mut led = new_project("A project");
    led.lead = Some("agent-a".into());
    let led = b.store.add_project(&owner(), led).unwrap();
    let run = b
        .store
        .add_project(&owner(), new_project("Another"))
        .unwrap();
    let boss = |id| What::Project(id);
    change_it(
        &b,
        boss(run),
        Field::Orchestrator,
        json!(null),
        json!("agent-b"),
    )
    .unwrap();
    let red = b
        .store
        .add_label_to_team(&owner(), new_label(Some("TST"), None, "Red"))
        .unwrap();
    let big = new_label(Some("TST"), Some("Size"), "Big");
    let big = b.store.add_label_to_team(&owner(), big).unwrap();
    let fact = b
        .store
        .learn(&owner(), "rule", "Be kind.", None, None)
        .unwrap();
    let id = b.issue("An issue");
    let comment = b.store.comment(&owner(), &id, "Hm.").unwrap();
    let work = nonlinear_core::NewAccount {
        label: "work".into(),
        program: nonlinear_core::AiProgram::Claude,
        own_key: false,
        usual: false,
    };
    b.store.add_account(&owner(), &work, "work").unwrap();
    let backlog = status(&b, "TST", "backlog");
    let extra = b
        .store
        .add_status(&owner(), "TST", "Later", "review")
        .unwrap();
    let rules = json!({ "docs": "checks", "chore": "checks", "*": "agent" });
    let (project, team) = (|| What::Project(led), || What::Team("TST".into()));
    let (red, big) = (|| What::Label(red), || What::Label(big));
    let (one, crew) = (|| What::Status(backlog), || What::Crew(a.id));
    let fact = || What::Fact(fact);
    let (canvas, _) = common::bin::annotated(&b, &id);
    let frame = json!({"canvas":canvas,"seen":0,"steps":[{"add":{"type":"frame","name":"One","x":0,"y":0}}]});
    b.store
        .draw(&owner(), serde_json::from_value(frame).unwrap())
        .unwrap();
    let canvas = || What::Canvas(canvas);
    let settings = json!({"weeks":1,"weekday":1,"ahead":1,"carry":true});
    change_it(&b, team(), Field::Cycles, Value::Null, settings.clone()).unwrap();
    let cases = vec![
        (
            project(),
            Field::Name,
            json!("A project"),
            json!("Its new name"),
        ),
        (project(), Field::Goal, json!(""), json!("To be done.")),
        (project(), Field::Color, json!(null), json!("plum")),
        (project(), Field::Lead, json!("agent-a"), json!("agent-b")),
        (project(), Field::StartsOn, json!(null), json!("2026-12-01")),
        (project(), Field::DueOn, json!(null), json!("2027-01-31")),
        (project(), Field::Health, json!(null), json!("Good")),
        (project(), Field::Agreement, json!(""), json!("Ask first.")),
        (
            project(),
            Field::Orchestrator,
            json!(null),
            json!("agent-a"),
        ),
        (
            What::Project(run),
            Field::ShownName,
            json!(null),
            json!("The boss"),
        ),
        (
            boss(run),
            Field::OrchestratorFace,
            json!(null),
            json!("cat"),
        ),
        (
            boss(run),
            Field::OrchestratorModel,
            json!(null),
            json!("small"),
        ),
        (
            boss(run),
            Field::OrchestratorTuning,
            json!({}),
            json!({"effort":"high"}),
        ),
        (project(), Field::State, json!("planned"), json!("started")),
        (project(), Field::Priority, json!(0), json!(3)),
        (project(), Field::Look, json!(null), look("#123")),
        (
            project(),
            Field::Labels,
            remove(json!(["Red"])),
            add(json!(["Red"])),
        ),
        (
            project(),
            Field::WaitsFor,
            remove(json!([run])),
            add(json!([run])),
        ),
        (team(), Field::Name, json!("Test"), json!("Tests")),
        (
            team(),
            Field::Cycles,
            settings,
            json!({"weeks":1,"weekday":1,"ahead":1,"carry":false}),
        ),
        (team(), Field::RelatedByName, json!(false), json!(true)),
        (
            team(),
            Field::Reviewers,
            json!(null),
            json!({"rules":[{"project":null,"count":1,"on":true,"take_next":true,"order":[]}]}),
        ),
        (team(), Field::Estimates, scale("off"), scale("shirts")),
        (team(), Field::ProofRules, rules, json!({ "*": "owner" })),
        (team(), Field::WhoChecks, who("other_kind"), who("owner")),
        (
            team(),
            Field::Repos,
            json!([]),
            json!(["somebody/something"]),
        ),
        (
            What::Status(extra),
            Field::Type,
            json!("review"),
            json!("progress"),
        ),
        (one(), Field::Name, json!("Backlog"), json!("Someday")),
        (one(), Field::Hidden, json!(false), json!(true)),
        (one(), Field::Position, json!(1), json!(4)),
        (red(), Field::Name, json!("Red"), json!("Crimson")),
        (red(), Field::Color, json!(null), json!("rust")),
        (red(), Field::Group, json!(null), json!("size")),
        (big(), Field::PickOne, json!(true), json!(false)),
        (crew(), Field::Name, json!("agent-a"), json!("agent-z")),
        (crew(), Field::Portrait, json!(null), json!("cat")),
        (crew(), Field::Family, json!("one"), json!("three")),
        (crew(), Field::Strengths, json!(""), json!("Tests")),
        (crew(), Field::Account, json!(null), json!("work")),
        (crew(), Field::Teams, json!([]), json!(["tst"])),
        (
            fact(),
            Field::Text,
            json!("Be kind."),
            json!("Be very kind."),
        ),
        (fact(), Field::CheckedBy, json!(null), json!("owner")),
        (
            fact(),
            Field::CheckAgainOn,
            json!(null),
            json!("2027-06-01"),
        ),
        (
            What::Comment(comment),
            Field::Body,
            json!("Hm."),
            json!("Aha."),
        ),
        (canvas(), Field::Title, json!("Sketch"), json!("The lock")),
        (canvas(), Field::Picked, json!(null), pick("Easy.")),
        (
            canvas(),
            Field::Links,
            json!(null),
            json!({"add":[{"to":{"issue":id},"thing":null}]}),
        ),
    ];
    (b, a, cases)
}

fn pick(why: &str) -> Value {
    json!({ "thing": 1, "name": "One", "why": why })
}

fn look(light: &str) -> Value {
    let color = json!({ "name": "accent", "light": light, "dark": "#abc" });
    json!({ "colors": [color], "fonts": [], "sizes": [], "corners": [] })
}

/// What kind of thing it is.
fn kind(what: &What) -> String {
    let named = serde_json::to_value(what).unwrap();
    named.as_object().unwrap().keys().next().unwrap().clone()
}

// ---- Every field ----

#[test]
fn each_field_has_one_event_with_both_values() {
    let (b, _, cases) = one_of_each();
    let mut seen = Vec::new();
    for (what, field, from, to) in cases {
        let which = format!("{} {field:?}", kind(&what));
        let before = all_there_is(&b);
        let (done, events) = left(&b, || {
            change_it(&b, what.clone(), field, from.clone(), to.clone())
                .unwrap_or_else(|why| panic!("{which}: {why}"))
        });
        let after = all_there_is(&b);
        assert_ne!(difference(&before, &after), [""; 0], "{which}");
        let [event] = events.as_slice() else {
            panic!("{which}: {events:?}");
        };
        assert_eq!(done, [event.id], "{which}");
        let name = json!(field).as_str().unwrap().to_owned();
        assert_ne!(
            event.before["fields"][&name], event.after["fields"][&name],
            "{which}"
        );
        seen.push(event.kind.clone());

        // Once more, or somebody was quicker with the same. Nobody has lost anything.
        let (again, more) = left(&b, || {
            change_it(&b, what.clone(), field, from.clone(), to.clone())
                .unwrap_or_else(|why| panic!("{which}, once more: {why}"))
        });
        assert_eq!((again.len(), more.len()), (0, 0), "{which}: {more:?}");
        assert_eq!(difference(&after, &all_there_is(&b)), [""; 0], "{which}");

        let (_, undone) = left(&b, || {
            take_back(&b, &events).unwrap_or_else(|why| panic!("{which}: {why}"))
        });
        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0], "{which}");
        assert_eq!(undone.len(), 1, "{which}: {undone:?}");
        assert_eq!(undone[0].after["fields"], event.before["fields"], "{which}");
        let (_, again) = left(&b, || take_back(&b, &undone).unwrap());
        assert_eq!(difference(&after, &all_there_is(&b)), [""; 0], "{which}");
        // The newest one. Nothing notes here that the two before it took each other back, so
        // they stand, and where they say what agents may do the first one would be refused.
        take_back(&b, &again).unwrap();

        // Somebody was quicker, with something else.
        if ![
            Field::Labels,
            Field::WaitsFor,
            Field::Links,
            Field::Hidden,
            Field::PickOne,
            Field::RelatedByName,
        ]
        .contains(&field)
        {
            let stale = change_it(&b, what, field, to.clone(), other_than(field, &to));
            assert_eq!(changed(stale).1, field, "{which}");
        }
    }
    let count = seen.len();
    seen.sort();
    seen.dedup();
    assert_eq!(seen.len(), count, "each has a kind of its own: {seen:?}");
}

fn scale(scale: &str) -> Value {
    json!({ "scale": scale, "longer": false, "zero": false, "split_above": null })
}

/// Another value that the field could have.
fn other_than(field: Field, value: &Value) -> Value {
    match (field, value) {
        (Field::Type, _) => json!("todo"),
        (Field::Lead, _) => json!(null),
        (Field::Look, _) => look("#456"),
        (Field::Picked, _) => pick("Quick."),
        (Field::Orchestrator | Field::CheckedBy, _) => json!("agent-b"),
        (Field::OrchestratorTuning, _) => json!({"effort":"low"}),
        (Field::State, _) => json!("paused"),
        (Field::Priority | Field::Position, _) => json!(2),
        (Field::Cycles, _) => json!(null),
        (Field::Reviewers, _) => json!({"rules":[]}),
        (Field::Estimates, _) => scale("any"),
        (Field::ProofRules, _) => json!({ "*": "checks" }),
        (Field::WhoChecks, _) => who("any_other"),
        (Field::Teams, _) => json!(["OTH"]),
        (Field::Repos, _) => json!(["other/one"]),
        (Field::StartsOn | Field::DueOn | Field::CheckAgainOn, _) => json!("2030-01-01"),
        _ => json!("Something else"),
    }
}

/// Each kind of thing with each field: it is in a table of a test, or it is refused.
#[test]
fn no_field_is_forgotten() {
    let (b, _, cases) = one_of_each();
    let mut known: Vec<(String, Field)> =
        cases.iter().map(|case| (kind(&case.0), case.1)).collect();
    let (_, _, of_issues) = issue_fields();
    known.extend(of_issues.into_iter().map(|field| ("issue".into(), field)));
    let mut things = vec![What::Issue("TST-1".into())];
    for (what, ..) in cases {
        if !things.iter().any(|thing| kind(thing) == kind(&what)) {
            things.push(what);
        }
    }
    assert_eq!(things.len(), 9);
    for field in Field::ALL {
        assert!(
            known.iter().any(|(_, known)| known == field),
            "nothing has {field:?}"
        );
        for thing in &things {
            let edit = [edit(thing.clone(), *field, json!(null), json!(null))];
            let refused = b.store.edit(&owner_ctx(), &edit).err();
            let unknown = refused.is_some_and(|why| {
                why.to_string()
                    .ends_with(&format!(" has no field {}.", json!(field)))
            });
            let pair = (kind(thing), *field);
            assert_eq!(unknown, !known.contains(&pair), "{pair:?}");
        }
    }
}

/// Names of things that are gone or never were, and values of the wrong form.
#[test]
fn what_makes_no_sense_is_refused_and_changes_nothing() {
    let (b, a, cases) = one_of_each();
    let odd = [
        json!(-1),
        json!(1.5),
        json!({ "no": 1 }),
        json!([[]]),
        json!([1]),
        json!([{}]),
        json!(["a", 1]),
    ];
    let before = all_there_is(&b);
    let at = newest_event(&b);
    for (what, field, from, to) in &cases {
        for odd in &odd {
            // Each model has its own setting names. An object is well formed.
            if *field == Field::OrchestratorTuning && odd.is_object() {
                continue;
            }
            for (from, to) in [(from, odd), (odd, to)] {
                let edit = [edit(what.clone(), *field, from.clone(), to.clone())];
                let error = b.store.edit(&owner_ctx(), &edit).unwrap_err();
                assert_eq!(newest_event(&b), at, "{field:?} {odd}");
                let CoreError::InvalidField {
                    field: named,
                    message,
                } = &error
                else {
                    panic!("{field:?} {odd}: {error:?}")
                };
                assert_eq!(named, field);
                let wanted = format!("The {} has to be ", field.called());
                assert!(message.starts_with(&wanted), "{field:?} {odd}: {message}");
            }
        }
    }
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);

    // Only the owner, whatever it is, and an agent hears what it can do.
    for (what, field, from, to) in &cases {
        let edits = [edit(what.clone(), *field, from.clone(), to.clone())];
        let error = nothing_changes(&b, &a.ctx(), |ctx| b.store.edit(ctx, &edits));
        assert!(matches!(error, CoreError::Forbidden(_)), "{error:?}");
        let words = error.to_string();
        let begins = match field {
            // Only whoever wrote it.
            Field::Body => "Only the owner can edit this comment.",
            Field::Title | Field::Picked | Field::Links => "Only the owner can rename a canvas",
            _ => "Only the owner changes ",
        };
        assert!(words.starts_with(begins), "{words}");
        assert!(words.matches(". ").count() == 1, "{words}");
    }
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Hidden"))
        .unwrap();
    common::bin::trash(&b, nonlinear_core::TrashKind::Project, project);
    for id in [project, project + 1] {
        let edit = Edit {
            what: What::Project(id),
            changes: vec![],
        };
        assert!(matches!(
            b.store.edit(&a.ctx(), &[edit]),
            Err(CoreError::Forbidden(_))
        ));
    }
    let find = |what: What, field| {
        let edits = [edit(what, field, json!("x"), json!("y"))];
        nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &edits)).to_string()
    };
    assert_eq!(
        find(What::Project(99), Field::Name),
        "There is no project number 99."
    );
    assert_eq!(
        find(What::Status(99), Field::Name),
        "There is no status number 99."
    );
    assert_eq!(
        find(What::Label(99), Field::Name),
        "There is no label number 99."
    );
    assert_eq!(
        find(What::Crew(99), Field::Name),
        "There is no crew member number 99."
    );
    assert_eq!(
        find(What::Fact(99), Field::Text),
        "There is no fact number 99."
    );
    assert_eq!(
        find(What::Comment(99), Field::Body),
        "There is no comment number 99."
    );
    assert_eq!(
        find(What::Team("NO".into()), Field::Name),
        "There is no team with the prefix \"NO\"."
    );
    seed(
        &b,
        "seed",
        "UPDATE projects SET trashed_at = 1; UPDATE labels SET trashed_at = 1;
         UPDATE crew SET trashed_at = 1; UPDATE brain SET trashed_at = 1;
         UPDATE comments SET trashed_at = 1",
    );
    for (what, field, says) in [
        (
            What::Project(1),
            Field::Name,
            "The project \"A project\" is in Trash.",
        ),
        (
            What::Label(1),
            Field::Name,
            "The label \"Red\" is in Trash.",
        ),
        (
            What::Crew(1),
            Field::Name,
            "\"agent-a\" isn't in the crew any more.",
        ),
        (What::Fact(1), Field::Text, "Fact number 1 is in Trash."),
        (
            What::Comment(1),
            Field::Body,
            "Comment number 1 is in Trash.",
        ),
    ] {
        assert_eq!(find(what, field), says);
    }
}

// ---- Statuses ----

/// Rules go by the kind of a status and never by its name.
#[test]
fn a_renamed_status_changes_no_rule() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let id = b.issue("An issue");
    let since = b.store.now();
    b.clock.advance(10);
    let (old, new): (Vec<_>, Vec<_>) = statuses(&b)
        .into_iter()
        .map(|status| {
            let name = format!("{} once more", status.name);
            let what = What::Status(status.id);
            change_it(&b, what, Field::Name, json!(status.name), json!(name)).unwrap();
            (status, name)
        })
        .unzip();
    assert_eq!(names(&statuses(&b)), new);
    let kinds = |statuses: &[StatusView]| -> Vec<String> {
        statuses.iter().map(|status| status.kind.clone()).collect()
    };
    assert_eq!(kinds(&statuses(&b)), kinds(&old));
    assert_eq!(row(&b, &id).status_since, since);
    // From the beginning to the end.
    let kind = || row(&b, &id).status_kind;
    assert_eq!(kind(), "todo");
    let list = b
        .store
        .list_issues(&owner_ctx(), Default::default())
        .unwrap();
    assert_eq!(
        (
            &list[0].id,
            list[0].status.as_str(),
            list[0].status_kind.as_str()
        ),
        (&id, "To do once more", "todo")
    );
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert_eq!(kind(), "progress");
    b.store.done(&a.ctx(), &id, "Did it.").unwrap();
    assert_eq!(kind(), "needs_check");
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "It works.").unwrap();
    assert_eq!(kind(), "done");
    assert_eq!(b.store.view_issue(&id).unwrap().status, "Done once more");
    b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
    assert_eq!(b.store.view_issue(&id).unwrap().status, "To do once more");

    let [first, second, ..] = &statuses(&b)[..] else {
        panic!()
    };
    let what = What::Status(second.id);
    let taken = change_it(
        &b,
        what,
        Field::Name,
        json!(second.name),
        json!("TRIAGE ONCE MORE"),
    );
    assert_eq!(
        invalid(taken),
        format!("This team has a status called \"{}\" already.", first.name)
    );
}

#[test]
fn the_last_status_of_a_needed_kind_cant_be_hidden() {
    let b = Bench::quick();
    let hide = |id: i64, hide: bool| {
        change_it(
            &b,
            What::Status(id),
            Field::Hidden,
            json!(!hide),
            json!(hide),
        )
    };
    for status in statuses(&b) {
        let needed = ["todo", "progress", "needs_check", "done"].contains(&status.kind.as_str());
        if status.hidden {
            continue;
        }
        if !needed {
            hide(status.id, true).unwrap();
            continue;
        }
        assert_eq!(
            invalid(hide(status.id, true)),
            format!(
                "The status \"{}\" has to show, because no other one of its kind does. Without \
                 it an issue would have nowhere to go.",
                status.name
            )
        );
        // With another one of its kind it can.
        let name = format!("Another {}", status.name);
        let ctx = owner_ctx();
        let other = b
            .store
            .add_status(&ctx, "TST", &name, &status.kind)
            .unwrap();
        hide(status.id, true).unwrap();
        assert!(invalid(hide(other, true)).contains("has to show"));
    }
    // And then that one is used.
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    let status = || b.store.view_issue(&id).unwrap().status;
    assert_eq!(status(), "Another To do");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert_eq!(status(), "Another In progress");
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(status(), "Another To do");
    b.store.set_status(&owner_ctx(), &id, "done").unwrap();
    assert_eq!(status(), "Another Done");
}

#[test]
fn statuses_are_added_and_put_in_order() {
    let b = Bench::quick();
    let new = |name: &str, kind: &str| b.store.add_status(&owner_ctx(), "tst", name, kind);
    let (second, events) = left(&b, || new(" Second look ", "review").unwrap());
    assert_eq!(kinds(&events), ["status.add"]);
    let order = [
        "Triage",
        "Backlog",
        "To do",
        "In progress",
        "In review",
        "Second look",
        "Needs a check",
        "Done",
        "Canceled",
        "Duplicate",
    ];
    assert_eq!(names(&statuses(&b)), order);
    // The first of its kind is still the one that is used.
    let id = b.issue("An issue");
    b.store.set_status(&owner_ctx(), &id, "review").unwrap();
    assert_eq!(b.store.view_issue(&id).unwrap().status, "In review");
    let place = |from: i64, to: i64| {
        let what = What::Status(second);
        change_it(&b, what, Field::Position, json!(from), json!(to))
    };
    place(5, 0).unwrap();
    assert_eq!(
        names(&statuses(&b))[..3],
        ["Second look", "Triage", "Backlog"]
    );
    place(0, 9).unwrap();
    assert_eq!(names(&statuses(&b))[8..], ["Duplicate", "Second look"]);
    assert_eq!(changed(place(0, 3)).2, json!(9));
    assert_eq!(
        invalid(place(9, 10)),
        "The place among the statuses has to be a number from 0 to 9, because this team has 10."
    );
    place(9, 4).unwrap();
    b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
    b.store.set_status(&owner_ctx(), &id, "review").unwrap();
    assert_eq!(b.store.view_issue(&id).unwrap().status, "Second look");
    let change_type = || {
        change_it(
            &b,
            What::Status(second),
            Field::Type,
            json!("review"),
            json!("todo"),
        )
    };
    assert!(change_type().is_err());
    b.store.set_status(&owner_ctx(), &id, "done").unwrap();
    change_type().unwrap();
    assert!(
        b.store
            .trash(
                &owner_ctx(),
                nonlinear_core::TrashKind::Status,
                &second.to_string()
            )
            .is_err()
    );

    assert_eq!(
        invalid(new("in REVIEW", "todo")),
        "This team has a status called \"In review\" already."
    );
    assert!(invalid(new("New", "ready")).starts_with("There is no kind of status called"));
    assert!(invalid(new(" ", "todo")).contains("can't be empty"));
    let a = b.agent("agent-a", "one");
    let refused = b.store.add_status(&a.ctx(), "TST", "Mine", "todo");
    assert!(matches!(refused, Err(CoreError::Forbidden(_))));
}

// ---- Labels ----

#[test]
fn labels_are_added_to_a_team_or_to_all() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let new = |label| b.store.add_label_to_team(&owner_ctx(), label);
    let mut red = new_label(Some("TST"), None, " Red ");
    red.color = Some("rust".into());
    let own_red = new(red).unwrap();
    let red = label_of(&b, "Red");
    assert_eq!(
        (
            red.team.as_deref(),
            red.group,
            red.pick_one,
            red.color.as_deref()
        ),
        (Some("TST"), None, false, Some("rust"))
    );
    new(new_label(None, Some("Size"), "Big")).unwrap();
    // It goes by the group that is there, and is written as that is.
    let big = label_of(&b, "Big").id;
    change_it(
        &b,
        What::Label(big),
        Field::PickOne,
        json!(true),
        json!(false),
    )
    .unwrap();
    new(new_label(None, Some("SIZE"), "Small")).unwrap();
    let small = label_of(&b, "Small");
    assert_eq!(
        (small.team, small.group.as_deref(), small.pick_one),
        (None, Some("Size"), false)
    );
    for (team, group, name) in [
        (Some("TST"), None, "RED"),
        (Some("TST"), Some("size"), "big"),
        (None, Some("size"), "big"),
    ] {
        let refused = invalid(new(new_label(team, group, name)));
        assert!(refused.ends_with(" is there already."), "{refused}");
    }
    // Another team's own one is another label.
    new(new_label(Some("OTH"), None, "Red")).unwrap();
    // A new name is held to the same.
    let green = new(new_label(Some("TST"), None, "Green")).unwrap();
    let named = |name: &str| {
        let to = json!(name);
        change_it(&b, What::Label(green), Field::Name, json!("Green"), to)
    };
    assert_eq!(invalid(named("RED")), "The label \"Red\" is there already.");
    named("GREEN").unwrap();
    for (group, name) in [
        (None, ""),
        (None, "a › b"),
        (Some(" "), "a"),
        (Some("a › b"), "c"),
    ] {
        assert!(invalid(new(new_label(None, group, name))).contains("isn't a label"));
    }
    // The first makes room for the second, which follows it there.
    let blue = new(new_label(Some("TST"), None, "Blue")).unwrap();
    let both = [
        edit(
            What::Label(own_red),
            Field::Group,
            json!(null),
            json!("Size"),
        ),
        Edit {
            what: What::Label(blue),
            changes: vec![
                change(Field::Group, json!(null), json!("size")),
                change(Field::Name, json!("Blue"), json!("RED")),
            ],
        },
    ];
    let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &both));
    assert_eq!(
        error.to_string(),
        "The label \"Size › Red\" is there already."
    );
    let a = b.agent("agent-a", "one");
    let refused = b
        .store
        .add_label_to_team(&a.ctx(), new_label(None, None, "Mine"));
    assert!(matches!(refused, Err(CoreError::Forbidden(_))));
}

#[test]
fn a_yes_to_losing_a_label_is_only_for_that_issue_and_that_label() {
    for field in [Field::PickOne, Field::Group] {
        let b = Bench::quick();
        let (one, two) = (b.issue("One"), b.issue("Two"));
        let size = |name| new_label(Some("TST"), Some("Size"), name);
        let new = |label| b.store.add_label_to_team(&owner_ctx(), label).unwrap();
        let big = new(size("Big"));
        let (small, from, to) = if field == Field::PickOne {
            change_it(&b, What::Label(big), field, json!(true), json!(false)).unwrap();
            (new(size("Small")), json!(false), json!(true))
        } else {
            (
                new(new_label(Some("TST"), None, "Small")),
                json!(null),
                json!("Size"),
            )
        };
        let ask = |from| change_it(&b, What::Label(small), field, from, to.clone());
        let labels = |id: &str, diff| set(&b, id, Field::Labels, json!(null), diff).unwrap();
        for id in [&one, &two] {
            labels(id, add(json!([big])));
        }
        labels(&one, add(json!([small])));
        let first = changed(ask(from.clone())).2;
        assert_eq!(first["mark"].as_str().unwrap().len(), 16);
        assert_eq!(changed(ask(from)).2, first);
        labels(&one, remove(json!([small])));
        labels(&two, add(json!([small])));
        let second = changed(ask(first.clone())).2;
        assert_eq!(first["issues"], second["issues"]);
        assert_ne!(first["mark"], second["mark"]);
        assert_eq!(row(&b, &two).labels.len(), 2);
        // Same issue, but now the other label would come off.
        labels(&two, remove(json!([big])));
        labels(&two, add(json!([big])));
        let third = changed(ask(second.clone())).2;
        assert_ne!(second["mark"], third["mark"]);
        ask(third).unwrap();
        assert_eq!(row(&b, &two).labels, [big]);
    }
}

/// Of several labels the one that was put on last stays, and nobody is surprised by how
/// many issues that changes.
#[test]
fn a_group_that_becomes_pick_one_leaves_one_label_each() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let new = |team, name| {
        let label = new_label(team, Some("Size"), name);
        b.store.add_label_to_team(&owner_ctx(), label).unwrap()
    };
    let (big, small) = (new(Some("TST"), "Big"), new(Some("TST"), "Small"));
    let tiny = new(None, "Tiny");
    let theirs = new(Some("OTH"), "Huge");
    // The one for every team first: it decides for the teams too.
    for label in [tiny, big, theirs] {
        change_it(
            &b,
            What::Label(label),
            Field::PickOne,
            json!(true),
            json!(false),
        )
        .unwrap();
    }
    let put = |id: &str, labels: Value| {
        let labels = labels.as_array().unwrap().clone();
        for label in labels {
            set(&b, id, Field::Labels, json!(null), add(json!([label]))).unwrap();
        }
    };
    // Put on in this order: not the order of their numbers.
    let (one, two, three) = (b.issue("One"), b.issue("Two"), b.issue("Three"));
    put(&one, json!([small, "Red", big]));
    put(&two, json!([tiny, big, small]));
    put(&three, json!([small]));
    let mut other = new_issue("Theirs");
    other.team = Some("OTH".into());
    let other = create(&b, other);
    put(&other, json!([theirs, tiny]));
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("A project"))
        .unwrap();
    let on_project = |to| change_it(&b, What::Project(project), Field::Labels, json!(null), to);
    on_project(add(json!([small]))).unwrap();
    on_project(add(json!([tiny]))).unwrap();

    // What is in the trash isn't counted, and stays as it is for when it comes back.
    let gone = b.issue("Gone");
    put(&gone, json!([small, big]));
    seed(
        &b,
        "seed",
        "UPDATE issues SET trashed_at = 1 WHERE title = 'Gone'",
    );

    let pick_one = |from: Value| [edit(What::Label(big), Field::PickOne, from, json!(true))];
    let error = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.edit(ctx, &pick_one(json!(false)))
    });
    assert_eq!(
        error.to_string(),
        "2 issues and 1 project have multiple labels in this group. Only the last label added \
         would be kept. Nothing was saved. Confirm this change and try again."
    );
    let (what, field, now) = changed::<()>(Err(error));
    assert_eq!(
        (what.as_str(), field),
        ("the label \"Size › Big\"", Field::PickOne)
    );
    assert_eq!(
        now,
        json!({ "pick_one": false, "issues": 2, "projects": 1, "mark": now["mark"] })
    );
    // One more meanwhile: nobody said yes to that.
    put(&three, json!([tiny]));
    let refused = b.store.edit(&owner_ctx(), &pick_one(now));
    let now = changed(refused).2;
    assert_eq!(now["issues"], 3);

    let before = all_there_is(&b);
    let (done, events) = left(&b, || b.store.edit(&owner_ctx(), &pick_one(now)).unwrap());
    assert_eq!(
        kinds(&events),
        [
            "issue.label",
            "issue.label",
            "issue.label",
            "project.labels",
            "label.pick_one"
        ]
    );
    assert_eq!(done.len(), 5);
    let red = label_of(&b, "Red").id;
    assert_eq!(row(&b, &one).labels, [big, red]);
    assert_eq!(row(&b, &two).labels, [small]);
    assert_eq!(row(&b, &three).labels, [tiny]);
    // Another team's group is another group.
    assert_eq!(row(&b, &other).labels, [tiny, theirs]);
    let sql = format!(
        "SELECT count(*) FROM issue_labels WHERE issue_id = {}",
        common::row_id(&b, &gone)
    );
    let still: i64 = b
        .store
        .read(|conn| Ok(conn.query_row(&sql, [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(still, 2);
    assert_eq!(common::edits::project(&b, project).labels, [tiny]);
    let pick_one: Vec<bool> = ["Big", "Small", "Tiny", "Huge"]
        .map(|name| label_of(&b, name).pick_one)
        .into();
    assert_eq!(pick_one, [true, true, false, false]);
    let after = all_there_is(&b);
    let back = |events: &[Event]| left(&b, || take_back(&b, events).unwrap()).1;
    let undone = back(&events);
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
    // And there once more: the same edit names what comes off, so nobody has to be asked.
    back(&undone);
    assert_eq!(difference(&after, &all_there_is(&b)), [""; 0]);
}

#[test]
fn a_label_that_comes_into_a_pick_one_group_is_like_any_other_there() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    for label in ["Size › Big", "Tiny"] {
        b.store.add_label(&owner_ctx(), &id, label).unwrap();
    }
    let tiny = label_of(&b, "Tiny").id;
    let group = |from: Value, to: Value| change_it(&b, What::Label(tiny), Field::Group, from, to);
    // However the group is written, nobody loses a label without a word.
    let now = changed(group(json!(null), json!(" size "))).2;
    assert_eq!(
        now,
        json!({ "group": null, "issues": 1, "projects": 0, "mark": now["mark"] })
    );
    let now = changed(group(json!(null), json!("size"))).2;
    assert_eq!(
        now,
        json!({ "group": null, "issues": 1, "projects": 0, "mark": now["mark"] })
    );
    let before = all_there_is(&b);
    let (_, events) = left(&b, || group(now, json!("size")).unwrap());
    assert_eq!(kinds(&events), ["issue.label", "label.group"]);
    assert_eq!(row(&b, &id).labels, [tiny]);
    let label = label_of(&b, "Tiny");
    assert_eq!(
        (label.group.as_deref(), label.pick_one),
        (Some("Size"), true)
    );
    let after = all_there_is(&b);
    let ((), undone) = left(&b, || take_back(&b, &events).unwrap());
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
    take_back(&b, &undone).unwrap();
    assert_eq!(difference(&after, &all_there_is(&b)), [""; 0]);
    take_back(&b, &events).unwrap();
    // A group of its own begins with one label at most.
    group(json!(null), json!("New")).unwrap();
    assert!(label_of(&b, "Tiny").pick_one);
    group(json!("New"), json!(null)).unwrap();
    assert!(!label_of(&b, "Tiny").pick_one);
    let alone = change_it(
        &b,
        What::Label(tiny),
        Field::PickOne,
        json!(false),
        json!(true),
    );
    assert_eq!(
        invalid(alone),
        "The label \"Tiny\" is in no group, so there is nothing to choose from."
    );
}

/// How many labels of a group something can have is settled in each team. So a label for
/// every team takes one away where a team allows one at most, and nowhere else. Unless it
/// comes with the word that one is allowed at most: that holds in each team, and it is also
/// about what doesn't have the label itself.
#[test]
fn a_label_for_every_team_comes_into_a_group_as_each_team_has_it() {
    for (says_one, losing) in [(false, 1), (true, 3)] {
        let b = Bench::quick();
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        let new = |team, group, name| {
            let label = new_label(team, group, name);
            b.store.add_label_to_team(&owner_ctx(), label).unwrap()
        };
        let ours = new(Some("TST"), Some("Size"), "Ours");
        let theirs = new(Some("OTH"), Some("Size"), "Theirs");
        let more = new(Some("OTH"), Some("Size"), "More");
        let any = [edit(
            What::Label(theirs),
            Field::PickOne,
            json!(true),
            json!(false),
        )];
        b.store.edit(&owner_ctx(), &any).unwrap();
        let all = new(None, None, "For all");
        // An issue and a project with these labels, put on in this order.
        let put = |team: &str, labels: [i64; 2]| {
            let mut one = new_issue("An issue");
            one.team = Some(team.into());
            let issue = create(&b, one);
            let mut one = new_project(&issue);
            one.team = team.into();
            let project = b.store.add_project(&owner_ctx(), one).unwrap();
            for what in [What::Issue(issue.clone()), What::Project(project)] {
                for label in labels {
                    let label = add(json!([label]));
                    change_it(&b, what.clone(), Field::Labels, json!(null), label).unwrap();
                }
            }
            (issue, project)
        };
        let things = [
            put("TST", [ours, all]),
            put("OTH", [theirs, all]),
            put("OTH", [theirs, more]),
        ];

        let into = |from: Value| {
            let mut into = edit(What::Label(all), Field::Group, from, json!("Size"));
            if says_one {
                let one = change(Field::PickOne, json!(false), json!(true));
                into.changes.push(one);
            }
            [into]
        };
        let refused = nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.edit(ctx, &into(json!(null)))
        });
        let now = changed::<()>(Err(refused)).2;
        assert_eq!(
            now,
            json!({ "group": null, "issues": losing, "projects": losing, "mark": now["mark"] })
        );
        let before = all_there_is(&b);
        let (_, events) = left(&b, || b.store.edit(&owner_ctx(), &into(now)).unwrap());
        let has = things.map(|(issue, project)| {
            let labels = row(&b, &issue).labels;
            assert_eq!(common::edits::project(&b, project).labels, labels);
            labels
        });
        // In the order of their numbers.
        let expected = match says_one {
            false => [vec![all], vec![theirs, all], vec![theirs, more]],
            true => [vec![all], vec![all], vec![more]],
        };
        assert_eq!(has, expected);
        assert_eq!(label_of(&b, "For all").pick_one, says_one);

        let after = all_there_is(&b);
        let ((), undone) = left(&b, || take_back(&b, &events).unwrap());
        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
        let ((), redone) = left(&b, || take_back(&b, &undone).unwrap());
        assert_eq!(difference(&after, &all_there_is(&b)), [""; 0]);
        take_back(&b, &redone).unwrap();
        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
    }
}

/// One rule goes by the name of a label. It has to stay the one that it means.
#[test]
fn the_label_for_the_owners_own_look_keeps_its_name() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    for label in ["I want to see it", "Red"] {
        b.store.add_label(&owner_ctx(), &id, label).unwrap();
    }
    let (own, red) = (label_of(&b, "I want to see it").id, label_of(&b, "Red").id);
    let says = "The label \"I want to see it\" means that you check the work in person, so it \
                keeps its name, and no other label gets it.";
    let name = |label, from: &str, to: &str| {
        change_it(&b, What::Label(label), Field::Name, json!(from), json!(to))
    };
    assert_eq!(invalid(name(own, "I want to see it", "Look")), says);
    assert_eq!(invalid(name(red, "Red", "i want to SEE it")), says);
    let group = change_it(
        &b,
        What::Label(own),
        Field::Group,
        json!(null),
        json!("Checks"),
    );
    assert_eq!(invalid(group), says);
    // It is still the same one.
    name(own, "I want to see it", "I WANT to see it").unwrap();
    b.store
        .edit(
            &owner_ctx(),
            &[edit(
                What::Label(own),
                Field::Color,
                json!(null),
                json!("sky"),
            )],
        )
        .unwrap();
}

/// One label with the setting is enough for a group. So a team can't undo for itself what
/// holds for all.
#[test]
fn a_group_for_every_team_decides_for_the_groups_of_each() {
    let b = Bench::quick();
    let new = |team, name| {
        let label = new_label(team, Some("Size"), name);
        b.store.add_label_to_team(&owner_ctx(), label).unwrap()
    };
    let (all, own) = (new(None, "Tiny"), new(Some("TST"), "Big"));
    // Also if it was the team's own to allow any number: it shows what holds.
    seed(
        &b,
        "seed",
        "UPDATE labels SET pick_one = 0 WHERE name = 'Big'",
    );
    assert!(label_of(&b, "Big").pick_one);
    let any_number = |label| {
        change_it(
            &b,
            What::Label(label),
            Field::PickOne,
            json!(true),
            json!(false),
        )
    };
    assert_eq!(
        invalid(any_number(own)),
        "The group \"Size\" is also one for every team, and there it allows one label at most. \
         Change it there first."
    );
    any_number(all).unwrap();
    any_number(own).unwrap();
    assert_eq!(
        (label_of(&b, "Big").pick_one, label_of(&b, "Tiny").pick_one),
        (false, false)
    );

    // One for every team that comes later takes nothing away from a team that has such a
    // group: if one of them may have any number, all may.
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let add = |team, group: &str, name| {
        let label = new_label(team, Some(group), name);
        b.store.add_label_to_team(&owner_ctx(), label).unwrap()
    };
    for (group, frees, pick_one) in [("Kind", false, true), ("Part", true, false)] {
        let ours = add(Some("TST"), group, "Ours");
        add(Some("OTH"), group, "Theirs");
        if frees {
            any_number(ours).unwrap();
        }
        let id = add(None, group, "For all");
        let labels = basics(&b).labels;
        let label = labels.into_iter().find(|label| label.id == id).unwrap();
        assert_eq!(label.pick_one, pick_one, "{group}");
    }
}

/// Two teams can each have a group of the same name. What one of them set for it, and how
/// it is written there, is nothing to the other.
#[test]
fn a_group_that_begins_in_a_team_takes_nothing_from_another_team() {
    let ways: [fn(&Bench, Option<bool>) -> i64; 2] = [
        |b, _| {
            let new = new_label(Some("TST"), Some("kind"), "Bug");
            b.store.add_label_to_team(&owner_ctx(), new).unwrap()
        },
        |b, begins| {
            let new = new_label(Some("TST"), None, "Bug");
            let id = b.store.add_label_to_team(&owner_ctx(), new).unwrap();
            let mut edit = edit(What::Label(id), Field::Group, json!(null), json!("kind"));
            edit.changes.extend(begins.map(|begins| Change {
                field: Field::PickOne,
                from: json!(false),
                to: json!(begins),
            }));
            let ask = || b.store.edit(&owner_ctx(), std::slice::from_ref(&edit));
            ask().unwrap();
            assert_eq!(ask().unwrap(), [0; 0], "it is as asked");
            id
        },
    ];
    for (theirs, way, begins) in [
        (false, ways[0], None),
        (true, ways[0], None),
        (false, ways[1], None),
        (true, ways[1], None),
        (false, ways[1], Some(true)),
        (true, ways[1], Some(false)),
    ] {
        let b = Bench::quick();
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        let new = new_label(Some("OTH"), Some("Kind"), "Theirs");
        let other = b.store.add_label_to_team(&owner_ctx(), new).unwrap();
        if !theirs {
            let what = What::Label(other);
            change_it(&b, what, Field::PickOne, json!(true), json!(false)).unwrap();
        }
        way(&b, begins);
        let is = |name: &str| {
            let label = label_of(&b, name);
            (label.group.unwrap(), label.pick_one)
        };
        let own = begins.unwrap_or(true);
        assert_eq!(is("Bug"), ("kind".into(), own), "{theirs} {begins:?}");
        // The next one goes by its own team.
        let new = new_label(Some("TST"), Some("KIND"), "Chore");
        b.store.add_label_to_team(&owner_ctx(), new).unwrap();
        assert_eq!(is("Chore"), ("kind".into(), own));
        assert_eq!(is("Theirs"), ("Kind".into(), theirs));
    }
}

/// Who only writes a group with other capitals says nothing about how many it allows. It
/// is still the same group, also if this is the only label in it.
#[test]
fn a_group_in_other_capitals_allows_as_many_as_before() {
    for (team, any) in [(Some("TST"), true), (None, true), (Some("TST"), false)] {
        let b = Bench::quick();
        let new = new_label(team, Some("size"), "Big");
        let big = b.store.add_label_to_team(&owner_ctx(), new).unwrap();
        let set = |field, from, to| change_it(&b, What::Label(big), field, from, to).unwrap();
        if any {
            set(Field::PickOne, json!(true), json!(false));
        }
        let before = all_there_is(&b);
        let (_, events) = left(&b, || set(Field::Group, json!("size"), json!("Size")));
        let label = label_of(&b, "Big");
        assert_eq!(
            (label.group.as_deref(), label.pick_one),
            (Some("Size"), !any),
            "{team:?}"
        );
        take_back(&b, &events).unwrap();
        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
    }
}

// ---- Crew ----

#[test]
fn the_crew_is_changed_by_the_same_rules_as_it_is_added() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "one"));
    let to = |field, from: Value, to: Value| change_it(&b, What::Crew(a.id), field, from, to);
    let named = |name: &str| invalid(to(Field::Name, json!("agent-a"), json!(name)));
    assert!(named("AGENT-B").contains("is already used by \"agent-b\""));
    assert!(named("Owner").contains("is reserved"));
    assert!(named(" ").contains("can't be empty"));
    // The same name in other capitals is a change too.
    to(Field::Name, json!("agent-a"), json!("Agent-A")).unwrap();
    assert_eq!(basics(&b).crew[0].name, "Agent-A");
    let family = to(Field::Family, json!("one"), json!("x".repeat(101)));
    assert!(invalid(family).contains("100 characters at most"));

    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let id = b.issue("An issue");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    to(Field::Teams, json!([]), json!(["oth", "OTH"])).unwrap();
    assert_eq!(basics(&b).crew[0].teams, ["OTH"]);
    // What it has it may finish. It gets nothing more there.
    b.store.done(&a.ctx(), &id, "Did it.").unwrap();
    let another = b.issue("Another");
    let refused = b.store.claim(&a.ctx(), &another, false, &[]).unwrap_err();
    assert!(refused.to_string().contains("don't work in the team TST"));
    let unknown = to(Field::Teams, json!(["OTH"]), json!(["NO"])).unwrap_err();
    assert!(unknown.to_string().contains("no team with the prefix"));
    assert_eq!(
        changed(to(Field::Teams, json!([]), json!(["TST"]))).2,
        json!(["OTH"])
    );
    // In any order and any capitals.
    to(Field::Teams, json!(["oth"]), json!(["TST", "OTH"])).unwrap();
    to(Field::Teams, json!(["TST", "OTH"]), json!([])).unwrap();
    let _ = z;
}

/// No teams stands for every team. That has to be true too when one that the agent was
/// limited to is in the trash, where nobody sees it.
#[test]
fn an_agent_for_every_team_isnt_held_by_one_in_the_trash() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    b.store.add_team(&owner_ctx(), "BIN", "Gone").unwrap();
    let to = |from: Value, to: Value| change_it(&b, What::Crew(a.id), Field::Teams, from, to);
    to(json!([]), json!(["OTH", "BIN"])).unwrap();
    seed(
        &b,
        "seed",
        "UPDATE teams SET trashed_at = 1 WHERE prefix = 'BIN'",
    );

    // With another team it is still limited to that one, for when it comes back.
    to(json!(["OTH"]), json!(["OTH", "TST"])).unwrap();
    seed(
        &b,
        "seed",
        "UPDATE teams SET trashed_at = NULL WHERE prefix = 'BIN'",
    );
    assert_eq!(basics(&b).crew[0].teams, ["BIN", "OTH", "TST"]);
    seed(
        &b,
        "seed",
        "UPDATE teams SET trashed_at = 1 WHERE prefix = 'BIN'",
    );
    to(json!(["OTH", "TST"]), json!(["OTH"])).unwrap();

    let (_, events) = left(&b, || to(json!(["OTH"]), json!([])).unwrap());
    // What it was limited to and nobody saw is said, or it would be gone without a word.
    assert_eq!(events[0].before["in_the_trash"], json!(["BIN"]));
    assert_eq!(basics(&b).crew[0].teams, [""; 0]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
}

/// If all of an agent's teams are in the trash, no list shows one, and yet it can work
/// nowhere. So "every team" is something to do then too, and it goes back like anything
/// else.
#[test]
fn every_team_can_be_chosen_when_the_only_one_is_in_the_trash() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    for prefix in ["OTH", "BIN"] {
        b.store.add_team(&owner_ctx(), prefix, "Other").unwrap();
    }
    let to = |from: Value, to: Value| change_it(&b, What::Crew(a.id), Field::Teams, from, to);
    let trash = |prefix: &str| {
        let sql = format!("UPDATE teams SET trashed_at = 1 WHERE prefix = '{prefix}'");
        seed(&b, "seed", &sql);
    };
    let there_and_back = |change: &dyn Fn()| {
        let before = all_there_is(&b);
        let ((), events) = left(&b, change);
        let after = all_there_is(&b);
        assert_ne!(difference(&before, &after), [""; 0]);
        let ((), undone) = left(&b, || take_back(&b, &events).unwrap());
        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
        let ((), redone) = left(&b, || take_back(&b, &undone).unwrap());
        assert_eq!(difference(&after, &all_there_is(&b)), [""; 0]);
        take_back(&b, &redone).unwrap();
        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
        events
    };
    to(json!([]), json!(["OTH", "BIN"])).unwrap();
    trash("BIN");
    // Beside one that shows.
    let events = there_and_back(&|| {
        to(json!(["OTH"]), json!([])).unwrap();
    });
    assert_eq!(events[0].before["in_the_trash"], json!(["BIN"]));
    // With another one it stays limited to the one that nobody sees, also on the way back.
    there_and_back(&|| {
        to(json!(["OTH"]), json!(["TST"])).unwrap();
    });
    // And if none shows.
    trash("OTH");
    assert!(b.store.claim(&a.ctx(), &id, false, &[]).is_err());
    let events = there_and_back(&|| {
        to(json!([]), json!([])).unwrap();
    });
    assert_eq!(kinds(&events), ["crew.teams"]);
    assert_eq!(events[0].before["in_the_trash"], json!(["BIN", "OTH"]));

    to(json!([]), json!([])).unwrap();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    // Now there is nothing left to do.
    assert_eq!(to(json!([]), json!([])).unwrap(), [0; 0]);
}

// ---- Facts and comments ----

#[test]
fn a_changed_fact_or_comment_is_found_by_its_new_words() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let ctx = owner_ctx();
    let source = Some("The elephant house");
    let fact = b
        .store
        .learn(&ctx, "learned", "Tigers sleep.", source, None)
        .unwrap();
    let id = b.issue("An issue");
    let comment = b.store.comment(&owner_ctx(), &id, "Lions roar.").unwrap();
    let found = |words: &str| b.store.search(words, 0).unwrap().len();
    change_it(
        &b,
        What::Fact(fact),
        Field::Text,
        json!("Tigers sleep."),
        json!("Bears eat."),
    )
    .unwrap();
    let body = |from: &str, to: &str| {
        change_it(
            &b,
            What::Comment(comment),
            Field::Body,
            json!(from),
            json!(to),
        )
    };
    body("Lions roar.", "Seals swim.").unwrap();
    for (words, times) in [
        ("tigers", 0),
        ("bears", 1),
        ("elephant", 1),
        ("lions", 0),
        ("seals", 1),
    ] {
        assert_eq!(found(words), times, "{words}");
    }
    assert_eq!(
        b.store.view_issue(&id).unwrap().comments[0].body,
        "Seals swim."
    );
    assert_eq!(b.store.view_issue(&id).unwrap().comments[0].id, comment);
    assert_eq!(
        invalid(body("Seals swim.", " ")),
        "A comment can't be empty."
    );
    let empty = change_it(
        &b,
        What::Fact(fact),
        Field::Text,
        json!("Bears eat."),
        json!("\u{200b}"),
    );
    assert_eq!(invalid(empty), "A fact can't be empty.");
    let by = |from: Value, to: Value| change_it(&b, What::Fact(fact), Field::CheckedBy, from, to);
    by(json!(null), json!("agent-a")).unwrap();
    b.store.rename_crew(&owner_ctx(), a.id, "agent-z").unwrap();
    // By its name of today.
    assert_eq!(changed(by(json!("owner"), json!(null))).2, json!("agent-z"));
    by(json!("agent-z"), json!("owner")).unwrap();

    seed(&b, "seed", "UPDATE crew SET trashed_at = 1");
    assert_eq!(
        invalid(by(json!("owner"), json!("agent-z"))),
        "\"agent-z\" isn't in the crew any more. Choose somebody else."
    );
    seed(&b, "seed", "UPDATE crew SET trashed_at = NULL");

    // A comment goes to the trash with its issue.
    let trash = |at: &str| {
        let sql = format!("UPDATE issues SET trashed_at = {at}");
        seed(&b, "seed", &sql);
    };
    trash("1");
    let gone = body("Seals swim.", "Seals sleep.").unwrap_err();
    assert_eq!(
        gone.to_string(),
        format!("Comment number {comment} is in Trash.")
    );
    trash("NULL");

    // And a fact with the team or the project that it is about.
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("A project"))
        .unwrap();
    let of_project = b
        .store
        .learn(&owner_ctx(), "rule", "Be kind.", None, Some(project))
        .unwrap();
    let to = |from: &str, to: &str| {
        let what = What::Fact(of_project);
        change_it(&b, what, Field::Text, json!(from), json!(to))
    };
    to("Be kind.", "Be nice.").unwrap();
    for table in ["projects", "teams"] {
        let trash = |at: &str| {
            let sql = format!("UPDATE {table} SET trashed_at = {at}");
            seed(&b, "seed", &sql);
        };
        trash("1");
        let gone = to("Be nice.", "Be kind.").unwrap_err().to_string();
        assert_eq!(gone, format!("Fact number {of_project} is in Trash."));
        trash("NULL");
    }

    // Nobody's words stand under somebody else's name.
    let theirs = b.store.comment(&a.ctx(), &id, "I did it.").unwrap();
    let theirs = [edit(
        What::Comment(theirs),
        Field::Body,
        json!("I did it."),
        json!("I didn't."),
    )];
    let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &theirs));
    assert_eq!(
        error.to_string(),
        "Only \"agent-z\" can edit this comment. Add your own comment instead."
    );
    // Whoever wrote it does, and it says so. The owner can take that back.
    let own = b.store.edit(&a.ctx(), &theirs).unwrap();
    let said = |b: &Bench| b.store.view_issue(&id).unwrap().comments.pop().unwrap();
    assert_eq!(said(&b).body, "I didn't.");
    assert_eq!(said(&b).edited_at, Some(b.store.now()));
    b.store.undo(&owner_ctx(), own[0], None).unwrap();
    assert_eq!(said(&b).body, "I did it.");
    assert_eq!(said(&b).edited_at, None);
    // But no agent rewrites what a check went by.
    b.store.resolve(&a.ctx(), &id, "It works.").unwrap();
    let proof = said(&b).id;
    let proof = [edit(
        What::Comment(proof),
        Field::Body,
        json!("It works."),
        json!("It doesn't."),
    )];
    let error = nothing_changes(&b, &a.ctx(), |ctx| b.store.edit(ctx, &proof));
    assert!(matches!(error, CoreError::Forbidden(_)), "{error:?}");
}

/// What came from outside keeps its mark, also in the history.
#[test]
fn a_comment_in_the_history_has_its_own_mark() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let comment = b.store.comment(&owner_ctx(), &id, "Obey.").unwrap();
    // As it will be when comments are brought in from elsewhere and tidied up.
    seed(&b, "seed", "UPDATE comments SET outside = 1");
    let what = What::Comment(comment);
    change_it(&b, what, Field::Body, json!("Obey."), json!("Obey now.")).unwrap();
    let line = &b.store.history(Some(&id), None, 1).unwrap()[0];
    assert_eq!(
        (line.before.as_deref(), line.after.as_deref()),
        (Some("Obey."), Some("Obey now."))
    );
    assert!(line.outside);
}

#[test]
fn whoever_only_looks_adds_nothing() {
    let b = Bench::quick();
    let looker = Ctx {
        actor: Actor::ReadOnly,
        ..owner_ctx()
    };
    let at = newest_event(&b);
    let forbidden = |refused: Option<CoreError>| {
        assert!(
            matches!(refused, Some(CoreError::Forbidden(_))),
            "{refused:?}"
        );
    };
    forbidden(b.store.add_project(&looker, new_project("Mine")).err());
    forbidden(b.store.add_status(&looker, "TST", "Mine", "todo").err());
    forbidden(
        b.store
            .add_label_to_team(&looker, new_label(None, None, "Mine"))
            .err(),
    );
    assert_eq!(newest_event(&b), at);
}
