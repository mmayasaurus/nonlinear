//! Taking back what was changed, as the owner does it: one line of the history, and all
//! that came with it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::cell::Cell;
use std::collections::BTreeSet;

use common::asked::{all, ask, asked, lines_after, undo, undo_anyway};
use common::edited::{
    Said, an_issue_goes_to_another_team, issues_are_edited, projects_are_edited, the_rest_is_edited,
};
use common::edits::{
    add, agent_in, basics, change, change_it, difference, drag, edit, invalid, new_project,
    nothing_changes, project, row, set, status,
};
use common::kinds::{all_calls, all_kinds};
use common::{LABELS, World, create, led_by, new_issue, newest_event, question, seed, step};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    Actor, AiProgram, ChangedSince, CoreError, Ctx, Edit, Field, HadIt, HistoryBy, HistoryLine,
    NewHandoff, NewLabel, Undone, What, WhichAccount,
};
use proptest::prelude::*;
use serde_json::{Value, json};

fn issue(id: &str) -> What {
    What::Issue(id.into())
}

/// The one line that a change leaves, or the first one that can be taken back.
fn event_of<T>(b: &Bench, change: impl FnOnce() -> T) -> i64 {
    let at = newest_event(b);
    change();
    let lines = lines_after(b, at);
    let can = lines.iter().find(|line| line.can_undo);
    can.unwrap_or_else(|| panic!("nothing to take back: {lines:?}"))
        .event
}

fn since(result: Result<Undone, CoreError>) -> Vec<ChangedSince> {
    match result {
        Err(CoreError::ChangedSince { changed, .. }) => changed,
        other => panic!("nobody was asked: {other:?}"),
    }
}

