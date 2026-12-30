//! The companion of a program that `non run` started. It says that the program still
//! runs, and says so when it has ended.
//!
//! `non run` becomes the program. So this has to be a process of its own, and one that
//! the program doesn't notice: it isn't its child, or a program that waits for all of
//! its children would wait for ever. It has no terminal and isn't in the program's
//! group, so nothing that is sent to the program reaches it, and no terminal asks about
//! it when it is closed. And it has nothing open that the program has.
//!
//! Its surroundings are empty, so it can't find the data folder as `non run` did: the
//! copy that comes with the app goes by the home folder, and without one that is named
//! it would take the one of the account. So `non run` hands the folder that it found to
//! both processes, and one that isn't told where to look does nothing.

use std::env;
use std::ffi::OsString;
use std::fs::{self, DirEntry};
use std::io::{self, Read, Write};
use std::os::fd::RawFd;
use std::panic;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

use nix::unistd::{close, setsid};
use nonlinear_wire::{FolderId, NameCounts, Op, Place, Process, Report, RunsWith, SettingsOf};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::client::{Client, ClientError, RunCrew, WAIT, named_home};
use crate::hook::within;
use crate::new_folder::InFile;
use crate::output::{To, What, print};

/// Nobody types this. It begins with a character that no command has.
pub(crate) const NAME: &str = "_follow";

/// The word that has a first process start the companion and end, so that the
/// companion is nobody's child.
const APART: &str = "apart";

/// How often it says that the program runs.
const EVERY: Duration = Duration::from_secs(60);

/// How long the companion may take until it follows the program.
const READY: Duration = Duration::from_secs(3);

/// How long an answer may take. Nobody waits for it.
const PATIENCE: Duration = Duration::from_secs(10);

/// How long it may take all in all when `non run` says itself that a run is over: finding
/// the server, signing in, and the answer. The program waits for that. If nobody hears it,
/// the server notices by itself that nothing more is heard of the run.
const OVER: Duration = Duration::from_secs(1);

/// What it has to know.
#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct Follow {
    /// A key is good only for the data folder it came from.
    pub(crate) folder: Option<FolderId>,
    /// Passed only on the pipe with the place. Never look up a new owner of the old name.
    pub(crate) key: Option<String>,
    /// A run can know its number before its key file is there.
    pub(crate) crew: Option<RunCrew>,
    /// Where the run is, and what it is called.
    pub(crate) place: Place,
    /// Whether `non run` could sign on. If not, this does once it can.
    pub(crate) signed_on: bool,
    /// The name is from the file of a folder, and the owner hadn't said yet that it counts there.
    /// Until they have, there is no key and no data folder for it, and nobody is signed on. It
    /// stays here until this has signed on, so that each try asks again: Nonlinear can go back to
    /// a backup before that, and what the owner has said is that of the backup then.
    #[serde(default)]
    pub(crate) waits_for: Option<InFile>,
    /// With which model the program was started, if that was said.
    pub(crate) with: Option<RunsWith>,
    /// How often it says that the program runs, in milliseconds.
    every: u64,
}

impl Follow {
    pub(crate) fn new(place: &Place) -> Follow {
        Follow {
            folder: None,
            key: None,
            crew: None,
            place: place.clone(),
            signed_on: false,
            waits_for: None,
            with: None,
            every: u64::try_from(EVERY.as_millis()).unwrap_or(60_000),
        }
    }

    /// Starts a companion for the process `pid`, which looks in the data folder `home`,
    /// and says whether it follows it.
    pub(crate) fn start(&self, pid: u32, home: &Path) -> bool {
        if cfg!(debug_assertions) && env::var_os("NON_TEST_NO_FOLLOW").is_some() {
            return false;
        }
        let Ok(what) = serde_json::to_vec(self) else {
            return false;
        };
        let words = [APART, &pid.to_string()];
        env::current_exe()
            .and_then(|this| start(&this, &words, &what, Stdio::null(), home))
            .and_then(|mut child| child.wait())
            .is_ok_and(|status| status.success())
    }

    /// For when there is no companion that could say it. The program waits for this, so
    /// it has about a second for all of it, whatever the server does. What is still under
    /// way after that ends when `non run` becomes the program.
    pub(crate) fn say_that_it_is_over(&self, home: &Path) {
        let (mut this, client) = (self.clone(), Client::hurried(home.into(), OVER));
        let over = Op::Run(Report::Ended);
        let _ = within(OVER, move || this.say_to(client, over, Duration::ZERO));
    }

