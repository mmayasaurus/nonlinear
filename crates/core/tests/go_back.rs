//! Going back to a backup: what is on the disk after each step, what a start makes of it,
//! and that nothing is ever lost for it. Some of these stop a real process hard.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::testing::{FILE_DRAFT, TestClock, draft_with_file, owner_ctx, put_draft_away};
use nonlinear_core::{
    Actor, Clock, CoreError, Ctx, Home, NameCounts, NewCrew, NewIssue, NotInIt, SignOn, Snapshot,
    Step, Store, SystemClock, TrashKind, go_back, go_back_with, take_away_leftover,
    take_away_leftover_with,
};
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

const WENT_BACK: &str = "Nonlinear went back to a backup.";
const NOT_GONE_BACK: &str = "Nonlinear was stopped while it got ready to go back to a backup.";

/// A data folder in a folder of its own, so that what is made beside it is easy to see.
struct Place {
    store: Arc<Store>,
    clock: Arc<TestClock>,
    data: PathBuf,
    // Last, so that the store closes first.
    top: TempDir,
}

fn open_with(top: &Path, clock: Arc<dyn Clock>) -> Arc<Store> {
    let home = Home::open(&top.join("data")).unwrap();
    let store = Store::open(home, clock).unwrap();
    store.start_worked().unwrap();
    Arc::new(store)
}

fn place() -> Place {
    let top = TempDir::new().unwrap();
    let clock = Arc::new(TestClock::new());
    let store = open_with(top.path(), clock.clone());
    store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    Place {
        data: store.dir().to_owned(),
        store,
        clock,
        top,
    }
}

impl Place {
    /// Closes the store, as a server that stops does. One on another folder stands in until
    /// `again`.
    fn close(&mut self) {
        let other = open_with(&self.top.path().join("elsewhere"), self.clock.clone());
        drop(std::mem::replace(&mut self.store, other));
    }

    /// The same folder opened again, as after a start.
    fn again(&mut self) {
        self.store = open_with(self.top.path(), self.clock.clone());
    }
}

fn issue(store: &Store, title: &str) -> String {
    let new = NewIssue {
        kind: Some("feature".into()),
        ..common::new_issue(title)
    };
    store.create_issue(&owner_ctx(), new, true).unwrap()
}

/// An agent that is signed on in a folder of its own, as a request of its.
fn agent(store: &Store, top: &Path, name: &str) -> Ctx {
    let new = NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    };
    let (id, _) = store.add_crew(&owner_ctx(), new).unwrap();
    signs_on(store, top, id)
}

/// Somebody of the crew goes on shift.
fn signs_on(store: &Store, top: &Path, id: i64) -> Ctx {
    let folder = top.join(format!("work-{id}"));
    fs::create_dir_all(&folder).unwrap();
    let on = SignOn {
        program: "test".into(),
        folder,
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    let mut ctx = Ctx {
        actor: Actor::Crew(id),
        session: None,
        request_id: Some(Uuid::new_v4()),
    };
    ctx.session = Some(store.sign_on(&ctx, on).unwrap());
    ctx
}

fn again(ctx: &Ctx) -> Ctx {
    Ctx {
        request_id: Some(Uuid::new_v4()),
        ..ctx.clone()
    }
}

/// Work, a backup, and more work after it: an issue that an agent has, with a file on it, is
/// in the backup. A second issue and a comment aren't.
fn worked(store: &Store, top: &Path) -> Snapshot {
    let id = issue(store, "one");
    let (sha, _) = store.save_blob(&owner_ctx(), &b"in a file"[..]).unwrap();
    store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    let a = agent(store, top, "agent-a");
    store.claim(&again(&a), &id, false, &[]).unwrap();
    let snapshot = store.back_up().unwrap();
    issue(store, "two");
    store
        .comment(&again(&a), &id, "Said after the backup.")
        .unwrap();
    snapshot
}

fn one<T: rusqlite::types::FromSql>(store: &Store, sql: &str) -> T {
    store
        .with_reader(|conn| Ok(conn.query_row(sql, [], |row| row.get(0))?))
        .unwrap()
}

fn titles(store: &Store) -> String {
    one(
        store,
        "SELECT group_concat(title, ', ') FROM (SELECT title FROM issues ORDER BY id)",
    )
}

fn open_claims(store: &Store) -> i64 {
    one(store, "SELECT count(*) FROM claims WHERE ended_at IS NULL")
}

fn notices(store: &Store) -> Vec<String> {
    let asks = store.open_asks().unwrap();
    asks.into_iter().map(|ask| ask.question).collect()
}

/// Every file below a folder, by its path from there, with what is in it.
fn all_in(folder: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let mut all = BTreeMap::new();
    let mut left = vec![folder.to_owned()];
    while let Some(next) = left.pop() {
        for entry in fs::read_dir(&next).unwrap() {
            let path = entry.unwrap().path();
            if fs::symlink_metadata(&path).unwrap().is_dir() {
                left.push(path);
            } else {
                let name = path.strip_prefix(folder).unwrap().to_owned();
                all.insert(name, fs::read(&path).unwrap());
            }
        }
    }
    all
}

/// The names beside the data folder, without the folders that agents work in.
fn beside(top: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(top)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| !["data", "steps", "elsewhere"].contains(&name.as_str()))
        .filter(|name| !name.starts_with("work-"))
        .collect();
    names.sort();
    names
}

/// Makes every folder beside the data folder that is named as a copy in the making look as if
/// it had been made more than ten minutes ago. One that was cut off in its first moment is
/// only taken away after that long.
fn made_long_ago(top: &Path) {
    let long_ago = std::time::SystemTime::now() - Duration::from_secs(11 * 60);
    for name in beside(top) {
        if name.starts_with(".restoring-") {
            let folder = fs::File::open(top.join(name)).unwrap();
            folder.set_modified(long_ago).unwrap();
        }
    }
}

/// The copy that going back has prepared and still needs. While it does, nothing offers it
/// as something that was left.
fn the_copy_that_waits(top: &Path) -> PathBuf {
    let waiting: Vec<String> = beside(top)
        .into_iter()
        .filter(|name| name.starts_with(".restoring-"))
        .collect();
    assert_eq!(waiting.len(), 1, "{waiting:?}");
    // As the store names it, whichever way the temporary folder was given.
    top.canonicalize().unwrap().join(&waiting[0])
}

fn holds_what_was_before(folder: &Path) {
    let home = Home::open(folder).unwrap().only_what_is_there();
    let before = Store::open(home, Arc::new(SystemClock)).unwrap();
    assert_eq!(titles(&before), "one, two");
    assert_eq!(open_claims(&before), 1);
    let said: i64 = one(&before, "SELECT count(*) FROM comments");
    assert_eq!(said, 1);
    assert_eq!(
        before.snapshots().unwrap().len(),
        2,
        "the backups stay with it"
    );
}

fn is_from_the_backup(store: &Store) {
    assert_eq!(titles(store), "one");
    assert_eq!(open_claims(store), 0);
    let why: String = one(store, "SELECT end_reason FROM claims");
    assert_eq!(why, "went back");
    let note: String = one(store, "SELECT reason FROM handoffs");
    assert!(
        note.starts_with("Nonlinear restored a backup from "),
        "{note}"
    );
    assert!(note.contains("isn't here any more"), "{note}");
    let said: i64 = one(store, "SELECT count(*) FROM comments");
    assert_eq!(said, 0);
    // The attached file came along.
    let sha: String = one(store, "SELECT sha FROM attachment_versions");
    assert_eq!(
        fs::read(store.blob_path(&sha).unwrap()).unwrap(),
        b"in a file"
    );
}

#[test]
fn going_back_puts_the_backup_in_the_place_of_the_data_folder_and_keeps_what_was_there() {
    let mut p = place();
    let settings = serde_json::from_value(json!({
        "name":"Personal","company":"service","limits":{"day":"no","month":"no","month_day":31}
    }))
    .unwrap();
    let key = p
        .store
        .save_company_key(&owner_ctx(), None, &settings, None)
        .unwrap();
    let seen = p.store.company_key(key).unwrap().row.changed_at;
    p.store
        .company_key_state(&owner_ctx(), key, seen, false, None, None)
        .unwrap();
    p.store
        .pick_key_model(&owner_ctx(), key, "model-a")
        .unwrap();
    let snapshot = worked(&p.store, p.top.path());
    let week: nonlinear_core::Allowance = nonlinear_core::Limit {
        name: "Week".into(),
        used: 93.,
        window: Some(10080),
        full_again: Some(p.clock.now() + 86_400_000),
    }
    .into();
    let read = |store: &Store| {
        store
            .save_allowances(
                nonlinear_core::AiProgram::Claude,
                None,
                std::slice::from_ref(&week),
            )
            .unwrap();
        store
            .worth_a_notice(0, 100)
            .unwrap()
            .iter()
            .any(|n| n.kind == nonlinear_wire::InboxKind::AccountLow)
    };
    assert!(read(&p.store));
    let seen = p.store.company_key(key).unwrap().row.changed_at;
    p.store
        .company_key_state(&owner_ctx(), key, seen, true, None, None)
        .unwrap();
    p.clock.advance(61_000);

    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    assert_eq!(ready.to, snapshot.at);
    assert!(
        ready.kept_as.starts_with("Nonlinear before "),
        "{}",
        ready.kept_as
    );
    assert_eq!(ready.ended, 1);
    assert_eq!(ready.missing, [] as [&str; 0]);
    // A backup of how it is now comes first, and it has what the chosen one lacks.
    let now = ready.backed_up.clone().expect("a backup of now");
    assert!(now.at > snapshot.at);
    assert_eq!(p.store.snapshots().unwrap()[0], now);
    // Until the change, the data folder is as it was.
    assert_eq!(titles(&p.store), "one, two");
    assert_eq!(open_claims(&p.store), 1);
    let waiting = beside(p.top.path());
    assert_eq!(waiting.len(), 1);
    assert!(waiting[0].starts_with(".restoring-"), "{waiting:?}");

    // The server stops, and closes its store.
    let kept_as = ready.kept_as.clone();
    p.close();
    let whole = all_in(&p.data);
    let home = Home::open(&p.data).unwrap();
    let went = go_back(ready, home).unwrap();

    assert_eq!(went.to, snapshot.at);
    let above = p.data.parent().unwrap().to_owned();
    assert_eq!(went.kept_as, above.join(&kept_as));
    // What was there is whole, byte by byte, under its new name.
    assert_eq!(all_in(&went.kept_as), whole);
    assert_eq!(beside(p.top.path()), [kept_as.as_str()]);

    // The next start has the backup, says so once, and takes its note away.
    assert!(p.data.join(".going-back").exists());
    p.again();
    assert_eq!(p.store.after_going_back().unwrap(), Some(went.clone()));
    is_from_the_backup(&p.store);
    assert!(!read(&p.store), "the same allowance was already announced");
    // A choice in the backup must not revive permission to spend.
    assert!(p.store.key_picks().unwrap().is_empty());
    assert_eq!(
        p.store.company_key(key).unwrap().row.state,
        nonlinear_wire::KeyState::Paused
    );
    let told = notices(&p.store);
    let about: Vec<&String> = told
        .iter()
        .filter(|text| text.starts_with(WENT_BACK))
        .collect();
    assert_eq!(about.len(), 1, "{told:?}");
    assert!(
        about[0].contains(&format!("is in the folder \"{kept_as}\"")),
        "{}",
        about[0]
    );
    assert!(
        about[0].contains("nothing in it was changed"),
        "{}",
        about[0]
    );
    assert!(
        about[0].contains("By hand instead: quit Nonlinear"),
        "{}",
        about[0]
    );
    assert!(!p.data.join(".going-back").exists());
    assert_eq!(p.store.after_going_back().unwrap(), None);
    assert_eq!(notices(&p.store), told);
    assert_eq!(p.store.left_by_going_back(), []);
    holds_what_was_before(&went.kept_as);
}

#[test]
fn what_was_prepared_and_never_used_can_be_taken_away() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    drop(ready);
    let left = p.store.left_by_going_back();
    assert_eq!(left.len(), 1);
    assert_eq!(left[0].to, snapshot.at);
    assert!(left[0].bytes > snapshot.bytes, "{left:?}");
    assert_eq!(
        beside(p.top.path()),
        [left[0].folder.file_name().unwrap().to_str().unwrap()]
    );

    // A start says that nothing came of it, once.
    assert_eq!(p.store.after_going_back().unwrap(), None);
    assert_eq!(p.store.after_going_back().unwrap(), None);
    let told = notices(&p.store);
    let about: Vec<&String> = told
        .iter()
        .filter(|text| text.starts_with(NOT_GONE_BACK))
        .collect();
    assert_eq!(about.len(), 1, "{told:?}");
    assert!(!about[0].contains("open Settings"), "{}", about[0]);
    assert!(about[0].contains("Nothing was changed"), "{}", about[0]);

    assert_eq!(
        p.store.take_away_what_going_back_left().unwrap(),
        [] as [PathBuf; 0]
    );
    assert_eq!(beside(p.top.path()), [] as [&str; 0]);
    assert_eq!(p.store.left_by_going_back(), []);
    assert!(
        notices(&p.store)
            .iter()
            .all(|text| !text.starts_with(NOT_GONE_BACK))
    );
    assert_eq!(titles(&p.store), "one, two");
    assert_eq!(open_claims(&p.store), 1);
}

/// Only an empty folder can go without proof of what made it.
#[test]
fn what_was_cut_off_in_its_first_moment_goes_at_the_next_start() {
    let p = place();
    worked(&p.store, p.top.path());
    let above = p.data.parent().unwrap();
    let (empty, half, somebodys) = (
        above.join(".restoring-11111111"),
        above.join(".restoring-22222222"),
        above.join(".restoring-33333333"),
    );
    for folder in [&empty, &half, &somebodys] {
        fs::create_dir(folder).unwrap();
    }
    fs::write(half.join(".going-back"), "{\"ending\":\"2222").unwrap();
    // A folder that only has such a name, with something in it: after the change, the data
    // folder from before is one for a moment.
    fs::write(somebodys.join(".going-back"), "{\"ending\":\"3333").unwrap();
    fs::write(somebodys.join("nonlinear.db"), "somebody's").unwrap();

    assert_eq!(p.store.left_by_going_back(), []);
    // Not while they are new: another Nonlinear beside this one may just be making its own.
    assert_eq!(p.store.after_going_back().unwrap(), None);
    assert_eq!(beside(p.top.path()).len(), 3);
    assert_eq!(
        p.store.take_away_what_going_back_left().unwrap(),
        [] as [PathBuf; 0]
    );
    assert_eq!(beside(p.top.path()).len(), 3);
    // Ten minutes later only the empty one goes.
    made_long_ago(p.top.path());
    assert_eq!(p.store.after_going_back().unwrap(), None);
    // Nothing of it is worth a notice, and so nobody is told that it was stopped.
    let told = notices(&p.store);
    assert!(
        told.iter().all(|text| !text.starts_with(NOT_GONE_BACK)),
        "{told:?}"
    );
    assert_eq!(
        beside(p.top.path()),
        [".restoring-22222222", ".restoring-33333333"]
    );
    assert_eq!(
        fs::read(half.join(".going-back")).unwrap(),
        b"{\"ending\":\"2222"
    );
    assert_eq!(fs::read_dir(&somebodys).unwrap().count(), 2);
    assert_eq!(
        p.store.take_away_what_going_back_left().unwrap(),
        [] as [PathBuf; 0]
    );
    assert_eq!(
        fs::read(somebodys.join("nonlinear.db")).unwrap(),
        b"somebody's"
    );
    // Nothing of it is worth a notice.
    assert!(
        notices(&p.store)
            .iter()
            .all(|text| !text.starts_with(NOT_GONE_BACK))
    );
}

#[test]
fn nothing_but_what_going_back_prepared_is_ever_taken_away() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    // Cut off there, as far as this store knows.
    drop(p.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    let left = p.store.left_by_going_back().remove(0).folder;
    let whole = all_in(&p.data);
    let refuse = |folder: &Path| {
        let refused = take_away_leftover(folder).unwrap_err().to_string();
        assert!(
            refused.contains("Nonlinear didn’t prepare the folder below for a backup restore."),
            "{refused}"
        );
    };
    // The data folder, a backup, and a folder that is only named so: after the change, the
    // folder from before has such a name for a moment.
    refuse(&p.data);
    refuse(&snapshot.dir);
    let named = p.top.path().join(".restoring-0123abcd");
    fs::create_dir(&named).unwrap();
    fs::write(named.join("nonlinear.db"), "the owner's").unwrap();
    refuse(&named);
    // Nor one with the note of another folder in it, as the data folder has after the change.
    fs::copy(left.join(".going-back"), named.join(".going-back")).unwrap();
    refuse(&named);
    assert_eq!(
        fs::read(named.join("nonlinear.db")).unwrap(),
        b"the owner's"
    );
    assert_eq!(p.store.left_by_going_back().len(), 1);
    // What the owner put into the one that was prepared stays, with the folder.
    fs::write(left.join("mine.txt"), "mine").unwrap();
    assert!(!take_away_leftover(&left).unwrap());
    assert_eq!(fs::read_dir(&left).unwrap().count(), 2);
    assert!(left.join(".going-back").is_file());
    assert_eq!(p.store.left_by_going_back()[0].folder, left);
    assert_eq!(all_in(&p.data), whole);
}

#[test]
fn files_named_like_upgrade_copies_in_what_was_prepared_stay() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    drop(p.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    let left = p.store.left_by_going_back().remove(0).folder;
    fs::write(left.join("before-upgrade-1.db"), "a copy").unwrap();
    fs::write(left.join("before-upgrade.partial"), "half a copy").unwrap();
    fs::write(left.join(".going-back-new"), "mine").unwrap();
    assert!(!take_away_leftover(&left).unwrap());
    assert_eq!(
        fs::read(left.join("before-upgrade-1.db")).unwrap(),
        b"a copy"
    );
    assert_eq!(
        fs::read(left.join("before-upgrade.partial")).unwrap(),
        b"half a copy"
    );
    assert_eq!(fs::read(left.join(".going-back-new")).unwrap(), b"mine");
}

/// What only a moment in the middle shows: the folder from before, under the name that a copy
/// has while it waits.
#[test]
fn in_the_moment_after_the_change_the_folder_from_before_is_nobodys_to_take_away() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let waiting = the_copy_that_waits(p.top.path());
    let (top, data, clock) = (p.top.path().to_owned(), p.data.clone(), p.clock.clone());
    let Place {
        store, top: _keep, ..
    } = p;
    drop(store);
    let whole = all_in(&data);
    let home = Home::open(&data).unwrap();

    let seen = std::cell::Cell::new(false);
    let went = go_back_with(ready, home, |step| {
        if step != Step::InPlace {
            return;
        }
        seen.set(true);
        // As when it is cut off right here, and started again.
        assert_eq!(
            all_in(&waiting),
            whole,
            "the folder from before, under the other name"
        );
        let refused = take_away_leftover(&waiting).unwrap_err().to_string();
        assert!(
            refused.contains("Nonlinear didn’t prepare the folder below for a backup restore."),
            "{refused}"
        );
        let store = open_with(&top, clock.clone());
        assert_eq!(store.left_by_going_back(), []);
        assert_eq!(
            store.take_away_what_going_back_left().unwrap(),
            [] as [PathBuf; 0]
        );
        assert_eq!(all_in(&waiting), whole);
        // The start gives it its name.
        let went = store.after_going_back().unwrap().expect("it went back");
        assert!(!waiting.exists());
        assert_eq!(all_in(&went.kept_as), whole);
        is_from_the_backup(&store);
    })
    .unwrap();
    assert!(seen.get());
    assert_eq!(all_in(&went.kept_as), whole);
    assert_eq!(beside(&top).len(), 1, "{:?}", beside(&top));
}

#[test]
fn the_folder_from_before_never_takes_the_place_of_another() {
    let mut p = place();
    let snapshot = worked(&p.store, p.top.path());
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    // The owner has one of that name already, from going back earlier today.
    let above = p.data.parent().unwrap().to_owned();
    let taken = above.join(&ready.kept_as);
    fs::create_dir(&taken).unwrap();
    fs::write(taken.join("mine.txt"), "from the first time").unwrap();
    // And an empty folder has the next name. A plain change of names would take its place
    // without a word: the disk allows that for a folder with nothing in it.
    let empty = above.join(format!("{} (2)", ready.kept_as));
    fs::create_dir(&empty).unwrap();
    let which = fs::metadata(&empty).unwrap().ino();
    let second = format!("{} (3)", ready.kept_as);
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    assert_eq!(went.kept_as, above.join(&second));
    assert_eq!(fs::metadata(&empty).unwrap().ino(), which);
    assert_eq!(fs::read_dir(&empty).unwrap().count(), 0);
    assert_eq!(
        fs::read(taken.join("mine.txt")).unwrap(),
        b"from the first time"
    );
    assert_eq!(fs::read_dir(&taken).unwrap().count(), 1);
    p.again();
    // The start says the name that it really has.
    assert_eq!(p.store.after_going_back().unwrap(), Some(went));
    let told = notices(&p.store).join("\n");
    assert!(
        told.contains(&format!("is in the folder \"{second}\"")),
        "{told}"
    );
    holds_what_was_before(&above.join(&second));
}

/// Every name is taken, or the disk refuses. It went back all the same, and says where the
/// folder from before is.
#[test]
fn a_folder_from_before_that_cant_get_its_name_is_still_told_and_named_later() {
    let mut p = place();
    let disk = TempDir::new().unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(disk.path()), None)
        .unwrap();
    let snapshot = worked(&p.store, p.top.path());
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let above = p.data.parent().unwrap().to_owned();
    let waiting = the_copy_that_waits(p.top.path());
    let wanted = ready.kept_as.clone();
    // A hundred names are tried.
    fs::create_dir(above.join(&wanted)).unwrap();
    for number in 2..=100 {
        fs::create_dir(above.join(format!("{wanted} ({number})"))).unwrap();
    }
    p.close();
    let whole = all_in(&p.data);
    let went = go_back(ready, Home::open(&p.data).unwrap()).expect("it went back all the same");
    assert_eq!(went.kept_as, waiting);
    assert_eq!(all_in(&waiting), whole);

    p.again();
    assert_eq!(p.store.after_going_back().unwrap(), Some(went));
    is_from_the_backup(&p.store);
    let told = notices(&p.store).join("\n");
    let name = waiting.file_name().unwrap().to_str().unwrap();
    assert!(
        told.contains(&format!("is in the folder \"{name}\"")),
        "{told}"
    );
    assert!(
        told.contains("The Finder doesn't show that folder"),
        "{told}"
    );
    // It isn't what going back left to take away.
    assert_eq!(p.store.left_by_going_back(), []);
    assert_eq!(
        p.store.take_away_what_going_back_left().unwrap(),
        [] as [PathBuf; 0]
    );
    assert_eq!(all_in(&waiting), whole);

    // The first start took the second copy out of the note. With all the
    // names still occupied the next start has nothing new to say.
    p.close();
    p.again();
    assert!(
        p.store
            .after_going_back()
            .unwrap()
            .unwrap()
            .second
            .is_none()
    );
    assert_eq!(
        one::<i64>(
            &p.store,
            "SELECT count(*) FROM asks WHERE question LIKE 'Nonlinear went back to a backup.%'"
        ),
        1
    );

    // Once a name is free, the next start gives it that, and says so instead.
    fs::remove_dir(above.join(format!("{wanted} (7)"))).unwrap();
    p.close();
    p.again();
    let went = p
        .store
        .after_going_back()
        .unwrap()
        .expect("still to be told");
    assert_eq!(went.kept_as, above.join(format!("{wanted} (7)")));
    assert_eq!(all_in(&went.kept_as), whole);
    assert!(!waiting.exists());
    let told = notices(&p.store);
    let about: Vec<&String> = told
        .iter()
        .filter(|text| text.starts_with(WENT_BACK))
        .collect();
    assert_eq!(about.len(), 1, "{told:?}");
    assert!(
        about[0].contains(&format!("is in the folder \"{wanted} (7)\"")),
        "{}",
        about[0]
    );
    assert_eq!(p.store.after_going_back().unwrap(), None);
}

