//! Signs in one commit, even if somebody is writing in the worktree meanwhile.
//! No paths or words of the project's go back to the window.

use std::collections::BTreeMap;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError, Weak, mpsc};
use std::thread;
use std::time::Instant;

use nonlinear_core::{Clock, SystemClock};
use nonlinear_wire::{Fit, FitWhat, MAX_TEXT, Ms, Point};
use serde_json::Value;

use crate::Watching;
use crate::git::Git;

/// A longer answer is left unknown, never taken for a whole list of files.
const TREE_BYTES: u64 = 64 * 1024 * 1024;

const WORKFLOWS: usize = 16;

pub fn look(folder: &Path) -> Fit {
    let (done, wait) = mpsc::channel();
    let look = start(folder, SystemClock.now(), &Watching::default(), move || {
        let _ = done.send(());
    });
    let _ = wait.recv_timeout(look.until.saturating_duration_since(Instant::now()));
    report(look.at, &look.signs)
}

pub(crate) async fn for_window(folder: &Path, at: Ms, how: &Watching) -> Fit {
    let (done, wait) = tokio::sync::oneshot::channel();
    let look = start(folder, at, how, move || {
        let _ = done.send(());
    });
    // On timeout, or if the thread couldn't start, say only what we know so far.
    let left = look.until.saturating_duration_since(Instant::now());
    let _ = tokio::time::timeout(left, wait).await;
    report(look.at, &look.signs)
}

struct InFlight {
    at: Ms,
    until: Instant,
    signs: Mutex<Signs>,
    waiters: Mutex<Vec<Box<dyn FnOnce() + Send>>>,
}

// A disk may never answer, even about the folder itself. Only the worker touches
// it. The worker keeps neither the server nor its runtime alive.
fn start(
    folder: &Path,
    at: Ms,
    how: &Watching,
    done: impl FnOnce() + Send + 'static,
) -> Arc<InFlight> {
    static BUSY: Mutex<BTreeMap<PathBuf, Weak<InFlight>>> = Mutex::new(BTreeMap::new());
    let until = Instant::now() + how.patience;
    let folder = PathBuf::from_iter(folder.components());
    let mut busy = BUSY.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(look) = busy.get(&folder).and_then(Weak::upgrade) {
        if Instant::now() < look.until {
            look.waiters
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push(Box::new(done));
        }
        return look;
    }
    let look = Arc::new(InFlight {
        at,
        until,
        signs: Mutex::default(),
        waiters: Mutex::default(),
    });
    if !folder.is_absolute() || folder.components().any(|c| c == Component::ParentDir) {
        return look;
    }
    look.waiters
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .push(Box::new(done));
    busy.insert(folder.clone(), Arc::downgrade(&look));
    drop(busy);

    // Remove the entry before waking anyone. A new request can then see a new commit.
    let finish = |folder: &Path, look: &InFlight| {
        BUSY.lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(folder);
        let waiters =
            std::mem::take(&mut *look.waiters.lock().unwrap_or_else(PoisonError::into_inner));
        for done in waiters {
            done();
        }
    };
    let progress = Arc::clone(&look);
    let worktree = folder.clone();
    let program = how.git.clone();
    let patience = how.patience;
    let worker = thread::Builder::new().name("fit".into()).spawn(move || {
        let git = Git {
            worktree: &worktree,
            program: &program,
            patience,
        };
        inspect(&git, until, &progress.signs);
        finish(&worktree, &progress);
    });
    if worker.is_err() {
        finish(&folder, &look);
    }
    look
}

