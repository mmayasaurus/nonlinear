//! What the window hears of, how soon, and that nobody pays for a page that doesn't
//! listen.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeSet;
use std::fs::{self, Permissions};
use std::io::{BufReader, ErrorKind, Read, Write};
use std::os::unix::fs::PermissionsExt;
use std::panic::{self, AssertUnwindSafe};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::thread;
use std::time::{Duration, Instant};

use common::open::{Following, LONG, Open, got, issue, names, open, until, until_it_answers};
use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{Home, Store, SystemClock, for_agent};
use nonlinear_wire::CopyKind;
use serde_json::{Value, json};

const NOTHING: Duration = Duration::from_millis(300);

/// What has changed without an event since the server started. That is only the backup that
/// it makes at the start, and each stream begins with it.
const AT_THE_START: [&str; 1] = ["backups"];

fn newest(store: &Store) -> i64 {
    common::one(store, "SELECT max(id) FROM events")
}

/// Whether nothing comes for a moment. What was half there would be lost, so it is only
/// for the end of a test.
fn is_quiet(following: &mut Following) -> bool {
    let stream = following.from.get_ref();
    stream.set_read_timeout(Some(NOTHING)).unwrap();
    match following.from.fill() {
        Ok(more) => !more,
        Err(error) => matches!(error.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut),
    }
}

trait Fill {
    /// Whether there is something to read.
    fn fill(&mut self) -> std::io::Result<bool>;
}

impl<T: Read> Fill for BufReader<T> {
    fn fill(&mut self) -> std::io::Result<bool> {
        Ok(!std::io::BufRead::fill_buf(self)?.is_empty())
    }
}

#[test]
fn a_stream_from_an_old_number_begins_with_what_it_missed() {
    let s = open();
    let first = s.issue("one");
    let at = newest(&s.store);
    let second = s.issue("two");
    s.asks(&json!({ "set_pref": { "key": "list", "value": 1 } }))
        .ok();
    let mut following = s.follow(at);
    let missed = following.changes();
    assert_eq!(names(&missed, "issues"), [second.as_str()]);
    // Filing an issue can change the Triage count in the inbox.
    assert_eq!(names(&missed, "parts"), ["inbox", "backups", "prefs"]);
    assert_eq!(missed["at"], newest(&s.store));
    assert_eq!(missed["too_many"], false);
    // From there on it hears of what happens now, and of nothing twice.
    let third = s.issue("three");
    let next = following.changes();
    assert_eq!(names(&next, "issues"), [third.as_str()]);
    assert_eq!(names(&next, "parts"), ["inbox"]);
    s.asks(&json!({ "set_pref": { "key": "list", "value": 2 } }))
        .ok();
    assert_eq!(names(&following.changes(), "parts"), ["prefs"]);
    // It is a stream of text that no one keeps.
    let headers = &following.head.headers;
    assert_eq!(headers["content-type"], "text/event-stream");
    assert_eq!(headers["cache-control"], "no-store");
    assert_eq!(headers["x-content-type-options"], "nosniff");
    assert!(is_quiet(&mut following));

    // From the start it is everything, and from a number that isn't there yet it has to
    // load everything anew.
    let all = names(&s.follow(0).changes(), "issues");
    assert_eq!(all, [first, second, third]);
    let ahead = s.follow(newest(&s.store) + 1).changes();
    assert_eq!(ahead["too_many"], true);
    assert_eq!(ahead["at"], newest(&s.store));
}

#[test]
fn a_stream_says_where_it_is_at_once_also_if_nothing_changed() {
    let s = open();
    s.issue("one");
    let at = newest(&s.store);
    let mut following = s.follow(at);
    let nothing = json!({
        "at": at, "issues": [], "parts": AT_THE_START, "drafts": [], "said": [], "too_many": false,
    });
    assert_eq!(following.changes(), nothing);
    assert!(is_quiet(&mut following));
    // A sign of life, and what was refused, change nothing.
    s.store.tick().unwrap();
    s.call(&s.crew_key(), &json!("whoami")).ok();
    s.window(&json!({ "view": { "id": "TST-9" } })).refused(404);
    assert!(is_quiet(&mut following));
}

