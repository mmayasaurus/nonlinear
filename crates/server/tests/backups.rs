//! What the window is told about the backups, and going back to one: only the owner's window
//! can, nothing is changed until all is ready, and the next start has the backup and says so.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use common::open::{LONG, Open, Sender, open, until};
use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{Home, Snapshot, go_back};
use nonlinear_server::{Answers, AskedOfMac, StandIn};
use nonlinear_wire::CopyKind;
use serde_json::{Value, json};

const WENT_BACK: &str = "Nonlinear went back to a backup.";

/// An issue that an agent has, a backup of that, and more work after it.
fn worked(s: &Open) -> Snapshot {
    let id = s.issue("one");
    s.attach(&id, "a.txt", b"in a file");
    let claimed = s.call(&s.crew_key(), &json!({ "claim": { "id": id } }));
    assert_eq!(claimed.status, 200, "{}", claimed.all());
    s.clock.advance(61_000);
    let snapshot = s.store.back_up().unwrap();
    s.issue("two");
    s.store
        .comment(&owner_ctx(), &id, "Said after it.")
        .unwrap();
    s.clock.advance(61_000);
    snapshot
}

fn backups(s: &Open) -> Value {
    s.asks(&json!("backups")).ok()
}

/// The names beside the data folder.
fn beside(s: &Open) -> Vec<String> {
    let above = s.store.dir().parent().unwrap();
    let mut names: Vec<String> = fs::read_dir(above)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| name != "data")
        .collect();
    names.sort();
    names
}

fn titles(s: &Open) -> Vec<String> {
    let rows = s.asks(&json!({ "rows": { "these": ["TST-1", "TST-2"] } }));
    let rows = rows.ok();
    let rows = rows["rows"].as_array().unwrap();
    rows.iter()
        .map(|row| row["title"].as_str().unwrap().to_owned())
        .collect()
}

#[test]
fn the_window_is_told_what_is_known_about_the_backups() {
    let s = open();
    let snapshot = worked(&s);
    let known = backups(&s);
    let all = known["snapshots"].as_array().unwrap();
    assert!(all.len() >= 2, "{known}");
    // The newest first.
    let times: Vec<i64> = all.iter().map(|one| one["at"].as_i64().unwrap()).collect();
    assert!(times.windows(2).all(|two| two[0] >= two[1]), "{times:?}");
    assert!(all.iter().any(|one| one["dir"] == json!(snapshot.dir)));
    // With the attached file, which no single backup counts.
    let databases: u64 = all.iter().map(|one| one["bytes"].as_u64().unwrap()).sum();
    assert_eq!(known["bytes"].as_u64().unwrap(), databases + 9);
    assert_eq!(known["failed"], Value::Null);
    assert_eq!(known["second"], Value::Null);
    assert_eq!(known["cloud"], json!("unknown"));
    assert_eq!(known["leftover"], Value::Null);
    assert_eq!(known["is_running"], json!(false));
    assert_eq!(known["is_looked_into"], json!(false));

    let look = json!({ "look_inside": { "backup": snapshot.dir } });
    assert_eq!(s.asks(&look).ok(), Value::Null);
    assert_eq!(backups(&s)["is_looked_into"], json!(true));
    // In the Finder, the folder with all of them.
    assert_eq!(s.asks(&json!("show_backups")).ok(), Value::Null);
    let path = s.store.dir().join("backups");
    assert_eq!(
        s.desk.asked().pop(),
        Some(AskedOfMac::ShowInFinder { path })
    );
}

#[test]
fn a_backup_that_failed_names_the_real_cause() {
    let s = open();
    worked(&s);
    // The folder for the backups is no folder any more.
    let folder = s.store.dir().join("backups");
    fs::rename(&folder, s.store.dir().join("aside")).unwrap();
    fs::write(&folder, "in the way").unwrap();
    s.clock.advance(61_000);
    // As the backup of every hour finds it.
    s.store.back_up().unwrap_err();
    let known = backups(&s);
    let why = known["failed"].as_str().expect("words");
    assert!(why.contains("\"backups\""), "{why}");
    assert!(why.contains("isn't a folder"), "{why}");
    assert_eq!(known["snapshots"], json!([]));
    // Nobody may take that for "there are none".
    assert!(known["cant_be_read"].is_string(), "{known}");

    // Once one works, nothing is said any more.
    fs::remove_file(&folder).unwrap();
    fs::rename(s.store.dir().join("aside"), &folder).unwrap();
    s.clock.advance(61_000);
    let made = s.window(&json!({ "owner": "back_up_now" }));
    assert_eq!(made.status, 200, "{}", made.all());
    assert_eq!(backups(&s)["failed"], Value::Null);
}

