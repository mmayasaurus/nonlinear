use std::time::Duration;

use nonlinear_core::Ms;

use super::{DAY, HOUR, Limits, MINUTE, is_stale};
use crate::gh::Answer;

const NOW: Ms = 100 * DAY;

/// A refusal because too much was asked, with this header.
fn refusal(header: &str) -> Answer {
    let printed = format!("HTTP/2.0 429 Too Many Requests\r\n{header}\r\n\r\n");
    Answer::read(printed.as_bytes()).unwrap()
}

#[test]
fn a_wait_never_outlives_a_clock_that_was_set_back() {
    let mut limits = Limits::default();
    limits.refused(&refusal("Retry-After: 3600"), NOW);
    let until = NOW + 60 * MINUTE;
    assert_eq!(limits.until(NOW), Some(until));
    // A little back makes it a little longer, and it holds.
    assert_eq!(limits.until(NOW - MINUTE), Some(until));
    // The clock was wrong by days. Nobody would ask GitHub for as long as that.
    assert_eq!(limits.until(NOW - 3 * DAY), None);
    assert_eq!(limits.until(NOW), None, "it is forgotten");
    // The same for a counter that is used up.
    let used_up = "Date: Sun, 27 Dec 2026 01:00:00 GMT\r\nX-RateLimit-Remaining: 0\r\n\
                   X-RateLimit-Resource: core\r\nX-RateLimit-Reset: 1798333800";
    limits.note(&refusal(used_up), NOW);
    assert_eq!(limits.until(NOW), Some(NOW + 10 * MINUTE + 1000));
    assert_eq!(limits.until(NOW - 3 * DAY), None);
}

/// Its times go by when it was asked for. If the Mac slept since then, that is hours too early.
#[test]
fn an_answer_is_worth_something_only_right_after_it_was_asked_for() {
    let second = Duration::from_secs(1);
    let is_stale = |passed: Ms, worked: Duration| is_stale(passed, worked, 30 * second);
    assert!(!is_stale(1_000, second));
    assert!(!is_stale(29_000, 28 * second));
    // The Mac slept, also if that was short.
    assert!(is_stale(8 * HOUR, second));
    assert!(is_stale(6_000, second));
    // Nobody waits longer, whatever took so long.
    assert!(is_stale(31_000, 31 * second));
    // A clock that was set back is another matter.
    assert!(!is_stale(-HOUR, second));
}

#[test]
fn no_answer_can_ask_for_more_than_a_day() {
    for seconds in ["86401", "10000000", "9223372036854775807"] {
        let mut limits = Limits::default();
        limits.refused(&refusal(&format!("Retry-After: {seconds}")), NOW);
        assert_eq!(limits.until(NOW), Some(NOW + DAY), "{seconds}");
        assert_eq!(limits.until(NOW + DAY), None);
    }
}
