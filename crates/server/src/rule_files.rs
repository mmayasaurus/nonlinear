//! The Mac owns both decisions. A chat's settings can narrow its grant.
//! Project files need a separate decision, tied to this repository and their bytes.
use super::{
    App, CHANGED, ChatContext, Desk, MOVED, Refusal, TalkError, Work, WorkChoice, WorkPane,
    current, idle, lock, note, visible, visible_up_to,
};
use nonlinear_core::{PROJECT_RULES, code::Fenced};
use rustix::fs::{AtFlags, Dir, FileType, Mode, OFlags, open, openat, statat};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, BufRead};
use std::os::unix::fs::MetadataExt;
use std::path::{Component, Path};
use std::sync::{
    Mutex,
    atomic::{AtomicBool, Ordering},
};

const CHECK: &str = "Nonlinear couldn’t check the project’s rules. Check links, imported files and permissions, or turn off Rule files and try again.";
const AGAIN: &str = "The project’s rules changed. Try again to review them.";
const LOCAL: &str =
    "Nonlinear couldn’t save or read your rule choices. Check the data folder and try again.";
const LIMITED: &str = "This chat kept its approved access. Open the mode below the message box and choose Memory and rule files to allow more.";
const FIRST: usize = 4;
type Prints = BTreeMap<String, [u8; 32]>;
type Choices = BTreeMap<String, Decision>;
static WRITING: Mutex<()> = Mutex::new(());

#[derive(Clone, Default)]
pub(super) struct Active {
    pub(super) enabled: bool,
    files: Prints,
    reload: bool,
}

#[derive(serde::Deserialize, serde::Serialize, Clone, PartialEq)]
struct Decision {
    use_files: bool,
    always: bool,
    files: Prints,
}

fn choices(app: &App) -> Result<Choices, Refusal> {
    let path = app.store.dir().join(PROJECT_RULES);
    let file = match open(
        &path,
        OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NONBLOCK | OFlags::NOFOLLOW,
        Mode::empty(),
    ) {
        Ok(fd) => std::fs::File::from(fd),
        Err(rustix::io::Errno::NOENT) => return Ok(Choices::new()),
        Err(_) => return Err(Refusal::invalid(LOCAL)),
    };
    if !file.metadata().is_ok_and(|m| m.is_file() && m.nlink() == 1) {
        return Err(Refusal::invalid(LOCAL));
    }
    serde_json::from_reader(file).map_err(|_| Refusal::invalid(LOCAL))
}

fn save(
    app: &App,
    key: String,
    previous: Option<&Decision>,
    next: Decision,
) -> Result<(), Refusal> {
    let _one = lock(&WRITING);
    let mut all = choices(app)?;
    if app.store.moved().is_some() || all.get(&key) != previous {
        return Err(Refusal::invalid(MOVED));
    }
    all.insert(key, next);
    let bytes = serde_json::to_vec(&all).map_err(|_| Refusal::invalid(LOCAL))?;
    crate::lately::write_local(app.store.dir(), PROJECT_RULES, ".project-rules-", &bytes)
        .map_err(|_| Refusal::invalid(LOCAL))
}

fn named(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    matches!(
        lower.rsplit('/').next(),
        Some("agents.md" | "agents.override.md" | "claude.md" | "claude.local.md")
    ) || (lower.ends_with(".md")
        && (lower.starts_with(".claude/rules/") || lower.contains("/.claude/rules/")))
}

struct ReadRule {
    digest: [u8; 32],
    lines: usize,
    preview: String,
}

