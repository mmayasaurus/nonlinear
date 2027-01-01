use super::*;
use nonlinear_server::Places;

fn with_program(
    program: &str,
    script: &str,
    places_at_once: usize,
) -> (Server, Agent, tempfile::TempDir) {
    let home = tempfile::tempdir().unwrap();
    let places = Places::under(home.path());
    fs::create_dir_all(&places.search[0]).unwrap();
    stand_in(&places.search[0].join(program), script);
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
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
    s.call(&page, say(failed, "failure")).await.ok();
    ended(&s, failed).await;
    let partial = page_of(&s, &page, failed).await;
    assert_eq!(partial["said"][1]["words"], "reply", "{partial}");
    assert!(
        partial["said"][1]["state"]["failed"].is_string(),
        "{partial}"
    );
    let sent = home.path().join("sent");
    let pids = fs::read_to_string(&sent).unwrap();
    assert_eq!(pids.lines().count(), 3);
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
        "error",
        "crash",
        "broken",
    ] {
        let chat = begin(&s, &page).await;
        s.call(&page, say(chat, words)).await.ok();
        ended(&s, chat).await;
        let bad = page_of(&s, &page, chat).await;
        let kept = if words == "broken" { "hello" } else { "" };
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
    s.call(&page, say(chat, "continue")).await.ok();
    ended(&s, chat).await;
    assert_eq!(s.store.chat_to_run(chat).unwrap().their_id, Some(before));
    assert_eq!(
        page_of(&s, &page, chat).await["said"][3]["words"],
        "resumed"
    );
    let accounts = || s.call(&page, json!({"window":"accounts"}));
    let models = || s.call(&page, chats(json!("models")));
    accounts().await.ok();
    assert_eq!(models().await.ok().as_array().unwrap().len(), 1);
    fs::write(home.path().join("key"), "").unwrap();
    accounts().await.ok();
    assert_eq!(models().await.ok(), json!([]));
    s.call(&page, say(chat, "stay here")).await.ok();
    let waiting = waiting(&s, &page, chat, json!("sign_in")).await;
    assert_eq!(waiting["said"][4]["state"], "waits");
    assert!(!home.path().join("sent").exists());
    fs::rename(home.path().join("key"), home.path().join("off")).unwrap();
    accounts().await.ok();
    assert_eq!(models().await.ok().as_array().unwrap().len(), 1);
    assert!(!home.path().join("sent").exists());
}
