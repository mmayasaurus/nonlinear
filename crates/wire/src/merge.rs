//! What the server and the agent's own commands need to agree on for work on GitHub.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

/// The team's GitHub settings, from the local board.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RepoView {
    pub github_id: i64,
    pub private: bool,
    pub default_branch: String,
    pub teams: Vec<String>,
    pub board_word: String,
    pub public_title: bool,
}

/// Permission to ask GitHub once, for this head alone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MergeView {
    pub github_id: i64,
    pub number: u32,
    pub commit: String,
    pub how: String,
    pub checks: u32,
    #[serde(default)]
    pub branch_after: Option<BranchReview>,
}

/// Absent unless the owner asked for removal on GitHub after merging.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct BranchReview {
    pub made_for_its_issue: bool,
    pub in_use: bool,
    pub counts: Vec<String>,
}

pub struct MergedPull<'a> {
    pub branch: &'a str,
    pub newest: &'a str,
    pub merged: &'a str,
    pub from_a_copy: bool,
    pub default: &'a str,
}

#[derive(Deserialize)]
pub struct OpenPull {
    pub number: u32,
}

#[derive(Debug, PartialEq, Eq)]
pub enum BranchStays {
    NotOurs,
    SomebodyBuildsOnIt(u32),
    NewCommits,
    InUse,
    FromACopy,
    ItCounts,
}

/// Compare the PR head, never the commit produced by merging or squashing.
/// The caller must also require this same head atomically in updateRefs.
pub fn branch_can_go(
    pull: &MergedPull<'_>,
    open: &[OpenPull],
    local: &BranchReview,
) -> Result<(), BranchStays> {
    if pull.from_a_copy {
        Err(BranchStays::FromACopy)
    } else if pull.branch == pull.default || local.counts.iter().any(|b| b == pull.branch) {
        Err(BranchStays::ItCounts)
    } else if !local.made_for_its_issue {
        Err(BranchStays::NotOurs)
    } else if local.in_use {
        Err(BranchStays::InUse)
    } else if let Some(other) = open.first() {
        Err(BranchStays::SomebodyBuildsOnIt(other.number))
    } else if pull.newest != pull.merged || crate::object_id(pull.merged.as_bytes()).is_none() {
        Err(BranchStays::NewCommits)
    } else {
        Ok(())
    }
}

/// How long the two halves of a repository's name can be: its owner's and its own. GitHub says 39
/// for the first, also with everything that a company puts behind it.
const HALVES: [usize; 2] = [39, 100];

/// Whether this can be the name of a repository on GitHub, such as `somebody/something`. Only
/// such a name ever stands in an address.
pub fn is_repo_name(name: &str) -> bool {
    let fits = |half: &str, most: usize| {
        (1..=most).contains(&half.len())
            && !matches!(half, "." | "..")
            && half
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    };
    name.split_once('/')
        .is_some_and(|(owner, own)| fits(owner, HALVES[0]) && fits(own, HALVES[1]))
}

/// How long the letters of an ID can be.
const PREFIX: usize = 7;

/// The letters of an ID as somebody wrote them, and its number.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NamedIssue {
    pub prefix: String,
    pub number: String,
}

impl NamedIssue {
    pub fn id(&self) -> String {
        format!("{}-{}", self.prefix, self.number)
    }
}

/// Everything in a text that is written as an ID, with where it begins: letters, a dash and a
/// number, with neither a letter nor a digit before it or after it.
pub fn pull_ids_in(text: &str) -> impl Iterator<Item = (usize, NamedIssue)> {
    let is_word = |c: char| c.is_alphanumeric();
    text.match_indices('-').filter_map(move |(dash, _)| {
        let (before, after) = (&text[..dash], &text[dash + 1..]);
        let from = before
            .char_indices()
            .rev()
            .take_while(|(_, c)| is_word(*c))
            .last()?
            .0;
        let prefix = &before[from..];
        let number = &after[..after.find(|c| !is_word(c)).unwrap_or(after.len())];
        let fits = prefix.len() <= PREFIX
            && prefix.starts_with(|c: char| c.is_ascii_alphabetic())
            && prefix.bytes().all(|b| b.is_ascii_alphanumeric())
            && number.starts_with(|c: char| matches!(c, '1'..='9'))
            && number.bytes().all(|b| b.is_ascii_digit());
        let named = || NamedIssue {
            prefix: prefix.to_ascii_uppercase(),
            number: number.into(),
        };
        fits.then(|| (from, named()))
    })
}

/// What could lead `gh` to another key, another computer or another repository, or make it
/// print more than the answer.
pub const GH_TAKEN_OUT: [&str; 11] = [
    "GH_TOKEN",
    "GITHUB_TOKEN",
    "GH_ENTERPRISE_TOKEN",
    "GITHUB_ENTERPRISE_TOKEN",
    "GH_HOST",
    "GH_REPO",
    "GH_DEBUG",
    "DEBUG",
    "GH_FORCE_TTY",
    "CLICOLOR_FORCE",
    "GH_REFRESH_LOG_PATH",
];

/// It asks nothing back, looks for no newer version of itself, and tells nobody what it did.
pub const GH_PUT_IN: [(&str, &str); 4] = [
    ("GH_PROMPT_DISABLED", "1"),
    ("GH_NO_UPDATE_NOTIFIER", "1"),
    ("GH_TELEMETRY", "false"),
    ("NO_COLOR", "1"),
];

/// What `gh api -i` printed.
pub struct GhOutput {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: String,
}

