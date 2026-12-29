use std::fs;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, mpsc};
use std::time::Duration;

use serde_json::{Value, json};
use tempfile::TempDir;

use super::{InFile, begin, look_for, repository_at};
use crate::client::Client;
use crate::fake::{Answer, Fake};
use crate::identity::{Named, Source};
use crate::place::place_tests::{folder, git, repository};

/// A repository with worktrees of its own: beside it, and in it.
fn with_worktrees(within: &Path) -> (PathBuf, [PathBuf; 2]) {
    let top = repository(within, "top");
    for path in ["../beside", "inside/two"] {
        git(&top, &["worktree", "add", "--quiet", "--detach", path]).unwrap();
    }
    let within = within.canonicalize().unwrap();
    let trees = [within.join("beside"), top.join("inside/two")];
    (top, trees)
}

#[test]
fn all_worktrees_of_a_repository_say_the_same() {
    let dir = TempDir::new().unwrap();
    let (top, trees) = with_worktrees(dir.path());
    let repo = Some(top.join(".git"));
    assert_eq!(repository_at(&top), repo);
    for tree in &trees {
        assert_eq!(repository_at(tree), repo, "{tree:?}");
        // Only the top. What is below can be the file of anybody.
        assert_eq!(repository_at(&folder(tree, "below")), None);
    }
    // Of one without a first worktree too.
    let bare = folder(dir.path(), "bare");
    git(&bare, &["clone", "--quiet", "--bare", "../top", ".bare"]).unwrap();
    git(
        &bare.join(".bare"),
        &["worktree", "add", "--quiet", "../one"],
    )
    .unwrap();
    assert_eq!(repository_at(&bare.join("one")), Some(bare.join(".bare")));
    // Newer versions of git can say where they are by a path from there.
    let relative = "worktree.useRelativePaths=true";
    let made = [
        "-c", relative, "worktree", "add", "--quiet", "--detach", "../moves",
    ];
    git(&top, &made).unwrap();
    let moves = top.parent().unwrap().join("moves");
    assert_eq!(repository_at(&moves), repo);
    // Another repository, and a clone, are others.
    let other = repository(dir.path(), "other");
    assert_eq!(repository_at(&other), Some(other.join(".git")));
}

/// What somebody else's files say of themselves is nothing that anybody goes by.
#[test]
fn nobody_can_say_that_a_folder_belongs_to_a_repository_that_doesnt_say_so() {
    let dir = TempDir::new().unwrap();
    let (top, [beside, _]) = with_worktrees(dir.path());
    let pointer = fs::read_to_string(beside.join(".git")).unwrap();
    // The file of a worktree in another folder, as an archive or a copy brings it along.
    let copy = folder(dir.path(), "copy");
    fs::write(copy.join(".git"), &pointer).unwrap();
    assert_eq!(repository_at(&copy), None);
    // Or one that leads right to the repository, or to a folder that it has made up.
    let repo = top.join(".git");
    fs::write(copy.join(".git"), format!("gitdir: {}\n", repo.display())).unwrap();
    assert_eq!(repository_at(&copy), None);
    let made_up = folder(&copy, "worktrees/one");
    fs::write(made_up.join("HEAD"), "ref: refs/heads/main\n").unwrap();
    fs::write(made_up.join("commondir"), format!("{}\n", repo.display())).unwrap();
    let back = copy.join(".git").display().to_string();
    fs::write(made_up.join("gitdir"), format!("{back}\n")).unwrap();
    fs::write(copy.join(".git"), "gitdir: worktrees/one\n").unwrap();
    assert_eq!(repository_at(&copy), None);
    // Or a link.
    for to in [&repo, &beside.join(".git")] {
        fs::remove_file(copy.join(".git")).unwrap();
        symlink(to, copy.join(".git")).unwrap();
        assert_eq!(repository_at(&copy), None, "{to:?}");
    }
    // The worktree itself is still one.
    assert_eq!(repository_at(&beside), Some(repo));
}

