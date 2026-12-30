//! Whose turn it is. Each model of this Mac has a line, and so has each other computer, for
//! all of its models together. The owner goes first, then whoever came first. Nobody is cut
//! off in the middle of an answer.
//!
//! It is only in memory. After a hard stop nobody waits for a place that is gone.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use nonlinear_wire::RunsWhere;
use tokio::sync::watch;

/// Who asks.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Asks {
    Owner,
    /// Somebody of the crew asks for help with something small.
    Helper {
        crew: i64,
    },
    /// Somebody of the crew works with it.
    Crew {
        run: i64,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Which {
    Model(i64),
    Computer(i64),
}

#[derive(Debug, Default)]
pub struct Line {
    all: Mutex<Lines>,
    moved: watch::Sender<()>,
}

#[derive(Debug, Default)]
struct Lines {
    last: u64,
    of: BTreeMap<Which, Vec<Waiting>>,
}

#[derive(Debug)]
struct Waiting {
    id: u64,
    who: Asks,
    works: bool,
}

/// A place in a line. Whoever drops it leaves the line, and the others move up.
#[derive(Debug)]
pub struct Place {
    line: Arc<Line>,
    which: Which,
    id: u64,
    at_once: u32,
}

/// `at_once`: how many this model or computer takes at the same time, 1 at least.
pub fn ask(line: &Arc<Line>, who: Asks, at: &RunsWhere, model: i64, at_once: u32) -> Place {
    let which = match at {
        RunsWhere::Computer { id, .. } => Which::Computer(*id),
        RunsWhere::ThisMac | RunsWhere::MaybeElsewhere | RunsWhere::OllamasCloud => {
            Which::Model(model)
        }
    };
    let mut lines = line.lines();
    lines.last += 1;
    let id = lines.last;
    lines.of.entry(which).or_default().push(Waiting {
        id,
        who,
        works: false,
    });
    drop(lines);
    line.moved.send_replace(());
    Place {
        line: Arc::clone(line),
        which,
        id,
        at_once: at_once.max(1),
    }
}

impl Line {
    fn lines(&self) -> MutexGuard<'_, Lines> {
        self.all.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl Place {
    /// How many go before it, or nothing once it is its turn. From then on it stays that.
    pub fn before(&self) -> Option<u32> {
        let mut lines = self.line.lines();
        let all = lines.of.get_mut(&self.which)?;
        let me = all.iter().position(|one| one.id == self.id)?;
        if all[me].works {
            return None;
        }
        let working = count(all.iter().filter(|one| one.works));
        let mine = order(&all[me]);
        let earlier = count(all.iter().filter(|one| !one.works && order(one) < mine));
        if working + earlier < self.at_once {
            all[me].works = true;
            drop(lines);
            // Fewer are before all the others now.
            self.line.moved.send_replace(());
            return None;
        }
        // Those that have their turn don't wait, but one of them has to finish first.
        Some(earlier)
    }

    /// Waits for its turn, and tells how many are before it, each time that this changes.
    pub async fn turn(&self, mut says: impl FnMut(u32)) {
        let mut moved = self.line.moved.subscribe();
        let mut last = None;
        while let Some(before) = self.before() {
            if last != Some(before) {
                last = Some(before);
                says(before);
            }
            // The line itself is what sends, so it can't have gone.
            if moved.changed().await.is_err() {
                return;
            }
        }
    }
}

fn order(one: &Waiting) -> (bool, u64) {
    (one.who != Asks::Owner, one.id)
}

fn count<T>(all: impl Iterator<Item = T>) -> u32 {
    u32::try_from(all.count()).unwrap_or(u32::MAX)
}

impl Drop for Place {
    fn drop(&mut self) {
        let mut lines = self.line.lines();
        if let Some(all) = lines.of.get_mut(&self.which) {
            all.retain(|one| one.id != self.id);
            if all.is_empty() {
                lines.of.remove(&self.which);
            }
        }
        drop(lines);
        self.line.moved.send_replace(());
    }
}

#[cfg(test)]
#[path = "line_tests.rs"]
mod line_tests;