#[test]
fn the_event_and_call_checks_read_files_below_the_source_folder() {
    let root = tempfile::TempDir::new().unwrap();
    let inner = root.path().join("one/two");
    std::fs::create_dir_all(&inner).unwrap();
    let file = inner.join("change.rs");
    std::fs::write(&file, r#"self.write(ctx, "change", &(), save)"#).unwrap();
    assert_eq!(common::kinds::source_files(root.path()), [file]);
}

#[test]
fn saving_a_draft_says_why_it_cannot_be_taken_back() {
    let b = Bench::quick();
    common::keep(
        &b,
        "draft.TST-1.comment",
        json!({"from":"","text":"Still writing"}),
    )
    .unwrap();
    let draft = b.store.newest().unwrap();
    assert_eq!(draft.what, "draft.set");
    let why = "A draft can't be undone. Edit the draft instead.";
    assert_eq!(invalid(undo(&b, draft.event)), why);
}

#[test]
fn one_line_of_one_issue_says_what_else_goes_back_and_who_took_it_back() {
    let b = Bench::quick();
    let first = b.issue("First");
    let other = b.issue("Other");
    let priority = |id| edit(issue(id), Field::Priority, json!(0), json!(2));
    let mut second = priority(&other);
    second
        .changes
        .push(change(Field::Title, json!("Other"), json!("Second")));
    let events = b
        .store
        .edit(&owner_ctx(), &[priority(&first), second])
        .unwrap();
    let line = || {
        let lines = b
            .store
            .history(Some(&first), Some(events[0] + 1), 1)
            .unwrap();
        assert_eq!(lines[0].event, events[0]);
        lines.into_iter().next().unwrap()
    };
    assert_eq!(line().together, 1);
    assert_eq!(line().undone_by, None);
    let back = undo(&b, events[0]).unwrap();
    assert_eq!(line().undone_by.as_deref(), Some("owner"));
    assert_eq!(line().together, 1);
    undo(&b, back.events[0]).unwrap();
    assert_eq!(line().undone_by, None);
}

// ---- Everything that can be changed ----

/// Each field of each thing once, a move to another team, and what goes by several of
/// them. Whichever line somebody points at, all of it goes back, and there again.
#[test]
fn every_kind_of_edit_goes_back_and_there_again() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let agents = [b.agent("agent-a", "one"), b.agent("agent-b", "two")];
    led_by(&b, agents[0].id);
    // A label that is made on the way stays, so this one is there already.
    let labeled = b.issue("With a label");
    b.store
        .add_label(&owner_ctx(), &labeled, "Size › Big")
        .unwrap();
    let [one, other] = agents.each_ref().map(|agent| Ctx {
        request_id: None,
        ..agent.ctx()
    });
    let mut seen = BTreeSet::new();
    let mut says = |change: &dyn Fn(), _: &[Said]| {
        let (before, at) = (all(&b), newest_event(&b));
        change();
        let after = all(&b);
        let lines = lines_after(&b, at);
        let can: Vec<&HistoryLine> = lines.iter().filter(|line| line.can_undo).collect();
        if can.is_empty() {
            return;
        }
        for line in &can {
            let undone = undo(&b, line.event).unwrap();
            if line.what.ends_with(".add") {
                // Undo of a creation retains the row in Trash. Redo must still be exact.
                assert_eq!(common::bin::trashed(&b).len(), 1);
            } else {
                seen.insert(line.what.clone());
                assert_eq!(difference(&before, &all(&b)), [""; 0], "{lines:?}");
            }
            assert_eq!(undone.over, []);
            assert!(undone.message.ends_with('.'), "{}", undone.message);
            // One can need more than another: a new orchestrator has no other name yet.
            assert!(undone.events.len() >= can.len(), "{undone:?}");
            undo(&b, undone.events[0]).unwrap();
            assert_eq!(difference(&after, &all(&b)), [""; 0], "{lines:?}");
        }
    };
    let chat = common::edits::lead_chat(&b);
    let note = "Read the minutes.";
    let proposal = json!({"issues":[{"title":"Read minutes","sentence":note}]});
    let answer = common::edits::suggest(&b, chat, note, proposal);
    let offer = b.store.offers(&owner_ctx(), chat).unwrap().pop().unwrap();
    says(
        &|| {
            b.store
                .leave_offer(&owner_ctx(), answer, &offer.seal)
                .unwrap();
        },
        &[],
    );
    issues_are_edited(&b, [&one, &other], &mut says);
    projects_are_edited(&b, &mut says);
    the_rest_is_edited(&b, agents[0].id, &mut says);
    an_issue_goes_to_another_team(&b, [&one, &other], &mut says);
    let (first, second) = (b.issue("One"), b.issue("Two"));
    says(
        &|| {
            let same = change(Field::Title, json!("One"), json!("One"));
            b.store
                .edit_issue(&owner_ctx(), &first, &[same], Default::default(), true)
                .unwrap();
        },
        &[],
    );
    let (_, note) = common::bin::annotated(&b, &first);
    let add = || {
        let piece = nonlinear_wire::CanvasPiece::Note(note);
        b.store.add_to_issue(&owner_ctx(), &piece, &second, "", &[])
    };
    says(&|| drop(add().unwrap()), &[]);
    let relate = || b.store.relate(&owner_ctx(), &first, "blocks", &second);
    says(&|| drop(relate().unwrap()), &[]);
    let unrelate = || b.store.unrelate(&owner_ctx(), &first, "blocks", &second);
    says(&|| drop(unrelate().unwrap()), &[]);
    says(
        &|| drop(b.store.stuck(&one, &first, Some("No.")).unwrap()),
        &[],
    );
    let rename = || b.store.rename_crew(&owner_ctx(), agents[1].id, "agent-x");
    says(&|| drop(rename().unwrap()), &[]);
    let usual = |program| WhichAccount { program, id: None };
    let move_it = || {
        b.store
            .move_crew(&owner_ctx(), &[agents[1].id], usual(AiProgram::Codex))
    };
    says(&|| drop(move_it().unwrap()), &[]);
    let rename = || {
        b.store
            .rename_account(&owner_ctx(), usual(AiProgram::Codex), "Codex", "Another")
    };
    says(&|| drop(rename().unwrap()), &[]);

    let (canvas, _) = common::bin::annotated(&b, &first);
    let drawing =
        json!({"canvas":canvas,"seen":0,"steps":[{"add":{"type":"rectangle","x":0,"y":0}}]});
    says(
        &|| {
            b.store
                .draw(
                    &owner_ctx(),
                    serde_json::from_value(drawing.clone()).unwrap(),
                )
                .unwrap();
        },
        &[],
    );
    let goal = nonlinear_wire::Initiative {
        id: 0,
        name: "First".into(),
        goal: String::new(),
        parent: None,
        projects: vec![],
    };
    b.store.save_initiative(&owner_ctx(), None, &goal).unwrap();
    let goal = b.store.roadmap(Actor::Owner).unwrap().initiatives.remove(0);
    let changed = nonlinear_wire::Initiative {
        name: "Second".into(),
        ..goal.clone()
    };
    says(
        &|| {
            drop(
                b.store
                    .save_initiative(&owner_ctx(), Some(&goal), &changed)
                    .unwrap(),
            )
        },
        &[],
    );
    let settings = json!({"weeks":1,"weekday":1,"ahead":2,"carry":true});
    let team = What::Team("TST".into());
    change_it(
        &b,
        team.clone(),
        Field::Cycles,
        Value::Null,
        settings.clone(),
    )
    .unwrap();
    says(
        &|| {
            drop(
                change_it(
                    &b,
                    team.clone(),
                    Field::Cycles,
                    settings.clone(),
                    json!({"weeks":1,"weekday":1,"ahead":2,"carry":false}),
                )
                .unwrap(),
            )
        },
        &[],
    );
    let off = json!({"scale":"off"});
    let shirts = json!({"scale":"shirts"});
    says(
        &|| {
            drop(
                change_it(
                    &b,
                    team.clone(),
                    Field::Estimates,
                    off.clone(),
                    shirts.clone(),
                )
                .unwrap(),
            )
        },
        &[],
    );
    says(
        &|| {
            drop(change_it(&b, team.clone(), Field::Reviewers, json!(null),
            json!({"rules":[{"project":null,"count":1,"on":true,"take_next":true,"order":[]}]})).unwrap())
        },
        &[],
    );
    let who = ["agent-a".to_owned()];
    let vote = b
        .store
        .ask_for_vote(&owner_ctx(), std::slice::from_ref(&second), &who, None)
        .unwrap()[0];
    b.store.end_vote(&owner_ctx(), vote).unwrap();
    says(
        &|| drop(b.store.settle_vote(&owner_ctx(), vote).unwrap()),
        &[],
    );
    let cycles = b.store.cycles(Actor::Owner, "TST").unwrap();
    says(
        &|| drop(set(&b, &first, Field::Cycle, Value::Null, json!(cycles[0].id)).unwrap()),
        &[],
    );
    let next = &cycles[1];
    says(
        &|| {
            drop(
                b.store
                    .cycle_dates(
                        &owner_ctx(),
                        next.id,
                        &next.starts_on,
                        &next.starts_on,
                        &(next.starts_on.clone(), next.ends_on.clone()),
                    )
                    .unwrap(),
            )
        },
        &[],
    );
    let automation = common::edited::automation("Alert");
    says(
        &|| {
            drop(
                b.store
                    .save_automation(&owner_ctx(), None, &automation, None)
                    .unwrap(),
            )
        },
        &[],
    );
    let mut form = nonlinear_wire::IssueTemplate {
        name: "Bug".into(),
        ..Default::default()
    };
    form.id = b.store.save_template(&owner_ctx(), None, &form).unwrap().id;
    let renamed = nonlinear_wire::IssueTemplate {
        name: "Defect".into(),
        ..form.clone()
    };
    says(
        &|| {
            drop(
                b.store
                    .save_template(&owner_ctx(), Some(&form), &renamed)
                    .unwrap(),
            )
        },
        &[],
    );
    let was = common::edited::house_rule(&b, "Explain new words");
    let now = nonlinear_wire::HouseRule {
        on: false,
        ..was.clone()
    };
    says(
        &|| {
            let saved = b
                .store
                .save_house_rule(&owner_ctx(), Some(&was), &now, false);
            drop(saved.unwrap())
        },
        &[],
    );
    let rule = nonlinear_wire::TriageRule {
        needs: vec![],
        agents_wait: true,
        sorted_by: None,
        also: vec![],
    };
    says(
        &|| {
            drop(
                b.store
                    .set_triage_rule(
                        &owner_ctx(),
                        "TST",
                        &rule,
                        &nonlinear_wire::TriageRule {
                            needs: vec![],
                            agents_wait: false,
                            sorted_by: None,
                            also: vec![],
                        },
                    )
                    .unwrap(),
            )
        },
        &[],
    );
    seed(
        &b,
        "seed",
        "UPDATE statuses SET hidden=0 WHERE kind='triage'",
    );
    b.store.set_status(&owner_ctx(), &second, "triage").unwrap();
    says(
        &|| {
            drop(
                b.store
                    .judge(
                        &owner_ctx(),
                        std::slice::from_ref(&second),
                        &nonlinear_wire::TriageAnswer::PutAway {
                            until_ms: None,
                            until: None,
                            from: None,
                        },
                    )
                    .unwrap(),
            )
        },
        &[],
    );

    let health = nonlinear_wire::ProjectHealth::OnTrack;
    let draft = Cell::new(0);
    says(
        &|| {
            draft.set(
                b.store
                    .draft_update(&owner_ctx(), "1", None, health, "First")
                    .unwrap(),
            )
        },
        &[],
    );
    says(
        &|| {
            b.store
                .discard_update(&owner_ctx(), 1, draft.get(), None)
                .unwrap();
        },
        &[],
    );
    b.store
        .publish_update(&owner_ctx(), 1, None, health, "First")
        .unwrap();
    let revision = newest_event(&b);
    says(
        &|| {
            b.store
                .edit_update(&owner_ctx(), "1", revision, health, "Second")
                .unwrap();
        },
        &[],
    );
    let mut milestone = nonlinear_wire::MilestoneForm {
        project: 1,
        name: "Doors open".into(),
        ..Default::default()
    };
    let mut save = |from: Option<&nonlinear_wire::MilestoneForm>, to: &_, before| {
        let done = Cell::new(0);
        says(
            &|| {
                let saved = b.store.save_milestone(&owner_ctx(), from, to, before);
                done.set(saved.unwrap().id);
            },
            &[],
        );
        done.get()
    };
    milestone.id = save(None, &milestone, None);
    let later = nonlinear_wire::MilestoneForm {
        due_on: Some("2027-02-28".into()),
        ..milestone.clone()
    };
    save(Some(&milestone), &later, None);
    let other = b.store.add_project(&owner_ctx(), new_project("Other"));
    let waits = (
        Field::WaitsFor,
        json!(null),
        json!({ "add": [other.unwrap()] }),
    );
    for (what, (field, from, to)) in [
        (What::Project(1), waits),
        (
            What::Issue(first.clone()),
            (Field::Project, json!(null), json!(1)),
        ),
        (
            What::Issue(first.clone()),
            (Field::Milestone, json!(null), json!(milestone.id)),
        ),
    ] {
        says(
            &|| drop(change_it(&b, what.clone(), field, from.clone(), to.clone()).unwrap()),
            &[],
        );
    }

    let page = |name: &str| {
        let new = nonlinear_wire::NewPage {
            name: name.into(),
            ..Default::default()
        };
        b.store.new_page(&owner_ctx(), &new).unwrap()
    };
    says(
        &|| {
            let from = b.store.crew_talk().unwrap().settings;
            let to = nonlinear_wire::CrewTalk {
                everybody: true,
                ..from
            };
            drop(b.store.set_crew_talk(&owner_ctx(), from, to).unwrap());
        },
        &[],
    );
    let (upper, lower) = (page("Upper"), page("Lower"));
    let author = b.unseen(&agents[0]);
    let work = b.issue("Before the pull request");
    b.store.claim(&author.ctx(), &work, false, &[]).unwrap();
    says(
        &|| {
            drop(
                b.store
                    .pause(&owner_ctx(), &nonlinear_wire::PauseWhat::All, None)
                    .unwrap(),
            )
        },
        &[],
    );
    says(
        &|| {
            drop(
                b.store
                    .move_page(&owner_ctx(), lower, None, Some(upper))
                    .unwrap(),
            )
        },
        &[],
    );

    let time = |days, here| {
        let seen = b.store.kept_chats(Some(days), here).unwrap();
        b.store.keep_conversations(&owner_ctx(), &seen).unwrap();
    };
    time(90, false);
    says(&|| time(30, true), &[]);

    common::edited::git_choices(&b, "a/b", |act| says(act, &[]));
    says(&|| common::review(&b, &author, &work, "a/b"), &[]);
    says(
        &|| {
            b.store
                .set_bell(
                    &owner_ctx(),
                    &nonlinear_wire::BellTarget::Issue(first.clone()),
                    nonlinear_wire::Bell::Everything,
                )
                .unwrap();
        },
        &[],
    );
    // It waits for one that isn't there, and then for nobody.
    let away = b.agent("agent-away", "three");
    b.store.sign_off(&away.ctx()).unwrap();
    let later = b.issue("For later");
    for to in [Some(away.id), None] {
        let give = || b.store.end_claim(&owner_ctx(), &later, to, None);
        says(&|| give().unwrap(), &[]);
    }
    let missed: Vec<String> = all_kinds()
        .into_iter()
        .filter(|kind| can_go_back(kind) && !OF_THE_TRASH.contains(&**kind))
        .filter(|kind| !seen.contains(kind))
        .collect();
    assert_eq!(missed, [""; 0]);
    let more = seen.iter().filter(|kind| !can_go_back(kind));
    assert_eq!(more.collect::<Vec<_>>(), [""; 0]);
}

/// Every kind of event that can be taken back, if somebody made it by hand.
const GO_BACK: &str = "issue.wait_pull issue.release_pull repo.folder team.merging repo.work repo.merge_approval repo.trust pull.link canvas.change canvas.filed canvas.link canvas.pick canvas.title account.rename brain.check_again_on brain.checked_by brain.text comment.body
    crew.account crew.family crew.portrait crew.rename crew.strengths crew.teams
    initiative.save cycle.dates issue.cycle team.cycles team.estimates team.reviewers issue.review
    automation.save issue.own issue.snooze_time owner.favorites owner.sidebar owner.tools owner.chat_context bell.set view.save own_field.save
    issue.area issue.description issue.done_means issue.due_on issue.estimate issue.flag
    issue.label issue.milestone issue.next_for issue.not_related issue.order issue.outside issue.owners issue.parent issue.priority issue.project
    issue.proof_level issue.relate issue.snooze issue.starts_on issue.status issue.stuck issue.team issue.title
    issue.touches issue.type issue.unrelate vote.settle label.color label.group label.join label.name
    label.pick_one label.unjoin owner.name owner.pause crew.talk chat.keep chat.offer_choice owner.waits_for_me look.wear look.name font.name page.move project.agreement project.color project.due_on project.goal project.health project.labels
    project.lead project.look project.name project.orchestrator project.orchestrator_face
    project.orchestrator_model project.orchestrator_tuning project.priority project.shown_name
    project.starts_on project.state project.waits_for update.draft update.edit update.discard milestone.save status.type status.hidden status.position status.rename
    team.name team.proof_rules team.related_by_name team.repos template.save house_rule.save team.triage team.who_checks";

