//! Backups: a snapshot of the database for each time, and the attachments of
//! all of them once. How one is made is in `backup_make.rs`, which ones stay is
//! in `backup_keep.rs`, and the second folder is in `backup_second.rs`.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, TryLockError};

use serde::{Deserialize, Serialize};

use crate::backup_keep::{no_longer_needed, snapshots_in, take_away_emptied, take_away_old};
use crate::backup_make::{DATABASE, Made, Order, copy_file, is_sound, make};
use crate::backup_notices::{
    self as notices, DAMAGED, FAILED, NO_SECOND, NOT_COPIED, UNREACHABLE, no_longer_applies,
    not_copied, raise, told_otherwise, works_again,
};
use crate::backup_second::is_there;
use crate::error::{damaged, is_damaged};
use crate::files::make_folder;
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

/// What came of the second copy.
enum Second {
    /// No folder has been chosen for it.
    NotChosen,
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

    fn backups(&self) -> PathBuf {
        self.dir().join("backups")
    }

    fn back_up_in_steps(&self, written: &dyn Fn(&Path)) -> Result<Snapshot, CoreError> {
        let now = self.now();
        let first = {
            let Some(_only_one) = hold(&self.making_first) else {
                return Err(CoreError::Invalid(
                    "A backup is already running. Wait until it's done, then try again.".into(),
                ));
            };
            self.first_copy(now, written)
        };
        let made = match first {
            Ok(made) => made,
            Err(error) => {
                // If this can't be saved either, the first error says more.
                let _ = self.tell_failed(is_damaged(&error));
                return Err(error);
            }
        };
        let second = self.second_copy(&made, now, written);
        self.tell(&made, second)?;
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
            files_from: self.dir(),
            now,
            version: conn.query_row("PRAGMA user_version", [], |row| row.get(0))?,
        };
        let made = make(&order, |db| copy_database(&conn, db, &top), written)?;
        clear_old(&top, now, &made.snapshot.dir);
        Ok(made)
    }

    /// Copies the snapshot that was just checked, with its attachments as the
    /// first backup folder has them.
    fn second_copy(&self, first: &Made, now: Ms, written: &dyn Fn(&Path)) -> Second {
        let top = match self.second_backup_folder() {
            Ok(Some(top)) => top,
            Ok(None) => return Second::NotChosen,
            Err(error) => return Second::Failed(error),
        };
        // Before anything asks that disk. If it never answers, an earlier backup
        // is still waiting for it, and this one must not start to.
        let only_one = hold(&self.making_second);
        if only_one.is_none() || !is_there(&top) {
            return Second::Failed(CoreError::Invalid(UNREACHABLE.text()));
        }
        let order = Order {
            top: &top,
            files_from: &self.backups(),
            now,
            version: first.version,
        };
        let from = first.snapshot.dir.join(DATABASE);
        match make(&order, |db| copy_file(&from, db, &top), written) {
            Ok(made) => {
                clear_old(&top, now, &made.snapshot.dir);
                Second::Copied(made)
            }
            Err(error) => Second::Failed(error),
        }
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

    /// Tells the owner what went wrong with a backup that counts, and closes the
    /// notices about what is right again.
    fn tell(&self, first: &Made, second: Second) -> Result<(), CoreError> {
        let mut missing = first.missing.clone();
        if let Second::Copied(made) = &second {
            missing.extend(made.missing.iter().cloned());
        }
        let missing = (!missing.is_empty()).then(|| not_copied(missing.len()));
        let told = self.write(&SYSTEM, "backup.told", &(), |tx| {
            works_again(tx, &FAILED)?;
            works_again(tx, &DAMAGED)?;
            match &missing {
                Some(text) => raise(tx, &NOT_COPIED, text)?,
                None => works_again(tx, &NOT_COPIED)?,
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
                Second::Copied(_) => works_again(tx, &UNREACHABLE),
                Second::Failed(_) => raise(tx, &UNREACHABLE, &UNREACHABLE.text()),
            }
        });
        match (told, second, missing) {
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

/// Holds a lock if nothing else does.
fn hold(lock: &Mutex<()>) -> Option<MutexGuard<'_, ()>> {
    match lock.try_lock() {
        Ok(held) => Some(held),
        // A crash in an earlier backup left nothing in here to be wrong.
        Err(TryLockError::Poisoned(held)) => Some(held.into_inner()),
        Err(TryLockError::WouldBlock) => None,
    }
}
