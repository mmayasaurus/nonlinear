//! Who is at work and on what, and the AI accounts that agents run on, as the owner sees
//! them. Only `RunsOn` is for an agent.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::{AiProgram, CrewView, IssueRow, Ms, PullMark};

/// One of the crew, and what it is doing.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CrewMember {
    /// Whether it is on shift is in here, as everywhere that somebody of the crew is shown:
    /// `crew.on_shift`.
    pub crew: CrewView,
    /// It is on shift and has an issue there, to work on it or to check it. The app counts
    /// by the same.
    pub working: bool,
    /// `null` if it never signed on. Like `on_shift`, this changes without an event.
    pub last_heard: Option<Ms>,
    pub work: AgentWork,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub plan: Option<crate::CrewPlan>,
}

/// What an agent has, checks and owns, and what it did lately. For the owner only.
/// `WindowOp::Crew` says of each only what it has and checks, and how many of its questions wait.
/// The rest is empty there, and comes with `WindowOp::WorkOf`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AgentWork {
    /// Claimed to work on it, the oldest claim first.
    pub has: Vec<IssueRow>,
    /// Claimed to check it.
    pub checks: Vec<IssueRow>,
    /// The other open issues that it owns, the newest first. None that is in `lately` is in
    /// here too.
    pub owns: Vec<IssueRow>,
    /// The newest first. An issue that it has or checks now isn't in here.
    pub lately: Vec<Lately>,
    /// The pull requests of the issues that it works on, or was the last to work on, also if
    /// that was long ago. The first 10 of them, as in the row of an issue. Whoever only checks
    /// an issue has none of it.
    pub pulls: Vec<PullMark>,
    /// How many there are, with those that aren't in `pulls`.
    pub pulls_in_all: u32,
    /// How many of its questions wait for the owner.
    pub waiting_on_you: u32,
    /// Each issue in `has` and `checks`, by its ID, and the session that has it.
    pub held_by: Vec<(String, String)>,
}

/// What became of an issue in the last 24 hours, as far as this agent goes. Only the last
/// thing is said of each issue.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Lately {
    pub row: IssueRow,
    pub what: Became,
    pub at: Ms,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Became {
    /// Its work is finished. The issue may still need a check.
    Done,
    /// It hasn't got the issue any more, and didn't finish it.
    LetGo,
    /// It checked the work, and that was fine.
    Checked,
    /// It checked the work, and sent it back.
    SentBack,
}

/// How a program says that it is signed in. What nobody can tell is never `plan`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SignedIn {
    Plan,
    /// Each request costs money.
    PaidKey,
    No,
    /// Why nobody can tell, in words of Nonlinear's own. Never what the program printed:
    /// that can have an e-mail address in it.
    Unknown(String),
}

/// Which account is meant. A program's usual sign-in has no number, so the program goes with it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct WhichAccount {
    pub program: AiProgram,
    /// As in `AccountView`: `null` is the program's usual sign-in.
    pub id: Option<i64>,
}

/// Where somebody of the crew goes when the account that they run on is removed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct AccountMove {
    pub crew: i64,
    /// The account that they get.
    pub account: WhichAccount,
}

/// What `WindowOp::RemoveAccount` answers. The account isn't in the list any more, whatever this
/// says.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AccountRemoved {
    /// What is still there of it and where, in whole sentences. `null` if all went well.
    pub left: Option<String>,
    /// What signing out can mean for the usual sign-in, even if all went well.
    pub sign_out_warning: Option<String>,
}

/// Somebody of the crew, only by name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CrewName {
    pub id: i64,
    pub name: String,
}

/// Somebody whose program runs on an account.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AtWorkOn {
    pub id: i64,
    pub name: String,
    /// Not if they have signed off or were retired, and the program is still open.
    pub on_shift: bool,
}

/// The usual sign-in of a program.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct UsualSignIn {
    pub program: AiProgram,
    /// It is in the list of accounts. If not, `NewAccount::usual` brings it back.
    pub is_listed: bool,
    /// What it is called there, or what it will be called if it comes back without a name of
    /// somebody's choice.
    pub label: String,
}

/// An account that agents run on.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AccountView {
    /// What `SignInTo::Ai` takes, and together with `program` what `WhichAccount` does. `null`
    /// is the program's usual sign-in, which is in the list until the owner takes it out.
    pub id: Option<i64>,
    /// What a crew member's `account` names.
    pub label: String,
    pub program: AiProgram,
    /// The model family of whoever runs on it, such as "Claude".
    pub family: String,
    pub signed_in: SignedIn,
    /// The program was found on this Mac.
    pub installed: bool,
    /// Such as `2.1.354`.
    pub version: Option<String>,
    /// It has a folder of its own, so only `non run` starts a session on it.
    pub own_folder: bool,
    /// The plan works with a key that the owner puts into the program's own settings.
    /// Nonlinear never sees it, and `signed_in` says nothing about it.
    pub own_key: bool,
    /// The page of its maker that says where that key goes.
    pub guide: Option<String>,
    /// Whose program runs on it right now, by name, as far as Nonlinear knows. While there is
    /// somebody it can't be removed. They can have been given another account since, and are here
    /// until their program ends. Like `on_shift`, this changes without an event.
    pub at_work: Vec<AtWorkOn>,
    /// The same in words, as removing it would refuse: who is still at work, and who has
    /// finished and left the program open. `null` if it can be removed.
    pub held: Option<String>,
    /// Show this before asking whether to remove the account.
    pub sign_out_warning: Option<String>,
    // What the program said last, if it has been asked about its plan.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub allowances: Option<crate::KnownAllowances>,
    // An account folder is missing or points to a different folder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub folder_problem: Option<bool>,
}

