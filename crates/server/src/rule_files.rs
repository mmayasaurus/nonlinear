//! The Mac owns both decisions. A chat's settings can narrow its grant.
//! Project files need a separate decision, tied to this repository and their bytes.
use super::{
    App, CHANGED, ChatContext, Desk, MOVED, Refusal, TalkError, Work, WorkChoice, WorkPane,
    current, idle, lock, note, visible, visible_lines,
};
use nonlinear_core::{PROJECT_RULES, code::Fenced};
use rustix::fs::{AtFlags, Dir, FileType, Mode, OFlags, open, statat};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Read};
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

#[derive(Default)]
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

// Resolve local @file references relative to the importing document, including
// its own imports. Never open a home-relative path or cross the held root.
fn imports(root: &Fenced, from: &str, text: &str, todo: &mut BTreeSet<String>) -> io::Result<()> {
    for word in text.split_whitespace() {
        let Some(name) = word.trim_start_matches(['(', '[', '"']).strip_prefix('@') else {
            continue;
        };
        let name = name.trim_end_matches([',', '.', ';', ':', ')', ']', '"']);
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
        // A bare mention may also be a file without an extension.
        if !name.contains(['/', '.'])
            && root
                .file(relative)
                .is_err_and(|e| e.kind() == io::ErrorKind::NotFound)
        {
            continue;
        }
        todo.insert(relative.to_owned());
    }
    Ok(())
}

fn scan(root: &Fenced, stop: Option<&AtomicBool>) -> io::Result<Prints> {
    let check = || {
        if stop.is_some_and(|s| s.load(Ordering::SeqCst)) {
            Err(io::Error::from(io::ErrorKind::Interrupted))
        } else {
            Ok(())
        }
    };
    let mut folders = vec![String::new()];
    let mut todo = BTreeSet::new();
    let mut files = Prints::new();
    while let Some(parent) = folders.pop() {
        check()?;
        let dir = root.directory(&parent)?;
        for child in Dir::read_from(&dir)? {
            check()?;
            let child = child?;
            let name = child
                .file_name()
                .to_str()
                .map_err(|_| io::ErrorKind::InvalidData)?;
            if matches!(name, "." | "..") || name.eq_ignore_ascii_case(".git") {
                continue;
            }
            let path = if parent.is_empty() {
                name.into()
            } else {
                format!("{parent}/{name}")
            };
            let info = statat(&dir, child.file_name(), AtFlags::SYMLINK_NOFOLLOW)?;
            let kind = FileType::from_raw_mode(info.st_mode);
            if named(&path) {
                if kind != FileType::RegularFile {
                    return Err(io::ErrorKind::PermissionDenied.into());
                }
                todo.insert(path);
            } else if kind == FileType::Directory {
                folders.push(path);
            } else if kind == FileType::Symlink
                && (name.eq_ignore_ascii_case(".claude")
                    || path.to_ascii_lowercase().contains(".claude/rules"))
            {
                return Err(io::ErrorKind::PermissionDenied.into());
            }
        }
    }
    while let Some(name) = todo.pop_first() {
        check()?;
        if files.contains_key(&name) {
            continue;
        }
        let mut text = String::new();
        root.file(&name)?.read_to_string(&mut text)?;
        imports(root, &name, &text, &mut todo)?;
        files.insert(name, Sha256::digest(text.as_bytes()).into());
    }
    root.check()?;
    Ok(files)
}

