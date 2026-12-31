//! The table files that make a database, and how one is brought up to date with them.
//!
//! `rusqlite_migration` runs the files that a database hasn't had, all in one transaction. Two
//! things have to be true when that is saved, and it knows nothing of them: that everything in
//! the database still points to something, and that the database has the mark of the files that
//! built it (`shape.rs`). It looks at the ties too, but before the part of a step that is
//! written in Rust. So the last step does both at its very end. Stopped at any moment, a
//! database is as before or as after.

use std::sync::Arc;

use rusqlite::{Connection, Transaction};
use rusqlite_migration::{HookError, HookResult, M, Migrations};

use crate::{CoreError, shape};

/// What a step does in Rust, after its SQL.
type Then = Arc<dyn Fn(&Transaction) -> HookResult + Send + Sync>;

/// What an upgrade is refused with if something would point to nothing. `error.rs` makes the
/// words of it.
pub(crate) const BROKEN_TIE: &str = "something would point to nothing";

/// One of the files in `migrations/`. The database's version is how many it has had.
#[derive(Clone)]
pub(crate) struct TableFile {
    sql: &'static str,
    step: Option<fn(&Transaction) -> HookResult>,
    then: Option<Then>,
}

impl TableFile {
    pub(crate) const fn new(sql: &'static str) -> TableFile {
        TableFile {
            sql,
            step: None,
            then: None,
        }
    }

    /// A migration in the fixed list can include a function without allocating a closure.
    pub(crate) const fn with_step(
        sql: &'static str,
        step: fn(&Transaction) -> HookResult,
    ) -> TableFile {
        TableFile {
            sql,
            step: Some(step),
            then: None,
        }
    }

    #[cfg(test)]
    pub(crate) fn checksum(&self) -> String {
        use sha2::{Digest, Sha256};
        nonlinear_wire::hex(&Sha256::digest(self.sql))
    }

    /// One that also does something in Rust. It may do nothing but use the connection that it
    /// is given, because it is also run on a database in memory.
    #[cfg(test)]
    pub(crate) fn and(
        sql: &'static str,
        then: impl Fn(&Transaction) -> HookResult + Send + Sync + 'static,
    ) -> TableFile {
        TableFile {
            sql,
            step: None,
            then: Some(Arc::new(then)),
        }
    }

    /// Whether it surely does the same.
    pub(crate) fn is_the_same(&self, other: &TableFile) -> bool {
        self.sql == other.sql
            && self.then.is_none()
            && other.then.is_none()
            && match (self.step, other.step) {
                (None, None) => true,
                (Some(a), Some(b)) => std::ptr::fn_addr_eq(a, b),
                _ => false,
            }
    }

    pub(crate) fn step(&self) -> M<'static> {
        self.and_at_the_end(None)
    }

    fn and_at_the_end(&self, end: Option<Then>) -> M<'static> {
        let mut all: Vec<Then> = self.then.iter().chain(&end).cloned().collect();
        if let Some(step) = self.step {
            all.insert(0, Arc::new(step));
        }
        let step = if all.is_empty() {
            M::up(self.sql)
        } else {
            M::up_with_hook(self.sql, move |tx: &Transaction| {
                all.iter().try_for_each(|then| then(tx))
            })
        };
        step.foreign_key_check()
    }
}

/// Gives a database everything that it doesn't have of these files, or nothing.
///
/// The usual way to change a table is to build it anew. SQLite would take that for the end of
/// everything that points to it (sqlite.org: lang_altertable.html, 7). So it doesn't watch the
/// ties meanwhile, and all of them are looked at before anything is saved. Whoever calls this
/// lets SQLite watch them again.
pub(crate) fn bring_up_to_date(
    conn: &mut Connection,
    files: &[TableFile],
) -> Result<(), CoreError> {
    conn.pragma_update(None, "foreign_keys", false)?;
    let mark = shape::mark_after(files)?;
    let end: Then = Arc::new(move |tx| {
        // Even this write can set off a trigger in the database.
        shape::note(tx, &mark)?;
        let broken = "SELECT EXISTS(SELECT 1 FROM pragma_foreign_key_check)";
        if tx.query_row(broken, [], |row| row.get(0))? {
            return Err(HookError::Hook(BROKEN_TIE.into()));
        }
        Ok(())
    });
    let steps = files.iter().enumerate().map(|(at, file)| {
        let is_last = at + 1 == files.len();
        file.and_at_the_end(is_last.then(|| Arc::clone(&end)))
    });
    Migrations::from_iter(steps).to_latest(conn)?;
    Ok(())
}
