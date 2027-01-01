//! Which program has a file or the other end of a connection inside this Mac.
//!
//! A port belongs to whoever takes it first, and one that listens at a single address gets
//! what another one would get that listens at all of them. So before a word goes out, this
//! looks at the connection itself, once it is open: whoever has its other end is whoever
//! hears it. It can't change hands after that.
//!
//! A Mac says it through its own `lsof` (`man lsof`: `-i` with an address, `-F` for output that
//! a program reads), and Linux in `/proc` (`man 5 proc`).

use std::fs;
use std::net::{IpAddr, SocketAddr};
use std::path::Path;
use std::process::Command;
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use rustix::process::{Pid, getpgid};

use crate::programs::ask;

/// A busy Mac can take seconds for it.
const PATIENCE: Duration = Duration::from_secs(10);

/// The server has the file open throughout this question. No answer,
/// an incomplete answer, or even an empty list cannot establish that
/// everybody else closed it. Ask for process numbers only.
#[cfg(target_os = "macos")]
pub(crate) fn only_our_handle(program: &Path, path: &Path) -> bool {
    let mut command = Command::new(program);
    command
        .args(["-nP", "-w", "-Fp", "--"])
        .arg(path)
        .env_clear();
    // A hanging network disk can hold up lsof even for a local file,
    // including while it exits. After ten seconds treat the copy as in use.
    let Some(Ok(said)) = nonlinear_core::ask_disk_for(program, PATIENCE, move || {
        ask(command, PATIENCE, &AtomicBool::new(false))
    }) else {
        return false;
    };
    // Even with -Fp, some versions include each open file descriptor
    // after its process. No second process or unknown record is safe.
    let mut records = said.out.lines();
    let ours = format!("p{}", std::process::id());
    said.code == Some(0)
        && said.err.is_empty()
        && records.next() == Some(ours.as_str())
        && records.all(|line| {
            line.strip_prefix('f')
                .is_some_and(|fd| fd.parse::<u32>().is_ok())
        })
}

/// A child can keep the note open after its group's leader has gone. Nothing if the Mac gave no
/// answer in time: that is no word about it, and never a no.
pub(super) fn group_has_note(group: Pid, path: &Path) -> Option<bool> {
    // We opened the note to read it. Our own group can never be evidence.
    if !getpgid(None).is_ok_and(|ours| ours != group) {
        return Some(false);
    }
    if cfg!(target_os = "linux") {
        return Some(group_has_note_in(Path::new("/proc"), group, path));
    }
    // lsof -a asks for both the group and the file. Only the numbers come back.
    let mut command = Command::new("/usr/sbin/lsof");
    command
        .args(["-nP", "-w", "-a", "-Fp"])
        .arg(format!("-g{}", group.as_raw_pid()))
        .arg("--")
        .arg(path)
        .env_clear();
    let said = ask(command, PATIENCE, &AtomicBool::new(false)).ok()?;
    Some(said.code == Some(0) && said.out.starts_with('p'))
}

fn group_has_note_in(proc: &Path, group: Pid, path: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    let (Ok(all), Ok(note)) = (fs::read_dir(proc), path.metadata()) else {
        return false;
    };
    all.flatten().any(|one| {
        let Some(pid) = one
            .file_name()
            .to_str()
            .and_then(|name| name.parse().ok())
            .and_then(Pid::from_raw)
        else {
            return false;
        };
        // A child can keep the note on another descriptor and replace its input.
        let Ok(open) = fs::read_dir(one.path().join("fd")) else {
            return false;
        };
        let mut open = open.flatten();
        let has_note = open.any(|fd| {
            fd.path()
                .metadata()
                .is_ok_and(|file| (file.dev(), file.ino()) == (note.dev(), note.ino()))
        });
        // Only now: the kernel's own threads stand there too, in group 0, and `getpgid` has
        // no answer for that.
        has_note && getpgid(Some(pid)) == Ok(group)
    })
}

/// The Mac's existing lsof check also gives the user, name and listening
/// address. A shared port or an incomplete answer is not proof of identity.
pub(super) fn listener(at: SocketAddr) -> Option<(nonlinear_wire::Process, String, bool)> {
    if !cfg!(target_os = "macos") || !at.ip().is_loopback() {
        return None;
    }
    let mut command = Command::new("/usr/sbin/lsof");
    command
        .args(["-b", "-nP", "-w", "-a", "-sTCP:LISTEN", "-Fpcun"])
        .arg(format!("-iTCP:{}", at.port()))
        .env_clear();
    let said = ask(command, PATIENCE, &AtomicBool::new(false)).ok()?;
    if said.code != Some(0) {
        return None;
    }
    let (pid, name, exposed) =
        unique_listener(&said.out, at, nix::unistd::Uid::current().as_raw())?;
    if pid == std::process::id() {
        return None;
    }
    Some((nonlinear_wire::Process::find(pid)?, name, exposed))
}

