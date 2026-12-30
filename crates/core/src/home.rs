//! The data folder and its lock.

use std::collections::VecDeque;
use std::ffi::OsString;
use std::fs::{self, DirBuilder, File, Metadata, Permissions, TryLockError};
use std::io;
use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
use std::path::{self, Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_wire::{EVERYDAY_FOLDER as REAL, everyday_folder, name_key, plain};

use crate::backup_make::DATABASE;
use crate::error::{ToGoBackTo, about_path, disk_words, go_on_from};
use crate::moved::Moved;
use crate::sizes::{DATA_FOLDER, PATH, at_most, leaves_room};
use crate::{CantUse, CoreError, Lacking, Odd};

/// What to do about a refused data folder.
const INSTEAD: &str = "Set NONLINEAR_HOME to a different folder.";
/// The file that carries the lock.
pub(crate) const LOCK: &str = "nonlinear.lock";
/// The files that are opened by name in a data folder: the lock, the database and
/// what SQLite may keep beside it.
const OPENED: [&str; 5] = [LOCK, DATABASE, LOG, INDEX, JOURNAL];
/// Where SQLite keeps the newest changes until it puts them into the database.
pub(crate) const LOG: &str = "nonlinear.db-wal";
/// Where it keeps, for everybody who has the database open, what is where in the log.
pub(crate) const INDEX: &str = "nonlinear.db-shm";
/// Where it keeps what was in the database before a change, but only until the
/// database has a log.
pub(crate) const JOURNAL: &str = "nonlinear.db-journal";
/// What to do before any of these files is touched. The checks run before each
/// backup too, and a server would go on writing into the file that was there.
const STOP: &str = "Stop Nonlinear first, if it runs on this folder.";
/// How long a held lock is waited for, and how often it is tried meanwhile.
const LOCK_WAIT: Duration = Duration::from_secs(1);
const LOCK_PAUSE: Duration = Duration::from_millis(20);

/// The data folder, held by one program at a time.
///
/// Every program can open a folder for test data, with `open`:
///
/// ```
/// let _ = nonlinear_core::Home::open;
/// ```
///
/// The everyday one is only for the app that the owner uses, so other builds have no call
/// for it:
#[cfg_attr(
    not(feature = "everyday"),
    doc = "```compile_fail\nlet _ = nonlinear_core::Home::everyday;\n```"
)]
#[derive(Debug)]
pub struct Home {
    pub dir: PathBuf,
    lock: File,
    let_go: AtomicBool,
    /// Which files the database and its log were once it was open. Nothing before
    /// that, and nothing for a log whose disk has no number for it yet: see `number_of_log`.
    database: Option<(u64, u64)>,
    log: Mutex<Option<(u64, u64)>>,
    /// Whether a database is made if there is none.
    may_begin: bool,
    /// Whether it was opened as the owner's own.
    everyday: bool,
}

impl Home {
    /// Opens a data folder, making it if needed. The real data folder is refused.
    pub fn open(dir: &Path) -> Result<Home, CoreError> {
        Home::open_outside(dir, &real_data_folder()?)
    }

    /// Where a data folder is, for a program that only reads what the server left
    /// there. The real data folder is refused, as when opening one.
    pub fn place(dir: &Path) -> Result<PathBuf, CoreError> {
        outside(dir, &real_data_folder()?, DATA_FOLDER, INSTEAD)
    }

    /// Opens the everyday data folder, the owner's real one, making it if needed. It is where
    /// `HOME` says, and it may be a link to another disk.
    #[cfg(all(feature = "everyday", not(debug_assertions)))]
    pub fn everyday() -> Result<Home, CoreError> {
        let real = real_data_folder()?;
        let failed = |error: io::Error| CoreError::Invalid(disk_words(&real, &error));
        let resolved = resolve(&real).map_err(failed)?;
        // An empty folder in its place would look as if everything were gone.
        if real.is_symlink() && !resolved.exists() {
            return Err(CantUse::LeadsNowhere(resolved.clone()).because(about_path(
                "Nonlinear's folder is a link to the folder below, and that isn't there. If it is \
                 on another disk, connect that disk, then try again.",
                &resolved,
            )));
        }
        leaves_room(
            DATA_FOLDER,
            &resolved,
            "Move Nonlinear's folder to a shorter path.",
        )?;
        let home = Home::open_resolved(&real, resolved)?;
        Ok(Home {
            everyday: true,
            ..home
        })
    }

