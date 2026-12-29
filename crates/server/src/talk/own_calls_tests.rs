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
