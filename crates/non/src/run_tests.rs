use std::ffi::OsString;
use std::path::Path;

use nonlinear_wire::{AiProgram, RunsOn};

use super::folders;

const ALL: &str = "/home/accounts";

/// What changes for a run on this account, inside of what is set already.
fn changes(
    program: Option<AiProgram>,
    folder: Option<&str>,
    set: &[(&str, &str)],
) -> Vec<(&'static str, Option<String>)> {
    let runs_on = RunsOn {
        label: Some("one".into()),
        known: true,
        program,
        folder: folder.map(Into::into),
        all: Some(ALL.into()),
    };
    let variable = |name: &str| {
        let found = set.iter().find(|(one, _)| *one == name);
        found.map(|(_, to)| OsString::from(to))
    };
    let changes = folders(Some(&runs_on), None, variable).into_iter();
    let text = |folder: &Path| folder.to_str().unwrap().to_owned();
    changes.map(|(name, to)| (name, to.map(text))).collect()
}

#[test]
fn an_account_with_a_folder_gets_it_and_nothing_that_goes_before_it() {
    let (claude, codex) = ("/home/accounts/claude-1", "/home/accounts/codex-1");
    // Beside the folder, what its program would take before the sign-in in there goes.
    let of_claude = changes(Some(AiProgram::Claude), Some(claude), &[]);
    let expected = [
        ("CLAUDE_CONFIG_DIR", Some(claude.to_owned())),
        ("CLAUDE_CODE_OAUTH_TOKEN", None),
        ("CLAUDE_CODE_OAUTH_REFRESH_TOKEN", None),
    ];
    assert_eq!(of_claude, expected);
    let of_codex = changes(Some(AiProgram::Codex), Some(codex), &[]);
    let expected = [
        ("CODEX_HOME", Some(codex.to_owned())),
        ("CODEX_ACCESS_TOKEN", None),
    ];
    assert_eq!(of_codex, expected);
    // One without a folder is the usual sign-in, wherever the owner has that.
    let theirs = [
        ("CLAUDE_CONFIG_DIR", "/home/.my-claude"),
        ("CODEX_HOME", ""),
    ];
    for program in [None, Some(AiProgram::Claude), Some(AiProgram::Antigravity)] {
        assert!(changes(program, None, &theirs).is_empty());
    }
}

/// An agent on one account can start another one that runs on another.
#[test]
fn the_account_of_the_run_around_this_one_isnt_handed_down() {
    let outer = [
        ("CLAUDE_CONFIG_DIR", "/home/accounts/claude-1"),
        ("CODEX_HOME", "/home/accounts/codex-1"),
    ];
    let gone = |name| (name, None);
    let both = [gone("CLAUDE_CONFIG_DIR"), gone("CODEX_HOME")];
    assert_eq!(changes(None, None, &outer), both);
    assert_eq!(changes(Some(AiProgram::Codex), None, &outer), both);
    let own = changes(
        Some(AiProgram::Claude),
        Some("/home/accounts/claude-2"),
        &outer,
    );
    let to = Some("/home/accounts/claude-2".to_owned());
    assert_eq!(own[..2], [("CLAUDE_CONFIG_DIR", to), gone("CODEX_HOME")]);
}
