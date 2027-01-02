//! What the window holds: a small row for each issue, what the rows go by, what
//! changed since it last looked, and the history.
//!
//! Each answer says at which event it is, in `at`. Whoever asks from there on
//! with `changes_since` misses nothing.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::{ClaimView, Ms, PullMark, RetiredView};

/// As much of an issue as a list or a card shows.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct IssueRow {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(
        feature = "types",
        ts(
            optional,
            type = "Record<string, string | number | boolean | number[]>"
        )
    )]
    pub fields: Option<std::collections::BTreeMap<String, serde_json::Value>>,
    /// Such as `ABC-12`.
    pub id: String,
    /// The team's prefix.
    pub team: String,
    pub title: String,
    /// The number of a `StatusView` of its team.
    pub status: i64,
    pub status_kind: String,
    /// 1 is urgent, then 2, 3 and 4. 0 is none.
    pub priority: u8,
    #[serde(rename = "type")]
    pub kind: Option<String>,
    pub area: Option<String>,
    /// The number of a `ProjectView`.
    pub project: Option<i64>,
    /// The number of a milestone of that project.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub milestone: Option<i64>,
    /// The parent issue's ID.
    pub parent: Option<String>,
    /// The numbers of its `LabelView`s, the lowest first.
    pub labels: Vec<i64>,
    /// The owner first, then crew by name.
    pub owners: Vec<String>,
    pub claim: Option<ClaimView>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub next_for: Option<crate::NextFor>,
    /// Why it needs a look, in the order of `Flag`.
    pub flags: Vec<Flag>,
    /// How many lines of "done means" are met, and how many there are.
    pub done_means: (u32, u32),
    /// How many issues below it are finished, and how many there are.
    pub children: (u32, u32),
    /// How many attachments it has.
    pub files: u32,
    pub comments: u32,
    /// Its first 10 pull requests: those of the repository itself first, and then by number,
    /// the highest first.
    pub pulls: Vec<PullMark>,
    /// How many pull requests it has, with those that aren't in `pulls`.
    pub pulls_in_all: u32,
    pub starts_on: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub cycle: Option<i64>,
    /// None as well while its team hides estimates.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub estimate: Option<f64>,
    /// When the first claim to work on this issue began.
    pub began_at: Option<Ms>,
    /// All blockers outside the trash, including finished issues.
    #[serde(default)]
    pub blocked_by: Vec<String>,
    /// Such as `2026-12-31`. Whoever shows the row says whether that is over:
    /// it changes at midnight, when nothing else does.
    pub due_on: Option<String>,
    /// Its place in the column of its status, the lowest at the top.
    pub order: f64,
    /// Somebody outside wrote it.
    pub outside: bool,
    /// Who filed it: `owner`, or a crew member's name of today, as in `IssueView`.
    pub created_by: String,
    pub created_at: Ms,
    pub updated_at: Ms,
    pub finished_at: Option<Ms>,
    pub status_since: Ms,
}

/// Why an issue needs a look. One that is finished has none.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Flag {
    /// Somebody said why it is stuck.
    Stuck,
    /// A question on it is open.
    WaitingOnYou,
    /// Its work is finished, only the owner can accept it, and nobody checks it.
    NeedsYourCheck,
    /// It is in review and nobody has it.
    NeedsOwner,
    /// Its agent's program may be running, but nothing has moved for a long time.
    /// Like the time in `ClaimView::last_heard`, this changes without an event.
    RunningQuiet,
    /// These open issues have to be finished first.
    Blocked { by: Vec<String> },
    /// Somebody works on it, and on these too, and they touch the same files.
    SameFiles { with: Vec<String> },
    /// The owner put a flag on it.
    Flagged,
}

/// Which rows to give.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Rows {
    /// Every open issue, and those that were finished in the last 14 days, of the
    /// team with this prefix or of all teams.
    Current { team: Option<String> },
    /// The issues with these IDs, 1,000 at most.
    These(Vec<String>),
    /// The last ones that were finished before this time, or before now, 1,000 at
    /// most. To go on from there, give the earliest `finished_at` among them. Those
    /// that were finished in one moment always come together, so there may be a few
    /// more than `limit`.
    Finished { before: Option<Ms>, limit: u32 },
}

/// Rows, by team and then by number. An issue that is asked for by an ID that it had in
/// another team comes under the one of today. So whoever holds rows takes off all that they
/// ask for anew, and then puts in what came.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RowsPage {
    pub rows: Vec<IssueRow>,
    /// Which of `Rows::These` have no row, as they were asked for: those in the
    /// trash and those that never were.
    pub gone: Vec<String>,
    /// The last event that is in here.
    pub at: i64,
}

