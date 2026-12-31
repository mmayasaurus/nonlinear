use std::sync::{Arc, Mutex};

use tauri::{Url, WebviewUrl};

use super::{CHAT, LEAST, Shows, USUAL, chat_of, is_same_chat, key_script, sizes_at};
use crate::address::Ours;
use crate::problem::WayOut;
use crate::reasons;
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
        problem: reasons::still_finishing(),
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

/// A chat in a window of its own is as small as it was drawn. Every other page needs more room,
/// and so does an address that only looks like that of a chat.
#[test]
fn a_chats_window_can_be_620_by_640_and_every_other_one_stays_at_960_by_640() {
    assert_eq!((CHAT.width, CHAT.height), (620.0, 640.0));
    assert_eq!((LEAST.width, LEAST.height), (960.0, 640.0));
    for chat in ["/chat/1", "/chat/12?view=x", "/chat/9007199254740991"] {
        let url = Ours::on(47400).page(chat).unwrap();
        assert_eq!(sizes_at(Some(&url)), (CHAT, CHAT), "{chat}");
    }
    for other in [
        "/",
        "/chats",
        "/chat",
        "/chat/",
        "/chat/0",
        "/chat/012",
        "/chat/twelve",
        "/chat/12/files",
        "/chat/90071992547409911",
        "/issue/TST-12",
        "/issue/chat/12",
        "/?to=/chat/12",
    ] {
        let url = Ours::on(47400).page(other).unwrap();
        assert_eq!(sizes_at(Some(&url)), (USUAL, LEAST), "{other}");
    }
    // The pages that come with the app have no server, and no chat either.
    for own in ["tauri://localhost/problem.html", "tauri://localhost/chat/1"] {
        assert_eq!(sizes_at(Some(&url(own))), (USUAL, LEAST), "{own}");
    }
    // A page that didn't load has no address.
    assert_eq!(sizes_at(None), (USUAL, LEAST));
}

/// `build` gives a window the size that belongs to where it begins.
#[test]
fn a_window_knows_its_size_before_it_is_made() {
    let begins = |address: &str| Shows::Page {
        ours: Ours::on(47400),
        key: "nlw_not-a-real-one".into(),
        region: None,
        url: Ours::on(47400).page(address).unwrap(),
    };
    assert_eq!(begins("/chat/12").sizes(), (CHAT, CHAT));
    assert_eq!(begins("/chats").sizes(), (USUAL, LEAST));
    let quick = begins("/quick");
    assert!(quick.may_go(&url("http://127.0.0.1:47400/quick")));
    assert!(!quick.may_go(&url("http://127.0.0.1:47400/preferences")));
    for path in ["/quick", "/quick/", "/quick/extra"] {
        assert!(!page().may_go(&url(&format!("http://127.0.0.1:47400{path}"))));
    }
    assert_eq!(Shows::Licenses.sizes(), (USUAL, LEAST));
    assert_eq!(problem().0.sizes(), (USUAL, LEAST));
}

/// A chat's own window is known by its number, whatever stands behind it (`?…` or `#…`).
#[test]
fn a_chats_window_is_known_by_its_number() {
    let ours = Ours::on(47400);
    let at = |address: &str| ours.page(address).unwrap();
    let plain = at("/chat/12");
    for same in [
        "/chat/12",
        "/chat/12?view=x",
        "/chat/12#part",
        "/chat/12?view=x#part",
    ] {
        assert_eq!(chat_of(&at(same)), Some(12), "{same}");
        assert!(is_same_chat(ours, &plain, &at(same)), "{same}");
        assert!(is_same_chat(ours, &at(same), &plain), "{same}");
    }
    assert!(is_same_chat(ours, &at("/chat/12?a=1"), &at("/chat/12#b")));
    // Another chat, another page, or a backup copy on another port is not the same window.
    assert!(!is_same_chat(ours, &plain, &at("/chat/13")));
    assert!(!is_same_chat(
        ours,
        &at("/issues/TST-1"),
        &at("/issues/TST-1")
    ));
    assert!(!is_same_chat(
        ours,
        &plain,
        &Ours::on(47401).page("/chat/12").unwrap()
    ));
    assert!(!is_same_chat(
        ours,
        &plain,
        &url("tauri://localhost/chat/12")
    ));
}
