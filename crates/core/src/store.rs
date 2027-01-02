//! Opening and upgrading the database, and the one way to write to it.

use std::cell::{Cell, RefCell};
use std::fs::{self, File};
use std::io;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, OnceLock, PoisonError, TryLockError};
use std::thread;
use std::time::{Duration, Instant};

use rusqlite::config::DbConfig;
use rusqlite::{
    Connection, OpenFlags, OptionalExtension, Transaction, TransactionBehavior, params,
};
use serde::Serialize;
use serde::de::DeserializeOwned;
use sha2::{Digest, Sha256};

use crate::backup::Running;
use crate::backup_make::DATABASE;
use crate::changes::News;
use crate::chat_says::Waiting;
use crate::disk::{is_waited_for, wait_for_the_disk};
use crate::error::{WRONG_WORD, about_path, disk_words, name_folder, while_reading};
use crate::home::LOG;
use crate::remains::BEFORE_UPGRADE;
use crate::table_files::{TableFile, bring_up_to_date};
use crate::undo_rules::GONE;
use crate::{
    Actor, CantUse, Clock, CoreError, Ctx, Found, Home, Limits, Moved, Ms, before_start, claims,
    crew, files, guarded, put_back, shape,
};

pub(crate) const BUSY_TIMEOUT: Duration = Duration::from_millis(5000);
/// How long the last save waits once more for a backup of our own. With the first wait it has to
/// fit into the ten seconds that the server gives all of this when it stops.
const ONCE_MORE: Duration = Duration::from_secs(3);

/// How many can look at the same time.
const LOOKS: usize = 4;
/// So many of these places agents leave free.
const FOR_WINDOWS: usize = 1;

/// How many pages the log holds when SQLite puts it into the database by itself after a
/// save. This is SQLite's usual number (sqlite.org: c3ref/wal_autocheckpoint.html).
const LONG_LOG: i64 = 1000;

/// Where SQLite has what it needs on the side, such as to go back within a change. It would
/// otherwise go into a file as soon as it is over 64 KB, and everybody would wait for the
/// disk.
const TEMPORARY: &str = "MEMORY";

/// The upgrades, in order. The database's version is how many it has had.
pub(crate) const MIGRATIONS: &[TableFile] = &[
    TableFile::new(include_str!("migrations/0001_init.sql")),
    TableFile::new(include_str!("migrations/0002_chats.sql")),
    TableFile::new(include_str!("migrations/0003_issue_starts.sql")),
    TableFile::new(include_str!("migrations/0004_canvas.sql")),
    TableFile::new(include_str!("migrations/0005_rooms.sql")),
    TableFile::new(include_str!("migrations/0006_looks.sql")),
    TableFile::new(include_str!("migrations/0007_triage.sql")),
    TableFile::new(include_str!("migrations/0008_templates.sql")),
    TableFile::new(include_str!("migrations/0009_company_keys.sql")),
    TableFile::new(include_str!("migrations/0010_saved_views.sql")),
    TableFile::new(include_str!("migrations/0011_snooze.sql")),
    TableFile::new(include_str!("migrations/0012_reactions.sql")),
    TableFile::new(include_str!("migrations/0013_own_fields.sql")),
    TableFile::new(include_str!("migrations/0014_pages.sql")),
    TableFile::with_step(
        include_str!("migrations/0015_issue_page_links.sql"),
        crate::pages::index_issue_pages,
    ),
    TableFile::new(include_str!("migrations/0016_canvas_pick.sql")),
    TableFile::new(include_str!("migrations/0017_screens.sql")),
    TableFile::new(include_str!("migrations/0018_canvas_links.sql")),
    TableFile::new(include_str!("migrations/0019_pauses.sql")),
    TableFile::new(include_str!("migrations/0020_page_files.sql")),
    TableFile::new(include_str!("migrations/0021_docs_folders.sql")),
    TableFile::new(include_str!("migrations/0022_automations.sql")),
    TableFile::new(include_str!("migrations/0023_automation_trash.sql")),
    TableFile::new(include_str!("migrations/0024_automation_days.sql")),
    TableFile::new(include_str!("migrations/0025_canvas_picture.sql")),
    TableFile::new(include_str!("migrations/0026_house_rules.sql")),
    TableFile::new(include_str!("migrations/0027_milestones.sql")),
    TableFile::new(include_str!("migrations/0028_updates.sql")),
    TableFile::new(include_str!("migrations/0029_cycles.sql")),
    TableFile::new(include_str!("migrations/0030_orchestrator.sql")),
    TableFile::new(include_str!("migrations/0031_code.sql")),
    TableFile::new(include_str!("migrations/0032_drafts_and_reports.sql")),
    TableFile::with_step(
        include_str!("migrations/0033_api_prices.sql"),
        crate::tokens::new_rates,
    ),
    TableFile::new(include_str!("migrations/0034_bells.sql")),
    TableFile::new(include_str!("migrations/0035_estimates_and_votes.sql")),
    TableFile::new(include_str!("migrations/0036_git_work.sql")),
    TableFile::new(include_str!("migrations/0037_docs_changes.sql")),
    TableFile::new(include_str!("migrations/0038_other_talks.sql")),
    TableFile::new(include_str!("migrations/0039_chat_fill.sql")),
    TableFile::new(include_str!("migrations/0040_chat_handoff.sql")),
    TableFile::new(include_str!("migrations/0041_opinions.sql")),
    TableFile::new(include_str!("migrations/0042_commit_reviews.sql")),
    TableFile::new(include_str!("migrations/0043_turn_files.sql")),
    TableFile::new(include_str!("migrations/0044_update_authors.sql")),
    TableFile::new(include_str!("migrations/0045_status_trash.sql")),
    TableFile::new(include_str!("migrations/0046_next_agent.sql")),
];

/// Who Nonlinear's own doings are recorded as.
pub(crate) const SYSTEM: Ctx = Ctx {
    actor: Actor::System,
    session: None,
    request_id: None,
};

// Chats must still be able to save their last words before the writer
// closes. A removal waiting for its turn must already stand down.
#[derive(Default)]
struct Pauses {
    count: u64,
    paused: bool,
    stopping: bool,
}

// Pass the original check on, or a pause that came and went would be missed.
pub(crate) type BeforePause<'a> = &'a dyn Fn() -> Result<(), CoreError>;

#[cfg(feature = "testing")]
pub(crate) type BeforeDocsExchange = Box<dyn FnOnce(&File) + Send>;

pub struct Store {
    pub(crate) work_gate: crate::stop_all::Gate,
    pauses: Mutex<Pauses>,
    // Closed in this order: the readers, the writer, then the folder's lock.
    readers: Readers,
    /// For checking keys, which comes before every request. So no look keeps
    /// others from getting in.
    key_reader: Mutex<Connection>,
    writer: Mutex<Connection>,
    /// Held from the note about a file that was sent until the file has its name. Always
    /// taken before the writer, never after it.
    pub(crate) naming: Mutex<()>,
    docs_writes: Mutex<Vec<std::sync::Weak<crate::docs_folders::Grant>>>,
    #[cfg(feature = "testing")]
    pub before_docs_exchange: Mutex<Option<BeforeDocsExchange>>,
    /// Only a writer of the derived search file and the last step of emptying share this.
    pub(crate) finding_round: Mutex<u64>,
    pub(crate) word_index: crate::find::Index,
    pub(crate) pdfs: crate::find::Pdfs,
    pub(crate) refreshed_marks: Mutex<crate::file_states::Refreshed>,
    /// True only while `commit` is committing. SQLite can end a
    /// transaction by itself, and whatever ran next would be saved in pieces.
    may_commit: Arc<AtomicBool>,
    /// Nothing is saved any more. Looked at by whoever has just got the writer.
    pub(crate) stopping: AtomicBool,
    /// Nonlinear is going back to a backup, and takes no changes but its own. Looked at by
    /// whoever has just got the writer, too.
    no_changes: Arc<AtomicBool>,
    pub(crate) running: Running,
    pub(crate) news: News,
    pub(crate) read: crate::brief::Read,
    /// The words of answers in chats that aren't saved yet.
    pub(crate) chat_words: Mutex<Waiting>,
    /// Replies and their copies while the file list is being counted. Taken before the writer.
    pub(crate) counting: Mutex<std::collections::BTreeMap<i64, i64>>,
    /// A database with its own log can be put back by hand too. Ask the other
    /// copies once, when the first chat starts, without writing at startup.
    pub(crate) last_chat_in_copies: OnceLock<i64>,
    /// Taken before reading which chat folders still have to go, never under the writer.
    pub(crate) clearing_chats: Mutex<()>,
    /// Held by whoever saves such words, from before they are taken until they are saved or
    /// back. Always taken before the writer, and let go before anybody is told of a change.
    pub(crate) chat_saving: Mutex<()>,
    /// What the start found before it opened the database.
    pub(crate) found: Found,
    /// The owner has been told of that.
    pub(crate) told: AtomicBool,
    pub(crate) home: Home,
    pub(crate) pull_looks: Mutex<crate::ready::Looks>,
    pub(crate) github_time: Arc<Mutex<Option<crate::pulls::GitHubTime>>>,
    pub(crate) permission_clock: Mutex<crate::permissions::GrantClock>,
    clock: Arc<dyn Clock>,
    limits: Limits,
}

