//! The text beside the copies from before a start, followed word for word: whoever does what
//! it says has everything back that was there before a file of the database was swapped.
#![allow(clippy::unwrap_used, clippy::expect_used)]

#[path = "common/running.rs"]
mod running;

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use rusqlite::Connection;
use rusqlite::types::Value;
use serde_json::json;
use tempfile::TempDir;

use running::{DATABASE, INDEX, LOG, Place, Running, copy_folder};

const TEXT: &str = include_str!("../../core/src/before_start_read_me.txt");

/// What went wrong with the files of a database.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum What {
    /// An older `nonlinear.db` was put in its place after a hard stop.
    Database,
    /// The same after an orderly stop.
    DatabaseInOrder,
    /// An older `nonlinear.db-wal` was put in its place after a hard stop.
    Log,
    /// One was put there after an orderly stop, which leaves none.
    LogInOrder,
    /// It was moved away after a hard stop, and has turned up.
    LogGone,
}

/// Where a file is taken from.
#[derive(Debug, Clone, Copy)]
enum From {
    /// The right one, which is somewhere else.
    Right,
    /// The folder in `before-start` with this number.
    Folder(u32),
}

/// A data folder in which that happened. Nonlinear was started since then, people worked,
/// it was cut off once more, and it runs again.
struct Swapped {
    place: Place,
    server: Option<Running>,
    /// Everything that was there before.
    before: BTreeSet<String>,
    /// When that happened, and when Nonlinear ran again.
    first: [SystemTime; 2],
    right: Option<PathBuf>,
    /// What an agent has had for a key all the time.
    key: String,
    /// The folders with what was moved out of the data folder.
    moved: Vec<PathBuf>,
}

/// Every row in the database and its log that people have made something of.
fn rows(folder: &Path) -> BTreeSet<String> {
    let copy = TempDir::new().unwrap();
    for name in [DATABASE, LOG] {
        if folder.join(name).exists() {
            copy_folder(&folder.join(name), &copy.path().join(name));
        }
    }
    let conn = Connection::open(copy.path().join(DATABASE)).unwrap();
    let mut all = BTreeSet::new();
    for table in ["issues", "comments", "crew", "events"] {
        let mut select = conn.prepare(&format!("SELECT * FROM {table}")).unwrap();
        let columns = select.column_count();
        let mut found = select.query([]).unwrap();
        while let Some(row) = found.next().unwrap() {
            let values = (0..columns).map(|n| row.get(n).unwrap());
            all.insert(format!("{table}: {:?}", values.collect::<Vec<Value>>()));
        }
    }
    all
}

fn add_agent(server: &Running, name: &str) {
    let agent = json!({ "name": name, "family": "one" });
    let (status, answer) = server.ask(json!({ "owner": { "add_crew": agent } }));
    assert_eq!(status, 200, "{answer}");
}

/// The key that an agent finds at the moment. The file has the names in capitals.
fn key_of(place: &Place, name: &str) -> String {
    let keys = fs::read(place.data.join("keys.json")).unwrap();
    let keys: serde_json::Value = serde_json::from_slice(&keys).unwrap();
    keys[name.to_uppercase()].as_str().unwrap().into()
}

/// The last thing that was done before the file was swapped.
const LAST: &str = "the very last";
const SINCE: &str = "since then";

impl Swapped {
    /// `cut_off` is how often Nonlinear was cut off before that without anybody touching a
    /// file. The last thing that was done is only in the log, unless it stops in order.
    fn new(what: What, cut_off: usize) -> Swapped {
        // Most wrong pairs are damaged together, and a start refuses them. How full the pages
        // are decides that, so it is tried with more and more in them.
        let mut found = (10..40).filter_map(|earlier| Swapped::with(what, cut_off, earlier));
        found.next().expect("a wrong pair that is sound")
    }

