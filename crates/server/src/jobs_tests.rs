//! What only the inside of `jobs.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::{Arc, Mutex};

use nonlinear_core::testing::TestClock;
use nonlinear_core::{Home, Store};
use tempfile::TempDir;

use super::forget_with;
use crate::door::{App, Settings};
use crate::log::Log;

/// It would refuse a start that has worked, or end all the regular jobs.
#[test]
fn a_crash_while_forgetting_what_was_told_is_one_line_and_nothing_else() {
    let dir = TempDir::new().unwrap();
    let home = Home::open(&dir.path().join("data")).unwrap();
    let store = Arc::new(Store::open(home, Arc::new(TestClock::new())).unwrap());
    let lines = Arc::<Mutex<Vec<String>>>::default();
    let settings = Settings {
        log: {
            let lines = Arc::clone(&lines);
            Log::new(move |line| lines.lock().unwrap().push(line.into()))
        },
        ..Settings::default()
    };
    let app = App::new(store, 0, settings).unwrap();
    for _ in 0..3 {
        forget_with(&app, |_| panic!("a secret in a crash"));
    }
    let lines = lines.lock().unwrap();
    let words = "forgetting what the owner has been told crashed";
    assert_eq!(lines.len(), 1, "{lines:?}");
    assert!(lines[0].ends_with(words), "{lines:?}");
}

#[test]
fn when_the_server_stops_the_backup_leaves_its_files_alone() {
    let b = nonlinear_core::testing::Bench::new();
    let store = Arc::new(b.store);
    let live = Arc::new(crate::live::Live::new().unwrap());
    let sha = "0".repeat(64);
    let dir = b.dir.path().join("backups/files/00");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join(&sha), b"changed").unwrap();
    live.end();
    super::back_up(&store, &Log::new(|_| ()), &live)
        .recv()
        .unwrap()
        .unwrap();
    assert!(store.files_may_stay_longer().is_empty());
}