#[test]
fn the_core_and_the_window_use_the_same_kind_of_backup_place() {
    use std::any::TypeId;

    assert_eq!(
        TypeId::of::<nonlinear_core::PlaceKind>(),
        TypeId::of::<nonlinear_wire::PlaceKind>()
    );
}

#[test]
fn the_second_folder_is_looked_at_before_it_is_chosen_and_after() {
    let dir = tempfile::TempDir::new().unwrap();
    let top = dir.path().canonicalize().unwrap();
    let cloud = top.join("Library/Mobile Documents/com~apple~CloudDocs");
    let desk = Arc::new(StandIn::default());
    let known = cloud.clone();
    let s = Open::at(
        dir,
        "data",
        CopyKind::Test,
        desk.clone(),
        desk,
        move |settings| {
            settings.cloud = Some(known);
        },
    );
    assert_eq!(backups(&s)["cloud"], json!("off"));
    fs::create_dir_all(cloud.join("Nonlinear")).unwrap();
    assert_eq!(backups(&s)["cloud"], json!({ "on": cloud }));

    // Before it is chosen: what kind of place it is, and whether it is on the same disk.
    let look_at = |folder: &Path| {
        s.asks(&json!({ "look_at_folder": { "folder": folder } }))
            .ok()
    };
    let second = top.join("second");
    fs::create_dir(&second).unwrap();
    let looked = look_at(&second);
    // The temporary folder can be on an external disk.
    let (kind, name) = nonlinear_core::name_of_place(&second, Some(&cloud));
    assert_eq!(looked["kind"], json!(kind));
    assert_eq!(looked["name"], json!(name));
    assert_eq!(looked["state"], json!("same_disk"));
    assert_eq!(looked["last_copy"], Value::Null);
    let in_the_cloud = look_at(&cloud.join("Nonlinear"));
    assert_eq!(in_the_cloud["kind"], json!("cloud"));
    assert_eq!(in_the_cloud["name"], json!("iCloud Drive"));
    assert_eq!(in_the_cloud["state"], json!("works"));
    // What lies behind a link in there, back on this disk, is copied nowhere.
    std::os::unix::fs::symlink(&top, cloud.join("Link")).unwrap();
    assert_eq!(
        look_at(&cloud.join("Link/second"))["state"],
        json!("same_disk")
    );
    assert_eq!(look_at(&top.join("nothing there"))["state"], json!("away"));
    // What can't be chosen says so, and why, before anybody chooses it: the data folder
    // itself, a folder in it or around it, and what isn't a folder.
    let file = top.join("a file");
    fs::write(&file, "not a folder").unwrap();
    for (place, why) in [
        (
            s.store.dir(),
            "has to be apart from Nonlinear's data folder",
        ),
        (&s.store.dir().join("backups"), "has to be apart from"),
        (top.as_path(), "has to be apart from"),
        (file.as_path(), "No folder exists at the path below"),
    ] {
        let looked = look_at(place);
        assert_eq!(looked["state"], json!("failed"), "{looked}");
        let said = looked["why"].as_str().expect("words");
        assert!(said.contains(why), "{said}");
    }
    let disk = look_at(Path::new("/Volumes/A disk that isn't there/backups"));
    assert_eq!(disk["kind"], json!("disk"));
    assert_eq!(disk["name"], json!("A disk that isn't there"));
    assert_eq!(disk["state"], json!("away"));

    // Chosen: the first copy goes there at once.
    let choose =
        json!({ "owner": { "set_second_backup_folder": { "from": null, "folder": second } } });
    assert_eq!(s.window(&choose).status, 200);
    until("the first copy there", || {
        !backups(&s)["second"]["last_copy"].is_null()
    });
    let chosen = backups(&s)["second"].clone();
    assert_eq!(chosen["folder"], json!(second));
    assert_eq!(chosen["state"], json!("same_disk"));
    assert_eq!(chosen["why"], Value::Null);
    s.clock.advance(61_000);
    // That one may still look at its files, and two at once are refused.
    let made = std::cell::OnceCell::new();
    until("the next backup", || {
        made.get().is_some() || s.store.back_up().is_ok_and(|one| made.set(one).is_ok())
    });
    let made = made.get().unwrap();
    assert_eq!(backups(&s)["second"]["last_copy"], json!(made.at));

    // Its disk is taken out. When the newest copy there was made is still known.
    fs::rename(&second, top.join("taken out")).unwrap();
    let away = backups(&s)["second"].clone();
    assert_eq!(away["state"], json!("away"));
    assert_eq!(away["last_copy"], json!(made.at));
    assert_eq!(away["name"], json!(name));
    // The next backup finds that out. Nothing is said yet: a disk that goes along comes back.
    s.clock.advance(61_000);
    s.store.back_up().unwrap();
    let away = backups(&s)["second"].clone();
    assert_eq!(away["state"], json!("away"));
    assert_eq!(away["why"], Value::Null);
    // Once the newest copy is over a day old, the owner is told, and the words come along.
    s.clock.advance(24 * 3_600_000);
    s.store.back_up().unwrap();
    let away = backups(&s)["second"].clone();
    assert_eq!(away["state"], json!("away"));
    assert_eq!(away["last_copy"], json!(made.at));
    let why = away["why"].as_str().expect("words");
    assert!(
        why.starts_with("The second backup folder can't be reached."),
        "{why}"
    );
    // And back.
    fs::rename(top.join("taken out"), &second).unwrap();
    assert_eq!(backups(&s)["second"]["state"], json!("failed"));
    s.clock.advance(61_000);
    let made = s.store.back_up().unwrap();
    let back = backups(&s)["second"].clone();
    assert_eq!(back["state"], json!("same_disk"));
    assert_eq!(back["last_copy"], json!(made.at));
    assert_eq!(back["why"], Value::Null);
}