/// While this is there, the store that gave it takes no changes. See
/// `Store::take_no_changes`.
pub(crate) struct NoChanges {
    paused: Arc<AtomicBool>,
    pub(crate) resume: Option<Box<dyn FnOnce() + Send + Sync>>,
}

impl Drop for NoChanges {
    fn drop(&mut self) {
        self.paused.store(false, Ordering::SeqCst);
        if let Some(resume) = self.resume.take() {
            resume();
        }
    }
}

impl std::fmt::Debug for NoChanges {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("NoChanges")
    }
}

/// What makes a request the one it was, so that a saved reply is only ever
/// given back to it.
struct Asked<'a> {
    op: &'a str,
    actor: String,
    input_hash: Vec<u8>,
}

/// The call that a change is made for, as its events have it.
#[derive(Clone, Copy)]
pub(crate) struct Call<'a> {
    pub op: &'a str,
    /// The number of its first event, whether or not there is one already.
    pub step: i64,
    /// The step that it takes back, if it does that.
    pub undoes: Option<i64>,
    /// Changes counted by SQLite that need no event: rolled-back writes and page reads.
    pub without_event: &'a std::cell::Cell<u64>,
}

/// One change in progress.
pub struct Tx<'a> {
    pub(crate) work_gate: &'a crate::stop_all::Gate,
    pub conn: &'a Connection,
    pub ctx: &'a Ctx,
    pub now: Ms,
    pub(crate) permission_now: Ms,
    pub limits: Limits,
    /// None for the housekeeping, which nobody asked for.
    pub(crate) call: Option<Call<'a>>,
    /// A session only gets or gives up its readings when the change is saved.
    pub(crate) shifts: &'a RefCell<Vec<crate::brief::Shift>>,
}

impl<'a> Tx<'a> {
    // SQLite's total_changes includes writes rolled back to a savepoint.
    // After a rollback count the whole savepoint once, including any page reads.
    pub(crate) fn try_record<T>(
        &self,
        save: impl FnOnce() -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        self.record(true, save)
    }

    pub(crate) fn record<T>(
        &self,
        keep: bool,
        save: impl FnOnce() -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        let before = self.conn.total_changes();
        let already = self.call.map_or(0, |call| call.without_event.get());
        let shifts = self.shifts.borrow().len();
        self.conn.execute_batch("SAVEPOINT record")?;
        let result = save();
        // If SQLite rolled back the whole transaction, the next record
        // would run outside it. Only a successful partial rollback may continue.
        if self.conn.is_autocommit() {
            return result;
        }
        if !keep || result.is_err() {
            self.conn.execute_batch("ROLLBACK TO record")?;
            self.shifts.borrow_mut().truncate(shifts);
            if let Some(call) = self.call {
                call.without_event
                    .set(already + (self.conn.total_changes() - before));
            }
        }
        self.conn.execute_batch("RELEASE record")?;
        result
    }

    fn new(
        conn: &'a Connection,
        ctx: &'a Ctx,
        now: Ms,
        limits: Limits,
        shifts: &'a RefCell<Vec<crate::brief::Shift>>,
        work_gate: &'a crate::stop_all::Gate,
    ) -> Self {
        Tx {
            work_gate,
            conn,
            ctx,
            now,
            permission_now: now,
            limits,
            call: None,
            shifts,
        }
    }
}

/// A backup can predate the word. Never guess a replacement for a damaged one.
pub(crate) fn word_in(conn: &Connection) -> Result<Option<String>, CoreError> {
    key_word(
        conn,
        "SELECT value FROM settings WHERE key = 'safe.word'",
        "",
        32,
    )
}

pub(crate) fn linear_key_in(conn: &Connection) -> Result<Option<String>, CoreError> {
    key_word(
        conn,
        "SELECT value FROM settings WHERE key = 'linear.key'",
        "key.",
        16,
    )
}

fn key_word(
    conn: &Connection,
    sql: &str,
    prefix: &str,
    digits: usize,
) -> Result<Option<String>, CoreError> {
    let word: Option<String> = conn.query_row(sql, [], |row| row.get(0)).optional()?;
    if let Some(word) = &word
        && !word.strip_prefix(prefix).is_some_and(|hex| {
            hex.len() == digits && hex.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
        })
    {
        return Err(CoreError::Internal(WRONG_WORD.into()));
    }
    Ok(word)
}

impl Store {
    /// Whoever opens it calls `start_worked` once everything else has worked too.
    pub fn open(home: Home, clock: Arc<dyn Clock>) -> Result<Store, CoreError> {
        Store::open_with_limits(home, clock, Limits::default())
    }

    pub fn open_with_limits(
        home: Home,
        clock: Arc<dyn Clock>,
        limits: Limits,
    ) -> Result<Store, CoreError> {
        Store::open_with(home, clock, limits, MIGRATIONS)
    }

    pub(crate) fn open_with(
        mut home: Home,
        clock: Arc<dyn Clock>,
        limits: Limits,
        migrations: &[TableFile],
    ) -> Result<Store, CoreError> {
        let may_commit = Arc::new(AtomicBool::new(false));
        // Looked for only once, even if the rest is tried again. By then the first try
        // may have added to the log, and it would no longer be as it was found.
        let mut found = None;
        let unchanged = crate::backup_opened::before_opening(&home.dir);
        let last_chat_in_copies = OnceLock::new();
        let open = || {
            let found = match &mut found {
                Some(found) => found,
                None => found.insert(before_start::look(&home, migrations, clock.now())?),
            };
            let mut writer = open_database(
                &home,
                migrations,
                clock.now(),
                &last_chat_in_copies,
                found,
                limits.keep_free,
            )?;
            let allowed = Arc::clone(&may_commit);
            // Returning true turns the commit into a rollback.
            writer.commit_hook(Some(move || !allowed.load(Ordering::SeqCst)))?;
            let readers = Readers::open(&home)?;
            let key_reader = open_reader(&home)?;
            Ok((writer, readers, key_reader))
        };
        let (writer, readers, key_reader) = files::opened_after_clearing(&home.dir, open)
            .map_err(|e| name_folder(e, &home.dir).at_the_start(&home.dir))
            .map_err(|e| crate::go_back::said_at_a_refused_start(e, &home.dir))?;
        home.database_is_open()?;
        if unchanged {
            crate::backup_opened::record_database(&home.dir);
        }
        // If the history can't be read, everything else still can. The first change says so.
        let newest = newest_event(&writer).unwrap_or_default();
        let permission_clock = Mutex::new(crate::permissions::GrantClock::new(
            clock.as_ref(),
            claims::last_tick(&writer)?,
        ));
        Ok(Store {
            permission_clock,
            work_gate: crate::stop_all::Gate::open(&writer, &home.dir, clock.now())?,
            readers,
            key_reader: Mutex::new(key_reader),
            writer: Mutex::new(writer),
            naming: Mutex::default(),
            docs_writes: Mutex::default(),
            #[cfg(feature = "testing")]
            before_docs_exchange: Mutex::default(),
            finding_round: Mutex::default(),
            word_index: crate::find::Index::default(),
            pdfs: crate::find::Pdfs::default(),
            refreshed_marks: Mutex::default(),
            may_commit,
            pauses: Mutex::default(),
            stopping: AtomicBool::new(false),
            no_changes: Arc::default(),
            github_time: Arc::default(),
            pull_looks: Mutex::default(),
            running: Running::default(),
            news: News::since(newest),
            read: crate::brief::Read::default(),
            chat_words: Mutex::default(),
            counting: Mutex::default(),
            last_chat_in_copies,
            clearing_chats: Mutex::default(),
            chat_saving: Mutex::default(),
            found: found.unwrap_or_default(),
            told: AtomicBool::new(false),
            home,
            clock,
            limits,
        })
    }

