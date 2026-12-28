//! One of each call that only the window makes.

use std::fs;
use std::path::Path;

use nonlinear_server::Places;
use nonlinear_wire::{
    AiProgram, HookDoes, NewAccount, Rows, SignInTo, TrashId, TrashKind, WindowOp,
};
use serde_json::json;

/// `word` is in every text that a call can carry, so that a test can see where it goes.
/// Everything about a file is about the attachment with the number 1, and what could go to the
/// trash is `TST-1`.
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
        WindowOp::Crew,
        WindowOp::WorkOf { crew: 1 },
        WindowOp::Accounts,
        // This becomes the account with the number 1.
        WindowOp::AddAccount(NewAccount {
            label: word.into(),
            program: AiProgram::Claude,
            own_key: false,
        }),
        WindowOp::Hooks,
        WindowOp::HookChange {
            place: "claude".into(),
            does: HookDoes::Add,
        },
        // Nobody has seen that file, so this one is always refused.
        WindowOp::ChangeHooks {
            place: "claude".into(),
            does: HookDoes::Add,
            seen: word.into(),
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
        WindowOp::Trash,
        WindowOp::BeforeTrash(TrashId {
            kind: TrashKind::Issue,
            id: "TST-1".into(),
        }),
        WindowOp::MacShows,
        WindowOp::AskForNotices,
        WindowOp::OpenNoticeSettings,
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
        WindowOp::Crew => 11,
        WindowOp::WorkOf { .. } => 12,
        WindowOp::Accounts => 13,
        WindowOp::AddAccount(_) => 14,
        WindowOp::Hooks => 15,
        WindowOp::HookChange { .. } => 16,
        WindowOp::ChangeHooks { .. } => 17,
        WindowOp::SignIn {
            to: SignInTo::Ai { .. },
        } => 18,
        WindowOp::AtLogin { on: Some(_) } => 19,
        WindowOp::AtLogin { on: None } => 20,
        WindowOp::SignIn {
            to: SignInTo::GitHub,
        } => 21,
        WindowOp::Trash => 22,
        WindowOp::BeforeTrash(_) => 23,
        WindowOp::MacShows => 24,
        WindowOp::AskForNotices => 25,
        WindowOp::OpenNoticeSettings => 26,
        WindowOp::LookInside { .. } => 27,
        WindowOp::KeptInCopies => 28,
        WindowOp::CloseCopy => 29,
        WindowOp::AskToGoBack => 30,
        WindowOp::Backups => 31,
        WindowOp::LookAtFolder { .. } => 32,
        WindowOp::ShowBackups => 33,
        WindowOp::ShowFromBefore { .. } => 34,
        WindowOp::TakeAwayLeftover => 35,
        WindowOp::BeforeGoingBack { .. } => 36,
        WindowOp::GoBack { .. } => 37,
    }
}

/// A home folder with nothing in it but what these calls need: settings of Claude, and a
/// `non` for the hooks. No program is in it, so none is ever started.
pub fn places(home: &Path) -> Places {
    let non = home.join("bin/non");
    for folder in [home.join("bin"), home.join(".claude")] {
        fs::create_dir_all(folder).unwrap();
    }
    fs::write(&non, "").unwrap();
    Places {
        non: Some(non),
        ..Places::under(home)
    }
}
