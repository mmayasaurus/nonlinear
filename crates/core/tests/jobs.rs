//! What the server's regular jobs ask of the core: old replies, notices about
//! trouble, and whether the data folder is still where it was.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};
use std::path::Path;
use std::sync::{Arc, mpsc};
use std::thread;
use std::time::Duration;

use nonlinear_core::testing::{Bench, TestClock, owner_ctx, stands_alone};
use nonlinear_core::{Actor, AskView, Ctx, Home, Moved, Ms, Store, Trouble, restore_into};
use rusqlite::{Connection, TransactionBehavior};
use tempfile::TempDir;

const MINUTE: Ms = 60_000;
const DAY: Ms = 24 * 60 * MINUTE;

fn count(b: &Bench, sql: &str) -> i64 {
    b.store
        .read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?))
        .unwrap()
}

fn open(b: &Bench) -> Vec<AskView> {
    b.store.open_asks().unwrap()
}

// ---- Old replies ----

#[test]
fn replies_go_after_seven_days_and_nothing_else_does() {
    let b = Bench::new();
    let id = b.issue("one");
    let old = owner_ctx();
    let comment = b.store.comment(&old, &id, "First.").unwrap();
    b.clock.advance(7 * DAY);
    let fresh = owner_ctx();
    b.store.comment(&fresh, &id, "Second.").unwrap();

    // Exactly seven days is not older.
    b.store.forget_old_replies().unwrap();
    assert!(b.store.has_answered(&old).unwrap());
    assert_eq!(b.store.comment(&old, &id, "First.").unwrap(), comment);

    b.clock.advance(1);
    b.store.forget_old_replies().unwrap();
    let when = nonlinear_core::from_when(b.store.now() - 7 * DAY - 1, b.store.now());
    let again = b.store.comment(&old, &id, "First.").unwrap_err();
    assert!(again.to_string().contains(&when), "{again}");
    assert!(b.store.has_answered(&old).unwrap());
    assert_eq!(
        count(&b, "SELECT count(*) FROM requests WHERE reply IS NOT NULL"),
        1
    );
    assert!(b.store.has_answered(&fresh).unwrap());
    assert_eq!(b.store.view_issue(&id).unwrap().comments.len(), 2);
    let said = "SELECT count(*) FROM events WHERE kind = 'requests.forget'";
    assert_eq!(count(&b, said), 1);

    // With nothing to forget, nothing is written.
    let events = count(&b, "SELECT count(*) FROM events");
    b.store.forget_old_replies().unwrap();
    assert_eq!(count(&b, "SELECT count(*) FROM events"), events);
}

#[test]
fn only_whoever_asked_has_an_answer() {
    let b = Bench::new();
    let id = b.issue("one");
    let agent = b.agent("agent-a", "one");
    let asked = agent.ctx();
    assert!(!b.store.has_answered(&asked).unwrap());
    b.store.comment(&asked, &id, "Hello.").unwrap();
    assert!(b.store.has_answered(&asked).unwrap());
    let theirs = Ctx {
        actor: Actor::Owner,
        ..asked.clone()
    };
    assert!(!b.store.has_answered(&theirs).unwrap());
    let unnamed = Ctx {
        request_id: None,
        ..asked
    };
    assert!(!b.store.has_answered(&unnamed).unwrap());
}

// ---- Trouble ----

const ALL: [Trouble; 9] = [
    Trouble::LateBackup,
    Trouble::Backup,
    Trouble::Housekeeping,
    Trouble::OldReplies,
    Trouble::AgentKeys,
    Trouble::Watching,
    Trouble::Emptying,
    Trouble::GitHubSignIn,
    Trouble::GitHubProgram,
];

