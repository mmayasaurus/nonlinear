//! What the window learns about a project without trying any of its commands.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use common::{Agent, Server, talking};
use serde_json::{Value, json};

fn command(folder: &Path) -> Command {
    let mut git = Command::new("git");
    git.arg("-C")
        .arg(folder)
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_SYSTEM", "/dev/null")
        .env("GIT_AUTHOR_NAME", "agent-a")
        .env("GIT_AUTHOR_EMAIL", "agent-a@example.com")
        .env("GIT_COMMITTER_NAME", "agent-a")
        .env("GIT_COMMITTER_EMAIL", "agent-a@example.com");
    git
}

fn git(folder: &Path, args: &[&str]) -> String {
    let result = command(folder).args(args).output().unwrap();
    assert!(result.status.success(), "{result:?}");
    String::from_utf8(result.stdout).unwrap().trim().into()
}

fn commit(folder: &Path) -> String {
    git(folder, &["add", "."]);
    git(folder, &["commit", "-qm", "one", "--allow-empty"]);
    git(folder, &["rev-parse", "HEAD"])
}

async fn look(s: &Server, who: &Agent, folder: &Path) -> Value {
    s.call(who, json!({"window": {"fit": {"folder": folder}}}))
        .await
        .ok()
}

#[tokio::test]
async fn no_model_is_asked() {
    let (s, who, model) = talking();
    let tree = s.folder("tree");
    git(&tree, &["init", "-q"]);
    fs::write(tree.join("AGENTS.md"), "Ask a model to explain this.").unwrap();
    commit(&tree);
    let answer = look(&s, &who, &tree).await;
    assert_eq!(answer["points"].as_array().unwrap().len(), 8);
    assert_eq!(model.looks(), 0);
    assert!(model.begun().is_empty() && model.sent().is_empty());
}

fn point<'a>(answer: &'a Value, what: &str) -> &'a Value {
    answer["points"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["what"] == what)
        .unwrap()
}

