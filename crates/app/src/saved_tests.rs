use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::Command;

use tempfile::TempDir;

use super::{copy, is_marked};

fn mode(path: &Path) -> u32 {
    fs::metadata(path).unwrap().permissions().mode() & 0o7777
}

/// What the Mac's own tool reads.
fn by_the_mac(path: &Path) -> String {
    let output = Command::new("/usr/bin/xattr")
        .args(["-p", "com.apple.quarantine"])
        .arg(path)
        .output()
        .unwrap();
    String::from_utf8(output.stdout).unwrap().trim().into()
}

#[test]
fn a_saved_copy_has_what_is_in_the_file_and_the_mark_and_nothing_else() {
    let dir = TempDir::new().unwrap();
    let from = dir.path().join("kept");
    fs::write(&from, "#!/bin/sh\necho hello\n").unwrap();
    fs::set_permissions(&from, fs::Permissions::from_mode(0o755)).unwrap();
    let to = dir.path().join("saved.command");
    copy(&from, &to).unwrap();
    assert_eq!(fs::read(&to).unwrap(), fs::read(&from).unwrap());
    // Nobody can start it.
    assert_eq!(mode(&to), 0o644);
    assert!(is_marked(&to).unwrap());
    let said = by_the_mac(&to);
    let parts: Vec<&str> = said.split(';').collect();
    assert_eq!((parts.len(), parts[0], parts[2]), (4, "0081", "Nonlinear"));
    assert!(!is_marked(&from).unwrap());
    // The dialog has asked about one that is there already.
    fs::write(&from, "another").unwrap();
    copy(&from, &to).unwrap();
    assert_eq!(fs::read_to_string(&to).unwrap(), "another");
    assert!(is_marked(&to).unwrap());
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
}

#[test]
fn what_cant_be_saved_leaves_nothing_behind() {
    let dir = TempDir::new().unwrap();
    let to = dir.path().join("there/saved.txt");
    fs::create_dir(dir.path().join("there")).unwrap();
    assert!(copy(&dir.path().join("missing"), &to).is_err());
    assert_eq!(fs::read_dir(dir.path().join("there")).unwrap().count(), 0);
}

/// The Mac would run it without a word. This folder lets nobody put a note on a new file.
#[test]
fn a_copy_that_cant_be_marked_isnt_left_there() {
    let dir = TempDir::new().unwrap();
    let from = dir.path().join("kept");
    fs::write(&from, "from somebody").unwrap();
    let there = dir.path().join("there");
    fs::create_dir(&there).unwrap();
    let rule = "everyone deny writeextattr,file_inherit";
    let mut set = Command::new("/bin/chmod");
    let set = set.args(["+a", rule]).arg(&there).status().unwrap();
    assert!(set.success());
    let old = there.join("a.txt");
    fs::write(&old, "what was there").unwrap();
    for to in [there.join("b.txt"), old.clone()] {
        let refused = copy(&from, &to).unwrap_err().to_string();
        assert!(refused.contains("couldn't be marked"), "{refused}");
    }
    assert_eq!(fs::read_to_string(&old).unwrap(), "what was there");
    assert_eq!(fs::read_dir(&there).unwrap().count(), 1);
}
