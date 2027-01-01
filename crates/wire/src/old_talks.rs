//! Conversations that the owner has picked, and the part of a preview the page sees.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum BroughtFrom {
    Claude,
    ClaudeCode,
    Codex,
    ChatGpt,
    Gemini,
    DeepSeek,
    File,
}

impl BroughtFrom {
    pub fn name(self) -> &'static str {
        match self {
            Self::Claude => "Claude",
            Self::ClaudeCode => "Claude Code",
            Self::Codex => "Codex",
            Self::ChatGpt => "ChatGPT",
            Self::Gemini => "Gemini",
            Self::DeepSeek => "DeepSeek",
            Self::File => "File or text",
        }
    }
}

/// Server-side only. Neither a path nor an outside identifier goes to the page.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OldTalk {
    pub source: BroughtFrom,
    pub their_id: String,
    pub name: String,
    pub begun: Option<i64>,
    pub said: Vec<OldLine>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OldLine {
    pub owner: bool,
    pub words: String,
    pub at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ComingTalk {
    pub number: u32,
    pub name: String,
    pub source: String,
    pub begun: Option<i64>,
    pub length: usize,
    pub hidden: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct BringPreview {
    pub total: usize,
    pub batch: String,
    pub talks: Vec<ComingTalk>,
    pub unreadable: usize,
    pub skipped: usize,
    pub other_answers: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Brought {
    pub added: Vec<i64>,
    pub extended: usize,
    pub unchanged: usize,
    pub different: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct KeptChats {
    pub saved_days: Option<u32>,
    pub saved_also_here: bool,
    pub revision: i64,
    pub paused: bool,
    pub days: Option<u32>,
    pub also_begun_here: bool,
    pub bytes: i64,
    pub count: i64,
    pub due: Vec<i64>,
}
