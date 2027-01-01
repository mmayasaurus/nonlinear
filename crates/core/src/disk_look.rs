//! Asking a disk that may never answer, such as the one with the second backup folder.
//!
//! A thread that waits for such a disk can't be stopped by anybody. So whoever others wait for
//! asks through here, and never by itself: the question goes to a thread of its own, and is
//! given up after a while. As long as a disk owes an answer, nobody else waits for it.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError, mpsc};
use std::thread;
use std::time::{Duration, Instant};

/// How long somebody waits whom others wait for.
const SHORT: Duration = Duration::from_secs(3);
/// How long a backup waits that nobody waits for. A disk that is asleep takes seconds to wake
/// up, and would never get a copy otherwise.
const LONG: Duration = Duration::from_secs(30);

/// The questions that have no answer yet.
static OUT: Mutex<Vec<Question>> = Mutex::new(Vec::new());
static ANSWERED: Condvar = Condvar::new();

struct Question {
    about: PathBuf,
    since: Instant,
    /// Whoever asked it waits no more.
    given_up: bool,
    number: u64,
}

/// Takes a question off the list, however it ended.
struct Asked(u64);

impl Asked {
    fn now(about: &Path, out: &mut Vec<Question>) -> Asked {
        let number = out.iter().map(|one| one.number).max().unwrap_or(0) + 1;
        out.push(Question {
            about: about.to_owned(),
            since: Instant::now(),
            given_up: false,
            number,
        });
        Asked(number)
    }
}

impl Drop for Asked {
    fn drop(&mut self) {
        lock(&OUT).retain(|one| one.number != self.0);
        ANSWERED.notify_all();
    }
}

/// Asks a disk something about a folder, and gives up after 3 seconds. At once, if it still
/// owes an answer from before that. What was asked goes on in a thread of its own then. Give
/// it paths only, or it could keep the store open.
pub fn ask_disk<T: Send + 'static>(
    about: &Path,
    question: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    ask_disk_for(about, SHORT, question)
}

/// For a disk query whose caller already has its own deadline.
pub fn ask_disk_for<T: Send + 'static>(
    about: &Path,
    patience: Duration,
    question: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    ask(about, patience, false, question, drop)
}

/// The same for a question that makes something. `too_late` gets an answer that nobody waits
/// for any more.
pub(crate) fn ask_disk_to<T: Send + 'static>(
    about: &Path,
    question: impl FnOnce() -> T + Send + 'static,
    too_late: impl FnOnce(T) + Send + 'static,
) -> Option<T> {
    ask(about, SHORT, false, question, too_late)
}

/// The same with more patience, for a thread that nobody waits for.
pub(crate) fn ask_patiently<T: Send + 'static>(
    about: &Path,
    question: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    ask(about, LONG, true, question, drop)
}

fn ask<T: Send + 'static>(
    about: &Path,
    patience: Duration,
    may_wait: bool,
    question: impl FnOnce() -> T + Send + 'static,
    too_late: impl FnOnce(T) + Send + 'static,
) -> Option<T> {
    #[cfg(feature = "testing")]
    let patience = match stand_in::hangs(about) {
        true => patience.min(SHORT),
        false => patience,
    };
    let until = Instant::now() + patience;
    let left = || until.saturating_duration_since(Instant::now());
    let (asked, number) = {
        let mut out = lock(&OUT);
        while owes_an_answer(&out, about) {
            if !may_wait || left().is_zero() {
                return None;
            }
            let waited = ANSWERED.wait_timeout(out, left());
            out = waited.unwrap_or_else(PoisonError::into_inner).0;
        }
        let asked = Asked::now(about, &mut out);
        let number = asked.0;
        (asked, number)
    };
    let (say, said) = mpsc::channel();
    // Both sides look at it before they go on, so that no answer gets lost in between.
    let gave_up = Arc::new(Mutex::new(false));
    let too_long = Arc::clone(&gave_up);
    #[cfg(feature = "testing")]
    let folder = about.to_owned();
    let work = move || {
        let _asked = asked;
        #[cfg(feature = "testing")]
        stand_in::wait(&folder);
        let answer = question();
        let too_long = lock(&too_long);
        if *too_long {
            too_late(answer);
        } else {
            let _ = say.send(answer);
        }
    };
    let begun = thread::Builder::new().name("disk".into()).spawn(work);
    begun.ok()?;
    if let Ok(answer) = said.recv_timeout(left()) {
        return Some(answer);
    }
    *lock(&gave_up) = true;
    let mut out = lock(&OUT);
    if let Some(still) = out.iter_mut().find(|one| one.number == number) {
        still.given_up = true;
    }
    said.try_recv().ok()
}

/// Whether the disk with a folder was asked something that long ago and says nothing.
fn owes_an_answer(out: &[Question], about: &Path) -> bool {
    out.iter().any(|one| {
        let is_same = one.about.starts_with(about) || about.starts_with(&one.about);
        is_same && (one.given_up || one.since.elapsed() >= SHORT)
    })
}

fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

/// A folder on a disk that never answers, for tests. Nothing real hangs.
#[cfg(feature = "testing")]
pub(crate) mod stand_in {
    use std::path::{Path, PathBuf};
    use std::sync::{Condvar, Mutex, PoisonError};

    static HANGING: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
    static OVER: Condvar = Condvar::new();

    /// The disk answers again once this is gone.
    #[must_use]
    pub struct Hangs(PathBuf);

    /// From here on every look at this folder waits.
    pub fn a_disk_that_hangs(folder: &Path) -> Hangs {
        super::lock(&HANGING).push(folder.to_owned());
        Hangs(folder.to_owned())
    }

    impl Drop for Hangs {
        fn drop(&mut self) {
            super::lock(&HANGING).retain(|one| *one != self.0);
            OVER.notify_all();
        }
    }

    fn is_in(all: &[PathBuf], folder: &Path) -> bool {
        all.iter().any(|one| folder.starts_with(one))
    }

    pub(super) fn hangs(folder: &Path) -> bool {
        is_in(&super::lock(&HANGING), folder)
    }

    pub(crate) fn wait(folder: &Path) {
        let all = super::lock(&HANGING);
        let waited = OVER.wait_while(all, |all| is_in(all, folder));
        drop(waited.unwrap_or_else(PoisonError::into_inner));
    }
}

#[cfg(test)]
#[path = "disk_look_tests.rs"]
mod disk_look_tests;
