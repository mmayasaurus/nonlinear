use std::cell::{Cell, RefCell};

use super::{Entry, GUIDE, beside_the_icon, open_guide, sign, waiting, working};
use crate::pages;
use crate::quit::AtWork;

#[test]
fn an_entry_is_known_by_its_name() {
    for entry in Entry::ALL {
        assert_eq!(Entry::of(entry.id()), Some(entry));
    }
    assert_eq!(Entry::of("something"), None);
}

#[test]
fn help_menu_tells_the_window_in_front_or_opens_one_first() {
    // A window on a copy of a backup counts for the guide, while notices still look only at ours.
    assert!(pages::has_our_page("page-1"));
    assert!(pages::has_our_page("more-1"));
    assert!(pages::has_our_page("copy-4242"));
    assert!(pages::has_our_page("practice-4242"));
    assert!(!pages::is_ours("practice-4242"));
    assert!(!pages::is_ours("copy-4242"));
    assert!(!pages::has_our_page("licenses"));

    // A window is already in front and takes the event: toggles it and opens nothing else.
    let mut told = Vec::new();
    let opened = Cell::new(0);
    let waited = Cell::new(0);
    assert!(open_guide(
        |event, open| {
            told.push((event.to_owned(), open));
            true
        },
        || opened.set(opened.get() + 1),
        || true,
        || waited.set(waited.get() + 1),
        5,
    ));
    assert_eq!(told, [(GUIDE.to_owned(), false)]);
    assert_eq!(opened.get(), 0);
    assert_eq!(waited.get(), 0);

    // No window is in front yet: opens one once, then asks it to open (not toggle) when ready.
    let steps = RefCell::new(Vec::new());
    let opened = Cell::new(0);
    let mut ready_at = 2;
    assert!(open_guide(
        |event, open| {
            let mode = if open { "open" } else { "toggle" };
            steps.borrow_mut().push(format!("tell:{event}:{mode}"));
            if opened.get() == 0 {
                return false;
            }
            if ready_at > 0 {
                ready_at -= 1;
                return false;
            }
            true
        },
        || {
            opened.set(opened.get() + 1);
            steps.borrow_mut().push("open".into());
        },
        || true,
        || steps.borrow_mut().push("wait".into()),
        5,
    ));
    assert_eq!(
        steps.into_inner(),
        [
            "tell:nonlinear:guide:toggle",
            "open",
            "tell:nonlinear:guide:open",
            "wait",
            "tell:nonlinear:guide:open",
            "wait",
            "tell:nonlinear:guide:open",
        ]
    );

    // Another press or a stopped server while the window opened: it isn't asked to open any more.
    let mut attempts = 0;
    assert!(!open_guide(
        |_, _| {
            attempts += 1;
            false
        },
        || {},
        || false,
        || {},
        5,
    ));
    assert_eq!(attempts, 1);
}

#[test]
fn the_menu_bar_says_who_works_and_what_waits() {
    assert_eq!(working(AtWork::Agents(0)), "No agent is working");
    assert_eq!(working(AtWork::Agents(1)), "1 agent is working");
    assert_eq!(working(AtWork::Agents(7)), "7 agents are working");
    assert_eq!(working(AtWork::Unknown), "Agent activity unavailable");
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
