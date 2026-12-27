//! A copy of a backup to look into. Looking into a folder leaves files beside the database
//! and changes the database itself, so a backup is never opened: only a copy of it, in a
//! folder of its own beside the data folder. That goes again when nobody looks any more.
//!
//! Only what Nonlinear put into such a folder is ever taken away, file by file and by its
//! name. What the owner put there stays, and then the folder stays too.

use std::fs::{self, File};
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::backup_keep::OF_THE_MAC;
use crate::backup_make::{DATABASE, random_ending};
use crate::error::about_path;
use crate::files::remove_unfinished;
use crate::home::{INDEX, JOURNAL, LOCK, LOG, is_same, real_data_folder};
use crate::remains::{BEFORE_UPGRADE, FOR_OTHERS};
use crate::restore::{BUILD, Extra, restore};
use crate::{CoreError, Ms, Store};

/// How the name of such a folder begins. Eight letters and digits follow.
const OPENED: &str = "Opened backup of Nonlinear ";
/// The file in it that says what it is. Without it, a folder is somebody's own.
const NOTE: &str = ".opened-by-nonlinear";
/// More than there ever is in the note. Somebody else's isn't read, however long it is.
const LONGEST: u64 = 4096;
/// How many files of the owner's are counted at most. More than that is "many".
const MANY: usize = 10_000;

/// What the note says.
#[derive(Serialize, Deserialize)]
struct Note {
    /// The data folder that the backup is from.
    from: String,
    /// When the backup was made.
    of: Ms,
}

/// A copy of a backup that was made to look into.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenedBackup {
    /// Where it is: beside the data folder, never in it.
    pub folder: PathBuf,
    /// When the backup was made.
    pub of: Ms,
    /// The names of the attachments that have a file missing or damaged in the backup.
    pub missing: Vec<String>,
}

/// What stays of such a copy, because the owner put it there.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Stayed {
    /// The folder of the copy. It is the owner's from now on.
    pub folder: PathBuf,
    /// How many files are in its folder `copies`.
    pub files: usize,
    /// How many other things are in it, beside `copies`.
    pub others: usize,
}

impl Store {
    /// Makes a copy of one of this data folder's backups to look into, in a new folder beside
    /// the data folder. `snapshot` is the folder of a backup, exactly as `snapshots` gives it.
    /// The backup is only read.
    pub fn open_backup(&self, snapshot: &Path) -> Result<OpenedBackup, CoreError> {
        let all = self.snapshots()?;
        let Some(found) = all.iter().find(|one| one.dir == snapshot) else {
            return Err(CoreError::NotFound(
                "That isn't one of the backups in Nonlinear's data folder, so nothing was opened. \
                 Choose one from the list of backups."
                    .into(),
            ));
        };
        let Some(above) = self.dir().parent() else {
            return Err(CoreError::Invalid(
                "Nonlinear's data folder is a whole disk, so there is no place beside it for a \
                 copy of the backup. Nothing was opened."
                    .into(),
            ));
        };
        let folder = above.join(format!("{OPENED}{}", random_ending()?));
        let note = serde_json::to_vec(&Note {
            from: self.dir().to_string_lossy().into_owned(),
            of: found.at,
        })?;
        let extra = Extra {
            name: NOTE,
            bytes: &note,
        };
        let restored = restore(
            &found.dir,
            &folder,
            &real_data_folder()?,
            &|_| (),
            Some(&extra),
        )?;
        Ok(OpenedBackup {
            folder,
            of: found.at,
            missing: restored.missing,
        })
    }

    /// The copies that were made to look into a backup of this data folder, or of one that
    /// was here before, and are still there. After a hard stop there can be one.
    pub fn opened_backups(&self) -> Vec<PathBuf> {
        let Some(above) = self.dir().parent() else {
            return Vec::new();
        };
        let entries = fs::read_dir(above).into_iter().flatten().flatten();
        let mut found: Vec<PathBuf> = entries
            .map(|entry| entry.path())
            .filter(|folder| {
                note_in(folder).is_some_and(|note| is_same(Path::new(&note.from), self.dir()))
            })
            .collect();
        found.sort();
        found
    }
}

