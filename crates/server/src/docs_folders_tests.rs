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
    let temp = tempfile::Builder::new()
        .prefix("test-")
        .tempdir_in("/tmp")
        .unwrap();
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
    let ask = |op| async {
        crate::window::answer(&app, &window, op, owner_ctx(), None, &mut None, false).await
    };
    desk.prepare(Answers {
        folder: Some(notes),
        ..Default::default()
    });
    let choice = ask(WindowOp::PickDocsFolder { replace: None })
        .await
        .unwrap();
    let request = owner_ctx();
    let add = WindowOp::AddDocsFolder {
        pick: choice["pick"].as_str().unwrap().into(),
        project: None,
        agents: false,
        hidden: false,
    };
    let add_again = || async {
        crate::window::answer(
            &app,
            &window,
            add.clone(),
            request.clone(),
            None,
            &mut None,
            false,
        )
        .await
    };
    let id = add_again().await.unwrap().as_i64().unwrap();
    assert_eq!(add_again().await.unwrap(), id);
    let read = |name, path: &str| for_agent(&app, &agent.ctx(), name, path.into(), 0);
    let missing = read("absent", "").unwrap_err().message;
    assert_eq!(read("notes", "").unwrap_err().message, missing);
    let mut hits = Vec::new();
    search(&app, &owner_ctx(), false, "visible", 10, &mut hits).unwrap();
    assert!(hits.is_empty());
    search(&app, &owner_ctx(), true, "visible", 10, &mut hits).unwrap();
    assert_eq!(hits.len(), 1);
    let change = |agents| WindowOp::ChangeDocsFolder {
        from: if agents { 0 } else { 2 },
        pick: None,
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
    let yes = owner_ctx();
    let share = || async {
        crate::window::answer(
            &app,
            &window,
            change(true),
            yes.clone(),
            None,
            &mut None,
            false,
        )
        .await
    };
    share().await.unwrap();
    desk.prepare(Answers::default());
    assert!(ask(change(true)).await.is_err());
    assert_eq!(share().await.unwrap(), id);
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
            visible: vec![],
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
        search(&app, &ctx, false, secret, 10, &mut hits).unwrap();
        assert!(hits.is_empty());
        search(&app, &ctx, false, "visible", 10, &mut hits).unwrap();
        assert_eq!(hits.len(), 1);
    }
    let here = temp.path().join("notes");
    let revisions = app.finder.notes.0.lock().unwrap().len();
    for i in (0..PAGE).rev() {
        fs::write(here.join(format!("entry-{i:03}.md")), "").unwrap();
    }
    let (some, omitted) = matching(&app, &agent.ctx(), false, "entry", 3).unwrap();
    assert_eq!((revisions, some.len(), omitted), (1, 3, PAGE - 3));
    let mut found = nonlinear_wire::Finds::default();
    crate::find::add_folders(&app, &agent.ctx(), false, "entry", 3, &mut found).unwrap();
    assert_eq!((found.total, found.more), (PAGE, PAGE - 3));
    fs::create_dir(here.join("z-folder")).unwrap();
    fs::write(here.join(".md"), "").unwrap();
    let first = read("notes", "").unwrap();
    let items = first["listing"]["entries"].as_array().unwrap();
    assert_eq!(items.len(), PAGE);
    assert_eq!(items[0]["name"], "z-folder");
    assert_eq!(items[1]["name"], ".md");
    let next = first["listing"]["next"].as_u64().unwrap() as u32;
    let last = for_agent(&app, &agent.ctx(), "notes", "".into(), next).unwrap();
    let items = last["listing"]["entries"].as_array().unwrap();
    assert_eq!(items.len(), 3);
    assert_eq!(items[2]["name"], "three");
    let preview = |path: &str, known| WindowOp::ReadDocsFolder {
        id,
        path: path.into(),
        words: String::new(),
        offset: 0,
        visible: vec![],
        known,
        reveal: false,
    };
    for (path, bytes) in [
        ("binary.txt", vec![0]),
        ("bad.png", b"not a picture".to_vec()),
        ("bad.pdf", vec![255]),
        ("large.txt", vec![b'a'; TEXT as usize + 1]),
    ] {
        fs::write(here.join(path), &bytes).unwrap();
        let answer = ask(preview(path, None)).await.unwrap();
        let file = &answer["file"];
        assert_eq!(file["size"], bytes.len());
        assert!(file["text"].is_null() && file["media"].is_null());
        let stamp = file["stamp"].as_str().unwrap().to_owned();
        assert_eq!(ask(preview(path, Some(stamp))).await.unwrap(), "unchanged");
    }
    let directory = ask(preview("", None)).await.unwrap();
    let times = WindowOp::ReadDocsFolder {
        id,
        path: String::new(),
        words: String::new(),
        offset: 0,
        visible: vec!["binary.txt".into()],
        known: Some(directory["listing"]["stamp"].as_str().unwrap().into()),
        reveal: false,
    };
    let file = ask(preview("binary.txt", None)).await.unwrap();
    assert_eq!(
        ask(times.clone()).await.unwrap()["times"][0][2],
        file["file"]["stamp"]
    );
    fs::write(here.join("binary.txt"), "readable").unwrap();
    assert_ne!(
        ask(times).await.unwrap()["times"][0][2],
        file["file"]["stamp"]
    );
    std::os::unix::fs::symlink(temp.path(), here.join("out")).unwrap();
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
    let moved = temp.path().join("moved");
    fs::rename(temp.path().join("notes"), &moved).unwrap();
    fs::create_dir(temp.path().join("notes")).unwrap();
    assert_eq!(read("notes", "three.md").unwrap_err().message, missing);
    let look = WindowOp::ReadDocsFolder {
        id,
        path: String::new(),
        words: String::new(),
        offset: 0,
        known: None,
        visible: vec![],
        reveal: false,
    };
    assert_eq!(ask(look).await.unwrap(), "different");
    desk.prepare(Answers {
        folder: Some(moved),
        ..Default::default()
    });
    let picked = ask(WindowOp::PickDocsFolder { replace: Some(id) })
        .await
        .unwrap();
    let again = WindowOp::ChangeDocsFolder {
        id,
        from: 1,
        project,
        hidden: true,
        agents: true,
        pick: Some(picked["pick"].as_str().unwrap().into()),
    };
    desk.prepare(Answers::default());
    assert!(ask(again.clone()).await.is_err());
    desk.prepare(Answers {
        yes: true,
        ..Default::default()
    });
    assert_eq!(ask(again).await.unwrap(), id);
    assert_eq!(
        read("notes", "three.md").unwrap()["file"]["text"],
        "visible words"
    );
    desk.prepare(Answers::default());
    ask(change(false)).await.unwrap();
    assert_eq!(share().await.unwrap(), id);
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
