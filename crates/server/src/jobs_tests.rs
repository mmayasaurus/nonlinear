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
