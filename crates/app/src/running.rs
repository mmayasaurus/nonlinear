//! The server inside the app: how it starts, and how it ends.

use std::net::Ipv4Addr;
use std::path::Path;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Weak};
use std::time::{Duration, Instant};
use std::{fs, io, thread};

use nonlinear_core::{CoreError, Store, SystemClock};
use nonlinear_server::{Desk, Log, Settings, Window, listen, serve_until};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::runtime::Runtime;
use tokio::sync::oneshot;

use crate::address::Ours;
use crate::given::{Given, PORT};
use crate::quit::AtWork;

/// How long the end is waited for. The server itself gives up after 5 seconds for what still
/// runs, and 10 for the database, so this is only for a disk that doesn't answer at all.
const TO_THE_END: Duration = Duration::from_secs(20);
/// How long the next start waits until nothing of the last one holds the folder any more.
pub const TO_LET_GO: Duration = Duration::from_secs(5);
/// How long the owner waits at most until they are asked whether they want to quit.
const TO_LOOK: Duration = Duration::from_secs(2);

/// The database in a data folder.
const DATABASE: &str = "nonlinear.db";

/// What is there of a data folder. Looking changes nothing.
#[derive(Debug, PartialEq, Eq)]
pub enum Data {
    There,
    /// The folder is there, and has no database.
    NoDatabase,
    NoFolder,
    /// Opening it says what is wrong.
    CantTell,
}

/// Looks for the data before anything is opened, because opening makes what isn't there.
pub fn look(folder: &Path) -> Data {
    let missing = |path: &Path| match fs::metadata(path) {
        Ok(_) => Some(false),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Some(true),
        Err(_) => None,
    };
    match (missing(folder), missing(&folder.join(DATABASE))) {
        (Some(true), _) => Data::NoFolder,
        (Some(false), Some(true)) => Data::NoDatabase,
        (Some(false), Some(false)) => Data::There,
        _ => Data::CantTell,
    }
}

/// Waits until nobody has the store of a server that has ended. A round of its regular jobs can
/// still be waiting for the disk, in a thread of its own, and it holds the folder as long as that.
/// False if that takes longer than this.
pub fn has_let_go(store: &Weak<Store>, within: Duration) -> bool {
    let until = Instant::now() + within;
    while store.strong_count() > 0 {
        if Instant::now() >= until {
            return false;
        }
        thread::sleep(Duration::from_millis(20));
    }
    true
}

/// A server that runs. Dropping this stops it, without waiting for it.
pub struct Running {
    pub ours: Ours,
    /// The window's key in this run. It goes into our own page and nowhere else.
    pub key: String,
    /// Weak, because the folder is held as long as anybody has the store.
    pub store: Weak<Store>,
    stop: oneshot::Sender<()>,
    over: Receiver<()>,
}

pub struct Begun {
    pub running: Running,
    /// The data folder had no database before.
    pub is_new: bool,
}

/// Starts the server, and comes back when it answers. `desk` is given what the server works with,
/// before that is used. `ended` hears of it if the server ends by itself later on, and never if it was stopped.
pub fn begin(
    given: &Given,
    desk: impl FnOnce(&Arc<Store>) -> Arc<dyn Desk>,
    log: Log,
    ended: impl FnOnce(CoreError) + Send + 'static,
) -> Result<Begun, CoreError> {
    let home = given.data.open()?;
    let is_new = !home.dir.join(DATABASE).exists();
    let store = Arc::new(Store::open(home, Arc::new(SystemClock))?);
    let window = Window::new(desk(&store), given.data.kind())?;
    let runtime = Runtime::new().map_err(failed)?;
    let listener = runtime.block_on(find_a_port(given.port))?;
    let port = listener.local_addr().map_err(failed)?.port();

    let (stop, stopping) = oneshot::channel::<()>();
    let (say_over, over) = mpsc::channel();
    let (say_up, up) = mpsc::channel();
    let running = Running {
        ours: Ours::on(port),
        key: window.key.clone(),
        store: Arc::downgrade(&store),
        stop,
        over,
    };
    let settings = Settings {
        log,
        window: Some(window),
        ..Settings::default()
    };
    let work = move || {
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
    };
    let name = thread::Builder::new().name("server".into());
    name.spawn(work).map_err(failed)?;
    up.recv()
        .map_err(|error| failed(io::Error::other(error)))??;
    Ok(Begun { running, is_new })
}

impl Running {
    /// One that nobody can reach, and that has ended.
    #[cfg(test)]
    pub fn for_a_test() -> Running {
        Running {
            ours: Ours::on(1),
            key: String::new(),
            store: Weak::new(),
            stop: oneshot::channel().0,
            over: mpsc::channel().1,
        }
    }

    /// Stops the server and waits until it lets go of the folder. False if that took too long.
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

/// Ends when the server answers. The first call may be sent before it does: it waits in line.
async fn answers(port: u16) {
    let ask = async {
        let mut to = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await?;
        let words = format!(
            "GET /v1/health HTTP/1.1\r\nhost: 127.0.0.1:{port}\r\nconnection: close\r\n\r\n"
        );
        to.write_all(words.as_bytes()).await?;
        to.read_u8().await
    };
    // Whatever goes wrong here, the window says it better.
    let _ = ask.await;
}

fn failed(error: io::Error) -> CoreError {
    CoreError::Internal(format!(
        "The computer couldn't start Nonlinear. Try again. Details: {error}"
    ))
}

#[cfg(test)]
#[path = "running_tests.rs"]
mod running_tests;
