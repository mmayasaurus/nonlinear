//! What Nonlinear writes for a moment and then hands to another program, such as the settings that
//! git goes by, or the small program that Terminal runs.
//!
//! It is in a closed folder in the data folder, and not in the Mac's temporary folder: agents that
//! may write nearly nowhere may often write there, and could have such a program run something for
//! them outside of their sandbox. If it can't be made here, it is made nowhere.

use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::time::Duration;

use tempfile::{Builder, NamedTempFile, TempDir};

use crate::CoreError;
use crate::backup_opened::{is_plain_file, is_real_folder};
use crate::files::{make_folder, write_failed};
use crate::remains::SCRATCH;

/// How each name in there begins. Nothing else in there is ever taken away.
const OURS: &str = "once-";
const FOR_TERMINAL: &str = "terminal-";
/// Terminal can take long to start, and reads its program only then. Nonlinear can have been
/// started again by that time.
const TERMINAL_HAS: Duration = Duration::from_secs(600);

fn top(data: &Path) -> Result<PathBuf, CoreError> {
    let top = data.join(SCRATCH);
    make_folder(data, &top)?;
    Ok(top)
}

fn folder(data: &Path, begins: &str) -> Result<TempDir, CoreError> {
    let mut new = Builder::new();
    new.prefix(begins)
        .permissions(Permissions::from_mode(0o700));
    new.tempdir_in(top(data)?)
        .map_err(|error| write_failed(data, error))
}

/// An empty folder that goes as soon as nobody holds it any more.
pub fn scratch_folder(data: &Path) -> Result<TempDir, CoreError> {
    folder(data, OURS)
}

/// The same for one file.
pub fn scratch_file(data: &Path) -> Result<NamedTempFile, CoreError> {
    let mut new = Builder::new();
    new.prefix(OURS)
        .tempfile_in(top(data)?)
        .map_err(|error| write_failed(data, error))
}

/// An empty folder for a program that Terminal runs. Nobody hears when Terminal has read it, so it
/// stays, also if Nonlinear is quit. A later start takes it away.
pub fn folder_for_terminal(data: &Path) -> Result<PathBuf, CoreError> {
    Ok(folder(data, FOR_TERMINAL)?.keep())
}

/// Takes away what a hard stop left, and what Terminal has read by now. Only before anybody can ask
/// for something new, because nothing tells that from what was left. This is only tidying, so
/// whatever can't be taken away stays until the next start.
pub fn clear_scratch(data: &Path) {
    let top = data.join(SCRATCH);
    // A link could lead to a folder of somebody else's.
    if !is_real_folder(&top) {
        return;
    }
    for entry in fs::read_dir(&top).into_iter().flatten().flatten() {
        let (path, name) = (entry.path(), entry.file_name());
        let begins = |with: &str| name.to_string_lossy().starts_with(with);
        let was_read = || {
            let made = entry.metadata().and_then(|found| found.modified());
            made.is_ok_and(|made| made.elapsed().is_ok_and(|ago| ago > TERMINAL_HAS))
        };
        if !begins(OURS) && !(begins(FOR_TERMINAL) && was_read()) {
            continue;
        }
        // Neither follows a link, and Nonlinear makes none in here.
        if is_real_folder(&path) {
            let _ = fs::remove_dir_all(&path);
        } else if is_plain_file(&path) {
            let _ = fs::remove_file(&path);
        }
    }
    // Only if nothing is left in it.
    let _ = fs::remove_dir(&top);
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use std::fs::{File, create_dir, write};
    use std::os::unix::fs::symlink;
    use std::time::SystemTime;

    use super::*;

    #[test]
    fn a_start_takes_away_what_was_left_and_nothing_else() {
        let dir = TempDir::new().unwrap();
        let (data, outside) = (dir.path().join("data"), dir.path().join("outside"));
        create_dir(&data).unwrap();
        create_dir(&outside).unwrap();
        write(outside.join("work"), "mine").unwrap();
        let left = scratch_folder(&data).unwrap().keep();
        symlink(&outside, left.join("link")).unwrap();
        let file = scratch_file(&data).unwrap().keep().unwrap().1;
        let (read, unread) = (
            folder_for_terminal(&data).unwrap(),
            folder_for_terminal(&data).unwrap(),
        );
        let long_ago = SystemTime::now() - TERMINAL_HAS * 2;
        File::open(&read).unwrap().set_modified(long_ago).unwrap();
        let top = data.join(SCRATCH);
        write(top.join("notes"), "mine").unwrap();
        symlink(&outside, top.join("once-link")).unwrap();
        for closed in [&top, &left, &unread] {
            let mode = fs::metadata(closed).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o700, "{}", closed.display());
        }

        clear_scratch(&data);
        assert!(!left.exists() && !file.exists() && !read.exists());
        // Terminal may not have come to this one yet.
        assert!(unread.exists() && top.join("notes").exists());
        assert!(outside.join("work").exists());

        // Nothing is made or cleared behind a link, and nothing is made elsewhere instead.
        fs::rename(&top, dir.path().join("away")).unwrap();
        symlink(&outside, &top).unwrap();
        create_dir(outside.join("once-theirs")).unwrap();
        clear_scratch(&data);
        assert!(outside.join("once-theirs").exists());
        assert!(scratch_folder(&data).is_err() && folder_for_terminal(&data).is_err());
    }
}
