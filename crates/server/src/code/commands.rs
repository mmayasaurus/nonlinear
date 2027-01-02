//! The commands of Run and Test. They are in a file of this Mac and not in the database, so no
//! call, undo, import, automation or backup can write one. Only `runs::pane` does, with what a
//! person has said in the Mac's own window.
//!
//! What a project's file offers is only an offer. What stands behind a command is kept with the
//! yes to it, so that the next question can show what is different.

use std::collections::{BTreeMap, BTreeSet};
use std::os::unix::fs::MetadataExt;
use std::sync::{Mutex, PoisonError};

use nonlinear_core::RUN_COMMANDS;
use nonlinear_core::code::Fenced;
use nonlinear_wire::{CodeRunFound, CodeRunKind, hides_in};
use rustix::fs::{Mode, OFlags, open};
use serde::{Deserialize, Serialize};

use super::leads::{self, Behind, Found, JUST, MAKE, Trail, below, scripts};
use crate::chats::runner::{visible, visible_lines};
use crate::door::App;
use crate::refusal::Refusal;

const LOCAL: &str =
    "Nonlinear couldn’t read or save your commands. Check the data folder and try again.";
/// A command is one line that somebody reads whole.
const LONGEST: usize = 2000;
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
pub(super) fn checked(written: &str) -> Result<String, String> {
    let command = written.trim();
    if command.is_empty() {
        return Err("Enter a command.".into());
    }
    if command.len() > LONGEST {
        return Err("Commands can’t exceed 2,000 bytes. Save this command as a script in your project and run the script instead.".into());
    }
    if command.contains(['\n', '\r']) {
        return Err("Enter the command on one line. To run several commands, save them as a script in your project and run the script instead.".into());
    }
    if command.chars().any(char::is_control) || hides_in(command).iter().any(|(_, odd)| *odd) {
        return Err("This command contains a hidden character. Retype the command.".into());
    }
    match turned(command) {
        Some((c, name, instead)) => Err(format!(
            "This command contains {name} ({c}). Type {instead} instead, or put the character in quotes."
        )),
        None => Ok(command.into()),
    }
}

/// What a Mac or a page makes of a plain character while somebody types or copies it. The shell
/// takes it for a letter. In quotes it can be meant.
fn turned(command: &str) -> Option<(char, &'static str, &'static str)> {
    let mut quote = None;
    let mut chars = command.chars();
    while let Some(c) = chars.next() {
        match (quote, c) {
            (Some(open), c) if open == c => quote = None,
            (Some('\''), _) => {}
            (_, '\\') => {
                chars.next();
            }
            (Some(_), _) => {}
            (None, '\'' | '"') => quote = Some(c),
            (None, '–') => return Some((c, "an en dash", "- or --")),
            (None, '—') => return Some((c, "an em dash", "--")),
            (None, '“' | '”' | '„') => return Some((c, "a curly quotation mark", "\"")),
            (None, '‘' | '’' | '‚') => return Some((c, "a curly apostrophe", "'")),
            (None, '…') => return Some((c, "an ellipsis", "three dots")),
            _ => {}
        }
    }
    None
}

// ---- What the project offers ----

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

