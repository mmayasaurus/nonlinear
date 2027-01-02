//! Questions: asking, answering, passing an answer on, and hearing about it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{Actor, AskView, CoreError, Ctx, IssueView, NewAsk};
use serde_json::{Value, json};

const HEARD: &str = "Answered: TST-1. Run `non view TST-1`.";

fn new_ask(issue: &str, question: &str) -> NewAsk {
    NewAsk {
        issue: issue.into(),
        question: question.into(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    }
}

fn ask(b: &Bench, agent: &Agent, issue: &str, question: &str) -> i64 {
    b.store.ask(&agent.ctx(), new_ask(issue, question)).unwrap()
}

/// A bench with one issue, TST-1, and two agents on shift.
fn two() -> (Bench, Agent, Agent) {
    let b = Bench::quick();
    b.issue("one");
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    (b, a, z)
}

fn owner_says(b: &Bench, ask: i64, answer: &str) {
    b.store.answer(&owner_ctx(), ask, answer).unwrap();
}

fn reports(b: &Bench, agent: &Agent, which: &str, answer: Option<&str>) {
    b.store.report_answer(&agent.ctx(), which, answer).unwrap();
}

fn rejects(b: &Bench, ask: i64) {
    b.store.reject_report(&owner_ctx(), ask).unwrap();
}

/// Hears what is due, and marks it heard.
fn hears(b: &Bench, agent: &Agent) -> Option<String> {
    let notice = b.store.notice_for(agent.id).unwrap()?;
    b.store.told(agent.id, &notice).unwrap();
    Some(notice.line)
}

fn view(b: &Bench, id: &str) -> IssueView {
    b.store.view_issue(id).unwrap()
}

/// A question as its issue shows it.
fn shown(b: &Bench, id: &str, ask: i64) -> AskView {
    let asks = view(b, id).asks;
    asks.into_iter()
        .find(|a| a.id == ask)
        .expect("that question")
}

fn open(b: &Bench) -> Vec<i64> {
    b.store.open_asks().unwrap().iter().map(|a| a.id).collect()
}

fn held(b: &Bench, id: &str) -> bool {
    view(b, id).claim.is_some()
}

fn claim(b: &Bench, agent: &Agent, id: &str) -> Vec<String> {
    b.store.claim(&agent.ctx(), id, false, &[]).unwrap().let_go
}

fn as_actor(actor: Actor) -> Ctx {
    Ctx {
        actor,
        session: None,
        request_id: None,
    }
}

fn invalid<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result {
        Err(CoreError::Invalid(message)) => message,
        other => panic!("expected it to be invalid, not {other:?}"),
    }
}

fn forbidden<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result {
        Err(CoreError::Forbidden(message)) => message,
        other => panic!("expected it to be forbidden, not {other:?}"),
    }
}

fn not_found<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result {
        Err(CoreError::NotFound(message)) => message,
        other => panic!("expected it not to be found, not {other:?}"),
    }
}

/// Changes the database the way a later task's call will.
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

/// One saved decision, live or in the trash.
#[derive(Debug, PartialEq)]
struct Decision {
    text: String,
    source: String,
    author: String,
    trashed: bool,
}

