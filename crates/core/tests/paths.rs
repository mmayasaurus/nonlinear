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
    folder_in(top, bytes, "é")
}

fn folder_in(top: &Path, bytes: usize, letter: &str) -> PathBuf {
    let mut path = fs::canonicalize(top).unwrap();
    loop {
        let left = bytes - path.as_os_str().len() - 1;
        // What is left after a part has to be enough for another.
        let part = if left > 200 { 100 } else { left };
        let size = letter.len();
        let (many, rest) = (letter.repeat(part / size), "a".repeat(part % size));
        path.push(many + &rest);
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
    assert!(said.contains(&format!("only {limit} fit")), "{said}");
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
    const MOST: usize = 411;
    let b = Bench::new();
    let top = TempDir::new().unwrap();
    let choose = |path: &Path| {
        fs::create_dir(path).unwrap();
        b.store
            .set_second_backup_folder(&owner_ctx(), Some(path), None)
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

/// A message shows 300 characters of a path, and what comes last is cut. So the
/// name of the file that it is about stands in the sentence.
#[test]
fn a_message_says_which_file_it_is_about_however_long_the_path_is() {
    let top = TempDir::new().unwrap();
    let dir = folder_in(top.path(), 450, "a");
    let store = open(&dir).unwrap();
    let made = store.back_up().unwrap().dir;
    drop(store);
    let names = |name: &str, said: &str| {
        assert!(said.contains(name), "{name}: {said}");
        assert!(said.contains('…'), "{name}: {said}");
        assert_eq!(said.lines().count(), 2, "{said}");
    };
    // Something else stands in the place of a file or folder for a while.
    let instead = |path: &Path, look: &dyn Fn() -> String| {
        let (aside, other) = (top.path().join("aside"), top.path().join("other"));
        let there = path.exists();
        if there {
            fs::rename(path, &aside).unwrap();
        }
        symlink(top.path().join("nowhere"), path).unwrap();
        let said = look();
        fs::rename(path, &other).unwrap();
        if there {
            fs::rename(&aside, path).unwrap();
        }
        said
    };
    for name in [
        "nonlinear.lock",
        "nonlinear.db",
        "nonlinear.db-wal",
        "nonlinear.db-shm",
        "nonlinear.db-journal",
    ] {
        let said = instead(&dir.join(name), &|| match open(&dir) {
            Err(e) => e.to_string(),
            Ok(_) => panic!("{name} was used"),
        });
        names(&format!("The file {name} "), &said);
    }
    let said = instead(&made.join("nonlinear.db"), &|| {
        let home = top.path().join("restored");
        restore_into(&made, &home).unwrap_err().to_string()
    });
    names("The database nonlinear.db ", &said);

    let store = open(&dir).unwrap();
    let save = || store.save_blob(&owner_ctx(), &b"abc"[..]);
    save().unwrap();
    for name in ["files", "files/tmp", "files/ba"] {
        let said = instead(&dir.join(name), &|| save().unwrap_err().to_string());
        names(&format!("\"{name}\""), &said);
    }
    let said = instead(&dir.join("backups"), &|| {
        store.snapshots().unwrap_err().to_string()
    });
    names("\"backups\"", &said);
}