#[test]
fn trouble_is_told_once_and_closes_itself() {
    for trouble in ALL {
        let b = Bench::new();
        // Nothing is written while all is well, and nothing more once it is told.
        let written = || {
            let rows = b.store.with_writer(|c| Ok(c.total_changes()));
            rows.unwrap()
        };
        let before = written();
        b.store.tell_trouble(trouble, false).unwrap();
        assert_eq!(written(), before, "{trouble:?}");

        b.store.tell_trouble(trouble, true).unwrap();
        let before = written();
        for _ in 0..2 {
            b.clock.advance(MINUTE);
            b.store.tell_trouble(trouble, true).unwrap();
        }
        assert_eq!(written(), before, "{trouble:?}");
        let told = open(&b);
        assert_eq!(told.len(), 1, "{trouble:?}");
        assert_eq!((&told[0].issue, &told[0].crew), (&None, &None));
        // Other trouble is no answer to this one.
        for other in ALL.into_iter().filter(|other| *other != trouble) {
            b.store.tell_trouble(other, false).unwrap();
        }
        assert_eq!(open(&b).len(), 1, "{trouble:?}");

        b.store.tell_trouble(trouble, false).unwrap();
        assert_eq!(open(&b), []);
        let answer: String = b
            .store
            .read(|c| Ok(c.query_row("SELECT answer FROM asks", [], |r| r.get(0))?))
            .unwrap();
        assert_eq!(answer, "This works again.");
        // It wasn't the owner who closed it, so new trouble is told again.
        b.store.tell_trouble(trouble, true).unwrap();
        assert_eq!(open(&b).len(), 1, "{trouble:?}");
    }
}

#[test]
fn trouble_that_the_owner_closed_stays_away_for_a_day() {
    let b = Bench::new();
    b.store.tell_trouble(Trouble::Housekeeping, true).unwrap();
    let ask = open(&b)[0].id;
    b.store.answer(&owner_ctx(), ask, "I know.").unwrap();
    b.clock.advance(DAY - MINUTE);
    b.store.tell_trouble(Trouble::Housekeeping, true).unwrap();
    assert_eq!(open(&b), []);
    b.clock.advance(2 * MINUTE);
    b.store.tell_trouble(Trouble::Housekeeping, true).unwrap();
    assert_eq!(open(&b).len(), 1);
}

/// Closed by the owner means heard, but only of that trouble, as with a backup.
#[test]
fn trouble_that_ended_is_told_again_at_once_when_it_comes_back() {
    for trouble in ALL {
        let b = Bench::new();
        b.store.tell_trouble(trouble, true).unwrap();
        let ask = open(&b)[0].id;
        b.store.answer(&owner_ctx(), ask, "I know.").unwrap();
        // That something else is well says nothing about this.
        for other in ALL.into_iter().filter(|other| *other != trouble) {
            b.store.tell_trouble(other, false).unwrap();
        }
        b.store.tell_trouble(trouble, true).unwrap();
        assert_eq!(open(&b), [], "{trouble:?}");

        let events = || count(&b, "SELECT count(*) FROM events");
        let before = events();
        b.store.tell_trouble(trouble, false).unwrap();
        assert_eq!(events(), before + 1, "that it is over is noted once");
        b.store.tell_trouble(trouble, false).unwrap();
        assert_eq!(events(), before + 1, "{trouble:?}");
        b.clock.advance(MINUTE);
        b.store.tell_trouble(trouble, true).unwrap();
        assert_eq!(open(&b).len(), 1, "{trouble:?}");
        let words = "SELECT count(*) FROM asks WHERE answer = 'I know.'";
        assert_eq!(count(&b, words), 1, "the owner's own words stay");
    }
}

#[test]
fn a_late_backup_has_the_agreed_words() {
    let b = Bench::new();
    b.store.tell_trouble(Trouble::LateBackup, true).unwrap();
    let said = &open(&b)[0].question;
    assert!(
        said.starts_with("There hasn't been a backup for 3 hours. "),
        "{said}"
    );
}

/// Also after the very first backup has crashed.
#[test]
fn earlier_backups_are_spoken_of_only_when_there_are_some() {
    const THERE: &str = " Your earlier backups are still there.";
    let b = Bench::new();
    let told = || {
        b.store.tell_trouble(Trouble::Backup, true).unwrap();
        let told = open(&b);
        assert_eq!(told.len(), 1, "{told:?}");
        told[0].question.clone()
    };
    let first = told();
    assert!(!first.contains("earlier"), "{first}");
    assert_eq!(told(), first);

    // What was told is about none, and it ends with the trouble all the same.
    let made = b.store.back_up().unwrap();
    b.store.tell_trouble(Trouble::Backup, false).unwrap();
    assert!(!open(&b).iter().any(|ask| ask.question == first));
    let heard = |ask: &AskView| ask.question.starts_with("There's no second backup folder");
    for ask in open(&b).iter().filter(|ask| heard(ask)) {
        b.store.answer(&owner_ctx(), ask.id, "I know.").unwrap();
    }
    b.clock.advance(MINUTE);
    assert_eq!(told(), format!("{first}{THERE}"));

    // The words change with what is there.
    fs::rename(&made.dir, b.dir.path().join("aside")).unwrap();
    assert_eq!(told(), first);
}

