//! Who is at work and on what, as the owner sees it, and the accounts that agents run on.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::trash;
use common::{DAY, MINUTE, link, newest_event, plan, question, row_id, see_a_pull, seed};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    AgentWork, AiProgram, Became, CoreError, CrewMember, IssueRow, NewAccount, Part, PullState,
    Report, Sign, SignOn, Spot, TrashKind,
};

const HOUR: i64 = 60 * MINUTE;

fn member(b: &Bench, agent: &Agent) -> CrewMember {
    b.store.member_at_work(agent.id).unwrap()
}

fn work(b: &Bench, agent: &Agent) -> AgentWork {
    b.store.work_of(agent.id).unwrap()
}

fn ids(rows: &[IssueRow]) -> Vec<&str> {
    rows.iter().map(|row| row.id.as_str()).collect()
}

fn lately(work: &AgentWork) -> Vec<(&str, Became)> {
    let all = work.lately.iter();
    all.map(|one| (one.row.id.as_str(), one.what)).collect()
}

fn claim(b: &Bench, agent: &Agent, id: &str) {
    b.store.claim(&agent.ctx(), id, false, &[]).unwrap();
}

fn status(b: &Bench, id: &str, kind: &str) {
    b.store.set_status(&owner_ctx(), id, kind).unwrap();
}

/// Makes a crew member one of an issue's owners.
fn owns(b: &Bench, agent: &Agent, id: &str) {
    let (issue, crew) = (row_id(b, id), agent.id);
    let sql = format!("INSERT INTO issue_owners(issue_id, crew_id) VALUES({issue}, {crew})");
    seed(b, "seed", &sql);
}

/// The numbers of the pull requests that an agent's work shows, and how many there are.
fn pulls(work: &AgentWork) -> (Vec<u32>, u32) {
    let numbers = work.pulls.iter().map(|one| one.number);
    (numbers.collect(), work.pulls_in_all)
}

const REPO: &str = "somebody/something";

// ---- Its pull requests ----

#[test]
fn its_work_shows_the_pull_requests_of_what_it_has_or_last_had() {
    let b = Bench::quick();
    link(&b, "TST", &[REPO]);
    let [one, two, three] = [("agent-a", "one"), ("agent-b", "two"), ("agent-c", "three")]
        .map(|(name, family)| b.agent(name, family));
    let [has, had, free] = ["has", "had", "free"].map(|title| b.issue(title));
    claim(&b, &one, &has);
    claim(&b, &two, &had);
    b.store.unclaim(&two.ctx(), &had, None).unwrap();
    owns(&b, &one, &free);
    for (number, id) in (1..).zip([&has, &had, &free]) {
        see_a_pull(&b, REPO, number, id, PullState::Open);
    }
    let all = |b: &Bench| [&one, &two, &three].map(|agent| pulls(&work(b, agent)));
    assert_eq!(all(&b), [(vec![1], 1), (vec![2], 1), (vec![], 0)]);
    assert_eq!(work(&b, &one).pulls, work(&b, &one).has[0].pulls);

    // It goes with the issue: only the last one who had it has it here.
    claim(&b, &one, &had);
    assert_eq!(all(&b), [(vec![2, 1], 2), (vec![], 0), (vec![], 0)]);

    // Whoever only checks it didn't write it. And it stays when the work is over.
    see_a_pull(&b, REPO, 1, &has, PullState::Merged);
    claim(&b, &three, &has);
    assert_eq!(ids(&work(&b, &three).checks), [&has]);
    assert_eq!(all(&b), [(vec![2, 1], 2), (vec![], 0), (vec![], 0)]);
    let crew = b.store.crew_at_work().unwrap();
    for (agent, member) in [&one, &two, &three].into_iter().zip(crew) {
        assert_eq!(member.work.pulls, work(&b, agent).pulls);
        assert_eq!(member.work.pulls_in_all, work(&b, agent).pulls_in_all);
    }

    // Not of an issue in the trash, and not if somebody said that it is about another one.
    b.clock.advance(3 * DAY);
    b.store
        .end_claim(&owner_ctx(), &had, None, b.shown(&had).as_ref())
        .unwrap();
    trash(&b, TrashKind::Issue, &had);
    assert_eq!(pulls(&work(&b, &one)), (vec![1], 1));
    seed(&b, "seed", "UPDATE issue_pulls SET kind = 'not'");
    assert_eq!(pulls(&work(&b, &one)), (vec![], 0));
}

