use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use nonlinear_wire::{FolderId, Notice, NoticeAsk, Op, Place, SERVER_FILE};
use serde_json::{Value, json};
use tempfile::TempDir;

use super::{Client, ClientError, SignedIn};
use crate::fake::{self, Answer, Fake, Seen};
use crate::from_where::{Attachable, look};

const SHORT: Duration = Duration::from_millis(600);
const LONG: Duration = Duration::from_secs(5);

/// A data folder with keys in it, as a server leaves it.
fn home() -> TempDir {
    let dir = TempDir::new().unwrap();
    let keys = json!({ "AGENT-A": "key-of-a", "AGENT-B": "key-of-b" });
    fs::write(dir.path().join("keys.json"), keys.to_string()).unwrap();
    fs::write(dir.path().join("read.key"), "key-to-read\n").unwrap();
    dir
}

fn place() -> Place {
    Place {
        program: "non".into(),
        folder: "/work/é".into(),
        worktree: None,
        session: None,
        program_run: None,
        settings: None,
    }
}

fn view() -> Op {
    Op::View { id: "TST-1".into() }
}

fn client(home: &Path) -> Client {
    let mut client = Client::new(home.into());
    let signed_in = client.sign_in(Some("Agent-A"), LONG).unwrap();
    assert_eq!(signed_in, SignedIn::Crew);
    client
}

/// Tries something again, with more time each time, until it comes out as it should. On a
/// busy computer even the server of a test can answer too late. Only a broken test tries
/// for so long that this gives up.
fn in_the_end(what: &str, mut is_so: impl FnMut(Duration) -> bool) {
    let since = Instant::now();
    let mut wait = SHORT;
    while !is_so(wait) {
        assert!(since.elapsed() < Duration::from_secs(60), "never: {what}");
        wait += SHORT;
    }
}

fn calls(seen: &[Seen]) -> Vec<Value> {
    seen.iter().map(Seen::json).collect()
}

#[test]
fn the_sandbox_can_refuse_the_first_look() {
    let home = home();
    let _fake = Fake::on(home.path(), |_| Answer::ok(json!(null)));
    let mut client = Client::new(home.path().into());
    let why =
        client.open_with(|_, _| Err(ureq::Error::Io(std::io::ErrorKind::PermissionDenied.into())));
    assert!(
        matches!(why,Err(ClientError::Words(message)) if message.contains("Carry on") && message.contains("sandbox"))
    );
}

#[test]
fn a_sandbox_isnt_a_missing_server() {
    let denied = ureq::Error::Io(std::io::ErrorKind::PermissionDenied.into());
    let said = super::reply(Err(denied), SHORT);
    assert!(
        matches!(said, Err(ClientError::Words(ref why)) if why.contains("seems to be running") && why.contains("Carry on") && why.contains("non mcp")),
        "{said:?}"
    );
}

#[test]
fn a_call_has_a_key_a_place_and_an_id_of_its_own() {
    let home = home();
    let fake = Fake::on(home.path(), |_| Answer::ok(json!(7)));
    let mut client = client(home.path());
    for _ in 0..2 {
        assert_eq!(client.call(&place(), view(), LONG).unwrap().ok, 7);
    }
    let asked = fake.asked();
    assert_eq!(asked.len(), 2);
    assert_eq!(asked[0].line, "POST /v1/call");
    assert_eq!(asked[0].header("authorization"), Some("Bearer key-of-a"));
    let host = format!("127.0.0.1:{}", fake.port);
    assert_eq!(asked[0].header("host"), Some(host.as_str()));
    let calls = calls(&asked);
    assert_eq!(calls[0]["op"], json!({ "view": { "id": "TST-1" } }));
    assert_eq!(calls[0]["place"]["folder"], "/work/é");
    assert_ne!(calls[0]["request_id"], calls[1]["request_id"]);
    // Who it is has to be shown once, and no key goes along.
    let health: Vec<Seen> = fake.seen().into_iter().filter(Seen::is_health).collect();
    assert_eq!(health.len(), 1);
    assert_eq!(health[0].header("authorization"), None);
}

#[test]
fn a_key_file_without_numbers_still_goes_by_name() {
    let home = home();
    let _server = Fake::on(home.path(), |_| Answer::ok(json!(1)));
    let mut client = Client::new(home.path().into());
    client.crew = Some((
        nonlinear_wire::FolderId::of(home.path()).unwrap(),
        2,
        "AGENT-A".into(),
    ));
    assert_eq!(
        client.sign_in(Some("agent-a"), LONG).unwrap(),
        SignedIn::Crew
    );
    assert_eq!(client.key().unwrap().0, "key-of-a");
}

