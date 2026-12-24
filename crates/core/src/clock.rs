//! Time, and how long things may stay quiet.

use std::time::{SystemTime, UNIX_EPOCH};

/// UTC milliseconds.
pub type Ms = i64;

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

/// How long ago something was, as a message says it. A time that is still to
/// come, because the clock went back, counts as just now.
pub(crate) fn ago(ms: Ms) -> String {
    match ms.max(0) / 60_000 {
        0 => "less than a minute ago".into(),
        1 => "1 minute ago".into(),
        minutes => format!("{minutes} minutes ago"),
    }
}

/// How long a claim lasts with no sign of life, when the agent has hooks, a
/// watched worktree or a wrapper.
pub const QUIET: Ms = 30 * 60_000;
/// The same, for an agent with none of those.
pub const QUIET_UNSEEN: Ms = 120 * 60_000;
/// Longer than this between ticks means the computer slept.
pub const GAP: Ms = 2 * 60_000;

#[derive(Debug, Clone, Copy)]
pub struct Limits {
    pub quiet: Ms,
    pub unseen: Ms,
    pub gap: Ms,
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            quiet: QUIET,
            unseen: QUIET_UNSEEN,
            gap: GAP,
        }
    }
}
