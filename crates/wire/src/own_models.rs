//! The owner's own models: those that belong to no AI account. What runs them, where, and
//! what the page says about each.
//!
//! The page never gets a path and never sends one. A file or folder is chosen in the Mac's own
//! window, and the page gets a number and a name for it.

use serde::{Deserialize, Serialize};

use crate::{AiProgram, ChatSetting, Ms, Tuning};

/// What a choice of the owner's is called that says how many models of this Mac run at once.
/// Kept as `set_pref` keeps it: a whole number. Without one it is 1.
pub const MODELS_AT_ONCE: &str = "own.models_at_once";
/// How many chats can have a program at once. A whole number, and 6 without one.
pub const CHATS_AT_ONCE: &str = "chats.at_once";
/// How many minutes a quiet chat keeps its program, or `"until_quit"`. Without it, 10.
pub const CHATS_KEEP: &str = "chats.keep_minutes";
/// The messages that the owner wants suggested above the message box.
pub const CHATS_SUGGESTIONS: &str = "chats.suggestions";
/// See `CHATS_KEEP`.
pub const UNTIL_QUIT: &str = "until_quit";

/// The settings of a model in which the owner writes lines of their own: options for its
/// start, or fields for a message. One on each line.
pub const MORE: &str = "more";

/// A program that runs models.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum EngineKind {
    Splash,
    LlamaCpp,
    Ollama,
    LmStudio,
    /// Another one, by its address.
    Address,
}

/// Where a model runs. It decides what the page says, and whether this Mac's memory is asked
/// about. It never decides what a model may do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RunsWhere {
    ThisMac,
    /// Its program may pass on what it gets, and that can't be seen from here.
    MaybeElsewhere,
    /// Another computer of the owner's, by the number that Nonlinear has for it.
    Computer {
        id: i64,
        name: String,
    },
    OllamasCloud,
}

/// A program that runs models, as far as Nonlinear can tell.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct EngineView {
    pub id: i64,
    pub kind: EngineKind,
    pub name: String,
    /// Nonlinear found it on this Mac, or where the owner said that it is.
    pub is_there: bool,
    pub version: Option<String>,
    /// Nonlinear starts and ends it. Otherwise it runs already, or not.
    pub is_ours: bool,
    /// What `MacPick` can choose for it. Empty for one that Nonlinear doesn't start.
    pub picks: Vec<MacPick>,
}

/// What one of the owner's own models is doing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum MacState {
    NotRunning,
    Starting {
        since: Ms,
    },
    Running {
        since: Ms,
        /// It gave its memory back and takes it again with the next message. `null` if its
        /// program doesn't say.
        asleep: Option<bool>,
        /// How much memory it takes, in bytes, if its program says so.
        memory: Option<u64>,
    },
    /// It ended before it was ready, or while nobody asked it to.
    Failed {
        /// Why, in words of Nonlinear's own.
        says: String,
        /// The last lines that its program printed before it was ready.
        lines: Vec<String>,
    },
}

/// One of the owner's own models.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MacModelView {
    pub id: i64,
    pub engine: i64,
    pub name: String,
    /// The name of its file or folder, without where that is, or what its program calls it.
    pub from: String,
    /// The same of the second model that makes it quicker, if the owner chose one.
    pub quicker_by: Option<String>,
    /// How much its files have on the disk, in bytes. `null`: not known.
    pub size: Option<u64>,
    pub state: MacState,
    pub runs: RunsWhere,
    /// Where it runs and where the words go, as one line for the page.
    pub line: String,
    /// What can be set at its start, and how it is set.
    pub can_start: Vec<ChatSetting>,
    pub start: Tuning,
    /// What was opened, in words, such as "may use the internet". Empty: it is shut in.
    pub opened: Vec<String>,
    /// It runs with other settings than those. They count from its next start.
    pub needs_restart: bool,
    pub last_start_secs: Option<u32>,
    /// The chats that are with it at the moment.
    pub chats: Vec<i64>,
    /// Whether it can chat and help. `null`: not tried yet, and it can be used.
    pub can_chat: Option<bool>,
    /// The programs through which it could work in a project.
    pub crew_in: Vec<AiProgram>,
    /// The owner put it away. It starts no more, and its chats stay.
    pub is_away: bool,
    // For a program that manages its own models. Absent if it didn't answer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub loaded: Option<bool>,
    // The file name only, never its path.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub projector: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub pictures: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub context: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub tools: Option<bool>,
}

