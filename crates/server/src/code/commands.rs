//! The commands of Run and Test. They are in a file of this Mac and not in the database, so no
//! call, undo, import, automation or backup can write one. Only `runs::pane` does, with what a
//! person has said in the Mac's own window.
//!
//! What a project's file offers is only an offer. What stands behind a command is kept with the
//! yes to it, so that the next question can show what is different.

use std::collections::{BTreeMap, BTreeSet};
use std::io::{ErrorKind, Read};
use std::os::unix::fs::MetadataExt;
use std::path::Path;
use std::sync::{Mutex, PoisonError};

use nonlinear_core::RUN_COMMANDS;
use nonlinear_core::code::{Fenced, holds_passwords, inside};
use nonlinear_wire::{CodeRunFound, CodeRunKind, hides_in};
use rustix::fs::{Mode, OFlags, open};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::chats::runner::{visible, visible_lines};
use crate::door::App;
use crate::refusal::Refusal;

const LOCAL: &str =
    "Nonlinear couldn’t read or save your commands. Check the data folder and try again.";
/// A command is one line that somebody reads whole.
const LONGEST: usize = 2000;
/// So much of a file is read to say what a command does.
const FILE: u64 = 64 * 1024;
/// So many folders are looked into for a project below the top.
const FOLDERS: usize = 200;
/// So many commands are offered.
const OFFERED: usize = 5;
static WRITING: Mutex<()> = Mutex::new(());

#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Kept {
    pub command: String,
    /// As it was when the owner last said yes.
    pub behind: Vec<Behind>,
    /// What it was before the last change, so that nothing typed is lost.
    pub before: Option<String>,
}

/// What a file of the project says that a command does.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Behind {
    pub file: String,
    pub text: String,
}

/// By the repository, so that all its work folders have the same.
type All = BTreeMap<String, BTreeMap<CodeRunKind, Kept>>;

fn all(app: &App) -> Result<All, Refusal> {
    let refused = || Refusal::invalid(LOCAL);
    let flags = OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NONBLOCK | OFlags::NOFOLLOW;
    let file = match open(app.store.dir().join(RUN_COMMANDS), flags, Mode::empty()) {
        Ok(fd) => std::fs::File::from(fd),
        Err(rustix::io::Errno::NOENT) => return Ok(All::new()),
        Err(_) => return Err(refused()),
    };
    if !file.metadata().is_ok_and(|m| m.is_file() && m.nlink() == 1) {
        return Err(refused());
    }
    serde_json::from_reader(file).map_err(|_| refused())
}

pub(crate) fn kept(
    app: &App,
    repository: &str,
    kind: CodeRunKind,
) -> Result<Option<Kept>, Refusal> {
    let found = all(app)?.remove(repository);
    Ok(found.and_then(|mut of| of.remove(&kind)))
}

/// Only after a yes in the pane.
pub(super) fn keep(
    app: &App,
    repository: &str,
    kind: CodeRunKind,
    next: Kept,
) -> Result<(), Refusal> {
    let _one = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    let mut all = all(app)?;
    app.in_place()?;
    all.entry(repository.into()).or_default().insert(kind, next);
    let bytes = serde_json::to_vec(&all).map_err(|_| Refusal::invalid(LOCAL))?;
    crate::lately::write_local(app.store.dir(), RUN_COMMANDS, ".run-commands-", &bytes)
        .map_err(|_| Refusal::invalid(LOCAL))
}

/// What somebody has written in the pane, if it can be a command.
pub(super) fn checked(written: &str) -> Result<String, &'static str> {
    let command = written.trim();
    if command.is_empty() {
        return Err("Write a command first.");
    }
    if command.len() > LONGEST {
        return Err("This command is too long. Put it into a script in the project, and run that.");
    }
    if command.contains(['\n', '\r']) {
        return Err(
            "A command is one line. Put several into a script in the project, and run that.",
        );
    }
    if command.chars().any(char::is_control) || hides_in(command).iter().any(|(_, odd)| *odd) {
        return Err("This command has a character that can’t be seen. Type it again.");
    }
    Ok(command.into())
}

// ---- What the project offers ----

/// What stands for a file that wasn't read. It is said each time, because nobody can tell whether it
/// changed.
const UNREAD: &str = "Not read by Nonlinear";

