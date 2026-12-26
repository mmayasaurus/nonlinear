//! The real program, when somebody changes the files of its database while it runs.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::testing::{Bench, stands_alone};
use nonlinear_core::{Home, Store, SystemClock};
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

const LONG: Duration = Duration::from_secs(60);
const LOG: &str = "nonlinear.db-wal";
/// What SQLite keeps beside the database for everybody who has it open.
const INDEX: &str = "nonlinear.db-shm";
/// What the server's log says if something else used the database at the end.
const CLOSE_IT: &str = "If that was another program, close it before Nonlinear is started again";

/// The program on a data folder in `top`, with nothing in its environment that
/// could lead it to anybody's real data.
struct Running {
    child: Child,
    said: BufReader<std::process::ChildStderr>,
    port: u16,
    key: String,
}

impl Running {
    /// Only just begun, so it may still be refused.
    fn begin(top: &Path) -> Running {
        Running::begin_on(top, 0)
    }

    fn begin_on(top: &Path, port: u16) -> Running {
        let mut child = Command::new(env!("CARGO_BIN_EXE_nonlinear-server"))
            .env_clear()
            .env("HOME", top)
            .env("NONLINEAR_HOME", top.join("data"))
            .env("NONLINEAR_PORT", port.to_string())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        Running {
            said: BufReader::new(child.stderr.take().unwrap()),
            child,
            port: 0,
            key: String::new(),
        }
    }

    fn start(top: &Path) -> Running {
        Running::begin(top).comes_up(top)
    }

    /// Waits until it takes calls.
    fn comes_up(mut self, top: &Path) -> Running {
        let mut line = String::new();
        while !line.contains("is listening on 127.0.0.1:") {
            line.clear();
            let more = self.said.read_line(&mut line).unwrap() > 0;
            assert!(more, "it doesn't start");
        }
        // The first backup reads the database too, and takes long on a busy disk. As
        // long as it does, not all of the log may get into the database.
        let since = Instant::now();
        while !has_a_backup(&top.join("data/backups")) {
            assert!(since.elapsed() < LONG, "it makes no backup");
            thread::sleep(Duration::from_millis(5));
        }
        self.port = line.trim().rsplit(':').next().unwrap().parse().unwrap();
        self.key = fs::read_to_string(top.join("data/owner.key")).unwrap();
        self
    }

    /// Waits until a first start has nothing more to save by itself. Its first backup
    /// saves something once it is in its place, and is written down after that.
    fn is_quiet(&mut self) {
        let mut line = String::new();
        while !line.contains("backup made") {
            line.clear();
            assert!(self.said.read_line(&mut line).unwrap() > 0, "it ended");
        }
    }

    /// Adds a team as the owner, and gives back the status and the answer.
    fn add_team(&self, prefix: &str) -> (u16, Value) {
        self.ask(json!({ "owner": { "add_team": { "prefix": prefix, "name": prefix } } }))
    }

    /// Adds a team with one issue, and gives back its ID.
    fn add_issue(&self) -> String {
        assert_eq!(self.add_team("TST").0, 200);
        let (status, made) = self.ask(json!({ "create": { "issue": { "title": "one" } } }));
        assert_eq!(status, 200, "{made}");
        made["ok"].as_str().unwrap().into()
    }

    /// Says something on an issue that is as long as this.
    fn say(&self, id: &str, what: &str, length: usize) {
        let body = format!("{what} {}", "x".repeat(length));
        let (status, answer) = self.ask(json!({ "comment": { "id": id, "body": body } }));
        assert_eq!(status, 200, "{answer}");
    }

    /// What was said on an issue.
    fn said_on(&self, id: &str) -> Vec<String> {
        let (status, answer) = self.ask(json!({ "comments": { "id": id } }));
        assert_eq!(status, 200, "{answer}");
        let comments = answer["ok"].as_array().unwrap().iter();
        comments
            .map(|one| in_short(one["body"].as_str().unwrap()))
            .collect()
    }

    /// Asks for something as the owner, and gives back the status and the answer.
    fn ask(&self, op: Value) -> (u16, Value) {
        let body = json!({
            "request_id": Uuid::new_v4(),
            "place": { "program": "test", "folder": "/" },
            "op": op,
        })
        .to_string();
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        stream.set_read_timeout(Some(LONG)).unwrap();
        write!(
            stream,
            "POST /v1/call HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\
             Authorization: Bearer {}\r\nContent-Length: {}\r\n\r\n{body}",
            self.port,
            self.key,
            body.len()
        )
        .unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        let (head, body) = answer.split_once("\r\n\r\n").unwrap();
        let status = head.split(' ').nth(1).unwrap().parse().unwrap();
        (status, serde_json::from_str(body).unwrap())
    }

