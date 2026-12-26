use std::path::Path;

use nonlinear_core::CoreError;
use tauri::Url;

use super::{Problem, WayOut};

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
    let problem = Problem::at_the_start(&CoreError::Invalid(odd.into()));
    let script = problem.script();
    let json = script
        .split_once("value: ")
        .and_then(|(_, rest)| rest.rsplit_once(", configurable"))
        .map(|(json, _)| json)
        .unwrap();
    let read: serde_json::Value = serde_json::from_str(json).unwrap();
    assert_eq!(read["words"], odd);
    let page = include_str!("../pages/problem.js");
    assert!(!page.contains("innerHTML") && !page.contains("insertAdjacent"));
}

#[test]
fn a_problem_says_what_happened_and_has_a_way_out() {
    let why = CoreError::Internal("The folder was moved. So it stopped. Put it back.".into());
    let stopped = Problem::while_it_ran(&why);
    assert_eq!(stopped.title, "Nonlinear has stopped");
    assert_eq!(stopped.words, why.to_string());
    let start = Problem::at_the_start(&why);
    assert_eq!(start.title, "Nonlinear can’t start");
    let gone = Problem::gone(Path::new("/where/it/was"), false);
    assert!(gone.words.contains("/where/it/was"), "{}", gone.words);
    let no_database = Problem::gone(Path::new("/where/it/was"), true);
    let finishing = Problem::still_finishing();
    assert!(!finishing.words.contains("already open"));
    for problem in [stopped, start, gone, no_database, finishing] {
        assert_eq!(problem.ways_out[0], WayOut::TryAgain);
        assert!(problem.ways_out.contains(&WayOut::Quit));
        assert!(problem.small.contains("agents"));
    }
}
