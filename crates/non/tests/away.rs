//! A server that isn't there, isn't the right one, or goes away.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::io::Read;
use std::net::TcpListener;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use common::fake::{Answer, Fake, Seen};
use common::{NOT_RUNNING, Said, Server, Team, non, run};
use nonlinear_wire::SERVER_FILE;
use serde_json::{Value, json};
use tempfile::TempDir;

/// A data folder as a server leaves it, with one agent in it.
fn data_folder() -> TempDir {
    let dir = TempDir::new().unwrap();
    let home = dir.path().join("data");
    fs::create_dir(&home).unwrap();
    fs::write(dir.path().join(".fleet-agent"), "").unwrap();
    fs::write(home.join("keys.json"), r#"{"AGENT-A":"key-of-a"}"#).unwrap();
    fs::write(home.join("read.key"), "key-to-read\n").unwrap();
    dir
}

/// `non` as this agent types it there.
fn typed(dir: &TempDir, words: &[&str]) -> Command {
    let mut command = non(&dir.path().join("data"), dir.path());
    command.args(words).env("NONLINEAR_AGENT", "agent-a");
    command
}

fn says(dir: &TempDir, words: &[&str]) -> Said {
    run(typed(dir, words), None)
}

fn plain(code: i32, said: &Said) -> &str {
    assert_eq!((said.code, said.out.as_str()), (Some(code), ""), "{said:?}");
    &said.err
}

fn refusal(message: &str) -> Value {
    json!({ "stand_down": null, "message": message, "detail": null, "notice": null })
}

#[test]
fn a_proxy_never_hears_of_anything() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let proxy = TcpListener::bind("127.0.0.1:0").unwrap();
    proxy.set_nonblocking(true).unwrap();
    let at = format!("http://{}", proxy.local_addr().unwrap());
    let mut behind = a.clone();
    for name in ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"] {
        behind = behind.with(name, &at).with(&name.to_lowercase(), &at);
    }
    behind.does(&["whoami"]);
    behind.does(&["create", "Through no proxy"]);
    fs::write(a.folder.join("log.txt"), "what is in it").unwrap();
    behind.does(&["attach", "TST-1", "log.txt"]);
    let number = a.ok(&["view", "TST-1"])["attachments"][0]["id"].to_string();
    behind.does(&["save", &number, "--to", "copy"]);
    let nobody = proxy.accept().unwrap_err();
    assert_eq!(nobody.kind(), std::io::ErrorKind::WouldBlock);
}

/// Copies a folder's files, each through `copy`.
fn copied(from: &Path, copy: impl Fn(&Path, &Path)) -> TempDir {
    let dir = TempDir::new().unwrap();
    fs::write(dir.path().join(".fleet-agent"), "").unwrap();
    fs::create_dir(dir.path().join("data")).unwrap();
    for file in fs::read_dir(from).unwrap() {
        let file = file.unwrap();
        if file.file_type().unwrap().is_file() {
            copy(
                &file.path(),
                &dir.path().join("data").join(file.file_name()),
            );
        }
    }
    dir
}

#[test]
fn a_copy_of_the_data_folder_gets_nobodys_answer() {
    let dir = data_folder();
    let home = dir.path().join("data");
    fs::write(home.join("nonlinear.lock"), "").unwrap();
    let fake = Fake::on(&home, |_| Answer::ok(json!([])));
    assert_eq!(says(&dir, &["list"]).code, Some(0));
    let before = fake.seen().len();

    let copy = copied(&home, |from, to| assert!(fs::copy(from, to).is_ok()));
    // Another one with the same lock. That is said at once, and in its own words.
    let twin = copied(&home, |from, to| fs::hard_link(from, to).unwrap());
    let said = says(&twin, &["list"]);
    let why = plain(1, &said);
    assert_ne!(why, NOT_RUNNING);
    assert!(why.contains("copy"), "{why}");
    let said = says(&copy, &["list"]);
    assert_eq!(plain(1, &said), NOT_RUNNING);
    // Neither key nor question got to the server of the first.
    assert_eq!(fake.seen().len(), before);
}

