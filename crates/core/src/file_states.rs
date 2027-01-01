//! A list belongs to a folder, even after its repository or chat is gone.
//! The database carries the lists into backups. The files themselves never
//! enter the attachment store, even when their hashes are known.
use std::collections::{BTreeMap, BTreeSet};
use std::fs::File;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{MutexGuard, PoisonError};
use std::time::Instant;

use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::files::{self, make_folder};
use crate::store::SYSTEM;
use crate::{CoreError, Ms, Store};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Why {
    First,
    Before,
    After,
    Now,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum StateLeftOut {
    GitsOwn,
    ManyIgnored { files: u32 },
    MadeAgain,
    TooBig { bytes: u64 },
    CantBeRead(String),
    BeingWritten,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum Kept {
    File { mode: u32, size: u64, sha: String },
    Link(String),
    EmptyFolder,
    LeftOut(StateLeftOut),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Marks {
    pub device: u64,
    pub number: u64,
    pub modified: (i64, u32),
    pub changed: (i64, u32),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Entry {
    pub kept: Kept,
    pub marks: Option<Marks>,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct List {
    pub paths: BTreeMap<String, Entry>,
    pub git_unanswered: bool,
}

#[derive(Debug)]
pub struct FileState {
    pub id: i64,
    pub folder: String,
    pub number: i64,
    pub at: Ms,
    pub why: Why,
    pub chat: Option<i64>,
    pub said: Option<i64>,
    pub list_sha: String,
    pub list: List,
    pub whole: bool,
}

fn missing() -> CoreError {
    CoreError::NotFound("This copy is missing. Look in the data folder from before.".into())
}

/// Shared by the work folder scan, the previous copy check and the writer.
#[derive(Clone, Copy, Default)]
pub struct SaveLimit<'a> {
    pub until: Option<Instant>,
    pub stop: Option<&'a AtomicBool>,
}

impl SaveLimit<'_> {
    pub fn check(self) -> Result<(), CoreError> {
        if self.stop.is_some_and(|stop| stop.load(Ordering::SeqCst)) {
            return Err(CoreError::Stopping);
        }
        in_time(self.until)
    }
}

pub fn in_time(until: Option<Instant>) -> Result<(), CoreError> {
    if until.is_some_and(|t| Instant::now() >= t) {
        return Err(CoreError::Invalid(
            "No way back for this turn: keeping the files took too long.".into(),
        ));
    }
    Ok(())
}

// Marks can change without changing the bytes. Keep only the differences
// from the immutable list, for as long as this store is open.
pub(crate) type Refreshed = BTreeMap<String, (i64, BTreeMap<String, Option<Marks>>)>;

/// One save owns its list of folders until all their names are on disk.
/// Dropping it can leave unused copies, but never publishes their list.
pub struct StateSave<'a> {
    pub(crate) store: &'a Store,
    pub(crate) check: Box<dyn Fn() -> Result<(), CoreError> + 'a>,
    pub(crate) parts: BTreeSet<PathBuf>,
    pub(crate) batch: Option<bool>,
}

impl Store {
    pub fn start_state(&self, until: Option<Instant>) -> StateSave<'_> {
        self.start_state_with(SaveLimit { until, stop: None })
    }

    pub fn start_state_with<'a>(&'a self, limit: SaveLimit<'a>) -> StateSave<'a> {
        let active = self.before_pause();
        let check = move || {
            active()?;
            if self.is_stopping() {
                return Err(CoreError::Stopping);
            }
            limit.check()?;
            self.may_go_on().then_some(()).ok_or(CoreError::Stopping)
        };
        StateSave {
            store: self,
            check: Box::new(check),
            parts: BTreeSet::new(),
            batch: None,
        }
    }

    pub(crate) fn state_naming(&self) -> MutexGuard<'_, ()> {
        self.naming.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn refresh_marks(&self, last: &FileState, list: &List) {
        let mut changed = self
            .refreshed_marks
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        // After a restore the row IDs can run in a different order.
        let (number, marks) = changed.entry(last.folder.clone()).or_default();
        if last.number < *number {
            return;
        }
        if *number != last.number {
            marks.clear();
            *number = last.number;
        }
        for (name, entry) in &list.paths {
            if last
                .list
                .paths
                .get(name)
                .is_some_and(|old| old.marks != entry.marks)
            {
                marks.insert(name.clone(), entry.marks.clone());
            }
        }
    }

    /// Give the size from the list, or None for the list itself.
    /// Before going back, check the file's hash and if it differs, name the file,
    /// keep its bytes and never put them in place of anything.
    pub fn state_path(&self, sha: &str, size: Option<u64>) -> Result<PathBuf, CoreError> {
        let dir = self.dir().join("states");
        if crate::backup_opened::is_real_folder(&dir)
            && let Some(path) = files::kept_of_size(&dir, sha, size)
        {
            return Ok(path);
        }
        self.earlier_states()?
            .into_iter()
            .find_map(|dir| files::kept_of_size(&dir, sha, size))
            .ok_or_else(missing)
    }

    pub fn file_state(&self, id: i64) -> Result<FileState, CoreError> {
        self.state_until(id, SaveLimit::default())
    }

    pub fn state_for_keep(&self, id: i64, limit: SaveLimit<'_>) -> Result<FileState, CoreError> {
        let mut state = self.state_until(id, limit)?;
        let changed = self
            .refreshed_marks
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if let Some((current, marks)) = changed.get(&state.folder)
            && *current == state.number
        {
            for (name, mark) in marks {
                if let Some(entry) = state.list.paths.get_mut(name) {
                    entry.marks = mark.clone();
                }
            }
        }
        Ok(state)
    }

    fn state_until(&self, id: i64, limit: SaveLimit<'_>) -> Result<FileState, CoreError> {
        let mut state = self.read_state(id)?;
        limit.check()?;
        let files = state
            .list
            .paths
            .values()
            .filter_map(|entry| match &entry.kept {
                Kept::File { sha, size, .. } => Some((sha.as_str(), *size)),
                _ => None,
            });
        if state.whole {
            state.whole = self.state_files(files, limit)?.0;
        }
        Ok(state)
    }

    /// Whether all the files are present and how many bytes were found.
    /// A large restore can leave copies in more than one previous folder.
    pub fn state_files<'a>(
        &self,
        files: impl Iterator<Item = (&'a str, u64)>,
        limit: SaveLimit<'_>,
    ) -> Result<(bool, u64), CoreError> {
        let mut bytes = 0;
        let mut missing =
            files::missing_from(&self.dir().join("states"), files, &mut bytes, limit)?;
        if !missing.is_empty() {
            limit.check()?;
            for dir in self.earlier_states()? {
                missing = files::missing_from(&dir, missing.into_iter(), &mut bytes, limit)?;
                if missing.is_empty() {
                    break;
                }
            }
        }
        Ok((missing.is_empty(), bytes))
    }

    /// Counting space only needs to look for each distinct file once.
    pub fn state_list(&self, id: i64) -> Result<List, CoreError> {
        Ok(self.read_state(id)?.list)
    }

    fn read_state(&self, id: i64) -> Result<FileState, CoreError> {
        let (folder, number, at, why, chat, said, list_sha, whole, bytes) = self.read(|conn| {
            let sql =
                "SELECT folder, number, at, json_quote(why), chat, said, list_sha, whole, list
                       FROM file_states WHERE id=?1 AND gone_at IS NULL";
            conn.query_row(sql, [id], |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get::<_, String>(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get::<_, String>(6)?,
                    r.get(7)?,
                    r.get::<_, Vec<u8>>(8)?,
                ))
            })
            .optional()?
            .ok_or_else(missing)
        })?;
        if crate::backup_needs::hash_named(&list_sha) != Some(Sha256::digest(&bytes).into()) {
            return Err(missing());
        }
        Ok(FileState {
            id,
            folder,
            number,
            at,
            why: serde_json::from_str(&why)?,
            chat,
            said,
            list_sha,
            whole,
            list: serde_json::from_slice(&bytes)?,
        })
    }

    pub fn state_numbers(&self, folder: &str) -> Result<Vec<i64>, CoreError> {
        self.read(|conn| {
            let mut q = conn.prepare(
                "SELECT id FROM file_states WHERE folder=?1 AND gone_at IS NULL ORDER BY number",
            )?;
            Ok(q.query_map([folder], |row| row.get(0))?
                .collect::<Result<_, _>>()?)
        })
    }
}

