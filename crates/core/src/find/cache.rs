//! Derived data only. No text, author, setting, or permission lives here. A
//! changed form is built again in one transaction, independently of the store.
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::sync::{
    Arc, Mutex, OnceLock, PoisonError,
    atomic::{AtomicBool, Ordering},
};

use rusqlite::{Connection, OpenFlags, TransactionBehavior, params};

use super::{Numbers, Prepared, Ref, WIDTH, Work};
use crate::{CoreError, Store, guarded};

const NAME: &str = "finding.db";
const APPLICATION: i64 = 0x4e4c4644;
// Includes the model, its prompts, the cut and how numbers are rounded.
const FORM: i64 = 3;

pub struct Cache(u64);
pub type Cached = (Ref, [u8; 32], Arc<Numbers>);

// The outer None means no answer yet. Only a completed read (including
// a file without searchable words) is reusable. No permission is cached.
type Reader = fn(fs::File, &AtomicBool) -> Option<Option<String>>;
type Slot = Arc<Mutex<Option<Option<String>>>>;

#[derive(Clone, Eq, Hash, PartialEq)]
pub(super) struct FileKey {
    pub sha: String,
    pub size: i64,
    pub name: String,
}

#[derive(Default)]
pub(super) struct Texts(Mutex<HashMap<FileKey, Slot>>);

impl Texts {
    pub(super) fn read(
        &self,
        key: &FileKey,
        load: impl FnOnce() -> Option<Option<String>>,
    ) -> Option<String> {
        let slot = self
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entry(key.clone())
            .or_default()
            .clone();
        let mut answer = slot.lock().unwrap_or_else(PoisonError::into_inner);
        if answer.is_none() {
            *answer = load();
        }
        answer.clone().flatten()
    }

    pub(super) fn retain(&self, files: &[(usize, FileKey)]) {
        let live: std::collections::HashSet<_> = files.iter().map(|(_, key)| key).collect();
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .retain(|key, _| live.contains(key));
    }
}

#[derive(Default)]
pub(crate) struct Pdfs {
    pub(super) reader: OnceLock<Reader>,
    texts: Mutex<Arc<Texts>>,
}

impl Pdfs {
    pub(super) fn snapshot(&self) -> Arc<Texts> {
        self.texts
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    fn clear(&self) {
        *self.texts.lock().unwrap_or_else(PoisonError::into_inner) = Arc::default();
    }
}

fn problem() -> CoreError {
    CoreError::Invalid(
        "Nonlinear couldn’t update finding.db. Check the file and its permissions, then try again."
            .into(),
    )
}

fn open(store: &Store, create: bool) -> Result<Option<Connection>, CoreError> {
    if !store.is_in_place() {
        return Err(CoreError::GoingBack);
    }
    open_at(store.dir(), create)
}

pub(crate) fn after_backup(dir: &std::path::Path) -> Result<(), CoreError> {
    if let Some(mut db) = open_at(dir, false)? {
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch("DELETE FROM places; DELETE FROM numbers; DELETE FROM models;")?;
        tx.commit()?;
    }
    Ok(())
}

fn open_at(dir: &std::path::Path, create: bool) -> Result<Option<Connection>, CoreError> {
    let path = dir.join(NAME);
    for file in [
        NAME,
        "finding.db-journal",
        "finding.db-wal",
        "finding.db-shm",
    ] {
        match fs::symlink_metadata(dir.join(file)) {
            Ok(m) if m.is_file() && m.nlink() == 1 && m.mode() & 0o077 == 0 => (),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            _ => return Err(problem()),
        }
    }
    if !path.try_exists().map_err(|_| problem())? {
        if !create {
            return Ok(None);
        }
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&path)
            .map_err(|_| problem())?;
    }
    let mut db = guarded::open(
        &path,
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )?;
    let app: i64 = db.query_row("PRAGMA application_id", [], |r| r.get(0))?;
    let version: i64 = db.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if app != APPLICATION
        && (app != 0
            || db.query_row("SELECT count(*) FROM sqlite_schema", [], |r| {
                r.get::<_, i64>(0)
            })? != 0)
    {
        return Err(problem());
    }
    db.execute_batch(
        "PRAGMA secure_delete=ON; PRAGMA journal_mode=DELETE; PRAGMA temp_store=MEMORY;",
    )?;
    if app != APPLICATION || version != FORM {
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch("DROP TABLE IF EXISTS places; DROP TABLE IF EXISTS numbers; DROP TABLE IF EXISTS models;
            CREATE TABLE models(id INTEGER PRIMARY KEY, version INTEGER NOT NULL, probe BLOB);
            CREATE TABLE numbers(print BLOB PRIMARY KEY, numbers BLOB NOT NULL) WITHOUT ROWID;
            CREATE TABLE places(kind TEXT, id INTEGER, version INTEGER, from_byte INTEGER, to_byte INTEGER,
                print BLOB NOT NULL, PRIMARY KEY(kind,id,from_byte)) WITHOUT ROWID;")?;
        tx.pragma_update(None, "application_id", APPLICATION)?;
        tx.pragma_update(None, "user_version", FORM)?;
        tx.commit()?;
    }
    Ok(Some(db))
}

// Reading by document as well as print means identical words on somebody
// else's page can never make a new page searchable before its turn.
fn reconcile(
    db: &mut Connection,
    work: &[Work],
    model: Option<i64>,
    anew: bool,
) -> Result<Prepared, CoreError> {
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let mut known = HashMap::new();
    if let Some(model) = model
        && (anew
            || !tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM models WHERE id=?1 AND version=?2)",
                (model, FORM),
                |r| r.get::<_, bool>(0),
            )?)
    {
        tx.execute_batch("DELETE FROM places; DELETE FROM numbers; DELETE FROM models;")?;
        tx.execute(
            "INSERT INTO models(id,version) VALUES(?1,?2)",
            (model, FORM),
        )?;
    }
    {
        let mut statement = tx.prepare(
            "SELECT DISTINCT kind,id,print,numbers FROM places JOIN numbers USING(print)",
        )?;
        let mut rows = statement.query([])?;
        while let Some(row) = rows.next()? {
            let Ok(print) = <[u8; 32]>::try_from(row.get::<_, Vec<u8>>(2)?) else {
                continue;
            };
            let Ok(bytes) = <[u8; WIDTH]>::try_from(row.get::<_, Vec<u8>>(3)?) else {
                continue;
            };
            // An all-zero row remembers a rejected passage, never a match.
            known.insert(
                (row.get::<_, String>(0)?, row.get::<_, i64>(1)?, print),
                Arc::new(Numbers(bytes.map(u8::cast_signed))),
            );
        }
    }
    let mut ready = Prepared::new();
    tx.execute("DELETE FROM places", [])?;
    for item in work {
        let piece = &item.passage;
        let at = piece.at;
        let kind = format!("{:?}", at.kind);
        if let Some(row) = known.get(&(kind, at.id, piece.print)) {
            place(&tx, at, &piece.print)?;
            ready.insert(at, (piece.print, row.clone()));
        }
    }
    tx.execute(
        "DELETE FROM numbers WHERE print NOT IN (SELECT print FROM places)",
        [],
    )?;
    tx.commit()?;
    Ok(ready)
}

