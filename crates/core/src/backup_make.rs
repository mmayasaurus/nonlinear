//! Making one snapshot in a backup folder, and checking a copy of the database.

use std::collections::BTreeSet;
use std::fmt::Write as _;
use std::fs::{self, DirBuilder, File};
use std::io::{self, Read};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};

use rand::TryRng;
use rand::rngs::SysRng;
use rusqlite::{Connection, OpenFlags, OptionalExtension};

use crate::backup_files::copy_files;
use crate::backup_keep::{PARTIAL, name_of, take_away_partial, take_away_unfinished};
use crate::disk::wait_for_the_disk;
use crate::files::{PutBackWhy, StoredFile, files_in_use, look, remove_unfinished, write_failed};
use crate::guarded;
use crate::store::{BeforePause, rename_in};
use crate::{CoreError, Ms, Snapshot};

pub(crate) const DATABASE: &str = "nonlinear.db";

/// A snapshot to make.
pub(crate) struct Order<'a> {
    /// The backup folder it goes in.
    pub top: &'a Path,
    /// Only the first copy looks at the live files.
    pub live: Option<&'a Path>,
    /// Whether the folder with the live files can be looked into. If not, all of them seem to
    /// be missing, and that says nothing about any one of them.
    pub is_usable: bool,
    pub now: Ms,
    /// The version its database has to have.
    pub version: i64,
    /// Brings the attachment with a hash into the backup folder's files. Says no
    /// if it can't be had.
    pub fetch: &'a dyn Fn(&str) -> Result<bool, CoreError>,
    /// Forget a download check as soon as damage is found, even if this backup stops.
    pub forget: &'a dyn Fn(&str),
    /// The hashes of those that were bad before.
    pub doubted: &'a BTreeSet<String>,
    /// When each of the 256 hash-prefix parts was last read whole for this folder.
    pub read_parts: &'a [Option<Ms>; 256],
    /// Whether this backup still has time budget left to read more periodic parts.
    pub within_budget: &'a dyn Fn() -> bool,
    /// Asked before writing, including right before the snapshot gets its name.
    pub may_count: &'a dyn Fn() -> Result<(), CoreError>,
}

/// A snapshot that counts.
pub(crate) struct Made {
    pub snapshot: Snapshot,
    pub version: i64,
    /// The hashes of the attachments that couldn't be copied.
    pub missing: BTreeSet<String>,
    /// Live files to look for once the backup counts.
    pub mend: BTreeSet<String>,
    /// Why live files couldn't be put back, if any failed.
    pub mend_why: Option<PutBackWhy>,
    /// Whether the folder with the live files could be looked into.
    pub is_usable: bool,
    /// Which of the 256 hash-prefix parts were read whole in this backup.
    pub read_parts: Vec<u8>,
    /// Which doubted hashes this backup checked.
    pub checked_doubted: BTreeSet<String>,
}

/// Makes a snapshot. `write` fills a new, empty file with the database, and
/// `written` is told before that copy is checked.
///
/// Everything happens in a folder with another name, and only the last step
/// makes it count. Only for while no other backup is running.
pub(crate) fn make(
    order: &Order,
    write: impl FnOnce(&Path) -> Result<(), CoreError>,
    written: &dyn Fn(&Path),
    may_clear: &dyn Fn() -> bool,
) -> Result<Made, CoreError> {
    let top = order.top;
    // What a crash left.
    let keep_going = || (order.may_count)().is_ok();
    (order.may_count)()?;
    take_away_unfinished(top, &keep_going);
    remove_unfinished(top, &keep_going);

    let at = order.now.div_euclid(1000).saturating_mul(1000);
    let (dir, partial) = free_place(top, at, order.may_count)?;
    // Never with the folders above it. If those are gone, a disk isn't
    // connected, and it must not turn into a folder on this one.
    (order.may_count)()?;
    DirBuilder::new()
        .mode(0o700)
        .create(&partial)
        .map_err(|error| write_failed(top, error))?;
    let mut mend = BTreeSet::new();
    let made = fill(order, &partial, write, written, &mut mend).and_then(|made| {
        (order.may_count)()?;
        rename_in(top, &partial, &dir).map_err(|error| write_failed(top, error))?;
        Ok(made)
    });
    if made.is_err() && may_clear() {
        // Losing the log rules out a backup, but the unfinished copy is still ours.
        let _ = take_away_partial(&partial, may_clear);
    }
    let (bytes, missing, read_parts) = made?;
    Ok(Made {
        snapshot: Snapshot { at, dir, bytes },
        version: order.version,
        missing,
        mend,
        mend_why: None,
        is_usable: order.is_usable,
        read_parts,
        checked_doubted: order.doubted.clone(),
    })
}

