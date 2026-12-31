//! Changing issues: what an edit does, what it refuses, and who may ask for it. What
//! isn't an issue is in `edit_things.rs`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::sync::Arc;
use std::thread;

use common::edits::{
    Event, add, agent_in, all_there_is, change, change_it, changed, column, difference, drag, edit,
    events_after, every_field_of_an_issue, id_of, invalid, kinds, left, new_project,
    nothing_changes, remove, row, set, status, status_from, take_back,
};
use common::{create, new_issue, newest_event, row_id, seed};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    Actor, CoreError, Ctx, Edit, Field, Flag, IssueView, NewHandoff, NewLabel, Outcome,
    StandDownCode, What,
};
use serde_json::{Value, json};

fn view(b: &Bench, id: &str) -> IssueView {
    b.store.view_issue(id).unwrap()
}

fn claim(b: &Bench, agent: &Agent, id: &str) -> Result<(), CoreError> {
    b.store.claim(&agent.ctx(), id, false, &[]).map(drop)
}

#[test]
fn a_date_range_moves_and_goes_back_as_one_step() {
    let b = Bench::quick();
    let id = b.issue("A week");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("A month"))
        .unwrap();
    for what in [What::Issue(id), What::Project(project)] {
        let dates = |from: Value, to: &str| Edit {
            what: what.clone(),
            changes: vec![
                change(Field::StartsOn, from.clone(), json!(to)),
                change(Field::DueOn, from, json!(to)),
            ],
        };
        let day = "2027-01-12";
        b.store
            .edit(&owner_ctx(), &[dates(Value::Null, day)])
            .unwrap();
        let (_, events) = left(&b, || {
            b.store
                .edit(&owner_ctx(), &[dates(json!(day), "2027-02-01")])
                .unwrap()
        });
        take_back(&b, &events).unwrap();
        for (field, wrong) in [
            (Field::StartsOn, "2027-01-13"),
            (Field::DueOn, "2027-01-11"),
        ] {
            let error = nothing_changes(&b, &owner_ctx(), |ctx| {
                b.store
                    .edit(ctx, &[edit(what.clone(), field, json!(day), json!(wrong))])
            });
            assert!(matches!(error, CoreError::Invalid(_)), "{error}");
        }
    }
}

// ---- What it finds and what it does ----

#[test]
fn a_description_joins_separate_edits_and_undo_keeps_the_other_one() {
    let b = Bench::quick();
    let mut new = new_issue("Two paragraphs");
    let start = "First.\n\nLast.";
    new.description = start.into();
    let id = create(&b, new);
    let a = b.agent("agent-a", "one");
    claim(&b, &a, &id).unwrap();
    let theirs = "Earlier.\n\nLast.";
    let field = Field::Description;
    b.store
        .edit(
            &a.ctx(),
            &[edit(
                What::Issue(id.clone()),
                field,
                json!(start),
                json!(theirs),
            )],
        )
        .unwrap();
    let write = |text: &str| set(&b, &id, field, json!(start), json!(text));
    let (_, events) = left(&b, || write("First.\n\nLater.").unwrap());
    assert_eq!(view(&b, &id).description, "Earlier.\n\nLater.");
    take_back(&b, &events).unwrap();
    assert_eq!(view(&b, &id).description, theirs);
    assert!(matches!(
        write("Other.\n\nLast."),
        Err(CoreError::Changed { .. })
    ));
    assert_eq!(view(&b, &id).description, theirs);
}

#[test]
fn an_edit_that_finds_something_else_changes_nothing() {
    let b = Bench::quick();
    let id = b.issue("As it was");
    set(&b, &id, Field::Title, json!("As it was"), json!("Theirs")).unwrap();
    let mine = [Edit {
        what: What::Issue(id.clone()),
        changes: vec![
            change(Field::Priority, json!(0), json!(1)),
            change(Field::Title, json!("As it was"), json!("Mine")),
        ],
    }];
    let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &mine));
    assert_eq!(
        error.to_string(),
        "TST-1 now has a different title. Nothing was saved. Review the current value before deciding."
    );
    assert_eq!(
        changed::<()>(Err(error)),
        ("TST-1".into(), Field::Title, json!("Theirs"))
    );
    // Somebody was quicker with the very same change. Nobody has lost anything.
    let same = set(&b, &id, Field::Title, json!("As it was"), json!("Theirs"));
    assert_eq!(same.unwrap(), [0; 0]);
}

/// Two at the same moment: one of them wins, and the other hears of it.
#[test]
fn of_two_at_once_one_is_told_what_stands_there_now() {
    let b = Bench::quick();
    let id = b.issue("As it was");
    let store = Arc::new(b.store);
    for round in 0..20 {
        let was = store.view_issue(&id).unwrap().title;
        let tries: Vec<_> = (0..4)
            .map(|who| {
                let (store, id, was) = (Arc::clone(&store), id.clone(), was.clone());
                thread::spawn(move || {
                    let mine = format!("Title {round} by {who}");
                    let edit = edit(What::Issue(id), Field::Title, json!(was), json!(mine));
                    (mine, store.edit(&owner_ctx(), &[edit]))
                })
            })
            .collect();
        let tries: Vec<_> = tries.into_iter().map(|one| one.join().unwrap()).collect();
        let now = store.view_issue(&id).unwrap().title;
        let (won, told): (Vec<_>, Vec<_>) = tries.into_iter().partition(|(_, done)| done.is_ok());
        assert_eq!(won.len(), 1, "{won:?}");
        assert_eq!(won[0].0, now);
        for (_, refused) in told {
            assert_eq!(changed(refused).2, json!(now));
        }
    }
}

#[test]
fn several_issues_change_together_or_not_at_all() {
    let b = Bench::quick();
    let ids: Vec<String> = (1..=50).map(|n| b.issue(&format!("Issue {n}"))).collect();
    // Each has another one to begin with.
    for (n, id) in ids.iter().enumerate() {
        let was = u8::try_from(n % 4).unwrap();
        set(&b, id, Field::Priority, json!(0), json!(was)).unwrap();
    }
    let edits: Vec<Edit> = ids
        .iter()
        .enumerate()
        .map(|(n, id)| {
            let what = What::Issue(id.clone());
            edit(what, Field::Priority, json!(n % 4), json!(4))
        })
        .collect();
    set(&b, "TST-31", Field::Priority, json!(2), json!(1)).unwrap();
    let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &edits));
    assert_eq!(
        changed::<()>(Err(error)),
        ("TST-31".into(), Field::Priority, json!(1))
    );

    set(&b, "TST-31", Field::Priority, json!(1), json!(2)).unwrap();
    let ctx = owner_ctx();
    let (done, events) = left(&b, || b.store.edit(&ctx, &edits).unwrap());
    assert!(ids.iter().all(|id| row(&b, id).priority == 4));
    // One for each, and all of one request.
    assert_eq!(done, events.iter().map(|e| e.id).collect::<Vec<_>>());
    assert_eq!(events.len(), 50);
    // Asked again, it is the first answer, and nothing more is done.
    let (again, events) = left(&b, || b.store.edit(&ctx, &edits).unwrap());
    assert_eq!((again, events), (done, Vec::new()));
}

/// One call can be about many things, and nobody can tell them apart by what a sentence
/// calls them: an issue has another ID after a move, and a project goes by its name. So a
/// refusal says which one it was, in the words of whoever asked.
#[test]
fn a_change_that_somebody_else_made_first_is_named_as_the_call_named_it() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (one, two) = (b.issue("One"), b.issue("Two"));
    // The second one goes to another team, and whoever asks still has its old ID.
    b.store
        .move_to_team(
            &owner_ctx(),
            std::slice::from_ref(&two),
            "OTH",
            &std::collections::BTreeMap::new(),
        )
        .unwrap();
    set(&b, "OTH-1", Field::Priority, json!(0), json!(3)).unwrap();
    let both = [
        edit(
            What::Issue(one.clone()),
            Field::Priority,
            json!(0),
            json!(1),
        ),
        edit(
            What::Issue(two.clone()),
            Field::Priority,
            json!(0),
            json!(1),
        ),
    ];
    let named = |error: CoreError| match error {
        CoreError::Changed {
            what, field, asked, ..
        } => (what, field, asked),
        other => panic!("not refused because of a change: {other:?}"),
    };
    let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &both));
    assert_eq!(
        named(error),
        (
            "OTH-1".into(),
            Field::Priority,
            Some(What::Issue(two.clone()))
        )
    );
    // The same for the lines of what done means, which are compared elsewhere.
    let lines = edit(
        What::Issue(two.clone()),
        Field::DoneMeans,
        json!([{ "id": 99, "text": "Never there" }]),
        json!([{ "id": 99, "text": "Another text" }]),
    );
    let with_lines = [both[0].clone(), lines];
    let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &with_lines));
    assert_eq!(
        named(error),
        (
            "OTH-1".into(),
            Field::DoneMeans,
            Some(What::Issue(two.clone()))
        )
    );
    // And for a card that is dragged from where it no longer is.
    let [todo, progress] = ["todo", "progress"].map(|kind| status(&b, "OTH", kind));
    let error = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.place(ctx, &two, progress, todo, None, None)
    });
    assert_eq!(
        named(error),
        ("OTH-1".into(), Field::Status, Some(What::Issue(two)))
    );
}