#[test]
fn what_isnt_as_it_was_prepared_changes_nothing() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let whole_before = titles(&p.store);

    // No backup of this folder.
    for tried in [&p.data, &snapshot.dir.join("nonlinear.db"), Path::new("")] {
        let refused = p.store.get_ready_to_go_back(tried).unwrap_err();
        assert!(matches!(refused, CoreError::NotFound(_)), "{refused:?}");
        assert!(refused.to_string().contains("Nothing changed"), "{refused}");
    }
    assert_eq!(beside(p.top.path()), [] as [&str; 0]);

    // Another folder is held than the one that it was prepared for.
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let other = Home::open(&p.top.path().join("other")).unwrap();
    let refused = go_back(ready, other).unwrap_err().to_string();
    assert!(refused.contains("Nothing changed"), "{refused}");
    // What was prepared is taken away again, because nobody goes on with it.
    assert_eq!(beside(p.top.path()), ["other"]);
    assert_eq!(titles(&p.store), whole_before);

    // The copy is gone by the time of the change.
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let copy = the_copy_that_waits(p.top.path());
    fs::rename(&copy, p.top.path().join("moved away")).unwrap();
    let Place {
        store, data, top, ..
    } = p;
    drop(store);
    let whole = all_in(&data);
    let refused = go_back(ready, Home::open(&data).unwrap())
        .unwrap_err()
        .to_string();
    assert!(refused.contains("Nothing changed"), "{refused}");
    assert_eq!(all_in(&data), whole);
    assert_eq!(beside(top.path()), ["moved away", "other"]);

    // The note and folder are still there, but the prepared database isn't intact.
    for missing in [false, true] {
        let p = place();
        let snapshot = worked(&p.store, p.top.path());
        let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
        let database = the_copy_that_waits(p.top.path()).join("nonlinear.db");
        if missing {
            fs::rename(database, p.top.path().join("moved aside")).unwrap();
        } else {
            fs::write(database, b"four").unwrap();
        }
        drop(p.store);
        let whole = all_in(&p.data);
        let refused = go_back(ready, Home::open(&p.data).unwrap()).unwrap_err();
        assert!(refused.to_string().contains("Nothing changed"), "{refused}");
        assert!(
            refused.to_string().contains("copy of the backup changed"),
            "{refused}"
        );
        assert_eq!(all_in(&p.data), whole);
    }
}

#[test]
fn a_damaged_database_is_no_reason_not_to_go_back() {
    let mut p = place();
    let snapshot = worked(&p.store, p.top.path());
    p.close();
    let (page, size) = damage(&p, "comments");
    p.again();
    let refused = p.store.back_up().unwrap_err();
    assert!(refused.is_damage(), "{refused}");
    // Nobody can count what would be lost, and that keeps nobody from it.
    assert_eq!(p.store.not_in_backup(&snapshot.dir).unwrap(), None);

    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    // There can be no backup of it. The folder is kept whole instead.
    assert_eq!(ready.backed_up, None);
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    // The damaged one is kept, as it was.
    let kept = fs::read(went.kept_as.join("nonlinear.db")).unwrap();
    assert!(
        kept[(page - 1) * size..page * size]
            .iter()
            .all(|byte| *byte == 0)
    );
    p.again();
    assert_eq!(p.store.after_going_back().unwrap(), Some(went));
    is_from_the_backup(&p.store);
    // The owner hears that this one can't be undone in the same way, and why.
    let told = the_notice(&p.store);
    assert!(
        told.contains(
            "There is no backup of how it was just before, because that database was damaged."
        ),
        "{told}"
    );
    assert!(
        !told.contains("To undo this, follow the same steps to restore"),
        "{told}"
    );
    // The earlier backups came along all the same.
    assert_eq!(listed(&p.store), [snapshot.at]);
}

#[test]
fn a_damaged_list_is_not_a_folder_of_files_left_behind() {
    for saved in [true, false] {
        let mut p = place();
        let snapshot = worked(&p.store, p.top.path());
        if saved {
            p.store
                .start_state(None)
                .remember(
                    "work",
                    nonlinear_core::file_states::Why::First,
                    None,
                    &Default::default(),
                )
                .unwrap();
        }
        p.close();
        damage(&p, "file_states");
        p.again();
        let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
        p.close();
        go_back(ready, Home::open(&p.data).unwrap()).unwrap();
        p.again();
        p.store.after_going_back().unwrap();
        let told = the_notice(&p.store);
        assert!(!told.contains("couldn't bring the saved files"), "{told}");
        assert_eq!(
            told.contains("lists of saved work folders"),
            saved,
            "{told}"
        );
        assert_eq!(p.data.join("states").exists(), saved);
    }
}

/// A file that the backup doesn't have whole is missing after Nonlinear went back. The owner
/// hears which, and where to look.
#[test]
fn the_owner_is_told_which_attached_files_the_backup_doesnt_have() {
    let mut p = place();
    let snapshot = worked(&p.store, p.top.path());
    p.clock.advance(61_000);
    // Gone from the data folder and from the backups. So the backup of now can't mend it.
    let aside = p.top.path().join("steps");
    fs::create_dir(&aside).unwrap();
    for files in [p.data.join("files"), p.data.join("backups/files")] {
        let mut left = vec![files];
        while let Some(next) = left.pop() {
            for entry in fs::read_dir(&next).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    left.push(path);
                } else {
                    let name = format!("{}", fs::read_dir(&aside).unwrap().count());
                    fs::rename(&path, aside.join(name)).unwrap();
                }
            }
        }
    }
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    assert_eq!(ready.missing, ["a.txt"]);
    p.close();
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    let told = the_notice(&p.store);
    assert!(
        told.contains(
            "These attachments are missing because the backup didn't contain complete copies: \
             \"a.txt\". Look for them in that folder."
        ),
        "{told}"
    );
}

/// Somebody has put a file on a new issue and not filed it. After going back the draft is there
/// again, and it can be filed, also if it was thrown away since, with its file.
#[test]
fn a_draft_comes_back_with_its_file() {
    let mut p = place();
    let sha = draft_with_file(&p.store, b"in a draft");
    let live = p.data.join("files").join(&sha[..2]).join(&sha);
    let first = p.store.back_up().unwrap();
    put_draft_away(&p.store);
    fs::remove_file(&live).unwrap();
    p.clock.advance(61_000);
    goes_back(&mut p, &first);
    assert_eq!(fs::read(&live).unwrap(), b"in a draft");

    // It stays as long as the draft, however long that takes.
    p.clock.advance(30 * 24 * 3_600_000);
    p.store.forget_unattached().unwrap();
    assert_eq!(p.store.drafts().unwrap()[0].key, FILE_DRAFT);
    let id = issue(&p.store, "Filed");
    p.store
        .attach(&owner_ctx(), &id, "my notes.txt", &sha)
        .unwrap();
}

/// Backups from before they had the files of drafts are still there. The backup that is made
/// before going back brings such a file along, if the draft is still there. Else the owner hears
/// that it is missing.
#[test]
fn an_older_backup_that_has_a_draft_without_its_file_can_be_gone_back_to() {
    for is_still_there in [true, false] {
        let mut p = place();
        let sha = draft_with_file(&p.store, b"in a draft");
        let first = p.store.back_up().unwrap();
        let kept = p.data.join("backups/files").join(&sha[..2]).join(&sha);
        if kept.exists() {
            fs::remove_file(&kept).unwrap();
        }
        if !is_still_there {
            put_draft_away(&p.store);
        }
        p.clock.advance(61_000);
        let ready = p.store.get_ready_to_go_back(&first.dir).unwrap();
        let missing: &[&str] = if is_still_there {
            &[]
        } else {
            &["a file in a draft"]
        };
        assert_eq!(ready.missing, missing);
        p.close();
        go_back(ready, Home::open(&p.data).unwrap()).unwrap();
        p.again();
        p.store.after_going_back().unwrap();
        assert_eq!(p.store.drafts().unwrap()[0].key, FILE_DRAFT);
        assert_eq!(
            the_notice(&p.store).contains("\"a file in a draft\""),
            !is_still_there
        );
    }
}

/// Taking away goes by the path. If the folder at that path isn't the one that was looked at
/// any more, nothing is taken: after a change of places it would be the data folder from
/// before.
#[test]
fn nothing_is_taken_away_from_a_folder_that_changed_after_it_was_looked_at() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    drop(p.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    let left = p.store.left_by_going_back().remove(0).folder;
    let Place {
        store, data, top, ..
    } = p;
    drop(store);
    let whole = all_in(&data);
    let moved = top.path().join("moved");
    let refused = take_away_leftover_with(&left, || {
        // The two change places, as going back does it.
        fs::rename(&data, &moved).unwrap();
        fs::rename(&left, &data).unwrap();
        fs::rename(&moved, &left).unwrap();
    })
    .unwrap_err()
    .to_string();
    assert!(refused.contains("Nothing was removed from it"), "{refused}");
    // The folder from before, under the name of what was prepared, has everything.
    assert_eq!(all_in(&left), whole);
}

/// Two backups in one hour, one a day later, and then none for a day: all are still listed, and
/// by the rules the next backup takes the oldest one away. Gives back that one.
fn an_old_backup_whose_time_is_up(p: &Place) -> Snapshot {
    issue(&p.store, "one");
    let chosen = p.store.back_up().unwrap();
    p.clock.advance(5 * 60_000);
    issue(&p.store, "two");
    let later = p.store.back_up().unwrap();
    // Not two days without one, or what was before that would stay.
    p.clock.advance(24 * 3_600_000);
    p.store.back_up().unwrap();
    p.clock.advance(24 * 3_600_000);
    let listed = p.store.snapshots().unwrap();
    assert!(listed.contains(&chosen) && listed.contains(&later));
    chosen
}

/// Making the backup of now leaves even the oldest backups alone.
#[test]
fn the_backup_of_now_never_takes_away_the_backup_that_was_chosen() {
    let mut p = place();
    let chosen = an_old_backup_whose_time_is_up(&p);
    assert_eq!(
        p.store
            .not_in_backup(&chosen.dir)
            .unwrap()
            .map(|n| n.issues),
        Some(1)
    );

    let ready = p.store.get_ready_to_go_back(&chosen.dir).unwrap();
    assert_eq!(ready.to, chosen.at);
    assert!(ready.backed_up.is_some());
    assert!(p.store.snapshots().unwrap().contains(&chosen));

    p.close();
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    assert!(p.store.after_going_back().unwrap().is_some());
    assert_eq!(titles(&p.store), "one");
}

/// The same in the second folder, which has a copy of each backup.
#[test]
fn nor_does_it_take_away_the_second_copy_of_the_backup_that_was_chosen() {
    let p = place();
    let elsewhere = p.top.path().join("second");
    fs::create_dir(&elsewhere).unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(&elsewhere), None)
        .unwrap();
    let chosen = an_old_backup_whose_time_is_up(&p);
    let own = p.store.second_folder().unwrap().unwrap().own;
    let copy = own.join(chosen.dir.file_name().unwrap());
    assert!(copy.join("nonlinear.db").is_file());

    let ready = p.store.get_ready_to_go_back(&chosen.dir).unwrap();
    assert!(copy.join("nonlinear.db").is_file(), "the second copy");
    assert!(chosen.dir.join("nonlinear.db").is_file(), "the first copy");
    ready.give_up();

    // It was only kept for that long. The next backups go by the rules again. The one of now
    // isn't in the second folder, so that one has a gap, and two days more until it goes there.
    p.clock.advance(3_600_000);
    p.store.back_up().unwrap();
    assert!(!chosen.dir.exists());
    for _ in 0..2 {
        p.clock.advance(24 * 3_600_000);
        p.store.back_up().unwrap();
    }
    assert!(!copy.exists());
}

/// Nothing new can be made beside the data folder while this is held.
struct NoRoom<'a>(&'a Path);

impl NoRoom<'_> {
    fn set(&self, mode: u32) {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(self.0, fs::Permissions::from_mode(mode)).unwrap();
    }
}

impl Drop for NoRoom<'_> {
    fn drop(&mut self) {
        self.set(0o755);
    }
}

/// Whoever was refused holds nothing back either.
#[test]
fn a_backup_is_only_kept_from_the_rules_while_nonlinear_goes_back_to_it() {
    let p = place();
    let chosen = an_old_backup_whose_time_is_up(&p);
    let no_room = NoRoom(p.top.path());
    let failed = p
        .store
        .get_ready_to_go_back_with(&chosen.dir, |step| {
            if step == Step::BackedUp {
                no_room.set(0o555);
            }
        })
        .unwrap_err()
        .to_string();
    drop(no_room);
    // The backup that was chosen is still there, so this is true.
    assert!(failed.contains("Nothing changed"), "{failed}");
    assert!(chosen.dir.join("nonlinear.db").is_file());
    assert_eq!(beside(p.top.path()), [] as [&str; 0]);

    p.clock.advance(3_600_000);
    p.store.back_up().unwrap();
    assert!(!chosen.dir.exists());
}

/// "Nothing was changed" is only said when that is so. If the backup that was chosen is gone
/// by the time something fails, the words say that.
#[test]
fn nothing_was_changed_is_never_said_when_the_chosen_backup_is_gone() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    p.clock.advance(61_000);
    // Something else takes it away, after the backup of now and before it is copied.
    let gone = p.top.path().join("gone");
    let failed = p
        .store
        .get_ready_to_go_back_with(&snapshot.dir, |step| {
            if step == Step::BackedUp {
                fs::rename(&snapshot.dir, &gone).unwrap();
            }
        })
        .unwrap_err()
        .to_string();
    assert!(
        failed.starts_with("Nonlinear couldn't restore the backup."),
        "{failed}"
    );
    assert!(!failed.contains("Nothing changed"), "{failed}");
    assert!(
        failed.contains("The backup that you chose isn't there any more"),
        "{failed}"
    );
    assert_eq!(beside(p.top.path()), ["gone"]);
}

/// What the words of a refused change say while Nonlinear goes back.
fn is_told_to_wait<T: std::fmt::Debug>(refused: Result<T, CoreError>, what: &str) {
    let refused = refused.expect_err(what);
    assert!(
        matches!(refused, CoreError::GoingBack),
        "{what}: {refused:?}"
    );
    assert_eq!(
        refused.to_string(),
        "Nonlinear is restoring a backup. Nothing was saved. Try again in a minute."
    );
}

/// What somebody did between the press and the stop would be gone without a word. So nobody
/// can do anything then, and everybody can still look.
#[test]
fn from_the_press_to_the_stop_nonlinear_takes_no_changes() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let a = Ctx {
        actor: Actor::Crew(1),
        session: None,
        request_id: None,
    };
    p.clock.advance(61_000);
    let events = || {
        one::<i64>(
            &p.store,
            "SELECT count(*) FROM events WHERE actor <> 'system'",
        )
    };
    let before = events();

    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    assert!(p.store.is_going_back());
    is_told_to_wait(p.store.comment(&again(&a), "TST-1", "more"), "an agent");
    is_told_to_wait(
        p.store.claim(&again(&a), "TST-2", false, &[]),
        "an agent's claim",
    );
    is_told_to_wait(p.store.add_team(&owner_ctx(), "NEW", "New"), "the owner");
    is_told_to_wait(p.store.make_linear_key_name(), "a new name for a key");
    is_told_to_wait(
        p.store.save_blob(&owner_ctx(), &b"a file"[..]),
        "a file that is sent",
    );
    // Neither a second going back, nor taking away what the first one needs.
    is_told_to_wait(p.store.get_ready_to_go_back(&snapshot.dir), "a second one");
    is_told_to_wait(p.store.take_away_what_going_back_left(), "taking away");
    assert_eq!(p.store.left_by_going_back(), []);
    assert_eq!(events(), before);
    // Looking goes on.
    assert_eq!(titles(&p.store), "one, two");
    assert_eq!(p.store.view_issue("TST-1").unwrap().comments.len(), 1);
    // And what Nonlinear notes by itself, such as a backup.
    p.clock.advance(3_600_000);
    p.store.back_up().unwrap();
    p.store.tick().unwrap();

    // Given up: changes go on at once.
    ready.give_up();
    assert!(!p.store.is_going_back());
    p.store.comment(&again(&a), "TST-1", "more").unwrap();
    assert_eq!(events(), before + 1);
    assert_eq!(beside(p.top.path()), [] as [&str; 0]);
}

/// Refused at any step, changes go on at once too.
#[test]
fn going_back_that_is_refused_lets_changes_go_on() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    p.clock.advance(61_000);
    // No such backup.
    p.store
        .get_ready_to_go_back(&snapshot.dir.join("no"))
        .unwrap_err();
    assert!(!p.store.is_going_back());
    issue(&p.store, "three");
    // Nothing can be made beside the data folder.
    let no_room = NoRoom(p.top.path());
    let seen = std::cell::Cell::new(false);
    p.store
        .get_ready_to_go_back_with(&snapshot.dir, |step| {
            if step == Step::BackedUp {
                no_room.set(0o555);
                // Until here it took none.
                seen.set(p.store.is_going_back());
            }
        })
        .unwrap_err();
    drop(no_room);
    assert!(seen.get());
    assert!(!p.store.is_going_back());
    issue(&p.store, "four");
    assert_eq!(titles(&p.store), "one, two, three, four");
}

/// A change that has begun gets through, and is in the backup of now. One that only waits
/// for its turn is refused.
#[test]
fn a_change_that_is_under_way_is_in_the_backup_of_now() {
    use std::sync::mpsc;
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    p.clock.advance(61_000);
    let store = &p.store;
    let ready = thread::scope(|s| {
        let (tell, begun) = mpsc::channel();
        let (go_on, goes_on) = mpsc::channel::<()>();
        let (said, is_said) = mpsc::channel();
        let under_way = s.spawn(move || {
            store.write(&owner_ctx(), "note", &(), |tx| {
                tell.send(()).unwrap();
                goes_on.recv().unwrap();
                tx.conn.execute(
                    "INSERT INTO brain(kind, text, author, at) VALUES('learned', 'under way', \
                     'owner', ?1)",
                    [tx.now],
                )?;
                let id = tx.conn.last_insert_rowid();
                tx.event("brain.add", None, Value::Null, json!({ "id": id }))
            })
        });
        begun.recv().unwrap();
        let dir = snapshot.dir.clone();
        let going = s.spawn(move || {
            let ready = store.get_ready_to_go_back(&dir);
            said.send(()).unwrap();
            ready
        });
        let soon = Duration::from_millis(300);
        assert!(is_said.recv_timeout(soon).is_err(), "it didn't wait");
        // On a busy Mac it can take longer than that until going back has asked at all.
        let since = Instant::now();
        while !store.is_going_back() {
            assert!(since.elapsed() < Duration::from_secs(120), "it never asked");
            thread::sleep(Duration::from_millis(2));
        }
        // It waits for its turn, and going back has asked first.
        let waits = s.spawn(|| store.add_team(&owner_ctx(), "LATE", "Late"));
        thread::sleep(soon);
        go_on.send(()).unwrap();
        under_way.join().unwrap().unwrap();
        is_told_to_wait(waits.join().unwrap(), "one that waited for its turn");
        going.join().unwrap().unwrap()
    });
    let of_now = ready.backed_up.as_ref().unwrap().dir.join("nonlinear.db");
    let of_now = rusqlite::Connection::open(of_now).unwrap();
    let notes: String = of_now
        .query_row("SELECT group_concat(text) FROM brain", [], |row| row.get(0))
        .unwrap();
    assert_eq!(notes, "under way");
    ready.give_up();
}

/// Whether a name in the file of a folder counts, for somebody whom nobody knows.
fn name_counts(p: &Place, folder: &str) -> NameCounts {
    let from = nonlinear_wire::Place {
        program: "test".into(),
        folder: p.top.path().into(),
        worktree: None,
        session: None,
        program_run: None,
        settings: None,
    };
    p.store
        .name_in_folder("agent-a", Path::new(folder), None, false, &from)
        .unwrap()
}

/// The question would be gone after it, so it isn't asked. And that is no fault of whoever
/// starts in the folder.
#[test]
fn nobody_is_asked_about_a_folder_while_nonlinear_goes_back() {
    let p = place();
    p.store.ask_about_folders(&owner_ctx(), true).unwrap();
    let snapshot = worked(&p.store, p.top.path());
    p.clock.advance(61_000);
    let before: i64 = one(&p.store, "SELECT count(*) FROM asks");
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    assert_eq!(name_counts(&p, "/work"), NameCounts::NotNow);
    assert_eq!(one::<i64>(&p.store, "SELECT count(*) FROM asks"), before);
    ready.give_up();
    assert_eq!(name_counts(&p, "/work"), NameCounts::Asked);
    p.store.stop_saving().unwrap();
    assert_eq!(name_counts(&p, "/work"), NameCounts::Asked);
    assert_eq!(name_counts(&p, "/new"), NameCounts::NotNow);
}

#[test]
fn what_the_owner_said_about_folders_is_that_of_the_backup() {
    let mut p = place();
    p.store.ask_about_folders(&owner_ctx(), true).unwrap();
    worked(&p.store, p.top.path());
    let answer = |p: &Place, counts| {
        let its = p.store.name_folders().unwrap().folders.remove(0);
        p.store
            .answer_name_folder(&owner_ctx(), its.id, counts, its.answered_at)
            .unwrap();
        p.clock.advance(61_000);
    };
    assert_eq!(name_counts(&p, "/before"), NameCounts::Asked);
    answer(&p, true);
    let snapshot = p.store.back_up().unwrap();
    p.clock.advance(61_000);
    answer(&p, false);
    assert_eq!(name_counts(&p, "/after"), NameCounts::Asked);
    answer(&p, true);
    assert_eq!(name_counts(&p, "/before"), NameCounts::No);
    goes_back(&mut p, &snapshot);
    assert_eq!(name_counts(&p, "/before"), NameCounts::Yes);
    assert_eq!(name_counts(&p, "/after"), NameCounts::Asked);
}

/// Goes back to a backup as the app does, and starts again.
fn goes_back(p: &mut Place, to: &Snapshot) {
    let ready = p.store.get_ready_to_go_back(&to.dir).unwrap();
    p.close();
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    assert!(p.store.after_going_back().unwrap().is_some());
}

