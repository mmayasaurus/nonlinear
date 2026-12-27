//! What only the inside of the crate can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use super::ASIDE_FOR;
use crate::Ms;
use crate::backup_keep::all_gone_by;
use crate::backup_needs::hash_named;
use crate::testing::Bench;

const HOUR: Ms = 60 * 60_000;

/// The owner is told a day until when the backups still have what is removed for good today.
/// A file is set aside for a day after its last backup went, and the backup of the hour after
/// that takes it away. So that day can't be the one on which the last backup goes.
#[test]
fn the_trash_counts_the_day_for_which_a_file_is_set_aside() {
    let b = Bench::quick();
    let made = b.store.back_up().unwrap();
    let last = all_gone_by(&[made.at], b.store.now()).unwrap();
    let until = b.store.trashed().unwrap().in_backups_until.unwrap();
    assert_eq!(until, last + ASIDE_FOR + HOUR);
    assert_eq!(ASIDE_FOR, 24 * HOUR);
}

#[test]
fn a_hash_is_only_what_is_written_the_one_way() {
    let hash = "0123456789abcdef".repeat(4);
    assert!(hash_named(&hash).is_some());
    assert_eq!(hash_named(&hash).unwrap()[..2], [0x01, 0x23]);
    for other in [
        hash.to_uppercase(),
        hash[1..].to_owned(),
        format!("{hash}0"),
        format!("{}g", &hash[1..]),
        format!(" {}", &hash[1..]),
        format!("{}\u{e9}", &hash[2..]),
        String::new(),
    ] {
        assert_eq!(hash_named(&other), None, "{other:?}");
    }
}
