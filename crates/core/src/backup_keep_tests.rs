//! What only the inside of `backup_keep.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::Path;
#[cfg(target_os = "macos")]
use std::process::Command;

use tempfile::TempDir;

use super::{
    DAY, HOUR, all_gone_by, month, name_of, no_longer_needed, read_name, snapshots_in, take_away,
    take_away_emptied, take_away_old, take_file, with_the_macs,
};
use crate::Ms;

const NOON: Ms = 1_766_664_000_000;

fn plant(top: &Path, at: Ms, number: u32) {
    let dir = top.join(name_of(at, number).unwrap());
    fs::create_dir(&dir).unwrap();
    fs::write(dir.join("nonlinear.db"), "an old one").unwrap();
}

#[test]
fn the_newest_and_the_one_just_made_stay_whatever_is_said() {
    let top = TempDir::new().unwrap();
    let top = top.path();
    let times: Vec<Ms> = (0..5).map(|n| NOON + n * 60_000).collect();
    for at in &times {
        plant(top, *at, 1);
    }
    plant(top, times[4], 2);
    let all = snapshots_in(top).unwrap();
    // The clock went back, so the one just made isn't the newest.
    let made = top.join(name_of(times[1], 1).unwrap());
    take_away_old(&all, &made, &times, &|| true);
    let left: Vec<_> = snapshots_in(top)
        .unwrap()
        .into_iter()
        .map(|snapshot| snapshot.dir)
        .collect();
    assert_eq!(left, [top.join(name_of(times[4], 2).unwrap()), made]);
}

#[test]
fn an_empty_folder_stays_if_it_is_the_one_just_made() {
    let top = TempDir::new().unwrap();
    let [made, other] = [NOON, NOON - 1000].map(|at| top.path().join(name_of(at, 1).unwrap()));
    fs::create_dir(&made).unwrap();
    fs::create_dir(&other).unwrap();
    take_away_emptied(top.path(), NOON, &made, &|| true);
    assert!(made.exists());
    assert!(!other.exists());
}

/// Marks a file so that nobody can remove it, or takes the mark off.
#[cfg(target_os = "macos")]
fn lock(file: &Path, on: bool) {
    let mark = if on { "uchg" } else { "nouchg" };
    let done = Command::new("chflags").arg(mark).arg(file).status();
    assert!(done.unwrap().success());
}

// Only a Mac lets an ordinary user lock one file in a writable folder with chflags.
#[cfg(target_os = "macos")]
#[test]
fn the_database_goes_first_so_that_what_a_crash_leaves_counts_as_empty() {
    let top = TempDir::new().unwrap();
    plant(top.path(), NOON, 1);
    let dir = top.path().join(name_of(NOON, 1).unwrap());
    let shown = dir.join(".DS_Store");
    fs::write(&shown, "the Mac's").unwrap();
    lock(&shown, true);
    let stopped = take_away(&dir, &["nonlinear.db"], &|| true);
    lock(&shown, false);
    assert!(stopped.is_err());
    assert!(shown.exists());
    assert!(!dir.join("nonlinear.db").exists());
    take_away_emptied(top.path(), NOON, top.path(), &|| true);
    assert!(!dir.exists());
}

#[test]
fn the_database_is_listed_before_what_the_mac_puts_beside_it() {
    assert_eq!(with_the_macs(&["nonlinear.db"])[0], "nonlinear.db");
}