#[test]
fn going_back_keeps_both_sources_of_the_same_record() {
    let mut p = place();
    use nonlinear_core::LINEAR;
    let page = |source: &str, number| nonlinear_core::RawPage {
        source: source.into(),
        kind: "issues".into(),
        of: None,
        records: vec![("i".into(), json!({"id":"i","number":number}))],
        cursor: None,
        done: true,
    };
    p.store.keep_raw(&owner_ctx(), &page(LINEAR, 1)).unwrap();
    p.store.keep_raw(&owner_ctx(), &page("other", 2)).unwrap();
    let saved = p.store.back_up().unwrap();
    p.store.keep_raw(&owner_ctx(), &page(LINEAR, 3)).unwrap();
    goes_back(&mut p, &saved);
    assert_eq!(
        p.store.raw(LINEAR, "issues").unwrap(),
        page(LINEAR, 1).records
    );
    assert_eq!(
        p.store.raw("other", "issues").unwrap(),
        page("other", 2).records
    );
}

/// The same agent after Nonlinear went back: it has its name, and no session until it signs
/// on again.
fn by_name(store: &Store, name: &str) -> Ctx {
    let (id, session): (i64, Option<String>) = store
        .with_reader(|conn| {
            Ok(conn.query_row(
                "SELECT id, (SELECT id FROM sessions WHERE crew_id = crew.id AND ended_at IS NULL)
                 FROM crew WHERE name = ?1",
                [name],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?)
        })
        .unwrap();
    assert_eq!(session, None, "a session of the backup goes on");
    Ctx {
        actor: Actor::Crew(id),
        session,
        request_id: Some(Uuid::new_v4()),
    }
}

fn the_notice(store: &Store) -> String {
    let all = notices(store);
    let mut about = all.iter().filter(|text| text.starts_with(WENT_BACK));
    let text = about.next().expect("the owner is told").clone();
    assert_eq!(about.next(), None);
    text
}

#[test]
fn undoing_a_restore_never_resumes_an_old_account_removal() {
    undo_removal(true);
}

#[test]
fn history_after_restore_mentions_no_sign_in_for_a_signed_out_account() {
    undo_removal(false);
}

fn undo_removal(signed_in: bool) {
    use nonlinear_core::{AiProgram, NewAccount, WhichAccount};
    let mut p = place();
    let new = NewAccount {
        label: "Second".into(),
        program: AiProgram::Claude,
        own_key: false,
        usual: false,
    };
    let folder = format!("claude-{}", Uuid::new_v4().simple());
    let id = p.store.add_account(&owner_ctx(), &new, &folder).unwrap();
    let account = WhichAccount {
        id,
        program: new.program,
    };
    let first = p.store.back_up().unwrap();
    p.clock.advance(61_000);
    p.store.remove_account(&owner_ctx(), account, &[]).unwrap();
    let mut removed = p.store.removed_accounts().unwrap().remove(0);
    removed.left.as_mut().unwrap().tried = true;
    removed.signed_in = signed_in;
    p.store.note_what_became(&removed).unwrap();

    goes_back(&mut p, &first);
    let told = the_notice(&p.store);
    assert!(
        p.store
            .accounts()
            .unwrap()
            .iter()
            .any(|a| a.which() == account)
    );
    let undo = p.store.snapshots().unwrap().remove(0);
    p.clock.advance(61_000);
    goes_back(&mut p, &undo);
    removed.left = None;
    removed.left_alone = true;
    assert_eq!(p.store.removed_accounts().unwrap(), [removed]);
    for text in [told, the_notice(&p.store)] {
        assert!(text.contains("folders of removed accounts"), "{text}");
        assert!(text.contains("Nonlinear Accounts"), "{text}");
    }
    let event = one(
        &p.store,
        "SELECT id FROM events WHERE kind = 'account.remove'",
    );
    let why = p
        .store
        .undo(&owner_ctx(), event, None)
        .unwrap_err()
        .to_string();
    assert!(why.contains("left the folder unchanged"), "{why}");
    assert_eq!(why.contains("sign-in"), signed_in, "{why}");
}

#[test]
fn a_change_of_crew_alone_needs_no_account_warning() {
    use nonlinear_core::{AiProgram, WhichAccount};
    let mut p = place();
    let usual = WhichAccount {
        program: AiProgram::Claude,
        id: None,
    };
    agent(&p.store, p.top.path(), "agent-a");
    p.store.move_crew(&owner_ctx(), &[1], usual).unwrap();
    let backup = p.store.back_up().unwrap();
    p.store.rename_crew(&owner_ctx(), 1, "agent-b").unwrap();
    agent(&p.store, p.top.path(), "agent-a");
    p.store.move_crew(&owner_ctx(), &[2], usual).unwrap();
    goes_back(&mut p, &backup);
    let text = the_notice(&p.store);
    assert!(!text.contains("Check each agent's account"), "{text}");
}

#[test]
fn going_back_keeps_the_account_of_a_run_separate_from_the_crews_choice() {
    use nonlinear_core::{AiProgram, WhichAccount};
    let mut p = place();
    let a = agent(&p.store, p.top.path(), "agent-a");
    p.store.sign_off(&again(&a)).unwrap();
    let first = WhichAccount {
        program: AiProgram::Claude,
        id: None,
    };
    let next = WhichAccount {
        program: AiProgram::Codex,
        id: None,
    };
    p.store.move_crew(&owner_ctx(), &[1], first).unwrap();
    let on = SignOn {
        program: first.program.word().into(),
        folder: p.top.path().join("work-1"),
        worktree: None,
        external_id: Some("run-1".into()),
        hooked: false,
        wrapped: true,
        take_over: false,
    };
    p.store.sign_on(&again(&a), on).unwrap();
    p.store.move_crew(&owner_ctx(), &[1], next).unwrap();
    let backup = p.store.back_up().unwrap();
    p.store.move_crew(&owner_ctx(), &[1], first).unwrap();
    goes_back(&mut p, &backup);
    // Going back ends every session and companion hold from the backup's day, while keeping
    // the account recorded on the ended run separate from the crew's restored choice.
    assert!(p.store.at_work_on().unwrap().is_empty());
    assert_eq!(
        one::<String>(
            &p.store,
            "SELECT account FROM sessions WHERE external_id = 'run-1'"
        ),
        first.program.word()
    );
    assert_eq!(p.store.account_of(1).unwrap().1.unwrap().which(), next);
    let text = the_notice(&p.store);
    assert!(text.contains("Check each agent's account"), "{text}");
}

fn spot(p: &Place, crew: i64, run: Option<(&str, &str)>) -> nonlinear_core::Spot {
    nonlinear_core::Spot::look_up(&nonlinear_wire::Place {
        program: "test".into(),
        folder: p.top.path().join(format!("work-{crew}")),
        worktree: None,
        session: run.map(|(wrapper, _)| wrapper.to_owned()),
        program_run: run.map(|(_, inner)| inner.to_owned()),
        settings: None,
    })
    .unwrap()
}

fn notice_at(p: &Place, ctx: &Ctx) -> Option<nonlinear_core::Notice> {
    let Actor::Crew(crew) = ctx.actor else {
        panic!("not on the crew")
    };
    p.store
        .notice_after(crew, Some(&spot(p, crew, None)), None)
        .unwrap()
}

/// A claim that was taken after the backup isn't in it. Its agent is at work all the same,
/// and has to hear at its next word on the issue that the claim is gone and why, as one
/// does whose claim the backup has.
#[test]
fn a_claim_from_after_the_backup_is_ended_and_its_agent_hears_why() {
    let mut p = place();
    let id = issue(&p.store, "one");
    let other = issue(&p.store, "two");
    let a = agent(&p.store, p.top.path(), "agent-a");
    let c = agent(&p.store, p.top.path(), "agent-c");
    // The backup has this claim, and it is still held when Nonlinear goes back.
    p.store.claim(&again(&c), &other, false, &[]).unwrap();
    let snapshot = p.store.back_up().unwrap();
    p.store.claim(&again(&a), &id, false, &[]).unwrap();
    p.store.comment(&again(&a), &id, "I began").unwrap();
    p.clock.advance(61_000);
    assert_eq!(p.store.agents_at_work().unwrap(), 2);

    goes_back(&mut p, &snapshot);
    let (a, c) = (by_name(&p.store, "agent-a"), by_name(&p.store, "agent-c"));
    assert_eq!(open_claims(&p.store), 0);
    let ended = "SELECT count(*) FROM claims WHERE end_reason = 'went back'";
    assert_eq!(one::<i64>(&p.store, ended), 2, "one each, and no more");
    let said = notice_at(&p, &a).expect("it is told").line;
    assert_eq!(
        said,
        "Your claim on TST-1 ended less than a minute ago: Nonlinear restored a backup. \
         The issue is unclaimed. If you're still working on it, claim it again."
    );
    assert!(notice_at(&p, &c).unwrap().line.contains(&other));
    // The handoff says that the claim was taken after the backup, and what that means.
    let why: String = one(
        &p.store,
        "SELECT reason FROM handoffs WHERE issue_id = 1 ORDER BY id DESC LIMIT 1",
    );
    assert!(
        why.contains("claimed this issue after that backup was made"),
        "{why}"
    );
    // The history of the backup says it too.
    let reasons = "SELECT count(*) FROM events WHERE kind = 'claim.end'
                   AND json_extract(after, '$.reason') = 'went back'";
    assert_eq!(one::<i64>(&p.store, reasons), 2);

    // Somebody else takes it. From then on the first one hears who has it.
    let [a, c] = [a, c].map(|ctx| match ctx.actor {
        Actor::Crew(id) => signs_on(&p.store, p.top.path(), id),
        _ => unreachable!(),
    });
    p.store.comment(&again(&a), &id, "I go on").unwrap();
    p.store.claim(&again(&c), &id, false, &[]).unwrap();
    let said = notice_at(&p, &a).unwrap().line;
    assert!(said.contains("\"agent-c\" has it now"), "{said}");
    // Nobody is named to the owner: Nonlinear tells them itself.
    let told = the_notice(&p.store);
    assert!(
        !told.contains("agent-a") && !told.contains("agent-c"),
        "{told}"
    );
}

#[test]
fn going_back_keeps_what_the_agent_knew_of_its_assignments() {
    let mut p = place();
    let id = issue(&p.store, "one");
    let other = issue(&p.store, "two");
    let a = agent(&p.store, p.top.path(), "agent-a");
    p.store.end_claim(&owner_ctx(), &id, Some(1), None).unwrap();
    let snapshot = p.store.back_up().unwrap();
    let given = p.store.notice_to_send(1, None, None).unwrap().unwrap();
    assert!(given.line.contains(&id));
    p.store
        .end_claim(&owner_ctx(), &other, Some(1), None)
        .unwrap();
    goes_back(&mut p, &snapshot);
    let lost = notice_at(&p, &a).unwrap();
    assert!(
        lost.line.contains(&id) && !lost.line.contains(&other),
        "{lost:?}"
    );
}

#[test]
fn only_the_run_that_claimed_after_the_backup_hears_the_loss() {
    let mut p = place();
    let id = issue(&p.store, "one");
    let a = agent(&p.store, p.top.path(), "agent-a");
    let snapshot = p.store.back_up().unwrap();
    let on = SignOn {
        program: "test".into(),
        folder: p.top.path().join("work-1"),
        worktree: None,
        external_id: Some("one".into()),
        hooked: false,
        wrapped: true,
        take_over: false,
    };
    let mut here = again(&a);
    let mine = spot(&p, 1, Some(("one", "first")));
    let other = spot(&p, 1, Some(("one", "second")));
    here.session = Some(p.store.sign_on_at(&again(&a), &on, &mine).unwrap());
    p.store.claim(&here, &id, false, &[]).unwrap();
    goes_back(&mut p, &snapshot);
    let hears = |spot| p.store.notice_after(1, Some(spot), None).unwrap();
    assert!(hears(&other).is_none());
    let loss = hears(&mine).unwrap();
    assert!(
        loss.line.contains("Nonlinear restored a backup."),
        "{loss:?}"
    );
    p.store.told_in(1, Some(&other), &loss).unwrap();
    assert!(hears(&mine).is_some());
    p.store.told_in(1, Some(&mine), &loss).unwrap();
    assert!(hears(&mine).is_none());
}

#[test]
fn going_back_keeps_an_earlier_shifts_loss_when_another_shift_later_held_the_issue() {
    for claimed_by_second in [false, true] {
        let mut p = place();
        let id = issue(&p.store, "one");
        let a = agent(&p.store, p.top.path(), "agent-a");
        let f1 = p.top.path().join("shift-1");
        let f2 = p.top.path().join("shift-2");
        fs::create_dir_all(&f1).unwrap();
        fs::create_dir_all(&f2).unwrap();
        let spot_for = |folder: &Path, run: &str| {
            nonlinear_core::Spot::look_up(&nonlinear_wire::Place {
                program: "claude".into(),
                folder: folder.to_owned(),
                worktree: None,
                session: Some(run.into()),
                program_run: None,
                settings: None,
            })
            .unwrap()
        };
        let sign_on = |store: &Store, folder: &Path, run: &str| {
            let on = SignOn {
                program: "claude".into(),
                folder: folder.to_owned(),
                worktree: None,
                external_id: Some(run.into()),
                hooked: true,
                wrapped: false,
                take_over: true,
            };
            let s = spot_for(folder, run);
            let mut ctx = again(&a);
            ctx.session = Some(store.sign_on_at(&again(&a), &on, &s).unwrap());
            (ctx, s)
        };

        let (s1, spot1) = sign_on(&p.store, &f1, "run-1");
        p.store.claim(&s1, &id, false, &[]).unwrap();
        let snapshot = p.store.back_up().unwrap();

        let (s2, spot2) = sign_on(&p.store, &f2, "run-2");
        if claimed_by_second {
            p.store.claim(&s2, &id, false, &[]).unwrap();
        } else {
            p.store.end_claim(&owner_ctx(), &id, Some(1), None).unwrap();
        }

        goes_back(&mut p, &snapshot);

        let hears = |s: &nonlinear_core::Spot| p.store.notice_after(1, Some(s), None).unwrap();
        let lost1 = hears(&spot1).expect("earlier shift from backup still hears it lost the issue");
        assert!(
            lost1.line.contains("Nonlinear restored a backup."),
            "{lost1:?}"
        );

        if claimed_by_second {
            let lost2 = hears(&spot2)
                .expect("later shift that claimed after the backup also hears it lost the issue");
            assert!(
                lost2.line.contains("Nonlinear restored a backup."),
                "{lost2:?}"
            );
            p.store.told_in(1, Some(&spot2), &lost2).unwrap();
            assert!(hears(&spot2).is_none());
            assert!(hears(&spot1).is_some());
        } else {
            assert!(hears(&spot2).is_none());
        }
        p.store.told_in(1, Some(&spot1), &lost1).unwrap();
        assert!(hears(&spot1).is_none());
    }
}

#[test]
fn nothing_is_told_while_going_back_to_a_backup() {
    let mut p = place();
    let one_id = issue(&p.store, "one");
    let two_id = issue(&p.store, "two");
    let a = agent(&p.store, p.top.path(), "agent-a");
    let ask = p
        .store
        .ask(
            &again(&a),
            nonlinear_core::NewAsk {
                issue: two_id.clone(),
                question: "Which one?".into(),
                choices: Vec::new(),
                pick: None,
                reason: None,
                meanwhile: None,
            },
        )
        .unwrap();
    let snapshot = p.store.back_up().unwrap();

    // Everything below happens after the backup, so going back will take it away again.
    p.store
        .end_claim(&owner_ctx(), &one_id, Some(1), None)
        .unwrap();
    p.store.answer(&owner_ctx(), ask, "The first.").unwrap();
    p.store
        .stuck(&again(&a), &two_id, Some("Waiting."))
        .unwrap();

    let s = spot(&p, 1, None);
    let saw_during = std::cell::Cell::new(false);
    let ready = p
        .store
        .get_ready_to_go_back_with(&snapshot.dir, |step| {
            if step == Step::Copied {
                saw_during.set(true);
                assert_eq!(p.store.notice_to_send(1, Some(&s), None).unwrap(), None);
                assert_eq!(p.store.notice_after(1, Some(&s), None).unwrap(), None);
                assert_eq!(p.store.worth_a_notice(0, 10).unwrap(), []);
            }
        })
        .unwrap();
    assert!(saw_during.get());
    assert_eq!(
        one::<i64>(&p.store, "SELECT given FROM claims WHERE ended_at IS NULL"),
        0
    );

    // If going back is given up, the notices come through again.
    ready.give_up();
    let after_abort = p.store.notice_after(1, Some(&s), None).unwrap().unwrap();
    assert!(after_abort.line.contains(&one_id), "{after_abort:?}");
    assert!(after_abort.line.contains(&two_id), "{after_abort:?}");
    assert!(!p.store.worth_a_notice(0, 10).unwrap().is_empty());

    // Going all the way back leaves the unheard assignment unheard.
    let ready = p
        .store
        .get_ready_to_go_back_with(&snapshot.dir, |step| {
            if step == Step::Copied {
                assert_eq!(p.store.notice_to_send(1, Some(&s), None).unwrap(), None);
            }
        })
        .unwrap();
    p.close();
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    assert_eq!(p.store.notice_after(1, Some(&s), None).unwrap(), None);
}

/// What Nonlinear can't tell an agent, the owner has to: an issue that the backup doesn't
/// have, or an agent that it doesn't have. The notice names them.
#[test]
fn the_owner_is_told_who_was_at_work_on_what_the_backup_doesnt_have() {
    let mut p = place();
    let one_id = issue(&p.store, "one");
    let a = agent(&p.store, p.top.path(), "agent-a");
    let snapshot = p.store.back_up().unwrap();
    let two_id = issue(&p.store, "two");
    let b = agent(&p.store, p.top.path(), "agent-b");
    p.store.claim(&again(&a), &two_id, false, &[]).unwrap();
    p.store.claim(&again(&b), &one_id, false, &[]).unwrap();
    p.clock.advance(61_000);

    goes_back(&mut p, &snapshot);
    let told = the_notice(&p.store);
    assert!(
        told.contains(
            "These were at work on what the backup doesn't have, so Nonlinear can't tell them: \
             \"agent-a\" on TST-2, which isn't in the backup. \"agent-b\", who isn't in the \
             backup's crew, on TST-1. Tell them yourself that their work since the backup is \
             only in that folder, and add again who should be in the crew."
        ),
        "{told}"
    );
    // Nothing was made up for them in the backup.
    assert_eq!(one::<i64>(&p.store, "SELECT count(*) FROM claims"), 0);
    assert_eq!(titles(&p.store), "one");
}

/// At most five are named, and the notice says how many more there are.
#[test]
fn the_notice_names_five_at_most_and_says_how_many_more() {
    let mut p = place();
    let a = agent(&p.store, p.top.path(), "agent-a");
    let snapshot = p.store.back_up().unwrap();
    for number in 1..=7 {
        let id = issue(&p.store, &format!("issue {number}"));
        let who = match number {
            1 => a.clone(),
            _ => agent(&p.store, p.top.path(), &format!("agent-{number}")),
        };
        p.store.claim(&again(&who), &id, false, &[]).unwrap();
    }
    p.clock.advance(61_000);
    goes_back(&mut p, &snapshot);
    let told = the_notice(&p.store);
    assert_eq!(told.matches(" on TST-").count(), 5, "{told}");
    assert!(told.contains("And 2 more. Tell them yourself"), "{told}");
}

/// An agent that was added after the backup isn't in the crew any more. "Nobody has this
/// name, check how it is spelled" is wrong for it: it hears what happened, and what to ask
/// the owner for. Until somebody of that name is added, and for 30 days at most.
#[test]
fn an_agent_that_the_backup_doesnt_have_hears_that_it_went_back() {
    let mut p = place();
    issue(&p.store, "one");
    agent(&p.store, p.top.path(), "agent-a");
    let snapshot = p.store.back_up().unwrap();
    agent(&p.store, p.top.path(), "Agent B");
    agent(&p.store, p.top.path(), "agent-d");
    p.clock.advance(61_000);
    assert_eq!(p.store.left_out_by_going_back("Agent B").unwrap(), None);

    goes_back(&mut p, &snapshot);
    let said = p.store.left_out_by_going_back("agent b").unwrap().unwrap();
    assert!(
        said.starts_with("Nonlinear restored a backup from "),
        "{said}"
    );
    assert!(
        said.ends_with(
            "That backup's crew doesn't have you, so you aren't in the crew now. Ask the owner \
             to add you again."
        ),
        "{said}"
    );
    assert!(p.store.left_out_by_going_back("agent-d").unwrap().is_some());
    // Who is in the crew, and who never was.
    assert_eq!(p.store.left_out_by_going_back("agent-a").unwrap(), None);
    assert_eq!(p.store.left_out_by_going_back("agent-z").unwrap(), None);
    // The history says who they are.
    let noted: String = one(
        &p.store,
        "SELECT after FROM events WHERE kind = 'note' AND after LIKE '%in the crew until then%'",
    );
    assert!(
        noted.contains("Agent B") && noted.contains("agent-d"),
        "{noted}"
    );

    // Somebody of that name is added: that is over.
    agent(&p.store, p.top.path(), "Agent B");
    assert_eq!(p.store.left_out_by_going_back("Agent B").unwrap(), None);
    assert!(p.store.left_out_by_going_back("agent-d").unwrap().is_some());
    // And after 30 days.
    p.clock.advance(30 * 24 * 3_600_000 - 120_000);
    assert!(p.store.left_out_by_going_back("agent-d").unwrap().is_some());
    p.clock.advance(120_000);
    assert_eq!(p.store.left_out_by_going_back("agent-d").unwrap(), None);
}

fn crew_id(ctx: &Ctx) -> String {
    match ctx.actor {
        Actor::Crew(id) => id.to_string(),
        _ => panic!("not somebody of the crew: {ctx:?}"),
    }
}

/// Somebody who is retired in the backup and was put back after it isn't in the crew after
/// going back either. They hear it, in words that are true for them too. That is over when
/// the owner puts them back, and when somebody else gets a name that was left out.
#[test]
fn somebody_who_is_retired_in_the_backup_hears_it_until_they_are_put_back() {
    let mut p = place();
    issue(&p.store, "one");
    let a = crew_id(&agent(&p.store, p.top.path(), "agent-a"));
    let b = crew_id(&agent(&p.store, p.top.path(), "agent-b"));
    let c = crew_id(&agent(&p.store, p.top.path(), "agent-c"));
    let owner = owner_ctx;
    for retired in [&a, &b] {
        p.store.trash(&owner(), TrashKind::Crew, retired).unwrap();
    }
    let snapshot = p.store.back_up().unwrap();
    for back in [&a, &b] {
        p.store.put_back(&owner(), TrashKind::Crew, back).unwrap();
    }
    agent(&p.store, p.top.path(), "agent-e");
    p.clock.advance(61_000);

    goes_back(&mut p, &snapshot);
    let said = |name: &str| p.store.left_out_by_going_back(name).unwrap();
    for name in ["agent-a", "agent-b", "agent-e"] {
        let said = said(name).unwrap();
        assert!(
            said.ends_with(
                "That backup's crew doesn't have you, so you aren't in the crew now. Ask the \
                 owner to add you again."
            ),
            "{said}"
        );
        assert!(!said.contains("added to the crew after"), "{said}");
    }

    // The owner puts one back from the trash: that one is in the crew again.
    p.store.put_back(&owner(), TrashKind::Crew, &a).unwrap();
    assert_eq!(said("agent-a"), None);
    assert!(said("agent-b").is_some());
    // Retired once more, it is retired and nothing else.
    p.store.trash(&owner(), TrashKind::Crew, &a).unwrap();
    assert_eq!(said("agent-a"), None);
    // Somebody else gets a name that was left out: nobody of that name is left out.
    let c: i64 = c.parse().unwrap();
    p.store.rename_crew(&owner(), c, "agent-e").unwrap();
    assert_eq!(said("agent-e"), None);
    assert!(said("agent-b").is_some());
}

/// When each backup in the list was made, newest first.
fn listed(store: &Store) -> Vec<i64> {
    let all = store.snapshots().unwrap();
    all.iter().map(|one| one.at).collect()
}

/// The earlier backups come along into the new data folder, with the backup of now among
/// them. So whoever went back to the wrong one chooses another, and whoever wants to undo
/// it goes back to the backup of now, all in the app. The folder from before stays whole.
#[test]
fn the_earlier_backups_come_along_and_going_back_can_be_undone() {
    let mut p = place();
    let first = worked(&p.store, p.top.path());
    p.clock.advance(3_600_000);
    let second = p.store.back_up().unwrap();
    issue(&p.store, "three");
    p.clock.advance(3_600_000);

    let ready = p.store.get_ready_to_go_back(&first.dir).unwrap();
    assert!(ready.has_the_backups);
    let of_now = ready.backed_up.clone().unwrap();
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    assert_eq!(titles(&p.store), "one");
    // All three are listed, and they are the same files as in the folder from before.
    assert_eq!(listed(&p.store), [of_now.at, second.at, first.at]);
    let (here, there) = (p.data.join("backups"), went.kept_as.join("backups"));
    assert_eq!(all_in(&here), all_in(&there));
    assert!(all_in(&here).len() >= 4, "three databases and a file");
    assert_eq!(beside(p.top.path()).len(), 1);
    {
        let home = Home::open(&went.kept_as).unwrap().only_what_is_there();
        let before = Store::open(home, Arc::new(SystemClock)).unwrap();
        assert_eq!(titles(&before), "one, two, three");
    }
    // The notice says how to undo it in Nonlinear first, and where the folder is.
    let told = the_notice(&p.store);
    assert!(
        told.contains(
            "To undo this, follow the same steps to restore the backup Nonlinear made \
             today at "
        ),
        "{told}"
    );
    assert!(
        told.contains("the earlier backups are all still there. By hand instead: quit Nonlinear"),
        "{told}"
    );
    let path = went.kept_as.to_str().unwrap();
    assert!(
        told.ends_with(&format!("The folder is here:\n> {path}")),
        "{told}"
    );

    // The data folder knows where everything from before is.
    let before = p.store.folders_from_before().unwrap();
    assert_eq!(before.len(), 1);
    assert_eq!(before[0].folder, went.kept_as);
    assert!(before[0].is_there);
    assert_eq!((before[0].at, before[0].to), (went.at, first.at));

    // The wrong one: another is chosen.
    p.clock.advance(3_600_000);
    let second = p.store.snapshots().unwrap().remove(1);
    goes_back(&mut p, &second);
    assert_eq!(titles(&p.store), "one, two");
    // And undone: back to how it was at the very beginning of all this.
    p.clock.advance(3_600_000);
    let all = p.store.snapshots().unwrap();
    let of_now = all.iter().find(|one| one.at == of_now.at).unwrap().clone();
    goes_back(&mut p, &of_now);
    assert_eq!(titles(&p.store), "one, two, three");
    assert_eq!(p.store.view_issue("TST-1").unwrap().comments.len(), 1);
    // Each time one more backup of now, and one more folder from before.
    assert_eq!(listed(&p.store).len(), 5);
    assert_eq!(beside(p.top.path()).len(), 3);
    // All three are known, the newest first, though the backup that this comes from was
    // made before any of them.
    let before = p.store.folders_from_before().unwrap();
    let mut names: Vec<&str> = before.iter().map(|one| one.name.as_str()).collect();
    assert!(before.is_sorted_by_key(|one| std::cmp::Reverse(one.at)));
    assert!(before.iter().all(|one| one.is_there));
    names.sort_unstable();
    assert_eq!(names, beside(p.top.path()));
    // One that the owner moved away is still known, and known to be away.
    fs::rename(&before[2].folder, p.top.path().join("work-moved")).unwrap();
    let before = p.store.folders_from_before().unwrap();
    assert_eq!(before.len(), 3);
    assert!(!before[2].is_there && before[0].is_there);
    let noted =
        "SELECT count(*) FROM events WHERE kind = 'note' AND after LIKE '%is in the folder%'";
    assert!(one::<i64>(&p.store, noted) >= 1);
}

/// After a database was put back by hand, an ID can belong to another issue than in a backup
/// that is there too. An agent's claim on the new one isn't a claim on the old one.
#[test]
fn an_issue_with_the_same_id_that_was_filed_at_another_time_is_another_issue() {
    let mut p = place();
    let first = worked(&p.store, p.top.path());
    p.clock.advance(3_600_000);
    let ready = p.store.get_ready_to_go_back(&first.dir).unwrap();
    let of_now = ready.backed_up.clone().unwrap();
    p.close();
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    // Nonlinear itself gives out no number again, so this is as if the database had been put
    // back by hand.
    let db = rusqlite::Connection::open(p.data.join("nonlinear.db")).unwrap();
    db.execute("UPDATE teams SET next_number = 2", []).unwrap();
    drop(db);
    p.again();
    p.store.after_going_back().unwrap();
    // TST-2 was "two". Here it is something else, and agent-a takes it.
    p.clock.advance(3_600_000);
    assert_eq!(issue(&p.store, "another two"), "TST-2");
    let Actor::Crew(a) = by_name(&p.store, "agent-a").actor else {
        unreachable!()
    };
    let a = signs_on(&p.store, p.top.path(), a);
    p.store.claim(&again(&a), "TST-2", false, &[]).unwrap();
    p.clock.advance(3_600_000);

    let all = p.store.snapshots().unwrap();
    let of_now = all.iter().find(|one| one.at == of_now.at).unwrap().clone();
    goes_back(&mut p, &of_now);
    assert_eq!(titles(&p.store), "one, two");
    let on_two = "SELECT count(*) FROM claims WHERE issue_id = 2";
    assert_eq!(one::<i64>(&p.store, on_two), 0);
    let told = notices(&p.store).join("\n");
    assert!(
        told.contains("\"agent-a\" on TST-2, which isn't in the backup."),
        "{told}"
    );
}

/// A disk without room for them, or anything else in the way: Nonlinear goes back all the
/// same, nothing half is left, and the owner hears where the earlier backups are.
#[test]
fn if_the_backups_cant_come_along_nonlinear_goes_back_without_them() {
    use std::os::unix::fs::PermissionsExt;
    let mut p = place();
    let disk = TempDir::new().unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(disk.path()), None)
        .unwrap();
    let first = worked(&p.store, p.top.path());
    p.clock.advance(3_600_000);
    let second = p.store.back_up().unwrap();
    p.clock.advance(3_600_000);
    // The other backup can't be read.
    let unreadable = second.dir.join("nonlinear.db");
    fs::set_permissions(&unreadable, fs::Permissions::from_mode(0o000)).unwrap();

    let ready = p.store.get_ready_to_go_back(&first.dir).unwrap();
    assert!(!ready.has_the_backups);
    let copy = the_copy_that_waits(p.top.path());
    let in_it: Vec<String> = fs::read_dir(&copy)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| name.starts_with("backups"))
        .collect();
    assert_eq!(in_it, [] as [&str; 0], "nothing half");
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    fs::set_permissions(
        went.kept_as
            .join("backups")
            .join(second.dir.file_name().unwrap())
            .join("nonlinear.db"),
        fs::Permissions::from_mode(0o600),
    )
    .unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    assert_eq!(titles(&p.store), "one");
    assert_eq!(listed(&p.store), [] as [i64; 0]);
    assert!(notices(&p.store).iter().any(|words| {
        words.starts_with("The backup made just before going back")
            && words.contains("previous data folder")
    }));
    let told = the_notice(&p.store);
    assert!(
        told.contains("Your earlier backups couldn't be brought along. They are in that folder"),
        "{told}"
    );
}