fn cap(wanted: ChatContext, granted: ChatContext) -> ChatContext {
    let memory = wanted.memory && granted.memory;
    ChatContext {
        memory,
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
        let Some(expected) = lock(&self.here).rules.files.get(name).copied() else {
            return false;
        };
        self.root.file(name).is_ok_and(|mut file| {
            let mut text = String::new();
            file.read_to_string(&mut text).is_ok()
                && <[u8; 32]>::from(Sha256::digest(text)) == expected
        })
    }

    pub(crate) fn limited(&self, wanted: ChatContext) -> ChatContext {
        let here = lock(&self.here);
        let mut result = cap(wanted, here.approved);
        result.rules &= here.rules.enabled;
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
            self.review_rules(app, desk.as_ref(), Some(stop), false)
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
        let now = scan(&self.root, Some(stop)).map_err(|_| TalkError::Says(CHECK.into()))?;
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
        if context.rules && !lock(&self.here).rules.files.is_empty() {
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
        if context.rules {
            self.review_rules(app, desk, Some(&AtomicBool::new(false)), reviewing)?;
        }
        self.check(app).map_err(|_| Refusal::invalid(CHANGED))?;
        let gate = app.talks.gate(self.chat);
        let _one = lock(&gate);
        let book = app.talks.book();
        if !current(&book, self.chat, Some(self)) || !idle(&book, self.chat) || wanted()? != context
        {
            return Err(Refusal::invalid(MOVED));
        }
        if !reviewing {
            let mut here = lock(&self.here);
            here.approved = context;
            here.warned = false;
        }
        drop(book);
        app.live.name(super::Part::Chats);
        Ok(())
    }

    pub(super) fn review_rules(
        &self,
        app: &App,
        desk: &dyn Desk,
        stop: Option<&AtomicBool>,
        force: bool,
    ) -> Result<(), Refusal> {
        let files = scan(&self.root, stop).map_err(|_| Refusal::invalid(CHECK))?;
        let key = self.key()?;
        let old = choices(app)?.remove(&key);
        let mut enabled = false;
        if !files.is_empty() {
            if !force
                && let Some(previous) = &old
                && (previous.always || previous.files == files)
            {
                enabled = previous.use_files;
            } else {
                let decision = self.ask_rules(desk, &files, old.as_ref(), stop)?;
                if scan(&self.root, stop).ok().as_ref() != Some(&files) {
                    return Err(Refusal::invalid(AGAIN));
                }
                self.check(app).map_err(|_| Refusal::invalid(CHANGED))?;
                let gate = app.talks.gate(self.chat);
                let _one = lock(&gate);
                let valid = {
                    let book = app.talks.book();
                    current(&book, self.chat, stop.map(|_| self))
                        && (!force || idle(&book, self.chat))
                };
                if !valid || app.asked.is_over() || stop.is_some_and(|s| s.load(Ordering::SeqCst)) {
                    return Err(Refusal::invalid(MOVED));
                }
                enabled = decision != WorkChoice::LeaveRules;
                save(
                    app,
                    key,
                    old.as_ref(),
                    Decision {
                        use_files: enabled,
                        always: decision == WorkChoice::AlwaysRules,
                        files: files.clone(),
                    },
                )?;
            }
        }
        let mut here = lock(&self.here);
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
        let first = FIRST.max(names.iter().take_while(|name| changed(name)).count());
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
                let mut content = String::new();
                self.root
                    .file(name)
                    .and_then(|mut f| f.read_to_string(&mut content))
                    .map_err(|_| Refusal::invalid(CHECK))?;
                if <[u8; 32]>::from(Sha256::digest(&content)) != files[*name] {
                    return Err(Refusal::invalid(AGAIN));
                }
                let lines = content.lines().count();
                let label = if lines == 1 { "line" } else { "lines" };
                let mark = if changed(name) { "Changed · " } else { "" };
                text.push_str(&format!("\n{mark}{}, {lines} {label}", visible(name)));
                if show {
                    text.push_str(&format!("\n{}\n", visible_lines(&content)));
                }
            }
            let mut choices = vec![if show { FewerRules } else { ShowRules }];
            if count < files.len() {
                text.push_str(&format!("\n\nShowing {count} of {} files.", files.len()));
                choices.push(MoreRules((files.len() - count).min(100)));
            }
            if !show && count > first {
                choices.push(FewerRules);
            }
            if !show {
                choices.extend([LeaveRules, UseRules, AlwaysRules]);
            }
            let pane = WorkPane {
                title: "Use this project’s rules?",
                text,
                choices,
            };
            match pane.show(desk)?.map(|a| a.choice) {
                Some(MoreRules(n)) => count += n,
                Some(FewerRules) => {
                    count = first;
                    show = false;
                }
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

// Codex may finish before its first event arrives. Reconstruct the prior
// bytes from the result and compare them to the approved fingerprint.
// Don't guess at a patch dialect, a move, or a missing final newline.
fn before_update(after: &str, diff: &str) -> Option<String> {
    let mut lines = after.split_inclusive('\n').enumerate().peekable();
    let mut result = String::new();
    let mut hunk = false;
    for line in diff.split_inclusive('\n') {
        if let Some(at) = line.strip_prefix("@@ -") {
            let (_, at) = at.split_once(" +")?;
            let start = at
                .split([',', ' '])
                .next()?
                .parse::<usize>()
                .ok()?
                .saturating_sub(1);
            while lines.peek().is_some_and(|(index, _)| *index < start) {
                result.push_str(lines.next()?.1);
            }
            if lines.peek().is_some_and(|(index, _)| *index != start) {
                return None;
            }
            hunk = true;
        } else if hunk {
            match line.as_bytes().first()? {
                b'-' => result.push_str(&line[1..]),
                b'+' | b' ' if lines.next()?.1 == &line[1..] => {
                    if let Some(context) = line.strip_prefix(' ') {
                        result.push_str(context);
                    }
                }
                _ => return None,
            }
        }
    }
    result.extend(lines.map(|(_, line)| line));
    hunk.then_some(result)
}

pub(crate) struct Edit {
    path: String,
    before: [u8; 32],
    after: [u8; 32],
}

impl Work {
    // Only an existing, approved file can carry its decision across a local
    // edit. A command, a new import or an unrecognized change needs review.
    pub(crate) fn rule_edit(&self, tool: &str, change: &serde_json::Value) -> Option<Edit> {
        let name = change[if tool == "fileChange" {
            "path"
        } else {
            "file_path"
        }]
        .as_str()?;
        let path = Path::new(name);
        let path = if path.is_absolute() {
            path.strip_prefix(self.path()).ok()?.to_str()?
        } else {
            name
        };
        let before = {
            let here = lock(&self.here);
            if !here.rules.enabled {
                return None;
            }
            *here.rules.files.get(path)?
        };
        let mut text = String::new();
        self.root.file(path).ok()?.read_to_string(&mut text).ok()?;
        let after = if tool == "fileChange" {
            if change["kind"]["type"] != "update" {
                return None;
            }
            let was = before_update(&text, change["diff"].as_str()?)?;
            if <[u8; 32]>::from(Sha256::digest(was)) != before {
                return None;
            }
            text
        } else if <[u8; 32]>::from(Sha256::digest(&text)) != before {
            return None;
        } else if tool == "Write" {
            change["content"].as_str()?.to_owned()
        } else {
            if tool != "Edit" {
                return None;
            }
            let from = change["old_string"].as_str().filter(|s| !s.is_empty())?;
            let to = change["new_string"].as_str()?;
            if change["replace_all"] == true {
                text.replace(from, to)
            } else {
                text.replacen(from, to, 1)
            }
        };
        Some(Edit {
            path: path.into(),
            before,
            after: Sha256::digest(after).into(),
        })
    }

    pub(crate) fn edited_rule(&self, to: &super::ReplyTo, edit: Edit) -> Result<(), TalkError> {
        let app = to.app.upgrade().ok_or(TalkError::Failed)?;
        if !self.live(&app.talks.book(), to.said) {
            return Err(TalkError::Failed);
        }
        let mut text = String::new();
        if self
            .root
            .file(&edit.path)
            .and_then(|mut f| f.read_to_string(&mut text))
            .is_err()
            || <[u8; 32]>::from(Sha256::digest(text)) != edit.after
        {
            return Ok(());
        }
        let remember = || -> Result<(), Refusal> {
            let key = self.key()?;
            let Some(old) = choices(&app)?.remove(&key) else {
                return Ok(());
            };
            if old.always || !old.use_files || old.files.get(&edit.path) != Some(&edit.before) {
                return Ok(());
            }
            let mut next = old.clone();
            next.files.insert(edit.path.clone(), edit.after);
            save(&app, key, Some(&old), next)?;
            let mut here = lock(&self.here);
            here.rules.files.insert(edit.path.clone(), edit.after);
            here.rules.reload = true;
            here.session = None;
            Ok(())
        };
        remember().map_err(|e| TalkError::Says(e.message))
    }
}
