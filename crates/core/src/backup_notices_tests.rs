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
        let first = "If somebody replaced nonlinear.db and you still have the right one, take \
                     that, alone. Then stop Nonlinear, and";
        assert_eq!(said.contains(first), earlier, "{what}");
        let has_one = said.contains("Your earlier backups are still there.");
        assert_eq!(has_one, earlier, "{what}");
        assert_eq!(said.contains("second backup folder"), !earlier, "{what}");
        assert!(said.ends_with('.') && !said.contains(".."), "{what}");
    }
}
