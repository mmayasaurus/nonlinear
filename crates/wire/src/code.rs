//! Read-only views of an issue's work. Only a window can ask for them.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Against {
    Start,
    LastCommit,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeFolder {
    /// What the window calls it by, so that it never names a path itself.
    pub n: String,
    pub path: String,
    pub crew: Vec<String>,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeLook {
    /// Nothing if a commit is checked out by itself.
    pub branch: Option<String>,
    /// A few words, such as "Compared with the main branch".
    pub compared_with: String,
    pub files: Vec<CodeChange>,
    /// How many more there are than those listed.
    pub more: u32,
    pub at: crate::Ms,
    pub took_ms: u32,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeChange {
    pub path: String,
    /// What it was called before.
    pub was: Option<String>,
    /// Nothing for a file that may hold passwords by its name, now or before. Then the names are
    /// all that is said.
    pub how: Option<CodeHow>,
    /// When it was last written, if it is still there.
    pub at: Option<crate::Ms>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CodeHow {
    New,
    Changed,
    Gone,
    Renamed,
    Unfinished,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CodeKind {
    Hidden,
    Generated,
    Text,
    Picture,
    Other,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeFile {
    pub kind: CodeKind,
    pub before: Option<String>,
    pub now: Option<String>,
    /// Only the beginning is here.
    pub cut: bool,
    /// Where the notes on this file are in these two texts.
    pub notes: Vec<NotePlace>,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NotePlace {
    pub note: i64,
    pub side: crate::CodeSide,
    /// If the lines are lost, these are where they were.
    pub from: u32,
    pub to: u32,
    pub found: crate::Found,
}
