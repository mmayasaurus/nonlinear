//! What can go wrong, in words a person can read.

use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

use rusqlite::ErrorCode;
use serde_json::Value;

use crate::backup_keep::{BACKUPS, snapshots_in};
use crate::before_start::{has_a_copy, is_explained};
use crate::issues::quoted;
use crate::table_files::BROKEN_TIE;
use crate::things::begin;
use crate::undo_ends::CLAIM;
use crate::{CantUse, ChangedSince, Field, HeldIssue, Ms, What};

/// Why an agent has to stand down.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StandDownCode {
    Claimed,
    ClaimEnded,
    WrongTeam,
    Blocked,
    Triage,
    NameInUse,
    LikelyDuplicate,
    CantCheckOwnWork,
    Paused,
    WaitsForMe,
    /// The owner has retired whoever asks.
    Retired,
}

impl StandDownCode {
    /// As it is written in an answer.
    pub fn name(self) -> &'static str {
        match self {
            StandDownCode::Claimed => "claimed",
            StandDownCode::ClaimEnded => "claim_ended",
            StandDownCode::WrongTeam => "wrong_team",
            StandDownCode::Triage => "triage",
            StandDownCode::Blocked => "blocked",
            StandDownCode::NameInUse => "name_in_use",
            StandDownCode::LikelyDuplicate => "likely_duplicate",
            StandDownCode::CantCheckOwnWork => "cant_check_own_work",
            StandDownCode::Paused => "paused",
            StandDownCode::WaitsForMe => "waits_for_me",
            StandDownCode::Retired => nonlinear_wire::RETIRED,
        }
    }
}

/// What whoever has a key that opens nothing is told.
pub const UNKNOWN_KEY: &str = "That key doesn't work any more, or never did. The ones that do are \
     in the files keys.json and read.key in Nonlinear's data folder.";

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error("{message}")]
    StandDown {
        code: StandDownCode,
        message: String,
        detail: Value,
    },
    #[error("{0}")]
    NotFound(String),
    #[error("{message}")]
    HiddenIssue { id: String, message: String },
    #[error("{0}")]
    Invalid(String),
    #[error(
        "The save couldn’t be confirmed. Check the file and Changes by Nonlinear before saving again."
    )]
    DocsUncertain,
    #[error("{message}")]
    NotFolder { link: bool, message: String },
    #[error("{message}")]
    InvalidField { field: Field, message: String },
    #[error("{0}")]
    SignOnRequired(String),
    /// The stored file on disk does not match its hash; the owner may still ask for it as it is.
    #[error("{0}")]
    DamagedFile(String),
    #[error("{0}")]
    AccountFolderGone(String),
    #[error("This account is called \"{0}\" now.")]
    AccountRenamed(String),
    #[error("{}", match .0 {
        Some(folder) => about_path("The folder below is now your second backup folder.", folder),
        None => "No second backup folder is selected.".to_owned(),
    })]
    SecondFolderChanged(Option<PathBuf>),
    /// The request was carried out, but its answer is gone.
    #[error("{0}")]
    AlreadyDone(String),
    #[error("{0}")]
    Forbidden(String),
    /// Another window has written something else into a draft, so nothing was saved.
    #[error("The draft changed. Nothing was saved. Review the current value before deciding.")]
    OtherDraft {
        /// The name that it is kept under.
        key: String,
        /// The draft that is there, or `null` if none is.
        now: Value,
    },
    /// The owner has answered a question about a folder since whoever answers looked, so nothing
    /// was saved: an older answer that gets here late never wins over a newer one.
    #[error(
        "Meanwhile you also answered \"{0}\". It stays \"{0}\" until you answer again.",
        if *.counts { "Yes" } else { "No" }
    )]
    AnsweredSince {
        /// The number of the row.
        folder: i64,
        /// The answer that is there, and stays.
        counts: bool,
        /// What whoever answers again has to say that they have seen.
        answered_at: Ms,
    },
    /// Somebody changed it since the asker looked, so nothing was saved.
    #[error("{}", changed_words(what, *field, now))]
    Changed {
        /// An issue's ID, or what the thing is and its name.
        what: String,
        field: Field,
        /// What is there now, as `from` takes it, apart from three: labels and owners are
        /// a list of all that are there, a finished status has `finished_at` beside it,
        /// and a flag has `flagged_at`.
        now: Value,
        /// The same thing as whoever asked named it. One call can change many things, and
        /// `what` is for a sentence: an issue is called by the ID that it has today, and a
        /// project by its name. Nothing if the call was about one thing only.
        asked: Option<What>,
    },
    /// What somebody wants to take back has changed again since then, so nothing was saved.
    #[error("{}", since_words(.changed))]
    ChangedSince {
        changed: Vec<ChangedSince>,
        /// A short mark of all that, for a yes to it: see `Store::undo`.
        shown: String,
    },
    /// Removing these things for good would also remove unsent writing.
    #[error("{message}")]
    Unsent { message: String, shown: String },
    #[error("This link is in Trash. Restore it to add it back to the issue.")]
    LinkInTrash { id: i64, event: i64, title: String },
    /// Somebody works on something that is to go into the trash, or in it.
    #[error("{message}")]
    Held {
        message: String,
        /// All of them.
        held: Vec<HeldIssue>,
    },
    /// Whoever asked isn't in the crew any more. Their key opened something when they asked,
    /// and since then the owner has retired them.
    #[error("{}", UNKNOWN_KEY)]
    UnknownKey,
    #[error("{0}")]
    Internal(String),
    /// This startup error already says where to find the data from before the restore.
    #[error("{0}")]
    InternalAfterRestore(String),
    /// The data folder can't be used as it is.
    #[error("{message}")]
    CantUse { why: CantUse, message: String },
    /// The server is at its last step. See `Store::stop_saving`.
    #[error("Nonlinear is shutting down. Check what was saved when it restarts.")]
    Stopping,
    /// Nonlinear takes no changes while it goes back to a backup. See
    /// `Store::get_ready_to_go_back`.
    #[error("Nonlinear is restoring a backup. Nothing was saved. Try again in a minute.")]
    GoingBack,
}

