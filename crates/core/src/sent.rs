//! Files that were sent and that nobody has attached yet.
//!
//! Whoever attaches a file sends it first. In between it belongs to nothing that the database
//! knows, and if it is never attached, nobody can see it anywhere. So the database notes each
//! one that is sent, and the note goes when the file is attached.
//!
//! Only a file with such a note is ever taken away because nobody attached it. One without
//! belongs to somebody that this database doesn't know: people put an older one back, and
//! then the newer one again. That one still needs whatever was attached meanwhile.

use std::collections::BTreeSet;
use std::path::Path;

use rusqlite::{Connection, params};

use crate::crew::still_here;
use crate::files::{FILE_TABLES, files_in_use, take_away, written_at};
use crate::{CoreError, Ctx, FilesThatStay, Ms, Store, Tx};

/// How long a file is kept that was sent and isn't attached.
pub(crate) const UNATTACHED: Ms = 24 * 60 * 60_000;

impl Store {
    /// Notes that a file was sent. Before it has its name, so that none is ever there without
    /// a note. `written` says which one it is: if the same is sent again, that is another.
    pub(crate) fn note_sent(
        &self,
        ctx: &Ctx,
        sha: &str,
        written: i64,
        for_issue: bool,
    ) -> Result<(), CoreError> {
        // Nothing that anybody would look for in the history.
        self.without_history(|tx| {
            still_here(tx.conn, ctx.actor)?;
            if for_issue {
                tx.conn.execute(
                    "INSERT INTO file_senders(sha,sender,at) VALUES(?1,?2,?3)
                     ON CONFLICT(sha,sender) DO UPDATE SET at=excluded.at",
                    params![sha, ctx.actor.author()?, tx.now],
                )?;
            }
            tx.conn.execute(
                "INSERT INTO sent_files(sha, at, written) VALUES(?1, ?2, ?3)
                 ON CONFLICT(sha) DO UPDATE SET at = excluded.at, written = excluded.written",
                params![sha, tx.now, written],
            )?;
            Ok(())
        })
    }

    /// Takes away the files that were sent a day ago or longer and that nobody has attached
    /// since. For whoever runs the store, once in a while.
    pub fn forget_unattached(&self) -> Result<(), CoreError> {
        let check = self.before_pause();
        let now = self.now();
        let (old, receipts) = self.read(|conn| {
            let receipts: bool = conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM file_senders WHERE at <= ?1)",
                [now - UNATTACHED],
                |r| r.get(0),
            )?;
            Ok((sent_before(conn, now - UNATTACHED)?, receipts))
        })?;
        if (old.is_empty() && !receipts) || !self.is_in_place() {
            return Ok(());
        }
        let taken = self.while_nobody_writes(|conn| {
            if check().is_err() {
                return Ok(());
            }
            // Asked again, now that nobody can attach one or send it anew.
            let old = sent_before(conn, now - UNATTACHED)?;
            let needed = needed(conn, now)?;
            let files = old.iter().filter(|(sha, _)| !needed.contains(sha));
            take_away(
                self,
                files.map(|(sha, written)| (sha.as_str(), *written)),
                &check,
            )
        });
        self.without_history(|tx| {
            if check().is_err() {
                return Ok(());
            }
            tx.conn.execute(
                "DELETE FROM file_senders WHERE at <= ?1",
                [now - UNATTACHED],
            )?;
            // A note stays as long as its file, or nobody would ever take that away.
            let sql = format!(
                "DELETE FROM sent_files WHERE sha = ?1 AND written = ?2 AND (?3 OR {})",
                is_named()
            );
            for (sha, written) in &old {
                let gone = written_at(self.dir(), sha) != Some(*written);
                tx.conn.execute(&sql, params![sha, written, gone])?;
            }
            Ok(())
        })?;
        taken
    }
}

/// Which of these files are still there although nothing is attached that has them, and why.
/// Each of them is given with when it was written.
pub(crate) fn those_that_stay<'a>(
    conn: &Connection,
    dir: &Path,
    files: impl Iterator<Item = (&'a String, &'a i64)>,
) -> Result<FilesThatStay, CoreError> {
    let mut stay = FilesThatStay::default();
    let mut names = conn.prepare(&format!(
        "SELECT {}, EXISTS(SELECT 1 FROM sent_files WHERE sha = ?1)",
        is_named()
    ))?;
    for (sha, written) in files {
        let Some(now) = written_at(dir, sha) else {
            continue;
        };
        match names.query_row([sha], |r| Ok((r.get(0)?, r.get(1)?)))? {
            (true, _) => {}
            (_, true) => stay.sent_again += 1,
            // It only hasn't gone yet.
            _ if now == *written => {}
            _ => stay.maybe_of_a_newer_copy += 1,
        }
    }
    Ok(stay)
}

/// The note goes, if the file is attached now.
pub(crate) fn is_attached(tx: &Tx, sha: &str) -> Result<(), CoreError> {
    let sql = format!("DELETE FROM sent_files WHERE sha = ?1 AND {}", is_named());
    tx.conn.execute(&sql, [sha])?;
    Ok(())
}

/// Whether anything that is kept names the file with the hash ?1.
fn is_named() -> String {
    let checks: Vec<_> = FILE_TABLES
        .iter()
        .map(|source| {
            let (table, _) = source.names();
            format!("EXISTS(SELECT 1 FROM {table} WHERE sha = ?1)")
        })
        .collect();
    format!("({})", checks.join(" OR "))
}

/// The files that were sent until then, each with when it was written.
fn sent_before(conn: &Connection, then: Ms) -> Result<Vec<(String, i64)>, CoreError> {
    let sql = "SELECT sha, written FROM sent_files WHERE at <= ?1 ORDER BY sha";
    let mut statement = conn.prepare(sql)?;
    let sent = statement
        .query_map([then], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    Ok(sent)
}

/// Every file that has to stay: those that are attached or went along in a chat, in the trash
/// or not, and those that somebody has just sent and may be about to attach.
///
/// Whoever lets something else name a file that isn't attached has to add it here, such as a
/// text that somebody hasn't finished yet. It can take them weeks.
pub(crate) fn needed(conn: &Connection, now: Ms) -> Result<BTreeSet<String>, CoreError> {
    let attached = files_in_use(conn)?.into_iter().map(|file| file.sha);
    let mut needed: BTreeSet<String> = attached.collect();
    let mut statement = conn.prepare("SELECT sha FROM sent_files WHERE at > ?1")?;
    for sha in statement.query_map([now - UNATTACHED], |r| r.get(0))? {
        needed.insert(sha?);
    }
    Ok(needed)
}

#[cfg(test)]
#[path = "sent_tests.rs"]
mod tests;
