//! What an orchestrator can suggest, and the separate choice the owner makes.

use serde::{Deserialize, Serialize};

use crate::NewIssue;

/// The only shapes read from a model's answer. No project, permission, command,
/// button text or other fields of a new issue come from the model.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Proposal {
    Issues(Vec<ProposedIssue>),
    Trash {
        issue: String,
        why: String,
    },
    GiveTo {
        issue: String,
        crew: i64,
        why: String,
    },
    EndClaim {
        issue: String,
        why: String,
    },
    MarkDone {
        issue: String,
        why: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProposedIssue {
    pub title: String,
    /// A verbatim passage from a message by the owner.
    pub sentence: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub estimate: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Offered {
    Trash { issue: String },
    GiveTo { issue: String, crew: i64 },
    EndClaim { issue: String },
    MarkDone { issue: String },
    MakeIssues { issues: Vec<NewIssue> },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OfferWords {
    pub button: String,
    pub says: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum OfferState {
    Open,
    Taken,
    Left,
    Over(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OfferView {
    pub id: i64,
    pub what: Offered,
    pub title: Option<String>,
    pub words: OfferWords,
    pub why: String,
    pub state: OfferState,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatOffer {
    pub answer: i64,
    pub offer: OfferView,
    pub notes: Option<NotesView>,
    /// A decision goes with the exact offer the owner saw.
    pub seal: String,
    pub taken: Option<OfferTaken>,
    /// The event to undo, if the owner can still take back this decision.
    pub undo_event: Option<i64>,
    pub undone: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NotesView {
    pub offer: i64,
    pub found: Vec<FoundInNotes>,
    pub left_out: usize,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FoundInNotes {
    pub key: String,
    pub title: String,
    pub sentence: String,
    /// The proposed estimate as the team writes it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub estimate: Option<String>,
    pub like: Vec<LikeIssue>,
    pub was_order: Option<NoteOrder>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct LikeIssue {
    pub id: String,
    pub href: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum NoteOrder {
    Delete,
    Else,
}

/// One checked line, with the title the owner chose.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NoteTaken {
    pub key: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OfferTaken {
    pub issues: Vec<String>,
    /// The events that go back together. Empty when a claim ended.
    pub events: Vec<i64>,
}
