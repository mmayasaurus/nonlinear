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
pub struct ReviewBase {
    pub branch: String,
    pub commit: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewTarget {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub base: Option<ReviewBase>,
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
        #[serde(default)]
        findings: Vec<ReviewFinding>,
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
    #[serde(default)]
    pub unreadable: Vec<String>,
    #[serde(default)]
    pub protected: Vec<String>,
    #[serde(default)]
    pub nothing_shown: bool,
}

/// Record the common ancestor with the local default branch, without fetching.
pub fn review_base(
    branch: &str,
    head: &str,
    mut read: impl FnMut(&[&str]) -> Result<Vec<u8>, &'static str>,
) -> Result<ReviewBase, &'static str> {
    let remote = format!("refs/remotes/origin/{branch}");
    let local = format!("refs/heads/{branch}");
    let refs = read(&[
        "for-each-ref",
        "--format=%(objectname) %(refname)",
        &remote,
        &local,
    ])?;
    for reference in [remote, local] {
        for line in refs.split(|b| *b == b'\n') {
            let mut fields = line.splitn(2, |b| *b == b' ');
            if let Some(commit) = fields.next().and_then(crate::object_id)
                && fields.next() == Some(reference.as_bytes())
            {
                return Ok(ReviewBase {
                    branch: branch.into(),
                    commit: review_merge_base(commit, head, read)?,
                });
            }
        }
    }
    Err(
        "Git couldn’t find the default branch here. Fetch it from origin and request the review again.",
    )
}

/// Use the same calculation for the local ref and for a tip reported by GitHub.
/// Git without --all can silently choose between equally good ancestors.
pub fn review_merge_base(
    tip: &str,
    head: &str,
    read: impl FnOnce(&[&str]) -> Result<Vec<u8>, &'static str>,
) -> Result<String, &'static str> {
    if crate::object_id(tip.as_bytes()).is_none() || crate::object_id(head.as_bytes()).is_none() {
        return Err("Git couldn’t identify the commits. Check the branch and try again.");
    }
    const NO_BASE: &str = "Git couldn’t find a common ancestor. Check that both branches share history and fetch any missing commits before trying again.";
    let output = read(&["merge-base", "--all", tip, head]).map_err(|_| NO_BASE)?;
    let mut lines = output
        .split(|b| *b == b'\n')
        .filter(|line| !line.is_empty());
    let base = lines.next().and_then(crate::object_id).ok_or(NO_BASE)?;
    if lines.next().is_some() {
        return Err(
            "Git found more than one merge base. Bring the branch up to date with the default branch and request a new review.",
        );
    }
    Ok(base.to_owned())
}

/// Both ends ask Git exactly the same question. A fresh review starts at
/// the merge base. A delta compares just the two named commits.
pub fn review_patch(
    base: &str,
    commit: &str,
    previous: bool,
    mut read: impl FnMut(&[&str]) -> Result<Vec<u8>, &'static str>,
) -> Result<String, &'static str> {
    if crate::object_id(commit.as_bytes()).is_none() || crate::object_id(base.as_bytes()).is_none()
    {
        return Err("Git couldn’t identify the commits. Check the branch and try again.");
    }
    let range = format!("{base}..{commit}");
    let args = [
        "-c",
        "core.quotePath=false",
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--ignore-submodules=none",
        "--src-prefix=a/",
        "--dst-prefix=b/",
    ];
    // Read both names before asking for any content. A protected source
    // must not reappear as the destination of a rename or a copy.
    let paths = read(
        &[
            &args[..],
            &[
                "--name-status",
                "-z",
                "--find-copies",
                "--find-copies-harder",
                &range,
                "--",
            ],
        ]
        .concat(),
    )?;
    let protected = protected_paths(&paths)?;
    let exclusions: Vec<_> = protected
        .iter()
        .map(|name| format!(":(exclude,literal){name}"))
        .collect();
    let mut selection = vec![range.as_str(), "--"];
    selection.extend(exclusions.iter().map(String::as_str));
    let text = |bytes| String::from_utf8(bytes).map_err(|_| INVALID_TEXT);
    let mut patch = text(read(&[&args[..], &selection].concat())?)?;
    if patch.lines().any(binary_line) {
        patch = show_text(&args, &selection, &mut read)?;
    }
    if patch.is_empty() && !protected.is_empty() {
        patch.push_str(NOTHING_SHOWN);
    } else if previous && patch.is_empty() {
        return Ok(format!(
            "No files changed since the reviewed commit {base}."
        ));
    }
    if !protected.is_empty() {
        let count = protected.len();
        let what = if count == 1 {
            "protected file isn’t"
        } else {
            "protected files aren’t"
        };
        patch.push_str(&format!("{count} {what} shown.\n"));
        for name in protected {
            patch.push_str("Protected file ");
            patch.push_str(&serde_json::to_string(name).map_err(|_| CANNOT_READ)?);
            patch.push('\n');
        }
    }
    if patch.len() > crate::MAX_CALL {
        return Err(REVIEW_TOO_LARGE);
    }
    Ok(patch)
}

