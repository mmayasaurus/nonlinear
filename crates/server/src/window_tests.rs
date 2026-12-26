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
