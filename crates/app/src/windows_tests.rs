use std::sync::{Arc, Mutex};

use nonlinear_core::CoreError;
use tauri::{Url, WebviewUrl};

use super::{Shows, key_script};
use crate::address::Ours;
use crate::problem::{Problem, WayOut};
use crate::region::Region;

fn url(text: &str) -> Url {
    Url::parse(text).unwrap()
}

fn page() -> Shows {
    let ours = Ours::on(47400);
    let url = ours.page("/issues/TST-1").unwrap();
    let key = "nlw_not-a-real-one".into();
    let region = Region::of("AT");
    Shows::Page {
        ours,
        key,
        region,
        url,
    }
}

/// A window for a problem, and what its buttons came to.
fn problem() -> (Shows, Arc<Mutex<Vec<WayOut>>>) {
    let all: Arc<Mutex<Vec<WayOut>>> = Arc::default();
    let pressed = Arc::clone(&all);
    let shows = Shows::Problem {
        problem: Problem::at_the_start(&CoreError::Internal("It broke.".into())),
        pressed: Box::new(move |way| pressed.lock().unwrap().push(way)),
    };
    (shows, all)
}

#[test]
fn a_window_with_our_page_goes_nowhere_else() {
    let shows = page();
    assert!(matches!(shows.start(), WebviewUrl::External(at) if at.path() == "/issues/TST-1"));
    assert!(shows.may_go(&url("http://127.0.0.1:47400/waiting")));
    for bad in [
        "http://127.0.0.1:47401/",
        "https://example.com/",
        "about:blank",
        "about:srcdoc",
        "blob:http://127.0.0.1:47400/1",
        "tauri://localhost/problem.html",
        "tauri://localhost/",
    ] {
        assert!(!shows.may_go(&url(bad)), "{bad}");
    }
}

/// The buttons of the page for a problem are addresses, and no other page has any.
#[test]
fn only_the_page_for_a_problem_has_buttons() {
    let (shows, pressed) = problem();
    assert!(shows.may_go(&url("tauri://localhost/problem.html")));
    for way in WayOut::ALL {
        assert!(!shows.may_go(&url(way.address())));
        assert!(!page().may_go(&url(way.address())));
        assert!(!Shows::Licenses.may_go(&url(way.address())));
    }
    assert_eq!(*pressed.lock().unwrap(), WayOut::ALL);
    for bad in [
        "tauri://localhost/",
        "tauri://localhost/licenses.html",
        "tauri://localhost/problem.html?x",
        "tauri://elsewhere/problem.html",
        "http://127.0.0.1:47400/",
        "https://example.com/",
    ] {
        assert!(!shows.may_go(&url(bad)), "{bad}");
    }
}

#[test]
fn the_licenses_are_one_page() {
    assert!(Shows::Licenses.may_go(&url("tauri://localhost/licenses.html")));
    assert!(Shows::Licenses.may_go(&url("tauri://localhost/licenses.html#mit")));
    assert!(!Shows::Licenses.may_go(&url("tauri://localhost/problem.html")));
    assert!(!Shows::Licenses.may_go(&url("https://example.com/")));
}

#[test]
fn only_our_own_page_gets_the_key() {
    let key = "nlw_not-a-real-one";
    assert!(page().script().contains(key));
    assert!(!format!("{:?}", problem().0.script()).contains("nlw_"));
    assert!(!Shows::Licenses.script().contains("nlw_"));
    // What the script asks first is tried out in a real window: see tests/tries.rs.
    let script = key_script(Ours::on(47400), key, None);
    assert!(script.contains("location.origin !== \"http://127.0.0.1:47400\""));
}

/// It goes the same way as the key. If the Mac names none, the page finds nothing at all there, and
/// not something that it would have to look at first.
#[test]
fn only_our_own_page_gets_the_region() {
    assert!(page().script().contains("give('givenRegion', \"AT\")"));
    for other in [problem().0, Shows::Licenses] {
        assert!(!other.script().contains("givenRegion"));
    }
    let script = |region| key_script(Ours::on(47400), "nlw_not-a-real-one", region);
    assert!(!script(None).contains("givenRegion"));
    // Behind the same question, and in no other way.
    let region = Region::of("AT");
    let with = script(region.as_ref());
    let asks = with.find("if (window !== window.top || location.origin !== ");
    assert!(asks.unwrap() < with.find("give('givenRegion'").unwrap());
    let without = with.replace("  give('givenRegion', \"AT\")\n", "");
    assert_eq!(without, script(None));
}
