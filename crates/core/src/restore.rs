//! Restoring a snapshot into a new folder. The snapshot is only read, and
//! nothing that is there already is ever written over.

use std::collections::BTreeSet;
use std::fs::{self, DirBuilder};
use std::os::unix::fs::DirBuilderExt;
use std::path::{self, Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::CoreError;
use crate::backup_let_go::ASIDE;
use crate::backup_make::{Checked, DATABASE, copy_file, new_file, random_ending};
use crate::backup_opened::{Made, take_what_nonlinear_put};
use crate::backup_second::is_own;
use crate::error::about_path;
use crate::files::{Of, StoredFile, cant_look, copy_kept, kept_at, look, write_failed};
use crate::home::{is_inside, outside, real_data_folder, resolve};
use crate::sizes::{DATA_FOLDER, ONE_BACKUP, PATH, at_most, leaves_room};
use crate::store::{newest_version, sync_folder};

/// What restoring couldn't bring back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Restored {
    /// The names of the attachments that have a file missing or damaged in the
    /// backup, each of them once.
    ///
    /// All of them are here if the folder `files` beside the snapshots is a link
    /// or can't be looked into. Whoever shows this should say so: then the files
    /// may well be there.
    pub missing: Vec<String>,
}

/// Makes a data folder out of a snapshot, given by its own folder or by the
/// database in it. The new one may not exist yet, or has to be empty. Only a
/// checked copy gets its name. Changed or unknown files beside it stay.
///
/// Attachments that can't be brought back don't stop it: the issues matter more
/// than one picture.
pub fn restore_into(snapshot: &Path, new_home: &Path) -> Result<Restored, CoreError> {
    restore(snapshot, new_home, &real_data_folder()?, &|_| (), None)
}

/// One more file for the new folder, which says what it was made for. It is the first thing
/// in there, so no folder that this fills is ever without it, whenever it is cut off.
pub(crate) struct Extra<'a> {
    pub name: &'a str,
    pub bytes: &'a [u8],
}

/// `copied` is given the folder that is being filled once the database is in it,
/// before that copy is checked.
pub(crate) fn restore(
    snapshot: &Path,
    new_home: &Path,
    real: &Path,
    copied: &dyn Fn(&Path),
    extra: Option<&Extra>,
) -> Result<Restored, CoreError> {
    let target = outside(new_home, real, DATA_FOLDER, "Choose a different folder.")?;
    let instead = "Give the folder of one backup.";
    at_most(
        PATH,
        &snapshot.to_string_lossy(),
        "The path of a backup",
        instead,
    )?;
    // Given itself, a linked database would be followed before anybody looks.
    if snapshot.ends_with(DATABASE) && snapshot.is_symlink() {
        // Given by its name alone, it is in the folder where this runs.
        let given = path::absolute(snapshot).unwrap_or_default();
        return Err(not_ordinary(
            given.parent().unwrap_or(snapshot),
            For::Restoring,
        ));
    }
    let mut snapshot = resolve(snapshot).map_err(|_| cant_look(snapshot))?;
    if snapshot.ends_with(DATABASE) && snapshot.is_file() {
        snapshot.pop();
    }
    leaves_room(
        ONE_BACKUP,
        &snapshot,
        "Move the folder with all the backups to a shorter path, then restore from there.",
    )?;
    let (Some(top), Some(above)) = (snapshot.parent(), target.parent()) else {
        return Err(CoreError::Invalid(
            "The whole disk can't be a backup or a place to restore one. Choose a folder on it."
                .into(),
        ));
    };
    let db = snapshot.join(DATABASE);
    let copy = checked(&db, &snapshot, For::Restoring)?;
    can_take_it(&target, top)?;
    let files = copy
        .files()
        .map_err(|_| damaged(&snapshot, For::Restoring))?;

    // From here on something is made, all of it beside the target.
    let failed = |error| write_failed(above, error);
    DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(above)
        .map_err(failed)?;
    // Without the target's name, which may be as long as a name can be.
    let build = above.join(format!("{BUILD}{}", random_ending()?));
    DirBuilder::new()
        .mode(0o700)
        .create(&build)
        .map_err(failed)?;
    let filling = Filling {
        build: &build,
        above,
        db: &db,
        copy: &copy,
        top,
        files: &files,
        failed_check: "The restored copy didn't pass its check, so nothing was restored.",
    };
    let mut made = Made::default();
    let mut fill = || {
        let missing = filling.fill(extra, copied, &mut made)?;
        if extra.is_some() {
            crate::backup_opened::filled(&build, made.clone()).map_err(failed)?;
        }
        // Takes the place of an empty folder, and fails if it isn't empty.
        fs::rename(&build, &target).map_err(failed)?;
        Ok(Restored { missing })
    };
    let restored = fill();
    if restored.is_err() {
        take_apart(&build, &made, extra);
    } else {
        // All of it is there. Without this a power cut in the next moments could
        // still undo the name, which is nothing to call a failure.
        let _ = sync_folder(above);
    }
    restored
}

