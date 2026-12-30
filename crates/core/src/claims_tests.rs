//! `free_or_mine` can't be reached from outside until something other than
//! letting go asks it. And the ways a claim ends are the core's own.

use super::{Ending, Whose, end, free_or_mine, holder};
use crate::testing::{Agent, Bench, owner_ctx};
use crate::{Actor, CoreError, Ctx, QUIET, SignOn, StandDownCode};

/// What the first issue's rule says to whoever asks.
fn ask(b: &Bench, ctx: &Ctx) -> Result<(), CoreError> {
    b.store.write(ctx, "ask", &(), |tx| free_or_mine(tx, 1))
}

fn code(result: Result<(), CoreError>) -> (StandDownCode, String) {
    match result {
        Err(CoreError::StandDown { code, message, .. }) => (code, message),
        other => panic!("expected a stand down, not {other:?}"),
    }
}

fn bench() -> (Bench, String, Agent, Agent) {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-z", "two");
    (b, id, a, z)
}

#[test]
fn an_issue_nobody_has_had_is_free_to_all() {
    let (b, _, a, _) = bench();
    ask(&b, &a.ctx()).unwrap();
}

#[test]
fn the_holder_passes_and_everyone_else_is_told_who_has_it() {
    let (b, id, a, z) = bench();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    ask(&b, &a.ctx()).unwrap();
    let (code, message) = code(ask(&b, &z.ctx()));
    assert_eq!(code, StandDownCode::Claimed);
    assert!(message.contains("agent-a"), "{message}");
}

#[test]
fn the_owner_and_the_system_always_pass() {
    let (b, id, a, _) = bench();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    ask(&b, &owner_ctx()).unwrap();
    let system = Ctx {
        actor: Actor::System,
        ..owner_ctx()
    };
    ask(&b, &system).unwrap();
}

#[test]
fn an_agent_whose_claim_ended_has_to_claim_again() {
    let (b, id, a, z) = bench();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(QUIET + 60_000);
    let (ended, message) = code(ask(&b, &a.ctx()));
    assert_eq!(ended, StandDownCode::ClaimEnded);
    assert!(message.contains("claim it again"), "{message}");
    // Someone who never had it may still go ahead.
    ask(&b, &z.ctx()).unwrap();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    ask(&b, &a.ctx()).unwrap();
}

#[test]
fn an_old_session_cannot_change_what_a_newer_one_has() {
    let (b, id, a, _) = bench();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let on = SignOn {
        program: "test".into(),
        folder: b.dir.path().join("elsewhere"),
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: true,
    };
    let newer = Agent {
        id: a.id,
        key: a.key.clone(),
        session: b.store.sign_on(&a.ctx(), on).unwrap(),
    };
    // The claim ended with the old session, so neither has it yet.
    for ctx in [a.ctx(), newer.ctx()] {
        assert_eq!(code(ask(&b, &ctx)).0, StandDownCode::ClaimEnded);
    }
    b.store.claim(&newer.ctx(), &id, false, &[]).unwrap();
    ask(&b, &newer.ctx()).unwrap();
    let (old, message) = code(ask(&b, &a.ctx()));
    assert_eq!(old, StandDownCode::ClaimEnded);
    assert!(message.contains("Another session"), "{message}");
}

#[test]
fn a_holder_that_names_no_session_is_told_to_sign_on_again() {
    let (b, id, a, _) = bench();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let nameless = Ctx {
        session: None,
        ..a.ctx()
    };
    let (refused, message) = code(ask(&b, &nameless));
    assert_eq!(refused, StandDownCode::ClaimEnded);
    assert_eq!(
        message,
        format!(
            "You have {id} in a session, and this request didn't say which session \
             it comes from. Sign on again in that session's folder, then repeat it."
        )
    );
}

#[test]
fn every_way_a_claim_ends_is_the_agents_own_doing_or_a_loss() {
    // What an agent does itself, as it is stored. Every other way it lost the claim.
    let own = ["unclaimed", "signed off", "finished", "waiting", "checked"];
    for way in Ending::ALL {
        let lost = !own.contains(&way.reason());
        assert_eq!(way.whose() == Whose::Lost, lost, "{way:?}");
        // The same when it is read back from where it is stored. Two ways can be stored
        // as one word, and then both are the same in this.
        assert_eq!(Ending::lost(Some(way.reason()), true), lost, "{way:?}");
        // Nothing is the agent's own doing if somebody else did it: the owner can finish
        // an issue or give a verdict too.
        assert!(Ending::lost(Some(way.reason()), false), "{way:?}");
    }
    // The owner gave the issue to somebody else. Then two could be at work on it.
    assert!(Ending::lost(Some(Ending::Moved.reason()), true));
    // A reason that nobody knows counts as lost.
    assert!(Ending::lost(None, true) && Ending::lost(Some("something new"), true));
}

/// No call lets one agent end another's claim in a way that counts as the agent's own
/// doing. If one ever does, the agent that had the claim is told all the same.
#[test]
fn what_another_agent_ends_is_news_to_the_agent_that_had_the_claim() {
    let (b, id, a, z) = bench();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let ends = |ctx: &Ctx| {
        b.store.write(ctx, "seed", &(), |tx| {
            let claim = holder(tx.conn, 1)?.expect("somebody has it");
            end(tx, &claim, Ending::Finished, None)
        })
    };
    ends(&z.ctx()).unwrap();
    let news = b.store.notice_for(a.id).unwrap().expect("news for agent-a");
    assert!(
        news.line.starts_with(&format!("Your claim on {id} ended"))
            && news.line.contains("somebody else finished it"),
        "{}",
        news.line
    );
    assert_eq!(b.store.notice_for(z.id).unwrap(), None);
    // The same ending by its own hand is no news to it.
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    ends(&z.ctx()).unwrap();
    assert_eq!(b.store.notice_for(z.id).unwrap(), None);
}