/// Most work ends like that: nobody has to say `done` any more.
#[test]
fn what_was_merged_is_done_and_not_let_go() {
    let b = Bench::quick();
    link(&b, "TST", &[REPO]);
    let one = b.agent("agent-a", "one");
    let [merged, let_go] = ["merged", "let go"].map(|title| b.issue(title));
    for (number, id) in (1..).zip([&merged, &let_go]) {
        claim(&b, &one, id);
        see_a_pull(&b, REPO, number, id, PullState::Open);
    }
    b.store.unclaim(&one.ctx(), &let_go, None).unwrap();
    see_a_pull(&b, REPO, 1, &merged, PullState::Merged);
    assert!(work(&b, &one).has.is_empty());
    let wanted = [(&*merged, Became::Done), (&*let_go, Became::LetGo)];
    assert_eq!(lately(&work(&b, &one)), wanted);
    let crew = b.store.crew_at_work().unwrap();
    assert_eq!(lately(&crew[0].work), wanted);
    // Work that is sent back isn't done, however it ended.
    status(&b, &merged, "todo");
    assert_eq!(lately(&work(&b, &one)), wanted[1..]);
}

/// As in the row of an issue. One that names two of its issues is one.
#[test]
fn its_work_shows_ten_pull_requests_and_says_how_many_there_are() {
    let b = Bench::quick();
    link(&b, "TST", &[REPO]);
    let one = b.agent("agent-a", "one");
    let (first, second) = (b.issue("first"), b.issue("second"));
    claim(&b, &one, &first);
    claim(&b, &one, &second);
    for number in 1..=12 {
        let branch = format!("{first}-and-{second}");
        see_a_pull(&b, REPO, number, &branch, PullState::Open);
    }
    let from_a_copy = "UPDATE pull_requests SET from_outside = 1 WHERE number > 9";
    seed(&b, "seed", from_a_copy);
    let wanted = (vec![9, 8, 7, 6, 5, 4, 3, 2, 1, 12], 12);
    assert_eq!(pulls(&work(&b, &one)), wanted);
    let crew = b.store.crew_at_work().unwrap();
    assert_eq!(pulls(&crew[0].work), wanted);
    assert_eq!(crew[0].work.has[0].pulls, crew[0].work.pulls);
}

// ---- What an agent has ----

#[test]
fn what_it_has_checks_and_owns_is_told_apart() {
    let b = Bench::quick();
    let (one, two) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let [has, checks, owned, finished] =
        ["has", "checks", "owned", "finished"].map(|title| b.issue(title));
    claim(&b, &one, &has);
    status(&b, &checks, "needs_check");
    claim(&b, &one, &checks);
    // What it has isn't said again because it owns it too.
    for id in [&has, &owned, &finished] {
        owns(&b, &one, id);
    }
    status(&b, &finished, "done");

    let work_of_one = work(&b, &one);
    assert_eq!(ids(&work_of_one.has), [&has]);
    assert_eq!(ids(&work_of_one.checks), [&checks]);
    assert_eq!(ids(&work_of_one.owns), [&owned]);
    assert_eq!(lately(&work_of_one), []);
    let held = [
        (has.clone(), one.session.clone()),
        (checks, one.session.clone()),
    ];
    assert_eq!(work_of_one.held_by, held);
    // The row is the same as in a list.
    assert_eq!(work_of_one.has[0].claim.as_ref().unwrap().crew, "agent-a");
    assert_eq!(work(&b, &two), AgentWork::default());

    // An issue that goes to another agent leaves the first one.
    b.store
        .end_claim(&owner_ctx(), &has, Some(two.id), b.shown(&has).as_ref())
        .unwrap();
    assert_eq!(ids(&work(&b, &two).has), [&has]);
    assert!(work(&b, &one).has.is_empty());
}

