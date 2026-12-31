//! Which attached files the copies of the database still need. Each copy is asked itself: the
//! backups in a backup folder, the copies from before a start and before an upgrade, and the
//! database that is open. No list beside them is believed.
//!
//! Whatever can't be placed or read is a doubt, and with one doubt nothing is known: such a
//! copy may need everything. Nothing here ever turns a failure into "it needs nothing".
//!
//! The same tables feed backups and this check, and the same drafts. See `files::file_tables`
//! and `prefs::files_in_drafts`.
//! A file_states list travels inside the database. Its hashes name files only
//! under states/, never attachments that the backup folder may let go.

use std::collections::{BTreeSet, HashMap};
use std::fmt;
use std::fs::{self, Metadata};
use std::io::{self, ErrorKind};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use rusqlite::{Connection, OpenFlags};

use crate::backup_keep::{OF_THE_MAC, PARTIAL, holds_only, take_away_copy};
use crate::backup_let_go::{ASIDE, BackupFolder, LetGoStep, Meddle};
use crate::backup_make::{DATABASE, open_as_it_is};
use crate::before_start::{COPIES, TEXT_NAME, is_unfinished, unfinished_folder};
use crate::brief::shown_safely;
use crate::files::{FileTable, file_tables};
use crate::guarded;
use crate::prefs::files_in_drafts;
use crate::remains::BEFORE_UPGRADE;
use crate::store::newest_version;
use crate::{CoreError, Store};

/// What is in a file, as SHA-256 says it.
pub(crate) type Hash = [u8; 32];

/// How the name of the log beside a database ends, and that of the other file that SQLite
/// may keep there.
const LOG: &str = "-wal";
const JOURNAL: &str = "-journal";

/// Which copy of the database something is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CopyOf {
    Backup,
    BeforeAStart,
    BeforeAnUpgrade,
    /// The database that is open.
    TheDatabase,
}

impl fmt::Display for CopyOf {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            CopyOf::Backup => "a backup",
            CopyOf::BeforeAStart => "a copy of the database from before a start",
            CopyOf::BeforeAnUpgrade => "a copy of the database from before an upgrade",
            CopyOf::TheDatabase => "the database",
        })
    }
}

/// Why nobody can say what is still needed, so that nothing goes. It names no folder and no
/// file, so it can stand in the server's log.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Doubt {
    /// It can't be read, it didn't pass its check, or it names a file in a way that isn't one.
    CantRead(CopyOf),
    /// It was saved by a newer version, which may name files in a way that this one doesn't
    /// know.
    Newer(CopyOf),
    /// It is on the disk only by its name, as in iCloud Drive. Reading it would fetch it.
    OnlyByName(CopyOf),
    /// A backup is being written there, or one was left unfinished.
    BeingMade,
    /// Something is among the backups, or among the copies, that Nonlinear didn't put there.
    NotABackup,
    /// A folder couldn't be looked into.
    CantLook,
    /// The data folder or the backup folder isn't the one that it was.
    Moved,
}

impl fmt::Display for Doubt {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Doubt::CantRead(copy) => write!(f, "{copy} can't be read"),
            Doubt::Newer(copy) => write!(f, "{copy} is from a newer version of Nonlinear"),
            Doubt::OnlyByName(copy) => write!(
                f,
                "{copy} is there only by name, and what is in it is somewhere else"
            ),
            Doubt::BeingMade => {
                f.write_str("a backup is being made there, or one was left unfinished")
            }
            Doubt::NotABackup => f.write_str(
                "there is something in the backup folder that Nonlinear didn't put there",
            ),
            Doubt::CantLook => f.write_str("a folder couldn't be looked into"),
            Doubt::Moved => f.write_str("a folder isn't the one that it was"),
        }
    }
}

/// Where something is that stands in the way.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Among {
    /// In the backup folder that is looked at.
    Backups,
    /// Among the copies from before a start.
    Copies,
    /// In the data folder itself.
    Data,
}

