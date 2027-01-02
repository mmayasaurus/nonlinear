//! What the owner is told: what waits for them, and what happened while they were away.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::time::{Duration, Instant};

use common::bin::{empty, put_back, trash};
use common::edits::{drag, invalid, new_project, row, set, status};
use common::{MINUTE, create, new_issue, newest_event, question, seed};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    Clock, CoreError, Field, Flag, InboxFilter, InboxKind, InboxLine, NewAsk, Numbers, Part,
    ReadLines, Rows, SignOn, TrashKind, Trouble,
};
use proptest::prelude::*;
use serde_json::json;

const HAPPENED: InboxFilter = InboxFilter::Happened;
const EVERYTHING: InboxFilter = InboxFilter::Everything;

/// A word that nothing else has in it.
const WORD: &str = "zyrkonflux";

/// The lines, the oldest first.
fn lines(b: &Bench, filter: InboxFilter) -> Vec<InboxLine> {
    let mut lines = b.store.inbox(filter, None, 1000).unwrap().lines;
    lines.reverse();
    lines
}

/// Each line in short: its kind, its issue, who did it and what was said.
fn short(lines: &[InboxLine]) -> Vec<(InboxKind, &str, &str, &str)> {
    fn text(text: &Option<String>) -> &str {
        text.as_deref().unwrap_or("")
    }
    let mut all = Vec::new();
    for line in lines {
        all.push((
            line.kind,
            text(&line.issue),
            text(&line.by),
            text(&line.text),
        ));
    }
    all
}

fn numbers(b: &Bench) -> (u32, u32) {
    let Numbers {
        waiting, unread, ..
    } = b.store.numbers().unwrap();
    (waiting, unread)
}

fn one<T: rusqlite::types::FromSql>(b: &Bench, sql: &str) -> T {
    let read = b.store.read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?));
    read.unwrap()
}

/// An agent takes an issue and says that it is done.
fn finishes(b: &Bench, agent: &Agent, id: &str, words: &str) {
    b.store.claim(&agent.ctx(), id, false, &[]).unwrap();
    b.store.done(&agent.ctx(), id, words).unwrap();
}

fn stuck(b: &Bench, agent: &Agent, id: &str, why: &str) {
    b.store.stuck(&agent.ctx(), id, Some(why)).unwrap();
}

fn asks(b: &Bench, agent: &Agent, id: &str, words: &str) -> i64 {
    let new = NewAsk {
        question: words.into(),
        ..question(id)
    };
    b.store.ask(&agent.ctx(), new).unwrap()
}

/// Only the owner checks in this team from now on.
fn the_owner_checks(b: &Bench) {
    seed(b, "seed", common::OWNER_CHECKS);
}

// ---- What is written, and when ----

/// Each line is about an event of the very call that it tells of.
#[test]
fn each_kind_is_written_in_the_same_change_as_what_it_is_about() {
    let b = Bench::new();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let ids = ["One", "Two", "Three", "Four"].map(|title| b.issue(title));
    let [first, second, third, fourth] = &ids;

    // Stuck, asked, and an answer passed on.
    b.store.claim(&a.ctx(), first, false, &[]).unwrap();
    stuck(&b, &a, first, "The import stops.");
    let ask = asks(&b, &a, first, "Which one?");
    b.store
        .report_answer(&a.ctx(), &ask.to_string(), Some("The blue one."))
        .unwrap();
    // Nobody has it any more.
    b.store
        .unclaim(&a.ctx(), first, Some("I can't go on."))
        .unwrap();
    // A check by another agent that fails, and one that passes.
    finishes(&b, &a, second, "It is built.");
    b.store.claim(&z.ctx(), second, false, &[]).unwrap();
    b.store
        .check(&z.ctx(), second, false, "The button does nothing.")
        .unwrap();
    finishes(&b, &a, third, "It is built too.");
    b.store.claim(&z.ctx(), third, false, &[]).unwrap();
    b.store.check(&z.ctx(), third, true, "It works.").unwrap();
    // Work that only the owner can accept.
    the_owner_checks(&b);
    finishes(&b, &a, fourth, "Ready for you.");
    // And Nonlinear itself.
    b.store.tell_trouble(Trouble::Housekeeping, true).unwrap();

    let all = lines(&b, EVERYTHING);
    let notice = "Nonlinear can't do its regular housekeeping. Until it can, an issue stays with \
                  an agent that has stopped. Check that the disk has free space. It is tried \
                  again every 30 seconds.";
    assert_eq!(
        short(&all),
        [
            (InboxKind::Stuck, "TST-1", "agent-a", "The import stops."),
            (InboxKind::Asked, "TST-1", "agent-a", "Which one?"),
            (InboxKind::Reported, "TST-1", "agent-a", "The blue one."),
            (
                InboxKind::NeedsSomebody,
                "TST-1",
                "agent-a",
                "I can't go on."
            ),
            (
                InboxKind::SentBack,
                "TST-2",
                "agent-b",
                "The button does nothing."
            ),
            (InboxKind::Finished, "TST-3", "agent-b", "It works."),
            (
                InboxKind::NeedsYourCheck,
                "TST-4",
                "agent-a",
                "Ready for you."
            ),
            (InboxKind::FromNonlinear, "", "", notice),
        ]
    );
    // The event of each, and the call that made it.
    let about: Vec<(String, String)> = b
        .store
        .read(|c| {
            let sql = "SELECT e.kind, e.op FROM inbox l JOIN events e ON e.id = l.event_id
                       ORDER BY l.id";
            let mut statement = c.prepare(sql)?;
            let rows = statement.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
        .unwrap();
    let about: Vec<(&str, &str)> = about.iter().map(|(kind, op)| (&**kind, &**op)).collect();
    assert_eq!(
        about,
        [
            ("issue.stuck", "stuck"),
            ("ask.new", "ask"),
            ("ask.report", "report_answer"),
            ("claim.end", "unclaim"),
            ("check.fail", "check"),
            ("issue.status", "check"),
            ("issue.status", "done"),
            ("ask.new", "trouble"),
        ]
    );
    // What stands in the Inbox is what needs no answer and no check.
    let happened = lines(&b, HAPPENED);
    let kinds: Vec<InboxKind> = happened.iter().map(|line| line.kind).collect();
    assert_eq!(
        kinds,
        [
            InboxKind::Stuck,
            InboxKind::NeedsSomebody,
            InboxKind::SentBack,
            InboxKind::Finished
        ]
    );
}

/// They know what they did.
#[test]
fn the_owners_own_changes_write_no_line() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let ids = ["One", "Two", "Three"].map(|title| b.issue(title));
    let [first, second, third] = &ids;
    the_owner_checks(&b);
    let own = owner_ctx;

    b.store
        .stuck(&own(), first, Some("I have to think."))
        .unwrap();
    b.store.done(&own(), first, "Done by hand.").unwrap();
    b.store.claim(&a.ctx(), second, false, &[]).unwrap();
    b.store
        .end_claim(&own(), second, None, b.shown(second).as_ref())
        .unwrap();
    b.store.set_status(&own(), second, "done").unwrap();
    assert_eq!(lines(&b, EVERYTHING), []);

    // What an agent did is told, and what the owner says to it isn't.
    finishes(&b, &a, third, "Ready.");
    b.store.check(&own(), third, false, "Not yet.").unwrap();
    finishes(&b, &a, third, "Ready now.");
    b.store.check(&own(), third, true, "Accepted.").unwrap();
    let all = lines(&b, EVERYTHING);
    assert_eq!(
        short(&all),
        [
            (InboxKind::NeedsYourCheck, "TST-3", "agent-a", "Ready."),
            (InboxKind::NeedsYourCheck, "TST-3", "agent-a", "Ready now.")
        ]
    );
}

// ---- What waits ----

#[test]
fn a_question_that_is_answered_marks_its_line_done() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    let ask = asks(&b, &a, &id, "Which one?");
    let done = |b: &Bench| -> Vec<(InboxKind, bool)> {
        let all = lines(b, EVERYTHING);
        all.iter()
            .map(|line| (line.kind, line.done_at.is_some()))
            .collect()
    };
    assert_eq!(done(&b), [(InboxKind::Asked, false)]);
    b.clock.advance(MINUTE);
    b.store.answer(&owner_ctx(), ask, "The blue one.").unwrap();
    assert_eq!(done(&b), [(InboxKind::Asked, true)]);
    let line = &lines(&b, EVERYTHING)[0];
    assert_eq!((line.ask, line.done_at), (Some(ask), Some(b.clock.now())));

    // An answer that an agent passes on closes the question too. If the owner never said
    // that, the question waits again, and what was passed on is over.
    let second = asks(&b, &a, &id, "And how large?");
    b.store
        .report_answer(&a.ctx(), &second.to_string(), Some("Large."))
        .unwrap();
    assert_eq!(
        done(&b),
        [
            (InboxKind::Asked, true),
            (InboxKind::Asked, true),
            (InboxKind::Reported, false)
        ]
    );
    b.store.reject_report(&owner_ctx(), second).unwrap();
    assert_eq!(
        done(&b),
        [
            (InboxKind::Asked, true),
            (InboxKind::Asked, false),
            (InboxKind::Reported, true)
        ]
    );
}

/// What Nonlinear closes itself doesn't read as an answer of the owner's.
#[test]
fn a_notice_that_closes_itself_says_so() {
    let b = Bench::new();
    b.store.tell_trouble(Trouble::Housekeeping, true).unwrap();
    b.store.tell_trouble(Trouble::OldReplies, true).unwrap();
    let open = b.store.waiting().unwrap().asks;
    assert_eq!(open.len(), 2);
    assert!(open.iter().all(|ask| !ask.closed_itself));

    b.store.answer(&owner_ctx(), open[0].id, "I know.").unwrap();
    b.store.tell_trouble(Trouble::OldReplies, false).unwrap();
    let over = b.store.waiting().unwrap();
    let said: Vec<(Option<&str>, bool)> = over
        .asks
        .iter()
        .map(|ask| (ask.answer.as_deref(), ask.closed_itself))
        .collect();
    assert_eq!(
        said,
        [(Some("I know."), false), (Some("This works again."), true)]
    );
    assert_eq!(over.numbers.waiting, 0);
    let all = lines(&b, EVERYTHING);
    assert!(all.iter().all(|line| line.done_at.is_some()), "{all:?}");
}

/// Nonlinear closed its own notice, and then the owner says something to it. That answer is
/// the owner's, and nothing says any more that the notice closed itself.
#[test]
fn what_the_owner_says_to_a_notice_that_closed_itself_is_the_owners_answer() {
    let b = Bench::new();
    b.store.tell_trouble(Trouble::Housekeeping, true).unwrap();
    let notice = b.store.open_asks().unwrap()[0].id;
    b.store.tell_trouble(Trouble::Housekeeping, false).unwrap();
    let shown = |b: &Bench| {
        let ask = b.store.waiting().unwrap().asks.remove(0);
        (ask.answer, ask.closed_itself)
    };
    assert_eq!(shown(&b), (Some("This works again.".into()), true));
    b.store.answer(&owner_ctx(), notice, "Seen.").unwrap();
    assert_eq!(shown(&b), (Some("Seen.".into()), false));
}

/// Work that an agent checks doesn't wait for the owner, whoever checks in that team by
/// now. Once the agent lets the check go, it does. Letting a check go leaves no work
/// open, so no line says that the issue needs somebody.
#[test]
fn a_check_that_an_agent_has_taken_doesnt_wait_for_the_owner() {
    let b = Bench::new();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let id = b.issue("One");
    finishes(&b, &a, &id, "Built.");
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    the_owner_checks(&b);
    assert_eq!(numbers(&b).0, 0);
    assert_eq!(b.store.waiting().unwrap().checks.len(), 0);
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    assert_eq!(numbers(&b).0, 1);
    assert_eq!(b.store.waiting().unwrap().checks.len(), 1);
    assert_eq!(lines(&b, EVERYTHING), []);
}

/// Each way in which work is left open and nobody has it makes its line. What the line
/// says when the agent gave no words is told from how the claim ended.
#[test]
fn every_way_of_leaving_work_open_says_that_it_needs_somebody() {
    let left = |leave: &dyn Fn(&Bench, &Agent)| {
        let b = Bench::new();
        let a = b.agent("agent-a", "one");
        let id = b.issue("One");
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        leave(&b, &a);
        let all = lines(&b, EVERYTHING);
        let said: Vec<(InboxKind, String, String, String)> = short(&all)
            .into_iter()
            .map(|(kind, issue, by, text)| (kind, issue.into(), by.into(), text.into()))
            .collect();
        said
    };
    let needs = |text: &str| {
        vec![(
            InboxKind::NeedsSomebody,
            "TST-1".to_owned(),
            "agent-a".to_owned(),
            text.to_owned(),
        )]
    };
    let signed_off = left(&|b, a| b.store.sign_off(&a.ctx()).unwrap());
    assert_eq!(signed_off, needs("Its agent signed off."));
    let new_session = left(&|b, a| {
        let elsewhere = SignOn {
            program: "test".into(),
            folder: "/tmp/elsewhere".into(),
            worktree: None,
            external_id: None,
            hooked: true,
            wrapped: false,
            take_over: true,
        };
        b.store.sign_on(&a.ctx(), elsewhere).unwrap();
    });
    assert_eq!(new_session, needs("Its agent started a new session."));
    let quiet = left(&|b, _| b.pass(60 * MINUTE));
    assert_eq!(
        quiet,
        needs("The claim expired after a period of inactivity.")
    );
}

