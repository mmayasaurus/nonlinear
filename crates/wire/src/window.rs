//! What only Nonlinear's own window asks for: the rows that it shows, and the few
//! things that only the Mac can do. The page itself can't reach the Mac at all.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::reads::HistoryBy;
use crate::{
    AccountMove, AiProgram, HookDoes, InboxFilter, NewAccount, Newest, Rows, TrashId, WhichAccount,
};

/// A single text that can link to a page. Issue descriptions use the public issue ID.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum PageSource {
    Comment(i64),
    Message(i64),
    Note(i64),
    Reply(i64),
}

/// Only these requests reach the Mac from Quick Add and its shortcut picker.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Quick {
    Show,
    Hide,
    Open {
        issue: String,
    },
    Fit {
        height: u16,
    },
    Shortcut,
    Try {
        code: String,
        caps: Vec<String>,
        attempt: Uuid,
    },
    Check {
        attempt: Uuid,
    },
    Cancel {
        attempt: Uuid,
    },
    Off,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum QuickReply {
    Done,
    Off,
    Unavailable,
    Taken,
    Waiting,
    Works(Vec<String>),
}

/// One tab and the step it is showing. Only addresses go to disk.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct WindowTab {
    pub id: u32,
    pub entries: Vec<String>,
    pub at: u32,
    pub pinned: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct WindowTabs {
    // Page load and save number within that load. Older files have neither.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub revision: Option<(u32, u32)>,
    // The window's versioned pane tree. The server keeps it alongside the tab file.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub panes: Option<Value>,
    pub active: u32,
    pub tabs: Vec<WindowTab>,
}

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
    /// Answers CompanyKeys. Never contacts a service.
    CompanyKeys,
    /// Answers the row number. An address belongs to one row for its whole life.
    SaveCompanyKey {
        id: Option<i64>,
        settings: crate::KeySettings,
        seen: Option<crate::Ms>,
    },
    /// Opens the Mac's password field. Answers a sentence, or null on Cancel.
    AskCompanyKey {
        id: i64,
        seen: crate::Ms,
    },
    ForgetCompanyKey {
        id: i64,
        seen: crate::Ms,
    },
    AllKeysLimit {
        month: crate::KeyLimit,
        seen: crate::Ms,
    },
    /// Answers KeyModels, with the last list and a problem if the service is away.
    KeyModels {
        id: i64,
        refresh: bool,
    },
    /// Answers a ModelView for the chat picker. A name can also be typed.
    PickKeyModel {
        id: i64,
        name: String,
    },
    DecideFrom {
        room: crate::RoomId,
        from: crate::SaidId,
        text: String,
        project: Option<i64>,
    },
    FindInRooms {
        room: Option<crate::RoomId>,
        text: String,
    },
    /// The changed things and history after this canvas change.
    CanvasSince {
        canvas: i64,
        since: i64,
    },
    /// The names of the agents that wait for notes on this canvas right now. Ask again when
    /// the notes change.
    WhoWaits {
        canvas: i64,
    },
    /// What agents want to see of a canvas right now, as a list of `CanvasAsk`. Ask again when
    /// `Part::CanvasAsks` changes.
    CanvasAsks,
    /// Answers whether this was the first answer. Only that one counts.
    AnswerCanvasAsk {
        ask: uuid::Uuid,
        answer: crate::CanvasAnswer,
    },
    PointAt(crate::PointAt),
    FinishShapes {
        canvas: i64,
        seen: i64,
        whole: Vec<Value>,
    },
    RoomPage {
        room: crate::RoomId,
        before: Option<crate::SaidId>,
        limit: u32,
    },
    SeenRoom {
        room: crate::RoomId,
        upto: crate::SaidId,
    },
    ListRoom {
        issue: String,
        #[serde(default)]
        hide: bool,
    },
    /// Only a window can see a chat or send a message.
    Chats(crate::ChatOp),
    /// Put a web link on an issue. Answers its number.
    AddLink {
        id: String,
        url: String,
        title: String,
    },
    /// Answers a `RowsPage`.
    Rows(Rows),
    AutomationRuns {
        team: String,
    },
    TryAutomation(crate::Automation),
    /// Answers `HouseRules`.
    HouseRules,
    /// Every version of a rule, the newest first.
    HouseRuleVersions {
        id: i64,
    },
    /// Answers `RulesTold`: what this agent gets at work in this project, or anywhere.
    RulesOf {
        crew: i64,
        project: Option<i64>,
    },
    Bell(crate::BellTarget),
    SavedViews,
    /// Answers a `Sidebar`, with its pins and layout from the same read.
    Favorites,
    Snoozed,
    /// Answers `WaitingOnYou`. Ask again when asks, crew, teams or any issue change.
    WaitingOnYou,
    /// Answers `Basics`.
    Basics,
    /// Answers a `ProjectCourse`. Ask again when the project or any issue changes.
    ProjectCourse {
        project: i64,
    },
    /// Answers a list of IDs: the issues behind one number of that course.
    ProjectDay {
        project: i64,
        day: String,
        which: crate::CourseWhich,
    },
    /// Answers an `UpdatesPage`: the updates of a project that came out before this one.
    ProjectUpdates {
        project: i64,
        before: i64,
    },
    /// Answers a list of `UpdateVersion`: what an update said before the version with this number, newest first.
    UpdateVersions {
        update: i64,
        before: i64,
    },
    /// Up to 500 issues that name this one, with tied issues first.
    NamedIn {
        id: String,
    },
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
    /// Answers a `CanGoBack`, with `limit` lines at most: what of the owner's changes can still be
    /// taken back.
    CanGoBack {
        limit: u32,
    },
    /// One `HistoryLine` with its texts whole. Ask only when somebody wants to compare them.
    HistoryTexts {
        event: i64,
    },
    /// Whether the event the window saw before a restart still has the same time and kind.
    HasEvent(Newest),
    /// Answers `Changes`, as they come on `GET /v1/changes?at=N` too.
    ChangesSince {
        at: i64,
    },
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
    /// Answers a list of `ListPreview`, including ticked lines. Nothing is filed.
    ReadList {
        team: String,
        text: String,
    },
    /// Answers a list of `MadeIssue`: what the owner's requests with these numbers filed, in the
    /// order in which it was filed, also after their answers were forgotten. Empty if they filed
    /// nothing. 1,000 numbers at most.
    MadeBy {
        requests: Vec<Uuid>,
    },
    /// Answers `Spent`: how long agents have worked on an issue. It goes by that issue, and
    /// by the clock while somebody works on it.
    TimeSpent {
        id: String,
    },
    /// Each status number and the total milliseconds spent in it, across visits.
    InStatuses {
        id: String,
    },
    /// Answers an issue as Markdown, for somebody who pastes it somewhere: the text that
    /// `non view` prints for the owner, with the times in this Mac's time zone, with every
    /// comment in the order in which they were written, and without the lines that name a
    /// command or are only there for one. What others wrote is marked as there.
    ///
    /// Ask for it when somebody wants to copy it, and don't keep it. Whatever the issue
    /// itself says names the issue in `Changes` when it changes. But the text also has what
    /// other things are called today: a status, a label, somebody of the crew, and the
    /// issues that it is tied to. Those change without this issue being named.
    AsText {
        id: String,
    },
    /// Answers `InSettings`: how many issues each status and each label has of the team with
    /// this prefix, and what its labels mean. Any change to an issue can change it, and so
    /// can one that names the parts `teams` or `labels`.
    InSettings {
        team: String,
    },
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
    /// chooses with `SetPref`. Each `mac_notices.<kind>` holds `true` or `false`.
    MacNotices,
    /// What joining the label `from` into the label `into` would do. Answers `Joining`.
    BeforeJoin {
        from: i64,
        into: i64,
    },
    /// Answers `Looks`: the looks that were saved, and the owner's own fonts. They change with
    /// the part `looks`.
    Looks,
    /// Keeps what the owner chose, or with `null` nothing any more. `Basics` has it. Not a
    /// draft: that is kept with `SetDraft`. Not the look either: see `OwnerOp::SetLook`.
    SetPref {
        key: String,
        value: Value,
    },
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
    DraftsNamed {
        keys: Vec<String>,
    },
    /// Who is in the crew, on what each is, and when it was last heard. Answers a list of
    /// `CrewMember`, by name, each with what it has and checks now.
    Crew,
    /// The same of one of them, by its number, with all of its work. Answers a `CrewMember`.
    WorkOf {
        crew: i64,
    },
    /// Asks each AI program how it is signed in, four at a time. That can take a few seconds,
    /// and longer with many accounts of a program that hangs. Answers `Accounts`.
    Accounts,
    /// Adds an account with a folder of its own. Answers its number. If the list has none for
    /// that program, its usual sign-in comes back instead, and the answer is `null`.
    AddAccount(NewAccount),
    /// Gives an account another name. `from` is the name shown when writing began or in a refusal.
    /// Everybody who runs on it stays on it. Answers the numbers of the events that
    /// `OwnerOp::Undo` takes, none if it had that name already.
    RenameAccount {
        account: WhichAccount,
        from: String,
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
    /// The folders whose file names somebody of the crew, with what the owner said to each, and
    /// whether they are asked about new ones. Answers `NameFolders`.
    NameFolders,
    /// Whether the owner is asked before a name counts that stands in the file of a new folder.
    /// On until they turn it off. Then the open questions close, and such a name counts at once.
    AskAboutFolders {
        on: bool,
    },
    /// Whether the name in the file of a folder counts, by the number of the `NameFolder`. It
    /// answers the question, or gives it another answer. For who starts from now on: whoever is
    /// on shift stays there. `seen` is the `answered_at` of the `NameFolder` that the window
    /// showed, and nothing if it showed no answer. If there is a newer answer by then, that one
    /// stays, and this is refused with 409: `detail` has `folder`, `counts` and `answered_at`.
    AnswerNameFolder {
        id: i64,
        counts: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        seen: Option<i64>,
    },
    /// The files that hooks can be in. Answers a list of `HookPlace`.
    Hooks,
    /// Looks what would change in one of them. Answers a `HookChange`.
    HookChange {
        place: String,
        does: HookDoes,
    },
    /// Changes it, after the owner has seen the lines and said yes. `seen` is that of the
    /// `HookChange`. Ask for `Hooks` again after it worked too, and show what that says: a
    /// program that read its settings before the change, and writes them after it, undoes it.
    ChangeHooks {
        place: String,
        does: HookDoes,
        seen: String,
    },
    /// Export a saved page and its children, or all shared pages. Cancel returns null.
    ExportPages {
        page: Option<i64>,
    },
    /// Answers a `PageCompare`: this version beside the page as it is now.
    PageCompare {
        page: i64,
        version: u32,
    },
    /// Answers a `PageSince`: what others changed since the owner read the page. `read`: by this
    /// reading instead, so that the marks stay while the page is open.
    PageSince {
        page: i64,
        read: Option<crate::PageReading>,
    },
    /// The owner had this version in front of them, and of what changed in it these places. Only
    /// what really stood in a window that somebody was at counts.
    SawPage {
        page: i64,
        version: u32,
        places: Vec<String>,
    },
    /// Answers a list of `PageNamedIn`: the issues that link to this page.
    PageNamedIn {
        page: i64,
    },
    /// The text of a block named `issues` after another choice in its menus. Answers a text.
    IssuesLines {
        text: String,
        team: Option<String>,
        view: Option<i64>,
        filter: Vec<serde_json::Value>,
    },
    /// Answers a list of `PageOnMap`: the pages of one project, or those of none.
    PagesMap {
        project: Option<i64>,
    },
    /// Gets a picture from the internet that a page links to, because somebody asked to see it.
    /// Answers a `data:` address.
    FarPicture {
        url: String,
    },
    /// Answers a `PageFile`: a file of a page, with the page that has it.
    PageFile {
        id: i64,
    },
    /// Saved page targets for one message, comment, note or reply.
    TextPageLinks {
        source: PageSource,
    },
    /// Saved page targets for an issue, by comment (or its description) and title.
    IssuePageLinks {
        id: String,
    },
    /// Answers a list of `ProjectFile`, newest first: those on the issues of one project or of all.
    ProjectFiles {
        project: Option<i64>,
    },
    /// Lets the owner choose a folder. Answers its path, or `null` if they didn't. `why`
    /// is the one line that they read above it.
    PickFolder {
        why: String,
    },
    /// Lets the owner save a copy of an attachment, by its number. Without a version it is
    /// the newest one. Answers where it is now, or `null` if they didn't save it. With
    /// `as_it_is`, saves a damaged file as it currently is on disk instead of refusing.
    SaveAs {
        id: i64,
        version: Option<u32>,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        as_it_is: bool,
    },
    /// Lets the owner save a file that this window made and sent, such as a picture of a canvas.
    /// Answers where it is now, or `null` if they didn't save it.
    SaveMade {
        sha: String,
        name: String,
    },
    /// Cuts out what stands in front in a picture that was sent, on this Mac and by the Mac itself.
    /// Answers the hash of another picture of the same size, with nothing around it.
    CutOut {
        sha: String,
    },
    /// Answers a list of `CanvasOfChat`: what goes along with the next message there.
    CanvasesOfChat {
        chat: i64,
    },
    /// The chat has this canvas now as it was at this change, so it goes along once for each.
    /// `thing`: the one screen of it that was sent, by its number, or `null` for all of it.
    CanvasWasSent {
        chat: i64,
        canvas: i64,
        thing: Option<u32>,
        change: i64,
        picture: Option<crate::CanvasPicture>,
    },
    /// Opens an `http` or `https` address in the owner's browser.
    OpenLink {
        url: String,
    },
    /// Opens a copy of an attachment in the program that the Mac chooses. Refused for
    /// every file that isn't surely a picture, a PDF, plain text, a sound or a video. With
    /// `as_it_is`, opens a damaged file as it currently is on disk if its kind is still safe.
    OpenFile {
        id: i64,
        version: Option<u32>,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        as_it_is: bool,
    },
    /// Shows a copy of an attachment in the Finder, whatever kind of file it is. With
    /// `as_it_is`, shows a damaged file as it currently is on disk instead of refusing.
    ShowInFinder {
        id: i64,
        version: Option<u32>,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        as_it_is: bool,
    },
    /// A browser without a window number gets one with the answer.
    Tabs {
        window: Option<u32>,
    },
    KeepTabs {
        window: u32,
        layout: WindowTabs,
    },
    /// Opens another window. `address` is one of our own page, from the first `/` on, such
    /// as `/issues/ABC-12`.
    NewWindow {
        address: String,
    },
    /// Asks in the Mac's own window. Answers `LinearKey`, or null on Cancel.
    /// On refusal, `detail.theirs` is outside text from Linear.
    AskLinearKey,
    /// Answers `LinearKey`, or null if there is none.
    LinearKey,
    /// Takes the key out of the Keychain. Answers null.
    ForgetLinearKey,
    /// PracticeLook, or null if there is no copy.
    PracticeLook,
    PracticeOpen,
    PracticeThrowAway {
        since: crate::Ms,
    },
    PracticeAgents {
        since: crate::Ms,
        on: bool,
    },
    /// Send a stopped, unfinished copy to the Trash.
    PracticeDiscard,
    /// Save the comparison through the Mac's dialog. False on Cancel.
    PracticeSaveReport {
        since: crate::Ms,
    },
    /// Linear's address for a local issue such as TST-1, or null.
    /// `since` identifies the copy that the report belongs to. Omitted inside the copy itself.
    PracticeIssueUrl {
        id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        since: Option<crate::Ms>,
    },
    /// Linear's teams with their issue counts. All names come from outside.
    PracticeTeams,
    /// Since is null for a first copy. Otherwise it identifies the copy to replace.
    PracticeStart {
        since: Option<crate::Ms>,
        teams: Vec<String>,
    },
    PracticeChoose(crate::Choices),
    /// PracticeProgress, or null if no run has begun.
    PracticeProgress,
    PracticeStop,
    /// The last comparison, with its outside Markdown and counts, or null.
    PracticeReport,
    /// Opens the program's own sign-in.
    SignIn {
        to: SignInTo,
    },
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
    /// A list of Worktree for the repositories the owner added on this Mac.
    Worktrees,
    /// Answers `Fit` for the commit at the top of this worktree.
    Fit {
        folder: PathBuf,
    },

    /// The places where this issue was worked on, newest first. Only their IDs go back.
    CodeFolders {
        id: String,
    },
    CodeLook {
        id: String,
        folder: String,
        against: crate::Against,
    },
    /// `was` is what the list says the file was called before. Without it, git would have to
    /// go through everything again for each file. `anyway` means the owner said "Show it anyway".
    CodeFile {
        id: String,
        folder: String,
        against: crate::Against,
        path: String,
        was: Option<String>,
        anyway: bool,
    },
    CodeTree {
        id: String,
        folder: String,
    },
    /// The owner chooses the app in a Mac dialog. The window names no program.
    OpenTool {
        id: String,
        folder: String,
        path: Option<String>,
    },

    // ---- Folders in Docs ----
    PickDocsFolder {
        replace: Option<i64>,
    },
    ShowDocsItem {
        id: i64,
        path: String,
        open_in: bool,
    },
    AddDocsFolder {
        pick: String,
        project: Option<i64>,
        agents: bool,
        #[serde(default)]
        agent_write: bool,
        hidden: bool,
        #[serde(default)]
        write: bool,
    },
    ChangeDocsFolder {
        id: i64,
        from: i64,
        pick: Option<String>,
        project: Option<i64>,
        agents: bool,
        #[serde(default)]
        agent_write: bool,
        hidden: bool,
        #[serde(default)]
        write: bool,
    },
    /// Paths are always relative to the chosen folder. A reveal is one read only.
    ReadDocsFolder {
        id: i64,
        visible: Vec<String>,
        path: String,
        words: String,
        offset: u32,
        reveal: bool,
        known: Option<String>,
    },

    // ---- Usage and stats ----
    /// How full the AI plans are. Answers a list of `AccountLimits`, in the order in which
    /// accounts are listed: what their programs said last. It asks no program. A new answer of
    /// one names the part `usage` in `Changes`.
    Limits,
    /// Answers `Tokens`: what was read and written on the last so many days, of which today is
    /// one. With `null` it is all that is known. After something new was counted, and when
    /// another day begins, `Changes` names the part `usage`.
    Tokens {
        days: Option<u32>,
        /// Local midnight at the start and just after the end, for calendar periods.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        range: Option<[i64; 2]>,
        // Whether to rank by API cost, and how many issues to show.
        #[serde(skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        issues: Option<(bool, u32)>,
    },
    /// Answers a list of `SessionFolder`: what would be read if tokens were counted. None in a
    /// copy that doesn't look at the AI programs on this Mac.
    SessionFolders,
    /// Turns counting tokens on or off. What was counted stays. Turned off, a look at the
    /// session files that goes on just then ends soon, and nothing more is saved.
    CountTokens {
        on: bool,
    },
    /// Answers `WorkStats`: what was done on the last so many days, of which today is one. With
    /// `null` it is everything. Every change to an issue can make this another answer.
    WorkStats {
        days: Option<u32>,
    },
    /// The small window over any app and its shortcut. Answers `QuickReply`.
    Quick(Quick),
    /// Whether Nonlinear starts when the owner logs in: sets it, or with `null` only asks.
    /// Answers how it is now.
    AtLogin {
        on: Option<bool>,
    },
    /// Only in the everyday app. Answers `NonLink` without changing anything.
    NonLink,
    /// Puts the link at the app's own fixed location, and asks nothing: the page says where that
    /// is before anybody presses. Answers `NonLink`.
    LinkNon,
    /// Whether the Mac shows notices of Nonlinear. Answers `MacShows`, and asks nobody. The
    /// app says it by itself whenever it changes, with the event `nonlinear:notices`.
    MacShows,
    /// Has the Mac ask the owner whether it may show them. Answers `MacShows` once the owner
    /// has answered, and at once if the Mac wouldn't ask any more. It asks only once ever.
    AskForNotices,
    /// Opens the Mac's own settings, at the page of Nonlinear.
    OpenNoticeSettings,
    /// Opens a copy of one of the backups in a window of its own, to look into. `backup` is
    /// the folder of the backup, exactly as `Snapshot.dir` says it. The backup itself is only
    /// read. One at a time. Answers `null` once the window is there, which takes a moment for
    /// a large backup.
    LookInside {
        backup: PathBuf,
    },
    /// Only in the window of a backup: what the owner has unpacked or changed in the folder
    /// `copies` of that copy. Answers `KeptCopies`. Ask before the window is closed: such
    /// files stay when the rest of the copy goes.
    KeptInCopies,
    /// Shows the folder kept for this backup window in the Finder.
    ShowKeptCopies,
    /// Only in the window of a backup: closes that window. The copy goes with it.
    CloseCopy,
    /// Only in the window of a backup: shows the question about going back to this backup
    /// in a window of the Nonlinear of every day, at `GO_BACK_PAGE` with the time of the
    /// backup behind it. Nothing is changed by this.
    AskToGoBack,
    /// What is known about the backups. Answers `BackupsView`.
    Backups,
    /// What a folder would be as the second backup folder, before it is chosen. Answers
    /// `SecondPlace`, with no last copy.
    LookAtFolder {
        folder: PathBuf,
    },
    /// Shows the folder with the backups on this Mac in the Finder.
    ShowBackups,
    /// Shows one of the folders from before in the Finder. `name` is one of
    /// `BackupsView.before`, and nothing else is ever shown.
    ShowFromBefore {
        name: String,
    },
    /// Takes away what going back to a backup had prepared when it was cut off, before
    /// anything was changed. Answers how many of those folders stay, because something else
    /// is in them.
    TakeAwayLeftover,
    /// What going back to one of the backups would mean, for the question before it. `backup`
    /// is its folder, exactly as `Snapshot.dir` says it. Answers `BeforeGoingBack`.
    BeforeGoingBack {
        backup: PathBuf,
    },
    /// Goes back to one of the backups. A backup of how it is now is made first, and the
    /// folder with everything as it is now is kept beside the data folder. Answers `null`
    /// when all is ready: Nonlinear stops then, and starts again from the backup. If it is
    /// refused, nothing was changed.
    GoBack {
        backup: PathBuf,
    },
    /// Keeps an address of our own page at the front of `lately.json` (50 at most). Opening a
    /// page isn't history, so this makes no event and can't be undone.
    KeepLately {
        address: String,
    },
    /// The addresses that were open lately, newest first, without anything in the trash, gone,
    /// or in a team that isn't there any more. Answers a list of strings.
    Lately,
    /// Answers RunningNow. Follow the running and crew parts.
    Running(crate::RunningFor),
    /// Answers a list of RunningCount, one for each agent.
    RunningCounts,
    /// Answers RunningText. Ask only while the line is open.
    RunningText {
        id: String,
    },
    /// Ask once, only for a line that says it stops here.
    StopRunning {
        id: String,
    },
    Pauses,
    WorkStop,
    StopAll {
        after_step: bool,
    },
    ResumeAll {
        event: i64,
    },
    PreviewUndo {
        crew: i64,
        since: crate::Ms,
        before: Option<i64>,
    },
    GitWork {
        team: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        page: Option<crate::GitPage>,
    },
    WhereItWouldStart {
        issue: String,
    },
    ShowFolder {
        issue: String,
    },
    SharedWork {
        issue: String,
    },
    CodeOpen {
        id: String,
        folder: String,
        path: String,
        edit: Option<crate::CodeEdit>,
        older: Option<i64>,
    },
    CodeSave {
        id: String,
        folder: String,
        path: String,
        edit: crate::CodeEdit,
    },
    CodeDrafts {
        id: String,
        after: Option<Uuid>,
    },
    CodeDraft {
        id: String,
        key: Uuid,
        seen: Option<Uuid>,
        draft: Option<crate::CodeDraft>,
    },
    CodeFind {
        id: String,
        folder: String,
        query: crate::CodeQuery,
        next: Option<Uuid>,
        offset: Option<usize>,
    },
    /// Run and Test in one work folder. Answers `CodeRuns`.
    CodeRuns {
        id: String,
        folder: String,
    },
    /// Answers `CodeRunText`.
    CodeRunText {
        run: Uuid,
    },
    /// Asks the Mac to show the pane for Run or Test, which the owner answers there. `write` begins
    /// with the field for the command. A page can neither say the command nor the answer.
    CodeRunPane {
        id: String,
        folder: String,
        kind: crate::CodeRunKind,
        write: bool,
    },
    CodeRunStop {
        run: Uuid,
    },
    /// The last 200 lines, to be looked at before they go anywhere. Answers `CodeRunLast`.
    CodeRunLast {
        run: Uuid,
    },
    /// Puts exactly what was shown on the issue, as a file from outside, with the owner's words.
    CodeRunSend {
        id: String,
        run: Uuid,
        shown: Uuid,
        say: String,
    },
    /// Only the lists on disk. Answers ToolInventory.
    Tools,
    /// Change a previous answer only if it is still the one shown.
    SameTool {
        pair: crate::ToolPair,
        // Only an explicit null clears the saved answer.
        #[serde(deserialize_with = "Option::deserialize")]
        same: Option<bool>,
    },
    /// One memory or rule preference. A missing value is null. Returns the events for Undo.
    SetChatContext {
        key: String,
        from: Value,
        to: Value,
    },
    WriteDocsText {
        id: i64,
        revision: i64,
        edit: crate::DocsEdit,
    },
    DocsChanges {
        id: i64,
        change: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        before: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        limit: Option<u32>,
    },
    Finding,
    ChangeFinding(crate::FindingAction),
    CrewTalk,
    SetCrewTalk {
        from: crate::CrewTalk,
        to: crate::CrewTalk,
    },
    ReviewQueue {
        team: String,
        project: Option<i64>,
        page: crate::QueuePage,
    },
    IssueForPull {
        team: String,
        project: Option<i64>,
        pull: i64,
        head: String,
        title: String,
        anyway: bool,
    },
    SendReview(crate::ReviewBatch),
    PullReview {
        pull: i64,
        head: String,
    },
    ReviewFile {
        pull: i64,
        head: String,
        base: String,
        path: String,
        anyway: bool,
    },
    /// Somebody pressed “Refresh”: the plans are looked at again at once. Only what Nonlinear does
    /// by itself waits ten minutes.
    RefreshLimits,
    ReadStyles {
        look: Option<crate::ProjectLook>,
        css: String,
        html: Option<String>,
    },
}

