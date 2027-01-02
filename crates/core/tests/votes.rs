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

fn options(second: bool) -> nonlinear_wire::OpinionOptions {
    nonlinear_wire::OpinionOptions {
        code: true,
        docs: true,
        brain: true,
        question: None,
        source: None,
        second,
    }
}

fn opinion(why: &str, size: f64) -> nonlinear_wire::OpinionReply {
    nonlinear_wire::OpinionReply::Answer(nonlinear_wire::Opinion {
        advice: nonlinear_wire::Advice::DoItBut,
        why: why.into(),
        steps: vec!["Compare versions".into()],
        risk: "An edit gets lost".into(),
        size,
        read: Vec::new(),
    })
}

#[test]
fn an_opinion_reads_and_changes_nothing() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let other = b.agent("agent-b", "two");
    let id = b.issue("Check this");
    scale(&b, "TST", json!({"scale":"fibonacci"}));
    let who = vec!["agent-a".into(), "agent-b".into()];
    let until = Some(b.clock.now() + 60_000);
    assert!(
        b.store
            .request_opinions(&a.ctx(), &id, &who, until, &options(false))
            .is_err()
    );
    let vote = b
        .store
        .ask_for_vote(&owner_ctx(), std::slice::from_ref(&id), &who, until)
        .unwrap()[0];
    let round = b
        .store
        .request_opinions(&owner_ctx(), &id, &who, until, &options(true))
        .unwrap();
    let hears = b.store.notice_for(a.id).unwrap().unwrap();
    assert!(hears.votes.contains(&vote) && hears.votes.contains(&round));
    b.store.told(a.id, &hears).unwrap();
    assert!(b.store.notice_for(a.id).unwrap().is_none());
    assert!(b.store.end_vote(&owner_ctx(), round).is_err());
    assert!(b.store.end_opinions(&owner_ctx(), vote).is_err());
    assert!(
        b.store
            .opinion(&a.ctx(), &id, round, &opinion("Not on scale", 4.))
            .is_err()
    );
    b.store
        .opinion(&a.ctx(), &id, round, &opinion("Original", 3.))
        .unwrap();
    b.store
        .opinion(&other.ctx(), &id, round, &opinion("Another", 5.))
        .unwrap();
    let read = || {
        b.store
            .opinions(Actor::Owner, &id, None, None)
            .unwrap()
            .rounds
            .remove(0)
    };
    let second = read();
    assert!(second.second && second.ended.is_none() && second.opinions.len() == 2);
    assert!(
        b.store
            .opinion(&a.ctx(), &id, round, &opinion("Stale", 3.))
            .is_err()
    );
    b.store
        .opinion(&a.ctx(), &id, second.round, &opinion("Changed", 5.))
        .unwrap();
    assert!(!json!(read()).to_string().contains("Changed"));
    b.pass(60_000);
    let after = read();
    let mine = after.opinions.iter().find(|one| one.crew == a.id).unwrap();
    assert_eq!(mine.original.as_ref().unwrap().why, "Original");
    assert_eq!(mine.answer.why, "Changed");
    assert_eq!(after.opinions.len(), 2);
    let issue = b.store.view_issue(&id).unwrap();
    assert!(issue.claim.is_none() && issue.estimate.is_none() && issue.description.is_empty());

    // A single respondent has no other opinion to reconsider.
    let one = b
        .store
        .request_opinions(&owner_ctx(), &id, &who, None, &options(true))
        .unwrap();
    b.store
        .opinion(&a.ctx(), &id, one, &opinion("Only answer", 3.))
        .unwrap();
    b.store.end_opinions(&owner_ctx(), one).unwrap();
    assert!(read().ended.is_some() && !read().second);

    for _ in 0..10 {
        let next = b
            .store
            .request_opinions(&owner_ctx(), &id, &who, None, &options(false))
            .unwrap();
        b.store.end_opinions(&owner_ctx(), next).unwrap();
    }
    let page = b.store.opinions(Actor::Owner, &id, None, None).unwrap();
    assert_eq!(page.rounds.len(), 10);
    assert_eq!((page.total, page.next), (12, Some(10)));
    let tail = b
        .store
        .opinions(Actor::Owner, &id, Some(2), page.next)
        .unwrap();
    assert_eq!((tail.total, tail.next), (12, None));
    assert_eq!(tail.rounds[0].round, one);
    assert_eq!(tail.rounds[1].round, second.round);
    assert_eq!(json!(tail.rounds[1].opinions), json!(after.opinions));
}

