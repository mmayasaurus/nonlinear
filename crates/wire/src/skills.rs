//! The owner's choice for a guide in the library.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum WhenGiven {
    Always,
    WhenItFits,
    OnlyWhenISaySo,
    ProgramsOwnCopy,
}
