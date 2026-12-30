//! How much room is asked for, in words, and where SQLite's own files go.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeSet;
use std::fs;
use std::os::unix::fs::MetadataExt;

use rusqlite::Connection;

use super::{about, free_bytes, free_space, needed_on_each, temporary_folder};

#[test]
fn free_bytes_works_with_signed_and_unsigned_block_sizes() {
    assert_eq!(free_bytes(4096u32, 10u64), Some(40_960));
    assert_eq!(free_bytes(4096i64, 10u64), Some(40_960));
    assert_eq!(free_bytes(-1i64, 10u64), None);
    assert_eq!(free_bytes(4096u32, -1i64), None);
    assert_eq!(free_bytes(u64::MAX, 2u64), Some(u64::MAX));
}

#[test]
fn sizes_are_rounded_up_as_the_mac_counts() {
    let rounded = [
        (0, "1 MB"),
        (1, "1 MB"),
        (1_000_001, "2 MB"),
        (99_000_000, "100 MB"),
        (100_000_000, "100 MB"),
        (100_000_001, "200 MB"),
        (900_000_001, "1 GB"),
        (2_000_000_001, "3 GB"),
        (91_000_000_000, "100 GB"),
        (1_200_000_000_000, "2 TB"),
    ];
    for (bytes, said) in rounded {
        assert_eq!(about(bytes), said, "{bytes}");
    }
    // However large the number is.
    about(u64::MAX);
}

#[test]
fn a_shortfall_never_reads_as_enough_room() {
    for (needed, wants, has) in [
        (200_000_000, "200 MB", "199.9 MB"),
        (1_000_000_000, "1 GB", "999.9 MB"),
        (2_000_000_000, "2 GB", "1.9 GB"),
    ] {
        let room = super::NoRoom {
            needed,
            free: needed - 1,
            disk: super::OF_THE_DATA,
        };
        let why = room.refusal().to_string();
        assert!(why.contains(&format!("needs about {wants}")), "{why}");
        assert!(why.contains(&format!("there is only {has}.")), "{why}");
    }
}

/// The new database is there twice on the way: among the temporary files, and in the log.
#[test]
fn one_disk_needs_room_for_both_of_them() {
    assert_eq!(
        [1, 2].map(|disks| needed_on_each(1000, disks)),
        [2500, 1250]
    );
    needed_on_each(u64::MAX, 1);
}

/// As the system's own tool says it. Others write to the disk meanwhile.
#[test]
fn the_free_space_is_what_the_mac_says() {
    let folder = temporary_folder().unwrap();
    let said = std::process::Command::new("df")
        .arg("-kP")
        .arg(&folder)
        .output()
        .unwrap();
    let said = String::from_utf8(said.stdout).unwrap();
    let free: u64 = said
        .lines()
        .nth(1)
        .and_then(|line| line.split_whitespace().nth(3))
        .unwrap()
        .parse()
        .unwrap();
    let (free, counted) = (free * 1024, free_space(&folder).unwrap());
    let apart = free.abs_diff(counted);
    assert!(apart < 5_000_000_000, "{free} and {counted}");
}

/// SQLite has the file open, and no name of it is left. Its disk still says where it is.
#[test]
fn temporary_files_are_looked_for_where_sqlite_puts_them() {
    let conn = Connection::open_in_memory().unwrap();
    let folder = temporary_folder().unwrap();
    // By the disk and the number: other tests open and close some at the same time.
    let open = || -> BTreeSet<(u64, u64)> {
        let all = fs::read_dir("/dev/fd").unwrap().flatten();
        let all = all.filter_map(|one| one.file_name().to_str()?.parse::<u32>().ok());
        // On a Mac `/dev/fd/N` is on devfs, so it has to be opened once more; on Linux
        // `/proc/self/fd/N` stats the target directly without risking blocking on a pipe.
        let meta = |n: u32| {
            #[cfg(target_os = "macos")]
            {
                fs::File::open(format!("/dev/fd/{n}")).ok()?.metadata().ok()
            }
            #[cfg(not(target_os = "macos"))]
            {
                fs::metadata(format!("/proc/self/fd/{n}")).ok()
            }
        };
        all.filter_map(meta)
            .filter(|it| it.is_file() && it.nlink() == 0)
            .map(|it| (it.dev(), it.ino()))
            .collect()
    };
    let before = open();
    conn.execute_batch(
        "PRAGMA temp_store = FILE;
         PRAGMA temp.cache_size = 1;
         CREATE TEMP TABLE large AS
             WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
             SELECT randomblob(4000) AS some FROM n;",
    )
    .unwrap();
    let now = open();
    let mut new = now.difference(&before);
    let disk = fs::metadata(folder).unwrap().dev();
    assert!(new.any(|(its, _)| *its == disk), "{before:?} {now:?}");
}
