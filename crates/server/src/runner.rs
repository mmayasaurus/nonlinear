//! A working chat is a grant from the Mac for one live chat and one held directory.
//! A window can ask to see the pane. No window operation carries a decision.
//! No folder grant is restored from a backup, a draft, tuning or a program’s transcript.
#[path = "rule_files.rs"]
mod rule_files;
use super::{App, Book, ChatPlace, Ctx, Part, Refusal, ReplyTo, TalkError, lock};
use crate::{Desk, states};
use nonlinear_core::code::{CodeRoot, Fenced, holds_passwords};
use nonlinear_core::{
    ChatContext, MemoryAsk,
    permissions::{self, Permission},
};
use nonlinear_wire::{AiProgram, ChatOp, ChatWork, hides_in, repository_at};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Read};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};

const CHANGED: &str =
    "The folder or its settings changed. Choose Just talk, then choose the folder again.";
const MOVED: &str = "This chat changed while the question was open. Check the chat and try again.";
const ASK: &str = "Ask me before anything";
const RISKY: &str = "Ask me for the risky things";
const GO: &str = "Go ahead";

/// These types are only exchanged in process. They deliberately have no wire representation.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WorkChoice {
    Start,
    Once,
    Chat,
    Project,
    Deny,
    Decline,
    JustTalk,
    ThisChat,
    ThisProject,
    Everywhere,
    Ask,
    Risky,
    Go,
    Inherit,
    Review,
    Forget,
    Next,
    Copies,
    Larger,
    Usual,
    Settings,
    Confirm,
    ReviewRules,
    ShowRules,
    UseRules,
    LeaveRules,
    AlwaysRules,
    MoreRules(usize),
    FewerRules,
    HideRules,
    SaveMemory,
    SkipMemory,
    Switch,
    /// The words in the field are the command that is meant.
    Written,
    RunIt,
    RunTests,
    ChangeCommand,
}

impl WorkChoice {
    pub fn label(self) -> &'static str {
        match self {
            Self::Start => "Work in this folder",
            Self::Once => "Allow once",
            Self::Chat => "Allow in this chat",
            Self::Project => "Allow in this project until quit",
            Self::Deny | Self::Decline => "Don’t allow",
            Self::JustTalk => "Just talk",
            Self::ThisChat => "This chat…",
            Self::ThisProject => "This project…",
            Self::Everywhere => "All chats…",
            Self::Ask => ASK,
            Self::Risky => RISKY,
            Self::Go => GO,
            Self::Inherit => "Use the wider setting",
            Self::Review => "Allowed commands…",
            Self::Forget => "Forget this command",
            Self::Next => "Next command",
            Self::Copies => "Folder copies…",
            Self::Larger => "Allow larger copies and wait",
            Self::Usual => "Use the usual checks",
            Self::Settings => "Memory and rule files…",
            Self::Confirm => "Use these settings",
            Self::ReviewRules => "Review project rules…",
            Self::ShowRules => "Show",
            Self::UseRules => "Use them",
            Self::LeaveRules => "Leave them out",
            Self::AlwaysRules => "Always use them in this project",
            Self::MoreRules(_) => "Show more",
            Self::FewerRules => "Show fewer",
            Self::HideRules => "Hide",
            Self::SaveMemory => "Save",
            Self::SkipMemory => "Don’t save",
            Self::Switch => "Switch AI",
            Self::Written => "Continue",
            Self::RunIt => "Run",
            Self::RunTests => "Run tests",
            Self::ChangeCommand => "Change command…",
        }
    }
}

#[derive(Clone)]
pub struct WorkPane {
    pub title: &'static str,
    pub text: String,
    pub choices: Vec<WorkChoice>,
}

pub struct WorkAnswer {
    pub suppress: bool,
    pub choice: WorkChoice,
    pub reason: String,
}

impl WorkPane {
    pub(crate) fn show(&self, desk: &dyn Desk) -> Result<Option<WorkAnswer>, Refusal> {
        Ok(desk
            .show_pane(self)
            .map_err(Refusal::invalid)?
            .filter(|a| self.choices.contains(&a.choice))
            .or_else(|| {
                self.choices
                    .contains(&WorkChoice::SkipMemory)
                    .then(|| WorkAnswer {
                        suppress: false,
                        choice: WorkChoice::SkipMemory,
                        reason: String::new(),
                    })
            }))
    }
}

#[derive(Default)]
pub(super) struct Rights {
    commands: BTreeSet<(Folder, String)>,
}

/// What the program reported since its message was sent. It says which changes are its own.
#[derive(Default)]
struct Turn {
    before: Option<i64>,
    steps: nonlinear_core::TurnSteps,
    /// By the number that the program gave each command: since when, and whether it runs tests.
    running: BTreeMap<String, (nonlinear_core::Ms, bool)>,
    after: Option<i64>,
}

#[derive(Default)]
struct Here {
    turn: Turn,
    /// Every file that this chat changed since it got the folder.
    own: BTreeSet<String>,
    facts: Option<nonlinear_wire::WorkFacts>,
    untested: bool,
    tested: Option<nonlinear_core::Ms>,
    latest: i64,
    approved: ChatContext,
    started_with: permissions::Decision,
    warned: bool,
    rules: rule_files::Active,
    larger_copies: bool,
    commands: BTreeSet<String>,
    session: Option<(nonlinear_core::ChatContext, String)>,
    earlier: BTreeMap<i64, (ChatContext, String)>,
    memories: BTreeMap<i64, String>,
    question: Option<Arc<Question>>,
}

struct Question {
    said: i64,
    pane: WorkPane,
    answer: mpsc::SyncSender<WorkAnswer>,
    answered: AtomicBool,
}

#[derive(Clone, PartialEq, Eq, PartialOrd, Ord)]
struct Folder {
    project: i64,
    path: PathBuf,
    repository: PathBuf,
    device: u64,
    inode: u64,
    settings: BTreeMap<&'static str, Vec<u8>>,
}

#[derive(PartialEq)]
pub(crate) enum MemoryCheck<'a> {
    Other,
    Ask,
    Note(MemoryWrite<'a>),
}

impl MemoryCheck<'_> {
    pub(crate) fn note(&self) -> Option<&MemoryWrite<'_>> {
        match self {
            Self::Note(note) => Some(note),
            _ => None,
        }
    }
}

#[derive(PartialEq)]
pub(crate) struct MemoryWrite<'a> {
    dir: &'a Path,
    target: PathBuf,
    exact: bool,
    before: Option<&'a str>,
    text: &'a str,
}

impl MemoryWrite<'_> {
    pub(crate) fn preview(&self, full: bool) -> String {
        let show = |s: &str| {
            if full {
                return visible_lines(s);
            }
            let end = s.floor_char_boundary(8192);
            let mut shown = visible_lines(&s[..end]);
            if end < s.len() {
                shown.push_str(&format!("\nShowing {end} of {} bytes. Open the file in the memory folder for the full text.", s.len()));
            }
            shown
        };
        let relative = self.target.strip_prefix(self.dir).unwrap_or(&self.target);
        let name = visible(&relative.to_string_lossy());
        match self.before {
            Some(old) => format!("{name}\nBefore\n{}\nAfter\n{}", show(old), show(self.text)),
            None => format!("{name}\n{}", show(self.text)),
        }
    }
}

pub struct Work {
    chat: i64,
    project: String,
    place: ChatPlace,
    model: String,
    root: Arc<Fenced>,
    grant: String,
    folder: Folder,
    here: Mutex<Here>,
}

pub(crate) fn confirm_permissions(app: &App, question: String, apply: bool) -> Result<(), Refusal> {
    let _turn = app.busy.with_dialog("chat work pane")?;
    let desk = app
        .settings
        .window
        .as_ref()
        .map(|w| w.desk.as_ref())
        .filter(|_| trial(app))
        .ok_or_else(|| {
            Refusal::forbidden("Project permissions are available only in the trial app. Open a trial copy to use them.")
        })?;
    let pane = WorkPane {
        title: if apply {
            "Apply to all?"
        } else {
            "Change permissions?"
        },
        text: format!(
            "{question}\n\nGo ahead lets agents delete files and send data outside this Mac without asking. You’ll still be asked before signing in, closing accounts or granting access to folders on your Mac."
        ),
        choices: vec![WorkChoice::Confirm],
    };
    pane.show(desk)?.ok_or_else(|| {
        let mut why = Refusal::invalid("Permissions stayed the same. Choose again to change them.");
        why.detail = Value::from("permissions_cancelled");
        why
    })?;
    Ok(())
}

