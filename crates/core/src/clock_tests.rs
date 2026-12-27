//! How long ago something was, in words. Reaching every one of these through a
//! refusal would take days of ticks.

use super::{GAP, ago, how_long};

const MINUTE: i64 = 60_000;
const HOUR: i64 = 60 * MINUTE;
const DAY: i64 = 24 * HOUR;

#[test]
fn how_long_ago_is_said_in_the_largest_unit_that_fits() {
    let unknown = "at an unknown time (the clock was changed)";
    for (ms, says) in [
        (0, "less than a minute ago"),
        (MINUTE - 1, "less than a minute ago"),
        (MINUTE, "1 minute ago"),
        (2 * MINUTE, "2 minutes ago"),
        (HOUR - 1, "59 minutes ago"),
        (HOUR, "1 hour ago"),
        (2 * HOUR - 1, "1 hour ago"),
        (2 * HOUR, "2 hours ago"),
        (DAY - 1, "23 hours ago"),
        (DAY, "1 day ago"),
        (2 * DAY - 1, "1 day ago"),
        (40 * DAY, "40 days ago"),
        // Still to come: a small correction of the clock, and a big one.
        (-1, "less than a minute ago"),
        (-GAP, "less than a minute ago"),
        (-GAP - 1, unknown),
        (-40 * DAY, unknown),
    ] {
        assert_eq!(ago(ms, GAP), says, "{ms}");
    }
}

#[test]
fn how_long_something_takes_is_never_said_too_short() {
    for (ms, says) in [
        (-1, "1 minute"),
        (0, "1 minute"),
        (1, "1 minute"),
        (MINUTE, "1 minute"),
        (MINUTE + 1, "2 minutes"),
        (30 * MINUTE, "30 minutes"),
        (HOUR - MINUTE + 1, "1 hour"),
        (HOUR, "1 hour"),
        (HOUR + 1, "61 minutes"),
        (2 * HOUR, "2 hours"),
    ] {
        assert_eq!(how_long(ms), says, "{ms}");
    }
}
