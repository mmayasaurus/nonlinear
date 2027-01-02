//! Whatever tells an agent to type `non …` has to name something that exists. This
//! finds every such place in the sources and lets `non` read it.

use std::collections::BTreeSet;
use std::ffi::OsString;
use std::fs;
use std::path::Path;

use crate::args::{NotRead, read};

/// The text of a source as somebody gets to read it: without the comments, and with
/// lines that are only broken in the source in one piece.
fn as_read(source: &str) -> String {
    let code: Vec<&str> = source
        .lines()
        .filter(|line| !line.trim_start().starts_with("//") || line.contains("non COMMAND"))
        .collect();
    let mut text = String::new();
    // The prefix may include the app’s path and the agent’s name.
    let mut parts = code.join("\n").replace("{non}", "non");
    // Where a text ends, a mention in it ends too.
    parts = parts.replace("\\\"", "\u{1}").replace('"', "\u{2}");
    let mut rest = parts.as_str();
    while let Some((before, after)) = rest.split_once('\\') {
        text.push_str(before);
        rest = match after.chars().next() {
            Some('\n') => after.trim_start(),
            Some('n') => {
                text.push('\n');
                &after[1..]
            }
            _ => after,
        };
    }
    text + rest
}

/// Every command that a text mentions, in words of made-up values.
fn mentioned(text: &str) -> Vec<Vec<String>> {
    let starts = text.match_indices("non ").filter(|(at, _)| {
        let before = text[..*at].chars().next_back();
        !before.is_some_and(|c| c.is_alphanumeric() || "-_.".contains(c))
    });
    starts
        .filter_map(|(at, _)| {
            let after = &text[at + "non ".len()..];
            let end = after.find(['`', '\n', '\u{2}']).unwrap_or(after.len());
            words(&after[..end])
        })
        .collect()
}

/// The words that belong to a command. What comes after them is a sentence that goes on.
fn words(after: &str) -> Option<Vec<String>> {
    let mut words: Vec<String> = Vec::new();
    // The texts that stand in quotes, such as "What you did", are one word.
    let mut quoted = false;
    for word in after.split_inclusive([' ', '\u{1}']) {
        if let Some(word) = word.strip_suffix('\u{1}') {
            if quoted && let Some(last) = words.last_mut() {
                last.push_str(word);
            } else {
                words.push(word.into());
            }
            quoted = !quoted;
            continue;
        }
        if quoted {
            words.last_mut()?.push_str(word);
            continue;
        }
        let word = word.trim_end();
        if word.is_empty() {
            continue;
        }
        let bare = word.trim_end_matches(['.', ',', ':', ';', ')', '?']);
        let is_first = words.is_empty();
        let is_value = words.last().is_some_and(|last| last.starts_with("--"))
            || matches!(
                (words.first().map(String::as_str), words.len()),
                (Some("react" | "vote" | "opinion" | "check-log"), 2) | (Some("set"), 2 | 3)
            );
        let is_sub = words == ["ask"] && matches!(bare, "list" | "answered");
        let is_ours = bare.starts_with("--")
            || bare.starts_with('{')
            || bare.contains('/')
            || bare.contains(|c: char| c.is_ascii_uppercase())
                && !bare.contains(|c: char| c.is_ascii_lowercase());
        if !(is_first || is_value || is_sub || is_ours) || bare.is_empty() {
            break;
        }
        words.push(bare.into());
        if bare.len() < word.len() {
            break;
        }
    }
    let is_command =
        |first: &String| first.starts_with(|c: char| c.is_ascii_lowercase() || c == '-');
    words.first().is_some_and(is_command).then_some(words)
}