/// What `WindowOp::Accounts` answers.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Accounts {
    pub accounts: Vec<AccountView>,
    /// Commands found on this Mac, including programs without an account yet.
    #[serde(default)]
    pub found: Vec<AiProgram>,
    /// When the programs were asked.
    pub asked_at: Ms,
    /// For each program, so that a usual sign-in that is out of the list can be offered.
    pub usual: Vec<UsualSignIn>,
    /// While this account goes, this is the last answer, or the list with sign-ins unknown
    /// if nobody has asked yet. Ask again in a moment. No event says when it has gone.
    pub going: Option<WhichAccount>,
}

/// An account to add. It gets a folder of its own, unless the program's usual sign-in comes back:
/// if `usual` asks for that, or if the list has nothing else for the program.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewAccount {
    pub label: String,
    pub program: AiProgram,
    /// The plan works with a key that the owner puts into the program's own settings.
    pub own_key: bool,
    /// The program's usual sign-in is meant, which was taken out of the list. Nothing about its
    /// files changes. With an empty `label` it gets the name that it had, or that with a number
    /// if another account is called so by now: see `UsualSignIn::label`.
    #[serde(default)]
    pub usual: bool,
}

/// The account that the agent who asks runs on, for `non run`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RunsOn {
    /// `null` if the agent has none.
    pub label: Option<String>,
    /// Nonlinear knows this account. One by another name may have been typed by hand.
    pub known: bool,
    pub program: Option<AiProgram>,
    /// The account's own folder. Without one it is the program's usual sign-in.
    pub folder: Option<PathBuf>,
    /// Where the folders of all accounts are. A run that was started inside another one can
    /// have the folder of that one's account in its environment, and mustn't keep it.
    pub all: Option<PathBuf>,
}

/// One file of settings that hooks can be in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HookPlace {
    /// What `WindowOp::HookChange` takes.
    pub id: String,
    /// Such as "Codex, in Terminal".
    pub name: String,
    pub program: AiProgram,
    /// Which of its programs reads that file.
    #[serde(rename = "in")]
    pub part: HookedPart,
    /// The path as a person reads it, with `~` for the home folder.
    pub file: String,
    /// All of this Nonlinear's hooks are in it.
    pub added: bool,
    /// There are hooks of another Nonlinear in it, or of this one from before it was moved.
    /// Adding writes over them where they are. If that can't be done, it says so, and they
    /// have to be taken away first.
    pub outdated: bool,
    /// When a hook of an agent last said something out of this file, since they were added.
    /// Like `on_shift`, this changes without an event.
    pub last_sign: Option<Ms>,
    /// Why the file can't be read or changed. Nothing in it was touched then.
    pub trouble: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum HookedPart {
    App,
    Terminal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum HookDoes {
    Add,
    TakeAway,
}

/// What adding the hooks, or taking them away, does to a file. Nothing was changed yet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HookChange {
    /// As in `HookPlace`.
    pub file: String,
    /// The exact lines that go in, or out, and only our own. None if there is nothing to do.
    /// The rest of the file never comes along: it holds other things of the owner's.
    pub lines: Vec<String>,
    /// How many hooks of somebody else stand behind these and move up when they go. Codex
    /// doesn't run one that has moved until the owner has approved it again, with `/hooks`.
    /// Adding never moves any.
    pub moves: u32,
    /// Marks the file as it was when it was looked at. `WindowOp::ChangeHooks` takes it, and
    /// refuses if the file is another one by then.
    /// Ask for `WindowOp::Hooks` again after each change that worked: see there.
    pub seen: String,
}

/// Teams use their prefix and accounts their current label.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PauseWhat {
    All,
    Team(String),
    Project(i64),
    Account(String),
    Crew(i64),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PauseView {
    pub id: i64,
    pub what: PauseWhat,
    pub name: String,
    pub by: String,
    pub at: Ms,
    pub until: Option<Ms>,
}

/// The same list before the press and afterwards. Only the latter has a stop number.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WorkStop {
    pub file_saved: bool,
    pub event: Option<i64>,
    pub at: Option<Ms>,
    pub chats: Vec<StoppedChat>,
    pub asked: Vec<AskedToStop>,
    /// The commands that the owner started in a Code tab, and that run now. They end too.
    #[serde(default)]
    pub commands: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct StoppedChat {
    pub chat: i64,
    pub crew: Option<i64>,
    pub name: String,
    pub model: String,
    pub finishing: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AskedToStop {
    pub crew: i64,
    pub place: String,
    pub issues: Vec<String>,
    pub heard_at: Option<Ms>,
}
