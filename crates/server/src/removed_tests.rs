use std::fs;
use std::path::Path;
use std::sync::{Arc, mpsc};
use std::time::Duration;

use nonlinear_core::testing::{TestClock, owner_ctx};
use nonlinear_core::{Home, NewAccount, Store};
use nonlinear_wire::{AiProgram, CopyKind, WhichAccount};
use tempfile::TempDir;

use super::{has_gone, once_more};
use crate::desk::{Answers, StandIn};
use crate::door::{App, Settings};
use crate::log::Log;
use crate::programs::Places;
use crate::window::Window;

const LONG: Duration = Duration::from_secs(60);

/// What the Mac says counts for less than what is there.
#[test]
fn what_is_there_counts_and_not_what_the_mac_says() {
    let dir = TempDir::new().unwrap();
    let folder = |name: &str| {
        let folder = dir.path().join(name);
        fs::create_dir(&folder).unwrap();
        folder
    };
    let never = || false;
    let (stays, to) = (folder("stays"), dir.path().join("moved"));
    let said = has_gone(&stays, || Ok(()), LONG, never);
    assert!(said.unwrap_err().contains("still there"));
    let goes = stays.clone();
    let moves = move || {
        fs::rename(goes, to).unwrap();
        Err("It says no.".to_owned())
    };
    assert_eq!(has_gone(&stays, moves, LONG, never), Ok(()));

    let other = folder("other");
    assert_eq!(
        has_gone(&other, || Err("No.".into()), LONG, never),
        Err("No.".into())
    );
    let crashes = || -> Result<(), String> { panic!("a Mac that crashes") };
    let said = has_gone(&other, crashes, LONG, never);
    assert!(said.unwrap_err().contains("crashed"));
}

/// Neither for longer than its time, nor when the server ends.
#[test]
fn a_mac_that_never_answers_holds_nobody_up() {
    let dir = TempDir::new().unwrap();
    for (most, is_over) in [(Duration::from_millis(1), false), (LONG * 60, true)] {
        // It hangs until the test is done with it.
        let (hangs, held) = mpsc::channel::<()>();
        let never = move || {
            let _ = held.recv_timeout(LONG);
            Ok(())
        };
        // If the time limit goes missing, fail on the second poll instead of hanging.
        let polled = std::cell::Cell::new(false);
        let said = has_gone(dir.path(), never, most, || {
            assert!(!polled.replace(true), "waited past the limit");
            is_over
        });
        assert!(said.unwrap_err().contains("didn't answer in time"));
        drop(hangs);
    }
}

/// The list in a data folder that was moved away can be an old one by now.
#[tokio::test]
async fn nothing_goes_on_while_the_data_folder_is_away_or_chats_are_paused() {
    let dir = TempDir::new().unwrap();
    let (data, away) = (dir.path().join("data"), dir.path().join("away"));
    let desk = Arc::new(StandIn::default());
    desk.prepare(Answers {
        trash: Some(dir.path().join("Trash")),
        ..Answers::default()
    });
    let store = Store::open(Home::open(&data).unwrap(), Arc::new(TestClock::new())).unwrap();
    let store = Arc::new(store);
    let places = Places::under(&dir.path().join("home"));
    let name = format!("claude-{}", "0123456789abcdef".repeat(2));
    let folder = places.accounts.join(&name);
    fs::create_dir_all(&folder).unwrap();
    // With a key, so that no program has to be there.
    let new = NewAccount {
        label: "Second".into(),
        program: AiProgram::Claude,
        own_key: true,
        usual: false,
    };
    let id = store.add_account(&owner_ctx(), &new, &name).unwrap();
    let which = WhichAccount {
        program: AiProgram::Claude,
        id,
    };
    store.remove_account(&owner_ctx(), which, &[]).unwrap();
    let settings = Settings {
        log: Log::new(|_| {}),
        window: Some(Window::new(desk.clone(), CopyKind::Test).unwrap()),
        places: Some(places),
        ..Settings::default()
    };
    let app = Arc::new(App::new(store, 1, settings).unwrap());
    let is_there = |folder: &Path| folder.is_dir();
    fs::rename(&data, &away).unwrap();
    let op = nonlinear_wire::WindowOp::RemoveAccount {
        account: WhichAccount {
            program: AiProgram::Claude,
            id: None,
        },
        moves: Vec::new(),
    };
    let window = app.settings.window.as_ref().unwrap();
    let answer = crate::window::answer(&app, window, op, owner_ctx(), None, &mut None, false).await;
    assert_eq!(
        answer.unwrap_err().status,
        axum::http::StatusCode::SERVICE_UNAVAILABLE
    );
    once_more(&app);
    assert!(is_there(&folder) && desk.asked().is_empty());
    fs::rename(&away, &data).unwrap();
    app.stop_chats().unwrap();
    once_more(&app);
    assert!(is_there(&folder) && desk.asked().is_empty());
    app.allow_chats();
    once_more(&app);
    assert!(!is_there(&folder));
}
