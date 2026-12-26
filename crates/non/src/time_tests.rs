use jiff::tz::TimeZone;

use super::Times;

/// 2026-12-25, 12:30 in New York.
const NOW: i64 = 1_798_219_800_000;
const MINUTE: i64 = 60_000;
const DAY: i64 = 24 * 60 * MINUTE;

fn times(zone: &str) -> Times {
    Times::new(NOW, TimeZone::get(zone).unwrap())
}

#[test]
fn a_time_is_as_short_as_it_can_be_without_being_unclear() {
    let times = times("America/New_York");
    assert_eq!(times.at(NOW), "12:30 PM");
    assert_eq!(times.at(NOW - 3 * 60 * MINUTE - 25 * MINUTE), "9:05 AM");
    // Midnight, and the minute before it.
    let midnight = NOW - 12 * 60 * MINUTE - 30 * MINUTE;
    assert_eq!(times.at(midnight), "12:00 AM");
    assert_eq!(times.at(midnight - 1), "Dec 24, 11:59 PM");
    assert_eq!(times.at(NOW + DAY), "Dec 26, 12:30 PM");
    // Seven days on it is another year.
    assert_eq!(times.at(NOW + 7 * DAY), "Jan 1, 2027, 12:30 PM");
    assert_eq!(times.at(NOW - 365 * DAY), "Dec 25, 2025, 12:30 PM");
}

#[test]
fn the_zone_decides_which_day_it_is() {
    // The same moments in Tokyo, where it is the 26th already.
    let times = times("Asia/Tokyo");
    assert_eq!(times.at(NOW), "2:30 AM");
    assert_eq!(times.at(NOW - 3 * 60 * MINUTE), "Dec 25, 11:30 PM");
    // In summer New York is an hour ahead of itself.
    let times = self::times("America/New_York");
    assert_eq!(times.at(NOW - 175 * DAY), "Jul 3, 1:30 PM");
}

#[test]
fn a_time_that_no_clock_shows_is_no_crash() {
    let times = times("UTC");
    assert_eq!(times.at(i64::MAX), "at an unknown time");
    assert_eq!(times.at(i64::MIN), "at an unknown time");
    assert_eq!(
        Times::new(i64::MAX, TimeZone::UTC).at(0),
        "Jan 1, 1970, 12:00 AM"
    );
}
