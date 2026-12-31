//! Times as a person reads them, in this Mac's time zone.

use crate::Ms;
use jiff::civil::Date;
use jiff::tz::TimeZone;
use jiff::{Timestamp, ZonedDateTime};

/// Says when something was, as seen from one moment in one zone.
pub struct Times {
    pub(crate) now: Ms,
    today: Option<Date>,
    zone: TimeZone,
}

impl Times {
    pub fn here() -> Times {
        Times::new(Timestamp::now().as_millisecond(), TimeZone::system())
    }

    pub fn new(now: Ms, zone: TimeZone) -> Times {
        Times {
            now,
            today: zoned(now, &zone).map(|now| now.date()),
            zone,
        }
    }

    /// Such as `3:40 PM`, with the day in front if that isn't today, and the year
    /// after the day if that isn't this one.
    pub fn at(&self, ms: Ms) -> String {
        let Some(at) = zoned(ms, &self.zone) else {
            return "at an unknown time".into();
        };
        let form = match self.today {
            Some(today) if today == at.date() => "%-I:%M %p",
            Some(today) if today.year() == at.year() => "%b %-d, %-I:%M %p",
            _ => "%b %-d, %Y, %-I:%M %p",
        };
        at.strftime(form).to_string()
    }
}

/// Nothing if it is further away than any calendar goes.
fn zoned(ms: Ms, zone: &TimeZone) -> Option<ZonedDateTime> {
    let at = Timestamp::from_millisecond(ms).ok()?;
    Some(at.to_zoned_datetime(zone.clone()))
}

#[cfg(test)]
#[path = "time_tests.rs"]
mod time_tests;
