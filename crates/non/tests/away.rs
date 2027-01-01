//! A server that isn't there, isn't the right one, or goes away.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::io::Read;
use std::net::TcpListener;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use common::fake::{Answer, Fake, Seen};
use common::{NOT_RUNNING, Said, Server, Team, non, run, when_no_backup_runs};
use jiff::Timestamp;
use jiff::tz::TimeZone;
use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{Home, Store, SystemClock, go_back};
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
    assert!(why.contains("Copy the folder again"), "{why}");
    let said = says(&copy, &["list"]);
    assert_eq!(plain(1, &said), NOT_RUNNING);
    // Neither key nor question got to the server of the first.
    assert_eq!(fake.seen().len(), before);
}

#[test]
fn a_server_is_asked_for_every_quarter_of_a_second_for_five_seconds() {
    let (pause, wait) = (Duration::from_millis(250), Duration::from_secs(5));
    // The five seconds begin a moment before the first request is here, and on a busy computer
    // that can be a long one. Then too few are seen to say anything, and it is tried again. One
    // that gives up too early does so each time.
    let mut too_few = Vec::new();
    while too_few.len() < 5 {
        match asks_until_the_time_is_up(pause, wait) {
            Ok(()) => return,
            Err(seen) => too_few.push(seen),
        }
    }
    panic!("it gave up too early: {too_few:?}");
}

/// Has `non` ask a server that breaks off each time, and holds what is so however busy the
/// computer is. If too little was seen for that, it gives back how many tries there were, and how
/// long it was from the first to the last.
fn asks_until_the_time_is_up(pause: Duration, wait: Duration) -> Result<(), (usize, Duration)> {
    let dir = data_folder();
    let times = Arc::new(Mutex::new(Vec::new()));
    let asked = Arc::clone(&times);
    let (first, has_begun) = mpsc::channel();
    let fake = Fake::without_proof(&dir.path().join("data"), move |_| {
        asked.lock().unwrap().push(Instant::now());
        let _ = first.send(());
        Answer::HangUp
    });
    // How long such a pause takes on this Mac just now, and so how many go into the same time.
    let pauses = thread::spawn(move || {
        let mut took = Vec::new();
        if has_begun.recv().is_ok() {
            let begun = Instant::now();
            while begun.elapsed() < wait {
                let since = Instant::now();
                thread::sleep(pause);
                took.push(since.elapsed());
            }
        }
        took
    });
    let command = typed(&dir, &["list"]);
    let begun = Instant::now();
    let said = run(command, None);
    let took = begun.elapsed();
    assert_eq!(plain(1, &said), NOT_RUNNING);
    assert!(took >= wait, "{took:?}");
    let times = times.lock().unwrap();
    let tries = times.len();
    let since = |nth: usize| times[nth] - times[0];
    let span = times.last().map_or(Duration::ZERO, |_| since(tries - 1));
    if tries < 3 || span < wait.saturating_sub(pause) {
        return Err((tries, span));
    }
    // At least half as many as there are pauses: 10 on a Mac that has nothing else to do.
    let pauses = pauses.join().unwrap();
    let least = pauses.len() / 2;
    assert!((least..=21).contains(&tries), "{tries} of {least}");
    // The second try comes a pause after the first one ended. Five seconds later there may only be
    // one more. So this doesn't count how long it takes to start the program.
    let (second, last_but_one) = (since(1), since(tries - 2));
    assert!(second >= pause, "{second:?}");
    assert!(
        last_but_one + pause <= second + wait,
        "{last_but_one:?} and {second:?}"
    );
    // Most of the pauses are as long as they should be.
    let middle = |mut all: Vec<Duration>| {
        all.sort();
        all[all.len() / 2]
    };
    let between = times.windows(2).map(|two| two[1] - two[0]).collect();
    let (between, usual) = (middle(between), middle(pauses));
    assert!(
        between < usual * 2,
        "{between:?}, where a pause takes {usual:?}"
    );
    assert!(fake.asked().is_empty());
    Ok(())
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
    let message = "Nothing was done, because an earlier change couldn't be saved in keys.json here:\n\
                   > /some/folder";
    let fake = Fake::on(&home, move |_| Answer::Json(400, refusal(message)));
    let said = says(&dir, &["comment", "TST-1", "Hello"]);
    assert_eq!(plain(1, &said), format!("{message}\n"));
    assert_eq!(fake.asked().len(), 1);
}

