//! Copying a kept file to a path of the agent's. It never opens what it saves,
//! and never writes over anything.

use std::fs::{File, Permissions};
use std::io::{self, ErrorKind, Read, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use nonlinear_wire::{hex, quoted};
use sha2::{Digest, Sha256};
use tempfile::NamedTempFile;

/// How much of a file is held at once.
const PIECE: usize = 64 * 1024;

/// Words with the path that they are about below them.
fn about(why: &str, path: &Path) -> String {
    format!("{why}\n{}", quoted("", &path.to_string_lossy()))
}

fn taken(path: &Path) -> String {
    about(
        "There is something at the path below already, so nothing was saved. Give a path where \
         nothing is.",
        path,
    )
}

/// Refuses a path that has something at it, a link that leads nowhere included.
pub(crate) fn must_be_free(path: &Path) -> Result<(), String> {
    match path.symlink_metadata() {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        Ok(_) => Err(taken(path)),
        Err(_) => Err(cant_write(path)),
    }
}

fn cant_write(path: &Path) -> String {
    about(
        "Nothing can be saved at the path below. Check that its folder exists and that you're \
         allowed to write there.",
        path,
    )
}

/// Saves what comes under a path where nothing is, for the owner's account alone. It
/// gets that name only once all of it is there and has this hash. Nothing if it
/// couldn't be read to its end.
pub(crate) fn save(from: &mut dyn Read, sha: &str, path: &Path) -> Result<Option<()>, String> {
    let failed = |error: io::Error| match error.kind() {
        ErrorKind::StorageFull | ErrorKind::QuotaExceeded => {
            "The disk is full, so nothing was saved. Free up some space and try again.".to_owned()
        }
        _ => cant_write(path),
    };
    let folder = match path.parent() {
        Some(folder) if !folder.as_os_str().is_empty() => folder,
        _ => Path::new("."),
    };
    // It goes away by itself, unless it gets its name.
    let mut copy = unfinished(folder).map_err(failed)?;
    let mut hash = Sha256::new();
    let mut piece = vec![0; PIECE];
    loop {
        let size = match from.read(&mut piece) {
            Ok(0) => break,
            Ok(size) => size,
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            Err(_) => return Ok(None),
        };
        hash.update(&piece[..size]);
        copy.write_all(&piece[..size]).map_err(failed)?;
    }
    if hex(&hash.finalize()) != sha {
        return Err(
            "What came isn't what was attached: its content doesn't match its hash, so nothing \
             was saved. The stored file may be damaged. Tell the owner."
                .into(),
        );
    }
    copy.as_file().sync_all().map_err(failed)?;
    // Something may have come there meanwhile. This never writes over it.
    copy.persist_noclobber(path).map_err(|error| {
        if error.error.kind() == ErrorKind::AlreadyExists {
            taken(path)
        } else {
            failed(error.error)
        }
    })?;
    // The name is only safe from a power cut once its folder is written too. The
    // file is there in any case.
    let _ = File::open(folder).and_then(|folder| folder.sync_all());
    Ok(Some(()))
}

fn unfinished(folder: &Path) -> io::Result<NamedTempFile> {
    let only_me = || Permissions::from_mode(0o600);
    let copy = tempfile::Builder::new()
        .prefix(".non-save-")
        .permissions(only_me())
        .tempfile_in(folder)?;
    // Said again, because the umask has a say in what a new file gets.
    copy.as_file().set_permissions(only_me())?;
    Ok(copy)
}

#[cfg(test)]
#[path = "save_tests.rs"]
mod save_tests;