#[test]
fn the_whole_crew_comes_at_once_and_says_the_same() {
    let b = Bench::quick();
    let agents = ["agent-b", "agent-a", "agent-c"].map(|name| b.agent(name, "one"));
    for agent in &agents[..2] {
        claim(&b, agent, &b.issue("one more"));
    }
    let crew = b.store.crew_at_work().unwrap();
    let names: Vec<&str> = crew.iter().map(|one| one.crew.name.as_str()).collect();
    assert_eq!(names, ["agent-a", "agent-b", "agent-c"]);
    for agent in &agents {
        let of_it = crew.iter().find(|one| one.crew.id == agent.id).unwrap();
        assert_eq!(of_it, &member(&b, agent));
    }
    assert!(matches!(
        b.store.member_at_work(99),
        Err(CoreError::NotFound(_))
    ));
}

/// An agent can own hundreds of issues, and the page asks for everybody after each change.
#[test]
fn the_whole_crew_brings_twenty_lines_of_each_and_how_many_there_are() {
    let b = Bench::quick();
    let (one, two) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let all: Vec<String> = (0..24)
        .map(|nth| b.issue(&format!("number {nth}")))
        .collect();
    // The last thing that it did, then what it has, and then what it owns.
    claim(&b, &one, &all[0]);
    b.store.unclaim(&one.ctx(), &all[0], None).unwrap();
    claim(&b, &one, &all[1]);
    for id in &all[2..] {
        owns(&b, &one, id);
    }
    claim(&b, &two, &b.issue("another"));
    let crew = b.store.crew_at_work().unwrap();
    let (few, whole) = (&crew[0].work, work(&b, &one));
    let counts = |work: &AgentWork| (work.has.len(), work.owns.len(), work.lately.len(), work.all);
    assert_eq!(counts(&whole), (1, 22, 1, 24));
    assert_eq!(counts(few), (1, 18, 1, 24));
    // The first ones, and the session of what it has with them.
    assert_eq!(few.owns, whole.owns[..18]);
    assert_eq!(few.held_by, whole.held_by);
    assert_eq!(counts(&crew[1].work), (1, 0, 0, 1));
    // The newest first, whatever their order in the board is.
    let newest: Vec<&str> = all[2..].iter().rev().map(String::as_str).collect();
    assert_eq!(ids(&whole.owns), newest);
}

/// What it has now is why somebody looks, so nothing of that is ever left out. Of what it did
/// lately there are the last five, and what it owns gets the rest.
#[test]
fn what_an_agent_has_now_goes_before_what_it_did_and_what_it_owns() {
    let b = Bench::quick();
    let one = b.agent("agent-a", "one");
    let make = |count: usize| -> Vec<String> {
        (0..count)
            .map(|nth| b.issue(&format!("number {nth}")))
            .collect()
    };
    let did = make(8);
    for id in &did {
        claim(&b, &one, id);
        b.store.unclaim(&one.ctx(), id, None).unwrap();
        b.pass(1000);
    }
    let counts = || {
        let work = b.store.crew_at_work().unwrap().remove(0).work;
        (work.has.len(), work.lately, work.owns.len(), work.all)
    };
    let (has, lately, owned, all) = counts();
    assert_eq!((has, lately.len(), owned, all), (0, 5, 0, 8));
    assert_eq!(lately[0].row.id, did[7]);
    make(30).iter().for_each(|id| owns(&b, &one, id));
    let (has, lately, owned, all) = counts();
    assert_eq!((has, lately.len(), owned, all), (0, 5, 15, 38));
    make(17).iter().for_each(|id| claim(&b, &one, id));
    let (has, lately, owned, all) = counts();
    assert_eq!((has, lately.len(), owned, all), (17, 3, 0, 55));
    make(5).iter().for_each(|id| claim(&b, &one, id));
    let (has, lately, owned, all) = counts();
    assert_eq!((has, lately.len(), owned, all), (22, 0, 0, 60));
}

