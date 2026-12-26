//! The companion of a program that `non run` started. It says that the program still
//! runs, and says so when it has ended.
//!
//! `non run` becomes the program. So this has to be a process of its own, and one that
//! the program doesn't notice: it isn't its child, or a program that waits for all of
//! its children would wait for ever. It has no terminal and isn't in the program's
//! group, so nothing that is sent to the program reaches it, and no terminal asks about
//! it when it is closed. And it has nothing open that the program has.

use std::env;
use std::ffi::OsString;
use std::fs::{self, DirEntry};
use std::io::{self, Read, Write};
use std::os::fd::RawFd;
use std::panic;
use std::path::{Path, absolute};
use std::process::{Child, Command, Stdio};
use std::time::Duration;

use nix::errno::Errno;
use nix::unistd::{Pid, close, setsid};
use nonlinear_wire::{Op, Place, Report};
use serde::{Deserialize, Serialize};

use crate::client::{Client, ClientError, SignedIn, WAIT, home};
use crate::hook::within;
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

/// What it has to know.
#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct Follow {
    /// The agent's name.
    name: String,
    /// Where the run is, and what it is called.
    place: Place,
    /// Whether `non run` could sign on. If not, this does once it can.
    signed_on: bool,
    /// How often it says that the program runs, in milliseconds.
    every: u64,
}

impl Follow {
    pub(crate) fn new(name: &str, place: &Place, signed_on: bool) -> Follow {
        Follow {
            name: name.into(),
            place: place.clone(),
            signed_on,
            every: u64::try_from(EVERY.as_millis()).unwrap_or(60_000),
        }
    }

    /// Starts a companion for the process `pid`, and says whether it follows it.
    pub(crate) fn start(&self, pid: u32) -> bool {
        let Ok(what) = serde_json::to_vec(self) else {
            return false;
        };
        env::current_exe()
            .and_then(|this| start(&this, &[APART, &pid.to_string()], &what, Stdio::null()))
            .and_then(|mut child| child.wait())
            .is_ok_and(|status| status.success())
    }

    /// For when there is no companion that could say it.
    pub(crate) fn say_that_it_is_over(&self) {
        let _ = self.say(Op::Run(Report::Ended), Duration::ZERO);
    }

    fn client(&self) -> Option<Client> {
        Some(Client::hurried(home().ok()?, PATIENCE))
    }

    /// Says something, and whether that got through.
    fn say(&self, op: Op, wait: Duration) -> Result<(), ClientError> {
        // A new one each time. The server can have been started anew since.
        let Some(mut client) = self.client() else {
            return Err(ClientError::NotRunning);
        };
        if client.sign_in(Some(&self.name), wait)? != SignedIn::Crew {
            return Err(ClientError::NotRunning);
        }
        client.call(&self.place, op, wait).map(drop)
    }

    /// Goes on until the program has ended.
    fn until_the_end(mut self, program: &Program) {
        let every = Duration::from_millis(self.every);
        while !program.has_ended_within(every) {
            if self.signed_on {
                let _ = self.say(Op::Run(Report::Running), Duration::ZERO);
                continue;
            }
            let on = Op::SignOn {
                hooked: false,
                wrapped: true,
                take_over: false,
            };
            // If another run is there, the agent is told so by whatever it asks for.
            self.signed_on = match self.say(on, Duration::ZERO) {
                Ok(()) | Err(ClientError::Refused(_)) => true,
                Err(_) => false,
            };
        }
        let _ = self.say(Op::Run(Report::Ended), WAIT);
    }
}

/// Starts a program, which is this one, with these words, apart from whatever is around
/// it. The environment stays behind, with every key in it.
fn start(program: &Path, words: &[&str], what: &[u8], out: Stdio) -> io::Result<Child> {
    let mut command = Command::new(program);
    command.arg(NAME).args(words).env_clear();
    // It starts in another folder, so a part of a path would lead somewhere else.
    if let Some(home) = env::var_os("NONLINEAR_HOME") {
        command.env("NONLINEAR_HOME", absolute(&home).unwrap_or(home.into()));
    }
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
    let mut what = Vec::new();
    io::stdin().read_to_end(&mut what).ok()?;
    let this = env::current_exe().ok()?;
    let mut child = start(&this, &[pid], &what, Stdio::piped()).ok()?;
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
    let follow: Follow = serde_json::from_reader(io::stdin().lock()).ok()?;
    let program = Program::find(pid.parse().ok()?)?;
    print(To::Output, What::Text("ready"));
    follow.until_the_end(&program);
    Some(())
}

/// A program that is running, whoever started it.
struct Program {
    #[cfg(target_os = "macos")]
    news: nix::sys::event::Kqueue,
    #[cfg(not(target_os = "macos"))]
    pid: Pid,
}

#[cfg(target_os = "macos")]
impl Program {
    /// Has the system say when it ends. Its number can belong to another one by then,
    /// so looking for that now and again wouldn't do.
    fn find(pid: i32) -> Option<Program> {
        use nix::sys::event::{EvFlags, EventFilter, FilterFlag, KEvent, Kqueue};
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

#[cfg(not(target_os = "macos"))]
impl Program {
    fn find(pid: i32) -> Option<Program> {
        let program = Program {
            pid: Pid::from_raw(pid),
        };
        program.is_there().then_some(program)
    }

    fn is_there(&self) -> bool {
        nix::sys::signal::kill(self.pid, None) != Err(Errno::ESRCH)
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