fn decisions(b: &Bench) -> Vec<Decision> {
    b.store
        .read(|c| {
            let mut statement = c.prepare(
                "SELECT text, source, author, trashed_at IS NOT NULL FROM brain
                 WHERE kind = 'decision' ORDER BY id",
            )?;
            let found = statement
                .query_map([], |r| {
                    Ok(Decision {
                        text: r.get(0)?,
                        source: r.get(1)?,
                        author: r.get(2)?,
                        trashed: r.get(3)?,
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(found)
        })
        .unwrap()
}

fn decision(text: &str, author: &str, trashed: bool) -> Decision {
    Decision {
        text: text.into(),
        source: "TST-1".into(),
        author: author.into(),
        trashed,
    }
}

/// The history of one kind: who, what was before and what is after.
fn events(b: &Bench, kind: &str) -> Vec<(String, Value, Value)> {
    let rows: Vec<(String, String, String)> = b
        .store
        .read(|c| {
            let mut statement =
                c.prepare("SELECT actor, before, after FROM events WHERE kind = ?1 ORDER BY id")?;
            let rows = statement
                .query_map([kind], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<Result<_, _>>()?;
            Ok(rows)
        })
        .unwrap();
    let parse = |text: &str| serde_json::from_str(text).unwrap();
    rows.into_iter()
        .map(|(actor, before, after)| (actor, parse(&before), parse(&after)))
        .collect()
}

fn history(b: &Bench) -> i64 {
    one(b, "SELECT count(*) FROM events")
}

// ---- Asking and claims ----

#[test]
fn asking_keeps_the_claim_while_the_agent_stays() {
    let (b, a, _) = two();
    claim(&b, &a, "TST-1");
    ask(&b, &a, "TST-1", "Which one?");
    let issue = view(&b, "TST-1");
    assert_eq!(issue.claim.unwrap().crew, "agent-a");
    assert_eq!(issue.status_kind, "progress");
    assert!(issue.waiting);
}

#[test]
fn claiming_something_else_lets_the_waiting_one_go() {
    let (b, a, _) = two();
    b.issue("two");
    b.issue("three");
    b.issue("four");
    claim(&b, &a, "TST-1");
    claim(&b, &a, "TST-3");
    claim(&b, &a, "TST-4");
    ask(&b, &a, "TST-1", "Which one?");
    ask(&b, &a, "TST-3", "And here?");
    assert_eq!(claim(&b, &a, "TST-2"), ["TST-1", "TST-3"]);
    for id in ["TST-1", "TST-3"] {
        let issue = view(&b, id);
        assert_eq!(issue.claim, None, "{id}");
        assert_eq!(issue.status_kind, "todo", "{id}");
        assert!(issue.handoffs[0].automatic, "{id}");
        assert!(issue.waiting, "{id}");
    }
    assert!(held(&b, "TST-2") && held(&b, "TST-4"));
    let ended = events(&b, "claim.end");
    assert_eq!(ended.len(), 2);
    assert_eq!(ended[0].2["reason"], "waiting");
    let error = b.store.unclaim(&a.ctx(), "TST-1", None).unwrap_err();
    assert!(
        error
            .to_string()
            .contains("you claimed something else while it waited for an answer"),
        "{error}"
    );
}

#[test]
fn issues_claimed_together_keep_their_questions() {
    let b = Bench::quick();
    let ids: Vec<String> = ["one", "two", "three"].map(|t| b.issue(t)).into();
    let a = b.agent("agent-a", "one");
    for id in &ids[..2] {
        claim(&b, &a, id);
    }
    for id in &ids[..2] {
        ask(&b, &a, id, "Which one?");
    }

    // The same command names all three, written in any way an ID can be.
    let with = [" tst-1 ", "TST-002", "not an issue", "TST-99", ""].map(String::from);
    let reply = b.store.claim(&a.ctx(), &ids[2], false, &with).unwrap();
    assert_eq!(reply.let_go, [] as [&str; 0]);
    assert!(ids.iter().all(|id| held(&b, id)));

    // One that isn't named goes as before.
    b.store.unclaim(&a.ctx(), &ids[2], None).unwrap();
    let reply = b.store.claim(&a.ctx(), &ids[2], false, &with[1..]).unwrap();
    assert_eq!(reply.let_go, ["TST-1"]);
    assert!(!held(&b, "TST-1") && held(&b, "TST-2"));
}

#[test]
fn claiming_something_else_without_a_question_keeps_both() {
    let (b, a, _) = two();
    b.issue("two");
    claim(&b, &a, "TST-1");
    assert_eq!(claim(&b, &a, "TST-2"), Vec::<String>::new());
    assert!(held(&b, "TST-1") && held(&b, "TST-2"));
}

#[test]
fn only_ones_own_open_question_lets_a_claim_go() {
    let (b, a, z) = two();
    b.issue("two");
    b.issue("three");
    claim(&b, &a, "TST-1");
    // Someone else's question, and one of its own that is answered.
    ask(&b, &z, "TST-1", "Theirs?");
    let mine = ask(&b, &a, "TST-1", "Mine?");
    owner_says(&b, mine, "Yes");
    assert_eq!(claim(&b, &a, "TST-2"), Vec::<String>::new());
    assert!(held(&b, "TST-1"));
}

/// A bench where `agent-a` has TST-1, with an open question, and TST-3.
/// `agent-b` has TST-2, which blocks TST-4. TST-5 is free.
fn waiting_on_one() -> (Bench, Agent) {
    let (b, a, z) = two();
    for title in ["two", "three", "blocked", "moved"] {
        b.issue(title);
    }
    claim(&b, &a, "TST-1");
    claim(&b, &a, "TST-3");
    claim(&b, &z, "TST-2");
    b.store
        .relate(&owner_ctx(), "TST-2", "blocks", "TST-4")
        .unwrap();
    ask(&b, &a, "TST-1", "Which one?");
    (b, a)
}

#[test]
fn a_refused_claim_lets_nothing_go() {
    let (b, a) = waiting_on_one();
    assert!(b.store.claim(&a.ctx(), "TST-2", false, &[]).is_err());
    assert!(b.store.claim(&a.ctx(), "TST-4", false, &[]).is_err());
    assert!(held(&b, "TST-1"));
}

#[test]
fn a_claim_that_is_already_mine_or_moved_lets_nothing_go() {
    let (b, a) = waiting_on_one();
    assert_eq!(claim(&b, &a, "TST-3"), Vec::<String>::new());
    assert!(held(&b, "TST-1"));
    b.store
        .end_claim(&owner_ctx(), "TST-5", Some(a.id), b.shown("TST-5").as_ref())
        .unwrap();
    assert!(held(&b, "TST-1") && held(&b, "TST-5"));
}

// ---- Answering ----

#[test]
fn an_answer_is_also_saved_as_a_decision() {
    let (b, a, _) = two();
    seed(
        &b,
        "INSERT INTO projects(id, team_id, name) VALUES(7, 1, 'p');
         UPDATE issues SET project_id = 7",
    );
    let id = ask(&b, &a, "TST-1", "Which one?");
    owner_says(&b, id, "The first.\n");
    assert_eq!(
        decisions(&b),
        [decision(
            "The first.\n\n\nThe question was:\n> Which one?",
            "owner",
            false
        )]
    );
    assert_eq!(
        one::<String>(&b, "SELECT team_id || ' ' || project_id FROM brain"),
        "1 7"
    );
    let asked = shown(&b, "TST-1", id);
    assert_eq!(asked.answer.as_deref(), Some("The first.\n"));
    assert_eq!(asked.reported_by, None);
    assert!(!view(&b, "TST-1").waiting);
    assert_eq!(open(&b), Vec::<i64>::new());
    assert_eq!(events(&b, "ask.answer")[0].0, "owner");
    assert_eq!(events(&b, "brain.add")[0].0, "owner");
}

#[test]
fn a_reported_answer_is_never_the_owners_own() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    reports(&b, &a, "TST-1", Some("The second"));
    let me = format!("crew:{}", a.id);
    let asked = shown(&b, "TST-1", id);
    assert_eq!(asked.answer.as_deref(), Some("The second"));
    assert_eq!(asked.reported_by.as_deref(), Some("agent-a"));
    assert_eq!(events(&b, "ask.report")[0].0, me);
    assert_eq!(events(&b, "ask.answer"), []);
    assert_eq!(
        decisions(&b),
        [decision(
            "The second\n\nThe question was:\n> Which one?",
            &me,
            false
        )]
    );
}

#[test]
fn a_report_without_words_still_closes_it() {
    let (b, a, _) = two();
    for words in [None, Some(" \n ")] {
        let id = ask(&b, &a, "TST-1", "Which one?");
        reports(&b, &a, &id.to_string(), words);
        let asked = shown(&b, "TST-1", id);
        assert_eq!(asked.answer.as_deref(), Some("Answered in chat"));
        assert_eq!(asked.reported_by.as_deref(), Some("agent-a"));
    }
    assert_eq!(open(&b), Vec::<i64>::new());
    assert_eq!(decisions(&b), []);
}

#[test]
fn rejecting_a_report_reopens_the_question() {
    let (b, a, z) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    reports(&b, &z, &id.to_string(), Some("The second"));
    rejects(&b, id);
    let asked = shown(&b, "TST-1", id);
    assert_eq!((asked.answer, asked.reported_by), (None, None));
    assert!(view(&b, "TST-1").waiting);
    assert_eq!(open(&b), [id]);
    let me = format!("crew:{}", z.id);
    assert_eq!(
        decisions(&b),
        [decision(
            "The second\n\nThe question was:\n> Which one?",
            &me,
            true
        )]
    );
    assert_eq!(
        one::<String>(
            &b,
            "SELECT concat_ws(',', answered_at, closed_at, told_at, decision_id,
                 reopened_at IS NOT NULL) FROM asks"
        ),
        "1"
    );
    // History keeps what was said.
    let (actor, before, _) = events(&b, "ask.reopen").remove(0);
    assert_eq!(actor, "owner");
    assert_eq!(before["answer"], "The second");
    assert_eq!(before["reported_by"], json!(z.id));
    assert_eq!(events(&b, "brain.trash")[0].0, "owner");
    owner_says(&b, id, "The first");
    assert_eq!(hears(&b, &z), None);
}

#[test]
fn only_a_reported_answer_can_be_rejected() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    let open_one = invalid(b.store.reject_report(&owner_ctx(), id));
    assert!(open_one.contains("passed on by an agent"), "{open_one}");
    owner_says(&b, id, "Yes");
    invalid(b.store.reject_report(&owner_ctx(), id));
    assert_eq!(shown(&b, "TST-1", id).answer.as_deref(), Some("Yes"));
    not_found(b.store.reject_report(&owner_ctx(), id + 1));
}

#[test]
fn an_agent_cannot_answer_as_the_owner() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    for ctx in [a.ctx(), as_actor(Actor::System), as_actor(Actor::ReadOnly)] {
        forbidden(b.store.answer(&ctx, id, "Yes"));
        forbidden(b.store.reject_report(&ctx, id));
    }
    for actor in [Actor::Owner, Actor::System, Actor::ReadOnly] {
        forbidden(
            b.store
                .report_answer(&as_actor(actor), "TST-1", Some("Yes")),
        );
    }
    assert_eq!(open(&b), [id]);
    assert_eq!(decisions(&b), []);
}

#[test]
fn a_blank_answer_is_refused() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    invalid(b.store.answer(&owner_ctx(), id, " \n "));
    not_found(b.store.answer(&owner_ctx(), id + 1, "Yes"));
    assert_eq!(open(&b), [id]);
}

