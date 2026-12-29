//! Which program has the other end of a connection inside this Mac.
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

use crate::programs::ask;

/// A busy Mac can take seconds for it.
const PATIENCE: Duration = Duration::from_secs(10);

/// A process that has it open.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Has {
    pub pid: i32,
    /// The group of processes that it belongs to.
    pub group: i32,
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
        .args(["-nP", "-w", "-b", "-F", "pgn"])
        .arg(format!("-iTCP@{ours}"))
        .env_clear();
    // It ends with 1 if there is nothing, too.
    let said = ask(command, PATIENCE, &AtomicBool::new(false)).ok()?;
    Some(in_lsof(&said.out, ours, theirs))
}

/// One line for each process, its group and each of its connections, by their first letter.
fn in_lsof(said: &str, ours: SocketAddr, theirs: SocketAddr) -> Vec<Has> {
    // As that end names it: from there to here.
    let named = format!("{theirs}->{ours}");
    let (mut pid, mut group) = (0, 0);
    let mut all = Vec::new();
    for line in said.lines() {
        if let Some(number) = line.strip_prefix('p') {
            (pid, group) = (number.parse().unwrap_or(0), 0);
        } else if let Some(number) = line.strip_prefix('g') {
            group = number.parse().unwrap_or(0);
        } else if line.strip_prefix('n') == Some(&*named) {
            all.push(Has { pid, group });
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
        let is_it = words.get(1) == Some(&&*from) && words.get(2) == Some(&&*to);
        // 0 until a program has taken it.
        let number = words.get(9).filter(|number| is_it && **number != "0");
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
            // Behind its name, which can have anything in it: how it is, its parent, its group.
            let behind = about.rsplit_once(')').map_or("", |(_, behind)| behind);
            let group = behind.split_whitespace().nth(2);
            let group = group.and_then(|group| group.parse().ok()).unwrap_or(0);
            all.push(Has { pid, group });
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
