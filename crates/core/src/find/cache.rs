//! Derived data only. No text, author, setting, or permission lives here. A
//! changed form is built again in one transaction, independently of the store.
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::sync::{
    Arc, Mutex, OnceLock, PoisonError,
    atomic::{AtomicBool, Ordering},
};
use std::sync::{Weak, mpsc};
use std::time::{Duration, Instant};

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
const TEXT_BYTES: usize = 32 * 1024 * 1024;

#[derive(Clone, Eq, Hash, PartialEq)]
pub(super) struct FileKey {
    pub id: i64,
    pub sha: String,
    pub size: i64,
    pub name: String,
}

enum Read {
    Loading(Arc<OnceLock<Option<Option<String>>>>),
    Pending,
    Done(Option<String>),
    Retry(Instant),
}

impl Read {
    fn bytes(&self) -> usize {
        match self {
            Self::Done(Some(text)) => text.len(),
            _ => 0,
        }
    }
}

#[derive(Default)]
struct Files {
    by_id: HashMap<i64, (FileKey, Read)>,
    bytes: usize,
}

impl Files {
    fn remove(&mut self, id: i64) {
        if let Some((_, read)) = self.by_id.remove(&id) {
            self.bytes -= read.bytes();
        }
    }

    fn finish(&mut self, key: &FileKey, text: Option<Option<String>>) {
        if !self.by_id.get(&key.id).is_some_and(|(old, _)| old == key) {
            return;
        }
        self.remove(key.id);
        let read = text.map_or_else(|| Read::Retry(Instant::now()), Read::Done);
        while self.bytes + read.bytes() > TEXT_BYTES || self.by_id.len() >= 4096 {
            let Some(id) = self.by_id.iter().find_map(|(&id, (_, r))| {
                (!matches!(r, Read::Pending | Read::Loading(_))).then_some(id)
            }) else {
                break;
            };
            self.remove(id);
        }
        self.bytes += read.bytes();
        self.by_id.insert(key.id, (key.clone(), read));
    }
}

#[derive(Default)]
pub(super) struct Texts {
    files: Mutex<Files>,
    changed: std::sync::atomic::AtomicU64,
}

impl Texts {
    fn files(&self) -> std::sync::MutexGuard<'_, Files> {
        self.files.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) fn read(
        self: &Arc<Self>,
        store: &Store,
        key: &FileKey,
        pdf: bool,
        load: impl FnOnce() -> Option<Option<String>>,
    ) -> (Option<String>, bool) {
        let mut files = self.files();
        if let Some((old, read)) = files.by_id.get(&key.id)
            && old == key
        {
            match read {
                Read::Done(text) => return (text.clone(), false),
                Read::Loading(slot) => {
                    let slot = slot.clone();
                    drop(files);
                    return (slot.get_or_init(load).clone().flatten(), false);
                }
                Read::Pending => return (None, true),
                Read::Retry(at) if at.elapsed() < Duration::from_secs(30) => return (None, false),
                Read::Retry(_) => {}
            }
        }
        files.remove(key.id);
        if pdf {
            let job = Pdf {
                texts: Arc::downgrade(self),
                dir: store.dir().to_owned(),
                key: key.clone(),
            };
            return (None, store.pdfs.queue(job, &mut files));
        }
        let slot = Arc::new(OnceLock::new());
        files
            .by_id
            .insert(key.id, (key.clone(), Read::Loading(slot.clone())));
        drop(files);
        let text = slot.get_or_init(load);
        self.files().finish(key, text.clone());
        (text.clone().flatten(), false)
    }

    pub(super) fn retain(&self, files: &[(usize, FileKey)]) {
        let live: std::collections::HashSet<_> = files.iter().map(|(_, key)| key).collect();
        let mut cached = self.files();
        let Files { by_id, bytes } = &mut *cached;
        by_id.retain(|_, (key, read)| {
            if live.contains(key) {
                return true;
            }
            *bytes -= read.bytes();
            false
        });
    }
}

struct Pdf {
    texts: Weak<Texts>,
    dir: std::path::PathBuf,
    key: FileKey,
}

impl Pdf {
    fn read(self, reader: Reader, stop: &AtomicBool) {
        let Some(texts) = self.texts.upgrade() else {
            return;
        };
        if !texts
            .files()
            .by_id
            .get(&self.key.id)
            .is_some_and(|(key, _)| key == &self.key)
        {
            return;
        }
        let text = crate::files::for_pdf(&self.dir, &self.key.sha, &|| {
            if stop.load(Ordering::Acquire) {
                Err(CoreError::Stopping)
            } else {
                Ok(())
            }
        })
        .and_then(|file| reader(file, stop))
        .map(|result| result.filter(|text| !crate::code::holds_passwords("", text.as_bytes())));
        if !stop.load(Ordering::Acquire) {
            let completed = text.is_some();
            texts.files().finish(&self.key, text);
            if completed {
                texts.changed.fetch_add(1, Ordering::Release);
            }
        }
    }
}