#[test]
fn what_became_of_an_issue_is_told_for_a_day() {
    let b = Bench::quick();
    let (one, two) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let [done, let_go, good, bad] = ["done", "let go", "good", "bad"].map(|title| b.issue(title));
    // `agent-a` works on three and lets one go. `agent-b` checks two of them.
    for id in [&done, &good, &bad] {
        claim(&b, &one, id);
        b.store.done(&one.ctx(), id, "It works.").unwrap();
        b.pass(MINUTE);
    }
    claim(&b, &one, &let_go);
    b.store.unclaim(&one.ctx(), &let_go, None).unwrap();
    b.pass(MINUTE);
    for (id, pass) in [(&good, true), (&bad, false)] {
        claim(&b, &two, id);
        b.store.check(&two.ctx(), id, pass, "I looked.").unwrap();
        b.pass(MINUTE);
    }
    // What was sent back isn't done any more, whatever its agent said.
    let expected = [
        (let_go.as_str(), Became::LetGo),
        (&good, Became::Done),
        (&done, Became::Done),
    ];
    assert_eq!(lately(&work(&b, &one)), expected);
    let expected = [(bad.as_str(), Became::SentBack), (&good, Became::Checked)];
    assert_eq!(lately(&work(&b, &two)), expected);

    // Whoever has it again has it, and nothing is said of before.
    claim(&b, &one, &let_go);
    let now = work(&b, &one);
    assert_eq!(ids(&now.has), [&let_go]);
    assert_eq!(lately(&now).len(), 2);

    b.sleep(DAY - 5 * MINUTE);
    assert!(!work(&b, &two).lately.is_empty());
    b.sleep(6 * MINUTE);
    assert_eq!(lately(&work(&b, &two)), []);
}

/// What it did with an issue lately says more than that it owns it too, and nobody has to read
/// about one issue twice.
#[test]
fn each_issue_is_said_once_also_if_the_agent_owns_it() {
    let b = Bench::quick();
    let (one, two) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let [waits, let_go, back, checked] =
        ["waits", "let go", "back", "checked"].map(|title| b.issue(title));
    for id in [&waits, &let_go, &back] {
        owns(&b, &one, id);
        claim(&b, &one, id);
    }
    b.store.unclaim(&one.ctx(), &let_go, None).unwrap();
    b.pass(MINUTE);
    b.store.done(&one.ctx(), &waits, "It works.").unwrap();
    b.store.done(&one.ctx(), &back, "It works.").unwrap();
    // Of what was sent back nothing is said under what it did, so it is there as its own.
    claim(&b, &two, &back);
    b.store.check(&two.ctx(), &back, false, "No.").unwrap();
    status(&b, &checked, "needs_check");
    owns(&b, &two, &checked);
    claim(&b, &two, &checked);
    b.store.check(&two.ctx(), &checked, false, "No.").unwrap();

    for work in [
        work(&b, &one),
        b.store.crew_at_work().unwrap().remove(0).work,
    ] {
        let expected = [
            (waits.as_str(), Became::Done),
            (let_go.as_str(), Became::LetGo),
        ];
        assert_eq!(lately(&work), expected);
        assert_eq!(ids(&work.owns), [&back]);
        assert_eq!(work.all, 3);
    }
    let of_two = work(&b, &two);
    assert_eq!(
        (of_two.owns.len(), of_two.lately.len(), of_two.all),
        (0, 2, 2)
    );
    // After a day it is only one of those that it owns again.
    b.sleep(DAY + MINUTE);
    let later = work(&b, &one);
    assert_eq!((later.owns.len(), later.lately.len(), later.all), (3, 0, 3));
}