    /// Whether this is the owner's own. In a build that has no way to open that one, it never is.
    pub fn is_everyday(&self) -> bool {
        self.everyday
    }

    fn open_outside(dir: &Path, real: &Path) -> Result<Home, CoreError> {
        // Decide before anything is created or changed.
        Home::open_resolved(dir, outside(dir, real, DATA_FOLDER, INSTEAD)?)
    }

    /// Opens the folder that `dir` leads to.
    fn open_resolved(dir: &Path, resolved: PathBuf) -> Result<Home, CoreError> {
        let failed = |error: io::Error| CoreError::Invalid(disk_words(dir, &error));
        can_be_opened(&resolved)?;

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
                let_go: AtomicBool::new(false),
                database: None,
                log: Mutex::new(None),
                may_begin: true,
                everyday: false,
            }),
            Err(TryLockError::WouldBlock) => Err(CantUse::AlreadyOpen.because(about_path(
                "Nonlinear is already open on the folder below. Close the other copy first.",
                dir,
            ))),
            Err(TryLockError::Error(error)) => Err(failed(error)),
        }
    }

    /// For whoever knows that there was a database here. Opening the store then makes none. An
    /// empty Nonlinear in the place of another would look as if everything were gone.
    pub fn only_what_is_there(self) -> Home {
        Home {
            may_begin: false,
            ..self
        }
    }

    /// Refuses to begin a new database, if that was said.
    pub(crate) fn may_begin(&self) -> Result<(), CoreError> {
        if self.may_begin {
            return Ok(());
        }
        Err(CantUse::NothingThere.because(about_path(
            "There is no database in the folder below, or only an empty one, and there was another \
             before. So Nonlinear doesn't start, and nothing new was made. Put back what was \
             there, then try again.",
            &self.dir,
        )))
    }

    /// Where the database is, for whoever is about to open it. Looked at again
    /// each time: something else may have been put in its place since the folder
    /// was opened.
    pub(crate) fn database(&self) -> Result<PathBuf, CoreError> {
        can_be_opened(&self.dir)?;
        Ok(self.dir.join(DATABASE))
    }

    /// How big a file in the folder is, or nothing if it isn't there.
    pub(crate) fn size(&self, name: &str) -> Result<Option<u64>, CoreError> {
        size(&self.dir, name)
    }

    /// Notes which files the database and its log are, for `moved`. For whoever
    /// has just opened it: before that they may not be there yet.
    ///
    /// SQLite goes on with the same log for as long as one connection is open,
    /// whatever it puts from there into the database and whoever else comes and
    /// goes. It takes the file away only when the last one closes.
    pub(crate) fn database_is_open(&mut self) -> Result<(), CoreError> {
        let meta = |name: &str| {
            fs::symlink_metadata(self.dir.join(name))
                .map_err(|error| CoreError::Internal(disk_words(&self.dir, &error)))
        };
        let (database, log) = (meta(DATABASE)?, meta(LOG)?);
        self.database = Some(number(&database));
        *self.log.lock().unwrap_or_else(PoisonError::into_inner) = number_of_log(&log);
        Ok(())
    }

    // Only under BEGIN IMMEDIATE. No other writer can extend or checkpoint
    // the log. Zeroes beyond the last frame have no page number or checksum.
    pub(crate) fn room_in_log(&self, bytes: u64) -> Result<(), CoreError> {
        let failed = |e| CoreError::Internal(disk_words(&self.dir, &e));
        if self.size(LOG)?.is_some_and(|len| len >= bytes) {
            return Ok(());
        }
        let log = File::options()
            .append(true)
            .open(self.dir.join(LOG))
            .map_err(failed)?;
        let found = log.metadata().map_err(failed)?;
        let is_ours = {
            let mut noted = self.log.lock().unwrap_or_else(PoisonError::into_inner);
            is_the_log(&mut noted, number_of_log(&found))
        };
        if !is_ours || found.nlink() != 1 || !found.is_file() {
            return Err(CoreError::Invalid(
                "The database log moved. Close Nonlinear and check the data folder.".into(),
            ));
        }
        if found.len() < bytes {
            log.set_len(bytes).map_err(failed)?;
            self.note_log();
        }
        Ok(())
    }

    /// Notes which file the log is now, on a disk that gives it a number only with its first
    /// content and takes that away when it is emptied. For whoever has just written to it or
    /// emptied it, and still has the writer.
    pub(crate) fn note_log(&self) {
        if self.database.is_some() {
            let _ = self.has_its_log();
        }
    }

    /// Whether the log at its path is still the one that was noted.
    fn has_its_log(&self) -> bool {
        // Before looking, or it could be emptied and written again in between.
        let mut noted = self.log.lock().unwrap_or_else(PoisonError::into_inner);
        self.looks(LOG, |there| is_the_log(&mut noted, number_of_log(there)))
    }

    /// What isn't where it was when it was opened, if anything: the folder at its
    /// path, the database in it, or its log. After any of them was moved or
    /// replaced, the database that is open and the files beside it would be in two
    /// places, and what is saved could be gone at the next start.
    ///
    /// A file that was copied into the one that is there can't be seen.
    pub(crate) fn moved(&self) -> Option<Moved> {
        let lock = self.lock.metadata().ok().map(|mine| number(&mine));
        let folder = self.looks(LOCK, |there| lock.is_none_or(|mine| number(there) == mine))
            // With a second name, another folder could be writing into it.
            && self.is_the_one(DATABASE, self.database, |there| there.nlink() == 1);
        if !folder {
            return Some(Moved::Folder);
        }
        let log = self.database.is_none() || self.has_its_log();
        (!log).then_some(Moved::Log)
    }

    /// Once the readers start closing, they can no longer tell a backup what to keep.
    pub(crate) fn begin_let_go(&self) {
        self.let_go.store(true, Ordering::SeqCst);
    }

    /// Lets another program have the folder, although this is still there. For the very end.
    pub(crate) fn let_go(&self) {
        let _ = self.lock.unlock();
    }

    pub(crate) fn has_let_go(&self) -> bool {
        self.let_go.load(Ordering::SeqCst)
    }

    /// Whether the folder at a path is this one: the lock that is held is the file there.
    /// Unlike `moved`, this says nothing about a database, so it also holds once that is
    /// closed.
    pub fn is_the_folder_at(&self, dir: &Path) -> bool {
        let mine = self.lock.metadata().ok().map(|mine| number(&mine));
        let there = fs::symlink_metadata(dir.join(LOCK)).ok();
        mine.is_some() && mine == there.map(|there| number(&there))
    }

    /// Whether the database that was opened is still where it was, whatever has
    /// become of the log.
    pub(crate) fn has_its_database(&self) -> bool {
        self.is_the_one(DATABASE, self.database, |_| true)
    }

    /// Whether a file is still the one that was noted, if one was, and is right
    /// besides.
    fn is_the_one(
        &self,
        name: &str,
        noted: Option<(u64, u64)>,
        right: impl Fn(&Metadata) -> bool,
    ) -> bool {
        noted.is_none_or(|mine| self.looks(name, |there| number(there) == mine && right(there)))
    }

    /// Whether what is there under a name looks right. A disk that can't say is no
    /// sign that something was moved.
    ///
    /// Never by opening it: when a program closes a file of its own, the system
    /// lets go of all the locks that it has on that file, SQLite's too.
    fn looks(&self, name: &str, right: impl FnOnce(&Metadata) -> bool) -> bool {
        fs::symlink_metadata(self.dir.join(name)).map_or_else(
            |error| error.kind() != io::ErrorKind::NotFound,
            |there| right(&there),
        )
    }
}

