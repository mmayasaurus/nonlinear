//! The crew's plan readings and the owner's room settings.
use crate::{Allowance, Ms, NotKnownWhy};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PlanLeft {
    Unknown(NotKnownWhy),
    Fine(Allowance),
    Nearly(Allowance),
    Out {
        allowance: Option<String>,
        starts_anew: Option<Ms>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CrewPlan {
    // What the current run uses, even if the next run will use another account.
    pub account: String,
    pub family: String,
    pub left: PlanLeft,
    pub model: Option<String>,
    pub resting: bool,
    pub out_of_plan: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Talk {
    Off,
    Little,
    More,
    Free,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct TalkNumbers {
    pub an_hour: Option<u32>,
    pub rounds: Option<u32>,
    pub names: Option<u32>,
    pub letters: Option<u32>,
    pub nearly: Option<u8>,
    pub remind_after: Option<u32>,
    pub out_after: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CrewTalk {
    pub talk: Talk,
    pub numbers: TalkNumbers,
    pub everybody: bool,
}

impl Default for CrewTalk {
    fn default() -> Self {
        Self {
            talk: Talk::Little,
            everybody: false,
            numbers: TalkNumbers {
                an_hour: Some(6),
                rounds: Some(3),
                names: Some(3),
                letters: Some(2000),
                nearly: Some(90),
                remind_after: Some(10),
                out_after: Some(6),
            },
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TalkHeard {
    pub crew: i64,
    pub told: u32,
    pub read: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CrewTalkView {
    pub settings: CrewTalk,
    pub heard: Vec<TalkHeard>,
}
