//! How a home speaks with a carrier, whichever it is. A carrier is never trusted: it keeps
//! sealed pieces and passes them on, and what it says about them is judged elsewhere.
//!
//! These calls wait for the network. So nothing calls a `Carrier` from one of Tokio's workers:
//! it goes through `Reached`.

#[cfg(test)]
#[path = "carry_tests.rs"]
mod carry_tests;
mod line;
mod over_http;
mod pace;
mod used;

use std::fmt;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use nonlinear_wire::Ms;
use nonlinear_wire::carry::{
    About, AtDoor, DoorKey, Down, Frame, Frames, Mark, News, PlaceId, PlaceNow, Say, Taken, Up,
};
use tokio::sync::{Semaphore, oneshot};

pub use over_http::OverHttp;
pub use pace::step_every;
pub use used::Used;

/// What a home needs from a carrier, and a Nonlinear that takes part. Each call can be made
/// again when its answer got lost.
pub trait Carrier: Send + Sync {
    /// The keys go in the first message, once the other side has answered the upgrade.
    fn line(&self, doors: &[AtDoor], origin: Option<&str>) -> Result<Box<dyn Line>, CarryError>;
    fn about(&self, key: &DoorKey) -> Result<About, CarryError>;
    /// Opens a place, or makes one that is there exactly like this.
    fn place(&self, home: &DoorKey, place: &PlaceId, as_it_is: &PlaceNow)
    -> Result<(), CarryError>;
    /// Keep the first closing frame. With `None`, remove even a closed place.
    fn empty(
        &self,
        home: &DoorKey,
        place: &PlaceId,
        last: Option<&Frame>,
    ) -> Result<(), CarryError>;
    fn exchange(&self, home: &DoorKey, up: &Up) -> Result<Down, CarryError>;
    fn after(
        &self,
        key: &DoorKey,
        place: &PlaceId,
        from: Mark,
        how: &Asking,
    ) -> Result<Frames, CarryError>;
    fn put(&self, key: &DoorKey, place: &PlaceId, frame: &Frame) -> Result<Taken, CarryError>;
}

/// Like the other carrier calls these run off the async workers. A quiet line
/// returns None. An ended one gives an error, so the caller can catch up by mark.
pub trait Line: Send {
    /// Call from another thread to interrupt even a blocked send or receive.
    fn ender(&self) -> Arc<dyn Fn() + Send + Sync>;
    fn send(&mut self, what: &Say, frame: Option<&Frame>) -> Result<(), CarryError>;
    fn receive(&mut self, wait: Duration) -> Result<Option<(News, Vec<Frame>)>, CarryError>;
}

/// How somebody at a door asks.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Asking {
    /// They have it open in front of them.
    pub looking: bool,
    /// For so many seconds the question may be held until there is something. Only a carrier
    /// with the part `Wait` does it.
    pub wait: u64,
}

/// Why a carrier didn't do something.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CarryError {
    /// Nobody answered in time. Nobody knows whether it was done.
    NotThere,
    /// It doesn't know this key or this place, and never says which.
    NotOurs,
    /// The day or the month there is used up.
    UsedUp {
        until: Option<Ms>,
    },
    TooBig {
        most: u64,
    },
    /// Nothing more fits.
    Full,
    /// It knows the key, but not what to do with this. That is a mistake of ours.
    Refused(String),
    /// Something else answers at that address. This is what it said.
    NotACarrier(String),
    /// It speaks only these versions.
    OtherVersion(Vec<u32>),
}

impl fmt::Display for CarryError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CarryError::NotThere => f.write_str("It doesn't answer."),
            CarryError::NotOurs => f.write_str("It doesn't know this Nonlinear or this place."),
            CarryError::UsedUp { .. } => {
                f.write_str("What it may do in a day or a month is used up.")
            }
            CarryError::TooBig { most } => {
                write!(f, "That was too big for it. It takes {most} bytes at once.")
            }
            CarryError::Full => f.write_str("Nothing more fits there."),
            CarryError::Refused(why) => write!(f, "It refused that. It said: {why}"),
            CarryError::NotACarrier(said) => {
                write!(f, "Something else answers at that address. It said: {said}")
            }
            CarryError::OtherVersion(_) => f.write_str("This needs a newer version."),
        }
    }
}

