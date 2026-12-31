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
        let copy = start(
            copy_dir.path(),
            CopyKind::Practice {
                since,
                filled: nonlinear_wire::PracticeFrom::Linear,
            },
        );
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

const BAD: &str = "other-invented-key";

fn no_key(bytes: &[u8]) {
    for key in [nonlinear_linear::stand_in::KEY, BAD] {
        assert!(!bytes.windows(key.len()).any(|part| part == key.as_bytes()));
    }
}

async fn call(app: &Arc<App>, op: impl serde::Serialize) -> (u16, serde_json::Value) {
    use axum::body::Body;
    use axum::http::Request;
    use http_body_util::BodyExt;
    use serde_json::json;
    use tower::ServiceExt;

    let key = &app.settings.window.as_ref().unwrap().key;
    let body = json!({
        "request_id": uuid::Uuid::new_v4(), "place": {"program":"window", "folder":"/"},
        "op": {"window":op}
    });
    let request = Request::post("/v1/call")
        .header("host", "127.0.0.1:1")
        .header("authorization", format!("Bearer {key}"))
        .body(Body::from(body.to_string()))
        .unwrap();
    let reply = app.clone().router().oneshot(request).await.unwrap();
    let status = reply.status().as_u16();
    let bytes = reply.into_body().collect().await.unwrap().to_bytes();
    no_key(&bytes);
    (status, serde_json::from_slice(&bytes).unwrap())
}

#[tokio::test]
async fn the_window_checks_before_it_replaces_a_key() {
    use nonlinear_linear::stand_in::{KEY, Reply, Server};
    use serde_json::json;

    // Without the stand-in, even a saved key has nowhere to go in a test.
    let alone = TempDir::new().unwrap();
    let board = Arc::new(start(alone.path(), CopyKind::Everyday));
    board
        .linear_keys()
        .unwrap()
        .keep(&Secret::new(KEY.into()).unwrap())
        .unwrap();
    let held = board.busy.with("Linear key").unwrap();
    let ((_, refused), ()) = tokio::join!(call(&board, "practice_teams"), async {
        tokio::time::sleep(std::time::Duration::from_millis(30)).await;
        drop(held);
    });
    assert!(refused.to_string().contains("can't contact Linear"));

    let mut count = 0;
    let linear = Server::new(move |request| {
        count += 1;
        match count {
            1 => request.sample(0, 0, 0),
            2 => Reply::json(
                401,
                json!({"errors":[{"message":format!("Refused {KEY}")}]}),
            ),
            3 => Reply::json(
                403,
                json!({"errors":[{"message":"Personal API keys are disabled"}]}),
            ),
            _ => Reply::Disconnect,
        }
    })
    .unwrap();
    let dir = TempDir::new().unwrap();
    let mut app = start(dir.path(), CopyKind::Test);
    let desk = Arc::new(StandIn::default());
    let window = app.settings.window.as_mut().unwrap();
    window.desk = desk.clone();
    window.linear_port = Some(linear.port());
    app.settings.log = crate::Log::new(|line| no_key(line.as_bytes()));
    let app = Arc::new(app);
    let ask = async |text: &str| {
        desk.type_secret(crate::Secret::new(text.as_bytes().to_vec()));
        call(&app, "ask_linear_key").await
    };
    let (status, saved) = ask(&format!("  {KEY}\n")).await;
    assert_eq!(status, 200, "{saved}");
    let info = json!({"whose":"Person 1","workspace":"Tests","since":app.store.now()});
    assert_eq!(saved["ok"], info);
    let keys = app.linear_keys().unwrap();
    assert!(keys.get().unwrap().unwrap().open() == KEY);
    assert_eq!(ask(BAD).await.1["detail"]["kind"], "rejected");
    let (_, rejected) = ask(KEY).await;
    assert!(
        rejected["detail"]["theirs"]
            .as_str()
            .unwrap()
            .contains("Refused")
    );
    assert_eq!(ask(KEY).await.1["detail"]["kind"], "not_allowed");
    let (status, cancelled) = call(&app, "ask_linear_key").await;
    assert_eq!(status, 200);
    assert_eq!(cancelled.get("ok"), Some(&json!(null)));
    assert_eq!(call(&app, json!({"ask_linear_key": KEY})).await.0, 400);
    assert_eq!(ask(" \n").await.1["detail"]["kind"], "empty");
    assert_eq!(ask("two\nparts").await.1["detail"]["kind"], "broken");
    assert_eq!(ask(KEY).await.1["detail"]["kind"], "away");
    assert_eq!(linear.calls(), 5);
    assert_eq!(call(&app, "linear_key").await.1["ok"], info);
    assert!(keys.get().unwrap().unwrap().open() == KEY);
    assert_eq!(call(&app, "forget_linear_key").await.0, 200);
    assert!(keys.get().unwrap().is_none());
    assert_eq!(
        call(&app, "linear_key").await.1.get("ok"),
        Some(&json!(null))
    );
    for entry in std::fs::read_dir(dir.path()).unwrap() {
        let path = entry.unwrap().path();
        if path.is_file() {
            let bytes = std::fs::read(path).unwrap();
            no_key(&bytes);
        }
    }
}
