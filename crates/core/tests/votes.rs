//! Estimates on a team's scale, and votes on them.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::edits::{basics, change_it, set};
use common::new_issue;
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{Actor, Clock, Ctx, Field, InboxKind, SignOn, What};
use nonlinear_wire::VoteResult;
use serde_json::{Value, json};

fn scale(b: &Bench, team: &str, to: Value) {
    let what = What::Team(team.into());
    let from = basics(b).teams;
    let from = from.iter().find(|one| one.prefix == team).unwrap();
    change_it(b, what, Field::Estimates, json!(from.estimates), to).unwrap();
}

/// A number that is there is never lost: not by a scale, not by switching estimates off, and
/// not by a move to a team that writes them in another way.
#[test]
fn a_scale_holds_what_is_chosen_and_keeps_what_was_there() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let view = |id: &str| b.store.view_issue(id).unwrap();
    // Off takes any number, keeps it, and shows nothing.
    set(&b, &id, Field::Estimate, Value::Null, json!(7)).unwrap();
    assert_eq!((view(&id).estimate, view(&id).size), (Some(7.0), None));

    scale(&b, "TST", json!({ "scale": "shirts", "split_above": 5 }));
    assert_eq!(view(&id).size.as_deref(), Some("7"));
    let refused = set(&b, &id, Field::Estimate, json!(7), json!(4)).unwrap_err();
    assert_eq!(
        refused.to_string(),
        "4 isn’t on this team’s scale. Use 1 (XS), 2 (S), 3 (M), 5 (L) or 8 (XL)."
    );
    let mut new = new_issue("Another one");
    new.estimate = Some(4.0);
    assert!(b.store.create_issue(&owner_ctx(), new, false).is_err());
    // Another change leaves it alone, and so does the same number once more.
    set(&b, &id, Field::Priority, json!(0), json!(2)).unwrap();
    set(&b, &id, Field::Estimate, json!(7), json!(7)).unwrap();
    let changed = set(&b, &id, Field::Estimate, json!(7), json!(8)).unwrap();
    assert_eq!(view(&id).size.as_deref(), Some("XL"));
    let brief = b.store.brief(&owner_ctx(), &id, None).unwrap();
    assert!(
        brief.contains("Estimate: XL")
            && brief.contains("This issue is estimated at XL. Consider splitting it")
    );
    // What was there before the scale can always come back.
    b.store.undo(&owner_ctx(), changed[0], None).unwrap();
    assert_eq!(view(&id).estimate, Some(7.0));

    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    scale(&b, "OTH", json!({ "scale": "fibonacci", "zero": true }));
    let had = Default::default();
    let moved = b
        .store
        .move_to_team(&owner_ctx(), &[id], "OTH", &had)
        .unwrap();
    let id = &moved.issues[0].to;
    assert_eq!(view(id).estimate, Some(7.0));
    // 0 is an estimate, and none is none.
    set(&b, id, Field::Estimate, json!(7), json!(0)).unwrap();
    assert_eq!(view(id).size.as_deref(), Some("0"));
    scale(&b, "OTH", json!({ "scale": "off" }));
    let brief = b.store.brief(&owner_ctx(), id, None).unwrap();
    assert!(!brief.contains("Estimate"), "{brief}");
    scale(&b, "OTH", json!({ "scale": "any" }));
    assert_eq!(view(id).estimate, Some(0.0));
}

