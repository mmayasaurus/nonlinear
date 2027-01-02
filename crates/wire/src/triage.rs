//! What waits for a decision, and who can make it.
use crate::IssueView;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct TriageRule {
    #[serde(default)]
    pub needs: Vec<TriageNeed>,
    pub agents_wait: bool,
    /// The crew number survives a rename.
    pub sorted_by: Option<i64>,
    /// Others who sort beside that one. Each issue goes to one of them all.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<i64>>"))]
    pub also: Vec<i64>,
}

impl TriageRule {
    pub fn sorters(&self) -> impl Iterator<Item = i64> + '_ {
        self.sorted_by.iter().chain(&self.also).copied()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
#[serde(rename_all = "snake_case")]
pub enum TriageNeed {
    Type,
    Project,
    Priority,
    DoneMeans,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Snoozed {
    /// A local calendar day, or until the next activity.
    pub until: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub until_ms: Option<crate::Ms>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct InTriage {
    pub issue: IssueView,
    pub found_at: Option<String>,
    pub away: Option<Snoozed>,
    /// The agent that sorts this one. The owner can always decide it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub sorter: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Triage {
    pub rules: BTreeMap<String, TriageRule>,
    pub waiting: Vec<InTriage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum TriageAnswer {
    Take {
        to: String,
    },
    Decline {
        why: String,
    },
    Duplicate {
        of: String,
    },
    PutAway {
        until: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        until_ms: Option<crate::Ms>,
        from: Option<Snoozed>,
    },
    AskBack {
        question: String,
        from: Option<Snoozed>,
    },
}
