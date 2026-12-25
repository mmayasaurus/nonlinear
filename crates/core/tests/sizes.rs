//! How much one call can hold: the limits, each at its edge, and what counts.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    Actor, CoreError, IssueView, ListFilter, NewAsk, NewIssue, Notice, NoticeAsk,
};
use rusqlite::trace::{TraceEvent, TraceEventCodes};
use serde_json::Value;

const MINUTE: i64 = 60_000;

fn new_issue() -> NewIssue {
    NewIssue {
        team: Some("TST".into()),
        title: "An issue".into(),
        description: String::new(),
        kind: None,
        area: None,
        priority: 0,
        project: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: Vec::new(),
        outside: false,
    }
}

fn new_ask(question: &str) -> NewAsk {
    NewAsk {
        issue: "TST-1".into(),
        question: question.into(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    }
}

fn view(b: &Bench, id: &str) -> IssueView {
    b.store.view_issue(id).unwrap()
}

fn count(b: &Bench, table: &str) -> i64 {
    b.store
        .read(|c| Ok(c.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))?))
        .unwrap()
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

/// It is refused in words that say the limit, and nothing is saved.
fn refused<T: std::fmt::Debug>(
    b: &Bench,
    limit: &str,
    call: impl FnOnce() -> Result<T, CoreError>,
) {
    let before = count(b, "events");
    let message = match call() {
        Err(CoreError::Invalid(message)) => message,
        other => panic!("{limit}: expected it to be invalid, not {other:?}"),
    };
    assert!(message.contains(limit), "{limit}: {message}");
    assert!(message.contains("at most"), "{limit}: {message}");
    // It says what to do, and doesn't give a long text back.
    assert!(message.matches(". ").count() == 1, "{limit}: {message}");
    assert!(message.len() < 300, "{limit}: {message}");
    assert_eq!(count(b, "events"), before, "{limit}");
}

/// This many characters, each of them two bytes, so that bytes don't pass for
/// characters.
fn long(characters: usize) -> String {
    "é".repeat(characters)
}

fn different(many: usize) -> Vec<String> {
    (0..many).map(|n| format!("number {n}")).collect()
}

// ---- Issues ----

#[test]
fn a_new_issue_holds_this_much_and_no_more() {
    type Fill = fn(&mut NewIssue, usize);
    let limits: [(&str, usize, Fill); 10] = [
        ("50 labels", 50, |new, n| new.labels = different(n)),
        ("200 lines", 200, |new, n| new.done_means = different(n)),
        ("500 touched files", 500, |new, n| {
            new.touches = different(n)
        }),
        ("500 characters", 500, |new, n| new.title = long(n)),
        ("2,000,000 characters", 2_000_000, |new, n| {
            new.description = long(n);
        }),
        ("100 characters", 100, |new, n| new.kind = Some(long(n))),
        ("100 characters", 100, |new, n| new.area = Some(long(n))),
        ("200 characters", 200, |new, n| new.labels = vec![long(n)]),
        ("1,000 characters", 1000, |new, n| {
            new.done_means = vec![long(n)];
        }),
        ("1,024 characters", 1024, |new, n| {
            new.touches = vec![long(n)]
        }),
    ];
    let b = Bench::new();
    for (limit, most, fill) in limits {
        let mut new = new_issue();
        fill(&mut new, most + 1);
        refused(&b, limit, || b.store.create_issue(&owner_ctx(), new, true));
        let mut new = new_issue();
        fill(&mut new, most);
        b.store.create_issue(&owner_ctx(), new, true).unwrap();
    }
    // None of the refused ones used up a number.
    assert_eq!(view(&b, "TST-10").touches, [long(1024)]);
    assert_eq!(count(&b, "issues"), 10);
}

#[test]
fn what_is_repeated_is_left_out_before_it_is_counted() {
    let b = Bench::new();
    let mut new = new_issue();
    for n in 0..50 {
        new.labels.push(format!("Label {n}"));
        new.labels.push(format!("LABEL  {n}"));
    }
    for n in 0..200 {
        new.done_means.push(format!("Line {n}"));
        new.done_means.push(format!(" Line {n}\n"));
    }
    for n in 0..500 {
        new.touches.push(format!("src/{n}.rs"));
        new.touches.push(format!("./src//x/../{n}.rs/"));
    }
    let id = b
        .store
        .create_issue(&owner_ctx(), new.clone(), true)
        .unwrap();
    let issue = view(&b, &id);
    assert_eq!(issue.labels.len(), 50);
    assert!(issue.labels.iter().all(|label| label.starts_with("Label ")));
    // As they were first written, in the same order.
    let lines: Vec<String> = issue.done_means.into_iter().map(|line| line.text).collect();
    assert_eq!(lines, Vec::from_iter((0..200).map(|n| format!("Line {n}"))));
    assert_eq!(
        issue.touches,
        Vec::from_iter((0..500).map(|n| format!("src/{n}.rs")))
    );

    // Lines that differ in capitals are two.
    let mut two = new_issue();
    two.done_means = vec!["It works".into(), "it works".into()];
    let id = b.store.create_issue(&owner_ctx(), two, true).unwrap();
    assert_eq!(view(&b, &id).done_means.len(), 2);
}

