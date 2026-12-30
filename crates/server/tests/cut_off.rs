//! The real program, started again after a hard stop: with everything where it was, or
//! after somebody changed the files of its database meanwhile.
#![allow(clippy::unwrap_used, clippy::expect_used)]

#[path = "common/running.rs"]
mod running;

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, Permissions};
use std::io::{self, ErrorKind};
use std::net::TcpListener;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use jiff::Timestamp;
use jiff::tz::TimeZone;
use nonlinear_core::testing::{Bench, stands_alone};
use nonlinear_core::{
    Clock, Found, Home, Kept, LastLog, Ms, Store, SystemClock, ToTell, what_remains,
};
use nonlinear_server::{Log, Settings, listen, serve_until};
use nonlinear_wire::SERVER_FILE;
use rusqlite::Connection;
use rusqlite::config::DbConfig;
use serde_json::json;
use tempfile::TempDir;

use running::{Content, DATABASE, INDEX, LOG, Place, Running, content, copy_folder};

impl Place {
    /// What a start finds, tried on a copy so that this folder stays as it is.
    fn found(&self) -> Found {
        let copy = TempDir::new().unwrap();
        let copy = copy.path().join("data");
        copy_folder(&self.data, &copy);
        let store = Store::open(Home::open(&copy).unwrap(), Arc::new(SystemClock)).unwrap();
        store.found().clone()
    }

    /// Starts are refused, however often it is tried: always for the same reason, and
    /// with every file as it was. Gives back what it says.
    fn refuses(&self) -> String {
        self.refuses_with(&content(&self.data), None)
    }

    /// The same, if what was there `before` is known. One of the files may be new.
    fn refuses_with(&self, before: &Content, but_for: Option<&str>) -> String {
        let mut words = None;
        for _ in 0..3 {
            let (code, said) = Running::begin(&self.top).ends();
            assert_eq!(code, Some(1), "{said}");
            stands_alone(&said, self.data.to_str().unwrap());
            let mut changed = differ(before, &content(&self.data));
            changed.retain(|name| but_for.is_none_or(|new| name != Path::new(new)));
            assert!(changed.is_empty(), "{changed:?}: {said}");
            assert_eq!(*words.get_or_insert_with(|| said.clone()), said);
        }
        words.unwrap()
    }

    /// The copies there are: the number of each, and both files in it. The log is empty if
    /// it is one of the database alone.
    fn copies(&self) -> BTreeMap<u32, [Vec<u8>; 2]> {
        let found = fs::read_dir(self.data.join("before-start"));
        let copies = found.into_iter().flatten().filter_map(|entry| {
            let copy = entry.unwrap();
            // The text beside them isn't one.
            let number = copy.file_name().to_str().unwrap().parse().ok()?;
            let read = |name: &str| fs::read(copy.path().join(name));
            let log = match read(LOG) {
                Err(error) if error.kind() == ErrorKind::NotFound => vec![],
                log => log.unwrap(),
            };
            Some((number, [read(DATABASE).unwrap(), log]))
        });
        copies.collect()
    }

    /// Everything that was said on the issue is there once these two files are put
    /// together in a new folder.
    fn gives_back(&self, database: &Path, log: &Path, id: &str, all: &[String]) -> bool {
        let new = Place::new();
        fs::create_dir(&new.data).unwrap();
        fs::copy(database, new.data.join(DATABASE)).unwrap();
        fs::copy(log, new.data.join(LOG)).unwrap();
        let server = Running::start(&new.top);
        server.said_on(id) == all
    }

    /// Whether SQLite finds everything in order, looking at a copy.
    fn is_sound(&self) -> bool {
        let copy = TempDir::new().unwrap();
        for name in [DATABASE, LOG] {
            if self.data.join(name).exists() {
                copy_folder(&self.data.join(name), &copy.path().join(name));
            }
        }
        let conn = Connection::open(copy.path().join(DATABASE)).unwrap();
        let found = conn.query_row("PRAGMA integrity_check", [], |row| row.get::<_, String>(0));
        found.is_ok_and(|found| found == "ok")
    }
}

/// The names of all that is in a folder.
fn names(folder: &Path) -> Vec<String> {
    let found = fs::read_dir(folder).unwrap();
    let name = |entry: io::Result<fs::DirEntry>| entry.unwrap().file_name();
    let mut names: Vec<_> = found.map(|one| name(one).into_string().unwrap()).collect();
    names.sort();
    names
}

/// The database and its log as they are.
fn both(folder: &Path) -> [Vec<u8>; 2] {
    [DATABASE, LOG].map(|name| fs::read(folder.join(name)).unwrap())
}

/// The names of the files that aren't in both or aren't the same.
fn differ(one: &Content, other: &Content) -> Vec<PathBuf> {
    let all: BTreeSet<_> = one.keys().chain(other.keys()).collect();
    let differ = |name: &&PathBuf| one.get(*name) != other.get(*name);
    all.into_iter().filter(differ).cloned().collect()
}

/// A server that has saved something, and what is newer is only in the log so far. The ID
/// of its issue, and what was said on it.
fn at_work(top: &Path) -> (Running, String, Vec<String>) {
    let mut server = Running::start(top);
    server.is_quiet();
    let id = server.add_issue();
    server.say(&id, "early", 700);
    server.stops();
    let server = Running::start(top);
    let mut all = vec!["early".to_string()];
    for n in 0..5 {
        all.push(format!("newer {n}"));
        server.say(&id, &all[n + 1], 700);
    }
    (server, id, all)
}

/// What the server's log says about a run that was cut off.
const CUT_OFF: &str = "Nonlinear was cut off the last time it ran";
/// The same about a log with less in it than SQLite's index says.
const ENDS_TOO_EARLY: &str = "The end of nonlinear.db-wal was missing or couldn't be read, so the \
                              newest work may be missing";
/// Where a start writes down what the owner has to be told, until that has worked.
const TO_TELL: &str = "before-start/to-tell.json";
/// How the owner's notice about missing work begins.
const MAY_BE_MISSING: &str = "Nonlinear was cut off, and the newest work may be missing.";

/// A server that was stopped while somebody was reading, so that its log stayed. The ID of
/// its issue, and what was said on it.
fn stopped_with_a_log(place: &Place) -> (String, Vec<String>) {
    let (server, id, mut all) = at_work(&place.top);
    let mut other = Connection::open(place.data.join(DATABASE)).unwrap();
    let reading = other.transaction().unwrap();
    reading
        .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
        .unwrap();
    all.push("nobody who reads sees this".into());
    server.say(&id, all.last().unwrap(), 1);
    server.stops();
    drop(reading);
    // Or it would put the log into the database.
    other
        .set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true)
        .unwrap();
    assert!(fs::metadata(place.data.join(LOG)).unwrap().len() > 0);
    (id, all)
}