fn report(at: Ms, found: &Mutex<Signs>) -> Fit {
    let signs = found.lock().unwrap_or_else(PoisonError::into_inner);
    let point = |what, there, good_for| Point {
        what,
        there,
        good_for,
    };
    use FitWhat::*;
    Fit {
        at,
        commit: signs.commit.clone(),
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

fn head(git: &Git, until: Instant) -> Option<String> {
    let folder = git.worktree;
    if folder.is_symlink() {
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
        until,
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
    commit: String,
    tests: Option<bool>,
    build: Option<bool>,
    guide: Option<bool>,
    checks: Option<bool>,
    ready: Option<bool>,
}

fn inspect(git: &Git, until: Instant, progress: &Mutex<Signs>) -> Option<()> {
    // Never hold this lock over a disk read. The window can leave at any time.
    let found = || progress.lock().unwrap_or_else(PoisonError::into_inner);
    let commit = head(git, until)?;
    found().commit = commit.clone();
    let tree = git.read(&["ls-tree", "-rz", &commit], TREE_BYTES, until)?;
    // A no needs the whole list. Tests and build commands can have other names.
    let mut guide = Some(false);
    let mut ready = Some(false);
    let mut checks = Some(false);
    let mut workflows = 0;
    let mut tests = false;
    if !tree.is_empty() && !tree.ends_with(&[0]) {
        return None;
    }
    for entry in tree.split(|b| *b == 0).filter(|e| !e.is_empty()) {
        if Instant::now() >= until {
            return None;
        }
        let tab = entry.iter().position(|b| *b == b'\t')?;
        let name = &entry[tab + 1..];
        let blob = entry[..tab]
            .strip_prefix(b"100644 blob ")
            .or_else(|| entry[..tab].strip_prefix(b"100755 blob "));
        // Never give git a path from the tree. A link's own bytes would be the
        // name of its destination, so don't count those as the file either.
        let text = || {
            let file = git.read(
                &["cat-file", "blob", object_id(blob?)?],
                MAX_TEXT as u64,
                until,
            )?;
            String::from_utf8(file).ok()
        };
        let json = || serde_json::from_str::<Value>(&text()?).ok();
        match name {
            b"AGENTS.md" => {
                guide = text().filter(|s| !s.trim().is_empty()).map(|_| true);
                found().guide = guide;
            }
            b".nonlinear" => ready = None,
            b".nonlinear/ready.json" => {
                ready = json().filter(|file| file["ready"].is_array()).map(|_| true);
                found().ready = ready;
            }
            b".github" | b".github/workflows" => checks = None,
            b"Cargo.toml" => {
                if text().is_some_and(|file| {
                    file.lines()
                        .any(|line| matches!(line.trim(), "[package]" | "[workspace]"))
                }) {
                    found().build = Some(true);
                }
            }
            b"package.json" => {
                if let Some(package) = json() {
                    let scripts = &package["scripts"];
                    if scripts["build"]
                        .as_str()
                        .is_some_and(|s| !s.trim().is_empty())
                    {
                        found().build = Some(true);
                    }
                    if scripts["test"].as_str().is_some_and(test_script) {
                        tests = true;
                        found().tests = Some(true);
                    }
                }
            }
            _ => {
                if checks != Some(true)
                    && let Some(file) = name.strip_prefix(b".github/workflows/")
                    && !file.contains(&b'/')
                    && (file.ends_with(b".yml") || file.ends_with(b".yaml"))
                {
                    if blob.is_none() || workflows == WORKFLOWS {
                        checks = None;
                        continue;
                    }
                    workflows += 1;
                    match text().as_deref().and_then(checks_changes) {
                        Some(true) => {
                            checks = Some(true);
                            found().checks = checks;
                        }
                        None => checks = None,
                        Some(false) => {}
                    }
                }
                if blob.is_some() && !tests && test_file(name) {
                    tests = true;
                    found().tests = Some(true);
                }
            }
        }
    }
    let mut last = found();
    last.guide = guide;
    last.ready = ready;
    last.checks = checks;
    Some(())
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

// Package tools put a command here even when the project has no tests.
fn test_script(script: &str) -> bool {
    let script = script.trim().trim_end_matches(';');
    if script.is_empty() || script.to_ascii_lowercase().contains("no test specified") {
        return false;
    }
    let Some((print, end)) = script
        .split_once("&&")
        .or_else(|| script.split_once([';', '\n']))
    else {
        return true;
    };
    let mut exit = end.split_whitespace();
    !(matches!(print.split_whitespace().next(), Some("echo" | "printf"))
        && !print.contains([';', '&', '|', '\n'])
        && exit.next() == Some("exit")
        && exit
            .next()
            .is_some_and(|n| n.parse::<u8>().is_ok_and(|n| n != 0))
        && exit.next().is_none())
}

// Only the events directly under "on" count. An input, branch or command
// further in can have the very same name.
fn checks_changes(file: &str) -> Option<bool> {
    fn word(s: &str) -> &str {
        let s = s.trim();
        for quote in ['\'', '"'] {
            if let Some(word) = s.strip_prefix(quote).and_then(|s| s.strip_suffix(quote)) {
                return word;
            }
        }
        s
    }
    fn event(s: &str) -> Option<bool> {
        let name = word(s);
        if name.is_empty() || !name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_') {
            return None;
        }
        Some(matches!(name, "push" | "pull_request"))
    }

    let mut root = None;
    let mut under_on = false;
    let mut level = None;
    let mut changes = false;
    let mut jobs = false;
    let mut lines = file
        .trim_start_matches('\u{feff}')
        .lines()
        .map(|line| line.split('#').next().unwrap_or_default().trim_end())
        .filter(|line| !line.is_empty() && line.trim_start() != "---");
    while let Some(line) = lines.next() {
        let text = line.trim_start();
        let indent = line.len() - text.len();
        let (key, rest) = text.split_once(':').unwrap_or((text, ""));
        let value = if indent == *root.get_or_insert(indent) && !text.starts_with("- ") {
            if under_on && level.is_none() {
                return None;
            }
            jobs |= word(key) == "jobs";
            under_on = word(key) == "on" && rest.trim().is_empty();
            if word(key) != "on" || under_on {
                continue;
            }
            rest.trim()
        } else if under_on && indent == *level.get_or_insert(indent) {
            text
        } else {
            continue;
        };
        if !value.starts_with(['[', '{']) {
            let name = value.strip_prefix("- ").unwrap_or(value);
            changes |= event(name.split_once(':').map_or(name, |(key, _)| key))?;
            continue;
        }

        // A list or map can span lines. Commas inside a branch list or an
        // input definition don't start another event.
        under_on = false;
        let map = value.starts_with('{');
        let mut ends = Vec::new();
        let mut entry = String::new();
        'flow: for part in std::iter::once(value).chain(lines.by_ref()) {
            for (i, c) in part.char_indices() {
                if ends.len() == 1 && (c == ',' || ends.last() == Some(&c)) {
                    if !entry.trim().is_empty() {
                        let name = if map {
                            entry.split_once(':')?.0
                        } else {
                            &entry
                        };
                        changes |= event(name)?;
                    }
                    entry.clear();
                }
                match c {
                    '[' | '{' if !map && !ends.is_empty() => return None,
                    '[' => ends.push(']'),
                    '{' => ends.push('}'),
                    ']' | '}' => {
                        if ends.pop() != Some(c) {
                            return None;
                        }
                        if ends.is_empty() {
                            if i + 1 != part.len() {
                                return None;
                            }
                            break 'flow;
                        }
                    }
                    ',' if ends.len() == 1 => {}
                    _ if ends.len() == 1 => entry.push(c),
                    _ => {}
                }
            }
            entry.push(' ');
        }
        if !ends.is_empty() {
            return None;
        }
    }
    if under_on && level.is_none() {
        return None;
    }
    Some(changes && jobs)
}
