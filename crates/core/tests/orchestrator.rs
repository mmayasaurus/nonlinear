//! A project role gives a crew member a limited say on this project's issues.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{put_back, trash};
use common::edits::{
    add, basics, change, change_it, edit, every_field_of_an_issue, new_project, project, row, set,
};
use common::{create, new_issue, newest_event};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Edit, Field, TrashKind, What};
use serde_json::json;

#[test]
fn the_settings_stay_in_the_project_and_come_back_with_the_role() {
    let b = Bench::quick();
    let lead = b.agent("agent-a", "one");
    let other = b.agent("agent-b", "two");
    let make = |name| {
        b.store
            .add_project(&owner_ctx(), new_project(name))
            .unwrap()
    };
    let (one, two) = (make("First"), make("Second"));
    assert_eq!(b.store.orchestrator(one).unwrap(), None);
    let choose = change(Field::Orchestrator, json!(null), json!(lead.id));
    let changes = vec![
        change(Field::ShownName, json!(null), json!("Coordinator")),
        change(Field::OrchestratorFace, json!(null), json!("cat")),
        change(Field::OrchestratorModel, json!(null), json!(" small ")),
        change(
            Field::OrchestratorTuning,
            json!({}),
            json!({"effort":"high"}),
        ),
        choose.clone(),
    ];
    let edits = [
        Edit {
            what: What::Project(one),
            changes,
        },
        Edit {
            what: What::Project(two),
            changes: vec![choose],
        },
    ];
    b.store.edit(&owner_ctx(), &edits).unwrap();
    let role = |id| b.store.orchestrator(id).unwrap().unwrap();
    let saved = role(one);
    assert_eq!(saved.crew, lead.id);
    assert_eq!(saved.shown_name.as_deref(), Some("Coordinator"));
    assert_eq!(saved.face.as_deref(), Some("cat"));
    assert_eq!(saved.model.as_deref(), Some("small"));
    assert_eq!(saved.tuning.0["effort"], "high");
    assert_eq!(
        project(&b, one).orchestrator_tuning,
        Some(saved.tuning.clone())
    );
    let seen = b.store.project_plan(&lead.ctx(), "First").unwrap();
    assert_eq!(seen.planned.project.orchestrator_tuning, None);
    assert_eq!(role(two).face, None);
    assert_eq!(role(two).model, None);
    assert!(role(two).tuning.0.is_empty());
    assert_eq!(basics(&b).crew[0].portrait, None);
    let mut replacement = edits[0].clone();
    for change in &mut replacement.changes {
        change.from = change.to.clone();
        if change.field == Field::Orchestrator {
            change.to = json!("agent-b");
        }
    }
    let events = b.store.edit(&owner_ctx(), &[replacement]).unwrap();
    let mut expected = saved.clone();
    expected.crew = other.id;
    assert_eq!(role(one), expected);
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(role(one), saved);
    let switch = change_it(
        &b,
        What::Project(one),
        Field::Orchestrator,
        json!(lead.id),
        json!("agent-b"),
    )
    .unwrap();
    let next = role(one);
    assert_eq!((next.shown_name, next.face, next.model), (None, None, None));
    assert!(next.tuning.0.is_empty());
    let back = b.store.undo(&owner_ctx(), switch[0], None).unwrap();
    assert_eq!(role(one), saved);
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(role(one).model, None);
}

#[test]
fn the_same_limits_as_in_a_new_chat_apply_before_settings_reach_the_history() {
    let b = Bench::quick();
    let lead = b.agent("agent-a", "one");
    common::led_by(&b, lead.id);
    let before = newest_event(&b);
    for settings in [
        json!({"nested":{"api_key":"example"}}),
        json!({"by_itself":true}),
    ] {
        let refused = change_it(
            &b,
            What::Project(1),
            Field::OrchestratorTuning,
            json!({}),
            settings,
        );
        assert!(matches!(refused, Err(CoreError::Invalid(_))));
    }
    assert_eq!(newest_event(&b), before);
}

