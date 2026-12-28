//! What can't be reached from outside: a stand-in for the real data folder, and
//! a restore that fails partway.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

use rusqlite::Connection;
use tempfile::TempDir;

use super::restore;
use crate::testing::{Bench, owner_ctx, stands_alone};

/// A bench with a snapshot of one issue and two attached files.
fn bench() -> (Bench, PathBuf) {
    let b = Bench::new();
    let id = b.issue("one");
    for content in ["first", "second"] {
        let (sha, _) = b.store.save_blob(&owner_ctx(), content.as_bytes()).unwrap();
        b.store.attach(&owner_ctx(), &id, content, &sha).unwrap();
    }
    let made = b.store.back_up().unwrap().dir;
    (b, made)
}

fn names(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

/// A stand-in, so a mistake here touches nothing real.
#[test]
fn the_real_data_folder_is_refused() {
    let (_b, made) = bench();
    let place = TempDir::new().unwrap();
    let real = place.path().join("Support/Nonlinear");
    fs::create_dir(place.path().join("Support")).unwrap();
    symlink("Support/Nonlinear", place.path().join("link")).unwrap();
    for exists in [false, true] {
        if exists {
            fs::create_dir(&real).unwrap();
        }
        for tried in [
            "Support/Nonlinear",
            "Support/Nonlinear/inside",
            "support/nonlinear",
            "Support/../Support/Nonlinear",
            "link",
        ] {
            let tried = place.path().join(tried);
            let e = restore(&made, &tried, &real, &|_| (), None)
                .unwrap_err()
                .to_string();
            assert!(e.contains("real data folder"), "{}: {e}", tried.display());
        }
        assert_eq!(real.exists(), exists);
    }
    assert!(names(&real).is_empty());
}

#[test]
fn a_restore_that_fails_leaves_everything_as_it_was() {
    let (_b, made) = bench();
    let place = TempDir::new().unwrap();
    let real = place.path().join("real");
    for exists in [false, true] {
        let target = place.path().join("home");
        if exists {
            fs::create_dir(&target).unwrap();
        }
        let before = names(place.path());
        let spoil = |build: &Path| {
            assert_eq!(build.parent(), fs::canonicalize(&place).ok().as_deref());
            fs::write(build.join("nonlinear.db"), "damaged").unwrap();
        };
        let e = restore(&made, &target, &real, &spoil, None)
            .unwrap_err()
            .to_string();
        assert!(e.contains("didn't pass its check"), "{e}");
        let above = fs::canonicalize(&place).unwrap();
        stands_alone(&e, above.to_str().unwrap());
        let left = names(place.path())
            .into_iter()
            .find(|name| !before.contains(name))
            .unwrap();
        assert_eq!(
            fs::read(place.path().join(left).join("nonlinear.db")).unwrap(),
            b"damaged"
        );
    }
    // Something arrives in the target meanwhile. It stays, and nothing else does.
    let target = place.path().join("home");
    let before = names(place.path());
    let arrives = |_: &Path| fs::write(target.join("mine.txt"), "mine").unwrap();
    restore(&made, &target, &real, &arrives, None).unwrap_err();
    assert_eq!(names(place.path()), before);
    assert_eq!(names(&target), ["mine.txt"]);
}

#[test]
fn clearing_up_after_a_failure_reaches_nothing_but_what_was_made() {
    let (_b, made) = bench();
    let place = TempDir::new().unwrap();
    let top = place.path();
    let mine = top.join("mine.txt");
    fs::write(&mine, "mine").unwrap();
    // A database that names places outside as if they were hashes.
    let c = Connection::open(made.join("nonlinear.db")).unwrap();
    c.execute(
        "UPDATE attachment_versions SET sha = iif(id = 1, ?1, ?2)",
        [mine.to_str().unwrap(), "../../mine.txt"],
    )
    .unwrap();
    drop(c);
    let kept = |build: &Path| {
        fs::write(build.join("nonlinear.db"), "damaged").unwrap();
        fs::write(build.join("arrived.txt"), "mine too").unwrap();
    };
    restore(&made, &top.join("home"), &top.join("real"), &kept, None).unwrap_err();
    assert_eq!(fs::read_to_string(&mine).unwrap(), "mine");
    // What arrived in the folder that was being filled isn't taken either.
    let left = names(top);
    assert_eq!(left.len(), 2, "{left:?}");
    assert!(left[0].starts_with(".restoring-"), "{left:?}");
    assert_eq!(names(&top.join(&left[0])), ["arrived.txt", "nonlinear.db"]);
}

#[test]
fn a_replacement_database_in_a_failed_restore_stays() {
    let (_b, made) = bench();
    let place = TempDir::new().unwrap();
    let top = place.path();
    let replace = |build: &Path| {
        fs::rename(build.join("nonlinear.db"), top.join("aside")).unwrap();
        fs::write(build.join("nonlinear.db"), "mine").unwrap();
    };
    restore(&made, &top.join("home"), &top.join("real"), &replace, None).unwrap_err();
    assert!(names(top).iter().any(|name| {
        fs::read(top.join(name).join("nonlinear.db")).is_ok_and(|bytes| bytes == b"mine")
    }));
}
