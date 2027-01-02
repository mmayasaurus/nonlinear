//! The local server that `non` and other clients talk to. It listens on this Mac
//! only, wants a key with everything about anybody, and leaves every rule to the core.

mod accounts;
mod auth;
mod backups;
mod blobs;
mod bring;
mod call;
mod canvas_asks;
pub mod carry;
mod chat_folders;
mod chats;
mod code;
mod copies;
mod desk;
mod docs_folders;
mod door;
mod downloaded;
mod far_picture;
mod find;
pub mod fit;
mod gh;
mod git;
mod github;
mod hooks;
mod inside;
mod inventory;
mod jobs;
mod keyring;
mod keys;
mod kinds;
mod lately;
mod linear_key;
mod listen;
mod live;
mod log;
mod login_shell;
mod look;
mod mac_notices;
mod owner;
mod page_export;
mod pages;
pub mod phone;
mod practice;
mod program;
mod programs;
mod refusal;
mod removed;
mod running;
mod safe;
mod settings_file;
mod splice;
pub mod states;
mod still_runs;
mod tabs;
pub mod talk;
mod turns;
mod usage;
mod waits;
mod watch;
pub mod web;
mod window;
mod words;
mod work;
pub mod worktrees;

pub use chats::runner::{WorkAnswer, WorkChoice, WorkPane};

use std::fs;
use std::future::{Future, IntoFuture};
use std::io;
use std::path::Path;
use std::process;
use std::sync::Arc;
use std::time::{Duration, Instant};

use nonlinear_core::{CantUse, CoreError, Moved, Store, without_path};
use nonlinear_wire::{SERVER_FILE, ServerFile};
use tokio::net::TcpListener;
use tokio::signal::unix::{SignalKind, signal};
use tokio::sync::oneshot;
use tokio::task;
use tokio::time::{MissedTickBehavior, interval, sleep, timeout};

pub use desk::{Answers, AskFor, AskedOfMac, Desk, MacNotice, NotTyped, Opened, StandIn, Told};
pub use door::{App, Settings};
pub use downloaded::mark_as_downloaded;
pub use github::Asking;
// A second server in this program, for a backup or for Practice.
pub use code::runs::Runs;
pub use find::read_pdf;
pub use inside::{Looked, open as look_into};
pub use inventory::skills;
pub use jobs::{Folder, Jobs};
pub use listen::{STRANGE, listen};
pub use log::{Log, quiet_crashes};
pub use program::run;
pub use programs::{Places, Program, look, look_at_all};
pub use safe::{InMemory, NoSafe, Safe, Secret, safe_for};
pub use tabs::Tabs;
pub use usage::{Counted, Source, read_session_files};
pub use watch::{Watches, Watching};
pub use window::{SEND_REVIEW, Window};

use copies::When;
use door::without_folder;
use jobs::{end_what_has_gone, save_a_sign_of_life, tell_what_was_found};
use listen::{Few, Link, Patience};

/// For the log, if the next start will take this run for one that was cut off.
const STAYS: &str = "couldn't be taken away. If it stays, the next start will say \
                     that Nonlinear was cut off";

/// How long is waited at the end until everything is in the database itself.
const FOLDING: Duration = Duration::from_secs(10);
/// How long it may take at the end to look at the copies of attachments. The next start goes
/// on with those.
const CLEARING: Duration = Duration::from_secs(2);
/// How long is waited at the end for a backup that is looked into to close. What is left
/// then goes on by itself, or at the next start.
const CLOSING: Duration = Duration::from_secs(5);
/// For the log, if only the database's own log was gone.
const SAVED: &str = "nonlinear.db-wal was moved or replaced, and everything is saved in \
                     nonlinear.db itself now. Don't put the old one back";
/// The same, if some of it may be in nothing but that log.
const LEFT: &str = "couldn't save everything in nonlinear.db itself. Keep nonlinear.db-wal beside \
                    it. If that was moved away, put nonlinear.db-wal back before the next start";

/// Also if everything is saved. It can be a backup of this server too, and that ends
/// with it.
const IN_USE: &str = "something else was still using the database. If that was another program, \
                      close it before Nonlinear is started again";

/// Why a server stops.
enum Ended {
    Asked,
    Moved,
    Broken(CoreError),
}

/// Serves a data folder on a port of this Mac until it is asked to stop, with
/// Ctrl-C or by the system. On port 0 it takes any free one.
pub async fn serve(store: Arc<Store>, port: u16) -> Result<(), CoreError> {
    // Before anything says that it runs, so that no request to stop is missed.
    let stop = asked_to_stop()?;
    let listener = listen(port).await?;
    serve_until(store, listener, Settings::default(), stop).await
}

