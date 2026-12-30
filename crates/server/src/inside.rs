//! Looking into a copy of Nonlinear's data: a second server in the same program, on a port of
//! its own, with a window and a key of its own. A backup is looked into this way. It is always
//! a copy of the backup, in a folder that is only there for that, and nothing in it can be
//! changed. Programs never find it: it writes no `server.json`, and it knows no key but its
//! window's.

use std::io;
use std::net::Ipv4Addr;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::thread;
use std::time::{Duration, Instant};

use axum::http::StatusCode;
use nonlinear_core::{CoreError, FOR_OTHERS, Home, Store, SystemClock, close_backup, without_path};
use nonlinear_wire::CopyKind;
use tokio::net::TcpStream;
use tokio::runtime::Runtime;
use tokio::sync::oneshot;
use tokio::time::sleep;

use crate::copies::{Copies, When};
use crate::desk::{Desk, Opened};
use crate::door::{App, Settings};
use crate::listen::listen;
use crate::log::Log;
use crate::refusal::Refusal;
use crate::window::Window;
use crate::{close, serve_until};

/// How long the end of such a server is waited for. It gives up itself after 5 seconds for
/// what still runs, and 10 for the database.
const TO_THE_END: Duration = Duration::from_secs(20);
/// How long a new look waits for the last one to be taken away.
const TO_LET_GO: Duration = Duration::from_secs(5);

/// The server of a copy. Dropping this stops it, without waiting.
pub struct Looked {
    pub port: u16,
    /// The key of its window. It goes into the page there and nowhere else.
    pub key: String,
    pub copy: CopyKind,
    pub folder: PathBuf,
    pub(crate) server: Arc<std::sync::OnceLock<Weak<App>>>,
    stop: oneshot::Sender<()>,
    over: Receiver<()>,
}

/// Starts a second server on a folder that is there to be looked into, and comes back when
/// it answers. It never begins a database of its own. What kind of copy it is decides what it
/// may do: a backup can only be looked at.
///
/// Never call this where requests are answered: it waits for the disk.
pub fn open(
    folder: &Path,
    copy: CopyKind,
    desk: Arc<dyn Desk>,
    log: &Log,
) -> Result<Looked, CoreError> {
    let cloud = match copy {
        CopyKind::Practice { .. } => None,
        _ => Settings::default().cloud,
    };
    open_told(folder, copy, desk, log, cloud)
}

/// `open`, by a server that was told where iCloud Drive is, or that it isn't known. The
/// server of the copy is told the same, and never looks for it by itself.
fn open_told(
    folder: &Path,
    copy: CopyKind,
    desk: Arc<dyn Desk>,
    log: &Log,
    cloud: Option<PathBuf>,
) -> Result<Looked, CoreError> {
    let home = Home::open(folder)?.only_what_is_there();
    let store = Arc::new(Store::open(home, Arc::new(SystemClock))?);
    let window = Window::new(desk, copy)?;
    let key = window.key.clone();
    let server = window.server.clone();
    let log = log.about("in the copy that is looked into");
    let settings = Settings {
        log: log.clone(),
        window: Some(window),
        cloud,
        ..Settings::default()
    };

    let (stop, stopping) = oneshot::channel::<()>();
    let (say_over, over) = mpsc::channel();
    let (say_up, up) = mpsc::channel();
    let mine = Arc::clone(&store);
    let its_folder = folder.to_owned();
    let work = move || {
        let serve = async {
            let listener = listen(0).await?;
            let port = listener.local_addr().map_err(failed)?.port();
            let stopping = async {
                // Also when nobody is there any more who could say it.
                let _ = stopping.await;
            };
            let mut serving = std::pin::pin!(serve_until(store, listener, settings, stopping));
            tokio::select! {
                served = &mut serving => return served,
                () = answers(port) => {
                    let _ = say_up.send(Ok(port));
                }
            }
            if let Err(why) = serving.await {
                let why = without_path(&why.to_string(), &its_folder, "(its folder)");
                log.line(format!("it stopped by itself: {why}"));
            }
            Ok(())
        };
        let served = match Runtime::new() {
            Ok(runtime) => {
                let served = runtime.block_on(serve);
                // Without waiting for what a disk holds up.
                runtime.shutdown_background();
                served
            }
            Err(error) => Err(failed(error)),
        };
        // Nobody hears this once it was up.
        let _ = served.map_err(|why| say_up.send(Err(why)));
        // Last, because the folder can only go when nothing holds it any more.
        close_last(mine, |store| close(store, &log));
        let _ = say_over.send(());
    };
    let name = thread::Builder::new().name("inside".into());
    name.spawn(work).map_err(failed)?;
    let port = up
        .recv()
        .map_err(|error| failed(io::Error::other(error)))??;
    Ok(Looked {
        server,
        port,
        key,
        copy,
        folder: folder.to_owned(),
        stop,
        over,
    })
}

