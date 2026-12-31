#![allow(clippy::unwrap_used)]
use super::*;
use crate::{Answers, Settings, StandIn, Window};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_wire::CopyKind;
use std::{fs, sync::Arc};

#[tokio::test]
async fn docs_folders_share_only_after_the_mac_says_yes_and_never_share_passwords() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "test");
    let project = Some(
        b.store
            .add_project(
                &owner_ctx(),
                serde_json::from_value(json!({"name":"test","team":"TST"})).unwrap(),
            )
            .unwrap(),
    );
    let temp = tempfile::Builder::new().prefix("test-").tempdir().unwrap();
    let notes = temp.path().join("notes");
    fs::create_dir_all(notes.join(".hidden")).unwrap();
    let secret = "word-only-in-this-test";
    fs::write(notes.join("keys.env"), secret).unwrap();
    fs::write(notes.join("one.md"), format!("PRIVATE KEY-----{secret}")).unwrap();
    fs::write(notes.join(".hidden/two.md"), secret).unwrap();
    fs::write(notes.join("three.md"), "visible words").unwrap();
    let desk = Arc::new(StandIn::default());
    let window = Window::new(desk.clone(), CopyKind::Test).unwrap();
    let mut settings = Settings::default();
    settings.watching.user = Some(temp.path().to_owned());
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    app.store.start_worked().unwrap();
    let ask =
        |op| async { crate::window::answer(&app, &window, op, owner_ctx(), None, &mut None).await };
    desk.prepare(Answers {
        folder: Some(notes),
        ..Default::default()
    });
    let choice = ask(WindowOp::PickDocsFolder).await.unwrap();
    let id = ask(WindowOp::AddDocsFolder {
        pick: choice["pick"].as_str().unwrap().into(),
        project: None,
        agents: false,
        hidden: false,
    })
    .await
    .unwrap()
    .as_i64()
    .unwrap();
    let read = |name, path: &str| for_agent(&app, &agent.ctx(), name, path.into(), 0);
    let missing = read("absent", "").unwrap_err().message;
    assert_eq!(read("notes", "").unwrap_err().message, missing);
    let change = |agents| WindowOp::ChangeDocsFolder {
        id,
        agents,
        project,
        hidden: true,
    };
    desk.prepare(Answers::default());
    assert!(ask(change(true)).await.is_err());
    assert_eq!(list(&app, &agent.ctx(), false).unwrap(), json!([]));
    desk.prepare(Answers {
        yes: true,
        ..Default::default()
    });
    ask(change(true)).await.unwrap();
    assert_eq!(
        read("notes", "three.md").unwrap()["file"]["text"],
        "visible words"
    );
    assert_eq!(
        read("notes", "").unwrap()["listing"]["entries"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    for path in ["keys.env", "one.md"] {
        assert_eq!(read("notes", path).unwrap_err().message, missing);
        let look = |reveal| WindowOp::ReadDocsFolder {
            id,
            path: path.into(),
            words: String::new(),
            offset: 0,
            known: None,
            reveal,
        };
        assert_eq!(ask(look(false)).await.unwrap(), "protected");
        assert!(
            ask(look(true)).await.unwrap()["file"]["text"]
                .as_str()
                .unwrap()
                .contains(secret)
        );
    }
    for ctx in [owner_ctx(), agent.ctx()] {
        let mut hits = Vec::new();
        search(&app, &ctx, secret, 10, &mut hits).unwrap();
        assert!(hits.is_empty());
        search(&app, &ctx, "visible", 10, &mut hits).unwrap();
        assert_eq!(hits.len(), 1);
    }
    std::os::unix::fs::symlink(temp.path(), temp.path().join("notes/out")).unwrap();
    for open_in in [true, false] {
        assert!(
            ask(WindowOp::ShowDocsItem {
                id,
                path: "out".into(),
                open_in
            })
            .await
            .is_err()
        );
    }
    assert!(
        ask(WindowOp::ShowDocsItem {
            id,
            path: "keys.env".into(),
            open_in: true
        })
        .await
        .is_err()
    );
    desk.prepare(Answers::default());
    ask(change(false)).await.unwrap();
    assert_eq!(read("notes", "three.md").unwrap_err().message, missing);
    for entry in fs::read_dir(app.store.dir()).unwrap() {
        let file = entry.unwrap().path();
        if file.is_file() {
            assert!(
                !fs::read(file)
                    .unwrap()
                    .windows(secret.len())
                    .any(|s| s == secret.as_bytes())
            )
        }
    }
}

#[test]
fn docs_folders_fifty_thousand_files_dont_hold_a_claim() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "test");
    let issue = b.issue("one");
    let temp = tempfile::Builder::new().prefix("test-").tempdir().unwrap();
    let folder = b.store.pick_docs_folder(temp.path(), None).unwrap();
    b.store
        .add_docs_folder(&owner_ctx(), &folder, None, false, false)
        .unwrap();
    for i in 0..50_000 {
        fs::File::create(temp.path().join(i.to_string())).unwrap();
    }
    let app = App::new(Arc::new(b.store), 1, Settings::default()).unwrap();
    let (send, started) = std::sync::mpsc::channel();
    std::thread::scope(|scope| {
        let scan = scope.spawn(|| {
            let root = places(&app, &owner_ctx()).unwrap()[0].open().unwrap();
            let mut count = 0;
            entries(&root, "", false, |_| {
                count += 1;
                if count == 1 {
                    send.send(()).unwrap()
                }
                true
            })
            .unwrap();
            assert_eq!(count, 50_000);
        });
        started.recv().unwrap();
        let start = Instant::now();
        app.store.claim(&agent.ctx(), &issue, false, &[]).unwrap();
        let elapsed = start.elapsed();
        assert!(elapsed < Duration::from_millis(20), "{elapsed:?}");
        scan.join().unwrap();
    });
}
