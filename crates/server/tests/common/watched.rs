//! Shared macOS `sandbox-exec`, local HTTP proxy, and `PATH` trap helpers for the
//! `calls_nobody` tests in `crates/proof` and `crates/server`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::ffi::OsStr;
use std::fs;
use std::io::{self, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::testing::stand_in;
use tempfile::TempDir;

pub const SANDBOX_EXEC: &str = "/usr/bin/sandbox-exec";
pub const SANDBOX_PROFILE: &str = "(version 1)\n\
(allow default)\n\
(deny network-outbound (with send-signal SIGKILL))\n\
(allow network-outbound (remote ip \"localhost:*\"))\n";

const PROXY_VARS: [&str; 6] = [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "http_proxy",
    "https_proxy",
    "all_proxy",
];

pub const TRAP_COMMANDS: [&str; 7] = ["gh", "curl", "claude", "codex", "agy", "git", "open"];

fn in_ci() -> bool {
    std::env::var_os("CI").is_some_and(|value| !value.is_empty())
}

/// Probe `/usr/bin/sandbox-exec` once. Fails when `CI` is set to a non-empty value;
/// otherwise writes a visible notice straight to `stderr` (bypassing `cargo test` capture)
/// and falls back to proxy and traps alone.
pub fn use_sandbox() -> bool {
    static AVAILABLE: OnceLock<bool> = OnceLock::new();
    *AVAILABLE.get_or_init(|| {
        let result = Command::new(SANDBOX_EXEC)
            .args(["-p", SANDBOX_PROFILE, "/usr/bin/true"])
            .stdin(Stdio::null())
            .output();
        if matches!(&result, Ok(out) if out.status.success()) {
            return true;
        }
        let detail = match result {
            Ok(out) => {
                let err = String::from_utf8_lossy(&out.stderr).trim().to_owned();
                if err.is_empty() {
                    format!("exit {:?}", out.status.code())
                } else {
                    err
                }
            }
            Err(err) => err.to_string(),
        };
        assert!(
            !in_ci(),
            "sandbox-exec was refused in CI so sockets cannot be watched: {detail}"
        );
        let _ = writeln!(
            io::stderr(),
            "calls_nobody: /usr/bin/sandbox-exec was refused ({detail}); continuing with proxy \
             alone, sockets were not watched"
        );
        false
    })
}

pub fn command(program: impl AsRef<OsStr>) -> Command {
    if use_sandbox() {
        let mut cmd = Command::new(SANDBOX_EXEC);
        cmd.args(["-p", SANDBOX_PROFILE]).arg(program);
        cmd
    } else {
        Command::new(program)
    }
}

/// A local proxy that writes down every connection it receives and answers 502.
pub struct Proxy {
    pub port: u16,
    log: Arc<(Mutex<Log>, Condvar)>,
}

#[derive(Default)]
struct Log {
    lines: Vec<String>,
    marker: Option<SocketAddr>,
    reading: usize,
    stop: bool,
}

impl Proxy {
    pub fn start() -> Proxy {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let log = Arc::new((Mutex::new(Log::default()), Condvar::new()));
        let shared = Arc::clone(&log);
        thread::spawn(move || {
            while let Ok((stream, peer)) = listener.accept() {
                let mut log = shared.0.lock().unwrap();
                if log.stop {
                    break;
                }
                if log.marker == Some(peer) {
                    log.marker = None;
                    shared.1.notify_all();
                    continue;
                }
                log.reading += 1;
                drop(log);
                let shared = Arc::clone(&shared);
                thread::spawn(move || record_connection(stream, &shared));
            }
        });
        Proxy { port, log }
    }

    pub fn apply(&self, command: &mut Command) {
        let url = format!("http://127.0.0.1:{}", self.port);
        for name in PROXY_VARS {
            command.env(name, &url);
        }
    }

    pub fn seen(&self) -> Vec<String> {
        // Hold the lock until the listener can tell our connection from a real one.
        // Once it accepts ours, every earlier connection has a reader or a line.
        let (lock, changed) = &*self.log;
        let mut log = lock.lock().unwrap();
        let wait = Duration::from_secs(3);
        let until = Instant::now() + wait;
        let marker = TcpStream::connect_timeout(&([127, 0, 0, 1], self.port).into(), wait)
            .expect("Could not reach the test proxy.");
        log.marker = Some(marker.local_addr().unwrap());
        let left = until.saturating_duration_since(Instant::now());
        let (log, waited) = changed
            .wait_timeout_while(log, left, |log| log.marker.is_some() || log.reading != 0)
            .unwrap();
        if waited.timed_out() {
            drop(log);
            panic!("The test proxy did not finish recording calls in three seconds.");
        }
        log.lines.clone()
    }
}

impl Drop for Proxy {
    fn drop(&mut self) {
        // Connecting to the proxy may already have failed with the lock held.
        if let Ok(mut log) = self.log.0.lock() {
            log.stop = true;
        }
        let _ = TcpStream::connect_timeout(
            &([127, 0, 0, 1], self.port).into(),
            Duration::from_millis(500),
        );
    }
}

fn record_connection(mut stream: TcpStream, (lock, changed): &(Mutex<Log>, Condvar)) {
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let mut buf = [0u8; 512];
    let n = stream.read(&mut buf).unwrap_or(0);
    let line = if n == 0 {
        "<empty connection>".to_owned()
    } else {
        String::from_utf8_lossy(&buf[..n])
            .lines()
            .next()
            .unwrap_or("<non-text>")
            .to_owned()
    };
    let mut log = lock.lock().unwrap();
    log.lines.push(line);
    log.reading -= 1;
    changed.notify_all();
    drop(log);
    let _ = stream
        .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
}

/// Trap scripts for external commands placed first on `PATH`.
pub struct Traps {
    _dir: TempDir,
    pub bin: PathBuf,
    log: PathBuf,
}

impl Traps {
    pub fn new() -> Traps {
        let dir = TempDir::new().unwrap();
        let bin = dir.path().join("bin");
        let log = dir.path().join("calls.log");
        fs::create_dir(&bin).unwrap();
        for name in TRAP_COMMANDS {
            let script = format!(
                "printf '%s %s\\n' '{name}' \"$*\" >> '{}'\nexit 1",
                log.display()
            );
            stand_in(&bin.join(name), &script);
        }
        Traps {
            _dir: dir,
            bin,
            log,
        }
    }

    pub fn path_env(&self) -> String {
        format!("{}:/usr/bin:/bin", self.bin.display())
    }

    pub fn seen(&self) -> Vec<String> {
        match fs::read_to_string(&self.log) {
            Ok(text) => text.lines().map(str::to_owned).collect(),
            Err(_) => Vec::new(),
        }
    }
}