/// Where the owner's real data is, going by `HOME` (and `XDG_DATA_HOME` on Linux).
pub(crate) fn real_data_folder() -> Result<PathBuf, CoreError> {
    match everyday_folder() {
        Some(folder) => Ok(folder),
        None => Err(CoreError::Internal(
            "Nonlinear can't find your home folder, so it can't tell which data folder \
             is the real one."
                .into(),
        )),
    }
}

/// Whether a path reads as the real data folder, or as something in it, in
/// anybody's home. Compared as names are, so that neither capitals nor the way a
/// letter is put together make a difference.
fn reads_as_real(path: &Path) -> bool {
    let names: Vec<String> = plain(path)
        .components()
        .map(|part| name_key(&part.as_os_str().to_string_lossy()))
        .collect();
    names
        .windows(REAL.len())
        .any(|some| some == REAL.map(name_key))
}

/// Where a path leads, as `resolve` gives it. Refused, with what to do instead,
/// if that is the real data folder or somewhere in it. `real` goes by `HOME`,
/// which test runs set to another folder, so whatever is named as the real one is
/// refused too: as it is given, and after each link on the way. So is a path that
/// has more bytes than `room` in the end.
pub(crate) fn outside(
    dir: &Path,
    real: &Path,
    room: usize,
    instead: &str,
) -> Result<PathBuf, CoreError> {
    let failed = |error: io::Error| CoreError::Invalid(disk_words(dir, &error));
    // Each part is looked at, so millions of them would take very long.
    at_most(
        PATH,
        &dir.to_string_lossy(),
        "The path of a folder",
        instead,
    )?;
    let mut named_so = false;
    let resolved = follow(dir, |path| named_so |= reads_as_real(path)).map_err(failed)?;
    if named_so || is_inside(&resolved, &resolve(real).map_err(failed)?) {
        let why = "The folder below is the real data folder, and this test version won't use it.";
        return Err(CoreError::Invalid(about_path(
            &format!("{why} {instead}"),
            dir,
        )));
    }
    leaves_room(room, &resolved, instead)?;
    Ok(resolved)
}