/// The newest work was only in there. Going on would mean that nobody ever hears of it.
#[test]
fn a_start_without_its_log_is_refused() {
    for what in ["gone", "empty"] {
        let place = Place::new();
        let (server, id, all) = at_work(&place.top);
        // A hard stop.
        drop(server);
        let aside = place.takes_away(LOG);
        if what == "empty" {
            fs::write(place.data.join(LOG), "").unwrap();
        }

        let said = place.refuses();
        for part in [
            &format!("The file nonlinear.db-wal in the folder below is {what}"),
            "Close every other program that has the database open",
            "put nonlinear.db-wal back",
            "if the database was replaced on purpose, or if that file is lost for good",
            "move nonlinear.db-shm out of the folder as well",
        ] {
            assert!(said.contains(part), "{what}, {part}: {said}");
        }

        if what == "empty" {
            place.takes_away(LOG);
        }
        fs::rename(&aside, place.data.join(LOG)).unwrap();
        let server = Running::start(&place.top);
        assert_eq!(server.said_on(&id), all, "{what}");
    }
}

/// Then nothing says any more how much is missing, but that the run before was cut off
/// still shows.
#[test]
fn without_the_index_too_it_goes_on_and_says_so() {
    for looked_into in [false, true] {
        let place = Place::new();
        let (server, id, all) = at_work(&place.top);
        drop(server);
        place.takes_away(LOG);
        if looked_into {
            // The first one to open it begins the index anew, and the last one to close
            // it takes both files away.
            let conn = Connection::open(place.data.join(DATABASE)).unwrap();
            conn.query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
                .unwrap();
        } else {
            place.takes_away(INDEX);
        }
        assert!(!place.data.join(INDEX).exists(), "{looked_into}");
        let found = place.found();
        let expected = Found {
            cut_off: true,
            log: LastLog::Gone,
            copy: Some(Ok("before-start/1".into())),
            to_tell: vec![ToTell {
                log: LastLog::Gone,
                copy: Kept::As(1),
                at: found.to_tell[0].at,
            }],
            ..Found::default()
        };
        assert_eq!(found, expected, "{looked_into}");

        let server = Running::start(&place.top);
        assert_eq!(server.said_on(&id), all[..1], "{looked_into}");
        server.say(&id, "after that", 1);
        drop(server);
        let server = Running::start(&place.top);
        assert_eq!(server.said_on(&id), ["early", "after that"]);
    }
}

/// A log fits only the database that stood beside it. Once a start has gone on without it
/// and people have worked, that database is only in the copy.
#[test]
fn a_log_that_turns_up_later_gives_everything_back_with_the_copy() {
    let place = Place::new();
    let mut server = Running::start(&place.top);
    server.is_quiet();
    let id = server.add_issue();
    server.say(&id, "early", 700);
    let another = json!({ "create": { "issue": { "title": "another" }, "anyway": true } });
    let others: Vec<String> = (0..120)
        .map(|_| server.ask(another.clone()).1["ok"].as_str().unwrap().into())
        .collect();
    server.stops();
    let server = Running::start(&place.top);
    let mut all = vec!["early".to_string()];
    for n in 0..5 {
        all.push(format!("newer {n}"));
        server.say(&id, &all[n + 1], 700);
    }
    drop(server);
    let log = place.takes_away(LOG);
    place.takes_away(INDEX);
    let before = fs::read(place.data.join(DATABASE)).unwrap();

    // The first of these is refused once it has made the copy.
    let taken = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = taken.local_addr().unwrap().port();
    for _ in 0..2 {
        let (code, said) = Running::begin_on(&place.top, port).ends();
        assert_eq!(code, Some(1), "{said}");
        assert!(said.contains("is already in use"), "{said}");
    }
    let server = Running::start(&place.top);
    assert_eq!(server.said_on(&id), all[..1]);
    for other in &others {
        server.say(other, "since then", 700);
    }
    server.stops();

    assert!(place.copies() == BTreeMap::from([(1, [before, vec![]])]));
    // An empty log beside it would only be in the way.
    let copy = place.data.join("before-start/1");
    assert_eq!(names(&copy), [".made-by-nonlinear", DATABASE]);
    let copy = copy.join(DATABASE);
    assert!(place.gives_back(&copy, &log, &id, &all));

    // Not with the one that people went on with.
    let now = Place::new();
    fs::create_dir(&now.data).unwrap();
    fs::copy(place.data.join(DATABASE), now.data.join(DATABASE)).unwrap();
    fs::copy(&log, now.data.join(LOG)).unwrap();
    let (code, said) = Running::begin(&now.top).ends();
    assert_eq!(code, Some(1), "{said}");
    assert!(said.contains("The database file is damaged"), "{said}");
}

