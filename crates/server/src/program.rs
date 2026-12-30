//! The program `nonlinear-server`: its settings, and what it says when it can't
//! start.

use std::env;
use std::ffi::OsString;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::str::FromStr;
use std::sync::Arc;
use std::time::{Duration, Instant};

use nonlinear_core::{CoreError, Home, Limits, Ms, Store, SystemClock};
use nonlinear_wire::{CopyKind, hides_in, write_json};
use tokio::runtime::Runtime;

use crate::desk::{Answers, StandIn};
use crate::github::Asking;
use crate::log::{Log, quiet_crashes};
use crate::programs::{home_by_account, is_same};
use crate::{Places, Settings, Window, asked_to_stop, listen, owner, serve, serve_until};

const PORT: u16 = 47321;

const USAGE: &str = "Run `nonlinear-server` alone to start it, or \
                     `nonlinear-server owner '<a call as JSON>'` to ask for something as the owner. \
                     `nonlinear-server --window-for-tests` starts it with its page, for tests in a \
                     browser.";

/// Starts the server with a window that a browser shows. There is no app then, so a
/// stand-in answers for the Mac.
const FOR_TESTS: &str = "--window-for-tests";

/// Names the folder that stands for the owner's home then.
const PRETENDS: &str = "NONLINEAR_PRETENDS";

/// How long the log is waited for at the end.
const MOMENT: Duration = Duration::from_secs(1);

/// Has the log written when the program ends, also when it crashes. If nobody
/// takes it, it ends all the same.
struct Finish(Log);

impl Drop for Finish {
    fn drop(&mut self) {
        self.0.finish(Instant::now() + MOMENT);
    }
}

/// Runs the program and returns its exit code.
pub fn run() -> ExitCode {
    let finish = Finish(Log::standard());
    quiet_crashes(finish.0.clone());
    let given: Vec<OsString> = env::args_os().skip(1).collect();
    let done = match given.as_slice() {
        [] => start(false),
        [word] if word == FOR_TESTS => start(true),
        [word, call] if word == "owner" => home()
            .and_then(|home| Home::place(&home))
            .and_then(|home| owner::ask(&home, call)),
        _ => Err(CoreError::Invalid(USAGE.into())),
    };
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            // With nowhere to write to, the exit code says it.
            finish.0.write(error.to_string());
            ExitCode::FAILURE
        }
    }
}

fn start(for_tests: bool) -> Result<(), CoreError> {
    let home = home()?;
    let port = match setting("NONLINEAR_PORT")? {
        None => PORT,
        Some(given) => whole_number(&given).ok_or_else(|| {
            CoreError::Invalid(
                "NONLINEAR_PORT has to be a whole number from 0 to 65535. Leave it out for the \
                 usual one."
                    .into(),
            )
        })?,
    };
    let mut limits = Limits::default();
    if let Some(given) = setting("NONLINEAR_QUIET_MINUTES")? {
        limits.quiet = whole_number::<Ms>(&given)
            .filter(|minutes| (1..=120).contains(minutes))
            .ok_or_else(|| {
                CoreError::Invalid(
                    "NONLINEAR_QUIET_MINUTES has to be a whole number from 1 to 120. Leave it \
                     out for the usual 30."
                        .into(),
                )
            })?
            * 60_000;
    }
    let store = Store::open_with_limits(Home::open(&home)?, Arc::new(SystemClock), limits)?;
    let runtime = Runtime::new().map_err(|error| {
        CoreError::Internal(format!(
            "The computer couldn't start Nonlinear. Try again. Details: {error}"
        ))
    })?;
    let store = Arc::new(store);
    let mine = Arc::clone(&store);
    let served = if for_tests {
        runtime.block_on(serve_a_browser(store, port))
    } else {
        runtime.block_on(serve(store, port))
    };
    // Without waiting for a backup that a disk holds up. What isn't saved by
    // now is as if it had never been asked for.
    runtime.shutdown_background();
    // A thread that a disk holds up still has it, and this program may not get away from that
    // disk. The next one gets the folder all the same.
    if Arc::strong_count(&mine) > 1 {
        mine.end_without_waiting();
    }
    served
}

