//! What a start looks at before it opens the database, after a run that was cut off or
//! with a log that has something in it.

use std::fs::File;
use std::io::{self, ErrorKind, Read};
use std::path::Path;
use std::time::Duration;

use rusqlite::{Connection, ErrorCode, OpenFlags};

use crate::backup_make::{DATABASE, is_sound};
use crate::error::{about_path, damaged_before_start, disk_words, is_damaged};
use crate::home::{INDEX, JOURNAL, LOG, SERVER};
use crate::store::{BUSY_TIMEOUT, fold_in_by_itself, known_version};
use crate::{CoreError, CutOff, Home};

/// How long the beginning of SQLite's index is, and where in it the two numbers are
/// that are used here (sqlite.org: walformat.html, 2.1). That page also says 128 for the
/// second one, but in SQLite's own source it is 96.
const HEADER: usize = 136;
const IN_LOG: usize = 16;
const IN_DATABASE: usize = 96;

/// Looks at what the run before this one left, before the store has anything open.
/// Refuses the start if going on could lose some of the newest work, and leaves every
/// file as it was then. `newest` is the newest version that a database can have here.
pub(crate) fn look(home: &Home, newest: usize) -> Result<CutOff, CoreError> {
    let database = home.database()?;
    let left = Left::by_the_last_run(home)?;
    if !left.has_a_database {
        return Ok(CutOff::No);
    }
    if left.log.is_some_and(|size| size > 0) {
        look_through(&beside_others(&database)?, home, newest)?;
        return Ok(CutOff::No);
    }

    // From here on the log is gone or empty. First comes what the index says, because
    // whoever opens the database may begin that anew. The next start couldn't see any
    // more then that something is missing.
    if left.lacks_some() {
        return Err(log_is_missing(home, left.log.is_some()));
    }
    // A database with a journal has no log yet. SQLite takes back what is in there, as
    // when a first start was cut off.
    let was_cut_off = left.was_cut_off && !left.has_a_journal;
    let must_be_alone = left.somebody_may_go_by_the_old_log();
    if !must_be_alone && !was_cut_off {
        return Ok(CutOff::No);
    }
    let conn = match alone(&database, left.log.is_some(), must_be_alone)? {
        Some(conn) => conn,
        None if must_be_alone => return Err(somebody_has_it_open(home)),
        None => beside_others(&database)?,
    };
    if !was_cut_off {
        return Ok(CutOff::No);
    }
    look_through(&conn, home, newest)?;
    Ok(CutOff::LogGone)
}

/// Refuses a newer version's database, and one in which SQLite finds anything that isn't
/// in order. This reads all of it.
fn look_through(conn: &Connection, home: &Home, newest: usize) -> Result<(), CoreError> {
    let sound = known_version(conn, home, newest).and_then(|_| Ok(is_sound(conn)?));
    match sound {
        Ok(true) => Ok(()),
        Ok(false) => Err(damaged_before_start(&home.dir)),
        // SQLite can also give up before it comes to a finding.
        Err(error) if is_damaged(&error) => Err(damaged_before_start(&home.dir)),
        Err(error) => Err(error),
    }
}

/// A connection for looking, which puts nothing from the log into the database.
fn beside_others(database: &Path) -> Result<Connection, CoreError> {
    let conn = open(database)?;
    conn.busy_timeout(BUSY_TIMEOUT)?;
    fold_in_by_itself(&conn, false)?;
    Ok(conn)
}

/// Not only to read: SQLite may have to begin its index anew, and take back what is in a
/// journal.
fn open(database: &Path) -> rusqlite::Result<Connection> {
    let flags = OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    Connection::open_with_flags(database, flags)
}

/// The files of a data folder as they are found.
struct Left {
    has_a_database: bool,
    log: Option<u64>,
    has_an_index: bool,
    counted: Option<Counted>,
    has_a_journal: bool,
    was_cut_off: bool,
}

impl Left {
    fn by_the_last_run(home: &Home) -> Result<Left, CoreError> {
        let holds = |name: &str| Ok::<_, CoreError>(home.size(name)?.is_some_and(|size| size > 0));
        Ok(Left {
            has_a_database: holds(DATABASE)?,
            // Before the index. Another program that closes the database takes the index
            // away first, and then the log. The other way round this could see an index
            // that still counts something, and then no log any more.
            log: home.size(LOG)?,
            has_an_index: home.size(INDEX)?.is_some(),
            counted: counted(&home.dir.join(INDEX))
                .map_err(|error| CoreError::Invalid(disk_words(&home.dir, &error)))?,
            has_a_journal: holds(JOURNAL)?,
            was_cut_off: home.size(SERVER)?.is_some(),
        })
    }

