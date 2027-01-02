//! Views and edits of an issue's work. Only a window can ask for them.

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
    /// Match a merged pull request to this checkout, even if a branch name is reused.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub head: Option<String>,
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

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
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

/// The starting text and the owner's text, including the original line endings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CodeEdit {
    pub stamp: String,
    pub from: String,
    pub to: String,
}

/// Each window keeps a separate draft. A revision can only replace the one it saw.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CodeDraft {
    pub key: uuid::Uuid,
    pub revision: uuid::Uuid,
    pub folder: String,
    pub path: String,
    pub edit: CodeEdit,
    pub place: u32,
    #[serde(default)]
    pub interrupted: bool,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeDrafts {
    pub drafts: Vec<CodeDraft>,
    pub total: usize,
    // These drafts still name a private copy needed for recovery.
    pub pending: Vec<(uuid::Uuid, Option<String>)>,
    pub at: Vec<crate::Ms>,
    pub next: Option<uuid::Uuid>,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeVersion {
    pub event: i64,
    pub at: crate::Ms,
    pub before: String,
    pub after: String,
    /// A file still open in another program keeps receiving writes under this name.
    #[serde(skip)]
    #[cfg_attr(feature = "types", ts(skip))]
    pub kept: String,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeLate {
    pub before: String,
    pub text: String,
}

/// The unchanged and automatically joined text before this place goes with it.
/// The rest follows the last place in CodeBuffer.tail.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeConflict {
    pub above: String,
    pub line: u32,
    pub yours: String,
    pub theirs: String,
}

#[derive(Debug, Default, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeBuffer {
    pub stamp: String,
    /// What is actually on disk, including after a successful save.
    pub text: String,
    pub read_only: Option<String>,
    pub saved: bool,
    pub version_count: usize,
    pub versions: Vec<CodeVersion>,
    pub late: Vec<CodeLate>,
    pub places: Vec<CodeConflict>,
    /// The entire joined text if there are no conflicts.
    pub tail: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CodeQuery {
    pub words: String,
    pub pattern: bool,
    pub case: bool,
    pub only: Option<String>,
    pub changed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeHit {
    pub path: String,
    /// A file name has no line.
    pub line: Option<u32>,
    pub text: String,
    /// UTF-16 positions in the text shown by the window.
    pub at: Vec<(u32, u32)>,
}

#[derive(Debug, Default, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CodeHits {
    pub hits: Vec<CodeHit>,
    pub hidden: u32,
    /// Known when the last file has been searched.
    pub total: Option<usize>,
    /// Stop asking for the next part to cancel a search.
    pub next: Option<uuid::Uuid>,
    pub counted: usize,
    pub restarted: bool,
}
