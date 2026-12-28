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

/// However odd what GitHub says is, and whatever the clocks say.
#[test]
fn no_time_goes_over_the_end() {
    let used_up = |date: &str| {
        let largest = i64::MAX;
        refusal(&format!(
            "Date: {date}\r\nX-RateLimit-Remaining: 0\r\nX-RateLimit-Resource: core\r\n\
             X-RateLimit-Reset: {largest}"
        ))
    };
    let mut limits = Limits::default();
    limits.note(&used_up("Thu, 01 Jan 1970 00:00:00 GMT"), NOW);
    assert_eq!(limits.until(NOW), Some(NOW + DAY));
    // Nobody waits for a time that can't be told, but nothing breaks either.
    let end = Ms::MAX - 5;
    let mut limits = Limits::default();
    limits.note(&used_up("Sun, 27 Dec 2026 01:00:00 GMT"), end);
    limits.refused(&refusal("Retry-After: 3600"), end);
    assert_eq!(limits.until(end), Some(Ms::MAX));
    let mut limits = Limits::default();
    limits.refused(&refusal("X-Nothing: 1"), end);
    assert_eq!(limits.until(end), Some(Ms::MAX));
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

#[tokio::test]
async fn an_unchanged_answer_still_gives_the_time_on_github() {
    use crate::door::{App, Settings};
    use nonlinear_core::testing::Bench;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::sync::Arc;

    let b = Bench::quick();
    let program = b.dir.path().join("answer");
    fs::write(&program, "#!/bin/sh\nprintf 'HTTP/2.0 304 Not Modified\\r\\nDate: Sun, 27 Dec 2026 01:00:00 GMT\\r\\n\\r\\n'\nexit 1\n").unwrap();
    fs::set_permissions(&program, fs::Permissions::from_mode(0o700)).unwrap();
    let github = super::GitHub::new(
        super::Asking {
            gh: vec![program],
            ..Default::default()
        },
        None,
    );
    let app = App::new(Arc::new(b.store), 0, Settings::default()).unwrap();
    let mut answer = super::Pulls::default();
    let changed = github
        .read(
            &app,
            "repos/somebody/something/pulls?state=all&sort=updated&direction=desc&per_page=50"
                .into(),
            Some("\"one\"".into()),
            None,
            &mut answer,
        )
        .await;
    assert!(matches!(changed, Ok(false)));
    assert_eq!(answer.answered_at, Some(1_798_333_200_000));
    assert_eq!(answer.ahead.len(), 1);
}
