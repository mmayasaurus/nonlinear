//! What only the inside of `backup_files.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeSet;
use std::fs;
use std::sync::atomic::{AtomicUsize, Ordering};

use tempfile::TempDir;

use super::{HOUR, copy_files, due_parts, lines, without_name};
use crate::backup_make::Order;
use crate::backup_notices::NOT_COPIED;
use crate::files::{Of, StoredFile};

/// How many days it takes until every file has been read again (starting from a steady state
/// where all 256 parts were read at the start of day 0), on a Mac that is on in these hours
/// of each day, assuming at most `per_backup` parts fit within the ~1-minute budget.
fn days_until_all_are_read(first_day: i64, on: &[i64], per_backup: usize) -> Option<i64> {
    let start = first_day * 24 * HOUR;
    let mut last = [Some(start); 256];
    let mut read = BTreeSet::new();
    for day in 0..30 {
        for hour in on {
            // Somewhere within that hour.
            let now = ((first_day + day) * 24 + hour) * HOUR + 1_234_567;
            for part in due_parts(&last, now).into_iter().take(per_backup) {
                last[usize::from(part)] = Some(now);
                read.insert(part);
            }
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
        let days = days_until_all_are_read(20_000, &on, 256);
        assert!(days.is_some_and(|days| days <= 7), "{on:?}: {days:?}");
    }
}

#[test]
fn a_mac_that_is_on_for_two_hours_a_day_reads_every_file_in_a_week() {
    for first in 0..24 {
        let on = [first, (first + 1) % 24];
        let days = days_until_all_are_read(20_000, &on, 256);
        assert!(days.is_some_and(|days| days <= 7), "{on:?}: {days:?}");
    }
    // Even if one backup's ~1-minute budget only finishes 128 parts, the next hour finishes
    // the rest within the same 7 days.
    let days = days_until_all_are_read(20_000, &[9, 10], 128);
    assert_eq!(days, Some(7));
}

#[test]
fn a_mac_that_is_always_on_reads_every_file_in_a_week() {
    let on: Vec<i64> = (0..24).collect();
    for first_day in [0, 19_999, 20_000, 20_123] {
        let days = days_until_all_are_read(first_day, &on, 256);
        assert!(days.is_some_and(|days| days <= 7), "{days:?}");
    }
}

#[test]
fn periodic_reading_stops_when_the_budget_runs_out_and_continues_next_time() {
    let top = TempDir::new().unwrap();
    let live = TempDir::new().unwrap();
    let mut files = Vec::new();
    // The budget runs out during part 01. Both files in it must be read.
    for (part, last) in [(0u8, 0), (1, 0), (1, 1), (2, 0), (3, 0)] {
        let sha = format!("{part:02x}{}{last}", "0".repeat(61));
        for dir in [top.path(), live.path()] {
            let folder = dir.join("files").join(&sha[..2]);
            fs::create_dir_all(&folder).unwrap();
            // Wrong bytes, right length: caught only when read whole.
            fs::write(folder.join(&sha), b"bad!").unwrap();
        }
        files.push(StoredFile {
            of: Of::Attachment(i64::from(part) + 1),
            name: format!("{part}.txt"),
            sha,
            size: Some(4),
        });
    }
    let mut last = [Some(1000); 256];
    for slot in &mut last[..4] {
        *slot = None;
    }
    // Budget allows 2 parts in this backup.
    let calls = AtomicUsize::new(0);
    let order = Order {
        top: top.path(),
        live: Some(live.path()),
        is_usable: true,
        now: 1000,
        version: 1,
        fetch: &|_| Ok(false),
        forget: &|_| (),
        doubted: &BTreeSet::new(),
        read_parts: &last,
        within_budget: &|| calls.fetch_add(1, Ordering::SeqCst) < 1,
        may_count: &|| Ok(()),
    };
    let mut mend = BTreeSet::new();
    let (missing, read_parts) = copy_files(files, &order, &mut mend).unwrap();
    assert_eq!(read_parts, [0, 1]);
    assert_eq!(calls.load(Ordering::SeqCst), 2);
    assert_eq!(missing.len(), 3);
    assert!(missing.contains(&format!("00{}", "0".repeat(62))));
    assert!(missing.contains(&format!("01{}1", "0".repeat(61))));
    assert!(missing.contains(&format!("01{}", "0".repeat(62))));
}

/// A name can be a part of another name, or of what Nonlinear says.
#[test]
fn only_whole_names_are_taken_out_of_a_notice() {
    let text = |names: &[(String, bool)]| NOT_COPIED.listing_with(&lines(names), NOT_COPIED.advice);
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

#[test]
fn a_missing_file_is_not_fetched_after_release() {
    let top = TempDir::new().unwrap();
    let file = StoredFile {
        of: Of::Attachment(1),
        name: "a.txt".into(),
        sha: "a".repeat(64),
        size: Some(4),
    };
    let order = Order {
        top: top.path(),
        live: Some(top.path()),
        is_usable: true,
        now: 1000,
        version: 1,
        fetch: &|_| panic!("fetch after release"),
        forget: &|_| (),
        doubted: &BTreeSet::new(),
        read_parts: &[None; 256],
        within_budget: &|| true,
        may_count: &|| Err(crate::CoreError::Stopping),
    };
    assert!(matches!(
        copy_files(vec![file], &order, &mut BTreeSet::new()),
        Err(crate::CoreError::Stopping)
    ));
}

#[test]
fn a_file_already_there_is_not_checked_after_release() {
    let top = TempDir::new().unwrap();
    let sha = "a".repeat(64);
    let part = top.path().join("files/aa");
    fs::create_dir_all(&part).unwrap();
    fs::write(part.join(&sha), "kept").unwrap();
    let file = StoredFile {
        of: Of::Attachment(1),
        name: "a.txt".into(),
        sha,
        size: Some(4),
    };
    let order = Order {
        top: top.path(),
        live: None,
        is_usable: true,
        now: 1000,
        version: 1,
        fetch: &|_| unreachable!(),
        forget: &|_| (),
        doubted: &BTreeSet::new(),
        read_parts: &[Some(1000); 256],
        within_budget: &|| true,
        may_count: &|| Err(crate::CoreError::Stopping),
    };
    assert!(matches!(
        copy_files(vec![file], &order, &mut BTreeSet::new()),
        Err(crate::CoreError::Stopping)
    ));
}
