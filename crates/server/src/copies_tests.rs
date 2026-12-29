//! What can only be seen from inside.
#![allow(clippy::unwrap_used)]

use std::cell::Cell;
use std::collections::BTreeSet;
use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use nonlinear_core::{Home, Store, SystemClock};
use sha2::{Digest, Sha256};
use tempfile::TempDir;

use super::{
    Copies, FOLDER, Left, PIECE, UNFINISHED, When, as_made, folder_name, hash_of, hex, is_the_same,
    take_away, take_away_others,
};

/// A data folder with a copy in it, as a hard end leaves it.
fn left_behind(name: &str, words: &str) -> (Store, PathBuf, TempDir) {
    let dir = TempDir::new().unwrap();
    let home = Home::open(&dir.path().join("data")).unwrap();
    let store = Store::open(home, Arc::new(SystemClock)).unwrap();
    let sha = hex(&Sha256::digest(words));
    let folder = store.dir().join(FOLDER).join(folder_name(&sha, name));
    let copy = folder.join(name);
    fs::create_dir_all(&folder).unwrap();
    fs::write(&copy, words).unwrap();
    lock(&copy);
    (store, copy, dir)
}

fn lock(copy: &Path) {
    fs::set_permissions(copy, Permissions::from_mode(0o400)).unwrap();
}

fn name_of_folder(copy: &Path) -> &str {
    copy.parent()
        .unwrap()
        .file_name()
        .unwrap()
        .to_str()
        .unwrap()
}

/// At the stop, with as much time as it needs.
fn at_leisure() -> When {
    When::Stop {
        until: Instant::now() + Duration::from_secs(60),
    }
}

#[test]
fn what_there_is_no_time_for_waits_for_the_next_start() {
    let (store, copy, _dir) = left_behind("a.txt", "words");
    let copies = Copies::default();
    let until = Instant::now();
    assert!(!copies.clear(&store, When::Stop { until }).all_seen);
    assert!(copy.exists());
    // The start goes on with it, unless the server is already asked to stop.
    let stopping = Copies::default();
    stopping.give_way();
    assert!(!stopping.clear(&store, When::Start).all_seen);
    assert!(copy.exists());
    let nothing = Left {
        things: 0,
        all_seen: true,
    };
    assert_eq!(copies.clear(&store, When::Start), nothing);
    assert!(!store.dir().join(FOLDER).exists());
}

#[test]
fn a_pause_leaves_copies_after_emptying() {
    let (store, copy, _dir) = left_behind("one.txt", "words");
    let app = crate::App::new(Arc::new(store), 1, crate::Settings::default()).unwrap();
    app.stop_chats().unwrap();
    let _ = app.copies.take_away_removed(&app.store, &BTreeSet::new());
    assert!(copy.is_file());
}

/// Reading can take long, and the data folder can be moved meanwhile.
#[test]
fn in_a_folder_that_came_in_the_place_of_the_data_folder_nothing_is_taken_away() {
    let (store, copy, dir) = left_behind("a.txt", "words");
    let copies = Copies::default();
    fs::rename(store.dir(), dir.path().join("moved")).unwrap();
    // Somebody else's, and it looks just the same.
    let top = store.dir().join(FOLDER);
    let unfinished = top.join(format!("{UNFINISHED}{}", name_of_folder(&copy)));
    for folder in [copy.parent().unwrap(), &unfinished] {
        fs::create_dir_all(folder).unwrap();
        fs::write(folder.join("a.txt"), "words").unwrap();
        lock(&folder.join("a.txt"));
    }
    for when in [When::Start, at_leisure()] {
        let left = copies.clear(&store, when);
        assert!(copy.exists());
        assert!(unfinished.join("a.txt").exists());
        // So nothing is said about what stays there.
        assert!(!left.all_seen);
    }
    // Nor when something was removed for good, also if it was still in its place when somebody
    // looked up what is attached.
    let nothing = BTreeSet::new();
    take_away_others(&store, &mut copies.given(), &nothing, &nothing);
    assert!(copy.exists() && unfinished.join("a.txt").exists());
    fs::rename(&top, dir.path().join("aside")).unwrap();
    fs::create_dir(&top).unwrap();
    copies.clear(&store, at_leisure());
    assert!(top.exists());
}

#[test]
fn a_large_file_is_only_read_for_as_long_as_there_is_time() {
    let (_store, copy, _dir) = left_behind("a.bin", &"a".repeat(3 * PIECE));
    let asked = Cell::new(0);
    let goes_on = |times| {
        asked.set(asked.get() + 1);
        asked.get() <= times
    };
    // Three pieces, and once more to see that this was the last one.
    assert!(hash_of(&copy, &|| goes_on(3)).unwrap().is_none());
    asked.set(0);
    assert!(hash_of(&copy, &|| goes_on(4)).unwrap().is_some());
}

#[test]
fn a_copy_that_was_given_to_somebody_since_the_start_is_not_tidied_up() {
    let (store, copy, _dir) = left_behind("a.txt", "words");
    let copies = Copies::default();
    // It was there from before, and somebody asked for just that one before its turn came.
    let given = as_made(None, &copy, name_of_folder(&copy), &|| true).unwrap();
    copies.given().insert(name_of_folder(&copy).into(), given);
    let left = copies.clear(&store, When::Start);
    assert!(copy.exists());
    // It isn't something that the owner has left there either.
    assert_eq!(left.things, 0);
    assert_eq!(copies.clear(&store, at_leisure()).things, 0);
    assert!(!copy.exists());
}

#[test]
fn what_is_saved_while_a_copy_is_looked_at_stays() {
    let (_store, copy, _dir) = left_behind("a.txt", "words");
    let look = || as_made(None, &copy, name_of_folder(&copy), &|| true).unwrap();
    // Written into it, to the same length, and locked again.
    let before = look();
    fs::set_permissions(&copy, Permissions::from_mode(0o600)).unwrap();
    fs::write(&copy, "WORDS").unwrap();
    lock(&copy);
    take_away(&copy, &before);
    assert_eq!(fs::read(&copy).unwrap(), b"WORDS");

    // Another file in its place, as many editors save.
    fs::set_permissions(&copy, Permissions::from_mode(0o600)).unwrap();
    fs::write(&copy, "words").unwrap();
    lock(&copy);
    let before = look();
    let new = copy.with_file_name("new");
    fs::write(&new, "words").unwrap();
    lock(&new);
    fs::rename(&new, &copy).unwrap();
    take_away(&copy, &before);
    assert!(copy.exists());

    // Nothing came in between.
    take_away(&copy, &look());
    assert!(!copy.exists());
}

#[test]
fn a_disk_that_keeps_only_whole_seconds_does_not_say_that_a_copy_is_the_same() {
    let fine = [7, 5, 1_700_000_000, 0, 1_700_000_000, 123];
    assert!(is_the_same(Some(fine), fine));
    assert!(!is_the_same(None, fine));
    // It can have changed later in the second that it was made in.
    let whole = [7, 5, 1_700_000_000, 0, 1_700_000_000, 0];
    assert!(!is_the_same(Some(whole), whole));
}
