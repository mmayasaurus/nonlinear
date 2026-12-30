//! Signs in one commit, even if somebody is writing in the worktree meanwhile.
//! No paths or words of the project's go back to the window.

use std::path::Path;

use nonlinear_core::{Clock, SystemClock};
use nonlinear_wire::{Fit, FitWhat, MAX_TEXT, Ms, Point};
use serde_json::Value;

use crate::Watching;
use crate::git::Git;

/// A longer answer is left unknown, never taken for a whole list of files.
const TREE_BYTES: u64 = 64 * 1024 * 1024;

pub fn look(folder: &Path) -> Fit {
    look_with(folder, SystemClock.now(), &Watching::default())
}

/// The window uses the same clock and git as the rest of the server.
pub(crate) fn look_with(folder: &Path, at: Ms, how: &Watching) -> Fit {
    let git = Git {
        worktree: folder,
        program: &how.git,
        patience: how.patience,
    };
    let commit = head(&git);
    let signs = commit
        .as_deref()
        .and_then(|id| signs(&git, id))
        .unwrap_or_default();
    let point = |what, there, good_for| Point {
        what,
        there,
        good_for,
    };
    use FitWhat::*;
    Fit {
        at,
        commit: commit.unwrap_or_default(),
        points: vec![
            point(
                Tests,
                signs.tests,
                "Tests help an agent catch mistakes after a change.",
            ),
            point(
                OneCommandBuilds,
                signs.build,
                "One build command lets an agent check that the project still builds.",
            ),
            point(
                AGuideForAgents,
                signs.guide,
                "An AGENTS.md file tells agents how to work here.",
            ),
            point(
                ChecksOnGitHub,
                signs.checks,
                "A workflow can check changes before they land.",
            ),
            point(
                AReadyFile,
                signs.ready,
                "A ready file can set up each new copy the same way.",
            ),
            // A commit can't say which private settings a test needs, what the host
            // protects, or how the owner will check an issue.
            point(
                WhatTheTestsNeed,
                None,
                "Knowing what the tests need helps an agent run them in a new copy.",
            ),
            point(
                MainIsProtected,
                None,
                "Protecting the main branch can keep unchecked changes off it.",
            ),
            point(
                DoneMeansThatCanBeTested,
                None,
                "A clear way to check the result tells an agent when the work is done.",
            ),
        ],
    }
}

fn head(git: &Git) -> Option<String> {
    let folder = git.worktree;
    if !folder.is_absolute() || folder.is_symlink() {
        return None;
    }
    let marker = folder.join(".git").symlink_metadata().ok()?;
    if !(marker.is_dir() || marker.is_file()) || !git.can_start() {
        return None;
    }
    // A worktree, at its top, with a commit. Never use a repository around it.
    let answer = git.read(
        &[
            "rev-parse",
            "--is-inside-work-tree",
            "--show-prefix",
            "--verify",
            "HEAD^{commit}",
        ],
        128,
    )?;
    let id = answer.strip_prefix(b"true\n\n")?.strip_suffix(b"\n")?;
    object_id(id).map(str::to_owned)
}

fn object_id(id: &[u8]) -> Option<&str> {
    if !matches!(id.len(), 40 | 64) || !id.iter().all(u8::is_ascii_hexdigit) {
        return None;
    }
    str::from_utf8(id).ok()
}

#[derive(Default)]
struct Signs {
    tests: Option<bool>,
    build: Option<bool>,
    guide: Option<bool>,
    checks: Option<bool>,
    ready: Option<bool>,
}

fn signs(git: &Git, commit: &str) -> Option<Signs> {
    let tree = git.read(&["ls-tree", "-rz", commit], TREE_BYTES)?;
    // Only these three have known places. Tests and builds can have other names.
    let mut found = Signs {
        guide: Some(false),
        checks: Some(false),
        ready: Some(false),
        ..Signs::default()
    };
    if tree.is_empty() {
        return Some(found);
    }
    for entry in tree.strip_suffix(&[0])?.split(|b| *b == 0) {
        let tab = entry.iter().position(|b| *b == b'\t')?;
        let name = &entry[tab + 1..];
        let blob = entry[..tab]
            .strip_prefix(b"100644 blob ")
            .or_else(|| entry[..tab].strip_prefix(b"100755 blob "));
        // Never give git a path from the tree. A link's own bytes would be the
        // name of its destination, so don't count those as the file either.
        let text = || {
            let file = git.read(&["cat-file", "blob", object_id(blob?)?], MAX_TEXT as u64)?;
            String::from_utf8(file).ok()
        };
        let json = || serde_json::from_str::<Value>(&text()?).ok();
        match name {
            b"AGENTS.md" => found.guide = text().filter(|s| !s.trim().is_empty()).map(|_| true),
            b".nonlinear" => found.ready = None,
            b".nonlinear/ready.json" => {
                found.ready = json().filter(|file| file["ready"].is_array()).map(|_| true);
            }
            b".github" | b".github/workflows" => found.checks = None,
            b"Cargo.toml" => {
                if text().is_some_and(|file| {
                    file.lines()
                        .any(|line| matches!(line.trim(), "[package]" | "[workspace]"))
                }) {
                    found.build = Some(true);
                }
            }
            b"package.json" => {
                if let Some(package) = json() {
                    for (key, sign) in [("build", &mut found.build), ("test", &mut found.tests)] {
                        if package["scripts"][key]
                            .as_str()
                            .is_some_and(|s| !s.trim().is_empty())
                        {
                            *sign = Some(true);
                        }
                    }
                }
            }
            _ => {
                // Sample one workflow. Even a folder full of them takes one question.
                if found.checks == Some(false)
                    && let Some(file) = name.strip_prefix(b".github/workflows/")
                    && !file.contains(&b'/')
                    && (file.ends_with(b".yml") || file.ends_with(b".yaml"))
                {
                    found.checks = text()
                        .filter(|s| s.lines().any(|line| line.starts_with("jobs:")))
                        .map(|_| true);
                }
                if blob.is_some() && found.tests.is_none() && test_file(name) {
                    found.tests = Some(true);
                }
            }
        }
    }
    Some(found)
}

fn test_file(name: &[u8]) -> bool {
    let mut parts = name.rsplit(|b| *b == b'/');
    let file = parts.next().unwrap_or_default();
    let Some(dot) = file.iter().rposition(|b| *b == b'.') else {
        return false;
    };
    if !matches!(
        &file[dot + 1..],
        b"rs"
            | b"js"
            | b"ts"
            | b"jsx"
            | b"tsx"
            | b"py"
            | b"rb"
            | b"go"
            | b"swift"
            | b"java"
            | b"kt"
            | b"sh"
            | b"c"
            | b"cpp"
            | b"cs"
            | b"php"
    ) {
        return false;
    }
    let stem = &file[..dot];
    matches!(stem, b"test" | b"tests")
        || stem.starts_with(b"test_")
        || stem.ends_with(b"_test")
        || stem.ends_with(b"_tests")
        || stem.ends_with(b".test")
        || stem.ends_with(b".spec")
        || parts.any(|part| matches!(part, b"tests" | b"test" | b"__tests__"))
}
