//! What a request can carry. A field that isn't known is refused, never ignored:
//! it could be the one that matters. What may be left out means none, or no.

use serde::{Deserialize, Serialize};

/// Which open issues to list.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ListFilter {
    /// Field name and value, separated by the first equals sign.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fields: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub view: Option<String>,
    /// A team's prefix.
    pub team: Option<String>,
    pub area: Option<String>,
    /// Only those the caller has claimed or owns.
    #[serde(default)]
    pub mine: bool,
    #[serde(default)]
    pub unclaimed: bool,
    /// 0 means no limit.
    pub limit: usize,
}

/// An issue to create.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewIssue {
    /// Field name and value, separated by the first equals sign.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fields: Vec<String>,
    /// The team's prefix. Without one, the only team that whoever asks can work
    /// in, and refused if there are several.
    pub team: Option<String>,
    pub title: String,
    #[serde(default)]
    pub description: String,
    pub kind: Option<String>,
    pub area: Option<String>,
    /// 1 is urgent, then 2, 3 and 4. 0 is none.
    #[serde(default)]
    pub priority: u8,
    pub project: Option<i64>,
    /// The number of a milestone of that project.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub milestone: Option<i64>,
    /// The parent issue's ID.
    pub parent: Option<String>,
    /// Each written as `Name` or `Group › Name`.
    #[serde(default)]
    pub labels: Vec<String>,
    #[serde(default)]
    pub done_means: Vec<String>,
    #[serde(default)]
    pub touches: Vec<String>,
    /// The text came from outside the owner and the crew. Labels and areas show
    /// up away from the issue, where nothing marks them, so such an issue can
    /// only be created with labels its team already has, and with an area that
    /// another of the team's issues is in, one neither from outside nor in the
    /// trash. The area is stored as the oldest such issue spells it.
    #[serde(default)]
    pub outside: bool,
    /// The number of a `StatusView` of its team. Without one it is the team's first "to
    /// do". Only the owner says this, as with `owners`.
    #[serde(default)]
    pub status: Option<i64>,
    /// Who owns it from the start: crew members' names, or `owner`.
    #[serde(default)]
    pub owners: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub starts_on: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub cycle: Option<i64>,
    /// As in an edit: on the scale of its team.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub estimate: Option<f64>,
    /// A day such as `2026-12-31`.
    #[serde(default)]
    pub due_on: Option<String>,
    /// Files that were sent before. Each is put on the issue as `Op::Attach` does. If one of
    /// them can't be, there is no issue either.
    #[serde(default)]
    pub files: Vec<NewFile>,
}

/// A file for a new issue: what it is called there, and what saving it gave back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewFile {
    pub name: String,
    pub sha: String,
}

/// A new issue, for whoever may want to take it back at once.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Filed {
    /// Only its number belongs in a saved reply. Its name can go away with the trash.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub template: Option<i64>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub incomplete_template: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub in_triage: bool,
    /// The ID of the issue.
    pub id: String,
    /// The numbers of the events that can be taken back, as `Op::Edit` answers them. There
    /// are none if this filing can't be taken back.
    pub events: Vec<i64>,
}

/// A question to ask.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewAsk {
    /// The issue's ID.
    pub issue: String,
    pub question: String,
    #[serde(default)]
    pub choices: Vec<String>,
    /// What the agent would choose. One of the choices, if there are any.
    pub pick: Option<String>,
    pub reason: Option<String>,
    /// What the agent is doing while it waits.
    pub meanwhile: Option<String>,
}

/// What an agent leaves for whoever has the issue next.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewHandoff {
    #[serde(default)]
    pub tried: String,
    #[serde(default)]
    pub works: String,
    #[serde(default)]
    pub next: String,
    pub branch: Option<String>,
}

/// An attachment given as proof.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ProofFile {
    /// The attachment's number.
    pub id: i64,
    /// The version that was looked at. Without one it is the newest, if the
    /// caller added that.
    pub version: Option<u32>,
}

/// A crew member to add.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewCrew {
    pub name: String,
    pub family: String,
    /// The name of a picture, not the picture itself.
    pub portrait: Option<String>,
    #[serde(default)]
    pub strengths: String,
    pub account_label: Option<String>,
    /// Team prefixes. None at all means every team.
    #[serde(default)]
    pub teams: Vec<String>,
}

/// What shows that an agent is still there.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Sign {
    /// It ran a command or called a tool.
    Command,
    /// Its program reported something through a hook.
    Hook,
    /// A file changed where it works.
    FileChange,
    /// Its program is still running, which says nothing about progress.
    Running,
}

/// What is said about a run without its agent doing anything: by a hook of its
/// program, or by `non run`, which started the program. Only a start is ever about a
/// run that Nonlinear doesn't know yet.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Report {
    Started(Start),
    /// The agent is at work.
    Working,
    OutOfPlan,
    /// The agent is about to stop. Whether it goes on later isn't known.
    Stopping,
    /// The conversation was cleared. It goes on under another name in a moment.
    Cleared,
    /// The program ended, or left this conversation for another one.
    Ended,
    /// The program is still running, which says nothing about progress.
    Running,
}

/// What kind of start it is that a program speaks of.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Start {
    /// Somebody has just started it, with a new conversation or an old one.
    New,
    /// It was running already. Its conversation was cleared, which gave it another name.
    Cleared,
    /// It was running already. Its conversation was made shorter.
    Compacted,
}