/// A doubt, with what the owner needs to do something about it: the name of the thing, as
/// it is called in its folder, and where that is. Never a path. The name can be the owner's
/// own words, so it is for the owner and not for the log.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct InTheWay {
    pub doubt: Doubt,
    pub name: Option<String>,
    pub among: Among,
}

impl From<Doubt> for InTheWay {
    fn from(doubt: Doubt) -> InTheWay {
        InTheWay {
            doubt,
            name: None,
            among: Among::Backups,
        }
    }
}

impl InTheWay {
    pub(crate) fn named(doubt: Doubt, name: &std::ffi::OsStr, among: Among) -> InTheWay {
        let name = Some(shown_safely(&name.to_string_lossy()));
        InTheWay { doubt, name, among }
    }

    /// Why files may stay longer than the trash says, and what to do about it. It goes after
    /// "Files may stay longer:".
    pub(crate) fn for_the_owner(&self, folder: BackupFolder) -> String {
        const TRIES_AGAIN: &str = "Nonlinear tries again with the next backup.";
        const TAKE_OUT: &str = "Take it out if you don't need it, and they go.";
        let place = match (self.among, folder) {
            (Among::Backups, BackupFolder::First) => "the backup folder",
            (Among::Backups, BackupFolder::Second) => "the second backup folder",
            (Among::Copies, _) => "the folder before-start of the data folder",
            (Among::Data, _) => "the data folder",
        };
        let Some(name) = &self.name else {
            return match self.doubt {
                Doubt::Moved => "a folder isn't the one that it was when Nonlinear started. \
                                 Start Nonlinear again, and they go."
                    .into(),
                Doubt::CantRead(CopyOf::TheDatabase) => {
                    format!("the database couldn't be read for it. {TRIES_AGAIN}")
                }
                _ => format!("{}. {TRIES_AGAIN}", self.doubt),
            };
        };
        match self.doubt {
            Doubt::NotABackup => format!(
                "there is something in {place} that Nonlinear didn't put there: {name}. Take it \
                 out, and they go."
            ),
            Doubt::BeingMade => format!(
                "a backup in {place} was left unfinished, or is being made: {name}. If no backup \
                 is running, take it out, and they go."
            ),
            Doubt::CantLook | Doubt::Moved => format!(
                "Nonlinear can't look into something in {place}: {name}. Check that you're \
                 allowed to open it, or take it out, and they go."
            ),
            Doubt::CantRead(CopyOf::Backup) => format!(
                "a backup in {place} can't be read: {name}. {TAKE_OUT} Else they stay until that \
                 backup goes by itself."
            ),
            Doubt::CantRead(CopyOf::BeforeAStart) => format!(
                "a copy of the database from before a start can't be read: the folder {name} in \
                 {place}. {TAKE_OUT}"
            ),
            Doubt::CantRead(copy) => format!("{copy} can't be read: {name} in {place}. {TAKE_OUT}"),
            Doubt::Newer(copy) => format!(
                "{copy} is from a newer version of Nonlinear: {name} in {place}. Update \
                 Nonlinear, and they go."
            ),
            Doubt::OnlyByName(_) => format!(
                "{name} in {place} is on this Mac only by its name, and what is in it is \
                 somewhere else, as in iCloud Drive. Let the Mac download it, and they go."
            ),
        }
    }
}

/// What tells a file from every other, and from itself after a change.
pub(crate) type Identity = (u64, u64, u64, i64, i64, i64, i64);

pub(crate) fn identity(found: &Metadata) -> Identity {
    (
        found.dev(),
        found.ino(),
        found.size(),
        found.mtime(),
        found.mtime_nsec(),
        found.ctime(),
        found.ctime_nsec(),
    )
}