/// Refuses a data folder that SQLite must not get to open as it is now.
fn can_be_opened(dir: &Path) -> Result<(), CoreError> {
    only_ordinary_files(dir)?;
    database_isnt_gone(dir)
}

/// Refuses a data folder whose database is gone while what belongs to it is still
/// there. SQLite would begin an empty one and clear that away, and the newest work
/// would be lost even if the database came back.
///
/// A first start that was cut off never looks like that. It makes the database
/// before anything else, and has filled it before there is a log. In between it
/// leaves an empty one with a journal, which holds nothing.
fn database_isnt_gone(dir: &Path) -> Result<(), CoreError> {
    let holds = |name: &str| Ok::<_, CoreError>(size(dir, name)?.is_some_and(|size| size > 0));
    let database = size(dir, DATABASE)?;
    let gone = match database {
        None => holds(LOG)? || holds(JOURNAL)?,
        Some(0) => holds(LOG)?,
        Some(_) => false,
    };
    if !gone {
        return Ok(());
    }
    let (what, lacking) = match database {
        None => ("missing", Lacking::Missing),
        Some(_) => ("empty", Lacking::Empty),
    };
    Err(CantUse::NoDatabase(lacking).because(about_path(
        &format!(
            "The database nonlinear.db in the folder below is {what}, but a file beside it still \
             holds a part of it, the newest work too, and starting now would lose that. {STOP} Put \
             nonlinear.db back, then try again. If it is gone for good, {}",
            go_on_from(ToGoBackTo::found_in(dir))
        ),
        dir,
    )))
}

/// How big a file in a data folder is, or nothing if it isn't there.
fn size(dir: &Path, name: &str) -> Result<Option<u64>, CoreError> {
    match fs::symlink_metadata(dir.join(name)) {
        Ok(found) => Ok(Some(found.len())),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(CoreError::Invalid(disk_words(dir, &error))),
    }
}

