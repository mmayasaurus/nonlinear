//! Where a call comes from: the folder, its git worktree, and which program's
//! which run this is.

use std::env;
use std::ffi::OsString;
use std::fs;
use std::path::Path;

use nonlinear_wire::{Place, names_its_run};

use crate::hook::CLAUDE_STARTED_IN;
use crate::hooks::Program;

/// The name that `non run` gave the run, and what it calls the program.
pub(crate) const RUN: &str = "NONLINEAR_SESSION";
pub(crate) const RUN_CREW: &str = "NONLINEAR_CREW";
pub(crate) const PROGRAM: &str = "NONLINEAR_PROGRAM";

/// Claude Code's own name for the run, in the environment of every command that its
/// agent runs. It is the one that its hooks give too, and changes with it.
pub(crate) const CLAUDE_RUN: &str = "CLAUDE_CODE_SESSION_ID";

/// The same of Codex, whose older versions have only the second. By its source it is the
/// one that its hooks give. Nobody has seen that yet, and if it weren't, an agent would
/// be refused as another run. So alone it isn't used, until Codex is among the programs
/// whose commands name their run.
pub(crate) const CODEX_RUN: &str = "CODEX_SESSION_ID";
pub(crate) const CODEX_THREAD: &str = "CODEX_THREAD_ID";

/// This folder, and what the environment says about the program.
pub(crate) fn here() -> Result<Place, String> {
    let folder = env::current_dir().map_err(|_| gone())?;
    place_in(&folder, |name| env::var_os(name), false)
}

/// The same as a hook of an agent's program says it: which folder, which program, and
/// the program's own name for the run.
pub(crate) fn of_a_hook(folder: &Path, program: &str, own: &str) -> Result<Place, String> {
    hook_in(folder, program, own, |name| env::var_os(name))
}

fn hook_in(
    folder: &Path,
    program: &str,
    own: &str,
    variable: impl Fn(&str) -> Option<OsString>,
) -> Result<Place, String> {
    // What another program has set that this one was started by stays as it is.
    let is_codex = program == Program::Codex.word();
    let variable = |name: &str| match name {
        PROGRAM => Some(program.into()),
        CODEX_RUN if is_codex => Some(own.into()),
        CODEX_THREAD if is_codex => None,
        CODEX_RUN | CODEX_THREAD if program != Program::Claude.word() => None,
        CLAUDE_RUN if !is_codex => Some(own.into()),
        name => variable(name),
    };
    place_in(folder, variable, true)
}

/// What a place says about the run, if `non mcp` has made it up from its own surroundings.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Run {
    /// As much as a command of that program would say, which can be nothing.
    AsItSays,
    /// It is the run that `non run` named. But the program's own name in it can be one
    /// from before its conversation was cleared.
    MayBeOld,
    /// The program's commands name their run, and this can't.
    NotKnown,
}

/// The same for a tool of `non mcp`, and whether it is known which run asks. That program
/// is started once, and Claude Code says nothing to it when another conversation begins. So
/// the name that it was started with is only good for telling two programs apart in a run
/// that has a name already. By itself it isn't said.
pub(crate) fn of_a_tool(folder: &Path) -> Result<(Place, Run), String> {
    tool_in(folder, |name| env::var_os(name))
}

fn tool_in(
    folder: &Path,
    variable: impl Fn(&str) -> Option<OsString>,
) -> Result<(Place, Run), String> {
    let is_set = |name: &str| variable(name).is_some_and(|value| !value.is_empty());
    let has_name = is_set(RUN);
    let in_claude = is_set(CLAUDE_RUN) || is_set(CLAUDE_STARTED_IN);
    let said = |name: &str| match name {
        CLAUDE_RUN if !has_name => None,
        name => variable(name),
    };
    let run = match (in_claude, has_name) {
        (false, _) => Run::AsItSays,
        (true, true) => Run::MayBeOld,
        (true, false) => Run::NotKnown,
    };
    Ok((place_in(folder, said, false)?, run))
}

fn gone() -> String {
    "The folder you're in can't be looked at. It may not exist any more. Go to one that does, \
     then try again."
        .into()
}

fn place_in(
    folder: &Path,
    variable: impl Fn(&str) -> Option<OsString>,
    in_a_hook: bool,
) -> Result<Place, String> {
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
    let (named, claude) = (said(RUN)?, said(CLAUDE_RUN)?);
    let codex = said(CODEX_RUN)?.or(said(CODEX_THREAD)?);
    let unnamed = if claude.is_some() { "claude" } else { "non" };
    let own = match (claude, codex) {
        // One of them has started the other and handed its name on. Which one it was can't
        // be seen. Both together are neither the name of the one around nor that of
        // another program in it, and the hooks of this one say the same.
        (Some(claude), Some(codex)) => Some(format!("{claude}+{codex}")),
        // A hook knows the name of its run. A command says it only for a program whose
        // commands are known to.
        (None, codex) => codex.filter(|_| in_a_hook || names_its_run(Program::Codex.word())),
        (claude, None) => claude.filter(|_| in_a_hook || names_its_run(Program::Claude.word())),
    };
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
        settings: None,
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
pub(crate) mod place_tests;
