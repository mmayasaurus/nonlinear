//! The earlier backups come along when Nonlinear goes back to one.
//!
//! The folder from before keeps everything, its backups too. But a data folder that comes
//! from a backup has none, and then nobody could choose another backup in the app, or undo
//! going back. So the backups of the data folder, with the backup of now among them, are
//! copied into the copy that is being prepared, file by file.
//!
//! On APFS, `std::fs::copy` can make a clone that shares the original file's data blocks.
//! On disks that can't clone it copies the bytes. If there isn't room for all of them,
//! the backups stay behind. Nonlinear goes back all the same and says where they are.
//!
//! They come under a name that nothing takes for backups until all of them are there. So no
//! list ever shows a backup that is half a file.

use std::fs::{self, DirBuilder, File};
use std::io;
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::Path;

use crate::backup_keep::{BACKUPS, snapshots_in, take_away_brought};
use crate::backup_let_go::{ASIDE, set_aside_in};
use crate::backup_make::{DATABASE, open_as_it_is};
use crate::backup_opened::{Made, is_plain_file, is_real_folder, take_kept_files};
use crate::files::{copy_kept, files_in_use, is_whole, kept_at, make_folder};
use crate::store::{newest_version, sync_folder};

/// What the folder is called while the backups come.
pub(crate) const NOT_WHOLE: &str = "backups-not-whole";
/// Where the attached files of all backups are, in the folder with the backups.
const FILES: &str = "files";

/// Copies the backups of a data folder into a copy of a backup that is being prepared:
/// every backup that the list shows, and the attached files of all of them. `from` is the
/// folder with the backups, `copy` the folder that is prepared.
///
/// Either all of them are there afterwards, under the name that backups have, or this
/// fails. What it had made by then is for `take_brought_backups`. On success, says how many
/// backups couldn't be checked for files still set aside.
pub(crate) fn bring_backups(from: &Path, copy: &Path, made: &mut Made) -> io::Result<usize> {
    let coming = copy.join(NOT_WHOLE);
    let mut new_folder = DirBuilder::new();
    new_folder.mode(0o700);
    new_folder.create(&coming)?;
    let aside = from.join(ASIDE);
    let snapshots = snapshots_in(from).map_err(io::Error::other)?;
    let (mut waiting, skipped_part) = set_aside_in(&aside);
    let mut unchecked = 0;
    for snapshot in &snapshots {
        let Some(name) = snapshot.dir.file_name() else {
            continue;
        };
        let to = coming.join(name);
        new_folder.create(&to)?;
        copy_plain(
            &snapshot.dir.join(DATABASE),
            &to.join(DATABASE),
            &coming,
            made,
        )?;
        sync_folder(&to)?;
        // The old folder keeps what was set aside. Bring back just what a backup
        // still needs, even if a damaged file kept it from coming back earlier.
        if !waiting.is_empty() {
            // A database we can't read can still be copied, and so can the others.
            let files = open_as_it_is(&to.join(DATABASE)).ok().and_then(|db| {
                let version: i64 = db
                    .query_row("PRAGMA user_version", [], |row| row.get(0))
                    .ok()?;
                if !(1..=newest_version()).contains(&version) {
                    return None;
                }
                files_in_use(&db).ok()
            });
            let Some(files) = files else {
                unchecked += 1;
                continue;
            };
            for file in files {
                let sha = &file.sha;
                if waiting.remove(sha)
                    && !is_whole(from, sha)
                    && copy_kept(&aside, &coming, sha).map_err(io::Error::other)?
                {
                    let path = kept_at(&coming, sha).ok_or(io::ErrorKind::NotFound)?;
                    made.record(&coming, &path)?;
                }
            }
        }
    }
    bring_files(from, &coming, made)?;
    sync_folder(&coming)?;
    // From here on they count.
    use rustix::fs::{CWD, RenameFlags, renameat_with};
    renameat_with(
        CWD,
        &coming,
        CWD,
        copy.join(BACKUPS),
        RenameFlags::NOREPLACE,
    )?;
    sync_folder(copy)?;
    // A part we couldn't see could hold files for any of the backups.
    Ok(if skipped_part {
        snapshots.len()
    } else {
        unchecked
    })
}

