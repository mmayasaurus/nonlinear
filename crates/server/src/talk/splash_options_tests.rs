#![allow(clippy::unwrap_used)]

use super::*;
use serde_json::json;

fn start(settings: Value) -> Tuning {
    serde_json::from_value(settings).unwrap()
}

fn free(line: &str) -> Result<Looked, String> {
    look(&start(json!({ MORE: line })))
}

/// The options of the line, without the two that shut it in.
fn args(looked: &Looked) -> Vec<&str> {
    let all = looked.args.iter().map(String::as_str);
    all.filter(|one| !["--offline", "--no-webui"].contains(one))
        .collect()
}

#[test]
fn every_option_of_the_list_comes_out_exactly_as_it_was_written() {
    let mut names: Vec<&str> = OPTIONS.iter().map(|(name, _)| *name).collect();
    names.dedup();
    assert_eq!(names.len(), 56, "one is there twice");
    for (name, rule) in OPTIONS {
        let value = match rule {
            Fine(Nothing) => None,
            Fine(One(all)) => Some(all[0].to_owned()),
            Fine(Size(_)) => Some("28G".into()),
            Fine(Tokens) => Some("48K".into()),
            Fine(Time) => Some("90s".into()),
            Fine(Number(from, ..)) => Some(from.max(1.0).to_string()),
            Fine(Text) | Yes(_) | NotHere(_) => Some("some words".into()),
        };
        let line = match &value {
            Some(value) => format!("{name} '{value}'"),
            None => name.to_owned(),
        };
        let expected = match &value {
            Some(value) => format!("{name}={value}"),
            None => name.to_owned(),
        };
        match (rule, free(&line)) {
            (Fine(_), Ok(looked)) => {
                assert_eq!(args(&looked), [&expected], "{name}");
                assert_eq!(looked.opens, [], "{name}");
            }
            (Yes(words), Ok(looked)) => {
                assert_eq!(args(&looked), [&expected], "{name}");
                assert_eq!(looked.opens[0].words, words);
                assert!(!looked.opens[0].is_unknown);
            }
            (NotHere(why), Err(said)) => assert!(said.ends_with(why), "{said}"),
            (_, other) => panic!("{name}: {other:?}"),
        }
    }
}

#[test]
fn what_lets_somebody_in_or_out_never_gets_by_under_another_spelling() {
    for line in [
        "--host 0.0.0.0",
        "--host=0.0.0.0",
        "--HOST 0.0.0.0",
        "--Port=8000",
        "--por 8000",
        "--api-key x",
        "--api-ke x",
        "--API-KEY=x",
        "--allowed-origin '*'",
        "--allowed-hos x",
        // Shortened so far that it could be one of several: the strictest one counts.
        "--allow x",
        "--no-web",
        "--offlin",
        "--gpu-share 80 --host 0.0.0.0",
        "\"--host\" 0.0.0.0",
        "--mode x",
    ] {
        assert!(free(line).is_err(), "{line}");
    }
    // What reads or writes somewhere, and what nobody has looked at, needs a yes.
    for line in [
        "--lora /a",
        "--LORA /a",
        "--chat-template-fil /a",
        "--cache-dir=/a",
        "--persistent-cache",
        "--brand-new",
        "--brand-new=1",
        "--Gpu-Share 80",
    ] {
        assert_eq!(free(line).unwrap().opens.len(), 1, "{line}");
    }
}

#[test]
fn a_value_that_doesnt_fit_is_said_before_it_starts() {
    for line in [
        "--gpu-share 20",
        "--gpu-share lots",
        "--max-concurrent-requests 65",
        "--kv-format x",
        "--max-context 48Q",
        "--idle-release soon",
        "--language-only yes",
        "--weights",
        "--gpu-share 80 90",
        "80",
        "--gpu-share \"80",
    ] {
        assert!(free(line).is_err(), "{line}");
    }
    for line in [
        "--idle-release off",
        "--idle-release 1.5h",
        "--max-context 1M",
        "--max-cache-disk 0",
        "--strict-thinking",
        "--strict-thinking on",
        "",
        "  \n ",
    ] {
        assert!(free(line).is_ok(), "{line}: {:?}", free(line));
    }
}

