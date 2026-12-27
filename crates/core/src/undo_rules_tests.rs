//! Every call has to be in the list, or nobody could take back what it did and nobody
//! would hear why. And whether something was taken back always has an answer.
#![allow(clippy::unwrap_used)]

use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use rusqlite::Connection;

use super::{CALLS, UNKNOWN, is_undone};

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
            "CREATE TABLE events(step INTEGER, undoes INTEGER);
             INSERT INTO events VALUES (3, NULL), (5, 3), (7, 5), (9, 9), (11, 13), (13, 11);",
        )
        .unwrap();
        for step in [3, 5, 7, 9, 11, 13] {
            says.send((step, is_undone(&conn, step).unwrap())).unwrap();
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
