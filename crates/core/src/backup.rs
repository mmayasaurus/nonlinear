//! Backups: a snapshot of the database for each time, and the attachments of
//! all of them once. How one is made is in `backup_make.rs`, which ones stay is
//! in `backup_keep.rs`, and the second folder is in `backup_second.rs`.

use std::collections::btree_map::Entry;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError, TryLockError};

use rusqlite::Connection;

use crate::backup_files::{Lacking, tell_of_files};
use crate::backup_keep::{
    BACKUPS, no_longer_needed, snapshots_in, take_away_emptied, take_away_old,
};
use crate::backup_let_go::{BackupFolder, LetGo, Meddle, take_back};
use crate::backup_make::{DATABASE, Made, Order, copy_file, is_sound, make};
use crate::backup_needs::Known;
use crate::backup_notices::{
    self as notices, DAMAGED, FAILED, NO_SECOND, NOT_COPIED, UNREACHABLE, no_longer_applies, raise,
    told_otherwise, works_again,
};
use crate::backup_second::{Choice, is_there, kept_choice};
use crate::error::{ToGoBackTo, about_path, damaged, is_damaged};
use crate::files::{copy_kept, make_folder};
use crate::store::{SYSTEM, copy_database};
use crate::{CoreError, Moved, Ms, Snapshot, Store, Tx};

/// A second copy may take this long before the owner is told that its folder
/// can't be reached. A first copy to a slow disk does take hours.
const LATE: Ms = 3 * 60 * 60_000;

/// How many looks at the files of the backups are kept for whoever asks what came of them.
const KEPT_TO_TELL: usize = 32;

/// What the backups of this program are doing.
#[derive(Default)]
pub(crate) struct Running {
    /// Held by the one backup that may write in the data folder at a time.
    first: Mutex<()>,
    /// The folders of the second copies that are running, one for each, and when
    /// it was started. Without a time, its copying has ended and it only has to
    /// be told of. A disk may never answer, and that must stop neither the copies
    /// here nor those to a folder that is chosen instead.
    second: Mutex<BTreeMap<PathBuf, Option<Ms>>>,
    /// How many snapshots there have been.
    made: AtomicU64,
    /// What each copy of the database was found to need of the attached files.
    known: Known,
    /// What came of the looks at the files of the backups, until somebody asks.
    let_go: Mutex<Vec<LetGo>>,
}

impl Running {
    /// The place of the one second copy that may run in this folder at a time.
    /// Nothing if another one has it.
    fn begin(&self, folder: &Path, now: Ms) -> Option<Place<'_>> {
        match lock(&self.second).entry(folder.to_owned()) {
            Entry::Occupied(_) => None,
            Entry::Vacant(free) => {
                free.insert(Some(now));
                Some(Place {
                    running: self,
                    folder: folder.to_owned(),
                })
            }
        }
    }

    /// Whether the second copy that is running in this folder has been for too
    /// long.
    ///
    /// If it was started later than now, the clock went back. Then it counts as
    /// started now, or it wouldn't be late until the clock has caught up.
    fn is_late(&self, folder: &Path, now: Ms) -> bool {
        let mut second = lock(&self.second);
        let Some(Some(started)) = second.get_mut(folder) else {
            return false;
        };
        *started = now.min(*started);
        now.saturating_sub(*started) >= LATE
    }
}

/// Held by a second copy until it has been told of. It gives its folder back on
/// every way out, a crash included.
struct Place<'a> {
    running: &'a Running,
    folder: PathBuf,
}

impl Place<'_> {
    /// The copying has ended, whatever came of it, so nobody may call it late.
    fn has_ended(&self) {
        if let Some(started) = lock(&self.running.second).get_mut(&self.folder) {
            *started = None;
        }
    }
}

impl Drop for Place<'_> {
    fn drop(&mut self) {
        lock(&self.running.second).remove(&self.folder);
    }
}

/// What came of the second copy.
enum Second {
    /// No folder has been chosen for it.
    NotChosen,
    /// An earlier backup is still busy in this folder.
    Busy(PathBuf),
    Copied(Made),
    Failed(CoreError),
}

