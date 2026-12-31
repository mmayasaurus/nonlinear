//! Who had an issue when its card was drawn. A move by hand that ends a claim says so, and a
//! claim that began since then never ends by it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::edits::{agent_in, change, changed, events_after, kinds, row, set, status};
use common::newest_event;
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{CoreError, Edit, Field, Had, Outcome, What};
use serde_json::{Value, json};

fn claim(b: &Bench, agent: &Agent, id: &str) {
    b.store.claim(&agent.ctx(), id, false, &[]).unwrap();
}

/// Who has an issue, as its card says it.
fn shown(b: &Bench, id: &str) -> Option<Had> {
    let claim = row(b, id).claim?;
    Some(Had {
        crew: claim.crew,
        since: claim.since,
    })
}

fn holder(b: &Bench, id: &str) -> Option<String> {
    row(b, id).claim.map(|claim| claim.crew)
}

/// A drag to a status of this kind, by somebody whose card said `had`.
fn drag(b: &Bench, id: &str, kind: &str, had: Option<&Had>) -> Result<Vec<i64>, CoreError> {
    let (from, to) = (row(b, id).status, status(b, "TST", kind));
    b.store.place(&owner_ctx(), id, from, to, None, had)
}

/// The same as an edit of the status.
fn to_status(b: &Bench, id: &str, kind: &str, had: &Value) -> Edit {
    let (from, to) = (row(b, id).status, status(b, "TST", kind));
    let from = json!({ "status": from, "had": had });
    Edit {
        what: What::Issue(id.into()),
        changes: vec![change(Field::Status, from, json!(to))],
    }
}

/// What a refusal says is there: the status, and who has the issue.
fn has_it<T: std::fmt::Debug>(b: &Bench, id: &str, refused: Result<T, CoreError>) -> Value {
    let (what, field, now) = changed(refused);
    assert_eq!((what.as_str(), field), (id, Field::Status));
    assert_eq!(now["status"], json!(row(b, id).status), "{now}");
    now["had"].clone()
}

/// The three ways in which the owner moves an issue by hand from where they see who has it.
const WAYS: [&str; 3] = ["drag", "edit", "done"];

fn move_it(b: &Bench, way: &str, id: &str, kind: &str, had: Option<&Had>) -> Result<(), CoreError> {
    match way {
        "drag" => drag(b, id, kind, had).map(drop),
        "edit" => {
            let edit = to_status(b, id, kind, &json!(had));
            b.store.edit(&owner_ctx(), &[edit]).map(drop)
        }
        _ => {
            assert_eq!(kind, "done");
            let done = b.store.mark_done(&owner_ctx(), id, "", had);
            done.map(|outcome| assert_eq!(outcome, Outcome::Done))
        }
    }
}

#[test]
fn a_claim_that_began_after_the_card_was_drawn_doesnt_end_without_a_question() {
    for way in WAYS {
        let b = Bench::quick();
        let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
        // The card shows nobody. Then somebody takes the issue.
        let had = shown(&b, &id);
        assert_eq!(had, None);
        claim(&b, &a, &id);
        let at = newest_event(&b);
        let refused = move_it(&b, way, &id, "done", had.as_ref());
        if way != "done" {
            assert!(
                matches!(
                    &refused,
                    Err(CoreError::Changed { asked: Some(What::Issue(asked)), .. }) if asked == &id
                ),
                "{way}"
            );
        }
        let words = refused.as_ref().unwrap_err().to_string();
        assert_eq!(
            words,
            "agent-a now holds the claim on TST-1. This change would end that claim. Nothing was \
             saved. Check \
             who holds the claim before deciding.",
            "{way}"
        );
        let now = has_it(&b, &id, refused);
        assert_eq!(now, json!(shown(&b, &id)), "{way}");
        assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"), "{way}");
        assert_eq!(events_after(&b, at).len(), 0, "{way}");
        // Whoever has seen that says it again with who has it, and then it ends.
        let had: Had = serde_json::from_value(now).unwrap();
        move_it(&b, way, &id, "done", Some(&had)).unwrap();
        assert_eq!(holder(&b, &id), None, "{way}");
        assert_eq!(row(&b, &id).status_kind, "done", "{way}");
        assert_eq!(
            kinds(&events_after(&b, at)),
            ["claim.end", "issue.status"],
            "{way}"
        );
    }
}

