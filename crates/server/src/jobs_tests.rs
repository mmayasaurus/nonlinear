//! What only the inside of `jobs.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::{Arc, Mutex};

use nonlinear_core::testing::TestClock;
use nonlinear_core::{Home, Store};
use tempfile::TempDir;

use super::forget_with;
use crate::door::{App, Settings};
use crate::log::Log;

fn with_log() -> (TempDir, App, Arc<Mutex<Vec<String>>>) {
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
    (dir, app, lines)
}

#[test]
fn a_pause_in_the_middle_of_a_job_is_quiet() {
    use nonlinear_core::CoreError::GoingBack;
    let (_dir, app, lines) = with_log();
    let went = super::try_it(&app, "emptying", |_| Err::<(), _>(GoingBack));
    let ok = super::attempt(&app, "cleanup", true, |_| Err(GoingBack));
    super::telling(&app.store, &app.settings.log, || Err(GoingBack));
    let result = super::backup_job(&app.store, &app.settings.log, &app.live, |_| Err(GoingBack));
    assert!(matches!(result.recv().unwrap(), Err(GoingBack)));
    let lines = lines.lock().unwrap();
    assert!(lines.is_empty(), "{lines:?}");
    assert!(ok && matches!(went, super::Went::Nowhere));
}

/// It would refuse a start that has worked, or end all the regular jobs.
#[test]
fn a_crash_while_forgetting_what_was_told_is_one_line_and_nothing_else() {
    let (_dir, app, lines) = with_log();
    for _ in 0..3 {
        forget_with(&app, |_| panic!("a secret in a crash"));
    }
    let lines = lines.lock().unwrap();
    let words = "forgetting what the owner has been told crashed";
    assert_eq!(lines.len(), 1, "{lines:?}");
    assert!(lines[0].ends_with(words), "{lines:?}");
}
