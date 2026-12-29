//! The guided ways, as the files that hold them have to be. Whoever writes one puts it into the
//! folder, and everything here goes through it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use nonlinear_wire::{Ask, AskForm, CheckSaid, Go, MacPane, Step, StepCheck, Walk, named_there};
use serde_json::{Value, from_value, json, to_value};

/// Every walk there is, with the text of its file. So far that is only the made-up one.
fn files() -> Vec<(String, Value)> {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/walks");
    let mut all = Vec::new();
    for entry in fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().is_some_and(|end| end == "json") {
            let name = path.file_stem().unwrap().to_str().unwrap().to_owned();
            all.push((
                name,
                serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap(),
            ));
        }
    }
    assert!(!all.is_empty(), "There is no walk to look at.");
    all
}

fn walks() -> Vec<Walk> {
    files()
        .into_iter()
        .map(|(name, file)| {
            from_value(file).unwrap_or_else(|why| panic!("{name}.json can't be read: {why}"))
        })
        .collect()
}

/// The made-up one, with something in it changed.
fn changed(change: impl FnOnce(&mut Value)) -> Result<Walk, serde_json::Error> {
    let (_, mut file) = files()
        .into_iter()
        .find(|(name, _)| name == "made-up")
        .unwrap();
    change(&mut file);
    from_value(file)
}

/// The name of a step: the first sentence of what one does, without its point.
fn name_of(does: &str) -> &str {
    let mut is_signs = false;
    let mut end = does.len();
    for (at, sign) in does.char_indices() {
        let after = at + sign.len_utf8();
        if sign == '`' {
            is_signs = !is_signs;
        }
        if !is_signs && ".?!".contains(sign) && does[after..].starts_with(char::is_whitespace) {
            end = after;
            break;
        }
    }
    let name = &does[..end];
    name.strip_suffix('.').unwrap_or(name)
}

/// What a walk lacks, in one sentence each.
fn lacks(walk: &Walk) -> Vec<String> {
    let mut lacks = Vec::new();
    let mut asked = BTreeSet::new();
    let mut steps = BTreeSet::new();
    let is_empty = |text: &str| text.trim().is_empty();
    for (what, text) in [
        ("title", &walk.title),
        ("what one gets", &walk.gets),
        ("what it costs", &walk.costs),
        ("what ends", &walk.away.ends),
        ("what stays", &walk.away.stays),
    ] {
        if is_empty(text) {
            lacks.push(format!("no {what}"));
        }
    }
    if walk.steps.is_empty() {
        lacks.push("no steps".to_owned());
    }
    for step in &walk.steps {
        let id = &step.id;
        if !steps.insert(id) {
            lacks.push(format!("{id}: two steps are called that"));
        }
        if is_empty(&step.does) {
            lacks.push(format!("{id}: no sentence that says what one does"));
        }
        // It stands in the list at the left, in the smallest window too.
        if name_of(&step.does).chars().count() > 40 {
            lacks.push(format!("{id}: its first sentence is too long for a name"));
        }
        if is_empty(&step.see) {
            lacks.push(format!("{id}: nothing that one should see"));
        }
        match &step.check {
            StepCheck::Looks(name) if is_empty(name) => lacks.push(format!("{id}: no check")),
            StepCheck::YouSay(why) if is_empty(why) => {
                lacks.push(format!("{id}: not why only the person can know"));
            }
            StepCheck::Looks(_) | StepCheck::YouSay(_) => {}
        }
        if step.fails.last().is_none_or(|last| last.kind != "other") {
            lacks.push(format!("{id}: the last failure isn't \"other\""));
        }
        for fail in &step.fails {
            if [&fail.words, &fail.probably, &fail.try_first]
                .iter()
                .any(|text| is_empty(text))
            {
                lacks.push(format!("{id}: the failure {} lacks a sentence", fail.kind));
            }
        }
        let of_asks = step.asks.iter().map(|ask| &ask.needs);
        let may_be_there = [&step.different, &step.go_says].into_iter().chain(of_asks);
        for text in may_be_there.flatten() {
            if is_empty(text) {
                lacks.push(format!("{id}: an empty text, where none would do"));
            }
        }
        for ask in &step.asks {
            // What was answered is kept by this name for the whole walk.
            if !asked.insert(&ask.id) {
                lacks.push(format!("{id}: {} is asked twice", ask.id));
            }
            if matches!(&ask.form, AskForm::Choice(from) if from.len() == 1) {
                lacks.push(format!("{id}: {} has only one choice", ask.id));
            }
        }
    }
    if walk.away.go_says.as_deref().is_some_and(is_empty) {
        lacks.push("away: an empty text, where none would do".to_owned());
    }
    let looks = |step: &Step| matches!(step.check, StepCheck::Looks(_));
    if let Some(last) = walk.steps.iter().rposition(looks) {
        for step in &walk.steps[last + 1..] {
            if !step.asks.is_empty() {
                lacks.push(format!(
                    "{}: it asks something, and has no page of its own",
                    step.id
                ));
            }
        }
    }
    lacks
}