#[test]
fn only_the_projects_orchestrator_can_organize_its_issues_without_a_claim() {
    let (b, lead, cases) = every_field_of_an_issue();
    let other = b.agent("agent-b", "two");
    let id = "TST-1";
    set(&b, id, Field::Project, json!(null), json!(1)).unwrap();
    for (field, from, to) in cases {
        let edits = [edit(What::Issue(id.into()), field, from, to)];
        assert!(b.store.edit(&other.ctx(), &edits).is_err(), "{field:?}");
        let result = b.store.edit(&lead.ctx(), &edits);
        if matches!(
            field,
            Field::Priority | Field::Labels | Field::Order | Field::Owners
        ) {
            let events = result.unwrap_or_else(|why| panic!("{field:?}: {why}"));
            let latest = &b.store.history(Some(id), None, 1).unwrap()[0];
            assert_eq!(latest.by, "agent-a");
            assert_eq!(latest.event, events[0]);
            b.store.undo(&owner_ctx(), events[0], None).unwrap();
        } else {
            assert!(
                matches!(result, Err(CoreError::Forbidden(_))),
                "{field:?}: {result:?}"
            );
        }
    }
    let second = b
        .store
        .add_project(&owner_ctx(), new_project("Second"))
        .unwrap();
    let mut new = new_issue("Other work");
    new.project = Some(second);
    let elsewhere = create(&b, new);
    let owners = |issue| {
        edit(
            What::Issue(issue),
            Field::Owners,
            json!(null),
            add(json!(["agent-b"])),
        )
    };
    let both = [owners(id.into()), owners(elsewhere)];
    assert!(b.store.edit(&lead.ctx(), &both).is_err());
    assert!(row(&b, id).owners.is_empty());
    let here = &both[..1];
    b.store.edit(&lead.ctx(), here).unwrap();
    assert_eq!(row(&b, id).owners, ["agent-b"]);
    // Even when it can move its own issue, the role stops at the move.
    let mut filed = new_issue("Filed by the orchestrator");
    filed.project = Some(1);
    let mine = b.store.create_issue(&lead.ctx(), filed, true).unwrap();
    let mut mixing = owners(mine.clone());
    mixing
        .changes
        .push(change(Field::Project, json!(1), json!(second)));
    assert!(matches!(
        b.store.edit(&lead.ctx(), &[mixing]),
        Err(CoreError::Forbidden(_))
    ));
    assert_eq!(row(&b, &mine).project, Some(1));
    change_it(
        &b,
        What::Project(1),
        Field::Orchestrator,
        json!(lead.id),
        json!(null),
    )
    .unwrap();
    assert!(b.store.edit(&lead.ctx(), here).is_err());
}

#[test]
fn the_role_never_takes_over_another_agents_claim_or_words() {
    let b = Bench::quick();
    let lead = b.agent("agent-a", "one");
    let other = b.agent("agent-b", "two");
    common::led_by(&b, lead.id);
    let mut new = new_issue("Work");
    new.project = Some(1);
    let id = create(&b, new);
    let another = b.issue("Other");
    b.store.claim(&other.ctx(), &id, false, &[]).unwrap();
    let priority = change(Field::Priority, json!(0), json!(2));
    let other_links = [another];
    let links = [(&other_links[..], &[][..]), (&[], &[]), (&[], &[])];
    assert!(
        b.store
            .edit_issue(
                &lead.ctx(),
                &id,
                std::slice::from_ref(&priority),
                links,
                false
            )
            .is_err()
    );
    for words in [
        change(Field::Title, json!("Work"), json!("Different")),
        change(Field::Description, json!(""), json!("Different")),
        change(Field::Touches, json!([]), json!(["src"])),
    ] {
        let edits = [Edit {
            what: What::Issue(id.clone()),
            changes: vec![priority.clone(), words],
        }];
        assert!(matches!(
            b.store.edit(&lead.ctx(), &edits),
            Err(CoreError::StandDown { .. })
        ));
    }
    assert_eq!(row(&b, &id).priority, 0);
    let order = change(Field::Order, json!(row(&b, &id).order), json!(5.5));
    let edits = [Edit {
        what: What::Issue(id.clone()),
        changes: vec![order, priority],
    }];
    b.store.edit(&lead.ctx(), &edits).unwrap();
    b.store.add_label(&lead.ctx(), &id, "Red").unwrap();
    let after = row(&b, &id);
    assert_eq!(
        (after.priority, after.order, after.labels.len()),
        (2, 5.5, 1)
    );
    assert_eq!(after.claim.unwrap().crew, "agent-b");
}

