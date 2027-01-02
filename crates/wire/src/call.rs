//! What goes to the server and what comes back.
//!
//! A call goes to `POST /v1/call` with the caller's key in the header
//! `Authorization: Bearer …`. What is in a call is refused if the server doesn't
//! know it. What is in a reply is not, so that a newer server can say more.

use std::collections::BTreeMap;
use std::path::PathBuf;

use serde::de::Error;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::{
    Change, Edit, Had, ListFilter, Look, Ms, NewAsk, NewCrew, NewHandoff, NewIssue, NewLabel,
    NewProject, Notice, Process, ProofFile, ReadLines, Report, ShownInTrash, Sign, Snapshot,
    ToTrash, TrashId, WindowOp,
};

/// The largest call, in bytes.
pub const MAX_CALL: usize = 5 * 1024 * 1024;

/// The longest description or comment, in characters. A log of 1 MB fits.
pub const MAX_TEXT: usize = 2_000_000;

/// The largest file that can be kept, in bytes.
pub const MAX_FILE: u64 = 500 * 1024 * 1024;

/// The header in which sending or fetching a file says where the agent is: a
/// `Place` as JSON, with every character outside plain ASCII written as `\u`
/// escapes. It may be left out. Then the file still moves, but it is no sign
/// that the agent is there.
pub const PLACE_HEADER: &str = "nonlinear-place";

/// One request.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Call<O = Op> {
    /// Repeating a call with the same id gets the first answer again, and does
    /// nothing new.
    pub request_id: Uuid,
    pub place: Place,
    // Whether the agent will see the notice that comes with the answer.
    #[serde(default)]
    pub is_read: bool,
    /// Only beside what is said about a run: `Op::Run` of a hook, and `Op::SignOn` of `non run`.
    /// Nobody gets to see it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub with: Option<RunsWith>,
    pub op: O,
}

/// With which model a run works, and how hard it thinks. Each is what a program says by itself,
/// and empty if it doesn't.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct RunsWith {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
}

impl RunsWith {
    /// Nothing if neither is said. An empty word says nothing.
    pub fn said(model: Option<&str>, effort: Option<&str>) -> Option<RunsWith> {
        let said = |word: Option<&str>| word.filter(|word| !word.is_empty()).map(str::to_owned);
        let with = RunsWith {
            model: said(model),
            effort: said(effort),
        };
        (with != RunsWith::default()).then_some(with)
    }
}

/// Where a call comes from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Place {
    /// The agent program.
    pub program: String,
    /// The whole path of the folder it is in.
    pub folder: PathBuf,
    /// The top of the git worktree that the folder is in, if it is in one.
    #[serde(default)]
    pub worktree: Option<PathBuf>,
    /// The name of this run, if it has one: the one that `non run` gave it, or else
    /// the agent program's own.
    #[serde(default)]
    pub session: Option<String>,
    /// In a run that `non run` named, the agent program's own name for it. A program
    /// that was started inside another one has the same `session`, and only this
    /// tells the two apart.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub program_run: Option<String>,
    /// A hook says which settings worked. A companion signing on late says that
    /// the program started on its usual sign-in. The path is kept nowhere.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub settings: Option<SettingsOf>,
}

/// The folder in which a program finds its settings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SettingsOf {
    /// It was given none, so it is the usual one in the home folder.
    Usual,
    /// The one that it was given: see `AiProgram::folder_variable`.
    Folder(PathBuf),
}

/// The agent programs whose commands always say which run they come from, by the name
/// that their hooks give too. Claude Code puts it into the environment of every command
/// that its agent runs. Codex has such a variable as well, but nobody has seen yet that it
/// is the name its hooks give, so it isn't one of these.
///
/// This is the one place that says so. `non` goes by it for which name a command gives,
/// and the server for whose session one without a name can be.
const NAME_THEIR_RUN: [&str; 1] = ["claude"];

/// Whether the commands of this agent program always name their run.
pub fn names_its_run(program: &str) -> bool {
    NAME_THEIR_RUN.contains(&program)
}

