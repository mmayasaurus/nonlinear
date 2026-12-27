//! What the screens of the window read, beside the rows.

use serde::{Deserialize, Serialize};

use crate::Ms;

/// How long agents have worked on an issue.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Spent {
    /// The lengths of all claims to work on it, in milliseconds. Checks aren't counted, and
    /// neither is the time in which the Mac slept.
    pub ms: Ms,
    /// Somebody works on it now, so this grows with the clock. No event tells that.
    pub counting: bool,
}

/// Whose lines of the history are wanted.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum HistoryBy {
    /// Also what Nonlinear did by itself.
    #[default]
    Everyone,
    /// What crew members did, also those who are retired by now.
    Agents,
    /// What the owner did.
    Owner,
}
