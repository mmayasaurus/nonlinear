//! Handoffs, proof, checks, done and stuck: when work really counts as done.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::edits::set;
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    Actor, Change, CoreError, Ctx, Edit, Field, Handoff, IssueView, NewAsk, NewCrew, NewHandoff,
    NewIssue, Outcome, ProofFile, QUIET, Report, SignOn, Spot, StandDownCode, Start, TrashKind,
    What,
};
use nonlinear_wire::Place;
use serde_json::{Value, json};

const MINUTE: i64 = 60_000;

fn view(b: &Bench, id: &str) -> IssueView {
    b.store.view_issue(id).unwrap()
}

fn status(b: &Bench, id: &str) -> String {
    view(b, id).status_kind
}

fn stood_down<T: std::fmt::Debug>(result: Result<T, CoreError>) -> (StandDownCode, String) {
    match result.unwrap_err() {
        CoreError::StandDown { code, message, .. } => (code, message),
        other => panic!("not a stand down: {other:?}"),
    }
}

fn own_work<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    let (code, message) = stood_down(result);
    assert_eq!(code, StandDownCode::CantCheckOwnWork, "{message}");
    message
}

fn invalid<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result.unwrap_err() {
        CoreError::Invalid(message) => message,
        other => panic!("not invalid: {other:?}"),
    }
}

fn forbidden<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result.unwrap_err() {
        CoreError::Forbidden(message) => message,
        other => panic!("not forbidden: {other:?}"),
    }
}

fn needs_check(level: &str) -> Outcome {
    Outcome::NeedsCheck {
        own_checks: false,
        level: level.into(),
    }
}

/// A change made the way a later task's call will make it.
fn seed(b: &Bench, sql: &str) {
    b.store
        .write(&owner_ctx(), "seed", &sql, |tx| {
            tx.conn.execute_batch(sql)?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
}

fn one<T: rusqlite::types::FromSql>(b: &Bench, sql: &str) -> T {
    b.store
        .read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?))
        .unwrap()
}

fn count(b: &Bench, sql: &'static str) -> i64 {
    one(b, &format!("SELECT count(*) FROM {sql}"))
}

/// How the latest claim ended.
fn last_reason(b: &Bench) -> Option<String> {
    one(b, "SELECT end_reason FROM claims ORDER BY id DESC LIMIT 1")
}

fn issue_of(b: &Bench, kind: &str, done_means: &[&str]) -> String {
    let new = NewIssue {
        team: Some("TST".into()),
        title: "An issue".into(),
        description: String::new(),
        kind: Some(kind.into()),
        area: None,
        priority: 0,
        project: None,
        parent: None,
        labels: Vec::new(),
        done_means: done_means.iter().map(|line| (*line).into()).collect(),
        touches: vec!["src".into()],
        outside: false,
        status: None,
        owners: Vec::new(),
        due_on: None,
        files: Vec::new(),
    };
    b.store.create_issue(&owner_ctx(), new, true).unwrap()
}

/// A bench with a feature, and two agents of two families on shift.
fn two() -> (Bench, String, Agent, Agent) {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let a = b.agent("agent-a", "family-x");
    let z = b.agent("agent-b", "family-y");
    (b, id, a, z)
}

/// `a` claims the issue and says it is done.
fn work(b: &Bench, id: &str, a: &Agent) -> Outcome {
    b.store.claim(&a.ctx(), id, false, &[]).unwrap();
    b.store.done(&a.ctx(), id, "Built it.").unwrap()
}

fn change_requirements(b: &Bench, id: &str, field: Field, from: Value, to: Value) {
    let edit = Edit {
        what: What::Issue(id.into()),
        changes: vec![Change { field, from, to }],
    };
    b.store.edit(&owner_ctx(), &[edit]).unwrap();
}

#[test]
fn a_check_waits_for_the_checker_to_read_what_changed() {
    let (b, _, a, z) = two();
    let id = issue_of(&b, "feature", &["It opens."]);
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.brief(&z.ctx(), &id, None).unwrap();
    let line = view(&b, &id).done_means[0].id;
    change_requirements(
        &b,
        &id,
        Field::DoneMeans,
        json!([{"id": line}]),
        json!([{"id": line}, {"text": "It closes."}]),
    );
    // Another reader, and a look at another part, say nothing about these lines.
    b.store.brief(&a.ctx(), &id, None).unwrap();
    b.store.brief(&z.ctx(), &id, Some("how")).unwrap();
    let heard = common::listen_to_writing(&b);
    let verdict = b.store.check(&z.ctx(), &id, true, "It opens.");
    assert_eq!(view(&b, &id).done_means[1].met_at, None);
    assert_eq!(status(&b, &id), "needs_check");
    assert!(invalid(verdict).contains("brief"));
    let queries = heard.lock().unwrap().clone();
    let check = queries
        .iter()
        .find(|sql| sql.contains("'issue.description'") && sql.contains("'issue.done_means'"))
        .unwrap();
    let steps = common::plan(&b, check, Some(1)).join(" ");
    assert!(steps.contains("issue_id=? AND rowid>?"), "{steps}");
    b.store.brief(&z.ctx(), &id, None).unwrap();
    change_requirements(&b, &id, Field::Description, json!(""), json!("Both ways."));
    invalid(b.store.check(&z.ctx(), &id, true, "It closes."));
    b.store.brief(&z.ctx(), &id, None).unwrap();
    b.store.check(&z.ctx(), &id, true, "Both ways.").unwrap();
    assert_eq!(status(&b, &id), "done");
}

fn set_status(b: &Bench, id: &str, kind: &str) {
    b.store.set_status(&owner_ctx(), id, kind).unwrap();
}

fn notes(next: &str) -> NewHandoff {
    NewHandoff {
        tried: "tried this".into(),
        works: "this works".into(),
        next: next.into(),
        branch: Some("a-branch".into()),
    }
}

/// A first version for each of these seeded attachments, added by an agent.
fn seed_versions(b: &Bench, crew: i64, attachments: &[i64]) {
    for id in attachments {
        seed(
            b,
            &format!(
                "INSERT INTO attachment_versions(attachment_id, version, sha, size, author, at)
                 VALUES({id}, 1, 'x', 1, 'crew:{crew}', 0)"
            ),
        );
    }
}

/// The caller's own newest version of a file, as proof.
fn file(id: i64) -> Option<ProofFile> {
    Some(ProofFile { id, version: None })
}

// ---- The brief's fourteen ----

#[test]
fn done_on_a_feature_waits_for_a_check() {
    let (b, id, a, _) = two();
    assert_eq!(work(&b, &id, &a), needs_check("agent"));
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "needs_check");
    assert_eq!(v.claim, None);
    assert_eq!(v.handoffs, []);
    assert_eq!(last_reason(&b).as_deref(), Some("finished"));
    let comment = v.comments.last().unwrap();
    assert_eq!(
        (comment.kind.as_str(), comment.body.as_str()),
        ("resolution", "Built it.")
    );
}

#[test]
fn done_on_a_chore_is_done() {
    let (b, _, a, _) = two();
    for kind in ["chore", "docs"] {
        let id = issue_of(&b, kind, &[]);
        assert_eq!(work(&b, &id, &a), Outcome::Done);
        assert_eq!(status(&b, &id), "done");
    }
}

#[test]
fn an_agent_cannot_check_its_own_work() {
    let (b, id, a, _) = two();
    // A claim it let go long before still counts.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    set_status(&b, &id, "needs_check");
    own_work(b.store.claim(&a.ctx(), &id, false, &[]));
    // Also with nobody else there, so that the family rule isn't what refuses.
    let b = Bench::quick();
    let id = b.issue("An issue");
    let alone = b.agent("agent-a", "family-x");
    work(&b, &id, &alone);
    let message = own_work(b.store.claim(&alone.ctx(), &id, false, &[]));
    assert!(message.contains("You worked on"), "{message}");
}

#[test]
fn another_agent_can_claim_the_check_and_pass_it() {
    let (b, _, a, z) = two();
    let id = issue_of(&b, "feature", &["first", "second"]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .prove(&a.ctx(), &id, Some(1), "seen it", None)
        .unwrap();
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    let reply = b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(reply.kind, "check");
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "needs_check");
    assert_eq!(v.claim.unwrap().kind, "check");

    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "It works.").unwrap(),
        Outcome::Done
    );
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "done");
    assert_eq!(v.claim, None);
    assert_eq!(last_reason(&b).as_deref(), Some("finished"));
    assert_eq!(v.done_means[0].proof.as_deref(), Some("seen it"));
    assert_eq!(v.done_means[1].proof.as_deref(), Some("It works."));
    assert!(v.done_means.iter().all(|line| line.met_at.is_some()));
    let comment = v.comments.last().unwrap();
    assert_eq!(
        (comment.kind.as_str(), comment.body.as_str()),
        ("proof", "It works.")
    );
    assert_eq!(count(&b, "events WHERE kind = 'check.pass'"), 1);
}

#[test]
fn two_agents_cannot_check_the_same_issue() {
    let (b, id, a, z) = two();
    let third = b.agent("agent-c", "family-y");
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    let again = b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert!(again.already_yours);
    assert_eq!(again.kind, "check");
    let (code, _) = stood_down(b.store.claim(&third.ctx(), &id, false, &[]));
    assert_eq!(code, StandDownCode::Claimed);
}

#[test]
fn the_same_model_family_waits_if_another_is_on_shift() {
    let (b, id, a, _) = two();
    let same = b.agent("agent-c", "family-x");
    work(&b, &id, &a);
    let message = own_work(b.store.claim(&same.ctx(), &id, false, &[]));
    assert!(message.contains("family-y"), "{message}");
}

#[test]
fn an_agent_that_only_said_something_does_not_make_others_wait() {
    let (b, id, a, z) = two();
    let same = b.agent("agent-c", "family-x");
    let other = b.issue("Another");
    work(&b, &id, &a);
    // What others hold says nothing about it.
    let third = b.issue("A third one");
    b.store.claim(&a.ctx(), &third, false, &[]).unwrap();
    // It never signed on. Its claim shows that it is there.
    let z = b.unseen(&z);
    b.store.claim(&z.ctx(), &other, false, &[]).unwrap();
    own_work(b.store.claim(&same.ctx(), &id, false, &[]));
    b.store.unclaim(&z.ctx(), &other, None).unwrap();
    let z = b.unseen(&z);
    b.store.comment(&z.ctx(), &other, "Only this.").unwrap();
    let reply = b.store.claim(&same.ctx(), &id, false, &[]).unwrap();
    assert_eq!(reply.kind, "check");
}

#[test]
fn the_same_family_may_check_if_nobody_else_is_there() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let a = b.agent("agent-a", "family-x");
    let same = b.agent("agent-b", "family-x");
    work(&b, &id, &a);
    assert_eq!(
        b.store.claim(&same.ctx(), &id, false, &[]).unwrap().kind,
        "check"
    );
}

#[test]
fn a_failed_check_goes_back_to_todo_with_the_reason() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&a.ctx(), &id, notes("the rest")).unwrap();
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store
            .check(&z.ctx(), &id, false, "It falls over.")
            .unwrap(),
        Outcome::SentBack
    );
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "todo");
    assert_eq!(v.claim, None);
    assert_eq!(last_reason(&b).as_deref(), Some("checked"));
    let handoff = v.handoffs[0].clone();
    assert_eq!(handoff.next, "It falls over.");
    // It holds the verdict and nobody else's words. The worker's stay beside it.
    assert_eq!((handoff.tried.as_str(), handoff.works.as_str()), ("", ""));
    assert_eq!(handoff.branch, None);
    assert_eq!(v.handoffs[1].tried, "tried this");
    assert_eq!(v.handoffs[1].by, "agent-a");
    assert!(!handoff.automatic);
    assert_eq!(handoff.by, "agent-b");
    assert!(handoff.last_heard.is_some());
    let comment = v.comments.last().unwrap();
    assert_eq!(
        (comment.kind.as_str(), comment.body.as_str()),
        ("comment", "It falls over.")
    );
    assert_eq!(count(&b, "events WHERE kind = 'check.fail'"), 1);
}

#[test]
fn only_the_owner_finishes_owner_level_work() {
    let (b, id, a, z) = two();
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    assert_eq!(work(&b, &id, &a), needs_check("owner"));
    let message = forbidden(b.store.claim(&z.ctx(), &id, false, &[]));
    assert!(message.contains("owner"), "{message}");
    for pass in [true, false] {
        forbidden(b.store.check(&z.ctx(), &id, pass, "Looks right."));
    }
    assert_eq!(status(&b, &id), "needs_check");
    b.store.check(&owner_ctx(), &id, true, "I saw it.").unwrap();
    assert_eq!(status(&b, &id), "done");
}

#[test]
fn the_owner_can_always_mark_done() {
    let (b, id, a, z) = two();
    // Somebody has it.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert_eq!(b.store.done(&owner_ctx(), &id, " ").unwrap(), Outcome::Done);
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "done");
    assert_eq!(v.claim, None);
    assert!(v.comments.is_empty());
    // It needs a check, and somebody checks it.
    let other = b.issue("Another");
    work(&b, &other, &a);
    b.store.claim(&z.ctx(), &other, false, &[]).unwrap();
    b.store.done(&owner_ctx(), &other, "Good enough.").unwrap();
    let v = view(&b, &other);
    assert_eq!(v.status_kind, "done");
    assert_eq!(v.claim, None);
    assert_eq!(v.comments.last().unwrap().kind, "resolution");
}

#[test]
fn working_after_your_claim_ended_is_refused() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(QUIET + MINUTE);
    let (code, message) = stood_down(b.store.done(&a.ctx(), &id, "Built it."));
    assert_eq!(code, StandDownCode::ClaimEnded);
    assert!(message.contains("claim it again"), "{message}");

    // After a failed check the work may be claimed again.
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, false, "No.").unwrap();
    let (code, message) = stood_down(b.store.done(&a.ctx(), &id, "Built it."));
    assert_eq!(code, StandDownCode::ClaimEnded);
    assert!(message.contains("claim it again"), "{message}");

    // Not while it needs a check, and not once it is finished.
    work(&b, &id, &a);
    let (_, message) = stood_down(b.store.stuck(&a.ctx(), &id, Some("More.")));
    assert!(!message.contains("claim it again"), "{message}");
    assert!(message.contains(" It needs a check."), "{message}");
    set_status(&b, &id, "done");
    let (_, message) = stood_down(b.store.unclaim(&a.ctx(), &id, None));
    assert!(!message.contains("claim it again"), "{message}");
}

#[test]
fn done_on_an_issue_nobody_ever_claimed_is_allowed() {
    let (b, id, a, _) = two();
    assert_eq!(
        b.store.done(&a.ctx(), &id, "Built it.").unwrap(),
        needs_check("agent")
    );
    // Saying so counts as having worked on it.
    own_work(b.store.claim(&a.ctx(), &id, false, &[]));
}

