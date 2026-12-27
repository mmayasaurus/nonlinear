//! What only Nonlinear's own window asks for: the rows that it shows, and the few
//! things that only the Mac can do. The page itself can't reach the Mac at all.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{InboxFilter, Rows, TrashId};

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
    /// Answers `Waiting`: all that stands under "Waiting on you".
    Waiting,
    /// Answers an `InboxPage`, the newest lines first. `before` is the number of a line:
    /// only what is older than that one is given. 1,000 at most.
    Inbox {
        filter: InboxFilter,
        before: Option<i64>,
        limit: u32,
    },
    /// Answers `Numbers`: how many things wait for the owner, and how many lines of the
    /// Inbox weren't read. Ask again after every change that names the part `inbox`: that
    /// one is named for the lines and for these numbers.
    Numbers,
    /// Answers a list of `InboxKind`: which kinds make a notice on the Mac. The owner
    /// chooses with `SetPref`, under `mac_notices`: an object with the name of a kind and
    /// `true` or `false` for each that isn't as it was at first.
    MacNotices,
    /// Keeps what the owner chose.
    SetPref { key: String, value: Value },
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