/// Everything but the name: the database, its check, and the attachments. Gives
/// back the database's size, the attachments that couldn't be copied, and the
/// hash-prefix parts read whole.
fn fill(
    order: &Order,
    partial: &Path,
    write: impl FnOnce(&Path) -> Result<(), CoreError>,
    written: &dyn Fn(&Path),
    mend: &mut BTreeSet<String>,
) -> Result<(u64, BTreeSet<String>, Vec<u8>), CoreError> {
    let failed = |error| write_failed(order.top, error);
    let db = partial.join(DATABASE);
    (order.may_count)()?;
    new_file(&db).map_err(failed)?;
    (order.may_count)()?;
    write(&db)?;
    written(partial);
    (order.may_count)()?;
    let copy = Checked::open(&db)
        .filter(|copy| copy.version == order.version)
        .ok_or_else(damaged)?;
    let (missing, read_parts) = copy_files(copy.files().map_err(|_| damaged())?, order, mend)?;
    File::open(partial)
        .and_then(|folder| wait_for_the_disk(&folder))
        .map_err(failed)?;
    Ok((
        fs::metadata(&db).map_err(failed)?.len(),
        missing,
        read_parts,
    ))
}

/// The first name for this time that nothing has, neither a snapshot nor one
/// that isn't finished, and the name to use until it is.
fn free_place(top: &Path, at: Ms, check: BeforePause<'_>) -> Result<(PathBuf, PathBuf), CoreError> {
    let mut number = 1;
    loop {
        check()?;
        let name = name_of(at, number)?;
        let dir = top.join(&name);
        let partial = top.join(format!("{name}{PARTIAL}"));
        if look(top, &dir)?.is_none() && look(top, &partial)?.is_none() {
            return Ok((dir, partial));
        }
        number += 1;
    }
}

fn damaged() -> CoreError {
    CoreError::Internal(
        "The new backup didn't pass its check, so it doesn't count, and no earlier one was taken \
         away for it. Check that the disk works and has free space, then back up again."
            .into(),
    )
}

/// Something for the end of a folder's name that nothing else will have.
pub(crate) fn random_ending() -> Result<String, CoreError> {
    let random = SysRng.try_next_u32().map_err(|error| {
        CoreError::Internal(format!(
            "The computer couldn't come up with a new name for a folder, so nothing was saved. \
             Try again. Details: {error}"
        ))
    })?;
    Ok(format!("{random:08x}"))
}

/// Makes a new, empty file for the owner alone.
pub(crate) fn new_file(path: &Path) -> io::Result<File> {
    File::options()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path)
}

/// Fills a new, empty file with what is in another, and waits until it is on the
/// disk. `dir` is the folder to name if that fails.
pub(crate) fn copy_file(
    from: &Path,
    to: &Path,
    dir: &Path,
    check: BeforePause<'_>,
) -> Result<(), CoreError> {
    let failed = |error| write_failed(dir, error);
    let mut to = File::options().write(true).open(to).map_err(failed)?;
    let mut from = File::open(from).map_err(failed)?;
    // A write can wait for the disk long after the store has let go.
    loop {
        check()?;
        if io::copy(&mut (&mut from).take(1024 * 1024), &mut to).map_err(failed)? == 0 {
            break;
        }
    }
    wait_for_the_disk(&to).map_err(failed)
}