/// Puts something in the place of what only says what belongs there.
fn filled(words: &[String]) -> Vec<OsString> {
    let number = |at: usize| {
        let before = at.checked_sub(1).and_then(|before| words.get(before));
        matches!(
            before.map(String::as_str),
            Some(
                "save"
                    | "merge"
                    | "--after"
                    | "--at"
                    | "canvas"
                    | "--canvas"
                    | "--file"
                    | "--limit"
                    | "--line"
                    | "--live-list"
                    | "--live-offset"
                    | "--version"
                    | "--revision"
                    | "--page"
                    | "--before"
                    | "--change"
                    | "note"
                    | "answered"
                    | "suggestion"
            )
        )
    };
    let fill = |(at, word): (usize, &String)| match word.as_str() {
        "NUMBER" | "FILE-NUMBER" | "SIZE" => "7".into(),
        word if word.starts_with('{') && number(at) => "7".into(),
        word if word.starts_with('{') => "TST-1".into(),
        word => word.into(),
    };
    // None of them is needed.
    let options = |(_, word): &(usize, &String)| *word != "[OPTIONS]";
    let words = words.iter().enumerate().filter(options);
    words.map(fill).collect()
}

/// Why this can't be typed, if it can't.
fn why_not(words: &[String]) -> Option<String> {
    let mut given = filled(words);
    // Only its name, as in "with non comment".
    if words.len() == 1 {
        given.push("--help".into());
    }
    match read(&given) {
        Err(NotRead::Wrong(why)) => Some(why),
        _ => None,
    }
}

fn sources() -> Vec<(String, String)> {
    let crates = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
    let mut sources = Vec::new();
    for name in ["core", "server", "wire", "non"] {
        for file in fs::read_dir(crates.join(name).join("src")).unwrap() {
            let path = file.unwrap().path();
            let file = path.file_name().unwrap().to_str().unwrap().to_owned();
            let named = format!("{name}/{file}");
            if file.ends_with(".rs") && !file.ends_with("_tests.rs") && !path.is_dir() {
                sources.push((named, as_read(&fs::read_to_string(path).unwrap())));
            } else if file == "help.txt" {
                let text = fs::read_to_string(path).unwrap();
                sources.push((named, text.replace('"', "\u{1}")));
            }
        }
    }
    sources
}

#[test]
fn every_command_that_is_mentioned_exists() {
    let mut found: BTreeSet<(String, String)> = BTreeSet::new();
    let mut wrong = Vec::new();
    for (file, text) in sources() {
        for words in mentioned(&text) {
            if let Some(why) = why_not(&words) {
                wrong.push(format!("{file}: non {}\n{why}", words.join(" ")));
            }
            found.insert((file.clone(), words.join(" ")));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n\n"));
    // Whether it looks in the right places at all.
    for (file, words) in [
        (
            "non/help.txt",
            "page TITLE --live --live-list 2 --live-offset 50",
        ),
        ("core/brief.rs", "brief {id} --part {}"),
        ("core/crew.rs", "sign-on --take-over"),
        ("core/crew.rs", "run --agent NAME -- COMMAND"),
        (
            "non/words.rs",
            "handoff {id} --tried TEXT --works TEXT --next TEXT",
        ),
        ("core/notices.rs", "view {only}"),
        ("non/words.rs", "check {id} --fail TEXT"),
        ("non/commands.rs", "ask answered {number} ANSWER"),
        (
            "non/help.txt",
            "handoff ABC-12 --tried … --works … --next …",
        ),
    ] {
        let there = found.contains(&(file.into(), words.into()));
        assert!(there, "{file} should mention `non {words}`: {found:#?}");
    }
}

#[test]
fn a_mention_of_something_else_would_be_noticed() {
    let text = as_read(
        "// non nothing\nformat!(\"Run: non clam {id} \\\n         --hard, or `non view`.\\nnon \
         save {file} --to PATH and go on, or non clam\")",
    );
    let found = mentioned(&text);
    let expected = [
        &["clam", "{id}", "--hard"][..],
        &["view"],
        &["save", "{file}", "--to", "PATH"],
        &["clam"],
    ];
    assert_eq!(found, expected);
    assert_eq!(filled(&found[2]), ["save", "7", "--to", "PATH"]);
    let wrong: Vec<bool> = found.iter().map(|words| why_not(words).is_some()).collect();
    assert_eq!(wrong, [true, false, false, true]);
}
