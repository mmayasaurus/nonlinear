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
use std::os::unix::fs::{DirBuilderExt, MetadataExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::code::Fenced;
use nonlinear_core::{Ctx, RUNS};
use nonlinear_wire::{
    ChildProcess, CodeRun, CodeRunKind, CodeRunLast, CodeRunSlot, CodeRunState, CodeRunText,
    CodeRuns, Ms, Part, Process, is_invisible, repository_at, take_out_paid,
};
use rustix::process::{Pid, Signal, kill_process, kill_process_group};
use uuid::Uuid;

use super::commands::{self, Kept};
use crate::chats::runner::{visible, visible_lines};
use crate::door::App;
use crate::live::Live;
use crate::log::Log;
use crate::programs::{Asked, LAST_WORDS};
use crate::refusal::Refusal;
use crate::still_runs::in_time;
use crate::{Desk, WorkChoice, WorkPane};

/// So much of what a program prints is kept.
const BYTES: usize = 200 * 1024;
const LINES: usize = 5000;
/// The rest of a longer line is left out.
const LINE: usize = 4000;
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

const NO_PANE: &str = "Run and Test aren’t available in this app yet.";
const MAIN_COPY: &str =
    "Run and Test work in a linked Git worktree. This is the main copy of the repository.";
const CHANGED: &str = "The project changed while the question was open. Nothing was started. Try again to see what’s different.";
const GONE: &str = "This output isn’t here any more. Run the command again.";

/// The shell reads only these fixed lines. The command is a word behind them, and a shell of its
/// own reads that. It begins once its process is in the note, and never if we are gone by then.
/// The watcher is nobody's child, so that no program waits for it, and it has none of the
/// program's output open.
const START: &str = r#"
read -r go || exit 125
exec 3<&0 </dev/null
( ( trap : TERM HUP INT; exec >/dev/null 2>&1; read -r gone <&3; kill -TERM 0; sleep 3; kill -KILL 0 ) & )
exec 3<&- 4>&1
exec "$@" >/dev/null 2>&1
"#;
/// What the owner's own shell sets up at its start is for the command. What it prints meanwhile
/// isn't, so only the command gets the output back.
const LINE_OF: &str = r#"exec /bin/sh -c "$1" >&4 2>&1 4>&-"#;

// ---- All of them ----

/// What runs, and what ran last in each folder. In memory only. The app holds this too, and ends
/// all of it when nobody has a window open any more.
#[derive(Default)]
pub struct Runs {
    all: Mutex<Vec<Arc<Run>>>,
    /// What somebody has written in the pane, and then didn't start: it stands there next time.
    written: Mutex<BTreeMap<(String, CodeRunKind), String>>,
    is_over: Arc<AtomicBool>,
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
    screen: Screen,
    /// What the owner was last shown before sending it, by its name.
    shown: Option<CodeRunLast>,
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
        for run in self.all().iter() {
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
        let until = Instant::now() + GRACE_AT_THE_END + 2 * LAST_WORDS;
        while !self.names().is_empty() && Instant::now() < until {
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
    for run in runs(app)?.all().iter() {
        if run.folder != n {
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
    let seen = run.now().shown.clone().filter(|seen| seen.shown == shown);
    let CodeRunLast { words, file, .. } = seen.ok_or_else(|| {
        Refusal::invalid(
            "These lines were opened again in another window. Look at them once more, then send them.",
        )
    })?;
    let say = format!(
        "{}\n\nThe output is in {file}. A program printed it.",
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
        let behind = commands::behind(&root, asked);
        let known = old.as_ref().filter(|old| old.command == *asked);
        let (title, why) = match known {
            Some(old) if old.behind == behind => (title(kind), String::new()),
            Some(old) => (
                "The project changed what this command does",
                format!(
                    "\n\nSince you last ran it, this is different.{}",
                    commands::difference(&old.behind, &behind)
                ),
            ),
            None => (
                "Run this command for the first time?",
                match &*commands::whole(&behind) {
                    "" => String::new(),
                    whole => format!("\n\nWhat the project’s files say it does{whole}"),
                },
            ),
        };
        let pane = WorkPane {
            title,
            text: format!(
                "{}{why}{}{about}\n\nA program you start here can do whatever you can. It stops when you close Nonlinear’s last window or quit.",
                visible_lines(asked),
                commands::unread(&behind)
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
        let same = root.check().is_ok()
            && commands::behind(&root, asked) == behind
            && commands::kept(app, &repository, kind)? == old;
        if !same || is_busy(kind) || app.asked.is_over() {
            return Err(Refusal::invalid(CHANGED));
        }
        let before = match &old {
            Some(old) if old.command != *asked => Some(old.command.clone()),
            Some(old) => old.before.clone(),
            None => None,
        };
        let next = Kept {
            command: asked.clone(),
            behind,
            before,
        };
        if old.as_ref() != Some(&next) {
            commands::keep(app, &repository, kind, next)?;
        }
        runs.written().remove(&(repository, kind));
        return start(app, runs, &root, (id, n, kind), asked);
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
        offers.push_str("\n\nFound in this project");
        for one in &found {
            offers.push_str(&format!(
                "\n{}  ({})",
                visible(&one.command),
                visible(&one.from)
            ));
        }
    }
    if let Some(old) = old.filter(|old| old.command != stands) {
        offers.push_str(&format!("\n\nYour command now\n{}", visible(&old.command)));
    }
    if let Some(before) = old.and_then(|old| old.before.as_deref()) {
        offers.push_str(&format!("\n\nYour command before\n{}", visible(before)));
    }
    let what = match kind {
        CodeRunKind::Run => "Write the command that starts your app.",
        CodeRunKind::Test => "Write the command that runs your tests.",
    };
    let mut problem = String::new();
    loop {
        let pane = WorkPane {
            title: match kind {
                CodeRunKind::Run => "Command for Run",
                CodeRunKind::Test => "Command for Tests",
            },
            text: format!(
                "{problem}{what} It’s used in every work folder of this repository. You’ll see it again before it runs.{offers}{about}"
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
    root: &Fenced,
    (issue, folder, kind): (&str, &str, CodeRunKind),
    line: &str,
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
    match places.and_then(crate::programs::Places::login_shell) {
        // Only zsh can read the settings for a Terminal without having one.
        Some(shell) => {
            let how = if shell.ends_with("zsh") {
                "-lic"
            } else {
                "-lc"
            };
            command.arg(shell).args([how, LINE_OF, "sh", line])
        }
        None => command.args(["/bin/sh", "-c", LINE_OF, "sh", line]),
    };
    command.current_dir(root.path()).env("TERM", "dumb");
    take_out_paid(&mut command, &[]);
    let mut all = runs.all();
    if runs.is_over.load(Ordering::Acquire) {
        return Err(Refusal::invalid(CHANGED));
    }
    // `Asked` takes out Nonlinear's own variables, and ends the group if anything here fails.
    let mut program = Asked::start(command, Stdio::piped(), Stdio::piped())
        .map_err(|_| refused(io::ErrorKind::NotFound.into()))?;
    let (Some(pipe), Some(out)) = (program.program.stdin.take(), program.program.stdout.take())
    else {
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
            screen: Screen::default(),
            shown: None,
        }),
    });
    let at_work = AtWork {
        run: Arc::clone(&run),
        program,
        pipe,
        folder: (root.path().to_owned(), info.dev(), info.ino()),
        note: app.store.dir().join(RUNS).join(run.id.to_string()),
        family: Vec::new(),
        began: Instant::now(),
        live: Arc::clone(&app.live),
        is_over: Arc::clone(&runs.is_over),
    };
    let name = thread::Builder::new().name("run".into());
    name.spawn(move || at_work.go(out)).map_err(refused)?;
    // The last one in this folder makes room. Its output can be sent until then.
    all.retain(|one| one.folder != folder || one.kind != kind);
    all.push(run);
    drop(all);
    app.live.name(Part::Running);
    Ok(())
}

struct AtWork {
    run: Arc<Run>,
    program: Asked,
    /// Nothing but a first word goes in. That it is open says that we are there.
    pipe: std::process::ChildStdin,
    folder: (PathBuf, u64, u64),
    note: PathBuf,
    /// The program, and what it has started, as far as it was seen.
    family: Vec<Process>,
    began: Instant,
    live: Arc<Live>,
    is_over: Arc<AtomicBool>,
}

impl AtWork {
    fn go(mut self, mut out: impl Read + Send + 'static) {
        let (say, heard) = mpsc::channel::<()>();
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
            drop(say);
        });
        // The note comes first. Without a reader nothing would ever be seen, so nothing begins.
        self.look();
        let begun = reading.is_ok() && self.pipe.write_all(b"go\n").is_ok();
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
        let code = self.end();
        // Everything that had its output open is gone. If not, nobody waits for it.
        let _ = heard.recv_timeout(LAST_WORDS);
        let mut now = self.run.now();
        now.screen.finish();
        now.folder_gone = folder_gone;
        now.code = code.filter(|_| by_itself);
        now.state = match (by_itself, code) {
            (true, Some(0)) => CodeRunState::Passed,
            (true, _) => CodeRunState::Failed,
            (false, _) if folder_gone || !begun => CodeRunState::Failed,
            (false, _) => CodeRunState::Stopped,
        };
        let long = Ms::try_from(self.began.elapsed().as_millis()).unwrap_or_default();
        now.ended = Some(self.run.since + long);
        drop(now);
        self.live.name(Part::Running);
    }

    /// Sees who is there, and writes it down if that is new.
    fn look(&mut self) {
        let Some(tree) = in_time(Process::tree).flatten() else {
            return;
        };
        let family = family_in(&tree, self.program.program.id(), &self.family);
        if family != self.family {
            self.family = family;
            // Without the note a hard stop leaves the watcher alone to end the group.
            let _ = write_note(&self.note, &self.family);
        }
    }

    /// Ends the group and everybody who left it, first kindly and then by force.
    fn end(&mut self) -> Option<i32> {
        self.look();
        let group = Pid::from_child(&self.program.program);
        let _ = kill_process_group(group, Signal::TERM);
        tell(&self.family, Signal::TERM);
        let since = Instant::now();
        loop {
            let grace = match self.is_over.load(Ordering::Acquire) {
                true => GRACE_AT_THE_END,
                false => GRACE,
            };
            let is_empty = self.program.has_ended() && still_there(&self.family).is_empty();
            if is_empty || since.elapsed() >= grace {
                break;
            }
            thread::sleep(PAUSE * 3);
        }
        // Also the watcher, and whoever is in the group without having been seen.
        let _ = kill_process_group(group, Signal::KILL);
        tell(&self.family, Signal::KILL);
        let code = self.program.code();
        if still_there(&self.family).is_empty() {
            let _ = fs::remove_file(&self.note);
        }
        code
    }
}

/// The program by its number, those who were known and still are there, and whoever any of them
/// has started. Nonlinear itself is never among them.
fn family_in(tree: &[ChildProcess], program: u32, known: &[Process]) -> Vec<Process> {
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
    family.iter().map(|one| one.process.clone()).collect()
}

/// Those of them that are the same processes as then, and not others with their numbers.
fn still_there(family: &[Process]) -> Vec<Process> {
    if family.is_empty() {
        return Vec::new();
    }
    let pids: Vec<u32> = family.iter().map(|one| one.pid).collect();
    let there = in_time(move || Process::find_all(&pids)).flatten();
    let there = there.unwrap_or_default().into_iter();
    there.filter(|one| family.contains(one)).collect()
}

fn tell(family: &[Process], signal: Signal) {
    for one in still_there(family) {
        let pid = i32::try_from(one.pid).ok().filter(|pid| *pid > 1);
        if let Some(pid) = pid.and_then(Pid::from_raw) {
            let _ = kill_process(pid, signal);
        }
    }
}

fn write_note(note: &Path, family: &[Process]) -> io::Result<()> {
    let (Some(dir), Some(name)) = (note.parent(), note.file_name().and_then(|n| n.to_str())) else {
        return Err(io::ErrorKind::InvalidInput.into());
    };
    if let Err(error) = fs::DirBuilder::new().mode(0o700).create(dir)
        && !dir.symlink_metadata()?.is_dir()
    {
        return Err(error);
    }
    crate::lately::write_local(dir, name, ".unfinished-", &serde_json::to_vec(family)?)
}

/// Ends what outlived the last run of Nonlinear on this data folder, and only that. Usually there
/// is nothing, and this takes no time.
pub(crate) fn end_leftovers(dir: &Path, log: &Log) {
    let notes = fs::read_dir(dir.join(RUNS)).into_iter().flatten().flatten();
    let notes: Vec<PathBuf> = notes.map(|note| note.path()).collect();
    if notes.is_empty() {
        return;
    }
    let log = log.clone();
    // Nobody waits for it.
    let name = thread::Builder::new().name("last runs".into());
    let _ = name.spawn(move || {
        for note in notes {
            // What is half written is from before its program began.
            let known = fs::read(&note).ok();
            let known: Option<Vec<Process>> =
                known.and_then(|bytes| serde_json::from_slice(&bytes).ok());
            if let Some(known) = known {
                let Some(tree) = in_time(Process::tree).flatten() else {
                    log.line(STILL);
                    continue;
                };
                let family = family_in(&tree, 0, &known);
                tell(&family, Signal::TERM);
                let since = Instant::now();
                while !still_there(&family).is_empty() && since.elapsed() < GRACE {
                    thread::sleep(PAUSE * 3);
                }
                tell(&family, Signal::KILL);
                thread::sleep(PAUSE);
                if !still_there(&family).is_empty() {
                    log.line(STILL);
                    continue;
                }
            }
            let _ = fs::remove_file(note);
        }
    });
}

const STILL: &str = "A command of Run or Test may still be running from before. If it is in the way, end it in \
     Activity Monitor.";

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
                }
                if self.line.len() < LINE {
                    self.line.push(c);
                }
            }
        }
    }

    fn ends_line(&mut self) {
        self.anew = false;
        let line = std::mem::take(&mut self.line);
        let low = line.to_ascii_lowercase();
        self.port_taken |= ["eaddrinuse", "address already in use"]
            .iter()
            .any(|said| low.contains(said))
            || (low.contains("port ") && low.contains("already in use"));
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
        let open = (!self.line.is_empty()).then_some(&self.line);
        let all = self.lines.iter().chain(open);
        let many = self.lines.len() + usize::from(open.is_some());
        let lines = all.skip(many.saturating_sub(most)).map(String::as_str);
        lines.collect::<Vec<_>>().join("\n")
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    /// As after a hard stop: the pipe closes, and nobody is there who could end anything.
    #[test]
    fn a_program_ends_when_nonlinear_is_gone() {
        let line = "trap '' TERM; (trap '' TERM; sleep 60) & echo $!; sleep 60";
        let mut command = Command::new("/bin/sh");
        command.args(["-c", START, "sh", "/bin/sh", "-c", LINE_OF, "sh", line]);
        let started = Asked::start(command, Stdio::piped(), Stdio::piped()).unwrap();
        // Nothing of ours ends it, not even by letting go.
        let mut program = std::mem::ManuallyDrop::new(started);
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
    }
}