#[test]
fn before_going_back_the_window_is_told_what_the_backup_doesnt_have() {
    let s = open();
    let snapshot = worked(&s);
    let before = json!({ "before_going_back": { "backup": snapshot.dir } });
    let told = s.asks(&before).ok();
    assert_eq!(told["to"], json!(snapshot.at));
    let counted =
        json!({ "counted": { "issues": 1, "comments": 1, "chat_messages": 0, "others": 0 } });
    assert_eq!(told["since"], counted);
    assert_eq!(told["working"], json!(1));
    let kept_as = told["kept_as"].as_str().unwrap();
    assert!(kept_as.starts_with("Nonlinear before "), "{kept_as}");
    // Asking changes nothing.
    assert_eq!(beside(&s), [] as [&str; 0]);

    // A backup whose history can't be read: not known, which isn't nothing.
    let newest = s.store.back_up().unwrap();
    fs::write(newest.dir.join("nonlinear.db"), "not a database").unwrap();
    let unknown = json!({ "before_going_back": { "backup": newest.dir } });
    assert_eq!(s.asks(&unknown).ok()["since"], json!("unknown"));
    // And what is no backup of this folder at all.
    let nothing = json!({ "before_going_back": { "backup": s.store.dir() } });
    s.asks(&nothing).refused(404);
}

