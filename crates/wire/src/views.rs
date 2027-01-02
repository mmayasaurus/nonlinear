//! What is read back.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::{GoneFile, Ms, NameFolder, PullVerdict, PullView, SetFor, WhoChecks};

/// Who checks an agent's work on one issue. It counts at the level "Another agent", and for
/// work that waits for a check at the level "Checks". At the level "You" it is the owner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChecksIt {
    pub who: WhoChecks,
    /// The nearest line that says so.
    pub from: SetFor,
    /// That line in words, as they follow "set for": `the team TST`, `the project Website`,
    /// `the type docs`, or `the type docs in the project Website`.
    pub set_for: String,
}

/// Everything about one issue.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct IssueView {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub fields: Option<std::collections::BTreeMap<String, crate::Filled>>,
    pub status_outside: bool,
    pub project_outside: bool,
    /// In the order of labels.
    pub labels_outside: Vec<bool>,
    pub creator_is_person: bool,
    /// Such as `ABC-12`.
    pub id: String,
    /// The team's prefix.
    pub team: String,
    pub title: String,
    pub description: String,
    #[serde(rename = "type")]
    pub kind: Option<String>,
    pub area: Option<String>,
    pub status: String,
    pub status_kind: String,
    /// Why it is stuck.
    pub stuck: Option<String>,
    pub stuck_at: Option<Ms>,
    /// Who said why.
    pub stuck_by: Option<String>,
    pub priority: u8,
    /// It is there too while its team hides estimates.
    pub estimate: Option<f64>,
    /// The estimate as the team writes it, such as `L`. None while the team hides estimates.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub size: Option<String>,
    /// While a vote on the estimate runs: how many of those asked have voted, and how many they
    /// are. `Op::Votes` has the rest.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub voted: Option<(u32, u32)>,
    pub starts_on: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub cycle: Option<i64>,
    /// The number on the team's calendar.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub cycle_number: Option<i64>,
    pub began_at: Option<Ms>,
    pub due_on: Option<String>,
    pub project: Option<i64>,
    /// A milestone of that project.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub milestone: Option<crate::MilestoneName>,
    /// The parent issue's ID.
    pub parent: Option<String>,
    pub labels: Vec<String>,
    pub claim: Option<ClaimView>,
    /// The agent that it waits for, as long as nobody has it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub next_for: Option<NextFor>,
    /// It is in review and nobody has it.
    pub needs_owner: bool,
    pub owners: Vec<String>,
    /// The open issues that block this one.
    pub blocked_by: Vec<String>,
    pub done_means: Vec<DoneMeans>,
    /// Oldest first, leaving out the trash.
    pub attachments: Vec<FileView>,
    pub touches: Vec<String>,
    /// The level that applies: `checks`, `agent` or `owner`.
    pub proof_level: String,
    /// The level that was chosen for this issue. None if its team's rules decide.
    pub own_proof_level: Option<String>,
    /// Nobody but the owner can accept the work, by that level or because only the owner
    /// checks an agent's work here.
    pub owner_accepts: bool,
    /// Who checks an agent's work on this issue, and which line of its team's setting says so.
    pub who_checks: ChecksIt,
    /// Who passed the work in the same run, while that check waits for the owner.
    pub waiting_check_by: Option<String>,
    pub outside: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub reactions: Option<Vec<crate::Reaction>>,
    pub comments: Vec<CommentView>,
    /// The one saved last, then up to four before it that say something, the
    /// newest first.
    pub handoffs: Vec<Handoff>,
    /// Every question asked about it, answered or not, oldest first.
    pub asks: Vec<AskView>,
    /// One of them is open.
    pub waiting: bool,
    pub branch_name: String,
    /// Every other issue this one is tied to, finished ones too.
    pub links: Vec<Link>,
    /// All its pull requests: those of the repository itself first, and then by number, the
    /// highest first.
    #[serde(default)]
    pub pulls: Vec<PullView>,
    pub created_by: String,
    /// Who wrote the description as it is now, if that isn't whoever filed it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub described_by: Option<String>,
    pub created_at: Ms,
    pub updated_at: Ms,
    pub finished_at: Option<Ms>,
    pub status_since: Ms,
    // The first 50 issues that name this one, excluding explicit relations.
    #[serde(default)]
    pub named_in: Vec<NamedIn>,
    #[serde(default)]
    pub named_in_total: u32,
    // How many of those count as related.
    #[serde(default)]
    pub related_by_name: u32,
}

