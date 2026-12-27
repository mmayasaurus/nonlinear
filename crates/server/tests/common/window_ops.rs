//! One of each call that only the window makes.

use nonlinear_wire::{AiProgram, Rows, SignInTo, WindowOp};
use serde_json::json;

/// `word` is in every text that a call can carry, so that a test can see where it goes.
/// Everything about a file is about the attachment with the number 1.
pub fn window_ops(word: &str) -> Vec<WindowOp> {
    vec![
        WindowOp::Rows(Rows::These(vec![word.into()])),
        WindowOp::Basics,
        WindowOp::History {
            issue: None,
            before: None,
            limit: 10,
        },
        WindowOp::ChangesSince { at: 0 },
        WindowOp::SetPref {
            key: format!("key {word}"),
            value: json!({ word: word }),
        },
        WindowOp::PickFolder { why: word.into() },
        WindowOp::SaveAs {
            id: 1,
            version: None,
        },
        WindowOp::OpenLink {
            url: format!("https://example.com/{word}"),
        },
        WindowOp::OpenFile {
            id: 1,
            version: None,
        },
        WindowOp::ShowInFinder {
            id: 1,
            version: None,
        },
        WindowOp::NewWindow {
            address: format!("/{word}"),
        },
        WindowOp::SignIn {
            to: SignInTo::Ai {
                program: AiProgram::Claude,
                account: Some(1),
            },
        },
        WindowOp::AtLogin { on: Some(true) },
        WindowOp::AtLogin { on: None },
        WindowOp::SignIn {
            to: SignInTo::GitHub,
        },
        WindowOp::LookInside {
            backup: format!("/{word}").into(),
        },
        WindowOp::KeptInCopies,
        WindowOp::CloseCopy,
        WindowOp::AskToGoBack,
        WindowOp::Backups,
        WindowOp::LookAtFolder {
            folder: format!("/{word}").into(),
        },
        WindowOp::ShowBackups,
        WindowOp::ShowFromBefore {
            name: word.to_owned(),
        },
        WindowOp::TakeAwayLeftover,
        WindowOp::BeforeGoingBack {
            backup: format!("/{word}").into(),
        },
        WindowOp::GoBack {
            backup: format!("/{word}").into(),
        },
    ]
}

/// The place of each call in the list above. A new one doesn't compile here until it has
/// one.
pub fn window_place(op: &WindowOp) -> usize {
    match op {
        WindowOp::Rows(_) => 0,
        WindowOp::Basics => 1,
        WindowOp::History { .. } => 2,
        WindowOp::ChangesSince { .. } => 3,
        WindowOp::SetPref { .. } => 4,
        WindowOp::PickFolder { .. } => 5,
        WindowOp::SaveAs { .. } => 6,
        WindowOp::OpenLink { .. } => 7,
        WindowOp::OpenFile { .. } => 8,
        WindowOp::ShowInFinder { .. } => 9,
        WindowOp::NewWindow { .. } => 10,
        WindowOp::SignIn {
            to: SignInTo::Ai { .. },
        } => 11,
        WindowOp::AtLogin { on: Some(_) } => 12,
        WindowOp::AtLogin { on: None } => 13,
        WindowOp::SignIn {
            to: SignInTo::GitHub,
        } => 14,
        WindowOp::LookInside { .. } => 15,
        WindowOp::KeptInCopies => 16,
        WindowOp::CloseCopy => 17,
        WindowOp::AskToGoBack => 18,
        WindowOp::Backups => 19,
        WindowOp::LookAtFolder { .. } => 20,
        WindowOp::ShowBackups => 21,
        WindowOp::ShowFromBefore { .. } => 22,
        WindowOp::TakeAwayLeftover => 23,
        WindowOp::BeforeGoingBack { .. } => 24,
        WindowOp::GoBack { .. } => 25,
    }
}
