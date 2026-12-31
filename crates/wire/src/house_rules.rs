//! What agents have to follow, in the owner's own words. "Automations" are something else:
//! those are what Nonlinear does by itself.
use serde::{Deserialize, Serialize};

use crate::Ms;

/// Whom a rule is for, from the widest to the nearest.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RuleFor {
    Everybody,
    /// A kind of agent, by the family that the crew's settings say, such as "Claude".
    Family(String),
    /// A model, by the name that the agent's own program says.
    Model(String),
    /// Whoever belongs to this team, and work in it. By its number.
    Team(i64),
    /// Work in this project.
    Project(i64),
    /// One agent.
    Crew(i64),
}

/// One rule of the owner's.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct HouseRule {
    /// Zero for a new one.
    pub id: i64,
    /// The owner's words. Nonlinear never changes them.
    pub words: String,
    /// At least one. It counts for whoever any of these is about, and is told once.
    pub is_for: Vec<RuleFor>,
    pub on: bool,
}

/// What `WindowOp::HouseRules` answers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HouseRules {
    /// The oldest first, without those in the trash.
    pub rules: Vec<HouseRule>,
    /// The models that agents have worked with, for choosing whom a rule is for.
    pub models: Vec<String>,
}

/// A rule as it was at one time.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HouseRuleVersion {
    pub version: i64,
    pub rule: HouseRule,
    pub at: Ms,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SavedHouseRule {
    pub id: i64,
    pub events: Vec<i64>,
    /// What something in the words looks like, such as a password. Nothing was saved then: ask
    /// the owner, and send it again with `not_a_key`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub looks_like: Option<String>,
}

/// A rule that counts for somebody, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RuleTold {
    pub id: i64,
    pub words: String,
    /// The nearest of those that it is for.
    pub because: RuleFor,
    /// Whom that is, in words, such as `every agent`.
    pub whom: String,
}

/// The rules that count for one agent, from the widest to the nearest.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RulesTold {
    pub rules: Vec<RuleTold>,
    /// All of it, word for word as an agent reads it. Empty without a rule.
    pub text: String,
    /// How many of them are too long to be sent when the agent starts. It hears that they are
    /// there, and reads them with `non rules`.
    pub not_at_start: u32,
    /// The model that this goes by, if no program at work has said one: the one of the agent's
    /// last conversation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub last_model: Option<String>,
}
