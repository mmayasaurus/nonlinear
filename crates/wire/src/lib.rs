//! The messages between `non` and the server: shapes, with no rules in them. Only
//! what both sides have to do in the same way is here too.

mod asked;
mod call;
mod crew;
mod edit;
mod hooks;
mod paid;
mod path;
mod quote;
mod reads;
mod rows;
mod seen;
mod server_file;
mod shell;
mod show;
mod shown;
mod text;
mod time;
mod trash;
#[cfg(all(test, feature = "types"))]
mod types_tests;
mod undone;
mod views;
mod window;
mod words;

pub use asked::{
    ListFilter, NewAsk, NewCrew, NewHandoff, NewIssue, ProofFile, Report, Sign, Start,
};
pub use call::{
    BackedUp, CRASHED, Call, ErrorBody, MAX_CALL, MAX_FILE, MAX_TEXT, Op, OwnerOp, PLACE_HEADER,
    Place, Reply, Saved, SettingsOf, names_its_run,
};
pub use crew::{
    AccountView, Accounts, AgentWork, Became, CrewMember, HookChange, HookDoes, HookPlace,
    HookedPart, Lately, NewAccount, RunsOn, SignedIn,
};
pub use edit::{Change, Edit, Field, Moved, MovedToTeam, NewLabel, NewProject, What};
pub use hooks::{HOOK, hook_command, hook_groups, is_hook_command};
pub use paid::{PAID, before_the_folder, paid};
pub use path::plain;
pub use quote::{
    OUTSIDE, breaks_line, by_an_agent, lines_by_agents, quoted, quoted_by, quoted_from,
};
pub use reads::{BrainPage, FactAsk, FactView, HistoryBy, Spent};
pub use rows::{
    Basics, Changes, CopyKind, CrewView, Flag, HistoryLine, IssueRow, LabelView, Part, ProjectView,
    Rows, RowsPage, StatusView, TeamView,
};
pub use seen::number_of;
pub use server_file::{
    ACCOUNTS_FOLDER, CHALLENGE_HEADER, CREW_FILE, EVERYDAY_FOLDER, FolderId, Health, NoServer,
    OWNER_FILE, READ_FILE, SERVER_FILE, ServerFile, hex,
};
pub use shell::for_a_shell;
pub use show::{Show, counted, size};
pub use shown::{hides_in, is_plain, line_shown, text_shown};
pub use text::{Hidden, as_seen, hidden_in, is_hidden, is_invisible, is_readable_line, name_key};
pub use time::Times;
pub use trash::{
    BeforeTrash, DecisionStays, Emptied, FilesThatStay, GoneFile, Holds, RetiredView,
    SharedProject, ShownInTrash, ToTrash, Trash, TrashId, TrashItem, TrashKind,
};
pub use undone::{ChangedSince, HadIt, Undone};
pub use views::{
    AskView, Attached, AttachedFile, AttachmentView, ClaimReply, ClaimView, CommentView, DoneMeans,
    FileView, Handoff, HeldIssue, Hit, IssueView, Link, Me, NextItem, NextKind, Notice, NoticeAsk,
    NoticeMove, Outcome, Overlap, ProjectLine, Reported, Role, STATUSES, Shift, Snapshot,
    VersionView, WebLink, status_word,
};
pub use window::{AiProgram, MacShows, SignInTo, ToldInPage, WindowOp};
pub use words::{BRANCH_NAME, FILES, LET_GO, NEEDS_CHECK};

/// UTC milliseconds.
pub type Ms = i64;
