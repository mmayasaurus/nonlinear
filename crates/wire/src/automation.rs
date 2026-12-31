//! A team's automations, in the order in which they listen.
use crate::{Field, Ms};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum When {
    Clock(Schedule),
    Filed,
    EntersTriage,
    Becomes(i64),
    Changed(Field),
    GotStuck,
    SentBack,
    PartsEnded,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Effect {
    Set { field: Field, to: Value },
    Comment(String),
    ToTeam(String),
    Tell(String),
    Trash,
    Wake,
    Accept(String),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RuleBy {
    Type,
    Label,
    Area,
    Project,
    Priority,
    FiledBy,
    Own(i64),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RuleCondition {
    pub by: RuleBy,
    pub is: bool,
    pub any: Vec<Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Automation {
    pub id: i64,
    pub team: String,
    pub name: String,
    pub when: When,
    pub only_if: Vec<RuleCondition>,
    pub then: Vec<Effect>,
    pub on: bool,
    pub minute: Option<u32>,
    pub hour: Option<u32>,
    pub next_at: Option<Ms>,
    pub why: Option<String>,
    pub stopped_at: Option<Ms>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SavedAutomation {
    pub id: i64,
    pub events: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AutomationRun {
    pub event: i64,
    pub automation: i64,
    pub at: Ms,
    pub today: bool,
    pub issue: Option<String>,
    pub title: Option<String>,
    pub changes: Vec<String>,
    pub undone: bool,
    pub can_undo: bool,
    pub failed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AutomationTrial {
    pub next: Vec<Ms>,
    pub next_owner: Option<String>,
    pub looked_at: u32,
    pub not_known: u32,
    pub changed: Vec<(String, String)>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Schedule {
    pub template: i64,
    pub every: Frequency,
    pub at: String,
    #[serde(default)]
    pub first_on: Option<String>,
    #[serde(default)]
    pub due_after_days: Option<u16>,
    /// With no rotation the template chooses the owner.
    #[serde(default)]
    pub turns: Vec<String>,
    #[serde(default)]
    pub wait: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Frequency {
    Day,
    Week(Vec<i8>),
    MonthDay(i8),
}