/// What each copy of the database was found to need when it was last read, for as long as
/// this program runs. There can be more than a hundred of them, so one that is still the
/// same file, unchanged, isn't read again. Nothing of this is ever on the disk.
#[derive(Default)]
pub(crate) struct Known(Mutex<HashMap<PathBuf, Read>>, LeftAlone);

/// The files in the backup folders that were read to their end and aren't what their names
/// say, for as long as this program runs. Such a file is left where it is, for good. One
/// that is still the same file, unchanged, isn't read again at every look.
#[derive(Default)]
struct LeftAlone(Mutex<HashMap<PathBuf, Identity>>);

struct Read {
    files: Vec<Identity>,
    needs: Arc<[Hash]>,
}

impl Known {
    fn of(&self, db: &Path, files: &[Identity]) -> Option<Arc<[Hash]>> {
        let known = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let read = known.get(db).filter(|read| read.files == files)?;
        Some(Arc::clone(&read.needs))
    }

    /// Whether the file at a path was read before and left alone, and is still the same.
    pub(crate) fn was_left_alone(&self, path: &Path) -> bool {
        let Ok(found) = fs::symlink_metadata(path) else {
            return false;
        };
        let left = self.1.0.lock().unwrap_or_else(PoisonError::into_inner);
        left.get(path) == Some(&identity(&found))
    }

    /// Notes that a file was read and isn't what its name says, as it was found before it
    /// was read.
    pub(crate) fn leave_alone(&self, path: &Path, found: &Metadata) {
        let mut left = self.1.0.lock().unwrap_or_else(PoisonError::into_inner);
        left.insert(path.to_owned(), identity(found));
    }

    fn note(&self, db: &Path, files: Vec<Identity>, needs: &Arc<[Hash]>) {
        let needs = Arc::clone(needs);
        let mut known = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        known.insert(db.to_owned(), Read { files, needs });
    }
}

/// The hash that a name stands for, if it is written the one way: 64 digits and small letters
/// from a to f.
pub(crate) fn hash_named(name: &str) -> Option<Hash> {
    let digit = |c: u8| match c {
        b'0'..=b'9' => Some(c - b'0'),
        b'a'..=b'f' => Some(c - b'a' + 10),
        _ => None,
    };
    let (pairs, rest) = name.as_bytes().as_chunks::<2>();
    if pairs.len() != 32 || !rest.is_empty() {
        return None;
    }
    let mut hash = [0; 32];
    for (byte, [high, low]) in hash.iter_mut().zip(pairs) {
        *byte = digit(*high)? * 16 + digit(*low)?;
    }
    Some(hash)
}

/// The hashes among these names of files. Nothing if one of them isn't written as a hash is.
///
/// What was removed for good has no hash any more. All the rest counts, in the trash or not.
fn hashes(names: impl IntoIterator<Item = String>) -> Option<Vec<Hash>> {
    let mut found = BTreeSet::new();
    for name in names {
        if !name.is_empty() {
            found.insert(hash_named(&name)?);
        }
    }
    Some(found.into_iter().collect())
}

fn from_table(source: FileTable) -> String {
    let (table, _) = source.names();
    format!("SELECT sha FROM {table} NOT INDEXED ORDER BY +sha")
}

fn from_index(source: FileTable) -> String {
    let (table, index) = source.names();
    format!("SELECT sha FROM {table} INDEXED BY {index} ORDER BY sha")
}

fn names(conn: &Connection, sql: &str) -> rusqlite::Result<Vec<String>> {
    let mut all = conn.prepare(sql)?;
    all.query_map([], |row| row.get(0))?.collect()
}

/// Every file that the database which is open names. Nothing if one of them isn't named as a
/// file is. This one is believed as it is: every save goes through it. It is asked at every
/// backup, so by the index, which has the names in order: the table would have to be read
/// whole and sorted each time.
fn named_in(conn: &Connection) -> rusqlite::Result<Option<Vec<Hash>>> {
    let version = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    read_names(conn, version, false)
}