// ---- The data folder ----

#[test]
fn a_data_folder_that_was_moved_or_replaced_is_noticed() {
    let top = TempDir::new().unwrap();
    let (dir, moved) = (top.path().join("data"), top.path().join("moved"));
    let store = Store::open(Home::open(&dir).unwrap(), Arc::new(TestClock::new())).unwrap();
    assert!(store.is_in_place());

    fs::rename(&dir, &moved).unwrap();
    assert_eq!(store.moved(), Some(Moved::Folder));
    // Another one in its place isn't the one that was opened.
    let other = Store::open(Home::open(&dir).unwrap(), Arc::new(TestClock::new())).unwrap();
    assert!(!store.is_in_place());
    assert!(other.is_in_place());

    drop(other);
    fs::rename(&dir, top.path().join("aside")).unwrap();
    fs::rename(&moved, &dir).unwrap();
    assert!(store.is_in_place());
}

/// The lock counts for itself: with another one in its place, a second server
/// could open the folder.
#[test]
fn a_lock_that_was_swapped_is_noticed() {
    let b = Bench::new();
    let (lock, aside) = (
        b.dir.path().join("nonlinear.lock"),
        b.dir.path().join("aside"),
    );
    fs::rename(&lock, &aside).unwrap();
    assert!(!b.store.is_in_place(), "missing");
    fs::write(&lock, "").unwrap();
    assert!(!b.store.is_in_place(), "another one");
    fs::rename(&aside, &lock).unwrap();
    assert!(b.store.is_in_place());
}

/// Work that is saved into a file that isn't the folder's any more is gone at the
/// next start.
#[test]
fn a_database_that_was_swapped_is_noticed() {
    type Swap = fn(&Path, &Path);
    let swaps: [(&str, Swap); 5] = [
        ("missing", |_, _| ()),
        ("a copy of itself", |db, aside| {
            fs::copy(aside, db).unwrap();
        }),
        ("a link to itself", |db, aside| symlink(aside, db).unwrap()),
        ("a folder", |db, _| fs::create_dir(db).unwrap()),
        ("itself with a second name", |db, aside| {
            fs::hard_link(aside, db).unwrap();
        }),
    ];
    // Also one that was only just made, and one that was there.
    for (turn, (what, swap)) in swaps.into_iter().cycle().take(10).enumerate() {
        let top = TempDir::new().unwrap();
        let dir = top.path().join("data");
        let open = || Store::open(Home::open(&dir).unwrap(), Arc::new(TestClock::new())).unwrap();
        if turn >= 5 {
            drop(open());
        }
        let store = open();
        assert!(store.is_in_place(), "{what}");
        let (db, aside) = (dir.join("nonlinear.db"), top.path().join("aside"));
        fs::rename(&db, &aside).unwrap();
        swap(&db, &aside);
        assert_eq!(store.moved(), Some(Moved::Folder), "{what}");

        // It is in place again once the file that was there is back, under this
        // name alone.
        let swapped = top.path().join("swapped");
        if fs::symlink_metadata(&db).is_ok() {
            fs::rename(&db, &swapped).unwrap();
        }
        fs::rename(&aside, &db).unwrap();
        if what == "itself with a second name" {
            assert!(!store.is_in_place(), "it still has one");
            let other = top.path().join("other");
            fs::write(&other, "").unwrap();
            fs::rename(&other, &swapped).unwrap();
        }
        assert!(store.is_in_place(), "{what}");
    }
}

