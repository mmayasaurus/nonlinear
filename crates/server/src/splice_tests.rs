use nonlinear_wire::{AiProgram, hook_groups};
use serde_json::Value;

use super::{There, add, look, take_away};

const NON: &str = "/a folder/non";
const CLAUDE: AiProgram = AiProgram::Claude;

fn groups() -> Vec<(&'static str, Value)> {
    hook_groups(CLAUDE, NON, None)
}

/// Settings as people have them, and as nobody would write them.
const FILES: [&str; 20] = [
    "{}",
    "{ }\n",
    "{\n}\n",
    r#"{"model":"x"}"#,
    "{\n  \"model\": \"x\",\n  \"env\": { \"KEY\": \"a, \\\" } ] b\" }\n}\n",
    // Signs in a text that look like the end of it, or like hooks.
    r#"{"a":"x\", \"hooks\": {}, \"b","hooks":{"Stop":[]}}"#,
    r#"{"path":"c:\\","hooks":{}}"#,
    r#"{"\"hooks":[1],"hooks":{"Stop":[{"hooks":[{"command":"say \"hi]\""}]}]}}"#,
    "{\"hooks\":{}}",
    "{\n  \"hooks\": {},\n  \"z\": 1.50,\n  \"a\": [1, 2]\n}",
    "{\n  \"hooks\": {\n  }\n}\n",
    "{\"hooks\":{\"Stop\":[]}}",
    "{\n\t\"hooks\": {\n\t\t\"Stop\": [ ],\n\t\t\"Notification\": []\n\t}\n}",
    "{\"hooks\":{\"Stop\":[{\"hooks\":[{\"type\":\"command\",\"command\":\"say hi\"}]}]}}",
    "{\n  \"hooks\": {\n    \"PreToolUse\": [\n      {\n        \"matcher\": \"Bash\",\n        \"hooks\": [\n          { \"type\": \"command\", \"command\": \"./check.sh\" }\n        ]\n      }\n    ]\n  },\n  \"model\": \"x\"\n}\n",
    "{\"a\":1,\"hooks\":{\"SessionStart\":[{\"hooks\":[]}],\"X\":[{}]},\"b\":2}",
    "{\r\n  \"model\": \"x\"\r\n}\r\n",
    "\n\n  {\"\\u0068ooks\": {\"St\\u006fp\": []}, \"é\": \"ü\"}  \n",
    "{\"a\":{\"hooks\":{\"Stop\":[1]}},\"b\":[[],{},[{\"c\":[]}]]}",
    "{\"hooks\":{\"Stop\":[{\"hooks\":[{\"command\":\"non hook --program codex 2>/dev/null || true\"}]}]}}",
];