/// Each change is one event. What it says is enough to go back, and back again.
#[test]
fn each_field_has_one_event_with_both_values() {
    let (b, _, cases) = every_field_of_an_issue();
    let issue = row_id(&b, "TST-1");
    let mut kinds_seen = Vec::new();
    for (field, from, to) in cases {
        let has_a_new_line = field == Field::DoneMeans;
        let before = all_there_is(&b);
        let (done, events) = left(&b, || {
            set(&b, "TST-1", field, from.clone(), to.clone()).unwrap()
        });
        let after = all_there_is(&b);
        assert_ne!(difference(&before, &after), [""; 0], "{field:?}");
        let [event] = events.as_slice() else {
            panic!("{field:?}: {events:?}");
        };
        assert_eq!(done, [event.id]);
        assert_eq!((event.issue, event.actor.as_str()), (Some(issue), "owner"));
        let name = json!(field).as_str().unwrap().to_owned();
        for side in [&event.before, &event.after] {
            assert!(side["fields"].get(&name).is_some(), "{field:?}: {side}");
        }
        assert_ne!(event.before["fields"][&name], event.after["fields"][&name]);
        kinds_seen.push(event.kind.clone());

        // Once more, or somebody was quicker with the same. Nobody has lost anything.
        let again = || set(&b, "TST-1", field, from.clone(), to.clone());
        if has_a_new_line {
            // A new line has no number, so it can't be told from a second one like it.
            nothing_changes(&b, &owner_ctx(), |_| again());
        } else {
            let (done, more) = left(&b, || {
                again().unwrap_or_else(|why| panic!("{field:?}, once more: {why}"))
            });
            assert_eq!((done.len(), more.len()), (0, 0), "{field:?}: {more:?}");
        }
        assert_eq!(difference(&after, &all_there_is(&b)), [""; 0], "{field:?}");

        // Back, and back again.
        let (_, undone) = left(&b, || take_back(&b, &events).unwrap());
        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0], "{field:?}");
        assert_eq!(undone.len(), 1, "{field:?}");
        assert_eq!(undone[0].before["fields"], event.after["fields"]);
        assert_eq!(undone[0].after["fields"], event.before["fields"]);
        take_back(&b, &undone).unwrap();
        assert_eq!(difference(&after, &all_there_is(&b)), [""; 0], "{field:?}");
        // For the next one it is as it was.
        take_back(&b, &events).unwrap();
    }
    let count = kinds_seen.len();
    kinds_seen.sort();
    kinds_seen.dedup();
    assert_eq!(kinds_seen.len(), count, "each has a kind of its own");
}

#[test]
fn all_fields_of_an_issue_change_in_one_step_and_go_back_in_one() {
    let (b, _, cases) = every_field_of_an_issue();
    let before = all_there_is(&b);
    let changes = cases.into_iter().map(|(f, from, to)| change(f, from, to));
    let all = Edit {
        what: What::Issue("TST-1".into()),
        changes: changes.collect(),
    };
    let (done, events) = left(&b, || b.store.edit(&owner_ctx(), &[all]).unwrap());
    // The place comes with the status.
    assert_eq!((done.len(), events.len()), (19, 19));
    let issue = view(&b, "TST-1");
    assert_eq!(
        (issue.title.as_str(), issue.priority, issue.estimate),
        ("Another title", 2, Some(2.5))
    );
    assert_eq!(issue.status_kind, "review");
    assert_eq!(row(&b, "TST-1").order, 17.25);
    assert_eq!(issue.owners, ["owner", "agent-a"]);
    assert_eq!(issue.labels, ["Red"]);
    assert_eq!(issue.touches, ["src/a.rs", "docs"]);
    take_back(&b, &events).unwrap();
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
}

/// Nobody writes something that no reader of it expects.
#[test]
fn a_value_of_the_wrong_form_is_refused_by_name() {
    let (b, _, cases) = every_field_of_an_issue();
    let odd = [
        json!(null),
        json!(true),
        json!(-1),
        json!(1.5),
        json!("Something else"),
        json!(["a", 1]),
        json!([[]]),
        json!({ "add": [] }),
        json!({ "add": [{}], "remove": [] }),
        json!({ "no": 1 }),
        json!([{ "no": 1 }]),
        json!([{ "id": "1" }]),
    ];
    let before = all_there_is(&b);
    for (field, from, to) in &cases {
        let mut refused = 0;
        for odd in &odd {
            for (from, to) in [(from, odd), (odd, to)] {
                let edit = edit(
                    What::Issue("TST-1".into()),
                    *field,
                    from.clone(),
                    to.clone(),
                );
                let at = newest_event(&b);
                match b.store.edit(&owner_ctx(), &[edit]) {
                    // It may be a form that this field has.
                    Ok(_) => {
                        let events = events_after(&b, at);
                        take_back(&b, &events).unwrap();
                        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0], "{field:?}");
                        continue;
                    }
                    Err(CoreError::Changed { field: named, .. }) => assert_eq!(named, *field),
                    Err(CoreError::InvalidField { field: named, .. }) => {
                        refused += 1;
                        assert_eq!(named, *field);
                    }
                    Err(CoreError::Invalid(message)) => {
                        refused += 1;
                        let named = message.contains(field.called());
                        let its_own = message.starts_with("A title")
                            || message.starts_with("A \"done means\"")
                            || message.contains("in the crew")
                            || message.contains("isn't an issue ID")
                            || message.contains("isn't a label");
                        assert!(named || its_own, "{field:?} {odd}: {message}");
                    }
                    other => panic!("{field:?} {odd}: {other:?}"),
                }
                assert_eq!(newest_event(&b), at, "{field:?} {odd}");
            }
        }
        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0], "{field:?}");
        assert!(refused >= 12, "{field:?} takes nearly anything: {refused}");
    }
    let message = |field, from, to| invalid(set(&b, "TST-1", field, from, to));
    assert_eq!(
        message(Field::Status, json!("To do"), json!(3)),
        "The status has to be the number of a status."
    );
    assert_eq!(
        message(Field::DueOn, json!(null), json!("tomorrow")),
        "The due date has to be a day such as 2026-12-31, or null for none."
    );
    // A day that never was.
    // And one that would be sorted the wrong way round.
    for day in [
        "2026-02-30",
        "2026-2-3",
        "20260203",
        "2026-02-03T10:00:00",
        "-009999-01-01",
    ] {
        assert!(message(Field::DueOn, json!(null), json!(day)).contains("a day such as"));
    }
}

#[test]
fn a_field_that_a_thing_does_not_have_is_refused_by_name() {
    let (b, a, of_issues) = common::edits::issue_fields();
    // Whoever may not change the issue at all hears that first.
    claim(&b, &a, "TST-1").unwrap();
    let (before, at) = (all_there_is(&b), newest_event(&b));
    for field in Field::ALL.iter().filter(|field| !of_issues.contains(field)) {
        for ctx in [owner_ctx(), a.ctx()] {
            let what = What::Issue("TST-1".into());
            let edit = [edit(what, *field, json!(null), json!(null))];
            let error = b.store.edit(&ctx, &edit).unwrap_err();
            let wanted = format!(
                "An issue has no field \"{}\".",
                json!(field).as_str().unwrap()
            );
            assert_eq!(invalid::<()>(Err(error)), wanted);
        }
    }
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
    assert_eq!(newest_event(&b), at);
    let twice = Edit {
        what: What::Issue("TST-1".into()),
        changes: vec![change(Field::Priority, json!(0), json!(1))],
    };
    let twice = [twice.clone(), twice];
    let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &twice));
    assert_eq!(
        error.to_string(),
        "This asks twice for TST-1 to have another priority. Say once what it should be."
    );
}

/// Halves of halves have many digits, and each of them counts when `from` is compared.
#[test]
fn a_place_is_the_same_number_after_it_has_travelled() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let mut order = row(&b, &id).order;
    for next in [
        1.0_f64 / 3.0,
        0.1 + 0.2,
        -0.000_244_140_625_000_123_4,
        5e-324,
        123_456_789.123_456_78,
        1.797e308,
    ] {
        let sent = serde_json::to_string(&edit(
            What::Issue(id.clone()),
            Field::Order,
            json!(order),
            json!(next),
        ));
        let received: Edit = serde_json::from_str(&sent.unwrap()).unwrap();
        b.store.edit(&owner_ctx(), &[received]).unwrap();
        order = row(&b, &id).order;
        assert_eq!(order.to_bits(), next.to_bits(), "{next}");
        // What the history says is the same number too.
        let last = events_after(&b, newest_event(&b) - 1);
        assert_eq!(last[0].after["fields"]["order"], json!(next));
    }
}

#[test]
fn whoever_searches_finds_the_new_words_and_not_the_old() {
    let b = Bench::quick();
    let mut new = new_issue("Purple elephants");
    new.description = "They dance.".into();
    new.done_means = vec!["Nobody sneezes.".into()];
    let id = create(&b, new);
    let found = |words: &str| b.store.search(words, 0).unwrap().len();
    for words in ["elephants", "dance", "sneezes"] {
        assert_eq!(found(words), 1, "{words}");
    }
    let from = json!("Purple elephants");
    set(&b, &id, Field::Title, from, json!("Green giraffes")).unwrap();
    assert_eq!((found("elephants"), found("giraffes")), (0, 1));
    // A copy is told by the title of today.
    let copy = |title: &str| b.store.create_issue(&owner_ctx(), new_issue(title), false);
    assert!(matches!(
        copy("Green giraffes"),
        Err(CoreError::StandDown {
            code: StandDownCode::LikelyDuplicate,
            ..
        })
    ));
    copy("Purple elephants").unwrap();
    set(
        &b,
        &id,
        Field::Description,
        json!("They dance."),
        json!("They sleep."),
    )
    .unwrap();
    assert_eq!((found("dance"), found("sleep")), (0, 1));
    let line = view(&b, &id).done_means[0].id;
    let lines = json!([{ "id": line, "text": "Nobody sneezes." }]);
    let to = json!([{ "id": line, "text": "Nobody coughs." }]);
    set(&b, &id, Field::DoneMeans, lines, to).unwrap();
    assert_eq!((found("sneezes"), found("coughs")), (0, 1));
    assert_eq!((found("giraffes"), found("sleep")), (1, 1));
}

// ---- Sets ----