/// An orderly stop takes the log away itself.
#[test]
fn after_an_orderly_stop_there_is_nothing_to_say() {
    let place = Place::new();
    let (server, id, all) = at_work(&place.top);
    server.stops();
    assert!(!place.data.join(LOG).exists());
    assert_eq!(place.found(), Found::default());
    let server = Running::start(&place.top);
    assert_eq!(server.said_on(&id), all);
    assert!(!place.data.join("before-start").exists());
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

/// SQLite takes whatever database stands beside the log for the one it belongs to, and
/// puts the two together. If that damages it, the start is refused before anything is
/// saved. If it doesn't, nothing is lost for good either.
#[test]
fn a_wrong_pair_is_refused_before_anything_is_saved() {
    let place = Place::new();
    let mut server = Running::start(&place.top);
    server.is_quiet();
    let id = server.add_issue();
    let mut all = vec![];
    let mut say = |server: &Running, what: String, length| {
        server.say(&id, &what, length);
        all.push(what);
        all.clone()
    };
    for n in 0..3 {
        say(&server, format!("early {n}"), 700);
    }
    server.stops();
    let [older, backup, other] =
        ["older.db", "backup.db", "other.db"].map(|name| place.top.join(name));
    fs::copy(place.data.join(DATABASE), &older).unwrap();
    // What is said now is in the database itself later, but not in the older one.
    let server = Running::start(&place.top);
    say(&server, "later".into(), 1);
    server.stops();
    assert!(fs::read(&older).unwrap() != fs::read(place.data.join(DATABASE)).unwrap());
    with_many_agents(&other);
    // Without this one, the next start makes another.
    let first = place.takes_away("backups");
    assert!(first.is_dir());
    let mut server = Running::start(&place.top);
    server.is_quiet();
    let made = fs::read_dir(place.data.join("backups")).unwrap().next();
    fs::copy(made.unwrap().unwrap().path().join(DATABASE), &backup).unwrap();

    // What a hard stop would leave after each of these.
    let mut stops = Vec::new();
    for n in 0..150 {
        let now = say(
            &server,
            format!("newer {n}"),
            if n % 2 == 0 { 3000 } else { 200 },
        );
        if [1, 30, 150].contains(&(n + 1)) {
            let stopped = Place::new();
            copy_folder(&place.data, &stopped.data);
            stops.push((n + 1, stopped, now));
        }
    }
    let (mut refused, mut went_on) = (0, 0);
    for (newer, stopped, all) in &stops {
        for (what, database) in [
            ("older", &older),
            ("a backup", &backup),
            ("another", &other),
        ] {
            let which = format!("{what}, {newer} newer comments");
            let mixed = Place::new();
            copy_folder(&stopped.data, &mixed.data);
            let right = mixed.puts_instead(DATABASE, database);
            // A start makes this again, but only once it has opened the database.
            mixed.takes_away("owner.key");
            let before = content(&mixed.data);

            let begun = Running::begin(&mixed.top);
            if let Some(server) = begun.comes_up_or_ends(&mixed.top) {
                went_on += 1;
                server.stops();
                assert!(mixed.is_sound(), "{which}: it went on with a damaged one");
                let log = mixed.data.join("before-start/1").join(LOG);
                assert!(mixed.gives_back(&right, &log, &id, all), "{which}");
            } else {
                refused += 1;
                // SQLite begins its index anew, even to look.
                let said = mixed.refuses_with(&before, Some(INDEX));
                assert!(
                    said.contains("The database file is damaged"),
                    "{which}: {said}"
                );
                assert!(!mixed.data.join("before-start").exists(), "{which}");
                assert!(!mixed.data.join("owner.key").exists(), "{which}");
                mixed.takes_away(DATABASE);
                fs::rename(&right, mixed.data.join(DATABASE)).unwrap();
                let server = Running::start(&mixed.top);
                assert_eq!(server.said_on(&id), *all, "{which}");
            }
        }
    }
    // Or nothing was seen about one of the two.
    assert!(refused > 0 && went_on > 0, "{refused} and {went_on}");
}

/// Only an earlier part of what is newest is in it, and SQLite can't tell.
#[test]
fn an_older_log_uses_up_nothing_for_good() {
    let place = Place::new();
    let (server, id, mut all) = at_work(&place.top);
    let older = place.top.join("older");
    copy_folder(&place.data.join(LOG), &older);
    let known = all.len();
    for n in 0..3 {
        all.push(format!("newest {n}"));
        server.say(&id, &all[known + n], 700);
    }
    drop(server);
    let right = place.puts_instead(LOG, &older);

    let server = Running::start(&place.top);
    assert_eq!(server.said_on(&id), all[..known]);
    // It ends earlier than the one that was there.
    assert!(server.heard.contains(ENDS_TOO_EARLY), "{}", server.heard);
    server.stops();
    let database = place.data.join("before-start/1").join(DATABASE);
    assert!(place.gives_back(&database, &right, &id, &all));
}

/// SQLite reads a log up to the first entry that is damaged, and says nothing about the
/// rest. Its index still knows how many there were.
#[test]
fn a_log_that_ends_too_early_is_told() {
    type Spoil = fn(&[u8]) -> Vec<u8>;
    let ways: [(&str, Spoil); 4] = [
        ("only the first half", |log| {
            let entry = 24 + 4096;
            let half = (log.len() - 32) / entry / 2;
            log[..32 + half * entry].to_vec()
        }),
        ("one bit is wrong in the middle", |log| {
            let mut log = log.to_vec();
            let middle = log.len() / 2;
            log[middle] ^= 1;
            log
        }),
        ("only zeros", |log| vec![0; log.len()]),
        ("only its own beginning", |log| log[..32].to_vec()),
    ];
    for (what, spoil) in ways {
        let place = Place::new();
        let (server, id, all) = at_work(&place.top);
        drop(server);
        let log = place.takes_away(LOG);
        fs::write(place.data.join(LOG), spoil(&fs::read(&log).unwrap())).unwrap();

        let server = Running::start(&place.top);
        assert!(server.said_on(&id).len() < all.len(), "{what}");
        let heard = &server.heard;
        assert_eq!(heard.matches(CUT_OFF).count(), 1, "{what}: {heard}");
        assert_eq!(heard.matches(ENDS_TOO_EARLY).count(), 1, "{what}: {heard}");
        let mut asks = server.asks();
        asks.retain(|ask| ask.starts_with("Nonlinear was cut off"));
        assert_eq!(asks.len(), 1, "{what}: {asks:?}");
        assert!(asks[0].starts_with(MAY_BE_MISSING), "{what}: {asks:?}");
        let words = "the end of its log nonlinear.db-wal was missing or couldn't be read";
        assert!(asks[0].contains(words), "{what}: {asks:?}");
        drop(server);
        let database = place.data.join("before-start/1").join(DATABASE);
        assert!(place.gives_back(&database, &log, &id, &all), "{what}");
    }
}

/// The notices about missing work that the owner has now.
fn about_missing_work(server: &Running) -> Vec<String> {
    let mut asks = server.asks();
    asks.retain(|ask| ask.starts_with(MAY_BE_MISSING));
    asks
}

/// SQLite begins its index anew as soon as somebody looks, and with that nothing says any
/// more that something was missing. A start that is refused after that says nothing of it.
#[test]
fn a_start_that_is_refused_forgets_nothing_that_has_to_be_told() {
    for (gone, words) in [
        (false, "the end of its log nonlinear.db-wal was missing"),
        (true, "its log nonlinear.db-wal was gone or empty"),
    ] {
        let place = Place::new();
        let (server, id, all) = at_work(&place.top);
        drop(server);
        let log = place.takes_away(LOG);
        if gone {
            place.takes_away(INDEX);
        } else {
            let half = fs::read(&log).unwrap();
            let half = &half[..32 + (half.len() - 32) / 4120 / 2 * 4120];
            fs::write(place.data.join(LOG), half).unwrap();
        }
        let taken = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = taken.local_addr().unwrap().port();
        for _ in 0..3 {
            let (code, said) = Running::begin_on(&place.top, port).ends();
            assert_eq!(code, Some(1), "{said}");
            assert!(said.contains("is already in use"), "{said}");
            let note = fs::read_to_string(place.data.join(TO_TELL)).unwrap();
            assert!(!note.contains(place.top.to_str().unwrap()), "{note}");
        }

        let server = Running::start(&place.top);
        let left = server.said_on(&id).len();
        assert!(left < all.len(), "{left} of {}", all.len());
        let asks = about_missing_work(&server);
        assert_eq!(asks.len(), 1, "{gone}: {asks:?}");
        assert!(asks[0].contains(words), "{asks:?}");
        // However often it was tried, it was once.
        assert!(!asks[0].contains("time since you last"), "{asks:?}");
        assert!(asks[0].contains("how to put it together"), "{asks:?}");
        let heard = &server.heard;
        assert!(heard.contains("the newest work may be missing"), "{heard}");
        assert!(!place.data.join(TO_TELL).exists());

        // Told once is enough.
        server.stops();
        let server = Running::start(&place.top);
        assert_eq!(about_missing_work(&server), asks);
        assert!(!server.heard.contains("may be missing"), "{}", server.heard);
        drop(server);
        assert_eq!(place.copies().len(), 1);
        let database = place.data.join("before-start/1").join(DATABASE);
        assert!(place.gives_back(&database, &log, &id, &all), "{gone}");
    }
}

/// Then the next start doesn't know of it any more if this one is refused, so it says so.
/// What this one found is told all the same.
#[test]
fn what_cant_be_written_down_is_told_all_the_same() {
    let place = Place::new();
    let (server, _, _) = at_work(&place.top);
    drop(server);
    place.takes_away(LOG);
    place.takes_away(INDEX);
    no_files_beside_the_copies(&place);

    let server = Running::start(&place.top);
    let heard = &server.heard;
    let failed = "writing down what has to be told failed: Permission denied";
    assert_eq!(heard.matches(failed).count(), 1, "{heard}");
    assert!(!heard.contains(place.top.to_str().unwrap()), "{heard}");
    assert_eq!(about_missing_work(&server).len(), 1);
}

/// It was told, and nothing but its note is left.
#[test]
fn what_stays_written_down_isnt_told_again() {
    let place = Place::new();
    let (server, _, _) = at_work(&place.top);
    drop(server);
    place.takes_away(LOG);
    place.takes_away(INDEX);
    let taken = TcpListener::bind("127.0.0.1:0").unwrap();
    let refused = Running::begin_on(&place.top, taken.local_addr().unwrap().port());
    assert_eq!(refused.ends().0, Some(1));
    let copies = place.data.join("before-start");
    let note = place.data.join(TO_TELL);
    fs::set_permissions(&copies, Permissions::from_mode(0o500)).unwrap();
    let server = Running::start(&place.top);
    let (first, was) = the_notice_about_missing_work(&server);
    let failed = "forgetting what the owner has been told failed: Permission denied";
    let heard = &server.heard;
    assert_eq!(heard.matches(failed).count(), 1, "{heard}");
    let (_, asks) = server.ask(json!("ask_list"));
    // The regular jobs have tried it again, and that isn't another line.
    server.ask_to_stop();
    let (code, said) = server.ends();
    assert_eq!(code, Some(0), "{said}");
    assert!(!said.contains("forgetting"), "{said}");
    fs::set_permissions(&copies, Permissions::from_mode(0o700)).unwrap();

    let server = Running::start(&place.top);
    let heard = &server.heard;
    let words = "An earlier start found that the newest work may be missing";
    assert_eq!(heard.matches(words).count(), 1, "{heard}");
    assert_eq!(the_notice_about_missing_work(&server), (first, was));
    let (_, now) = server.ask(json!("ask_list"));
    assert_eq!(now, asks);
    assert!(!note.exists());
    server.stops();
    let server = Running::start(&place.top);
    assert_eq!(server.ask(json!("ask_list")).1, now);
}

/// Nothing can be written beside the copies then.
fn no_files_beside_the_copies(place: &Place) {
    let copies = place.data.join("before-start");
    fs::create_dir(&copies).unwrap();
    fs::set_permissions(&copies, Permissions::from_mode(0o500)).unwrap();
}

/// Each try would keep another copy if it had saved anything before it is refused, and use up
/// the older ones. `keys.json` is written anew by every start, and first of all.
#[test]
fn a_start_that_can_write_no_files_is_refused_before_it_saves_anything() {
    let place = Place::new();
    let (server, id, all) = at_work(&place.top);
    drop(server);
    // `before-start` stays writable so the first try can keep a copy, while the data folder
    // itself refuses any new file such as `keys.json`.
    fs::create_dir(place.data.join("before-start")).unwrap();
    fs::set_permissions(&place.data, Permissions::from_mode(0o500)).unwrap();
    let before = both(&place.data);
    for _ in 0..3 {
        let (code, said) = Running::begin(&place.top).ends();
        assert_eq!(code, Some(1), "{said}");
        assert!(said.contains("can't save the file keys.json"), "{said}");
        assert!(both(&place.data) == before, "{said}");
        assert_eq!(place.copies().len(), 1, "{said}");
    }
    fs::set_permissions(&place.data, Permissions::from_mode(0o700)).unwrap();
    assert_eq!(Running::start(&place.top).said_on(&id), all);
}

/// Then nothing was cut off, so it is only for whoever looks for it.
#[test]
fn a_log_that_ends_too_early_after_an_orderly_stop_is_a_line_in_the_log() {
    let place = Place::new();
    let (id, all) = stopped_with_a_log(&place);
    let log = fs::read(place.data.join(LOG)).unwrap();
    fs::write(place.data.join(LOG), &log[..log.len() - 1]).unwrap();

    let server = Running::start(&place.top);
    assert_eq!(server.said_on(&id), all[..all.len() - 1]);
    let heard = &server.heard;
    assert_eq!(heard.matches(ENDS_TOO_EARLY).count(), 1, "{heard}");
    assert!(
        heard.contains("Nothing says that Nonlinear was cut off"),
        "{heard}"
    );
    let cut_off = |ask: &String| ask.starts_with("Nonlinear was cut off");
    assert!(!server.asks().iter().any(cut_off));
}

/// Whatever is found out later, both files can be had as they were.
#[test]
fn a_start_after_a_hard_stop_keeps_both_files() {
    let place = Place::new();
    let (server, id, all) = at_work(&place.top);
    assert_eq!(place.copies().len(), 0);
    drop(server);
    let expected = Found {
        cut_off: true,
        log: LastLog::Whole,
        copy: Some(Ok("before-start/1".into())),
        ..Found::default()
    };
    assert_eq!(place.found(), expected);
    let first = both(&place.data);
    let server = Running::start(&place.top);
    assert_eq!(server.said_on(&id), all);
    server.say(&id, "after that", 1);
    assert!(place.copies() == BTreeMap::from([(1, first.clone())]));
    drop(server);
    let second = both(&place.data);
    let _server = Running::start(&place.top);
    assert!(place.copies() == BTreeMap::from([(1, first), (2, second)]));
}

/// People swap files by hand just when Nonlinear has been cut off again and again. The copy
/// that then matters has to outlast some more of that, and starts that are refused take
/// none away, however late that is.
#[test]
fn the_newest_20_stay() {
    let place = Place::new();
    let (mut server, id, mut all) = at_work(&place.top);
    let mut goes_on = |server: Running, times| {
        let mut server = server;
        for _ in 0..times {
            all.push(format!("more {}", all.len()));
            server.say(&id, all.last().unwrap(), 1);
            drop(server);
            server = Running::start(&place.top);
        }
        server
    };
    server = goes_on(server, 12);
    let last = *place.copies().keys().max().unwrap();
    assert_eq!(last, 12);

    // The log from before the last thing that was said, which nobody sees is missing.
    let older = place.top.join("older");
    copy_folder(&place.data.join(LOG), &older);
    server.say(&id, "gone", 1);
    drop(server);
    let right = place.puts_instead(LOG, &older);
    let mix = both(&place.data);
    let server = Running::start(&place.top);
    assert!(!server.said_on(&id).contains(&"gone".to_string()));
    let server = goes_on(server, 3);
    server.say(&id, "one more", 1);
    drop(server);

    let was = place.copies();
    let taken = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = taken.local_addr().unwrap().port();
    for _ in 0..15 {
        let (code, said) = Running::begin_on(&place.top, port).ends();
        assert_eq!(code, Some(1), "{said}");
        assert!(said.contains("is already in use"), "{said}");
    }
    // The first of them has kept a copy, and the others found that it is still right.
    let now = place.copies();
    assert_eq!(now.len(), was.len() + 1);
    let database = place.takes_away(DATABASE);
    let mut damaged = fs::read(&database).unwrap();
    let middle = damaged.len() / 2;
    damaged[middle..].fill(b'?');
    fs::write(place.data.join(DATABASE), damaged).unwrap();
    for _ in 0..15 {
        let (code, said) = Running::begin(&place.top).ends();
        assert_eq!(code, Some(1), "{said}");
        assert!(said.contains("The database file is damaged"), "{said}");
    }
    assert!(place.copies() == now);
    place.takes_away(DATABASE);
    fs::rename(&database, place.data.join(DATABASE)).unwrap();

    let server = goes_on(Running::start(&place.top), 2);
    server.stops();
    let copies = place.copies();
    assert_eq!(copies.len(), 19);
    assert!(copies[&13] == mix, "the copy from the swap");
    assert!(copies[&13][1] != fs::read(&right).unwrap());
}

/// As when some of the log was in the database already and the rest is gone, or when a
/// disk loses a piece. Nobody has the database open, so not even an empty log is made.
#[test]
fn a_damaged_database_without_its_log_is_refused_and_stays_as_it_is() {
    // The first page says what kind of file it is.
    for (page, empty_log) in [(0, false), (30, false), (30, true)] {
        let place = Place::new();
        let (server, id, all) = at_work(&place.top);
        drop(server);
        let aside = [place.takes_away(LOG), place.takes_away(INDEX)];
        let database = place.data.join(DATABASE);
        let whole = fs::read(&database).unwrap();
        let mut damaged = whole.clone();
        damaged[page * 4096..(page + 1) * 4096].fill(b'?');
        fs::write(&database, damaged).unwrap();
        if empty_log {
            fs::write(place.data.join(LOG), "").unwrap();
        }
        // A start that goes on, or one that is tried again, clears this away.
        let unfinished = place.data.join("files/tmp/save-one");
        fs::create_dir_all(unfinished.parent().unwrap()).unwrap();
        fs::write(&unfinished, "half").unwrap();

        let said = place.refuses();
        assert!(said.contains("The database file is damaged"), "{said}");
        assert!(said.contains("put back what was there"), "{said}");

        if empty_log {
            place.takes_away(LOG);
        }
        fs::write(&database, whole).unwrap();
        fs::rename(&aside[0], place.data.join(LOG)).unwrap();
        let server = Running::start(&place.top);
        assert_eq!(server.said_on(&id), all, "page {page}, {empty_log}");
    }
}

#[test]
fn a_cut_off_run_is_one_line_in_the_log_and_one_notice() {
    type Before = fn(&Place);
    const LOG_GONE: &str = "the newest work may be missing";
    fn without_a_log(place: &Place) {
        place.takes_away(LOG);
        place.takes_away(INDEX);
    }
    fn no_room_for_a_copy(place: &Place) {
        fs::write(place.data.join("before-start"), "mine").unwrap();
    }
    let ways: [(Before, &[&str]); 4] = [
        (
            |_| (),
            &["The database is in order", "is in before-start/1"],
        ),
        (
            no_room_for_a_copy,
            &["The database is in order", "There is no copy"],
        ),
        (without_a_log, &[LOG_GONE, "is in before-start/1"]),
        (
            |place| {
                without_a_log(place);
                no_room_for_a_copy(place);
            },
            &[LOG_GONE, "There is no copy"],
        ),
    ];
    for (before, words) in ways {
        let place = Place::new();
        let (server, _, _) = at_work(&place.top);
        drop(server);
        before(&place);
        let server = Running::start(&place.top);
        let heard = &server.heard;
        assert_eq!(heard.matches(CUT_OFF).count(), 1, "{words:?}: {heard}");
        for words in words {
            assert_eq!(heard.matches(words).count(), 1, "{words}: {heard}");
        }
        assert!(!heard.contains(place.top.to_str().unwrap()), "{heard}");
        let mut asks = server.asks();
        asks.retain(|ask| ask.starts_with("Nonlinear was cut off"));
        assert_eq!(asks.len(), 1, "{words:?}: {asks:?}");
        let is_missing = words.contains(&LOG_GONE);
        assert_eq!(asks[0].starts_with(MAY_BE_MISSING), is_missing, "{asks:?}");

        // Another hard stop, and with that a copy. Whatever may be missing still is.
        drop(server);
        let server = Running::start(&place.top);
        assert_eq!(server.heard.matches(CUT_OFF).count(), 1, "{words:?}");
        let mut now = server.asks();
        now.retain(|ask| ask.starts_with("Nonlinear was cut off"));
        if is_missing {
            assert_eq!(now.len(), 2, "{now:?}");
            assert!(now.contains(&asks[0]), "{now:?}");
        } else {
            assert_eq!(now.len(), 1, "{words:?}: {now:?}");
        }
    }
}

/// The one notice about missing work that is open.
fn the_notice_about_missing_work(server: &Running) -> (String, i64) {
    let (_, answer) = server.ask(json!("ask_list"));
    let asks = answer["ok"].as_array().unwrap().iter();
    let asks = asks.map(|ask| {
        let said = ask["question"].as_str().unwrap().to_string();
        (said, ask["asked_at"].as_i64().unwrap())
    });
    let mut asks: Vec<_> = asks
        .filter(|(said, _)| said.starts_with(MAY_BE_MISSING))
        .collect();
    assert_eq!(asks.len(), 1, "{asks:?}");
    asks.remove(0)
}

/// Whether a notice names an earlier one from this time, with these words behind it. It names
/// the year too, if another one has begun since. The notice was written between the moment that
/// it says it is from and now.
fn names_an_earlier_one(notice: &(String, i64), at: i64, then: &str) -> bool {
    let here = |at| {
        let at = Timestamp::from_millisecond(at).unwrap();
        at.to_zoned_datetime(TimeZone::system())
    };
    let (said, is) = notice;
    let at = here(at);
    [*is, SystemClock.now()].into_iter().any(|written| {
        let form = match here(written).year() == at.year() {
            true => "on %-d %B at %H:%M",
            false => "on %-d %B %Y at %H:%M",
        };
        said.contains(&format!("It also happened {}{then}", at.strftime(form)))
    })
}

/// The notice says to look whether what was done last is there, and that is something else
/// each time.
#[test]
fn a_second_loss_is_told_while_the_first_one_is_still_open() {
    let place = Place::new();
    let (server, id, _) = at_work(&place.top);
    drop(server);
    place.takes_away(LOG);
    place.takes_away(INDEX);
    let server = Running::start(&place.top);
    let (first, was) = the_notice_about_missing_work(&server);
    for n in 0..3 {
        server.say(&id, &format!("after that {n}"), 1);
    }
    drop(server);
    place.takes_away(LOG);
    place.takes_away(INDEX);
    let server = Running::start(&place.top);
    assert_eq!(server.said_on(&id), ["early"]);
    let notice = the_notice_about_missing_work(&server);
    let (second, is) = &notice;
    assert!(*is > was, "{first}, {second}");
    let words = "This is the second time since you last closed this notice.";
    assert!(!first.contains(words), "{first}");
    assert!(!first.contains("It also happened"), "{first}");
    assert!(second.contains(words), "{second}");
    assert!(names_an_earlier_one(&notice, was, "."), "{was} {second}");
}

/// Whoever looks in with a database program after a hard stop makes the log go away, and
/// nothing is lost. What was done last is there then, so the owner closes the notice. By then
/// they have to know that it was also about another time.
#[test]
fn a_false_alarm_doesnt_hide_a_real_loss() {
    let place = Place::new();
    let (server, id, all) = at_work(&place.top);
    drop(server);
    let log = place.takes_away(LOG);
    place.takes_away(INDEX);
    let server = Running::start(&place.top);
    let (_, was) = the_notice_about_missing_work(&server);
    let since = "since then";
    server.say(&id, since, 1);
    drop(server);

    let conn = Connection::open(place.data.join(DATABASE)).unwrap();
    conn.query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
        .unwrap();
    drop(conn);
    assert!(!place.data.join(LOG).exists());
    let server = Running::start(&place.top);
    assert_eq!(server.said_on(&id).last().unwrap(), since);
    let told = the_notice_about_missing_work(&server);
    let then = ". Look for what was done last before each of them.";
    assert!(names_an_earlier_one(&told, was, then), "{was} {told:?}");
    let (notice, _) = told;
    assert!(!notice.contains("before that is there"), "{notice}");

    // With that time, the first one can still be put right.
    drop(server);
    let database = place.data.join("before-start/1").join(DATABASE);
    assert!(place.gives_back(&database, &log, &id, &all));
}

/// Also if somebody who read kept the log from being emptied.
#[test]
fn an_orderly_stop_is_never_told_as_a_cut_off_run() {
    let place = Place::new();
    let (server, id, all) = at_work(&place.top);
    let mut other = Connection::open(place.data.join(DATABASE)).unwrap();
    let reading = other.transaction().unwrap();
    reading
        .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
        .unwrap();
    server.say(&id, "nobody who reads sees this", 1);
    server.stops();
    assert!(fs::metadata(place.data.join(LOG)).unwrap().len() > 0);
    let found = place.found();
    assert_eq!((found.cut_off, found.log), (false, LastLog::Whole));

    let server = Running::start(&place.top);
    let heard = &server.heard;
    assert!(!heard.contains(CUT_OFF), "{heard}");
    // That log can be swapped like any other, so there is a copy, and it can be found.
    let words = "Nothing says that Nonlinear was cut off, but nonlinear.db-wal still had \
                 something in it. The database is in order. The database as it was before this \
                 start is in before-start/1\n";
    assert_eq!(heard.matches(words).count(), 1, "{heard}");
    let cut_off = |ask: &String| ask.starts_with("Nonlinear was cut off");
    assert!(!server.asks().iter().any(cut_off));
    assert_eq!(server.said_on(&id).len(), all.len() + 1);
    assert_eq!(place.copies().len(), 1);
    drop(reading);
}

/// A stop waits a second for `server.json` to go and no longer. On a slow disk this is said
/// instead of what would have been, also about a file that then goes after all.
const TOO_SLOW: &str = "What went wrong: The disk took too long.";

/// As long as it is there, the next start takes the run for one that was cut off, and says
/// that work may be missing. Whoever reads that finds here why.
#[test]
fn an_address_that_stays_after_a_stop_is_a_line_in_the_log() {
    for (can_be_read, why) in [(true, "Permission denied"), (false, "It can't be read.")] {
        let place = Place::new();
        let (server, id, all) = at_work(&place.top);
        let address = place.data.join(SERVER_FILE);
        if can_be_read {
            fs::set_permissions(&place.data, Permissions::from_mode(0o500)).unwrap();
        } else {
            fs::set_permissions(&address, Permissions::from_mode(0o000)).unwrap();
        }
        server.ask_to_stop();
        let (code, said) = server.ends();
        if can_be_read {
            fs::set_permissions(&place.data, Permissions::from_mode(0o700)).unwrap();
        }
        assert_eq!(code, Some(0), "{said}");
        let words = format!(
            "{SERVER_FILE} couldn't be taken away. If it stays, the next start will say \
                     that Nonlinear was cut off. What went wrong: "
        );
        assert_eq!(said.matches(&words).count(), 1, "{said}");
        assert!(said.contains(why) || said.contains(TOO_SLOW), "{said}");
        assert!(!said.contains(place.top.to_str().unwrap()), "{said}");

        // Everything is in the database. While the disk is waited for, nobody closes that,
        // and an empty log stays.
        let in_the_log = fs::metadata(place.data.join(LOG)).map_or(0, |log| log.len());
        assert_eq!(in_the_log, 0);
        let server = Running::start(&place.top);
        assert!(server.heard.contains(CUT_OFF), "{}", server.heard);
        assert_eq!(server.said_on(&id), all);
        let (code, said) = {
            server.ask_to_stop();
            server.ends()
        };
        assert_eq!(code, Some(0));
        let silent = !said.contains(SERVER_FILE);
        assert!(silent || said.contains(TOO_SLOW), "{said}");
    }
}

/// Then there is nothing that the next start could take for anything.
#[test]
fn an_address_that_is_gone_before_a_stop_is_nothing_to_say() {
    let place = Place::new();
    let (server, _, _) = at_work(&place.top);
    place.takes_away(SERVER_FILE);
    server.ask_to_stop();
    let (code, said) = server.ends();
    assert_eq!(code, Some(0), "{said}");
    let silent = !said.contains(SERVER_FILE);
    assert!(silent || said.contains(TOO_SLOW), "{said}");
    assert_eq!(place.found(), Found::default());
}

/// Whether it was cut off or not: a log that is there can be swapped, and somebody who looks
/// for the copy then finds out why there is none.
#[test]
fn a_copy_that_cant_be_made_is_a_line_in_the_log_with_the_reason() {
    for (cut_off, without_a_log) in [(false, false), (true, false), (true, true)] {
        let place = Place::new();
        let (server, id, _) = at_work(&place.top);
        let mut other = Connection::open(place.data.join(DATABASE)).unwrap();
        let reading = other.transaction().unwrap();
        reading
            .query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
            .unwrap();
        server.say(&id, "nobody who reads sees this", 1);
        if cut_off {
            drop(server);
        } else {
            server.stops();
        }
        drop(reading);
        other
            .set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true)
            .unwrap();
        drop(other);
        if without_a_log {
            place.takes_away(LOG);
            place.takes_away(INDEX);
        }
        let copies = place.data.join("before-start");
        fs::create_dir(&copies).unwrap();
        fs::set_permissions(&copies, Permissions::from_mode(0o500)).unwrap();

        let server = Running::start(&place.top);
        let heard = &server.heard;
        let failed = "copying the database before this start failed: Permission denied";
        assert_eq!(heard.matches(failed).count(), 1, "{heard}");
        assert!(!heard.contains(place.top.to_str().unwrap()), "{heard}");
        assert_eq!(heard.matches(CUT_OFF).count(), usize::from(cut_off));
        // The reason is gone, and so is the line.
        fs::set_permissions(&copies, Permissions::from_mode(0o700)).unwrap();
        drop(server);
        let server = Running::start(&place.top);
        assert!(!server.heard.contains("failed"), "{}", server.heard);
    }
}