#[test]
fn only_a_different_question_is_kept_with_the_opinions() {
    let b = Bench::quick();
    b.agent("agent-a", "one");
    let mut new = new_issue("A long description");
    new.description = "a".repeat(100_001);
    let mut ask = options(false);
    ask.question = Some(new.description.clone());
    let id = common::create(&b, new);
    let request = |options: &nonlinear_wire::OpinionOptions| {
        b.store
            .request_opinions(&owner_ctx(), &id, &["agent-a".into()], None, options)
    };
    let question = || {
        b.store
            .opinions(Actor::Owner, &id, Some(1), None)
            .unwrap()
            .rounds
            .remove(0)
            .options
            .question
    };
    let round = request(&ask).unwrap();
    assert!(question().is_none());
    b.store.end_opinions(&owner_ctx(), round).unwrap();
    ask.question = Some("Which approach?".into());
    request(&ask).unwrap();
    assert_eq!(question(), ask.question);
}

#[test]
fn the_summary_names_who_said_it() {
    use nonlinear_wire::{OpinionLine, OpinionReply, OpinionSummary};
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let writer = b.agent("agent-b", "two");
    let id = b.issue("A summary");
    let round = b
        .store
        .request_opinions(
            &owner_ctx(),
            &id,
            &["agent-a".into()],
            None,
            &options(false),
        )
        .unwrap();
    let pick = |name| b.store.choose_summary_writer(&owner_ctx(), round, name);
    assert!(pick("agent-b").is_err());
    assert!(
        b.store
            .opinion(&writer.ctx(), &id, round, &opinion("Not asked", 3.))
            .is_err()
    );
    b.store
        .opinion(&a.ctx(), &id, round, &opinion("Compare", 3.))
        .unwrap();
    assert!(pick("agent-a").is_err());
    pick("agent-b").unwrap();
    let send = |agent: &Agent, by, questions| {
        let line = OpinionLine {
            text: "Compare".into(),
            by: vec![by],
        };
        b.store.opinion(
            &agent.ctx(),
            &id,
            round,
            &OpinionReply::Summary(OpinionSummary {
                agree: vec![line.clone()],
                differ: vec![],
                questions: vec![line; questions],
            }),
        )
    };
    assert!(send(&a, a.id, 1).is_err());
    assert!(send(&writer, writer.id, 1).is_err());
    assert!(send(&writer, a.id, 4).is_err());
    send(&writer, a.id, 3).unwrap();
    let result = b
        .store
        .opinions(Actor::Owner, &id, None, None)
        .unwrap()
        .rounds
        .remove(0);
    assert_eq!(result.writer.as_deref(), Some("agent-b"));
    assert_eq!(result.summary.unwrap().agree[0].by, vec![a.id]);
    assert!(send(&writer, a.id, 1).is_err());

    // The owner ends early with two replies. The outstanding invitation can still be in flight.
    let other = b.agent("agent-c", "three");
    let next = b
        .store
        .request_opinions(
            &owner_ctx(),
            &id,
            &["agent-a".into(), "agent-b".into(), "agent-c".into()],
            None,
            &options(true),
        )
        .unwrap();
    let invite = b.store.notice_for(writer.id).unwrap().unwrap();
    assert!(invite.votes.contains(&next));
    b.store
        .opinion(&a.ctx(), &id, next, &opinion("Compare", 3.))
        .unwrap();
    b.store
        .opinion(&other.ctx(), &id, next, &opinion("Another", 3.))
        .unwrap();
    b.store.end_opinions(&owner_ctx(), next).unwrap();
    let ended = b
        .store
        .opinions(Actor::Owner, &id, Some(1), None)
        .unwrap()
        .rounds
        .remove(0);
    assert!(ended.ended.is_some() && !ended.second);
    assert_eq!(ended.opinions.len(), 2);
    let inbox = b
        .store
        .inbox(nonlinear_core::InboxFilter::Everything, None, 10)
        .unwrap();
    assert_eq!(inbox.lines[0].kind, InboxKind::OpinionsEnded);
    b.store
        .choose_summary_writer(&owner_ctx(), next, "agent-b")
        .unwrap();
    b.store.told(writer.id, &invite).unwrap();
    let request = b
        .store
        .notice_for(writer.id)
        .unwrap()
        .expect("summary still owed");
    assert!(request.line.contains("Summarize the opinions"));
    b.store.told(writer.id, &request).unwrap();
    assert!(b.store.notice_for(writer.id).unwrap().is_none());
}