impl CoreError {
    /// Keep the reason for refusing a start alongside the warning about the log.
    pub fn with_missing_log(mut self) -> CoreError {
        match &mut self {
            CoreError::Internal(message) | CoreError::CantUse { message, .. } => {
                message.insert_str(0, MISSING_LOG);
            }
            _ => {}
        }
        self
    }

    /// A page that gives its own reason for a refusal must keep this warning too.
    pub fn warns_of_missing_log(&self) -> bool {
        match self {
            CoreError::CantUse {
                why: CantUse::UpgradeSpace { missing_log, .. },
                ..
            } => *missing_log,
            CoreError::Internal(message) | CoreError::CantUse { message, .. } => {
                message.starts_with(MISSING_LOG)
            }
            _ => false,
        }
    }

    /// Whether the database is damaged, at whatever moment that was noticed.
    pub fn is_damage(&self) -> bool {
        let before_a_start = |why: &CantUse| *why == CantUse::Damaged;
        is_damaged(self) || matches!(self, CoreError::CantUse { why, .. } if before_a_start(why))
    }

    /// The same for whoever starts Nonlinear, who has made no change. Nonlinear puts no rule into
    /// a database that refuses a start, but somebody else can have.
    pub fn at_the_start(self, dir: &Path) -> CoreError {
        match self {
            CoreError::Internal(message) if message == AGAINST_A_RULE => {
                CoreError::Internal(about_path(
                    "A database rule in the folder below blocks a change required at startup. \
                     Nonlinear can’t start. Restore a backup from when Nonlinear still started or \
                     ask whoever gave you this folder.",
                    dir,
                ))
            }
            other => other,
        }
    }
}

fn changed_words(what: &str, field: Field, now: &Value) -> String {
    if let Some(losing) = losing_words(now) {
        return format!("{losing} Nothing was saved. Confirm this change and try again.");
    }
    // Somebody has it who wasn't shown, and this would take it from them.
    if let (Field::Status, Some(crew)) = (field, now["had"]["crew"].as_str()) {
        return format!(
            "{crew} now holds the claim on {what}. This change would end that claim. Nothing was \
             saved. Check who holds the claim before deciding."
        );
    }
    format!(
        "{} now has a different {}. Nothing was saved. Review the current value before deciding.",
        begin(what),
        field.called()
    )
}

/// How many things would lose a label, if that is what `CoreError::Changed` is about.
pub(crate) fn losing_words(now: &Value) -> Option<String> {
    // A change to a group of labels that would take some of them off. Somebody has to
    // know how many before they say yes.
    let losing = |of: &str| now[of].as_u64().unwrap_or(0);
    let several = |count: u64, one: &str| match count {
        1 => format!("1 {one}"),
        _ => format!("{count} {one}s"),
    };
    let (issues, projects) = (losing("issues"), losing("projects"));
    if issues + projects > 0 {
        let count = match (issues, projects) {
            (issues, 0) => several(issues, "issue"),
            (0, projects) => several(projects, "project"),
            _ => format!(
                "{} and {}",
                several(issues, "issue"),
                several(projects, "project")
            ),
        };
        let have = if issues + projects == 1 {
            "has"
        } else {
            "have"
        };
        return Some(format!(
            "{count} {have} multiple labels in this group. Only the last label added would be kept."
        ));
    }
    None
}