#[test]
fn a_server_is_asked_for_every_quarter_of_a_second_for_five_seconds() {
    let dir = data_folder();
    let times = Arc::new(Mutex::new(Vec::new()));
    let asked = Arc::clone(&times);
    let fake = Fake::without_proof(&dir.path().join("data"), move |_| {
        asked.lock().unwrap().push(Instant::now());
        Answer::HangUp
    });
    let said = says(&dir, &["list"]);
    assert_eq!(plain(1, &said), NOT_RUNNING);
    let times = times.lock().unwrap();
    // From the first try to the last, so that starting the program doesn't count.
    let took = *times.last().unwrap() - times[0];
    assert!(took > Duration::from_millis(4500), "{took:?}");
    assert!(took < Duration::from_secs(7), "{took:?}");
    let tries = times.len();
    assert!((10..=21).contains(&tries), "{tries}");
    assert!(fake.asked().is_empty());
}

#[test]
fn without_a_data_folder_it_says_what_to_set() {
    let dir = data_folder();
    for value in [None, Some("")] {
        let mut command = typed(&dir, &["list"]);
        match value {
            Some(value) => command.env("NONLINEAR_HOME", value),
            None => command.env_remove("NONLINEAR_HOME"),
        };
        let said = run(command, None);
        let why = plain(1, &said);
        assert!(
            why.contains("NONLINEAR_HOME") && why.lines().count() < 4,
            "{why}"
        );
    }
}

#[test]
fn what_the_server_says_is_final_and_comes_as_it_is() {
    let dir = data_folder();
    let home = dir.path().join("data");
    for (status, message) in [
        (
            400,
            "Nothing was done, because an earlier change couldn't be saved in keys.json here:\n\
             > /some/folder",
        ),
        (503, "The data folder was moved."),
        (500, "Something went wrong."),
    ] {
        let fake = Fake::on(&home, move |_| Answer::Json(status, refusal(message)));
        let said = says(&dir, &["comment", "TST-1", "Hello"]);
        assert_eq!(plain(1, &said), format!("{message}\n"));
        assert_eq!(fake.asked().len(), 1);
    }
}

#[test]
fn a_server_that_is_stopping_does_nothing_more_and_says_so() {
    let server = Arc::new(Server::start());
    let team = Team::on(Arc::clone(&server));
    let a = team.agent("agent-a");
    let id = team.issue("One");
    team.issue("Two");
    a.does(&["sign-on"]);
    server.store.stop_saving();
    const WHY: &str = "Nonlinear is stopping, so nothing was saved. Try again once it runs again.";
    // An error like any other: nobody has to stand down, and nothing is unsure.
    assert_eq!(a.fails(1, &["comment", &id, "Hello"]), format!("{WHY}\n"));
    let (code, value) = a.json(&["claim", &id]);
    assert_eq!(code, 1);
    assert_eq!(value["error"]["stand_down"], Value::Null);
    assert_eq!(value["error"]["message"], WHY);
    let said = a.non(&["claim", &id, "TST-2"]);
    assert_eq!((said.code, said.out.as_str()), (Some(1), ""));
    assert_eq!(said.err, format!("{WHY}\n{WHY}\n"));
    // Looking still works.
    let issue = a.ok(&["view", &id]);
    assert_eq!(
        (&issue["claim"], &issue["comments"]),
        (&Value::Null, &json!([]))
    );
}

