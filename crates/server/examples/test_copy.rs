//! For the tests of the window in a browser, see web/tests/nonlinear.ts: a real server on a
//! test copy, filled by the core's bench. It can be stopped and started again with the same
//! key and at the same port, so that a page that is open finds it again.
//!
//! `test_copy new ISSUES` makes a data folder in the folder for temporary files, and
//! `test_copy again FOLDER PORT KEY` goes on with one. It prints one line of JSON when it
//! answers, and stops when it is asked to or when whoever started it is gone.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use nonlinear_core::testing::Bench;
use nonlinear_core::{Clock, Home, Store, SystemClock};
use nonlinear_server::{Log, Settings, StandIn, Window, close, listen, serve_until};
use nonlinear_wire::CopyKind;
use serde_json::json;
use tokio::signal::unix::{SignalKind, signal};
use tokio::sync::oneshot;

/// The clock with which a bench begins.
const BEGINNING: i64 = 1_700_000_000_000;

fn main() {
    let given: Vec<String> = std::env::args().skip(1).collect();
    let given: Vec<&str> = given.iter().map(String::as_str).collect();
    let (folder, port, key) = match given.as_slice() {
        ["new", issues] => (fill(issues.parse().expect("how many issues")), 0, None),
        ["again", folder, port, key] => {
            let port = port.parse().expect("a port");
            (PathBuf::from(folder), port, Some((*key).to_owned()))
        }
        _ => panic!("Use it like this: test_copy new ISSUES, or test_copy again FOLDER PORT KEY"),
    };
    let store = Store::open(Home::open(&folder).unwrap(), Arc::new(SystemClock)).unwrap();
    // Nothing here is about the disk, and that may be busy.
    store
        .with_writer(|conn| Ok(conn.pragma_update(None, "synchronous", false)?))
        .unwrap();
    let store = Arc::new(store);
    let runtime = tokio::runtime::Runtime::new().unwrap();
    runtime.block_on(run(Arc::clone(&store), &folder, port, key));
    runtime.shutdown_timeout(Duration::from_secs(1));
    if let Some(store) = Arc::into_inner(store) {
        close(store, &Log::standard());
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

async fn run(store: Arc<Store>, folder: &Path, port: u16, key: Option<String>) {
    let mut window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    if let Some(key) = key {
        window.key = key;
    }
    let key = window.key.clone();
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
    let mut out = io::stdout().lock();
    writeln!(
        out,
        "{}",
        json!({ "folder": folder, "port": port, "key": key })
    )
    .unwrap();
    out.flush().unwrap();
    drop(out);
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