/// Those of the trash go back too. `trash.rs` holds how.
const OF_THE_TRASH: &str = "status.trash status.put_back canvas.trash canvas.put_back note.trash note.put_back attachment.put_back attachment.trash brain.put_back brain.trash
    docs_folder.trash docs_folder.put_back page.trash page.put_back chat.put_back chat.trash look.put_back look.trash font.put_back font.trash comment.put_back comment.trash crew.bring_back crew.retire issue.put_back
    initiative.trash initiative.put_back automation.trash automation.put_back house_rule.trash house_rule.put_back template.trash template.put_back milestone.trash milestone.put_back issue.trash message.put_back message.trash link.put_back link.trash label.put_back label.trash project.put_back project.trash team.put_back
    team.trash view.trash view.put_back own_field.trash own_field.put_back";

/// That an issue was filed has no way back in the history. Whoever has just filed it can
/// take it back by the event that the filing answered, and `filed.rs` holds that.
const NOT_OFFERED: &str = "issue.create";

/// And every kind that can't, or only goes along with another one.
const STAY: &str = "review.told opinion.ask opinion.say opinion.told opinion.end opinion.writer opinion.summary owner.stop vote.ask vote.end vote.say vote.told claim.started note.pin canvas.new canvas.issue note.add note.answer note.issue note.place note.seen note.state note.settle triage.told account.add account.remove ask.answer ask.new ask.over ask.reopen ask.report ask.told ask.withdraw attachment.add
    bell.arrived cycle.end house_rule.told automation.run automation.skip automation.unskip automation.stop automation.tell automation.undo note.give note.line
    import.page import.batch link.add backup.not_copied backup.second_folder board.renumber brain.add check.fail
    check.pass check.wait claim.ask_handoff claim.end claim.override claim.rest run.limit claim.start claim.told clock.gap comment.add crew.add
    crew.key look.add font.add draft.set folder.name folders.ask handoff.add hooks.add hooks.take_away inbox.read label.create pref.set project.add
    proof.add pull.change pull.new pull.verdict repo.name repo.default_branch repo.approve room.hide room.list room.read room.say room.told
    requests.forget session.clear session.continue session.end session.lapse session.run
    session.run_end session.start session.take_over session.watch status.add team.add tokens.count update.publish
    issue.reaction issue.woke trash.empty trash.finished
    company_key.change company_key.limit company_key.pick
    docs_folder.add docs_folder.change docs_folder.permission docs_folder.kept docs_folder.written page.new page.version page.change page.check page.wrong page.settle page.suggest page.suggest_why page.suggest_answer
    chat.refresh chat.refreshed chat.brought chat.again chat.answer chat.model chat.name chat.new chat.say chat.tune chat.took_offer chat.chapter chat.branch tuning.usual
    mac_engine.change mac_model.add mac_model.away mac_model.back mac_model.change mac_model.open
    code.save code.heard canvas.heard";

fn can_go_back(kind: &str) -> bool {
    let mut all = [GO_BACK, OF_THE_TRASH]
        .into_iter()
        .flat_map(str::split_whitespace);
    all.any(|one| one == kind)
}

/// Whoever adds a kind of event or a call has to say whether it can be taken back.
#[test]
fn every_kind_and_every_call_is_thought_of() {
    let known: BTreeSet<String> = [GO_BACK, OF_THE_TRASH, NOT_OFFERED, STAY]
        .iter()
        .flat_map(|kinds| kinds.split_whitespace())
        .map(Into::into)
        .collect();
    assert_eq!(all_kinds(), known);
    assert_eq!(
        known.len(),
        [GO_BACK, OF_THE_TRASH, NOT_OFFERED, STAY]
            .iter()
            .flat_map(|kinds| kinds.split_whitespace())
            .count()
    );

    // By a call that can be taken back, and still there are kinds that can't.
    let b = Bench::quick();
    for kind in &known {
        let at = newest_event(&b);
        b.store
            .write(&owner_ctx(), "edit", &kind, |tx| {
                tx.event(kind, None, json!({}), json!({}))
            })
            .unwrap();
        let lines = lines_after(&b, at);
        if kind == "draft.set" {
            assert!(lines.is_empty());
        } else {
            assert_eq!(lines[0].can_undo, can_go_back(kind), "{kind}");
        }
    }
    // And each call that can't says why, in words of its own.
    let calls = all_calls();
    assert!(calls.contains("set_pref") && calls.contains("set_draft"));
    for call in calls {
        let at = newest_event(&b);
        b.store
            .write(&owner_ctx(), &call, &(), |tx| {
                tx.event("issue.title", None, json!({}), json!({}))
            })
            .unwrap();
        let line = &lines_after(&b, at)[0];
        if !line.can_undo {
            let why = invalid(undo(&b, line.event));
            assert_ne!(why, "This can't be undone.", "{call}");
        }
    }
    let unknown = event_by(&b, "something_new");
    assert_eq!(invalid(undo(&b, unknown)), "This can't be undone.");

    // Whoever asks only for what can go back gets the newest line and all of those.
    let mut can = b
        .store
        .history_by(None, None, 1000, HistoryBy::Owner)
        .unwrap();
    let newest = can[0].event;
    can.retain(|line| line.can_undo || line.event == newest);
    assert!(can.len() > 2 && !can[0].can_undo);
    let (found, _) = b.store.can_go_back(1000).unwrap();
    assert_eq!((found.lines, found.looked_to), (can, None));
    // To have looked at a thousand is another answer than that there is nothing older.
    for _ in 0..1000 {
        event_by(&b, "learn");
    }
    let (found, _) = b.store.can_go_back(20).unwrap();
    assert_eq!(found.lines.len(), 1);
    assert_eq!(found.looked_to, Some(found.lines[0].event - 999));
}

/// The history shows the sentence beside a line, so nobody has to try it to read it.
#[test]
fn a_line_says_why_it_cant_be_taken_back_in_the_words_of_the_refusal() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let at = newest_event(&b);
    // By every call, by a kind that can't go back, and by nobody's call.
    for call in all_calls() {
        b.store
            .write(&owner_ctx(), &call, &(), |tx| {
                tx.event("issue.title", None, json!({}), json!({}))
            })
            .unwrap();
    }
    b.store
        .write(&owner_ctx(), "edit", &(), |tx| {
            tx.event("claim.start", None, json!({}), json!({}))
        })
        .unwrap();
    // What the housekeeping does by itself: somebody wasn't heard from for too long.
    let (c, quiet) = (b.agent("agent-c", "one"), b.issue("Another"));
    b.store.claim(&c.ctx(), &quiet, false, &[]).unwrap();
    b.pass(31 * 60_000);
    // One that only came along, and one that was taken back.
    let a = b.agent("agent-a", "one");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
    let event = set(&b, &id, Field::Priority, json!(0), json!(2)).unwrap()[0];
    undo(&b, event).unwrap();

    let lines = lines_after(&b, at);
    let mut sentences = BTreeSet::new();
    for line in &lines {
        assert_eq!(line.can_undo, line.why_not.is_none(), "{line:?}");
        let Some(why) = &line.why_not else {
            continue;
        };
        // Only the filing confirmation offers Undo. The history points to the trash
        // even before anything else has happened to the issue.
        if line.what == "issue.create" {
            assert_eq!(why, "To remove this issue, move it to Trash.");
        } else {
            assert_eq!(&invalid(undo(&b, line.event)), why, "{line:?}");
        }
        sentences.insert(why.clone());
    }
    for said in [
        "This can't be undone.",
        "This can't be undone, because it wasn't a change to anything of yours.",
        "This was already undone. Nothing changed.",
        "This was part of another change. Undo that change to undo both.",
        "You can't undo creating an item. Move it to Trash instead.",
    ] {
        assert!(sentences.contains(said), "{said}: {sentences:?}");
    }
    assert!(lines.iter().any(|line| line.can_undo));
    let by_itself: Vec<&HistoryLine> = lines.iter().filter(|line| line.step.is_none()).collect();
    assert_ne!(by_itself, [&lines[0]; 0]);
    for line in by_itself {
        let own = "This can't be undone, because it wasn't a change to anything of yours.";
        assert_eq!(line.why_not.as_deref(), Some(own), "{line:?}");
    }
}

fn event_by(b: &Bench, call: &str) -> i64 {
    b.store
        .write(&owner_ctx(), call, &(), |tx| {
            tx.event("issue.title", None, json!({}), json!({}))
        })
        .unwrap();
    newest_event(b)
}

