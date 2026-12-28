//! A copy of a backup to look into: where it is made, that the backup stays as it is, and
//! what goes again when nobody looks any more.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeMap;
use std::fs;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use nonlinear_core::testing::{TestClock, owner_ctx};
use nonlinear_core::{CoreError, Home, NewIssue, Snapshot, Store, close_backup, kept_in_copies};
use tempfile::TempDir;

/// A data folder in a folder of its own, so that what is made beside it is easy to see.
struct Place {
    store: Store,
    data: PathBuf,
    // Last, so that the store closes first.
    top: TempDir,
}

fn open_in(top: &Path, name: &str) -> Store {
    let home = Home::open(&top.join(name)).unwrap();
    let store = Store::open(home, Arc::new(TestClock::new())).unwrap();
    store.start_worked().unwrap();
    store
}

fn place() -> Place {
    let top = TempDir::new().unwrap();
    let store = open_in(top.path(), "data");
    store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    Place {
        data: store.dir().to_owned(),
        store,
        top,
    }
}

fn issue(store: &Store, title: &str) -> String {
    let new = NewIssue {
        team: Some("TST".into()),
        title: title.into(),
        description: String::new(),
        kind: Some("feature".into()),
        area: None,
        priority: 0,
        project: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: Vec::new(),
        outside: false,
    };
    store.create_issue(&owner_ctx(), new, true).unwrap()
}

/// An issue with a file, and a backup of both.
fn backed_up(p: &Place) -> Snapshot {
    let id = issue(&p.store, "one");
    let (sha, _) = p.store.save_blob(&owner_ctx(), &b"in a file"[..]).unwrap();
    p.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    p.store.back_up().unwrap()
}

/// Every file below a folder, with what is in it.
fn all_in(folder: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let mut all = BTreeMap::new();
    let mut left = vec![folder.to_owned()];
    while let Some(next) = left.pop() {
        for entry in fs::read_dir(&next).unwrap() {
            let path = entry.unwrap().path();
            if fs::symlink_metadata(&path).unwrap().is_dir() {
                left.push(path);
            } else {
                all.insert(path.clone(), fs::read(&path).unwrap());
            }
        }
    }
    all
}