/// What a new folder is filled from, and where it is. The one way in which all of a data
/// folder is made out of a snapshot, for restoring into a folder and for going back.
struct Filling<'a> {
    /// The folder that is filled, which is new and empty, and the folder that it is in.
    build: &'a Path,
    above: &'a Path,
    /// The snapshot's database, and what its check found.
    db: &'a Path,
    copy: &'a Checked,
    /// The folder with all the backups, where the attached files are.
    top: &'a Path,
    files: &'a [StoredFile],
    /// What is said if the new database doesn't pass its check: what it is, and that nothing
    /// came of it, in a sentence.
    failed_check: &'a str,
}

impl Filling<'_> {
    /// Puts everything into the folder: `first` before anything else, so that a folder that
    /// is cut off here says what it was for. Then the database, which is checked, then the
    /// attached files. `copied` is given the folder once the database is in it, before that
    /// is checked. Gives back the names of the attachments that have a file missing or
    /// damaged in the backup.
    fn fill(
        &self,
        first: Option<&Extra>,
        copied: &dyn Fn(&Path),
        made: &mut Made,
    ) -> Result<Vec<String>, CoreError> {
        let failed = |error| write_failed(self.above, error);
        if let Some(first) = first {
            let file = crate::before_start::unfinished(self.build, first.bytes)
                .and_then(|file| {
                    file.persist_noclobber(self.build.join(first.name))
                        .map_err(|e| e.error)
                })
                .map_err(failed)?;
            if first.name == crate::go_back::NOTE {
                made.writing = Some(std::sync::Arc::new(file));
            }
        }
        let new = self.build.join(DATABASE);
        new_file(&new).map_err(failed)?;
        let copied_all = copy_file(self.db, &new, self.above, &|| Ok(()));
        // Even a failed copy left a file that we created.
        made.record(self.build, &new).map_err(failed)?;
        copied_all?;
        copied(self.build);
        if Checked::open(&new).is_none_or(|new| new.version != self.copy.version) {
            return Err(CoreError::Internal(about_path(
                &format!(
                    "{} The backup itself is fine. Check that the disk with the folder below \
                     works, then try again.",
                    self.failed_check
                ),
                self.above,
            )));
        }
        let missing = copy_files(self.files, self.top, self.build, made)?;
        if first.is_some() {
            let lock = self.build.join(crate::home::LOCK);
            new_file(&lock).map_err(failed)?;
            made.record(self.build, &lock).map_err(failed)?;
        }
        sync_folder(self.build).map_err(failed)?;
        Ok(missing)
    }
}

/// How the name of a folder begins that a backup is being copied into. It is beside the
/// place that the copy is for, and the Finder doesn't show it.
pub(crate) const BUILD: &str = ".restoring-";