    /// For whoever opened the store, once the whole start has worked and nothing can
    /// refuse it any more. SQLite puts what is in the log into the database by itself
    /// from then on: after a save, if the log is long, and when the store is closed.
    ///
    /// Not before, because what refuses the start may be that this isn't the database
    /// that the log belongs to. If nobody ever calls this, everything stays in the log,
    /// and the next start goes on with it.
    pub fn start_worked(&self) -> Result<(), CoreError> {
        fold_in_by_itself(&lock(&self.writer), true)
            .map_err(|e| name_folder(e.into(), &self.home.dir))
    }

    /// The data folder.
    pub fn dir(&self) -> &Path {
        &self.home.dir
    }

    /// Whether this is the owner's own data, and not some for tests.
    pub fn is_everyday(&self) -> bool {
        self.home.is_everyday()
    }

    /// A database without a word has no keys to read or forget.
    pub fn known_word_for_names(&self) -> Result<Option<String>, CoreError> {
        self.read(word_in)
    }

    /// The random word that this database was made with. It goes into the names of what is kept
    /// for it outside of its folder, so that another database never finds that. It is no secret.
    ///
    /// One from before there was such a word gets it now.
    pub fn word_for_names(&self) -> Result<String, CoreError> {
        self.keep_word(
            word_in,
            "INSERT OR IGNORE INTO settings
             VALUES('safe.word', lower(hex(randomblob(16))))",
        )
    }

    /// The name alone. Reading or forgetting a key never makes a name for it.
    pub fn linear_key_name(&self) -> Result<Option<String>, CoreError> {
        self.read(linear_key_in)
    }

    /// Keep the same name for a replacement, also when the last save never answered.
    pub fn make_linear_key_name(&self) -> Result<String, CoreError> {
        self.keep_word(
            linear_key_in,
            "INSERT OR IGNORE INTO settings
             VALUES('linear.key', 'key.' || lower(hex(randomblob(8))))",
        )
    }

    fn keep_word(
        &self,
        read: fn(&Connection) -> Result<Option<String>, CoreError>,
        insert: &str,
    ) -> Result<String, CoreError> {
        if let Some(word) = self.read(read)? {
            return Ok(word);
        }
        self.without_history(|tx| {
            self.takes_changes()?;
            tx.conn.execute(insert, [])?;
            read(tx.conn)?.ok_or_else(|| CoreError::Internal(WRONG_WORD.into()))
        })
    }

    /// Whether the data folder is still where it was when it was opened, and the
    /// database in it and its log still the same files.
    pub fn is_in_place(&self) -> bool {
        self.moved().is_none()
    }

    /// Which of them isn't, if one isn't.
    pub fn moved(&self) -> Option<Moved> {
        self.home.moved()
    }

    /// From here on nothing is saved any more. For whoever is about to stop, before
    /// `fold_in_the_log`: what is saved after that could be in nothing but a log that is
    /// gone, and whoever asked for it would have been told yes.
    ///
    /// A save that is under way gets through first, so this waits for it. Those that wait
    /// for their turn are refused, as all that come later.
    /// Even if the last words of a chat couldn't be saved, still fold in the log.
    pub fn stop_saving(&self) -> Result<(), CoreError> {
        self.stop_chat_input();
        self.save_doubted();
        let saved = self.chat_save();
        self.stopping.store(true, Ordering::SeqCst);
        drop(lock(&self.writer));
        saved.map(drop)
    }

    /// From here on nothing that anybody asks for is saved, until what this gives back is
    /// dropped. For going back to a backup: what somebody did after the backup of now was
    /// made would be gone without a word. What Nonlinear notes by itself is still saved, and
    /// everybody can still look.
    ///
    /// A save that is under way gets through first, so this waits for it. Refused if it is
    /// so already.
    pub(crate) fn take_no_changes(
        &self,
    ) -> Result<(NoChanges, crate::left_out::AsItIs), CoreError> {
        let (no, yes) = (Ordering::SeqCst, Ordering::SeqCst);
        if self
            .no_changes
            .compare_exchange(false, true, yes, no)
            .is_err()
        {
            return Err(CoreError::GoingBack);
        }
        let taken = NoChanges {
            paused: Arc::clone(&self.no_changes),
            resume: None,
        };
        // An upload that has noted its file must finish giving it its name first.
        let _naming = self.naming.lock().unwrap_or_else(PoisonError::into_inner);
        let writer = lock(&self.writer);
        // Housekeeping can end a claim even during the pause. Read it while
        // the last writer is done and the next one cannot start yet.
        let current = crate::left_out::AsItIs::read(&writer, self.now()).unwrap_or_default();
        Ok((taken, current))
    }

    /// Called as soon as the server begins stopping the chat programs.
    pub fn pause_removals(&self, stopping: bool) {
        let mut pauses = self.pauses.lock().unwrap_or_else(PoisonError::into_inner);
        pauses.count += 1;
        pauses.paused = true;
        pauses.stopping |= stopping;
    }

    pub fn allow_removals(&self) {
        self.pauses
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .paused = false;
    }