/// One of the issues that a request of the owner's made, whatever became of it since.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MadeIssue {
    /// What it is called today.
    pub id: String,
    pub request: Uuid,
    /// The number of the event that `OwnerOp::Undo` takes. All of one request go back together.
    pub event: i64,
    pub now: MadeNow,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum MadeNow {
    There,
    /// By itself or with its team.
    InTrash,
    /// Removed from the trash for good.
    Removed,
}

/// Something that isn't an issue and changes as a whole.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Part {
    Canvases,
    Notes,
    /// With their statuses.
    Teams,
    Projects,
    Labels,
    /// Also who starts and ends a session, and who claims something or lets it go.
    Crew,
    /// What somebody of the crew is called. Everything about an issue has that in it, and
    /// nothing else of the crew.
    Names,
    Brain,
    Pages,
    Asks,
    Inbox,
    Backups,
    /// Without the drafts, which change with each pause while somebody types.
    Prefs,
    Drafts,
    /// What is in it. On how many issues a label in it is can change without this.
    Trash,
    /// How full the AI plans are, and the tokens that were counted. Also whether they are.
    Usage,
    /// Which chats there are, how each is set, and that something was said in one. The words
    /// of an answer come another way while it is written.
    Chats,
    /// Saved views and favorites in the sidebar.
    Views,
    /// Custom fields and their choices.
    Fields,
    /// Which issues the owner has snoozed.
    Snooze,
    Rooms,
    /// Which pages were open lately, in `lately.json`.
    Lately,
    Running,
    /// The looks that were saved, and the owner's own fonts. The look that is on is one of
    /// `Prefs`.
    Looks,
    /// Fresh observations of linked pull requests.
    Pulls,
    /// What agents have to follow.
    Rules,
    /// What agents want to see of a canvas.
    CanvasAsks,
}

impl Part {
    pub const ALL: [Part; 27] = [
        Part::Canvases,
        Part::Notes,
        Part::Teams,
        Part::Projects,
        Part::Labels,
        Part::Crew,
        Part::Names,
        Part::Brain,
        Part::Pages,
        Part::Asks,
        Part::Inbox,
        Part::Backups,
        Part::Prefs,
        Part::Drafts,
        Part::Trash,
        Part::Usage,
        Part::Chats,
        Part::Views,
        Part::Fields,
        Part::Snooze,
        Part::Rooms,
        Part::Lately,
        Part::Running,
        Part::Looks,
        Part::Pulls,
        Part::Rules,
        Part::CanvasAsks,
    ];
}

/// What changed since an event.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Changes {
    /// The last event that is in here.
    pub at: i64,
    /// The IDs of the issues whose rows may be others now, each once. One that is
    /// in the trash by now is named too, and one that went to another team also by the ID
    /// that it had before.
    pub issues: Vec<String>,
    pub parts: Vec<Part>,
    /// The names of the drafts that changed, each once, also of one that was put away. A
    /// window asks for these with `WindowOp::DraftsNamed`. If `parts` names the drafts and
    /// this is empty, nobody can tell which, and all of them have to be asked for.
    #[serde(default)]
    pub drafts: Vec<String>,
    /// The messages and comments that look different since, each once: edited, told, read, or
    /// with another version of their file. New ones aren't named, and neither are those in the
    /// trash: `parts` says both. Nothing if nobody can tell which, and then any may have changed.
    #[serde(default)]
    pub said: Option<Vec<crate::SaidId>>,
    /// More issues changed than are worth naming, or nobody can tell what did. `issues`
    /// is empty then, and all rows have to be asked for anew. `parts` still says which
    /// parts: all of them, if nobody can tell.
    pub too_many: bool,
}

/// What the rows go by, and what the owner chose. The trash is left out.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Basics {
    /// By prefix.
    pub teams: Vec<TeamView>,
    pub projects: Vec<ProjectView>,
    pub labels: Vec<LabelView>,
    /// By name.
    pub crew: Vec<CrewView>,
    /// Those who aren't in the crew any more, whoever retired last first.
    pub retired: Vec<RetiredView>,
    /// Without the drafts: see `WindowOp::Drafts`.
    pub prefs: BTreeMap<String, Value>,
    /// The names of what the owner chose and can't be read any more: Nonlinear only
    /// writes JSON there. They are left out of `prefs`, and the window says so.
    #[serde(default)]
    pub unread: Vec<String>,
    /// What the agents call the owner, if the owner has said so. It stands in the owner's
    /// own line of the crew. `owner` still means the owner wherever somebody is named.
    pub owner_name: Option<String>,
    pub copy: CopyKind,
    /// The last event that is in here.
    pub at: i64,
}