#[test]
fn a_number_that_isnt_one_is_refused() {
    let s = open();
    for query in [
        "",
        "?",
        "?at=",
        "?at=-1",
        "?at=+1",
        "?at=1.5",
        "?at=x",
        "?at=0x1",
        "?at=%31",
        "?at=1&at=2",
        "?at=1&wait=5",
        "?at=1&window=",
        "?at=1&window=x",
        "?window=00000000-0000-0000-0000-000000000001",
        "?wait=5",
        "?at=1;",
        "?AT=1",
        "?at=99999999999999999999",
    ] {
        let got = s.page_sends(&format!("GET /v1/changes{query}"), b"");
        let why = got.refused(400);
        assert!(why.contains("/v1/changes?at=0"), "{query}: {why}");
    }
}

#[test]
fn every_page_hears_of_every_change() {
    let s = open();
    let mut pages: Vec<_> = (0..20).map(|_| s.follow(0)).collect();
    let made: Vec<String> = (0..100).map(|n| s.issue(&format!("number {n}"))).collect();
    for page in &mut pages {
        let named: BTreeSet<_> = page.until_issue(&made[99]).into_iter().collect();
        assert_eq!(named, made.iter().cloned().collect());
    }
}

#[test]
fn many_changes_in_a_moment_are_few_messages() {
    let s = open();
    let mut following = s.follow(0);
    following.changes();
    let first = Instant::now();
    loop {
        let since = Instant::now();
        let made: Vec<String> = (0..200).map(|n| s.issue(&format!("number {n}"))).collect();
        let mut messages = 0;
        let mut named = BTreeSet::new();
        while !named.contains(&made[199]) {
            named.extend(names(&following.changes(), "issues"));
            messages += 1;
        }
        // Until the last one was here. On a busy Mac they come long after the changes.
        let took = since.elapsed();
        assert_eq!(named.len(), 200);
        // At most one in 50 ms, and one more at each end.
        let most = took.as_millis() / 50 + 2;
        assert!(messages <= most, "{messages} messages in {took:?}");
        // If it took so long that one for each change would have been few enough, it says nothing.
        if most < 200 {
            return;
        }
        assert!(first.elapsed() < 2 * LONG, "200 changes take {took:?}");
    }
}

#[test]
fn a_page_that_doesnt_read_costs_nothing_and_catches_up() {
    let s = open();
    let mut asleep = s.follow(0);
    let mut awake = s.follow(0);
    let last = |count: usize| {
        let mut last = String::new();
        for n in 0..count {
            last = issue(&s.store, &format!("number {n}"));
        }
        last
    };
    // More names than fit between the two, by far, if each were kept for the page.
    let mut newest_issue = String::new();
    for _ in 0..20 {
        newest_issue = last(40);
        awake.until_issue(&newest_issue);
    }
    // It hears of all of them, or that it has to load everything anew.
    let mut named = BTreeSet::new();
    let mut anew = false;
    let mut at = 0;
    while at < newest(&s.store) {
        let changes = asleep.changes();
        anew |= changes["too_many"] == true;
        named.extend(names(&changes, "issues"));
        at = changes["at"].as_i64().unwrap();
    }
    assert!(anew || named.len() == 800, "{}", named.len());
    // From here on it is as awake as the other one.
    newest_issue.clone_from(&last(1));
    assert_eq!(names(&asleep.changes(), "issues"), [newest_issue]);
}

/// Has something to say about 400 issues as often as it is called. A page that doesn't read
/// is full after a few hundred of them.
fn a_lot_to_say(s: &Open) -> impl Fn() + use<> {
    let store = Arc::clone(&s.store);
    let first = s.issue("the first");
    for n in 0..400 {
        let other = s.issue(&format!("number {n}"));
        store
            .relate(&owner_ctx(), &first, "blocks", &other)
            .unwrap();
    }
    move || {
        for status in ["progress", "todo"] {
            store.set_status(&owner_ctx(), &first, status).unwrap();
        }
    }
}

#[test]
fn a_page_that_never_reads_is_let_go() {
    let s = Open::with(|settings| settings.silence = Duration::from_millis(500));
    let say = a_lot_to_say(&s);
    let mut asleep = s.follow_narrowly(0);
    let others: Vec<_> = (0..39).map(|_| s.follow(0)).collect();
    // As long as something still fits between the two, its place is taken.
    assert_eq!(s.try_to_follow(0).head.status, 503);
    until_it_answers("its place", || {
        say();
        s.try_to_follow(0).head.status == 200
    });
    while asleep.next().is_some() {}
    assert!(asleep.cut);
    // It was the only one that had to go.
    for mut other in others {
        let id = names(&other.changes(), "issues");
        assert!(!id.is_empty());
    }
}