#[test]
fn stuck_remembers_where_it_was() {
    let (b, id, a, _) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let before = view(&b, &id);
    b.pass(MINUTE);
    b.store.stuck(&a.ctx(), &id, Some("No way in.")).unwrap();
    let v = view(&b, &id);
    assert_eq!(v.stuck.as_deref(), Some("No way in."));
    assert_eq!(v.stuck_at, Some(before.updated_at + MINUTE));
    assert_eq!(v.status, before.status);
    assert!(v.claim.is_some());
    b.store
        .stuck(&a.ctx(), &id, Some("Still no way in."))
        .unwrap();
    assert_eq!(view(&b, &id).stuck.as_deref(), Some("Still no way in."));
    b.store.stuck(&a.ctx(), &id, None).unwrap();
    let v = view(&b, &id);
    assert_eq!((v.stuck, v.stuck_at), (None, None));
    assert_eq!(v.status, before.status);
}

#[test]
fn time_spent_adds_up_claims() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(10 * MINUTE);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    b.pass(5 * MINUTE);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(20 * MINUTE);
    assert_eq!(b.store.time_spent(&id).unwrap(), 30 * MINUTE);
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.pass(7 * MINUTE);
    assert_eq!(b.store.time_spent(&id).unwrap(), 30 * MINUTE);
}

// ---- One for each decision ----

#[test]
fn only_the_one_who_has_it_may_act_on_it() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let refused = [
        b.store.handoff(&z.ctx(), &id, notes("x")),
        b.store.prove(&z.ctx(), &id, None, "x", None),
        b.store.done(&z.ctx(), &id, "x").map(drop),
        b.store.resolve(&z.ctx(), &id, "x"),
        b.store.stuck(&z.ctx(), &id, Some("x")).map(|_| ()),
    ];
    for result in refused {
        assert_eq!(stood_down(result).0, StandDownCode::Claimed);
    }
    b.store.handoff(&owner_ctx(), &id, notes("x")).unwrap();
    b.store.prove(&owner_ctx(), &id, None, "x", None).unwrap();
    b.store.resolve(&owner_ctx(), &id, "x").unwrap();
    b.store.stuck(&owner_ctx(), &id, Some("x")).unwrap();
}

#[test]
fn a_finished_issue_takes_nothing_but_the_owners_resolve() {
    for kind in ["done", "canceled", "duplicate"] {
        let (b, id, a, _) = two();
        set_status(&b, &id, kind);
        for ctx in [a.ctx(), owner_ctx()] {
            let mut refused = vec![
                b.store.handoff(&ctx, &id, notes("x")),
                b.store.prove(&ctx, &id, None, "x", None),
                b.store.done(&ctx, &id, "x").map(drop),
                b.store.stuck(&ctx, &id, Some("x")).map(|_| ()),
            ];
            if ctx.actor != Actor::Owner {
                refused.push(b.store.resolve(&ctx, &id, "x"));
            }
            for result in refused {
                assert!(invalid(result).contains("already"), "{kind}");
            }
        }
        b.store.resolve(&owner_ctx(), &id, "Why.").unwrap();
        assert_eq!(status(&b, &id), kind);
    }
}

#[test]
fn a_worker_may_still_prove_while_it_waits() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    b.store
        .prove(&a.ctx(), &id, None, "A picture.", None)
        .unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    // While somebody checks it, not say that it is stuck.
    let (code, _) = stood_down(b.store.stuck(&a.ctx(), &id, Some("x")));
    assert_eq!(code, StandDownCode::Claimed);
    // And not for one who never worked on it.
    let third = b.agent("agent-c", "family-y");
    let (code, _) = stood_down(b.store.prove(&third.ctx(), &id, None, "x", None));
    assert_eq!(code, StandDownCode::Claimed);
}

#[test]
fn a_handoff_is_kept_as_written_and_leaves_the_claim() {
    let (b, id, a, _) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let blank = NewHandoff {
        tried: " ".into(),
        works: String::new(),
        next: "\n".into(),
        branch: Some("  ".into()),
    };
    invalid(b.store.handoff(&a.ctx(), &id, blank));
    b.store.handoff(&a.ctx(), &id, notes("first")).unwrap();
    b.pass(MINUTE);
    b.store.handoff(&a.ctx(), &id, notes("  second\n")).unwrap();
    let v = view(&b, &id);
    assert!(v.claim.is_some());
    let at = v.updated_at;
    let expected = Handoff {
        tried: "tried this".into(),
        works: "this works".into(),
        next: "  second\n".into(),
        branch: Some("a-branch".into()),
        reason: None,
        automatic: false,
        at,
        by: "agent-a".into(),
        last_heard: Some(at),
    };
    assert_eq!(v.handoffs[0], expected);
    assert_eq!(count(&b, "events WHERE kind = 'handoff.add'"), 2);
    // One was written, so letting go adds none.
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(count(&b, "handoffs"), 2);
    b.store.handoff(&owner_ctx(), &id, notes("mine")).unwrap();
    let handoff = view(&b, &id).handoffs[0].clone();
    assert_eq!((handoff.by.as_str(), handoff.last_heard), ("owner", None));
}

#[test]
fn an_automatic_handoff_says_what_the_agent_said() {
    let (b, id, a, z) = two();
    b.store.comment(&a.ctx(), &id, "before the claim").unwrap();
    b.pass(MINUTE);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let long = "é".repeat(301);
    let exact = "e".repeat(300);
    for body in ["one", "two", "three", "four", &exact, &long] {
        b.store.comment(&a.ctx(), &id, body).unwrap();
    }
    b.store.comment(&z.ctx(), &id, "not mine").unwrap();
    b.pass(MINUTE);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let v = view(&b, &id);
    let handoff = v.handoffs[0].clone();
    assert!(handoff.automatic);
    let cut = format!("{}…", "é".repeat(300));
    assert_eq!(handoff.tried, format!("two\nthree\nfour\n{exact}\n{cut}"));
    assert_eq!((handoff.works.as_str(), handoff.next.as_str()), ("", ""));
    assert_eq!(handoff.branch.as_deref(), Some(v.branch_name.as_str()));
    assert_eq!(handoff.by, "agent-a");
    assert_eq!(handoff.last_heard, Some(handoff.at));
}

#[test]
fn a_check_that_ends_without_a_verdict_changes_nothing_else() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&a.ctx(), &id, notes("the rest")).unwrap();
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    for way in 0..2 {
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        if way == 0 {
            b.store.unclaim(&z.ctx(), &id, None).unwrap();
        } else {
            b.pass(QUIET + MINUTE);
        }
        let v = view(&b, &id);
        assert_eq!(v.claim, None);
        assert_eq!(v.status_kind, "needs_check");
        assert_eq!(count(&b, "handoffs"), 1);
    }
}

#[test]
fn a_proof_waits_if_the_line_moved_or_its_words_changed() {
    let (b, _, a, _) = two();
    let id = issue_of(&b, "feature", &["It opens.", "It closes."]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.brief(&a.ctx(), &id, None).unwrap();
    let lines = view(&b, &id).done_means;
    let first = json!({"id": lines[0].id});
    let second = json!({"id": lines[1].id});
    change_requirements(
        &b,
        &id,
        Field::DoneMeans,
        json!([first, second]),
        json!([{"text": "It locks."}, first, second]),
    );
    let proof = |n| b.store.prove(&a.ctx(), &id, Some(n), "I closed it.", None);
    let result = proof(2);
    assert_eq!(view(&b, &id).done_means[1].met_at, None);
    assert!(invalid(result).contains("brief"));
    b.store.brief(&a.ctx(), &id, None).unwrap();
    let top = json!({"id": view(&b, &id).done_means[0].id});
    change_requirements(
        &b,
        &id,
        Field::DoneMeans,
        json!([top, first, second]),
        json!([top, first, {"id": lines[1].id, "text": "It closes quietly."}]),
    );
    invalid(proof(3));
    assert_eq!(view(&b, &id).done_means[2].met_at, None);
    // The second line is still the one that was read.
    proof(2).unwrap();
    assert!(view(&b, &id).done_means[1].met_at.is_some());
    b.store.brief(&a.ctx(), &id, Some("done-means")).unwrap();
    proof(3).unwrap();
    assert!(view(&b, &id).done_means[2].met_at.is_some());
}

#[test]
fn a_line_is_proven_by_its_number() {
    let (b, _, a, _) = two();
    let id = issue_of(&b, "feature", &["first", "second"]);
    b.store.prove(&a.ctx(), &id, Some(2), "once", None).unwrap();
    b.pass(MINUTE);
    b.store
        .prove(&a.ctx(), &id, Some(2), "again", None)
        .unwrap();
    let v = view(&b, &id);
    assert_eq!(v.done_means[0].met_at, None);
    assert_eq!(v.done_means[1].proof.as_deref(), Some("again"));
    assert_eq!(v.done_means[1].met_at, Some(v.updated_at));
    assert!(v.comments.is_empty());
    for line in [0, 3] {
        let message = invalid(b.store.prove(&a.ctx(), &id, Some(line), "x", None));
        assert!(message.contains('2'), "{message}");
    }
    invalid(b.store.prove(&a.ctx(), &id, Some(1), " ", None));
    invalid(b.store.prove(&a.ctx(), &id, None, " ", None));
    assert_eq!(count(&b, "events WHERE kind = 'proof.add'"), 2);
    // What was there stays in the history.
    let before: String = one(
        &b,
        "SELECT before FROM events WHERE kind = 'proof.add' ORDER BY id DESC LIMIT 1",
    );
    assert!(before.contains("once"), "{before}");
}

#[test]
fn proof_with_a_file_shows_where_it_is_read() {
    let (b, id, a, _) = two();
    b.issue("Another");
    seed(
        &b,
        "INSERT INTO attachments(id, issue_id, name, trashed_at)
         VALUES(1, 1, 'shot.png', NULL), (2, 2, 'other.png', NULL), (3, 1, 'old.png', 1)",
    );
    seed_versions(&b, a.id, &[1, 2, 3]);
    for unusable in [2, 3, 4] {
        assert!(
            b.store
                .prove(&a.ctx(), &id, None, "x", file(unusable))
                .is_err(),
            "{unusable}"
        );
    }
    b.store.prove(&a.ctx(), &id, None, "", file(1)).unwrap();
    let comment = view(&b, &id).comments.pop().unwrap();
    assert_eq!(
        (comment.kind.as_str(), comment.body.as_str()),
        ("proof", "")
    );
    let attached = comment.attachment.unwrap();
    assert_eq!((attached.id, attached.name.as_str()), (1, "shot.png"));
    let with_lines = issue_of(&b, "feature", &["first"]);
    seed(&b, "UPDATE attachments SET issue_id = 3 WHERE id = 1");
    b.store
        .prove(&a.ctx(), &with_lines, Some(1), "", file(1))
        .unwrap();
    assert!(view(&b, &with_lines).done_means[0].met_at.is_some());
    assert_eq!(count(&b, "done_means WHERE attachment_id = 1"), 1);
}

#[test]
fn an_agents_proof_begins_work_even_without_a_lasting_claim() {
    let (b, picture, a, z) = two();
    let line = issue_of(&b, "feature", &["It opens"]);
    let without = b.issue("Never claimed");
    let owner = issue_of(&b, "feature", &["It closes"]);
    let gone = b.issue("Proof in the trash");

    b.store.claim(&a.ctx(), &line, false, &[]).unwrap();
    b.store
        .prove(&a.ctx(), &line, Some(1), "Opened.", None)
        .unwrap();
    b.store.unclaim(&a.ctx(), &line, None).unwrap();
    b.store.claim(&a.ctx(), &picture, false, &[]).unwrap();
    let shot = common::bin::attach(&b, &a.ctx(), &picture, "shot.png", b"image");
    b.store
        .prove(&a.ctx(), &picture, None, "", file(shot))
        .unwrap();
    b.store.unclaim(&a.ctx(), &picture, None).unwrap();
    for id in [&without, &gone] {
        b.store
            .prove(&a.ctx(), id, None, "It works.", None)
            .unwrap();
    }
    let comment = view(&b, &gone).comments[0].id.to_string();
    b.store
        .trash(&owner_ctx(), TrashKind::Comment, &comment)
        .unwrap();
    b.store
        .prove(&owner_ctx(), &owner, Some(1), "Closed.", None)
        .unwrap();

    b.store.set_waits_for_me(&owner_ctx(), Some(0)).unwrap();
    let next = b.store.next(&z.ctx(), None, 0).unwrap();
    assert_eq!(
        next.iter().map(|one| &one.issue.id).collect::<Vec<_>>(),
        [&picture, &line, &without]
    );
    for id in [&picture, &line, &without] {
        b.store.claim(&z.ctx(), id, false, &[]).unwrap();
    }
}

#[test]
fn an_agent_must_say_what_it_did() {
    let (b, id, a, _) = two();
    invalid(b.store.done(&a.ctx(), &id, "  "));
    invalid(b.store.resolve(&a.ctx(), &id, "  "));
    invalid(b.store.stuck(&a.ctx(), &id, Some("  ")));
    assert_eq!(status(&b, &id), "todo");
    b.store.resolve(&a.ctx(), &id, "Found why.").unwrap();
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "todo");
    assert_eq!(v.comments.last().unwrap().kind, "resolution");
    own_work_after_resolving(&b, &id, &a);
}

/// Writing a resolution counts as having worked on an issue.
fn own_work_after_resolving(b: &Bench, id: &str, a: &Agent) {
    set_status(b, id, "needs_check");
    own_work(b.store.claim(&a.ctx(), id, false, &[]));
}

