use std::fs::{self, Permissions};
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};

use tempfile::TempDir;

use super::{HAD_ONE, Note, OFFERED, had_one_in};

fn note_in(folder: PathBuf) -> Note {
    Note::in_the_settings(Some(folder), HAD_ONE)
}

#[test]
fn it_says_so_from_then_on_and_in_every_later_start() {
    let dir = TempDir::new().unwrap();
    // The app has no settings folder yet at its first start.
    let settings = dir.path().join("Library/Application Support/app");
    let note = note_in(settings.clone());
    assert!(!note.says_so());
    // Asking makes nothing.
    assert!(!settings.exists());
    note.keep(&had_one_in(Path::new("/where/it is"))).unwrap();
    assert!(note.says_so());
    assert!(note_in(settings.clone()).says_so());
    // Whoever finds it can read what it is for.
    let text = fs::read_to_string(settings.join(HAD_ONE)).unwrap();
    assert!(text.contains("\n/where/it is\n"), "{text}");
    // It stays as it is, and nothing lies beside it.
    note.keep(&had_one_in(Path::new("/elsewhere"))).unwrap();
    assert_eq!(fs::read_to_string(settings.join(HAD_ONE)).unwrap(), text);
    assert_eq!(fs::read_dir(&settings).unwrap().count(), 1);
}

#[test]
fn a_note_that_cant_be_read_says_yes() {
    let with = |make: &dyn Fn(&Path)| {
        let dir = TempDir::new().unwrap();
        make(&dir.path().join(HAD_ONE));
        let note = note_in(dir.path().to_owned());
        assert!(note.says_so());
        // And it isn't made anew: whatever it is, it may be somebody's.
        note.keep(&had_one_in(Path::new("/data"))).unwrap();
    };
    with(&|path| fs::write(path, "").unwrap());
    with(&|path| fs::write(path, [0xff, 0xfe, 0]).unwrap());
    with(&|path| fs::create_dir(path).unwrap());
    with(&|path| symlink("/nowhere", path).unwrap());
    with(&|path| {
        fs::write(path, "x").unwrap();
        fs::set_permissions(path, Permissions::from_mode(0o000)).unwrap();
    });
    // Nobody may look into the folder, or there is none that could be looked into.
    let dir = TempDir::new().unwrap();
    let closed = dir.path().join("closed");
    fs::create_dir(&closed).unwrap();
    fs::set_permissions(&closed, Permissions::from_mode(0o000)).unwrap();
    let said = note_in(closed.clone()).says_so();
    fs::set_permissions(&closed, Permissions::from_mode(0o700)).unwrap();
    assert!(said);
    fs::write(dir.path().join("file"), "").unwrap();
    assert!(note_in(dir.path().join("file")).says_so());
    assert!(Note::in_the_settings(None, HAD_ONE).says_so());
}

/// The start goes on without one, and says so in the log.
#[test]
fn one_that_cant_be_kept_is_an_error() {
    let dir = TempDir::new().unwrap();
    let locked = dir.path().join("locked");
    fs::create_dir(&locked).unwrap();
    fs::set_permissions(&locked, Permissions::from_mode(0o500)).unwrap();
    let note = note_in(locked.join("app"));
    let kept = note.keep(&had_one_in(Path::new("/data")));
    assert!(kept.is_err());
    assert!(!note.says_so());
}

/// Then nothing says that there was a database, although the answer is yes to be on the safe side.
#[test]
fn without_a_place_for_it_nothing_is_kept_and_somebody_is_told() {
    let note = Note::in_the_settings(None, HAD_ONE);
    assert!(note.keep(&had_one_in(Path::new("/data"))).is_err());
    assert!(note.says_so());
}

#[test]
fn one_note_says_nothing_about_the_other() {
    let dir = TempDir::new().unwrap();
    let note = |name| Note::in_the_settings(Some(dir.path().to_owned()), name);
    note(OFFERED).keep("Asked once.\n").unwrap();
    assert!(note(OFFERED).says_so());
    assert!(!note(HAD_ONE).says_so());
}
