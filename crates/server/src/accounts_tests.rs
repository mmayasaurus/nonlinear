use std::sync::Arc;
use std::time::Instant;

use nonlinear_core::testing::TestClock;
use nonlinear_core::{Home, Store};
use nonlinear_wire::{AiProgram, WhichAccount};
use tempfile::TempDir;

use super::ask;
use crate::door::{App, Settings};
use crate::log::Log;

/// Whoever asked before an account went, and hears only after that, gets no old list.
#[test]
fn what_was_said_before_an_account_went_answers_nobody_after_it() {
    let dir = TempDir::new().unwrap();
    let home = Home::open(&dir.path().join("data")).unwrap();
    let clock = Arc::new(TestClock::new());
    let store = Arc::new(Store::open(home, clock.clone()).unwrap());
    let settings = Settings {
        log: Log::new(|_| {}),
        ..Settings::default()
    };
    let app = App::new(store, 1, settings).unwrap();
    let owner = nonlinear_core::testing::owner_ctx();
    let new = nonlinear_wire::NewAccount {
        program: AiProgram::Claude,
        label: "Second".into(),
        own_key: false,
        usual: false,
    };
    app.store.add_account(&owner, &new, "second").unwrap();
    let since = Instant::now();
    let first = ask(&app, since).unwrap();
    clock.advance(1000);
    // Somebody else has asked meanwhile, and that is good enough.
    assert_eq!(ask(&app, since).unwrap().asked_at, first.asked_at);
    let going = WhichAccount {
        program: AiProgram::Claude,
        id: Some(1),
    };
    app.store
        .remove_account(&nonlinear_core::testing::owner_ctx(), going, &[])
        .unwrap();
    let alone = app.asked.alone(going);
    let meanwhile = ask(&app, since).unwrap();
    assert_eq!(meanwhile.going, Some(going));
    assert_eq!(meanwhile.accounts, first.accounts);
    assert_eq!(meanwhile.asked_at, first.asked_at);
    drop(alone);
    let after = ask(&app, since).unwrap();
    assert_eq!((after.going, after.asked_at), (None, first.asked_at + 1000));
}