#[tokio::test]
async fn each_point_is_there_not_there_or_not_known() {
    let (s, who, _) = talking();
    let tree = s.folder("tree");
    git(&tree, &["init", "-q"]);
    fs::write(tree.join("README.md"), "All tests pass. Main is protected.").unwrap();
    commit(&tree);
    let first = look(&s, &who, &tree).await;
    assert_eq!(first.as_object().unwrap().len(), 3);
    let files = ["a_guide_for_agents", "checks_on_github", "a_ready_file"];
    for what in files {
        assert_eq!(point(&first, what)["there"], false, "{what}");
    }
    for what in ["tests", "one_command_builds"] {
        assert_eq!(point(&first, what)["there"], Value::Null);
    }

    for (file, body) in [
        ("src/tests/smoke.rs", "#[test] fn it_works() {}"),
        ("package.json", r#"{"scripts":{"build":"touch ran"}}"#),
        ("AGENTS.md", "outside words"),
        (
            ".github/workflows/checks.yml",
            "on: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm test",
        ),
        (".nonlinear/ready.json", r#"{"v":1,"ready":["touch ran"]}"#),
    ] {
        let path = tree.join(file);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, body).unwrap();
    }
    commit(&tree);
    let next = look(&s, &who, &tree).await;
    assert_eq!(next["points"].as_array().unwrap().len(), 8);
    for what in files.into_iter().chain(["tests", "one_command_builds"]) {
        assert_eq!(point(&next, what)["there"], true, "{what}");
    }
    for what in [
        "main_is_protected",
        "what_the_tests_need",
        "done_means_that_can_be_tested",
    ] {
        assert_eq!(point(&next, what)["there"], Value::Null);
    }
    for p in next["points"].as_array().unwrap() {
        assert_eq!(p.as_object().unwrap().len(), 3);
        assert!(!p["good_for"].as_str().unwrap().is_empty());
        assert_eq!(
            point(&first, p["what"].as_str().unwrap())["good_for"],
            p["good_for"]
        );
    }
    assert!(!tree.join("ran").exists());
    assert!(!next.to_string().contains("outside words"));
    assert!(!next.to_string().contains("touch ran"));
}

#[tokio::test]
async fn it_says_of_which_commit_and_when() {
    let (s, who, _) = talking();
    let tree = s.folder("tree");
    git(&tree, &["init", "-q"]);
    let first = commit(&tree);
    let copy = s.folder("other copy");
    git(
        &tree,
        &["worktree", "add", "-q", "--detach", copy.to_str().unwrap()],
    );
    fs::write(tree.join("AGENTS.md"), "A guide").unwrap();
    let second = commit(&tree);
    fs::write(copy.join("AGENTS.md"), "Not committed").unwrap();
    for (folder, hash, there) in [(&tree, second, true), (&copy, first, false)] {
        let at = s.store.now();
        let answer = look(&s, &who, folder).await;
        assert_eq!(answer["at"], at);
        assert_eq!(answer["commit"], hash);
        assert_eq!(point(&answer, "a_guide_for_agents")["there"], there);
        s.clock.advance(1000);
    }
}

#[tokio::test]
async fn a_missing_point_becomes_an_issue_with_one_press() {
    let (s, who, _) = talking();
    let tree = s.folder("tree");
    git(&tree, &["init", "-q"]);
    commit(&tree);
    let answer = look(&s, &who, &tree).await;
    let guide = point(&answer, "a_guide_for_agents");
    assert_eq!(guide["there"], false);
    assert_eq!(s.one::<i64>("SELECT count(*) FROM issues"), 0);
    let create = json!({"create": {"issue": {
        "team": "TST", "title": "Add a guide for agents", "description": guide["good_for"]
    }, "anyway": true}});
    let press = uuid::Uuid::new_v4();
    for _ in 0..2 {
        assert_eq!(s.repeat(&who, press, create.clone()).await.ok(), "TST-1");
    }
    assert_eq!(s.one::<i64>("SELECT count(*) FROM issues"), 1);
    assert_eq!(
        s.one::<String>("SELECT description FROM issues"),
        guide["good_for"]
    );
}

#[tokio::test]
async fn it_changes_no_file() {
    let (s, who, _) = talking();
    let tree = s.folder("tree");
    git(&tree, &["init", "-q"]);
    fs::write(tree.join("AGENTS.md"), "outside words").unwrap();
    fs::write(tree.join(".gitattributes"), "* filter=try").unwrap();
    let head = commit(&tree);
    fs::write(tree.join("AGENTS.md"), "still writing").unwrap();
    let script = tree.join("monitor");
    nonlinear_core::testing::stand_in(&script, "touch ran");
    let config = tree.join(".git/config");
    let mut setup = fs::read_to_string(&config).unwrap();
    setup.push_str("[include]\npath = ../other\n");
    fs::write(&config, setup).unwrap();
    fs::write(
        tree.join("other"),
        "\
[core]
    fsmonitor = ./monitor
    hooksPath = .
[filter \"try\"]
    clean = ./monitor
    smudge = ./monitor
[alias]
    ls-tree = !./monitor
    rev-parse = !./monitor
",
    )
    .unwrap();
    fs::hard_link(&script, tree.join("post-index-change")).unwrap();
    let before = contents(&tree);
    let answer = look(&s, &who, &tree).await;
    assert_eq!(answer["commit"], head);
    assert_eq!(contents(&tree), before);
    assert!(!s.lines.all().join(" ").contains("outside words"));
}

fn contents(folder: &Path) -> std::collections::BTreeMap<std::path::PathBuf, Vec<u8>> {
    let mut files = std::collections::BTreeMap::new();
    for entry in fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            files.extend(contents(&path));
        } else {
            files.insert(path.clone(), fs::read(path).unwrap());
        }
    }
    files
}

#[tokio::test]
async fn no_worktree_or_no_commit_means_nothing_is_known() {
    let (s, who, _) = talking();
    let plain = s.folder("plain");
    let bare = s.folder("bare");
    let empty = s.folder("empty");
    git(&bare, &["init", "--bare", "-q"]);
    git(&empty, &["init", "-q"]);
    for tree in [&plain, &bare, &empty] {
        fs::write(tree.join("AGENTS.md"), "Not in a commit").unwrap();
        let answer = look(&s, &who, tree).await;
        assert_eq!(answer["commit"], "");
        assert_eq!(answer["points"].as_array().unwrap().len(), 8);
        for p in answer["points"].as_array().unwrap() {
            assert_eq!(p["there"], Value::Null);
        }
    }
}

