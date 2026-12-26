//! The real program, started again after a hard stop: with everything where it was, or
//! after somebody changed the files of its database meanwhile.
#![allow(clippy::unwrap_used, clippy::expect_used)]

#[path = "common/running.rs"]
mod running;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use nonlinear_core::testing::stands_alone;
use nonlinear_core::{CutOff, Home, Store, SystemClock};
use rusqlite::Connection;
use tempfile::TempDir;

use running::{INDEX, LOG, Running, content, copy_folder};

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
        let before = content(&self.data);
        let mut words = None;
        for _ in 0..3 {
            let (code, said) = Running::begin(&self.top).ends();
            assert_eq!(code, Some(1), "{said}");
            stands_alone(&said, self.data.to_str().unwrap());
            assert!(content(&self.data) == before, "something was changed");
            assert_eq!(*words.get_or_insert_with(|| said.clone()), said);
        }
        words.unwrap()
    }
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