#[test]
fn a_change_that_may_have_been_done_says_how_to_find_out() {
    let mut commands = Vec::new();
    let cases = [
        (&["comment", "TST-1", "Hello"][..], Some("non view TST-1")),
        (&["sign-on"], Some("non whoami")),
        (&["ask", "TST-1", "Which?"], Some("non ask list")),
        (&["create", "A", "title"], Some("non search")),
        // It only looks.
        (&["view", "TST-1"], None),
    ];
    // Each has a server of its own that goes away in the middle of the call.
    for (words, _) in cases {
        let dir = data_folder();
        let file = dir.path().join("data").join(SERVER_FILE);
        let _fake = Fake::on(&dir.path().join("data"), move |_| {
            let _ = fs::remove_file(&file);
            Answer::HangUp
        });
        let command = typed(&dir, words);
        commands.push((dir, std::thread::spawn(move || run(command, None))));
    }
    for ((words, look), (_dir, said)) in cases.iter().zip(commands) {
        let said = said.join().unwrap();
        let why = plain(1, &said);
        let Some(look) = look else {
            assert_eq!(why, NOT_RUNNING, "{words:?}");
            continue;
        };
        // The known message as it always is, and one line more.
        let more = why
            .strip_prefix(NOT_RUNNING)
            .unwrap_or_else(|| panic!("{why}"));
        assert!(
            more.contains("It isn't known whether that was done."),
            "{why}"
        );
        assert!(more.contains(look), "{words:?}: {why}");
        assert_eq!(more.lines().count(), 1, "{why}");
    }
}

#[test]
fn a_server_that_goes_away_between_claims_leaves_nothing_unsaid() {
    let claim = json!({
        "claim": 1, "kind": "work", "already_yours": false, "overlaps": [], "handoffs": [],
        "let_go": [],
    });
    let mut running = Vec::new();
    for json in [false, true] {
        let dir = data_folder();
        let home = dir.path().join("data");
        let (file, claim, mut calls) = (home.join(SERVER_FILE), claim.clone(), 0);
        let asked = Arc::new(Mutex::new(Vec::new()));
        let seen = Arc::clone(&asked);
        let _fake = Fake::on(&home, move |call: &Seen| {
            seen.lock()
                .unwrap()
                .push(call.json()["op"]["claim"].clone());
            calls += 1;
            if calls == 1 {
                return Answer::ok(claim.clone());
            }
            let _ = fs::remove_file(&file);
            Answer::HangUp
        });
        let words = ["claim", "TST-1", "TST-2", "TST-3", "TST-4"];
        let mut command = typed(&dir, if json { &["--json"] } else { &[] });
        command.args(words);
        running.push((dir, asked, std::thread::spawn(move || run(command, None))));
    }
    let said: Vec<_> = running
        .into_iter()
        .map(|(_dir, asked, said)| (asked, said.join().unwrap()))
        .collect();

    let (asked, text) = &said[0];
    let asked = asked.lock().unwrap();
    assert_eq!(asked[0]["with"], json!(["TST-2", "TST-3", "TST-4"]));
    assert_eq!(asked[1]["with"], json!(["TST-1", "TST-3", "TST-4"]));
    assert_eq!(asked.len(), 2);
    assert_eq!(text.code, Some(1), "{text:?}");
    assert!(text.out.starts_with("TST-1 is yours."), "{text:?}");
    let mut lines = text.err.lines();
    assert_eq!(lines.next(), Some(NOT_RUNNING.trim_end()));
    let unsure = lines.next().unwrap();
    assert!(unsure.ends_with(": non view TST-2"), "{text:?}");
    let rest = "You got TST-1. It isn't known whether you got TST-2. These weren't tried: TST-3, \
                TST-4.";
    assert_eq!(lines.next(), Some(rest));

    let json = &said[1].1;
    assert_eq!((json.code, json.err.as_str()), (Some(1), ""));
    let value: Value = serde_json::from_str(&json.out).unwrap();
    let results = value["ok"].as_array().unwrap();
    assert_eq!(results.len(), 4);
    assert_eq!(results[0]["ok"]["kind"], "work");
    for (number, words) in [
        (1, "isn't running"),
        (2, "wasn't tried"),
        (3, "wasn't tried"),
    ] {
        let message = results[number]["error"]["message"].as_str().unwrap();
        assert!(message.contains(words), "{value}");
    }
}

