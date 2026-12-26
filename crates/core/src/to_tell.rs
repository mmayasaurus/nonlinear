//! What the owner still has to be told about missing work, kept in a file until that has
//! worked.
//!
//! The look at a start changes what it was seen from: SQLite begins its index anew for
//! whoever is first to open it. A start that is refused or cut off after that, or one that
//! never gets to tell the owner, would take what it found with it, and the next one would
//! find everything in order.

use std::error::Error;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::before_start::{COPIES, beside_the_copies, unfinished};
use crate::files::make_folder;
use crate::store::sync_folder;
use crate::{Home, LastLog, Ms};

/// It is beside the copies, and has nothing in it that says whose folder this is.
const NAME: &str = "to-tell.json";

/// One time that the newest work may be missing, and what the owner has to know about it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ToTell {
    /// What was wrong with the log. `None` if the file is there but can't be read.
    pub log: LastLog,
    /// Whether there is a copy of the database as it was before that start.
    pub copy: Kept,
    /// When a start found it.
    pub at: Ms,
}

/// What has become of the copy that a start makes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kept {
    /// It didn't get that far, or nobody knows.
    Unknown,
    /// There couldn't be one.
    No,
    /// Under this number.
    As(u64),
}

impl ToTell {
    /// For as long as nobody knows whether there will be a copy.
    pub(crate) fn just_found(log: LastLog, at: Ms) -> ToTell {
        ToTell {
            log,
            copy: Kept::Unknown,
            at,
        }
    }
}

/// What has to be told, the newest last: what earlier starts left to be told, and what this
/// one found missing itself, with what became of its copy.
///
/// A start that is refused changes neither of the two files, so the next one finds the same
/// and goes by the same copy. Only one with another number is about something else. But that
/// the end of a log is missing is found only once, because the look begins the index anew.
pub(crate) fn together(mut earlier: Vec<ToTell>, now: Option<ToTell>, copy: Kept) -> Vec<ToTell> {
    let now = now.map(|now| ToTell { copy, ..now });
    match (earlier.last_mut(), now) {
        (None, now) => earlier.extend(now),
        // Cut off before it had made its copy, so this one is as good.
        (Some(last), None) if last.copy == Kept::Unknown => last.copy = copy,
        (Some(_), None) => {}
        (Some(_), Some(now)) if now.log == LastLog::NotWhole => earlier.push(now),
        (Some(last), Some(now)) => match (last.copy, copy) {
            (Kept::As(one), Kept::As(two)) if one == two => last.log = now.log,
            (Kept::As(_), Kept::As(_)) => earlier.push(now),
            // Nobody can say. It has the time of the newer one, so if the older one was told
            // already, this counts as another.
            _ => *last = now,
        },
    }
    earlier
}

/// What earlier starts have left to be told. A file that can't be read says at least that
/// there is something.
pub(crate) fn left_to_tell(home: &Home, now: Ms) -> Vec<ToTell> {
    let Some(note) = written_down(home) else {
        return Vec::new();
    };
    let read = fs::read(note).ok();
    let read = read.and_then(|text| serde_json::from_slice(&text).ok());
    read.filter(|left: &Vec<ToTell>| !left.is_empty())
        .unwrap_or_else(|| vec![ToTell::just_found(LastLog::None, now)])
}

/// Writes it down, over what is there. Whatever goes wrong is for a log.
pub(crate) fn note(home: &Home, what: &[ToTell]) -> Result<(), Box<dyn Error>> {
    let copies = home.dir.join(COPIES);
    make_folder(&home.dir, &copies)?;
    unfinished(&copies, &serde_json::to_vec(what)?)?.persist(copies.join(NAME))?;
    sync_folder(&copies)?;
    // That one may be new.
    Ok(sync_folder(&home.dir)?)
}

/// Where it is, if there is anything to tell.
pub(crate) fn written_down(home: &Home) -> Option<PathBuf> {
    beside_the_copies(&home.dir, NAME)
}

/// Takes it away once the owner has been told.
pub(crate) fn forget(home: &Home, note: &Path) -> io::Result<()> {
    fs::remove_file(note)?;
    sync_folder(&home.dir.join(COPIES))
}

#[cfg(test)]
#[path = "to_tell_tests.rs"]
mod to_tell_tests;
