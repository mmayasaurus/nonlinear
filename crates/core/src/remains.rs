//! What there is in a data folder besides its database: for whoever has to say that the database
//! is gone, or damaged, and must not begin an empty one where there was another.

use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use nonlinear_wire::{SERVER_FILE, Snapshot};

use crate::backup_keep::{BACKUPS, OF_THE_MAC, snapshots_in};
use crate::before_start::{COPIES, has_a_copy, is_explained};

/// Where the attached files are.
const FILES: &str = "files";

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Remains {
    /// How many attached files are kept there. The same content counts once.
    pub files: usize,
    pub backups: usize,
    pub newest_backup: Option<Snapshot>,
    /// There is a copy of the database from before a start that one can go back to.
    pub has_a_copy: bool,
    /// The text beside the copies is there, which says how.
    pub is_explained: bool,
    /// There is anything at all that Nonlinear only makes once there is a database. Also if nobody
    /// can look into it. What somebody else put there doesn't count.
    pub is_something: bool,
}

/// Looks, and changes nothing. This may read some thousand names, so nobody should wait for it who
/// has something else to do.
pub fn what_remains(dir: &Path) -> Remains {
    let backups = snapshots_in(&dir.join(BACKUPS)).unwrap_or_default();
    // A server writes that file as soon as it has a database, and takes it away when it stops.
    let was_cut_off = is_there(&dir.join(SERVER_FILE));
    let folders = [FILES, BACKUPS, COPIES];
    Remains {
        files: files_in(&dir.join(FILES)),
        backups: backups.len(),
        newest_backup: backups.into_iter().next(),
        has_a_copy: has_a_copy(dir),
        is_explained: is_explained(dir),
        is_something: was_cut_off || folders.iter().any(|name| holds_anything(&dir.join(name))),
    }
}

/// Whether something has that name, or nobody can say.
fn is_there(path: &Path) -> bool {
    !matches!(fs::symlink_metadata(path), Err(error) if error.kind() == ErrorKind::NotFound)
}

/// Whether anything but the Mac's own is in there, or nobody can say. A link counts: whatever
/// made it, Nonlinear makes none.
fn holds_anything(folder: &Path) -> bool {
    let found = match fs::symlink_metadata(folder) {
        Err(error) => return error.kind() != ErrorKind::NotFound,
        Ok(found) => found,
    };
    let Some(mut entries) = found.is_dir().then(|| fs::read_dir(folder).ok()).flatten() else {
        return true;
    };
    entries.any(|entry| {
        entry.map_or(true, |entry| {
            let name = entry.file_name();
            !OF_THE_MAC.iter().any(|of_the_mac| name == *of_the_mac)
        })
    })
}

/// Each is in a folder that is named by the first two of the 64 letters and digits of its name.
fn files_in(folder: &Path) -> usize {
    let in_there = |folder: &Path| fs::read_dir(folder).into_iter().flatten().flatten();
    let is_hex = |name: &str| name.bytes().all(|b| b.is_ascii_hexdigit());
    let has_name = |entry: &fs::DirEntry, long: usize| {
        let name = entry.file_name();
        let name = name.to_str();
        name.is_some_and(|name| name.len() == long && is_hex(name))
    };
    in_there(folder)
        .filter(|entry| has_name(entry, 2))
        .flat_map(|entry| in_there(&entry.path()))
        .filter(|entry| has_name(entry, 64))
        .count()
}
