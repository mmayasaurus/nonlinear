//! An app for the owner that isn't whole is never built.
#![allow(clippy::unwrap_used)]

use std::fs;
use std::path::Path;

use tempfile::TempDir;

#[path = "../whole.rs"]
mod whole;

const MAC: &str = "aarch64-apple-darwin";
const SETTINGS: &str = r#"{"bundle":{"externalBin":["binaries/non"]}}"#;

fn put(app: &Path, file: &str, words: &str) {
    let path = app.join(file);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, words).unwrap();
}

#[test]
fn the_owners_app_has_everything_inside() {
    let top = TempDir::new().unwrap();
    let app = top.path().join("crates/app");
    fs::create_dir_all(&app).unwrap();
    let missing = |settings| whole::missing(&app, MAC, settings).unwrap_or_default();
    assert!(missing(None).contains("licenses"));
    // A page with nobody on it.
    put(&app, whole::LICENSES, "<main></main>");
    assert!(missing(None).contains("licenses"));
    put(&app, whole::LICENSES, "<main><details>MIT</details></main>");
    assert!(missing(None).contains("page of the window"));
    fs::create_dir_all(top.path().join("web/dist")).unwrap();
    assert!(missing(None).contains("page of the window"));
    put(&app, whole::PAGE, "<html></html>");
    assert!(missing(None).contains("`non`"));
    // One for another computer, and an empty one.
    put(&app, "binaries/non-x86_64-apple-darwin", "a program");
    assert!(missing(None).contains("`non`"));
    put(&app, "binaries/non-aarch64-apple-darwin", "");
    assert!(missing(None).contains("`non`"));
    put(&app, "binaries/non-aarch64-apple-darwin", "a program");
    assert_eq!(missing(None), "");
    // It lies there, but nobody told Tauri to put it in.
    assert!(missing(Some("")).contains("`non`"));
    assert_eq!(missing(Some(SETTINGS)), "");
    // And this is what the script tells it.
    let real = include_str!("../bundle.conf.json");
    assert_eq!(missing(Some(real)), "");
}
