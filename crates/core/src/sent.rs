//! Files that were sent and that nobody has attached yet.
//!
//! Whoever attaches a file sends it first. In between it belongs to nothing that the database
//! knows, and if it is never attached, nobody can see it anywhere. So the database notes each
//! one that is sent, and the note goes when the file is attached.
//!
//! Only a file with such a note is ever taken away because nobody attached it. One without
//! belongs to somebody that this database doesn't know: people put an older one back, and
//! then the newer one again. That one still needs whatever was attached meanwhile.
//!
//! An older database can have the note too: the file was sent before it was put aside, and
//! attached after that. So a file gets another time on the disk in the change that begins to
//! name it, and no older note fits it any more. The note goes by that time. For the same reason
//! a copy that is sent again is later than the one whose place it takes.
//!
//! And if somebody sends a file that is there already, and nothing in this database says why it
//! is there, it is such a file of another one. It stays as it is and gets no note. At worst a
//! file stays that nobody needs.

use std::collections::BTreeSet;
use std::fs::{File, FileTimes};
use std::io;
use std::path::Path;
use std::sync::PoisonError;
use std::time::{Duration, SystemTime};

use rusqlite::{Connection, params};
use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::crew::still_here;
use crate::disk::wait_for_the_disk;
use crate::emptying::is_about_to_go;
use crate::files::{
    FILE_TABLES, files_in_use, kept_at, take_away, take_away_damaged, write_failed, written_at,
};
use crate::{CoreError, Ctx, FilesThatStay, Ms, Store, Tx};

/// How long a file is kept that was sent and isn't attached.
pub(crate) const UNATTACHED: Ms = 24 * 60 * 60_000;