/// Only what Nonlinear itself keeps among the backups comes along: the backups that the list
/// shows, and files that are named as it names them. A link is never followed.
#[test]
fn nothing_but_backups_comes_along_and_no_link_is_followed() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let backups = p.data.join("backups");
    let secret = p.top.path().join("work-secret.txt");
    fs::write(&secret, "somebody's").unwrap();
    let part = backups.join("files").join("aa");
    fs::create_dir_all(&part).unwrap();
    std::os::unix::fs::symlink(&secret, part.join("a".repeat(64))).unwrap();
    // And a link in the place of a folder, to one with a file that is named like ours.
    let linked = p.top.path().join("work-linked");
    fs::create_dir(&linked).unwrap();
    fs::write(linked.join("c".repeat(64)), "somebody's").unwrap();
    std::os::unix::fs::symlink(&linked, backups.join("files").join("bb")).unwrap();
    fs::write(backups.join("notes.txt"), "mine").unwrap();
    fs::create_dir(backups.join("2001-01-01T00-00-00Z.partial")).unwrap();

    drop(p.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    let left = p.store.left_by_going_back().remove(0).folder;
    let came = all_in(&left.join("backups"));
    let names: Vec<String> = came
        .keys()
        .map(|path| path.file_name().unwrap().to_string_lossy().into_owned())
        .collect();
    assert_eq!(came.len(), 3, "{names:?}");
    assert_eq!(
        names.iter().filter(|name| *name == "nonlinear.db").count(),
        2
    );
    assert!(!came.values().any(|bytes| bytes == b"somebody's"));
    assert!(take_away_leftover(&left).unwrap());
}

// Other programs use the same disk, so compare the files' clone IDs, not free space.
// The Mac's getattrlist(2) returns the same ID for two files sharing their data.
#[cfg(target_os = "macos")]
#[test]
fn the_databases_and_attachments_that_come_along_are_clones() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    assert!(ready.has_the_backups);
    let from = p.data.join("backups");
    let to = the_copy_that_waits(p.top.path()).join("backups");
    let files = all_in(&to);
    assert!(files.keys().any(|path| path.starts_with("files")));
    assert!(files.keys().any(|path| path.ends_with("nonlinear.db")));
    // The core forbids unsafe Rust. Ask the system library from a test process.
    let status = Command::new("/usr/bin/python3")
        .args([
            "-I",
            "-c",
            r#"
import ctypes, errno, os, struct, sys
lib = ctypes.CDLL(None, use_errno=True)
src, dst, *paths = map(os.fsencode, sys.argv[1:])
if lib.clonefile(os.path.join(src, paths[0]), b'probe', 0):
    if ctypes.get_errno() == errno.ENOTSUP:
        print('Skipped: this disk cannot clone files.', file=sys.stderr)
        sys.exit(0)
    raise OSError(ctypes.get_errno(), 'clonefile')
def clone_id(path):
    # sys/attr.h: ATTR_CMN_RETURNED_ATTRS, ATTR_CMNEXT_CLONEID, FSOPT_ATTR_CMN_EXTENDED.
    attrs = struct.pack('=HH5I', 5, 0, 0x80000000, 0, 0, 0, 0x100)
    result = ctypes.create_string_buffer(32)
    if lib.getattrlist(path, attrs, result, len(result), 0x20):
        raise OSError(ctypes.get_errno(), 'getattrlist')
    size, _, _, _, _, returned, number = struct.unpack('=6IQ', result.raw)
    assert size == 32 and returned & 0x100 and number, path
    return number
for path in paths:
    assert clone_id(os.path.join(src, path)) == clone_id(os.path.join(dst, path)), path
"#,
        ])
        .current_dir(p.top.path())
        .arg(from)
        .arg(to)
        .args(files.keys())
        .status()
        .unwrap();
    assert!(status.success());
    ready.give_up();
}

#[test]
fn the_files_that_come_along_are_private_and_still_recorded() {
    use std::os::unix::fs::PermissionsExt;
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let db = snapshot.dir.join("nonlinear.db");
    fs::set_permissions(&db, fs::Permissions::from_mode(0o644)).unwrap();
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let copy = the_copy_that_waits(p.top.path());
    let copied = copy.join(db.strip_prefix(&p.data).unwrap());
    assert_eq!(fs::metadata(copied).unwrap().mode() & 0o777, 0o600);
    assert_eq!(fs::metadata(db).unwrap().mode() & 0o777, 0o644);
    ready.give_up();
    assert!(!copy.exists());
}

/// What was brought along goes with a copy that is taken away again, whole or half.
#[test]
fn the_backups_in_what_was_prepared_go_with_it() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let whole = all_in(&p.data.join("backups"));
    drop(p.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    let left = p.store.left_by_going_back().remove(0).folder;
    assert!(
        left.join("backups")
            .join(snapshot.dir.file_name().unwrap())
            .is_dir()
    );
    // As if it had been cut off while they came.
    fs::rename(left.join("backups"), left.join("backups-not-whole")).unwrap();
    assert!(take_away_leftover(&left).unwrap());
    assert_eq!(beside(p.top.path()), [] as [&str; 0]);

    // What the owner put among them stays, with all that is around it.
    drop(p.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    let left = p.store.left_by_going_back().remove(0).folder;
    let among = left.join("backups").join(snapshot.dir.file_name().unwrap());
    fs::write(among.join("mine.txt"), "mine").unwrap();
    assert!(!take_away_leftover(&left).unwrap());
    assert_eq!(fs::read(among.join("mine.txt")).unwrap(), b"mine");
    assert!(
        among.join("nonlinear.db").exists(),
        "a folder goes whole or not at all"
    );
    // The backups of the data folder are as they were, but for the backups of now.
    let now = all_in(&p.data.join("backups"));
    assert!(
        whole
            .iter()
            .all(|(path, bytes)| now.get(path) == Some(bytes))
    );
}

/// An issue that was filed after the backup and is in the trash by now isn't an issue that
/// the backup lacks. The same for a comment, also for one on an issue that is in the trash. What somebody did there is still counted,
/// among everything else.
#[test]
fn what_is_in_the_trash_by_now_isnt_an_issue_or_a_comment_since_the_backup() {
    let p = place();
    let first = p.store.back_up().unwrap();
    let owner = owner_ctx;
    let since = || p.store.not_in_backup(&first.dir).unwrap().unwrap();
    let all = |n: NotInIt| n.issues + n.comments + n.chat_messages + n.others;
    let kept = issue(&p.store, "kept");
    let gone = issue(&p.store, "gone");
    let last = issue(&p.store, "gone too");
    p.store.comment(&owner(), &kept, "It stays.").unwrap();
    let goes = p.store.comment(&owner(), &kept, "It goes.").unwrap();
    p.store
        .comment(&owner(), &gone, "On the one that goes.")
        .unwrap();
    let before = since();
    assert_eq!((before.issues, before.comments), (3, 3));

    p.store.trash(&owner(), TrashKind::Issue, &gone).unwrap();
    let comment = goes.to_string();
    p.store
        .trash(&owner(), TrashKind::Comment, &comment)
        .unwrap();
    let filed: i64 = one(
        &p.store,
        "SELECT max(id) FROM events WHERE kind = 'issue.create'",
    );
    // Taking back a filing puts the issue in the trash too.
    let undone = p.store.undo(&owner(), filed, None).unwrap();
    assert_eq!(undone.message, format!("{last} is in Trash."));
    let after = since();
    assert_eq!((after.issues, after.comments), (1, 1), "{after:?}");
    // Nothing that somebody did is left out.
    assert!(all(after) >= all(before) + 3, "{before:?} {after:?}");

    // Put back, they are an issue and a comment since then again.
    p.store.put_back(&owner(), TrashKind::Issue, &gone).unwrap();
    let back = since();
    assert_eq!((back.issues, back.comments), (2, 2), "{back:?}");
    p.store
        .put_back(&owner(), TrashKind::Comment, &comment)
        .unwrap();
    assert_eq!(since().comments, 3);

    // A team in the trash: its issues and their comments are shown nowhere, so they aren't
    // counted either.
    p.store.add_team(&owner(), "OTH", "Other").unwrap();
    let new = NewIssue {
        team: Some("OTH".into()),
        kind: Some("feature".into()),
        ..common::new_issue("in another team")
    };
    let other = p.store.create_issue(&owner(), new, true).unwrap();
    p.store.comment(&owner(), &other, "There.").unwrap();
    let with_it = since();
    assert_eq!((with_it.issues, with_it.comments), (3, 4), "{with_it:?}");
    p.store.trash(&owner(), TrashKind::Team, "OTH").unwrap();
    let without = since();
    assert_eq!((without.issues, without.comments), (2, 3), "{without:?}");
}

#[test]
fn what_a_backup_doesnt_have_is_counted_and_never_guessed() {
    let mut p = place();
    let first = p.store.back_up().unwrap();
    let nothing = NotInIt {
        issues: 0,
        comments: 0,
        chat_messages: 0,
        others: 0,
    };
    assert_eq!(p.store.not_in_backup(&first.dir).unwrap(), Some(nothing));
    // Another backup is nothing that anybody did.
    p.clock.advance(61_000);
    p.store.back_up().unwrap();
    assert_eq!(p.store.not_in_backup(&first.dir).unwrap(), Some(nothing));

    let second = worked(&p.store, p.top.path());
    let since_first = p.store.not_in_backup(&first.dir).unwrap().unwrap();
    assert_eq!((since_first.issues, since_first.comments), (2, 1));
    // The agent, its session, its claim and the file.
    assert!(since_first.others >= 4, "{since_first:?}");
    let since_second = NotInIt {
        issues: 1,
        comments: 1,
        chat_messages: 0,
        others: 0,
    };
    assert_eq!(
        p.store.not_in_backup(&second.dir).unwrap(),
        Some(since_second)
    );
    let refused = p.store.not_in_backup(&p.data).unwrap_err();
    assert!(matches!(refused, CoreError::NotFound(_)), "{refused:?}");

    // After going back to the first one, the second one has a history that parted from the
    // one that is here. So what it lacks isn't known, and that isn't "nothing".
    p.clock.advance(61_000);
    let ready = p.store.get_ready_to_go_back(&first.dir).unwrap();
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    issue(&p.store, "three");
    // The owner copies the newer backup into the new folder by hand.
    let name = second.dir.file_name().unwrap();
    let copied = p.data.join("backups").join(name);
    fs::create_dir_all(&copied).unwrap();
    fs::copy(
        went.kept_as.join("backups").join(name).join("nonlinear.db"),
        copied.join("nonlinear.db"),
    )
    .unwrap();
    assert_eq!(p.store.not_in_backup(&copied).unwrap(), None);
    // One that can't be read isn't known either.
    fs::write(copied.join("nonlinear.db"), "not a database").unwrap();
    assert_eq!(p.store.not_in_backup(&copied).unwrap(), None);
}

// ---- A real process, stopped hard ----

const STEPS: [Step; 5] = [
    Step::BackedUp,
    Step::Copied,
    Step::Ready,
    Step::InPlace,
    Step::Named,
];

/// "Restoring first saves the current state." If that can't be, for any reason but a
/// damaged database, nothing is begun: here a backup is being made at that moment.
#[test]
fn while_a_backup_is_made_going_back_is_refused_and_nothing_is_left() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    p.clock.advance(3_600_000);
    let refused = std::cell::RefCell::new(None);
    p.store
        .back_up_with(|_| {
            let ready = p.store.get_ready_to_go_back(&snapshot.dir);
            let said = ready.map(|ready| ready.to).map_err(|why| why.to_string());
            refused.borrow_mut().get_or_insert(said);
        })
        .unwrap();
    let refused = refused.into_inner().unwrap().unwrap_err();
    assert!(
        refused.starts_with("Nonlinear couldn't restore the backup. Nothing changed."),
        "{refused}"
    );
    assert!(
        refused.contains("A backup is already running."),
        "{refused}"
    );
    assert_eq!(beside(p.top.path()), [] as [&str; 0]);
    assert!(!p.store.is_going_back());
    issue(&p.store, "three");
}

/// The name that is said when it is ready is the name that the folder gets, also when the
/// usual one is taken already.
#[test]
fn the_name_that_is_said_when_it_is_ready_is_the_one_that_the_folder_gets() {
    let mut p = place();
    let snapshot = worked(&p.store, p.top.path());
    let usual = p.store.would_be_kept_as();
    fs::write(p.top.path().join(&usual), "a file of that name").unwrap();
    fs::create_dir(p.top.path().join(format!("{usual} (2)"))).unwrap();
    let wanted = format!("{usual} (3)");
    assert_eq!(p.store.would_be_kept_as(), wanted);

    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    assert_eq!(ready.kept_as, wanted);
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    assert_eq!(went.kept_as.file_name().unwrap().to_str(), Some(&*wanted));
    p.again();
    p.store.after_going_back().unwrap();
    assert!(the_notice(&p.store).contains(&format!("is in the folder \"{wanted}\"")));
}

/// A refusal must say that Nonlinear couldn't restore the backup.
#[test]
fn what_is_wrong_with_a_backup_is_said_in_the_words_of_going_back() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let db = snapshot.dir.join("nonlinear.db");
    let whole = fs::read(&db).unwrap();
    let refused = || {
        let why = p.store.get_ready_to_go_back(&snapshot.dir).unwrap_err();
        let why = why.to_string();
        assert!(!why.contains("go back"), "{why}");
        assert!(
            why.starts_with("Nonlinear couldn't restore the backup"),
            "{why}"
        );
        assert_eq!(beside(p.top.path()), [] as [&str; 0]);
        p.clock.advance(61_000);
        why
    };
    // From a newer Nonlinear.
    {
        let newer = rusqlite::Connection::open(&db).unwrap();
        newer.pragma_update(None, "user_version", 999).unwrap();
    }
    let why = refused();
    assert!(
        why.contains(
            "was made by a newer version of Nonlinear. Update Nonlinear, then restore it."
        ),
        "{why}"
    );
    // Damaged.
    fs::write(&db, &whole[..whole.len() / 2]).unwrap();
    let why = refused();
    assert!(
        why.contains("is damaged or can't be read, so nothing was changed. Choose another backup."),
        "{why}"
    );
    // Not a file of its own.
    fs::remove_file(&db).unwrap();
    let elsewhere = p.top.path().join("work-db");
    fs::write(&elsewhere, &whole).unwrap();
    std::os::unix::fs::symlink(&elsewhere, &db).unwrap();
    // A link isn't a backup at all, so it isn't in the list.
    let why = p.store.get_ready_to_go_back(&snapshot.dir).unwrap_err();
    let why = why.to_string();
    assert!(
        why.starts_with("That backup isn't in Nonlinear's data folder")
            && why.contains("Nothing changed"),
        "{why}"
    );
}

