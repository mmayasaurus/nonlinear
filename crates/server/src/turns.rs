//! One thing after another for each agent. Its calls find its session first and
//! use it a moment later, and another call of the same agent could end the
//! session, or start one, in between.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, PoisonError};

/// A turn for each crew member. Only numbers of crew members whose key was good
/// get here, so there are never more of them than there is crew.
#[derive(Default)]
pub(crate) struct Turns(Mutex<BTreeMap<i64, Arc<Mutex<()>>>>);

impl Turns {
    /// Does something once nothing else goes on in this crew member's turn.
    ///
    /// Whoever waits here holds nothing that the one before it could need: the
    /// store's writer and the files with keys are only taken in here.
    pub(crate) fn wait_for<T>(&self, crew: i64, work: impl FnOnce() -> T) -> T {
        // A crash leaves nothing half done in either of them.
        let turn = {
            let mut turns = self.0.lock().unwrap_or_else(PoisonError::into_inner);
            Arc::clone(turns.entry(crew).or_default())
        };
        let _mine = turn.lock().unwrap_or_else(PoisonError::into_inner);
        work()
    }
}

#[cfg(test)]
#[path = "turns_tests.rs"]
mod turns_tests;