/// What an agent says that it did can be somebody else's text. Then the line says so, as
/// the comment does.
#[test]
fn a_line_says_when_somebody_outside_wrote_its_text() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let (id, other) = (b.issue("One"), b.issue("Two"));
    the_owner_checks(&b);
    finishes(&b, &a, &id, "Built.");
    stuck(&b, &a, &other, "No key.");
    let outside = |b: &Bench| -> Vec<bool> {
        let all = lines(b, EVERYTHING);
        all.iter().map(|line| line.outside).collect()
    };
    assert_eq!(outside(&b), [false, false]);
    seed(&b, "seed", "UPDATE comments SET outside = 1");
    assert_eq!(outside(&b), [true, false]);
}

/// A line reads its text from a comment. If that goes into the trash or comes back, the
/// line says something else, so whoever shows the Inbox has to hear of it.
#[test]
fn a_comment_that_goes_into_the_trash_names_the_inbox() {
    let b = Bench::new();
    let id = b.issue("One");
    let comment = b.store.comment(&owner_ctx(), &id, "A word.").unwrap();
    let inbox_since = |at: i64| {
        let changes = b.store.changes_since(at).unwrap();
        changes.parts.contains(&Part::Inbox)
    };
    let at = newest_event(&b);
    trash(&b, TrashKind::Comment, comment);
    assert!(inbox_since(at));
    let at = newest_event(&b);
    put_back(&b, TrashKind::Comment, comment);
    assert!(inbox_since(at));
}

/// A later version adds kinds, and this one may open what that has written. Such a line isn't
/// lost, and nothing else suffers from it: it says who, where and when, it is counted, and it
/// can be marked. The table keeps the name of its kind.
#[test]
fn a_kind_that_this_version_doesnt_know_is_kept_and_shown_plainly() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    stuck(&b, &a, &id, "The import stops.");
    b.store.comment(&a.ctx(), &id, "I looked at it.").unwrap();
    // One about a comment, one about an issue alone, and one about nothing here.
    seed(
        &b,
        "seed",
        "INSERT INTO inbox(at, first_at, kind, issue_id, comment_id, event_id, events)
         SELECT events.at, events.at, 'hummed', issue_id, after ->> 'comment', events.id,
             json_array(events.id)
         FROM events WHERE kind = 'comment.add';
         INSERT INTO inbox(at, first_at, kind, issue_id, event_id, events)
         SELECT at, at, 'whistled', issue_id, event_id, events FROM inbox WHERE id = 2;
         INSERT INTO inbox(at, first_at, kind, event_id, events)
         SELECT at, at, 'other', event_id, events FROM inbox WHERE id = 2;
         INSERT INTO events(at, actor, kind, before, after)
         SELECT at, actor, 'hummed', json_object('crew', 'somebody'),
             json_object('reason', 2, 'words', 3) FROM events WHERE kind = 'comment.add';
         UPDATE inbox SET event_id = last_insert_rowid(), events = json_array(last_insert_rowid())
         WHERE kind = 'hummed';",
    );
    let shown = [
        (InboxKind::Stuck, "TST-1", "agent-a", "The import stops."),
        (InboxKind::Other, "TST-1", "agent-a", "I looked at it."),
        (InboxKind::Other, "TST-1", "agent-a", ""),
        (InboxKind::Other, "", "agent-a", ""),
    ];
    for filter in [HAPPENED, EVERYTHING] {
        assert_eq!(short(&lines(&b, filter)), shown);
    }
    assert_eq!(numbers(&b), (0, 4));
    // There are no words for a notice about it, whatever a later version was told to do.
    b.store
        .set_pref(&owner_ctx(), "mac_notices.hummed", json!(true))
        .unwrap();
    let worth = b.store.worth_a_notice(0, 10).unwrap();
    let worth: Vec<InboxKind> = worth.iter().map(|one| one.kind).collect();
    assert_eq!(worth, [InboxKind::Stuck]);

    let page_at = b.store.inbox(HAPPENED, None, 50).unwrap().at;
    let these = ReadLines::These {
        lines: vec![2],
        page_at,
    };
    assert_eq!(b.store.mark_read(&owner_ctx(), &these).unwrap(), 1);
    let all = ReadLines::All { page_at };
    assert_eq!(b.store.mark_read(&owner_ctx(), &all).unwrap(), 3);
    assert_eq!(numbers(&b), (0, 0));
    let kept: String = one(&b, "SELECT group_concat(kind, ' ') FROM inbox");
    assert_eq!(kept, "stuck hummed whistled other");
}

/// Another person can be told things in here later. What is theirs is in none of the
/// owner's lists and numbers, and nothing that the owner does marks it.
#[test]
fn an_unread_line_of_somebody_else_isnt_in_the_owners_number() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    stuck(&b, &a, &id, "First.");
    let theirs = || {
        seed(
            &b,
            "seed",
            "INSERT INTO inbox(whose, at, first_at, kind, issue_id, event_id, events)
             SELECT 'person:1', at, first_at, kind, issue_id, event_id, events
             FROM inbox WHERE whose = 'owner' ORDER BY id DESC LIMIT 1",
        );
    };
    theirs();
    let page = b.store.inbox(EVERYTHING, None, 50).unwrap();
    let ids = |lines: &[InboxLine]| -> Vec<i64> { lines.iter().map(|line| line.id).collect() };
    assert_eq!((ids(&page.lines), numbers(&b)), (vec![1], (0, 1)));
    assert_eq!(ids(&lines(&b, HAPPENED)), [1]);
    let worth = b.store.worth_a_notice(0, 10).unwrap();
    assert_eq!(worth.iter().map(|one| one.line).collect::<Vec<_>>(), [1]);

    // Neither by its number nor with all the others.
    let these = ReadLines::These {
        lines: vec![1, 2],
        page_at: page.at,
    };
    assert_eq!(b.store.mark_read(&owner_ctx(), &these).unwrap(), 1);
    let all = ReadLines::All { page_at: page.at };
    assert_eq!(b.store.mark_read(&owner_ctx(), &all).unwrap(), 0);
    let unread = "SELECT group_concat(id, ' ') FROM inbox WHERE read_at IS NULL";
    assert_eq!(one::<String>(&b, unread), "2");
    assert_eq!(numbers(&b), (0, 0));

    // The same again, which the owner hasn't seen: a new line of theirs, though the other
    // person has one that is still open.
    stuck(&b, &a, &id, "Second.");
    assert_eq!(ids(&lines(&b, HAPPENED)), [1, 3]);
    assert_eq!(numbers(&b), (0, 1));
    // In the trash, what is left out is the owner's too.
    b.store
        .mark_read(
            &owner_ctx(),
            &ReadLines::All {
                page_at: newest_event(&b),
            },
        )
        .unwrap();
    trash(&b, TrashKind::Issue, &id);
    assert_eq!(numbers(&b), (0, 0));
}

/// The owner takes back what ended a wait. That somebody else has a newer line about the
/// same thing changes nothing: the owner's own is open again.
#[test]
fn a_line_of_somebody_else_doesnt_stand_for_the_owners() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    the_owner_checks(&b);
    finishes(&b, &a, &id, "Ready.");
    seed(
        &b,
        "seed",
        "INSERT INTO inbox(whose, at, first_at, kind, issue_id, event_id, events)
         SELECT 'person:1', at, first_at, kind, issue_id, event_id, events FROM inbox",
    );
    let moved = drag(&b, &id, status(&b, "TST", "todo"), None).unwrap();
    seed(
        &b,
        "seed",
        "UPDATE inbox SET done_at = NULL WHERE whose = 'person:1'",
    );
    let over = |b: &Bench| lines(b, EVERYTHING)[0].done_at.is_some();
    assert!(over(&b));
    b.store.undo(&owner_ctx(), moved[0], None).unwrap();
    assert!(!over(&b));
}

/// The number is worked out from what waits, in one place. Whatever shows a list of it shows
/// as many.
#[test]
fn what_waits_is_counted_once_and_never_stands_in_the_inbox() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let ids = ["One", "Two", "Three"].map(|title| b.issue(title));
    let [first, second, third] = &ids;
    the_owner_checks(&b);
    assert_eq!(numbers(&b), (0, 0));

    // One issue with a question and a reason why it is stuck: one thing waits, and one
    // thing happened.
    b.store.claim(&a.ctx(), first, false, &[]).unwrap();
    let ask = asks(&b, &a, first, "Which one?");
    stuck(&b, &a, first, "I wait for your answer.");
    assert_eq!(numbers(&b), (1, 1));
    // Work that needs the owner's check, and trouble of Nonlinear's own.
    finishes(&b, &a, second, "Ready for you.");
    b.store.tell_trouble(Trouble::Housekeeping, true).unwrap();
    assert_eq!(numbers(&b), (3, 1));
    // Another column for what waits to be checked is no end of the wait.
    let look = b
        .store
        .add_status(&owner_ctx(), "TST", "Second look", "needs_check");
    drag(&b, second, look.unwrap(), None).unwrap();
    let over: Option<i64> = one(
        &b,
        "SELECT done_at FROM inbox WHERE kind = 'needs_your_check'",
    );
    assert_eq!((over, numbers(&b)), (None, (3, 1)));

    let waiting = b.store.waiting().unwrap();
    let open = waiting.asks.iter().filter(|ask| ask.answered_at.is_none());
    assert_eq!(open.count(), 2);
    let checks: Vec<&str> = waiting.checks.iter().map(|issue| &*issue.id).collect();
    assert_eq!(checks, ["TST-2"]);
    assert_eq!(waiting.numbers, b.store.numbers().unwrap());
    // The board shows the same ones.
    let rows = b.store.rows(Rows::Current { team: None }).unwrap().rows;
    let flagged = |flag: &Flag| rows.iter().filter(|row| row.flags.contains(flag)).count();
    assert_eq!(flagged(&Flag::NeedsYourCheck), 1);
    assert_eq!(flagged(&Flag::WaitingOnYou), 1);

    // Nothing of it stands in the Inbox, and the Inbox counts nothing of it.
    let page = b.store.inbox(HAPPENED, None, 100).unwrap();
    assert_eq!(
        short(&page.lines),
        [(
            InboxKind::Stuck,
            "TST-1",
            "agent-a",
            "I wait for your answer."
        )]
    );
    assert_eq!(page.numbers, waiting.numbers);

    // An answer that an agent passes on needs none, so it isn't in the number.
    b.store
        .report_answer(&a.ctx(), &ask.to_string(), Some("The blue one."))
        .unwrap();
    assert_eq!(numbers(&b), (2, 1));
    let waiting = b.store.waiting().unwrap();
    let said: Vec<Option<&str>> = waiting
        .asks
        .iter()
        .map(|ask| ask.reported_by.as_deref())
        .collect();
    assert_eq!(said, [Some("agent-a"), None]);

    // Accepting the work and closing the notice leave nothing.
    b.store
        .check(&owner_ctx(), second, true, "Accepted.")
        .unwrap();
    let notice = waiting.asks[1].id;
    b.store.answer(&owner_ctx(), notice, "Closed.").unwrap();
    assert_eq!(numbers(&b), (0, 1));
    // While somebody checks it, it doesn't wait for the owner.
    seed(&b, "seed", common::AGENTS_CHECK);
    finishes(&b, &a, third, "Ready.");
    assert_eq!(numbers(&b), (0, 1));
}

/// What was answered or closed stays for a day, and what an agent passed on for a week.
#[test]
fn what_is_over_leaves_waiting_on_you_after_a_while() {
    const DAY: i64 = 24 * 60 * MINUTE;
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    let (first, second) = (asks(&b, &a, &id, "One?"), asks(&b, &a, &id, "Two?"));
    b.store.answer(&owner_ctx(), first, "Yes.").unwrap();
    b.store
        .report_answer(&a.ctx(), &second.to_string(), Some("No."))
        .unwrap();
    let shown = |b: &Bench| -> Vec<i64> {
        let asks = b.store.waiting().unwrap().asks;
        asks.iter().map(|ask| ask.id).collect()
    };
    b.sleep(DAY - MINUTE);
    assert_eq!(shown(&b), [first, second]);
    b.sleep(2 * MINUTE);
    assert_eq!(shown(&b), [second]);
    b.sleep(6 * DAY);
    assert_eq!(shown(&b), [0; 0]);
}

// ---- The same again ----

#[test]
fn five_of_the_same_kind_within_ten_minutes_are_one_line_with_a_count() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let (id, other) = (b.issue("One"), b.issue("Other"));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    for at in 1..=5 {
        stuck(&b, &a, &id, &format!("Reason {at}."));
        b.clock.advance(2 * MINUTE);
    }
    // Another issue, and another kind, are other lines.
    stuck(&b, &a, &other, "This one too.");
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let all = lines(&b, HAPPENED);
    assert_eq!(
        short(&all),
        [
            (InboxKind::Stuck, "TST-1", "agent-a", "Reason 5."),
            (InboxKind::Stuck, "TST-2", "agent-a", "This one too."),
            (
                InboxKind::NeedsSomebody,
                "TST-1",
                "agent-a",
                "The agent released the claim."
            ),
        ]
    );
    let counts: Vec<u32> = all.iter().map(|line| line.count).collect();
    assert_eq!(counts, [5, 1, 1]);
    // It has the time of the last one.
    assert_eq!(all[0].at, b.clock.now() - 2 * MINUTE);
    assert_eq!(numbers(&b).1, 3);

    // Ten minutes after the first, it is a new line.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    stuck(&b, &a, &id, "Reason 6.");
    let all = lines(&b, HAPPENED);
    let of_it = all
        .iter()
        .filter(|line| line.kind == InboxKind::Stuck && line.issue.as_deref() == Some("TST-1"));
    let counts: Vec<u32> = of_it.map(|line| line.count).collect();
    assert_eq!(counts, [5, 1]);
}