/// The folder that is changed is the one that is held, at the path that it was prepared for.
/// Anything else is refused, and nothing is changed.
#[test]
fn a_data_folder_that_isnt_the_one_that_is_held_is_never_changed() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let Place {
        store, data, top, ..
    } = p;
    drop(store);
    // Another folder is at the path now. The one that is held is the old one.
    let home = Home::open(&data).unwrap();
    let moved = top.path().join("work-moved");
    fs::rename(&data, &moved).unwrap();
    fs::create_dir(&data).unwrap();
    fs::write(data.join("mine.txt"), "another folder").unwrap();
    let whole = all_in(&moved);
    let refused = go_back(ready, home).unwrap_err().to_string();
    assert!(refused.contains("isn't where it was any more"), "{refused}");
    assert!(refused.contains("Nothing changed"), "{refused}");
    assert_eq!(all_in(&moved), whole);
    assert_eq!(fs::read_dir(&data).unwrap().count(), 1);
    assert_eq!(beside(top.path()), [] as [&str; 0]);

    // The app can also take the lock after another data folder arrived.
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    drop(p.store);
    let original = p.top.path().join("work-original");
    fs::rename(&p.data, &original).unwrap();
    let other = place();
    drop(other.store);
    fs::rename(&other.data, &p.data).unwrap();
    let before = all_in(&original);
    let replacement = all_in(&p.data);
    let refused = go_back(ready, Home::open(&p.data).unwrap()).unwrap_err();
    assert!(
        refused.to_string().contains("isn't where it was any more"),
        "{refused}"
    );
    assert_eq!(all_in(&original), before);
    assert_eq!(all_in(&p.data), replacement);

    // The name can change while the server is stopped, even after checking its lock.
    for when in [Step::Checked, Step::Exchanging] {
        let p = place();
        let snapshot = worked(&p.store, p.top.path());
        let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
        let waiting = the_copy_that_waits(p.top.path());
        drop(p.store);
        let home = Home::open(&p.data).unwrap();
        let original = p.top.path().join("original");
        let before = all_in(&p.data);
        let other = place();
        drop(other.store);
        let replacement = all_in(&other.data);
        let refused = go_back_with(ready, home, |step| {
            if step == when {
                fs::rename(&p.data, &original).unwrap();
                fs::rename(&other.data, &p.data).unwrap();
            }
        })
        .unwrap_err()
        .to_string();
        assert_eq!(all_in(&original), before);
        if when == Step::Checked {
            assert!(refused.contains("Nothing changed"), "{refused}");
            assert_eq!(all_in(&p.data), replacement);
        } else {
            assert!(refused.contains(waiting.to_str().unwrap()), "{refused}");
            assert!(!refused.contains("Nothing changed"), "{refused}");
            assert_eq!(all_in(&waiting), replacement);
            assert!(take_away_leftover(&waiting).is_err());
        }
    }
}

/// Once the data folder isn't the one that was opened, nothing is begun: no backup of now,
/// and nothing beside it.
#[test]
fn after_the_data_folder_was_moved_nothing_is_begun() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    p.clock.advance(3_600_000);
    let moved = p.top.path().join("work-moved");
    fs::rename(&p.data, &moved).unwrap();
    fs::create_dir(&p.data).unwrap();
    let backups = all_in(&moved.join("backups")).len();
    let refused = p.store.get_ready_to_go_back(&snapshot.dir);
    let refused = refused.unwrap_err().to_string();
    // It says what was moved and what to do about that, before anything was tried.
    assert!(
        refused.contains("So Nonlinear couldn't restore the backup. Nothing changed."),
        "{refused}"
    );
    assert!(!refused.contains("What went wrong"), "{refused}");
    assert_eq!(all_in(&moved.join("backups")).len(), backups);
    assert_eq!(fs::read_dir(&p.data).unwrap().count(), 0);
    assert_eq!(beside(p.top.path()), [] as [&str; 0]);
    assert!(!p.store.is_going_back());
}

/// A start that is refused right after Nonlinear went back, because the disk is full or the
/// database can't be read, says that it went back and where everything from before is.
/// Without that the owner would only read that the database can't be used, and think the
/// worst.
#[test]
fn a_start_that_is_refused_after_going_back_says_that_it_went_back() {
    use std::os::unix::fs::PermissionsExt;
    let mut p = place();
    let snapshot = worked(&p.store, p.top.path());
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    let name = went.kept_as.file_name().unwrap().to_str().unwrap();
    let db = p.data.join("nonlinear.db");
    let (data, clock) = (p.data.clone(), p.clock.clone());
    let open = || {
        let home = Home::open(&data).unwrap();
        Store::open(home, clock.clone()).map(drop)
    };

    fs::set_permissions(&db, fs::Permissions::from_mode(0o000)).unwrap();
    let refused = open().unwrap_err().to_string();
    fs::set_permissions(&db, fs::Permissions::from_mode(0o600)).unwrap();
    assert!(
        refused.contains(&format!(
            "Nonlinear just restored a backup. Your data from just before the \
             restore is in the folder \"{name}\", beside the data folder, and nothing in it was \
             changed."
        )),
        "{refused}"
    );
    // The trouble itself is still said, and first.
    assert!(!refused.starts_with("Nonlinear went back"), "{refused}");

    // Once it starts, the owner gets the notice, and no later refusal says it again.
    p.again();
    assert!(p.store.after_going_back().unwrap().is_some());
    p.close();
    fs::set_permissions(&db, fs::Permissions::from_mode(0o000)).unwrap();
    let refused = open().unwrap_err().to_string();
    fs::set_permissions(&db, fs::Permissions::from_mode(0o600)).unwrap();
    assert!(!refused.contains("went back to a backup"), "{refused}");
}

/// What the other process does in the start after going back: it opens the data folder and
/// tells the owner. On its own, as a test, it does nothing.
#[test]
fn the_one_that_starts_after() {
    let Some(top) = env::var_os("GO_BACK_AFTER").map(PathBuf::from) else {
        return;
    };
    let store = open_with(&top, Arc::new(SystemClock));
    store.after_going_back().unwrap();
    drop(store);
    fs::write(top.join("steps/After"), "").unwrap();
}

/// The last step is the start after: it gives the folder from before its name if it hasn't
/// got it, tells the owner, remembers the folder, and takes the note away. Stopped hard at
/// any moment of that, the next start does what is left, and the owner is told once.
#[test]
fn stopped_hard_in_the_start_after_going_back_the_owner_is_still_told_once() {
    let stops: u32 = env::var("GO_BACK_STOPS")
        .ok()
        .and_then(|many| many.parse().ok())
        .unwrap_or(24);
    let gone_back = || {
        let (top, to) = a_folder_to_go_back_in();
        let mut child = starts_to_go_back(top.path(), &to, "never");
        assert!(child.wait().unwrap().success());
        assert!(reached(top.path(), "Done"));
        top
    };
    let starts = |top: &Path| {
        Command::new(env::current_exe().unwrap())
            .args([
                "the_one_that_starts_after",
                "--exact",
                "--nocapture",
                "--test-threads=1",
            ])
            .env("GO_BACK_AFTER", top)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap()
    };
    // How long it takes when nobody stops it.
    let top = gone_back();
    let since = Instant::now();
    assert!(starts(top.path()).wait().unwrap().success());
    let mut whole = since.elapsed();

    let (mut before, mut after) = (0, 0);
    for stop in (0..=stops).rev() {
        let part = 1.1 * f64::from(stop) / f64::from(stops);
        loop {
            let top = gone_back();
            let mut child = starts(top.path());
            thread::sleep(whole.mul_f64(part));
            let _ = child.kill();
            child.wait().unwrap();
            let was_through = reached(top.path(), "After");
            // The next start, and one more after it.
            for moved in [1, 0] {
                let store = open_with(top.path(), Arc::new(SystemClock));
                store.after_going_back().unwrap();
                assert_eq!(store.let_go_now()[0].set_aside, moved);
                let told = notices(&store);
                let told: Vec<_> = told
                    .iter()
                    .filter(|text| text.starts_with(WENT_BACK))
                    .collect();
                assert_eq!(told.len(), 1, "{told:?}");
                assert!(!top.path().join("data/.going-back").exists());
                let named = beside(top.path());
                assert_eq!(named.len(), 1, "{named:?}");
                assert!(named[0].starts_with("Nonlinear before "), "{named:?}");
                assert!(told[0].contains(&named[0]), "{}", told[0]);
                let known = store.folders_from_before().unwrap();
                assert_eq!(known.len(), 1);
                assert_eq!(known[0].name, named[0]);
                is_from_the_backup(&store);
            }
            if was_through {
                after += 1;
                break;
            }
            before += 1;
            if part < 1.0 {
                break;
            }
            // It had longer than the whole of it and wasn't through, so it takes longer now.
            whole = whole.mul_f64(1.5);
            assert!(whole < Duration::from_secs(120), "too long: {whole:?}");
        }
    }
    assert!(
        before > 0 && after > 0,
        "{before} before it was through, {after} after"
    );
}

/// What the other process does: it goes back to a backup, and says at each step where it is.
/// At the step that it is told, it waits to be stopped. It is this test program, started with
/// the name of this one test. On its own, as a test, it does nothing.
#[test]
fn the_one_that_goes_back() {
    let Some(top) = env::var_os("GO_BACK_TOP").map(PathBuf::from) else {
        return;
    };
    let to = PathBuf::from(env::var_os("GO_BACK_TO").unwrap());
    let stop = env::var("GO_BACK_STOP").unwrap();
    let at = |step: Step| {
        let step = format!("{step:?}");
        if step == stop {
            wait_for_stop(&top, &stop);
        }
        fs::write(top.join("steps").join(&step), "").unwrap();
    };
    let store = if reached(&top, "sign-in") {
        let clock = Arc::new(TestClock::new());
        clock.advance(SystemClock.now() - clock.now());
        let store = open_with(&top, clock);
        let id = chat(&store);
        let said = store.chat_say(&owner_ctx(), id, "Question", &[]).unwrap();
        let answer = store.chat_take(said).unwrap().unwrap();
        store.chat_add(&[(answer, "One".into())]).unwrap();
        store.chat_add(&[(answer, " two".into())]).unwrap();
        assert_eq!(
            one::<String>(&store, "SELECT words FROM chat_said WHERE state = 'coming'"),
            "One"
        );
        store
    } else {
        open_with(&top, Arc::new(SystemClock))
    };
    let ready = store
        .get_ready_to_go_back_with(&to, |step| {
            assert!(store.let_go_now().is_empty());
            at(step);
        })
        .unwrap();
    // As the server does it: it stops, and its store is closed.
    drop(store);
    let home = Home::open(&top.join("data")).unwrap();
    go_back_with(ready, home, at).unwrap();
    if stop.starts_with("second-") {
        let store = open_with(&top, Arc::new(SystemClock));
        if stop == "second-note" {
            let here = top.clone();
            store.when_changed(Box::new(move |_| wait_for_stop(&here, "second-note")));
        }
        let (now, folder) = store.after_going_back().unwrap().unwrap().second.unwrap();
        if stop == "second-start" {
            wait_for_stop(&top, &stop);
        }
        if stop.contains("failure") {
            fs::rename(&folder, top.join("moved")).unwrap();
        }
        if stop == "second-refused" {
            store
                .set_second_backup_folder(&owner_ctx(), None, folder.parent())
                .unwrap();
        }
        if stop.starts_with("second-saving") || stop == "second-success" {
            // The database on the other disk has its name, or the failed
            // copy's notice has been written, but the change hasn't committed.
            let here = top.clone();
            let name = stop.clone();
            // For success let the time of the copy commit. No later change
            // should be needed to know it worked.
            let mut let_first_through = stop == "second-success";
            store
                .with_writer(|conn| {
                    Ok(conn.commit_hook(Some(move || {
                        if !let_first_through {
                            wait_for_stop(&here, &name);
                        }
                        let_first_through = false;
                        false
                    }))?)
                })
                .unwrap();
        }
        let result = store.copy_after_going_back_with(now, &folder, |partial| {
            if stop == "second-writing" {
                assert!(partial.join("nonlinear.db").is_file());
                wait_for_stop(&top, &stop);
            }
        });
        assert_eq!(result.is_err(), stop == "second-refused");
        wait_for_stop(&top, &stop);
    }
    fs::write(top.join("steps/Done"), "").unwrap();
}

fn wait_for_stop(top: &Path, step: &str) -> ! {
    fs::write(top.join("steps").join(step), "").unwrap();
    loop {
        thread::sleep(Duration::from_secs(1));
    }
}

/// A data folder with work in it, and a backup to go back to. Nothing has it open.
fn a_folder_to_go_back_in() -> (TempDir, Snapshot) {
    let top = TempDir::new().unwrap();
    let store = open_with(top.path(), Arc::new(SystemClock));
    store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    let snapshot = worked(&store, top.path());
    // The backup knows nothing of this list. Whichever folder wins,
    // the list and its file must still be there after a hard stop.
    store
        .start_state(None)
        .remember(
            "work",
            nonlinear_core::file_states::Why::First,
            None,
            &Default::default(),
        )
        .unwrap();
    // A cleanup is due, whichever step the process is stopped at.
    spare(&store.dir().join("backups"));
    fs::create_dir(top.path().join("steps")).unwrap();
    (top, snapshot)
}

fn starts_to_go_back(top: &Path, to: &Snapshot, stop: &str) -> Child {
    Command::new(env::current_exe().unwrap())
        .args([
            "the_one_that_goes_back",
            "--exact",
            "--nocapture",
            "--test-threads=1",
        ])
        .env("GO_BACK_TOP", top)
        .env("GO_BACK_TO", &to.dir)
        .env("GO_BACK_STOP", stop)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap()
}

fn reached(top: &Path, step: &str) -> bool {
    top.join("steps").join(step).exists()
}

/// What a start finds after a hard stop, whenever that was: one whole data folder, the one
/// from before or the one from the backup, and words that say which. Nothing is lost for it.
/// Says whether it is the one from the backup.
fn a_start_finds_one_whole_folder(top: &Path) -> bool {
    let data = top.join("data");
    // A start that comes later than ten minutes after the stop. Before that, a folder from
    // the very first moment, with nothing in it, would still be there.
    made_long_ago(top);
    let store = open_with(top, Arc::new(SystemClock));
    let went = store.after_going_back().unwrap();
    let mut look = store.let_go_now().remove(0);
    if look.nothing_because == Some(nonlinear_core::Doubt::BeingMade) {
        // A stop during the backup of now can leave a partial copy. Only the
        // next backup can clear it, so until then nothing should move.
        assert_eq!(look.set_aside, 0);
        store.back_up().unwrap();
        look = store.take_let_go().remove(0);
    }
    assert_eq!(look.set_aside, 1, "{look:?}");
    let told = notices(&store);
    let says = |what: &str| told.iter().filter(|text| text.starts_with(what)).count();
    let from_the_backup = titles(&store) == "one";
    if from_the_backup {
        is_from_the_backup(&store);
        let went = went.expect("it says that it went back");
        assert_eq!((says(WENT_BACK), says(NOT_GONE_BACK)), (1, 0), "{told:?}");
        assert!(!data.join(".going-back").exists());
        // The folder from before has its name, whether it had it yet or not.
        let name = went.kept_as.file_name().unwrap().to_str().unwrap();
        assert!(name.starts_with("Nonlinear before "), "{name}");
        assert_eq!(beside(top), [name]);
        assert!(
            told.join("\n")
                .contains(&format!("is in the folder \"{name}\""))
        );
        holds_what_was_before(&went.kept_as);
    } else {
        // Everything is as it was.
        assert_eq!(went, None);
        assert_eq!(titles(&store), "one, two");
        assert_eq!(open_claims(&store), 1);
        assert_eq!(says(WENT_BACK), 0, "{told:?}");
        // What was prepared can be taken away, and the owner is told that it is there.
        let left = store.left_by_going_back();
        assert_eq!(says(NOT_GONE_BACK), left.len(), "{told:?}");
        assert!(left.len() <= 1, "{left:?}");
        // A hard stop can fall between writing a file and recording it, even
        // before the first note gets its name. Those files must stay as found.
        let before = beside(top);
        assert!(before.len() <= 1, "{before:?}");
        let saved = before.first().map(|name| {
            assert!(name.starts_with(".restoring-"));
            all_in(&top.join(name))
        });
        let stayed = store.take_away_what_going_back_left().unwrap();
        if let Some(copy) = left.first() {
            assert_eq!(before, [copy.folder.file_name().unwrap().to_str().unwrap()]);
            assert_eq!(
                copy.folder.join(".going-back").exists(),
                copy.folder.exists()
            );
            assert_eq!(
                stayed,
                if copy.folder.exists() {
                    vec![copy.folder.clone()]
                } else {
                    vec![]
                }
            );
        } else {
            assert!(stayed.is_empty());
            assert_eq!(beside(top), before);
        }
        for name in beside(top) {
            let after = all_in(&top.join(&name));
            assert!(!after.is_empty(), "{name}");
            let saved = saved.as_ref().unwrap();
            if left.is_empty() {
                assert_eq!(&after, saved);
            }
            assert!(
                after
                    .iter()
                    .all(|(path, bytes)| saved.get(path) == Some(bytes))
            );
        }
        assert_eq!(titles(&store), "one, two");
        // And then it can go back, as if nothing had been.
        let to = store.snapshots().unwrap().pop().unwrap();
        let ready = store.get_ready_to_go_back(&to.dir).unwrap();
        drop(store);
        go_back(ready, Home::open(&data).unwrap()).unwrap();
        let store = open_with(top, Arc::new(SystemClock));
        assert!(store.after_going_back().unwrap().is_some());
        is_from_the_backup(&store);
    }
    from_the_backup
}

#[test]
fn a_stop_during_the_backup_of_now_leaves_cleanup_for_the_next_backup() {
    let (top, to) = a_folder_to_go_back_in();
    let partial = to.dir.with_file_name("2023-11-14T21-00-00Z.partial");
    fs::create_dir(&partial).unwrap();
    assert!(!a_start_finds_one_whole_folder(top.path()));
    assert!(!partial.exists());
}

#[test]
fn stopped_hard_at_any_step_there_is_one_whole_data_folder_and_the_next_start_says_which() {
    for step in STEPS {
        let (top, to) = a_folder_to_go_back_in();
        let name = format!("{step:?}");
        // The GitHub program keeps its own sign-in outside Nonlinear. Stand in
        // for it with a made-up token, and check the database's key names too.
        let sign_in = top.path().join("steps/sign-in");
        let token = Uuid::new_v4();
        fs::write(&sign_in, token.as_bytes()).unwrap();
        let word = open_with(top.path(), Arc::new(SystemClock))
            .word_for_names()
            .unwrap();
        stop_at(top.path(), &to, &name);
        let store = open_with(top.path(), Arc::new(SystemClock));
        let state = store.file_state(1).unwrap();
        assert!(
            state.whole && store.state_path(&state.list_sha, None).is_ok(),
            "{name}"
        );
        assert_eq!(store.word_for_names().unwrap(), word);
        let now = store
            .snapshots()
            .unwrap()
            .into_iter()
            .find(|s| s.dir != to.dir)
            .unwrap();
        let db = rusqlite::Connection::open(now.dir.join("nonlinear.db")).unwrap();
        let words: String = db
            .query_row(
                "SELECT words FROM chat_said WHERE state = 'coming'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(words, "One two", "{name}");
        drop((db, store));
        let from_the_backup = a_start_finds_one_whole_folder(top.path());
        let changed = matches!(step, Step::InPlace | Step::Named);
        assert_eq!(from_the_backup, changed, "{name}");
        assert!(fs::read(sign_in).unwrap() == token.as_bytes(), "{name}");
    }
}

/// At moments that no step names. `GO_BACK_STOPS=500` stops it at least that often.
#[test]
fn stopped_hard_at_any_moment_there_is_one_whole_data_folder_and_the_next_start_says_which() {
    let stops: u32 = env::var("GO_BACK_STOPS")
        .ok()
        .and_then(|many| many.parse().ok())
        .unwrap_or(24);
    // How long it takes when nobody stops it.
    let (top, to) = a_folder_to_go_back_in();
    let since = Instant::now();
    let mut child = starts_to_go_back(top.path(), &to, "never");
    assert!(child.wait().unwrap().success());
    let mut whole = since.elapsed();
    assert!(reached(top.path(), "Done"));
    assert!(a_start_finds_one_whole_folder(top.path()));

    let (mut before, mut after) = (0, 0);
    // Spread over the whole of it, and a little beyond. The latest moments come first: the Mac
    // may be busier now than when the time was taken, and only they can show that.
    for stop in (0..=stops).rev() {
        let part = 1.1 * f64::from(stop) / f64::from(stops);
        loop {
            let (top, to) = a_folder_to_go_back_in();
            let mut child = starts_to_go_back(top.path(), &to, "never");
            thread::sleep(whole.mul_f64(part));
            let _ = child.kill();
            child.wait().unwrap();
            if a_start_finds_one_whole_folder(top.path()) {
                after += 1;
                break;
            }
            before += 1;
            if part < 1.0 {
                break;
            }
            // It had longer than the whole of it and didn't come to the change, so it takes
            // longer now. Without this every later stop would come before the change too.
            whole = whole.mul_f64(1.5);
            assert!(whole < Duration::from_secs(120), "too long: {whole:?}");
        }
    }
    // Both happen, or the stops all came at one end and showed nothing.
    assert!(
        before > 0 && after > 0,
        "{before} before the change, {after} after it"
    );
}

#[test]
fn changed_and_unrecorded_files_in_a_prepared_copy_stay() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    drop(p.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    let left = p.store.left_by_going_back().remove(0).folder;
    let saved = all_in(&left.join("files")).into_keys().next().unwrap();
    let paths = [
        left.join("nonlinear.db"),
        left.join("files").join(&saved),
        left.join("files/tmp/save-mine"),
        left.join("backups/files").join(saved),
        left.join("backups")
            .join(snapshot.dir.file_name().unwrap())
            .join("nonlinear.db"),
        left.join("backups/2023-10-01T01-13-00Z/nonlinear.db"),
    ];
    for path in &paths {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, "mine").unwrap();
    }
    assert!(!take_away_leftover(&left).unwrap());
    for path in paths {
        assert_eq!(fs::read(path).unwrap(), b"mine");
    }
}

#[test]
fn going_back_keeps_the_file_and_its_receipt_until_changes_can_go_on() {
    let p = place();
    let snapshot = p.store.back_up().unwrap();
    let (sha, _) = p
        .store
        .save_for_issue(&owner_ctx(), &b"waiting"[..])
        .unwrap();
    p.clock.advance(86_400_000);
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let receipts = || one::<i64>(&p.store, "SELECT count(*) FROM file_senders");
    p.store.forget_unattached().unwrap();
    assert_eq!(receipts(), 1);
    assert_eq!(one::<String>(&p.store, "SELECT sha FROM sent_files"), sha);
    ready.give_up();
    p.store.forget_unattached().unwrap();
    assert_eq!(receipts(), 0);
}

#[test]
fn an_upload_that_finishes_during_the_pause_is_refused() {
    let p = place();
    let s = p.store.back_up().unwrap();
    struct Feed<'a>(&'a Arc<Store>, &'a Path, Option<nonlinear_core::GoingBack>);
    impl std::io::Read for Feed<'_> {
        fn read(&mut self, b: &mut [u8]) -> std::io::Result<usize> {
            if self.2.is_some() {
                return Ok(0);
            }
            b[0] = 47;
            self.2 = Some(self.0.get_ready_to_go_back(self.1).unwrap());
            Ok(1)
        }
    }
    for for_issue in [false, true] {
        let mut f = Feed(&p.store, &s.dir, None);
        let result = if for_issue {
            p.store.save_for_issue(&owner_ctx(), &mut f)
        } else {
            p.store.save_blob(&owner_ctx(), &mut f)
        };
        assert!(matches!(result, Err(CoreError::GoingBack)), "{result:?}");
        assert_eq!(one::<i64>(&p.store, "SELECT count(*) FROM sent_files"), 0);
        assert_eq!(one::<i64>(&p.store, "SELECT count(*) FROM file_senders"), 0);
        assert!(all_in(&p.data.join("files")).is_empty());
        f.2.unwrap().give_up();
    }
}

