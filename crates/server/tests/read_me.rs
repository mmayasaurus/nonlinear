//! The text beside the copies from before a start, followed word for word: whoever does what
//! it says has everything back that was there before a file of the database was swapped.
#![allow(clippy::unwrap_used, clippy::expect_used)]

#[path = "common/running.rs"]
mod running;

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::SystemTime;

use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{Home, Store, SystemClock};
use rusqlite::Connection;
use rusqlite::types::Value;
use serde_json::json;
use tempfile::TempDir;

use running::{DATABASE, INDEX, LOG, Place, Running, content, copy_folder};

const TEXT: &str = include_str!("../../core/src/before_start_read_me.txt");

/// Creation time of a file or folder, falling back to modified time on Linux disks without
/// birth time (such as tmpfs).
fn created_of(about: &fs::Metadata) -> SystemTime {
    match about.created() {
        Ok(time) => time,
        Err(error) if error.kind() == std::io::ErrorKind::Unsupported => about.modified().unwrap(),
        Err(error) => panic!("reading creation time failed: {error}"),
    }
}

/// What a test follows has to be in the text, wherever its lines end.
fn says(words: &str) {
    let text = TEXT.split_whitespace().collect::<Vec<_>>().join(" ");
    assert!(text.contains(words), "it no longer says: {words}");
}

/// What went wrong with the files of a database.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum What {
    /// An older `nonlinear.db` was put in its place after a hard stop.
    Database,
    /// The same, and there couldn't be a copy.
    DatabaseWithoutACopy,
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
    /// The newest one in `backups` from before the file was swapped.
    Backup,
    /// What was moved out of the data folder first.
    MovedOut,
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