#[test]
fn taking_away_gives_back_the_same_bytes() {
    for program in [AiProgram::Muse, AiProgram::Grok] {
        let groups = hook_groups(program, NON, None);
        let before = r#"{"schema_version":1, "keep":true}"#;
        let added = add(Some(before), program, &groups).unwrap();
        assert_eq!(take_away(&added.text, program).unwrap().text, before);
        if program == AiProgram::Muse {
            let new = add(None, program, &groups).unwrap();
            assert_eq!(
                serde_json::from_str::<Value>(&new.text).unwrap()["schema_version"],
                1
            );
            assert!(add(Some(r#"{"schema_version":2}"#), program, &groups).is_err());
        }
    }
    let groups = groups();
    for before in FILES {
        let added = add(Some(before), CLAUDE, &groups).unwrap();
        let all = There {
            some: true,
            fits: true,
            ..There::default()
        };
        assert_eq!(look(&added.text, CLAUDE, &groups), Ok(all), "{before}");
        let none = There {
            missing: groups.len(),
            fits: true,
            ..There::default()
        };
        assert_eq!(look(before, CLAUDE, &groups), Ok(none));
        // Everything that was there still is, for whoever reads it.
        let was: Value = serde_json::from_str(before).unwrap();
        let mut now: Value = serde_json::from_str(&added.text).unwrap();
        for (event, group) in &groups {
            let list = now["hooks"][event].as_array_mut().unwrap();
            let at = list.iter().position(|one| one == group).unwrap();
            list.remove(at);
            if was["hooks"].get(event).is_none() {
                now["hooks"].as_object_mut().unwrap().remove(*event);
            }
        }
        if was.get("hooks").is_none() {
            now.as_object_mut().unwrap().remove("hooks");
        }
        assert_eq!(now, was, "{before}");
        assert_eq!(added.moves, 0, "{before}");
        // And adding them again changes nothing.
        let again = add(Some(&added.text), CLAUDE, &groups).unwrap();
        assert_eq!((again.text.as_str(), again.lines.len()), (&*added.text, 0));

        let taken = take_away(&added.text, CLAUDE).unwrap();
        assert_eq!(taken.text, before);
        assert_eq!(taken.lines, added.lines, "{before}");
        // Whoever has none has nothing taken away.
        let nothing = take_away(before, CLAUDE).unwrap();
        assert_eq!((nothing.text.as_str(), nothing.lines.len()), (before, 0));
    }
}

/// A file from Windows ends its lines in another way.
#[test]
fn our_lines_end_as_those_of_the_file_do() {
    let groups = groups();
    for before in FILES {
        let windows = before.replace("\r\n", "\n").replace('\n', "\r\n");
        let added = add(Some(&windows), CLAUDE, &groups).unwrap();
        if windows.contains('\n') {
            let alone = added.text.replace("\r\n", "");
            assert!(!alone.contains(['\r', '\n']), "{:?}", added.text);
        }
        assert!(added.lines.iter().all(|line| !line.contains('\r')));
        assert_eq!(take_away(&added.text, CLAUDE).unwrap().text, windows);
    }
}

/// In a file that is written as everybody writes it, the lines are whole lines of it.
#[test]
fn the_lines_are_the_ones_that_go_in() {
    let groups = groups();
    let before = "{\n  \"model\": \"x\"\n}\n";
    let added = add(Some(before), CLAUDE, &groups).unwrap();
    assert_eq!(added.lines.len(), groups.len() + 2);
    let mut left: Vec<&str> = added.text.lines().collect();
    left.retain(|line| !added.lines.iter().any(|one| one == line));
    assert_eq!(left.join("\n") + "\n", before);
    assert!(
        added.lines[1]
            .starts_with("    \"SessionStart\": [ {\"hooks\":[{\"command\":\"'/a folder/non' hook")
    );

    // Without a file it is all of the new one.
    let new = add(None, CLAUDE, &groups).unwrap();
    assert_eq!(new.lines.join("\n") + "\n", new.text);
    let value: Value = serde_json::from_str(&new.text).unwrap();
    assert_eq!(value["hooks"].as_object().unwrap().len(), groups.len());
    // Nobody takes the file away again.
    let taken = take_away(&new.text, CLAUDE).unwrap();
    assert_eq!(taken.text, "{\n}\n");
}

/// A program can write its settings anew, in its own order and with its own spaces.
#[test]
fn hooks_are_found_however_the_file_is_written_by_then() {
    let groups = groups();
    let mine =
        r#"{"model":"x","hooks":{"Stop":[{"hooks":[{"type":"command","command":"say hi"}]}]}}"#;
    let added = add(Some(mine), CLAUDE, &groups).unwrap();
    let value: Value = serde_json::from_str(&added.text).unwrap();
    for text in [value.to_string(), format!("{value:#}")] {
        let taken = take_away(&text, CLAUDE).unwrap();
        let left: Value = serde_json::from_str(&taken.text).unwrap();
        assert_eq!(left["model"], "x");
        assert_eq!(left["hooks"]["Stop"].as_array().unwrap().len(), 1);
        assert_eq!(left["hooks"]["Stop"][0]["hooks"][0]["command"], "say hi");
        assert!(!taken.text.contains("/non"), "{}", taken.text);
    }
}

#[test]
fn what_somebody_put_into_the_same_group_stays() {
    let ours = "non hook --program claude 2>/dev/null || true";
    for (list, left) in [
        (
            format!(r#"[{{"command":"{ours}"}},{{"command":"say hi"}}]"#),
            r#"[{"command":"say hi"}]"#,
        ),
        (
            format!(r#"[{{"command":"say hi"}}, {{"command":"{ours}"}}]"#),
            r#"[{"command":"say hi"}]"#,
        ),
    ] {
        let text = format!(r#"{{"hooks":{{"Stop":[{{"hooks":{list}}}]}}}}"#);
        let taken = take_away(&text, CLAUDE).unwrap();
        let expected = format!(r#"{{"hooks":{{"Stop":[{{"hooks":{left}}}]}}}}"#);
        assert_eq!(taken.text, expected);
    }
}

#[test]
fn a_hook_with_two_timeouts_stays_private() {
    let text = add(None, CLAUDE, &groups())
        .unwrap()
        .text
        .replace(r#""timeout":5"#, r#""timeout":999,"timeout":5"#);
    assert!(text.contains("999"));
    let why = take_away(&text, CLAUDE).unwrap_err().0;
    assert!(
        !why.contains("999") && why.contains("non hooks show"),
        "{why}"
    );
}

#[test]
fn a_custom_hook_stays_private() {
    let old = hook_groups(CLAUDE, "/old/non", None);
    let text = add(None, CLAUDE, &old).unwrap().text;
    for field in ["matcher", "extra", "beside", "timeout"] {
        let mut file: Value = serde_json::from_str(&text).unwrap();
        let group = &mut file["hooks"]["PreToolUse"][0];
        if field == "timeout" {
            file["hooks"]["Stop"][0]["hooks"][0]["timeout"] = 3.into();
        } else if field == "beside" {
            group["hooks"][0][field] = "private".into();
        } else {
            group[field] = "private".into();
        }
        let text = file.to_string();
        for result in [
            look(&text, CLAUDE, &groups()).map(drop),
            add(Some(&text), CLAUDE, &groups()).map(drop),
            take_away(&text, CLAUDE).map(drop),
        ] {
            let why = result.unwrap_err().0;
            assert!(!why.contains("private"));
            let event = if field == "timeout" {
                "Stop"
            } else {
                "PreToolUse"
            };
            assert!(
                why.contains(event)
                    && why.contains("non hooks show")
                    && why.contains("take it out"),
                "{why}"
            );
        }
    }
}

#[test]
fn hooks_of_another_nonlinear_are_seen_as_such() {
    let old = hook_groups(CLAUDE, "/old/non", Some("/some data"));
    let text = add(Some("{}"), CLAUDE, &old).unwrap().text;
    assert!(
        text.contains("NONLINEAR_HOME='/some data' /old/non hook --program claude"),
        "{text}"
    );
    let there = look(&text, CLAUDE, &groups()).unwrap();
    assert_eq!((there.some, there.outdated), (false, old.len()));
    assert_eq!(take_away(&text, CLAUDE).unwrap().text, "{}");
    // Those of the other program are none of these.
    let other = look(&text, AiProgram::Codex, &[]).unwrap();
    assert_eq!((other.some, other.outdated), (false, 0));
}

/// Each new one takes the place of one old one. If that doesn't come out even, the old ones
/// have to be taken away first.
#[test]
fn old_ones_are_written_over_where_they_are() {
    let (groups, old) = (groups(), hook_groups(CLAUDE, "/old/non", None));
    for before in FILES {
        let text = add(Some(before), CLAUDE, &old).unwrap().text;
        let there = look(&text, CLAUDE, &groups).unwrap();
        assert!(there.fits && there.outdated == old.len(), "{there:?}");
        let new = add(Some(&text), CLAUDE, &groups).unwrap();
        assert_eq!((new.moves, new.lines.len()), (0, groups.len()), "{before}");
        let there = look(&new.text, CLAUDE, &groups).unwrap();
        assert_eq!((there.missing, there.outdated), (0, 0), "{before}");
        assert_eq!(take_away(&new.text, CLAUDE).unwrap().text, before);
    }
    let text = add(Some("{}"), CLAUDE, &old).unwrap().text;
    let value: Value = serde_json::from_str(&text).unwrap();
    // One that is there twice, one in a group with somebody else's, and one at an event where
    // none belongs any more.
    let odd: [fn(&mut Value); 3] = [
        |hooks| {
            let one = hooks["Stop"][0].clone();
            hooks["Stop"].as_array_mut().unwrap().push(one);
        },
        |hooks| {
            let theirs = serde_json::json!({ "command": "say hi" });
            hooks["Stop"][0]["hooks"]
                .as_array_mut()
                .unwrap()
                .push(theirs);
        },
        |hooks| hooks["Gone"] = hooks["Stop"].clone(),
    ];
    for change in odd {
        let mut value = value.clone();
        change(&mut value["hooks"]);
        let there = look(&value.to_string(), CLAUDE, &groups).unwrap();
        assert!(!there.fits, "{value}");
    }
}

/// Codex counts the groups of an event, and the hooks in each group.
#[test]
fn it_is_said_how_many_hooks_of_others_move() {
    let ours = "non hook --program claude 2>/dev/null || true";
    let group = |commands: &[&str]| {
        let hooks: Vec<_> = commands
            .iter()
            .map(|one| serde_json::json!({ "command": one }))
            .collect();
        serde_json::json!({ "hooks": hooks })
    };
    for (list, moves) in [
        (vec![group(&["a"]), group(&[ours])], 0),
        (vec![group(&[ours]), group(&["a", "b"]), group(&["c"])], 3),
        (vec![group(&["a", ours, "b"]), group(&["c"])], 1),
        (vec![group(&[ours]), group(&[ours]), group(&["a"])], 1),
        (vec![group(&[ours]), group(&[])], 0),
    ] {
        let text = serde_json::json!({ "hooks": { "Stop": list } }).to_string();
        assert_eq!(take_away(&text, CLAUDE).unwrap().moves, moves, "{text}");
    }
}

#[test]
fn what_cant_be_understood_is_left_alone_and_never_quoted() {
    for (text, says) in [
        ("", "Invalid JSON"),
        ("{\n  // a comment\n}", "line 2"),
        ("{\"secret\": oops}", "Invalid JSON"),
        ("{\"a\":1,}", "Invalid JSON"),
        ("[]", "not settings"),
        ("{\"hooks\": []}", "format of these hooks"),
        ("{\"hooks\": {\"Stop\": {}}}", "format of these hooks"),
        ("{\"hooks\": {}, \"hooks\": {}}", "duplicate entry"),
        (
            "{\"hooks\": {\"Stop\": [], \"Stop\": []}}",
            "duplicate entry",
        ),
        ("\u{feff}{}", "byte order mark"),
    ] {
        let why = add(Some(text), CLAUDE, &groups()).unwrap_err().0;
        assert!(why.contains(says), "{text}: {why}");
        assert!(!why.contains("secret") && !why.contains("oops"), "{why}");
    }
}

/// Pasted twice, or some of them lost: what is missing goes in, and nothing else.
#[test]
fn only_what_is_missing_goes_in() {
    let groups = groups();
    let whole = add(Some("{}"), CLAUDE, &groups).unwrap().text;
    let mut value: Value = serde_json::from_str(&whole).unwrap();
    let twice = value["hooks"]["Stop"][0].clone();
    value["hooks"]["Stop"].as_array_mut().unwrap().push(twice);
    value["hooks"].as_object_mut().unwrap().remove("SessionEnd");
    let text = format!("{value:#}");
    assert_eq!(look(&text, CLAUDE, &groups).unwrap().missing, 1);
    let added = add(Some(&text), CLAUDE, &groups).unwrap();
    assert_eq!(added.lines.len(), 1);
    assert!(added.lines[0].contains("SessionEnd"));
    // All of them go, also the one that was there twice.
    let taken = take_away(&added.text, CLAUDE).unwrap();
    let left: Value = serde_json::from_str(&taken.text).unwrap();
    assert_eq!(left, serde_json::json!({}));
}
