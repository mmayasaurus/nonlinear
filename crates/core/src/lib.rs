//! Every rule, and the only code that touches the database.

mod asks;
mod backup;
mod backup_files;
mod backup_keep;
mod backup_make;
mod backup_notices;
mod backup_second;
mod before_start;
mod brain;
mod brief;
mod brief_facts;
mod brief_parts;
mod brief_warnings;
mod changes;
mod claims;
mod clock;
mod crew;
mod cut_off;
mod duplicates;
mod error;
mod events;
mod files;
mod history;
mod home;
mod issues;
mod keys;
mod labels;
mod made_here;
mod moved;
mod next;
mod notices;
mod overlaps;
mod prefs;
mod proof;
mod replies;
mod restore;
mod rows;
mod runs;
mod search;
mod sizes;
mod snippets;
mod store;
mod teams;
#[cfg(feature = "testing")]
pub mod testing;
mod to_tell;
mod troubles;
mod views;

pub use backup_keep::{OF_THE_MAC, no_longer_needed};
pub use clock::{Clock, GAP, Limits, QUIET, QUIET_UNSEEN, SystemClock};
pub use crew::{SignOn, Spot};
pub use cut_off::{Found, LastLog};
pub use error::{CoreError, StandDownCode, given_back, without_path};
pub use events::{Actor, Ctx};
pub use home::Home;
pub use keys::{key_hash, new_key, random_bytes, same_hash};
// The shapes that `non` and the server exchange are in `wire`, so that `non` can
// read them without this library.
pub use moved::Moved;
pub use nonlinear_wire::{
    AskView, Attached, AttachedFile, AttachmentView, Basics, Changes, ClaimReply, ClaimView,
    CommentView, CopyKind, CrewView, DoneMeans, FileView, Flag, Handoff, HeldIssue, HistoryLine,
    Hit, IssueRow, IssueView, LabelView, Link, ListFilter, MAX_FILE, Me, Ms, NewAsk, NewCrew,
    NewHandoff, NewIssue, NextItem, NextKind, Notice, NoticeAsk, Outcome, Overlap, Part,
    ProjectView, ProofFile, Report, Reported, Role, Rows, RowsPage, Shift, Sign, Snapshot, Start,
    StatusView, TeamView, VersionView,
};
pub use restore::{Restored, restore_into};
pub use store::{Store, Tx};
pub use to_tell::{Kept, ToTell};
pub use troubles::Trouble;
