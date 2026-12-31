//! Backups: a snapshot of the database for each time, and the attachments of
//! all of them once. How one is made is in `backup_make.rs`, which ones stay is
//! in `backup_keep.rs`, and the second folder is in `backup_second.rs`.

use std::collections::btree_map::Entry;
use std::collections::{BTreeMap, BTreeSet};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError, RwLock, TryLockError};
use std::time::Instant;

use rusqlite::{Connection, OptionalExtension, params};

use crate::backup_files::{
    Lacking, Mended, READ_BUDGET, ReadParts, load_doubted, note_doubted, tell_of_files,
};
use crate::backup_keep::{
    BACKUPS, no_longer_needed, snapshots_in, take_away_emptied, take_away_old, time_and_number,
    waits_for_the_clock,
};
use crate::backup_known::SECOND_COPIED;
use crate::backup_let_go::{BackupFolder, LetGo, Meddle, take_back};
use crate::backup_make::{DATABASE, Made, Order, copy_file, is_sound, make};
use crate::backup_needs::Known;
use crate::backup_notices::{
    self as notices, DAMAGED, DAY, FAILED, JUMPED, LookedThere, NO_SECOND, NOT_COPIED, SILENT,
    UNREACHABLE, no_longer_applies, raise, told_otherwise, works_again,
};
use crate::backup_second::{Choice, explain, is_there, kept_choice};
use crate::disk_look::{ask_disk, ask_patiently};
use crate::error::{ToGoBackTo, about_path, damaged, is_damaged};
use crate::files::{Stamp, can_be_looked_into, copy_kept_while, make_folder};
use crate::store::{SYSTEM, copy_database};
use crate::{CoreError, Moved, Ms, Snapshot, Store, Tx};

/// A second copy may take this long before the owner is told that its folder
/// can't be reached. A first copy to a slow disk does take hours.
const LATE: Ms = 3 * 60 * 60_000;

pub(crate) const ALREADY_RUNNING: &str =
    "A backup is already running. Wait until it's done, then try again.";

/// How many looks at the files of the backups are kept for whoever asks what came of them.
const KEPT_TO_TELL: usize = 32;

/// What the backups of this program are doing.
#[derive(Default)]
pub(crate) struct Running {
    /// Held by the one backup that may write in the data folder at a time, and by its look
    /// at the files there (`backup_let_go.rs`).
    ///
    /// Going back takes this lock for the backup of now. Once the pause starts, no
    /// cleanup can take a turn after it, even one that began reading the backups earlier.
    first: Mutex<()>,
    /// The folder was taken between the server's check and the start of a backup.
    retry: AtomicBool,
    /// The folders of the second copies that are running, one for each, and when
    /// it was started. Without a time, its copying has ended and it only has to
    /// be told of. A disk may never answer, and that must stop neither the copies
    /// here nor those to a folder that is chosen instead.
    second: Mutex<BTreeMap<PathBuf, Option<Ms>>>,
    /// Reading the second disk can keep the store open too. Other backups can still
    /// use that disk until the cleanup starts moving files.
    reading_second: RwLock<()>,
    /// How many snapshots there have been.
    made: AtomicU64,
    /// What each copy of the database was found to need of the attached files.
    known: Known,
    /// What came of the looks at the files of the backups, until somebody asks.
    let_go: Mutex<Vec<LetGo>>,
    /// What came of the last look at each backup folder, for the list of the trash.
    last_look: Mutex<BTreeMap<BackupFolder, LetGo>>,
    /// Why the last backup of this run didn't work, in its own words. Nothing if it did, or
    /// if none was tried yet.
    failed: Mutex<Option<String>>,
    /// Backups needed for going back or still being copied to the second folder.
    /// Neither folder lets them go meanwhile.
    held: Mutex<Vec<Ms>>,
    /// Damaged files noticed when somebody tried to read or attach them, until that is saved.
    doubted: Mutex<BTreeSet<String>>,
    /// Live files already read for a download. Backups always check for themselves.
    whole: Mutex<BTreeMap<String, Stamp>>,
    /// Files that a backup is putting back just now.
    mending: Mutex<BTreeSet<String>>,
    /// Files already put back on disk whose notice has not been saved yet.
    mended: Mutex<Mended>,
    /// Held while saving the notice for `mended`, always taken before the store's writer.
    telling_mended: Mutex<()>,
    /// A second folder was chosen, and no backup has begun since that will copy there.
    pub(crate) wants_second: AtomicBool,
}

/// Keeps backups from being taken away for as long as this is there.
pub(crate) struct Held<'a> {
    running: &'a Running,
    times: Vec<Ms>,
}

impl Held<'_> {
    /// Keeps the backup of this time as well.
    pub(crate) fn also(&mut self, at: Ms) {
        lock(&self.running.held).push(at);
        self.times.push(at);
    }
}

