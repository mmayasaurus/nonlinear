//! What a window shows of itself to whoever writes it down.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::Arc;

use nonlinear_wire::CopyKind;

use super::Window;
use crate::{Settings, StandIn};

#[test]
fn a_window_that_is_written_down_leaves_out_its_key() {
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Everyday).unwrap();
    let key = window.key.clone();
    let settings = Settings {
        window: Some(window),
        ..Settings::default()
    };
    let said = format!("{settings:?} {settings:#?}");
    assert!(said.contains("Everyday"), "{said}");
    assert!(!said.contains(&key[4..12]), "{said}");
}

#[test]
fn a_new_window_can_show_every_screen_that_the_window_has() {
    // The same list as in pages_tests.rs, made from the window's own list of screens.
    let all = include_str!("../../../web/src/screens/addresses.txt");
    assert!(all.lines().count() > 10);
    for address in all.lines() {
        assert!(super::is_ours(address).is_ok(), "{address}");
        assert!(crate::lately::valid(address).is_ok(), "{address}");
        // With what a view has chosen behind it.
        let with_choices = format!("{address}?view=board&group=status");
        assert!(super::is_ours(&with_choices).is_ok(), "{with_choices}");
        assert!(
            crate::lately::valid(&with_choices).is_ok(),
            "{with_choices}"
        );
    }
}