/// Refuses a data folder in which a file that will be opened is anything but an
/// ordinary file with one name. Through a link or a second name, a test copy
/// would write into another database, the real one too, and opening a pipe can
/// wait for ever. No link is followed here.
fn only_ordinary_files(dir: &Path) -> Result<(), CoreError> {
    for name in OPENED {
        let found = match fs::symlink_metadata(dir.join(name)) {
            Ok(found) => found,
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(CoreError::Invalid(disk_words(dir, &error))),
        };
        let (is, why, instead) = if found.is_symlink() {
            (
                Odd::Link,
                "is a link, and Nonlinear follows none there, because it could lead into other \
                 data",
                "If the link points to your own data, put that file itself in its place. If not, \
                 move the link somewhere else",
            )
        } else if !found.is_file() {
            (
                Odd::NoFile,
                "isn't an ordinary file, so Nonlinear can't use it",
                "Move it somewhere else",
            )
        } else if found.nlink() > 1 {
            (
                Odd::SecondName,
                "is the same file as another one somewhere else, so a change here would change \
                 that one too",
                "Put a copy of the file in its place",
            )
        } else {
            continue;
        };
        // The name stands in the sentence, because the end of a long path is cut.
        return Err(CantUse::OddFile { name, is }.because(about_path(
            &format!(
                "The file {name} in the folder below {why}. {STOP} {instead}, then try again."
            ),
            dir,
        )));
    }
    Ok(())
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
    follow(path, |_| ())
}

