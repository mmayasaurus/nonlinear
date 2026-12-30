//! One of each call that only the window makes.

use std::fs;
use std::path::Path;

use nonlinear_server::Places;
use nonlinear_wire::{
    AiProgram, ChatFind, ChatOp, HistoryBy, HookDoes, MacChange, MacPick, NewAccount, Newest, Rows,
    SignInTo, TrashId, TrashKind, Tuning, WhichAccount, WindowOp,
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
            as_it_is: false,
        },
        WindowOp::OpenLink {
            url: format!("https://example.com/{word}"),
        },
        WindowOp::OpenFile {
            id: 1,
            version: None,
            as_it_is: false,
        },
        WindowOp::ShowInFinder {
            id: 1,
            version: None,
            as_it_is: false,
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
        WindowOp::Chats(ChatOp::MacEngines),
        WindowOp::Chats(ChatOp::MacModels),
        WindowOp::Chats(ChatOp::MacPick {
            engine: 1,
            what: MacPick::Folder,
        }),
        WindowOp::Chats(ChatOp::MacAdd { picked: 1 }),
        WindowOp::Chats(ChatOp::MacChange {
            model: 1,
            change: MacChange::Name(word.into()),
        }),
        WindowOp::Chats(ChatOp::MacStart { model: 1 }),
        WindowOp::Chats(ChatOp::MacStop { model: 1 }),
        WindowOp::Chats(ChatOp::MacBefore { model: 1 }),
        WindowOp::Chats(ChatOp::MacKey { model: 1 }),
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
        WindowOp::ReadList { .. } => 77,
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
        WindowOp::LookInside { .. } => 33,
        WindowOp::KeptInCopies => 34,
        WindowOp::CloseCopy => 35,
        WindowOp::AskToGoBack => 36,
        WindowOp::Backups => 37,
        WindowOp::LookAtFolder { .. } => 38,
        WindowOp::ShowBackups => 39,
        WindowOp::ShowFromBefore { .. } => 40,
        WindowOp::TakeAwayLeftover => 41,
        WindowOp::BeforeGoingBack { .. } => 42,
        WindowOp::GoBack { .. } => 43,
        WindowOp::RenameAccount { .. } => 44,
        WindowOp::MoveCrew { .. } => 45,
        WindowOp::RemoveAccount { .. } => 46,
        WindowOp::Alike { .. } => 47,
        WindowOp::TimeSpent { .. } => 48,
        WindowOp::AsText { .. } => 49,
        WindowOp::Brain { .. } => 50,
        WindowOp::HasEvent(_) => 51,
        WindowOp::NameFolders => 52,
        WindowOp::AnswerNameFolder { .. } => 53,
        WindowOp::AskAboutFolders { .. } => 54,
        WindowOp::Chats(op) => match op {
            ChatOp::Models => 55,
            ChatOp::List(_) => 56,
            ChatOp::Open { .. } => 57,
            ChatOp::New { .. } => 58,
            ChatOp::Say { .. } => 59,
            ChatOp::GoOn { .. } => 60,
            ChatOp::AskAgain { .. } => 61,
            ChatOp::Stop { .. } => 62,
            ChatOp::Tune { .. } => 63,
            ChatOp::Model { .. } => 64,
            ChatOp::Rename { .. } => 65,
            ChatOp::Usual { .. } => 66,
            ChatOp::WhoWorks => 67,
            ChatOp::MacEngines => 68,
            ChatOp::MacModels => 69,
            ChatOp::MacPick { .. } => 70,
            ChatOp::MacAdd { .. } => 71,
            ChatOp::MacChange { .. } => 72,
            ChatOp::MacStart { .. } => 73,
            ChatOp::MacStop { .. } => 74,
            ChatOp::MacBefore { .. } => 75,
            ChatOp::MacKey { .. } => 76,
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