#[test]
fn the_labels_an_issue_has_count_with_the_one_that_is_added() {
    let b = Bench::new();
    let mut new = new_issue();
    new.labels = different(48);
    new.labels.push("Size › Small".into());
    let id = b.store.create_issue(&owner_ctx(), new, true).unwrap();
    let add = |label: &str| b.store.add_label(&owner_ctx(), &id, label);
    add("The last one").unwrap();
    let known = count(&b, "labels");
    refused(&b, "50 labels", || add("One too many"));
    assert_eq!(count(&b, "labels"), known, "it wasn't made either");

    // One that it has, and one that takes the place of another, are no more.
    add("the LAST one").unwrap();
    add("Size › Large").unwrap();
    let labels = view(&b, &id).labels;
    assert_eq!(labels.len(), 50);
    assert!(labels.contains(&"Size › Large".into()), "{labels:?}");

    // What is in the trash doesn't show on the issue, so it doesn't count.
    seed(
        &b,
        "UPDATE labels SET trashed_at = 1 WHERE name = 'number 7'",
    );
    add("Room again").unwrap();
    refused(&b, "50 labels", || add("One too many"));
    assert_eq!(view(&b, &id).labels.len(), 50);
}

#[test]
fn a_text_on_an_issue_holds_this_much_and_no_more() {
    let b = Bench::new();
    let id = b.issue("one");
    let (most, over) = (long(2_000_000), long(2_000_001));
    let owner = owner_ctx;
    let limit = "2,000,000 characters";
    refused(&b, limit, || b.store.comment(&owner(), &id, &over));
    refused(&b, limit, || {
        b.store.prove(&owner(), &id, None, &over, None)
    });
    refused(&b, limit, || b.store.resolve(&owner(), &id, &over));
    refused(&b, limit, || b.store.done(&owner(), &id, &over));
    assert_eq!(view(&b, &id).status_kind, "todo");
    b.store.comment(&owner(), &id, &most).unwrap();
    assert_eq!(view(&b, &id).comments[0].body, most);
}

/// Whatever comes of a request, the agent that made it is there.
#[test]
fn a_call_that_holds_too_much_is_still_a_sign_of_life() {
    let b = Bench::new();
    let id = b.issue("one");
    let a = b.agent("agent-a", "one");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let mut new = new_issue();
    new.labels = different(51);
    let mut ask = new_ask("Which?");
    ask.choices = different(21);
    for turn in 0..4 {
        b.pass(20 * MINUTE);
        if turn % 2 == 0 {
            let refused = b.store.create_issue(&a.ctx(), new.clone(), true);
            assert!(refused.unwrap_err().to_string().contains("50 labels"));
        } else {
            let refused = b.store.ask(&a.ctx(), ask.clone());
            assert!(refused.unwrap_err().to_string().contains("20 choices"));
        }
    }
    assert!(view(&b, &id).claim.is_some());
    // Whoever may only look hears that first.
    let looker = nonlinear_core::Ctx {
        actor: Actor::ReadOnly,
        session: None,
        request_id: None,
    };
    let refused = b.store.create_issue(&looker, new, true).unwrap_err();
    assert!(matches!(refused, CoreError::Forbidden(_)), "{refused}");
}

/// The same few labels, files and lines again and again are left out before the
/// change, which would make everybody else wait.
#[test]
fn leaving_out_what_is_repeated_keeps_nobody_waiting() {
    let b = Bench::new();
    let mut new = new_issue();
    // Each written in another way, so that each has to be looked at.
    for n in 0..60_000 {
        let blanks = " ".repeat(n % 97);
        new.labels.push(format!("a{blanks}b"));
        new.touches.push(format!("a/{}b", "./".repeat(n % 97)));
        new.done_means.push(format!("{blanks}It works"));
    }
    // When the change begins, and when it first asks about the issue. Nothing
    // waits for the disk before or between, so a busy one makes no difference.
    let heard = Arc::new(Mutex::new(Vec::new()));
    let list = Arc::clone(&heard);
    let write_down = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event {
            let sql = statement.sql().into_owned();
            list.lock().unwrap().push((sql, Instant::now()));
        }
    };
    b.store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(write_down))?))
        .unwrap();
    let since = Instant::now();
    b.store.create_issue(&owner_ctx(), new, true).unwrap();
    let heard = heard.lock().unwrap();
    let first = |words: &str| {
        let found = heard.iter().find(|(sql, _)| sql.contains(words));
        found.unwrap_or_else(|| panic!("nothing says {words}")).1
    };
    let (begins, asks) = (first("BEGIN IMMEDIATE"), first("FROM teams"));
    let (before, inside) = (begins - since, asks - begins);
    assert!(inside < before, "{inside:?} inside, {before:?} before");

    let issue = view(&b, "TST-1");
    assert_eq!(issue.labels.len(), 2, "one with a space and one without");
    assert_eq!(issue.touches, ["a/b"]);
    assert_eq!(issue.done_means.len(), 1);
}

