//! Backups: a snapshot of the database for each time, and the attachments of
//! all of them once. How one is made is in `backup_make.rs`, which ones stay is
//! in `backup_keep.rs`, and the second folder is in `backup_second.rs`.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError, TryLockError};

use serde::{Deserialize, Serialize};

use crate::backup_files::{FilesNews, Lacking};
use crate::backup_keep::{no_longer_needed, snapshots_in, take_away_emptied, take_away_old};
use crate::backup_make::{DATABASE, Made, Order, copy_file, is_sound, make};
use crate::backup_notices::{
    self as notices, DAMAGED, FAILED, NO_SECOND, UNREACHABLE, no_longer_applies, raise,
    told_otherwise, works_again,
};
use crate::backup_second::is_there;
use crate::error::{damaged, is_damaged};
use crate::files::{copy_kept, make_folder};
use crate::store::{SYSTEM, copy_database};
use crate::{CoreError, Ms, Store};

/// A copy of the database that was checked when it was made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Snapshot {
    /// When it was made, to the second, as its name says.
    pub at: Ms,
    /// The folder it is in.
    pub dir: PathBuf,
    /// The size of its database. Attachments aren't counted: all snapshots in a
    /// backup folder share them.
    pub bytes: u64,
}

/// A second copy may take this long before the owner is told that its folder
/// can't be reached. A first copy to a slow disk does take hours.
const LATE: Ms = 3 * 60 * 60_000;

/// What the backups of this program are doing.
#[derive(Default)]
pub(crate) struct Running {
    /// Held by the one backup that may write in the data folder at a time.
    first: Mutex<()>,
    /// The same for the second backup folder. Apart, because its disk may never
    /// answer, and that must not stop the copies here.
    second: Mutex<()>,
    /// When the backup that holds `second` was started.
    second_since: Mutex<Option<Ms>>,
    /// How many snapshots there have been.
    made: AtomicU64,
}

impl Running {
    fn set_second_since(&self, since: Option<Ms>) {
        *lock(&self.second_since) = since;
    }

    /// Whether the second copy that is running now has been for too long. One
    /// that hasn't said yet when it was started has only just been.
    ///
    /// If it was started later than now, the clock went back. Then it counts as
    /// started now, or it wouldn't be late until the clock has caught up.
    fn second_is_late(&self, now: Ms) -> bool {
        let mut started = lock(&self.second_since);
        *started = started.map(|since| since.min(now));
        started.is_some_and(|since| now.saturating_sub(since) >= LATE)
    }
}

/// What came of the second copy.
enum Second {
    /// No folder has been chosen for it.
    NotChosen,
    /// An earlier backup is still busy with it, and hasn't been for long.
    StillRunning,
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

    /// The snapshots in the data folder, newest first.
    pub fn snapshots(&self) -> Result<Vec<Snapshot>, CoreError> {
        snapshots_in(&self.backups())
    }

    pub(crate) fn backups(&self) -> PathBuf {
        self.dir().join("backups")
    }

    fn back_up_in_steps(&self, written: &dyn Fn(&Path)) -> Result<Snapshot, CoreError> {
        let now = self.now();
        let (first, number) = {
            let Some(_only_one) = hold(&self.running.first) else {
                return Err(CoreError::Invalid(
                    "A backup is already running. Wait until it's done, then try again.".into(),
                ));
            };
            let first = self.first_copy(now, written);
            // One that failed has nothing to say of the attachments.
            let made = u64::from(first.is_ok());
            (
                first,
                self.running.made.fetch_add(made, Ordering::SeqCst) + 1,
            )
        };
        let made = match first {
            Ok(made) => made,
            Err(error) => {
                // If this can't be saved either, the first error says more.
                let _ = self.tell_failed(is_damaged(&error));
                return Err(error);
            }
        };
        // Now, because the second copy can take long, and later backups may have
        // something else to say by then. If this can't be saved, the next one
        // tries again.
        let _ = self.write(&SYSTEM, "backup.made", &(), |tx| {
            works_again(tx, &FAILED)?;
            works_again(tx, &DAMAGED)
        });
        let second = self.second_copy(&made, now, written);
        let newest = self.running.made.load(Ordering::SeqCst) == number;
        self.tell(&made, second, newest)?;
        Ok(made.snapshot)
    }