/// A web address on an issue, separate from ties between issues.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WebLink {
    pub id: i64,
    pub url: String,
    pub title: String,
    pub subtitle: Option<String>,
    pub author: String,
    pub at: Ms,
    pub outside: bool,
}

/// One issue that names another, however many times it says so.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NamedIn {
    pub id: String,
    pub title: String,
    pub status: String,
    pub status_kind: String,
    pub status_outside: bool,
    pub times: u32,
    pub outside: bool,
    pub related: bool,
}

/// Another issue that this one is tied to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Link {
    pub status_outside: bool,
    pub status_kind: String,
    /// `parent`, `child`, `blocked_by`, `blocks`, `related`, `duplicate_of` or
    /// `duplicated_by`.
    pub kind: String,
    /// The other issue's ID.
    pub issue: String,
    pub title: String,
    pub status: String,
    pub open: bool,
    pub outside: bool,
}

/// Who has an issue at the moment.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ClaimView {
    pub crew: String,
    pub kind: String,
    pub since: Ms,
    pub last_heard: Ms,
    /// Its program may be running, but nothing else has moved for a long time.
    pub running_quiet: bool,
    /// When the claim ends by itself, if no sign of its agent comes before. Each sign moves
    /// it on: by 30 minutes for an agent that is heard from wherever it works, by 2 hours for
    /// one that only its commands show. So `ends_at` less `last_heard` is how long it lasts
    /// without a sign. Like `last_heard`, this changes without an event.
    #[serde(default)]
    pub ends_at: Ms,
}

/// What Nonlinear makes of something that was said about a run.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Reported {
    /// Whether it knows this run. If not, nothing was done, and what else comes with
    /// the answer is for another run of the same agent.
    pub known: bool,
    /// After a start, what the agent has claimed. When it is about to stop, what it
    /// should leave a handoff for, each only once.
    pub issues: Vec<HeldIssue>,
}

/// An issue that somebody has claimed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HeldIssue {
    /// The issue's ID.
    pub id: String,
    pub title: String,
    /// Somebody outside wrote the title.
    pub outside: bool,
    /// The name of the crew member who has it.
    pub crew: String,
    /// It is claimed to check the work, not to do it.
    pub check: bool,
    /// When that claim began. With `crew` this is the `Had` that says which claim was shown.
    pub since: Ms,
}

/// Another issue that touches some of the same files.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Overlap {
    pub issue: String,
    pub files: Vec<String>,
    /// The overlap includes a path reported by GitHub.
    #[serde(default)]
    pub real: bool,
    /// Somebody outside wrote one of the two issues, so the files may be their words.
    pub outside: bool,
}

/// What the last one on an issue left for the next.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Handoff {
    pub tried: String,
    pub works: String,
    pub next: String,
    pub branch: Option<String>,
    /// Why the agent let go of the issue, if it said so when it did, or who moved it away
    /// from the agent and where to.
    pub reason: Option<String>,
    pub automatic: bool,
    pub at: Ms,
    /// Who left it. An automatic one is the agent's whose claim ended.
    pub by: String,
    /// When whoever had the claim was last heard from, if it came with one.
    pub last_heard: Option<Ms>,
}

/// One line of what "done" means for an issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct DoneMeans {
    /// Its number, which it keeps when it is moved or gets other words. A proof names a
    /// line by its place instead, counted from 1.
    pub id: i64,
    pub text: String,
    /// Who wrote that text, if that isn't whoever filed the issue.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub written_by: Option<String>,
    pub met_at: Option<Ms>,
    pub proof: Option<String>,
    /// Who proved it.
    pub by: Option<String>,
    /// The file that proves it, unless that is in the trash.
    pub attachment: Option<AttachmentView>,
    /// That file, if it is.
    #[serde(default)]
    pub gone_file: Option<GoneFile>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CommentView {
    pub author_is_person: bool,
    pub id: i64,
    /// Where a verdict came from, if the agent, run or folder was the same as for the work.
    pub check_mark: Option<String>,
    pub author: String,
    pub kind: String,
    pub body: String,
    /// Written by someone other than the owner or the crew.
    pub outside: bool,
    pub at: Ms,
    /// When its words were changed last. The history has those from before.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub edited_at: Option<Ms>,
    /// The file that came with it, unless that is in the trash.
    pub attachment: Option<AttachmentView>,
    /// That file, if it is.
    #[serde(default)]
    pub gone_file: Option<GoneFile>,
}

