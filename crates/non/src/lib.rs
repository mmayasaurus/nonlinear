//! The `non` command, which agents type to find, claim and finish issues. It asks
//! the server for everything, and knows no rules of its own.

mod args;
mod client;
mod commands;
mod identity;
mod input;
#[cfg(test)]
mod mentions_tests;
mod output;
mod place;
mod save;
mod show;
mod time;

use std::env;
use std::ffi::OsString;
use std::panic::{self, AssertUnwindSafe};
use std::process::ExitCode;
use std::sync::{Mutex, PoisonError};

/// Runs the program and returns its exit code.
pub fn run() -> ExitCode {
    let given: Vec<OsString> = env::args_os().skip(1).collect();
    let json = args::wants_json(&given);
    ExitCode::from(guarded(json, || commands::run(&given, json)))
}

/// Where the last crash was, in the source.
static CRASHED_AT: Mutex<Option<String>> = Mutex::new(None);

/// Runs `work`, and says a crash in words. By itself it would end with another exit
/// code, and print what it was busy with.
fn guarded(json: bool, work: impl FnOnce() -> u8) -> u8 {
    let at = || CRASHED_AT.lock().unwrap_or_else(PoisonError::into_inner);
    panic::set_hook(Box::new(move |crash| {
        *at() = crash.location().map(ToString::to_string);
    }));
    let code = panic::catch_unwind(AssertUnwindSafe(work));
    code.unwrap_or_else(|_| commands::crashed(json, at().as_deref()))
}

#[cfg(test)]
#[path = "lib_tests.rs"]
mod lib_tests;