/// Whether nobody has changed the thing itself, and it is only that something else hangs on it
/// by now.
pub(crate) fn nobody_changed(one: &ChangedSince) -> bool {
    one.by.is_none() && one.also.is_some()
}

/// Whether something wasn't there before and is by now: a claim that began since, or that an
/// issue is stuck. Nothing of it "has changed" then. It would end, and its own sentence says
/// that. A list that was empty is still a list, and has changed.
fn came_since(one: &ChangedSince) -> bool {
    let can_be_new = one.called == CLAIM || one.field == Some(Field::NotStuck);
    can_be_new && one.back.is_none() && one.also.is_some()
}

fn since_words(over: &[ChangedSince]) -> String {
    let is_changed = |one: &&ChangedSince| !nobody_changed(one) && !came_since(one);
    let changed: Vec<_> = over.iter().filter(is_changed).collect();
    let what = match changed.as_slice() {
        [] => "Undoing this would affect other changes".into(),
        [one] => format!("The {} of {} has changed since then", one.called, one.what),
        several => format!("{} things have changed since then", several.len()),
    };
    let mut said = vec![format!("{what}, so nothing was saved.")];
    said.extend(over.iter().filter_map(|one| one.also.clone()));
    said.push("Review the current value before deciding.".into());
    said.join(" ")
}

/// Every message about a failed change has this in it.
const NOT_SAVED: &str = ", so nothing was saved";
const NOT_READ: &str = ", so this couldn't be looked up";

pub(crate) const DISK_FULL: &str =
    "The disk is full, so nothing was saved. Free up space and try again.";

/// `CoreError::at_the_start` replaces it.
pub(crate) const AGAINST_A_RULE: &str =
    "That change breaks one of the database's rules, so nothing was saved.";

/// Used where the folder isn't known. `name_folder` replaces it.
const CANT_WRITE: &str = "Nonlinear can't write to its data folder, so nothing was saved.";

const MISSING_LOG: &str = "Part or all of the log nonlinear.db-wal was missing. The newest work \
                           may be missing too. Keep any copy of the log that turns up. ";

/// Agents read this too, so it says who goes back to a backup. The app's own way comes first.
/// The way by hand stays below it, because it is what is left if Nonlinear doesn't start any
/// more. The attached files belong to a backup as much as its database does.
const DAMAGED: &str = "The database file is damaged, so nothing was saved. Stop work now to \
                       prevent further data loss. The owner can restore a backup in Nonlinear: open \
                       Preferences, choose Backups, press \"Preview backup\" beside a backup, and then \
                       \"Restore this backup…\". If Nonlinear won't start, restore the backup manually: \
                       stop Nonlinear, move every file whose name begins with nonlinear.db out of \
                       its data folder, keep them, and put a copy of nonlinear.db from the newest \
                       backup in their place. If the folder \"files\" is gone from the data folder \
                       too, copy the one from \"backups\" as well: it has the attached files.";

/// How the owner goes back to a backup in the app, in the words that stand on its screens.
/// Only for what is read while Nonlinear runs: there is no window with Preferences when a
/// start is refused. `web/src/screens/backups/in-the-app.test.ts` holds it against the screens.
pub(crate) const IN_THE_APP: &str = "in Nonlinear, open Preferences, choose Backups, press \
                                     \"Preview backup\" beside the backup that you want, and then \
                                     \"Restore this backup…\". Nonlinear also restores attachments \
                                     and keeps all your current data in a folder next to its data \
                                     folder.";

/// The word for names in the Keychain isn't one that Nonlinear makes. The keys are still there,
/// but only the right word finds them.
pub(crate) const WRONG_WORD: &str = "Nonlinear can't find its keys in the Mac's Keychain, because \
     the word for that in the database was changed. No key was read or kept. To put it right, \
     restore a backup from before that change: open Preferences, choose Backups, press \"Preview \
     backup\" \
     beside a backup, and then \"Restore this backup…\". If that fails, restore the backup \
     manually: stop \
     Nonlinear, move every file whose name begins with nonlinear.db out of its data folder, keep \
     them, and put a copy of nonlinear.db from that backup in their place. \
     If the folder \"files\" is missing too, copy it from beside the backups.";

/// The live database is no longer in order.
pub(crate) fn damaged() -> CoreError {
    CoreError::Internal(DAMAGED.into())
}

