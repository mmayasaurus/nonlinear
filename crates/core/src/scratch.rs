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

use tempfile::Builder;

use crate::CoreError;
use crate::backup_opened::{is_plain_file, is_real_folder};
use crate::files::{make_folder, write_failed};
use crate::remains::SCRATCH;

/// How the name of each folder in there begins.
const OURS: &str = "once-";
const FOR_TERMINAL: &str = "terminal-";
/// Terminal can take long to start, and reads its program only then. Nonlinear can have been
/// started again by that time.
const TERMINAL_HAS: Duration = Duration::from_secs(24 * 60 * 60);
/// The note in each folder that Nonlinear made. It names that very folder, because a person may have
/// one that is called the same.
const NOTE: &str = ".nonlinear";
/// All that Nonlinear and git put into these folders. Whoever puts something else there adds it
/// here, or it stays.
const FILES: [&str; 9] = [
    "HEAD",
    "HEAD.lock",
    "config",
    "config.lock",
    "index",
    "index.lock",
    "asked",
    "answered",
    "Practice.md",
];
const FILES_BEGIN: [&str; 2] = ["sharedindex", "Sign in to "];
/// What is inside of another one comes first.
const FOLDERS: [&str; 6] = [
    "objects/info",
    "objects/pack",
    "objects",
    "refs/heads",
    "refs/tags",
    "refs",
];

fn note(folder: &Path) -> String {
    let name = folder.file_name().unwrap_or_default().to_string_lossy();
    format!("Nonlinear made the folder {name} for a moment, and takes it away again by itself.\n")
}

fn make(data: &Path, begins: &str) -> Result<PathBuf, CoreError> {
    let top = data.join(SCRATCH);
    make_folder(data, &top)?;
    let make = || {
        let mut new = Builder::new();
        new.prefix(begins)
            .permissions(Permissions::from_mode(0o700));
        let new = new.tempdir_in(&top)?;
        fs::write(new.path().join(NOTE), note(new.path()))?;
        Ok(new.keep())
    };
    make().map_err(|error| write_failed(data, error))
}

/// A folder that goes as soon as nobody holds it any more.
pub struct Scratch(PathBuf);

impl Scratch {
    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        take_away(&self.0);
    }
}

pub fn scratch_folder(data: &Path) -> Result<Scratch, CoreError> {
    make(data, OURS).map(Scratch)
}

/// A folder for a program that Terminal runs. Nobody hears when Terminal has read it, so it stays,
/// also if Nonlinear is quit. A later start takes it away.
pub fn folder_for_terminal(data: &Path) -> Result<PathBuf, CoreError> {
    make(data, FOR_TERMINAL)
}

/// Takes away a folder with a note that names it, and nothing in it that somebody else put there.
fn take_away(folder: &Path) {
    let at = folder.join(NOTE);
    let has_note = is_real_folder(folder) && is_plain_file(&at);
    if !has_note || fs::read_to_string(&at).ok() != Some(note(folder)) {
        return;
    }
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let (path, name) = (entry.path(), entry.file_name());
        let name = name.to_string_lossy();
        let begins = || FILES_BEGIN.iter().any(|with| name.starts_with(with));
        if (FILES.contains(&&*name) || begins()) && is_plain_file(&path) {
            let _ = fs::remove_file(path);
        }
    }
    // Each of these fails if anything is in it.
    for name in FOLDERS {
        let at = folder.join(name);
        // What lies in a linked folder is somebody else's, also if it's empty.
        if at.parent().is_some_and(is_real_folder) {
            let _ = fs::remove_dir(at);
        }
    }
    if fs::read_dir(folder).is_ok_and(|left| left.count() == 1) {
        let _ = fs::remove_file(at);
        let _ = fs::remove_dir(folder);
    }
}

/// Takes away what a hard stop left, and what Terminal has long had. Only before anybody can ask for
/// something new, because nothing tells that from what was left. This is only tidying, so whatever
/// can't be taken away stays until the next start.
pub fn clear_scratch(data: &Path) {
    let top = data.join(SCRATCH);
    // A link could lead to a folder of somebody else's.
    if !is_real_folder(&top) {
        return;
    }
    for entry in fs::read_dir(&top).into_iter().flatten().flatten() {
        let name = entry.file_name();
        let begins = |with: &str| name.to_string_lossy().starts_with(with);
        let is_old = || {
            let made = entry.metadata().and_then(|found| found.modified());
            made.is_ok_and(|made| made.elapsed().is_ok_and(|ago| ago > TERMINAL_HAS))
        };
        if begins(OURS) || (begins(FOR_TERMINAL) && is_old()) {
            take_away(&entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use std::fs::{File, create_dir, write};
    use std::mem::forget;
    use std::os::unix::fs::symlink;
    use std::time::SystemTime;

    use tempfile::TempDir;

    use super::*;

    #[test]
    fn a_start_takes_away_what_was_left_and_nothing_else() {
        let dir = TempDir::new().unwrap();
        let (data, outside) = (dir.path().join("data"), dir.path().join("outside"));
        create_dir(&data).unwrap();
        create_dir(&outside).unwrap();
        write(outside.join("work"), "mine").unwrap();
        create_dir(outside.join("info")).unwrap();
        // As after a hard stop: nobody was left to take it away.
        let leave = || {
            let left = scratch_folder(&data).unwrap();
            let path = left.path().to_owned();
            forget(left);
            path
        };
        let (left, linked) = (leave(), leave());
        write(left.join("Sign in to X.command"), "").unwrap();
        fs::create_dir_all(left.join("refs/heads")).unwrap();
        symlink(&outside, linked.join("objects")).unwrap();
        let terminal = |hours: u64| {
            let folder = folder_for_terminal(&data).unwrap();
            let made = SystemTime::now() - Duration::from_secs(hours * 3600);
            File::open(&folder).unwrap().set_modified(made).unwrap();
            folder
        };
        let (read, unread) = (terminal(48), terminal(1));
        let top = data.join(SCRATCH);
        for closed in [&top, &left, &unread] {
            let mode = fs::metadata(closed).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o700, "{}", closed.display());
        }
        // Somebody else's, whatever it is called, and also with our note in it.
        let theirs = ["once-upon/a time", "once-copied/config", "once-list.txt"];
        for name in &theirs[..2] {
            create_dir(top.join(name).parent().unwrap()).unwrap();
        }
        fs::copy(left.join(NOTE), top.join("once-copied").join(NOTE)).unwrap();
        let mut theirs = theirs.map(|name| top.join(name)).to_vec();
        theirs.push(leave().join("refs"));
        for file in &theirs {
            write(file, "mine").unwrap();
        }
        symlink(&outside, top.join("once-link")).unwrap();

        clear_scratch(&data);
        for file in &theirs {
            assert!(file.exists(), "{}", file.display());
        }
        assert!(!left.exists() && !read.exists());
        assert!(
            unread.exists(),
            "Terminal may not have come to this one yet"
        );
        assert!(linked.join("objects/work").exists());
        assert!(linked.join("objects/info").exists());

        // Nothing is made or cleared behind a link, and nothing is made elsewhere instead.
        let (behind, away) = (leave(), dir.path().join("away"));
        fs::rename(&top, &away).unwrap();
        symlink(&away, &top).unwrap();
        clear_scratch(&data);
        assert!(behind.exists());
        assert!(scratch_folder(&data).is_err() && folder_for_terminal(&data).is_err());
    }
}
