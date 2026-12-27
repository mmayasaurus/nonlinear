//! The messages between `non` and the server: shapes, with no rules in them. Only
//! what both sides have to do in the same way is here too.

mod asked;
mod call;
mod edit;
mod path;
mod quote;
mod rows;
mod server_file;
mod text;
mod trash;
#[cfg(all(test, feature = "types"))]
mod types_tests;
mod undone;
mod usage;
mod views;
mod window;
mod words;

pub use asked::{
    ListFilter, NewAsk, NewCrew, NewHandoff, NewIssue, ProofFile, Report, Sign, Start,
};
pub use call::{
    BackedUp, Call, ErrorBody, MAX_CALL, MAX_FILE, MAX_TEXT, Op, OwnerOp, PLACE_HEADER, Place,
    Reply, Saved, names_its_run,
};
pub use edit::{Change, Edit, Field, Moved, MovedToTeam, NewLabel, NewProject, What};
pub use path::plain;
pub use quote::{OUTSIDE, breaks_line, quoted, quoted_from};
pub use rows::{
    Basics, Changes, CopyKind, CrewView, Flag, HistoryLine, IssueRow, LabelView, Part, ProjectView,
    Rows, RowsPage, StatusView, TeamView,
};
pub use server_file::{
    CHALLENGE_HEADER, CREW_FILE, EVERYDAY_FOLDER, FolderId, Health, NoServer, OWNER_FILE,
    READ_FILE, SERVER_FILE, ServerFile, hex,
};
pub use text::{Hidden, as_seen, hidden_in, is_hidden, is_invisible, is_readable_line, name_key};
pub use trash::{
    BeforeTrash, DecisionStays, Emptied, FilesThatStay, GoneFile, Holds, RetiredView, ShownInTrash,
    ToTrash, Trash, TrashId, TrashItem, TrashKind,
};
pub use undone::{ChangedSince, HadIt, Undone};
pub use usage::{
    Agent, AgentStats, AgentTokens, Behind, Checks, Counts, HowLong, IssueTokens, KnownLimits,
    Lasted, Limit, LimitView, ModelTokens, OtherTokens, ProgramTokens, ProjectStats, StuckTimes,
    TokenDay, Tokens, Took, WorkDay, WorkStats,
};
pub use views::{
    AskView, Attached, AttachedFile, AttachmentView, ClaimReply, ClaimView, CommentView, DoneMeans,
    FileView, Handoff, HeldIssue, Hit, IssueView, Link, Me, NextItem, NextKind, Notice, NoticeAsk,
    NoticeMove, Outcome, Overlap, ProjectLine, Reported, Role, Shift, Snapshot, VersionView,
};
pub use window::{AiProgram, MacShows, SignInTo, ToldInPage, WindowOp};
pub use words::{BRANCH_NAME, FILES, LET_GO, NEEDS_CHECK};

/// UTC milliseconds.
pub type Ms = i64;