/// `serve`, with a window for a browser. The first line that it prints is the page's
/// address, with the window's key behind the `#`. That is the only place where the key ever
/// leaves this program, and a browser sends nothing that stands there. After that comes one
/// line of JSON for each thing that the Mac would have been asked for.
///
/// The data folder can't be the real one: `Home::open` has refused that.
async fn serve_a_browser(store: Arc<Store>, port: u16) -> Result<(), CoreError> {
    let folder = env::var_os("NONLINEAR_PICKS").filter(|folder| !folder.is_empty());
    let desk = StandIn::heard_by(|asked| {
        // If nobody reads it, nobody misses it.
        let _ = say_json(asked);
    });
    let homes = [env::var_os("HOME").map(PathBuf::from), home_by_account()];
    let places = pretended(env::var_os(PRETENDS), &homes)?;
    desk.prepare(Answers {
        folder: folder.map(PathBuf::from),
        trash: places.as_ref().map(|places| places.home.join(".Trash")),
        ..Answers::default()
    });
    let window = Window::new(Arc::new(desk), CopyKind::Test)?;
    let stop = asked_to_stop()?;
    let listener = listen(port).await?;
    let failed = |error: io::Error| {
        CoreError::Internal(format!(
            "The address of the page couldn't be printed, so Nonlinear didn't start. Details: \
             {error}"
        ))
    };
    let port = listener.local_addr().map_err(failed)?.port();
    say(format!("http://127.0.0.1:{port}/#key={}", window.key)).map_err(failed)?;
    // Something that stands in for GitHub's program, by its whole path. Without it nobody is
    // asked: the real one has somebody's sign-in.
    let gh = env::var_os("NONLINEAR_GH").filter(|gh| !gh.is_empty());
    let prepared = places
        .as_ref()
        .and_then(|places| {
            let path = places.home.join(".local/bin/chat-stand-in");
            path.symlink_metadata()
                .is_ok_and(|m| m.is_file())
                .then(|| crate::talk::Prepared::program(&places.home, &path))
        })
        .unwrap_or_default();
    let settings = Settings {
        window: Some(window),
        talk_with: Some(Arc::new(prepared)),
        github: Asking {
            gh: gh.map(PathBuf::from).into_iter().collect(),
            ..Asking::default()
        },
        places,
        ..Settings::default()
    };
    serve_until(store, listener, settings, stop).await
}

/// A folder that stands for the owner's home: AI programs are looked for in `.local/bin` in
/// it, with the `non` for the hooks, and their settings are in there too. Without one, no
/// program is asked and no settings are opened. Never the real home: a test would start the
/// owner's programs and write into their settings. `homes` has that by `HOME` and by the Mac.
fn pretended(
    folder: Option<OsString>,
    homes: &[Option<PathBuf>],
) -> Result<Option<Places>, CoreError> {
    let Some(folder) = folder.filter(|folder| !folder.is_empty()) else {
        return Ok(None);
    };
    let refused = |why: &str| {
        CoreError::Invalid(format!(
            "{PRETENDS} {why} Set it to a folder for tests, or leave it out."
        ))
    };
    let folder = Path::new(&folder).canonicalize();
    let folder = folder.map_err(|_| refused("has to be a folder that is there."))?;
    if homes.iter().flatten().any(|home| is_same(home, &folder)) {
        return Err(refused(
            "is your real home folder, and tests don't touch that.",
        ));
    }
    let mut places = Places::under(&folder);
    places.non = Some(folder.join(".local/bin/non"));
    Ok(Some(places))
}

/// Finish the line before printing it, in case a path can't be written as JSON.
pub(crate) fn say_json(value: &impl serde::Serialize) -> io::Result<()> {
    let mut line = Vec::new();
    write_json(value, &mut line, hides_in)?;
    say(line)
}

pub(crate) fn say(line: impl AsRef<[u8]>) -> io::Result<()> {
    let mut out = io::stdout().lock();
    out.write_all(line.as_ref())?;
    writeln!(out)?;
    out.flush()
}

/// The data folder. There is no usual one yet: that is the app's.
fn home() -> Result<PathBuf, CoreError> {
    match env::var_os("NONLINEAR_HOME") {
        Some(home) if !home.is_empty() => Ok(Path::new(&home).into()),
        _ => Err(CoreError::Invalid(
            "NONLINEAR_HOME isn't set, so Nonlinear doesn't know which data folder to use. Set it \
             to a folder for test data. This version doesn't use the real one."
                .into(),
        )),
    }
}

/// A setting as text. One that is empty counts as not set.
fn setting(name: &str) -> Result<Option<String>, CoreError> {
    match env::var_os(name) {
        Some(value) if !value.is_empty() => value.into_string().map(Some).map_err(|_| {
            CoreError::Invalid(format!(
                "{name} can't be read. It has to be a whole number."
            ))
        }),
        _ => Ok(None),
    }
}

/// A number written in digits and nothing else.
fn whole_number<T: FromStr>(given: &str) -> Option<T> {
    let digits = !given.is_empty() && given.bytes().all(|b| b.is_ascii_digit());
    given.parse().ok().filter(|_| digits)
}

#[cfg(test)]
#[path = "program_tests.rs"]
mod program_tests;