#[test]
fn no_later_error_hides_that_a_change_may_have_been_done() {
    const UNSURE: &str = "It was sent before that, though, and no answer came. It isn't known \
                          whether that was done. Look before you repeat it: non view TST-1\n";
    const STOPPING: &str =
        "Nonlinear is stopping, so nothing was saved. Try again once it runs again.";
    type Then = fn(&Path) -> Answer;
    let after: [(Then, &str); 3] = [
        (
            |home| {
                let _ = fs::hard_link(home.join("nonlinear.lock"), home.join("copy"));
                Answer::HangUp
            },
            "is in another folder too",
        ),
        (
            |home| {
                let _ = fs::remove_file(home.join("keys.json"));
                Answer::HangUp
            },
            "keys.json",
        ),
        (|_| Answer::Json(503, refusal(STOPPING)), STOPPING),
    ];
    for (then, words) in after {
        let lost_then = |words: &[&str]| {
            let dir = data_folder();
            let home = dir.path().join("data");
            let (at, mut lost) = (home.clone(), false);
            let _fake = Fake::on(&home, move |_| {
                let answer = then(&at);
                if std::mem::replace(&mut lost, true) {
                    answer
                } else {
                    Answer::HangUp
                }
            });
            says(&dir, words)
        };
        let said = lost_then(&["comment", "TST-1", "Hello"]);
        let why = plain(1, &said);
        assert!(why.contains(words) && why.ends_with(UNSURE), "{why}");
        // Whoever only looks has nothing to look after.
        let said = lost_then(&["view", "TST-1"]);
        assert!(!plain(1, &said).contains("isn't known"), "{said:?}");
        // Among several claims it is that one.
        let said = lost_then(&["claim", "TST-1", "TST-2"]);
        let last = said.err.lines().last().unwrap();
        assert!(
            last.starts_with("It isn't known whether you got TST-1."),
            "{said:?}"
        );
    }
}

#[test]
fn a_claim_that_may_have_worked_is_never_called_none() {
    // The first answer is lost, once with the server and once without it, and once
    // that of the last one.
    let start = |goes: bool, answers: usize, ids: &[&str]| {
        let dir = data_folder();
        let home = dir.path().join("data");
        let (file, mut calls) = (home.join(SERVER_FILE), 0);
        let _fake = Fake::on(&home, move |_| {
            calls += 1;
            if calls <= answers {
                let no = json!({ "stand_down": "claimed", "message": "No.", "detail": null,
                                 "notice": null });
                return Answer::Json(409, no);
            }
            if goes {
                let _ = fs::remove_file(&file);
            }
            Answer::HangUp
        });
        let command = typed(&dir, &[&["claim"], ids].concat());
        std::thread::spawn(move || {
            let said = run(command, None);
            drop(dir);
            said
        })
    };
    let said = [
        start(true, 0, &["TST-1", "TST-2"]),
        start(false, 0, &["TST-1", "TST-2"]),
        start(true, 1, &["TST-1", "TST-2"]),
    ];
    let said = said.map(|said| said.join().unwrap());
    let first = "It isn't known whether you got TST-1. These weren't tried: TST-2.";
    for said in &said[..2] {
        assert_eq!(said.err.lines().last(), Some(first), "{said:?}");
        assert_eq!((said.code, said.out.as_str()), (Some(1), ""));
    }
    let last = "It isn't known whether you got TST-2.";
    assert_eq!(said[2].err.lines().last(), Some(last), "{:?}", said[2]);
    assert_eq!(said[2].code, Some(2));
}

#[test]
fn nothing_is_asked_for_if_there_is_no_place_for_it() {
    let dir = data_folder();
    let fake = Fake::on(&dir.path().join("data"), |_| Answer::ok(json!(1)));
    fs::write(dir.path().join("there"), "mine").unwrap();
    let said = says(&dir, &["save", "1", "--to", "there"]);
    let why = plain(1, &said);
    assert!(
        why.starts_with("There is something at the path below"),
        "{why}"
    );
    assert!(fake.seen().is_empty());
    assert_eq!(fs::read(dir.path().join("there")).unwrap(), b"mine");
}

