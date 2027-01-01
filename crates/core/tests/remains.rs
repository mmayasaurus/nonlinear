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
    let issue = bench.issue("work");
    for what in ["one", "two", "two"] {
        let mut from = what.as_bytes();
        let (sha, _) = bench.store.save_blob(&owner_ctx(), &mut from).unwrap();
        let name = "notes.txt";
        bench
            .store
            .attach(&owner_ctx(), &issue, name, &sha)
            .unwrap();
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
    // They are named, so that nobody puts another database beside them, and say nothing else.
    let of_a_database = ["nonlinear.db", "nonlinear.db-journal"];
    for name in of_a_database {
        fs::write(folder.join(name), "some").unwrap();
    }
    fs::write(folder.join(".DS_Store"), "of the Mac").unwrap();
    // Somebody's own, in a folder that Nonlinear was never in.
    fs::write(folder.join("notes.txt"), "mine").unwrap();
    for made in [
        "files",
        "backups",
        "before-start",
        "copies",
        "engines",
        "scratch",
    ] {
        fs::create_dir(folder.join(made)).unwrap();
        fs::write(folder.join(made).join(".DS_Store"), "of the Mac").unwrap();
    }
    let nothing = Remains {
        of_a_database: of_a_database.map(Into::into).into(),
        something_is_called_files: true,
        ..Remains::default()
    };
    assert_eq!(what_remains(&folder), nothing);
}

/// A backup puts the attached files into a folder beside it. The database that comes back from there
/// needs them, and they may be gone from their own place.
#[test]
fn it_knows_which_files_only_the_backups_have() {
    let (folder, _bench) = used();
    let files = folder.path().join("files");
    let seen = || {
        let there = what_remains(folder.path());
        assert!(!there.cant_look_into_files);
        let is_in_the_way = there.something_is_called_files;
        (there.files, is_in_the_way, there.only_in_backups)
    };
    assert_eq!(seen(), (2, true, 0));
    let mut all = fs::read_dir(&files).unwrap().map(|one| one.unwrap());
    let one = all.find(|entry| entry.file_name().len() == 2).unwrap();
    fs::remove_dir_all(one.path()).unwrap();
    assert_eq!(seen(), (1, true, 1));
    fs::remove_dir_all(&files).unwrap();
    assert_eq!(seen(), (0, false, 2));
    // Such as somebody makes it who has taken out what was in it.
    fs::create_dir(&files).unwrap();
    assert_eq!(seen(), (0, true, 2));
    fs::remove_dir(&files).unwrap();
    // Nothing is in one of these, and still it has the name.
    symlink("/nowhere", &files).unwrap();
    assert_eq!(seen(), (0, true, 2));
    fs::remove_file(&files).unwrap();
    fs::write(&files, "an alias").unwrap();
    assert_eq!(seen(), (0, true, 2));
}

/// A folder that can't be read isn't an empty one. There can be files in it that no backup has.
#[test]
fn it_says_so_if_nobody_may_look_into_the_attached_files() {
    let (folder, _bench) = used();
    let files = folder.path().join("files");
    let mut all = fs::read_dir(&files).unwrap().map(|one| one.unwrap());
    let one = all.find(|entry| entry.file_name().len() == 2).unwrap();
    for closed in [files.clone(), one.path()] {
        fs::set_permissions(&closed, Permissions::from_mode(0o000)).unwrap();
        let there = what_remains(folder.path());
        fs::set_permissions(&closed, Permissions::from_mode(0o700)).unwrap();
        assert!(there.cant_look_into_files, "{closed:?}: {there:?}");
        assert_eq!((there.files, there.only_in_backups), (0, 0), "{closed:?}");
        assert!(there.something_is_called_files && there.is_something);
    }
    assert!(!what_remains(folder.path()).cant_look_into_files);
}

/// The one from the newest version is the one to go back to, and of two from the same version the
/// later one.
#[test]
fn it_knows_the_newest_copy_from_before_an_upgrade() {
    let folder = TempDir::new().unwrap();
    let newest = |made: &[&str]| {
        for name in made {
            fs::write(folder.path().join(name), "x").unwrap();
        }
        what_remains(folder.path()).before_upgrade
    };
    assert_eq!(newest(&[]), None);
    let first = newest(&["before-upgrade-2.db", "before-upgrade-1-3.db"]);
    assert_eq!(first.as_deref(), Some("before-upgrade-2.db"));
    let more = ["before-upgrade-10.db", "before-upgrade-10-2.db"];
    assert_eq!(newest(&more).as_deref(), Some("before-upgrade-10-2.db"));
    // Somebody's own, with a name that is only like it.
    let own = ["before-upgrade-11 copy.db", "before-upgrade-x.db"];
    assert_eq!(newest(&own).as_deref(), Some("before-upgrade-10-2.db"));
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
    left(nonlinear_wire::SERVER_FILE, a_file);
    // The keys of the agents, of the owner and of whoever only reads. A new one would write its own
    // in their place.
    for keys in ["keys.json", "owner.key", "read.key"] {
        left(keys, a_file);
    }
    // For other programs, and there may be something in it that somebody changed.
    left("copies/ab/letter.txt", a_file);
    // A whole database, from before an upgrade, and one that was cut off while it was made.
    let there = left("before-upgrade-1.db", a_file);
    assert_eq!(there.before_upgrade.as_deref(), Some("before-upgrade-1.db"));
    let there = left("before-upgrade.partial", a_file);
    assert_eq!(there.before_upgrade, None);
    // Not counted, because it isn't a backup, and still a sign of one.
    let there = left("backups/something", a_file);
    assert_eq!((there.backups, there.newest_backup), (0, None));
    left("files/ab/something", a_file);
    left("before-start/1/nonlinear.db", a_file);
    // The folder that the program of a chat runs in. A chat is only ever in a database.
    left("chats/12", &|path| fs::create_dir(path).unwrap());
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
