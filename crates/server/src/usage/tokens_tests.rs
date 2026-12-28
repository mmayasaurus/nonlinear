//! What no folder on a Mac can show.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::ffi::OsStr;
use std::fs;
use std::io::{Error, ErrorKind};
use std::os::unix::ffi::OsStrExt;

use nonlinear_core::AiProgram;

use super::{Source, There, is_no_text_but_a_session};

#[test]
fn a_session_whose_name_isnt_text_is_known_as_one() {
    let is_one = |name: &[u8]| is_no_text_but_a_session(OsStr::from_bytes(name));
    assert!(is_one(b"a\xff.jsonl"));
    assert!(is_one(b"a\xff.jsonl.zst"));
    assert!(is_one(b"a\xff.jsonl.superseded-1"));
    assert!(!is_one(b"a\xff.txt"));
    // This one is text, so it is read.
    assert!(!is_one("é.jsonl".as_bytes()));
}

#[test]
fn a_packed_file_beside_the_one_that_is_read_isnt_missing_also_if_the_folder_breaks_off() {
    let home = tempfile::TempDir::new().unwrap();
    let source = Source {
        program: AiProgram::Codex,
        account: None,
        home: home.path().to_owned(),
    };
    let folder = home.path().join("sessions");
    fs::create_dir(&folder).unwrap();
    for name in ["one.jsonl", "one.jsonl.zst", "two.jsonl.zst"] {
        fs::write(folder.join(name), "").unwrap();
    }
    for breaks_off in [false, true] {
        let error = breaks_off.then(|| Err(Error::from(ErrorKind::Interrupted)));
        let entries = fs::read_dir(&folder).unwrap().chain(error);
        let mut there = There::default();
        there.take_in(&source, &[], &folder, 0, entries);
        assert_eq!(
            (there.files.len(), there.packed.len()),
            (1, 1),
            "{breaks_off}"
        );
        assert_eq!(there.closed.len(), usize::from(breaks_off));
    }
}
