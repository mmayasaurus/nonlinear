//! What is made of files that changed, with git as it really answers.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::os::unix::fs::symlink;
use std::time::Duration;

use tempfile::TempDir;

use super::*;

/// What was a folder can be a link by the time that git is asked, and it refuses to look
/// behind one. That must not take the other files with it.
#[test]
fn a_file_behind_a_link_spoils_nothing() {
    let dir = TempDir::new().unwrap();
    let root = dir.path().join("tree");
    let git = |args: &[&str]| {
        let mut command = std::process::Command::new("git");
        command.args(args).arg(&root);
        command.env("GIT_CONFIG_GLOBAL", "/dev/null");
        assert!(command.output().unwrap().status.success());
    };
    git(&["init", "-q"]);
    symlink(dir.path(), root.join("link")).unwrap();
    let git = Git {
        program: Path::new("git"),
        patience: Duration::from_secs(60),
        worktree: &root,
    };
    let counts = |files: &[&str]| {
        let files = files.iter().map(Into::into).collect();
        judge(&root, &git, files).unwrap().real_work
    };
    assert!(!counts(&["link/x"]));
    assert!(counts(&["link/x", "src/main.rs"]));
    // The link itself is somebody's work.
    assert!(counts(&["link"]));
}
