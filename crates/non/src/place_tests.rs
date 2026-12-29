use std::env;
use std::ffi::{OsStr, OsString};
use std::fs::{self, Permissions};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::process::Command;

use tempfile::TempDir;

use super::{hook_in, place_in};

fn nothing(_: &str) -> Option<OsString> {
    None
}

fn worktree(folder: &Path) -> Option<PathBuf> {
    place_in(folder, nothing, false).unwrap().worktree
}

/// Runs the real git, without anything that the person here has set up for it.
pub(crate) fn git(folder: &Path, words: &[&str]) -> Result<String, String> {
    let output = Command::new("git")
        .env_clear()
        .env("PATH", env::var_os("PATH").unwrap())
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .args(["-c", "user.name=test", "-c", "user.email=test"])
        .args(["-c", "protocol.file.allow=always"])
        .args(words)
        .current_dir(folder)
        .output()
        .unwrap();
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).into_owned());
    }
    Ok(String::from_utf8(output.stdout).unwrap())
}

/// A new folder in another one, by its real path.
pub(crate) fn folder(within: &Path, name: &str) -> PathBuf {
    let folder = within.canonicalize().unwrap().join(name);
    fs::create_dir_all(&folder).unwrap();
    folder
}

/// A repository with something in it, in a new folder.
pub(crate) fn repository(within: &Path, name: &str) -> PathBuf {
    let top = folder(within, name);
    git(&top, &["init", "--quiet"]).unwrap();
    git(&top, &["commit", "--quiet", "--allow-empty", "-m", "One"]).unwrap();
    top
}

#[test]
fn the_folder_is_the_real_one() {
    let dir = TempDir::new().unwrap();
    let top = repository(dir.path(), "a repository");
    let inside = folder(&top, "inside");
    let link = dir.path().join("link");
    symlink(&inside, &link).unwrap();
    let place = place_in(&link, nothing, false).unwrap();
    assert_eq!(place.folder, inside);
    assert_eq!(place.worktree, Some(top));
    assert_eq!((place.program.as_str(), place.session), ("non", None));
}

#[test]
fn the_program_says_what_it_is_and_which_run() {
    let dir = TempDir::new().unwrap();
    let set = |name: &str| match name {
        "NONLINEAR_PROGRAM" => Some("a program".into()),
        "NONLINEAR_SESSION" => Some("run-1".into()),
        _ => None,
    };
    let place = place_in(dir.path(), set, false).unwrap();
    assert_eq!(place.program, "a program");
    assert_eq!(place.session.as_deref(), Some("run-1"));
    let place = place_in(dir.path(), |_| Some("".into()), false).unwrap();
    assert_eq!((place.program.as_str(), place.session), ("non", None));
    for name in [
        "NONLINEAR_PROGRAM",
        "NONLINEAR_SESSION",
        "CLAUDE_CODE_SESSION_ID",
        "CODEX_SESSION_ID",
        "CODEX_THREAD_ID",
    ] {
        let odd = |asked: &str| (asked == name).then(|| OsStr::from_bytes(b"\xff").to_owned());
        let why = place_in(dir.path(), odd, false).unwrap_err();
        assert!(why.contains(name), "{why}");
    }
}

#[test]
fn the_programs_own_name_for_the_run_goes_along() {
    let dir = TempDir::new().unwrap();
    let said = |set: &[(&str, &str)]| {
        let find = |name: &str| set.iter().find(|(there, _)| *there == name);
        let place = place_in(
            dir.path(),
            |name| find(name).map(|(_, value)| value.into()),
            false,
        )
        .unwrap();
        (place.program, place.session, place.program_run)
    };
    let some = |name: &str| Some(name.to_owned());
    let own = ("CLAUDE_CODE_SESSION_ID", "run-1");
    let named = ("NONLINEAR_SESSION", "wrapper-1");
    let program = ("NONLINEAR_PROGRAM", "a program");
    assert_eq!(said(&[own]), ("claude".into(), some("run-1"), None));
    let both = ("a program".into(), some("wrapper-1"), some("run-1"));
    assert_eq!(said(&[own, named, program]), both);
    let only = ("a program".into(), some("wrapper-1"), None);
    assert_eq!(said(&[named, program]), only);
    // Alone it isn't used. Nobody has seen yet that it is the same as in the hooks.
    let codex = ("CODEX_SESSION_ID", "run-1");
    assert_eq!(said(&[codex]), ("non".into(), None, None));
}

/// What a program puts into the environment of everything it starts, over what it got.
fn started_by(program: (&str, &str), around: &[(String, String)]) -> Vec<(String, String)> {
    let (name, id) = program;
    let own: &[&str] = match name {
        "claude" => &["CLAUDE_CODE_SESSION_ID"],
        _ => &["CODEX_SESSION_ID", "CODEX_THREAD_ID"],
    };
    let mut all = around.to_vec();
    all.retain(|(there, _)| !own.contains(&there.as_str()));
    all.extend(own.iter().map(|one| ((*one).to_owned(), id.to_owned())));
    all
}