#[test]
fn a_chore_with_an_unproven_line_waits() {
    let (b, _, a, z) = two();
    let id = issue_of(&b, "chore", &["first", "second"]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.prove(&a.ctx(), &id, Some(1), "seen", None).unwrap();
    assert_eq!(
        b.store.done(&a.ctx(), &id, "Built it.").unwrap(),
        needs_check("agent")
    );
    // Somebody else can see to it.
    assert_eq!(
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap().kind,
        "check"
    );

    let proven = issue_of(&b, "chore", &["only"]);
    b.store.claim(&a.ctx(), &proven, false, &[]).unwrap();
    b.store
        .prove(&a.ctx(), &proven, Some(1), "seen", None)
        .unwrap();
    assert_eq!(
        b.store.done(&a.ctx(), &proven, "Built it.").unwrap(),
        Outcome::Done
    );
}

#[test]
fn saying_done_twice_says_who_it_waits_for() {
    let (b, id, a, _) = two();
    work(&b, &id, &a);
    let message = invalid(b.store.done(&a.ctx(), &id, "Again."));
    assert!(message.contains("another agent"), "{message}");
    seed(&b, "UPDATE teams SET own_checks = 1");
    let message = invalid(b.store.done(&a.ctx(), &id, "Again."));
    assert!(message.contains("an agent, or the owner"), "{message}");
    seed(&b, "UPDATE teams SET agents_check = 0");
    let message = invalid(b.store.done(&a.ctx(), &id, "Again."));
    assert!(!message.contains("another agent"), "{message}");
    assert!(message.contains("owner"), "{message}");
}

#[test]
fn being_stuck_ends_when_the_work_does() {
    let (b, id, a, _) = two();
    b.store.stuck(&a.ctx(), &id, Some("Hm.")).unwrap();
    work(&b, &id, &a);
    assert_eq!(view(&b, &id).stuck, None);
    for kind in ["done", "canceled", "duplicate"] {
        let id = b.issue("Another");
        b.store.stuck(&owner_ctx(), &id, Some("Hm.")).unwrap();
        set_status(&b, &id, kind);
        let v = view(&b, &id);
        assert_eq!((v.stuck, v.stuck_at), (None, None), "{kind}");
    }
}

/// Whoever checks says that it is stuck so that the owner hears of it. What somebody else
/// said about it isn't theirs, and claiming the check later is no way around that.
#[test]
fn whoever_checks_takes_off_only_a_mark_of_its_own() {
    let (b, id, a, z) = two();
    let third = b.agent("agent-c", "family-z");
    let mark = || view(&b, &id).stuck;
    let says = |who: &Ctx, why: Option<&str>| b.store.stuck(who, &id, why);
    let not_its_own = || {
        let before = (mark(), count(&b, "events"));
        for why in [None, Some("Mine.")] {
            assert_eq!(
                forbidden(says(&z.ctx(), why)),
                "While TST-1 waits for a check, you can take off or replace only a mark as stuck \
                 that you set yourself."
            );
        }
        assert_eq!((mark(), count(&b, "events")), before);
    };
    // Said by the agent at work, before the owner sent it to be checked.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    says(&a.ctx(), Some("No idea.")).unwrap();
    set_status(&b, &id, "needs_check");
    not_its_own();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    not_its_own();
    // By the owner.
    says(&owner_ctx(), Some("No iPad.")).unwrap();
    not_its_own();
    says(&owner_ctx(), None).unwrap();
    // By nobody else: it can say so, in other words too, and take that back.
    for why in [Some("I can't run it."), Some("Not here."), None] {
        says(&z.ctx(), why).unwrap();
        assert_eq!(mark().as_deref(), why);
    }
    // By one that checked it before.
    says(&z.ctx(), Some("I can't run it.")).unwrap();
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    b.store.claim(&third.ctx(), &id, false, &[]).unwrap();
    forbidden(says(&third.ctx(), None));

    // Whoever works on it next goes on with it, whoever said that.
    b.store.check(&third.ctx(), &id, false, "No.").unwrap();
    assert!(mark().is_some());
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    says(&a.ctx(), None).unwrap();
    assert_eq!(mark(), None);
}

#[test]
fn a_call_that_changes_nothing_records_nothing() {
    let (b, id, a, _) = two();
    let events = || count(&b, "events");
    let before = events();
    b.store.stuck(&a.ctx(), &id, None).unwrap();
    assert_eq!(events(), before);
    b.store.stuck(&a.ctx(), &id, Some("Hm.")).unwrap();
    let before = events();
    b.store.stuck(&a.ctx(), &id, Some("Hm.")).unwrap();
    assert_eq!(events(), before);
}

#[test]
fn a_team_can_keep_its_checks_for_the_owner() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    seed(&b, "UPDATE teams SET agents_check = 0");
    let message = invalid(b.store.claim(&z.ctx(), &id, false, &[]));
    assert!(message.contains("owner"), "{message}");
}

#[test]
fn a_check_may_be_claimed_on_a_blocked_issue_and_overlaps_nothing() {
    let (b, _, a, z) = two();
    let id = issue_of(&b, "feature", &[]);
    let busy = issue_of(&b, "feature", &[]);
    let third = b.agent("agent-c", "family-y");
    work(&b, &id, &a);
    b.store.relate(&owner_ctx(), &busy, "blocks", &id).unwrap();
    b.store.claim(&third.ctx(), &busy, false, &[]).unwrap();
    let reply = b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(reply.overlaps, []);
    assert_eq!(
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap().overlaps,
        []
    );
    // Nor does the check count against others.
    b.store.unclaim(&third.ctx(), &busy, None).unwrap();
    let reply = b.store.claim(&third.ctx(), &busy, true, &[]).unwrap();
    assert_eq!(reply.overlaps, []);
}

#[test]
fn claiming_a_check_lets_go_of_what_waits() {
    let (b, id, a, z) = two();
    let waiting = b.issue("Another");
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &waiting, false, &[]).unwrap();
    let question = NewAsk {
        issue: waiting.clone(),
        question: "Which?".into(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    };
    b.store.ask(&z.ctx(), question).unwrap();
    let reply = b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(reply.let_go, [waiting]);
}

#[test]
fn another_family_is_not_kept_waiting_by_a_third() {
    let (b, id, a, z) = two();
    b.agent("agent-c", "family-z");
    work(&b, &id, &a);
    assert_eq!(
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap().kind,
        "check"
    );
}

#[test]
fn a_worker_may_not_prove_once_the_issue_is_open_again() {
    let (b, id, a, _) = two();
    work(&b, &id, &a);
    b.store.check(&owner_ctx(), &id, false, "No.").unwrap();
    let (code, _) = stood_down(b.store.prove(&a.ctx(), &id, None, "x", None));
    assert_eq!(code, StandDownCode::ClaimEnded);
}

#[test]
fn the_owners_handoff_does_not_stand_in_for_the_agents() {
    let (b, id, a, _) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&owner_ctx(), &id, notes("mine")).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let v = view(&b, &id);
    assert!(v.handoffs[0].automatic);
    assert_eq!(v.handoffs[1].by, "owner");
}

#[test]
fn an_automatic_handoff_quotes_only_what_was_said_on_its_claim() {
    let (b, id, a, _) = two();
    b.store.comment(&a.ctx(), &id, "before the claim").unwrap();
    b.pass(MINUTE);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(view(&b, &id).handoffs[0].tried, "");
}

#[test]
fn hours_the_clock_covered_twice_are_taken_out_once() {
    let (b, id, a, _) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(10 * MINUTE);
    b.sleep(60 * MINUTE);
    b.store.tick().unwrap();
    // Set back to before the sleep, and then it sleeps over the same hour.
    b.sleep(-60 * MINUTE);
    b.store.tick().unwrap();
    b.sleep(60 * MINUTE);
    b.store.tick().unwrap();
    b.pass(20 * MINUTE);
    assert_eq!(b.store.time_spent(&id).unwrap(), 30 * MINUTE);
}

/// A crew member with teams of its own.
fn in_team(b: &Bench, name: &str, family: &str, team: &str) -> Agent {
    let new = NewCrew {
        name: name.into(),
        family: family.into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: vec![team.into()],
    };
    let (id, key) = b.store.add_crew(&owner_ctx(), new).unwrap();
    let folder = b.dir.path().join(name);
    std::fs::create_dir_all(&folder).unwrap();
    let on = SignOn {
        program: "test".into(),
        folder,
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    let ctx = Ctx {
        actor: Actor::Crew(id),
        session: None,
        request_id: None,
    };
    let session = b.store.sign_on(&ctx, on).unwrap();
    Agent { id, key, session }
}

/// The agent's program says that it has started where the agent is, and has ended.
fn run_ends(b: &Bench, agent: &Agent) {
    let ctx = Ctx {
        session: None,
        ..agent.ctx()
    };
    let spot = Spot::look_up(&Place {
        program: "program".into(),
        folder: b.dir.path().join(format!("crew-{}", agent.id)),
        worktree: None,
        session: Some("a run".into()),
        program_run: None,
        settings: None,
    });
    let spot = spot.unwrap();
    for report in [Report::Started(Start::New), Report::Ended] {
        let ctx = Ctx {
            request_id: None,
            ..ctx.clone()
        };
        let said = b.store.report(&ctx, "program", &spot, report);
        assert!(said.unwrap().known, "{report:?}");
    }
}

/// Whether an agent of the worker's family may check, given what is done with
/// the only agent of another family before it asks.
fn same_family_may(other: impl FnOnce(&Bench, &str)) {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let a = b.agent("agent-a", "family-x");
    let same = b.agent("agent-b", "Family-X");
    other(&b, &id);
    work(&b, &id, &a);
    let reply = b.store.claim(&same.ctx(), &id, false, &[]).unwrap();
    assert_eq!(reply.kind, "check");
}

#[test]
fn only_one_who_could_check_now_makes_the_same_family_wait() {
    // Signed off.
    same_family_may(|b, _| {
        let other = b.agent("agent-c", "family-y");
        b.store.sign_off(&other.ctx()).unwrap();
    });
    // Quiet for longer than its limit, though it never signed off.
    same_family_may(|b, _| {
        b.agent("agent-c", "family-y");
        b.pass(QUIET + MINUTE);
    });
    // Its run has ended, and only an issue that it left keeps the session open.
    same_family_may(|b, _| {
        let other = b.agent("agent-c", "family-y");
        let left = b.issue("Another");
        b.store.claim(&other.ctx(), &left, false, &[]).unwrap();
        run_ends(b, &other);
        assert!(view(b, &left).claim.is_some());
    });
    // Doesn't work in this team.
    same_family_may(|b, _| {
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        in_team(b, "agent-c", "family-y", "OTH");
    });
    // Worked on it, which also puts its family among those that did.
    same_family_may(|b, id| {
        let other = b.agent("agent-c", "family-y");
        b.store.claim(&other.ctx(), id, false, &[]).unwrap();
        b.store.unclaim(&other.ctx(), id, None).unwrap();
    });
    // Of the same family, written another way.
    same_family_may(|b, _| {
        b.agent("agent-c", "FAMILY-X");
    });
}

#[test]
fn a_family_that_only_said_done_counts_too() {
    let (b, id, a, z) = two();
    let same = b.agent("agent-c", "family-y");
    b.store.resolve(&z.ctx(), &id, "I helped.").unwrap();
    work(&b, &id, &a);
    // Both families worked on it, so there is nobody better to wait for.
    assert_eq!(
        b.store.claim(&same.ctx(), &id, false, &[]).unwrap().kind,
        "check"
    );
}

#[test]
fn a_verdict_needs_the_callers_own_check_claim() {
    let (b, id, a, z) = two();
    let third = b.agent("agent-c", "family-y");
    // It needs no check yet.
    for ctx in [z.ctx(), owner_ctx()] {
        let message = invalid(b.store.check(&ctx, &id, true, "Good."));
        assert_eq!(message, "TST-1 isn't waiting for a check.");
    }
    work(&b, &id, &a);
    let message = invalid(b.store.check(&z.ctx(), &id, true, "Good."));
    assert!(message.contains("laim"), "{message}");
    own_work(b.store.check(&a.ctx(), &id, true, "Good."));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    let (code, _) = stood_down(b.store.check(&third.ctx(), &id, true, "Good."));
    assert_eq!(code, StandDownCode::Claimed);
    for session in [None, Some("another".to_owned())] {
        let ctx = Ctx { session, ..z.ctx() };
        let (code, _) = stood_down(b.store.check(&ctx, &id, true, "Good."));
        assert_eq!(code, StandDownCode::ClaimEnded);
    }
    invalid(b.store.check(&z.ctx(), &id, true, " "));
    invalid(b.store.check(&owner_ctx(), &id, false, " "));
    assert_eq!(status(&b, &id), "needs_check");
    // A checker whose claim ran out is told how to check it after all.
    b.pass(QUIET + MINUTE);
    let (_, message) = stood_down(b.store.check(&z.ctx(), &id, true, "Good."));
    assert!(message.contains("claim it again"), "{message}");
}

#[test]
fn the_owner_fails_anyones_check() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store
        .check_as_shown(&owner_ctx(), &id, false, "Not yet.", b.shown(&id).as_ref())
        .unwrap();
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "todo");
    assert_eq!(v.claim, None);
    assert_eq!(last_reason(&b).as_deref(), Some("checked"));
    let handoff = v.handoffs[0].clone();
    assert_eq!(
        (handoff.by.as_str(), handoff.next.as_str()),
        ("owner", "Not yet.")
    );
    assert_eq!(handoff.last_heard, None);
    assert_eq!(count(&b, "handoffs WHERE claim_id IS NOT NULL"), 0);
}

#[test]
fn a_claim_ends_when_the_owner_moves_it_across_needs_a_check() {
    // A check claim, moved out to every kind of place.
    for kind in ["todo", "progress", "review", "done", "canceled"] {
        let (b, id, a, z) = two();
        work(&b, &id, &a);
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        set_status(&b, &id, kind);
        let v = view(&b, &id);
        assert_eq!(v.claim, None, "{kind}");
        assert_eq!(v.status_kind, kind);
        assert_eq!(last_reason(&b).as_deref(), Some("owner"), "{kind}");
        // Whoever takes it next reads why nobody checked it.
        let says = format!("The owner moved it to \"{}\".", v.status);
        assert_eq!(v.handoffs[0].reason.as_deref(), Some(&*says), "{kind}");
    }
    // A work claim, moved in.
    let (b, id, a, _) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    set_status(&b, &id, "needs_check");
    let v = view(&b, &id);
    assert_eq!(v.claim, None);
    assert_eq!(v.status_kind, "needs_check");
    assert_eq!(last_reason(&b).as_deref(), Some("owner"));
    assert!(v.handoffs[0].automatic);
    // No hop through To do on the way.
    assert_eq!(count(&b, "events WHERE kind = 'issue.status'"), 2);
    // Elsewhere a claim stays.
    let other = b.issue("Another");
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    set_status(&b, &other, "review");
    assert!(view(&b, &other).claim.is_some());
}

#[test]
fn every_change_updates_the_issue() {
    let (b, id, a, z) = two();
    let updated = |b: &Bench| view(b, &id).updated_at;
    let step = |change: &dyn Fn()| {
        b.pass(MINUTE);
        change();
        assert_eq!(updated(&b), one::<i64>(&b, "SELECT max(at) FROM events"));
    };
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    step(&|| b.store.handoff(&a.ctx(), &id, notes("x")).unwrap());
    step(&|| b.store.prove(&a.ctx(), &id, None, "x", None).unwrap());
    step(&|| b.store.resolve(&a.ctx(), &id, "x").unwrap());
    step(&|| drop(b.store.stuck(&a.ctx(), &id, Some("x")).unwrap()));
    step(&|| drop(b.store.stuck(&a.ctx(), &id, None).unwrap()));
    step(&|| drop(b.store.done(&a.ctx(), &id, "x").unwrap()));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    step(&|| drop(b.store.check(&z.ctx(), &id, false, "x").unwrap()));
}

#[test]
fn time_asleep_is_not_time_spent() {
    let (b, id, a, _) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(10 * MINUTE);
    b.sleep(60 * MINUTE);
    // Before anything has made up for the sleep, and after.
    assert_eq!(b.store.time_spent(&id).unwrap(), 10 * MINUTE);
    b.store.tick().unwrap();
    b.pass(20 * MINUTE);
    assert_eq!(b.store.time_spent(&id).unwrap(), 30 * MINUTE);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    b.sleep(60 * MINUTE);
    b.store.tick().unwrap();
    assert_eq!(b.store.time_spent(&id).unwrap(), 30 * MINUTE);
    // A clock set back to before a claim began: what was worked still counts.
    let other = b.issue("Another");
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.pass(10 * MINUTE);
    b.sleep(-30 * MINUTE);
    b.store.tick().unwrap();
    assert_eq!(b.store.time_spent(&other).unwrap(), 10 * MINUTE);
}

