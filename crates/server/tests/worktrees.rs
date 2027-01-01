//! Only local, disposable repositories. GitHub's last answer is a value.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

use nonlinear_core::{Clock, SystemClock, WorkClone, WorkPull, testing::stand_in};
use nonlinear_server::{Watching, worktrees::judge};
use nonlinear_wire::{Stay, Worktree, WorktreeVerdict};
use tempfile::TempDir;

fn git(at: &Path, args: &[&str]) -> String {
    let mut command = Command::new("git");
    for (name, _) in std::env::vars_os() {
        if name.as_encoded_bytes().starts_with(b"GIT_") {
            command.env_remove(name);
        }
    }
    let result = command
        .env("GIT_CONFIG_SYSTEM", "/dev/null")
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_ALLOW_PROTOCOL", "none")
        .env("GIT_AUTHOR_NAME", "agent-a")
        .env("GIT_AUTHOR_EMAIL", "agent-a@example.com")
        .env("GIT_COMMITTER_NAME", "agent-a")
        .env("GIT_COMMITTER_EMAIL", "agent-a@example.com")
        .arg("-C")
        .arg(at)
        .args(args)
        .output()
        .unwrap();
    assert!(result.status.success(), "{args:?}: {result:?}");
    String::from_utf8(result.stdout).unwrap().trim_end().into()
}

struct Bench {
    dir: TempDir,
    tree: PathBuf,
    copy: WorkClone,
}

impl Bench {
    fn new() -> Self {
        let dir = TempDir::new().unwrap();
        let top = dir.path().canonicalize().unwrap();
        let main = top.join("main");
        let tree = top.join("linked");
        fs::create_dir(&main).unwrap();
        git(&main, &["init", "-q", "-b", "main", "--template="]);
        git(
            &main,
            &["remote", "add", "origin", "git@github.com:a/b.git"],
        );
        fs::write(
            main.join(".gitignore"),
            "*.db\n.env\nout/\nnode_modules/\n.DS_Store\n",
        )
        .unwrap();
        fs::write(main.join("one"), "first").unwrap();
        fs::write(main.join("two"), "second").unwrap();
        git(&main, &["add", "."]);
        git(&main, &["commit", "-qm", "one"]);
        git(
            &main,
            &["worktree", "add", "-qb", "tst-1", tree.to_str().unwrap()],
        );
        let commit = git(&tree, &["rev-parse", "HEAD"]);
        let copy = WorkClone {
            github_id: 1,
            folder: main,
            repo: "a/b".into(),
            quiet_hours: None,
            extra: Vec::new(),
            busy: Vec::new(),
            drafts: Default::default(),
            pulls: vec![WorkPull {
                number: 1,
                branch: "tst-1".into(),
                in_default: Some(commit.clone()),
                commit,
                issue: Some("TST-1".into()),
                url: "https://github.com/a/b/pull/1".into(),
                open: false,
                squash: None,
            }],
        };
        Self { dir, tree, copy }
    }