/// Work that an older database doesn't have: another agent, and two issues with another
/// priority. What searches go by must stay as it is meanwhile, and so must every index that
/// later comments leave alone, such as the one of stuck issues. If only a part of that is in
/// a pair, SQLite finds it damaged, and more in the log doesn't put that right.
fn works_after_the_older_one(
    server: &Running,
    agent: &str,
    issues: [&str; 2],
    [from, to]: [u8; 2],
) {
    add_agent(server, agent);
    for id in issues {
        let change = json!({ "field": "priority", "from": from, "to": to });
        let edit = json!({ "edit": [{ "what": { "issue": id }, "changes": [change] }] });
        let (status, answer) = server.ask(edit);
        assert_eq!(status, 200, "{answer}");
    }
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
    /// A folder to which nothing has happened yet that somebody has to put right.
    fn now(place: Place) -> Swapped {
        Swapped {
            before: rows(&place.data),
            place,
            server: None,
            first: [SystemTime::now(); 2],
            right: BTreeMap::new(),
            key: String::new(),
            moved: Vec::new(),
        }
    }

    /// What a start says that is refused, on one line.
    fn is_refused(&self) -> String {
        let (code, said) = Running::begin(&self.place.top).ends();
        assert_eq!(code, Some(1), "{said}");
        said.split_whitespace().collect::<Vec<_>>().join(" ")
    }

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
        let two = [issues[3].as_str(), &issues[11]];
        works_after_the_older_one(&server, "agent-b", two, [0, 2]);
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
            What::DatabaseWithoutACopy => {
                place.takes_away("before-start");
                fs::write(place.data.join("before-start"), "mine").unwrap();
                vec![swap(DATABASE)]
            }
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
            Some((number, created_of(&entry.metadata().unwrap())))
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

    /// By when it was created, because the time in its name is UTC.
    fn newest_backup(&self) -> PathBuf {
        let backups = fs::read_dir(self.place.data.join("backups")).unwrap();
        let backups = backups.map(|entry| {
            let entry = entry.unwrap();
            (created_of(&entry.metadata().unwrap()), entry.path())
        });
        // The attached files of all backups lie beside them.
        let backups = backups.filter(|(_, path)| !path.ends_with("files"));
        let before = backups.filter(|(created, _)| *created < self.first[0]);
        before.max().unwrap().1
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
        for name in [DATABASE, LOG, INDEX, nonlinear_wire::STOP_FILE] {
            if data.join(name).exists() {
                fs::rename(data.join(name), moved.join(name)).unwrap();
            }
        }
        // 4.
        for (name, from) in [(DATABASE, Some(database)), (LOG, log)] {
            let from = match from {
                Some(From::Right) => self.right[name].clone(),
                Some(From::Folder(number)) => copies.join(number.to_string()).join(name),
                Some(From::Backup) => self.newest_backup().join(name),
                Some(From::MovedOut) => self.moved[0].join(name),
                None => continue,
            };
            if from.exists() {
                fs::copy(&from, data.join(name)).unwrap();
            }
            // Whoever copies all of a folder has this one too, and doesn't have to care.
            let hidden = from.with_file_name(".made-by-nonlinear");
            if hidden.exists() {
                fs::copy(hidden, data.join(".made-by-nonlinear")).unwrap();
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

    /// Tries these folders in the order that the text says, until nothing seems to be missing.
    /// By then nothing may be. Gives back which one that was, or none if
    /// `nonlinear.db` was right alone.
    fn goes_by_trying(&mut self, mut folders: Vec<u32>) -> Option<u32> {
        says(
            "If that file is nonlinear.db, try it alone first, and then with each folder that is \
             left, from the lowest number up. If it is nonlinear.db-wal, try from the highest \
             number down.",
        );
        says("if something is missing that was there before. Look for what was done last.");
        let is_the_log = self.right.contains_key(LOG);
        folders.sort_unstable();
        let to_try: Vec<_> = if is_the_log {
            folders.into_iter().rev().map(Some).collect()
        } else {
            let folders = folders.into_iter().map(Some);
            [None].into_iter().chain(folders).collect()
        };
        for number in to_try {
            let folder = number.map(From::Folder);
            let starts = match folder {
                Some(folder) if is_the_log => self.does_as_told(folder, Some(From::Right)),
                _ => self.does_as_told(From::Right, folder),
            };
            if !starts {
                continue;
            }
            let missing = self.missing();
            if missing.iter().any(|row| row.contains(LAST)) {
                continue;
            }
            assert_eq!(missing, [] as [&str; 0], "{number:?}: nobody would notice");
            let since = rows(&self.moved[0]);
            assert!(since.iter().any(|row| row.contains(SINCE)));
            return number;
        }
        panic!("the right one wasn't among them");
    }
}

#[test]
fn whoever_does_what_the_text_says_has_everything_back() {
    says("If you still have both right files from the same moment, you don't need any of the");
    says("Copy those two at step 4.");
    says("If it starts, first look whether anything is missing in it.");
    says("If not, leave everything as it is.");
    says("or if Nonlinear had already run between the swap and the date of the folder: the");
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
            // What stands before all the rest.
            What::BothMovedOut | What::BothSwapped => (From::Right, Some(From::Right)),
            // Alone if Nonlinear had already run in between.
            What::Database | What::DatabaseInOrder | What::DatabaseWithoutACopy => {
                (From::Right, folder)
            }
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

/// Whoever moves the files of a database that is in use loses work. The app can be there without
/// a window, and beside a server that has the folder. It needs a while to end, and it can come
/// back by itself with the Mac. That the menu really has these words is a rule of the app's own
/// tests.
#[test]
fn the_text_says_how_to_stop_nonlinear_wherever_it_runs() {
    let in_this_order = [
        "1. Stop Nonlinear.",
        "It can run in two ways, also in both at once, so look for both:",
        "As the app, maybe without a window.",
        "Click its icon in the menu bar, which looks like an N, and choose \"Quit Nonlinear\".",
        "If you can't see the icon, Control-click Nonlinear in the Dock, and choose \"Quit\".",
        "If it asks first, choose \"Quit\".",
        "Then wait until the icon is gone, and until a Control-click in the Dock no longer shows \"Quit\".",
        "That can take half a minute.",
        "As nonlinear-server in a Terminal window. Press Control-C there, and wait until it has ended.",
        "If you find neither, restart the Mac.",
        "Look for both again a few minutes later: if Nonlinear has come back by itself, quit it as above before you go on.",
        "If Nonlinear says work may be missing, check the last messages in your chats too.",
        "If the last words of a chat couldn't be saved, these copies won't have them either.",
        "Close any other program that has the database open, even if the file has since been replaced.",
        "2. If you need a folder from here",
        "Leave the folder \"chats\" where it is. A new chat never takes a folder it finds there.",
        "A fresh backup leaves chat folders alone, even if the trash was being emptied.",
        "5. Start Nonlinear.",
    ];
    let text = TEXT.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut rest = text.as_str();
    for words in in_this_order {
        let after = rest.split_once(words);
        (_, rest) = after.unwrap_or_else(|| panic!("not there, or too early: {words}"));
    }
}

/// Everything that is there since the swap goes away with it. So whoever sees that this was
/// more than what they lost can have it back.
#[test]
fn whoever_undoes_it_has_everything_since_then_again() {
    says("This takes Nonlinear back to the moment that the files are from.");
    says("What was done since then won't be in it any more.");
    says("If Nonlinear starts, and that is more than what you lost, leave everything as it is.");
    says("Keep what you moved out, each time.");
    says("To undo this, do the same steps with the files that you moved out first.");
    says("If you moved out the folder \"files\" too, change it back in the same way.");
    // The older database doesn't know what the newer one needs of the attached files.
    says("Don’t empty Trash in Nonlinear until you’re sure you want to keep the restored data.");
    says(
        "The attached files are all in the one folder \"files\", whichever nonlinear.db is beside",
    );
    says("One that you remove for good now can be missing later, if you go back to what you");
    for what in [What::LogGone, What::LogInOrder] {
        let mut swapped = Swapped::new(what, 1);
        // Cut off, so some of the newest work is only in the log that is moved out.
        drop(swapped.server.take());
        let since = rows(&swapped.place.data);
        assert!(since.iter().any(|row| row.contains(SINCE)), "{what:?}");
        let folder = From::Folder(swapped.first_folder().unwrap());
        let log = swapped.right.contains_key(LOG).then_some(From::Right);
        // Once more, as with another folder. What was moved out first is still the right one.
        for _ in 0..2 {
            assert!(swapped.does_as_told(folder, log), "{what:?}");
            let now = swapped.place.data.join(DATABASE);
            assert!(now.exists(), "{what:?}");
        }
        assert_eq!(swapped.missing(), [] as [&str; 0], "{what:?}");
        assert!(!since.is_subset(&rows(&swapped.place.data)), "{what:?}");

        assert!(swapped.does_as_told(From::MovedOut, Some(From::MovedOut)));
        swapped.server.take().unwrap().stops();
        assert!(since.is_subset(&rows(&swapped.place.data)), "{what:?}");
    }
}

/// A start without a log makes no folder. So after a backup was put in by hand while Nonlinear
/// was stopped in order, there are only folders from before that.
#[test]
fn without_a_folder_from_after_the_swap_the_database_goes_back_alone() {
    says("But if there is no folder from after the swap, or if");
    let place = Place::new();
    let mut server = Running::start(&place.top);
    server.is_quiet();
    let id = server.add_issue();
    let before = SystemTime::now();
    server.say(&id, "in the older folder", 10);
    drop(server);
    let server = Running::start(&place.top);
    server.say(&id, LAST, 10);
    server.stops();
    let was = rows(&place.data);
    let mut swapped = Swapped {
        place,
        server: None,
        before: was,
        first: [before; 2],
        right: BTreeMap::new(),
        key: String::new(),
        moved: Vec::new(),
    };
    let backup = swapped.newest_backup().join(DATABASE);
    let right = swapped.place.puts_instead(DATABASE, &backup);
    swapped.first = [SystemTime::now(); 2];
    swapped.right = BTreeMap::from([(DATABASE, right)]);
    for team in ["NEW", "NEWER"] {
        let server = Running::start(&swapped.place.top);
        assert_eq!(server.add_team(team).0, 200);
        server.stops();
    }
    assert_eq!(swapped.first_folder(), None);
    let (older, _) = swapped.folders().pop_last().unwrap();

    let starts = swapped.does_as_told(From::Right, Some(From::Folder(older)));
    assert!(!starts || !swapped.missing().is_empty());
    assert!(swapped.does_as_told(From::Right, None));
    assert_eq!(swapped.missing(), [] as [&str; 0]);
}

/// Then the log was used up, and nothing has what was only in there. The right file alone has
/// everything from before that run.
#[test]
fn without_a_copy_the_notice_says_what_to_do_with_the_right_database() {
    let mut swapped = Swapped::new(What::DatabaseWithoutACopy, 1);
    let asks = swapped.server.as_ref().unwrap().asks();
    let words = "If somebody swapped nonlinear.db, something is missing, and the right one turns \
                 up, stop Nonlinear, move nonlinear.db, nonlinear.db-wal, nonlinear.db-shm and stopped out \
                 of the data folder, keep them, and put the right nonlinear.db there alone.";
    assert!(asks.iter().any(|ask| ask.contains(words)), "{asks:?}");
    assert!(swapped.does_as_told(From::Right, None));
    let missing = swapped.missing();
    assert!(!missing.iter().any(|row| row.contains("AGENT-B")));
    let now = rows(&swapped.place.data);
    assert!(!now.iter().any(|row| row.contains(SINCE)));
}

/// It was put right once, with the text. The folder from back then is still there, and it is
/// the first one that was ever created after a swap.
#[test]
fn a_second_time_counts_from_when_that_file_was_taken_away() {
    says("count from when the file that you have was taken away");
    let mut swapped = Swapped::new(What::Database, 1);
    let first = swapped.first_folder().unwrap();
    assert!(swapped.does_as_told(From::Right, Some(From::Folder(first))));
    assert_eq!(swapped.missing(), [] as [&str; 0]);

    // How full the pages are decides whether a wrong pair starts. So each try has an older
    // database of its own, and more in the log than the one before.
    let place = swapped.place.top.clone();
    let old = place.join("weeks later.db");
    let mut again = false;
    for n in 0..30 {
        Running::start(&place).stops();
        fs::copy(swapped.place.data.join(DATABASE), &old).unwrap();
        let server = Running::start(&place);
        let agent = format!("agent-c{n}");
        let mut priority = [2, 4];
        priority.rotate_left(n % 2);
        works_after_the_older_one(&server, &agent, ["TST-4", "TST-12"], priority);
        server.stops();
        let server = Running::start(&place);
        for more in 0..=n {
            server.say("TST-21", &format!("weeks later {more}"), 10);
        }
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
    let missing = swapped.missing();
    assert!(
        missing.iter().any(|row| row.contains("AGENT-C")),
        "{missing:?}"
    );

    let second = swapped.first_folder().unwrap();
    assert!(second > first, "{second}, {first}");
    // The one from back then doesn't have what was done since.
    let wrong = swapped.does_as_told(From::Right, Some(From::Folder(first)));
    assert!(!wrong || !swapped.missing().is_empty());
    assert!(swapped.does_as_told(From::Right, Some(From::Folder(second))));
    assert_eq!(swapped.missing(), [] as [&str; 0]);
}

/// The log got lost twice, and nobody put anything right in between. The one that has turned up
/// is the second one.
#[test]
fn a_log_that_was_lost_after_another_one_needs_its_own_folder() {
    let mut swapped = Swapped::new(What::LogGone, 0);
    let first = swapped.first_folder().unwrap();
    // By then there has been an orderly stop, so the second log begins after that.
    swapped.server.take().unwrap().stops();
    let server = Running::start(&swapped.place.top);
    server.say("TST-21", "weeks later", 10);
    server.say("TST-21", LAST, 10);
    drop(server);
    swapped.before = rows(&swapped.place.data);
    let right = swapped.place.takes_away(LOG);
    swapped.place.takes_away(INDEX);
    swapped.right = BTreeMap::from([(LOG, right)]);
    assert!(swapped.goes_on(&["TST-4", "TST-12"]));

    let second = swapped.first_folder().unwrap();
    assert!(second > first, "{second}, {first}");
    let wrong = swapped.does_as_told(From::Folder(first), Some(From::Right));
    assert!(!wrong || !swapped.missing().is_empty());
    assert!(swapped.does_as_told(From::Folder(second), Some(From::Right)));
    assert_eq!(swapped.missing(), [] as [&str; 0]);
}

/// A backup can be an hour old, and the newest folder is from the last start after a cut-off.
#[test]
fn if_the_database_was_written_over_a_folder_can_have_more_than_a_backup() {
    says("Take nonlinear.db from the newest backup that was created before that, alone.");
    says(
        "Or take what is in the newest folder in here that was created before that, if it is newer.",
    );
    let place = Place::new();
    let mut server = Running::start(&place.top);
    server.is_quiet();
    let id = server.add_issue();
    server.say(&id, "this morning", 10);
    drop(server);
    let server = Running::start(&place.top);
    server.say(&id, LAST, 10);
    drop(server);
    let mut swapped = Swapped::now(place);
    let older = swapped.newest_backup();
    swapped.place.takes_away(DATABASE);
    fs::copy(older.join(DATABASE), swapped.place.data.join(DATABASE)).unwrap();
    let (newest, created) = swapped.folders().pop_last().unwrap();
    assert!(created > created_of(&fs::metadata(&older).unwrap()));

    let has = |swapped: &mut Swapped| {
        swapped.server.take().unwrap().stops();
        let now = rows(&swapped.place.data);
        ["this morning", LAST].map(|what| now.iter().any(|row| row.contains(what)))
    };
    assert!(swapped.does_as_told(From::Backup, None));
    assert_eq!(has(&mut swapped), [false, false]);
    let folder = From::Folder(newest);
    assert!(swapped.does_as_told(folder, Some(folder)));
    assert_eq!(has(&mut swapped), [true, false]);
}

/// Half of the database is written over, as by a bad disk.
fn damages(place: &Place) {
    let database = place.data.join(DATABASE);
    let mut damaged = fs::read(&database).unwrap();
    let middle = damaged.len() / 2;
    damaged[middle..].fill(b'?');
    fs::write(database, damaged).unwrap();
}

fn loses(place: &Place) {
    place.takes_away(DATABASE);
}

impl Place {
    /// Moves the database, its logs and its stop file together to another place.
    fn moves_the_database_out(&self) -> PathBuf {
        let kept = self.top.join("kept");
        fs::create_dir(&kept).unwrap();
        for entry in fs::read_dir(&self.data).unwrap() {
            let name = entry.unwrap().file_name().into_string().unwrap();
            if name.starts_with("nonlinear.db") || name == nonlinear_wire::STOP_FILE {
                fs::rename(self.data.join(&name), kept.join(name)).unwrap();
            }
        }
        kept
    }
}

/// Then nobody can look whether anything is missing. What it says itself comes first, and it
/// has to be enough: this goes by the words that are really there.
#[test]
fn whoever_is_refused_gets_on_with_the_words_of_the_refusal() {
    says("If Nonlinear doesn't start, do what it says.");
    says("If it sends you here, go straight to WHAT TO DO.");
    let at_work = || {
        let place = Place::new();
        let mut server = Running::start(&place.top);
        server.is_quiet();
        let id = server.add_issue();
        for when in ["yesterday", "this morning"] {
            server.say(&id, when, 10);
            drop(server);
            server = Running::start(&place.top);
        }
        for n in 0..30 {
            server.say(&id, &format!("today {n}"), 3000);
        }
        server.say(&id, LAST, 10);
        drop(server);
        Swapped::now(place)
    };

    // Somebody put a backup beside the log, and still has the right file.
    for goes_wrong in [damages, loses] {
        let mut swapped = at_work();
        let right = swapped.place.top.join("right");
        fs::copy(swapped.place.data.join(DATABASE), &right).unwrap();
        goes_wrong(&swapped.place);
        let said = swapped.is_refused();
        let first = [
            "put back what was there, then start",
            "Put nonlinear.db back, then try",
        ];
        let first = first.iter().find_map(|words| said.find(words)).unwrap();
        assert!(first < said.find("gone for good").unwrap(), "{said}");
        fs::copy(&right, swapped.place.data.join(DATABASE)).unwrap();
        swapped.server = Some(Running::start(&swapped.place.top));
        assert_eq!(swapped.missing(), [] as [&str; 0], "{said}");
    }

    // Nobody swapped anything, or the right file is gone for good.
    says(
        "Look whether it is there. If it is, you're done. If Nonlinear sent you here, what came \
         after that is gone, and no older folder has it.",
    );
    for goes_wrong in [damages, loses] {
        let mut swapped = at_work();
        goes_wrong(&swapped.place);
        let said = swapped.is_refused();
        let (_, then) = said.split_once("gone for good, ").expect(&said);
        let last = "compare creation times. Backup names use UTC. Use the latest available copy: \
                    the contents of the newest folder in before-start or nonlinear.db from the \
                    newest backup in backups. WHAT TO DO in before-start/READ ME.txt says how.";
        assert!(then.starts_with(last), "{said}");
        let copies = swapped.place.data.join("before-start");
        assert!(copies.join("READ ME.txt").exists());
        let has = |folder: &Path| {
            let rows = rows(folder);
            ["yesterday", "this morning", LAST].map(|when| rows.iter().any(|r| r.contains(when)))
        };
        let folders: Vec<_> = swapped.folders().into_keys().collect();
        let in_each = folders.iter().map(|n| has(&copies.join(n.to_string())));
        let in_each: Vec<_> = in_each.collect();
        assert_eq!(in_each, [[true, false, false], [true, true, false]]);
        let backup = fs::metadata(swapped.newest_backup()).unwrap();
        let (newest, created) = swapped.folders().pop_last().unwrap();
        assert!(created > created_of(&backup), "{said}");
        let folder = From::Folder(newest);
        assert!(swapped.does_as_told(folder, Some(folder)), "{said}");
        swapped.server.take().unwrap().stops();
        assert_eq!(has(&swapped.place.data), [true, true, false], "{said}");
    }
}

/// Attaches one, while no server runs.
fn attaches_a_file(place: &Place, issue: &str) {
    let home = Home::open(&place.data).unwrap();
    let store = Store::open(home, Arc::new(SystemClock)).unwrap();
    let mut from = &b"some text"[..];
    let (sha, _) = store.save_blob(&owner_ctx(), &mut from).unwrap();
    let attached = store.attach(&owner_ctx(), issue, "notes.txt", &sha);
    attached.unwrap();
}

/// A backup alone has no attached files in it, and the text sends people to the backups.
#[test]
fn attached_files_that_are_gone_are_beside_the_backups() {
    says(
        "If you took nonlinear.db from a backup, Nonlinear shows the time of the last change in \
         that backup. All claims have ended. Each agent must sign on again before resuming work. \
         Memory and rule files are off in chats. Ask before saving memories is set to Always. \
         To change these settings, open Settings > Chats and memory > Memory and rule files. \
         Project permissions are reset to “Ask me before anything”. \
         If an attached file is missing after that, look into the folder \"backups\": the folder \
         \"files\" in there has the attached files.",
    );
    says("whose name begins with nonlinear-backup-");
    says("The next backup looks for missing files there and puts back good copies.");
    let place = Place::new();
    let mut server = Running::start(&place.top);
    server.is_quiet();
    let id = server.add_issue();
    server.stops();
    attaches_a_file(&place, &id);
    place.takes_away("backups");
    let mut server = Running::start(&place.top);
    server.is_quiet();
    server.stops();
    let files = content(&place.takes_away("files"));
    assert_eq!(files.len(), 1);
    says(
        "and keep it: what was attached after that backup may be only in there. Copy the one from \
         \"backups\", or from the second folder, into its place, and start Nonlinear again.",
    );
    copy_folder(&place.data.join("backups/files"), &place.data.join("files"));
    assert_eq!(content(&place.data.join("files")), files);
    says(
        "With a nonlinear.db from a folder in here, Nonlinear goes on without a notice as if \
         nothing had happened since then: agents that you have retired can be back, what you \
         removed for good can be there again, and a new issue can get an ID that another one had.",
    );
    // A copy from before a start can be newer than every backup, and so can the files that are there.
    says(
        "If you took nonlinear.db from a folder in here, do that only if the folder \"files\" is gone \
         from the data folder, or empty. If it isn't, leave it where it is: it may have newer files \
         that no backup has.",
    );
}

/// Nothing is left but the second backup folder, as when the Mac is gone.
#[test]
fn a_backup_in_a_new_folder_has_everything_that_was_in_it() {
    says("go to IN A NEW FOLDER at the end.");
    let old = Place::new();
    let second = old.top.join("second");
    fs::create_dir(&second).unwrap();
    let mut server = Running::start(&old.top);
    server.is_quiet();
    let id = server.add_issue();
    let choose =
        json!({ "owner": { "set_second_backup_folder": { "from": null, "folder": second } } });
    assert_eq!(server.ask(choose).0, 200);
    server.say(&id, "the last before the backup", 10);
    server.stops();
    attaches_a_file(&old, &id);
    let sha = {
        let store = Store::open(Home::open(&old.data).unwrap(), Arc::new(SystemClock)).unwrap();
        nonlinear_core::testing::chat_with_file(&store, b"from the chat").1
    };
    // Without one, the next start makes a backup right away.
    old.takes_away("backups");
    let mut server = Running::start(&old.top);
    server.is_quiet();
    server.say(&id, "after the backup", 10);
    server.stops();

    says("in the folder whose name begins with nonlinear-backup-.");
    let backups = fs::read_dir(&second)
        .unwrap()
        .map(|one| one.unwrap().path());
    let backups = backups.filter(|path| {
        let name = path.file_name().unwrap().to_str().unwrap();
        name.starts_with("nonlinear-backup-")
    });
    let mut backups: Vec<_> = backups.collect();
    assert_eq!(backups.len(), 1);
    // One from another year, and one that was chosen last and has no backup yet.
    for day in ["2020-01-01", "9999-01-01"] {
        backups.push(second.join(format!("nonlinear-backup-{day}T00-00-00Z-0123abcd")));
        fs::create_dir(backups.last().unwrap()).unwrap();
    }
    fs::create_dir(backups[1].join("2020-01-01T00-00-00Z")).unwrap();
    says(
        "If there are several folders, use the newest one that contains a backup. The name gives \
         the creation time. Folders without a time are older. Each backup folder is named for the \
         time it was created.",
    );
    let year = |name: &str| {
        name.split_once('-')
            .is_some_and(|(year, _)| year.parse::<u32>().is_ok())
    };
    let names = |folder: &Path| -> Vec<String> {
        let all = fs::read_dir(folder).unwrap().map(|one| one.unwrap());
        let names = all.map(|one| one.file_name().into_string().unwrap());
        names.collect()
    };
    // On the new Mac somebody has begun with nothing first, and chosen that folder there.
    let begun = Place::new();
    let mut server = Running::start(&begun.top);
    server.is_quiet();
    server.stops();
    let of_nothing = second.join("nonlinear-backup-9998-01-01T00-00-00Z-0123abcd");
    copy_folder(&begun.data.join("backups"), &of_nothing);
    let latest = |folder: &Path| {
        let mut all = names(folder);
        all.retain(|name| year(name) && !name.ends_with(".partial"));
        folder.join(all.into_iter().max().unwrap())
    };
    let empty = Place::new();
    fs::create_dir(&empty.data).unwrap();
    fs::copy(
        latest(&of_nothing).join(DATABASE),
        empty.data.join(DATABASE),
    )
    .unwrap();
    let server = Running::start(&empty.top);
    let (status, _) = server.ask(json!({ "comments": { "id": id } }));
    assert_eq!(status, 404);
    drop(server);
    says(
        "If issues are missing, try the previous backup or an older folder. The database may have \
         been empty when the backup was made.",
    );
    backups.retain(|folder| names(folder).iter().any(|name| year(name)));
    let backups = backups.into_iter().max().unwrap();
    // Whoever has only this folder finds the steps in it.
    let steps = fs::read_to_string(backups.join("READ ME.txt")).unwrap();
    let (_, section) = TEXT.split_once("IN A NEW FOLDER\n\n").unwrap();
    assert!(steps.ends_with(section), "{steps}");
    // One that was cut off, and is later than every whole one.
    let cut_off = backups.join("9999-01-01T00-00-00Z.partial");
    fs::create_dir(&cut_off).unwrap();
    fs::write(cut_off.join(DATABASE), "half of it").unwrap();
    let before = content(&backups);
    says("Sort the folders by name. The last one starting with a year is the newest.");
    says("Skip folders ending in .partial. Those backups are incomplete.");
    let newest = latest(&backups);

    let new = Place::new();
    says("Then make a new, empty folder that is called Nonlinear.");
    fs::create_dir(&new.data).unwrap();
    says("Copy nonlinear.db from the newest backup into the new folder. Nothing else from that");
    fs::copy(newest.join(DATABASE), new.data.join(DATABASE)).unwrap();
    says(
        "Find the \"files\" folder next to the backups. Copy the entire folder into the new data \
          folder.",
    );
    copy_folder(&backups.join("files"), &new.data.join("files"));
    says("5. Start Nonlinear and check for your issues.");
    says("Open an attached file.");
    let mut server = Running::start(&new.top);
    server.is_quiet();
    says("what was done after that isn't in it.");
    assert_eq!(server.said_on(&id), ["the last before the backup"]);
    says("6. If Nonlinear reports that the second backup folder is missing, select it again.");
    let asks = server.asks();
    let says_so = |ask: &String| ask.starts_with("There's no second backup folder yet");
    assert!(asks.iter().any(says_so), "{asks:?}");
    says("Nonlinear shows the time of the last change in that backup.");
    let from_when = "put back from a backup. The latest change was ";
    assert!(asks.iter().any(|ask| ask.contains(from_when)), "{asks:?}");
    server.stops();
    let home = Home::open(&new.data).unwrap();
    let store = Store::open(home, Arc::new(SystemClock)).unwrap();
    let file = store.attached_file(1, None).unwrap();
    assert_eq!(file.name, "notes.txt");
    let kept = store.blob_path(&file.sha).unwrap();
    assert_eq!(fs::read(kept).unwrap(), b"some text");
    assert_eq!(
        fs::read(store.blob_path(&sha).unwrap()).unwrap(),
        b"from the chat"
    );
    says("Leave the backups where they are.");
    assert_eq!(content(&backups), before);
}

/// Whoever has lost the Mac doesn't have that text, but can read this one.
#[test]
fn the_page_of_the_project_says_the_same_about_a_new_folder() {
    let page = include_str!("../../../README.md");
    let page = page.split_whitespace().collect::<Vec<_>>().join(" ");
    let page = page.replace('`', "").to_lowercase();
    let text = TEXT.split_whitespace().collect::<Vec<_>>().join(" ");
    let text = text.replace('"', "").to_lowercase();
    for both in [
        "~/library/application support",
        "in the folder whose name begins with nonlinear-backup-",
        "if there are several folders, use the newest one that contains a backup. the name gives \
         the creation time. folders without a time are older.",
        "sort the folders by name. the last one starting with a year is the newest.",
        "skip folders ending in .partial. those backups are incomplete.",
        "make a new, empty folder",
        "if issues are missing, try the previous backup or an older folder. the database may have \
         been empty when the backup was made.",
        "find the files folder next to the backups. copy the entire folder into the new data folder.",
        "it also contains chat files.",
        "reports that the second backup folder is missing, select it again.",
        "leave the backups where they are.",
    ] {
        assert!(page.contains(both), "the page no longer says: {both}");
        assert!(text.contains(both), "the text no longer says: {both}");
    }
    assert!(page.contains("copy nonlinear.db from the newest backup into the new folder."));
}

/// There are no copies, so one sentence is all the help there is. It is about two folders with
/// a `nonlinear.db` in each, and has to say each time which one it means.
#[test]
fn without_copies_the_refusal_alone_leads_to_the_newest_backup() {
    for goes_wrong in [damages, loses] {
        let place = Place::new();
        let mut server = Running::start(&place.top);
        server.is_quiet();
        let id = server.add_issue();
        server.say(&id, "this morning", 10);
        server.stops();
        attaches_a_file(&place, &id);
        // There would only be another one after an hour.
        place.takes_away("backups");
        let mut server = Running::start(&place.top);
        server.is_quiet();
        // What was attached was in a log, so this start has kept a copy. Here is nobody who has one.
        place.takes_away("before-start");
        for n in 0..30 {
            server.say(&id, &format!("today {n}"), 3000);
        }
        server.say(&id, LAST, 10);
        drop(server);
        let files = content(&place.takes_away("files"));
        let swapped = Swapped::now(place);
        goes_wrong(&swapped.place);

        let said = swapped.is_refused();
        let (_, mut then) = said.split_once("gone for good, ").expect(&said);
        let data = &swapped.place.data;
        assert!(!data.join("before-start").exists());
        let mut goes_on_with = |words: &str| {
            then = then
                .strip_prefix(words)
                .unwrap_or_else(|| panic!("{words}: {said}"));
        };
        goes_on_with(
            "restore the newest backup in the folder \"backups\" in Nonlinear's data folder: ",
        );
        let backup = swapped.newest_backup();
        goes_on_with(
            "move every file whose name begins with nonlinear.db from the data folder itself to \
             another place, keep them, ",
        );
        let kept = swapped.place.moves_the_database_out();
        goes_on_with("and copy nonlinear.db from that backup into the data folder. ");
        fs::copy(backup.join("nonlinear.db"), data.join("nonlinear.db")).unwrap();
        goes_on_with(
            "If the folder \"files\" is gone from the data folder too, copy the one in \"backups\" \
             as well: it has the attached files. ",
        );
        copy_folder(&data.join("backups/files"), &data.join("files"));

        let server = Running::start(&swapped.place.top);
        assert_eq!(server.said_on(&id), ["this morning"], "{said}");
        assert_eq!(content(&data.join("files")), files, "{said}");
        // The newest work is still in what was moved away.
        assert!(fs::metadata(kept.join(LOG)).unwrap().len() > 90_000);
    }
}

/// Then nothing on this Mac has the work any more but the files that are there. The last
/// sentence has to be true too: whoever starts Nonlinear after that finds it empty.
#[test]
fn with_nothing_to_go_back_to_the_refusal_says_what_is_left() {
    for (goes_wrong, has_a_second) in [
        (damages as fn(&Place), false),
        (loses, false),
        (damages, true),
        (loses, true),
    ] {
        let place = Place::new();
        let mut server = Running::start(&place.top);
        server.is_quiet();
        let id = server.add_issue();
        add_agent(&server, "agent-a");
        server.say(&id, "this morning", 10);
        let second = place.top.join("second");
        if has_a_second {
            fs::create_dir(&second).unwrap();
            let choose = json!({ "owner": { "set_second_backup_folder": { "from": null, "folder": second } } });
            assert_eq!(server.ask(choose).0, 200);
        }
        server.stops();
        attaches_a_file(&place, &id);
        // There would only be another one after an hour.
        place.takes_away("backups");
        let mut server = Running::start(&place.top);
        server.is_quiet();
        // What was attached was in a log, so this start has kept a copy. Here is nobody who has one.
        place.takes_away("before-start");
        for n in 0..30 {
            server.say(&id, &format!("today {n}"), 3000);
        }
        drop(server);
        place.takes_away("backups");
        let files = content(&place.takes_away("files"));
        goes_wrong(&place);

        let (code, said) = Running::begin(&place.top).ends();
        assert_eq!(code, Some(1), "{said}");
        let said = said.split_whitespace().collect::<Vec<_>>().join(" ");
        let words = "gone for good, Nonlinear couldn't find a backup or a database copy saved \
                     before startup. Move every file whose name begins with nonlinear.db out of \
                     the data folder. Keep those files. They may be the only copies of your work. \
                     If you chose a second backup folder, look there for the folder whose name \
                     begins with nonlinear-backup-. Copy nonlinear.db from the newest backup there \
                     into the data folder. If the data folder has no \"files\" folder, copy that \
                     too. It contains the attachments. If you never chose a second backup folder, \
                     Nonlinear can only start over with an empty database, without issues or \
                     agents. ";
        assert!(said.contains(words), "{said}");
        let kept = place.moves_the_database_out();
        if has_a_second {
            let own = one_in(&second);
            let name = own.file_name().unwrap().to_str().unwrap();
            assert!(name.starts_with("nonlinear-backup-"), "{name}");
            let backups = fs::read_dir(&own)
                .unwrap()
                .map(|entry| entry.unwrap().path());
            let newest = backups.filter(|path| path.join(DATABASE).exists()).max();
            fs::copy(newest.unwrap().join(DATABASE), place.data.join(DATABASE)).unwrap();
            copy_folder(&own.join("files"), &place.data.join("files"));
        }
        let server = Running::start(&place.top);
        if has_a_second {
            assert_eq!(server.said_on(&id), ["this morning"], "{said}");
            assert_eq!(content(&place.data.join("files")), files, "{said}");
        } else {
            let (status, answer) = server.ask(json!({ "comments": { "id": id } }));
            assert_eq!(status, 404, "{answer}");
            let keys = fs::read_to_string(place.data.join("keys.json")).unwrap();
            assert!(!keys.contains("AGENT-A"), "{said}");
        }
        assert!(fs::metadata(kept.join(LOG)).unwrap().len() > 90_000);
    }
}

/// The only thing in a folder.
fn one_in(folder: &Path) -> PathBuf {
    let mut all = fs::read_dir(folder).unwrap();
    let one = all.next().unwrap().unwrap().path();
    assert!(all.next().is_none(), "{folder:?}");
    one
}

/// Nothing has what was only in that log. But the database from the folder has everything from
/// before the last orderly stop, and a backup can be older.
#[test]
fn if_the_log_was_written_over_the_folder_has_more_than_a_backup() {
    says(
        "If it was nonlinear.db-wal that was written over, try nonlinear.db from the right folder \
         in here too, alone. Take whichever has more.",
    );
    let mut swapped = Swapped::new(What::Log, 1);
    let folder = swapped.first_folder().unwrap();
    assert!(swapped.does_as_told(From::Folder(folder), None));
    let missing = swapped.missing();
    assert!(!missing.is_empty());
    assert!(!missing.iter().any(|row| row.contains("AGENT-B")));
    assert!(swapped.does_as_told(From::Backup, None));
    assert!(swapped.missing().len() > missing.len());
    // So they go back to the first one.
    assert!(swapped.does_as_told(From::Folder(folder), None));
    assert_eq!(swapped.missing(), missing);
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

/// Then they leave out what is older than the right file, and try the others in turn. Each one
/// that is wrong shows: Nonlinear doesn't start, or what was done last is missing.
#[test]
fn whoever_doesnt_know_when_it_was_finds_the_right_one_too() {
    says("Leave out the folders that were created before the right file was last changed.");
    for what in [
        What::Database,
        What::DatabaseInOrder,
        What::Log,
        What::LogGone,
    ] {
        let mut swapped = Swapped::new(what, 2);
        let right = fs::metadata(swapped.right.values().next().unwrap()).unwrap();
        let changed = right.modified().unwrap();
        let mut left = swapped.folders();
        left.retain(|_, created| *created >= changed);
        swapped.goes_by_trying(left.into_keys().collect());
    }
}

/// With the right log a folder that is too old can look whole: what was done last is in the
/// log, and what is missing is from days ago. One that is too new mostly doesn't start, or it
/// lacks nothing. So whoever begins with the newest one never gets to one that is too old,
/// even if the dates are lost.
#[test]
fn with_the_right_log_nobody_gets_to_a_folder_that_is_too_old() {
    for what in [What::Log, What::LogGone] {
        // How full the pages are decides whether the one that is too old starts.
        let looks_whole = (10..40).any(|earlier| {
            let Some(mut swapped) = Swapped::with(what, 0, earlier) else {
                return false;
            };
            let right = swapped.first_folder().unwrap();
            let folders: Vec<_> = swapped.folders().into_keys().collect();
            assert_eq!(folders, [right - 1, right, right + 1], "{what:?}");
            let stops_at = swapped.goes_by_trying(folders).unwrap();
            assert!(stops_at >= right, "{what:?}: {stops_at}");

            if !swapped.does_as_told(From::Folder(right - 1), Some(From::Right)) {
                return false;
            }
            let missing = swapped.missing();
            assert!(!missing.is_empty(), "{what:?}");
            !missing.iter().any(|row| row.contains(LAST))
        });
        assert!(looks_whole, "{what:?}: the order would make no difference");
    }
}

#[test]
fn the_copies_of_work_folders_stay_in_place() {
    says("Leave the folder \"states\" in place.");
    says("When Nonlinear starts, it clears unfinished copies in states/files/tmp.");
    // `the_next_start_takes_away_what_a_hard_end_has_left` in `copies.rs` holds this.
    says("It also clears what it made in the folder \"scratch\" for a moment.");
    says("Whatever else is in there stays.");
}
