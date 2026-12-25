//! The local server that `non` and other clients talk to. It listens on this Mac
//! only, wants a key with everything, and leaves every rule to the core.

mod auth;
mod blobs;
mod call;
mod door;
mod jobs;
mod keyring;
mod listen;
mod log;
mod owner;
mod program;
mod refusal;
mod turns;

use std::fs;
use std::future::{Future, IntoFuture};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use nonlinear_core::{CoreError, Store};
use nonlinear_wire::ServerFile;
use tokio::net::TcpListener;
use tokio::signal::unix::{SignalKind, signal};
use tokio::sync::oneshot;
use tokio::task;
use tokio::time::{MissedTickBehavior, interval, timeout};

pub use door::{App, Settings};
pub use jobs::{Folder, Jobs};
pub use listen::listen;
pub use log::{Log, quiet_crashes};
pub use program::run;

use listen::{Few, Link, Patience};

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
        let store = Arc::clone(&store);
        away(move || {
            let app = App::new(store, port, settings)?;
            // Last, when whoever finds it can use it.
            keyring::say_where(&app.store, &app.here)?;
            Ok(app)
        })
        .await?
    };
    let here = app.here.clone();
    log.line(format!(
        "Nonlinear {} is listening on 127.0.0.1:{port}",
        env!("CARGO_PKG_VERSION")
    ));

    let (finish, finishing) = oneshot::channel::<()>();
    let (at_work, not_there) = (Arc::clone(&app.at_work), Arc::clone(&app.moved));
    let router = Arc::new(app).router();
    let serving = axum::serve(
        Few::new(listener, patience),
        router.into_make_service_with_connect_info::<Link>(),
    )
    .with_graceful_shutdown(async {
        // Also when the other end is gone.
        let _ = finishing.await;
    });
    let mut serving = task::spawn(serving.into_future());
    let mut working = task::spawn(work(Arc::clone(&store), log.clone(), every));

    let ended = tokio::select! {
        () = stop => Ok(()),
        done = &mut working => Err(done.map_or_else(internal, |()| moved())),
        () = not_there.notified() => Err(moved()),
        _ = &mut serving => Err(CoreError::Internal(
            "Nonlinear stopped taking calls because of a mistake of its own. Start it again."
                .into(),
        )),
    };
    log.line("stopping");
    working.abort();
    // First, so that nobody new is sent here. Not even for this is a disk waited
    // for that doesn't answer.
    let tidying = away(move || {
        gone(store.dir(), &here);
        Ok(())
    });
    let _ = timeout(Duration::from_secs(1), tidying).await;
    let _ = finish.send(());
    let finished = async {
        if !serving.is_finished() {
            let _ = serving.await;
        }
        // Then for what nobody waits for any more. No new ones begin by now.
        let _ = at_work.write().await;
    };
    if timeout(grace, finished).await.is_err() {
        log.line("stopped without waiting any longer for what was still running");
    }
    ended
}

/// Does the regular jobs for as long as the data folder is where it was.
async fn work(store: Arc<Store>, log: Log, every: Duration) {
    let mut every = interval(every);
    // After a long one, or a sleep, one round is enough.
    every.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut jobs = Jobs::new(Arc::clone(&store), log.clone());
    loop {
        every.tick().await;
        let round = task::spawn_blocking(move || {
            let folder = jobs.round();
            (jobs, folder)
        });
        jobs = match round.await {
            Ok((_, Folder::Moved)) => return,
            Ok((jobs, Folder::InPlace)) => jobs,
            Err(_) => Jobs::new(Arc::clone(&store), log.clone()),
        };
    }
}

/// Ends when somebody asks the program to stop.
fn asked_to_stop() -> Result<impl Future<Output = ()>, CoreError> {
    let mut ctrl_c = signal(SignalKind::interrupt()).map_err(internal)?;
    let mut terminate = signal(SignalKind::terminate()).map_err(internal)?;
    Ok(async move {
        tokio::select! {
            _ = ctrl_c.recv() => {}
            _ = terminate.recv() => {}
        }
    })
}

/// Takes `server.json` away, if it is still about this server. In a folder that
/// was put in the place of this one it is about another.
fn gone(dir: &Path, here: &ServerFile) {
    if keyring::where_it_is(dir).as_ref() == Some(here) {
        // One that stays names a process that isn't there, which programs notice.
        let _ = fs::remove_file(dir.join(keyring::SERVER));
    }
}

fn moved() -> CoreError {
    CoreError::Internal(
        "The data folder was moved or replaced while Nonlinear was running, so it stopped. Start \
         it again with NONLINEAR_HOME set to where the folder is now."
            .into(),
    )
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