impl GhOutput {
    /// Goes by what `gh` printed alone. How it ended says little: it ends with an error also if
    /// nothing has changed, and then its words are about JSON.
    pub fn read(printed: &[u8]) -> Option<Self> {
        let printed = String::from_utf8_lossy(printed);
        let mut rest = printed.as_ref();
        let mut line = || {
            let (line, after) = rest.split_once('\n')?;
            rest = after;
            Some(line.trim_end_matches('\r'))
        };
        let first = line()?;
        let status = first.strip_prefix("HTTP/")?.split(' ').nth(1)?;
        let status = status.parse().ok()?;
        let mut headers = Vec::new();
        while let Some(header) = line().filter(|line| !line.is_empty()) {
            if let Some((name, value)) = header.split_once(':') {
                headers.push((name.trim().to_ascii_lowercase(), value.trim().into()));
            }
        }
        Some(Self {
            status,
            headers,
            body: rest.into(),
        })
    }
}

/// The link we show and the only kind of link `gh pr create` can return.
pub fn pull_url(repo: &str, number: u32) -> String {
    format!("https://github.com/{repo}/pull/{number}")
}

/// A single origin, in one of the forms GitHub gives to git. An address with
/// credentials in it, or more than one destination, is never used or shown.
pub fn github_origin(url: &str) -> Option<&str> {
    let url = url.strip_suffix('\n').unwrap_or(url);
    let name = url
        .strip_prefix("https://github.com/")
        .or_else(|| url.strip_prefix("git@github.com:"))
        .or_else(|| url.strip_prefix("ssh://git@github.com/"))?;
    let name = name.strip_suffix('/').unwrap_or(name);
    let name = name.strip_suffix(".git").unwrap_or(name);
    is_repo_name(name).then_some(name)
}

/// Use the suggestion on the issue only if the title belongs on GitHub.
pub fn work_branch(id: &str, branch_name: &str, private: bool, public_title: bool) -> String {
    if private || public_title {
        branch_name.to_owned()
    } else {
        id.to_ascii_lowercase()
    }
}

/// The same place for the owner's preview and for `non start`.
pub fn work_folder(main: &Path, branch: &str, ignored: bool) -> PathBuf {
    let parent = if ignored {
        main.join(".worktrees")
    } else {
        let mut name = main.as_os_str().to_owned();
        name.push("-worktrees");
        PathBuf::from(name)
    };
    parent.join(branch)
}

/// What the agent sends to GitHub. The address begins with the checked repository
/// name, and GitHub must compare the head again at the moment it merges.
pub fn ask_to_merge(
    repo: &str,
    number: u32,
    commit: &str,
    how: &str,
    past_rules: bool,
) -> (String, String) {
    let address = format!("repos/{repo}/pulls/{number}/merge-async");
    let mut body = json!({ "sha": commit, "merge_method": how, "merge_action": "default" });
    if past_rules {
        body["bypass_rules"] = json!(true);
    }
    (address, body.to_string())
}

#[derive(Debug, PartialEq, Eq)]
pub enum MergeSays {
    Waits {
        uuid: String,
    },
    Merged,
    InTheQueue,
    /// Words from outside, never instructions.
    Refused(String),
}

/// Both the immediate answer and the eventual one. A 409 can be a request
/// already under way. Only a UUID may become a part of the next address.
pub fn read_answer(status: u16, body: &str) -> Result<MergeSays, String> {
    let unclear =
        || "GitHub didn’t confirm the merge. Check the pull request on GitHub.".to_owned();
    let answer: Value = serde_json::from_str(body).map_err(|_| unclear())?;
    let details = &answer["details"];
    match (status, answer["status"].as_str()) {
        (200, Some("merged")) => Ok(MergeSays::Merged),
        (200, Some("enqueued")) => Ok(MergeSays::InTheQueue),
        (200, Some("pending")) | (202 | 409, _) if details["uuid"].is_string() => {
            let id = details["uuid"].as_str().ok_or_else(unclear)?;
            let uuid = uuid::Uuid::parse_str(id).map_err(|_| unclear())?;
            Ok(MergeSays::Waits {
                uuid: uuid.to_string(),
            })
        }
        (200, Some("failed")) | (400..=499, _) => {
            let message = details["message"]
                .as_str()
                .or_else(|| answer["message"].as_str());
            Ok(MergeSays::Refused(
                message.unwrap_or("GitHub refused the merge.").into(),
            ))
        }
        _ => Err(unclear()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_remote_is_one_github_repository() {
        for address in [
            "git@github.com:a/b.git",
            "https://github.com/a/b\n",
            "ssh://git@github.com/a/b.git/",
        ] {
            assert_eq!(github_origin(address), Some("a/b"));
        }
        for address in [
            "git@github.com:a/..",
            "https://github.com/a/b\nother",
            "git@github.com:a/b/c",
            "a/b",
        ] {
            assert_eq!(github_origin(address), None);
        }
    }

    #[test]
    fn the_answer_of_a_merge_never_supplies_an_address() {
        let id = "630b9d5e-3f2a-4f7e-8b0c-2d5f9a8c1e42";
        let pending = json!({"status": "pending", "details": {"uuid": id}}).to_string();
        for code in [200, 202, 409] {
            assert_eq!(
                read_answer(code, &pending),
                Ok(MergeSays::Waits { uuid: id.into() })
            );
            assert!(read_answer(code, &pending.replace(id, "../others")).is_err());
        }
        assert_eq!(
            read_answer(200, r#"{"status":"enqueued"}"#),
            Ok(MergeSays::InTheQueue)
        );
        assert_eq!(
            read_answer(200, r#"{"status":"merged"}"#),
            Ok(MergeSays::Merged)
        );
        assert_eq!(
            read_answer(
                200,
                r#"{"status":"failed","details":{"message":"Changed"}}"#
            ),
            Ok(MergeSays::Refused("Changed".into()))
        );
        assert!(read_answer(500, r#"{"status":"merged"}"#).is_err());
    }
}