/// A file of the work folder as text. Nothing if it isn't there. One that may hold passwords is
/// never read into here: what stands behind a command is shown, and kept.
fn read(root: &Fenced, path: &str) -> Option<String> {
    let unread = || Some(UNREAD.to_owned());
    let file = match root.file(path) {
        Ok(file) => file,
        Err(error) if error.kind() == ErrorKind::NotFound => return None,
        // A folder, a link, or one with a second name somewhere else.
        Err(_) if root.directory(path).is_ok() => return None,
        Err(_) => return unread(),
    };
    if holds_passwords(path, &[]) {
        return unread();
    }
    let mut bytes = Vec::new();
    if file.take(FILE + 1).read_to_end(&mut bytes).is_err()
        || bytes.len() as u64 > FILE
        || holds_passwords(path, &bytes)
    {
        return unread();
    }
    String::from_utf8(bytes).ok().or_else(unread)
}

/// The files that nobody can say anything about, for the pane.
pub(super) fn unread(behind: &[Behind]) -> String {
    let files = behind.iter().filter(|one| one.text == UNREAD);
    files
        .map(|one| {
            format!(
                "\n\nNonlinear can’t tell whether {} changed. Look at it yourself if you’re not sure.",
                visible(&one.file)
            )
        })
        .collect()
}

fn below(dir: &str, name: &str) -> String {
    match dir {
        "" => name.into(),
        dir => format!("{dir}/{name}"),
    }
}

fn scripts(text: &str) -> Option<BTreeMap<String, String>> {
    let value: Value = serde_json::from_str(text).ok()?;
    let scripts = value.get("scripts").and_then(Value::as_object);
    let line = |(name, line): (&String, &Value)| Some((name.clone(), line.as_str()?.to_owned()));
    Some(scripts.into_iter().flatten().filter_map(line).collect())
}

const MAKE: [&str; 3] = ["GNUmakefile", "makefile", "Makefile"];
const JUST: [&str; 3] = ["justfile", "Justfile", ".justfile"];

/// Whether a file for make or just has this at the beginning of a rule.
fn has_rule(text: &str, name: &str) -> bool {
    text.lines().any(|line| {
        let rest = line.strip_prefix('@').unwrap_or(line).strip_prefix(name);
        rest.and_then(|rest| rest.split_once(':'))
            .is_some_and(|(before, after)| {
                (before.is_empty() || before.starts_with(' ')) && !after.starts_with('=')
            })
    })
}

/// What the project's own files offer, the likeliest first. Nothing of it is ever run without the
/// pane. The words of these commands are ours: a file only decides which of them are offered.
pub(crate) fn found(root: &Fenced, kind: CodeRunKind) -> Vec<CodeRunFound> {
    let mut found = Vec::new();
    found_in(root, "", kind, &mut found);
    if found.is_empty() {
        // Only the names. Each file goes through the fence again.
        let names = std::fs::read_dir(root.path())
            .into_iter()
            .flatten()
            .flatten();
        let mut names: Vec<String> = names
            .filter_map(|entry| entry.file_name().into_string().ok())
            .filter(|name| !name.starts_with('.') && name != "node_modules" && name != "target")
            .filter(|name| checked(name).is_ok())
            .take(FOLDERS)
            .collect();
        names.sort_unstable();
        for name in names {
            if root.directory(&name).is_ok() {
                found_in(root, &name, kind, &mut found);
            }
        }
    }
    found.into_iter().take(OFFERED).collect()
}

