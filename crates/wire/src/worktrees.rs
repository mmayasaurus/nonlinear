//! What the owner can learn about the worktrees of a repository on this Mac.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::Ms;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Worktree {
    pub repo: String,
    pub folder: PathBuf,
    pub branch: Option<String>,
    pub commit: String,
    pub issue: Option<String>,
    pub pull: Option<String>,
    pub size: Option<u64>,
    pub verdict: WorktreeVerdict,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub valid_until: Option<Ms>,
    /// A change to what went into the verdict changes this too.
    pub seal: [u8; 32],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum WorktreeVerdict {
    CanGo,
    Stays(Vec<Stay>),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Stay {
    Main,
    Locked,
    Submodules,
    NoBranch,
    NotMerged,
    NewerThanTheMerge(u32),
    Uncommitted(Vec<PathBuf>),
    Hidden(Vec<PathBuf>),
    Unfinished(String),
    LeftOut(Vec<PathBuf>),
    Nested(PathBuf),
    SomebodyIsThere(String),
    TouchedToday(Ms),
    CantTell(String),
}

/// A full object ID. Only these go into a Git command as commits.
pub fn object_id(id: &[u8]) -> Option<&str> {
    if !matches!(id.len(), 40 | 64) || !id.iter().all(u8::is_ascii_hexdigit) {
        return None;
    }
    str::from_utf8(id).ok()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorktreeEntry {
    pub folder: PathBuf,
    pub branch: Option<String>,
    pub commit: String,
    pub locked: bool,
    pub missing: bool,
}

/// Read the full output of git worktree list --porcelain -z.
pub fn worktree_entries(answer: &[u8]) -> Option<Vec<WorktreeEntry>> {
    let answer = str::from_utf8(answer).ok()?.strip_suffix("\0\0")?;
    answer
        .split("\0\0")
        .map(|record| {
            let mut lines = record.split('\0');
            let folder = PathBuf::from(lines.next()?.strip_prefix("worktree ")?);
            if !folder.is_absolute() {
                return None;
            }
            let commit = object_id(lines.next()?.strip_prefix("HEAD ")?.as_bytes())?;
            let branch = match lines.next()? {
                "detached" => None,
                branch => Some(branch.strip_prefix("branch refs/heads/")?.to_owned()),
            };
            let mut entry = WorktreeEntry {
                folder,
                branch,
                commit: commit.into(),
                locked: false,
                missing: false,
            };
            for line in lines {
                match line.split(' ').next()? {
                    "locked" => entry.locked = true,
                    "prunable" => entry.missing = true,
                    _ => return None,
                }
            }
            Some(entry)
        })
        .collect()
}