/// The notice points to it, so whoever doesn't find it has to find out why.
#[test]
fn a_text_that_cant_be_written_is_a_line_in_the_log() {
    let place = Place::new();
    let (server, _, _) = at_work(&place.top);
    drop(server);
    // A refused start keeps copy 1 without touching the database; removing the text and
    // closing `before-start` then lets the next start reuse copy 1 and fail to write the text.
    let taken = TcpListener::bind("127.0.0.1:0").unwrap();
    let refused = Running::begin_on(&place.top, taken.local_addr().unwrap().port());
    assert_eq!(refused.ends().0, Some(1));
    let copies = place.data.join("before-start");
    fs::remove_file(copies.join("READ ME.txt")).unwrap();
    fs::set_permissions(&copies, Permissions::from_mode(0o500)).unwrap();

    let server = Running::start(&place.top);
    fs::set_permissions(&copies, Permissions::from_mode(0o700)).unwrap();
    let heard = &server.heard;
    let failed = "writing the text beside the copies failed: Permission denied";
    assert_eq!(heard.matches(failed).count(), 1, "{heard}");
    assert!(heard.contains("is in before-start/1"), "{heard}");
    assert!(!heard.contains(place.top.to_str().unwrap()), "{heard}");
}

/// The start has worked by then, and the copy is there. Only the notice is missing.
#[test]
fn a_notice_that_cant_be_saved_stops_nothing() {
    let place = Place::new();
    let (server, id, all) = at_work(&place.top);
    drop(server);
    let other = Connection::open(place.data.join(DATABASE)).unwrap();
    other
        .execute_batch(
            "CREATE TRIGGER no_notice BEFORE INSERT ON asks
             WHEN NEW.question LIKE 'Nonlinear was cut off%'
             BEGIN SELECT RAISE(ABORT, 'not this one'); END",
        )
        .unwrap();
    other
        .set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true)
        .unwrap();
    drop(other);

    let server = Running::start(&place.top);
    let heard = &server.heard;
    assert!(heard.contains("is in before-start/1"), "{heard}");
    let failed = "telling the owner failed: That change breaks one of the database's rules";
    assert_eq!(heard.matches(failed).count(), 1, "{heard}");
    assert_eq!(server.said_on(&id), all);
    assert!(!server.asks().iter().any(|ask| ask.starts_with(CUT_OFF)));
    // The first round of the regular jobs has tried it again, and that isn't a line.
    server.ask_to_stop();
    let (code, said) = server.ends();
    assert_eq!(code, Some(0));
    assert!(!said.contains("telling"), "{said}");
}