impl Looked {
    /// Stops the server and waits until it has closed its database. False if that took too
    /// long: then something of it may still hold the folder.
    pub fn close(self) -> bool {
        let _ = self.stop.send(());
        // If it has crashed, it is over too.
        self.over.recv_timeout(TO_THE_END) != Err(RecvTimeoutError::Timeout)
    }
}

/// Waits until this is the only one who has it, and has it closed then.
fn close_last<T>(mut mine: Arc<T>, close: impl FnOnce(T)) {
    loop {
        mine = match Arc::try_unwrap(mine) {
            Ok(only) => return close(only),
            Err(others) => others,
        };
        thread::sleep(Duration::from_millis(20));
    }
}

/// Ends when the server has answered. If it never comes up, whoever waits for this hears
/// that from the server itself.
async fn answers(port: u16) {
    let words =
        format!("GET /v1/health HTTP/1.1\r\nhost: 127.0.0.1:{port}\r\nconnection: close\r\n\r\n");
    let ask = async || {
        let to = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await?;
        let mut left = words.as_bytes();
        while !left.is_empty() {
            to.writable().await?;
            match to.try_write(left) {
                Ok(sent) => left = &left[sent..],
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => {}
                Err(error) => return Err(error),
            }
        }
        loop {
            to.readable().await?;
            match to.try_read(&mut [0; 1]) {
                Ok(0) => return Err(io::ErrorKind::UnexpectedEof.into()),
                Ok(_) => return Ok(()),
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => {}
                Err(error) => return Err(error),
            }
        }
    };
    while ask().await.is_err() {
        sleep(Duration::from_millis(20)).await;
    }
}

fn failed(error: io::Error) -> CoreError {
    CoreError::Internal(format!(
        "The computer couldn't open the copy to look into. Try again. Details: {error}"
    ))
}

// ---- The backup that the everyday server has open to look into ----

/// The one backup that is looked into, if there is one.
#[derive(Default)]
pub(crate) struct Inside {
    now: Mutex<Now>,
    /// The server stops, and opens nothing any more.
    stops: AtomicBool,
}

#[derive(Default)]
enum Now {
    #[default]
    Nothing,
    /// A copy is being made and opened.
    Opening,
    Open(Looked),
    /// The last one is being taken away. Nothing is ever said here: the other end is gone
    /// when that is over.
    Closing(Receiver<()>),
}

impl Inside {
    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Takes the one place there is, or says why not. Waits a moment for a copy that is
    /// just going.
    fn take(&self) -> Result<(), Refusal> {
        let until = Instant::now() + TO_LET_GO;
        loop {
            let mut now = self.now();
            if self.stops.load(Ordering::SeqCst) {
                return Err(CoreError::Stopping.into());
            }
            let going = match &*now {
                Now::Nothing => {
                    *now = Now::Opening;
                    return Ok(());
                }
                Now::Closing(going) => going.try_recv() != Err(mpsc::TryRecvError::Disconnected),
                Now::Opening | Now::Open(_) => {
                    return Err(busy(
                        "A backup is open to look into already, and only one can be at a time. \
                         Close its window first, then try again.",
                    ));
                }
            };
            if !going {
                *now = Now::Nothing;
                continue;
            }
            drop(now);
            if Instant::now() >= until {
                return Err(busy(
                    "The backup that was open before is still being closed. Try again in a \
                     moment.",
                ));
            }
            thread::sleep(Duration::from_millis(20));
        }
    }

    /// Whether a backup is open to look into, or about to be.
    pub(crate) fn is_open(&self) -> bool {
        matches!(&*self.now(), Now::Opening | Now::Open(_))
    }

    /// Makes a copy of a backup, starts a server on it and has the Mac open a window for
    /// that. Whatever fails, nothing of it stays.
    ///
    /// Never where requests are answered: it waits for the disk, and for the Mac.
    pub(crate) fn look(app: &Arc<App>, desk: &Arc<dyn Desk>, backup: &Path) -> Result<(), Refusal> {
        app.inside.take()?;
        let opened = Inside::open(app, desk, backup);
        let mut now = app.inside.now();
        match opened {
            Ok((looked, copy)) => {
                *now = Now::Open(looked);
                drop(now);
                // The server has stopped meanwhile, and nobody else would end this one.
                if app.inside.stops.load(Ordering::SeqCst) {
                    (copy.closed)();
                    return Err(CoreError::Stopping.into());
                }
                // Only now, when closing the window finds something to end.
                desk.look_inside(copy.clone()).map_err(|why| {
                    (copy.closed)();
                    // In words of the app's, which may name a file. So the log doesn't get
                    // them.
                    Refusal::new(StatusCode::BAD_GATEWAY, why)
                })
            }
            Err(why) => {
                *now = Now::Nothing;
                Err(why)
            }
        }
    }

