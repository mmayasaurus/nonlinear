//! What can only be seen from inside.
#![allow(clippy::unwrap_used)]

use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::sync::Arc;
use std::time::Instant;

use nonlinear_core::{Home, Store, SystemClock};
use sha2::{Digest, Sha256};
use tempfile::TempDir;

use super::{Copies, FOLDER, folder_name, hex};

#[test]
fn what_there_is_no_time_for_waits_for_the_next_start() {
    let dir = TempDir::new().unwrap();
    let home = Home::open(dir.path()).unwrap();
    let store = Store::open(home, Arc::new(SystemClock)).unwrap();
    let sha = hex(&Sha256::digest("words"));
    let folder = store.dir().join(FOLDER).join(folder_name(&sha, "a.txt"));
    let copy = folder.join("a.txt");
    fs::create_dir_all(&folder).unwrap();
    fs::write(&copy, "words").unwrap();
    fs::set_permissions(&copy, Permissions::from_mode(0o400)).unwrap();

    let copies = Copies::default();
    assert_eq!(copies.clear(&store, Some(Instant::now())), 1);
    assert!(copy.exists());
    assert_eq!(copies.clear(&store, None), 0);
    assert!(!store.dir().join(FOLDER).exists());
}
