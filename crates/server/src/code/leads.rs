//! Where a command leads, so far as the files of the project say it. This is the only place that
//! reads a command.
//!
//! It follows plain commands, one after another, and the scripts they name. Where it isn't sure, it
//! stops and says so: a wrong line would be worse than none, because somebody says yes to it. So
//! what isn't known here is never taken for harmless. It ends in `Lost`, and the question says that
//! each time.

use std::collections::{BTreeMap, BTreeSet};
use std::io::{ErrorKind, Read};

use nonlinear_core::code::{Fenced, holds_passwords};
use nonlinear_core::{AddedLine, keys_in};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::chats::runner::visible;

/// So much of a file is read to say what a command does.
const FILE: u64 = 64 * 1024;
/// So deep does one script lead to another, and so many lines are followed in all.
const DEEP: usize = 8;
const STEPS: usize = 500;

/// What a file of the project says that a command does.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Behind {
    pub file: String,
    pub text: String,
}

/// Where nobody can tell what comes.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum Lost {
    /// The command, or a line that it leads to, can't be followed to its end.
    Command,
    /// This isn't there, is a link, or is outside of the work folder.
    Place(String),
    /// This may hold passwords. It is never read into a question, or into what is kept.
    Passwords(String),
    /// This couldn't be read as text.
    Unread(String),
}

#[derive(Clone, PartialEq)]
pub(super) struct Trail {
    pub files: Vec<Behind>,
    pub lost: Vec<Lost>,
}

impl Trail {
    /// What the question says each time, whether something has changed or not.
    pub(super) fn cant_tell(&self) -> String {
        let said = self.lost.iter().map(|lost| match lost {
            Lost::Command => "\n\nNonlinear can’t tell everything this command leads to. If you’re unsure, check the project’s files before running it.".to_owned(),
            Lost::Place(path) => format!(
                "\n\nNonlinear can’t tell what {} leads to. It’s missing, a link, or outside the work folder.",
                visible(path)
            ),
            Lost::Passwords(path) => {
                let path = visible(path);
                format!("\n\n{path} isn’t shown because it may contain passwords. Nonlinear can’t tell whether {path} changed.")
            }
            Lost::Unread(path) => format!(
                "\n\nNonlinear can’t tell whether {} changed. If you’re unsure, check the file before running the command.",
                visible(path)
            ),
        });
        said.collect()
    }
}

/// Files in which the programs here keep keys, or can. `holds_passwords` has the others.
const KEYS: [&str; 13] = [
    ".yarnrc.yml",
    ".yarnrc",
    "bunfig.toml",
    "pip.conf",
    "pip.ini",
    ".condarc",
    "gradle.properties",
    "local.properties",
    "settings.xml",
    "nuget.config",
    "auth.json",
    ".docker/config.json",
    ".vault-token",
];
/// Words in the name of a file. Here they are enough not to show it, as they are for a quotation in
/// `code-quote.ts`: all that is known there is known here. `holds_passwords` doesn't go by them,
/// because it also hides files in the Code tab, and `password-field.tsx` is an ordinary one.
const TELLING: [&str; 7] = [
    "secret",
    "credential",
    "password",
    "passwd",
    "private_key",
    "private-key",
    "privatekey",
];

fn may_hold_keys(path: &str) -> bool {
    let low = format!("/{}", path.to_lowercase());
    let (folders, name) = low.rsplit_once('/').unwrap_or_default();
    holds_passwords(path, &[])
        || TELLING.iter().any(|word| name.contains(word))
        || folders
            .split('/')
            .any(|one| matches!(one, "secrets" | "credentials"))
        || low.contains("/.cargo/")
        || KEYS.iter().any(|name| low.ends_with(&format!("/{name}")))
}

pub(super) enum Found {
    Text(String),
    Nothing,
    Lost(Lost),
}

