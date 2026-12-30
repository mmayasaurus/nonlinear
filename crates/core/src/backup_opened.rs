//! A copy of a backup to look into. Looking into a folder leaves files beside the database
//! and changes the database itself, so a backup is never opened: only a copy of it, in a
//! folder of its own beside the data folder. That goes again when nobody looks any more.
//!
//! Only files that the writer recorded and that are unchanged can go. What the owner put there stays, and then the folder stays too.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io;
use std::io::{ErrorKind, Read, Write};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};

use crate::backup_keep::OF_THE_MAC;
use crate::backup_make::{DATABASE, random_ending};
use crate::error::about_path;

use crate::home::{INDEX, JOURNAL, LOG, is_same, real_data_folder};
use crate::made_here::Held;
use crate::remains::FOR_OTHERS;
use crate::restore::{BUILD, Extra, restore};
use crate::{CoreError, Ms, Store};

/// How the name of such a folder begins. Eight letters and digits follow.
const OPENED: &str = "Opened backup of Nonlinear ";
/// The file in it that says what it is. Without it, a folder is somebody's own.
const NOTE: &str = ".opened-by-nonlinear";
/// More than there ever is in the note. Somebody else's isn't read, however long it is.
pub(crate) const LONGEST: u64 = 32 * 1024 * 1024;
/// How many files of the owner's are counted at most. More than that is "many".
const MANY: usize = 10_000;

/// Like the marks on a copy shown in the Finder. These are taken by the writer,
/// never by looking around afterwards. Only paths found on disk are looked up here:
/// a name in a note is never an instruction to open that path.
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(transparent)]
pub(crate) struct Made {
    pub(crate) files: BTreeMap<PathBuf, [i64; 7]>,
    /// While preparing a restore, append to the note that we just made.
    #[serde(skip)]
    pub(crate) writing: Option<Arc<File>>,
}