#[test]
fn whoever_the_crew_doesnt_have_only_reads() {
    let home = home();
    let fake = Fake::on(home.path(), |_| Answer::ok(json!(1)));
    for (name, signed_in, key) in [
        (None, SignedIn::Nobody, "key-to-read"),
        (Some("agent-x"), SignedIn::Unknown, "key-to-read"),
        // As names are compared everywhere else.
        (Some(" agent-B\u{200b}"), SignedIn::Crew, "key-of-b"),
    ] {
        let mut client = Client::new(home.path().into());
        assert_eq!(client.sign_in(name, LONG).unwrap(), signed_in, "{name:?}");
        client.call(&place(), view(), LONG).unwrap();
        let asked = fake.asked();
        let bearer = format!("Bearer {key}");
        let last = asked.last().unwrap();
        assert_eq!(last.header("authorization"), Some(bearer.as_str()));
        if signed_in == SignedIn::Unknown {
            client.retired(&place(), "agent-x");
            assert_eq!(fake.asked().last().unwrap().json()["is_read"], false);
        }
    }
}

#[test]
fn keys_that_cant_be_read_are_said_in_words() {
    let home = home();
    let _fake = Fake::on(home.path(), |_| Answer::ok(json!(1)));
    let refused = |name: Option<&str>, file: &str| {
        let mut client = Client::new(home.path().into());
        let Err(ClientError::Words(why)) = client.sign_in(name, LONG) else {
            panic!("there is no {file}");
        };
        assert!(why.contains(file), "{why}");
        assert!(!why.contains("key-of"), "{why}");
    };
    fs::write(home.path().join("keys.json"), r#"{"AGENT-A": "key-of-a""#).unwrap();
    refused(Some("agent-a"), "keys.json");
    fs::remove_file(home.path().join("read.key")).unwrap();
    refused(None, "read.key");
}

#[test]
fn no_key_goes_to_somebody_who_isnt_the_server() {
    let home = home();
    for answer in [
        json!({ "name": "nonlinear", "version": "0.1.0", "pid": 1 }),
        json!({ "name": "nonlinear", "version": "0.1.0", "pid": 1, "proof": "00".repeat(32) }),
    ] {
        let fake = Fake::without_proof(home.path(), move |_| Answer::Json(200, answer.clone()));
        // It looks again for as long as it is to wait, and never takes that one for it.
        in_the_end("a second look", |wait| {
            let before = fake.seen().len();
            let mut client = Client::new(home.path().into());
            let refused = client.sign_in(Some("agent-a"), wait);
            assert!(
                matches!(refused, Err(ClientError::NotRunning)),
                "{refused:?}"
            );
            fake.seen().len() > before + 1
        });
        let seen = fake.seen();
        assert!(seen.iter().all(Seen::is_health));
        assert!(
            seen.iter()
                .all(|seen| seen.header("authorization").is_none())
        );
    }
}

#[test]
fn a_call_whose_answer_is_lost_is_sent_again_as_the_same_one() {
    let home = home();
    // Before a word, in the middle of the head, and in the middle of the body.
    for lost in [
        &b""[..],
        b"HTTP/1.1 200 OK\r\nContent-Le",
        b"HTTP/1.1 200 OK\r\nContent-Length: 30\r\n\r\n{\"ok\":",
    ] {
        let mut left = 2;
        let fake = Fake::on(home.path(), move |_| {
            left -= 1;
            if left < 0 {
                Answer::ok(json!("there"))
            } else {
                Answer::Bytes(lost.into())
            }
        });
        let mut client = client(home.path());
        let since = Instant::now();
        assert_eq!(client.call(&place(), view(), LONG).unwrap().ok, "there");
        // With a pause before each new try.
        assert!(since.elapsed() >= Duration::from_millis(500));
        let calls = calls(&fake.asked());
        assert_eq!(calls.len(), 3);
        assert_eq!(calls[0], calls[1]);
        assert_eq!(calls[0], calls[2]);
        // Another server could be there by now, so it is asked who it is first.
        let order: Vec<bool> = fake.seen().iter().map(Seen::is_health).collect();
        assert_eq!(order, [true, false, true, false, true, false]);
    }
}

#[test]
fn after_a_break_the_key_is_looked_up_again() {
    let home = home();
    let keys = home.path().join("keys.json");
    let mut first = true;
    let fake = Fake::on(home.path(), move |_| {
        if std::mem::take(&mut first) {
            // As when another server has started and made new ones.
            fs::write(&keys, r#"{"AGENT-A":"new-key"}"#).unwrap();
            return Answer::HangUp;
        }
        Answer::ok(json!(1))
    });
    client(home.path()).call(&place(), view(), LONG).unwrap();
    let asked = fake.asked();
    assert_eq!(asked[0].header("authorization"), Some("Bearer key-of-a"));
    assert_eq!(asked[1].header("authorization"), Some("Bearer new-key"));
}

fn numbered_home(dir: &TempDir) -> PathBuf {
    let home = dir.path().join("home");
    fs::create_dir(&home).unwrap();
    let keys = json!({"crew:1":"AGENT-A", "AGENT-A":"key-of-a"});
    fs::write(home.join("keys.json"), keys.to_string()).unwrap();
    fs::write(home.join("read.key"), "key-to-read").unwrap();
    home
}

#[test]
fn a_stop_after_the_key_was_found_is_a_change_only_if_the_lock_goes_too() {
    let dir = home();
    let home = dir.path();
    let _server = Fake::on(home, |_| Answer::ok(Value::Null));
    let mut client = Client::new(home.into());
    client.sign_in(None, LONG).unwrap();
    assert!(client.local_crew_key("agent-a").unwrap().is_some());

    // A normal stop takes only the server's file away.
    fs::rename(home.join(SERVER_FILE), home.join("before")).unwrap();
    let sign_in = |client: &mut Client| client.sign_in(Some("agent-a"), Duration::ZERO);
    assert!(matches!(sign_in(&mut client), Err(ClientError::NotRunning)));
    fs::rename(home.join("nonlinear.lock"), home.join("old")).unwrap();
    let answer = sign_in(&mut client);
    assert!(
        matches!(answer, Err(ClientError::FolderChanged)),
        "{answer:?}"
    );
}

#[test]
fn a_run_keeps_its_number_while_the_folder_cant_be_read() {
    let dir = TempDir::new().unwrap();
    let home = numbered_home(&dir);
    let fake = Fake::on(&home, |_| Answer::ok(Value::Null));
    let mut client = Client::new(home.clone());
    client.bind((fake.file.folder, 1, "AGENT-A".into()));
    let lock = home.join("nonlinear.lock");
    let away = home.join("away");
    fs::rename(&lock, &away).unwrap();
    let local = client.local_crew_key("agent-a");
    fs::rename(&away, &lock).unwrap();
    let keys = json!({
        "crew:1":"AGENT-B", "AGENT-B":"key-of-a",
        "crew:2":"AGENT-A", "AGENT-A":"other"
    });
    fs::write(home.join("keys.json"), keys.to_string()).unwrap();
    client.sign_in(Some("agent-a"), LONG).unwrap();
    assert_eq!(client.signed_key().as_deref(), Some("key-of-a"));
    assert!(local.is_err());
}

fn rejected() -> Answer {
    Answer::Json(
        401,
        json!({"message":nonlinear_core::UNKNOWN_KEY,"detail":null}),
    )
}

#[test]
fn a_cached_key_stays_in_its_folder_even_on_the_same_port() {
    let dir = TempDir::new().unwrap();
    let home = numbered_home(&dir);
    let fake = Fake::on(&home, |_| rejected());
    let mut client = client(&home);
    fake::go_back(&home);
    let error = client.call(&place(), view(), LONG).unwrap_err();
    let failed = crate::words::failed(error, &crate::args::Command::SignOff);
    assert!(
        failed.message.contains("data folder changed"),
        "{}",
        failed.message
    );
    assert!(fake.asked().is_empty());
}

#[test]
fn a_lost_reply_is_still_lost_when_the_key_lookup_fails_after_a_401() {
    for replaced in [false, true] {
        let dir = TempDir::new().unwrap();
        let home = numbered_home(&dir);
        let here = home.clone();
        let mut first = true;
        let fake = Fake::on(&home, move |_| {
            if std::mem::take(&mut first) {
                return Answer::HangUp;
            }
            if replaced {
                fake::go_back(&here);
            } else {
                fs::write(here.join("keys.json"), "?").unwrap();
            }
            rejected()
        });
        let error = client(&home).call(&place(), Op::SignOff, LONG).unwrap_err();
        assert!(matches!(error, ClientError::Later(_)), "{error:?}");
        let failed = crate::words::failed(error, &crate::args::Command::SignOff);
        let reason = if replaced {
            "data folder changed"
        } else {
            "keys.json"
        };
        assert!(
            failed.message.contains(reason) && failed.message.contains("outcome is unknown"),
            "{}",
            failed.message
        );
        assert_eq!(fake.asked().len(), 2);
    }
}

#[test]
fn a_broken_or_unreadable_401_doesnt_settle_a_lost_request() {
    let errors = [true, false].map(|broken| {
        let dir = TempDir::new().unwrap();
        let home = numbered_home(&dir);
        let here = home.clone();
        let mut first = true;
        let fake = Fake::on(&home, move |_| {
            if std::mem::take(&mut first) {
                return Answer::HangUp;
            }
            fs::write(here.join("keys.json"), "?").unwrap();
            if broken {
                fs::write(here.join(SERVER_FILE), "?").unwrap();
                Answer::Bytes(b"HTTP/1.1 401 No\r\nContent-Length: 20\r\n\r\n{".to_vec())
            } else {
                Answer::Json(401, Value::Null)
            }
        });
        let error = client(&home)
            .call(&place(), Op::SignOff, SHORT)
            .unwrap_err();
        assert_eq!(fake.asked().len(), 2);
        error
    });
    assert!(
        matches!(
            errors,
            [
                // On a slow Mac the time can be up before the broken file is seen.
                ClientError::Lost { .. },
                ClientError::Unclear {
                    status: Some(401),
                    ..
                }
            ]
        ),
        "{errors:?}"
    );
}

#[test]
fn a_folder_change_after_an_unreadable_401_keeps_the_loss() {
    let dir = TempDir::new().unwrap();
    let home = numbered_home(&dir);
    let here = home.clone();
    let mut first = true;
    let _fake = Fake::on(&home, move |_| {
        if std::mem::take(&mut first) {
            return Answer::HangUp;
        }
        fake::go_back(&here);
        Answer::Json(401, Value::Null)
    });
    let error = client(&home).call(&place(), Op::RunsOn, LONG).unwrap_err();
    assert!(
        matches!(error, ClientError::Later(ref why) if matches!(**why, ClientError::FolderChanged)),
        "{error:?}"
    );
}

#[test]
fn looking_up_a_new_key_after_a_401_keeps_the_loss_too() {
    let dir = TempDir::new().unwrap();
    let home = numbered_home(&dir);
    let here = home.clone();
    let mut sent = 0;
    let fake = Fake::without_proof(&home, move |seen| {
        if seen.is_health() {
            let file = nonlinear_wire::ServerFile::read(&here).unwrap();
            if sent == 2 {
                // The folder changes as the client reopens with the new key.
                fake::go_back(&here);
            }
            return fake::health(&file, seen);
        }
        sent += 1;
        if sent == 1 {
            return Answer::HangUp;
        }
        let keys = json!({"crew:1":"AGENT-A", "AGENT-A":"new-key"});
        fs::write(here.join("keys.json"), keys.to_string()).unwrap();
        rejected()
    });
    let on = Op::SignOn {
        hooked: false,
        wrapped: true,
        take_over: false,
    };
    let error = client(&home).call(&place(), on, LONG).unwrap_err();
    assert!(
        matches!(error, ClientError::Later(ref why) if matches!(**why, ClientError::FolderChanged)),
        "{error:?}"
    );
    assert_eq!(fake.asked().len(), 2);
}

#[test]
fn a_retirement_lookup_never_takes_a_number_to_another_folder() {
    let dir = TempDir::new().unwrap();
    let home = numbered_home(&dir);
    let here = home.clone();
    let mut reading = false;
    let fake = Fake::without_proof(&home, move |seen| {
        if seen.is_health() {
            let file = nonlinear_wire::ServerFile::read(&here).unwrap();
            if reading {
                fake::go_back(&here);
            }
            return fake::health(&file, seen);
        }
        if reading {
            return Answer::ok(json!("agent-b"));
        }
        reading = true;
        rejected()
    });
    let mut client = client(&home);
    client.inherited = true;
    let error = client.call(&place(), view(), LONG).unwrap_err();
    let failed = crate::words::failed(error, &crate::args::Command::SignOff);
    assert!(
        failed.message.contains("data folder changed"),
        "{}",
        failed.message
    );
    assert_eq!(fake.asked().len(), 1);
}

#[test]
fn a_refused_numbered_key_can_still_be_in_the_file() {
    let home = home();
    let keys = json!({"crew:1":"AGENT-A", "AGENT-A":"key-of-a"});
    fs::write(home.path().join("keys.json"), keys.to_string()).unwrap();
    let mut calls = 0;
    let fake = Fake::on(home.path(), move |_| {
        calls += 1;
        if calls == 3 {
            return Answer::HangUp;
        }
        Answer::Json(
            401,
            json!({"stand_down":null,"message":nonlinear_core::UNKNOWN_KEY,
            "detail":null,"notice":null}),
        )
    });
    let mut client = client(home.path());
    let mut messages = Vec::new();
    for (op, lost) in [(view(), false), (Op::RunsOn, false), (view(), true)] {
        let error = client.call(&place(), op, LONG).unwrap_err();
        assert_eq!(error.is_unsure(), lost);
        let Some(ClientError::Refused(body)) = error.refusal() else {
            panic!("the key was refused");
        };
        assert!(
            body.message
                .contains("may have been retired. Ask the owner"),
            "{}",
            body.message
        );
        assert!(!body.message.contains("keys.json"));
        assert_eq!(body.detail["crew_gone"], true);
        messages.push(body.message);
    }
    assert_eq!(messages[0], messages[2]);
    let asked = fake.asked();
    assert_eq!(asked.len(), 4);
    assert_eq!(asked[2].body, asked[3].body);
}

#[test]
fn a_refused_read_key_does_not_ask_about_retirement_again() {
    let home = home();
    fs::write(home.path().join("keys.json"), "{}").unwrap();
    let fake = Fake::on(home.path(), |_| {
        Answer::Json(
            401,
            json!({"stand_down":null,"message":nonlinear_core::UNKNOWN_KEY,
            "detail":null,"notice":null}),
        )
    });
    let mut client = Client::new(home.path().into());
    client.inherited = true;
    client.crew = Some((FolderId::of(home.path()).unwrap(), 1, "AGENT-A".into()));
    assert_eq!(
        client.sign_in(Some("agent-a"), LONG).unwrap(),
        SignedIn::Unknown
    );
    assert_eq!(client.retired(&place(), "agent-a"), None);
    assert_eq!(fake.asked().len(), 1);
}

#[test]
fn an_answer_with_a_status_is_final() {
    let home = home();
    for status in [400, 401, 409, 500, 503] {
        let fake = Fake::on(home.path(), move |_| {
            let body = json!({ "stand_down": null, "message": "No.", "detail": 1, "notice": null });
            Answer::Json(status, body)
        });
        let refused = client(home.path()).call(&place(), view(), LONG);
        let Err(ClientError::Refused(body)) = refused else {
            panic!("{status}: {refused:?}");
        };
        assert_eq!((body.message.as_str(), body.detail), ("No.", json!(1)));
        assert_eq!(fake.asked().len(), 1, "{status}");
    }
}

#[test]
fn nobody_is_followed_to_another_address() {
    let home = home();
    let other = TempDir::new().unwrap();
    let elsewhere = Fake::on(other.path(), |_| Answer::ok(json!(1)));
    let to = format!("Location: http://127.0.0.1:{}/v1/call", elsewhere.port);
    for status in [301, 302, 307, 308] {
        let to = to.clone();
        let _fake = Fake::on(home.path(), move |_| {
            Answer::With(status, to.clone(), Vec::new())
        });
        let refused = client(home.path()).call(&place(), view(), LONG);
        assert!(
            matches!(refused, Err(ClientError::Unclear { .. })),
            "{refused:?}"
        );
    }
    assert!(elsewhere.seen().is_empty());
}

/// However often the connection breaks, and whatever has to be asked for one after the other.
#[test]
fn all_of_it_together_ends_when_nobody_waits_any_more() {
    let home = home();
    let mut asked = 0;
    let fake = Fake::on(home.path(), move |_| {
        asked += 1;
        match asked {
            1 => Answer::HangUp,
            _ => Answer::Silence,
        }
    });
    let mut client = client(home.path()).until(Instant::now() + LONG);
    let since = Instant::now();
    let late = client.call(&place(), view(), 2 * LONG);
    assert!(
        matches!(&late, Err(ClientError::Late(took)) if *took <= LONG),
        "{late:?}"
    );
    assert!(since.elapsed() < 3 * LONG);
    assert_eq!(fake.asked().len(), 2);
    assert!(client.is_out_of_time());
}

/// A server that isn't there, and one that goes each time, are waited for no longer either.
#[test]
fn nobody_waits_for_a_server_after_the_time_is_up() {
    let nothing = home();
    let gone = home();
    let _fake = Fake::on(gone.path(), |_| Answer::HangUp);
    let nowhere = Client::new(nothing.path().to_owned());
    for client in [nowhere, client(gone.path())] {
        let since = Instant::now();
        let mut client = client.until(since + SHORT);
        let error = client.call(&place(), view(), 4 * LONG).unwrap_err();
        assert!(
            matches!(error, ClientError::NotRunning | ClientError::Lost { .. }),
            "{error:?}"
        );
        assert!(since.elapsed() < 3 * LONG, "{:?}", since.elapsed());
    }
}

#[test]
fn an_answer_that_never_comes_is_waited_for_once() {
    let home = home();
    let fake = Fake::on(home.path(), |_| Answer::Silence);
    let mut client = client(home.path());
    assert_eq!(client.patience, Duration::from_secs(60));
    client.patience = SHORT;
    let since = Instant::now();
    let late = client.call(&place(), view(), LONG);
    assert!(matches!(late, Err(ClientError::Late(SHORT))), "{late:?}");
    assert!(since.elapsed() < LONG);
    assert_eq!(fake.asked().len(), 1);
}

#[test]
fn without_a_server_it_gives_up_in_time() {
    let home = home();
    let gives_up = |what: &str, silent: bool| {
        let since = Instant::now();
        let mut client = Client::new(home.path().into());
        let none = client.sign_in(Some("agent-a"), SHORT);
        if silent {
            assert!(
                matches!(&none, Err(ClientError::Words(why)) if why.starts_with("Nonlinear doesn't answer.")),
                "{none:?}"
            );
        } else {
            assert!(
                matches!(none, Err(ClientError::NotRunning)),
                "{what}: {none:?}"
            );
        }
        let took = since.elapsed();
        assert!(
            took >= SHORT - Duration::from_millis(250),
            "{what}: {took:?}"
        );
        // Far less than the 5 seconds that it waits otherwise.
        assert!(took < Duration::from_secs(4), "{what}: {took:?}");
    };
    gives_up(&format!("no {SERVER_FILE}"), false);
    let _silent = Fake::without_proof(home.path(), |_| Answer::Silence);
    gives_up("somebody who says nothing", true);
    let mut gone = _silent.file.clone();
    gone.port = 1;
    fake::write_server_file(home.path(), &gone);
    gives_up("nobody at that port", false);
}

#[test]
fn a_server_that_goes_away_says_whether_a_call_was_on_its_way() {
    let home = home();
    let path: PathBuf = home.path().join(SERVER_FILE);
    let _fake = Fake::on(home.path(), move |_| {
        let _ = fs::remove_file(&path);
        Answer::HangUp
    });
    let mut one = client(home.path());
    let lost = one.call(&place(), view(), SHORT);
    let expected = matches!(lost, Err(ClientError::Lost { running: false }));
    assert!(expected, "{lost:?}");
    // It never went out again.
    let none = one.call(&place(), view(), SHORT);
    assert!(matches!(none, Err(ClientError::NotRunning)), "{none:?}");

    // The server is there each time, and each time the connection breaks.
    let _fake = Fake::on(home.path(), |_| Answer::HangUp);
    in_the_end("it is there and the call is lost", |wait| {
        match client(home.path()).call(&place(), view(), wait) {
            Err(ClientError::Lost { running }) => running,
            other => panic!("{other:?}"),
        }
    });
}

#[test]
fn an_answer_over_the_limit_names_the_size_that_fits() {
    let error = ureq::Error::BodyExceedsLimit(super::LONGEST);
    let Err(ClientError::Unclear { why, .. }) = super::reply(Err(error), SHORT) else {
        panic!("the limit should be explained");
    };
    assert!(why.contains("longer than 1 GB"), "{why}");
}

#[test]
fn a_long_answer_is_read_to_its_end() {
    let home = home();
    let long = "é".repeat(6 * 1024 * 1024);
    let sent = long.clone();
    let _fake = Fake::on(home.path(), move |_| Answer::ok(json!(sent)));
    let reply = client(home.path()).call(&place(), view(), LONG).unwrap();
    assert!(reply.ok == json!(long));
}

#[test]
fn what_was_told_is_said_once_and_briefly() {
    let home = home();
    let notice = Notice {
        stop: None,
        screens: Vec::new(),
        picks: Vec::new(),
        overlaps: Vec::new(),
        reviews: Vec::new(),
        votes: Vec::new(),
        code: vec![3],
        pulls: Vec::new(),
        notes: Vec::new(),
        rules: Vec::new(),
        triage: Vec::new(),
        line: "Answered: TST-1.".into(),
        asks: vec![NoticeAsk {
            ask: 1,
            changed_at: 2,
        }],
        moves: Vec::new(),
        news: Vec::new(),
        rooms: Vec::new(),
        from_owner: false,
    };
    for answer in [false, true] {
        let fake = Fake::on(home.path(), move |_| {
            if answer {
                Answer::Silence
            } else {
                Answer::HangUp
            }
        });
        let client = client(home.path());
        let since = Instant::now();
        client.told(&place(), &notice);
        // The limit is 1 second, and the rest is for a Mac with a lot to do.
        assert!(since.elapsed() < Duration::from_secs(4));
        let calls = calls(&fake.asked());
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0]["op"]["told"]["notice"]["asks"][0]["ask"], 1);
        assert_eq!(calls[0]["op"]["told"]["notice"]["code"][0], 3);
    }
}