/// All the page may see of a saved key. Both names are outside text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct LinearKey {
    pub whose: String,
    pub workspace: String,
    pub since: crate::Ms,
}

/// Signs of what an agent can use. Nothing in the project was run.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Fit {
    pub at: crate::Ms,
    /// The full commit ID, or an empty string if there was none to look at.
    pub commit: String,
    pub points: Vec<Point>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Point {
    pub what: FitWhat,
    /// `null` when the files couldn't tell us.
    pub there: Option<bool>,
    pub good_for: &'static str,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum FitWhat {
    Tests,
    OneCommandBuilds,
    AGuideForAgents,
    #[serde(rename = "checks_on_github")]
    ChecksOnGitHub,
    AReadyFile,
    WhatTheTestsNeed,
    MainIsProtected,
    DoneMeansThatCanBeTested,
}

/// Where the window of the Nonlinear of every day asks whether to go back to a backup. The
/// time of the backup follows, as `Snapshot.at` says it.
pub const GO_BACK_PAGE: &str = "/settings/backups?go_back=";

/// The top of "Waiting on you", across all teams.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WaitingOnYou {
    pub waiting: u32,
    /// How many of them each team has, by its prefix. None that has nothing. What belongs to no
    /// team, such as a notice, is only in `waiting`.
    pub teams: Vec<(String, u32)>,
    pub waits_for_me: Option<u32>,
    /// Agents on shift for whom new work is on hold.
    pub held_agents: u32,
}