    /// Ask again after a wait, including the wait for the writer. A pause
    /// that was called off meanwhile still cancels the old request.
    pub fn before_pause(&self) -> impl Fn() -> Result<(), CoreError> + '_ {
        let state = || self.pauses.lock().unwrap_or_else(PoisonError::into_inner);
        let count = {
            let now = state();
            (!now.paused && !self.is_going_back()).then_some(now.count)
        };
        move || {
            let now = state();
            if now.stopping {
                Err(CoreError::Stopping)
            } else if count != Some(now.count) || self.is_going_back() {
                Err(CoreError::GoingBack)
            } else {
                Ok(())
            }
        }
    }

    /// Whether Nonlinear is going back to a backup at this moment, and so takes no changes.
    pub fn is_going_back(&self) -> bool {
        self.no_changes.load(Ordering::SeqCst)
    }

    /// Refuses while Nonlinear goes back to a backup. For what changes something without the
    /// writer.
    pub fn takes_changes(&self) -> Result<(), CoreError> {
        match self.is_going_back() {
            true => Err(CoreError::GoingBack),
            false => Ok(()),
        }
    }

    /// The writer, for a change.
    fn to_save(&self) -> Result<MutexGuard<'_, Connection>, CoreError> {
        let writer = lock(&self.writer);
        if self.stopping.load(Ordering::SeqCst) {
            return Err(CoreError::Stopping);
        }
        Ok(writer)
    }

    /// Puts what is only in the log so far into the database, for whoever is about
    /// to stop. What was saved is there then, even if the log was taken away
    /// meanwhile: SQLite still has that file open.
    ///
    /// Once all of it is there, the log is emptied. An old one that is put back
    /// later would undo newer work otherwise, or damage the database.
    ///
    /// Not if the database isn't the one that was opened. The log keeps everything
    /// until that is put back.
    ///
    /// Gives back whether something else was using the database meanwhile. If that kept
    /// some of it out, that is an error, whose words say so too.
    pub fn fold_in_the_log(&self) -> Result<bool, CoreError> {
        if !self.home.has_its_database() {
            return Ok(false);
        }
        // Our own backup can be reading an older page. Look now, since it
        // might finish just as the first try gives up.
        let copying = self.stopping.load(Ordering::SeqCst) && self.is_backing_up();
        let (mut in_use, mut all_there) = self.empty_the_log(BUSY_TIMEOUT)?;
        // Try again only if newer work was kept out. Don't wait for the whole
        // backup, which can go on copying files long after that read.
        if !all_there && copying && self.home.has_its_database() {
            (in_use, all_there) = self.empty_the_log(ONCE_MORE)?;
        }
        if !all_there {
            return Err(CoreError::Internal(about_path(
                "Some of the newest changes are still only in nonlinear.db-wal, because \
                 something else was still using the database in the folder below. If that was \
                 another program, close it before Nonlinear is started again.",
                &self.home.dir,
            )));
        }
        Ok(in_use)
    }

    /// Puts what is in the log into the database and empties the log. Gives back whether
    /// somebody still read it after this long, so that it isn't empty, and whether all of it
    /// is in the database. Whoever wants to save something waits meanwhile.
    fn empty_the_log(&self, patience: Duration) -> Result<(bool, bool), CoreError> {
        let run = || {
            let mut writer = lock(&self.writer);
            // By the clock. SQLite only adds up the pauses that it asks for, and a Mac that
            // saves energy makes each of them more than twice as long. The server gives up
            // before that, and couldn't say who is in the way.
            let since = Instant::now();
            writer.busy_handler(Some(move |_| {
                thread::sleep(Duration::from_millis(20));
                since.elapsed() < patience
            }))?;
            let folded = writer.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |r| {
                let (held_up, in_log, in_database): (bool, i64, i64) =
                    (r.get(0)?, r.get(1)?, r.get(2)?);
                // Somebody who reads what is newest only keeps the log from
                // being emptied. Below zero, SQLite couldn't even begin.
                let all_there = !held_up || (in_log >= 0 && in_log == in_database);
                Ok((held_up, all_there))
            });
            // However it ended: the time above is used up then, and whoever saves next
            // wouldn't wait at all.
            writer.busy_timeout(BUSY_TIMEOUT)?;
            let folded = folded?;
            if !folded.0 {
                self.home.note_log();
            }
            Ok(folded)
        };
        run().map_err(|e| name_folder(e, &self.home.dir))
    }

    /// Whether nothing is left in the log. If somebody goes on reading it, that takes until
    /// they are done, and nobody waits for that here.
    pub(crate) fn log_is_empty(&self) -> Result<bool, CoreError> {
        const MOMENT: Duration = Duration::from_millis(500);
        Ok(!self.empty_the_log(MOMENT)?.0)
    }

    /// Puts what is in the log into the database as far as that goes without waiting for
    /// anybody, and syncs it if that is all (sqlite3.h: SQLITE_CHECKPOINT_PASSIVE). Gives
    /// back whether it is. Somebody who reads can keep some of it out.
    pub(crate) fn fold_in_at_once(&self) -> Result<bool, CoreError> {
        // The log stays with the database that was opened, as above.
        if !self.home.has_its_database() {
            return Ok(false);
        }
        // Below zero, SQLite couldn't even begin.
        Ok(
            lock(&self.writer).query_row("PRAGMA wal_checkpoint(PASSIVE)", [], |r| {
                let (in_log, in_database): (i64, i64) = (r.get(1)?, r.get(2)?);
                Ok(in_log >= 0 && in_log == in_database)
            })?,
        )
    }

    /// Closes the database, for whoever is the last one who has it. Gives back the folder, which
    /// is still held, if everything was in its place until then and nothing is left in a log.
    /// SQLite puts everything into the database when the last one closes it, and takes the log
    /// away.
    ///
    /// If another program has the database open too, SQLite leaves everything in the log. One
    /// that somebody has taken out isn't in the folder afterwards either, whatever is only in
    /// there. So what isn't in its place counts as a log that is left, also if everything is in
    /// the database after all: a false word of lost work is better than none about a real one.
    pub fn close(self) -> Option<Home> {
        let in_place = self.is_in_place();
        let Store {
            readers,
            key_reader,
            writer,
            home,
            ..
        } = self;
        let unchanged = in_place && crate::backup_opened::unchanged_database(&home.dir);
        drop((readers, key_reader, writer));
        // If the disk can't say, something may be left.
        let is_empty = matches!(home.size(LOG), Ok(None | Some(0)));
        // Once more, because closing can take a while.
        if in_place && is_empty && home.has_its_database() {
            if unchanged {
                crate::backup_opened::record_database(&home.dir);
            }
            Some(home)
        } else {
            None
        }
    }

    /// Closes the database and gives the folder back, although somebody still has this store.
    /// Only for the very end of a program: a thread that waits for a disk that never answers
    /// can't be ended, and neither can its program then. It would keep the folder until the Mac
    /// is restarted, and the next start would say that Nonlinear is already open.
    ///
    /// Nothing can be saved or read here after that. Says no, and keeps the folder, if somebody
    /// is still saving.
    pub fn end_without_waiting(&self) -> bool {
        self.stopping.store(true, Ordering::SeqCst);
        let Some(mut writer) = lock_now(&self.writer) else {
            return false;
        };
        self.home.begin_let_go();
        // As in `fold_in_the_log`: the log stays with the database that was opened.
        if self.is_in_place() {
            let close = |conn: &mut Connection| {
                if let Ok(nothing) = Connection::open_in_memory() {
                    *conn = nothing;
                }
            };
            let looking = self.readers.all.iter().chain([&self.key_reader]);
            for mut conn in looking.filter_map(lock_now) {
                close(&mut conn);
            }
            close(&mut writer);
        }
        self.home.let_go();
        true
    }

    pub fn limits(&self) -> Limits {
        self.limits
    }

    /// Whether SQLite writes over what is taken out of the database, and doesn't only forget
    /// where it was.
    pub(crate) fn overwrite_what_goes(&self, on: bool) -> Result<(), CoreError> {
        lock(&self.writer)
            .pragma_update(None, "secure_delete", on)
            .map_err(|e| name_folder(e.into(), &self.home.dir))
    }

    /// For what has to happen while nobody can change anything, and changes nothing in the
    /// database itself.
    pub(crate) fn while_nobody_writes<T>(
        &self,
        f: impl FnOnce(&Connection) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        f(&*self.to_save()?).map_err(|e| name_folder(e, &self.home.dir))
    }

    /// Writes the whole database anew, so that nothing is left in it of what was taken out.
    /// That goes into the log first, as every save does. Nobody can save meanwhile.
    ///
    /// SQLite changes nothing of what is in it (sqlite.org: lang_vacuum.html), so no history
    /// is needed.
    pub(crate) fn write_anew(&self, check: BeforePause<'_>) -> Result<(), CoreError> {
        let run = || {
            let writer = self.to_save()?;
            check()?;
            // SQLite builds the new one among its temporary things, and it is as large as the
            // old one.
            writer.pragma_update(None, "temp_store", "FILE")?;
            let done = check().and_then(|()| Ok(writer.execute_batch("VACUUM")?));
            // However it ended.
            writer.pragma_update(None, "temp_store", TEMPORARY)?;
            done
        };
        run().map_err(|e| name_folder(e, &self.home.dir))
    }

    /// Another connection that can only read, for work that would keep the
    /// others waiting. What it copies the database into is written safely.
    pub(crate) fn own_reader(&self) -> Result<Connection, CoreError> {
        let conn = open_reader(&self.home)?;
        write_safely(&conn)?;
        Ok(conn)
    }

    /// What the store's clock says.
    pub fn now(&self) -> Ms {
        self.clock.now()
    }

    /// Time awake and time including sleep. Neither clock can be set.
    pub fn elapsed(&self) -> (Ms, Ms) {
        self.clock.elapsed()
    }

    /// The store's clock, for another store that has to tell the same time.
    pub(crate) fn clock(&self) -> Arc<dyn Clock> {
        Arc::clone(&self.clock)
    }

    /// For looking only: changes go through `write`. Everything `f` asks sees
    /// the data as it was at one moment, whatever is saved meanwhile. A few can
    /// look at the same time, so nothing may count on being the only one.
    ///
    /// Don't call `read` or `write` from inside `f`: with enough others doing the
    /// same, a second `read` would wait for itself for ever. Inside a change,
    /// look through `tx.conn`.
    pub fn read<T>(
        &self,
        f: impl FnOnce(&Connection) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        self.readers
            .with(|reader| at_one_moment(reader, f))
            .map_err(|e| while_reading(e, &self.home.dir))
    }

    /// The same for checking a key. Never for anything that may take long.
    pub(crate) fn read_keys<T>(
        &self,
        f: impl FnOnce(&Connection) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        at_one_moment(&mut lock(&self.key_reader), f).map_err(|e| while_reading(e, &self.home.dir))
    }

    /// The connection that the next `read` uses, for tests that watch what it is
    /// asked. Nobody else can `read` meanwhile.
    #[cfg(feature = "testing")]
    pub fn with_reader<T>(
        &self,
        f: impl FnOnce(&mut Connection) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        let next = self.readers.take();
        let _others: Vec<Taken> = (1..LOOKS).map(|_| self.readers.take()).collect();
        let result = f(&mut lock(next.connection()));
        result.map_err(|e| while_reading(e, &self.home.dir))
    }

    /// The connection `write` uses, for tests that need to meddle with it. What
    /// is run here is outside any change, so it can't be saved.
    #[cfg(feature = "testing")]
    pub fn with_writer<T>(
        &self,
        f: impl FnOnce(&mut Connection) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        f(&mut lock(&self.writer)).map_err(|e| name_folder(e, &self.home.dir))
    }

    /// Makes one change: all of it, or none of it. `op` names the kind of
    /// request and `input` is everything the caller asked for. A request id
    /// repeated by the same actor with the same `op` and `input` gets the first
    /// reply back; with anything different it is refused.
    ///
    /// Never put a key or another secret in `input`.
    ///
    /// Don't call `read` or `write` from inside `f`: a second `write` would wait
    /// for itself for ever. Inside a change, look through `tx.conn`.
    pub fn write<T: Serialize + DeserializeOwned>(
        &self,
        ctx: &Ctx,
        op: &str,
        input: &impl Serialize,
        f: impl FnOnce(&Tx) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        let (result, news) = self.write_untold(ctx, op, input, f);
        // Here, where the writer is free again.
        self.news.tell(news);
        result
    }

    /// The same as `write`, but for the telling: whoever calls this gives what comes second
    /// to `News::tell`, whatever comes first. For a caller that holds a lock of its own
    /// around the change. Nobody who is told may have to wait for that one, so it is let go
    /// first.
    pub(crate) fn write_untold<T: Serialize + DeserializeOwned>(
        &self,
        ctx: &Ctx,
        op: &str,
        input: &impl Serialize,
        f: impl FnOnce(&Tx) -> Result<T, CoreError>,
    ) -> (Result<T, CoreError>, Option<i64>) {
        let mut news = None;
        let run = || {
            let asked = Asked {
                op,
                // Refuses anyone who may only look.
                actor: ctx.actor.author()?,
                input_hash: Sha256::digest(
                    serde_json::to_vec(input).map_err(|e| self.before_reply(ctx, e.into()))?,
                )
                .to_vec(),
            };
            self.transact(ctx, &asked, f, &mut news)
        };
        let result = run().map_err(|e| name_folder(e, &self.home.dir));
        (result, news)
    }

    /// The regular housekeeping, called every 30 seconds.
    pub fn tick(&self) -> Result<(), CoreError> {
        self.housekeeping()?;
        self.run_schedules()
    }

    /// The server saves its sign of life without waiting for scheduled issues.
    pub fn housekeeping(&self) -> Result<(), CoreError> {
        if self.work_stopped() {
            // Neither copy has to wait for the other to become writable.
            let _ = self.save_stop_file();
            self.save_stop(&Ctx {
                actor: Actor::Owner,
                ..SYSTEM
            })?;
        }
        self.save_doubted();
        // With the words of answers in chats that still wait, if there are any.
        self.save_words(true).map(|_| ())
    }

    /// Does the housekeeping, then `f`, and saves both. Nothing checks that `f`
    /// says what it changed in the history, so this is only for signs of life, which
    /// would bury the rest, and for notes that Nonlinear keeps for itself, such as which
    /// files were sent. Every other change goes through `write`.
    pub(crate) fn without_history<T>(
        &self,
        f: impl FnOnce(&Tx) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        let (value, news) = self.without_history_untold(f)?;
        self.news.tell(news);
        Ok(value)
    }

    /// Runs `f` inside one `BEGIN IMMEDIATE` transaction without running `housekeeping`
    /// first. Only for `go_back`, which must advance the restored database's numbers before
    /// `claims::catch_up` can write a `clock.gap` event.
    pub(crate) fn before_housekeeping<T>(
        &self,
        f: impl FnOnce(&Tx) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        let run = || {
            let mut conn = self.to_save()?;
            let transaction = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let shifts = RefCell::default();
            let tx = Tx::new(
                &transaction,
                &SYSTEM,
                self.now(),
                self.limits,
                &shifts,
                &self.work_gate,
            );
            let value = f(&tx)?;
            let news = self.commit(transaction, shifts.into_inner())?;
            Ok((value, news))
        };
        let (value, news) = run().map_err(|e| name_folder(e, &self.home.dir))?;
        self.news.tell(news);
        Ok(value)
    }

    /// The same as `without_history`, but for the telling, as `write_untold` is to `write`.
    pub(crate) fn without_history_untold<T>(
        &self,
        f: impl FnOnce(&Tx) -> Result<T, CoreError>,
    ) -> Result<(T, Option<i64>), CoreError> {
        let run = || {
            let mut conn = self.to_save()?;
            let transaction = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let shifts = RefCell::default();
            let mut tx = Tx::new(
                &transaction,
                &SYSTEM,
                self.now(),
                self.limits,
                &shifts,
                &self.work_gate,
            );
            let cutoff = self.permission_now();
            tx.permission_now = cutoff;
            housekeeping(&tx)?;
            let value = f(&tx)?;
            let news = self.commit(transaction, shifts.into_inner())?;
            self.expiry_saved(cutoff);
            Ok((value, news))
        };
        run().map_err(|e| name_folder(e, &self.home.dir))
    }

    /// Whether Nonlinear is stopping.
    pub(crate) fn is_stopping(&self) -> bool {
        self.stopping.load(Ordering::SeqCst)
    }

    /// Best-effort note to the database that never waits for a busy writer.
    pub(crate) fn try_without_history<T>(
        &self,
        f: impl FnOnce(&Tx) -> Result<T, CoreError>,
    ) -> Result<Option<T>, CoreError> {
        let Ok(mut conn) = self.writer.try_lock() else {
            return Ok(None);
        };
        if self.stopping.load(Ordering::SeqCst) || self.is_going_back() {
            return Ok(None);
        }
        let run = |conn: &mut Connection| {
            let transaction = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let shifts = RefCell::default();
            let tx = Tx::new(
                &transaction,
                &SYSTEM,
                self.now(),
                self.limits,
                &shifts,
                &self.work_gate,
            );
            let value = f(&tx)?;
            let news = self.commit(transaction, shifts.into_inner())?;
            Ok::<_, CoreError>((value, news))
        };
        conn.busy_timeout(Duration::from_millis(50))?;
        let outcome = run(&mut conn);
        let _ = conn.busy_timeout(BUSY_TIMEOUT);
        drop(conn);
        match outcome {
            Ok((value, news)) => {
                self.news.tell(news);
                Ok(Some(value))
            }
            Err(error) => Err(name_folder(error, &self.home.dir)),
        }
    }

    // Register under the writer lock, but never make the database wait for a disk.
    // The disk worker owns the grant even when the caller has already timed out.
    pub(crate) fn hold_docs_grant(
        &self,
        grant: crate::docs_folders::Grant,
    ) -> Result<Arc<crate::docs_folders::Grant>, CoreError> {
        let writer = self.to_save()?;
        self.takes_changes()?;
        if !grant.allowed(&writer)? {
            return Err(CoreError::Invalid(
                "The folder’s permissions changed. Open it again.".into(),
            ));
        }
        let grant = Arc::new(grant);
        let mut writes = self
            .docs_writes
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        writes.retain(|entry| entry.strong_count() > 0);
        writes.push(Arc::downgrade(&grant));
        Ok(grant)
    }

    /// The only way anything is saved. Gives back the number of the newest event, if
    /// there are new ones, for `News::tell` once the writer is free.
    fn commit(
        &self,
        transaction: Transaction,
        shifts: Vec<crate::brief::Shift>,
    ) -> rusqlite::Result<Option<i64>> {
        // Before it is saved, because nothing may fail after that.
        let newest = newest_event(&transaction)?;
        self.read.save(shifts, || {
            self.may_commit.store(true, Ordering::SeqCst);
            let committed = transaction.commit();
            self.may_commit.store(false, Ordering::SeqCst);
            committed
        })?;
        self.home.note_log();
        Ok(self.news.saved(newest))
    }

    /// Until the request number has been looked up, even a failure to begin
    /// tells us nothing about whether an earlier try succeeded.
    fn before_reply(&self, ctx: &Ctx, error: CoreError) -> CoreError {
        if ctx.request_id.is_some() {
            while_reading(name_folder(error, &self.home.dir), &self.home.dir)
        } else {
            error
        }
    }

    fn transact<T: Serialize + DeserializeOwned>(
        &self,
        ctx: &Ctx,
        asked: &Asked,
        f: impl FnOnce(&Tx) -> Result<T, CoreError>,
        news: &mut Option<i64>,
    ) -> Result<T, CoreError> {
        let mut conn = self.to_save()?;
        // Dropping either of these without committing, as a crash does, rolls back.
        let mut outer = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|e| self.before_reply(ctx, e.into()))?;
        // Before anything of theirs is saved or answered.
        crew::still_here(&outer, ctx.actor).map_err(|e| self.before_reply(ctx, e))?;
        let now = self.now();
        if let Some(reply) =
            earlier_reply(&outer, ctx, asked, now).map_err(|e| self.before_reply(ctx, e))?
        {
            // The change is known to have been made, even if a newer version
            // expects another form of the answer. Never repeat it or quote it.
            return serde_json::from_slice(&reply).map_err(|_| {
                CoreError::AlreadyDone(
                    "That was done already. The answer from then can't be read. \
                     Look at what is there now before doing anything else."
                        .into(),
                )
            });
        }
        // After that: whoever asks again for what was done hears what came of it.
        if ctx.actor != Actor::System {
            self.takes_changes()?;
        }
        if matches!(asked.op, "import" | "keep_raw") {
            // The header, then one frame per page up to the usual checkpoint.
            let page: i64 = outer.query_row("PRAGMA page_size", [], |r| r.get(0))?;
            self.home
                .room_in_log((32 + LONG_LOG * (24 + page)) as u64)?;
        }
        // Housekeeping is Nonlinear's own doing, whoever's request set it off.
        let shifts = RefCell::default();
        let cutoff = self.permission_now();
        let mut system = Tx::new(&outer, &SYSTEM, now, self.limits, &shifts, &self.work_gate);
        system.permission_now = cutoff;
        housekeeping(&system)?;
        // Asking is a sign of life, whatever the answer turns out to be.
        claims::asked(&Tx::new(
            &outer,
            ctx,
            now,
            self.limits,
            &shifts,
            &self.work_gate,
        ))?;

        let kept = shifts.borrow().len();
        let mut inner = outer.savepoint()?;
        let mut request = Tx::new(&inner, ctx, now, self.limits, &shifts, &self.work_gate);
        request.permission_now = cutoff;
        match change(&request, asked, f) {
            Ok(value) => {
                // This also covers indirect revocation through Trash or team membership.
                for grant in self
                    .docs_writes
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .iter()
                    .filter_map(std::sync::Weak::upgrade)
                {
                    if !grant.allowed(&inner)? {
                        return Err(CoreError::Invalid("A file in this folder is still being saved. Try again when it finishes.".into()));
                    }
                }
                inner.commit()?;
                let wake = Tx::new(&outer, &SYSTEM, now, self.limits, &shifts, &self.work_gate);
                let since = newest_event(&outer)?;
                crate::snooze::wake_due(&wake)?;
                if newest_event(&outer)? > since {
                    crate::bells::after_change(&wake, since)?;
                }
                *news = self.commit(outer, shifts.into_inner())?;
                self.expiry_saved(cutoff);
                Ok(value)
            }
            // Until the notice is saved, even the housekeeping would fill
            // the empty log that is the only sign of a loss.
            Err(error) if asked.op == "cut_off" && self.found.not_noted.is_some() => Err(error),
            Err(error) => {
                // Drop what this request did and keep what came before it. After
                // some errors SQLite has already dropped both. A failure here
                // drops both too, and the request's own error is the one to report.
                if !inner.is_autocommit() && inner.rollback().and_then(|()| inner.commit()).is_ok()
                {
                    shifts.borrow_mut().truncate(kept);
                    if let Ok(saved) = self.commit(outer, shifts.into_inner()) {
                        *news = saved;
                        self.expiry_saved(cutoff);
                    }
                }
                Err(error)
            }
        }
    }
}