    /// Whether the log had something that isn't in the database.
    fn lacks_some(&self) -> bool {
        self.counted
            .is_some_and(|counted| counted.in_log > counted.in_database)
    }

    /// Whether another program may still go by a log that isn't there any more. If it was
    /// only emptied, the index counts nothing.
    fn somebody_may_go_by_the_old_log(&self) -> bool {
        let counts = self.counted.is_some_and(|counted| counted.in_log > 0);
        self.has_an_index && (self.log.is_none() || counts)
    }
}

fn log_is_missing(home: &Home, is_there: bool) -> CoreError {
    let what = if is_there { "empty" } else { "gone" };
    CoreError::Invalid(about_path(
        &format!(
            "The file nonlinear.db-wal in the folder below is {what}, and some of the newest work \
             was only in there. Starting now would lose that, so Nonlinear doesn't start, and \
             nothing was changed. Close every other program that has the database open, put \
             nonlinear.db-wal back, then start Nonlinear again. Only if the database was replaced \
             on purpose, or if that file is lost for good, move nonlinear.db-shm out of the \
             folder as well."
        ),
        &home.dir,
    ))
}

fn somebody_has_it_open(home: &Home) -> CoreError {
    CoreError::Invalid(about_path(
        "Another program still has the database in the folder below open, but its log \
         nonlinear.db-wal is gone. What is saved now could be lost, so Nonlinear doesn't \
         start. Close that program, then start Nonlinear again.",
        &home.dir,
    ))
}

/// A connection that has the database for itself, or nothing if another program has it
/// open. That one would go by what it knows about the old log, and so would this one.
/// SQLite would write a new log on from where the old one ended. Without its beginning
/// nobody can read it, so everything in it would be gone at the next start.
///
/// Whoever has a database with a log open holds a shared lock on it all the time. One
/// that wants it for itself needs the exclusive lock, and gets that before it opens
/// the log (sqlite.org: walformat.html, 2.3.1, and wal.html, 8). It never touches the
/// index. A log that wasn't there is gone again once it closes, and an empty one stays.
/// So whatever this comes to, the next start finds the same.
fn alone(database: &Path, has_a_log: bool, wait: bool) -> Result<Option<Connection>, CoreError> {
    let conn = open(database)?;
    // The other one may just be about to go.
    conn.busy_timeout(if wait { BUSY_TIMEOUT } else { Duration::ZERO })?;
    if has_a_log {
        fold_in_by_itself(&conn, false)?;
    }
    conn.pragma_update_and_check(None, "locking_mode", "EXCLUSIVE", |_| Ok(()))?;
    match conn.query_row("PRAGMA schema_version", [], |_| Ok(())) {
        Err(error) if error.sqlite_error_code() == Some(ErrorCode::DatabaseBusy) => Ok(None),
        looked => {
            looked?;
            Ok(Some(conn))
        }
    }
}

/// How many entries the log has, and how many of them are in the database itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Counted {
    in_log: u32,
    in_database: u32,
}

/// What SQLite's index of the log says, if it is there and long enough to say anything.
///
/// Only for while this program has no connection to the database: closing a file drops
/// all the locks that a program has on it (sqlite.org: howtocorrupt.html, 2.2).
fn counted(index: &Path) -> io::Result<Option<Counted>> {
    let mut header = [0; HEADER];
    let read = File::open(index).and_then(|mut index| index.read_exact(&mut header));
    match read {
        Ok(()) => {}
        Err(error) if matches!(error.kind(), ErrorKind::NotFound | ErrorKind::UnexpectedEof) => {
            return Ok(None);
        }
        Err(error) => return Err(error),
    }
    // As this computer writes numbers, unlike in the log.
    let number = |at: usize| {
        u32::from_ne_bytes([header[at], header[at + 1], header[at + 2], header[at + 3]])
    };
    Ok(Some(Counted {
        in_log: number(IN_LOG),
        in_database: number(IN_DATABASE),
    }))
}

#[cfg(test)]
#[path = "before_start_tests.rs"]
mod before_start_tests;