/// Every file that a copy of this version names, or nothing if nobody can say.
///
/// A copy isn't checked whole here. That reads all of it, and there can be more than a
/// hundred copies of a large database, after every start. Instead the two places that have
/// the names are read apart and compared: the table, and its index. A copy in which a name
/// is another one in either place, or that can't be read to the end of either, is a doubt.
///
/// What this doesn't see is a copy that is damaged somewhere else. That is not asked here.
/// Whether a backup is whole is checked when it is made (`backup_make::Checked`, for each
/// of the two folders) and when it is put back (`restore.rs`, the backup and the new copy).
/// A copy from before a start is checked before it is kept if it has a log, and a copy from
/// before an upgrade never: nobody puts those back but by hand.
///
/// What a draft says stands in one place only. If a hash in there is another one by now, that
/// draft names no file any more, and nobody could file it with this copy either.
fn named_by(conn: &Connection, version: i64) -> rusqlite::Result<Option<Vec<Hash>>> {
    read_names(conn, version, true)
}

fn read_names(conn: &Connection, version: i64, check: bool) -> rusqlite::Result<Option<Vec<Hash>>> {
    // A new version must say where it keeps files before anything can go.
    // Versions 3 and 4 add Markdown and page links. Neither stores attached files.
    if !matches!(version, 1..=4) {
        return Ok(None);
    }
    let mut all = Vec::new();
    for &source in file_tables(conn, version)? {
        let indexed = names(conn, &from_index(source))?;
        if check && indexed != names(conn, &from_table(source))? {
            return Ok(None);
        }
        // Only emptied attachment versions keep a row with no hash.
        if source == FileTable::Chats && indexed.iter().any(String::is_empty) {
            return Ok(None);
        }
        all.extend(indexed);
    }
    let drafts = files_in_drafts(conn, "prefs")?;
    if check && drafts != files_in_drafts(conn, "prefs NOT INDEXED")? {
        return Ok(None);
    }
    all.extend(drafts.into_keys());
    Ok(hashes(all))
}

/// What a connection to a copy says that the copy needs.
fn asked(conn: &Connection, copy: CopyOf) -> Result<Vec<Hash>, Doubt> {
    let cant = |_| Doubt::CantRead(copy);
    let version: i64 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(cant)?;
    if version > newest_version() {
        return Err(Doubt::Newer(copy));
    }
    // One that Nonlinear didn't make has no version.
    if version < 1 {
        return Err(Doubt::CantRead(copy));
    }
    let named = named_by(conn, version).map_err(cant)?;
    named.ok_or(Doubt::CantRead(copy))
}

/// Reads what the copies need.
pub(crate) struct Reader<'a> {
    pub known: &'a Known,
    pub meddle: &'a Meddle<'a>,
    /// The backup folder that this is read for.
    pub folder: BackupFolder,
    pub store: &'a Store,
}

