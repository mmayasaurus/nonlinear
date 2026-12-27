//! What only the inside of `backup_notices.rs` can reach.

use super::damaged;
use crate::error::ToGoBackTo;

/// A notice never points to what isn't there. With a backup, the app's own way comes first,
/// in the words that stand on its screens, and the way by hand below it.
#[test]
fn a_damaged_database_is_told_with_what_people_can_do() {
    for (backup, copy, explained) in (0..8).map(|n| (n & 1 > 0, n & 2 > 0, n & 4 > 0)) {
        let said = damaged(ToGoBackTo {
            backup,
            copy,
            explained,
        });
        let what = format!("backup: {backup}, copy: {copy}, text: {explained}: {said}");
        let in_the_app = "Otherwise go back to a backup: in Nonlinear, open Preferences, choose \
                          Backups, press \"Look inside\" beside the backup that you want, and then \
                          \"Go back to this backup…\".";
        assert_eq!(said.contains(in_the_app), backup, "{what}");
        // Stopping comes first for everybody who has no backup, and then nobody does both of
        // the rest. Somebody with nothing to go back to may be looking at their work for the
        // last time.
        let look = if backup || copy {
            ""
        } else {
            "Once you stop Nonlinear, it may not start again, so if you still see something in it \
             that you need, copy that out first. "
        };
        let first = if backup {
            "If Nonlinear doesn't start any more, or if that doesn't work, do it by hand: stop \
             Nonlinear, then "
                .to_owned()
        } else {
            format!(
                "Stop work now, so that nothing more is lost. {look}Then stop Nonlinear. If \
                 somebody replaced nonlinear.db and you still have the right one, put that in \
                 its place, alone. Otherwise, "
            )
        };
        if backup {
            let right_file = "Stop work now, so that nothing more is lost. If somebody replaced \
                              nonlinear.db and you still have the right one, stop Nonlinear and \
                              put that in its place, alone.";
            assert!(said.contains(right_file), "{what}");
            assert!(said.find(in_the_app) < said.find(&first), "{what}");
        }
        let (_, then) = said.split_once(&first).expect(&what);
        let otherwise = match (backup, copy) {
            (_, true) if explained => "in Nonlinear's data folder, take what was created last",
            (true, _) => "go back to the newest backup in the folder \"backups\" in Nonlinear's",
            (false, true) => "go back to the newest folder in \"before-start\" in Nonlinear's",
            (false, false) => "there is nothing to go back to that Nonlinear can find: no backup, ",
        };
        assert!(then.starts_with(otherwise), "{what}");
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