/// Makes all of a data folder out of a snapshot, in a new folder beside the data folder that
/// it is for, and leaves it there under the name that such a folder has until it counts.
/// Gives back where it is. `first` is in it before anything else, so that no such folder is
/// ever without it. After a failure only recorded, unchanged files can go.
pub(crate) fn build_beside(
    snapshot: &Path,
    data: &Path,
    ending: &str,
    first: &Extra,
) -> Result<(PathBuf, Restored, Made), CoreError> {
    let (Some(top), Some(above)) = (snapshot.parent(), data.parent()) else {
        return Err(CoreError::Invalid(
            "The whole disk can't be a backup or Nonlinear's data folder. Nothing was changed."
                .into(),
        ));
    };
    let db = snapshot.join(DATABASE);
    let copy = checked(&db, snapshot, For::GoingBack)?;
    let files = copy
        .files()
        .map_err(|_| damaged(snapshot, For::GoingBack))?;
    let failed = |error| write_failed(above, error);
    let build = above.join(format!("{BUILD}{ending}"));
    // Fails if something has that name.
    DirBuilder::new()
        .mode(0o700)
        .create(&build)
        .map_err(failed)?;
    let filling = Filling {
        build: &build,
        above,
        db: &db,
        copy: &copy,
        top,
        files: &files,
        failed_check: "The copy of the backup didn't pass its check, so nothing was changed.",
    };
    let mut made = Made::default();
    let mut fill = || {
        let missing = filling.fill(Some(first), &|_| (), &mut made)?;
        sync_folder(above).map_err(failed)?;
        Ok(Restored { missing })
    };
    match fill() {
        Ok(restored) => Ok((build, restored, made)),
        Err(why) => {
            take_apart(&build, &made, Some(first));
            Err(why)
        }
    }
}

/// Refuses a place that has anything in it, one among the backups, and one that
/// is Nonlinear's already.
fn can_take_it(target: &Path, top: &Path) -> Result<(), CoreError> {
    if is_inside(target, top) {
        return Err(CoreError::Invalid(about_path(
            "The folder below is among the backups, and restoring there could spoil them. Choose \
             a folder somewhere else.",
            target,
        )));
    }
    let has_data = |folder: &Path| fs::symlink_metadata(folder.join(DATABASE)).is_ok();
    let taken = |folder: &&Path| is_own(folder) || (*folder != target && has_data(folder));
    if let Some(folder) = target.ancestors().find(taken) {
        return Err(CoreError::Invalid(about_path(
            "The folder below has Nonlinear's data or backups in it, and what is restored would \
             get mixed up with them. Choose a folder somewhere else.",
            folder,
        )));
    }
    let Some(found) = look(target, target)? else {
        return Ok(());
    };
    if !found.is_dir() {
        return Err(CoreError::Invalid(about_path(
            "What is below isn't a folder. Choose a new folder, or an empty one.",
            target,
        )));
    }
    let mut inside = fs::read_dir(target).map_err(|_| cant_look(target))?;
    if inside.next().is_some() {
        return Err(CoreError::Invalid(about_path(
            "The folder below isn't empty, so nothing was restored. Choose a new folder, or an \
             empty one. Files whose names start with a dot count too, though they aren't shown.",
            target,
        )));
    }
    Ok(())
}

/// The snapshot's database, if it can be restored.
fn checked(db: &Path, snapshot: &Path, what_for: For) -> Result<Checked, CoreError> {
    let Some(found) = look(snapshot, db)? else {
        return Err(CoreError::NotFound(about_path(
            "There's no backup in the folder below. Give the folder of one backup, whose name is \
             the time it was made.",
            snapshot,
        )));
    };
    // No link is followed, and a pipe could wait for ever. A second name does no
    // harm here: it is only read.
    if !found.is_file() {
        return Err(not_ordinary(snapshot, what_for));
    }
    let copy = Checked::open(db).ok_or_else(|| damaged(snapshot, what_for))?;
    if copy.version < 1 {
        return Err(CoreError::Invalid(about_path(
            &format!(
                "The database in the folder below isn't one of Nonlinear's, so nothing was {}. \
                 Choose another backup.",
                what_for.done()
            ),
            snapshot,
        )));
    }
    if copy.version > newest_version() {
        return Err(CoreError::Invalid(about_path(
            &format!(
                "The backup in the folder below was made by a newer version of Nonlinear. Update \
                 Nonlinear, then {}.",
                what_for.to_do()
            ),
            snapshot,
        )));
    }
    // It couldn't be opened once it was back.
    if !copy.is_as_made()? {
        return Err(CoreError::Invalid(about_path(
            &format!(
                "The backup in the folder below isn't built the way this version of Nonlinear \
                 builds its database, so nothing was {}. A version from before the first release \
                 made it, or another program changed it. Choose another backup.",
                what_for.done()
            ),
            snapshot,
        )));
    }
    Ok(copy)
}