/// What is known about the backups.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct BackupsView {
    /// Every backup on this Mac, the newest first.
    pub snapshots: Vec<crate::Snapshot>,
    /// What all of them take on the disk, with their files.
    pub bytes: u64,
    /// The last one didn't work: why and what to do, in words. `null` if it did, or if none
    /// was tried yet.
    pub failed: Option<String>,
    /// The folder of the backups on this Mac can't be read: why, in words. Then nobody knows
    /// which there are, and `snapshots` is empty.
    pub cant_be_read: Option<String>,
    /// The folder that every backup is copied to as well, if one is chosen.
    pub second: Option<SecondPlace>,
    /// Whether iCloud Drive is there on this Mac, and where.
    pub cloud: Cloud,
    /// What going back to a backup had prepared when it was cut off, before anything was
    /// changed. It can be taken away.
    pub leftover: Option<Leftover>,
    /// The folders with everything as it was before Nonlinear went back to a backup, the
    /// newest first. They are beside the data folder, and nothing in Nonlinear takes one
    /// away. `show_from_before` shows one in the Finder.
    pub before: Vec<FromBefore>,
    /// A backup is being made now.
    pub is_running: bool,
    /// One of them is open to look into.
    pub is_looked_into: bool,
}

/// A folder for the second copy of every backup.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SecondPlace {
    pub kind: PlaceKind,
    /// Such as "iCloud Drive", or the name of the disk or of the folder.
    pub name: String,
    /// The folder that was chosen.
    pub folder: PathBuf,
    /// When the newest copy in it was made, as far as that is known.
    pub last_copy: Option<crate::Ms>,
    pub state: PlaceState,
    /// Why it failed and what to do, in words.
    pub why: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PlaceKind {
    /// A folder that is copied to the internet by itself.
    Cloud,
    /// A folder on another disk.
    Disk,
    Folder,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PlaceState {
    Works,
    /// It works, but it is on the disk where Nonlinear's own backups are.
    SameDisk,
    /// The folder isn't there, or its disk doesn't answer.
    Away,
    Failed,
}

/// Whether iCloud Drive is there on this Mac.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Cloud {
    /// Its folder is there, at this path.
    On(PathBuf),
    Off,
    /// Nobody may look.
    Unknown,
}

