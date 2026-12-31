//! Looking into a backup: a copy of it in a window and a server of its own, in which nothing
//! can be changed, which no program finds, and which goes again with its window.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeMap;
use std::fs::{self, Permissions};
use std::net::TcpStream;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use common::open::{Got, Open, Sender, open, until, until_it_answers};
use nonlinear_core::Snapshot;
use nonlinear_server::{Answers, AskedOfMac, Opened, StandIn};
use nonlinear_wire::{CopyKind, SERVER_FILE, ServerFile};
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};

const ONLY_LOOKED_AT: &str = "Backup previews are read-only.";

/// A backup of one issue with a file on it.
fn backed_up(s: &Open) -> Snapshot {
    let id = s.issue("one");
    s.attach(&id, "a.txt", b"in a file");
    s.clock.advance(61_000);
    s.store.back_up().unwrap()
}

fn look_inside(s: &Open, snapshot: &Snapshot) -> Got {
    s.asks(&json!({ "look_inside": { "backup": snapshot.dir } }))
}

/// A backup that is open to look into: the window that the Mac was asked for, and the
/// folder of the copy.
fn looked_into(s: &Open) -> (Opened, PathBuf) {
    let snapshot = backed_up(s);
    assert_eq!(look_inside(s, &snapshot).ok(), Value::Null);
    let copy = s.desk.windows_of_copies().pop().expect("a window");
    assert_eq!(copy.of, snapshot.at);
    let folder = folders_beside(s).pop().expect("a folder");
    (copy, folder)
}

/// The folders of copies beside the data folder.
fn folders_beside(s: &Open) -> Vec<PathBuf> {
    let above = s.store.dir().parent().unwrap();
    let mut found: Vec<PathBuf> = fs::read_dir(above)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .filter(|path| path != s.store.dir())
        .collect();
    found.sort();
    found
}

/// The page in the window of a copy.
fn page(copy: &Opened) -> Sender<'_> {
    Sender::page_of(copy)
}

fn answers(port: u16) -> bool {
    TcpStream::connect(("127.0.0.1", port)).is_ok()
}

/// Every file below a folder, with what is in it.
fn all_in(folder: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    common::open::files_in(folder).into_iter().collect()
}

fn count(folder: &Path, what: &str) -> i64 {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY;
    let conn = Connection::open_with_flags(folder.join("nonlinear.db"), flags).unwrap();
    conn.query_row(&format!("SELECT count(*) FROM {what}"), [], |row| {
        row.get(0)
    })
    .unwrap()
}