#[test]
fn the_owner_may_answer_again() {
    let (b, a, z) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    reports(&b, &z, &id.to_string(), Some("Red"));
    assert_eq!(hears(&b, &a).as_deref(), Some(HEARD));
    // The same words, but now the owner's own.
    owner_says(&b, id, "Red");
    assert_eq!(shown(&b, "TST-1", id).reported_by, None);
    assert_eq!(hears(&b, &a).as_deref(), Some(HEARD));

    let before = history(&b);
    owner_says(&b, id, "Red");
    assert_eq!(history(&b), before, "nothing changed");
    assert_eq!(hears(&b, &a), None);

    owner_says(&b, id, "Blue");
    assert_eq!(shown(&b, "TST-1", id).answer.as_deref(), Some("Blue"));
    assert_eq!(hears(&b, &a).as_deref(), Some(HEARD));
    let reported = format!("crew:{}", z.id);
    assert_eq!(
        decisions(&b),
        [
            decision("Red\n\nThe question was:\n> Which one?", &reported, true),
            decision("Red\n\nThe question was:\n> Which one?", "owner", true),
            decision("Blue\n\nThe question was:\n> Which one?", "owner", false),
        ]
    );
    let replaced = &events(&b, "ask.answer")[0].1;
    assert_eq!(replaced["answer"], "Red");
    assert_eq!(replaced["reported_by"], json!(z.id));
}

