//! What only the inside of `cut_off.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use jiff::Timestamp;
use jiff::tz::TimeZone;

use super::{Here, again, look_for};
use crate::Ms;

#[test]
fn how_often_it_was_is_said_in_words() {
    assert_eq!(again(1), "");
    for (times, words) in [
        (2, "the second time"),
        (3, "the third time"),
        (4, "the fourth time"),
        (5, "the 5th time"),
        (11, "the 11th time"),
        (21, "the 21st time"),
        (22, "the 22nd time"),
        (33, "the 33rd time"),
        (112, "the 112th time"),
    ] {
        let said = again(times);
        assert!(said.contains(words), "{said}");
    }
}

fn at(time: &str) -> Ms {
    time.parse::<Timestamp>().unwrap().as_millisecond()
}

fn here(now: &str, zone: &str) -> Here {
    Here {
        now: at(now),
        zone: TimeZone::get(zone).unwrap(),
    }
}

/// The oldest one that is still open may be the only one at which something was lost.
#[test]
fn the_newest_three_times_are_named_and_the_first_one_always() {
    let here = here("2026-12-28T12:00:00Z", "UTC");
    let times = [
        "2026-12-27T08:10:00Z",
        "2026-12-26T21:30:00Z",
        "2026-12-26T09:00:00Z",
        "2026-12-25T13:05:00Z",
        "2026-12-24T10:12:00Z",
        "2026-12-23T07:00:00Z",
    ];
    let times = times.map(at);
    let then = "Look for what was done last before each of them.";
    for (how_many, words) in [
        (1, "on 27 December at 08:10"),
        (2, "on 27 December at 08:10 and on 26 December at 21:30"),
        (
            3,
            "on 27 December at 08:10, on 26 December at 21:30 and on 26 December at 09:00",
        ),
        (
            4,
            "on 27 December at 08:10, on 26 December at 21:30 and on 26 December at 09:00, and \
             once before that, on 25 December at 13:05",
        ),
        (
            6,
            "on 27 December at 08:10, on 26 December at 21:30 and on 26 December at 09:00, and 3 \
             times before that, first on 23 December at 07:00",
        ),
    ] {
        let said = look_for(&times[..how_many], &here);
        assert_eq!(said, format!("It also happened {words}. {then}"));
    }
    assert_eq!(
        look_for(&[], &here),
        "Look whether what was done last before that is there."
    );
}

/// People go by the clock on their wall, and by the dates that the Finder shows.
#[test]
fn a_time_is_said_as_it_was_here_and_with_its_year_if_that_is_another() {
    let time = at("2026-12-31T23:30:00Z");
    for (now, zone, words) in [
        ("2026-12-31T23:59:00Z", "UTC", "on 31 December at 23:30"),
        (
            "2027-01-02T12:00:00Z",
            "UTC",
            "on 31 December 2026 at 23:30",
        ),
        (
            "2027-01-02T12:00:00Z",
            "Asia/Tokyo",
            "on 1 January at 08:30",
        ),
        (
            "2026-12-31T23:59:00Z",
            "America/New_York",
            "on 31 December at 18:30",
        ),
    ] {
        assert_eq!(here(now, zone).on(time), words, "{now}, {zone}");
    }
    let here = here("2026-12-31T23:59:00Z", "UTC");
    assert_eq!(here.on(Ms::MAX), "at an unknown time");
}

/// The day is that of whoever reads it, not the one in UTC.
#[test]
fn a_time_from_today_is_said_as_one() {
    let here = here("2026-12-26T23:30:00Z", "Europe/Vienna");
    for (time, words) in [
        ("2026-12-26T23:05:00Z", "today at 00:05"),
        ("2026-12-26T22:59:00Z", "26 December at 23:59"),
        ("2025-12-27T09:00:00Z", "27 December 2025 at 10:00"),
        // From a clock that was wrong.
        ("2026-12-28T09:00:00Z", "28 December at 10:00"),
    ] {
        assert_eq!(here.from(at(time)), words, "{time}");
    }
    assert_eq!(here.from(Ms::MAX), "an unknown time");
}
