use tauri::Url;

use super::{Part, Problem, WayOut};

#[test]
fn a_button_has_an_address_that_only_stands_for_it() {
    for way in WayOut::ALL {
        let url = Url::parse(way.address()).unwrap();
        assert_eq!(WayOut::of(&url), Some(way));
        assert!(!way.label().is_empty());
    }
    for other in [
        "do:",
        "do:quit?now",
        "do:quit#now",
        "do:Quit",
        "do://quit",
        "do:/quit",
        "do:quit-now",
        "do:begin",
        "http://quit/",
        "tauri://localhost/do:quit",
    ] {
        assert_eq!(WayOut::of(&Url::parse(other).unwrap()), None, "{other}");
    }
}

/// What went wrong may name a folder, and a folder can be called anything.
#[test]
fn the_words_get_to_the_page_as_text() {
    let odd = "</script><script>alert(1)</script> \u{2028} \" \\ `${1}`";
    let problem = Problem {
        title: "Title",
        words: odd.into(),
        steps: vec![odd.into(), "two".into()],
        ways_out: vec![WayOut::TryAgain, WayOut::Quit],
        small: vec![vec![
            Part::Words(odd.into()),
            Part::Way(WayOut::ShowFolder, "look"),
        ]],
    };
    let script = problem.script();
    let json = script
        .split_once("value: ")
        .and_then(|(_, rest)| rest.rsplit_once(", configurable"))
        .map(|(json, _)| json)
        .unwrap();
    let read: serde_json::Value = serde_json::from_str(json).unwrap();
    let button = |label, address| serde_json::json!({ "label": label, "address": address });
    assert_eq!(
        read,
        serde_json::json!({
            "title": "Title", "words": odd, "steps": [odd, "two"],
            "buttons": [button("Try again", "do:try-again"), button("Quit", "do:quit")],
            "small": [[odd, button("look", "do:show-folder")]],
        })
    );
    let page = include_str!("../pages/problem.js");
    assert!(!page.contains("innerHTML") && !page.contains("insertAdjacent"));
}

/// The app does only what the page that it shows has a button for.
#[test]
fn a_problem_offers_what_it_has_buttons_for() {
    let problem = Problem {
        title: "",
        words: String::new(),
        steps: Vec::new(),
        ways_out: vec![WayOut::Quit],
        small: vec![Vec::new(), vec![Part::Way(WayOut::TryAgain, "try again")]],
    };
    let offers = WayOut::ALL.map(|way| problem.offers(way));
    let all = WayOut::ALL.map(|way| [WayOut::Quit, WayOut::TryAgain].contains(&way));
    assert_eq!(offers, all);
}