/// A file of the work folder as text, unless it may hold a password or a key.
pub(super) fn read(root: &Fenced, path: &str) -> Found {
    let file = match root.file(path) {
        Ok(file) => file,
        Err(error) if error.kind() == ErrorKind::NotFound => return Found::Nothing,
        // A folder, a link, or one with a second name somewhere else.
        Err(_) => return Found::Lost(Lost::Unread(path.into())),
    };
    if may_hold_keys(path) {
        return Found::Lost(Lost::Passwords(path.into()));
    }
    let mut bytes = Vec::new();
    if file.take(FILE + 1).read_to_end(&mut bytes).is_err() || bytes.len() as u64 > FILE {
        return Found::Lost(Lost::Unread(path.into()));
    }
    if holds_passwords(path, &bytes) {
        return Found::Lost(Lost::Passwords(path.into()));
    }
    let Ok(text) = String::from_utf8(bytes) else {
        return Found::Lost(Lost::Unread(path.into()));
    };
    let lines = text.lines().zip(1..).map(|(text, line)| AddedLine {
        path: path.into(),
        line,
        text: text.into(),
    });
    if !keys_in(&lines.collect::<Vec<_>>()).is_empty() {
        return Found::Lost(Lost::Passwords(path.into()));
    }
    Found::Text(text)
}

pub(super) fn below(dir: &str, name: &str) -> String {
    match dir {
        "" => name.into(),
        dir => format!("{dir}/{name}"),
    }
}

pub(super) fn scripts(text: &str) -> Option<BTreeMap<String, String>> {
    let value: Value = serde_json::from_str(text).ok()?;
    let scripts = value.get("scripts").and_then(Value::as_object);
    let line = |(name, line): (&String, &Value)| Some((name.clone(), line.as_str()?.to_owned()));
    Some(scripts.into_iter().flatten().filter_map(line).collect())
}

/// In the order in which each program looks for its own.
pub(super) const MAKE: [&str; 3] = ["GNUmakefile", "makefile", "Makefile"];
pub(super) const JUST: [&str; 3] = ["justfile", "Justfile", ".justfile"];

/// What comes after one simple command.
#[derive(Clone, Copy, PartialEq)]
enum Then {
    And,
    Or,
    Next,
    Beside,
    Pipe,
    End,
}

/// The simple commands of a line, as the shell takes them apart, and whether that is all of it.
/// Whatever the shell does more than that ends it: a variable, a pattern, a group, a redirection.
fn commands(line: &str) -> (Vec<(Vec<String>, Then)>, bool) {
    let mut all = Vec::new();
    let mut quote = None;
    let mut from = 0;
    let mut chars = line.char_indices().peekable();
    let words = |text: &str| shlex::split(text).filter(|words| !words.is_empty());
    while let Some((at, c)) = chars.next() {
        let (then, long) = match (quote, c) {
            (Some(open), c) if open == c => {
                quote = None;
                continue;
            }
            (Some('\''), _) => continue,
            (_, '\\') => {
                chars.next();
                continue;
            }
            (_, '$' | '`') => return (all, false),
            (Some(_), _) => continue,
            (None, '\'' | '"') => {
                quote = Some(c);
                continue;
            }
            (None, c) if "(){}<>*?[]~!#\n\r".contains(c) => return (all, false),
            (None, ';') => (Then::Next, false),
            (None, '&') if chars.peek().is_some_and(|(_, c)| *c == '&') => (Then::And, true),
            (None, '|') if chars.peek().is_some_and(|(_, c)| *c == '|') => (Then::Or, true),
            (None, '&') => (Then::Beside, false),
            (None, '|') => (Then::Pipe, false),
            _ => continue,
        };
        let Some(command) = words(&line[from..at]) else {
            return (all, false);
        };
        if long {
            chars.next();
        }
        // `&>` and `|&` are about the output, and not the end of a command.
        if chars.peek().is_some_and(|(_, c)| "&|;>".contains(*c)) {
            return (all, false);
        }
        all.push((command, then));
        from = at + if long { 2 } else { 1 };
    }
    let rest = &line[from..];
    if quote.is_some() {
        return (all, false);
    }
    if rest.trim().is_empty() {
        let may_end = matches!(all.last(), None | Some((_, Then::Next | Then::Beside)));
        return (all, may_end);
    }
    match words(rest) {
        Some(command) => {
            all.push((command, Then::End));
            (all, true)
        }
        None => (all, false),
    }
}