/// `resolve`, which tells `reads` the whole path as it is given, and again after
/// each link. The last of them is where it leads.
fn follow(path: &Path, mut reads: impl FnMut(&Path)) -> io::Result<PathBuf> {
    let parts = |path: &Path| -> Vec<OsString> {
        path.components()
            .filter(|part| *part != Component::CurDir)
            .map(|part| part.as_os_str().to_owned())
            .collect()
    };
    let given = path::absolute(path)?;
    reads(&given);
    let mut ahead: VecDeque<OsString> = parts(&given).into();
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
            let mut whole = done.clone();
            whole.extend(&ahead);
            reads(&whole);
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
pub(crate) fn identity(path: &Path) -> Option<(u64, u64)> {
    fs::metadata(path).map(|found| number(&found)).ok()
}

/// The disk that a file or folder is on, and its number there.
pub(crate) fn number(found: &Metadata) -> (u64, u64) {
    (found.dev(), found.ino())
}

/// The same for the log, if its disk has a number for it.
///
/// ExFAT and FAT know a file by where its content begins. One without any gets a number that
/// only stands in for that, from the top of the range, and another each time it is emptied.
/// The Mac's own disks never give such numbers: there an empty file has its own for good.
fn number_of_log(found: &Metadata) -> Option<(u64, u64)> {
    const STAND_INS: u64 = 1 << 63;
    (found.len() > 0 || found.ino() < STAND_INS).then(|| number(found))
}

/// Whether the log that is there now is the one that was noted. One without a number says
/// nothing, and neither does the first number after that, which is noted then.
fn is_the_log(noted: &mut Option<(u64, u64)>, there: Option<(u64, u64)>) -> bool {
    match (*noted, there) {
        (Some(mine), Some(there)) => mine == there,
        (_, there) => {
            *noted = there;
            true
        }
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::os::unix::fs::symlink;
    use std::path::{Path, PathBuf};

    use tempfile::TempDir;

    use super::{Home, Moved, is_the_log};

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

    /// A folder in somebody's home, with `HOME` naming a home that has nothing to
    /// do with it. Gives back what opening it came to.
    fn with_another_home(build: impl FnOnce(&Path) -> PathBuf, exists: bool) -> Option<String> {
        let dir = TempDir::new().unwrap();
        let top = dir.path();
        let home = top.join("Users/somebody");
        let support = home.join(super::REAL[0]).join(super::REAL[1]);
        let real = support.join(super::REAL[2]);
        fs::create_dir_all(support.join("other")).unwrap();
        if exists {
            fs::create_dir(&real).unwrap();
        }
        let elsewhere = top.join("scratch").join(PathBuf::from_iter(super::REAL));
        let tried = build(&home);
        let refused = Home::open_outside(&tried, &elsewhere).err()?.to_string();
        assert!(!elsewhere.exists());
        // One that a test itself put there may be a link.
        if exists {
            assert_eq!(fs::read_dir(&real).unwrap().count(), 0);
        } else {
            assert!(!real.exists() || real.is_symlink());
        }
        Some(refused)
    }

    #[test]
    fn the_real_folder_is_refused_whatever_home_says() {
        let [a, b, c] = super::REAL;
        let full = format!("{a}/{b}/{c}");
        let long_s = format!(
            "{a}/{}/{c}",
            b.replacen('S', "\u{17f}", 1).replacen('s', "\u{17f}", 1)
        );
        let mixed = format!("{}/{}/nonLinear", a.to_uppercase(), b.to_lowercase());
        let lower = format!(
            "{}/{}/{}",
            a.to_lowercase(),
            b.to_lowercase(),
            c.to_lowercase()
        );
        type Build<'a> = Box<dyn Fn(&Path) -> PathBuf + 'a>;
        let builds: Vec<Build<'_>> = vec![
            Box::new(|home| home.join(&full)),
            Box::new(|home| home.join(format!("{full}/"))),
            Box::new(|home| home.join(&mixed)),
            // The disk takes this old form of the letter s for the same one.
            Box::new(|home| home.join(&long_s)),
            Box::new(|home| home.join(format!("{full}/inside/deeper"))),
            Box::new(|home| home.join(format!("{lower}/inside"))),
            Box::new(|home| home.join(format!("{a}/{b}/other/../{c}"))),
            Box::new(|home| home.join(format!("{a}/{b}/missing/../{c}"))),
            // Another home, with its accent written in two ways.
            Box::new(|home| home.join(format!("../caf\u{e9}/{full}"))),
            Box::new(|home| home.join(format!("../cafe\u{301}/{full}"))),
            Box::new(|home| {
                let link = home.join("link");
                symlink(home.join(&full), &link).unwrap();
                link
            }),
            Box::new(|home| {
                symlink(format!("{a}/{b}"), home.join("link")).unwrap();
                home.join(format!("link/{c}/inside"))
            }),
            Box::new(|home| {
                symlink(b, home.join(format!("{a}/one"))).unwrap();
                symlink(format!("{a}/one/{c}"), home.join("two")).unwrap();
                home.join("two")
            }),
            Box::new(|home| {
                symlink("..", home.join(format!("{a}/{b}/up"))).unwrap();
                home.join(format!("{a}/{b}/up/{b}/{c}"))
            }),
        ];
        for (number, build) in builds.into_iter().enumerate() {
            for exists in [true, false] {
                let refused = with_another_home(&*build, exists);
                let refused = refused.unwrap_or_else(|| panic!("{number} was opened"));
                assert!(refused.contains("real data folder"), "{number}: {refused}");
            }
        }
    }

    #[test]
    fn a_real_folder_that_is_a_link_is_known_by_its_name() {
        let full = PathBuf::from_iter(super::REAL);
        // As when the owner keeps it on another disk.
        let moved = |home: &Path| {
            let disk = home.join("disk");
            fs::create_dir(&disk).unwrap();
            let real = home.join(&full);
            symlink(&disk, &real).unwrap();
            real
        };
        let refused = with_another_home(moved, false).expect("refused by its own name");
        assert!(refused.contains("real data folder"), "{refused}");
        let through = |home: &Path| {
            let link = home.join("link");
            symlink(moved(home), &link).unwrap();
            link
        };
        let refused = with_another_home(through, false).expect("refused through a link");
        assert!(refused.contains("real data folder"), "{refused}");
    }

    #[test]
    fn a_folder_that_only_looks_a_little_like_the_real_one_is_allowed() {
        let [a, b, c] = super::REAL;
        for path in [
            format!("{a}/{b}/{c}-test"),
            format!("{a}/{b}/other"),
            format!("{a}/{b}/other/{c}"),
            format!("{a}/{c}"),
            format!("{b}/{c}"),
            format!("{a}/{b}/{c}/../another"),
        ] {
            let refused = with_another_home(|home| home.join(&path), false);
            assert_eq!(refused, None, "{path}");
        }
    }

    /// Files on two disks can have the same number.
    #[test]
    fn a_database_on_another_disk_is_another_one() {
        let dir = TempDir::new().unwrap();
        let mut home =
            Home::open_outside(&dir.path().join("data"), &dir.path().join("real")).unwrap();
        // Before one is open, only the folder counts.
        assert_eq!(home.moved(), None);
        fs::write(home.dir.join("nonlinear.db"), "").unwrap();
        fs::write(home.dir.join("nonlinear.db-wal"), "wal").unwrap();
        home.database_is_open().unwrap();
        assert_eq!(home.moved(), None);
        let other = |(disk, file)| [Some((disk + 1, file)), Some((disk, file + 1))];
        let (database, log) = (home.database, *home.log.get_mut().unwrap());
        for log in other(log.unwrap()) {
            *home.log.get_mut().unwrap() = log;
            assert_eq!(home.moved(), Some(Moved::Log));
            assert!(home.has_its_database());
        }
        *home.log.get_mut().unwrap() = log;
        for database in other(database.unwrap()) {
            home.database = database;
            assert_eq!(home.moved(), Some(Moved::Folder));
            assert!(!home.has_its_database());
        }
    }

    #[test]
    fn a_folder_beside_the_real_one_is_allowed() {
        let dir = TempDir::new().unwrap();
        let real = dir.path().join("Nonlinear");
        Home::open_outside(&dir.path().join("Nonlinear-test"), &real).unwrap();
        assert!(!real.exists());
    }

    /// The numbers are those that a real disk with ExFAT gave: none that counts for an empty
    /// log, another one after each time that it was emptied.
    #[test]
    fn a_log_without_a_number_is_no_other_log() {
        let (first, second) = (Some((16_777_244, 11)), Some((16_777_244, 16)));
        let mut noted = None;
        for there in [None, first, first, None, None, second, second] {
            assert!(is_the_log(&mut noted, there), "{there:?}");
            assert_eq!(noted, there);
        }
        assert!(!is_the_log(&mut noted, first));
        assert_eq!(noted, second);
    }

    /// The Mac's own disks have a number for an empty log too, so another one is noticed there,
    /// also before anything was written.
    #[test]
    fn another_empty_log_is_noticed() {
        let dir = TempDir::new().unwrap();
        let mut home =
            Home::open_outside(&dir.path().join("data"), &dir.path().join("real")).unwrap();
        fs::write(home.dir.join("nonlinear.db"), "db").unwrap();
        let log = home.dir.join("nonlinear.db-wal");
        fs::write(&log, "").unwrap();
        home.database_is_open().unwrap();
        assert_eq!(home.moved(), None);
        fs::rename(&log, dir.path().join("aside")).unwrap();
        fs::write(&log, "").unwrap();
        assert_eq!(home.moved(), Some(Moved::Log));
    }

    /// Give a folder on a disk with ExFAT in `BACKUP_EXFAT`. Only a new folder inside it is used.
    /// The log is emptied here before anybody notes that, as when somebody looks at that moment.
    #[test]
    #[ignore = "needs BACKUP_EXFAT on an ExFAT disk"]
    fn an_emptied_log_on_exfat_is_no_other_log() {
        let dir = TempDir::new_in(std::env::var_os("BACKUP_EXFAT").unwrap()).unwrap();
        let mut home =
            Home::open_outside(&dir.path().join("data"), &dir.path().join("real")).unwrap();
        fs::write(home.dir.join("nonlinear.db"), "db").unwrap();
        let log = home.dir.join("nonlinear.db-wal");
        fs::write(&log, "").unwrap();
        home.database_is_open().unwrap();
        for content in ["first", "second"] {
            assert_eq!(home.moved(), None, "empty before the {content} content");
            fs::write(&log, content).unwrap();
            assert_eq!(home.moved(), None, "with the {content} content");
            fs::File::options()
                .write(true)
                .open(&log)
                .unwrap()
                .set_len(0)
                .unwrap();
        }
        fs::write(&log, "third").unwrap();
        home.note_log();
        fs::rename(&log, dir.path().join("aside")).unwrap();
        fs::write(&log, "another one").unwrap();
        assert_eq!(home.moved(), Some(Moved::Log));
    }
}
