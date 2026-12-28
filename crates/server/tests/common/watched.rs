//! Shared macOS `sandbox-exec`, local HTTP proxy, and `PATH` trap helpers for the
//! `calls_nobody` tests in `crates/proof` and `crates/server`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::ffi::OsStr;
use std::fs;
use std::io::{self, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::Duration;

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
    seen: Arc<Mutex<Vec<String>>>,
    stop: Arc<AtomicBool>,
}

impl Proxy {
    pub fn start() -> Proxy {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let seen = Arc::new(Mutex::new(Vec::new()));
        let stop = Arc::new(AtomicBool::new(false));
        let (log, done) = (Arc::clone(&seen), Arc::clone(&stop));
        thread::spawn(move || {
            for stream in listener.incoming().map_while(Result::ok) {
                if done.load(Ordering::SeqCst) {
                    break;
                }
                let log = Arc::clone(&log);
                thread::spawn(move || record_connection(stream, &log));
            }
        });
        Proxy { port, seen, stop }
    }

    pub fn apply(&self, command: &mut Command) {
        let url = format!("http://127.0.0.1:{}", self.port);
        for name in PROXY_VARS {
            command.env(name, &url);
        }
    }

    pub fn seen(&self) -> Vec<String> {
        self.seen.lock().unwrap().clone()
    }
}

impl Drop for Proxy {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(("127.0.0.1", self.port));
    }
}

fn record_connection(mut stream: TcpStream, seen: &Mutex<Vec<String>>) {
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
    seen.lock().unwrap().push(line);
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
