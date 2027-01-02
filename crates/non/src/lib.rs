//! The `non` command, which agents type to find, claim and finish issues. It asks
//! the server for everything, and knows no rules of its own.

mod args;
mod canvas;
mod client;
mod commands;
mod edit;
mod ending;
#[cfg(test)]
#[path = "../tests/common/fake.rs"]
mod fake;
mod find;
mod follow;
mod from_where;
mod git;
mod github;
mod hook;
mod hooks;
mod identity;
mod input;
mod mcp;
mod mend;
#[cfg(test)]
mod mentions_tests;
mod merge;
mod new_folder;
mod once;
mod output;
mod pages;
mod place;
mod pull;
mod review;
mod rooms;
mod run;
mod save;
mod seeing;
mod start;
mod tools;
mod votes;
mod word;
mod words;

use std::cell::Cell;
use std::env;
use std::ffi::OsString;
use std::panic::{self, AssertUnwindSafe};
use std::process::ExitCode;
use std::sync::{Mutex, MutexGuard, PoisonError};

/// Runs the program and returns its exit code.
pub fn run() -> ExitCode {
    let given: Vec<OsString> = env::args_os().skip(1).collect();
    // These two aren't typed by anybody. They have rules of their own about what they
    // may print and how they end, so they come before everything that could print.
    let code = match given.split_first() {
        Some((first, rest)) if first == hook::NAME && !hook::asks_for_help(rest) => {
            hook::run(&given)
        }
        Some((first, rest)) if first == follow::NAME => follow::run(rest),
        _ => run_with(&given, args::wants_json),
    };
    ExitCode::from(code)
}

/// Everything there is to do, all of it where a crash is said in words.
fn run_with(given: &[OsString], wants_json: impl FnOnce(&[OsString]) -> bool) -> u8 {
    guarded(|json| {
        json.set(wants_json(given));
        commands::run(given, json.get())
    })
}

/// Where the last crash was, in the source.
static CRASHED_AT: Mutex<Option<String>> = Mutex::new(None);

fn last_crash() -> MutexGuard<'static, Option<String>> {
    CRASHED_AT.lock().unwrap_or_else(PoisonError::into_inner)
}

pub(crate) fn crashed_at() -> Option<String> {
    last_crash().clone()
}

/// Runs `work`, and says a crash in words. By itself it would end with another exit
/// code, and print what it was busy with. `work` notes whether JSON is asked for as
/// soon as it knows.
fn guarded(work: impl FnOnce(&Cell<bool>) -> u8) -> u8 {
    panic::set_hook(Box::new(move |crash| {
        *last_crash() = crash.location().map(ToString::to_string);
    }));
    let json = Cell::new(false);
    let code = panic::catch_unwind(AssertUnwindSafe(|| work(&json)));
    code.unwrap_or_else(|_| ending::crashed(json.get(), crashed_at().as_deref()))
}

#[cfg(test)]
#[path = "lib_tests.rs"]
mod lib_tests;
