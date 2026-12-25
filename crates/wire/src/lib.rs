//! The messages between `non` and the server: shapes, with no rules in them.

mod asked;
mod call;
mod text;
mod views;

pub use asked::{ListFilter, NewAsk, NewCrew, NewHandoff, NewIssue, ProofFile, Sign};
pub use call::{
    BackedUp, Call, ErrorBody, Health, MAX_CALL, MAX_FILE, Op, OwnerOp, PLACE_HEADER, Place, Reply,
    Saved, ServerFile,
};
pub use text::{Hidden, as_seen, hidden_in, is_hidden, is_invisible, name_key};
pub use views::{
    AskView, Attached, AttachmentView, ClaimReply, ClaimView, CommentView, DoneMeans, FileView,
    Handoff, Hit, IssueView, Link, Me, NextItem, NextKind, Notice, NoticeAsk, Outcome, Overlap,
    Role, Shift, Snapshot, VersionView,
};

/// UTC milliseconds.
pub type Ms = i64;