/// A file that may be attached.
fn judged(path: &Path) -> Attachable {
    let (works, nowhere) = (path.parent().unwrap(), Path::new("/nowhere"));
    look(path, works, nowhere, false, String::new).unwrap()
}

/// Whatever has its name by then.
#[test]
fn the_file_that_was_judged_is_the_one_that_is_sent() {
    let home = home();
    let fake = Fake::on(home.path(), |_| {
        Answer::ok(json!({ "sha": "00", "size": 0 }))
    });
    let (path, secret) = (home.path().join("a.txt"), home.path().join("b.txt"));
    fs::write(&path, "harmless").unwrap();
    fs::write(&secret, "a secret").unwrap();
    let file = judged(&path);
    fs::rename(&path, home.path().join("c.txt")).unwrap();
    fs::rename(&secret, &path).unwrap();
    let sent = client(home.path()).send_file(&place(), &file, LONG);
    assert!(sent.is_ok(), "{sent:?}");
    assert_eq!(fake.asked().last().unwrap().body, b"harmless");
}

#[test]
fn a_file_is_sent_whole_with_its_place() {
    let home = home();
    let fake = Fake::on(home.path(), |seen| {
        Answer::ok(json!({ "sha": "00", "size": seen.body.len() }))
    });
    let mut client = client(home.path());
    let path = home.path().join("a file");
    for content in [&b"what is in it"[..], b"", &[7; 300_000]] {
        fs::write(&path, content).unwrap();
        let reply = client.send_file(&place(), &judged(&path), LONG).unwrap();
        assert_eq!(reply.ok["size"], content.len());
        let asked = fake.asked();
        let last = asked.last().unwrap();
        assert_eq!(last.line, "PUT /v1/blobs");
        assert!(last.body == content);
        assert_eq!(last.header("authorization"), Some("Bearer key-of-a"));
        let place = last.header("nonlinear-place").unwrap();
        assert!(
            place.is_ascii() && place.contains(r"/work/\u00e9"),
            "{place}"
        );
    }
}

