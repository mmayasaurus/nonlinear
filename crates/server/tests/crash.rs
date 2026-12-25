//! What a crash writes down. On its own, because it is set for a whole program.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::panic::catch_unwind;
use std::sync::{Arc, Mutex};

use nonlinear_server::{Log, quiet_crashes};

#[test]
fn a_crash_says_where_it_was_and_never_what_it_was_about() {
    let lines = Arc::new(Mutex::new(Vec::<String>::new()));
    let kept = Arc::clone(&lines);
    quiet_crashes(Log::new(move |line| {
        kept.lock().unwrap().push(line.to_owned());
    }));
    // As the language itself does when a text is cut in the wrong place.
    let crashed = catch_unwind(|| "é, a secret title"[1..].len());
    assert!(crashed.is_err());
    let lines = lines.lock().unwrap().clone();
    assert_eq!(lines.len(), 1);
    assert!(lines[0].contains(" crash in "), "{lines:?}");
    assert!(!lines[0].contains("secret"), "{lines:?}");
    assert!(!lines[0].contains('/'), "{lines:?}");
}