// ---- Questions ----

#[test]
fn a_question_holds_this_much_and_no_more() {
    type Fill = fn(&mut NewAsk, usize);
    let limits: [(&str, usize, Fill); 6] = [
        ("20 choices", 20, |new, n| new.choices = different(n)),
        ("1,000 characters", 1000, |new, n| {
            new.choices = vec![long(n)];
        }),
        ("100,000 characters", 100_000, |new, n| {
            new.question = long(n);
        }),
        ("100,000 characters", 100_000, |new, n| {
            new.pick = Some(long(n));
        }),
        ("100,000 characters", 100_000, |new, n| {
            new.reason = Some(long(n));
        }),
        ("100,000 characters", 100_000, |new, n| {
            new.meanwhile = Some(long(n));
        }),
    ];
    let b = Bench::new();
    b.issue("one");
    let a = b.agent("agent-a", "one");
    for (limit, most, fill) in limits {
        let mut new = new_ask("Which?");
        fill(&mut new, most + 1);
        refused(&b, limit, || b.store.ask(&a.ctx(), new));
        let mut new = new_ask("Which?");
        fill(&mut new, most);
        b.store.ask(&a.ctx(), new).unwrap();
    }
    assert_eq!(b.store.open_asks().unwrap().len(), 6);
}

#[test]
fn an_answer_holds_this_much_and_no_more() {
    let b = Bench::new();
    b.issue("one");
    let a = b.agent("agent-a", "one");
    let (most, over) = (long(100_000), long(100_001));
    let limit = "100,000 characters";
    let ask = b.store.ask(&a.ctx(), new_ask("Which?")).unwrap();
    refused(&b, limit, || {
        b.store.report_answer(&a.ctx(), "TST-1", Some(&over))
    });
    refused(&b, limit, || b.store.answer(&owner_ctx(), ask, &over));
    assert_eq!(b.store.open_asks().unwrap().len(), 1);
    b.store
        .report_answer(&a.ctx(), "TST-1", Some(&most))
        .unwrap();
    b.store.answer(&owner_ctx(), ask, &most).unwrap();
}

/// A notice that couldn't be marked would come back for ever, so none is ever
/// about more than can be marked.
#[test]
fn a_notice_is_about_100_questions_and_the_rest_comes_next() {
    let b = Bench::new();
    b.issue("one");
    let a = b.agent("agent-a", "one");
    for n in 0..101 {
        let ask = b
            .store
            .ask(&a.ctx(), new_ask(&format!("Question {n}?")))
            .unwrap();
        b.store.answer(&owner_ctx(), ask, "Yes").unwrap();
    }
    let first = b.store.notice_for(a.id).unwrap().unwrap();
    let numbers: Vec<i64> = first.asks.iter().map(|about| about.ask).collect();
    assert_eq!(numbers, Vec::from_iter(1..=100));

    let about = |ask: i64| NoticeAsk {
        ask,
        changed_at: first.asks[0].changed_at,
    };
    let too_many = Notice {
        line: first.line.clone(),
        asks: (1..=101).map(about).collect(),
    };
    refused(&b, "100 questions", || b.store.told(a.id, &too_many));

    // The same ones again are no more.
    let mut twice = first.clone();
    twice.asks.extend(first.asks.iter().cloned());
    b.store.told(a.id, &twice).unwrap();
    let rest = b.store.notice_for(a.id).unwrap().unwrap();
    assert_eq!(rest.asks.len(), 1);
    assert_eq!(rest.asks[0].ask, 101);
    b.store.told(a.id, &rest).unwrap();
    assert!(b.store.notice_for(a.id).unwrap().is_none());
}

// ---- Looking, facts and folders ----

#[test]
fn a_search_holds_this_much_and_no_more() {
    let b = Bench::new();
    refused(&b, "1,000 characters", || b.store.search(&long(1001), 0));
    b.store.search(&long(1000), 0).unwrap();
}

