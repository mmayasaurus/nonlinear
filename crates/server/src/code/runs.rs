//! Run and Test: the owner's commands in a work folder. A page can ask for the pane, stop what
//! runs, and read what it printed. Only an answer in the pane starts something, each time.
//!
//! A program ends with everything it started. There are four nets for that:
//! - It has a process group of its own, which is ended as a whole.
//! - What left the group is found by who started whom, and ended one by one. Somebody looks often
//!   enough for that, but what leaves the group and its parent within one look isn't seen.
//! - A small watcher in the group holds a pipe of ours. When Nonlinear is gone, however that came,
//!   the pipe closes and the watcher ends the group.
//! - A note says which processes there are, for the next start after a hard stop.
//!
//! What a program prints is kept in memory alone, as plain lines. See `Screen`.

use std::collections::{BTreeMap, VecDeque};
use std::fs;
use std::io::{self, Read, Write};
use std::os::fd::OwnedFd;
use std::os::unix::fs::{DirBuilderExt, MetadataExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::code::Fenced;
use nonlinear_core::{Ctx, RUNS};
use nonlinear_wire::{
    AiProgram, ChildProcess, CodeRun, CodeRunKind, CodeRunLast, CodeRunSlot, CodeRunState,
    CodeRunText, CodeRuns, Ms, NO_PROFILES, Part, Process, is_invisible, paid, repository_at,
    take_out_paid,
};
use rustix::fs::{AtFlags, Mode, OFlags, openat, statat, unlinkat};
use rustix::process::{Pid, Signal, kill_process, kill_process_group};
use uuid::Uuid;

use super::commands::{self, Kept, shown};
use super::leads::{self, Trail};
use crate::chats::runner::visible;
use crate::door::App;
use crate::live::Live;
use crate::log::Log;
use crate::programs::{Asked, LAST_WORDS};
use crate::refusal::Refusal;
use crate::still_runs::{in_time, within};
use crate::{Desk, WorkChoice, WorkPane};

/// So much of what a program prints is kept.
const BYTES: usize = 200 * 1024;
const LINES: usize = 5000;
/// The rest of a longer line is left out, and the line says so, also in what goes to an issue.
const LINE: usize = 4000;
const LINE_CUT: &str = " … [rest of line omitted]";
/// So many lines go to an issue.
const LAST: usize = 200;
/// What has no end of its own is taken for text again after so many characters, or a program could
/// hide everything behind it.
const HIDDEN: usize = 4096;
/// How often is looked whether it has ended.
const PAUSE: Duration = Duration::from_millis(30);
/// How often is looked what it has started: often at first, because most of it begins then.
const LOOKS: [(Duration, Duration); 2] = [
    (Duration::from_secs(10), Duration::from_millis(500)),
    (Duration::MAX, Duration::from_secs(2)),
];
/// How long a program has to end by itself, also when Nonlinear ends.
const GRACE: Duration = Duration::from_secs(5);
const GRACE_AT_THE_END: Duration = Duration::from_secs(2);
/// And how long it is ended by force after that, as long as somebody new appears.
const FORCE: Duration = Duration::from_secs(4);
const FORCE_AT_THE_END: Duration = Duration::from_millis(1500);
/// So often is asked who is there before nobody counts on an answer, and so long at the very end.
const ASKS: u32 = 3;
const LAST_LOOK: Duration = Duration::from_millis(500);
/// How long the owner's shell may take to set itself up.
const SETTINGS: Duration = Duration::from_secs(30);

const NO_PANE: &str = "Run and Test aren’t available in this app yet.";
const MAIN_COPY: &str =
    "You can’t run apps or tests in the repository’s main copy. Choose a linked Git worktree.";
const CHANGED: &str = "Nonlinear couldn’t start the command after you confirmed it. The command didn’t run. Try again to review it.";
const STOPPED: &str = "Everything is stopped. Choose Resume work in Crew before running a command.";
const SLOW: &str = "Your shell’s settings ended early or took longer than 30 seconds, so the command didn’t run. Open Terminal to check them, then try again.";
const GONE: &str = "This output is no longer available. Run the command again.";

/// The first of three shells. It keeps our three pipes at 3, 4 and 5, and gives nothing else to the
/// owner's settings, which come next. Until the command begins, somebody writes a dot into the third
/// each second. That fails when we are gone, and then the group ends. It gives up after a minute,
/// and by then the command has begun or never will.
const START: &str = r#"
exec 3<&0 4>&1 5>&2 </dev/null >/dev/null 2>&1
( (
  trap : TERM HUP INT; trap '' PIPE; exec 3<&- 4>&-
  n=0
  while [ $n -lt 60 ]; do
    echo . >&5 || { kill -TERM 0; sleep 2; kill -KILL 0; }
    sleep 1; n=$((n + 1))
  done
) & )
exec "$@"
"#;
/// The second is the owner's own shell, or a plain one. All that it runs is the third.
const LINE_OF: &str = r#"exec /bin/sh -c "$1" sh "$2" "$3""#;
/// The third begins after the owner's settings. So what could cost money goes out here once more,
/// and so does `CDPATH`, by which `cd web` can lead elsewhere. The settings can also have gone to
/// another folder, so it goes back to the one that the question named. It says that it is ready, and
/// waits for the word. If we are gone by then, it ends, and also if it isn't in that folder: we have
/// looked meanwhile whether the one of that name is still the same. A watcher holds the same pipe
/// from there on: when it closes, the watcher ends the group. It is nobody's child, so that no
/// program waits for it, and it has none of the program's output open.
const READY: &str = r#"
unset CDPATH
command cd -P -- "$2" || exit 125
echo ready >&5
read -r go <&3 || exit 125
[ . -ef "$2" ] || exit 125
( ( trap : TERM HUP INT; exec 4>&- 5>&-; read -r gone <&3; kill -TERM 0; sleep 3; kill -KILL 0 ) & )
exec /bin/sh -c "$1" >&4 2>&1 3<&- 4>&- 5>&-
"#;

/// The third shell, with the names of today. They are ours, and nothing of them is from outside.
fn ready() -> String {
    let names: Vec<&str> = paid().collect();
    let mut lines = format!("unset {} FLEET_AGENT\n", names.join(" "));
    let begins = AiProgram::ALL
        .into_iter()
        .flat_map(|program| program.facts().strip_prefixes.iter().copied())
        .chain(["NONLINEAR_"]);
    for begin in begins {
        lines.push_str(&format!(
            "for name in $(/usr/bin/env | /usr/bin/sed -n 's/^\\({begin}[A-Za-z0-9_]*\\)=.*/\\1/p'); do unset \"$name\"; done\n"
        ));
    }
    format!("{lines}export ANTHROPIC_CONFIG_DIR={NO_PROFILES}{READY}")
}

// ---- All of them ----

/// What runs, and what ran last in each folder. In memory only. The app holds this too, and ends
/// all of it when nobody has a window open any more.
#[derive(Default)]
pub struct Runs {
    all: Mutex<Vec<Arc<Run>>>,
    /// What somebody has written in the pane, and then didn't start: it stands there next time.
    written: Mutex<BTreeMap<(String, CodeRunKind), String>>,
    is_over: Arc<AtomicBool>,
    /// How often all of it was ended. Whoever was asked before the last time has said yes to
    /// something else: the last window closed since, or everything was stopped.
    ends: AtomicU64,
}

struct Run {
    id: Uuid,
    issue: String,
    folder: String,
    path: PathBuf,
    kind: CodeRunKind,
    command: String,
    since: Ms,
    stop: AtomicBool,
    now: Mutex<Now>,
}

struct Now {
    state: CodeRunState,
    code: Option<i32>,
    ended: Option<Ms>,
    folder_gone: bool,
    left: Vec<String>,
    /// Nobody could tell in the end who was still there.
    left_unknown: bool,
    screen: Screen,
    /// What the owner was last shown before sending it, by its name.
    shown: Option<CodeRunLast>,
    /// What went out last. If its answer got lost, the same call comes again and finds it here,
    /// whatever was shown since.
    sent: Option<CodeRunLast>,
}

impl Run {
    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn runs(&self) -> bool {
        self.now().state == CodeRunState::Running
    }

    fn view(&self) -> CodeRun {
        let now = self.now();
        CodeRun {
            id: self.id.to_string(),
            issue: self.issue.clone(),
            kind: self.kind,
            command: self.command.clone(),
            since: self.since,
            ended: now.ended,
            state: now.state,
            stopping: now.state == CodeRunState::Running && self.stop.load(Ordering::Acquire),
            code: now.code,
            port_taken: now.screen.port_taken,
            folder_gone: now.folder_gone,
            left: now.left.clone(),
            left_unknown: now.left_unknown,
        }
    }
}

impl Runs {
    fn all(&self) -> MutexGuard<'_, Vec<Arc<Run>>> {
        self.all.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn named(&self, run: Uuid) -> Result<Arc<Run>, Refusal> {
        let all = self.all();
        let found = all.iter().find(|one| one.id == run).cloned();
        found.ok_or_else(|| Refusal::invalid(GONE))
    }

    /// The commands that run now, for the question before the app ends.
    pub fn names(&self) -> Vec<String> {
        let all = self.all();
        let running = all.iter().filter(|run| run.runs());
        running.map(|run| run.command.clone()).collect()
    }

    /// Where something runs, and what: nobody should take that folder away.
    pub(crate) fn places(&self) -> Vec<(PathBuf, String)> {
        let all = self.all();
        let running = all.iter().filter(|run| run.runs());
        running
            .map(|run| (run.path.clone(), format!("Your command {}", run.command)))
            .collect()
    }

    /// Ends all that runs. It doesn't wait for that.
    pub fn stop_all(&self) {
        let all = self.all();
        self.ends.fetch_add(1, Ordering::AcqRel);
        for run in all.iter() {
            run.stop.store(true, Ordering::Release);
        }
    }

    fn written(&self) -> MutexGuard<'_, BTreeMap<(String, CodeRunKind), String>> {
        self.written.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The server ends, and nothing starts any more.
    pub(crate) fn begin_the_end(&self) {
        // Whoever starts something holds this, so nothing gets in between.
        let all = self.all();
        self.is_over.store(true, Ordering::Release);
        for run in all.iter() {
            run.stop.store(true, Ordering::Release);
        }
    }

    /// Waits until nothing runs, but not for ever: what is left then hears the pipe close.
    pub(crate) fn wait_for_the_end(&self) {
        self.left_after(GRACE_AT_THE_END + FORCE_AT_THE_END + LAST_LOOK + LAST_WORDS);
    }

    /// Waits until nothing runs, so long at most. Gives back what still does.
    pub(crate) fn left_after(&self, most: Duration) -> Vec<String> {
        let until = Instant::now() + most;
        loop {
            let left = self.names();
            if left.is_empty() || Instant::now() >= until {
                return left;
            }
            thread::sleep(PAUSE);
        }
    }
}

// ---- What a page may ask ----

fn desk(app: &App) -> Option<&dyn Desk> {
    let window = app.settings.window.as_ref();
    let desk = window.map(|window| window.desk.as_ref());
    desk.filter(|desk| !app.is_only_looked_at() && !app.is_practice() && desk.has_work_pane())
}

fn runs(app: &App) -> Result<&Arc<Runs>, Refusal> {
    let window = app.settings.window.as_ref();
    window
        .map(|window| &window.runs)
        .ok_or_else(|| Refusal::forbidden(NO_PANE))
}

/// A folder in which something may be started, and the repository it belongs to.
fn place(app: &App, id: &str, n: &str) -> Result<(Fenced, String), Refusal> {
    let root = super::folder(app, id, n)?;
    let git = root.path().join(".git").symlink_metadata();
    let repository = repository_at(root.path()).and_then(|at| Some(at.to_str()?.to_owned()));
    match repository {
        Some(repository) if git.is_ok_and(|git| git.is_file()) => Ok((root, repository)),
        _ => Err(Refusal::forbidden(MAIN_COPY)),
    }
}

/// Whether it is still this folder of this repository that the issue has.
fn is_still(app: &App, (id, n): (&str, &str), root: &Fenced, repository: &str) -> bool {
    let now = place(app, id, n);
    now.is_ok_and(|(now, of)| now.path() == root.path() && of == repository) && root.check().is_ok()
}

pub(crate) fn look(app: &App, id: &str, n: &str) -> Result<CodeRuns, Refusal> {
    let mut answer = CodeRuns {
        offered: desk(app).is_some(),
        why_not: None,
        run: CodeRunSlot::default(),
        test: CodeRunSlot::default(),
        elsewhere: Vec::new(),
    };
    if !answer.offered {
        return Ok(answer);
    }
    // Without the lock, because the database is asked too.
    let all = runs(app)?.all().clone();
    for run in &all {
        // Another issue can have the same folder. What it ran is its own.
        if run.folder != n || !app.store.is_one_issue(&run.issue, id)? {
            if run.runs() {
                answer.elsewhere.push(run.view());
            }
            continue;
        }
        let slot = match run.kind {
            CodeRunKind::Run => &mut answer.run,
            CodeRunKind::Test => &mut answer.test,
        };
        slot.last = Some(run.view());
    }
    match place(app, id, n) {
        Ok((root, repository)) => {
            for (kind, slot) in [
                (CodeRunKind::Run, &mut answer.run),
                (CodeRunKind::Test, &mut answer.test),
            ] {
                slot.command = commands::kept(app, &repository, kind)?.map(|kept| kept.command);
                if slot.command.is_none() {
                    slot.found = commands::found(&root, kind);
                }
            }
        }
        Err(why) => answer.why_not = Some(why.message),
    }
    Ok(answer)
}

pub(crate) fn text(app: &App, run: Uuid) -> Result<CodeRunText, Refusal> {
    let run = runs(app)?.named(run)?;
    let now = run.now();
    Ok(CodeRunText {
        words: now.screen.text(LINES),
        cut: now.screen.cut,
        live: now.state == CodeRunState::Running,
    })
}

pub(crate) fn stop(app: &App, run: Uuid) -> Result<(), Refusal> {
    runs(app)?.named(run)?.stop.store(true, Ordering::Release);
    app.live.name(Part::Running);
    Ok(())
}

/// What would go to the issue. It is kept until it is sent, because the program may go on.
pub(crate) fn last(app: &App, run: Uuid) -> Result<CodeRunLast, Refusal> {
    let run = runs(app)?.named(run)?;
    let what = match run.kind {
        CodeRunKind::Run => "run",
        CodeRunKind::Test => "test",
    };
    let at = jiff::Timestamp::from_millisecond(app.store.now()).ok();
    let at = at.map(|at| at.strftime("-%Y-%m-%dT%H-%M-%SZ").to_string());
    let mut now = run.now();
    let words = format!("$ {}\n{}", run.command, now.screen.text(LAST));
    let shown = CodeRunLast {
        shown: Uuid::new_v4(),
        words,
        file: format!("{what}-output{}.txt", at.unwrap_or_default()),
    };
    now.shown = Some(shown.clone());
    Ok(shown)
}

/// Only what was shown, whatever the program has printed since. The call has no field for a text
/// of the program, so a page can't say that it printed something.
pub(crate) fn send(
    app: &App,
    ctx: &Ctx,
    id: &str,
    run: Uuid,
    shown: Uuid,
    say: &str,
) -> Result<i64, Refusal> {
    let run = runs(app)?.named(run)?;
    if !app.store.is_one_issue(&run.issue, id)? {
        return Err(Refusal::invalid(format!(
            "This output is from {}. Open that issue to send it.",
            run.issue
        )));
    }
    let seen = {
        let mut now = run.now();
        let both = [now.shown.clone(), now.sent.clone()];
        let seen = (both.into_iter().flatten()).find(|seen| seen.shown == shown);
        if seen.is_some() {
            now.sent.clone_from(&seen);
        }
        seen
    };
    let CodeRunLast { words, file, .. } = seen.ok_or_else(|| {
        Refusal::invalid(
            "A newer preview replaced this one. Choose Cancel, then reopen the preview and check the output before sending.",
        )
    })?;
    let say = format!(
        "{}\n\nThe attached file {file} contains the command and the end of its output.",
        say.trim()
    );
    Ok(app.store.attach_printed(ctx, id, &file, &words, &say)?)
}

// ---- The pane ----

/// Shows the pane, and starts what the owner says yes to there. `write` begins with the field.
/// It waits for a person, so it needs a thread of its own.
pub(crate) fn pane(
    app: &Arc<App>,
    id: &str,
    n: &str,
    kind: CodeRunKind,
    write: bool,
) -> Result<(), Refusal> {
    let desk = desk(app).ok_or_else(|| Refusal::forbidden(NO_PANE))?;
    let runs = runs(app)?;
    let ends = runs.ends.load(Ordering::Acquire);
    if app.store.work_stopped() {
        return Err(Refusal::invalid(STOPPED));
    }
    let (root, repository) = place(app, id, n)?;
    let is_busy = |kind| {
        let all = runs.all();
        let mut all = all.iter();
        all.any(|run| run.folder == n && run.kind == kind && run.runs())
    };
    if is_busy(kind) {
        return Err(Refusal::invalid(
            "This command is still running. Stop it first.",
        ));
    }
    let old = commands::kept(app, &repository, kind)?;
    let mut command = old.as_ref().map(|old| old.command.clone());
    let about = format!(
        "\n\nFolder\n{}\n\nIssue\n{}",
        visible(&root.path().to_string_lossy()),
        visible(id)
    );
    let mut writes = write || command.is_none();
    loop {
        if writes {
            let key = (repository.clone(), kind);
            let stands = runs.written().get(&key).cloned().or(command);
            let Some(new) = write_it(desk, &root, kind, old.as_ref(), stands.as_deref(), &about)?
            else {
                return Ok(());
            };
            runs.written().insert(key, new.clone());
            command = Some(new);
        }
        let Some(asked) = &command else { return Ok(()) };
        let trail = leads::follow(&root, asked);
        let known = old.as_ref().filter(|old| old.command == *asked);
        let (title, why) = match known {
            Some(old) if old.behind == trail.files => (title(kind), String::new()),
            Some(old) => (
                "This command may run differently",
                format!(
                    "\n\nChanges since you last approved this command{}",
                    commands::difference(&old.behind, &trail)
                ),
            ),
            None => (
                "Save and run this command?",
                match &*commands::whole(&trail) {
                    "" => String::new(),
                    whole => format!("\n\nRelated project files{whole}"),
                },
            ),
        };
        let pane = WorkPane {
            title,
            text: format!(
                "{}{}{why}{about}\n\nThis program can do anything you can on this Mac. Nonlinear stops it when you close its last window or quit.",
                shown(asked),
                trail.cant_tell()
            ),
            choices: vec![
                match kind {
                    CodeRunKind::Run => WorkChoice::RunIt,
                    CodeRunKind::Test => WorkChoice::RunTests,
                },
                WorkChoice::ChangeCommand,
            ],
        };
        match pane.show(desk)?.map(|answer| answer.choice) {
            None => return Ok(()),
            Some(WorkChoice::ChangeCommand) => {
                writes = true;
                continue;
            }
            Some(_) => {}
        }
        // The question can have been open for hours.
        let same = is_still(app, (id, n), &root, &repository)
            && leads::follow(&root, asked) == trail
            && commands::kept(app, &repository, kind)? == old;
        if app.store.work_stopped() {
            return Err(Refusal::invalid(STOPPED));
        }
        if !same
            || is_busy(kind)
            || app.asked.is_over()
            || runs.ends.load(Ordering::Acquire) != ends
        {
            return Err(Refusal::invalid(CHANGED));
        }
        let before = match &old {
            Some(old) if old.command != *asked => Some(old.command.clone()),
            Some(old) => old.before.clone(),
            None => None,
        };
        let next = Kept {
            command: asked.clone(),
            behind: trail.files.clone(),
            before,
        };
        if old.as_ref() != Some(&next) {
            commands::keep(app, &repository, kind, next)?;
        }
        runs.written().remove(&(repository.clone(), kind));
        let place = (&root, &*repository);
        return start(app, runs, place, (id, n, kind), (asked, &trail), ends);
    }
}

fn title(kind: CodeRunKind) -> &'static str {
    match kind {
        CodeRunKind::Run => "Run this command?",
        CodeRunKind::Test => "Run the tests?",
    }
}

