//! What a start found about the run before it.

use crate::Store;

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

impl Store {
    /// What the start found about the run before this one.
    pub fn cut_off(&self) -> &CutOff {
        &self.cut_off
    }
}
