//! Every kind of event and every call that changes something, by the core's sources. So
//! what nobody thought of is found.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

/// What looks like a kind of event in the core's sources and isn't one: the names of
/// three requests, the names of settings that are readings/notes, columns, a file's name in a
/// test, and the selectors that say light or dark in somebody's styles.
const NO_KINDS: [&str; 18] = [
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
    "pass.step",
    "welcome.step",
    "finding.meaning",
    "finding.enabled",
    "body.dark",
    "body.light",
    "html.dark",
    "html.light",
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

pub fn source_files(folder: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    for file in fs::read_dir(folder).unwrap() {
        let file = file.unwrap();
        let name = file.file_name();
        let name = name.to_str().unwrap();
        if name.starts_with('.') || name.ends_with("_tests.rs") {
            continue;
        }
        let kind = file.file_type().unwrap();
        if kind.is_dir() {
            files.extend(source_files(&file.path()));
        } else if kind.is_file() {
            files.push(file.path());
        }
    }
    files
}

/// Every kind of event that the core writes, by its sources.
pub fn all_kinds() -> BTreeSet<String> {
    let sources = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut kinds = BTreeSet::new();
    for path in source_files(&sources) {
        // These two only read events.
        if path != sources.join("changes.rs") && path != sources.join("history.rs") {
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

/// The name of every call that changes something, given directly or chosen in a local variable.
pub fn all_calls() -> BTreeSet<String> {
    let sources = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut calls = BTreeSet::new();
    for path in source_files(&sources) {
        let name = path.file_name().unwrap().to_str().unwrap();
        // The bench fills itself in a call of its own.
        if path == sources.join("testing.rs") {
            continue;
        }
        let source = fs::read_to_string(&path).unwrap();
        for how in ["self.write(", "self.write_untold(", "self.on_known("] {
            for (at, _) in source.match_indices(how) {
                let call = &source[at + how.len()..];
                let op = call.split(',').nth(1).unwrap().trim();
                // The page writers end their call after the second argument. Store::write
                // has two more. Still check any writes to the store in the same files.
                if how == "self.write("
                    && matches!(name, "draft.rs" | "spelling.rs")
                    && op.contains(')')
                {
                    continue;
                }
                if op.starts_with('"') {
                    calls.insert(op.trim_matches('"').to_owned());
                    continue;
                }
                let function = source[..at].rsplit("fn ").next().unwrap();
                // A parameter gets its name from the caller, which is checked too.
                if function.contains(&format!("{op}: &str")) {
                    continue;
                }
                let (_, choice) = function
                    .rsplit_once(&format!("let {op} = "))
                    .unwrap_or_else(|| panic!("{name} hides the name of a call in {op}"));
                let (choice, _) = choice.split_once(';').unwrap();
                assert!(
                    choice.contains('"'),
                    "{name} hides the name of a call in {op}"
                );
                calls.extend(choice.split('"').skip(1).step_by(2).map(str::to_owned));
            }
        }
    }
    // As many as there were when this was written.
    assert!(calls.len() >= 38, "{}: {calls:?}", calls.len());
    calls
}
