//! Not more often than every so many seconds, across programs that know nothing of
//! each other. An empty file in the folder for temporary files says when it was last.

use std::env;
use std::fs::{self, File, OpenOptions, TryLockError};
use std::io::ErrorKind;
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use nonlinear_wire::hex;
use sha2::{Digest, Sha256};

/// Something that isn't to happen too often.
pub(crate) struct Once {
    file: PathBuf,
}

impl Once {
    /// `what` tells it from everything else. None of it can be read from the file.
    pub(crate) fn new(what: &[&str]) -> Once {
        Once::within(&env::temp_dir(), what)
    }

    fn within(folder: &Path, what: &[&str]) -> Once {
        let mut hash = Sha256::new();
        for part in what {
            hash.update((part.len() as u64).to_le_bytes());
            hash.update(part);
        }
        let name = hex(&hash.finalize()[..16]);
        Once {
            file: folder.join(format!("nonlinear-hook-{name}")),
        }
    }

    /// Whether it is time again, and if so, notes that it was now. Of several that ask
    /// at once one gets a yes. If that can't be noted, everybody does: too often is
    /// better than never.
    pub(crate) fn is_due(&self, every: Duration) -> bool {
        self.is_due_since(every, None)
    }

    /// A stop newer than the last check makes that check due once more.
    pub(crate) fn is_due_since(&self, every: Duration, stop: Option<SystemTime>) -> bool {
        let just_now = |file: &File| {
            let at = file.metadata().and_then(|about| about.modified());
            // Not if it is later than now: then the clock went back.
            let ago = at
                .ok()
                .filter(|at| stop.is_none_or(|press| press <= *at || press > SystemTime::now()))
                .and_then(|at| SystemTime::now().duration_since(at).ok());
            ago.is_some_and(|ago| ago < every)
        };
        let mut new = OpenOptions::new();
        // Whoever can open it could hold its lock, and then nothing is ever due.
        new.write(true).create_new(true).mode(0o600);
        match new.open(&self.file) {
            Ok(_) => return true,
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
            Err(_) => return true,
        }
        // Somebody else's link or folder is left alone.
        let is_ours = |about: fs::Metadata| about.is_file();
        if !self.file.symlink_metadata().is_ok_and(is_ours) {
            return true;
        }
        let Ok(file) = OpenOptions::new().write(true).open(&self.file) else {
            return true;
        };
        match file.try_lock() {
            // Whoever has it says it for both.
            Err(TryLockError::WouldBlock) => return false,
            Err(TryLockError::Error(_)) | Ok(()) => {}
        }
        let due = !just_now(&file);
        if due {
            // If this fails, the next one gets a yes too.
            let _ = file.set_modified(SystemTime::now());
        }
        // Closing the file wouldn't always do: a process that is being started just now
        // has it open as well for a moment.
        let _ = file.unlock();
        due
    }

    /// Notes it, and says whether it wasn't noted before.
    pub(crate) fn is_first(&self) -> bool {
        self.is_due(Duration::MAX)
    }

    /// Whether it was noted at any time. This notes nothing.
    pub(crate) fn is_noted(&self) -> bool {
        self.file
            .symlink_metadata()
            .is_ok_and(|about| about.is_file())
    }

    /// Nobody will ask again.
    pub(crate) fn forget(&self) {
        if self.is_noted() {
            let _ = fs::remove_file(&self.file);
        }
    }
}

#[cfg(test)]
#[path = "once_tests.rs"]
mod once_tests;