// Hash original bytes including line endings. Never give AppKit the whole
// file just because the owner wants to see its beginning.
fn read_rule(
    file: std::fs::File,
    show: bool,
    mut visit: impl FnMut(&str) -> io::Result<()>,
) -> io::Result<ReadRule> {
    let mut reader = io::BufReader::new(file);
    let mut hash = Sha256::new();
    let mut line = String::new();
    let mut preview = String::new();
    let mut lines = 0;
    let mut shown = 0;
    let mut cut = false;
    while reader.read_line(&mut line)? != 0 {
        hash.update(line.as_bytes());
        // read_line stops only at LF. A lone CR also ends a Markdown line.
        for part in line.split_inclusive(['\r', '\n']) {
            if part == "\n" && line.ends_with("\r\n") {
                continue;
            }
            let text = part.trim_end_matches(['\r', '\n']);
            visit(text)?;
            lines += 1;
            if show && shown == lines - 1 && shown < 60 && !cut {
                let left = 8192 - preview.len();
                if left <= 4 {
                    continue;
                }
                let (words, complete) = visible_up_to(text, left - 5);
                if words.is_empty() && !complete {
                    continue;
                }
                preview.push_str("  | ");
                preview.push_str(&words);
                preview.push('\n');
                cut = !complete;
                shown += 1;
            }
        }
        line.clear();
    }
    if show && (shown < lines || cut) {
        let part = if cut {
            " The last line is cut short."
        } else {
            ""
        };
        let unit = if shown == 1 { "line" } else { "lines" };
        preview.push_str(&format!("The first {shown} {unit} of {lines}.{part} Open the file in the project to read it all.\n"));
    }
    Ok(ReadRule {
        digest: hash.finalize().into(),
        lines,
        preview,
    })
}

