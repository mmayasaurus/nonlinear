//! A file of settings that belongs to the owner and to an AI program: reading it, and putting
//! a new text in its place.
//!
//! Its program writes into it whenever it likes, and knows nothing of Nonlinear. So the new
//! file and the old one change places in one step, and then what came out is looked at. If
//! that isn't what the owner has seen, it goes back. What somebody else has written is never
//! gone: it is in the file, or in the copy beside it.

use std::fs::{self, File, Permissions};
use std::io::{self, ErrorKind, Read, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

use jiff::Timestamp;
use rustix::fs::{Access, CWD, RenameFlags, access, renameat_with};
use rustix::io::Errno;
use tempfile::{Builder, NamedTempFile};

/// How large a file of settings is that anybody looks into.
pub(crate) const MOST: u64 = 4 * 1024 * 1024;

/// What the name of a copy ends with, before its time.
const COPY: &str = "before-nonlinear";

/// How often what came out goes back, if its program writes a new one each time.
const TRIES: usize = 100;

/// A file as it was read.
pub(crate) struct Seen {
    /// Where it was looked for. It can be a link.
    name: PathBuf,
    /// Where it really is.
    file: PathBuf,
    /// Nothing if there is no file yet.
    pub text: Option<String>,
}

/// Why a file can't be read. No error of the system's is passed on, because it can have a
/// path in it.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Unread {
    NoFolder,
    CantOpen,
    NotAFile,
    TooLarge,
    NoText,
}

/// Reads it, wherever a link leads.
pub(crate) fn read(name: &Path) -> Result<Seen, Unread> {
    if !name.parent().is_some_and(Path::is_dir) {
        return Err(Unread::NoFolder);
    }
    let seen = |file: PathBuf, text| Seen {
        name: name.into(),
        file,
        text,
    };
    match fs::symlink_metadata(name) {
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(seen(name.into(), None)),
        _ => {}
    }
    let file = name.canonicalize().map_err(|_| Unread::CantOpen)?;
    let about = file.metadata().map_err(|_| Unread::CantOpen)?;
    if !about.is_file() {
        return Err(Unread::NotAFile);
    }
    let opened = File::open(&file).map_err(|_| Unread::CantOpen)?;
    let mut bytes = Vec::new();
    // It can have grown since.
    let read = opened.take(MOST + 1).read_to_end(&mut bytes);
    read.map_err(|_| Unread::CantOpen)?;
    if bytes.len() as u64 > MOST {
        return Err(Unread::TooLarge);
    }
    let text = String::from_utf8(bytes).map_err(|_| Unread::NoText)?;
    Ok(seen(file, Some(text)))
}

/// Why nothing was written.
#[derive(Debug)]
pub(crate) enum NotWritten {
    /// It isn't the file any more that was seen.
    Changed,
    Failed(io::Error),
    /// Its program wrote at the same moment, and what came out couldn't go back. It is kept
    /// beside the settings, and nobody can say which of the two is in them.
    KeptBeside,
}

impl From<io::Error> for NotWritten {
    fn from(error: io::Error) -> Self {
        NotWritten::Failed(error)
    }
}

/// Lets two files change places. In a test somebody else comes in between here.
type Swap<'a> = &'a dyn Fn(&Path, &Path) -> io::Result<()>;

impl Seen {
    /// Whether the owner lets anybody change it. Putting another file in its place would work
    /// all the same, but whoever has taken away the right to write, or has locked it, meant
    /// something by that.
    pub(crate) fn may_change(&self) -> bool {
        let folder = |file: &Path| {
            let folder = file.parent().unwrap_or(file);
            access(folder, Access::WRITE_OK | Access::EXEC_OK).is_ok()
        };
        let file = self.text.is_none() || access(&self.file, Access::WRITE_OK).is_ok();
        file && folder(&self.file) && folder(&self.name)
    }

    /// Puts a new text in its place, all of it or nothing, if it is still the same file. The
    /// old one is kept beside it, and for a link beside that. Whoever may read it stays the
    /// same.
    pub(crate) fn replace(&self, text: &str) -> Result<(), NotWritten> {
        self.replace_with(text, &swap)
    }

    fn replace_with(&self, text: &str, swap: Swap) -> Result<(), NotWritten> {
        let new = beside(&self.file)?;
        new.as_file().write_all(text.as_bytes())?;
        let mode = match &self.text {
            Some(_) => self.who_may()?,
            None => Permissions::from_mode(0o600),
        };
        new.as_file().set_permissions(mode)?;
        new.as_file().sync_all()?;
        let Some(before) = &self.text else {
            // Never over one that somebody has made just now.
            let put = new.persist_noclobber(&self.file);
            put.map_err(|error| match error.error.kind() {
                ErrorKind::AlreadyExists => NotWritten::Changed,
                _ => NotWritten::Failed(error.error),
            })?;
            self.settle();
            return Ok(());
        };
        // Until something goes back, its program could read ours, and write that again without
        // its own last change. So nothing is swapped that has changed already.
        self.last_look(before)?;
        match swap(new.path(), &self.file) {
            Ok(()) => {}
            Err(error) if error.kind() == ErrorKind::NotFound => return Err(NotWritten::Changed),
            Err(error) if cant_swap(&error) => return self.write_over(new, before),
            Err(error) => return Err(error.into()),
        }
        // From here on the old file is where the new one was, and goes away with it. So on
        // each way out of here it has to be in its place again, or beside it.
        let old = new;
        let came_out = fs::read(old.path());
        let is_seen = came_out.as_ref().is_ok_and(|out| out == before.as_bytes());
        let (old, why) = match is_seen {
            true => match self.keep(old) {
                Ok(()) => {
                    self.settle();
                    return Ok(());
                }
                Err((old, why)) => (old, NotWritten::Failed(why)),
            },
            false => (old, NotWritten::Changed),
        };
        let is_back = self.put_back(old, text.as_bytes(), came_out.ok(), swap);
        self.settle();
        Err(if is_back { why } else { NotWritten::KeptBeside })
    }