    /// Asks it to stop, as the system does.
    fn ask_to_stop(&self) {
        let pid = self.child.id().to_string();
        let mut signal = Command::new("/bin/kill");
        assert!(signal.args(["-TERM", &pid]).status().unwrap().success());
    }

    /// Waits until it has stopped. Its exit code and its last words.
    fn ends(mut self) -> (Option<i32>, String) {
        let since = Instant::now();
        let code = loop {
            if let Some(status) = self.child.try_wait().unwrap() {
                break status.code();
            }
            assert!(since.elapsed() < LONG, "it doesn't stop");
            thread::sleep(Duration::from_millis(5));
        };
        let mut said = String::new();
        self.said.read_to_string(&mut said).unwrap();
        (code, said)
    }
}

/// A comment without what only makes it long.
fn in_short(body: &str) -> String {
    body.trim_end_matches('x').trim_end().into()
}

fn has_a_backup(backups: &Path) -> bool {
    let all = fs::read_dir(backups).into_iter().flatten().flatten();
    // Until it is finished, its name ends with more than the time.
    all.map(|one| one.file_name())
        .any(|name| name.to_string_lossy().ends_with('Z'))
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Otherwise it would go on and say yes, and SQLite would save into the file that
/// was there. At the next start all of that would be gone.
#[test]
fn it_stops_before_it_saves_into_a_database_that_isnt_there_any_more() {
    for what in ["another file", "no file", "a second name"] {
        let top = TempDir::new().unwrap();
        let top = top.path();
        let server = Running::start(top);
        assert_eq!(server.add_team("TST").0, 200);
        let (db, aside) = (top.join("data/nonlinear.db"), top.join("aside"));
        match what {
            "another file" => {
                fs::copy(&db, top.join("copy")).unwrap();
                fs::rename(&db, &aside).unwrap();
                fs::rename(top.join("copy"), &db).unwrap();
            }
            "no file" => fs::rename(&db, &aside).unwrap(),
            _ => fs::hard_link(&db, &aside).unwrap(),
        }

        let (status, refused) = server.add_team("NEW");
        assert_eq!(status, 503, "{what}: {refused}");
        let (code, said) = server.ends();
        assert_eq!(code, Some(1), "{what}: {said}");
        assert!(!top.join("data/server.json").exists(), "{what}");
        // Whoever asked and whoever started it are told the same.
        for words in [refused["message"].as_str().unwrap(), &said] {
            assert!(words.contains("the database in it"), "{what}: {words}");
            assert!(words.contains("Put back what was there"), "{words}");
            assert!(words.contains("has to stop Nonlinear first"), "{words}");
            assert!(!words.contains("nonlinear.db-wal"), "{words}");
        }
        assert_eq!(said.matches("Put back what was there").count(), 1, "{said}");

        // With the file back in its place, under one name, everything is there
        // that was answered with yes, and nothing that was refused.
        if what == "a second name" {
            fs::write(top.join("other"), "").unwrap();
            fs::rename(top.join("other"), &aside).unwrap();
        } else {
            fs::rename(&aside, &db).unwrap();
        }
        let server = Running::start(top);
        assert_eq!(server.add_team("TST").0, 400, "{what}");
        let (status, added) = server.add_team("NEW");
        assert_eq!((status, &added["ok"]), (200, &json!(2)), "{what}");
    }
}

/// Nobody has asked for anything since, so the last step is the first to see it. The
/// next start would go on with whatever stands there now.
#[test]
fn what_was_swapped_is_told_at_the_end_too_if_it_was_asked_to_stop() {
    for what in ["another database", "no database", "another folder"] {
        let top = TempDir::new().unwrap();
        let top = top.path();
        let server = Running::start(top);
        assert_eq!(server.add_team("TST").0, 200);
        let (data, aside) = (top.join("data"), top.join("aside"));
        let db = data.join("nonlinear.db");
        match what {
            "another database" => {
                fs::copy(&db, top.join("copy")).unwrap();
                fs::rename(&db, &aside).unwrap();
                fs::rename(top.join("copy"), &db).unwrap();
            }
            "no database" => fs::rename(&db, &aside).unwrap(),
            _ => {
                fs::rename(&data, &aside).unwrap();
                fs::create_dir(&data).unwrap();
            }
        }

        server.ask_to_stop();
        let (code, said) = server.ends();
        assert_eq!(code, Some(0), "{what}: {said}");
        for part in [
            "the database in it, was moved or replaced while Nonlinear was running",
            "Put back what was there",
            "set NONLINEAR_HOME to where the folder is now",
            "has to stop Nonlinear first",
        ] {
            assert_eq!(said.matches(part).count(), 1, "{what}, {part}: {said}");
        }
        assert!(!said.contains(top.to_str().unwrap()), "{what}: {said}");

        // As it says.
        if what == "another folder" {
            fs::rename(&data, top.join("other")).unwrap();
            fs::rename(&aside, &data).unwrap();
        } else {
            fs::rename(&aside, &db).unwrap();
        }
        let server = Running::start(top);
        assert_eq!(server.add_team("TST").0, 400, "{what}");
    }
}

/// What to do once only the log is gone.
fn is_about_the_log(words: &str) {
    for part in [
        "The file nonlinear.db-wal in the data folder, where the newest work is kept, was moved \
         or replaced while Nonlinear was running.",
        "Start Nonlinear again. Only if the server's log says that it couldn't save everything, \
         put the old file back first.",
        "has to stop Nonlinear first.",
    ] {
        assert!(words.contains(part), "{part}: {words}");
    }
    assert!(!words.contains("Put back what was there"), "{words}");
}

/// The newest work is only in the log at first. Whoever keeps only the database, or
/// lets a program clean up, would lose all that was answered with yes.
#[test]
fn what_was_saved_stays_when_the_log_is_taken_away_while_it_runs() {
    for call in [true, false] {
        let top = TempDir::new().unwrap();
        let top = top.path();
        let server = Running::start(top);
        for prefix in ["TST", "ONE", "TWO"] {
            assert_eq!(server.add_team(prefix).0, 200);
        }
        let (log, aside) = (top.join("data/nonlinear.db-wal"), top.join("aside"));
        fs::rename(&log, &aside).unwrap();

        if call {
            // It says no from then on, and stops by itself.
            let (status, refused) = server.add_team("NEW");
            assert_eq!(status, 503, "{refused}");
            let refused = refused["message"].as_str().unwrap();
            is_about_the_log(refused);
            assert!(refused.contains("nothing was done"), "{refused}");
            let saves = "the server saves everything into the database itself and stops";
            assert!(refused.contains(saves), "{refused}");
        } else {
            // Before it has noticed.
            server.ask_to_stop();
        }
        let (code, said) = server.ends();
        assert_eq!(code, Some(i32::from(call)), "{said}");
        // Another program that opens the database just then can leave a new one there,
        // but with nothing in it.
        assert_eq!(fs::metadata(&log).map_or(0, |new| new.len()), 0);
        // Whoever only sees the log hears of it too, once.
        let saved = "everything is saved in nonlinear.db itself";
        assert_eq!(said.matches(saved).count(), 1, "{said}");
        assert!(said.contains("Don't put the old one back"), "{said}");
        assert!(!said.contains("Put back what was there"), "{said}");
        assert!(!said.contains(CLOSE_IT), "nobody was there: {said}");
        assert!(!said.contains(top.to_str().unwrap()), "{said}");
        if call {
            is_about_the_log(&said);
        }

        let server = Running::start(top);
        for prefix in ["TST", "ONE", "TWO"] {
            let (status, answer) = server.add_team(prefix);
            assert_eq!(status, 400, "{prefix} is gone: {answer}");
        }
        let (status, added) = server.add_team("NEW");
        assert_eq!((status, &added["ok"]), (200, &json!(4)));
    }
}

/// Calls can still be at work when the server waits no longer for them. Whatever they
/// saved after it has put everything into the database would be in a log that is gone.
#[test]
fn nothing_is_saved_into_a_log_that_is_gone_after_the_last_step() {
    let top = TempDir::new().unwrap();
    let top = top.path();
    let data = top.join("data");
    let mut server = Running::start(top);
    server.is_quiet();
    let id = server.add_issue();
    let agent = json!({ "name": "agent-a", "family": "one" });
    assert_eq!(server.ask(json!({ "owner": { "add_crew": agent } })).0, 200);
    let keys = fs::read(data.join("keys.json")).unwrap();
    let keys: Value = serde_json::from_slice(&keys).unwrap();
    server.key = keys["AGENT-A"].as_str().unwrap().into();
    // More lines than a pipe holds, and nobody reads them. At its end the program waits
    // a second for that, which gives whatever is still at work the time to go on.
    let asks = format!(
        "GET /v1/blobs/{} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n\r\n",
        "0".repeat(64),
        server.port
    );
    let mut stream = TcpStream::connect(("127.0.0.1", server.port)).unwrap();
    let mut answers = BufReader::new(stream.try_clone().unwrap());
    thread::scope(|both| {
        both.spawn(|| stream.write_all(asks.repeat(4000).as_bytes()).unwrap());
        let mut answered = 0;
        while answered < 4000 {
            let mut line = Vec::new();
            assert!(answers.read_until(b'\n', &mut line).unwrap() > 0);
            // An answer can stand right behind the body of the one before it.
            answered += usize::from(line.windows(13).any(|part| part == b"HTTP/1.1 401 "));
        }
    });

    // Another program holds up whatever wants to save, until the last step has begun.
    let other = Connection::open(data.join("nonlinear.db")).unwrap();
    other.execute_batch("BEGIN IMMEDIATE").unwrap();
    let (log, aside) = (data.join(LOG), top.join("aside"));
    let calls = ["one", "two", "three", "four"];
    let answers = thread::scope(|all| {
        let (server, id) = (&server, &id);
        let ask = |text| {
            let call = json!({ "comment": { "id": id, "body": text } });
            all.spawn(move || server.ask(call))
        };
        let answers = calls.map(ask);
        thread::sleep(Duration::from_millis(300));
        server.ask_to_stop();
        let since = Instant::now();
        while data.join("server.json").exists() {
            assert!(since.elapsed() < LONG, "it doesn't stop");
            thread::sleep(Duration::from_millis(5));
        }
        // It waits 5 seconds for the calls. They found the log in its place.
        thread::sleep(Duration::from_millis(5300));
        fs::rename(&log, &aside).unwrap();
        other.execute_batch("ROLLBACK").unwrap();
        answers.map(|answer| answer.join())
    });
    let (code, _) = server.ends();
    assert_eq!(code, Some(0));
    let left = fs::metadata(&aside).unwrap().len();
    assert_eq!(left, 0, "bytes were saved after the last step");

    drop(other);
    if log.exists() {
        fs::rename(&log, top.join("other")).unwrap();
    }
    let there = Running::start(top).said_on(&id);
    for (text, answer) in calls.iter().zip(answers) {
        // Most of them hear nothing, because the program ends.
        if answer.is_ok_and(|(status, _)| status == 200) {
            assert!(there.contains(&text.to_string()), "{text} is gone");
        }
    }
}

/// An old log would otherwise be read as if it were the newest work, and undo what
/// was saved since, or damage the database.
#[test]
fn an_old_log_that_is_put_back_undoes_nothing() {
    for newer in [0, 1, 30] {
        let top = TempDir::new().unwrap();
        let top = top.path();
        let server = Running::start(top);
        let mut prefixes = vec!["TST".to_string(), "ONE".to_string()];
        for prefix in &prefixes {
            assert_eq!(server.add_team(prefix).0, 200);
        }
        let (log, aside) = (top.join("data/nonlinear.db-wal"), top.join("aside"));
        fs::rename(&log, &aside).unwrap();
        server.ask_to_stop();
        let (code, said) = server.ends();
        assert_eq!(code, Some(0), "{said}");

        if newer > 0 {
            let server = Running::start(top);
            for team in 0..newer {
                prefixes.push(format!("N{team}"));
                assert_eq!(server.add_team(&prefixes[team + 2]).0, 200);
            }
            server.ask_to_stop();
            let (code, said) = server.ends();
            assert_eq!(code, Some(0), "{said}");
        }
        if log.exists() {
            fs::rename(&log, top.join("newer")).unwrap();
        }
        fs::rename(&aside, &log).unwrap();

        let server = Running::start(top);
        for prefix in &prefixes {
            let (status, answer) = server.add_team(prefix);
            assert_eq!(status, 400, "{prefix} of {newer} is gone: {answer}");
        }
        server.ask_to_stop();
        let (code, said) = server.ends();
        assert_eq!(code, Some(0), "{said}");
        let database = Connection::open(top.join("data/nonlinear.db")).unwrap();
        let sound: String = database
            .query_row("PRAGMA integrity_check", [], |row| row.get(0))
            .unwrap();
        assert_eq!(sound, "ok", "{newer}");
    }
}

/// Another program can keep some of the log from going into the database. That is
/// no harm, but the log of the server says so, and leaves out where the folder is.
#[test]
fn a_log_that_somebody_still_reads_at_the_end_is_told_without_the_folder() {
    let top = TempDir::new().unwrap();
    let top = top.path();
    let server = Running::start(top);
    assert_eq!(server.add_team("TST").0, 200);
    let mut other = Connection::open(top.join("data/nonlinear.db")).unwrap();
    let reading = other.transaction().unwrap();
    reading
        .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
        .unwrap();
    assert_eq!(server.add_team("ONE").0, 200);

    server.ask_to_stop();
    let (code, said) = server.ends();
    assert_eq!(code, Some(0), "{said}");
    assert!(said.contains("Keep nonlinear.db-wal beside it"), "{said}");
    assert_eq!(said.matches(CLOSE_IT).count(), 1, "{said}");
    assert!(said.contains("(the data folder)"), "{said}");
    assert!(!said.contains(top.to_str().unwrap()), "{said}");
    assert!(!said.contains("everything is saved"), "{said}");
    drop(reading);
    drop(other);
    let server = Running::start(top);
    assert_eq!(server.add_team("ONE").0, 400);
}

/// Also when everything is saved, because it read the newest. With the log gone, a new
/// start beside it could lose what is saved then.
#[test]
fn whoever_still_reads_at_the_end_has_to_be_closed_first() {
    for taken_away in [false, true] {
        let top = TempDir::new().unwrap();
        let top = top.path();
        let mut server = Running::start(top);
        server.is_quiet();
        assert_eq!(server.add_team("TST").0, 200);
        let mut other = Connection::open(top.join("data/nonlinear.db")).unwrap();
        let reading = other.transaction().unwrap();
        reading
            .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
            .unwrap();
        if taken_away {
            fs::rename(top.join("data/nonlinear.db-wal"), top.join("aside")).unwrap();
        }

        server.ask_to_stop();
        let (code, said) = server.ends();
        assert_eq!(code, Some(0), "{said}");
        assert_eq!(said.matches(CLOSE_IT).count(), 1, "{said}");
        assert_eq!(said.contains("everything is saved"), taken_away, "{said}");
        assert!(!said.contains("couldn't save"), "{said}");
        assert!(!said.contains(top.to_str().unwrap()), "{said}");
        drop(reading);
        drop(other);
        let server = Running::start(top);
        assert_eq!(server.add_team("TST").0, 400, "{taken_away}");
    }
}

/// Then the old log has to come back, because some of the newest work is nowhere
/// else.
#[test]
fn a_log_that_is_gone_and_couldnt_be_saved_has_to_be_put_back() {
    let top = TempDir::new().unwrap();
    let top = top.path();
    let server = Running::start(top);
    assert_eq!(server.add_team("TST").0, 200);
    let mut other = Connection::open(top.join("data/nonlinear.db")).unwrap();
    let reading = other.transaction().unwrap();
    reading
        .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
        .unwrap();
    assert_eq!(server.add_team("ONE").0, 200);
    let (log, aside) = (top.join("data/nonlinear.db-wal"), top.join("aside"));
    fs::rename(&log, &aside).unwrap();

    server.ask_to_stop();
    let (code, said) = server.ends();
    assert_eq!(code, Some(0), "{said}");
    let advice = "If that was moved away, put nonlinear.db-wal back before the next start";
    assert!(said.contains(advice), "{said}");
    assert_eq!(said.matches(CLOSE_IT).count(), 1, "{said}");
    assert!(!said.contains("everything is saved"), "{said}");
    assert!(!said.contains(top.to_str().unwrap()), "{said}");
    drop(reading);
    drop(other);
    if log.exists() {
        fs::rename(&log, top.join("other")).unwrap();
    }
    fs::rename(&aside, &log).unwrap();
    let server = Running::start(top);
    for prefix in ["TST", "ONE"] {
        assert_eq!(server.add_team(prefix).0, 400, "{prefix} is gone");
    }
}

/// Copies a folder with another program. If this one opened the database as a file and
/// closed it again, it would let go of the locks that its own connection has there.
fn copy_folder(from: &Path, to: &Path) {
    let mut copy = Command::new("/bin/cp");
    assert!(copy.arg("-R").args([from, to]).status().unwrap().success());
}

/// Every file in a folder, however deep, and what is in it.
fn content(folder: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let place = TempDir::new().unwrap();
    let copy = place.path().join("copy");
    copy_folder(folder, &copy);
    let (mut found, mut folders) = (BTreeMap::new(), vec![copy.clone()]);
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(&folder).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                folders.push(path);
            } else {
                let name = path.strip_prefix(&copy).unwrap().to_owned();
                found.insert(name, fs::read(&path).unwrap());
            }
        }
    }
    found
}

