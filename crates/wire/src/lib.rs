//! The messages between `non` and the server: shapes, with no rules in them. Only
//! what both sides have to do in the same way is here too.

mod asked;
mod automation;
mod opinions;
pub use opinions::*;
mod estimates;
pub use estimates::*;
mod planning;
pub use planning::*;
mod call;
mod canvas;
mod canvas_shot;
pub mod carry;
mod chats;
mod code;
mod company_keys;
mod crew;
mod crew_state;
mod edit;
mod folders;
mod hooks;
mod house_rules;
mod inbox;
mod looks;
mod merge;
pub use merge::*;
mod notes;
mod offers;
mod old_talks;
mod own_models;
mod pages;
mod paid;
pub mod pasted;
mod path;
pub mod phone;
mod practice;
mod process;
mod programs;
mod project_plan;
pub use project_plan::*;
pub mod pull_facts;
mod pulls;
mod quote;
mod reads;
mod rooms;
mod rows;
mod running;
mod seen;
mod server_file;
mod shell;
mod show;
mod shown;
pub use automation::*;
pub use house_rules::*;
mod template;
mod text;
mod time;
pub use template::*;
mod triage;
pub use triage::*;
mod find;
mod tools_seen;
mod trash;
#[cfg(all(test, feature = "types"))]
mod types_tests;
mod undone;
mod usage;
mod views;
mod walk;
mod window;
mod words;
mod worktrees;
pub use tools_seen::*;
pub use worktrees::*;
mod skills;
pub use skills::WhenGiven;
mod yours;
pub use find::*;
pub use yours::{
    FavoriteItem, FieldKind, Filled, OwnChoice, OwnField, React, Reaction, SavedView, SetFavorites,
    Sidebar, SidebarLayout, Snooze,
};