#[test]
fn a_file_whose_way_breaks_is_fetched_again() {
    let home = home();
    // Before a word, in the middle of the head, and in the middle of the file.
    for lost in [
        &b""[..],
        b"HTTP/1.1 200 OK\r\nContent-Le",
        b"HTTP/1.1 200 OK\r\nContent-Length: 13\r\n\r\nwhat is",
    ] {
        let mut left = 2;
        let fake = Fake::on(home.path(), move |_| {
            left -= 1;
            if left < 0 {
                Answer::With(200, "X: y".into(), b"what is in it".into())
            } else {
                Answer::Bytes(lost.into())
            }
        });
        let mut client = client(home.path());
        let got = client.fetch(&place(), "00", LONG, |from| {
            let mut got = Vec::new();
            Ok(from.read_to_end(&mut got).ok().map(|_| got))
        });
        assert_eq!(got.unwrap(), b"what is in it");
        let asked = fake.asked();
        assert_eq!(asked.len(), 3);
        assert_eq!(asked[2].line, "GET /v1/blobs/00");
        assert_eq!(asked[2].header("authorization"), Some("Bearer key-of-a"));
    }
}

#[test]
fn a_file_that_isnt_given_says_why() {
    let home = home();
    let body = json!({ "stand_down": null, "message": "It is gone.", "detail": 0, "notice": null });
    let fake = Fake::on(home.path(), move |_| Answer::Json(500, body.clone()));
    let refused = client(home.path()).fetch(&place(), "00", LONG, |_| Ok(Some(())));
    let Err(ClientError::Refused(body)) = refused else {
        panic!("{refused:?}");
    };
    assert_eq!(body.message, "It is gone.");
    assert_eq!(fake.asked().len(), 1);
}