#[test]
fn going_back_stops_the_server_and_the_next_start_has_the_backup_and_says_so() {
    let mut s = open();
    let snapshot = worked(&s);
    assert_eq!(titles(&s), ["one", "two"]);
    let old_key = s.crew_key();

    let gone = s.asks(&json!({ "go_back": { "backup": snapshot.dir } }));
    assert_eq!(gone.ok(), Value::Null);
    let asked = s.desk.asked().pop().unwrap();
    let AskedOfMac::GoBack { to, kept_as } = asked else {
        panic!("{asked:?}");
    };
    assert_eq!(to, snapshot.at);
    // Until the Mac does it, everything is as it was, and what is ready waits beside it.
    assert_eq!(titles(&s), ["one", "two"]);
    let waiting = beside(&s);
    assert_eq!(waiting.len(), 1);
    assert!(waiting[0].starts_with(".restoring-"), "{waiting:?}");
    assert_eq!(
        s.store.snapshots().unwrap().len(),
        3,
        "one more, of how it is now"
    );

    // What the app does then: it stops the server, changes the folders, and starts again.
    let ready = s.desk.ready_to_go_back().expect("it is ready");
    s.stop();
    let dir = s.leave();
    let data = dir.path().join("data");
    let went = go_back(ready, Home::open(&data).unwrap()).unwrap();
    assert_eq!(
        went.kept_as.file_name().unwrap().to_str(),
        Some(kept_as.as_str())
    );
    let desk = Arc::new(StandIn::default());
    let s = Open::at(dir, "data", CopyKind::Test, desk.clone(), desk, |_| ());

    assert_eq!(titles(&s), ["one"]);
    assert_eq!(beside(&s), [kept_as.as_str()]);
    assert!(!data.join(".going-back").exists());
    let told = s.store.open_asks().unwrap();
    let told: Vec<&str> = told.iter().map(|ask| ask.question.as_str()).collect();
    let about: Vec<&&str> = told
        .iter()
        .filter(|text| text.starts_with(WENT_BACK))
        .collect();
    assert_eq!(about.len(), 1, "{told:?}");
    assert!(
        about[0].contains(&format!("is in the folder \"{kept_as}\"")),
        "{}",
        about[0]
    );
    let lines = s.lines.all().join("\n");
    assert!(
        lines.contains("Nonlinear went back to a backup before this start"),
        "{lines}"
    );
    assert!(
        !lines.contains(&kept_as),
        "no name of a folder in the log: {lines}"
    );
    // The claim of the agent that had the issue is ended, and it is told why. Its key is the
    // one from the backup's time, and works.
    let claims = "SELECT count(*) FROM claims WHERE ended_at IS NULL";
    assert_eq!(common::one::<i64>(&s.store, claims), 0);
    let why = "SELECT reason FROM handoffs";
    let why = common::one::<String>(&s.store, why);
    assert!(
        why.starts_with("Nonlinear restored a backup from "),
        "{why}"
    );
    // A folder that comes from a backup has no keys in it, so every agent has a new one.
    // `non` reads it from keys.json at each call.
    let mine = s.call(&s.crew_key(), &json!("mine"));
    assert_eq!(mine.status, 200, "{}", mine.all());
    assert_eq!(mine.ok(), json!([]));
    assert_eq!(s.call(&old_key, &json!("mine")).status, 401);
    // The earlier backups came along, with the backup of now as the newest. The start made
    // none yet.
    let view = backups(&s);
    let listed = view["snapshots"].as_array().unwrap();
    assert_eq!(listed.len(), 3, "{view}");
    assert_eq!(listed[1]["at"], json!(snapshot.at));
    assert!(listed[0]["at"].as_i64() > listed[1]["at"].as_i64());
    // The window is told where everything from before is, and can show it in the Finder.
    assert_eq!(
        view["before"],
        json!([{ "name": kept_as, "at": went.at, "is_there": true }])
    );
    let shown = s.asks(&json!({ "show_from_before": { "name": kept_as } }));
    assert_eq!(shown.ok(), Value::Null);
    let path = went.kept_as.clone();
    assert_eq!(
        s.desk.asked().pop(),
        Some(AskedOfMac::ShowInFinder { path })
    );
    // Never anything else beside the data folder, or anywhere.
    for name in ["data", "..", "/", "Nonlinear before"] {
        s.asks(&json!({ "show_from_before": { "name": name } }))
            .refused(404);
    }
    assert_eq!(s.desk.asked().len(), 1, "the Mac was asked for the one");
    // The folder from before has everything that was there, the backups too.
    assert!(went.kept_as.join("nonlinear.db").exists());
    assert!(
        went.kept_as
            .join("backups")
            .join(snapshot.dir.file_name().unwrap())
            .exists()
    );
}