impl StateSave<'_> {
    pub fn check(&self) -> Result<(), CoreError> {
        (self.check)()
    }

    pub(crate) fn write_out(&self, file: &File) -> std::io::Result<()> {
        if self.batch == Some(true) && crate::disk::is_waited_for() {
            rustix::fs::fsync(file)?;
            Ok(())
        } else {
            crate::disk::wait_for_the_disk(file)
        }
    }

    pub(crate) fn write_out_folder(&self, path: &std::path::Path) -> std::io::Result<()> {
        use rustix::fs::{Mode, OFlags, open};
        let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
        self.write_out(&File::from(open(path, flags, Mode::empty())?))
    }

    pub(crate) fn flush_parts(&mut self) -> Result<(), CoreError> {
        for part in &self.parts {
            self.check()?;
            self.write_out_folder(part)
                .map_err(|e| files::write_failed(part, e))?;
        }
        self.parts.clear();
        Ok(())
    }

    /// A fresh read can repair a file even when the list hasn't changed.
    pub fn flush(&mut self) -> Result<(), CoreError> {
        self.check()?;
        if self.parts.is_empty() {
            return Ok(());
        }
        let dir = self.store.dir().join("states");
        let failed = |e| files::write_failed(&dir, e);
        self.flush_parts()?;
        for folder in [&dir.join("files"), &dir] {
            self.check()?;
            self.write_out_folder(folder).map_err(failed)?;
        }
        self.check()?;
        let root = File::open(self.store.dir()).map_err(failed)?;
        crate::disk::flush_state(&root, self.batch == Some(true)).map_err(failed)?;
        self.check()
    }

    pub fn remember(
        mut self,
        folder: &str,
        why: Why,
        turn: Option<(i64, i64)>,
        list: &List,
    ) -> Result<(i64, bool), CoreError> {
        self.check()?;
        let dir = self.store.dir().join("states");
        let bytes = serde_json::to_vec(list)?;
        let sha = {
            let _naming = self.store.state_naming();
            self.check()?;
            make_folder(self.store.dir(), &dir)?;
            self.save_list(&dir, &bytes)?
        };
        self.flush()?;
        // Two keepers can finish in the same millisecond. Only this transaction
        // decides which number comes next, after every file has its name.
        self.store.write(&SYSTEM, "keep_state", &sha, |tx| {
            self.check()?;
            let previous = tx.conn.query_row(
                "SELECT id, list_sha FROM file_states WHERE folder=?1 AND gone_at IS NULL ORDER BY number DESC LIMIT 1",
                [folder], |row| Ok((row.get(0)?, row.get::<_, String>(1)?)),
            ).optional()?;
            if let Some((id, last)) = previous && last == sha {
                return Ok((id, false));
            }
            let (chat, said) = turn.unzip();
            tx.conn.execute(
                "INSERT INTO file_states(folder,number,at,why,chat,said,list_sha,list,whole)
                 SELECT ?1,coalesce(max(number),0)+1,?2,?3,?4,?5,?6,?7,1 FROM file_states WHERE folder=?1",
                params![folder, tx.now, json!(why).as_str(), chat, said, sha, bytes],
            )?;
            let id = tx.conn.last_insert_rowid();
            tx.event("note", None, Value::Null, json!("Nonlinear kept a copy of the work folder."))?;
            self.check()?;
            Ok((id, true))
        })
    }
}