#[test]
fn somebody_else_than_the_card_showed_keeps_the_issue() {
    for way in WAYS {
        let b = Bench::quick();
        let id = b.issue("An issue");
        let (a, other) = (b.agent("agent-a", "one"), b.agent("agent-b", "one"));
        claim(&b, &a, &id);
        let had = shown(&b, &id);
        assert_eq!(had.as_ref().unwrap().crew, "agent-a");
        b.store.unclaim(&a.ctx(), &id, None).unwrap();
        claim(&b, &other, &id);
        let refused = move_it(&b, way, &id, "done", had.as_ref());
        assert_eq!(has_it(&b, &id, refused)["crew"], "agent-b", "{way}");
        assert_eq!(holder(&b, &id).as_deref(), Some("agent-b"), "{way}");
    }
}

/// The card shows a name, and that says nothing about which claim it is.
#[test]
fn the_same_agent_with_a_later_claim_keeps_the_issue_too() {
    for way in WAYS {
        let b = Bench::quick();
        let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
        claim(&b, &a, &id);
        let had = shown(&b, &id).unwrap();
        b.store.unclaim(&a.ctx(), &id, None).unwrap();
        b.pass(60_000);
        claim(&b, &a, &id);
        let later = shown(&b, &id).unwrap();
        assert!(later.since > had.since && later.crew == had.crew);
        let refused = move_it(&b, way, &id, "done", Some(&had));
        assert_eq!(has_it(&b, &id, refused), json!(later), "{way}");
        assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"), "{way}");
        move_it(&b, way, &id, "done", Some(&later)).unwrap();
        assert_eq!(holder(&b, &id), None, "{way}");
    }
}

/// Each status that ends a claim asks, and none of those that leave it alone.
#[test]
fn only_a_move_that_ends_the_claim_needs_to_know_who_has_it() {
    for way in ["drag", "edit"] {
        for (kind, ends) in [
            ("done", true),
            ("canceled", true),
            ("duplicate", true),
            ("todo", true),
            ("backlog", true),
            ("triage", true),
            ("needs_check", true),
            ("review", false),
        ] {
            let b = Bench::quick();
            common::seed(&b, "seed", "UPDATE statuses SET hidden = 0");
            let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
            claim(&b, &a, &id);
            let moved = move_it(&b, way, &id, kind, None);
            assert_eq!(moved.is_err(), ends, "{way} {kind}");
            let still = holder(&b, &id);
            assert_eq!(still.as_deref(), Some("agent-a"), "{way} {kind}");
            if ends {
                assert_eq!(has_it(&b, &id, moved)["crew"], "agent-a");
                move_it(&b, way, &id, kind, shown(&b, &id).as_ref()).unwrap();
                assert_eq!(holder(&b, &id), None, "{way} {kind}");
            }
            assert_eq!(row(&b, &id).status_kind, kind, "{way} {kind}");
        }
    }
}

/// Whoever saw somebody on the card and finds nobody takes nothing from anybody.
#[test]
fn a_claim_that_is_over_by_now_stands_in_nobodys_way() {
    for way in WAYS {
        let b = Bench::quick();
        let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
        claim(&b, &a, &id);
        let had = shown(&b, &id);
        b.store.unclaim(&a.ctx(), &id, None).unwrap();
        move_it(&b, way, &id, "done", had.as_ref()).unwrap();
        assert_eq!(row(&b, &id).status_kind, "done", "{way}");
    }
}