thread_local! {
    static FOR_AGENT: Cell<bool> = const { Cell::new(false) };
}

/// Runs work for somebody who isn't a window. Its looks leave `FOR_WINDOWS` places free, so
/// that no window ever waits until the long looks of agents are over.
pub fn for_agent<T>(work: impl FnOnce() -> T) -> T {
    struct Before(bool);
    impl Drop for Before {
        fn drop(&mut self) {
            FOR_AGENT.set(self.0);
        }
    }
    let _before = Before(FOR_AGENT.replace(true));
    work()
}

/// The connections that look, all of them opened read-only, so looking can't
/// change anything. Each one is lent to one look at a time.
struct Readers {
    all: Vec<Mutex<Connection>>,
    /// The numbers of those that nobody has, the one that is lent next at the end.
    free: Mutex<Vec<usize>>,
    one_is_free: Condvar,
    /// The same for what runs in `for_agent`. One of each is woken, or an agent that can't
    /// take the last place could be the only one to hear of it.
    agents_too: Condvar,
}

impl Readers {
    fn open(home: &Home) -> Result<Readers, CoreError> {
        let open = || open_reader(home).map(Mutex::new);
        let all: Vec<_> = (0..LOOKS).map(|_| open()).collect::<Result<_, _>>()?;
        Ok(Readers {
            free: Mutex::new((0..all.len()).collect()),
            all,
            one_is_free: Condvar::new(),
            agents_too: Condvar::new(),
        })
    }