    /// The same with so many earlier comments, if the wrong pair starts then.
    fn with(what: What, cut_off: usize, earlier: usize) -> Option<Swapped> {
        let place = Place::new();
        let mut server = Running::start(&place.top);
        server.is_quiet();
        add_agent(&server, "agent-a");
        let key = key_of(&place, "agent-a");
        assert_eq!(server.add_team("TST").0, 200);
        let add_issue = |n| {
            let description = format!("d{n} ").repeat(700);
            let issue = json!({ "title": "one", "description": description });
            let made = server.ask(json!({ "create": { "issue": issue, "anyway": true } }));
            made.1["ok"].as_str().unwrap().to_string()
        };
        let issues: Vec<_> = (0..30).map(add_issue).collect();
        for n in 0..earlier {
            server.say(&issues[1], &format!("earlier {n}"), 10);
        }
        server.stops();
        let old = place.top.join("old");
        fs::create_dir(&old).unwrap();
        fs::copy(place.data.join(DATABASE), old.join(DATABASE)).unwrap();

        // What the older database doesn't have. A copy from then would be the wrong one.
        let server = Running::start(&place.top);
        add_agent(&server, "agent-b");
        for id in [&issues[3], &issues[11]] {
            let stuck = json!({ "stuck": { "id": id, "why": "it waits" } });
            assert_eq!(server.ask(stuck).0, 200);
        }
        fs::copy(place.data.join(LOG), old.join(LOG)).unwrap();
        drop(server);
        Running::start(&place.top).stops();

        let mut server = Running::start(&place.top);
        for n in 0..cut_off {
            server.say(&issues[20], &format!("before cut-off {n}"), 10);
            drop(server);
            server = Running::start(&place.top);
        }
        server.say(&issues[20], "almost the last", 10);
        if what == What::Log {
            fs::remove_file(old.join(LOG)).unwrap();
            fs::copy(place.data.join(LOG), old.join(LOG)).unwrap();
        }
        server.say(&issues[20], LAST, 10);
        match what {
            What::DatabaseInOrder | What::LogInOrder => server.stops(),
            What::Database | What::Log | What::LogGone => drop(server),
        }

        let before = rows(&place.data);
        let right = match what {
            What::Database | What::DatabaseInOrder => {
                Some(place.puts_instead(DATABASE, &old.join(DATABASE)))
            }
            What::Log => Some(place.puts_instead(LOG, &old.join(LOG))),
            What::LogInOrder => {
                fs::copy(old.join(LOG), place.data.join(LOG)).unwrap();
                None
            }
            What::LogGone => {
                let right = place.takes_away(LOG);
                // What this start says to do if the file is lost for good.
                assert_eq!(Running::begin(&place.top).ends().0, Some(1));
                place.takes_away(INDEX);
                Some(right)
            }
        };
        let swapped = SystemTime::now();
        // One that is refused later has made the folder already.
        let taken = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = taken.local_addr().unwrap().port();
        assert_eq!(Running::begin_on(&place.top, port).ends().0, Some(1));
        let server = Running::begin(&place.top).comes_up_or_ends(&place.top)?;
        let first = [swapped, SystemTime::now()];
        for id in [&issues[3], &issues[11], &issues[5]] {
            server.say(id, SINCE, 10);
        }
        drop(server);
        let server = Running::start(&place.top);
        Some(Swapped {
            place,
            server: Some(server),
            before,
            first,
            right,
            key,
            moved: Vec::new(),
        })
    }

    /// The folders in `before-start`, and when each was created.
    fn folders(&self) -> BTreeMap<u32, SystemTime> {
        let found = fs::read_dir(self.place.data.join("before-start")).unwrap();
        let folders = found.filter_map(|entry| {
            let entry = entry.unwrap();
            let number = entry.file_name().to_str().unwrap().parse().ok()?;
            Some((number, entry.metadata().unwrap().created().unwrap()))
        });
        folders.collect()
    }

    /// The first one that was created after the file was swapped, unless Nonlinear had
    /// already run again by then.
    fn first_folder(&self) -> Option<u32> {
        let [swapped, runs] = self.first;
        let mut later = self.folders().into_iter();
        let (number, created) = later.find(|(_, created)| *created >= swapped)?;
        (created <= runs).then_some(number)
    }

    /// "WHAT TO DO", step by step. Gives back whether Nonlinear starts then.
    fn does_as_told(&mut self, database: From, log: Option<From>) -> bool {
        let (top, data) = (&self.place.top, &self.place.data);
        let new = |name: &str| top.join(format!("{name}-{}", self.moved.len()));
        // 1.
        if let Some(server) = self.server.take() {
            server.stops();
        }
        // 2.
        let copies = new("copies");
        copy_folder(&data.join("before-start"), &copies);
        // 3.
        let moved = new("moved-out");
        fs::create_dir(&moved).unwrap();
        for name in [DATABASE, LOG, INDEX] {
            if data.join(name).exists() {
                fs::rename(data.join(name), moved.join(name)).unwrap();
            }
        }
        // 4.
        for (name, from) in [(DATABASE, Some(database)), (LOG, log)] {
            let from = match from {
                Some(From::Right) => self.right.clone().unwrap(),
                Some(From::Folder(number)) => copies.join(number.to_string()).join(name),
                None => continue,
            };
            if from.exists() {
                fs::copy(from, data.join(name)).unwrap();
            }
        }
        self.moved.push(moved);
        // 5.
        self.server = Running::begin(top).comes_up_or_ends(top);
        self.server.is_some()
    }