/// From asking to what is made of it. What nobody sees before the end is held by the one test in
/// `crates/non/tests/votes.rs`, which walks every way out.
#[test]
fn a_vote_goes_from_the_question_to_an_estimate_that_somebody_sets() {
    let b = Bench::quick();
    let agents = [b.agent("agent-a", "one"), b.agent("agent-b", "two")];
    let [one, two] = agents.each_ref().map(|agent| Ctx {
        request_id: None,
        ..agent.ctx()
    });
    let names = ["agent-a".to_owned(), "agent-b".to_owned()];
    let id = b.issue("How big?");
    let ask = |until| {
        b.store
            .ask_for_vote(&owner_ctx(), std::slice::from_ref(&id), &names, until)
    };
    assert!(
        ask(None)
            .unwrap_err()
            .to_string()
            .contains("Estimates are off")
    );
    scale(&b, "TST", json!({ "scale": "fibonacci" }));
    let first = ask(Some(b.clock.now() + 60_000)).unwrap()[0];
    assert!(
        ask(None)
            .unwrap_err()
            .to_string()
            .contains("already a vote")
    );
    let now = || {
        b.store
            .votes(Actor::Owner, Some(&id), None, None)
            .unwrap()
            .issues
            .remove(0)
    };

    // Each hears of it once, with the steps, and needs no claim.
    let hears = |agent: &Agent| {
        let notice = b.store.notice_for(agent.id).unwrap()?;
        b.store.told(agent.id, &notice).unwrap();
        Some(format!("{notice:?}"))
    };
    let heard = hears(&agents[0]).unwrap();
    assert!(
        heard.contains("Estimate TST-1. Choose from 1, 2, 3, 5 or 8."),
        "{heard}"
    );
    assert_eq!(hears(&agents[0]), None);
    let refused = b
        .store
        .vote(&one, &id, Some(4.0), "")
        .unwrap_err()
        .to_string();
    assert_eq!(
        refused,
        "4 isn’t on this team’s scale. Use 1, 2, 3, 5 or 8."
    );
    b.store.vote(&one, &id, Some(2.0), "").unwrap();
    // One run has one vote, whatever it calls itself. It can change it, and that is no second one.
    let again = b
        .store
        .vote(&one, &id, Some(3.0), "Only one place")
        .unwrap();
    assert_eq!((again.voted, again.of, again.ended), (1, 2, false));
    assert!(b.store.view_issue(&id).unwrap().claim.is_none());

    // At its time it is over, with those who have voted, and the owner hears that it is.
    b.clock.advance(60_000);
    b.store.tick().unwrap();
    let over = now();
    assert!(over.running.is_none());
    let VoteResult::TooFew { said, of: 2 } = &over.ended[0].result else {
        panic!("{over:?}");
    };
    assert_eq!(
        (said[0].size, said[0].why.as_str()),
        (3.0, "Only one place")
    );
    let inbox = b
        .store
        .inbox(nonlinear_core::InboxFilter::Everything, None, 10)
        .unwrap();
    assert_eq!(inbox.lines[0].kind, InboxKind::VoteEnded);
    assert!(
        b.store
            .vote(&two, &id, Some(5.0), "")
            .unwrap_err()
            .to_string()
            .contains("No vote is open")
    );

    // The next round begins with nobody's number, and the first one stays.
    let second = ask(None).unwrap()[0];
    b.store.vote(&one, &id, Some(3.0), "").unwrap();
    b.store
        .vote(&two, &id, None, "I don’t know this part.")
        .unwrap();
    // Both have voted, and it stays open for the owner.
    let open = now().running.unwrap();
    assert!(open.asked.iter().all(|one| one.has_voted) && open.mine.is_none());
    assert!(
        b.store
            .vote(&owner_ctx(), &id, Some(8.0), "")
            .unwrap()
            .ended
    );
    let over = now();
    assert_eq!(
        (over.rounds, over.ended[1].id, over.ended[0].id),
        (2, first, second)
    );
    let VoteResult::Apart { low, high, others } = &over.ended[0].result else {
        panic!("{over:?}");
    };
    assert_eq!(
        (low.size, high.size, high.who.as_str()),
        (3.0, 8.0, "owner")
    );
    assert!(others.is_empty());
    assert_eq!(over.ended[0].skipped[0].who, "agent-b");

    // Nothing of this is an estimate until somebody sets one. Taking that back opens it again.
    assert_eq!(b.store.view_issue(&id).unwrap().estimate, None);
    assert!(!over.ended[0].settled);
    let set = set(&b, &id, Field::Estimate, Value::Null, json!(8)).unwrap();
    // That was made of the last round. Nobody made anything of the one before.
    assert!(now().ended[0].settled && !now().ended[1].settled);
    b.store.undo(&owner_ctx(), set[0], None).unwrap();
    assert!(!now().ended[0].settled);
    // The same for leaving it, and each way says what it did.
    let mut event = b.store.settle_vote(&owner_ctx(), second).unwrap()[0];
    for says in [
        "Restored the vote results.",
        "Dismissed the vote results. The estimate is unchanged.",
    ] {
        let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
        assert_eq!(undone.message, says);
        event = undone.events[0];
    }
}