impl Drop for Held<'_> {
    fn drop(&mut self) {
        let mut held = lock(&self.running.held);
        for at in &self.times {
            if let Some(place) = held.iter().position(|one| one == at) {
                held.swap_remove(place);
            }
        }
    }
}

/// As long as this is there, a backup is putting these files back.
pub(crate) struct Mending<'a> {
    running: &'a Running,
    these: BTreeSet<String>,
}

impl Drop for Mending<'_> {
    fn drop(&mut self) {
        lock(&self.running.mending).retain(|sha| !self.these.contains(sha));
    }
}

impl Running {
    pub(crate) fn forget_second_look(&self) {
        lock(&self.last_look).remove(&BackupFolder::Second);
    }

    pub(crate) fn has_a_second(&self) -> bool {
        self.reading_second.try_write().is_err() || !lock(&self.second).is_empty()
    }

    /// Whether a backup has the first backup folder now.
    pub(crate) fn is_busy(&self) -> bool {
        matches!(self.first.try_lock(), Err(TryLockError::WouldBlock))
    }

    #[cfg(feature = "testing")]
    pub(crate) fn hold_the_first(&self) -> MutexGuard<'_, ()> {
        lock(&self.first)
    }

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
    /// The folder isn't there: its disk is away. That is told only once the newest copy is
    /// more than a day old, because a disk that goes along every day comes back every day.
    Away,
    /// Its disk doesn't answer.
    Silent,
    Copied(Made),
    Failed(CoreError),
}

impl Store {
    /// A refused backup hasn't used this hour's turn. Only retry once the folder is free.
    pub fn take_backup_retry(&self) -> bool {
        self.running.retry.swap(false, Ordering::SeqCst)
    }

    /// Makes a snapshot, copies it to the second folder if there is one, and
    /// takes away the old ones that are no longer needed. Nobody waits for it.
    ///
    /// Trouble with an attachment or with the second folder doesn't undo the
    /// snapshot. It is told in a notice, and is an error only if the notice
    /// can't be saved.
    ///
    /// The snapshot is made whatever the second folder's disk does. If that
    /// never answers, only the backup that asked it first waits.
    pub fn back_up(&self) -> Result<Snapshot, CoreError> {
        self.back_up_with_cleanup(|| self.may_go_on() && self.takes_changes().is_ok())
    }

    /// Makes the backup as usual. Only the look at what can go may stop between files.
    pub fn back_up_with_cleanup(
        &self,
        keep_going: impl Fn() -> bool,
    ) -> Result<Snapshot, CoreError> {
        // Once interrupted, never resume with what was read before the pause.
        let stopped = std::cell::Cell::new(false);
        let more = || {
            stopped.set(stopped.get() || !keep_going());
            !stopped.get()
        };
        self.back_up_in_steps(
            &|_| (),
            &Meddle {
                keep_going: &more,
                ..Meddle::NOT
            },
        )
    }

    /// What the backups since the last call did with the attached files that no copy of the
    /// database needs any more, one for each look at a backup folder. For the log: none of
    /// it names a folder or a file.
    pub fn take_let_go(&self) -> Vec<LetGo> {
        std::mem::take(&mut *lock(&self.running.let_go))
    }

    /// Why files may stay in the backups longer than the day that the trash names, by the
    /// last look at each backup folder since this start: what stands in the way, by its name
    /// in its folder, and what to do about it. Empty if nothing does, or if no backup has
    /// looked yet.
    pub fn files_may_stay_longer(&self) -> Vec<String> {
        let last = lock(&self.running.last_look);
        let said = last.values().filter_map(|went| went.for_the_owner.clone());
        said.collect()
    }

    /// `back_up`, for tests that need to meddle with what it lets go.
    #[cfg(feature = "testing")]
    pub fn back_up_meddled(&self, meddle: &Meddle) -> Result<Snapshot, CoreError> {
        self.back_up_in_steps(&|_| (), meddle)
    }

    /// Looks at the files of both backup folders now, as a backup does at its end, and gives
    /// back what came of it. A folder in which a backup is being written is left out.
    #[cfg(feature = "testing")]
    pub fn let_go_now(&self) -> Vec<LetGo> {
        self.let_go_with(&Meddle::NOT)
    }

    /// `let_go_now`, for tests that need to meddle with it.
    #[cfg(feature = "testing")]
    pub fn let_go_with(&self, meddle: &Meddle) -> Vec<LetGo> {
        let mut all = Vec::new();
        all.extend(self.let_go_in_the_first(meddle));
        if self.is_going_back() {
            return all;
        }
        let second = self.second_choice().ok().and_then(|choice| choice.folder);
        if let Some(top) = second.filter(|top| crate::backup_second::is_there(top)) {
            all.extend(self.let_go_in_the_second(&top, meddle));
        }
        all
    }