/// Fails in some way after the first call got lost.
fn after_a_loss(mut then: impl FnMut(&Path) -> Answer + Send + 'static) -> ClientError {
    let home = home();
    let at = home.path().to_owned();
    let mut lost = false;
    let fake = Fake::on(home.path(), move |_| {
        let answer = then(&at);
        if std::mem::replace(&mut lost, true) {
            answer
        } else {
            Answer::HangUp
        }
    });
    let failed = client(home.path())
        .call(&place(), view(), LONG)
        .unwrap_err();
    assert!(!fake.asked().is_empty());
    failed
}

fn no(stand_down: Value) -> Answer {
    let body = json!({ "stand_down": stand_down, "message": "No.", "detail": 0, "notice": null });
    Answer::Json(503, body)
}

#[test]
fn an_error_after_a_lost_answer_says_that_it_was_sent_before() {
    // Without a loss none of these says so.
    let home = home();
    let _fake = Fake::on(home.path(), |_| no(Value::Null));
    let refused = client(home.path())
        .call(&place(), view(), LONG)
        .unwrap_err();
    assert!(matches!(refused, ClientError::Refused(_)), "{refused:?}");

    let refused = after_a_loss(|_| no(Value::Null));
    assert!(
        matches!(&refused, ClientError::Later(why) if matches!(**why, ClientError::Refused(_)))
    );
    let unclear = after_a_loss(|home| {
        let _ = fs::hard_link(home.join("nonlinear.lock"), home.join("copy"));
        Answer::HangUp
    });
    assert!(matches!(&unclear, ClientError::Later(why) if matches!(**why, ClientError::Words(_))));
    let no_key = after_a_loss(|home| {
        let _ = fs::remove_file(home.join("keys.json"));
        Answer::HangUp
    });
    assert!(matches!(&no_key, ClientError::Later(why) if matches!(**why, ClientError::Words(_))));
    for unsure in [&refused, &unclear, &no_key] {
        assert!(unsure.is_unsure(), "{unsure:?}");
    }
    // A refusal can come before the server gets to look for the first answer.
    let stand_down = after_a_loss(|_| no(json!("claimed")));
    assert!(stand_down.is_unsure(), "{stand_down:?}");
    let unknown =
        after_a_loss(|_| Answer::Json(401, json!({"message": "Unknown key.", "detail": null})));
    assert!(unknown.is_unsure(), "{unknown:?}");
    // Only an explicit answer about earlier tries settles that nothing changed.
    let nothing_done = after_a_loss(|_| {
        let body = json!({ "stand_down": null, "message": "No.", "detail": 0, "notice": null,
            "nothing_done": true });
        Answer::Json(400, body)
    });
    assert!(
        matches!(nothing_done, ClientError::Refused(_)),
        "{nothing_done:?}"
    );
    assert!(!nothing_done.is_unsure());
}

