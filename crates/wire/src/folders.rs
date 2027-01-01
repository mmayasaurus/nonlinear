//! Whether a name counts that stands in the file `.fleet-agent` of a folder. The files of a
//! repository can come from anybody, so the owner says it, once for each new folder.

use serde::{Deserialize, Serialize};

use crate::Ms;

/// What comes of the name in the file of a folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum NameCounts {
    /// Whoever starts there is the one that the file names.
    Yes,
    /// The owner said that it isn't them. They can change that at any time.
    No,
    /// The owner is asked, and hasn't answered yet.
    Asked,
    /// It doesn't count, and nobody can be asked about it now: nothing can be saved, too many such
    /// questions are open already, or the owner has retired who is named.
    NotNow,
}

/// A folder whose file names somebody of the crew, and what the owner said to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NameFolder {
    pub id: i64,
    /// Where the folder really is, with every link followed. Anybody may have named it.
    pub folder: String,
    /// The folder that git keeps for the whole repository, if the file is at the top of one. The
    /// answer goes for every worktree of it in which the file has the same name.
    pub repo: Option<String>,
    /// Whom the file names, as the crew has the name.
    pub name: String,
    /// Nothing until the owner has answered.
    pub counts: Option<bool>,
    /// The number of the question.
    pub ask: i64,
    pub asked_at: Ms,
    pub answered_at: Option<Ms>,
}

/// Every folder that the owner was asked about.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NameFolders {
    /// Whether the owner is asked about new ones. If not, a name in a file counts at once, but
    /// not where the owner has said no.
    pub ask: bool,
    /// The one that was asked about last is first.
    pub folders: Vec<NameFolder>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct DocsChoice {
    pub pick: String,
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct DocsPlace {
    pub revision: i64,
    pub id: i64,
    pub name: String,
    pub project: Option<i64>,
    pub agents: bool,
    pub hidden: bool,
    pub path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum DocsKind {
    Folder,
    Note,
    Text,
    Keys,
    Picture,
    Table,
    Other,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct DocsEntry {
    pub name: String,
    pub path: String,
    pub kind: DocsKind,
    pub at: Ms,
    pub count: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum DocsRead {
    Listing {
        stamp: String,
        entries: Vec<DocsEntry>,
        /// Only the window may count names hidden from agents.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        total: Option<usize>,
        next: Option<u32>,
    },
    File {
        kind: DocsKind,
        size: u64,
        // When text and media are absent the window can still open the file on the Mac.
        text: Option<String>,
        media: Option<String>,
        stamp: String,
        links: Vec<(String, String)>,
    },
    /// Name, date for the listing and stamp for the open file.
    Times(Vec<(String, Ms, String)>),
    Unchanged,
    Different,
    Away,
    Protected,
}
