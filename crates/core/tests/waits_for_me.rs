//! New work can wait. What has already started can go on.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::asked::{undo, undo_anyway};
use common::edits::set;
use common::{newest_event, question, seed};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Field, NextKind, TrashKind};
use serde_json::json;

fn limit(b: &Bench, n: Option<u32>) {
    b.store.set_waits_for_me(&owner_ctx(), n).unwrap();
}

#[test]
fn with_no_limit_nothing_changes() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Something new");
    b.store.system_notice("Please look.").unwrap();
    let next = || b.store.next(&a.ctx(), None, 0).unwrap();
    let before = next();
    assert_eq!(before[0].issue.id, id);
    limit(&b, Some(1));
    assert!(next().is_empty());
    limit(&b, None);
    assert_eq!(next(), before);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
}

#[test]
fn at_the_limit_next_offers_checks_mends_and_answers_and_no_new_issue() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    let new = b.issue("New work");
    let check = b.issue("Check this");
    let mend = b.issue("Sent back");
    for id in [&check, &mend] {
        b.store.claim(&z.ctx(), id, false, &[]).unwrap();
        b.store.done(&z.ctx(), id, "Built it.").unwrap();
    }
    b.store
        .check(&owner_ctx(), &mend, false, "Try again.")
        .unwrap();
    let answered = b.issue("Answered");
    let ask = b.store.ask(&a.ctx(), question(&answered)).unwrap();
    b.store.answer(&owner_ctx(), ask, "Left.").unwrap();
    b.store.system_notice("Please look.").unwrap();
    limit(&b, Some(1));
    let next = b.store.next(&a.ctx(), None, 0).unwrap();
    assert_eq!(
        next.iter().map(|one| &one.issue.id).collect::<Vec<_>>(),
        [&answered, &check, &mend]
    );
    assert_eq!(next[0].why, NextKind::Answered);
    assert_eq!(next[1].why, NextKind::Check);
    for id in [&answered, &check, &mend] {
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
    }
    assert!(b.store.claim(&a.ctx(), &new, true, &[]).is_err());

    // An old answer and an old failure are no way to start fresh work.
    b.store.unclaim(&a.ctx(), &answered, None).unwrap();
    b.store.done(&a.ctx(), &mend, "Fixed it.").unwrap();
    b.store
        .check(&owner_ctx(), &mend, true, "Looks good.")
        .unwrap();
    b.store.set_status(&owner_ctx(), &mend, "todo").unwrap();
    assert!(b.store.next(&a.ctx(), None, 0).unwrap().is_empty());
    for id in [&answered, &mend] {
        assert!(matches!(
            b.store.claim(&a.ctx(), id, false, &[]),
            Err(CoreError::StandDown { .. })
        ));
    }
}

#[test]
fn what_the_owner_gives_by_hand_always_starts() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mine = b.issue("Already mine");
    let given = b.issue("Given by hand");
    b.store.claim(&a.ctx(), &mine, false, &[]).unwrap();
    limit(&b, Some(0));
    let refusal = b.store.claim(&a.ctx(), &given, false, &[]).unwrap_err();
    assert!(matches!(refusal, CoreError::StandDown { .. }));
    assert!(refusal.to_string().contains("owner"));
    b.store
        .end_claim(&owner_ctx(), &given, Some(a.id), None)
        .unwrap();
    for id in [&mine, &given] {
        assert!(
            b.store
                .claim(&a.ctx(), id, false, &[])
                .unwrap()
                .already_yours
        );
        b.store.done(&a.ctx(), id, "Built it.").unwrap();
    }
}

#[test]
fn one_look_frees_one() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("New work");
    let needs = b.issue("Only the owner may check this");
    set(&b, &needs, Field::ProofLevel, json!(null), json!("owner")).unwrap();
    b.store.done(&a.ctx(), &needs, "Built it.").unwrap();
    let asked = b.issue("A question");
    let ask = b.store.ask(&a.ctx(), question(&asked)).unwrap();
    limit(&b, Some(2));
    let free = || {
        b.store
            .next(&a.ctx(), None, 0)
            .unwrap()
            .iter()
            .any(|one| one.issue.id == id)
    };
    assert!(!free());
    b.store
        .trash(&owner_ctx(), TrashKind::Issue, &asked)
        .unwrap();
    assert!(free());
    b.store
        .put_back(&owner_ctx(), TrashKind::Issue, &asked)
        .unwrap();
    assert!(!free());
    b.store.answer(&owner_ctx(), ask, "Right.").unwrap();
    assert!(free());
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
}