struct Worker {
    stop: Arc<AtomicBool>,
    send: Option<mpsc::SyncSender<Pdf>>,
    thread: std::thread::JoinHandle<()>,
}

#[derive(Default)]
pub(crate) struct Pdfs {
    reader: OnceLock<Reader>,
    texts: Mutex<Arc<Texts>>,
    worker: Mutex<Option<Worker>>,
    paused: AtomicBool,
}

impl Pdfs {
    pub(super) fn snapshot(&self) -> Arc<Texts> {
        self.texts
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    fn queue(&self, job: Pdf, files: &mut Files) -> bool {
        let Some(&reader) = self.reader.get() else {
            return false;
        };
        // Never wait on shutdown while holding the files lock the reader needs.
        let Ok(mut worker) = self.worker.try_lock() else {
            return true;
        };
        if self.paused.load(Ordering::Acquire) {
            return false;
        }
        if worker.as_ref().is_none_or(|w| w.thread.is_finished()) {
            let (send, receive) = mpsc::sync_channel::<Pdf>(8);
            let stop = Arc::new(AtomicBool::new(false));
            let ending = stop.clone();
            let Ok(thread) = std::thread::Builder::new()
                .name("reading-pdfs".into())
                .spawn(move || {
                    for job in receive {
                        if ending.load(Ordering::Acquire) {
                            break;
                        }
                        job.read(reader, &ending);
                    }
                })
            else {
                files
                    .by_id
                    .insert(job.key.id, (job.key, Read::Retry(Instant::now())));
                return false;
            };
            *worker = Some(Worker {
                send: Some(send),
                thread,
                stop,
            });
        }
        // A full queue or an old reader still stopping gets another chance
        // on the next refresh. Only mark jobs actually sent as pending.
        if let Some(send) = worker.as_ref().and_then(|w| w.send.as_ref()) {
            let key = job.key.clone();
            if send.try_send(job).is_ok() {
                files.by_id.insert(key.id, (key, Read::Pending));
            }
        }
        true
    }

    fn pause(&self) -> bool {
        self.paused.store(true, Ordering::Release);
        let mut worker = self.worker.lock().unwrap_or_else(PoisonError::into_inner);
        let Some(running) = worker.as_mut() else {
            return true;
        };
        running.stop.store(true, Ordering::Release);
        running.send.take();
        self.clear();
        let until = Instant::now() + Duration::from_secs(5);
        while !running.thread.is_finished() {
            if Instant::now() >= until {
                return false;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        worker.take().is_none_or(|w| w.thread.join().is_ok())
    }

    fn clear(&self) {
        *self.texts.lock().unwrap_or_else(PoisonError::into_inner) = Arc::default();
    }
}

impl Drop for Pdfs {
    fn drop(&mut self) {
        self.pause();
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
    /// A PDF can become searchable without a change in the history.
    pub fn pdf_revision(&self) -> u64 {
        self.pdfs.snapshot().changed.load(Ordering::Acquire)
    }

    pub fn pause_pdfs(&self) -> bool {
        self.pdfs.pause()
    }

    pub fn resume_pdfs(&self) {
        self.pdfs.paused.store(false, Ordering::Release);
    }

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
        self.pdfs
            .snapshot()
            .files()
            .by_id
            .retain(|_, (_, r)| !matches!(r, Read::Retry(_)));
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

#[test]
#[allow(clippy::unwrap_used)]
fn replacements_read_only_by_crew_do_not_accumulate() {
    use crate::testing::{Bench, owner_ctx};
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one").ctx();
    let id = b.issue("Receipts");
    for n in 0..4 {
        let (sha, _) = b
            .store
            .save_blob(&owner_ctx(), format!("version {n}").as_bytes())
            .unwrap();
        b.store.attach(&owner_ctx(), &id, "list.txt", &sha).unwrap();
        let answer = b
            .store
            .find(&agent, "version", 0, nonlinear_wire::How::Words, true)
            .unwrap();
        assert_eq!(answer.hits[0].hit.snippet, format!("version {n}"));
    }
    assert_eq!(b.store.pdfs.snapshot().files().by_id.len(), 1);
}
