//! What only the inside of `files.rs` can reach: a small limit in place of the
//! real one, and failures that can't be brought about from outside.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::{self, Permissions};
use std::io::{self, ErrorKind, Read};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use tempfile::TempDir;

use super::{UntilTrouble, opened_after_clearing, plain_size, save, write_failed};
use crate::CoreError;

/// Endless, and counts what was taken from it.
struct Endless(u64);

impl Read for Endless {
    fn read(&mut self, piece: &mut [u8]) -> io::Result<usize> {
        piece.fill(b'x');
        self.0 += piece.len() as u64;
        Ok(piece.len())
    }
}

fn set_mode(path: &Path, mode: u32) {
    fs::set_permissions(path, Permissions::from_mode(mode)).unwrap();
}

fn entries(dir: &Path) -> usize {
    fs::read_dir(dir).unwrap().count()
}

#[test]
fn a_file_over_the_limit_is_refused_and_leaves_nothing_behind() {
    let dir = TempDir::new().unwrap();
    let mut endless = Endless(0);
    let message = save(dir.path(), &mut endless, 10, |_, _| Ok(()))
        .unwrap_err()
        .to_string();
    assert!(message.contains("too big"), "{message}");
    assert!(message.contains("10 bytes"), "{message}");
    // It stops at the first byte over.
    assert_eq!(endless.0, 11);
    let files = dir.path().join("files");
    assert_eq!(entries(&files.join("tmp")), 0);
    assert_eq!(entries(&files), 1, "only the folder for unfinished copies");
}

/// Interrupted, then gives a little, then fails.
struct Breaks(u8);

impl Read for Breaks {
    fn read(&mut self, piece: &mut [u8]) -> io::Result<usize> {
        self.0 += 1;
        match self.0 {
            1 => Err(ErrorKind::Interrupted.into()),
            2 => {
                piece[..3].copy_from_slice(b"abc");
                Ok(3)
            }
            _ => Err(io::Error::other("the disk")),
        }
    }
}

#[test]
fn reading_a_kept_file_ends_where_it_fails() {
    let mut read = Vec::new();
    UntilTrouble(Breaks(0)).read_to_end(&mut read).unwrap();
    assert_eq!(read, b"abc");
}

#[test]
fn a_file_of_exactly_the_limit_is_kept() {
    let dir = TempDir::new().unwrap();
    let (_, size) = save(dir.path(), &b"0123456789"[..], 10, |_, _| Ok(())).unwrap();
    assert_eq!(size, 10);
}

#[test]
fn a_full_disk_and_a_closed_folder_are_said_in_the_usual_words() {
    let dir = Path::new("/data");
    for kind in [ErrorKind::StorageFull, ErrorKind::QuotaExceeded] {
        let message = write_failed(dir, io::Error::from(kind)).to_string();
        assert_eq!(message, crate::error::DISK_FULL);
    }
    let message = write_failed(dir, io::Error::from(ErrorKind::PermissionDenied));
    assert_eq!(message.to_string(), crate::error::cant_write(dir));
}

/// A data folder with an unfinished copy in it, which stands in for a full disk
/// when opening is made to fail while it is there.
fn with_a_leftover() -> (TempDir, std::path::PathBuf) {
    let dir = TempDir::new().unwrap();
    fs::create_dir_all(dir.path().join("files/tmp")).unwrap();
    let left = dir.path().join("files/tmp/save-one");
    fs::write(&left, "half").unwrap();
    (dir, left)
}

#[test]
fn a_store_that_cant_open_is_tried_again_without_the_leftovers() {
    let (dir, left) = with_a_leftover();
    let mut tries = 0;
    let opened = opened_after_clearing(dir.path(), || {
        tries += 1;
        if left.exists() {
            return Err(CoreError::Internal("full".into()));
        }
        Ok(tries)
    });
    assert_eq!(opened.unwrap(), 2);
}

#[test]
fn a_store_is_tried_twice_at_most() {
    let (dir, _) = with_a_leftover();
    let mut tries = 0;
    let opened: Result<(), _> = opened_after_clearing(dir.path(), || {
        tries += 1;
        Err(CoreError::Internal("full".into()))
    });
    assert!(opened.is_err());
    assert_eq!(tries, 2);
}

#[test]
fn a_store_is_not_tried_again_when_clearing_took_nothing_away() {
    // Nothing there to clear, and then a copy that is in a closed folder.
    for closed in [false, true] {
        let (dir, left) = with_a_leftover();
        let tmp = dir.path().join("files/tmp");
        if closed {
            set_mode(&tmp, 0o500);
        } else {
            fs::rename(&left, dir.path().join("elsewhere")).unwrap();
        }
        let mut tries = 0;
        let opened: Result<(), _> = opened_after_clearing(dir.path(), || {
            tries += 1;
            Err(CoreError::Internal(format!("try {tries}")))
        });
        set_mode(&tmp, 0o700);
        assert_eq!(tries, 1, "closed: {closed}");
        assert_eq!(opened.unwrap_err().to_string(), "try 1");
    }
}

#[test]
fn a_store_that_is_refused_is_not_tried_again_and_nothing_is_cleared() {
    let (dir, left) = with_a_leftover();
    let mut tries = 0;
    let opened: Result<(), _> = opened_after_clearing(dir.path(), || {
        tries += 1;
        Err(CoreError::Invalid("newer".into()))
    });
    assert!(opened.is_err());
    assert_eq!(tries, 1);
    assert!(left.exists());
}

#[test]
fn sizes_are_said_in_plain_words() {
    for (bytes, words) in [
        (0, "0 bytes"),
        (1, "1 byte"),
        (1023, "1023 bytes"),
        (1024, "1 KB"),
        (1536, "1.5 KB"),
        (1_048_575, "1 MB"),
        (5 * 1024 * 1024, "5 MB"),
        (super::MAX_FILE, "500 MB"),
        (3 * 1024 * 1024 * 1024, "3 GB"),
    ] {
        assert_eq!(plain_size(bytes), words, "{bytes}");
    }
}