/// A server that was stopped while this test's own connection was still at the
/// database, and these files beside that were taken away.
fn stopped_beside(top: &Path, reads: bool, taken_away: &[&str]) -> Connection {
    let mut server = Running::start(top);
    server.is_quiet();
    assert_eq!(server.add_team("TST").0, 200);
    let other = Connection::open(top.join("data/nonlinear.db")).unwrap();
    if reads {
        other.execute_batch("BEGIN").unwrap();
    }
    other
        .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
        .unwrap();
    for name in taken_away {
        fs::rename(top.join("data").join(name), top.join(name)).unwrap();
    }
    server.ask_to_stop();
    let (code, said) = server.ends();
    assert_eq!(code, Some(0), "{said}");
    assert!(!said.contains("couldn't save"), "{said}");
    for name in [LOG, INDEX] {
        let there = top.join("data").join(name).exists();
        assert_eq!(there, !taken_away.contains(&name), "{name}");
    }
    other
}

/// Whoever still has the database open goes by the old log, and so would the new
/// server. All that it saved would be in a log without a beginning, which nobody can
/// read.
#[test]
fn nothing_starts_on_a_database_without_its_log_that_somebody_else_has_open() {
    for reads in [true, false] {
        let top = TempDir::new().unwrap();
        let top = fs::canonicalize(top.path()).unwrap();
        let other = stopped_beside(&top, reads, &[LOG]);

        let data = top.join("data");
        // Clearing this away would be a change too.
        fs::create_dir_all(data.join("files/tmp")).unwrap();
        fs::write(data.join("files/tmp/save-one"), "half").unwrap();
        let before = content(&data);
        let (code, said) = Running::begin(&top).ends();
        assert_eq!(code, Some(1), "{reads}: {said}");
        assert!(said.contains("Another program still has the"), "{said}");
        assert!(said.contains("Close that program, then start"), "{said}");
        stands_alone(&said, data.to_str().unwrap());
        // The next start has to see the same.
        assert!(content(&data) == before, "{reads}: something was changed");

        // One that goes in a moment is waited for.
        let server = Running::begin(&top);
        thread::sleep(Duration::from_millis(500));
        drop(other);
        let server = server.comes_up(&top);
        assert_eq!(server.add_team("TST").0, 400, "{reads}");
        assert_eq!(server.add_team("ONE").0, 200, "{reads}");
        // A hard stop.
        drop(server);
        let server = Running::start(&top);
        assert_eq!(server.add_team("ONE").0, 400, "{reads}: ONE is gone");
    }
}