/// The field for the command. What the project offers stands in it, and nothing runs yet: the
/// whole command is shown once more.
fn write_it(
    desk: &dyn Desk,
    root: &Fenced,
    kind: CodeRunKind,
    old: Option<&Kept>,
    now: Option<&str>,
    about: &str,
) -> Result<Option<String>, Refusal> {
    let found = commands::found(root, kind);
    let mut stands = match now {
        Some(now) => now.to_owned(),
        None => found
            .first()
            .map(|one| one.command.clone())
            .unwrap_or_default(),
    };
    let mut offers = String::new();
    if !found.is_empty() {
        offers.push_str("\n\nSuggested commands");
        for one in &found {
            offers.push_str(&format!(
                "\n{}  ({})",
                visible(&one.command),
                visible(&one.from)
            ));
        }
    }
    if let Some(old) = old.filter(|old| old.command != stands) {
        offers.push_str(&format!("\n\nSaved command\n{}", visible(&old.command)));
    }
    if let Some(before) = old.and_then(|old| old.before.as_deref()) {
        offers.push_str(&format!("\n\nPrevious command\n{}", visible(before)));
    }
    let what = match kind {
        CodeRunKind::Run => "Enter the command to start your app.",
        CodeRunKind::Test => "Enter the command to run your tests.",
    };
    let mut problem = String::new();
    loop {
        let pane = WorkPane {
            title: match kind {
                CodeRunKind::Run => "App command",
                CodeRunKind::Test => "Test command",
            },
            text: format!(
                "{problem}{what} All work folders in this repository share this command. You’ll review it before each run.{offers}{about}"
            ),
            choices: vec![WorkChoice::Written],
        };
        let answer = desk
            .write_command(&pane, &stands)
            .map_err(Refusal::invalid)?;
        let Some(answer) = answer.filter(|answer| answer.choice == WorkChoice::Written) else {
            return Ok(None);
        };
        match commands::checked(&answer.reason) {
            Ok(command) => return Ok(Some(command)),
            Err(why) => {
                problem = format!("{why}\n\n");
                stands = answer.reason;
            }
        }
    }
}

