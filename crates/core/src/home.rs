//! The data folder and its lock.

use std::collections::VecDeque;
use std::ffi::OsString;
use std::fs::{self, DirBuilder, File, Permissions, TryLockError};
use std::io;
use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
use std::path::{self, Component, Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant};

use crate::CoreError;
use crate::error::disk_words;

/// What to do about a refused data folder.
const INSTEAD: &str = "Set NONLINEAR_HOME to a different folder.";
/// The file that carries the lock.
const LOCK: &str = "nonlinear.lock";
/// How long a held lock is waited for, and how often it is tried meanwhile.
const LOCK_WAIT: Duration = Duration::from_secs(1);
const LOCK_PAUSE: Duration = Duration::from_millis(20);

/// The data folder, held by one program at a time.
#[derive(Debug)]
pub struct Home {
    pub dir: PathBuf,
    /// Locked until this is dropped.
    lock: File,
}

impl Home {
    /// Opens a data folder, making it if needed. The real data folder is refused.
    pub fn open(dir: &Path) -> Result<Home, CoreError> {
        Home::open_outside(dir, &real_data_folder()?)
    }

    /// Where a data folder is, for a program that only reads what the server left
    /// there. The real data folder is refused, as when opening one.
    pub fn place(dir: &Path) -> Result<PathBuf, CoreError> {
        outside(dir, &real_data_folder()?, INSTEAD)
    }

    fn open_outside(dir: &Path, real: &Path) -> Result<Home, CoreError> {
        let failed = |error: io::Error| CoreError::Invalid(disk_words(dir, &error));
        // Decide before anything is created or changed.
        let resolved = outside(dir, real, INSTEAD)?;

        DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&resolved)
            .map_err(failed)?;
        // Take away other people's access, and never add to the owner's.
        let mode = fs::metadata(&resolved)
            .map_err(failed)?
            .permissions()
            .mode();
        fs::set_permissions(&resolved, Permissions::from_mode(mode & 0o700)).map_err(failed)?;

        // Nothing is ever written to this file. It only carries the lock.
        let lock = File::options()
            .append(true)
            .create(true)
            .open(resolved.join(LOCK))
            .map_err(failed)?;
        match lock_soon(&lock) {
            Ok(()) => Ok(Home {
                dir: resolved,
                lock,
            }),
            Err(TryLockError::WouldBlock) => Err(CoreError::Invalid(format!(
                "Nonlinear is already open on the folder {}. Close the other copy first.",
                dir.display()
            ))),
            Err(TryLockError::Error(error)) => Err(failed(error)),
        }
    }
}

impl Home {
    /// Whether the folder at its path is still the one that was opened. After it
    /// was moved or replaced, the database that is open and the files beside it
    /// would be in two places.
    pub(crate) fn is_in_place(&self) -> bool {
        let there = fs::symlink_metadata(self.dir.join(LOCK));
        match (self.lock.metadata(), there) {
            (Ok(mine), Ok(there)) => (mine.dev(), mine.ino()) == (there.dev(), there.ino()),
            (_, Err(error)) => error.kind() != io::ErrorKind::NotFound,
            // A disk that can't say is no sign that the folder was moved.
            (Err(_), _) => true,
        }
    }
}

/// Where the owner's real data is.
pub(crate) fn real_data_folder() -> Result<PathBuf, CoreError> {
    match std::env::home_dir() {
        Some(user) => Ok(user.join("Library/Application Support/Nonlinear")),
        None => Err(CoreError::Internal(
            "Nonlinear can't find your home folder, so it can't tell which data folder \
             is the real one."
                .into(),
        )),
    }
}

/// Where a path leads, as `resolve` gives it. Refused, with what to do instead,
/// if that is the real data folder or somewhere in it.
pub(crate) fn outside(dir: &Path, real: &Path, instead: &str) -> Result<PathBuf, CoreError> {
    let failed = |error: io::Error| CoreError::Invalid(disk_words(dir, &error));
    let resolved = resolve(dir).map_err(failed)?;
    if is_inside(&resolved, &resolve(real).map_err(failed)?) {
        return Err(CoreError::Invalid(format!(
            "{} is the real data folder, and this test version won't use it. {instead}",
            dir.display()
        )));
    }
    Ok(resolved)
}