/// What is asked for. The fields are those of the `Store` method of the same
/// name, and the answer is what that gives back.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Op {
    /// Look for activity after an event, or start with notes that are still waiting.
    Wait {
        canvas: Option<i64>,
        after: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hold_ms: Option<u32>,
    },
    Canvas {
        id: i64,
        at: Option<i64>,
    },
    CanvasList(crate::CanvasOf),
    CanvasNew(crate::NewCanvas),
    CanvasDraw(crate::Draw),
    /// Answers `ScreenSaved`.
    CanvasScreen(crate::PutScreen),
    /// The HTML of a screen, by its number or name. Answers `ScreenView`.
    CanvasHtml {
        canvas: i64,
        thing: String,
        /// The one that is there now, if nothing is said.
        #[serde(default)]
        version: Option<u32>,
        /// Only this part of it.
        #[serde(default)]
        part: Option<String>,
        /// For a file that a browser opens. Refused if it could do anything there.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        to_save: Option<bool>,
        /// The number and version of another screen there, or of an earlier one of this screen. The
        /// answer then says which part is which, in `ScreenView::beside`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        beside: Option<(u32, u32)>,
    },
    /// Answers `Drawn`.
    CanvasPicture(crate::PutPicture),
    /// The look of the project that a canvas belongs to. Answers `ProjectLook` or `null`.
    CanvasLook(i64),
    /// Both need an open window, and wait for its answer.
    CanvasShot(crate::CanvasShot),
    CanvasCheck(crate::CanvasCheck),
    CanvasUndo {
        canvas: i64,
        change: Option<i64>,
        anyway: Option<String>,
    },
    /// A screen that somebody was asked for won’t come, and why. For that agent and the owner.
    /// Answers `Drawn`.
    CanvasRelease {
        canvas: i64,
        /// Its name, or its number as `#3`.
        thing: String,
        why: String,
        /// The note that asked for it. Nothing happens if there is a newer one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        request: Option<i64>,
    },
    Notes(crate::NotesOf),
    AddNote(crate::NewNote),
    AnswerNote {
        note: i64,
        text: String,
        did: bool,
        change_ref: Option<String>,
    },
    Rooms,
    Say(crate::Say),
    ReadNew,
    ReadRoom {
        room: crate::RoomId,
        before: Option<crate::SaidId>,
    },
    Cycles {
        team: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        show: Option<i64>,
    },
    /// The plan of a team as a list. `after`: the `next` of the part before, or 0 for the first ones.
    /// Without it the last 10 that are over come first. Answers `CyclesPage`.
    CyclesPage {
        team: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        after: Option<i64>,
    },
    Roadmap,
    /// Review of a branch before its pull request. Answers a ReviewPage.
    Reviews {
        id: String,
    },
    /// A change to the review. Answers the numbers of its events.
    Review {
        id: String,
        change: crate::ReviewAction,
    },
    /// The votes on an issue. Without one those that wait for the caller, and for the owner all
    /// that run or that nothing was made of yet, 20 issues at a time. `rounds`: at most so many
    /// that are over, and ten without it. `after`: the `next` of the part before. Answers
    /// `VotesPage`.
    Votes {
        id: Option<String>,
        #[serde(default)]
        rounds: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        after: Option<i64>,
    },
    /// Says how big an issue is, in the vote that runs on it. Without a size the caller can't
    /// say. It needs no claim, and a second one takes the place of the first. Answers
    /// `VoteTaken`.
    Vote {
        id: String,
        size: Option<f64>,
        #[serde(default)]
        why: String,
    },
    Automations {
        team: String,
    },
    Templates {
        team: Option<String>,
    },
    /// The owner's rules that count for whoever asks. Answers `RulesTold`.
    Rules,
    Triage {
        team: Option<String>,
    },
    Judge {
        ids: Vec<String>,
        verdict: crate::TriageAnswer,
    },
    /// Like Create, with the filing receipt for the command line.
    Submit {
        template: Option<String>,
        issue: NewIssue,
        anyway: bool,
        blocked_by: Vec<String>,
    },
    /// Answers `Me`.
    Whoami,
    /// For somebody whose name the crew doesn't have. Answers the line that they have to
    /// hear if that is because Nonlinear went back to a backup from before they were added,
    /// and nothing otherwise.
    LeftOut {
        name: String,
    },
    /// Starts a session in the call's place, or carries on the one there.
    /// Answers its id.
    SignOn {
        #[serde(default)]
        hooked: bool,
        #[serde(default)]
        wrapped: bool,
        #[serde(default)]
        take_over: bool,
    },
    /// Only from the companion of `non run`: which process its program is, or that nobody can
    /// say. If the end of the program is never said, the server finds it out by that. Answers
    /// whether it is noted.
    RunsAs {
        process: Option<Process>,
    },
    /// Which account the agent that asks runs on. Answers `RunsOn`.
    RunsOn,
    /// Also fine for an agent that is off shift already. Refused for one that is
    /// still on shift somewhere else.
    SignOff,
    /// Whose run the one in the call's place is, for a hook that finds no name where it
    /// runs. Answers the name of the crew member on shift in exactly this run, a list
    /// of their names if several share it, or `null`. The folder says nothing here.
    WhoseRun,
    /// The retired member's name or `null`. A run's number takes precedence
    /// because the name it started with may now belong to somebody else.
    Retired {
        name: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        crew: Option<i64>,
    },
    /// Whether a name counts that stands in the file of a folder. `folder` is where that folder
    /// really is, and `repo` what git keeps for the whole repository, if the file is at the top
    /// of one. If the owner hasn't said so yet, this asks them, once, unless they have turned that
    /// off. When `repo_unknown` says the look didn't finish, a no for this name in any repository
    /// still counts. Answers a `NameCounts`.
    ///
    /// It counts for a run that is on shift under that name already, and for a name that the crew
    /// never had: there is nobody that somebody could pass for.
    NameInFolder {
        name: String,
        folder: PathBuf,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        repo: Option<PathBuf>,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        repo_unknown: bool,
    },
    /// Answers a list of `NextItem`. A hold goes beside it in `Reply.held`.
    /// A limit of 0 is none, here and below.
    Next {
        area: Option<String>,
        limit: usize,
    },
    /// Answers a list of `IssueView`.
    List(ListFilter),
    /// Answers a list of areas, each with its number of open issues.
    Areas {
        team: Option<String>,
    },
    /// The projects of the teams that the caller works in, by team and name. Answers a list
    /// of `ProjectLine`.
    Projects,
    /// The overview of a project, by its number or its name.
    ProjectPlan {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        before: Option<i64>,
        project: String,
    },
    /// Correct a published project update. Only its author and the owner may do this.
    EditUpdate {
        project: String,
        revision: i64,
        health: crate::ProjectHealth,
        text: String,
    },
    /// Writes the draft of an update for a project. The owner publishes it.
    DraftUpdate {
        project: String,
        /// The draft revision being edited, if there was one.
        #[serde(default)]
        over: Option<i64>,
        health: crate::ProjectHealth,
        text: String,
    },
    /// What the caller has claimed or owns, in any team, as `IssueView`.
    Mine,
    /// Answers an `IssueView`.
    View {
        id: String,
    },
    /// Answers a list of `CommentView`, oldest first.
    Comments {
        id: String,
    },
    /// The web links on one issue, oldest first.
    Links {
        id: String,
    },
    /// Which file an attachment is, by its number. Without a version it is the
    /// newest one. Answers an `AttachedFile`.
    File {
        id: i64,
        version: Option<u32>,
    },
    /// Answers a list of `Hit`.
    Search {
        words: String,
        limit: usize,
    },
    /// Answers the brief as Markdown.
    Brief {
        id: String,
        part: Option<String>,
    },
    /// What the owner linked under this GitHub name. Answers `RepoView`.
    Repo {
        name: String,
    },
    /// The folder where this claim's work continues.
    Started {
        id: String,
        repo: String,
        branch: String,
        folder: PathBuf,
        made: bool,
        on: Option<String>,
    },
    /// The exact commit this agent may merge, if any. Answers `MergeView`.
    ToMerge {
        repo: String,
        branch: String,
        number: Option<u32>,
    },
    /// Answers a `ClaimReply`. `with` names the other issues of the same command.
    Claim {
        id: String,
        #[serde(default)]
        anyway: bool,
        #[serde(default)]
        with: Vec<String>,
    },
    Unclaim {
        id: String,
        reason: Option<String>,
    },
    Fields {
        team: Option<String>,
    },
    SetField {
        id: String,
        field: String,
        value: Option<String>,
    },
    React(crate::React),
    /// Answers the comment's number.
    Comment {
        id: String,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        outside: bool,
        body: String,
    },
    Handoff {
        id: String,
        handoff: NewHandoff,
    },
    /// Puts a file that was sent before on an issue. `from` is the path that it had, if that
    /// wasn't in the folder where the agent works. With `file` it becomes the newest version of
    /// the one on that issue with this number, whatever `name` says, and is refused if that one
    /// is in the trash or gone. Without it, the first one of this name gets it. Answers `Attached`.
    Attach {
        issue: String,
        name: String,
        sha: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        file: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        from: Option<String>,
    },
    /// Puts a file that was sent before on a page, as a file of its own whatever its name, or with
    /// `file` as the next version of that one. The text of the page stays as it is and shows the
    /// file only once somebody writes `/file/` with its number there. Answers `Attached`.
    AttachToPage {
        page: i64,
        name: String,
        sha: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        file: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        from: Option<String>,
    },
    Prove {
        id: String,
        line: Option<u32>,
        text: String,
        attachment: Option<ProofFile>,
    },
    /// Answers an `Outcome`.
    Check {
        id: String,
        // Who had the issue when the owner saw it in the window.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        had: Option<Had>,
        pass: bool,
        text: String,
    },
    /// Answers the question's number.
    Ask(NewAsk),
    /// Answers a list of `AskView`.
    AskList,
    /// Passes on an answer that the owner gave in chat. `issue` is the question's
    /// number or its issue's ID. Answers the `AskView`.
    AskAnswered {
        issue: String,
        answer: Option<String>,
    },
    /// If `why` is `null`, the issue isn't stuck any more. While it waits for a check, an
    /// agent can take off or replace only what it said itself. Answers what `Edit` does.
    Stuck {
        id: String,
        #[serde(deserialize_with = "Option::deserialize")]
        why: Option<String>,
    },
    /// Answers the issue's ID. All of it is there then, or nothing: its status, its owners,
    /// its day and its files too. An agent that says a status or owners hears who can.
    Create {
        issue: Box<NewIssue>,
        #[serde(default)]
        anyway: bool,
        /// The IDs of the issues that it waits for.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        blocked_by: Vec<String>,
    },
    /// File a list in one step. Answers the IDs in order, and `Reply::filed` beside them. Each entry in `under` is
    /// null or the zero-based index of an earlier issue in the list.
    CreateMany {
        issues: Vec<NewIssue>,
        under: Vec<Option<usize>>,
        #[serde(default)]
        anyway: bool,
    },
    /// All of these changes or none. An agent may change some fields of an issue that it
    /// works on, or that it filed and nobody else has, as long as that one neither waits
    /// for a check nor is finished. Answers the numbers of the events that can be taken
    /// back.
    Edit(Vec<Edit>),
    /// The same for one issue, together with what it waits for: all of it or nothing. For
    /// this an agent has to be allowed to change the issue itself. Answers the numbers of
    /// the events in the issue's own history, none if all of it was so already.
    EditIssue {
        id: String,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        outside: bool,
        changes: Vec<Change>,
        /// The IDs of issues that block it from now on.
        #[serde(default)]
        blocked_by: Vec<String>,
        /// The IDs of issues that don't block it any more.
        #[serde(default)]
        not_blocked_by: Vec<String>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        related: Vec<String>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        not_related: Vec<String>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        duplicate: Vec<String>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        not_duplicate: Vec<String>,
    },
    /// `from` blocks `to`, is `related` to it or is a `duplicate` of it. An agent may say
    /// so if it may change one of the two. What is blocked, or is the duplicate, has to be
    /// in a team where it works. Answers what `Edit` does.
    Relate {
        from: String,
        kind: String,
        to: String,
    },
    /// Takes that back. Also fine if it wasn't so. Answers what `Edit` does.
    Unrelate {
        from: String,
        kind: String,
        to: String,
    },
    Resolve {
        id: String,
        text: String,
    },
    /// Answers an `Outcome`.
    Done {
        id: String,
        // Who had the issue when the owner saw it in the window.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        had: Option<Had>,
        text: String,
    },
    /// Answers the fact's number.
    Learn {
        kind: String,
        text: String,
        source: Option<String>,
        project: Option<i64>,
    },
    /// Only a sign of life. Refused if there is no session to keep going.
    Heard {
        sign: Sign,
    },
    /// What a hook or `non run` says about the run in the call's place. Answers
    /// `Reported`. It counts as a sign of life for that very run, and for no other.
    Run(Report),
    /// What a hook sees in this exact run. Answers whether it belongs to the caller.
    Runs(crate::RunsSaid),
    /// The agent has got to see this notice.
    Told {
        notice: Notice,
    },
    Owner(OwnerOp),
    Window(WindowOp),
    /// Folders shared with this caller. Never includes a path on the Mac.
    Folders,
    Folder {
        name: String,
        path: String,
        offset: u32,
    },
    Pages {
        project: Option<i64>,
        words: String,
    },
    Page {
        page: i64,
        version: Option<u32>,
        section: Option<String>,
    },
    PageVersions {
        page: i64,
    },
    /// What a code block named `issues` lists, by the text in it. Answers an `IssuesBlock`.
    IssuesBlock {
        text: String,
        #[serde(default)]
        offset: u32,
        // The window reads the whole expanded list in one snapshot.
        extra: Option<u32>,
    },
    NewPage(crate::NewPage),
    WritePage(crate::WritePage),
    /// What waits beside a page, and the last `past` that were decided. Answers `PageSuggestions`.
    Suggestions {
        of: crate::SuggestionsOf,
        past: u32,
    },
    /// Answers `SuggestionsAnswered`.
    AnswerSuggestions(crate::AnswerSuggestions),
    CheckPage {
        page: i64,
        until: Option<String>,
        how: String,
    },
    PageWrong {
        page: i64,
        words: String,
    },
    /// Terminal only. The Mac asks the owner before making any change.
    AskPause {
        what: crate::PauseWhat,
        until: Option<crate::Ms>,
        resume: bool,
    },
    /// Edit the text of an issue attachment. The starting text always comes
    /// from this file's own history. Answers Attached.
    AttachText {
        file: i64,
        from: u32,
        text: String,
    },
    /// Replace the text read from a shared folder. The stamp binds this
    /// version to the owner's current grant, folder and relative path.
    EditFolder {
        name: String,
        path: String,
        from: String,
        text: String,
    },
    /// Answers Finds. Zero takes every result, no number uses the owner's choice.
    Find {
        words: String,
        limit: Option<usize>,
        how: crate::How,
        #[serde(default)]
        expand: bool,
    },
    Map {
        name: Option<String>,
        all: bool,
    },
    /// The newest requests first, with both rounds of each together. Answers `OpinionsPage`.
    Opinions {
        id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        limit: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        offset: Option<u32>,
    },
    Opinion {
        id: String,
        round: i64,
        reply: crate::OpinionReply,
    },
    /// A question isn't needed any more. For the agent that asked it, and for the owner.
    AskNotNeeded {
        ask: i64,
    },
}