/// What the note in a folder says, if this is a copy that was made to look into: a real
/// folder with such a name, and with the note in it. No link is followed.
fn note_in(folder: &Path) -> Option<Note> {
    let name = folder.file_name()?.to_str()?;
    // Or the name that it had while it was made, if that was cut off. Only such a copy has
    // this note in it: a data folder never does.
    let ending = name
        .strip_prefix(OPENED)
        .or_else(|| name.strip_prefix(BUILD))?;
    let is_ours = ending.len() == 8 && ending.bytes().all(|b| b.is_ascii_hexdigit());
    if !is_ours || !is_real_folder(folder) {
        return None;
    }
    let note = folder.join(NOTE);
    if !is_plain_file(&note) {
        return None;
    }
    let mut text = Vec::new();
    let file = File::open(note).ok()?;
    file.take(LONGEST + 1).read_to_end(&mut text).ok()?;
    serde_json::from_slice(&text).ok()
}

pub(crate) fn is_real_folder(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|found| found.is_dir())
}

pub(crate) fn is_plain_file(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|found| found.is_file())
}

/// How many files the owner has in the folder `copies` of a copy that is looked into. What
/// the Mac itself puts into folders doesn't count. Copies of attachments that Nonlinear made
/// there count too, so whoever asks has the server take away the untouched ones first.
pub fn kept_in_copies(folder: &Path) -> usize {
    let mut files = 0;
    let mut left = vec![folder.join(FOR_OTHERS)];
    while let Some(next) = left.pop() {
        if !is_real_folder(&next) {
            continue;
        }
        for entry in fs::read_dir(&next).into_iter().flatten().flatten() {
            if files >= MANY {
                return files;
            }
            let path = entry.path();
            if is_real_folder(&path) {
                left.push(path);
            } else if !OF_THE_MAC.iter().any(|name| entry.file_name() == *name) {
                files += 1;
            }
        }
    }
    files
}

/// How many things are in the folder of a copy that is looked into, beside its folder
/// `copies`, that Nonlinear doesn't put into one: what the owner put there. They keep the
/// folder when its window is closed, as what is in `copies` does. A folder counts as one
/// thing, whatever is in it.
pub fn others_in_copy(folder: &Path) -> usize {
    let of_the_database = [DATABASE, LOG, INDEX, JOURNAL, LOCK];
    let ours = [NOTE, "files", FOR_OTHERS];
    let known = |name: &str| {
        let listed = of_the_database.iter().chain(&ours).chain(&OF_THE_MAC);
        listed.into_iter().any(|one| *one == name) || is_from_an_upgrade(name)
    };
    let all = fs::read_dir(folder).into_iter().flatten().flatten();
    all.take(MANY)
        .filter(|entry| !entry.file_name().to_str().is_some_and(known))
        .count()
}

/// Takes away a copy that was made to look into, once nobody has it open any more:
/// everything that Nonlinear put there, and then the folder if nothing else is in it. If
/// something else is, it stays with the folder, and this says where that is and how many files
/// the owner has in `copies` there. The folder is the owner's from then on.
///
/// Any other folder is refused, and nothing in it is touched.
pub fn close_backup(folder: &Path) -> Result<Option<Stayed>, CoreError> {
    if note_in(folder).is_none() {
        return Err(CoreError::Invalid(about_path(
            "The folder below isn't a copy that Nonlinear made to look into a backup, so nothing \
             in it was taken away.",
            folder,
        )));
    }
    // The note goes last. Until then a start that finds the folder goes on with it.
    take_what_nonlinear_put(folder);
    take_if_only_the_macs(&folder.join(FOR_OTHERS));
    let (files, others) = (kept_in_copies(folder), others_in_copy(folder));
    take_file(&folder.join(NOTE));
    match fs::remove_dir(folder) {
        Ok(()) => Ok(None),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        // Something else is in it, or the disk doesn't let it go.
        Err(_) => Ok(Some(Stayed {
            folder: folder.to_owned(),
            files,
            others,
        })),
    }
}