/// A file as what mentions it shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AttachmentView {
    pub id: i64,
    pub name: String,
    /// The version that was meant.
    pub version: u32,
    /// The attachment's newest version by now.
    pub newest: u32,
    /// The name is from somebody outside.
    pub outside: bool,
}

/// One version of an attachment, for whoever only knows the attachment's number.
/// `outside` says whether the name came from outside.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AttachedFile {
    /// The ID of the issue that it is on. Empty if it is on a page.
    pub issue: String,
    /// The number of a page that it is on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub page: Option<i64>,
    pub name: String,
    pub version: u32,
    /// The attachment's newest version by now.
    pub newest: u32,
    pub size: u64,
    /// What `GET /v1/blobs/{sha}` takes.
    pub sha: String,
    pub outside: bool,
}

/// An attachment of an issue, with everything it has held.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FileView {
    pub id: i64,
    pub name: String,
    /// The name is from somebody outside: they added the file, or the issue is theirs.
    pub outside: bool,
    /// Newest first.
    pub versions: Vec<VersionView>,
}

/// One version of an attachment.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct VersionView {
    pub author_is_person: bool,
    pub version: u32,
    /// What `blob_path` takes.
    pub sha: String,
    pub size: u64,
    pub author: String,
    pub at: Ms,
}

/// A question as it is read back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AskView {
    pub id: i64,
    /// The issue's ID. One of Nonlinear's own notices has none.
    pub issue: Option<String>,
    /// Who asked.
    pub crew: Option<String>,
    pub question: String,
    pub choices: Vec<String>,
    pub pick: Option<String>,
    /// Why the agent would choose that.
    pub reason: Option<String>,
    /// What the agent is doing while it waits.
    pub meanwhile: Option<String>,
    pub asked_at: Ms,
    /// Empty while the question is open.
    pub answer: Option<String>,
    pub answered_at: Option<Ms>,
    /// The agent that passed the answer on. Empty for the owner's own.
    pub reported_by: Option<String>,
    /// When the owner last rejected a reported answer to it.
    pub reopened_at: Option<Ms>,
    /// The question is whether the name in the file of this folder counts. Then it has no issue
    /// and nobody asked it, as a notice, but it has `choices`, and only the owner answers it, with
    /// one of them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub folder: Option<NameFolder>,
    /// Nonlinear closed it itself, because what it was about is over. Then `answer` is
    /// what Nonlinear says to that, and nothing that the owner said.
    #[serde(default)]
    pub closed_itself: bool,
    /// Who said that it isn't needed any more: `owner`, or the agent that asked. Then `answer`
    /// only says that, and the owner never answered.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub withdrawn_by: Option<String>,
}

/// An issue waits for this agent, which wasn't on shift when the owner gave it the issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NextFor {
    pub crew: String,
    pub since: Ms,
}

/// What an agent hasn't heard: what became of its questions, which of its issues have
/// another ID now, and what the owner did about an issue that it has or had.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Notice {
    /// Screen versions the owner changed by hand, for their designer.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub screens: Vec<i64>,
    /// What the owner picked on a canvas, by the event, for whoever made one of the ideas.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub picks: Vec<i64>,
    /// Claim and the change that brought a shared path to its attention.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub overlaps: Vec<(i64, i64)>,
    /// Claim, repository, pull request and the observation that was delivered.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub pulls: Vec<(i64, i64, u32, Ms, PullVerdict)>,
    /// A note and the last reply heard, or zero for the original note.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub notes: Vec<(i64, i64)>,
    /// Triage comments to acknowledge after the reply arrives.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub triage: Vec<i64>,
    /// Issue and revision of each review waiting for this agent.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub reviews: Vec<(i64, i64)>,
    /// Positive numbers acknowledge invitations, negative numbers summary requests.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub votes: Vec<i64>,
    /// The owner's rules that it tells, each with its version. Zero if the rule doesn't
    /// count for the agent any more.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rules: Vec<(i64, i64)>,
    /// One line for the agent. Empty if the answer that it comes with says all of it
    /// already: then it is only there to be marked as heard.
    pub line: String,
    /// The questions the line is about.
    pub asks: Vec<NoticeAsk>,
    /// The issues that it is about because they went to another team.
    #[serde(default)]
    pub moves: Vec<NoticeMove>,
    /// What else it is about: an issue that the agent was given, a comment of the owner's
    /// on one that it has, and a claim that it lost.
    #[serde(default)]
    pub news: Vec<NoticeNews>,
    /// Negative numbers acknowledge a reminder, never the first delivery.
    #[serde(default)]
    pub rooms: Vec<i64>,
    #[serde(default)]
    pub from_owner: bool,
    // Saved changes in the work folder, acknowledged with the rest of this notice.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub code: Vec<i64>,
    // Acknowledges the stop for this shift alone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub stop: Option<i64>,
}

