//! Starts and ends the programs that Nonlinear starts itself for the owner's own models.
//!
//! Each gets a folder of its own for its socket file, which only the owner can open, a key
//! that is made for this start, and an environment with a few names in it and nothing else.
//!
//! **After a hard stop** such a program goes on: it doesn't look at its standard input. So it
//! is found again. A shell waits until its number and beginning are on disk before it
//! becomes the program. If the server goes first, the pipe closes and the shell ends.
//! The program keeps the note locked on its standard input. A child can keep that lock
//! after the program ends, so the next start also checks when the process began.

use std::collections::{BTreeMap, VecDeque};
use std::ffi::OsString;
use std::fs::{self, DirBuilder, File, OpenOptions, Permissions, TryLockError};
use std::io::{self, ErrorKind, Read, Write};
use std::iter;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::os::unix::ffi::OsStringExt;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{ENGINES, MacModel, Ms, new_key};
use nonlinear_wire::{Part, Process, Tuning};
use rustix::process::{Pid, Signal, kill_process_group};
use tempfile::TempDir;
use tokio::net::TcpSocket;
use tokio::sync::watch;

use super::engine::{Door, Engine, Reach, StartLine, Started};
use super::reach::{self, NoReach, SAYS_WHO};
use super::who::group_has_note;
use crate::App;
use crate::log::Log;
use crate::programs::{Asked, LAST_WORDS, never_waits};
use crate::safe::Secret;

