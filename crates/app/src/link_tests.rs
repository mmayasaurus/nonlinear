use std::fs;
use std::io::ErrorKind;
use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};
use std::path::{Path, PathBuf};

use tempfile::TempDir;

use super::{Link, SHOWN, exchange, look, make, status};

/// Somebody's home, and an app somewhere else with `non` in it.
struct Mac {
    dir: TempDir,
}

impl Mac {
    fn new() -> Mac {
        let mac = Mac {
            dir: TempDir::new().unwrap(),
        };
        fs::create_dir(mac.home()).unwrap();
        mac.app("Applications");
        mac
    }

    fn home(&self) -> PathBuf {
        self.dir.path().join("home")
    }

    /// Puts an app with `non` into this folder.
    fn app(&self, folder: &str) -> PathBuf {
        let inside = self
            .dir
            .path()
            .join(folder)
            .join("Nonlinear.app/Contents/MacOS");
        fs::create_dir_all(&inside).unwrap();
        fs::write(inside.join("non"), "program").unwrap();
        inside.join("non")
    }

    fn non(&self) -> PathBuf {
        self.app("Applications")
    }

    fn at(&self) -> PathBuf {
        self.home().join(".local/bin/non")
    }
}

fn leads_to(link: &Path) -> PathBuf {
    fs::read_link(link).unwrap()
}

#[test]
fn a_link_is_made_where_it_is_said_and_nothing_else_changes() {
    let mac = Mac::new();
    assert_eq!(look(&mac.home(), &mac.non()), Link::Missing);
    assert_eq!(
        status(&mac.home(), &mac.non()).command,
        Some(nonlinear_wire::for_a_shell(mac.non().to_str().unwrap()))
    );
    // Looking makes nothing.
    assert!(!mac.home().join(".local").exists());
    make(&mac.home(), &mac.non()).unwrap();
    assert_eq!(leads_to(&mac.at()), mac.non());
    assert_eq!(fs::read_to_string(mac.at()).unwrap(), "program");
    assert_eq!(look(&mac.home(), &mac.non()), Link::There);
    let linked = status(&mac.home(), &mac.non());
    assert!(linked.linked && linked.problem.is_none());
    assert_eq!(linked.command.as_deref(), Some(SHOWN));
    let all = |dir: PathBuf| fs::read_dir(dir).unwrap().count();
    assert_eq!(all(mac.home()), 1);
    assert_eq!(all(mac.home().join(".local")), 1);
    assert_eq!(all(mac.home().join(".local/bin")), 1);
    assert_eq!(SHOWN, "~/.local/bin/non");
    // Once more is fine.
    make(&mac.home(), &mac.non()).unwrap();
    assert_eq!(leads_to(&mac.at()), mac.non());
}

/// Somebody else's program can have that name, or the owner's own link.
#[test]
fn whatever_is_there_already_stays() {
    type Put = fn(&Mac);
    let puts: [Put; 5] = [
        |mac| fs::write(mac.at(), "mine").unwrap(),
        |mac| fs::create_dir(mac.at()).unwrap(),
        |mac| symlink("/usr/bin/true", mac.at()).unwrap(),
        // It leads nowhere now, and it isn't one of ours.
        |mac| symlink(mac.home().join("bin/non"), mac.at()).unwrap(),
        // Nor is this one: another app of the owner's, on a disk that isn't there now.
        |mac| symlink("/Volumes/away/Other.app/Contents/MacOS/non", mac.at()).unwrap(),
    ];
    for (number, put) in puts.into_iter().enumerate() {
        let mac = Mac::new();
        fs::create_dir_all(mac.at().parent().unwrap()).unwrap();
        put(&mac);
        let before = fs::symlink_metadata(mac.at()).unwrap();
        assert_eq!(look(&mac.home(), &mac.non()), Link::Taken, "{number}");
        let refused = make(&mac.home(), &mac.non()).unwrap_err();
        assert!(refused.contains(SHOWN), "{refused}");
        let after = fs::symlink_metadata(mac.at()).unwrap();
        assert_eq!(before.modified().unwrap(), after.modified().unwrap());
        assert_eq!(before.file_type(), after.file_type());
    }
}

