//! Team calendars and the workspace roadmap.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CycleSettings {
    pub weeks: u32,
    /// Sunday is zero.
    pub weekday: u8,
    pub ahead: u32,
    pub carry: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CycleState {
    Running,
    Next,
    Over,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CycleProgress {
    NotBegun,
    Begun,
    Done,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CycleDay {
    /// Only the changes since yesterday. None means the issue left the graph.
    pub changes: Vec<(String, Option<CycleProgress>)>,
    pub day: String,
    pub all: u32,
    pub begun: u32,
    pub done: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Cycle {
    pub id: i64,
    pub team: String,
    pub number: i64,
    pub starts_on: String,
    pub ends_on: String,
    pub state: CycleState,
    pub total: u32,
    pub completed: u32,
    pub emptied: u32,
    pub carried: u32,
    pub canceled_count: u32,
    pub moved_to: Option<i64>,
    pub moves: Vec<(String, u32)>,
    pub days: Vec<CycleDay>,
    pub at_start: Vec<String>,
    pub later: Vec<String>,
    pub done: Vec<String>,
    pub canceled: Vec<String>,
    pub moved: Vec<String>,
    pub left: Vec<String>,
    /// Those of `done` that are open again, and when each was opened last.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub reopened: Vec<(String, crate::Ms)>,
}

/// The cycles of a team in the order of their numbers, 100 in one answer.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CyclesPage {
    pub cycles: Vec<Cycle>,
    /// How many cycles there are in all.
    pub total: u32,
    /// How many of them come before these. They begin with `after` at 0.
    pub before: u32,
    /// There are more after these. Ask for them with this as `after`.
    pub next: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Initiative {
    pub id: i64,
    pub name: String,
    pub goal: String,
    pub parent: Option<i64>,
    pub projects: Vec<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RoadmapProject {
    pub id: i64,
    pub name: String,
    pub starts_on: Option<String>,
    pub due_on: Option<String>,
    pub outside: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Roadmap {
    pub initiatives: Vec<Initiative>,
    pub projects: Vec<RoadmapProject>,
    /// Project number, total, begun and done.
    pub counts: Vec<(i64, u32, u32, u32)>,
    /// Each project with its milestones, its last update and what it waits for. Only the owner gets these.
    pub planned: Vec<crate::PlannedProject>,
}