/// What going back to a backup had prepared when it was cut off.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Leftover {
    /// What all of it takes on the disk.
    pub bytes: u64,
    /// When that was, the last time.
    pub at: crate::Ms,
    /// How many times something was left. Taking away takes all of it.
    pub many: u32,
}

/// A folder with everything as it was before Nonlinear went back to a backup.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FromBefore {
    /// The folder's name, such as "Nonlinear before December 27".
    pub name: String,
    /// When Nonlinear went back.
    pub at: crate::Ms,
    /// Whether a folder of that name is there now. The owner may have moved it.
    pub is_there: bool,
}

/// What the owner has to know before Nonlinear goes back to a backup.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct BeforeGoingBack {
    /// When the backup was made.
    pub to: crate::Ms,
    /// What happened after that, so it isn't in the backup.
    pub since: Since,
    /// What the folder with everything as it is now will be called.
    pub kept_as: String,
    /// How many agents have an issue now. `null` if a damaged database can't say it.
    pub working: Option<u32>,
}

/// What happened after a backup was made.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Since {
    /// What somebody did. What Nonlinear noted by itself, such as a backup, isn't counted.
    Counted {
        /// Issues that were filed since and aren't in the trash now.
        issues: u32,
        /// Comments that were written since and aren't in the trash now, on such issues.
        comments: u32,
        /// Messages the owner sent in chats that aren't in the trash now.
        chat_messages: u32,
        /// Everything else in the history.
        others: u32,
    },
    /// It can't be known: the history of the backup isn't the beginning of the one that is
    /// here, or it can't be read. That is never "nothing".
    Unknown,
}

/// The link to the command inside this app.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NonLink {
    pub path: String,
    pub linked: bool,
    /// What stands in the way of making the link.
    pub problem: Option<String>,
    // The shell word to copy when Terminal can't use the short name.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub command: Option<String>,
}

/// What stays of a copy of a backup when its window is closed, because the owner made it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct KeptCopies {
    /// The folder `copies` of the copy.
    pub folder: PathBuf,
    /// How many files in it aren't as Nonlinear made them. 10,000 at most are counted.
    pub files: u32,
    /// How many other things the owner put into the folder of the copy, beside `copies`.
    /// They keep the folder too.
    pub others: u32,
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