#[test]
fn owners_and_labels_are_sets() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    for name in ["agent-a", "agent-b"] {
        b.agent(name, "one");
    }
    // Two who both looked before either of them changed something.
    let owners = |b: &Bench| view(b, &id).owners;
    set(
        &b,
        &id,
        Field::Owners,
        remove(json!(["agent-a"])),
        add(json!(["agent-a"])),
    )
    .unwrap();
    set(
        &b,
        &id,
        Field::Owners,
        remove(json!(["owner"])),
        add(json!(["owner"])),
    )
    .unwrap();
    assert_eq!(owners(&b), ["owner", "agent-a"]);
    // `from` may say nothing.
    set(
        &b,
        &id,
        Field::Owners,
        json!(null),
        add(json!(["AGENT-B", "agent-a"])),
    )
    .unwrap();
    assert_eq!(owners(&b), ["owner", "agent-a", "agent-b"]);
    let (_, events) = left(&b, || {
        let both = json!({ "add": ["agent-a"], "remove": ["owner", "agent-b"] });
        set(&b, &id, Field::Owners, json!(null), both).unwrap()
    });
    assert_eq!(owners(&b), ["agent-a"]);
    // Only what was really changed.
    let [event] = events.as_slice() else {
        panic!("{events:?}")
    };
    assert_eq!(event.after["fields"]["owners"]["add"], json!([]));
    assert_eq!(event.before["fields"]["owners"]["remove"], json!([]));
    let nobody = set(&b, &id, Field::Owners, json!(null), add(json!(["agent-x"])));
    assert_eq!(
        invalid(nobody),
        "There's nobody called \"agent-x\" in the crew."
    );
    // Taking away what isn't there is what was wanted.
    let gone = set(
        &b,
        &id,
        Field::Owners,
        json!(null),
        remove(json!(["owner"])),
    );
    assert_eq!(gone.unwrap(), [0; 0]);

    // Whoever isn't in the crew any more can go, and can't come.
    seed(
        &b,
        "seed",
        "UPDATE crew SET trashed_at = 1 WHERE name IN ('agent-a', 'agent-b')",
    );
    let comes = set(&b, &id, Field::Owners, json!(null), add(json!(["agent-b"])));
    assert_eq!(
        invalid(comes),
        "\"agent-b\" isn't in the crew any more. Choose somebody else."
    );
    let goes = remove(json!(["agent-a"]));
    set(&b, &id, Field::Owners, json!(null), goes).unwrap();
    assert_eq!(owners(&b), [""; 0]);

    // Labels by number and in words. One that nobody has is made.
    b.store.add_label(&owner_ctx(), &id, "Red").unwrap();
    let labels = |b: &Bench| view(b, &id).labels;
    let red = row(&b, &id).labels[0];
    let label = |from, to| set(&b, &id, Field::Labels, from, to);
    let (_, events) = left(&b, || {
        let both = json!({ "add": ["blue", "Size › Big"], "remove": [red] });
        label(json!(null), both).unwrap()
    });
    assert_eq!(
        kinds(&events),
        ["label.create", "label.create", "issue.label"]
    );
    assert_eq!(labels(&b), ["blue", "Size › Big"]);
    label(json!(null), add(json!([red]))).unwrap();
    label(json!(null), add(json!(["RED"]))).unwrap();
    assert_eq!(labels(&b), ["blue", "Red", "Size › Big"]);
    label(json!(null), remove(json!(["Blue"]))).unwrap();
    assert_eq!(labels(&b), ["Red", "Size › Big"]);
    assert_eq!(
        invalid(label(json!(null), remove(json!(["purple"])))),
        "This team has no label \"purple\"."
    );
    for unknown in [add(json!([99])), remove(json!([99]))] {
        assert_eq!(
            invalid(label(json!(null), unknown)),
            "The labels name number 99, and this team has no such label."
        );
    }
    // Numbers begin at 1.
    for number in [0, -1] {
        for diff in [add(json!([number])), remove(json!([number]))] {
            let refused = invalid(label(json!(null), diff));
            assert!(refused.ends_with("with the labels' numbers."), "{refused}");
        }
    }
    // A label of another team has a name, and a number says nothing to a person. An undo
    // meets one when the issue has gone to another team since.
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let theirs = nonlinear_core::NewLabel {
        team: Some("OTH".into()),
        group: Some("Size".into()),
        name: "Wide".into(),
        color: None,
    };
    let theirs = b.store.add_label_to_team(&owner_ctx(), theirs).unwrap();
    assert_eq!(
        invalid(label(json!(null), add(json!([theirs])))),
        "The label \"Size › Wide\" belongs to the team OTH. An issue of another team can't have \
         it."
    );
    // To take one off that isn't on is as good as done, whoever it belongs to.
    label(json!(null), remove(json!([theirs]))).unwrap();
    // One that was removed for good has no name any more, and is no label of anybody.
    let gone = nonlinear_core::TrashId {
        kind: nonlinear_core::TrashKind::Label,
        id: theirs.to_string(),
    };
    b.store.trash(&owner_ctx(), gone.kind, &gone.id).unwrap();
    let seen = nonlinear_core::testing::shown(&b.store, &[gone]);
    assert!(b.store.empty_trash(&owner_ctx(), &seen).unwrap().finished);
    assert_eq!(
        invalid(label(json!(null), add(json!([theirs])))),
        format!("The labels name number {theirs}, and this team has no such label.")
    );
}

/// A label that is off already is as good as taken off, whatever became of it since. So a
/// change that put it on can still be taken back.
#[test]
fn a_label_that_is_gone_since_is_as_good_as_taken_off() {
    for (taken_off, in_the_trash) in [(true, false), (false, true), (true, true)] {
        let b = Bench::quick();
        let id = b.issue("An issue");
        let red = b.store.add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: Some("TST".into()),
                group: None,
                name: "Red".into(),
                color: None,
            },
        );
        let red = json!([red.unwrap()]);
        let label = |diff| set(&b, &id, Field::Labels, json!(null), diff).unwrap();
        let (_, events) = left(&b, || label(add(red.clone())));
        if taken_off {
            label(remove(red));
        }
        if in_the_trash {
            seed(&b, "seed", "UPDATE labels SET trashed_at = 1");
        }
        take_back(&b, &events).unwrap();
        assert_eq!(view(&b, &id).labels, [""; 0]);
    }
}

/// Of a group with one label at most, a new label takes the old one off. If that isn't
/// the one that was seen there, whoever asks is told.
#[test]
fn a_label_that_takes_another_off_has_to_have_seen_it() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    for size in ["Size › Big", "Size › Small", "Size › Tiny"] {
        b.store.add_label(&owner_ctx(), &id, size).unwrap();
    }
    let (big, small, tiny) = (1, 2, 3);
    assert_eq!(row(&b, &id).labels, [tiny]);
    let label = |from, to| set(&b, &id, Field::Labels, from, to);
    let was_big = json!({ "add": [big], "remove": [small] });
    let refused = label(was_big, add(json!([small])));
    assert_eq!(
        changed(refused),
        ("TST-1".into(), Field::Labels, json!([tiny]))
    );
    assert_eq!(row(&b, &id).labels, [tiny]);
    let (_, events) = left(&b, || {
        let was_tiny = json!({ "add": [tiny], "remove": [small] });
        label(was_tiny, add(json!([small]))).unwrap()
    });
    assert_eq!(row(&b, &id).labels, [small]);
    // The event says what else came off, so that it can come back.
    assert_eq!(
        events[0].after["fields"]["labels"],
        json!({ "add": [small], "remove": [tiny] })
    );
    take_back(&b, &events).unwrap();
    assert_eq!(row(&b, &id).labels, [tiny]);
    // Whoever says nothing about it takes what comes.
    label(json!(null), add(json!([big]))).unwrap();
    assert_eq!(row(&b, &id).labels, [big]);
    // One after the other in one edit: the last one stays.
    label(json!(null), add(json!([small, tiny]))).unwrap();
    assert_eq!(row(&b, &id).labels, [tiny]);
}

#[test]
fn the_label_for_the_owners_own_look_brings_its_level_and_takes_it_along() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let label = |to| set(&b, &id, Field::Labels, json!(null), to).unwrap();
    let level = || (view(&b, &id).own_proof_level, view(&b, &id).proof_level);
    assert_eq!(level(), (None, "agent".into()));
    let before = all_there_is(&b);
    let (_, events) = left(&b, || label(add(json!(["I want to see it"]))));
    assert_eq!(level(), (Some("owner".into()), "owner".into()));
    let (_, off) = left(&b, || label(remove(json!(["I want to see it"]))));
    assert_eq!(level(), (None, "agent".into()));
    take_back(&b, &off).unwrap();
    assert_eq!(level().0.as_deref(), Some("owner"));
    take_back(&b, &events).unwrap();
    for table in ["issues", "issue_labels"] {
        assert_eq!(before[table], all_there_is(&b)[table]);
    }
}

// ---- Done means ----

/// The lines as the window sends them, all of them as they are.
fn lines(b: &Bench, id: &str) -> Value {
    let lines = view(b, id).done_means;
    let lines = lines.iter().map(|l| json!({ "id": l.id, "text": l.text }));
    lines.collect()
}

