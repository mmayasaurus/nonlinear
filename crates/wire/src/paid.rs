//! What makes an agent program cost money by use. Whoever starts one takes this out of its
//! environment first: `non run` for an agent, and the server when it only asks a program
//! how it is signed in.

use std::process::Command;

use crate::AiProgram;

/// Keys that are paid for by use, and what else goes before the sign-in of the owner's
/// plan, by whose program reads it. A token that belongs to a plan stays.
pub const PAID: [(&str, &[&str]); 3] = [
    (
        "Claude Code",
        &[
            "ANTHROPIC_API_KEY",
            "ANTHROPIC_AUTH_TOKEN",
            "ANTHROPIC_BASE_URL",
            "ANTHROPIC_CUSTOM_HEADERS",
            "ANTHROPIC_PROFILE",
            "ANTHROPIC_CONFIG_DIR",
            "ANTHROPIC_FEDERATION_RULE_ID",
            "ANTHROPIC_AWS_API_KEY",
            "ANTHROPIC_FOUNDRY_API_KEY",
            "ANTHROPIC_FOUNDRY_AUTH_TOKEN",
            "AWS_BEARER_TOKEN_BEDROCK",
            "CLAUDE_CODE_USE_ANTHROPIC_AWS",
            "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
            "CLAUDE_CODE_USE_BEDROCK",
            "CLAUDE_CODE_USE_FOUNDRY",
            "CLAUDE_CODE_USE_MANTLE",
            "CLAUDE_CODE_USE_VERTEX",
        ],
    ),
    (
        "Codex",
        &[
            "OPENAI_API_KEY",
            "CODEX_API_KEY",
            "OPENAI_FEDERATION_RULE_ID",
        ],
    ),
    (
        "Google's programs",
        &[
            "GEMINI_API_KEY",
            "GOOGLE_API_KEY",
            "GOOGLE_GEMINI_BASE_URL",
            "CODE_ASSIST_ENDPOINT",
            "GOOGLE_GENAI_USE_VERTEXAI",
            "GOOGLE_GENAI_USE_ENTERPRISE",
            "AGY_ADC_AUTH",
        ],
    ),
];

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
    match program {
        AiProgram::Claude => &["CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_OAUTH_REFRESH_TOKEN"],
        AiProgram::Codex => &["CODEX_ACCESS_TOKEN"],
        AiProgram::Antigravity => &[],
    }
}

/// The names of all variables in `PAID`.
pub fn paid() -> impl Iterator<Item = &'static str> {
    PAID.iter().flat_map(|(_, names)| names.iter().copied())
}

/// Takes out what can cost money by use. Says whether Anthropic profiles were hidden.
/// Only `non run --keep-env` names anything to keep.
pub fn take_out_paid(command: &mut Command, program: Option<AiProgram>, keep: &[String]) -> bool {
    let mut hidden = false;
    for name in paid().filter(|name| !keep.iter().any(|kept| kept == name)) {
        if program == Some(AiProgram::Claude) && name == "ANTHROPIC_CONFIG_DIR" {
            // Without this name Claude Code looks in the usual folder. A federated profile
            // goes before the plan, and another can take over when the sign-in ends.
            // Nobody running it can put a profile in the Mac's empty folder by mistake.
            command.env(name, "/var/empty");
            hidden = true;
        } else {
            command.env_remove(name);
        }
    }
    hidden
}
