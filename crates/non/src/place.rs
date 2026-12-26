//! Where a call comes from: the folder, its git worktree, and which program's
//! which run this is.

use std::env;
use std::ffi::OsString;
use std::fs;
use std::path::Path;

use nonlinear_wire::Place;

/// The name that `non run` gave the run, and what it calls the program.
pub(crate) const RUN: &str = "NONLINEAR_SESSION";
pub(crate) const PROGRAM: &str = "NONLINEAR_PROGRAM";

/// Claude Code's own name for the run, in the environment of every command that its
/// agent runs. It is the one that its hooks give too, and changes with it. Codex has
/// such a variable as well. Whether it is the same as in the hooks isn't known, and
/// if it weren't, an agent would be refused as another run. So it isn't used.
pub(crate) const CLAUDE_RUN: &str = "CLAUDE_CODE_SESSION_ID";

/// This folder, and what the environment says about the program.
pub(crate) fn here() -> Result<Place, String> {
    let folder = env::current_dir().map_err(|_| gone())?;
    place_in(&folder, |name| env::var_os(name))
}

/// The same as a hook of an agent's program says it: which folder, which program, and
/// the program's own name for the run.
pub(crate) fn of_a_hook(folder: &Path, program: &str, own: &str) -> Result<Place, String> {
    place_in(folder, |name| match name {
        PROGRAM => Some(program.into()),
        CLAUDE_RUN => Some(own.into()),
        name => env::var_os(name),
    })
}

fn gone() -> String {
    "The folder you're in can't be looked at. It may not exist any more. Go to one that does, \
     then try again."
        .into()
}

fn place_in(folder: &Path, variable: impl Fn(&str) -> Option<OsString>) -> Result<Place, String> {
    // Only what is set is said. A program that makes something up here, above all a
    // run, would share what another one has claimed.
    let said = |name: &str| match variable(name) {
        Some(value) if !value.is_empty() => value.into_string().map(Some).map_err(|_| {
            format!(
                "The environment variable {name} can't be read as text: it isn't UTF-8. Whatever \
                 started this has to set it to plain text, or not at all."
            )
        }),
        _ => Ok(None),
    };
    let (named, own) = (said(RUN)?, said(CLAUDE_RUN)?);
    let unnamed = if own.is_some() { "claude" } else { "non" };
    let program = said(PROGRAM)?.unwrap_or_else(|| unnamed.into());
    // Inside a run that has a name already, the program's own tells it from one that
    // was started in it.
    let (session, program_run) = match named {
        Some(named) => (Some(named), own),
        None => (own, None),
    };
    let folder = folder.canonicalize().map_err(|_| gone())?;
    if folder.to_str().is_none() {
        return Err(
            "The path of the folder you're in can't be read as text: it isn't UTF-8. Work in \
             another folder."
                .into(),
        );
    }
    Ok(Place {
        program,
        worktree: worktree(&folder).map(Path::to_owned),
        folder,
        session,
        program_run,
    })
}

/// The top of the git worktree that a folder is in: the nearest one with a `.git` in
/// it, this one or one above. Git isn't asked. It can be late or fail over what
/// somebody has set up for it, and an agent that is suddenly in another place has to
/// stand down from its own work. So what counts is the same answer each time.
fn worktree(folder: &Path) -> Option<&Path> {
    // One that can't be looked at counts as one without. A link counts wherever it
    // leads to, because that may come and go.
    let has_one = |folder: &&Path| fs::symlink_metadata(folder.join(".git")).is_ok();
    folder.ancestors().find(has_one)
}

#[cfg(test)]
#[path = "place_tests.rs"]
mod place_tests;
