use std::ffi::OsString;
use std::fs;
use std::time::Duration;

use nonlinear_wire::{AiProgram, FolderId, Place, RunsOn};
use tempfile::TempDir;

use super::{Trouble, asked_for, folders, sign_on};
use crate::client::Client;
use crate::follow::Follow;
use crate::identity::{Named, Source};

const ALL: &str = "/home/accounts";

/// What changes for a run on this account, inside of what is set already.
fn changes(
    program: Option<AiProgram>,
    folder: Option<&str>,
    set: &[(&str, &str)],
) -> Vec<(String, Option<String>)> {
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
    let text = |to: OsString| to.into_string().unwrap();
    changes.map(|(name, to)| (name, to.map(text))).collect()
}

fn to(name: &str, folder: &str) -> (String, Option<String>) {
    (name.to_owned(), Some(folder.to_owned()))
}

fn gone(name: &str) -> (String, Option<String>) {
    (name.to_owned(), None)
}

#[test]
fn an_account_with_a_folder_gets_it_and_nothing_that_goes_before_it() {
    let (claude, codex) = ("/home/accounts/claude-1", "/home/accounts/codex-1");
    // Beside the folder, what its program would take before the sign-in in there goes.
    let of_claude = changes(Some(AiProgram::Claude), Some(claude), &[]);
    let expected = [
        to("CLAUDE_CONFIG_DIR", claude),
        gone("CLAUDE_CODE_OAUTH_TOKEN"),
        gone("CLAUDE_CODE_OAUTH_REFRESH_TOKEN"),
    ];
    assert_eq!(of_claude, expected);
    let of_codex = changes(Some(AiProgram::Codex), Some(codex), &[]);
    let expected = [to("CODEX_HOME", codex), gone("CODEX_ACCESS_TOKEN")];
    assert_eq!(of_codex, expected);
    for program in [AiProgram::Grok, AiProgram::Kimi, AiProgram::Dsh] {
        let own = "/home/accounts/one";
        let mut expected = vec![to(program.folder_variable().unwrap(), own)];
        expected.extend(program.facts().before.iter().map(|name| gone(name)));
        assert_eq!(changes(Some(program), Some(own), &[]), expected);
    }
    // One without a folder is the usual sign-in, wherever the owner has that.
    let theirs = [
        ("CLAUDE_CONFIG_DIR", "/home/.my-claude"),
        ("CODEX_HOME", ""),
    ];
    for program in [None, Some(AiProgram::Claude), Some(AiProgram::Antigravity)] {
        assert!(changes(program, None, &theirs).is_empty());
    }
}

#[test]
fn the_model_that_the_command_asks_for_is_known() {
    let says = |command: &str| {
        let words: Vec<String> = command.split(' ').map(str::to_owned).collect();
        let with = asked_for(&words[0], &words[1..]).unwrap_or_default();
        (with.model, with.effort)
    };
    let both = |model: &str, effort: &str| (Some(model.to_owned()), Some(effort.to_owned()));
    for command in [
        "claude --model opus -p --effort high Go",
        "claude --effort=high --model=sonnet --model=opus",
        "codex exec -m opus -c model_reasoning_effort=\"high\" -c a=b",
        "codex --config model=opus --config model_reasoning_effort=high",
        "codex -c model='opus' -c model_reasoning_effort='high'",
        "agy --model opus --effort high",
    ] {
        assert_eq!(says(command), both("opus", "high"), "{command}");
    }
    for command in [
        "claude -p -- --model opus",
        "claude --model",
        "claude --model= --effort=",
        "codex -c model",
        "codex -c model=''",
        "sh --model opus",
    ] {
        assert_eq!(says(command), (None, None), "{command}");
    }
}

/// An agent on one account can start another one that runs on another.
#[test]
fn the_account_of_the_run_around_this_one_isnt_handed_down() {
    let outer = [
        ("CLAUDE_CONFIG_DIR", "/home/accounts/claude-1"),
        ("CODEX_HOME", "/home/accounts/codex-1"),
    ];
    let both = [gone("CLAUDE_CONFIG_DIR"), gone("CODEX_HOME")];
    assert_eq!(changes(None, None, &outer), both);
    assert_eq!(changes(Some(AiProgram::Codex), None, &outer), both);
    let own = changes(
        Some(AiProgram::Claude),
        Some("/home/accounts/claude-2"),
        &outer,
    );
    let claude = to("CLAUDE_CONFIG_DIR", "/home/accounts/claude-2");
    assert_eq!(own[..2], [claude, gone("CODEX_HOME")]);
}

