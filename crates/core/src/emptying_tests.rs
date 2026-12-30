//! What only the inside of `emptying.rs` can reach.

use rusqlite::Connection;

use super::Unfinished;
use crate::testing::{Bench, owner_ctx, shown};
use crate::{TrashId, TrashKind};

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