/// The app was moved, or a new copy of it lies somewhere else.
#[test]
fn a_link_of_ours_to_an_app_that_moved_is_put_right() {
    let mac = Mac::new();
    let old = mac.app("Downloads");
    make(&mac.home(), &old).unwrap();
    // As long as the other app is there, the link is right for that one.
    assert_eq!(look(&mac.home(), &mac.non()), Link::Taken);
    fs::rename(
        mac.dir.path().join("Downloads"),
        mac.dir.path().join("Gone"),
    )
    .unwrap();
    assert_eq!(look(&mac.home(), &mac.non()), Link::Stale);
    make(&mac.home(), &mac.non()).unwrap();
    assert_eq!(leads_to(&mac.at()), mac.non());
}

/// Between looking and making, somebody can put something else there. It comes back, and nothing
/// of ours stays beside it.
#[test]
fn what_came_there_in_between_isnt_lost() {
    let mac = Mac::new();
    let bin = mac.home().join(".local/bin");
    fs::create_dir_all(&bin).unwrap();
    let old = mac.dir.path().join("Gone/Nonlinear.app/Contents/MacOS/non");
    type Put = fn(&Mac);
    let puts: [Put; 2] = [
        |mac| fs::write(mac.at(), "mine").unwrap(),
        |mac| symlink("/usr/bin/true", mac.at()).unwrap(),
    ];
    let count = || fs::read_dir(&bin).unwrap().count();
    let which = || fs::symlink_metadata(mac.at()).unwrap().ino();
    for (number, put) in puts.into_iter().enumerate() {
        put(&mac);
        let before = which();
        let refused = exchange(&old, &mac.non(), &mac.at()).unwrap_err();
        assert_eq!(refused.kind(), ErrorKind::AlreadyExists, "{number}");
        assert_eq!((which(), count()), (before, 1), "{number}");
        fs::rename(mac.at(), mac.dir.path().join(format!("{number}"))).unwrap();
    }
    // Nothing is there any more, so there is nothing to change places with.
    exchange(&old, &mac.non(), &mac.at()).unwrap_err();
    assert_eq!(count(), 0);
    symlink(&old, mac.at()).unwrap();
    exchange(&old, &mac.non(), &mac.at()).unwrap();
    assert_eq!((leads_to(&mac.at()), count()), (mac.non(), 1));
}

#[test]
fn a_folder_that_cant_be_written_to_is_told() {
    let mac = Mac::new();
    let bin = mac.home().join(".local/bin");
    fs::create_dir_all(&bin).unwrap();
    fs::set_permissions(&bin, fs::Permissions::from_mode(0o500)).unwrap();
    let before = status(&mac.home(), &mac.non());
    let refused = make(&mac.home(), &mac.non()).unwrap_err();
    fs::set_permissions(&bin, fs::Permissions::from_mode(0o700)).unwrap();
    assert!(refused.contains(SHOWN), "{refused}");
    assert!(before.problem.is_some());
    assert!(!mac.at().is_symlink());

    // A broken link in the way isn't a folder that we can make.
    let mac = Mac::new();
    symlink(mac.home().join("gone"), mac.home().join(".local")).unwrap();
    let problem = status(&mac.home(), &mac.non()).problem.unwrap();
    assert_eq!(make(&mac.home(), &mac.non()).unwrap_err(), problem);
    assert!(mac.home().join(".local").is_symlink());
}

/// The Mac runs an app that was just downloaded from a place that it makes for this one run.
/// A link to there would lead nowhere the next day.
#[test]
fn an_app_that_lies_nowhere_for_good_gets_no_link() {
    let mac = Mac::new();
    let there = mac.app("private/var/folders/x/T/AppTranslocation/6B/d");
    let refused = make(&mac.home(), &there).unwrap_err();
    assert!(refused.contains("Applications"), "{refused}");
    assert!(!mac.home().join(".local").exists());
}

#[test]
fn without_a_program_there_is_nothing_to_link_to() {
    let mac = Mac::new();
    let refused = make(&mac.home(), &mac.dir.path().join("target/debug/non")).unwrap_err();
    assert!(refused.contains("non"), "{refused}");
    assert!(!mac.home().join(".local").exists());
}