#[test]
fn an_answer_that_cant_be_read_doesnt_say_what_was_done() {
    let home = home();
    for (status, body) in [(200, "what?"), (400, "<html>"), (200, "{}")] {
        let _fake = Fake::on(home.path(), move |_| {
            Answer::With(status, "X: y".into(), body.into())
        });
        let unclear = client(home.path())
            .call(&place(), view(), LONG)
            .unwrap_err();
        assert!(
            matches!(unclear, ClientError::Unclear { .. }),
            "{unclear:?}"
        );
        assert!(unclear.is_unsure());
    }
    assert!(!ClientError::NotRunning.is_unsure());
    assert!(!ClientError::Words(String::new()).is_unsure());
}

#[test]
fn a_file_that_was_only_sent_leaves_nothing_unsure() {
    let home = home();
    let mut lost = false;
    let fake = Fake::on(home.path(), move |_| {
        if std::mem::replace(&mut lost, true) {
            no(Value::Null)
        } else {
            Answer::HangUp
        }
    });
    let path = home.path().join("a file");
    fs::write(&path, "what is in it").unwrap();
    let refused = client(home.path()).send_file(&place(), &judged(&path), LONG);
    // Which issue it is for is only said in the next call.
    let refused = refused.unwrap_err();
    assert!(matches!(refused, ClientError::Refused(_)), "{refused:?}");
    let asked = fake.asked();
    // All of it each time, though it is open only once.
    let bodies = asked.iter().map(|seen| seen.body.as_slice());
    assert_eq!(bodies.collect::<Vec<_>>(), [b"what is in it"; 2]);
}

