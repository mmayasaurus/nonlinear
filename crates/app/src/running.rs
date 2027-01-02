//! The server inside the app: how it starts, and how it ends.

use std::net::Ipv4Addr;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, PoisonError, Weak};
use std::time::{Duration, Instant};
use std::{io, thread};

use nonlinear_core::{CoreError, Store, SystemClock, what_remains};
use nonlinear_server::{Asking, Desk, Log, Places, Settings, Window, listen, serve_until};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::runtime::Runtime;
use tokio::sync::oneshot;
use tokio::time::sleep;

use crate::address::Ours;
use crate::given::{Given, PORT};
use crate::quit::AtWork;
use crate::start::{Found, find};

/// How long the end is waited for. The server itself gives up after 5 seconds for what still
/// runs, and 10 for the database, so this is only for a disk that doesn't answer at all.
pub const TO_THE_END: Duration = Duration::from_secs(20);
/// How long the next start, and the end of the app, wait until nothing of the last server holds the
/// folder any more.
pub const TO_LET_GO: Duration = Duration::from_secs(5);
/// How long the owner waits at most until they are asked whether they want to quit.
const TO_LOOK: Duration = Duration::from_secs(2);

/// Which server has the data folder. That can go on after a server has ended: a round of its
/// regular jobs may be waiting for the disk, in a thread of its own.
#[derive(Default)]
pub struct Hold {
    last: Mutex<Option<Last>>,
    /// The app ends, and no server gets the folder any more.
    no_more: AtomicBool,
}

/// The server that got the folder last.
struct Last {
    /// Nothing is ever said here. The other end is gone when the store is closed.
    still: Receiver<Never>,
    store: SharedStore,
}

type SharedStore = Arc<Mutex<Weak<Store>>>;

/// One server has the folder as long as this is there.
pub struct Held {
    _until: Sender<Never>,
    /// Empty until the store is open.
    store: SharedStore,
}

enum Never {}

impl Hold {
    /// Waits until the folder is free and takes it, in one step, so that nobody comes in between.
    /// Nothing if that takes longer than this, or if the app ends.
    pub fn take(&self, within: Duration) -> Option<Held> {
        let mut last = self.last.lock().unwrap_or_else(PoisonError::into_inner);
        let ends = || self.no_more.load(Ordering::SeqCst);
        if !is_over(&mut last, within, ends) || ends() {
            return None;
        }
        let (_until, still) = mpsc::channel();
        let store = SharedStore::default();
        *last = Some(Last {
            still,
            store: Arc::clone(&store),
        });
        Some(Held { _until, store })
    }

    /// Waits until the folder is free, and nobody gets it after that. False if it takes longer.
    ///
    /// Then a disk that never answers holds up a thread, and the Mac can't end this program
    /// before the disk is taken off. The next start gets the folder all the same.
    pub fn end(&self, within: Duration) -> bool {
        // Whoever is waiting in `take` gives up now, and lets go of the lock.
        self.no_more.store(true, Ordering::SeqCst);
        let mut last = self.last.lock().unwrap_or_else(PoisonError::into_inner);
        let is_free = is_over(&mut last, within, || false);
        if let Some(Last { store, .. }) = &*last {
            let store = store.lock().unwrap_or_else(PoisonError::into_inner);
            if let Some(store) = store.upgrade() {
                store.end_without_waiting();
            }
        }
        is_free
    }
}

fn is_over(last: &mut Option<Last>, within: Duration, gives_up: impl Fn() -> bool) -> bool {
    let until = Instant::now() + within;
    while let Some(Last { still, .. }) = last {
        let left = until.saturating_duration_since(Instant::now());
        match still.recv_timeout(left.min(Duration::from_millis(50))) {
            Err(RecvTimeoutError::Timeout) if left.is_zero() || gives_up() => return false,
            Err(RecvTimeoutError::Timeout) => {}
            _ => *last = None,
        }
    }
    true
}

/// Waits until this is the only one who has it, and has it closed then.
///
/// How many still have it says too little: that is nobody already while the last one is still
/// closing it. So whoever wants to know when it is closed has to be the last one.
fn close_last<T>(mut mine: Arc<T>, close: impl FnOnce(T)) {
    loop {
        mine = match Arc::try_unwrap(mine) {
            Ok(only) => return close(only),
            Err(others) => others,
        };
        thread::sleep(Duration::from_millis(20));
    }
}