    /// Waits for the first one that is free, if none is.
    fn take(&self) -> Taken<'_> {
        let (left, news) = match FOR_AGENT.get() {
            true => (FOR_WINDOWS, &self.agents_too),
            false => (0, &self.one_is_free),
        };
        let mut free = self.free.lock().unwrap_or_else(PoisonError::into_inner);
        loop {
            if free.len() > left
                && let Some(number) = free.pop()
            {
                return Taken { of: self, number };
            }
            let woken = news.wait(free);
            free = woken.unwrap_or_else(PoisonError::into_inner);
        }
    }

    fn with<T>(&self, f: impl FnOnce(&mut Connection) -> T) -> T {
        let taken = self.take();
        f(&mut lock(taken.connection()))
    }
}

/// One that is lent, given back when this goes, also after a crash.
struct Taken<'a> {
    of: &'a Readers,
    number: usize,
}

impl Taken<'_> {
    fn connection(&self) -> &Mutex<Connection> {
        &self.of.all[self.number]
    }
}

impl Drop for Taken<'_> {
    fn drop(&mut self) {
        let mut free = self.of.free.lock().unwrap_or_else(PoisonError::into_inner);
        free.push(self.number);
        self.of.one_is_free.notify_one();
        self.of.agents_too.notify_one();
    }
}

fn at_one_moment<T>(
    reader: &mut Connection,
    f: impl FnOnce(&Connection) -> Result<T, CoreError>,
) -> Result<T, CoreError> {
    // Never committed: dropping it just lets go of that moment.
    let moment = reader.transaction_with_behavior(TransactionBehavior::Deferred)?;
    f(&moment)
}

