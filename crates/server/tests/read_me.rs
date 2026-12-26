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
    /// All the files of the database were moved out after a hard stop, and an older
    /// `nonlinear.db` was put in, as from a backup.
    BothMovedOut,
    /// Both were swapped for older ones after a hard stop.
    BothSwapped,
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
    /// Where each of the right files is, if it was taken out.
    right: BTreeMap<&'static str, PathBuf>,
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
            _ => drop(server),
        }

        let before = rows(&place.data);
        let swap = |name| (name, place.puts_instead(name, &old.join(name)));
        let right = match what {
            What::Database | What::DatabaseInOrder => vec![swap(DATABASE)],
            What::Log => vec![swap(LOG)],
            What::BothSwapped => vec![swap(DATABASE), swap(LOG)],
            What::LogInOrder => {
                fs::copy(old.join(LOG), place.data.join(LOG)).unwrap();
                vec![]
            }
            What::LogGone => {
                let right = place.takes_away(LOG);
                // What this start says to do if the file is lost for good.
                assert_eq!(Running::begin(&place.top).ends().0, Some(1));
                place.takes_away(INDEX);
                vec![(LOG, right)]
            }
            What::BothMovedOut => {
                place.takes_away(INDEX);
                vec![(LOG, place.takes_away(LOG)), swap(DATABASE)]
            }
        };
        let mut swapped = Swapped {
            place,
            server: None,
            before,
            first: [SystemTime::now(); 2],
            right: right.into_iter().collect(),
            key,
            moved: Vec::new(),
        };
        let others = [&issues[3], &issues[11], &issues[5]];
        swapped
            .goes_on(&others.map(String::as_str))
            .then_some(swapped)
    }

    /// Nonlinear is started after a file was swapped, people work, it is cut off once more,
    /// and it runs again. Gives back whether it can be started at all.
    fn goes_on(&mut self, issues: &[&str]) -> bool {
        let top = &self.place.top;
        let swapped = SystemTime::now();
        // One that is refused later has made the folder already.
        let taken = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = taken.local_addr().unwrap().port();
        assert_eq!(Running::begin_on(top, port).ends().0, Some(1));
        let Some(server) = Running::begin(top).comes_up_or_ends(top) else {
            return false;
        };
        self.first = [swapped, SystemTime::now()];
        for id in issues {
            server.say(id, SINCE, 10);
        }
        drop(server);
        self.server = Some(Running::start(top));
        true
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

    /// The first one that was created after the file was swapped. None if Nonlinear had
    /// already run in between.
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
                Some(From::Right) => self.right[name].clone(),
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
        What::BothMovedOut,
        What::BothSwapped,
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
            What::BothMovedOut | What::BothSwapped => (From::Right, Some(From::Right)),
            // Alone if Nonlinear had already run in between.
            What::Database | What::DatabaseInOrder => (From::Right, folder),
            What::Log | What::LogGone => (folder.unwrap(), Some(From::Right)),
            What::LogInOrder => (folder.unwrap(), None),
        };
        if what == What::LogInOrder {
            // Whoever finds it cut off can't stop it any more.
            drop(swapped.server.take());
        }
        assert!(swapped.does_as_told(database, log), "{what:?}");
        // It may say so then although everything is there.
        let asks = swapped.server.as_ref().unwrap().asks();
        let missing = |ask: &String| ask.contains("the newest work may be missing");
        let says_so = asks.iter().any(missing);
        assert_eq!(says_so, what == What::LogInOrder, "{what:?}: {asks:?}");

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

/// It was put right once, with the text. The folder from back then is still there, and it is
/// the first one that was ever created after a swap.
#[test]
fn whoever_counts_from_the_last_time_has_everything_back_after_a_second_one() {
    let mut swapped = Swapped::new(What::Database, 1);
    let first = swapped.first_folder().unwrap();
    let old = swapped.place.top.join("old").join(DATABASE);
    assert!(swapped.does_as_told(From::Right, Some(From::Folder(first))));
    assert_eq!(swapped.missing(), [] as [&str; 0]);

    // Most wrong pairs don't start, so it is tried with more and more in the log.
    let place = swapped.place.top.clone();
    let mut again = false;
    for n in 0..30 {
        let server = Running::start(&place);
        server.say("TST-21", &format!("weeks later {n}"), 10);
        server.say("TST-21", LAST, 10);
        drop(server);
        swapped.before = rows(&swapped.place.data);
        let right = swapped.place.puts_instead(DATABASE, &old);
        swapped.right = BTreeMap::from([(DATABASE, right.clone())]);
        if swapped.goes_on(&["TST-4", "TST-12"]) {
            again = true;
            break;
        }
        swapped.place.takes_away(DATABASE);
        fs::rename(right, swapped.place.data.join(DATABASE)).unwrap();
    }
    assert!(again, "a wrong pair that is sound");

    let second = swapped.first_folder().unwrap();
    assert!(second > first, "{second}, {first}");
    // The one from back then doesn't have what was done since.
    let wrong = swapped.does_as_told(From::Right, Some(From::Folder(first)));
    assert!(!wrong || !swapped.missing().is_empty());
    assert!(swapped.does_as_told(From::Right, Some(From::Folder(second))));
    assert_eq!(swapped.missing(), [] as [&str; 0]);
}