#[test]
fn what_is_no_repository_of_its_own_says_nothing() {
    let dir = TempDir::new().unwrap();
    let plain = folder(dir.path(), "plain");
    assert_eq!(repository_at(&plain), None);
    assert_eq!(repository_at(&plain.join("gone")), None);
    for said in ["", "gitdir: \n", "gitdir: nowhere\n", "something else\n"] {
        fs::write(plain.join(".git"), said).unwrap();
        assert_eq!(repository_at(&plain), None, "{said:?}");
    }
    let empty = folder(dir.path(), "empty");
    folder(&empty, ".git");
    assert_eq!(repository_at(&empty), None);
    // A part of another repository has no worktrees that anybody would start in.
    let (top, _) = with_worktrees(dir.path());
    let around = repository(dir.path(), "around");
    let whole = top.to_str().unwrap();
    git(&around, &["submodule", "--quiet", "add", whole, "part"]).unwrap();
    assert_eq!(repository_at(&around.join("part")), None);
}

#[test]
fn a_command_gives_git_longer_than_a_hook_and_tests_can_allow_more() {
    let allowed = crate::hook::longest(Duration::ZERO, "NON_TEST_LONGEST");
    assert_eq!(look_for(false), Duration::from_millis(1500).max(allowed));
    assert_eq!(look_for(true), Duration::from_millis(250).max(allowed));
}

/// A pipe wouldn't wait here: looking at it doesn't open it, and line_in skips it.
#[test]
fn a_slow_repository_leaves_the_question_for_the_folder_alone() {
    let path = Path::new("/work/.fleet-agent");
    let named = Named {
        name: "agent-a".into(),
        source: Source::File(path.into()),
    };
    let (release, wait) = mpsc::channel::<()>();
    let file = InFile::from_file(&named, Duration::from_millis(50), move |folder| {
        let _ = wait.recv();
        Some(folder.join(".git"))
    })
    .unwrap();
    assert_eq!(file.repo, None);
    assert_eq!(file.path(), path);
    assert_eq!(file.name, "agent-a");
    // Another tool in the same folder mustn't leave a second thread behind.
    let again = InFile::from_file(&named, Duration::from_secs(60), |folder| {
        Some(folder.join(".git"))
    })
    .unwrap();
    assert_eq!(again.repo, None);
    // Both calls must tell the server that git could still say which repository it is.
    let home = TempDir::new().unwrap();
    fs::write(home.path().join("read.key"), "read").unwrap();
    let fake = Fake::on(home.path(), |_| Answer::ok(json!("no")));
    let mut client = Client::new(home.path().into());
    client.sign_in(None, Duration::from_secs(60)).unwrap();
    let place = crate::place::of_a_hook(home.path(), "test", "run-1").unwrap();
    let plain = InFile::of(&Named {
        name: "agent-a".into(),
        source: Source::File(home.path().join(".fleet-agent")),
    })
    .unwrap();
    for found in [file, again, plain] {
        found.counts(&mut client, &place).unwrap();
    }
    let sent: Vec<_> = fake
        .asked()
        .iter()
        .map(|seen| {
            let op = &seen.json()["op"]["name_in_folder"];
            assert!(op["repo"].is_null());
            op["repo_unknown"].clone()
        })
        .collect();
    assert_eq!(sent, [json!(true), json!(true), Value::Null]);
    drop(release);
}

#[test]
fn four_stuck_folders_are_as_many_as_one_process_will_wait_for() {
    // Keep these apart from the looks of other tests.
    let looking = Mutex::default();
    let mut held = Vec::new();
    for n in 0..4 {
        let folder = PathBuf::from(format!("/folder-{n}"));
        held.push(begin(&folder, &looking).unwrap());
    }
    let next = Path::new("/another");
    assert!(begin(next, &looking).is_none());
    held.pop();
    let last = begin(next, &looking).unwrap();
    assert!(begin(next, &looking).is_none());
    drop(last);
    assert!(begin(next, &looking).is_some());
}

#[test]
fn only_a_name_from_a_file_is_asked_about() {
    let dir = TempDir::new().unwrap();
    let top = repository(dir.path(), "top");
    let named = |source| {
        InFile::of(&Named {
            name: "agent-a".into(),
            source,
        })
    };
    assert_eq!(named(Source::Option), None);
    assert_eq!(named(Source::Variable("NONLINEAR_AGENT")), None);
    let file = named(Source::File(top.join(".fleet-agent"))).unwrap();
    assert_eq!((&*file.name, &file.folder), ("agent-a", &top));
    assert_eq!(file.repo, Some(top.join(".git")));
}
