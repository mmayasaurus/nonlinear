//! A test bench: a real database in a temporary folder, with a clock the test
//! controls.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::Arc;
use std::sync::atomic::{AtomicI64, Ordering};

use tempfile::TempDir;
use uuid::Uuid;

use crate::{Actor, Clock, Ctx, Home, Ms, Store};

/// A clock that moves only when told to.
pub struct TestClock(AtomicI64);

impl TestClock {
    pub fn new() -> TestClock {
        TestClock(AtomicI64::new(1_700_000_000_000))
    }

    /// Moves the time on, or back if negative.
    pub fn advance(&self, ms: Ms) {
        self.0.fetch_add(ms, Ordering::SeqCst);
    }
}

impl Default for TestClock {
    fn default() -> Self {
        TestClock::new()
    }
}

impl Clock for TestClock {
    fn now(&self) -> Ms {
        self.0.load(Ordering::SeqCst)
    }
}

pub struct Bench {
    // Declared in this order so the store closes before its folder is removed.
    pub store: Store,
    pub clock: Arc<TestClock>,
    pub dir: TempDir,
}

impl Bench {
    pub fn new() -> Bench {
        let dir = TempDir::new().expect("a temporary folder");
        let clock = Arc::new(TestClock::new());
        let home = Home::open(dir.path()).expect("the folder opens");
        let store = Store::open(home, clock.clone()).expect("the store opens");
        Bench { store, clock, dir }
    }

    /// Time passes in 30-second steps, with the housekeeping running.
    pub fn pass(&self, ms: Ms) {
        let mut left = ms;
        while left > 0 {
            let step = left.min(30_000);
            self.clock.advance(step);
            self.store.tick().expect("tick");
            left -= step;
        }
    }

    /// One jump with no ticks: the computer slept.
    pub fn sleep(&self, ms: Ms) {
        self.clock.advance(ms);
    }
}

impl Default for Bench {
    fn default() -> Self {
        Bench::new()
    }
}

/// The owner, with a request id of its own.
pub fn owner_ctx() -> Ctx {
    Ctx {
        actor: Actor::Owner,
        session: None,
        request_id: Some(Uuid::new_v4()),
    }
}