/// Nobody has to claim an issue to finish it, and then no claim says who did.
#[test]
fn what_was_finished_without_a_claim_is_done_too() {
    let b = Bench::quick();
    let (one, two) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let [never, claimed, back, again] =
        ["never", "claimed", "back", "again"].map(|title| b.issue(title));
    claim(&b, &one, &claimed);
    for id in [&never, &claimed, &back, &again] {
        b.store.done(&one.ctx(), id, "It works.").unwrap();
        b.pass(MINUTE);
    }
    let when = |id: &str| {
        let lately = work(&b, &one).lately.into_iter();
        lately
            .filter(|one| one.row.id == id)
            .map(|one| one.at)
            .next()
    };
    let its_word = when(&never);
    for (id, pass) in [(&never, true), (&back, false), (&again, false)] {
        claim(&b, &two, id);
        b.store.check(&two.ctx(), id, pass, "I looked.").unwrap();
        b.pass(MINUTE);
    }
    // Of the one that was sent back and that it then let go, that is the last thing.
    claim(&b, &one, &again);
    b.store.unclaim(&one.ctx(), &again, None).unwrap();
    let expected = [
        (again.as_str(), Became::LetGo),
        (&claimed, Became::Done),
        (&never, Became::Done),
    ];
    for work in [
        work(&b, &one),
        b.store.crew_at_work().unwrap().remove(0).work,
    ] {
        assert_eq!((lately(&work), work.all), (expected.to_vec(), 3));
    }
    // The time is that of its own word, and not of the check.
    assert_eq!(when(&never), its_word);
    let of_two = work(&b, &two);
    assert_eq!((of_two.lately.len(), of_two.all), (3, 3));
    // What the owner finishes is nobody's.
    let owners = b.issue("the owner's");
    b.store.done(&owner_ctx(), &owners, "").unwrap();
    assert_eq!(work(&b, &one).all, 3);
    assert_eq!(work(&b, &two).all, 3);
    // And after a day it is over.
    b.sleep(DAY - 8 * MINUTE);
    assert!(when(&never).is_some());
    b.sleep(2 * MINUTE);
    assert_eq!(when(&never), None);
    b.sleep(10 * MINUTE);
    assert_eq!(work(&b, &one), AgentWork::default());
}

/// The owner's verdict ends the check that an agent has, in the same words as its own.
#[test]
fn the_owners_verdict_isnt_the_agents() {
    let b = Bench::quick();
    let one = b.agent("agent-a", "one");
    for pass in [true, false] {
        let id = b.issue(if pass { "good" } else { "bad" });
        status(&b, &id, "needs_check");
        claim(&b, &one, &id);
        b.store
            .check_as_shown(
                &owner_ctx(),
                &id,
                pass,
                "I looked myself.",
                b.shown(&id).as_ref(),
            )
            .unwrap();
        assert_eq!(work(&b, &one).lately[0].what, Became::LetGo, "{pass}");
    }
}

#[test]
fn an_issue_in_the_trash_is_nowhere() {
    let b = Bench::quick();
    let one = b.agent("agent-a", "one");
    let [has, was] = ["has", "was"].map(|title| b.issue(title));
    claim(&b, &one, &was);
    b.store.unclaim(&one.ctx(), &was, None).unwrap();
    claim(&b, &one, &has);
    b.store.ask(&one.ctx(), question(&has)).unwrap();
    assert_eq!(work(&b, &one).waiting_on_you, 1);
    seed(&b, "seed", "UPDATE issues SET trashed_at = 1");
    assert_eq!(work(&b, &one), AgentWork::default());
}

#[test]
fn its_open_questions_are_counted() {
    let b = Bench::quick();
    let (one, two) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let id = b.issue("one");
    let ask = b.store.ask(&one.ctx(), question(&id)).unwrap();
    assert_eq!(work(&b, &one).waiting_on_you, 1);
    assert_eq!(work(&b, &two).waiting_on_you, 0);
    b.store.answer(&owner_ctx(), ask, "This one.").unwrap();
    assert_eq!(work(&b, &one).waiting_on_you, 0);
    // One in a team that is in the trash waits for nobody.
    b.store.ask(&one.ctx(), question(&id)).unwrap();
    assert_eq!(work(&b, &one).waiting_on_you, 1);
    seed(&b, "seed", "UPDATE teams SET trashed_at = 1");
    assert_eq!(work(&b, &one).waiting_on_you, 0);
}

// ---- Somebody who is retired ----