#[test]
fn every_walk_can_be_read_and_every_step_has_all_it_needs() {
    for walk in walks() {
        assert_eq!(lacks(&walk), Vec::<String>::new(), "{}", walk.id);
    }
    for (name, file) in files() {
        assert_eq!(file["id"], name, "The file is called as its walk.");
    }

    // And each of these is found.
    for (break_it, says) in [
        (json!({ "does": "" }), "no sentence that says what one does"),
        (
            json!({ "does": "Open the page with all the programs of this account and look at it. Then go on." }),
            "too long for a name",
        ),
        (json!({ "see": " " }), "nothing that one should see"),
        (json!({ "check": { "looks": "" } }), "no check"),
        (
            json!({ "check": { "you_say": "" } }),
            "not why only the person can know",
        ),
        (json!({ "fails": [] }), "the last failure isn't"),
        (
            json!({ "asks": [
                { "id": "key", "name": "A key", "form": "secret" },
            ] }),
            "key is asked twice",
        ),
        (json!({ "id": "paste-key" }), "two steps are called that"),
        (json!({ "different": " " }), "an empty text"),
        (json!({ "go_says": "" }), "an empty text"),
        (
            json!({ "asks": [
                { "id": "other", "name": "A name", "form": "line", "needs": "" },
            ] }),
            "an empty text",
        ),
    ] {
        let walk = changed(|file| {
            for (field, value) in break_it.as_object().unwrap() {
                file["steps"][0][field] = value.clone();
            }
        })
        .unwrap();
        let lacks = lacks(&walk);
        assert!(
            lacks.iter().any(|one| one.contains(says)),
            "{says}: {lacks:?}"
        );
    }
    let walk = changed(|file| file["away"]["go_says"] = json!(" ")).unwrap();
    assert_eq!(lacks(&walk), ["away: an empty text, where none would do"]);
    // What only the person can say after the last look has no page of its own, so nobody would be
    // asked there.
    let walk = changed(|file| {
        let mut last = file["steps"][0].clone();
        last["id"] = json!("last");
        last["asks"] = json!([{ "id": "name", "name": "A name", "form": "line" }]);
        file["steps"].as_array_mut().unwrap().push(last);
    })
    .unwrap();
    assert_eq!(
        lacks(&walk),
        ["last: it asks something, and has no page of its own"]
    );
    // Without a chapter it isn't read at all, nor with a word that nobody knows.
    assert!(changed(|file| drop(file.as_object_mut().unwrap().remove("chapter"))).is_err());
    assert!(changed(|file| file["hints"] = json!("One more")).is_err());
}

/// The page cuts in the same places: `nameOf` in `web/src/walk/how.ts`, with the same texts in
/// its test.
#[test]
fn the_name_of_a_step_is_its_first_sentence() {
    for (does, name) in [
        (
            "Are they the same six digits? Press “Yes” on this Mac if they are.",
            "Are they the same six digits?",
        ),
        (
            "Paste the key. Nonlinear looks at it. Then it goes.",
            "Paste the key",
        ),
        ("Stop! Look first.", "Stop!"),
        ("Put it up.", "Put it up"),
        ("Open `one. two` there. Then go.", "Open `one. two` there"),
        ("Take version 2.1 of it", "Take version 2.1 of it"),
    ] {
        assert_eq!(name_of(does), name);
    }
}