impl Store {
    /// Notes that a file was sent. Before it has its name, so that none is ever there without
    /// a note. `written` says which one it is: if the same is sent again, that is another.
    /// Who sent it for an issue is noted too (`for_issue`): nobody else may attach what only
    /// belongs to a chat.
    ///
    /// If the file is there and belongs to another database, it gets no note about the file. Then
    /// this gives back the time that it has, and has to keep.
    pub(crate) fn note_sent(
        &self,
        ctx: &Ctx,
        sha: &str,
        written: i64,
        for_issue: bool,
    ) -> Result<Option<SystemTime>, CoreError> {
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
            if let Some(there) = of_another_database(tx.conn, self.dir(), sha)? {
                return Ok(Some(there));
            }
            tx.conn.execute(
                "INSERT INTO sent_files(sha, at, written) VALUES(?1, ?2, ?3)
                 ON CONFLICT(sha) DO UPDATE SET at = excluded.at, written = excluded.written",
                params![sha, tx.now, written],
            )?;
            Ok(None)
        })
    }

    /// The same as `write`, for a change that may begin to name these files, by their hashes.
    /// Such a change calls `is_named_from_now` for each of them. If nothing comes of it, each
    /// is again the file that the note is about.
    ///
    /// Nobody sends one of them meanwhile: the note comes before the file has its name, and in
    /// between it would be about a file that isn't there yet.
    pub(crate) fn write_naming<T: Serialize + DeserializeOwned>(
        &self,
        ctx: &Ctx,
        op: &str,
        input: &impl Serialize,
        files: &[&str],
        f: impl FnOnce(&Tx) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        if files.is_empty() {
            return self.write(ctx, op, input, f);
        }
        let naming = self.naming.lock().unwrap_or_else(PoisonError::into_inner);
        let time = |sha: &&str| Some(kept_at(self.dir(), sha)?.metadata().ok()?.modified());
        let before: Vec<_> = files.iter().map(time).collect();
        let (result, news) = self.write_untold(ctx, op, input, f);
        if result.is_err() {
            for (sha, before) in files.iter().zip(before) {
                // If that fails too, the file stays for good, and so it does if Nonlinear is
                // stopped before this. That costs room and loses nothing.
                let _ = self.is_as_it_was(sha, before);
            }
        }
        drop(naming);
        self.news.tell(news);
        result
    }

    /// Gives a file the time back that it had, unless something names it after all.
    fn is_as_it_was(
        &self,
        sha: &str,
        before: Option<io::Result<SystemTime>>,
    ) -> Result<(), CoreError> {
        let (Some(Ok(before)), Some(path)) = (before, kept_at(self.dir(), sha)) else {
            return Ok(());
        };
        self.while_nobody_writes(|conn| {
            if !is_named(conn, sha)? {
                set_time(&path, before).map_err(|error| write_failed(self.dir(), error))?;
            }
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
            // Emptying may have spared an old copy because this file was sent again.
            // Take it first, while the live file still keeps its note for a retry.
            let damaged = files
                .clone()
                .filter(|(sha, at)| written_at(self.dir(), sha) == Some(*at));
            take_away_damaged(self, damaged.map(|(sha, _)| sha.as_str()), &check)?;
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
                is_named_sql()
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
        is_named_sql()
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

/// These files were to go, each with when it was written, and one is still there if a draft names
/// it. It gets a note again, as if it had just been sent. Without one nobody would take it away
/// once the draft is gone.
pub(crate) fn note_what_drafts_keep<'a>(
    tx: &Tx,
    dir: &Path,
    files: impl Iterator<Item = (&'a String, &'a i64)>,
) -> Result<(), CoreError> {
    for (sha, written) in files {
        if written_at(dir, sha) == Some(*written) && !is_named(tx.conn, sha)? {
            tx.conn.execute(
                "INSERT INTO sent_files(sha, at, written) VALUES(?1, ?2, ?3)
                 ON CONFLICT(sha) DO NOTHING",
                params![sha, tx.now, written],
            )?;
        }
    }
    Ok(())
}

/// Something in this change is about to name a file that is kept. Before the row that does it:
/// if nothing named it until now, it gets a time that it never had. Then its note goes.
///
/// Whoever lets something new name a file calls this, in a change made by `write_naming`.
pub(crate) fn is_named_from_now(tx: &Tx, dir: &Path, sha: &str) -> Result<(), CoreError> {
    if !is_named(tx.conn, sha)?
        && let Some(path) = kept_at(dir, sha)
    {
        let had = path.metadata().and_then(|found| found.modified());
        had.and_then(|had| gets_a_later_time(&path, had))
            .map_err(|error| write_failed(dir, error))?;
    }
    tx.conn
        .execute("DELETE FROM sent_files WHERE sha = ?1", [sha])?;
    Ok(())
}

/// Somebody has sent a file, and `copy` is about to take its place. If the same one is there
/// already, the copy is later than that, or a note from before could fit it.
pub(crate) fn is_later_than_the_one_there(
    copy: &Path,
    dir: &Path,
    sha: &str,
) -> Result<(), CoreError> {
    let time = |path: &Path| path.metadata().and_then(|found| found.modified());
    // It can go at any moment, and then nothing has to be later.
    let Some(had) = kept_at(dir, sha).and_then(|path| time(&path).ok()) else {
        return Ok(());
    };
    let later = time(copy).and_then(|time| match time > had {
        true => Ok(()),
        false => gets_a_later_time(copy, had),
    });
    later.map_err(|error| write_failed(dir, error))
}

/// Later than it had, also if the clock went back. So it is no time from before. Some disks
/// keep times only to two seconds.
fn gets_a_later_time(path: &Path, had: SystemTime) -> io::Result<()> {
    let from = SystemTime::now().max(had);
    for more in [1, 20_000_000, 3_000_000_000] {
        set_time(path, from + Duration::from_nanos(more))?;
        if path.metadata()?.modified()? > had {
            return Ok(());
        }
    }
    Err(io::Error::other(
        "the disk doesn't keep when a file was changed",
    ))
}

/// It is on the disk when this returns: the database may only name the file after that.
pub(crate) fn set_time(path: &Path, to: SystemTime) -> io::Result<()> {
    let file = File::open(path)?;
    file.set_times(FileTimes::new().set_modified(to))?;
    wait_for_the_disk(&file)
}

/// When the file with this hash was changed last, if there is one and nothing in this database
/// says why: nothing names it, and no note is about the file as it is now.
fn of_another_database(
    conn: &Connection,
    dir: &Path,
    sha: &str,
) -> Result<Option<SystemTime>, CoreError> {
    let (Some(path), Some(written)) = (kept_at(dir, sha), written_at(dir, sha)) else {
        return Ok(None);
    };
    let sql = format!(
        "SELECT {} OR EXISTS(SELECT 1 FROM sent_files WHERE sha = ?1 AND written = ?2)",
        is_named_sql()
    );
    let is_known: bool = conn.query_row(&sql, params![sha, written], |r| r.get(0))?;
    if is_known || is_about_to_go(conn, sha, written)? {
        return Ok(None);
    }
    let changed = path.metadata().and_then(|found| found.modified());
    changed.map(Some).map_err(|error| write_failed(dir, error))
}

pub(crate) fn is_named(conn: &Connection, sha: &str) -> rusqlite::Result<bool> {
    conn.query_row(&format!("SELECT {}", is_named_sql()), [sha], |r| r.get(0))
}

/// The note goes, if the file is attached now.
pub(crate) fn is_attached(tx: &Tx, sha: &str) -> Result<(), CoreError> {
    let sql = format!(
        "DELETE FROM sent_files WHERE sha = ?1 AND {}",
        is_named_sql()
    );
    tx.conn.execute(&sql, [sha])?;
    Ok(())
}

/// Whether anything that is kept names the file with the hash ?1.
fn is_named_sql() -> String {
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
/// or not, those that a draft names, because it can take somebody weeks to finish one, and
/// those that somebody has just sent and may be about to attach.
pub(crate) fn needed(conn: &Connection, now: Ms) -> Result<BTreeSet<String>, CoreError> {
    let in_use = files_in_use(conn)?.into_iter().map(|file| file.sha);
    let mut needed: BTreeSet<String> = in_use.collect();
    let mut statement = conn.prepare("SELECT sha FROM sent_files WHERE at > ?1")?;
    for sha in statement.query_map([now - UNATTACHED], |r| r.get(0))? {
        needed.insert(sha?);
    }
    Ok(needed)
}

#[cfg(test)]
#[path = "sent_tests.rs"]
mod tests;