#[test]
fn a_name_is_read_only_as_it_is_given() {
    assert_eq!(name_of(NOON, 1).unwrap(), "2025-12-25T12-00-00Z");
    for (at, number) in [
        (NOON, 1),
        (NOON, 2),
        (NOON, 10),
        (NOON + 999_000, 3),
        (0, 1),
    ] {
        let name = name_of(at, number).unwrap();
        assert_eq!(read_name(&name), Some((at, number)), "{name}");
    }
    for name in [
        "",
        "2025-12-25",
        "2025-12-25T12-00-00",
        "2025-12-25T12-00-00z",
        "2025-12-25t12-00-00Z",
        "2025-12-25T12-00-0Z",
        "2025-12-25T12-00-00Z ",
        " 2025-12-25T12-00-00Z",
        "2025-12-25T12-00-00Z-",
        "2025-12-25T12-00-00Z-0",
        "2025-12-25T12-00-00Z-1",
        "2025-12-25T12-00-00Z-02",
        "2025-12-25T12-00-00Z-+2",
        "2025-12-25T12-00-00Z-2 copy",
        "2025-12-25T12-00-00Z.partial",
        "2025-12-25T12-00-60Z",
        "2025-13-25T12-00-00Z",
        "2025-02-30T12-00-00Z",
        "before-upgrade-1",
        "files",
    ] {
        assert_eq!(read_name(name), None, "{name}");
    }
}

#[test]
fn a_time_that_no_calendar_has_is_said_in_plain_words() {
    let message = name_of(Ms::MAX, 1).unwrap_err().to_string();
    assert!(message.contains("a time that can't be right"), "{message}");
}

#[test]
fn a_file_that_went_with_another_is_no_trouble() {
    let top = TempDir::new().unwrap();
    let file = top.path().join("._nonlinear.db");
    fs::write(&file, "the Mac's").unwrap();
    take_file(&file).unwrap();
    assert!(!file.exists());
    take_file(&file).unwrap();
    assert!(take_file(top.path()).is_err(), "only files");
    assert!(top.path().exists());
}

#[test]
fn a_folder_with_something_else_in_it_stays_whole() {
    let top = TempDir::new().unwrap();
    plant(top.path(), NOON, 1);
    let dir = top.path().join(name_of(NOON, 1).unwrap());
    fs::write(dir.join("nonlinear.db-wal"), "more").unwrap();
    take_away(&dir, &["nonlinear.db"], &|| true).unwrap();
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
    take_away(&dir, &["nonlinear.db", "nonlinear.db-wal"], &|| true).unwrap();
    assert!(!dir.exists());
}

/// What is said is never too early, whether the next one is made in an hour or not before
/// the next month. And in the second case it isn't much too late either.
#[test]
fn whatever_is_there_now_is_gone_by_the_day_that_is_said() {
    assert_eq!(all_gone_by(&[], NOON), None);
    let next_month = month(NOON).unwrap() + 1;
    for (every, first) in [(HOUR, 3), (DAY, 40), (31 * DAY, 11), (HOUR, 0)] {
        let there: Vec<Ms> = (0..=first).map(|n| NOON - n * every).collect();
        let by = all_gone_by(&there, NOON).unwrap();
        let seen_until = |waits: bool| {
            let mut left = there.clone();
            let mut seen = NOON;
            for now in (1..).map(|n| NOON + n * HOUR).take_while(|now| *now <= by) {
                if waits && month(now).unwrap() < next_month {
                    continue;
                }
                left.push(now);
                let gone = no_longer_needed(&left, now);
                left.retain(|at| !gone.contains(at));
                if there.iter().any(|at| left.contains(at)) {
                    seen = now;
                }
            }
            seen
        };
        assert!(seen_until(false) < by, "every {every}");
        let seen = seen_until(true);
        assert!(seen < by && by - seen <= 2 * DAY, "{}", (by - seen) / HOUR);
    }
}

#[test]
fn removal_after_release_does_not_even_look_for_the_folder() {
    let top = TempDir::new().unwrap();
    take_away(&top.path().join("gone"), &[], &|| false).unwrap();
}

#[test]
fn clearing_checks_before_inspecting_an_unknown_entry() {
    let top = TempDir::new().unwrap();
    fs::write(top.path().join("unknown"), "").unwrap();
    let calls = std::cell::Cell::new(0);
    take_away(top.path(), &[], &|| calls.replace(calls.get() + 1) == 0).unwrap();
    assert_eq!(calls.get(), 2);
}