/// The owner has read it, and then it happens again. That is a new line, however soon:
/// the one that was read stays read, and keeps its place.
#[test]
fn what_happens_again_after_its_line_was_read_is_a_new_line() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    stuck(&b, &a, &id, "First.");
    let line = lines(&b, HAPPENED)[0].id;
    let these = ReadLines::These {
        lines: vec![line],
        page_at: newest_event(&b),
    };
    assert_eq!(b.store.mark_read(&owner_ctx(), &these).unwrap(), 1);
    assert_eq!(numbers(&b).1, 0);
    b.clock.advance(MINUTE);
    stuck(&b, &a, &id, "Second.");
    let all = lines(&b, HAPPENED);
    let counts: Vec<(u32, bool)> = all
        .iter()
        .map(|line| (line.count, line.read_at.is_some()))
        .collect();
    assert_eq!(counts, [(1, true), (1, false)]);
    assert_eq!(numbers(&b).1, 1);
    // What comes within ten minutes of the new one goes into that.
    b.clock.advance(MINUTE);
    stuck(&b, &a, &id, "Third.");
    let all = lines(&b, HAPPENED);
    assert_eq!(
        short(&all),
        [
            (InboxKind::Stuck, "TST-1", "agent-a", "First."),
            (InboxKind::Stuck, "TST-1", "agent-a", "Third.")
        ]
    );
    assert_eq!((all[1].count, numbers(&b).1), (2, 1));
}

/// A clock that was set back doesn't make one line of hours: a line that begins later
/// than now takes nothing in, and so no line's time ever goes backward.
#[test]
fn a_clock_that_was_set_back_makes_a_new_line() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    stuck(&b, &a, &id, "Before.");
    let before = b.clock.now();
    b.clock.advance(-3 * 60 * MINUTE);
    stuck(&b, &a, &id, "Three hours earlier, by the clock.");
    let all = lines(&b, HAPPENED);
    let seen: Vec<(u32, i64)> = all.iter().map(|line| (line.count, line.at)).collect();
    assert_eq!(seen, [(1, before), (1, before - 3 * 60 * MINUTE)]);
}

/// Quick rounds are usual with agents: done, sent back, done again. A wait that is over
/// takes nothing new in, so the second wait has a line of its own and makes its notice.
#[test]
fn work_that_comes_back_for_a_second_check_is_a_new_line_with_a_notice_of_its_own() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    the_owner_checks(&b);
    finishes(&b, &a, &id, "Ready.");
    let first = b.store.worth_a_notice(0, 10).unwrap();
    assert_eq!(first.len(), 1);
    b.clock.advance(MINUTE);
    b.store.check(&owner_ctx(), &id, false, "Not yet.").unwrap();
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap(), []);
    b.clock.advance(MINUTE);
    finishes(&b, &a, &id, "Ready now.");

    let second = b.store.worth_a_notice(first[0].line, 10).unwrap();
    assert_eq!(second.len(), 1);
    assert_eq!(second[0].kind, InboxKind::NeedsYourCheck);
    let all = lines(&b, EVERYTHING);
    let over: Vec<(u32, bool)> = all
        .iter()
        .map(|line| (line.count, line.done_at.is_some()))
        .collect();
    assert_eq!(over, [(1, true), (1, false)]);
    assert_eq!(second[0].line, all[1].id);
    assert_eq!(numbers(&b), (1, 0));
}

#[test]
fn repeated_checks_keep_each_verdict_with_its_comment() {
    let b = Bench::new();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    for passed in [false, true] {
        let id = b.issue(if passed { "Passed" } else { "Sent back" });
        for words in ["First.", "Second."] {
            finishes(&b, &a, &id, "Check it.");
            b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
            b.store.check(&z.ctx(), &id, passed, words).unwrap();
            if passed {
                b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
            }
        }
    }
    assert_eq!(
        short(&lines(&b, HAPPENED)),
        [
            (InboxKind::SentBack, "TST-1", "agent-b", "First."),
            (InboxKind::SentBack, "TST-1", "agent-b", "Second."),
            (InboxKind::Finished, "TST-2", "agent-b", "First."),
            (InboxKind::Finished, "TST-2", "agent-b", "Second."),
        ]
    );
}

// ---- Read ----

#[test]
fn the_owner_marks_lines_as_read() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let ids = ["One", "Two", "Three", "Four"].map(|title| b.issue(title));
    for id in &ids[..3] {
        stuck(&b, &a, id, "Why.");
    }
    asks(&b, &a, &ids[0], "Which one?");
    let all = lines(&b, HAPPENED);
    assert_eq!(numbers(&b), (1, 3));

    // Only the owner, and a number that isn't one changes nothing.
    let these = ReadLines::These {
        lines: vec![all[1].id, 999],
        page_at: newest_event(&b),
    };
    let refused = b.store.mark_read(&a.ctx(), &these);
    assert!(
        matches!(refused, Err(CoreError::Forbidden(_))),
        "{refused:?}"
    );
    let at = newest_event(&b);
    let page_at = at;
    assert_eq!(b.store.mark_read(&owner_ctx(), &these).unwrap(), 1);
    let read: Vec<bool> = lines(&b, HAPPENED)
        .iter()
        .map(|line| line.read_at.is_some())
        .collect();
    assert_eq!(read, [false, true, false]);
    assert_eq!(numbers(&b), (1, 2));
    let said = b.store.history(None, None, 1).unwrap().remove(0);
    assert_eq!(
        (
            said.event,
            &*said.what,
            said.after.as_deref(),
            said.can_undo
        ),
        (at + 1, "inbox.read", Some("1 line of the inbox"), false)
    );
    // Again, and nothing is written.
    assert_eq!(b.store.mark_read(&owner_ctx(), &these).unwrap(), 0);
    assert_eq!(newest_event(&b), at + 1);

    // "Mark all as read" is all that was shown. What came after that stays new, and so
    // does what is in the trash.
    stuck(&b, &a, &ids[3], "This came later.");
    trash(&b, TrashKind::Issue, &ids[2]);
    let shown = ReadLines::All { page_at };
    assert_eq!(b.store.mark_read(&owner_ctx(), &shown).unwrap(), 1);
    assert_eq!(numbers(&b), (1, 1));
    put_back(&b, TrashKind::Issue, &ids[2]);
    assert_eq!(numbers(&b), (1, 2));
    // What waits isn't read by that: it is answered.
    let asked: Option<i64> = one(&b, "SELECT read_at FROM inbox WHERE kind = 'asked'");
    assert_eq!(asked, None);
    let why = b.store.undo(&owner_ctx(), at + 1, None);
    assert_eq!(
        invalid(why),
        "You can’t undo marking an item as read. You can still find it in Inbox."
    );
}

/// The page shows a line, and before it has loaded the next change, the same thing happens
/// again with other words. The owner hasn't seen those, so the line stays unread.
#[test]
fn what_changed_after_the_page_was_loaded_stays_unread() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let (id, other) = (b.issue("One"), b.issue("Two"));
    stuck(&b, &a, &id, "First reason.");
    stuck(&b, &a, &other, "Another one.");
    let page = b.store.inbox(HAPPENED, None, 50).unwrap();
    let shown: Vec<i64> = page.lines.iter().map(|line| line.id).collect();
    b.clock.advance(MINUTE);
    stuck(&b, &a, &id, "Second reason, which the page doesn't show.");

    let read = |b: &Bench| -> Vec<bool> {
        let all = lines(b, HAPPENED);
        all.iter().map(|line| line.read_at.is_some()).collect()
    };
    // Each line alone, as the page showed it.
    let these = ReadLines::These {
        lines: shown.clone(),
        page_at: page.at,
    };
    assert_eq!(b.store.mark_read(&owner_ctx(), &these).unwrap(), 1);
    assert_eq!((read(&b), numbers(&b).1), (vec![false, true], 1));
    // "Mark all as read", with a third line that the page never had.
    let third = b.issue("Three");
    stuck(&b, &a, &third, "This came later.");
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &other, None).unwrap();
    assert_eq!(numbers(&b).1, 3);
    let all = ReadLines::All { page_at: page.at };
    assert_eq!(b.store.mark_read(&owner_ctx(), &all).unwrap(), 0);
    assert_eq!(numbers(&b).1, 3);
    // Once the page has loaded it all, it is all read.
    let now = b.store.inbox(HAPPENED, None, 50).unwrap();
    let all = ReadLines::All { page_at: now.at };
    assert_eq!(b.store.mark_read(&owner_ctx(), &all).unwrap(), 3);
    assert_eq!((read(&b), numbers(&b).1), (vec![true; 4], 0));
}

/// What lay in the trash while the page was loaded, or had been taken back, isn't on it. If
/// it comes back before the owner presses "Mark all as read", they haven't seen its line.
#[test]
fn what_came_back_after_the_page_was_loaded_stays_unread() {
    let comes_back = |away: &dyn Fn(&Bench) -> i64, back: &dyn Fn(&Bench, i64)| {
        let b = Bench::new();
        let a = b.agent("agent-a", "one");
        let project = b.store.add_project(&owner_ctx(), new_project("P"));
        let mut new = new_issue("Goes and comes back");
        new.project = Some(project.unwrap());
        let id = create(&b, new);
        stuck(&b, &a, &id, "Why.");
        // One of another team, which is on the page all the time.
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        let mut other = new_issue("Is there");
        other.team = Some("OTH".into());
        let other = create(&b, other);
        stuck(&b, &a, &other, "This one is seen.");

        let gone = away(&b);
        let page = b.store.inbox(HAPPENED, None, 50).unwrap();
        assert_eq!(page.lines.len(), 1);
        back(&b, gone);
        assert_eq!(numbers(&b).1, 2);
        let mark = |page_at| {
            let all = ReadLines::All { page_at };
            b.store.mark_read(&owner_ctx(), &all).unwrap()
        };
        assert_eq!(mark(page.at), 1);
        let unread = lines(&b, HAPPENED)
            .into_iter()
            .filter(|line| line.read_at.is_none());
        let unread: Vec<_> = unread.map(|line| line.issue).collect();
        assert_eq!(unread, [Some(id)]);
        // Once a page has shown it, it can be read like any other.
        assert_eq!(mark(b.store.inbox(HAPPENED, None, 50).unwrap().at), 1);
        assert_eq!(numbers(&b).1, 0);
    };
    let undo = |b: &Bench, event: i64| {
        let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
        undone.events[0]
    };
    let put = |kind: TrashKind, id: &'static str| {
        let away = move |b: &Bench| {
            let before = newest_event(b);
            trash(b, kind, id);
            before + 1
        };
        let back = move |b: &Bench, _: i64| put_back(b, kind, id);
        (away, back)
    };
    for (kind, id) in [
        (TrashKind::Issue, "TST-1"),
        (TrashKind::Project, "1"),
        (TrashKind::Team, "TST"),
    ] {
        let (away, back) = put(kind, id);
        comes_back(&away, &back);
        // The same if the owner takes the trashing back.
        comes_back(&away, &|b, gone| {
            undo(b, gone);
        });
    }
    // What the agent said was taken back while the page was loaded, and is so again.
    let said = |b: &Bench| one::<i64>(b, "SELECT event_id FROM inbox WHERE id = 1");
    comes_back(&|b| undo(b, said(b)), &|b, undone| {
        undo(b, undone);
    });
}

/// The newest come first, and the next ones are asked for from the last one.
#[test]
fn the_inbox_comes_in_pages() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let ids: Vec<String> = (0..7).map(|at| b.issue(&format!("Issue {at}"))).collect();
    for id in &ids {
        stuck(&b, &a, id, "Why.");
    }
    let page = |before| {
        let page = b.store.inbox(HAPPENED, before, 3).unwrap();
        assert_eq!(
            json!(page)["total"],
            if before.is_none() {
                json!(7)
            } else {
                json!(null)
            }
        );
        let ids: Vec<String> = page.lines.iter().filter_map(|l| l.issue.clone()).collect();
        (ids, page.lines.last().map(|line| line.id))
    };
    let (first, last) = page(None);
    assert_eq!(first, ["TST-7", "TST-6", "TST-5"]);
    let (second, last) = page(last);
    assert_eq!(second, ["TST-4", "TST-3", "TST-2"]);
    let (third, last) = page(last);
    assert_eq!(third, ["TST-1"]);
    assert_eq!(page(last).0, [""; 0]);
    let too_many = b.store.inbox(HAPPENED, None, 1001);
    assert_eq!(
        invalid(too_many),
        "At most 1,000 lines of the inbox can be read at once. Ask for fewer."
    );
}

/// A log of 2 MB in a comment isn't sent with every line.
#[test]
fn a_long_text_only_begins_in_its_line() {
    let b = Bench::new();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let id = b.issue("One");
    finishes(&b, &a, &id, "Built.");
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    let long = "é".repeat(5000);
    b.store.check(&z.ctx(), &id, false, &long).unwrap();
    let text = lines(&b, HAPPENED).remove(0).text.unwrap();
    assert_eq!(text.chars().count(), 2000);
    assert!(text.ends_with('…'));
    // One that is exactly as long is whole.
    let just = "é".repeat(2000);
    finishes(&b, &a, &id, "Built again.");
    b.clock.advance(11 * MINUTE);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, false, &just).unwrap();
    let all = lines(&b, HAPPENED);
    assert_eq!(all[1].text.as_deref(), Some(&*just));
}

