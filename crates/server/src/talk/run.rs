//! Starts and ends the programs that Nonlinear starts itself for the owner's own models.
//!
//! Each gets a folder of its own for its socket file, which only the owner can open, a key
//! that is made for this start, and an environment with a few names in it and nothing else.
//!
//! **After a hard stop** such a program goes on: it doesn't look at its standard input. So it
//! is found again. In `engines/` of the data folder there is a file for each, with the number
//! of its process. The program gets this very file as its standard input, locked. The lock
//! belongs to whoever has the file open that way, and that is only the program and what it
//! started itself. As long as the lock is held, the process, or its group, is still the one
//! that we began, and its number can't have gone to another one.

use std::collections::{BTreeMap, VecDeque};
use std::ffi::OsString;
use std::fs::{self, DirBuilder, File, OpenOptions, Permissions, TryLockError};
use std::io::{self, ErrorKind, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::os::unix::ffi::OsStringExt;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{ENGINES, MacModel, Ms, new_key};
use nonlinear_wire::{Part, Tuning};
use rustix::process::{Pid, Signal, kill_process, kill_process_group};
use tempfile::TempDir;
use tokio::sync::watch;

use super::engine::{Door, Engine, Reach, StartLine, Started};
use super::reach;
use crate::App;
use crate::log::Log;
use crate::programs::{Asked, LAST_WORDS, never_waits};
use crate::safe::Secret;

/// How often a starting one is asked whether it is ready.
const AGAIN: Duration = Duration::from_millis(500);
/// How long it may take for that answer.
const PATIENCE: Duration = Duration::from_secs(1);
/// How long it has to end by itself, before it is ended by force. The whole server has 5.
const GRACE: Duration = Duration::from_secs(3);
const PAUSE: Duration = Duration::from_millis(20);
/// How many of its last lines are kept until it is ready, and how long each can be.
const LINES: usize = 20;
const LINE: usize = 500;
/// The longest path of a socket file that a Mac takes, in bytes.
const SOCKET: usize = 103;
/// How the name of the folder for a socket file begins.
const FOLDER: &str = "nonlinear-engine-";
const SOCKET_NAME: &str = "s.sock";

/// What it gets from the environment. It needs `PATH` to find Python and `HOME`, which comes
/// from `Places`, to find the models that it fetched itself. Nothing else of the owner's shell
/// reaches it, so no variable there can open what Nonlinear shut.
const PASSED_ON: [&str; 7] = [
    "PATH", "TMPDIR", "USER", "LOGNAME", "LANG", "LC_ALL", "LC_CTYPE",
];

/// How a start is going.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Is {
    Starting,
    Ready,
    /// It ended, and nobody had asked for that.
    Failed {
        says: String,
        lines: Vec<String>,
    },
    Ended,
}

impl Is {
    pub(crate) fn is_over(&self) -> bool {
        matches!(self, Is::Failed { .. } | Is::Ended)
    }

    fn failed(says: &str) -> Is {
        Is::Failed {
            says: says.into(),
            lines: Vec::new(),
        }
    }
}

/// One that was started.
pub(crate) struct Run {
    pub(crate) model: i64,
    pub(crate) since: Ms,
    /// How it was set when it started.
    pub(crate) with: (Tuning, Option<PathBuf>),
    pub(crate) reach: Reach,
    is: watch::Sender<Is>,
    stop: AtomicBool,
}

impl Run {
    pub(crate) fn is(&self) -> Is {
        self.is.borrow().clone()
    }

    pub(crate) fn watch(&self) -> watch::Receiver<Is> {
        self.is.subscribe()
    }

    /// It is there or will be, and nobody has asked it to end.
    pub(crate) fn is_up(&self) -> bool {
        !self.stop.load(Ordering::SeqCst) && !self.is.borrow().is_over()
    }

    fn ask_to_end(&self) {
        self.stop.store(true, Ordering::SeqCst);
    }

    /// Waits until it and all that it started have ended. By force if need be, so that is
    /// soon.
    fn wait(&self) {
        while !self.is.borrow().is_over() {
            thread::sleep(PAUSE);
        }
    }
}

#[derive(Default)]
pub(crate) struct Runs {
    all: Mutex<BTreeMap<i64, Arc<Run>>>,
    is_over: AtomicBool,
}