/// What a backup is read for. The words about what is wrong with it say that, and not the
/// other: whoever goes back to a backup in the app restores nothing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum For {
    /// It is restored into a folder that is given.
    Restoring,
    /// Nonlinear goes back to it.
    GoingBack,
}

impl For {
    /// What wasn't done, as in "so nothing was ...".
    fn done(self) -> &'static str {
        match self {
            For::Restoring => "restored",
            For::GoingBack => "changed",
        }
    }

    /// What to do once it can be done.
    fn to_do(self) -> &'static str {
        match self {
            For::Restoring => "restore it",
            For::GoingBack => "go back to it",
        }
    }
}

/// The file is named in the sentence, because the end of a long path is cut.
fn not_ordinary(snapshot: &Path, what_for: For) -> CoreError {
    CoreError::Invalid(about_path(
        &format!(
            "The database nonlinear.db in the folder below isn't an ordinary file, so nothing \
             was {}. Choose another backup, or put the backup's own database in its place.",
            what_for.done()
        ),
        snapshot,
    ))
}

fn damaged(snapshot: &Path, what_for: For) -> CoreError {
    CoreError::Invalid(about_path(
        &format!(
            "The backup in the folder below is damaged or can't be read, so nothing was {}. \
             Choose another backup.",
            what_for.done()
        ),
        snapshot,
    ))
}

/// Copies the attachments, and gives back the names of those that have a file
/// missing or damaged in the backup.
fn copy_files(
    files: &[StoredFile],
    top: &Path,
    build: &Path,
    made: &mut Made,
) -> Result<Vec<String>, CoreError> {
    let mut whole = BTreeSet::new();
    let mut last = None;
    let mut missing = Vec::new();
    for file in files {
        if whole.contains(&file.sha) {
            continue;
        }
        // What no backup needed any more is set aside for a day first, and a backup that
        // somebody has put back among the others since may need it. Such a file goes back to
        // its place by itself, and that can be between the two looks, so the first is asked
        // once more.
        let aside = top.join(ASIDE);
        if copy_kept(top, build, &file.sha)?
            || crate::backup_opened::is_real_folder(&aside) && copy_kept(&aside, build, &file.sha)?
            || copy_kept(top, build, &file.sha)?
        {
            if let Some(path) = kept_at(build, &file.sha) {
                made.record(build, &path)
                    .map_err(|e| write_failed(build, e))?;
            }
            whole.insert(&file.sha);
        } else if last != Some(file.of) && file.of != Of::MaybeDraft {
            // The versions of one attachment come one after another, and so do the files
            // of one chat.
            last = Some(file.of);
            missing.push(file.name.clone());
        }
    }
    Ok(missing)
}

fn take_apart(build: &Path, made: &Made, extra: Option<&Extra>) {
    if !crate::backup_opened::is_real_folder(build) {
        return;
    }
    take_what_nonlinear_put(build, made, &[]);
    if let Some(extra) = extra {
        let path = build.join(extra.name);
        if crate::backup_opened::is_plain_file(&path)
            && fs::read_dir(build).is_ok_and(|mut entries| {
                entries.all(|one| one.is_ok_and(|e| e.file_name() == extra.name))
            })
            && fs::read(&path)
                .is_ok_and(|bytes| bytes.split(|b| *b == b'\n').next() == Some(extra.bytes))
        {
            let _ = fs::remove_file(path);
        }
    }
    let _ = fs::remove_dir(build);
}

#[cfg(test)]
#[path = "restore_tests.rs"]
mod restore_tests;