pub(crate) fn is_damaged(error: &CoreError) -> bool {
    let CoreError::Internal(message) = error else {
        return false;
    };
    let message = message.strip_prefix(MISSING_LOG).unwrap_or(message);
    message == DAMAGED
        || (message.contains(NOT_READ) && message == DAMAGED.replace(NOT_SAVED, NOT_READ))
}

/// The same before a start, when nothing of it has been opened for saving. Then somebody
/// may have swapped the database or its log, and putting that right gives everything
/// back. So that comes first.
pub(crate) fn damaged_before_start(dir: &Path) -> CoreError {
    let then = go_on_from(ToGoBackTo::found_in(dir));
    CantUse::Damaged.because(about_path(
        &format!(
            "The database file is damaged, so Nonlinear doesn't start. Neither nonlinear.db nor \
             nonlinear.db-wal was changed. If somebody moved or replaced one of them in the folder \
             below, put back what was there, then start Nonlinear again. If nobody did, or if it \
             is gone for good, {then}"
        ),
        dir,
    ))
}

/// What people can do by hand if they can't have the database back. The app can go back to a
/// backup while it runs, and whoever says this while it does names that way first: see
/// `IN_THE_APP`. This is what is left when a start is refused, or when the app's way doesn't
/// work. The files that are there are only moved: the newest work may be in the log beside
/// the database.
///
/// The newest copy can be newer than any backup.
pub(crate) fn go_on_from(there: ToGoBackTo) -> String {
    let by_hand = |place: &str, what: &str| {
        format!(
            "restore the newest {place} in Nonlinear's data folder: move every file whose name \
             begins with nonlinear.db from the data folder itself to another place, keep them, and \
             copy {what} into the data folder."
        )
    };
    if there.has_steps() {
        let backups = if there.backup {
            "backups"
        } else {
            "a second backup folder, if you ever chose one"
        };
        format!(
            "compare creation times. Backup names use UTC. Use the latest available copy: the \
             contents of the newest folder in before-start or nonlinear.db from the newest backup in \
             {backups}. WHAT TO DO in before-start/READ ME.txt says how. If you use a backup \
             and the folder \"files\" is missing too, copy it from beside the backups."
        )
    } else if there.backup {
        let go_back = by_hand(
            "backup in the folder \"backups\"",
            "nonlinear.db from that backup",
        );
        format!(
            "{go_back} If the folder \"files\" is gone from the data folder too, copy the one in \
             \"backups\" as well: it has the attached files."
        )
    } else if there.copy {
        by_hand(
            "folder in \"before-start\"",
            "every file with such a name from that folder",
        )
    } else {
        "Nonlinear couldn't find a backup or a database copy saved before startup. Move every file \
         whose name begins with nonlinear.db out of the data folder. Keep those files. They may be \
         the only copies of your work. If you chose a second backup folder, look there for the \
         folder whose name begins with nonlinear-backup-. Copy nonlinear.db from the newest backup \
         there into the data folder. If the data folder has no \"files\" folder, copy that too. It \
         contains the attachments. If you never chose a second backup folder, Nonlinear can only \
         start over with an empty database, without issues or agents."
            .into()
    }
}

/// What there is in a data folder for somebody whose database is damaged or gone. No message
/// may point to anything else.
#[derive(Debug, Clone, Copy)]
pub(crate) struct ToGoBackTo {
    /// A backup on this Mac.
    pub backup: bool,
    /// A copy of the database from before a start.
    pub copy: bool,
    /// The text that says how to use one.
    pub explained: bool,
}

impl ToGoBackTo {
    pub(crate) fn found_in(dir: &Path) -> ToGoBackTo {
        ToGoBackTo {
            backup: snapshots_in(&dir.join(BACKUPS)).is_ok_and(|all| !all.is_empty()),
            copy: has_a_copy(dir),
            explained: is_explained(dir),
        }
    }

    /// Whether there is a copy, and a text that says step by step how to go on from it.
    pub(crate) fn has_steps(self) -> bool {
        self.copy && self.explained
    }
}

/// How many characters a refusal gives back of what a call sent, where no lower
/// limit holds. A call can hold megabytes.
const GIVEN_BACK: usize = 300;

/// What a call sent, as far as a refusal gives it back. It says so if there was
/// more.
pub fn given_back(sent: &str) -> String {
    if sent.chars().nth(GIVEN_BACK).is_none() {
        return sent.to_owned();
    }
    let start = sent.chars().take(GIVEN_BACK - 1);
    start.chain(['…']).collect()
}

