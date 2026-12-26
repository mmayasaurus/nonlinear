//! Time, and how long things may stay quiet.

use std::time::{SystemTime, UNIX_EPOCH};

use crate::Ms;

pub trait Clock: Send + Sync {
    fn now(&self) -> Ms;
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
    let minutes = ms.max(0) / 60_000;
    let (count, unit) = match minutes {
        0 => return "less than a minute ago".into(),
        1..60 => (minutes, "minute"),
        60..1440 => (minutes / 60, "hour"),
        _ => (minutes / 1440, "day"),
    };
    let s = if count == 1 { "" } else { "s" };
    format!("{count} {unit}{s} ago")
}

/// How long a claim lasts with no sign of life, when the agent has hooks, a
/// watched worktree or a wrapper.
pub const QUIET: Ms = 30 * 60_000;
/// The same, for an agent with none of those.
pub const QUIET_UNSEEN: Ms = 120 * 60_000;
/// Longer than this between ticks means the computer slept.
pub const GAP: Ms = 2 * 60_000;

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