#[test]
fn a_server_that_is_stopping_does_nothing_more_and_says_so() {
    let server = Arc::new(Server::start());
    let team = Team::on(Arc::clone(&server));
    let a = team.agent("agent-a");
    let id = team.issue("One");
    team.issue("Two");
    let b = team.agent("agent-b");
    a.does(&["sign-on"]);
    server.store.stop_saving().unwrap();
    const WHY: &str = "Nonlinear is shutting down. Check what was saved when it restarts.";
    // Nobody has to stand down. The server can't check a previous try while it stops.
    assert_eq!(a.fails(1, &["comment", &id, "Hello"]), format!("{WHY}\n"));
    let (code, value) = a.json(&["claim", &id]);
    assert_eq!(code, 1);
    assert_eq!(value["error"]["stand_down"], Value::Null);
    assert_eq!(value["error"]["message"], WHY);
    let said = a.non(&["claim", &id, "TST-2"]);
    assert_eq!((said.code, said.out.as_str()), (Some(1), ""));
    assert_eq!(said.err, format!("{WHY}\n{WHY}\n"));
    let started = b.non(&["run", "--", "/bin/echo", "started"]);
    assert_eq!(started.out, "started\n", "{started:?}");
    assert!(
        started.err.starts_with(WHY) && started.err.lines().count() == 1,
        "{started:?}"
    );
    // Looking still works.
    let issue = a.ok(&["view", &id]);
    assert_eq!(
        (&issue["claim"], &issue["comments"]),
        (&Value::Null, &json!([]))
    );
}