/// Takes away from a copy of a backup what Nonlinear puts into every one, each thing by its
/// name and nothing else: the database with what SQLite and the Mac put beside it, what an
/// upgrade wrote beside it, and the attached files. This is the one list of it, for a copy
/// that was made to look into and for one that was made to go back to.
///
/// Not the note that says what the folder is: whoever calls this takes that last, so that
/// the folder is known for what it is until then.
pub(crate) fn take_what_nonlinear_put(folder: &Path) {
    let of_the_database = [DATABASE, LOG, INDEX, JOURNAL, LOCK];
    for name in of_the_database.iter().chain(&OF_THE_MAC) {
        take_file(&folder.join(name));
    }
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let name = entry.file_name();
        if name.to_str().is_some_and(is_from_an_upgrade) {
            take_file(&entry.path());
        }
    }
    take_kept_files(folder);
}

/// Whether a file is named as the copy of a database that an upgrade makes first: see
/// `copy_aside` in `store.rs`. That is `before-upgrade-1.db`, `before-upgrade-1-2.db` for a
/// second one of the same version, and `before-upgrade.partial` for one that isn't whole.
fn is_from_an_upgrade(name: &str) -> bool {
    let Some(rest) = name.strip_prefix(BEFORE_UPGRADE) else {
        return false;
    };
    if rest == ".partial" {
        return true;
    }
    let is_number = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    let numbers = rest
        .strip_prefix('-')
        .and_then(|rest| rest.strip_suffix(".db"));
    numbers.is_some_and(|numbers| {
        let mut parts = numbers.split('-');
        let (version, number) = (parts.next(), parts.next());
        parts.next().is_none() && version.is_some_and(is_number) && number.is_none_or(is_number)
    })
}

/// Takes away the attached files of a copy: only files that are named as Nonlinear names
/// them, in folders that are named so, and then only folders that are empty.
pub(crate) fn take_kept_files(folder: &Path) {
    let files = folder.join("files");
    if !is_real_folder(&files) {
        return;
    }
    remove_unfinished(folder);
    let _ = fs::remove_dir(files.join("tmp"));
    let is_hex =
        |name: &str, long: usize| name.len() == long && name.bytes().all(|b| b.is_ascii_hexdigit());
    for entry in fs::read_dir(&files).into_iter().flatten().flatten() {
        let part = entry.path();
        let named = entry
            .file_name()
            .to_str()
            .is_some_and(|name| is_hex(name, 2));
        if !named || !is_real_folder(&part) {
            continue;
        }
        for entry in fs::read_dir(&part).into_iter().flatten().flatten() {
            if entry
                .file_name()
                .to_str()
                .is_some_and(|name| is_hex(name, 64))
            {
                take_file(&entry.path());
            }
        }
        take_file(&part.join(".DS_Store"));
        let _ = fs::remove_dir(part);
    }
    take_file(&files.join(".DS_Store"));
    let _ = fs::remove_dir(files);
}

/// Takes a folder away if nothing is in it but what the Mac itself puts into folders.
pub(crate) fn take_if_only_the_macs(folder: &Path) {
    if !is_real_folder(folder) {
        return;
    }
    let entries: Vec<_> = fs::read_dir(folder).into_iter().flatten().collect();
    let of_the_mac = |entry: &fs::DirEntry| {
        OF_THE_MAC.iter().any(|name| entry.file_name() == *name) && is_plain_file(&entry.path())
    };
    // If one of them can't be read, something may be there.
    if !entries
        .iter()
        .all(|entry| entry.as_ref().is_ok_and(of_the_mac))
    {
        return;
    }
    for entry in entries.into_iter().flatten() {
        take_file(&entry.path());
    }
    let _ = fs::remove_dir(folder);
}

/// Takes one plain file away. A link, a folder or anything else with that name stays, and
/// so does what can't be removed: nothing can be done about that but to leave it.
pub(crate) fn take_file(path: &Path) {
    if is_plain_file(path) {
        let _ = fs::remove_file(path);
    }
}