/// Whoever checks an issue has it too, and the card says so.
#[test]
fn the_claim_of_whoever_checks_it_counts_as_well() {
    for way in ["drag", "edit"] {
        let b = Bench::quick();
        let id = b.issue("An issue");
        let (a, checker) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
        claim(&b, &a, &id);
        b.store.done(&a.ctx(), &id, "It works.").unwrap();
        let had = shown(&b, &id);
        assert_eq!(had, None);
        claim(&b, &checker, &id);
        let refused = move_it(&b, way, &id, "todo", had.as_ref());
        assert_eq!(has_it(&b, &id, refused)["crew"], "agent-b", "{way}");
        assert_eq!(row(&b, &id).status_kind, "needs_check", "{way}");
        move_it(&b, way, &id, "todo", shown(&b, &id).as_ref()).unwrap();
        assert_eq!(
            (holder(&b, &id), row(&b, &id).status_kind.as_str()),
            (None, "todo")
        );
    }
}

/// Several cards go at once, by the bar or by a key. One claim that nobody saw holds all of
/// them, so that nobody has to work out which ones went.
#[test]
fn of_several_cards_at_once_one_that_somebody_took_since_holds_all_of_them() {
    let b = Bench::quick();
    let ids = [b.issue("One"), b.issue("Two"), b.issue("Three")];
    let (a, other) = (b.agent("agent-a", "one"), b.agent("agent-b", "one"));
    claim(&b, &a, &ids[0]);
    let had = ids.clone().map(|id| json!(shown(&b, &id)));
    assert_eq!(had[0]["crew"], "agent-a");
    claim(&b, &other, &ids[2]);
    let edits = |had: &[Value; 3]| -> Vec<Edit> {
        let each = ids.iter().zip(had);
        each.map(|(id, had)| to_status(&b, id, "done", had))
            .collect()
    };
    let at = newest_event(&b);
    let refused = b.store.edit(&owner_ctx(), &edits(&had));
    assert_eq!(has_it(&b, &ids[2], refused)["crew"], "agent-b");
    assert_eq!(events_after(&b, at).len(), 0);
    let kinds_now = || ids.clone().map(|id| row(&b, &id).status_kind);
    assert_eq!(kinds_now(), ["progress", "todo", "progress"]);
    // With that one as it is now, all three go, and both claims end.
    let had = ids.clone().map(|id| json!(shown(&b, &id)));
    b.store.edit(&owner_ctx(), &edits(&had)).unwrap();
    assert_eq!(kinds_now(), ["done", "done", "done"]);
    assert_eq!(ids.clone().map(|id| holder(&b, &id)), [None, None, None]);
}

/// Without a word on who had it, the card showed nobody.
#[test]
fn a_status_that_says_nothing_about_who_had_it_means_nobody() {
    let b = Bench::quick();
    let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
    // Claiming an issue in review leaves its status alone.
    b.store.set_status(&owner_ctx(), &id, "review").unwrap();
    let (from, done) = (row(&b, &id).status, status(&b, "TST", "done"));
    claim(&b, &a, &id);
    assert_eq!(row(&b, &id).status, from);
    for from in [json!(from), json!({ "status": from, "had": null })] {
        let refused = set(&b, &id, Field::Status, from, json!(done));
        assert_eq!(has_it(&b, &id, refused)["crew"], "agent-a");
    }
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"));
}

#[test]
fn who_had_it_is_said_in_one_form_only() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let (from, done) = (row(&b, &id).status, status(&b, "TST", "done"));
    let edit = |from: Value, to: Value| {
        let edit = Edit {
            what: What::Issue(id.clone()),
            changes: vec![change(Field::Status, from, to)],
        };
        b.store.edit(&owner_ctx(), &[edit])
    };
    let wrong = "The status has to be the number of a status.";
    for from in [
        json!({ "status": from, "had": "agent-a" }),
        json!({ "status": from, "had": { "crew": "agent-a" } }),
        json!({ "status": from, "had": { "crew": "agent-a", "since": 1, "more": 2 } }),
        json!({ "status": 0, "had": null }),
        json!({ "had": null }),
    ] {
        assert_eq!(edit(from, json!(done)).unwrap_err().to_string(), wrong);
    }
    // It is what somebody saw, so only `from` has it.
    let to = json!({ "status": done, "had": null });
    assert_eq!(edit(json!(from), to).unwrap_err().to_string(), wrong);
    assert_eq!(row(&b, &id).status, from);
}

