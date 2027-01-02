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

#[cfg(debug_assertions)]
#[path = "../examples/support/companies.rs"]
mod companies;

#[cfg(debug_assertions)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn company_keys_only_send_the_selected_chat_and_keep_partial_answers() {
    use crate::keys::companies::ALL;
    use serde_json::{Value, json};
    use std::sync::Mutex;
    use std::time::Duration;
    let sent = Arc::new(Mutex::new(Vec::new()));
    let record = sent.clone();
    let port = companies::start(move |path, headers, body| {
        let key = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());
        if path.ends_with("/endpoints/zdr") {
            assert!(!headers.contains_key("authorization"));
        } else if path == "/v1beta/models" {
            assert!(key("x-goog-api-key") == Some(BAD));
        } else if path == "/v1/messages"
            || (path == "/v1/models" && headers.contains_key("anthropic-version"))
        {
            assert!(key("x-api-key") == Some(BAD));
            assert!(key("anthropic-version").is_some());
        } else {
            assert!(
                key("authorization") == Some(format!("Bearer {BAD}").as_str()),
                "expected bearer header for {path}"
            );
        }
        if !body.is_null() {
            assert_eq!(body["stream"], true);
            assert!(
                body[if path.ends_with("/responses") {
                    "input"
                } else {
                    "messages"
                }]
                .is_array()
            );
            if path.starts_with("/api/v1/") {
                assert_eq!(body["provider"]["only"], json!(["host-a"]));
                assert_eq!(body["provider"]["data_collection"], "deny");
            }
            record.lock().unwrap().push((path.to_owned(), body.clone()));
        }
    })
    .await;
    let bench = nonlinear_core::testing::Bench::quick();
    let dir = bench.dir;
    let desk = Arc::new(StandIn::default());
    desk.prepare(crate::Answers {
        yes: true,
        ..Default::default()
    });
    let mut window = Window::new(desk.clone(), CopyKind::Test).unwrap();
    window.company_port = Some(port);
    let settings = Settings {
        window: Some(window),
        log: crate::Log::new(|line| no_key(line.as_bytes())),
        ..Settings::default()
    };
    let app = Arc::new(App::new(Arc::new(bench.store), 1, settings).unwrap());
    let (_, refused) = call(&app, json!({"ask_company_key":{"id":BAD}})).await;
    assert!(refused.get("ok").is_none());
    let ok = async |op: Value| {
        let (status, reply) = call(&app, op).await;
        assert_eq!(status, 200, "{reply}");
        reply["ok"].clone()
    };
    let seen = |id| app.store.company_key(id).unwrap().row.changed_at;
    let paths = [
        "/v1beta/openai/chat/completions",
        "/v1/responses",
        "/v1/chat/completions",
        "/api/paas/v4/chat/completions",
        "/chat/completions",
        "/v1/chat/completions",
        "/api/v1/chat/completions",
        "/v1/messages",
        "/v1/responses",
        "/v1/chat/completions",
    ];
    assert_eq!(paths.len(), ALL.len());
    let other = ALL.iter().find(|row| row.host.is_empty()).unwrap();
    let limited = [
        (other, "/v1/messages", "messages"),
        (other, "/v1/responses", "responses"),
        (other, "/v1/chat/completions", "chat"),
    ];
    for (row, path, form) in ALL
        .iter()
        .zip(paths)
        .map(|(r, p)| (r, p, ""))
        .chain(limited)
    {
        let service = row.host.is_empty().then(|| {
            json!({"address":"http://127.0.0.1:9000/v1","form":"chat","needs_key":true,"price":null})
        });
        let hosts = row
            .strict_hosts
            .map(|_| json!({"which":"keep_nothing","only":[],"order":[],"allow_fallbacks":true}));
        let mut settings = json!({"company":row.id,"name":"Personal","service":service,"hosts":hosts,"retry_seconds":0,
            "limits":{"day":"no","month":"no","month_day":31}});
        if !form.is_empty() {
            settings["limits"]["day"] = json!({"cents":1});
            settings["limits"]["month"] = json!({"cents":2});
            settings["service"]["form"] = json!(form);
            let input = if form == "responses" { 2_000_000 } else { 0 };
            settings["service"]["price"] = json!({"input":input,"output":2_000_000});
        }
        let id = ok(json!({"save_company_key":{"settings":settings}}))
            .await
            .as_i64()
            .unwrap();
        desk.type_secret(crate::Secret::new(BAD.as_bytes().to_vec()));
        ok(json!({"ask_company_key":{"id":id,"seen":seen(id)}})).await;
        if !app.store.has_a_backup() {
            let snapshot = app.store.back_up().unwrap();
            no_key(&std::fs::read(snapshot.dir.join("nonlinear.db")).unwrap());
        }
        if row.list.is_some() {
            let list = ok(json!({"key_models":{"id":id,"refresh":true}})).await;
            assert_eq!(list["models"].as_array().unwrap().len(), 1, "{list}");
            assert_eq!(
                list,
                ok(json!({"key_models":{"id":id,"refresh":false}})).await
            );
        }
        let models: &[&str] = if !form.is_empty() {
            &["at-limit"]
        } else if row.host.is_empty() {
            &["plain", "broken", "stop", "refused", "busy", "forget"]
        } else {
            &["model-a"]
        };
        for &name in models {
            let choice = ok(json!({"pick_key_model":{"id":id,"name":name}})).await;
            let chat = ok(json!({"chats":{"new":{"model":choice["id"]}}})).await;
            assert!(sent.lock().unwrap().is_empty());
            ok(json!({"chats":{"say":{"chat":chat,"words":"Question","files":[]}}})).await;
            let mut stopped = false;
            let message = tokio::time::timeout(Duration::from_secs(15), async {
                loop {
                    let page = ok(json!({"chats":{"open":{"chat":chat,"before":null}}})).await;
                    if let Some(said) = page["said"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .find(|s| s["by"] == "model")
                    {
                        if said["state"] != "coming" {
                            break said.clone();
                        }
                        if matches!(name, "stop" | "forget")
                            && !stopped
                            && said["words"]
                                .as_str()
                                .is_some_and(|s| s.starts_with("Hell"))
                        {
                            if name == "forget" {
                                ok(json!({"forget_company_key":{"id":id,"seen":seen(id)}})).await;
                            } else {
                                ok(json!({"chats":{"stop":{"chat":chat}}})).await;
                            }
                            stopped = true;
                        }
                    }
                    tokio::time::sleep(Duration::from_millis(20)).await;
                }
            })
            .await
            .unwrap();
            let requests = std::mem::take(&mut *sent.lock().unwrap());
            assert!(requests.iter().all(|(sent, _)| sent == path));
            let field = if path.ends_with("/responses") {
                "max_output_tokens"
            } else {
                "max_tokens"
            };
            if name == "at-limit" {
                let mut original = requests[0].1.clone();
                let ceiling = original.as_object_mut().unwrap().remove(field).unwrap();
                let input = if form == "responses" {
                    original.to_string().len().div_ceil(4)
                } else {
                    0
                };
                assert_eq!(ceiling, 5000 - input, "{form}");
                if form == "chat" {
                    assert_eq!(requests.len(), 2);
                    assert!(requests[1].1.get(field).is_none());
                } else {
                    assert_eq!(requests.len(), 1);
                }
                assert_eq!(message["state"], "stopped", "{message}");
                if form == "messages" {
                    assert_eq!(message["words"].as_str().unwrap().len(), 20_000);
                    assert_eq!(message["bill"]["cost"]["estimated"], 10_000);
                } else {
                    assert_eq!(message["words"], "Hello", "{form} {message}");
                }
                let page = ok(json!({"chats":{"open":{"chat":chat,"before":null}}})).await;
                assert_eq!(
                    page["said"].as_array().unwrap().last().unwrap()["words"],
                    "This reply stopped at your daily limit. Change the limit to continue."
                );
                continue;
            }
            assert_eq!(requests.len(), 1);
            assert!(requests[0].1.get("max_completion_tokens").is_none());
            if path.ends_with("/messages") {
                assert_eq!(requests[0].1[field], 32_000);
            } else {
                assert!(requests[0].1.get(field).is_none());
            }
            if matches!(name, "busy" | "refused") {
                assert!(message["state"]["failed"].is_string(), "{message}");
                assert!(message["bill"].is_null());
                continue;
            }
            assert!(
                message["words"].as_str().unwrap().starts_with("Hello"),
                "{message}"
            );
            assert_eq!(message["bill"]["input"], 7, "{message}");
            assert_eq!(message["bill"]["output"], 2);
            assert_eq!(message["turn_use"]["tokens"]["total"], 9, "{message}");
            assert_eq!(message["turn_use"]["tokens"]["output"], 2);
            if matches!(name, "broken" | "stop" | "plain") {
                assert_eq!(message["bill"]["cost"]["reported"], 3000);
            }
            if name == "plain" {
                // A malformed handoff still costs one request on this key.
                ok(json!({"chats":{"refresh":{"chat":chat,"last":message["id"],"action":"now"}}}))
                    .await;
                let page = tokio::time::timeout(Duration::from_secs(10), async {
                    loop {
                        let page = ok(json!({"chats":{"open":{"chat":chat,"before":null}}})).await;
                        if page["refresh"].is_null() {
                            break page;
                        }
                        tokio::time::sleep(Duration::from_millis(10)).await;
                    }
                })
                .await
                .unwrap();
                assert!(page["boundary"].is_null());
                assert_eq!(page["said"][2]["bill"]["key_id"], id);
                assert_eq!(std::mem::take(&mut *sent.lock().unwrap()).len(), 1);
            }
            match name {
                "broken" => assert!(message["state"]["failed"].is_string()),
                "stop" | "forget" => assert_eq!(message["state"], "stopped"),
                _ => assert_eq!(message["state"], "whole"),
            }
        }
        let key = app.store.company_key(id).unwrap();
        if key.row.state != nonlinear_wire::KeyState::Removed {
            ok(json!({"forget_company_key":{"id":id,"seen":seen(id)}})).await;
        }
        assert!(app.safe.get(&key.item).unwrap().is_none());
        assert!(crate::keys::service(&app, &key).is_err());
    }
    ok(json!("company_keys")).await;
    for entry in std::fs::read_dir(dir.path()).unwrap() {
        let path = entry.unwrap().path();
        if path.is_file() {
            no_key(&std::fs::read(path).unwrap());
        }
    }
}