    /// What was there before and isn't any more.
    fn missing(&mut self) -> Vec<String> {
        self.server.take().unwrap().stops();
        let now = rows(&self.place.data);
        self.before.difference(&now).cloned().collect()
    }
}

#[test]
fn whoever_does_what_the_text_says_has_everything_back() {
    let all = [
        What::Database,
        What::DatabaseInOrder,
        What::Log,
        What::LogInOrder,
        What::LogGone,
    ];
    for what in all {
        let mut swapped = Swapped::new(what, 1);
        let text = swapped.place.data.join("before-start/READ ME.txt");
        assert_eq!(fs::read_to_string(text).unwrap(), TEXT);
        let folder = swapped.first_folder();
        assert_eq!(folder.is_none(), what == What::DatabaseInOrder, "{what:?}");
        let folder = folder.map(From::Folder);
        let (database, log) = match what {
            What::Database | What::DatabaseInOrder => (From::Right, folder),
            What::Log | What::LogGone => (folder.unwrap(), Some(From::Right)),
            What::LogInOrder => (folder.unwrap(), None),
        };
        assert!(swapped.does_as_told(database, log), "{what:?}");

        assert_eq!(swapped.missing(), [] as [&str; 0], "{what:?}");

        let has = |rows: BTreeSet<String>, what: &str| rows.iter().any(|row| row.contains(what));
        let now = rows(&swapped.place.data);
        assert!(!has(now, SINCE), "{what:?}: another start is mixed in");
        assert!(has(rows(&swapped.moved[0]), SINCE), "{what:?}");

        // The agent that was there all the time goes on with its key, and the other one
        // finds its own, whether that is a new one or not.
        let server = Running::start(&swapped.place.top);
        let mine = json!({ "comment": { "id": "TST-1", "body": "it goes on" } });
        for key in [swapped.key.clone(), key_of(&swapped.place, "agent-b")] {
            let (status, answer) = server.ask_with(&key, mine.clone()).unwrap();
            assert_eq!(status, 200, "{what:?}: {answer}");
        }
    }
}

/// Then they leave out what is older than the right file, and try the others in turn. Each
/// one that is wrong shows by what was done last, and that is what people look for.
#[test]
fn whoever_doesnt_know_when_it_was_finds_the_right_one_too() {
    for (what, tries) in [
        (What::Database, 4),
        (What::DatabaseInOrder, 1),
        (What::Log, 1),
        (What::LogGone, 1),
    ] {
        let mut swapped = Swapped::new(what, 2);
        let right = fs::metadata(swapped.right.as_ref().unwrap()).unwrap();
        let changed = right.modified().unwrap();
        let mut left = swapped.folders();
        left.retain(|_, created| *created >= changed);
        let left = left.into_keys().map(From::Folder);
        let to_try: Vec<_> = if matches!(what, What::Log | What::LogGone) {
            left.map(|folder| (folder, Some(From::Right))).collect()
        } else {
            let folders = left.map(|folder| (From::Right, Some(folder)));
            [(From::Right, None)].into_iter().chain(folders).collect()
        };
        let mut tried = 0;
        for (database, log) in to_try {
            tried += 1;
            if !swapped.does_as_told(database, log) {
                continue;
            }
            let missing = swapped.missing();
            if missing.is_empty() {
                break;
            }
            let last = missing.iter().any(|row| row.contains(LAST));
            assert!(last, "{what:?}, {tried}: nobody would notice {missing:?}");
        }
        assert_eq!(tried, tries, "{what:?}");
        let now = rows(&swapped.place.data);
        assert!(swapped.before.is_subset(&now), "{what:?}");
        assert!(
            rows(&swapped.moved[0])
                .iter()
                .any(|row| row.contains(SINCE))
        );
    }
}