/// Takes the lock, trying again for a short while if it is held. A program that
/// is being started holds a copy of every open file until it is under way, so a
/// lock that was just let go can still look held.
fn lock_soon(lock: &File) -> Result<(), TryLockError> {
    let since = Instant::now();
    loop {
        match lock.try_lock() {
            Err(TryLockError::WouldBlock) if since.elapsed() < LOCK_WAIT => {
                thread::sleep(LOCK_PAUSE);
            }
            done => return done,
        }
    }
}

/// The path with every link followed and every ".." applied, whether or not it
/// exists yet.
pub(crate) fn resolve(path: &Path) -> io::Result<PathBuf> {
    let parts = |path: &Path| -> Vec<OsString> {
        path.components()
            .filter(|part| *part != Component::CurDir)
            .map(|part| part.as_os_str().to_owned())
            .collect()
    };
    let mut ahead: VecDeque<OsString> = parts(&path::absolute(path)?).into();
    let mut done = PathBuf::new();
    let mut links = 0;
    while let Some(part) = ahead.pop_front() {
        if part == ".." {
            done.pop();
            continue;
        }
        done.push(&part);
        // Fails for anything that isn't a link, including what doesn't exist.
        if let Ok(target) = fs::read_link(&done) {
            links += 1;
            if links > 40 {
                return Err(io::Error::other("too many links"));
            }
            done.pop();
            for part in parts(&target).into_iter().rev() {
                ahead.push_front(part);
            }
        }
    }
    Ok(done)
}

/// Whether `dir` is `real` or somewhere in it.
pub(crate) fn is_inside(dir: &Path, real: &Path) -> bool {
    // The usual Mac disk ignores capital letters.
    let lower = |path: &Path| PathBuf::from(path.to_string_lossy().to_lowercase());
    if lower(dir).starts_with(lower(real)) {
        return true;
    }
    // One folder can have two paths, so compare what is on disk too.
    identity(real).is_some_and(|real| dir.ancestors().any(|a| identity(a) == Some(real)))
}

/// Whether two paths are one folder. Unlike in `is_inside`, names that differ
/// only in capitals count only if the disk says so.
pub(crate) fn is_same(one: &Path, other: &Path) -> bool {
    one == other || identity(one).is_some_and(|one| identity(other) == Some(one))
}

/// What tells a folder on disk from every other.
fn identity(path: &Path) -> Option<(u64, u64)> {
    fs::metadata(path).map(|m| (m.dev(), m.ino())).ok()
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::os::unix::fs::symlink;
    use std::path::{Path, PathBuf};

    use tempfile::TempDir;

    use super::Home;

    /// A stand-in for the real data folder, so a mistake here touches nothing real.
    fn check(build: impl FnOnce(&Path) -> PathBuf, exists: bool) {
        let dir = TempDir::new().unwrap();
        let top = dir.path();
        let real = top.join("Support/Nonlinear");
        fs::create_dir_all(top.join("Support/other")).unwrap();
        if exists {
            fs::create_dir(&real).unwrap();
        }
        let tried = build(top);
        let e = Home::open_outside(&tried, &real).unwrap_err().to_string();
        assert!(e.contains("real data folder"), "{}: {e}", tried.display());
        assert_eq!(real.exists(), exists, "{}", tried.display());
        if exists {
            assert_eq!(fs::read_dir(&real).unwrap().count(), 0);
        }
    }

    #[test]
    fn the_real_folder_is_refused_however_it_is_written() {
        for exists in [true, false] {
            check(|top| top.join("Support/Nonlinear"), exists);
            check(|top| top.join("Support/Nonlinear/"), exists);
            check(|top| top.join("Support/other/../Nonlinear"), exists);
            check(|top| top.join("Support/missing/../Nonlinear"), exists);
            check(|top| top.join("support/nonlinear"), exists);
            check(|top| top.join("Support/Nonlinear/inside"), exists);
            check(
                |top| {
                    symlink(top.join("Support/Nonlinear"), top.join("link")).unwrap();
                    top.join("link")
                },
                exists,
            );
            check(
                |top| {
                    symlink("Support", top.join("link")).unwrap();
                    top.join("link/Nonlinear")
                },
                exists,
            );
        }
    }

    #[test]
    fn a_folder_beside_the_real_one_is_allowed() {
        let dir = TempDir::new().unwrap();
        let real = dir.path().join("Nonlinear");
        Home::open_outside(&dir.path().join("Nonlinear-test"), &real).unwrap();
        assert!(!real.exists());
    }
}