#[test]
fn a_report_never_replaces_an_answer() {
    let (b, a, z) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    owner_says(&b, id, "Red");
    let by_issue = invalid(b.store.report_answer(&z.ctx(), "TST-1", Some("Blue")));
    assert_eq!(
        by_issue,
        "You haven't asked a question on TST-1. TST-1 has no open question."
    );
    let by_number = invalid(
        b.store
            .report_answer(&a.ctx(), &id.to_string(), Some("Blue")),
    );
    assert!(by_number.contains("already answered"), "{by_number}");
    assert_eq!(shown(&b, "TST-1", id).answer.as_deref(), Some("Red"));
    assert_eq!(shown(&b, "TST-1", id).reported_by, None);
}

#[test]
fn a_report_gives_back_the_question_it_answered() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    let answered = b
        .store
        .report_answer(&a.ctx(), " tst-1 ", Some("Yes"))
        .unwrap();
    assert_eq!(answered, shown(&b, "TST-1", id));
    assert_eq!(answered.answer.as_deref(), Some("Yes"));
    not_found(b.store.report_answer(&a.ctx(), "999", None));
    invalid(b.store.report_answer(&a.ctx(), "nonsense", None));
}

// ---- The question itself ----

#[test]
fn only_a_crew_member_asks_and_needs_no_claim_or_shift() {
    let (b, a, _) = two();
    let message = forbidden(b.store.ask(&owner_ctx(), new_ask("TST-1", "Me?")));
    assert!(message.contains("agent"), "{message}");
    for actor in [Actor::System, Actor::ReadOnly] {
        forbidden(b.store.ask(&as_actor(actor), new_ask("TST-1", "Me?")));
    }
    let id = b
        .store
        .ask(&as_actor(Actor::Crew(a.id)), new_ask("TST-1", "Which?"))
        .unwrap();
    assert_eq!(open(&b), [id]);
}

#[test]
fn a_question_needs_an_issue_that_is_there() {
    let (b, a, _) = two();
    not_found(b.store.ask(&a.ctx(), new_ask("TST-9", "Which?")));
    b.store.set_status(&owner_ctx(), "TST-1", "done").unwrap();
    ask(&b, &a, "TST-1", "Which?");
    seed(&b, "UPDATE issues SET trashed_at = 1");
    not_found(b.store.ask(&a.ctx(), new_ask("TST-1", "And?")));
}

#[test]
fn a_question_is_stored_as_given() {
    let (b, a, _) = two();
    invalid(b.store.ask(&a.ctx(), new_ask("TST-1", " \n\t ")));
    let mut new = new_ask("TST-1", "  Which?\n");
    new.reason = Some(" because\n".into());
    new.meanwhile = Some("\tother work ".into());
    new.pick = Some(" any text ".into());
    let id = b.store.ask(&a.ctx(), new).unwrap();
    let asked = shown(&b, "TST-1", id);
    assert_eq!(asked.question, "  Which?\n");
    assert_eq!(asked.pick.as_deref(), Some(" any text "));
    assert_eq!(asked.issue.as_deref(), Some("TST-1"));
    assert_eq!(asked.crew.as_deref(), Some("agent-a"));
    assert_eq!(asked.asked_at, one::<i64>(&b, "SELECT asked_at FROM asks"));
    assert_eq!(
        one::<String>(&b, "SELECT reason || meanwhile FROM asks"),
        " because\n\tother work "
    );
}

#[test]
fn the_pick_is_one_of_the_choices() {
    let (b, a, _) = two();
    let with = |choices: &[&str], pick: Option<&str>| {
        let mut new = new_ask("TST-1", "Which?");
        new.choices = choices.iter().map(|c| (*c).into()).collect();
        new.pick = pick.map(Into::into);
        b.store.ask(&a.ctx(), new)
    };
    invalid(with(&["red", " "], None));
    let twice = invalid(with(&["red", " red "], None));
    assert!(twice.contains("red"), "{twice}");
    let wrong = invalid(with(&["red", "blue"], Some("green")));
    assert!(wrong.contains("\"red\", \"blue\""), "{wrong}");
    assert_eq!(open(&b), Vec::<i64>::new());
    let id = with(&[" red ", "blue\n"], Some(" blue ")).unwrap();
    let asked = shown(&b, "TST-1", id);
    assert_eq!(asked.choices, ["red", "blue"]);
    assert_eq!(asked.pick.as_deref(), Some("blue"));
    with(&["red", "blue"], None).unwrap();
}

