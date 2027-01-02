//! One of each call that only the window makes.

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use nonlinear_server::Places;
use nonlinear_wire::{
    AiProgram, ChatFind, ChatOp, HistoryBy, HookDoes, InboxFilter, MacChange, MacPick, NewAccount,
    Newest, RefreshAction, Rows, SignInTo, TrashId, TrashKind, Tuning, WhichAccount, WindowOp,
};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::{Value, json};

/// The account that `AddAccount` adds.
const SECOND: WhichAccount = WhichAccount {
    program: AiProgram::Claude,
    id: Some(1),
};

// Stale settings exercise every call without saving a key or contacting a company.
pub fn company_key_ops(word: &str) -> Vec<WindowOp> {
    use nonlinear_wire::{KeyLimit, KeyLimits, KeySettings};
    vec![
        WindowOp::CompanyKeys,
        WindowOp::SaveCompanyKey {
            id: Some(1),
            seen: Some(-1),
            settings: KeySettings {
                name: word.into(),
                company: word.into(),
                limits: KeyLimits {
                    day: KeyLimit::No,
                    month: KeyLimit::No,
                    month_day: 1,
                },
                hosts: None,
                service: None,
                save_work: None,
                retry_seconds: Some(0),
            },
        },
        WindowOp::AskCompanyKey { id: 1, seen: -1 },
        WindowOp::ForgetCompanyKey { id: 1, seen: -1 },
        WindowOp::AllKeysLimit {
            month: KeyLimit::No,
            seen: -1,
        },
        WindowOp::KeyModels {
            id: 1,
            refresh: false,
        },
        WindowOp::KeyModels {
            id: 1,
            refresh: true,
        },
        WindowOp::PickKeyModel {
            id: 1,
            name: word.into(),
        },
    ]
}

pub fn automation(word: &str) -> nonlinear_wire::Automation {
    nonlinear_wire::Automation {
        id: 0,
        team: "TST".into(),
        name: word.into(),
        when: nonlinear_wire::When::Filed,
        only_if: vec![],
        then: vec![nonlinear_wire::Effect::Comment(word.into())],
        on: true,
        minute: Some(200),
        hour: Some(10),
        next_at: None,
        why: None,
        stopped_at: None,
    }
}