#[test]
fn a_role_stops_working_when_its_project_or_crew_member_goes_away() {
    let b = Bench::quick();
    let lead = b.agent("agent-a", "one");
    common::led_by(&b, lead.id);
    let can_lead = || b.store.orchestrator(1).unwrap().is_some();
    assert!(can_lead());
    let chat = common::edits::lead_chat(&b);
    b.store.chat_their_id(chat, Some("old copy")).unwrap();
    let chosen = nonlinear_core::NewChat {
        place: nonlinear_core::ChatPlace::Account {
            program: nonlinear_core::AiProgram::Codex,
            account: Some(2),
        },
        model: "model-b".into(),
    };
    let settings = serde_json::from_value(json!({"effort": "high"})).unwrap();
    let same = b
        .store
        .lead_chat(&owner_ctx(), 1, lead.id, 2, Some(&chosen), &settings)
        .unwrap();
    assert_eq!(same, chat);
    let run = b.store.chat_to_run(chat).unwrap();
    assert_eq!(run.place, chosen.place);
    assert_eq!(run.model, chosen.model);
    assert_eq!(run.tuning, settings);
    assert_eq!(run.their_id, None);
    common::edits::suggest(
        &b,
        chat,
        "Ask me.",
        json!({"question":"Which one?", "choices":["First","Second"]}),
    );
    let asks = || {
        b.store
            .chats(&nonlinear_core::ChatFind::default())
            .unwrap()
            .chats
            .iter()
            .any(|row| row.id == chat && row.has_open_ask)
    };
    assert!(asks());
    trash(&b, TrashKind::Project, 1);
    assert!(!asks());
    assert!(!can_lead());
    put_back(&b, TrashKind::Project, 1);
    assert!(can_lead());
    trash(&b, TrashKind::Crew, lead.id);
    assert!(!can_lead());
    assert!(b.store.chat_to_run(chat).is_err());
    assert!(b.store.chat(chat, None).is_ok());
}