/// The newest work is only in the log at first. If that was taken away, SQLite
/// would go on writing into it, and none of it is there at the next start.
#[test]
fn a_log_that_was_swapped_is_noticed() {
    type Swap = fn(&Path, &Path);
    let swaps: [(&str, Swap); 4] = [
        ("missing", |_, _| ()),
        ("a copy of itself", |log, aside| {
            fs::copy(aside, log).unwrap();
        }),
        ("a link to itself", |log, aside| {
            symlink(aside, log).unwrap()
        }),
        ("another one of SQLite's", |log, _| {
            let other = Connection::open(log.with_file_name("nonlinear.db")).unwrap();
            // It can't read what was in the one that is gone, but it makes one.
            let _ = other.query_row("SELECT count(*) FROM issues", [], |_| Ok(()));
            assert!(log.exists());
        }),
    ];
    // Also in a folder that was only just made, and in one that was there.
    for (turn, (what, swap)) in swaps.into_iter().cycle().take(8).enumerate() {
        let top = TempDir::new().unwrap();
        let dir = top.path().join("data");
        let open = || Store::open(Home::open(&dir).unwrap(), Arc::new(TestClock::new())).unwrap();
        if turn >= 4 {
            drop(open());
        }
        // Before anything is saved, too.
        let store = open();
        assert!(store.is_in_place(), "{what}");
        let (log, aside) = (dir.join("nonlinear.db-wal"), top.path().join("aside"));
        fs::rename(&log, &aside).unwrap();
        swap(&log, &aside);
        assert_eq!(store.moved(), Some(Moved::Log), "{what}");
        // With the database gone as well, it isn't only the log.
        let database = dir.join("nonlinear.db");
        fs::rename(&database, top.path().join("database")).unwrap();
        assert_eq!(store.moved(), Some(Moved::Folder), "{what}");
        fs::rename(top.path().join("database"), &database).unwrap();

        if fs::symlink_metadata(&log).is_ok() {
            fs::rename(&log, top.path().join("swapped")).unwrap();
        }
        fs::rename(&aside, &log).unwrap();
        assert!(store.is_in_place(), "{what}");
        assert_eq!(store.moved(), None, "{what}");
    }
}

/// Or everybody's work would stop for nothing.
#[test]
fn the_log_stays_the_same_file_as_long_as_the_store_is_open() {
    let b = Bench::new();
    let place = TempDir::new().unwrap();
    let id = b.issue("one");
    let second = place.path().join("second");
    fs::create_dir(&second).unwrap();
    b.store
        .set_second_backup_folder(&owner_ctx(), Some(&second))
        .unwrap();
    let database = b.dir.path().join("nonlinear.db");
    let log = b.dir.path().join("nonlinear.db-wal");
    let first = fs::metadata(&log).unwrap().ino();
    let same = |what: &str| {
        assert!(b.store.is_in_place(), "{what}");
        assert_eq!(fs::metadata(&log).unwrap().ino(), first, "{what}");
    };
    let modes = ["PASSIVE", "FULL", "RESTART"];
    for turn in 0..24 {
        // SQLite puts the log into the database by itself after some of these.
        for size in [10, 1_000_000, 200_000] {
            let body = "x".repeat(size);
            b.store.comment(&owner_ctx(), &id, &body).unwrap();
        }
        same("written");
        // Others that come and go while the store has it open.
        let other = Connection::open(&database).unwrap();
        let mode = modes[turn % modes.len()];
        other
            .query_row(&format!("PRAGMA wal_checkpoint({mode})"), [], |_| Ok(()))
            .unwrap();
        same(mode);
        if turn % 8 == 1 {
            other.execute_batch("VACUUM").unwrap();
            same("rewritten as a whole");
        }
        // Without a log there would be no file for it either.
        let left = other.query_row("PRAGMA journal_mode=PERSIST", [], |_| Ok(()));
        assert!(left.is_err());
        drop(other);
        same("closed by another one");
        if turn % 8 == 2 {
            b.clock.advance(MINUTE);
            b.store.back_up().unwrap();
            same("backed up");
        }
        b.store.tick().unwrap();
        let comments = b.store.view_issue(&id).unwrap().comments.len();
        assert_eq!(comments, 3 * (turn + 1));
        same("read");
    }
    b.store.fold_in_the_log().unwrap();
    same("folded in");
    b.store.comment(&owner_ctx(), &id, "after").unwrap();
    same("written after that");
}

/// The comments that a database file has by itself, without what is beside it.
fn alone(database: &Path) -> Vec<String> {
    let place = TempDir::new().unwrap();
    let copy = place.path().join("nonlinear.db");
    fs::copy(database, &copy).unwrap();
    let conn = Connection::open(&copy).unwrap();
    let mut asked = conn
        .prepare("SELECT body FROM comments ORDER BY id")
        .unwrap();
    let found = asked.query_map([], |row| row.get(0)).unwrap();
    found.map(Result::unwrap).collect()
}

