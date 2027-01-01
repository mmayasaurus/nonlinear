//! Which agents wait for notes right now. It is only in memory: after a restart they ask again.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use nonlinear_core::Part;
use tokio::runtime::Handle;
use tokio::sync::Notify;
use tokio::time::sleep;

use crate::live::Live;

/// `non wait` asks anew every ten seconds. In between it still waits.
const BETWEEN: Duration = Duration::from_secs(5);
/// So many waits an agent can have at once.
const AT_ONCE: usize = 8;
/// One that has to end for a newer one ends so long after that came. Whoever gets its answer
/// waits again at once, and that ends the next one. Without a pause they would go around as fast
/// as they can.
const PAUSE: Duration = Duration::from_secs(1);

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
    /// Every wait that may go on, the longest in front: whose it is, its turn, and what tells
    /// it to end.
    open: Mutex<Vec<(i64, u64, Arc<Notify>)>>,
}

/// As long as this is there, the agent waits.
pub(crate) struct Wait {
    live: Arc<Live>,
    crew: i64,
    turn: u64,
    ends: Arc<Notify>,
}

impl Waits {
    /// If the agent has enough others, the longest of them has to end.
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
        let ends = Arc::new(Notify::new());
        {
            let mut open = live.waits.open();
            open.push((crew, turn, Arc::clone(&ends)));
            if open.iter().filter(|(who, ..)| *who == crew).count() > AT_ONCE
                && let Some(longest) = open.iter().position(|(who, ..)| *who == crew)
            {
                open.remove(longest).2.notify_one();
            }
        }
        Wait {
            live: Arc::clone(live),
            crew,
            turn,
            ends,
        }
    }

    fn open(&self) -> MutexGuard<'_, Vec<(i64, u64, Arc<Notify>)>> {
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

impl Wait {
    /// Waits for news, and says whether that had to end before for a newer wait.
    pub(crate) async fn has_to_end_before(&self, news: impl Future<Output = ()>) -> bool {
        let ends = async {
            self.ends.notified().await;
            sleep(PAUSE).await;
        };
        tokio::select! {
            () = news => false,
            () = ends => true,
        }
    }
}

impl Drop for Wait {
    fn drop(&mut self) {
        let is_other = |(_, turn, _): &(i64, u64, Arc<Notify>)| *turn != self.turn;
        self.live.waits.open().retain(is_other);
        let (live, crew, turn) = (Arc::clone(&self.live), self.crew, self.turn);
        // A call that nobody waits for anymore is dropped too, so this can't wait itself.
        if let Ok(runtime) = Handle::try_current() {
            runtime.spawn(async move {
                sleep(BETWEEN).await;
                if live.waits.end(crew, turn) {
                    live.name(Part::Notes);
                }
            });
        } else {
            live.waits.end(crew, turn);
        }
    }
}