/// It is in no line of the crew, and nothing counts for it any more. Its account stays what it
/// was, for others at once and for itself when it is back.
#[test]
fn a_retired_agent_has_no_line_and_comes_back_to_its_account() {
    let b = Bench::quick();
    let (one, two) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let new = new("Second", AiProgram::Claude, false);
    b.store.add_account(&owner_ctx(), &new, "x").unwrap();
    seed(&b, "seed", "UPDATE crew SET account_label = 'Second'");
    let [has, owned] = ["has", "owned"].map(|title| b.issue(title));
    claim(&b, &one, &has);
    owns(&b, &one, &owned);
    b.store.ask(&one.ctx(), question(&has)).unwrap();
    assert_eq!(b.store.agents_at_work().unwrap(), 1);
    let account = |agent: &Agent| b.store.account_of(agent.id).unwrap().1.unwrap();
    let before = account(&one);

    let kind = nonlinear_core::TrashKind::Crew;
    common::bin::trash(&b, kind, one.id);
    let names = || -> Vec<String> {
        let crew = b.store.crew_at_work().unwrap().into_iter();
        crew.map(|one| one.crew.name).collect()
    };
    assert_eq!(names(), ["agent-b"]);
    assert_eq!(b.store.agents_at_work().unwrap(), 0);
    // Whoever still has its page open hears why it is gone.
    let words = "\"agent-a\" is retired.";
    for refused in [
        b.store.member_at_work(one.id).map(|_| ()),
        b.store.work_of(one.id).map(|_| ()),
        b.store.account_of(one.id).map(|_| ()),
    ] {
        assert!(
            matches!(&refused, Err(CoreError::NotFound(why)) if why == words),
            "{refused:?}"
        );
    }
    assert_eq!(account(&two), before);

    b.pass(MINUTE);
    b.store
        .put_back(&owner_ctx(), kind, &one.id.to_string())
        .unwrap();
    assert_eq!(names(), ["agent-a", "agent-b"]);
    assert_eq!(account(&one), before);
    let back = member(&b, &one);
    assert!(!back.crew.on_shift && !back.working);
    // What it had went when it was retired, and that is all there is to tell.
    let work = back.work;
    assert_eq!(
        (work.has.len(), work.checks.len(), work.owns.len()),
        (0, 0, 0)
    );
    assert_eq!(lately(&work), [(has.as_str(), Became::LetGo)]);
}

// ---- Who counts as being at work ----

/// The list of the crew and the app's question before it quits go by the same.
#[test]
fn working_is_on_shift_with_an_issue_and_the_app_counts_the_same() {
    let b = Bench::quick();
    let one = b.agent("agent-a", "one");
    let is = |on_shift: bool, working: bool| {
        let now = member(&b, &one);
        assert_eq!((now.crew.on_shift, now.working), (on_shift, working));
        assert_eq!(b.store.agents_at_work().unwrap(), u32::from(working));
    };
    is(true, false);
    claim(&b, &one, &b.issue("one"));
    is(true, true);
    b.store.sign_off(&one.ctx()).unwrap();
    is(false, false);

    // Its program has ended. The issue waits for the next run, and nobody works on it.
    let place = nonlinear_wire::Place {
        program: "claude".into(),
        folder: b.dir.path().join(format!("crew-{}", one.id)),
        worktree: None,
        session: Some("a run".into()),
        program_run: None,
        settings: None,
    };
    // Each request is a new one.
    let ctx = || nonlinear_core::Ctx {
        session: None,
        ..one.ctx()
    };
    let on = SignOn {
        program: "claude".into(),
        folder: place.folder.clone(),
        worktree: None,
        external_id: place.session.clone(),
        hooked: true,
        wrapped: true,
        take_over: false,
    };
    let session = b.store.sign_on(&ctx(), on).unwrap();
    is(true, false);
    let run = Agent {
        session,
        ..one.clone()
    };
    claim(&b, &run, &b.issue("two"));
    is(true, true);
    let spot = Spot::look_up(&place).unwrap();
    b.store
        .report(&ctx(), "claude", &spot, Report::Ended)
        .unwrap();
    is(false, false);
    assert_eq!(member(&b, &one).work.has.len(), 1);
}

