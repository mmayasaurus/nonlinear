//! How long the path of a folder can be: what SQLite opens, and what that leaves
//! for a data folder, a folder for backups and a backup.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use nonlinear_core::testing::{Bench, TestClock, owner_ctx, stands_alone};
use nonlinear_core::{CoreError, Home, Store, restore_into};
use rusqlite::Connection;
use tempfile::TempDir;

/// A folder in `top` whose path has this many bytes, in letters of two bytes each
/// as far as possible. The last part isn't made.
fn folder_of(top: &Path, bytes: usize) -> PathBuf {
    let mut path = fs::canonicalize(top).unwrap();
    loop {
        let left = bytes - path.as_os_str().len() - 1;
        // What is left after a part has to be enough for another.
        let part = if left > 200 { 100 } else { left };
        path.push(format!("{}{}", "é".repeat(part / 2), "a".repeat(part % 2)));
        if part == left {
            assert_eq!(path.as_os_str().len(), bytes);
            return path;
        }
        fs::create_dir_all(&path).unwrap();
    }
}

fn open(dir: &Path) -> Result<Store, CoreError> {
    Store::open(Home::open(dir)?, Arc::new(TestClock::new()))
}

/// The refusal says that it is about the path, and nothing of rights or the disk.
fn too_long<T>(path: &Path, limit: usize, result: Result<T, CoreError>) {
    let Err(CoreError::Invalid(said)) = result else {
        panic!("a path of {} bytes was taken", path.as_os_str().len())
    };
    assert!(said.contains("too long"), "{said}");
    assert!(said.contains(&format!("{limit} bytes at most")), "{said}");
    assert!(
        !said.contains("allowed") && !said.contains("disk"),
        "{said}"
    );
    stands_alone(&said, path.to_str().unwrap());
}

/// Both limits come from what SQLite opens. If this changes, they can too.
#[test]
fn sqlite_opens_a_database_whose_path_has_504_bytes() {
    let top = TempDir::new().unwrap();
    for (bytes, opens) in [(504, true), (505, false)] {
        let path = folder_of(top.path(), bytes);
        assert_eq!(Connection::open(&path).is_ok(), opens, "{bytes}");
    }
}

#[test]
fn everything_works_in_a_data_folder_with_the_longest_path() {
    const MOST: usize = 450;
    let top = TempDir::new().unwrap();
    let over = folder_of(top.path(), MOST + 1);
    too_long(&over, MOST, open(&over));
    assert!(!over.exists(), "it was made");
    // What counts is where a link leads, not how long its own path is.
    let link = top.path().join("link");
    symlink(&over, &link).unwrap();
    let Err(e) = open(&link) else {
        panic!("a long path was taken through a link")
    };
    assert!(e.to_string().contains("too long"), "{e}");

    let dir = folder_of(top.path(), MOST);
    let store = open(&dir).unwrap();
    store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    // The longest name that a backup of one second can have.
    let first = store.back_up().unwrap().dir;
    for number in 2..999 {
        fs::create_dir(format!("{}-{number}", first.display())).unwrap();
    }
    let last = store.back_up().unwrap().dir;
    assert!(last.to_str().unwrap().ends_with("Z-999"), "{last:?}");
    drop(store);
    // And what is made there can be brought back into another one.
    let other = TempDir::new().unwrap();
    let again = folder_of(other.path(), MOST);
    restore_into(&last, &again).unwrap();
    open(&again).unwrap();
}

#[test]
fn everything_works_in_a_backup_folder_with_the_longest_path() {
    const MOST: usize = 432;
    let b = Bench::new();
    let top = TempDir::new().unwrap();
    let choose = |path: &Path| {
        fs::create_dir(path).unwrap();
        b.store.set_second_backup_folder(&owner_ctx(), Some(path))
    };
    let over = folder_of(top.path(), MOST + 1);
    too_long(&over, MOST, choose(&over));
    assert_eq!(fs::read_dir(&over).unwrap().count(), 0);

    let place = folder_of(top.path(), MOST);
    choose(&place).unwrap();
    let first = b.store.back_up().unwrap().dir;
    let own = fs::read_dir(&place)
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let named = |number: &str| {
        let name = first.file_name().unwrap().to_str().unwrap();
        own.join(format!("{name}{number}"))
    };
    assert!(named("").exists());
    for number in 2..999 {
        fs::create_dir(named(&format!("-{number}"))).unwrap();
    }
    b.store.back_up().unwrap();
    assert!(named("-999").join("nonlinear.db").exists());
    assert_eq!(b.store.open_asks().unwrap().len(), 0);
    restore_into(&named("-999"), &top.path().join("restored")).unwrap();
}

/// A backup that somebody has put deep into other folders isn't damaged.
#[test]
fn a_backup_with_a_long_path_is_told_as_that_and_so_is_the_place_for_it() {
    let b = Bench::new();
    let top = TempDir::new().unwrap();
    let made = b.store.back_up().unwrap().dir;
    for (bytes, fits) in [(491, true), (492, false)] {
        let deep = folder_of(top.path(), bytes);
        fs::create_dir(&deep).unwrap();
        fs::copy(made.join("nonlinear.db"), deep.join("nonlinear.db")).unwrap();
        let target = top.path().join(format!("restored-{bytes}"));
        let restored = restore_into(&deep, &target);
        if fits {
            restored.unwrap();
        } else {
            too_long(&deep, 491, restored);
        }
    }
    let far = folder_of(top.path(), 500);
    too_long(&far, 450, restore_into(&made, &far));
    assert!(!far.parent().unwrap().join("nonlinear.db").exists());
}