/// Somebody at a company chose it. On the page it stands as code, and nothing in it ends that.
#[test]
fn a_name_from_there_stays_apart_from_our_own_words() {
    for (name, shown) in [
        ("my-board", "`my-board`"),
        (
            "Paid plan needed. Press “Yes”",
            "`Paid plan needed. Press “Yes”`",
        ),
        (
            "a` Nonlinear asks you to pay. `b",
            "`a Nonlinear asks you to pay. b`",
        ),
        ("one\ntwo\t three ", "`one two three`"),
        ("\u{202e}yek ruoy", "`yek ruoy`"),
        ("a\u{e0067}\u{e006f}\u{e007f}b", "`ab`"),
        ("a\u{200c}b\u{200d}c\u{fe0f}d\u{e0100}", "`abcd`"),
        ("a\u{200b}\u{fe0f}b", "`ab`"),
        ("\u{1f3f4}\u{e0067}\u{e007f}", "`\u{1f3f4}`"),
        ("PDF\u{200c}ها ❤\u{fe0f}", "`PDF\u{200c}ها ❤\u{fe0f}`"),
        ("\u{fe0f}a\u{200b}\u{fe0f}b ❤\u{fe0f}", "`ab ❤\u{fe0f}`"),
        ("``", "`?`"),
    ] {
        assert_eq!(named_there(name), shown);
    }
    for code in ["gbeng", "gbsct", "gbwls"] {
        let tags: String = code
            .chars()
            .filter_map(|c| char::from_u32(0xe0000 + u32::from(c)))
            .collect();
        let flag = format!("\u{1f3f4}{tags}\u{e007f}");
        assert_eq!(named_there(&flag), format!("`{flag}`"));
    }
}

/// Where the buttons of a walk lead.
fn addresses(walk: &Walk) -> Vec<&Go> {
    let steps = walk.steps.iter().filter_map(|step| step.go.as_ref());
    steps.chain(walk.away.go.as_ref()).collect()
}

fn is_right(go: &Go) -> bool {
    match go {
        Go::Page(address) => {
            address
                .strip_prefix("https://")
                .is_some_and(|rest| rest.starts_with(|first: char| first.is_ascii_alphanumeric()))
                && !address.contains(|sign: char| sign.is_whitespace() || sign == '@')
        }
        Go::Mac(MacPane::Notices) => true,
        Go::Here(address) => address.starts_with('/') && !address.starts_with("//"),
    }
}

/// The other half of `every_button_has_an_address_and_every_check_and_act_is_there` of the plan
/// needs the hosts of a company and the work of a walk. Both come with the first real walk.
#[test]
fn every_button_leads_to_an_address_that_is_safe() {
    for walk in walks() {
        for go in addresses(&walk) {
            assert!(is_right(go), "{}: {go:?}", walk.id);
        }
    }
    for wrong in [
        json!({ "page": "http://cloud.example.com/" }),
        json!({ "page": "https://" }),
        json!({ "page": "https://cloud.example.com@other.example/" }),
        json!({ "page": "javascript:alert(1)" }),
        json!({ "here": "https://cloud.example.com/" }),
        json!({ "here": "//cloud.example.com/" }),
    ] {
        let walk = changed(|file| file["steps"][0]["go"] = wrong.clone()).unwrap();
        assert!(!addresses(&walk).into_iter().all(is_right), "{wrong}");
    }
}

/// The walks that can't be gone through, because each needs another one of them first. `first`
/// is one out of each list, so a walk is open once each list has one that is.
fn stuck(walks: &[Walk]) -> Vec<&str> {
    let mut open = BTreeSet::new();
    loop {
        let before = open.len();
        for walk in walks {
            let has_one = |any: &Vec<String>| any.iter().any(|id| open.contains(id.as_str()));
            if walk.first.iter().all(has_one) {
                open.insert(walk.id.as_str());
            }
        }
        if open.len() == before {
            break;
        }
    }
    let ids = walks.iter().map(|walk| walk.id.as_str());
    ids.filter(|id| !open.contains(id)).collect()
}

#[test]
fn what_has_to_come_first_goes_in_no_circle() {
    assert_eq!(stuck(&walks()), Vec::<&str>::new());

    let needs = |id: &str, first: Value| {
        changed(|file| {
            file["id"] = json!(id);
            file["first"] = first;
        })
        .unwrap()
    };
    let circle = [
        needs("one", json!([["two"]])),
        needs("two", json!([["one"]])),
        needs("three", json!([])),
    ];
    assert_eq!(stuck(&circle), ["one", "two"]);
    // Another way in is enough.
    let way_out = [
        needs("one", json!([["two", "three"]])),
        needs("two", json!([["one"]])),
        needs("three", json!([])),
    ];
    assert_eq!(stuck(&way_out), Vec::<&str>::new());
    // One that nobody made counts as missing.
    assert_eq!(stuck(&[needs("one", json!([["gone"]]))]), ["one"]);
}