#[test]
fn looking_inside_opens_a_copy_in_a_window_of_its_own_and_the_backup_stays_as_it_is() {
    let s = open();
    let snapshot = backed_up(&s);
    // What came after the backup isn't in it.
    s.issue("two");
    let before = all_in(&s.store.dir().join("backups"));
    assert!(before.len() >= 2, "{}", before.len());

    assert_eq!(look_inside(&s, &snapshot).ok(), Value::Null);
    let asked = s.desk.asked();
    let copy = s.desk.windows_of_copies().pop().expect("a window");
    let (port, of) = (copy.port, snapshot.at);
    assert_eq!(asked, [AskedOfMac::LookInside { port, of }]);
    assert_ne!(port, s.port);
    assert_ne!(copy.key, s.key);
    assert!(copy.key.starts_with("nlw_"));

    let page = page(&copy);
    let basics = page.asks(&json!("basics")).ok();
    assert_eq!(basics["copy"], json!(CopyKind::Backup { of }));
    let rows = page.asks(&json!({ "rows": { "these": ["TST-1", "TST-2"] } }));
    let rows = rows.ok();
    let titles: Vec<&str> = rows["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["title"].as_str().unwrap())
        .collect();
    assert_eq!(titles, ["one"]);
    // A file in it can be had, too.
    let file = page.asks(&json!({ "show_in_finder": { "id": 1, "version": null } }));
    assert_eq!(file.ok(), Value::Null);
    let shown = s.desk.asked().pop().unwrap();
    let AskedOfMac::ShowInFinder { path } = shown else {
        panic!("{shown:?}");
    };
    assert_eq!(fs::read(&path).unwrap(), b"in a file");
    let folder = folders_beside(&s).pop().unwrap();
    assert!(
        path.starts_with(folder.join("copies")),
        "{}",
        path.display()
    );

    // The backup itself, and the files that all backups share, byte by byte.
    assert_eq!(all_in(&s.store.dir().join("backups")), before);
}

#[test]
fn nothing_in_a_backup_that_is_looked_into_can_be_changed() {
    let s = open();
    let (copy, folder) = looked_into(&s);
    let page = page(&copy);
    let events = count(&folder, "events");
    let issues = count(&folder, "issues");
    for op in [
        json!({ "create": { "issue": { "title": "new", "team": "TST" } } }),
        json!({ "comment": { "id": "TST-1", "body": "said" } }),
        json!({ "claim": { "id": "TST-1", "anyway": false, "with": [] } }),
        json!({ "owner": { "add_team": { "prefix": "NEW", "name": "New" } } }),
        json!({ "owner": "back_up_now" }),
        json!({ "owner": { "set_second_backup_folder": { "from": null, "folder": null } } }),
        json!({ "window": { "set_pref": { "key": "theme", "value": "dark" } } }),
        json!({ "window": "link_non" }),
        json!({ "window": { "at_login": { "on": true } } }),
        json!({ "window": { "sign_in": { "to": "github" } } }),
        // Not a backup of a backup either.
        json!({ "window": { "look_inside": { "backup": "/somewhere" } } }),
    ] {
        let why = page.call(&op).refused(403);
        assert!(why.starts_with(ONLY_LOOKED_AT), "{op}: {why}");
    }
    page.asks(&json!("non_link")).refused(400);
    // Another window would show the same address in the Nonlinear of every day.
    let why = page.asks(&json!({ "new_window": { "address": "/issues/TST-1" } }));
    let why = why.refused(400);
    assert!(
        why.starts_with("Backup previews use a single window"),
        "{why}"
    );
    assert_eq!(count(&folder, "events"), events);
    assert_eq!(count(&folder, "issues"), issues);
    // No regular job changes it either, and no backup of it is made.
    assert!(!folder.join("backups").exists());
    assert!(!folder.join("before-start").exists());
    assert_eq!(s.desk.asked().len(), 1, "only the window was asked for");
}

#[test]
fn no_agent_and_no_program_gets_into_a_backup_that_is_looked_into() {
    let s = open();
    let (copy, folder) = looked_into(&s);
    // Nothing in the folder says where it listens, and there is no key in a file.
    assert_eq!(ServerFile::read(&folder), None);
    for name in [SERVER_FILE, "owner.key", "read.key", "keys.json"] {
        assert!(!folder.join(name).exists(), "{name}");
    }
    assert!(!folder.starts_with(s.store.dir()));
    // The agent's key is in the copy's database, as in the backup. It opens nothing there.
    let keys = [s.crew_key(), s.owner_key(), s.reader_key(), s.key.clone()];
    for key in &keys {
        for is_page in [false, true] {
            let sender = Sender {
                port: copy.port,
                key,
                is_page,
            };
            for line in ["POST /v1/call", "GET /v1/changes?at=0", "GET /v1/blobs/00"] {
                let got = sender.send(line, b"{}");
                assert_eq!(got.status, 401, "{line}: {}", got.all());
            }
        }
    }
    // And the key of that window opens nothing in the Nonlinear of every day.
    let elsewhere = Sender {
        port: s.port,
        key: &copy.key,
        is_page: true,
    };
    assert_eq!(elsewhere.asks(&json!("basics")).status, 401);
    // A program with that key isn't the window either.
    let program = Sender {
        port: copy.port,
        key: &copy.key,
        is_page: false,
    };
    assert_eq!(
        program.asks(&json!("basics")).ok()["copy"]["backup"]["of"],
        json!(copy.of)
    );
}

#[test]
fn closing_the_window_ends_its_server_and_takes_its_folder_away() {
    let s = open();
    let (copy, folder) = looked_into(&s);
    assert!(folder.join("nonlinear.db").exists());
    assert!(answers(copy.port));

    // As when the owner presses "Close" in the bar.
    assert_eq!(page(&copy).asks(&json!("close_copy")).ok(), Value::Null);
    let port = copy.port;
    until("the Mac to be asked", || {
        s.desk.asked().pop() == Some(AskedOfMac::CloseCopy { port })
    });
    until("the folder to go", || !folder.exists());
    until_it_answers("its server to end", || !answers(copy.port));
    assert_eq!(folders_beside(&s), [] as [PathBuf; 0]);
    assert_eq!(s.desk.windows_of_copies().len(), 0);
    // The everyday one goes on.
    assert_eq!(s.asks(&json!("basics")).status, 200);

    // And the same when the window goes in any other way.
    let snapshot = s.store.snapshots().unwrap().remove(0);
    assert_eq!(look_inside(&s, &snapshot).ok(), Value::Null);
    let copy = s.desk.windows_of_copies().pop().unwrap();
    let folder = folders_beside(&s).pop().unwrap();
    s.desk.close_window_of(copy.port);
    until("the folder to go", || !folder.exists());
    until_it_answers("its server to end", || !answers(copy.port));
}

#[test]
fn what_the_owner_changed_in_copies_stays_and_the_window_says_where_it_is() {
    let s = open();
    let (copy, folder) = looked_into(&s);
    let page = page(&copy);
    let copies = folder.join("copies");
    let none = json!({ "folder": copies, "files": 0, "others": 0 });
    assert_eq!(page.asks(&json!("kept_in_copies")).ok(), none);

    // A copy of an attachment that nobody touched is Nonlinear's, and doesn't count.
    let shown = page.asks(&json!({ "show_in_finder": { "id": 1, "version": null } }));
    assert_eq!(shown.ok(), Value::Null);
    let Some(AskedOfMac::ShowInFinder { path }) = s.desk.asked().pop() else {
        panic!("no file was shown");
    };
    assert_eq!(page.asks(&json!("kept_in_copies")).ok(), none);

    // The owner changes it, and unpacks something beside it.
    fs::set_permissions(&path, Permissions::from_mode(0o600)).unwrap();
    fs::write(&path, "changed by the owner").unwrap();
    fs::create_dir(copies.join("unpacked")).unwrap();
    fs::write(copies.join("unpacked/b.txt"), "theirs").unwrap();
    let kept = json!({ "folder": copies, "files": 2, "others": 0 });
    assert_eq!(page.asks(&json!("kept_in_copies")).ok(), kept);
    assert_eq!(page.asks(&json!("show_kept_copies")).ok(), Value::Null);
    assert_eq!(
        s.desk.asked().pop(),
        Some(AskedOfMac::ShowInFinder {
            path: copies.clone()
        })
    );

    s.desk.close_window_of(copy.port);
    until("the copy of the database to go", || {
        !folder.join("nonlinear.db").exists() && !folder.join(".opened-by-nonlinear").exists()
    });
    until_it_answers("its server to end", || !answers(copy.port));
    until("the log to say so", || {
        let lines = s.lines.all();
        lines.iter().any(|line| line.contains("Its folder stays"))
    });
    let left: Vec<PathBuf> = all_in(&folder).into_keys().collect();
    assert_eq!(left, [path.clone(), copies.join("unpacked/b.txt")]);
    assert_eq!(fs::read(&path).unwrap(), b"changed by the owner");
    // No path in the log.
    let lines = s.lines.all().join("\n");
    assert!(!lines.contains(folder.to_str().unwrap()), "{lines}");
    // It is the owner's now: the next look gets a folder of its own, and leaves this one.
    let snapshot = s.store.snapshots().unwrap().remove(0);
    assert_eq!(look_inside(&s, &snapshot).ok(), Value::Null);
    assert_eq!(folders_beside(&s).len(), 2);
    assert_eq!(fs::read(&path).unwrap(), b"changed by the owner");
}

/// What the owner puts into the folder of the copy, and not into `copies`, keeps the folder
/// too. The window is told how much that is before it closes, and the log says it after.
#[test]
fn what_the_owner_put_beside_copies_keeps_the_folder_and_the_window_is_told() {
    let s = open();
    let (copy, folder) = looked_into(&s);
    let page = page(&copy);
    let copies = folder.join("copies");
    // As Nonlinear made it and uses it, nothing in it is anybody else's.
    let none = json!({ "folder": copies, "files": 0, "others": 0 });
    assert_eq!(page.asks(&json!("kept_in_copies")).ok(), none);

    fs::write(folder.join("notes.txt"), "mine").unwrap();
    fs::create_dir(folder.join("more")).unwrap();
    fs::write(folder.join("more/a.txt"), "mine too").unwrap();
    fs::write(folder.join("files/owner.txt"), "mine").unwrap();
    fs::write(folder.join("files/tmp/mine"), "mine").unwrap();
    // The last answer named no folder to keep. The page cannot show one on its own.
    page.asks(&json!("show_kept_copies")).refused(400);
    let kept = json!({ "folder": copies, "files": 0, "others": 4 });
    assert_eq!(page.asks(&json!("kept_in_copies")).ok(), kept);
    assert_eq!(page.asks(&json!("show_kept_copies")).ok(), Value::Null);
    assert_eq!(
        s.desk.asked().pop(),
        Some(AskedOfMac::ShowInFinder {
            path: folder.clone()
        })
    );

    s.desk.close_window_of(copy.port);
    until("the copy of the database to go", || {
        !folder.join("nonlinear.db").exists() && !folder.join(".opened-by-nonlinear").exists()
    });
    until("the log to say so", || {
        let lines = s.lines.all();
        lines.iter().any(|line| {
            line.contains("Its folder stays")
                && line.contains("4 things beside \"copies\"")
                && line.contains("0 files in \"copies\"")
        })
    });
    let left: Vec<PathBuf> = all_in(&folder).into_keys().collect();
    assert_eq!(
        left,
        [
            folder.join("files/owner.txt"),
            folder.join("files/tmp/mine"),
            folder.join("more/a.txt"),
            folder.join("notes.txt")
        ]
    );
}

/// The server of the copy is told what the server of every day was told: here, where iCloud
/// Drive is. It never looks anywhere else for it.
#[test]
fn the_server_of_a_copy_is_told_what_the_everyday_one_was_told() {
    let cloud_of = |copy: &Opened| page(copy).asks(&json!("backups")).ok()["cloud"].clone();
    // Told nothing: not known, and nobody looks into the home folder for it.
    let s = open();
    let (copy, _) = looked_into(&s);
    assert_eq!(cloud_of(&copy), json!("unknown"));
    drop(s);
    // Told a folder: the copy says the same of it as the everyday one.
    let dir = tempfile::TempDir::new().unwrap();
    let cloud = dir.path().canonicalize().unwrap().join("cloud");
    fs::create_dir(&cloud).unwrap();
    let known = cloud.clone();
    let s = Open::with(move |settings| settings.cloud = Some(known));
    let (copy, _) = looked_into(&s);
    assert_eq!(cloud_of(&copy), json!({ "on": cloud }));
    assert_eq!(
        s.asks(&json!("backups")).ok()["cloud"],
        json!({ "on": cloud })
    );
}

/// After a hard stop, a copy of an attached file that Nonlinear itself made in the copy for
/// another program, and that nobody touched, is Nonlinear's still. It goes with the rest,
/// as it does when the window is closed in order.
#[test]
fn a_copy_of_a_file_that_nobody_touched_doesnt_keep_what_a_hard_stop_left() {
    let s = open();
    let (copy, folder) = looked_into(&s);
    let shown = page(&copy).asks(&json!({ "show_in_finder": { "id": 1, "version": null } }));
    assert_eq!(shown.ok(), Value::Null);
    let Some(AskedOfMac::ShowInFinder { path }) = s.desk.asked().pop() else {
        panic!("no file was shown");
    };
    // The same in a copy that no server has: that is what a hard stop leaves.
    let snapshot = s.store.snapshots().unwrap().remove(0);
    let left = s.store.open_backup(&snapshot.dir).unwrap().folder;
    let inside = path.strip_prefix(&folder).unwrap();
    fs::create_dir_all(left.join(inside).parent().unwrap()).unwrap();
    fs::copy(&path, left.join(inside)).unwrap();
    // And one in which the owner changed that file.
    let kept = s.store.open_backup(&snapshot.dir).unwrap().folder;
    fs::create_dir_all(kept.join(inside).parent().unwrap()).unwrap();
    fs::write(kept.join(inside), "changed by the owner").unwrap();

    let desk = Arc::new(StandIn::default());
    let s = Open::at(
        s.leave(),
        "data",
        CopyKind::Test,
        desk.clone(),
        desk,
        |_| (),
    );
    until("what was left to go", || !left.exists());
    until("the other one to be the owner's", || {
        !kept.join("nonlinear.db").exists() && !kept.join(".opened-by-nonlinear").exists()
    });
    assert_eq!(
        fs::read(kept.join(inside)).unwrap(),
        b"changed by the owner"
    );
    assert_eq!(s.asks(&json!("basics")).status, 200);
}

#[test]
fn only_one_backup_is_looked_into_at_a_time() {
    let s = open();
    let (copy, folder) = looked_into(&s);
    let snapshot = s.store.snapshots().unwrap().remove(0);
    let why = look_inside(&s, &snapshot).refused(429);
    assert!(
        why.starts_with("Only one backup preview can be open"),
        "{why}"
    );
    assert_eq!(folders_beside(&s), std::slice::from_ref(&folder));
    assert_eq!(s.desk.windows_of_copies().len(), 1);

    // The next one waits until the last one is gone.
    s.desk.close_window_of(copy.port);
    assert_eq!(look_inside(&s, &snapshot).ok(), Value::Null);
    assert!(!folder.exists());
    assert_eq!(folders_beside(&s).len(), 1);
}

#[test]
fn only_a_backup_of_this_data_folder_is_looked_into() {
    let s = open();
    let snapshot = backed_up(&s);
    let database = snapshot.dir.join("nonlinear.db");
    for backup in [s.store.dir(), &database, Path::new("/"), Path::new("")] {
        let why = s.asks(&json!({ "look_inside": { "backup": backup } }));
        let why = why.refused(404);
        assert!(
            why.starts_with("That backup isn't in Nonlinear's data folder"),
            "{why}"
        );
    }
    assert_eq!(folders_beside(&s), [] as [PathBuf; 0]);
    assert_eq!(s.desk.asked(), []);
    // And it is free for one that is.
    assert_eq!(look_inside(&s, &snapshot).ok(), Value::Null);
}

#[test]
fn a_window_that_cant_be_opened_leaves_nothing_behind() {
    let s = open();
    let snapshot = backed_up(&s);
    s.desk.prepare(Answers {
        fails: Some("The Mac has no room for another window.".into()),
        ..Answers::default()
    });
    let why = look_inside(&s, &snapshot).refused(502);
    assert_eq!(why, "The Mac has no room for another window.");
    until("the folder to go", || folders_beside(&s).is_empty());
    s.desk.prepare(Answers::default());
    assert_eq!(look_inside(&s, &snapshot).ok(), Value::Null);
}

#[test]
fn when_nonlinear_stops_the_backup_that_is_looked_into_closes_too() {
    let mut s = open();
    let (copy, folder) = looked_into(&s);
    s.stop();
    assert!(!folder.exists());
    assert!(!answers(copy.port));
    let port = copy.port;
    assert_eq!(s.desk.asked().pop(), Some(AskedOfMac::CloseCopy { port }));
    assert_eq!(s.desk.windows_of_copies().len(), 0);
}

#[test]
fn a_copy_that_a_hard_stop_left_goes_at_the_next_start() {
    let s = open();
    let snapshot = backed_up(&s);
    // As a server leaves it that had no time to close it.
    let left = s.store.open_backup(&snapshot.dir).unwrap().folder;
    // And one with something of the owner's in it.
    let kept = s.store.open_backup(&snapshot.dir).unwrap().folder;
    fs::create_dir(kept.join("copies")).unwrap();
    fs::write(kept.join("copies/mine.txt"), "mine").unwrap();
    let unfinished = kept.join("copies/.unfinished-0123456789abcdef0123456789abcdef");
    fs::create_dir(&unfinished).unwrap();
    let mine = [
        unfinished.join("mine.txt"),
        kept.join("files/tmp/save-mine"),
    ];
    for file in &mine {
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, "mine").unwrap();
    }
    let backups = all_in(&s.store.dir().join("backups"));

    let desk = Arc::new(StandIn::default());
    let s = Open::at(
        s.leave(),
        "data",
        CopyKind::Test,
        desk.clone(),
        desk,
        |_| (),
    );
    until("what was left to go", || !left.exists());
    until("the other one to be the owner's", || {
        !kept.join(".opened-by-nonlinear").exists()
    });
    assert_eq!(fs::read(kept.join("copies/mine.txt")).unwrap(), b"mine");
    assert_eq!(mine.map(|file| file.is_file()), [true, true]);
    assert!(!kept.join("nonlinear.db").exists());
    assert_eq!(all_in(&s.store.dir().join("backups")), backups);
    assert_eq!(s.asks(&json!("basics")).status, 200);
}

#[test]
fn only_the_window_of_a_backup_can_close_itself() {
    let s = open();
    for op in ["kept_in_copies", "show_kept_copies", "close_copy"] {
        let why = s.asks(&json!(op)).refused(400);
        assert!(
            why.starts_with("This action requires a backup preview"),
            "{why}"
        );
    }
    assert_eq!(s.desk.asked(), []);
}
