//! Project pages. Markdown is the only editable representation.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewPage {
    pub name: String,
    pub project: Option<i64>,
    pub parent: Option<i64>,
    pub text: String,
    #[serde(default)]
    pub private: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct WritePage {
    pub page: i64,
    pub from: Option<String>,
    pub start: Option<String>,
    pub text: String,
    pub section: Option<String>,
    #[serde(default)]
    pub append: bool,
    pub take_out: bool,
    pub beside: bool,
    pub cuts: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Wrote {
    Done {
        at: i64,
        version: Option<u32>,
        sha: String,
        text: Option<String>,
        beside: Vec<i64>,
        cuts: Option<[Vec<u32>; 2]>,
    },
    Moved {
        version: u32,
        places: Vec<PageConflict>,
        // Writers of the current text at each place.
        writers: Vec<Vec<String>>,
    },
    LeavesOut {
        pieces: Vec<String>,
        // One writer for each omitted passage, in the same order.
        writers: Vec<String>,
        of_the_owner: u32,
        share: u8,
    },
    WhichStart,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageConflict {
    pub line: u32,
    pub was: Option<String>,
    pub now: Option<String>,
    pub text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageBeside {
    pub id: i64,
    pub place: PageConflict,
    pub author: String,
    pub at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Checked {
    No,
    Until(Option<String>),
    Due(String),
    ChangedSince { by: String },
    Wrong { words: String, by: String, at: i64 },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageLine {
    pub id: i64,
    pub project: Option<i64>,
    pub parent: Option<i64>,
    pub name: String,
    pub owner: Option<String>,
    pub checked: Checked,
    pub writer: String,
    pub at: i64,
    pub private: bool,
    pub only_owner_writes: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageView {
    pub line: PageLine,
    pub at: i64,
    pub version: u32,
    pub sha: String,
    pub text: String,
    pub pieces: u32,
    // Distinct authors of the pieces in this version.
    pub writers: Vec<String>,
    pub beside: Vec<PageBeside>,
    pub links: Vec<i64>,
    // The original titles keep pointing at the same pages after a rename.
    pub targets: Vec<(String, i64)>,
    pub checked_at: Option<i64>,
    pub readers: Vec<PageReader>,
}

/// An agent that has read the page a moment ago, and the issue that it is working on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageReader {
    pub name: String,
    pub issue: Option<String>,
}

/// An issue whose words link to a page, as `[[Title]]`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageNamedIn {
    pub issue: String,
    pub title: String,
    pub status_kind: String,
}

/// An older version beside the page as it is now.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageCompare {
    pub version: u32,
    pub stretches: Vec<PageStretch>,
}

/// Whole lines of both texts that belong together. A table or a list is never cut.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageStretch {
    pub was: Option<String>,
    pub now: Option<String>,
    pub places: Vec<StretchPlace>,
}

/// A piece that differs. Lines count from 0 in the text of the stretch, and are 0 on a side
/// that has nothing.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct StretchPlace {
    pub was: Option<String>,
    pub was_line: u32,
    pub now: Option<String>,
    pub now_line: u32,
    /// Who wrote what stands there now. Nobody knows who took something out.
    pub by: Option<String>,
}

/// A file on an issue of a project, for Docs.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProjectFile {
    pub id: i64,
    pub name: String,
    pub issue: String,
    pub project: i64,
    pub author: String,
    pub author_is_person: bool,
    pub at: i64,
    pub versions: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PageHow {
    Written,
    Joined,
    NotTaken,
    PutBack,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageVersion {
    pub version: u32,
    pub author: String,
    pub at: i64,
    pub how: PageHow,
    pub places: u32,
    pub left_out: u32,
    pub checked_by: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Settle {
    Take,
    Both,
    Leave,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum PageAction {
    Rename {
        from: String,
        name: String,
    },
    Move {
        parent: Option<i64>,
        position: i64,
    },
    Owner(Option<String>),
    Access {
        private: bool,
        only_owner_writes: bool,
    },
    PutBack {
        version: u32,
        from: String,
    },
    TakeBack {
        version: u32,
    },
    Settle {
        id: i64,
        how: Settle,
        from: String,
    },
}
