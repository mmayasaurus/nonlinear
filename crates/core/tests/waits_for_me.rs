//! New work can wait. What has already started can go on.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::asked::{undo, undo_anyway};
use common::edits::set;
use common::{newest_event, question};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Field, GAP, NewHandoff, NextKind, StandDownCode, TrashKind};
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
    let warning = nonlinear_wire::waiting_for_owner(1);
    let brief = |id: &str| b.store.brief(&a.ctx(), id, None).unwrap();
    assert!(brief(&new).contains(&format!("## Warnings\n- {warning} Take no new work")));
    assert!(
        !b.store
            .brief(&owner_ctx(), &new, None)
            .unwrap()
            .contains(&warning)
    );
    for id in [&answered, &check, &mend] {
        assert!(!brief(id).contains(&warning), "{id}");
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
    }
    assert!(b.store.claim(&a.ctx(), &new, true, &[]).is_err());

    // The answer was seen. The finished issue still has work behind it.
    b.store.unclaim(&a.ctx(), &answered, None).unwrap();
    b.store.done(&a.ctx(), &mend, "Fixed it.").unwrap();
    b.store
        .check(&owner_ctx(), &mend, true, "Looks good.")
        .unwrap();
    b.store.set_status(&owner_ctx(), &mend, "todo").unwrap();
    let next = b.store.next(&a.ctx(), None, 0).unwrap();
    assert_eq!(next.len(), 1);
    assert_eq!(next[0].issue.id, mend);
    b.store.claim(&a.ctx(), &mend, false, &[]).unwrap();
    assert!(matches!(
        b.store.claim(&a.ctx(), &answered, false, &[]),
        Err(CoreError::StandDown {
            code: StandDownCode::WaitsForMe,
            ..
        })
    ));
}

#[test]
fn what_the_owner_gives_by_hand_always_starts() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mine = b.issue("Already mine");
    let given = b.issue("Given by hand");
    b.store.claim(&a.ctx(), &mine, false, &[]).unwrap();
    limit(&b, Some(0));
    let warning = nonlinear_wire::waiting_for_owner(0);
    let warnings = |id: &str| b.store.brief(&a.ctx(), id, Some("warnings")).unwrap();
    assert!(warnings(&given).contains(&warning));
    let refusal = b.store.claim(&a.ctx(), &given, false, &[]).unwrap_err();
    assert!(matches!(refusal, CoreError::StandDown { .. }));
    assert!(refusal.to_string().contains("owner"));
    assert!(refusal.to_string().contains("Work that has begun goes on."));
    b.store
        .end_claim(&owner_ctx(), &given, Some(a.id), None)
        .unwrap();
    for id in [&mine, &given] {
        assert!(!warnings(id).contains(&warning));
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
fn begun_work_can_be_picked_up_after_a_return_or_a_spell_in_the_backlog() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    let returned = b.issue("Sent back by hand");
    b.store.done(&z.ctx(), &returned, "Look at this.").unwrap();
    b.store.set_status(&owner_ctx(), &returned, "todo").unwrap();
    let failed = b.issue("Only the failed check shows work");
    b.store
        .set_status(&owner_ctx(), &failed, "needs_check")
        .unwrap();
    b.store
        .check(&owner_ctx(), &failed, false, "Try again.")
        .unwrap();
    let aside = b.issue("Left for later");
    b.store
        .handoff(
            &z.ctx(),
            &aside,
            NewHandoff {
                tried: "Built the first part.".into(),
                ..NewHandoff::default()
            },
        )
        .unwrap();
    for id in [&failed, &aside] {
        for kind in ["backlog", "todo"] {
            b.store.set_status(&owner_ctx(), id, kind).unwrap();
        }
    }
    limit(&b, Some(0));
    let next = b.store.next(&a.ctx(), None, 0).unwrap();
    for id in [&returned, &failed, &aside] {
        assert!(next.iter().any(|one| one.issue.id == *id), "{id}");
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
    }
}

