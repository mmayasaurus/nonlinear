//! What only the inside of `files.rs` can reach: a small limit in place of the
//! real one, and failures that can't be brought about from outside.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::io::{self, ErrorKind, Read};
use std::path::Path;

use tempfile::TempDir;

use super::{plain_size, save, write_failed};

/// Endless, and counts what was taken from it.
struct Endless(u64);

impl Read for Endless {
    fn read(&mut self, piece: &mut [u8]) -> io::Result<usize> {
        piece.fill(b'x');
        self.0 += piece.len() as u64;
        Ok(piece.len())
    }
}

fn entries(dir: &Path) -> usize {
    fs::read_dir(dir).unwrap().count()
}

#[test]
fn a_file_over_the_limit_is_refused_and_leaves_nothing_behind() {
    let dir = TempDir::new().unwrap();
    let mut endless = Endless(0);
    let message = save(dir.path(), &mut endless, 10).unwrap_err().to_string();
    assert!(message.contains("too big"), "{message}");
    assert!(message.contains("10 bytes"), "{message}");
    // It stops at the first byte over.
    assert_eq!(endless.0, 11);
    let files = dir.path().join("files");
    assert_eq!(entries(&files.join("tmp")), 0);
    assert_eq!(entries(&files), 1, "only the folder for unfinished copies");
}

#[test]
fn a_file_of_exactly_the_limit_is_kept() {
    let dir = TempDir::new().unwrap();
    let (_, size) = save(dir.path(), &b"0123456789"[..], 10).unwrap();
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