    /// `back_up`, for tests that need to meddle with it. `written` is given the
    /// folder of each copy once it is written, before it is checked.
    #[cfg(feature = "testing")]
    pub fn back_up_with(&self, written: impl Fn(&Path)) -> Result<Snapshot, CoreError> {
        self.back_up_in_steps(&written, &Meddle::NOT)
    }

    /// Keeps the backup of this time from being taken away by the rules, in both folders,
    /// until what this gives back is dropped. A backup that is clearing the data folder's
    /// backups at this moment finishes first, so whoever looks the backup up after this
    /// finds what stays.
    pub(crate) fn hold_backup(&self, at: Ms) -> Held<'_> {
        let mut held = Held {
            running: &self.running,
            times: Vec::new(),
        };
        held.also(at);
        held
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

    /// Why the last backup since this start didn't work, in its own words, which name the
    /// real cause. Nothing if it worked, or if none was tried yet.
    pub fn why_the_last_backup_failed(&self) -> Option<String> {
        lock(&self.running.failed).clone()
    }

    /// No thread of the old server may still hold the data folder at the exchange.
    pub(crate) fn backup_of_now(&self) -> Result<Made, CoreError> {
        self.begin_backup(self.now(), &|_| ())
            .map(|(made, _, _)| made)
    }

    /// The new server can copy the backup from just before the exchange. Only
    /// the original choice may receive it, and only a listed backup is read.
    pub fn copy_after_going_back(
        &self,
        snapshot: Snapshot,
        folder: &Path,
    ) -> Result<Snapshot, CoreError> {
        self.copy_after_in_steps(snapshot, folder, &|_| ())
    }

    #[cfg(feature = "testing")]
    pub fn copy_after_going_back_with(
        &self,
        snapshot: Snapshot,
        folder: &Path,
        written: impl Fn(&Path),
    ) -> Result<Snapshot, CoreError> {
        self.copy_after_in_steps(snapshot, folder, &written)
    }

    fn copy_after_in_steps(
        &self,
        snapshot: Snapshot,
        folder: &Path,
        written: &dyn Fn(&Path),
    ) -> Result<Snapshot, CoreError> {
        let refused = |why, advice| {
            self.write(&SYSTEM, "backup.told", &(), |tx| {
                notices::missed_second(tx, time_and_number(&snapshot), advice)
            })?;
            Err(why)
        };
        let choice = match self.second_choice() {
            Ok(choice) => choice,
            Err(why) => return refused(why, "Check your backup locations."),
        };
        if choice.folder.as_deref() != Some(folder) {
            let reason = "The second folder changed. Check your backup locations.";
            return refused(CoreError::Invalid(reason.into()), reason);
        }
        let _held = self.hold_backup(snapshot.at);
        let check = "Check the backups in the previous folder.";
        let listed = match self.snapshots() {
            Ok(all) => all,
            Err(why) => return refused(why, check),
        };
        if !listed.contains(&snapshot) {
            return refused(
                CoreError::NotFound(
                    "The backup to copy is missing. Check the previous folder.".into(),
                ),
                check,
            );
        }
        let Some(checked) = crate::backup_make::Checked::open(&snapshot.dir.join(DATABASE)) else {
            return refused(damaged(), check);
        };
        let mut first = Made {
            snapshot,
            version: checked.version,
            missing: BTreeSet::new(),
            mend: BTreeSet::new(),
            mend_why: None,
            is_usable: true,
            read_parts: Vec::new(),
            checked_doubted: BTreeSet::new(),
        };
        drop(checked);
        let at = first.snapshot.at;
        self.copy_to_choice(&mut first, None, at, written, choice, None)?;
        Ok(first.snapshot)
    }

    fn begin_backup(
        &self,
        now: Ms,
        written: &dyn Fn(&Path),
    ) -> Result<(Made, u64, Held<'_>), CoreError> {
        let Some(_only_one) = hold(&self.running.first) else {
            self.running.retry.store(true, Ordering::SeqCst);
            return Err(CoreError::Invalid(ALREADY_RUNNING.into()));
        };
        self.running.retry.store(false, Ordering::SeqCst);
        // If this one fails, the next hour's is soon enough. One that was refused above hasn't
        // begun, so the folder still waits.
        self.running.wants_second.store(false, Ordering::SeqCst);
        let first = self.first_step(now, written);
        *lock(&self.running.failed) = first.as_ref().err().map(ToString::to_string);
        let (made, number) = first?;
        // Before the next backup can clear this one and set its files aside.
        let held = self.hold_backup(made.snapshot.at);
        Ok((made, number, held))
    }