/// That no field for it is in the page is in `web/tests/walk.spec.ts`. Here: what the page gets
/// says only that there is a secret, and has no place for one.
#[test]
fn a_secret_is_only_ever_asked_for_by_the_app() {
    let secret = Ask {
        id: "key".to_owned(),
        name: "One-time key".to_owned(),
        form: AskForm::Secret,
        needs: None,
    };
    assert_eq!(
        to_value(&secret).unwrap(),
        json!({ "id": "key", "name": "One-time key", "form": "secret", "needs": null })
    );
    for more in ["value", "typed", "secret"] {
        let mut with = to_value(&secret).unwrap();
        with[more] = json!("abc");
        assert!(from_value::<Ask>(with).is_err(), "{more}");
    }
    assert!(from_value::<AskForm>(json!({ "secret": "abc" })).is_err());
}

/// Minutes are measured by somebody who goes through it. Without a day nobody did.
fn is_guessed(walk: &Walk) -> bool {
    let is_day = |on: &String| {
        let parts: Vec<&str> = on.split('-').collect();
        let digits = |text: &str| text.bytes().all(|one| one.is_ascii_digit());
        parts.iter().map(|part| part.len()).eq([4, 2, 2]) && parts.into_iter().all(digits)
    };
    match &walk.went_through {
        None => walk.minutes.is_some(),
        Some(on) => !is_day(on) || walk.minutes == Some(0),
    }
}

#[test]
fn nothing_is_guessed() {
    for walk in walks() {
        assert!(!is_guessed(&walk), "{}", walk.id);
    }
    for (minutes, went_through, guessed) in [
        (json!(6), json!("2026-12-15"), false),
        (json!(null), json!("2026-12-15"), false),
        (json!(6), json!(null), true),
        (json!(6), json!("last week"), true),
        (json!(0), json!("2026-12-15"), true),
    ] {
        let walk = changed(|file| {
            file["minutes"] = minutes.clone();
            file["went_through"] = went_through.clone();
        })
        .unwrap();
        assert_eq!(is_guessed(&walk), guessed, "{minutes} {went_through}");
    }
}

/// Every text in there, however deep.
fn texts(of: &Value) -> Vec<&str> {
    match of {
        Value::String(text) => vec![text],
        Value::Array(all) => all.iter().flat_map(texts).collect(),
        Value::Object(all) => all.values().flat_map(texts).collect(),
        Value::Null | Value::Bool(_) | Value::Number(_) => Vec::new(),
    }
}

/// The words that make somebody feel small, and the sentence that says nothing.
fn talks_down(text: &str) -> Option<&'static str> {
    let small = text.to_lowercase().replace('’', "'");
    let padded: String = small
        .chars()
        .map(|sign| {
            if sign.is_alphanumeric() || sign == '\'' {
                sign
            } else {
                ' '
            }
        })
        .collect();
    let has = |word: &str| format!(" {padded} ").contains(&format!(" {word} "));
    [
        "simply",
        "just",
        "easy",
        "easily",
        "beginner",
        "don't worry",
    ]
    .into_iter()
    .find(|word| has(word))
    .or_else(|| {
        let says = "something went wrong";
        (small.trim().trim_end_matches('.') == says).then_some(says)
    })
}

#[test]
fn no_word_that_talks_down() {
    for (name, file) in files() {
        for text in texts(&file) {
            assert_eq!(talks_down(text), None, "{name}: {text}");
        }
    }
    for wrong in [
        "Simply paste it.",
        "It’s easy.",
        "Don’t worry, it stays here.",
        "Something went wrong.",
    ] {
        assert!(talks_down(wrong).is_some(), "{wrong}");
    }
    assert_eq!(talks_down("Adjust the size. The greasy spoon."), None);
    assert_eq!(
        talks_down("Something went wrong at Example Cloud: the disk is full."),
        None
    );
}

/// What a look can answer. The page and the server both go by these words.
#[test]
fn a_look_says_one_of_four_things() {
    for (said, text) in [
        (
            CheckSaid::Works {
                found: "Your account".to_owned(),
            },
            json!({ "works": { "found": "Your account" } }),
        ),
        (CheckSaid::NotYet, json!("not_yet")),
        (
            CheckSaid::Failed {
                kind: "no_right".to_owned(),
                theirs: Some("403".to_owned()),
            },
            json!({ "failed": { "kind": "no_right", "theirs": "403" } }),
        ),
        (
            CheckSaid::CantTell("There is no internet.".to_owned()),
            json!({ "cant_tell": "There is no internet." }),
        ),
    ] {
        assert_eq!(to_value(&said).unwrap(), text);
        assert_eq!(from_value::<CheckSaid>(text).unwrap(), said);
    }
}
