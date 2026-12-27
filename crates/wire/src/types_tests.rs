//! What is in `web/src/wire/`. ts-rs writes a file there for each type that has the
//! line for it, and never takes one away.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::env;
use std::fs;
use std::path::Path;
use std::process::Command;

#[test]
fn no_file_is_left_over_from_a_type_that_is_gone() {
    // This program lists its own tests. ts-rs made one for each type, and its name ends
    // with that of the type, in small letters.
    let tests = Command::new(env::current_exe().unwrap())
        .arg("--list")
        .output()
        .unwrap();
    let tests = String::from_utf8(tests.stdout).unwrap();
    let types: Vec<&str> = tests
        .lines()
        .filter_map(|line| {
            line.split_once("::export_bindings_")?
                .1
                .strip_suffix(": test")
        })
        .collect();
    assert!(!types.is_empty(), "{tests}");

    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../web/src/wire");
    let mut left_over = Vec::new();
    for entry in fs::read_dir(folder).unwrap() {
        let name = entry.unwrap().file_name().into_string().unwrap();
        // The only folder is for a type of another package.
        if let Some(of) = name.strip_suffix(".ts")
            && !types.contains(&of.to_lowercase().as_str())
        {
            left_over.push(name);
        }
    }
    assert!(
        left_over.is_empty(),
        "No type makes these files in web/src/wire/ any more. Take them out: {left_over:?}"
    );
}