    fn back_up_in_steps(
        &self,
        written: &dyn Fn(&Path),
        meddle: &Meddle,
    ) -> Result<Snapshot, CoreError> {
        let now = self.now();
        let (mut made, number, held) = self.begin_backup(now, written)?;
        self.second_step(&mut made, number, now, written, meddle)?;
        drop(held);
        // Last of all, so that it holds up neither the copies nor what is told of them.
        if let Some(went) = self.let_go_in_the_first(meddle) {
            self.note_let_go(went, None);
        }
        Ok(made.snapshot)
    }

    /// Keeps what came of a look at the files until somebody asks. If nobody ever does, only
    /// the newest ones stay.
    fn note_let_go(&self, mut went: LetGo, choice: Option<&Choice>) {
        if went.complete {
            let mut remember = |last: &mut BTreeMap<BackupFolder, LetGo>| {
                went.after(last.get(&went.folder));
                last.insert(went.folder, went.clone());
            };
            if let Some(choice) = choice {
                // Check under the same lock that clears the old warning. A disk
                // that answered late can't speak for the new folder.
                let _ = self.read(|conn| {
                    let mut last = lock(&self.running.last_look);
                    if kept_choice(conn)? == choice.kept {
                        remember(&mut last);
                    }
                    Ok(())
                });
            } else {
                remember(&mut lock(&self.running.last_look));
            }
        }
        let mut all = lock(&self.running.let_go);
        if all.len() >= KEPT_TO_TELL {
            all.remove(0);
        }
        all.push(went);
    }

    /// Looks at the files of the backups in the data folder, unless a backup is being written
    /// there just now. That one looks itself when it is done.
    fn let_go_in_the_first(&self, meddle: &Meddle) -> Option<LetGo> {
        if !self.may_go_on() || self.is_going_back() || !(meddle.keep_going)() {
            return None;
        }
        let (top, known) = (self.backups(), &self.running.known);
        // Before the lock. The first time after a start every copy of the database is read
        // whole, which can take minutes, and nobody who wants a backup should wait for that.
        self.read_ahead(BackupFolder::First, &top, known, meddle);
        let _only_one = hold(&self.running.first)?;
        self.let_go_in(BackupFolder::First, &top, known, meddle)
    }

    /// Looks at the files of the backups in the second folder, unless a copy is being written
    /// there just now. Reading the copies of the database comes first, before the folder is
    /// taken: the first time after a start that takes long, and a backup that comes
    /// meanwhile would get no second copy.
    fn let_go_in_the_second(&self, top: &Path, meddle: &Meddle) -> Option<LetGo> {
        let _reading = self.running.reading_second.try_read().ok()?;
        if !self.may_go_on() || self.is_going_back() || !(meddle.keep_going)() {
            return None;
        }
        let known = &self.running.known;
        self.read_ahead(BackupFolder::Second, top, known, meddle);
        let place = self.running.begin(top, self.now())?;
        // It is no copy, so nobody may call it late.
        place.has_ended();
        self.let_go_in(BackupFolder::Second, top, known, meddle)
    }

