//! The real program, started again after a hard stop: with everything where it was, or
//! after somebody changed the files of its database meanwhile.
#![allow(clippy::unwrap_used, clippy::expect_used)]

#[path = "common/running.rs"]
mod running;

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use nonlinear_core::testing::{Bench, stands_alone};
use nonlinear_core::{CutOff, Home, Store, SystemClock};
use rusqlite::Connection;
use tempfile::TempDir;

use running::{Content, INDEX, LOG, Running, content, copy_folder};

const DATABASE: &str = "nonlinear.db";

/// A folder for a program and its data folder, which isn't there yet.
struct Place {
    _dir: TempDir,
    top: PathBuf,
    data: PathBuf,
}

impl Place {
    fn new() -> Place {
        let dir = TempDir::new().unwrap();
        // What is refused names the folder as it really is.
        let top = fs::canonicalize(dir.path()).unwrap();
        let data = top.join("data");
        Place {
            _dir: dir,
            top,
            data,
        }
    }

    /// Moves a file of the data folder out of it, under a name that nothing has yet.
    fn takes_away(&self, name: &str) -> PathBuf {
        let mut number = 1;
        let aside = loop {
            let aside = self.top.join(format!("{name}-{number}"));
            if !aside.exists() {
                break aside;
            }
            number += 1;
        };
        fs::rename(self.data.join(name), &aside).unwrap();
        aside
    }

    /// What a start finds, tried on a copy so that this folder stays as it is.
    fn found(&self) -> CutOff {
        let copy = TempDir::new().unwrap();
        let copy = copy.path().join("data");
        copy_folder(&self.data, &copy);
        let store = Store::open(Home::open(&copy).unwrap(), Arc::new(SystemClock)).unwrap();
        store.cut_off().clone()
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
        assert_eq!(place.found(), CutOff::LogGone, "{looked_into}");

        let server = Running::start(&place.top);
        assert_eq!(server.said_on(&id), all[..1], "{looked_into}");
        server.say(&id, "after that", 1);
        // There was nothing to keep a copy of that a backup wouldn't have.
        assert!(!place.data.join("before-start").exists());
        drop(server);
        let server = Running::start(&place.top);
        assert_eq!(server.said_on(&id), ["early", "after that"]);
    }
}

/// An orderly stop takes the log away itself.
#[test]
fn after_an_orderly_stop_there_is_nothing_to_say() {
    let place = Place::new();
    let (server, id, all) = at_work(&place.top);
    server.stops();
    assert!(!place.data.join(LOG).exists());
    assert_eq!(place.found(), CutOff::No);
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

/// Puts another file in the place of one of the data folder. Gives back where that is
/// now.
fn instead(place: &Place, name: &str, other: &Path) -> PathBuf {
    let aside = place.takes_away(name);
    fs::copy(other, place.data.join(name)).unwrap();
    aside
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
    let mut refused = 0;
    for (newer, stopped, all) in &stops {
        for (what, database) in [
            ("older", &older),
            ("a backup", &backup),
            ("another", &other),
        ] {
            let which = format!("{what}, {newer} newer comments");
            let mixed = Place::new();
            copy_folder(&stopped.data, &mixed.data);
            let right = instead(&mixed, DATABASE, database);
            // A start makes this again, but only once it has opened the database.
            mixed.takes_away("owner.key");
            let before = content(&mixed.data);

            let begun = Running::begin(&mixed.top);
            if let Some(server) = begun.comes_up_or_ends(&mixed.top) {
                server.stops();
                assert!(mixed.is_sound(), "{which}: it went on with a damaged one");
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
    assert!(refused > 0);
}

/// As when some of the log was in the database already and the rest is gone, or when a
/// disk loses a piece. Nobody has the database open, so not even an empty log is made.
#[test]
fn a_damaged_database_without_its_log_is_refused_and_stays_as_it_is() {
    for empty_log in [false, true] {
        let place = Place::new();
        let (server, id, all) = at_work(&place.top);
        drop(server);
        let aside = [place.takes_away(LOG), place.takes_away(INDEX)];
        let database = place.data.join(DATABASE);
        let whole = fs::read(&database).unwrap();
        let mut damaged = whole.clone();
        let middle = damaged.len() / 2 / 4096 * 4096;
        damaged[middle..middle + 4096].fill(b'?');
        fs::write(&database, damaged).unwrap();
        if empty_log {
            fs::write(place.data.join(LOG), "").unwrap();
        }

        let said = place.refuses();
        assert!(said.contains("The database file is damaged"), "{said}");
        assert!(said.contains("put back what was there"), "{said}");

        if empty_log {
            place.takes_away(LOG);
        }
        fs::write(&database, whole).unwrap();
        fs::rename(&aside[0], place.data.join(LOG)).unwrap();
        let server = Running::start(&place.top);
        assert_eq!(server.said_on(&id), all, "{empty_log}");
    }
}