/// The row about `nonlinear.db` says to take the log from the folder. If Nonlinear stopped
/// in order before the swap, the first folder is from a later start, and its log has only what
/// was done since.
#[test]
fn a_log_from_a_later_start_would_lose_something() {
    let mut swapped = Swapped::new(What::DatabaseInOrder, 1);
    assert_eq!(swapped.first_folder(), None);
    let (later, _) = swapped.folders().pop_last().unwrap();
    let log = format!("before-start/{later}/{LOG}");
    assert!(swapped.place.data.join(log).exists());
    let wrong = swapped.does_as_told(From::Right, Some(From::Folder(later)));
    assert!(!wrong || !swapped.missing().is_empty());
    assert!(swapped.does_as_told(From::Right, None));
    assert_eq!(swapped.missing(), [] as [&str; 0]);
}

/// All that this run saved was in the log, so the database was still the one that a copy from
/// before the run has. People go by the date, and that one would be too old.
#[test]
fn the_right_folder_is_there_even_if_the_database_didnt_change() {
    let place = Place::new();
    let mut server = Running::start(&place.top);
    server.is_quiet();
    let id = server.add_issue();
    drop(server);
    // Whoever looks in with a database program puts the log into the database.
    let conn = Connection::open(place.data.join(DATABASE)).unwrap();
    conn.query_row("SELECT count(*) FROM teams", [], |_| Ok(()))
        .unwrap();
    drop(conn);
    let server = Running::start(&place.top);
    assert!(place.data.join("before-start/1").exists());
    server.say(&id, LAST, 10);
    drop(server);
    let before = rows(&place.data);
    let right = place.takes_away(LOG);
    place.takes_away(INDEX);
    let mut swapped = Swapped {
        place,
        server: None,
        before,
        first: [SystemTime::now(); 2],
        right: BTreeMap::from([(LOG, right)]),
        key: String::new(),
        moved: Vec::new(),
    };
    assert!(swapped.goes_on(&[&id]));
    let folder = From::Folder(swapped.first_folder().unwrap());
    assert!(swapped.does_as_told(folder, Some(From::Right)));
    assert_eq!(swapped.missing(), [] as [&str; 0]);
}

/// Then they leave out what is older than the right file, unless the dates say nothing, and
/// try the others in turn. Each one that is wrong shows by what was done last, or in the
/// days before: a database that is too old for the right log looks whole at its end.
#[test]
fn whoever_doesnt_know_when_it_was_finds_the_right_one_too() {
    for (what, has_dates, tries) in [
        (What::Database, true, 4),
        (What::DatabaseInOrder, true, 1),
        (What::Log, true, 1),
        (What::LogGone, true, 1),
        (What::Database, false, 5),
        (What::Log, false, 2),
        (What::LogGone, false, 2),
    ] {
        let mut swapped = Swapped::new(what, 2);
        let right = fs::metadata(swapped.right.values().next().unwrap()).unwrap();
        let changed = right.modified().unwrap();
        let mut left = swapped.folders();
        left.retain(|_, created| *created >= changed || !has_dates);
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
            let shows = |row: &String| [LAST, "AGENT-B"].iter().any(|one| row.contains(one));
            let noticed = missing.iter().any(shows);
            assert!(
                noticed,
                "{what:?}, {tried}: nobody would notice {missing:?}"
            );
        }
        assert_eq!(tried, tries, "{what:?}, {has_dates}");
        let now = rows(&swapped.place.data);
        assert!(swapped.before.is_subset(&now), "{what:?}");
        assert!(
            rows(&swapped.moved[0])
                .iter()
                .any(|row| row.contains(SINCE))
        );
    }
}