// ---- One that runs ----

fn start(
    app: &App,
    runs: &Arc<Runs>,
    (root, repository): (&Fenced, &str),
    (issue, folder, kind): (&str, &str, CodeRunKind),
    (line, trail): (&str, &Trail),
    ends: u64,
) -> Result<(), Refusal> {
    let refused = |error: io::Error| {
        app.settings
            .log
            .line(format!("couldn't start a command of Run or Test: {error}"));
        Refusal::invalid("The command couldn’t start. Check the work folder and try again.")
    };
    // By its number too: the folder can go, and another one can take its name.
    let info = root.path().symlink_metadata().map_err(refused)?;
    let mut command = Command::new("/bin/sh");
    command.args(["-c", START, "sh"]);
    let places = app.settings.places.as_ref();
    let (shell, how) = match places.and_then(crate::programs::Places::login_shell) {
        // Only zsh can read the settings for a Terminal without having one.
        Some(shell) if shell.ends_with("zsh") => (shell, "-lic"),
        Some(shell) => (shell, "-lc"),
        None => (PathBuf::from("/bin/sh"), "-c"),
    };
    let third = ready();
    command.arg(shell).args([how, LINE_OF, "sh", &third, line]);
    command
        .arg(root.path())
        .current_dir(root.path())
        .env("TERM", "dumb")
        .env_remove("CDPATH");
    take_out_paid(&mut command, &[]);
    let mut all = runs.all();
    // Whoever ends everything takes this lock too: it sees this one, or this one sees that.
    let may = || {
        if app.store.work_stopped() {
            Err(Refusal::invalid(STOPPED))
        } else if runs.is_over.load(Ordering::Acquire) || runs.ends.load(Ordering::Acquire) != ends
        {
            Err(Refusal::invalid(CHANGED))
        } else {
            Ok(())
        }
    };
    may()?;
    // `Asked` takes out Nonlinear's own variables, and ends the group if anything here fails.
    let mut program = Asked::start(command, Stdio::piped(), Stdio::piped())
        .map_err(|_| refused(io::ErrorKind::NotFound.into()))?;
    let (Some(pipe), Some(out), Some(signs)) = (
        program.program.stdin.take(),
        program.program.stdout.take(),
        program.program.stderr.take(),
    ) else {
        return Err(refused(io::ErrorKind::BrokenPipe.into()));
    };
    let run = Arc::new(Run {
        id: Uuid::new_v4(),
        issue: issue.into(),
        folder: folder.into(),
        path: root.path().to_owned(),
        kind,
        command: line.into(),
        since: app.store.now(),
        stop: AtomicBool::new(false),
        now: Mutex::new(Now {
            state: CodeRunState::Running,
            code: None,
            ended: None,
            folder_gone: false,
            left: Vec::new(),
            left_unknown: false,
            screen: Screen::default(),
            shown: None,
            sent: None,
        }),
    });
    let at_work = AtWork {
        run: Arc::clone(&run),
        program,
        pipe,
        folder: (root.path().to_owned(), info.dev(), info.ino()),
        data: app.store.dir().to_owned(),
        family: Vec::new(),
        began: Instant::now(),
        live: Arc::clone(&app.live),
        is_over: Arc::clone(&runs.is_over),
    };
    let (say, said) = mpsc::channel();
    let (answer, answers) = mpsc::channel();
    let name = thread::Builder::new().name("run".into());
    name.spawn(move || at_work.go(out, signs, &say, &answers))
        .map_err(refused)?;
    all.push(Arc::clone(&run));
    drop(all);
    begins_or_ends(&app.live);
    // The owner's settings run now, which can take seconds. Only then does the command read its
    // files. So they are compared once more here, right before its word.
    let begins = said.recv().unwrap_or(Begins::Never);
    let same = match begins {
        Begins::Ready => {
            is_still(app, (issue, folder), root, repository)
                && leads::follow(root, line) == *trail
                && same_folder(&info, root)
        }
        Begins::Stopped | Begins::Never => false,
    };
    let mut all = runs.all();
    let mut may = match begins {
        // Somebody has stopped it meanwhile, and sees that. It waits for no word.
        Begins::Stopped => Ok(()),
        // The third shell didn't get into its folder.
        Begins::Never if root.check().is_err() => Err(Refusal::invalid(CHANGED)),
        Begins::Never => Err(Refusal::invalid(SLOW)),
        Begins::Ready if same => may(),
        Begins::Ready => Err(Refusal::invalid(CHANGED)),
    };
    if matches!(begins, Begins::Ready) && may.is_ok() && answer.send(()).is_err() {
        may = Err(Refusal::invalid(CHANGED));
    }
    if may.is_ok() {
        // The last one of this issue in this folder makes room. Its output can be sent until then.
        all.retain(|one| {
            one.id == run.id || one.folder != folder || one.kind != kind || one.issue != issue
        });
    } else {
        // Its thread ends it. It never was the command.
        run.stop.store(true, Ordering::Release);
        all.retain(|one| one.id != run.id);
    }
    drop(all);
    app.live.name(Part::Running);
    may
}

