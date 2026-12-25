//! What the server's regular jobs ask of the core: old replies, notices about
//! trouble, and whether the data folder is still where it was.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::sync::Arc;

use nonlinear_core::testing::{Bench, TestClock, owner_ctx};
use nonlinear_core::{Actor, AskView, Ctx, Home, Ms, Store, Trouble};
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