/// One thing in a notice that is about a claim of the agent's.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NoticeNews {
    /// The claim's number.
    pub claim: i64,
    /// The owner gave the agent this issue.
    #[serde(default)]
    pub given: bool,
    /// The newest comment of the owner's that is told about.
    #[serde(default)]
    pub comment: Option<i64>,
    /// The claim ended, and not by the agent's own doing.
    #[serde(default)]
    pub ended: bool,
}

/// An issue that an agent has and that went to another team.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NoticeMove {
    /// The claim's number.
    pub claim: i64,
    /// The event of the last move that is told about.
    pub event: i64,
}

/// One question in a notice.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NoticeAsk {
    /// The question's number.
    pub ask: i64,
    /// When it was answered or reopened, which is the change told about.
    pub changed_at: Ms,
}

/// What an agent gets back for a claim.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ClaimReply {
    /// The claim's number.
    pub claim: i64,
    /// `work`, or `check` for an issue that needs one.
    pub kind: String,
    /// It had the issue before it asked.
    pub already_yours: bool,
    /// Only the session returning to its own claim gets its recorded worktree.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub worktree: Option<crate::StartPlace>,
    pub overlaps: Vec<Overlap>,
    /// As the issue shows them: the one saved last comes first.
    pub handoffs: Vec<Handoff>,
    /// The IDs of the issues it had and has now let go, because it has its own
    /// open question on each and has taken this one instead.
    pub let_go: Vec<String>,
    /// The name of the issue's project if it is paused when the agent asks.
    /// The agent may already have the issue when the owner pauses the project.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub paused_project: Option<String>,
    // Left out unless a pass from this run will still need the owner's check.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pass_waits: bool,
    #[serde(default)]
    pub paused_project_outside: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Next {
    #[serde(default)]
    pub nearly: bool,
    /// What the agent may claim, in the usual order.
    pub items: Vec<NextItem>,
    pub held: Option<HeldForOwner>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HeldForOwner {
    pub waiting: u32,
    /// What this session already has and can go on with.
    pub still_open: Vec<crate::IssueRow>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub paused: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NextItem {
    pub why: NextKind,
    pub issue: IssueView,
    /// As a claim would report them. None for a check, which changes no files.
    pub overlaps: Vec<Overlap>,
    /// The owner keeps it for whoever asks.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<bool>"))]
    pub kept: bool,
    // Who asked the question that brought this issue to the top.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub asked_by: Option<String>,
}

/// A project as somebody needs it who wants to put an issue into it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProjectLine {
    pub outside: bool,
    /// The number that `NewIssue` and an edit take.
    pub id: i64,
    /// The prefix of its team.
    pub team: String,
    pub name: String,
    /// `planned`, `started`, `paused`, `completed` or `canceled`.
    pub state: String,
    /// How many of its issues are open.
    pub open: u32,
    /// What its last update says. Nothing if there is none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub health: Option<crate::ProjectHealth>,
}

/// Why an issue is offered, in the order they come.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum NextKind {
    /// A question on it was answered and nobody has had it since.
    Answered,
    /// Somebody's work waits to be checked.
    Check,
    Work,
}

/// Where an issue went when somebody said it was done, or checked it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    /// It is finished.
    Done,
    /// It isn't yet. The level says who it waits for: `agent` or `owner`.
    NeedsCheck {
        level: String,
    },
    WaitsForMerge {
        pull: String,
    },
    /// Its check failed, and it is back in To do.
    SentBack,
}

