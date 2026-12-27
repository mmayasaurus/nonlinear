//! What a start finds where the data should be, before anything is opened. Opening makes whatever
//! isn't there. An empty Nonlinear in the place of the owner's would look as if all issues were
//! gone, and the agents would go on working in that one.

use std::fs;
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};

use nonlinear_core::{Lacking, Remains, what_remains};

/// The database in a data folder, and what SQLite may keep beside it.
const DATABASE: &str = "nonlinear.db";
const LOG: &str = "nonlinear.db-wal";
const JOURNAL: &str = "nonlinear.db-journal";

/// What a start may do.
#[derive(Debug, PartialEq, Eq)]
pub enum Start {
    /// Open the database that is there.
    Go,
    /// Something is there, and only the core can say what is wrong with it.
    LetTheCoreSay,
    /// Begin with an empty database.
    New,
    /// Nothing at all. The owner has to see what is wrong.
    Gone(Gone),
}

/// There was a database, and it isn't there.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Gone {
    /// The disk with this name isn't there, and the folder is on it.
    Disk(String),
    /// The folder is a link to this place, and nothing is there.
    LeadsNowhere(PathBuf),
    /// A file is in the place of the folder. An alias of the Finder's is one.
    AFile,
    /// The folder isn't there.
    Folder,
    /// The folder has nothing of Nonlinear's in it any more.
    Everything(Lacking),
    /// Only the database isn't there.
    Database(Lacking, Remains),
}

/// What there is of a data folder.
#[derive(Debug, PartialEq, Eq)]
pub enum Found {
    Database,
    NoDatabase(Lacking),
    NoFolder,
    AFile,
    LeadsNowhere(PathBuf),
    /// Opening it says what is wrong with it, or takes back what a first start had only begun.
    CantTell,
}

/// Decides what a start may do. Looking changes nothing.
///
/// `had_one` says that there was a database: this app has seen it, or the note says so. `anew`
/// says that the owner wants to begin with an empty one, and has been asked twice. That counts only
/// where nothing is left that could belong to the old one.
pub fn look(folder: &Path, had_one: bool, anew: bool) -> Start {
    let gone = match find(folder) {
        Found::Database => return Start::Go,
        Found::CantTell => return Start::LetTheCoreSay,
        // Whoever put it there had something to put there, and it isn't ours to write over.
        Found::AFile => return Start::Gone(Gone::AFile),
        // Whoever made a link made it to something.
        Found::LeadsNowhere(to) => return Start::Gone(no_way_to(to)),
        Found::NoFolder => match missing_disk(folder) {
            Some(disk) => return Start::Gone(Gone::Disk(disk)),
            None => Gone::Folder,
        },
        Found::NoDatabase(lacking) => {
            let remains = what_remains(folder);
            if remains.is_something {
                return Start::Gone(Gone::Database(lacking, remains));
            }
            Gone::Everything(lacking)
        }
    };
    if had_one && !anew {
        Start::Gone(gone)
    } else {
        Start::New
    }
}

impl Start {
    /// Whether the core may make a database, if it finds none or one that nobody ever used. Nobody's
    /// yes counts for those two that aren't `New`: it was about a folder that had nothing in it.
    pub fn may_begin(&self, folder: &Path, had_one: bool) -> bool {
        match self {
            Start::New => true,
            // What a first start had only begun when it was cut off is taken back, and begins again.
            // That one leaves nothing else.
            Start::LetTheCoreSay => !had_one && !what_remains(folder).is_something,
            // If nothing of Nonlinear's is in it, some program made it in the place of the owner's.
            Start::Go | Start::Gone(_) => false,
        }
    }
}

pub fn find(folder: &Path) -> Found {
    match fs::metadata(folder) {
        Ok(there) if there.is_file() => return Found::AFile,
        Ok(_) => {}
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return match fs::read_link(folder) {
                Ok(to) => Found::LeadsNowhere(folder.parent().unwrap_or(folder).join(to)),
                Err(_) => Found::NoFolder,
            };
        }
        Err(_) => return Found::CantTell,
    }
    let size = |name: &str| match fs::symlink_metadata(folder.join(name)) {
        Ok(there) if there.is_file() => Ok(Some(there.len())),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        // The core says what is wrong with anything else.
        _ => Err(()),
    };
    let (Ok(database), Ok(log), Ok(journal)) = (size(DATABASE), size(LOG), size(JOURNAL)) else {
        return Found::CantTell;
    };
    let holds = |size: Option<u64>| size.is_some_and(|size| size > 0);
    match database {
        // The newest work is in there, and the core has words for that.
        None if holds(log) || holds(journal) => Found::CantTell,
        Some(0) if holds(log) => Found::CantTell,
        None => Found::NoDatabase(Lacking::Missing),
        // Or a first start that was cut off. If there was never more, nobody misses it.
        Some(0) => Found::NoDatabase(Lacking::Empty),
        // SQLite takes back what is in a journal, and then nothing may be left.
        Some(_) if holds(journal) => Found::CantTell,
        Some(_) => Found::Database,
    }
}

/// Why nobody can reach the folder, if that is so: its disk isn't there, or it is a link that leads
/// nowhere.
pub fn out_of_reach(folder: &Path) -> Option<Gone> {
    match find(folder) {
        Found::LeadsNowhere(to) => Some(no_way_to(to)),
        Found::NoFolder => missing_disk(folder).map(Gone::Disk),
        _ => None,
    }
}

/// The nearest folder above the one that isn't there, or above what its link leads to. Nothing if
/// that is on a disk that isn't there.
pub fn where_it_was(folder: &Path) -> Option<PathBuf> {
    let place = match find(folder) {
        Found::LeadsNowhere(to) => to,
        _ => folder.to_owned(),
    };
    let mut above = place.ancestors().skip(1);
    let found = above.find(|above| above.is_dir());
    found
        .filter(|_| missing_disk(&place).is_none())
        .map(Into::into)
}

fn no_way_to(place: PathBuf) -> Gone {
    missing_disk(&place).map_or(Gone::LeadsNowhere(place), Gone::Disk)
}

/// The name of the disk that a place is on, if that disk isn't there. The Mac shows each one but
/// its own as a folder in `/Volumes`.
pub fn missing_disk(place: &Path) -> Option<String> {
    let mut parts = place.components();
    let in_volumes = parts.next() == Some(Component::RootDir)
        && parts.next() == Some(Component::Normal("Volumes".as_ref()));
    let Some(Component::Normal(name)) = parts.next().filter(|_| in_volumes) else {
        return None;
    };
    let gone = isnt_there(&Path::new("/Volumes").join(name));
    gone.then(|| name.to_string_lossy().into_owned())
}

/// No only if the disk says so. If nobody may look, it can be there.
fn isnt_there(place: &Path) -> bool {
    matches!(fs::metadata(place), Err(error) if error.kind() == ErrorKind::NotFound)
}

#[cfg(test)]
#[path = "start_tests.rs"]
mod start_tests;
