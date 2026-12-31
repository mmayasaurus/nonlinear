//! What only the inside of `backup_notices.rs` can reach.

use super::{LookedThere, damaged};
use crate::error::ToGoBackTo;

/// A notice never points to what isn't there. With a backup, the app's own way comes first, and
/// the way by hand below it.
#[test]
fn a_damaged_database_is_told_with_what_people_can_do() {
    for (backup, copy, explained) in (0..8).map(|n| (n & 1 > 0, n & 2 > 0, n & 4 > 0)) {
        let said = damaged(ToGoBackTo {
            backup,
            copy,
            explained,
        });
        let what = format!("backup: {backup}, copy: {copy}, text: {explained}: {said}");
        let in_the_app = said.find("Otherwise, restore a backup: in Nonlinear, open");
        assert_eq!(in_the_app.is_some(), backup, "{what}");
        // Stopping comes first for everybody who has no backup, and then nobody does both of the
        // rest. Somebody with nothing to go back to may be looking at their work for the last time.
        let look = if backup || copy {
            ""
        } else {
            "Nonlinear may not restart. Before you stop it, copy any work you still need from the \
             window. "
        };
        let first = if backup {
            "If Nonlinear won’t start or the restore fails, restore the backup manually: stop \
             Nonlinear, then "
                .to_owned()
        } else {
            format!(
                "Stop work now to prevent further data loss. {look}Then stop Nonlinear. If \
                 somebody replaced nonlinear.db and you still have the right one, put that in \
                 its place, alone. Otherwise, "
            )
        };
        assert!(!backup || in_the_app < said.find(&first), "{what}");
        let (_, then) = said.split_once(&first).expect(&what);
        let otherwise = match (backup, copy) {
            (_, true) if explained => "in Nonlinear's data folder, compare creation times",
            (true, _) => "restore the newest backup in the folder \"backups\" in Nonlinear's",
            (false, true) => "restore the newest folder in \"before-start\" in Nonlinear's",
            (false, false) => "Nonlinear couldn't find a backup or a database copy",
        };
        assert!(then.starts_with(otherwise), "{what}");
        if said.contains("nonlinear.db from the newest backup") {
            assert!(
                said.contains("folder \"files\"") || said.contains("\"files\" folder"),
                "{what}"
            );
        }
        assert!(!said.contains("go back"), "{what}");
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
        let has_one = said.contains("Your previous backups are still available.");
        assert_eq!(has_one, backup, "{what}");
        let elsewhere = said.contains("second backup folder");
        assert_eq!(elsewhere, !backup && (explained || !copy), "{what}");
        assert!(said.ends_with('.') && !said.contains(".."), "{what}");
    }
}

#[test]
fn the_other_advice_about_a_backup_names_the_files_too() {
    assert!(crate::error::WRONG_WORD.contains("beside the backups"));
}

/// Each says only what is so.
#[test]
fn the_advice_about_a_lost_file_goes_by_who_looked_for_it() {
    let connect = "Connect its disk if it isn't connected. The next backup looks there by itself.";
    let says = [LookedThere::NoFolder, LookedThere::Yes, LookedThere::No].map(LookedThere::advice);
    assert_eq!(says[0], super::NOT_COPIED.advice);
    assert!(says[1].contains("in either backup folder"), "{}", says[1]);
    assert_eq!(
        says.each_ref().map(|says| says.contains(connect)),
        [false, false, true]
    );
    for says in &says {
        assert_eq!(says.matches("No good copy was found").count(), 1, "{says}");
        assert!(says.ends_with("attach them again."), "{says}");
    }
}
