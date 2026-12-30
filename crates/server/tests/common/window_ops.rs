//! One of each call that only the window makes.

use std::fs;
use std::path::Path;

use nonlinear_server::Places;
use nonlinear_wire::{
    AiProgram, ChatFind, ChatOp, HistoryBy, HookDoes, NewAccount, Newest, Rows, SignInTo, TrashId,
    TrashKind, Tuning, WhichAccount, WindowOp,
};
use serde_json::json;

/// The account that `AddAccount` adds.
const SECOND: WhichAccount = WhichAccount {
    program: AiProgram::Claude,
    id: Some(1),
};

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
            by: HistoryBy::Agents,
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
            usual: false,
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
        WindowOp::GitHub,
        WindowOp::ReposToChoose,
        WindowOp::MacShows,
        WindowOp::AskForNotices,
        WindowOp::OpenNoticeSettings,
        WindowOp::Drafts,
        WindowOp::DraftsNamed {
            keys: vec!["draft.TST-1.comment".into()],
        },
        WindowOp::SetDraft {
            key: format!("draft.{word}"),
            copied_to: None,
            there: None,
            value: json!({ "from": word, "text": word }),
        },
        WindowOp::BeforeJoin { from: 1, into: 2 },
        // ---- What the screens read beside the rows ----
        WindowOp::Alike {
            team: "TST".into(),
            title: word.into(),
            parent: Some("TST-1".into()),
        },
        WindowOp::TimeSpent { id: "TST-1".into() },
        WindowOp::AsText { id: "TST-1".into() },
        WindowOp::Brain {
            project: None,
            before: None,
            limit: 10,
        },
        WindowOp::HasEvent(Newest {
            event: 1,
            at: 2,
            what: word.into(),
        }),
        // ---- Usage and stats ----
        WindowOp::Limits,
        WindowOp::Tokens { days: Some(7) },
        WindowOp::SessionFolders,
        WindowOp::CountTokens { on: true },
        WindowOp::WorkStats { days: Some(7) },
        WindowOp::InSettings { team: "TST".into() },
        // ---- The backups ----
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
        WindowOp::RenameAccount {
            account: SECOND,
            label: format!("Another {word}"),
        },
        WindowOp::MoveCrew {
            crew: vec![1],
            account: WhichAccount { id: None, ..SECOND },
        },
        // Last, when nobody needs it any more.
        WindowOp::RemoveAccount {
            account: SECOND,
            moves: Vec::new(),
        },
        WindowOp::NameFolders,
        // Nobody was asked about a folder yet.
        WindowOp::AnswerNameFolder {
            id: 1,
            counts: true,
        },
        WindowOp::AskAboutFolders { on: false },
        WindowOp::Chats(ChatOp::Models),
        WindowOp::Chats(ChatOp::List(ChatFind {
            words: word.into(),
            limit: 10,
        })),
        WindowOp::Chats(ChatOp::Open {
            chat: 1,
            before: None,
        }),
        WindowOp::Chats(ChatOp::New { model: 1 }),
        WindowOp::Chats(ChatOp::Say {
            chat: 1,
            words: word.into(),
            files: Vec::new(),
        }),
        WindowOp::Chats(ChatOp::GoOn { chat: 1 }),
        WindowOp::Chats(ChatOp::AskAgain { chat: 1 }),
        WindowOp::Chats(ChatOp::Stop { chat: 1 }),
        WindowOp::Chats(ChatOp::Tune {
            chat: 1,
            tuning: Tuning::default(),
            instructions: Some(word.into()),
        }),
        WindowOp::Chats(ChatOp::Model { chat: 1, model: 1 }),
        WindowOp::Chats(ChatOp::Rename {
            chat: 1,
            name: word.into(),
        }),
        WindowOp::Chats(ChatOp::Usual {
            model: 1,
            tuning: Tuning::default(),
        }),
        WindowOp::Chats(ChatOp::WhoWorks),
        WindowOp::ReadList {
            team: "TST".into(),
            text: word.into(),
        },
    ]
}

/// The place of each call in the list above. A new one doesn't compile here until it has
/// one.
pub fn window_place(op: &WindowOp) -> usize {
    match op {
        WindowOp::ReadList { .. } => 68,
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
        WindowOp::GitHub => 24,
        WindowOp::ReposToChoose => 25,
        WindowOp::MacShows => 26,
        WindowOp::AskForNotices => 27,
        WindowOp::OpenNoticeSettings => 28,
        WindowOp::Drafts => 29,
        WindowOp::DraftsNamed { .. } => 30,
        WindowOp::SetDraft { .. } => 31,
        WindowOp::BeforeJoin { .. } => 32,
        WindowOp::Alike { .. } => 33,
        WindowOp::TimeSpent { .. } => 34,
        WindowOp::AsText { .. } => 35,
        WindowOp::Brain { .. } => 36,
        WindowOp::HasEvent(_) => 37,
        WindowOp::Limits => 38,
        WindowOp::Tokens { .. } => 39,
        WindowOp::SessionFolders => 40,
        WindowOp::CountTokens { .. } => 41,
        WindowOp::WorkStats { .. } => 42,
        WindowOp::InSettings { .. } => 43,
        WindowOp::LookInside { .. } => 44,
        WindowOp::KeptInCopies => 45,
        WindowOp::CloseCopy => 46,
        WindowOp::AskToGoBack => 47,
        WindowOp::Backups => 48,
        WindowOp::LookAtFolder { .. } => 49,
        WindowOp::ShowBackups => 50,
        WindowOp::ShowFromBefore { .. } => 51,
        WindowOp::TakeAwayLeftover => 52,
        WindowOp::BeforeGoingBack { .. } => 53,
        WindowOp::GoBack { .. } => 54,
        WindowOp::RenameAccount { .. } => 55,
        WindowOp::MoveCrew { .. } => 56,
        WindowOp::RemoveAccount { .. } => 57,
        WindowOp::NameFolders => 58,
        WindowOp::AnswerNameFolder { .. } => 59,
        WindowOp::AskAboutFolders { .. } => 60,
        WindowOp::Chats(op) => match op {
            ChatOp::Models => 61,
            ChatOp::List(_) => 62,
            ChatOp::Open { .. } => 63,
            ChatOp::New { .. } => 64,
            ChatOp::Say { .. } => 65,
            ChatOp::GoOn { .. } => 66,
            ChatOp::AskAgain { .. } => 67,
            ChatOp::Stop { .. } => 68,
            ChatOp::Tune { .. } => 69,
            ChatOp::Model { .. } => 70,
            ChatOp::Rename { .. } => 71,
            ChatOp::Usual { .. } => 72,
            ChatOp::WhoWorks => 73,
        },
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