fn found_in(root: &Fenced, dir: &str, kind: CodeRunKind, found: &mut Vec<CodeRunFound>) {
    let is_test = kind == CodeRunKind::Test;
    let go = match dir {
        "" => String::new(),
        dir => match shlex::try_quote(dir) {
            Ok(dir) => format!("cd {dir} && "),
            Err(_) => return,
        },
    };
    let mut add = |command: String, file: &str| {
        found.push(CodeRunFound {
            command: format!("{go}{command}"),
            from: below(dir, file),
        });
    };
    let there = |name: &str| root.file(&below(dir, name)).is_ok();
    let text = |name: &str| read(root, &below(dir, name));
    if let Some(scripts) = text("package.json").as_deref().and_then(scripts) {
        let with = [
            ("pnpm-lock.yaml", "pnpm"),
            ("yarn.lock", "yarn"),
            ("bun.lock", "bun"),
            ("bun.lockb", "bun"),
        ];
        let with = with.iter().find(|(lock, _)| there(lock));
        let with = with.map_or("npm", |(_, program)| program);
        let names: &[&str] = if is_test {
            &["test"]
        } else {
            &["dev", "start"]
        };
        for name in names {
            let line = scripts.get(*name);
            // This is what `npm init` writes where there are no tests.
            if line.is_some_and(|line| !line.contains("no test specified")) {
                add(format!("{with} run {name}"), "package.json");
            }
        }
    }
    if let Some(text) = text("Cargo.toml") {
        let many = text.lines().any(|line| line.trim() == "[workspace]");
        if is_test {
            let all = if many { " --workspace" } else { "" };
            add(format!("cargo test{all}"), "Cargo.toml");
        } else if there("src/main.rs") || text.contains("default-run") {
            add("cargo run".into(), "Cargo.toml");
        }
    }
    let rules: &[&str] = if is_test {
        &["test", "check"]
    } else {
        &["dev", "run", "start", "serve"]
    };
    for (program, files) in [("make", MAKE), ("just", JUST)] {
        let file = files.iter().find_map(|name| Some((name, text(name)?)));
        if let Some((file, text)) = file
            && let Some(rule) = rules.iter().find(|rule| has_rule(&text, rule))
        {
            add(format!("{program} {rule}"), file);
        }
    }
    if is_test && text("pyproject.toml").is_some_and(|text| text.contains("pytest")) {
        let uv = if there("uv.lock") { "uv run " } else { "" };
        add(format!("{uv}pytest"), "pyproject.toml");
    }
}

// ---- What stands behind a command ----

/// Where one simple command ends and another begins.
const BETWEEN: [char; 5] = [';', '&', '|', '(', ')'];

fn words(line: &str) -> Vec<String> {
    line.split(|c: char| c.is_whitespace() || "'\"`".contains(c))
        .filter(|word| !word.is_empty())
        .map(str::to_owned)
        .collect()
}

/// What the files of the project say that this command does, so far as anybody can tell from
/// outside. Rather too much than too little: whatever is in here is asked about again when it
/// changes. A program that such a line starts can change too, and nobody sees that here.
pub(super) fn behind(root: &Fenced, command: &str) -> Vec<Behind> {
    // `cd web`, `--prefix web` and `-C web`: it can be meant in each of them.
    let mut dirs: Vec<String> = vec![String::new()];
    for word in words(&command.replace(BETWEEN, " ")) {
        let word = word.trim_start_matches("./").trim_end_matches('/');
        if !word.is_empty() && !dirs.iter().any(|dir| dir == word) && root.directory(word).is_ok() {
            dirs.push(word.into());
        }
    }
    let mut behind: BTreeMap<String, String> = BTreeMap::new();
    for part in command.split(BETWEEN) {
        let part = words(part);
        let is_before = |word: &&String| {
            word.contains('=') || ["exec", "env", "time", "nohup", "command"].contains(&&***word)
        };
        let mut part = part.iter().skip_while(is_before);
        let Some(first) = part.next() else { continue };
        let rest: Vec<&str> = part.map(String::as_str).collect();
        let program = Path::new(first).file_name().and_then(|name| name.to_str());
        let mut files: Vec<(&str, bool)> = vec![(first, false)];
        match program.unwrap_or_default() {
            "npm" | "pnpm" | "yarn" | "bun" => files.push(("package.json", true)),
            "make" | "gmake" => {
                files.extend(MAKE.iter().chain(&rest).map(|name| (*name, false)));
            }
            "just" => files.extend(JUST.iter().chain(&rest).map(|name| (*name, false))),
            // It can name another program for a word, or for starting what was built.
            "cargo" => {
                files.extend([(".cargo/config.toml", false), (".cargo/config", false)]);
            }
            "sh" | "bash" | "zsh" | "node" | "deno" | "python" | "python3" | "ruby" | "perl"
            | "php" | "tsx" | "source" | "." => {
                let script = rest.iter().find(|word| !word.starts_with('-'));
                files.extend(script.map(|word| (*word, false)));
            }
            _ => {}
        }
        for dir in &dirs {
            for (file, is_package) in &files {
                let path = below(dir, file.trim_start_matches("./"));
                if !inside(&path) {
                    continue;
                }
                let Some(text) = read(root, &path) else {
                    continue;
                };
                let text = match is_package.then(|| scripts(&text)).flatten() {
                    Some(scripts) => lines_of(&scripts, &rest),
                    None => text,
                };
                if !text.is_empty() {
                    behind.insert(path, text);
                }
            }
        }
    }
    behind
        .into_iter()
        .map(|(file, text)| Behind { file, text })
        .collect()
}

