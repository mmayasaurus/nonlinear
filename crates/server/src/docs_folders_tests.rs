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
        agent_write: false,
        write: false,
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
        agent_write: false,
        write: false,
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
        agent_write: false,
        write: false,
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

    let allow = WindowOp::ChangeDocsFolder {
        id,
        from: 3,
        pick: None,
        project,
        agents: false,
        hidden: false,
        agent_write: false,
        write: true,
    };
    let save = |path: &str| WindowOp::WriteDocsText {
        id,
        revision: 4,
        edit: nonlinear_wire::DocsEdit::Text {
            path: path.into(),
            base: "visible words".into(),
            text: "changed".into(),
        },
    };
    desk.prepare(Answers::default());
    assert!(ask(allow.clone()).await.is_err());
    assert!(ask(save("three.md")).await.is_err());
    desk.prepare(Answers {
        yes: true,
        ..Default::default()
    });
    ask(allow).await.unwrap();
    for path in ["../three.md", "keys.env", "one.md", ".hidden/two.md"] {
        assert!(ask(save(path)).await.is_err());
    }
    assert!(app.store.docs_changes(&agent.ctx(), id, None).is_err());
    assert!(
        app.store
            .docs_changes(&owner_ctx(), id, None)
            .unwrap()
            .is_empty()
    );
    let number = ask(save("three.md")).await.unwrap().as_i64().unwrap();
    let changes = ask(WindowOp::DocsChanges {
        before: None,
        limit: None,
        id,
        change: Some(number),
    })
    .await
    .unwrap();
    assert_eq!(changes[0]["before"], "visible words");
    assert_eq!(changes[0]["confirmed"], true);
    assert_eq!(changes[0]["after"], "changed");
    let seen = ask(preview("three.md", None)).await.unwrap();
    assert_eq!(
        seen["file"]["edited"],
        json!([changes[0]["at"], "owner", number])
    );
    let older = ask(WindowOp::DocsChanges {
        id,
        change: None,
        before: Some(number),
        limit: Some(1),
    })
    .await
    .unwrap();
    assert_eq!(older["total"], 1);
    assert_eq!(older["lines"], json!([]));
    // Another file can take this name without changing a single byte.
    let replacement = temp.path().join("replacement.md");
    fs::write(&replacement, "changed").unwrap();
    fs::rename(replacement, temp.path().join("moved/three.md")).unwrap();
    let seen = ask(preview("three.md", None)).await.unwrap();
    assert!(seen["file"]["edited"][0].is_number());
    assert!(seen["file"]["edited"][1].is_null());
    assert!(seen["file"]["edited"][2].is_null());
    fs::write(temp.path().join("moved/three.md"), "visible words").unwrap();
    let seen = ask(preview("three.md", None)).await.unwrap();
    assert_eq!(seen["file"]["recovery"]["change"], number);
    assert_eq!(seen["file"]["recovery"]["draft"], "changed");
    assert_eq!(seen["file"]["text"], "visible words");
    assert_eq!(seen["file"]["edited"][1], "outside");
    assert!(seen["file"]["edited"][2].is_null());

    use nonlinear_wire::DocsEdit;
    let put = |edit| {
        ask(WindowOp::WriteDocsText {
            id,
            revision: 4,
            edit,
        })
    };
    let create = |path: &str| DocsEdit::Create { path: path.into() };
    assert!(put(create("THREE.md")).await.is_err());
    assert!(put(create(".env")).await.is_err());
    assert!(put(create("../other.txt")).await.is_err());
    let here = temp.path().join("moved");
    let created = put(create("draft.md")).await.unwrap().as_i64().unwrap();
    assert_eq!(fs::read_to_string(here.join("draft.md")).unwrap(), "");
    let rename = |to: &str| DocsEdit::Rename {
        path: "draft.md".into(),
        base: String::new(),
        to: to.into(),
    };
    assert!(put(rename("three.md")).await.is_err());
    assert!(put(rename("keys.env")).await.is_err());
    // A program starting during the rename can keep a duplicate of the
    // locked descriptor until exec. Undo must not wait for it to start.
    let (send, receive) = std::sync::mpsc::channel();
    *app.store.before_docs_exchange.lock().unwrap() = Some(Box::new(move |file| {
        send.send(file.try_clone().unwrap()).unwrap();
    }));
    let renamed = put(rename("next.md")).await.unwrap().as_i64().unwrap();
    assert!(here.join("next.md").is_file());
    let seen = ask(preview("next.md", None)).await.unwrap();
    assert_eq!(seen["file"]["edited"][1], "owner");
    assert_eq!(seen["file"]["edited"][2], renamed);
    let inherited = receive.try_recv().unwrap();
    put(DocsEdit::Restore { change: renamed }).await.unwrap();
    drop(inherited);
    let busy = fs::File::open(here.join("draft.md")).unwrap();
    busy.try_lock().unwrap();
    let refused = put(rename("next.md")).await.unwrap_err();
    assert!(refused.detail.get("uncertain").is_none());
    assert!(here.join("draft.md").is_file());
    assert!(!here.join("next.md").exists());
    busy.unlock().unwrap();
    let throw = || DocsEdit::Trash {
        path: "draft.md".into(),
        base: String::new(),
    };
    desk.prepare(Answers::default());
    let refused = put(throw()).await.unwrap_err();
    assert!(refused.detail.get("uncertain").is_none());
    assert!(here.join("draft.md").is_file());
    let trash = temp.path().join("trash");
    desk.prepare(Answers {
        trash: Some(trash.clone()),
        ..Default::default()
    });
    let removed = put(throw()).await.unwrap().as_i64().unwrap();
    assert!(!here.join("draft.md").exists());
    assert!(trash.join("draft.md").is_file());
    put(DocsEdit::Restore { change: removed }).await.unwrap();
    // The name is back, but belongs to another inode now. Undoing creation
    // must not put this one into Trash too.
    assert!(put(DocsEdit::Restore { change: created }).await.is_err());
    assert!(here.join("draft.md").is_file());
    assert_eq!(
        fs::read_to_string(here.join("three.md")).unwrap(),
        "visible words"
    );

    // Access to read and permission to edit are separate choices. A read
    // before granting access or before an outside save cannot replace it.
    let access = |from, agent_write| WindowOp::ChangeDocsFolder {
        id,
        from,
        pick: None,
        project,
        agents: true,
        agent_write,
        hidden: false,
        write: true,
    };
    let stamp = || {
        read("notes", "three.md").unwrap()["file"]["stamp"]
            .as_str()
            .unwrap()
            .to_owned()
    };
    let edit = |ctx: &Ctx, path: &str, from: String| {
        edit_shared(&app, ctx, "notes", path.into(), from, "agent edit".into())
    };
    desk.prepare(Answers {
        yes: true,
        ..Default::default()
    });
    ask(access(4, false)).await.unwrap();
    let earlier = stamp();
    assert!(edit(&agent.ctx(), "three.md", earlier.clone()).is_err());
    desk.prepare(Answers::default());
    assert!(ask(access(5, true)).await.is_err());
    desk.prepare(Answers {
        yes: true,
        ..Default::default()
    });
    ask(access(5, true)).await.unwrap();
    assert!(edit(&agent.ctx(), "three.md", earlier).is_err());
    for path in ["keys.env", "one.md", ".hidden/two.md", "../test.md"] {
        assert_eq!(
            edit(&agent.ctx(), path, stamp()).unwrap_err().message,
            missing
        );
    }
    for (path, source, executable) in [
        ("run.sh", "echo test", false),
        ("Makefile", "all:", false),
        ("package.json", "{}", false),
        ("start.txt", "#!/bin/sh", false),
        ("run.md", "words", true),
    ] {
        use std::os::unix::fs::PermissionsExt;
        let file = here.join(path);
        fs::write(&file, source).unwrap();
        if executable {
            fs::set_permissions(&file, fs::Permissions::from_mode(0o700)).unwrap();
        }
        let from = read("notes", path).unwrap()["file"]["stamp"]
            .as_str()
            .unwrap()
            .to_owned();
        assert!(edit(&agent.ctx(), path, from).is_err(), "{path}");
        assert_eq!(fs::read_to_string(file).unwrap(), source);
    }
    let old = stamp();
    fs::write(here.join("three.md"), "new words").unwrap();
    assert!(edit(&agent.ctx(), "three.md", old).is_err());
    let ctx = agent.ctx();
    let version = stamp();
    let saved = edit(&ctx, "three.md", version.clone()).unwrap();
    assert_eq!(edit(&ctx, "three.md", version).unwrap(), saved);
    let change = saved.as_i64().unwrap();
    let history = app
        .store
        .docs_changes(&owner_ctx(), id, Some(change))
        .unwrap();
    assert_eq!(history[0].by, "agent-a");
    assert_eq!(history[0].before.as_deref(), Some("new words"));
    assert_eq!(
        fs::read_to_string(here.join("three.md")).unwrap(),
        "agent edit"
    );
    let last = stamp();
    desk.prepare(Answers::default());
    ask(access(6, false)).await.unwrap();
    assert!(edit(&agent.ctx(), "three.md", last).is_err());
    ask(WindowOp::WriteDocsText {
        id,
        revision: 7,
        edit: DocsEdit::Restore { change },
    })
    .await
    .unwrap();
    assert_eq!(
        fs::read_to_string(here.join("three.md")).unwrap(),
        "new words"
    );
}
