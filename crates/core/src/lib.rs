//! Every rule, and the only code that touches the database.

mod access;
mod accounts;
mod asks;
mod at_work;
mod backup;
mod backup_files;
mod backup_keep;
mod backup_make;
mod backup_notices;
mod backup_second;
mod before_start;
mod board;
mod brain;
mod brief;
mod brief_facts;
mod brief_parts;
mod brief_warnings;
mod cant_use;
mod changes;
mod claims;
mod clock;
mod crew;
mod crew_settings;
mod cut_off;
mod duplicates;
mod edit;
mod edit_events;
mod edit_forms;
mod edit_issue;
mod edit_rules;
mod error;
mod events;
mod files;
mod history;
mod history_fields;
mod home;
mod hooks;
mod issues;
mod keys;
mod label_names;
mod label_settings;
mod labels;
mod lines;
mod made_here;
mod moved;
mod moved_issues;
mod next;
mod notices;
mod overlaps;
mod people;
mod prefs;
mod projects;
mod proof;
mod relations;
mod remains;
mod replies;
mod restore;
mod rows;
mod runs;
mod search;
mod sizes;
mod snippets;
mod store;
mod stuck;
mod team_settings;
mod teams;
#[cfg(feature = "testing")]
pub mod testing;
mod texts;
mod things;
mod to_tell;
mod troubles;
mod views;

pub use accounts::Account;
pub use at_work::HookSign;
pub use backup_keep::{OF_THE_MAC, no_longer_needed};
pub use cant_use::{CantUse, Lacking, Odd};
pub use clock::{Clock, GAP, Limits, QUIET, QUIET_UNSEEN, SystemClock};
pub use crew::{SignOn, Spot};
pub use cut_off::{Found, LastLog, from_when};
pub use error::{CoreError, StandDownCode, given_back, without_path};
pub use events::{Actor, Ctx};
pub use home::Home;
pub use keys::{key_hash, new_key, random_bytes, same_hash};
// The shapes that `non` and the server exchange are in `wire`, so that `non` can
// read them without this library.
pub use moved::Moved;
pub use nonlinear_wire::{
    AccountView, Accounts, AgentWork, AiProgram, AskView, Attached, AttachedFile, AttachmentView,
    Basics, Became, Change, Changes, ClaimReply, ClaimView, CommentView, CopyKind, CrewMember,
    CrewView, DoneMeans, Edit, Field, FileView, Flag, Handoff, HeldIssue, HistoryLine, Hit,
    IssueRow, IssueView, LabelView, Lately, Link, ListFilter, MAX_FILE, Me, Ms, NewAccount, NewAsk,
    NewCrew, NewHandoff, NewIssue, NewLabel, NewProject, NextItem, NextKind, Notice, NoticeAsk,
    NoticeMove, Outcome, Overlap, Part, ProjectView, ProofFile, Report, Reported, Role, Rows,
    RowsPage, Shift, Sign, Snapshot, Start, StatusView, TeamView, VersionView, What,
};
// `Moved` is what became of the data folder.
pub use nonlinear_wire::Moved as MovedIssue;
pub use remains::{FOR_OTHERS, Remains, what_remains};
pub use restore::{Restored, restore_into};
pub use store::{Store, Tx};
pub use to_tell::{Kept, ToTell};
pub use troubles::Trouble;