/// `serve`, for tests that need to stop it themselves.
pub async fn serve_until(
    store: Arc<Store>,
    listener: TcpListener,
    settings: Settings,
    stop: impl Future<Output = ()>,
) -> Result<(), CoreError> {
    let port = listener.local_addr().map_err(internal)?.port();
    let (log, grace, every) = (settings.log.clone(), settings.grace, settings.every);
    let patience = Patience {
        silence: settings.silence,
        longest: settings.longest,
    };
    let app = {
        let (store, dir) = (Arc::clone(&store), store.dir().to_owned());
        let begun = away(move || {
            let app = App::new(store, port, settings)?;
            // Nobody has asked for anything yet, so all of it is from before. Looking into a backup
            // changes nothing in it.
            if app.store.is_in_place() && !app.is_only_looked_at() {
                nonlinear_core::clear_scratch(app.store.dir());
            }
            save_a_sign_of_life(&app);
            // Last, when whoever finds it can use it. Nobody is to find a backup that is
            // looked into: it is for its own window alone.
            if !app.is_only_looked_at() {
                keyring::say_where(&app.store, &app.here)?;
            }
            // Nothing else can refuse the start any more.
            app.store.start_worked()?;
            tell_what_was_found(&app);
            // Whoever asks from here on finds nobody at work who isn't.
            end_what_has_gone(&app);
            Ok(app)
        });
        begun.await.map_err(|error| error.at_the_start(&dir))?
    };
    let here = app.here.clone();
    log.line(format!(
        "Nonlinear {} is listening on 127.0.0.1:{port}",
        env!("CARGO_PKG_VERSION")
    ));

    let (finish, finishing) = oneshot::channel::<()>();
    let (at_work, not_there) = (Arc::clone(&app.at_work), Arc::clone(&app.moved));
    let live = Arc::clone(&app.live);
    let app = Arc::new(app);
    if let Some(window) = &app.settings.window
        && app.is_practice()
    {
        let _ = window.server.set(Arc::downgrade(&app));
    }
    let router = Arc::clone(&app).router();
    let serving = axum::serve(
        Few::new(listener, patience),
        router.into_make_service_with_connect_info::<Link>(),
    )
    .with_graceful_shutdown(async {
        // Also when the other end is gone.
        let _ = finishing.await;
    });
    let mut serving = task::spawn(serving.into_future());
    // After a hard end there can be copies from before. Large ones take a while to look at.
    // Also where a backup is looked into: that is a copy of it in a folder of its own, never
    // the backup itself.
    if let Some(window) = &app.settings.window
        && app.linear_keys().is_some()
    {
        let practice = app.practice.clone();
        let desk = window.desk.clone();
        let data = app.store.dir().to_owned();
        task::spawn_blocking(move || practice.clean_up(&data, &desk));
    }
    let clearing = {
        let app = Arc::clone(&app);
        task::spawn_blocking(move || {
            if !app.is_practice() {
                inside::take_away_what_was_left(&app);
                if !app.is_only_looked_at() {
                    app.resume_held_chats();
                }
            }
            app.clear_copies(When::Start);
            code::save::resume(&app);
        })
    };
    // A program that is told to sign out can take its time, and nobody waits for that.
    let leaving = {
        let app = Arc::clone(&app);
        task::spawn_blocking(move || removed::once_more(&app))
    };
    let watching = task::spawn(watch_files(Arc::clone(&app), every));
    // Never waited for: whatever it has begun is GitHub's program, and that is left alone.
    let asking = task::spawn(github::follow(Arc::clone(&app)));
    let plans = task::spawn(usage::plans(Arc::clone(&app)));
    let counting = task::spawn(usage::follow(Arc::clone(&app)));
    let tracking = task::spawn(running::follow(Arc::clone(&app)));
    let telling = task::spawn(mac_notices::follow(Arc::clone(&app)));
    let mut working = task::spawn(work(Arc::clone(&app), every));

    let ended = tokio::select! {
        () = stop => Ended::Asked,
        done = &mut working => done.map_or_else(|e| Ended::Broken(internal(e)), |()| Ended::Moved),
        () = not_there.notified() => Ended::Moved,
        _ = &mut serving => Ended::Broken(CoreError::Internal(
            "Nonlinear stopped taking calls because of a mistake of its own. Start it again."
                .into(),
        )),
    };
    log.line("stopping");
    // The streams never end by themselves, and neither does a dialog that is still open.
    app.stop_programs();
    live.end();
    app.counting.stop();
    // Give the programs the same time as open calls. In particular don't
    // leave them running while we wait for the last connection.
    let chats = Arc::clone(&app);
    let ending_chats = task::spawn_blocking(move || {
        // The owner's own models take the same time to end as the chats do.
        chats.store.pause_pdfs();
        chats.finder.stop();
        if let Some(window) = &chats.settings.window {
            window.runs.begin_the_end();
        }
        chats.own.runs.begin_the_end();
        let ended = chats.stop_chats();
        chats.own.runs.wait_for_the_end();
        if let Some(window) = &chats.settings.window {
            window.runs.wait_for_the_end();
        }
        ended
    });
    app.copies.give_way();
    // A backup that is looked into goes with the server that opened it.
    let practice = app.practice.clone();
    let desk = app
        .settings
        .window
        .as_ref()
        .map(|window| window.desk.clone());
    let closing_practice = task::spawn_blocking(move || practice.end(desk.as_ref()));
    let closing = {
        let app = Arc::clone(&app);
        task::spawn_blocking(move || {
            let desk = app.settings.window.as_ref().map(|window| &window.desk);
            app.inside
                .end_with_the_server(desk, &app.settings.log, CLOSING);
        })
    };
    working.abort();
    watching.abort();
    asking.abort();
    telling.abort();
    tracking.abort();
    // First, so that nobody new is sent here. Not even for this is a disk waited
    // for that doesn't answer.
    let tidied = Arc::clone(&store);
    let tidying = away(move || gone(tidied.dir(), &here));
    let tidied = timeout(Duration::from_secs(1), tidying).await;
    if let Err(error) = tidied.unwrap_or_else(|_| Err(too_long())) {
        let why = without_folder(&store, &error.to_string());
        log.line(format!("{SERVER_FILE} {STAYS}. What went wrong: {why}"));
    }
    let _ = finish.send(());
    let finished = async {
        if !matches!(ending_chats.await, Ok(Ok(()))) {
            log.line("Couldn't close a chat. Check the last messages when you reopen it.");
        }
        if !serving.is_finished() {
            let _ = serving.await;
        }
        // Then for what nobody waits for any more. No new ones begin by now.
        let _ = at_work.write().await;
    };
    if timeout(grace, finished).await.is_err() {
        log.line("stopped without waiting any longer for what was still running");
    }
    // It gives up by itself, unless no thread was left for it.
    let _ = timeout(2 * CLOSING, async {
        tokio::join!(closing, closing_practice)
    })
    .await;
    // A program that was asked something ends within a moment.
    let asked = Arc::clone(&app);
    let asking = task::spawn_blocking(move || asked.asked.wait());
    let _ = timeout(CLEARING, asking).await;
    // A look at the session files ends within a moment too, and saves what it has.
    let _ = timeout(CLEARING, counting).await;
    let _ = timeout(CLEARING, plans).await;
    let _ = timeout(CLEARING, leaving).await;
    // It gives way at once, unless the disk doesn't answer.
    let _ = timeout(CLEARING, clearing).await;
    let until = Instant::now() + CLEARING;
    let clearing = away(move || {
        app.clear_copies(When::Stop { until });
        Ok(())
    });
    // As above, for a disk that doesn't answer.
    let _ = timeout(2 * CLEARING, clearing).await;
    // Last, when nothing more is saved. If the log of the database was taken away,
    // everything in it would be lost otherwise. If it wasn't, the next start goes
    // on with it, so nothing is lost by giving up.
    let folded = Arc::clone(&store);
    let folding = away(move || {
        // Calls, a backup or a round of the regular jobs can still be at work.
        let chats = folded.stop_saving();
        let done = folded.fold_in_the_log();
        // Only now, because more may be gone than when it was noticed.
        Ok((chats, done, folded.moved()))
    });
    let (chats, done, gone) = match timeout(FOLDING, folding).await {
        Ok(Ok(result)) => result,
        Ok(Err(error)) => (Ok(()), Err(error), None),
        Err(_) => (Ok(()), Err(too_long()), None),
    };
    // The log can be safely folded even when the last words never reached it.
    let all_is_saved = done.is_ok();
    if let Err(error) = &chats {
        let why = without_folder(&store, &error.to_string());
        log.line(format!("Couldn't save the last words of a chat. {why}"));
    }
    match done {
        Err(error) => {
            let why = without_folder(&store, &error.to_string());
            log.line(format!("{LEFT}. What went wrong: {why}"));
        }
        Ok(in_use) => {
            if gone == Some(Moved::Log) {
                log.line(if chats.is_ok() {
                    SAVED
                } else {
                    "The changes in nonlinear.db-wal are in nonlinear.db. Don't put the old log back."
                });
            }
            if in_use {
                log.line(IN_USE);
            }
        }
    }
    // If that is why it stops, its last words say so.
    if gone == Some(Moved::Folder) && !matches!(ended, Ended::Moved) {
        let folder = Moved::Folder;
        log.line(format!("{} {}", folder.what(), folder.advice()));
    }
    match ended {
        Ended::Asked => chats,
        // If the disk didn't say, putting everything back is right in any case.
        Ended::Moved => Err(moved(gone.unwrap_or(Moved::Folder), all_is_saved)),
        Ended::Broken(error) => Err(error),
    }
}