fn unique_listener(text: &str, at: SocketAddr, user: u32) -> Option<(u32, String, bool)> {
    let (mut pid, mut uid, mut name) = (None, None, None);
    let mut exposed = false;
    let mut matches = false;
    for line in text.lines() {
        if let Some(value) = line.strip_prefix('p') {
            if pid.is_some() {
                return None;
            }
            pid = Some(value.parse().ok()?);
        } else if let Some(value) = line.strip_prefix('u') {
            uid = Some(value.parse::<u32>().ok()?);
        } else if let Some(value) = line.strip_prefix('c') {
            if value.is_empty() || !value.chars().all(super::splash_options::shows_itself) {
                return None;
            }
            name = Some(value.to_owned());
        } else if let Some(value) = line.strip_prefix('n') {
            let wildcard = value == format!("*:{}", at.port());
            matches |= wildcard || value == at.to_string();
            exposed |= wildcard
                || !value
                    .parse::<SocketAddr>()
                    .is_ok_and(|addr| addr.ip().is_loopback());
        }
    }
    (matches && uid? == user).then_some((pid?, name?, exposed))
}

/// A process that has it open.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Has {
    pub pid: i32,
    /// The process that started it.
    pub parent: i32,
}

/// `ours` is our end and `theirs` the other one. An empty list: nobody has taken the connection
/// yet, or a program of another user has it. Nothing: this computer didn't say. It waits for
/// another program, so not where something asynchronous runs.
pub fn has_the_other_end(ours: SocketAddr, theirs: SocketAddr) -> Option<Vec<Has>> {
    if cfg!(target_os = "linux") {
        return in_proc(Path::new("/proc"), ours, theirs);
    }
    let mut command = Command::new("/usr/sbin/lsof");
    // No names for numbers, no warnings, and nothing that could wait for a disk that is away.
    command
        .args(["-nP", "-w", "-b", "-F", "pRn"])
        .arg(format!("-iTCP@{ours}"))
        .env_clear();
    // It ends with 1 if there is nothing, too.
    let said = ask(command, PATIENCE, &AtomicBool::new(false)).ok()?;
    Some(in_lsof(&said.out, ours, theirs))
}

/// One line for each process, its parent and each of its connections, by their first letter.
fn in_lsof(said: &str, ours: SocketAddr, theirs: SocketAddr) -> Vec<Has> {
    // As that end names it: from there to here.
    let named = format!("{theirs}->{ours}");
    let (mut pid, mut parent) = (0, 0);
    let mut all = Vec::new();
    for line in said.lines() {
        if let Some(number) = line.strip_prefix('p') {
            (pid, parent) = (number.parse().unwrap_or(0), 0);
        } else if let Some(number) = line.strip_prefix('R') {
            parent = number.parse().unwrap_or(0);
        } else if line.strip_prefix('n') == Some(&*named) {
            all.push(Has { pid, parent });
        }
    }
    all
}

fn in_proc(proc: &Path, ours: SocketAddr, theirs: SocketAddr) -> Option<Vec<Has>> {
    let table = if ours.is_ipv4() {
        "net/tcp"
    } else {
        "net/tcp6"
    };
    let table = fs::read_to_string(proc.join(table)).ok()?;
    let (from, to) = (in_hex(theirs), in_hex(ours));
    let number = table.lines().find_map(|line| {
        let words: Vec<&str> = line.split_whitespace().collect();
        // An older connection at the same addresses may still be in TIME_WAIT.
        let is_it = words.get(1) == Some(&&*from)
            && words.get(2) == Some(&&*to)
            && words.get(3) == Some(&"01");
        // Until a program has taken it this is 0, which none has.
        let number = words.get(9).filter(|_| is_it);
        number.map(|number| format!("socket:[{number}]"))
    });
    let Some(number) = number else {
        return Some(Vec::new());
    };
    let mut all = Vec::new();
    for one in fs::read_dir(proc).ok()?.flatten() {
        let Some(pid) = one.file_name().to_str().and_then(|name| name.parse().ok()) else {
            continue;
        };
        // Those of other users can't be read, and those that have just ended neither.
        let Ok(open) = fs::read_dir(one.path().join("fd")) else {
            continue;
        };
        let is_it = |link: fs::DirEntry| {
            fs::read_link(link.path()).is_ok_and(|to| to.as_os_str() == number.as_str())
        };
        if open.flatten().any(is_it) {
            let about = fs::read_to_string(one.path().join("stat")).unwrap_or_default();
            // Behind its name, which can have anything in it: how it is, and its parent.
            let behind = about.rsplit_once(')').map_or("", |(_, behind)| behind);
            let parent = behind.split_whitespace().nth(1);
            let parent = parent.and_then(|parent| parent.parse().ok()).unwrap_or(0);
            all.push(Has { pid, parent });
        }
    }
    Some(all)
}

/// As those tables write an address: each four bytes as one number of this computer's own kind.
fn in_hex(at: SocketAddr) -> String {
    let bytes = match at.ip() {
        IpAddr::V4(ip) => ip.octets().to_vec(),
        IpAddr::V6(ip) => ip.octets().to_vec(),
    };
    let four = |four: &[u8]| {
        let four = four.try_into().unwrap_or_default();
        format!("{:08X}", u32::from_ne_bytes(four))
    };
    let ip: String = bytes.chunks(4).map(four).collect();
    format!("{ip}:{:04X}", at.port())
}

#[cfg(test)]
#[path = "who_tests.rs"]
mod who_tests;