#[test]
fn an_agent_marks_nothing_as_done_from_a_card() {
    let b = Bench::quick();
    let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
    claim(&b, &a, &id);
    let had = shown(&b, &id);
    let refused = b.store.mark_done(&a.ctx(), &id, "", had.as_ref());
    assert!(
        matches!(refused, Err(CoreError::Forbidden(_))),
        "{refused:?}"
    );
    let to = status(&b, "TST", "done");
    let from = row(&b, &id).status;
    let refused = b.store.place(&a.ctx(), &id, from, to, None, had.as_ref());
    assert!(
        matches!(refused, Err(CoreError::Forbidden(_))),
        "{refused:?}"
    );
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"));
}

/// Sent twice, the answer is the first one, also if somebody has the issue by then.
#[test]
fn the_same_request_once_more_gets_its_first_answer() {
    let b = Bench::quick();
    let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
    let (from, done) = (row(&b, &id).status, status(&b, "TST", "done"));
    let ctx = owner_ctx();
    let first = b.store.place(&ctx, &id, from, done, None, None).unwrap();
    assert_eq!(first.len(), 1);
    let todo = status(&b, "TST", "todo");
    b.store
        .place(&owner_ctx(), &id, done, todo, None, None)
        .unwrap();
    claim(&b, &a, &id);
    let again = b.store.place(&ctx, &id, from, done, None, None).unwrap();
    assert_eq!(again, first);
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-a"));
}

// ---- The other two calls of the owner that end a claim ----

/// Ending a claim by hand, or giving the issue to somebody else, ends the claim that the
/// owner was shown and no other.
#[test]
fn only_the_claim_that_was_shown_is_ended_or_given_away() {
    // Whether somebody else has it by now, or the same agent again.
    for (give, same_agent) in [(false, false), (false, true), (true, false), (true, true)] {
        let b = Bench::quick();
        let [a, z, c] = ["agent-a", "agent-z", "agent-c"].map(|name| b.agent(name, "one"));
        let id = b.issue("One");
        claim(&b, &a, &id);
        let seen = shown(&b, &id);
        b.store.unclaim(&a.ctx(), &id, None).unwrap();
        b.clock.advance(1000);
        let has_now = if same_agent { &a } else { &z };
        claim(&b, has_now, &id);
        let now = shown(&b, &id);
        assert_ne!(now, seen);
        let to = give.then_some(c.id);
        let at = newest_event(&b);
        for had in [seen.as_ref(), None] {
            let refused = b.store.end_claim(&owner_ctx(), &id, to, had);
            assert_eq!(
                refused.as_ref().unwrap_err().to_string(),
                format!(
                    "{} now holds the claim on TST-1. This change would end that claim. Nothing \
                     was saved. \
                     Check who holds the claim before deciding.",
                    now.as_ref().unwrap().crew
                )
            );
            assert_eq!(has_it(&b, &id, refused), json!(now), "{give} {same_agent}");
            assert_eq!((shown(&b, &id), newest_event(&b)), (now.clone(), at));
        }
        // With who has it now, as the refusal said, it is done.
        b.store
            .end_claim(&owner_ctx(), &id, to, now.as_ref())
            .unwrap();
        assert_eq!(holder(&b, &id).as_deref(), give.then_some("agent-c"));
    }
}

/// Where no claim ends, nobody has to say who had the issue.
#[test]
fn giving_an_issue_that_nobody_has_ends_nothing() {
    let b = Bench::quick();
    let [a, c] = ["agent-a", "agent-c"].map(|name| b.agent(name, "one"));
    let id = b.issue("One");
    claim(&b, &a, &id);
    let seen = shown(&b, &id);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    // The card still showed agent-a, and that claim is over by itself.
    b.store
        .end_claim(&owner_ctx(), &id, Some(c.id), seen.as_ref())
        .unwrap();
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-c"));
    // Giving it to whoever has it changes nothing either.
    let at = newest_event(&b);
    b.store
        .end_claim(&owner_ctx(), &id, Some(c.id), None)
        .unwrap();
    assert_eq!(newest_event(&b), at);
}

