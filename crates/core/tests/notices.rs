//! Telling an agent what its questions have come to.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::Barrier;
use std::thread;

use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{NewAsk, Notice};
use serde_json::Value;

const HEARD: &str = "Answered: TST-1. Run `non view TST-1`.";

fn ask(b: &Bench, agent: &Agent, issue: &str, question: &str) -> i64 {
    let new = NewAsk {
        issue: issue.into(),
        question: question.into(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    };
    b.store.ask(&agent.ctx(), new).unwrap()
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

fn due(b: &Bench, agent: &Agent) -> Option<Notice> {
    b.store.notice_for(agent.id).unwrap()
}

fn mark(b: &Bench, agent: &Agent, notice: &Notice) {
    b.store.told(agent.id, notice).unwrap();
}

/// Hears what is due, and marks it heard.
fn hears(b: &Bench, agent: &Agent) -> Option<String> {
    let notice = due(b, agent)?;
    mark(b, agent, &notice);
    Some(notice.line)
}

fn one<T: rusqlite::types::FromSql>(b: &Bench, sql: &str) -> T {
    b.store
        .read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?))
        .unwrap()
}

/// The history of one kind: who, and what is after.
fn events(b: &Bench, kind: &str) -> Vec<(String, Value)> {
    let rows: Vec<(String, String)> = b
        .store
        .read(|c| {
            let mut statement =
                c.prepare("SELECT actor, after FROM events WHERE kind = ?1 ORDER BY id")?;
            let rows = statement
                .query_map([kind], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?;
            Ok(rows)
        })
        .unwrap();
    rows.into_iter()
        .map(|(actor, after)| (actor, serde_json::from_str(&after).unwrap()))
        .collect()
}

fn history(b: &Bench) -> i64 {
    one(b, "SELECT count(*) FROM events")
}

fn last_tick(b: &Bench) -> String {
    one(b, "SELECT value FROM settings WHERE key = 'last_tick'")
}

#[test]
fn the_asker_hears_once() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    assert_eq!(hears(&b, &a), None);
    owner_says(&b, id, "Yes");
    let notice = due(&b, &a).unwrap();
    assert_eq!(notice.line, HEARD);
    mark(&b, &a, &notice);
    assert_eq!(due(&b, &a), None);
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
    reports(&b, &z, "2", Some("Yes"));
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
    reports(&b, &z, "1", Some("Blue"));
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
    let which: Vec<&Value> = told.iter().map(|event| &event.1["ask"]).collect();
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
    reports(&b, &z, "1", Some("Yes"));
    reports(&b, &z, "2", Some("Yes"));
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
    reports(&b, &z, "1", Some("No"));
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
fn looking_writes_nothing_and_the_notice_stays_until_it_is_marked() {
    let (b, a, _) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    let before = (last_tick(&b), history(&b));
    b.sleep(1000);
    assert_eq!(due(&b, &a), None);
    assert_eq!((last_tick(&b), history(&b)), before);
    owner_says(&b, id, "Yes");
    let before = (last_tick(&b), history(&b));
    b.sleep(1000);
    // A reply that gets lost costs nothing: it is there again for the next.
    let first = due(&b, &a).unwrap();
    assert_eq!(due(&b, &a).as_ref(), Some(&first));
    assert_eq!((last_tick(&b), history(&b)), before);
    mark(&b, &a, &first);
    assert_eq!(due(&b, &a), None);
}

#[test]
fn marking_what_is_not_due_writes_nothing() {
    let (b, a, z) = two();
    let id = ask(&b, &a, "TST-1", "Which one?");
    owner_says(&b, id, "Yes");
    let notice = due(&b, &a).unwrap();
    // Another agent can't mark what it didn't ask.
    let before = (last_tick(&b), history(&b));
    b.sleep(1000);
    mark(&b, &z, &notice);
    assert_eq!((last_tick(&b), history(&b)), before);
    mark(&b, &a, &notice);
    let before = (last_tick(&b), history(&b));
    b.sleep(1000);
    mark(&b, &a, &notice);
    assert_eq!((last_tick(&b), history(&b)), before);
}

/// The clock stands still here, so every change is in the same millisecond.
#[test]
fn a_change_after_the_notice_was_made_stays_due() {
    let (b, a, z) = two();
    let again = "Open again: TST-1. The owner says that isn't what they said. \
                 Run `non view TST-1`.";
    let id = ask(&b, &a, "TST-1", "Which one?");
    reports(&b, &z, "1", Some("Red"));
    let answered = due(&b, &a).unwrap();
    rejects(&b, id);
    mark(&b, &a, &answered);
    let reopened = due(&b, &a).unwrap();
    assert_eq!(reopened.line, again);
    owner_says(&b, id, "Blue");
    mark(&b, &a, &reopened);
    let blue = due(&b, &a).unwrap();
    assert_eq!(blue.line, HEARD);
    owner_says(&b, id, "Green");
    mark(&b, &a, &blue);
    assert_eq!(due(&b, &a).unwrap().line, HEARD);
    assert_eq!(events(&b, "ask.told"), []);
}

#[test]
fn marking_covers_only_what_the_notice_told() {
    let (b, a, _) = two();
    b.issue("two");
    let first = ask(&b, &a, "TST-1", "One?");
    let second = ask(&b, &a, "TST-2", "Two?");
    owner_says(&b, first, "Yes");
    let notice = due(&b, &a).unwrap();
    owner_says(&b, second, "Yes");
    mark(&b, &a, &notice);
    assert_eq!(
        due(&b, &a).unwrap().line,
        "Answered: TST-2. Run `non view TST-2`."
    );
}

#[test]
fn replies_at_the_same_moment_mark_a_notice_once() {
    let (b, a, _) = two();
    for round in 0..20 {
        let id = ask(&b, &a, "TST-1", &format!("Round {round}?"));
        owner_says(&b, id, "Yes");
        let notice = due(&b, &a).unwrap();
        let together = Barrier::new(8);
        thread::scope(|scope| {
            for _ in 0..8 {
                scope.spawn(|| {
                    together.wait();
                    mark(&b, &a, &notice);
                });
            }
        });
        assert_eq!(events(&b, "ask.told").len(), round + 1, "round {round}");
    }
}

/// One that has no time of its answer, as an older copy may have it. It must not keep the
/// agent from hearing of the others, or from anything else: every reply looks for news.
#[test]
fn a_closed_question_without_a_time_is_skipped() {
    let (b, a, _) = two();
    b.issue("two");
    let first = ask(&b, &a, "TST-1", "Which one?");
    let second = ask(&b, &a, "TST-2", "And here?");
    owner_says(&b, first, "This one.");
    b.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            tx.conn
                .execute("UPDATE asks SET answered_at = NULL WHERE id = ?1", [first])?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    assert_eq!(hears(&b, &a), None);
    owner_says(&b, second, "That one.");
    let heard = hears(&b, &a);
    assert_eq!(
        heard.as_deref(),
        Some("Answered: TST-2. Run `non view TST-2`.")
    );
    assert_eq!(hears(&b, &a), None);
}