    fn write(&self, path: &str, text: &str) {
        let file = self.tree.join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    fn git(&self, args: &[&str]) -> String {
        git(&self.tree, args)
    }

    fn rows(&self, fresh: bool, now: i64) -> Vec<Worktree> {
        judge(&Watching::default(), &self.copy, fresh, now)
    }

    fn row(&self) -> Worktree {
        let rows = self.rows(true, SystemClock.now());
        rows.iter()
            .find(|row| row.folder == self.tree)
            .unwrap_or_else(|| panic!("{rows:?}"))
            .clone()
    }

    fn stays(&self, why: Stay) {
        let row = self.row();
        assert!(
            matches!(&row.verdict, WorktreeVerdict::Stays(reasons) if reasons.contains(&why)),
            "expected {why:?}, got {row:?}"
        );
    }
}

#[test]
fn only_a_linked_unlocked_worktree_with_a_branch_can_go() {
    let mut b = Bench::new();
    let rows = b.rows(true, SystemClock.now());
    assert_eq!(rows[0].verdict, WorktreeVerdict::Stays(vec![Stay::Main]));
    assert_eq!(rows[1].verdict, WorktreeVerdict::CanGo);
    b.copy
        .drafts
        .insert(nonlinear_core::code::folder_id(b.tree.to_str().unwrap()));
    b.stays(Stay::Unfinished("an unsaved draft in the Code tab".into()));
    b.copy.drafts.clear();
    git(
        &b.copy.folder,
        &[
            "worktree",
            "lock",
            "--reason",
            "keep",
            b.tree.to_str().unwrap(),
        ],
    );
    b.stays(Stay::Locked);
    b.git(&["switch", "--detach"]);
    b.stays(Stay::NoBranch);
}

#[test]
fn a_squashed_merge_with_its_branch_gone_can_go() {
    let mut b = Bench::new();
    b.write("one", "after");
    b.git(&["commit", "-qam", "two"]);
    b.copy.pulls[0].commit = b.git(&["rev-parse", "HEAD"]);
    git(&b.copy.folder, &["merge", "--squash", "tst-1"]);
    git(&b.copy.folder, &["commit", "-qm", "squashed"]);
    let result = git(&b.copy.folder, &["rev-parse", "HEAD"]);
    b.copy.pulls[0].in_default = Some(result.clone());
    b.copy.pulls[0].squash = Some(result);
    let row = b.row();
    assert_eq!(row.verdict, WorktreeVerdict::CanGo);
    assert!(row.size.is_some_and(|bytes| bytes > 0));
    assert_eq!(row.issue.as_deref(), Some("TST-1"));
    assert_ne!(row.commit, git(&b.copy.folder, &["rev-parse", "HEAD"]));
    assert_ne!(row.seal, [0; 32]);
}

#[test]
fn a_commit_after_the_merge_keeps_it_even_if_pushed() {
    let b = Bench::new();
    b.git(&["commit", "--allow-empty", "-qm", "later"]);
    b.stays(Stay::NewerThanTheMerge(1));
    b.git(&["update-ref", "refs/remotes/origin/tst-1", "HEAD"]);
    b.stays(Stay::NewerThanTheMerge(1));
}

#[test]
fn the_merged_commit_must_be_known_and_include_this_one() {
    let mut b = Bench::new();
    git(&b.copy.folder, &["commit", "--allow-empty", "-qm", "later"]);
    b.copy.pulls[0].commit = git(&b.copy.folder, &["rev-parse", "HEAD"]);
    b.copy.pulls[0].in_default = None;
    assert!(matches!(b.row().verdict, WorktreeVerdict::Stays(_)));
    b.copy.pulls[0].in_default = Some(b.copy.pulls[0].commit.clone());
    assert_eq!(b.row().verdict, WorktreeVerdict::CanGo);
    b.copy.pulls[0].commit = "b".repeat(40);
    assert!(
        matches!(b.row().verdict, WorktreeVerdict::Stays(reasons) if matches!(&reasons[..], [Stay::CantTell(_)]))
    );
}

#[test]
fn a_chain_must_preserve_the_worktrees_commit_or_directly_squash_its_exact_head() {
    let mut b = Bench::new();
    let base = b.git(&["rev-parse", "HEAD"]);
    let tree = b.git(&["rev-parse", "HEAD^{tree}"]);
    b.git(&["commit", "--allow-empty", "-qm", "one"]);
    let here = b.git(&["rev-parse", "HEAD"]);
    let later = b.git(&["commit-tree", &tree, "-p", &here, "-m", "two"]);
    // Read from the work branch towards the default. A squash has
    // only the base parent. A missing link supplies no usable object.
    for (chain, exact, safe) in [
        ("M", true, true),
        ("M", false, true),
        ("S", true, true),
        ("S", false, false),
        ("MM", false, true),
        ("MMM", true, true),
        ("MS", false, false),
        ("MS", true, false),
        ("SM", true, false),
        ("SM", false, false),
        ("SS", true, false),
        ("MSM", false, false),
        ("M?M", true, false),
        ("?", true, false),
    ] {
        let head = if exact { &here } else { &later };
        let mut tip = head.clone();
        for (n, kind) in chain.chars().enumerate() {
            let name = format!("{chain}-{n}");
            tip = match kind {
                'M' => b.git(&["commit-tree", &tree, "-p", &base, "-p", &tip, "-m", &name]),
                'S' => b.git(&["commit-tree", &tree, "-p", &base, "-m", &name]),
                _ => {
                    tip = "f".repeat(40);
                    break;
                }
            };
        }
        let pull = &mut b.copy.pulls[0];
        pull.commit.clone_from(head);
        pull.squash = (chain == "S").then(|| tip.clone());
        pull.in_default = Some(tip);
        let verdict = b.row().verdict;
        if safe {
            assert_eq!(verdict, WorktreeVerdict::CanGo, "{chain} exact={exact}");
        } else {
            assert!(
                matches!(&verdict, WorktreeVerdict::Stays(why) if matches!(&why[..], [Stay::CantTell(_)])),
                "{chain} exact={exact}: {verdict:?}"
            );
        }
    }
}

#[test]
fn an_open_pull_or_an_old_answer_keeps_it() {
    let mut b = Bench::new();
    assert!(matches!(&b.rows(false, SystemClock.now())[1].verdict,
        WorktreeVerdict::Stays(reasons) if matches!(&reasons[..], [Stay::CantTell(_)])));
    let mut another = b.copy.pulls[0].clone();
    another.open = true;
    another.issue = None;
    b.copy.pulls.push(another);
    b.stays(Stay::NotMerged);
    b.copy.pulls.clear();
    b.stays(Stay::NotMerged);
}

#[test]
fn odd_names_are_whole_and_changes_in_the_index_count_too() {
    let b = Bench::new();
    b.write("-line\nbreak", "last");
    b.write("one", "now staged");
    b.git(&["add", "one"]);
    b.write("two", "not staged");
    b.stays(Stay::Uncommitted(vec![
        "one".into(),
        "two".into(),
        "-line\nbreak".into(),
    ]));
}

#[test]
fn even_an_unchanged_file_hidden_from_status_keeps_it() {
    let b = Bench::new();
    b.git(&["update-index", "--assume-unchanged", "one"]);
    b.git(&["update-index", "--skip-worktree", "two"]);
    b.write("one", "hidden");
    b.stays(Stay::Hidden(vec!["one".into(), "two".into()]));
}

#[test]
fn ignored_files_must_have_a_byte_for_byte_copy_or_be_disposable() {
    let mut b = Bench::new();
    b.write("node_modules/install/file", "again");
    b.write(".DS_Store", "again");
    b.write(".env", "local");
    fs::write(b.copy.folder.join(".env"), "other").unwrap();
    b.stays(Stay::LeftOut(vec![".env".into()]));
    fs::write(b.copy.folder.join(".env"), "local").unwrap();
    assert_eq!(b.row().verdict, WorktreeVerdict::CanGo);
    b.write("out/sub/data.db", "unique");
    b.stays(Stay::LeftOut(vec!["out/sub/data.db".into()]));
    b.copy.extra.push("out".into());
    assert_eq!(b.row().verdict, WorktreeVerdict::CanGo);
}

#[test]
fn an_ignored_file_in_the_main_copy_must_not_be_a_link() {
    let b = Bench::new();
    b.write(".env", "local");
    symlink(b.tree.join(".env"), b.copy.folder.join(".env")).unwrap();
    b.stays(Stay::LeftOut(vec![".env".into()]));
}

#[test]
fn a_link_in_the_path_to_the_worktree_keeps_it() {
    let b = Bench::new();
    let elsewhere = b.tree.with_file_name("moved");
    fs::rename(&b.tree, &elsewhere).unwrap();
    symlink(elsewhere, &b.tree).unwrap();
    let rows = b.rows(true, SystemClock.now());
    assert!(rows.iter().all(|row| row.verdict != WorktreeVerdict::CanGo));
}

#[test]
fn a_cache_mark_needs_the_right_signature_on_a_real_file() {
    let b = Bench::new();
    b.write("out/file", "mine");
    b.write("out/CACHEDIR.TAG", "not a cache");
    b.stays(Stay::LeftOut(vec![
        "out/CACHEDIR.TAG".into(),
        "out/file".into(),
    ]));
    let mark = "Signature: 8a477f597d28d172789f06886806bc55\n";
    b.write("out/CACHEDIR.TAG", mark);
    assert_eq!(b.row().verdict, WorktreeVerdict::CanGo);
    b.write("sub/out/file", "mine");
    symlink(
        b.tree.join("out/CACHEDIR.TAG"),
        b.tree.join("sub/out/CACHEDIR.TAG"),
    )
    .unwrap();
    b.stays(Stay::LeftOut(vec![
        "sub/out/CACHEDIR.TAG".into(),
        "sub/out/file".into(),
    ]));
}

#[test]
fn a_worktree_inside_an_ignored_folder_keeps_the_outer_one() {
    let b = Bench::new();
    let folder = b.tree.join("node_modules/other");
    b.git(&["worktree", "add", "-qb", "tst-2", folder.to_str().unwrap()]);
    b.stays(Stay::Nested("node_modules/other".into()));
    b.write("node_modules/project/.git/config", "another");
    b.stays(Stay::Nested("node_modules/project".into()));
}

#[test]
fn even_a_gitlink_without_a_modules_file_keeps_it() {
    let b = Bench::new();
    b.git(&[
        "update-index",
        "--add",
        "--cacheinfo",
        "160000",
        &b.copy.pulls[0].commit,
        "sub",
    ]);
    b.stays(Stay::Submodules);
}

#[test]
fn a_stash_in_this_worktree_or_one_without_a_known_branch_keeps_it() {
    let b = Bench::new();
    fs::write(b.copy.folder.join("one"), "on main").unwrap();
    git(&b.copy.folder, &["stash", "push", "-q"]);
    assert_eq!(b.row().verdict, WorktreeVerdict::CanGo);
    git(&b.copy.folder, &["switch", "--detach"]);
    fs::write(b.copy.folder.join("one"), "without a branch").unwrap();
    git(&b.copy.folder, &["stash", "push", "-q"]);
    b.stays(Stay::Unfinished("a stash".into()));
    let b = Bench::new();
    b.write("one", "aside");
    b.git(&["stash", "push", "-qm", "later"]);
    let before = b.git(&["stash", "list"]);
    b.stays(Stay::Unfinished("a stash".into()));
    assert_eq!(b.git(&["stash", "list"]), before);
}

#[test]
fn an_unfinished_operation_is_looked_for_in_the_linked_worktrees_own_folder() {
    let b = Bench::new();
    let private = PathBuf::from(b.git(&["rev-parse", "--absolute-git-dir"]));
    fs::create_dir(private.join("rebase-merge")).unwrap();
    b.stays(Stay::Unfinished("a rebase".into()));
    for name in [
        "MERGE_HEAD",
        "CHERRY_PICK_HEAD",
        "REVERT_HEAD",
        "BISECT_LOG",
    ] {
        fs::write(private.join(name), &b.copy.pulls[0].commit).unwrap();
    }
    let WorktreeVerdict::Stays(reasons) = b.row().verdict else {
        panic!()
    };
    for what in ["a merge", "a cherry-pick", "a revert", "a bisect"] {
        assert!(reasons.contains(&Stay::Unfinished(what.into())));
    }
}

#[test]
fn a_live_session_or_claim_even_in_a_subfolder_keeps_it() {
    let mut b = Bench::new();
    b.copy.busy.push((b.tree.join("sub"), "agent-a".into()));
    b.stays(Stay::SomebodyIsThere("agent-a".into()));
}

#[test]
fn quiet_time_includes_ignored_caches_and_can_be_turned_off() {
    let mut b = Bench::new();
    b.write("node_modules/sub/file", "again");
    let now = SystemClock.now();
    b.copy.quiet_hours = Some(24);
    assert!(
        matches!(b.rows(true, now + 2 * 3_600_000)[1].verdict, WorktreeVerdict::Stays(ref reasons) if matches!(&reasons[..], [Stay::TouchedToday(_)]))
    );
    b.copy.quiet_hours = Some(1);
    assert_eq!(
        b.rows(true, now + 2 * 3_600_000)[1].verdict,
        WorktreeVerdict::CanGo
    );
    b.copy.quiet_hours = None;
    assert_eq!(b.row().verdict, WorktreeVerdict::CanGo);
}

#[test]
fn the_owners_git_settings_change_no_verdict() {
    let b = Bench::new();
    let marker = b.dir.path().join("ran");
    let script = b.dir.path().join("filter");
    stand_in(&script, &format!("touch '{}'\ncat", marker.display()));
    let script = script.to_str().unwrap();
    let exclude = b.dir.path().join("exclude");
    fs::write(&exclude, "local\n").unwrap();
    let attributes = b.copy.folder.join(".git/info/attributes");
    fs::create_dir_all(attributes.parent().unwrap()).unwrap();
    fs::write(attributes, "one filter=outside\n").unwrap();
    for (setting, value) in [
        ("status.showUntrackedFiles", "no"),
        ("core.excludesFile", exclude.to_str().unwrap()),
        ("core.fsmonitor", script),
        ("filter.outside.clean", script),
    ] {
        b.git(&["config", setting, value]);
    }
    b.write("local", "mine");
    b.write("one", "mine too");
    b.stays(Stay::Uncommitted(vec!["one".into(), "local".into()]));
    assert!(!marker.exists());
}

#[test]
fn judging_changes_nothing_and_the_seal_follows_the_files() {
    let b = Bench::new();
    let index = PathBuf::from(b.git(&["rev-parse", "--git-path", "index"]));
    let before = fs::read(&index).unwrap();
    let touched = fs::metadata(&index).unwrap().modified().unwrap();
    let row = b.row();
    assert_eq!(row, b.row());
    b.write("node_modules/again", "made");
    let after = b.row();
    assert_eq!(after.verdict, WorktreeVerdict::CanGo);
    assert_ne!(row.seal, after.seal);
    assert_eq!(fs::read(&index).unwrap(), before);
    assert_eq!(fs::metadata(&index).unwrap().modified().unwrap(), touched);
}

#[test]
fn without_a_good_git_everything_stays() {
    let b = Bench::new();
    let old = b.dir.path().join("old");
    let late = b.dir.path().join("late");
    stand_in(&old, "echo 'git version 2.35.0'");
    stand_in(&late, "exec sleep 12");
    for git in [old, late, b.dir.path().join("absent")] {
        let how = Watching {
            git,
            patience: Duration::from_millis(150),
            ..Watching::default()
        };
        let start = Instant::now();
        let rows = judge(&how, &b.copy, true, SystemClock.now());
        assert!(start.elapsed() < Duration::from_secs(5));
        assert!(
            matches!(&rows[..], [row] if matches!(&row.verdict, WorktreeVerdict::Stays(reasons) if matches!(&reasons[..], [Stay::CantTell(_)])))
        );
    }
}
