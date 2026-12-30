//! What has to be so before a key is sent anywhere.
#![allow(clippy::unwrap_used)]

use std::cell::RefCell;
use std::fs;
use std::os::unix::fs::symlink;
use std::path::Path;

use nonlinear_wire::{FolderId, Health, NoServer, SERVER_FILE, ServerFile, hex};
use tempfile::TempDir;

/// A data folder with a server's file in it, as if one ran there.
fn data_folder() -> (TempDir, ServerFile) {
    let dir = TempDir::new().unwrap();
    fs::write(dir.path().join("nonlinear.lock"), "").unwrap();
    let file = ServerFile {
        port: 4321,
        pid: 1,
        folder: FolderId::of(dir.path()).unwrap(),
        secret: hex(&[7; 32]),
    };
    write(dir.path(), &file);
    (dir, file)
}

fn write(dir: &Path, file: &ServerFile) {
    fs::write(dir.join(SERVER_FILE), serde_json::to_vec(file).unwrap()).unwrap();
}

/// What a server that knows this file says to a challenge.
fn answer(file: &ServerFile, challenge: &str) -> Option<String> {
    let health = Health {
        name: "nonlinear".into(),
        version: "0.1.0".into(),
        pid: Some(file.pid),
        proof: file.proof(challenge),
    };
    Some(serde_json::to_string(&health).unwrap())
}

fn never(_: u16, _: &str) -> Option<String> {
    panic!("nobody may be asked");
}

#[test]
fn the_server_that_wrote_the_file_is_found() {
    let (dir, file) = data_folder();
    let asked = RefCell::new(Vec::new());
    for _ in 0..2 {
        let found = ServerFile::find(dir.path(), |port, challenge| {
            asked.borrow_mut().push((port, challenge.to_owned()));
            answer(&file, challenge)
        });
        assert_eq!(found.unwrap(), file);
    }
    let asked = asked.into_inner();
    assert_eq!((asked.len(), asked[0].0), (2, 4321));
    assert_eq!(asked[0].1.len(), 64);
    // An old proof would do for a challenge that comes twice.
    assert_ne!(asked[0].1, asked[1].1);
}

#[test]
fn nobody_is_asked_unless_the_file_is_about_this_folder() {
    let empty = TempDir::new().unwrap();
    let nothing = ServerFile::find(empty.path(), never);
    assert!(matches!(nothing, Err(NoServer::NotRunning)), "{nothing:?}");

    // A copy of a folder has the original's file.
    let (dir, file) = data_folder();
    let (copy, _) = data_folder();
    write(copy.path(), &file);
    let about = ServerFile::find(copy.path(), never);
    assert!(matches!(about, Err(NoServer::NotRunning)), "{about:?}");

    // A link could lead to the original's too.
    let linked = TempDir::new().unwrap();
    symlink(
        dir.path().join(SERVER_FILE),
        linked.path().join(SERVER_FILE),
    )
    .unwrap();
    let link = ServerFile::find(linked.path(), never);
    assert!(matches!(link, Err(NoServer::NotRunning)), "{link:?}");

    fs::write(dir.path().join(SERVER_FILE), "{").unwrap();
    let broken = ServerFile::find(dir.path(), never);
    assert!(matches!(broken, Err(NoServer::NotRunning)), "{broken:?}");
}

#[test]
fn a_lock_in_two_folders_is_said_in_words_and_nobody_is_asked() {
    let (dir, _) = data_folder();
    let other = TempDir::new().unwrap();
    let lock = dir.path().join("nonlinear.lock");
    fs::hard_link(&lock, other.path().join("nonlinear.lock")).unwrap();
    let Err(NoServer::Unclear(why)) = ServerFile::find(dir.path(), never) else {
        panic!("nobody can tell which folder is meant");
    };
    assert!(why.contains("is shared by multiple folders"), "{why}");
}

#[test]
fn whoever_cannot_prove_it_is_not_the_server() {
    let (dir, file) = data_folder();
    let other = ServerFile {
        secret: hex(&[8; 32]),
        ..file.clone()
    };
    let old = hex(&[9; 32]);
    type Answer<'a> = &'a dyn Fn(&str) -> Option<String>;
    let answers: [Answer; 5] = [
        &|_| None,
        &|_| Some("<html>".into()),
        &|_| Some(r#"{"name":"nonlinear","version":"0.1.0","pid":1}"#.into()),
        &|challenge| answer(&other, challenge),
        &|_| answer(&file, &old),
    ];
    for (at, one) in answers.iter().enumerate() {
        let found = ServerFile::find(dir.path(), |_, challenge| one(challenge));
        assert!(
            matches!(found, Err(NoServer::NotRunning)),
            "{at}: {found:?}"
        );
    }
}