/// Copies the data folder at each step of a server, as a hard stop would leave it there:
/// whenever somebody looks at the clock, and before each line of its log.
struct AtEachStep {
    data: PathBuf,
    to: TempDir,
    copies: Mutex<usize>,
}

impl AtEachStep {
    /// Enough for the start and a few rounds of the regular jobs.
    const STEPS: usize = 15;

    fn is_one(&self) {
        let mut copies = self.copies.lock().unwrap();
        if *copies < AtEachStep::STEPS {
            copy_folder(&self.data, &self.to.path().join(copies.to_string()));
            *copies += 1;
        }
    }
}

impl Clock for AtEachStep {
    fn now(&self) -> Ms {
        self.is_one();
        SystemClock.now()
    }
}

/// Starts a server on this data folder, and stops it once there is a copy of every step.
fn at_each_step(place: &Place) -> Arc<AtEachStep> {
    let step = Arc::new(AtEachStep {
        data: place.data.clone(),
        to: TempDir::new().unwrap(),
        copies: Mutex::default(),
    });
    let home = Home::open(&place.data).unwrap();
    let store = Arc::new(Store::open(home, step.clone()).unwrap());
    let settings = Settings {
        log: {
            let step = step.clone();
            Log::new(move |_| step.is_one())
        },
        every: Duration::from_millis(20),
        ..Settings::default()
    };
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let all_steps = async {
        while *step.copies.lock().unwrap() < AtEachStep::STEPS {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    };
    let served = runtime.block_on(async {
        let listener = listen(0).await?;
        serve_until(store, listener, settings, all_steps).await
    });
    served.unwrap();
    step
}

/// Nothing is lost then, and nobody touched anything. If the owner heard all the same that
/// work may be missing, a real loss would no longer stand out.
#[test]
fn a_run_that_is_cut_off_before_it_did_anything_lacks_nothing() {
    let place = Place::new();
    let (server, _, _) = at_work(&place.top);
    server.stops();
    let step = at_each_step(&place);
    let mut said_that_it_runs = 0;
    for n in 0..AtEachStep::STEPS {
        let left = step.to.path().join(n.to_string());
        let runs = left.join(SERVER_FILE).exists();
        said_that_it_runs += usize::from(runs);
        let store = Store::open(Home::open(&left).unwrap(), Arc::new(SystemClock)).unwrap();
        let found = store.found();
        assert!(!found.is_missing_something(), "step {n}: {found:?}");
        assert_eq!((found.cut_off, &found.to_tell), (runs, &vec![]), "step {n}");
    }
    assert!((1..AtEachStep::STEPS).contains(&said_that_it_runs));
}

/// Then only the empty log says that something is missing. If anything was saved before the
/// owner has been told, the log would have something in it again, and a run that is cut off in
/// between would take the last word about the loss with it.
#[test]
fn a_loss_that_cant_be_written_down_isnt_covered_up_before_it_is_told() {
    let place = Place::new();
    let (server, _, _) = at_work(&place.top);
    drop(server);
    place.takes_away(LOG);
    place.takes_away(INDEX);
    no_files_beside_the_copies(&place);
    let step = at_each_step(&place);
    let mut times_told = 0;
    for n in 0..AtEachStep::STEPS {
        let left = step.to.path().join(n.to_string());
        let store = Store::open(Home::open(&left).unwrap(), Arc::new(SystemClock)).unwrap();
        let about = format!("SELECT count(*) FROM asks WHERE question LIKE '{MAY_BE_MISSING}%'");
        let told = store.read(|conn| Ok(conn.query_row(&about, [], |row| row.get::<_, i64>(0))?));
        let told = told.unwrap() > 0;
        times_told += usize::from(told);
        let found = store.found();
        assert!(told || found.is_missing_something(), "step {n}: {found:?}");
    }
    assert!((1..AtEachStep::STEPS).contains(&times_told));
}

/// Numbers that look random and are the same each time.
struct Chance(u64);

impl Chance {
    /// One below `end`.
    fn below(&mut self, end: u64) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        (self.0 >> 33) % end
    }

    fn sleeps_below(&mut self, ms: u64) {
        thread::sleep(Duration::from_micros(self.below(ms * 1000)));
    }
}

