//! Whether there is enough free space to write the whole database anew.
//!
//! SQLite builds the new one among its temporary files first, and then all of it goes into the
//! log. Each is about as large as the database (sqlite.org: lang_vacuum.html). On most Macs
//! both are on one disk. If that runs full on the way, everything stays as it was, but other
//! programs find no space meanwhile, so it isn't begun then.

use std::env;
use std::fs;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};

use rusqlite::Connection;
use rustix::fs::{Access, access, statfs};

use crate::{CoreError, Store};

/// A disk without the space that it needs.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct NoRoom {
    /// How much has to be free there in all, and how much is.
    needed: u64,
    free: u64,
    /// Which disk that is, for a sentence.
    disk: &'static str,
}

const OF_THE_DATA: &str = "the disk with Nonlinear's data folder";
const OF_TEMPORARY_FILES: &str = "the disk where this Mac keeps its temporary files";

impl NoRoom {
    /// What the owner does about it. It says how much has to be free in all. What is missing
    /// changes from minute to minute, and the Mac shows how much is free.
    pub(crate) fn advice(&self) -> String {
        format!(
            "Free up space on {}, until about {} there is free.",
            self.disk,
            about(self.needed)
        )
    }

    /// For the log, which also has how much is free.
    pub(crate) fn refusal(&self) -> CoreError {
        CoreError::Internal(format!(
            "To write its database anew, Nonlinear needs about {} of free space on {}, and there \
             is only {}. So it didn't begin.",
            about(self.needed),
            self.disk,
            nonlinear_wire::size_down(self.free)
        ))
    }
}

impl Store {
    /// The chosen messages pass through an unnamed file, then into the database,
    /// the search index and the journal. Check the data disk before copying.
    pub fn room_for_conversations(&self, bytes: u64) -> Result<(), CoreError> {
        let needed = bytes
            .saturating_mul(4)
            .saturating_add(self.limits().keep_free);
        if free_space(self.dir()).is_some_and(|free| free < needed) {
            return Err(CoreError::Invalid(format!(
                "There isn’t enough space for these conversations. Free up about {} on the data disk or choose fewer conversations.",
                about(needed)
            )));
        }
        Ok(())
    }

    /// The disk that hasn't the space to write the database anew. Nothing if there is enough,
    /// and also if nobody can say, because then trying it does no harm.
    pub(crate) fn lacks_room(&self) -> Result<Option<NoRoom>, CoreError> {
        let size = self.read(size_of)?;
        let disk = |folder: &Path| Some(fs::metadata(folder).ok()?.dev());
        let data = (self.dir(), OF_THE_DATA);
        let temporary = temporary_folder().unwrap_or_else(|| self.dir().into());
        let places = if disk(self.dir()) == disk(&temporary) {
            vec![data]
        } else {
            vec![data, (&*temporary, OF_TEMPORARY_FILES)]
        };
        let needed = needed_on_each(size, places.len());
        let keep_free = self.limits().keep_free;
        Ok(places.into_iter().find_map(|(folder, disk)| {
            let (needed, free) = (needed.saturating_add(keep_free), free_space(folder)?);
            (free < needed).then_some(NoRoom { needed, free, disk })
        }))
    }
}

/// The copy before an upgrade and the new pages in the log both go on the data disk.
/// If a failed upgrade left the copy there, asking for its room again does no harm.
/// A step can need more, or another program can fill the disk in the meantime. SQLite
/// then takes back the whole upgrade.
pub(crate) fn short_for_upgrade(
    conn: &Connection,
    folder: &Path,
    keep_free: u64,
) -> Result<Option<String>, CoreError> {
    let needed = needed_on_each(size_of(conn)?, 1).saturating_add(keep_free);
    Ok(free_space(folder)
        .filter(|free| *free < needed)
        .map(|_| about(needed)))
}

/// How much of a database of this size goes to each of one or two disks.
fn needed_on_each(size: u64, disks: usize) -> u64 {
    // Measured: with two times its size it can fail, with two and a half it never did.
    let each = size.saturating_add(size / 4);
    match disks {
        1 => each.saturating_mul(2),
        _ => each,
    }
}

/// How large the database is with all that is still in the log.
fn size_of(conn: &Connection) -> Result<u64, CoreError> {
    let ask = |what: &str| conn.query_row(&format!("PRAGMA {what}"), [], |r| r.get::<_, i64>(0));
    let size = ask("page_count")?.saturating_mul(ask("page_size")?);
    Ok(u64::try_from(size).unwrap_or(0))
}

/// How much whoever isn't the administrator can still write there.
fn free_space(folder: &Path) -> Option<u64> {
    // The other call of this kind counts in 32 bits on a Mac, which is too little for a large
    // disk.
    let disk = statfs(folder).ok()?;
    free_bytes(disk.f_bsize, disk.f_bavail)
}

/// Free bytes from the disk's block size and free blocks. The types differ between macOS
/// and Linux.
fn free_bytes(block: impl TryInto<u64>, available: impl TryInto<u64>) -> Option<u64> {
    Some(
        block
            .try_into()
            .ok()?
            .saturating_mul(available.try_into().ok()?),
    )
}

/// Where SQLite puts its temporary files: the first of these that it can write to (sqlite3.c:
/// unixTempFileDir).
fn temporary_folder() -> Option<PathBuf> {
    let chosen = ["SQLITE_TMPDIR", "TMPDIR"]
        .into_iter()
        .filter_map(env::var_os);
    let usual = ["/var/tmp", "/usr/tmp", "/tmp", "."].map(Into::into);
    let mut all = chosen.chain(usual).map(PathBuf::from);
    all.find(|dir| dir.is_dir() && access(dir, Access::WRITE_OK | Access::EXEC_OK).is_ok())
}

const MEGABYTE: u64 = 1_000_000;

/// Rounded up to one digit and zeros, as the Mac counts. So it stays the same while the
/// database grows a little.
fn about(bytes: u64) -> String {
    let megabytes = bytes.div_ceil(MEGABYTE).max(1);
    let digit = 10u64.pow(megabytes.ilog10());
    nonlinear_wire::size(
        megabytes
            .div_ceil(digit)
            .saturating_mul(digit)
            .saturating_mul(MEGABYTE),
    )
}

#[cfg(test)]
#[path = "room_tests.rs"]
mod room_tests;