// ---- After the review ----

/// What the history of one kind holds, latest last.
fn history(b: &Bench, kind: &'static str) -> Vec<(Value, Value)> {
    b.store
        .read(|c| {
            let mut rows =
                c.prepare("SELECT before, after FROM events WHERE kind = ?1 ORDER BY id")?;
            let found = rows
                .query_map([kind], |r| Ok((r.get::<_, String>(0)?, r.get(1)?)))?
                .collect::<Result<Vec<(String, String)>, _>>()?;
            Ok(found)
        })
        .unwrap()
        .into_iter()
        .map(|(before, after)| {
            (
                serde_json::from_str(&before).unwrap(),
                serde_json::from_str(&after).unwrap(),
            )
        })
        .collect()
}

#[test]
fn a_chore_that_failed_a_check_is_not_finished_by_its_worker_alone() {
    // The owner says no to a line nobody had proven.
    let (b, _, a, z) = two();
    let id = issue_of(&b, "chore", &["only"]);
    work(&b, &id, &a);
    b.store
        .check(&owner_ctx(), &id, false, "This is wrong.")
        .unwrap();
    assert_eq!(view(&b, &id).proof_level, "agent");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .prove(&a.ctx(), &id, Some(1), "it is fine", None)
        .unwrap();
    assert_eq!(
        b.store.done(&a.ctx(), &id, "Fine now.").unwrap(),
        needs_check("agent")
    );
    let failed = history(&b, "check.fail");
    assert_eq!(failed[0].0["proof_level"], "checks");
    assert_eq!(failed[0].1["proof_level"], "agent");

    // Another agent says no, with one line proven and one not.
    let id = issue_of(&b, "chore", &["first", "second"]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.prove(&a.ctx(), &id, Some(1), "seen", None).unwrap();
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store
        .check(&z.ctx(), &id, false, "Line 1 is wrong too.")
        .unwrap();
    // Proof already given stays.
    assert!(view(&b, &id).done_means[0].met_at.is_some());
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.prove(&a.ctx(), &id, Some(2), "seen", None).unwrap();
    assert_eq!(
        b.store.done(&a.ctx(), &id, "Built it.").unwrap(),
        needs_check("agent")
    );
}

#[test]
fn leaving_a_handoff_counts_as_having_worked_on_it() {
    let b = Bench::quick();
    let id = issue_of(&b, "feature", &["only"]);
    let a = b.agent("agent-a", "family-x");
    let z = b.agent("agent-b", "family-x");
    b.store.handoff(&a.ctx(), &id, notes("the rest")).unwrap();
    b.store
        .prove(&a.ctx(), &id, Some(1), "I built it and it runs.", None)
        .unwrap();
    work(&b, &id, &z);
    let message = own_work(b.store.claim(&a.ctx(), &id, false, &[]));
    assert!(message.contains("You worked on"), "{message}");
}

#[test]
fn a_handoff_written_while_checking_is_not_work() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&z.ctx(), &id, notes("look here")).unwrap();
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    assert_eq!(
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap().kind,
        "check"
    );
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Good.").unwrap(),
        Outcome::Done
    );
}

#[test]
fn a_checker_is_told_to_give_a_verdict() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    for message in [
        invalid(b.store.done(&z.ctx(), &id, "It works.")),
        invalid(b.store.resolve(&z.ctx(), &id, "It works.")),
    ] {
        assert!(message.contains("You're checking TST-1."), "{message}");
        assert!(message.contains("with check"), "{message}");
    }
    assert_eq!(view(&b, &id).comments.len(), 1);
    // The level changes under it.
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    let message = forbidden(b.store.check(&z.ctx(), &id, true, "Good."));
    assert!(message.contains("Let it go"), "{message}");
}

#[test]
fn work_done_during_a_check_is_not_accepted_by_the_one_who_did_it() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    // No call lets a checker do this, so it is written straight in.
    seed(
        &b,
        &format!(
            "INSERT INTO comments(issue_id, author, kind, body, at)
             VALUES(1, 'crew:{}', 'resolution', 'I fixed it too.', 1)",
            z.id
        ),
    );
    let message = own_work(b.store.check(&z.ctx(), &id, true, "Good."));
    assert!(message.contains("Let it go"), "{message}");
    assert_eq!(status(&b, &id), "needs_check");
}

#[test]
fn what_was_said_during_a_claim_goes_by_order_not_by_the_clock() {
    let (b, id, a, _) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.sleep(-60 * MINUTE);
    b.store.comment(&a.ctx(), &id, "Found the cause.").unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(view(&b, &id).handoffs.len(), 1);
    assert_eq!(view(&b, &id).handoffs[0].tried, "Found the cause.");

    let other = b.issue("Another");
    b.store
        .comment(&a.ctx(), &other, "before the claim")
        .unwrap();
    b.sleep(-60 * MINUTE);
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &other, None).unwrap();
    assert_eq!(view(&b, &other).handoffs[0].tried, "");
}

#[test]
fn comments_with_no_words_take_no_place_in_a_handoff() {
    let (b, id, a, _) = two();
    seed(
        &b,
        "INSERT INTO attachments(id, issue_id, name) VALUES(1, 1, 'shot.png')",
    );
    seed_versions(&b, a.id, &[1]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.comment(&a.ctx(), &id, "The real note.").unwrap();
    for _ in 0..5 {
        b.store.prove(&a.ctx(), &id, None, "", file(1)).unwrap();
    }
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(view(&b, &id).handoffs[0].tried, "The real note.");
}

#[test]
fn an_agent_outside_the_team_cannot_change_its_issues() {
    let b = Bench::quick();
    let id = issue_of(&b, "chore", &[]);
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let away = in_team(&b, "agent-a", "family-x", "OTH");
    let refused = [
        b.store.handoff(&away.ctx(), &id, notes("x")),
        b.store.prove(&away.ctx(), &id, None, "x", None),
        b.store.done(&away.ctx(), &id, "x").map(drop),
        b.store.resolve(&away.ctx(), &id, "x"),
        b.store.stuck(&away.ctx(), &id, Some("x")).map(|_| ()),
    ];
    for result in refused {
        let (code, message) = stood_down(result);
        assert_eq!(code, StandDownCode::WrongTeam, "{message}");
        assert!(message.contains("change"), "{message}");
        assert!(!message.contains("claim"), "{message}");
    }
    assert_eq!(status(&b, &id), "todo");

    // One whose teams the owner changed while it had the issue keeps it.
    let a = b.agent("agent-b", "family-x");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    seed(
        &b,
        &format!(
            "INSERT INTO crew_teams(crew_id, team_id)
             SELECT {}, id FROM teams WHERE prefix = 'OTH'",
            a.id
        ),
    );
    b.store.handoff(&a.ctx(), &id, notes("x")).unwrap();
    b.store.prove(&a.ctx(), &id, None, "x", None).unwrap();
    b.store.stuck(&a.ctx(), &id, Some("x")).unwrap();
    b.store.resolve(&a.ctx(), &id, "x").unwrap();
    b.store.done(&a.ctx(), &id, "x").unwrap();
}

#[test]
fn sleep_before_a_claim_began_never_counts_against_it() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(10 * MINUTE);
    b.sleep(60 * MINUTE);
    b.store.tick().unwrap();
    b.sleep(-60 * MINUTE);
    b.store.tick().unwrap();
    // These twenty minutes read as the ones the computer slept through.
    let other = b.issue("Another");
    b.store.claim(&z.ctx(), &other, false, &[]).unwrap();
    b.pass(20 * MINUTE);
    assert_eq!(b.store.time_spent(&other).unwrap(), 20 * MINUTE);
}

#[test]
fn with_agent_checks_off_done_says_it_waits_for_the_owner() {
    let (b, id, a, z) = two();
    seed(&b, "UPDATE teams SET agents_check = 0");
    assert_eq!(work(&b, &id, &a), needs_check("owner"));
    // And asking for a verdict says the same as claiming the check would.
    let message = invalid(b.store.check(&z.ctx(), &id, true, "Good."));
    assert!(
        message.contains("owner does this team's checks"),
        "{message}"
    );
}

#[test]
fn a_verdict_without_a_claim_says_why_no_claim_would_be_taken() {
    let (b, id, a, _) = two();
    let same = b.agent("agent-c", "family-x");
    work(&b, &id, &a);
    let message = own_work(b.store.check(&same.ctx(), &id, true, "Good."));
    assert!(message.contains("family"), "{message}");
}

#[test]
fn the_history_says_what_done_and_a_check_changed() {
    let (b, _, a, z) = two();
    let id = issue_of(&b, "feature", &["first", "second"]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.stuck(&a.ctx(), &id, Some("Hm.")).unwrap();
    b.store.prove(&a.ctx(), &id, Some(1), "seen", None).unwrap();
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    let moved = history(&b, "issue.status");
    let stuck = &moved.last().unwrap().0["fields"]["not_stuck"];
    assert_eq!(stuck["reason"], "Hm.");
    assert_eq!(view(&b, &id).stuck, None);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "Good.").unwrap();
    assert_eq!(
        history(&b, "check.pass")[0].1["lines"],
        serde_json::json!([2])
    );
    let kinds: Vec<Value> = history(&b, "claim.start")
        .into_iter()
        .map(|(_, after)| after["kind"].clone())
        .collect();
    assert_eq!(kinds, ["work", "check"]);
}

#[test]
fn the_reasons_to_refuse_a_check_come_in_order() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    // Already its own, before anything about the level.
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    assert!(
        b.store
            .claim(&z.ctx(), &id, false, &[])
            .unwrap()
            .already_yours
    );
    // Somebody else has it, before the level too.
    let (code, _) = stood_down(b.store.claim(&a.ctx(), &id, false, &[]));
    assert_eq!(code, StandDownCode::Claimed);
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    // The level, before the team's setting and before having worked on it.
    seed(&b, "UPDATE teams SET agents_check = 0");
    forbidden(b.store.claim(&a.ctx(), &id, false, &[]));
    // The team's setting, before having worked on it.
    let other = b.issue("Another");
    seed(&b, "UPDATE teams SET agents_check = 1");
    work(&b, &other, &a);
    seed(&b, "UPDATE teams SET agents_check = 0");
    invalid(b.store.claim(&a.ctx(), &other, false, &[]));
    // Having worked on it, before the family.
    seed(&b, "UPDATE teams SET agents_check = 1");
    let message = own_work(b.store.claim(&a.ctx(), &other, false, &[]));
    assert!(message.contains("You worked on"), "{message}");
}

/// Who wrote each handoff shown, what it says comes next, and what was tried.
fn shown(b: &Bench, id: &str) -> Vec<(String, String, String)> {
    view(b, id)
        .handoffs
        .into_iter()
        .map(|h| (h.by, h.tried, h.next))
        .collect()
}

fn entry(by: &str, tried: &str, next: &str) -> (String, String, String) {
    (by.into(), tried.into(), next.into())
}

fn tried(text: &str) -> NewHandoff {
    NewHandoff {
        tried: text.into(),
        ..NewHandoff::default()
    }
}

#[test]
fn a_verdict_never_puts_one_authors_words_under_anothers_name() {
    // The agent's words, when the owner fails the check.
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .handoff(&a.ctx(), &id, notes("the agent's"))
        .unwrap();
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    assert_eq!(
        b.store.check(&owner_ctx(), &id, false, "Not yet.").unwrap(),
        Outcome::SentBack
    );
    assert_eq!(
        shown(&b, &id),
        [
            entry("owner", "", "Not yet."),
            entry("agent-a", "tried this", "the agent's")
        ]
    );
    // The owner's words, when an agent fails the check.
    let id = b.issue("Another");
    b.store
        .handoff(&owner_ctx(), &id, tried("The owner's."))
        .unwrap();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, false, "No.").unwrap();
    assert_eq!(
        shown(&b, &id),
        [
            entry("agent-b", "", "No."),
            entry("owner", "The owner's.", "")
        ]
    );
}

#[test]
fn the_workers_notes_stay_beside_what_the_checker_wrote() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&a.ctx(), &id, tried("A's.")).unwrap();
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&z.ctx(), &id, tried("B's.")).unwrap();
    // A check that ends without a verdict.
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    assert_eq!(
        shown(&b, &id),
        [entry("agent-b", "B's.", ""), entry("agent-a", "A's.", "")]
    );
    // And one that fails.
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, false, "No.").unwrap();
    assert_eq!(
        shown(&b, &id),
        [
            entry("agent-b", "", "No."),
            entry("agent-b", "B's.", ""),
            entry("agent-a", "A's.", "")
        ]
    );
}

#[test]
fn an_automatic_handoff_stays_in_sight_after_a_failed_check() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .comment(&a.ctx(), &id, "The parser is the slow part.")
        .unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, false, "No.").unwrap();
    let v = view(&b, &id);
    assert_eq!(
        shown(&b, &id),
        [
            entry("agent-b", "", "No."),
            entry("agent-a", "The parser is the slow part.", "")
        ]
    );
    assert_eq!(
        v.handoffs[1].branch.as_deref(),
        Some(v.branch_name.as_str())
    );
}

#[test]
fn a_later_writer_does_not_hide_an_earlier_one() {
    let (b, id, a, z) = two();
    b.store.handoff(&a.ctx(), &id, tried("A's.")).unwrap();
    b.store.handoff(&z.ctx(), &id, tried("B's.")).unwrap();
    assert_eq!(
        shown(&b, &id),
        [entry("agent-b", "B's.", ""), entry("agent-a", "A's.", "")]
    );
}

#[test]
fn five_handoffs_are_shown_at_most_in_the_order_they_were_saved() {
    let (b, id, a, _) = two();
    for number in 1..=6 {
        b.sleep(-MINUTE);
        b.store
            .handoff(&a.ctx(), &id, tried(&number.to_string()))
            .unwrap();
    }
    // One that says nothing: shown while it is the latest, then not.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let said: Vec<String> = shown(&b, &id).into_iter().map(|h| h.1).collect();
    assert_eq!(said, ["", "6", "5", "4", "3"]);
    b.store.handoff(&owner_ctx(), &id, tried("7")).unwrap();
    let said: Vec<String> = shown(&b, &id).into_iter().map(|h| h.1).collect();
    assert_eq!(said, ["7", "6", "5", "4", "3"]);
}

#[test]
fn a_proven_line_says_who_proved_it_and_shows_its_file() {
    let (b, _, a, z) = two();
    let id = issue_of(&b, "feature", &["first", "second"]);
    seed(
        &b,
        "INSERT INTO attachments(id, issue_id, name) VALUES(1, 2, 'shot.png')",
    );
    seed_versions(&b, a.id, &[1]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.prove(&a.ctx(), &id, Some(1), "", file(1)).unwrap();
    let line = view(&b, &id).done_means[0].clone();
    assert_eq!(line.by.as_deref(), Some("agent-a"));
    assert_eq!(line.proof, None);
    assert_eq!(line.attachment.unwrap().name, "shot.png");
    assert_eq!(view(&b, &id).done_means[1].by, None);
    // Another may prove it again, the owner's proof included.
    b.store
        .prove(&owner_ctx(), &id, Some(1), "Only half works.", None)
        .unwrap();
    let line = view(&b, &id).done_means[0].clone();
    assert_eq!(line.by.as_deref(), Some("owner"));
    assert_eq!(line.attachment, None);
    b.store
        .prove(&a.ctx(), &id, Some(1), "It all works.", None)
        .unwrap();
    assert_eq!(view(&b, &id).done_means[0].by.as_deref(), Some("agent-a"));
    assert_eq!(history(&b, "proof.add")[2].0["by"], "owner");
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "Good.").unwrap();
    let v = view(&b, &id);
    assert_eq!(v.done_means[0].by.as_deref(), Some("agent-a"));
    assert_eq!(v.done_means[1].by.as_deref(), Some("agent-b"));
}

