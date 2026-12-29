//! Days of the calendar, as the clock on the owner's wall has them. A day begins at midnight
//! there, and has 23 or 25 hours when that clock is changed.

use jiff::civil::Date;
use jiff::tz::TimeZone;
use jiff::{Span, Timestamp, ToSpan};

use crate::Ms;

/// The day that a moment is on. Nothing if it is further away than any calendar goes.
pub(crate) fn day_of(at: Ms, zone: &TimeZone) -> Option<Date> {
    let at = Timestamp::from_millisecond(at).ok()?;
    Some(at.to_zoned_datetime(zone.clone()).date())
}

/// When a day begins. That isn't always at midnight: some clocks are changed right then.
pub(crate) fn beginning_of(day: Date, zone: &TimeZone) -> Option<Ms> {
    let begins = day.to_zoned_datetime(zone.clone()).ok()?;
    Some(begins.timestamp().as_millisecond())
}

/// All days from one to another, both included.
pub(crate) fn each_day(from: Date, to: Date) -> impl Iterator<Item = Date> {
    from.series(1.day()).take_while(move |day| *day <= to)
}

/// When the first of the last so many days began. Today is one of them. Nothing if no calendar
/// goes back that far.
pub(crate) fn last_days(days: u32, now: Ms, zone: &TimeZone) -> Option<Ms> {
    let back = i64::from(days.max(1)) - 1;
    let back = Span::new().try_days(back).ok()?;
    let first = day_of(now, zone)?.checked_sub(back).ok()?;
    beginning_of(first, zone)
}