impl Store {
    /// Makes a snapshot, copies it to the second folder if there is one, and
    /// takes away the old ones that are no longer needed. Then looks at the attached files
    /// in both backup folders, see `let_go_of_files`. Nobody waits for it.
    ///
    /// Trouble with an attachment or with the second folder doesn't undo the
    /// snapshot. It is told in a notice, and is an error only if the notice
    /// can't be saved.
    ///
    /// The snapshot is made whatever the second folder's disk does. If that
    /// never answers, only the backup that asked it first waits.
    pub fn back_up(&self) -> Result<Snapshot, CoreError> {
        let made = self.back_up_only()?;
        self.let_go_of_files();
        Ok(made)
    }

    /// `back_up` without the look at the attached files at its end, for whoever has somebody
    /// waiting for the answer. That look can take minutes the first time after a start. So
    /// answer first, and call `let_go_of_files` then.
    pub fn back_up_only(&self) -> Result<Snapshot, CoreError> {
        self.back_up_in_steps(&|_| ())
    }

    /// Looks at the attached files in both backup folders: what no copy of the database needs
    /// any more is set aside, and goes for good a day later. `backup_let_go.rs` says how. A
    /// folder in which a backup is being written just now is left out, and so is one that
    /// isn't there. What came of it is kept for `take_let_go`.
    pub fn let_go_of_files(&self) {
        for went in self.look_at_the_files(&Meddle::NOT) {
            self.note_let_go(went);
        }
    }

    /// What the looks at the attached files since the last call came to, one for each look
    /// at a backup folder. For the log: none of it names a folder or a file.
    pub fn take_let_go(&self) -> Vec<LetGo> {
        std::mem::take(&mut *lock(&self.running.let_go))
    }

    /// `back_up`, for tests that need to meddle with what it lets go.
    #[cfg(feature = "testing")]
    pub fn back_up_meddled(&self, meddle: &Meddle) -> Result<Snapshot, CoreError> {
        let made = self.back_up_only()?;
        for went in self.look_at_the_files(meddle) {
            self.note_let_go(went);
        }
        Ok(made)
    }

    /// `let_go_of_files`, which gives back what came of it.
    #[cfg(feature = "testing")]
    pub fn let_go_now(&self) -> Vec<LetGo> {
        self.look_at_the_files(&Meddle::NOT)
    }

    /// `let_go_now`, for tests that need to meddle with it.
    #[cfg(feature = "testing")]
    pub fn let_go_with(&self, meddle: &Meddle) -> Vec<LetGo> {
        self.look_at_the_files(meddle)
    }

    /// `back_up`, for tests that need to meddle with it. `written` is given the
    /// folder of each copy once it is written, before it is checked.
    #[cfg(feature = "testing")]
    pub fn back_up_with(&self, written: impl Fn(&Path)) -> Result<Snapshot, CoreError> {
        let made = self.back_up_in_steps(&written)?;
        self.let_go_of_files();
        Ok(made)
    }

    /// The snapshots in the data folder, newest first.
    pub fn snapshots(&self) -> Result<Vec<Snapshot>, CoreError> {
        snapshots_in(&self.backups())
    }

    /// Whether there is a backup already. Nobody may be told that there are
    /// earlier ones without asking this.
    pub fn has_a_backup(&self) -> bool {
        self.snapshots().is_ok_and(|all| !all.is_empty())
    }

    pub(crate) fn backups(&self) -> PathBuf {
        self.dir().join(BACKUPS)
    }

    fn back_up_in_steps(&self, written: &dyn Fn(&Path)) -> Result<Snapshot, CoreError> {
        let now = self.now();
        let (made, number) = self.first_step(now, written)?;
        self.second_step(&made, number, now, written)?;
        Ok(made.snapshot)
    }

    /// One look at the files of each backup folder, each while no backup is written there.
    fn look_at_the_files(&self, meddle: &Meddle) -> Vec<LetGo> {
        let mut all = Vec::new();
        all.extend(self.let_go_in_the_first(meddle));
        // A second folder that isn't there, as on a disk that isn't connected, is left alone
        // and tried again after the next backup. And one in which a copy is still being
        // written has that copy's place taken.
        let second = self.second_choice().ok().and_then(|choice| choice.folder);
        if let Some(top) = second.filter(|top| is_there(top))
            && let Some(_place) = self.running.begin(&top, self.now())
        {
            let known = &self.running.known;
            all.push(self.let_go_in(BackupFolder::Second, &top, known, meddle));
        }
        all
    }