fn names(folder: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(folder)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

/// The folders beside the data folder.
fn beside(p: &Place) -> Vec<String> {
    let mut all = names(p.top.path());
    all.retain(|name| name != "data");
    all
}

#[test]
fn a_copy_to_look_into_is_made_beside_the_data_folder_and_the_backup_stays_as_it_is() {
    let p = place();
    let snapshot = backed_up(&p);
    let before = all_in(&p.data.join("backups"));
    assert_eq!(before.len(), 2, "the database and one file");

    let opened = p.store.open_backup(&snapshot.dir).unwrap();
    assert_eq!(opened.of, snapshot.at);
    assert_eq!(opened.folder.parent(), p.data.parent());
    let name = opened.folder.file_name().unwrap().to_str().unwrap();
    assert!(name.starts_with("Opened backup of Nonlinear "), "{name}");
    assert_eq!(beside(&p), [name]);
    assert_eq!(
        names(&opened.folder),
        [
            ".opened-by-nonlinear",
            "files",
            "nonlinear.db",
            "nonlinear.lock"
        ]
    );

    // Somebody looks into it, as the server does.
    let copy = open_in(p.top.path(), name);
    let found = copy.view_issue("TST-1").unwrap();
    assert_eq!(found.title, "one");
    let sha = &found.attachments[0].versions[0].sha;
    let kept = copy.blob_path(sha).unwrap();
    assert_eq!(fs::read(kept).unwrap(), b"in a file");
    drop(copy);

    assert_eq!(all_in(&p.data.join("backups")), before);
}

#[test]
fn only_a_backup_of_this_data_folder_is_opened() {
    let p = place();
    let snapshot = backed_up(&p);
    let other = place();
    let others = backed_up(&other);
    let inside = snapshot.dir.join("nonlinear.db");
    let twice = p
        .data
        .join("backups/../backups")
        .join(snapshot.dir.file_name().unwrap());
    for tried in [&others.dir, &p.data, &inside, &twice, Path::new("")] {
        let refused = p.store.open_backup(tried).unwrap_err();
        assert!(matches!(refused, CoreError::NotFound(_)), "{refused:?}");
        let words = refused.to_string();
        assert!(
            words.starts_with("That isn't one of the backups"),
            "{words}"
        );
    }
    assert_eq!(beside(&p), [] as [&str; 0]);
}

#[test]
fn closing_takes_away_everything_that_nonlinear_put_there() {
    let p = place();
    let snapshot = backed_up(&p);
    let opened = p.store.open_backup(&snapshot.dir).unwrap();
    let name = opened.folder.file_name().unwrap().to_str().unwrap();
    // Looking leaves a lock, and what SQLite keeps beside a database.
    let copy = open_in(p.top.path(), name);
    issue(&copy, "written by a test, to have a log");
    assert!(opened.folder.join("nonlinear.db-wal").exists());
    assert!(opened.folder.join("nonlinear.lock").exists());
    assert!(copy.close().is_some());
    assert_eq!(close_backup(&opened.folder).unwrap(), None);
    assert_eq!(beside(&p), [] as [&str; 0]);
}

#[test]
fn what_the_owner_put_there_stays_and_so_does_the_folder() {
    let p = place();
    let snapshot = backed_up(&p);
    let opened = p.store.open_backup(&snapshot.dir).unwrap();
    let copies = opened.folder.join("copies");
    fs::create_dir_all(copies.join("unpacked/deeper")).unwrap();
    fs::write(copies.join("unpacked/a.txt"), "mine").unwrap();
    fs::write(copies.join("unpacked/deeper/b.txt"), "mine too").unwrap();
    fs::write(copies.join(".DS_Store"), "the Mac's").unwrap();
    fs::write(opened.folder.join("notes.txt"), "beside it").unwrap();
    assert_eq!(kept_in_copies(&opened.folder), 2);

    let kept = close_backup(&opened.folder).unwrap().expect("it stays");
    assert_eq!(kept.folder, opened.folder);
    assert_eq!(kept.files, 2);
    assert_eq!(names(&opened.folder), ["copies", "notes.txt"]);
    assert_eq!(fs::read(copies.join("unpacked/a.txt")).unwrap(), b"mine");
    assert_eq!(
        fs::read(copies.join("unpacked/deeper/b.txt")).unwrap(),
        b"mine too"
    );
    // It is the owner's now, so nothing takes it for a copy of Nonlinear's again.
    assert_eq!(p.store.opened_backups(), [] as [PathBuf; 0]);
    let again = close_backup(&opened.folder).unwrap_err().to_string();
    assert!(
        again.contains("isn't a copy that Nonlinear made"),
        "{again}"
    );
    assert_eq!(names(&opened.folder), ["copies", "notes.txt"]);
}

#[test]
fn a_name_like_an_upgrade_copy_doesnt_make_a_file_ours() {
    let p = place();
    let snapshot = backed_up(&p);
    let opened = p.store.open_backup(&snapshot.dir).unwrap();
    let alike = [
        "before-upgrade-1-2.db",
        "before-upgrade-1.db",
        "before-upgrade-1.db.txt",
        "before-upgrade-2026-01.db",
        "before-upgrade-notes.txt",
        "before-upgrade-x.db",
        "before-upgrade.partial",
    ];
    for name in alike {
        fs::write(opened.folder.join(name), "mine").unwrap();
    }
    let counted = nonlinear_core::others_in_copy(&opened.folder);
    let stayed = close_backup(&opened.folder).unwrap().expect("it stays");
    assert_eq!(names(&opened.folder), alike);
    assert_eq!((counted, stayed.others), (alike.len(), alike.len()));
}

#[test]
fn nothing_but_a_copy_that_was_made_to_look_into_is_ever_taken_away() {
    let p = place();
    let snapshot = backed_up(&p);
    let whole = all_in(&p.data);

    // The data folder itself, and a backup.
    for folder in [&p.data, &snapshot.dir] {
        let refused = close_backup(folder).unwrap_err().to_string();
        assert!(
            refused.contains("isn't a copy that Nonlinear made"),
            "{refused}"
        );
    }
    // A data folder that somebody gave such a name, and one with the note in it.
    let named = p.top.path().join("Opened backup of Nonlinear 0123abcd");
    let noted = p.top.path().join("noted");
    for folder in [&named, &noted] {
        fs::create_dir(folder).unwrap();
        fs::write(folder.join("nonlinear.db"), "somebody's").unwrap();
    }
    let opened = p.store.open_backup(&snapshot.dir).unwrap();
    fs::copy(
        opened.folder.join(".opened-by-nonlinear"),
        noted.join(".opened-by-nonlinear"),
    )
    .unwrap();
    for folder in [&named, &noted] {
        let refused = close_backup(folder).unwrap_err().to_string();
        assert!(
            refused.contains("isn't a copy that Nonlinear made"),
            "{refused}"
        );
        assert_eq!(
            fs::read(folder.join("nonlinear.db")).unwrap(),
            b"somebody's"
        );
    }
    // A link to a copy is no copy.
    let link = p.top.path().join("Opened backup of Nonlinear 89abcdef");
    symlink(&opened.folder, &link).unwrap();
    assert!(close_backup(&link).is_err());
    assert!(opened.folder.join("nonlinear.db").exists());

    assert_eq!(all_in(&p.data), whole);
}

#[test]
fn a_link_in_a_copy_is_never_followed() {
    let p = place();
    let snapshot = backed_up(&p);
    let opened = p.store.open_backup(&snapshot.dir).unwrap();
    // Somebody puts the files of the data folder itself in the place of the copy's.
    let files = opened.folder.join("files");
    let aside = p.top.path().join("aside");
    fs::rename(&files, &aside).unwrap();
    symlink(p.data.join("files"), &files).unwrap();
    let whole = all_in(&p.data);

    let kept = close_backup(&opened.folder).unwrap().expect("it stays");
    assert_eq!(kept.files, 0);
    assert_eq!(names(&opened.folder), ["files"]);
    assert_eq!(all_in(&p.data), whole);
}

#[test]
fn a_copy_that_was_left_is_found_by_the_data_folder_it_is_from() {
    let top = TempDir::new().unwrap();
    let mut made = Vec::new();
    for name in ["one", "two"] {
        let store = open_in(top.path(), name);
        store.add_team(&owner_ctx(), "TST", "Test").unwrap();
        issue(&store, name);
        let snapshot = store.back_up().unwrap();
        let opened = store.open_backup(&snapshot.dir).unwrap();
        assert_eq!(store.opened_backups(), std::slice::from_ref(&opened.folder));
        made.push((store, opened.folder));
    }
    for (store, folder) in &made {
        assert_eq!(store.opened_backups(), std::slice::from_ref(folder));
    }
    // Another data folder in the place of the first one has it too: the copy is still
    // Nonlinear's, and nobody else would ever take it away.
    let (one, folder) = made.remove(0);
    drop(one);
    fs::rename(top.path().join("one"), top.path().join("one before")).unwrap();
    let new = open_in(top.path(), "one");
    assert_eq!(new.opened_backups(), [folder]);
}

/// While it is made it has another name, and the note is the first thing in it.
#[test]
fn a_copy_that_changed_after_it_was_made_stays() {
    let p = place();
    let snapshot = backed_up(&p);
    let opened = p.store.open_backup(&snapshot.dir).unwrap();
    let above = p.data.parent().unwrap();
    let cut_off = above.join(".restoring-0123abcd");
    fs::rename(&opened.folder, &cut_off).unwrap();
    // Half of what belongs in it.
    fs::remove_dir_all(cut_off.join("files")).unwrap();
    let database = fs::read(cut_off.join("nonlinear.db")).unwrap();
    fs::write(
        cut_off.join("nonlinear.db"),
        &database[..database.len() / 2],
    )
    .unwrap();
    assert_eq!(p.store.opened_backups(), std::slice::from_ref(&cut_off));
    assert!(close_backup(&cut_off).unwrap().is_some());
    assert_eq!(
        fs::read(cut_off.join("nonlinear.db")).unwrap(),
        &database[..database.len() / 2]
    );

    // A folder with such a name and no note is somebody's, such as the data folder from
    // before in the moment after Nonlinear went back to a backup.
    let cut_off = above.join(".restoring-12345678");
    fs::create_dir(&cut_off).unwrap();
    fs::write(cut_off.join("nonlinear.db"), "somebody's").unwrap();
    assert_eq!(p.store.opened_backups(), [] as [PathBuf; 0]);
    assert!(close_backup(&cut_off).is_err());
    assert_eq!(
        fs::read(cut_off.join("nonlinear.db")).unwrap(),
        b"somebody's"
    );
}

#[test]
fn closing_preserves_replacements_and_unrecorded_files() {
    let p = place();
    let snapshot = backed_up(&p);
    let folder = p.store.open_backup(&snapshot.dir).unwrap().folder;
    let saved = all_in(&folder.join("files")).into_keys().next().unwrap();
    let files = [
        saved,
        folder.join("files/tmp/save-one"),
        folder.join("nonlinear.db"),
        folder.join("nonlinear.lock"),
        folder.join("nonlinear.db-journal"),
        folder.join("nonlinear.db-wal"),
        folder.join("nonlinear.db-shm"),
    ];
    for path in &files {
        fs::write(path, "mine").unwrap();
    }
    let stayed = close_backup(&folder).unwrap().unwrap();
    assert_eq!(stayed.others, files.len());
    for path in files {
        assert_eq!(fs::read(&path).unwrap(), b"mine", "{path:?}");
    }
}

#[test]
fn closing_does_not_adopt_a_change_made_while_the_copy_was_open() {
    use std::io::Write;
    let p = place();
    let snapshot = backed_up(&p);
    let folder = p.store.open_backup(&snapshot.dir).unwrap().folder;
    let copy = open_in(p.top.path(), folder.file_name().unwrap().to_str().unwrap());
    let db = folder.join("nonlinear.db");
    fs::OpenOptions::new()
        .append(true)
        .open(&db)
        .unwrap()
        .write_all(b"mine")
        .unwrap();
    drop(copy.close());
    close_backup(&folder).unwrap();
    assert!(fs::read(db).unwrap().ends_with(b"mine"));
}

#[test]
fn a_hard_stop_while_looking_leaves_no_sqlite_files() {
    const LOOK: &str = "OPENED_FOR_TEST";
    if let Some(folder) = std::env::var_os(LOOK).map(PathBuf::from) {
        let _copy = open_in(
            folder.parent().unwrap(),
            folder.file_name().unwrap().to_str().unwrap(),
        );
        assert!(folder.join("nonlinear.db-wal").is_file());
        assert!(folder.join("nonlinear.db-shm").is_file());
        // Leave SQLite no chance to tidy up.
        std::process::exit(0);
    }
    let p = place();
    let snapshot = backed_up(&p);
    for changed in [false, true] {
        let folder = p.store.open_backup(&snapshot.dir).unwrap().folder;
        let status = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "a_hard_stop_while_looking_leaves_no_sqlite_files",
            ])
            .env(LOOK, &folder)
            .status()
            .unwrap();
        assert!(status.success());
        assert!(folder.join("nonlinear.db-wal").exists());
        if changed {
            for name in ["nonlinear.db-wal", "nonlinear.db-shm"] {
                fs::write(folder.join(name), "mine").unwrap();
            }
            assert_eq!(close_backup(&folder).unwrap().unwrap().others, 2);
            for name in ["nonlinear.db-wal", "nonlinear.db-shm"] {
                assert_eq!(fs::read(folder.join(name)).unwrap(), b"mine");
            }
        } else {
            assert_eq!(close_backup(&folder).unwrap(), None);
            assert!(!folder.exists());
        }
    }
}

#[test]
fn reconnecting_a_disk_does_not_change_file_marks() {
    let p = place();
    let folder = p.store.open_backup(&backed_up(&p).dir).unwrap().folder;
    let path = folder.join(".opened-by-nonlinear");
    let mut note: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    for mark in note["made"].as_object_mut().unwrap().values_mut() {
        // Earlier notes began each mark with the disk number.
        if mark.as_array().unwrap().len() == 7 {
            mark[0] = serde_json::json!(12345);
        }
    }
    fs::write(path, note.to_string()).unwrap();
    assert_eq!(close_backup(&folder).unwrap(), None);
}