fn place(db: &Connection, at: Ref, print: &[u8; 32]) -> Result<(), CoreError> {
    db.prepare_cached("INSERT INTO places VALUES(?1,?2,?3,?4,?5,?6)
        ON CONFLICT(kind,id,from_byte) DO UPDATE SET version=excluded.version,to_byte=excluded.to_byte,print=excluded.print")?
        .execute(params![format!("{:?}", at.kind), at.id, at.version, at.from, at.to, print.as_slice()])?;
    Ok(())
}

impl Store {
    pub fn use_pdf_reader(&self, read: Reader) {
        let _ = self.pdfs.reader.set(read);
    }

    /// Begin before taking the source snapshot. Emptying advances this same
    /// round, so even a late answer from before the snapshot is harmless.
    pub fn finding_round(&self) -> Cache {
        let mut round = self
            .finding_round
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        *round = round.wrapping_add(1);
        Cache(*round)
    }

    pub fn current_round(&self, cache: &Cache) -> bool {
        *self
            .finding_round
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            == cache.0
    }

    pub fn prepared_passages(
        &self,
        cache: &Cache,
        work: &[Work],
        model: Option<i64>,
        anew: bool,
        stop: &AtomicBool,
    ) -> Result<Prepared, CoreError> {
        let round = self
            .finding_round
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if *round != cache.0 || stop.load(Ordering::Acquire) {
            return Err(CoreError::Stopping);
        }
        let mut db = open(self, true)?.ok_or_else(problem)?;
        reconcile(&mut db, work, Some(model.unwrap_or_default()), anew)
    }

    /// A local engine can replace a model under the same name. Compare its
    /// harmless test answer before using a single number from the last run.
    /// False means the worker needs a fresh snapshot.
    pub fn same_reader(
        &self,
        cache: &Cache,
        probe: &Numbers,
        stop: &AtomicBool,
    ) -> Result<bool, CoreError> {
        let round = self
            .finding_round
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if *round != cache.0 || stop.load(Ordering::Acquire) {
            return Err(CoreError::Stopping);
        }
        let mut db = open(self, false)?.ok_or_else(problem)?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let old: Option<Vec<u8>> = tx.query_row("SELECT probe FROM models", [], |r| r.get(0))?;
        let bytes = probe.0.map(i8::cast_unsigned);
        let changed = old.is_some_and(|previous| previous != bytes);
        if changed {
            tx.execute_batch("DELETE FROM places; DELETE FROM numbers;")?;
        }
        tx.execute("UPDATE models SET probe=?1", [bytes.as_slice()])?;
        tx.commit()?;
        Ok(!changed)
    }

    pub fn keep_passages(
        &self,
        cache: &Cache,
        batch: &[Cached],
        stop: &AtomicBool,
    ) -> Result<bool, CoreError> {
        let round = self
            .finding_round
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if *round != cache.0 || stop.load(Ordering::Acquire) {
            return Ok(false);
        }
        let Some(mut db) = open(self, false)? else {
            return Ok(false);
        };
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        for (at, print, numbers) in batch {
            let bytes = numbers.0.map(i8::cast_unsigned);
            tx.prepare_cached("INSERT OR IGNORE INTO numbers VALUES(?1,?2)")?
                .execute((print.as_slice(), bytes.as_slice()))?;
            place(&tx, *at, print)?;
        }
        if stop.load(Ordering::Acquire) {
            return Ok(false);
        }
        tx.commit()?;
        Ok(true)
    }

    pub(crate) fn forget_emptied_passages(&self) -> Result<(), CoreError> {
        self.word_index.clear();
        self.pdfs.clear();
        let mut round = self
            .finding_round
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        *round = round.wrapping_add(1);
        let Some(mut db) = open(self, false)? else {
            return Ok(());
        };
        let work = self.finding_work(self.finding()?.words)?;
        reconcile(&mut db, &work, None, false)?;
        db.execute_batch("VACUUM")?;
        Ok(())
    }
}