/// The list as shown in the trash. If unsent drafts would go, the server answers
/// with a question and a mark in `detail.shown`. Send the same list in `these`
/// with that mark in `anyway` only after the owner has agreed.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(untagged)]
pub enum EmptyTrash {
    These(Vec<ShownInTrash>),
    Confirmed {
        these: Vec<ShownInTrash>,
        anyway: String,
    },
}

// Trying both forms in turn would hide the reason for a refusal, such as
// an unknown kind of thing in the list. Its shape already tells us which.
impl<'de> Deserialize<'de> for EmptyTrash {
    fn deserialize<D: Deserializer<'de>>(from: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Confirmed {
            these: Vec<ShownInTrash>,
            anyway: String,
        }
        let value = Value::deserialize(from)?;
        if value.is_array() {
            let these = Vec::deserialize(value).map_err(D::Error::custom)?;
            return Ok(Self::These(these));
        }
        let Confirmed { these, anyway } =
            Confirmed::deserialize(value).map_err(D::Error::custom)?;
        Ok(Self::Confirmed { these, anyway })
    }
}

/// What only the owner may ask for.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum OwnerOp {
    Follow {
        what: crate::BellTarget,
        level: crate::Bell,
    },
    ViewBell {
        view: i64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        begins: Option<bool>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        finished: Option<bool>,
    },
    SaveView(crate::SavedView),
    SetFavorites(crate::SetFavorites),
    Snooze(crate::Snooze),
    SaveField(crate::OwnField),
    SettleNote {
        note: i64,
        settled: bool,
    },
    /// Says where a note belongs now, in a file or on its original canvas.
    PlaceNote {
        note: i64,
        at: crate::NoteAt,
    },
    /// Answers `ScreenSaved`.
    ChangePart(crate::ChangePart),
    /// Makes an older version the newest one. `seen`: the version that stood there in the preview.
    /// With another one by now it is refused. Answers `ScreenSaved`.
    ScreenBack {
        canvas: i64,
        thing: u32,
        version: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        seen: Option<u32>,
    },
    /// Brings back what was on the canvas at an earlier change. What was added since stays. `seen`:
    /// the change that the preview showed. With another one by now it is refused. Answers `Drawn`.
    CanvasBack {
        canvas: i64,
        to: i64,
        seen: i64,
    },
    /// Answers `ScreensAsked`.
    AskScreens(crate::AskScreens),
    /// A note on a canvas that is for nobody, or for somebody who is gone, is for this agent now.
    GiveNote {
        note: i64,
        who: String,
    },
    /// Answers the number of the note.
    AskInstead(crate::AskInstead),
    /// Answers the numbers of the notes, one for each.
    AskOpinions(crate::AskOpinions),
    /// Files an issue made of a note. Answers what `FileIssue` does.
    NoteToIssue {
        note: i64,
        issue: NewIssue,
        #[serde(default)]
        anyway: bool,
    },
    /// The same for the design that was picked on a canvas. `kept` is what the owner looked at. It is
    /// refused if something else is picked by now, be it only another size, mode or look. Each of the
    /// `notes` adds its line to "done means", and belongs to the issue from then on.
    PickToIssue {
        canvas: i64,
        thing: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        kept: Option<crate::PickedAs>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<crate::NoteLine>>"))]
        notes: Vec<crate::NoteLine>,
        issue: NewIssue,
        #[serde(default)]
        anyway: bool,
    },
    /// Puts a note or a design on an issue that is there already: `words` as a comment, and the link
    /// both ways. The `notes` go along with a design. Answers the numbers of the events that can be
    /// taken back.
    AddToIssue {
        what: crate::CanvasPiece,
        issue: String,
        words: String,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<i64>>"))]
        notes: Vec<i64>,
    },
    SaveInitiative {
        from: Option<crate::Initiative>,
        to: crate::Initiative,
    },
    CycleDates {
        cycle: i64,
        starts_on: String,
        ends_on: String,
        from: (String, String),
        // The adjacent cycles as the preview showed them.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        beside: Option<Vec<(i64, String, String)>>,
    },
    /// Asks these crew members how big each of the issues is, apart from each other. Without
    /// `until` the vote ends when the owner says so. Answers the numbers of the votes.
    AskForVote {
        ids: Vec<String>,
        who: Vec<String>,
        #[serde(deserialize_with = "Option::deserialize")]
        until: Option<Ms>,
    },
    EndVote {
        vote: i64,
    },
    /// Leaves the estimate as it is, and the result of the vote goes from the issue. Answers what
    /// `Op::Edit` does.
    SettleVote {
        vote: i64,
    },
    SaveAutomation {
        from: Option<crate::Automation>,
        to: crate::Automation,
        before: Option<i64>,
    },
    SkipAutomation {
        rule: i64,
        at: crate::Ms,
    },
    UndoAutomation {
        anyway: Option<String>,
        rule: i64,
        events: Vec<i64>,
    },
    SaveTemplate {
        /// The defaults the owner agreed to replace, as they saw them.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        replace: Option<Vec<(i64, String, crate::DefaultFor)>>,
        from: Option<crate::IssueTemplate>,
        to: crate::IssueTemplate,
    },
    /// Answers `SavedHouseRule`. `not_a_key`: the owner has looked at what seemed to be a key
    /// or a password in it, and says that it is none.
    SaveHouseRule {
        from: Option<crate::HouseRule>,
        to: crate::HouseRule,
        #[serde(default)]
        not_a_key: bool,
    },
    /// Adds a milestone, changes one or gives it another place. `before` is the one that it
    /// stands before then, and without one it stands last.
    SaveMilestone {
        from: Option<crate::MilestoneForm>,
        to: crate::MilestoneForm,
        before: Option<i64>,
    },
    /// Discards the saved draft the owner saw. Answers the event for Undo. `unsaved` is what
    /// stands in the fields and isn't in the draft yet: it goes into it first, so Undo brings
    /// that back too.
    DiscardUpdate {
        project: i64,
        draft: i64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        unsaved: Option<crate::UpdateWords>,
    },
    /// Publishes an update. `draft` is the one that it began with.
    PublishUpdate {
        project: i64,
        draft: Option<i64>,
        health: crate::ProjectHealth,
        text: String,
    },
    TriageRule {
        team: String,
        from: crate::TriageRule,
        to: crate::TriageRule,
    },
    /// Answers the team's number.
    AddTeam {
        prefix: String,
        name: String,
    },
    /// Answers the project's number.
    AddProject(NewProject),
    /// A status of a kind, right after the others of that kind. Answers its number.
    AddStatus {
        /// The team's prefix.
        team: String,
        name: String,
        kind: String,
    },
    /// Answers the label's number.
    AddLabelToTeam(NewLabel),
    /// Puts an issue into the column of a status, right below the issue `after`, or at
    /// the top if that is `null`. `from` is the status in which the window showed it. In
    /// another one it stays where it is, and the refusal says where. `had` is who had it
    /// on its card, and `null` or nothing is nobody: if the move would end the claim of
    /// somebody else, it stays where it is too, and the refusal says who has it. Answers
    /// what `Op::Edit` does.
    Place {
        id: String,
        from: i64,
        status: i64,
        #[serde(deserialize_with = "Option::deserialize")]
        after: Option<String>,
        #[serde(default)]
        had: Option<Had>,
    },
    /// Moves issues to the team with this prefix. Each gets a new number there, and its
    /// old ID still finds it. Answers `MovedToTeam`.
    ///
    /// The claim on an issue ends if its agent may not work in that team. `had` says who had
    /// each issue when it was shown, by its ID as in `ids`, and leaves out those that nobody
    /// had. It is as in `Place`: if a claim would end that wasn't shown, nothing is moved.
    MoveToTeam {
        ids: Vec<String>,
        team: String,
        #[serde(default)]
        had: BTreeMap<String, Had>,
    },
    /// Answers the crew member's number. Its key is only ever in the file.
    AddCrew(NewCrew),
    /// Answers what `Op::Edit` does. Refused for somebody who is retired.
    RenameCrew {
        id: i64,
        name: String,
    },
    /// The owner's own answer to a question. It also closes one of Nonlinear's own notices,
    /// in any words that aren't empty, and no other call does. Such a closing decides
    /// nothing, so it adds nothing to the shared brain.
    Answer {
        ask: i64,
        answer: String,
    },
    RejectReport {
        ask: i64,
    },
    /// The owner has read these lines of the Inbox. Answers how many of them were unread.
    MarkRead(ReadLines),
    /// Moves the claim on an issue to the crew member `move_to`, or ends it if
    /// that is `null`. `had` is as in `Place`: who had the issue when it was shown. If that
    /// isn't who has it now, nothing happens.
    EndClaim {
        id: String,
        #[serde(deserialize_with = "Option::deserialize")]
        move_to: Option<i64>,
        #[serde(default)]
        had: Option<Had>,
    },
    /// Answers an `Outcome`. `had` is as in `Place`: this ends the claim of whoever has
    /// the issue.
    MarkDone {
        id: String,
        text: String,
        #[serde(default)]
        had: Option<Had>,
    },
    /// Takes back all that was changed in one call, by the number of any of its events.
    /// Answers `Undone`. If something was changed again since then, it is refused with a
    /// question: `detail` has a list of `ChangedSince` in `changed`, and in `shown` a short mark
    /// of that list. Whoever has seen the list and wants it all the same sends that mark back
    /// in `anyway`. Then it is written over, unless the list is another one by then: it is
    /// refused again, with the new list and its mark. A mark counts for the call that it was
    /// asked about, by any of its events, and for no other.
    Undo {
        event: i64,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "a_mark"
        )]
        anyway: Option<String>,
    },
    /// Puts all of these into the trash, or none. A crew member is retired. The claim on an
    /// issue ends, if its `held_by` says which claim it is. Refused if somebody else works on
    /// something there, and `detail` has a list of `HeldIssue` in `held`. Answers the numbers
    /// of the events that can be taken back.
    Trash(Vec<ToTrash>),
    /// Puts all of these back where they were, or none. A crew member that comes back gets a
    /// new key. Answers `CameBack`.
    PutBack(Vec<TrashId>),
    /// Restores the items shown in Trash, provided they have not gone there again.
    RestoreShown(Vec<ShownInTrash>),
    /// Removes exactly these from the trash for good, or none if one of them went there again
    /// since it was shown. Answers `Emptied`.
    EmptyTrash(EmptyTrash),
    /// Joins the label `from` into the label `into`, by their numbers: every issue and
    /// project that has the first has the second afterwards, and the first goes into the
    /// trash. `seen` is the `mark` that `WindowOp::BeforeJoin` answered, and it is needed
    /// only if something would lose a label of a group. If what would lose which label is
    /// another list by now than the one that was shown, nothing happens, and `detail` has in
    /// `now` how many `issues` and `projects` it is and the `mark` of that. Answers what
    /// `Op::Edit` does: whoever takes back one of those events takes back all of it.
    JoinLabels {
        from: i64,
        into: i64,
        #[serde(default)]
        seen: Option<String>,
    },
    /// Files an issue as `Op::Create` does, and answers a `Filed`: the ID, and the number
    /// of the event to take back. That is for "TST-12 is filed. Undo". It can be taken back
    /// only as long as nothing has happened to the issue since.
    FileIssue {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        template: Option<i64>,
        issue: NewIssue,
        #[serde(default)]
        anyway: bool,
        /// As in `Op::Create`.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        blocked_by: Vec<String>,
    },
    /// Begins a team with the settings of the team whose prefix is `like`. Answers `MadeLike`.
    AddTeamLike {
        prefix: String,
        name: String,
        like: String,
    },
    /// Says what the agents call the owner, by the rules for a crew member's name. With
    /// `null` they have no name for them. Answers what `Op::Edit` does, and refuses it as
    /// that does if the name isn't `from` any more: the one that was shown, `null` for none.
    /// Without `from` nobody looks.
    CallOwner {
        #[serde(deserialize_with = "Option::deserialize")]
        name: Option<String>,
        #[serde(
            default,
            deserialize_with = "also_null",
            skip_serializing_if = "Option::is_none"
        )]
        #[cfg_attr(feature = "types", ts(optional, type = "string | null"))]
        from: Option<Option<String>>,
    },
    /// Hold new work at this many things waiting for the owner. Zero always
    /// holds it, null turns it off. Answers the events that can be taken back.
    SetWaitsForMe {
        #[serde(deserialize_with = "Option::deserialize")]
        limit: Option<u32>,
    },
    /// Change the second folder only if it is still the one shown in `from`.
    /// On either side, `null` means no second folder.
    SetSecondBackupFolder {
        #[serde(deserialize_with = "Option::deserialize")]
        folder: Option<PathBuf>,
        #[serde(deserialize_with = "Option::deserialize")]
        from: Option<PathBuf>,
    },
    /// Answers `BackedUp`. Refused within a minute of the newest snapshot: each
    /// is a whole copy of the database.
    BackUpNow,
    /// Keep the issues untied even if another comment names this one again.
    NotRelated {
        from: String,
        to: String,
    },
    /// Makes a copy of a page and of the pages in it. Answers the number of the first one.
    DuplicatePage {
        page: i64,
    },
    /// Puts a page inside another one, or beside the first ones without a `parent`. There it goes
    /// above the page `above`, or below all others. The pages in it go along, and nobody may see
    /// it afterwards who couldn't before. Answers the numbers of its events, for the undo.
    MovePage {
        page: i64,
        parent: Option<i64>,
        above: Option<i64>,
    },
    ChangePage {
        page: i64,
        change: crate::PageAction,
    },
    /// How every window looks from now on. Answers the numbers of the events that can be taken
    /// back, none if it was so already. `Basics` has it, as the preference `look`.
    SetLook(Look),
    /// Keeps a look under a name of its own. Answers its number.
    SaveLook {
        name: String,
        look: Look,
    },
    /// Answers what `SetLook` does.
    RenameLook {
        id: i64,
        name: String,
    },
    /// Adds the file of a font that was sent before. One of a family that is there already goes to
    /// that font. Answers the font's number. If it can't be used, the refusal says why.
    AddFont {
        sha: String,
        file_name: String,
    },
    /// Answers what `SetLook` does.
    RenameFont {
        id: i64,
        name: String,
    },
    Pause {
        what: crate::PauseWhat,
        until: Option<crate::Ms>,
    },
    GoOn {
        what: crate::PauseWhat,
    },
    UndoSince {
        crew: i64,
        since: crate::Ms,
        before: Option<i64>,
        shown: String,
        also: Vec<i64>,
    },
    MergeRules {
        team: String,
        from: crate::MergeRules,
        rules: crate::MergeRules,
    },
    WorkRepo {
        repo: String,
        was: crate::WorkRepo,
        public_title: bool,
        trust_push: bool,
        remove_branch: bool,
        quiet_hours: Option<u32>,
        disposable: Vec<String>,
        lock_files: Vec<String>,
    },
    WorkFolder {
        repo: String,
        folder: String,
        add: bool,
    },
    MayMerge {
        target: String,
        default_branch: String,
        pull: i64,
        commit: String,
        yes: bool,
    },
    LinkPull {
        issue: String,
        repo: String,
        number: u32,
        kind: crate::PullKind,
    },
    TrustAuthor {
        repo: String,
        author_id: String,
        /// Grant from a matching pull request. None revokes by account ID alone.
        pull: Option<i64>,
    },
    GoesFirst {
        first: String,
        then: String,
        pull: Option<i64>,
    },
    BuildOpinion(crate::OpinionPlan),
    AskAboutIdea(crate::OpinionIdea),
    RequestOpinions {
        id: String,
        who: Vec<String>,
        until: Option<Ms>,
        options: crate::OpinionOptions,
    },
    EndOpinions {
        round: i64,
    },
    ChooseSummaryWriter {
        round: i64,
        name: String,
    },
}

