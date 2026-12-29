//! What only the inside of `backup_notices.rs` can reach.

use super::damaged;
use crate::error::ToGoBackTo;

/// Nobody can restore a backup but by hand yet. And a notice never points to what isn't there.
#[test]
fn a_damaged_database_is_told_with_what_people_can_do() {
    for (backup, copy, explained) in (0..8).map(|n| (n & 1 > 0, n & 2 > 0, n & 4 > 0)) {
        let said = damaged(ToGoBackTo {
            backup,
            copy,
            explained,
        });
        let what = format!("backup: {backup}, copy: {copy}, text: {explained}: {said}");
        // Stopping comes first for everybody, and then nobody does both of the rest.
        // Somebody with nothing to go back to may be looking at their work for the last time.
        let look = if backup || copy {
            ""
        } else {
            "Once you stop Nonlinear, it may not start again, so if you still see something in it \
             that you need, copy that out first. "
        };
        let first = format!(
            "Stop work now, so that nothing more is lost. {look}Then stop Nonlinear. If somebody \
             replaced nonlinear.db and you still have the right one, put that in its place, \
             alone. Otherwise, "
        );
        let (_, then) = said.split_once(&first).expect(&what);
        let otherwise = match (backup, copy) {
            (_, true) if explained => "in Nonlinear's data folder, take what was created last",
            (true, _) => "go back to the newest backup in the folder \"backups\" in Nonlinear's",
            (false, true) => "go back to the newest folder in \"before-start\" in Nonlinear's",
            (false, false) => "there is nothing to go back to that Nonlinear can find: no backup, ",
        };
        assert!(then.starts_with(otherwise), "{what}");
        if said.contains("nonlinear.db from the newest backup") {
            assert!(said.contains("folder \"files\""), "{what}");
        }
        assert!(!said.contains("restore"), "{what}");
        assert_eq!(said.contains("READ ME.txt"), copy && explained, "{what}");
        assert_eq!(
            said.contains("before-start"),
            copy && (explained || !backup),
            "{what}"
        );
        assert_eq!(
            said.contains("whose name begins with"),
            !(copy && explained),
            "{what}"
        );
        let has_one = said.contains("Your earlier backups are still there.");
        assert_eq!(has_one, backup, "{what}");
        let elsewhere = said.contains("second backup folder");
        assert_eq!(elsewhere, !backup && (explained || !copy), "{what}");
        assert!(said.ends_with('.') && !said.contains(".."), "{what}");
    }
}

#[test]
fn the_other_advice_about_a_backup_names_the_files_too() {
    assert!(crate::error::WRONG_WORD.contains("beside the backups"));
    assert!(super::NOT_COPIED.advice.contains("second backups"));
}

#[test]
fn missing_file_advice_tells_you_to_connect_the_second_disk() {
    assert!(
        super::NOT_COPIED.advice.contains(
            "Connect the disk with your second backups. The next backup looks there by itself."
        ),
        "{}",
        super::NOT_COPIED.advice
    );
    assert!(
        !super::NOT_COPIED.advice.contains("Look in the folder"),
        "{}",
        super::NOT_COPIED.advice
    );
}
