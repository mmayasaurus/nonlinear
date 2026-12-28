//! The only place where a database file is opened. A backup, or a file to bring in, can come
//! from somebody else, and SQLite runs what is written in a file's own definitions. So each
//! connection gets these switches before it reads the first page, whatever it is for.
//!
//! They are what SQLite advises for files that somebody else may have had, as far as it fits
//! (sqlite.org: security.html, 1.2, and c3ref/c_dbconfig_defensive.html). What they don't
//! stop: a trigger in such a file that only uses plain SQL on the file's own tables.
//! Nonlinear guards its history with triggers, so they can't be off.

use std::path::Path;

use rusqlite::config::DbConfig;
use rusqlite::{Connection, OpenFlags};

pub(crate) fn open(database: impl AsRef<Path>, how: OpenFlags) -> rusqlite::Result<Connection> {
    let conn = Connection::open_with_flags(database, how)?;
    // What is written in a file's definitions gets at none of SQLite's tables about the
    // program itself, such as where the file is, and at no function with an effect.
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_TRUSTED_SCHEMA, false)?;
    // No statement can write into the definitions, or into what is behind the search.
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_DEFENSIVE, true)?;
    // Nonlinear has none, so one that is there could only pass itself off as a table.
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_VIEW, false)?;
    // A page that was tampered with is noticed when it is read, and not later.
    conn.pragma_update(None, "cell_size_check", true)?;
    Ok(conn)
}

#[cfg(test)]
#[path = "guarded_tests.rs"]
mod guarded_tests;
