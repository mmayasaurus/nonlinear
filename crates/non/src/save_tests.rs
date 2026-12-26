use std::fs;
use std::io::{self, Read};
use std::os::unix::fs::{MetadataExt, symlink};
use std::path::Path;

use nonlinear_wire::hex;
use sha2::{Digest, Sha256};
use tempfile::TempDir;

use super::{must_be_free, save};

fn sha(content: &[u8]) -> String {
    hex(&Sha256::digest(content))
}

fn names(folder: &Path) -> Vec<String> {
    let entries = fs::read_dir(folder).unwrap();
    let mut names: Vec<String> = entries
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

#[test]
fn a_copy_is_whole_and_for_nobody_else() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("a copy");
    let content = vec![7; 200_000];
    save(&mut &content[..], &sha(&content), &path)
        .unwrap()
        .unwrap();
    assert!(fs::read(&path).unwrap() == content);
    let found = fs::metadata(&path).unwrap();
    assert_eq!((found.mode() & 0o7777, found.nlink()), (0o600, 1));
    assert_eq!(names(dir.path()), ["a copy"]);
}

#[test]
fn nothing_is_ever_written_over() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("there");
    fs::write(&path, "before").unwrap();
    let last = format!("> {}", path.display());
    let why = must_be_free(&path).unwrap_err();
    assert_eq!(why.lines().last(), Some(last.as_str()));
    // Also if it came there while the file was on its way.
    let why = save(&mut &b"after"[..], &sha(b"after"), &path).unwrap_err();
    assert!(why.contains("already"), "{why}");
    assert_eq!(fs::read_to_string(&path).unwrap(), "before");
    assert_eq!(names(dir.path()), ["there"]);

    let link = dir.path().join("link");
    symlink(dir.path().join("nowhere"), &link).unwrap();
    assert!(must_be_free(&link).is_err());
    assert!(save(&mut &b"x"[..], &sha(b"x"), &link).is_err());
    assert!(must_be_free(dir.path()).is_err());
    assert!(must_be_free(&dir.path().join("free")).is_ok());
    assert_eq!(names(dir.path()), ["link", "there"]);
}

#[test]
fn what_isnt_whole_leaves_nothing() {
    struct Breaks(usize);
    impl Read for Breaks {
        fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
            self.0 = self
                .0
                .checked_sub(1)
                .ok_or(io::ErrorKind::ConnectionReset)?;
            into[0] = b'x';
            Ok(1)
        }
    }
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("copy");
    assert_eq!(save(&mut Breaks(3), &sha(b"xxx"), &path), Ok(None));
    let why = save(&mut &b"something else"[..], &sha(b"xxx"), &path).unwrap_err();
    assert!(why.contains("hash"), "{why}");
    assert!(names(dir.path()).is_empty());
    let why = save(&mut &b"x"[..], &sha(b"x"), &dir.path().join("no/folder")).unwrap_err();
    assert!(why.contains("folder"), "{why}");
}
