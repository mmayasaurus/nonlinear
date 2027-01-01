//! A model number in the Chats picker lasts only until the server stops.
//! Keep the connection and the chosen name instead.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Reviewer {
    Agent(i64),
    Account(crate::WhichAccount),
    Model {
        place: crate::ChatPlace,
        name: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewRule {
    pub project: Option<i64>,
    pub on: bool,
    pub count: u32,
    pub take_next: bool,
    pub order: Vec<Reviewer>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Reviewers {
    pub rules: Vec<ReviewRule>,
}

impl Reviewers {
    pub fn for_project(&self, project: Option<i64>) -> Option<&ReviewRule> {
        self.rules
            .iter()
            .find(|one| one.project == project)
            .or_else(|| self.rules.iter().find(|one| one.project.is_none()))
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewTarget {
    pub repo: String,
    pub branch: String,
    pub commit: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ReviewWeight {
    Must,
    Should,
    Think,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ReviewConfidence {
    High,
    Medium,
    Low,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewFinding {
    pub what: String,
    pub why: String,
    pub confidence: ReviewConfidence,
    pub weight: ReviewWeight,
    pub place: Option<String>,
    pub example: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ReviewVerdict {
    Mended,
    StillThere,
    DoesntApply(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ReviewAction {
    Retry {
        revision: i64,
    },
    Since {
        revision: i64,
        target: ReviewTarget,
        patch: String,
        difference: String,
    },
    Request {
        target: ReviewTarget,
        patch: String,
    },
    HandIn {
        revision: i64,
        findings: Vec<ReviewFinding>,
    },
    Answer {
        revision: i64,
        target: ReviewTarget,
        patch: String,
        difference: String,
        each: Vec<String>,
    },
    Judge {
        revision: i64,
        each: Vec<ReviewVerdict>,
    },
    Stop {
        revision: i64,
    },
    Bypass {
        revision: i64,
        target: ReviewTarget,
    },
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ReviewState {
    #[default]
    Waiting,
    Reading,
    Mending,
    Checking,
    Open,
    Passed,
    Bypassed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ReviewRound {
    pub number: u32,
    pub target: ReviewTarget,
    pub by: String,
    pub findings: Vec<ReviewFinding>,
    pub answers: Vec<String>,
    pub checked: Option<ReviewTarget>,
    pub verdicts: Vec<ReviewVerdict>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ReviewPage {
    pub number: u32,
    pub revision: i64,
    pub required: u32,
    pub target: Option<ReviewTarget>,
    pub state: ReviewState,
    pub by: Option<String>,
    pub skipped: Vec<String>,
    pub rounds: Vec<ReviewRound>,
    /// Only for the agent whose turn it is.
    pub task: Option<String>,
}