/// Two names of one run would say the same thing twice. And whoever votes goes on with the work
/// that it has.
#[test]
fn one_run_has_one_vote_and_keeps_its_claim() {
    let b = Bench::quick();
    let names = ["agent-a", "agent-b"];
    let agents = names.map(|name| b.agent(name, name));
    let [one, two] = agents.each_ref().map(|agent| {
        b.store.sign_off(&agent.ctx()).unwrap();
        let on = SignOn {
            program: "program".into(),
            folder: b.dir.path().join(format!("crew-{}", agent.id)),
            worktree: None,
            external_id: Some("run-1".into()),
            hooked: true,
            wrapped: false,
            take_over: false,
        };
        let without = Ctx {
            request_id: None,
            session: None,
            ..agent.ctx()
        };
        let session = b.store.sign_on(&without, on).unwrap();
        Ctx {
            session: Some(session),
            ..without
        }
    });
    scale(&b, "TST", json!({ "scale": "any" }));
    let (id, work) = (b.issue("How big?"), b.issue("Work"));
    b.store.claim(&one, &work, false, &[]).unwrap();
    let asked = names.map(str::to_owned);
    b.store
        .ask_for_vote(&owner_ctx(), std::slice::from_ref(&id), &asked, None)
        .unwrap();

    b.store.vote(&one, &id, Some(3.0), "").unwrap();
    let refused = b
        .store
        .vote(&two, &id, Some(3.0), "")
        .unwrap_err()
        .to_string();
    assert!(refused.contains("one run has one vote"), "{refused}");
    let votes = b
        .store
        .votes(Actor::Owner, Some(&id), None, None)
        .unwrap()
        .issues
        .remove(0);
    let voted = votes.running.unwrap().asked;
    assert_eq!(voted.iter().filter(|one| one.has_voted).count(), 1);
    let claim = b.store.view_issue(&work).unwrap().claim.unwrap();
    assert_eq!(claim.crew, "agent-a");

    // A session can forget the run while its vote still counts.
    let forget = format!(
        "UPDATE sessions SET external_id = NULL, program_run = NULL, program_heard = NULL
         WHERE crew_id = {}",
        agents[0].id
    );
    common::seed(&b, "seed", &forget);
    let refused = b.store.vote(&two, &id, Some(5.0), "").unwrap_err();
    assert!(refused.to_string().contains("one run has one vote"));

    // The same inside `non run`: one of the two knows only the name that the wrapper gave.
    let inner =
        "UPDATE sessions SET program_run = 'inner', program_heard = last_heard WHERE crew_id = ";
    for known in &agents {
        common::seed(
            &b,
            "seed",
            "UPDATE sessions SET external_id = 'run-1', program_run = NULL, program_heard = NULL",
        );
        common::seed(&b, "seed", &format!("{inner}{}", known.id));
        b.store.vote(&one, &id, Some(5.0), "").unwrap();
        common::seed(&b, "seed", &forget);
        let refused = b.store.vote(&two, &id, Some(3.0), "").unwrap_err();
        assert!(
            refused.to_string().contains("one run has one vote"),
            "{refused}"
        );
    }
    // A different run taking over the original session didn't cast the first vote.
    common::seed(
        &b,
        "seed",
        "UPDATE sessions SET external_id = 'run-2', program_run = NULL, program_heard = NULL",
    );
    b.store.vote(&two, &id, Some(8.0), "").unwrap();
}

