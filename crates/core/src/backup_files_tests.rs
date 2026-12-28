//! What only the inside of `backup_files.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeSet;

use super::{HOUR, is_due, text, without_name};

/// How many days it takes until every file had its turn, on a Mac that is on in
/// these hours of each day. Nothing if some never have.
fn days_until_all_are_read(first_day: i64, on: &[i64]) -> Option<i64> {
    let mut read = BTreeSet::new();
    for day in 0..400 {
        for hour in on {
            // Somewhere within that hour.
            let now = ((first_day + day) * 24 + hour) * HOUR + 1_234_567;
            let due: Vec<u8> = (0..=255)
                .filter(|part| is_due(&format!("{part:02x}5a"), now))
                .collect();
            assert_eq!(due.len(), 1, "each hour has one part of the files");
            read.extend(due);
        }
        if read.len() == 256 {
            return Some(day + 1);
        }
    }
    None
}

#[test]
fn a_mac_that_is_on_for_three_hours_a_day_reads_every_file() {
    for first in 0..24 {
        let on = [first, (first + 1) % 24, (first + 2) % 24];
        let days = days_until_all_are_read(20_000, &on);
        // 89, or 166 if midnight is among them, because the hours on both sides
        // of it have the same turn.
        assert!(days.is_some_and(|days| days <= 166), "{on:?}: {days:?}");
    }
}

#[test]
fn a_mac_that_is_always_on_reads_every_file_in_twelve_days() {
    let on: Vec<i64> = (0..24).collect();
    for first_day in [0, 19_999, 20_000, 20_123] {
        let days = days_until_all_are_read(first_day, &on);
        assert!(days.is_some_and(|days| days <= 12), "{days:?}");
    }
}

/// A name can be a part of another name, or of what Nonlinear says.
#[test]
fn only_whole_names_are_taken_out_of_a_notice() {
    let names = ["a", "a (b).txt", "two\nlines", "a", "hidden\u{200b}.md"];
    let named = |name: &str, issue: u32| (format!("{name} (TST-{issue})"), issue == 2);
    let all: Vec<(String, bool)> = (1..).zip(names).map(|(n, name)| named(name, n)).collect();
    let notice = text(&all);
    let without = |name: &str| without_name(&notice, name, "gone");
    let expected = |goes: &[usize]| {
        let left = all.iter().zip(1..).map(|((name, outside), n)| {
            let gone = format!("gone (TST-{n})");
            (
                if goes.contains(&n) {
                    gone
                } else {
                    name.clone()
                },
                *outside,
            )
        });
        text(&left.collect::<Vec<_>>())
    };
    assert_eq!(without("a"), expected(&[1, 4]));
    assert_eq!(without("a (b).txt"), expected(&[2]));
    assert_eq!(without("two\nlines"), expected(&[3]));
    assert_eq!(without("hidden\u{200b}.md"), expected(&[5]));
    for stays in ["b", "a (b)", "txt", "e"] {
        assert_eq!(without(stays), notice, "{stays}");
    }
}