    fn open(
        app: &Arc<App>,
        desk: &Arc<dyn Desk>,
        backup: &Path,
    ) -> Result<(Looked, Opened), Refusal> {
        app.in_place()?;
        let made = app.store.open_backup(backup)?;
        let copy = CopyKind::Backup { of: made.of };
        let told = app.settings.cloud.clone();
        let looked = open_told(
            &made.folder,
            copy,
            Arc::clone(desk),
            &app.settings.log,
            told,
        );
        let looked = looked.inspect_err(|_| take_away(&made.folder, &app.settings.log))?;
        let (port, of_app) = (looked.port, Arc::downgrade(app));
        let closed = move || {
            if let Some(app) = Weak::upgrade(&of_app) {
                app.inside.end(port, &app.settings.log);
            }
        };
        let copy = Opened {
            practice: false,
            port,
            key: looked.key.clone(),
            of: made.of,
            closed: Arc::new(closed),
        };
        Ok((looked, copy))
    }

    /// The window on the copy at this port is gone, so its server ends and its folder goes.
    /// Nobody waits for that here: the Mac may be the one who says it.
    fn end(&self, port: u16, log: &Log) {
        let mut now = self.now();
        if !matches!(&*now, Now::Open(looked) if looked.port == port) {
            return;
        }
        let (say_over, over) = mpsc::channel::<()>();
        let Now::Open(looked) = std::mem::replace(&mut *now, Now::Closing(over)) else {
            return;
        };
        drop(now);
        let log = log.clone();
        let work = move || {
            let folder = looked.folder.clone();
            if looked.close() {
                take_away(&folder, &log);
            } else {
                log.line(
                    "the copy of a backup that was looked into didn't close in time, so its \
                     folder stays until the next start",
                );
            }
            drop(say_over);
        };
        // Without a thread it stays until the next start, which takes it away.
        let _ = thread::Builder::new().name("inside".into()).spawn(work);
    }

    /// Ends the copy that is looked into, because this server stops, and has its window
    /// closed. Waits until its folder is gone, but not for longer than this.
    pub(crate) fn end_with_the_server(
        &self,
        desk: Option<&Arc<dyn Desk>>,
        log: &Log,
        within: Duration,
    ) {
        let port = {
            let now = self.now();
            // While the place is held, so that whoever takes it next sees this.
            self.stops.store(true, Ordering::SeqCst);
            match &*now {
                Now::Open(looked) => Some(looked.port),
                _ => None,
            }
        };
        if let Some(port) = port {
            self.end(port, log);
            if let Some(desk) = desk {
                desk.close_copy(port);
            }
        }
        let until = Instant::now() + within;
        while Instant::now() < until {
            match &*self.now() {
                Now::Closing(going) => {
                    if going.try_recv() == Err(mpsc::TryRecvError::Disconnected) {
                        return;
                    }
                }
                // One that is just being opened ends when it finds that nobody is there.
                Now::Nothing | Now::Opening | Now::Open(_) => return,
            }
            thread::sleep(Duration::from_millis(20));
        }
    }
}

fn busy(why: &str) -> Refusal {
    Refusal::new(StatusCode::TOO_MANY_REQUESTS, why)
}

/// Takes a copy away that nobody has open any more, and writes down if something of it stays.
fn take_away(folder: &Path, log: &Log) {
    match close_backup(folder) {
        Ok(None) => {}
        Ok(Some(stayed)) => log.line(format!(
            "the copy of a backup that was looked into is closed. Its folder stays, because \
             there is something in it that Nonlinear didn't put there ({} in \"copies\", {} \
             beside \"copies\")",
            match stayed.files {
                1 => "1 file".to_owned(),
                many => format!("{many} files"),
            },
            match stayed.others {
                1 => "1 thing".to_owned(),
                many => format!("{many} things"),
            }
        )),
        Err(_) => log.line(
            "the folder of a copy of a backup that was looked into isn't as Nonlinear made it \
             any more, so all of it stays",
        ),
    }
}

/// In a copy that a hard stop left: the copies of attached files that Nonlinear itself made
/// there for another program, and that nobody touched since, go first, as the copy's own
/// server takes them away at its end. Left there, they would keep the folder for good, as if
/// they were the owner's. Hold the folder without opening its database: opening
/// would also clear unfinished uploads, and nobody uploads into a copy.
fn clear_what_nobody_touched(folder: &Path) {
    if folder.join(FOR_OTHERS).is_dir()
        && let Ok(home) = Home::open(folder)
    {
        Copies::default().clear_at(folder, When::Start, &|| home.is_the_folder_at(folder));
    }
}

/// Takes away the copies that a hard stop left beside the data folder. Nobody has them open:
/// only the server that holds the data folder ever makes one, and that is this one.
///
/// It holds the one place meanwhile, so that none is made while it looks.
pub(crate) fn take_away_what_was_left(app: &App) {
    if !app.store.is_in_place() || app.is_only_looked_at() {
        return;
    }
    let (say_over, over) = mpsc::channel::<()>();
    {
        let mut now = app.inside.now();
        if !matches!(&*now, Now::Nothing) {
            return;
        }
        *now = Now::Closing(over);
    }
    for folder in app.store.opened_backups() {
        clear_what_nobody_touched(&folder);
        take_away(&folder, &app.settings.log);
    }
    drop(say_over);
}