/// Another program alone does no harm, and neither does a log that is gone.
#[test]
fn a_start_beside_another_program_or_without_the_log_goes_on() {
    let all: [(&[&str], bool); 3] = [
        (&[LOG], true),
        (&[], false),
        // Nothing is left of the old log that anybody could go by.
        (&[LOG, INDEX], false),
    ];
    for (taken_away, elsewhere) in all {
        let top = TempDir::new().unwrap();
        let top = top.path();
        let _other = stopped_beside(top, true, taken_away);
        // Nobody has the copy open.
        let copied = TempDir::new().unwrap();
        let on = if elsewhere { copied.path() } else { top };
        if elsewhere {
            copy_folder(&top.join("data"), &on.join("data"));
        }
        let server = Running::start(on);
        assert_eq!(server.add_team("TST").0, 400, "{taken_away:?}");
        assert_eq!(server.add_team("ONE").0, 200, "{taken_away:?}");
        // A hard stop.
        drop(server);
        let server = Running::start(on);
        let (status, answer) = server.add_team("ONE");
        assert_eq!(status, 400, "{taken_away:?}: ONE is gone: {answer}");
    }
}

/// The database of a folder with many agents, all of it in the one file. What is newest
/// in another folder's log lands in the middle of them.
fn with_many_agents(to: &Path) {
    let Bench { store, dir, .. } = Bench::new();
    drop(store);
    let database = dir.path().join("nonlinear.db");
    let conn = Connection::open(&database).unwrap();
    conn.execute_batch(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 800)
         INSERT INTO crew(name, name_key, family, strengths)
         SELECT 'agent-' || i, 'AGENT-' || i, 'one', printf('%.*c', 3000, 'x') FROM n",
    )
    .unwrap();
    drop(conn);
    assert!(!database.with_file_name(LOG).exists());
    fs::copy(&database, to).unwrap();
}

