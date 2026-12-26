//! What is made of files that changed, with git as it really answers.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::os::unix::fs::symlink;
use std::process::Command;
use std::time::Duration;

use tempfile::TempDir;

use super::*;

/// Long enough for any computer, and never waited for when all is well.
const LONG: Duration = Duration::from_secs(60);

/// A worktree in which git ignores one folder and all logs.
struct Bench {
    root: PathBuf,
    // Last, so that everything else lets go of it first.
    dir: TempDir,
}

impl Bench {
    fn new() -> Bench {
        let dir = TempDir::new().unwrap();
        let root = dir.path().join("tree");
        fs::create_dir(&root).unwrap();
        let bench = Bench { root, dir };
        bench.git(&["init", "-q"]);
        bench.write(".gitignore", "/target/\n*.log\n");
        bench
    }

    fn git(&self, args: &[&str]) {
        let mut command = Command::new("git");
        command.arg("-C").arg(&self.root).args(args);
        command.env("GIT_CONFIG_GLOBAL", "/dev/null");
        command.env("GIT_CONFIG_SYSTEM", "/dev/null");
        for name in ["GIT_AUTHOR_NAME", "GIT_COMMITTER_NAME"] {
            command.env(name, "agent-a");
        }
        for name in ["GIT_AUTHOR_EMAIL", "GIT_COMMITTER_EMAIL"] {
            command.env(name, "agent-a@example.com");
        }
        assert!(command.output().unwrap().status.success(), "{args:?}");
    }

    fn write(&self, name: &str, text: &str) {
        let path = self.root.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    fn finds<S: AsRef<Path>>(&self, files: &[S], limit: Duration) -> Found {
        let git = Git {
            program: Path::new("git"),
            patience: LONG,
            worktree: &self.root,
        };
        let files = files.iter().map(|file| file.as_ref().to_owned());
        judge(&self.root, &git, files.collect(), limit).unwrap()
    }

    fn counts(&self, files: &[&str]) -> bool {
        self.finds(files, LONG).real_work
    }
}

/// What was a folder can be a link by the time that git is asked, and it refuses to look
/// behind one. That must not take the other files with it.
#[test]
fn a_file_behind_a_link_spoils_nothing() {
    let b = Bench::new();
    symlink(b.dir.path(), b.root.join("link")).unwrap();
    assert!(!b.counts(&["link/x"]));
    assert!(b.counts(&["link/x", "src/main.rs"]));
    // The link itself is somebody's work.
    assert!(b.counts(&["link"]));
}

/// Work in another repository or worktree is somebody else's. But not everything that is
/// called `.git` makes one, and git itself takes no notice of the rest.
#[test]
fn only_a_real_repository_is_another_one() {
    let b = Bench::new();
    let (inner, linked) = (b.root.join("inner"), b.root.join("linked"));
    b.git(&["commit", "-q", "--allow-empty", "-m", "one"]);
    b.git(&["init", "-q", "inner"]);
    b.git(&["worktree", "add", "-q", "worktree", "-b", "another"]);
    fs::create_dir(&linked).unwrap();
    symlink(inner.join(".git"), linked.join(".git")).unwrap();
    b.write("relative/.git", "gitdir: ../inner/.git");
    for another in ["inner", "worktree", "linked", "relative"] {
        let found = b.finds(&[format!("{another}/src/x.rs")], LONG);
        assert!(!found.real_work, "{another}");
        assert_eq!(found.apart, [Path::new(another)]);
    }

    b.write("file/.git", "nothing of git's");
    b.write("empty-file/.git", "");
    b.write("leads-nowhere/.git", "gitdir: ../nowhere\n");
    fs::create_dir_all(b.root.join("folder/.git")).unwrap();
    fs::create_dir(b.root.join("broken-link")).unwrap();
    symlink("nowhere", b.root.join("broken-link/.git")).unwrap();
    // Nobody may wait for what never comes.
    fs::create_dir(b.root.join("pipe")).unwrap();
    let pipe = Command::new("mkfifo")
        .arg(b.root.join("pipe/.git"))
        .status();
    assert!(pipe.unwrap().success());
    for stray in [
        "file",
        "empty-file",
        "leads-nowhere",
        "folder",
        "broken-link",
        "pipe",
    ] {
        let found = b.finds(&[format!("{stray}/src/x.rs")], LONG);
        assert!(found.real_work, "{stray}");
        assert_eq!(found.apart, [] as [PathBuf; 0]);
    }
}

/// A rule for names alone leaves no folder out, so all of them have to be looked at.
#[test]
fn a_file_that_git_keeps_is_found_behind_many_that_it_ignores() {
    let b = Bench::new();
    b.write("z/work.log", "one");
    b.git(&["add", "-f", "z/work.log"]);
    for count in [FEW - 1, FEW, FEW + 10, 20 * FEW] {
        let mut files: Vec<String> = (0..count).map(|number| format!("{number}/x.log")).collect();
        let found = b.finds(&files, LONG);
        assert!(!found.real_work && !found.unclear, "{count}");
        assert_eq!(found.apart, [] as [PathBuf; 0]);
        files.push("z/work.log".into());
        assert!(b.finds(&files, LONG).real_work, "{count}");
    }
}

/// In a repository with very many files that takes git long.
#[test]
fn what_there_was_no_time_for_is_not_taken_for_nothing() {
    let b = Bench::new();
    let names = |folder: &str, end: &str| -> Vec<String> {
        let names = (0..10 * FEW).map(|number| format!("{folder}/{number}/x{end}"));
        names.collect()
    };
    let found = b.finds(&names("src", ".log"), Duration::ZERO);
    assert!(!found.real_work && found.unclear);
    // The first few are always looked at, and if those are all, nothing is left.
    let found = b.finds(&names("src", ".log")[..FEW], Duration::ZERO);
    assert!(!found.real_work && !found.unclear);
    // So is the folder that they are in, if git ignores that.
    let found = b.finds(&names("target", ".o"), Duration::ZERO);
    assert!(!found.real_work && !found.unclear);
    assert_eq!(found.apart, [Path::new("target")]);
}