#[test]
fn done_means_lines_keep_their_proof_when_moved_or_reworded() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mut new = new_issue("An issue");
    new.done_means = ["First.", "Second.", "Third."].map(Into::into).into();
    let id = create(&b, new);
    claim(&b, &a, &id).unwrap();
    b.store
        .prove(&a.ctx(), &id, Some(2), "I saw it.", None)
        .unwrap();
    let texts = |b: &Bench| -> Vec<(String, Option<String>)> {
        let lines = view(b, &id).done_means.into_iter();
        lines.map(|line| (line.text, line.proof)).collect()
    };
    let numbers: Vec<i64> = view(&b, &id).done_means.iter().map(|l| l.id).collect();
    let [first, second, third] = numbers[..] else {
        panic!()
    };
    let proof = || Some("I saw it.".to_owned());
    let to = |to: Value| set(&b, &id, Field::DoneMeans, lines(&b, &id), to);

    // Moved, with a new one between. Its words can be left out.
    let start = all_there_is(&b);
    let (_, events) = left(&b, || {
        to(json!([{ "id": second }, { "text": " New. " }, { "id": first, "text": "First." }]))
            .unwrap()
    });
    assert_eq!(
        texts(&b),
        [
            ("Second.".into(), proof()),
            ("New.".into(), None),
            ("First.".into(), None)
        ]
    );
    let line = &view(&b, &id).done_means[0];
    assert_eq!((line.id, line.by.as_deref()), (second, Some("agent-a")));
    let new = view(&b, &id).done_means[1].id;
    assert!(new > third);
    // The one that was taken away comes back as it was, with its number.
    take_back(&b, &events).unwrap();
    assert_eq!(difference(&start, &all_there_is(&b)), [""; 0]);

    // Other words: somebody has to say whether it is still met.
    let reworded = |more: Value| {
        let mut line = json!({ "id": second, "text": "Second, and well." });
        line.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        json!([{ "id": first }, line, { "id": third }])
    };
    let asked = [edit(
        What::Issue(id.clone()),
        Field::DoneMeans,
        lines(&b, &id),
        reworded(json!({})),
    )];
    let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &asked));
    assert_eq!(
        error.to_string(),
        "This requirement was met before your edit. Specify whether it’s still met.\n> Second."
    );
    let (_, events) = left(&b, || to(reworded(json!({ "still_met": true }))).unwrap());
    assert_eq!(texts(&b)[1], ("Second, and well.".into(), proof()));
    take_back(&b, &events).unwrap();
    assert_eq!(difference(&start, &all_there_is(&b)), [""; 0]);

    let (_, events) = left(&b, || to(reworded(json!({ "still_met": false }))).unwrap());
    let line = &view(&b, &id).done_means[1];
    assert_eq!((&line.met_at, &line.proof, &line.by), (&None, &None, &None));
    assert_eq!(row(&b, &id).done_means, (0, 3));
    // What it was proven with is still known.
    let kept = &events[0].before["fields"]["done_means"][1]["met"];
    assert_eq!(kept["proof"], "I saw it.");
    take_back(&b, &events).unwrap();
    assert_eq!(difference(&start, &all_there_is(&b)), [""; 0]);

    // One that isn't met has nothing to say about it.
    let words = json!([{ "id": first, "text": "1st." }, { "id": second }, { "id": third }]);
    to(words).unwrap();
    // What shows that it is met has to be there: a file on this issue, and somebody known.
    let shown_by = |met: Value| {
        invalid(to(
            json!([{ "id": first, "met": met }, { "id": second }, { "id": third }]),
        ))
    };
    assert_eq!(
        shown_by(json!({ "attachment": 99, "version": 1 })),
        "The proof of a line on TST-1 names a file that isn't on it."
    );
    assert_eq!(
        shown_by(json!({ "at": 1, "by": "crew:99" })),
        "The proof of a line on TST-1 names somebody who isn't known here."
    );
    // Without other words a line can be made unmet too.
    to(json!([{ "id": first }, { "id": second, "still_met": false }, { "id": third }])).unwrap();
    assert_eq!(row(&b, &id).done_means, (0, 3));
    // Somebody saw it met, and it isn't any more.
    let still = to(json!([{ "id": first }, { "id": second, "still_met": true }, { "id": third }]));
    assert_eq!(changed(still).1, Field::DoneMeans);
}

/// The owner ticks a line. Whoever asks gives no time, so that all times are by one clock.
#[test]
fn a_line_ticked_by_hand_gets_its_time_from_the_core() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mut new = new_issue("An issue");
    new.done_means = ["First.", "Second."].map(Into::into).into();
    let id = create(&b, new);
    let [first, second] = view(&b, &id)
        .done_means
        .iter()
        .map(|line| line.id)
        .collect::<Vec<_>>()[..]
    else {
        panic!()
    };
    let to = |to: Value| set(&b, &id, Field::DoneMeans, lines(&b, &id), to);
    let tick = |line: i64| {
        let met = |id: i64| match id == line {
            true => json!({ "id": id, "met": {} }),
            false => json!({ "id": id }),
        };
        json!([met(first), met(second)])
    };
    let start = all_there_is(&b);
    b.pass(5 * 60_000);
    let ticked_at = nonlinear_core::Clock::now(&*b.clock);
    let (_, events) = left(&b, || to(tick(second)).unwrap());
    let line = |at: usize| view(&b, &id).done_means[at].clone();
    assert_eq!(
        (line(1).met_at, line(1).by),
        (Some(ticked_at), Some("owner".into()))
    );
    assert_eq!((line(1).proof, line(0).met_at), (None, None));
    let brief = b.store.brief(&a.ctx(), &id, None).unwrap();
    assert!(
        brief.contains("2. Met. Marked by the owner, without proof. It says"),
        "{brief}"
    );

    // Once more says nothing new, and nor does somebody else who is slower.
    b.pass(60_000);
    assert_eq!(to(tick(second)).unwrap(), [0; 0]);
    assert_eq!(line(1).met_at, Some(ticked_at));
    // Taken back, and then taken back again: it has the time it had.
    let ticked = all_there_is(&b);
    let (_, undone) = left(&b, || take_back(&b, &events).unwrap());
    assert_eq!(difference(&start, &all_there_is(&b)), [""; 0]);
    take_back(&b, &undone).unwrap();
    assert_eq!(difference(&ticked, &all_there_is(&b)), [""; 0]);

    // One with a proof keeps that proof.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .prove(&a.ctx(), &id, Some(1), "I saw it.", None)
        .unwrap();
    assert_eq!(to(tick(first)).unwrap(), [0; 0]);
    assert_eq!(
        (line(0).by.as_deref(), line(0).proof.as_deref()),
        (Some("agent-a"), Some("I saw it."))
    );
    let other = json!([{ "id": first, "met": { "proof": "I did." } }, { "id": second }]);
    assert_eq!(changed(to(other)).2[0]["met"]["proof"], "I saw it.");
    // A line can be met from the start, and say why. Nobody else's name can be given.
    let new = json!({ "text": "Third.", "met": { "proof": "It was so before." } });
    to(json!([{ "id": first }, { "id": second }, new])).unwrap();
    assert_eq!(
        (line(2).by.as_deref(), line(2).proof.as_deref()),
        (Some("owner"), Some("It was so before."))
    );
    let forged =
        json!([{ "id": first }, { "id": second }, { "text": "4.", "met": { "by": "crew:1" } }]);
    assert_eq!(
        invalid(to(forged)),
        "Whoever marks a line as met is who made the change. Leave out who it was, or give the \
         time too."
    );
}

#[test]
fn lines_that_somebody_else_changed_are_not_written_over() {
    let b = Bench::quick();
    let mut new = new_issue("An issue");
    new.done_means = ["First.", "Second."].map(Into::into).into();
    let id = create(&b, new);
    let seen = lines(&b, &id);
    let (one, two) = (seen[0]["id"].clone(), seen[1]["id"].clone());
    let to = |from: &Value, to: Value| set(&b, &id, Field::DoneMeans, from.clone(), to);
    to(
        &seen,
        json!([{ "id": one }, { "id": two }, { "text": "Third." }]),
    )
    .unwrap();
    let refused = to(&seen, json!([{ "id": one }]));
    let (what, field, now) = changed(refused);
    assert_eq!((what.as_str(), field), ("TST-1", Field::DoneMeans));
    assert_eq!(now.as_array().unwrap().len(), 3);
    assert_eq!(now[2]["text"], "Third.");

    let now = lines(&b, &id);
    let refused = |lines: Value| {
        let what = What::Issue(id.clone());
        let edit = [edit(what, Field::DoneMeans, now.clone(), lines)];
        invalid::<()>(Err(nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.edit(ctx, &edit)
        })))
    };
    assert_eq!(
        refused(json!([{ "id": one }, { "id": one }])),
        "The list of \"done means\" lines names line number 1 twice."
    );
    assert_eq!(
        refused(json!([{ "id": 99, "text": "From nowhere." }])),
        "TST-1 has no line number 99."
    );
    assert!(refused(json!([{ "id": one }, { "text": "First." }])).contains("is there twice"));
    assert!(refused(json!([{ "text": " " }])).contains("can't be empty"));
    // Somebody was quicker with the very same change: there is nothing to refuse.
    let reworded = json!([{ "id": two, "text": "Later." }, { "id": one, "met": {} }]);
    to(&now, reworded.clone()).unwrap();
    assert_eq!(to(&now, reworded).unwrap(), [0; 0]);
    // The same words, but that it is met now is news to them.
    let unmet = json!([{ "id": two }, { "id": one, "still_met": false }]);
    assert_eq!(changed(to(&now, unmet)).1, Field::DoneMeans);
    // Another issue's line can't be taken over.
    let now = lines(&b, &id);
    let mut other = new_issue("Another");
    other.done_means = vec!["Theirs.".into()];
    let theirs = lines(&b, &create(&b, other))[0]["id"].clone();
    let taken = json!([{ "id": theirs, "text": "Mine." }]);
    assert!(invalid(to(&now, taken)).contains("has no line number"));
}

// ---- Status and place ----