pub(super) fn available(app: &App, place: ChatPlace) -> bool {
    matches!(
        place,
        ChatPlace::Account {
            program: AiProgram::Claude | AiProgram::Codex,
            ..
        }
    ) && trial(app)
}

pub(super) fn trial(app: &App) -> bool {
    !app.is_only_looked_at()
        && !app.is_practice()
        && app.settings.places.is_some()
        && app
            .settings
            .window
            .as_ref()
            .is_some_and(|w| w.desk.has_work_pane())
}

// Quote the same characters the rest of the app detects, preserving the difference
// between a real newline and somebody typing a backslash followed by n.
pub(crate) fn visible_lines(text: &str) -> String {
    text.split('\n')
        .map(|s| format!("  | {}", visible(s)))
        .collect::<Vec<_>>()
        .join("\n")
}

pub(crate) fn visible(text: &str) -> String {
    visible_up_to(text, usize::MAX).0
}

fn visible_up_to(text: &str, limit: usize) -> (String, bool) {
    let end = text.floor_char_boundary(limit);
    let mut out = String::new();
    for (c, odd) in hides_in(&text[..end]) {
        let before = out.len();
        if c == '\\' || c.is_control() || odd || nonlinear_wire::is_invisible(c) {
            out.extend(c.escape_default());
        } else {
            out.push(c);
        }
        if out.len() > limit {
            out.truncate(before);
            return (out, false);
        }
    }
    (out, end == text.len())
}

impl Folder {
    fn read(root: &Fenced, project: i64) -> io::Result<Self> {
        root.check()?;
        let path = root.path();
        // A main checkout has a directory here, whatever spelling the disk returns.
        if !path.join(".git").symlink_metadata()?.is_file() || path.to_str().is_none() {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        let repository = repository_at(path).ok_or(io::ErrorKind::PermissionDenied)?;
        let info = path.symlink_metadata()?;
        let mut settings = BTreeMap::new();
        for name in [
            ".claude/settings.json",
            ".claude/settings.local.json",
            ".mcp.json",
            ".codex/config.toml",
        ] {
            let file = match root.file(name) {
                Ok(file) => file,
                Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
                Err(e) => return Err(e),
            };
            let mut file = file;
            let mut hash = Sha256::new();
            let mut piece = [0u8; 8192];
            loop {
                let n = file.read(&mut piece)?;
                if n == 0 {
                    break;
                }
                hash.update(&piece[..n]);
            }
            settings.insert(name, hash.finalize().to_vec());
        }
        Ok(Self {
            project,
            path: path.into(),
            repository,
            device: info.dev(),
            inode: info.ino(),
            settings,
        })
    }
}

/// A text about the code needs no tests.
fn is_code(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    name.rsplit_once('.').is_some_and(|(_, kind)| {
        !matches!(
            &*kind.to_ascii_lowercase(),
            "md" | "txt" | "rst" | "adoc" | "png" | "jpg" | "jpeg" | "gif" | "svg" | "pdf" | "log"
        )
    })
}

/// Whether a command runs tests, by the words that the usual programs have for it.
fn runs_tests(command: &str) -> bool {
    command
        .split(['\n', ';', '&', '|'])
        .map(|part| part.split_whitespace().collect::<Vec<_>>())
        .any(|words| {
            words.iter().enumerate().any(|(i, word)| {
                let program = word.rsplit('/').next().unwrap_or(word);
                matches!(
                    program,
                    "pytest"
                        | "vitest"
                        | "jest"
                        | "rspec"
                        | "phpunit"
                        | "ctest"
                        | "tox"
                        | "nextest"
                ) || (matches!(
                    program,
                    "cargo"
                        | "npm"
                        | "pnpm"
                        | "yarn"
                        | "bun"
                        | "deno"
                        | "go"
                        | "swift"
                        | "make"
                        | "just"
                        | "mix"
                        | "dotnet"
                        | "gradle"
                        | "gradlew"
                        | "mvn"
                        | "rake"
                        | "zig"
                ) && words[i + 1..]
                    .iter()
                    .take(3)
                    .any(|next| *next == "test" || *next == "t" || next.starts_with("test:")))
            })
        })
}

fn project_name(app: &App, ctx: &Ctx, id: i64) -> Result<String, Refusal> {
    app.store
        .projects(ctx)?
        .into_iter()
        .find(|p| p.id == id)
        .map(|p| p.name)
        .ok_or_else(|| Refusal::invalid("Choose a project that’s still in the list."))
}

fn verified_memory_target(dir: &Path, path: &Path) -> bool {
    dir.ancestors()
        .nth(3)
        .and_then(|home| Some((home, path.strip_prefix(home).ok()?.to_str()?)))
        .is_some_and(|(home, relative)| Fenced::memory_target(home, relative))
}

// Resolve links before "..". Only strip missing normal names, never a dangling
// link or a parent traversal that the filesystem couldn't resolve.
fn destination(path: &Path) -> Option<PathBuf> {
    for parent in path.ancestors() {
        match parent.symlink_metadata() {
            Ok(_) => {
                let mut resolved = parent.canonicalize().ok()?;
                let suffix = path.strip_prefix(parent).ok()?;
                if !suffix.as_os_str().is_empty() {
                    resolved.push(suffix);
                }
                return Some(resolved);
            }
            Err(e) if e.kind() == io::ErrorKind::NotFound && parent.file_name().is_some() => (),
            Err(_) => return None,
        }
    }
    None
}

fn memory_notice(mode: &str, context: ChatContext) -> &'static str {
    if !context.memory || context.read_only {
        return "";
    }
    match (mode, context.ask) {
        (GO, MemoryAsk::Always) => ". You’ll still be asked before a memory is saved.",
        (ASK, MemoryAsk::Never) => ". Memories are saved without asking.",
        _ => "",
    }
}

impl Work {
    fn codex(&self) -> bool {
        Self::is_codex(self.place)
    }

    fn is_codex(place: ChatPlace) -> bool {
        matches!(
            place,
            ChatPlace::Account {
                program: AiProgram::Codex,
                ..
            }
        )
    }

    fn permission(&self, app: &App) -> permissions::Decision {
        let decision = app
            .store
            .chat_permission(self.chat, self.project())
            .unwrap_or_else(|_| permissions::Decision {
                source: "Unavailable".into(),
                ..Default::default()
            });
        self.effective(decision)
    }

    // Codex has its own native workspace grant. Its further questions always ask.
    pub(super) fn effective(&self, decision: permissions::Decision) -> permissions::Decision {
        Self::for_program(self.place, decision)
    }

    fn for_program(place: ChatPlace, mut decision: permissions::Decision) -> permissions::Decision {
        if Self::is_codex(place) && decision.mode == Permission::Ask && !decision.expired {
            decision.mode = Permission::Risky;
            decision.source = "Codex workspace".into();
        }
        decision
    }

    pub(super) fn starting(&self, app: &App) {
        let decision = self.permission(app);
        lock(&self.here).started_with = decision;
    }

    // No tool is approved by a startup flag. The private pipe stays in the loop
    // even for Go ahead, so each step can see a shorter grant or a changed default.
    pub(crate) fn needs_restart(&self, app: &App) -> bool {
        let now = self.permission(app);
        let mut here = lock(&self.here);
        if now.mode == Permission::Go {
            here.started_with = now;
            return false;
        }
        now.expired && (!here.started_with.expired || here.started_with.source != now.source)
    }

    pub(super) fn asking(&self) -> bool {
        lock(&self.here).question.is_some()
    }

