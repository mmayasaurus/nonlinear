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

/// A system observation. No command arguments or environment, and never accepted over the wire.
#[derive(Debug, Clone)]
pub struct ChildProcess {
    pub process: Process,
    pub parent: u32,
    pub name: String,
}

impl Process {
    /// The Mac gives the resident size in units of 1024 bytes. The caller
    /// keeps its own child until after this look, so its PID cannot be reused.
    #[cfg(target_os = "macos")]
    pub fn resident_bytes(child: &std::process::Child) -> Option<u64> {
        use std::process::{Command, Stdio};
        let said = Command::new("/bin/ps")
            .args(["-p", &child.id().to_string(), "-o", "rss="])
            .env_clear()
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
            .ok()?;
        if !said.status.success() {
            return None;
        }
        std::str::from_utf8(&said.stdout)
            .ok()?
            .trim()
            .parse::<u64>()
            .ok()?
            .checked_mul(1024)
    }

    /// A single look at who started whom, with the same identities as `find`.
    pub fn tree() -> Option<Vec<ChildProcess>> {
        there(None)
    }

    /// The one that has this number now. Nothing if it has ended, or if nobody can tell.
    pub fn find(pid: u32) -> Option<Process> {
        let found = Process::find_all(&[pid])?;
        found.into_iter().find(|process| process.pid == pid)
    }

    /// Those of these numbers that run now. Nothing if the system doesn't say: that is no word
    /// about any of them. One that has ended, and whose end nobody has asked for yet, runs no
    /// more.
    pub fn find_all(pids: &[u32]) -> Option<Vec<Process>> {
        Some(
            there(Some(pids))?
                .into_iter()
                .map(|child| child.process)
                .collect(),
        )
    }
}

#[cfg(target_os = "linux")]
fn there(pids: Option<&[u32]>) -> Option<Vec<ChildProcess>> {
    use std::fs;
    use std::io::ErrorKind;
    // The beginning counts from when the computer was started.
    let boot = fs::read_to_string("/proc/sys/kernel/random/boot_id").ok()?;
    let of = |pid: &str| match fs::read_to_string(format!("/proc/{pid}/stat")) {
        Ok(said) => {
            // The name in front is in brackets, and can have anything in it.
            let (before, rest) = said.rsplit_once(')')?;
            let (pid, name) = before.split_once(" (")?;
            let pid = pid.parse().ok()?;
            let mut rest = rest.split_whitespace();
            let state = rest.next()?;
            // The 22nd of all, and the state is the 3rd.
            let parent = rest.next()?.parse().ok()?;
            let ticks = rest.nth(17)?;
            let ended = state.starts_with(['Z', 'X', 'x']);
            Some((!ended).then(|| ChildProcess {
                process: Process {
                    pid,
                    began: format!("{} {ticks}", boot.trim()),
                },
                parent,
                name: name.into(),
            }))
        }
        Err(error) if error.kind() == ErrorKind::NotFound => Some(None),
        // It ended while this was read.
        Err(error) if error.raw_os_error() == Some(3) => Some(None),
        Err(_) => None,
    };
    // This one runs for certain. If it can't be seen, no other one can.
    of("self")??;
    let mut found = Vec::new();
    if let Some(pids) = pids {
        for pid in pids {
            if let Some(child) = of(&pid.to_string())? {
                found.push(child);
            }
        }
    } else {
        for entry in fs::read_dir("/proc").ok()? {
            let name = entry.ok()?.file_name();
            let pid = name.to_str()?;
            if pid.parse::<u32>().is_ok()
                && let Some(child) = of(pid)?
            {
                found.push(child);
            }
        }
    }
    Some(found)
}

/// Asks the Mac's own `ps`, because no safe call says when a process began.
#[cfg(target_os = "macos")]
fn there(pids: Option<&[u32]>) -> Option<Vec<ChildProcess>> {
    use std::process::{self, Command, Stdio};
    // This one runs for certain. If it isn't among them, the answer says nothing.
    let own = process::id();
    let mut ps = Command::new("/bin/ps");
    if let Some(pids) = pids {
        let mut asked = own.to_string();
        for pid in pids {
            asked.push_str(&format!(",{pid}"));
        }
        ps.args(["-p", &asked]);
    } else {
        ps.arg("-ax");
    }
    let said = ps
        .args(["-o", "pid=,ppid=,stat=,lstart=,ucomm="])
        // It writes the time as the zone and the language say.
        .env_clear()
        .env("TZ", "UTC")
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    if pids.is_none() && !said.status.success() {
        return None;
    }
    let said = String::from_utf8_lossy(&said.stdout);
    let mut found = Vec::new();
    let mut sees_itself = false;
    for line in said.lines() {
        let mut words = line.split_whitespace();
        let pid: u32 = words.next()?.parse().ok()?;
        let parent = words.next()?.parse().ok()?;
        let state = words.next()?;
        // In the C locale lstart has five words, including the day of the week.
        let date = words.by_ref().take(5).collect::<Vec<_>>();
        if date.len() != 5 {
            return None;
        }
        let began = date.join(" ");
        let name = words.collect::<Vec<_>>().join(" ");
        sees_itself |= pid == own;
        if pids.is_none_or(|pids| pids.contains(&pid)) && !state.starts_with('Z') {
            found.push(ChildProcess {
                process: Process { pid, began },
                parent,
                name,
            });
        }
    }
    sees_itself.then_some(found)
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn there(_pids: Option<&[u32]>) -> Option<Vec<ChildProcess>> {
    None
}

#[cfg(test)]
#[path = "process_tests.rs"]
mod process_tests;
