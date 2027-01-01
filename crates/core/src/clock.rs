//! Time, and how long things may stay quiet.

use std::sync::LazyLock;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use rustix::time::{ClockId, clock_gettime};

use crate::Ms;

pub trait Clock: Send + Sync {
    fn now(&self) -> Ms;

    /// Two clocks that nobody can set. On the Mac only the second counts sleep.
    fn elapsed(&self) -> (Ms, Ms) {
        static START: LazyLock<Instant> = LazyLock::new(Instant::now);
        let awake = Ms::try_from(START.elapsed().as_millis()).unwrap_or(Ms::MAX);
        let all = clock_gettime(ClockId::Monotonic);
        (awake, all.tv_sec * 1000 + all.tv_nsec / 1_000_000)
    }
}

/// The computer's own clock.
pub struct SystemClock;

impl Clock for SystemClock {
    fn now(&self) -> Ms {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |since| {
                Ms::try_from(since.as_millis()).unwrap_or(Ms::MAX)
            })
    }
}

/// How long ago something was, as a message says it, after words such as
/// "claimed" or "last heard from". Less than nothing means that the clock went
/// back: by up to `gap` that was a small correction, and by more than that
/// nobody can tell how long ago it was.
pub(crate) fn ago(ms: Ms, gap: Ms) -> String {
    if ms < -gap {
        return "at an unknown time (the clock was changed)".into();
    }
    format!("{} ago", span(ms.max(0).unsigned_abs()))
}

/// A length of time in the largest unit that fits.
pub(crate) fn span(ms: u64) -> String {
    let minutes = ms / 60_000;
    match minutes {
        0 => "less than a minute".into(),
        1..60 => counted(minutes, "minute"),
        60..1440 => counted(minutes / 60, "hour"),
        _ => counted(minutes / 1440, "day"),
    }
}

/// How long something still takes, or may take. Rather a little too long than too short.
pub(crate) fn how_long(ms: Ms) -> String {
    let minutes = ms.max(1).unsigned_abs().div_ceil(60_000);
    match minutes % 60 {
        0 => counted(minutes / 60, "hour"),
        _ => counted(minutes, "minute"),
    }
}

fn counted(count: u64, unit: &str) -> String {
    let s = if count == 1 { "" } else { "s" };
    format!("{count} {unit}{s}")
}

/// How long a claim lasts with no sign of life, when the agent has hooks or a
/// wrapper. And how long it lasts at least after a file has changed where it works
/// and all of that is seen.
pub const QUIET: Ms = 30 * 60_000;
/// How long it lasts after a command of an agent with neither of those.
pub const QUIET_UNSEEN: Ms = 120 * 60_000;
/// Longer than this between ticks means the computer slept.
pub const GAP: Ms = 2 * 60_000;

/// How far a recent timestamp can be ahead after a small correction.
pub(crate) const SMALL_CORRECTION: Ms = 5_000;

const KEEP_FREE: u64 = 100_000_000;

#[derive(Debug, Clone, Copy)]
pub struct Limits {
    pub quiet: Ms,
    pub unseen: Ms,
    pub gap: Ms,
    /// How much of a disk always stays free for other programs, in bytes. Only what needs
    /// much of it and can wait asks for this.
    pub keep_free: u64,
}

impl Limits {
    /// How long a session may stay quiet, if its agent is heard from wherever it is at
    /// work, or if only its commands show it.
    pub(crate) fn of(self, seen: bool) -> Ms {
        if seen { self.quiet } else { self.unseen }
    }
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            quiet: QUIET,
            unseen: QUIET_UNSEEN,
            gap: GAP,
            keep_free: KEEP_FREE,
        }
    }
}

#[cfg(test)]
#[path = "clock_tests.rs"]
mod clock_tests;
