//! Two starts of the same app, one after the other.
//!
//! The plugin that sends a second start away asks for a first one, and only then says that it
//! is one itself. Two starts in the same moment both hear nobody, and both would go on. So
//! each start waits until the one before it has come so far that it can be asked.

use std::fs::{self, File};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant};

use rustix::fs::OFlags;

/// Longer than a start takes. One that hangs, because a disk doesn't answer, can be asked by
/// then all the same. And nobody wants to look at nothing for longer.
const PATIENCE: Duration = Duration::from_secs(3);
const PAUSE: Duration = Duration::from_millis(20);

/// It is this start's turn as long as this is there.
pub struct Turn {
    /// Locked until it is dropped.
    file: File,
    path: PathBuf,
}

impl Turn {
    /// Waits for the others with this name. Without a turn a start goes on all the same: the
    /// data folder is never opened twice in any case.
    pub fn wait(identifier: &str) -> Option<Turn> {
        Turn::wait_until(identifier, Instant::now() + PATIENCE)
    }

    /// Takes away what a second start left. The plugin ends that one in the middle of its turn,
    /// before it can do so itself. If somebody has a turn right now, it stays.
    pub fn tidy(identifier: &str) {
        drop(Turn::wait_until(identifier, Instant::now()));
    }

    fn wait_until(identifier: &str, until: Instant) -> Option<Turn> {
        // Beside the plugin's own file, which is there for every start. A shell may have a
        // `TMPDIR` of its own.
        let path = PathBuf::from(format!("/tmp/{identifier}.starting"));
        loop {
            if let Some(turn) = Turn::take(open(&path)?, &path) {
                return Some(turn);
            }
            if Instant::now() >= until {
                return None;
            }
            thread::sleep(PAUSE);
        }
    }

    /// Nothing if it is somebody else's turn.
    fn take(file: File, path: &Path) -> Option<Turn> {
        file.try_lock().ok()?;
        let path = path.to_owned();
        // Whoever had it before may have taken the file away since it was opened. The others
        // don't find this one any more, and lock a new one.
        Some(Turn { file, path }).filter(Turn::is_there)
    }

    /// Whether the locked file is still the one that others find.
    fn is_there(&self) -> bool {
        let same = |here: fs::Metadata, there: fs::Metadata| {
            (here.dev(), here.ino()) == (there.dev(), there.ino())
        };
        let (here, there) = (self.file.metadata(), fs::symlink_metadata(&self.path));
        here.and_then(|here| Ok(same(here, there?)))
            .unwrap_or(false)
    }
}

impl Drop for Turn {
    fn drop(&mut self) {
        // Still locked, so nobody else takes this one for theirs.
        if self.is_there() {
            let _ = fs::remove_file(&self.path);
        }
    }
}

/// Everybody on this Mac can put something there. So it follows no link, and waits for nobody who
/// reads from a pipe.
fn open(path: &Path) -> Option<File> {
    File::options()
        .append(true)
        .create(true)
        .mode(0o600)
        .custom_flags((OFlags::NOFOLLOW | OFlags::NONBLOCK).bits().cast_signed())
        .open(path)
        .ok()
}

#[cfg(test)]
#[path = "turn_tests.rs"]
mod turn_tests;
