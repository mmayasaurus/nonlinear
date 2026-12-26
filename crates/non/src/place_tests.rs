use std::ffi::{OsStr, OsString};
use std::fs::{self, Permissions};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

use tempfile::TempDir;

use super::{PATIENCE, Unsure, place_in, worktree};

const GIT: &str = "git";

/// How long a test waits that isn't about waiting. A Mac with a lot to do can take
/// seconds to start a program that it hasn't seen before.
const ENOUGH: Duration = Duration::from_secs(60);

fn nothing(_: &str) -> Option<OsString> {
    None
}

/// A git repository with a folder in it, by their real paths.
fn repository() -> (TempDir, PathBuf, PathBuf) {
    let dir = TempDir::new().unwrap();
    let top = dir.path().canonicalize().unwrap().join("a repository");
    let inside = top.join("inside");
    fs::create_dir_all(&inside).unwrap();
    let mut git = Command::new(GIT);
    git.args(["init", "--quiet"]).current_dir(&top);
    for name in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"] {
        git.env_remove(name);
    }
    assert!(git.status().unwrap().success());
    (dir, top, inside)
}

/// A program in git's place.
fn instead_of_git(dir: &Path, script: &str) -> PathBuf {
    let path = dir.join("instead");
    fs::write(&path, format!("#!/bin/sh\n{script}\n")).unwrap();
    fs::set_permissions(&path, Permissions::from_mode(0o700)).unwrap();
    path
}

#[test]
fn the_folder_is_the_real_one() {
    let (dir, top, inside) = repository();
    let link = dir.path().join("link");
    symlink(&inside, &link).unwrap();
    let place = place_in(&link, nothing, ENOUGH).unwrap().place;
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
    let place = place_in(dir.path(), set, ENOUGH).unwrap().place;
    assert_eq!(place.program, "a program");
    assert_eq!(place.session.as_deref(), Some("run-1"));
    let place = place_in(dir.path(), |_| Some("".into()), ENOUGH)
        .unwrap()
        .place;
    assert_eq!((place.program.as_str(), place.session), ("non", None));
    let odd = |_: &str| Some(OsStr::from_bytes(b"\xff").to_owned());
    let why = place_in(dir.path(), odd, ENOUGH).unwrap_err();
    assert!(why.contains("NONLINEAR_PROGRAM"), "{why}");
}

#[test]
fn a_folder_that_is_gone_is_said_in_words() {
    let dir = TempDir::new().unwrap();
    let why = place_in(&dir.path().join("gone"), nothing, ENOUGH).unwrap_err();
    assert!(why.contains("folder"), "{why}");
}

#[test]
fn without_a_repository_or_without_git_there_is_no_worktree() {
    let dir = TempDir::new().unwrap();
    let no_git = dir.path().join("no git");
    assert_eq!(worktree(OsStr::new(GIT), dir.path(), ENOUGH), Ok(None));
    let (_dir, top, _) = repository();
    assert_eq!(worktree(no_git.as_os_str(), &top, ENOUGH), Ok(None));
    // It says something and fails.
    let failing = instead_of_git(dir.path(), "echo /somewhere; exit 128");
    assert_eq!(worktree(failing.as_os_str(), &top, ENOUGH), Ok(None));
}

#[test]
fn what_git_was_told_about_another_repository_doesnt_count() {
    let dir = TempDir::new().unwrap();
    // Says which of the three it got to see.
    let telling = instead_of_git(
        dir.path(),
        r#"printf '/%s%s%s\n' "$GIT_DIR" "$GIT_WORK_TREE" "$GIT_INDEX_FILE""#,
    );
    let me = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "place::place_tests::says_what_git_sees",
            "--nocapture",
        ])
        .env("TEST_GIT", &telling)
        .env("GIT_DIR", "one")
        .env("GIT_WORK_TREE", "two")
        .env("GIT_INDEX_FILE", "three")
        .output()
        .unwrap();
    let said = String::from_utf8(me.stdout).unwrap();
    assert!(said.contains("seen: Ok(Some(\"/\"))"), "{said}");
}

/// Only does something for the test above, which starts it with an environment of
/// its own.
#[test]
fn says_what_git_sees() {
    if let Some(git) = std::env::var_os("TEST_GIT") {
        println!("seen: {:?}", worktree(&git, Path::new("/"), ENOUGH));
    }
}

#[test]
fn nobody_waits_long_for_git() {
    let dir = TempDir::new().unwrap();
    let short = Duration::from_millis(200);
    for script in [
        "exec sleep 30",
        "echo /x; exec 1>&-; exec sleep 30",
        "sleep 30 & wait",
    ] {
        let slow = instead_of_git(dir.path(), script);
        let since = Instant::now();
        assert_eq!(
            worktree(slow.as_os_str(), dir.path(), short),
            Err(Unsure::Late)
        );
        assert!(since.elapsed() < Duration::from_secs(15), "{script}");
    }
    assert_eq!(PATIENCE, Duration::from_secs(5));
}

#[test]
fn a_line_break_in_the_name_of_a_folder_stays() {
    let dir = TempDir::new().unwrap();
    let odd = instead_of_git(dir.path(), r"printf '/one\ntwo\n\n'");
    let found = worktree(odd.as_os_str(), dir.path(), ENOUGH);
    assert_eq!(found, Ok(Some("/one\ntwo\n".into())));
}

#[test]
fn only_a_git_that_isnt_there_is_none() {
    let dir = TempDir::new().unwrap();
    // It is there, and nobody may start it.
    let locked = instead_of_git(dir.path(), "echo /somewhere");
    fs::set_permissions(&locked, Permissions::from_mode(0o600)).unwrap();
    let found = worktree(locked.as_os_str(), dir.path(), ENOUGH);
    assert!(matches!(found, Err(Unsure::NotStarted(_))), "{found:?}");
    // Somebody ended it before it could say anything.
    let ended = instead_of_git(dir.path(), "kill -9 $$");
    let found = worktree(ended.as_os_str(), dir.path(), ENOUGH);
    assert_eq!(found, Err(Unsure::Ended));
}