// ---- After the re-review ----

/// The branches of the handoffs shown.
fn branches(b: &Bench, id: &str) -> Vec<Option<String>> {
    view(b, id).handoffs.into_iter().map(|h| h.branch).collect()
}

fn only_a_branch() -> NewHandoff {
    NewHandoff {
        branch: Some("fix/parser-lock".into()),
        ..NewHandoff::default()
    }
}

#[test]
fn a_written_branch_stays_in_sight() {
    let fix = Some("fix/parser-lock".to_owned());
    // Somebody leaves without a word afterwards.
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&a.ctx(), &id, only_a_branch()).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    assert!(branches(&b, &id).contains(&fix));
    // A check fails.
    let other = b.issue("Another");
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.store.handoff(&a.ctx(), &other, only_a_branch()).unwrap();
    b.store.done(&a.ctx(), &other, "Built it.").unwrap();
    b.store.claim(&z.ctx(), &other, false, &[]).unwrap();
    b.store.check(&z.ctx(), &other, false, "No.").unwrap();
    assert!(branches(&b, &other).contains(&fix));
}

#[test]
fn what_the_worker_wrote_keeps_a_place_among_the_five() {
    // Five later ones that the app wrote.
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .handoff(&a.ctx(), &id, tried("The lock is taken twice."))
        .unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    for _ in 0..5 {
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        b.store.comment(&z.ctx(), &id, "looking").unwrap();
        b.store.unclaim(&z.ctx(), &id, None).unwrap();
    }
    let said: Vec<String> = shown(&b, &id).into_iter().map(|h| h.1).collect();
    assert_eq!(
        said,
        [
            "looking",
            "looking",
            "looking",
            "looking",
            "The lock is taken twice."
        ]
    );
    // A checker with four notes, and its verdict.
    let other = b.issue("Another");
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.store.handoff(&a.ctx(), &other, tried("A's.")).unwrap();
    b.store.done(&a.ctx(), &other, "Built it.").unwrap();
    b.store.claim(&z.ctx(), &other, false, &[]).unwrap();
    for number in ["1", "2", "3", "4"] {
        b.store.handoff(&z.ctx(), &other, tried(number)).unwrap();
    }
    b.store.check(&z.ctx(), &other, false, "No.").unwrap();
    let said: Vec<String> = shown(&b, &other).into_iter().map(|h| h.1).collect();
    assert_eq!(said, ["", "4", "3", "2", "A's."]);
}

#[test]
fn on_a_waiting_issue_notes_are_for_those_who_have_a_part_in_it() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    for message in [
        invalid(b.store.handoff(&z.ctx(), &id, notes("I ran them."))),
        invalid(b.store.resolve(&z.ctx(), &id, "I ran them.")),
    ] {
        assert!(message.contains("leave a comment"), "{message}");
    }
    // So it is not barred from checking.
    assert_eq!(
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap().kind,
        "check"
    );
    b.store.handoff(&z.ctx(), &id, notes("looking")).unwrap();
    // The worker may, though its claim has ended and another checks.
    b.store.handoff(&a.ctx(), &id, notes("see this")).unwrap();
    b.store.resolve(&a.ctx(), &id, "Why it was.").unwrap();
    b.store.handoff(&owner_ctx(), &id, notes("mine")).unwrap();
    b.store.resolve(&owner_ctx(), &id, "Mine.").unwrap();
    // While another checks, a third is told who has it.
    let third = b.agent("agent-c", "family-y");
    let (code, _) = stood_down(b.store.handoff(&third.ctx(), &id, notes("x")));
    assert_eq!(code, StandDownCode::Claimed);
}

#[test]
fn a_checker_whose_claim_ran_out_is_not_sent_in_a_circle() {
    let (b, id, a, c) = two();
    b.store.sign_off(&c.ctx()).unwrap();
    let same = b.agent("agent-c", "family-x");
    work(&b, &id, &a);
    b.store.claim(&same.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&same.ctx(), &id, None).unwrap();
    b.agent("agent-d", "family-y");
    let message = own_work(b.store.check(&same.ctx(), &id, true, "Good."));
    assert!(message.contains("family"), "{message}");
}

#[test]
fn a_clock_set_back_during_a_claim_takes_no_time_from_it() {
    let (b, id, a, _) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(10 * MINUTE);
    b.sleep(60 * MINUTE);
    b.store.tick().unwrap();
    b.sleep(-60 * MINUTE);
    b.store.tick().unwrap();
    b.pass(20 * MINUTE);
    assert_eq!(b.store.time_spent(&id).unwrap(), 30 * MINUTE);
}

#[test]
fn at_the_owners_level_a_checker_is_only_told_to_let_go() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    let message = forbidden(b.store.check(&z.ctx(), &id, true, "Good."));
    assert!(message.ends_with("Let it go."), "{message}");
}

#[test]
fn moving_a_waiting_chore_back_by_hand_counts_like_a_failed_check() {
    let (b, _, a, _) = two();
    for kind in ["backlog", "todo", "progress", "review"] {
        let id = issue_of(&b, "chore", &["only"]);
        work(&b, &id, &a);
        set_status(&b, &id, kind);
        assert_eq!(view(&b, &id).proof_level, "agent", "{kind}");
    }
    let changed = history(&b, "issue.proof_level");
    assert_eq!(changed.len(), 4);
    assert_eq!(changed[0].0["proof_level"], "checks");
    assert_eq!(changed[0].1["proof_level"], "agent");
    // Not when it is finished instead, or was never waiting.
    for kind in ["done", "canceled", "duplicate"] {
        let id = issue_of(&b, "chore", &["only"]);
        work(&b, &id, &a);
        set_status(&b, &id, kind);
        assert_eq!(view(&b, &id).proof_level, "checks", "{kind}");
    }
    let id = issue_of(&b, "chore", &[]);
    set_status(&b, &id, "backlog");
    assert_eq!(view(&b, &id).proof_level, "checks");
}

#[test]
fn a_stuck_reason_says_who_gave_it() {
    let (b, id, a, _) = two();
    let by = |b: &Bench| view(b, &id).stuck_by;
    assert_eq!(by(&b), None);
    b.store.stuck(&a.ctx(), &id, Some("No way in.")).unwrap();
    assert_eq!(by(&b).as_deref(), Some("agent-a"));
    b.store
        .stuck(&owner_ctx(), &id, Some("Ask first."))
        .unwrap();
    assert_eq!(by(&b).as_deref(), Some("owner"));
    b.store.stuck(&owner_ctx(), &id, None).unwrap();
    assert_eq!(by(&b), None);
    // It goes with the reason, however that is cleared.
    for way in ["done", "finished"] {
        let id = b.issue("Another");
        b.store.stuck(&a.ctx(), &id, Some("Hm.")).unwrap();
        if way == "done" {
            b.store.done(&a.ctx(), &id, "Got through.").unwrap();
        } else {
            set_status(&b, &id, "canceled");
        }
        assert_eq!(view(&b, &id).stuck_by, None, "{way}");
        assert_eq!(count(&b, "issues WHERE stuck_by IS NOT NULL"), 0, "{way}");
    }
}

#[test]
fn a_verdict_from_outside_the_team_is_refused_as_a_claim_would_be() {
    let (b, id, a, _) = two();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let away = in_team(&b, "agent-c", "family-y", "OTH");
    work(&b, &id, &a);
    let (code, message) = stood_down(b.store.check(&away.ctx(), &id, true, "Good."));
    assert_eq!(code, StandDownCode::WrongTeam, "{message}");
    assert!(message.contains("can't check TST-1"), "{message}");
}

/// The claim the handoff with this `tried` was saved under.
fn claim_of(b: &Bench, tried: &str) -> Option<i64> {
    b.store
        .read(|c| {
            let sql = "SELECT claim_id FROM handoffs WHERE tried = ?1";
            Ok(c.query_row(sql, [tried], |r| r.get(0))?)
        })
        .unwrap()
}

#[test]
fn a_late_correction_is_not_pushed_out_by_an_older_note() {
    for (old, checkers) in [(true, 3), (false, 4)] {
        let (b, id, a, z) = two();
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        if old {
            b.store
                .handoff(&a.ctx(), &id, tried("Use the cache."))
                .unwrap();
        }
        b.store.done(&a.ctx(), &id, "Built it.").unwrap();
        b.store
            .handoff(&a.ctx(), &id, tried("The cache is wrong."))
            .unwrap();
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        for number in 1..=checkers {
            b.store
                .handoff(&z.ctx(), &id, tried(&number.to_string()))
                .unwrap();
        }
        b.store.check(&z.ctx(), &id, false, "No.").unwrap();
        let said: Vec<String> = shown(&b, &id).into_iter().map(|h| h.1).collect();
        assert_eq!(said.len(), 5);
        assert_eq!(said[4], "The cache is wrong.");
    }
}

#[test]
fn a_late_note_is_saved_under_no_claim_and_is_still_own_work() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    work(&b, &id, &a);
    b.store.handoff(&a.ctx(), &id, tried("late")).unwrap();
    assert_eq!(claim_of(&b, "late"), None);
    // Its own work still, so somebody else has to check it.
    own_work(b.store.claim(&a.ctx(), &id, false, &[]));
    // Nor for one who said done without ever claiming.
    let other = b.issue("Another");
    b.store.done(&z.ctx(), &other, "Built it.").unwrap();
    b.store.handoff(&z.ctx(), &other, tried("never")).unwrap();
    assert_eq!(claim_of(&b, "never"), None);
}

#[test]
fn a_late_note_leaves_automatic_handoffs_as_they_were() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.comment(&a.ctx(), &id, "First go.").unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    // A late note goes under no claim, and the automatic one stays.
    set_status(&b, &id, "needs_check");
    b.store.handoff(&a.ctx(), &id, tried("late")).unwrap();
    let said: Vec<String> = shown(&b, &id).into_iter().map(|h| h.1).collect();
    assert_eq!(said, ["late", "First go."]);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, false, "No.").unwrap();
    // The next claim gets its own.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.comment(&a.ctx(), &id, "Second go.").unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let latest = view(&b, &id).handoffs[0].clone();
    assert!(latest.automatic);
    assert_eq!(latest.tried, "Second go.");
}

#[test]
fn a_late_note_says_nothing_of_when_its_writer_was_heard() {
    let (b, id, a, _) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&a.ctx(), &id, tried("during")).unwrap();
    b.sleep(MINUTE);
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    b.sleep(MINUTE);
    b.store.handoff(&a.ctx(), &id, tried("late")).unwrap();
    let notes = view(&b, &id).handoffs;
    assert_eq!(notes[0].last_heard, None);
    assert!(notes[1].last_heard.is_some());
}

#[test]
fn one_who_cannot_check_is_told_to_leave_a_comment() {
    for level in ["agent", "owner"] {
        let (b, id, a, z) = two();
        if level == "owner" {
            b.store
                .add_label(&owner_ctx(), &id, "I want to see it")
                .unwrap();
        }
        assert_eq!(work(&b, &id, &a), needs_check(level));
        let message = invalid(b.store.handoff(&z.ctx(), &id, notes("x")));
        assert!(
            message.ends_with("claim the check first, or leave a comment."),
            "{message}"
        );
        // Claiming the check never lets anyone resolve.
        let message = invalid(b.store.resolve(&z.ctx(), &id, "x"));
        assert!(
            message.ends_with("To say something about it, leave a comment."),
            "{message}"
        );
        b.store.comment(&z.ctx(), &id, "I ran them.").unwrap();
        // The comment bars nobody.
        if level == "agent" {
            b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        }
    }
}

/// Nonlinear itself asking, which no call from outside does.
fn system_ctx() -> Ctx {
    Ctx {
        actor: Actor::System,
        session: None,
        request_id: None,
    }
}

#[test]
fn the_system_cannot_say_done() {
    let (b, id, _, _) = two();
    let message = forbidden(b.store.done(&system_ctx(), &id, "Merged."));
    assert!(message.contains("Leave it"), "{message}");
    assert_eq!(status(&b, &id), "todo");
    assert_eq!(view(&b, &id).comments.len(), 0);
}

#[test]
fn the_system_cannot_give_a_verdict() {
    let (b, id, a, _) = two();
    work(&b, &id, &a);
    for pass in [true, false] {
        let message = forbidden(b.store.check(&system_ctx(), &id, pass, "Checks passed."));
        assert!(message.contains("Leave it"), "{message}");
    }
    assert_eq!(status(&b, &id), "needs_check");
    assert_eq!(view(&b, &id).comments.len(), 1);
}

#[test]
fn the_newer_of_two_older_worker_notes_keeps_the_last_place() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&a.ctx(), &id, tried("older")).unwrap();
    b.store.handoff(&a.ctx(), &id, tried("newer")).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    // Five later ones that the app wrote.
    for number in ["1", "2", "3", "4", "5"] {
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        b.store.comment(&z.ctx(), &id, number).unwrap();
        b.store.unclaim(&z.ctx(), &id, None).unwrap();
    }
    let said: Vec<String> = shown(&b, &id).into_iter().map(|h| h.1).collect();
    assert_eq!(said, ["5", "4", "3", "2", "newer"]);
}

#[test]
fn trashed_crew_who_worked_on_it_still_count() {
    let (b, id, a, _) = two();
    let same = b.agent("agent-c", "family-x");
    work(&b, &id, &a);
    seed(&b, "UPDATE crew SET trashed_at = 1 WHERE name = 'agent-a'");
    let message = own_work(b.store.claim(&same.ctx(), &id, false, &[]));
    assert!(message.contains("family"), "{message}");
}

#[test]
fn a_finished_chore_needs_no_check_where_the_owner_does_them() {
    let (b, _, a, _) = two();
    seed(&b, "UPDATE teams SET agents_check = 0");
    let proven = issue_of(&b, "chore", &["only"]);
    b.store.claim(&a.ctx(), &proven, false, &[]).unwrap();
    b.store
        .prove(&a.ctx(), &proven, Some(1), "seen", None)
        .unwrap();
    assert_eq!(
        b.store.done(&a.ctx(), &proven, "Built it.").unwrap(),
        Outcome::Done
    );
    let unproven = issue_of(&b, "chore", &["only"]);
    assert_eq!(work(&b, &unproven, &a), needs_check("owner"));
}