/// A number that somebody who runs this by hand can set.
fn number(name: &str, usual: u64) -> u64 {
    std::env::var(name).map_or(usual, |number| number.parse().unwrap())
}

/// Nobody has changed anything in these folders, so none of them may be refused, and all
/// that was answered with yes has to be there. To try it for longer: HARD_STOPS=500, and
/// another CHANCE for other moments.
#[test]
fn every_start_after_a_hard_stop_goes_on() {
    let seed = number("CHANCE", 1);
    println!("CHANCE={seed}");
    let mut chance = Chance(seed);
    let place = Place::new();
    let (server, id, mut all) = at_work(&place.top);
    drop(server);
    let (sha, snapshot) = {
        let store = Store::open(Home::open(&place.data).unwrap(), Arc::new(SystemClock)).unwrap();
        let (_, sha) = nonlinear_core::testing::chat_with_file(&store, b"only a chat");
        let made = store.back_up().unwrap();
        assert!(store.files_may_stay_longer().is_empty());
        let kept = place.data.join("backups/kept by hand");
        fs::rename(made.dir, &kept).unwrap();
        (sha, kept)
    };
    let file = Path::new("files").join(&sha[..2]).join(&sha);
    let mut found = BTreeMap::new();
    let since = Instant::now();
    let seconds = number("HARD_STOP_SECONDS", u64::MAX);
    let is_half = |name: &String| name.starts_with(".nonlinear-unfinished-");
    for round in 0..number("HARD_STOPS", 40) {
        if since.elapsed().as_secs() >= seconds {
            break;
        }
        let mut new = None;
        let when = match round % 7 {
            0 => {
                let folder = new.insert(Place::new());
                let server = Running::begin(&folder.top);
                chance.sleeps_below(150);
                server.stop_hard();
                "a first start"
            }
            1 => {
                let server = Running::begin(&place.top);
                chance.sleeps_below(250);
                server.stop_hard();
                "a start"
            }
            2 => {
                let server = Running::begin(&place.top);
                let copies = place.data.join("before-start");
                let since = Instant::now();
                while !names(&copies).iter().any(is_half)
                    && since.elapsed() < Duration::from_secs(1)
                {
                    thread::yield_now();
                }
                chance.sleeps_below(60);
                server.stop_hard();
                "the copy"
            }
            3 => {
                let server = Running::begin(&place.top).listens(&place.top).unwrap();
                let length = [1, 700, 6000][chance.below(3) as usize];
                thread::scope(|scope| {
                    let working = scope.spawn(|| {
                        let mut said = Vec::new();
                        for n in 0..200 {
                            let what = format!("round {round}, {n}");
                            let body = format!("{what} {}", "x".repeat(length));
                            let op = json!({ "comment": { "id": &id, "body": body } });
                            match server.try_to_ask(op) {
                                Ok((200, _)) => said.push(what),
                                _ => break,
                            }
                        }
                        said
                    });
                    chance.sleeps_below(500);
                    server.stop_hard();
                    all.extend(working.join().unwrap());
                });
                "work"
            }
            4 => {
                // As soon as it says that it runs, with nothing in the log from before.
                Running::start(&place.top).stops();
                let address = place.data.join(SERVER_FILE);
                let server = Running::begin(&place.top);
                let since = Instant::now();
                while !address.exists() && since.elapsed() < running::LONG {
                    thread::yield_now();
                }
                chance.sleeps_below(8);
                server.stop_hard();
                "a start after an orderly stop"
            }
            5 => {
                // With no dated backup, the next start makes one and looks at its files.
                let top = place.data.join("backups");
                for name in names(&top) {
                    if name.starts_with(|c: char| c.is_ascii_digit()) && !name.ends_with(".partial")
                    {
                        fs::rename(top.join(&name), top.join(format!("kept-{round}-{name}")))
                            .unwrap();
                    }
                }
                let server = Running::begin(&place.top).listens(&place.top).unwrap();
                chance.sleeps_below(250);
                server.stop_hard();
                "a backup"
            }
            _ => {
                let server = Running::begin(&place.top).listens(&place.top).unwrap();
                all.push(format!("round {round}"));
                server.say(&id, all.last().unwrap(), 700);
                server.ask_to_stop();
                chance.sleeps_below(60);
                server.stop_hard();
                "a stop"
            }
        };
        let which = format!("round {round}, a hard stop in {when}");
        let on = new.as_ref().unwrap_or(&place);
        // By this the app knows that a database is gone, and then it doesn't start. So whatever
        // else is there, the database has to be there before it.
        let left = what_remains(&on.data);
        let holds = |name| fs::metadata(on.data.join(name)).is_ok_and(|there| there.len() > 0);
        let has_a_database = holds("nonlinear.db");
        assert!(has_a_database || !left.is_something, "{which}: {left:?}");
        // And that a first start which has only begun a database leaves nothing beside it.
        let has_only_begun = holds("nonlinear.db-journal");
        assert!(!has_only_begun || !left.is_something, "{which}: {left:?}");
        // And that a database which has no number was never one of ours. SQLite takes back what is
        // in a journal, and only then is it known what is there.
        if new.is_some() && has_a_database && !holds("nonlinear.db-journal") {
            let copy = TempDir::new().unwrap();
            copy_folder(&on.data, &copy.path().join("data"));
            let conn = Connection::open(copy.path().join("data/nonlinear.db")).unwrap();
            let number = conn.query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0));
            assert!(number.unwrap() > 0, "{which}");
        }
        let copies = on.data.join("before-start");
        let hidden = || {
            fs::read_dir(&copies)
                .into_iter()
                .flatten()
                .map(|one| one.unwrap().file_name().into_string().unwrap())
                .filter(|name| name.starts_with('.'))
        };
        let earlier: BTreeSet<_> = hidden().collect();
        let server = Running::begin(&on.top).listens(&on.top);
        let server = server.unwrap_or_else(|| panic!("{which}: the start is refused"));
        if new.is_none() {
            let now: BTreeSet<_> = server.said_on(&id).into_iter().collect();
            let missing: Vec<_> = all.iter().filter(|one| !now.contains(*one)).collect();
            assert!(missing.is_empty(), "{which}: {missing:?} are gone");
        } else {
            assert_eq!(server.add_team("TST").0, 200, "{which}");
        }
        // Nobody took anything away, so nobody may be told that.
        assert!(!server.heard.contains("may be missing"), "{which}");
        assert_eq!(about_missing_work(&server), [] as [&str; 0], "{which}");
        // A start clears everything left unfinished. By now a backup may already be
        // reading a copy in a new folder of its own (backup_needs.rs).
        for name in hidden() {
            assert!(
                !earlier.contains(&name) && is_half(&name),
                "{which}: {name}"
            );
            let folder = copies.join(&name);
            let since = Instant::now();
            while folder.exists() {
                assert!(since.elapsed() < running::LONG, "{which}: {name} stayed");
                thread::sleep(Duration::from_millis(5));
            }
        }
        let whole = |copy: &[Vec<u8>; 2]| !copy[0].is_empty();
        assert!(on.copies().values().all(whole), "{which}");
        let told = ["is in before-start/", "There is no copy"];
        let told = told.iter().find(|words| server.heard.contains(**words));
        *found
            .entry((when, told.copied().unwrap_or("nothing")))
            .or_insert(0) += 1;
        // A hard stop too.
        drop(server);
        assert!(on.is_sound(), "{which}");
        for dir in [place.data.clone(), place.data.join("backups")] {
            assert_eq!(
                fs::read(dir.join(&file)).unwrap(),
                b"only a chat",
                "{which}"
            );
        }
    }
    // A stop can have come before an old copy was taken away. The next start that makes one
    // does it.
    let server = Running::start(&place.top);
    server.say(&id, "one more", 1);
    drop(server);
    Running::start(&place.top).stops();
    assert!(place.copies().len() <= 20);
    let into = place.top.join("restored");
    let restored = nonlinear_core::restore_into(&snapshot, &into).unwrap();
    assert!(restored.missing.is_empty());
    assert_eq!(fs::read(into.join(file)).unwrap(), b"only a chat");
    println!(
        "{} rounds. {} were answered with yes. Then a start said: {found:#?}",
        found.values().sum::<usize>(),
        all.len()
    );
}