#[test]
fn what_was_saved_is_in_the_database_after_folding_in_a_log_that_is_gone() {
    let b = Bench::new();
    let aside = TempDir::new().unwrap();
    let id = b.issue("one");
    let say = |text: &str| b.store.comment(&owner_ctx(), &id, text).unwrap();
    say("before");
    let database = b.dir.path().join("nonlinear.db");
    let log = b.dir.path().join("nonlinear.db-wal");
    let gone = aside.path().join("log");
    fs::rename(&log, &gone).unwrap();
    say("after");

    b.store.fold_in_the_log().unwrap();
    assert_eq!(alone(&database), ["before", "after"]);
    // Whoever puts it back does no harm then, not even once there is newer work.
    assert_eq!(fs::metadata(&gone).unwrap().len(), 0);

    let place = TempDir::new().unwrap();
    fs::copy(&database, place.path().join("nonlinear.db")).unwrap();
    fs::copy(&gone, place.path().join("nonlinear.db-wal")).unwrap();
    let again = Home::open(place.path()).unwrap();
    let again = Store::open(again, Arc::new(TestClock::new())).unwrap();
    let comments = again.view_issue(&id).unwrap().comments;
    let said: Vec<_> = comments.iter().map(|c| c.body.as_str()).collect();
    assert_eq!(said, ["before", "after"]);
}

/// What was opened is somewhere else then, and may be anybody's by now. The log
/// still has everything, for when it is put back.
#[test]
fn nothing_is_folded_into_a_database_that_was_swapped() {
    let b = Bench::new();
    let aside = TempDir::new().unwrap();
    let id = b.issue("one");
    b.store.comment(&owner_ctx(), &id, "saved").unwrap();
    let database = b.dir.path().join("nonlinear.db");
    let gone = aside.path().join("database");
    fs::rename(&database, &gone).unwrap();
    let log = b.dir.path().join("nonlinear.db-wal");
    let kept = fs::read(&log).unwrap();
    assert!(!kept.is_empty());
    for there in [false, true] {
        if there {
            fs::copy(&gone, &database).unwrap();
        }
        let before = fs::read(&gone).unwrap();
        let in_use = b.store.fold_in_the_log().unwrap();
        assert!(!in_use, "nobody was asked");
        assert!(before == fs::read(&gone).unwrap(), "{there}");
        assert!(kept == fs::read(&log).unwrap(), "{there}");
    }
}

/// Then not all of it can be folded in, and whoever stops has to know.
#[test]
fn a_log_that_somebody_still_reads_isnt_left_without_a_word() {
    let b = Bench::new();
    let id = b.issue("one");
    let mut other = Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    let reading = other.transaction().unwrap();
    reading
        .query_row("SELECT count(*) FROM comments", [], |_| Ok(()))
        .unwrap();
    b.store.comment(&owner_ctx(), &id, "newer").unwrap();
    let log = b.dir.path().join("nonlinear.db-wal");
    let kept = fs::read(&log).unwrap();
    let said = b.store.fold_in_the_log().unwrap_err().to_string();
    assert!(said.contains("nonlinear.db-wal"), "{said}");
    let close = "close it before Nonlinear is started again";
    assert!(said.contains(close), "{said}");
    stands_alone(&said, b.store.dir().to_str().unwrap());
    assert!(kept == fs::read(&log).unwrap(), "not all of it was kept");
    drop(reading);
    // It is still open, but no longer in the way.
    let in_use = b.store.fold_in_the_log().unwrap();
    assert!(!in_use);
    assert_eq!(fs::metadata(&log).unwrap().len(), 0);
}

/// SQLite can't even say then how much of the log is in the database.
#[test]
fn a_log_that_another_program_folds_in_isnt_left_without_a_word_either() {
    let b = Bench::new();
    let id = b.issue("one");
    let database = b.dir.path().join("nonlinear.db");
    let mut reader = Connection::open(&database).unwrap();
    let reading = reader.transaction().unwrap();
    reading
        .query_row("SELECT count(*) FROM comments", [], |_| Ok(()))
        .unwrap();
    b.store.comment(&owner_ctx(), &id, "newer").unwrap();
    // It has begun, and waits for the one that reads.
    let mut other = Connection::open(&database).unwrap();
    let (begins, begun) = mpsc::channel();
    let (go_on, goes_on) = mpsc::channel::<()>();
    other
        .busy_handler(Some(move |_| {
            begins.send(()).unwrap();
            // Until the other end is gone.
            let _ = goes_on.recv();
            false
        }))
        .unwrap();
    let folds = thread::spawn(move || {
        other
            .query_row("PRAGMA wal_checkpoint(FULL)", [], |_| Ok(()))
            .unwrap();
    });
    begun.recv_timeout(Duration::from_secs(60)).unwrap();
    let said = b.store.fold_in_the_log();
    drop(go_on);
    folds.join().unwrap();
    let said = said.unwrap_err().to_string();
    assert!(said.contains("nonlinear.db-wal"), "{said}");
}