#[test]
fn nothing_is_sent_as_an_agent_if_git_doesnt_say_where_this_is() {
    const WHY: &str = "Git didn't say within 5 seconds which work tree this is, so nothing was \
                       sent. Try again in a moment.";
    let dir = data_folder();
    let slow = dir.path().join("slow");
    fs::create_dir(&slow).unwrap();
    fs::write(slow.join("git"), "#!/bin/sh\nexec sleep 60\n").unwrap();
    fs::set_permissions(slow.join("git"), fs::Permissions::from_mode(0o700)).unwrap();
    let fake = Fake::on(&dir.path().join("data"), |_| Answer::ok(json!([])));
    // All at once, because each has to wait for git.
    let start = |name: Option<&str>, words: &[&str]| {
        let mut command = typed(&dir, words);
        command.env("PATH", format!("{}:/usr/bin:/bin", slow.display()));
        match name {
            Some(name) => command.env("NONLINEAR_AGENT", name),
            None => command.env_remove("NONLINEAR_AGENT"),
        };
        std::thread::spawn(move || {
            let since = Instant::now();
            (run(command, None), since.elapsed())
        })
    };
    let agents = [
        start(Some("agent-a"), &["comment", "TST-1", "Hello"]),
        start(Some("agent-a"), &["claim", "TST-1", "TST-2"]),
        // Looking counts as a sign of life, so it has a place too.
        start(Some("agent-a"), &["list"]),
    ];
    let json = start(Some("agent-a"), &["--json", "whoami"]);
    for said in agents {
        let (said, took) = said.join().unwrap();
        assert_eq!(plain(1, &said), format!("{WHY}\n"));
        assert!(took >= Duration::from_secs(5), "{took:?}");
    }
    let (said, _) = json.join().unwrap();
    assert_eq!((said.code, said.err.as_str()), (Some(1), ""));
    let value: Value = serde_json::from_str(&said.out).unwrap();
    assert_eq!(value["error"]["message"], WHY);
    assert_eq!(value["error"]["stand_down"], Value::Null);
    assert!(fake.asked().is_empty(), "{:?}", fake.asked());

    // Whoever only reads is in no place that matters.
    let readers = [start(None, &["list"]), start(Some("agent-x"), &["list"])];
    for said in readers {
        let (said, _) = said.join().unwrap();
        assert_eq!(said.code, Some(0), "{said:?}");
        assert!(!said.err.contains("Git"), "{said:?}");
    }
    let asked = fake.asked();
    assert_eq!(asked.len(), 2);
    for call in asked {
        assert_eq!(call.header("authorization"), Some("Bearer key-to-read"));
    }
}

#[test]
fn nothing_is_sent_as_an_agent_if_git_cant_be_started() {
    let dir = data_folder();
    let fake = Fake::on(&dir.path().join("data"), |_| Answer::ok(json!([])));
    let git = dir.path().join("git");
    fs::write(&git, "#!/bin/sh\nexit 128\n").unwrap();
    let with_mode = |mode: u32, words: &[&str]| {
        fs::set_permissions(&git, fs::Permissions::from_mode(mode)).unwrap();
        let mut command = typed(&dir, words);
        command.env("PATH", dir.path());
        run(command, None)
    };
    // It is there, and nobody may start it.
    let said = with_mode(0o600, &["comment", "TST-1", "Hello"]);
    let why = plain(1, &said);
    let expected = "Git can't be started, so `non` doesn't know which work tree this is, and \
                    nothing was sent. Try again in a moment. Details: ";
    assert!(why.starts_with(expected), "{why}");
    assert!(fake.asked().is_empty());
    // One that says that there is no repository is an answer, and so is no git.
    assert_eq!(with_mode(0o700, &["list"]).code, Some(0));
    fs::remove_file(&git).unwrap();
    let mut command = typed(&dir, &["list"]);
    command.env("PATH", dir.path());
    assert_eq!(run(command, None).code, Some(0));
    assert_eq!(fake.asked().len(), 2);
}

