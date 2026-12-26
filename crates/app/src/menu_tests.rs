use super::{Entry, beside_the_icon, sign, waiting, working};
use crate::quit::AtWork;

#[test]
fn an_entry_is_known_by_its_name() {
    for entry in Entry::ALL {
        assert_eq!(Entry::of(entry.id()), Some(entry));
    }
    assert_eq!(Entry::of("something"), None);
}

#[test]
fn the_menu_bar_says_who_works_and_what_waits() {
    assert_eq!(working(AtWork::Agents(0)), "No agent is working");
    assert_eq!(working(AtWork::Agents(1)), "1 agent is working");
    assert_eq!(working(AtWork::Agents(7)), "7 agents are working");
    assert_eq!(working(AtWork::Unknown), "Who is working isn’t known");
    assert_eq!(waiting(0), "Waiting on you");
    assert_eq!(waiting(4), "Waiting on you (4)");
    // Nothing stands beside the icon while nothing waits.
    assert_eq!(beside_the_icon(0), None);
    assert_eq!(beside_the_icon(4).as_deref(), Some("4"));
}

/// The Mac gives it the color that can be seen there, so it goes by the shape alone.
#[test]
fn the_sign_in_the_menu_bar_is_sharp_and_has_no_color_of_its_own() {
    let sign = sign();
    // 22 points, and two pixels for each.
    assert_eq!((sign.width(), sign.height()), (44, 44));
    let (pixels, _) = sign.rgba().as_chunks::<4>();
    assert!(pixels.iter().any(|[.., there]| *there == 255));
    assert!(pixels.iter().any(|[.., there]| *there == 0));
    let mut seen = pixels.iter().filter(|[.., there]| *there > 0);
    assert!(seen.all(|[red, green, blue, _]| [red, green, blue] == [&0; 3]));
}
