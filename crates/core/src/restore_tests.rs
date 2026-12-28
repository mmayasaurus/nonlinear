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

#[test]
fn a_failed_database_copy_is_recorded_even_when_it_cannot_finish() {
    let (_b, made) = bench();
    let place = TempDir::new().unwrap();
    let copy = super::Checked::open(&made.join(super::DATABASE)).unwrap();
    // The source disappeared between the check and the copy.
    let missing = made.join("gone");
    let filling = super::Filling {
        build: place.path(),
        above: place.path(),
        db: &missing,
        copy: &copy,
        top: made.parent().unwrap(),
        files: &[],
        failed_check: "The copy failed.",
    };
    let mut files = super::Made::default();
    assert!(filling.fill(None, &|_| (), &mut files).is_err());
    assert!(files.unchanged(place.path(), &place.path().join(super::DATABASE)));
}

#[test]
fn a_database_cut_short_by_the_disk_leaves_no_hidden_copy() {
    const SOURCE: &str = "NONLINEAR_TEST_LIMITED_COPY";
    if let Some(source) = std::env::var_os(SOURCE) {
        let place = TempDir::new().unwrap();
        let target = place.path().join("data");
        let note = super::Extra {
            name: crate::go_back::NOTE,
            bytes: b"{}",
        };
        let why = super::build_beside(Path::new(&source), &target, "01234567", &note).unwrap_err();
        assert!(names(place.path()).is_empty(), "{why}");
        return;
    }
    let (_b, made) = bench();
    assert!(fs::metadata(made.join(super::DATABASE)).unwrap().len() > 65536);
    // As in the trash tests, only this child runs out of space partway through a file.
    let run = std::process::Command::new("/bin/sh")
        .args(["-c", r#"trap '' XFSZ; ulimit -f 64; exec "$@""#, "sh"])
        .arg(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "restore::restore_tests::a_database_cut_short_by_the_disk_leaves_no_hidden_copy",
        ])
        .env(SOURCE, &made)
        .output()
        .unwrap();
    assert!(
        run.status.success(),
        "{}",
        String::from_utf8_lossy(&run.stdout)
    );
}
