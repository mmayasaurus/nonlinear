//! What makes an agent program cost money by use. Whoever starts one takes this out of its
//! environment first: `non run` for an agent, and the server when it only asks a program
//! how it is signed in.

use std::process::Command;

use crate::AiProgram;

/// A program on the Mac can't put a profile here by mistake.
pub const NO_PROFILES: &str = "/var/empty";

/// What each program takes before the sign-in in its folder. Whoever starts one for an account
/// that has a folder of its own takes this out too, or it would run on the plan that the
/// owner's shell has a token for. With the usual sign-in it stays: the owner has put it there.
///
/// For Claude: code.claude.com/docs/en/authentication, "Authentication precedence", where the
/// token is number 5 and the sign-in of a folder number 7, and the page `env-vars`: with the
/// refresh token, `claude auth login` signs in to the account which that is from. For Codex:
/// learn.chatgpt.com/docs/config-file/environment-variables. That page doesn't say what goes
/// first, but its source does (`load_auth` in `codex-rs/login/src/auth/manager.rs`).
/// `take_out_paid` also hides Anthropic profiles. A program can have something else that
/// goes first, such as an organization's gateway in its settings. That stays.
pub fn before_the_folder(program: AiProgram) -> &'static [&'static str] {
    program.facts().before
}

/// The names that can select a paid service, including when another program starts it.
pub fn paid() -> impl Iterator<Item = &'static str> {
    AiProgram::ALL
        .into_iter()
        .flat_map(|program| program.facts().paid.iter().copied())
}

/// Takes out what can cost money by use. Says whether Anthropic profiles were hidden.
/// Only `non run --keep-env` names anything to keep.
pub fn take_out_paid(command: &mut Command, keep: &[String]) -> bool {
    let mut hidden = false;
    // Provider names are chosen by the owner, so the full names aren't known at build time.
    for (name, _) in std::env::vars_os() {
        if strip_by_prefix(name.as_encoded_bytes())
            && !keep.iter().any(|kept| name == kept.as_str())
        {
            command.env_remove(name);
        }
    }
    for name in paid().filter(|name| !keep.iter().any(|kept| kept == name)) {
        if name == "ANTHROPIC_CONFIG_DIR" {
            // Any program can start Claude Code. Without this name it looks in the
            // usual folder, where a profile can take over when the sign-in ends.
            command.env(name, NO_PROFILES);
            hidden = true;
        } else {
            command.env_remove(name);
        }
    }
    hidden
}

pub fn strip_by_prefix(name: &[u8]) -> bool {
    AiProgram::ALL.iter().any(|p| {
        p.facts()
            .strip_prefixes
            .iter()
            .any(|prefix| name.starts_with(prefix.as_bytes()))
    })
}