    pub(crate) fn checked_downloads(&self) -> MutexGuard<'_, BTreeMap<String, Stamp>> {
        lock(&self.running.whole)
    }

    fn forget_download(&self, sha: &str) {
        self.checked_downloads().remove(sha);
    }

    /// Notes a damaged file so the next backup reads it whole regardless of its turn.
    pub(crate) fn note_doubted(&self, sha: &str) {
        self.forget_download(sha);
        lock(&self.running.doubted).insert(sha.to_owned());
        // Never waits, because somebody waits for the file. What isn't saved now is later.
        self.save_doubted_with(|these| {
            let note = |tx: &Tx| note_doubted(tx, &BTreeSet::new(), these);
            matches!(self.try_without_history(note), Ok(Some(())))
        });
    }

    /// Saves which files were found damaged, if that couldn't be done at once.
    pub(crate) fn save_doubted(&self) {
        self.save_doubted_with(|these| {
            let note = |tx: &Tx| note_doubted(tx, &BTreeSet::new(), these);
            self.without_history(note).is_ok()
        });
    }

    fn save_doubted_with(&self, save: impl FnOnce(&BTreeSet<String>) -> bool) {
        let these = lock(&self.running.doubted).clone();
        let may_save = || {
            let stays = crate::backup_opened::is_opened(self.dir());
            !stays && !self.is_going_back() && !self.is_stopping()
        };
        if !these.is_empty() && may_save() && save(&these) {
            lock(&self.running.doubted).retain(|sha| !these.contains(sha));
        }
    }

    /// Which parts of the files were read, and what came of it, in one change. Otherwise a
    /// backup that is cut off would leave a damaged file that nobody reads again for days.
    fn note_what_was_read(&self, made: &Made, now: Ms) {
        // If the folder of all of them can't be used, that says nothing about any one of them.
        // Then none begins to be in doubt, and none that was before is right now.
        let live = made.mend.iter().filter(|_| made.is_usable);
        let bad: BTreeSet<String> = live.chain(&made.missing).cloned().collect();
        let looked_at = made.checked_doubted.difference(&made.mend);
        let looked_at: BTreeSet<String> = looked_at.cloned().collect();
        let _ = self.without_history(|tx| {
            ReadParts::record(tx, false, &made.read_parts, now)?;
            note_doubted(tx, &looked_at, &bad)
        });
    }

    /// These files are being put back, until what this gives back is dropped.
    pub(crate) fn now_mending(&self, these: &BTreeSet<String>) -> Mending<'_> {
        lock(&self.running.mending).extend(these.iter().cloned());
        Mending {
            running: &self.running,
            these: these.clone(),
        }
    }

    pub(crate) fn is_mending(&self, sha: &str) -> bool {
        lock(&self.running.mending).contains(sha)
    }

    pub(crate) fn remember_mended(&self, gone: BTreeSet<String>, damaged: BTreeSet<String>) {
        lock(&self.running.mended).extend(gone, damaged);
    }

    pub(crate) fn pending_mended(&self) -> Mended {
        lock(&self.running.mended).clone()
    }

    pub(crate) fn clear_mended(&self, told: &Mended) {
        lock(&self.running.mended).remove(told);
    }

    pub(crate) fn lock_telling_mended(&self) -> MutexGuard<'_, ()> {
        lock(&self.running.telling_mended)
    }

    /// Makes the first copy and tells what came of it. Gives it back with its
    /// number, which is higher than that of any earlier one.
    ///
    /// Both while no other backup may, so that what is told last is about the
    /// last one. Telling waits for the store's writer. Nobody who has that waits
    /// for this lock, so it can't take for ever.
    fn first_step(&self, now: Ms, written: &dyn Fn(&Path)) -> Result<(Made, u64), CoreError> {
        let mut made = match self.first_copy(now, written) {
            Ok(made) => made,
            Err(error) => {
                // Whatever went wrong, it was no fault of the disk then.
                self.still_in_place()?;
                // If this can't be saved either, the first error says more.
                let _ = self.tell_failed(is_damaged(&error));
                return Err(error);
            }
        };
        if self.may_go_on() {
            self.note_what_was_read(&made, now);
        }
        if !made.mend.is_empty() && !self.is_going_back() {
            self.mend_files(&mut made, &self.backups(), false);
        }
        if self.may_go_on() {
            let _ = self.tell_mended();
        }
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
        first: &mut Made,
        number: u64,
        now: Ms,
        written: &dyn Fn(&Path),
        meddle: &Meddle,
    ) -> Result<(), CoreError> {
        // Before the choice is read: one that comes after that asks for another backup.
        self.running.wants_second.store(false, Ordering::SeqCst);
        let choice = match self.second_choice() {
            Ok(choice) => choice,
            Err(error) => return self.tell(first, Some(number), now, None, Second::Failed(error)),
        };
        self.copy_to_choice(first, Some(number), now, written, choice, Some(meddle))
    }

    fn copy_to_choice(
        &self,
        first: &mut Made,
        number: Option<u64>,
        now: Ms,
        written: &dyn Fn(&Path),
        choice: Choice,
        cleanup: Option<&Meddle>,
    ) -> Result<(), CoreError> {
        let Some(top) = &choice.folder else {
            return self.tell(first, number, now, Some(&choice), Second::NotChosen);
        };
        // Before anything asks that disk. If it never answers, an earlier backup
        // is still waiting for it, and this one must not start to.
        let place = self.running.begin(top, now);
        // Register first. Either going back sees us or we see its pause
        // before asking a disk that can keep the store open indefinitely.
        if self.is_going_back() {
            if number.is_none() {
                return self.write(&SYSTEM, "backup.told", &(), |tx| {
                    notices::missed_second(
                        tx,
                        time_and_number(&first.snapshot),
                        "Nonlinear is restoring another backup.",
                    )
                });
            }
            return Ok(());
        }
        let second = if place.is_some() {
            self.second_copy(top, first, now, written)
        } else {
            // It may only be slow. If its disk says nothing any more, the owner can do something.
            let folder = top.clone();
            match ask_disk(top, move || is_there(&folder)) {
                None => Second::Silent,
                Some(_) => Second::Busy(top.clone()),
            }
        };
        // An ordinary backup already counts. After going back the second copy
        // is the whole job, so its caller needs to hear why it stopped.
        if let Err(why) = self.still_in_place() {
            return if number.is_some() { Ok(()) } else { Err(why) };
        }
        if let Second::Copied(made) = &second {
            // First of all, and in one change. If Nonlinear is stopped after that, the next
            // start knows that the copy is there. A partial copy keeps the mark until its
            // notice is saved.
            let finished = number.is_none() && made.missing.is_empty();
            if self.may_go_on() {
                let _ = self.note_second_copy(&choice, made.snapshot.at, finished, Some(made));
            }
            if !first.missing.is_empty() {
                // A failed copy can reveal damage even when the length was right.
                first
                    .mend
                    .extend(first.missing.difference(&made.missing).cloned());
                self.mend_files(first, top, true);
            }
        }
        if let Some(place) = &place {
            // Before it is told, or another backup could say that it's late after
            // this one has said how it went.
            place.has_ended();
        }
        let copied = matches!(second, Second::Copied(_));
        // And its place only goes back after that, so that no later copy in this
        // folder is told of first.
        let told = self.tell(first, number, now, Some(&choice), second);
        if self.may_go_on() {
            let _ = self.tell_mended();
        }
        // Only after a copy that counts: then the folder is there, its disk has just
        // answered, and its old backups were just cleared.
        if copied && let Some(meddle) = cleanup {
            // Its place is free while the copies there are read.
            drop(place);
            if let Some(went) = self.let_go_in_the_second(top, meddle) {
                self.note_let_go(went, Some(&choice));
            }
        }
        told
    }

    /// Notes when the newest second copy was made, for when its disk is away and nobody can
    /// look. It is a reading, like a sign of life: nobody decided it, there is nothing to
    /// undo, and an entry for each hour would bury the history. If it can't be saved, the
    /// next copy notes its own time.
    pub(crate) fn note_second_copy(
        &self,
        choice: &Choice,
        at: Ms,
        finished: bool,
        made: Option<&Made>,
    ) -> Result<(), CoreError> {
        self.without_history(|tx| {
            if finished {
                Lacking::set_pending(tx, None)?;
            }
            if kept_choice(tx.conn)? != choice.kept {
                return Ok(());
            }
            tx.conn.execute(
                "INSERT INTO settings(key, value) VALUES(?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value
                 WHERE CAST(settings.value AS INTEGER) < CAST(excluded.value AS INTEGER)
                    OR CAST(settings.value AS INTEGER) > ?3",
                params![SECOND_COPIED, at.to_string(), tx.now],
            )?;
            // A newer backup can already have taken over the telling. Never
            // mark a part as read without keeping what this copy found wrong.
            if let Some(made) = made {
                ReadParts::record(tx, true, &made.read_parts, tx.now)?;
                note_doubted(tx, &BTreeSet::new(), &made.missing)?;
            }
            Ok(())
        })
    }

    /// Refuses once the data folder isn't the one that was opened any more. What
    /// is made in it goes by its path, and that leads into another one then, which
    /// has backups of its own.
    pub(crate) fn still_in_place(&self) -> Result<(), CoreError> {
        if self.home.has_let_go() {
            return Err(CoreError::Stopping);
        }
        self.moved()
            .map_or(Ok(()), |moved| Err(self.doesnt_count(moved)))
    }

    /// Whether anything more is done once a backup has its name. It counts then, because all
    /// that was saved before is in it, so this is no trouble with the backup. The next one
    /// does the rest, and the server says itself what was moved.
    pub(crate) fn may_go_on(&self) -> bool {
        !self.home.has_let_go() && self.is_in_place()
    }

    // Losing just the log rules out a backup, but the unfinished copy is still ours.
    fn may_clear_partial(&self) -> bool {
        !self.home.has_let_go() && self.home.has_its_database()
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
        if !self.is_going_back() {
            self.clear_own(now, &made.snapshot.dir);
        }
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
        let mut doubted = Lacking::of(conn)?.all();
        doubted.extend(load_doubted(conn));
        doubted.extend(lock(&self.running.doubted).iter().cloned());
        let read_parts = ReadParts::of(conn).first();
        let started = Instant::now();
        let order = Order {
            top: &top,
            live: Some(self.dir()),
            is_usable: can_be_looked_into(self.dir()),
            now,
            // What was set aside there comes back first. A new copy beside it would keep the
            // content twice, for as long as anybody needs it.
            fetch: &|sha| {
                let taken = take_back(&top, sha, &self.running.known, &|| self.may_go_on());
                self.still_in_place()?;
                Ok(taken || copy_kept_while(self.dir(), &top, sha, &|| self.still_in_place())?)
            },
            forget: &|sha| self.forget_download(sha),
            doubted: &doubted,
            read_parts: &read_parts,
            within_budget: &|| started.elapsed() < READ_BUDGET,
            version: conn.query_row("PRAGMA user_version", [], |row| row.get(0))?,
            may_count: &|| self.still_in_place(),
        };
        make(&order, |db| copy_database(conn, db, &top), written, &|| {
            self.may_clear_partial()
        })
    }

    /// Clears the old ones among the first copies, now that `made` counts.
    fn clear_own(&self, now: Ms, made: &Path) {
        if self.may_go_on() {
            // Whoever wants to keep one waits until this is through. It is on the disk of
            // the data folder, so it doesn't take for ever.
            clear_old(
                &self.backups(),
                now,
                made,
                &lock(&self.running.held),
                &|| self.may_go_on(),
            );
        }
    }

    /// Copies the snapshot that was just checked to the second folder.
    fn second_copy(&self, top: &Path, first: &Made, now: Ms, written: &dyn Fn(&Path)) -> Second {
        // Only a missing parent can mean the disk is away. If our own
        // folder alone disappeared, waiting a day won't bring it back.
        let missing = |path: &Path| matches!(std::fs::symlink_metadata(path), Err(e) if e.kind() == ErrorKind::NotFound);
        let folder = top.to_owned();
        // In a thread that has nothing but the path. If this one waited for a disk that hangs,
        // it would keep the store open.
        let looked = ask_patiently(top, move || match std::fs::symlink_metadata(&folder) {
            Ok(found) => (found.is_dir().then(|| crate::home::number(&found)), false),
            Err(error) => {
                let is_gone = error.kind() == ErrorKind::NotFound;
                (None, is_gone && folder.parent().is_some_and(missing))
            }
        });
        let original = match looked {
            Some((Some(original), _)) => original,
            Some((None, true)) => return Second::Away,
            Some((None, false)) => {
                return Second::Failed(CoreError::Invalid(UNREACHABLE.text()));
            }
            None => return Second::Silent,
        };
        // A disk can wake up after the store has let go, or with another folder at this path.
        let same_folder = || {
            #[cfg(test)]
            crate::disk_look::stand_in::wait(top);
            std::fs::symlink_metadata(top)
                .is_ok_and(|found| found.is_dir() && crate::home::number(&found) == original)
        };
        let check = || {
            self.still_in_place()?;
            let same = same_folder();
            self.still_in_place()?;
            if !same {
                return Err(CoreError::Invalid(UNREACHABLE.text()));
            }
            Ok(())
        };
        let keep_going = || check().is_ok();
        // If this could be the only copy, check it even outside its turn.
        let (mut doubted, read_parts) = self
            .read(|conn| {
                let mut doubted = Lacking::of(conn)?.all();
                doubted.extend(load_doubted(conn));
                Ok((doubted, ReadParts::of(conn).second()))
            })
            .unwrap_or_else(|_| (BTreeSet::new(), [None; 256]));
        doubted.extend(lock(&self.running.doubted).iter().cloned());
        doubted.extend(first.missing.iter().cloned());
        let started = Instant::now();
        let order = Order {
            top,
            live: None,
            is_usable: true,
            now,
            version: first.version,
            // The first copy just looked in vain for the ones it lacks.
            // What was set aside there comes back first, here too.
            fetch: &|sha| {
                let taken = take_back(top, sha, &self.running.known, &keep_going);
                check()?;
                Ok(taken
                    || (!first.missing.contains(sha) && self.fetch_for_second(top, sha, &check)?))
            },
            forget: &|sha| self.forget_download(sha),
            doubted: &doubted,
            read_parts: &read_parts,
            within_budget: &|| started.elapsed() < READ_BUDGET,
            may_count: &check,
        };
        let from = first.snapshot.dir.join(DATABASE);
        let may_clear = || self.may_clear_partial() && same_folder() && self.may_clear_partial();
        match make(
            &order,
            |db| copy_file(&from, db, top, &check),
            written,
            &may_clear,
        ) {
            Ok(made) => {
                // Nobody waits for this disk, which may never answer. So one that is kept
                // from this very moment on can still go here: it is the second copy, and
                // the first one, which Nonlinear goes back to, can't.
                let held = lock(&self.running.held).clone();
                clear_old(top, now, &made.snapshot.dir, &held, &keep_going);
                if let Err(why) = check() {
                    return Second::Failed(why);
                }
                // The backup counts without them.
                let _ = explain(top, &keep_going);
                if let Err(why) = check() {
                    return Second::Failed(why);
                }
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
        number: Option<u64>,
        now: Ms,
        choice: Option<&Choice>,
        second: Second,
    ) -> Result<(), CoreError> {
        let times: Option<Vec<Ms>> = snapshots_in(&self.backups())
            .ok()
            .map(|there| there.into_iter().map(|snapshot| snapshot.at).collect());
        let mut keep_silently = None;
        let told = self.write(&SYSTEM, "backup.told", &(), |tx| {
            if let Some(times) = &times {
                if waits_for_the_clock(times, now) {
                    raise(tx, &JUMPED, &JUMPED.text())?;
                } else {
                    no_longer_applies(tx, &JUMPED)?;
                }
            }
            // Another choice has closed what was open about the one before. What
            // came of that concerns nobody any more, and the next backup speaks
            // for the new one.
            let chosen = kept_choice(tx.conn)?;
            let concerns = choice.map_or(chosen.is_some(), |choice| choice.kept == chosen);
            let none = BTreeSet::new();
            let missing_there = match &second {
                Second::Copied(made) if concerns => Some(&made.missing),
                Second::Busy(_) | Second::Away | Second::Silent | Second::Failed(_) if concerns => {
                    None
                }
                _ => Some(&none),
            };
            let there = match &second {
                _ if chosen.is_none() => LookedThere::NoFolder,
                Second::Copied(_) if concerns => LookedThere::Yes,
                _ => LookedThere::No,
            };
            // Only the newest backup of this data can speak for its files.
            // A copy from before going back has no number in this run.
            if number == Some(self.running.made.load(Ordering::SeqCst)) {
                keep_silently = tell_of_files(tx, first, missing_there, there)?;
            }
            if number.is_none() {
                let backup = time_and_number(&first.snapshot);
                match &second {
                    Second::Busy(_) => {
                        return notices::missed_second(
                            tx,
                            backup,
                            "Another copy was still running.",
                        );
                    }
                    Second::Away | Second::Silent => {
                        return notices::missed_second(
                            tx,
                            backup,
                            "Check that the disk is connected.",
                        );
                    }
                    Second::Failed(_) if concerns => {
                        notices::missed_second(
                            tx,
                            backup,
                            "Check the disk and the space left on it.",
                        )?;
                    }
                    Second::Failed(_) | Second::NotChosen => {
                        return notices::missed_second(
                            tx,
                            backup,
                            "The second folder changed. Check your backup locations.",
                        );
                    }
                    Second::Copied(made) if !made.missing.is_empty() => {
                        let files = match made.missing.len() {
                            1 => "1 file was missing".into(),
                            n => format!("{n} files were missing"),
                        };
                        notices::second_notice(
                            tx,
                            backup,
                            &format!("The database reached the second folder, but {files}."),
                        )?;
                    }
                    Second::Copied(_) => {}
                }
            }
            if concerns {
                self.tell_of_second(tx, &second, now)?;
            }
            Ok(())
        });
        if told.is_ok() {
            if let Some(lacking) = keep_silently
                && self.may_go_on()
            {
                let _ = self.without_history(|tx| {
                    // A newer backup may have reported while we waited for the writer again.
                    if number == Some(self.running.made.load(Ordering::SeqCst)) {
                        lacking.keep_fields(tx)?;
                    }
                    Ok(())
                });
            }
            return Ok(());
        }
        // Nobody would hear of the trouble, so it is given back instead.
        match second {
            Second::Failed(error) => Err(error),
            Second::Silent => Err(CoreError::Invalid(SILENT.text())),
            // If that can't be read either, it is said rather than kept.
            Second::Away
                if self
                    .read(|conn| is_away_for_long(conn, now))
                    .unwrap_or(true) =>
            {
                Err(CoreError::Invalid(UNREACHABLE.text()))
            }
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
            // Not yet. If it is told already, for this or for something else, that stays.
            Second::Away if !is_away_for_long(tx.conn, now)? => Ok(()),
            Second::Away => raise(tx, &notices::AWAY, &notices::AWAY.text()),
            Second::Silent => raise(tx, &SILENT, &SILENT.text()),
            Second::Busy(_) | Second::Failed(_) => raise(tx, &UNREACHABLE, &UNREACHABLE.text()),
        }
    }
}

/// Whether the folder for second copies has been without a new copy for more than a day:
/// since its newest copy, or since it was chosen if that was later or there never was a
/// copy. If neither is known, it counts as long, and the owner is told at once.
fn is_away_for_long(conn: &Connection, now: Ms) -> Result<bool, CoreError> {
    let copied = crate::backup_known::last_second_copy(conn, now)?;
    // The latest choice by history, even after the clock was put back.
    let chosen: Option<Ms> = conn
        .query_row(
            "SELECT at FROM events WHERE kind = 'backup.second_folder' ORDER BY id DESC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .optional()?;
    let chosen = chosen.filter(|at| at.saturating_sub(now) <= DAY);
    Ok(match copied.max(chosen) {
        Some(since) => now.saturating_sub(since) > DAY,
        None => true,
    })
}

/// Takes away the snapshots in a backup folder whose time is up. Only for after
/// a new one counts. What can't be listed or removed stays, and is tried again
/// after the next backup. Those that are `held` stay whatever the rules say.
fn clear_old(top: &Path, now: Ms, made: &Path, held: &[Ms], keep_going: &dyn Fn() -> bool) {
    if !keep_going() {
        return;
    }
    if let Ok(all) = crate::backup_keep::snapshots_in_while(top, keep_going) {
        let times: Vec<Ms> = all.iter().map(|snapshot| snapshot.at).collect();
        let mut gone = no_longer_needed(&times, now);
        gone.retain(|at| !held.contains(at));
        take_away_old(&all, made, &gone, keep_going);
    }
    take_away_emptied(top, now, made, keep_going);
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