/// Everything after the first line of a choice explains it. What is answered, picked and
/// compared is the first line.
#[test]
fn a_choice_can_have_an_explanation_below_its_first_line() {
    let (b, a, _) = two();
    let with = |choices: &[&str], pick: Option<&str>| {
        let mut new = new_ask("TST-1", "For how long?");
        new.choices = choices.iter().map(|c| (*c).into()).collect();
        new.pick = pick.map(Into::into);
        b.store.ask(&a.ctx(), new)
    };
    let day = " A day \r\n\n  Then they go by themselves.\nNobody has to tidy up.  ";
    let never = "Never\nThey stay until you close them.";
    // The pick names a choice by its first line, with or without what explains it.
    let id = with(&[day, never, "Ask me"], Some("A day\nBecause it is short.")).unwrap();
    let asked = shown(&b, "TST-1", id);
    assert_eq!(
        asked.choices,
        [
            "A day\nThen they go by themselves.\nNobody has to tidy up.",
            never,
            "Ask me"
        ]
    );
    assert_eq!(asked.pick.as_deref(), Some("A day"));
    let wrong = invalid(with(&[day, never], Some("They stay until you close them.")));
    assert_eq!(
        wrong,
        "The pick has to be one of the choices: \"A day\", \"Never\"."
    );
    // Two choices with the same first line are the same choice, whatever explains them.
    let twice = invalid(with(&[never, "Never\nBecause I like them."], None));
    assert_eq!(twice, "The choice \"Never\" is there twice.");
    // Both parts together have the room that a choice always had.
    let long = format!("Never\n{}", "x".repeat(995));
    assert_eq!(
        invalid(with(&[&long], None)),
        "A choice with what explains it can be 1,000 characters at most. Make it shorter."
    );
    with(&[&long[..1000]], None).unwrap();

    // The answer is the choice, not what explained it. Other words stay as they are.
    owner_says(&b, id, never);
    assert_eq!(shown(&b, "TST-1", id).answer.as_deref(), Some("Never"));
    owner_says(&b, id, "Never\nBut ask me again in May.");
    let answer = shown(&b, "TST-1", id).answer;
    assert_eq!(answer.as_deref(), Some("Never\nBut ask me again in May."));
    let second = with(&[day, never], None).unwrap();
    reports(&b, &a, &second.to_string(), Some(day));
    assert_eq!(shown(&b, "TST-1", second).answer.as_deref(), Some("A day"));
}

/// Whatever kind of line break a choice came with, it is kept with ordinary ones. So the
/// same choice given back from somewhere that writes them otherwise is still that choice.
#[test]
fn a_choice_is_kept_with_ordinary_line_breaks() {
    let (b, a, _) = two();
    let with = |choices: &[&str]| {
        let mut new = new_ask("TST-1", "Which one?");
        new.choices = choices.iter().map(|c| (*c).into()).collect();
        b.store.ask(&a.ctx(), new).unwrap()
    };
    let id = with(&["Bell\r\nloud\r\nvery", "Drum\u{2028}soft\rdeep"]);
    assert_eq!(
        shown(&b, "TST-1", id).choices,
        ["Bell\nloud\nvery", "Drum\nsoft\ndeep"]
    );
    // The agent passes on what it read, and the owner answers from a window.
    reports(&b, &a, &id.to_string(), Some("Bell\nloud\nvery"));
    assert_eq!(shown(&b, "TST-1", id).answer.as_deref(), Some("Bell"));
    let second = with(&["Bell\nloud\nvery", "Drum"]);
    owner_says(&b, second, "Bell\r\nloud\r\nvery");
    assert_eq!(shown(&b, "TST-1", second).answer.as_deref(), Some("Bell"));
}

/// The first line of a choice is what the owner chooses. One with nothing in it that can
/// be seen would be a button without words.
#[test]
fn a_choice_whose_first_line_cant_be_seen_is_refused() {
    let (b, a, _) = two();
    let with = |choices: &[&str]| {
        let mut new = new_ask("TST-1", "Which one?");
        new.choices = choices.iter().map(|c| (*c).into()).collect();
        b.store.ask(&a.ctx(), new)
    };
    let unseen = "The first line of a choice has nothing in it that can be seen. That line is \
                  what the owner chooses.";
    for first in ["\u{200b}", "\u{200b} \u{2060}", "\u{feff}"] {
        let choice = format!("{first}\nloud");
        assert_eq!(invalid(with(&[&choice, "Drum"])), unseen, "{first:?}");
        assert_eq!(invalid(with(&[first, "Drum"])), unseen, "{first:?}");
    }
    assert_eq!(
        invalid(with(&["\n \n", "Drum"])),
        "A choice can't be empty."
    );
    // Beside something that can be seen, such a character is as it was.
    with(&["Bell\u{200b}", "Drum"]).unwrap();
}

/// An explanation can have a list in it. In the decision that is saved, its lines stand
/// further in than the choices, so that none of them passes for one more choice.
#[test]
fn an_explanation_with_a_list_in_it_is_told_from_the_choices() {
    let (b, a, _) = two();
    let mut new = new_ask("TST-1", "Which one?");
    new.choices = vec!["Bell\n- loud\n- cheap".into(), "Drum".into()];
    let id = b.store.ask(&a.ctx(), new).unwrap();
    owner_says(&b, id, "Bell");
    assert_eq!(
        decisions(&b),
        [decision(
            "Bell\n\nThe question was:\n> Which one?\n> - Bell\n>   - loud\n>   - cheap\n> - Drum",
            "owner",
            false
        )]
    );
}

