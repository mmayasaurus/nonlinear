//! What only the inside of `backup_notices.rs` can reach.

use super::damaged;

/// Nobody can restore a backup but by hand yet. And a notice never points to what isn't there.
#[test]
fn a_damaged_database_is_told_with_what_people_can_do() {
    for (earlier, copies) in [(true, true), (true, false), (false, true), (false, false)] {
        let said = damaged(earlier, copies);
        let what = format!("backups: {earlier}, copies: {copies}: {said}");
        assert!(said.contains("Stop work now"), "{what}");
        assert!(!said.contains("restore"), "{what}");
        assert_eq!(said.contains("READ ME.txt"), copies, "{what}");
        assert_eq!(said.contains("before-start"), copies, "{what}");
        assert_eq!(said.contains("whose name begins with"), !copies, "{what}");
        // Stopping comes first for everybody, and then nobody does both of the rest.
        let first = "Stop work now, so that nothing more is lost. Then stop Nonlinear. If somebody \
                     replaced nonlinear.db and you still have the right one, put that in its \
                     place, alone. Otherwise, ";
        let otherwise = if copies {
            "in Nonlinear's data folder, take what was created last"
        } else {
            "go back to the newest backup in the folder \"backups\" in Nonlinear's data folder: "
        };
        let then = said.split_once(first).map(|(_, then)| then);
        assert_eq!(then.is_some(), earlier, "{what}");
        assert!(
            then.is_none_or(|then| then.starts_with(otherwise)),
            "{what}"
        );
        let has_one = said.contains("Your earlier backups are still there.");
        assert_eq!(has_one, earlier, "{what}");
        assert_eq!(said.contains("second backup folder"), !earlier, "{what}");
        assert!(said.ends_with('.') && !said.contains(".."), "{what}");
    }
}