/// As when somebody puts another folder's database beside the log. The store opens it,
/// and only then something is wrong. If the log went into it, the newest work would be
/// gone even once the right database is back.
#[test]
fn a_start_that_is_refused_once_the_database_is_open_folds_nothing_in() {
    let place = TempDir::new().unwrap();
    let other = place.path().join("other.db");
    with_many_agents(&other);
    for (newer, port_taken) in [(1, false), (30, false), (150, false), (30, true)] {
        let which = format!("{newer} newer comments, port taken: {port_taken}");
        let top = TempDir::new().unwrap();
        let top = top.path();
        let data = top.join("data");
        let (db, log, key) = (
            data.join("nonlinear.db"),
            data.join(LOG),
            data.join("owner.key"),
        );
        let mut server = Running::start(top);
        server.is_quiet();
        let id = server.add_issue();
        server.say(&id, "early", 5000);
        server.ask_to_stop();
        assert_eq!(server.ends().0, Some(0), "{which}");

        let server = Running::start(top);
        let mut all = vec!["early".to_string()];
        for n in 0..newer {
            all.push(format!("newer {n}"));
            server.say(&id, &all[n + 1], 5000);
        }
        // A hard stop.
        drop(server);
        let aside = top.join("aside");
        fs::rename(&db, &aside).unwrap();
        fs::copy(&other, &db).unwrap();
        // It makes this again, but only once it has opened the database.
        fs::rename(&key, top.join("key")).unwrap();
        let before = (fs::read(&db).unwrap(), fs::read(&log).unwrap());

        let taken = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = taken.local_addr().unwrap().port();
        let refused = Running::begin_on(top, if port_taken { port } else { 0 });
        let (code, said) = refused.ends();
        assert_eq!(code, Some(1), "{which}: {said}");
        let why = if port_taken {
            "is already in use"
        } else {
            "The database file is damaged"
        };
        assert!(said.contains(why), "{which}: {said}");
        assert_eq!(key.exists(), !port_taken, "{which}: it was refused earlier");
        assert!(fs::read(&db).unwrap() == before.0, "{which}: the database");
        assert!(fs::read(&log).unwrap() == before.1, "{which}: the log");

        fs::rename(&aside, &db).unwrap();
        let server = Running::start(top);
        assert_eq!(server.said_on(&id), all, "{which}");
    }
}