pub use asked::{
    ListFilter, NewAsk, NewCrew, NewHandoff, NewIssue, ProofFile, Report, Sign, Start,
};
pub use call::{
    BackedUp, CRASHED, Call, EmptyTrash, ErrorBody, MAX_CALL, MAX_FILE, MAX_TEXT, MadeLike, Newest,
    Op, OwnerOp, PLACE_HEADER, Place, Reply, RunsWith, Saved, SettingsOf, names_its_run,
};
pub use canvas::*;
pub use canvas_shot::*;
pub use chats::{
    BY_ITSELF, ChatChapter, ChatFile, ChatFind, ChatFrom, ChatHandoff, ChatList, ChatNews, ChatOp,
    ChatPage, ChatPlace, ChatPurpose, ChatRow, ChatSaid, ChatSent, ChatSetting, ChatState,
    ChatStep, ChatWait, ChatWork, Fill, FillPart, HandoffLine, ModelView, NewChat, NewChatFile,
    PermissionSettings, Refresh, RefreshAction, RefreshStage, SaidBy, SaidState, Tuning,
    TurnChanged, TurnFile, TurnTokens, TurnUse, WorkFacts,
};
pub use code::{
    Against, CodeBuffer, CodeChange, CodeConflict, CodeDraft, CodeDrafts, CodeEdit, CodeFile,
    CodeFolder, CodeHit, CodeHits, CodeHow, CodeKind, CodeLate, CodeLook, CodeQuery, CodeRun,
    CodeRunFound, CodeRunKind, CodeRunLast, CodeRunSlot, CodeRunState, CodeRunText, CodeRuns,
    CodeVersion, NotePlace,
};
pub use company_keys::*;
pub use crew::{
    AccountMove, AccountRemoved, AccountView, Accounts, AgentWork, AskedToStop, AtWorkOn, Became,
    CrewMember, CrewName, HookChange, HookDoes, HookPlace, HookedPart, Lately, NewAccount,
    PauseView, PauseWhat, RunsOn, SignedIn, StoppedChat, UsualSignIn, WhichAccount, WorkStop,
};
pub use crew_state::{CrewPlan, CrewTalk, CrewTalkView, PlanLeft, Talk, TalkHeard, TalkNumbers};
pub use edit::{Change, Edit, Field, Moved, MovedToTeam, NewLabel, NewProject, What};
pub use folders::{
    DocsAction, DocsChange, DocsChoice, DocsEdit, DocsEntry, DocsKind, DocsPlace, DocsRead,
    DocsRecovery, DocsVersion, NameCounts, NameFolder, NameFolders,
};
pub use hooks::{HOOK, hook_command, hook_groups, is_hook_command};
pub use inbox::{
    Bell, BellTarget, CanvasNoteLink, InboxFilter, InboxKind, InboxLine, InboxPage, Numbers,
    PageNoteLink, PageSuggestedLink, ReadLines, Waiting, WorthNotice,
};
pub use looks::{
    ColorName, FontFile, FontJob, FontRef, Look, LookColors, LookMode, Looks, OwnFont, RowHeight,
    SavedLook, Sides,
};
pub use notes::*;
pub use offers::*;
pub use old_talks::*;
pub use own_models::{
    CHATS_AT_ONCE, CHATS_KEEP, CHATS_SUGGESTIONS, EngineKind, EngineView, MODELS_AT_ONCE, MORE,
    MacCatalog, MacChange, MacModelView, MacModels, MacOffer, MacPick, MacPicked, MacState,
    MacWarning, OwnTokens, OwnUse, RunsWhere, UNTIL_QUIT,
};
pub use pages::*;
pub use paid::{NO_PROFILES, before_the_folder, paid, strip_by_prefix, take_out_paid};
pub use path::{branch_at, plain, repository_at};
pub use practice::*;
pub use process::{ChildProcess, Process};
pub use programs::{AiProgram, ChatEngine, Facts, HookFormat, LOCAL_BIN, OTHER_BINS};
pub use pulls::*;
pub use quote::{
    FROM_A_FILE, OUTSIDE, breaks_line, by_an_agent, lines_by_agents, lines_called,
    normalized_lines, quoted, quoted_by, quoted_choice, quoted_code, quoted_from,
};
pub use reads::{BrainPage, CanGoBack, FactAsk, FactView, HistoryBy, HowMany, InSettings, Spent};
pub use rooms::*;
pub use rows::{
    Basics, Changes, CopyKind, CrewView, DraftView, Flag, HistoryLine, IssueRow, LabelView,
    MadeIssue, MadeNow, Part, ProjectView, Rows, RowsPage, SetFor, StatusView, TeamView,
    UndoReason, WhoChecks, WhoChecksLine,
};
pub use running::*;
pub use seen::{number_of, text_mark};
pub use server_file::{
    ACCOUNTS_FOLDER, CHALLENGE_HEADER, CREW_FILE, CREW_HIGHEST, CREW_NUMBER, EVERYDAY_FOLDER,
    FolderId, Health, LATELY_FILE, NoServer, OWNER_FILE, PANES_FILE, READ_FILE, SERVER_FILE,
    STOP_FILE, ServerFile, TABS_FILE, WORK_ALLOWED, everyday_folder, hex,
};
pub use shell::for_a_shell;
pub use show::{Show, counted, not_seen, size, size_down};
pub use shown::{
    hides_in, is_plain, is_readable_line, line_shown, stripped, text_shown, write_json,
};
pub use text::{
    Hidden, as_seen, folded, hidden_in, holds_passwords, is_hidden, is_invisible, name_key,
};
pub use time::Times;
pub use trash::{
    BeforeTrash, CameBack, ChatFolder, DecisionStays, Emptied, FilesThatStay, GoneFile, Holds,
    RetiredView, SharedProject, ShownInTrash, ToTrash, Trash, TrashId, TrashItem, TrashKind,
};
pub use undone::{ChangedSince, HadIt, MovedOn, UndoAll, Undone};
pub use usage::{
    AccountLimits, AccountTokens, Agent, AgentStats, AgentTokens, Allowance, AllowanceHolds,
    AllowanceLeft, Behind, Checks, Counts, FilesRead, ForModels, HowLong, IssueTokens, KeySpend,
    KnownAllowances, KnownLimits, LOOK_BACK as USAGE_LOOK_BACK, Lasted, Limit, LimitView, MayBegin,
    ModelTokens, Money, NoIssueTokens, NotKnownWhy, OLD as USAGE_OLD, OtherTokens, ProgramTokens,
    ProjectStats, ProjectTokens, Reading, SessionFolder, StuckTimes, TellAt, TokenDay, TokenPrice,
    Tokens, Took, WorkDay, WorkStats, WouldCost, may_begin, room_for_time_left, runs_out,
};
pub use views::{
    AskView, Attached, AttachedFile, AttachmentView, ChecksIt, ClaimReply, ClaimView, CommentView,
    DoneMeans, FileView, Handoff, HeldForOwner, HeldIssue, Hit, IssueView, Link, Me, NamedIn, Next,
    NextItem, NextKind, Notice, NoticeAsk, NoticeMove, NoticeNews, Outcome, Overlap, ProjectLine,
    Reported, Role, STATUSES, Shift, Snapshot, VersionView, WebLink, status_word,
};
pub use walk::{
    Ask, AskForm, Away, Chapter, CheckSaid, Fail, Go, MacPane, Step, StepCheck, Walk, named_there,
};
pub use window::{
    BackupsView, BeforeGoingBack, Cloud, Fit, FitWhat, FromBefore, GO_BACK_PAGE, KeptCopies,
    Leftover, LinearKey, MacShows, NonLink, PageSource, PlaceKind, PlaceState, Point, Quick,
    QuickReply, SecondPlace, SignInTo, Since, ToldInPage, WaitingOnYou, WindowOp, WindowTab,
    WindowTabs,
};
// What the screens asked for.
pub use asked::{Filed, NewFile};
pub use edit::{Had, Joining};
pub use words::waiting_for_owner;
pub use words::{BRANCH_NAME, FILES, LET_GO, NEEDS_CHECK, RETIRED, retired};

/// UTC milliseconds.
pub type Ms = i64;

mod reviews;
pub use reviews::*;
