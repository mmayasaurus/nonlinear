//! Saves a copy of a file where the owner wants it. It came from somebody else, so it is marked as
//! downloaded, and the Mac asks the owner before it runs anything of it.

use std::fs::{File, Permissions};
use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use nonlinear_server::mark_as_downloaded;
use tempfile::NamedTempFile;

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
    mark_as_downloaded(new.as_file()).map_err(|error| {
        io::Error::other(format!(
            "it couldn't be marked as a file from outside, and without that the Mac wouldn't \
             warn you if it runs something ({error})"
        ))
    })?;
    new.as_file().sync_all()?;
    new.persist(to)?;
    Ok(())
}

/// Whether the Mac would ask.
#[cfg(any(test, feature = "trial"))]
pub fn is_marked(path: &Path) -> io::Result<bool> {
    use rustix::{fs::lgetxattr, io::Errno};
    match lgetxattr(path, "com.apple.quarantine", &mut [0; 1024]) {
        Ok(_) => Ok(true),
        Err(Errno::NOATTR) => Ok(false),
        Err(error) => Err(error.into()),
    }
}

#[cfg(test)]
#[path = "saved_tests.rs"]
mod saved_tests;