/// The new team's number and the names of what came along and what stayed behind.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MadeLike {
    pub team: i64,
    pub took: Vec<String>,
    pub left: Vec<String>,
}

/// What came of a backup that was asked for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum BackedUp {
    Made(Snapshot),
    /// It takes long. If it fails, the owner is told in a notice.
    StillRunning,
}

/// A file that was sent to `PUT /v1/blobs` and is kept now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Saved {
    /// What `Op::Attach` and `GET /v1/blobs/{sha}` take.
    pub sha: String,
    pub size: u64,
}

/// The answer to a call that worked. On `GET /v1/changes?at=N` each message is one too,
/// with `Changes` in `ok`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Reply {
    pub ok: Value,
    /// What the agent hasn't heard yet about its questions.
    pub notice: Option<Notice>,
    /// Only for the window: a random word that the server makes at each start. The number
    /// of an event counts only as long as this stays the same. After going back to a
    /// backup, the same number can be another event. So a page that sees another `life`
    /// than before has to load everything anew.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub life: Option<String>,
    /// Only for the window: the newest event that the data had when this was answered. A
    /// window keeps the newest one that it was ever told. When the server was started
    /// anew, it checks with `HasEvent` that the same event is still there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub newest: Option<Newest>,
    // Only on next during a hold. Older clients still get the usual list in ok.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub held: Option<crate::HeldForOwner>,
    // Only beside the IDs of a list that the owner's template filled. Older clients still
    // get the usual IDs in ok.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filed: Option<Vec<crate::Filed>>,
    /// The history event for a window change whose answer is an item ID or has no value.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub undo_event: Option<i64>,
    // An early warning beside next, without changing the list older programs read.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub nearly: bool,
}

