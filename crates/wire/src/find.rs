//! One answer for the window and agents. Places refer to the version that was searched.
use crate::{Checked, Hit, PageLine};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum How {
    Best,
    Words,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum FindWhy {
    Words,
    SomeWords,
    Meaning,
    Both,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FindPlace {
    pub id: i64,
    pub version: i64,
    // Byte offsets in that version. The last byte isn't included.
    pub from: u32,
    pub to: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub line: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub pdf_page: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FindHit {
    pub hit: Hit,
    pub at: FindPlace,
    pub heading: Vec<String>,
    pub why: FindWhy,
    pub checked: Option<Checked>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FindingProgress {
    pub done: usize,
    pub total: usize,
    // Unread passages, including those in documents other than pages.
    #[serde(default)]
    pub remaining: usize,
    #[serde(default)]
    pub failed: usize,
    #[serde(default)]
    pub reading: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Finds {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub reading_pdfs: Option<bool>,
    pub hits: Vec<FindHit>,
    pub by_words_only: Option<String>,
    pub closest: Option<FindHit>,
    pub more_from: Vec<(String, u32)>,
    pub more: usize,
    #[serde(default)]
    pub total: usize,
    pub progress: Option<FindingProgress>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageMap {
    pub lines: Vec<MapLine>,
    pub omitted: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MapLine {
    pub page: PageLine,
    pub begins: String,
    #[serde(default)]
    pub authors: Vec<String>,
    pub links: u32,
    pub depth: u32,
    pub more: u32,
    pub outside: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum FindingAction {
    GetReady,
    ReadNew,
    MakeAnew,
    Stop,
    RemoveDownloads,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FindingState {
    pub files: Vec<FindingFile>,
    pub installed: bool,
    pub getting: bool,
    pub progress: Option<FindingProgress>,
    pub trouble: Option<String>,
    pub supported: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FindingFile {
    pub name: String,
    pub source: String,
    pub size: String,
    pub license: String,
}
