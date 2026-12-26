//! What a start found about the run before it, and how the owner is told. There is one
//! notice about that: a newer one takes its place, and otherwise it stays until the owner
//! closes it.

use crate::backup_notices::{About, over, raise};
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

const ABOUT: About = About {
    what: "Nonlinear was cut off the last time it ran.",
    advice: "If nobody changed anything in Nonlinear's data folder, there is nothing to do.",
    // Whatever the owner has closed was about an earlier time.
    quiet: None,
};

/// What the owner is told, if anything.
fn text(found: &CutOff) -> Option<String> {
    let About { what, advice, .. } = ABOUT;
    let more = match found {
        CutOff::No => return None,
        CutOff::Kept(copy) => format!(
            "The database is in order. nonlinear.db and its log nonlinear.db-wal, as they were \
             before this start, are in {copy} in Nonlinear's data folder. {advice} If one of the \
             two had been swapped, stop Nonlinear, and put the right one into a new folder, \
             together with the other one from that copy and a copy of the folder \"files\". What \
             is in {copy} isn't a backup, so it can't be restored as one."
        ),
        CutOff::NotKept => format!(
            "The database is in order, but its files couldn't be copied before this start, so \
             there is no copy of them as they were. {advice} So that it works the next time, \
             check that the disk has free space, that you're allowed to change Nonlinear's data \
             folder, and that before-start in there is an ordinary folder with nothing of yours \
             in it."
        ),
        CutOff::LogGone => "The database is in order, but its log nonlinear.db-wal was gone or \
                            empty, so the newest work may be missing. Look whether what was done \
                            last is there. If that file turns up, don't put it back any more: the \
                            database has changed since, and the two no longer belong together."
            .into(),
    };
    Some(format!("{what} {more}"))
}

impl Store {
    /// What the start found about the run before this one.
    pub fn cut_off(&self) -> &CutOff {
        &self.cut_off
    }

    /// Tells the owner, if the run before this one was cut off. Only to be called after
    /// the start has worked: the notice says that the database is in order.
    pub fn tell_cut_off(&self) -> Result<(), CoreError> {
        let Some(text) = text(&self.cut_off) else {
            return Ok(());
        };
        self.write(&SYSTEM, "cut_off", &(), |tx| {
            over(tx, &ABOUT)?;
            raise(tx, &ABOUT, &text)
        })
    }
}
