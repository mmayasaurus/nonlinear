use serde_json::{Map, Value, json};

use super::{MOST, Said, Words};

fn given(value: Value) -> Map<String, Value> {
    value.as_object().unwrap().clone()
}

fn says(words: &mut Words, call: &str, tool: &str, session: &str, folder: &str) {
    words.hear(&given(json!({
        "program": "claude", "session": session, "folder": folder,
        "tool": format!("mcp__nonlinear__{tool}"), "call": call,
    })));
}

/// The session and the folder of the word that counts.
fn about(words: &mut Words, tool: &str, names: &[&str]) -> Option<(String, String)> {
    match words.about(tool, names) {
        Said::Word(word) => Some((word.session, word.folder.to_str().unwrap().into())),
        Said::Nothing => None,
        Said::Unclear => Some(("?".into(), "?".into())),
    }
}

fn said(session: &str, folder: &str) -> Option<(String, String)> {
    Some((session.into(), folder.into()))
}

#[test]
fn a_word_counts_once_and_for_its_tool() {
    let mut words = Words::default();
    says(&mut words, "c1", "claim", "run-1", "/a");
    assert_eq!(about(&mut words, "done", &[]), None);
    assert_eq!(about(&mut words, "claim", &[]), said("run-1", "/a"));
    assert_eq!(about(&mut words, "claim", &[]), None);
}

#[test]
fn a_hook_that_ran_twice_said_one_thing() {
    let mut words = Words::default();
    says(&mut words, "c1", "claim", "run-1", "/a");
    says(&mut words, "c1", "claim", "run-1", "/a");
    assert_eq!(about(&mut words, "claim", &[]), said("run-1", "/a"));
    assert_eq!(about(&mut words, "claim", &[]), None);
}

#[test]
fn two_calls_at_once_both_work_if_they_come_from_the_same_place() {
    let mut words = Words::default();
    says(&mut words, "c1", "view", "run-1", "/a");
    says(&mut words, "c2", "view", "run-1", "/a");
    assert_eq!(about(&mut words, "view", &[]), said("run-1", "/a"));
    assert_eq!(about(&mut words, "view", &[]), said("run-1", "/a"));
}

#[test]
fn words_that_differ_count_for_nobody_and_the_next_try_works() {
    // Two helpers in two folders at once. Or the owner refused a call, and then the
    // conversation was cleared.
    for (session, folder) in [("run-1", "/b"), ("run-2", "/a")] {
        let mut words = Words::default();
        says(&mut words, "c1", "claim", "run-1", "/a");
        says(&mut words, "c2", "claim", session, folder);
        assert_eq!(about(&mut words, "claim", &[]), said("?", "?"));
        assert_eq!(about(&mut words, "claim", &[]), None);
        says(&mut words, "c3", "claim", session, folder);
        assert_eq!(about(&mut words, "claim", &[]), said(session, folder));
    }
}

#[test]
fn a_call_with_a_name_gets_its_own_word_and_no_other() {
    let mut words = Words::default();
    says(&mut words, "c1", "claim", "run-1", "/a");
    says(&mut words, "c2", "claim", "run-1", "/b");
    assert_eq!(
        about(&mut words, "claim", &["x", "c2"]),
        said("run-1", "/b")
    );
    // From now on it is known that calls have names. One that was refused stays behind,
    // and is never taken for another one's.
    assert_eq!(about(&mut words, "claim", &["c3"]), None);
    assert_eq!(about(&mut words, "claim", &["c1"]), said("run-1", "/a"));
}

/// An agent can call the hook's tool too, and it can know other names that come with a call,
/// such as the session's.
#[test]
fn a_word_with_the_right_name_for_another_tool_isnt_about_this_call() {
    let mut words = Words::default();
    says(&mut words, "a-session", "whatever", "run-1", "/a");
    says(&mut words, "c2", "claim", "run-2", "/b");
    let names = ["a-session", "c2"];
    assert_eq!(about(&mut words, "claim", &names), said("run-2", "/b"));
    // Nor does it show that calls have names.
    let mut words = Words::default();
    says(&mut words, "a-session", "whatever", "run-1", "/a");
    says(&mut words, "c1", "claim", "run-2", "/b");
    assert_eq!(
        about(&mut words, "claim", &["a-session"]),
        said("run-2", "/b")
    );
}

/// The name of a folder can end in a space, and without that it is another one.
#[test]
fn a_folder_is_kept_as_it_comes() {
    let mut words = Words::default();
    says(&mut words, "c1", "claim", " run-1 ", "/a ");
    assert_eq!(about(&mut words, "claim", &[]), said("run-1", "/a "));
}

#[test]
fn what_isnt_filled_in_is_no_word() {
    for (name, value) in [
        ("session", json!("${session_id}")),
        ("session", json!(" ")),
        ("session", json!(null)),
        ("folder", json!("work")),
        ("folder", json!(" ")),
        ("folder", json!("${cwd}")),
        ("tool", json!("")),
        ("call", json!("${tool_use_id}")),
        ("program", json!("another")),
    ] {
        let mut word = given(json!({
            "program": "codex", "session": "run-1", "folder": "/a",
            "tool": "mcp__nonlinear__claim", "call": "c1",
        }));
        word.insert(name.into(), value.clone());
        let mut words = Words::default();
        words.hear(&word);
        assert_eq!(about(&mut words, "claim", &["c1"]), None, "{name}: {value}");
        assert!(!words.has_spoken, "{name}: {value}");
    }
}

#[test]
fn words_that_nobody_fetches_dont_pile_up() {
    let mut words = Words::default();
    for number in 0..3 * MOST {
        says(&mut words, &number.to_string(), "claim", "run-1", "/a");
    }
    assert_eq!(words.waiting.len(), MOST);
    // The oldest go.
    let newest = (3 * MOST - 1).to_string();
    let gone = (2 * MOST - 1).to_string();
    assert_eq!(about(&mut words, "claim", &[&newest]), said("run-1", "/a"));
    assert_eq!(about(&mut words, "claim", &[&gone]), None);
}