#[test]
fn nothing_in_the_line_can_hide_what_comes_after_it() {
    for line in [
        "--served-model-name \"x\n\n\ny\"",
        "--served-model-name \"x\u{202e}y\"",
        // Unicode's own signs for a new line and a new paragraph.
        "--served-model-name \"x\u{2028}y\"",
        "--lora '/a\u{2029}/b'",
        "--brand-new \"x\ny\"",
        "\"--brand\nnew\" 1",
        "\"--brand new\" 1",
        &format!("--{}", "x".repeat(200)),
    ] {
        assert!(free(line).is_err(), "{line:?}");
    }
    let hosts = json!({ PORT: "8010", ALLOWED_HOST: "a\u{7}b" });
    assert!(look(&start(hosts)).is_err());
    // The third letter is a Cyrillic one, and looks like ours.
    for page in ["https://ex\u{430}mple.com", "https://example.com other"] {
        let pages = json!({ PORT: "8010", ALLOWED_ORIGIN: page });
        assert!(look(&start(pages)).is_err(), "{page}");
    }
}

#[test]
fn everything_that_opens_something_is_off_until_its_own_switch() {
    let looked = look(&Tuning::default()).unwrap();
    assert_eq!(looked.args, ["--offline", "--no-webui"]);
    assert_eq!(
        (looked.opens, looked.port, looked.host),
        (vec![], None, None)
    );
    let opens = |settings: Value| {
        let looked = look(&start(settings)).unwrap();
        let opens = looked.opens.into_iter().map(|one| one.words);
        (looked.args, opens.collect::<Vec<_>>())
    };
    assert_eq!(
        opens(json!({ INTERNET: true })),
        (
            vec!["--no-webui".into()],
            vec!["may use the internet".into()]
        )
    );
    let (args, words) = opens(json!({
        PORT: "8010", PAGE: true, HOST: "0.0.0.0", ALLOWED_HOST: "a-box\nanother",
        ALLOWED_ORIGIN: "https://example.com"
    }));
    assert_eq!(
        args,
        [
            "--offline",
            "--allowed-host=a-box",
            "--allowed-host=another",
            "--allowed-origin=https://example.com"
        ]
    );
    // Each name for itself, so that the owner sees every one.
    assert_eq!(words.len(), 6);
    // Without a port none of the others means anything.
    for one in [
        json!({ PAGE: true }),
        json!({ HOST: "0.0.0.0" }),
        json!({ ALLOWED_HOST: "a-box" }),
        json!({ ALLOWED_ORIGIN: "*" }),
        json!({ PORT: "0" }),
        json!({ PORT: "65536" }),
        json!({ PORT: "x" }),
        json!({ PORT: "8010", HOST: "unix:/a" }),
        json!({ "not_there": 1 }),
    ] {
        assert!(look(&start(one.clone())).is_err(), "{one}");
    }
    // Which port is the owner's to choose, and not every one is free.
    assert_eq!(look(&start(json!({ PORT: "80" }))).unwrap().port, Some(80));
    // Nobody else comes in at this Mac's own address.
    let (_, words) = opens(json!({ PORT: "8010", HOST: "127.0.0.1" }));
    assert_eq!(words.len(), 1);
    // Another value is something else to say yes to.
    let one = look(&start(json!({ MORE: "--lora /a" }))).unwrap();
    let two = look(&start(json!({ MORE: "--lora /b" }))).unwrap();
    assert_ne!(one.opens, two.opens);
}

#[test]
fn what_the_page_shows_is_on_the_list_and_takes_what_it_offers() {
    for setting in can_start() {
        let name = setting.name().to_owned();
        if !name.starts_with("--") {
            continue;
        }
        let known = OPTIONS.iter().find(|(one, _)| *one == name).unwrap();
        assert!(matches!(known.1, Fine(_)), "{name}");
        let values: Vec<Value> = match setting {
            ChatSetting::Pick { choices, .. } => {
                choices.into_iter().map(|one| json!(one.value)).collect()
            }
            ChatSetting::Number {
                from, to, usual, ..
            } => vec![json!(from), json!(to), json!(usual)],
            ChatSetting::Switch { .. } => vec![json!(true), json!(false)],
            _ => vec![json!("")],
        };
        for value in values {
            let looked = look(&start(json!({ &name: value })));
            assert_eq!(looked.unwrap().opens, [], "{name}");
        }
    }
    let four = look(&start(json!({ AT_ONCE: 4.0 }))).unwrap();
    assert_eq!(args(&four), ["--max-concurrent-requests=4"]);
}
