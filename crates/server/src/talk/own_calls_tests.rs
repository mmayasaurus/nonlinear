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
    // While the window was open, the same model got another file into its line.
    let helper = MacModelChange::Helper(Some("/somewhere/else".into()));
    store
        .mac_model_change(&owner_ctx(), model, &helper)
        .unwrap();
    for given in [None, Some(&approved)] {
        assert!(set(&app, &owner_ctx(), opens(""), given).is_err());
    }
    assert_eq!(store.mac_model(model).unwrap().start, Tuning::default());
    // Also if the difference is in what was cut there.
    let long = |end: &str| opens(&format!("--served-model-name {}{end}", "x".repeat(300)));
    let (one, two) = (asks(&long("a")), asks(&long("b")));
    assert_eq!(one.shown, two.shown);
    assert!(set(&app, &owner_ctx(), long("b"), Some(&one)).is_err());
    set(&app, &owner_ctx(), long("b"), Some(&two)).unwrap();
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
