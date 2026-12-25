//! What the server's regular jobs ask of the core: old replies, notices about
//! trouble, and whether the data folder is still where it was.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::Path;
use std::sync::Arc;

use nonlinear_core::testing::{Bench, TestClock, owner_ctx};
use nonlinear_core::{Actor, AskView, Ctx, Home, Ms, Store, Trouble, restore_into};
use rusqlite::Connection;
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
    assert!(!b.store.has_answered(&old).unwrap());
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

const ALL: [Trouble; 5] = [
    Trouble::LateBackup,
    Trouble::Backup,
    Trouble::Housekeeping,
    Trouble::OldReplies,
    Trouble::AgentKeys,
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

// ---- The data folder ----

#[test]
fn a_data_folder_that_was_moved_or_replaced_is_noticed() {
    let top = TempDir::new().unwrap();
    let (dir, moved) = (top.path().join("data"), top.path().join("moved"));
    let store = Store::open(Home::open(&dir).unwrap(), Arc::new(TestClock::new())).unwrap();
    assert!(store.is_in_place());

    fs::rename(&dir, &moved).unwrap();
    assert!(!store.is_in_place());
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
        assert!(!store.is_in_place(), "{what}");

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