#[test]
fn there_is_room_for_forty_pages_and_the_next_one_hears_why() {
    let s = open();
    let mut pages: Vec<_> = (0..40).map(|_| s.follow(0)).collect();
    let why = s.try_to_follow(0).head.refused(503);
    assert!(why.contains("40 connections"), "{why}");
    // Nobody else notices.
    s.asks(&json!("basics")).ok();
    s.call(&s.crew_key(), &json!("whoami")).ok();
    // A page that closes gives its place to the next one, without anything happening.
    drop(pages.pop());
    until_it_answers("a place", || s.try_to_follow(0).head.status == 200);
    // However often one comes and goes.
    for _ in 0..100 {
        until_it_answers("a place", || s.try_to_follow(0).head.status == 200);
    }
    for page in &mut pages {
        page.changes();
    }
}

#[test]
fn a_finished_backup_is_told_without_an_event() {
    let s = open();
    let at = newest(&s.store);
    let mut following = s.follow(at);
    assert_eq!(names(&following.changes(), "parts"), AT_THE_START);
    // The one of the start was less than a minute ago.
    s.clock.advance(61_000);
    let back_up = json!({ "owner": "back_up_now" });
    s.window(&back_up).ok();
    let told = json!({
        "at": at, "issues": [], "parts": ["backups"], "drafts": [], "said": [], "too_many": false,
    });
    assert_eq!(following.changes(), told);
    // A page that wasn't there hears it when it comes back, and so does whoever asks.
    assert_eq!(s.follow(at).changes(), told);
    let since = json!({ "changes_since": { "at": at } });
    assert_eq!(s.asks(&since).ok(), told);

    // Also if it failed, together with what the owner is told about that.
    s.clock.advance(61_000);
    let backups = s.store.dir().join("backups");
    fs::set_permissions(&backups, Permissions::from_mode(0o500)).unwrap();
    let failed = s.window(&back_up);
    fs::set_permissions(&backups, Permissions::from_mode(0o700)).unwrap();
    assert_eq!(failed.status, 500, "{}", failed.json());
    let mut parts = BTreeSet::new();
    while !parts.contains("backups") {
        parts.extend(names(&following.changes(), "parts"));
    }
    assert!(is_quiet(&mut following));
}

#[test]
fn the_trash_hears_when_a_backup_leaves_files_and_when_it_clears_the_warning() {
    let s = open();
    let mut following = s.follow(newest(&s.store));
    assert_eq!(names(&following.changes(), "parts"), AT_THE_START);
    let warnings = || s.asks(&json!("trash")).ok()["files_may_stay_longer"].clone();
    assert_eq!(warnings(), json!([]));
    let dir = s.store.dir().join("backups/files/00");
    fs::create_dir_all(&dir).unwrap();
    let file = dir.join("0".repeat(64));
    fs::write(&file, b"changed").unwrap();
    for left in [true, false] {
        if !left {
            fs::remove_file(&file).unwrap();
        }
        s.clock.advance(61_000);
        s.window(&json!({ "owner": "back_up_now" })).ok();
        let mut parts = BTreeSet::new();
        while !parts.contains("backups") {
            parts.extend(names(&following.changes(), "parts"));
        }
        assert_eq!(!warnings().as_array().unwrap().is_empty(), left);
        assert!(parts.contains("trash"), "{parts:?}");
    }
}

#[test]
fn a_quiet_stream_stays_open_and_gives_a_sign() {
    // Made before, because a new folder is asked about, and here no request may take long.
    let dir = open().leave();
    let brief = Duration::from_secs(1);
    let s = Open::on(dir, CopyKind::Test, |settings| {
        (settings.longest, settings.silence) = (brief, brief);
        settings.beat = brief / 10;
    });
    let mut following = s.follow(newest(&s.store));
    following.changes();
    // Longer than any other request may take, and than a connection may be silent.
    thread::sleep(3 * brief);
    // Not by a request: that could take too long on a busy Mac.
    let id = s.issue("one");
    assert_eq!(names(&following.changes(), "issues"), [id]);
    assert!(following.beats >= 3, "{}", following.beats);
}

#[test]
fn a_stream_ends_with_the_server() {
    let mut s = Open::with(|settings| settings.grace = Duration::from_secs(50));
    let mut pages: Vec<_> = (0..10).map(|_| s.follow(0)).collect();
    for page in &mut pages {
        page.changes();
    }
    let took = s.stop();
    assert!(took < Duration::from_secs(5), "{took:?}");
    for page in &mut pages {
        assert_eq!(page.next(), None);
        assert!(!page.cut, "it ended in the middle");
    }
}