/// Who can vote changes while a vote runs. Nobody is waited for who can't any more, and nobody
/// votes, hears of it or agrees who isn't there.
#[test]
fn a_vote_goes_by_who_can_vote_now() {
    let b = Bench::quick();
    let agents = ["agent-a", "agent-b"].map(|name| b.agent(name, name));
    let [one, _] = agents.each_ref().map(|agent| Ctx {
        request_id: None,
        ..agent.ctx()
    });
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    scale(&b, "TST", json!({ "scale": "any" }));
    let ask = |title: &str, who: &[&str], until| {
        let id = b.issue(title);
        let who: Vec<String> = who.iter().map(|one| (*one).to_owned()).collect();
        b.store
            .ask_for_vote(&owner_ctx(), std::slice::from_ref(&id), &who, until)
            .unwrap();
        id
    };
    let now = |id: &str| {
        b.store
            .votes(Actor::Owner, Some(id), None, None)
            .unwrap()
            .issues
            .remove(0)
    };
    let counted = |id: &str| b.store.view_issue(id).unwrap().voted;
    let works_in = |agent: &Agent, add: &[&str], remove: &[&str]| {
        let (from, to) = (json!(remove), json!(add));
        change_it(&b, What::Crew(agent.id), Field::Teams, from, to).unwrap();
    };

    // One works in another team now. The vote isn't about them any more.
    let both = ask("Both", &["agent-a", "Agent-A", "agent-b"], None);
    assert_eq!(counted(&both), Some((0, 2)));
    works_in(&agents[0], &["OTH"], &[]);
    assert_eq!(counted(&both), Some((0, 1)));
    assert!(b.store.vote(&one, &both, Some(1.0), "").is_err());
    let hears = |agent: &Agent| {
        b.store
            .notice_for(agent.id)
            .unwrap()
            .map(|n| (n.line.clone(), n))
    };
    assert!(hears(&agents[0]).is_none());

    // While the team doesn't estimate, no vote runs, ends or is told.
    let until = ask("With a time", &["agent-b"], Some(b.clock.now() + 1_000));
    scale(&b, "TST", json!({ "scale": "off" }));
    b.clock.advance(1_000);
    b.store.tick().unwrap();
    assert!(b.store.vote(&owner_ctx(), &until, Some(1.0), "").is_err());
    assert!(hears(&agents[1]).is_none() && counted(&both).is_none());
    let inbox = || {
        b.store
            .inbox(nonlinear_core::InboxFilter::Everything, None, 10)
            .unwrap()
            .lines
            .len()
    };
    assert_eq!(inbox(), 0);
    // A newer one in a team that does is heard alone. The older ones are still to come.
    scale(&b, "OTH", json!({ "scale": "any" }));
    let mut new = new_issue("There");
    new.team = Some("OTH".into());
    let there = common::create(&b, new);
    b.store
        .ask_for_vote(&owner_ctx(), &[there], &["agent-b".into()], None)
        .unwrap();
    let (line, notice) = hears(&agents[1]).unwrap();
    assert!(line.contains("OTH-1"), "{line}");
    b.store.told(agents[1].id, &notice).unwrap();
    scale(&b, "TST", json!({ "scale": "any" }));
    b.store.tick().unwrap();
    let (line, _) = hears(&agents[1]).unwrap();
    assert!(line.contains(&both), "{line}");
    // Its time was over long ago, and now it ends.
    assert!(now(&until).running.is_none());
    assert_eq!(inbox(), 1);

    // The last one who could answer goes. Nobody voted, and nobody agrees with the owner.
    let left = ask("Left alone", &["agent-b"], None);
    assert!(
        !b.store
            .vote(&owner_ctx(), &left, Some(5.0), "")
            .unwrap()
            .ended
    );
    common::bin::trash(&b, nonlinear_core::TrashKind::Crew, agents[1].id);
    b.store.tick().unwrap();
    for (id, said_by) in [(&both, 0), (&left, 1)] {
        let over = now(id);
        assert!(over.running.is_none(), "{id}");
        let VoteResult::TooFew { said, .. } = &over.ended[0].result else {
            panic!("{over:?}");
        };
        assert_eq!(said.len(), said_by);
    }

    // A long list comes in parts.
    let names = ["agent-c".to_owned()];
    let agent = b.agent("agent-c", "agent-c");
    let many: Vec<String> = (0..21).map(|_| b.issue("One of many")).collect();
    b.store
        .ask_for_vote(&owner_ctx(), &many, &names, None)
        .unwrap();
    // For the owner also the four from before, which nobody has settled.
    for (actor, all) in [(Actor::Crew(agent.id), 21), (Actor::Owner, 25)] {
        let part = |after| b.store.votes(actor, None, None, after).unwrap();
        let first = part(None);
        assert_eq!((first.issues.len(), first.total), (20, all));
        let rest = part(first.next);
        assert_eq!((rest.total, rest.next), (all, None));
        assert_eq!(rest.issues.len() + 20, all as usize);
        assert_eq!(rest.issues.last().unwrap().issue, many[20]);
    }

    // `both` is over, and agent-a never heard of it. Every answer asks for news, so what is over
    // isn't looked at again each time.
    let asked = common::listen_to_reading(&b);
    assert!(hears(&agents[0]).is_none());
    let asked = asked.lock().unwrap();
    let of_votes = asked.iter().filter(|sql| sql.contains("vote_asked"));
    assert_eq!(of_votes.count(), 1);
}