fn protected_paths(paths: &[u8]) -> Result<std::collections::BTreeSet<&str>, &'static str> {
    let mut fields = std::str::from_utf8(paths)
        .map_err(|_| INVALID_TEXT)?
        .split_terminator('\0');
    let mut protected = std::collections::BTreeSet::new();
    let mut all = Vec::new();
    while let Some(status) = fields.next() {
        let first = fields.next().ok_or(CANNOT_READ)?;
        let name = if status.starts_with(['R', 'C']) {
            fields.next().ok_or(CANNOT_READ)?
        } else {
            first
        };
        all.extend([first, name]);
        if crate::holds_passwords(first, &[]) || crate::holds_passwords(name, &[]) {
            if !status.starts_with('C') {
                protected.insert(first);
            }
            protected.insert(name);
        }
    }
    // Git leaves out what lies below a name as well, if a folder took its place. So that is named too.
    let below: Vec<_> = (all.into_iter())
        .filter(|name| (name.match_indices('/')).any(|(at, _)| protected.contains(&name[..at])))
        .collect();
    protected.extend(below);
    Ok(protected)
}

pub const NOTHING_SHOWN: &str = "No files are left to review.\n";

pub fn protected_files(patch: &str) -> impl Iterator<Item = String> + '_ {
    patch
        .lines()
        .filter_map(|line| serde_json::from_str(line.strip_prefix("Protected file ")?).ok())
}

fn show_text(
    args: &[&str],
    selection: &[&str],
    read: &mut impl FnMut(&[&str]) -> Result<Vec<u8>, &'static str>,
) -> Result<String, &'static str> {
    let text = |bytes| String::from_utf8(bytes).map_err(|_| INVALID_TEXT);
    // Without rename detection each header names the same path twice, even
    // for additions and deletions. Never split a name on spaces or " and ".
    let args = [args, &["--no-renames", "--full-index"]].concat();
    let patch = text(read(&[&args[..], selection].concat())?)?;
    let mut shown = String::new();
    for file in sections(&patch)? {
        let Some((header, _)) = file.split_once("\nBinary files ") else {
            append_section(&mut shown, file)?;
            continue;
        };
        let (name, ids) = binary_change(file).ok_or(CANNOT_READ)?;
        let mut binary = false;
        for id in ids {
            if !id.bytes().all(|b| b == b'0') {
                let bytes = read(&["cat-file", "blob", id])?;
                binary |= bytes.iter().take(BINARY_PREFIX).any(|b| *b == 0);
            }
        }
        if binary {
            let name = serde_json::to_string(&name).map_err(|_| CANNOT_READ)?;
            append_section(
                &mut shown,
                &format!("{header}\nBinary file {name} can’t be shown."),
            )?;
        } else {
            let forced = text(read(
                &[
                    &args[..],
                    &["--text", selection[0], "--", &format!(":(literal){name}")],
                    &selection[2..],
                ]
                .concat(),
            )?)?;
            // A literal path can also select children if a file became a
            // directory. Keep only the section with the same path and blobs.
            let section = sections(&forced)?
                .find(|part| part.starts_with(header) && !part.lines().any(binary_line))
                .ok_or(CANNOT_READ)?;
            append_section(&mut shown, section)?;
        }
    }
    Ok(shown)
}