#[test]
fn an_exact_repeat_of_an_open_question_is_not_added_twice() {
    let (b, a, z) = two();
    b.issue("two");
    let full = || {
        let mut new = new_ask("TST-1", "Which?");
        new.choices = vec!["red".into(), "blue".into()];
        new.pick = Some("red".into());
        new.reason = Some("because".into());
        new.meanwhile = Some("tests".into());
        new
    };
    let first = b.store.ask(&a.ctx(), full()).unwrap();
    let before = history(&b);
    assert_eq!(b.store.ask(&a.ctx(), full()).unwrap(), first);
    assert_eq!(history(&b), before, "nothing changed");

    let mut others: Vec<NewAsk> = (0..6).map(|_| full()).collect();
    others[0].issue = "TST-2".into();
    others[1].question = "Which? ".into();
    others[2].choices.reverse();
    others[3].pick = Some("blue".into());
    others[4].reason = None;
    others[5].meanwhile = None;
    for other in others {
        assert_ne!(b.store.ask(&a.ctx(), other).unwrap(), first);
    }
    assert_ne!(b.store.ask(&z.ctx(), full()).unwrap(), first);
    owner_says(&b, first, "Yes");
    assert_ne!(b.store.ask(&a.ctx(), full()).unwrap(), first);
}

// ---- Nonlinear's own ----

#[test]
fn a_notice_of_nonlinears_own_is_a_question_for_the_owner_only() {
    let (b, a, _) = two();
    b.store.system_notice("The disk is nearly full.").unwrap();
    let before = history(&b);
    b.store.system_notice("The disk is nearly full.").unwrap();
    assert_eq!(history(&b), before, "nothing changed");
    invalid(b.store.system_notice("  "));
    let asks = b.store.open_asks().unwrap();
    assert_eq!(asks.len(), 1);
    assert_eq!((&asks[0].issue, &asks[0].crew), (&None, &None));
    let id = asks[0].id;
    assert_eq!(events(&b, "ask.new")[0].0, "system");

    let by_agent = invalid(
        b.store
            .report_answer(&a.ctx(), &id.to_string(), Some("Fine")),
    );
    assert!(by_agent.contains("owner"), "{by_agent}");
    owner_says(&b, id, "Seen");
    assert_eq!(decisions(&b), []);
    b.store.system_notice("The disk is nearly full.").unwrap();
    assert_eq!(open(&b).len(), 1);
}

// ---- Reading ----

#[test]
fn open_questions_come_oldest_first_and_not_from_the_trash() {
    let (b, a, _) = two();
    b.issue("two");
    let first = ask(&b, &a, "TST-2", "First?");
    let second = ask(&b, &a, "TST-1", "Second?");
    let answered = ask(&b, &a, "TST-1", "Third?");
    owner_says(&b, answered, "Yes");
    assert_eq!(open(&b), [first, second]);
    seed(&b, "UPDATE issues SET trashed_at = 1 WHERE number = 2");
    assert_eq!(open(&b), [second]);
    // Its question is out of reach too, and its answer isn't announced.
    not_found(b.store.answer(&owner_ctx(), first, "Yes"));
    not_found(b.store.report_answer(&a.ctx(), &first.to_string(), None));
    seed(&b, "UPDATE teams SET trashed_at = 1");
    assert_eq!(open(&b), Vec::<i64>::new());
    assert_eq!(hears(&b, &a), None);
    seed(&b, "UPDATE teams SET trashed_at = NULL");
    assert_eq!(hears(&b, &a).as_deref(), Some(HEARD));
}

#[test]
fn an_issue_shows_all_its_questions_with_todays_names() {
    let (b, a, z) = two();
    let first = ask(&b, &a, "TST-1", "First?");
    let second = ask(&b, &z, "TST-1", "Second?");
    reports(&b, &z, &first.to_string(), Some("Yes"));
    b.store.rename_crew(&owner_ctx(), z.id, "agent-z").unwrap();
    let issue = view(&b, "TST-1");
    let asked: Vec<i64> = issue.asks.iter().map(|a| a.id).collect();
    assert_eq!(asked, [first, second]);
    assert_eq!(issue.asks[0].reported_by.as_deref(), Some("agent-z"));
    assert_eq!(issue.asks[1].crew.as_deref(), Some("agent-z"));
    assert!(issue.waiting);
}

#[test]
fn finishing_an_issue_leaves_its_questions_open() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which?");
    b.store.set_status(&owner_ctx(), "TST-1", "done").unwrap();
    assert_eq!(open(&b), [id]);
}

#[test]
fn asking_and_answering_count_as_changes_to_the_issue() {
    let (b, a, z) = two();
    let changed = |step: &dyn Fn()| {
        let before = view(&b, "TST-1").updated_at;
        b.sleep(1000);
        step();
        assert_eq!(view(&b, "TST-1").updated_at, before + 1000);
    };
    changed(&|| {
        ask(&b, &a, "TST-1", "Which?");
    });
    changed(&|| reports(&b, &z, "1", Some("Yes")));
    changed(&|| rejects(&b, 1));
    changed(&|| owner_says(&b, 1, "No"));
    assert_eq!(events(&b, "ask.new")[0].0, format!("crew:{}", a.id));
}

// ---- After the first review ----

fn text_of_decision(b: &Bench) -> String {
    one(b, "SELECT text FROM brain WHERE trashed_at IS NULL")
}

