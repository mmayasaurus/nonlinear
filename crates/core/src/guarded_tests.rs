#![allow(clippy::unwrap_used)]

use std::fs;
use std::path::Path;

/// Every file with code of ours in a folder, without the tests.
fn code_in(folder: &Path, found: &mut Vec<(String, String)>) {
    for entry in fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_name().unwrap().to_str().unwrap().to_owned();
        if path.is_dir() {
            code_in(&path, found);
        } else if name.ends_with(".rs") && !name.ends_with("_tests.rs") {
            found.push((name, fs::read_to_string(&path).unwrap()));
        }
    }
}

#[test]
fn no_database_file_is_opened_anywhere_else() {
    let crates = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
    let mut code = Vec::new();
    for one in fs::read_dir(crates).unwrap() {
        let source = one.unwrap().path().join("src");
        if source.is_dir() {
            code_in(&source, &mut code);
        }
    }
    let opens = |text: &str| {
        let all = text.matches("Connection::open").count();
        all > text.matches("Connection::open_in_memory").count()
    };
    let places = code.iter().filter(|(_, text)| opens(text));
    let places: Vec<&str> = places.map(|(name, _)| name.as_str()).collect();
    assert_eq!(places, ["guarded.rs"], "use guarded::open there");
}
