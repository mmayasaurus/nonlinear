//! The program `nonlinear-server`: its settings, and what it says when it can't
//! start.

use std::env;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::str::FromStr;
use std::sync::Arc;
use std::time::{Duration, Instant};

use nonlinear_core::{CoreError, Home, Limits, Ms, Store, SystemClock};
use tokio::runtime::Runtime;

use crate::log::{Log, quiet_crashes};
use crate::{owner, serve};

const PORT: u16 = 47321;

const USAGE: &str = "Run `nonlinear-server` alone to start it, or \
                     `nonlinear-server owner '<a call as JSON>'` to ask for something as the owner.";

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
        [] => start(),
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

fn start() -> Result<(), CoreError> {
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
    let served = runtime.block_on(serve(Arc::new(store), port));
    // Without waiting for a backup that a disk holds up. What isn't saved by
    // now is as if it had never been asked for.
    runtime.shutdown_background();
    served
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