impl Reader<'_> {
    /// What is at a path, if it is a plain file with something in it. No link is followed.
    fn plain(&self, path: &Path, copy: CopyOf) -> Result<Option<Metadata>, Doubt> {
        if !(self.meddle.keep_going)() {
            return Err(Doubt::Moved);
        }
        let found = match fs::symlink_metadata(path) {
            Ok(found) => found,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err(Doubt::CantRead(copy)),
        };
        if !found.is_file() {
            return Err(Doubt::CantRead(copy));
        }
        if self.meddle.is_only_by_name(path, &found) {
            return Err(Doubt::OnlyByName(copy));
        }
        Ok(Some(found))
    }

    /// What the database at this path needs. It is never opened in a way that could change
    /// it or put a file beside it.
    pub(crate) fn needs(&self, db: &Path, copy: CopyOf) -> Result<Arc<[Hash]>, Doubt> {
        let beside = |ending: &str| {
            let mut name = db.as_os_str().to_owned();
            name.push(ending);
            PathBuf::from(name)
        };
        let Some(found) = self.plain(db, copy)? else {
            return Err(Doubt::CantRead(copy));
        };
        // With changes beside it that never made it in, what is in it may be half of
        // something.
        if self
            .plain(&beside(JOURNAL), copy)?
            .is_some_and(|journal| journal.len() > 0)
        {
            return Err(Doubt::CantRead(copy));
        }
        let log = self.plain(&beside(LOG), copy)?;
        let log = log.filter(|log| log.len() > 0);
        let mut files = vec![identity(&found)];
        files.extend(log.as_ref().map(identity));
        if let Some(needs) = self.known.of(db, &files) {
            return Ok(needs);
        }
        let needs = match log {
            None => {
                if !(self.meddle.keep_going)() {
                    return Err(Doubt::Moved);
                }
                let conn = open_as_it_is(db).map_err(|_| Doubt::CantRead(copy))?;
                asked(&conn, copy)?
            }
            // Only such a copy has a log, with the newest work in it.
            Some(_) if copy == CopyOf::BeforeAStart => Self::through_a_copy(
                &self.store.dir().join(COPIES),
                db,
                &beside(LOG),
                &|| {
                    #[cfg(test)]
                    (self.meddle.before)(self.folder, LetGoStep::Copying);
                    (self.meddle.keep_going)()
                },
                |conn| asked(conn, copy),
            )?,
            Some(_) => return Err(Doubt::CantRead(copy)),
        };
        (self.meddle.before)(self.folder, LetGoStep::CopyRead);
        // If somebody changed it meanwhile, what was read is of neither.
        let mut after = vec![self.plain(db, copy)?];
        if files.len() > 1 {
            after.push(self.plain(&beside(LOG), copy)?);
        }
        let after: Option<Vec<Identity>> = after
            .iter()
            .map(|found| found.as_ref().map(identity))
            .collect();
        if after.as_ref() != Some(&files) {
            return Err(Doubt::CantRead(copy));
        }
        let needs: Arc<[Hash]> = needs.into();
        self.known.note(db, files, &needs);
        Ok(needs)
    }

    /// Reads a database with its log. SQLite can only do that where it may write, and it
    /// uses the log up. So both are copied into a new folder beside the copies, read there,
    /// and that folder goes again. The copy itself is only ever read as a file. On the Mac's
    /// own kind of disk such a copy shares what is in it with the first one until it is
    /// changed, so it takes no time and no room.
    pub(crate) fn through_a_copy<T>(
        copies: &Path,
        db: &Path,
        log: &Path,
        keep_going: &dyn Fn() -> bool,
        ask: impl FnOnce(&Connection) -> Result<T, Doubt>,
    ) -> Result<T, Doubt> {
        let copy = CopyOf::BeforeAStart;
        let cant = |_: io::Error| Doubt::CantRead(copy);
        let check = || keep_going().then_some(()).ok_or(Doubt::Moved);
        check()?;
        let scratch = unfinished_folder(copies).map_err(cant)?;
        let read = || {
            let new = scratch.join(DATABASE);
            for (from, to) in [(db, new.clone()), (log, scratch.join("nonlinear.db-wal"))] {
                check()?;
                fs::copy(from, to).map_err(cant)?;
            }
            let flags = OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX;
            check()?;
            let conn = guarded::open(&new, flags);
            ask(&conn.map_err(|_| Doubt::CantRead(copy))?)
        };
        let needs = read();
        // By the names of what was put there. If something else is in it by now, it stays, and
        // the next start tries again.
        let _ = take_away_copy(&scratch, keep_going);
        needs
    }
}