    /// Keeps what came of a look at the files until somebody asks. If nobody ever does, only
    /// the newest ones stay.
    fn note_let_go(&self, went: LetGo) {
        let mut all = lock(&self.running.let_go);
        if all.len() >= KEPT_TO_TELL {
            all.remove(0);
        }
        all.push(went);
    }

    /// Looks at the files of the backups in the data folder, unless a backup is being written
    /// there just now. That one looks itself when it is done.
    fn let_go_in_the_first(&self, meddle: &Meddle) -> Option<LetGo> {
        let (top, known) = (self.backups(), &self.running.known);
        // Before the lock. The first time after a start every copy of the database is read
        // whole, which can take minutes, and nobody who wants a backup should wait for that.
        self.read_ahead(&top, known, meddle);
        let _only_one = hold(&self.running.first)?;
        Some(self.let_go_in(BackupFolder::First, &top, known, meddle))
    }

    /// Makes the first copy and tells what came of it. Gives it back with its
    /// number, which is higher than that of any earlier one.
    ///
    /// Both while no other backup may, so that what is told last is about the
    /// last one. Telling waits for the store's writer. Nobody who has that waits
    /// for this lock, so it can't take for ever.
    fn first_step(&self, now: Ms, written: &dyn Fn(&Path)) -> Result<(Made, u64), CoreError> {
        let Some(_only_one) = hold(&self.running.first) else {
            return Err(CoreError::Invalid(
                "A backup is already running. Wait until it's done, then try again.".into(),
            ));
        };
        let made = match self.first_copy(now, written) {
            Ok(made) => made,
            Err(error) => {
                // Whatever went wrong, it was no fault of the disk then.
                self.still_in_place()?;
                // If this can't be saved either, the first error says more.
                let _ = self.tell_failed(is_damaged(&error));
                return Err(error);
            }
        };
        let number = self.running.made.fetch_add(1, Ordering::SeqCst) + 1;
        // If this can't be saved, the next one tries again.
        let _ = self.write(&SYSTEM, "backup.made", &(), |tx| {
            works_again(tx, &FAILED)?;
            works_again(tx, &DAMAGED)
        });
        Ok((made, number))
    }

    /// Makes the second copy, if a folder is chosen for it, and tells what came
    /// of that and of the attachments.
    fn second_step(
        &self,
        first: &Made,
        number: u64,
        now: Ms,
        written: &dyn Fn(&Path),
    ) -> Result<(), CoreError> {
        let choice = match self.second_choice() {
            Ok(choice) => choice,
            Err(error) => return self.tell(first, number, now, None, Second::Failed(error)),
        };
        let Some(top) = &choice.folder else {
            return self.tell(first, number, now, Some(&choice), Second::NotChosen);
        };
        // Before anything asks that disk. If it never answers, an earlier backup
        // is still waiting for it, and this one must not start to.
        let place = self.running.begin(top, now);
        let second = if place.is_some() {
            self.second_copy(top, first, now, written)
        } else {
            Second::Busy(top.clone())
        };
        // The same here: it was no fault of the second folder.
        if matches!(second, Second::Failed(_)) && !self.may_go_on() {
            return Ok(());
        }
        if let Some(place) = &place {
            // Before it is told, or another backup could say that it's late after
            // this one has said how it went.
            place.has_ended();
        }
        // And its place only goes back after that, so that no later copy in this
        // folder is told of first.
        self.tell(first, number, now, Some(&choice), second)
    }

    /// Refuses once the data folder isn't the one that was opened any more. What
    /// is made in it goes by its path, and that leads into another one then, which
    /// has backups of its own.
    fn still_in_place(&self) -> Result<(), CoreError> {
        self.moved()
            .map_or(Ok(()), |moved| Err(self.doesnt_count(moved)))
    }

    /// Whether anything more is done once a backup has its name. It counts then, because all
    /// that was saved before is in it, so this is no trouble with the backup. The next one
    /// does the rest, and the server says itself what was moved.
    fn may_go_on(&self) -> bool {
        self.moved().is_none()
    }

