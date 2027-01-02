//! A model number in the Chats picker lasts only until the server stops.
//! Keep the connection and the chosen name instead.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Reviewer {
    Agent(i64),
    Account(crate::WhichAccount),
    Model {
        place: crate::ChatPlace,
        name: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewRule {
    pub project: Option<i64>,
    pub on: bool,
    pub count: u32,
    pub take_next: bool,
    pub order: Vec<Reviewer>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Reviewers {
    pub rules: Vec<ReviewRule>,
}

impl Reviewers {
    pub fn for_project(&self, project: Option<i64>) -> Option<&ReviewRule> {
        self.rules
            .iter()
            .find(|one| one.project == project)
            .or_else(|| self.rules.iter().find(|one| one.project.is_none()))
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewTarget {
    pub repo: String,
    pub branch: String,
    pub commit: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ReviewWeight {
    Must,
    Should,
    Think,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ReviewConfidence {
    High,
    Medium,
    Low,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewFinding {
    pub what: String,
    pub why: String,
    pub confidence: ReviewConfidence,
    pub weight: ReviewWeight,
    pub place: Option<String>,
    pub example: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ReviewVerdict {
    Mended,
    StillThere,
    DoesntApply(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ReviewAction {
    Retry {
        revision: i64,
    },
    Since {
        revision: i64,
        target: ReviewTarget,
        patch: String,
        difference: String,
    },
    Request {
        target: ReviewTarget,
        patch: String,
    },
    HandIn {
        revision: i64,
        findings: Vec<ReviewFinding>,
    },
    Answer {
        revision: i64,
        target: ReviewTarget,
        patch: String,
        difference: String,
        each: Vec<String>,
    },
    Judge {
        revision: i64,
        each: Vec<ReviewVerdict>,
    },
    Stop {
        revision: i64,
    },
    Bypass {
        revision: i64,
        target: ReviewTarget,
    },
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ReviewState {
    #[default]
    Waiting,
    Reading,
    Mending,
    Checking,
    Open,
    Passed,
    Bypassed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ReviewRound {
    pub number: u32,
    pub target: ReviewTarget,
    pub by: String,
    pub findings: Vec<ReviewFinding>,
    pub answers: Vec<String>,
    pub checked: Option<ReviewTarget>,
    pub verdicts: Vec<ReviewVerdict>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ReviewPage {
    pub number: u32,
    pub revision: i64,
    pub required: u32,
    pub target: Option<ReviewTarget>,
    pub state: ReviewState,
    pub by: Option<String>,
    pub skipped: Vec<String>,
    pub rounds: Vec<ReviewRound>,
    /// Only for the agent whose turn it is.
    pub task: Option<String>,
}

/// Both ends ask Git exactly the same question. A fresh review starts at
/// the merge base. A returning reviewer sees only the two named commits.
pub fn review_patch(
    base: &str,
    commit: &str,
    previous: bool,
    mut read: impl FnMut(&[&str]) -> Result<Vec<u8>, &'static str>,
) -> Result<String, &'static str> {
    if crate::object_id(commit.as_bytes()).is_none()
        || (previous && crate::object_id(base.as_bytes()).is_none())
    {
        return Err("Git couldn’t identify the commits. Check the branch and try again.");
    }
    let range = if previous {
        format!("{base}..{commit}")
    } else {
        let remote = format!("refs/remotes/origin/{base}");
        let names = read(&["for-each-ref", "--format=%(refname)", &remote])?;
        let from = if names
            .split(|b| *b == b'\n')
            .any(|name| name == remote.as_bytes())
        {
            remote
        } else {
            format!("refs/heads/{base}")
        };
        format!("{from}...{commit}")
    };
    let bytes = read(&[
        "-c",
        "core.quotePath=false",
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--ignore-submodules=none",
        "--src-prefix=a/",
        "--dst-prefix=b/",
        &range,
        "--",
    ])?;
    if previous && bytes.is_empty() {
        return Ok(format!(
            "No files changed since the reviewed commit {base}."
        ));
    }
    let text = String::from_utf8(bytes).map_err(|_| {
        "Git found text that isn’t valid UTF-8. Check the changed files before requesting a review."
    })?;
    // Git also calls a text file binary when its attributes turn diff off.
    if !text.contains("Binary files ") {
        return Ok(text);
    }
    let mut shown = String::new();
    for line in text.split_inclusive('\n') {
        if line.starts_with("Binary files ") && line.trim_end().ends_with(" differ") {
            shown.push_str(line.trim_end());
            shown.push_str(". The change can’t be shown.\n");
        } else {
            shown.push_str(line);
        }
    }
    Ok(shown)
}
