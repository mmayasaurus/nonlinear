//! In-process server configured as the Mac app starts it (`crates/app/src/running.rs` and
//! `given.rs`), with stand-in scripts for `gh`, `claude`, `codex`, `agy`, `git`, `open`, and
//! `curl`. Moves `TestClock` forward by hours and then by days so hourly backups, daily
//! cleanups, file watching, and the GitHub poller all run many rounds.
//!
//! `app_server_calls_nobody_across_hours_and_days` re-runs itself in a child process watched
//! by macOS's `sandbox-exec` (sharing `common/watched.rs` with `crates/proof`), with a local
//! proxy in its environment and trap scripts first on `PATH`, so daily calls via `ureq`, plain
//! sockets, DNS lookups, or `Command::new("curl")` by name are caught too. If the server
//! starts a grandchild by an absolute path and that grandchild bypasses the proxy, macOS kills
//! only that grandchild.
#![cfg(target_os = "macos")]
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;
#[path = "common/watched.rs"]
mod watched;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;
use std::thread;
use std::time::{Duration, Instant};

use common::Lines;
use nonlinear_core::testing::{TestClock, owner_ctx, stand_in};
use nonlinear_core::{Account, Change, Edit, Field, Home, Ms, NewIssue, Store, What};
use nonlinear_server::{
    AskedOfMac, Asking, Places, Settings, StandIn, Watching, Window, listen, look_at_all,
    serve_until,
};
use nonlinear_wire::{AiProgram, CopyKind};
use tempfile::TempDir;
use tokio::runtime::Runtime;
use tokio::sync::oneshot;

use watched::{Proxy, TRAP_COMMANDS, Traps, command};

const HOUR: Ms = 60 * 60 * 1_000;
const DAY: Ms = 24 * HOUR;
const LIMIT: Duration = Duration::from_secs(15);
const WATCHED_ENV: &str = "NONLINEAR_CALLS_NOBODY_WATCHED";

struct StandIns {
    bin: PathBuf,
    log: PathBuf,
}

impl StandIns {
    fn install_under(home: &Path) -> StandIns {
        let bin = home.join(".local/bin");
        let log = home.join("calls.log");
        fs::create_dir_all(&bin).unwrap();
        for name in TRAP_COMMANDS {
            let script = if name == "gh" {
                format!(
                    "printf '%s %s\\n' '{name}' \"$*\" >> '{}'\n\
                     printf 'HTTP/2.0 200 OK\\r\\nDate: Sun, 27 Dec 2026 01:00:00 GMT\\r\\n\\r\\n'\n",
                    log.display()
                )
            } else {
                format!(
                    "printf '%s %s\\n' '{name}' \"$*\" >> '{}'\nexit 1",
                    log.display()
                )
            };
            stand_in(&bin.join(name), &script);
        }
        StandIns { bin, log }
    }

    fn seen(&self) -> Vec<String> {
        match fs::read_to_string(&self.log) {
            Ok(text) => text.lines().map(str::to_owned).collect(),
            Err(_) => Vec::new(),
        }
    }
}

fn newest_backup(store: &Store) -> Option<Ms> {
    store
        .snapshots()
        .unwrap()
        .into_iter()
        .map(|snap| snap.at)
        .max()
}

fn wait_for_backup_after(store: &Store, previous: Option<Ms>) -> Ms {
    let since = Instant::now();
    loop {
        if let Some(at) = newest_backup(store)
            && previous.is_none_or(|prev| at > prev)
        {
            return at;
        }
        assert!(
            since.elapsed() < LIMIT,
            "server did not make a new backup after {previous:?}"
        );
        thread::sleep(Duration::from_millis(10));
    }
}

struct RunningAppServer {
    _dir: TempDir,
    store: Arc<Store>,
    clock: Arc<TestClock>,
    places: Places,
    stand_ins: StandIns,
    desk: Arc<StandIn>,
    stop: Option<oneshot::Sender<()>>,
    handle: Option<thread::JoinHandle<Result<(), nonlinear_core::CoreError>>>,
}

impl RunningAppServer {
    fn start() -> RunningAppServer {
        let dir = TempDir::new().unwrap();
        let fake_home = dir.path().join("home");
        let data = dir.path().join("data");
        let second = dir.path().join("second");
        fs::create_dir_all(&fake_home).unwrap();
        fs::create_dir_all(&second).unwrap();

        let stand_ins = StandIns::install_under(&fake_home);
        let clock = Arc::new(TestClock::default());
        let home = Home::open(&data).unwrap();
        let store = Arc::new(Store::open(home, clock.clone()).unwrap());
        // Avoid late-second-backup reminders during long clock jumps.
        store
            .set_second_backup_folder(&owner_ctx(), Some(&second), None)
            .unwrap();

        // Mirror `crates/app/src/running.rs` (`begin` + `asks_github`) and `given.rs`.
        let places = Places::under(&fake_home);
        let desk = Arc::new(StandIn::default());
        let window = Window::new(desk.clone(), CopyKind::Everyday).unwrap();
        let github = Asking {
            gh: places.gh(),
            every: Duration::from_millis(20),
            ..Asking::default()
        };
        let watching = Watching {
            git: stand_ins.bin.join("git"),
            user: Some(fake_home),
            look: Duration::from_millis(20),
            ..Watching::default()
        };
        let lines = Lines::default();
        let settings = Settings {
            log: lines.log(),
            every: Duration::from_millis(15),
            window: Some(window),
            github,
            places: Some(places.clone()),
            watching,
            ..Settings::default()
        };

        let (stop, stopping) = oneshot::channel::<()>();
        let (up, ready) = std::sync::mpsc::channel();
        let store_for_server = Arc::clone(&store);
        let handle = thread::spawn(move || {
            let runtime = Runtime::new().unwrap();
            runtime.block_on(async {
                let listener = listen(0).await.unwrap();
                let _ = up.send(());
                let stopping = async {
                    let _ = stopping.await;
                };
                serve_until(store_for_server, listener, settings, stopping).await
            })
        });
        ready.recv().unwrap();

        RunningAppServer {
            _dir: dir,
            store,
            clock,
            places,
            stand_ins,
            desk,
            stop: Some(stop),
            handle: Some(handle),
        }
    }