proptest! {
    #![proptest_config(ProptestConfig {
        // Each try is a whole world, and that is what takes time.
        max_shrink_iters: 300,
        ..common::proptest_cases(24)
    })]

    /// Whatever came before: all that a call changed goes back by any of its lines, and
    /// there again.
    #[test]
    fn undo_brings_back_what_was_there(
        steps in prop::collection::vec(
            (prop::collection::vec(step(), 0..8), asked(), any::<prop::sample::Index>()),
            1..16,
        )
    ) {
        let mut world = World::new();
        // A label that is made on the way stays there, so both teams have them all.
        let mut theirs = new_issue("With every label");
        theirs.team = Some("OTH".into());
        let theirs = create(&world.b, theirs);
        for (label, id) in LABELS.iter().flat_map(|label| [(label, "TST-1"), (label, &theirs)]) {
            world.b.store.add_label(&owner_ctx(), id, label).unwrap();
        }
        for (before, asked, which) in &steps {
            for step in before {
                world.take(step);
            }
            let (there, at) = (all(&world.b), newest_event(&world.b));
            ask(&mut world, asked);
            let lines = lines_after(&world.b, at);
            let can: Vec<&HistoryLine> = lines.iter().filter(|line| line.can_undo).collect();
            if can.is_empty() {
                prop_assert_eq!(difference(&there, &all(&world.b)), [""; 0], "{:?}", lines);
                continue;
            }
            let after = all(&world.b);
            let undone = undo(&world.b, which.get(&can).event).unwrap();
            prop_assert_eq!(difference(&there, &all(&world.b)), [""; 0], "{:?}", lines);
            let made = which.get(&undone.events);
            undo(&world.b, *made).unwrap();
            prop_assert_eq!(difference(&after, &all(&world.b)), [""; 0], "{:?}", undone);
        }
    }
}

// ---- Back and forth ----

#[test]
fn undoing_an_undo_does_it_again() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let priority = || row(&b, &id).priority;
    let high = event_of(&b, || {
        set(&b, &id, Field::Priority, json!(0), json!(2)).unwrap()
    });
    let undone = undo(&b, high).unwrap();
    assert_eq!(priority(), 0);
    assert_eq!(undone.message, "Undid the change to the priority of TST-1.");
    // The line has no button any more, and whoever is late hears why.
    let line = |event: i64| {
        let lines = b.store.history(Some(&id), None, 100).unwrap();
        let line = lines.into_iter().find(|line| line.event == event).unwrap();
        (line.can_undo, line.undone)
    };
    assert_eq!(line(high), (false, true));
    let again = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, high, None));
    assert_eq!(
        again.to_string(),
        "This was already undone. Nothing changed."
    );

    let [back] = undone.events[..] else {
        panic!("{undone:?}")
    };
    assert_eq!(line(back), (true, false));
    let redone = undo(&b, back).unwrap();
    assert_eq!(priority(), 2);
    assert_eq!((line(high), line(back)), ((true, false), (false, true)));
    // And so on, by either of them.
    undo(&b, high).unwrap();
    assert_eq!((priority(), line(high)), (0, (false, true)));
    let nothing = undo(&b, redone.events[0]).unwrap();
    assert_eq!(nothing.events, [0; 0]);
    assert_eq!(
        nothing.message,
        "The previous value is already in place. Nothing changed."
    );
}

#[test]
fn undo_of_a_change_to_50_issues_is_one_undo() {
    let b = Bench::quick();
    let ids: Vec<String> = (0..50).map(|n| b.issue(&format!("Issue {n}"))).collect();
    let before = all(&b);
    let edits: Vec<Edit> = ids
        .iter()
        .map(|id| edit(issue(id), Field::Priority, json!(0), json!(1)))
        .collect();
    let events = b.store.edit(&owner_ctx(), &edits).unwrap();
    // Whichever of the 50 lines somebody points at.
    let undone = undo(&b, events[17]).unwrap();
    assert_eq!(undone.events.len(), 50);
    assert_eq!(
        undone.message,
        "Undid the change to the priority of 50 issues."
    );
    assert_eq!(difference(&before, &all(&b)), [""; 0]);
    let lines = b.store.history(None, None, 1000).unwrap();
    let undone = lines.iter().filter(|line| line.undone).count();
    assert_eq!(undone, 50);
}

/// Without a request id too, and a call before or after it is another one.
#[test]
fn one_call_is_never_taken_for_another() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let nameless = Ctx {
        request_id: None,
        ..owner_ctx()
    };
    let change_to = |field, from, to| {
        let edits = [edit(issue(&id), field, from, to)];
        b.store.edit(&nameless, &edits).unwrap()[0]
    };
    change_to(Field::Title, json!("An issue"), json!("It"));
    let second = change_to(Field::Priority, json!(0), json!(2));
    change_to(Field::Area, json!(null), json!("Here"));
    undo(&b, second).unwrap();
    let row = row(&b, &id);
    assert_eq!((&*row.title, row.priority), ("It", 0));
    assert_eq!(row.area.as_deref(), Some("Here"));
}

// ---- What moved on ----

#[test]
fn undo_of_something_changed_since_shows_both_values() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    set(&b, &id, Field::Priority, json!(0), json!(1)).unwrap();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let edits = [edit(issue(&id), Field::Priority, json!(1), json!(2))];
    let theirs = b.store.edit(&a.ctx(), &edits).unwrap()[0];
    b.clock.advance(60_000);
    set(&b, &id, Field::Priority, json!(2), json!(3)).unwrap();
    let at = b.store.now();

    let asked = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, theirs, None));
    assert_eq!(
        asked.to_string(),
        "The priority of TST-1 has changed since then, so nothing was saved. Review the current \
         value before deciding."
    );
    let changed = ChangedSince {
        what: "TST-1".into(),
        field: Some(Field::Priority),
        called: "priority".into(),
        now: Some("Medium".into()),
        back: Some("Urgent".into()),
        by: Some("owner".into()),
        at: Some(at),
        also: None,
    };
    assert_eq!(since(Err(asked)), std::slice::from_ref(&changed));

    let undone = undo_anyway(&b, theirs).unwrap();
    assert_eq!(row(&b, &id).priority, 1);
    assert_eq!(undone.over, [changed]);
    assert_eq!(
        undone.message,
        "Undid the change to the priority of TST-1. Undo overwrote a later edit \
         (TST-1, priority). The value was “Medium”."
    );
    // That is a change like any other.
    undo(&b, undone.events[0]).unwrap();
    assert_eq!(row(&b, &id).priority, 3);
}

/// All of them at once, or somebody would say yes to one and lose another.
#[test]
fn everything_that_changed_since_is_named() {
    let b = Bench::quick();
    let ids: Vec<String> = (0..3).map(|n| b.issue(&format!("Issue {n}"))).collect();
    let titles = |to: &str| -> Vec<Edit> {
        let title = |id: &String| {
            let now = row(&b, id).title;
            edit(
                issue(id),
                Field::Title,
                json!(now),
                json!(format!("{to} {id}")),
            )
        };
        ids.iter().map(title).collect()
    };
    let events = b.store.edit(&owner_ctx(), &titles("First")).unwrap();
    b.store.edit(&owner_ctx(), &titles("Second")[..2]).unwrap();
    let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, events[2], None));
    let words = e.to_string();
    assert!(
        words.starts_with("2 things have changed since then"),
        "{words}"
    );
    let mut named: Vec<_> = since(Err(e))
        .into_iter()
        .map(|one| (one.what, one.now))
        .collect();
    named.sort();
    let second = |id: &str| (id.to_owned(), Some(format!("Second {id}")));
    assert_eq!(named, [second("TST-1"), second("TST-2")]);
    undo_anyway(&b, events[2]).unwrap();
    let titles: Vec<String> = ids.iter().map(|id| row(&b, id).title).collect();
    assert_eq!(titles, ["Issue 0", "Issue 1", "Issue 2"]);
}

/// Somebody has to know how many would lose a label before they say yes.
#[test]
fn a_group_that_allows_one_again_says_who_would_lose_a_label() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    b.store.add_label(&owner_ctx(), &id, "Size › Big").unwrap();
    let big = basics(&b).labels[0].id;
    let several = event_of(&b, || {
        change_it(
            &b,
            What::Label(big),
            Field::PickOne,
            json!(true),
            json!(false),
        )
        .unwrap()
    });
    b.store
        .add_label(&owner_ctx(), &id, "Size › Small")
        .unwrap();
    let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, several, None));
    let also = since(Err(e)).remove(0).also;
    let says =
        "1 issue has multiple labels in this group. Only the last label added would be kept.";
    assert_eq!(also.as_deref(), Some(says));
    undo_anyway(&b, several).unwrap();
    assert_eq!(row(&b, &id).labels.len(), 1);
}

/// A team can write a group in other capitals than a label for every team does. It is one
/// group all the same, and what comes back to it is written as it was.
#[test]
fn a_group_in_other_capitals_is_the_same_group() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut other = new_issue("Elsewhere");
    other.team = Some("OTH".into());
    let (there, here) = (create(&b, other), b.issue("Here"));
    for (id, label) in [(&there, "Kind › Bug"), (&here, "kind › Slow")] {
        b.store.add_label(&owner_ctx(), id, label).unwrap();
    }
    let new = |team: Option<&str>, group: Option<&str>, name: &str| {
        let label = NewLabel {
            team: team.map(Into::into),
            group: group.map(Into::into),
            name: name.into(),
            color: None,
        };
        b.store.add_label_to_team(&owner_ctx(), label).unwrap()
    };
    let everywhere = new(None, Some("kind"), "Any");
    let odd = new(Some("TST"), None, "Odd");
    let labels = basics(&b).labels;
    let slow = labels.iter().find(|label| label.name == "Slow").unwrap().id;
    let group = |id: i64| {
        let mut labels = basics(&b).labels.into_iter();
        labels.find(|label| label.id == id).unwrap().group
    };
    assert_eq!(group(everywhere).as_deref(), Some("Kind"));
    let joins = |id: i64, from: Value, to: Value| {
        change_it(&b, What::Label(id), Field::Group, from, to).unwrap()[0]
    };
    let mut goes_in = joins(odd, json!(null), json!("kind"));
    assert_eq!(group(odd).as_deref(), Some("kind"));
    joins(slow, json!("kind"), json!(null));
    let mut goes_out = joins(odd, json!("kind"), json!(null));
    for _ in 0..2 {
        let back = |event: i64, expected: Option<&str>| {
            let undone = undo(&b, event).unwrap();
            assert_eq!(group(odd).as_deref(), expected);
            undone.events[0]
        };
        let in_again = back(goes_out, Some("kind"));
        let out_again = back(goes_in, None);
        goes_in = back(out_again, Some("kind"));
        goes_out = back(in_again, None);
    }
}