#[test]
fn a_second_copy_blocks_every_press_before_anything_is_made() {
    let p = place();
    let snapshot = p.store.back_up().unwrap();
    let disk = TempDir::new().unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(disk.path()), None)
        .unwrap();
    let second = p.store.second_folder().unwrap().unwrap().own;
    p.store
        .back_up_with(|copy| {
            if copy.starts_with(&second) {
                for _ in 0..2 {
                    let why = p
                        .store
                        .get_ready_to_go_back(&snapshot.dir)
                        .unwrap_err()
                        .to_string();
                    assert!(!why.contains("choose no second folder"), "{why}");
                    for word in ["Wait", "disconnect"] {
                        assert!(why.contains(word), "{why}");
                    }
                    assert!(!p.store.is_going_back());
                    assert_eq!(p.store.snapshots().unwrap().len(), 2);
                    assert!(beside(p.top.path()).is_empty());
                    issue(&p.store, "after");
                }
            }
        })
        .unwrap();
    assert_eq!(titles(&p.store), "after, after");
    p.store
        .get_ready_to_go_back(&snapshot.dir)
        .unwrap()
        .give_up();
}

#[test]
fn going_back_leaves_the_second_copy_for_the_next_start() {
    let mut p = place();
    let disk = TempDir::new().unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(disk.path()), None)
        .unwrap();
    let second = p.store.second_folder().unwrap().unwrap().own;
    let snapshot = p.store.back_up().unwrap();
    let before = all_in(&second);
    p.clock.advance(61000);
    issue(&p.store, "after");
    goes_back(&mut p, &snapshot);
    assert!(
        all_in(&second) == before,
        "the old store asked the second disk"
    );
    let text = the_notice(&p.store);
    assert!(!text.contains("second folder"), "{text}");
}

fn with_second(p: &Place) -> PathBuf {
    let disk = p.top.path().join("disk");
    fs::create_dir(&disk).unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(&disk), None)
        .unwrap();
    disk
}

fn deferred(p: &mut Place, to: &Snapshot) -> (Snapshot, PathBuf) {
    p.clock.advance(61_000);
    let ready = p.store.get_ready_to_go_back(&to.dir).unwrap();
    p.close();
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap().unwrap().second.unwrap()
}

fn missed(store: &Store) -> Vec<String> {
    notices(store)
        .into_iter()
        .filter(|text| text.contains("just before going back"))
        .collect()
}

#[test]
fn deferred_copy_stopped_before_the_note_goes_is_not_sent_again() {
    stop_second("second-note");
}

#[test]
fn deferred_copy_stopped_before_the_thread_starts_is_reported() {
    stop_second("second-start");
}

#[test]
fn deferred_copy_stopped_while_writing_is_reported() {
    stop_second("second-writing");
}

#[test]
fn deferred_copy_stopped_before_saving_success_is_reported() {
    stop_second("second-saving-success");
}

#[test]
fn deferred_copy_stopped_before_saving_failure_is_reported() {
    stop_second("second-saving-failure");
}

#[test]
fn deferred_copy_stopped_after_the_result_is_not_reported_again() {
    for step in ["second-success", "second-failure", "second-refused"] {
        stop_second(step);
    }
}

fn stop_second(step: &str) {
    let mut p = place();
    with_second(&p);
    let to = p.store.back_up().unwrap();
    fs::create_dir(p.top.path().join("steps")).unwrap();
    p.close();
    stop_at(p.top.path(), &to, step);
    for _ in 0..2 {
        p.again();
        let went = p.store.after_going_back().unwrap();
        assert!(went.and_then(|w| w.second).is_none(), "{step}: sent twice");
        let said = missed(&p.store);
        if step == "second-success" {
            assert!(said.is_empty(), "{step}: {said:?}");
        } else {
            assert_eq!(said.len(), 1, "{step}: {said:?}");
            let interrupted = !matches!(step, "second-failure" | "second-refused");
            assert_eq!(said[0].contains("stopped"), interrupted, "{step}: {said:?}");
        }
        p.close();
    }
}

#[test]
fn deferred_copy_is_told_again_after_the_first_notice_was_closed() {
    twice_without_the_disk(true);
}

#[test]
fn deferred_copy_leaves_the_first_notice_open() {
    twice_without_the_disk(false);
}

fn twice_without_the_disk(close: bool) {
    let mut p = place();
    let disk = with_second(&p);
    let first = p.store.back_up().unwrap();
    fs::rename(disk, p.top.path().join("away")).unwrap();
    let (now, folder) = deferred(&mut p, &first);
    let at = now.at;
    p.store.copy_after_going_back(now, &folder).unwrap();
    let first = missed(&p.store);
    assert_eq!(first.len(), 1, "{first:?}");
    if close {
        let ask = p
            .store
            .open_asks()
            .unwrap()
            .into_iter()
            .find(|a| a.question == first[0])
            .unwrap();
        p.store.answer(&owner_ctx(), ask.id, "I know").unwrap();
    }
    // Restore a backup that includes the first notice and any answer to it.
    p.clock.advance(61_000);
    let next = p.store.back_up().unwrap();
    let (now, folder) = deferred(&mut p, &next);
    let later = now.at;
    p.store.copy_after_going_back(now, &folder).unwrap();
    let open = missed(&p.store);
    assert_eq!(open.len(), if close { 1 } else { 2 }, "{open:?}");
    assert_eq!(open.contains(&first[0]), !close);
    for time in [at, later] {
        let when = jiff::Timestamp::from_millisecond(time)
            .unwrap()
            .to_zoned_datetime(jiff::tz::TimeZone::system())
            .strftime("%H:%M")
            .to_string();
        let text = if time == at {
            &first[0]
        } else {
            open.iter().find(|t| **t != first[0]).unwrap()
        };
        assert!(text.contains(&when), "{text}");
    }
}

#[test]
fn deferred_copy_distinguishes_two_backups_from_the_same_second() {
    let mut p = place();
    let disk = with_second(&p);
    let to = p.store.back_up().unwrap();
    fs::rename(disk, p.top.path().join("away")).unwrap();
    let (one, folder) = deferred(&mut p, &to);
    p.store.copy_after_going_back(one.clone(), &folder).unwrap();
    let next = p.store.back_up().unwrap();
    p.clock.advance(-61_000);
    let (two, folder) = deferred(&mut p, &next);
    assert_eq!(one.at, two.at);
    assert_ne!(one.dir, two.dir);
    p.store.copy_after_going_back(two, &folder).unwrap();
    let said = missed(&p.store);
    assert_eq!(said.len(), 2);
    assert_ne!(said[0], said[1]);
}

#[test]
fn deferred_copy_in_an_older_backup_does_not_mean_a_stop() {
    let mut p = place();
    with_second(&p);
    let to = p.store.back_up().unwrap();
    let (one, folder) = deferred(&mut p, &to);
    p.clock.advance(61_000);
    let during = p.store.back_up().unwrap();
    p.store.copy_after_going_back(one, &folder).unwrap();
    let (two, folder) = deferred(&mut p, &during);
    p.store.copy_after_going_back(two, &folder).unwrap();
    assert!(missed(&p.store).is_empty(), "{:?}", missed(&p.store));
}

#[test]
fn deferred_copy_failure_outlasts_the_folder_trouble() {
    let mut p = place();
    let disk = with_second(&p);
    let folder = p.store.second_folder().unwrap().unwrap().own;
    let moved = disk.join("moved");
    fs::rename(&folder, &moved).unwrap();
    p.store.back_up().unwrap();
    p.clock.advance(61_000);
    let to = p.store.back_up().unwrap();
    let (now, folder) = deferred(&mut p, &to);
    let trouble = "The second backup folder can't be reached.";
    assert!(notices(&p.store).iter().any(|s| s.starts_with(trouble)));
    p.store.copy_after_going_back(now, &folder).unwrap();
    fs::rename(moved, folder).unwrap();
    p.clock.advance(3_600_000);
    p.store.back_up().unwrap();
    assert!(!notices(&p.store).iter().any(|s| s.starts_with(trouble)));
    assert_eq!(missed(&p.store).len(), 1, "{:?}", notices(&p.store));
}

#[test]
fn deferred_copy_says_how_many_files_the_database_arrived_without() {
    for (count, words) in [(1, "1 file was missing"), (2, "2 files were missing")] {
        let mut p = place();
        with_second(&p);
        let id = issue(&p.store, "one");
        let to = p.store.back_up().unwrap();
        for n in 0..count {
            let name = format!("later-{n}.txt");
            let (sha, _) = p.store.save_blob(&owner_ctx(), name.as_bytes()).unwrap();
            p.store.attach(&owner_ctx(), &id, &name, &sha).unwrap();
        }
        let (now, folder) = deferred(&mut p, &to);
        let db = folder
            .join(now.dir.file_name().unwrap())
            .join("nonlinear.db");
        fs::rename(p.data.join("backups/files"), p.top.path().join("aside")).unwrap();
        p.store.copy_after_going_back(now, &folder).unwrap();
        assert!(db.is_file());
        let all = missed(&p.store);
        assert_eq!(all.len(), 1, "{:?}", notices(&p.store));
        assert!(
            all[0].contains(words) && all[0].contains("database"),
            "{all:?}"
        );
        assert!(!all[0].contains("wasn't copied"));
        p.close();
        p.again();
        assert!(p.store.after_going_back().unwrap().is_none());
        assert_eq!(missed(&p.store), all);
    }
}

#[test]
fn the_owner_hears_when_the_second_folder_changed() {
    missed_second_copy(true);
}

#[test]
fn the_owner_hears_when_the_second_copy_fails() {
    missed_second_copy(false);
}

fn missed_second_copy(changed: bool) {
    let mut p = place();
    let disk = TempDir::new().unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(disk.path()), None)
        .unwrap();
    let snapshot = p.store.back_up().unwrap();
    if changed {
        let from = p.store.second_folder().unwrap().unwrap().chosen;
        p.store
            .set_second_backup_folder(&owner_ctx(), Some(disk.path()), Some(&from))
            .unwrap();
    }
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    p.close();
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    let (now, second) = p.store.after_going_back().unwrap().unwrap().second.unwrap();
    let warning = "The backup made just before going back";
    assert!(!notices(&p.store).iter().any(|text| text.contains(warning)));
    let why = if changed {
        "changed"
    } else {
        fs::rename(&second, disk.path().join("moved")).unwrap();
        "disk"
    };
    let result = p.store.copy_after_going_back(now, &second);
    assert_eq!(result.is_err(), changed);
    let all = notices(&p.store);
    assert_eq!(
        all.iter()
            .filter(|text| text.contains(warning)
                && text.contains("wasn't copied to the second folder")
                && text.contains(why))
            .count(),
        1,
        "{all:?}"
    );
    assert!(!the_notice(&p.store).contains("second folder"));
}

#[test]
fn the_missing_folder_on_a_connected_disk_is_reported_at_once() {
    let p = place();
    let disk = TempDir::new().unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(disk.path()), None)
        .unwrap();
    let second = p.store.second_folder().unwrap().unwrap().own;
    p.store.back_up().unwrap();
    fs::rename(second, disk.path().join("moved")).unwrap();
    p.store.back_up().unwrap();
    assert!(
        notices(&p.store)
            .iter()
            .any(|n| n.contains("can't be reached"))
    );
}

#[test]
fn housekeeping_during_preparation_cannot_hide_a_claim() {
    let mut p = place();
    let id = issue(&p.store, "one");
    let a = agent(&p.store, p.top.path(), "agent-a");
    let s = p.store.back_up().unwrap();
    p.store.claim(&again(&a), &id, false, &[]).unwrap();
    let expired = one::<i64>(&p.store, "SELECT expires_at FROM claims");
    while p.clock.now() < expired - 1000 {
        p.clock.advance((expired - 1000 - p.clock.now()).min(30000));
        p.store.tick().unwrap();
    }
    let r = p
        .store
        .get_ready_to_go_back_with(&s.dir, |step| {
            if step == Step::BackedUp {
                assert_eq!(open_claims(&p.store), 1);
                p.clock.advance(2000);
                p.store.tick().unwrap();
                assert_eq!(open_claims(&p.store), 0);
            }
        })
        .unwrap();
    assert_eq!(r.ended, 1);
    p.close();
    go_back(r, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    let a = by_name(&p.store, "agent-a");
    let said = notice_at(&p, &a);
    assert!(said.is_some() || the_notice(&p.store).contains("agent-a"));
}

#[test]
fn a_second_restore_keeps_the_original_time_of_a_missing_crew_member() {
    let mut p = place();
    let first = p.store.back_up().unwrap();
    p.clock.advance(61000);
    let second = p.store.back_up().unwrap();
    agent(&p.store, p.top.path(), "agent-b");
    p.clock.advance(61000);
    goes_back(&mut p, &second);
    assert!(p.store.left_out_by_going_back("agent-b").unwrap().is_some());
    p.clock.advance(61000);
    goes_back(&mut p, &first);
    assert!(p.store.left_out_by_going_back("agent-b").unwrap().is_some());
    p.clock.advance(30 * 86_400_000 - 61_000);
    assert!(p.store.left_out_by_going_back("agent-b").unwrap().is_none());
}

#[test]
fn the_notice_names_files_that_undo_cannot_bring_back() {
    let mut p = place();
    let id = issue(&p.store, "one");
    let first = p.store.back_up().unwrap();
    let (sha, _) = p.store.save_blob(&owner_ctx(), &b"later file"[..]).unwrap();
    p.store
        .attach(&owner_ctx(), &id, "later.txt", &sha)
        .unwrap();
    let path = p.store.blob_path(&sha).unwrap();
    fs::rename(&path, p.top.path().join("moved file")).unwrap();
    p.clock.advance(61000);
    let r = p.store.get_ready_to_go_back(&first.dir).unwrap();
    let now = r.backed_up.clone().unwrap();
    p.close();
    go_back(r, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    let said = the_notice(&p.store);
    let undo = p.store.get_ready_to_go_back(&now.dir).unwrap();
    assert_eq!(undo.missing, ["later.txt"]);
    assert!(!said.contains("it has everything"), "{said}");
    assert!(
        said.contains("later.txt") && said.contains("By hand instead"),
        "{said}"
    );
}

#[test]
fn a_file_in_place_of_the_second_folder_is_reported_at_once() {
    let p = place();
    let top = TempDir::new().unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(top.path()), None)
        .unwrap();
    let own = p.store.own_folders().unwrap().pop().unwrap();
    p.store.back_up().unwrap();
    p.clock.advance(61000);
    fs::rename(&own, top.path().join("moved")).unwrap();
    fs::write(&own, "not a folder").unwrap();
    p.store.back_up().unwrap();
    assert!(
        notices(&p.store)
            .iter()
            .any(|n| n.contains("can't be reached"))
    );
}

#[test]
fn going_back_keeps_the_latest_copy_time_for_the_same_folder() {
    let mut p = place();
    let top = TempDir::new().unwrap();
    let disk = top.path().join("disk");
    fs::create_dir(&disk).unwrap();
    p.store
        .set_second_backup_folder(&owner_ctx(), Some(&disk), None)
        .unwrap();
    let first = p.store.back_up().unwrap();
    p.clock.advance(3 * 86400000);
    p.store.back_up().unwrap();
    fs::rename(&disk, top.path().join("moved")).unwrap();
    p.clock.advance(61000);
    goes_back(&mut p, &first);
    p.clock.advance(3600000);
    p.store.back_up().unwrap();
    assert!(
        !notices(&p.store)
            .iter()
            .any(|n| n.contains("can't be reached"))
    );
}

#[test]
fn a_late_copy_to_the_old_folder_cannot_set_the_new_folders_clock() {
    let p = place();
    let old = TempDir::new().unwrap();
    let new = TempDir::new().unwrap();
    let store = &p.store;
    let choose = |top: &Path, from: Option<&Path>| {
        store
            .set_second_backup_folder(&owner_ctx(), Some(top), from)
            .unwrap();
        store.second_folder().unwrap().unwrap().own
    };
    let one = choose(old.path(), None);
    store
        .back_up_with(|copy| {
            if copy.starts_with(&one) {
                p.clock.advance(60000);
                let disk = new.path().join("disk");
                fs::create_dir(&disk).unwrap();
                choose(&disk, one.parent());
                p.clock.advance(4 * 3600000);
                store.back_up().unwrap();
                fs::rename(&disk, new.path().join("moved")).unwrap();
            }
        })
        .unwrap();
    p.clock.advance(21 * 3600000);
    store.back_up().unwrap();
    assert!(
        !notices(store)
            .iter()
            .any(|n| n.contains("can't be reached"))
    );
}

#[test]
fn moving_a_folder_away_doesnt_free_its_recorded_name() {
    let mut p = place();
    let first = p.store.back_up().unwrap();
    p.clock.advance(61000);
    goes_back(&mut p, &first);
    let old = p.store.folders_from_before().unwrap().remove(0);
    fs::rename(&old.folder, p.top.path().join("moved")).unwrap();
    p.clock.advance(61000);
    let second = p.store.back_up().unwrap();
    p.clock.advance(61000);
    goes_back(&mut p, &second);
    let new = p.store.folders_from_before().unwrap().remove(0);
    assert_ne!(new.name, old.name);
    assert_eq!(new.to, second.at);
}

#[test]
fn a_replacement_for_the_waiting_folder_does_not_get_moved() {
    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
    let waiting = the_copy_that_waits(p.top.path());
    drop(p.store);
    let moved = p.top.path().join("moved");
    go_back_with(ready, Home::open(&p.data).unwrap(), |step| {
        if step == Step::InPlace {
            fs::rename(&waiting, &moved).unwrap();
            fs::create_dir(&waiting).unwrap();
            fs::write(waiting.join("mine"), "mine").unwrap();
        }
    })
    .unwrap();
    assert_eq!(fs::read(waiting.join("mine")).unwrap(), b"mine");
    holds_what_was_before(&moved);
    let store = open_with(p.top.path(), p.clock);
    assert!(nonlinear_core::folder_before_restore(&p.data).is_err());
    store.after_going_back().unwrap();
    assert!(store.folders_from_before().unwrap().is_empty());
    assert!(p.data.join(".going-back").is_file());
    let words = the_notice(&store);
    assert!(words.contains("isn't where it was"), "{words}");
    assert!(!words.contains("The folder is here"), "{words}");
    fs::rename(&waiting, p.top.path().join("other")).unwrap();
    fs::rename(&moved, &waiting).unwrap();
    store.after_going_back().unwrap();
    let kept = store.folders_from_before().unwrap();
    holds_what_was_before(&kept[0].folder);
    assert!(!p.data.join(".going-back").exists());
}

fn stop_at(top: &Path, to: &Snapshot, name: &str) {
    let mut child = starts_to_go_back(top, to, name);
    let since = Instant::now();
    while !reached(top, name) {
        assert!(
            child.try_wait().unwrap().is_none(),
            "{name}: it ended by itself"
        );
        assert!(
            since.elapsed() < Duration::from_secs(120),
            "{name}: too long"
        );
        thread::sleep(Duration::from_millis(2));
    }
    // No orderly end: nothing that it still held in memory is written.
    child.kill().unwrap();
    child.wait().unwrap();
    assert!(!reached(top, "Done"));
}

#[test]
fn reconnecting_the_disk_does_not_hide_the_folder_from_before() {
    let (top, to) = a_folder_to_go_back_in();
    stop_at(top.path(), &to, "InPlace");
    let path = top.path().join("data/.going-back");
    let mut note: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    note["original"][0] = json!(0);
    fs::write(path, note.to_string()).unwrap();
    assert!(a_start_finds_one_whole_folder(top.path()));
}

// Run twice with the same new test path, reconnecting the disk between runs.
#[test]
#[ignore = "needs an APFS disk that can be disconnected"]
fn reconnect_a_real_disk_after_the_exchange() {
    let top = PathBuf::from(env::var_os("GO_BACK_DISK").unwrap());
    if !top.exists() {
        fs::create_dir(&top).unwrap();
        let store = open_with(&top, Arc::new(SystemClock));
        store.add_team(&owner_ctx(), "TST", "Test").unwrap();
        let to = worked(&store, &top);
        spare(&store.dir().join("backups"));
        drop(store);
        fs::create_dir(top.join("steps")).unwrap();
        stop_at(&top, &to, "InPlace");
    } else {
        assert!(reached(&top, "InPlace"));
        let note: Value =
            serde_json::from_slice(&fs::read(top.join("data/.going-back")).unwrap()).unwrap();
        assert_ne!(
            note["original"][0],
            json!(fs::metadata(&top).unwrap().dev())
        );
        assert!(a_start_finds_one_whole_folder(&top));
    }
}

#[test]
fn a_stop_before_the_note_is_rewritten_keeps_the_file_records() {
    let (top, to) = a_folder_to_go_back_in();
    stop_at(top.path(), &to, "FilesCopied");
    let store = open_with(top.path(), Arc::new(SystemClock));
    let left = store.left_by_going_back().remove(0).folder;
    assert!(left.join("nonlinear.db").exists());
    assert!(left.join("states").is_dir());
    assert!(left.join("backups").is_dir());
    assert!(take_away_leftover(&left).unwrap());
    assert!(!left.exists());
}

#[test]
fn what_stays_is_listed_without_another_notice() {
    let p = place();
    let to = p.store.back_up().unwrap();
    drop(p.store.get_ready_to_go_back(&to.dir).unwrap());
    let left = p.store.left_by_going_back().remove(0).folder;
    fs::write(left.join("mine"), "mine").unwrap();
    p.store.after_going_back().unwrap();
    assert!(
        notices(&p.store)
            .iter()
            .any(|n| n.starts_with(NOT_GONE_BACK))
    );
    assert_eq!(
        p.store.take_away_what_going_back_left().unwrap(),
        std::slice::from_ref(&left)
    );
    p.store.after_going_back().unwrap();
    assert_eq!(p.store.left_by_going_back().len(), 1);
    assert!(
        !notices(&p.store)
            .iter()
            .any(|n| n.starts_with(NOT_GONE_BACK))
    );
    assert_eq!(fs::read(left.join("mine")).unwrap(), b"mine");
}

#[test]
fn a_note_that_cannot_be_saved_gives_up_the_copy() {
    let p = place();
    let to = worked(&p.store, p.top.path());
    for write in [1, 2] {
        let why = p
            .store
            .get_ready_with_failed_note(&to.dir, write)
            .unwrap_err()
            .to_string();
        assert!(why.contains("Nothing changed"), "{why}");
        assert!(beside(p.top.path()).is_empty(), "write {write}");
        assert!(!p.store.is_going_back());
    }
}

#[test]
fn the_choice_and_the_exchange_both_skip_names_used_before() {
    let mut p = place();
    let to = p.store.back_up().unwrap();
    let first = p.store.would_be_kept_as();
    let occupied = p.top.path().join(&first);
    fs::create_dir(&occupied).unwrap();
    goes_back(&mut p, &to);
    let old = p.store.folders_from_before().unwrap().remove(0);
    assert_eq!(old.name, format!("{first} (2)"));
    fs::rename(old.folder, p.top.path().join("moved")).unwrap();
    assert_eq!(p.store.would_be_kept_as(), format!("{first} (3)"));
    fs::rename(&occupied, p.top.path().join("also moved")).unwrap();
    let ready = p.store.get_ready_to_go_back(&to.dir).unwrap();
    assert_eq!(ready.kept_as, first);
    fs::create_dir(&occupied).unwrap();
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    let above = p.top.path().canonicalize().unwrap();
    assert_eq!(went.kept_as, above.join(format!("{first} (3)")));
}

#[test]
fn going_back_to_before_the_word_for_keys_keeps_the_current_word() {
    let mut p = place();
    let usual = p.store.back_up().unwrap();
    let name = p.store.make_linear_key_name().unwrap();
    goes_back(&mut p, &usual);
    assert_eq!(p.store.linear_key_name().unwrap(), Some(name));

    let mut p = place();
    p.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            tx.conn.execute(
                "UPDATE settings SET key = 'before' WHERE key = 'safe.word'",
                [],
            )?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    let old = p.store.back_up().unwrap();
    let word = p.store.word_for_names().unwrap();
    let name = p.store.make_linear_key_name().unwrap();
    goes_back(&mut p, &old);
    assert_eq!(p.store.word_for_names().unwrap(), word);
    assert_eq!(p.store.linear_key_name().unwrap(), Some(name));
}

#[test]
fn going_back_to_a_backup_with_its_own_word_keeps_it() {
    let mut p = place();
    let word = p.store.word_for_names().unwrap();
    let old = p.store.back_up().unwrap();
    p.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            tx.conn.execute(
                "UPDATE settings SET value = lower(hex(randomblob(16))) WHERE key = 'safe.word'",
                [],
            )?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    assert_ne!(p.store.word_for_names().unwrap(), word);
    p.store.make_linear_key_name().unwrap();
    goes_back(&mut p, &old);
    assert_eq!(p.store.word_for_names().unwrap(), word);
    assert_eq!(p.store.linear_key_name().unwrap(), None);
}

fn chat(store: &Store) -> i64 {
    let new = nonlinear_core::NewChat {
        place: nonlinear_core::ChatPlace::Account {
            program: nonlinear_core::AiProgram::ALL[0],
            account: None,
        },
        model: "model-a".into(),
    };
    store.chat_new(&owner_ctx(), &new).unwrap()
}

#[test]
fn going_back_stops_an_answer_in_the_backup_and_keeps_the_words_and_file() {
    let mut p = place();
    let chat = chat(&p.store);
    let (sha, _) = p.store.save_blob(&owner_ctx(), &b"chart"[..]).unwrap();
    let file = nonlinear_core::NewChatFile {
        name: "chart.png".into(),
        sha: sha.clone(),
    };
    let said = p
        .store
        .chat_say(&owner_ctx(), chat, "What is here?", &[file])
        .unwrap();
    let answer = p.store.chat_take(said).unwrap().unwrap();
    p.store.chat_add(&[(answer, "A chart".into())]).unwrap();
    let old = p.store.back_up().unwrap();
    p.store
        .chat_said(answer, nonlinear_core::SaidState::Whole)
        .unwrap();
    let copy = p.store.open_backup(&old.dir).unwrap();
    let view = Store::open(Home::open(&copy.folder).unwrap(), p.clock.clone()).unwrap();
    assert_eq!(fs::read(view.blob_path(&sha).unwrap()).unwrap(), b"chart");
    drop(view);
    nonlinear_core::close_backup(&copy.folder).unwrap();
    goes_back(&mut p, &old);
    assert_eq!(
        fs::read(p.store.blob_path(&sha).unwrap()).unwrap(),
        b"chart"
    );
    let page = p.store.chat(chat, None).unwrap();
    assert_eq!(page.said[1].words, "A chart");
    assert_eq!(page.said[1].state, nonlinear_core::SaidState::Stopped);
    assert_eq!(p.store.chats_were_cut_off().unwrap(), 0);
}

#[test]
fn going_back_keeps_chat_folders_beside_the_data_and_gives_no_number_again() {
    let mut p = place();
    let first = chat(&p.store);
    let old = p.store.back_up().unwrap();
    let later = chat(&p.store);
    for id in [first, later] {
        let dir = p.data.join("chats").join(id.to_string());
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("notes"), "only later").unwrap();
    }
    let ready = p.store.get_ready_to_go_back(&old.dir).unwrap();
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    assert!(chat(&p.store) > later);
    for id in [first, later] {
        let name = Path::new("chats").join(id.to_string());
        assert!(!p.data.join(&name).exists());
        assert_eq!(
            fs::read_to_string(went.kept_as.join(name).join("notes")).unwrap(),
            "only later"
        );
    }
}