#[test]
fn a_word_that_is_cut_counts_as_what_it_is_cut_into() {
    let b = Bench::new();
    let id = b.issue("Short");
    let words =
        |from: usize, to: usize| -> Vec<String> { (from..to).map(|n| format!("w{n}")).collect() };
    seed(
        &b,
        &format!(
            "UPDATE search SET body = '{}' WHERE kind = 'issue'",
            words(0, 32).join(" ")
        ),
    );
    let finds = |typed: &str| {
        let hits = b.store.search(typed, 0).unwrap();
        hits.iter().any(|hit| hit.id == id)
    };
    let absent = "absent1 absent2";
    // 32 words in one piece, and what comes after them isn't looked for.
    assert!(finds(&format!("{} {absent}", words(0, 32).join("-"))));
    assert!(!finds(&format!("{} {absent}", words(0, 31).join("-"))));
    // Of a piece that doesn't fit, its first words are looked for.
    assert!(finds(&format!("{}-absent", words(0, 32).join("-"))));
    assert!(!finds(&format!("{}-absent", words(0, 31).join("-"))));
    assert!(finds(&format!("{} w31-absent", words(0, 31).join("."))));
    // They still have to come one after the other.
    assert!(finds("w3-w4"));
    assert!(!finds("w4-w3"));
}

#[test]
fn a_fact_holds_this_much_and_no_more() {
    let b = Bench::new();
    let learn = |text: &str, source: Option<&str>| {
        b.store.learn(&owner_ctx(), "learned", text, source, None)
    };
    refused(&b, "100,000 characters", || learn(&long(100_001), None));
    learn(&long(100_000), None).unwrap();
    refused(&b, "1,000 characters", || {
        learn("a fact", Some(&long(1001)))
    });
    learn("a fact", Some(&long(1000))).unwrap();
}

#[test]
fn an_area_to_look_for_holds_as_much_as_one_can() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    for (characters, fits) in [(100, true), (101, false)] {
        let area = long(characters);
        let next = || b.store.next(&a.ctx(), Some(&area), 0);
        let filter = || ListFilter {
            area: Some(area.clone()),
            ..ListFilter::default()
        };
        let list = || b.store.list_issues(&owner_ctx(), filter());
        if fits {
            assert!(next().unwrap().is_empty() && list().unwrap().is_empty());
        } else {
            refused(&b, "100 characters", next);
            refused(&b, "100 characters", list);
        }
    }
}

/// Whatever is too long to be one of these isn't given back in the refusal.
#[test]
fn a_name_that_is_looked_up_holds_this_much_and_no_more() {
    let b = Bench::new();
    b.issue("one");
    let a = b.agent("agent-a", "one");
    let team = |prefix: &str| {
        let mut new = new_issue();
        new.team = Some(prefix.into());
        b.store.create_issue(&owner_ctx(), new, true).map(drop)
    };
    let id = |id: &str| b.store.view_issue(id).map(drop);
    let kind = |kind: &str| {
        let learned = b.store.learn(&owner_ctx(), kind, "a fact", None, None);
        learned.map(drop)
    };
    let part = |part: &str| b.store.brief(&owner_ctx(), "TST-1", Some(part)).map(drop);
    let question = |number: &str| {
        let report = b.store.report_answer(&a.ctx(), number, Some("Yes"));
        report.map(drop)
    };
    type Look<'a> = &'a dyn Fn(&str) -> Result<(), CoreError>;
    let looks: [(&str, usize, &str, Look); 5] = [
        ("7 characters", 7, "A", &team),
        ("100 characters", 100, "x", &id),
        ("100 characters", 100, "x", &kind),
        ("100 characters", 100, "x", &part),
        ("100 characters", 100, "7", &question),
    ];
    for (limit, most, letter, look) in looks {
        refused(&b, limit, || look(&letter.repeat(most + 1)));
        // As before, one that fits is named.
        let fits = letter.repeat(most);
        let e = look(&fits).unwrap_err().to_string();
        assert!(e.contains(&fits) && !e.contains("at most"), "{e}");
    }
}

#[test]
fn the_path_of_a_folder_holds_this_much_and_no_more() {
    let b = Bench::new();
    let choose = |path: String| {
        b.store
            .set_second_backup_folder(&owner_ctx(), Some(&PathBuf::from(path)))
    };
    // No folder can have a path as long as either, but only one is too long to
    // be looked at.
    let part = format!("/{}", "a".repeat(255));
    refused(&b, "1,024 characters", || {
        choose(format!("{}/", part.repeat(4)))
    });
    let e = choose(part.repeat(4)).unwrap_err().to_string();
    assert!(!e.contains("at most"), "{e}");
    // Following one of millions of parts would take the square of the time.
    let since = Instant::now();
    refused(&b, "1,024 characters", || choose("/a".repeat(2_500_000)));
    assert!(since.elapsed() < Duration::from_secs(10));
}
