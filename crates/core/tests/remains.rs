//! What a data folder still says about a database that is gone. The app goes by it: it never
//! begins an empty one where there was another.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::{self, Permissions};
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::Path;

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Home, Remains, what_remains};
use tempfile::TempDir;

const DATABASE: [&str; 3] = ["nonlinear.db", "nonlinear.db-wal", "nonlinear.db-shm"];

/// The folder of a Nonlinear that ran for a while, without its database.
fn used() -> (TempDir, Bench) {
    let bench = Bench::new();
    for what in ["one", "two", "two"] {
        let mut from = what.as_bytes();
        bench.store.save_blob(&owner_ctx(), &mut from).unwrap();
    }
    for _ in 0..3 {
        bench.store.back_up().unwrap();
        bench.clock.advance(60_000);
    }
    let folder = TempDir::new().unwrap();
    copy(bench.dir.path(), folder.path());
    for name in DATABASE {
        fs::remove_file(folder.path().join(name)).unwrap();
    }
    (folder, bench)
}

fn copy(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let to = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy(&entry.path(), &to);
        } else {
            fs::copy(entry.path(), to).unwrap();
        }
    }
}

#[test]
fn it_counts_the_files_and_the_backups_and_knows_the_newest() {
    let (folder, bench) = used();
    // Somebody's own among them isn't one of them.
    let of_them = fs::read_dir(folder.path().join("files")).unwrap();
    let mut of_them = of_them.map(|entry| entry.unwrap());
    let one = of_them.find(|entry| entry.file_name().len() == 2).unwrap();
    fs::write(one.path().join("notes.txt"), "mine").unwrap();
    let there = what_remains(folder.path());
    // The same content is kept once.
    assert_eq!((there.files, there.backups), (2, 3));
    let newest = there.newest_backup.unwrap();
    let all = bench.store.snapshots().unwrap();
    assert_eq!(newest.at, all.iter().map(|one| one.at).max().unwrap());
    assert!(newest.dir.join("nonlinear.db").is_file());
    assert!(there.is_something);
    // Looking changes nothing.
    assert_eq!(what_remains(folder.path()).files, 2);
    assert!(!folder.path().join("nonlinear.db").exists());
}

/// A first start that was cut off, or refused, leaves no more than this. Nobody may be told then
/// that something is gone.
#[test]
fn what_a_first_start_leaves_is_nothing() {
    let dir = TempDir::new().unwrap();
    let folder = dir.path().join("data");
    assert_eq!(what_remains(&folder), Remains::default());
    assert!(!folder.exists());
    drop(Home::open(&folder).unwrap());
    fs::write(folder.join("nonlinear.db"), "").unwrap();
    fs::write(folder.join("nonlinear.db-journal"), "some").unwrap();
    fs::write(folder.join(".DS_Store"), "of the Mac").unwrap();
    // Somebody's own, in a folder that Nonlinear was never in.
    fs::write(folder.join("notes.txt"), "mine").unwrap();
    for made in ["files", "backups", "before-start"] {
        fs::create_dir(folder.join(made)).unwrap();
        fs::write(folder.join(made).join(".DS_Store"), "of the Mac").unwrap();
    }
    assert_eq!(what_remains(&folder), Remains::default());
}

/// Each of these is made only once there is a database.
#[test]
fn whatever_nonlinear_left_is_something() {
    let left = |name: &str, make: &dyn Fn(&Path)| {
        let folder = TempDir::new().unwrap();
        let path = folder.path().join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        make(&path);
        let there = what_remains(folder.path());
        assert!(there.is_something, "{name}: {there:?}");
        there
    };
    let a_file: &dyn Fn(&Path) = &|path| fs::write(path, "x").unwrap();
    left("server.json", a_file);
    // Not counted, because it isn't a backup, and still a sign of one.
    let there = left("backups/something", a_file);
    assert_eq!((there.backups, there.newest_backup), (0, None));
    left("files/ab/something", a_file);
    left("before-start/1/nonlinear.db", a_file);
    // Nobody can say what is behind a link, or in a folder that can't be read.
    left("backups", &|path| symlink("/nowhere", path).unwrap());
    let folder = TempDir::new().unwrap();
    let closed = folder.path().join("files");
    fs::create_dir(&closed).unwrap();
    fs::set_permissions(&closed, Permissions::from_mode(0o000)).unwrap();
    let there = what_remains(folder.path());
    fs::set_permissions(&closed, Permissions::from_mode(0o700)).unwrap();
    assert!(there.is_something, "{there:?}");
}