/// Something that the owner has begun to write in the window, and that isn't sent yet.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct DraftView {
    /// The name that it is kept under, which begins with `draft.`.
    pub key: String,
    pub value: Value,
    /// When it was saved last.
    pub at: Ms,
}

/// What kind of copy of Nonlinear's data this is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CopyKind {
    /// The real one.
    Everyday,
    Test,
    /// A backup from this time, opened to look into. That is always a copy of the backup, as
    /// `restore_into` makes one, in a folder that is only there for looking, and never the
    /// backup itself. Nothing of Nonlinear's in it is changed, but whoever opens it leaves
    /// something there all the same: SQLite its own files and a note in the database, and the
    /// server its lock and where it is. The copies of attachments that the owner opens lie in
    /// there too, and those that nobody touched go again.
    Backup {
        of: Ms,
    },
    /// One to try things out in, made at this time.
    Practice {
        since: Ms,
        filled: crate::PracticeFrom,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TeamView {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub cycles: Option<crate::CycleSettings>,
    /// ID, number within the team and whether the cycle has ended.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub cycle_choices: Option<Vec<(i64, i64, bool)>>,
    /// Without it they are off.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub estimates: Option<crate::Estimates>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub reviewers: Option<crate::Reviewers>,
    pub id: i64,
    pub prefix: String,
    pub name: String,
    /// In the order that the team has them.
    pub statuses: Vec<StatusView>,
    /// How much proof each type of issue needs: `checks`, `agent` or `owner`. `*`
    /// is every other type.
    pub proof_rules: BTreeMap<String, String>,
    /// Who checks an agent's work. The team's own line comes first and is always there. Then
    /// what is set for a type of work, and then for a project and for a type in it, without the
    /// projects in the trash.
    pub who_checks: Vec<WhoChecksLine>,
    /// The repositories that are linked to it.
    pub repos: Vec<String>,
    pub related_by_name: bool,
}

/// Who checks an agent's work.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum WhoChecks {
    /// An agent of another kind of model. If none is on shift, any other agent.
    OtherKind,
    /// Any agent that didn't work on it.
    AnyOther,
    /// Only the owner.
    Owner,
    /// Nobody: "Done" then only means that an agent said so.
    Nobody,
}

impl WhoChecks {
    pub const ALL: [WhoChecks; 4] = [
        WhoChecks::OtherKind,
        WhoChecks::AnyOther,
        WhoChecks::Owner,
        WhoChecks::Nobody,
    ];

    /// As it is kept and sent.
    pub fn word(self) -> &'static str {
        match self {
            WhoChecks::OtherKind => "other_kind",
            WhoChecks::AnyOther => "any_other",
            WhoChecks::Owner => "owner",
            WhoChecks::Nobody => "nobody",
        }
    }

    /// The choice that is kept under this word.
    pub fn of(word: &str) -> Option<WhoChecks> {
        WhoChecks::ALL.into_iter().find(|who| who.word() == word)
    }

    /// Whether less has to happen with this choice than with the other before work is done.
    pub fn is_looser_than(self, other: WhoChecks) -> bool {
        let looseness = |who| match who {
            WhoChecks::Owner => 0,
            WhoChecks::OtherKind => 1,
            WhoChecks::AnyOther => 2,
            WhoChecks::Nobody => 3,
        };
        looseness(self) > looseness(other)
    }

    /// Who looks at work that waits for a check. With "Nobody" an agent's own word is enough
    /// when it says done at the level "Another agent". What waits for a check all the same,
    /// because it waited already or because a line of "Done means" wasn't met at the level
    /// "Checks", goes by the first choice.
    pub fn of_waiting(self) -> WhoChecks {
        match self {
            WhoChecks::Nobody => WhoChecks::OtherKind,
            who => who,
        }
    }

    /// What the page calls it.
    pub fn called(self) -> &'static str {
        match self {
            WhoChecks::OtherKind => "Different model if available",
            WhoChecks::AnyOther => "Any other agent",
            WhoChecks::Owner => "Only me",
            WhoChecks::Nobody => "No review",
        }
    }
}

/// Which line a choice of who checks comes from. The nearest one counts, in this order.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SetFor {
    /// The type of work in this project.
    TypeInProject,
    Project,
    /// The type of work in the whole team.
    Type,
    /// The team. Also if it never chose: then it is `other_kind`.
    Team,
}

