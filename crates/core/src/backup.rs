//! Backups: a snapshot of the database for each time, and the attachments of
//! all of them once. How one is made is in `backup_make.rs`, which ones stay is
//! in `backup_keep.rs`, and the second folder is in `backup_second.rs`.

use std::collections::btree_map::Entry;
use std::collections::{BTreeMap, BTreeSet};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError, TryLockError};

use rusqlite::{Connection, OptionalExtension, params};

use crate::backup_files::{Lacking, tell_of_files};
use crate::backup_keep::{
    BACKUPS, no_longer_needed, snapshots_in, take_away_emptied, take_away_old, time_and_number,
};
use crate::backup_known::SECOND_COPIED;
use crate::backup_make::{DATABASE, Made, Order, copy_file, is_sound, make};
use crate::backup_notices::{
    self as notices, DAMAGED, DAY, FAILED, NO_SECOND, NOT_COPIED, UNREACHABLE, no_longer_applies,
    raise, told_otherwise, works_again,
};
use crate::backup_second::{Choice, explain, kept_choice};
use crate::error::{ToGoBackTo, about_path, damaged, is_damaged};
use crate::files::{copy_kept, make_folder};
use crate::store::{SYSTEM, copy_database};
use crate::{CoreError, Moved, Ms, Snapshot, Store, Tx};

/// A second copy may take this long before the owner is told that its folder
/// can't be reached. A first copy to a slow disk does take hours.
const LATE: Ms = 3 * 60 * 60_000;

const ALREADY_RUNNING: &str = "A backup is already running. Wait until it's done, then try again.";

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
    /// Why the last backup of this run didn't work, in its own words. Nothing if it did, or
    /// if none was tried yet.
    failed: Mutex<Option<String>>,
    /// When the backups were made that Nonlinear is going back to, or needs for it. No backup
    /// takes one of them away meanwhile, in neither folder.
    held: Mutex<Vec<Ms>>,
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

impl Running {
    pub(crate) fn has_a_second(&self) -> bool {
        !lock(&self.second).is_empty()
    }

    /// Whether a backup has the first backup folder now.
    pub(crate) fn is_busy(&self) -> bool {
        matches!(self.first.try_lock(), Err(TryLockError::WouldBlock))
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
    Copied(Made),
    Failed(CoreError),
}

impl Store {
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
        self.back_up_in_steps(&|_| ())
    }

    /// `back_up`, for tests that need to meddle with it. `written` is given the
    /// folder of each copy once it is written, before it is checked.
    #[cfg(feature = "testing")]
    pub fn back_up_with(&self, written: impl Fn(&Path)) -> Result<Snapshot, CoreError> {
        self.back_up_in_steps(&written)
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

    fn back_up_in_steps(&self, written: &dyn Fn(&Path)) -> Result<Snapshot, CoreError> {
        let now = self.now();
        let (made, number) = self.begin_backup(now, written)?;
        self.second_step(&made, number, now, written)?;
        Ok(made.snapshot)
    }

    /// No thread of the old server may still hold the data folder at the exchange.
    pub(crate) fn backup_of_now(&self) -> Result<Made, CoreError> {
        self.begin_backup(self.now(), &|_| ()).map(|(made, _)| made)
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
            Err(why) => return refused(why, "Check where backups go."),
        };
        if choice.folder.as_deref() != Some(folder) {
            let reason = "The second folder changed. Check where backups go.";
            return refused(CoreError::Invalid(reason.into()), reason);
        }
        let _held = self.hold_backup(snapshot.at);
        let check = "Check the backups in the folder from before.";
        let listed = match self.snapshots() {
            Ok(all) => all,
            Err(why) => return refused(why, check),
        };
        if !listed.contains(&snapshot) {
            return refused(
                CoreError::NotFound(
                    "The backup to copy is missing. Check the folder from before.".into(),
                ),
                check,
            );
        }
        let Some(checked) = crate::backup_make::Checked::open(&snapshot.dir.join(DATABASE)) else {
            return refused(damaged(), check);
        };
        let first = Made {
            snapshot,
            version: checked.version,
            missing: BTreeSet::new(),
        };
        drop(checked);
        self.copy_to_choice(&first, None, first.snapshot.at, written, choice)?;
        Ok(first.snapshot)
    }

