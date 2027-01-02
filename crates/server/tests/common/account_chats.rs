use super::*;
use nonlinear_server::Places;

fn with_program(
    program: &str,
    script: &str,
    places_at_once: usize,
) -> (Server, Agent, tempfile::TempDir) {
    with_desk(
        program,
        script,
        places_at_once,
        Arc::new(StandIn::default()),
    )
}

fn with_desk(
    program: &str,
    script: &str,
    places_at_once: usize,
    desk: Arc<StandIn>,
) -> (Server, Agent, tempfile::TempDir) {
    let home = tempfile::tempdir().unwrap();
    let places = Places::under(home.path());
    fs::create_dir_all(&places.search[0]).unwrap();
    stand_in(&places.search[0].join(program), script);
    let window = Window::new(desk, CopyKind::Test).unwrap();
    let key = window.key.clone();
    let s = Server::with(|settings| {
        settings.window = Some(window);
        settings.chats_at_once = places_at_once;
        settings.talk_with = Some(nonlinear_server::talk::on_accounts(&places));
        settings.places = Some(places);
    });
    let page = Agent { key, ..s.owner() };
    (s, page, home)
}

// The clock can take the request before the window's call does.
async fn waiting(s: &Server, page: &Agent, chat: i64, why: Value) -> Value {
    tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            let open = page_of(s, page, chat).await;
            if open["chat"]["state"]["waits"] == why {
                return open;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap()
}

#[tokio::test]
async fn a_slow_codex_start_leaves_another_account_free() {
    let (s, page, home) = with_program("codex", include_str!("../stand-ins/codex"), 2);
    let other = nonlinear_wire::NewAccount {
        label: "Other".into(),
        program: AiProgram::Codex,
        own_key: false,
        usual: false,
    };
    fs::create_dir_all(Places::under(home.path()).accounts.join("second")).unwrap();
    let id = s
        .store
        .add_account(&owner_ctx(), &other, "second")
        .unwrap()
        .unwrap();
    let models = s.call(&page, chats(json!("models"))).await.ok();
    assert_eq!(models.as_array().unwrap().len(), 2, "{models}");
    let chat = |account| {
        s.store
            .chat_new(
                &owner_ctx(),
                &NewChat {
                    place: ChatPlace::Account {
                        program: AiProgram::Codex,
                        account,
                    },
                    model: "model-1".into(),
                },
            )
            .unwrap()
    };
    let (slow, fast) = (chat(Some(id)), chat(None));
    fs::write(home.path().join("hold"), "").unwrap();
    s.call(&page, say(slow, "one")).await.ok();
    until(|| home.path().join("waiting").exists()).await;
    s.call(&page, say(fast, "two")).await.ok();
    let answered = tokio::time::timeout(Duration::from_secs(5), ended(&s, fast)).await;
    fs::write(home.path().join("release"), "").unwrap();
    answered.unwrap();
    assert_eq!(page_of(&s, &page, fast).await["said"][1]["words"], "reply");
    ended(&s, slow).await;
}

#[tokio::test]
async fn codex_shares_one_program_but_never_a_turn_or_a_paid_key() {
    let (s, page, home) = with_program("codex", include_str!("../stand-ins/codex"), 1);
    let models = s.call(&page, chats(json!("models"))).await.ok();
    assert_eq!(models.as_array().unwrap().len(), 1, "{models}");
    let steps = models[0]["can"][0]["steps"]["steps"].as_array().unwrap();
    assert_eq!(
        steps.iter().map(|s| &s["value"]).collect::<Vec<_>>(),
        ["low", "high"]
    );
    let missing = kept(&s);
    s.call(&page, say(missing, "kept")).await.ok();
    let open = waiting(&s, &page, missing, json!("no_program")).await;
    assert_eq!(open["said"][0]["state"], "waits");
    let a = begin(&s, &page).await;
    let b = begin(&s, &page).await;
    s.call(&page, say(a, "unsafe")).await.ok();
    ended(&s, a).await;
    let bad = page_of(&s, &page, a).await;
    assert_eq!(bad["said"][1]["words"], "");
    assert!(bad["said"][1]["state"]["failed"].is_string(), "{bad}");
    s.call(&page, say(b, "hello")).await.ok();
    ended(&s, b).await;
    let good = page_of(&s, &page, b).await;
    assert_eq!(good["said"][1]["words"], "reply", "{good}");
    assert_eq!(good["limit"]["used"], 36.0);
    let failed = begin(&s, &page).await;
    s.store
        .set_chat_context(
            &owner_ctx(),
            &format!("chat-context.talk.memory.chat.{failed}"),
            &Value::Null,
            &json!("read"),
        )
        .unwrap();
    s.call(&page, say(failed, "failure")).await.ok();
    ended(&s, failed).await;
    assert!(home.path().join("read-only").exists());
    let partial = page_of(&s, &page, failed).await;
    assert_eq!(partial["said"][1]["words"], "reply", "{partial}");
    assert!(
        partial["said"][1]["state"]["failed"].is_string(),
        "{partial}"
    );
    // A text-only chat must stop before sending even if the account loads its own rules.
    fs::write(home.path().join("personal-rules"), "").unwrap();
    let personal = begin(&s, &page).await;
    s.call(&page, say(personal, "hello")).await.ok();
    let open = after_start(&s, &page, personal).await;
    assert!(
        open["chat"]["state"]["waits"]["problem"]
            .as_str()
            .is_some_and(|why| why.contains("account’s rule file")),
        "{open}"
    );
    s.store
        .set_chat_context(
            &owner_ctx(),
            &format!("chat-context.talk.rules.chat.{personal}"),
            &Value::Null,
            &json!("app"),
        )
        .unwrap();
    s.call(&page, chats(json!({"go_on":{"chat":personal}})))
        .await
        .ok();
    ended(&s, personal).await;
    assert_eq!(
        page_of(&s, &page, personal).await["said"][1]["words"],
        "reply"
    );
    let sent = home.path().join("sent");
    let pids = fs::read_to_string(&sent).unwrap();
    assert_eq!(pids.lines().count(), 4);
    assert!(pids.lines().all(|pid| Some(pid) == pids.lines().next()));
    let c = begin(&s, &page).await;
    fs::write(home.path().join("full"), "").unwrap();
    s.call(&page, say(b, "no credits")).await.ok();
    let stopped = waiting(
        &s,
        &page,
        b,
        json!({"limit":{"until":2_200_000_000_000_i64}}),
    )
    .await;
    assert_eq!(stopped["said"].as_array().unwrap().len(), 3);
    assert_eq!(stopped["said"][2]["state"], "waits", "{stopped}");
    fs::write(home.path().join("key"), "").unwrap();
    s.call(&page, say(c, "keep here")).await.ok();
    let waiting = waiting(&s, &page, c, json!("sign_in")).await;
    assert_eq!(waiting["said"][0]["state"], "waits");
    assert_eq!(fs::read_to_string(&sent).unwrap(), pids);
}

#[tokio::test]
async fn claude_checks_each_init_before_any_words_and_resumes_after_a_restart() {
    let (s, page, home) = with_program("claude", include_str!("../stand-ins/claude"), 1);
    let models = s.call(&page, chats(json!("models"))).await.ok();
    assert_eq!(models.as_array().unwrap().len(), 1, "{models}");
    for words in [
        "too soon",
        "tools",
        "later",
        "unrecognized",
        "user result",
        "unknown command",
        "error",
        "crash",
        "broken",
        "oversized",
    ] {
        let chat = begin(&s, &page).await;
        s.call(&page, say(chat, words)).await.ok();
        ended(&s, chat).await;
        let bad = page_of(&s, &page, chat).await;
        let kept = if matches!(words, "broken" | "oversized") {
            "hello"
        } else {
            ""
        };
        assert_eq!(bad["said"][1]["words"], kept, "{bad}");
        assert!(bad["said"][1]["state"]["failed"].is_string(), "{bad}");
    }
    let chat = begin(&s, &page).await;
    s.call(&page, say(chat, "private words\non two lines"))
        .await
        .ok();
    ended(&s, chat).await;
    let good = page_of(&s, &page, chat).await;
    assert_eq!(good["said"][1]["words"], "hello", "{good}");
    let before = s.store.chat_to_run(chat).unwrap().their_id.unwrap();
    let note = preview_context(&s, &page, chat).await;
    s.app.stop_chats().unwrap();
    let Server {
        router,
        app,
        store,
        dir,
        clock,
        ..
    } = s;
    drop((router, app));
    common::wait_for_the_last_hold(&store);
    drop(store);
    let win = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = win.key.clone();
    let s = Server::on(dir, clock.clone(), clock, |settings| {
        settings.window = Some(win);
        let places = Places::under(home.path());
        settings.talk_with = Some(nonlinear_server::talk::on_accounts(&places));
        settings.places = Some(places);
    });
    let page = Agent { key, ..s.owner() };
    let interrupted = s.store.chat(chat, None).unwrap();
    assert!(interrupted.refresh.is_none() && interrupted.boundary.is_none());
    assert_eq!(interrupted.said.len(), 3);
    assert_eq!(interrupted.said[2].id, note);
    assert!(interrupted.said[2].words.contains("continues as before"));
    s.call(&page, say(chat, "continue")).await.ok();
    ended(&s, chat).await;
    assert_eq!(s.store.chat_to_run(chat).unwrap().their_id, Some(before));
    assert_eq!(
        page_of(&s, &page, chat).await["said"][4]["words"],
        "resumed"
    );
    // From the last answer the program goes on in a copy of its own, and is told nothing twice.
    let branch = async |chat: i64, said: &Value| {
        let to = chats(json!({"branch":{"chat":chat,"said":said}}));
        let new = s.call(&page, to).await.ok().as_i64().unwrap();
        s.call(&page, say(new, "another way")).await.ok();
        ended(&s, new).await;
        new
    };
    let old = page_of(&s, &page, chat).await;
    let new = branch(chat, &old["said"][4]["id"]).await;
    let forked = page_of(&s, &page, new).await;
    let last_of_fork = forked["said"].as_array().unwrap().last().unwrap();
    assert_eq!(last_of_fork["words"], "forked", "{forked}");
    assert_eq!(last_of_fork["turn_use"]["earlier"], 0, "{forked}");
    let theirs = |chat| s.store.chat_to_run(chat).unwrap().their_id.unwrap();
    assert_ne!(theirs(new), theirs(chat));
    // From an earlier one it begins anew, with our words up to there.
    let early = branch(chat, &old["said"][1]["id"]).await;
    let begun = page_of(&s, &page, early).await;
    let last = begun["said"].as_array().unwrap().last().unwrap();
    assert_eq!(last["words"], "hello", "{begun}");
    assert!(last["turn_use"]["earlier"].as_i64().unwrap() > 0, "{begun}");
    assert_eq!(page_of(&s, &page, chat).await["said"], old["said"]);
    // The original advances while the program is opening the fork.
    fs::write(home.path().join("wait-fork"), "").unwrap();
    let (other, ()) = tokio::join!(branch(new, &last_of_fork["id"]), async {
        until(|| home.path().join("forking").exists()).await;
        s.store.chat_say(&owner_ctx(), new, "later", &[]).unwrap();
        fs::write(home.path().join("continue-fork"), "").unwrap();
    });
    let saved = page_of(&s, &page, other).await;
    let last = saved["said"].as_array().unwrap().last().unwrap();
    assert_eq!(last["words"], "hello", "{saved}");
    assert!(last["turn_use"]["earlier"].as_i64().unwrap() > 0, "{saved}");

    let accounts = || s.call(&page, json!({"window":"accounts"}));
    let models = || s.call(&page, chats(json!("models")));
    accounts().await.ok();
    assert_eq!(models().await.ok().as_array().unwrap().len(), 1);
    fs::write(home.path().join("key"), "").unwrap();
    accounts().await.ok();
    assert_eq!(models().await.ok(), json!([]));
    s.call(&page, say(chat, "stay here")).await.ok();
    let waiting = waiting(&s, &page, chat, json!("sign_in")).await;
    assert_eq!(waiting["said"][5]["state"], "waits");
    assert!(!home.path().join("sent").exists());
    fs::rename(home.path().join("key"), home.path().join("off")).unwrap();
    accounts().await.ok();
    assert_eq!(models().await.ok().as_array().unwrap().len(), 1);
    assert!(!home.path().join("sent").exists());

    let nested = home.path().join(".claude/rules/nested");
    fs::create_dir_all(&nested).unwrap();
    fs::write(nested.join("example.md"), "A rule").unwrap();
    let rules = begin(&s, &page).await;
    s.store
        .set_chat_context(
            &owner_ctx(),
            &format!("chat-context.talk.rules.chat.{rules}"),
            &Value::Null,
            &json!("app"),
        )
        .unwrap();
    s.call(&page, say(rules, "hello")).await.ok();
    ended(&s, rules).await;
    assert_eq!(page_of(&s, &page, rules).await["said"][1]["words"], "hello");
    // A link in the account's rules must not turn an outside file into a rule.
    std::os::unix::fs::symlink(home.path().join("off"), nested.join("link.md")).unwrap();
    let linked = begin(&s, &page).await;
    s.store
        .set_chat_context(
            &owner_ctx(),
            &format!("chat-context.talk.rules.chat.{linked}"),
            &Value::Null,
            &json!("app"),
        )
        .unwrap();
    s.call(&page, say(linked, "hello")).await.ok();
    let blocked = after_start(&s, &page, linked).await;
    assert!(
        blocked["chat"]["state"]["waits"]["problem"]
            .as_str()
            .is_some_and(|why| why.contains("loaded notes or tools")),
        "{blocked}"
    );
    // This session stays out of the database. Its second greeting is still bound to the first.
    let plain = begin(&s, &page).await;
    s.store
        .set_chat_context(
            &owner_ctx(),
            &format!("chat-context.talk.memory.chat.{plain}"),
            &Value::Null,
            &json!("read"),
        )
        .unwrap();
    s.call(&page, say(plain, "hello")).await.ok();
    ended(&s, plain).await;
    assert_eq!(
        page_of(&s, &page, plain).await["said"][1]["words"],
        "read only"
    );
    s.call(&page, say(plain, "another session")).await.ok();
    ended(&s, plain).await;
    let bad = page_of(&s, &page, plain).await;
    assert!(bad["said"][3]["state"]["failed"].is_string(), "{bad}");
}

fn project_folder(
    s: &Server,
    desk: &StandIn,
    home: &tempfile::TempDir,
) -> (i64, std::path::PathBuf) {
    use nonlinear_server::Answers;
    let project = s
        .store
        .add_project(
            &owner_ctx(),
            serde_json::from_value(json!({"team":"TST","name":"Test"})).unwrap(),
        )
        .unwrap();
    let tree = nonlinear_core::testing::linked_worktree(home.path());
    fs::write(tree.join(".mcp.json"), "{}").unwrap();
    desk.prepare(Answers {
        folder: Some(tree.clone()),
        ..Answers::default()
    });
    (project, tree)
}

async fn may_i(s: &Server, page: &Agent, chat: i64) {
    tokio::time::timeout(Duration::from_secs(20), async {
        loop {
            let opened = page_of(s, page, chat).await;
            if opened["chat"]["work"]["asking"] == true {
                return;
            }
            if opened["chat"]["state"]["waits"].is_object()
                || opened["said"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .rfind(|line| line["by"] != "note")
                    .is_some_and(|line| line["state"]["failed"].is_string())
            {
                panic!("No question: {opened}");
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
}

#[tokio::test]
async fn memory_paths_in_go_ahead_still_follow_the_memory_setting() {
    use nonlinear_server::{WorkAnswer, WorkChoice::*};
    let choices = std::sync::Mutex::new(std::collections::VecDeque::from([Start, ThisChat, Go]));
    let desk = Arc::new(StandIn::with_work_pane(move |pane| {
        let choice = choices.lock().unwrap().pop_front().unwrap_or_else(|| {
            if pane.title == "May I?" {
                assert!(pane.text.contains("dangling"));
                return Deny;
            }
            assert_eq!(pane.choices, [SkipMemory, SaveMemory]);
            SkipMemory
        });
        Some(WorkAnswer {
            suppress: false,
            choice,
            reason: String::new(),
        })
    }));
    let (s, page, home) = with_desk(
        "claude",
        include_str!("../stand-ins/claude"),
        1,
        desk.clone(),
    );
    let (project, _) = project_folder(&s, &desk, &home);
    let chat = begin(&s, &page).await;
    let pane = |project: Option<i64>| chats(json!({"work_pane":{"chat":chat,"project":project}}));
    s.store
        .set_chat_context(
            &owner_ctx(),
            "chat-context.work.ask.all",
            &Value::Null,
            &json!("always"),
        )
        .unwrap();
    s.call(&page, pane(Some(project))).await.ok();
    s.call(&page, pane(None)).await.ok();
    // The program can time out while its question is still on screen.
    s.call(&page, say(chat, "memory timeout")).await.ok();
    ended(&s, chat).await;
    let expired = page_of(&s, &page, chat).await;
    assert_eq!(expired["chat"]["work"]["asking"], false);
    assert!(!expired.to_string().contains("A note for later"));
    assert!(
        expired.to_string().contains("Didn’t save the memory."),
        "{expired}"
    );
    let mut cases = vec!["dot", "parent", "double", "into", "relative"];
    if home.path().join(".LOCAL").exists() {
        cases.push("alias");
    }
    for off in [false, true] {
        if off {
            s.store
                .set_chat_context(
                    &owner_ctx(),
                    "chat-context.work.memory.all",
                    &Value::Null,
                    &json!("off"),
                )
                .unwrap();
        }
        s.call(&page, say(chat, "memory dangling")).await.ok();
        may_i(&s, &page, chat).await;
        s.call(&page, pane(None)).await.ok();
        ended(&s, chat).await;
        for case in &cases {
            s.call(&page, say(chat, &format!("memory {case}")))
                .await
                .ok();
            if !off {
                may_i(&s, &page, chat).await;
                s.call(&page, pane(None)).await.ok();
            }
            ended(&s, chat).await;
            let opened = page_of(&s, &page, chat).await;
            let lines = opened["said"].as_array().unwrap();
            assert_eq!(
                lines.last().unwrap()["words"],
                "Didn’t save the memory.",
                "{case}: {opened}"
            );
            assert!(!opened.to_string().contains("A note for later"));
        }
    }
}

#[tokio::test]
async fn a_reply_counts_its_own_files_and_not_what_somebody_else_wrote_meanwhile() {
    use nonlinear_server::{WorkAnswer, WorkChoice::*};
    let tree = Arc::new(std::sync::OnceLock::<std::path::PathBuf>::new());
    let theirs = tree.clone();
    let desk = Arc::new(StandIn::with_work_pane(move |pane| {
        let asks = pane.title == "May I?";
        if asks {
            // Somebody else saves a file while the question is open.
            fs::write(theirs.get().unwrap().join("theirs"), "not ours").unwrap();
            std::thread::sleep(Duration::from_millis(30));
        }
        Some(WorkAnswer {
            suppress: false,
            choice: if asks { Once } else { Start },
            reason: String::new(),
        })
    }));
    let (s, page, home) = with_desk(
        "claude",
        include_str!("../stand-ins/claude"),
        1,
        desk.clone(),
    );
    fs::write(home.path().join("mark-work"), "").unwrap();
    let (project, folder) = project_folder(&s, &desk, &home);
    tree.set(folder.clone()).unwrap();
    let chat = begin(&s, &page).await;
    s.call(
        &page,
        chats(json!({"work_pane":{"chat":chat,"project":project}})),
    )
    .await
    .ok();
    s.call(&page, say(chat, "run it")).await.ok();
    may_i(&s, &page, chat).await;
    s.call(
        &page,
        chats(json!({"work_pane":{"chat":chat,"project":null}})),
    )
    .await
    .ok();
    ended(&s, chat).await;
    // Counting and the git comparison finish independently of the reply.
    let after = tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            let after = page_of(&s, &page, chat).await;
            let counted = after["said"]
                .as_array()
                .unwrap()
                .iter()
                .any(|one| !one["turn_use"]["changed"]["count"].is_null());
            if counted && !after["chat"]["work"]["facts"].is_null() {
                break after;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
    let said = after["said"].as_array().unwrap();
    let reply = said.iter().find(|one| one["by"] == "model").unwrap();
    let changed = &reply["turn_use"]["changed"];
    assert_eq!(changed["count"], 1, "{after}");
    assert_eq!(
        changed["files"],
        json!([{"path":"worked","how":"new","lines":[1,0]}])
    );
    assert!(folder.join("theirs").exists());
    let branch = s
        .store
        .chat_branch(&owner_ctx(), chat, reply["id"].as_i64().unwrap())
        .unwrap();
    let copied = page_of(&s, &page, branch).await;
    let copy = copied["said"]
        .as_array()
        .unwrap()
        .iter()
        .find(|one| one["by"] == "model")
        .unwrap();
    assert_eq!(&copy["turn_use"]["changed"], changed);
    assert!(copy["turn_use"]["tokens"].is_null());
    // A command ran that is no test, and the file that it wrote is no code.
    assert_eq!(after["chat"]["work"]["facts"]["untested"], false, "{after}");
    let file =
        |path: &str| chats(json!({"turn_file":{"chat":chat,"said":reply["id"],"path":path}}));
    // It shows how the file was then, whatever became of it.
    fs::write(folder.join("worked"), "later").unwrap();
    let shown = s.call(&page, file("worked")).await.ok();
    assert_eq!(shown["before"], Value::Null, "{shown}");
    assert_ne!(shown["now"], "later", "{shown}");
    s.call(&page, file("theirs")).await.refused(400);

    // A key shows nothing either, also where the reply took it out of a file with a harmless name.
    fs::write(
        folder.join("worked"),
        "-----BEGIN OPENSSH PRIVATE KEY-----\nxyz\n",
    )
    .unwrap();
    s.call(&page, say(chat, "run it")).await.ok();
    may_i(&s, &page, chat).await;
    s.call(
        &page,
        chats(json!({"work_pane":{"chat":chat,"project":null}})),
    )
    .await
    .ok();
    ended(&s, chat).await;
    until(|| {
        s.store
            .chat(chat, None)
            .unwrap()
            .said
            .iter()
            .rfind(|one| one.by == nonlinear_wire::SaidBy::Model)
            .and_then(|one| one.turn_use.as_ref()?.changed.as_ref())
            .is_some()
    })
    .await;
    let after = page_of(&s, &page, chat).await;
    let mut said = after["said"].as_array().unwrap().iter();
    let reply = said.rfind(|one| one["by"] == "model").unwrap();
    assert_eq!(reply["turn_use"]["changed"]["files"][0]["path"], "worked");
    let hidden = chats(json!({"turn_file":{"chat":chat,"said":reply["id"],"path":"worked"}}));
    let hidden = s.call(&page, hidden).await.ok();
    assert_eq!(hidden["kind"], "hidden", "{hidden}");
    assert_eq!(
        (&hidden["before"], &hidden["now"]),
        (&Value::Null, &Value::Null)
    );
}

#[tokio::test]
async fn only_the_mac_can_give_this_chat_this_folder_and_this_command() {
    use nonlinear_server::{Answers, WorkAnswer, WorkChoice};
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicBool, Ordering};
    let next = Arc::new(Mutex::new(std::collections::VecDeque::new()));
    let wait = Arc::new(AtomicBool::new(false));
    let in_pane = wait.clone();
    let (release, resume) = std::sync::mpsc::channel();
    let resume = Mutex::new(resume);
    let (showing, shown) = std::sync::mpsc::channel();
    let choice = next.clone();
    let desk = Arc::new(StandIn::with_work_pane(move |pane| {
        let choice = if pane.choices.contains(&WorkChoice::Start) {
            assert!(pane.text.contains(".mcp.json"));
            WorkChoice::Start
        } else {
            if pane.title == "Save this memory?" {
                assert_eq!(
                    pane.choices,
                    [WorkChoice::SkipMemory, WorkChoice::SaveMemory]
                );
                assert!(
                    pane.text
                        .starts_with("Claude can use this in future sessions in /")
                );
                assert!(pane.text.contains("MEMORY.md\n  | A note for later"));
                if choice.lock().unwrap().is_empty() {
                    return None; // The Mac closed the pane without a button press.
                }
            }
            if pane.title == "May I?" {
                if let Some(command) = pane.text.find("echo background") {
                    assert!(pane.text.find("run_in_background").unwrap() < command);
                    assert_eq!(pane.text.matches("echo background").count(), 1);
                    assert_eq!(pane.choices, [WorkChoice::Deny, WorkChoice::Once]);
                }
                assert!(
                    pane.text.contains("echo test\\n\\u{202e}hidden")
                        || pane.text.contains("echo other")
                        || pane.text.contains("echo background")
                        || (pane.text.contains("Tool · Write")
                            && pane.text.find("file_path").unwrap()
                                < pane.text.find("content").unwrap())
                        || (pane.text.contains("Tool · Read")
                            && pane.choices == [WorkChoice::Deny, WorkChoice::Once]),
                    "{}",
                    pane.text
                );
                if in_pane.swap(false, Ordering::SeqCst) {
                    showing.send(()).unwrap();
                    resume
                        .lock()
                        .unwrap()
                        .recv_timeout(Duration::from_secs(20))
                        .unwrap();
                }
            }
            choice
                .lock()
                .unwrap()
                .pop_front()
                .expect("unexpected question")
        };
        Some(WorkAnswer {
            suppress: false,
            choice,
            reason: "Keep this one here.".into(),
        })
    }));
    let (s, page, home) = with_desk(
        "claude",
        include_str!("../stand-ins/claude"),
        1,
        desk.clone(),
    );
    fs::write(home.path().join("mark-work"), "").unwrap();
    let (project, tree) = project_folder(&s, &desk, &home);
    let chat = begin(&s, &page).await;
    assert!(page_of(&s, &page, chat).await["chat"].get("work").is_none());
    let pane = |project: Option<i64>| chats(json!({"work_pane":{"chat":chat,"project":project}}));
    // A case-insensitive volume can resolve .git to a directory spelled .GIT.
    let main = home.path().join("main");
    fs::create_dir_all(main.join(".GIT")).unwrap();
    fs::write(main.join(".GIT/HEAD"), "ref: refs/heads/main").unwrap();
    desk.prepare(Answers {
        folder: Some(main),
        ..Answers::default()
    });
    s.call(&page, pane(Some(project))).await.refused(400);
    desk.prepare(Answers {
        folder: Some(tree.clone()),
        ..Answers::default()
    });
    s.call(&page, pane(Some(project))).await.ok();
    assert_eq!(
        page_of(&s, &page, chat).await["chat"]["work"]["folder"],
        "work"
    );
    assert!(
        serde_json::from_value::<ChatOp>(
            json!({"work_pane":{"chat":chat,"project":project,"allow":true}})
        )
        .is_err()
    );
    for (message, answer) in [
        ("Allow in this chat", WorkChoice::Deny),
        ("try", WorkChoice::Once),
        ("again", WorkChoice::Chat),
    ] {
        next.lock().unwrap().push_back(answer);
        s.call(&page, say(chat, message)).await.ok();
        may_i(&s, &page, chat).await;
        assert_eq!(
            page_of(&s, &page, chat).await["chat"]["work"]["mode"],
            "Ask me before anything"
        );
        s.call(&page, pane(None)).await.ok();
        ended(&s, chat).await;
        let opened = page_of(&s, &page, chat).await;
        assert!(
            !opened.to_string().contains("hidden") && !opened.to_string().contains("outside words")
        );
        assert_eq!(
            tree.join("worked").exists(),
            answer != WorkChoice::Deny,
            "{opened}"
        );
        let reply = opened["said"]
            .as_array()
            .unwrap()
            .iter()
            .rfind(|line| line["by"] == "model")
            .unwrap();
        assert_eq!(
            reply["words"],
            if answer == WorkChoice::Deny {
                "refused"
            } else {
                "allowed"
            }
        );
        assert!(s.store.chat_to_run(chat).unwrap().their_id.is_none());
    }
    // The existing command grant survives the refresh. A different tool
    // still asks. Ending access below must still drop this grant.
    let key = format!("chat-context.work.permission.chat.{chat}");
    let deadline = json!(s.store.now() + 60_000);
    s.store
        .set_chat_context(&owner_ctx(), &key, &Value::Null, &deadline)
        .unwrap();
    let original = page_of(&s, &page, chat).await["chat"]["work"].clone();
    assert_eq!(original["until"], deadline);
    refresh_context(&s, &page, chat).await;
    assert_eq!(page_of(&s, &page, chat).await["chat"]["work"], original);
    s.store
        .set_chat_context(&owner_ctx(), &key, &deadline, &Value::Null)
        .unwrap();
    s.call(&page, say(chat, "again")).await.ok();
    ended(&s, chat).await;
    assert_eq!(
        s.store
            .chat(chat, None)
            .unwrap()
            .said
            .iter()
            .rfind(|m| m.by == nonlinear_wire::SaidBy::Model)
            .unwrap()
            .words,
        "allowed"
    );
    s.call(&page, say(chat, "write")).await.ok();
    may_i(&s, &page, chat).await;
    next.lock().unwrap().push_back(WorkChoice::Deny);
    s.call(&page, pane(None)).await.ok();
    ended(&s, chat).await;
    fs::write(
        home.path().join(".git/worktrees/one/HEAD"),
        "ref: refs/heads/test-branch\n",
    )
    .unwrap();
    let set = |scope: &str, value: &str| {
        let key = format!("chat-context.work.ask.{scope}");
        let before = s.store.pref(&key).unwrap().unwrap_or(Value::Null);
        s.store
            .set_chat_context(&owner_ctx(), &key, &before, &json!(value))
            .unwrap();
    };
    let session = home.path().join("working-session");
    let before = fs::read_to_string(&session).unwrap();
    set("all", "always");
    next.lock()
        .unwrap()
        .extend([WorkChoice::ThisChat, WorkChoice::Go]);
    s.call(&page, pane(None)).await.ok();
    assert_eq!(
        page_of(&s, &page, chat).await["chat"]["work"]["mode"],
        "Go ahead. You’ll still be asked before a memory is saved."
    );
    let memory = format!("chat-context.work.memory.chat.{chat}");
    for (decision, switched_off) in [
        (Some(WorkChoice::SkipMemory), false),
        (None, false),
        (Some(WorkChoice::SaveMemory), true),
        (Some(WorkChoice::SaveMemory), false),
    ] {
        s.call(&page, say(chat, "memory")).await.ok();
        may_i(&s, &page, chat).await;
        if decision != Some(WorkChoice::SaveMemory) {
            assert_eq!(fs::read_to_string(&session).unwrap(), before);
        }
        if switched_off {
            s.store
                .set_chat_context(&owner_ctx(), &memory, &Value::Null, &json!("off"))
                .unwrap();
        }
        next.lock().unwrap().extend(decision);
        s.call(&page, pane(None)).await.ok();
        ended(&s, chat).await;
        if switched_off {
            s.store
                .set_chat_context(&owner_ctx(), &memory, &json!("off"), &Value::Null)
                .unwrap();
        }
        if decision != Some(WorkChoice::SaveMemory) || switched_off {
            let refused = page_of(&s, &page, chat).await;
            assert!(refused.to_string().contains("Didn’t save the memory."));
            assert!(!refused.to_string().contains("A note for later"));
            assert!(!refused.to_string().contains("Saved a memory"));
            assert!(
                fs::read_dir(home.path().join(".claude/projects"))
                    .unwrap()
                    .all(|repo| !repo.unwrap().path().join("memory/MEMORY.md").exists())
            );
        }
    }
    // Evict the live process. A different approval choice must still resume its session.
    let _other = begin(&s, &page).await;
    set(&format!("project.{project}"), "follow");
    next.lock()
        .unwrap()
        .extend([WorkChoice::Settings, WorkChoice::Confirm]);
    s.call(&page, pane(None)).await.ok();
    s.call(&page, say(chat, "memory")).await.ok();
    ended(&s, chat).await;
    let resumed = fs::read_to_string(&session).unwrap();
    assert_ne!(before, resumed);
    assert_eq!(
        before.split_once(':').unwrap().0,
        resumed.split_once(':').unwrap().0
    );
    next.lock()
        .unwrap()
        .extend([WorkChoice::ThisChat, WorkChoice::Ask]);
    s.call(&page, pane(None)).await.ok();
    set(&format!("chat.{chat}"), "never");
    next.lock()
        .unwrap()
        .extend([WorkChoice::Settings, WorkChoice::Confirm]);
    s.call(&page, pane(None)).await.ok();
    assert_eq!(
        page_of(&s, &page, chat).await["chat"]["work"]["mode"],
        "Ask me before anything. Memories are saved without asking."
    );
    s.call(&page, say(chat, "memory")).await.ok();
    ended(&s, chat).await;
    let opened = page_of(&s, &page, chat).await;
    assert_eq!(opened["chat"]["work"]["branch"], "test-branch");
    assert!(
        opened["said"]
            .as_array()
            .unwrap()
            .iter()
            .any(|row| row["words"] == "Saved a memory"
                && row["memory"] == "MEMORY.md\n  | A note for later")
    );
    assert!(
        !serde_json::to_string(&s.store.chat(chat, None).unwrap())
            .unwrap()
            .contains("A note for later")
    );
    for message in ["memory link", "memory up", "memory dot", "memory alias"] {
        s.call(&page, say(chat, message)).await.ok();
        may_i(&s, &page, chat).await;
        let skip = message == "memory dot"
            || (message == "memory alias" && home.path().join(".LOCAL").exists());
        next.lock().unwrap().push_back(if skip {
            WorkChoice::SkipMemory
        } else {
            WorkChoice::Deny
        });
        s.call(&page, pane(None)).await.ok();
        ended(&s, chat).await;
    }
    set(&format!("chat.{chat}"), "above");
    next.lock()
        .unwrap()
        .extend([WorkChoice::ThisChat, WorkChoice::Inherit]);
    s.call(&page, pane(None)).await.ok();
    let previous = fs::read_to_string(tree.join("worked")).unwrap();
    s.call(&page, say(chat, "same")).await.ok();
    ended(&s, chat).await;
    let latest = fs::read_to_string(tree.join("worked")).unwrap();
    assert_ne!(previous, latest);
    assert!(s.store.state_numbers(tree.to_str().unwrap()).unwrap().len() >= 2);
    s.call(&page, say(chat, "different")).await.ok();
    may_i(&s, &page, chat).await;
    // Even a real native answer cannot outlive the turn that was on screen.
    wait.store(true, Ordering::SeqCst);
    next.lock().unwrap().push_back(WorkChoice::Project);
    let (late, ()) = tokio::join!(s.call(&page, pane(None)), async {
        until(|| shown.try_recv().is_ok()).await;
        s.call(&page, chats(json!({"stop":{"chat":chat}})))
            .await
            .ok();
        release.send(()).unwrap();
    });
    late.refused(400);
    assert_eq!(
        page_of(&s, &page, chat).await["chat"]["work"]["asking"],
        false
    );
    s.call(&page, say(chat, "different")).await.ok();
    may_i(&s, &page, chat).await;
    next.lock().unwrap().push_back(WorkChoice::Deny);
    s.call(&page, pane(None)).await.ok();
    ended(&s, chat).await;
    // A chat can be stricter than its project. Removing the override reveals
    // the next nearest choice. Even a wider yes cannot switch on another chat.
    use WorkChoice::*;
    for (scope, mode, expected) in [
        (Everywhere, Go, Go),
        (ThisProject, Risky, Risky),
        (ThisChat, Ask, Ask),
        (ThisChat, Inherit, Risky),
        (ThisProject, Inherit, Go),
        (Everywhere, Ask, Ask),
    ] {
        next.lock().unwrap().extend([scope, mode]);
        s.call(&page, pane(None)).await.ok();
        assert_eq!(
            page_of(&s, &page, chat).await["chat"]["work"]["mode"],
            expected.label()
        );
    }
    s.call(&page, say(chat, "read")).await.ok();
    may_i(&s, &page, chat).await;
    next.lock().unwrap().push_back(Once);
    s.call(&page, pane(None)).await.ok();
    ended(&s, chat).await;
    // Under the middle setting an existing worktree file can be read,
    // but a command still needs its own decision once the grant is gone.
    next.lock()
        .unwrap()
        .extend([ThisChat, Risky, Review, Forget]);
    s.call(&page, pane(None)).await.ok();
    s.call(&page, pane(None)).await.ok();
    s.call(&page, say(chat, "read")).await.ok();
    ended(&s, chat).await;
    let opened = page_of(&s, &page, chat).await;
    let last = opened["said"]
        .as_array()
        .unwrap()
        .iter()
        .rfind(|line| line["by"] == "model")
        .unwrap();
    assert_eq!(last["words"], "allowed", "{opened}");
    fs::write(tree.join("example.pem"), "test").unwrap();
    fs::write(tree.join("example"), "PRIVATE KEY-----").unwrap();
    for message in ["sensitive", "private", "background"] {
        s.call(&page, say(chat, message)).await.ok();
        may_i(&s, &page, chat).await;
        next.lock().unwrap().push_back(Deny);
        s.call(&page, pane(None)).await.ok();
        ended(&s, chat).await;
    }
    s.call(&page, say(chat, "same")).await.ok();
    may_i(&s, &page, chat).await;
    next.lock().unwrap().push_back(Deny);
    s.call(&page, pane(None)).await.ok();
    ended(&s, chat).await;
    for message in [
        "wrong mode",
        "provider tool",
        "unasked error",
        "early progress",
        "unknown summary",
    ] {
        s.call(&page, say(chat, message)).await.ok();
        ended(&s, chat).await;
        assert_eq!(fs::read_to_string(tree.join("worked")).unwrap(), latest);
        let opened = page_of(&s, &page, chat).await;
        let last = opened["said"]
            .as_array()
            .unwrap()
            .iter()
            .rfind(|line| line["by"] == "model")
            .unwrap();
        assert!(last["state"]["failed"].is_string(), "{message}: {last}");
    }
    // A project grant travels only after a second chat has been granted its
    // own access to the same folder. Revocation in either chat takes effect.
    s.call(&page, say(chat, "again")).await.ok();
    may_i(&s, &page, chat).await;
    next.lock().unwrap().push_back(Project);
    s.call(&page, pane(None)).await.ok();
    ended(&s, chat).await;
    let before = fs::read_to_string(tree.join("worked")).unwrap();
    let other = begin(&s, &page).await;
    assert!(
        page_of(&s, &page, other).await["chat"]
            .get("work")
            .is_none()
    );
    desk.prepare(Answers {
        folder: Some(tree.clone()),
        ..Answers::default()
    });
    let review =
        |project: Option<i64>| chats(json!({"work_pane":{"chat":other,"project":project}}));
    let key = format!("chat-context.work.memory.chat.{other}");
    s.store
        .set_chat_context(&owner_ctx(), &key, &Value::Null, &json!("off"))
        .unwrap();
    s.call(&page, review(Some(project))).await.ok();
    s.store
        .set_chat_context(&owner_ctx(), &key, &json!("off"), &json!("app"))
        .unwrap();
    s.call(&page, say(other, "memory")).await.ok();
    ended(&s, other).await;
    let opened = page_of(&s, &page, other).await;
    assert!(opened.to_string().contains("kept its approved access"));
    assert!(!opened.to_string().contains("Saved a memory"));
    next.lock()
        .unwrap()
        .extend([Settings, Confirm, ThisChat, Risky]);
    s.call(&page, review(None)).await.ok();
    s.call(&page, review(None)).await.ok();
    s.call(&page, say(other, "memory")).await.ok();
    ended(&s, other).await;
    assert!(
        page_of(&s, &page, other)
            .await
            .to_string()
            .contains("Saved a memory")
    );
    s.call(&page, say(other, "again")).await.ok();
    ended(&s, other).await;
    let latest = fs::read_to_string(tree.join("worked")).unwrap();
    assert_ne!(latest, before);
    next.lock().unwrap().extend([Review, Forget, JustTalk]);
    s.call(&page, review(None)).await.ok();
    s.call(&page, review(None)).await.ok();
    assert!(
        page_of(&s, &page, other).await["chat"]
            .get("work")
            .is_none()
    );
    s.call(&page, say(chat, "again")).await.ok();
    may_i(&s, &page, chat).await;
    // A restored chat with only a folder grant has no running program.
    let restore = |which: &str| json!({"owner":{(which):[{"kind":"chat","id":other.to_string()}]}});
    for which in ["trash", "put_back"] {
        s.call(&page, restore(which)).await.ok();
    }
    let event = s.one::<i64>("SELECT max(id) FROM events WHERE kind='chat.put_back'");
    desk.prepare(Answers {
        folder: Some(tree.clone()),
        ..Answers::default()
    });
    s.call(&page, review(Some(project))).await.ok();
    assert!(page_of(&s, &page, other).await["chat"]["work"].is_object());
    s.call(
        &page,
        json!({"owner":{"undo":{"event":event,"anyway":null}}}),
    )
    .await
    .ok();
    s.call(&page, restore("put_back")).await.ok();
    assert!(
        page_of(&s, &page, other).await["chat"]
            .get("work")
            .is_none()
    );
    // A change on disk while permission is pending invalidates even a real yes.
    fs::write(tree.join(".mcp.json"), "{ }").unwrap();
    next.lock().unwrap().push_back(Once);
    s.call(&page, pane(None)).await.ok();
    ended(&s, chat).await;
    s.call(&page, say(chat, "keep waiting")).await.ok();
    until(|| s.store.chat(chat, None).unwrap().said.last().unwrap().state == SaidState::Waits)
        .await;
    assert_eq!(fs::read_to_string(tree.join("worked")).unwrap(), latest);
}

#[tokio::test]
async fn codex_needs_its_own_workspace_choice_and_answers_one_request_at_a_time() {
    use nonlinear_server::{Answers, WorkAnswer, WorkChoice::*};
    let reviews = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let count = reviews.clone();
    let desk = Arc::new(StandIn::with_work_pane(move |pane| {
        let choice = if pane.title == "Work in this folder?" {
            assert_eq!(pane.choices, [Risky]);
            assert!(pane.text.contains("Codex"));
            Risky
        } else if pane.title == "Work without rule files?" {
            assert!(pane.text.contains("linked-package") && pane.text.contains("outside-rules"));
            LeaveRules
        } else if pane.choices.contains(&ShowRules)
            && count.load(std::sync::atomic::Ordering::SeqCst) == 0
        {
            ShowRules
        } else if pane.choices.contains(&UseRules) {
            if count.load(std::sync::atomic::Ordering::SeqCst) == 0 {
                assert!(pane.choices.contains(&HideRules) && pane.text.contains("  | first"));
            }
            assert!(pane.text.contains("nested/AGENTS.md, 1 line"));
            assert!(
                pane.text.contains("nested/shared.md")
                    && pane.text.contains("nested/more rules.md")
            );
            match count.fetch_add(1, std::sync::atomic::Ordering::SeqCst) {
                0 => UseRules,
                1 => LeaveRules,
                2 | 3 => UseRules,
                4 => AlwaysRules,
                _ => panic!("Unexpected review"),
            }
        } else {
            assert_eq!(pane.choices, [Decline, Once]);
            if pane.text.contains("echo test") {
                assert!(
                    pane.text.find("Working folder").unwrap()
                        < pane.text.find("echo test").unwrap()
                );
                Decline
            } else {
                for path in ["/example", "/old", "/new"] {
                    assert!(pane.text.find(path).unwrap() < pane.text.find("+example").unwrap());
                }
                Once
            }
        };
        Some(WorkAnswer {
            suppress: false,
            choice,
            reason: String::new(),
        })
    }));
    let (s, page, home) = with_desk("codex", include_str!("../stand-ins/codex"), 1, desk.clone());
    // Check what each workspace actually received at startup.
    let trial = home.path().join("stand-in-case");

    let first = s
        .store
        .add_project(
            &owner_ctx(),
            serde_json::from_value(json!({"team":"TST","name":"One"})).unwrap(),
        )
        .unwrap();
    let mut previous = Value::Null;
    let switches = || -> Value {
        serde_json::from_slice(&fs::read(home.path().join("memory-switches")).unwrap()).unwrap()
    };
    for (value, expected) in [
        (
            "off",
            json!({"features.memories":false, "memories.use_memories":false, "memories.generate_memories":false}),
        ),
        ("read", json!({"memories.generate_memories":false})),
    ] {
        s.store
            .set_chat_context(
                &owner_ctx(),
                &format!("chat-context.work.memory.project.{first}"),
                &previous,
                &json!(value),
            )
            .unwrap();
        let folder = tempfile::tempdir().unwrap();
        desk.prepare(Answers {
            folder: Some(nonlinear_core::testing::linked_worktree(folder.path())),
            ..Answers::default()
        });
        let one = begin(&s, &page).await;
        s.call(
            &page,
            chats(json!({"work_pane":{"chat":one,"project":first}})),
        )
        .await
        .ok();
        s.call(&page, say(one, "sandbox")).await.ok();
        ended(&s, one).await;
        assert!(
            page_of(&s, &page, one).await["said"]
                .as_array()
                .unwrap()
                .iter()
                .any(|row| row["by"] == "model" && row["words"] == "inside")
        );
        assert_eq!(switches(), expected);
        previous = json!(value);
    }
    let (project, tree) = project_folder(&s, &desk, &home);
    let nested = tree.join("nested");
    fs::create_dir(&nested).unwrap();
    fs::write(
        nested.join("AGENTS.md"),
        "(@shared.md), @types/node @v1.40.0 @docs `@~/ignore` **@more\\ rules.md**",
    )
    .unwrap();
    fs::create_dir(nested.join("docs")).unwrap();
    fs::write(nested.join("more rules.md"), "another rule").unwrap();
    let shared = nested.join("shared.md");
    fs::write(&shared, "first").unwrap();
    let models = s.call(&page, chats(json!("models"))).await.ok();
    let chat = s
        .call(
            &page,
            chats(json!({"new":{
                "model":models[0]["id"], "for_work":true, "tuning":{"model_verbosity":"high"}
            }})),
        )
        .await
        .ok()
        .as_i64()
        .unwrap();
    assert_eq!(page_of(&s, &page, chat).await["chat"]["state"], "quiet");
    let pane = |project: Option<i64>| chats(json!({"work_pane":{"chat":chat,"project":project}}));
    s.call(&page, pane(Some(project))).await.ok();
    assert_eq!(
        page_of(&s, &page, chat).await["chat"]["work"]["mode"],
        Risky.label()
    );
    // No paid default from either source. The same unsent message can
    // be retried after a length refusal, even with a new workspace process.
    let again = || chats(json!({"go_on":{"chat":chat}}));
    for (case, reason) in [
        ("paid-config", "another service tier"),
        ("paid-start", "another service tier"),
        ("missing-sources", "instructions"),
        ("linked-rule", "approved files"),
        ("unknown-reviewer", "version"),
        ("personal-off", "account’s rule file"),
        ("length", "answer length"),
    ] {
        if case == "unknown-reviewer" {
            fs::rename(nested.join("AGENTS.md"), nested.join("link")).unwrap();
            fs::rename(nested.join("original"), nested.join("AGENTS.md")).unwrap();
            fs::write(&shared, "second").unwrap();
        }
        if case == "length" {
            fs::write(&shared, "third\n").unwrap();
        }
        fs::write(&trial, case).unwrap();
        let op = if case == "paid-config" {
            say(chat, "command")
        } else {
            again()
        };
        s.call(&page, op).await.ok();
        let open = after_start(&s, &page, chat).await;
        assert!(
            open["chat"]["state"]["waits"]["problem"]
                .as_str()
                .is_some_and(|s| s.contains(reason)),
            "{open}"
        );
        assert_eq!(open["said"][0]["state"], "waits");
    }
    s.call(&page, again()).await.ok();
    may_i(&s, &page, chat).await;
    assert_eq!(switches(), json!({}));
    assert_eq!(reviews.load(std::sync::atomic::Ordering::SeqCst), 3);
    s.call(&page, pane(None)).await.ok();
    ended(&s, chat).await;
    // A sandboxed edit can have happened before its report. It cannot
    // grant itself approval for the next turn.
    s.call(&page, say(chat, "edit rules")).await.ok();
    ended(&s, chat).await;
    let opened = page_of(&s, &page, chat).await;
    assert!(
        opened["said"]
            .as_array()
            .unwrap()
            .iter()
            .rfind(|line| line["by"] == "model")
            .unwrap()["state"]["failed"]
            .is_string(),
        "{opened}"
    );
    for (message, expected) in [
        ("command", "decline"),
        ("change", "accept"),
        ("network", "decline"),
        ("sandbox", "inside"),
    ] {
        s.call(&page, say(chat, message)).await.ok();
        if !matches!(message, "network" | "sandbox") {
            may_i(&s, &page, chat).await;
            if message == "command" {
                fs::write(tree.join("theirs"), "somebody else").unwrap();
            }
            s.call(&page, pane(None)).await.ok();
        }
        ended(&s, chat).await;
        let opened = page_of(&s, &page, chat).await;
        let last = opened["said"]
            .as_array()
            .unwrap()
            .iter()
            .rfind(|line| line["by"] == "model")
            .unwrap();
        assert_eq!(last["words"], expected, "{opened}");
        assert!(!opened.to_string().contains("+example"));
        if message == "command" {
            // The command was declined, so it changed nothing.
            assert_eq!(last["turn_use"]["changed"], Value::Null, "{last}");
            assert_eq!(fs::read_to_string(&shared).unwrap(), "changed here\n");
            assert_eq!(reviews.load(std::sync::atomic::Ordering::SeqCst), 4);
            fs::write(&shared, "fourth").unwrap();
        } else if message == "change" {
            assert_eq!(reviews.load(std::sync::atomic::Ordering::SeqCst), 5);
            fs::write(&shared, "fifth").unwrap();
        }
    }
    for message in [
        "other turn",
        "missing file",
        "outside move",
        "child",
        "hook",
        "bad pipe",
        "old item",
        "declined then completed",
        "declined output",
        "used twice",
    ] {
        s.call(&page, say(chat, message)).await.ok();
        if matches!(
            message,
            "declined then completed" | "declined output" | "used twice"
        ) {
            may_i(&s, &page, chat).await;
            s.call(&page, pane(None)).await.ok();
        }
        ended(&s, chat).await;
        let opened = page_of(&s, &page, chat).await;
        assert_eq!(opened["chat"]["work"]["asking"], false);
        let last = opened["said"]
            .as_array()
            .unwrap()
            .iter()
            .rfind(|line| line["by"] == "model")
            .unwrap();
        assert!(last["state"]["failed"].is_string(), "{message}: {last}");
        if matches!(message, "child" | "hook" | "bad pipe" | "old item") {
            assert_eq!(last["words"], "kept");
        }
        if message == "outside move" {
            assert!(
                last["state"]["failed"]
                    .as_str()
                    .unwrap()
                    .contains("chosen folder")
            );
        }
        if message == "declined then completed" {
            let states = s.store.state_numbers(tree.to_str().unwrap()).unwrap();
            let saved = s.store.file_state(*states.last().unwrap()).unwrap();
            assert_eq!(saved.why, nonlinear_server::states::Why::After);
            assert!(saved.list.paths.contains_key("after-failure"));
        }
    }
    let outside = home.path().join("outside-rules");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("AGENTS.md"), "outside").unwrap();
    std::os::unix::fs::symlink(outside, tree.join("linked-package")).unwrap();
    fs::write(&trial, "outside-directory").unwrap();
    s.call(&page, say(chat, "sandbox")).await.ok();
    ended(&s, chat).await;
    assert!(
        page_of(&s, &page, chat).await["said"]
            .as_array()
            .unwrap()
            .iter()
            .rfind(|row| row["by"] == "model")
            .is_some_and(|row| row["words"] == "inside")
    );
}

#[tokio::test]
async fn time_that_ends_while_the_program_runs_makes_the_next_step_ask() {
    for (program, script) in [
        ("claude", include_str!("../stand-ins/claude")),
        ("codex", include_str!("../stand-ins/codex")),
    ] {
        check_expiry(program, script).await;
    }
}

async fn check_expiry(program: &str, script: &str) {
    use nonlinear_server::{WorkAnswer, WorkChoice};
    let desk = Arc::new(StandIn::with_work_pane(|pane| {
        let choice = if pane.choices.contains(&WorkChoice::Start) {
            WorkChoice::Start
        } else if pane.choices.contains(&WorkChoice::Confirm) {
            WorkChoice::Confirm
        } else if pane.choices == [WorkChoice::Risky] {
            WorkChoice::Risky
        } else if pane.choices.contains(&WorkChoice::Decline) {
            WorkChoice::Decline
        } else {
            WorkChoice::Deny
        };
        Some(WorkAnswer {
            suppress: false,
            choice,
            reason: String::new(),
        })
    }));
    let (s, page, home) = with_desk(program, script, 1, desk.clone());
    let (project, tree) = project_folder(&s, &desk, &home);
    let chat = begin(&s, &page).await;
    let pane = |project: Option<i64>| chats(json!({"work_pane":{"chat":chat, "project":project}}));
    s.call(&page, pane(Some(project))).await.ok();
    let key = format!("chat-context.work.permission.chat.{chat}");
    let until = s.store.now() + 60_000;
    s.call(
        &page,
        json!({"window":{"set_chat_context":{"key":key,"from":null,"to":until}}}),
    )
    .await
    .ok();
    assert_eq!(
        page_of(&s, &page, chat).await["chat"]["work"]["until"],
        until
    );
    fs::write(home.path().join("mark-work"), "").unwrap();
    s.call(&page, say(chat, "wait for expiry")).await.ok();
    let waiting = home.path().join("waiting");
    tokio::time::timeout(Duration::from_secs(15), async {
        while !waiting.exists() {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
    s.clock.advance(60_000);
    fs::write(home.path().join("elapsed"), "").unwrap();
    may_i(&s, &page, chat).await;
    assert_eq!(
        fs::read_to_string(home.path().join("restarted")).unwrap(),
        fs::read_to_string(waiting).unwrap()
    );
    assert_eq!(
        page_of(&s, &page, chat).await["chat"]["work"]["expired"],
        true
    );
    s.call(&page, pane(None)).await.ok();
    ended(&s, chat).await;
    assert!(!tree.join("worked").exists());
}

#[tokio::test]
async fn the_model_that_answers_isnt_the_one_that_was_picked() {
    for (program, script) in [
        ("codex", include_str!("../stand-ins/codex")),
        ("claude", include_str!("../stand-ins/claude")),
    ] {
        let (s, page, _home) = with_program(program, script, 1);
        let chat = begin(&s, &page).await;
        s.call(&page, say(chat, "measure")).await.ok();
        ended(&s, chat).await;
        let open = page_of(&s, &page, chat).await;
        assert_eq!(open["fill"]["shortened"], 1, "{open}");
        assert_eq!(open["fill"]["of"], 1000);
        let reply = &open["said"][1];
        let turn = &reply["turn_use"];
        assert_eq!(turn["requested"], "model-1");
        if program == "codex" {
            assert_eq!(reply["model"], "model-2");
            assert_eq!(open["fill"]["used"], 800);
            assert_eq!(turn["tokens"]["total"], 5000);
            assert_eq!(open["said"][3]["words"], "This chat is 80% full.");
            assert_eq!(open["said"].as_array().unwrap().len(), 4);
        } else {
            assert_eq!(open["fill"]["used"], 750);
            assert_eq!(open["fill"]["cutoff"], 900);
            assert_eq!(open["fill"]["parts"], json!([["talk", 500]]));
            assert_eq!(
                turn["tokens"],
                json!({"total":160,"output":10,"reread":100})
            );
            assert_eq!(open["said"].as_array().unwrap().len(), 3);
        }
        // Two windows see one note. Neither reading the page nor asking
        // the program again without a reading repeats the reminder.
        assert_eq!(open["said"], page_of(&s, &page, chat).await["said"]);
        s.call(&page, say(chat, "hello")).await.ok();
        ended(&s, chat).await;
        let after = page_of(&s, &page, chat).await;
        assert!(after["fill"]["used"].is_null());
        assert_eq!(after["fill"]["shortened"], 1);
        let previous = s.store.chat_to_run(chat).unwrap().their_id;
        refresh_context(&s, &page, chat).await;
        assert_ne!(s.store.chat_to_run(chat).unwrap().their_id, previous);
        s.call(&page, say(chat, "Continue here")).await.ok();
        ended(&s, chat).await;
        let expected = if program == "codex" {
            "Kept the correction"
        } else {
            "resumed"
        };
        assert_eq!(
            s.store.chat(chat, None).unwrap().said.last().unwrap().words,
            expected
        );
    }
}

async fn preview_context(s: &Server, page: &Agent, chat: i64) -> i64 {
    let last = s.store.chat(chat, None).unwrap().said.last().unwrap().id;
    s.call(
        page,
        chats(json!({"refresh":{"chat":chat,"last":last,"action":"now"}})),
    )
    .await
    .ok();
    let current = || s.store.chat(chat, None).unwrap();
    until(|| {
        current()
            .refresh
            .is_none_or(|r| r.stage == nonlinear_wire::RefreshStage::Review)
    })
    .await;
    current()
        .refresh
        .unwrap_or_else(|| panic!("{:?}", current().said.last()))
        .note
}

async fn refresh_context(s: &Server, page: &Agent, chat: i64) {
    let note = preview_context(s, page, chat).await;
    let current = || s.store.chat(chat, None).unwrap();
    s.call(
        page,
        chats(json!({"refresh":{"chat":chat,"last":note,"action":{"accept":"Keep both files."}}})),
    )
    .await
    .ok();
    until(|| current().refresh.is_none()).await;
    assert_eq!(current().boundary, Some(note));
}

#[tokio::test]
async fn a_working_chat_switches_only_on_the_owners_choice() {
    use nonlinear_server::{WorkAnswer, WorkChoice};
    use std::sync::atomic::{AtomicUsize, Ordering};
    let questions = Arc::new(AtomicUsize::new(0));
    let count = questions.clone();
    let desk = Arc::new(StandIn::with_work_pane(move |pane| {
        let choice = pane.choices[0];
        let mut suppress = false;
        match choice {
            WorkChoice::Start => {}
            WorkChoice::Switch => {
                assert!(
                    pane.text.contains("Codex")
                        && pane.text.contains("work")
                        && pane.text.contains("Go ahead"),
                    "{}",
                    pane.text
                );
                match count.fetch_add(1, Ordering::SeqCst) {
                    0 => return None,
                    1 => suppress = true,
                    _ => panic!("unexpected question"),
                }
            }
            _ => panic!("{}", pane.title),
        }
        Some(WorkAnswer {
            choice,
            suppress,
            reason: String::new(),
        })
    }));
    let script = include_str!("../stand-ins/claude").replace(
        "models=[dict(value=",
        "models=[dict(value=\"model-2\"),dict(value=",
    );
    let (s, page, home) = with_desk("claude", &script, 2, desk.clone());
    let codex = include_str!("../stand-ins/codex")
        .replace("if working:\n            assert p[\"approvalPolicy\"]", "if working:\n            assert method == \"thread/start\"\n            assert p[\"approvalPolicy\"]")
        .replace("text = p[\"input\"][0][\"text\"].rsplit", "assert \"earlier words\" in p[\"input\"][0][\"text\"]\n        text = p[\"input\"][0][\"text\"].rsplit");
    stand_in(&Places::under(home.path()).search[0].join("codex"), &codex);
    let (project, _) = project_folder(&s, &desk, &home);
    let models = s.call(&page, chats(json!("models"))).await.ok();
    let id = |program: &str, name: &str| {
        models
            .as_array()
            .unwrap()
            .iter()
            .find(|m| m["place"]["account"]["program"] == program && m["name"] == name)
            .unwrap_or_else(|| panic!("{models}"))["id"]
            .as_u64()
            .unwrap()
    };
    let first = id("claude", "model-1");
    let second = id("claude", "model-2");
    let other = id("codex", "model-1");
    let memory = "chat-context.work.memory.all";
    let remember = |from: Value, to: &str| {
        s.store
            .set_chat_context(&owner_ctx(), memory, &from, &json!(to))
            .unwrap()
    };
    remember(Value::Null, "off");
    let chat = s
        .call(&page, chats(json!({"new":{"model":first,"for_work":true}})))
        .await
        .ok()
        .as_i64()
        .unwrap();
    s.call(
        &page,
        chats(json!({"work_pane":{"chat":chat,"project":project}})),
    )
    .await
    .ok();
    let deadline = s.store.now() + 3_600_000;
    s.store
        .set_chat_context(
            &owner_ctx(),
            &format!("chat-context.work.permission.chat.{chat}"),
            &Value::Null,
            &json!(deadline),
        )
        .unwrap();
    s.call(&page, say(chat, "earlier words")).await.ok();
    ended(&s, chat).await;
    let switch = |open: &Value, model: u64| {
        let work = &open["switches"][model.to_string()][0];
        assert!(work.is_string(), "{open}");
        chats(json!({"model":{"chat":chat,"model":model,"work":work}}))
    };
    let before = page_of(&s, &page, chat).await;
    let competing = switch(&before, other);
    s.call(&page, switch(&before, second)).await.ok();
    s.call(&page, competing).await.refused(400);
    assert_eq!(questions.load(Ordering::SeqCst), 0);
    let kept = page_of(&s, &page, chat).await;
    assert_eq!(kept["chat"]["work"]["until"], deadline);
    assert_eq!(kept["chat"]["work"]["path"], before["chat"]["work"]["path"]);
    assert_eq!(kept["chat"]["model"], "model-2");
    let ask = nonlinear_core::permissions::ASK_SWITCH;
    let agent = s.agent("agent-a").await;
    let setting = json!({"window":{"set_chat_context":{"key":ask,"from":null,"to":false}}});
    s.call(&agent, setting).await.refused(403);
    s.call(&agent, switch(&kept, other)).await.refused(403);
    s.call(&page, switch(&kept, other)).await.refused(400);
    assert_eq!(page_of(&s, &page, chat).await, kept);
    assert_eq!(s.store.pref(ask).unwrap(), None);
    assert!(!home.path().join("memory-switches").exists());
    s.call(&page, switch(&kept, other)).await.ok();
    assert_eq!(s.store.pref(ask).unwrap(), Some(json!(false)));
    // The first switch sends the earlier words in full. On the way back this
    // new message no longer fits in the handoff writer’s fallback window.
    let long = "a".repeat(nonlinear_core::handoff::HANDOFF_BYTES);
    s.call(&page, say(chat, &format!("{long}\nsandbox")))
        .await
        .ok();
    ended(&s, chat).await;
    let after = page_of(&s, &page, chat).await;
    assert!(
        after["said"]
            .as_array()
            .unwrap()
            .iter()
            .any(|m| m["words"] == "inside"),
        "{after}"
    );
    // More memory than this chat was given still needs the Mac’s yes, also without the question.
    remember(json!("off"), "app");
    let after = page_of(&s, &page, chat).await;
    s.call(&page, switch(&after, first)).await.ok();
    let current = || s.store.chat(chat, None).unwrap();
    until(|| current().refresh.is_none()).await;
    assert!(current().boundary.is_some(), "{:?}", current().said.last());
    let switched = page_of(&s, &page, chat).await;
    assert_eq!(switched["chat"]["work"]["until"], deadline);
    assert_eq!(questions.load(Ordering::SeqCst), 2);
    assert!(switched["said"].as_array().unwrap().iter().any(|m| {
        m["words"].as_str().is_some_and(|line| {
            line.starts_with("Goes on with model-1 · Claude")
                && line.ends_with(" in work from here.")
        })
    }));
    s.call(&page, say(chat, "once more")).await.ok();
    ended(&s, chat).await;
    let limited = page_of(&s, &page, chat).await;
    assert!(
        limited["said"].as_array().unwrap().iter().any(|m| {
            m["words"]
                .as_str()
                .is_some_and(|line| line.starts_with("This chat kept its approved access."))
        }),
        "{limited}"
    );
}
