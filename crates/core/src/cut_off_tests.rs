//! What only the inside of `cut_off.rs` can reach.

use super::{again, times_in};

/// The next notice goes by what the last one said.
#[test]
fn how_often_it_was_can_be_read_again() {
    for (times, words) in [
        (2, "the second time"),
        (4, "the fourth time"),
        (5, "the 5th time"),
        (11, "the 11th time"),
        (21, "the 21st time"),
        (22, "the 22nd time"),
        (33, "the 33rd time"),
        (112, "the 112th time"),
    ] {
        let said = again(times);
        assert!(said.contains(words), "{said}");
    }
    for times in 1..=1200 {
        let notice = format!("What it is about.{} What to do.", again(times));
        assert_eq!(times_in(&notice), times, "{notice}");
    }
}