/// What somebody did between the press and the stop would be gone without a word. So nobody
/// can change anything then, neither an agent nor a window, and everybody can look.
#[test]
fn from_the_press_to_the_stop_nobody_changes_anything_and_everybody_hears_why() {
    const WAIT: &str = "Nonlinear is restoring a backup. Nothing was saved. Try again in a minute.";
    let s = open();
    let snapshot = worked(&s);
    let events = "SELECT count(*) FROM events WHERE actor <> 'system'";
    let before = common::one::<i64>(&s.store, events);
    let gone = s.asks(&json!({ "go_back": { "backup": snapshot.dir } }));
    assert_eq!(gone.ok(), Value::Null);

    let comment = json!({ "comment": { "id": "TST-1", "body": "more" } });
    let changes = [
        (s.crew_key(), comment.clone()),
        (s.crew_key(), json!({ "claim": { "id": "TST-2" } })),
        (s.owner_key(), comment.clone()),
        (s.owner_key(), json!({ "owner": "back_up_now" })),
    ];
    for (key, op) in &changes {
        let got = s.call(key, op);
        assert_eq!(got.refused(503), WAIT, "{op}");
    }
    let made = s.window(&json!({ "owner": "back_up_now" }));
    assert_eq!(made.refused(503), WAIT);
    let of_the_window = [
        json!({ "set_pref": { "key": "list", "value": 1 } }),
        json!({ "look_inside": { "backup": snapshot.dir } }),
        json!("take_away_leftover"),
        // A second one, while the first is ready.
        json!({ "go_back": { "backup": snapshot.dir } }),
    ];
    for op in &of_the_window {
        assert_eq!(s.asks(op).refused(503), WAIT, "{op}");
    }
    let sent = s.page_sends("PUT /v1/blobs", b"a file");
    assert_eq!(sent.refused(503), WAIT);
    assert_eq!(common::one::<i64>(&s.store, events), before);
    assert!(matches!(
        s.desk.asked().as_slice(),
        [AskedOfMac::BeforeGoingBack, AskedOfMac::GoBack { .. }]
    ));

    // Looking goes on, for all of them. What is ready isn't offered to be taken away.
    assert_eq!(titles(&s), ["one", "two"]);
    assert_eq!(s.call(&s.crew_key(), &json!("mine")).status, 200);
    assert_eq!(s.call(&s.reader_key(), &json!("mine")).status, 200);
    let view = backups(&s);
    assert_eq!(view["leftover"], Value::Null);
    assert_eq!(beside(&s).len(), 1);
    let before_it = s.asks(&json!({ "before_going_back": { "backup": snapshot.dir } }));
    assert_eq!(before_it.status, 200);

    // Nothing comes of it: changes go on at once.
    s.desk.ready_to_go_back().expect("it is ready").give_up();
    for (key, op) in &changes[..3] {
        let got = s.call(key, op);
        assert_eq!(got.status, 200, "{op}: {}", got.all());
    }
    assert_eq!(beside(&s), [] as [&str; 0]);
}

/// Two can never go back at once. Whoever comes second is refused: with 429 if it meets the
/// first one at work and has to wait for its turn, with 503 once Nonlinear takes no changes.
/// The Mac gets one request to go back, and one copy is made.
#[test]
fn of_several_that_want_to_go_back_at_once_one_does() {
    let s = open();
    let snapshot = worked(&s);
    let go = json!({ "go_back": { "backup": snapshot.dir } });
    let answers: Vec<u16> = std::thread::scope(|scope| {
        let asking: Vec<_> = (0..4).map(|_| scope.spawn(|| s.asks(&go).status)).collect();
        asking.into_iter().map(|one| one.join().unwrap()).collect()
    });
    assert_eq!(answers.iter().filter(|status| **status == 200).count(), 1);
    assert!(
        answers
            .iter()
            .all(|status| [200, 429, 503].contains(status)),
        "{answers:?}"
    );
    assert!(matches!(
        s.desk.asked().as_slice(),
        [AskedOfMac::BeforeGoingBack, AskedOfMac::GoBack { .. }]
    ));
    assert_eq!(beside(&s).len(), 1);
    s.desk.ready_to_go_back().expect("it is ready").give_up();
    assert_eq!(beside(&s), [] as [&str; 0]);
}