impl std::error::Error for CarryError {}

type Waits = Box<dyn FnOnce(&dyn Carrier) + Send>;

/// A carrier, for everything that runs on Tokio. However slow it is, it holds up nobody else.
pub struct Reached {
    carrier: Arc<dyn Carrier>,
    short: Calls,
    long: Calls,
    lines: Calls,
}

impl Reached {
    pub fn new(carrier: Arc<dyn Carrier>) -> Reached {
        Reached {
            carrier,
            short: Calls::new(),
            long: Calls::new(),
            lines: Calls::new(),
        }
    }

    /// One short call.
    pub async fn ask<T: Send + 'static>(
        &self,
        what: impl FnOnce(&dyn Carrier) -> Result<T, CarryError> + Send + 'static,
    ) -> Result<T, CarryError> {
        self.short.ask(&self.carrier, what).await
    }

    /// Keep the line on its own thread so it cannot hold up either kind of call.
    pub async fn line<T: Send + 'static>(
        &self,
        what: impl FnOnce(&dyn Carrier) -> Result<T, CarryError> + Send + 'static,
    ) -> Result<T, CarryError> {
        self.lines.ask(&self.carrier, what).await
    }

    /// A long wait never holds up a short call.
    pub async fn wait_for(
        &self,
        key: DoorKey,
        place: PlaceId,
        from: Mark,
        how: Asking,
    ) -> Result<Frames, CarryError> {
        self.long
            .ask(&self.carrier, move |it| it.after(&key, &place, from, &how))
            .await
    }
}

/// One thread of its own, started on the first call. Even a short call may never end.
struct Calls {
    one: Arc<Semaphore>,
    waits: Mutex<Option<Sender<Waits>>>,
}

impl Calls {
    fn new() -> Calls {
        Calls {
            one: Arc::new(Semaphore::new(1)),
            waits: Mutex::new(None),
        }
    }

    async fn ask<T: Send + 'static>(
        &self,
        carrier: &Arc<dyn Carrier>,
        what: impl FnOnce(&dyn Carrier) -> Result<T, CarryError> + Send + 'static,
    ) -> Result<T, CarryError> {
        // Wait here so a cancelled question leaves nothing in the thread's queue.
        let turn = Arc::clone(&self.one).acquire_owned().await;
        let turn = turn.map_err(|_| CarryError::NotThere)?;
        let (answer, answered) = oneshot::channel();
        let question: Waits = Box::new(move |carrier| {
            // Keep the turn until the call ends, even if whoever asked has gone.
            let _turn = turn;
            if !answer.is_closed() {
                let _ = answer.send(what(carrier));
            }
        });
        self.waiter(carrier)
            .and_then(|waiter| waiter.send(question).ok())
            .ok_or(CarryError::NotThere)?;
        answered.await.unwrap_or(Err(CarryError::NotThere))
    }

    fn waiter(&self, carrier: &Arc<dyn Carrier>) -> Option<Sender<Waits>> {
        let mut waits = self.waits.lock().unwrap_or_else(PoisonError::into_inner);
        if waits.is_none() {
            let (send, questions) = channel::<Waits>();
            let carrier = Arc::clone(carrier);
            let work = move || {
                for question in questions {
                    // Whoever asked hears of a crash, because no answer comes. The next one still
                    // has its turn, and this is the only thread there is for it.
                    let _ = catch_unwind(AssertUnwindSafe(|| question(carrier.as_ref())));
                }
            };
            thread::Builder::new()
                .name("carrier".into())
                .spawn(work)
                .ok()?;
            *waits = Some(send);
        }
        waits.clone()
    }
}

/// So long a call may take, if nobody has set anything else.
pub const PATIENCE: Duration = Duration::from_secs(10);