    fn first_copy(&self, now: Ms, written: &dyn Fn(&Path)) -> Result<Made, CoreError> {
        // Neither of the store's own connections, or everyone would wait.
        let conn = self.own_reader()?;
        // First of all. A copy of a damaged database has only what could still be
        // read, and nothing about the copy shows that. It would count, and push
        // out a good one.
        if !is_sound(&conn)? {
            return Err(damaged());
        }
        let top = self.backups();
        make_folder(self.dir(), &top)?;
        let order = Order {
            top: &top,
            now,
            fetch: &|sha| copy_kept(self.dir(), &top, sha),
            doubted: &Lacking::of(&conn)?.all(),
            version: conn.query_row("PRAGMA user_version", [], |row| row.get(0))?,
        };
        let made = make(&order, |db| copy_database(&conn, db, &top), written)?;
        clear_old(&top, now, &made.snapshot.dir);
        Ok(made)
    }

    /// Copies the snapshot that was just checked to the second folder, unless
    /// there is none or an earlier backup is still busy there.
    fn second_copy(&self, first: &Made, now: Ms, written: &dyn Fn(&Path)) -> Second {
        let top = match self.second_backup_folder() {
            Ok(Some(top)) => top,
            Ok(None) => return Second::NotChosen,
            Err(error) => return Second::Failed(error),
        };
        let unreachable = || Second::Failed(CoreError::Invalid(UNREACHABLE.text()));
        // Before anything asks that disk. If it never answers, an earlier backup
        // is still waiting for it, and this one must not start to.
        let Some(_only_one) = hold(&self.running.second) else {
            return if self.running.second_is_late(now) {
                unreachable()
            } else {
                Second::StillRunning
            };
        };
        self.running.set_second_since(Some(now));
        let copied = if is_there(&top) {
            self.copy_to(&top, first, now, written)
        } else {
            unreachable()
        };
        self.running.set_second_since(None);
        copied
    }

    /// Makes the second copy.
    fn copy_to(&self, top: &Path, first: &Made, now: Ms, written: &dyn Fn(&Path)) -> Second {
        let order = Order {
            top,
            now,
            version: first.version,
            // The first copy just looked in vain for the ones it lacks.
            fetch: &|sha| Ok(!first.missing.contains(sha) && self.fetch_for_second(top, sha)?),
            doubted: &self.read(Lacking::of).unwrap_or_default().all(),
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
        let earlier = self.snapshots().is_ok_and(|all| !all.is_empty());
        let (about, other, text) = if database_damaged {
            (&DAMAGED, &FAILED, notices::damaged(earlier))
        } else {
            (&FAILED, &DAMAGED, notices::failed(earlier))
        };
        self.write(&SYSTEM, "backup.failed", &(), |tx| {
            told_otherwise(tx, other)?;
            raise(tx, about, &text)
        })
    }

    /// Tells the owner what went wrong with the attachments and the second folder
    /// of a backup that counts, and closes the notices about what is right again.
    /// `newest` says that no later backup has told of the attachments since.
    fn tell(&self, first: &Made, second: Second, newest: bool) -> Result<(), CoreError> {
        let none = BTreeSet::new();
        let missing_there = match &second {
            Second::NotChosen => Some(&none),
            Second::Copied(made) => Some(&made.missing),
            Second::StillRunning | Second::Failed(_) => None,
        };
        let files = self.read(|conn| FilesNews::of(conn, &first.missing, missing_there))?;
        let told = self.write(&SYSTEM, "backup.told", &(), |tx| {
            if newest {
                files.tell(tx)?;
            }
            if !matches!(second, Second::NotChosen) {
                // One raised while a folder was just being chosen.
                no_longer_applies(tx, &NO_SECOND)?;
            }
            match &second {
                Second::NotChosen => {
                    no_longer_applies(tx, &UNREACHABLE)?;
                    raise(tx, &NO_SECOND, &NO_SECOND.text())
                }
                Second::StillRunning => Ok(()),
                Second::Copied(_) => works_again(tx, &UNREACHABLE),
                Second::Failed(_) => raise(tx, &UNREACHABLE, &UNREACHABLE.text()),
            }
        });
        match (told, second, files.text) {
            (Ok(()), ..) => Ok(()),
            // Nobody would hear of the trouble, so it is given back instead.
            (Err(_), Second::Failed(error), _) => Err(error),
            (Err(_), _, Some(text)) => Err(CoreError::Internal(text)),
            // The backup is fine, and the next one tries to say the rest again.
            (Err(_), _, None) => Ok(()),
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