// ---- Taken back ----

#[test]
fn a_line_goes_with_an_undo_and_comes_back_when_that_is_taken_back() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let said = b.store.stuck(&a.ctx(), &id, Some("The import stops."));
    let said = said.unwrap()[0];
    assert_eq!(numbers(&b).1, 1);

    let undone = b.store.undo(&owner_ctx(), said, None).unwrap();
    assert_eq!(lines(&b, HAPPENED), []);
    assert_eq!(numbers(&b).1, 0);
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap(), []);
    // The owner takes that back too, so it is stuck as the agent said.
    b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    let all = lines(&b, HAPPENED);
    assert_eq!(
        short(&all),
        [(InboxKind::Stuck, "TST-1", "agent-a", "The import stops.")]
    );
    assert_eq!(numbers(&b).1, 1);
    assert_eq!(row(&b, &id).flags, [Flag::Stuck]);

    // `mark_read` leaves its lines alone until the page was read anew, so the page has to hear
    // of any undo.
    let title = set(&b, &id, Field::Title, json!("One"), json!("Two")).unwrap()[0];
    let at = newest_event(&b);
    b.store.undo(&owner_ctx(), title, None).unwrap();
    let parts = b.store.changes_since(at).unwrap().parts;
    assert!(parts.contains(&Part::Inbox), "{parts:?}");
}

/// A decision can be taken back and done again by several lines of the history. Whichever the
/// owner takes, the inbox says what the issue says.
#[test]
fn a_line_is_there_as_long_as_what_it_is_about_holds() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    let said = b.store.stuck(&a.ctx(), &id, Some("The import stops."));
    let said = said.unwrap()[0];
    let undo = |event: i64| -> i64 {
        let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
        *undone.events.first().expect("something changed")
    };
    let holds = || {
        let stuck = row(&b, &id).flags == [Flag::Stuck];
        assert_eq!(numbers(&b).1, u32::from(stuck));
        assert_eq!(lines(&b, HAPPENED).len(), usize::from(stuck));
        stuck
    };
    assert!(holds());
    let again = undo(undo(said));
    assert!(holds());
    // By its own line again, though the line that did it again is there too.
    let off = undo(said);
    assert!(!holds());
    let on = undo(off);
    assert!(holds());
    // And by the line that did it again first, though others came after that.
    let off = undo(again);
    assert!(!holds());
    undo(off);
    assert!(holds());
    undo(on);
    assert!(!holds());
}

#[test]
fn taking_off_the_owners_label_ends_the_wait_until_undo() {
    use common::edits::set;
    use nonlinear_core::Field;
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    let label = "I want to see it";
    b.store.add_label(&owner_ctx(), &id, label).unwrap();
    finishes(&b, &a, &id, "One.");
    let waits = || (numbers(&b).0, lines(&b, EVERYTHING)[0].done_at.is_none());
    assert_eq!(waits(), (1, true));
    let off = json!({"remove": [label]});
    let events = set(&b, &id, Field::Labels, json!(null), off).unwrap();
    assert_eq!(waits(), (0, false));
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(waits(), (1, true));
}

#[test]
fn one_place_writes_an_issues_proof_level() {
    use std::{fs, path::Path};
    let mut writers = Vec::new();
    let mut folders = vec![Path::new(env!("CARGO_MANIFEST_DIR")).join("src")];
    while let Some(folder) = folders.pop() {
        for file in fs::read_dir(folder).unwrap() {
            let path = file.unwrap().path();
            if path.is_dir() {
                folders.push(path);
            } else {
                let text = fs::read_to_string(&path).unwrap().to_ascii_lowercase();
                let sql = text.split_whitespace().collect::<Vec<_>>().join(" ");
                for _ in sql.matches("update issues set proof_level") {
                    writers.push(path.file_name().unwrap().to_str().unwrap().to_owned());
                }
            }
        }
    }
    assert_eq!(writers, ["issues.rs"]);
}

#[test]
fn undoing_a_rule_change_leaves_a_finished_check_closed() {
    use common::edits::change_it;
    use nonlinear_core::{Field, What};
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    the_owner_checks(&b);
    finishes(&b, &a, &id, "One.");
    let events = change_it(
        &b,
        What::Team("TST".into()),
        Field::WhoChecks,
        common::who("owner"),
        common::who("other_kind"),
    )
    .unwrap();
    assert!(lines(&b, EVERYTHING)[0].done_at.is_some());
    b.store.set_status(&owner_ctx(), &id, "done").unwrap();
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(numbers(&b).0, 0);
    assert!(lines(&b, EVERYTHING)[0].done_at.is_some());
}

#[test]
fn undoing_a_rule_change_reopens_checks_in_the_trash_or_already_taken() {
    use common::edits::change_it;
    use nonlinear_core::{Field, What};
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let (gone, taken) = (b.issue("One"), b.issue("Two"));
    the_owner_checks(&b);
    finishes(&b, &a, &gone, "One.");
    finishes(&b, &a, &taken, "Two.");
    let events = change_it(
        &b,
        What::Team("TST".into()),
        Field::WhoChecks,
        common::who("owner"),
        common::who("other_kind"),
    )
    .unwrap();
    trash(&b, TrashKind::Issue, &gone);
    b.store.claim(&z.ctx(), &taken, false, &[]).unwrap();
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(numbers(&b).0, 0);
    assert!(b.store.waiting().unwrap().checks.is_empty());
    assert!(b.store.worth_a_notice(0, 10).unwrap().is_empty());
    assert_eq!(
        one::<i64>(&b, "SELECT count(*) FROM inbox WHERE done_at IS NULL"),
        2
    );
    put_back(&b, TrashKind::Issue, &gone);
    assert_eq!(numbers(&b).0, 1);
    b.store.unclaim(&z.ctx(), &taken, None).unwrap();
    assert_eq!(numbers(&b).0, 2);
    let checks = lines(&b, EVERYTHING);
    assert_eq!(checks.len(), 2);
    assert!(checks.iter().all(|line| line.done_at.is_none()));
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), 2);
}

#[test]
fn letting_another_agent_check_closes_only_the_lines_that_stop_waiting() {
    use common::edits::{change_it, set};
    use nonlinear_core::{Field, What};
    let mut open = Vec::new();
    for field in [
        Field::WhoChecks,
        Field::ProofRules,
        Field::ProofLevel,
        Field::Type,
        Field::Project,
    ] {
        let b = Bench::quick();
        let a = b.agent("agent-a", "one");
        let id = b.issue("One");
        let other = b.issue("Two");
        set(&b, &other, Field::ProofLevel, json!(null), json!("owner")).unwrap();
        let team = What::Team("TST".into());
        if field == Field::Type {
            seed(
                &b,
                "seed",
                r#"UPDATE teams SET proof_rules = '{"review":"owner"}'"#,
            );
        }
        let (what, from, to) = match field {
            Field::Project => {
                let project = b
                    .store
                    .add_project(&owner_ctx(), new_project("Website"))
                    .unwrap();
                let line = |issues| json!({"project": project, "type": null, "issues": issues, "pulls": null});
                change_it(&b, team, Field::WhoChecks, line(None), line(Some("owner"))).unwrap();
                (What::Issue(id.clone()), json!(project), json!(null))
            }
            Field::Type => (What::Issue(id.clone()), json!("review"), json!("feature")),
            Field::WhoChecks => (team, common::who("owner"), common::who("other_kind")),
            Field::ProofRules => (
                team,
                json!({"*":"owner"}),
                json!({"*":"agent","chore":"checks","docs":"checks"}),
            ),
            _ => (What::Issue(id.clone()), json!("owner"), json!(null)),
        };
        change_it(&b, what.clone(), field, to.clone(), from.clone()).unwrap();
        finishes(&b, &a, &id, "One.");
        finishes(&b, &a, &other, "Two.");
        assert_eq!(numbers(&b).0, 2);
        let events = change_it(&b, what, field, from, to).unwrap();
        assert_eq!(numbers(&b).0, 1);
        let closed = || {
            lines(&b, EVERYTHING)
                .iter()
                .map(|l| l.done_at.is_some())
                .collect::<Vec<_>>()
        };
        if closed() != [true, false] {
            open.push(field);
        }
        b.store.undo(&owner_ctx(), events[0], None).unwrap();
        assert_eq!(closed(), [false, false], "{field:?}");
    }
    assert!(open.is_empty(), "{open:?}");
}

#[test]
fn moving_to_a_team_where_another_agent_checks_ends_the_owners_wait() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    the_owner_checks(&b);
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let ids = [b.issue("One")];
    finishes(&b, &a, &ids[0], "First try.");
    assert_eq!(numbers(&b).0, 1);
    let moved = b
        .store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    assert_eq!(numbers(&b).0, 0);
    let line = lines(&b, EVERYTHING).remove(0);
    assert_eq!(line.kind, InboxKind::NeedsYourCheck);
    assert!(line.done_at.is_some());
    let back = b.store.undo(&owner_ctx(), moved.events[0], None).unwrap();
    assert_eq!(numbers(&b).0, 1);
    assert_eq!(lines(&b, EVERYTHING)[0].done_at, None);
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert!(lines(&b, EVERYTHING)[0].done_at.is_some());
}

#[test]
fn undoing_a_team_move_ends_the_check_that_started_there() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    the_owner_checks(&b);
    let ids = [b.issue("One")];
    let moved = b
        .store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    finishes(&b, &a, "OTH-1", "First try.");
    let first = lines(&b, EVERYTHING).remove(0);
    assert_eq!(first.kind, InboxKind::NeedsYourCheck);
    common::asked::undo_anyway(&b, moved.events[0]).unwrap();
    assert_eq!(numbers(&b).0, 0);
    assert!(lines(&b, EVERYTHING)[0].done_at.is_some());
    assert!(one::<bool>(&b, "SELECT done_step IS NOT NULL FROM inbox"));
    finishes(&b, &a, &ids[0], "Second try.");
    let next = b.store.worth_a_notice(first.id, 10).unwrap();
    assert_eq!(next.len(), 1);
    assert_eq!(next[0].kind, InboxKind::NeedsYourCheck);
}

/// The owner drags work that waits for their check somewhere else, and takes that back. It
/// waits again as before, so its line is open again, and a notice that wasn't shown yet
/// comes after all.
#[test]
fn a_wait_that_an_undo_brings_back_has_its_line_open_again() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    the_owner_checks(&b);
    finishes(&b, &a, &id, "Ready.");
    let over = |b: &Bench| -> Vec<bool> {
        let all = lines(b, EVERYTHING);
        all.iter().map(|line| line.done_at.is_some()).collect()
    };
    let todo = status(&b, "TST", "todo");
    let moved = drag(&b, &id, todo, None).unwrap();
    assert_eq!((over(&b), numbers(&b).0), (vec![true], 0));
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap(), []);

    let back = b.store.undo(&owner_ctx(), moved[0], None).unwrap();
    assert_eq!((over(&b), numbers(&b).0), (vec![false], 1));
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), 1);
    // Dragged away once more by taking that back, it is over again, and waits again when
    // that is taken back too.
    let again = b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!((over(&b), numbers(&b).0), (vec![true], 0));
    let back = b.store.undo(&owner_ctx(), again.events[0], None).unwrap();
    assert_eq!((over(&b), numbers(&b).0), (vec![false], 1));
    let again = b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!((over(&b), numbers(&b).0), (vec![true], 0));

    // If the same wait has a newer line that is open, an undo leaves the old one alone.
    // That line is put here by hand: a drag that the work has come back from since is as
    // it was before already, and taking it back changes nothing.
    seed(
        &b,
        "seed",
        "INSERT INTO inbox(at, first_at, kind, issue_id, event_id, events)
         SELECT at, at, kind, issue_id, event_id, events FROM inbox",
    );
    b.store.undo(&owner_ctx(), again.events[0], None).unwrap();
    assert_eq!((over(&b), numbers(&b).0), (vec![true, false], 1));
}

/// A line that stands for several things loses only what was taken back.
#[test]
fn one_of_several_in_a_line_is_taken_back_and_the_others_stay() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let first = b.store.stuck(&a.ctx(), &id, Some("First.")).unwrap()[0];
    b.clock.advance(MINUTE);
    let second = b.store.stuck(&a.ctx(), &id, Some("Second.")).unwrap()[0];
    assert_eq!(lines(&b, HAPPENED)[0].count, 2);

    b.store.undo(&owner_ctx(), second, None).unwrap();
    let all = lines(&b, HAPPENED);
    assert_eq!(
        short(&all),
        [(InboxKind::Stuck, "TST-1", "agent-a", "First.")]
    );
    assert_eq!((all[0].count, all[0].at), (1, b.clock.now() - MINUTE));
    b.store.undo(&owner_ctx(), first, None).unwrap();
    assert_eq!(lines(&b, HAPPENED), []);
}

// ---- The trash ----