/// The database of every backup in a backup folder. Everything in the folder has to be
/// something that is known: one thing that isn't is a doubt, because it may be a backup that
/// somebody kept under another name, or one that is on its way there.
fn backups_in(
    folder: BackupFolder,
    top: &Path,
    meddle: &Meddle,
) -> Result<Option<Vec<PathBuf>>, InTheWay> {
    if !(meddle.keep_going)() {
        return Ok(None);
    }
    let mut found = Vec::new();
    for entry in fs::read_dir(top).map_err(|_| Doubt::CantLook)? {
        if !(meddle.keep_going)() {
            return Ok(None);
        }
        let entry = entry.map_err(|_| Doubt::CantLook)?;
        let name = entry.file_name();
        let path = entry.path();
        let is = |doubt| InTheWay::named(doubt, &name, Among::Backups);
        // Says what the entry itself is, so a link is never taken for what it leads to.
        let kind = entry.file_type().map_err(|_| is(Doubt::CantLook))?;
        // The second folder has the steps for beginning again beside its backups.
        if kind.is_file()
            && ((folder == BackupFolder::Second && name == TEXT_NAME)
                || is_the_macs(&name.to_string_lossy()))
        {
            continue;
        }
        if !kind.is_dir() {
            return Err(is(Doubt::NotABackup));
        }
        if name == "files" || name == ASIDE {
            continue;
        }
        if name.to_string_lossy().ends_with(PARTIAL) {
            return Err(is(Doubt::BeingMade));
        }
        let folder = fs::symlink_metadata(&path).map_err(|_| is(Doubt::CantLook))?;
        if meddle.is_only_by_name(&path, &folder) {
            return Err(is(Doubt::OnlyByName(CopyOf::Backup)));
        }
        let holds = |names: &[&str]| {
            holds_only(&path, names, meddle.keep_going).map_err(|_| is(Doubt::CantLook))
        };
        // What a crash left of a backup that was let go.
        if holds(&[])? {
            continue;
        }
        if !holds(&[DATABASE])? {
            if !(meddle.keep_going)() {
                return Ok(None);
            }
            return Err(is(Doubt::NotABackup));
        }
        found.push(path.join(DATABASE));
    }
    Ok(Some(found))
}

/// What the Mac itself puts beside files: how a folder is shown, and on some disks a file
/// for what they can't keep in the file that it belongs to.
fn is_the_macs(name: &str) -> bool {
    OF_THE_MAC.contains(&name) || name.starts_with("._")
}

/// The database of every copy from before a start in a data folder. One that is being taken
/// away has no database any more.
fn before_a_start(dir: &Path) -> Result<Vec<PathBuf>, InTheWay> {
    let copies = dir.join(COPIES);
    let entries = match fs::read_dir(&copies) {
        Ok(entries) => entries,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(_) => return Err(Doubt::CantLook.into()),
    };
    if !fs::symlink_metadata(&copies).is_ok_and(|found| found.is_dir()) {
        let name = std::ffi::OsStr::new(COPIES);
        return Err(InTheWay::named(Doubt::NotABackup, name, Among::Data));
    }
    let mut found = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|_| Doubt::CantLook)?;
        let kind = entry.file_type().map_err(|_| Doubt::CantLook)?;
        // The text for people, and what is noted for the owner.
        if kind.is_file() {
            continue;
        }
        if !kind.is_dir() {
            let name = entry.file_name();
            return Err(InTheWay::named(Doubt::NotABackup, &name, Among::Copies));
        }
        // What a start or a look left unfinished there, or is just writing: `through_a_copy`
        // makes such a folder, and another look can meet it half made. It is never a copy,
        // and the next start clears it.
        if entry.file_name().to_str().is_some_and(is_unfinished) {
            continue;
        }
        let db = entry.path().join(DATABASE);
        match fs::symlink_metadata(&db) {
            Ok(_) => found.push(db),
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(_) => return Err(Doubt::CantLook.into()),
        }
    }
    Ok(found)
}

