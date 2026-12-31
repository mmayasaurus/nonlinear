use std::fs;
use std::io::ErrorKind;

use axum::http::StatusCode;
use nonlinear_wire::{AiProgram, HookDoes, HookedPart, hook_groups};
use tempfile::TempDir;

use super::{Hooks, Place, cant_swap, is_sure};
use crate::programs::Places;
use crate::settings_file::{Kept, NoCopy};
use crate::splice::{self, Changed};

/// Whatever goes wrong while the new text is worked out, it isn't written.
#[test]
fn nothing_goes_in_that_isnt_sure() {
    let program = AiProgram::Codex;
    let groups = hook_groups(program, "/x/non", None);
    let before = r#"{"a": 1, "hooks": {"Stop": [{"hooks": [{"command": "say hi"}]}]}}"#;
    let good = || splice::add(Some(before), program, &groups).unwrap();
    assert!(is_sure(program, Some(before), &good(), &groups).is_ok());
    type Breaks = fn(&mut Changed);
    let odd: [(&str, Breaks); 5] = [
        ("one is missing", |it| {
            it.text = it.text.replacen("\"SessionEnd\"", "\"Another\"", 1)
        }),
        ("one is another", |it| {
            it.text = it.text.replacen("/x/non", "/y/non", 1)
        }),
        ("a byte is another", |it| {
            it.text = it.text.replacen("\"a\": 1", "\"a\":1", 1)
        }),
        ("it is no JSON", |it| it.text.push(',')),
        ("somebody else's has moved", |it| it.moves = 1),
    ];
    for (what, breaks) in odd {
        let mut changed = good();
        breaks(&mut changed);
        let why = is_sure(program, Some(before), &changed, &groups).expect_err(what);
        assert_eq!(why.status, StatusCode::INTERNAL_SERVER_ERROR);
        assert!(why.message.contains("left it alone"), "{}", why.message);
    }
}

#[test]
fn on_a_disk_that_cant_swap_it_is_said_how_to_do_it_by_hand() {
    for (does, by_hand) in [
        (
            HookDoes::Add,
            "You can put the hooks in yourself: `non hooks show` prints them.",
        ),
        (
            HookDoes::TakeAway,
            "You can take the hooks out yourself: `non hooks show` prints them.",
        ),
    ] {
        let refusal = cant_swap(does);
        assert_eq!(refusal.status, StatusCode::CONFLICT);
        let why = &refusal.message;
        assert!(
            why.contains("this disk") && why.contains("Nothing was changed."),
            "{why}"
        );
        assert!(why.ends_with(by_hand), "{why}");
    }
}

/// Whoever reads that has to find the copies, and to know what the settings are like now.
#[test]
fn if_both_wrote_it_is_said_where_the_copies_are_and_what_is_in_the_settings() {
    let dir = TempDir::new().unwrap();
    let non = dir.path().join("non");
    fs::write(&non, "").unwrap();
    let places = Places {
        non: Some(non.clone()),
        ..Places::under(dir.path())
    };
    let hooks = Hooks {
        stop: &std::sync::atomic::AtomicBool::new(false),
        places: &places,
        data: None,
    };
    let place = Place {
        id: "claude".into(),
        name: "Claude".into(),
        program: AiProgram::Claude,
        part: HookedPart::Terminal,
        file: dir.path().join("settings.json"),
        of_an_account: false,
    };
    let groups = hooks.groups(place.program).unwrap();
    let all = splice::add(Some("{}"), place.program, &groups)
        .unwrap()
        .text;
    let old = all.replacen("/non ", "/old/non ", 1);
    let mut some: serde_json::Value = serde_json::from_str(&all).unwrap();
    some["hooks"].as_object_mut().unwrap().remove("SessionEnd");
    let some = some.to_string();
    let kept = |copies: &[&str], no_copy: &[&str]| Kept {
        copies: copies.iter().map(|name| dir.path().join(name)).collect(),
        no_copy: no_copy
            .iter()
            .map(|at| NoCopy {
                at: at.parse().unwrap(),
                why: ErrorKind::StorageFull,
            })
            .collect(),
    };
    for (text, says, are_in) in [
        (all.as_str(), "have Nonlinear's hooks in them", Some(true)),
        ("{}", "have none of Nonlinear's hooks", Some(false)),
        (&some, "only some of", None),
        (&old, "or old ones", None),
        (
            "{",
            "Nonlinear can't use the settings as they are now. It isn't valid JSON. It goes wrong in line 1.",
            None,
        ),
    ] {
        fs::write(&place.file, text).unwrap();
        let (refusal, are) = hooks.both_wrote(&place, &kept(&["one", "two"], &[]));
        assert_eq!((refusal.status, are), (StatusCode::CONFLICT, are_in));
        assert!(refusal.message.contains(says), "{}", refusal.message);
        let named = "Beside them are 2 copies: ~/one, ~/two.";
        assert!(refusal.message.contains(named), "{}", refusal.message);
    }
    let (refusal, _) = hooks.both_wrote(&place, &kept(&["one"], &[]));
    let named = "Beside them is a copy: ~/one.";
    assert!(refusal.message.contains(named), "{}", refusal.message);
    // Whatever has no copy is named by its time.
    let first = "2026-01-02T10:31:05.123Z";
    let (refusal, _) = hooks.both_wrote(&place, &kept(&["one"], &[first]));
    let named = "Beside them is a copy: ~/one. There is no copy of what it wrote at 10:31:05.123 UTC \
                 (no storage space).";
    assert!(refusal.message.contains(named), "{}", refusal.message);
    let both = [first, "2026-01-02T10:31:05.200Z"];
    let (refusal, _) = hooks.both_wrote(&place, &kept(&[], &both));
    let named = "There is no copy of what it wrote at 10:31:05.123 UTC (no storage space) and at \
                 10:31:05.200 UTC (no storage space).";
    assert!(refusal.message.contains(named), "{}", refusal.message);
    assert!(!refusal.message.contains("Beside them"));
}