/// Everything that is left of a word in the database, as `emptied.rs` looks for it: the
/// table and the column of each text that has it.
fn left_of(b: &Bench, word: &str) -> Vec<String> {
    let read = b.store.read(|conn| {
        let mut statement = conn.prepare(
            "SELECT t.name, c.name FROM sqlite_schema t, pragma_table_info(t.name) c
             WHERE t.type = 'table' AND t.name NOT LIKE 'search%' AND c.type = 'TEXT'",
        )?;
        let columns = statement
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<Result<Vec<(String, String)>, _>>()?;
        let mut left = Vec::new();
        for (table, column) in columns {
            let sql = format!(
                "SELECT '{table}.{column}' FROM {table} WHERE instr(lower({column}), lower(?1))"
            );
            let mut statement = conn.prepare(&sql)?;
            let found = statement.query_map([word], |r| r.get(0))?;
            left.extend(found.collect::<Result<Vec<String>, _>>()?);
        }
        Ok(left)
    });
    read.unwrap()
}

/// An issue with all that can be told of it: a question, a reason why it is stuck, a check
/// that failed, and work that waits for the owner. Each has the word in it.
fn told_of(b: &Bench) -> (String, i64) {
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let id = b.issue(&format!("About {WORD}"));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    stuck(b, &a, &id, &format!("Stuck on {WORD}."));
    asks(b, &a, &id, &format!("What is {WORD}?"));
    b.store
        .done(&a.ctx(), &id, &format!("Built {WORD}."))
        .unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store
        .check(&z.ctx(), &id, false, &format!("No {WORD} there."))
        .unwrap();
    let comments = b.store.view_issue(&id).unwrap().comments;
    let found = comments.iter().rfind(|one| one.body.starts_with("No "));
    let found = found.unwrap().id;
    the_owner_checks(b);
    finishes(b, &a, &id, &format!("Now {WORD} is there."));
    (id, found)
}

#[test]
fn what_is_in_the_trash_has_no_line_and_is_counted_nowhere() {
    let b = Bench::new();
    let (id, found) = told_of(&b);
    let before = lines(&b, EVERYTHING);
    let kinds: Vec<InboxKind> = before.iter().map(|line| line.kind).collect();
    assert_eq!(
        kinds,
        [
            InboxKind::Stuck,
            InboxKind::Asked,
            InboxKind::SentBack,
            InboxKind::NeedsYourCheck
        ]
    );
    assert_eq!(numbers(&b), (2, 2));

    // A comment in the trash isn't read anywhere, so its line says who and what, not the
    // words.
    trash(&b, TrashKind::Comment, found);
    let without = lines(&b, HAPPENED);
    assert_eq!(
        short(&without),
        [
            (
                InboxKind::Stuck,
                "TST-1",
                "agent-a",
                &*format!("Stuck on {WORD}.")
            ),
            (InboxKind::SentBack, "TST-1", "agent-b", ""),
        ]
    );
    put_back(&b, TrashKind::Comment, found);
    assert_eq!(lines(&b, EVERYTHING), before);

    trash(&b, TrashKind::Issue, &id);
    assert_eq!(lines(&b, EVERYTHING), []);
    assert_eq!(numbers(&b), (0, 0));
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap(), []);
    let waiting = b.store.waiting().unwrap();
    assert_eq!((waiting.asks.len(), waiting.checks.len()), (0, 0));
    // The work was the agent's, so the owner isn't told that nobody has it.
    put_back(&b, TrashKind::Issue, &id);
    let back = lines(&b, EVERYTHING);
    let kinds_back: Vec<InboxKind> = back.iter().map(|line| line.kind).collect();
    assert_eq!(kinds_back, kinds);
    assert_eq!(numbers(&b).1, 2);

    // A team in the trash takes all of it along.
    trash(&b, TrashKind::Team, "TST");
    assert_eq!(lines(&b, EVERYTHING), []);
    assert_eq!(numbers(&b), (0, 0));
}

#[test]
fn a_mention_hidden_by_both_comment_and_issue_counts_only_once() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let issue = b.issue("One");
    let sent = b
        .store
        .say(
            &a.ctx(),
            &nonlinear_core::Say {
                room: nonlinear_core::RoomId::Issue(issue.clone()),
                text: WORD.into(),
                names: vec![nonlinear_core::Name::Owner],
                answers: None,
                files: vec![],
            },
        )
        .unwrap();
    let nonlinear_core::SaidId::Comment(comment) = sent.id else {
        unreachable!()
    };
    assert_eq!(numbers(&b).1, 1);
    trash(&b, TrashKind::Comment, comment);
    assert_eq!(numbers(&b).1, 0);
    trash(&b, TrashKind::Issue, &issue);
    assert_eq!(numbers(&b).1, 0);
}

/// A project takes its issues along. Each of them says so, and that names the inbox for
/// whoever follows the changes.
#[test]
fn a_project_in_the_trash_takes_the_lines_of_its_issues_along() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let project = b.store.add_project(&owner_ctx(), new_project("P"));
    let project = project.unwrap();
    let mut new = new_issue("In the project");
    new.project = Some(project);
    let id = create(&b, new);
    stuck(&b, &a, &id, "Why.");
    asks(&b, &a, &id, "Which one?");
    let message = nonlinear_core::Say {
        room: nonlinear_core::RoomId::Project(project),
        text: WORD.into(),
        names: vec![nonlinear_core::Name::Owner],
        answers: None,
        files: vec![],
    };
    let sent = b.store.say(&a.ctx(), &message).unwrap();
    assert_eq!(numbers(&b), (1, 2));
    let nonlinear_core::SaidId::Message(post) = sent.id else {
        unreachable!()
    };
    trash(&b, TrashKind::Message, post);
    assert_eq!(numbers(&b), (1, 1));
    let page_at = newest_event(&b);
    put_back(&b, TrashKind::Message, post);
    let restored = one::<i64>(&b, "SELECT id FROM inbox WHERE kind='named_you'");
    let mark = ReadLines::These {
        lines: vec![restored],
        page_at,
    };
    assert_eq!(b.store.mark_read(&owner_ctx(), &mark).unwrap(), 0);
    assert_eq!(numbers(&b), (1, 2));

    let told = |change: &dyn Fn()| {
        let at = newest_event(&b);
        change();
        b.store.changes_since(at).unwrap().parts
    };
    let gone = told(&|| trash(&b, TrashKind::Project, project));
    assert!(gone.contains(&Part::Inbox), "{gone:?}");
    assert_eq!((numbers(&b), lines(&b, EVERYTHING).len()), ((0, 0), 0));
    let back = told(&|| put_back(&b, TrashKind::Project, project));
    assert!(back.contains(&Part::Inbox), "{back:?}");
    assert_eq!((numbers(&b), lines(&b, EVERYTHING).len()), ((1, 2), 3));

    trash(&b, TrashKind::Project, project);
    empty(&b, &[(TrashKind::Project, &project)]);
    assert_eq!(one::<i64>(&b, "SELECT count(*) FROM inbox"), 0);
    assert_eq!(
        one::<i64>(
            &b,
            "SELECT count(*) FROM events WHERE kind='room.say' AND after->>'room' IS NOT NULL"
        ),
        0
    );
}

/// No line has words of its own, so nothing has to be taken out of one.
#[test]
fn what_is_removed_for_good_leaves_no_word_and_no_line() {
    let b = Bench::quick();
    let (id, _) = told_of(&b);
    let other = b.issue("Another one");
    let a = b.agent("agent-c", "one");
    stuck(&b, &a, &other, "This one stays.");
    let in_the_inbox = |b: &Bench| -> Vec<String> {
        let left = left_of(b, WORD);
        left.into_iter()
            .filter(|at| at.starts_with("inbox."))
            .collect()
    };
    assert!(left_of(&b, WORD).len() > 5);
    assert_eq!(in_the_inbox(&b), [""; 0]);
    assert_eq!(one::<i64>(&b, "SELECT count(*) FROM inbox"), 5);

    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert_eq!(left_of(&b, WORD), [""; 0]);
    let left: Vec<InboxLine> = lines(&b, EVERYTHING);
    assert_eq!(
        short(&left),
        [(InboxKind::Stuck, "TST-2", "agent-c", "This one stays.")]
    );
    assert_eq!(one::<i64>(&b, "SELECT count(*) FROM inbox"), 1);
    assert_eq!(numbers(&b), (0, 1));
}

/// A comment alone is removed, and its line stays without it.
#[test]
fn a_comment_that_is_removed_for_good_takes_its_words_out_of_the_line() {
    let b = Bench::quick();
    let (_, found) = told_of(&b);
    trash(&b, TrashKind::Comment, found);
    empty(&b, &[(TrashKind::Comment, &found)]);
    let all = lines(&b, HAPPENED);
    assert_eq!(
        (all[1].kind, all[1].text.as_deref(), all[1].by.as_deref()),
        (InboxKind::SentBack, None, Some("agent-b"))
    );
    let named: i64 = one(
        &b,
        "SELECT count(*) FROM inbox WHERE comment_id IS NOT NULL",
    );
    assert_eq!(named, 1);
}

// ---- Notices on the Mac ----

#[test]
fn which_kinds_make_a_notice_on_the_mac_is_a_preference() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let ids = ["One", "Two"].map(|title| b.issue(title));
    let at_first = [
        InboxKind::Asked,
        InboxKind::Stuck,
        InboxKind::NeedsYourCheck,
        InboxKind::FromNonlinear,
        InboxKind::NewFolder,
        InboxKind::AccountLow,
    ];
    assert_eq!(b.store.mac_notice_kinds().unwrap(), at_first);

    b.store.claim(&a.ctx(), &ids[0], false, &[]).unwrap();
    stuck(&b, &a, &ids[0], "Why.");
    let ask = asks(&b, &a, &ids[0], "Which one?");
    b.store.unclaim(&a.ctx(), &ids[0], None).unwrap();
    b.store.tell_trouble(Trouble::Housekeeping, true).unwrap();
    let worth = |after| {
        let notices = b.store.worth_a_notice(after, 10).unwrap();
        let of = |notice: &nonlinear_core::WorthNotice| (notice.kind, notice.title.clone());
        notices.iter().map(of).collect::<Vec<_>>()
    };
    let title = || Some("One".to_owned());
    assert_eq!(
        worth(0),
        [
            (InboxKind::Stuck, title()),
            (InboxKind::Asked, title()),
            (InboxKind::FromNonlinear, None)
        ]
    );
    // From the last one that was told.
    let told = b.store.worth_a_notice(0, 1).unwrap()[0].line;
    assert_eq!(worth(told).len(), 2);
    // What is over or read by then is worth none.
    b.store.answer(&owner_ctx(), ask, "The blue one.").unwrap();
    let all = ReadLines::All {
        page_at: newest_event(&b),
    };
    b.store.mark_read(&owner_ctx(), &all).unwrap();
    assert_eq!(worth(0), [(InboxKind::FromNonlinear, None)]);

    // The owner chooses otherwise. What they say nothing about stays as it was.
    let choose = |kind: &str, value| {
        b.store
            .set_pref(&owner_ctx(), &format!("mac_notices.{kind}"), value)
            .unwrap()
    };
    b.store
        .set_pref(&owner_ctx(), "mac_notices", json!({"asked": false}))
        .unwrap();
    choose("from_nonlinear", json!(false));
    choose("needs_somebody", json!(true));
    assert_eq!(
        b.store.mac_notice_kinds().unwrap(),
        [
            InboxKind::Asked,
            InboxKind::Stuck,
            InboxKind::NeedsYourCheck,
            InboxKind::NeedsSomebody,
            InboxKind::NewFolder,
            InboxKind::AccountLow,
        ]
    );
    b.clock.advance(11 * MINUTE);
    b.store.claim(&a.ctx(), &ids[1], false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &ids[1], None).unwrap();
    assert_eq!(
        worth(0),
        [(InboxKind::NeedsSomebody, Some("Two".to_owned()))]
    );
    b.store.mark_done(&owner_ctx(), &ids[1], "", None).unwrap();
    assert!(worth(0).is_empty());
    // Something that isn't a choice counts as none.
    choose("from_nonlinear", json!("all"));
    choose("needs_somebody", json!(null));
    assert_eq!(b.store.mac_notice_kinds().unwrap(), at_first);
}

// ---- How long it takes ----

/// The numbers and the first page of the Inbox, after a long time of work. By far the most
/// of it is SQLite, which isn't made fast in a debug build: 0.1 seconds here, and up to 0.64
/// on GitHub's slowest computers.
#[test]
fn the_numbers_and_the_first_page_come_in_under_50_ms() {
    let b = Bench::quick();
    b.fill(5000);
    // 50,000 lines about the issues that are there, a tenth of them unread, a few of them
    // about what waits, and a few somebody else's. Each is about an event, as a real one is.
    seed(
        &b,
        "seed",
        "WITH RECURSIVE n(at) AS (SELECT 1 UNION ALL SELECT at + 1 FROM n WHERE at < 50000)
         INSERT INTO inbox(whose, at, first_at, kind, issue_id, event_id, events, read_at)
         SELECT iif(at % 140 = 0, 'person:1', 'owner'), at, at,
             CASE at % 7 WHEN 0 THEN 'stuck' WHEN 1 THEN 'needs_somebody' WHEN 2 THEN 'sent_back'
                 WHEN 3 THEN 'needs_your_check' ELSE 'finished' END,
             1 + at % (SELECT max(id) FROM issues),
             1 + at % (SELECT max(id) FROM events), '[1]', iif(at % 10 = 0, NULL, at)
         FROM n;
         UPDATE issues SET trashed_at = 1 WHERE id % 50 = 1;",
    );
    let limit = Duration::from_millis(if cfg!(debug_assertions) { 1500 } else { 50 });
    // The best of a few, because whatever else this computer does takes time too.
    let took = (0..5).map(|_| {
        let since = Instant::now();
        let numbers = b.store.numbers().unwrap();
        let page = b.store.inbox(HAPPENED, None, 50).unwrap();
        let took = since.elapsed();
        assert_eq!(page.lines.len(), 50);
        assert_eq!(page.numbers, numbers);
        assert!(
            numbers.unread > 3000 && numbers.unread < 5000,
            "{numbers:?}"
        );
        took
    });
    let took: Vec<Duration> = took.collect();
    assert!(took.iter().min().unwrap() < &limit, "{took:?}");
    // The number is the one that counting each line by itself gives.
    let slow: u32 = one(
        &b,
        "SELECT count(*) FROM inbox l JOIN issues i ON i.id = l.issue_id
         WHERE l.read_at IS NULL AND i.trashed_at IS NULL AND l.whose = 'owner'
           AND l.kind IN ('stuck', 'needs_somebody', 'sent_back', 'finished')",
    );
    let unread = b.store.numbers().unwrap().unread;
    assert_eq!(unread, slow);
    // Some of them are about what is in the trash, or the two would be the same anyway.
    let of_all: u32 = one(
        &b,
        "SELECT count(*) FROM inbox WHERE read_at IS NULL AND whose = 'owner'
           AND kind IN ('stuck', 'needs_somebody', 'sent_back', 'finished')",
    );
    assert!(of_all > unread, "{of_all} {unread}");
}

