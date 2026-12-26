//! What can only be seen from inside.
#![allow(clippy::unwrap_used)]

use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use nonlinear_core::{Home, Store, SystemClock};
use sha2::{Digest, Sha256};
use tempfile::TempDir;

use super::{Copies, FOLDER, Known, as_made, folder_name, hex, take_away};

/// A data folder with a copy in it, as a hard end leaves it.
fn left_behind(name: &str, words: &str) -> (Store, PathBuf, TempDir) {
    let dir = TempDir::new().unwrap();
    let home = Home::open(dir.path()).unwrap();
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

#[test]
fn what_there_is_no_time_for_waits_for_the_next_start() {
    let (store, copy, _dir) = left_behind("a.txt", "words");
    let copies = Copies::default();
    assert_eq!(copies.clear(&store, Some(Instant::now())), 1);
    assert!(copy.exists());
    assert_eq!(copies.clear(&store, None), 0);
    assert!(!store.dir().join(FOLDER).exists());
}

#[test]
fn what_is_saved_while_a_copy_is_looked_at_stays() {
    let (_store, copy, _dir) = left_behind("a.txt", "words");
    let folder = copy.parent().unwrap().file_name().unwrap();
    let look = || as_made(&mut Known::new(), &copy, folder.to_str().unwrap()).unwrap();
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
