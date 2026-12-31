//! Issue templates. The issue keeps its own copy of every field.
use serde::{Deserialize, Serialize};

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum DefaultFor {
    #[default]
    Nobody,
    Owner,
    Agents,
    Both,
}

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct IssueShape {
    pub title: String,
    pub description: String,
    pub kind: Option<String>,
    pub priority: u8,
    pub labels: Vec<String>,
    pub project: Option<i64>,
    pub done_means: Vec<String>,
    pub owner: Option<String>,
    pub default_for: DefaultFor,
}

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct IssueTemplate {
    /// Zero for a new template.
    pub id: i64,
    /// The team prefix, or all teams.
    pub team: Option<String>,
    pub name: String,
    pub shape: IssueShape,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SavedTemplate {
    pub id: i64,
    pub events: Vec<i64>,
}