fn sections(patch: &str) -> Result<impl Iterator<Item = &str>, &'static str> {
    Ok(patch
        .strip_prefix("diff --git ")
        .ok_or(CANNOT_READ)?
        .split("\ndiff --git "))
}

fn append_section(shown: &mut String, section: &str) -> Result<(), &'static str> {
    shown.push_str("diff --git ");
    shown.push_str(section);
    if !section.ends_with('\n') {
        shown.push('\n');
    }
    if shown.len() > crate::MAX_CALL {
        return Err(REVIEW_TOO_LARGE);
    }
    Ok(())
}

/// Like Git's buffer_is_binary, inspect just the first 8000 bytes.
pub const BINARY_PREFIX: usize = 8000;
pub const REVIEW_TOO_LARGE: &str =
    "This change is too large for one review. Split it into smaller changes and try again.";
const INVALID_TEXT: &str =
    "Git found text that isn’t valid UTF-8. Check the changed files before requesting a review.";
const CANNOT_READ: &str = "Git couldn’t show a changed file. Check the commit and try again.";

fn binary_line(line: &str) -> bool {
    line.starts_with("Binary files ") && line.ends_with(" differ")
}

fn binary_change(file: &str) -> Option<(String, [&str; 2])> {
    let mut lines = file.lines();
    let pair = lines.next()?;
    let (old, new) = pair.split_at_checked(pair.len() / 2)?;
    let old = git_name(old)?;
    let new = git_name(new.strip_prefix(' ')?)?;
    let name = new.strip_prefix("b/")?;
    if old.strip_prefix("a/")? != name {
        return None;
    }
    let index = lines.find_map(|line| line.strip_prefix("index "))?;
    let (before, after) = index.split_whitespace().next()?.split_once("..")?;
    Some((
        name.to_owned(),
        [
            crate::object_id(before.as_bytes())?,
            crate::object_id(after.as_bytes())?,
        ],
    ))
}

/// Only metadata lines can start with this prefix. Hunk content always
/// has a leading space, plus or minus, even if it quotes the same words.
pub fn unreadable_files(patch: &str) -> impl Iterator<Item = String> + '_ {
    patch.lines().filter_map(|line| {
        let name = line
            .strip_prefix("Binary file ")?
            .strip_suffix(" can’t be shown.")?;
        serde_json::from_str(name).ok()
    })
}

// Git quotes a path as a C string, with octal escapes for individual
// bytes. An unquoted name with spaces can have a tab after it.
pub fn git_name(raw: &str) -> Option<String> {
    let raw = raw.strip_suffix('\t').unwrap_or(raw);
    let Some(inner) = raw.strip_prefix('"') else {
        return Some(raw.to_owned());
    };
    let mut bytes = inner.strip_suffix('"')?.bytes();
    let mut name = Vec::new();
    while let Some(byte) = bytes.next() {
        if byte != b'\\' {
            if byte == b'"' {
                return None;
            }
            name.push(byte);
            continue;
        }
        name.push(match bytes.next()? {
            c @ (b'"' | b'\\') => c,
            b't' => b'\t',
            b'n' => b'\n',
            b'r' => b'\r',
            b'a' => 7,
            b'b' => 8,
            b'v' => 11,
            b'f' => 12,
            c @ b'0'..=b'3' => {
                let digit = |b: u8| b.checked_sub(b'0').filter(|d| *d < 8);
                (c - b'0') * 64 + digit(bytes.next()?)? * 8 + digit(bytes.next()?)?
            }
            _ => return None,
        });
    }
    Some(String::from_utf8_lossy(&name).into_owned())
}