#[test]
fn a_line_from_a_restored_team_stays_unread_after_a_move() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    stuck(&b, &a, &id, "Why.");
    trash(&b, TrashKind::Team, "TST");
    let page = b.store.inbox(HAPPENED, None, 50).unwrap();
    assert!(page.lines.is_empty());
    put_back(&b, TrashKind::Team, "TST");
    let ids = [id];
    b.store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    stays_unread(&b, lines(&b, HAPPENED)[0].id, page.at);
}

fn stays_unread(b: &Bench, id: i64, page_at: i64) {
    let these = |page_at| ReadLines::These {
        lines: vec![id],
        page_at,
    };
    for which in [these(page_at), ReadLines::All { page_at }] {
        assert_eq!(b.store.mark_read(&owner_ctx(), &which).unwrap(), 0);
    }
    assert_eq!(
        b.store
            .mark_read(&owner_ctx(), &these(newest_event(b)))
            .unwrap(),
        1
    );
}

#[test]
fn a_comment_that_came_back_stays_unread() {
    let b = Bench::quick();
    let (_, comment) = told_of(&b);
    trash(&b, TrashKind::Comment, comment);
    let page = b.store.inbox(HAPPENED, None, 50).unwrap();
    let line = page
        .lines
        .iter()
        .find(|l| l.kind == InboxKind::SentBack)
        .unwrap();
    assert_eq!(line.text, None);
    put_back(&b, TrashKind::Comment, comment);
    let others = page
        .lines
        .iter()
        .filter(|l| l.id != line.id)
        .map(|l| l.id)
        .collect();
    b.store
        .mark_read(
            &owner_ctx(),
            &ReadLines::These {
                lines: others,
                page_at: newest_event(&b),
            },
        )
        .unwrap();
    stays_unread(&b, line.id, page.at);
}

#[test]
fn the_reason_that_an_undo_brought_back_stays_unread() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    stuck(&b, &a, &id, "First.");
    let second = b.store.stuck(&a.ctx(), &id, Some("Second.")).unwrap()[0];
    let page = b.store.inbox(HAPPENED, None, 50).unwrap();
    assert_eq!(page.lines[0].text.as_deref(), Some("Second."));
    b.store.undo(&owner_ctx(), second, None).unwrap();
    stays_unread(&b, page.lines[0].id, page.at);
}

#[test]
fn a_report_keeps_its_own_words_until_its_decision_is_emptied() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    let ask = asks(&b, &a, &id, "Which one?");
    let report = |answer| b.store.report_answer(&a.ctx(), &id, Some(answer)).unwrap();
    let reports = || {
        lines(&b, EVERYTHING)
            .into_iter()
            .filter(|l| l.kind == InboxKind::Reported)
            .map(|l| l.text)
            .collect::<Vec<_>>()
    };
    report("Blue.");
    b.store.reject_report(&owner_ctx(), ask).unwrap();
    let decision = b.store.trashed().unwrap().items.remove(0).id;
    let reopened = b.store.notice_for(a.id).unwrap().unwrap();
    b.store.told(a.id, &reopened).unwrap();
    report("Green.");
    b.store.answer(&owner_ctx(), ask, "Orange.").unwrap();
    assert_eq!(reports(), [Some("Blue.".into()), Some("Green.".into())]);
    empty(&b, &[(TrashKind::Fact, &decision)]);
    assert_eq!(reports(), [None, Some("Green.".into())]);
}

#[test]
fn only_work_that_still_needs_the_owners_check_is_worth_a_notice() {
    let b = Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    the_owner_checks(&b);
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    finishes(&b, &a, &id, "Built.");
    let worth = || b.store.worth_a_notice(0, 1).unwrap();
    assert_eq!(worth()[0].kind, InboxKind::NeedsYourCheck);
    assert!(row(&b, &id).flags.contains(&Flag::NeedsYourCheck));
    let ids = [id];
    b.store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    assert!(!row(&b, "OTH-1").flags.contains(&Flag::NeedsYourCheck));
    assert_eq!(lines(&b, EVERYTHING)[0].issue.as_deref(), Some("OTH-1"));
    assert_eq!(numbers(&b).0, 0);
    assert!(worth().is_empty());
    assert!(
        lines(&b, EVERYTHING)
            .iter()
            .any(|l| l.kind == InboxKind::NeedsYourCheck)
    );
    stuck(&b, &a, &b.issue("Two"), "Why.");
    assert_eq!(worth()[0].kind, InboxKind::Stuck);
}

#[test]
fn a_restored_check_reopens_after_undo_redo_and_undo_of_the_first_step() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    the_owner_checks(&b);
    finishes(&b, &a, &id, "Ready.");

    let todo = status(&b, "TST", "todo");
    let moved = drag(&b, &id, todo, None).unwrap()[0];
    let undone = b.store.undo(&owner_ctx(), moved, None).unwrap().events[0];
    let _redone = b.store.undo(&owner_ctx(), undone, None).unwrap().events[0];
    // Undoing the original history line after a redo leaves the issue waiting again.
    b.store.undo(&owner_ctx(), moved, None).unwrap();

    assert_eq!(numbers(&b).0, 1);
    assert_eq!(lines(&b, EVERYTHING)[0].done_at, None);
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), 1);
}

#[test]
fn a_restored_check_reopens_when_overlapping_endings_are_undone_in_any_order() {
    use common::edits::{change_it, set};
    use nonlinear_core::{Field, What};

    // Path B: two overlapping closing steps undone in opposite order.
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    the_owner_checks(&b);
    finishes(&b, &a, &id, "Ready.");
    let rule = change_it(
        &b,
        What::Team("TST".into()),
        Field::WhoChecks,
        common::who("owner"),
        common::who("other_kind"),
    )
    .unwrap()[0];
    let moved = drag(&b, &id, status(&b, "TST", "todo"), None).unwrap()[0];
    b.store.undo(&owner_ctx(), rule, None).unwrap();
    assert_eq!(numbers(&b).0, 0);
    b.store.undo(&owner_ctx(), moved, None).unwrap();
    assert_eq!(numbers(&b).0, 1);
    assert_eq!(lines(&b, EVERYTHING)[0].done_at, None);
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), 1);

    // Path C: two independent reasons to wait; removing the second closes the line,
    // then undoing the first brings the wait back.
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Two");
    the_owner_checks(&b);
    set(&b, &id, Field::ProofLevel, json!(null), json!("owner")).unwrap();
    finishes(&b, &a, &id, "Ready.");
    let rule = change_it(
        &b,
        What::Team("TST".into()),
        Field::WhoChecks,
        common::who("owner"),
        common::who("other_kind"),
    )
    .unwrap()[0];
    assert_eq!(lines(&b, EVERYTHING)[0].done_at, None);
    set(&b, &id, Field::ProofLevel, json!("owner"), json!(null)).unwrap();
    assert!(lines(&b, EVERYTHING)[0].done_at.is_some());
    b.store.undo(&owner_ctx(), rule, None).unwrap();
    assert_eq!(numbers(&b).0, 1);
    assert_eq!(lines(&b, EVERYTHING)[0].done_at, None);
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), 1);
}

// ---- Random walk of waiting checks across every ending and undo/redo order ----

#[derive(Debug, Clone, Copy)]
enum WaitAction {
    /// End (or undo/redo) a check wait via one of the slots; `original` chooses the first
    /// history line of that decision rather than the latest one.
    Turn { slot: usize, original: bool },
}

