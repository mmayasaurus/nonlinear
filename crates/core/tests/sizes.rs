//! How much one call can hold: the limits, each at its edge, and what counts.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    Actor, CoreError, Ctx, IssueView, ListFilter, NewAsk, NewCrew, NewHandoff, NewIssue, Notice,
    NoticeAsk, Spot,
};
use nonlinear_wire::Place;
use rusqlite::trace::{TraceEvent, TraceEventCodes};
use serde_json::Value;

const MINUTE: i64 = 60_000;

fn new_issue() -> NewIssue {
    NewIssue {
        fields: Vec::new(),
        team: Some("TST".into()),
        title: "An issue".into(),
        description: String::new(),
        kind: None,
        area: None,
        priority: 0,
        project: None,
        milestone: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: Vec::new(),
        outside: false,
        status: None,
        owners: Vec::new(),
        cycle: None,
        estimate: None,
        starts_on: None,
        due_on: None,
        files: Vec::new(),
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

fn new_crew(name: &str) -> NewCrew {
    NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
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
    assert!(
        message.contains("at most") || message.contains("up to"),
        "{limit}: {message}"
    );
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
    let b = Bench::quick();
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
    let b = Bench::quick();
    let mut new = new_issue();
    for n in 0..50 {
        new.labels.push(format!("Label {n}"));
        new.labels.push(format!("LABEL  {n}"));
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
    assert_eq!(
        issue.touches,
        Vec::from_iter((0..500).map(|n| format!("src/{n}.rs")))
    );
}

#[test]
fn the_labels_an_issue_has_count_with_the_one_that_is_added() {
    let b = Bench::quick();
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

/// It can have more from before there was a limit, or once labels come back from
/// the trash.
#[test]
fn an_issue_with_too_many_labels_can_still_swap_one() {
    let b = Bench::quick();
    let mut new = new_issue();
    new.labels = different(48);
    new.labels.push("Size › Small".into());
    new.labels.push("Kind › Old".into());
    let id = b.store.create_issue(&owner_ctx(), new, true).unwrap();
    seed(
        &b,
        "WITH RECURSIVE n(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM n WHERE n < 10)
         INSERT INTO labels(team_id, name) SELECT 1, 'old ' || n FROM n;
         INSERT INTO issue_labels(issue_id, label_id)
             SELECT 1, id FROM labels WHERE name LIKE 'old %';
         UPDATE labels SET trashed_at = 1 WHERE name = 'Old'",
    );
    let add = |label: &str| b.store.add_label(&owner_ctx(), &id, label);
    assert_eq!(view(&b, &id).labels.len(), 59);

    add("Size › Large").unwrap();
    let labels = view(&b, &id).labels;
    assert_eq!(labels.len(), 59);
    assert!(labels.contains(&"Size › Large".into()), "{labels:?}");
    assert!(!labels.contains(&"Size › Small".into()), "{labels:?}");

    // One more is one more. So is one in the place of a label that doesn't show.
    for more in ["One too many", "Kind › New"] {
        refused(&b, "50 labels", || add(more));
        let said = add(more).unwrap_err().to_string();
        assert!(said.contains("in a comment"), "{said}");
    }
    assert_eq!(view(&b, &id).labels, labels);
}

#[test]
fn a_text_on_an_issue_holds_this_much_and_no_more() {
    let b = Bench::quick();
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

/// The proof of one line is kept with the line, and what a check found goes on
/// every line that has none yet, or into a handoff.
#[test]
fn a_proof_of_a_line_and_a_verdict_hold_this_much_and_no_more() {
    let b = Bench::quick();
    let (most, over) = (long(100_000), long(100_001));
    let limit = "100,000 characters";
    let mut new = new_issue();
    new.done_means = different(2);
    let id = b.store.create_issue(&owner_ctx(), new, true).unwrap();
    let prove = |text: &str| b.store.prove(&owner_ctx(), &id, Some(1), text, None);
    refused(&b, limit, || prove(&over));
    prove(&most).unwrap();
    assert_eq!(view(&b, &id).done_means[0].proof.as_ref(), Some(&most));

    let check = |pass: bool, text: &str| b.store.check(&owner_ctx(), &id, pass, text);
    for pass in [false, true] {
        b.store
            .set_status(&owner_ctx(), &id, "needs_check")
            .unwrap();
        refused(&b, limit, || check(pass, &over));
        check(pass, &most).unwrap();
    }
    let issue = view(&b, &id);
    assert_eq!(issue.handoffs[0].next, most);
    assert_eq!(issue.done_means[1].proof.as_ref(), Some(&most));
}

#[test]
fn a_handoff_holds_this_much_and_no_more() {
    type Fill = fn(&mut NewHandoff, usize);
    let limits: [(&str, usize, Fill); 4] = [
        ("100,000 characters", 100_000, |new, n| new.tried = long(n)),
        ("100,000 characters", 100_000, |new, n| new.works = long(n)),
        ("100,000 characters", 100_000, |new, n| new.next = long(n)),
        ("1,024 characters", 1024, |new, n| {
            new.branch = Some(long(n));
        }),
    ];
    let b = Bench::quick();
    let id = b.issue("one");
    for (limit, most, fill) in limits {
        let mut new = NewHandoff::default();
        fill(&mut new, most + 1);
        refused(&b, limit, || b.store.handoff(&owner_ctx(), &id, new));
        let mut new = NewHandoff::default();
        fill(&mut new, most);
        b.store.handoff(&owner_ctx(), &id, new).unwrap();
    }
    assert_eq!(count(&b, "handoffs"), 4);
}

#[test]
fn a_reason_holds_this_much_and_no_more() {
    let b = Bench::quick();
    let id = b.issue("one");
    let a = b.agent("agent-a", "one");
    let (most, over) = (long(100_000), long(100_001));
    let limit = "100,000 characters";
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    refused(&b, limit, || b.store.stuck(&a.ctx(), &id, Some(&over)));
    b.store.stuck(&a.ctx(), &id, Some(&most)).unwrap();
    refused(&b, limit, || b.store.unclaim(&a.ctx(), &id, Some(&over)));
    b.store.unclaim(&a.ctx(), &id, Some(&most)).unwrap();
    assert!(view(&b, &id).claim.is_none());
}

/// A team's prefix that is this team's alone.
fn prefix(n: usize) -> String {
    let letter = |n: usize| char::from(b'A' + u8::try_from(n % 26).unwrap());
    format!("X{}{}", letter(n / 26), letter(n))
}

#[test]
fn a_crew_member_holds_this_much_and_no_more() {
    type Fill = fn(&mut NewCrew, usize);
    let limits: [(&str, usize, Fill); 5] = [
        ("100 characters", 100, |new, n| new.family = long(n)),
        ("100 characters", 100, |new, n| {
            new.account_label = Some(long(n));
        }),
        ("1,024 characters", 1024, |new, n| {
            new.portrait = Some(long(n));
        }),
        ("100,000 characters", 100_000, |new, n| {
            new.strengths = long(n);
        }),
        ("100 teams", 100, |new, n| {
            // Each of them twice, which is no more.
            new.teams = (0..n).map(prefix).collect();
            let again = new.teams.iter().map(|team| team.to_lowercase());
            new.teams.extend(again.collect::<Vec<_>>());
        }),
    ];
    let b = Bench::quick();
    for n in 0..101 {
        b.store.add_team(&owner_ctx(), &prefix(n), "Test").unwrap();
    }
    let account = nonlinear_core::NewAccount {
        label: long(100),
        program: nonlinear_core::AiProgram::Claude,
        own_key: false,
        usual: false,
    };
    b.store.add_account(&owner_ctx(), &account, "x").unwrap();
    for (turn, (limit, most, fill)) in limits.into_iter().enumerate() {
        let mut new = new_crew(&format!("agent-{turn}"));
        fill(&mut new, most + 1);
        refused(&b, limit, || b.store.add_crew(&owner_ctx(), new));
        let mut new = new_crew(&format!("agent-{turn}"));
        fill(&mut new, most);
        b.store.add_crew(&owner_ctx(), new).unwrap();
    }
    assert_eq!(count(&b, "crew"), 5);
    assert_eq!(count(&b, "crew_teams"), 100);
    let noted: Vec<String> = b
        .store
        .read(|c| {
            let sql = "SELECT after ->> 'teams' FROM events WHERE kind = 'crew.add'
                       ORDER BY id DESC LIMIT 1";
            let teams: String = c.query_row(sql, [], |r| r.get(0))?;
            Ok(serde_json::from_str(&teams)?)
        })
        .unwrap();
    assert_eq!(noted, Vec::from_iter((0..100).map(prefix)));
}

#[test]
fn a_claim_names_this_many_others_and_no_more() {
    let b = Bench::quick();
    let id = b.issue("one");
    let a = b.agent("agent-a", "one");
    let others = |many: usize| -> Vec<String> {
        // Each written in three ways, which is no more.
        (1..=many)
            .flat_map(|n| [format!("TST-{n}"), format!(" tst-{n}"), format!("TST-0{n}")])
            .collect()
    };
    let claim = |with: &[String]| b.store.claim(&a.ctx(), &id, false, with);
    refused(&b, "100 other issues", || claim(&others(101)));
    // What isn't an ID is ignored, but it doesn't make the list any shorter.
    refused(&b, "100 other issues", || claim(&different(101)));
    assert!(view(&b, &id).claim.is_none());
    claim(&others(100)).unwrap();
    assert!(view(&b, &id).claim.is_some());
}

/// Whatever comes of a request, the agent that made it is there.
#[test]
fn a_call_that_holds_too_much_is_still_a_sign_of_life() {
    let b = Bench::quick();
    let id = b.issue("one");
    let a = b.agent("agent-a", "one");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let mut new = new_issue();
    new.labels = different(51);
    let mut ask = new_ask("Which?");
    ask.choices = different(21);
    let over = long(100_001);
    let handoff = NewHandoff {
        tried: over.clone(),
        ..NewHandoff::default()
    };
    let (store, id, over) = (&b.store, id.as_str(), over.as_str());
    type Call<'a> = &'a dyn Fn(&Ctx) -> Result<(), CoreError>;
    let calls: [(&str, Call); 8] = [
        ("50 labels", &|ctx| {
            store.create_issue(ctx, new.clone(), true).map(drop)
        }),
        ("20 choices", &|ctx| store.ask(ctx, ask.clone()).map(drop)),
        ("100 other", &|ctx| {
            store.claim(ctx, id, false, &different(101)).map(drop)
        }),
        ("100,000", &|ctx| store.handoff(ctx, id, handoff.clone())),
        ("100,000", &|ctx| {
            store.stuck(ctx, id, Some(over)).map(|_| ())
        }),
        ("100,000", &|ctx| store.prove(ctx, id, Some(1), over, None)),
        ("100,000", &|ctx| store.check(ctx, id, true, over).map(drop)),
        ("100,000", &|ctx| store.unclaim(ctx, id, Some(over))),
    ];
    // Any two of these in a row are longer than an agent may stay quiet.
    for (limit, call) in calls {
        b.pass(20 * MINUTE);
        let refused = call(&a.ctx()).unwrap_err().to_string();
        assert!(refused.contains(limit), "{refused}");
    }
    b.pass(20 * MINUTE);
    assert!(view(&b, id).claim.is_some());
    // Whoever may only look hears that first.
    let looker = nonlinear_core::Ctx {
        actor: Actor::ReadOnly,
        session: None,
        request_id: None,
    };
    let refused = b.store.create_issue(&looker, new, true).unwrap_err();
    assert!(matches!(refused, CoreError::Forbidden(_)), "{refused}");
}

/// Holds that a call does nearly all of its work before its change begins,
/// because everybody else waits for the change. Here that is a hundred times as
/// much or more. `call` is given the number of the try: a busy Mac can hold up
/// any change for a moment, but one that does the work itself is too long each
/// time.
fn keeps_nobody_waiting(b: &Bench, mut call: impl FnMut(usize)) {
    let mut tries = Vec::new();
    for turn in 0..5 {
        let (before, inside) = before_and_inside(b, || call(turn));
        if inside * 10 < before {
            return;
        }
        tries.push((before, inside));
    }
    panic!("before the change and inside: {tries:?}");
}

/// How long a call takes before its change begins, and from there to where the
/// change is saved.
fn before_and_inside(b: &Bench, call: impl FnOnce()) -> (Duration, Duration) {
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
    call();
    let heard = heard.lock().unwrap();
    let at = |words: &str| {
        let found = heard.iter().find(|(sql, _)| sql == words);
        found.unwrap_or_else(|| panic!("nothing says {words}")).1
    };
    let (begins, ends) = (at("BEGIN IMMEDIATE"), at("COMMIT"));
    (begins - since, ends - begins)
}

/// The same few labels and files again and again are left out before the change,
/// which would make everybody else wait.
#[test]
fn leaving_out_what_is_repeated_keeps_nobody_waiting() {
    let b = Bench::quick();
    let mut new = new_issue();
    // Each written in another way, so that each has to be looked at.
    for n in 0..60_000 {
        let blanks = " ".repeat(n % 97);
        new.labels.push(format!("a{blanks}b"));
        new.touches.push(format!("a/{}b", "./".repeat(n % 97)));
    }
    keeps_nobody_waiting(&b, |_| {
        let new = new.clone();
        b.store.create_issue(&owner_ctx(), new, true).unwrap();
    });

    let issue = view(&b, "TST-1");
    assert_eq!(issue.labels.len(), 2, "one with a space and one without");
    assert_eq!(issue.touches, ["a/b"]);
}

#[test]
fn neither_do_the_same_teams_and_issues_again_and_again() {
    let b = Bench::quick();
    b.issue("one");
    let a = b.agent("agent-a", "one");
    let again = |words: [&str; 3]| -> Vec<String> {
        words
            .into_iter()
            .cycle()
            .take(300_000)
            .map(String::from)
            .collect()
    };
    let teams = again(["TST", "tst", "Tst"]);
    keeps_nobody_waiting(&b, |turn| {
        let mut new = new_crew(&format!("agent-b{turn}"));
        new.teams = teams.clone();
        b.store.add_crew(&owner_ctx(), new).unwrap();
    });

    let with = again(["TST-1", "tst-1", "none"]);
    keeps_nobody_waiting(&b, |_| {
        b.store.claim(&a.ctx(), "TST-1", false, &with).unwrap();
        b.store.unclaim(&a.ctx(), "TST-1", None).unwrap();
    });
}

/// A file's name is limited too, and one that is too long is found out before the
/// change.
#[test]
fn neither_does_a_long_name_for_a_file() {
    let b = Bench::quick();
    let id = b.issue("one");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"a file"[..]).unwrap();
    // Written with an accent of its own each time, which has to be put together.
    let name = "e\u{301}".repeat(1_000_000);
    keeps_nobody_waiting(&b, |_| {
        let refused = b.store.attach(&owner_ctx(), &id, &name, &sha);
        let e = refused.unwrap_err().to_string();
        assert!(e.contains("limit is 255 bytes"), "{e}");
    });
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
    let b = Bench::quick();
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
    let b = Bench::quick();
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
    let b = Bench::quick();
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
        stop: None,
        screens: Vec::new(),
        picks: Vec::new(),
        overlaps: Vec::new(),
        reviews: Vec::new(),
        votes: Vec::new(),
        code: vec![],
        pulls: Vec::new(),
        notes: Vec::new(),
        rules: Vec::new(),
        triage: Vec::new(),
        line: first.line.clone(),
        asks: (1..=101).map(about).collect(),
        moves: Vec::new(),
        news: Vec::new(),
        rooms: Vec::new(),
        from_owner: false,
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
    let b = Bench::quick();
    refused(&b, "1,000 characters", || b.store.search(&long(1001), 0));
    b.store.search(&long(1000), 0).unwrap();
}

#[test]
fn a_word_that_is_cut_counts_as_what_it_is_cut_into() {
    let b = Bench::quick();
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
    let b = Bench::quick();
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
    let b = Bench::quick();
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
    let b = Bench::quick();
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
    let b = Bench::quick();
    let choose = |path: String| {
        b.store
            .set_second_backup_folder(&owner_ctx(), Some(&PathBuf::from(path)), None)
    };
    // No folder can have a path as long as either, but only one is too long to
    // be looked at.
    let part = format!("/{}", "a".repeat(255));
    refused(&b, "1,024 characters", || {
        choose(format!("{}/", part.repeat(4)))
    });
    let e = choose(part.repeat(4)).unwrap_err().to_string();
    assert!(!e.contains("1,024"), "{e}");
    // Following one of millions of parts would take the square of the time.
    let since = Instant::now();
    refused(&b, "1,024 characters", || choose("/a".repeat(2_500_000)));
    assert!(since.elapsed() < Duration::from_secs(10));
}

/// What fits but is wrong is shown, so that whoever sent it knows it again.
#[test]
fn a_refusal_gives_back_no_more_than_300_characters() {
    let b = Bench::quick();
    let (id, a) = (b.issue("one"), b.agent("agent-a", "one"));
    let folder = |path: &str| {
        let folder = PathBuf::from(path);
        let (program, worktree, session) = ("test".into(), None, None);
        let place = Place {
            program,
            folder,
            worktree,
            session,
            program_run: None,
            settings: None,
        };
        Spot::look_up(&place).map(drop)
    };
    let second = |path: &str| {
        let folder = PathBuf::from(format!("/{path}"));
        b.store
            .set_second_backup_folder(&owner_ctx(), Some(&folder), None)
            .map(drop)
    };
    let asks = |choices: Vec<String>, pick: &str| {
        let mut new = new_ask("Which?");
        (new.issue, new.choices, new.pick) = (id.clone(), choices, Some(pick.into()));
        b.store.ask(&a.ctx(), new).map(drop)
    };
    let twice = |choice: &str| asks(vec![choice.into(); 2], choice);
    let line = |line: &str| {
        let mut new = new_issue();
        new.done_means = vec![line.into(); 2];
        b.store.create_issue(&owner_ctx(), new, true).map(drop)
    };
    let pick = |choice: &str| asks(vec![choice.into()], "none of them");
    let many = |choice: &str| {
        let others = (0..20).map(|n| format!("{n}{choice}"));
        asks(others.collect(), "none of them")
    };
    type Look<'a> = &'a dyn Fn(&str) -> Result<(), CoreError>;
    let looks: [(Look, usize); 6] = [
        (&folder, 1000),
        (&second, 1000),
        (&twice, 1000),
        (&line, 1000),
        (&pick, 1000),
        (&many, 900),
    ];
    for (n, (look, most)) in looks.into_iter().enumerate() {
        let shown = |characters: usize| {
            let given = "ø".repeat(characters);
            let e = look(&given).unwrap_err().to_string();
            assert!(!e.contains("at most"), "{n}: {e}");
            e.matches('ø').count()
        };
        // Not all of what is given back has to be the text.
        assert!((250..300).contains(&shown(most)), "{n}: {}", shown(most));
        if n < 5 {
            assert_eq!(shown(250), 250, "{n}");
        }
    }
    let shown = |characters| {
        let e = twice(&"ø".repeat(characters)).unwrap_err().to_string();
        (e.matches('ø').count(), e.contains('…'))
    };
    assert_eq!([shown(300), shown(301)], [(300, false), (299, true)]);
}
