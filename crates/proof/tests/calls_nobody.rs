//! The real server and `non`, started fresh in an empty folder under macOS's `sandbox-exec`
//! (denying every outbound socket outside `localhost:*`), with a proxy in their environment and
//! trap commands on `PATH`, call nobody.
//!
//! What this checks and what it leaves to sibling tests:
//! - Every child (`proof-server`, `proof-server owner`, and `proof-non`) runs under
//!   `/usr/bin/sandbox-exec` with a profile that kills the process on any outbound network call
//!   outside `localhost:*`, including `.proxy(None)` HTTP clients, plain TCP/UDP sockets, and
//!   name lookups. If the server starts another program by an absolute path and that program
//!   bypasses the proxy (for example `/usr/bin/curl --noproxy '*'`), macOS kills only that
//!   grandchild and the server can keep running, so the test may still pass unless the server
//!   checks the exit status or a `PATH` trap intercepts the command.
//! - Before starting a test, the profile is probed with `/usr/bin/true`. Inside an outer command
//!   sandbox macOS refuses a nested sandbox; outside CI (including an empty `CI=`) the test
//!   writes a notice directly to stderr and continues with the proxy and traps alone, while a
//!   non-empty `CI` fails the test.
//! - Every child also gets `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY` (both cases) pointing at a
//!   local listener that records who was called, `TMPDIR` inside the test folder, and a `PATH`
//!   whose first folder holds trap scripts for `gh`, `curl`, `claude`, `codex`, `agy`, `git`,
//!   and `open`.
//! - `nonlinear-server` always uses `SystemClock` and has no external clock-moving setting, and
//!   does not pass the app's `Places` by default. `crates/server/tests/calls_nobody.rs` tests
//!   the in-process server with the app's `Places` and `Asking` setup while advancing `TestClock`
//!   by hours and days under the same `sandbox-exec` profile. `scripts/check-addresses.sh`
//!   checks built programs and source statically.
#![cfg(target_os = "macos")]
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;
#[path = "../../server/tests/common/watched.rs"]
mod watched;

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::os::unix::process::ExitStatusExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::testing::stand_in;
use rustix::process::Signal;
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

use common::running::{LONG, Place, has_a_backup, send};
use common::{Agent, non_program, server_program};
use watched::{Proxy, SANDBOX_EXEC, SANDBOX_PROFILE, Traps, command, use_sandbox};

/// A real `proof-server` child started under `sandbox-exec` (when allowed), with proxy and traps.
struct WatchedServer {
    child: Child,
    stderr: BufReader<std::process::ChildStderr>,
    port: u16,
    key: String,
}

