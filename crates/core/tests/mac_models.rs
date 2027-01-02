//! The owner's own models: which there are, how each starts, and what they used.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::path::{Path, PathBuf};

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    ChatPlace, CoreError, EngineKind, MacModel, MacModelChange, ModelAt, NewChat, NewMacModel,
    OwnUse, Store, Tuning,
};
use serde_json::{Value, json};

fn tuning(settings: Value) -> Tuning {
    serde_json::from_value(settings).unwrap()
}

fn new_model(model: ModelAt) -> NewMacModel {
    NewMacModel {
        engine: 1,
        name: "local-a".into(),
        model,
        helper: None,
        start: Tuning::default(),
        opens: Vec::new(),
    }
}

fn change(store: &Store, model: i64, change: &MacModelChange) {
    store.mac_model_change(&owner_ctx(), model, change).unwrap();
}

/// The kinds of the newest lines of the history, and what they say.
fn last_events(store: &Store, count: i64) -> Vec<(String, String)> {
    store
        .read(|conn| {
            let sql = "SELECT kind, after FROM events ORDER BY id DESC LIMIT ?1";
            let mut statement = conn.prepare(sql)?;
            let rows = statement.query_map([count], |r| Ok((r.get(0)?, r.get(1)?)))?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
        .unwrap()
}

#[test]
fn splash_is_there_from_the_beginning_and_a_model_without_an_engine_is_its_own() {
    let b = Bench::quick();
    let engines = b.store.mac_engines().unwrap();
    assert_eq!(engines.len(), 1);
    assert_eq!(engines[0].kind, EngineKind::Splash);
    assert_eq!(engines[0].address, None);
    common::seed(
        &b,
        "seed",
        "INSERT INTO mac_models(name, folder, added_at) VALUES('local-a', '/models/a', 1)",
    );
    let model = b.store.mac_model(1).unwrap();
    assert_eq!(model.engine, engines[0]);
    assert_eq!(model.model, ModelAt::Folder("/models/a".into()));
}

#[test]
fn only_the_display_name_of_a_running_model_is_shortened() {
    let b = Bench::quick();
    let engine = nonlinear_core::MacEngine {
        id: 0,
        name: "program".into(),
        kind: EngineKind::Address,
        address: Some("127.0.0.1:7777".into()),
        listens: Some("first".into()),
    };
    let name = "界".repeat(nonlinear_core::MODEL_NAME_LENGTH);
    let id = b
        .store
        .mac_running(
            &owner_ctx(),
            &nonlinear_wire::ChatOp::MacAdd { picked: 1 },
            &engine,
            &name,
            None,
        )
        .unwrap();
    let row = b.store.mac_model(id).unwrap();
    assert_eq!(row.name.chars().count(), 100);
    assert_eq!(row.model, ModelAt::Named(name));
}

#[test]
fn a_model_is_added_changed_and_put_away() {
    let b = Bench::quick();
    let places = [
        ModelAt::Folder("/models/a".into()),
        ModelAt::File("/models/b.gguf".into()),
        ModelAt::Hub("somebody/local-c".into()),
        ModelAt::Named("local-d".into()),
    ];
    for (nth, place) in places.iter().enumerate() {
        let new = new_model(place.clone());
        let id = b.store.mac_model_add(&owner_ctx(), &new).unwrap();
        assert_eq!(usize::try_from(id).unwrap(), nth + 1);
        // What was picked stays as it was picked.
        assert_eq!(&b.store.mac_model(id).unwrap().model, place);
    }
    let start = tuning(json!({ "--max-context": "48K" }));
    change(&b.store, 1, &MacModelChange::Name("local-z".into()));
    change(
        &b.store,
        1,
        &MacModelChange::Start {
            start: start.clone(),
            opens: Vec::new(),
        },
    );
    let quicker = PathBuf::from("/models/small");
    change(&b.store, 1, &MacModelChange::Helper(Some(quicker.clone())));
    b.store.mac_model_started(1, 25).unwrap();
    let MacModel {
        name,
        model,
        helper,
        start: now,
        last_start_secs,
        is_away,
        ..
    } = b.store.mac_model(1).unwrap();
    assert_eq!((&*name, now, helper), ("local-z", start, Some(quicker)));
    assert_eq!(model, places[0]);
    assert_eq!((last_start_secs, is_away), (Some(25), false));

    let chat = NewChat {
        place: ChatPlace::Mac { model: 1 },
        model: "local-z".into(),
    };
    b.store.chat_new(&owner_ctx(), &chat).unwrap();
    change(&b.store, 1, &MacModelChange::Away(true));
    // Its row and its chats stay, and no new chat begins with it.
    assert!(b.store.mac_model(1).unwrap().is_away);
    assert_eq!(b.store.mac_models().unwrap().len(), 4);
    assert!(b.store.chat(1, None).is_ok());
    assert!(b.store.chat_new(&owner_ctx(), &chat).is_err());
    change(&b.store, 1, &MacModelChange::Away(false));
    b.store.chat_new(&owner_ctx(), &chat).unwrap();
}

#[test]
fn the_history_says_what_was_done_and_opened_and_no_name_or_path() {
    let b = Bench::quick();
    let secret = "marker-word";
    let new = NewMacModel {
        name: secret.into(),
        ..new_model(ModelAt::Folder(Path::new("/").join(secret)))
    };
    b.store.mac_model_add(&owner_ctx(), &new).unwrap();
    let opens = MacModelChange::Start {
        start: tuning(json!({ "internet": true, "more": secret })),
        opens: vec!["may use the internet".into()],
    };
    change(&b.store, 1, &opens);
    change(&b.store, 1, &MacModelChange::Away(true));
    let at = Some(Path::new("/marker-word/splash"));
    b.store.mac_engine_at(&owner_ctx(), 1, at).unwrap();
    let lines = last_events(&b.store, 5);
    let kinds: Vec<&str> = lines.iter().map(|(kind, _)| &**kind).collect();
    assert_eq!(
        kinds,
        [
            "mac_engine.change",
            "mac_model.away",
            "mac_model.open",
            "mac_model.change",
            "mac_model.add"
        ]
    );
    assert!(lines.iter().all(|(_, after)| !after.contains(secret)));
    let said = |kind: &str| {
        let lines = b.store.history(None, None, 50).unwrap();
        let line = lines.into_iter().find(|line| line.what == kind).unwrap();
        line.after.unwrap()
    };
    assert_eq!(
        said("mac_model.open"),
        "Own model number 1 may use the internet"
    );
    // The same again is no change.
    let before = last_events(&b.store, 1);
    change(&b.store, 1, &MacModelChange::Away(true));
    b.store.mac_engine_at(&owner_ctx(), 1, at).unwrap();
    assert_eq!(last_events(&b.store, 1), before);
}

#[test]
fn the_history_says_why_a_model_change_cant_be_taken_back() {
    let b = Bench::quick();
    let at = common::newest_event(&b);
    let mut new = new_model(ModelAt::Folder("/models/a".into()));
    let id = b.store.mac_model_add(&owner_ctx(), &new).unwrap();
    change(&b.store, id, &MacModelChange::Away(true));
    change(&b.store, id, &MacModelChange::Away(false));
    change(&b.store, id, &MacModelChange::Name("local-b".into()));
    new.start = tuning(json!({ "internet": true }));
    new.opens.push("may use the internet".into());
    b.store.mac_model_add(&owner_ctx(), &new).unwrap();
    change(
        &b.store,
        id,
        &MacModelChange::Start {
            start: new.start,
            opens: new.opens,
        },
    );
    b.store
        .mac_engine_at(&owner_ctx(), 1, Some(Path::new("/bin/splash")))
        .unwrap();
    let expected = [
        ("mac_model.add", "adding a model"),
        ("mac_model.away", "was hidden"),
        ("mac_model.back", "shown again"),
        ("mac_model.change", "change to a model"),
        ("mac_model.add", "new model"),
        ("mac_model.open", "open"),
        ("mac_model.change", "model"),
        ("mac_model.open", "open"),
        ("mac_engine.change", "program"),
    ];
    let lines = common::asked::lines_after(&b, at);
    assert_eq!(lines.len(), expected.len());
    for (line, (kind, words)) in lines.iter().zip(expected) {
        assert_eq!(line.what, kind);
        let why = common::edits::invalid(common::asked::undo(&b, line.event));
        assert!(!line.can_undo);
        assert_eq!(line.why_not.as_ref(), Some(&why));
        assert!(why.contains(words), "{kind}: {why}");
    }
}

#[test]
fn only_the_owner_sets_any_of_it() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one").ctx();
    let new = new_model(ModelAt::Hub("somebody/local-a".into()));
    b.store.mac_model_add(&owner_ctx(), &new).unwrap();
    let refused = |result: Result<(), CoreError>| {
        assert!(matches!(result, Err(CoreError::Forbidden(_))), "{result:?}");
    };
    refused(b.store.mac_model_add(&agent, &new).map(drop));
    let away = MacModelChange::Away(true);
    refused(b.store.mac_model_change(&agent, 1, &away).map(drop));
    refused(b.store.mac_engine_at(&agent, 1, None).map(drop));
}

#[test]
fn what_cant_be_right_is_refused_in_words() {
    let b = Bench::quick();
    let refused = |new: &NewMacModel| b.store.mac_model_add(&owner_ctx(), new).unwrap_err();
    let there = ModelAt::Folder("/models/a".into());
    let no_name = NewMacModel {
        name: " ".into(),
        ..new_model(there.clone())
    };
    assert!(matches!(refused(&no_name), CoreError::Invalid(_)));
    let not_whole = new_model(ModelAt::Folder("models/a".into()));
    assert!(matches!(refused(&not_whole), CoreError::Invalid(_)));
    let with_key = NewMacModel {
        start: tuning(json!({ "api_key": "abc" })),
        ..new_model(there.clone())
    };
    assert!(matches!(refused(&with_key), CoreError::Invalid(_)));
    let no_engine = NewMacModel {
        engine: 99,
        ..new_model(there)
    };
    assert!(matches!(refused(&no_engine), CoreError::NotFound(_)));
    assert!(matches!(
        b.store.mac_model(1).unwrap_err(),
        CoreError::NotFound(_)
    ));
    assert_eq!(b.store.mac_models().unwrap(), []);
}

#[test]
fn tokens_are_counted_by_day_and_use_and_stand_at_no_account() {
    let b = Bench::quick();
    for name in ["local-a", "local-b"] {
        let new = NewMacModel {
            name: name.into(),
            ..new_model(ModelAt::Hub(format!("somebody/{name}")))
        };
        b.store.mac_model_add(&owner_ctx(), &new).unwrap();
    }
    let before = last_events(&b.store, 1);
    b.store.own_tokens_add(1, OwnUse::Chat, 10, 5).unwrap();
    b.store.own_tokens_add(1, OwnUse::Chat, 1, 2).unwrap();
    b.store.own_tokens_add(1, OwnUse::Helper, 7, 7).unwrap();
    b.store.own_tokens_add(2, OwnUse::Crew, 3, 4).unwrap();
    b.pass(48 * 60 * 60 * 1000);
    b.store.own_tokens_add(1, OwnUse::Chat, 100, 200).unwrap();
    let all = b.store.own_tokens(30).unwrap();
    let short: Vec<_> = all
        .iter()
        .map(|t| (t.model, t.engine, t.what, t.input, t.output))
        .collect();
    assert_eq!(
        short,
        [
            (1, 1, OwnUse::Chat, 11, 7),
            (1, 1, OwnUse::Helper, 7, 7),
            (2, 1, OwnUse::Crew, 3, 4),
            (1, 1, OwnUse::Chat, 100, 200),
        ]
    );
    assert!(all[0].day < all[3].day);
    // Only the last day.
    assert_eq!(b.store.own_tokens(1).unwrap().len(), 1);
    // Nobody decides them, so the history has no line, and no account has them.
    assert_eq!(last_events(&b.store, 1), before);
    let of_accounts: i64 = b
        .store
        .read(|conn| {
            let sql = "SELECT count(*) FROM token_days";
            Ok(conn.query_row(sql, [], |r| r.get(0))?)
        })
        .unwrap();
    assert_eq!(of_accounts, 0);
}

#[test]
fn repeating_an_approved_start_saves_it_only_once() {
    let b = Bench::quick();
    let new = new_model(ModelAt::Folder("/models/a".into()));
    let id = b.store.mac_model_add(&owner_ctx(), &new).unwrap();
    let ctx = owner_ctx();
    let change = |opens| MacModelChange::Start {
        start: tuning(json!({ "internet": true })),
        opens,
    };
    assert!(
        b.store
            .mac_model_change(&ctx, id, &change(vec!["may use the internet".into()]))
            .unwrap()
    );
    let before = last_events(&b.store, 2);
    // On a repeat, the internet is already open.
    assert!(
        !b.store
            .mac_model_change(&ctx, id, &change(Vec::new()))
            .unwrap()
    );
    assert!(
        !b.store
            .mac_model_change(&owner_ctx(), id, &change(Vec::new()))
            .unwrap()
    );
    assert_eq!(last_events(&b.store, 2), before);
}