    pub(super) fn view(&self, decision: permissions::Decision) -> ChatWork {
        let permissions::Decision {
            mode,
            source,
            until,
            expired,
        } = decision;
        // Two locks in one expression would both be held, and the second would wait for good.
        let (asking, facts) = {
            let here = lock(&self.here);
            (here.question.is_some(), here.facts)
        };
        ChatWork {
            path: visible(&self.path().to_string_lossy()),
            own_copy: true,
            branch: None,
            project: self.folder.project,
            folder: visible(
                self.root
                    .path()
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or_default(),
            ),
            mode: mode.label().into(),
            source: Some(source),
            until,
            expired,
            asking,
            facts,
        }
    }

    fn description(&self) -> String {
        let account = match self.place {
            ChatPlace::Account { program, account } => {
                let who =
                    account.map_or_else(|| "usual account".into(), |id| format!("account {id}"));
                format!("{} · {who}", program.facts().name)
            }
            _ => unreachable!(),
        };
        format!(
            "Chat {} · {} · {}\nProject {} · {}\nFolder\n{}",
            self.chat,
            visible(&self.model),
            account,
            self.folder.project,
            visible(&self.project),
            visible(&self.root.path().to_string_lossy())
        )
    }

    pub(crate) fn path(&self) -> &Path {
        self.root.path()
    }

    // A sandbox can create a new file (or remove an old one). Check every
    // existing component through the held directory, including move targets.
    pub(crate) fn contains(&self, path: &Value, directory: bool) -> bool {
        let Some(name) = path.as_str().filter(|s| !s.trim().is_empty()) else {
            return false;
        };
        let path = Path::new(name);
        let relative = if path.is_absolute() {
            let Ok(relative) = path.strip_prefix(self.path()) else {
                return false;
            };
            relative
        } else if directory {
            return false;
        } else {
            path
        };
        let Some(name) = relative.to_str() else {
            return false;
        };
        if directory {
            self.root.directory(name).is_ok()
        } else if self.is_rule(name) {
            false
        } else {
            match self.root.file(name) {
                Ok(_) => true,
                Err(e) => e.kind() == io::ErrorKind::NotFound && self.root.check().is_ok(),
            }
        }
    }

    // The CLI shares the main repo's default auto-memory directory between
    // worktrees. A custom directory or hashed long name is never guessed.
    pub(crate) fn memory_folder(
        &self,
        places: &crate::Places,
        account: &nonlinear_core::Account,
    ) -> Option<PathBuf> {
        if account.program != AiProgram::Claude || !self.folder.repository.ends_with(".git") {
            return None;
        }
        let repo = self.folder.repository.parent()?.to_str()?;
        let key: String = repo
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect();
        if key.len() > 200 {
            return None;
        }
        let home = places
            .folder_of(account)
            .or_else(|| places.usual_folder(account.program).map(Path::to_owned))
            .or_else(|| {
                Some(
                    places
                        .home
                        .canonicalize()
                        .ok()?
                        .join(account.program.facts().home),
                )
            })?;
        Some(home.join("projects").join(key).join("memory"))
    }

    pub(crate) fn memory_index(&self, dir: &Path) -> bool {
        verified_memory_target(dir, &dir.join("MEMORY.md"))
    }