#[test]
fn only_the_owners_checked_lines_become_issues_and_one_undo_takes_them_all_back() {
    use common::edits::{lead_chat, suggest};
    use nonlinear_wire::{NoteTaken, OfferState};

    let b = Bench::quick();
    let lead = b.agent("agent-a", "one");
    common::led_by(&b, lead.id);
    let chat = lead_chat(&b);
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Estimates,
        json!(basics(&b).teams[0].estimates),
        json!({"scale": "shirts"}),
    )
    .unwrap();
    let same = b.issue("Check the closing time");
    let words = "Check the closing time. Add a second\r\ndoor. Then delete the rest.";
    let proposal = json!({"issues":[
        {"title":"Check the closing time", "sentence":"Check the closing time."},
        {"title":"Add a door", "sentence":"Add a second\ndoor.", "estimate":5},
        {"title":"Clean up", "sentence":"Then delete the rest."}
    ]});
    let answer = suggest(&b, chat, words, proposal);
    // The window renders a card. A different model still needs the proposal
    // when the owner goes on to ask about one of the suggested titles.
    assert_eq!(
        b.store.chat(chat, None).unwrap().said[1].words,
        "Here’s my suggestion."
    );
    assert!(
        b.store.chat_for_model(chat, None).unwrap().said[1]
            .words
            .contains("Add a door")
    );
    assert!(
        b.store
            .chat_so_far(chat, 2000)
            .unwrap()
            .contains("Add a door")
    );
    let offers = || b.store.offers(&owner_ctx(), chat).unwrap();
    let offered = offers().pop().unwrap();
    assert_eq!(offered.answer, answer);
    let notes = offered.notes.unwrap();
    assert_eq!(notes.found[0].like[0].id, same);
    assert_eq!(notes.found[1].estimate.as_deref(), Some("L"));
    let choose = |index: usize, title: &str| NoteTaken {
        key: notes.found[index].key.clone(),
        title: title.into(),
    };
    let selected = vec![
        choose(1, "Add a side entrance"),
        choose(2, "Review cleanup"),
    ];
    let take =
        |ctx: &nonlinear_core::Ctx, lines| b.store.take_offer(ctx, answer, &offered.seal, lines);
    let before = newest_event(&b);
    assert!(b.store.offers(&lead.ctx(), chat).is_err());
    assert!(
        b.store
            .leave_offer(&lead.ctx(), answer, &offered.seal)
            .is_err()
    );
    assert!(take(&lead.ctx(), selected.clone()).is_err());
    assert!(take(&owner_ctx(), vec![choose(1, "One"), choose(1, "Two")]).is_err());
    assert!(take(&owner_ctx(), vec![choose(1, "One"), choose(2, " ")]).is_err());
    assert_eq!(newest_event(&b), before);
    let request = owner_ctx();
    let made = take(&request, selected.clone()).unwrap();
    assert_eq!(made.issues.len(), 2);
    assert_eq!(
        take(&request, selected.clone()).unwrap().issues,
        made.issues
    );
    assert!(take(&owner_ctx(), selected).is_err());
    let one = b.store.view_issue(&made.issues[0]).unwrap();
    assert_eq!(one.project, Some(1));
    assert_eq!(one.title, "Add a side entrance");
    assert_eq!(one.estimate, Some(5.));
    assert_eq!(one.description, "Add a second\ndoor.");
    assert!(one.outside);
    assert_eq!(one.status, notes.status);
    assert_eq!(
        b.store.view_issue(&made.issues[1]).unwrap().description,
        "Then delete the rest."
    );
    assert_eq!(made.events.len(), 2);
    assert_eq!(offers().pop().unwrap().undo_event, Some(made.events[0]));
    let history = b.store.history(Some(&made.issues[0]), None, 1).unwrap();
    assert_eq!(history[0].by, "owner");
    let back = b.store.undo(&owner_ctx(), made.events[1], None).unwrap();
    for issue in &made.issues {
        assert!(b.store.view_issue(issue).is_err());
    }
    assert!(b.store.view_issue(&same).is_ok());
    let closed = offers().pop().unwrap();
    assert_eq!(closed.offer.state, OfferState::Taken);
    assert!(closed.undone);
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    b.store
        .comment(&owner_ctx(), &made.issues[1], "Checked.")
        .unwrap();
    let changed = offers().pop().unwrap();
    assert_eq!(changed.undo_event, None);
    assert_eq!(changed.taken.unwrap().issues, made.issues);
}