/// An earlier run of `agent-c` (crew 2) must never get `agent-d`'s key after a restore by hand:
/// when `agent-d` gets crew 3 (and `crew:highest` is ignored as a key lookup), `local_crew_key`
/// returns `None` while keeping `client.crew` bound so callers report `LOST_NUMBER`.
#[test]
fn an_earlier_run_does_not_get_a_new_agents_key_after_a_restore_by_hand() {
    let home = home();
    fs::write(home.path().join("nonlinear.lock"), "").unwrap();
    let folder = FolderId::of(home.path()).unwrap();

    // After restore without agent-c, keys.json keeps `crew:highest = "2"` until agent-d (3) arrives.
    for keys in [
        json!({
            "crew:1": "AGENT-A",
            "AGENT-A": "key-of-a",
            "crew:highest": "2"
        }),
        json!({
            "crew:1": "AGENT-A",
            "AGENT-A": "key-of-a",
            "crew:3": "AGENT-D",
            "AGENT-D": "key-of-d"
        }),
    ] {
        fs::write(home.path().join("keys.json"), keys.to_string()).unwrap();
        let mut client = Client::new(home.path().into());
        client.bind((folder, 2, "AGENT-C".into()));
        assert_eq!(client.local_crew_key("agent-c").unwrap(), None);
        assert_eq!(client.crew, Some((folder, 2, "AGENT-C".into())));
    }
}
