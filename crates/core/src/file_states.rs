//! A list belongs to a folder, even after its repository or chat is gone.
//! The database carries the lists into backups. The files themselves never
//! enter the attachment store, even when their hashes are known.
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{MutexGuard, PoisonError};
use std::time::Instant;

use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::files::{self, make_folder};
use crate::store::{SYSTEM, sync_folder};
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

impl Store {
    pub(crate) fn state_check(
        &self,
        until: Option<Instant>,
    ) -> impl Fn() -> Result<(), CoreError> + '_ {
        let active = self.before_pause();
        move || {
            active()?;
            in_time(until)?;
            self.may_go_on().then_some(()).ok_or(CoreError::Stopping)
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
        let (id, marks) = changed.entry(last.folder.clone()).or_default();
        if *id != last.id {
            marks.clear();
            *id = last.id;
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

    pub fn state_path(&self, sha: &str) -> Result<PathBuf, CoreError> {
        let dir = self.dir().join("states");
        if crate::backup_opened::is_real_folder(&dir)
            && let Some(path) = files::kept_at(&dir, sha)
        {
            return Ok(path);
        }
        self.earlier_states()?
            .into_iter()
            .find_map(|dir| files::kept_at(&dir, sha))
            .ok_or_else(missing)
    }

    pub fn file_state(&self, id: i64) -> Result<FileState, CoreError> {
        self.state_until(id, None)
    }

    pub fn state_for_keep(&self, id: i64, until: Option<Instant>) -> Result<FileState, CoreError> {
        let mut state = self.state_until(id, until)?;
        let changed = self
            .refreshed_marks
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if let Some((current, marks)) = changed.get(&state.folder)
            && *current == id
        {
            for (name, mark) in marks {
                if let Some(entry) = state.list.paths.get_mut(name) {
                    entry.marks = mark.clone();
                }
            }
        }
        Ok(state)
    }

    fn state_until(&self, id: i64, until: Option<Instant>) -> Result<FileState, CoreError> {
        let mut state = self.read_state(id)?;
        in_time(until)?;
        // A database put back by hand may have only its lists. A large
        // restore can also leave files in a previous data folder.
        let dir = self.dir().join("states");
        let files = state
            .list
            .paths
            .values()
            .filter_map(|entry| match &entry.kept {
                Kept::File { sha, size, .. } => Some((sha.as_str(), *size)),
                _ => None,
            });
        if state.whole && !files::all_kept(&dir, files.clone(), until) {
            in_time(until)?;
            let mut places = self.earlier_states()?;
            state.whole = !places.is_empty();
            if state.whole {
                if crate::backup_opened::is_real_folder(&dir) {
                    places.push(dir);
                }
                for (sha, size) in files {
                    in_time(until)?;
                    if !places.iter().any(|dir| files::is_kept(dir, sha, size)) {
                        state.whole = false;
                        break;
                    }
                }
            }
        }
        Ok(state)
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

    pub fn remember_state(
        &self,
        folder: &str,
        why: Why,
        turn: Option<(i64, i64)>,
        list: &List,
        until: Option<Instant>,
    ) -> Result<(i64, bool), CoreError> {
        let check = &self.state_check(until);
        check()?;
        let dir = self.dir().join("states");
        let bytes = serde_json::to_vec(list)?;
        let sha = {
            let _naming = self.state_naming();
            check()?;
            make_folder(self.dir(), &dir)?;
            let (copy, sha, _) = files::unfinished(&dir, bytes.as_slice(), u64::MAX, check)?;
            files::finish(&dir, copy, &sha, check)?;
            check()?;
            sync_folder(self.dir()).map_err(|e| files::write_failed(self.dir(), e))?;
            sha
        };
        // Two keepers can finish in the same millisecond. Only this transaction
        // decides which number comes next, after every file has its name.
        self.write(&SYSTEM, "keep_state", &sha, |tx| {
            check()?;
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
            check()?;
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
            "SELECT id,folder,number,at,why,chat,said,list_sha,list,whole,gone_at FROM file_states ORDER BY id",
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
            let mut renumbered = 0;
            let mut added = 0;
            while let Some(row) = rows.next()? {
                let mut values = (0..add.parameter_count()).map(|i| row.get::<_, SqlValue>(i))
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                if add.execute(params_from_iter(&values))? == 0 {
                    if same.query_row(params_from_iter(&values), |r| r.get::<_,bool>(0))? {
                        continue;
                    }
                    // Leave room for the unprocessed rows of this folder too.
                    let last: i64 = source.query_row(
                        "SELECT max(number) FROM file_states WHERE folder=?1", [&values[1]], |r| r.get(0))?;
                    values[0] = SqlValue::Null;
                    values[2] = tx.conn.query_row(
                        "SELECT max(coalesce(max(number),0),?2)+1 FROM file_states WHERE folder=?1",
                        params![values[1],last], |r| r.get(0))?;
                    if add.execute(params_from_iter(&values))? != 1 {
                        return Err(CoreError::Internal("Couldn't give a saved folder a new number. Keep the folder from before.".into()));
                    }
                    renumbered += 1;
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