#[test]
fn when_a_window_needs_somebody_nothing_is_prepared_or_paused() {
    let s = open();
    let snapshot = worked(&s);
    let before = s.store.snapshots().unwrap().len();
    let why = "Something in a window isn't saved yet. Check that window and try again.";
    s.desk.prepare(Answers {
        fails: Some(why.into()),
        ..Answers::default()
    });
    let gone = s.asks(&json!({ "go_back": { "backup": snapshot.dir } }));
    assert_eq!(gone.refused(502), why);
    assert_eq!(s.store.snapshots().unwrap().len(), before);
    assert_eq!(beside(&s), [] as [&str; 0]);
    assert!(!s.store.is_going_back());
    assert_eq!(s.desk.asked(), [AskedOfMac::BeforeGoingBack]);
    s.asks(&json!({ "set_pref": { "key": "draft", "value": "more" } }))
        .ok();
}

/// The Mac can still say no when the copy is ready.
#[test]
fn going_back_that_the_mac_refuses_lets_changes_go_on() {
    use std::sync::mpsc;
    let (ask, asked) = mpsc::channel();
    let desk = Arc::new(StandIn::heard_by(move |asked| {
        if matches!(
            asked,
            AskedOfMac::BeforeGoingBack | AskedOfMac::GoBack { .. }
        ) {
            let (say, said) = mpsc::channel();
            if ask.send(say).is_ok() {
                said.recv_timeout(LONG).unwrap();
            }
        }
    }));
    let dir = tempfile::TempDir::new().unwrap();
    let s = Open::at(dir, "data", CopyKind::Test, desk.clone(), desk, |_| ());
    let snapshot = worked(&s);
    let go = json!({ "go_back": { "backup": snapshot.dir } });
    let why = std::thread::scope(|scope| {
        let gone = scope.spawn(|| s.asks(&go));
        let first = asked.recv_timeout(LONG).unwrap();
        // The page can save its last words while the Mac is asking.
        assert!(!s.store.is_going_back());
        s.asks(&json!({ "set_pref": { "key": "draft", "value": "first" } }))
            .ok();
        first.send(()).unwrap();
        let second = asked.recv_timeout(LONG).unwrap();
        assert!(s.store.is_going_back());
        assert_eq!(beside(&s).len(), 1);
        s.desk.prepare(Answers {
            fails: Some("A window still needs you.".into()),
            ..Answers::default()
        });
        second.send(()).unwrap();
        gone.join().unwrap()
    });
    drop(asked);
    assert_eq!(why.refused(502), "A window still needs you.");
    assert!(matches!(
        s.desk.asked().as_slice(),
        [AskedOfMac::BeforeGoingBack, AskedOfMac::GoBack { .. }]
    ));
    assert_eq!(beside(&s), [] as [&str; 0]);
    assert!(!s.store.is_going_back());
    s.asks(&json!({ "set_pref": { "key": "draft", "value": "more" } }))
        .ok();
    let comment = json!({ "comment": { "id": "TST-1", "body": "more" } });
    assert_eq!(s.call(&s.crew_key(), &comment).status, 200);
    s.desk.prepare(Answers::default());
    let no_backup = s.asks(&json!({ "go_back": { "backup": s.store.dir() } }));
    no_backup.refused(404);
    assert_eq!(s.call(&s.crew_key(), &comment).status, 200);
}

#[test]
fn going_back_that_is_refused_changes_nothing() {
    let s = open();
    let snapshot = worked(&s);
    // No backup of this folder.
    for backup in [
        s.store.dir(),
        Path::new("/"),
        &snapshot.dir.join("nonlinear.db"),
    ] {
        let why = s
            .asks(&json!({ "go_back": { "backup": backup } }))
            .refused(404);
        assert!(why.contains("Nothing changed"), "{why}");
    }
    assert_eq!(s.desk.asked(), vec![AskedOfMac::BeforeGoingBack; 3]);
    // The Mac can't.
    s.desk.prepare(Answers {
        fails: Some("The app is quitting.".into()),
        ..Answers::default()
    });
    let why = s.asks(&json!({ "go_back": { "backup": snapshot.dir } }));
    assert_eq!(why.refused(502), "The app is quitting.");
    // The refusal came before anything was prepared.
    assert_eq!(beside(&s), [] as [&str; 0]);
    assert_eq!(titles(&s), ["one", "two"]);
    assert_eq!(backups(&s)["leftover"], Value::Null);
}