/// Does the regular jobs for as long as the data folder is where it was.
async fn work(app: Arc<App>, every: Duration) {
    let mut every = interval(every);
    // After a long one, or a sleep, one round is enough.
    every.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut jobs = Jobs::new(Arc::clone(&app));
    loop {
        tokio::select! {
            _ = every.tick() => {}
            () = app.live.jobs_wanted.notified() => {}
        }
        let round = task::spawn_blocking(move || {
            let folder = jobs.round();
            (jobs, folder)
        });
        jobs = match round.await {
            Ok((_, Folder::Moved)) => return,
            Ok((jobs, Folder::InPlace)) => jobs,
            Err(_) => Jobs::new(Arc::clone(&app)),
        };
    }
}

/// Follows the files where agents work. On its own, because it looks far more often
/// than the regular jobs need to run, and at once when a file has changed.
async fn watch_files(app: Arc<App>, every: Duration) {
    if app.is_practice() {
        return;
    }
    let look = app.settings.watching.look;
    let mut watches = Watches::new(Arc::clone(&app));
    loop {
        let round = task::spawn_blocking(move || {
            let worked = watches.round();
            (watches, worked)
        });
        let worked;
        (watches, worked) = round
            .await
            .unwrap_or_else(|_| (Watches::new(Arc::clone(&app)), false));
        if worked {
            let _ = timeout(look, app.news.notified()).await;
        } else {
            sleep(every).await;
        }
    }
}