#[test]
fn nothing_is_built_without_the_owner() {
    use nonlinear_wire::{OpinionIdea, OpinionPlan, OpinionSource};
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let project = b
        .store
        .add_project(&owner_ctx(), common::edits::new_project("Lists"))
        .unwrap();
    let triage = basics(&b).teams[0]
        .statuses
        .iter()
        .find(|s| s.kind == "triage")
        .unwrap()
        .id;
    change_it(
        &b,
        What::Status(triage),
        Field::Hidden,
        json!(true),
        json!(false),
    )
    .unwrap();
    let mut ask = OpinionIdea {
        project,
        team: "TST".into(),
        idea: "Compare lists".into(),
        who: vec![],
        until: None,
        options: nonlinear_wire::OpinionOptions {
            source: Some(OpinionSource::Chat { chat: 1, said: 2 }),
            ..options(false)
        },
    };
    assert!(b.store.ask_about_idea(&owner_ctx(), &ask).is_err());
    ask.who.push("agent-a".into());
    let id = b.store.ask_about_idea(&owner_ctx(), &ask).unwrap();
    assert_eq!(id, "TST-1");
    let read = || {
        b.store
            .opinions(Actor::Owner, &id, None, None)
            .unwrap()
            .rounds
            .remove(0)
    };
    assert!(read().options.source.is_some());
    let round = read().round;
    let mut plan = OpinionPlan {
        id: id.clone(),
        round,
        from: ask.idea.clone(),
        description: "Keep one list".into(),
        existing: vec![],
        done_means: vec!["Both views use it".into()],
        parts: vec!["Update views".into(), "Compare results".into()],
    };
    let view = || b.store.view_issue(&id).unwrap();
    assert_eq!(view().status_kind, "triage");
    assert!(b.store.build_opinion(&owner_ctx(), &plan).is_err());
    b.store
        .opinion(&agent.ctx(), &id, round, &opinion("Compare", 3.))
        .unwrap();
    assert!(b.store.build_opinion(&agent.ctx(), &plan).is_err());
    plan.parts.push(String::new());
    assert!(b.store.build_opinion(&owner_ctx(), &plan).is_err());
    plan.parts.pop();
    let unchanged = || {
        assert_eq!(view().description, ask.idea);
        assert!(view().done_means.is_empty());
        assert!(b.store.view_issue("TST-2").is_err());
        assert!(b.store.view_issue("TST-3").is_err());
        assert!(!read().built);
    };
    unchanged();
    let events = b.store.build_opinion(&owner_ctx(), &plan).unwrap();
    let saved = || {
        assert!(read().built);
        assert_eq!(view().description, plan.description);
        assert_eq!(view().done_means[0].text, plan.done_means[0]);
        assert_eq!(view().status_kind, "triage");
        for part in ["TST-2", "TST-3"] {
            let child = b.store.view_issue(part).unwrap();
            assert_eq!(child.parent.as_ref(), Some(&id));
            assert_eq!(child.project, Some(project));
            assert_eq!(child.status_kind, "backlog");
            assert!(child.claim.is_none());
        }
    };
    saved();
    assert!(b.store.build_opinion(&owner_ctx(), &plan).is_err());
    let back = b.store.undo(&owner_ctx(), events[0], None).unwrap();
    unchanged();
    let redone = b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    saved();
    b.store.undo(&owner_ctx(), redone.events[0], None).unwrap();
    let backlog = basics(&b).teams[0]
        .statuses
        .iter()
        .find(|s| s.kind == "backlog")
        .unwrap()
        .id;
    change_it(
        &b,
        What::Status(backlog),
        Field::Hidden,
        json!(false),
        json!(true),
    )
    .unwrap();
    let next = b.store.build_opinion(&owner_ctx(), &plan).unwrap();
    assert_eq!(b.store.view_issue("TST-4").unwrap().status_kind, "triage");
    b.store.undo(&owner_ctx(), next[0], None).unwrap();
    change_it(
        &b,
        What::Status(triage),
        Field::Hidden,
        json!(false),
        json!(true),
    )
    .unwrap();
    b.store.build_opinion(&owner_ctx(), &plan).unwrap();
    assert_eq!(b.store.view_issue("TST-6").unwrap().status_kind, "todo");
}
