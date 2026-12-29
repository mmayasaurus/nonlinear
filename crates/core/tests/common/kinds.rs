//! Every kind of event and every call that changes something, by the core's sources. So
//! what nobody thought of is found.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

/// What looks like a kind of event in the core's sources and isn't one: the names of
/// three requests, the names of settings that are readings/notes, a column, and a file's name in
/// a test.
const NO_KINDS: [&str; 10] = [
    "backup.failed",
    "backup.made",
    "backup.told",
    "backup.second_copied",
    "backup.read_parts",
    "backup.doubted",
    "backup.mending",
    "a.b",
    "s.kind",
    "cs.kind",
];

/// Everything between quotes that is two words with a dot between them, apart from the
/// names of files.
fn kinds_in(source: &str) -> BTreeSet<String> {
    let word =
        |part: &str| !part.is_empty() && part.chars().all(|c| c.is_ascii_lowercase() || c == '_');
    let kind = |text: &&str| {
        text.split_once('.').is_some_and(|(first, second)| {
            word(first) && word(second) && !["db", "rs", "lock", "txt"].contains(&second)
        })
    };
    let quoted = source.split('"').filter(kind);
    quoted.map(Into::into).collect()
}

/// Every kind of event that the core writes, by its sources.
pub fn all_kinds() -> BTreeSet<String> {
    let sources = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut kinds = BTreeSet::new();
    for file in fs::read_dir(sources).unwrap() {
        let path = file.unwrap().path();
        let name = path.file_name().unwrap().to_str().unwrap();
        // These two only read events, and the tests are no part of the core.
        let skipped = ["changes.rs", "history.rs"].contains(&name) || name.ends_with("_tests.rs");
        if path.is_file() && !name.starts_with('.') && !skipped {
            kinds.extend(kinds_in(&fs::read_to_string(&path).unwrap()));
        }
    }
    for no_kind in NO_KINDS {
        assert!(kinds.remove(no_kind), "{no_kind} isn't there any more");
    }
    // As many as there were when this was written.
    assert!(kinds.len() >= 39, "{}: {kinds:?}", kinds.len());
    kinds
}

/// The name of every call that changes something: what stands between quotes first after
/// a `.write(`, or after one of the two other ways to it.
pub fn all_calls() -> BTreeSet<String> {
    let sources = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut calls = BTreeSet::new();
    for file in fs::read_dir(sources).unwrap() {
        let path = file.unwrap().path();
        let name = path.file_name().unwrap().to_str().unwrap();
        // The bench fills itself in a call of its own.
        if !path.is_file()
            || name.starts_with('.')
            || name == "testing.rs"
            || name.ends_with("_tests.rs")
        {
            continue;
        }
        let source = fs::read_to_string(&path).unwrap();
        let calls_of = |how: &str| source.split(how).skip(1).collect::<Vec<_>>();
        let ways = ["self.write(", "self.write_untold(", "self.on_known("];
        for call in ways.into_iter().flat_map(calls_of) {
            // It gets the name from whoever calls it, and those are here too.
            if call.starts_with("ctx, op, ") {
                continue;
            }
            let mut parts = call.split('"');
            let before = parts.next().unwrap();
            assert!(
                before.len() < 60,
                "{name} hides the name of a call: {before}"
            );
            calls.insert(parts.next().unwrap().to_owned());
        }
    }
    // As many as there were when this was written.
    assert!(calls.len() >= 38, "{}: {calls:?}", calls.len());
    calls
}
