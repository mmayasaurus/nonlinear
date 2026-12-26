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

/// Everybody on this Mac can put something there, so it follows no link.
fn open(path: &Path) -> Option<File> {
    File::options()
        .append(true)
        .create(true)
        .mode(0o600)
        .custom_flags(OFlags::NOFOLLOW.bits().cast_signed())
        .open(path)
        .ok()
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::symlink;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::mpsc;

    use tempfile::TempDir;
    use uuid::Uuid;

    use super::*;

    const LONG: Duration = Duration::from_secs(30);

    fn name() -> String {
        format!("org.example.{}", Uuid::new_v4())
    }

    fn file(name: &str) -> PathBuf {
        PathBuf::from(format!("/tmp/{name}.starting"))
    }

    #[test]
    fn one_start_goes_after_the_other() {
        let name = name();
        let first = Turn::wait(&name);
        assert!(file(&name).exists());
        // Another app has its own turn.
        assert!(Turn::wait_until(&format!("{name}.other"), Instant::now()).is_some());
        // Whoever has waited long enough goes on without one.
        assert!(Turn::wait_until(&name, Instant::now()).is_none());
        let (say, said) = mpsc::channel();
        let waiting = {
            let name = name.clone();
            thread::spawn(move || {
                let turn = Turn::wait_until(&name, Instant::now() + LONG);
                say.send(turn.is_some()).unwrap();
            })
        };
        assert!(said.recv_timeout(Duration::from_millis(200)).is_err());
        drop(first);
        assert_eq!(said.recv_timeout(LONG), Ok(true));
        waiting.join().unwrap();
        // Nothing stays behind.
        assert!(!file(&name).exists());
        assert!(!file(&format!("{name}.other")).exists());
    }

    /// Somebody opened the file, and then the one before took it away.
    #[test]
    fn a_file_that_is_gone_is_nobodys_turn() {
        let name = name();
        let path = file(&name);
        let before = Turn::wait(&name).unwrap();
        let opened = open(&path).unwrap();
        drop(before);
        let other = Turn::wait(&name).unwrap();
        assert!(Turn::take(opened, &path).is_none());
        // And the other one's file is still there.
        assert!(other.is_there());
    }

    /// The file goes away with each turn, and the next one makes a new one.
    #[test]
    fn never_two_at_a_time() {
        let (name, inside) = (name(), Arc::new(AtomicU32::new(0)));
        let all: Vec<_> = (0..6)
            .map(|_| {
                let (name, inside) = (name.clone(), Arc::clone(&inside));
                thread::spawn(move || {
                    for _ in 0..40 {
                        let turn = Turn::wait_until(&name, Instant::now() + LONG).unwrap();
                        assert_eq!(inside.fetch_add(1, Ordering::SeqCst), 0);
                        thread::yield_now();
                        inside.fetch_sub(1, Ordering::SeqCst);
                        drop(turn);
                    }
                })
            })
            .collect();
        for one in all {
            one.join().unwrap();
        }
        assert!(!file(&name).exists());
    }

    #[test]
    fn a_link_that_somebody_put_there_is_not_followed() {
        let (name, dir) = (name(), TempDir::new().unwrap());
        let to = dir.path().join("something");
        symlink(&to, file(&name)).unwrap();
        assert!(Turn::wait_until(&name, Instant::now()).is_none());
        assert!(!to.exists());
        fs::remove_file(file(&name)).unwrap();
    }
}