#[test]
fn the_top_of_waiting_on_you_says_how_many_agents_it_holds() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    let id = b.issue("Two questions");
    let ask = b.store.ask(&a.ctx(), question(&id)).unwrap();
    let mut another = question(&id);
    another.question = "Where?".into();
    b.store.ask(&z.ctx(), another).unwrap();
    b.store.system_notice("Please look.").unwrap();
    let waiting = || b.store.waiting_on_you().unwrap();
    assert_eq!(waiting().waits_for_me, None);
    assert_eq!((waiting().waiting, waiting().held_agents), (3, 0));
    limit(&b, Some(3));
    assert_eq!(waiting().held_agents, 2);
    let next = b.store.next_with_hold(&a.ctx(), None, 0).unwrap();
    assert_eq!(next.held.unwrap().waiting, waiting().waiting);
    b.store
        .report_answer(&a.ctx(), &ask.to_string(), None)
        .unwrap();
    assert_eq!((waiting().waiting, waiting().held_agents), (2, 0));
    b.store.reject_report(&owner_ctx(), ask).unwrap();
    assert_eq!(waiting().held_agents, 2);
}

#[test]
fn only_the_owner_sets_the_limit_and_can_take_it_back() {
    use common::asked::lines_after;
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let at = newest_event(&b);
    assert!(matches!(
        b.store.set_waits_for_me(&a.ctx(), Some(6)),
        Err(CoreError::Forbidden(_))
    ));
    let set = |n| b.store.set_waits_for_me(&owner_ctx(), n).unwrap();
    let first = set(Some(6))[0];
    assert!(set(Some(6)).is_empty());
    let lines = lines_after(&b, at);
    assert_eq!(lines.len(), 1);
    assert!(lines[0].can_undo);
    assert_eq!(lines[0].before.as_deref(), Some("No limit"));
    assert_eq!(lines[0].after.as_deref(), Some("6"));
    assert!(
        b.store
            .changes_since(at)
            .unwrap()
            .parts
            .contains(&nonlinear_core::Part::Asks)
    );
    set(Some(0));
    let back = undo_anyway(&b, first).unwrap();
    assert_eq!(b.store.waiting_on_you().unwrap().waits_for_me, None);
    undo(&b, back.events[0]).unwrap();
    assert_eq!(b.store.waiting_on_you().unwrap().waits_for_me, Some(0));
}

#[test]
fn no_limit_needs_no_extra_query_to_offer_or_take_work() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("New work");
    let read = common::listen_to_reading(&b);
    b.store.next(&a.ctx(), None, 0).unwrap();
    let write = common::listen_to_writing(&b);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    for heard in [read, write] {
        let statements = heard.lock().unwrap();
        assert!(statements.iter().any(|sql| sql.contains("FROM sessions")));
        for sql in statements.iter() {
            assert!(
                !sql.contains("waits_for_me") || sql.contains("FROM sessions"),
                "{sql}"
            );
            assert!(
                !sql.contains("SELECT count(*) FROM asks")
                    && !sql.contains("SELECT i.proof_level, t.proof_rules, i.type, t.agents_check"),
                "{sql}"
            );
        }
    }
}

#[test]
fn unreadable_limits_leave_the_rest_of_history_alone() {
    let b = Bench::quick();
    limit(&b, Some(6));
    for (before, after) in [
        (json!({}), json!(null)),
        (
            json!({"limit":"unknown"}),
            json!({"limit":4_294_967_296_u64}),
        ),
    ] {
        b.store
            .write(&owner_ctx(), "seed", &(), |tx| {
                tx.event("owner.waits_for_me", None, before.clone(), after.clone())
            })
            .unwrap();
    }
    let lines = b.store.history(None, None, 3).unwrap();
    for line in &lines[..2] {
        assert!(line.before.is_none() && line.after.is_none(), "{line:?}");
    }
    assert_eq!(lines[2].before.as_deref(), Some("No limit"));
    assert_eq!(lines[2].after.as_deref(), Some("6"));
}

#[test]
fn a_check_sent_back_by_hand_lasts_only_until_it_is_finished_again() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Needs changes");
    let move_to = |status| b.store.set_status(&owner_ctx(), &id, status).unwrap();
    let offered = || {
        b.store
            .next(&a.ctx(), None, 0)
            .unwrap()
            .iter()
            .any(|item| item.issue.id == id)
    };
    b.store.done(&a.ctx(), &id, "Look at this.").unwrap();
    limit(&b, Some(0));
    move_to("todo");
    assert!(offered());
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Mended.").unwrap();
    b.store.check(&owner_ctx(), &id, true, "It works.").unwrap();
    move_to("todo");
    assert!(!offered());
    assert!(matches!(
        b.store.claim(&a.ctx(), &id, false, &[]),
        Err(CoreError::StandDown { .. })
    ));
}

#[test]
fn putting_a_mend_in_the_backlog_ends_it() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Leave it for later");
    b.store.done(&a.ctx(), &id, "Look at this.").unwrap();
    b.store
        .check(&owner_ctx(), &id, false, "Try again.")
        .unwrap();
    limit(&b, Some(0));
    for status in ["backlog", "todo"] {
        b.store.set_status(&owner_ctx(), &id, status).unwrap();
    }
    assert!(b.store.next(&a.ctx(), None, 0).unwrap().is_empty());
}