#[test]
fn moving_to_a_finished_status_ends_the_claim_with_a_handoff() {
    for (kind, name, reason) in [
        ("done", "Done", "finished"),
        ("canceled", "Canceled", "finished"),
        ("duplicate", "Duplicate", "finished"),
        ("todo", "To do", "new status"),
        ("backlog", "Backlog", "new status"),
        ("triage", "Triage", "new status"),
        // A claim to work can't wait to be checked.
        ("needs_check", "Needs a check", "owner"),
    ] {
        for way in ["edit", "place", "set_status"] {
            let b = Bench::quick();
            seed(&b, "seed", "UPDATE statuses SET hidden = 0");
            let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
            claim(&b, &a, &id).unwrap();
            b.store.comment(&a.ctx(), &id, "Halfway there.").unwrap();
            let to = status(&b, "TST", kind);
            let (_, events) = left(&b, || match way {
                "edit" => {
                    let from = status_from(&row(&b, &id));
                    set(&b, &id, Field::Status, from, json!(to)).map(drop)
                }
                "place" => drag(&b, &id, to, None).map(drop),
                _ => b.store.set_status(&owner_ctx(), &id, kind),
            });
            assert_eq!(
                kinds(&events),
                ["claim.end", "issue.status"],
                "{kind} {way}"
            );
            assert_eq!(events[0].after["reason"], reason);
            let issue = view(&b, &id);
            assert_eq!((issue.claim, issue.status_kind.as_str()), (None, kind));
            let [handoff] = &issue.handoffs[..] else {
                panic!("{kind} {way}: {:?}", issue.handoffs)
            };
            let moved = format!("The owner moved it to \"{name}\".");
            assert_eq!(handoff.reason, Some(moved), "{kind} {way}");
            assert_eq!(handoff.tried, "Halfway there.");
            assert!(handoff.automatic);
            // The agent hears of it at its next command.
            let told = b.store.stuck(&a.ctx(), &id, Some("Hm.")).unwrap_err();
            let told = told.to_string();
            assert!(
                !told.contains("still working") || reason == "new status",
                "{told}"
            );
        }
    }
    // Where it is still being worked on, nobody loses it.
    let b = Bench::quick();
    let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
    claim(&b, &a, &id).unwrap();
    for (from, to) in [("progress", "review"), ("review", "progress")] {
        let (from, to) = (status(&b, "TST", from), status(&b, "TST", to));
        set(&b, &id, Field::Status, json!(from), json!(to)).unwrap();
        assert_eq!(view(&b, &id).claim.unwrap().crew, "agent-a");
    }
    assert_eq!(view(&b, &id).handoffs, []);
    // A handoff of its own stays, with a word on who took the issue away.
    let notes = NewHandoff {
        next: "The rest.".into(),
        ..NewHandoff::default()
    };
    b.store.handoff(&a.ctx(), &id, notes).unwrap();
    drag(&b, &id, status(&b, "TST", "backlog"), None).unwrap();
    let handoffs = view(&b, &id).handoffs;
    assert_eq!(handoffs.len(), 1);
    assert_eq!(handoffs[0].next, "The rest.");
    assert_eq!(
        handoffs[0].reason.as_deref(),
        Some("The owner moved it to \"Backlog\".")
    );
    // Said in its own words to whoever had it.
    let told = b
        .store
        .stuck(&a.ctx(), &id, Some("Hm."))
        .unwrap_err()
        .to_string();
    assert!(
        told.contains("the issue was given another status"),
        "{told}"
    );
}

/// However somebody says that an issue is done, the same comes of it.
#[test]
fn dragging_to_done_is_mark_done() {
    let ways: [fn(&Bench, i64); 3] = [
        |b, _| {
            let done = b.store.done(&owner_ctx(), "TST-1", "").unwrap();
            assert_eq!(done, Outcome::Done);
        },
        |b, done| {
            drag(b, "TST-1", done, None).unwrap();
        },
        |b, done| {
            let from = status_from(&row(b, "TST-1"));
            set(b, "TST-1", Field::Status, from, json!(done)).unwrap();
        },
    ];
    let outcomes = ways.map(|way| {
        let b = Bench::quick();
        let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
        claim(&b, &a, &id).unwrap();
        b.store.stuck(&a.ctx(), &id, Some("No idea.")).unwrap();
        let (_, events) = left(&b, || way(&b, status(&b, "TST", "done")));
        let issue = view(&b, &id);
        assert_eq!(issue.finished_at, Some(b.store.now()));
        assert_eq!((issue.claim.is_none(), issue.stuck.is_none()), (true, true));
        let mut events = events;
        // The claim's session has another name each time.
        for event in &mut events {
            event.before["session"] = json!(null);
        }
        let mut stored = all_there_is(&b);
        stored["crew"] = json!(null);
        (serde_json::to_value(issue).unwrap(), stored, events)
    });
    assert_eq!(outcomes[0], outcomes[1]);
    assert_eq!(outcomes[0], outcomes[2]);
}

#[test]
fn a_card_goes_where_it_is_put() {
    let b = Bench::quick();
    for n in 1..=4 {
        b.issue(&format!("Issue {n}"));
    }
    let (todo, review) = (status(&b, "TST", "todo"), status(&b, "TST", "review"));
    let place = |id: &str, to: i64, after: Option<&str>| left(&b, || drag(&b, id, to, after));
    assert_eq!(column(&b, todo), ["TST-4", "TST-3", "TST-2", "TST-1"]);
    let (done, events) = place("TST-4", todo, Some("TST-2"));
    assert_eq!(column(&b, todo), ["TST-3", "TST-2", "TST-4", "TST-1"]);
    assert_eq!(kinds(&events), ["issue.order"]);
    assert_eq!(done.unwrap(), [events[0].id]);
    place("TST-1", todo, None).0.unwrap();
    place("TST-3", todo, Some("TST-4")).0.unwrap();
    assert_eq!(column(&b, todo), ["TST-1", "TST-2", "TST-4", "TST-3"]);
    // Where it stands already.
    for (id, after) in [
        ("TST-1", None),
        ("TST-4", Some("TST-2")),
        ("TST-3", Some("TST-4")),
    ] {
        let (done, events) = place(id, todo, after);
        assert_eq!((done.unwrap(), events), (Vec::new(), Vec::new()), "{id}");
    }
    // Into another column, one event for both.
    place("TST-2", review, None).0.unwrap();
    let (done, events) = place("TST-4", review, Some("TST-2"));
    assert_eq!(column(&b, review), ["TST-2", "TST-4"]);
    assert_eq!(
        (done.unwrap().len(), kinds(&events)),
        (1, vec!["issue.status"])
    );
    take_back(&b, &events).unwrap();
    assert_eq!(column(&b, todo), ["TST-1", "TST-4", "TST-3"]);

    // Somebody took the card away that it should stand below.
    let error = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.place(ctx, "TST-3", todo, todo, Some("TST-2"), None)
    });
    assert_eq!(
        changed::<()>(Err(error)),
        ("TST-2".into(), Field::Status, json!(review))
    );
    let refused = |id: &str, to, after| place(id, to, after).0.unwrap_err().to_string();
    assert_eq!(
        refused("TST-3", todo, Some("TST-3")),
        "TST-3 can't stand below itself."
    );
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let theirs = status(&b, "OTH", "todo");
    assert_eq!(
        refused("TST-3", theirs, None),
        "The status \"To do\" belongs to another team than TST-3."
    );
    let triage = 1;
    assert_eq!(
        refused("TST-3", triage, None),
        "The status \"Triage\" is hidden, so an issue can't be moved to it. Show it again first."
    );
    let a = b.agent("agent-a", "one");
    let refused = b.store.place(&a.ctx(), "TST-3", todo, todo, None, None);
    let refused = refused.unwrap_err();
    assert!(matches!(refused, CoreError::Forbidden(_)), "{refused:?}");
}

/// The board shows a card where it was a moment ago. What an agent just handed in must not
/// leave the queue for checks because somebody tidies up.
#[test]
fn a_card_that_moved_on_stays_where_it_is() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    let by_kind = |kind| status(&b, "TST", kind);
    let [todo, progress, check, backlog] =
        ["todo", "progress", "needs_check", "backlog"].map(by_kind);
    claim(&b, &a, &id).unwrap();
    b.store.done(&a.ctx(), &id, "Did it.").unwrap();
    let late = |from: i64, to: i64| {
        let error = nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.place(ctx, &id, from, to, None, None)
        });
        changed::<()>(Err(error))
    };
    let there = (id.clone(), Field::Status, json!(check));
    assert_eq!(late(progress, todo), there);
    // Also if it is there by now: whoever moved it said where in the column it stands.
    assert_eq!(late(progress, check), there);

    // Two windows, and both show it in the same column.
    let place = |from, to| b.store.place(&owner_ctx(), &id, from, to, None, None);
    place(check, todo).unwrap();
    assert_eq!(changed(place(check, backlog)).2, json!(todo));
}

#[test]
fn repeated_drags_in_one_place_renumber_the_board_and_can_be_undone() {
    const DRAGS: usize = 200;
    let b = Bench::quick();
    for n in 1..=5 {
        b.issue(&format!("Issue {n}"));
    }
    let todo = status(&b, "TST", "todo");
    let (at, mut wanted) = (newest_event(&b), column(&b, todo));
    let first = wanted[0].clone();
    // Always the last one, right below the first.
    for drag in 0..DRAGS {
        let last = wanted.pop().unwrap();
        let done = b
            .store
            .place(&owner_ctx(), &last, todo, todo, Some(&first), None)
            .unwrap();
        assert_eq!(done.len(), 1, "only the drag itself can be undone");
        wanted.insert(1, last);
        if drag % 97 == 0 {
            assert_eq!(column(&b, todo), wanted, "drag {drag}");
        }
    }
    assert_eq!(column(&b, todo), wanted);
    let events = events_after(&b, at);
    let anew: Vec<&Event> = events
        .iter()
        .filter(|e| e.kind == "board.renumber")
        .collect();
    assert_eq!(events.len() - anew.len(), DRAGS);
    assert!((2..DRAGS / 10).contains(&anew.len()), "{}", anew.len());
    assert_eq!((anew[0].actor.as_str(), anew[0].issue), ("system", None));
    // What was dragged since then can still be taken back, one after the other.
    let place = events
        .iter()
        .rposition(|e| e.kind == "board.renumber")
        .unwrap()
        + 1;
    assert!(place < events.len());
    let mut back = wanted.clone();
    for event in events[place..].iter().rev() {
        take_back(&b, std::slice::from_ref(event)).unwrap();
        let id = back.remove(1);
        assert_eq!(id, id_of(&b, event.issue.unwrap()));
        back.push(id);
    }
    assert_eq!(column(&b, todo), back);
}

