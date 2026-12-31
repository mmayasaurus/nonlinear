//! What comes of taking something back.

use serde::{Deserialize, Serialize};

use crate::{CrewName, Field, Moved, Ms};

/// What was done to take something back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Undone {
    /// The numbers of the events that this made. Whoever takes back one of them takes back
    /// all of them, and so does again what was there before.
    pub events: Vec<i64>,
    /// What a person should know of it, in whole sentences.
    pub message: String,
    /// What had changed again since then. It was written over, because whoever asked said
    /// so.
    pub over: Vec<ChangedSince>,
    /// Issues that somebody had until the change ended their claim, or until taking it back
    /// did. The issue is back, and the claim isn't.
    pub had: Vec<HadIt>,
    /// Those who are back in the crew and have no AI account. The owner has to choose one.
    pub needs_account: Vec<CrewName>,
    /// Issues that went back to another team, and what they are called now.
    pub moved: Vec<Moved>,
}

/// Something that has changed again since the change that is to be taken back. Both values
/// read as in `HistoryLine`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChangedSince {
    /// An issue's ID, or what the thing is and its name.
    pub what: String,
    /// `null` for the team of an issue, for a claim that began since and would end, and for what
    /// came into a project or a team since and would go into the trash with it. `called` is
    /// `claim` or `contents` then. Also for an account, whose `called` is `name`.
    pub field: Option<Field>,
    /// What a sentence calls it, after "the".
    pub called: String,
    /// What is there now. `null` if there is nothing that can be read.
    pub now: Option<String>,
    /// What would be there again.
    pub back: Option<String>,
    /// Who made it what it is now, as in `HistoryLine::by`, and when. `null` if nobody has
    /// changed it: then it is only about what `also` says. Without an `also` nobody can tell.
    pub by: Option<String>,
    pub at: Option<Ms>,
    /// What else would go with it, as a whole sentence, such as who would lose the issue that
    /// they work on or own, that some issues would lose a label, or what else would go into the
    /// trash.
    pub also: Option<String>,
}

/// An issue whose claim a change had ended.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HadIt {
    pub issue: String,
    /// The name of the status that it is in now.
    pub status: String,
    /// The name of the crew member who had it.
    pub crew: String,
}

/// A later change. A call with several conflicts goes back as a whole.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MovedOn {
    pub event: i64,
    pub issue: Option<String>,
    pub set: Option<String>,
    pub changed: ChangedSince,
    /// Other lines in the same call. Shown once, with its first question.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub together: Option<Vec<crate::HistoryLine>>,
    // An automation made this change following the agent’s edit.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub automated: bool,
}

/// A preview, or the same list with the events made by accepting it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct UndoAll {
    pub back: Vec<crate::HistoryLine>,
    pub moved_on: Vec<MovedOn>,
    pub cant: Vec<(crate::HistoryLine, String)>,
    pub left: usize,
    pub before: Option<i64>,
    pub shown: String,
    pub events: Vec<i64>,
}