/// The lines of these scripts, with those that npm runs before and after them, and those that one
/// of them names.
fn lines_of(scripts: &BTreeMap<String, String>, named: &[&str]) -> String {
    let mut to_see: Vec<String> = named.iter().map(|word| (*word).to_owned()).collect();
    if named.iter().any(|word| ["t", "tst"].contains(word)) {
        to_see.push("test".into());
    }
    let mut seen = BTreeSet::new();
    while let Some(name) = to_see.pop() {
        let Some(line) = scripts.get(&name) else {
            continue;
        };
        if !seen.insert(name.clone()) {
            continue;
        }
        to_see.extend([format!("pre{name}"), format!("post{name}")]);
        // `run-p lint:*` names them by a pattern.
        if line.contains('*') {
            to_see.extend(scripts.keys().cloned());
        }
        to_see.extend(words(&line.replace(BETWEEN, " ")));
    }
    let lines = seen
        .iter()
        .filter_map(|name| Some(format!("{name}: {}", scripts.get(name)?)));
    lines.collect::<Vec<_>>().join("\n")
}

/// All of it, for somebody who sees it for the first time.
pub(super) fn whole(behind: &[Behind]) -> String {
    behind
        .iter()
        .filter(|one| one.text != UNREAD)
        .map(|one| format!("\n\n{}\n{}", visible(&one.file), visible_lines(&one.text)))
        .collect()
}

/// What is different, file by file: the lines that were there, and those that are there now.
pub(super) fn difference(was: &[Behind], now: &[Behind]) -> String {
    let files: BTreeSet<&str> = was.iter().chain(now).map(|one| &*one.file).collect();
    let of = |all: &[Behind], file: &str| -> Vec<String> {
        let text = all
            .iter()
            .find(|one| one.file == file)
            .map(|one| &*one.text);
        let text = text.unwrap_or_default();
        text.split('\n').map(str::to_owned).collect()
    };
    let mut said = String::new();
    for file in files {
        let (was, now) = (of(was, file), of(now, file));
        if was == now {
            continue;
        }
        let same = was.iter().zip(&now).take_while(|(a, b)| a == b).count();
        let (was, now) = (&was[same..], &now[same..]);
        let end = was.iter().rev().zip(now.iter().rev());
        let end = end.take_while(|(a, b)| a == b).count();
        said.push_str(&format!("\n\n{}", visible(file)));
        for (title, lines) in [
            ("Before", &was[..was.len() - end]),
            ("Now", &now[..now.len() - end]),
        ] {
            let lines = if lines.iter().all(String::is_empty) {
                "  (nothing)".to_owned()
            } else {
                visible_lines(&lines.join("\n"))
            };
            said.push_str(&format!("\n{title}\n{lines}"));
        }
    }
    said
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    /// What is asked about again is decided here, and a line that was left out would run unasked.
    #[test]
    fn a_script_brings_along_what_it_starts() {
        let all = scripts(
            r#"{"scripts":{"test":"npm run lint && vitest","pretest":"node make.js",
                "lint":"eslint .","dev":"vite","all":"run-p lint:*","lint:css":"style"}}"#,
        )
        .unwrap();
        assert_eq!(
            lines_of(&all, &["run", "test"]),
            "lint: eslint .\npretest: node make.js\ntest: npm run lint && vitest"
        );
        assert_eq!(lines_of(&all, &["t"]), lines_of(&all, &["test"]));
        assert_eq!(lines_of(&all, &["run", "dev"]), "dev: vite");
        assert!(lines_of(&all, &["all"]).contains("lint:css: style"));
        assert!(has_rule("build:\n\ttest: no\ntest: build\n", "test"));
        assert!(!has_rule("test := 1\ntests: a\n", "test"));
    }
}