#[test]
fn moving_an_issue_or_taking_the_move_back_neither_begins_nor_erases_work() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let new = b.issue("Never begun");
    let begun = b.issue("Already begun");
    b.store.done(&a.ctx(), &begun, "Look at this.").unwrap();
    b.store
        .set_status(&owner_ctx(), &new, "needs_check")
        .unwrap();
    limit(&b, Some(0));
    for id in [&begun, &new] {
        b.store.set_status(&owner_ctx(), id, "todo").unwrap();
        b.store.set_status(&owner_ctx(), id, "backlog").unwrap();
        undo(&b, newest_event(&b)).unwrap();
    }
    let next = b.store.next(&a.ctx(), None, 0).unwrap();
    assert_eq!(next.len(), 1);
    assert_eq!(next[0].issue.id, begun);
    b.store.claim(&a.ctx(), &begun, false, &[]).unwrap();
    assert!(matches!(
        b.store.claim(&a.ctx(), &new, true, &[]),
        Err(CoreError::StandDown {
            code: StandDownCode::WaitsForMe,
            ..
        })
    ));
}

#[test]
fn a_clock_set_back_can_hide_time_spent_on_a_claim() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    let earlier = b.issue("Ended before it started");
    let short = b.issue("Looks like half a second");
    let silent = b.issue("Given straight back");

    b.store.claim(&z.ctx(), &earlier, false, &[]).unwrap();
    b.pass(1_000);
    b.sleep(-1_001); // Too small to leave a clock.gap.
    b.store.unclaim(&z.ctx(), &earlier, None).unwrap();
    b.store.claim(&z.ctx(), &short, false, &[]).unwrap();
    b.pass(GAP + 1_000);
    b.sleep(-GAP - 500);
    b.store.sign_off(&z.ctx()).unwrap();
    b.store.claim(&a.ctx(), &silent, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &silent, None).unwrap();

    limit(&b, Some(0));
    let next = b.store.next(&a.ctx(), None, 0).unwrap();
    assert_eq!(
        next.iter().map(|one| &one.issue.id).collect::<Vec<_>>(),
        [&earlier, &short]
    );
    for id in [&earlier, &short] {
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
    }
}

#[test]
fn a_claim_given_straight_back_without_a_word_does_not_begin_work() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    let silent = b.issue("Taken by mistake");
    let explained = b.issue("Left a reason");
    let said = b.issue("Left a comment");
    let kept = b.issue("Worked for a while");
    let checked = b.issue("Spent time checking");
    b.store
        .set_status(&owner_ctx(), &checked, "needs_check")
        .unwrap();
    for id in [&silent, &explained, &said, &kept, &checked] {
        b.store.claim(&z.ctx(), id, false, &[]).unwrap();
        if id == &said {
            b.store
                .comment(&z.ctx(), id, "The first part works.")
                .unwrap();
        }
        b.pass(if id == &kept || id == &checked {
            1_000
        } else {
            250
        });
        let reason = (id == &explained).then_some("Half done.");
        b.store.unclaim(&z.ctx(), id, reason).unwrap();
    }
    b.store.set_status(&owner_ctx(), &checked, "todo").unwrap();
    let off = b.issue("Shift ended at once");
    b.store.claim(&z.ctx(), &off, false, &[]).unwrap();
    b.store.sign_off(&z.ctx()).unwrap();
    limit(&b, Some(0));
    let next = b.store.next(&a.ctx(), None, 0).unwrap();
    for id in [&silent, &off] {
        assert!(!next.iter().any(|one| one.issue.id == *id), "{id}");
        assert!(matches!(
            b.store.claim(&a.ctx(), id, false, &[]),
            Err(CoreError::StandDown {
                code: StandDownCode::WaitsForMe,
                ..
            })
        ));
    }
    for id in [&checked, &explained, &said, &kept] {
        assert!(next.iter().any(|one| one.issue.id == *id), "{id}");
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
    }
}