    fn doesnt_count(&self, moved: Moved) -> CoreError {
        let said = match moved {
            Moved::Folder => {
                "The data folder below, or the database in it, was moved or replaced during the \
                 backup, so this backup doesn't count. Put back what was there, start Nonlinear \
                 again, then back up again."
                    .into()
            }
            Moved::Log => format!(
                "The file nonlinear.db-wal in the data folder below, where the newest work is \
                 kept, was moved or replaced during the backup, so this backup doesn't count. The \
                 server {}. {}",
                Moved::Log.then(),
                Moved::Log.advice()
            ),
        };
        CoreError::Internal(about_path(&said, self.dir()))
    }

    fn first_copy(&self, now: Ms, written: &dyn Fn(&Path)) -> Result<Made, CoreError> {
        // Before anything is opened by its path.
        self.still_in_place()?;
        // Neither of the store's own connections, or everyone would wait.
        let conn = self.own_reader()?;
        // First of all. A copy of a damaged database has only what could still be
        // read, and nothing about the copy shows that. It would count, and push
        // out a good one.
        if !is_sound(&conn)? {
            return Err(damaged());
        }
        let made = self.copy_checked(&conn, now, written)?;
        self.clear_own(now, &made.snapshot.dir);
        Ok(made)
    }

    /// Copies the database that `conn` has open, once that is known to be sound.
    fn copy_checked(
        &self,
        conn: &Connection,
        now: Ms,
        written: &dyn Fn(&Path),
    ) -> Result<Made, CoreError> {
        // Checking a large one takes long.
        self.still_in_place()?;
        let top = self.backups();
        make_folder(self.dir(), &top)?;
        let order = Order {
            top: &top,
            now,
            // What was set aside there comes back, if the data folder doesn't have it.
            fetch: &|sha| Ok(copy_kept(self.dir(), &top, sha)? || take_back(&top, sha)),
            doubted: &Lacking::of(conn)?.all(),
            version: conn.query_row("PRAGMA user_version", [], |row| row.get(0))?,
            may_count: &|| self.still_in_place(),
        };
        make(&order, |db| copy_database(conn, db, &top), written)
    }

    /// Clears the old ones among the first copies, now that `made` counts.
    fn clear_own(&self, now: Ms, made: &Path) {
        if self.may_go_on() {
            clear_old(&self.backups(), now, made);
        }
    }

    /// Copies the snapshot that was just checked to the second folder.
    fn second_copy(&self, top: &Path, first: &Made, now: Ms, written: &dyn Fn(&Path)) -> Second {
        if !is_there(top) {
            return Second::Failed(CoreError::Invalid(UNREACHABLE.text()));
        }
        let order = Order {
            top,
            now,
            version: first.version,
            // The first copy just looked in vain for the ones it lacks.
            // And what was set aside there comes back, if nothing else has it.
            fetch: &|sha| {
                let fetched = !first.missing.contains(sha) && self.fetch_for_second(top, sha)?;
                Ok(fetched || take_back(top, sha))
            },
            doubted: &self.read(Lacking::of).unwrap_or_default().all(),
            // What it is copied from goes by its path in the data folder.
            may_count: &|| self.still_in_place(),
        };
        let from = first.snapshot.dir.join(DATABASE);
        match make(&order, |db| copy_file(&from, db, top), written) {
            Ok(made) => {
                clear_old(top, now, &made.snapshot.dir);
                Second::Copied(made)
            }
            Err(error) => Second::Failed(error),
        }
    }

    /// Does something in the first backup folder that no other backup may meet.
    /// Waits for one that is running there.
    pub(crate) fn while_no_first_copy(&self, work: impl FnOnce()) {
        let _only_one = lock(&self.running.first);
        work();
    }

    /// Tells the owner that there is no new backup, and what to do about it.
    fn tell_failed(&self, database_damaged: bool) -> Result<(), CoreError> {
        // Before the change, because it looks at the disk.
        let there = ToGoBackTo::found_in(self.dir());
        let (about, other, text) = if database_damaged {
            (&DAMAGED, &FAILED, notices::damaged(there))
        } else {
            (&FAILED, &DAMAGED, FAILED.with_earlier(there.backup))
        };
        self.write(&SYSTEM, "backup.failed", &(), |tx| {
            told_otherwise(tx, other)?;
            raise(tx, about, &text)
        })
    }

