//! What has to be so in the sources of `non`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::{Path, PathBuf};

fn here() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR"))
}

/// Every Rust file in a folder and below it.
fn sources(folder: PathBuf) -> Vec<(PathBuf, String)> {
    let mut found = Vec::new();
    let mut folders = vec![folder];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder).unwrap() {
            let entry = entry.unwrap();
            let path = entry.path();
            if path.is_dir() {
                folders.push(path);
            } else if path.extension().is_some_and(|end| end == "rs")
                && !entry.file_name().to_string_lossy().starts_with("._")
            {
                // Finder can leave a file called ._name.rs beside name.rs.
                let text = fs::read_to_string(&path).unwrap();
                found.push((path, text));
            }
        }
    }
    assert!(!found.is_empty());
    found
}

#[test]
fn a_hidden_folder_can_have_rust_sources_too() {
    let dir = tempfile::tempdir().unwrap();
    let hidden = dir.path().join(".more");
    fs::create_dir(&hidden).unwrap();
    fs::create_dir(dir.path().join(".empty")).unwrap();
    fs::write(dir.path().join("main.rs"), "").unwrap();
    fs::write(hidden.join("other.rs"), "fn other() {}").unwrap();
    fs::write(hidden.join("._other.rs"), [0xff]).unwrap();
    let all = sources(dir.path().to_owned());
    assert_eq!(all.len(), 2);
    assert!(all.contains(&(hidden.join("other.rs"), "fn other() {}".into())));
}

#[test]
fn only_one_file_prints() {
    let prints = |text: &str| {
        let ways = [
            "stdout()", "stderr()", "print!", "println!", "dbg!", "/dev/tty",
        ];
        ways.iter().any(|way| text.contains(way))
    };
    let printing: Vec<PathBuf> = sources(here().join("src"))
        .into_iter()
        .filter(|(path, text)| !path.to_string_lossy().ends_with("_tests.rs") && prints(text))
        .map(|(path, _)| path.strip_prefix(here()).unwrap().to_owned())
        .collect();
    assert_eq!(printing, [Path::new("src/output.rs")]);
}

#[test]
fn what_only_the_owner_can_do_isnt_here() {
    // In two pieces, or it would find itself.
    let name = ["Owner", "Op"].concat();
    for (path, text) in sources(here().into()) {
        assert!(!text.contains(&name), "{}", path.display());
    }
}

/// The names of what a crate is built with, without what only its tests need.
fn built_with(manifest: &Path) -> Vec<String> {
    let text = fs::read_to_string(manifest).unwrap();
    let (_, after) = text.split_once("\n[dependencies]\n").unwrap();
    let end = after.find("\n[").unwrap_or(after.len());
    let names = after[..end].lines().filter_map(|line| {
        let name = line.split(['.', ' ', '=']).next()?;
        (!name.is_empty()).then(|| name.to_owned())
    });
    names.collect()
}

#[test]
fn the_database_is_out_of_reach() {
    let own = built_with(&here().join("Cargo.toml"));
    let ours: Vec<&String> = own
        .iter()
        .filter(|name| name.starts_with("nonlinear"))
        .collect();
    assert_eq!(ours, ["nonlinear-wire"]);
    let wire = built_with(&here().join("../wire/Cargo.toml"));
    for name in own.iter().chain(&wire) {
        assert!(!name.contains("sqlite"), "{name}");
    }
    assert!(
        !wire.iter().any(|name| name.starts_with("nonlinear")),
        "{wire:?}"
    );
}