#[test]
fn a_page_that_never_reads_keeps_neither_the_end_nor_the_folder_waiting() {
    let mut s = Open::with(|settings| settings.grace = Duration::from_secs(50));
    let say = a_lot_to_say(&s);
    let asleep = s.follow_narrowly(0);
    // Until nothing fits between the two any more: then the server asks no more what
    // changed. Another page shows that there still is something to say.
    let mut awake = s.follow(0);
    let since = Instant::now();
    while since.elapsed() < Duration::from_secs(8) {
        say();
        awake.changes();
    }
    let took = s.stop();
    assert!(took < Duration::from_secs(5), "{took:?}");
    let data = s.store.dir().to_owned();
    drop(say);
    // Nothing of the old server holds on to it.
    let dir = s.leave();
    let clock = Arc::new(SystemClock);
    Store::open(Home::open(&data).unwrap(), clock).unwrap();
    drop((asleep, dir));
}

#[test]
fn the_connections_that_windows_keep_leave_room_for_agents() {
    // Neither may wait until somebody was silent for too long.
    let s = Open::with(|settings| settings.silence = 10 * LONG);
    // Each window has one stream, and browsers keep up to five more open for the next
    // call. All of them together are more than there is room for.
    let mut windows = Vec::new();
    let basics = s.call_as_json(&json!({ "window": "basics" }));
    let (key, length) = (format!("Bearer {}", s.key), basics.len().to_string());
    let headers = [("Authorization", key.as_str()), ("Content-Length", &length)];
    let ask = [s.head("POST /v1/call", &headers).as_bytes(), &basics].concat();
    let since = Instant::now();
    for _ in 0..20 {
        let stream = s.follow(0);
        let mut spare = Vec::new();
        for _ in 0..5 {
            let mut one = BufReader::new(s.connect());
            one.get_mut().write_all(&ask).unwrap();
            got(&mut one).0.ok();
            spare.push(one);
        }
        windows.push((stream, spare));
    }
    for _ in 0..50 {
        s.call(&s.crew_key(), &json!("whoami")).ok();
    }
    let took = since.elapsed();
    assert!(took < LONG, "{took:?}");
    // It was never one of the streams that had to go.
    let id = s.issue("one");
    for (stream, _) in &mut windows {
        stream.until_issue(&id);
    }
}

/// The same question again and again, on a connection that stays open.
fn on_and_on(s: &Open, key: &str, op: &Value) -> Vec<u8> {
    let call = s.call_as_json(op);
    let (key, length) = (format!("Bearer {key}"), call.len().to_string());
    let headers = [("Authorization", key.as_str()), ("Content-Length", &length)];
    [s.head("POST /v1/call", &headers).as_bytes(), &call].concat()
}

fn whoami(s: &Open, key: &str) -> Vec<u8> {
    on_and_on(s, key, &json!("whoami"))
}

#[test]
fn an_agents_spare_connection_stays_even_if_windows_need_room() {
    let s = Open::with(|settings| settings.silence = 10 * LONG);
    let (window, crew) = (whoami(&s, &s.key), whoami(&s, &s.crew_key()));
    let on = |ask: &[u8]| {
        let mut one = BufReader::new(s.connect());
        one.get_mut().write_all(ask).unwrap();
        got(&mut one).0.ok();
        one
    };
    let mut agents: Vec<_> = (0..60).map(|_| on(&crew)).collect();
    let _windows: Vec<_> = (0..80).map(|_| on(&window)).collect();
    for agent in &mut agents {
        agent.get_mut().write_all(&crew).unwrap();
        got(agent).0.ok();
    }
}

#[test]
fn the_connections_of_a_refused_key_go_before_all_others() {
    let s = Open::with(|settings| settings.silence = 10 * LONG);
    let (first, other) = (whoami(&s, &s.crew_key()), whoami(&s, &s.another_key()));
    let window = whoami(&s, &s.key);
    let on = |ask: &[u8]| {
        let mut one = BufReader::new(s.connect());
        one.get_mut().write_all(ask).unwrap();
        got(&mut one).0.ok();
        one
    };
    let mut refused: Vec<_> = (0..50).map(|_| on(&first)).collect();
    let mut others: Vec<_> = (0..20).map(|_| on(&other)).collect();
    let retire = json!({ "owner": { "trash": [{ "kind": "crew", "id": "1" }] } });
    s.window(&retire).ok();
    for one in &mut refused {
        one.get_mut().write_all(&first).unwrap();
        assert_eq!(got(one).0.status, 401);
    }
    let mut windows: Vec<_> = (0..80).map(|_| on(&window)).collect();
    for (all, ask) in [(&mut others, &other), (&mut windows, &window)] {
        for one in all {
            one.get_mut().write_all(ask).unwrap();
            got(one).0.ok();
        }
    }
}