/// The newest event, including draft saves. In other data the same number can have
/// another time or another kind.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Newest {
    /// The event's number. 0 if nothing has happened yet.
    pub event: i64,
    pub at: Ms,
    /// The kind of event, such as `issue.status`. Empty if there is none.
    pub what: String,
}

/// What the server says of a crash of its own. Then nobody knows what was done.
pub const CRASHED: &str = "Nonlinear encountered an error but is still running. Check whether the \
                           request went through before trying again.";

/// The answer to one that didn't.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ErrorBody {
    /// Why an agent has to stand down, such as `claimed`. Empty for everything
    /// else that can go wrong.
    pub stand_down: Option<String>,
    pub message: String,
    pub detail: Value,
    pub notice: Option<Notice>,
    /// As in `Reply`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub life: Option<String>,
    /// No earlier try of this agent's request changed anything. The server checks
    /// the history too, because saved replies go after seven days.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub nothing_done: bool,
}

/// A yes that doesn't say what it is a yes to counts for nothing, so whoever sends one is asked.
fn a_mark<'de, D: Deserializer<'de>>(from: D) -> Result<Option<String>, D::Error> {
    match Option::<Value>::deserialize(from)? {
        Some(Value::String(mark)) => Ok(Some(mark)),
        Some(Value::Bool(_)) | None => Ok(None),
        Some(_) => Err(D::Error::custom("a yes is the mark of what was shown")),
    }
}

/// That a field is `null` is something else than that it isn't there.
fn also_null<'de, D: Deserializer<'de>>(value: D) -> Result<Option<Option<String>>, D::Error> {
    Option::deserialize(value).map(Some)
}
