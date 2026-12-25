//! Questions: asking, answering, passing an answer on, and hearing about it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::Barrier;
use std::thread;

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
    let b = Bench::new();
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

fn hears(b: &Bench, agent: &Agent) -> Option<String> {
    b.store.notice_for(agent.id).unwrap()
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
    b.store.claim(&agent.ctx(), id, false).unwrap().let_go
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
        assert!(issue.handoff.unwrap().automatic, "{id}");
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
    assert!(b.store.claim(&a.ctx(), "TST-2", false).is_err());
    assert!(b.store.claim(&a.ctx(), "TST-4", false).is_err());
    assert!(held(&b, "TST-1"));
}

#[test]
fn a_claim_that_is_already_mine_or_moved_lets_nothing_go() {
    let (b, a) = waiting_on_one();
    assert_eq!(claim(&b, &a, "TST-3"), Vec::<String>::new());
    assert!(held(&b, "TST-1"));
    b.store
        .end_claim(&owner_ctx(), "TST-5", Some(a.id))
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
        [decision("Which one?\nAnswer: The first.\n", "owner", false)]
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
        [decision("Which one?\nAnswer: The second", &me, false)]
    );
}

#[test]
fn a_report_without_words_still_closes_it() {
    let (b, a, _) = two();
    for words in [None, Some(" \n ")] {
        let id = ask(&b, &a, "TST-1", "Which one?");
        reports(&b, &a, "TST-1", words);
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
    reports(&b, &z, "TST-1", Some("The second"));
    rejects(&b, id);
    let asked = shown(&b, "TST-1", id);
    assert_eq!((asked.answer, asked.reported_by), (None, None));
    assert!(view(&b, "TST-1").waiting);
    assert_eq!(open(&b), [id]);
    let me = format!("crew:{}", z.id);
    assert_eq!(
        decisions(&b),
        [decision("Which one?\nAnswer: The second", &me, true)]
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
    reports(&b, &z, "TST-1", Some("Red"));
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
            decision("Which one?\nAnswer: Red", &reported, true),
            decision("Which one?\nAnswer: Red", "owner", true),
            decision("Which one?\nAnswer: Blue", "owner", false),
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
    assert_eq!(by_issue, "TST-1 has no open question.");
    let by_number = invalid(
        b.store
            .report_answer(&a.ctx(), &id.to_string(), Some("Blue")),
    );
    assert!(by_number.contains("already answered"), "{by_number}");
    assert_eq!(shown(&b, "TST-1", id).answer.as_deref(), Some("Red"));
    assert_eq!(shown(&b, "TST-1", id).reported_by, None);
}

#[test]
fn a_report_goes_to_the_question_that_is_meant() {
    let (b, a, z) = two();
    let theirs = ask(&b, &z, "TST-1", "Theirs?");
    // The only open one, whoever asked.
    reports(&b, &a, " tst-1 ", Some("Yes"));
    assert_eq!(shown(&b, "TST-1", theirs).answer.as_deref(), Some("Yes"));

    // The caller's own, out of several.
    let mine = ask(&b, &a, "TST-1", "Mine?");
    let other = ask(&b, &z, "TST-1", "Other?");
    reports(&b, &a, "TST-1", Some("Mine it is"));
    assert_eq!(open(&b), [other]);
    assert_eq!(
        shown(&b, "TST-1", mine).answer.as_deref(),
        Some("Mine it is")
    );

    // Two of its own: nobody guesses.
    let first = ask(&b, &a, "TST-1", "First?");
    let second = ask(&b, &a, "TST-1", "Second?");
    let message = invalid(b.store.report_answer(&a.ctx(), "TST-1", Some("Yes")));
    for part in [
        format!("{other}: \"Other?\", asked by \"agent-b\""),
        format!("{first}: \"First?\", asked by \"agent-a\""),
        format!("{second}: \"Second?\", asked by \"agent-a\""),
        "number instead of TST-1".into(),
    ] {
        assert!(message.contains(&part), "{message}");
    }
    assert_eq!(open(&b), [other, first, second]);
    reports(&b, &a, &format!(" {second} "), Some("Yes"));
    assert_eq!(open(&b), [other, first]);
    not_found(b.store.report_answer(&a.ctx(), "999", None));
    invalid(b.store.report_answer(&a.ctx(), "nonsense", None));
}

#[test]
fn two_questions_of_others_are_not_guessed_between() {
    let (b, a, z) = two();
    ask(&b, &z, "TST-1", "One?");
    ask(&b, &z, "TST-1", "Two?");
    invalid(b.store.report_answer(&a.ctx(), "TST-1", Some("Yes")));
    assert_eq!(open(&b).len(), 2);
}

// ---- Hearing about it ----

#[test]
fn the_asker_hears_once() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    assert_eq!(hears(&b, &a), None);
    owner_says(&b, id, "Yes");
    assert_eq!(b.store.notice_for(a.id).unwrap().unwrap(), HEARD);
    assert_eq!(b.store.notice_for(a.id).unwrap(), None);
    let told = events(&b, "ask.told");
    assert_eq!(told.len(), 1);
    assert_eq!(told[0].0, "system");
}

#[test]
fn only_the_asker_is_told() {
    let (b, a, z) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    owner_says(&b, id, "Yes");
    assert_eq!(hears(&b, &z), None);
    assert!(hears(&b, &a).is_some());
}

#[test]
fn an_answer_the_asker_passed_on_itself_is_not_told_to_it() {
    let (b, a, z) = two();
    ask(&b, &a, "TST-1", "Which one?");
    reports(&b, &a, "TST-1", Some("Yes"));
    assert_eq!(hears(&b, &a), None);
    ask(&b, &a, "TST-1", "And now?");
    reports(&b, &z, "TST-1", Some("Yes"));
    assert_eq!(hears(&b, &a).as_deref(), Some(HEARD));
}

#[test]
fn every_change_after_a_reopening_reaches_the_asker() {
    let (b, a, z) = two();
    let again = "Open again: TST-1. The owner says that isn't what they said. \
                 Run `non view TST-1`.";
    let id = ask(&b, &a, "TST-1", "Which one?");
    // The asker passed this one on itself, and still hears that it was wrong.
    reports(&b, &a, "TST-1", Some("Red"));
    rejects(&b, id);
    assert_eq!(hears(&b, &a).as_deref(), Some(again));
    assert_eq!(hears(&b, &a), None);
    // Passed on by another, after the asker heard that it was open.
    reports(&b, &z, "TST-1", Some("Blue"));
    assert_eq!(hears(&b, &a).as_deref(), Some(HEARD));
    rejects(&b, id);
    assert_eq!(hears(&b, &a).as_deref(), Some(again));
    owner_says(&b, id, "Green");
    assert_eq!(hears(&b, &a).as_deref(), Some(HEARD));
    assert_eq!(hears(&b, &a), None);
}

#[test]
fn one_line_names_everything_that_is_due() {
    let (b, a, _) = two();
    b.issue("two");
    let first = ask(&b, &a, "TST-1", "One?");
    let twin = ask(&b, &a, "TST-1", "Another?");
    let second = ask(&b, &a, "TST-2", "Two?");
    owner_says(&b, first, "Yes");
    owner_says(&b, twin, "Yes");
    assert_eq!(
        hears(&b, &a).as_deref(),
        Some(HEARD),
        "one issue, named once"
    );
    let told = events(&b, "ask.told");
    let which: Vec<&Value> = told.iter().map(|event| &event.2["ask"]).collect();
    assert_eq!(which, [first, twin], "one for each question");

    owner_says(&b, first, "No");
    owner_says(&b, second, "Yes");
    assert_eq!(
        hears(&b, &a).as_deref(),
        Some("Answered: TST-1, TST-2. Run `non view` with each ID.")
    );
}

#[test]
fn answers_come_before_reopened_questions() {
    let (b, a, z) = two();
    b.issue("two");
    b.issue("three");
    let ids: Vec<i64> = ["TST-1", "TST-2", "TST-3"]
        .iter()
        .map(|issue| ask(&b, &a, issue, "Which one?"))
        .collect();
    reports(&b, &z, "TST-1", Some("Yes"));
    reports(&b, &z, "TST-2", Some("Yes"));
    hears(&b, &a);
    rejects(&b, ids[0]);
    rejects(&b, ids[1]);
    assert_eq!(
        hears(&b, &a).as_deref(),
        Some(
            "Open again: TST-1, TST-2. The owner says that isn't what they said. \
             Run `non view` with each ID."
        )
    );
    reports(&b, &z, "TST-1", Some("No"));
    hears(&b, &a);
    rejects(&b, ids[0]);
    owner_says(&b, ids[2], "Yes");
    assert_eq!(
        hears(&b, &a).as_deref(),
        Some(
            "Answered: TST-3. Run `non view TST-3`. Open again: TST-1. \
             The owner says that isn't what they said. Run `non view TST-1`."
        )
    );
}

#[test]
fn looking_when_nothing_is_due_writes_nothing() {
    let (b, a, _) = two();
    ask(&b, &a, "TST-1", "Which one?");
    let tick = "SELECT value FROM settings WHERE key = 'last_tick'";
    let before: String = one(&b, tick);
    b.sleep(1000);
    assert_eq!(hears(&b, &a), None);
    assert_eq!(one::<String>(&b, tick), before);
}

#[test]
fn replies_at_the_same_moment_deliver_a_notice_once() {
    let (b, a, _) = two();
    for round in 0..20 {
        let id = ask(&b, &a, "TST-1", &format!("Round {round}?"));
        owner_says(&b, id, "Yes");
        let together = Barrier::new(8);
        let heard: usize = thread::scope(|scope| {
            let threads: Vec<_> = (0..8)
                .map(|_| {
                    scope.spawn(|| {
                        together.wait();
                        usize::from(hears(&b, &a).is_some())
                    })
                })
                .collect();
            threads.into_iter().map(|t| t.join().unwrap()).sum()
        });
        assert_eq!(heard, 1, "round {round}");
    }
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
    changed(&|| reports(&b, &z, "TST-1", Some("Yes")));
    changed(&|| rejects(&b, 1));
    changed(&|| owner_says(&b, 1, "No"));
    assert_eq!(events(&b, "ask.new")[0].0, format!("crew:{}", a.id));
}