#[test]
fn turning_agent_checks_off_stops_a_check_already_started() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    seed(&b, "UPDATE teams SET agents_check = 0");
    for pass in [true, false] {
        let message = forbidden(b.store.check(&z.ctx(), &id, pass, "Good."));
        assert!(
            message.contains("owner does this team's checks"),
            "{message}"
        );
        assert!(message.ends_with("Let it go."), "{message}");
    }
    assert_eq!(status(&b, &id), "needs_check");
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
}

#[test]
fn a_check_once_started_is_kept_whoever_signs_on_later() {
    let (b, id, a, z) = two();
    b.store.sign_off(&z.ctx()).unwrap();
    let same = b.agent("agent-c", "family-x");
    work(&b, &id, &a);
    b.store.claim(&same.ctx(), &id, false, &[]).unwrap();
    b.agent("agent-d", "family-y");
    assert_eq!(
        b.store.check(&same.ctx(), &id, true, "Good.").unwrap(),
        Outcome::Done
    );
}

/// Five handoffs by the owner, later than whatever is there.
fn five_from_the_owner(b: &Bench, id: &str) {
    for number in ["1", "2", "3", "4", "5"] {
        b.store.handoff(&owner_ctx(), id, tried(number)).unwrap();
    }
}

fn said(b: &Bench, id: &str) -> Vec<String> {
    shown(b, id).into_iter().map(|h| h.1).collect()
}

#[test]
fn one_who_said_done_without_claiming_keeps_the_last_place() {
    let (b, id, a, z) = two();
    b.store.done(&a.ctx(), &id, "Built it.").unwrap();
    b.store.handoff(&a.ctx(), &id, tried("A's.")).unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    for number in ["1", "2", "3", "4"] {
        b.store.handoff(&z.ctx(), &id, tried(number)).unwrap();
    }
    b.store.check(&z.ctx(), &id, false, "No.").unwrap();
    assert_eq!(said(&b, &id), ["", "4", "3", "2", "A's."]);
}

#[test]
fn a_passer_bys_note_takes_no_kept_place() {
    let (b, id, a, _) = two();
    b.store.handoff(&a.ctx(), &id, tried("Passing.")).unwrap();
    five_from_the_owner(&b, &id);
    assert_eq!(said(&b, &id), ["5", "4", "3", "2", "1"]);
}

#[test]
fn a_note_written_while_checking_is_never_the_workers() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.handoff(&z.ctx(), &id, tried("Looking.")).unwrap();
    // The checker has the work afterwards, and writes nothing by hand.
    set_status(&b, &id, "todo");
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    five_from_the_owner(&b, &id);
    assert_eq!(said(&b, &id), ["5", "4", "3", "2", "1"]);
}

/// A checker must not pass something it never saw.
#[test]
fn the_worker_cant_change_the_proof_while_it_is_checked() {
    let (b, _, a, z) = two();
    let id = issue_of(&b, "feature", &["first"]);
    work(&b, &id, &a);
    // While it waits and nobody checks, the worker still may.
    b.store.prove(&a.ctx(), &id, Some(1), "seen", None).unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    let before = view(&b, &id);
    for line in [Some(1), None] {
        let (code, message) = stood_down(b.store.prove(&a.ctx(), &id, line, "other", None));
        assert_eq!(code, StandDownCode::Claimed);
        assert!(message.contains("\"agent-b\" is checking"), "{message}");
        assert!(message.contains("comment"), "{message}");
    }
    assert_eq!(view(&b, &id), before);
    // The owner and the checker still may.
    b.store
        .prove(&owner_ctx(), &id, None, "from the owner", None)
        .unwrap();
    b.store
        .prove(&z.ctx(), &id, None, "from the checker", None)
        .unwrap();
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    b.store
        .prove(&a.ctx(), &id, Some(1), "again", None)
        .unwrap();
}

/// `check` allows that whoever holds the check may count as having worked on the
/// issue by then. It is still the checker, and may still show what it saw.
#[test]
fn the_checker_may_prove_even_if_it_counts_as_a_worker() {
    let (b, id, a, z) = two();
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    seed(
        &b,
        &format!(
            "INSERT INTO comments(issue_id, author, kind, body, at)
             VALUES(1, 'crew:{}', 'resolution', 'Mine too.', 0)",
            z.id
        ),
    );
    b.store
        .prove(&z.ctx(), &id, None, "What I saw.", None)
        .unwrap();
}

/// Who ended the latest claim, as an event's actor is written.
fn ended_by(b: &Bench) -> Option<String> {
    one(b, "SELECT ended_by FROM claims ORDER BY id DESC LIMIT 1")
}

/// An issue is finished, or a check gets its failing verdict, by whoever has the claim or
/// by somebody else. The claim ends in the same way both times. Only who did it tells an
/// agent that went on with its own doing from one that lost its claim and may still be at
/// work. That one hears it with its next answer.
#[test]
fn a_claim_that_somebody_else_finished_or_checked_was_lost() {
    let (b, id, a, z) = two();
    let hears = |agent: &Agent| {
        let notice = b.store.notice_for(agent.id).unwrap()?;
        b.store.told(agent.id, &notice).unwrap();
        Some(notice.line)
    };
    // The agent says that it is done. That is its own doing.
    assert_eq!(work(&b, &id, &a), needs_check("agent"));
    assert_eq!(last_reason(&b).as_deref(), Some("finished"));
    assert_eq!(ended_by(&b), Some(format!("crew:{}", a.id)));
    assert_eq!(hears(&a), None);
    // Another agent checks it, and the owner gives the verdict in its place.
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store
        .check_as_shown(&owner_ctx(), &id, false, "No", b.shown(&id).as_ref())
        .unwrap();
    assert_eq!(last_reason(&b).as_deref(), Some("checked"));
    assert_eq!(ended_by(&b).as_deref(), Some("owner"));
    let said = hears(&z).unwrap();
    assert_eq!(
        said,
        format!(
            "Your claim on {id} ended less than a minute ago: the work was sent back by the \
             owner. Nobody has to check it now."
        )
    );
    // The verdict of the one that checks is its own doing.
    assert_eq!(work(&b, &id, &a), needs_check("agent"));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, false, "No").unwrap();
    assert_eq!(ended_by(&b), Some(format!("crew:{}", z.id)));
    assert_eq!(hears(&z), None);
    // The owner finishes what an agent is at work on.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .mark_done(&owner_ctx(), &id, "It is fine.", b.shown(&id).as_ref())
        .unwrap();
    assert_eq!(last_reason(&b).as_deref(), Some("finished"));
    assert_eq!(ended_by(&b).as_deref(), Some("owner"));
    assert_eq!(
        hears(&a).unwrap(),
        format!(
            "Your claim on {id} ended less than a minute ago: the owner finished it. Stop \
             working on it."
        )
    );
    assert_eq!(hears(&z), None);
    // The one that passes a check finishes the issue itself.
    let other = b.issue("Another");
    assert_eq!(work(&b, &other, &a), needs_check("agent"));
    b.store.claim(&z.ctx(), &other, false, &[]).unwrap();
    b.store.check(&z.ctx(), &other, true, "Yes").unwrap();
    assert_eq!(ended_by(&b), Some(format!("crew:{}", z.id)));
    assert_eq!((hears(&z), hears(&a)), (None, None));
    // A row from before doesn't say who did it. Then nobody knows whether it was the agent
    // itself, and it hears only what is true either way.
    seed(&b, "UPDATE claims SET ended_by = NULL");
    // An old row alone makes no new notice. A refusal still explains the ending.
    let (_, said) = stood_down(b.store.unclaim(&a.ctx(), &id, None));
    assert!(said.contains(": the issue was finished. "), "{said}");
    let (_, said) = stood_down(b.store.unclaim(&z.ctx(), &id, None));
    assert!(said.contains(": the work was sent back. "), "{said}");
    // What Nonlinear ends by itself is nobody's doing.
    let third = b.issue("A third");
    b.store.claim(&a.ctx(), &third, false, &[]).unwrap();
    b.pass(QUIET + MINUTE);
    b.store.tick().unwrap();
    assert_eq!(ended_by(&b).as_deref(), Some("system"));
}

// ---- Where a check came from ----

fn sign_in(b: &Bench, a: &Agent, folder: &std::path::Path, run: Option<&str>) -> Agent {
    let on = SignOn {
        program: "test".into(),
        folder: folder.into(),
        worktree: None,
        external_id: run.map(Into::into),
        hooked: false,
        wrapped: false,
        take_over: true,
    };
    let session = b
        .store
        .sign_on(
            &Ctx {
                session: None,
                ..a.ctx()
            },
            on,
        )
        .unwrap();
    Agent {
        session,
        ..a.clone()
    }
}

fn mark(v: &IssueView) -> Option<&str> {
    v.comments.last().unwrap().check_mark.as_deref()
}

fn same_run(b: &Bench, id: &str, a: &Agent, z: &Agent) -> Agent {
    let a = sign_in(b, a, b.dir.path(), Some("one"));
    work(b, id, &a);
    let z = sign_in(b, z, b.dir.path(), Some("one"));
    b.store.claim(&z.ctx(), id, false, &[]).unwrap();
    z
}

#[test]
fn a_check_from_the_same_run_waits_for_the_owner() {
    let (b, _, a, z) = two();
    let id = issue_of(&b, "feature", &["Look here"]);
    let z = same_run(&b, &id, &a, &z);
    let at = one(&b, "SELECT max(id) FROM events");
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Looks good.").unwrap(),
        needs_check("owner")
    );
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "needs_check");
    assert_eq!(v.proof_level, "owner");
    assert!(v.owner_accepts && v.claim.is_none());
    assert_eq!(last_reason(&b).as_deref(), Some("checked"));
    assert!(v.done_means[0].met_at.is_none());
    assert_eq!(v.comments.last().unwrap().body, "Looks good.");
    assert_eq!(mark(&v), Some("from the same run as the work"));
    assert_eq!(
        b.store.changes_since(at).unwrap().issues,
        std::slice::from_ref(&id)
    );
    let lines = b.store.history(Some(&id), None, 10).unwrap();
    let line = lines.iter().find(|l| l.what == "check.pass").unwrap();
    assert!(
        line.after
            .as_deref()
            .unwrap()
            .contains("from the same run as the work")
    );
    assert_eq!(
        b.store.check(&owner_ctx(), &id, true, "Seen.").unwrap(),
        Outcome::Done
    );
    assert!(mark(&view(&b, &id)).is_none());
}

#[test]
fn a_check_from_the_same_run_can_send_work_back() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    assert_eq!(
        b.store.check(&z.ctx(), &id, false, "Try again.").unwrap(),
        Outcome::SentBack
    );
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "todo");
    assert!(v.claim.is_none());
    assert_eq!(mark(&v), Some("from the same run as the work"));
}

#[test]
fn a_pass_waits_when_only_an_earlier_run_was_shared() {
    let (b, id, a, z) = two();
    let folder = b.dir.path();
    let a = sign_in(&b, &a, folder, Some("shared"));
    work(&b, &id, &a);
    let z = sign_in(&b, &z, folder, Some("shared"));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    let place = |run: &str| {
        Spot::look_up(&Place {
            program: "test".into(),
            folder: folder.into(),
            worktree: None,
            session: Some(run.into()),
            program_run: None,
            settings: None,
        })
        .unwrap()
    };
    let said = b
        .store
        .report(&a.ctx(), "test", &place("shared"), Report::Cleared)
        .unwrap();
    assert!(said.known);
    assert_eq!(
        b.store.session_for(z.id, &place("checking")).unwrap(),
        Some(z.session.clone())
    );
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap(),
        needs_check("owner")
    );
    assert_eq!(mark(&view(&b, &id)), Some("from the same run as the work"));
}

#[test]
fn a_check_from_the_same_run_remembers_earlier_claims_and_sessions() {
    let (b, id, a, z) = two();
    let mut a = sign_in(&b, &a, b.dir.path(), Some("first"));
    for run in ["second", "third"] {
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        b.store.unclaim(&a.ctx(), &id, None).unwrap();
        b.store.sign_off(&a.ctx()).unwrap();
        a = sign_in(&b, &a, b.dir.path(), Some(run));
    }
    work(&b, &id, &a);
    let z = sign_in(&b, &z, &b.dir.path().join("crew-2"), Some("first"));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap(),
        needs_check("owner")
    );
    assert_eq!(mark(&view(&b, &id)), Some("from the same run as the work"));
}

#[test]
fn a_takeover_and_another_worker_keep_the_runs_of_both_workers() {
    for run in ["first", "last", "elsewhere"] {
        let (b, id, a, z) = two();
        let other = b.agent("agent-c", "family-z");
        let folder = b.dir.path();
        let a = sign_in(&b, &a, folder, Some("first"));
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        let next = sign_in(&b, &a, folder, Some("replacement"));
        assert_ne!(next.session, a.session);
        assert_eq!(last_reason(&b).as_deref(), Some("taken over"));
        let other = sign_in(&b, &other, folder, Some("last"));
        work(&b, &id, &other);
        for worker in [&next, &other] {
            own_work(b.store.claim(&worker.ctx(), &id, false, &[]));
        }
        let z = sign_in(&b, &z, folder, Some(run));
        let claim = b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        assert_eq!(claim.pass_waits, run != "elsewhere");
        let got = b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
        if run == "elsewhere" {
            assert_eq!(got, Outcome::Done);
            assert_eq!(
                mark(&view(&b, &id)),
                Some("from the same folder as the work")
            );
        } else {
            assert_eq!(got, needs_check("owner"));
        }
    }
}

#[test]
fn a_check_from_the_same_folder_counts_through_a_link_too() {
    let (b, id, a, z) = two();
    let link = b.dir.path().join("link");
    std::os::unix::fs::symlink(b.dir.path(), &link).unwrap();
    let a = sign_in(&b, &a, &link, Some("one"));
    work(&b, &id, &a);
    let z = sign_in(&b, &z, b.dir.path(), Some("two"));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap(),
        Outcome::Done
    );
    assert_eq!(
        mark(&view(&b, &id)),
        Some("from the same folder as the work")
    );
}

#[test]
fn a_check_from_an_unknown_run_and_folder_has_no_mark() {
    let (b, id, a, z) = two();
    seed(&b, "UPDATE sessions SET folder = ''");
    work(&b, &id, &a);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap(),
        Outcome::Done
    );
    let v = view(&b, &id);
    assert_eq!(mark(&v), None);
}

#[test]
fn a_check_from_the_same_run_can_count_when_the_owner_allows_it() {
    let (b, id, a, _) = two();
    let a = sign_in(&b, &a, b.dir.path(), Some("one"));
    work(&b, &id, &a);
    let edit: nonlinear_core::Edit = serde_json::from_value(serde_json::json!({
        "what": {"team": "TST"}, "changes": [{"field": "own_checks", "from": false, "to": true}]
    }))
    .unwrap();
    assert!(matches!(
        b.store.edit(&a.ctx(), std::slice::from_ref(&edit)),
        Err(CoreError::Forbidden(_))
    ));
    b.store.edit(&owner_ctx(), &[edit]).unwrap();
    assert!(!b.store.next(&a.ctx(), None, 0).unwrap().is_empty());
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&a.ctx(), &id, true, "Seen.").unwrap(),
        Outcome::Done
    );
    assert_eq!(mark(&view(&b, &id)), Some("from the same run as the work"));
    let id = b.issue("Another");
    work(&b, &id, &a);
    seed(&b, "UPDATE teams SET agents_check = 0");
    invalid(b.store.claim(&a.ctx(), &id, false, &[]));
    seed(
        &b,
        "UPDATE teams SET agents_check = 1; UPDATE issues SET proof_level = 'owner'",
    );
    forbidden(b.store.claim(&a.ctx(), &id, false, &[]));
}