/// An event only has the number of a line that it left as it was.
#[test]
fn a_line_that_was_taken_away_since_comes_back_with_its_words() {
    let b = Bench::quick();
    let mut new = new_issue("An issue");
    new.done_means = vec!["It works.".into(), "It is fast.".into()];
    let id = create(&b, new);
    let lines = || b.store.view_issue(&id).unwrap().done_means;
    let there = lines();
    b.store
        .prove(&owner_ctx(), &id, Some(1), "Look.", None)
        .unwrap();
    let given = |lines: &[nonlinear_core::DoneMeans]| -> Value {
        lines.iter().map(|line| json!({ "id": line.id })).collect()
    };
    let (first, second) = (there[0].id, there[1].id);
    let other = json!([{ "id": first }, { "id": second, "text": "It is quick." }]);
    let changed = event_of(&b, || {
        set(&b, &id, Field::DoneMeans, given(&there), other).unwrap()
    });
    set(
        &b,
        &id,
        Field::DoneMeans,
        given(&lines()),
        json!([{ "id": second }]),
    )
    .unwrap();
    let asked = since(undo(&b, changed)).remove(0);
    assert_eq!(asked.now.as_deref(), Some("It is quick."));
    assert_eq!(asked.back.as_deref(), Some("It works.\nIt is fast."));
    undo_anyway(&b, changed).unwrap();
    let back = lines();
    let words: Vec<_> = back.iter().map(|line| (line.id, &*line.text)).collect();
    assert_eq!(words, [(first, "It works."), (second, "It is fast.")]);
    assert_eq!(back[0].proof.as_deref(), Some("Look."));
}

/// A check that passes writes its words under each line that nobody has proven.
#[test]
fn whoever_checked_an_issue_since_changed_its_lines() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mut new = new_issue("An issue");
    new.done_means = vec!["It works.".into()];
    let id = create(&b, new);
    let line = b.store.view_issue(&id).unwrap().done_means[0].id;
    let changed = event_of(&b, || {
        let to = json!([{ "id": line, "text": "It is quick." }]);
        set(&b, &id, Field::DoneMeans, json!([{ "id": line }]), to).unwrap()
    });
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Did it.").unwrap();
    b.clock.advance(1000);
    b.store.check(&owner_ctx(), &id, true, "Looked.").unwrap();
    let asked = since(undo(&b, changed)).remove(0);
    assert_eq!(asked.field, Some(Field::DoneMeans));
    assert_eq!(
        (asked.by.as_deref(), asked.at),
        (Some("owner"), Some(b.store.now()))
    );
}

// ---- What an agent went on from ----

/// Although some of these changed fields that can be put back.
#[test]
fn what_an_agent_acted_on_cant_be_undone() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "two"));
    let mut new = new_issue("An issue");
    new.kind = Some("bug".into());
    new.done_means = vec!["It works.".into()];
    let id = create(&b, new);
    let other = b.issue("Another");
    let refused = |change: &dyn Fn(), why: &str| {
        let at = newest_event(&b);
        change();
        let lines = lines_after(&b, at);
        assert_ne!(lines, []);
        for line in lines {
            assert!(!line.can_undo && !line.undone, "{line:?}");
            for anyway in [None, Some("yes")] {
                let e = nothing_changes(&b, &owner_ctx(), |ctx| {
                    b.store.undo(ctx, line.event, anyway)
                });
                assert!(matches!(e, CoreError::Invalid(_)), "{e:?}");
                assert_eq!(e.to_string(), why, "{line:?}");
            }
        }
    };
    let on = "because an agent has already acted on it";
    refused(
        &|| drop(b.store.claim(&a.ctx(), &id, false, &[]).unwrap()),
        &format!("A claim can't be undone, {on}. End the claim instead."),
    );
    refused(
        &|| {
            b.store.ask(&a.ctx(), question(&id)).unwrap();
        },
        "You can’t undo asking a question. Choose “Close without answering” instead.",
    );
    let ask = b.store.open_asks().unwrap()[0].id;
    refused(
        &|| b.store.answer(&owner_ctx(), ask, "Yes.").unwrap(),
        &format!("An answer can't be undone, {on}. Leave a comment if something else is right."),
    );
    refused(
        &|| {
            b.store
                .handoff(
                    &a.ctx(),
                    &id,
                    NewHandoff {
                        tried: "This.".into(),
                        works: String::new(),
                        next: String::new(),
                        branch: None,
                    },
                )
                .unwrap();
        },
        &format!("A handoff can't be undone, {on}."),
    );
    refused(
        &|| {
            b.store
                .prove(&a.ctx(), &id, Some(1), "Look.", None)
                .unwrap()
        },
        &format!(
            "Proof can't be undone, {on}. Change what \"done\" means \
             instead."
        ),
    );
    refused(
        &|| drop(b.store.done(&a.ctx(), &id, "It works.").unwrap()),
        &format!(
            "Marking an issue done can't be undone, {on}. Give the issue another status \
             instead."
        ),
    );
    b.store.claim(&c.ctx(), &id, false, &[]).unwrap();
    refused(
        &|| drop(b.store.check(&c.ctx(), &id, false, "No.").unwrap()),
        &format!("A check can't be undone, {on}. Give the issue another status instead."),
    );
    // Nor what the owner did to an agent's claim, or by hand as an agent would.
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    let ends =
        format!("The end of a claim can't be undone, {on}. Give the issue to somebody instead.");
    refused(
        &|| {
            b.store
                .end_claim(&owner_ctx(), &other, None, b.shown(&other).as_ref())
                .unwrap()
        },
        &ends,
    );
    refused(
        &|| drop(b.store.done(&owner_ctx(), &other, "Fine.").unwrap()),
        &format!(
            "Marking an issue done can't be undone, {on}. Give the issue another status \
             instead."
        ),
    );
    // What Nonlinear ended by itself.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    refused(
        &|| b.pass(2 * nonlinear_core::QUIET),
        "This can't be undone, because it wasn't a change to anything of yours.",
    );
}

/// The card goes back. Whoever had it may be on something else by now.
#[test]
fn a_drag_that_ended_a_claim_goes_back_without_it() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "one"));
    let id = b.issue("An issue");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let backlog = status(&b, "TST", "backlog");
    let at = newest_event(&b);
    drag(&b, &id, backlog, None).unwrap();
    let lines = lines_after(&b, at);
    let can: Vec<_> = lines
        .iter()
        .map(|line| (&*line.what, line.can_undo))
        .collect();
    assert_eq!(can, [("claim.end", false), ("issue.status", true)]);
    assert_eq!(
        invalid(undo(&b, lines[0].event)),
        "This was part of another change. Undo that change to undo both."
    );
    let undone = undo(&b, lines[1].event).unwrap();
    assert_eq!(
        undone.message,
        "TST-1 is back in In progress. Nobody is working on it now: agent-a had it before."
    );
    let had = HadIt {
        issue: id.clone(),
        status: "In progress".into(),
        crew: "agent-a".into(),
    };
    assert_eq!(undone.had, [had]);
    let view = b.store.view_issue(&id).unwrap();
    assert_eq!((&*view.status_kind, view.claim), ("progress", None));

    // Unless somebody has it by then.
    let at = newest_event(&b);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    drag(&b, &id, backlog, None).unwrap();
    let dragged = lines_after(&b, at).last().unwrap().event;
    b.store.claim(&c.ctx(), &id, false, &[]).unwrap();
    let undone = undo(&b, dragged).unwrap();
    assert_eq!(undone.had, []);
    let claim = b.store.view_issue(&id).unwrap().claim;
    assert_eq!(claim.map(|claim| claim.crew).as_deref(), Some("agent-c"));
}

#[test]
fn only_the_owner_takes_something_back() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let edits = [edit(issue(&id), Field::Priority, json!(0), json!(1))];
    let own = b.store.edit(&a.ctx(), &edits).unwrap()[0];
    let e = nothing_changes(&b, &a.ctx(), |ctx| b.store.undo(ctx, own, Some("yes")));
    assert!(matches!(e, CoreError::Forbidden(_)), "{e:?}");
    assert_eq!(
        e.to_string(),
        "Only the owner can undo changes. Leave a comment if a change should be undone."
    );
    let looks = Ctx {
        actor: Actor::ReadOnly,
        ..owner_ctx()
    };
    let e = nothing_changes(&b, &looks, |ctx| b.store.undo(ctx, own, Some("yes")));
    assert!(matches!(e, CoreError::Forbidden(_)), "{e:?}");
    undo(&b, own).unwrap();
    assert_eq!(row(&b, &id).priority, 0);
    let e = undo(&b, 9999).unwrap_err();
    assert_eq!(
        e.to_string(),
        "There is no line number 9999 in the history."
    );
}

// ---- Teams ----