#[tokio::test]
async fn a_link_or_an_unreadable_file_is_not_a_no() {
    let (s, who, _) = talking();
    let tree = s.folder("tree");
    git(&tree, &["init", "-q"]);
    let outside = s.folder("outside");
    fs::write(outside.join("ready.json"), "outside words").unwrap();
    for name in [".nonlinear", ".github", "AGENTS.md"] {
        std::os::unix::fs::symlink(&outside, tree.join(name)).unwrap();
    }
    fs::write(
        tree.join("package.json"),
        r#"{"scripts":{"build":"outside words"}}"#,
    )
    .unwrap();
    let head = commit(&tree);
    let hash = git(&tree, &["rev-parse", "HEAD:package.json"]);
    let blob = tree.join(".git/objects").join(&hash[..2]).join(&hash[2..]);
    fs::rename(blob, outside.join("blob")).unwrap();
    let answer = look(&s, &who, &tree).await;
    assert_eq!(answer["commit"], head);
    for what in [
        "a_ready_file",
        "a_guide_for_agents",
        "checks_on_github",
        "one_command_builds",
    ] {
        assert_eq!(point(&answer, what)["there"], Value::Null, "{what}");
    }
}

#[tokio::test]
async fn a_test_after_fifty_thousand_files_is_seen() {
    let (s, who, _) = talking();
    let tree = s.folder("tree");
    git(&tree, &["init", "-q"]);
    // The same file under many names, without writing 50,000 copies on the disk.
    fs::write(tree.join("one"), "one").unwrap();
    let hash = git(&tree, &["hash-object", "-w", "one"]);
    let mut add = command(&tree)
        .args(["update-index", "--index-info"])
        .stdin(Stdio::piped())
        .spawn()
        .unwrap();
    let mut lines = std::io::BufWriter::new(add.stdin.take().unwrap());
    for n in 0..50_000 {
        writeln!(lines, "100644 {hash}\tfiles/{n}").unwrap();
    }
    writeln!(lines, "100644 {hash}\tlast/one.test.ts").unwrap();
    lines.flush().unwrap();
    drop(lines);
    assert!(add.wait().unwrap().success());
    git(&tree, &["commit", "-qm", "many"]);
    let start = std::time::Instant::now();
    let answer = look(&s, &who, &tree).await;
    assert_eq!(point(&answer, "tests")["there"], true);
    assert!(start.elapsed().as_secs() < 10, "{:?}", start.elapsed());
}

#[test]
fn a_readme_in_tests_and_an_empty_guide_are_not_evidence() {
    let dir = tempfile::TempDir::new().unwrap();
    let tree = dir.path();
    git(tree, &["init", "-q"]);
    fs::create_dir(tree.join("tests")).unwrap();
    fs::create_dir_all(tree.join(".github/workflows")).unwrap();
    fs::write(tree.join(".github/workflows/empty.yml"), "").unwrap();
    fs::write(tree.join("tests/README.md"), "Write tests here").unwrap();
    fs::write(tree.join("AGENTS.md"), "  \n").unwrap();
    fs::create_dir(tree.join(".nonlinear")).unwrap();
    fs::write(tree.join(".nonlinear/ready.json"), "not json").unwrap();
    commit(tree);
    let answer = json!(nonlinear_server::fit::look(tree));
    let seen = [
        "tests",
        "a_guide_for_agents",
        "a_ready_file",
        "checks_on_github",
    ]
    .map(|what| point(&answer, what)["there"].clone());
    assert_eq!(seen, [Value::Null, Value::Null, Value::Null, Value::Null]);
}

#[test]
fn a_build_can_be_declared_without_a_package_script() {
    let dir = tempfile::TempDir::new().unwrap();
    let tree = dir.path();
    git(tree, &["init", "-q"]);
    fs::write(
        tree.join("Cargo.toml"),
        "[package]\nname = 'one'\nversion = '0.1.0'\n",
    )
    .unwrap();
    fs::create_dir(tree.join("src")).unwrap();
    fs::write(tree.join("src/main.rs"), "fn main() {}").unwrap();
    commit(tree);
    let answer = json!(nonlinear_server::fit::look(tree));
    assert_eq!(point(&answer, "one_command_builds")["there"], true);
}