    /// Says something as the companion, and whether that got through. It looks only
    /// where it was told to.
    fn say(&mut self, op: Op, wait: Duration) -> Result<(), ClientError> {
        // A new one each time. The server can have been started anew since.
        let Some(home) = named_home() else {
            return Err(ClientError::NotRunning);
        };
        self.say_to(Client::hurried(home, PATIENCE), op, wait)
            .map(drop)
    }

    /// The same, for what has an answer.
    fn asks(&mut self, op: Op) -> Result<Value, ClientError> {
        let home = named_home().ok_or(ClientError::NotRunning)?;
        self.say_to(Client::hurried(home, PATIENCE), op, Duration::ZERO)
    }

    fn say_to(&mut self, mut client: Client, op: Op, wait: Duration) -> Result<Value, ClientError> {
        // Only the launcher can look up a key by name. By now that name may be taken.
        if self.key.is_none()
            && let Some(crew) = &self.crew
        {
            client.folder = Some(crew.0);
            client.bind(crew.clone());
            self.key = client.local_crew_key(&crew.2)?;
            self.folder = client.folder;
        }
        client.run_key = Some(self.key.clone().ok_or(ClientError::NotRunning)?);
        client.folder = self.folder;
        let mut place = self.place.clone();
        if matches!(op, Op::SignOn { .. }) {
            // The launcher may have learned the account before sign-on timed out.
            place.settings.get_or_insert(SettingsOf::Usual);
            client.with.clone_from(&self.with);
        } else {
            // A report from a revoked key names just the run.
            place.settings = None;
        }
        let answer = client.call_with_notice(&place, op, wait, false);
        if client.knows_no_with {
            self.with = None;
        }
        answer.map(|answer| answer.ok)
    }

    /// Looks which process the program is, and tells the server until that is noted. Then it
    /// can find out by itself when the program has ended, also if nobody could say so. On its
    /// own, because on a busy computer the look can take a while, and the end mustn't wait for
    /// it. It goes with this process.
    fn says_which_process(&self, pid: u32, has_ended: &Arc<AtomicBool>) {
        let (mut this, has_ended) = (self.clone(), Arc::clone(has_ended));
        let every = Duration::from_millis(self.every);
        let work = move || {
            let mut has_said = false;
            // Soon at first: a computer that stood still for a moment can answer again by then.
            let mut pause = every.min(Duration::from_secs(1));
            loop {
                let is_kept_from_it =
                    cfg!(debug_assertions) && env::var_os("NON_TEST_NO_PROCESS").is_some();
                let there = (!is_kept_from_it).then(|| Process::find_all(&[pid]));
                let Some(process) = which_one(there.flatten()) else {
                    return;
                };
                // Its number can be another one's by now.
                if has_ended.load(Ordering::SeqCst) {
                    return;
                }
                // That nobody can say it is said once.
                if process.is_some() || !has_said {
                    let answer = this.asks(Op::RunsAs { process });
                    has_said |= answer.is_ok();
                    if answer.is_ok_and(|ok| ok == true) {
                        return;
                    }
                }
                thread::sleep(pause);
                pause = every.min(2 * pause);
            }
        };
        // If it can't begin, the server goes by what the companion says every minute.
        let _ = thread::Builder::new().spawn(work);
    }

    /// Goes on until the program has ended.
    fn until_the_end(mut self, program: &Program, pid: u32) {
        let every = Duration::from_millis(self.every);
        let has_ended = Arc::default();
        if self.signed_on {
            self.says_which_process(pid, &has_ended);
        }
        while !program.has_ended_within(every) {
            if self.signed_on {
                let _ = self.say(Op::Run(Report::Running), Duration::ZERO);
                continue;
            }
            if !self.may_sign_on() {
                continue;
            }
            let on = Op::SignOn {
                hooked: false,
                wrapped: true,
                take_over: false,
            };
            // If another run is there, the agent is told so by whatever it asks for.
            self.signed_on = match self.say(on, Duration::ZERO) {
                Ok(()) => true,
                Err(ClientError::Refused(no)) => no.stand_down.is_some(),
                Err(_) => false,
            };
            if self.signed_on {
                self.waits_for = None;
                self.says_which_process(pid, &has_ended);
            }
        }
        has_ended.store(true, Ordering::SeqCst);
        // The yes can have come since the last look, and the program's own hooks have signed on.
        if self.may_sign_on() {
            // Not for longer: the owner may have closed Nonlinear for the night. At its next start
            // it looks by itself which programs are still there.
            let _ = self.say(Op::Run(Report::Ended), WAIT);
        }
    }