#[test]
fn whoever_was_silent_for_too_long_isnt_on_shift() {
    let b = Bench::quick();
    let one = b.agent("agent-a", "one");
    let never = nonlinear_core::NewCrew {
        name: "agent-b".into(),
        family: "two".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    };
    let (never, _) = b.store.add_crew(&owner_ctx(), never).unwrap();
    let never = b.store.member_at_work(never).unwrap();
    assert_eq!((never.crew.on_shift, never.last_heard), (false, None));

    let heard = member(&b, &one).last_heard.unwrap();
    b.pass(5 * MINUTE);
    b.store.heard(&one.session, Sign::Hook).unwrap();
    assert_eq!(member(&b, &one).last_heard, Some(heard + 5 * MINUTE));
    b.pass(3 * HOUR);
    assert!(!member(&b, &one).crew.on_shift);
    // The Mac slept, which counts against nobody.
    b.store.sign_off(&one.ctx()).unwrap();
    let two = b.agent("agent-c", "one");
    b.sleep(10 * HOUR);
    assert!(member(&b, &two).crew.on_shift);
}

/// A long history must not make the page slow: what is looked up goes by an index, or
/// through the claims once.
#[test]
fn the_history_isnt_read_from_end_to_end() {
    let b = Bench::quick();
    let one = b.agent("agent-a", "one");
    let id = b.issue("one");
    status(&b, &id, "needs_check");
    claim(&b, &one, &id);
    b.store.check(&one.ctx(), &id, true, "Fine.").unwrap();
    let asked = common::listen_to_reading(&b);
    b.store.crew_at_work().unwrap();
    let asked = asked.lock().unwrap().clone();
    assert!(!asked.is_empty());
    for sql in asked {
        for step in plan(&b, &sql, Some(1)) {
            assert!(!step.starts_with("SCAN events"), "{sql}: {step}");
        }
    }
}

// ---- Accounts ----

fn new(label: &str, program: AiProgram, own_key: bool) -> NewAccount {
    NewAccount {
        label: label.into(),
        program,
        own_key,
        usual: false,
    }
}

#[test]
fn the_usual_sign_ins_are_always_there_and_others_come_after() {
    let b = Bench::quick();
    let labels = || -> Vec<(Option<i64>, String)> {
        let all = b.store.accounts().unwrap().into_iter();
        all.map(|one| (one.id, one.label)).collect()
    };
    let usual = [
        (None, "Claude".to_owned()),
        (None, "Codex".into()),
        (None, "Antigravity".into()),
    ];
    assert_eq!(labels(), usual);
    let add = |label: &str, program, own_key, folder: &str| {
        b.store
            .add_account(&owner_ctx(), &new(label, program, own_key), folder)
    };
    let at = newest_event(&b);
    assert_eq!(
        add(" Second ", AiProgram::Claude, false, "x1").unwrap(),
        Some(1)
    );
    assert_eq!(
        add("Codex 2", AiProgram::Codex, false, "x2").unwrap(),
        Some(2)
    );
    assert_eq!(add("GLM", AiProgram::Claude, true, "x3").unwrap(), Some(3));
    let more = labels();
    assert_eq!(more[..3], usual);
    assert_eq!(more[3], (Some(1), "Second".into()));
    let third = b.store.accounts().unwrap().pop().unwrap();
    assert_eq!(third.folder.as_deref(), Some("x3"));
    assert!(third.own_key);
    assert_eq!(b.store.changes_since(at).unwrap().parts, [Part::Crew]);
}

