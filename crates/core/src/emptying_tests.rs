//! What only the inside of `emptying.rs` can reach.

use std::fs;

use rusqlite::Connection;
use serde_json::json;

use super::Unfinished;
use crate::testing::{Bench, owner_ctx, shown};
use crate::{Change, Edit, Field, TrashId, TrashKind, What};

/// Puts an issue into the trash and removes it for good, while somebody reads the database. So
/// the traces stay, and with them the note that they are to go. Gives back the note.
fn begins_to_empty(b: &Bench, title: &str) -> Unfinished {
    let id = b.issue(title);
    b.store.trash(&owner_ctx(), TrashKind::Issue, &id).unwrap();
    let reader = Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    reader.execute_batch("BEGIN").unwrap();
    let count = "SELECT count(*) FROM issues";
    reader.query_row(count, [], |_| Ok(())).unwrap();
    let kind = TrashKind::Issue;
    let these = shown(&b.store, &[TrashId { kind, id }]);
    let emptied = b.store.empty_trash(&owner_ctx(), &these).unwrap();
    assert!(!emptied.finished);
    noted(b).unwrap()
}

fn noted(b: &Bench) -> Option<Unfinished> {
    b.store.read(Unfinished::of).unwrap()
}

/// One attempt to finish stops for a moment, after it has looked. Another one finishes
/// meanwhile, and a new emptying begins. The first one goes on then, and must not take the new
/// one's note for its own.
#[test]
fn an_attempt_to_finish_never_clears_the_note_of_a_later_emptying() {
    let b = Bench::quick();
    let first = begins_to_empty(&b, "First");
    assert!(b.store.finish_emptying().unwrap());
    assert_eq!(noted(&b), None);
    let second = begins_to_empty(&b, "Second");
    let says_done = |now: &mut Unfinished| now.written_anew = true;
    let check = b.store.before_pause();
    assert!(!b.store.note(&first, &check, says_done).unwrap());
    assert_eq!(noted(&b), Some(second));

    // Its own note is its own, as long as nothing more is removed.
    let own = noted(&b).unwrap();
    assert!(b.store.note(&own, &check, says_done).unwrap());
    assert!(b.store.note(&own, &check, says_done).unwrap());
    begins_to_empty(&b, "Third");
    assert!(!b.store.note(&own, &check, says_done).unwrap());
}

/// Whatever the step that takes them away says of itself: what counts is what is there.
#[test]
fn an_old_damaged_copy_that_is_still_there_keeps_the_emptying_open() {
    let b = Bench::quick();
    let id = b.issue("One");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"secret"[..]).unwrap();
    b.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    b.store.back_up().unwrap();
    let live = b.store.blob_path(&sha).unwrap();
    fs::write(&live, "bad").unwrap();
    b.store.back_up().unwrap();
    let aside = b.dir.path().join("files/damaged");
    assert_eq!(fs::read_dir(&aside).unwrap().count(), 1);

    b.store.trash(&owner_ctx(), TrashKind::Issue, &id).unwrap();
    let reader = Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    reader.execute_batch("BEGIN").unwrap();
    let count = "SELECT count(*) FROM issues";
    reader.query_row(count, [], |_| Ok(())).unwrap();
    let kind = TrashKind::Issue;
    let these = shown(&b.store, &[TrashId { kind, id }]);
    // The live one goes, and the old copy is put back as if it had stayed.
    let old = fs::read_dir(&aside)
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    assert!(!b.store.empty_trash(&owner_ctx(), &these).unwrap().finished);
    drop(reader);
    assert!(!live.exists() && !old.exists());
    fs::write(&old, "bad").unwrap();
    assert!(
        !b.store
            .finish_with(&b.store.before_pause(), |_| Ok(()))
            .unwrap(),
        "said that all is gone"
    );
    assert!(noted(&b).is_some());
    assert!(b.store.finish_emptying().unwrap());
    assert!(!old.exists());
}

/// What an issue did before it went to another team stays true after that team is gone.
#[test]
fn a_moved_issue_keeps_the_type_its_status_had_in_an_emptied_team() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let ids = [b.issue("One")];
    let status: i64 = b
        .store
        .read(|c| Ok(c.query_row("SELECT status_id FROM issues", [], |r| r.get(0))?))
        .unwrap();
    b.store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    let kind = || {
        b.store
            .read(|c| {
                let moved = "SELECT id FROM events WHERE kind='issue.team'";
                let event = c.query_row(moved, [], |r| r.get(0))?;
                crate::teams::kind_before_move(c, event)
            })
            .unwrap()
    };
    let was = kind();
    // A team always needs another one of the type that a status leaves.
    b.store
        .add_status(&owner_ctx(), "TST", "Another", &was)
        .unwrap();
    b.store
        .edit(
            &owner_ctx(),
            &[Edit {
                what: What::Status(status),
                changes: vec![Change {
                    field: Field::Type,
                    from: json!(was),
                    to: json!("done"),
                }],
            }],
        )
        .unwrap();
    assert_eq!(kind(), was);
    let (kind_of, id) = (TrashKind::Team, "TST".to_owned());
    b.store.trash(&owner_ctx(), kind_of, &id).unwrap();
    let these = shown(&b.store, &[TrashId { kind: kind_of, id }]);
    b.store.empty_trash(&owner_ctx(), &these).unwrap();
    assert_eq!(kind(), was);
}