impl Runs {
    fn all(&self) -> MutexGuard<'_, BTreeMap<i64, Arc<Run>>> {
        self.all.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The last start of a model, also if it is over.
    pub(crate) fn of(&self, model: i64) -> Option<Arc<Run>> {
        self.all().get(&model).cloned()
    }

    pub(crate) fn is_up(&self, model: i64) -> bool {
        self.of(model).is_some_and(|run| run.is_up())
    }

    /// Which of those that are up have to end before this one starts, if at most `at_once`
    /// are to be there: whichever was started first goes first.
    pub(crate) fn in_the_way(&self, model: i64, at_once: usize) -> Vec<Arc<Run>> {
        in_the_way(&self.all(), model, at_once)
    }

    /// Starts a model, and comes back at once. What is in its way ends first. If it is up
    /// already, nothing changes.
    pub(crate) fn start(
        &self,
        app: &Arc<App>,
        engine: &Arc<dyn Engine>,
        model: &MacModel,
        at_once: usize,
    ) -> Result<(), String> {
        // Held until the new one is on the list: two at once must not both find room.
        let mut all = self.all();
        if self.is_over.load(Ordering::SeqCst) {
            return Err("Nonlinear is just ending. Open it again, then start the model.".into());
        }
        if all.get(&model.id).is_some_and(|run| run.is_up()) {
            return Ok(());
        }
        let ours = engine
            .ours()
            .ok_or("Nonlinear doesn't start this program. Open it yourself.")?;
        let folder = folder_for_a_socket()?;
        let line = ours.line(model, &folder.path().join(SOCKET_NAME), a_free_number()?)?;
        let key = new_key("").map_err(|error| error.to_string())?;
        let run = Arc::new(Run {
            model: model.id,
            since: app.store.now(),
            with: (model.start.clone(), model.helper.clone()),
            reach: Reach {
                door: line.door.clone(),
                key: Some(Arc::new(Secret::new(key.into_bytes()))),
            },
            is: watch::Sender::new(Is::Starting),
            stop: AtomicBool::new(false),
        });
        let mut before = in_the_way(&all, model.id, at_once);
        // Also one of this model that is still ending: it has the memory until it is gone.
        before.extend(all.get(&model.id).cloned());
        for other in &before {
            other.ask_to_end();
        }
        let keeper = Keeper {
            app: Arc::downgrade(app),
            engine: Arc::clone(engine),
            run: Arc::clone(&run),
            line,
            dir: app.store.dir().join(ENGINES),
            folder,
        };
        thread::Builder::new()
            .spawn(move || {
                for other in before {
                    other.wait();
                }
                keeper.keep();
            })
            .map_err(|_| "This Mac is too busy to start another program. Try again.")?;
        all.insert(model.id, run);
        Ok(())
    }

    /// Ends one, and waits until it is gone.
    pub(crate) fn end(&self, model: i64) {
        if let Some(run) = self.of(model) {
            run.ask_to_end();
            run.wait();
        }
    }

    /// From here on nothing starts, and all that runs is asked to end. This waits for nobody.
    pub(crate) fn begin_the_end(&self) {
        let all = self.all();
        self.is_over.store(true, Ordering::SeqCst);
        for run in all.values() {
            run.ask_to_end();
        }
    }

    pub(crate) fn wait_for_the_end(&self) {
        let all: Vec<_> = self.all().values().cloned().collect();
        for run in all {
            run.wait();
        }
    }
}

fn in_the_way(all: &BTreeMap<i64, Arc<Run>>, model: i64, at_once: usize) -> Vec<Arc<Run>> {
    let others = all.values().filter(|run| run.model != model && run.is_up());
    let mut others: Vec<_> = others.cloned().collect();
    others.sort_by_key(|run| run.since);
    let too_many = (others.len() + 1).saturating_sub(at_once.max(1));
    others.into_iter().take(too_many).collect()
}

/// A number that no other program has at this moment.
fn a_free_number() -> Result<u16, String> {
    let free = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).and_then(|one| one.local_addr());
    free.map(|at| at.port())
        .map_err(|_| "This Mac has no free number for another program. Try again.".into())
}

/// Only the owner can open it, and its name is new each time.
fn folder_for_a_socket() -> Result<TempDir, String> {
    let folder = tempfile::Builder::new()
        .prefix(FOLDER)
        .permissions(Permissions::from_mode(0o700))
        .tempdir()
        .map_err(|_| {
            "Nonlinear couldn't make a folder in the Mac's temporary folder. Look whether the \
             disk is full."
        })?;
    let long = folder.path().join(SOCKET_NAME).as_os_str().len();
    if long > SOCKET {
        return Err(format!(
            "The path of the Mac's temporary folder is too long for a private connection: {long} \
             bytes, and {SOCKET} is the most. Start Nonlinear with a shorter TMPDIR."
        ));
    }
    Ok(folder)
}

