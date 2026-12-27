//! What only Nonlinear's own window asks for: the rows that it shows, and the few
//! things that only the Mac can do. The page itself can't reach the Mac at all.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{HookDoes, NewAccount, Rows, TrashId};

/// Sent as `Op::Window`, with the window's own key. Nobody else may, not even the
/// owner's key in a test copy.
///
/// Every answer to the window has `life` beside it, see `Reply`.
///
/// What is asked of the Mac isn't remembered under its `request_id`: whoever repeats it
/// asks again. While one of a kind waits for the owner, a second one of that kind is
/// refused. Those that only the owner can finish, with a dialog, take as long as that.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum WindowOp {
    /// Answers a `RowsPage`.
    Rows(Rows),
    /// Answers `Basics`.
    Basics,
    /// Answers a list of `HistoryLine`, the newest first: of one issue, or of everything.
    /// `before` is the number of an event. 1,000 at most.
    History {
        issue: Option<String>,
        before: Option<i64>,
        limit: u32,
    },
    /// Answers `Changes`, as they come on `GET /v1/changes?at=N` too.
    ChangesSince { at: i64 },
    /// Answers `Trash`.
    Trash,
    /// Answers `BeforeTrash`, for something that isn't in the trash.
    BeforeTrash(TrashId),
    /// Keeps what the owner chose.
    SetPref { key: String, value: Value },
    /// Who is in the crew, on what each is, and when it was last heard. Answers a list of
    /// `CrewMember`, by name, with a few lines of work for each: see `AgentWork::all`.
    Crew,
    /// The same of one of them, by its number, with all of its work. Answers a `CrewMember`.
    WorkOf { crew: i64 },
    /// Asks each AI program how it is signed in, four at a time. That can take a few seconds,
    /// and longer with many accounts of a program that hangs. Answers `Accounts`.
    Accounts,
    /// Adds an account with a folder of its own. Answers its number.
    AddAccount(NewAccount),
    /// The files that hooks can be in. Answers a list of `HookPlace`.
    Hooks,
    /// Looks what would change in one of them. Answers a `HookChange`.
    HookChange { place: String, does: HookDoes },
    /// Changes it, after the owner has seen the lines and said yes. `seen` is that of the
    /// `HookChange`. Ask for `Hooks` again after it worked too, and show what that says: a
    /// program that read its settings before the change, and writes them after it, undoes it.
    ChangeHooks {
        place: String,
        does: HookDoes,
        seen: String,
    },
    /// Lets the owner choose a folder. Answers its path, or `null` if they didn't. `why`
    /// is the one line that they read above it.
    PickFolder { why: String },
    /// Lets the owner save a copy of an attachment, by its number. Without a version it is
    /// the newest one. Answers where it is now, or `null` if they didn't save it.
    SaveAs { id: i64, version: Option<u32> },
    /// Opens an `http` or `https` address in the owner's browser.
    OpenLink { url: String },
    /// Opens a copy of an attachment in the program that the Mac chooses. Refused for
    /// every file that isn't surely a picture, a PDF, plain text, a sound or a video.
    OpenFile { id: i64, version: Option<u32> },
    /// Shows a copy of an attachment in the Finder, whatever kind of file it is.
    ShowInFinder { id: i64, version: Option<u32> },
    /// Opens another window. `address` is one of our own page, from the first `/` on, such
    /// as `/issues/ABC-12`.
    NewWindow { address: String },
    /// Opens the program's own sign-in.
    SignIn { to: SignInTo },
    /// Whether Nonlinear starts when the owner logs in: sets it, or with `null` only asks.
    /// Answers how it is now.
    AtLogin { on: Option<bool> },
}

/// Which sign-in the Mac opens.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum SignInTo {
    /// That of an AI program. `account` is the number of an account that Nonlinear knows,
    /// or `null` for the program's usual one.
    Ai {
        program: AiProgram,
        account: Option<i64>,
    },
    #[serde(rename = "github")]
    GitHub,
}

/// An AI program with a sign-in of its own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum AiProgram {
    Claude,
    Codex,
    Antigravity,
}

impl AiProgram {
    pub const ALL: [AiProgram; 3] = [AiProgram::Claude, AiProgram::Codex, AiProgram::Antigravity];

    /// As it is written in a call, and after `--program`.
    pub fn word(self) -> &'static str {
        match self {
            AiProgram::Claude => "claude",
            AiProgram::Codex => "codex",
            AiProgram::Antigravity => "antigravity",
        }
    }

    /// The variable that names a folder of settings and sign-in other than the usual one.
    /// Antigravity keeps one sign-in for the whole Mac.
    pub fn folder_variable(self) -> Option<&'static str> {
        match self {
            AiProgram::Claude => Some("CLAUDE_CONFIG_DIR"),
            AiProgram::Codex => Some("CODEX_HOME"),
            AiProgram::Antigravity => None,
        }
    }
}
