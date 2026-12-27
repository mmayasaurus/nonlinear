use nonlinear_core::Ms;

use super::{DAY, Limits, MINUTE};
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

#[test]
fn no_answer_can_ask_for_more_than_a_day() {
    for seconds in ["86401", "10000000", "9223372036854775807"] {
        let mut limits = Limits::default();
        limits.refused(&refusal(&format!("Retry-After: {seconds}")), NOW);
        assert_eq!(limits.until(NOW), Some(NOW + DAY), "{seconds}");
        assert_eq!(limits.until(NOW + DAY), None);
    }
}