    fn begin_backup(&self, now: Ms, written: &dyn Fn(&Path)) -> Result<(Made, u64), CoreError> {
        let first = self.first_step(now, written);
        // One that was refused because another one runs says nothing about that one.
        if !matches!(&first, Err(CoreError::Invalid(why)) if why == ALREADY_RUNNING) {
            *lock(&self.running.failed) = first.as_ref().err().map(ToString::to_string);
        }
        first
    }

    /// Makes the first copy and tells what came of it. Gives it back with its
    /// number, which is higher than that of any earlier one.
    ///
    /// Both while no other backup may, so that what is told last is about the
    /// last one. Telling waits for the store's writer. Nobody who has that waits
    /// for this lock, so it can't take for ever.
    fn first_step(&self, now: Ms, written: &dyn Fn(&Path)) -> Result<(Made, u64), CoreError> {
        let Some(_only_one) = hold(&self.running.first) else {
            return Err(CoreError::Invalid(ALREADY_RUNNING.into()));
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
            Err(error) => return self.tell(first, Some(number), now, None, Second::Failed(error)),
        };
        self.copy_to_choice(first, Some(number), now, written, choice)
    }

    fn copy_to_choice(
        &self,
        first: &Made,
        number: Option<u64>,
        now: Ms,
        written: &dyn Fn(&Path),
        choice: Choice,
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
                        "Nonlinear is going back again.",
                    )
                });
            }
            return Ok(());
        }
        let second = if place.is_some() {
            self.second_copy(top, first, now, written)
        } else {
            Second::Busy(top.clone())
        };
        // The same here: it was no fault of the second folder.
        if matches!(second, Second::Failed(_)) && !self.may_go_on() {
            return Ok(());
        }
        if let Second::Copied(made) = &second {
            // A partial copy keeps the mark until its notice is saved.
            let finished = number.is_none() && made.missing.is_empty();
            let _ = self.note_second_copy(&choice, made.snapshot.at, finished);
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

    /// Notes when the newest second copy was made, for when its disk is away and nobody can
    /// look. It is a reading, like a sign of life: nobody decided it, there is nothing to
    /// undo, and an entry for each hour would bury the history. If it can't be saved, the
    /// next copy notes its own time.
    pub(crate) fn note_second_copy(
        &self,
        choice: &Choice,
        at: Ms,
        finished: bool,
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
                 WHERE CAST(settings.value AS INTEGER) < CAST(excluded.value AS INTEGER)",
                params![SECOND_COPIED, at.to_string()],
            )?;
            Ok(())
        })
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
        let order = Order {
            top: &top,
            now,
            fetch: &|sha| copy_kept(self.dir(), &top, sha),
            doubted: &Lacking::of(conn)?.all(),
            version: conn.query_row("PRAGMA user_version", [], |row| row.get(0))?,
            may_count: &|| self.still_in_place(),
        };
        make(&order, |db| copy_database(conn, db, &top), written)
    }

    /// Clears the old ones among the first copies, now that `made` counts.
    fn clear_own(&self, now: Ms, made: &Path) {
        if self.may_go_on() {
            // Whoever wants to keep one waits until this is through. It is on the disk of
            // the data folder, so it doesn't take for ever.
            clear_old(&self.backups(), now, made, &lock(&self.running.held));
        }
    }

    /// Copies the snapshot that was just checked to the second folder.
    fn second_copy(&self, top: &Path, first: &Made, now: Ms, written: &dyn Fn(&Path)) -> Second {
        // Only a missing parent can mean the disk is away. If our own
        // folder alone disappeared, waiting a day won't bring it back.
        let missing = |path: &Path| matches!(std::fs::symlink_metadata(path), Err(e) if e.kind() == ErrorKind::NotFound);
        match std::fs::symlink_metadata(top) {
            Ok(found) if found.is_dir() => {}
            Err(error)
                if error.kind() == ErrorKind::NotFound && top.parent().is_some_and(missing) =>
            {
                return Second::Away;
            }
            _ => return Second::Failed(CoreError::Invalid(UNREACHABLE.text())),
        }
        let order = Order {
            top,
            now,
            version: first.version,
            // The first copy just looked in vain for the ones it lacks.
            fetch: &|sha| Ok(!first.missing.contains(sha) && self.fetch_for_second(top, sha)?),
            doubted: &self.read(Lacking::of).unwrap_or_default().all(),
            // What it is copied from goes by its path in the data folder.
            may_count: &|| self.still_in_place(),
        };
        let from = first.snapshot.dir.join(DATABASE);
        match make(&order, |db| copy_file(&from, db, top), written) {
            Ok(made) => {
                // Nobody waits for this disk, which may never answer. So one that is kept
                // from this very moment on can still go here: it is the second copy, and
                // the first one, which Nonlinear goes back to, can't.
                let held = lock(&self.running.held).clone();
                clear_old(top, now, &made.snapshot.dir, &held);
                // The backup counts without them.
                let _ = explain(top);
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
        let told = self.write(&SYSTEM, "backup.told", &(), |tx| {
            // Another choice has closed what was open about the one before. What
            // came of that concerns nobody any more, and the next backup speaks
            // for the new one.
            let chosen = kept_choice(tx.conn)?;
            let concerns = choice.map_or(chosen.is_some(), |choice| choice.kept == chosen);
            let none = BTreeSet::new();
            let missing_there = match &second {
                Second::Copied(made) if concerns => Some(&made.missing),
                Second::Busy(_) | Second::Away | Second::Failed(_) if concerns => None,
                _ => Some(&none),
            };
            // Only the newest backup of this data can speak for its files.
            // A copy from before going back has no number in this run.
            if number == Some(self.running.made.load(Ordering::SeqCst)) {
                tell_of_files(tx, &first.missing, missing_there)?;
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
                    Second::Away => {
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
                            "The second folder changed. Check where backups go.",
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
            return Ok(());
        }
        // Nobody would hear of the trouble, so it is given back instead.
        match second {
            Second::Failed(error) => Err(error),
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
            Second::Busy(_) | Second::Failed(_) => raise(tx, &UNREACHABLE, &UNREACHABLE.text()),
        }
    }
}

/// Whether the folder for second copies has been without a new copy for more than a day:
/// since its newest copy, or since it was chosen if that was later or there never was a
/// copy. If neither is known, it counts as long, and the owner is told at once.
fn is_away_for_long(conn: &Connection, now: Ms) -> Result<bool, CoreError> {
    let copied: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [SECOND_COPIED],
            |row| row.get(0),
        )
        .optional()?;
    let copied = copied.and_then(|at| at.parse::<Ms>().ok());
    let chosen: Option<Ms> = conn.query_row(
        "SELECT max(at) FROM events WHERE kind = 'backup.second_folder'",
        [],
        |row| row.get(0),
    )?;
    Ok(match copied.max(chosen) {
        Some(since) => now.saturating_sub(since) > DAY,
        None => true,
    })
}

/// Takes away the snapshots in a backup folder whose time is up. Only for after
/// a new one counts. What can't be listed or removed stays, and is tried again
/// after the next backup. Those that are `held` stay whatever the rules say.
fn clear_old(top: &Path, now: Ms, made: &Path, held: &[Ms]) {
    if let Ok(all) = snapshots_in(top) {
        let times: Vec<Ms> = all.iter().map(|snapshot| snapshot.at).collect();
        let mut gone = no_longer_needed(&times, now);
        gone.retain(|at| !held.contains(at));
        take_away_old(&all, made, &gone);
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