    /// Whether anything keeps it from signing on. If the owner had to say yes to the name first,
    /// this looks whether they have. Then the key is looked up here, because the launcher had no
    /// right to it.
    fn may_sign_on(&mut self) -> bool {
        let Some(file) = &self.waits_for else {
            return true;
        };
        let Some((key, folder)) = self.key_after_a_yes(file) else {
            self.key = None;
            self.folder = None;
            return false;
        };
        self.key = Some(key);
        self.folder = folder;
        true
    }

    fn key_after_a_yes(&self, file: &InFile) -> Option<(String, Option<FolderId>)> {
        // Whichever data folder is there by now: its own yes counts, and its own key.
        let mut client = Client::hurried(named_home()?, PATIENCE);
        client.sign_in(None, Duration::ZERO).ok()?;
        if file.counts(&mut client, &self.place).ok()? != NameCounts::Yes {
            return None;
        }
        client.sign_in(Some(&file.name), Duration::ZERO).ok()?;
        Some((client.signed_key()?, client.folder))
    }
}

/// What there is to say after a look at the one process of a program: which one it is, or that
/// nobody can say. Nothing at all if it isn't there: then the program has ended, and that is
/// said in a moment.
fn which_one(there: Option<Vec<Process>>) -> Option<Option<Process>> {
    match there {
        Some(there) => there.into_iter().next().map(Some),
        None => Some(None),
    }
}

/// Starts a program, which is this one, with these words, apart from whatever is around
/// it. The environment stays behind, with every key in it. All that it gets is the data
/// folder, as a whole path: it starts in another folder, where a part of one would lead
/// somewhere else.
fn start(
    program: &Path,
    words: &[&str],
    what: &[u8],
    out: Stdio,
    home: &Path,
) -> io::Result<Child> {
    let mut command = Command::new(program);
    command
        .arg(NAME)
        .args(words)
        .env_clear()
        .env("NONLINEAR_HOME", home);
    let mut child = command
        // So that it keeps no disk from being taken out.
        .current_dir("/")
        .stdin(Stdio::piped())
        .stdout(out)
        .stderr(Stdio::null())
        .spawn()?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(what)?;
    }
    Ok(child)
}

/// Runs either of the two processes. Nobody sees what comes of it.
pub(crate) fn run(given: &[OsString]) -> u8 {
    panic::set_hook(Box::new(|_| {}));
    let_go();
    let words: Vec<&str> = given.iter().filter_map(|word| word.to_str()).collect();
    let done = match words.as_slice() {
        [APART, pid] => apart(pid),
        [pid] => follow(pid),
        _ => None,
    };
    u8::from(done.is_none())
}

/// Lets go of what this got from whoever started it: the terminal, the group, and what
/// is open beside the three usual ones. Somebody may be waiting until nobody has it any
/// more. This comes first, before anything here is open.
fn let_go() {
    // This only fails for the first of a group, and nobody makes this one that.
    let _ = setsid();
    let numbers = |entry: DirEntry| entry.file_name().to_str()?.parse().ok();
    let open: Vec<RawFd> = fs::read_dir("/dev/fd")
        .map(|all| all.flatten().filter_map(numbers).collect())
        .unwrap_or_default();
    for one in open.into_iter().filter(|one| *one > 2) {
        // The one that was for looking is closed already.
        let _ = close(one);
    }
}

/// Starts the companion, waits until it follows the program, and leaves it alone.
fn apart(pid: &str) -> Option<()> {
    // What `non run` handed over, and nothing that this would find by itself.
    let home = named_home()?;
    let mut what = Vec::new();
    io::stdin().read_to_end(&mut what).ok()?;
    let this = env::current_exe().ok()?;
    let mut child = start(&this, &[pid], &what, Stdio::piped(), &home).ok()?;
    let mut said = child.stdout.take()?;
    let mut one = [0];
    let ready = within(READY, move || said.read_exact(&mut one).is_ok());
    if ready != Some(true) {
        let _ = child.kill();
        return None;
    }
    Some(())
}

