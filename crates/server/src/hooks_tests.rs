use axum::http::StatusCode;
use nonlinear_wire::{AiProgram, hook_groups};

use super::is_sure;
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