/// A move to another team ends the claim of whoever may not work there. Of several issues at
/// once, one that somebody took since holds all of them.
#[test]
fn a_move_to_another_team_ends_only_claims_that_were_shown() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let here = |name: &str| agent_in(&b, name, &["TST"]);
    let (a, z) = (here("agent-a"), here("agent-z"));
    let everywhere = agent_in(&b, "agent-e", &["TST", "OTH"]);
    let ids = ["One", "Two", "Three"].map(|title| b.issue(title));
    claim(&b, &a, &ids[0]);
    claim(&b, &everywhere, &ids[2]);
    // This is what the window shows: agent-a has the first, nobody the second.
    let seen = b.shown_all(&ids[..2]);
    assert_eq!(seen.len(), 1);
    claim(&b, &z, &ids[1]);
    let at = newest_event(&b);
    let refused = b.store.move_to_team(&owner_ctx(), &ids, "OTH", &seen);
    assert_eq!(has_it(&b, &ids[1], refused), json!(shown(&b, &ids[1])));
    assert_eq!(newest_event(&b), at);
    assert_eq!(row(&b, &ids[0]).team, "TST");
    // With both, all three go. Whoever may work there too keeps the issue, and nobody had to
    // say so.
    let seen = b.shown_all(&ids[..2]);
    let moved = b.store.move_to_team(&owner_ctx(), &ids, "OTH", &seen);
    assert_eq!(moved.unwrap().issues.len(), 3);
    let holders = ["OTH-1", "OTH-2", "OTH-3"].map(|id| holder(&b, id));
    assert_eq!(holders, [None, None, Some("agent-e".into())]);
    // Without a word about who had it, a move ends no claim either.
    let only_there = agent_in(&b, "agent-o", &["OTH"]);
    let last = b.issue("Four");
    let there = b.store.move_to_team(&owner_ctx(), &[last], "OTH", &seen);
    assert_eq!(there.unwrap().issues[0].to, "OTH-4");
    claim(&b, &only_there, "OTH-4");
    let back = ["TST-4".to_owned()];
    let nobody = Default::default();
    let refused = b.store.move_to_team(&owner_ctx(), &back, "TST", &nobody);
    assert!(matches!(
        &refused,
        Err(CoreError::Changed { asked: Some(What::Issue(id)), .. }) if id == "TST-4"
    ));
    assert_eq!(has_it(&b, "OTH-4", refused), json!(shown(&b, "OTH-4")));
}

/// The call that changes one issue together with what it waits for is an edit like any other:
/// a status by hand needs who had the issue.
#[test]
fn an_edit_of_one_issue_with_its_ties_asks_who_had_it_too() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "one"));
    let (id, other) = (b.issue("One"), b.issue("Another one"));
    claim(&b, &a, &id);
    let seen = shown(&b, &id);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    b.clock.advance(1000);
    claim(&b, &z, &id);
    let waits_for = [other.clone()];
    let to_done = |had: &Value| {
        let edit = to_status(&b, &id, "done", had);
        b.store.edit_issue(
            &owner_ctx(),
            &id,
            &edit.changes,
            [(&waits_for, &[]), (&[], &[]), (&[], &[])],
            false,
        )
    };
    let at = newest_event(&b);
    for had in [json!(seen), json!(null)] {
        let now = has_it(&b, &id, to_done(&had));
        assert_eq!(now, json!(shown(&b, &id)));
    }
    // Nothing of it happened, the tie neither.
    assert_eq!(newest_event(&b), at);
    assert_eq!(holder(&b, &id).as_deref(), Some("agent-z"));
    let events = to_done(&json!(shown(&b, &id))).unwrap();
    assert_eq!(
        (row(&b, &id).status_kind.as_str(), holder(&b, &id)),
        ("done", None)
    );
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_ne!(row(&b, &id).status_kind, "done");
    assert!(b.store.view_issue(&id).unwrap().blocked_by.is_empty());
}