#[test]
fn going_back_does_not_resume_a_programs_later_conversation() {
    let mut p = place();
    let id = chat(&p.store);
    p.store.chat_their_id(id, Some("their-1")).unwrap();
    let old = p.store.back_up().unwrap();
    p.store
        .chat_say(&owner_ctx(), id, "Only later", &[])
        .unwrap();
    goes_back(&mut p, &old);
    assert!(p.store.chat(id, None).unwrap().said.is_empty());
    assert_eq!(p.store.chat_to_run(id).unwrap().their_id, None);
    assert_ne!(one::<String>(&p.store, "SELECT copies FROM chats"), "[]");
}

#[test]
fn going_back_keeps_pending_words_of_a_later_chat_in_the_backup_of_now() {
    let mut p = place();
    let old = p.store.back_up().unwrap();
    let id = chat(&p.store);
    let said = p.store.chat_say(&owner_ctx(), id, "Question", &[]).unwrap();
    let answer = p.store.chat_take(said).unwrap().unwrap();
    p.store.chat_add(&[(answer, "One".into())]).unwrap();
    p.store.chat_add(&[(answer, " two".into())]).unwrap();
    p.clock.advance(61_000);
    let ready = p.store.get_ready_to_go_back(&old.dir).unwrap();
    let now = ready.backed_up.as_ref().unwrap();
    let db = rusqlite::Connection::open(now.dir.join("nonlinear.db")).unwrap();
    let words: String = db
        .query_row("SELECT words FROM chat_said WHERE id = ?1", [answer], |r| {
            r.get(0)
        })
        .unwrap();
    drop(db);
    p.store.chat_add(&[(answer, " three".into())]).unwrap();
    p.store.stop_saving().unwrap();
    assert!(matches!(
        p.store.chat_add(&[(answer, " more".into())]),
        Err(CoreError::Stopping)
    ));
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    assert!(matches!(
        p.store.chat(id, None),
        Err(CoreError::NotFound(_))
    ));
    let before = Store::open(Home::open(&went.kept_as).unwrap(), p.clock.clone()).unwrap();
    assert_eq!(
        before.chat(id, None).unwrap().said[1].words,
        "One two three"
    );
    assert_eq!(words, "One two");
}

#[test]
fn going_back_refuses_a_draft_based_on_a_later_text() {
    let mut p = place();
    issue(&p.store, "one");
    let key = "draft.TST-1.comment";
    let draft = |text: &str| json!({"from":"", "text":text});
    p.store
        .set_draft(&owner_ctx(), key, None, draft("before"), None)
        .unwrap();
    let old = p.store.back_up().unwrap();
    p.store
        .set_draft(&owner_ctx(), key, Some("before"), draft("later"), None)
        .unwrap();
    goes_back(&mut p, &old);
    let result = p
        .store
        .set_draft(&owner_ctx(), key, Some("later"), draft("next"), None);
    assert!(
        matches!(result, Err(CoreError::OtherDraft { .. })),
        "{result:?}"
    );
    assert_eq!(p.store.drafts().unwrap()[0].value, draft("before"));
}

#[test]
fn going_back_replays_the_saved_answers_for_filing_and_joining() {
    let mut p = place();
    let label = |name: &str| {
        p.store
            .add_label_to_team(
                &owner_ctx(),
                nonlinear_core::NewLabel {
                    team: Some("TST".into()),
                    name: name.into(),
                    group: None,
                    color: None,
                },
            )
            .unwrap()
    };
    let (from, into) = (label("first"), label("second"));
    let (filing, joining) = (owner_ctx(), owner_ctx());
    let file = |s: &Store| {
        s.file(&filing, common::new_issue("first"), true, &[])
            .unwrap()
    };
    let join = |s: &Store| s.join_labels(&joining, from, into, None).unwrap();
    let (filed, joined) = (file(&p.store), join(&p.store));
    let old = p.store.back_up().unwrap();
    let later = owner_ctx();
    let another = |s: &Store| {
        s.file(&later, common::new_issue("second"), true, &[])
            .unwrap()
    };
    another(&p.store);
    let ready = p.store.get_ready_to_go_back(&old.dir).unwrap();
    assert_eq!(file(&p.store), filed);
    assert_eq!(join(&p.store), joined);
    p.close();
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    let events = || one::<i64>(&p.store, "SELECT count(*) FROM events");
    let before = events();
    assert_eq!(file(&p.store), filed);
    assert_eq!(join(&p.store), joined);
    assert_eq!(events(), before);
    assert_eq!(titles(&p.store), "first");
    // A request absent from the backup is new if deliberately sent again.
    assert_eq!(another(&p.store), another(&p.store));
    assert_eq!(titles(&p.store), "first, second");
}

fn dated_look(p: &Place, repo: &nonlinear_core::RepoSeen) {
    p.store
        .measured_github_time(repo.answered_at, p.clock.elapsed());
    p.store.saw_pulls(repo, &[]).unwrap();
}

fn linked(p: &Place) -> (nonlinear_core::RepoSeen, nonlinear_core::SeenPull) {
    use nonlinear_core::{Field, PullState, RepoFacts, RepoSeen, SeenPull, What};
    let name = "somebody/something";
    let edit = common::edits::edit(
        What::Team("TST".into()),
        Field::Repos,
        json!([]),
        json!([name]),
    );
    p.store.edit(&owner_ctx(), &[edit]).unwrap();
    let repo = RepoSeen {
        linked_as: name.into(),
        answered_at: p.clock.now(),
        ahead: Some(0),
        last_look: None,
        whole: true,
        facts: Some(RepoFacts {
            github_id: 5,
            name: name.into(),
            private: true,
            default_branch: "main".into(),
        }),
    };
    dated_look(p, &repo);
    let id = issue(&p.store, "first");
    let later = p.clock.now() + 1000;
    let pull = SeenPull {
        number: 1,
        title: "first".into(),
        body: String::new(),
        branch: id,
        base: "main".into(),
        stack_base: None,
        commit: "commit-1".into(),
        state: PullState::Open,
        from: Some(name.into()),
        by_a_person: true,
        work: nonlinear_core::SeenWork {
            viewer: true,
            author_id: Some("1".into()),
            checks: Some((1, 0, 0)),
            ..Default::default()
        },
        created_at: later,
        updated_at: later,
        merged_at: None,
        closed_at: None,
    };
    (repo, pull)
}

#[test]
fn going_back_takes_no_late_answer_from_github() {
    let p = place();
    let (repo, pull) = linked(&p);
    let old = p.store.back_up().unwrap();
    p.clock.advance(2000);
    let ready = p.store.get_ready_to_go_back(&old.dir).unwrap();
    let result = p.store.saw_pulls(&repo, &[pull]);
    assert!(matches!(result, Err(CoreError::GoingBack)), "{result:?}");
    ready.give_up();
}

#[test]
fn going_back_shows_what_changed_on_github_without_moving_the_issue() {
    let mut p = place();
    let (mut repo, mut pull) = linked(&p);
    let known = p.store.repos_to_ask().unwrap();
    let old = p.store.back_up().unwrap();
    p.clock.advance(2000);
    assert_eq!(p.store.saw_pulls(&repo, &[pull.clone()]).unwrap().len(), 1);
    assert_ne!(p.store.repos_to_ask().unwrap(), known);
    p.clock.advance(61_000);
    goes_back(&mut p, &old);
    assert_eq!(p.store.repos_to_ask().unwrap(), known);
    repo.answered_at = p.clock.now();
    assert!(
        p.store
            .saw_pulls(&repo, &[pull.clone()])
            .unwrap()
            .is_empty()
    );
    let view = p.store.view_issue(&pull.branch).unwrap();
    assert_eq!(view.pulls.len(), 1);
    assert_ne!(view.status_kind, "review");
    p.clock.advance(2000);
    pull.number = 2;
    pull.created_at = p.clock.now();
    pull.updated_at = p.clock.now();
    assert_eq!(p.store.saw_pulls(&repo, &[pull]).unwrap().len(), 1);
}

#[test]
fn going_back_counts_only_the_work_in_the_backup() {
    let mut p = place();
    let opened = |s: &Store| s.work_stats(0, s.now(), Some("TST")).unwrap().opened.issues;
    issue(&p.store, "first");
    p.clock.advance(1000);
    let old = p.store.back_up().unwrap();
    issue(&p.store, "later");
    p.clock.advance(61_000);
    assert_eq!(opened(&p.store), ["TST-1", "TST-2"]);
    goes_back(&mut p, &old);
    assert_eq!(opened(&p.store), ["TST-1"]);
}

#[test]
fn going_back_starts_no_new_answer_during_the_pause() {
    let p = place();
    let id = chat(&p.store);
    let said = p.store.chat_say(&owner_ctx(), id, "Question", &[]).unwrap();
    let old = p.store.back_up().unwrap();
    let ready = p.store.get_ready_to_go_back(&old.dir).unwrap();
    is_told_to_wait(p.store.chat_take(said), "beginning an answer");
    ready.give_up();
    assert!(p.store.chat_take(said).unwrap().is_some());
}

#[test]
fn after_the_clock_goes_back_github_can_move_new_and_hand_moved_issues() {
    let mut p = place();
    let (mut repo, mut pull) = linked(&p);
    let old = p.store.back_up().unwrap();
    p.clock.advance(86_400_000);
    goes_back(&mut p, &old);
    p.clock.advance(-86_390_000);
    p.store
        .set_status(&owner_ctx(), &pull.branch, "progress")
        .unwrap();
    let new = issue(&p.store, "second");
    p.clock.advance(2000);
    pull.created_at = p.clock.now();
    pull.updated_at = p.clock.now();
    repo.answered_at = p.clock.now();
    let mut merged = pull.clone();
    merged.number = 2;
    merged.branch = new;
    merged.state = nonlinear_core::PullState::Merged;
    merged.merged_at = Some(p.clock.now());
    assert_eq!(p.store.saw_pulls(&repo, &[pull, merged]).unwrap().len(), 2);
}

#[test]
fn github_uses_the_corrected_clock_also_for_a_restored_issue() {
    let mut p = place();
    let (mut repo, mut pull) = linked(&p);
    let old = p.store.back_up().unwrap();
    p.clock.advance(86_400_000);
    goes_back(&mut p, &old);
    p.clock.advance(-86_390_000);
    p.store.tick().unwrap();
    repo.answered_at = p.clock.now();
    assert!(
        p.store
            .saw_pulls(&repo, &[pull.clone()])
            .unwrap()
            .is_empty()
    );
    p.clock.advance(2000);
    pull.number = 2;
    pull.created_at = p.clock.now();
    pull.updated_at = p.clock.now();
    repo.answered_at = p.clock.now();
    assert_eq!(p.store.saw_pulls(&repo, &[pull]).unwrap().len(), 1);
}

#[test]
fn github_waits_for_the_exchange_even_the_second_time() {
    let mut p = place();
    let (mut repo, mut pull) = linked(&p);
    let old = p.store.back_up().unwrap();
    p.clock.advance(61_000);
    goes_back(&mut p, &old);
    p.clock.advance(61_000);
    // The backup has the first mark. The live store has a fresh measurement.
    repo.answered_at = p.clock.now();
    dated_look(&p, &repo);
    let next = p.store.back_up().unwrap();
    let ready = p.store.get_ready_to_go_back(&next.dir).unwrap();
    p.clock.advance(2000);
    pull.created_at = p.clock.now();
    pull.updated_at = p.clock.now();
    p.close();
    go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    p.clock.advance(86_400_000);
    repo.answered_at = p.clock.now();
    assert!(
        p.store
            .saw_pulls(&repo, &[pull.clone()])
            .unwrap()
            .is_empty()
    );
    pull.number = 2;
    pull.created_at = p.clock.now();
    pull.updated_at = p.clock.now();
    assert_eq!(p.store.saw_pulls(&repo, &[pull]).unwrap().len(), 1);
}

fn damage(p: &Place, table: &str) -> (usize, usize) {
    // One page of the database is blanked: the first one of the table.
    let file = p.data.join("nonlinear.db");
    let (page, size): (usize, usize) = {
        let conn = rusqlite::Connection::open(&file).unwrap();
        let page = "SELECT rootpage FROM sqlite_schema WHERE name = ?1";
        let page: i64 = conn.query_row(page, [table], |row| row.get(0)).unwrap();
        let size: i64 = conn
            .query_row("PRAGMA page_size", [], |row| row.get(0))
            .unwrap();
        (
            usize::try_from(page).unwrap(),
            usize::try_from(size).unwrap(),
        )
    };
    let mut content = fs::read(&file).unwrap();
    content[(page - 1) * size..page * size].fill(0);
    fs::write(&file, &content).unwrap();
    (page, size)
}

#[test]
fn a_damaged_database_with_a_chat_in_memory_can_go_back() {
    let mut p = place();
    let old = p.store.back_up().unwrap();
    let id = chat(&p.store);
    let said = p.store.chat_say(&owner_ctx(), id, "Question", &[]).unwrap();
    let answer = p.store.chat_take(said).unwrap().unwrap();
    p.close();
    let (page, size) = damage(&p, "chat_said");
    p.again();
    // Begin the half second in which words wait in memory.
    p.store.chat_add(&[]).unwrap();
    p.store.chat_add(&[(answer, "Waiting".into())]).unwrap();
    assert!(p.store.chat_save().unwrap_err().is_damage());
    spare(&p.data.join("backups"));
    let tried = std::cell::Cell::new(false);
    p.store.let_go_with(&nonlinear_core::Meddle {
        before: &|_, step| {
            if step == nonlinear_core::LetGoStep::Known {
                tried.set(true);
                assert!(p.store.get_ready_to_go_back(&old.dir).is_err());
            }
        },
        ..nonlinear_core::Meddle::NOT
    });
    assert!(tried.get());
    let ready = p.store.get_ready_to_go_back(&old.dir).unwrap();
    assert!(ready.backed_up.is_none());
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    let kept = fs::read(went.kept_as.join("nonlinear.db")).unwrap();
    assert!(kept[(page - 1) * size..page * size].iter().all(|b| *b == 0));
    p.again();
    p.store.after_going_back().unwrap();
    let words = the_notice(&p.store);
    assert!(
        words.contains("couldn't save the last words of 1 chat answer"),
        "{words}"
    );
}

#[test]
fn a_broken_live_reader_cannot_hide_what_the_backup_of_now_is_missing() {
    let mut p = place();
    let old = p.store.back_up().unwrap();
    let id = issue(&p.store, "one");
    let (sha, _) = p.store.save_blob(&owner_ctx(), &b"some words"[..]).unwrap();
    p.store.attach(&owner_ctx(), &id, "mine.txt", &sha).unwrap();
    fs::rename(p.store.blob_path(&sha).unwrap(), p.top.path().join("moved")).unwrap();
    // The backup uses its own connection. Only the reader asked afterwards sees damage.
    let broken = p.top.path().join("broken.db");
    fs::write(&broken, b"broken database").unwrap();
    p.store
        .with_reader(|conn| {
            *conn = rusqlite::Connection::open(&broken)?;
            Ok(())
        })
        .unwrap();
    goes_back(&mut p, &old);
    assert!(the_notice(&p.store).contains("mine.txt"));
}

#[test]
fn setting_only_the_mac_clock_forward_does_not_make_an_old_pull_new() {
    let mut p = place();
    let (mut repo, mut pull) = linked(&p);
    let old = p.store.back_up().unwrap();
    p.clock.advance(60_000);
    goes_back(&mut p, &old);
    // GitHub still has its own time. The server measures the difference at each look.
    repo.answered_at = p.clock.now() + 1000;
    p.clock.advance(86_401_000);
    repo.ahead = Some(86_400_000);
    assert!(
        p.store
            .saw_pulls(&repo, &[pull.clone()])
            .unwrap()
            .is_empty()
    );
    p.clock.advance(2000);
    repo.answered_at += 2000;
    pull.number = 2;
    pull.created_at = repo.answered_at;
    pull.updated_at = repo.answered_at;
    assert_eq!(p.store.saw_pulls(&repo, &[pull]).unwrap().len(), 1);
}

#[test]
fn github_can_finish_an_issue_filed_while_the_clock_was_ahead() {
    let mut p = place();
    let (mut repo, mut pull) = linked(&p);
    p.clock.advance(86_400_000);
    pull.branch = issue(&p.store, "second");
    let old = p.store.back_up().unwrap();
    goes_back(&mut p, &old);
    p.clock.advance(-86_390_000);
    p.store.tick().unwrap();
    // The look from a day ago is too old to tell when the exchange was.
    repo.answered_at = p.clock.now();
    dated_look(&p, &repo);
    p.clock.advance(2000);
    repo.answered_at = p.clock.now();
    pull.state = nonlinear_core::PullState::Merged;
    pull.merged_at = Some(p.clock.now());
    pull.updated_at = p.clock.now();
    assert_eq!(p.store.saw_pulls(&repo, &[pull]).unwrap().len(), 1);
}

const MINUTE: i64 = 60_000;

fn merge_at(pull: &mut nonlinear_core::SeenPull, at: i64) {
    pull.state = nonlinear_core::PullState::Merged;
    pull.updated_at = at;
    pull.merged_at = Some(at);
}

#[test]
fn github_uses_the_live_look_even_when_nothing_changed() {
    let mut actual = Vec::new();
    for (before, after, merged) in [(-10, 0, 5), (60, 60, -5)] {
        let mut p = place();
        let (mut repo, mut pull) = linked(&p);
        let noon = p.clock.now() + 90 * MINUTE;
        repo.ahead = Some(before * MINUTE);
        repo.answered_at = noon - 80 * MINUTE;
        p.clock
            .advance(repo.answered_at + before * MINUTE - p.clock.now());
        // A change puts the old measurement in the backup on older versions.
        let mut other = pull.clone();
        other.number = 3;
        other.branch = "other".into();
        p.store.saw_pulls(&repo, &[other]).unwrap();
        let old = p.store.back_up().unwrap();
        p.clock.advance(noon - p.clock.now());
        repo.ahead = Some(0);
        repo.answered_at = noon;
        dated_look(&p, &repo);
        goes_back(&mut p, &old);
        p.clock.advance((11 + after) * MINUTE);
        repo.answered_at = noon + 11 * MINUTE;
        repo.ahead = Some(after * MINUTE);
        merge_at(&mut pull, noon + merged * MINUTE);
        let got = p.store.saw_pulls(&repo, &[pull]).unwrap();
        actual.push(got.len());
        assert_eq!(p.store.view_issue("TST-1").unwrap().pulls.len(), 1);
    }
    assert_eq!(actual, [1, 0]);
}