#[test]
fn taking_back_a_check_from_the_same_run_restores_the_level_and_hides_the_mark() {
    for level in [None, Some("agent"), Some("checks")] {
        let (b, id, a, z) = two();
        let z = same_run(&b, &id, &a, &z);
        if let Some(level) = level {
            seed(&b, &format!("UPDATE issues SET proof_level = '{level}'"));
        }
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
        let pass = one(&b, "SELECT id FROM events WHERE kind = 'check.pass'");
        let undone = b.store.undo(&owner_ctx(), pass, None).unwrap();
        let v = view(&b, &id);
        assert_eq!(v.own_proof_level.as_deref(), level);
        assert_eq!(v.status_kind, "needs_check");
        assert!(v.claim.is_none());
        assert_eq!(v.comments.len(), 1);
        assert!(mark(&v).is_none());
        b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
        let v = view(&b, &id);
        assert_eq!(v.proof_level, "owner");
        assert_eq!(mark(&v), Some("from the same run as the work"));
    }
}

#[test]
fn a_check_from_a_run_that_ended_and_started_elsewhere_still_waits() {
    let (b, id, a, z) = two();
    let a = sign_in(&b, &a, b.dir.path(), Some("one"));
    work(&b, &id, &a);
    let place = Spot::look_up(&Place {
        program: "test".into(),
        folder: b.dir.path().into(),
        worktree: None,
        session: Some("one".into()),
        program_run: None,
        settings: None,
    })
    .unwrap();
    let ctx = Ctx {
        session: None,
        ..a.ctx()
    };
    assert!(
        b.store
            .report(&ctx, "test", &place, Report::Ended)
            .unwrap()
            .known
    );
    let left: i64 = one(
        &b,
        "SELECT count(*) FROM sessions WHERE external_id = 'one'",
    );
    assert_eq!(left, 0);
    let z = sign_in(&b, &z, &b.dir.path().join("crew-2"), Some("one"));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap(),
        needs_check("owner")
    );
}

#[test]
fn a_check_from_a_run_first_named_during_the_work_still_waits() {
    let (b, id, a, z) = two();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let place = Spot::look_up(&Place {
        program: "test".into(),
        folder: b.dir.path().join("crew-1"),
        worktree: None,
        session: Some("one".into()),
        program_run: None,
        settings: None,
    })
    .unwrap();
    assert_eq!(
        b.store.session_for(a.id, &place).unwrap(),
        Some(a.session.clone())
    );
    b.store.done(&a.ctx(), &id, "Built.").unwrap();
    let z = sign_in(&b, &z, &b.dir.path().join("crew-2"), Some("one"));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap(),
        needs_check("owner")
    );
}

#[test]
fn work_without_a_claim_keeps_its_run_and_folder() {
    for how in ["done", "resolve", "handoff"] {
        for same in [true, false] {
            let (b, id, a, z) = two();
            let a = sign_in(&b, &a, b.dir.path(), Some("one"));
            match how {
                "done" => {
                    b.store.done(&a.ctx(), &id, "Built.").unwrap();
                }
                "resolve" => b.store.resolve(&a.ctx(), &id, "So.").unwrap(),
                _ => b.store.handoff(&a.ctx(), &id, notes("Next")).unwrap(),
            }
            if how != "done" {
                set_status(&b, &id, "needs_check");
            }
            let run = if same { "one" } else { "two" };
            let z = sign_in(&b, &z, b.dir.path(), Some(run));
            b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
            let got = b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
            let (expected, where_from) = if same {
                (needs_check("owner"), "from the same run as the work")
            } else {
                (Outcome::Done, "from the same folder as the work")
            };
            assert_eq!(got, expected, "{how}");
            assert_eq!(mark(&view(&b, &id)), Some(where_from), "{how}");
        }
    }
}

#[test]
fn a_run_given_only_by_a_hook_leaves_the_claim_with_the_shift() {
    check_after_a_hook_guessed_wrong(false, false);
}

#[test]
fn a_run_given_only_by_a_hook_leaves_an_ended_claim_too() {
    check_after_a_hook_guessed_wrong(true, false);
}

#[test]
fn a_takeover_forgets_a_guess_on_the_ended_shift() {
    check_after_a_hook_guessed_wrong(true, true);
}

fn check_after_a_hook_guessed_wrong(ended: bool, take_over: bool) {
    let (b, id, a, z) = two();
    b.store.sign_off(&a.ctx()).unwrap();
    b.store.sign_off(&z.ctx()).unwrap();
    let folder = b.dir.path();
    let hook = |run: &str, report| {
        let place = Spot::look_up(&Place {
            program: "test".into(),
            folder: folder.into(),
            worktree: None,
            session: Some(run.into()),
            program_run: None,
            settings: None,
        })
        .unwrap();
        let ctx = Ctx {
            session: None,
            ..z.ctx()
        };
        assert!(b.store.report(&ctx, "test", &place, report).unwrap().known);
        place
    };
    let first = hook("zero", Report::Started(Start::New));
    let session = b.store.session_for(z.id, &first).unwrap().unwrap();
    let worker = Agent {
        session,
        ..z.clone()
    };
    b.store.claim(&worker.ctx(), &id, false, &[]).unwrap();
    hook("zero", Report::Ended);
    hook("one", Report::Started(Start::New));
    if ended {
        set_status(&b, &id, "needs_check");
        assert!(view(&b, &id).claim.is_none());
    }
    if take_over {
        let next = sign_in(&b, &z, folder, Some("other"));
        assert_ne!(next.session, worker.session);
    }
    let a = sign_in(&b, &a, folder, Some("one"));
    if !ended {
        hook("two", Report::Started(Start::New));
        b.store.done(&worker.ctx(), &id, "Built.").unwrap();
    }
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&a.ctx(), &id, true, "Seen.").unwrap(),
        Outcome::Done
    );
    assert_eq!(
        mark(&view(&b, &id)),
        Some("from the same folder as the work")
    );
}

#[test]
fn accepting_a_verdict_ends_the_loan() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    b.store.check(&owner_ctx(), &id, true, "Accepted.").unwrap();
    set_status(&b, &id, "todo");
    assert_eq!(view(&b, &id).own_proof_level, None);
}

#[test]
fn adding_the_owners_label_during_the_wait_keeps_the_owners_level() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    b.store.check(&owner_ctx(), &id, true, "Accepted.").unwrap();
    set_status(&b, &id, "todo");
    assert_eq!(view(&b, &id).own_proof_level.as_deref(), Some("owner"));
}

#[test]
fn moving_to_done_ends_the_loan_and_keeps_checks() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    seed(&b, "UPDATE issues SET proof_level = 'checks'");
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    set_status(&b, &id, "done");
    set_status(&b, &id, "todo");
    assert_eq!(view(&b, &id).own_proof_level.as_deref(), Some("checks"));
}

#[test]
fn choosing_owner_during_the_loan_keeps_that_level() {
    for times in 0..=2 {
        let (b, id, a, z) = two();
        let z = same_run(&b, &id, &a, &z);
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
        let owner = || {
            let from = view(&b, &id).own_proof_level;
            set(
                &b,
                &id,
                Field::ProofLevel,
                serde_json::json!(from),
                "owner".into(),
            )
            .unwrap()
        };
        let mut events = owner();
        assert_eq!(events.len(), 1);
        assert!(owner().is_empty());
        for _ in 0..times {
            events = b.store.undo(&owner_ctx(), events[0], None).unwrap().events;
        }
        set_status(&b, &id, "todo");
        let expected = (times != 1).then_some("owner");
        assert_eq!(view(&b, &id).own_proof_level.as_deref(), expected);
    }
}

#[test]
fn taking_back_the_verdict_leaves_the_owners_later_choice() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let pass = one(&b, "SELECT id FROM events WHERE kind = 'check.pass'");
    set(&b, &id, Field::ProofLevel, Value::Null, "owner".into()).unwrap();
    let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
    let v = view(&b, &id);
    assert!(mark(&v).is_none());
    assert_eq!(v.own_proof_level.as_deref(), Some("owner"));
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    set_status(&b, &id, "todo");
    assert_eq!(view(&b, &id).own_proof_level.as_deref(), Some("owner"));
}

#[test]
fn sending_work_back_ends_only_the_wait_for_that_verdict() {
    for again in [false, true] {
        for by_hand in [false, true] {
            for level in [None, Some("agent"), Some("checks")] {
                let (b, id, a, z) = two();
                let c = b.agent("agent-c", "family-w");
                let z = same_run(&b, &id, &a, &z);
                if let Some(level) = level {
                    seed(&b, &format!("UPDATE issues SET proof_level = '{level}'"));
                }
                b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
                if again {
                    let pass = one(&b, "SELECT id FROM events WHERE kind = 'check.pass'");
                    let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
                    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
                }
                let at: i64 = one(&b, "SELECT max(id) FROM events");
                if by_hand {
                    set_status(&b, &id, "todo");
                } else {
                    b.store
                        .check(&owner_ctx(), &id, false, "Try again.")
                        .unwrap();
                }
                let v = view(&b, &id);
                assert_eq!(
                    v.own_proof_level.as_deref(),
                    level.map(|_| "agent"),
                    "{again} {by_hand}"
                );
                assert_eq!(
                    b.store
                        .history(Some(&id), None, 20)
                        .unwrap()
                        .iter()
                        .any(|l| l.event > at && l.what == "issue.proof_level"),
                    by_hand && level == Some("checks")
                );
                let a = sign_in(&b, &a, b.dir.path(), Some("two"));
                work(&b, &id, &a);
                b.store.claim(&c.ctx(), &id, false, &[]).unwrap();
            }
        }
    }
}

#[test]
fn own_checks_also_lets_the_workers_family_check() {
    let (b, id, a, _z) = two();
    let c = b.agent("agent-c", "family-x");
    work(&b, &id, &a);
    own_work(b.store.claim(&c.ctx(), &id, false, &[]));
    seed(&b, "UPDATE teams SET own_checks = 1");
    assert!(!b.store.next(&c.ctx(), None, 0).unwrap().is_empty());
    b.store.claim(&c.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&c.ctx(), &id, true, "Seen.").unwrap(),
        Outcome::Done
    );
}

#[test]
fn a_worker_checking_elsewhere_is_still_named_as_the_worker() {
    let (b, id, a, _) = two();
    seed(&b, "UPDATE teams SET own_checks = 1");
    let a = sign_in(&b, &a, b.dir.path(), Some("one"));
    work(&b, &id, &a);
    let a = sign_in(&b, &a, &b.dir.path().join("crew-2"), Some("two"));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&a.ctx(), &id, true, "Seen.").unwrap(),
        Outcome::Done
    );
    assert_eq!(
        mark(&view(&b, &id)),
        Some("checked by the agent that did the work")
    );
}

#[test]
fn a_pass_that_waits_for_the_owner_has_one_line_until_taken_back() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    let waiting = || {
        let lines = b
            .store
            .inbox(nonlinear_core::InboxFilter::Everything, None, 10)
            .unwrap()
            .lines;
        assert_eq!(b.store.numbers().unwrap().waiting as usize, lines.len());
        lines
    };
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let pass = one(&b, "SELECT id FROM events WHERE kind = 'check.pass'");
    let first = waiting();
    assert_eq!(first.len(), 1);
    assert_eq!(first[0].kind, nonlinear_core::InboxKind::NeedsYourCheck);
    assert_eq!(first[0].by.as_deref(), Some("agent-b"));
    assert_eq!(first[0].text.as_deref(), Some("Seen."));
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), 1);
    let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
    assert!(waiting().is_empty());
    assert!(b.store.worth_a_notice(0, 10).unwrap().is_empty());
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(waiting()[0].id, first[0].id);
    b.store.check(&owner_ctx(), &id, true, "Accepted.").unwrap();
    assert!(b.store.worth_a_notice(0, 10).unwrap().is_empty());
}

#[test]
fn undo_names_the_waiting_verdict_and_leaves_the_status_alone() {
    for finished in [false, true] {
        let (b, id, a, z) = two();
        let z = same_run(&b, &id, &a, &z);
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
        let pass = one(&b, "SELECT id FROM events WHERE kind = 'check.pass'");
        if finished {
            b.store.check(&owner_ctx(), &id, true, "Accepted.").unwrap();
        }
        let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
        let mut expected = format!("Took back agent-b's check of {id}.");
        if !finished {
            expected.push_str(" It waits for a check as before.");
        }
        assert_eq!(back.message, expected);
        let again = b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
        assert_eq!(again.message, format!("Put back agent-b's check of {id}."));
    }
}

#[test]
fn a_later_owner_rule_still_belongs_to_the_team() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    b.store
        .check(&owner_ctx(), &id, false, "Try again.")
        .unwrap();
    seed(&b, r#"UPDATE teams SET proof_rules = '{"*":"owner"}'"#);
    let a = sign_in(&b, &a, b.dir.path(), Some("two"));
    assert_eq!(work(&b, &id, &a), needs_check("owner"));
    b.store
        .check(&owner_ctx(), &id, false, "Try again.")
        .unwrap();
    assert_eq!(view(&b, &id).own_proof_level, None);
}

#[test]
fn waiting_ends_when_the_move_to_a_check_is_undone() {
    use common::edits::{drag, status};
    let (b, id, a, z) = two();
    let a = sign_in(&b, &a, b.dir.path(), Some("one"));
    b.store.resolve(&a.ctx(), &id, "Built.").unwrap();
    let moved = drag(&b, &id, status(&b, "TST", "needs_check"), None).unwrap();
    let z = sign_in(&b, &z, b.dir.path(), Some("one"));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    assert!(view(&b, &id).owner_accepts);
    let back = b.store.undo(&owner_ctx(), moved[0], None).unwrap();
    assert_eq!(view(&b, &id).own_proof_level, None);
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert!(view(&b, &id).owner_accepts);
}

#[test]
fn putting_a_verdict_back_only_lends_the_level_while_waiting() {
    for kind in ["todo", "done"] {
        let (b, id, a, z) = two();
        let z = same_run(&b, &id, &a, &z);
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
        let back = b
            .store
            .undo(&owner_ctx(), common::newest_event(&b), None)
            .unwrap();
        set_status(&b, &id, kind);
        b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
        let v = view(&b, &id);
        assert_eq!(v.status_kind, kind);
        assert_eq!(v.own_proof_level, None);
        assert_eq!(mark(&v), Some("from the same run as the work"));
    }
}

#[test]
fn taking_back_both_the_verdict_and_the_choice_restores_the_old_level() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let pass = common::newest_event(&b);
    let choice = set(&b, &id, Field::ProofLevel, Value::Null, "owner".into()).unwrap();
    b.store.undo(&owner_ctx(), pass, None).unwrap();
    assert!(view(&b, &id).owner_accepts);
    let back = b.store.undo(&owner_ctx(), choice[0], None).unwrap();
    assert_eq!(view(&b, &id).own_proof_level, None);
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert!(view(&b, &id).owner_accepts);
}