/// One line of "Who checks an agent's work".
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WhoChecksLine {
    /// The number of a `ProjectView`. `null` is the whole team.
    pub project: Option<i64>,
    /// A type of work, as it is on an issue. `null` is every type.
    #[serde(rename = "type")]
    pub kind: Option<String>,
    /// For finished issues.
    pub issues: WhoChecks,
    /// For pull requests. `null` is the same as for finished issues.
    pub pulls: Option<WhoChecks>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct StatusView {
    pub id: i64,
    pub name: String,
    /// What the rules go by.
    pub kind: String,
    pub hidden: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProjectView {
    pub id: i64,
    /// The prefix of its team.
    pub team: String,
    pub name: String,
    pub goal: String,
    pub color: Option<String>,
    /// `planned`, `started`, `paused`, `completed` or `canceled`.
    pub state: String,
    /// 0 to 4, as in `IssueRow`.
    pub priority: u8,
    /// The numbers of its `LabelView`s, the lowest first.
    pub labels: Vec<i64>,
    /// The name of the crew member who leads it.
    pub lead: Option<String>,
    pub starts_on: Option<String>,
    pub due_on: Option<String>,
    pub health: Option<String>,
    /// How to work here.
    pub agreement: String,
    /// The name of the crew member who gives out its work.
    pub orchestrator: Option<String>,
    /// What that crew member is called in this project only.
    pub shown_name: Option<String>,
    /// The portrait and model settings chosen for this project alone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub orchestrator_face: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub orchestrator_model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub orchestrator_tuning: Option<crate::Tuning>,
    /// How its screens look.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub look: Option<crate::ProjectLook>,
    /// Its milestones in their order. Left out if there are none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub milestones: Option<Vec<crate::MilestoneName>>,
    // Other teams that share the project, by prefix.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub partner_teams: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct LabelView {
    pub id: i64,
    /// The prefix of its team. None is for every team.
    pub team: Option<String>,
    pub group: Option<String>,
    /// An issue can have one label of the group only.
    pub pick_one: bool,
    pub name: String,
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CrewView {
    pub id: i64,
    pub name: String,
    pub family: String,
    pub portrait: Option<String>,
    pub strengths: String,
    pub account: Option<String>,
    /// The prefixes of the teams it works in. None at all means every team, unless there
    /// are some in the trash.
    pub teams: Vec<String>,
    /// Those of its teams that are in the trash. If it has no others, it can work nowhere.
    pub teams_in_trash: Vec<String>,
    /// It could take an issue right now: a session of its own is open and was heard from
    /// lately. Only then can the owner give it one. When a session starts or ends, or one
    /// that started by itself gets or loses its last issue, that is told as a change to the
    /// part `crew`. A session that isn't heard from any more runs out by the clock alone, as
    /// `ClaimView::last_heard` goes on without an event. So ask again before somebody is
    /// offered an issue.
    pub on_shift: bool,
}

/// Cases where the event kind alone doesn't tell History which explanation to show.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum UndoReason {
    CameAlong,
    Removed,
    CheckInTrash,
}

/// One event, as a person reads it. When `more_text` is set, the list shortened one or
/// both texts. Ask for `HistoryTexts` with this event to read both.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HistoryLine {
    /// A line from before the import. Its negative number can be used to read it, never to undo it.
    #[serde(default)]
    pub imported: bool,
    /// A local event has a positive number.
    pub event: i64,
    /// The number of the first event of the same call. All that one call did has the same, and
    /// goes back as a whole. `null` if nobody asked for it.
    pub step: Option<i64>,
    pub at: Ms,
    /// `owner`, `system` or a crew member's name of today.
    pub by: String,
    /// `by` is a person from outside, not a member of the crew.
    #[serde(default)]
    pub by_person: bool,
    /// The ID that its issue has today, also if that is in the trash. None if it is
    /// about no issue.
    pub issue: Option<String>,
    /// The kind of event, such as `issue.status`.
    pub what: String,
    /// What was there, if there was something that can be read. A long text only
    /// begins here.
    pub before: Option<String>,
    /// What is there since.
    pub after: Option<String>,
    /// How many other issues the same step changed, even on another page.
    pub together: usize,
    pub can_undo: bool,
    /// It was taken back, and that still holds.
    pub undone: bool,
    /// Who took it back, as in `by`. None if the change stands again.
    pub undone_by: Option<String>,
    /// It is itself an undo: the `step` that it takes back. Left out of every other line.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub undoes: Option<i64>,
    /// Some of what is in `before` or `after` may be from somebody outside.
    pub outside: bool,
    /// Why the history offers no Undo, or `null` if it does. Just after filing,
    /// the owner can still undo from the filing confirmation.
    pub why_not: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub undo_reason: Option<UndoReason>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub more_text: bool,
    // The title for a comparison, or the project or view named in a notification.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub about: Option<String>,
}