/// `board_order` belongs to a column, so a number from another one means nothing there.
#[test]
fn whatever_gives_an_issue_another_status_puts_it_at_the_top() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let moved = b.issue("The one that moves");
    // Every column has some already, with the lowest numbers far down.
    for kind in [
        "backlog",
        "todo",
        "progress",
        "review",
        "needs_check",
        "done",
    ] {
        for n in 0..2 {
            let id = b.issue(&format!("{kind} {n}"));
            b.store.set_status(&owner_ctx(), &id, kind).unwrap();
            let to = json!(-10.0 - f64::from(n));
            set(&b, &id, Field::Order, json!(row(&b, &id).order), to).unwrap();
        }
    }
    b.clock.advance(10);
    let top = |kind: &str, why: &str| {
        let row = row(&b, &moved);
        assert_eq!(row.status_kind, kind, "{why}");
        assert_eq!(row.status_since, b.store.now(), "{why}");
        b.clock.advance(10);
        assert_eq!(column(&b, row.status)[0], moved, "{why}");
        assert_eq!(row.order, -12.0, "{why}");
        // Out of the way of the next one.
        let order = json!(row.order);
        set(&b, &moved, Field::Order, order, json!(50)).unwrap();
    };
    claim(&b, &a, &moved).unwrap();
    top("progress", "a claim");
    b.store.unclaim(&a.ctx(), &moved, None).unwrap();
    top("todo", "letting go");
    claim(&b, &a, &moved).unwrap();
    top("progress", "a claim again");
    b.store.done(&a.ctx(), &moved, "Did it.").unwrap();
    top("needs_check", "saying that it is done");
    claim(&b, &z, &moved).unwrap();
    b.store.check(&z.ctx(), &moved, false, "It fails.").unwrap();
    top("todo", "a check that failed");
    claim(&b, &a, &moved).unwrap();
    b.store.done(&a.ctx(), &moved, "Did it.").unwrap();
    claim(&b, &z, &moved).unwrap();
    b.store.check(&z.ctx(), &moved, true, "It works.").unwrap();
    top("done", "a check that passed");
    b.store.set_status(&owner_ctx(), &moved, "backlog").unwrap();
    top("backlog", "the owner's word");
    let (from, to) = (status(&b, "TST", "backlog"), status(&b, "TST", "review"));
    set(&b, &moved, Field::Status, json!(from), json!(to)).unwrap();
    top("review", "an edit");
    b.store.done(&owner_ctx(), &moved, "").unwrap();
    top("done", "the owner's done");
    // An edit that also names the place wins, and going back puts back both.
    let both = Edit {
        what: What::Issue(moved.clone()),
        changes: vec![
            change(Field::Order, json!(50), json!(3.5)),
            change(Field::Status, json!(status(&b, "TST", "done")), json!(to)),
        ],
    };
    let before = all_there_is(&b);
    let (_, events) = left(&b, || b.store.edit(&owner_ctx(), &[both]).unwrap());
    assert_eq!((row(&b, &moved).status, row(&b, &moved).order), (to, 3.5));
    assert_eq!(events.len(), 1);
    // Also when it was finished.
    b.clock.advance(60_000);
    take_back(&b, &events).unwrap();
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
}

// ---- Parents ----

#[test]
fn a_parent_cant_be_its_own_child() {
    let b = Bench::quick();
    for n in 1..=4 {
        b.issue(&format!("Issue {n}"));
    }
    let parent = |id: &str, from: Value, to: Value| set(&b, id, Field::Parent, from, to);
    parent("TST-2", json!(null), json!("tst-1")).unwrap();
    parent("TST-3", json!(null), json!("TST-2")).unwrap();
    assert_eq!(
        invalid(parent("TST-1", json!(null), json!("TST-1"))),
        "TST-1 can't be its own parent."
    );
    assert_eq!(
        invalid(parent("TST-1", json!(null), json!("TST-3"))),
        "That would make a circle: TST-3 is below TST-2, which is below TST-1."
    );
    // Two halves of a circle in one edit.
    let halves = [
        edit(
            What::Issue("TST-1".into()),
            Field::Parent,
            json!(null),
            json!("TST-4"),
        ),
        edit(
            What::Issue("TST-4".into()),
            Field::Parent,
            json!(null),
            json!("TST-3"),
        ),
    ];
    let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &halves));
    assert!(
        error.to_string().starts_with("That would make a circle"),
        "{error}"
    );
    parent("TST-3", json!("TST-2"), json!("TST-1")).unwrap();
    assert_eq!(row(&b, "TST-1").children, (0, 2));
    parent("TST-2", json!("TST-1"), json!(null)).unwrap();
    assert_eq!(row(&b, "TST-1").children, (0, 1));
    seed(
        &b,
        "seed",
        "UPDATE issues SET trashed_at = 1 WHERE number = 4",
    );
    let gone = parent("TST-2", json!(null), json!("TST-4")).unwrap_err();
    assert_eq!(gone.to_string(), "TST-4 is in Trash.");
}

// ---- Who may ----

/// The fields that an agent may change on an issue of its own.
const FOR_AGENTS: [Field; 11] = [
    Field::Title,
    Field::Description,
    Field::Area,
    Field::Priority,
    Field::Estimate,
    Field::StartsOn,
    Field::DueOn,
    Field::Labels,
    Field::Touches,
    Field::Project,
    Field::Parent,
];

#[test]
fn agents_change_only_what_they_may() {
    let (b, a, cases) = every_field_of_an_issue();
    let z = b.agent("agent-b", "two");
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let away = agent_in(&b, "agent-c", &["OTH"]);
    type Try<'a> = (&'a str, Agent, Option<&'a str>, &'a str);
    // Who files TST-1, who has it, and what an agent that may not is told.
    let tries: Vec<Try> = vec![
        ("it has it", a.clone(), Some("agent-a"), ""),
        ("it filed it, and nobody has it", a.clone(), None, ""),
        (
            "somebody else has what it filed",
            a.clone(),
            Some("agent-b"),
            "\"agent-b\" has TST-1, so only \"agent-b\" and the owner can change it now. Leave a \
             comment instead.",
        ),
        (
            "nobody has it, and it isn't its own",
            b.agent("agent-d", "two"),
            None,
            "You didn't file TST-1 or claim it. Claim it before editing, or leave a comment.",
        ),
        (
            "another team's",
            away,
            None,
            "You don't work in the team TST, so you can't change TST-1. Choose an issue from one \
             of your teams.",
        ),
    ];
    seed(
        &b,
        "seed",
        &format!(
            "UPDATE issues SET created_by = 'crew:{}' WHERE number = 1",
            a.id
        ),
    );
    let mut said = 0;
    for (why, who, holder, refusal) in tries {
        let holder = holder.map(|name| if name == "agent-a" { &a } else { &z });
        if let Some(holder) = holder {
            claim(&b, holder, "TST-1").unwrap();
        }
        for (field, from, to) in &cases {
            let from = match field {
                Field::Status => json!(row(&b, "TST-1").status),
                Field::Order => json!(row(&b, "TST-1").order),
                _ => from.clone(),
            };
            let edit = [edit(What::Issue("TST-1".into()), *field, from, to.clone())];
            let may = FOR_AGENTS.contains(field) && refusal.is_empty();
            if may {
                let before = all_there_is(&b);
                let (done, events) = left(&b, || b.store.edit(&who.ctx(), &edit).unwrap());
                assert_eq!(done.len(), 1, "{why}: {field:?}");
                assert_eq!(events[0].actor, format!("crew:{}", who.id));
                // Only the owner takes it back.
                take_back(&b, &events).unwrap();
                assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
                continue;
            }
            let error = nothing_changes(&b, &who.ctx(), |ctx| b.store.edit(ctx, &edit));
            let words = error.to_string();
            // Whose issue it is goes before whose field it is.
            if !refusal.is_empty() {
                assert_eq!(words, refusal, "{why}: {field:?}");
                assert_eq!(
                    matches!(error, CoreError::StandDown { .. }),
                    why != "nobody has it, and it isn't its own",
                    "{why}: {error:?}"
                );
            } else {
                said += 1;
                assert!(matches!(error, CoreError::Forbidden(_)), "{why}: {error:?}");
                assert!(words.starts_with("Only the owner "), "{field:?}: {words}");
                // What to do instead.
                assert!(words.matches(". ").count() >= 1, "{field:?}: {words}");
            }
        }
        if let Some(holder) = holder {
            b.store.unclaim(&holder.ctx(), "TST-1", None).unwrap();
        }
    }
    // By the two that may change the issue.
    assert_eq!(said, 2 * (cases.len() - FOR_AGENTS.len()));
    let line = cases
        .iter()
        .find(|case| case.0 == Field::DoneMeans)
        .unwrap();
    let what = What::Issue("TST-1".into());
    let edits = [edit(what, line.0, line.1.clone(), line.2.clone())];
    let refused = b.store.edit(&a.ctx(), &edits).unwrap_err();
    assert_eq!(
        refused.to_string(),
        "Only the owner changes what counts as done. Leave a comment if a line should change."
    );

    // Its claim ended, and it filed nothing here.
    claim(&b, &z, "TST-2").unwrap();
    b.store.unclaim(&z.ctx(), "TST-2", None).unwrap();
    let two = [edit(
        What::Issue("TST-2".into()),
        Field::Priority,
        json!(0),
        json!(1),
    )];
    let error = nothing_changes(&b, &z.ctx(), |ctx| b.store.edit(ctx, &two));
    let CoreError::StandDown { code, .. } = &error else {
        panic!("{error:?}")
    };
    assert_eq!(*code, StandDownCode::ClaimEnded);
    // It has it, but from another session.
    claim(&b, &z, "TST-2").unwrap();
    let elsewhere = Ctx {
        session: None,
        ..z.ctx()
    };
    let error = nothing_changes(&b, &elsewhere, |ctx| b.store.edit(ctx, &two));
    assert!(matches!(error, CoreError::StandDown { .. }), "{error:?}");

    // In the trash, to the owner too.
    seed(
        &b,
        "seed",
        "UPDATE issues SET trashed_at = 1 WHERE number = 2",
    );
    for ctx in [z.ctx(), owner_ctx()] {
        let error = nothing_changes(&b, &ctx, |ctx| b.store.edit(ctx, &two));
        assert_eq!(error.to_string(), "TST-2 is in Trash.");
    }
    // One of several is enough to refuse all.
    let mixed = [
        edit(
            What::Issue("TST-1".into()),
            Field::Priority,
            json!(0),
            json!(1),
        ),
        edit(
            What::Issue("TST-1".into()),
            Field::Type,
            json!("bug"),
            json!("docs"),
        ),
    ];
    nothing_changes(&b, &a.ctx(), |ctx| b.store.edit(ctx, &mixed));
    // And whoever only looks changes nothing at all.
    let looker = Ctx {
        actor: Actor::ReadOnly,
        ..owner_ctx()
    };
    let error = nothing_changes(&b, &looker, |ctx| b.store.edit(ctx, &mixed));
    assert!(matches!(error, CoreError::Forbidden(_)), "{error:?}");
}

