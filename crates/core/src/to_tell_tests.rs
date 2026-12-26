//! What only the inside of `to_tell.rs` can reach.

use super::{Kept, ToTell, together};
use crate::LastLog::{Gone, NotWhole};
use crate::{LastLog, Ms};

fn one(log: LastLog, copy: Kept, at: Ms) -> ToTell {
    ToTell { log, copy, at }
}

/// A start that is refused changes neither of the two files, so the next one finds the same
/// loss and goes by the same copy.
#[test]
fn a_loss_is_another_one_only_if_there_is_another_copy() {
    use Kept::{As, No, Unknown};
    let now = |log| Some(ToTell::just_found(log, 20));
    let first = one(Gone, As(1), 10);
    for (what, earlier, found, copy, expected) in [
        ("nothing", vec![], None, As(1), vec![]),
        (
            "the first",
            vec![],
            now(Gone),
            As(1),
            vec![one(Gone, As(1), 20)],
        ),
        ("none found now", vec![first], None, As(2), vec![first]),
        (
            "stopped before it had its copy",
            vec![one(NotWhole, Unknown, 10)],
            None,
            As(1),
            vec![one(NotWhole, As(1), 10)],
        ),
        ("found again", vec![first], now(Gone), As(1), vec![first]),
        (
            "another",
            vec![first],
            now(NotWhole),
            As(2),
            vec![first, one(NotWhole, As(2), 20)],
        ),
        (
            "a third one",
            vec![first, one(Gone, As(2), 15)],
            now(Gone),
            As(3),
            vec![first, one(Gone, As(2), 15), one(Gone, As(3), 20)],
        ),
        // SQLite begins its index anew at once, so the next start can't find this one again.
        (
            "the end is missing now, without a copy",
            vec![first],
            now(NotWhole),
            No,
            vec![first, one(NotWhole, No, 20)],
        ),
        (
            "the end is missing now, after a start that had no copy yet",
            vec![one(Gone, Unknown, 10)],
            now(NotWhole),
            As(1),
            vec![one(Gone, Unknown, 10), one(NotWhole, As(1), 20)],
        ),
        // Nobody can say. If the first was told and only its note is still there, this has to
        // be told as another one, and it goes by its time.
        (
            "no copy now",
            vec![first],
            now(Gone),
            No,
            vec![one(Gone, No, 20)],
        ),
        (
            "no copy the first time",
            vec![one(Gone, No, 10)],
            now(Gone),
            As(1),
            vec![one(Gone, As(1), 20)],
        ),
    ] {
        assert_eq!(together(earlier, found, copy), expected, "{what}");
    }
}