#[tokio::test]
async fn a_failed_price_check_leaves_a_reason_without_naming_any_model() {
    let dir = TempDir::new().unwrap();
    let mut app = start(&dir.path().join("board"), CopyKind::Test);
    app.settings.window.as_mut().unwrap().company_port = Some(0);
    let lines = Arc::new(std::sync::Mutex::new(Vec::new()));
    let out = lines.clone();
    app.settings.log = crate::Log::new(move |line| out.lock().unwrap().push(line.to_string()));
    app.store
        .count_tokens(&nonlinear_core::testing::owner_ctx(), true)
        .unwrap();
    use nonlinear_core::{AiProgram, Answer, FilePart, TokenFolder, Used};
    app.store
        .save_tokens(
            &TokenFolder {
                program: AiProgram::Claude,
                account: None,
                key: "folder-a".into(),
            },
            &[FilePart {
                file: "f".into(),
                answers: vec![Answer {
                    id: 1,
                    run: "run".into(),
                    model: Some("model-a".into()),
                    rate: String::new(),
                    at: app.store.now(),
                    used: Used {
                        input: 1,
                        ..Used::default()
                    },
                }],
                ..FilePart::default()
            }],
            &jiff::tz::TimeZone::system(),
        )
        .unwrap();
    let app = Arc::new(app);
    let said = crate::usage::tokens(&app, None, None, None).unwrap();
    assert_eq!(said.models.len(), 1);
    assert!(app.store.begin_price_check().unwrap().is_none());
    for _ in 0..100 {
        if lines
            .lock()
            .unwrap()
            .iter()
            .any(|line| line.contains("price list") && !line.contains("model-a"))
        {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
    panic!("the failed check was silent");
}