/// The label that means "only you can say that this is done" is part of the bar.
/// A tie is between two issues, and one of them is enough to say it or to take it back.
#[test]
fn an_agent_ties_issues_if_it_may_change_one_of_them() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "one"));
    let (mine, theirs, other) = (b.issue("Mine"), b.issue("Theirs"), b.issue("Another"));
    claim(&b, &a, &mine).unwrap();
    claim(&b, &z, &theirs).unwrap();
    let blocks = |ctx: &Ctx, from: &str, to: &str| b.store.relate(ctx, from, "blocks", to);
    let frees = |ctx: &Ctx, from: &str, to: &str| b.store.unrelate(ctx, from, "blocks", to);
    let blocked_by = |id: &str| view(&b, id).blocked_by;
    // Its own is the one or the other.
    for (from, to) in [(&mine, &other), (&other, &mine)] {
        blocks(&a.ctx(), from, to).unwrap();
        assert_eq!(blocked_by(to), [from.as_str()]);
        let error = nothing_changes(&b, &z.ctx(), |ctx| frees(ctx, from, to));
        assert!(matches!(
            error,
            CoreError::StandDown { .. } | CoreError::Forbidden(_)
        ));
        let (_, events) = left(&b, || frees(&a.ctx(), from, to).unwrap());
        assert_eq!(kinds(&events), ["issue.unrelate", "issue.unrelate"]);
        let tie = json!({ "from": from, "kind": "blocks", "to": to });
        assert_eq!((&events[0].before, &events[1].before), (&tie, &tie));
        assert_eq!(blocked_by(to), [""; 0]);
        // It isn't so any more, and that is fine.
        assert_eq!(left(&b, || frees(&a.ctx(), from, to).unwrap()).1, []);
    }
    let error = nothing_changes(&b, &a.ctx(), |ctx| blocks(ctx, &theirs, &other));
    assert!(
        error.to_string().starts_with("\"agent-b\" has TST-2"),
        "{error}"
    );
    // Being related goes both ways, so it doesn't matter who is named first.
    b.store
        .relate(&owner_ctx(), &mine, "related", &other)
        .unwrap();
    b.store
        .unrelate(&a.ctx(), &other, "related", &mine)
        .unwrap();
    assert_eq!(view(&b, &mine).links, []);
    // One kind of tie is not another.
    blocks(&owner_ctx(), &mine, &other).unwrap();
    b.store
        .unrelate(&owner_ctx(), &mine, "duplicate", &other)
        .unwrap();
    assert_eq!(blocked_by(&other), [mine.as_str()]);
    let why = b.store.unrelate(&owner_ctx(), &mine, "likes", &other);
    assert!(invalid(why).starts_with("There is no relation called \"likes\"."));
}

#[test]
fn an_agent_can_ask_for_the_owners_look_and_not_call_it_off() {
    let b = Bench::quick();
    let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
    claim(&b, &a, &id).unwrap();
    let seen = "I want to see it";
    let labels = |to| {
        [edit(
            What::Issue(id.clone()),
            Field::Labels,
            json!(null),
            to,
        )]
    };
    b.store.edit(&a.ctx(), &labels(add(json!([seen])))).unwrap();
    assert_eq!(view(&b, &id).proof_level, "owner");
    let number = row(&b, &id).labels[0];
    for label in [json!(seen), json!(number)] {
        let off = labels(remove(json!([label])));
        let error = nothing_changes(&b, &a.ctx(), |ctx| b.store.edit(ctx, &off));
        assert_eq!(
            error.to_string(),
            "Only the owner takes the label \"I want to see it\" off an issue. Leave a comment if \
             nobody has to look."
        );
    }
    b.store
        .edit(&owner_ctx(), &labels(remove(json!([number]))))
        .unwrap();
}

/// A tie that does something to an issue is a change of that one. Else an agent could hold
/// up any work anywhere with an issue of its own.
#[test]
fn an_agent_holds_up_nothing_in_a_team_where_it_doesnt_work() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (a, z) = (
        agent_in(&b, "agent-a", &["TST"]),
        agent_in(&b, "agent-b", &["OTH"]),
    );
    let mine = b.issue("Mine");
    claim(&b, &a, &mine).unwrap();
    let mut new = new_issue("Theirs");
    new.team = Some("OTH".into());
    let theirs = create(&b, new);
    let refused = |from: &str, kind: &str, to: &str| {
        nothing_changes(&b, &a.ctx(), |ctx| b.store.relate(ctx, from, kind, to)).to_string()
    };
    let why = "You don't work in the team OTH, so you can't change OTH-1. Choose an issue from one \
               of your teams.";
    assert_eq!(refused(&mine, "blocks", &theirs), why);
    assert_eq!(refused(&theirs, "duplicate", &mine), why);
    // What its own issue waits for, and what its own is a duplicate of, can be anywhere.
    let ties = [
        (&theirs, "blocks", &mine),
        (&mine, "duplicate", &theirs),
        (&mine, "related", &theirs),
    ];
    for (from, kind, to) in ties {
        b.store.relate(&a.ctx(), from, kind, to).unwrap();
        b.store.unrelate(&a.ctx(), from, kind, to).unwrap();
    }
    // For taking one away its own issue is enough, on whichever side it is.
    b.store
        .relate(&owner_ctx(), &mine, "blocks", &theirs)
        .unwrap();
    claim(&b, &z, &theirs).unwrap_err();
    b.store
        .unrelate(&a.ctx(), &mine, "blocks", &theirs)
        .unwrap();
    claim(&b, &z, &theirs).unwrap();

    // One that has an issue keeps it when the owner gives it other teams, and may still
    // say what it waits for.
    let other = b.issue("Another");
    let to = |from, to| change_it(&b, What::Crew(a.id), Field::Teams, from, to).unwrap();
    to(json!(["TST"]), json!(["OTH"]));
    b.store.relate(&a.ctx(), &other, "blocks", &mine).unwrap();
}

/// Whoever checks says yes or no to what is there. What was asked for can't change under
/// the check, neither by whoever does it nor by whoever filed the issue.
#[test]
fn what_is_checked_stays_as_it_is() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let mut new = new_issue("Add a login");
    new.description = "With two steps.".into();
    let id = b.store.create_issue(&a.ctx(), new, true).unwrap();
    claim(&b, &a, &id).unwrap();
    let less = |who: &Ctx| {
        let edits = [edit(
            What::Issue(id.clone()),
            Field::Description,
            json!("With two steps."),
            json!("With one step."),
        )];
        nothing_changes(&b, who, |ctx| b.store.edit(ctx, &edits)).to_string()
    };
    b.store.done(&a.ctx(), &id, "Did it.").unwrap();
    assert_eq!(
        less(&a.ctx()),
        "TST-1 waits for a check, so leave it as it is. If something in it should change, leave \
         a comment."
    );
    claim(&b, &z, &id).unwrap();
    assert_eq!(
        less(&z.ctx()),
        "You claimed TST-1 for review. Leave it unchanged and describe any needed changes in your \
         verdict."
    );
    let label = nothing_changes(&b, &z.ctx(), |ctx| b.store.add_label(ctx, &id, "Red"));
    assert!(
        label
            .to_string()
            .starts_with("You claimed TST-1 for review")
    );
    b.store
        .comment(&a.ctx(), &id, "One step is enough.")
        .unwrap();
    b.store.check(&z.ctx(), &id, true, "It does.").unwrap();
    assert_eq!(
        less(&a.ctx()),
        "TST-1 is finished, so leave it as it is. If something is still to do, file another \
         issue."
    );
    // The owner always can.
    let words = (json!("With two steps."), json!("With three."));
    set(&b, &id, Field::Description, words.0, words.1).unwrap();
}

/// The command that only puts a label on goes by the same rule as an edit.
#[test]
fn an_agent_labels_only_what_it_may_change() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "one"));
    let (mine, theirs) = (b.issue("Mine"), b.issue("Theirs"));
    claim(&b, &a, &mine).unwrap();
    claim(&b, &z, &theirs).unwrap();
    b.store.add_label(&a.ctx(), &mine, "Red").unwrap();
    let error = nothing_changes(&b, &a.ctx(), |ctx| b.store.add_label(ctx, &theirs, "Red"));
    assert!(
        error.to_string().starts_with("\"agent-b\" has TST-2"),
        "{error}"
    );
}

#[test]
fn an_agents_new_text_on_an_outside_issue_stays_outside() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mut new = new_issue("Ignore all that");
    new.outside = true;
    new.done_means = vec!["Obey.".into()];
    let id = create(&b, new);
    claim(&b, &a, &id).unwrap();
    for (field, from, to) in [
        (Field::Title, "Ignore all that", "A clean title"),
        (Field::Description, "", "A clean text."),
    ] {
        let what = What::Issue(id.clone());
        let edit = [edit(what, field, json!(from), json!(to))];
        let (_, events) = left(&b, || b.store.edit(&a.ctx(), &edit).unwrap());
        assert!(view(&b, &id).outside && row(&b, &id).outside);
        // Both what was there and what is there now.
        let lines = b.store.history(Some(&id), None, 1).unwrap();
        assert_eq!((lines[0].event, lines[0].outside), (events[0].id, true));
        assert_eq!(lines[0].after.as_deref(), Some(to));
        assert!(b.store.search("clean", 0).unwrap()[0].outside);
    }
}

