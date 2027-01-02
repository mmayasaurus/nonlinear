//! What the screens of the window read, beside the rows.

use serde::{Deserialize, Serialize};

use crate::{HistoryLine, Ms};

/// A decision keeps the outside label of its source in a room.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FactView {
    pub outside: bool,
    /// Its number, as an edit of `{ "fact": 7 }` and the trash take it.
    pub id: i64,
    /// `decision`, `learned` or `rule`.
    pub kind: String,
    /// All of it. A decision that came from an answer has the question below the answer,
    /// after a line that says "The question was:".
    pub text: String,
    /// Who wrote it: `owner`, or a crew member's name of today.
    pub author: String,
    pub at: Ms,
    /// Where it is from, in the words of whoever saved it. For a decision that came from an
    /// answer it is the ID that the issue had on that day.
    pub source: Option<String>,
    /// Where it counts: in the project with this number. Without one, in all of the team
    /// with the prefix in `team`. Without either, everywhere.
    pub project: Option<i64>,
    /// The prefix of its team. A line of a project has its team's.
    pub team: Option<String>,
    /// The question whose answer made this decision.
    pub asked: Option<FactAsk>,
    /// A decision that an agent passed on from a chat. The owner hasn't confirmed it.
    pub reported: bool,
    /// When somebody last said that it still holds, and who that was: `owner`, or a crew
    /// member's name of today. Both or neither.
    pub checked_at: Option<Ms>,
    pub checked_by: Option<String>,
    /// The day by which it should be looked at again, such as `2026-12-31`.
    pub check_again_on: Option<String>,
    /// When the brief of an agent last held it, and whose brief that was. No event tells
    /// that these are others now.
    pub last_used_at: Option<Ms>,
    pub last_used_by: Option<String>,
}

/// One page of the shared brain, the newest lines first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct BrainPage {
    /// As many as were asked for at most, and fewer if they are long: a page ends at about
    /// 400,000 bytes. It has one line at least, however long that one is.
    pub lines: Vec<FactView>,
    /// There are older lines than these. Ask for them with `before`, the number of the last
    /// line here.
    pub more: bool,
}

/// The question behind a decision.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FactAsk {
    /// The question's number.
    pub ask: i64,
    /// The ID that its issue has today. `null` while that issue is in the trash, and once it
    /// was removed for good.
    pub issue: Option<String>,
    /// The name of the crew member who asked.
    pub by: Option<String>,
}

/// How long agents have worked on an issue.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Spent {
    /// The lengths of all claims to work on it, in milliseconds. Checks aren't counted, and
    /// neither is the time in which the Mac slept.
    pub ms: Ms,
    /// Somebody works on it now, so this grows with the clock. No event tells that.
    pub counting: bool,
}

/// What the settings of a team say beside its statuses and labels.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct InSettings {
    pub triage: crate::TriageRule,
    /// Uses of each template on issues still in the workspace.
    pub templates: Vec<HowMany>,
    /// How many issues each status of the team has, finished ones too. One that has none isn't
    /// named. What is in the trash never counts here.
    pub statuses: Vec<HowMany>,
    /// Added statuses that no issue has ever used, including issues since removed.
    pub unused_statuses: Vec<i64>,
    /// The same of each label that the team can use. One for every team is counted on all of
    /// them.
    pub labels: Vec<HowMany>,
    /// The numbers of those labels that mean that only the owner can accept the work. The core
    /// goes by their name, and nobody else should: they keep it, and can't be joined.
    pub owner_checks: Vec<i64>,
}

/// How many issues something has.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HowMany {
    /// The number of the status or the label.
    pub id: i64,
    pub issues: u32,
}

/// Whose lines of the history are wanted.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum HistoryBy {
    /// Also what Nonlinear did by itself.
    #[default]
    Everyone,
    /// Only events recorded here, in event number order, even if a clock went backwards.
    Local,
    /// What crew members did, also those who are retired by now.
    Agents,
    /// What the owner did.
    Owner,
}

/// What "Undo the last change" goes by.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanGoBack {
    /// The owner's newest line, so that a window knows how far the history is, and of the older
    /// ones those that can still go back. The newest first.
    pub lines: Vec<HistoryLine>,
    /// Every line of the owner's down to this event was looked at, and none that is older: as many
    /// were found as were asked for, or 1,000 were looked at. `null`: there is nothing older.
    pub looked_to: Option<i64>,
}
