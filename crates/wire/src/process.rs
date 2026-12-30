//! Which process a program is, so that somebody else can find out later whether it still runs.

use serde::{Deserialize, Serialize};

/// A process of this computer. Its number comes again once it has ended, but then with another
/// beginning.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Process {
    pub pid: u32,
    /// When it began, as the system says it. Only good for comparing. It stays the same when the
    /// process becomes another program.
    pub began: String,
}

impl Process {
    /// The one that has this number now. Nothing if it has ended, or if nobody can tell.
    pub fn find(pid: u32) -> Option<Process> {
        let found = Process::find_all(&[pid])?;
        found.into_iter().find(|process| process.pid == pid)
    }

    /// Those of these numbers that run now. Nothing if the system doesn't say: that is no word
    /// about any of them. One that has ended, and whose end nobody has asked for yet, runs no
    /// more.
    pub fn find_all(pids: &[u32]) -> Option<Vec<Process>> {
        there(pids)
    }
}

#[cfg(target_os = "linux")]
fn there(pids: &[u32]) -> Option<Vec<Process>> {
    use std::fs;
    use std::io::ErrorKind;
    // The beginning counts from when the computer was started.
    let boot = fs::read_to_string("/proc/sys/kernel/random/boot_id").ok()?;
    let of = |pid: &str| match fs::read_to_string(format!("/proc/{pid}/stat")) {
        Ok(said) => {
            // The name in front is in brackets, and can have anything in it.
            let (_, rest) = said.rsplit_once(')')?;
            let mut rest = rest.split_whitespace();
            let state = rest.next()?;
            // The 22nd of all, and the state is the 3rd.
            let ticks = rest.nth(18)?;
            let ended = state.starts_with(['Z', 'X', 'x']);
            Some((!ended).then(|| format!("{} {ticks}", boot.trim())))
        }
        Err(error) if error.kind() == ErrorKind::NotFound => Some(None),
        // It ended while this was read.
        Err(error) if error.raw_os_error() == Some(3) => Some(None),
        Err(_) => None,
    };
    // This one runs for certain. If it can't be seen, no other one can.
    of("self")??;
    let mut found = Vec::new();
    for pid in pids {
        if let Some(began) = of(&pid.to_string())? {
            found.push(Process { pid: *pid, began });
        }
    }
    Some(found)
}

/// Asks the Mac's own `ps`, because no safe call says when a process began.
#[cfg(target_os = "macos")]
fn there(pids: &[u32]) -> Option<Vec<Process>> {
    use std::process::{self, Command, Stdio};
    // This one runs for certain. If it isn't among them, the answer says nothing.
    let own = process::id();
    let mut asked = own.to_string();
    for pid in pids {
        asked.push_str(&format!(",{pid}"));
    }
    let said = Command::new("/bin/ps")
        .args(["-o", "pid=,stat=,lstart=", "-p", &asked])
        // It writes the time as the zone and the language say.
        .env_clear()
        .env("TZ", "UTC")
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    let said = String::from_utf8(said.stdout).ok()?;
    let mut found = Vec::new();
    let mut sees_itself = false;
    for line in said.lines() {
        let mut words = line.split_whitespace();
        let pid: u32 = words.next()?.parse().ok()?;
        let state = words.next()?;
        let began = words.collect::<Vec<_>>().join(" ");
        if began.is_empty() {
            return None;
        }
        sees_itself |= pid == own;
        if pids.contains(&pid) && !state.starts_with('Z') {
            found.push(Process { pid, began });
        }
    }
    sees_itself.then_some(found)
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn there(_pids: &[u32]) -> Option<Vec<Process>> {
    None
}

#[cfg(test)]
#[path = "process_tests.rs"]
mod process_tests;