/// The connection, if nobody is using it at this moment.
fn lock_now(conn: &Mutex<Connection>) -> Option<MutexGuard<'_, Connection>> {
    match conn.try_lock() {
        Ok(conn) => Some(conn),
        Err(TryLockError::Poisoned(conn)) => Some(conn.into_inner()),
        Err(TryLockError::WouldBlock) => None,
    }
}

fn lock(conn: &Mutex<Connection>) -> MutexGuard<'_, Connection> {
    // A crash in an earlier call already rolled it back, so the connection is sound.
    conn.lock().unwrap_or_else(PoisonError::into_inner)
}

/// What has to happen before any change. Time asleep is made up for first, so
/// that it can't end a claim. While a freshly opened backup hasn't been settled yet,
/// claims from that day aren't ended as "quiet": the restore ends them with its note.
/// Claims taken on after the start still expire normally.
fn housekeeping(tx: &Tx) -> Result<(), CoreError> {
    let pending = put_back::skip_claims_through(tx.conn)?;
    let since = newest_event(tx.conn)?;
    if pending.is_none() {
        crate::cycles::advance(tx, None)?;
    }
    crate::snooze::wake_due(tx)?;
    crate::permissions::expire(tx)?;
    crate::votes::end_due(tx)?;
    claims::catch_up(tx)?;
    match pending {
        Some(None) => Ok(()),
        Some(Some(through)) => claims::end_quiet_after(tx, through),
        None => {
            crate::resting::clock(tx)?;
            claims::end_quiet(tx)?;
            if newest_event(tx.conn)? > since {
                crate::bells::after_change(tx, since)?;
            }
            crate::bells::clock(tx)
        }
    }
}

fn earlier_reply(
    conn: &Connection,
    ctx: &Ctx,
    asked: &Asked,
    now: Ms,
) -> Result<Option<Vec<u8>>, CoreError> {
    let Some(id) = ctx.request_id else {
        return Ok(None);
    };
    let found: Option<(bool, Option<Vec<u8>>, Ms)> = conn
        .query_row(
            "SELECT actor = ?3 AND (reply IS NULL OR (op = ?2 AND input_hash = ?4)), CAST(reply AS BLOB), at
               FROM requests WHERE id = ?1",
            params![id.to_string(), asked.op, asked.actor, asked.input_hash],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?;
    match found {
        None => Ok(None),
        Some((true, None, at)) => Err(CoreError::AlreadyDone(format!(
            "That was done on {}. The answer is no longer kept. Look at what is there now.",
            crate::from_when(at, now)
        ))),
        Some((true, Some(reply), _)) if reply == GONE.as_bytes() => Err(CoreError::AlreadyDone(
            "That was done already, and it isn't done again. What was said about it then was \
             removed when the trash was emptied, so look at what is there now."
                .into(),
        )),
        Some((true, Some(reply), _)) => Ok(Some(reply)),
        Some(_) => Err(CoreError::Invalid(
            "That request id was already used for a different request.".into(),
        )),
    }
}

pub(crate) fn follow(tx: &Tx, history: i64) -> Result<(), CoreError> {
    // Upgrade tests write issues before automations existed. A missing table
    // there isn't a broken rule and mustn't create a notice in the old Inbox.
    #[cfg(test)]
    if !tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name='automations')",
        [],
        |row| row.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    // A broken rule must never take the caller's work or reply with it.
    let kept = tx.shifts.borrow().len();
    if let Err(error) = tx.try_record(|| crate::automations::follow(tx, history)) {
        tx.shifts.borrow_mut().truncate(kept);
        if tx.conn.is_autocommit() {
            return Err(error);
        }
        crate::asks::add_notice(
            tx,
            "Automations couldn’t run. Your change was saved. Check your team’s automations.",
        )?;
    }
    crate::bells::after_change(tx, history)
}

/// Runs the change, checks it left history, and remembers the reply.
fn change<T: Serialize>(
    tx: &Tx,
    asked: &Asked,
    f: impl FnOnce(&Tx) -> Result<T, CoreError>,
) -> Result<T, CoreError> {
    let before = tx.conn.total_changes();
    let history = newest_event(tx.conn)?;
    let without_event = std::cell::Cell::new(0);
    let call = Call {
        without_event: &without_event,
        op: asked.op,
        step: history + 1,
        undoes: None,
    };
    let tx = &Tx {
        call: Some(call),
        ..*tx
    };
    let outcome = f(tx);
    // After a full disk or a failing one, SQLite may have dropped everything
    // itself. Nothing run since can be saved, so this is a failure either way.
    if tx.conn.is_autocommit() {
        return Err(outcome.err().unwrap_or_else(|| {
            CoreError::Internal(
                "The database gave up on this change partway, so nothing was saved. \
                 Check that the disk has free space, then try again."
                    .into(),
            )
        }));
    }
    let value = outcome?;
    // Ask the table: a row the change added may have been rolled back since.
    if tx.conn.total_changes() > before + without_event.get() && newest_event(tx.conn)? <= history {
        return Err(CoreError::Internal(
            "A change was made without saying so in the history, so nothing was saved. \
             This is a bug in Nonlinear."
                .into(),
        ));
    }
    if newest_event(tx.conn)? > history {
        follow(tx, history)?;
    }
    if let Some(id) = tx.ctx.request_id {
        tx.conn.execute(
            "INSERT INTO requests(id, op, actor, input_hash, reply, at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                id.to_string(),
                asked.op,
                asked.actor,
                asked.input_hash,
                serde_json::to_string(&value)?,
                tx.now
            ],
        )?;
    }
    Ok(value)
}

/// The id of the latest history row, or 0. History is never removed, so it
/// only grows.
pub(crate) fn newest_event(conn: &Connection) -> rusqlite::Result<i64> {
    conn.query_row("SELECT coalesce(max(id), 0) FROM events", [], |row| {
        row.get(0)
    })
}

/// The connection that writes. Neither a save nor closing it puts anything from the log
/// into the database, until `Store::start_worked` allows it.
///
/// Otherwise either of them could fold a leftover log into the database, and closing
/// takes it away then. If the start is refused, that may be a newer version's database,
/// or not even the one that the log belongs to, and then the newest work would be gone
/// for good.
fn open_database(
    home: &Home,
    migrations: &[TableFile],
    now: Ms,
    chats: &OnceLock<i64>,
    found: &mut Found,
    keep_free: u64,
) -> Result<Connection, CoreError> {
    // If that fails, its connection is closed by now.
    open_and_upgrade(home, migrations, now, chats, found, keep_free)
        .map_err(|error| before_start::why_damaged(home, error))
}