#[test]
fn an_answer_of_more_than_10_mb_is_shown_whole() {
    let dir = data_folder();
    let home = dir.path().join("data");
    let body = format!("{}the end", "x".repeat(11 * 1024 * 1024));
    let comment = json!([{
        "author": "agent-b", "kind": "comment", "body": body, "outside": false, "at": 0,
        "attachment": null,
    }]);
    let _fake = Fake::on(&home, move |_| Answer::ok(comment.clone()));
    let said = says(&dir, &["comments", "TST-1"]);
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""));
    assert!(said.out.len() > 11 * 1024 * 1024 && said.out.ends_with("the end\n"));
}

#[test]
fn a_newer_server_is_no_mystery() {
    let dir = data_folder();
    let home = dir.path().join("data");
    let _fake = Fake::on(&home, |_| Answer::ok(json!({ "something": "new" })));
    let said = says(&dir, &["view", "TST-1"]);
    let why = plain(1, &said);
    assert!(
        why.starts_with("Nonlinear is newer than this `non`"),
        "{why}"
    );
    // A change was made all the same, so it is no failure.
    let said = says(&dir, &["claim", "TST-1"]);
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{said:?}");
    assert!(said.out.starts_with("That worked."), "{said:?}");
}

#[test]
fn what_was_read_is_told_only_once_it_was_printed() {
    let dir = data_folder();
    let home = dir.path().join("data");
    let notice = json!({ "line": "Answered: TST-1.", "asks": [{ "ask": 1, "changed_at": 2 }] });
    let told = |fake: &Fake| {
        let calls = fake.asked();
        calls
            .iter()
            .filter(|c| c.json()["op"]["told"].is_object())
            .count()
    };
    let answer = |refuses: bool| {
        let notice = notice.clone();
        move |call: &Seen| {
            if call.json()["op"]["told"].is_object() {
                // Whatever comes of it, nobody hears of it.
                return Answer::Json(500, refusal("No."));
            }
            if refuses {
                let mut body = refusal("Not this.");
                body["notice"] = notice.clone();
                return Answer::Json(400, body);
            }
            Answer::Json(200, json!({ "ok": [], "notice": notice }))
        }
    };
    for json in [false, true] {
        let options: &[&str] = if json { &["--json"] } else { &[] };
        let fake = Fake::on(&home, answer(false));
        let said = says(&dir, &[options, &["list"]].concat());
        assert_eq!((said.code, said.err.as_str()), (Some(0), ""));
        assert!(said.out.contains("Answered: TST-1."));
        assert_eq!(told(&fake), 1);

        // Nobody read it, so it has to come again.
        let fake = Fake::on(&home, answer(false));
        let mut child = typed(&dir, &[options, &["list"]].concat()).spawn().unwrap();
        drop(child.stdout.take());
        let mut said = String::new();
        let mut errors = child.stderr.take().unwrap();
        errors.read_to_string(&mut said).unwrap();
        assert_eq!((child.wait().unwrap().code(), said.as_str()), (Some(0), ""));
        assert_eq!(told(&fake), 0);

        let fake = Fake::on(&home, answer(true));
        let said = says(&dir, &[options, &["list"]].concat());
        assert_eq!(said.code, Some(1));
        assert_eq!(told(&fake), 1);
        if !json {
            assert_eq!(said.err, "Not this.\n\nAnswered: TST-1.\n");
        }
    }
}

#[test]
fn what_a_program_says_about_itself_goes_along() {
    let dir = data_folder();
    let home = dir.path().join("data");
    let fake = Fake::on(&home, |_| Answer::ok(json!([])));
    says(&dir, &["list"]);
    let mut command = typed(&dir, &["list"]);
    command
        .env("NONLINEAR_PROGRAM", "some-program")
        .env("NONLINEAR_SESSION", "run-7");
    run(command, None);
    let places: Vec<Value> = fake
        .asked()
        .iter()
        .map(|call| call.json()["place"].clone())
        .collect();
    let folder = dir.path().canonicalize().unwrap();
    assert_eq!(places[0]["folder"], folder.to_str().unwrap());
    assert_eq!(places[0]["program"], "non");
    // Nothing is made up.
    assert_eq!(places[0]["session"], Value::Null);
    assert_eq!(places[1]["program"], "some-program");
    assert_eq!(places[1]["session"], "run-7");
}