impl WatchedServer {
    fn start(
        place: &Place,
        proxy: &Proxy,
        traps: &Traps,
        extra_args: &[&str],
        extra_env: &[(&str, &str)],
    ) -> (WatchedServer, Option<String>) {
        let mut cmd = command(server_program());
        cmd.env_clear()
            .env("HOME", &place.top)
            .env("TMPDIR", &place.top)
            .env("NONLINEAR_HOME", &place.data)
            .env("NONLINEAR_PORT", "0")
            .env("PATH", traps.path_env())
            .args(extra_args)
            .stdin(Stdio::null())
            .stdout(if extra_args.contains(&"--window-for-tests") {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stderr(Stdio::piped());
        proxy.apply(&mut cmd);
        for (k, v) in extra_env {
            cmd.env(k, v);
        }
        let mut child = cmd.spawn().unwrap();
        let window_key = if extra_args.contains(&"--window-for-tests") {
            let mut out = BufReader::new(child.stdout.take().unwrap());
            let mut first = String::new();
            assert!(
                out.read_line(&mut first).unwrap() > 0,
                "no window address printed"
            );
            let key = first
                .trim()
                .split_once("#key=")
                .expect("window address has #key=")
                .1
                .to_owned();
            // Drain any further stdout lines in the background so the server never blocks on stdout.
            thread::spawn(move || {
                let mut sink = String::new();
                while out.read_line(&mut sink).unwrap_or(0) > 0 {
                    sink.clear();
                }
            });
            Some(key)
        } else {
            None
        };
        let mut stderr = BufReader::new(child.stderr.take().unwrap());
        let mut line = String::new();
        let mut heard = String::new();
        while !line.contains("is listening on 127.0.0.1:") {
            line.clear();
            let n = stderr.read_line(&mut line).unwrap();
            assert!(n > 0, "server exited before listening:\n{heard}");
            heard.push_str(&line);
        }
        let port = line.trim().rsplit(':').next().unwrap().parse().unwrap();
        let key = fs::read_to_string(place.data.join("owner.key")).unwrap();
        let since = Instant::now();
        while !has_a_backup(&place.data.join("backups")) {
            assert!(since.elapsed() < LONG, "server made no first backup");
            thread::sleep(Duration::from_millis(5));
        }
        (
            WatchedServer {
                child,
                stderr,
                port,
                key,
            },
            window_key,
        )
    }

    fn wait_for_first_backup_log(&mut self) {
        let mut line = String::new();
        while !line.contains("backup made") {
            line.clear();
            assert!(
                self.stderr.read_line(&mut line).unwrap() > 0,
                "server ended early"
            );
        }
    }

    fn ask_with(&self, key: &str, op: Value) -> (u16, Value) {
        let body = json!({
            "request_id": Uuid::new_v4(),
            "place": { "program": "test", "folder": "/" },
            "op": op,
        })
        .to_string();
        send(self.port, key, &body).unwrap()
    }

    fn ask(&self, op: Value) -> (u16, Value) {
        self.ask_with(&self.key, op)
    }

    fn stop(mut self) {
        let pid = self.child.id().to_string();
        let status = Command::new("/bin/kill")
            .args(["-TERM", &pid])
            .status()
            .unwrap();
        assert!(status.success());
        let since = Instant::now();
        let code = loop {
            if let Some(ended) = self.child.try_wait().unwrap() {
                break ended.code();
            }
            assert!(since.elapsed() < LONG, "server did not stop");
            thread::sleep(Duration::from_millis(5));
        };
        let mut tail = String::new();
        let _ = self.stderr.read_to_string(&mut tail);
        assert_eq!(code, Some(0), "server stopped with error:\n{tail}");
    }
}

impl Drop for WatchedServer {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn run_non(place: &Place, agent: &Agent, proxy: &Proxy, traps: &Traps, words: &[&str]) -> Value {
    let mut cmd = if use_sandbox() {
        let mut args = vec!["-p", SANDBOX_PROFILE, non_program(), "--json"];
        args.extend_from_slice(words);
        agent.command_of(SANDBOX_EXEC, &args)
    } else {
        agent.command(&[&["--json"], words].concat())
    };
    cmd.env("PATH", traps.path_env()).env("TMPDIR", &place.top);
    proxy.apply(&mut cmd);
    let out = cmd.output().unwrap();
    let stdout = String::from_utf8(out.stdout).unwrap();
    let stderr = String::from_utf8(out.stderr).unwrap();
    assert_eq!(
        out.status.code(),
        Some(0),
        "non {words:?} failed: stdout={stdout} stderr={stderr}"
    );
    let doc: Value = serde_json::from_str(&stdout)
        .unwrap_or_else(|_| panic!("non {words:?} returned non-JSON: {stdout}"));
    doc["ok"].clone()
}

fn run_owner(place: &Place, proxy: &Proxy, traps: &Traps, op: &Value) {
    let mut cmd = command(server_program());
    cmd.env_clear()
        .env("HOME", &place.top)
        .env("TMPDIR", &place.top)
        .env("NONLINEAR_HOME", &place.data)
        .env("PATH", traps.path_env())
        .args(["owner", &op.to_string()])
        .stdin(Stdio::null());
    proxy.apply(&mut cmd);
    let out = cmd.output().unwrap();
    assert!(
        out.status.success(),
        "owner {op} failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
}

#[test]
fn a_fresh_server_startup_and_offline_non_call_nobody() {
    let proxy = Proxy::start();
    let traps = Traps::new();
    let place = Place::new();

    // Startup runs the first round of every regular job (housekeeping, agent keys,
    // backup, and daily cleanups) before `"backup made"` is logged.
    let (mut server, _) = WatchedServer::start(&place, &proxy, &traps, &[], &[]);
    server.wait_for_first_backup_log();
    server.stop();

    for words in [
        &["--version"][..],
        &["hooks", "show", "--program", "claude"][..],
    ] {
        let mut cmd = command(non_program());
        cmd.env_clear()
            .env("HOME", &place.top)
            .env("TMPDIR", &place.top)
            .env("NONLINEAR_HOME", &place.data)
            .env("PATH", traps.path_env())
            .args(words)
            .stdin(Stdio::null());
        proxy.apply(&mut cmd);
        let out = cmd.output().unwrap();
        assert!(
            out.status.success(),
            "non {words:?} failed: {}",
            String::from_utf8_lossy(&out.stderr)
        );
    }

    assert_eq!(
        proxy.seen(),
        Vec::<String>::new(),
        "unexpected outbound call"
    );
    assert_eq!(
        traps.seen(),
        Vec::<String>::new(),
        "unexpected external command"
    );
}

#[test]
fn a_fresh_server_and_non_call_nobody() {
    let proxy = Proxy::start();
    let traps = Traps::new();
    let place = Place::new();

    let (mut server, _) = WatchedServer::start(&place, &proxy, &traps, &[], &[]);
    server.wait_for_first_backup_log();

    // Ordinary owner commands through `nonlinear-server owner`.
    run_owner(
        &place,
        &proxy,
        &traps,
        &json!({ "add_team": { "prefix": "TST", "name": "Test" } }),
    );
    run_owner(
        &place,
        &proxy,
        &traps,
        &json!({ "add_crew": { "name": "agent-a", "family": "agent-a" } }),
    );

    // Ordinary `non` commands with sandbox, proxy, and traps in the environment.
    let agent = Agent::at(&place, Some("agent-a"));
    run_non(&place, &agent, &proxy, &traps, &["whoami"]);
    run_non(&place, &agent, &proxy, &traps, &["sign-on"]);
    let id = run_non(&place, &agent, &proxy, &traps, &["create", "A local task"])
        .as_str()
        .unwrap()
        .to_owned();
    run_non(&place, &agent, &proxy, &traps, &["list"]);
    run_non(&place, &agent, &proxy, &traps, &["areas"]);
    run_non(&place, &agent, &proxy, &traps, &["projects"]);
    run_non(&place, &agent, &proxy, &traps, &["next"]);
    run_non(&place, &agent, &proxy, &traps, &["view", &id]);
    run_non(&place, &agent, &proxy, &traps, &["claim", &id]);
    run_non(&place, &agent, &proxy, &traps, &["mine"]);
    run_non(
        &place,
        &agent,
        &proxy,
        &traps,
        &["comment", &id, "Working locally."],
    );
    let note = agent.folder.join("note.txt");
    fs::write(&note, "local attachment").unwrap();
    run_non(&place, &agent, &proxy, &traps, &["attach", &id, "note.txt"]);
    run_non(&place, &agent, &proxy, &traps, &["search", "local"]);
    run_non(&place, &agent, &proxy, &traps, &["brief", &id]);
    run_non(&place, &agent, &proxy, &traps, &["unclaim", &id]);
    run_non(&place, &agent, &proxy, &traps, &["sign-off"]);

    // Plain-text command that does not even talk to the server.
    let mut hooks = command(non_program());
    hooks
        .env_clear()
        .env("HOME", &agent.folder)
        .env("TMPDIR", &place.top)
        .env("NONLINEAR_HOME", &place.data)
        .env("PATH", traps.path_env())
        .args(["hooks", "show", "--program", "claude"])
        .stdin(Stdio::null());
    proxy.apply(&mut hooks);
    assert!(hooks.output().unwrap().status.success());

    server.stop();

    // A second start on the same populated data folder also calls nobody.
    let (server, _) = WatchedServer::start(&place, &proxy, &traps, &[], &[]);
    run_non(&place, &agent, &proxy, &traps, &["list"]);
    server.stop();

    assert_eq!(
        proxy.seen(),
        Vec::<String>::new(),
        "unexpected outbound call"
    );
    assert_eq!(
        traps.seen(),
        Vec::<String>::new(),
        "unexpected external command"
    );
}

#[test]
fn the_window_server_with_nothing_set_up_calls_nobody() {
    let proxy = Proxy::start();
    let traps = Traps::new();
    let place = Place::new();

    let (mut server, window_key) =
        WatchedServer::start(&place, &proxy, &traps, &["--window-for-tests"], &[]);
    let window_key = window_key.unwrap();
    server.wait_for_first_backup_log();

    for op in [
        json!({ "window": "basics" }),
        json!({ "window": { "rows": { "current": { "team": null } } } }),
        json!({ "window": "github" }),
        json!({ "window": "accounts" }),
        json!({ "window": "hooks" }),
        json!({ "window": "trash" }),
        json!({ "window": "drafts" }),
        json!({ "window": "crew" }),
        json!({ "window": { "history": { "issue": null, "before": null, "limit": 20 } } }),
    ] {
        let (status, body) = server.ask_with(&window_key, op.clone());
        assert_eq!(status, 200, "{op}: {body}");
    }

    server.stop();

    assert_eq!(
        proxy.seen(),
        Vec::<String>::new(),
        "unexpected outbound call"
    );
    assert_eq!(
        traps.seen(),
        Vec::<String>::new(),
        "unexpected external command"
    );
}

#[test]
fn with_gh_given_it_waits_until_a_repo_is_linked() {
    let proxy = Proxy::start();
    let traps = Traps::new();
    let place = Place::new();

    let gh_dir = TempDir::new().unwrap();
    let gh_log = gh_dir.path().join("gh.log");
    let gh_bin = gh_dir.path().join("gh");
    let gh_script = format!(
        "printf '%s\\n' \"$*\" >> '{}'\n\
         printf 'HTTP/2.0 200 OK\\r\\nDate: Sun, 27 Dec 2026 01:00:00 GMT\\r\\n\\r\\n'\n",
        gh_log.display()
    );
    stand_in(&gh_bin, &gh_script);

    let (mut server, window_key) = WatchedServer::start(
        &place,
        &proxy,
        &traps,
        &["--window-for-tests"],
        &[("NONLINEAR_GH", gh_bin.to_str().unwrap())],
    );
    let _ = window_key.unwrap();
    server.wait_for_first_backup_log();

    let (status, body) =
        server.ask(json!({ "owner": { "add_team": { "prefix": "TST", "name": "Test" } } }));
    assert_eq!(status, 200, "{body}");

    // With no repository linked and nobody opening the GitHub page, `gh` is not started.
    thread::sleep(Duration::from_millis(200));
    assert!(
        !gh_log.exists(),
        "gh ran with no linked repository: {:?}",
        fs::read_to_string(&gh_log)
    );

    // Link one repository: `gh` is asked only with `--hostname github.com` and known endpoints.
    let edit = json!({
        "edit": [{
            "what": { "team": "TST" },
            "changes": [{ "field": "repos", "from": [], "to": ["example/one"] }]
        }]
    });
    let (status, body) = server.ask(edit);
    assert_eq!(status, 200, "{body}");

    let since = Instant::now();
    let calls = loop {
        if let Ok(text) = fs::read_to_string(&gh_log) {
            let lines: Vec<String> = text.lines().map(str::to_owned).collect();
            if lines
                .iter()
                .any(|line| line.contains("repos/example/one/pulls"))
            {
                break lines;
            }
        }
        assert!(
            since.elapsed() < LONG,
            "gh was never called for the linked repo"
        );
        thread::sleep(Duration::from_millis(20));
    };
    for call in &calls {
        assert!(
            call.contains("--hostname github.com"),
            "gh asked an unexpected host: {call}"
        );
        assert!(
            call.contains("rate_limit") || call.contains("repos/example/one/pulls"),
            "gh asked an unexpected endpoint: {call}"
        );
    }

    server.stop();
    assert_eq!(
        proxy.seen(),
        Vec::<String>::new(),
        "unexpected direct HTTP call"
    );
    assert_eq!(
        traps.seen(),
        Vec::<String>::new(),
        "unexpected PATH command"
    );
}

#[test]
fn the_sandbox_stops_a_name_lookup() {
    if !use_sandbox() {
        return;
    }
    // A failed lookup could just mean the Mac is offline. Only SIGKILL counts.
    let status = command("/usr/bin/python3")
        .args([
            "-I",
            "-c",
            "import socket; socket.getaddrinfo('example.com', 80)",
        ])
        .status()
        .unwrap();
    assert_eq!(status.signal(), Some(Signal::KILL.as_raw()), "{status}");
}

#[test]
fn the_proxy_counts_connections_closed_just_before_seen() {
    let proxy = Proxy::start();
    for count in 1..=100 {
        drop(TcpStream::connect(("127.0.0.1", proxy.port)).unwrap());
        let seen = proxy.seen();
        assert_eq!(seen.len(), count);
        assert_eq!(seen[count - 1], "<empty connection>");
    }
}

#[test]
fn the_proxy_waits_for_a_connection_still_being_read() {
    let proxy = Proxy::start();
    let _silent = TcpStream::connect(("127.0.0.1", proxy.port)).unwrap();
    drop(TcpStream::connect(("127.0.0.1", proxy.port)).unwrap());
    assert_eq!(proxy.seen(), ["<empty connection>", "<empty connection>"]);
}

#[test]
fn proxy_and_traps_catch_a_call() {
    let proxy = Proxy::start();
    let traps = Traps::new();

    // Direct TCP write simulating an HTTP client using `HTTP_PROXY`.
    let mut stream = TcpStream::connect(("127.0.0.1", proxy.port)).unwrap();
    stream
        .write_all(b"GET http://example.invalid/ping HTTP/1.1\r\nHost: example.invalid\r\n\r\n")
        .unwrap();
    let mut reply = String::new();
    let _ = stream.read_to_string(&mut reply);
    assert!(reply.starts_with("HTTP/1.1 502 "));

    let status = Command::new(Path::new(&traps.bin).join("curl"))
        .arg("https://example.invalid/ping")
        .status()
        .unwrap();
    assert!(!status.success());

    let seen = proxy.seen();
    assert_eq!(seen.len(), 1);
    assert!(seen[0].contains("http://example.invalid/ping"), "{seen:?}");
    let trapped = traps.seen();
    assert_eq!(trapped, vec!["curl https://example.invalid/ping"]);
}