fn inbox_wait_walk(actions: &[WaitAction]) {
    use common::edits::{change_it, set};
    use nonlinear_core::{Field, What};

    let b = Bench::quick();
    let try_undo = |event: i64| match b.store.undo(&owner_ctx(), event, None) {
        Err(CoreError::ChangedSince { shown, .. }) => {
            b.store.undo(&owner_ctx(), event, Some(&shown))
        }
        other => other,
    };
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    b.store.add_team(&owner_ctx(), "VRD", "Verdict").unwrap();
    b.store.add_team(&owner_ctx(), "TWO", "Two waits").unwrap();
    seed(
        &b,
        "seed",
        r#"INSERT INTO who_checks(team_id, issues) SELECT id, 'owner' FROM teams WHERE prefix IN ('TST', 'TWO');
           UPDATE teams SET proof_rules = '{"*":"agent","review":"owner"}'
             WHERE prefix = 'TST';
           UPDATE teams SET proof_rules = '{"*":"agent"}'
             WHERE prefix IN ('OTH', 'VRD');
           UPDATE teams SET proof_rules = '{"*":"agent"}' WHERE prefix = 'TWO';
           UPDATE sessions SET external_id = 'shared';"#,
    );

    // Issue 0: TST, "I want to see it" label (proof_level = owner) + only the owner checks.
    let i0 = b.issue("Labelled");
    b.store
        .add_label(&owner_ctx(), &i0, "I want to see it")
        .unwrap();
    finishes(&b, &a, &i0, "Built 0.");

    // Issue 1: TST, explicit proof_level = owner + type = review + only the owner checks.
    let mut n1 = new_issue("Typed with level");
    n1.kind = Some("review".into());
    let i1 = create(&b, n1);
    set(&b, &i1, Field::ProofLevel, json!(null), json!("owner")).unwrap();
    finishes(&b, &a, &i1, "Built 1.");

    // Issue 2: TST, type = review + only the owner checks.
    let mut n2 = new_issue("Typed only");
    n2.kind = Some("review".into());
    let i2 = create(&b, n2);
    finishes(&b, &a, &i2, "Built 2.");

    // Issue 3: VRD, same-run check.pass (Way::Verdict) where agents check.
    let mut n3 = new_issue("Same-run pass");
    n3.team = Some("VRD".into());
    let i3 = create(&b, n3);
    finishes(&b, &a, &i3, "Built 3.");
    b.store.claim(&z.ctx(), &i3, false, &[]).unwrap();
    b.store.check(&z.ctx(), &i3, true, "Checked 3.").unwrap();
    let verdict_event = newest_event(&b);

    // Issue 4: TWO, which waited by its rule first, and by a same-run pass once agents check.
    // So it has two lines, and each of them can come back.
    let mut n4 = new_issue("Waited twice");
    n4.team = Some("TWO".into());
    let i4 = create(&b, n4);
    finishes(&b, &a, &i4, "Built 4.");
    let rule_event = change_it(
        &b,
        What::Team("TWO".into()),
        Field::WhoChecks,
        common::who("owner"),
        common::who("other_kind"),
    )
    .unwrap()[0];
    b.store.claim(&z.ctx(), &i4, false, &[]).unwrap();
    b.store.check(&z.ctx(), &i4, true, "Checked 4.").unwrap();
    let second_verdict = newest_event(&b);

    let db_ids: Vec<i64> = b
        .store
        .read(|c| {
            let mut s = c.prepare("SELECT id FROM issues ORDER BY id")?;
            Ok(s.query_map([], |r| r.get(0))?
                .collect::<Result<Vec<_>, _>>()?)
        })
        .unwrap();
    let current_id = |idx: usize| -> (String, String, bool) {
        b.store
            .read(|c| {
                Ok(c.query_row(
                    "SELECT t.prefix || '-' || i.number, t.prefix, i.trashed_at IS NOT NULL
                     FROM issues i JOIN teams t ON t.id = i.team_id WHERE i.id = ?1",
                    [db_ids[idx]],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )?)
            })
            .unwrap()
    };

    let check_invariant = |step_label: &str| {
        let mut open_lines: Vec<String> = lines(&b, EVERYTHING)
            .into_iter()
            .filter(|l| l.kind == InboxKind::NeedsYourCheck && l.done_at.is_none())
            .map(|l| l.issue.unwrap())
            .collect();
        let raw_len = open_lines.len();
        open_lines.sort();
        open_lines.dedup();
        assert_eq!(
            open_lines.len(),
            raw_len,
            "duplicate open needs_your_check line {step_label}: {open_lines:?}"
        );

        let mut waiting_checks: Vec<String> = b
            .store
            .waiting()
            .unwrap()
            .checks
            .into_iter()
            .map(|i| i.id)
            .collect();
        waiting_checks.sort();
        assert_eq!(
            open_lines, waiting_checks,
            "open lines vs waiting checks {step_label}"
        );
        assert_eq!(
            numbers(&b).0,
            u32::try_from(waiting_checks.len()).unwrap(),
            "waiting count {step_label}"
        );

        let mut worth: Vec<String> = b
            .store
            .worth_a_notice(0, 100)
            .unwrap()
            .into_iter()
            .filter(|n| n.kind == InboxKind::NeedsYourCheck)
            .map(|n| n.issue.unwrap())
            .collect();
        worth.sort();
        assert_eq!(worth, waiting_checks, "worth_a_notice {step_label}");
    };

    // 16 undoable slots covering every way a check wait can end (plus trashing and same-run pass).
    const SLOTS: usize = 16;
    let mut first = [None; SLOTS];
    let mut latest = [None; SLOTS];
    // Slot 13 is the same-run check.pass verdict on Issue 3.
    first[13] = Some(verdict_event);
    latest[13] = Some(verdict_event);
    // Slots 14 and 15 are the rule and the verdict of Issue 4.
    for (slot, event) in [(14, rule_event), (15, second_verdict)] {
        first[slot] = Some(event);
        latest[slot] = Some(event);
    }

    check_invariant("at start");

    for (step, action) in actions.iter().enumerate() {
        let WaitAction::Turn { slot, original } = *action;
        let slot = slot % SLOTS;
        if let (Some(orig), Some(last)) = (first[slot], latest[slot]) {
            let preferred = if original { orig } else { last };
            let fallback = if original { last } else { orig };
            let outcome = match try_undo(preferred) {
                Ok(done) => Ok(done),
                Err(CoreError::Invalid(_)) if preferred != fallback => try_undo(fallback),
                other => other,
            };
            if let Ok(done) = outcome
                && let Some(&ev) = done.events.first()
            {
                latest[slot] = Some(ev);
            }
        } else {
            let made: Option<i64> = match slot {
                // 0: the team lets agents check again
                0 => change_it(
                    &b,
                    What::Team("TST".into()),
                    Field::WhoChecks,
                    common::who("owner"),
                    common::who("other_kind"),
                )
                .ok()
                .and_then(|e| e.first().copied()),
                // 1: team proof_rules review:owner -> agent
                1 => change_it(
                    &b,
                    What::Team("TST".into()),
                    Field::ProofRules,
                    json!({"*": "agent", "review": "owner"}),
                    json!({"*": "agent"}),
                )
                .ok()
                .and_then(|e| e.first().copied()),
                // 2: remove "I want to see it" on Issue 0
                2 => {
                    let (id, _, gone) = current_id(0);
                    if gone {
                        None
                    } else {
                        set(
                            &b,
                            &id,
                            Field::Labels,
                            json!(null),
                            json!({"remove": ["I want to see it"]}),
                        )
                        .ok()
                        .and_then(|e| e.first().copied())
                    }
                }
                // 3: clear proof_level on Issue 1
                3 => {
                    let (id, _, gone) = current_id(1);
                    if gone {
                        None
                    } else {
                        set(&b, &id, Field::ProofLevel, json!("owner"), json!(null))
                            .ok()
                            .and_then(|e| e.first().copied())
                    }
                }
                // 4: change type review -> feature on Issue 1
                4 => {
                    let (id, _, gone) = current_id(1);
                    if gone {
                        None
                    } else {
                        set(&b, &id, Field::Type, json!("review"), json!("feature"))
                            .ok()
                            .and_then(|e| e.first().copied())
                    }
                }
                // 5: change type review -> feature on Issue 2
                5 => {
                    let (id, _, gone) = current_id(2);
                    if gone {
                        None
                    } else {
                        set(&b, &id, Field::Type, json!("review"), json!("feature"))
                            .ok()
                            .and_then(|e| e.first().copied())
                    }
                }
                // 6..=9: drag Issues 0..=3 to todo
                6..=9 => {
                    let idx = slot - 6;
                    let (id, team, gone) = current_id(idx);
                    if gone {
                        None
                    } else {
                        drag(&b, &id, status(&b, &team, "todo"), None)
                            .ok()
                            .and_then(|e| e.first().copied())
                    }
                }
                // 10: set Issue 2 status to done
                10 => {
                    let (id, _, gone) = current_id(2);
                    if gone {
                        None
                    } else {
                        let before = newest_event(&b);
                        b.store
                            .set_status(&owner_ctx(), &id, "done")
                            .ok()
                            .and_then(|()| (newest_event(&b) > before).then_some(before + 1))
                    }
                }
                // 11: move Issue 2 to OTH (where agents check)
                11 => {
                    let (id, team, gone) = current_id(2);
                    if gone || team == "OTH" {
                        None
                    } else {
                        let ids = [id];
                        b.store
                            .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
                            .ok()
                            .and_then(|m| m.events.first().copied())
                    }
                }
                // 12: trash Issue 0
                12 => {
                    let (id, _, gone) = current_id(0);
                    if gone {
                        None
                    } else {
                        let before = newest_event(&b);
                        trash(&b, TrashKind::Issue, &id);
                        (newest_event(&b) > before).then_some(before + 1)
                    }
                }
                _ => None,
            };
            if let Some(ev) = made {
                first[slot] = Some(ev);
                latest[slot] = Some(ev);
            }
        }
        check_invariant(&format!("after step {step}: {action:?}"));
    }
}

proptest::proptest! {
    #![proptest_config(proptest::test_runner::Config {
        cases: std::env::var("PROPTEST_CASES")
            .ok()
            .and_then(|n| n.parse().ok())
            .unwrap_or(30),
        failure_persistence: None,
        ..proptest::test_runner::Config::default()
    })]

    #[test]
    fn waiting_check_lines_match_waiting_issues_through_every_ending_and_undo_order(
        actions in proptest::collection::vec(
            (0..16usize, proptest::bool::ANY)
                .prop_map(|(slot, original)| WaitAction::Turn { slot, original }),
            10..35,
        )
    ) {
        inbox_wait_walk(&actions);
    }
}

/// An issue that waited twice, the second time by a pass from the same run. With both endings
/// taken back and the pass done again, it still waits once.
#[test]
fn an_issue_with_two_waits_stands_there_once_whatever_is_taken_back_first() {
    use common::edits::change_it;
    use nonlinear_core::{Field, What};
    for rule_first in [false, true] {
        let b = Bench::quick();
        let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
        seed(
            &b,
            "seed",
            r#"INSERT INTO who_checks(team_id, issues) SELECT id, 'owner' FROM teams;
               UPDATE teams SET proof_rules = '{"*":"agent"}';
               UPDATE sessions SET external_id = 'shared';"#,
        );
        let open = || {
            let open = lines(&b, EVERYTHING).into_iter();
            let open = open.filter(|l| l.kind == InboxKind::NeedsYourCheck && l.done_at.is_none());
            open.map(|l| l.id).collect::<Vec<_>>()
        };
        let notices = || b.store.worth_a_notice(0, 10).unwrap().len();
        let undo = |event| b.store.undo(&owner_ctx(), event, None).unwrap().events[0];
        let id = b.issue("One");
        finishes(&b, &a, &id, "Ready.");
        let first = open();
        assert_eq!(first.len(), 1);
        let agents = change_it(
            &b,
            What::Team("TST".into()),
            Field::WhoChecks,
            common::who("owner"),
            common::who("other_kind"),
        );
        let rule = agents.unwrap()[0];
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        b.store.check(&z.ctx(), &id, true, "Looks right.").unwrap();
        let verdict = newest_event(&b);
        let second = open();
        assert!(second.len() == 1 && second != first);
        let back = if rule_first {
            undo(rule);
            undo(verdict)
        } else {
            let back = undo(verdict);
            undo(rule);
            back
        };
        assert_eq!((open(), notices()), (first.clone(), 1), "{rule_first}");
        let again = undo(back);
        assert_eq!((open(), notices()), (second, 1), "{rule_first}");
        assert_eq!(numbers(&b).0, 1);
        // With that taken back too, the first wait is there again.
        undo(again);
        assert_eq!((open(), notices()), (first, 1), "{rule_first}");
    }
}

#[test]
fn one_event_tells_once_whatever_has_a_bell() {
    use nonlinear_wire::{Bell, BellTarget};
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let project = b.store.add_project(&owner_ctx(), new_project("P")).unwrap();
    let mut new = new_issue("In the project");
    new.project = Some(project);
    let id = create(&b, new);
    let here = BellTarget::Issue(id.clone());
    let all = BellTarget::Project(project);
    assert!(b.store.set_bell(&a.ctx(), &all, Bell::Everything).is_err());
    b.store
        .set_bell(&owner_ctx(), &all, Bell::Everything)
        .unwrap();
    b.store.comment(&a.ctx(), &id, "One").unwrap();
    assert_eq!(lines(&b, HAPPENED)[0].reason.as_deref(), Some("In P"));
    let quiet = b
        .store
        .set_bell(&owner_ctx(), &here, Bell::Nothing)
        .unwrap();
    b.store.comment(&a.ctx(), &id, "Two").unwrap();
    assert_eq!(numbers(&b), (0, 1));
    b.store.undo(&owner_ctx(), quiet[0], None).unwrap();
    assert_eq!(b.store.bell(&here).unwrap(), Bell::Default);
    b.store
        .set_bell(&owner_ctx(), &here, Bell::Everything)
        .unwrap();
    let view = watch(&b);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.clock.advance(MINUTE);
    b.store.tick().unwrap();
    assert_eq!(numbers(&b), (0, 2));
    assert_eq!(
        lines(&b, HAPPENED)[1].reason.as_deref(),
        Some(&*format!("On {id}"))
    );
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), 2);
    trash(&b, TrashKind::View, view);
    assert_eq!(numbers(&b), (0, 2));
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let ids = [id];
    let moved = b
        .store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    let to = &moved.issues[0].to;
    assert_eq!(
        b.store.bell(&BellTarget::Issue(to.clone())).unwrap(),
        Bell::Everything
    );
    b.store.comment(&a.ctx(), to, "After the move").unwrap();
    assert_eq!(
        lines(&b, HAPPENED).last().unwrap().reason.as_deref(),
        Some(&*format!("On {to}"))
    );
    trash(&b, TrashKind::Team, "TST");
    let moved = lines(&b, HAPPENED);
    assert_eq!(moved[0].text.as_deref(), Some("One"));
    assert_eq!(moved[0].reason, None);
    put_back(&b, TrashKind::Team, "TST");
    trash(&b, TrashKind::Project, project);
    empty(&b, &[(TrashKind::Project, &project)]);
    assert_eq!(lines(&b, HAPPENED)[0].text.as_deref(), Some("One"));
    assert_eq!(
        one::<i64>(
            &b,
            "SELECT count(*) FROM events WHERE kind='bell.set' AND after->>'target'='projects'"
        ),
        0
    );
}

#[test]
fn a_question_arrives_from_a_quiet_project() {
    use nonlinear_wire::{Bell, BellTarget};
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let project = b.store.add_project(&owner_ctx(), new_project("P")).unwrap();
    let mut new = new_issue("In the project");
    new.project = Some(project);
    let id = create(&b, new);
    b.store
        .set_bell(&owner_ctx(), &BellTarget::Project(project), Bell::Nothing)
        .unwrap();
    seed(
        &b,
        "seed",
        "UPDATE statuses SET hidden=0 WHERE kind='triage'",
    );
    let mut finding = new_issue("Another finding");
    finding.project = Some(project);
    b.store.create_issue(&a.ctx(), finding, true).unwrap();
    stuck(&b, &a, &id, "Why.");
    let ask = asks(&b, &a, &id, "Which one?");
    assert_eq!(numbers(&b), (1, 0));
    assert_eq!(lines(&b, EVERYTHING)[0].ask, Some(ask));
    assert_eq!(
        b.store.worth_a_notice(0, 10).unwrap()[0].kind,
        InboxKind::Asked
    );

    let mut work = new_issue("Needs somebody");
    work.project = Some(project);
    let other = create(&b, work);
    let leave = || {
        b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
        b.store.unclaim(&a.ctx(), &other, None).unwrap();
    };
    leave();
    assert!(lines(&b, HAPPENED).is_empty());
    b.store
        .set_bell(&owner_ctx(), &BellTarget::Project(project), Bell::NeedsMe)
        .unwrap();
    leave();
    assert_eq!(lines(&b, HAPPENED)[0].kind, InboxKind::NeedsSomebody);
}

fn watch(b: &Bench) -> i64 {
    watching(
        b,
        json!({"v":2,"layout":"list","filter":[{"by":"who","is":false,"any":[null]}]}),
    )
}

fn watching(b: &Bench, view: serde_json::Value) -> i64 {
    use nonlinear_wire::{Bell, BellTarget, SavedView};
    let (view, _) = b
        .store
        .save_view(
            &owner_ctx(),
            SavedView {
                id: 0,
                revision: 0,
                team: None,
                project: None,
                name: "Claimed".into(),
                icon: "list".into(),
                view,
                table: json!({}),
            },
        )
        .unwrap();
    b.store
        .set_bell(
            &owner_ctx(),
            &BellTarget::View(view),
            Bell::View {
                begins: true,
                finished: true,
            },
        )
        .unwrap();
    view
}