/// A backup put back by hand can have given another state the same
/// number. Keep both histories. The replaced database's high-water
/// marks have already been carried over by `numbers_go_on`.
pub(crate) fn bring_lists(from: &Store, to: &Store) -> Result<(usize, usize), CoreError> {
    use rusqlite::{params_from_iter, types::Value as SqlValue};
    from.read(|source| {
        let mut lists = source.prepare(
            "SELECT id,folder,number,at,why,chat,said,list_sha,list,whole,gone_at FROM file_states ORDER BY folder, number",
        )?;
        let mut rows = lists.query([])?;
        to.write(&SYSTEM, "bring_states", &(), |tx| {
            let mut add = tx.conn.prepare(
                "INSERT INTO file_states(id,folder,number,at,why,chat,said,list_sha,list,whole,gone_at)
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11) ON CONFLICT DO NOTHING")?;
            let mut same = tx.conn.prepare(
                "SELECT EXISTS (SELECT 1 FROM file_states WHERE
                 (id,folder,number,at,why,chat,said,list_sha,list,whole,gone_at)
                 IS (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11))")?;
            let mut shifted = None;
            let mut renumbered = 0;
            let mut added = 0;
            while let Some(row) = rows.next()? {
                let mut values = (0..add.parameter_count()).map(|i| row.get::<_, SqlValue>(i))
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                if same.query_row(params_from_iter(&values), |r| r.get::<_,bool>(0))? {
                    continue;
                }
                let follows_collision = shifted.as_ref() == Some(&values[1]);
                if follows_collision || add.execute(params_from_iter(&values))? == 0 {
                    // A reused row ID alone doesn't change the order in this folder.
                    values[0] = SqlValue::Null;
                    if follows_collision || add.execute(params_from_iter(&values))? == 0 {
                        // Once a place is taken, append the rest in their original order.
                        shifted = Some(values[1].clone());
                        let number = tx.conn.query_row(
                            "SELECT max(number)+1 FROM file_states WHERE folder=?1",
                            [&values[1]], |r| r.get(0))?;
                        if values[2] != number {
                            renumbered += 1;
                            values[2] = number;
                        }
                        if add.execute(params_from_iter(&values))? != 1 {
                            return Err(CoreError::Internal("Couldn't give a saved folder a new number. Keep the folder from before.".into()));
                        }
                    }
                }
                added += 1;
            }
            if added > 0 {
                tx.event("note", None, Value::Null, json!("Nonlinear brought the saved work folders along."))?;
            }
            Ok((added, renumbered))
        })
    })
}
