//! Marks a file as one that came from outside, as a browser does. The Mac then asks the owner
//! before it runs anything of it.
//!
//! The mark is an extra note on the file, `com.apple.quarantine`. Apple describes only the
//! interface that writes it, and that one also writes a line about each file into a list in
//! the owner's Library. What stands in the note is the same in Safari, Chrome and Firefox: the
//! kind, the time, who made it, and a number. The tests let the Mac read it back.

use std::fs::{File, Permissions};
use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use rustix::fs::{XattrFlags, lsetxattr};
use tempfile::NamedTempFile;
use uuid::Uuid;

const NOTE: &str = "com.apple.quarantine";
/// Came from outside, and nobody has said yes to it yet.
const KIND: &str = "0081";

/// The one place where the app marks a file, and only one that it has just made itself.
fn mark(path: &Path) -> io::Result<()> {
    lsetxattr(path, NOTE, note().as_bytes(), XattrFlags::empty()).map_err(|error| {
        io::Error::other(format!(
            "it couldn't be marked as a file from outside, and without that the Mac wouldn't \
             warn you if it runs something ({error})"
        ))
    })
}

#[cfg(any(test, feature = "trial"))]
pub fn is_marked(path: &Path) -> io::Result<bool> {
    use rustix::{fs::lgetxattr, io::Errno};
    match lgetxattr(path, NOTE, &mut [0; 1024]) {
        Ok(_) => Ok(true),
        Err(Errno::NOATTR) => Ok(false),
        Err(error) => Err(error.into()),
    }
}

/// Puts a copy of what is in `from` to `to`, marked, in the place of whatever is there. It gets
/// none of the first one's permissions. Nobody ever sees it without its mark, or half of it. If
/// anything goes wrong, nothing new is there.
pub fn copy(from: &Path, to: &Path) -> io::Result<()> {
    let folder = to.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let mut from = File::open(from)?;
    let mut new = NamedTempFile::new_in(folder)?;
    io::copy(&mut from, new.as_file_mut())?;
    new.as_file()
        .set_permissions(Permissions::from_mode(0o644))?;
    mark(new.path())?;
    new.as_file().sync_all()?;
    new.persist(to)?;
    Ok(())
}

fn note() -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
    let number = Uuid::new_v4().to_string().to_uppercase();
    format!("{KIND};{now:08x};Nonlinear;{number}")
}

#[cfg(test)]
#[path = "downloaded_tests.rs"]
mod downloaded_tests;