// Resolve local @file references relative to the importing document, including
// its own imports. Never open a home-relative path or cross the held root.
fn imports(root: &Fenced, from: &str, text: &str, todo: &mut BTreeSet<String>) -> io::Result<()> {
    for (at, _) in text.match_indices('@') {
        if text[..at]
            .chars()
            .next_back()
            .is_some_and(|c| c.is_alphanumeric() || matches!(c, '.' | '_' | '-'))
        {
            continue;
        }
        // A backslash quotes a space in an import, including in a directory name.
        let tail = &text[at + 1..];
        let end = tail
            .char_indices()
            .find(|&(i, c)| c.is_whitespace() && !(c == ' ' && tail[..i].ends_with('\\')))
            .map_or(tail.len(), |(i, _)| i);
        let name = tail[..end].replace("\\ ", " ");
        let name = name.trim_end_matches(['*', '>', '\'', '"', ')', ']', ',', ';', ':']);
        if name.is_empty() {
            continue;
        }
        if name.starts_with('~') {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        let base = Path::new(from).parent().unwrap_or(Path::new(""));
        let path = base.join(name);
        let path = if path.is_absolute() {
            path.strip_prefix(root.path())
                .map_err(|_| io::ErrorKind::PermissionDenied)?
        } else {
            &path
        };
        let mut relative = std::path::PathBuf::new();
        for part in path.components() {
            match part {
                Component::Normal(name) => relative.push(name),
                Component::CurDir => (),
                Component::ParentDir => {
                    // A link followed by ".." can have a different parent on disk.
                    root.directory(relative.to_str().ok_or(io::ErrorKind::InvalidData)?)?;
                    if !relative.pop() {
                        return Err(io::ErrorKind::PermissionDenied.into());
                    }
                }
                _ => return Err(io::ErrorKind::PermissionDenied.into()),
            }
        }
        let relative = relative.to_str().ok_or(io::ErrorKind::InvalidData)?;
        match root.file(relative) {
            Ok(file) => {
                todo.insert(actual(root, &file, relative)?);
            }
            Err(e) if e.kind() == io::ErrorKind::NotFound => (),
            Err(_) if root.directory(relative).is_ok() => (),
            Err(e) => return Err(e),
        }
    }
    Ok(())
}

// The project can name a file with a different case or accent on APFS.
// Read the name of the very descriptor that passed Fenced's checks.
fn actual(root: &Fenced, file: &std::fs::File, _name: &str) -> io::Result<String> {
    #[cfg(target_os = "macos")]
    {
        let real = rustix::fs::getpath(file)?;
        let path = Path::new(real.to_str().map_err(|_| io::ErrorKind::InvalidData)?);
        let name = path
            .strip_prefix(root.path())
            .ok()
            .and_then(Path::to_str)
            .ok_or(io::ErrorKind::PermissionDenied)?;
        Ok(name.to_owned())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (root, file);
        Ok(_name.to_owned())
    }
}

enum Found {
    Files(Prints),
    Link(String),
}

fn scan(root: &Fenced, stop: Option<&AtomicBool>) -> io::Result<Found> {
    let check = || {
        if stop.is_some_and(|s| s.load(Ordering::SeqCst)) {
            Err(io::Error::from(io::ErrorKind::Interrupted))
        } else {
            Ok(())
        }
    };
    let first = root.directory("")?;
    let device = first.metadata()?.dev();
    let mut stack = vec![(Dir::read_from(&first)?, first, String::new())];
    let mut todo = BTreeSet::new();
    let mut files = Prints::new();
    while let Some((entries, dir, parent)) = stack.last_mut() {
        check()?;
        let Some(child) = entries.next() else {
            stack.pop();
            continue;
        };
        let child = child?;
        let file = child.file_name();
        let name = file.to_str().map_err(|_| io::ErrorKind::InvalidData)?;
        if matches!(name, "." | "..") || name.eq_ignore_ascii_case(".git") {
            continue;
        }
        let path = if parent.is_empty() {
            name.to_owned()
        } else {
            format!("{parent}/{name}")
        };
        let info = statat(&*dir, file, AtFlags::SYMLINK_NOFOLLOW)?;
        let kind = FileType::from_raw_mode(info.st_mode);
        if kind == FileType::Symlink {
            let full = root.path().join(&path);
            let unsafe_link = named(&path)
                || name.eq_ignore_ascii_case(".claude")
                || path.to_ascii_lowercase().contains(".claude/rules")
                || match statat(&*dir, file, AtFlags::empty()) {
                    Ok(target)
                        if FileType::from_raw_mode(target.st_mode) == FileType::Directory =>
                    {
                        !full.canonicalize().is_ok_and(|p| {
                            p.strip_prefix(root.path())
                                .ok()
                                .and_then(Path::to_str)
                                .is_some_and(nonlinear_core::code::inside)
                        })
                    }
                    Ok(_) | Err(rustix::io::Errno::NOENT) => false,
                    Err(_) => true,
                };
            if unsafe_link {
                let target = full.canonicalize().or_else(|_| full.read_link())?;
                return Ok(Found::Link(format!(
                    "The link “{}” leads to “{}”. Nonlinear can’t check rules through this link. Leave rule files out to keep working in this folder.",
                    visible(&path),
                    visible(&target.to_string_lossy())
                )));
            }
        } else if named(&path) {
            if kind != FileType::RegularFile {
                return Err(io::ErrorKind::PermissionDenied.into());
            }
            todo.insert(path);
        } else if kind == FileType::Directory {
            let below = std::fs::File::from(openat(
                &*dir,
                file,
                OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
                Mode::empty(),
            )?);
            let opened = below.metadata()?;
            if opened.dev() != device || opened.ino() != info.st_ino {
                return Err(io::ErrorKind::PermissionDenied.into());
            }
            stack.push((Dir::read_from(&below)?, below, path));
        }
    }
    while let Some(name) = todo.pop_first() {
        check()?;
        if files.contains_key(&name) {
            continue;
        }
        let file = root.file(&name)?;
        let mut source = String::new();
        let read = read_rule(file, false, |line| {
            check()?;
            source.push_str(line);
            source.push('\n');
            Ok(())
        })?;
        if source.contains('@') {
            let prose = nonlinear_core::code::rule_prose(&source, &|| check().is_err());
            for line in prose.as_deref().unwrap_or(&source).lines() {
                check()?;
                imports(root, &name, line, &mut todo)?;
            }
        }
        files.insert(name, read.digest);
    }
    root.check()?;
    Ok(Found::Files(files))
}

// A native answer is only a proposal until the caller rechecks the chat,
// folder and settings under the gate.
#[derive(Default)]
pub(super) struct Review {
    files: Prints,
    enabled: bool,
    blocked: bool,
    save_as: Option<(String, Option<Decision>, bool)>,
}

pub(super) fn cap(wanted: ChatContext, granted: ChatContext) -> ChatContext {
    let memory = wanted.memory && granted.memory;
    ChatContext {
        memory,
        ask: if memory && !wanted.read_only && !granted.read_only {
            wanted.ask.max(granted.ask)
        } else {
            Default::default()
        },
        read_only: memory && (wanted.read_only || granted.read_only),
        rules: wanted.rules && granted.rules,
    }
}

impl Work {
    fn key(&self) -> Result<String, Refusal> {
        let repo = &self.folder.repository;
        let info = repo
            .symlink_metadata()
            .map_err(|_| Refusal::invalid(CHANGED))?;
        let id = format!(
            "{}:{}:{}:{}",
            self.project(),
            info.dev(),
            info.ino(),
            repo.display()
        );
        Ok(nonlinear_wire::hex(&Sha256::digest(id)))
    }

    pub(crate) fn rule_source(&self, path: &Path) -> bool {
        let Some(name) = path.strip_prefix(self.path()).ok().and_then(Path::to_str) else {
            return false;
        };
        let Ok(file) = self.root.file(name) else {
            return false;
        };
        let Ok(name) = actual(&self.root, &file, name) else {
            return false;
        };
        let Some(expected) = lock(&self.here).rules.files.get(&name).copied() else {
            return false;
        };
        read_rule(file, false, |_| Ok(())).is_ok_and(|read| read.digest == expected)
    }

    pub(crate) fn is_rule(&self, name: &str) -> bool {
        if named(name) {
            return true;
        }
        let key = nonlinear_wire::name_key(name);
        lock(&self.here)
            .rules
            .files
            .keys()
            .any(|p| nonlinear_wire::name_key(p) == key)
    }

    pub(crate) fn project_rules_enabled(&self) -> bool {
        lock(&self.here).rules.enabled
    }

    pub(crate) fn limited(&self, wanted: ChatContext) -> ChatContext {
        let here = lock(&self.here);
        let mut result = cap(wanted, here.approved);
        // An empty project has nothing to approve. Codex can still report
        // account rules, but its project discovery stays off.
        result.rules &= here.rules.enabled || (self.codex() && here.rules.files.is_empty());
        result
    }

    pub(crate) fn prepare(&self, app: &App, stop: &AtomicBool) -> Result<bool, TalkError> {
        self.check(app)?;
        let wanted = app
            .store
            .chat_to_run_in(self.chat, Some(self.project()))
            .map_err(|_| TalkError::Failed)?
            .context;
        let (rules, warn) = {
            let mut here = lock(&self.here);
            here.approved = cap(wanted, here.approved);
            let warn = wanted != here.approved;
            let first = warn && !here.warned;
            here.warned = warn;
            (here.approved.rules, first)
        };
        if warn {
            note(app, self.chat, LIMITED)?;
        }
        if rules {
            let desk = &app.settings.window.as_ref().ok_or(TalkError::Failed)?.desk;
            let review = self
                .review_rules(app, desk.as_ref(), Some(stop), false)
                .map_err(|e| TalkError::Says(e.message))?;
            self.check(app)?;
            let gate = app.talks.gate(self.chat);
            let _one = lock(&gate);
            if !current(&app.talks.book(), self.chat, Some(self))
                || stop.load(Ordering::SeqCst)
                || app.asked.is_over()
                || !app
                    .store
                    .chat_to_run_in(self.chat, Some(self.project()))
                    .is_ok_and(|run| run.context == wanted)
            {
                return Err(TalkError::Says(MOVED.into()));
            }
            self.apply_review(app, review, None)
                .map_err(|e| TalkError::Says(e.message))?;
        }
        let mut here = lock(&self.here);
        if !rules {
            here.rules.enabled = false;
        }
        Ok(std::mem::take(&mut here.rules.reload))
    }

    pub(crate) fn verify_rules(&self, app: &App, stop: &AtomicBool) -> Result<(), TalkError> {
        if !lock(&self.here).rules.enabled {
            return Ok(());
        }
        let now = match scan(&self.root, Some(stop)).map_err(|_| TalkError::Says(CHECK.into()))? {
            Found::Files(files) => files,
            Found::Link(reason) => return Err(TalkError::Says(reason)),
        };
        // Another chat can change the project's decision during startup or a folder copy.
        let saved = self
            .key()
            .and_then(|key| Ok(choices(app)?.remove(&key)))
            .map_err(|e| TalkError::Says(e.message))?;
        if now != lock(&self.here).rules.files
            || !saved.is_some_and(|d| d.use_files && (d.always || d.files == now))
        {
            return Err(TalkError::Says(AGAIN.into()));
        }
        Ok(())
    }

    pub(super) fn review_settings(&self, app: &App, desk: &dyn Desk) -> Result<(), Refusal> {
        let wanted = || {
            app.store
                .chat_to_run_in(self.chat, Some(self.project()))
                .map(|r| r.context)
        };
        let context = wanted()?;
        let mut actions = vec![WorkChoice::Confirm];
        let can_review = {
            let here = lock(&self.here);
            here.approved.rules && !here.rules.files.is_empty()
        };
        if context.rules && can_review {
            actions.push(WorkChoice::ReviewRules);
        }
        let pane = WorkPane {
            title: "Memory and rule files",
            text: format!(
                "{}\n\nRequested settings\n{}\n\nThese apply to this chat only.",
                self.description(),
                self.settings_text(context)
            ),
            choices: actions,
        };
        let Some(answer) = pane.show(desk)? else {
            return Ok(());
        };
        let reviewing = answer.choice == WorkChoice::ReviewRules;
        if !idle(&app.talks.book(), self.chat) {
            return Err(Refusal::invalid(
                "Wait for the reply to finish or press Stop, then try again.",
            ));
        }
        let check = || {
            self.check(app).map_err(|_| Refusal::invalid(CHANGED))?;
            let book = app.talks.book();
            if !current(&book, self.chat, Some(self))
                || !idle(&book, self.chat)
                || app.asked.is_over()
                || wanted()? != context
            {
                return Err(Refusal::invalid(MOVED));
            }
            Ok(())
        };
        check()?;
        let review = if context.rules {
            self.review_rules(app, desk, None, reviewing)?
        } else {
            Review::default()
        };
        let gate = app.talks.gate(self.chat);
        let _one = lock(&gate);
        check()?;
        self.apply_review(app, review, (!reviewing).then_some(context))?;
        app.live.name(super::Part::Chats);
        Ok(())
    }

    pub(super) fn review_rules(
        &self,
        app: &App,
        desk: &dyn Desk,
        stop: Option<&AtomicBool>,
        force: bool,
    ) -> Result<Review, Refusal> {
        let files = match scan(&self.root, stop).map_err(|_| Refusal::invalid(CHECK))? {
            Found::Files(files) => files,
            Found::Link(reason) => {
                let pane = WorkPane {
                    title: "Work without rule files?",
                    text: format!("{}\n\n{reason}", self.description()),
                    choices: vec![WorkChoice::LeaveRules],
                };
                pane.show(desk)?.ok_or_else(|| {
                    Refusal::invalid(
                        "Rule files weren’t checked. Try again after checking the link.",
                    )
                })?;
                return Ok(Review {
                    blocked: true,
                    ..Review::default()
                });
            }
        };
        if files.is_empty() {
            return Ok(Review::default());
        }
        let key = self.key()?;
        let old = choices(app)?.remove(&key);
        if !force
            && let Some(previous) = &old
            && (previous.always || previous.files == files)
        {
            return Ok(Review {
                files,
                enabled: previous.use_files,
                ..Review::default()
            });
        }
        let decision = self.ask_rules(desk, &files, old.as_ref(), stop)?;
        if !matches!(scan(&self.root, stop), Ok(Found::Files(now)) if now == files) {
            return Err(Refusal::invalid(AGAIN));
        }
        Ok(Review {
            files,
            enabled: decision != WorkChoice::LeaveRules,
            blocked: false,
            save_as: Some((key, old, decision == WorkChoice::AlwaysRules)),
        })
    }

    pub(super) fn apply_review(
        &self,
        app: &App,
        review: Review,
        grant: Option<ChatContext>,
    ) -> Result<(), Refusal> {
        let Review {
            files,
            enabled,
            blocked,
            save_as,
        } = review;
        if let Some((key, old, always)) = save_as {
            save(
                app,
                key,
                old.as_ref(),
                Decision {
                    use_files: enabled,
                    always,
                    files: files.clone(),
                },
            )?;
        }
        let mut here = lock(&self.here);
        if let Some(context) = grant {
            here.approved = context;
            here.warned = false;
        }
        if blocked {
            here.approved.rules = false;
            here.warned = true;
        }
        if here.rules.enabled != enabled || here.rules.files != files {
            here.session = None;
            here.rules = Active {
                enabled,
                files,
                reload: true,
            };
        }
        Ok(())
    }

    fn ask_rules(
        &self,
        desk: &dyn Desk,
        files: &Prints,
        old: Option<&Decision>,
        stop: Option<&AtomicBool>,
    ) -> Result<WorkChoice, Refusal> {
        use WorkChoice::*;
        let mut names = files.keys().collect::<Vec<_>>();
        let changed = |name: &String| old.is_some_and(|old| old.files.get(name) != files.get(name));
        names.sort_by_key(|name| !changed(name));
        let first = FIRST.min(names.len());
        let mut count = first;
        let mut show = false;
        loop {
            if stop.is_some_and(|s| s.load(Ordering::SeqCst)) {
                return Err(Refusal::invalid(MOVED));
            }
            let kind = if files.len() == 1 { "file" } else { "files" };
            let mut text = format!(
                "{}\n\nThis project brings rules for agents ({} {kind}). Only use rules you trust. This choice applies to chats in this project and repository on this Mac.\n",
                self.description(),
                files.len()
            );
            for name in names.iter().take(count) {
                let read = self
                    .root
                    .file(name)
                    .and_then(|file| read_rule(file, show, |_| Ok(())))
                    .map_err(|_| Refusal::invalid(CHECK))?;
                if read.digest != files[*name] {
                    return Err(Refusal::invalid(AGAIN));
                }
                let lines = read.lines;
                let label = if lines == 1 { "line" } else { "lines" };
                let mark = if changed(name) { "Changed · " } else { "" };
                text.push_str(&format!("\n{mark}{}, {lines} {label}", visible(name)));
                if show {
                    text.push('\n');
                    text.push_str(&read.preview);
                }
            }
            let mut choices = vec![if show { HideRules } else { ShowRules }];
            if count < files.len() {
                text.push_str(&format!("\n\nShowing {count} of {} files.", files.len()));
                choices.push(MoreRules((files.len() - count).min(100)));
            }
            if count > first {
                choices.push(FewerRules);
            }
            choices.extend([LeaveRules, UseRules, AlwaysRules]);
            let pane = WorkPane {
                title: "Use this project’s rules?",
                text,
                choices,
            };
            match pane.show(desk)?.map(|a| a.choice) {
                Some(MoreRules(n)) => count += n,
                Some(FewerRules) => count = first,
                Some(HideRules) => show = false,
                Some(ShowRules) => show = true,
                Some(choice) => return Ok(choice),
                None => {
                    return Err(Refusal::invalid(
                        "The rules weren’t approved. Try again and choose whether to use them.",
                    ));
                }
            }
        }
    }
}

#[test]
fn review_imports_across_markdown_boundaries() -> io::Result<()> {
    use std::fs;
    let tree = tempfile::tempdir()?;
    let top = tree.path().canonicalize()?;
    fs::create_dir(top.join(".git"))?;
    fs::write(top.join(".git/HEAD"), "ref: refs/heads/main\n")?;
    let sub = top.join("sub");
    fs::create_dir(&sub)?;
    fs::write(sub.join("extra.md"), "rule")?;
    let root = nonlinear_core::code::CodeRoot::picked(top).open(None)?;
    let mut missed = Vec::new();
    for (case, text) in [
        (
            "front matter",
            "---\npaths: [\"src/**\"]\ndescription: |\n  ```\n---\n@extra.md",
        ),
        ("comment", "<!--\n```\n-->\n@extra.md"),
        ("inline HTML", "<!-- ` --> @extra.md <!-- ` -->"),
        ("heading", "Note `a\n# Rules\n@extra.md\nEnd `b"),
        ("CR", "~~~\r~~~\r@extra.md"),
        ("uncertain fence", "~~~\n@extra.md"),
        ("list items", "- One `a\n- @extra.md\n- End `b"),
        ("preformatted HTML", "<pre>\r\n~~~\r\n</pre>\r\n@extra.md"),
    ] {
        fs::write(sub.join("CLAUDE.md"), text)?;
        if !matches!(scan(&root, None)?, Found::Files(files) if files.contains_key("sub/extra.md"))
        {
            missed.push(case);
        }
    }
    assert!(missed.is_empty(), "Missing imports in {missed:?}");
    fs::create_dir_all(sub.join("src/components"))?;
    fs::write(
        sub.join("CLAUDE.md"),
        "See @src/components and `@extra.md`.\r\n~~~\n@extra.md\n~~~\r",
    )?;
    assert!(matches!(scan(&root, None)?, Found::Files(files) if files.len() == 1));
    // A link to a deeper directory gives ".." a different parent.
    std::os::unix::fs::symlink("src/components", sub.join("link"))?;
    fs::write(sub.join("src/extra.md"), "other rule")?;
    fs::write(sub.join("CLAUDE.md"), "@link/../extra.md")?;
    assert!(scan(&root, None).is_err());
    Ok(())
}