/// Sees to one program from its start to its end, on a thread of its own.
struct Keeper {
    app: Weak<App>,
    engine: Arc<dyn Engine>,
    run: Arc<Run>,
    line: StartLine,
    dir: PathBuf,
    folder: TempDir,
}

impl Keeper {
    fn keep(self) {
        let how = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| self.run_it()));
        self.set(how.unwrap_or_else(|_| {
            Is::failed("It stopped because of a mistake in Nonlinear. Start it again.")
        }));
    }

    fn set(&self, is: Is) {
        self.run.is.send_replace(is);
        if let Some(app) = self.app.upgrade() {
            app.live.name(Part::Chats);
        }
    }

    /// Nobody needs it any more, or there is nobody left who could.
    fn is_to_end(&self) -> bool {
        self.run.stop.load(Ordering::SeqCst) || self.app.strong_count() == 0
    }

    fn run_it(&self) -> Is {
        if self.is_to_end() {
            return Is::Ended;
        }
        let Ok((note, input)) = Note::begin(&self.dir, self.run.model, self.folder.path()) else {
            return Is::failed(
                "Nonlinear couldn't note this start in its data folder. Look whether the disk is \
                 full, then try again.",
            );
        };
        if let Door::Here { port, .. } = &self.run.reach.door
            && TcpStream::connect((Ipv4Addr::LOCALHOST, *port)).is_ok()
        {
            // It would pass for the one that we start, and get everything.
            note.over();
            return Is::failed(&format!(
                "Another program uses port {port} already. Set another port for this model, or \
                 none."
            ));
        }
        let begun = Instant::now();
        let Ok(mut program) = Asked::start(self.command(), Stdio::from(input)) else {
            note.over();
            return Is::failed("The program is there but can't be started. Install it again.");
        };
        let is_noted = note.has(&program).is_ok();
        let mut heard = Lines::of(&mut program, &self.never_shown());
        let mut is_ready = false;
        let mut asked: Option<Instant> = None;
        let is = loop {
            heard.hear();
            if !is_noted || self.is_to_end() {
                program.ask_to_end();
                let until = Instant::now() + GRACE;
                while !program.has_ended() && Instant::now() < until {
                    heard.hear();
                    thread::sleep(PAUSE);
                }
                break match is_noted {
                    true => Is::Ended,
                    // Nobody would find it after a hard stop.
                    false => Is::failed("Nonlinear couldn't note this start. Try it again."),
                };
            }
            if program.has_ended() {
                break self.why_it_ended(is_ready, &mut heard);
            }
            if !is_ready && asked.is_none_or(|at| at.elapsed() >= AGAIN) {
                asked = Some(Instant::now());
                if self.answers() {
                    is_ready = true;
                    // From now on its lines could be about what somebody wrote.
                    heard.forget();
                    self.took(begun.elapsed());
                    self.set(Is::Ready);
                }
            }
            thread::sleep(PAUSE);
        };
        // By force now, with everything that it has started.
        drop(program);
        note.over();
        is
    }

    /// What a line of the program mustn't show, and what stands there instead: its key, and
    /// where the owner's home folder is.
    fn never_shown(&self) -> Vec<(String, &'static str)> {
        let key = self.run.reach.key.as_deref();
        let key = key.map(|key| String::from_utf8_lossy(key.open()).into_owned());
        let app = self.app.upgrade();
        let places = app.as_ref().and_then(|app| app.settings.places.as_ref());
        let home = places.map(|places| places.home.to_string_lossy().into_owned());
        let both = [(key, "(the key)"), (home, "~")].into_iter();
        both.filter_map(|(text, instead)| Some((text?, instead)))
            .filter(|(text, _)| text.len() > 1)
            .collect()
    }

    fn why_it_ended(&self, was_ready: bool, heard: &mut Lines) -> Is {
        if was_ready {
            return Is::failed("It stopped by itself. The next message starts it again.");
        }
        let until = Instant::now() + LAST_WORDS;
        while heard.hear() && Instant::now() < until {
            thread::sleep(PAUSE);
        }
        let lines = heard.last();
        let says = self.engine.ours().map(|ours| ours.why(&lines));
        Is::Failed {
            says: says.unwrap_or_default(),
            lines,
        }
    }

    fn answers(&self) -> bool {
        let ready = self.engine.ours().map_or("/", Started::ready);
        matches!(
            reach::look(&self.run.reach, ready, PATIENCE),
            Some((200, _))
        )
    }

    fn took(&self, long: Duration) {
        let secs = long.as_secs().try_into().unwrap_or(u32::MAX);
        if let Some(app) = self.app.upgrade()
            && app.store.mac_model_started(self.run.model, secs).is_err()
        {
            app.settings
                .log
                .line("How long a model took to start couldn't be noted.");
        }
    }

    fn command(&self) -> Command {
        let mut command = Command::new(&self.line.program);
        command.args(&self.line.args).env_clear();
        for name in PASSED_ON {
            if let Some(value) = std::env::var_os(name) {
                command.env(name, value);
            }
        }
        let app = self.app.upgrade();
        if let Some(places) = app.as_ref().and_then(|app| app.settings.places.as_ref()) {
            command.env("HOME", &places.home);
        }
        if let Some(key) = &self.run.reach.key {
            let key = OsString::from_vec(key.open().to_vec());
            command.env(self.line.key_name, key);
        }
        // Not the folder that the server happens to be in.
        command.current_dir(self.folder.path());
        command
    }
}

