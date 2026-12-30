//! A list belongs to a folder, even after its repository or chat is gone.
//! The database carries the lists into backups. The files themselves never
//! enter the attachment store, even when their hashes are known.
use std::collections::BTreeMap;
use std::path::PathBuf;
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

impl Store {
    pub fn state_path(&self, sha: &str) -> Result<PathBuf, CoreError> {
        let dir = self.dir().join("states");
        if !crate::backup_opened::is_real_folder(&dir) {
            return Err(missing());
        }
        files::kept_at(&dir, sha).ok_or_else(missing)
    }

    pub fn file_state(&self, id: i64) -> Result<FileState, CoreError> {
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
        let mut state = FileState {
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
        };
        // A database put back by hand may have only its lists.
        state.whole &= files::all_kept(
            &self.dir().join("states"),
            state
                .list
                .paths
                .values()
                .filter_map(|entry| match &entry.kept {
                    Kept::File { sha, size, .. } => Some((sha.as_str(), *size)),
                    _ => None,
                }),
        );
        Ok(state)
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
        self.takes_changes()?;
        let dir = self.dir().join("states");
        make_folder(self.dir(), &dir)?;
        let bytes = serde_json::to_vec(list)?;
        let (copy, sha, _) = files::unfinished(&dir, bytes.as_slice(), u64::MAX)?;
        files::finish(&dir, copy, &sha)?;
        sync_folder(self.dir()).map_err(|e| files::write_failed(self.dir(), e))?;
        // Two keepers can finish in the same millisecond. Only this transaction
        // decides which number comes next, after every file has its name.
        self.write(&SYSTEM, "keep_state", &sha, |tx| {
            self.takes_changes()?;
            in_time(until)?;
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
            in_time(until)?;
            Ok((id, true))
        })
    }
}

/// While preparing a restore, both databases are still here. Copy the
/// original numbers too, including those that the chosen backup never saw.
pub(crate) fn bring_lists(from: &Store, to: &Store) -> Result<(), CoreError> {
    from.read(|source| {
        let mut lists = source.prepare(
            "SELECT id,folder,number,at,why,chat,said,list_sha,list,whole,gone_at FROM file_states",
        )?;
        let mut rows = lists.query([])?;
        to.write(&SYSTEM, "bring_states", &(), |tx| {
            let mut add = tx.conn.prepare(
                "INSERT INTO file_states(id,folder,number,at,why,chat,said,list_sha,list,whole,gone_at)
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11) ON CONFLICT(id) DO NOTHING")?;
            let mut added = 0;
            while let Some(row) = rows.next()? {
                for i in 0..add.parameter_count() {
                    add.raw_bind_parameter(i+1, row.get::<_,rusqlite::types::Value>(i)?)?;
                }
                added += add.raw_execute()?;
            }
            if added > 0 {
                tx.event("note", None, Value::Null, json!("Nonlinear brought the saved work folders along."))?;
            }
            Ok(())
        })
    })
}
