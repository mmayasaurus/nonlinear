//! Every rule, and the only code that touches the database.

mod asks;
mod backup;
mod backup_keep;
mod backup_make;
mod backup_notices;
mod backup_second;
mod brain;
mod brief;
mod brief_facts;
mod brief_parts;
mod brief_warnings;
mod claims;
mod clock;
mod crew;
mod duplicates;
mod error;
mod events;
mod files;
mod home;
mod issues;
mod next;
mod notices;
mod overlaps;
mod proof;
mod restore;
mod search;
mod store;
mod teams;
#[cfg(feature = "testing")]
pub mod testing;
mod views;

pub use backup_keep::no_longer_needed;
pub use clock::{Clock, GAP, Limits, QUIET, QUIET_UNSEEN, SystemClock};
pub use crew::SignOn;
pub use error::{CoreError, StandDownCode};
pub use events::{Actor, Ctx};
pub use files::MAX_FILE;
pub use home::Home;
// The shapes that `non` and the server exchange are in `wire`, so that `non` can
// read them without this library.
pub use nonlinear_wire::{
    AskView, Attached, AttachmentView, ClaimReply, ClaimView, CommentView, DoneMeans, FileView,
    Handoff, Hit, IssueView, Link, ListFilter, Ms, NewAsk, NewCrew, NewHandoff, NewIssue, NextItem,
    NextKind, Notice, NoticeAsk, Outcome, Overlap, ProofFile, Sign, Snapshot, VersionView,
};
pub use restore::{Restored, restore_into};
pub use store::{Store, Tx};