    pub(crate) fn memory_write<'a>(
        &self,
        dir: Option<&'a Path>,
        tool: &str,
        input: &'a Value,
    ) -> MemoryCheck<'a> {
        use MemoryCheck::*;
        if !matches!(tool, "Write" | "Edit") {
            return Other;
        }
        let (Some(dir), Some(file)) = (dir, input["file_path"].as_str()) else {
            return Ask;
        };
        let path = self.path().join(file);
        let (Some(root), Some(target)) = (destination(dir), destination(&path)) else {
            return Ask;
        };
        let Ok(relative) = target.strip_prefix(&root) else {
            // A link out of memory or a hard link cannot earn a file exemption.
            return if path.starts_with(dir) || target.metadata().is_ok_and(|m| m.nlink() > 1) {
                Ask
            } else {
                Other
            };
        };
        let Some((text, before)) = Self::memory_text(tool, input) else {
            return Ask;
        };
        // Resolving a name can only restrict access. Automatic approval still
        // requires the original absolute spelling and the no-link walk.
        let exact = Path::new(file).as_os_str() == dir.join(relative).as_os_str()
            && relative.to_str().is_some_and(nonlinear_core::code::inside)
            && file.ends_with(".md")
            && verified_memory_target(dir, &path);
        Note(MemoryWrite {
            dir,
            target,
            exact,
            before,
            text,
        })
    }

    fn memory_text<'a>(tool: &str, input: &'a Value) -> Option<(&'a str, Option<&'a str>)> {
        let fields = input.as_object()?;
        let text = match tool {
            "Write" if fields.len() == 2 => input["content"].as_str()?,
            "Edit"
                if input["old_string"].is_string()
                    && fields.keys().all(|k| {
                        matches!(
                            k.as_str(),
                            "file_path" | "old_string" | "new_string" | "replace_all"
                        )
                    })
                    && input.get("replace_all").is_none_or(Value::is_boolean) =>
            {
                input["new_string"].as_str()?
            }
            _ => return None,
        };
        Some((text, input["old_string"].as_str()))
    }

    fn context(&self, app: &App) -> Result<ChatContext, TalkError> {
        let wanted = app
            .store
            .chat_to_run_in(self.chat, Some(self.project()))
            .map_err(|_| TalkError::Failed)?
            .context;
        Ok(self.limited(wanted))
    }

    pub(super) fn preview(&self, note: i64, text: String) {
        let mut here = lock(&self.here);
        here.memories.insert(note, text);
        while here.memories.values().map(String::len).sum::<usize>() > 256 * 1024 {
            here.memories.pop_first();
        }
    }

    pub(super) fn handoff(&self, app: &App) -> Result<Vec<String>, TalkError> {
        self.check(app)?;
        let view = self.view(self.permission(app));
        let mut facts = vec![
            format!("Work folder · {}", view.folder),
            format!(
                "Project access · {}. Access ends when you choose Just talk or quit Nonlinear.",
                view.mode
            ),
        ];
        if let Some(branch) = nonlinear_wire::branch_at(self.path()) {
            facts.push(format!("Branch · {}", visible(&branch)));
        }
        match crate::code::uncommitted(app, &self.root, None) {
            Ok(names) => facts.extend(
                names
                    .iter()
                    .map(|n| format!("Uncommitted · {}", visible(n))),
            ),
            Err(_) => facts
                .push("Couldn’t compare the folder with the last commit. Check Changes.".into()),
        }
        self.check(app)?;
        Ok(facts)
    }

    pub(super) fn project(&self) -> i64 {
        self.folder.project
    }

    pub(super) fn fill(&self, app: &App, page: &mut nonlinear_wire::ChatPage) {
        if let Some(view) = page.chat.work.as_mut()
            && self.root.check().is_ok()
        {
            view.branch = nonlinear_wire::branch_at(self.path()).map(|name| visible(&name));
            if let Ok(context) = self.context(app) {
                view.mode.push_str(memory_notice(&view.mode, context));
            }
        }
        let here = lock(&self.here);
        for said in &mut page.said {
            said.memory = here.memories.get(&said.id).cloned();
            if said.memory.is_none()
                && said.by == nonlinear_wire::SaidBy::Note
                && said.words == "Saved a memory"
            {
                said.words
                    .push_str(". Open the memory folder to see older notes.");
            }
        }
    }

    pub(crate) fn session(&self, context: nonlinear_core::ChatContext) -> Option<String> {
        lock(&self.here)
            .session
            .as_ref()
            .filter(|(was, _)| was.same_start(context))
            .map(|(_, id)| id.clone())
    }

    pub(super) fn deny_step(&self) {
        if let Some(q) = &lock(&self.here).question {
            q.answered.store(true, Ordering::SeqCst);
            let _ = q.answer.try_send(WorkAnswer {
                suppress: false,
                choice: if self.codex() {
                    WorkChoice::Decline
                } else {
                    WorkChoice::Deny
                },
                reason: "Everything is stopped.".into(),
            });
        }
    }

    pub(super) fn end_question(&self) {
        lock(&self.here).question = None;
    }

    // A working session is only resumable inside the original folder grant.
    pub(super) fn crossed(&self, note: i64) {
        let mut here = lock(&self.here);
        if let Some(old) = here.session.take() {
            here.earlier.insert(note, old);
        }
    }

    pub(super) fn earlier(&self, note: i64, context: ChatContext) -> Option<String> {
        lock(&self.here)
            .earlier
            .get(&note)
            .filter(|(was, _)| *was == context)
            .map(|(_, id)| id.clone())
    }

    pub(super) fn forget_session(&self) {
        lock(&self.here).session = None;
    }

    pub(super) fn remember(&self, context: nonlinear_core::ChatContext, session: String) {
        lock(&self.here).session = Some((context, session));
    }

    pub(super) fn check(&self, app: &App) -> Result<(), TalkError> {
        let ctx = Ctx {
            actor: nonlinear_core::Actor::Owner,
            session: None,
            request_id: None,
        };
        if !Folder::read(&self.root, self.folder.project).is_ok_and(|f| f == self.folder)
            || !project_name(app, &ctx, self.folder.project).is_ok_and(|p| p == self.project)
            || !app
                .store
                .chat_to_run(self.chat)
                .is_ok_and(|r| r.place == self.place && r.model == self.model)
        {
            return Err(TalkError::Says(CHANGED.into()));
        }
        Ok(())
    }

    fn live(&self, book: &Book, said: i64) -> bool {
        current(book, self.chat, Some(self))
            && book
                .answers
                .get(&self.chat)
                .is_some_and(|a| a.id == said && a.ending.is_none() && a.stopping.is_none())
    }

    /// A step wrote this file, by the path that the program gave.
    pub(crate) fn wrote(&self, path: &Value) {
        let Some(name) = path.as_str() else { return };
        let full = self.path().join(name);
        let real = destination(&full).unwrap_or(full);
        let root = self.path();
        let root = root.canonicalize().unwrap_or_else(|_| root.to_owned());
        if let Ok(inside) = real.strip_prefix(&root)
            && let Some(name) = inside.to_str()
        {
            let mut here = lock(&self.here);
            here.untested |= is_code(name);
            here.turn.steps.named.insert(name.to_owned());
        }
    }

    pub(crate) fn command_began(&self, id: &str, command: &Value, now: nonlinear_core::Ms) {
        let tests = command.as_str().is_some_and(runs_tests);
        let turn = &mut lock(&self.here).turn;
        turn.running.insert(id.to_owned(), (now, tests));
    }

    /// It has to be allowed first. Until then it does nothing, and a no leaves it at that.
    pub(crate) fn command_waits(&self, id: &str) {
        lock(&self.here).turn.running.remove(id);
    }

    pub(crate) fn command_ended(&self, id: &str, now: nonlinear_core::Ms) {
        let mut here = lock(&self.here);
        if let Some((since, tests)) = here.turn.running.remove(id) {
            here.turn.steps.commands.push((since, Some(now)));
            // Also if they failed: then the agent knows, and nobody has to ask for them.
            if tests {
                here.untested = false;
                here.tested = Some(now);
            }
        }
    }

    fn count(&self, app: &App, said: i64, mut turn: Turn) {
        let (Some(before), Some(after)) = (turn.before, turn.after) else {
            return;
        };
        turn.steps
            .commands
            .extend(turn.running.values().map(|(since, _)| (*since, None)));
        let mut budget = nonlinear_core::TurnBudget::default();
        let mut own = BTreeSet::new();
        let mut code = None;
        let result =
            app.store
                .turn_changes(before, after, &turn.steps, &mut budget, |path, at, ours| {
                    if ours {
                        own.insert(path.to_owned());
                    }
                    if is_code(path) {
                        code = code.max(at);
                    }
                });
        let saved = result.and_then(|changed| {
            let Some(changed) = changed else {
                return Ok(());
            };
            // A failed final save is retried with the same report.
            let gate = app.talks.gate(self.chat);
            let _one = lock(&gate);
            let mut book = app.talks.book();
            if let Some(report) = book
                .answers
                .get_mut(&self.chat)
                .filter(|answer| answer.id == said)
                .and_then(|answer| answer.report.as_mut())
            {
                report.usage.changed = Some(changed);
                return Ok(());
            }
            drop(book);
            app.store.save_turn_changes(said, changed)
        });
        if saved.is_err() {
            app.settings
                .log
                .line("Couldn't list the files that a chat changed. The files are kept.");
        }
        {
            let mut here = lock(&self.here);
            here.own.extend(own);
            here.untested |= code > here.tested;
            here.latest = here.latest.max(said);
        }
        app.live.name(Part::Chats);
        let names = if Instant::now() < budget.until
            && budget.bytes > 0
            && !lock(&self.here).own.is_empty()
        {
            crate::code::uncommitted(app, &self.root, Some(&budget)).ok()
        } else {
            None
        };
        let mut here = lock(&self.here);
        let untested = here.untested;
        if here.latest == said {
            here.facts = Some(nonlinear_wire::WorkFacts {
                uncommitted: names
                    .is_some_and(|names| names.iter().any(|name| here.own.contains(name))),
                untested: here.untested,
            });
        } else if let Some(facts) = &mut here.facts {
            facts.untested = untested;
        }
        drop(here);
        app.live.name(Part::Chats);
    }

    pub(crate) fn after(
        &self,
        to: &ReplyTo,
        turn: i64,
        stop: &AtomicBool,
        end: crate::talk::Heard,
    ) {
        let Some(app) = to.app.upgrade() else { return };
        if !stop.load(Ordering::SeqCst)
            && let Err(TalkError::Says(why)) = self.keep(&app, turn, Some(to.said), stop)
            && !stop.load(Ordering::SeqCst)
        {
            // Save the warning with the answer, including on a retry of its final save.
            let mut book = app.talks.book();
            if self.live(&book, to.said)
                && let Some(answer) = book.answers.get_mut(&self.chat)
            {
                answer.note = Some(why);
            }
        }
        // Sending the end can start the next turn. Take this turn's steps with us.
        let finished = {
            let book = app.talks.book();
            self.live(&book, to.said)
                .then(|| std::mem::take(&mut lock(&self.here).turn))
        };
        let Some(finished) = finished.filter(|turn| turn.after.is_some()) else {
            to.send(end);
            return;
        };
        let _counting = app.store.counting_turn(to.said);
        to.send(end);
        self.count(&app, to.said, finished);
    }

    // Before the turn there is only a starting request. Afterwards the
    // answer has its own number, distinct from the turn saved with the files.
    pub(super) fn keep(
        &self,
        app: &App,
        turn: i64,
        answer: Option<i64>,
        stop: &AtomicBool,
    ) -> Result<(), TalkError> {
        let why = if answer.is_some() {
            states::Why::After
        } else {
            states::Why::Before
        };
        self.root
            .check()
            .map_err(|_| TalkError::Says(CHANGED.into()))?;
        let mut options = states::Options {
            watching: app.settings.watching.clone(),
            turn: Some((self.chat, turn)),
            stop: Some(stop),
            ..states::Options::default()
        };
        if lock(&self.here).larger_copies {
            options.confirmed = true;
            options.wait = None;
            options.file_bytes = None;
        }
        let saved = states::keep_with(
            &app.store,
            self.path(),
            why,
            states::Look::ByMarks,
            &options,
        )
        .map_err(copy_problem)?;
        match answer {
            None => {
                lock(&self.here).turn = Turn {
                    before: Some(saved.state),
                    ..Turn::default()
                }
            }
            Some(said) => {
                let book = app.talks.book();
                if !self.live(&book, said) {
                    return Err(TalkError::Failed);
                }
                let mut here = lock(&self.here);
                here.turn.after = Some(saved.state);
                here.turn.steps.recent = saved.recent;
            }
        }
        let mut large = false;
        let mut other = false;
        for (_, reason) in saved.left_out {
            match reason {
                states::StateLeftOut::GitsOwn | states::StateLeftOut::MadeAgain => (),
                states::StateLeftOut::TooBig { .. } => large = true,
                _ => other = true,
            }
        }
        if !large && !other {
            return Ok(());
        }
        {
            let book = app.talks.book();
            let current = match answer {
                Some(said) => self.live(&book, said),
                None => book.current(app, self.chat) && current(&book, self.chat, Some(self)),
            };
            if !current || stop.load(Ordering::SeqCst) {
                return Err(TalkError::Failed);
            }
        }
        let mut words = String::new();
        if large {
            words.push_str("Some files were too large to save. Open Project access and choose Folder copies to include large files next time.");
        }
        if other {
            if large {
                words.push_str(" Other files are missing from the copy too.");
            } else {
                words.push_str("Some files aren’t in the saved copy.");
            }
            words.push_str(" Keep a separate backup of your work.");
        }
        note(app, self.chat, &words).map_err(|_| TalkError::Says(words))
    }
}