/// The last lines that a program printed.
struct Lines {
    from: Vec<Box<dyn Read>>,
    /// What came of a line that isn't whole yet, one for each of those.
    begun: Vec<Vec<u8>>,
    lines: VecDeque<String>,
    is_kept: bool,
    never_shown: Vec<(String, &'static str)>,
}

impl Lines {
    fn of(program: &mut Asked, never_shown: &[(String, &'static str)]) -> Lines {
        let mut from: Vec<Box<dyn Read>> = Vec::new();
        if let Some(out) = program.program.stdout.take()
            && never_waits(&out).is_ok()
        {
            from.push(Box::new(out));
        }
        if let Some(err) = program.program.stderr.take()
            && never_waits(&err).is_ok()
        {
            from.push(Box::new(err));
        }
        Lines {
            begun: from.iter().map(|_| Vec::new()).collect(),
            from,
            lines: VecDeque::new(),
            is_kept: true,
            never_shown: never_shown.to_vec(),
        }
    }

    /// Takes what there is, and says whether more can come. Always all of it, or the program
    /// would wait for room.
    fn hear(&mut self) -> bool {
        let mut can_come = false;
        let mut piece = [0; 16 * 1024];
        for nth in 0..self.from.len() {
            loop {
                match self.from[nth].read(&mut piece) {
                    Ok(0) => break,
                    Ok(count) => {
                        for &byte in &piece[..count] {
                            self.take(nth, byte);
                        }
                    }
                    Err(error) if error.kind() == ErrorKind::Interrupted => {}
                    Err(error) => {
                        can_come |= error.kind() == ErrorKind::WouldBlock;
                        break;
                    }
                }
            }
        }
        can_come
    }

    fn take(&mut self, nth: usize, byte: u8) {
        if !self.is_kept {
            return;
        }
        // A line that shows how far something is begins anew each time.
        if byte != b'\n' && byte != b'\r' {
            if self.begun[nth].len() < 4 * LINE {
                self.begun[nth].push(byte);
            }
            return;
        }
        let line = std::mem::take(&mut self.begun[nth]);
        self.keep(&line);
    }

    fn keep(&mut self, line: &[u8]) {
        let text = String::from_utf8_lossy(line);
        let mut text: String = text.chars().filter(|c| !c.is_control()).collect();
        for (never, instead) in &self.never_shown {
            text = text.replace(never, instead);
        }
        let text: String = text.trim_end().chars().take(LINE).collect();
        if text.is_empty() {
            return;
        }
        if self.lines.len() == LINES {
            self.lines.pop_front();
        }
        self.lines.push_back(text);
    }

    fn last(&mut self) -> Vec<String> {
        for nth in 0..self.begun.len() {
            let line = std::mem::take(&mut self.begun[nth]);
            self.keep(&line);
        }
        self.lines.iter().cloned().collect()
    }

    fn forget(&mut self) {
        self.is_kept = false;
        self.lines.clear();
        self.begun.iter_mut().for_each(Vec::clear);
    }
}

/// What is noted about one that runs, for the next start of Nonlinear: the folder of its
/// socket file on the first line, and the number of its process on the second.
struct Note {
    path: PathBuf,
    file: File,
}

impl Note {
    /// Gives back the same open file once more, as the program's standard input.
    fn begin(dir: &Path, model: i64, folder: &Path) -> io::Result<(Note, File)> {
        if let Err(error) = DirBuilder::new().mode(0o700).create(dir)
            && (error.kind() != ErrorKind::AlreadyExists || !dir.symlink_metadata()?.is_dir())
        {
            return Err(error);
        }
        let path = dir.join(model.to_string());
        let mut file = open(&path, true)?;
        if is_held(&file)? {
            return Err(ErrorKind::ResourceBusy.into());
        }
        file.set_len(0)?;
        writeln!(file, "{}", folder.display())?;
        // The lock belongs to the open file, and this is the same one.
        let input = file.try_clone()?;
        Ok((Note { path, file }, input))
    }

    fn has(&self, program: &Asked) -> io::Result<()> {
        writeln!(&self.file, "{}", program.program.id())?;
        self.file.sync_data()
    }

    fn over(self) {
        // If it stays, the next start sees that nobody holds it, and takes it away.
        let _ = fs::remove_file(&self.path);
    }
}

fn open(path: &Path, create: bool) -> io::Result<File> {
    let no_link = rustix::fs::OFlags::NOFOLLOW.bits().cast_signed();
    OpenOptions::new()
        .read(true)
        .write(true)
        .create(create)
        .truncate(false)
        .mode(0o600)
        .custom_flags(no_link)
        .open(path)
}

/// Ends what outlived the last run of Nonlinear on this data folder, and only that. Usually
/// there is nothing, and this takes no time.
pub(crate) fn end_leftovers(dir: &Path, log: &Log) {
    let Ok(notes) = fs::read_dir(dir.join(ENGINES)) else {
        return;
    };
    for note in notes.flatten() {
        let is_ours = |name: &str| name.parse::<i64>().is_ok();
        if !note.file_name().to_str().is_some_and(is_ours) {
            continue;
        }
        if end_leftover(&note.path()).is_err() {
            log.line(
                "A program for one of your own models may still run from before. If the Mac is \
                 short of memory, end it in Activity Monitor.",
            );
        }
    }
}

fn end_leftover(path: &Path) -> io::Result<()> {
    let mut file = open(path, false)?;
    let mut text = String::new();
    Read::by_ref(&mut file)
        .take(4096)
        .read_to_string(&mut text)?;
    let mut lines = text.lines();
    let folder = lines.next().map(PathBuf::from);
    if is_held(&file)? {
        // 1 and below would be everybody.
        let pid = lines.next().and_then(|pid| pid.parse::<i32>().ok());
        let pid = pid.filter(|pid| *pid > 1).and_then(Pid::from_raw);
        let pid = pid.ok_or(ErrorKind::InvalidData)?;
        let _ = kill_process(pid, Signal::TERM);
        if !is_free_soon(&file)? {
            let _ = kill_process_group(pid, Signal::KILL);
            if !is_free_soon(&file)? {
                return Err(ErrorKind::TimedOut.into());
            }
        }
    }
    if let Some(folder) = folder.filter(|folder| is_a_socket_folder(folder)) {
        for name in [SOCKET_NAME.to_owned(), format!("{SOCKET_NAME}.lock")] {
            let _ = fs::remove_file(folder.join(name));
        }
        let _ = fs::remove_dir(folder);
    }
    fs::remove_file(path)
}

fn is_a_socket_folder(folder: &Path) -> bool {
    let name = folder.file_name().and_then(|name| name.to_str());
    folder.is_absolute()
        && name.is_some_and(|name| name.starts_with(FOLDER))
        && folder.symlink_metadata().is_ok_and(|it| it.is_dir())
}

/// Whether somebody else has it. If not, it is ours from here on.
fn is_held(file: &File) -> io::Result<bool> {
    match file.try_lock() {
        Ok(()) => Ok(false),
        Err(TryLockError::WouldBlock) => Ok(true),
        Err(TryLockError::Error(error)) => Err(error),
    }
}

fn is_free_soon(file: &File) -> io::Result<bool> {
    let until = Instant::now() + GRACE;
    while is_held(file)? {
        if Instant::now() >= until {
            return Ok(false);
        }
        thread::sleep(PAUSE);
    }
    Ok(true)
}
