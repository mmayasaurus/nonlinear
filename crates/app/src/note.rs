//! A note in the app's own settings folder: there was a database in the data folder once.
//!
//! A folder that is missing or empty looks the same on the first day and after somebody has moved
//! it away. The data folder can't say which it is, so this says it from another place. With the
//! note, nothing new begins there by itself: see `start.rs`.
//!
//! A note is about one data folder. Each has an app of its own as far as the Mac knows, with
//! settings of its own: see `Data::identifier`.

use std::fs::{self, File};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};

use tempfile::NamedTempFile;

const NAME: &str = "had-a-database.txt";

pub struct Note {
    /// Nothing if nobody can say where the app's settings are.
    path: Option<PathBuf>,
}

impl Note {
    pub fn in_the_settings(folder: Option<PathBuf>) -> Note {
        Note {
            path: folder.map(|folder| folder.join(NAME)),
        }
    }

    /// Whether there was a database. No only if there is no note. One that can't be read says yes,
    /// whatever is wrong with it. It is also yes if nobody knows where the settings are, so a new
    /// owner is asked once too often then. That is on purpose: it is better than an empty Nonlinear
    /// in the place of the owner's.
    pub fn says_so(&self) -> bool {
        let looked = self.path.as_ref().map(fs::symlink_metadata);
        !matches!(looked, Some(Err(error)) if error.kind() == ErrorKind::NotFound)
    }

    /// Notes that there is a database in this folder now. Nothing of ours ever takes that back.
    pub fn keep(&self, data: &Path) -> io::Result<()> {
        // Without a place `says_so` is a yes too, and nothing is kept anywhere.
        let path = self.path.as_ref().ok_or(ErrorKind::NotFound)?;
        if self.says_so() {
            return Ok(());
        }
        let folder = path.parent().ok_or(ErrorKind::InvalidInput)?;
        fs::create_dir_all(folder)?;
        let mut new = NamedTempFile::new_in(folder)?;
        write!(
            new,
            "Nonlinear had a database in this folder:\n\n{}\n\nAs long as this file is here, \
             Nonlinear never begins with an empty one there by itself. If the folder is gone, or \
             the database in it, Nonlinear says so and changes nothing.\n",
            data.display()
        )?;
        new.as_file().sync_all()?;
        new.persist(path)?;
        // A new name is only safe from a power cut once its folder is synced.
        File::open(folder)?.sync_all()
    }
}

#[cfg(test)]
#[path = "note_tests.rs"]
mod note_tests;