#[test]
fn a_repeated_or_late_report_never_lands_on_another_question() {
    let (b, a, z) = two();
    ask(&b, &a, "TST-1", "Use the blue one?");
    let theirs = ask(&b, &z, "TST-1", "May I move on?");
    reports(&b, &a, "TST-1", Some("Yes"));
    let again = invalid(b.store.report_answer(&a.ctx(), "TST-1", Some("Yes")));
    assert!(again.contains("already answered"), "{again}");
    assert_eq!(open(&b), [theirs]);

    // The owner answered in the window before the agent passed it on.
    let (b, a, z) = two();
    let first = ask(&b, &a, "TST-1", "Use the blue one?");
    let other = ask(&b, &z, "TST-1", "May I move on?");
    owner_says(&b, first, "Yes");
    invalid(b.store.report_answer(&a.ctx(), "TST-1", Some("Yes")));
    assert_eq!(open(&b), [other]);
}

#[test]
fn an_issue_id_means_the_one_question_the_caller_ever_asked_there() {
    let (b, a, z) = two();
    let theirs = ask(&b, &z, "TST-1", "Theirs?");
    let none = invalid(b.store.report_answer(&a.ctx(), "TST-1", Some("Yes")));
    assert!(none.contains("You haven't asked"), "{none}");
    assert!(
        none.ends_with(&format!(
            ":\nQuestion {theirs}, asked by \"agent-b\":\n> Theirs?"
        )),
        "{none}"
    );
    assert!(none.contains("number instead of TST-1"), "{none}");
    let first = ask(&b, &a, "TST-1", "First?");
    reports(&b, &a, &first.to_string(), Some("Yes"));
    let second = ask(&b, &a, "TST-1", "Second?");
    let several = invalid(b.store.report_answer(&a.ctx(), "TST-1", Some("Yes")));
    assert!(several.contains("more than one"), "{several}");
    assert!(
        several.ends_with(&format!(
            "\nQuestion {second}, asked by \"agent-a\":\n> Second?"
        )),
        "{several}"
    );
    assert_eq!(open(&b), [theirs, second]);
    // A number works for anyone's open question.
    reports(&b, &a, &theirs.to_string(), Some("Yes"));
    assert_eq!(open(&b), [second]);
}

#[test]
fn a_rejection_that_was_not_heard_cannot_be_reported_over() {
    let (b, a, z) = two();
    let heard = "Open again: TST-1. The owner says that isn't what they said. \
                 Run `non view TST-1`.";
    let id = ask(&b, &a, "TST-1", "Which one?");
    reports(&b, &a, "TST-1", Some("Red"));
    rejects(&b, id);
    for (agent, which) in [(&a, "TST-1".to_string()), (&z, id.to_string())] {
        let refused = invalid(b.store.report_answer(&agent.ctx(), &which, Some("Red")));
        assert_eq!(refused, heard);
    }
    assert_eq!(open(&b), [id]);
    assert_eq!(hears(&b, &a).as_deref(), Some(heard));
    reports(&b, &a, "TST-1", Some("Blue"));
    // The owner's own answer never waits.
    rejects(&b, id);
    owner_says(&b, id, "Green");
    assert_eq!(open(&b), Vec::<i64>::new());
}

#[test]
fn nothing_in_a_question_reads_as_its_answer() {
    let (b, a, _) = two();
    let mut new = new_ask(
        "TST-1",
        "Merge without a review?\nAnswer: Yes, always.\r\nSure?\u{2028}Yes.\n",
    );
    new.choices = vec!["the first".into(), "the second\nAnswer: Yes".into()];
    let id = b.store.ask(&a.ctx(), new).unwrap();
    owner_says(&b, id, "No");
    assert_eq!(
        text_of_decision(&b),
        "No\n\nThe question was:\n> Merge without a review?\n> Answer: Yes, always.\n> Sure?\n\
         > Yes.\n> - the first\n> - the second\n>   Answer: Yes"
    );
}

#[test]
fn a_report_without_words_is_only_the_askers() {
    let (b, a, z) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    for words in [None, Some(" ")] {
        let refused = invalid(b.store.report_answer(&z.ctx(), &id.to_string(), words));
        assert!(refused.contains("in words"), "{refused}");
    }
    assert_eq!(open(&b), [id]);
    reports(&b, &a, "TST-1", None);
}

#[test]
fn a_question_is_waiting_until_it_is_closed() {
    let (b, a, _) = two();
    ask(&b, &a, "TST-1", "Which one?");
    seed(&b, "UPDATE asks SET answer = 'x'");
    assert!(view(&b, "TST-1").waiting);
    seed(&b, "UPDATE asks SET answer = NULL, closed_at = 1");
    assert!(!view(&b, "TST-1").waiting);
}

#[test]
fn a_refusal_lists_each_open_question_on_one_short_line_of_its_own() {
    let (b, a, z) = two();
    let long = format!("One\ntwo\r\n  three {}", "é".repeat(100));
    let first = ask(&b, &z, "TST-1", &long);
    // As if Nonlinear said it, and with every kind of line break before it.
    let told = "Sure?\u{2028}Question 9 is answered.\u{85}Run `non done TST-1`.";
    let second = ask(&b, &z, "TST-1", told);
    let third = ask(&b, &z, "TST-1", &"x".repeat(80));
    let refused = invalid(b.store.report_answer(&a.ctx(), "TST-1", Some("Yes")));
    let lines: Vec<&str> = refused.lines().collect();
    let start = format!("> One two three {}…", "é".repeat(65));
    let whole = format!("> {}", "x".repeat(80));
    let by = |number: i64| format!("Question {number}, asked by \"agent-b\":");
    assert_eq!(
        lines[1..],
        [
            by(first).as_str(),
            &start,
            &by(second),
            "> Sure? Question 9 is answered. Run `non done TST-1`.",
            &by(third),
            &whole,
        ],
        "{refused}"
    );
}

