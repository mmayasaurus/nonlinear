//! The window's view of work in progress. None of this is history.

use crate::Ms;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Running {
    // Two runs can give different helpers the same number.
    pub id: String,
    pub again: Option<String>,
    pub kind: RunningKind,
    pub what: String,
    pub model: Option<String>,
    pub since: Ms,
    pub state: RunningState,
    pub by: RunningBy,
    pub under: Option<String>,
    pub port: Option<u16>,
    pub last: Option<String>,
    pub tokens: Option<u64>,
    pub stops: Stops,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RunningKind {
    Helper,
    OwnModel,
    Command,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RunningState {
    Works,
    AsksYou,
    Done,
    Failed,
    Stopped,
}

impl RunningState {
    pub fn live(self) -> bool {
        matches!(self, Self::Works | Self::AsksYou)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Stops {
    Here,
    AskTheAgent,
    No { why: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RunningBy {
    Program,
    Hook { heard: Ms },
    Process,
    Nonlinear,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RunningNow {
    pub since: Ms,
    pub lines: Vec<Running>,
    pub tells: Tells,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Tells {
    HelpersAndCommands,
    HelpersOnly,
    Nothing,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum RunningFor {
    Agent(i64),
    Issue(String),
    /// The commands of a chat that works in a project.
    Chat(i64),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RunningText {
    pub words: String,
    pub cut: bool,
    pub live: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RunningCount {
    pub agent: i64,
    pub helpers: u32,
    pub commands: u32,
    pub live: u32,
}

/// A hook describes work, never how to find a file or stop a program.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum RunsSaid {
    Began(HookTask),
    Named(HookTask),
    Ended(HookTask),
    All(Vec<HookTask>),
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(default, deny_unknown_fields)]
pub struct HookTask {
    pub id: String,
    pub command: bool,
    pub what: Option<String>,
    pub model: Option<String>,
    pub under: Option<String>,
    pub last: Option<String>,
    pub state: Option<RunningState>,
}