/// However many accounts are between them, the owner's own folder is found again.
#[test]
fn the_owners_own_folder_comes_back_after_the_account() {
    const KEPT: &str = "NONLINEAR_USUAL_CODEX_HOME";
    let (one, two) = ("/home/accounts/codex-1", "/home/accounts/codex-2");
    let codex = Some(AiProgram::Codex);
    let theirs = [("CODEX_HOME", "/custom/codex")];
    let first = [to("CODEX_HOME", one), to(KEPT, "/custom/codex")];
    assert_eq!(changes(codex, Some(one), &theirs)[..2], first);
    let inside = [("CODEX_HOME", one), (KEPT, "/custom/codex")];
    let second = [to("CODEX_HOME", two), gone("CODEX_ACCESS_TOKEN")];
    assert_eq!(changes(codex, Some(two), &inside), second);
    // On the usual sign-in, for whichever program, there is nothing to keep any more.
    let back = [to("CODEX_HOME", "/custom/codex"), gone(KEPT)];
    for program in [None, codex, Some(AiProgram::Claude)] {
        assert_eq!(changes(program, None, &inside), back);
    }
    // What was set inside of the run counts, and an old word about it doesn't.
    let newer = [("CODEX_HOME", "/newer"), (KEPT, "/custom/codex")];
    assert_eq!(changes(None, None, &newer), [gone(KEPT)]);
    let none = [(KEPT, "/custom/codex")];
    let first = [to("CODEX_HOME", one), gone(KEPT)];
    assert_eq!(changes(codex, Some(one), &none)[..2], first);
    // Beside the accounts, however somebody writes that.
    let beside = [("CODEX_HOME", "/home/accounts/../my-codex")];
    let first = [
        to("CODEX_HOME", one),
        to(KEPT, "/home/accounts/../my-codex"),
    ];
    assert_eq!(changes(codex, Some(one), &beside)[..2], first);
    assert!(changes(None, None, &beside).is_empty());
    // An account's folder is never the owner's own.
    let odd = [("CODEX_HOME", one), (KEPT, two)];
    let away = [gone("CODEX_HOME"), gone(KEPT)];
    assert_eq!(changes(None, None, &odd), away);
}

/// The owner's yes came from this data folder. A look for the key that takes too long mustn't
/// lose which one that was: without it nobody would see that there is another one by now.
#[test]
fn a_start_that_is_late_still_knows_the_data_folder_of_the_yes() {
    let dir = TempDir::new().unwrap();
    fs::write(dir.path().join("nonlinear.lock"), "").unwrap();
    let folder = FolderId::of(dir.path()).unwrap();
    let mut client = Client::hurried(dir.path().into(), Duration::ZERO);
    client.folder = Some(folder);
    let named = Named {
        name: "agent-a".into(),
        source: Source::File("/work/.fleet-agent".into()),
    };
    let mut follow = Follow::new(&Place {
        program: "test".into(),
        folder: "/work".into(),
        worktree: None,
        session: Some("run-1".into()),
        program_run: None,
        settings: None,
    });
    let signed = sign_on(client, &named, &mut follow, Duration::ZERO, &mut None);
    assert!(matches!(signed, Err(Trouble::Later(_))));
    assert_eq!(follow.folder, Some(folder));
}

/// The old lock has gone and the next server hasn't written its file yet.
#[test]
fn a_change_seen_while_looking_for_the_key_calls_for_a_new_answer() {
    let dir = TempDir::new().unwrap();
    let lock = dir.path().join("nonlinear.lock");
    fs::write(&lock, "").unwrap();
    let most = Duration::from_secs(60);
    let mut client = Client::hurried(dir.path().into(), most);
    client.folder = Some(FolderId::of(dir.path()).unwrap());
    fs::rename(lock, dir.path().join("old")).unwrap();
    let named = Named {
        name: "agent-a".into(),
        source: Source::File(dir.path().join(".fleet-agent")),
    };
    let place = crate::place::of_a_hook(dir.path(), "test", "run-1").unwrap();
    let signed = sign_on(client, &named, &mut Follow::new(&place), most, &mut None);
    assert!(matches!(signed, Err(Trouble::Changed)));
}