/// An agent's programs ask anew as soon as they have an answer, as `non wait` does.
#[test]
fn a_hundred_waits_of_one_agent_leave_room_for_a_window() {
    for many in [9, 100] {
        waits_of_one_agent(many);
    }
}

fn waits_of_one_agent(many: usize) {
    let s = Open::with(|settings| settings.silence = 10 * LONG);
    let wait = json!({ "wait": { "canvas": null, "after": newest(&s.store), "hold_ms": 10_000 } });
    let wait = on_and_on(&s, &s.crew_key(), &wait);
    let (answers, is_over) = (AtomicUsize::new(0), AtomicBool::new(false));
    thread::scope(|scope| {
        for _ in 0..many {
            scope.spawn(|| {
                let mut one = BufReader::new(s.connect());
                while !is_over.load(Ordering::Relaxed) {
                    one.get_mut().write_all(&wait).unwrap();
                    let answer = got(&mut one).0;
                    let news = answer.ok();
                    assert!(news["canvas"].is_null() && news["note"].is_null(), "{news}");
                    answers.fetch_add(1, Ordering::Relaxed);
                    if answer
                        .headers
                        .get("connection")
                        .is_some_and(|it| it == "close")
                    {
                        one = BufReader::new(s.connect());
                    }
                }
            });
        }
        thread::sleep(Duration::from_millis(2500));
        let (before, since) = (answers.load(Ordering::Relaxed), Instant::now());
        // The others have to end also if this one gets no answer.
        let asked = panic::catch_unwind(AssertUnwindSafe(|| s.window(&json!("whoami")).ok()));
        let took = since.elapsed();
        is_over.store(true, Ordering::Relaxed);
        s.issue("It ends the last of them");
        assert!(asked.is_ok() && took < Duration::from_secs(5), "{took:?}");
        // And none of them goes around without a pause.
        assert!(before <= (many - 8) * 4, "{before} of {many}");
    });
}

/// A connection on which that was asked, and for whether there is an answer yet.
fn asked(s: &Open, ask: &[u8]) -> std::net::TcpStream {
    let mut one = s.connect();
    one.write_all(ask).unwrap();
    one
}

fn is_answered(mut one: std::net::TcpStream) -> bool {
    one.set_nonblocking(true).unwrap();
    one.read(&mut [0; 1]).is_ok()
}

#[test]
fn a_wait_ends_neither_for_somebody_else_nor_for_one_that_has_hung_up() {
    let s = Open::with(|settings| settings.silence = 10 * LONG);
    let wait = json!({ "wait": { "canvas": null, "after": newest(&s.store), "hold_ms": 10_000 } });
    // Many programs look with the same key, and none of them can know of the others.
    let reader = on_and_on(&s, &s.reader_key(), &wait);
    let readers: Vec<_> = (0..12).map(|_| asked(&s, &reader)).collect();
    let agent = on_and_on(&s, &s.crew_key(), &wait);
    let first = asked(&s, &agent);
    for _ in 0..8 {
        let gone = asked(&s, &agent);
        thread::sleep(Duration::from_millis(50));
        drop(gone);
        thread::sleep(Duration::from_millis(50));
    }
    thread::sleep(Duration::from_millis(1500));
    let ended = readers
        .into_iter()
        .filter_map(|one| is_answered(one).then_some(()))
        .count();
    assert_eq!((ended, is_answered(first)), (0, false));
}

#[test]
fn the_long_looks_of_agents_leave_one_place_for_windows() {
    let s = open();
    let (key, is_over) = (s.crew_key(), AtomicBool::new(false));
    thread::scope(|scope| {
        // As many as can look at the same time.
        for _ in 0..4 {
            scope.spawn(|| {
                for_agent(|| {
                    s.store.read(|_| {
                        while !is_over.load(Ordering::Relaxed) {
                            thread::sleep(Duration::from_millis(5));
                        }
                        Ok(())
                    })
                })
            });
        }
        thread::sleep(Duration::from_millis(200));
        let agent = scope.spawn(|| s.call(&key, &json!("projects")).ok());
        thread::sleep(Duration::from_millis(200));
        let window = panic::catch_unwind(AssertUnwindSafe(|| s.window(&json!("projects")).ok()));
        let agent_waits = !agent.is_finished();
        is_over.store(true, Ordering::Relaxed);
        assert!(window.is_ok(), "the window had to wait");
        assert!(agent_waits, "the agent took the place of the windows");
    });
}

