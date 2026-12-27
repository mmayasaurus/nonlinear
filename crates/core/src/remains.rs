//! What there is in a data folder besides its database: for whoever has to say that the database
//! is gone, or damaged, and must not begin an empty one where there was another.

use std::collections::BTreeSet;
use std::ffi::OsString;
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use nonlinear_wire::{CREW_FILE, OWNER_FILE, READ_FILE, SERVER_FILE, Snapshot};

use crate::backup_keep::{BACKUPS, OF_THE_MAC, snapshots_in};
use crate::backup_make::DATABASE;
use crate::before_start::{COPIES, has_a_copy, is_explained};

/// Where the attached files are.
const FILES: &str = "files";
/// Where copies of them are for other programs.
pub const FOR_OTHERS: &str = "copies";
/// How the name of every copy begins that was made before an upgrade.
pub(crate) const BEFORE_UPGRADE: &str = "before-upgrade";

/// Everything in a data folder that Nonlinear only makes once it has a database, but for the
/// copies from before an upgrade. A test in the server looks at what a real one makes. So whoever
/// adds something new there finds out that it belongs here.
const ONCE_THERE_IS_ONE: [&str; 8] = [
    FILES,
    FOR_OTHERS,
    BACKUPS,
    COPIES,
    CREW_FILE,
    OWNER_FILE,
    READ_FILE,
    // Written when a server takes calls, and taken away when it stops.
    SERVER_FILE,
];

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Remains {
    /// How many attached files are kept there. The same content counts once.
    pub files: usize,
    /// The folder for them is there, also if none is in it.
    pub has_files_folder: bool,
    /// How many are only beside the backups any more. A database that comes back from there needs
    /// them.
    pub only_in_backups: usize,
    pub backups: usize,
    pub newest_backup: Option<Snapshot>,
    /// There is a copy of the database from before a start that one can go back to.
    pub has_a_copy: bool,
    /// The text beside the copies is there, which says how.
    pub is_explained: bool,
    /// The name of the newest copy of the database from before an upgrade.
    pub before_upgrade: Option<String>,
    /// The names of the files that belong to the database that was there last, in order. No other
    /// database may be put beside one of them.
    pub of_a_database: Vec<String>,
    /// There is anything at all that Nonlinear only makes once there is a database. Also if nobody
    /// can look into it. What somebody else put there doesn't count.
    pub is_something: bool,
}

/// Looks, and changes nothing. This may read some thousand names, so nobody should wait for it who
/// has something else to do.
pub fn what_remains(dir: &Path) -> Remains {
    let backups = snapshots_in(&dir.join(BACKUPS)).unwrap_or_default();
    let mut there = ONCE_THERE_IS_ONE.iter().map(|name| dir.join(name));
    let from_upgrades = names_with(dir, BEFORE_UPGRADE);
    let mut of_a_database = names_with(dir, DATABASE);
    of_a_database.sort_unstable();
    let files = files_in(&dir.join(FILES));
    let beside_the_backups = files_in(&dir.join(BACKUPS).join(FILES));
    Remains {
        files: files.len(),
        has_files_folder: dir.join(FILES).is_dir(),
        only_in_backups: beside_the_backups.difference(&files).count(),
        backups: backups.len(),
        newest_backup: backups.into_iter().next(),
        has_a_copy: has_a_copy(dir),
        is_explained: is_explained(dir),
        is_something: !from_upgrades.is_empty() || there.any(|path| holds_anything(&path)),
        before_upgrade: newest_of(from_upgrades),
        of_a_database,
    }
}

/// Every name in there that begins like this.
fn names_with(dir: &Path, begins: &str) -> Vec<String> {
    let all = fs::read_dir(dir).into_iter().flatten().flatten();
    let names = all.filter_map(|entry| entry.file_name().into_string().ok());
    names.filter(|name| name.starts_with(begins)).collect()
}

/// A whole one is called by the version that it is from, and by a number if it isn't the first.
fn newest_of(names: Vec<String>) -> Option<String> {
    let numbers = |name: &str| {
        let name = name.strip_prefix(BEFORE_UPGRADE)?.strip_prefix('-')?;
        let name = name.strip_suffix(".db")?;
        let (version, number) = name.split_once('-').unwrap_or((name, "1"));
        Some((version.parse::<u32>().ok()?, number.parse::<u32>().ok()?))
    };
    let whole = names
        .into_iter()
        .filter_map(|name| Some((numbers(&name)?, name)));
    whole.max().map(|(_, name)| name)
}

/// Whether this is a file, or a folder with anything but the Mac's own in it, or nobody can say. A
/// link counts: whatever made it, Nonlinear makes none.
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

/// The names of the attached files in there. Each is in a folder that is named by the first two of the
/// 64 letters and digits of its name.
fn files_in(folder: &Path) -> BTreeSet<OsString> {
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
        .map(|entry| entry.file_name())
        .collect()
}
