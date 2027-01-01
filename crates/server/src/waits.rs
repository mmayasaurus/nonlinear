//! Which agents wait for notes right now. It is only in memory: after a restart they ask again.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use nonlinear_core::Part;
use tokio::runtime::Handle;
use tokio::sync::Notify;
use tokio::time::{Instant, sleep_until};

use crate::auth::Caller;
use crate::live::Live;

/// `non wait` asks anew every ten seconds. In between it still waits.
const BETWEEN: Duration = Duration::from_secs(5);
/// So many waits an agent can have at once.
const AT_ONCE: usize = 8;
/// One that has to end for a newer one has lasted so long. Whoever gets its answer waits again
/// at once, and that ends the next one. Without a pause they would go around as fast as they can.
const AT_LEAST: Duration = Duration::from_secs(1);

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
    /// Every wait that may go on, the longest in front, with what tells it to end.
    open: Mutex<Vec<(Caller, Arc<Notify>)>>,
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

    /// Waits for news, and says whether that had to end before because the same agent has
    /// enough newer waits. Windows can have any number.
    pub(crate) async fn have_enough_before(
        &self,
        caller: Caller,
        news: impl Future<Output = impl Sized>,
    ) -> bool {
        if caller.is_a_window() {
            news.await;
            return false;
        }
        let (ends, since) = (Arc::new(Notify::new()), Instant::now());
        {
            let mut open = self.open();
            open.push((caller, Arc::clone(&ends)));
            if open.iter().filter(|(who, _)| *who == caller).count() > AT_ONCE
                && let Some(longest) = open.iter().position(|(who, _)| *who == caller)
            {
                open.remove(longest).1.notify_one();
            }
        }
        let enough = async {
            ends.notified().await;
            sleep_until(since + AT_LEAST).await;
        };
        let had_enough = tokio::select! {
            _ = news => false,
            () = enough => true,
        };
        self.open().retain(|(_, one)| !Arc::ptr_eq(one, &ends));
        had_enough
    }

    fn open(&self) -> MutexGuard<'_, Vec<(Caller, Arc<Notify>)>> {
        self.open.lock().unwrap_or_else(PoisonError::into_inner)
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