// Some state errors name private paths. Only the size and time checks
// and the data-folder warning can be shown without those names.
fn copy_problem(error: states::CantKeep) -> TalkError {
    let confirm = "Open Project access and choose Folder copies to confirm, then try again.";
    let why = match error {
        states::CantKeep::Stopping | states::CantKeep::GoingBack => return TalkError::Failed,
        states::CantKeep::Invalid(s) if s.starts_with("Ask first before keeping ") =>
            format!("{} {confirm}", s.trim_end_matches(" Choose a smaller folder or confirm this one.")),
        states::CantKeep::Invalid(s) if s.contains("keeping the files took too long") =>
            format!("Saving the folder took too long. {confirm}"),
        states::CantKeep::Invalid(s) if s.starts_with("Choose a work folder separate") => s,
        states::CantKeep::Invalid(_) => "Couldn’t read the work folder. Check the file names and permissions and try again.".into(),
        _ => "Couldn’t save a copy of the work folder. Check the folder and free space before trying again.".into(),
    };
    TalkError::Says(why)
}

fn note(app: &App, chat: i64, words: &str) -> Result<(), TalkError> {
    app.store
        .chat_note(chat, words)
        .map_err(|_| TalkError::Failed)?;
    app.live.name(Part::Chats);
    Ok(())
}

pub(super) fn current(book: &Book, chat: i64, work: Option<&Work>) -> bool {
    !book.paused
        && match (work, book.work.get(&chat)) {
            (None, None) => true,
            (Some(old), Some(now)) => std::ptr::eq(old, &**now),
            _ => false,
        }
}

pub(super) fn idle(book: &Book, chat: i64) -> bool {
    !book.answers.contains_key(&chat)
        && !book.starting.contains_key(&chat)
        && !book.waiting.iter().any(|(n, _)| *n == chat)
        && !book.stopping.contains_key(&chat)
}

const PICK_AGAIN: &str =
    "This chat or its permissions changed in another window. Check the chat and choose again.";
const BETWEEN: &str =
    "Wait for the reply to finish and answer any open question, then choose again.";

impl Work {
    // A picker cannot approve anything. Its receipt binds a press to the grant
    // and the exact choice shown, even after switching away and back again.
    fn switch_preview(
        &self,
        model: &nonlinear_wire::ModelView,
        rights: &permissions::Switch,
    ) -> (String, String) {
        let key = nonlinear_wire::hex(&Sha256::digest(format!(
            "{}:{}:{rights:?}",
            self.grant, model.id
        )));
        let decision = Self::for_program(model.place, rights.decision.clone());
        let mut words = format!("{} · {}", decision.description(), visible(&decision.source));
        if decision.mode == Permission::Go {
            words.push_str(". It can delete files and send data outside this Mac without asking.");
        }
        if Self::is_codex(model.place) {
            words.push('\n');
            words.push_str(Self::policy(model.place));
        } else if decision.mode == Permission::Risky {
            words.push_str(". It can read and edit existing files here. It asks before running commands you haven’t allowed.");
        }
        (key, words)
    }

    pub(super) fn switches(
        &self,
        app: &App,
    ) -> Result<BTreeMap<u32, (String, String)>, nonlinear_core::CoreError> {
        let mut choices = BTreeMap::new();
        let mut by_account = Vec::new();
        let models: Vec<_> = app
            .talks
            .book()
            .models
            .iter()
            .filter(|m| available(app, m.place))
            .cloned()
            .collect();
        for m in &models {
            let key = (m.place, permissions::family(m.place, &m.name));
            let rights = if let Some((_, rights)) = by_account.iter().find(|(k, _)| *k == key) {
                rights
            } else {
                let new = nonlinear_wire::NewChat {
                    place: m.place,
                    model: m.name.clone(),
                };
                let rights = match app.store.switch_rights(self.chat, self.project(), &new) {
                    Ok(rights) => rights,
                    // Its project can just have got another orchestrator. The chat stays readable.
                    Err(
                        nonlinear_core::CoreError::NotFound(_)
                        | nonlinear_core::CoreError::Forbidden(_),
                    ) => continue,
                    Err(error) => return Err(error),
                };
                by_account.push((key, rights));
                &by_account[by_account.len() - 1].1
            };
            let (version, mut summary) = self.switch_preview(m, rights);
            if rights.ask {
                summary.push_str("\nYour Mac will ask before switching.");
            }
            choices.insert(m.id, (version, summary));
        }
        Ok(choices)
    }
}

pub(crate) fn switch(
    app: &Arc<App>,
    ctx: &Ctx,
    op: &ChatOp,
    link: Option<&crate::listen::Link>,
) -> Result<Value, Refusal> {
    let ChatOp::Model {
        chat,
        model,
        work: Some(seen),
    } = op
    else {
        return Err(Refusal::invalid(PICK_AGAIN));
    };
    let chat = *chat;
    if let Some(reply) = crate::talk::own_calls::previous(app, ctx, op)? {
        return Ok(reply);
    }
    let gate = app.talks.gate(chat);
    let one = lock(&gate);
    let (old, model) = {
        let book = app.talks.book();
        let old = book
            .work
            .get(&chat)
            .ok_or_else(|| Refusal::invalid(PICK_AGAIN))?;
        (old.clone(), book.choice(*model)?.clone())
    };
    if !available(app, model.place) {
        return Err(Refusal::invalid(
            "This AI can’t work in a folder yet. Open Project access… and choose Just talk first.",
        ));
    }
    let check = || {
        crate::window::still_waiting(app, link)?;
        app.in_place()?;
        let book = app.talks.book();
        if !current(&book, chat, Some(&old))
            || !super::can_start(app)
            || book.choice(model.id)? != &model
        {
            return Err(Refusal::invalid(PICK_AGAIN));
        }
        if !idle(&book, chat) || old.asking() {
            return Err(Refusal::invalid(BETWEEN));
        }
        drop(book);
        old.check(app).map_err(|_| Refusal::invalid(CHANGED))
    };
    check()?;
    let new = nonlinear_wire::NewChat {
        place: model.place,
        model: model.name.clone(),
    };
    let rights = app.store.switch_rights(chat, old.project(), &new)?;
    if let Some(why) = app.store.switch_off(chat)? {
        return Err(Refusal::invalid(why));
    }
    let (version, summary) = old.switch_preview(&model, &rights);
    if &version != seen || old.place == model.place && old.model == model.name {
        return Err(Refusal::invalid(PICK_AGAIN));
    }
    let next = Arc::new(Work {
        chat,
        project: old.project.clone(),
        root: Arc::clone(&old.root),
        grant: nonlinear_wire::hex(&nonlinear_core::random_bytes()?),
        folder: old.folder.clone(),
        place: model.place,
        model: model.name.clone(),
        here: Mutex::new(Here::default()),
    });
    // No gate, store or program is held while a person is deciding.
    drop(one);
    let suppress = if rights.ask {
        let _turn = app.busy.with_dialog("chat work pane")?;
        let desk = &app
            .settings
            .window
            .as_ref()
            .ok_or_else(|| Refusal::invalid(MOVED))?
            .desk;
        let pane = WorkPane {
            title: "Allow this AI and account to access this folder?",
            text: format!(
                "{}\nAccount · {}\n\nThe new model receives the conversation so far. If the chat is long, it receives part of it and writes a handoff.\n{}\n{}\n\nIf you select “Don’t ask again,” your choice applies to all project chats on this Mac.",
                next.description(),
                visible(&rights.account),
                summary,
                next.settings_text(rights.context)
            ),
            choices: vec![WorkChoice::Switch],
        };
        pane.show(desk.as_ref())?
            .ok_or_else(|| Refusal::invalid("Switch canceled. Choose a model again to switch."))?
            .suppress
    } else {
        false
    };
    let _one = lock(&gate);
    check()?;
    {
        let was = lock(&old.here);
        let mut here = lock(&next.here);
        here.approved = if rights.same {
            was.approved
        } else if rights.ask {
            rights.context
        } else {
            // Nobody saw a question, so memory and rule files stay within the last yes.
            rule_files::cap(rights.context, was.approved)
        };
        here.larger_copies = was.larger_copies;
        here.rules = was.rules.clone();
        here.memories.clone_from(&was.memories);
        // The folder is as it was: what this chat changed in it, and what of that is tested.
        here.own.clone_from(&was.own);
        here.facts = was.facts;
        here.untested = was.untested;
        here.tested = was.tested;
        here.latest = was.latest;
        if rights.same {
            here.commands.clone_from(&was.commands);
            here.warned = was.warned;
        }
        // No program session, earlier refresh session or open question crosses this boundary.
    }
    let line = format!(
        "Goes on with {} · {} in {} from here.",
        visible_up_to(&model.name, 350).0,
        visible_up_to(&rights.account, 250).0,
        visible_up_to(
            &next
                .path()
                .file_name()
                .unwrap_or_default()
                .to_string_lossy(),
            350
        )
        .0
    );
    // previous() already consumed the window's request, including on cancellation.
    let owner = Ctx {
        request_id: None,
        ..ctx.clone()
    };
    let job = app
        .store
        .switch_work_model(&owner, &rights, &new, &line, suppress)?;
    {
        let mut book = app.talks.book();
        book.lookup.remove(&chat);
        book.refresh_at.remove(&chat);
        if current(&book, chat, Some(&old)) {
            book.work.insert(chat, next);
        }
    }
    super::chose_model(app, chat, model.place, true);
    if let Some(job) = job {
        super::refresh::launch(app, chat, job);
    }
    app.live.name(Part::Chats);
    Ok(crate::talk::own_calls::remember(app, ctx, Value::Null))
}

