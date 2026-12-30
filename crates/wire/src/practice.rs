//! The practice board has its own home, outside everything that goes into a backup.
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::Ms;
use serde::{Deserialize, Serialize};

pub fn practice_folder(data: &Path) -> PathBuf {
    let mut name = data.file_name().unwrap_or_default().to_owned();
    name.push(" Practice");
    data.with_file_name(name)
}

pub fn practice_unfinished(data: &Path) -> PathBuf {
    let mut name = practice_folder(data).into_os_string();
    name.push(", unfinished");
    name.into()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PracticeFrom {
    Linear,
    MadeUp,
}

pub const PRACTICE_NOTE: &str = "practice.json";

/// Kept with the copy. Event numbers still tell the truth if the clock changes.
#[derive(Serialize, Deserialize)]
pub struct PracticeNote {
    pub since: Ms,
    pub filled: PracticeFrom,
    pub agents: bool,
    pub after: i64,
}

#[derive(Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeLook {
    pub teams: Vec<PracticeTeam>,
    pub since: Ms,
    pub filled: PracticeFrom,
    pub agents: bool,
    pub open: bool,
    pub bytes: Option<u64>,
    pub issues: u32,
    pub changes: u32,
    pub comments: u32,
}

pub type PersonId = String;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum StatusKind {
    Progress,
    Review,
    NeedsCheck,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Choices {
    /// User IDs only. External users and programs never speak for the owner.
    pub me: Option<PersonId>,
    pub crew: BTreeMap<PersonId, String>,
    pub started: BTreeMap<String, StatusKind>,
    pub type_group: Option<String>,
    pub area_group: Option<String>,
}

#[derive(Clone, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeTeam {
    pub id: String,
    pub key: String,
    pub name: String,
    pub issue_count: u64,
    pub outside: bool,
}

#[derive(Clone, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeName {
    pub email: Option<String>,
    pub issue_count: Option<u32>,
    pub kind: Option<String>,
    pub id: String,
    pub name: String,
    pub team: Option<String>,
    pub outside: bool,
}

#[derive(Clone, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeChoices {
    pub teams: Vec<PracticeTeam>,
    pub statuses: Vec<PracticeName>,
    pub suggested: Choices,
    pub people: Vec<PracticeName>,
    pub started: Vec<PracticeName>,
    pub groups: Vec<PracticeName>,
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PracticePhase {
    Fetching,
    Choosing,
    Translating,
    Counting,
    Replacing,
    Stopped,
    Done,
}

#[derive(Clone, Default, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeStep {
    pub done: bool,
    pub counts: BTreeMap<String, u64>,
}

#[derive(Clone, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeProgress {
    pub phase: PracticePhase,
    pub teams: Vec<String>,
    /// Teams and projects, issues and ties, comments and history, files and translation, comparison.
    pub steps: [PracticeStep; 5],
    /// Index in steps. Fetching can revisit a step for another team.
    pub current: Option<usize>,
    pub doing: Option<String>,
    pub waits_until: Option<u64>,
    pub wait_ms: Option<u64>,
    pub choose: Option<PracticeChoices>,
    pub problem: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeReport {
    pub theirs: String,
    pub outside: bool,
    pub all_there: bool,
    pub lines: Vec<PracticeLine>,
    pub missing: Vec<PracticeMissing>,
    pub odd: Vec<PracticeOdd>,
    pub kept_here: usize,
    pub changed_meanwhile: Vec<String>,
    pub files: u32,
    pub bytes: u64,
    pub trash: BTreeMap<String, u32>,
    pub took_ms: u64,
}

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeLine {
    pub kind: String,
    pub linear: Option<u32>,
    pub fetched: u32,
    pub here: u32,
    pub kept_only: u32,
}

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeMissing {
    pub kind: String,
    pub id: String,
    pub name: String,
    pub why: String,
    pub outside: bool,
}

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PracticeOdd {
    pub kind: String,
    pub id: String,
    pub what: String,
    pub why: String,
    pub count: u32,
    pub incomplete: bool,
    pub outside: bool,
}
