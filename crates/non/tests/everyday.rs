//! `non` when nobody says which data folder to use. In the copy that comes with the app that
//! is the everyday one. Every other copy asks, so that no test ever gets there:
//!
//! ```sh
//! cargo test --package non --test everyday
//! cargo test --package non --test everyday --release --features everyday
//! ```
//!
//! `HOME` is a folder made for the test in both.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;

use common::fake::{Answer, Fake};
use common::{non, run};
use nonlinear_wire::EVERYDAY_FOLDER;
use serde_json::json;
use tempfile::TempDir;

#[test]
fn only_the_copy_in_the_app_goes_to_the_everyday_folder_by_itself() {
    let user = TempDir::new().unwrap();
    let everyday = EVERYDAY_FOLDER
        .iter()
        .fold(user.path().to_owned(), |path, name| path.join(name));
    fs::create_dir_all(&everyday).unwrap();
    fs::write(everyday.join("read.key"), "key-to-read\n").unwrap();
    let server = Fake::on(&everyday, |_| Answer::ok(json!([])));
    for value in [None, Some("")] {
        let mut command = non(&everyday, user.path());
        command.arg("list");
        match value {
            Some(value) => command.env("NONLINEAR_HOME", value),
            None => command.env_remove("NONLINEAR_HOME"),
        };
        let said = run(command, None);
        if cfg!(all(feature = "everyday", not(debug_assertions))) {
            assert_eq!(said.code, Some(0), "{said:?}");
            assert!(!server.seen().is_empty());
        } else {
            assert_eq!(said.code, Some(1), "{said:?}");
            assert!(said.err.contains("NONLINEAR_HOME"), "{said:?}");
            assert!(server.seen().is_empty());
        }
    }
}

/// Whoever names a folder means that one.
#[test]
fn a_folder_that_is_named_goes_first() {
    let user = TempDir::new().unwrap();
    let named = user.path().join("data");
    fs::create_dir(&named).unwrap();
    fs::write(named.join("read.key"), "key-to-read\n").unwrap();
    let server = Fake::on(&named, |_| Answer::ok(json!([])));
    let mut command = non(&named, user.path());
    command.arg("list");
    assert_eq!(run(command, None).code, Some(0));
    assert!(!server.seen().is_empty());
}