/// Every copy from before an upgrade in a data folder, also one that the owner made of one.
fn before_an_upgrade(dir: &Path) -> Result<Vec<PathBuf>, Doubt> {
    let mut found = Vec::new();
    for entry in fs::read_dir(dir).map_err(|_| Doubt::CantLook)? {
        let entry = entry.map_err(|_| Doubt::CantLook)?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let rest = name.strip_prefix(BEFORE_UPGRADE);
        if rest.is_some_and(|rest| rest.starts_with('-') && rest.ends_with(".db")) {
            found.push(entry.path());
        }
    }
    Ok(found)
}

impl Store {
    /// Every file that some copy of the database needs from a backup folder: the backups in
    /// that folder, and whatever else there is of the database in the data folder. A doubt
    /// about one of them is a doubt about all.
    pub(crate) fn needed_in(
        &self,
        folder: BackupFolder,
        top: &Path,
        known: &Known,
        meddle: &Meddle,
    ) -> Result<Option<BTreeSet<Hash>>, InTheWay> {
        let dir = self.dir();
        let more = || (meddle.keep_going)() && self.may_go_on();
        let meddle = &Meddle {
            keep_going: &more,
            ..*meddle
        };
        let reader = Reader {
            known,
            meddle,
            folder,
            store: self,
        };
        let mut needed = BTreeSet::new();
        let mut there = BTreeSet::new();
        let Some(backups) = backups_in(folder, top, meddle)? else {
            return Ok(None);
        };
        if !more() {
            return Ok(None);
        }
        let kinds = [
            (backups, CopyOf::Backup),
            (before_a_start(dir)?, CopyOf::BeforeAStart),
            (before_an_upgrade(dir)?, CopyOf::BeforeAnUpgrade),
        ];
        for (copies, copy) in kinds {
            for db in copies {
                if !more() {
                    return Ok(None);
                }
                let needs = reader.needs(&db, copy);
                // Losing the data folder tells us nothing about this copy.
                if matches!(needs, Err(Doubt::Moved)) || (needs.is_err() && !more()) {
                    return Ok(None);
                }
                let needs = needs.map_err(|doubt| {
                    // A backup and a copy from before a start are called as their folders.
                    let (name, among) = match copy {
                        CopyOf::BeforeAnUpgrade => (db.file_name(), Among::Data),
                        CopyOf::BeforeAStart => (parent_name(&db), Among::Copies),
                        _ => (parent_name(&db), Among::Backups),
                    };
                    let name = name.unwrap_or_default();
                    InTheWay::named(doubt, name, among)
                })?;
                needed.extend(needs.iter());
                there.insert(db);
            }
        }
        // Whoever keeps another copy of the database, such as a copy of a backup beside the
        // data folder that is looked into, adds it here for as long as it is there.
        if !more() {
            return Ok(None);
        }
        let current = self.named_now();
        if !more() {
            return Ok(None);
        }
        needed.extend(current?);
        known.keep_only_those_of(top, dir, &there);
        Ok(Some(needed))
    }

    /// What the database that is open names at this moment.
    fn named_now(&self) -> Result<Vec<Hash>, Doubt> {
        let doubt = Doubt::CantRead(CopyOf::TheDatabase);
        let named = self.read(|conn| Ok::<_, CoreError>(named_in(conn)?));
        named.map_err(|_| doubt)?.ok_or(doubt)
    }
}

fn parent_name(db: &Path) -> Option<&std::ffi::OsStr> {
    db.parent().and_then(Path::file_name)
}

impl Known {
    /// Forgets the copies in these two folders that aren't there any more. What is known of
    /// another backup folder stays.
    fn keep_only_those_of(&self, top: &Path, dir: &Path, there: &BTreeSet<PathBuf>) {
        let mut known = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let elsewhere = |db: &Path| {
            let in_data = db.starts_with(dir) && !db.starts_with(dir.join("backups"));
            !db.starts_with(top) && !in_data
        };
        known.retain(|db, _| there.contains(db) || elsewhere(db));
    }
}

#[cfg(test)]
#[path = "backup_needs_tests.rs"]
mod backup_needs_tests;
