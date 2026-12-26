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
use crate::{Home, LastLog};

/// It is beside the copies, and has nothing in it that says whose folder this is.
const NAME: &str = "to-tell.json";

/// That the newest work may be missing, and what the owner has to know about it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ToTell {
    /// What was wrong with the log. `None` if the file is there but can't be read.
    pub log: LastLog,
    /// Whether there is a copy of the database as it was before that start.
    pub copy: Kept,
    /// How often it was since the owner was told last.
    pub times: u32,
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
    pub(crate) fn just_found(log: LastLog) -> ToTell {
        ToTell {
            log,
            copy: Kept::Unknown,
            times: 1,
        }
    }
}

/// What has to be told, from what an earlier start left to be told, what this one found
/// missing itself, and what became of its copy.
///
/// A start that is refused changes neither of the two files, so the next one finds the same
/// and goes by the same copy. Only one with another number is about something else.
pub(crate) fn together(
    earlier: Option<ToTell>,
    now: Option<LastLog>,
    copy: Kept,
) -> Option<ToTell> {
    match (earlier, now) {
        (None, None) => None,
        (None, Some(log)) => Some(ToTell {
            copy,
            ..ToTell::just_found(log)
        }),
        // Cut off before it had made its copy, so this one is as good.
        (Some(earlier), None) if earlier.copy == Kept::Unknown => Some(ToTell { copy, ..earlier }),
        (Some(earlier), None) => Some(earlier),
        (Some(earlier), Some(log)) => {
            let another =
                matches!((earlier.copy, copy), (Kept::As(one), Kept::As(two)) if one != two);
            let times = earlier.times.saturating_add(u32::from(another));
            Some(ToTell { log, copy, times })
        }
    }
}

/// What an earlier start has left to be told. A file that can't be read says at least that
/// there is something.
pub(crate) fn left_to_tell(home: &Home) -> Option<ToTell> {
    let read = fs::read(written_down(home)?).ok();
    let read = read.and_then(|text| serde_json::from_slice(&text).ok());
    Some(read.unwrap_or(ToTell::just_found(LastLog::None)))
}

/// Writes it down, over what is there. Whatever goes wrong is for a log.
pub(crate) fn note(home: &Home, what: &ToTell) -> Result<(), Box<dyn Error>> {
    let copies = home.dir.join(COPIES);
    make_folder(&home.dir, &copies)?;
    unfinished(&copies, &serde_json::to_vec(what)?)?.persist(copies.join(NAME))?;
    sync_folder(&copies)?;
    // That one may be new.
    Ok(sync_folder(&home.dir)?)
}

/// Where it is, if there is anything to tell.
pub(crate) fn written_down(home: &Home) -> Option<PathBuf> {
    beside_the_copies(home, NAME)
}

/// Takes it away once the owner has been told.
pub(crate) fn forget(home: &Home, note: &Path) -> io::Result<()> {
    fs::remove_file(note)?;
    sync_folder(&home.dir.join(COPIES))
}