/// A server that runs. Dropping this stops it, without waiting for it.
pub struct Running {
    pub ours: Ours,
    /// The window's key in this run. It goes into our own page and nowhere else.
    pub key: String,
    pub quick_key: String,
    /// Weak, because the folder is held as long as anybody has the store.
    pub store: Weak<Store>,
    pub tabs: Arc<nonlinear_server::Tabs>,
    /// What the owner has started with Run and Test.
    pub runs: Arc<nonlinear_server::Runs>,
    pub others: Vec<u32>,
    stop: oneshot::Sender<()>,
    over: Receiver<()>,
}

pub struct Begun {
    pub running: Running,
    /// The data folder had no database before.
    pub is_new: bool,
}

/// Starts the server in the folder that it `held`, and comes back when it answers. If there is no
/// database, it makes one only if it `may_begin`. `desk` is told the data folder. `ended` hears of
/// it if the server ends by itself later on, and never if it was stopped.
pub fn begin(
    given: &Given,
    held: Held,
    may_begin: bool,
    desk: impl FnOnce(&Path) -> Arc<dyn Desk>,
    log: Log,
    ended: impl FnOnce(CoreError) + Send + 'static,
) -> Result<Begun, CoreError> {
    let mut home = given.data.open()?;
    // Asked again, now that no other Nonlinear can have the folder: something may have come back
    // since somebody looked, such as the backups, and a new one would lie beside them.
    if !may_begin || what_remains(&home.dir).is_something {
        // The folder may have gone away since somebody looked, and be a new one now.
        home = home.only_what_is_there();
    }
    let is_new = matches!(find(&home.dir), Found::NoDatabase(_));
    let store = Arc::new(Store::open(home, Arc::new(SystemClock))?);
    store.use_pdf_reader(nonlinear_server::read_pdf);
    *held.store.lock().unwrap_or_else(PoisonError::into_inner) = Arc::downgrade(&store);
    let window = Window::new(desk(store.dir()), given.data.kind())?;
    let places = given.data.places();
    let github = asks_github(places.as_ref());
    #[cfg(feature = "trial")]
    let trial = crate::trial::chat_program().map_err(failed)?;
    #[cfg(feature = "trial")]
    let places = trial.as_ref().map(|(_, places)| places.clone()).or(places);
    let runtime = Runtime::new().map_err(failed)?;
    let listener = runtime.block_on(find_a_port(given.port))?;
    let port = listener.local_addr().map_err(failed)?.port();

    let (stop, stopping) = oneshot::channel::<()>();
    let (say_over, over) = mpsc::channel();
    let (say_up, up) = mpsc::channel();
    let running = Running {
        ours: Ours::on(port),
        tabs: window.tabs.clone(),
        runs: window.runs.clone(),
        others: window.tabs.others(&store),
        key: window.key.clone(),
        quick_key: window.quick_key.clone(),
        store: Arc::downgrade(&store),
        stop,
        over,
    };
    let at_the_end = log.clone();
    let settings = Settings {
        log,
        window: Some(window),
        github,
        talk_with: places.as_ref().map(nonlinear_server::talk::on_accounts),
        places,
        ..Settings::default()
    };
    let mine = Arc::clone(&store);
    let work = move || {
        #[cfg(feature = "trial")]
        let _trial = trial;
        let (served, was_up) = runtime.block_on(async {
            let stopping = async {
                // Also when nobody is there any more who could say it.
                let _ = stopping.await;
            };
            let mut serving = std::pin::pin!(serve_until(store, listener, settings, stopping));
            tokio::select! {
                served = &mut serving => return (served, false),
                () = answers(port) => {
                    let _ = say_up.send(Ok(()));
                }
            }
            (serving.await, true)
        });
        // Without waiting for a backup that a disk holds up, as `nonlinear-server` does it.
        runtime.shutdown_background();
        let _ = say_over.send(());
        match served {
            Err(why) if was_up => ended(why),
            Err(why) => {
                let _ = say_up.send(Err(why));
            }
            Ok(()) => {}
        }
        // Last. Only the next start waits for this, and the end of the app.
        close_last(mine, |store| {
            // One that never came up hasn't written a `server.json` of its own. If one is there,
            // an earlier server left it for the next start.
            if was_up {
                nonlinear_server::close(store, &at_the_end);
            }
        });
        drop(held);
    };
    let name = thread::Builder::new().name("server".into());
    name.spawn(work).map_err(failed)?;
    up.recv()
        .map_err(|error| failed(io::Error::other(error)))??;
    Ok(Begun { running, is_new })
}

