//! Pull requests on GitHub, and how the link to GitHub is doing.
//!
//! Whoever opened a pull request wrote its title and the name of its branch, so both are
//! texts from outside. Only `PullView` has them.

use serde::{Deserialize, Serialize};

use crate::Ms;

/// How a pull request is tied to one issue. When words disagree, the last kind in
/// this order wins, so a weaker promise always holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PullKind {
    Finishes,
    Part,
    Related,
    Not,
}

impl PullKind {
    pub const ALL: [Self; 4] = [Self::Finishes, Self::Part, Self::Related, Self::Not];

    /// The one word for it, as it is stored and sent.
    pub fn word(self) -> &'static str {
        match self {
            Self::Finishes => "finishes",
            Self::Part => "part",
            Self::Related => "related",
            Self::Not => "not",
        }
    }
}

/// How far along a pull request is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PullState {
    Draft,
    /// It is open, and ready to be looked at.
    Open,
    /// Into whatever branch that was.
    Merged,
    /// It was closed and not merged.
    Closed,
}

impl PullState {
    pub const ALL: [PullState; 4] = [
        PullState::Draft,
        PullState::Open,
        PullState::Merged,
        PullState::Closed,
    ];

    /// The one word for it, as it is stored and sent.
    pub fn word(self) -> &'static str {
        match self {
            PullState::Draft => "draft",
            PullState::Open => "open",
            PullState::Merged => "merged",
            PullState::Closed => "closed",
        }
    }
}

/// A pull request as a row or a card shows it. Nothing in it was written by somebody outside.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullMark {
    /// The repository, such as `somebody/something`.
    pub repo: String,
    pub number: u32,
    pub state: PullState,
    /// It comes from a copy of the repository, so anybody can have opened it. It moves
    /// nothing until it is merged.
    pub from_outside: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub status: Option<PullStatus>,
}

/// A pull request as its issue shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullView {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub work: Option<PullWork>,
    pub repo: String,
    pub number: u32,
    pub state: PullState,
    pub from_outside: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub status: Option<PullStatus>,
    /// Always a text from outside.
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub details: Option<PullDetails>,
    /// The same.
    pub branch: String,
    /// Where it is on GitHub. Nonlinear makes this from the repository and the number, and
    /// takes no address from outside.
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub linked: Option<Vec<String>>,
}

impl PullView {
    /// One sentence about it for an agent, and what its title comes after. The title itself is
    /// from outside, so it is quoted below this.
    pub fn label(&self) -> String {
        let is = match self.state {
            PullState::Draft => "is a draft",
            PullState::Open => "is open",
            PullState::Merged => "was merged",
            PullState::Closed => "was closed without being merged",
        };
        let from = match self.from_outside {
            true => ", from a copy of it,",
            false => "",
        };
        let PullView { repo, number, .. } = self;
        format!("Pull request {number} of {repo}{from} {is}. Its title")
    }
}

/// How the link to GitHub is doing. Nothing of it is in the database.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct GitHubNow {
    pub gh: GhState,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub allowance: Option<GitHubAllowance>,
    /// The repositories of all teams, each once, by name.
    pub repos: Vec<RepoNow>,
}

/// How GitHub's own program `gh` is doing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum GhState {
    Fine,
    /// It isn't on this Mac.
    NotThere,
    /// It is, and nobody is signed in to it.
    NotSignedIn,
    /// GitHub hasn't answered since then. It is tried again by itself.
    Away {
        since: Ms,
    },
    /// GitHub wants to be left alone until then.
    Waits {
        until: Ms,
    },
    /// This copy of Nonlinear asks GitHub nothing: a backup that is looked into, one to
    /// practice in, or one that wasn't given the program.
    Off,
}

/// A linked repository.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RepoNow {
    /// As its teams have it.
    pub name: String,
    /// When GitHub last answered about it since Nonlinear started.
    pub looked_at: Option<Ms>,
    /// GitHub doesn't know it under this name, or gives another repository, or whoever is
    /// signed in can't open it.
    pub gone: bool,
    /// What is wrong with this one, for a person, though there are answers about others: there is
    /// none about it, and it is asked for again by itself, or some pull requests may be missing.
    pub trouble: Option<String>,
}

/// A repository that the owner can link.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RepoChoice {
    /// Such as `somebody/something`.
    pub name: String,
    pub private: bool,
    /// When somebody last pushed to it, if ever.
    pub pushed_at: Option<Ms>,
}

/// No text from outside goes on the board or into the history.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullStatus {
    pub verdict: PullVerdict,
    pub reasons: Vec<String>,
    pub passed: u32,
    pub running: u32,
    pub failed: u32,
    pub open_conversations: u32,
    pub conversations_complete: bool,
    pub checks_complete: bool,
    pub total: u32,
    pub looked_at: Ms,
    pub valid_until: Ms,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PullVerdict {
    Clean,
    Blocked,
    Waiting,
    Unknown,
}

