//! What only the inside of `backup_keep.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::Path;
use std::process::Command;

use tempfile::TempDir;

use super::{
    name_of, read_name, snapshots_in, take_away, take_away_copy, take_away_emptied, take_away_old,
    take_file,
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
    take_away_old(&all, &made, &times);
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
    take_away_emptied(top.path(), NOON, &made);
    assert!(made.exists());
    assert!(!other.exists());
}

/// Marks a file so that nobody can remove it, or takes the mark off.
fn lock(file: &Path, on: bool) {
    let mark = if on { "uchg" } else { "nouchg" };
    let done = Command::new("chflags").arg(mark).arg(file).status();
    assert!(done.unwrap().success());
}

#[test]
fn the_database_goes_first_so_that_what_a_crash_leaves_counts_as_empty() {
    let top = TempDir::new().unwrap();
    plant(top.path(), NOON, 1);
    let dir = top.path().join(name_of(NOON, 1).unwrap());
    let shown = dir.join(".DS_Store");
    fs::write(&shown, "the Mac's").unwrap();
    lock(&shown, true);
    let stopped = take_away(&dir, &["nonlinear.db"]);
    lock(&shown, false);
    assert!(stopped.is_err());
    assert!(shown.exists());
    assert!(!dir.join("nonlinear.db").exists());
    take_away_emptied(top.path(), NOON, top.path());
    assert!(!dir.exists());
}

/// Or it would be taken for somebody's own from then on, and stay for good.
#[test]
fn what_a_crash_leaves_of_a_copy_still_says_who_made_it() {
    let top = TempDir::new().unwrap();
    let copy = top.path().join("7");
    fs::create_dir(&copy).unwrap();
    for name in ["who", "nonlinear.db", "nonlinear.db-wal", ".DS_Store"] {
        fs::write(copy.join(name), name).unwrap();
    }
    for last in ["nonlinear.db-wal", ".DS_Store"] {
        lock(&copy.join(last), true);
        let stopped = take_away_copy(&copy, "who");
        lock(&copy.join(last), false);
        assert!(stopped.is_err());
        assert!(!copy.join("nonlinear.db").exists());
        assert!(copy.join("who").exists());
    }
    take_away_copy(&copy, "who").unwrap();
    assert!(!copy.exists());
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
    take_away(&dir, &["nonlinear.db"]).unwrap();
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
    take_away(&dir, &["nonlinear.db", "nonlinear.db-wal"]).unwrap();
    assert!(!dir.exists());
}
