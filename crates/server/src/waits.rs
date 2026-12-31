//! Which agents wait for notes right now. It is only in memory: after a restart they ask again.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use nonlinear_core::Part;
use tokio::runtime::Handle;

use crate::live::Live;

/// `non wait` asks anew every ten seconds. In between it still waits.
const BETWEEN: Duration = Duration::from_secs(5);

struct Waiting {
    /// None is every canvas that the agent may see.
    canvas: Option<i64>,
    /// Which of its waits this is, so that the end of an earlier one ends no later one.
    turn: u64,
}

#[derive(Default)]
pub(crate) struct Waits {
    /// By the number of the crew member.
    now: Mutex<(u64, BTreeMap<i64, Waiting>)>,
}

/// As long as this is there, the agent waits.
pub(crate) struct Wait {
    live: Arc<Live>,
    crew: i64,
    turn: u64,
}

impl Waits {
    pub(crate) fn begin(live: &Arc<Live>, crew: i64, canvas: Option<i64>) -> Wait {
        let (turn, is_new) = {
            let mut now = live
                .waits
                .now
                .lock()
                .unwrap_or_else(PoisonError::into_inner);
            now.0 += 1;
            let turn = now.0;
            let was = now.1.insert(crew, Waiting { canvas, turn });
            (turn, was.is_none_or(|was| was.canvas != canvas))
        };
        if is_new {
            live.name(Part::Notes);
        }
        Wait {
            live: Arc::clone(live),
            crew,
            turn,
        }
    }

    pub(crate) fn at(&self, canvas: i64) -> Vec<i64> {
        let now = self.now.lock().unwrap_or_else(PoisonError::into_inner);
        let here = |waits: &Waiting| waits.canvas.is_none_or(|at| at == canvas);
        let all = now.1.iter().filter(|(_, waits)| here(waits));
        all.map(|(crew, _)| *crew).collect()
    }

    /// Whether this turn was the agent's last one.
    fn end(&self, crew: i64, turn: u64) -> bool {
        let mut now = self.now.lock().unwrap_or_else(PoisonError::into_inner);
        let is_last = now.1.get(&crew).is_some_and(|waits| waits.turn == turn);
        if is_last {
            now.1.remove(&crew);
        }
        is_last
    }
}

impl Drop for Wait {
    fn drop(&mut self) {
        let (live, crew, turn) = (Arc::clone(&self.live), self.crew, self.turn);
        // A call that nobody waits for anymore is dropped too, so this can't wait itself.
        if let Ok(runtime) = Handle::try_current() {
            runtime.spawn(async move {
                tokio::time::sleep(BETWEEN).await;
                if live.waits.end(crew, turn) {
                    live.name(Part::Notes);
                }
            });
        } else {
            live.waits.end(crew, turn);
        }
    }
}
