//! Every call has to be in the list, or nobody could take back what it did and nobody
//! would hear why. And whether something was taken back always has an answer.
#![allow(clippy::unwrap_used)]

use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use rusqlite::Connection;

use super::{
    CALLS, CAME_ALONG, UNDONE, UNKNOWN, Verdict, Way, held_after, undone_by, why_not_in_history,
};

#[test]
fn no_call_is_there_twice_and_each_refusal_says_something() {
    let mut names: Vec<&str> = CALLS.iter().map(|(name, _)| *name).collect();
    names.sort_unstable();
    let all = names.len();
    names.dedup();
    assert_eq!(names.len(), all);
    for (name, can) in CALLS {
        let says = can.err().unwrap_or("nothing.");
        assert!(says.ends_with('.') && says != UNKNOWN, "{name}: {says}");
    }
}

/// A line that only came along with another one says where the history has a way, and not "take
/// that one back" if that one has no Undo there either.
#[test]
fn what_came_along_leads_where_the_history_has_a_way() {
    let place = "Use the newest entry for this merge.";
    let says = |not_offered, refused: Option<&'static str>, event| {
        let verdict = Verdict {
            ways: vec![(1, Way::Joined), (2, Way::None)],
            issues: 1,
            undone_by: None,
            of_the_crew: false,
            check_in_trash: None,
            not_offered,
            refused: refused.map(super::Refusal::Other),
        };
        (
            why_not_in_history(Some(&verdict), event).map(|(why, _)| why.to_owned()),
            verdict.why_not(event).map(str::to_owned),
        )
    };
    let some = |words: &str| Some(words.to_owned());
    assert_eq!(says(None, None, 1), (None, None));
    assert_eq!(says(None, None, 2), (some(CAME_ALONG), some(CAME_ALONG)));
    assert_eq!(says(Some(place), None, 1), (some(place), None));
    // Whoever asks for it directly still hears that it only came along.
    assert_eq!(says(Some(place), None, 2), (some(place), some(CAME_ALONG)));
    // Nothing leads anywhere once it was taken back.
    assert_eq!(
        says(Some(place), Some(UNDONE), 2),
        (some(UNDONE), some(UNDONE))
    );
}

/// Only a damaged database says that a step takes back itself, or a later one. Whoever opens the
/// history gets an answer all the same, and doesn't wait for ever.
#[test]
fn a_step_that_takes_back_itself_ends_no_look_at_the_history() {
    let (says, said) = mpsc::channel();
    // Of its own, because one that goes round for ever can't be stopped.
    thread::spawn(move || {
        let conn = Connection::open_in_memory().unwrap();
        // Step 3 was taken back, and that again. The next one takes back itself, and the last
        // two take back each other.
        conn.execute_batch(
            "CREATE TABLE events(step INTEGER, undoes INTEGER, actor TEXT DEFAULT 'owner');
             INSERT INTO events(step, undoes) VALUES (3, NULL), (5, 3), (7, 5), (9, 9), (11, 13), (13, 11);",
        )
        .unwrap();
        for step in [3, 5, 7, 9, 11, 13] {
            says.send((step, undone_by(&conn, step).unwrap().1.is_some()))
                .unwrap();
        }
    });
    let mut all = Vec::new();
    while let Ok(one) = said.recv_timeout(Duration::from_secs(10)) {
        all.push(one);
    }
    assert_eq!(
        all,
        [
            (3, false),
            (5, true),
            (7, false),
            (9, false),
            (11, true),
            (13, false)
        ]
    );
}

/// Two decisions were made in steps 1 and 2, taken back, and done again. Then the second one was
/// taken back by its own line. Whether it holds is said by the last step about it, and not by
/// what came of the step that somebody happens to look at.
#[test]
fn the_last_step_about_a_decision_says_whether_it_holds() {
    let conn = history(&[
        (1, None),
        (2, None),
        (3, Some(2)),
        (4, Some(1)),
        (5, Some(4)),
        (6, Some(3)),
        (7, Some(2)),
    ]);
    let held = |step, at| held_after(&conn, step, at).unwrap();
    for (at, first, second) in [
        (1, true, false),
        (2, true, true),
        (3, true, false),
        (4, false, false),
        (5, true, false),
        (6, true, true),
        (7, true, false),
    ] {
        for step in [1, 4, 5] {
            assert_eq!(held(step, at), first, "step {step} after {at}");
        }
        for step in [2, 3, 6, 7] {
            assert_eq!(held(step, at), second, "step {step} after {at}");
        }
    }
    // Nobody has taken back step 6 itself.
    assert!(undone_by(&conn, 6).unwrap().1.is_none());
}

/// As with `undone_by`, there is an answer whatever a damaged database says.
#[test]
fn a_decision_that_takes_back_itself_ends_no_look_at_it() {
    let (says, said) = mpsc::channel();
    thread::spawn(move || {
        let conn = history(&[(3, Some(3)), (5, Some(7)), (7, Some(5)), (9, Some(4))]);
        for step in [3, 5, 7, 9, 11] {
            says.send(held_after(&conn, step, 20).unwrap()).unwrap();
        }
    });
    let answers = (0..5).map(|_| said.recv_timeout(Duration::from_secs(10)));
    assert_eq!(answers.filter(Result::is_ok).count(), 5);
}

/// A history of steps with one event each, and which step each of them takes back.
fn history(steps: &[(i64, Option<i64>)]) -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch("CREATE TABLE events(id INTEGER PRIMARY KEY, step INTEGER, undoes INTEGER, actor TEXT DEFAULT 'owner')")
        .unwrap();
    for (step, undoes) in steps {
        let sql = "INSERT INTO events(id, step, undoes) VALUES (?1, ?1, ?2)";
        conn.execute(sql, (step, undoes)).unwrap();
    }
    conn
}
