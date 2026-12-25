//! One thing after another for each agent. Its calls find its session first and
//! use it a moment later, and another call of the same agent could end the
//! session, or start one, in between.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, PoisonError};

use tokio::sync::{Mutex as Queue, OwnedMutexGuard};

/// A turn for each crew member. Only numbers of crew members whose key was good
/// get here, so there are never more of them than there is crew.
#[derive(Default)]
pub(crate) struct Turns(Mutex<BTreeMap<i64, Arc<Queue<()>>>>);

/// It is this crew member's turn for as long as this is there. A crash gives it
/// back too, and leaves nothing half done.
pub(crate) type Turn = OwnedMutexGuard<()>;

impl Turns {
    /// Waits until nothing else goes on in this crew member's turn. Whoever asked
    /// first is first, and nobody keeps a thread while waiting.
    pub(crate) async fn wait_for(&self, crew: i64) -> Turn {
        let turn = {
            let mut turns = self.0.lock().unwrap_or_else(PoisonError::into_inner);
            Arc::clone(turns.entry(crew).or_default())
        };
        turn.lock_owned().await
    }
}

#[cfg(test)]
#[path = "turns_tests.rs"]
mod turns_tests;
