//! What a start found about the run before it, and how the owner is told.
//!
//! There are two notices: one that Nonlinear was cut off the last time, and one that the
//! newest work may be missing. A newer one takes the place of an older one of its kind.
//! The second also takes the place of the first, but never the other way round: that there
//! is a copy now says nothing about what was gone before. Otherwise each stays until the
//! owner closes it.

use crate::backup_notices::{About, over, raise, told_otherwise};
use crate::store::SYSTEM;
use crate::{CoreError, Store};

/// What a start found in the data folder before it opened the database.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Found {
    /// Whether the run before this one was cut off, as far as anybody can tell.
    pub cut_off: bool,
    pub log: LastLog,
    /// The name that the copy of the database as it was before this start has in the data
    /// folder, or why there is none. That is for a log, and the data folder's path can be
    /// in it. Nothing if there was nothing to keep.
    pub copy: Option<Result<String, String>>,
}

/// What there was of the log of the run before.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum LastLog {
    /// None, and nothing that says that there should be one.
    #[default]
    None,
    /// It had something in it, and nothing says that there should be more.
    Whole,
    /// SQLite's index counts more than can be read from it, so the newest work may be
    /// missing. A log of which only a part is left ends too early, and so does an older one.
    /// Behind an entry that is damaged SQLite reads nothing either.
    NotWhole,
    /// It was gone or empty after a run that was cut off, so the newest work may be missing.
    Gone,
}

const LAST_TIME: About = About {
    what: "Nonlinear was cut off the last time it ran.",
    advice: "If nobody changed anything in Nonlinear's data folder, there is nothing to do.",
    // Whatever the owner has closed was about an earlier time.
    quiet: None,
};

/// It can stay open for long, so nothing in it is about the last time.
const MAY_BE_MISSING: About = About {
    what: "Nonlinear was cut off, and the newest work may be missing.",
    advice: "Look whether what was done last before that is there.",
    quiet: None,
};

/// What to do about a copy that couldn't be made.
const NEXT_TIME: &str = "So that a copy works the next time, check that the disk has free space, \
                         that you're allowed to change Nonlinear's data folder, and that \
                         before-start in there is an ordinary folder with nothing of yours in it.";

/// What the owner is told, if anything, and which of the two that is.
fn notice(found: &Found) -> Option<(&'static About, String)> {
    if !found.cut_off {
        return None;
    }
    let copy = found.copy.as_ref().and_then(|copy| copy.as_ref().ok());
    let (about, more) = match (found.log, copy) {
        (LastLog::None, _) => return None,
        (LastLog::Whole, Some(copy)) => (
            &LAST_TIME,
            format!(
                "The database is in order. nonlinear.db and its log nonlinear.db-wal, as they \
                 were before this start, are in {copy} in Nonlinear's data folder. {} If one of \
                 the two had been swapped, stop Nonlinear, and put the right one into a new \
                 folder, together with the other one from that copy and a copy of the folder \
                 \"files\". What is in {copy} isn't a backup, so it can't be restored as one.",
                LAST_TIME.advice
            ),
        ),
        (LastLog::Whole, None) => (
            &LAST_TIME,
            format!(
                "The database is in order, but its files couldn't be copied before this start, \
                 so there is no copy of them as they were. {} {NEXT_TIME}",
                LAST_TIME.advice
            ),
        ),
        (LastLog::NotWhole | LastLog::Gone, copy) => {
            let log = if found.log == LastLog::Gone {
                "its log nonlinear.db-wal was gone or empty"
            } else {
                "the end of its log nonlinear.db-wal was missing or couldn't be read"
            };
            let then = match copy {
                Some(copy) => format!(
                    "Stop Nonlinear, put the file into a new folder, together with nonlinear.db \
                     from {copy} in Nonlinear's data folder and a copy of the folder \"files\", \
                     and start Nonlinear there. What was done since then is only in the old \
                     folder, so keep that too."
                ),
                None => format!(
                    "Keep it anyway. The database as it was before that start couldn't be copied, \
                     so there is none that the file fits for certain. {NEXT_TIME}"
                ),
            };
            let advice = MAY_BE_MISSING.advice;
            let more = format!(
                "When it was started again, {log}. The database is in order. {advice} If the right \
                 file turns up, don't put it back: the \
                 database has changed since. {then}"
            );
            (&MAY_BE_MISSING, more)
        }
    };
    Some((about, format!("{} {more}", about.what)))
}

impl Store {
    /// What the start found before it opened the database.
    pub fn found(&self) -> &Found {
        &self.found
    }

    /// Tells the owner, if the run before this one was cut off. Only to be called after
    /// the start has worked: the notice says that the database is in order.
    pub fn tell_cut_off(&self) -> Result<(), CoreError> {
        let Some((about, text)) = notice(&self.found) else {
            return Ok(());
        };
        self.write(&SYSTEM, "cut_off", &(), |tx| {
            if about.what == MAY_BE_MISSING.what {
                // That was about a run before the last one.
                told_otherwise(tx, &LAST_TIME)?;
            }
            over(tx, about)?;
            raise(tx, about, &text)
        })
    }
}