/// How often a starting one is asked whether it is ready.
const AGAIN: Duration = Duration::from_millis(500);
/// How long it may take for that answer.
const PATIENCE: Duration = Duration::from_secs(1);
/// How long it has to end by itself when the server ends, before it is ended by force. The
/// whole server has 5.
const GRACE: Duration = Duration::from_secs(3);
const PAUSE: Duration = Duration::from_millis(20);
/// How often it is asked whose program an old one is, if no answer comes.
const ASKS: usize = 3;
/// How many of its last lines are kept until it is ready, and how long each can be.
const LINES: usize = 20;
const LINE: usize = 500;
/// How much of what it prints is read before anything else is looked at. One that prints
/// without end mustn't keep its keeper from ending it.
const AT_A_TIME: usize = 1 << 20;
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
    Waiting,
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
    pub(crate) with: (Tuning, Option<PathBuf>, Option<PathBuf>),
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

    pub(super) fn ask_to_end(&self) {
        self.stop.store(true, Ordering::SeqCst);
    }

    /// Waits until it and all that it started have ended. By force if need be, so that is
    /// soon.
    pub(super) fn wait(&self) {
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
        if app.store.work_stopped() {
            return Err(
                "Everything is stopped. Choose Resume work in Crew before starting a model.".into(),
            );
        }
        if self.is_over.load(Ordering::SeqCst) {
            return Err("Nonlinear is quitting. Reopen it, then start the model.".into());
        }
        if let Some(run) = all.get(&model.id) {
            if run.is_up() {
                return Ok(());
            }
            if !run.is().is_over() {
                return Err(
                    "This model is still stopping. Wait for it to stop, then try again.".into(),
                );
            }
        }
        let ours = engine
            .ours()
            .ok_or("Nonlinear doesn't start this program. Open it yourself.")?;
        let folder = folder_for_a_socket()?;
        let line = ours.line(model, &folder.path().join(SOCKET_NAME), a_free_number()?)?;
        let key = new_key("").map_err(|error| error.to_string())?;
        for other in in_the_way(&all, model.id, at_once) {
            other.ask_to_end();
        }
        // Even one asked to stop earlier can still have its memory and port.
        let before: Vec<_> = all
            .values()
            .filter(|other| !other.is_up() && !other.is().is_over())
            .cloned()
            .collect();
        let waiting = !before.is_empty();
        let run = Arc::new(Run {
            model: model.id,
            since: app.store.now(),
            with: (
                model.start.clone(),
                model.helper.clone(),
                model.projector.clone(),
            ),
            reach: Reach {
                door: line.door.clone(),
                key: Some(Arc::new(Secret::new(key.into_bytes()))),
                only: Some(Arc::default()),
            },
            is: watch::Sender::new(if waiting { Is::Waiting } else { Is::Starting }),
            stop: AtomicBool::new(false),
        });
        let keeper = Keeper {
            app: Arc::downgrade(app),
            engine: Arc::clone(engine),
            run: Arc::clone(&run),
            before,
            line,
            dir: app.store.dir().join(ENGINES),
            folder,
        };
        thread::Builder::new()
            .spawn(move || keeper.keep())
            .map_err(|_| "This Mac is too busy to start another program. Try again.")?;
        all.insert(model.id, run);
        drop(all);
        if waiting {
            app.talks.look_again();
        }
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
        self.is_over.store(true, Ordering::SeqCst);
        self.stop_except(|_| false);
    }

    pub(crate) fn stop_except(&self, finishing: impl Fn(i64) -> bool) {
        for run in self.all().values() {
            if !finishing(run.model) {
                run.ask_to_end();
            }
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

/// Free pages now, without assuming the system can reclaim other pages.
pub(crate) fn free_memory() -> Option<u64> {
    if !cfg!(target_os = "macos") {
        return None;
    }
    let mut command = Command::new("/usr/bin/vm_stat");
    command.env_clear();
    let said =
        crate::programs::ask(command, Duration::from_secs(2), &AtomicBool::new(false)).ok()?;
    let (header, rows) = said.out.split_once('\n')?;
    let page: u64 = header
        .split_once("page size of ")?
        .1
        .split_whitespace()
        .next()?
        .parse()
        .ok()?;
    let free = rows
        .lines()
        .find_map(|line| line.strip_prefix("Pages free:"))?;
    page.checked_mul(free.trim().trim_end_matches('.').parse().ok()?)
}

/// A number that no other program has at this moment.
pub(crate) fn a_free_number() -> Result<u16, String> {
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
        .map_err(|_| "Nonlinear couldn't create a temporary folder. Check available disk space.")?;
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
    before: Vec<Arc<Run>>,
    line: StartLine,
    dir: PathBuf,
    folder: TempDir,
}

impl Keeper {
    fn keep(mut self) {
        let how = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| self.run_it()));
        let is = how.unwrap_or_else(|_| {
            Is::failed("It stopped because of a mistake in Nonlinear. Start it again.")
        });
        let Keeper {
            app, run, folder, ..
        } = self;
        // Whoever hears that it is over finds nothing of it.
        drop(folder);
        set(&app, &run, is);
    }

    /// Its number, for whoever asks who is behind its port. 0 once it has ended.
    fn begun(&self, pid: i32) {
        if let Some(begun) = &self.run.reach.only {
            begun.set(pid);
        }
    }

    /// Nobody needs it any more, or there is nobody left who could.
    fn is_to_end(&self) -> bool {
        self.run.stop.load(Ordering::SeqCst) || self.app.strong_count() == 0
    }

    fn run_it(&mut self) -> Is {
        // We can be stopped too, long before the other program lets go.
        for other in std::mem::take(&mut self.before) {
            while !other.is().is_over() {
                if self.is_to_end() {
                    return Is::Ended;
                }
                thread::sleep(PAUSE);
            }
        }
        if self.is_to_end() {
            return Is::Ended;
        }
        if self.run.is() == Is::Waiting {
            set(&self.app, &self.run, Is::Starting);
        }
        let (note, input) = match Note::begin(&self.dir, self.run.model, self.folder.path()) {
            Ok(both) => both,
            Err(error) if error.kind() == ErrorKind::ResourceBusy => {
                return Is::failed(
                    "A program for this model is still running. End it in Activity Monitor, then try again.",
                );
            }
            Err(_) => {
                return Is::failed(
                    "Nonlinear couldn't record this start in its data folder. Check available disk \
                     space and try again.",
                );
            }
        };
        if let Door::Here(at) = &self.run.reach.door
            && let Err(why) = is_free(*at)
        {
            note.over();
            return Is::failed(&why);
        }
        let begun = Instant::now();
        let Ok(command) = self.command() else {
            note.over();
            return Is::failed("Couldn’t find the program’s folder. Choose llama-server again.");
        };
        if self.is_to_end()
            || self
                .app
                .upgrade()
                .is_none_or(|app| app.store.work_stopped())
        {
            note.over();
            return Is::Ended;
        }
        let Ok(mut program) = Asked::start(command, Stdio::piped(), Stdio::from(input)) else {
            note.over();
            return Is::failed("The program is there but can't be started. Install it again.");
        };
        self.begun(program.program.id().cast_signed());
        let is_noted = note.has(&mut program).is_ok();
        let mut heard = Lines::of(&mut program, &self.never_shown());
        let mut is_ready = false;
        let mut asked: Option<Instant> = None;
        let mut unknown: Option<Instant> = None;
        let is = loop {
            heard.hear();
            if !is_noted || self.is_to_end() {
                self.asks_to_end(&program, &mut heard);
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
                match self.answers(&mut unknown) {
                    Ok(true) => {
                        is_ready = true;
                        // From now on its lines could be about what somebody wrote.
                        heard.forget();
                        self.took(begun.elapsed());
                        set(&self.app, &self.run, Is::Ready);
                    }
                    Ok(false) => {}
                    Err(why) => break Is::failed(&why),
                }
            }
            thread::sleep(PAUSE);
        };
        // By force now, with everything that it has started.
        drop(program);
        self.begun(0);
        note.over();
        is
    }

    /// Asks it to end, and waits for that as long as it may take.
    fn asks_to_end(&self, program: &Asked, heard: &mut Lines) {
        program.ask_to_end();
        let asked = Instant::now();
        let mut hurries: Option<Instant> = None;
        while !program.has_ended() {
            let app = self.app.upgrade();
            if app.is_none_or(|app| {
                app.store.work_stopped() || app.own.runs.is_over.load(Ordering::SeqCst)
            }) {
                hurries.get_or_insert_with(Instant::now);
            }
            let is_late = asked.elapsed() >= self.line.ends_in.max(GRACE)
                || hurries.is_some_and(|since| since.elapsed() >= GRACE);
            if is_late {
                break;
            }
            heard.hear();
            thread::sleep(PAUSE);
        }
    }

    /// What a line of the program mustn't show, and what stands there instead: its key, and
    /// where the model, the program and the owner's home folder are. A name with a space in it
    /// is found only this way.
    fn never_shown(&self) -> Vec<(String, String)> {
        let mut all = Vec::new();
        if let Some(key) = &self.run.reach.key {
            let key = String::from_utf8_lossy(key.open()).into_owned();
            all.push((key, "(the key)".to_owned()));
        }
        let args = self.line.args.iter().map(|word| word.to_string_lossy());
        // Such as `/a/b`, `--dir=/a/b` or `unix:/a/b`. Not `somebody/a-model`, which is no path.
        let args = args.filter_map(|word| {
            let at = word.find('/')?;
            let is_path = at == 0 || word[..at].ends_with(['=', ':']);
            is_path.then(|| word[at..].to_owned())
        });
        let program = self.line.program.to_string_lossy().into_owned();
        let mut paths: Vec<String> = args.chain([program]).collect();
        // One can be the beginning of another one.
        paths.sort_by_key(|path| std::cmp::Reverse(path.len()));
        all.extend(paths.into_iter().map(|path| {
            let last = shortened(&path);
            (path, last)
        }));
        let app = self.app.upgrade();
        if let Some(places) = app.as_ref().and_then(|app| app.settings.places.as_ref()) {
            all.push((places.home.to_string_lossy().into_owned(), "~".into()));
        }
        all.retain(|(text, _)| text.len() > 1);
        all
    }

    fn why_it_ended(&self, was_ready: bool, heard: &mut Lines) -> Is {
        if was_ready {
            return Is::failed(
                "The model stopped automatically. Your next message will restart it.",
            );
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

    /// Whether it is there. A program that is still loading is asked again.
    /// `unknown`: since when somebody answers and nobody can say who.
    fn answers(&self, unknown: &mut Option<Instant>) -> Result<bool, String> {
        let ready = self.engine.ours().map_or("/", Started::ready);
        let port = match &self.run.reach.door {
            Door::Here(at) => at.port().to_string(),
            Door::Socket(_) => String::new(),
        };
        // In between, what the program prints is read.
        match reach::ready(&self.run.reach, ready, SAYS_WHO / 6, PATIENCE, || {
            self.is_to_end()
        }) {
            Ok(is_ready) => Ok(is_ready),
            Err(NoReach::NotSaid) => {
                let since = unknown.get_or_insert_with(Instant::now);
                if since.elapsed() < SAYS_WHO {
                    return Ok(false);
                }
                Err(format!(
                    "This Mac didn't say which program answers at port {port}, so nothing was \
                     sent to it. Start the model again, or set no port for it."
                ))
            }
            Err(NoReach::SomebodyElse) => Err(format!(
                "Another program took port {port} while this model started. It got nothing. \
                     Set another port for this model, or none."
            )),
            Err(NoReach::NotThere | NoReach::BrokeOff) => Ok(false),
        }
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

    fn command(&self) -> io::Result<Command> {
        let mut command = prepare(&self.line, self.engine.kind(), &self.run.with.0)?;
        command.args(&self.line.args);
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
        Ok(command)
    }
}

fn prepare(
    line: &StartLine,
    kind: nonlinear_wire::EngineKind,
    start: &Tuning,
) -> io::Result<Command> {
    let mut command = if cfg!(target_os = "macos")
        && kind == nonlinear_wire::EngineKind::LlamaCpp
        && !start.0.get("outside").is_some_and(|value| value == true)
    {
        let mut command = waiting(Path::new("/usr/bin/sandbox-exec"));
        command.args(super::llama::confine(line)?);
        command
    } else {
        waiting(&line.program)
    };
    command.env_clear();
    for name in PASSED_ON {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    Ok(command)
}

fn set(app: &Weak<App>, run: &Run, is: Is) {
    let refresh = is.is_over() || is == Is::Starting;
    run.is.send_replace(is);
    if let Some(app) = app.upgrade() {
        if refresh {
            // The picker shows the wait and the settings for the next start.
            app.talks.look_again();
        }
        app.live.name(Part::Chats);
    }
}

/// Whether a program can be started that listens there, or why not. One that listens already
/// would pass for the one that we start.
fn is_free(at: SocketAddr) -> Result<(), String> {
    let (ip, port) = (at.ip(), at.port());
    // It only takes the address, and doesn't listen: the Mac's firewall would ask about that.
    let taken = match ip {
        IpAddr::V4(_) => TcpSocket::new_v4(),
        IpAddr::V6(_) => TcpSocket::new_v6(),
    };
    if let Err(error) = taken.and_then(|socket| socket.bind(SocketAddr::new(ip, 0)))
        && error.kind() == ErrorKind::AddrNotAvailable
    {
        return Err(format!(
            "This Mac doesn't have the address {ip} right now. Set another one for this model, or \
             none."
        ));
    }
    match TcpStream::connect_timeout(&at, PATIENCE) {
        Ok(_) => Err(format!(
            "Another program is using port {port}. Choose another port for this model or leave it blank."
        )),
        Err(_) => Ok(()),
    }
}

/// A path down to its last name.
fn shortened(path: &str) -> String {
    let last = path.trim_end_matches('/').rsplit('/').next();
    format!("…/{}", last.unwrap_or_default())
}

/// A line with every path in it shortened, also one that nobody here knows. An address on the
/// web stays as it is.
fn without_paths(line: &str) -> String {
    let ends = |c: char| c.is_whitespace() || "\"'`=(),;<>[]{}|:".contains(c);
    let mut all = String::new();
    let mut before = "";
    for piece in line.split_inclusive(ends) {
        let word = piece.trim_end_matches(ends);
        let is_web = word.starts_with("//") && before.ends_with(':') && before != "file:";
        let is_path = word.starts_with('/') || word.starts_with("~/");
        if is_path && !is_web && word.matches('/').count() > 1 {
            all.push_str(&shortened(word));
            all.push_str(&piece[word.len()..]);
        } else {
            all.push_str(piece);
        }
        before = piece;
    }
    all
}

/// The last lines that a program printed.
struct Lines {
    from: Vec<Box<dyn Read>>,
    /// What came of a line that isn't whole yet, one for each of those.
    begun: Vec<Vec<u8>>,
    lines: VecDeque<String>,
    is_kept: bool,
    never_shown: Vec<(String, String)>,
}

impl Lines {
    fn of(program: &mut Asked, never_shown: &[(String, String)]) -> Lines {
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

    /// Takes what there is, but not without end, and says whether more can come. It is asked
    /// again soon, or the program would wait for room.
    fn hear(&mut self) -> bool {
        let mut can_come = false;
        let mut piece = [0; 16 * 1024];
        for nth in 0..self.from.len() {
            let mut took = 0;
            loop {
                if took >= AT_A_TIME {
                    can_come = true;
                    break;
                }
                match self.from[nth].read(&mut piece) {
                    Ok(0) => break,
                    Ok(count) => {
                        took += count;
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
        let text = without_paths(&text);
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

/// While the pipe is its input, the shell holds the locked note on its output. Then
/// the note becomes its input and both kinds of lines go to the same reader. Only the
/// fixed script is read as shell code. The program and its arguments are separate words.
fn waiting(program: &Path) -> Command {
    let mut command = Command::new("/bin/sh");
    command
        .args(["-c", r#"read -r go && exec "$@" <&1 >&2"#, "sh"])
        .arg(program);
    command
}

/// The socket folder, process number and beginning, one per line.
pub(crate) struct Note {
    path: PathBuf,
    file: File,
}

impl Note {
    /// Gives back the same open file once more, as the program's standard input.
    pub(crate) fn begin(dir: &Path, model: i64, folder: &Path) -> io::Result<(Note, File)> {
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
        if folder.as_os_str().as_encoded_bytes().contains(&b'\n') {
            return Err(ErrorKind::InvalidInput.into());
        }
        writeln!(file, "{}", folder.display())?;
        // The lock belongs to the open file, and this is the same one.
        let input = file.try_clone()?;
        Ok((Note { path, file }, input))
    }

    pub(crate) fn record(&self, program: &Asked) -> io::Result<()> {
        let process = Process::find(program.program.id()).ok_or(ErrorKind::NotFound)?;
        writeln!(&self.file, "{}\n{}", process.pid, process.began)?;
        self.file.sync_data()
    }

    fn has(&self, program: &mut Asked) -> io::Result<()> {
        self.record(program)?;
        let mut pipe = program.program.stdin.take().ok_or(ErrorKind::BrokenPipe)?;
        pipe.write_all(b"go\n")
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
        if end_leftover(&note.path(), Process::find_all, group_has_note).is_err() {
            log.line(
                "A local model’s program may still be running from an earlier session. If your Mac \
                 is low on memory, quit the program in Activity Monitor.",
            );
        }
    }
}

/// On a Mac that has far too much to do an answer can come too late. What stays then is a whole
/// model in its memory, so nobody takes silence for a no: it is asked again.
fn asked_again<T>(ask: impl FnMut() -> Option<T>) -> Option<T> {
    iter::repeat_with(ask).take(ASKS).flatten().next()
}

pub(crate) const FINDING_FOLDER: &str = "nonlinear-finding-";
pub(crate) const FINDING_RANDOM: usize = 32;

fn end_leftover(
    path: &Path,
    mut find: impl FnMut(&[u32]) -> Option<Vec<Process>>,
    mut has_note: impl FnMut(Pid, &Path) -> Option<bool>,
) -> io::Result<()> {
    let mut file = open(path, false)?;
    let mut text = String::new();
    Read::by_ref(&mut file)
        .take(4096)
        .read_to_string(&mut text)?;
    let mut lines = text.lines();
    let folder = lines.next().map(PathBuf::from);
    if is_held(&file)? {
        let pid = lines.next().and_then(|pid| pid.parse::<i32>().ok());
        let pid = pid.filter(|pid| *pid > 1).and_then(Pid::from_raw);
        let began = lines.next();
        // A shell that never got the word to start lets go as the pipe closes.
        if let (Some(pid), Some(began), None) = (pid, began, lines.next()) {
            // A group keeps its number while any member stays. But it can
            // disappear between signals while a child elsewhere keeps the lock.
            // Check the group still has the note before each signal.
            let mut send = |signal| -> io::Result<()> {
                let number = pid.as_raw_pid().cast_unsigned();
                match asked_again(|| find(&[number])).as_deref() {
                    Some([leader]) if leader.began == began => {}
                    Some([]) => {}
                    _ => return Err(ErrorKind::InvalidData.into()),
                }
                if asked_again(|| has_note(pid, path)) != Some(true) {
                    return Err(ErrorKind::InvalidData.into());
                }
                let _ = kill_process_group(pid, signal);
                Ok(())
            };
            send(Signal::TERM)?;
            if !is_free_soon(&file)? {
                send(Signal::KILL)?;
                if !is_free_soon(&file)? {
                    return Err(ErrorKind::TimedOut.into());
                }
            }
        } else if !is_free_soon(&file)? {
            return Err(ErrorKind::InvalidData.into());
        }
    }
    // Only the search worker records a private scratch directory here.
    // Never follow a note to a user folder or a symlink.
    if path.file_name().is_some_and(|name| name == "-1")
        && let Some(dir) = &folder
        && dir
            .file_name()
            .and_then(|n| n.to_str())
            .and_then(|n| n.strip_prefix(FINDING_FOLDER))
            .is_some_and(|random| {
                random.len() == FINDING_RANDOM && random.bytes().all(|b| b.is_ascii_alphanumeric())
            })
        && dir.parent().is_some_and(|p| {
            std::env::temp_dir()
                .canonicalize()
                .is_ok_and(|temp| temp == p)
        })
        && dir.symlink_metadata().is_ok_and(|m| m.is_dir())
    {
        fs::remove_dir_all(dir)?;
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

#[cfg(test)]
#[path = "run_tests.rs"]
mod run_tests;