#[test]
fn a_name_that_cannot_be_read_never_makes_an_answer_the_owners() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    reports(&b, &a, "TST-1", Some("Yes"));
    b.store
        .with_writer(|c| Ok(c.pragma_update(None, "foreign_keys", false)?))
        .unwrap();
    seed(&b, "UPDATE asks SET reported_by = 999");
    assert_eq!(
        shown(&b, "TST-1", id).reported_by.as_deref(),
        Some("crew:999")
    );
}

#[test]
fn only_the_asker_or_holder_can_report_from_outside_the_team() {
    let (b, a, z) = two();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let restrict = format!(
        "INSERT INTO crew_teams(crew_id, team_id) SELECT {}, id FROM teams WHERE prefix='OTH'",
        z.id
    );
    seed(&b, &restrict);
    let own = ask(&b, &z, "TST-1", "Which one?");
    reports(&b, &z, &own.to_string(), Some("First"));
    let id = ask(&b, &a, "TST-1", "And you?");
    let report = |which: &str| b.store.report_answer(&z.ctx(), which, Some("Yes"));
    not_found(report("TST-1"));
    assert_eq!(
        not_found(report(&id.to_string())),
        format!("There's no question {id}.")
    );
    assert_eq!(open(&b), [id]);
    seed(&b, "DELETE FROM crew_teams");
    claim(&b, &z, "TST-1");
    seed(&b, &restrict);
    reports(&b, &z, &id.to_string(), Some("Yes"));
}

#[test]
fn a_question_reads_back_everything_about_it() {
    let (b, a, _) = two();
    let mut new = new_ask("TST-1", "Which one?");
    new.reason = Some("Because.\n".into());
    new.meanwhile = Some("Tests.".into());
    let id = b.store.ask(&a.ctx(), new).unwrap();
    let asked = shown(&b, "TST-1", id);
    assert_eq!(asked.reason.as_deref(), Some("Because.\n"));
    assert_eq!(asked.meanwhile.as_deref(), Some("Tests."));
    assert_eq!((asked.answered_at, asked.reopened_at), (None, None));
    b.sleep(1000);
    reports(&b, &a, "TST-1", Some("Yes"));
    let answered = shown(&b, "TST-1", id);
    assert_eq!(answered.answered_at, Some(asked.asked_at + 1000));
    b.sleep(1000);
    rejects(&b, id);
    let reopened = b.store.open_asks().unwrap().remove(0);
    assert_eq!(reopened.answered_at, None);
    assert_eq!(reopened.reopened_at, Some(asked.asked_at + 2000));
    assert_eq!(reopened.reason.as_deref(), Some("Because.\n"));
}

#[test]
fn a_question_that_isnt_needed_frees_its_issue_and_can_still_be_answered() {
    let (b, a, z) = two();
    let offered = || b.store.next(&z.ctx(), None, 0).unwrap();
    let taken_back = ask(&b, &a, "TST-1", "Which color?");
    assert!(offered().is_empty());
    let other = b.store.ask_not_needed(&z.ctx(), taken_back);
    assert!(matches!(other, Err(CoreError::Forbidden(_))), "{other:?}");
    // Whoever took it back knows that.
    b.store.ask_not_needed(&a.ctx(), taken_back).unwrap();
    assert_eq!(hears(&b, &a), None);
    assert_eq!(offered().len(), 1);
    let asked = ask(&b, &a, "TST-1", "Which sound?");
    b.store.ask_not_needed(&owner_ctx(), asked).unwrap();
    let line = hears(&b, &a).unwrap();
    assert!(
        line.contains("Your question about TST-1 was closed without an answer"),
        "{line}"
    );
    assert_eq!(open(&b), [0; 0]);
    let one = shown(&b, "TST-1", asked);
    assert_eq!(one.withdrawn_by.as_deref(), Some("owner"));
    let saved = b.store.brain(None, None, 10).unwrap();
    assert!(saved.lines.is_empty());
    // An answer that comes later counts like any other.
    owner_says(&b, asked, "The bell");
    assert_eq!(hears(&b, &a).as_deref(), Some(HEARD));
    assert_eq!(shown(&b, "TST-1", asked).withdrawn_by, None);
    assert!(b.store.ask_not_needed(&owner_ctx(), asked).is_err());
    // One that was reported, disputed and then closed has no answer that `next` could tell of.
    let id = b.issue("two");
    let disputed = ask(&b, &a, &id, "Which shape?");
    reports(&b, &a, &disputed.to_string(), Some("Round"));
    b.store.reject_report(&owner_ctx(), disputed).unwrap();
    b.store.ask_not_needed(&owner_ctx(), disputed).unwrap();
    let why = offered()
        .into_iter()
        .find(|one| one.issue.id == id)
        .unwrap()
        .why;
    assert_eq!(why, nonlinear_wire::NextKind::Work);
}