/// The folding in waits in a way of its own, which must end with it. A save right after
/// it wouldn't wait for anybody otherwise.
#[test]
fn a_save_waits_as_usual_after_a_folding_in_that_was_held_up() {
    let b = Bench::new();
    let id = b.issue("one");
    let mut other = Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    let reading = other.transaction().unwrap();
    reading
        .query_row("SELECT count(*) FROM comments", [], |_| Ok(()))
        .unwrap();
    b.store.comment(&owner_ctx(), &id, "newer").unwrap();
    b.store.fold_in_the_log().unwrap_err();
    drop(reading);

    let saving = other
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .unwrap();
    let (store, id) = (&b.store, &id);
    thread::scope(|s| {
        let (tell, told) = mpsc::channel();
        s.spawn(move || tell.send(store.comment(&owner_ctx(), id, "later")).unwrap());
        let early = told.recv_timeout(Duration::from_millis(200));
        assert!(early.is_err(), "it didn't wait: {early:?}");
        drop(saving);
        told.recv().unwrap().unwrap();
    });
}

/// Whoever reads what is newest only keeps the log from being emptied. Everything
/// is in the database, so nobody has to be told to keep the log. But a start beside
/// it could go wrong if the log was taken away, so it is told that somebody was there.
#[test]
fn a_reader_of_the_newest_work_doesnt_keep_any_of_it_out_of_the_database() {
    let b = Bench::new();
    let id = b.issue("one");
    b.store.comment(&owner_ctx(), &id, "newest").unwrap();
    let database = b.dir.path().join("nonlinear.db");
    let mut other = Connection::open(&database).unwrap();
    let reading = other.transaction().unwrap();
    let count = || -> i64 {
        let asked = "SELECT count(*) FROM comments";
        reading.query_row(asked, [], |row| row.get(0)).unwrap()
    };
    assert_eq!(count(), 1);
    let log = b.dir.path().join("nonlinear.db-wal");
    let kept = fs::read(&log).unwrap();
    let in_use = b.store.fold_in_the_log().unwrap();
    assert!(in_use);
    assert_eq!(alone(&database), ["newest"]);
    assert!(kept == fs::read(&log).unwrap(), "somebody still reads it");
    assert_eq!(count(), 1);
}

/// What Nonlinear and SQLite do themselves never looks like that.
#[test]
fn ordinary_work_never_looks_like_a_swapped_database() {
    let b = Bench::new();
    let place = TempDir::new().unwrap();
    let in_place = |what: &str| assert!(b.store.is_in_place(), "{what}");
    in_place("just made");
    let id = b.issue("one");
    // More than the log holds before it goes into the database.
    for _ in 0..4 {
        let body = "x".repeat(1_500_000);
        b.store.comment(&owner_ctx(), &id, &body).unwrap();
        in_place("much is written");
    }
    let database = b.dir.path().join("nonlinear.db");
    let other = Connection::open(&database).unwrap();
    other
        .execute_batch("PRAGMA wal_checkpoint(FULL); VACUUM; PRAGMA wal_checkpoint(FULL);")
        .unwrap();
    drop(other);
    in_place("rewritten as a whole");

    let second = place.path().join("second");
    fs::create_dir(&second).unwrap();
    b.store
        .set_second_backup_folder(&owner_ctx(), Some(&second))
        .unwrap();
    let made = b.store.back_up().unwrap();
    in_place("backed up");
    restore_into(&made.dir, &place.path().join("restored")).unwrap();
    in_place("restored into another folder");
    fs::copy(&database, place.path().join("copy.db")).unwrap();
    in_place("copied");

    // A disk that can't say is no sign of it either.
    let mode = |mode| {
        fs::set_permissions(b.dir.path(), fs::Permissions::from_mode(mode)).unwrap();
    };
    mode(0o000);
    let said = b.store.is_in_place();
    mode(0o700);
    assert!(said, "it couldn't be looked at");
    assert_eq!(b.store.view_issue(&id).unwrap().comments.len(), 4);
}