#[test]
fn a_page_that_closes_in_the_middle_leaves_nothing_behind() {
    let s = open();
    let key = format!("Bearer {}", s.key);
    let headers = [("Authorization", key.as_str())];
    let head = s.head("GET /v1/changes?at=0", &headers);
    for round in 0..60 {
        let mut stream = s.connect();
        // Half of what it asks, all of it, and a second one right behind it.
        let sent = match round % 3 {
            0 => head[..head.len() / 2].to_owned(),
            1 => head.clone(),
            _ => format!("{head}{head}"),
        };
        stream.write_all(sent.as_bytes()).unwrap();
        if round % 2 == 0 {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(20)));
            let _ = stream.read(&mut [0; 10]);
        }
    }
    // All forty places are there again.
    until_it_answers("the places", || {
        let pages: Vec<_> = (0..40).map(|_| s.try_to_follow(0)).collect();
        pages.iter().all(|page| page.head.status == 200)
    });
}

#[test]
fn a_backup_that_is_looked_into_can_be_followed_and_never_changes() {
    let mut s = Open::of(CopyKind::Backup { of: 1 }, |settings| {
        settings.every = Duration::from_millis(1);
    });
    let at = newest(&s.store);
    let mut following = s.follow(at);
    assert_eq!(following.changes()["at"], at);
    // Its regular jobs have had their turn many times by now.
    s.clock.advance(100 * 24 * 60 * 60_000);
    thread::sleep(NOTHING);
    assert!(is_quiet(&mut following));
    assert_eq!(newest(&s.store), at);
    assert!(s.store.snapshots().unwrap().is_empty());
    s.stop();
}

#[test]
fn a_store_that_cannot_be_read_ends_the_stream_and_says_so_in_the_log() {
    let s = open();
    let mut following = s.follow(0);
    following.changes();
    // From here on whoever looks next finds nothing that makes sense.
    s.store
        .with_reader(|conn| {
            conn.pragma_update(None, "query_only", false)?;
            Ok(conn.execute_batch("CREATE TEMP TABLE events(x)")?)
        })
        .unwrap();
    s.issue("one");
    assert_eq!(following.next(), None);
    assert!(!following.cut);
    let failed = "telling the window what changed failed";
    until("the line", || s.lines.all().join("\n").contains(failed));
}