#[test]
fn a_program_inside_another_one_never_has_its_name() {
    let dir = TempDir::new().unwrap();
    let find = |set: &[(String, String)], name: &str| {
        let found = set.iter().find(|(there, _)| there == name);
        found.map(|(_, value)| OsString::from(value))
    };
    let (outer_claude, outer_codex) = (("claude", "c-1"), ("codex", "x-1"));
    let (claude, codex) = (("claude", "c-2"), ("codex", "x-2"));
    for wrapped in [false, true] {
        let wrapper = ("NONLINEAR_SESSION".to_owned(), "wrapper-1".to_owned());
        let nothing: Vec<_> = wrapped.then_some(wrapper).into_iter().collect();
        for programs in [
            &[outer_claude, codex][..],
            &[outer_codex, claude],
            &[outer_claude, claude],
            &[outer_claude, codex, ("claude", "c-3")],
            &[outer_codex, claude, ("codex", "x-3")],
        ] {
            let mut around = nothing.clone();
            let mut names = Vec::new();
            for (at, program) in programs.iter().enumerate() {
                let hook = |name: &str| find(&around, name);
                let hook = hook_in(dir.path(), program.0, program.1, hook).unwrap();
                let within = started_by(*program, &around);
                let command = |name: &str| find(&within, name);
                let command = place_in(dir.path(), command, false).unwrap();
                let name = (hook.session, hook.program_run);
                let typed = (command.session, command.program_run);
                // A Codex that nobody started says nothing about itself in its commands.
                if (at, program.0) == (0, "codex") {
                    assert_eq!(typed, (nothing.first().map(|(_, run)| run.clone()), None));
                } else {
                    // Or it would be refused in its own run.
                    assert_eq!(typed, name, "{programs:?}: {program:?}");
                }
                assert!(!names.contains(&name), "{programs:?}: {name:?}");
                assert!(!names.contains(&typed), "{programs:?}: {typed:?}");
                names.push(name);
                around = within;
            }
        }
    }
    // An older Codex has only one of the two.
    let set = |name: &str| match name {
        "CLAUDE_CODE_SESSION_ID" => Some("c-1".into()),
        "CODEX_THREAD_ID" => Some("x-1".into()),
        _ => None,
    };
    let place = place_in(dir.path(), set, false).unwrap();
    assert_eq!(place.session.as_deref(), Some("c-1+x-1"));
}

#[test]
fn a_folder_that_is_gone_is_said_in_words() {
    let dir = TempDir::new().unwrap();
    let why = place_in(&dir.path().join("gone"), nothing, false).unwrap_err();
    assert!(why.contains("folder"), "{why}");
}

#[test]
fn the_worktree_is_the_one_that_git_says() {
    let dir = TempDir::new().unwrap();
    let top = repository(dir.path(), "one");
    // Another worktree of it, inside it as many have it, and one beside it.
    for path in [".worktrees/two", "../three"] {
        git(&top, &["worktree", "add", "--quiet", "--detach", path]).unwrap();
    }
    // Another repository in it, and one that is a part of it.
    let within = repository(&top, "within");
    let whole = top.to_str().unwrap();
    let beside = repository(dir.path(), "beside");
    git(&beside, &["submodule", "--quiet", "add", whole, "part"]).unwrap();

    let two = top.join(".worktrees/two");
    let three = dir.path().canonicalize().unwrap().join("three");
    let part = beside.join("part");
    for at in [&top, &two, &three, &within, &beside, &part] {
        for asked in [at.clone(), folder(at, "a/b")] {
            let said = git(&asked, &["rev-parse", "--show-toplevel"]).unwrap();
            assert_eq!(Path::new(said.trim_end()), at, "{asked:?}");
            assert_eq!(worktree(&asked).as_ref(), Some(at), "{asked:?}");
        }
    }
    // Between the two worktrees it is still the first one.
    assert_eq!(worktree(&top.join(".worktrees")), Some(top));

    let outside = folder(dir.path(), "outside");
    git(&outside, &["rev-parse", "--show-toplevel"]).unwrap_err();
    assert_eq!(worktree(&outside), None);
}

#[test]
fn the_worktree_stays_the_same_whatever_is_wrong_with_git() {
    let dir = TempDir::new().unwrap();
    let top = repository(dir.path(), "one");
    let inside = folder(&top, "inside");
    let same = |what: &str| {
        for asked in [&top, &inside] {
            assert_eq!(worktree(asked).as_ref(), Some(&top), "{what}");
        }
    };
    same("nothing");
    let config = top.join(".git/config");
    fs::write(&config, "[broken\n").unwrap();
    git(&inside, &["rev-parse", "--show-toplevel"]).unwrap_err();
    same("a configuration that makes no sense");
    fs::set_permissions(&config, Permissions::from_mode(0o000)).unwrap();
    same("a configuration that can't be opened");
    fs::set_permissions(top.join(".git"), Permissions::from_mode(0o000)).unwrap();
    same("a folder of git's that can't be opened");
    fs::set_permissions(top.join(".git"), Permissions::from_mode(0o700)).unwrap();
}

#[test]
fn where_git_says_something_else_it_is_still_one_answer() {
    let dir = TempDir::new().unwrap();
    let top = repository(dir.path(), "one");
    // Git has no work tree here, and these are in the one around it.
    assert_eq!(worktree(&top.join(".git")), Some(top.clone()));
    assert_eq!(worktree(&top.join(".git/hooks")), Some(top.clone()));
    // Nor here, where a folder only leads to a repository.
    let around = folder(dir.path(), "around");
    git(&around, &["init", "--quiet", "--bare", ".bare"]).unwrap();
    fs::write(around.join(".git"), "gitdir: ./.bare\n").unwrap();
    assert_eq!(worktree(&folder(&around, "notes")), Some(around));
    // For git these two aren't there.
    let empty = folder(&top, "empty");
    fs::create_dir(empty.join(".git")).unwrap();
    assert_eq!(worktree(&empty), Some(empty));
    let away = folder(&top, "away");
    symlink(dir.path().join("not there now"), away.join(".git")).unwrap();
    assert_eq!(worktree(&away), Some(away));
}