/// The Worktrees page hears this by the crew: a folder in which something runs can't go. What
/// runs changes with each step of an agent, and that page asks Git about every folder.
fn begins_or_ends(live: &Live) {
    live.name(Part::Running);
    live.name(Part::Crew);
}

fn same_folder(then: &fs::Metadata, root: &Fenced) -> bool {
    let now = root.path().symlink_metadata();
    now.is_ok_and(|now| (now.dev(), now.ino()) == (then.dev(), then.ino()))
}

#[derive(Clone, Copy)]
enum Begins {
    Ready,
    Stopped,
    /// The settings of the shell didn't come to an end.
    Never,
}

struct AtWork {
    run: Arc<Run>,
    program: Asked,
    /// Nothing but one word goes in. That it is open says that we are there.
    pipe: std::process::ChildStdin,
    folder: (PathBuf, u64, u64),
    /// The data folder, for the note.
    data: PathBuf,
    /// The program, and what it has started, as far as it was seen.
    family: Vec<Process>,
    began: Instant,
    live: Arc<Live>,
    is_over: Arc<AtomicBool>,
}

impl AtWork {
    fn go(
        mut self,
        mut out: impl Read + Send + 'static,
        mut signs: impl Read + Send + 'static,
        say: &mpsc::Sender<Begins>,
        answers: &mpsc::Receiver<()>,
    ) {
        let (closes, heard) = mpsc::channel::<()>();
        let run = Arc::clone(&self.run);
        let reads = thread::Builder::new().name("run output".into());
        let reading = reads.spawn(move || {
            let mut piece = [0; 16 * 1024];
            loop {
                match out.read(&mut piece) {
                    Ok(0) => break,
                    Ok(count) => run.now().screen.take(&piece[..count]),
                    Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                    Err(_) => break,
                }
            }
            drop(closes);
        });
        // The dots of the first shell, and a word when the settings of the owner's are through.
        let (is_ready, ready) = mpsc::channel::<()>();
        let listens = thread::Builder::new().name("run signs".into());
        let listening = listens.spawn(move || {
            let mut piece = [0; 256];
            while let Ok(count @ 1..) = signs.read(&mut piece) {
                if piece[..count].contains(&b'r') {
                    let _ = is_ready.send(());
                }
            }
        });
        // The note comes first. Without a reader nothing would ever be seen, so nothing begins.
        self.look();
        let can = reading.is_ok() && listening.is_ok();
        let begins = if can {
            self.settings(&ready)
        } else {
            Begins::Never
        };
        let _ = say.send(begins);
        // Whoever holds the lock says yes, or is gone.
        let begun = matches!(begins, Begins::Ready)
            && answers.recv().is_ok()
            && !self.run.stop.load(Ordering::Acquire)
            && self.pipe.write_all(b"go\n").is_ok();
        let mut looked = Instant::now();
        let mut folder_gone = false;
        while begun && !self.program.has_ended() && !self.run.stop.load(Ordering::Acquire) {
            thread::sleep(PAUSE);
            let age = self.began.elapsed();
            let every = LOOKS.iter().find(|(until, _)| age < *until);
            if every.is_some_and(|(_, every)| looked.elapsed() >= *every) {
                self.look();
                looked = Instant::now();
                let (path, device, number) = &self.folder;
                let same = path.symlink_metadata();
                if !same.is_ok_and(|now| (now.dev(), now.ino()) == (*device, *number)) {
                    folder_gone = true;
                    break;
                }
            }
        }
        let by_itself = begun && self.program.has_ended();
        let (code, left) = self.end();
        // Everything that had its output open is gone. If not, nobody waits for it.
        let _ = heard.recv_timeout(LAST_WORDS);
        let mut now = self.run.now();
        now.screen.finish();
        now.folder_gone = folder_gone;
        now.left_unknown = left.is_none();
        now.left = left.unwrap_or_default();
        now.code = code.filter(|_| by_itself);
        now.state = match (by_itself, code) {
            (true, Some(0)) => CodeRunState::Passed,
            (true, _) => CodeRunState::Failed,
            (false, _) if folder_gone => CodeRunState::Failed,
            (false, _) => CodeRunState::Stopped,
        };
        let long = Ms::try_from(self.began.elapsed().as_millis()).unwrap_or_default();
        now.ended = Some(self.run.since + long);
        drop(now);
        begins_or_ends(&self.live);
    }