fn follow(pid: &str) -> Option<()> {
    // Without a folder to look in it could tell nobody anything.
    named_home()?;
    let follow: Follow = serde_json::from_reader(io::stdin().lock()).ok()?;
    let pid: u32 = pid.parse().ok()?;
    let program = Program::find(i32::try_from(pid).ok()?)?;
    print(To::Output, What::Text("ready"));
    follow.until_the_end(&program, pid);
    Some(())
}

/// A program that is running, whoever started it.
struct Program {
    #[cfg(target_os = "macos")]
    news: nix::sys::event::Kqueue,
    #[cfg(target_os = "linux")]
    pidfd: std::os::fd::OwnedFd,
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    pid: nix::unistd::Pid,
}

#[cfg(target_os = "macos")]
impl Program {
    /// Has the system say when it ends. Its number can belong to another one by then,
    /// so looking for that now and again wouldn't do.
    fn find(pid: i32) -> Option<Program> {
        use nix::sys::event::{EvFlags, EventFilter, FilterFlag, KEvent, Kqueue};
        use nix::unistd::Pid;
        let ends = KEvent::new(
            usize::try_from(Pid::from_raw(pid).as_raw()).ok()?,
            EventFilter::EVFILT_PROC,
            EvFlags::EV_ADD | EvFlags::EV_ONESHOT,
            FilterFlag::NOTE_EXIT,
            0,
            0,
        );
        let news = Kqueue::new().ok()?;
        news.kevent(&[ends], &mut [], None).ok()?;
        Some(Program { news })
    }

    /// Waits for the end, but no longer than this.
    fn has_ended_within(&self, most: Duration) -> bool {
        use nix::errno::Errno;
        use nix::libc::timespec;
        use nix::sys::event::{EvFlags, EventFilter, FilterFlag, KEvent};
        let nothing = KEvent::new(
            0,
            EventFilter::EVFILT_PROC,
            EvFlags::empty(),
            FilterFlag::empty(),
            0,
            0,
        );
        let most = timespec {
            tv_sec: most.as_secs().try_into().unwrap_or(60),
            tv_nsec: most.subsec_nanos().into(),
        };
        match self.news.kevent(&[], &mut [nothing], Some(most)) {
            Ok(events) => events > 0,
            // It was woken up for something else.
            Err(Errno::EINTR) => false,
            // Nothing can be heard any more. Then it is better to say that the program
            // has ended than to say for ever that it runs.
            Err(_) => true,
        }
    }
}

#[cfg(target_os = "linux")]
impl Program {
    /// Has the system say when it ends, by a handle to this process itself so another one
    /// with the same number later doesn't pass for it, and before anybody waits on it.
    fn find(pid: i32) -> Option<Program> {
        use rustix::process::{Pid, PidfdFlags, pidfd_open};
        let pid = Pid::from_raw(pid)?;
        let pidfd = pidfd_open(pid, PidfdFlags::empty()).ok()?;
        Some(Program { pidfd })
    }

    /// Waits for the end, but no longer than this.
    fn has_ended_within(&self, most: Duration) -> bool {
        use rustix::event::{PollFd, PollFlags, Timespec, poll};
        use rustix::io::Errno;
        let mut fds = [PollFd::new(&self.pidfd, PollFlags::IN)];
        let most = Timespec {
            tv_sec: most.as_secs().try_into().unwrap_or(60),
            tv_nsec: most.subsec_nanos().into(),
        };
        match poll(&mut fds, Some(&most)) {
            Ok(0) => false,
            Ok(_) => true,
            // It was woken up for something else.
            Err(Errno::INTR) => false,
            // Nothing can be heard any more. Then it is better to say that the program
            // has ended than to say for ever that it runs.
            Err(_) => true,
        }
    }
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
impl Program {
    fn find(pid: i32) -> Option<Program> {
        let program = Program {
            pid: nix::unistd::Pid::from_raw(pid),
        };
        program.is_there().then_some(program)
    }

    fn is_there(&self) -> bool {
        nix::sys::signal::kill(self.pid, None) != Err(nix::errno::Errno::ESRCH)
    }

    fn has_ended_within(&self, most: Duration) -> bool {
        let until = std::time::Instant::now() + most;
        while self.is_there() {
            let left = until.saturating_duration_since(std::time::Instant::now());
            if left.is_zero() {
                return false;
            }
            std::thread::sleep(left.min(Duration::from_millis(200)));
        }
        true
    }
}

#[cfg(test)]
#[path = "follow_tests.rs"]
mod follow_tests;
