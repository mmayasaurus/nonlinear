//! What no folder on a Mac can show.

use std::ffi::OsStr;
use std::os::unix::ffi::OsStrExt;

use super::is_no_text_but_a_session;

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