/// A path from here, if it stays below the top. Each folder on the way is looked at later.
fn from_here(dir: &str, path: &str) -> Option<String> {
    let mut at: Vec<&str> = dir.split('/').filter(|name| !name.is_empty()).collect();
    if path.is_empty() || path.starts_with('/') {
        return None;
    }
    let mut goes_up = true;
    for name in path.split('/') {
        match name {
            "" | "." => {}
            // Behind a name this is another folder if that is a link.
            ".." if goes_up => {
                at.pop()?;
            }
            ".." => return None,
            name => {
                goes_up = false;
                at.push(name);
            }
        }
    }
    Some(at.join("/"))
}

/// The folder and those above it, up to the top of the work folder.
fn upwards(dir: &str) -> impl Iterator<Item = &str> {
    fn above<'a>(dir: &&'a str) -> Option<&'a str> {
        let (above, _) = dir.rsplit_once('/').unwrap_or(("", dir));
        (!dir.is_empty()).then_some(above)
    }
    std::iter::successors(Some(dir), above)
}

/// `A=b` in front of a command. One of any other name can lead it somewhere else.
fn is_set(word: &str) -> Option<bool> {
    const PLAIN: [&str; 12] = [
        "NODE_ENV",
        "CI",
        "PORT",
        "HOST",
        "DEBUG",
        "RUST_LOG",
        "RUST_BACKTRACE",
        "FORCE_COLOR",
        "NO_COLOR",
        "TZ",
        "LANG",
        "LC_ALL",
    ];
    let (name, _) = word.split_once('=')?;
    let mut chars = name.chars();
    let first = chars.next()?;
    ((first.is_ascii_alphabetic() || first == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_'))
    .then(|| PLAIN.contains(&name))
}

/// Programs at which the trail ends. They run the code and the tests of the project, which
/// nobody could list, and no other command that somebody could take for this one.
const ENDS: [&str; 38] = [
    "true",
    "false",
    ":",
    "echo",
    "printf",
    "sleep",
    "touch",
    "mkdir",
    "pwd",
    "exit",
    "wait",
    "vite",
    "vitest",
    "jest",
    "mocha",
    "ava",
    "playwright",
    "cypress",
    "tsc",
    "eslint",
    "prettier",
    "stylelint",
    "biome",
    "next",
    "nuxt",
    "astro",
    "webpack",
    "rollup",
    "esbuild",
    "parcel",
    "pytest",
    "ruff",
    "mypy",
    "go",
    "swift",
    "rustc",
    "rspec",
    "phpunit",
];

fn is_flags(word: &str, of: &str) -> bool {
    word.strip_prefix('-')
        .is_some_and(|rest| !rest.is_empty() && rest.chars().all(|c| of.contains(c)))
}

struct Follows<'a> {
    root: &'a Fenced,
    files: BTreeMap<String, String>,
    /// By the file, and then by the name of the script.
    packages: BTreeMap<String, BTreeMap<String, String>>,
    lost: BTreeSet<Lost>,
    deep: usize,
    steps: usize,
}

pub(super) fn follow(root: &Fenced, command: &str) -> Trail {
    let mut follows = Follows {
        root,
        files: BTreeMap::new(),
        packages: BTreeMap::new(),
        lost: BTreeSet::new(),
        deep: 0,
        steps: 0,
    };
    let _ = follows.line(command, "");
    for (file, scripts) in follows.packages {
        let lines = scripts.iter().map(|(name, line)| format!("{name}: {line}"));
        follows
            .files
            .insert(file, lines.collect::<Vec<_>>().join("\n"));
    }
    Trail {
        files: follows
            .files
            .into_iter()
            .map(|(file, text)| Behind { file, text })
            .collect(),
        lost: follows.lost.into_iter().collect(),
    }
}

impl Follows<'_> {
    /// Gives back in which folder the next line begins. Nothing if nobody can say that, or what
    /// the words of the next line mean by then. Whoever has a next line then says that it is lost.
    fn line(&mut self, line: &str, dir: &str) -> Option<String> {
        self.steps += 1;
        if self.deep >= DEEP || self.steps > STEPS {
            return self.lose(Lost::Command);
        }
        let (all, is_whole) = commands(line);
        let mut dir = dir.to_owned();
        let mut before = Then::Next;
        // Whether a `cd` stands in this list, and whether it surely runs.
        let mut went: Option<bool> = None;
        for (words, then) in &all {
            if before == Then::Next || before == Then::Beside {
                went = None;
            }
            if let Some(to) = self.command(words, &dir)? {
                // In a pipe or beside the others it is a shell of its own that goes there.
                if matches!(before, Then::Pipe | Then::Or)
                    || matches!(then, Then::Pipe | Then::Or | Then::Beside)
                {
                    return self.lose(Lost::Command);
                }
                went = Some(before != Then::And && went != Some(false));
                dir = to;
            }
            let goes_back = match then {
                Then::Beside => went.is_some(),
                Then::Or | Then::Next => went == Some(false),
                _ => false,
            };
            if goes_back {
                return self.lose(Lost::Command);
            }
            before = *then;
        }
        if !is_whole {
            return self.lose(Lost::Command);
        }
        // Behind an `&&` nobody knows whether it went there.
        (went != Some(false)).then_some(dir)
    }

    fn lose<T>(&mut self, what: Lost) -> Option<T> {
        self.lost.insert(what);
        None
    }

    /// One simple command. Gives back the folder that it goes to, if it is a `cd`, and nothing at
    /// all if nobody can say what comes after it.
    fn command(&mut self, words: &[String], dir: &str) -> Option<Option<String>> {
        let mut words: Vec<&str> = words.iter().map(String::as_str).collect();
        // Something else than `command` stands in front. Then `cd` can be a program of its own,
        // which leads nobody anywhere.
        let mut in_front = false;
        loop {
            match *words.first()? {
                "exec" | "time" | "nohup" | "command" | "env"
                    if words.get(1).is_some_and(|next| !next.starts_with('-')) =>
                {
                    in_front |= words.remove(0) != "command";
                }
                word => match is_set(word) {
                    Some(true) if words.len() > 1 => {
                        words.remove(0);
                        in_front = true;
                    }
                    Some(_) => return self.lose(Lost::Command),
                    None => break,
                },
            }
        }
        let (program, args) = words.split_first()?;
        match *program {
            "cd" if in_front => return self.lose(Lost::Command),
            "cd" => return self.cd(args, dir).map(Some),
            // Whatever stands in there can change what every word after it means.
            "source" | "." => {
                if let [file] = args
                    && let Some(path) = self.place(dir, file)
                {
                    self.file(&path);
                }
                return self.lose(Lost::Command);
            }
            "sh" | "bash" | "zsh" | "dash" => self.shell(args, dir),
            "npm" | "pnpm" | "yarn" | "bun" => self.package(program, args, dir),
            "make" | "gmake" | "just" => self.rules(program, args, dir),
            "cargo" => self.cargo(args, dir),
            "node" | "deno" | "python" | "python3" | "ruby" | "perl" | "php" | "tsx" => {
                // Such a file can bring in any other one.
                self.lost.insert(Lost::Command);
                if let Some(script) = args.first().filter(|word| !word.starts_with('-'))
                    && let Some(path) = self.place(dir, script)
                {
                    self.file(&path);
                }
            }
            program if ENDS.contains(&program) => {}
            program if program.contains('/') => {
                let path = self.place(dir, program)?;
                let text = self.file(&path)?;
                self.script(&text, dir);
            }
            _ => return self.lose(Lost::Command),
        }
        Some(None)
    }

    fn place(&mut self, dir: &str, path: &str) -> Option<String> {
        match from_here(dir, path) {
            Some(place) => Some(place),
            None => self.lose(Lost::Place(path.into())),
        }
    }

    fn cd(&mut self, args: &[&str], dir: &str) -> Option<String> {
        let [to] = args else {
            return self.lose(Lost::Command);
        };
        if to.starts_with('-') {
            return self.lose(Lost::Command);
        }
        let place = self.place(dir, to)?;
        if self.root.directory(&place).is_err() {
            return self.lose(Lost::Place(place));
        }
        Some(place)
    }

    /// A file that has to be there. Its text, if that can be shown.
    fn file(&mut self, path: &str) -> Option<String> {
        match read(self.root, path) {
            Found::Text(text) => {
                self.files.insert(path.into(), text.clone());
                Some(text)
            }
            Found::Nothing => self.lose(Lost::Place(path.into())),
            Found::Lost(why) => self.lose(why),
        }
    }

    /// Says of settings with keys in them that they count here, also those of a folder above.
    fn settings(&mut self, dir: &str, names: &[&str]) {
        for dir in upwards(dir) {
            for name in names {
                let path = below(dir, name);
                let there = self.root.file(&path);
                if !there.is_err_and(|error| error.kind() == ErrorKind::NotFound) {
                    self.lost.insert(Lost::Passwords(path));
                }
            }
        }
    }

    fn inside(&mut self, follow: impl FnOnce(&mut Self)) {
        self.deep += 1;
        follow(self);
        self.deep -= 1;
    }

    fn shell(&mut self, args: &[&str], dir: &str) {
        let args: Vec<&str> = args
            .iter()
            .copied()
            .skip_while(|word| is_flags(word, "eux"))
            .collect();
        match args[..] {
            ["-c", line] => self.inside(|it| {
                let _ = it.line(line, dir);
            }),
            [script, ..] if !script.starts_with('-') => {
                if let Some(path) = self.place(dir, script)
                    && let Some(text) = self.file(&path)
                {
                    self.lines(&text, dir);
                }
            }
            _ => {
                self.lost.insert(Lost::Command);
            }
        }
    }

    /// A file that is a program. By its first line it can be one for anything.
    fn script(&mut self, text: &str, dir: &str) {
        let first = text.lines().next().unwrap_or_default();
        let by = first.strip_prefix("#!").map(str::split_whitespace);
        let is_shell = by.is_none_or(|by| {
            let by: Vec<&str> = by.collect();
            matches!(
                by[..],
                ["/bin/sh" | "/bin/bash" | "/bin/zsh"]
                    | ["/usr/bin/env", "sh" | "bash" | "zsh"]
            ) || matches!(by[..], ["/bin/sh" | "/bin/bash" | "/bin/zsh", flags] if is_flags(flags, "eux"))
        });
        if is_shell {
            self.lines(text, dir);
        } else {
            self.lost.insert(Lost::Command);
        }
    }

    fn lines(&mut self, text: &str, dir: &str) {
        self.inside(|it| {
            let mut at = Some(dir.to_owned());
            // Only these two are nothing for the shell. Any other space, and the end of a line from
            // Windows, belongs to a word, and then a `cd` goes nowhere.
            for line in text.split('\n').map(|line| line.trim_matches([' ', '\t'])) {
                let words = line.split_whitespace().collect::<Vec<_>>();
                let sets = matches!(words[..], ["set", flags] if is_flags(flags, "eux"));
                if line.is_empty() || line.starts_with('#') || sets {
                    continue;
                }
                let Some(dir) = &at else {
                    it.lost.insert(Lost::Command);
                    return;
                };
                at = it.line(line, dir);
            }
        });
    }

    fn package(&mut self, program: &str, args: &[&str], dir: &str) {
        let is_quiet =
            |word: &&&str| !["-s", "--silent", "-q", "--quiet", "--if-present"].contains(*word);
        // What stands behind `--` is for the script.
        let args: Vec<&str> = args
            .iter()
            .take_while(|word| **word != "--")
            .filter(is_quiet)
            .copied()
            .collect();
        let name = match args[..] {
            ["run", name, ..] => Some(name),
            ["run-script", name, ..] if program == "npm" => Some(name),
            ["test", ..] if program != "bun" => Some("test"),
            ["start", ..] if program != "bun" => Some("start"),
            ["t" | "tst", ..] if program == "npm" => Some("test"),
            _ => None,
        };
        // Any other option can name another folder, or other settings.
        let name = name.filter(|_| !args.iter().any(|word| word.starts_with('-')));
        let Some(name) = name else {
            self.lost.insert(Lost::Command);
            return;
        };
        // It takes the nearest one, also from a folder above.
        for at in upwards(dir) {
            let path = below(at, "package.json");
            let text = match read(self.root, &path) {
                Found::Text(text) => text,
                Found::Nothing if self.root.directory(&below(at, "node_modules")).is_err() => {
                    continue;
                }
                Found::Nothing => break,
                Found::Lost(why) => {
                    self.lost.insert(why);
                    return;
                }
            };
            self.settings(
                at,
                match program {
                    "yarn" => &[".npmrc", ".yarnrc.yml", ".yarnrc"],
                    "bun" => &[".npmrc", "bunfig.toml"],
                    _ => &[".npmrc"],
                },
            );
            match scripts(&text) {
                Some(scripts) => self.inside(|it| it.named(&scripts, &path, name, at)),
                None => {
                    self.lost.insert(Lost::Unread(path));
                }
            }
            return;
        }
        self.lost.insert(Lost::Command);
    }

    /// A script, with those that run before and after it.
    fn named(&mut self, scripts: &BTreeMap<String, String>, path: &str, name: &str, dir: &str) {
        if !scripts.contains_key(name) {
            // Then the program does something of its own.
            self.lost.insert(Lost::Command);
        }
        for name in [format!("pre{name}"), name.to_owned(), format!("post{name}")] {
            let Some(line) = scripts.get(&name) else {
                continue;
            };
            let seen = self.packages.entry(path.into()).or_default();
            if seen.insert(name, line.clone()).is_none() {
                let _ = self.line(line, dir);
            }
        }
    }

    fn rules(&mut self, program: &str, args: &[&str], dir: &str) {
        // A rule can run anything, and bring in other files.
        self.lost.insert(Lost::Command);
        let is_rule = |word: &&str| {
            !word.starts_with('-')
                && word
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
        };
        if !args.iter().all(is_rule) {
            return;
        }
        let names = if program == "just" { JUST } else { MAKE };
        for name in names {
            let path = below(dir, name);
            if !matches!(read(self.root, &path), Found::Nothing) {
                self.file(&path);
                return;
            }
        }
    }

    fn cargo(&mut self, args: &[&str], dir: &str) {
        self.settings(dir, &[".cargo/config.toml", ".cargo/config"]);
        let own = ["build", "b", "check", "c", "test", "t", "run", "r", "bench"];
        let own = args
            .first()
            .is_some_and(|word| own.contains(word) || ["clippy", "fmt", "nextest"].contains(word));
        let elsewhere = args
            .iter()
            .take_while(|word| **word != "--")
            .any(|word| word.starts_with("--config") || word.starts_with("--manifest-path"));
        if !own || elsewhere {
            self.lost.insert(Lost::Command);
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use std::fs;

    use nonlinear_core::code::CodeRoot;

    use super::*;

    /// Each text that the shell would take apart in another way is a line that runs unseen.
    #[test]
    fn a_line_is_taken_apart_as_the_shell_does_it_or_not_at_all() {
        let said = |line: &str| {
            let (all, is_whole) = commands(line);
            let all: Vec<String> = all.into_iter().map(|(words, _)| words.join("_")).collect();
            format!("{}{}", all.join("+"), if is_whole { "" } else { "+?" })
        };
        for (line, is) in [
            ("cd 'a b' && npm run \"c d\"", "cd_a b+npm_run_c d"),
            ("a;b & c | d || e", "a+b+c+d+e"),
            ("a\\;b 'c;d' \"e&&f\"", "a;b_c;d_e&&f"),
            ("a &", "a"),
            ("a; $B; c", "a+?"),
            ("a \"$B\"", "+?"),
            ("a '$B'", "a_$B"),
            ("a > b", "+?"),
            ("a &> b", "+?"),
            ("a |& b", "+?"),
            ("a 2>&1", "+?"),
            ("{ a; }", "+?"),
            ("! a", "+?"),
            ("(a)", "+?"),
            ("a 'b", "+?"),
            ("a &&", "a+?"),
            ("a # b", "+?"),
        ] {
            assert_eq!(said(line), is, "{line}");
        }
        assert_eq!(from_here("a", "../b/./c/"), Some("b/c".into()));
        assert_eq!(from_here("a", "../../b"), None);
        assert_eq!(from_here("", "a/../b"), None);
        assert_eq!(from_here("", "/a"), None);
        assert_eq!(upwards("a/b").collect::<Vec<_>>(), ["a/b", "a", ""]);
    }

    #[test]
    fn what_programs_keep_keys_in_is_never_read() {
        for path in [
            ".cargo/config.toml",
            "web/.Cargo/config",
            ".npmrc",
            ".yarnrc.yml",
            "web/pip.conf",
            ".netrc",
            "gradle.properties",
            ".pypirc",
            ".m2/settings.xml",
            ".env.local",
            "a.pem",
            "a.key",
            // All that `SECRET_NAME` in `code-quote.ts` knows.
            ".env",
            ".npmrc",
            ".pgpass",
            "db/.PgPass",
            ".htpasswd",
            "htpasswd",
            "id_rsa",
            "id_ed25519.pub",
            "id_ecdsa",
            "id_dsa",
            "a.p12",
            "a.pfx",
            "a.jks",
            "a.keystore",
            "my-secret.txt",
            "secrets/dev.sh",
            "aws_credentials",
            "db-password",
            "passwd",
            "private_key.txt",
            "private-key",
            "PrivateKey.json",
        ] {
            assert!(may_hold_keys(path), "{path}");
        }
        for path in [
            "package.json",
            "scripts/check.sh",
            "packages/password-field/package.json",
        ] {
            assert!(!may_hold_keys(path), "{path}");
        }
    }

    /// A script of the folder that somebody didn't go to is a wrong line that they say yes to.
    #[test]
    fn a_script_is_only_shown_from_a_folder_that_is_sure() {
        let own = tempfile::tempdir().unwrap();
        let top = own.path().canonicalize().unwrap();
        for dir in [".git", "web"] {
            fs::create_dir(top.join(dir)).unwrap();
        }
        fs::write(top.join(".git/HEAD"), "ref: refs/heads/main\n").unwrap();
        for (dir, line) in [("", "top"), ("web", "web")] {
            let package = format!(r#"{{"scripts":{{"test":"echo {line}"}}}}"#);
            fs::write(top.join(dir).join("package.json"), package).unwrap();
        }
        let root = CodeRoot::picked(top.clone()).open(None).unwrap();
        let said = |script: &str| {
            fs::write(top.join("go.sh"), script).unwrap();
            let trail = follow(&root, "sh go.sh");
            let files = trail.files.iter().filter(|one| one.file != "go.sh");
            let files: Vec<_> = files.map(|one| one.file.clone()).collect();
            (files.join(" "), trail.lost.is_empty())
        };
        let (at_top, in_web) = ("package.json", "web/package.json");
        for (first, file) in [
            ("true", at_top),
            ("cd web", in_web),
            ("command cd web", in_web),
            ("cd web && true", in_web),
            ("cd web; cd ..", at_top),
            ("sh -c 'cd web'", at_top),
            ("sh -c 'true && cd web'", at_top),
        ] {
            let script = format!("{first}\nnpm run test\ntrue && cd .\n# The end\n");
            assert_eq!(said(&script), (file.into(), true), "{first:?}");
        }
        for first in [
            "true && cd web",
            "cd web && true && cd ..",
            "true && cd web; true",
            "test -d web && cd web",
            "[ -d web ] && cd web",
            "false || cd web",
            "cd web || true",
            "if true; then cd web; fi",
            "if true\nthen cd web\nfi",
            "for a in 1; do cd web; done",
            "while false; do cd web; done",
            "case a in b) cd web;; esac",
            "(cd web)",
            "{ cd web; }",
            "go() { cd web; }",
            "go() {\ncd web\n}",
            "function go { cd web; }",
            "pushd web",
            "popd",
            "cd -",
            "cd",
            "cd ~",
            "cd gone",
            "cd web gone",
            "cd web &",
            "cd web | true",
            "true | cd web",
            "env cd web",
            "nohup cd web",
            "exec cd web",
            "time cd web",
            "CI=1 cd web",
            "'CI=1' cd web",
            "CDPATH=/ cd web",
            "eval 'cd web'",
            "alias npm='cd web'",
            ". ./gone.sh",
            "true && \\\ncd web",
            "cd web\r",
            "\u{a0}cd web",
        ] {
            let script = format!("{first}\nnpm run test\n");
            assert_eq!(said(&script), (String::new(), false), "{first:?}");
        }
    }
}