    /// As late as it can be.
    fn last_look(&self, before: &str) -> Result<(), NotWritten> {
        match fs::read(&self.file) {
            Ok(now) if now == before.as_bytes() => Ok(()),
            Err(error) if error.kind() != ErrorKind::NotFound => Err(error.into()),
            _ => Err(NotWritten::Changed),
        }
    }

    /// Who may read and write it now.
    fn who_may(&self) -> Result<Permissions, NotWritten> {
        match self.file.metadata() {
            Ok(about) => Ok(Permissions::from_mode(about.permissions().mode() & 0o777)),
            Err(error) if error.kind() == ErrorKind::NotFound => Err(NotWritten::Changed),
            Err(error) => Err(error.into()),
        }
    }

    /// Gives the file back what came out of it, instead of the text `ours`. If its program has
    /// written another one by then, that is the newest, and it goes in instead, until nothing
    /// newer comes out. `came_out` is nothing if it couldn't be read. Says whether the file
    /// has it back.
    fn put_back(
        &self,
        old: NamedTempFile,
        ours: &[u8],
        came_out: Option<Vec<u8>>,
        swap: Swap,
    ) -> bool {
        let (mut is_there, mut goes_back) = (Some(ours.to_vec()), came_out);
        for _ in 0..TRIES {
            if swap(old.path(), &self.file).is_err() {
                break;
            }
            match fs::read(old.path()) {
                Ok(out) if Some(&out) == is_there.as_ref() => return true,
                Ok(newer) => {
                    is_there = goes_back;
                    goes_back = Some(newer);
                }
                Err(_) => break,
            }
        }
        // Nobody can say whether it is anywhere else. So it stays beside it.
        let _ = self.keep(old).map_err(|(old, _)| old.keep());
        false
    }

    /// For a disk that can't let two files change places. What is written between the last look
    /// and the next step is lost there.
    fn write_over(&self, new: NamedTempFile, before: &str) -> Result<(), NotWritten> {
        let old = beside(&self.name)?;
        old.as_file().write_all(before.as_bytes())?;
        old.as_file().set_permissions(self.who_may()?)?;
        old.as_file().sync_all()?;
        self.last_look(before)?;
        new.persist(&self.file).map_err(|error| error.error)?;
        // It is done by now. If the copy can't have its name, it keeps the one that it has.
        let _ = self.keep(old).map_err(|(old, _)| old.keep());
        self.settle();
        Ok(())
    }

    /// Keeps a file beside the settings, under a name that nothing has yet. Gives it back if
    /// that can't be done.
    fn keep(&self, mut old: NamedTempFile) -> Result<(), (NamedTempFile, io::Error)> {
        let time = Timestamp::now().strftime("%Y-%m-%dT%H-%M-%SZ").to_string();
        let name = self.name.file_name().unwrap_or_default().to_string_lossy();
        for nth in 1..100 {
            let more = if nth == 1 {
                String::new()
            } else {
                format!("-{nth}")
            };
            let copy = self
                .name
                .with_file_name(format!("{name}.{COPY}-{time}{more}"));
            old = match old.persist_noclobber(copy) {
                Ok(_) => return Ok(()),
                Err(error) => match error.error.kind() {
                    ErrorKind::AlreadyExists => error.file,
                    // The link is on another disk than the file.
                    ErrorKind::CrossesDevices => match moved(&error.file, &self.name) {
                        Ok(moved) => moved,
                        Err(why) => return Err((error.file, why)),
                    },
                    _ => return Err((error.file, error.error)),
                },
            };
        }
        Err((old, ErrorKind::AlreadyExists.into()))
    }

    /// It is in place. Only a power cut right now could still undo it.
    fn settle(&self) {
        for file in [&self.file, &self.name] {
            let folder = file.parent().unwrap_or(file);
            let _ = File::open(folder).and_then(|folder| folder.sync_all());
        }
    }
}

/// A new file that nobody else can read yet, in the same folder. It goes again by itself.
fn beside(file: &Path) -> io::Result<NamedTempFile> {
    let folder = file.parent().ok_or(ErrorKind::NotFound)?;
    Builder::new()
        .prefix(".nonlinear-")
        .permissions(Permissions::from_mode(0o600))
        .tempfile_in(folder)
}

/// The same file in the folder of another one.
fn moved(old: &NamedTempFile, to: &Path) -> io::Result<NamedTempFile> {
    let new = beside(to)?;
    // It has the permissions of the old one then.
    fs::copy(old.path(), new.path())?;
    new.as_file().sync_all()?;
    Ok(new)
}

fn swap(one: &Path, other: &Path) -> io::Result<()> {
    Ok(renameat_with(CWD, one, CWD, other, RenameFlags::EXCHANGE)?)
}

/// Whether the disk, or the system, can't do that at all.
fn cant_swap(error: &io::Error) -> bool {
    let no = [Errno::NOTSUP, Errno::OPNOTSUPP, Errno::INVAL, Errno::NOSYS];
    no.iter()
        .any(|no| error.raw_os_error() == Some(no.raw_os_error()))
}

#[cfg(test)]
#[path = "settings_file_tests.rs"]
mod settings_file_tests;