    fn stop(mut self) {
        if let Some(stop) = self.stop.take() {
            let _ = stop.send(());
        }
        if let Some(handle) = self.handle.take() {
            let result = handle.join().unwrap();
            assert!(result.is_ok(), "server stopped with error: {result:?}");
        }
    }
}

impl Drop for RunningAppServer {
    fn drop(&mut self) {
        if let Some(stop) = self.stop.take() {
            let _ = stop.send(());
        }
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

#[test]
fn app_server_calls_nobody_across_hours_and_days() {
    if std::env::var_os(WATCHED_ENV).is_none() {
        let proxy = Proxy::start();
        let traps = Traps::new();
        let exe = std::env::current_exe().unwrap();
        let mut cmd = command(&exe);
        cmd.args([
            "--exact",
            "app_server_calls_nobody_across_hours_and_days",
            "--nocapture",
        ])
        .env(WATCHED_ENV, "1")
        .env("PATH", traps.path_env());
        proxy.apply(&mut cmd);
        let output = cmd.output().unwrap();
        assert_eq!(
            proxy.seen(),
            Vec::<String>::new(),
            "unexpected outbound call through proxy"
        );
        assert_eq!(
            traps.seen(),
            Vec::<String>::new(),
            "a program was started by its name"
        );
        assert!(
            output.status.success(),
            "watched run failed ({}):\nstdout:\n{}\nstderr:\n{}",
            output.status,
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr),
        );
        // With another name above, it would find no test and be content.
        assert!(String::from_utf8_lossy(&output.stdout).contains("1 passed"));
        return;
    }

    let server = RunningAppServer::start();

    // First round runs at startup and produces the initial backup.
    let mut last_backup = wait_for_backup_after(&server.store, None);
    let mut backups_seen = 1usize;

    // Populate a team (with no linked repository) and a local issue.
    server.store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    let new = NewIssue {
        team: Some("TST".into()),
        ..serde_json::from_value(serde_json::json!({ "title": "Local work" })).unwrap()
    };
    let _ = server.store.create_issue(&owner_ctx(), new, true).unwrap();

    // Move the clock forward by hours and then by days so hourly backups, daily cleanups
    // (old replies, unattached files), file watching, and GitHub polling all run many rounds.
    let jumps = [
        HOUR,
        HOUR,
        2 * HOUR,
        6 * HOUR,
        12 * HOUR,
        DAY,
        3 * DAY,
        7 * DAY,
        30 * DAY,
    ];
    for step in jumps {
        server.clock.advance(step);
        last_backup = wait_for_backup_after(&server.store, Some(last_backup));
        backups_seen += 1;
        // Let `github::follow` (20ms) and `watch_files` (20ms) run several rounds at this time.
        thread::sleep(Duration::from_millis(60));
    }

    let seen = server.stand_ins.seen();
    let asked = server.desk.asked();
    server.stop();

    assert_eq!(backups_seen, 1 + jumps.len());
    assert_eq!(
        seen,
        Vec::<String>::new(),
        "unexpected external program started"
    );
    for req in &asked {
        assert!(
            !matches!(
                req,
                AskedOfMac::OpenLink { .. }
                    | AskedOfMac::OpenFile { .. }
                    | AskedOfMac::ShowInFinder { .. }
                    | AskedOfMac::SignIn { .. }
            ),
            "server asked the Mac to open something unprompted: {req:?}"
        );
    }
}

#[test]
fn stand_ins_catch_gh_and_ai_programs_when_asked() {
    let server = RunningAppServer::start();
    let _ = wait_for_backup_after(&server.store, None);

    server.store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    server
        .store
        .edit(
            &owner_ctx(),
            &[Edit {
                what: What::Team("TST".into()),
                changes: vec![Change {
                    field: Field::Repos,
                    from: serde_json::json!([]),
                    to: serde_json::json!(["example/one"]),
                }],
            }],
        )
        .unwrap();

    // Linking a repository causes `github::follow` to start our stand-in `gh`.
    let since = Instant::now();
    loop {
        if server
            .stand_ins
            .seen()
            .iter()
            .any(|line| line.starts_with("gh ") && line.contains("repos/example/one/pulls"))
        {
            break;
        }
        assert!(
            since.elapsed() < LIMIT,
            "stand-in gh was not called: {:?}",
            server.stand_ins.seen()
        );
        thread::sleep(Duration::from_millis(20));
    }

    // Asking about accounts causes `Places` to start our stand-in `claude`, `codex`, and `agy`.
    let accounts = [
        Account::usual(AiProgram::Claude),
        Account::usual(AiProgram::Codex),
        Account::usual(AiProgram::Antigravity),
    ];
    let stop = AtomicBool::new(false);
    let _ = look_at_all(&server.places, &accounts, &stop);

    let seen = server.stand_ins.seen();
    server.stop();

    for expected in ["gh ", "claude ", "codex ", "agy "] {
        assert!(
            seen.iter().any(|line| line.starts_with(expected)),
            "expected stand-in `{expected}` to be recorded; saw {seen:?}"
        );
    }
}
