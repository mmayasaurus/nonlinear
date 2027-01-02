//! Private advice on an issue. Answers are agent text, never instructions.
use crate::{AskedToVote, Ms};
use serde::{Deserialize, Serialize};

/// The same examples in command help and in notices for agents using only tools.
pub const OPINION_ANSWER: &str = r#"{"advice":"do_it_but","why":"The copy could be stale. Check it first.","steps":["Compare versions","Copy the changes"],"size":3,"risk":"Losing an edit","read":[]}"#;
pub const OPINION_SUMMARY: &str =
    r#"{"agree":[{"text":"Check versions first","by":[1,2]}],"differ":[],"questions":[]}"#;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Advice {
    DoIt,
    DoItBut,
    Dont,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Opinion {
    pub advice: Advice,
    pub why: String,
    pub steps: Vec<String>,
    pub size: f64,
    pub risk: String,
    /// An explicit empty list means the agent looked at nothing.
    pub read: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct OpinionLine {
    pub text: String,
    /// Stable crew numbers from the answers.
    pub by: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct OpinionSummary {
    pub agree: Vec<OpinionLine>,
    pub differ: Vec<OpinionLine>,
    pub questions: Vec<OpinionLine>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum OpinionReply {
    Answer(Opinion),
    Summary(OpinionSummary),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct OpinionOptions {
    pub code: bool,
    pub docs: bool,
    pub brain: bool,
    pub second: bool,
    /// The wording of this request, separate from the issue's description.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub question: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub source: Option<OpinionSource>,
}

impl OpinionOptions {
    pub fn materials(&self) -> String {
        let mut read = vec!["the issue"];
        if self.code {
            read.push("this project’s code");
        }
        if self.docs {
            read.push("Docs");
        }
        if self.brain {
            read.push("the shared brain");
        }
        read.join(", ")
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum OpinionSource {
    Page {
        project: Option<i64>,
        id: i64,
    },
    Chat {
        chat: i64,
        said: i64,
    },
    Room {
        room: crate::RoomId,
        post: crate::SaidId,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct OpinionIdea {
    pub team: String,
    pub project: i64,
    pub idea: String,
    pub who: Vec<String>,
    pub until: Option<Ms>,
    pub options: OpinionOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OpinionGiven {
    pub crew: i64,
    pub name: String,
    pub answer: Opinion,
    pub original: Option<Opinion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OpinionsPage {
    pub rounds: Vec<OpinionRound>,
    pub total: u32,
    pub next: Option<u32>,
    /// The original link for the owner, even if the request is on an earlier page.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub source: Option<OpinionSource>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum OpinionPage {
    Read(i64),
    Unavailable,
}

impl OpinionPage {
    pub fn words(&self, non: &str) -> String {
        match self {
            Self::Read(id) => format!("Read the original page with `{non} page {id}`."),
            Self::Unavailable => {
                "You can’t read the original page. Ask the owner for access.".into()
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OpinionRound {
    pub built: bool,
    pub round: i64,
    pub options: OpinionOptions,
    pub asked: Vec<AskedToVote>,
    pub until: Option<Ms>,
    pub ended: Option<Ms>,
    pub second: bool,
    /// Only closed rounds. During a second round these are the original answers.
    pub opinions: Vec<OpinionGiven>,
    pub writer: Option<String>,
    pub writer_unavailable: bool,
    pub summary: Option<OpinionSummary>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub page: Option<OpinionPage>,
}

/// The owner's confirmed preview. Existing requirements keep their authors and proofs.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct OpinionPlan {
    pub id: String,
    pub round: i64,
    pub from: String,
    pub description: String,
    pub existing: Vec<i64>,
    pub done_means: Vec<String>,
    pub parts: Vec<String>,
}
