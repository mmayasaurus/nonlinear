//! What a question says of two checks with the same name.

use jiff::tz::{TimeZone, offset};

use super::both_checks;

const HOUR: i64 = 60 * 60 * 1000;
/// 27 December 2026 at 12:00 in UTC.
const NOON: i64 = 1_798_372_800_000;

#[test]
fn two_checks_with_one_name_are_told_apart_by_their_day() {
    let said = |now, back| both_checks([now, back], &TimeZone::UTC);
    assert_eq!(
        said(Some(NOON + 48 * HOUR), Some(NOON)),
        "The check there now is from 29 December 2026. The one that would come back is from \
         27 December 2026."
    );
    // On one day the time says it, and in one minute the second.
    assert_eq!(
        said(Some(NOON + HOUR), Some(NOON)),
        "The check there now is from 27 December 2026 at 13:00. The one that would come back is \
         from 27 December 2026 at 12:00."
    );
    assert_eq!(
        said(Some(NOON + 5000), Some(NOON)),
        "The check there now is from 27 December 2026 at 12:00:05. The one that would come back \
         is from 27 December 2026 at 12:00:00."
    );
    // An event from before the time was kept.
    assert_eq!(
        said(Some(NOON), None),
        "The check there now is from 27 December 2026. The one that would come back has no known \
         date."
    );
}

#[test]
fn the_day_of_a_check_is_the_one_on_the_owners_clock() {
    let zone = TimeZone::fixed(offset(13));
    assert_eq!(
        both_checks([Some(NOON), Some(NOON - 24 * HOUR)], &zone),
        "The check there now is from 28 December 2026. The one that would come back is from \
         27 December 2026."
    );
}