    /// Waits until the owner's shell is through with its settings.
    fn settings(&mut self, ready: &mpsc::Receiver<()>) -> Begins {
        let mut looked = Instant::now();
        loop {
            if self.run.stop.load(Ordering::Acquire) {
                return Begins::Stopped;
            }
            if ready.recv_timeout(PAUSE).is_ok() {
                return Begins::Ready;
            }
            if self.program.has_ended() || self.began.elapsed() > SETTINGS {
                return Begins::Never;
            }
            if looked.elapsed() > LOOKS[0].1 {
                self.look();
                looked = Instant::now();
            }
        }
    }

    /// Sees who is there, and writes it down if that is new.
    fn look(&mut self) {
        if let Some(tree) = in_time(Process::tree).flatten() {
            self.family = self.seen(&tree);
        }
    }

    fn seen(&self, tree: &[ChildProcess]) -> Vec<Process> {
        let family = of(&family_in(tree, self.program.program.id(), &self.family));
        if family != self.family {
            // Without the note a hard stop leaves the watcher alone to end the group.
            let _ = write_note(&self.data, self.run.id, &family);
        }
        family
    }

    /// Ends the group and everybody who left it, and says what is left, if anybody can tell.
    fn end(&mut self) -> (Option<i32>, Option<Vec<String>>) {
        let group = Pid::from_child(&self.program.program);
        let is_over = Arc::clone(&self.is_over);
        let (family, left) = end_all(
            self.family.clone(),
            |signal| {
                // The program isn't asked for its end yet, so the group keeps its number.
                let _ = kill_process_group(group, signal);
            },
            |tree, known| {
                let found = family_in(tree, self.program.program.id(), known);
                let now = of(&found);
                if now != known {
                    let _ = write_note(&self.data, self.run.id, &now);
                }
                found
            },
            || self.program.has_ended(),
            move || match is_over.load(Ordering::Acquire) {
                true => (GRACE_AT_THE_END, FORCE_AT_THE_END),
                false => (GRACE, FORCE),
            },
        );
        self.family = family;
        let code = self.program.code();
        if left.as_ref().is_some_and(Vec::is_empty) {
            take_note(&self.data, self.run.id);
        }
        (code, left)
    }
}