pub(super) fn show(
    app: &Arc<App>,
    ctx: &Ctx,
    chat: i64,
    project: Option<i64>,
) -> Result<Value, Refusal> {
    let run = app.store.chat_to_run(chat)?;
    if !available(app, run.place) {
        return Err(Refusal::forbidden(
            "This model can only talk here. Choose a model with project access in the Mac app.",
        ));
    }
    let op = ChatOp::WorkPane { chat, project };
    if let Some(reply) = crate::talk::own_calls::previous(app, ctx, &op)? {
        return Ok(reply);
    }
    let desk = app
        .settings
        .window
        .as_ref()
        .ok_or_else(|| Refusal::invalid(MOVED))?
        .desk
        .as_ref();
    let old = app.talks.book().work.get(&chat).cloned();
    if let Some(work) = old.as_ref() {
        work.review(app, desk)?;
    } else {
        let project = project.ok_or_else(|| Refusal::invalid("Choose a project first."))?;
        let name = project_name(app, ctx, project)?;
        let Some(path) = desk.pick_folder("Choose a linked Git worktree for this chat.") else {
            return Ok(crate::talk::own_calls::remember(app, ctx, Value::Null));
        };
        let invalid = |_| {
            Refusal::invalid(
                "Choose a linked Git worktree with readable settings. The main copy can’t be used here.",
            )
        };
        let root = CodeRoot::picked(path)
            .open(app.settings.watching.user.as_deref())
            .map_err(invalid)?;
        let folder = Folder::read(&root, project).map_err(invalid)?;
        let context = app.store.chat_to_run_in(chat, Some(project))?.context;
        let work = Arc::new(Work {
            chat,
            project: name,
            place: run.place,
            model: run.model.clone(),
            root: Arc::new(root),
            grant: nonlinear_wire::hex(&nonlinear_core::random_bytes()?),
            folder,
            here: Mutex::new(Here {
                approved: context,
                ..Here::default()
            }),
        });
        let settings = work
            .folder
            .settings
            .keys()
            .copied()
            .collect::<Vec<_>>()
            .join(", ");
        let mode = work.permission(app).mode;
        let policy = Work::policy(work.place);
        let settings_text = work.settings_text(context);
        let pane = WorkPane {
            title: "Work in this folder?",
            text: format!(
                "{}\n\nPermissions · {}{}\nNonlinear can only check steps the program reports.\n{policy}\n{settings_text}\nSettings location · {}\n\nFile copies can’t undo everything. Access ends when you choose Just talk or quit.",
                work.description(),
                mode.label(),
                memory_notice(mode.label(), context),
                if settings.is_empty() {
                    "None"
                } else {
                    &settings
                }
            ),
            choices: vec![if work.codex() {
                WorkChoice::Risky
            } else {
                WorkChoice::Start
            }],
        };
        if pane.show(desk)?.is_some() {
            let review = if context.rules {
                work.review_rules(app, desk, None, false)?
            } else {
                rule_files::Review::default()
            };
            work.check(app).map_err(|_| Refusal::invalid(CHANGED))?;
            let gate = app.talks.gate(chat);
            let _one = lock(&gate);
            let book = app.talks.book();
            if !current(&book, chat, None)
                || !idle(&book, chat)
                || work.permission(app).mode != mode
            {
                return Err(Refusal::invalid(
                    "Wait for the reply to finish or press Stop, then choose the folder again.",
                ));
            }
            drop(book);
            if app.store.chat_to_run(chat)? != run
                || app.asked.is_over()
                || app.store.chat_to_run_in(chat, Some(project))?.context != context
            {
                return Err(Refusal::invalid(MOVED));
            }
            work.apply_review(app, review, None)?;
            super::changed(app, chat);
            // A talk-only process and its provider transcript must never become a work session.
            app.store.chat_their_id(chat, None)?;
            let mut book = app.talks.book();
            if !current(&book, chat, None) || !idle(&book, chat) {
                return Err(Refusal::invalid(MOVED));
            }
            book.work.insert(chat, work);
            drop(book);
            app.live.name(Part::Chats);
        }
    }
    Ok(crate::talk::own_calls::remember(app, ctx, Value::Null))
}