#[test]
fn an_account_that_cant_be_is_refused_in_words() {
    let b = Bench::quick();
    let add = |label: &str, program, own_key| {
        let added = b
            .store
            .add_account(&owner_ctx(), &new(label, program, own_key), "x");
        match added {
            Err(CoreError::Invalid(why)) => why,
            other => panic!("{other:?}"),
        }
    };
    assert!(add("CLAUDE", AiProgram::Claude, false).contains("\"Claude\" already"));
    assert!(add("  ", AiProgram::Claude, false).contains("empty"));
    assert!(add("a\nb", AiProgram::Claude, false).contains("line breaks"));
    assert!(add("Two", AiProgram::Antigravity, false).contains("whole Mac"));
    assert!(add("Two", AiProgram::Codex, true).contains("Claude"));
    assert_eq!(b.store.accounts().unwrap().len(), 3);
    // And nobody but the owner adds one.
    let one = b.agent("agent-a", "one");
    let theirs = b
        .store
        .add_account(&one.ctx(), &new("Two", AiProgram::Claude, false), "x");
    assert!(matches!(theirs, Err(CoreError::Forbidden(_))));
    let hooks = b.store.note_hooks(&one.ctx(), "claude", "Claude", true);
    assert!(matches!(hooks, Err(CoreError::Forbidden(_))));
}

#[test]
fn an_agents_account_is_found_by_its_name() {
    let b = Bench::quick();
    let one = b.agent("agent-a", "one");
    let runs_on = |label: Option<&str>| {
        let label = label.map_or("NULL".into(), |label| format!("'{label}'"));
        seed(
            &b,
            "seed",
            &format!("UPDATE crew SET account_label = {label}"),
        );
        let (label, account) = b.store.account_of(one.id).unwrap();
        (label, account.map(|account| account.id))
    };
    b.store
        .add_account(&owner_ctx(), &new("Second", AiProgram::Claude, false), "x")
        .unwrap();
    assert_eq!(runs_on(None), (None, None));
    assert_eq!(runs_on(Some("Claude")), (Some("Claude".into()), Some(None)));
    let second = (Some("second".into()), Some(Some(1)));
    assert_eq!(runs_on(Some("second")), second);
    assert_eq!(runs_on(Some("By hand")), (Some("By hand".into()), None));
}

// ---- Hooks ----

#[test]
fn it_is_known_since_when_there_are_hooks_and_when_one_last_spoke() {
    let b = Bench::quick();
    let note = |added| {
        let ctx = owner_ctx();
        b.store.note_hooks(&ctx, "claude", "Claude", added).unwrap();
        b.store.hooks_added().unwrap()
    };
    assert!(b.store.hooks_added().unwrap().is_empty());
    let first = note(true)["claude"];
    b.pass(MINUTE);
    assert_eq!(note(true)["claude"], first + MINUTE);
    assert!(note(false).is_empty());

    // Each place has a sign of its own, and none of them is a line in the history.
    assert!(b.store.hook_signs().unwrap().is_empty());
    let before = newest_event(&b);
    b.store.note_hook_sign("claude").unwrap();
    b.pass(MINUTE);
    b.store.note_hook_sign("codex").unwrap();
    let signs = b.store.hook_signs().unwrap();
    let then = first + MINUTE;
    let expected = [
        ("claude".to_owned(), then),
        ("codex".to_owned(), then + MINUTE),
    ];
    assert_eq!(signs, expected.into());
    b.store.note_hook_sign("claude").unwrap();
    assert_eq!(b.store.hook_signs().unwrap()["claude"], then + MINUTE);
    assert_eq!(newest_event(&b), before);
}

#[test]
fn an_undone_waiting_verdict_leaves_the_check_let_go() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    seed(&b, "seed", "UPDATE sessions SET external_id = 'shared'");
    let id = b.issue("One");
    claim(&b, &a, &id);
    b.store.done(&a.ctx(), &id, "Built.").unwrap();
    claim(&b, &z, &id);
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let checked = [(id.as_str(), Became::Checked)];
    assert_eq!(lately(&work(&b, &z)), checked);
    let back = b.store.undo(&owner_ctx(), newest_event(&b), None).unwrap();
    let crew = b.store.crew_at_work().unwrap();
    let checker = crew.iter().find(|one| one.crew.id == z.id).unwrap();
    assert_eq!(lately(&checker.work), [(id.as_str(), Became::LetGo)]);
    assert_eq!(checker.work, work(&b, &z));
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(lately(&work(&b, &z)), checked);
}