/// GitHub's own program has the owner's sign-in. So only the app that has the places of the
/// owner's programs uses it, and that one asks nobody until a repository is linked or the page
/// about it is opened.
fn asks_github(places: Option<&Places>) -> Asking {
    Asking {
        gh: places.map(Places::gh).unwrap_or_default(),
        ..Asking::default()
    }
}

impl Running {
    /// One that nobody can reach, and that has ended.
    #[cfg(test)]
    pub fn for_a_test() -> Running {
        Running {
            ours: Ours::on(1),
            key: String::new(),
            quick_key: String::new(),
            tabs: Arc::default(),
            runs: Arc::default(),
            others: Vec::new(),
            store: Weak::new(),
            stop: oneshot::channel().0,
            over: mpsc::channel().1,
        }
    }

    /// Stops the server and waits until it is over. False if that took too long. Something of it
    /// may still hold the folder: see `Hold`.
    pub fn stop(self) -> bool {
        let _ = self.stop.send(());
        // If it has crashed, it is over too.
        self.over.recv_timeout(TO_THE_END) != Err(RecvTimeoutError::Timeout)
    }
}

/// Who has an issue now. A disk that doesn't answer is given up on.
pub fn at_work(store: &Weak<Store>) -> AtWork {
    let Some(store) = store.upgrade() else {
        return AtWork::Agents(0);
    };
    let (say, said) = mpsc::channel();
    thread::spawn(move || {
        let count = store.agents_at_work();
        // First, so that whoever has the answer can stop the server.
        drop(store);
        let _ = say.send(count);
    });
    match said.recv_timeout(TO_LOOK) {
        Ok(Ok(count)) => AtWork::Agents(count),
        _ => AtWork::Unknown,
    }
}

/// Whether there is an issue with this ID that isn't in the trash. Nothing if nobody can say that
/// in time.
pub fn has_issue(store: &Weak<Store>, id: &str) -> Option<bool> {
    let store = store.upgrade()?;
    let (say, said) = mpsc::channel();
    let id = id.to_owned();
    thread::spawn(move || {
        let found = store.view_issue(&id);
        drop(store);
        let _ = say.send(match found {
            Ok(_) => Some(true),
            // Or it was never the ID of one.
            Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => Some(false),
            Err(_) => None,
        });
    });
    said.recv_timeout(TO_LOOK).ok()?
}

/// The usual port, or a free one if somebody has it. Programs find it through `server.json`.
async fn find_a_port(named: Option<u16>) -> Result<TcpListener, CoreError> {
    match named {
        Some(port) => listen(port).await,
        None => match listen(PORT).await {
            Ok(listener) => Ok(listener),
            Err(_) => listen(0).await,
        },
    }
}

/// Ends when the server has answered. A call may be sent before it does: it waits in line. If
/// one ends without a word, it asks again. If the server never comes up, whoever waits for this
/// hears that from the server itself.
async fn answers(port: u16) {
    let words =
        format!("GET /v1/health HTTP/1.1\r\nhost: 127.0.0.1:{port}\r\nconnection: close\r\n\r\n");
    let ask = async || {
        let mut to = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await?;
        to.write_all(words.as_bytes()).await?;
        to.read_u8().await
    };
    while ask().await.is_err() {
        sleep(Duration::from_millis(20)).await;
    }
}

fn failed(error: io::Error) -> CoreError {
    CoreError::Internal(format!(
        "The computer couldn't start Nonlinear. Try again. Details: {error}"
    ))
}

#[cfg(test)]
#[path = "running_tests.rs"]
mod running_tests;