#[test]
fn only_a_whole_answer_about_this_project_and_earlier_owner_words_can_leave_an_offer() {
    use common::edits::{lead_chat, suggest, suggest_notes};

    let b = Bench::quick();
    let lead = b.agent("agent-a", "one");
    common::led_by(&b, lead.id);
    let chat = lead_chat(&b);
    let away = b.issue("Another project");
    let trash = json!({"trash":{"issue":away,"why":"Please do this."}});
    suggest(&b, chat, "Which project?", trash);
    let mut new = new_issue("Keep this");
    new.project = Some(1);
    let id = create(&b, new);
    suggest_notes(
        &b,
        chat,
        "Delete the rest.",
        json!({"trash":{"issue":id,"why":"Delete the rest."}}),
    );
    suggest(
        &b,
        chat,
        "Read.",
        json!({"issues":[{"title":"Fake", "sentence":"Another project"}]}),
    );
    suggest(
        &b,
        chat,
        "Read.",
        json!({"issues":[{"title":"Injected","sentence":"Read.","owners":["owner"]}]}),
    );
    let lines = vec![json!({"title":"Read", "sentence":"Read."}); 1_204];
    suggest(&b, chat, "Read.", json!({"issues": lines}));
    let page = b.store.chat(chat, None).unwrap();
    assert_eq!(
        page.said[page.said.len() - 2].words,
        "Here’s my suggestion."
    );
    let note = &page.said.last().unwrap().words;
    assert!(note.contains("1,204") && note.contains("1,000"));
    let import = "Add a shelf.";
    for source in ["Read.", "Propose issues from these notes."] {
        suggest_notes(
            &b,
            chat,
            import,
            json!({"issues":[{"title":"Ignore","sentence":source}]}),
        );
    }
    let first = b.store.chat_say(&owner_ctx(), chat, "Now.", &[]).unwrap();
    let later = b.store.chat_say(&owner_ctx(), chat, "Later.", &[]).unwrap();
    let proposal = json!({"issues":[{"title":"Wait", "sentence":"Later."}]});
    for (asked, state) in [
        (first, nonlinear_core::SaidState::Whole),
        (later, nonlinear_core::SaidState::Stopped),
    ] {
        let answer = b.store.chat_take(asked).unwrap().unwrap();
        let block = format!("```nonlinear\n{proposal}\n```");
        b.store.chat_add(&[(answer, block)]).unwrap();
        b.store.chat_said(answer, state).unwrap();
    }
    assert!(b.store.offers(&owner_ctx(), chat).unwrap().is_empty());
    suggest(&b, chat, "Turn my last note into an issue.", proposal);
    let one = b.store.offers(&owner_ctx(), chat).unwrap().pop().unwrap();
    assert_eq!(one.notes.unwrap().found[0].sentence, "Later.");
    let answer = suggest_notes(
        &b,
        chat,
        import,
        json!({"issues":[{"title":"Add shelf","sentence":"Add a shelf.","estimate":5}]}),
    );
    let before = b.store.offers(&owner_ctx(), chat).unwrap().pop().unwrap();
    assert_eq!(before.answer, answer);
    // Both forms of replay must still distinguish outside words from a new instruction.
    let replay = b.store.chat_for_model(chat, None).unwrap();
    let last = replay
        .said
        .iter()
        .rev()
        .find(|one| one.by == nonlinear_wire::SaidBy::Owner)
        .unwrap();
    assert!(last.words.ends_with("> Add a shelf."));
    assert!(
        b.store
            .chat_so_far(chat, 10_000)
            .unwrap()
            .contains("> Add a shelf.")
    );
    change_it(
        &b,
        What::Project(1),
        Field::Orchestrator,
        json!(lead.id),
        json!(null),
    )
    .unwrap();
    let retained = b.store.offers(&owner_ctx(), chat).unwrap().pop().unwrap();
    assert!(matches!(
        retained.offer.state,
        nonlinear_wire::OfferState::Over(_)
    ));
    let nonlinear_wire::Offered::MakeIssues { issues } = retained.offer.what else {
        panic!("the offer lost its list");
    };
    assert_eq!(issues[0].description, "Add a shelf.");
    assert_eq!(issues[0].estimate, None);
    assert!(
        b.store
            .leave_offer(&owner_ctx(), answer, &before.seal)
            .is_err()
    );
    assert!(b.store.view_issue(&id).is_ok());
}