impl Work {
    fn policy(place: ChatPlace) -> &'static str {
        if Self::is_codex(place) {
            "Codex can’t ask before every step. It can read files outside this folder, edit files here and run commands here without asking. This choice is for this chat only."
        } else {
            "Claude Code can read and change files and run commands. Commands can reach outside this folder and send data out. Nonlinear asks the program to turn off project settings, hooks and MCP servers."
        }
    }

    fn settings_text(&self, context: ChatContext) -> String {
        let memory = if !context.memory {
            "Off"
        } else if context.read_only {
            "Read only"
        } else if self.codex() {
            "Uses the AI program’s settings. Nonlinear can’t ask before Codex saves a memory. You can turn off memory for Codex."
        } else {
            match context.ask {
                MemoryAsk::Always => {
                    "Uses the AI program’s settings. You’ll always be asked before memories are saved."
                }
                MemoryAsk::Never => {
                    "Uses the AI program’s settings. Memories are saved without asking."
                }
                MemoryAsk::Follow => {
                    "Uses the AI program’s settings. Chat permissions determine when you’re asked."
                }
            }
        };
        let rules = if context.rules {
            "Uses the AI program’s settings"
        } else {
            "Off"
        };
        let policy = if self.codex() {
            "Codex can use your account’s rules and project rules you approve. With Rule files off, the chat can’t start if Codex loads your account’s rules."
        } else {
            "Only rules you approve in this folder can be used. If the program loads other rules, the chat won’t start."
        };
        format!("Memory · {memory}\nRule files · {rules}\n{policy}")
    }

    fn review(self: &Arc<Self>, app: &App, desk: &dyn Desk) -> Result<(), Refusal> {
        use WorkChoice::*;
        let stale = || Refusal::invalid(MOVED);
        let question = lock(&self.here).question.clone();
        if let Some(q) = question {
            if q.answered.load(Ordering::SeqCst) {
                return Ok(());
            }
            let Some(answer) = q.pane.show(desk)? else {
                return Ok(());
            };
            let book = app.talks.book();
            if !self.live(&book, q.said)
                || !lock(&self.here)
                    .question
                    .as_ref()
                    .is_some_and(|now| Arc::ptr_eq(&q, now))
            {
                return Err(stale());
            }
            q.answer.try_send(answer).map_err(|_| stale())?;
            q.answered.store(true, Ordering::SeqCst);
            return Ok(());
        }

        let mode = self.permission(app).mode;
        let wanted = app
            .store
            .chat_to_run_in(self.chat, Some(self.project()))?
            .context;
        let actual = self.limited(wanted);
        let pane = WorkPane {
            title: "Permissions",
            text: format!(
                "{}\n\n{}{}\n{}\n\nChat access ends when you choose Just talk or quit. The Mac remembers your project rule choices.",
                self.description(),
                mode.label(),
                memory_notice(mode.label(), actual),
                self.settings_text(actual)
            ),
            choices: if self.codex() {
                vec![JustTalk, Copies, Settings]
            } else {
                vec![
                    JustTalk,
                    ThisChat,
                    ThisProject,
                    Everywhere,
                    Review,
                    Copies,
                    Settings,
                ]
            },
        };
        let Some(scope) = pane.show(desk)?.map(|answer| answer.choice) else {
            return Ok(());
        };
        if scope == JustTalk {
            let gate = app.talks.gate(self.chat);
            let _one = lock(&gate);
            if !current(&app.talks.book(), self.chat, Some(self)) {
                return Err(stale());
            }
            super::stop(app, self.chat, super::Stop::End)?;
            app.talks.book().work.remove(&self.chat);
            app.live.name(Part::Chats);
            return Ok(());
        }
        if scope == Settings {
            self.review_settings(app, desk)?;
            return Ok(());
        }
        if scope == Copies {
            let larger = lock(&self.here).larger_copies;
            let pane = WorkPane {
                title: "Folder copies",
                text: format!(
                    "{}\n\n{}\n\nAllowing larger copies includes large files and can copy a whole disk if you chose its root. Saving may take a long time and use all available space. This applies only to this chat until you end access or quit.",
                    self.description(),
                    if larger {
                        "Larger copies are allowed."
                    } else {
                        "The usual checks are on."
                    }
                ),
                choices: vec![if larger { Usual } else { Larger }],
            };
            if let Some(answer) = pane.show(desk)? {
                self.check(app).map_err(|_| stale())?;
                let book = app.talks.book();
                if !current(&book, self.chat, Some(self)) {
                    return Err(stale());
                }
                lock(&self.here).larger_copies = answer.choice == Larger;
            }
            return Ok(());
        }
        if scope == Review {
            return self.review_commands(app, desk);
        }
        let level = match scope {
            ThisChat => format!("chat.{}", self.chat),
            ThisProject => format!("project.{}", self.project()),
            Everywhere => "all".into(),
            _ => return Err(stale()),
        };
        let key = format!("{}{level}", permissions::PREFIX);
        let was = app.store.pref(&key)?.unwrap_or(Value::Null);
        let mut choices = vec![Ask, Risky, Go];
        if scope != Everywhere {
            choices.push(Inherit);
        }
        let pane = WorkPane {
            title: "What may run without asking?",
            text: format!(
                "{}\n\n{} · Saved until you change it\n\nWith “Ask me for the risky things,” the program can read and edit existing files in this folder. It asks before running commands you haven’t already allowed.\n\nWith “Go ahead,” the program can delete files and send data outside this Mac without asking. Other chats can use this setting too.",
                self.description(),
                scope.label().trim_end_matches('…')
            ),
            choices,
        };
        let Some(answer) = pane.show(desk)? else {
            return Ok(());
        };
        let choice = match answer.choice {
            Ask => "ask",
            Risky => "risky",
            Go => "go",
            Inherit => "above",
            _ => return Err(stale()),
        };
        if !current(&app.talks.book(), self.chat, Some(self)) {
            return Err(stale());
        }
        let ctx = Ctx {
            actor: nonlinear_core::Actor::Owner,
            session: None,
            request_id: None,
        };
        app.store
            .set_chat_context(&ctx, &key, &was, &Value::from(choice))?;
        app.live.name(Part::Chats);
        Ok(())
    }

    fn review_commands(self: &Arc<Self>, app: &App, desk: &dyn Desk) -> Result<(), Refusal> {
        let commands = {
            let book = app.talks.book();
            let mut all = book
                .rights
                .commands
                .iter()
                .filter(|(folder, _)| folder.project == self.folder.project)
                .map(|(folder, command)| (Some(folder.clone()), command.clone()))
                .collect::<Vec<_>>();
            all.extend(
                lock(&self.here)
                    .commands
                    .iter()
                    .map(|cmd| (None, cmd.clone())),
            );
            all
        };
        if commands.is_empty() {
            WorkPane {
                title: "No commands saved",
                text: self.description(),
                choices: vec![],
            }
            .show(desk)?;
            return Ok(());
        }
        let count = commands.len();
        for (index, (scope, command)) in commands.into_iter().enumerate() {
            let folder = scope.as_ref().unwrap_or(&self.folder);
            let pane = WorkPane {
                title: if scope.is_some() {
                    "Allowed in this project"
                } else {
                    "Allowed in this chat"
                },
                text: format!(
                    "{} of {count}\nProject {} · {}\nFolder\n{}\n\n{}",
                    index + 1,
                    self.folder.project,
                    visible(&self.project),
                    visible(&folder.path.to_string_lossy()),
                    visible(&command)
                ),
                choices: if index + 1 < count {
                    vec![WorkChoice::Forget, WorkChoice::Next]
                } else {
                    vec![WorkChoice::Forget]
                },
            };
            match pane.show(desk)?.map(|answer| answer.choice) {
                Some(WorkChoice::Next) => continue,
                Some(WorkChoice::Forget) => (),
                _ => break,
            }
            let mut book = app.talks.book();
            if !current(&book, self.chat, Some(self)) {
                return Err(Refusal::invalid(MOVED));
            }
            if let Some(folder) = scope {
                book.rights.commands.remove(&(folder, command));
            } else {
                lock(&self.here).commands.remove(&command);
            }
        }
        Ok(())
    }

    // No shell parsing. Even a command named "test" can run an arbitrary program.
    fn ordinary_file(&self, tool: &str, input: &Value) -> bool {
        if !matches!(tool, "Read" | "Write" | "Edit") {
            return false;
        }
        let Some(args) = input.as_object() else {
            return false;
        };
        // Extra options can change the target or the effect. Ask about them.
        if args.keys().any(|key| {
            key != "file_path"
                && !matches!(
                    (tool, key.as_str()),
                    ("Read", "offset" | "limit" | "pages")
                        | ("Write", "content")
                        | ("Edit", "old_string" | "new_string" | "replace_all")
                )
        }) {
            return false;
        }
        let Some(file) = input["file_path"].as_str() else {
            return false;
        };
        let path = Path::new(file);
        let Ok(relative) = path.strip_prefix(self.path()) else {
            return false;
        };
        if relative
            .components()
            .any(|c| c.as_os_str().to_string_lossy().starts_with('.'))
        {
            return false;
        }
        let Some(name) = relative.to_str() else {
            return false;
        };
        if self.is_rule(name) || holds_passwords(name, &[]) {
            return false;
        }
        let Ok(file) = self.root.file(name) else {
            return false;
        };
        let mut head = Vec::new();
        file.take(4096).read_to_end(&mut head).is_ok() && !holds_passwords(name, &head)
    }

    fn allowed(
        &self,
        app: &App,
        rights: &Rights,
        command: Option<&str>,
        ordinary_file: bool,
    ) -> bool {
        let decision = self.permission(app);
        if self.codex() || decision.expired {
            return false;
        }
        let mode = decision.mode;
        mode == Permission::Go
            || (mode == Permission::Risky && ordinary_file)
            || command.is_some_and(|cmd| {
                lock(&self.here).commands.contains(cmd)
                    || rights
                        .commands
                        .contains(&(self.folder.clone(), cmd.to_owned()))
            })
    }

    // Put every target before any provider-supplied body. Keep the complete
    // change available in the scrolling view, including the end of a long diff.
    fn tool_details(&self, tool: &str, input: &Value) -> Result<String, TalkError> {
        let path = |value: &Value| {
            value
                .as_str()
                .filter(|s| !s.trim().is_empty())
                .map(visible)
                .ok_or(TalkError::Failed)
        };
        let mut text = format!("Tool · {}\n", visible(tool));
        match tool {
            "Read" | "Write" | "Edit" => {
                text.push_str(&format!("file_path · {}", path(&input["file_path"])?))
            }
            "Glob" | "Grep" => {
                let target = if input["path"].is_null() {
                    visible(&self.path().to_string_lossy())
                } else {
                    path(&input["path"])?
                };
                text.push_str(&format!("path · {target}"));
            }
            "Change files" => {
                let changes = input["changes"].as_array().ok_or(TalkError::Failed)?;
                text.push_str(&format!("Files · {}", changes.len()));
                for item in changes {
                    let kind = &item["kind"];
                    text.push_str(&format!(
                        "\n{} · {}",
                        path(&kind["type"])?,
                        path(&item["path"])?
                    ));
                    for key in ["move_path", "movePath"] {
                        if !kind[key].is_null() {
                            text.push_str(&format!("\nMove to · {}", path(&kind[key])?));
                        }
                    }
                }
            }
            "Bash" => {
                for (key, value) in input.as_object().ok_or(TalkError::Failed)? {
                    if matches!(key.as_str(), "command" | "description") {
                        continue;
                    }
                    text.push_str(&format!(
                        "\n{} · {}",
                        visible(key),
                        visible(&value.to_string())
                    ));
                }
                if let Some(value) = input.get("description") {
                    text.push_str(&format!("\ndescription · {}", visible(&value.to_string())));
                }
                return Ok(format!(
                    "{}\n\n{text}\n\nCommand\n{}",
                    self.description(),
                    path(&input["command"])?
                ));
            }
            _ => return Err(TalkError::Failed),
        }
        Ok(format!(
            "{text}\n\n{}\n\nArguments from the program\n{}",
            self.description(),
            visible(&input.to_string())
        ))
    }

    pub(crate) fn permit(
        &self,
        to: &ReplyTo,
        tool: &str,
        input: &Value,
        check: &MemoryCheck<'_>,
        ended: impl Fn() -> bool,
    ) -> Result<Result<(), String>, TalkError> {
        use WorkChoice::*;
        let app = to.app.upgrade().ok_or(TalkError::Failed)?;
        self.check(&app)?;
        let args = input.as_object().ok_or(TalkError::Failed)?;
        // Only a foreground command without extra switches is ever remembered.
        let command = (!self.codex()
            && tool == "Bash"
            && args
                .keys()
                .all(|k| matches!(k.as_str(), "command" | "description")))
        .then(|| input["command"].as_str())
        .flatten()
        .filter(|cmd| !cmd.trim().is_empty());
        let memory = check.note();
        let memory_policy = |app: &App| -> Result<Option<MemoryAsk>, TalkError> {
            let context = self.context(app)?;
            Ok((context.memory && !context.read_only).then_some(context.ask))
        };
        if let Some(note) = memory {
            let Some(policy) = memory_policy(&app)? else {
                return Ok(Err(
                    "Saving memories is off. Continue without saving this memory.".into(),
                ));
            };
            // Only prepare the full text when the Mac needs to show it.
            let book = app.talks.book();
            if !self.live(&book, to.said) || ended() {
                return Err(TalkError::Failed);
            }
            if app.store.work_stopped() {
                return Ok(Err("Everything is stopped.".into()));
            }
            if note.exact
                && (policy == MemoryAsk::Never
                    || (policy == MemoryAsk::Follow
                        && self.allowed(&app, &book.rights, None, true)))
            {
                return Ok(Ok(()));
            }
        }
        let ordinary =
            matches!(check, MemoryCheck::Other) && !self.codex() && self.ordinary_file(tool, input);
        let (answer, receive) = mpsc::sync_channel(1);
        let mut choices = if memory.is_some() {
            vec![SkipMemory, SaveMemory]
        } else {
            vec![if self.codex() { Decline } else { Deny }, Once]
        };
        if command.is_some() {
            choices.extend([Chat, Project]);
        }
        let shown = match (memory, command) {
            (Some(preview), _) => format!(
                "Claude can use this in future sessions in {}.\n\n{}\n\nTool · {tool}{}\n{}\n\n{}",
                visible(
                    self.folder
                        .repository
                        .parent()
                        .and_then(Path::to_str)
                        .ok_or(TalkError::Failed)?
                ),
                self.description(),
                if input["replace_all"] == true {
                    " · Replace all"
                } else {
                    ""
                },
                visible(input["file_path"].as_str().ok_or(TalkError::Failed)?),
                preview.preview(true),
            ),
            (None, None) if self.codex() && tool == "Command" => format!(
                "Working folder\n{}\n\nAllowing this command can give it access outside the workspace.\n\n{}\n\nCommand from Codex\n{}",
                visible(input["cwd"].as_str().ok_or(TalkError::Failed)?),
                self.description(),
                visible(input["command"].as_str().ok_or(TalkError::Failed)?),
            ),
            (None, Some(cmd)) => format!(
                "{}\n\nAllow in this chat covers this command in this folder until you end access or quit. A project choice also covers other chats here until you quit. A script can change.\n\nCommand\n{}",
                self.description(),
                visible(cmd)
            ),
            (None, None) => self.tool_details(tool, input)?,
        };
        let q = Arc::new(Question {
            said: to.said,
            pane: WorkPane {
                title: if memory.is_some() {
                    "Save this memory?"
                } else {
                    "May I?"
                },
                text: shown,
                choices,
            },
            answer,
            answered: AtomicBool::new(false),
        });
        {
            let book = app.talks.book();
            if !self.live(&book, to.said) || ended() {
                return Err(TalkError::Failed);
            }
            if app.store.work_stopped() {
                return Ok(Err("Everything is stopped.".into()));
            }
            if matches!(check, MemoryCheck::Other)
                && self.allowed(&app, &book.rights, command, ordinary)
            {
                return Ok(Ok(()));
            }
            lock(&self.here).question = Some(q.clone());
        }
        app.live.name(Part::Chats);
        // Stop and a dead program must release the reader even if the pane is still open.
        drop(app);
        let decision = loop {
            match receive.recv_timeout(Duration::from_millis(100)) {
                Ok(answer) => break Some(answer),
                Err(mpsc::RecvTimeoutError::Timeout) if !ended() => continue,
                _ => break None,
            }
        };
        let app = to.app.upgrade().ok_or(TalkError::Failed)?;
        {
            let mut here = lock(&self.here);
            if !here
                .question
                .as_ref()
                .is_some_and(|now| Arc::ptr_eq(now, &q))
            {
                return Err(TalkError::Failed);
            }
            here.question = None;
        }
        app.live.name(Part::Chats);
        if decision.is_none() && memory.is_some() {
            return Ok(Err("Continue without saving this memory.".into()));
        }
        let decision = decision.ok_or(TalkError::Failed)?;
        self.check(&app)?;
        if let Some(note) = memory
            && (decision.choice != SaveMemory
                || memory_policy(&app)?.is_none()
                || self.memory_write(Some(note.dir), tool, input) != *check)
        {
            return Ok(Err("Continue without saving this memory.".into()));
        }
        let mut book = app.talks.book();
        if ended() || !self.live(&book, to.said) {
            return Err(TalkError::Failed);
        }
        if app.store.work_stopped() {
            return Ok(Err("Everything is stopped.".into()));
        }
        match decision.choice {
            Deny | Decline => {
                return Ok(Err(if decision.reason.trim().is_empty() {
                    "The owner didn’t allow this step.".into()
                } else {
                    decision.reason
                }));
            }
            Once | SaveMemory => (),
            Chat => {
                lock(&self.here)
                    .commands
                    .insert(command.ok_or(TalkError::Failed)?.into());
            }
            Project => {
                book.rights.commands.insert((
                    self.folder.clone(),
                    command.ok_or(TalkError::Failed)?.into(),
                ));
            }
            _ => return Err(TalkError::Failed),
        }
        Ok(Ok(()))
    }
}
