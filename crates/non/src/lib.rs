//! The `non` command, which agents type to find, claim and finish issues.

mod args;
mod client;
mod identity;
mod output;
mod place;
mod time;

use std::process::ExitCode;

/// Runs the program and returns its exit code.
pub fn run() -> ExitCode {
    ExitCode::SUCCESS
}