#[test]
fn a_move_to_another_team_goes_back_with_all_that_it_left_there() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let a = b.agent("agent-a", "one");
    led_by(&b, a.id);
    let (first, id) = (b.issue("Above it"), b.issue("An issue"));
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        json!(null),
        json!({"weeks":1,"weekday":1,"ahead":1,"carry":true}),
    )
    .unwrap();
    let cycle = b.store.cycles(Actor::Owner, "TST").unwrap()[0].id;
    set(&b, &id, Field::Cycle, json!(null), json!(cycle)).unwrap();
    set(&b, &id, Field::Project, json!(null), json!(1)).unwrap();
    b.store.add_label(&owner_ctx(), &id, "Red").unwrap();
    drag(&b, &id, status(&b, "TST", "todo"), Some(&first)).unwrap();
    let before = all(&b);
    let moved = event_of(&b, || {
        b.store
            .move_to_team(
                &owner_ctx(),
                std::slice::from_ref(&id),
                "OTH",
                &b.shown_all(std::slice::from_ref(&id)),
            )
            .unwrap()
    });
    assert_eq!(row(&b, "OTH-1").cycle, None);
    let undone = undo(&b, moved).unwrap();
    assert_eq!(row(&b, &id).cycle, Some(cycle));
    assert_eq!(difference(&before, &all(&b)), [""; 0]);
    assert_eq!(undone.message, "OTH-1 is TST-2 again.");
    assert_eq!(
        (&*undone.moved[0].from, &*undone.moved[0].to),
        ("OTH-1", "TST-2")
    );
    // Both IDs find it.
    assert_eq!(b.store.view_issue("OTH-1").unwrap().id, id);

    // What was done to it there would be lost, so that is asked about first.
    undo(&b, undone.events[0]).unwrap();
    b.store.claim(&a.ctx(), "OTH-1", false, &[]).unwrap();
    b.store.add_label(&owner_ctx(), "OTH-1", "Blue").unwrap();
    let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, moved, None));
    let asked: Vec<_> = since(Err(e))
        .into_iter()
        .map(|one| (one.field, one.now, one.back, one.by.unwrap()))
        .collect();
    let text = |text: &str| Some(text.to_owned());
    assert_eq!(
        asked,
        [
            (
                Some(Field::Status),
                text("In progress"),
                text("To do"),
                "agent-a".into()
            ),
            (
                Some(Field::Labels),
                text("Blue"),
                text("Red"),
                "owner".into()
            ),
            // The claim would end too.
            (None, text("agent-a"), None, "agent-a".into()),
        ]
    );
    undo_anyway(&b, moved).unwrap();
    assert_eq!(
        difference(&before, &{
            // Only the label that was made there is new, and what the claim left on the issue.
            let mut now = all(&b);
            now["labels"] = before["labels"].clone();
            now
        }),
        [""; 0]
    );
    assert_eq!(b.store.view_issue(&id).unwrap().claim, None);

    change_it(
        &b,
        What::Team("OTH".into()),
        Field::Cycles,
        json!(null),
        json!({"weeks":1,"weekday":1,"ahead":1,"carry":true}),
    )
    .unwrap();
    let other = b.store.cycles(Actor::Owner, "OTH").unwrap()[0].id;
    let ids = [first.clone()];
    let moved = event_of(&b, || {
        b.store
            .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
            .unwrap()
    });
    let there = b.store.view_issue(&first).unwrap().id;
    set(&b, &there, Field::Cycle, json!(null), json!(other)).unwrap();
    assert_eq!(since(undo(&b, moved))[0].field, Some(Field::Cycle));
    undo_anyway(&b, moved).unwrap();
    assert_eq!(row(&b, &first).cycle, None);
}

/// Moved on by hand, or back: then there is no way back from the first move.
#[test]
fn a_move_that_went_on_is_asked_about() {
    let b = Bench::quick();
    for (prefix, name) in [("OTH", "Other"), ("MOR", "More")] {
        b.store.add_team(&owner_ctx(), prefix, name).unwrap();
    }
    let id = b.issue("An issue");
    let go = |to: &str| {
        let ids = [id.clone()];
        event_of(&b, || {
            b.store
                .move_to_team(&owner_ctx(), &ids, to, &b.shown_all(&ids))
                .unwrap()
        })
    };
    let first = go("OTH");
    go("MOR");
    let asked = since(undo(&b, first)).remove(0);
    assert_eq!(asked.field, None);
    assert_eq!(asked.called, "team");
    assert_eq!(
        (asked.now.as_deref(), asked.back.as_deref()),
        (Some("MOR"), Some("TST"))
    );
    assert_eq!(asked.by.as_deref(), Some("owner"));
    go("TST");
    assert_eq!(
        invalid(b.store.undo(&owner_ctx(), first, Some("yes"))),
        "TST-1 is in the team TST again already. What it lost on the way, such as its project, \
         has to be set by hand."
    );
}

/// Without any team that shows, an agent isn't in every team. It is in none.
#[test]
fn the_teams_of_an_agent_come_back_with_those_in_the_trash() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let a = agent_in(&b, "agent-a", &["OTH"]);
    seed(
        &b,
        "seed",
        "UPDATE teams SET trashed_at = 5 WHERE prefix = 'OTH'",
    );
    let id = b.issue("An issue");
    let may = || b.store.next(&a.ctx(), None, 5).unwrap().len();
    let what = || What::Crew(a.id);
    assert_eq!(may(), 0);
    // To all teams: that is another thing than none that shows.
    let everywhere = event_of(&b, || {
        change_it(&b, what(), Field::Teams, json!([]), json!([])).unwrap()
    });
    assert_eq!(may(), 1);
    let undone = undo(&b, everywhere).unwrap();
    assert_eq!(may(), 0);
    undo(&b, undone.events[0]).unwrap();
    assert_eq!(may(), 1);
    undo(&b, everywhere).unwrap();
    // And to another one, beside that one.
    let there = event_of(&b, || {
        change_it(&b, what(), Field::Teams, json!([]), json!(["TST"])).unwrap()
    });
    assert_eq!(may(), 1);
    undo(&b, there).unwrap();
    assert_eq!((may(), &*row(&b, &id).team), (0, "TST"));
    let both = change(Field::Teams, json!([]), json!([]));
    let twice = [Edit {
        what: what(),
        changes: vec![both],
    }];
    b.store.edit(&owner_ctx(), &twice).unwrap();
    assert_eq!(
        b.store.edit(&owner_ctx(), &twice).unwrap(),
        [0; 0],
        "it is so already"
    );
}

/// Of a project, only its fields: `project` looks at one of them here.
#[test]
fn several_fields_of_one_thing_are_said_in_one_sentence() {
    let b = Bench::quick();
    let id = b
        .store
        .add_project(&owner_ctx(), common::edits::new_project("One"))
        .unwrap();
    let changes = vec![
        change(Field::Goal, json!(""), json!("Win.")),
        change(Field::State, json!("planned"), json!("started")),
    ];
    let edits = [Edit {
        what: What::Project(id),
        changes,
    }];
    let events = b.store.edit(&owner_ctx(), &edits).unwrap();
    let undone = undo(&b, events[0]).unwrap();
    assert_eq!(undone.message, "Undid 2 changes to the project \"One\".");
    assert_eq!(
        (&*project(&b, id).goal, &*project(&b, id).state),
        ("", "planned")
    );
    let id = b.issue("An issue");
    let owners = event_of(&b, || {
        set(&b, &id, Field::Owners, json!(null), add(json!(["owner"]))).unwrap()
    });
    let says = undo(&b, owners).unwrap().message;
    assert_eq!(says, "Undid the change to the list of owners of TST-1.");
}

#[test]
fn taking_back_a_line_names_a_tick_even_without_proof() {
    let b = Bench::quick();
    let id = b.issue("One");
    let changed = set(
        &b,
        &id,
        Field::DoneMeans,
        json!([]),
        json!([{ "text": "It opens. ".repeat(40) }]),
    )
    .unwrap()[0];
    let line = b.store.view_issue(&id).unwrap().done_means[0].id;
    set(
        &b,
        &id,
        Field::DoneMeans,
        json!([{ "id": line }]),
        json!([{ "id": line, "met": {} }]),
    )
    .unwrap();
    assert!(!b.store.history(Some(&id), None, 1).unwrap()[0].more_text);
    let asked = since(undo(&b, changed)).remove(0);
    let also = asked.also.unwrap_or_default();
    assert!(
        also.contains("tick") && also.contains("It opens."),
        "{also}"
    );
}