#[test]
fn what_going_back_left_when_it_was_cut_off_is_shown_and_can_be_taken_away() {
    let s = open();
    let snapshot = worked(&s);
    // As a hard stop leaves it, after everything was ready and before the change.
    let ready = s.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    drop(ready);
    let left = backups(&s)["leftover"].clone();
    assert!(left["bytes"].as_u64().unwrap() > snapshot.bytes, "{left}");
    assert!(left["at"].as_i64().unwrap() > snapshot.at, "{left}");
    assert_eq!(left["many"], 1);
    assert_eq!(beside(&s).len(), 1);
    // Twice more: all of it is shown as one, with how many times it was, and all of it goes.
    for _ in 0..2 {
        s.clock.advance(61_000);
        drop(s.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    }
    let all = backups(&s)["leftover"].clone();
    assert_eq!(all["many"], 3, "{all}");
    assert!(
        all["bytes"].as_u64() >= left["bytes"].as_u64().map(|one| one * 3),
        "{all}"
    );
    assert!(all["at"].as_i64() > left["at"].as_i64(), "{all}");
    assert_eq!(beside(&s).len(), 3);

    assert_eq!(s.asks(&json!("take_away_leftover")).ok(), json!(0));
    assert_eq!(beside(&s), [] as [&str; 0]);
    assert_eq!(backups(&s)["leftover"], Value::Null);
    assert_eq!(titles(&s), ["one", "two"]);

    // A start after such a stop says that nothing came of it.
    let ready = s.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    drop(ready);
    let desk = Arc::new(StandIn::default());
    let s = Open::at(
        s.leave(),
        "data",
        CopyKind::Test,
        desk.clone(),
        desk,
        |_| (),
    );
    let told = s.store.open_asks().unwrap();
    let stopped = "Nonlinear was stopped while it got ready to go back to a backup.";
    assert_eq!(
        told.iter()
            .filter(|ask| ask.question.starts_with(stopped))
            .count(),
        1
    );
    assert_eq!(titles(&s), ["one", "two"]);
    assert!(backups(&s)["leftover"].is_object());
}

#[test]
fn the_window_of_a_backup_asks_the_nonlinear_of_every_day_to_go_back() {
    let s = open();
    let snapshot = worked(&s);
    let look = json!({ "look_inside": { "backup": snapshot.dir } });
    assert_eq!(s.asks(&look).ok(), Value::Null);
    let copy = s.desk.windows_of_copies().pop().unwrap();
    let page = Sender::page_of(&copy);

    assert_eq!(page.asks(&json!("ask_to_go_back")).ok(), Value::Null);
    let address = format!("/preferences/backups?go_back={}", snapshot.at);
    assert_eq!(
        s.desk.asked().pop(),
        Some(AskedOfMac::NewWindow { address })
    );
    // It can't go back itself, and it can take nothing away.
    for op in [
        json!({ "go_back": { "backup": snapshot.dir } }),
        json!("take_away_leftover"),
    ] {
        let why = page.asks(&op).refused(403);
        assert!(why.starts_with("Backup previews are read-only"), "{why}");
    }
    assert_eq!(beside(&s).len(), 1, "only the copy that is looked into");
    // And only the window of a backup asks like that.
    s.asks(&json!("ask_to_go_back")).refused(400);
    until("nothing", || true);
}

#[test]
fn no_agent_and_no_other_key_looks_into_a_backup_or_goes_back() {
    let s = open();
    let snapshot = worked(&s);
    let ops = [
        json!({ "look_inside": { "backup": snapshot.dir } }),
        json!("backups"),
        json!({ "look_at_folder": { "folder": "/" } }),
        json!("show_backups"),
        json!("take_away_leftover"),
        json!({ "before_going_back": { "backup": snapshot.dir } }),
        json!({ "go_back": { "backup": snapshot.dir } }),
        json!({ "pick_folder": { "why": "Where the second copy goes" } }),
    ];
    for key in [s.crew_key(), s.owner_key(), s.reader_key()] {
        for op in &ops {
            let why = s.call(&key, &json!({ "window": op })).refused(403);
            assert!(
                why.starts_with("Only Nonlinear's own window can do this."),
                "{op}: {why}"
            );
        }
    }
    // Choosing the folder is the owner's too.
    let choose =
        json!({ "owner": { "set_second_backup_folder": { "from": null, "folder": "/tmp" } } });
    for key in [s.crew_key(), s.reader_key()] {
        s.call(&key, &choose).refused(403);
    }
    assert_eq!(s.desk.asked(), []);
    assert_eq!(beside(&s), [] as [&str; 0]);
    assert_eq!(titles(&s), ["one", "two"]);
    let _: PathBuf = snapshot.dir;
}

#[test]
fn an_upload_that_finishes_during_the_pause_is_refused() {
    use std::io::{BufReader, Write};
    let s = open();
    let snap = worked(&s);
    let mut pipe = s.connect();
    let key = format!("Bearer {}", s.crew_key());
    let h = s.head(
        "PUT /v1/blobs",
        &[
            ("Authorization", &key),
            ("Content-Length", "7"),
            ("Connection", "close"),
        ],
    );
    write!(&mut pipe, "{h}first").unwrap();
    let tmp = s.store.dir().join("files/tmp");
    until("a partial file", || fs::read_dir(&tmp).unwrap().count() > 0);
    s.asks(&json!({"go_back":{"backup":snap.dir}})).ok();
    assert!(s.store.is_going_back());
    pipe.write_all(b"12").unwrap();
    let reply = common::open::got(&mut BufReader::new(pipe)).0;
    assert_eq!(reply.status, 503);
    assert!(reply.all().contains("restoring a backup"));
}

#[test]
fn a_repeated_change_gets_its_saved_reply_during_the_pause() {
    let s = open();
    let snapshot = worked(&s);
    let body = s.call_as_json(&json!({"comment":{"id":"TST-1","body":"repeat me"}}));
    let send = || s.page_sends("POST /v1/call", &body);
    let first = send().ok();
    assert_eq!(send().ok(), first);
    s.asks(&json!({"go_back":{"backup":snapshot.dir}})).ok();
    assert_eq!(send().ok(), first);
    let mut other: Value = serde_json::from_slice(&body).unwrap();
    other["op"]["comment"]["body"] = json!("different");
    assert_ne!(
        s.page_sends("POST /v1/call", &serde_json::to_vec(&other).unwrap())
            .status,
        200
    );
    assert_eq!(
        common::one::<i64>(
            &s.store,
            "SELECT count(*) FROM comments WHERE body='repeat me'"
        ),
        1
    );
    s.desk.ready_to_go_back().unwrap().give_up();
    assert_eq!(send().ok(), first);
}

#[test]
fn the_new_server_copies_the_backup_of_now_to_the_second_folder() {
    let mut s = open();
    let disk = tempfile::TempDir::new().unwrap();
    s.store
        .set_second_backup_folder(&owner_ctx(), Some(disk.path()), None)
        .unwrap();
    let second = s.store.second_folder().unwrap().unwrap().own;
    let snapshot = worked(&s);
    s.clock.advance(61000);
    let ready = s.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let now = ready.backed_up.as_ref().unwrap();
    let name = now.dir.file_name().unwrap();
    let original = fs::read(now.dir.join("nonlinear.db")).unwrap();
    let other = second.join(name).join("nonlinear.db");
    assert!(!other.exists());
    s.stop();
    let dir = s.leave();
    go_back(ready, Home::open(&dir.path().join("data")).unwrap()).unwrap();
    let desk = Arc::new(StandIn::default());
    let again = Open::at(dir, "data", CopyKind::Test, desk.clone(), desk, |_| ());
    until("the backup of now on the other disk", || other.is_file());
    assert!(fs::read(other).unwrap() == original);
    let notices = again.store.open_asks().unwrap();
    assert!(
        notices
            .iter()
            .any(|ask| ask.question.starts_with(WENT_BACK))
    );
    assert!(
        !notices
            .iter()
            .any(|ask| ask.question.contains("second folder"))
    );
}

#[test]
fn a_repeated_draft_gets_its_saved_reply_during_the_pause() {
    let s = open();
    let snapshot = worked(&s);
    let op = json!({"window":{"set_draft":{
        "key":"draft.TST-1.comment", "there":null, "value":{"from":"", "text":"First"}
    }}});
    let body = s.call_as_json(&op);
    let send = || s.page_sends("POST /v1/call", &body);
    let first = send().ok();
    s.asks(&json!({"go_back":{"backup":snapshot.dir}})).ok();
    assert_eq!(send().ok(), first);
    assert_eq!(s.window(&op).status, 503);
    s.desk.ready_to_go_back().unwrap().give_up();
}
