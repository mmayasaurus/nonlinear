//! For the tests of the window in a browser, see web/tests/nonlinear.ts: a real server on a
//! test copy, filled by the core's bench. It can be stopped and started again with the same
//! key and at the same port, so that a page that is open finds it again.
//!
//! `test_copy finish ISSUES` makes a data folder in the folder for temporary files, with its
//! keys and its first backup, prints where it is, and ends. No test works in that one: each gets
//! a copy, which takes far less time than to fill one and to back it up.
//!
//! `test_copy copy FINISHED FOLDER` makes such a copy and serves it, and
//! `test_copy again FOLDER PORT KEY` goes on with one. Both print one line of JSON when they
//! answer, and stop when they are asked to or when whoever started them is gone.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::{self, DirBuilder, OpenOptions};
use std::io::{self, Read, Write};
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use nonlinear_core::testing::{Bench, nothing_waits_for_the_disk};
use nonlinear_core::{Clock, Home, Store, SystemClock};
use nonlinear_server::{Log, Settings, StandIn, Window, close, listen, serve_until};
use nonlinear_wire::CopyKind;
use rusqlite::Connection;
use rusqlite::config::DbConfig;
use serde_json::{Value, json};
use tokio::signal::unix::{SignalKind, signal};
use tokio::sync::oneshot;

/// The clock with which a bench begins.
const BEGINNING: i64 = 1_700_000_000_000;

fn main() {
    let given: Vec<String> = std::env::args().skip(1).collect();
    let given: Vec<&str> = given.iter().map(String::as_str).collect();
    // Nothing here is about the disk, and that may be busy.
    nothing_waits_for_the_disk();
    match given.as_slice() {
        ["finish", issues] => finish(issues.parse().expect("how many issues")),
        ["copy", finished, folder] => {
            let folder = PathBuf::from(folder);
            copy(Path::new(finished), &folder);
            serve(&folder, 0, None);
        }
        ["again", folder, port, key] => {
            let port = port.parse().expect("a port");
            serve(Path::new(folder), port, Some((*key).to_owned()));
        }
        _ => panic!(
            "Use it like this: test_copy finish ISSUES, test_copy copy FINISHED FOLDER, or \
             test_copy again FOLDER PORT KEY"
        ),
    }
}

fn serve(folder: &Path, port: u16, key: Option<String>) {
    let mut window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    if let Some(key) = key {
        window.key = key;
    }
    with_a_server(folder, async |store| {
        run(store, folder, port, window).await;
    });
}

/// Opens a folder for a server, and closes it in good order after that.
fn with_a_server(folder: &Path, work: impl AsyncFnOnce(Arc<Store>)) {
    let store = Store::open(Home::open(folder).unwrap(), Arc::new(SystemClock)).unwrap();
    let store = Arc::new(store);
    let runtime = tokio::runtime::Runtime::new().unwrap();
    runtime.block_on(work(Arc::clone(&store)));
    runtime.shutdown_timeout(Duration::from_secs(1));
    if let Some(store) = Arc::into_inner(store) {
        close(store, &Log::standard());
    }
}

/// Everything that a data folder has once a server has run on it for a while.
fn finish(issues: i64) {
    let folder = fill(issues);
    with_a_server(&folder, async |store| {
        // Then none is due while a test runs.
        store.back_up().unwrap();
        // It makes the keys, and stops at once.
        let listener = listen(0).await.unwrap();
        let settings = Settings {
            log: Log::standard(),
            ..Settings::default()
        };
        serve_until(store, listener, settings, async {})
            .await
            .unwrap();
    });
    say(&json!({ "folder": folder }));
}

/// A folder of its own for one test, with all that is in a finished one. Where the agents of the
/// bench are at work is in there as whole paths, and those lead into the copy then.
fn copy(finished: &Path, folder: &Path) {
    copy_all(finished, folder);
    let conn = Connection::open(folder.join("nonlinear.db")).unwrap();
    conn.pragma_update(None, "synchronous", false).unwrap();
    // The history can't be changed otherwise.
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_TRIGGER, false)
        .unwrap();
    let texts: Vec<(String, String)> = conn
        .prepare(
            "SELECT t.name, c.name FROM sqlite_schema t, pragma_table_info(t.name) c
             WHERE t.type = 'table' AND c.type = 'TEXT'",
        )
        .unwrap()
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    let paths = [finished, folder].map(|path| path.to_str().expect("a path in plain letters"));
    for (table, column) in texts {
        conn.execute(
            &format!(
                "UPDATE \"{table}\" SET \"{column}\" = replace(\"{column}\", ?1, ?2)
                 WHERE instr(\"{column}\", ?1)"
            ),
            paths,
        )
        .unwrap();
    }
    conn.close().unwrap();
}

/// Reads and writes each file. A clone, which `fs::copy` makes where it can, waits for the disk:
/// on a busy one it takes several times as long for files of this size.
fn copy_all(from: &Path, to: &Path) {
    DirBuilder::new().mode(0o700).create(to).unwrap();
    for one in fs::read_dir(from).unwrap() {
        let one = one.unwrap();
        let (from, to) = (one.path(), to.join(one.file_name()));
        if one.file_type().unwrap().is_dir() {
            copy_all(&from, &to);
        } else {
            let mut new = OpenOptions::new();
            let mut new = new
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(to)
                .unwrap();
            new.write_all(&fs::read(from).unwrap()).unwrap();
        }
    }
}

/// The team `TST` with ten agents, and as many issues as asked for with what hangs on them.
/// All of it is as if it had happened until now. Each agent has a folder of its own in there,
/// which is named for its number.
fn fill(issues: i64) -> PathBuf {
    let bench = Bench::quick();
    bench.clock.advance(SystemClock.now() - BEGINNING);
    if issues > 0 {
        bench.fill(issues);
    } else {
        for name in ["agent-a", "agent-b"] {
            bench.agent(name, "one");
        }
    }
    let Bench { store, dir, .. } = bench;
    drop(store);
    dir.keep()
}

/// One line for whoever started this.
fn say(what: &Value) {
    let mut out = io::stdout().lock();
    writeln!(out, "{what}").unwrap();
    out.flush().unwrap();
}

async fn run(store: Arc<Store>, folder: &Path, port: u16, window: Window) {
    let listener = listen(port).await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let mut asked = signal(SignalKind::terminate()).unwrap();
    let (alone, is_alone) = oneshot::channel();
    std::thread::spawn(move || {
        // It ends when the other side is gone.
        let _ = io::stdin().read_to_end(&mut Vec::new());
        let _ = alone.send(());
    });
    // Connections wait from here on, so nobody has to ask whether it answers yet.
    say(&json!({ "folder": folder, "port": port, "key": window.key }));
    let stop = async {
        tokio::select! {
            _ = asked.recv() => {}
            _ = is_alone => {}
        }
    };
    let settings = Settings {
        log: Log::standard(),
        window: Some(window),
        ..Settings::default()
    };
    serve_until(store, listener, settings, stop).await.unwrap();
}