/// The words of the lines are the same with a proof and without one.
#[test]
fn a_proof_that_would_go_is_part_of_the_question() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mut new = new_issue("An issue");
    new.done_means = vec![
        "It works.".into(),
        "It is fast.".into(),
        "It opens.".into(),
        "It closes.".into(),
    ];
    let id = create(&b, new);
    let there = b.store.view_issue(&id).unwrap().done_means;
    let (first, second) = (there[0].id, there[1].id);
    let changed = event_of(&b, || {
        let from =
            json!([{ "id": first }, { "id": second }, {"id": there[2].id}, {"id": there[3].id}]);
        let to = json!([
            { "id": first, "text": "It works here." },
            { "id": second, "text": "It is quick." },
            { "id": there[2].id },
            { "text": "Another line." },
            { "id": there[3].id }
        ]);
        set(&b, &id, Field::DoneMeans, from, to).unwrap()
    });
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.brief(&a.ctx(), &id, None).unwrap();
    let prove = |line: u32, words: &str| {
        b.store
            .prove(&a.ctx(), &id, Some(line), words, None)
            .unwrap();
    };
    prove(1, "Saw it work.");
    let Err(CoreError::ChangedSince {
        changed: asked,
        shown,
    }) = undo(&b, changed)
    else {
        panic!("nobody was asked");
    };

    // The same proof at a different time is still the same question.
    b.clock.advance(1);
    prove(1, "Saw it work.");
    let Err(CoreError::ChangedSince { shown: again, .. }) = undo(&b, changed) else {
        panic!("no question");
    };
    assert_eq!(shown, again);

    // Even an edit beyond the part shown, at the same clock time, needs a fresh yes.
    let long = "a".repeat(320);
    prove(1, &format!("{long}b"));
    let Err(CoreError::ChangedSince {
        shown: first_mark, ..
    }) = undo(&b, changed)
    else {
        panic!("no question");
    };
    prove(1, &format!("{long}c"));
    let Err(CoreError::ChangedSince {
        shown: next_mark, ..
    }) = b.store.undo(&owner_ctx(), changed, Some(&first_mark))
    else {
        panic!("a different proof was lost");
    };
    assert_ne!(first_mark, next_mark);
    assert_ne!(shown, next_mark);
    // The owner reads this, and meanwhile the agent goes on.
    prove(2, "It took 2 ms.");
    let answer = b.store.undo(&owner_ctx(), changed, Some(&next_mark));
    assert!(
        matches!(answer, Err(CoreError::ChangedSince { .. })),
        "{answer:?}"
    );
    let lines = b.store.view_issue(&id).unwrap().done_means;
    assert_eq!(lines[1].proof.as_deref(), Some("It took 2 ms."));
    let Err(CoreError::ChangedSince {
        shown: final_mark, ..
    }) = answer
    else {
        panic!("no question about the second proof");
    };
    prove(3, "I opened it.");
    prove(5, "I closed it.");
    b.store
        .undo(&owner_ctx(), changed, Some(&final_mark))
        .unwrap();
    let lines = b.store.view_issue(&id).unwrap().done_means;
    assert_eq!(lines[0].text, "It works.");
    assert_eq!(lines[1].text, "It is fast.");
    assert_eq!(lines[2].proof.as_deref(), Some("I opened it."));
    assert_eq!(lines[3].proof.as_deref(), Some("I closed it."));
    assert!(
        asked[0]
            .also
            .as_deref()
            .unwrap_or_default()
            .contains("Saw it work."),
        "{asked:?}"
    );
}

#[test]
fn a_waiting_pass_did_not_change_the_lines() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    seed(&b, "seed", "UPDATE sessions SET external_id = 'one'");
    let mut new = new_issue("An issue");
    new.done_means = vec!["It works.".into()];
    let id = create(&b, new);
    let line = b.store.view_issue(&id).unwrap().done_means[0].id;
    let edit_line = |text| {
        let to = json!([{ "id": line, "text": text }]);
        set(&b, &id, Field::DoneMeans, json!([{ "id": line }]), to).unwrap()
    };
    let changed = event_of(&b, || edit_line("It is quick."));
    edit_line("It is fast.");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Did it.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "Looked.").unwrap();
    let asked = since(undo(&b, changed)).remove(0);
    assert_eq!(asked.by.as_deref(), Some("owner"));

    // Bringing the verdict back must bring back an unrelated edit in the same batch.
    let other = b.issue("Another");
    b.store.claim(&z.ctx(), &other, false, &[]).unwrap();
    b.store
        .edit(
            &z.ctx(),
            &[edit(issue(&other), Field::Priority, json!(0), json!(1))],
        )
        .unwrap();
    let comments = || b.store.view_issue(&id).unwrap().comments.len();
    let before = comments();
    let all = b
        .store
        .undo_since(&owner_ctx(), z.id, 0, None, None)
        .unwrap();
    let back = b
        .store
        .undo_since(&owner_ctx(), z.id, 0, None, Some((&all.shown, &[])))
        .unwrap();
    assert_eq!(row(&b, &other).priority, 0);
    assert_eq!(comments() + 1, before, "{all:?}");
    let undone = undo(&b, back.events[0]).unwrap();
    assert_eq!(row(&b, &other).priority, 1);
    assert_eq!(comments(), before);
    undo(&b, undone.events[0]).unwrap();
    assert_eq!(row(&b, &other).priority, 0);
    assert_eq!(comments() + 1, before);
}

#[test]
fn taking_back_one_agents_changes_checks_the_preview_and_is_one_undo() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let other = b.agent("agent-b", "one");
    let account = b.store.accounts().unwrap()[0].which();
    b.store
        .move_crew(&owner_ctx(), &[a.id, other.id], account)
        .unwrap();
    let first = b.issue("First");
    let second = b.issue("Second");
    let third = b.issue("Third");
    let since = b.store.now();
    let change = |ctx: Ctx, id: &str, from: i64, to: i64| {
        b.store
            .edit(
                &ctx,
                &[edit(issue(id), Field::Priority, json!(from), json!(to))],
            )
            .unwrap()[0]
    };
    for id in [&first, &second] {
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
        change(a.ctx(), id, 0, 1);
    }
    b.store.claim(&other.ctx(), &third, false, &[]).unwrap();
    change(other.ctx(), &third, 0, 4);
    let latest = change(a.ctx(), &first, 1, 2);
    let preview = || {
        b.store
            .undo_since(&owner_ctx(), a.id, since, None, None)
            .unwrap()
    };
    let old = preview();
    assert_eq!(old.back[0].event, latest);
    assert_eq!(old.back.len(), 3, "{old:#?}");
    assert!(!old.cant.is_empty());
    change(owner_ctx(), &second, 1, 3);
    let apply = |shown: &str, also: &[i64]| {
        b.store
            .undo_since(&owner_ctx(), a.id, since, None, Some((shown, also)))
            .unwrap()
    };
    let current = apply(&old.shown, &[]);
    assert!(current.events.is_empty());
    assert_eq!(current.moved_on.len(), 1);
    assert_eq!(row(&b, &first).priority, 2);
    let done = apply(&current.shown, &[]);
    assert_eq!(done.back, current.back);
    assert_eq!(row(&b, &first).priority, 0);
    assert_eq!(row(&b, &second).priority, 3);
    assert_eq!(row(&b, &third).priority, 4);
    undo(&b, done.events[0]).unwrap();
    assert_eq!(row(&b, &first).priority, 2);
    let again = preview();
    let both = apply(
        &again.shown,
        &[again
            .moved_on
            .iter()
            .find(|one| one.issue.as_ref() == Some(&second))
            .unwrap()
            .event],
    );
    assert_eq!(row(&b, &second).priority, 0);
    undo(&b, both.events[0]).unwrap();
    assert_eq!(row(&b, &first).priority, 2);
    assert_eq!(row(&b, &second).priority, 3);

    // Choosing the intermediate value is still a later edit by the owner.
    change(owner_ctx(), &first, 2, 1);
    let keep = preview();
    assert!(keep.back.is_empty(), "{keep:#?}");
    change(owner_ctx(), &first, 1, 4);
    let all = preview();
    let selected: Vec<_> = all.moved_on.iter().map(|one| one.event).collect();
    let taken = apply(&all.shown, &selected);
    assert_eq!(row(&b, &first).priority, 0);
    undo(&b, taken.events[0]).unwrap();
    assert_eq!(row(&b, &first).priority, 4);

    let fourth = b.issue("Fourth");
    b.store.claim(&a.ctx(), &fourth, false, &[]).unwrap();
    let priority = change(a.ctx(), &fourth, 0, 1);
    undo(&b, change(a.ctx(), &fourth, 1, 2)).unwrap();
    let label = |ctx: Ctx, diff| {
        b.store
            .edit(
                &ctx,
                &[edit(issue(&fourth), Field::Labels, json!(null), diff)],
            )
            .unwrap()[0]
    };
    let added = label(a.ctx(), add(json!(["bug"])));
    label(a.ctx(), common::edits::remove(json!(["bug"])));
    label(owner_ctx(), add(json!(["bug"])));
    let again = preview();
    let offered = |id| again.moved_on.iter().any(|one| one.event == id);
    assert_eq!((offered(priority), offered(added)), (true, true));
    let back = apply(&again.shown, &[priority, added]);
    assert_eq!(row(&b, &fourth).priority, 0);
    assert!(row(&b, &fourth).labels.is_empty());
    undo(&b, back.events[0]).unwrap();
    assert_eq!(row(&b, &fourth).priority, 1);
    assert_eq!(row(&b, &fourth).labels.len(), 1);

    // The second choice reveals another value the owner picked in between.
    let fifth = b.issue("Fifth");
    b.store.claim(&a.ctx(), &fifth, false, &[]).unwrap();
    let older = change(a.ctx(), &fifth, 0, 1);
    change(owner_ctx(), &fifth, 1, 2);
    // It corrects its own comment. Both go together, and come back together.
    let said = b.store.comment(&a.ctx(), &fifth, "Check this.").unwrap();
    let correct = edit(
        What::Comment(said),
        Field::Body,
        json!("Check this."),
        json!("Check that."),
    );
    b.store.edit(&a.ctx(), &[correct]).unwrap();
    let newer = change(a.ctx(), &fifth, 2, 3);
    change(owner_ctx(), &fifth, 3, 4);
    let choices = [older, newer];
    let revised = apply(&preview().shown, &choices);
    assert!(revised.events.is_empty());
    assert_eq!(row(&b, &fifth).priority, 4);
    let taken = apply(&revised.shown, &choices);
    assert_eq!(row(&b, &fifth).priority, 0);
    assert!(b.store.view_issue(&fifth).unwrap().comments.is_empty());
    undo(&b, taken.events[0]).unwrap();
    let comments = b.store.view_issue(&fifth).unwrap().comments;
    assert_eq!(comments.len(), 1);
    assert_eq!(comments[0].body, "Check that.");
    assert_eq!(row(&b, &fifth).priority, 4);
}