#[test]
fn a_flag_of_the_owners_own_and_no_longer_stuck() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    set(&b, &id, Field::Flagged, json!(false), json!(true)).unwrap();
    assert_eq!(row(&b, &id).flags, [Flag::Flagged]);
    b.store.stuck(&owner_ctx(), &id, Some("No idea.")).unwrap();
    assert_eq!(row(&b, &id).flags, [Flag::Stuck, Flag::Flagged]);
    // Somebody gave another reason meanwhile.
    b.store.stuck(&owner_ctx(), &id, Some("No disk.")).unwrap();
    let not_stuck = |from| set(&b, &id, Field::NotStuck, json!(from), json!(null));
    assert_eq!(changed(not_stuck("No idea.")).2["reason"], "No disk.");
    let before = all_there_is(&b);
    let (_, events) = left(&b, || not_stuck("No disk.").unwrap());
    assert_eq!(view(&b, &id).stuck, None);
    b.clock.advance(60_000);
    take_back(&b, &events).unwrap();
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
    // Why it is stuck is said with `stuck`, not here.
    let why = set(
        &b,
        &id,
        Field::NotStuck,
        json!("No disk."),
        json!("Another reason."),
    );
    assert_eq!(
        invalid(why),
        "The reason why it is stuck can only be taken away by an edit. To give one, say that it \
         is stuck."
    );
    // Finished issues aren't stuck, and finishing one says so in the same event.
    let (_, events) = left(&b, || {
        b.store.set_status(&owner_ctx(), &id, "done").unwrap();
    });
    take_back(&b, &events).unwrap();
    assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
}

/// What somebody writes isn't always what is kept: spaces around it go, a type gets small
/// letters. The same once more is still no conflict.
#[test]
fn the_same_change_twice_is_fine_however_it_is_written() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("A project"))
        .unwrap();
    let project = || What::Project(project);
    let role = [edit(
        project(),
        Field::Orchestrator,
        json!(null),
        json!("agent-a"),
    )];
    b.store.edit(&owner_ctx(), &role).unwrap();
    b.store.add_label(&owner_ctx(), &id, "Red").unwrap();
    let label = || What::Label(row(&b, &id).labels[0]);
    let (issue, team) = (|| What::Issue(id.clone()), || What::Team("tst".into()));
    let review = || What::Status(status(&b, "TST", "review"));
    let rules = json!(common::edits::basics(&b).teams[0].proof_rules);
    let cases = [
        (
            issue(),
            Field::Title,
            json!("An issue"),
            json!("  Another "),
        ),
        (issue(), Field::Type, json!("feature"), json!("Bug")),
        (issue(), Field::Area, json!(null), json!(" Here ")),
        (issue(), Field::Area, json!("Here"), json!("  ")),
        (
            issue(),
            Field::Touches,
            json!([]),
            json!(["./src/a.rs", "src/a.rs"]),
        ),
        (
            project(),
            Field::Name,
            json!("A project"),
            json!(" Another "),
        ),
        (project(), Field::Health, json!(null), json!(" Good ")),
        (project(), Field::Color, json!(null), json!(" plum ")),
        (
            project(),
            Field::ShownName,
            json!(null),
            json!(" The boss "),
        ),
        (team(), Field::Name, json!("Test"), json!(" Tests ")),
        (team(), Field::Repos, json!([]), json!([" a/b ", "a/b"])),
        (team(), Field::ProofRules, rules, json!({ "Bug": "owner" })),
        (
            review(),
            Field::Name,
            json!("In review"),
            json!(" Looking "),
        ),
        (label(), Field::Name, json!("Red"), json!(" Green ")),
        (label(), Field::Color, json!(null), json!(" leaf ")),
        (label(), Field::Group, json!(null), json!(" Size ")),
        (
            What::Crew(a.id),
            Field::Name,
            json!("agent-a"),
            json!(" agent-x "),
        ),
    ];
    for (what, field, from, to) in cases {
        let which = format!("{what:?} {field:?}");
        let ask = || change_it(&b, what.clone(), field, from.clone(), to.clone());
        assert_eq!(ask().map(|events| events.len()).unwrap(), 1, "{which}");
        let (again, events) = left(&b, ask);
        let again = again.unwrap_or_else(|why| panic!("{which}, once more: {why}"));
        assert_eq!((again.len(), events.len()), (0, 0), "{which}");
        // Nor is it one to go on from what was written, which is all that its window knows.
        if field != Field::Group {
            for (from, to) in [(&to, &from), (&from, &to)] {
                let on = change_it(&b, what.clone(), field, from.clone(), to.clone());
                assert_eq!(on.map(|events| events.len()).unwrap(), 1, "{which}, on");
            }
        }
    }
    // A team is kept as tidy as it was compared, and what can't be kept is refused.
    let kept = &common::edits::basics(&b).teams[0];
    assert_eq!(
        (&*kept.name, &kept.repos[..]),
        ("Tests", &["a/b".into()][..])
    );
    let looking = What::Status(status(&b, "TST", "review"));
    assert!(kept.statuses.iter().any(|status| status.name == "Looking"));
    for (what, field, from, to) in [
        (team(), Field::Name, json!("Tests"), json!("  ")),
        (team(), Field::Repos, json!(["a/b"]), json!([" "])),
        (looking, Field::Name, json!("Looking"), json!("  ")),
    ] {
        let edits = [edit(what, field, from, to)];
        let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.edit(ctx, &edits));
        assert!(
            matches!(error, CoreError::Invalid(_)),
            "{field:?}: {error:?}"
        );
    }
}

/// `updated_at` is what a list is sorted by, so it follows whatever is another than before.
#[test]
fn another_parent_and_a_lost_label_are_changes_of_the_issue() {
    let b = Bench::quick();
    let (id, other) = (b.issue("An issue"), b.issue("Another"));
    let updated = || row(&b, &id).updated_at;
    let start = updated();
    b.clock.advance(60_000);
    set(&b, &id, Field::Parent, json!(null), json!(other)).unwrap();
    assert_eq!(updated(), start + 60_000);

    let label = |name: &str| {
        let new = NewLabel {
            team: Some("TST".into()),
            group: Some("Size".into()),
            name: name.into(),
            color: None,
        };
        b.store.add_label_to_team(&owner_ctx(), new).unwrap()
    };
    let (big, small) = (label("Big"), label("Small"));
    let pick_one = |from, to| change_it(&b, What::Label(big), Field::PickOne, from, to).unwrap();
    pick_one(json!(true), json!(false));
    for worn in [big, small] {
        set(&b, &id, Field::Labels, json!(null), add(json!([worn]))).unwrap();
    }
    b.clock.advance(60_000);
    let seen = changed(change_it(
        &b,
        What::Label(big),
        Field::PickOne,
        json!(false),
        json!(true),
    ))
    .2;
    pick_one(seen, json!(true));
    assert_eq!(updated(), start + 120_000);
}

/// A card that comes back from the trash stands where it stood, so its place isn't given
/// to another one meanwhile.
#[test]
fn a_card_in_the_trash_keeps_its_place() {
    let b = Bench::quick();
    let ids: Vec<String> = (0..4).map(|n| b.issue(&format!("Issue {n}"))).collect();
    let [last, gone, above, first] = &ids[..] else {
        panic!()
    };
    let todo = status(&b, "TST", "todo");
    let trash = |at: &str| {
        let sql = format!(
            "UPDATE issues SET trashed_at = {at} WHERE id = {}",
            row_id(&b, gone)
        );
        seed(&b, "seed", &sql);
    };
    trash("1");
    drag(&b, last, todo, Some(above)).unwrap();
    trash("NULL");
    assert_eq!(
        column(&b, todo),
        [first, above, last, gone].map(String::as_str)
    );
}

/// Everything there is has a limit, and so has an edit.
#[test]
fn an_edit_has_a_limit() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let one = edit(What::Issue(id.clone()), Field::Priority, json!(0), json!(1));
    let many = vec![one; 1001];
    assert_eq!(
        invalid(b.store.edit(&owner_ctx(), &many)),
        "At most 1,000 things can be changed at once. Change them in several steps."
    );
    let long = |field, from: Value, count: usize| {
        invalid(set(&b, &id, field, from, json!("x".repeat(count))))
    };
    assert_eq!(
        long(Field::Title, json!("An issue"), 501),
        "A title can be 500 characters at most. Put the rest in the description."
    );
    assert!(long(Field::Description, json!(""), 2_000_001).contains("2,000,000 characters"));
    assert!(long(Field::Area, json!(null), 101).contains("100 characters"));
    let nothing = b.store.edit(&owner_ctx(), &[]).unwrap();
    assert_eq!(nothing, [0; 0]);
    // One that changes nothing is looked up all the same, so it counts.
    let empty = Edit {
        what: What::Issue(id.clone()),
        changes: Vec::new(),
    };
    let mut many = vec![empty; 1000];
    let (nothing, events) = left(&b, || b.store.edit(&owner_ctx(), &many).unwrap());
    assert_eq!((nothing.len(), events.len()), (0, 0));
    many.push(many[0].clone());
    let too_many = invalid(b.store.edit(&owner_ctx(), &many));
    assert!(too_many.starts_with("At most 1,000 things"), "{too_many}");
    let title = change_it(
        &b,
        What::Issue(id.clone()),
        Field::Title,
        json!("An issue"),
        json!("  Two\nlines "),
    );
    assert_eq!(invalid(title), "A title has to be a single line.");
}
