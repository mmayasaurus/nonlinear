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

/// Whether the run before this one was cut off, and what became of its files.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CutOff {
    /// It wasn't, as far as anybody can tell.
    No,
    /// Both files of the database, as they were before this start, are in a copy with
    /// this name in the data folder.
    Kept(String),
    /// Its log had something in it, and no copy could be made.
    NotKept,
    /// Its log was gone or empty, so the newest work may be missing.
    LogGone,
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

/// What the owner is told, if anything, and which of the two that is.
fn notice(found: &CutOff) -> Option<(&'static About, String)> {
    let (about, more) = match found {
        CutOff::No => return None,
        CutOff::Kept(copy) => (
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
        CutOff::NotKept => (
            &LAST_TIME,
            format!(
                "The database is in order, but its files couldn't be copied before this start, \
                 so there is no copy of them as they were. {} So that it works the next time, \
                 check that the disk has free space, that you're allowed to change Nonlinear's \
                 data folder, and that before-start in there is an ordinary folder with nothing \
                 of yours in it.",
                LAST_TIME.advice
            ),
        ),
        CutOff::LogGone => (
            &MAY_BE_MISSING,
            format!(
                "When it was started again, its log nonlinear.db-wal was gone or empty. The \
                 database is in order. {} If that file turns up, don't put it back any more: the \
                 database has changed since, and the two no longer belong together.",
                MAY_BE_MISSING.advice
            ),
        ),
    };
    Some((about, format!("{} {more}", about.what)))
}

impl Store {
    /// What the start found about the run before this one.
    pub fn cut_off(&self) -> &CutOff {
        &self.cut_off
    }

    /// Tells the owner, if the run before this one was cut off. Only to be called after
    /// the start has worked: the notice says that the database is in order.
    pub fn tell_cut_off(&self) -> Result<(), CoreError> {
        let Some((about, text)) = notice(&self.cut_off) else {
            return Ok(());
        };
        self.write(&SYSTEM, "cut_off", &(), |tx| {
            if self.cut_off == CutOff::LogGone {
                // That was about a run before the last one.
                told_otherwise(tx, &LAST_TIME)?;
            }
            over(tx, about)?;
            raise(tx, about, &text)
        })
    }
}