    /// Tells the owner what came of the attachments and of the second copy of a
    /// backup that counts, and closes the notices about what is right again.
    /// `choice` is what was chosen for the second copy, if that could be read.
    ///
    /// All that can change meanwhile is looked at inside the change, because
    /// nothing else can be told until that is saved.
    fn tell(
        &self,
        first: &Made,
        number: u64,
        now: Ms,
        choice: Option<&Choice>,
        second: Second,
    ) -> Result<(), CoreError> {
        let told = self.write(&SYSTEM, "backup.told", &(), |tx| {
            // Another choice has closed what was open about the one before. What
            // came of that concerns nobody any more, and the next backup speaks
            // for the new one.
            let chosen = kept_choice(tx.conn)?;
            let concerns = choice.map_or(chosen.is_some(), |choice| choice.kept == chosen);
            let none = BTreeSet::new();
            let missing_there = match &second {
                Second::Copied(made) if concerns => Some(&made.missing),
                Second::Busy(_) | Second::Failed(_) if concerns => None,
                _ => Some(&none),
            };
            // A newer one knows better about the attachments.
            if self.running.made.load(Ordering::SeqCst) == number {
                tell_of_files(tx, &first.missing, missing_there)?;
            }
            if concerns {
                self.tell_of_second(tx, &second, now)?;
            }
            Ok(())
        });
        if told.is_ok() {
            return Ok(());
        }
        // Nobody would hear of the trouble, so it is given back instead.
        match second {
            Second::Failed(error) => Err(error),
            Second::Busy(folder) if self.running.is_late(&folder, now) => {
                Err(CoreError::Invalid(UNREACHABLE.text()))
            }
            Second::Copied(made) if !made.missing.is_empty() => {
                Err(CoreError::Internal(NOT_COPIED.text()))
            }
            _ if !first.missing.is_empty() => Err(CoreError::Internal(NOT_COPIED.text())),
            // The backup is fine, and the next one tries to say the rest again.
            _ => Ok(()),
        }
    }

    fn tell_of_second(&self, tx: &Tx, second: &Second, now: Ms) -> Result<(), CoreError> {
        if !matches!(second, Second::NotChosen) {
            // Choosing a folder closes it, and nothing raises it after that. But
            // if one is there all the same, nothing else would ever close it.
            no_longer_applies(tx, &NO_SECOND)?;
        }
        match second {
            Second::NotChosen => {
                no_longer_applies(tx, &UNREACHABLE)?;
                raise(tx, &NO_SECOND, &NO_SECOND.text())
            }
            // It may only be slow, and says itself what came of it.
            Second::Busy(folder) if !self.running.is_late(folder, now) => Ok(()),
            Second::Copied(_) => works_again(tx, &UNREACHABLE),
            Second::Busy(_) | Second::Failed(_) => raise(tx, &UNREACHABLE, &UNREACHABLE.text()),
        }
    }
}

/// Takes away the snapshots in a backup folder whose time is up. Only for after
/// a new one counts. What can't be listed or removed stays, and is tried again
/// after the next backup.
fn clear_old(top: &Path, now: Ms, made: &Path) {
    if let Ok(all) = snapshots_in(top) {
        let times: Vec<Ms> = all.iter().map(|snapshot| snapshot.at).collect();
        take_away_old(&all, made, &no_longer_needed(&times, now));
    }
    take_away_emptied(top, now, made);
}

fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Holds a lock if nothing else does.
fn hold(lock: &Mutex<()>) -> Option<MutexGuard<'_, ()>> {
    match lock.try_lock() {
        Ok(held) => Some(held),
        // A crash in an earlier backup left nothing in here to be wrong.
        Err(TryLockError::Poisoned(held)) => Some(held.into_inner()),
        Err(TryLockError::WouldBlock) => None,
    }
}

#[cfg(test)]
#[path = "backup_tests.rs"]
mod backup_tests;