/// A message about a path. That stands below it on lines of its own, quoted as
/// all text from outside is: a name can hold whole sentences, and none of them may
/// pass for what Nonlinear says.
pub(crate) fn about_path(message: &str, path: &Path) -> String {
    let path = given_back(&path.to_string_lossy());
    format!("{message}\n{}", quoted("", &path))
}

/// A message with something else in the place of a path, for a log. A name with
/// line breaks in it stands on several lines above, and one that is long only
/// begins there, by itself or as the start of a longer one. It goes from there too.
pub fn without_path(message: &str, path: &Path, instead: &str) -> String {
    let path = path.to_string_lossy();
    let longer = given_back(&format!("{path}/"));
    let shown = [&*path, &longer].map(|path| quoted("", path));
    let shown = shown.each_ref().map(|shown| shown.trim_start_matches("> "));
    let message = message.replace(shown[0], instead);
    message.replace(shown[1], instead).replace(&*path, instead)
}

pub(crate) fn cant_write(dir: &Path) -> String {
    about_path(
        "Nonlinear can't write to the folder below, so nothing was saved. \
         Check that you're allowed to change it and the files in it, then try again.",
        dir,
    )
}

/// A failure to write in the data folder, as a person can act on it. A used-up
/// allowance of space is a full disk to whoever meets it.
pub(crate) fn disk_words(dir: &Path, error: &io::Error) -> String {
    match error.kind() {
        ErrorKind::StorageFull | ErrorKind::QuotaExceeded => DISK_FULL.into(),
        _ => cant_write(dir),
    }
}

/// Says which folder, when the trouble is that it can't be written.
pub(crate) fn name_folder(error: CoreError, dir: &Path) -> CoreError {
    match error {
        CoreError::Internal(message) if message == CANT_WRITE => {
            CoreError::Internal(cant_write(dir))
        }
        other => other,
    }
}

/// The same trouble, worded for someone who was only looking something up.
pub(crate) fn while_reading(error: CoreError, dir: &Path) -> CoreError {
    match error {
        CoreError::Internal(message) if message == CANT_WRITE => CoreError::Internal(about_path(
            "Nonlinear couldn't look that up in the folder below. Looking can't change \
             anything, and the folder and the files in it must be readable.",
            dir,
        )),
        CoreError::Internal(message) => CoreError::Internal(message.replace(NOT_SAVED, NOT_READ)),
        other => other,
    }
}

/// A fault in Nonlinear itself. Hiding its cause would leave nothing to fix it with.
fn bug(details: impl std::fmt::Display) -> CoreError {
    CoreError::Internal(format!(
        "Something went wrong inside Nonlinear, so nothing was saved. \
         Details for a bug report: {details}"
    ))
}

impl From<rusqlite::Error> for CoreError {
    fn from(error: rusqlite::Error) -> Self {
        let message = match error.sqlite_error_code() {
            Some(ErrorCode::DiskFull) => DISK_FULL,
            Some(ErrorCode::ReadOnly | ErrorCode::CannotOpen | ErrorCode::PermissionDenied) => {
                CANT_WRITE
            }
            Some(ErrorCode::SystemIoFailure) => {
                "The computer couldn't read or write the database, so nothing was saved. \
                 Check that the disk is connected and has free space, then try again."
            }
            Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked) => {
                "The database is busy, so nothing was saved. Try again in a moment."
            }
            Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase) => DAMAGED,
            Some(ErrorCode::ConstraintViolation) => AGAINST_A_RULE,
            // The index for searching has no code for it, only words: what it keeps about
            // itself isn't there.
            _ if error
                .to_string()
                .contains("invalid fts5 file format (found 0,") =>
            {
                DAMAGED
            }
            _ => return bug(error),
        };
        CoreError::Internal(message.into())
    }
}

impl From<serde_json::Error> for CoreError {
    fn from(error: serde_json::Error) -> Self {
        bug(error)
    }
}

impl From<rusqlite_migration::Error> for CoreError {
    fn from(error: rusqlite_migration::Error) -> Self {
        match error {
            rusqlite_migration::Error::RusqliteError { err, .. } => err.into(),
            rusqlite_migration::Error::ForeignKeyCheck(_) => breaks_a_tie(),
            rusqlite_migration::Error::Hook(why) if why == BROKEN_TIE => breaks_a_tie(),
            other => bug(other),
        }
    }
}

fn breaks_a_tie() -> CoreError {
    CoreError::Internal(
        "Nonlinear couldn't bring its database up to date: something in it would have \
                 pointed to nothing after that. So nothing was changed. This is a bug in \
                 Nonlinear. Go on with the version that you had before."
            .into(),
    )
}