/// Whether `cargo run` surely finds the one program that it is to start: the package names it, or
/// there is only `src/main.rs`. `bins`: whether there is a folder for more of them. A text that
/// isn't taken apart here line by line says nothing for sure.
fn cargo_runs(text: &str, main: bool, bins: bool) -> bool {
    if text.contains("\"\"\"") || text.contains("'''") {
        return false;
    }
    let (mut table, mut is_package, mut names_one) = ("", false, false);
    // Another program, or other packages than this one.
    let mut has_more = bins;
    for line in text.lines().map(str::trim) {
        if line.starts_with('[') {
            let head = line.split_once('#').map_or(line, |(head, _)| head);
            table = head.trim_matches(['[', ']', ' ', '\t']);
            is_package |= table == "package";
            has_more |= table == "bin";
        } else if let Some((key, _)) = line.split_once('=') {
            match (table, key.trim().trim_matches('"')) {
                ("package", "default-run") => names_one = true,
                ("", "bin") | ("package", "autobins") | ("workspace", "default-members") => {
                    has_more = true;
                }
                _ => {}
            }
        }
    }
    is_package && (names_one || (main && !has_more))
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
        // With `./` in front no name is an option, and `CDPATH` doesn't count.
        dir => match shlex::try_quote(&format!("./{dir}")) {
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
    let text = |name: &str| match leads::read(root, &below(dir, name)) {
        Found::Text(text) => Some(text),
        _ => None,
    };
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
        } else if cargo_runs(
            &text,
            there("src/main.rs"),
            root.directory(&below(dir, "src/bin")).is_ok(),
        ) {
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

// ---- What is shown of it ----

/// Lines for somebody who decides by them. A letter of another alphabet can look like one of ours,
/// so each that isn't plain is named below.
pub(super) fn shown(text: &str) -> String {
    let mut odd: Vec<char> = Vec::new();
    for c in text.chars().filter(|c| !c.is_ascii()) {
        if !odd.contains(&c) {
            odd.push(c);
        }
    }
    let lines = visible_lines(text);
    if odd.is_empty() {
        return lines;
    }
    let alphabet = |c: char| match u32::from(c) {
        0xaa..=0x24f | 0x1e00..=0x1eff => "Latin ",
        0x370..=0x3ff | 0x1f00..=0x1fff => "Greek ",
        0x400..=0x52f | 0x1c80..=0x1c8f | 0x2de0..=0x2dff | 0xa640..=0xa69f => "Cyrillic ",
        0x530..=0x58f => "Armenian ",
        0x13a0..=0x13ff | 0xab70..=0xabbf => "Cherokee ",
        0xff01..=0xff5e => "wide ",
        _ => "",
    };
    let named = odd.iter().take(6).map(|&c| {
        format!(
            "{}{} (U+{:04X})",
            alphabet(c),
            visible(&c.to_string()),
            u32::from(c)
        )
    });
    let more = match odd.len().saturating_sub(6) {
        0 => String::new(),
        more => format!(", and {more} more"),
    };
    format!(
        "{lines}\n  Contains {}{more}",
        named.collect::<Vec<_>>().join(", ")
    )
}

/// All of it, for somebody who sees it for the first time.
pub(super) fn whole(trail: &Trail) -> String {
    let files = trail.files.iter();
    files
        .map(|one| format!("\n\n{}\n{}", visible(&one.file), shown(&one.text)))
        .collect()
}

/// What is different, file by file: the lines that were there, and those that are there now.
pub(super) fn difference(was: &[Behind], now: &Trail) -> String {
    let files: BTreeSet<&str> = was.iter().chain(&now.files).map(|one| &*one.file).collect();
    let of = |all: &[Behind], file: &str| -> Option<Vec<String>> {
        let one = all.iter().find(|one| one.file == file)?;
        Some(one.text.split('\n').map(str::to_owned).collect())
    };
    let mut said = String::new();
    for file in files {
        let (old, new) = (of(was, file), of(&now.files, file));
        if old == new {
            continue;
        }
        let (was, is) = (
            old.as_deref().unwrap_or_default(),
            new.as_deref().unwrap_or_default(),
        );
        let same = was.iter().zip(is).take_while(|(a, b)| a == b).count();
        let (was, is) = (&was[same..], &is[same..]);
        let end = was.iter().rev().zip(is.iter().rev());
        let end = end.take_while(|(a, b)| a == b).count();
        said.push_str(&format!("\n\n{}", visible(file)));
        let lines = |lines: &[String], none: &str| {
            if lines.iter().all(String::is_empty) {
                format!("  ({none})")
            } else {
                shown(&lines.join("\n"))
            }
        };
        // That a file isn't part of it any more is only sure if the whole way is.
        let gone = match (&new, now.lost.is_empty()) {
            (Some(_), _) => "nothing",
            (None, true) => "no longer used",
            (None, false) => "Nonlinear can’t tell",
        };
        let before = if old.is_some() { "nothing" } else { "not used" };
        said.push_str(&format!(
            "\nBefore\n{}\nNow\n{}",
            lines(&was[..was.len() - end], before),
            lines(&is[..is.len() - end], gone)
        ));
    }
    said
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn what_a_mac_makes_of_a_command_is_refused_by_name() {
        for (command, name) in [
            ("npm run test –watch", "an en dash (–)"),
            ("npm —watch", "an em dash (—)"),
            ("echo “a”", "a curly quotation mark (“)"),
            ("echo it’s", "a curly apostrophe (’)"),
            ("go test ./…", "an ellipsis (…)"),
        ] {
            assert!(checked(command).unwrap_err().contains(name), "{command}");
        }
        assert!(checked("echo '– “a” …' \"it’s\"").is_ok());
        assert!(shown("npm run t\u{435}st").ends_with("Contains Cyrillic \u{435} (U+0435)"));
        assert!(!shown("npm run test").contains("Contains"));
        assert!(has_rule("build:\n\ttest: no\ntest: build\n", "test"));
        assert!(!has_rule("test := 1\ntests: a\n", "test"));
    }

    #[test]
    fn cargo_run_is_only_offered_where_it_surely_runs() {
        let package = "[package] # ours\nname = \"a\"\n";
        let named = format!("{package}default-run = \"a\"\n[dependencies]\n");
        assert!(cargo_runs(package, true, false) && cargo_runs(&named, false, true));
        for (text, main, bins) in [
            (package.to_owned(), false, false),
            (package.to_owned(), true, true),
            (format!("{package}[[bin]]\nname = \"b\"\n"), true, false),
            (
                format!("bin = [{{ name = \"b\" }}]\n{package}"),
                true,
                false,
            ),
            (format!("{package}# default-run = \"a\"\n"), false, false),
            (
                format!("{package}description = \"default-run = 1\"\n"),
                false,
                false,
            ),
            (
                format!("{package}[package.metadata.a]\ndefault-run = \"a\"\n"),
                false,
                false,
            ),
            (
                format!("{package}about = \"\"\"\ndefault-run = 1\n\"\"\"\n"),
                false,
                false,
            ),
            (
                "[workspace]\nmembers = [\"a\"]\n# default-run\n".into(),
                true,
                false,
            ),
            (
                "[workspace.metadata]\ndefault-run = \"a\"\n".into(),
                false,
                false,
            ),
        ] {
            assert!(!cargo_runs(&text, main, bins), "{text}");
        }
    }
}