fn open_and_upgrade(
    home: &Home,
    migrations: &[TableFile],
    now: Ms,
    chats: &OnceLock<i64>,
    found: &mut Found,
    keep_free: u64,
) -> Result<Connection, CoreError> {
    let database = home.database()?;
    let mut how = OpenFlags::default();
    if let Err(why) = home.may_begin() {
        if home.size(DATABASE)?.is_none() {
            return Err(why);
        }
        // It may go away right now, and SQLite would make a new one.
        how.remove(OpenFlags::SQLITE_OPEN_CREATE);
    }
    let mut conn = guarded::open(database, how)?;
    conn.busy_timeout(BUSY_TIMEOUT)?;
    fold_in_by_itself(&conn, false)?;

    // Look before writing anything: a newer database, or one of another shape, is left exactly
    // as it is.
    let version = known_version(&conn, home, migrations)?;
    if version == 0 {
        // Nonlinear gives it a number together with its first table.
        home.may_begin()?;
    }
    before_start::goes_by_its_own_log(&conn, home)?;

    // This comes first, so the copy below is written safely.
    write_safely(&conn)?;
    let upgrading = version > 0 && version < migrations.len();
    // A refused upgrade never gets to tell_cut_off. Keep the notice for the next start too.
    let missing_log = upgrading && !found.to_tell.is_empty();
    let warn = |error| {
        if !missing_log {
            return error;
        }
        name_folder(error, &home.dir)
            .at_the_start(&home.dir)
            .with_missing_log()
    };
    let finish = || {
        if upgrading {
            if let Some(needed) = crate::room::short_for_upgrade(&conn, &home.dir, keep_free)? {
                let message = format!(
                    "The database update hasn't started. Free up space on the disk with \
                     Nonlinear's data folder until about {needed} is free, then try again."
                );
                return Err(CantUse::UpgradeSpace {
                    needed,
                    missing_log,
                }
                .because(message));
            }
            copy_aside(&conn, home, version, sync_folder)?;
        }
        bring_up_to_date(&mut conn, migrations)?;
        // Putting a backup back can already change rows before the switch to WAL.
        conn.pragma_update(None, "foreign_keys", true)?;
        // One from before there was such a mark. Every other one has it by now.
        shape::note(&conn, &shape::mark_after(migrations)?)?;
        if version > 0 {
            put_back::note(&mut conn, &home.dir, now, chats, found)?;
        }

        let journal: String =
            conn.pragma_update_and_check(None, "journal_mode", "WAL", |row| row.get(0))?;
        if !journal.eq_ignore_ascii_case("wal") {
            return Err(CantUse::UnsafeDisk.because(about_path(
                "The disk with the folder below can't keep the database safe. Choose a folder on \
                 this computer.",
                &home.dir,
            )));
        }
        // Without this, INSERT OR REPLACE could overwrite history without firing its guard.
        conn.pragma_update(None, "recursive_triggers", true)?;
        conn.pragma_update(None, "temp_store", TEMPORARY)?;
        // SQLite makes the log only when it first reads or writes with one. From here
        // on it is there, and `Home` can note which file it is.
        conn.query_row("PRAGMA schema_version", [], |_| Ok(()))?;
        // Again, because a backup has had no log until now.
        before_start::goes_by_its_own_log(&conn, home)?;
        Ok(conn)
    };
    finish().map_err(warn)
}

/// The version of the database, which is refused if it is newer than the newest that is
/// known here, or if there is something else in it than the steps up to there have made.
pub(crate) fn known_version(
    conn: &Connection,
    home: &Home,
    steps: &[TableFile],
) -> Result<usize, CoreError> {
    let other_shape = || {
        CantUse::OtherShape.because(about_path(
            "The database in the folder below isn't built the way this version of Nonlinear \
             builds it, so Nonlinear doesn't start, and nothing was changed. A version from \
             before the first release made it, or another program changed it. Start the \
             Nonlinear that used it last, or restore a backup from before the change.",
            &home.dir,
        ))
    };
    let version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    let Ok(version) = usize::try_from(version) else {
        return Err(other_shape());
    };
    if version > steps.len() {
        return Err(CantUse::Newer.because(about_path(
            "The data in the folder below was saved by a newer version of Nonlinear. \
             Update Nonlinear to open it.",
            &home.dir,
        )));
    }
    if !shape::is_as_made(conn, version, steps)? {
        if version == 0 {
            home.may_begin()?;
        }
        return Err(other_shape());
    }
    Ok(version)
}

/// Says whether SQLite may put what is in the log into the database without being asked.
pub(crate) fn fold_in_by_itself(conn: &Connection, may: bool) -> rusqlite::Result<()> {
    let from = if may { LONG_LOG } else { 0 };
    conn.pragma_update(None, "wal_autocheckpoint", from)?;
    // Closing comes second, so that it still leaves the log alone if the first fails.
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, !may)?;
    Ok(())
}

/// Waits for the disk itself, so that a power cut can't undo what was saved.
fn write_safely(conn: &Connection) -> rusqlite::Result<()> {
    let waits = is_waited_for();
    conn.pragma_update(None, "synchronous", if waits { "FULL" } else { "OFF" })?;
    conn.pragma_update(None, "fullfsync", waits)
}

/// Another connection, which can only look. Opened after the upgrade and the
/// switch to WAL.
fn open_reader(home: &Home) -> Result<Connection, CoreError> {
    let conn = guarded::open(
        home.database()?,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )?;
    conn.busy_timeout(BUSY_TIMEOUT)?;
    Ok(conn)
}

/// Keeps a copy of the database as it was before an upgrade. An earlier copy is
/// never written over. If one of them has the same in it, that one is enough: an upgrade that
/// fails is tried again at every start, and would fill the disk.
fn copy_aside(
    conn: &Connection,
    home: &Home,
    version: usize,
    sync: fn(&Path) -> io::Result<()>,
) -> Result<(), CoreError> {
    let failed = |error: io::Error| CoreError::Internal(disk_words(&home.dir, &error));
    let mut copy = home.dir.join(format!("{BEFORE_UPGRADE}-{version}.db"));
    let mut number = 1;
    while copy.try_exists().map_err(failed)? {
        number += 1;
        copy = home
            .dir
            .join(format!("{BEFORE_UPGRADE}-{version}-{number}.db"));
    }
    // A file left under the old temporary name may belong to somebody else.
    let partial = before_start::unfinished(&home.dir, &[]).map_err(failed)?;
    copy_database(conn, partial.path(), &home.dir)?;
    if has_the_same(home, version, partial.path()).map_err(failed)? {
        // The previous start may have stopped just after giving it its name.
        return sync(&home.dir).map_err(failed);
    }
    partial
        .persist_noclobber(&copy)
        .map_err(|error| failed(error.error))?;
    sync(&home.dir).map_err(failed)?;
    if let Some(name) = copy.file_name().and_then(|name| name.to_str()) {
        crate::backup_opened::note_upgrade(&home.dir, name).map_err(failed)?;
    }
    Ok(())
}

/// Whether one of the copies from before an upgrade from this version is the same as this new
/// one, to the last byte.
fn has_the_same(home: &Home, version: usize, new: &Path) -> io::Result<bool> {
    let first = format!("{BEFORE_UPGRADE}-{version}.db");
    let more = format!("{BEFORE_UPGRADE}-{version}-");
    for entry in fs::read_dir(&home.dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let is_one = name
            .to_str()
            .is_some_and(|name| name == first || name.starts_with(&more) && name.ends_with(".db"));
        if is_one && entry.file_type()?.is_file() && before_start::is_the_same(&entry.path(), new) {
            return Ok(true);
        }
    }
    Ok(false)
}

/// How many such copies there are in a data folder. One that the owner made of a copy counts
/// too: it has the same in it.
pub(crate) fn how_many_aside(dir: &Path) -> usize {
    let is_one = |entry: &fs::DirEntry| {
        let name = entry.file_name();
        let name = name.to_str().is_some_and(|name| {
            name.strip_prefix(BEFORE_UPGRADE)
                .is_some_and(|rest| rest.starts_with('-') && rest.ends_with(".db"))
        });
        name && entry.file_type().is_ok_and(|kind| kind.is_file())
    };
    let entries = fs::read_dir(dir).into_iter().flatten().flatten();
    entries.filter(is_one).count()
}

/// Writes all of the database, as it is at one moment, into a file in `dir` that
/// doesn't exist yet or is empty. It is on the disk when this returns.
pub(crate) fn copy_database(conn: &Connection, to: &Path, dir: &Path) -> Result<(), CoreError> {
    let Some(name) = to.to_str() else {
        return Err(CoreError::Internal(about_path(
            "The folder below has a name Nonlinear can't use. Choose another.",
            dir,
        )));
    };
    conn.execute("VACUUM INTO ?1", [name])
        .map_err(|error| name_folder(error.into(), dir))?;
    File::open(to)
        .and_then(|file| wait_for_the_disk(&file))
        .map_err(|error| CoreError::Internal(disk_words(dir, &error)))
}

/// Gives what is in `dir` another name there. The new name is only safe from a
/// power cut once the folder is synced too.
pub(crate) fn rename_in(dir: &Path, from: &Path, to: &Path) -> io::Result<()> {
    fs::rename(from, to)?;
    sync_folder(dir)
}

/// Waits until the names in a folder are on the disk.
pub(crate) fn sync_folder(dir: &Path) -> io::Result<()> {
    wait_for_the_disk(&File::open(dir)?)
}

/// The newest version a database can have here.
pub(crate) fn newest_version() -> i64 {
    i64::try_from(MIGRATIONS.len()).unwrap_or(i64::MAX)
}

#[cfg(test)]
#[path = "upgrade_tests.rs"]
mod upgrade_tests;