/// What attaching made of a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Attached {
    /// The attachment's number.
    pub id: i64,
    /// The version that holds the content.
    pub version: u32,
    /// The name as it is stored, which is how it was first spelled.
    /// `outside` says whether this name came from outside.
    pub name: String,
    #[serde(default = "unmarked_name")]
    pub outside: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub joined_with: Option<u32>,
}

// A saved reply from before the mark was added can't vouch for the name.
fn unmarked_name() -> bool {
    true
}

/// Something that was found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Hit {
    pub by_person: bool,
    /// `issue`, `comment`, `file`, `decision`, `learned` or `rule`.
    pub kind: String,
    /// The issue's ID, also for a comment and for a file. The row's number for the others.
    pub id: String,
    /// The issue's title, or the start of the fact.
    pub title: String,
    /// The words around what was found. For a file it is the file's name.
    pub snippet: String,
    /// Some of what it shows was written by someone outside.
    pub outside: bool,
    /// Who filed the issue, or wrote the comment or the fact. For a file, who added its
    /// newest version.
    pub by: String,
    /// Everybody who wrote some of what `snippet` shows. In an issue that needn't be who
    /// filed it.
    pub authors: Vec<String>,
    /// A decision that an agent passed on, which the owner hasn't confirmed.
    pub reported: bool,
    /// When: an issue was last changed, a comment or a fact was written, the newest version
    /// of a file was added.
    #[serde(default)]
    pub at: Ms,
    /// Where it was found. In an issue: `id` if the words were its ID, or `title`,
    /// `description` or `done_means`, whichever has the most of the words. For the others
    /// what they are: `comment`, `resolution`, `proof`, `file` or `fact`.
    #[serde(default)]
    pub place: String,
    /// The number of the project: that of the issue, or the one in which a fact counts.
    #[serde(default)]
    pub project: Option<i64>,
    /// The comment's number, to lead to it on its issue.
    #[serde(default)]
    pub comment: Option<i64>,
    /// The file's number, as `open_file` takes it, and how many versions it has.
    #[serde(default)]
    pub file: Option<i64>,
    #[serde(default)]
    pub versions: Option<u32>,
}

/// A copy of the database that was checked when it was made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Snapshot {
    /// When it was made, to the second, as its name says.
    pub at: Ms,
    /// The folder it is in.
    pub dir: PathBuf,
    /// The size of its database. Attachments aren't counted: all snapshots in a
    /// backup folder share them.
    pub bytes: u64,
}

/// Who is asking, as the server knows them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Me {
    pub role: Role,
    /// A crew member's number, its name and its model family.
    pub crew: Option<i64>,
    pub name: Option<String>,
    pub family: Option<String>,
    /// The prefixes of the teams a crew member works in. None at all means every
    /// team, unless there are some in the trash.
    pub teams: Vec<String>,
    /// Those of its teams that are in the trash. If it has no others, it can work nowhere.
    #[serde(default)]
    pub teams_in_trash: Vec<String>,
    /// The session that the request comes from.
    pub session: Option<Shift>,
    /// What the agents call the owner, if the owner has said so. For everybody who asks,
    /// because the owner is the same for all of them.
    #[serde(default)]
    pub owner_name: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Owner,
    Crew,
    /// May look, and change nothing.
    ReadOnly,
}

/// A session: one run of an agent program in one place.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Shift {
    pub id: String,
    pub program: String,
    pub folder: PathBuf,
    pub worktree: Option<PathBuf>,
    pub since: Ms,
}

/// A new team's statuses, in order: name, kind, hidden. Rules go by the kind,
/// never the name.
pub const STATUSES: [(&str, &str, bool); 9] = [
    ("Triage", "triage", true),
    ("Backlog", "backlog", false),
    ("To do", "todo", false),
    ("In progress", "progress", false),
    ("In review", "review", false),
    ("Needs a check", "needs_check", false),
    ("Done", "done", false),
    ("Canceled", "canceled", false),
    ("Duplicate", "duplicate", false),
];

pub fn status_word(kind: &str) -> &'static str {
    STATUSES
        .iter()
        .find(|(_, k, _)| *k == kind)
        .map_or("Unknown", |(name, _, _)| *name)
}