/// Only a window can lay a screen out. An agent that wants to see one waits for its answer.
#[test]
fn an_agent_sees_a_canvas_through_exactly_one_answer_of_an_open_window() {
    let s = open();
    let id = s.issue("Sign in");
    s.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (a, window) = (s.crew_key(), |op: serde_json::Value| s.asks(&op));
    let agent = |op: serde_json::Value| s.call(&a, &op);
    let canvas = agent(json!({"canvas_new":{"of":{"issue":id},"title":"Sketch"}})).ok();
    let screen = |html: &str| {
        let put = json!({"canvas_screen":{"canvas":canvas,"name":"Start","html":html}});
        agent(put).ok()["change"].as_i64().unwrap()
    };
    let first = screen("<button data-name=keep>Keep</button>");
    let shot = json!({"canvas_shot":{"canvas":canvas,"of":{"thing":"Start"}}});
    let why = agent(shot.clone()).refused(503);
    assert_eq!(
        why,
        "No picture. Ask the owner to open a Nonlinear window, then try again."
    );

    let mut follows = s.follow(newest(&s.store));
    follows.changes();
    let asks = || window(json!("canvas_asks")).ok();
    let asked = || {
        until("the question", || {
            asks().as_array().is_some_and(|all| !all.is_empty())
        });
        asks()
    };
    let answer = |ask: &serde_json::Value, answer: serde_json::Value| {
        window(json!({"answer_canvas_ask":{"ask":ask["id"],"answer":answer}})).ok()
    };
    let picture = |change: i64| json!({"picture":{"change":change,"picture":{"kind":"image/png","data":"AAAA","width":1,"height":1}}});
    // Two that want the same. Whichever window answers first counts, for both.
    thread::scope(|scope| {
        // The window hears of each one that waits, so the second follows once the first is heard.
        let both = [0, 1].map(|_| {
            let one = scope.spawn(|| agent(shot.clone()));
            while !names(&follows.changes(), "parts").contains(&"canvas_asks".to_owned()) {}
            one
        });
        let all = asked();
        assert_eq!(all.as_array().unwrap().len(), 1, "{all}");
        assert_eq!(all[0]["wants"]["picture"]["thing"], 1);
        assert_eq!(answer(&all[0], picture(first)), true);
        assert_eq!(answer(&all[0], picture(first)), false);
        for one in both {
            let shown = one.join().unwrap().ok();
            assert_eq!(shown["picture"]["data"], "AAAA", "{shown}");
            assert_eq!(shown["change"], first);
        }
    });
    assert_eq!(asks(), json!([]));

    // What was drawn before the newest change is no picture of now.
    let waits = |op: &serde_json::Value, then: &dyn Fn(&serde_json::Value)| {
        thread::scope(|scope| {
            let one = scope.spawn(|| agent(op.clone()));
            then(&asked()[0]);
            one.join().unwrap()
        })
    };
    // So the window is asked once more.
    let shown = waits(&shot, &|ask| {
        let now = screen(
            "<main><button data-name=keep>Keep</button><button data-name=back>Back</button></main>",
        );
        answer(ask, picture(first));
        answer(&asked()[0], picture(now));
    })
    .ok();
    assert_eq!(
        (&shown["change"], &shown["outdated"]),
        (&json!(first + 1), &json!(null))
    );
    // That goes for what is drawn on a screen too. Somebody who goes on drawing keeps nobody waiting for ever.
    let draw = |thing: &str| {
        let step = json!({"add":{"type":"rectangle","id":thing,"x":1,"y":1,"width":9,"height":9}});
        let now = agent(json!({"canvas":{"id":canvas}})).ok()["canvas"]["change"].clone();
        let draw = json!({"canvas_draw":{"canvas":canvas,"seen":now,"steps":[step]}});
        agent(draw).ok();
        now.as_i64().unwrap()
    };
    let shown = waits(&shot, &|ask| {
        let before = draw("one");
        answer(ask, picture(before));
        answer(&asked()[0], picture(draw("two")));
    })
    .ok();
    assert_eq!(
        (&shown["change"], &shown["outdated"]),
        (&json!(first + 2), &json!(true))
    );
    let mut old = shot.clone();
    old["canvas_shot"]["seen"] = json!(first);
    assert!(agent(old).refused(400).contains("--seen"));

    // Twenty at a time, and how many there are.
    let check = |after: usize| json!({"canvas_check":{"canvas":canvas,"thing":"#1","after":after}});
    let finds = |ask: &serde_json::Value| {
        let one = json!({"part":null,"what":{"cut_off":{"side":"width","shows":1.0,"needs":2.0}}});
        let measured = json!({"version":2,"width":390,"height":844,"dark":false,"unknown":0,"total":21,"findings":vec![one; if ask["wants"]["check"]["after"] == 0 { 20 } else { 1 }]});
        assert_eq!(
            answer(
                ask,
                json!({"check":{"change":first + 1,"measured":measured}})
            ),
            true
        );
    };
    for (after, count) in [(0, 20), (20, 1)] {
        let found = waits(&check(after), &finds).ok();
        assert_eq!(
            found["measured"]["findings"].as_array().unwrap().len(),
            count
        );
        assert_eq!(
            (found["measured"]["total"].as_u64(), &found["by"]),
            (Some(21), &json!("agent-a"))
        );
    }

    // What the owner has selected goes along with a part that moved, and goes when it is let go.
    let word = |window: &str| format!("00000000-0000-0000-0000-00000000000{window}");
    let _one = s.follow_as(&word("1"));
    let point = |window: &str, on: serde_json::Value| {
        let window = word(window);
        json!({"point_at":{"canvas":canvas,"window":window,"on":on}})
    };
    let part = json!({"name":"keep","id":null,"role":"button","text":"Keep","path":"0/0","at":{"x":0.0,"y":0.0,"w":9.0,"h":9.0}});
    let back = json!({"name":"back","id":null,"role":"button","text":"Back","path":"0/1","at":{"x":9.0,"y":0.0,"w":9.0,"h":9.0}});
    let mark = agent(json!({"canvas":{"id":canvas}})).ok()["things"][0]["screen"]["html"].clone();
    let all = json!({"x":0.0,"y":0.0,"w":1.0,"h":1.0});
    window(point(
        "1",
        json!([{"thing":1,"within":all,"part":part,"html":mark},
               {"thing":1,"within":all,"part":back,"html":mark}]),
    ))
    .ok();
    screen("<main><button data-name=back>Back</button><button data-name=keep>Keep</button></main>");
    let selected = || agent(json!({"canvas":{"id":canvas}})).ok()["pointing"].clone();
    assert_eq!(selected()[0]["part"]["path"], "0/1");
    assert_eq!(selected()[1]["part"]["path"], "0/0");
    // Only what is asked for must not have changed since, and here that is the screen alone.
    let last = agent(json!({"canvas":{"id":canvas}})).ok()["things"][0]["change"].clone();
    draw("three");
    let of = json!({"canvas_shot":{"canvas":canvas,"of":"selected","seen":last}});
    waits(&of, &|ask| {
        assert_eq!(ask["wants"]["picture"]["thing"], 1);
        answer(ask, picture(99));
    })
    .ok();
    // Another window has nothing selected, and that says nothing about this one.
    window(point("2", json!([]))).ok();
    assert_eq!(selected()[0]["thing"], 1);
    window(point("1", json!([]))).ok();
    assert!(selected().is_null());
    // It goes with its window too, and another one that is still open doesn't keep it.
    let other = s.follow_as(&word("3"));
    window(point("3", json!([{"thing":1,"within":all}]))).ok();
    assert_eq!(selected()[0]["thing"], 1);
    drop(other);
    until("the selection to go", || selected().is_null());

    // Nobody waits for it anymore, so no window has to make it.
    let mut gone = s.connect();
    let (key, body) = (format!("Bearer {a}"), s.call_as_json(&shot));
    let length = body.len().to_string();
    let headers = [("Authorization", &*key), ("Content-Length", &*length)];
    let head = s.head("POST /v1/call", &headers);
    gone.write_all(&[head.as_bytes(), &body].concat()).unwrap();
    asked();
    drop(gone);
    let since = Instant::now();
    until("the question to go", || asks() == json!([]));
    assert!(since.elapsed() < Duration::from_secs(10));

    // Whoever may not see the canvas anymore gets nothing, also if the picture was made already.
    let other = nonlinear_core::NewCrew {
        teams: vec!["OTH".into()],
        ..common::open::crew("agent-b")
    };
    let (_, b) = s.store.add_crew(&owner_ctx(), other).unwrap();
    s.call(&b, &shot).refused(404);
    assert_eq!(asks(), json!([]));
    let crew = agent(json!("whoami")).ok()["crew"].clone();
    let only = json!({"edit":[{"what":{"crew":crew},"changes":[{"field":"teams","from":[],"to":["OTH"]}]}]});
    let gone = waits(&shot, &|ask| {
        s.window(&only).ok();
        answer(ask, picture(99));
    });
    gone.refused(404);
}