#[test]
fn taking_back_a_move_away_restores_the_mend_each_time() {
    for failed in [false, true] {
        for away in ["backlog", "done", "canceled", "triage", "needs_check"] {
            let b = Bench::quick();
            seed(
                &b,
                "seed",
                "UPDATE statuses SET hidden = 0 WHERE kind = 'triage'",
            );
            let a = b.agent("agent-a", "one");
            let id = b.issue("Needs changes");
            let move_to = |kind| b.store.set_status(&owner_ctx(), &id, kind).unwrap();
            let offered = || !b.store.next(&a.ctx(), None, 0).unwrap().is_empty();
            b.store.done(&a.ctx(), &id, "Look at this.").unwrap();
            if failed {
                b.store
                    .check(&owner_ctx(), &id, false, "Try again.")
                    .unwrap();
            } else {
                move_to("todo");
            }
            limit(&b, Some(0));
            assert!(offered());
            move_to(away);
            let back = undo(&b, newest_event(&b)).unwrap();
            let first = offered();
            let again = undo(&b, back.events[0]).unwrap();
            let second = offered();
            undo(&b, again.events[0]).unwrap();
            assert_eq!(
                [first, second, offered()],
                [true, false, true],
                "{away}, failed check: {failed}"
            );
            b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        }
    }
}

#[test]
fn doing_a_manual_return_again_allows_the_mend() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Check this");
    limit(&b, Some(0));
    let offered = || !b.store.next(&a.ctx(), None, 0).unwrap().is_empty();
    b.store
        .set_status(&owner_ctx(), &id, "needs_check")
        .unwrap();
    let back = undo(&b, newest_event(&b)).unwrap();
    assert!(
        !offered(),
        "undoing an accidental move isn't a failed check"
    );
    undo(&b, back.events[0]).unwrap();
    b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
    let back = undo(&b, newest_event(&b)).unwrap();
    undo(&b, back.events[0]).unwrap();
    assert!(offered());
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Mended.").unwrap();
    b.store.check(&owner_ctx(), &id, true, "It works.").unwrap();
    b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
    assert!(!offered());
    assert!(matches!(
        b.store.claim(&a.ctx(), &id, false, &[]),
        Err(CoreError::StandDown { .. })
    ));
}

#[test]
fn a_second_failed_check_counts_after_the_first_was_taken_back() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Two checks");
    b.store.done(&a.ctx(), &id, "Look at this.").unwrap();
    limit(&b, Some(0));
    let fail = || {
        b.store
            .check(&owner_ctx(), &id, false, "Try again.")
            .unwrap()
    };
    fail();
    // The window can't undo a verdict. Give the reader that history directly.
    let error = undo(&b, newest_event(&b)).unwrap_err();
    assert!(
        error.to_string().contains("A check can't be taken back"),
        "{error}"
    );
    seed(
        &b,
        "seed",
        "UPDATE issues SET status_id = (SELECT id FROM statuses WHERE kind = 'needs_check');
        INSERT INTO events(at, actor, op, step, undoes, kind, issue_id, before, after)
        SELECT at, 'owner', 'undo', id + 1, step, 'issue.status', issue_id,
               json_object('kind','todo'), json_object('kind','needs_check')
        FROM events WHERE kind = 'check.fail'",
    );
    assert!(b.store.next(&a.ctx(), None, 0).unwrap().is_empty());
    fail();
    assert_eq!(b.store.next(&a.ctx(), None, 0).unwrap()[0].issue.id, id);

    // What the owner can do in the window is put it back for another check.
    b.store
        .set_status(&owner_ctx(), &id, "needs_check")
        .unwrap();
    assert!(b.store.next(&a.ctx(), None, 0).unwrap().is_empty());
    fail();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
}

#[test]
fn taking_a_team_move_back_to_inactive_work_ends_a_mend() {
    for away in ["backlog", "done"] {
        let b = Bench::quick();
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        let a = b.agent("agent-a", "one");
        let id = b.issue("Moved");
        let move_to = |kind| b.store.set_status(&owner_ctx(), &id, kind).unwrap();
        move_to(away);
        let ids = std::slice::from_ref(&id);
        let moved = b
            .store
            .move_to_team(&owner_ctx(), ids, "OTH", &b.shown_all(ids))
            .unwrap();
        move_to("todo");
        b.store.done(&a.ctx(), &id, "Look at this.").unwrap();
        b.store
            .check(&owner_ctx(), &id, false, "Try again.")
            .unwrap();
        limit(&b, Some(0));
        assert!(!b.store.next(&a.ctx(), None, 0).unwrap().is_empty());
        undo_anyway(&b, moved.events[0]).unwrap();
        assert_eq!(b.store.view_issue(&id).unwrap().status_kind, away);
        move_to("todo");
        assert!(
            b.store.next(&a.ctx(), None, 0).unwrap().is_empty(),
            "{away}"
        );
        assert!(matches!(
            b.store.claim(&a.ctx(), &id, false, &[]),
            Err(CoreError::StandDown { .. })
        ));
    }
}