/// What `MacModels` answers.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MacModels {
    /// This Mac's memory, in bytes, if it says so.
    pub memory: Option<u64>,
    /// How many run at once at most, as the owner set it.
    pub at_once: u32,
    pub models: Vec<MacModelView>,
    /// What was counted in the last 30 days.
    pub tokens: Vec<OwnTokens>,
    // For a nonblocking warning when the program may run the model elsewhere.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub free: Option<u64>,
}

/// Something to think about before a model of this Mac starts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum MacWarning {
    UnknownSize,
    /// Its files are bigger than half of the memory. Both in bytes.
    Big {
        size: u64,
        memory: u64,
    },
    /// The files alone are larger than the memory available now.
    ShortOfMemory {
        size: u64,
        free: u64,
    },
    /// So many agents are working, and what they build may get slow.
    AgentsWork {
        agents: u32,
    },
    /// Less than 8 GB would be left for them. In bytes.
    LittleLeft {
        left: u64,
    },
    /// This one stops, because only so many run at once. Its chats can go on later.
    Stops {
        model: i64,
        name: String,
        chats: Vec<i64>,
    },
    /// Another program holds this one in the memory. `size` in bytes, or `null` if that isn't
    /// known.
    Held {
        // Only a model the owner chose on this Mac.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        model: Option<i64>,
        engine: String,
        name: String,
        size: Option<u64>,
    },
}

/// What the owner is to choose in the Mac's own window.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum MacPick {
    /// The folder of a model.
    Folder,
    /// The file of a model.
    File,
    /// A script that the owner started a model with until now. It is read and never run.
    Script,
    /// The program itself, if Nonlinear didn't find it.
    Engine,
}

/// What the owner chose, by a number that is good until Nonlinear ends.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MacPicked {
    pub picked: u32,
    /// The name of the file or folder, without where that is.
    pub name: String,
    /// Of a script: how the model would start.
    pub start: Tuning,
    /// Of a script: what Nonlinear didn't take over, and why, one line each.
    pub left_out: Vec<String>,
}

/// One change to one of the owner's own models.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum MacChange {
    Name(String),
    /// All settings of its start. What opens something needs the Mac's own yes, and so does an
    /// option that nobody has looked at.
    Start(Tuning),
    /// Only the startup settings edited in this window.
    EditStart(Tuning),
    /// The second model that makes it quicker, as it was picked, or `null` for none.
    QuickerBy(Option<u32>),
    Projector(Option<u32>),
    /// Puts it away, or takes it back.
    Away(bool),
}

/// What tokens of an own model were used for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum OwnUse {
    Chat,
    Helper,
    Crew,
}

/// The tokens of one day. They belong to no account and cost nothing by themselves.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OwnTokens {
    /// Such as `2026-12-28`.
    pub day: String,
    pub model: i64,
    pub engine: i64,
    pub what: OwnUse,
    pub input: i64,
    pub output: i64,
}

/// A list from a program already open. Only the pick, never its address, can add one.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MacCatalog {
    pub total: usize,
    pub models: Vec<MacOffer>,
    pub hidden: usize,
    // The program accepted a browser preflight from an unknown origin.
    pub web_access: bool,
    pub exposed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MacOffer {
    pub name: String,
    pub picked: u32,
    pub reconnect: bool,
    pub size: Option<u64>,
    pub loaded: bool,
    pub context: Option<u64>,
    pub pictures: Option<bool>,
    pub tools: Option<bool>,
}