/// Check names, paths and reviewer logins are always outside text.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullDetails {
    pub checks: Vec<PullCheck>,
    pub threads: Vec<PullThread>,
    pub requested_by: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub comments: Option<u32>,
    pub other_comments: Option<u32>,
    pub last_comment_at: Option<Ms>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullCheck {
    pub name: String,
    pub result: CheckResult,
    pub duration: Option<Ms>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub job: Option<(String, String)>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CheckResult {
    Passed,
    Failed,
    Running,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullThread {
    pub path: Option<String>,
    pub line: Option<u32>,
    pub outdated: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct GitHubAllowance {
    pub limit: u32,
    pub remaining: u32,
    pub used_here: u32,
    pub share: u32,
    pub reset_at: Ms,
}

impl PullView {
    /// The same facts in a brief, a view and the notice after a command.
    pub fn standing(&self, now: Ms) -> String {
        let unknown = match self.state {
            PullState::Merged | PullState::Closed => return String::new(),
            PullState::Draft => "Draft. Check results unknown.",
            PullState::Open => "Merge status unknown.",
        };
        let Some(status) = &self.status else {
            return unknown.into();
        };
        let mut says = status.standing(now, self.details.as_ref());
        if let Some(work) = &self.work
            && work.counts
            && work.into_default
            && matches!(work.kind, PullKind::Part | PullKind::Finishes)
            && !self.from_outside
            && status.verdict == PullVerdict::Clean
            && (status.looked_at..=status.valid_until).contains(&now)
        {
            if work.waiting {
                says.push_str(" Wait for the blocking pull request to merge.");
            } else {
                says.push_str(&work.who.next_step(self.number, work.approved));
            }
        }
        says
    }
}

impl PullStatus {
    pub fn standing(&self, now: Ms, details: Option<&PullDetails>) -> String {
        let status = self;
        let age = now.saturating_sub(status.looked_at);
        let ago = if age < 0 {
            "Last check time unknown".into()
        } else if age < 60_000 {
            format!("Checked {} sec ago", age / 1000)
        } else {
            format!("Checked {} min ago", age / 60_000)
        };
        if age < 0 || now > status.valid_until {
            return format!("Current status unknown. {ago}.");
        }
        let mut text = match status.verdict {
            PullVerdict::Clean => "Ready to merge".to_owned(),
            _ => status.reasons.join(". "),
        };
        text.push_str(&format!(". {ago}."));
        if let Some(count) = details.and_then(|d| d.other_comments).filter(|n| *n > 0) {
            let noun = if count == 1 { "comment" } else { "comments" };
            text.push_str(&format!(
                " Nonlinear can’t judge the {count} other {noun}. Read them on GitHub."
            ));
        }
        if status.verdict != PullVerdict::Unknown
            && let Some(details) = details
        {
            let failed: Vec<_> = details
                .checks
                .iter()
                .filter(|check| check.result == CheckResult::Failed)
                .map(|check| match &check.job {
                    Some((job, _)) => format!("{} (job {job})", check.name),
                    None => check.name.clone(),
                })
                .collect();
            if !failed.is_empty() {
                text.push_str(&format!(
                    "\nFailed checks on GitHub:\n{}",
                    crate::quoted_from(&failed.join("\n"), true)
                ));
            }
        }
        text
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum MergeWho {
    Agent,
    AfterYes,
    Owner,
}

impl MergeWho {
    pub fn next_step(self, number: u32, approved: bool) -> String {
        match self {
            Self::Owner => " The owner merges it.".into(),
            Self::AfterYes if !approved => {
                " Waiting for the owner’s approval of this commit.".into()
            }
            _ => format!(" To merge it, run `non merge {number}`."),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum MergeHow {
    Merge,
    Squash,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MergeRules {
    pub who: MergeWho,
    pub how: MergeHow,
    pub no_checks: bool,
    pub on_pull: OnPull,
    /// None means keep looking until GitHub has a result.
    pub wait_hours: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OnPull {
    pub draft: OpenMove,
    pub open: OpenMove,
    pub merged: MergedMove,
}

impl Default for OnPull {
    fn default() -> Self {
        Self {
            draft: OpenMove::Leave,
            open: OpenMove::Review,
            merged: MergedMove::Done,
        }
    }
}

/// An unmerged PR can move work along, never settle it or end a claim.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum OpenMove {
    Leave,
    Progress,
    Review,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum MergedMove {
    Leave,
    NeedsCheck,
    /// Only after the checks and all the proof required by the issue.
    Done,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullWork {
    // The owner returns this mark of the exact merge shown in the window.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub target: Option<String>,
    /// When the current claimant acknowledged this verdict in this run.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub told_at: Option<Ms>,
    pub into_default: bool,
    pub default_branch: String,
    pub waiting: bool,
    pub id: i64,
    pub commit: String,
    pub approved: bool,
    pub kind: PullKind,
    pub trusted: bool,
    pub who: MergeWho,
    pub author_id: Option<String>,
    pub login: Option<String>,
    pub viewer: bool,
    pub counts: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WorkRepo {
    pub name: String,
    pub public_title: bool,
    pub folders: Vec<String>,
    pub trust_push: bool,
    pub remove_branch: bool,
    pub trusted: Vec<TrustedAuthor>,
    pub suggestions: Vec<String>,
    pub quiet_hours: Option<u32>,
    pub disposable: Vec<String>,
    pub lock_files: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct GitPage {
    pub issue: String,
    // A pull and the mark of its links when opening the approval question.
    pub preview: Option<(i64, String)>,
    pub search: String,
    pub offset: u32,
    pub limit: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullChoice {
    pub repo: String,
    pub number: u32,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct GitWork {
    pub rules: MergeRules,
    pub repos: Vec<WorkRepo>,
    pub pulls: Vec<PullChoice>,
    pub links: Vec<(i64, String, PullKind)>,
    #[serde(default)]
    pub unreadable: Vec<String>,
    #[serde(default)]
    pub protected: Vec<String>,
    pub total: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct StartPlace {
    pub branch: String,
    pub folder: String,
    pub private: bool,
    pub started: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TrustedAuthor {
    pub author_id: String,
    pub login: String,
}

/// An overlap the owner can settle. A changed path comes from GitHub.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SharedWork {
    pub issue: String,
    pub repo: String,
    pub files: Vec<SharedPath>,
    pub waiting_for: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SharedPath {
    pub path: String,
    pub here: bool,
    pub there: bool,
}

/// A snapshot requested by the owner's window only. All words are from GitHub.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullReview {
    pub id: String,
    pub viewer: String,
    pub private: bool,
    pub head: String,
    pub base: String,
    /// Common ancestor used for the left side of the diff.
    pub before: String,
    pub at: Ms,
    pub files: Vec<ReviewFile>,
    pub threads: Vec<ReviewThread>,
    pub reviews: Vec<ReviewPost>,
    pub checks: Vec<PullCheck>,
    pub previews: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ReviewFile {
    pub path: String,
    pub was: Option<String>,
    pub version: String,
    pub additions: u32,
    pub deletions: u32,
    pub hidden: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ReviewThread {
    pub id: String,
    // The location and conversation shown when the review was opened.
    pub version: String,
    pub path: String,
    pub side: crate::CodeSide,
    pub from: Option<u32>,
    pub to: Option<u32>,
    pub resolved: bool,
    pub outdated: bool,
    pub hunk: Option<String>,
    pub comments: Vec<ReviewPost>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ReviewPost {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub anchor: Option<String>,
    pub id: String,
    pub author: Option<String>,
    pub bot: bool,
    pub mine: bool,
    pub at: Ms,
    pub body: String,
    pub state: Option<String>,
}

/// Only the window can propose these. They stay local until the Mac shows the whole batch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewBatch {
    pub pull: i64,
    pub head: String,
    pub base: String,
    pub viewer: String,
    pub body: Option<ReviewDraft>,
    pub replies: std::collections::BTreeMap<String, ReviewDraft>,
    pub resolve: std::collections::BTreeMap<String, ReviewResolution>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewResolution {
    // A reopened thread can be marked again with a new choice.
    pub from: String,
    pub version: String,
}

/// For a new post the window keeps an identity in the unused draft baseline.
/// A deliberately new reply can say the same thing as one sent earlier.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ReviewDraft {
    pub from: String,
    pub text: String,
}

/// From the last regular look. The queue never asks GitHub for conversations.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct QueuePull {
    pub group: QueueGroup,
    pub pull: i64,
    pub head: String,
    pub title: String,
    pub url: String,
    pub mark: PullMark,
    pub threads: u32,
    pub conflict: bool,
    pub holds_up: u32,
    pub issues: Vec<QueueIssue>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct QueueIssue {
    pub id: String,
    pub title: String,
    pub agent: Option<String>,
    pub outside: bool,
}

/// Filter and order the whole queue before taking a page. A link can open a
/// single pull even when its row would be many pages away.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct QueuePage {
    pub queue: bool,
    pub filter: Option<QueueFilter>,
    pub pull: Option<i64>,
    pub offset: u32,
    pub limit: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum QueueFilter {
    Clean,
    Failed,
    Threads,
    Conflict,
    Draft,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum QueueGroup {
    Clean,
    Blocked,
    Waiting,
    Unknown,
    Draft,
    Merged,
    Closed,
    Unlinked,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct QueueRows {
    pub rows: Vec<QueuePull>,
    pub total: usize,
    pub filters: std::collections::BTreeMap<QueueFilter, usize>,
    pub groups: std::collections::BTreeMap<QueueGroup, usize>,
    pub checked: Option<Ms>,
    pub valid_until: Option<Ms>,
}