/// `word` is in every text that a call can carry, so that a test can see where it goes.
/// Everything about a file is about the attachment with the number 1, and what could go to the
/// trash is `TST-1`.
pub fn window_ops(word: &str) -> Vec<WindowOp> {
    let mut ops = company_key_ops(word);
    ops.extend([
        WindowOp::Rows(Rows::These(vec![word.into()])),
        WindowOp::Basics,
        WindowOp::Favorites,
        WindowOp::HouseRules,
        WindowOp::HouseRuleVersions { id: 1 },
        WindowOp::RulesOf {
            crew: 1,
            project: None,
        },
        WindowOp::Bell(nonlinear_wire::BellTarget::Project(1)),
        WindowOp::SavedViews,
        WindowOp::AutomationRuns { team: "TST".into() },
        WindowOp::TryAutomation(automation(word)),
        WindowOp::Snoozed,
        WindowOp::Running(nonlinear_wire::RunningFor::Agent(1)),
        WindowOp::RunningCounts,
        WindowOp::RunningText { id: word.into() },
        WindowOp::StopRunning { id: word.into() },
        WindowOp::DecideFrom {
            room: nonlinear_wire::RoomId::Everyone,
            from: nonlinear_wire::SaidId::Message(1),
            text: "A choice".into(),
            project: None,
        },
        WindowOp::FindInRooms {
            room: None,
            text: "word".into(),
        },
        WindowOp::ReadStyles {
            look: None,
            css: String::new(),
            html: None,
        },
        WindowOp::CanvasSince {
            canvas: 0,
            since: 0,
        },
        WindowOp::WhoWaits { canvas: 0 },
        WindowOp::CanvasAsks,
        WindowOp::AnswerCanvasAsk {
            ask: uuid::Uuid::nil(),
            answer: nonlinear_wire::CanvasAnswer::No(word.into()),
        },
        WindowOp::PointAt(nonlinear_wire::PointAt {
            canvas: 0,
            window: uuid::Uuid::nil(),
            on: vec![],
        }),
        WindowOp::FinishShapes {
            canvas: 0,
            seen: 0,
            whole: vec![json!({"type":"text","id":"one","text":word})],
        },
        WindowOp::RoomPage {
            room: nonlinear_wire::RoomId::Everyone,
            before: None,
            limit: 20,
        },
        WindowOp::SeenRoom {
            room: nonlinear_wire::RoomId::Everyone,
            upto: nonlinear_wire::SaidId::Message(1),
        },
        WindowOp::ListRoom {
            hide: false,
            issue: "TST-1".into(),
        },
        WindowOp::AskLinearKey,
        WindowOp::LinearKey,
        WindowOp::ForgetLinearKey,
        WindowOp::PracticeTeams,
        WindowOp::PracticeStart {
            since: None,
            teams: vec![word.into()],
        },
        WindowOp::PracticeChoose(nonlinear_wire::Choices {
            me: Some(word.into()),
            ..Default::default()
        }),
        WindowOp::PracticeProgress,
        WindowOp::PracticeStop,
        WindowOp::PracticeReport,
        WindowOp::PracticeLook,
        WindowOp::PracticeOpen,
        WindowOp::PracticeThrowAway { since: 1 },
        WindowOp::PracticeAgents { since: 1, on: true },
        WindowOp::PracticeDiscard,
        WindowOp::PracticeSaveReport { since: 1 },
        WindowOp::PracticeIssueUrl {
            id: "TST-1".into(),
            since: None,
        },
        WindowOp::ProjectCourse { project: 1 },
        WindowOp::ProjectDay {
            project: 1,
            day: "2026-12-31".into(),
            which: nonlinear_wire::CourseWhich::All,
        },
        WindowOp::ProjectUpdates {
            project: 1,
            before: 9,
        },
        WindowOp::UpdateVersions {
            update: 1,
            before: 9,
        },
        WindowOp::NamedIn { id: "TST-1".into() },
        WindowOp::History {
            issue: None,
            before: None,
            limit: 10,
            by: HistoryBy::Agents,
        },
        WindowOp::CrewTalk,
        WindowOp::SetCrewTalk {
            from: Default::default(),
            to: nonlinear_wire::CrewTalk {
                everybody: true,
                ..Default::default()
            },
        },
        WindowOp::Pauses,
        WindowOp::PreviewUndo {
            crew: 1,
            since: 0,
            before: None,
        },
        WindowOp::CanGoBack { limit: 10 },
        WindowOp::HistoryTexts { event: 0 },
        WindowOp::ChangesSince { at: 0 },
        WindowOp::SetPref {
            key: format!("key {word}"),
            value: json!({ word: word }),
        },
        WindowOp::ExportPages { page: None },
        WindowOp::PageCompare {
            page: 1,
            version: 1,
        },
        WindowOp::PageNamedIn { page: 1 },
        WindowOp::PageSince {
            page: 1,
            read: None,
        },
        WindowOp::SawPage {
            page: 1,
            version: 1,
            places: vec![],
        },
        WindowOp::TextPageLinks {
            source: nonlinear_wire::PageSource::Message(1),
        },
        WindowOp::IssuePageLinks { id: "TST-1".into() },
        WindowOp::ProjectFiles { project: None },
        WindowOp::PageFile { id: 99 },
        WindowOp::PagesMap { project: None },
        WindowOp::IssuesLines {
            text: word.into(),
            team: None,
            view: None,
            filter: vec![],
        },
        WindowOp::FarPicture {
            url: format!("https://example.com/{word}.png"),
        },
        WindowOp::PickDocsFolder { replace: None },
        WindowOp::ShowDocsItem {
            id: 1,
            path: word.into(),
            open_in: true,
        },
        WindowOp::AddDocsFolder {
            pick: word.into(),
            project: None,
            agents: false,
            agent_write: false,
            write: false,
            hidden: false,
        },
        WindowOp::ChangeDocsFolder {
            from: 0,
            pick: None,
            id: 1,
            project: None,
            agents: false,
            agent_write: false,
            write: false,
            hidden: false,
        },
        WindowOp::WriteDocsText {
            id: 1,
            revision: 0,
            edit: nonlinear_wire::DocsEdit::Text {
                path: word.into(),
                base: String::new(),
                text: word.into(),
            },
        },
        WindowOp::DocsChanges {
            before: None,
            limit: None,
            id: 1,
            change: None,
        },
        WindowOp::ReadDocsFolder {
            visible: vec![],
            id: 1,
            path: word.into(),
            words: String::new(),
            offset: 0,
            known: None,
            reveal: true,
        },
        WindowOp::PickFolder { why: word.into() },
        WindowOp::SaveAs {
            id: 1,
            version: None,
            as_it_is: false,
        },
        WindowOp::SaveMade {
            sha: word.into(),
            name: word.into(),
        },
        WindowOp::CutOut { sha: word.into() },
        WindowOp::CanvasesOfChat { chat: 0 },
        WindowOp::CanvasWasSent {
            chat: 0,
            canvas: 0,
            thing: None,
            change: 0,
            picture: None,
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
        WindowOp::Quick(nonlinear_wire::Quick::Show),
        WindowOp::Quick(nonlinear_wire::Quick::Off),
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
        WindowOp::Looks,
        WindowOp::Trash,
        WindowOp::BeforeTrash(TrashId {
            kind: TrashKind::Issue,
            id: "TST-1".into(),
        }),
        WindowOp::ReviewQueue {
            page: nonlinear_wire::QueuePage {
                queue: false,
                filter: None,
                pull: None,
                offset: 0,
                limit: 100,
            },
            team: "TST".into(),
            project: None,
        },
        WindowOp::IssueForPull {
            team: "TST".into(),
            project: None,
            pull: 1,
            head: word.into(),
            title: word.into(),
            anyway: true,
        },
        WindowOp::SendReview(nonlinear_wire::ReviewBatch {
            pull: 1,
            head: word.into(),
            base: word.into(),
            viewer: word.into(),
            body: None,
            replies: Default::default(),
            resolve: Default::default(),
        }),
        WindowOp::PullReview {
            pull: 1,
            head: word.into(),
        },
        WindowOp::ReviewFile {
            pull: 1,
            head: word.into(),
            base: word.into(),
            path: word.into(),
            anyway: false,
        },
        WindowOp::GitHub,
        WindowOp::ReposToChoose,
        WindowOp::Worktrees,
        WindowOp::GitWork {
            team: "TST".into(),
            page: None,
        },
        WindowOp::SharedWork {
            issue: "TST-1".into(),
        },
        WindowOp::WhereItWouldStart {
            issue: "TST-1".into(),
        },
        WindowOp::ShowFolder {
            issue: "TST-1".into(),
        },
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
        WindowOp::MadeBy {
            requests: vec![uuid::Uuid::nil()],
        },
        WindowOp::InStatuses { id: "TST-1".into() },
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
        WindowOp::Tokens {
            days: Some(7),
            range: None,
            issues: None,
        },
        WindowOp::SessionFolders,
        WindowOp::CountTokens { on: true },
        WindowOp::WorkStats { days: Some(7) },
        WindowOp::InSettings { team: "TST".into() },
        // ---- The backups ----
        WindowOp::LookInside {
            backup: format!("/{word}").into(),
        },
        WindowOp::KeptInCopies,
        WindowOp::ShowKeptCopies,
        WindowOp::NonLink,
        WindowOp::LinkNon,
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
            from: word.into(),
            label: format!("Another {word}"),
        },
        WindowOp::MoveCrew {
            crew: vec![1],
            account: WhichAccount { id: None, ..SECOND },
        },
        // After the calls that need this account.
        WindowOp::RemoveAccount {
            account: SECOND,
            moves: Vec::new(),
        },
        WindowOp::NameFolders,
        // Nobody was asked about a folder yet.
        WindowOp::AnswerNameFolder {
            id: 1,
            counts: true,
            seen: None,
        },
        WindowOp::AskAboutFolders { on: false },
        WindowOp::Chats(ChatOp::Models),
        WindowOp::Chats(ChatOp::List(ChatFind {
            after: None,
            words: word.into(),
            limit: 10,
        })),
        WindowOp::Chats(ChatOp::Open {
            if_here: None,
            chat: 1,
            before: None,
        }),
        WindowOp::Chats(ChatOp::New {
            model: 1,
            for_work: None,
            tuning: None,
        }),
        WindowOp::Chats(ChatOp::Say {
            chat: 1,
            words: word.into(),
            files: Vec::new(),
            drawings: None,
            purpose: None,
        }),
        WindowOp::Chats(ChatOp::GoOn { chat: 1 }),
        WindowOp::Chats(ChatOp::AskAgain { chat: 1 }),
        WindowOp::Chats(ChatOp::Stop { chat: 1 }),
        WindowOp::Chats(ChatOp::Tune {
            chat: 1,
            tuning: Tuning::default(),
            instructions: Some(word.into()),
        }),
        WindowOp::Chats(ChatOp::Model {
            chat: 1,
            model: 1,
            work: None,
        }),
        WindowOp::Chats(ChatOp::Rename {
            chat: 1,
            name: word.into(),
        }),
        WindowOp::Chats(ChatOp::Branch { chat: 1, said: 1 }),
        WindowOp::Chats(ChatOp::Suggestion {
            id: "own-1".into(),
            put: Some(("always".into(), word.into())),
        }),
        WindowOp::Chats(ChatOp::SaidAt { said: 1 }),
        WindowOp::Chats(ChatOp::TurnFiles {
            chat: 1,
            said: 1,
            from: 0,
        }),
        WindowOp::Chats(ChatOp::TurnFile {
            chat: 1,
            said: 1,
            path: word.into(),
        }),
        WindowOp::Chats(ChatOp::Chapter {
            chat: 1,
            said: 1,
            was: String::new(),
            name: word.into(),
        }),
        WindowOp::Chats(ChatOp::Usual {
            model: 1,
            tuning: Tuning::default(),
        }),
        WindowOp::Chats(ChatOp::WhoWorks),
        WindowOp::Chats(ChatOp::Permissions),
        WindowOp::CodeFolders { id: "TST-1".into() },
        WindowOp::CodeLook {
            id: "TST-1".into(),
            folder: word.into(),
            against: nonlinear_wire::Against::Start,
        },
        WindowOp::CodeFile {
            id: "TST-1".into(),
            folder: word.into(),
            path: word.into(),
            was: None,
            against: nonlinear_wire::Against::Start,
            anyway: false,
        },
        WindowOp::CodeOpen {
            id: "TST-1".into(),
            folder: word.into(),
            path: word.into(),
            edit: None,
            older: None,
        },
        WindowOp::CodeSave {
            id: "TST-1".into(),
            folder: word.into(),
            path: word.into(),
            edit: nonlinear_wire::CodeEdit {
                stamp: word.into(),
                from: word.into(),
                to: word.into(),
            },
        },
        WindowOp::CodeDrafts {
            id: "TST-1".into(),
            after: None,
        },
        WindowOp::CodeDraft {
            id: "TST-1".into(),
            key: uuid::Uuid::nil(),
            seen: None,
            draft: None,
        },
        WindowOp::CodeFind {
            id: "TST-1".into(),
            folder: word.into(),
            query: nonlinear_wire::CodeQuery {
                words: word.into(),
                pattern: false,
                case: false,
                only: None,
                changed: false,
            },
            next: None,
            offset: None,
        },
        WindowOp::CodeTree {
            id: "TST-1".into(),
            folder: word.into(),
        },
        WindowOp::OpenTool {
            id: "TST-1".into(),
            folder: word.into(),
            path: None,
        },
        WindowOp::Fit {
            folder: format!("/{word}").into(),
        },
        WindowOp::Chats(ChatOp::MacEngines),
        WindowOp::Chats(ChatOp::BringLook {
            more: None,
            words: Some("You: hello".into()),
        }),
        WindowOp::Chats(ChatOp::BringFind {
            batch: String::new(),
            words: "question".into(),
        }),
        WindowOp::Chats(ChatOp::BringForget {
            batch: String::new(),
        }),
        WindowOp::Chats(ChatOp::BringIn {
            batch: String::new(),
            choices: vec![0],
            keep: false,
        }),
        WindowOp::Chats(ChatOp::KeepConversations {
            seen: nonlinear_wire::KeptChats {
                saved_days: None,
                saved_also_here: false,
                revision: 0,
                paused: false,
                days: Some(0),
                also_begun_here: false,
                count: 0,
                bytes: 0,
                due: vec![1],
            },
        }),
        WindowOp::Chats(ChatOp::Kept {
            days: None,
            also_begun_here: false,
        }),
        WindowOp::Chats(ChatOp::MacLlama),
        WindowOp::Chats(ChatOp::MacDiscover {
            more: None,
            kind: nonlinear_wire::EngineKind::Address,
            address: String::new(),
            local: false,
            with_key: false,
            model: None,
        }),
        WindowOp::Chats(ChatOp::MacModels),
        WindowOp::Chats(ChatOp::MacRefresh),
        WindowOp::Chats(ChatOp::MacDismiss { picked: 0 }),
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
        WindowOp::Chats(ChatOp::MacUnload { model: 1 }),
        WindowOp::Chats(ChatOp::MacBefore { model: 1 }),
        WindowOp::Chats(ChatOp::MacKey { model: 1 }),
        WindowOp::Chats(ChatOp::WorkPane {
            chat: 1,
            project: None,
        }),
        WindowOp::Chats(ChatOp::Plan { project: 1 }),
        WindowOp::Chats(ChatOp::Lead {
            project: 1,
            crew: 1,
            model: 1,
            tuning: Tuning::default(),
        }),
        WindowOp::Chats(ChatOp::Offers { chat: 1 }),
        // Say, its answer, Go on with its note, and Ask again.
        WindowOp::Chats(ChatOp::Refresh {
            chat: 1,
            last: 5,
            action: RefreshAction::Now,
        }),
        WindowOp::Chats(ChatOp::TakeOffer {
            id: 1,
            seal: word.into(),
            taken: vec![],
        }),
        WindowOp::Chats(ChatOp::LeaveOffer {
            id: 1,
            seal: word.into(),
        }),
        WindowOp::WaitingOnYou,
        WindowOp::ReadList {
            team: "TST".into(),
            text: word.into(),
        },
        WindowOp::AddLink {
            id: "TST-1".into(),
            url: "https://example.org".into(),
            title: word.into(),
        },
        WindowOp::Waiting,
        WindowOp::Inbox {
            filter: InboxFilter::Happened,
            before: None,
            limit: 10,
        },
        WindowOp::Numbers,
        WindowOp::MacNotices,
        WindowOp::KeepLately {
            address: format!("/{word}"),
        },
        WindowOp::Lately,
        WindowOp::Tabs { window: Some(0) },
        WindowOp::KeepTabs {
            window: 0,
            layout: nonlinear_wire::WindowTabs {
                revision: None,
                panes: None,
                active: 1,
                tabs: vec![nonlinear_wire::WindowTab {
                    id: 1,
                    entries: vec!["/waiting".into()],
                    at: 0,
                    pinned: false,
                }],
            },
        },
        WindowOp::Tools,
        WindowOp::SetChatContext {
            key: "chat-context.work.ask.all".into(),
            from: Value::Null,
            to: json!("always"),
        },
        WindowOp::SameTool {
            pair: nonlinear_wire::ToolPair {
                one: "a".repeat(64),
                other: "b".repeat(64),
                same: None,
            },
            same: Some(false),
        },
        WindowOp::Finding,
        WindowOp::ChangeFinding(nonlinear_wire::FindingAction::ReadNew),
        WindowOp::CodeRuns {
            id: "TST-1".into(),
            folder: word.into(),
        },
        WindowOp::CodeRunText {
            run: uuid::Uuid::nil(),
        },
        WindowOp::CodeRunPane {
            id: "TST-1".into(),
            folder: word.into(),
            kind: nonlinear_wire::CodeRunKind::Run,
            write: false,
        },
        WindowOp::CodeRunStop {
            run: uuid::Uuid::nil(),
        },
        WindowOp::CodeRunLast {
            run: uuid::Uuid::nil(),
        },
        WindowOp::CodeRunSend {
            id: "TST-1".into(),
            run: uuid::Uuid::nil(),
            shown: uuid::Uuid::nil(),
            say: word.into(),
        },
        WindowOp::WorkStop,
        WindowOp::StopAll { after_step: false },
        WindowOp::ResumeAll { event: 0 },
    ]);
    ops
}

/// The names of all calls of a kind, as they are sent. serde lists them when it gets one that
/// isn't there, so a new one is in it by itself.
pub fn all_calls<T: DeserializeOwned>() -> BTreeSet<String> {
    let why = serde_json::from_value::<T>(json!("no such call"));
    let why = why.err().unwrap().to_string();
    let all: BTreeSet<_> = why.split('`').skip(3).step_by(2).map(Into::into).collect();
    assert!(all.len() > 1, "serde says it in other words now: {why}");
    all
}

/// The name of a call, as it is sent.
pub fn call_name(op: &impl Serialize) -> String {
    match serde_json::to_value(op).unwrap() {
        Value::String(name) => name,
        with_fields => with_fields
            .as_object()
            .unwrap()
            .keys()
            .next()
            .unwrap()
            .clone(),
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
