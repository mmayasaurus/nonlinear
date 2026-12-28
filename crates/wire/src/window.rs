//! What only Nonlinear's own window asks for: the rows that it shows, and the few
//! things that only the Mac can do. The page itself can't reach the Mac at all.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::reads::HistoryBy;
use crate::{AccountMove, HookDoes, NewAccount, Newest, Rows, TrashId, WhichAccount};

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
    /// Answers a list of `HistoryLine` for one issue or all, newest first, without draft saves.
    /// `before` is the number of an event. 1,000 at most. `by` says whose lines are wanted,
    /// and `limit` counts those only. Without it they are everybody's.
    History {
        issue: Option<String>,
        before: Option<i64>,
        limit: u32,
        #[serde(default)]
        by: HistoryBy,
    },
    /// Whether the event the window saw before a restart still has the same time and kind.
    HasEvent(Newest),
    /// Answers `Changes`, as they come on `GET /v1/changes?at=N` too.
    ChangesSince { at: i64 },
    // ---- What the screens read beside the rows ----
    /// Answers a `BrainPage`, the newest lines first: the shared brain as it counts in the
    /// project with this number. Those are the lines of the project itself, those of its
    /// team that are for no project, and those for everywhere. Without a project it is all
    /// of the shared brain. `before` is the number of a line: only what is older than that
    /// one is given. 1,000 at most, and fewer if they are long: the page says whether there
    /// are more. Ask again after a change that names the part `brain`.
    Brain {
        project: Option<i64>,
        before: Option<i64>,
        limit: u32,
    },
    /// Answers a list of `IssueRow`: the issues of the team with this prefix that a new one
    /// with this title would likely be a copy of, the closest first and ten at most. They are
    /// the ones that `create` would name when it refuses, and here nothing is refused.
    /// `parent` is the ID of the issue that the new one would be a part of. That one never
    /// counts. A title with nothing to read in it has none.
    ///
    /// Every change to an issue can make this another list, and a new issue isn't known
    /// before it is there. So ask again when `Changes` names any issue, and when the title
    /// is another.
    Alike {
        team: String,
        title: String,
        parent: Option<String>,
    },
    /// Answers `Spent`: how long agents have worked on an issue. It goes by that issue, and
    /// by the clock while somebody works on it.
    TimeSpent { id: String },
    /// Answers an issue as Markdown, for somebody who pastes it somewhere: the text that
    /// `non view` prints for the owner, with the times in this Mac's time zone, with every
    /// comment in the order in which they were written, and without the lines that name a
    /// command or are only there for one. What others wrote is marked as there.
    ///
    /// Ask for it when somebody wants to copy it, and don't keep it. Whatever the issue
    /// itself says names the issue in `Changes` when it changes. But the text also has what
    /// other things are called today: a status, a label, somebody of the crew, and the
    /// issues that it is tied to. Those change without this issue being named.
    AsText { id: String },
    /// Answers `Trash`.
    Trash,
    /// Answers `BeforeTrash`, for something that isn't in the trash.
    BeforeTrash(TrashId),
    /// What joining the label `from` into the label `into` would do. Answers `Joining`.
    BeforeJoin { from: i64, into: i64 },
    /// Keeps what the owner chose, or with `null` nothing any more. `Basics` has it. Not a
    /// draft: that is kept with `SetDraft`.
    SetPref { key: String, value: Value },
    /// Keeps a draft: a text that the owner has begun, under a name that begins with `draft.`.
    /// With `null` it is put away. `there` is the text of the draft that the window believes
    /// is kept under that name by now, or `null` for none, as an edit says `from`. If
    /// something else is there, another window has written it, and nothing is saved: the
    /// answer is a 409 with `{ "draft": key, "now": the draft that is there, or null }` in
    /// `detail`. `Drafts` has all of them. After a move, `copied_to` names the new key
    /// and its saved text. Both have to match before the old copy goes.
    SetDraft {
        key: String,
        there: Option<String>,
        value: Value,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        copied_to: Option<(String, String)>,
    },
    /// Answers a list of `DraftView`, the one that was saved last at the top.
    Drafts,
    /// The same of the drafts with these names, as `Changes` gives them. One that isn't in
    /// the answer is no more. 1,000 at most.
    DraftsNamed { keys: Vec<String> },
    /// Who is in the crew, on what each is, and when it was last heard. Answers a list of
    /// `CrewMember`, by name, with a few lines of work for each: see `AgentWork::all`.
    Crew,
    /// The same of one of them, by its number, with all of its work. Answers a `CrewMember`.
    WorkOf { crew: i64 },
    /// Asks each AI program how it is signed in, four at a time. That can take a few seconds,
    /// and longer with many accounts of a program that hangs. Answers `Accounts`.
    Accounts,
    /// Adds an account with a folder of its own. Answers its number. If the list has none for
    /// that program, its usual sign-in comes back instead, and the answer is `null`.
    AddAccount(NewAccount),
    /// Gives an account another name. Everybody who runs on it stays on it. Answers the numbers
    /// of the events that `OwnerOp::Undo` takes, none if it had that name already.
    RenameAccount {
        account: WhichAccount,
        label: String,
    },
    /// Takes an account out of the list, once and for good. `moves` says for each of the crew who
    /// runs on it which account they get, and for nobody else. Refused while a program runs on it:
    /// see `AccountView::at_work`.
    ///
    /// The program's usual sign-in only goes out of the list. Any other account is signed out, and
    /// its folder goes to the Mac's Trash. That can take up to a minute. Answers an
    /// `AccountRemoved`.
    RemoveAccount {
        account: WhichAccount,
        moves: Vec<AccountMove>,
    },
    /// Gives several of the crew this account, all of them or nobody. Whoever is at work goes on
    /// where they are until their program starts the next time. Their model family becomes that
    /// of the account. Answers the numbers of the events: taking back one takes back all.
    MoveCrew {
        crew: Vec<i64>,
        account: WhichAccount,
    },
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
    /// Answers `GitHubNow`. A page that shows how the link is doing asks this again every 5
    /// seconds for as long as it is open. That is how the server knows that somebody waits for
    /// a sign-in, and looks for it more often. When something in the answer changes besides
    /// the times, `Changes` names the part `teams`.
    #[serde(rename = "github")]
    GitHub,
    /// Answers a list of `RepoChoice`: what whoever is signed in to GitHub can open, whoever
    /// pushed to last first, 1,000 at most. Those that are archived are left out. GitHub is
    /// asked for it each time, so it can take a few seconds.
    ReposToChoose,
    /// Whether Nonlinear starts when the owner logs in: sets it, or with `null` only asks.
    /// Answers how it is now.
    AtLogin { on: Option<bool> },
    /// Whether the Mac shows notices of Nonlinear. Answers `MacShows`, and asks nobody. The
    /// app says it by itself whenever it changes, with the event `nonlinear:notices`.
    MacShows,
    /// Has the Mac ask the owner whether it may show them. Answers `MacShows` once the owner
    /// has answered, and at once if the Mac wouldn't ask any more. It asks only once ever.
    AskForNotices,
    /// Opens the Mac's own settings, at the page of Nonlinear.
    OpenNoticeSettings,
}

/// What the Mac says about notices of Nonlinear.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum MacShows {
    /// They are shown.
    Allowed,
    /// The Mac hasn't asked the owner yet.
    Unasked,
    /// The owner said no, or turned them off later. The Mac doesn't ask again.
    Off,
    /// This copy of Nonlinear can't have any, whatever the owner says. Only a build that
    /// isn't a whole, signed app says so.
    Unable,
}

/// Something that happened while the owner has this window in front, in the words that a notice
/// on the Mac would have. It comes with the event `nonlinear:told`, in `detail`.
///
/// The page shows a toast, and a press on it leads to `address`. It has to call
/// `preventDefault` on the event, or nobody has told the owner as far as the app knows. Then
/// the Mac shows a notice too, so every toast would come with a banner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ToldInPage {
    /// Anybody may have written some of this, and of `text`.
    pub title: String,
    pub text: String,
    /// One of our own page, from the first `/` on.
    pub address: String,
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

    /// The program that `non run` started, if the command tells us.
    pub fn from_command(command: &str) -> Option<Self> {
        match command {
            "claude" => Some(Self::Claude),
            "codex" => Some(Self::Codex),
            "agy" => Some(Self::Antigravity),
            _ => None,
        }
    }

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