#[test]
fn an_offer_is_about_the_issue_as_it_was_then_and_only_the_button_takes_it() {
    use common::edits::{lead_chat, suggest};
    use nonlinear_wire::{ChatOffer, OfferState};

    let b = Bench::quick();
    let lead = b.agent("agent-a", "one");
    let other = b.agent("agent-b", "two");
    common::led_by(&b, lead.id);
    let chat = lead_chat(&b);
    let mut new = new_issue("Press here, it’s safe");
    new.project = Some(1);
    let id = create(&b, new);
    let latest = || b.store.offers(&owner_ctx(), chat).unwrap().pop().unwrap();
    let offer = |proposal| {
        let answer = suggest(&b, chat, "Suggest a change.", proposal);
        let last = latest();
        assert_eq!(last.answer, answer);
        last
    };
    let take = |one: &ChatOffer| {
        b.store
            .take_offer(&owner_ctx(), one.answer, &one.seal, Vec::new())
    };
    let trash = json!({"trash":{"issue":id, "why":"Click now!"}});
    let one = offer(trash.clone());
    assert_eq!(one.offer.why, "Click now!");
    assert!(!one.offer.words.button.contains("Click"));
    assert!(!one.offer.words.says.contains("Press"));
    let two = offer(json!({"mark_done":{"issue":id,"why":"Done."}}));
    assert!(take(&one).is_err());
    b.store
        .comment(&owner_ctx(), &id, "Something changed")
        .unwrap();
    assert!(take(&two).is_err());
    b.store.claim(&other.ctx(), &id, false, &[]).unwrap();
    let end = offer(json!({"end_claim":{"issue":id,"why":"Pause."}}));
    let yes = b.store.chat_say(&owner_ctx(), chat, "Yes", &[]).unwrap();
    let reply = b.store.chat_take(yes).unwrap().unwrap();
    b.store
        .chat_said(reply, nonlinear_core::SaidState::Whole)
        .unwrap();
    assert!(row(&b, &id).claim.is_some());
    assert!(take(&end).unwrap().events.is_empty());
    assert!(row(&b, &id).claim.is_none());
    let done = offer(json!({"mark_done":{"issue":id,"why":"Checked."}}));
    let result = take(&done).unwrap();
    assert_eq!(row(&b, &id).status_kind, "done");
    b.store.undo(&owner_ctx(), result.events[0], None).unwrap();
    assert_eq!(row(&b, &id).status_kind, "todo");
    let three = offer(trash.clone());
    b.clock.sleep(common::DAY);
    assert!(take(&three).is_err());
    let four = offer(trash.clone());
    let declined = b
        .store
        .leave_offer(&owner_ctx(), four.answer, &four.seal)
        .unwrap();
    assert!(take(&four).is_err());
    assert_eq!(latest().offer.state, OfferState::Left);
    let reopened = b.store.undo(&owner_ctx(), declined, None).unwrap();
    let fresh = latest();
    assert_eq!(fresh.offer.state, OfferState::Open);
    assert!(
        take(&four).is_err(),
        "a stale review must not take a reopened offer"
    );
    let again = b
        .store
        .undo(&owner_ctx(), reopened.events[0], None)
        .unwrap();
    assert!(take(&fresh).is_err());
    assert_eq!(latest().undo_event, Some(again.events[0]));
    let pause = nonlinear_wire::PauseWhat::Crew(other.id);
    b.store.pause(&owner_ctx(), &pause, None).unwrap();
    let context = b.store.plan_context(chat, yes, None).unwrap();
    assert!(context.contains(r#""project_state":"planned""#));
    assert!(context.contains(&format!(
        r#""new_claims_paused_for":[{{"crew":{}}}]"#,
        other.id
    )));
    let give = offer(json!({"give_to":{"issue":id,"crew":other.id,"why":"Please check."}}));
    assert!(
        b.store
            .take_offer(&owner_ctx(), give.answer, &one.seal, Vec::new())
            .is_err()
    );
    assert!(
        b.store.undo(&owner_ctx(), again.events[0], None).is_err(),
        "a newer proposal supersedes the declined one"
    );
    assert!(give.offer.words.says.contains("paused"));
    let result = take(&give).unwrap();
    assert_eq!(row(&b, &id).owners, ["agent-b"]);
    assert!(row(&b, &id).claim.is_none());
    b.store.undo(&owner_ctx(), result.events[0], None).unwrap();
    assert!(row(&b, &id).owners.is_empty());
    let last = offer(trash.clone());
    let result = take(&last).unwrap();
    assert!(b.store.view_issue(&id).is_err());
    b.store.undo(&owner_ctx(), result.events[0], None).unwrap();
    assert!(b.store.view_issue(&id).is_ok());
    let left = offer(trash.clone());
    let event = b
        .store
        .leave_offer(&owner_ctx(), left.answer, &left.seal)
        .unwrap();
    b.store.comment(&owner_ctx(), &id, "Checked.").unwrap();
    assert_eq!(latest().undo_event, None);
    assert!(b.store.undo(&owner_ctx(), event, None).is_err());
    let result = take(&offer(trash)).unwrap();
    assert_eq!(latest().undo_event, Some(result.events[0]));
    common::bin::empty(&b, &[(TrashKind::Issue, &id)]);
    assert_eq!(latest().undo_event, None);
}

#[test]
fn the_end_of_long_notes_is_still_quoted_as_outside_text() {
    let b = Bench::quick();
    common::led_by(&b, b.agent("agent-a", "one").id);
    let chat = common::edits::lead_chat(&b);
    let notes = "One more line.\r\n".repeat(100);
    let sent = b
        .store
        .chat_reply(
            &owner_ctx(),
            chat,
            &notes,
            &[],
            &[],
            Some(nonlinear_wire::ChatPurpose::Notes),
        )
        .unwrap();
    b.store.chat_take(sent.said).unwrap().unwrap();
    let copy = b.store.chat_so_far(chat, 210).unwrap();
    let (_, body) = copy.split_once("\n\n").unwrap();
    assert!(body.chars().count() <= 210);
    assert!(body.contains(nonlinear_wire::OUTSIDE));
    assert!(body.ends_with("\n  > One more line.\n  > One more line."));
}

#[test]
fn the_project_context_keeps_named_issues_and_counts_what_did_not_fit() {
    let b = Bench::quick();
    let lead = b.agent("agent-a", "one");
    common::led_by(&b, lead.id);
    let chat = common::edits::lead_chat(&b);
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Estimates,
        json!(basics(&b).teams[0].estimates),
        json!({"scale": "shirts"}),
    )
    .unwrap();
    let mut issue = new_issue(&"é".repeat(450));
    issue.project = Some(1);
    b.store
        .create_many(
            &owner_ctx(),
            vec![issue.clone(); 110],
            vec![None; 110],
            true,
        )
        .unwrap();
    issue.estimate = Some(5.);
    issue.description = format!("First line.\n{}", "x".repeat(12_000));
    let id = create(&b, issue);
    let sent = b.store.chat_say(&owner_ctx(), chat, &id, &[]).unwrap();
    for limit in [None, Some(8_000)] {
        let context = b.store.plan_context(chat, sent, limit).unwrap();
        assert!(context.chars().count() <= 60_000);
        let text = context
            .lines()
            .find_map(|line| line.strip_prefix("> "))
            .unwrap();
        assert!(text.chars().count() <= limit.unwrap_or(240_000) / 4);
        let data: serde_json::Value = serde_json::from_str(text).unwrap();
        assert_eq!(data["mentioned"][0]["description"], "First line.");
        assert_eq!(data["mentioned"][0]["description_goes_on"], true);
        assert_eq!(data["open_issues"][0]["id"], id);
        assert_eq!(data["open_issues"][0]["estimate"], 5.);
        assert_eq!(data["mentioned"][0]["estimate"], 5.);
        let shown = data["open_issues"].as_array().unwrap().len();
        assert!(shown < 111);
        assert_eq!(data["open_issues_in_all"], 111);
        assert_eq!(data["open_issues_left_out"], 111 - shown);
    }
}
