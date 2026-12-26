//! Two starts of the same app, one after the other.
//!
//! The plugin that sends a second start away asks for a first one, and only then says that it
//! is one itself. Two starts in the same moment both hear nobody, and both would go on. So
//! each start waits until the one before it has come so far that it can be asked.

use std::env;
use std::fs::{File, TryLockError};
use std::thread;
use std::time::{Duration, Instant};

/// Longer than a start takes. One that hangs, because a disk doesn't answer, can be asked by
/// then all the same.
const PATIENCE: Duration = Duration::from_secs(10);
const PAUSE: Duration = Duration::from_millis(20);

/// It is this start's turn as long as this is there.
pub struct Turn {
    /// Locked until it is dropped.
    _file: File,
}

impl Turn {
    /// Waits for the others with this name. Without a turn a start goes on all the same: the
    /// data folder is never opened twice in any case.
    pub fn wait(identifier: &str) -> Option<Turn> {
        Turn::wait_until(identifier, Instant::now() + PATIENCE)
    }

    fn wait_until(identifier: &str, until: Instant) -> Option<Turn> {
        let path = env::temp_dir().join(format!("{identifier}.starting"));
        let file = File::options().append(true).create(true).open(path).ok()?;
        loop {
            match file.try_lock() {
                Ok(()) => return Some(Turn { _file: file }),
                Err(TryLockError::WouldBlock) if Instant::now() < until => thread::sleep(PAUSE),
                Err(_) => return None,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc;

    use uuid::Uuid;

    use super::*;

    #[test]
    fn one_start_goes_after_the_other() {
        let name = format!("org.example.{}", Uuid::new_v4());
        let first = Turn::wait(&name);
        // Another app has its own turn.
        assert!(Turn::wait_until(&format!("{name}.other"), Instant::now()).is_some());
        // Whoever has waited long enough goes on without one.
        assert!(Turn::wait_until(&name, Instant::now()).is_none());
        let (say, said) = mpsc::channel();
        let waiting = {
            let name = name.clone();
            thread::spawn(move || {
                let turn = Turn::wait(&name);
                say.send(turn.is_some()).unwrap();
            })
        };
        assert!(said.recv_timeout(Duration::from_millis(200)).is_err());
        drop(first);
        assert_eq!(said.recv_timeout(PATIENCE), Ok(true));
        waiting.join().unwrap();
        for name in [name.clone(), format!("{name}.other")] {
            std::fs::remove_file(env::temp_dir().join(format!("{name}.starting"))).unwrap();
        }
    }
}
