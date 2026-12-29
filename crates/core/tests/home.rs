//! The everyday data folder. Only a release build that was made for it can open that one,
//! so these tests run in two ways:
//!
//! ```sh
//! cargo test --package nonlinear-core --test home
//! cargo test --package nonlinear-core --test home --release --features everyday
//! ```
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;

use nonlinear_core::Home;
use nonlinear_wire::EVERYDAY_FOLDER;
use tempfile::TempDir;

/// Says to the test that is started again that `HOME` is a folder made for it. Without this
/// it does nothing, so that no run of the tests ever gets to anybody's own folder.
const MADE_FOR_THIS: &str = "NONLINEAR_TEST_HOME";

fn data_folder_in(user: &Path) -> PathBuf {
    user.join(PathBuf::from_iter(EVERYDAY_FOLDER))
}

/// The home of somebody who doesn't exist, if this is a test that was started again.
fn somebody() -> Option<PathBuf> {
    let made = PathBuf::from(env::var_os(MADE_FOR_THIS)?);
    assert_eq!(env::home_dir().as_deref(), Some(&*made));
    Some(made)
}

/// Runs one of the tests here again, as somebody who has this home.
fn as_somebody(user: &Path, test: &str) {
    let output = Command::new(env::current_exe().unwrap())
        .args(["--exact", test, "--nocapture"])
        .env("HOME", user)
        .env(MADE_FOR_THIS, user)
        .env_remove("XDG_DATA_HOME")
        .env_remove("NONLINEAR_HOME")
        .output()
        .unwrap();
    let said = String::from_utf8_lossy(&output.stdout);
    assert!(output.status.success(), "{said}");
    assert!(said.contains("1 passed"), "{said}");
}

/// Also in the program that has the other way in.
#[test]
fn the_ordinary_way_never_opens_the_everyday_folder() {
    let Some(user) = somebody() else {
        let user = TempDir::new().unwrap();
        let test = "the_ordinary_way_never_opens_the_everyday_folder";
        return as_somebody(user.path(), test);
    };
    let real = data_folder_in(&user);
    let refused = Home::open(&real).unwrap_err().to_string();
    assert!(refused.contains("real data folder"), "{refused}");
    assert!(!real.exists());
}

#[cfg(all(feature = "everyday", not(debug_assertions)))]
mod everyday {
    use std::fs;
    use std::os::unix::fs::{PermissionsExt, symlink};
    use std::sync::Arc;

    use nonlinear_core::{Store, SystemClock};

    use super::*;

    /// Runs a test of this module as somebody new. `prepare` gets their home first.
    fn as_somebody_new(test: &str, prepare: impl FnOnce(&Path)) {
        let user = TempDir::new().unwrap();
        prepare(user.path());
        as_somebody(user.path(), &format!("everyday::{test}"));
    }

    #[test]
    fn it_is_made_where_the_mac_keeps_such_things() {
        let Some(user) = somebody() else {
            return as_somebody_new("it_is_made_where_the_mac_keeps_such_things", |_| ());
        };
        let home = Home::everyday().unwrap();
        assert_eq!(home.dir, data_folder_in(&user.canonicalize().unwrap()));
        // The server needs this mark before it checks whose home it is.
        assert!(home.is_everyday());
        assert!(!Home::open(&user.join("tests")).unwrap().is_everyday());
        let mode = fs::metadata(&home.dir).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700);
        // Held by one at a time, as any other.
        let second = Home::everyday().unwrap_err().to_string();
        assert!(second.contains("already open"), "{second}");
        let store = Store::open(home, Arc::new(SystemClock)).unwrap();
        assert!(store.is_everyday());
    }

    #[test]
    fn it_can_be_on_another_disk() {
        let Some(user) = somebody() else {
            return as_somebody_new("it_can_be_on_another_disk", |user| {
                fs::create_dir(user.join("disk")).unwrap();
                fs::create_dir_all(data_folder_in(user).parent().unwrap()).unwrap();
                symlink(user.join("disk"), data_folder_in(user)).unwrap();
            });
        };
        let home = Home::everyday().unwrap();
        assert_eq!(home.dir, user.canonicalize().unwrap().join("disk"));
    }

    /// The disk isn't connected. Beginning an empty folder where it was would look as if
    /// everything were gone.
    #[test]
    fn a_link_that_leads_nowhere_begins_nothing() {
        let Some(user) = somebody() else {
            return as_somebody_new("a_link_that_leads_nowhere_begins_nothing", |user| {
                fs::create_dir_all(data_folder_in(user).parent().unwrap()).unwrap();
                symlink(user.join("disk/work"), data_folder_in(user)).unwrap();
            });
        };
        let refused = Home::everyday().unwrap_err().to_string();
        assert!(refused.contains("isn't there"), "{refused}");
        assert!(!user.join("disk").exists());
    }

    #[test]
    fn a_database_that_is_gone_is_told_and_not_begun_anew() {
        let Some(user) = somebody() else {
            let test = "a_database_that_is_gone_is_told_and_not_begun_anew";
            return as_somebody_new(test, |user| {
                fs::create_dir_all(data_folder_in(user)).unwrap();
                fs::write(data_folder_in(user).join("nonlinear.db-wal"), "work").unwrap();
            });
        };
        let refused = Home::everyday().unwrap_err().to_string();
        assert!(refused.contains("nonlinear.db"), "{refused}");
        assert!(!data_folder_in(&user).join("nonlinear.db").exists());
    }
}