/// Ends these and whoever they start meanwhile, first kindly and then by force, and looks again
/// until nobody new appears. It ends after the two times of `most`. Gives back who was there last,
/// and what is left by its name and number. That is nothing if the system doesn't say who is there:
/// somebody can be, so the note has to stay.
fn end_all(
    mut family: Vec<Process>,
    group: impl Fn(Signal),
    find: impl Fn(&[ChildProcess], &[Process]) -> Vec<ChildProcess>,
    has_ended: impl Fn() -> bool,
    most: impl Fn() -> (Duration, Duration),
) -> (Vec<Process>, Option<Vec<String>>) {
    let since = Instant::now();
    let mut told: Vec<Process> = Vec::new();
    group(Signal::TERM);
    let mut quiet = 0;
    let mut unanswered = 0;
    loop {
        let (kindly, force) = most();
        let by_force = since.elapsed() >= kindly;
        let rest = (kindly + force).saturating_sub(since.elapsed());
        if rest.is_zero() {
            break;
        }
        if by_force {
            group(Signal::KILL);
        }
        let Some(tree) = within(rest, Process::tree).flatten() else {
            // Nobody says who is there. Then the group is all that can be ended.
            unanswered += 1;
            if unanswered >= ASKS && (has_ended() || by_force) {
                break;
            }
            thread::sleep(PAUSE * 3);
            continue;
        };
        let found = find(&tree, &family);
        family = of(&found);
        unanswered = 0;
        for one in &family {
            if by_force {
                tell(one, Signal::KILL);
            } else if !told.contains(one) {
                tell(one, Signal::TERM);
                told.push(one.clone());
            }
        }
        // One that was just ended can have started another one right before.
        quiet = if family.is_empty() && has_ended() {
            quiet + 1
        } else {
            0
        };
        if quiet == 2 {
            break;
        }
        thread::sleep(PAUSE);
    }
    // Also the watcher, and whoever is in the group without having been seen.
    group(Signal::KILL);
    if quiet == 2 {
        return (family, Some(Vec::new()));
    }
    // The last of them got their signal after the last look.
    thread::sleep(PAUSE);
    let Some(tree) = within(LAST_LOOK, Process::tree).flatten() else {
        return (family, None);
    };
    let found = find(&tree, &family);
    let left = found
        .iter()
        .map(|one| format!("{} ({})", one.name, one.process.pid))
        .collect();
    (of(&found), Some(left))
}

fn of(all: &[ChildProcess]) -> Vec<Process> {
    all.iter().map(|one| one.process.clone()).collect()
}

/// The program by its number, those who were known and still are there, and whoever any of them
/// has started. Nonlinear itself is never among them.
fn family_in(tree: &[ChildProcess], program: u32, known: &[Process]) -> Vec<ChildProcess> {
    let ours = std::process::id();
    let mut family: Vec<&ChildProcess> = tree
        .iter()
        // The Mac’s own process has the number 0, and everything comes from number 1.
        .filter(|one| one.process.pid > 1)
        .filter(|one| one.process.pid == program || known.contains(&one.process))
        .collect();
    let mut nth = 0;
    while let Some(parent) = family.get(nth).map(|one| one.process.pid) {
        for child in tree {
            let pid = child.process.pid;
            if child.parent == parent
                && pid > 1
                && pid != ours
                && !family.iter().any(|one| one.process.pid == pid)
            {
                family.push(child);
            }
        }
        nth += 1;
    }
    family.into_iter().cloned().collect()
}

/// By its number, right after it was seen with the time at which it began.
fn tell(one: &Process, signal: Signal) {
    let pid = i32::try_from(one.pid).ok().filter(|pid| *pid > 1);
    if let Some(pid) = pid.and_then(Pid::from_raw) {
        let _ = kill_process(pid, signal);
    }
}

// ---- The notes for the next start ----

/// Our folder for the notes, held open. Never through a link: whoever puts one there doesn't get
/// anything of another folder read or taken away.
fn notes(data: &Path) -> io::Result<OwnedFd> {
    let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    Ok(rustix::fs::open(data.join(RUNS), flags, Mode::empty())?)
}

fn write_note(data: &Path, run: Uuid, family: &[Process]) -> io::Result<()> {
    let dir = data.join(RUNS);
    match fs::DirBuilder::new().mode(0o700).create(&dir) {
        Err(error) if error.kind() != io::ErrorKind::AlreadyExists => return Err(error),
        _ => drop(notes(data)?),
    }
    let bytes = serde_json::to_vec(family)?;
    crate::lately::write_local(&dir, &run.to_string(), ".unfinished-", &bytes)
}

fn take_note(data: &Path, run: Uuid) {
    if let Ok(dir) = notes(data) {
        let _ = unlinkat(&dir, run.to_string(), AtFlags::empty());
    }
}

/// A note of ours by its name and by what is in it. Anything else isn't touched.
fn read_note(dir: &OwnedFd, run: Uuid) -> Option<Vec<Process>> {
    let name = run.to_string();
    let info = statat(dir, &name, AtFlags::SYMLINK_NOFOLLOW).ok()?;
    if info.st_nlink != 1 || info.st_size > 1024 * 1024 {
        return None;
    }
    let flags = OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC;
    let file = fs::File::from(openat(dir, &name, flags, Mode::empty()).ok()?);
    if !file.metadata().ok()?.is_file() {
        return None;
    }
    serde_json::from_reader(io::BufReader::new(file)).ok()
}

/// Ends what outlived the last run of Nonlinear on this data folder, and only that. Usually there
/// is nothing, and this takes no time.
pub(crate) fn end_leftovers(data: &Path, log: &Log) {
    let Ok(dir) = notes(data) else { return };
    let names = rustix::fs::Dir::read_from(&dir).into_iter().flatten();
    let runs: Vec<Uuid> = names
        .filter_map(|entry| {
            let entry = entry.ok()?;
            let name = entry.file_name().to_str().ok()?;
            // As we write it, or the name leads to another file.
            Uuid::parse_str(name)
                .ok()
                .filter(|run| run.to_string() == name)
        })
        .collect();
    if runs.is_empty() {
        return;
    }
    let log = log.clone();
    // Nobody waits for it.
    let name = thread::Builder::new().name("last runs".into());
    let _ = name.spawn(move || {
        for run in runs {
            let Some(known) = read_note(&dir, run) else {
                log.line(STILL);
                continue;
            };
            if in_time(Process::tree).flatten().is_none() {
                log.line(STILL);
                continue;
            }
            let (_, left) = end_all(
                known,
                |_| (),
                |tree, known| family_in(tree, 0, known),
                || true,
                || (GRACE, FORCE),
            );
            match left {
                Some(left) if left.is_empty() => {
                    let _ = unlinkat(&dir, run.to_string(), AtFlags::empty());
                }
                Some(left) => log.line(format!("{STILL} Still there: {}.", left.join(", "))),
                None => log.line(STILL),
            }
        }
    });
}