/// The pages that a log holds, by their numbers. What is behind them is from before the
/// log began anew, and has another mark (sqlite.org: walformat.html, 4).
fn pages_in(log: &[u8]) -> BTreeSet<u32> {
    let (frames, _) = log[32..].as_chunks::<{ 24 + 4096 }>();
    frames
        .iter()
        .take_while(|frame| frame[8..16] == log[16..24])
        .map(|frame| u32::from_be_bytes(frame[..4].try_into().unwrap()))
        .collect()
}

/// The database of a folder with some eighty agents, whose one free page is among these.
/// It uses none of the others, apart from the first page of each table. SQLite takes the
/// free one as soon as a table needs another.
fn with_a_free_page_among(pages: &BTreeSet<u32>, to: &Path) {
    let Bench { store, dir, .. } = Bench::new();
    drop(store);
    let conn = Connection::open(dir.path().join("nonlinear.db")).unwrap();
    let number = |what: &str| -> u32 {
        conn.query_row(&format!("PRAGMA {what}"), [], |row| row.get(0))
            .unwrap()
    };
    let add = |name: u32, strengths: u32| {
        let agent = "INSERT INTO crew(name, name_key, family, strengths)
                     VALUES('agent-' || ?1, 'AGENT-' || ?1, 'one', printf('%.*c', ?2, 'x'))";
        conn.execute(agent, [name, strengths]).unwrap();
    };
    // Every table has its first page by now.
    let at = *pages.range(number("page_count") + 1..).next().unwrap();
    (0..80).for_each(|name| add(name, 1));
    // Each of these takes a page.
    let mut name = 80;
    while number("page_count") < at - 1 {
        add(name, 3000);
        name += 1;
    }
    // An old reply that is too long for one page, cleared away again.
    conn.execute_batch(
        "INSERT INTO requests VALUES('old', 'op', 'owner', x'00', printf('%.*c', 4100, 'x'), 0);
         DELETE FROM requests WHERE id = 'old';",
    )
    .unwrap();
    assert_eq!((number("page_count"), number("freelist_count")), (at, 1));
    drop(conn);
    fs::copy(dir.path().join("nonlinear.db"), to).unwrap();
}

