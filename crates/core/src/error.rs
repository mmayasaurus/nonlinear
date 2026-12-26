//! What can go wrong, in words a person can read.

use std::io::{self, ErrorKind};
use std::path::Path;

use rusqlite::ErrorCode;
use serde_json::Value;

use crate::issues::quoted;
use crate::things::begin;
use crate::{ChangedSince, Field, HeldIssue};

/// Why an agent has to stand down.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StandDownCode {
    Claimed,
    ClaimEnded,
    WrongTeam,
    Blocked,
    NameInUse,
    LikelyDuplicate,
    CantCheckOwnWork,
}

impl StandDownCode {
    /// As it is written in an answer.
    pub fn name(self) -> &'static str {
        match self {
            StandDownCode::Claimed => "claimed",
            StandDownCode::ClaimEnded => "claim_ended",
            StandDownCode::WrongTeam => "wrong_team",
            StandDownCode::Blocked => "blocked",
            StandDownCode::NameInUse => "name_in_use",
            StandDownCode::LikelyDuplicate => "likely_duplicate",
            StandDownCode::CantCheckOwnWork => "cant_check_own_work",
        }
    }
}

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
    #[error("{0}")]
    Invalid(String),
    #[error("{0}")]
    Forbidden(String),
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
    },
    /// What somebody wants to take back has changed again since then, so nothing was saved.
    #[error("{}", since_words(.0))]
    ChangedSince(Vec<ChangedSince>),
    /// Somebody works on something that is to go into the trash, or in it.
    #[error("{message}")]
    Held {
        message: String,
        /// All of them.
        held: Vec<HeldIssue>,
    },
    #[error("{0}")]
    Internal(String),
    /// The server is at its last step. See `Store::stop_saving`.
    #[error("Nonlinear is stopping, so nothing was saved. Try again once it runs again.")]
    Stopping,
}

fn changed_words(what: &str, field: Field, now: &Value) -> String {
    if let Some(losing) = losing_words(now) {
        return format!("{losing} So nothing was saved yet. Say that you know it, then try again.");
    }
    format!(
        "{} has another {} by now, so nothing was saved. Look at what is there now, then decide.",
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
            "{count} {have} several labels of that group, and would keep only the one that was \
             put on last."
        ));
    }
    None
}

fn since_words(changed: &[ChangedSince]) -> String {
    let what = match changed {
        [one] => format!("The {} of {} has", one.called, one.what),
        several => format!("{} things have", several.len()),
    };
    format!(
        "{what} changed since then, so nothing was saved. Look at what is there now, then decide."
    )
}

/// Every message about a failed change has this in it.
const NOT_SAVED: &str = ", so nothing was saved";

pub(crate) const DISK_FULL: &str =
    "The disk is full, so nothing was saved. Free up some space and try again.";

/// Used where the folder isn't known. `name_folder` replaces it.
const CANT_WRITE: &str = "Nonlinear can't write to its data folder, so nothing was saved.";

/// By hand, restoring means copying a backup. Over the files that are there, that
/// could cost the newest work, which may be in the log beside the database.
const DAMAGED: &str = "The database file is damaged, so nothing was saved. Restore a backup into \
                       another folder, and leave the files in Nonlinear's data folder as they are \
                       until then.";

/// The live database is no longer in order.
pub(crate) fn damaged() -> CoreError {
    CoreError::Internal(DAMAGED.into())
}

pub(crate) fn is_damaged(error: &CoreError) -> bool {
    matches!(error, CoreError::Internal(message) if message == DAMAGED)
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
        CoreError::Internal(message) => {
            CoreError::Internal(message.replace(NOT_SAVED, ", so this couldn't be looked up"))
        }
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
            Some(ErrorCode::ConstraintViolation) => {
                "That change breaks one of the database's rules, so nothing was saved."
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
            other => bug(other),
        }
    }
}
