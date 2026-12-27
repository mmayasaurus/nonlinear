//! Notes in the app's own settings folder. Each is a file with some words for whoever finds it, and
//! that it is there is all that it says. Nothing of ours ever takes one back.
//!
//! One says that there was a database in the data folder once. A folder that is missing or empty looks the same on the first day and after somebody has moved
//! it away. The data folder can't say which it is, so this says it from another place. With the
//! note, nothing new begins there by itself: see `start.rs`.
//!
//! The other says that the owner was asked once whether the Mac should show notices.
//!
//! A note is about one data folder. Each has an app of its own as far as the Mac knows, with
//! settings of its own: see `Data::identifier`.

use std::fs::{self, File};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};

use tempfile::NamedTempFile;

/// There was a database in the data folder.
pub const HAD_ONE: &str = "had-a-database.txt";
/// The owner was asked whether the Mac should tell them something.
pub const OFFERED: &str = "offered-notices.txt";

pub struct Note {
    /// Nothing if nobody can say where the app's settings are.
    path: Option<PathBuf>,
}

impl Note {
    pub fn in_the_settings(folder: Option<PathBuf>, name: &str) -> Note {
        Note {
            path: folder.map(|folder| folder.join(name)),
        }
    }

    /// Whether it was so. No only if there is no note. One that can't be read says yes, whatever is
    /// wrong with it. It is also yes if nobody knows where the settings are. That is on purpose. A
    /// new owner is asked once too often then, and that is better than an empty Nonlinear in the
    /// place of the owner's. And nobody is offered notices again and again.
    pub fn says_so(&self) -> bool {
        let looked = self.path.as_ref().map(fs::symlink_metadata);
        !matches!(looked, Some(Err(error)) if error.kind() == ErrorKind::NotFound)
    }

    /// Notes that it is so, with these words. One that is there stays as it is.
    pub fn keep(&self, words: &str) -> io::Result<()> {
        // Without a place `says_so` is a yes too, and nothing is kept anywhere.
        let path = self.path.as_ref().ok_or(ErrorKind::NotFound)?;
        if self.says_so() {
            return Ok(());
        }
        let folder = path.parent().ok_or(ErrorKind::InvalidInput)?;
        fs::create_dir_all(folder)?;
        let mut new = NamedTempFile::new_in(folder)?;
        new.write_all(words.as_bytes())?;
        new.as_file().sync_all()?;
        new.persist(path)?;
        // A new name is only safe from a power cut once its folder is synced.
        File::open(folder)?.sync_all()
    }
}

/// The words of the first note, about this data folder.
pub fn had_one_in(data: &Path) -> String {
    format!(
        "Nonlinear had a database in this folder:\n\n{}\n\nAs long as this file is here, Nonlinear \
         never begins with an empty one there by itself. If the folder is gone, or the database in \
         it, Nonlinear says so and changes nothing.\n",
        data.display()
    )
}

#[cfg(test)]
#[path = "note_tests.rs"]
mod note_tests;
