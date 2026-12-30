use std::path::Path;
use std::sync::Arc;

use nonlinear_core::testing::TestClock;
use nonlinear_core::{Home, Store};
use nonlinear_linear::{Keys, Secret};
use nonlinear_wire::CopyKind;
use tempfile::TempDir;

use crate::{App, Settings, StandIn, Window};

fn start(dir: &Path, copy: CopyKind) -> App {
    let home = Home::open(dir).unwrap();
    let store = Store::open(home, Arc::new(TestClock::new())).unwrap();
    let settings = Settings {
        window: Some(Window::new(Arc::new(StandIn::default()), copy).unwrap()),
        ..Settings::default()
    };
    let app = App::new(Arc::new(store), 1, settings).unwrap();
    assert_eq!(format!("{:?}", app.safe), "InMemory");
    app.store.start_worked().unwrap();
    app
}

#[test]
fn the_key_is_saved_read_and_forgotten_through_safe() {
    let dir = TempDir::new().unwrap();
    let app = start(&dir.path().join("board"), CopyKind::Test);
    let before = app.store.newest().unwrap();
    let keys = app.linear_keys().unwrap();
    assert!(keys.get().unwrap().is_none());
    assert!(app.store.linear_key_name().unwrap().is_none());
    keys.keep(&Secret::new("  invented\n".into()).unwrap())
        .unwrap();
    let name = app.store.linear_key_name().unwrap().unwrap();
    assert_eq!(app.safe.get(&name).unwrap().unwrap().open(), b"invented");
    keys.keep(&Secret::new("changed".into()).unwrap()).unwrap();
    assert_eq!(keys.get().unwrap().unwrap().open(), "changed");
    keys.forget().unwrap();
    keys.forget().unwrap();
    assert!(app.safe.get(&name).unwrap().is_none());
    assert!(keys.get().unwrap().is_none());
    assert_eq!(app.store.newest().unwrap(), before);

    let backup = app.store.back_up().unwrap();
    let key = Secret::new("invented".into()).unwrap();
    keys.keep(&key).unwrap();
    let ready = app.store.get_ready_to_go_back(&backup.dir).unwrap();
    let wait = app.store.takes_changes().unwrap_err().to_string();
    let saved = keys.keep(&Secret::new("changed".into()).unwrap());
    let forgotten = keys.forget();
    assert_eq!(saved.unwrap_err().to_string(), wait);
    assert_eq!(forgotten.unwrap_err().to_string(), wait);
    assert_eq!(keys.get().unwrap().unwrap().open(), key.open());
    ready.give_up();
}

#[test]
fn its_name_says_nothing_and_stays_after_a_start() {
    let dir = TempDir::new().unwrap();
    let app = start(dir.path(), CopyKind::Everyday);
    let key = Secret::new("invented".into()).unwrap();
    app.linear_keys().unwrap().keep(&key).unwrap();
    let name = app.store.linear_key_name().unwrap().unwrap();
    let word = name.strip_prefix("key.").unwrap();
    assert_eq!(word.len(), 16);
    assert!(word.bytes().all(|b| b.is_ascii_hexdigit()));
    let safe = app.safe.clone();
    drop(app);
    let mut again = start(dir.path(), CopyKind::Everyday);
    again.safe = safe;
    assert_eq!(again.store.linear_key_name().unwrap().unwrap(), name);
    assert_eq!(
        again.linear_keys().unwrap().get().unwrap().unwrap().open(),
        key.open()
    );
    let other_dir = TempDir::new().unwrap();
    let other = start(other_dir.path(), CopyKind::Test);
    other.linear_keys().unwrap().keep(&key).unwrap();
    assert_ne!(other.store.linear_key_name().unwrap().unwrap(), name);
}

#[test]
fn a_new_run_of_the_copy_keeps_the_key() {
    let dir = TempDir::new().unwrap();
    let app = start(&dir.path().join("board"), CopyKind::Everyday);
    let key = Secret::new("invented".into()).unwrap();
    app.linear_keys().unwrap().keep(&key).unwrap();
    for since in [1, 2] {
        let copy_dir = TempDir::new().unwrap();
        let copy = start(copy_dir.path(), CopyKind::Practice { since });
        assert!(copy.linear_keys().is_none());
        assert!(copy.store.linear_key_name().unwrap().is_none());
    }
    // A look into a backup has the name, but still has no way to the key.
    let backup = app.store.back_up().unwrap();
    let opened = app.store.open_backup(&backup.dir).unwrap();
    let look = start(&opened.folder, CopyKind::Backup { of: opened.of });
    assert_eq!(
        look.store.linear_key_name().unwrap(),
        app.store.linear_key_name().unwrap()
    );
    assert!(look.linear_keys().is_none());
    assert_eq!(
        app.linear_keys().unwrap().get().unwrap().unwrap().open(),
        key.open()
    );
}
