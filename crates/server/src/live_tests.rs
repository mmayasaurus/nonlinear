//! What the numbers of several changes at once come to.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::Arc;

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Changes, Part};

use super::{Live, News, add_parts};

#[test]
fn a_number_that_comes_late_takes_nothing_back() {
    let live = Live::new().unwrap();
    // Two changes at once are saved one after the other, and told in any order.
    for newest in [4, 6, 5] {
        live.heard_of(newest);
    }
    assert_eq!(live.news.borrow().newest, 6);
}

#[test]
fn every_change_is_heard_of_and_the_store_can_still_close() {
    let b = Bench::new();
    let store = Arc::new(b.store);
    let live = Arc::new(Live::new().unwrap());
    live.hear(&store);
    assert_eq!(*live.news.borrow(), News::default());
    store.add_team(&owner_ctx(), "OTH", "The others").unwrap();
    let at = store.changes_since(0).unwrap().at;
    assert_eq!(live.news.borrow().newest, at);
    // Neither holds on to the other.
    assert_eq!(Arc::strong_count(&store), 1);
    drop(store);
    assert_eq!(Arc::strong_count(&live), 1);
}

#[test]
fn a_part_is_named_once_and_in_its_place() {
    let mut changes = Changes {
        at: 1,
        issues: Vec::new(),
        parts: vec![Part::Labels, Part::Prefs],
        drafts: Vec::new(),
        said: None,
        too_many: false,
    };
    let before = [0; Part::ALL.len()];
    let mut now = before;
    now[Part::Backups as usize] = 2;
    now[Part::Labels as usize] = 1;
    add_parts(&mut changes, &now, &before);
    assert_eq!(changes.parts, [Part::Labels, Part::Backups, Part::Prefs]);
    // The place of each part is the one that it has in the list of all.
    for (at, part) in Part::ALL.into_iter().enumerate() {
        assert_eq!(part as usize, at);
    }
}
