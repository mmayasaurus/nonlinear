#![allow(clippy::unwrap_used)]

use std::fs;
use std::sync::Arc;

use nonlinear_core::testing::{Bench, owner_ctx, stand_in};
use tempfile::TempDir;

use super::*;

#[test]
fn a_yes_counts_only_for_exactly_what_was_shown() {
    let home = TempDir::new().unwrap();
    let bin = home.path().join(".local/bin");
    fs::create_dir_all(&bin).unwrap();
    // It is only looked for here, and never started.
    stand_in(&bin.join("splash"), "exit 1");
    let settings = crate::Settings {
        places: Some(crate::Places::under(home.path())),
        ..crate::Settings::default()
    };
    let b = Bench::new();
    let store = Arc::new(b.store);
    let app = Arc::new(App::new(Arc::clone(&store), 1, settings).unwrap());
    let new = NewMacModel {
        engine: 1,
        name: "model-a".into(),
        model: ModelAt::Folder(home.path().into()),
        helper: None,
        start: Tuning::default(),
        opens: Vec::new(),
    };
    let model = store.mac_model_add(&owner_ctx(), &new).unwrap();
    let opens = |more: &str| ChatOp::MacChange {
        model,
        change: MacChange::Start(
            serde_json::from_value(json!({ "internet": true, "more": more })).unwrap(),
        ),
    };
    let asks = |op: &ChatOp| question(&app, &owner_ctx(), op).unwrap().unwrap();
    let approved = asks(&opens(""));
    // Another window changed a setting that opens nothing. The question would still
    // read the same, but saving it now would silently undo that change.
    let other: Tuning = serde_json::from_value(json!({ "--max-context": "48K" })).unwrap();
    let change = ChatOp::MacChange {
        model,
        change: MacChange::Start(other.clone()),
    };
    let silent = asks(&change);
    assert!(silent.shown.is_none());
    set(&app, &owner_ctx(), change, Some(&silent)).unwrap();
    let refused = set(&app, &owner_ctx(), opens(""), Some(&approved)).unwrap_err();
    assert!(refused.message.contains("changed"), "{}", refused.message);
    assert_eq!(store.mac_model(model).unwrap().start, other);
    let approved = asks(&opens(""));
    // While the window was open, the same model got another file into its line.
    let helper = MacModelChange::Helper(Some("/somewhere/else".into()));
    store
        .mac_model_change(&owner_ctx(), model, &helper)
        .unwrap();
    for given in [None, Some(&approved)] {
        assert!(set(&app, &owner_ctx(), opens(""), given).is_err());
    }
    assert_eq!(store.mac_model(model).unwrap().start, other);
    // Also if the difference is in what was cut there.
    let long = |end: &str| opens(&format!("--served-model-name {}{end}", "x".repeat(300)));
    let (one, two) = (asks(&long("a")), asks(&long("b")));
    assert_eq!(one.shown, two.shown);
    assert!(set(&app, &owner_ctx(), long("b"), Some(&one)).is_err());
    // Neither a start finishing nor a change to new chats changes what will start.
    store.mac_model_started(model, 7).unwrap();
    let here = nonlinear_wire::ChatPlace::Mac { model };
    let usual = serde_json::from_value(json!({"temperature": 0.5})).unwrap();
    store
        .set_tuning_usual(&owner_ctx(), &here, "model-a", &usual)
        .unwrap();
    let ctx = owner_ctx();
    set(&app, &ctx, long("b"), Some(&two)).unwrap();
    assert_eq!(store.mac_model(model).unwrap().usual, usual);
    // The retry got its question before the first write, but reaches the store after it.
    set(&app, &ctx, long("b"), Some(&two)).unwrap();
    assert!(set(&app, &ctx, long("a"), Some(&one)).is_err());
    // The first answer was lost. The same request needs no new approval.
    assert!(question(&app, &ctx, &long("b")).unwrap().is_none());
    set(&app, &ctx, long("b"), None).unwrap();

    // Two windows show different ports for the same model. Only one can win.
    let port = |number: &str| ChatOp::MacChange {
        model,
        change: MacChange::Start(serde_json::from_value(json!({"port": number})).unwrap()),
    };
    let (one, two) = (asks(&port("8123")), asks(&port("8124")));
    let save = |number, words| set(&app, &owner_ctx(), port(number), Some(words));
    std::thread::scope(|scope| {
        let first = scope.spawn(|| save("8123", &one));
        let second = save("8124", &two);
        let first = first.join().unwrap();
        assert_ne!(first.is_ok(), second.is_ok());
        let saved = store.mac_model(model).unwrap();
        assert_eq!(
            saved.start.0["port"],
            if first.is_ok() { "8123" } else { "8124" }
        );
    });
}

#[test]
fn the_question_shows_letters_and_plain_signs_and_writes_out_all_else() {
    for (text, shown) in [
        ("/a b/c-1_(2).gguf", "\"/a b/c-1_(2).gguf\""),
        // An accent behind its letter is one with it. Other alphabets stay as they are.
        ("/Cafe\u{301}", "\"\u{2066}/Café\u{2069}\""),
        ("/模型/модель", "\"\u{2066}/模型/модель\u{2069}\""),
        // What reads from the right can't move the quotes, because it has a place of its own.
        ("/א\"ב", "\"\u{2066}/א\\\"ב\u{2069}\""),
        ("/a\\", "\"/a\\\\\""),
    ] {
        assert_eq!(whole(text), shown, "{text}");
    }
    assert_eq!(seen("Cafe\u{301} モテ\u{3099}ル", 20), "Café モデル");
    // Signs without a shape, places for no letter, private ones, and accents on nothing.
    for c in [
        '\u{70f}',
        '\u{200d}',
        '\u{2028}',
        '\u{202e}',
        '\u{2066}',
        '\u{2069}',
        '\u{2800}',
        '\u{303f}',
        '\u{3164}',
        '\u{e000}',
        '\u{fdd0}',
        '\u{fe0f}',
        '\u{fff9}',
        '\u{fffc}',
        '\u{ffff}',
        '\u{13430}',
        '\u{1d159}',
        '\u{e0041}',
        '\u{336}',
        '\u{345}',
        '\u{5bc}',
        '\u{650}',
        '\u{f90}',
        '\u{a0}',
        '\t',
        '\n',
    ] {
        let shown = whole(&format!("/a{c}/b"));
        assert_eq!(shown, format!("\"/a{}/b\"", c.escape_unicode()));
        assert!(!seen(&format!("a{c}b"), 10).contains(c), "{shown}");
    }
}