#[test]
fn github_never_counts_a_merge_again_when_another_pull_closes() {
    let mut p = place();
    let (mut repo, mut pull) = linked(&p);
    let noon = p.clock.now();
    let old = p.store.back_up().unwrap();
    p.clock.advance(70 * MINUTE);
    repo.ahead = Some(60 * MINUTE - 1000);
    repo.answered_at = noon + 10 * MINUTE;
    dated_look(&p, &repo);
    goes_back(&mut p, &old);
    merge_at(&mut pull, noon + 5 * MINUTE);
    assert!(
        p.store
            .saw_pulls(&repo, &[pull.clone()])
            .unwrap()
            .is_empty()
    );
    p.clock.advance(-55 * MINUTE);
    p.store.tick().unwrap();
    repo.ahead = Some(-1000);
    pull.number = 2;
    pull.merged_at = None;
    for state in [
        nonlinear_core::PullState::Open,
        nonlinear_core::PullState::Closed,
    ] {
        p.clock.advance(MINUTE);
        repo.answered_at = p.clock.now();
        pull.state = state;
        pull.updated_at = repo.answered_at;
        if state == nonlinear_core::PullState::Open {
            pull.created_at = pull.updated_at;
        } else {
            pull.closed_at = Some(pull.updated_at);
        }
        assert_eq!(p.store.saw_pulls(&repo, &[pull.clone()]).unwrap().len(), 1);
    }
    assert_eq!(p.store.view_issue("TST-1").unwrap().status_kind, "todo");
}

#[test]
fn github_ignores_a_temporary_dip_in_the_clock() {
    let mut p = place();
    let (mut repo, mut pull) = linked(&p);
    let noon = p.clock.now();
    let old = p.store.back_up().unwrap();
    p.clock.advance(5 * MINUTE);
    goes_back(&mut p, &old);
    p.clock.advance(-9 * MINUTE);
    p.store.tick().unwrap();
    p.clock.advance(11 * MINUTE);
    repo.answered_at = p.clock.now();
    merge_at(&mut pull, noon + MINUTE);
    assert!(p.store.saw_pulls(&repo, &[pull]).unwrap().is_empty());
    assert_eq!(p.store.view_issue("TST-1").unwrap().pulls.len(), 1);
}

#[test]
fn github_uses_the_exchange_or_the_first_dated_answer() {
    // Minutes ahead at the last look, minutes awake, when the clock is corrected,
    // and whether a merge between the exchange and the first look should count.
    let cases = [
        (0, 59, "never", true),
        (60, 5, "never", true),
        (-10, 5, "never", true),
        (60, 5, "before", true),
        (60, 5, "during", true),
        (-10, 5, "during", true),
        (0, 59, "sleep", true),
        (60, 5, "after", true),
        (-10, 5, "after", true),
        (0, 61, "never", false),
        (0, 61, "late look", true),
    ];
    for (ahead, age, set, should_move) in cases {
        let mut p = place();
        let (mut repo, mut pull) = linked(&p);
        let old = p.store.back_up().unwrap();
        let noon = p.clock.now() + 90 * MINUTE;
        repo.ahead = Some(ahead * MINUTE);
        repo.answered_at = noon;
        p.clock.advance(noon + ahead * MINUTE - p.clock.now());
        dated_look(&p, &repo);
        p.clock.advance(age * MINUTE);
        let sleep = if set == "sleep" { 120 * MINUTE } else { 0 };
        p.clock.sleep(sleep);
        let correct = |when| {
            if set == when {
                p.clock.set(p.clock.now() - ahead * MINUTE);
            }
        };
        correct("before");
        let ready = p.store.get_ready_to_go_back(&old.dir).unwrap();
        correct("during");
        if set == "late look" {
            repo.answered_at = p.clock.now();
            dated_look(&p, &repo);
        }
        p.close();
        go_back(ready, Home::open(&p.data).unwrap()).unwrap();
        if set == "after" {
            p.clock.set(p.clock.now() - ahead * MINUTE);
        }
        p.again();
        p.store.after_going_back().unwrap();
        p.clock.advance(3 * MINUTE);
        repo.answered_at = noon + (age + 3) * MINUTE + sleep;
        repo.ahead = Some(p.clock.now() - repo.answered_at);
        merge_at(&mut pull, repo.answered_at - MINUTE);
        let moved = p.store.saw_pulls(&repo, &[pull.clone()]).unwrap();
        assert_eq!(moved.len(), usize::from(should_move), "{ahead} {age} {set}");
        assert_eq!(p.store.view_issue("TST-1").unwrap().pulls.len(), 1);
        if !should_move {
            p.clock.advance(MINUTE);
            repo.answered_at += MINUTE;
            pull.number = 2;
            merge_at(&mut pull, repo.answered_at);
            assert_eq!(p.store.saw_pulls(&repo, &[pull]).unwrap().len(), 1);
        }
    }
}

#[test]
fn an_undated_github_look_cannot_set_the_mark_and_an_empty_one_can() {
    let mut p = place();
    let (mut repo, mut pull) = linked(&p);
    let old = p.store.back_up().unwrap();
    p.close();
    p.again();
    goes_back(&mut p, &old);
    repo.ahead = None;
    p.clock.advance(MINUTE);
    repo.answered_at = p.clock.now();
    p.store.saw_pulls(&repo, &[]).unwrap();
    p.clock.advance(MINUTE);
    repo.answered_at = p.clock.now();
    repo.ahead = Some(0);
    p.store.saw_pulls(&repo, &[]).unwrap();
    p.close();
    p.again();
    p.clock.advance(MINUTE);
    merge_at(&mut pull, repo.answered_at);
    repo.answered_at += MINUTE;
    assert!(
        p.store
            .saw_pulls(&repo, &[pull.clone()])
            .unwrap()
            .is_empty()
    );
    pull.number = 2;
    merge_at(&mut pull, repo.answered_at);
    assert_eq!(p.store.saw_pulls(&repo, &[pull]).unwrap().len(), 1);
}

fn spare(top: &Path) -> PathBuf {
    use sha2::{Digest, Sha256};
    let name: String = Sha256::digest(b"spare")
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let part = top.join("files").join(&name[..2]);
    fs::create_dir_all(&part).unwrap();
    let path = part.join(name);
    fs::write(&path, b"spare").unwrap();
    path
}

#[test]
fn neither_folder_is_cleared_while_going_back() {
    let p = place();
    with_second(&p);
    let chosen = p.store.back_up().unwrap();
    let second = p.store.second_folder().unwrap().unwrap().own;
    let here = spare(&p.data.join("backups"));
    let there = spare(&second);
    let ready = p
        .store
        .get_ready_to_go_back_with(&chosen.dir, |_| {
            assert!(p.store.let_go_now().is_empty());
        })
        .unwrap();
    assert!(here.exists() && there.exists());
    ready.give_up();
    p.store.let_go_now();
    assert!(!here.exists() && !there.exists());
}

#[test]
fn the_next_ordinary_backup_cleans_both_folders_after_the_exchange() {
    let mut p = place();
    with_second(&p);
    let chosen = p.store.back_up().unwrap();
    let second = p.store.second_folder().unwrap().unwrap().own;
    let here = spare(&p.data.join("backups"));
    let there = spare(&second);
    let (now, folder) = deferred(&mut p, &chosen);
    p.store.copy_after_going_back(now, &folder).unwrap();
    assert!(here.exists() && there.exists());
    assert!(p.store.take_let_go().is_empty());
    p.clock.advance(3_600_000);
    p.store.back_up().unwrap();
    assert!(!here.exists() && !there.exists());
    assert_eq!(
        p.store
            .take_let_go()
            .iter()
            .map(|look| look.set_aside)
            .sum::<usize>(),
        2
    );
}

#[test]
fn one_bad_backup_does_not_cost_the_others_or_the_second_copy() {
    let mut p = place();
    with_second(&p);
    let chosen = worked(&p.store, p.top.path());
    let mut bad = Vec::new();
    for bytes in [&b"broken"[..], b""] {
        p.clock.advance(61_000);
        let db = p.store.back_up().unwrap().dir.join("nonlinear.db");
        fs::write(&db, bytes).unwrap();
        bad.push((db, bytes.to_vec()));
    }
    // The version is readable, but the list of files isn't.
    p.clock.advance(61_000);
    let db = p.store.back_up().unwrap().dir.join("nonlinear.db");
    rusqlite::Connection::open(&db)
        .unwrap()
        .execute_batch("DROP TABLE chat_files")
        .unwrap();
    bad.push((db.clone(), fs::read(db).unwrap()));
    spare(&p.data.join("backups/set-aside"));
    let (now, folder) = deferred(&mut p, &chosen);
    assert_eq!(p.store.snapshots().unwrap().len(), 5);
    for (db, bytes) in bad {
        assert_eq!(fs::read(db).unwrap(), bytes);
    }
    let text = the_notice(&p.store);
    assert!(text.contains("files set aside for 3 backups"), "{text}");
    assert!(text.contains("folder from before still has them"), "{text}");
    p.store.copy_after_going_back(now.clone(), &folder).unwrap();
    assert!(
        folder
            .join(now.dir.file_name().unwrap())
            .join("nonlinear.db")
            .is_file()
    );
    goes_back(&mut p, &now);
    assert_eq!(titles(&p.store), "one, two");
}

#[test]
fn a_newer_backup_comes_along_without_guessing_what_it_needs() {
    let mut p = place();
    let chosen = p.store.back_up().unwrap();
    p.clock.advance(61_000);
    let db = p.store.back_up().unwrap().dir.join("nonlinear.db");
    rusqlite::Connection::open(&db)
        .unwrap()
        .pragma_update(None, "user_version", 999)
        .unwrap();
    let before = fs::read(&db).unwrap();
    spare(&p.data.join("backups/set-aside"));
    goes_back(&mut p, &chosen);
    assert!(fs::read(db).unwrap() == before);
    let text = the_notice(&p.store);
    assert!(text.contains("files set aside for 1 backup."), "{text}");
}

#[test]
fn an_unusable_set_aside_does_not_cost_the_backups() {
    for name in ["set-aside/files/aa", "set-aside/files", "set-aside"] {
        for link in [true, false] {
            let mut p = place();
            let chosen = worked(&p.store, p.top.path());
            let at = p.data.join("backups").join(name);
            fs::create_dir_all(at.parent().unwrap()).unwrap();
            let outside = TempDir::new().unwrap();
            if link {
                std::os::unix::fs::symlink(outside.path(), &at).unwrap();
            } else {
                fs::write(&at, b"left here").unwrap();
            }
            let ready = p.store.get_ready_to_go_back(&chosen.dir).unwrap();
            assert!(ready.has_the_backups, "{name}, link {link}");
            assert!(ready.missing.is_empty());
            let now = ready.backed_up.clone().unwrap();
            p.close();
            go_back(ready, Home::open(&p.data).unwrap()).unwrap();
            p.again();
            p.store.after_going_back().unwrap();
            let text = the_notice(&p.store);
            assert!(text.contains("files set aside for 2 backups"), "{text}");
            assert_eq!(p.store.snapshots().unwrap().len(), 2);
            goes_back(&mut p, &now);
            assert_eq!(titles(&p.store), "one, two");
        }
    }
}

#[test]
fn a_file_still_set_aside_comes_with_the_backups_that_need_it() {
    bring_set_aside(false);
}

#[test]
fn an_unreadable_part_stops_cleanup_but_other_files_still_come_along() {
    bring_set_aside(true);
}

fn bring_set_aside(unreadable: bool) {
    use nonlinear_core::testing::{chat_with_file, shown};
    use std::os::unix::fs::PermissionsExt;
    let mut p = place();
    let (chat, sha) = chat_with_file(&p.store, b"the only good copy");
    let (_, other) = chat_with_file(&p.store, b"still in files");
    let chosen = p.store.back_up().unwrap();
    let chat = chat.to_string();
    p.store.trash(&owner_ctx(), TrashKind::Chat, &chat).unwrap();
    let gone = [nonlinear_core::TrashId {
        kind: TrashKind::Chat,
        id: chat,
    }];
    p.store
        .empty_trash(&owner_ctx(), &shown(&p.store, &gone))
        .unwrap();
    let top = p.data.join("backups");
    let file = Path::new("files").join(&sha[..2]).join(&sha);
    let aside = top.join("set-aside").join(&file);
    fs::create_dir_all(aside.parent().unwrap()).unwrap();
    fs::rename(top.join(&file), &aside).unwrap();
    spare(&top.join("set-aside"));
    fs::write(top.join("set-aside/files/.DS_Store"), b"other").unwrap();
    fs::write(top.join("set-aside/files/zz"), b"other").unwrap();
    let blocked = top.join("set-aside/files/aa");
    if unreadable {
        assert_ne!(&sha[..2], "aa");
        fs::create_dir_all(&blocked).unwrap();
        fs::set_permissions(&blocked, fs::Permissions::from_mode(0o000)).unwrap();
        assert_eq!(
            p.store.let_go_now()[0].nothing_because,
            Some(nonlinear_core::Doubt::CantLook)
        );
    }
    // Another file in its place keeps the good one from coming back.
    fs::write(top.join(&file), b"changed").unwrap();
    let opened = p.store.open_backup(&chosen.dir).unwrap();
    assert!(opened.missing.is_empty());
    assert!(
        nonlinear_core::close_backup(&opened.folder)
            .unwrap()
            .is_none()
    );
    let ready = p.store.get_ready_to_go_back(&chosen.dir).unwrap();
    assert!(ready.has_the_backups && ready.missing.is_empty());
    ready.give_up();
    assert!(p.store.left_by_going_back().is_empty());
    goes_back(&mut p, &chosen);
    assert_eq!(fs::read(p.data.join(&file)).unwrap(), b"the only good copy");
    assert_eq!(fs::read(top.join(&file)).unwrap(), b"the only good copy");
    assert_eq!(
        fs::read(p.store.blob_path(&other).unwrap()).unwrap(),
        b"still in files"
    );
    assert!(!top.join("set-aside").exists());
    assert_eq!(the_notice(&p.store).contains("files set aside"), unreadable);
    assert_eq!(p.store.let_go_now()[0].set_aside, 0);
    let opened = p.store.open_backup(&chosen.dir).unwrap();
    assert!(opened.missing.is_empty());
    assert!(
        nonlinear_core::close_backup(&opened.folder)
            .unwrap()
            .is_none()
    );
}

#[test]
fn cleanup_stays_out_of_the_old_folder_and_the_opened_backup() {
    let mut p = place();
    let chosen = worked(&p.store, p.top.path());
    let opened = p.store.open_backup(&chosen.dir).unwrap();
    let before = all_in(&opened.folder);
    let unused = spare(&p.data.join("backups"));
    let ready = p.store.get_ready_to_go_back(&chosen.dir).unwrap();
    p.close();
    let went = go_back(ready, Home::open(&p.data).unwrap()).unwrap();
    p.again();
    p.store.after_going_back().unwrap();
    let old = all_in(&went.kept_as);
    assert!(unused.exists());
    assert_eq!(p.store.let_go_now()[0].set_aside, 1);
    p.clock.advance(2 * 86_400_000);
    assert_eq!(p.store.let_go_now()[0].gone, 1);
    assert!(!unused.exists());
    assert!(all_in(&went.kept_as) == old);
    assert!(all_in(&opened.folder) == before);
    assert!(
        nonlinear_core::close_backup(&opened.folder)
            .unwrap()
            .is_none()
    );
}

#[test]
fn a_cleanup_under_way_in_either_folder_holds_off_going_back() {
    use nonlinear_core::{BackupFolder, LetGoStep, Meddle};
    let p = place();
    with_second(&p);
    let chosen = p.store.back_up().unwrap();
    let second = p.store.second_folder().unwrap().unwrap().own;
    spare(&p.data.join("backups"));
    spare(&second);
    let tried = std::cell::Cell::new(0);
    p.store.let_go_with(&Meddle {
        before: &|folder, step| {
            if step == LetGoStep::Known {
                let why = p
                    .store
                    .get_ready_to_go_back(&chosen.dir)
                    .unwrap_err()
                    .to_string();
                assert!(why.contains("Wait"), "{why}");
                if folder == BackupFolder::Second {
                    assert!(why.contains("disconnect"), "{why}");
                }
                tried.set(tried.get() + 1);
            }
        },
        ..Meddle::NOT
    });
    assert_eq!(tried.get(), 2);
    assert_eq!(p.store.snapshots().unwrap().len(), 1);
    p.store.get_ready_to_go_back(&chosen.dir).unwrap().give_up();
}

#[test]
fn a_read_of_the_second_disk_can_hold_up_the_store_too() {
    use nonlinear_core::{BackupFolder, LetGoStep, Meddle};
    let mut p = place();
    with_second(&p);
    let chosen = p.store.back_up().unwrap();
    let second = p.store.second_folder().unwrap().unwrap().own;
    spare(&second);
    p.close();
    p.again();
    let tried = std::cell::Cell::new(false);
    p.store.let_go_with(&Meddle {
        before: &|folder, step| {
            if folder == BackupFolder::Second && step == LetGoStep::CopyRead && !tried.replace(true)
            {
                let why = p
                    .store
                    .get_ready_to_go_back(&chosen.dir)
                    .unwrap_err()
                    .to_string();
                assert!(why.contains("disconnect"), "{why}");
            }
        },
        ..Meddle::NOT
    });
    assert!(tried.get());
    assert_eq!(p.store.snapshots().unwrap().len(), 1);
}

/// The numbers that were given out stand in the database that is damaged. If they can't be read,
/// the owner hears that one can come a second time, and nothing says that it can't.
#[test]
fn if_the_numbers_cant_be_read_the_owner_hears_that_an_id_can_come_again() {
    const AGAIN: &str = "can mean another issue now";
    const ABOVE: &str = "above those that were given out";
    for (what, is_told) in [
        ("comments", false),
        ("teams", true),
        ("sqlite_sequence", true),
    ] {
        let mut p = place();
        let snapshot = worked(&p.store, p.top.path());
        p.close();
        damage(&p, what);
        p.again();
        goes_back(&mut p, &snapshot);
        let told = the_notice(&p.store);
        assert_eq!(told.contains(AGAIN), is_told, "{what}: {told}");
        let line: String = one(
            &p.store,
            "SELECT after FROM events WHERE kind = 'note' AND after LIKE '%this backup%'",
        );
        assert_eq!(line.contains(ABOVE), !is_told, "{what}: {line}");
        assert_eq!(
            issue(&p.store, "Next") == "TST-2",
            what == "teams",
            "{what}"
        );
    }
}

/// If the folder above the data folder can't be listed, `after_going_back` must not close the
/// notice about leftover copies, and `take_away_what_going_back_left` must not falsely close it.
#[test]
fn an_unreadable_parent_folder_does_not_close_the_leftover_notice() {
    use std::os::unix::fs::PermissionsExt;
    struct RestoreMode(PathBuf);
    impl Drop for RestoreMode {
        fn drop(&mut self) {
            let _ = fs::set_permissions(&self.0, fs::Permissions::from_mode(0o700));
        }
    }

    let p = place();
    let snapshot = worked(&p.store, p.top.path());
    drop(p.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    p.store.after_going_back().unwrap();
    let has_notice = || {
        notices(&p.store)
            .iter()
            .any(|text| text.starts_with(NOT_GONE_BACK))
    };
    assert!(has_notice(), "leftover notice must be open first");

    let above = p.data.parent().unwrap().to_owned();
    let guard = RestoreMode(above.clone());
    // Searchable (so `data/` still opens and writes), but unreadable to `read_dir`.
    fs::set_permissions(&above, fs::Permissions::from_mode(0o111)).unwrap();

    p.store.after_going_back().unwrap();
    assert!(
        has_notice(),
        "unreadable parent folder closed NOT_GONE_BACK in after_going_back"
    );

    let err = p.store.take_away_what_going_back_left();
    assert!(
        err.is_err(),
        "take_away_what_going_back_left must fail when parent folder can't be listed"
    );
    assert!(
        has_notice(),
        "unreadable parent folder closed NOT_GONE_BACK in take_away_what_going_back_left"
    );
    drop(guard);
}

/// The backup has the agent's claim. The agent let it go and took it again since: that is one
/// loss, and it hears of it once.
#[test]
fn a_claim_taken_again_since_the_backup_is_lost_only_once() {
    for new_shift in [false, true] {
        let mut p = place();
        let id = issue(&p.store, "one");
        let a = agent(&p.store, p.top.path(), "agent-a");
        p.store.claim(&again(&a), &id, false, &[]).unwrap();
        let snapshot = p.store.back_up().unwrap();
        p.store.unclaim(&again(&a), &id, None).unwrap();
        let mut now = again(&a);
        if new_shift {
            p.store.sign_off(&again(&a)).unwrap();
            let on = SignOn {
                program: "test".into(),
                folder: p.top.path().join("work-1"),
                worktree: None,
                external_id: None,
                hooked: true,
                wrapped: false,
                take_over: false,
            };
            now.session = None;
            now.session = Some(p.store.sign_on(&again(&now), on).unwrap());
        }
        p.store.claim(&again(&now), &id, false, &[]).unwrap();
        goes_back(&mut p, &snapshot);
        let a = by_name(&p.store, "agent-a");
        let said = notice_at(&p, &a).unwrap();
        assert_eq!(said.news.len(), 1, "{new_shift}: {}", said.line);
        let count = |sql| one::<i64>(&p.store, sql);
        assert_eq!(
            [
                count("SELECT count(*) FROM claims WHERE end_reason = 'went back'"),
                count("SELECT count(*) FROM handoffs"),
            ],
            [1, 1],
            "{new_shift}"
        );
    }
}

/// A shift asks a question again right after Nonlinear began to go back. A repeated request
/// stands for that: it gives the number of the question, as asking a moment earlier would.
#[test]
fn a_question_asked_again_as_going_back_begins_is_answered_to_that_shift_too() {
    for goes in [false, true] {
        let mut p = place();
        let id = issue(&p.store, "one");
        let first = again(&agent(&p.store, p.top.path(), "agent-a"));
        let question = nonlinear_core::NewAsk {
            issue: id.clone(),
            question: "Use JSON or TOML?".into(),
            choices: Vec::new(),
            pick: None,
            reason: None,
            meanwhile: None,
        };
        let ask = p.store.ask(&first, question.clone()).unwrap();
        let elsewhere = p.top.path().join("elsewhere");
        fs::create_dir_all(&elsewhere).unwrap();
        let there = nonlinear_core::Spot::look_up(&nonlinear_wire::Place {
            program: "test".into(),
            folder: elsewhere.clone(),
            worktree: None,
            session: None,
            program_run: None,
            settings: None,
        })
        .unwrap();
        let on = SignOn {
            program: "test".into(),
            folder: elsewhere,
            worktree: None,
            external_id: None,
            hooked: true,
            wrapped: false,
            take_over: true,
        };
        let mut second = again(&first);
        second.session = None;
        second.session = Some(p.store.sign_on(&again(&second), on).unwrap());
        second.request_id = first.request_id;
        let snapshot = p.store.back_up().unwrap();
        let ready = p.store.get_ready_to_go_back(&snapshot.dir).unwrap();
        assert_eq!(p.store.ask(&second, question).unwrap(), ask);
        if goes {
            // What was noted meanwhile is in nobody's way.
            p.close();
            go_back(ready, Home::open(&p.data).unwrap()).unwrap();
            p.again();
            assert_eq!(p.store.open_asks().unwrap().len(), 1);
            continue;
        }
        ready.give_up();
        p.store.answer(&owner_ctx(), ask, "JSON").unwrap();
        let Actor::Crew(crew) = second.actor else {
            panic!("not on the crew")
        };
        let said = p.store.notice_after(crew, Some(&there), None).unwrap();
        let said = said.expect("the shift that asked again hears the answer");
        assert!(said.line.contains(&format!("Answered: {id}")), "{said:?}");
    }
}