fn marks(path: &Path) -> io::Result<[i64; 7]> {
    let m = fs::symlink_metadata(path)?;
    if !m.is_file() {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok([
        // Older notes put the disk number here. It changes on reconnect.
        0,
        m.ino().cast_signed(),
        m.len().cast_signed(),
        m.mtime(),
        m.mtime_nsec(),
        m.ctime(),
        m.ctime_nsec(),
    ])
}

impl Made {
    pub(crate) fn record(&mut self, folder: &Path, path: &Path) -> io::Result<()> {
        let name = path.strip_prefix(folder).map_err(io::Error::other)?;
        let mark = marks(path)?;
        self.files.insert(name.to_owned(), mark);
        if let Some(file) = &self.writing {
            // One write per file, through the handle that made the note. A stop
            // can cut off the last line without spoiling any earlier one.
            let brought = folder.ends_with(crate::backups_along::NOT_WHOLE);
            // A file in a saved state can have the very same hash as an
            // attachment. Keep their marks apart even in a half-written note.
            let state;
            let for_state = folder.ends_with(crate::backups_along::STATES_COMING);
            let name = if for_state {
                state = Path::new("states").join(name);
                &state
            } else {
                name
            };
            let line = serde_json::to_string(&(brought, name, mark))?;
            // A cut-off note must still say which earlier files we made.
            // Refuse this copy before even one line would be out of reach.
            if for_state && file.metadata()?.len().saturating_add(line.len() as u64 + 1) > LONGEST {
                return Err(io::ErrorKind::FileTooLarge.into());
            }
            file.as_ref().write_all(format!("\n{line}").as_bytes())?;
        }
        Ok(())
    }

    pub(crate) fn unchanged(&self, folder: &Path, path: &Path) -> bool {
        path.strip_prefix(folder)
            .ok()
            .and_then(|name| self.files.get(name))
            .is_some_and(|then| marks(path).is_ok_and(|now| now[1..] == then[1..]))
    }
}

/// What the note says.
#[derive(Serialize, Deserialize)]
struct Note {
    /// The data folder that the backup is from.
    from: String,
    /// When the backup was made.
    of: Ms,
    #[serde(default)]
    upgrades: Vec<Held>,
    #[serde(default)]
    made: Made,
    #[serde(default)]
    opening: bool,
    #[serde(default)]
    index: Option<Held>,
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
            upgrades: Vec::new(),
            made: Made::default(),
            opening: false,
            index: None,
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

/// Whether `folder` is a copy that was made to look into a backup.
pub(crate) fn is_opened(folder: &Path) -> bool {
    note_in(folder).is_some()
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

fn write_note(folder: &Path, note: &Note) -> io::Result<()> {
    let bytes = serde_json::to_vec(note)?;
    if bytes.len() as u64 > LONGEST {
        return Err(io::Error::other(
            "Too many files to keep track of in this copy.",
        ));
    }
    crate::before_start::unfinished(folder, &bytes)?.persist(folder.join(NOTE))?;
    crate::store::sync_folder(folder)
}

pub(crate) fn filled(folder: &Path, made: Made) -> io::Result<()> {
    let mut note = note_in(folder).ok_or(io::ErrorKind::InvalidData)?;
    note.made = made;
    write_note(folder, &note)
}

/// Only SQLite may create the two files while opening a fresh copy. Never
/// claim a file that was already beside it.
pub(crate) fn before_opening(folder: &Path) -> bool {
    let Some(mut note) = note_in(folder) else {
        return false;
    };
    if !note.made.unchanged(folder, &folder.join(DATABASE)) {
        return false;
    }
    note.opening = [LOG, INDEX].iter().all(|name| {
        matches!(fs::symlink_metadata(folder.join(name)), Err(e) if e.kind() == ErrorKind::NotFound)
    });
    write_note(folder, &note).is_ok()
}

/// Check before SQLite folds in the log. A change that was already there
/// cannot be credited to the close.
pub(crate) fn unchanged_database(folder: &Path) -> bool {
    note_in(folder).is_some_and(|note| note.made.unchanged(folder, &folder.join(DATABASE)))
}

/// Opening changes the journal mode. Closing can fold in the log. Record
/// either change only if the database was still ours just before it.
pub(crate) fn record_database(folder: &Path) {
    if let Some(mut note) = note_in(folder) {
        let path = folder.join(DATABASE);
        if let Some(old) = note.made.files.get(Path::new(DATABASE))
            && marks(&path).is_ok_and(|now| now[1] == old[1])
            && note.made.record(folder, &path).is_ok()
        {
            if note.opening {
                let _ = note.made.record(folder, &folder.join(LOG));
                if note.made.record(folder, &folder.join(INDEX)).is_ok() {
                    note.index = Held::read(folder, INDEX).ok();
                }
                note.opening = false;
            }
            // If the note can't be saved the copy stays.
            let _ = write_note(folder, &note);
        }
    }
}

/// Only the writer knows that this particular file came from an upgrade.
pub(crate) fn note_upgrade(folder: &Path, name: &str) -> io::Result<()> {
    if let Some(mut note) = note_in(folder) {
        note.upgrades.push(Held::read(folder, name)?);
        write_note(folder, &note)
    } else {
        crate::go_back::note_upgrade(folder, name)
    }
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
    let note = note_in(folder);
    // While the window is open SQLite has files of its own. Once the
    // database goes, anything still there must be counted.
    let database = note
        .as_ref()
        .is_some_and(|note| note.made.unchanged(folder, &folder.join(DATABASE)));
    let known = |name: &str| {
        [NOTE, "files", FOR_OTHERS].contains(&name)
            || OF_THE_MAC.contains(&name)
            || (database && [LOG, INDEX, JOURNAL].contains(&name))
            || note.as_ref().is_some_and(|note| {
                note.made.unchanged(folder, &folder.join(name))
                    || note.upgrades.iter().any(|made| made.matches(folder, name))
            })
    };
    let all = fs::read_dir(folder).into_iter().flatten().flatten();
    let beside = all
        .take(MANY)
        .filter(|entry| !entry.file_name().to_str().is_some_and(known))
        .count();
    beside + note.map_or(0, |note| attachments(folder, &note.made, false))
}

/// Takes away a copy that was made to look into, once nobody has it open any more:
/// everything that Nonlinear put there, and then the folder if nothing else is in it. If
/// something else is, it stays with the folder, and this says where that is and how many files
/// the owner has in `copies` there. The folder is the owner's from then on.
///
/// Any other folder is refused, and nothing in it is touched.
pub fn close_backup(folder: &Path) -> Result<Option<Stayed>, CoreError> {
    let Some(note) = note_in(folder) else {
        return Err(CoreError::Invalid(about_path(
            "The folder below isn't a copy that Nonlinear made to look into a backup, so nothing \
             in it was taken away.",
            folder,
        )));
    };
    // Closing the last mapping of SQLite’s index can change its status time
    // even after a hard stop. Check the same file, time, length and contents.
    let index = folder.join(INDEX);
    if let Some(old) = note.made.files.get(Path::new(INDEX))
        && marks(&index).is_ok_and(|now| now[1..5] == old[1..5])
        && note
            .index
            .as_ref()
            .is_some_and(|held| held.matches(folder, INDEX))
    {
        take_file(&index);
    }
    // The note goes last. Until then a start that finds the folder goes on with it.
    take_what_nonlinear_put(folder, &note.made, &note.upgrades);
    let _ = fs::remove_dir(folder.join(FOR_OTHERS));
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

/// The note goes last, after both the database and the attachments.
pub(crate) fn take_what_nonlinear_put(folder: &Path, made: &Made, upgrades: &[Held]) {
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let name = entry.file_name();
        if made.unchanged(folder, &entry.path())
            || name
                .to_str()
                .is_some_and(|name| upgrades.iter().any(|held| held.matches(folder, name)))
        {
            take_file(&entry.path());
        }
    }
    take_kept_files(folder, made);
}

/// Never follow a link or clear out an unknown temporary file.
pub(crate) fn take_kept_files(folder: &Path, made: &Made) {
    attachments(folder, made, true);
}

/// Count what would stay by the same rule before and after closing.
fn attachments(folder: &Path, made: &Made, take: bool) -> usize {
    let files = folder.join("files");
    if !is_real_folder(&files) {
        return usize::from(fs::symlink_metadata(files).is_ok());
    }
    let mut others = 0;
    for entry in fs::read_dir(&files).into_iter().flatten().flatten() {
        let part = entry.path();
        let name = entry.file_name();
        if !is_real_folder(&part)
            || (name != "tmp"
                && !name
                    .to_str()
                    .is_some_and(|n| n.len() == 2 && n.bytes().all(|b| b.is_ascii_hexdigit())))
        {
            others += 1;
            continue;
        }
        for file in fs::read_dir(&part).into_iter().flatten().flatten() {
            if !made.unchanged(folder, &file.path()) {
                others += 1;
            } else if take {
                take_file(&file.path());
            }
        }
        if take {
            let _ = fs::remove_dir(part);
        }
    }
    if take {
        let _ = fs::remove_dir(files);
    }
    others
}

/// Takes one plain file away. A link, a folder or anything else with that name stays, and
/// so does what can't be removed: nothing can be done about that but to leave it.
pub(crate) fn take_file(path: &Path) {
    if is_plain_file(path) {
        let _ = fs::remove_file(path);
    }
}