#[test]
fn a_workers_proof_without_a_claim_keeps_its_new_run() {
    for line in [None, Some(1)] {
        let (b, _, a, z) = two();
        let id = issue_of(&b, "feature", &["One"]);
        let a = sign_in(&b, &a, b.dir.path(), Some("first"));
        work(&b, &id, &a);
        let a = sign_in(&b, &a, b.dir.path(), Some("next"));
        b.store
            .prove(&a.ctx(), &id, line, "It works.", None)
            .unwrap();
        let z = sign_in(&b, &z, b.dir.path(), Some("next"));
        let check = b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        assert!(check.pass_waits);
        assert_eq!(
            b.store.check(&z.ctx(), &id, true, "Seen.").unwrap(),
            needs_check("owner")
        );
    }
}

#[test]
fn undoing_a_move_cannot_put_back_a_verdict_taken_back_since() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let pass = common::newest_event(&b);
    set_status(&b, &id, "todo");
    let moved = common::newest_event(&b);
    let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
    b.store.undo(&owner_ctx(), moved, None).unwrap();
    let v = view(&b, &id);
    assert_eq!(v.status_kind, "needs_check");
    assert!(!v.owner_accepts);
    assert_eq!(v.own_proof_level, None);
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert!(view(&b, &id).owner_accepts);
}

#[test]
fn unclaimed_proof_from_somebody_else_is_not_work() {
    let (b, id, a, z) = two();
    let a = sign_in(&b, &a, b.dir.path(), Some("one"));
    work(&b, &id, &a);
    let z = sign_in(&b, &z, b.dir.path(), Some("two"));
    b.store.prove(&z.ctx(), &id, None, "Seen.", None).unwrap();
    let claim = b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert!(!claim.pass_waits);
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Good.").unwrap(),
        Outcome::Done
    );
}

#[test]
fn a_waiting_verdict_leaves_the_chosen_level_alone() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let v = view(&b, &id);
    assert!(v.owner_accepts);
    assert_eq!(v.own_proof_level, None);
    assert!(history(&b, "issue.proof_level").is_empty());
    set(&b, &id, Field::ProofLevel, Value::Null, "agent".into()).unwrap();
    let v = view(&b, &id);
    assert_eq!(v.own_proof_level.as_deref(), Some("agent"));
    assert_eq!(v.proof_level, "owner");
    assert!(v.owner_accepts);
    assert_eq!(history(&b, "issue.proof_level").len(), 1);
}

#[test]
fn moving_back_by_hand_restores_a_waiting_verdict() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    for kind in ["todo", "done"] {
        set_status(&b, &id, kind);
        assert!(!view(&b, &id).owner_accepts);
        set_status(&b, &id, "needs_check");
        assert!(view(&b, &id).owner_accepts);
    }
    b.store.check(&owner_ctx(), &id, true, "Accepted.").unwrap();
    set_status(&b, &id, "needs_check");
    assert!(!view(&b, &id).owner_accepts);
}

#[test]
fn a_waiting_check_and_its_undo_stay_put_in_the_trash() {
    use common::bin::{put_back, trash};
    use nonlinear_core::TrashKind;

    for (comment_in_trash, again) in [(true, false), (true, true), (false, true), (false, false)] {
        let (b, id, a, z) = two();
        let z = same_run(&b, &id, &a, &z);
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
        let mut event = common::newest_event(&b);
        if comment_in_trash {
            trash(
                &b,
                TrashKind::Comment,
                view(&b, &id).comments.last().unwrap().id,
            );
        }
        if again {
            event = b.store.undo(&owner_ctx(), event, None).unwrap().events[0];
        }
        let line = || {
            b.store
                .history(None, None, 20)
                .unwrap()
                .into_iter()
                .find(|line| line.event == event)
                .unwrap()
        };
        assert!(line().can_undo);
        trash(&b, TrashKind::Issue, &id);
        let at = common::newest_event(&b);
        let shown = line();
        let result = b.store.undo(&owner_ctx(), event, None);
        assert_eq!(
            result.unwrap_err().to_string(),
            format!("{id} is in the trash.")
        );
        assert!(!shown.can_undo);
        assert_eq!(shown.why_not, Some(format!("{id} is in the trash.")));
        assert_eq!(common::newest_event(&b), at);
        put_back(&b, TrashKind::Issue, &id);
        assert!(line().can_undo);
        b.store.undo(&owner_ctx(), event, None).unwrap();
        assert_eq!(line().undone_by.as_deref(), Some("owner"));
        assert_eq!(view(&b, &id).owner_accepts, again);
    }
}

#[test]
fn a_waiting_check_names_the_checker_even_after_emptying() {
    use common::bin::{empty, trash};
    use nonlinear_core::TrashKind;
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    let checker = || view(&b, &id).waiting_check_by;
    assert_eq!(checker(), None);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let pass = common::newest_event(&b);
    assert_eq!(checker().as_deref(), Some("agent-b"));
    let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
    assert_eq!(checker(), None);
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    let comment = view(&b, &id).comments.last().unwrap().id;
    trash(&b, TrashKind::Comment, comment);
    b.store.rename_crew(&owner_ctx(), z.id, "agent-c").unwrap();
    empty(&b, &[(TrashKind::Comment, &comment)]);
    assert_eq!(checker().as_deref(), Some("agent-c"));
    set_status(&b, &id, "todo");
    assert_eq!(checker(), None);
    set_status(&b, &id, "needs_check");
    assert_eq!(checker().as_deref(), Some("agent-c"));
    b.store.check(&owner_ctx(), &id, true, "Accepted.").unwrap();
    assert_eq!(checker(), None);
}

#[test]
fn the_comment_of_a_waiting_check_still_came_along_in_the_trash() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let comment = one(&b, "SELECT max(id) FROM events WHERE kind = 'comment.add'");
    common::bin::trash(&b, nonlinear_core::TrashKind::Issue, &id);
    let why = b.store.undo(&owner_ctx(), comment, None).unwrap_err();
    assert_eq!(
        why.to_string(),
        "This only came with another change. Take that one back, and this goes with it."
    );
}

#[test]
fn undo_and_redo_of_a_waiting_check_hold_after_moving_its_comment_by_hand() {
    use common::bin::put_back;
    use nonlinear_core::TrashKind;

    let line = |b: &Bench, event| {
        b.store
            .history(None, None, 30)
            .unwrap()
            .into_iter()
            .find(|line| line.event == event)
            .unwrap()
    };

    // Case A: redo after manually restoring the comment from the trash.
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let pass = common::newest_event(&b);
    let comment = view(&b, &id).comments.last().unwrap().id;
    let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
    assert!(!view(&b, &id).owner_accepts);
    put_back(&b, TrashKind::Comment, comment);
    assert!(!view(&b, &id).owner_accepts);
    assert!(line(&b, back.events[0]).can_undo);
    let again = b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(again.message, format!("Put back agent-b's check of {id}."));
    assert!(view(&b, &id).owner_accepts);
    assert_eq!(view(&b, &id).waiting_check_by.as_deref(), Some("agent-b"));
    assert!(view(&b, &id).comments.iter().any(|c| c.id == comment));
    // Taking back that redo leaves the comment outside, where the owner put it.
    assert!(line(&b, again.events[0]).can_undo);
    let back_again = b.store.undo(&owner_ctx(), again.events[0], None).unwrap();
    assert_eq!(
        back_again.message,
        format!("Took back agent-b's check of {id}. It waits for a check as before.")
    );
    assert!(!view(&b, &id).owner_accepts);
    assert!(view(&b, &id).comments.iter().any(|c| c.id == comment));
}

#[test]
fn undoing_a_redone_waiting_check_holds_after_trashing_its_comment_by_hand() {
    use common::bin::{empty, trash};
    use nonlinear_core::TrashKind;

    let line = |b: &Bench, event| {
        b.store
            .history(None, None, 30)
            .unwrap()
            .into_iter()
            .find(|line| line.event == event)
            .unwrap()
    };

    // Case B: undo after redo and then manually trashing the comment.
    {
        let (b, id, a, z) = two();
        let z = same_run(&b, &id, &a, &z);
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
        let pass = common::newest_event(&b);
        let comment = view(&b, &id).comments.last().unwrap().id;
        let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
        let again = b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
        assert!(view(&b, &id).owner_accepts);
        trash(&b, TrashKind::Comment, comment);
        assert!(view(&b, &id).owner_accepts);
        assert!(line(&b, again.events[0]).can_undo);
        let back_again = b.store.undo(&owner_ctx(), again.events[0], None).unwrap();
        assert_eq!(
            back_again.message,
            format!("Took back agent-b's check of {id}. It waits for a check as before.")
        );
        assert!(!view(&b, &id).owner_accepts);
        assert!(view(&b, &id).waiting_check_by.is_none());
        assert!(view(&b, &id).comments.iter().all(|c| c.id != comment));
        // Redoing that keeps the comment in the trash and restores the wait.
        assert!(line(&b, back_again.events[0]).can_undo);
        let once_more = b
            .store
            .undo(&owner_ctx(), back_again.events[0], None)
            .unwrap();
        assert_eq!(
            once_more.message,
            format!("Put back agent-b's check of {id}.")
        );
        assert!(view(&b, &id).owner_accepts);
        assert_eq!(view(&b, &id).waiting_check_by.as_deref(), Some("agent-b"));
    }

    // Emptying the comment out of the trash takes the offer away too.
    {
        let (b, id, a, z) = two();
        let z = same_run(&b, &id, &a, &z);
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
        let pass = common::newest_event(&b);
        let comment = view(&b, &id).comments.last().unwrap().id;
        let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
        empty(&b, &[(TrashKind::Comment, &comment)]);
        assert!(!line(&b, back.events[0]).can_undo);
        assert!(b.store.undo(&owner_ctx(), back.events[0], None).is_err());
    }
}

#[test]
fn moving_to_another_worktree_during_a_claim_marks_a_later_check_from_there() {
    let (b, id, a, z) = two();
    let work_a = b.dir.path().join("wt-a");
    let work_b = b.dir.path().join("wt-b");
    std::fs::create_dir_all(&work_a).unwrap();
    std::fs::create_dir_all(&work_b).unwrap();
    let on = SignOn {
        program: "test".into(),
        folder: work_a.clone(),
        worktree: Some(work_a),
        external_id: None,
        hooked: false,
        wrapped: false,
        take_over: true,
    };
    let session = b
        .store
        .sign_on(
            &Ctx {
                session: None,
                ..a.ctx()
            },
            on,
        )
        .unwrap();
    let a = Agent { session, ..a };
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let moved = Spot::look_up(&Place {
        program: "test".into(),
        folder: work_b.clone(),
        worktree: Some(work_b.clone()),
        session: None,
        program_run: None,
        settings: None,
    })
    .unwrap();
    b.store.asked_from(&a.session, &moved).unwrap();
    b.store.handoff(&a.ctx(), &id, notes("Moved here")).unwrap();
    b.store.unclaim(&a.ctx(), &id, Some("Done here")).unwrap();
    set_status(&b, &id, "needs_check");
    let z = sign_in(&b, &z, &work_b, Some("check-run"));
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap(),
        Outcome::Done
    );
    assert_eq!(
        mark(&view(&b, &id)),
        Some("from the same folder as the work")
    );
}

/// Work on one issue, and a look after another one from another folder in between. The first
/// one was only worked on where it was.
#[test]
fn a_folder_counts_only_for_the_issue_that_the_agent_spoke_about_there() {
    // What the agent says of the first issue while it is in the other folder.
    for said in ["nothing", "handoff", "proof"] {
        let (b, first, a, z) = two();
        let second = b.issue("Another");
        let (work_a, work_b) = (b.dir.path().join("wt-a"), b.dir.path().join("wt-b"));
        for folder in [&work_a, &work_b] {
            std::fs::create_dir_all(folder).unwrap();
        }
        let goes_to = |a: &Agent, folder: &std::path::Path| {
            let place = Spot::look_up(&Place {
                program: "test".into(),
                folder: folder.into(),
                worktree: Some(folder.into()),
                session: None,
                program_run: None,
                settings: None,
            });
            b.store.asked_from(&a.session, &place.unwrap()).unwrap();
        };
        let on = SignOn {
            program: "test".into(),
            folder: work_a.clone(),
            worktree: Some(work_a.clone()),
            external_id: None,
            hooked: false,
            wrapped: false,
            take_over: true,
        };
        let ctx = Ctx {
            session: None,
            ..a.ctx()
        };
        let session = b.store.sign_on(&ctx, on).unwrap();
        let a = Agent { session, ..a };
        b.store.claim(&a.ctx(), &first, false, &[]).unwrap();
        goes_to(&a, &work_b);
        b.store.claim(&a.ctx(), &second, false, &[]).unwrap();
        match said {
            "handoff" => b.store.handoff(&a.ctx(), &first, notes("Next")).unwrap(),
            "proof" => {
                b.store
                    .prove(&a.ctx(), &first, None, "It works.", None)
                    .unwrap();
            }
            _ => {}
        }
        b.store
            .unclaim(&a.ctx(), &second, Some("Not mine"))
            .unwrap();
        goes_to(&a, &work_a);
        b.store.done(&a.ctx(), &first, "Built it.").unwrap();
        set_status(&b, &first, "needs_check");
        let z = sign_in(&b, &z, &work_b, Some("check-run"));
        b.store.claim(&z.ctx(), &first, false, &[]).unwrap();
        b.store.check(&z.ctx(), &first, true, "Seen.").unwrap();
        let expected = (said != "nothing").then_some("from the same folder as the work");
        assert_eq!(mark(&view(&b, &first)), expected, "{said}");
    }
}

/// A check taken back twice, by two of its lines: the second one finds nothing to do.
#[test]
fn an_undo_that_finds_the_check_as_it_wants_it_changes_nothing() {
    let (b, id, a, z) = two();
    let z = same_run(&b, &id, &a, &z);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let pass = common::newest_event(&b);
    let undo = |event| b.store.undo(&owner_ctx(), event, None).unwrap();
    let back = undo(pass);
    let again = undo(back.events[0]);
    assert!(view(&b, &id).owner_accepts);
    let back_again = undo(pass);
    assert!(!view(&b, &id).owner_accepts);
    // The line that put it back still offers Undo.
    let offered = b.store.history(None, None, 30).unwrap();
    assert!(
        offered
            .iter()
            .any(|line| line.event == again.events[0] && line.can_undo)
    );
    let at = common::newest_event(&b);
    let said = undo(again.events[0]);
    assert_eq!(
        said.message,
        "It is as it was before already, so nothing changed."
    );
    assert!(said.events.is_empty() && said.had.is_empty());
    assert_eq!(common::newest_event(&b), at);
    assert!(!view(&b, &id).owner_accepts);
    // The newest line still puts it back.
    undo(back_again.events[0]);
    assert!(view(&b, &id).owner_accepts);
}