const STILL: &str = "An app or test command from an earlier session may still be running. If it’s causing problems, stop it in Activity Monitor.";

// ---- What it prints ----

/// What a program prints, as plain lines. There is no place to go to on it, so a program can't
/// write over anything but its own last line, and nothing that it asks of a terminal is done: no
/// title, no clipboard, no link, no colors. Characters that nobody sees are left out.
#[derive(Default)]
struct Screen {
    lines: VecDeque<String>,
    bytes: usize,
    cut: bool,
    line: String,
    line_cut: bool,
    /// The next character begins this line anew, as a bar that fills up does it.
    anew: bool,
    asks: Asks,
    /// The beginning of a character that hasn't come whole.
    rest: Vec<u8>,
    port_taken: bool,
}

/// Where in a request to the terminal it is.
#[derive(Default, Clone, Copy)]
enum Asks {
    #[default]
    Nothing,
    Begun,
    /// One more character ends it.
    Short,
    /// Until a letter.
    Long,
    /// Words, such as a title, until they are ended.
    Words(usize),
    WordsEnd(usize),
}

/// The last lines of what a program printed somewhere else, such as in a log of GitHub's.
pub(crate) fn plain(said: &str, most: usize) -> String {
    let mut screen = Screen::default();
    screen.take(said.as_bytes());
    screen.text(most)
}

impl Screen {
    fn take(&mut self, bytes: &[u8]) {
        self.rest.extend_from_slice(bytes);
        let all = std::mem::take(&mut self.rest);
        let mut left = &all[..];
        loop {
            match str::from_utf8(left) {
                Ok(text) => {
                    text.chars().for_each(|c| self.character(c));
                    return;
                }
                Err(error) => {
                    let (good, bad) = left.split_at(error.valid_up_to());
                    String::from_utf8_lossy(good)
                        .chars()
                        .for_each(|c| self.character(c));
                    let Some(length) = error.error_len() else {
                        self.rest = bad.to_vec();
                        return;
                    };
                    self.character(char::REPLACEMENT_CHARACTER);
                    left = &bad[length..];
                }
            }
        }
    }

    fn character(&mut self, c: char) {
        self.asks = match (self.asks, c) {
            (Asks::Words(_), '\u{7}' | '\u{9c}') | (Asks::WordsEnd(_), '\\') => Asks::Nothing,
            (Asks::Words(so_far), '\u{1b}') => Asks::WordsEnd(so_far),
            // No request goes over the end of a line. Whoever leaves one open hides nothing.
            (Asks::Words(_) | Asks::WordsEnd(_), '\n') => return self.shown('\n'),
            (Asks::Words(so_far) | Asks::WordsEnd(so_far), _) if so_far < HIDDEN => {
                Asks::Words(so_far + 1)
            }
            (Asks::Words(_) | Asks::WordsEnd(_), _) => return self.shown(c),
            (_, '\u{1b}') => Asks::Begun,
            (Asks::Begun, '[') | (_, '\u{9b}') => Asks::Long,
            (Asks::Begun, ']' | 'P' | 'X' | '^' | '_') => Asks::Words(0),
            (_, '\u{90}' | '\u{98}' | '\u{9d}' | '\u{9e}' | '\u{9f}') => Asks::Words(0),
            (Asks::Begun | Asks::Short, ' '..='/') => Asks::Short,
            (Asks::Begun | Asks::Short, '0'..='~') => Asks::Nothing,
            (Asks::Long, ' '..='?') => Asks::Long,
            (Asks::Long, '@'..='~') => Asks::Nothing,
            _ => return self.shown(c),
        };
    }

    fn shown(&mut self, c: char) {
        self.asks = Asks::Nothing;
        match c {
            '\n' => self.ends_line(),
            '\r' => self.anew = true,
            '\u{8}' => {
                self.line.pop();
            }
            c if (c.is_control() && c != '\t') || is_invisible(c) => {}
            c => {
                if std::mem::take(&mut self.anew) {
                    self.line.clear();
                    self.line_cut = false;
                }
                if self.line.len() < LINE {
                    self.line.push(c);
                } else {
                    self.line_cut = true;
                }
            }
        }
    }

    fn ends_line(&mut self) {
        self.anew = false;
        let mut line = std::mem::take(&mut self.line);
        let low = line.to_ascii_lowercase();
        self.port_taken |= ["eaddrinuse", "address already in use"]
            .iter()
            .any(|said| low.contains(said))
            || (low.contains("port ") && low.contains("already in use"));
        if std::mem::take(&mut self.line_cut) {
            line.push_str(LINE_CUT);
        }
        self.bytes += line.len() + 1;
        self.lines.push_back(line);
        while self.lines.len() > LINES || self.bytes > BYTES {
            let first = self.lines.pop_front().unwrap_or_default();
            self.bytes -= first.len() + 1;
            self.cut = true;
        }
    }

    /// Nothing more comes.
    fn finish(&mut self) {
        if !self.line.is_empty() {
            self.ends_line();
        }
    }