/// What is wrong with another folder's database may only show when a later key is saved.
/// The ones before it would stay in the log, made from both folders. With some logs, the
/// right database couldn't even be opened any more after that.
#[test]
fn a_start_that_cant_save_all_the_keys_it_makes_saves_none() {
    let top = TempDir::new().unwrap();
    let top = top.path();
    let data = top.join("data");
    let (db, log) = (data.join("nonlinear.db"), data.join(LOG));
    let mut server = Running::start(top);
    server.is_quiet();
    let id = server.add_issue();
    for _ in 0..12 {
        server.say(&id, "early", 3000);
    }
    server.ask_to_stop();
    assert_eq!(server.ends().0, Some(0));
    let server = Running::start(top);
    server.say(&id, "newer", 1);
    let all = server.said_on(&id);
    // A hard stop.
    drop(server);

    // Page 1 says which page is free, so that has to be the other database's.
    let pages = pages_in(&fs::read(&log).unwrap());
    assert!(!pages.contains(&1), "{pages:?}");
    let other = top.join("other.db");
    with_a_free_page_among(&pages, &other);
    let aside = top.join("aside");
    fs::rename(&db, &aside).unwrap();
    fs::copy(&other, &db).unwrap();
    let before = (fs::read(&db).unwrap(), fs::read(&log).unwrap());
    // One key can be saved in there, but not all of them.
    let copy = top.join("copy");
    copy_folder(&data, &copy);
    let store = Store::open(Home::open(&copy).unwrap(), Arc::new(SystemClock)).unwrap();
    store.issue_keys(&[1]).unwrap();
    drop(store);

    let (code, said) = Running::begin(top).ends();
    assert_eq!(code, Some(1), "{said}");
    assert!(said.contains("The database file is damaged"), "{said}");
    assert!(fs::read(&db).unwrap() == before.0, "the database");
    let now = fs::read(&log).unwrap();
    assert!(now == before.1, "{} bytes more", now.len() - before.1.len());

    fs::rename(&aside, &db).unwrap();
    let server = Running::start(top);
    assert_eq!(server.said_on(&id), all);
}