fn bring_files(from: &Path, coming: &Path, made: &mut Made) -> io::Result<()> {
    let files = from.join(FILES);
    if is_real_folder(&files) {
        make_folder(coming, &coming.join(FILES)).map_err(io::Error::other)?;
        for part in fs::read_dir(&files)? {
            let part = part?;
            let named = part
                .file_name()
                .to_str()
                .is_some_and(|name| is_hex(name, 2));
            if named && coming.ends_with(STATES_COMING) && !is_real_folder(&part.path()) {
                return Err(io::ErrorKind::InvalidData.into());
            }
            if !named || !is_real_folder(&part.path()) {
                continue;
            }
            let to = coming.join(FILES).join(part.file_name());
            make_folder(coming, &to).map_err(io::Error::other)?;
            for file in fs::read_dir(part.path())? {
                let file = file?;
                let named = file
                    .file_name()
                    .to_str()
                    .is_some_and(|name| is_hex(name, 64));
                if named && (coming.ends_with(STATES_COMING) || is_plain_file(&file.path())) {
                    // For states, copy_plain must report a link as an error.
                    // Otherwise a partial folder would look like a whole one.
                    let path = to.join(file.file_name());
                    if !made.unchanged(coming, &path) {
                        copy_plain(&file.path(), &path, coming, made)?;
                    }
                }
            }
            sync_folder(&to)?;
        }
        sync_folder(&coming.join(FILES))?;
    }
    Ok(())
}

pub(crate) const STATES_COMING: &str = "states-not-whole";

/// The saved files live apart from attachments. Only a finished copy of
/// the entire store can get the name that a reader knows.
pub(crate) fn bring_states(from: &Path, copy: &Path, made: &mut Made) -> io::Result<()> {
    use rustix::fs::{CWD, RenameFlags, renameat_with};
    let states = from.join("states");
    match fs::symlink_metadata(&states) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
        Ok(info) if info.is_dir() && is_real_folder(&states.join(FILES)) => (),
        _ => return Err(io::ErrorKind::InvalidData.into()),
    }
    let coming = copy.join(STATES_COMING);
    DirBuilder::new().mode(0o700).create(&coming)?;
    bring_files(&states, &coming, made)?;
    sync_folder(&coming)?;
    renameat_with(
        CWD,
        &coming,
        CWD,
        copy.join("states"),
        RenameFlags::NOREPLACE,
    )?;
    sync_folder(copy)
}

/// Only for a copy being prepared. The marks in its note say which
/// files were ours and haven't changed since we made them.
pub(crate) fn take_brought_states(copy: &Path, made: &Made) {
    for name in [STATES_COMING, "states"] {
        let top = copy.join(name);
        if is_real_folder(&top) {
            take_kept_files(&top, made);
            let _ = fs::remove_dir(&top);
        }
    }
}

/// Refuses a link at either end when checked. Another process of the same user
/// could still put a link there before fs::copy opens the path.
fn copy_plain(from: &Path, to: &Path, coming: &Path, made: &mut Made) -> io::Result<()> {
    if !is_plain_file(from) {
        return Err(io::Error::other("it isn't a plain file"));
    }
    // Even an empty file makes fclonefileat give up. Check for a link too,
    // then let fs::copy make the file in the private folder we just made.
    if crate::files::look(coming, to)
        .map_err(io::Error::other)?
        .is_some()
    {
        return Err(io::ErrorKind::AlreadyExists.into());
    }
    let copied = fs::copy(from, to);
    if !is_plain_file(to) {
        copied?;
        return Err(io::Error::other("the copy isn't a plain file"));
    }
    // A partial copy is ours too. Take the marks after changing its mode.
    let private = fs::set_permissions(to, fs::Permissions::from_mode(0o600));
    made.record(coming, to)?;
    copied?;
    private?;
    File::open(to)?.sync_all()
}

fn is_hex(name: &str, long: usize) -> bool {
    name.len() == long && name.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Takes away from a copy of a backup the backups that were brought along, whole or half:
/// each backup's folder if nothing is in it but its database, the attached files by their
/// names, and then only folders that are empty. What somebody else put among them stays,
/// with the folder that it is in.
///
/// Only ever for a copy that Nonlinear made and that has its note. In a data folder this
/// would take the backups away.
pub(crate) fn take_brought_backups(copy: &Path, made: &Made) {
    for name in [NOT_WHOLE, BACKUPS] {
        let top = copy.join(name);
        if !is_real_folder(&top) {
            continue;
        }
        take_away_brought(&top, made);
        take_kept_files(&top, made);
        // Fails if anything is left in it.
        let _ = fs::remove_dir(&top);
    }
}