#[test]
fn a_view_tells_only_what_begins_to_fit() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let old = b.issue("Already there");
    b.store.claim(&a.ctx(), &old, false, &[]).unwrap();
    let view = watch(&b);
    let id = b.issue("New here");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.clock.advance(MINUTE - 1);
    b.store.tick().unwrap();
    assert!(lines(&b, HAPPENED).is_empty());
    b.clock.advance(1);
    b.store.tick().unwrap();
    let news = lines(&b, HAPPENED);
    assert_eq!(news.len(), 1);
    assert_eq!(news[0].issue.as_ref(), Some(&id));
    assert_eq!(news[0].reason.as_deref(), Some("Added to “Claimed”"));
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), 1);
    trash(&b, TrashKind::View, view);
    assert_eq!(numbers(&b), (0, 0));
    put_back(&b, TrashKind::View, view);
    assert_eq!(numbers(&b), (0, 1));

    let brief = b.issue("Briefly in the view");
    b.store.claim(&a.ctx(), &brief, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &brief, None).unwrap();
    b.clock.advance(MINUTE);
    b.store.tick().unwrap();
    let matches = || {
        lines(&b, HAPPENED)
            .into_iter()
            .filter(|line| line.kind == InboxKind::InView)
            .collect::<Vec<_>>()
    };
    assert_eq!(matches().len(), 1);
    let mut saved = b.store.saved_views().unwrap().remove(0);
    saved.view["filter"] = json!([]);
    b.store.save_view(&owner_ctx(), saved).unwrap();
    b.issue("Mine");
    b.store
        .create_many(
            &a.ctx(),
            vec![new_issue("First"), new_issue("Second")],
            vec![None, None],
            true,
        )
        .unwrap();
    b.clock.advance(MINUTE);
    b.store.tick().unwrap();
    let news = matches();
    assert_eq!(news.len(), 2);
    assert_eq!(news[1].count, 2);
    assert_eq!(news[1].reason.as_deref(), Some("Added to “Claimed”"));

    let z = b.agent("agent-b", "one");
    b.store.done(&a.ctx(), &id, "Done.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "Checked.").unwrap();
    assert_eq!(
        lines(&b, HAPPENED).last().unwrap().reason.as_deref(),
        Some("Completed in “Claimed”")
    );
    let finished = lines(&b, HAPPENED).last().unwrap().id;
    trash(&b, TrashKind::View, view);
    assert_eq!(lines(&b, HAPPENED).last().unwrap().id, finished);
    empty(&b, &[(TrashKind::View, &view)]);
    let kept = lines(&b, HAPPENED).pop().unwrap();
    assert_eq!(
        (kept.id, kept.kind, kept.reason),
        (finished, InboxKind::Finished, None)
    );
    assert_eq!(
        one::<i64>(
            &b,
            "SELECT count(*) FROM events WHERE kind IN ('bell.set','bell.arrived') AND after->>'removed' IS NOT 1"
        ),
        0
    );
}

#[test]
fn a_newer_choice_stands_even_when_it_looks_like_an_earlier_one() {
    use nonlinear_wire::{Bell, BellTarget};
    let b = Bench::quick();
    let what = BellTarget::Issue(b.issue("One"));
    let choose = |level| b.store.set_bell(&owner_ctx(), &what, level).unwrap()[0];
    let first = choose(Bell::Everything);
    let next = choose(Bell::Nothing);
    let last = choose(Bell::Everything);
    let undo = |event| b.store.undo(&owner_ctx(), event, None);
    assert!(undo(first).is_err());
    undo(last).unwrap();
    undo(next).unwrap();
    let back = undo(first).unwrap();
    assert_eq!(b.store.bell(&what).unwrap(), Bell::Default);
    undo(back.events[0]).unwrap();
    assert_eq!(b.store.bell(&what).unwrap(), Bell::Everything);
}

#[test]
fn an_unreadable_view_cannot_stop_an_issue_change() {
    let b = Bench::quick();
    b.issue("One");
    watch(&b);
    seed(
        &b,
        "seed",
        r#"UPDATE saved_views SET view='{"v":2,"filter":[{"by":"unknown","is":true,"any":[1]}]}',bell_matches=NULL,bell_day=NULL"#,
    );
    b.issue("Another");
    let mut saved = b.store.saved_views().unwrap().remove(0);
    saved.view["filter"][0]["by"] = json!("another unknown field");
    assert!(b.store.save_view(&owner_ctx(), saved).is_err());
}

#[test]
fn a_view_counts_the_minute_from_the_change_not_the_next_tick() {
    let b = Bench::quick();
    let midnight = jiff::civil::date(2024, 1, 16)
        .to_zoned_datetime(jiff::tz::TimeZone::system())
        .unwrap()
        .timestamp()
        .as_millisecond();
    b.clock.set(midnight - MINUTE);
    let mut issue = new_issue("Due today");
    issue.due_on = Some("2024-01-15".into());
    let due = create(&b, issue);
    watching(
        &b,
        json!({"v":2,"filter":[{"by":"flag","is":true,"any":["overdue"]},
        {"by":"in_status","is":true,"any":[0]}]}),
    );
    b.clock.advance(MINUTE + 15_000);
    b.store.tick().unwrap();
    b.pass(45_000);
    assert_eq!(
        lines(&b, HAPPENED)
            .first()
            .and_then(|line| line.issue.as_ref()),
        Some(&due)
    );

    use nonlinear_core::{QUIET_UNSEEN, Sign};
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut project = new_project("Shared");
    project.team = "OTH".into();
    let project = b.store.add_project(&owner_ctx(), project).unwrap();
    seed(
        &b,
        "seed",
        "INSERT INTO project_teams(project_id,team_id) SELECT p.id,t.id FROM projects p, teams t WHERE t.prefix='TST'",
    );
    let mut issue = new_issue("Working");
    issue.project = Some(project);
    let id = create(&b, issue);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    watching(
        &b,
        json!({"v":2,"filter":[{"by":"flag","is":true,"any":["running_quiet","blocked"]}]}),
    );
    let mut saved = b.store.saved_views().unwrap().remove(0);
    saved.project = Some(project);
    b.store.save_view(&owner_ctx(), saved).unwrap();
    trash(&b, TrashKind::Team, "OTH");
    let news = || {
        lines(&b, HAPPENED)
            .iter()
            .filter(|line| line.kind == InboxKind::InView)
            .count()
    };
    for count in 1..=2 {
        for part in 0..QUIET_UNSEEN / (5 * MINUTE) {
            if count == 2 && part * 5 * MINUTE == QUIET_UNSEEN - nonlinear_core::QUIET {
                // The same tick that marks this claim quiet ends another one.
                let other = b.agent("agent-b", "two");
                b.store
                    .claim(&other.ctx(), &b.issue("Another"), false, &[])
                    .unwrap();
            }
            b.pass(5 * MINUTE);
            b.store.heard(&a.session, Sign::Running).unwrap();
        }
        // The server can first look a little after the claim goes quiet.
        b.pass(15_001);
        assert!(row(&b, &id).flags.contains(&Flag::RunningQuiet));
        b.pass(MINUTE - 15_001);
        assert_eq!(news(), count - 1);
        b.pass(1);
        assert_eq!(news(), count);
        b.store.heard(&a.session, Sign::FileChange).unwrap();
        b.store.tick().unwrap();
        assert_eq!(
            one::<String>(&b, "SELECT bell_matches FROM saved_views"),
            "{}"
        );
    }
}

#[test]
fn changing_review_rules_is_not_news_tomorrow() {
    for (field, from, to) in [
        (
            Field::WhoChecks,
            common::who("other_kind"),
            common::who("owner"),
        ),
        (
            Field::ProofRules,
            json!({"*":"agent","chore":"checks","docs":"checks"}),
            json!({"*":"owner"}),
        ),
    ] {
        let b = Bench::quick();
        let a = b.agent("agent-a", "one");
        let id = b.issue("One");
        finishes(&b, &a, &id, "Done.");
        watching(
            &b,
            json!({"v":2,"filter":[{"by":"flag","is":true,"any":["needs_your_check"]}]}),
        );
        common::edits::change_it(
            &b,
            nonlinear_core::What::Team("TST".into()),
            field,
            from,
            to,
        )
        .unwrap();
        assert!(row(&b, &id).flags.contains(&Flag::NeedsYourCheck));
        b.clock.advance(24 * 60 * MINUTE);
        b.store.tick().unwrap();
        b.pass(MINUTE);
        assert!(
            !lines(&b, HAPPENED)
                .iter()
                .any(|line| line.kind == InboxKind::InView)
        );
    }
}

#[test]
fn showing_a_status_is_not_news_tomorrow() {
    let b = Bench::quick();
    let id = b.issue("One");
    b.store
        .add_status(&owner_ctx(), "TST", "Soon", "todo")
        .unwrap();
    let status = row(&b, &id).status;
    let hide = |hidden: bool| {
        common::edits::change_it(
            &b,
            nonlinear_core::What::Status(status),
            Field::Hidden,
            json!(!hidden),
            json!(hidden),
        )
        .unwrap()
    };
    hide(true);
    watching(&b, json!({"v":2,"layout":"board","filter":[]}));
    hide(false);
    b.clock.advance(24 * 60 * MINUTE);
    b.store.tick().unwrap();
    b.clock.advance(MINUTE);
    b.store.tick().unwrap();
    assert!(lines(&b, HAPPENED).is_empty());
}

#[test]
fn a_milestone_that_goes_to_the_trash_brings_no_news_to_a_view() {
    let b = Bench::quick();
    let project = b.store.add_project(&owner_ctx(), new_project("P")).unwrap();
    let form = nonlinear_wire::MilestoneForm {
        project,
        name: "First".into(),
        ..Default::default()
    };
    let saved = b.store.save_milestone(&owner_ctx(), None, &form, None);
    let first = saved.unwrap().id;
    let id = b.issue("One");
    set(&b, &id, Field::Project, json!(null), json!(project)).unwrap();
    set(&b, &id, Field::Milestone, json!(null), json!(first)).unwrap();
    watching(
        &b,
        json!({"v":2,"filter":[{"by":"milestone","is":true,"any":[null]}]}),
    );
    trash(&b, TrashKind::Milestone, first);
    b.clock.advance(24 * 60 * MINUTE);
    b.store.tick().unwrap();
    b.clock.advance(MINUTE);
    b.store.tick().unwrap();
    assert!(lines(&b, HAPPENED).is_empty());
}

#[test]
fn restoring_a_label_does_not_continue_a_pending_minute() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    let other = b.issue("Another");
    b.store.add_label(&owner_ctx(), &other, "Red").unwrap();
    let label = row(&b, &other).labels[0];
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    watching(
        &b,
        json!({"v":2,"filter":[{"by":"label","is":true,"any":[label]}]}),
    );
    b.store.add_label(&a.ctx(), &id, "Red").unwrap();
    assert!(one::<bool>(
        &b,
        "SELECT bell_due IS NOT NULL FROM saved_views"
    ));
    trash(&b, TrashKind::Label, label);
    put_back(&b, TrashKind::Label, label);
    b.clock.advance(MINUTE);
    b.store.tick().unwrap();
    assert!(lines(&b, HAPPENED).is_empty());
}

#[test]
fn a_view_line_follows_the_change_on_the_other_issue() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    let first = b.issue("First");
    let other = b.issue("Second");
    set(&b, &other, Field::Touches, json!([]), json!(["src"])).unwrap();
    b.store.claim(&a.ctx(), &first, false, &[]).unwrap();
    b.store.claim(&z.ctx(), &other, false, &[]).unwrap();
    watching(
        &b,
        json!({"v":2,"filter":[{"by":"flag","is":true,"any":["same_files"]},{"by":"who","is":true,"any":[row(&b,&other).claim.unwrap().crew]}]}),
    );
    let edit = common::edits::edit(
        nonlinear_core::What::Issue(first),
        Field::Touches,
        json!([]),
        json!(["src"]),
    );
    let event = b.store.edit(&a.ctx(), &[edit]).unwrap()[0];
    b.clock.advance(MINUTE);
    b.store.tick().unwrap();
    let news = lines(&b, HAPPENED);
    assert_eq!(news[0].issue.as_ref(), Some(&other));
    let back = b.store.undo(&owner_ctx(), event, None).unwrap();
    assert!(lines(&b, HAPPENED).is_empty());
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(lines(&b, HAPPENED)[0].id, news[0].id);
}

#[test]
fn separate_changes_due_together_share_a_line_and_can_go_back_separately() {
    let b = Bench::quick();
    watching(
        &b,
        json!({"v":2,"filter":[{"by":"priority","is":true,"any":[1]}]}),
    );
    let [first, second] = [b.agent("agent-a", "one"), b.agent("agent-b", "two")].map(|agent| {
        let id = b.issue("Work");
        b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
        let edit = common::edits::edit(
            nonlinear_core::What::Issue(id),
            Field::Priority,
            json!(0),
            json!(1),
        );
        b.clock.advance(1);
        b.store.edit(&agent.ctx(), &[edit]).unwrap()[0]
    });
    b.clock.advance(MINUTE);
    b.store.tick().unwrap();
    let news = lines(&b, HAPPENED);
    assert_eq!(news.len(), 1);
    assert_eq!(news[0].count, 2);
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap().len(), 1);
    let back = b.store.undo(&owner_ctx(), second, None).unwrap();
    assert_eq!(lines(&b, HAPPENED)[0].count, 1);
    let page_at = newest_event(&b);
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(lines(&b, HAPPENED)[0].count, 2);
    stays_unread(&b, news[0].id, page_at);
    b.store.undo(&owner_ctx(), first, None).unwrap();
    assert_eq!(lines(&b, HAPPENED)[0].count, 1);
}