/// Making a key is a save, and after a save SQLite puts a long log into the database by
/// itself. Not before the whole start has worked.
#[test]
fn keys_that_are_made_before_a_start_is_refused_stay_in_the_log() {
    let top = TempDir::new().unwrap();
    let top = top.path();
    let data = top.join("data");
    let (db, log) = (data.join("nonlinear.db"), data.join(LOG));
    let (keys, place) = (data.join("keys.json"), data.join("server.json"));
    let mut server = Running::start(top);
    server.is_quiet();
    let id = server.add_issue();
    let agent = json!({ "name": "agent-a", "family": "one" });
    let (status, added) = server.ask(json!({ "owner": { "add_crew": agent } }));
    assert_eq!(status, 200, "{added}");
    // As long as somebody reads what is there now, nothing newer goes into the database.
    // This one couldn't put it there when it closes, either.
    let mut other = Connection::open_with_flags(&db, OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
    let reading = other.transaction().unwrap();
    reading
        .query_row("SELECT count(*) FROM comments", [], |_| Ok(()))
        .unwrap();
    let all: Vec<_> = (0..50).map(|n| format!("newer {n}")).collect();
    for one in &all {
        server.say(&id, one, 100_000);
    }
    // A hard stop.
    drop(server);
    drop(reading);
    drop(other);
    fs::rename(&keys, top.join("keys")).unwrap();
    fs::rename(&place, top.join("place")).unwrap();
    // Saying where it is comes last, and no file can take the place of a folder.
    fs::create_dir(&place).unwrap();
    let before = (fs::read(&db).unwrap(), fs::read(&log).unwrap());
    // SQLite does it from 1,000 pages on. Each has 24 bytes before it.
    assert!(before.1.len() > 1000 * (4096 + 24), "{}", before.1.len());

    let (code, said) = Running::begin(top).ends();
    assert_eq!(code, Some(1), "{said}");
    assert!(said.contains("can't save the file server.json"), "{said}");
    assert!(keys.exists(), "it was refused earlier");
    assert!(fs::read(&db).unwrap() == before.0, "the database");
    let now = fs::read(&log).unwrap();
    assert!(now.len() > before.1.len(), "no key was saved");
    assert!(now.starts_with(&before.1), "the log");

    fs::rename(&place, top.join("folder")).unwrap();
    let server = Running::start(top);
    assert_eq!(server.said_on(&id), all);
}

/// Or the log would grow for as long as it runs, and the newest work would never be in
/// the database itself.
#[test]
fn a_server_that_runs_folds_its_log_in_by_itself_and_when_it_stops() {
    let top = TempDir::new().unwrap();
    let top = top.path();
    let data = top.join("data");
    let alone = || {
        let place = TempDir::new().unwrap();
        let copy = place.path().join("nonlinear.db");
        fs::copy(data.join("nonlinear.db"), &copy).unwrap();
        let conn = Connection::open(&copy).unwrap();
        let mut asked = conn
            .prepare("SELECT body FROM comments ORDER BY id")
            .unwrap();
        let found = asked.query_map([], |row| row.get::<_, String>(0)).unwrap();
        found
            .map(|body| in_short(&body.unwrap()))
            .collect::<Vec<_>>()
    };
    let mut server = Running::start(top);
    server.is_quiet();
    let id = server.add_issue();
    let all: Vec<_> = (0..50).map(|n| format!("newer {n}")).collect();
    server.say(&id, &all[0], 100_000);
    assert!(alone().is_empty());
    for one in &all[1..] {
        server.say(&id, one, 100_000);
    }
    let there = alone();
    assert!(!there.is_empty() && all.starts_with(&there), "{there:?}");

    server.ask_to_stop();
    let (code, said) = server.ends();
    assert_eq!(code, Some(0), "{said}");
    assert_eq!(alone(), all);
    for name in [LOG, INDEX] {
        assert!(!data.join(name).exists(), "{name}");
    }
}