/// Ends when somebody asks the program to stop.
pub(crate) fn asked_to_stop() -> Result<impl Future<Output = ()>, CoreError> {
    let mut ctrl_c = signal(SignalKind::interrupt()).map_err(internal)?;
    let mut terminate = signal(SignalKind::terminate()).map_err(internal)?;
    Ok(async move {
        tokio::select! {
            _ = ctrl_c.recv() => {}
            _ = terminate.recv() => {}
        }
    })
}

/// Closes the store of a server that was up and has ended, for whoever in this process is the last
/// one who has it. `nonlinear-server` doesn't need this: it ends right after its server.
///
/// `serve_until` takes `server.json` away, but it can't if the data folder is away just then. If
/// the folder is back by now, the database is closed in order and leaves no log. The next start
/// would take the two together for lost work, and tell the owner. So the file goes now, if it is
/// about a server of this process, nobody has taken anything out of the folder, and nothing is
/// left in a log.
pub fn close(store: Store, log: &Log) {
    let Some(home) = store.close() else {
        return;
    };
    let here = keyring::where_it_is(&home.dir);
    let ours = here.filter(|here| here.pid == process::id());
    if let Some(Err(error)) = ours.map(|here| gone(&home.dir, &here)) {
        let why = without_path(&error.to_string(), &home.dir, "(the data folder)");
        log.line(format!("{SERVER_FILE} {STAYS}. What went wrong: {why}"));
    }
}

/// Takes `server.json` away, if it is still about this server. In a folder that
/// was put in the place of this one it is about another.
///
/// If it stays, it names a process that isn't there, and programs notice that. But the
/// next start takes a run that has left one for a run that was cut off.
fn gone(dir: &Path, here: &ServerFile) -> Result<(), CoreError> {
    let file = dir.join(SERVER_FILE);
    let done = match keyring::where_it_is(dir) {
        Some(found) if found == *here => fs::remove_file(file),
        Some(_) => Ok(()),
        // It isn't there, or nobody can say whose it is.
        None => fs::symlink_metadata(file).and_then(|_| Err(io::Error::other("It can't be read."))),
    };
    match done {
        Err(error) if error.kind() != io::ErrorKind::NotFound => {
            Err(CoreError::Internal(error.to_string()))
        }
        _ => Ok(()),
    }
}

fn too_long() -> CoreError {
    CoreError::Internal("The disk took too long.".into())
}

fn moved(moved: Moved, all_is_saved: bool) -> CoreError {
    let (what, advice) = (moved.what(), moved.advice());
    let why = match moved {
        Moved::Folder => CantUse::FolderMoved,
        Moved::Log => CantUse::LogMoved { all_is_saved },
    };
    why.because(format!("{what} So it stopped. {advice}"))
}

/// Runs what waits for the disk where it holds up nothing else.
async fn away<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, CoreError> + Send + 'static,
) -> Result<T, CoreError> {
    task::spawn_blocking(work).await.map_err(internal)?
}

fn internal(error: impl std::fmt::Display) -> CoreError {
    CoreError::Internal(format!(
        "Something went wrong inside Nonlinear, so it stopped. Start it again. Details: {error}"
    ))
}