/// A copy of the database that passed its check. Looking at it changes neither
/// the copy nor the folder it is in.
pub(crate) struct Checked {
    conn: Connection,
    pub version: i64,
}

impl Checked {
    /// Nothing if it can't be read, or anything about it is wrong.
    pub(crate) fn open(db: &Path) -> Option<Checked> {
        // With changes beside it that never made it in, what is in it may be
        // half of something, or older than it seems.
        for beside in ["nonlinear.db-journal", "nonlinear.db-wal"] {
            if fs::metadata(db.with_file_name(beside)).is_ok_and(|found| found.len() > 0) {
                return None;
            }
        }
        let conn = open_as_it_is(db).ok()?;
        if !is_sound(&conn).ok()? {
            return None;
        }
        let version = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .ok()?;
        Some(Checked { conn, version })
    }

    /// Whether it is built as this version of Nonlinear builds a database with its number.
    pub(crate) fn is_as_made(&self) -> Result<bool, CoreError> {
        let Ok(version) = usize::try_from(self.version) else {
            return Ok(false);
        };
        crate::shape::is_as_made(&self.conn, version, crate::store::MIGRATIONS)
    }

    /// Every version of every attachment, in the trash or not.
    pub(crate) fn files(&self) -> rusqlite::Result<Vec<StoredFile>> {
        files_in_use(&self.conn)
    }
}

/// One entry in the history, with all that it says.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Event {
    pub id: i64,
    at: i64,
    said: [Option<String>; 6],
    issue: Option<i64>,
}

const EVENT: &str = "SELECT id, at, actor, session_id, request_id, kind, before, after, issue_id
                     FROM events";

fn read_event(row: &rusqlite::Row) -> rusqlite::Result<Event> {
    Ok(Event {
        id: row.get(0)?,
        at: row.get(1)?,
        said: [
            row.get(2)?,
            row.get(3)?,
            row.get(4)?,
            row.get(5)?,
            row.get(6)?,
            row.get(7)?,
        ],
        issue: row.get(8)?,
    })
}

/// The entry in the history with this number, if there is one.
pub(crate) fn event(conn: &Connection, id: i64) -> rusqlite::Result<Option<Event>> {
    let found = conn.query_row(&format!("{EVENT} WHERE id = ?1"), [id], read_event);
    found.optional()
}

impl Checked {
    /// The last entry in the history of this copy, if it has any.
    pub(crate) fn last_event(&self) -> rusqlite::Result<Option<Event>> {
        let last = format!("{EVENT} ORDER BY id DESC LIMIT 1");
        self.conn.query_row(&last, [], read_event).optional()
    }
}

/// Whether SQLite finds everything in a database in order. It reads all of it.
///
/// Only for a connection that was opened for this. One that has been open for longer can say
/// that the index for searching isn't in order, though it is, when another has saved something
/// since.
pub(crate) fn is_sound(conn: &Connection) -> rusqlite::Result<bool> {
    let found: Vec<String> = conn
        .prepare("PRAGMA integrity_check")?
        .query_map([], |row| row.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(found == ["ok"])
}

/// Opens a database that nobody is changing. `immutable` keeps SQLite from
/// putting anything beside it, which it may otherwise do even to read.
pub(crate) fn open_as_it_is(db: &Path) -> rusqlite::Result<Connection> {
    let mut address = String::from("file:");
    for byte in db.as_os_str().as_bytes() {
        // Anything else could mean something in an address.
        if byte.is_ascii_alphanumeric() || b"/-_.".contains(byte) {
            address.push(char::from(*byte));
        } else {
            // Writing to a string can't fail.
            let _ = write!(address, "%{byte:02x}");
        }
    }
    address.push_str("?immutable=1");
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY
        | OpenFlags::SQLITE_OPEN_URI
        | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    guarded::open(address, flags)
}

#[cfg(test)]
#[path = "backup_make_tests.rs"]
mod backup_make_tests;