    /// The last lines, so many at most.
    fn text(&self, most: usize) -> String {
        let end = if self.line_cut { LINE_CUT } else { "" };
        let open = (!self.line.is_empty()).then(|| format!("{}{end}", self.line));
        let all = self.lines.iter().chain(&open);
        let many = self.lines.len() + usize::from(open.is_some());
        let lines = all.skip(many.saturating_sub(most)).map(String::as_str);
        lines.collect::<Vec<_>>().join("\n")
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn started(words: &[&str], change: impl FnOnce(&mut Command)) -> std::mem::ManuallyDrop<Asked> {
        let mut command = Command::new("/bin/sh");
        command.args(["-c", START, "sh"]).args(words);
        change(&mut command);
        let started = Asked::start(command, Stdio::piped(), Stdio::piped()).unwrap();
        // Nothing of ours ends it, not even by letting go.
        std::mem::ManuallyDrop::new(started)
    }

    fn is_ready(program: &mut Asked) {
        let signs = program.program.stderr.as_mut().unwrap();
        let mut one = [0];
        while one != *b"r" {
            signs.read_exact(&mut one).unwrap();
        }
    }

    /// As after a hard stop: the pipes close, and nobody is there who could end anything.
    #[test]
    fn a_program_ends_when_nonlinear_is_gone() {
        let line = "trap '' TERM; (trap '' TERM; sleep 60) & echo $!; sleep 60";
        let mut program = started(
            &["/bin/sh", "-c", LINE_OF, "sh", &ready(), line, "/"],
            |_| (),
        );
        is_ready(&mut program);
        let mut pipe = program.program.stdin.take().unwrap();
        pipe.write_all(b"go\n").unwrap();
        let mut said = io::BufReader::new(program.program.stdout.take().unwrap());
        let mut child = String::new();
        io::BufRead::read_line(&mut said, &mut child).unwrap();
        let child = Pid::from_raw(child.trim().parse().unwrap()).unwrap();
        assert!(rustix::process::test_kill_process(child).is_ok());
        drop(pipe);
        let since = Instant::now();
        // The output ends when nobody has it open any more.
        io::copy(&mut said, &mut io::sink()).unwrap();
        assert!(since.elapsed() < Duration::from_secs(20));
        assert!(program.program.wait().unwrap().code().is_none());
        // Whoever is dead keeps its number until the system has asked for its end.
        while rustix::process::test_kill_process(child).is_ok() {
            assert!(since.elapsed() < Duration::from_secs(20));
            thread::sleep(PAUSE);
        }
        // The same while the settings of the owner's shell hang.
        let mut program = started(&["/bin/sleep", "60"], |_| ());
        drop(program.program.stdin.take());
        drop(program.program.stderr.take());
        let since = Instant::now();
        assert!(program.program.wait().unwrap().code().is_none());
        assert!(since.elapsed() < Duration::from_secs(20));
    }

    /// The settings of a shell can bring back what was taken out of its surroundings.
    #[test]
    fn what_costs_money_goes_out_after_the_owners_settings() {
        let name = paid().find(|name| *name != "ANTHROPIC_CONFIG_DIR").unwrap();
        let begin = AiProgram::ALL
            .into_iter()
            .find_map(|program| program.facts().strip_prefixes.first())
            .unwrap();
        let other = format!("{begin}OURS");
        let settings = format!(
            "export {name}=1 {other}=1 NONLINEAR_HOME=1 CDPATH=/tmp ANTHROPIC_CONFIG_DIR=/a KEPT=1; echo NOISE; {LINE_OF}"
        );
        let words = [
            "/bin/sh",
            "-c",
            &settings,
            "sh",
            &ready(),
            "/usr/bin/env; exit 7",
            "/",
        ];
        let mut program = started(&words, |_| ());
        is_ready(&mut program);
        // `wait` would close it, and that is how the watcher hears that we are gone.
        let mut pipe = program.program.stdin.take().unwrap();
        pipe.write_all(b"go\n").unwrap();
        assert_eq!(program.program.wait().unwrap().code(), Some(7));
        let mut piece = vec![0; 64 * 1024];
        let out = program.program.stdout.as_mut().unwrap();
        let count = out.read(&mut piece).unwrap();
        let said = String::from_utf8_lossy(&piece[..count]).into_owned();
        drop(std::mem::ManuallyDrop::into_inner(program));
        let has = |name: &str| {
            said.lines()
                .any(|line| line.starts_with(&format!("{name}=")))
        };
        assert!(has("KEPT") && !said.contains("NOISE"), "{said}");
        for gone in [name, &other, "NONLINEAR_HOME", "CDPATH"] {
            assert!(!has(gone), "{gone}");
        }
        assert!(said.contains(&format!("ANTHROPIC_CONFIG_DIR={NO_PROFILES}\n")));
    }

    /// The question names a folder, and the settings of a shell can go to another one.
    #[test]
    fn a_command_runs_in_its_folder_wherever_the_settings_went() {
        let own = tempfile::tempdir().unwrap();
        let own = own.path().canonicalize().unwrap();
        let (folder, aside) = (own.join("work"), own.join("aside"));
        fs::create_dir(&folder).unwrap();
        let settings = format!("cd /; {LINE_OF}");
        let place = folder.to_str().unwrap();
        for is_swapped in [false, true] {
            let third = ready();
            let line = "pwd -P; touch made";
            let words = ["/bin/sh", "-c", &settings, "sh", &third, line, place];
            let mut program = started(&words, |command| {
                command.current_dir(&folder);
            });
            is_ready(&mut program);
            if is_swapped {
                fs::rename(&folder, &aside).unwrap();
                fs::create_dir(&folder).unwrap();
            }
            let mut pipe = program.program.stdin.take().unwrap();
            pipe.write_all(b"go\n").unwrap();
            let code = program.program.wait().unwrap().code();
            let mut said = String::new();
            let mut out = program.program.stdout.take().unwrap();
            out.read_to_string(&mut said).unwrap();
            drop(std::mem::ManuallyDrop::into_inner(program));
            if is_swapped {
                assert_eq!((code, &*said), (Some(125), ""));
                assert!(!folder.join("made").exists() && !aside.join("made").exists());
            } else {
                assert_eq!((code, said.trim_end()), (Some(0), place));
                fs::remove_file(folder.join("made")).unwrap();
            }
        }
    }

    /// Whatever comes, in whatever pieces, is lines without a character that does something.
    #[test]
    fn a_program_draws_nothing_but_lines() {
        let said = "\u{1b}[2J\u{1b}[10;10Hone \u{1b}[31mred\u{1b}[0m\r\n\
            \u{1b}]52;c;c2VjcmV0\u{7}two\u{1b}]8;;https://elsewhere.example\u{1b}\\link\u{1b}]8;;\u{1b}\\\n\
            10%\r50%\r100%\n\u{1b}]0;a title that never ends\nthree\u{202e}\u{200b}\u{9b}5mé\n\
            \u{1b}(Bfour\u{1b}7\u{1b}c\u{7}\tx\u{8}y\nError: listen EADDRINUSE: address\nlast"
            .as_bytes();
        for size in [1, 3, said.len()] {
            let mut screen = Screen::default();
            said.chunks(size).for_each(|piece| screen.take(piece));
            assert_eq!(
                screen.text(LINES),
                "one red\ntwolink\n100%\n\nthreeé\nfour\ty\nError: listen EADDRINUSE: address\nlast"
            );
            assert!(screen.port_taken);
            assert_eq!(screen.text(1), "last");
        }
        let mut screen = Screen::default();
        for _ in 0..30 {
            screen.take(&vec![b'y'; 64 * 1024]);
            screen.take(b"\n");
            screen.take("y\n".repeat(LINES).as_bytes());
        }
        assert!(screen.cut && screen.text(LINES).len() <= BYTES);
        // A line that was cut says so, also before it ends. One that begins anew is whole again.
        screen.take(&[b'z'; LINE + 1]);
        assert!(screen.text(1).ends_with(LINE_CUT));
        screen.take(b"\rshort");
        assert_eq!(screen.text(1), "short");
    }
}