#[test]
fn the_sidebar_changes_as_one_and_only_for_the_owner() {
    use nonlinear_wire::{FavoriteItem, SetFavorites, SidebarLayout};
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let first = b.store.favorites().unwrap();
    let change = SetFavorites {
        from: vec![],
        to: vec![FavoriteItem {
            id: 1,
            name: "Daily".into(),
            href: None,
            folder: None,
            position: 1,
        }],
        layout: Some((
            SidebarLayout::default(),
            SidebarLayout {
                hidden: vec!["/inbox".into()],
                ..Default::default()
            },
        )),
    };
    assert!(matches!(
        b.store.set_favorites(&agent.ctx(), change.clone()),
        Err(CoreError::Forbidden(_))
    ));
    let mut invalid = change.clone();
    invalid
        .layout
        .as_mut()
        .unwrap()
        .1
        .hidden
        .push("/waiting".into());
    assert!(b.store.set_favorites(&owner_ctx(), invalid).is_err());
    assert_eq!(b.store.favorites().unwrap(), first);
    let event = b.store.set_favorites(&owner_ctx(), change.clone()).unwrap()[0];
    let now = b.store.favorites().unwrap();
    assert_eq!(now.pins, change.to);
    assert_eq!(now.layout.hidden, ["/inbox"]);
    // A second window has the same pins, but hasn't heard of the hidden place.
    let stale = SetFavorites {
        from: now.pins.clone(),
        to: vec![],
        layout: Some((SidebarLayout::default(), SidebarLayout::default())),
    };
    assert!(b.store.set_favorites(&owner_ctx(), stale).is_err());
    assert_eq!(b.store.favorites().unwrap(), now);
    let back = undo(&b, event).unwrap();
    assert_eq!(b.store.favorites().unwrap(), first);
    undo(&b, back.events[0]).unwrap();
    assert_eq!(b.store.favorites().unwrap(), now);

    let backup = b.store.back_up().unwrap();
    let elsewhere = tempfile::tempdir().unwrap();
    let copy = elsewhere.path().join("restored");
    nonlinear_core::restore_into(&backup.dir, &copy).unwrap();
    let home = nonlinear_core::Home::open(&copy).unwrap();
    let restored = nonlinear_core::Store::open(home, b.clock.clone()).unwrap();
    restored.start_worked().unwrap();
    restored.after_going_back().unwrap();
    assert_eq!(restored.favorites().unwrap(), now);
}

#[test]
fn sidebar_pin_only_changes_and_old_undo_keep_the_current_layout() {
    use nonlinear_wire::{FavoriteItem, SetFavorites, SidebarLayout};
    let b = Bench::quick();
    let pins = SetFavorites {
        from: vec![],
        to: vec![FavoriteItem {
            id: 1,
            name: String::new(),
            href: Some("/inbox".into()),
            folder: None,
            position: 1,
        }],
        layout: None,
    };
    let event = b.store.set_favorites(&owner_ctx(), pins.clone()).unwrap()[0];
    let layout = SidebarLayout {
        hidden: vec!["/search".into()],
        ..Default::default()
    };
    b.store
        .set_favorites(
            &owner_ctx(),
            SetFavorites {
                from: pins.to.clone(),
                to: pins.to.clone(),
                layout: Some((SidebarLayout::default(), layout.clone())),
            },
        )
        .unwrap();
    undo(&b, event).unwrap();
    assert!(b.store.favorites().unwrap().pins.is_empty());
    b.store.set_favorites(&owner_ctx(), pins.clone()).unwrap();
    assert!(b.store.set_favorites(&owner_ctx(), pins).is_err());
    assert_eq!(b.store.favorites().unwrap().layout, layout);
}

#[test]
fn sidebar_hidden_and_ordered_addresses_follow_an_issue_and_its_room() {
    use nonlinear_wire::{FavoriteItem, SetFavorites, SidebarLayout};
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let id = create(&b, new_issue("A move"));
    let addresses = |id: &str| {
        vec![
            format!("/issue/{id}?page=1"),
            format!("/rooms?room={id}&tab=2"),
        ]
    };
    let pins = vec![FavoriteItem {
        id: 1,
        name: String::new(),
        href: Some(addresses(&id)[1].clone()),
        folder: None,
        position: 1,
    }];
    let layout = SidebarLayout {
        hidden: addresses(&id),
        places: addresses(&id),
        ..Default::default()
    };
    let event = b
        .store
        .set_favorites(
            &owner_ctx(),
            SetFavorites {
                from: vec![],
                to: pins.clone(),
                layout: Some((SidebarLayout::default(), layout.clone())),
            },
        )
        .unwrap()[0];
    let ids = [id.clone()];
    b.store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    let now = b.store.view_issue(&id).unwrap().id;
    let saved = b.store.favorites().unwrap();
    assert_eq!(saved.layout.hidden, addresses(&now));
    assert_eq!(saved.layout.places, addresses(&now));
    let mut next = layout.clone();
    next.hidden.push(addresses(&now)[0].clone());
    next.places.reverse();
    let moved = b
        .store
        .set_favorites(
            &owner_ctx(),
            SetFavorites {
                from: pins.clone(),
                to: pins,
                layout: Some((layout, next)),
            },
        )
        .unwrap()[0];
    assert_eq!(b.store.favorites().unwrap().layout.hidden, addresses(&now));
    undo(&b, moved).unwrap();
    assert_eq!(b.store.favorites().unwrap(), saved);
    undo(&b, event).unwrap();
    assert_eq!(
        b.store.favorites().unwrap().layout,
        SidebarLayout::default()
    );
}

#[test]
fn sidebar_history_distinguishes_a_reorder_from_hiding_a_place() {
    use nonlinear_wire::{SetFavorites, SidebarLayout};
    let b = Bench::quick();
    let hidden = SidebarLayout {
        hidden: vec!["/inbox".into()],
        ..Default::default()
    };
    let ordered = SidebarLayout {
        places: vec!["/search".into(), "/waiting".into()],
        ..hidden.clone()
    };
    for layout in [
        (SidebarLayout::default(), hidden.clone()),
        (hidden, ordered),
    ] {
        b.store
            .set_favorites(
                &owner_ctx(),
                SetFavorites {
                    from: vec![],
                    to: vec![],
                    layout: Some(layout),
                },
            )
            .unwrap();
    }
    let lines = b.store.history(None, None, 2).unwrap();
    assert_eq!(lines[1].after.as_deref(), Some("1 hidden place"));
    assert_eq!(lines[0].before, None);
    assert_eq!(
        lines[0].after.as_deref(),
        Some("Changed the order of places")
    );
}

#[test]
fn sidebar_stored_preferences_keep_unfamiliar_fields_and_default_missing_ones() {
    use nonlinear_wire::SetFavorites;
    let b = Bench::quick();
    let c = rusqlite::Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    c.execute(
        "INSERT INTO settings(key,value) VALUES('sidebar.owner',?1)",
        [r#"{"hidden":["/inbox"],"future":["kept"]}"#],
    )
    .unwrap();
    let layout = b.store.favorites().unwrap().layout;
    assert_eq!(layout.hidden, ["/inbox"]);
    let mut next = layout.clone();
    next.hidden.clear();
    b.store
        .set_favorites(
            &owner_ctx(),
            SetFavorites {
                from: vec![],
                to: vec![],
                layout: Some((layout, next)),
            },
        )
        .unwrap();
    let text: String = c
        .query_row(
            "SELECT value FROM settings WHERE key='sidebar.owner'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&text).unwrap()["future"],
        json!(["kept"])
    );
}

#[test]
fn a_notes_previous_state_survives_a_restart_but_a_later_reply_stays() {
    use nonlinear_wire::{NoteState, NotesOf};
    let mut b = Bench::quick();
    let issue = b.issue("Check this");
    let (canvas, note) = common::bin::annotated(&b, &issue);
    let agent = b.agent("agent-a", "one");
    b.store
        .answer_note(&agent.ctx(), note, "Changed it.", true, None)
        .unwrap();
    let resolve = event_of(&b, || {
        b.store.settle_note(&owner_ctx(), note, true).unwrap()
    });
    b = common::bin::restart(b);
    let state = || {
        b.store
            .notes(Actor::Owner, NotesOf::Canvas(canvas))
            .unwrap()[0]
            .state
    };
    let back = undo(&b, resolve).unwrap();
    assert_eq!(state(), NoteState::Did);
    undo(&b, back.events[0]).unwrap();
    assert_eq!(state(), NoteState::Settled);
    // The first line of the history still takes it back after a redo.
    let back = undo(&b, resolve).unwrap();
    assert_eq!(state(), NoteState::Did);
    undo(&b, back.events[0]).unwrap();
    let reopen = event_of(&b, || {
        b.store.settle_note(&owner_ctx(), note, false).unwrap()
    });
    let back = undo(&b, reopen).unwrap();
    assert_eq!(state(), NoteState::Settled);
    let reopened = undo(&b, back.events[0]).unwrap();
    b.store
        .answer_note(&owner_ctx(), note, "Another thought.", false, None)
        .unwrap();
    assert!(undo(&b, reopened.events[0]).is_err());
    assert_eq!(state(), NoteState::Open);
}