/// The look goes into the picture, and is no change of the canvas.
#[test]
fn a_picture_in_the_colors_of_before_isnt_the_picture_of_now() {
    let s = open();
    let project = json!({"team":"TST","name":"Cards"});
    let project = serde_json::from_value(project).unwrap();
    let project = s.store.add_project(&owner_ctx(), project).unwrap();
    let call = |op: serde_json::Value| s.call(&s.crew_key(), &op);
    let canvas = call(json!({"canvas_new":{"of":{"project":project},"title":"Card"}})).ok();
    call(json!({"canvas_screen":{"canvas":canvas,"name":"Start","html":"<p>Yes</p>"}})).ok();
    let _follows = s.follow(0);
    let asked = || s.asks(&json!("canvas_asks")).ok();
    let answer = |size: serde_json::Value| {
        until("the question", || {
            asked()[0]["look"]["sizes"][0]["value"] == size && asked()[0]["id"].is_string()
        });
        let picture = json!({"kind":"image/png","data":"AAAA","width":1,"height":1});
        let answer = json!({"picture":{"change":1,"picture":picture}});
        s.asks(&json!({"answer_canvas_ask":{"ask":asked()[0]["id"],"answer":answer}}))
            .ok();
    };
    let shown = thread::scope(|scope| {
        let shown = scope.spawn(|| call(json!({"canvas_shot":{"canvas":canvas,"of":"all"}})));
        until("the question", || asked()[0]["id"].is_string());
        let look = json!({"sizes":[{"name":"text","value":"18px"}]});
        s.window(&json!({"edit":[{"what":{"project":project},"changes":[{"field":"look","from":null,"to":look}]}]})).ok();
        answer(json!(null));
        answer(json!("18px"));
        shown.join().unwrap().ok()
    });
    assert_eq!(shown["outdated"], json!(null));
}