#[test]
fn going_back_keeps_unread_answers_and_a_lost_reply_in_the_folder_from_before() {
    let server = Arc::new(Server::start());
    let (home, id, ask, comment, view, snapshot) = {
        let team = Team::on(Arc::clone(&server));
        let a = team.agent("agent-a");
        let id = team.issue("Choose");
        let ask = a.ok(&["ask", &id, "Which?"]);
        let answer = |words| team.owner(json!({"owner":{"answer":{"ask":ask,"answer":words}}}));
        answer("In the backup");
        let snapshot = when_no_backup_runs(|| server.store.back_up());
        answer("After the backup");
        let comment = a.command(&["comment", "--outside", &id, "From the report"]);
        let view = a.command(&["view", &id]);
        (
            server.home.clone(),
            team.real(&id),
            ask.as_i64().unwrap(),
            comment,
            view,
            snapshot,
        )
    };
    // The comment arrived and its reply (with the notice) didn't. By the
    // time the connection breaks the server has gone back.
    let real = server.file();
    let mut before = Arc::into_inner(server);
    let (send, receive) = std::sync::mpsc::channel();
    let lost = Fake::on(&home, move |seen| {
        let server = before.take().unwrap();
        common::fake::write_server_file(&server.home, &real);
        let reply = common::fake::handed_on(real.port, seen);
        assert!(matches!(reply, Answer::Json(200, ref body) if body["notice"].is_object()));
        let ready = when_no_backup_runs(|| server.store.get_ready_to_go_back(&snapshot.dir));
        let dir = server.stop();
        let data = dir.path().canonicalize().unwrap().join("data");
        let went = go_back(ready, Home::open(&data).unwrap()).unwrap();
        send.send((Server::on(dir), went.kept_as)).unwrap();
        Answer::HangUp
    });
    let said = run(comment, None);
    assert_eq!(lost.asked().len(), 1, "{said:?}");
    let (_server, kept) = receive
        .recv_timeout(Duration::from_secs(10))
        .unwrap_or_else(|e| panic!("{e}: {said:?}"));
    let old = Store::open(
        Home::open(&kept).unwrap().only_what_is_there(),
        Arc::new(SystemClock),
    )
    .unwrap();
    let issue = old.view_issue(&id).unwrap();
    assert_eq!(issue.comments[0].body, "From the report");
    assert!(issue.comments[0].outside);
    let waiting: String = old
        .read(|conn| {
            Ok(conn.query_row(
                "SELECT answer FROM asks WHERE id = ?1 AND told_at IS NULL",
                [ask],
                |row| row.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(waiting, "After the backup");
    let now = run(view, None);
    assert!(
        !now.out.contains("After the backup") && !now.out.contains("From the report"),
        "{now:?}"
    );
    assert!(
        now.out.contains("In the backup") && now.out.contains("Answered:"),
        "{now:?}"
    );
    assert_eq!(said.code, Some(1), "{said:?}");
    assert!(
        said.err.contains("a backup was restored") && said.err.contains("non view"),
        "{said:?}"
    );
}

/// Nonlinear went back to a backup. An agent whose claim is from after the backup hears at
/// its next word on the issue what became of it. An agent that was added after the backup
/// isn't in the crew any more, and hears that, and not that its name may be spelled wrong.
#[test]
fn after_nonlinear_went_back_to_a_backup_each_agent_hears_what_became_of_it() {
    const SPELLING: &str = "Check how it is spelled, or ask the owner to add it to the crew.";
    let server = Server::start();
    let says = |server: &Server, name: &str, words: &[&str]| {
        let mut command = non(&server.home, &server.folder(name));
        command.env("NONLINEAR_AGENT", name).args(words);
        let said = run(command, None);
        (said.code, format!("{}{}", said.out, said.err))
    };
    let add = |name: &str| {
        server.owner(json!({ "owner": { "add_crew": { "name": name, "family": "one" } } }));
    };
    server.store.add_team(&owner_ctx(), "BAK", "Back").unwrap();
    let issue = json!({ "title": "One", "team": "BAK" });
    let id = server.owner(json!({ "create": { "issue": issue, "anyway": true } }));
    assert_eq!(id, "BAK-1");
    server
        .store
        .set_status(&owner_ctx(), "BAK-1", "todo")
        .unwrap();
    add("agent-a");
    assert_eq!(says(&server, "agent-a", &["sign-on"]).0, Some(0));
    let snapshot = when_no_backup_runs(|| server.store.back_up());
    // After the backup: a claim, and a new agent.
    assert_eq!(says(&server, "agent-a", &["claim", "BAK-1"]).0, Some(0));
    add("agent-b");
    assert_eq!(says(&server, "agent-b", &["sign-on"]).0, Some(0));

    // What the app does: get ready, stop, change the folders, start again.
    let ready = when_no_backup_runs(|| server.store.get_ready_to_go_back(&snapshot.dir));
    let dir = server.stop();
    let data = dir.path().canonicalize().unwrap().join("data");
    go_back(ready, Home::open(&data).unwrap()).unwrap();
    let server = Server::on(dir);

    let (code, said) = says(&server, "agent-a", &["comment", "BAK-1", "I go on"]);
    assert_eq!(code, Some(0), "{said}");
    assert!(
        said.contains(
            "Your claim on BAK-1 ended less than a minute ago: Nonlinear restored a backup. \
             The issue is unclaimed. If you're still working on it, claim it again."
        ),
        "{said}"
    );
    // Midnight can be between the two, or the end of the year. Then it isn't from today any more.
    let backup_from = |now: i64| {
        let here = |at| {
            let at = Timestamp::from_millisecond(at).unwrap();
            at.to_zoned_datetime(TimeZone::system())
        };
        let (at, now) = (here(snapshot.at), here(now));
        let form = match (at.date() == now.date(), at.year() == now.year()) {
            (true, _) => "today at %H:%M",
            (_, true) => "%-d %B at %H:%M",
            _ => "%-d %B %Y at %H:%M",
        };
        let from = at.strftime(form);
        format!("Nonlinear restored a backup from {from}. That backup's crew")
    };
    for words in [&["mine"][..], &["comment", "BAK-1", "And me"], &["sign-on"]] {
        let before = Timestamp::now().as_millisecond();
        let (code, said) = says(&server, "agent-b", words);
        assert_eq!(code, Some(1), "{said}");
        assert!(
            said.contains("Nobody in the crew has this name, which NONLINEAR_AGENT gives:"),
            "{said}"
        );
        let after = Timestamp::now().as_millisecond();
        let mut from = [before, after].map(backup_from).into_iter();
        assert!(from.any(|from| said.contains(&from)), "{said}");
        assert!(
            said.ends_with(
                "That backup's crew doesn't have you, so you aren't in the crew now. Ask the \
                 owner to add you again.\n"
            ),
            "{said}"
        );
        assert!(!said.contains(SPELLING), "{said}");
    }
    // A program that is to be started for them isn't, and they hear the same.
    let mark = server.folder("agent-b").join("started");
    let start = ["run", "--", "/usr/bin/touch", mark.to_str().unwrap()];
    let (code, said) = says(&server, "agent-b", &start);
    assert_eq!(code, Some(1), "{said}");
    assert!(
        said.ends_with(
            "That backup's crew doesn't have you, so you aren't in the crew now. Ask the owner \
             to add you again.\nNothing was started.\n"
        ),
        "{said}"
    );
    assert!(!said.contains(SPELLING) && !mark.exists(), "{said}");
    let (_, said) = says(&server, "agent-z", &start);
    assert!(
        said.ends_with(&format!("{SPELLING}\nNothing was started.\n")),
        "{said}"
    );
    // Somebody who never was in the crew hears what such a one always heard.
    let (code, said) = says(&server, "agent-z", &["mine"]);
    assert_eq!(code, Some(1));
    assert!(said.ends_with(&format!("{SPELLING}\n")), "{said}");
    // And the one who is added again is in the crew like anybody.
    server.owner(json!({ "owner": { "add_crew": { "name": "agent-b", "family": "one" } } }));
    assert_eq!(says(&server, "agent-b", &["mine"]).0, Some(0));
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
        assert!(more.contains("The outcome is unknown."), "{why}");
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
    assert!(unsure.ends_with("using non view TST-2"), "{text:?}");
    let rest = "You claimed TST-1. Claim status unknown for TST-2. Not attempted: TST-3, \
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
        (2, "wasn't attempted"),
        (3, "wasn't attempted"),
    ] {
        let message = results[number]["error"]["message"].as_str().unwrap();
        assert!(message.contains(words), "{value}");
    }
}

#[test]
fn no_later_error_hides_that_a_change_may_have_been_done() {
    const UNSURE: &str = "It was sent before that, though, and no answer came. The outcome is \
                          unknown. Before retrying, check the result using non view TST-1\n";
    const STOPPING: &str = "Nonlinear is shutting down. Check what was saved when it restarts.";
    type Then = fn(&Path) -> Answer;
    let after: [(Then, &str); 3] = [
        (
            |home| {
                let _ = fs::hard_link(home.join("nonlinear.lock"), home.join("copy"));
                Answer::HangUp
            },
            "is shared by multiple folders",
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
        assert!(!plain(1, &said).contains("outcome is unknown"), "{said:?}");
        // Among several claims it is that one.
        let said = lost_then(&["claim", "TST-1", "TST-2"]);
        let last = said.err.lines().last().unwrap();
        assert!(
            last.starts_with("Claim status unknown for TST-1."),
            "{said:?}"
        );
    }
}

#[test]
fn a_forgotten_answer_still_says_that_the_request_was_done() {
    let dir = data_folder();
    let mut lost = false;
    let _fake = Fake::on(&dir.path().join("data"), move |_| {
        if !std::mem::replace(&mut lost, true) {
            return Answer::HangUp;
        }
        let mut body = refusal("That was done last week. The answer is no longer kept.");
        body["detail"] = json!({"done": true});
        Answer::Json(400, body)
    });
    let said = says(&dir, &["done", "TST-1", "It works"]);
    assert_eq!(
        plain(1, &said),
        "That was done last week. The answer is no longer kept.\n"
    );
}

#[test]
fn retiring_an_agent_after_done_doesnt_say_its_report_was_lost() {
    let dir = data_folder();
    let b = nonlinear_core::testing::Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let mut first = None;
    let fake = Fake::on(&dir.path().join("data"), move |seen| {
        let call: nonlinear_wire::Call = serde_json::from_value(seen.json()).unwrap();
        if first.is_none() {
            let mut ctx = a.ctx();
            ctx.request_id = Some(call.request_id);
            b.store.done(&ctx, &id, "It works").unwrap();
            first = ctx.request_id;
            return Answer::HangUp;
        }
        assert_eq!(first, Some(call.request_id));
        // The key was checked before the retry waited its turn.
        b.store
            .trash(
                &nonlinear_core::testing::owner_ctx(),
                nonlinear_core::TrashKind::Crew,
                &a.id.to_string(),
            )
            .unwrap();
        assert!(
            b.store
                .request_changed_nothing(a.id, call.request_id)
                .is_err()
        );
        let mut body = refusal(&nonlinear_wire::retired("agent-a"));
        body["stand_down"] = json!("retired");
        Answer::Json(409, body)
    });
    let said = says(&dir, &["done", "TST-1", "It works"]);
    let why = plain(2, &said);
    assert_eq!(fake.asked().len(), 2);
    assert!(why.contains("STAND DOWN"), "{why}");
    assert!(!why.contains("wasn't saved"), "{why}");
    assert!(
        why.contains("isn't known") && !why.contains("non view"),
        "{why}"
    );
}

#[test]
fn a_retry_under_another_agents_key_cant_settle_the_first_try() {
    let dir = data_folder();
    let keys = dir.path().join("data/keys.json");
    let b = nonlinear_core::testing::Bench::new();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let fake = Fake::on(&dir.path().join("data"), move |seen| {
        let call: nonlinear_wire::Call = serde_json::from_value(seen.json()).unwrap();
        if seen.header("authorization") == Some("Bearer key-of-a") {
            let mut ctx = a.ctx();
            ctx.request_id = Some(call.request_id);
            b.store.done(&ctx, &id, "It works").unwrap();
            b.store
                .rename_crew(&nonlinear_core::testing::owner_ctx(), a.id, "agent-b")
                .unwrap();
            let other = b.agent("agent-a", "two");
            fs::write(&keys, json!({"AGENT-A": other.key}).to_string()).unwrap();
            return Answer::HangUp;
        }
        let key = seen
            .header("authorization")
            .unwrap()
            .strip_prefix("Bearer ")
            .unwrap();
        let other = b.store.crew_for_key(key).unwrap().unwrap();
        assert!(
            !b.store
                .request_changed_nothing(a.id, call.request_id)
                .unwrap()
        );
        assert!(
            b.store
                .request_changed_nothing(other, call.request_id)
                .unwrap()
        );
        let mut body = refusal("That request id was already used for a different request.");
        body["nothing_done"] = json!(true);
        Answer::Json(400, body)
    });
    let said = says(&dir, &["done", "TST-1", "It works"]);
    let why = plain(1, &said);
    assert_eq!(fake.asked().len(), 2);
    assert!(
        why.contains("outcome is unknown") && !why.contains("wasn't saved"),
        "{why}"
    );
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
    let first = "Claim status unknown for TST-1. Not attempted: TST-2.";
    for said in &said[..2] {
        assert_eq!(said.err.lines().last(), Some(first), "{said:?}");
        assert_eq!((said.code, said.out.as_str()), (Some(1), ""));
    }
    let last = "Claim status unknown for TST-2.";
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
    assert!(why.starts_with("That path already exists"), "{why}");
    assert!(fake.seen().is_empty());
    assert_eq!(fs::read(dir.path().join("there")).unwrap(), b"mine");
}

/// A browser opens the file without the locks of our own frame, so the server looks once more at what
/// goes into it.
#[test]
fn a_screen_goes_into_a_file_only_if_the_server_lets_it() {
    let dir = data_folder();
    let _fake = Fake::on(&dir.path().join("data"), |seen| {
        if seen.json()["op"]["canvas_html"]["to_save"] == true {
            return Answer::Json(400, refusal("No file of this one."));
        }
        Answer::ok(
            json!({ "thing": 1, "name": "One", "change": 1, "version": 1,
            "html": "<p>x</p>", "parts": [], "versions": [] }),
        )
    });
    let html = ["canvas", "html", "1", "One"];
    assert_eq!(says(&dir, &html).code, Some(0));
    for part in [&[][..], &["--part", "0"]] {
        let said = says(&dir, &[&html, part, &["--to", "one.html"]].concat());
        assert!(!dir.path().join("one.html").exists(), "{said:?}");
        assert!(plain(1, &said).contains("No file of this one."));
    }
}

#[test]
fn an_answer_of_more_than_10_mb_is_shown_whole() {
    let dir = data_folder();
    let home = dir.path().join("data");
    let body = format!("{}the end", "x".repeat(11 * 1024 * 1024));
    let comment = json!([{
        "id": 1, "author": "agent-b", "author_is_person": false, "kind": "comment", "body": body,
        "outside": false, "at": 0, "attachment": null,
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
        let (reads, writes) = std::io::pipe().unwrap();
        drop(reads);
        let mut command = typed(&dir, &[options, &["list"]].concat());
        let mut child = command.stdout(writes).spawn().unwrap();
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
