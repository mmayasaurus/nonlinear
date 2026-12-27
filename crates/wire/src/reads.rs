//! What the screens of the window read, beside the rows.

use serde::{Deserialize, Serialize};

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
