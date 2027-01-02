//! What a call carries arrives, and what comes of it goes back. Every field of
//! every call has a value here that shows. The calls are written out in full, so
//! that a new field doesn't compile until somebody has given it one.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum::body::Body;
use axum::http::Method;
use common::window_ops::places;
use common::{Agent, Server, request};
use nonlinear_core::Clock;
use nonlinear_core::testing::{TestClock, owner_ctx};
use nonlinear_server::{Answers, AskedOfMac, StandIn, Window};
use nonlinear_wire::{
    AccountLimits, AccountMove, AccountRemoved, Accounts, AiProgram, AskView, Attached,
    AttachedFile, BackedUp, BackupsView, Basics, BeforeGoingBack, BeforeTrash, BrainPage, Change,
    ChangedSince, Changes, ClaimReply, Cloud, ColorName, CommentView, CopyKind, CourseWhich,
    CrewMember, DraftView, Edit, Emptied, EndedVote, Field, Filed, FontJob, FontRef, GO_BACK_PAGE,
    GhState, GitHubNow, Had, HeldIssue, HistoryBy, HistoryLine, Hit, HookChange, HookDoes,
    HookPlace, HowMany, InSettings, InboxFilter, InboxKind, InboxPage, IssueRow, IssueView,
    Joining, KeptCopies, ListFilter, Look, LookMode, Looks, MacShows, MadeIssue, MadeNow, Me,
    MilestoneForm, MovedToTeam, NameCounts, NameFolders, NewAccount, NewAsk, NewCrew, NewFile,
    NewHandoff, NewIssue, NewLabel, NewProject, Newest, NextItem, NextKind, Notice, Numbers, Op,
    Outcome, OwnerOp, Part, PlaceKind, PlaceState, Process, ProjectCourse, ProjectHealth,
    ProjectLine, ProjectPlan, ProofFile, ReadLines, RepoChoice, Report, Reported, Role, RowHeight,
    Rows, RowsPage, RunsOn, Saved, SavedMilestone, SecondPlace, SessionFolder, ShownInTrash, Sides,
    Sign, SignInTo, Since, Spent, Start, ToTrash, Tokens, Trash, TrashId, TrashItem, TrashKind,
    Undone, VoteResult, VoteTaken, VotesPage, Waiting, What, WhichAccount, WindowOp, WorkStats,
};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tempfile::TempDir;
use uuid::Uuid;

/// The test that sees what a call carries. A new call doesn't compile here until
/// it has one.
fn seen_by(op: &Op) -> fn() {
    match op {
        Op::Automations { .. } | Op::React(_) | Op::SetField { .. } | Op::Fields { .. } => {
            what_the_owner_is_told
        }
        Op::Wait { .. }
        | Op::Canvas { .. }
        | Op::CanvasList(_)
        | Op::CanvasNew(_)
        | Op::CanvasDraw(_)
        | Op::CanvasUndo { .. }
        | Op::CanvasRelease { .. }
        | Op::CanvasScreen(_)
        | Op::CanvasHtml { .. }
        | Op::CanvasPicture(_)
        | Op::CanvasLook(_)
        | Op::CanvasShot(_)
        | Op::CanvasCheck(_)
        | Op::Notes(_)
        | Op::AddNote(_)
        | Op::AnswerNote { .. } => a_drawing_in_two_places,
        Op::Rooms | Op::Say(_) | Op::ReadNew | Op::ReadRoom { .. } => {
            a_room_reaches_the_window_and_only_its_recipient
        }
        Op::Whoami
        | Op::SignOn { .. }
        | Op::RunsAs { .. }
        | Op::SignOff
        | Op::Heard { .. }
        | Op::LeftOut { .. } => who_and_where,
        Op::Repo { .. } | Op::ToMerge { .. } | Op::Started { .. } => what_is_linked_to_github,
        Op::RunsOn => which_account_and_which_hooks,
        Op::AskPause { .. } | Op::Next { .. } => what_is_next,
        Op::List(_)
        | Op::Areas { .. }
        | Op::Mine
        | Op::Map { .. }
        | Op::Find { .. }
        | Op::Search { .. } => what_is_looked_for,
        Op::Folders | Op::Folder { .. } | Op::EditFolder { .. } => what_the_window_asks_of_the_mac,
        Op::Pages { .. }
        | Op::Page { .. }
        | Op::PageVersions { .. }
        | Op::NewPage(_)
        | Op::WritePage(_)
        | Op::Suggestions { .. }
        | Op::AnswerSuggestions(_)
        | Op::CheckPage { .. }
        | Op::PageWrong { .. }
        | Op::IssuesBlock { .. }
        | Op::AttachToPage { .. }
        | Op::AttachText { .. } => what_is_read,
        Op::Roadmap
        | Op::Cycles { .. }
        | Op::CyclesPage { .. }
        | Op::Projects
        | Op::ProjectPlan { .. }
        | Op::EditUpdate { .. }
        | Op::DraftUpdate { .. } => what_is_added_to_a_team,
        Op::Links { .. } | Op::View { .. } | Op::Comments { .. } | Op::Brief { .. } => what_is_read,
        Op::Rules => what_agents_have_to_follow,
        Op::Templates { .. }
        | Op::Triage { .. }
        | Op::Judge { .. }
        | Op::Submit { .. }
        | Op::Create { .. } => a_new_issue,
        Op::CreateMany { .. } => a_pasted_list,
        Op::Claim { .. } | Op::Unclaim { .. } => taking_and_letting_go,
        Op::Comment { .. } | Op::Handoff { .. } | Op::Stuck { .. } | Op::Resolve { .. } => {
            what_is_said_on_an_issue
        }
        Op::Attach { .. } | Op::Prove { .. } | Op::File { .. } => {
            a_file_from_sending_it_to_showing_it
        }
        Op::Done { .. } | Op::Check { .. } => the_end_of_the_work,
        Op::Ask(_)
        | Op::AskList
        | Op::AskAnswered { .. }
        | Op::AskNotNeeded { .. }
        | Op::Told { .. } => a_question_and_its_answers,
        Op::Review { .. } | Op::Reviews { .. } => what_is_linked_to_github,
        Op::Opinions { .. } | Op::Opinion { .. } | Op::Votes { .. } | Op::Vote { .. } => {
            how_big_an_issue_is
        }
        Op::Learn { .. } => what_is_learned,
        Op::Run(_) => what_is_said_about_a_run,
        Op::Runs(_) => a_task_is_private_and_a_late_start_cant_bring_it_back,
        Op::WhoseRun => whose_run_it_is,
        Op::Retired { .. } => who_was_retired,
        Op::NameInFolder { .. } => whether_a_name_in_a_folder_counts,
        Op::Edit(_) => what_is_changed,
        Op::EditIssue { .. } => an_issue_and_what_it_waits_for,
        Op::Relate { .. } | Op::Unrelate { .. } => how_issues_are_tied,
        Op::Owner(op) => match op {
            OwnerOp::Follow { .. }
            | OwnerOp::ViewBell { .. }
            | OwnerOp::SaveView(_)
            | OwnerOp::SetFavorites(_)
            | OwnerOp::Snooze(_)
            | OwnerOp::SaveAutomation { .. }
            | OwnerOp::SkipAutomation { .. }
            | OwnerOp::UndoAutomation { .. }
            | OwnerOp::SaveField(_) => what_the_owner_is_told,
            OwnerOp::ChangePage { .. }
            | OwnerOp::MovePage { .. }
            | OwnerOp::DuplicatePage { .. } => what_is_read,
            OwnerOp::SettleNote { .. }
            | OwnerOp::PlaceNote { .. }
            | OwnerOp::NoteToIssue { .. }
            | OwnerOp::AskInstead(_)
            | OwnerOp::GiveNote { .. }
            | OwnerOp::ChangePart(_)
            | OwnerOp::CanvasBack { .. }
            | OwnerOp::ScreenBack { .. }
            | OwnerOp::AskScreens(_)
            | OwnerOp::AskOpinions(_)
            | OwnerOp::PickToIssue { .. }
            | OwnerOp::AddToIssue { .. } => a_drawing_in_two_places,
            OwnerOp::WorkRepo { .. }
            | OwnerOp::WorkFolder { .. }
            | OwnerOp::MayMerge { .. }
            | OwnerOp::LinkPull { .. }
            | OwnerOp::GoesFirst { .. }
            | OwnerOp::MergeRules { .. }
            | OwnerOp::TrustAuthor { .. } => what_is_linked_to_github,
            OwnerOp::NotRelated { .. } => how_issues_are_tied,
            OwnerOp::AddTeamLike { .. } => a_team_like_another,
            OwnerOp::Pause { .. } | OwnerOp::GoOn { .. } | OwnerOp::SetWaitsForMe { .. } => {
                what_is_next
            }
            OwnerOp::AddTeam { .. }
            | OwnerOp::AddCrew(_)
            | OwnerOp::RenameCrew { .. }
            | OwnerOp::CallOwner { .. } => who_works_here,
            OwnerOp::CycleDates { .. }
            | OwnerOp::SaveInitiative { .. }
            | OwnerOp::AddProject(_)
            | OwnerOp::SaveMilestone { .. }
            | OwnerOp::DiscardUpdate { .. }
            | OwnerOp::PublishUpdate { .. }
            | OwnerOp::AddStatus { .. }
            | OwnerOp::AddLabelToTeam(_) => what_is_added_to_a_team,
            OwnerOp::BuildOpinion(_)
            | OwnerOp::AskAboutIdea(_)
            | OwnerOp::RequestOpinions { .. }
            | OwnerOp::EndOpinions { .. }
            | OwnerOp::ChooseSummaryWriter { .. }
            | OwnerOp::AskForVote { .. }
            | OwnerOp::EndVote { .. }
            | OwnerOp::SettleVote { .. } => how_big_an_issue_is,
            OwnerOp::JoinLabels { .. } => two_labels_that_become_one,
            OwnerOp::SaveHouseRule { .. } => what_agents_have_to_follow,
            OwnerOp::SaveTemplate { .. } | OwnerOp::TriageRule { .. } => a_new_issue,
            OwnerOp::FileIssue { .. } => a_new_issue,
            OwnerOp::Place { .. } => a_card_that_is_dragged,
            OwnerOp::MoveToTeam { .. } => issues_for_another_team,
            OwnerOp::Answer { .. } | OwnerOp::RejectReport { .. } => a_question_and_its_answers,
            OwnerOp::MarkRead(_) => what_the_owner_is_told,
            OwnerOp::EndClaim { .. } => taking_and_letting_go,
            OwnerOp::MarkDone { .. } => the_end_of_the_work,
            OwnerOp::SetSecondBackupFolder { .. } | OwnerOp::BackUpNow => where_backups_go,
            OwnerOp::UndoSince { .. } | OwnerOp::Undo { .. } => what_is_taken_back,
            OwnerOp::Trash(_)
            | OwnerOp::PutBack(_)
            | OwnerOp::RestoreShown(_)
            | OwnerOp::EmptyTrash(_) => what_goes_away,
            OwnerOp::SetLook(_)
            | OwnerOp::SaveLook { .. }
            | OwnerOp::RenameLook { .. }
            | OwnerOp::AddFont { .. }
            | OwnerOp::RenameFont { .. } => how_the_window_looks,
        },
        Op::Window(op) => match op {
            WindowOp::PageCompare { .. }
            | WindowOp::PageNamedIn { .. }
            | WindowOp::PageSince { .. }
            | WindowOp::SawPage { .. }
            | WindowOp::IssuePageLinks { .. }
            | WindowOp::TextPageLinks { .. }
            | WindowOp::ProjectFiles { .. }
            | WindowOp::PageFile { .. }
            | WindowOp::Finding
            | WindowOp::ChangeFinding(_)
            | WindowOp::PagesMap { .. }
            | WindowOp::IssuesLines { .. }
            // It gives back a text, and only the everyday copy asks for one.
            | WindowOp::FarPicture { .. } => what_is_read,
            WindowOp::HouseRules
            | WindowOp::HouseRuleVersions { .. }
            | WindowOp::RulesOf { .. } => what_agents_have_to_follow,
            WindowOp::AutomationRuns { .. }
            | WindowOp::TryAutomation(_)
            | WindowOp::Bell(_)
            | WindowOp::SavedViews
            | WindowOp::Favorites
            | WindowOp::Snoozed => what_the_owner_is_told,
            WindowOp::ReadStyles { .. } | WindowOp::CanvasSince { .. }
            | WindowOp::WhoWaits { .. }
            | WindowOp::CanvasAsks
            | WindowOp::AnswerCanvasAsk { .. }
            | WindowOp::PointAt(_)
            | WindowOp::FinishShapes { .. }
            | WindowOp::CanvasesOfChat { .. }
            | WindowOp::CanvasWasSent { .. } => a_drawing_in_two_places,
            WindowOp::DecideFrom { .. }
            | WindowOp::FindInRooms { .. }
            | WindowOp::RoomPage { .. }
            | WindowOp::SeenRoom { .. }
            | WindowOp::ListRoom { .. } => a_room_reaches_the_window_and_only_its_recipient,
            WindowOp::Looks => how_the_window_looks,
            WindowOp::NamedIn { .. } => how_issues_are_tied,
            WindowOp::ProjectCourse { .. }
            | WindowOp::ProjectDay { .. }
            | WindowOp::ProjectUpdates { .. }
            | WindowOp::UpdateVersions { .. } => what_is_added_to_a_team,
            WindowOp::Running(_)
            | WindowOp::RunningCounts
            | WindowOp::RunningText { .. }
            | WindowOp::StopRunning { .. } => a_task_is_private_and_a_late_start_cant_bring_it_back,
            WindowOp::CrewTalk
            | WindowOp::SetCrewTalk { .. }
            | WindowOp::Pauses
            | WindowOp::WorkStop
            | WindowOp::StopAll { .. }
            | WindowOp::ResumeAll { .. }
            | WindowOp::WaitingOnYou => what_is_next,
            WindowOp::PreviewUndo { .. } => what_is_taken_back,
            WindowOp::Chats(_) => what_is_said_in_a_chat,
            WindowOp::AddLink { .. }
            | WindowOp::Rows(_)
            | WindowOp::Basics
            | WindowOp::History { .. }
            | WindowOp::CanGoBack { .. }
            | WindowOp::HistoryTexts { .. }
            | WindowOp::HasEvent(_)
            | WindowOp::ChangesSince { .. }
            | WindowOp::SetChatContext { .. }
            | WindowOp::SetPref { .. }
            | WindowOp::SetDraft { .. }
            | WindowOp::Drafts
            | WindowOp::DraftsNamed { .. }
            | WindowOp::KeepTabs { .. }
        | WindowOp::KeepLately { .. }
            | WindowOp::Tabs { .. }
        | WindowOp::Lately => what_the_window_shows,
            WindowOp::Crew
            | WindowOp::WorkOf { .. }
            | WindowOp::Accounts
            | WindowOp::AddAccount(_)
            | WindowOp::RenameAccount { .. }
            | WindowOp::RemoveAccount { .. }
            | WindowOp::MoveCrew { .. }
            | WindowOp::Hooks
            | WindowOp::HookChange { .. }
            | WindowOp::ChangeHooks { .. } => which_account_and_which_hooks,
            WindowOp::Tools | WindowOp::SameTool { .. } => which_account_and_which_hooks,
            WindowOp::NameFolders
            | WindowOp::AskAboutFolders { .. }
            | WindowOp::AnswerNameFolder { .. } => whether_a_name_in_a_folder_counts,
            WindowOp::Trash | WindowOp::BeforeTrash(_) => what_goes_away,
            WindowOp::Waiting
            | WindowOp::Inbox { .. }
            | WindowOp::Numbers
            | WindowOp::MacNotices => what_the_owner_is_told,
            WindowOp::Brain { .. }
            | WindowOp::Alike { .. }
            | WindowOp::ReadList { .. }
            | WindowOp::MadeBy { .. }
            | WindowOp::InStatuses { .. }
            | WindowOp::TimeSpent { .. }
            | WindowOp::AsText { .. }
            | WindowOp::InSettings { .. } => what_the_screens_read,
            WindowOp::BeforeJoin { .. } => two_labels_that_become_one,
            WindowOp::PullReview { .. } | WindowOp::ReviewFile { .. } | WindowOp::SendReview(_) | WindowOp::ReviewQueue { .. } | WindowOp::IssueForPull { .. } | WindowOp::GitWork { .. } | WindowOp::WhereItWouldStart { .. } | WindowOp::SharedWork { .. } | WindowOp::ShowFolder { .. } | WindowOp::GitHub | WindowOp::ReposToChoose | WindowOp::Worktrees => what_is_linked_to_github,
            WindowOp::Fit { .. }
            | WindowOp::CodeFolders { .. }
            | WindowOp::CodeLook { .. }
            | WindowOp::CodeFile { .. }
            | WindowOp::CodeFind { .. }
            | WindowOp::CodeOpen { .. } | WindowOp::CodeDrafts { .. } | WindowOp::CodeDraft { .. } | WindowOp::CodeSave { .. } | WindowOp::CodeTree { .. }
            | WindowOp::CodeRuns { .. } | WindowOp::CodeRunText { .. } | WindowOp::CodeRunPane { .. } | WindowOp::CodeRunStop { .. } | WindowOp::CodeRunLast { .. } | WindowOp::CodeRunSend { .. }
            | WindowOp::OpenTool { .. } => what_the_window_shows,
            WindowOp::Limits
            | WindowOp::RefreshLimits
            | WindowOp::Tokens { .. }
            | WindowOp::SessionFolders
            | WindowOp::CountTokens { .. }
            | WindowOp::WorkStats { .. } => what_was_used_and_what_was_done,
            WindowOp::CompanyKeys
            | WindowOp::SaveCompanyKey { .. }
            | WindowOp::AskCompanyKey { .. }
            | WindowOp::ForgetCompanyKey { .. }
            | WindowOp::AllKeysLimit { .. }
            | WindowOp::KeyModels { .. }
            | WindowOp::PickKeyModel { .. }
            | WindowOp::AskLinearKey
            | WindowOp::LinearKey
            | WindowOp::ForgetLinearKey
            | WindowOp::PracticeOpen
            | WindowOp::PracticeThrowAway { .. }
            | WindowOp::PracticeDiscard
            | WindowOp::PracticeAgents { .. }
            | WindowOp::PracticeStart { .. }
            | WindowOp::PracticeChoose(_)
            | WindowOp::PracticeStop
            | WindowOp::PracticeLook
            | WindowOp::PracticeTeams
            | WindowOp::PracticeSaveReport { .. }
            | WindowOp::PracticeIssueUrl { .. }
            | WindowOp::PracticeReport
            | WindowOp::PracticeProgress
            | WindowOp::AddDocsFolder { .. }
            | WindowOp::ChangeDocsFolder { .. }
            | WindowOp::WriteDocsText { .. }
            | WindowOp::PickDocsFolder { .. }
            | WindowOp::ShowDocsItem { .. }
            | WindowOp::DocsChanges { .. }
            | WindowOp::ReadDocsFolder { .. }
            | WindowOp::ExportPages { .. }
            | WindowOp::PickFolder { .. }
            | WindowOp::SaveAs { .. }
            | WindowOp::SaveMade { .. }
            | WindowOp::CutOut { .. }
            | WindowOp::OpenLink { .. }
            | WindowOp::OpenFile { .. }
            | WindowOp::ShowInFinder { .. }
            | WindowOp::Quick(_)
        | WindowOp::NewWindow { .. }
            | WindowOp::SignIn { .. }
            | WindowOp::NonLink
            | WindowOp::LinkNon
            | WindowOp::AtLogin { .. }
            | WindowOp::MacShows
            | WindowOp::AskForNotices
            | WindowOp::OpenNoticeSettings => what_the_window_asks_of_the_mac,
            WindowOp::LookInside { .. }
            | WindowOp::KeptInCopies
            | WindowOp::ShowKeptCopies
            | WindowOp::CloseCopy
            | WindowOp::AskToGoBack => a_backup_that_is_looked_into,
            WindowOp::Backups
            | WindowOp::LookAtFolder { .. }
            | WindowOp::ShowBackups
            | WindowOp::ShowFromBefore { .. }
            | WindowOp::TakeAwayLeftover
            | WindowOp::BeforeGoingBack { .. }
            | WindowOp::GoBack { .. } => the_backups_and_going_back_to_one,
        },
    }
}

const _: fn(&Op) -> fn() = seen_by;

/// Sends a call that has to work, and reads its answer.
async fn ask<T: DeserializeOwned>(s: &Server, who: &Agent, op: Op) -> T {
    let ok = s.call(who, serde_json::to_value(&op).unwrap()).await.ok();
    serde_json::from_value(ok).unwrap()
}

/// Sends one that has to be refused, and gives back why.
async fn refused(s: &Server, who: &Agent, op: Op) -> String {
    let answer = s.call(who, serde_json::to_value(&op).unwrap()).await;
    assert!(answer.status >= 400, "{}", answer.body);
    answer
        .stand_down()
        .map_or_else(|| answer.status.to_string(), str::to_owned)
}

async fn owner<T: DeserializeOwned>(s: &Server, op: OwnerOp) -> T {
    ask(s, &s.owner(), Op::Owner(op)).await
}

async fn view(s: &Server, id: &str) -> IssueView {
    ask(s, &s.owner(), Op::View { id: id.into() }).await
}

async fn shown(s: &Server, id: &str) -> Option<Had> {
    view(s, id).await.claim.map(|claim| Had {
        crew: claim.crew,
        since: claim.since,
    })
}

fn change(s: &Server, sql: &str) {
    s.store
        .write(&owner_ctx(), "change", &sql, |tx| {
            tx.conn.execute_batch(sql)?;
            tx.event("change", None, Value::Null, Value::Null)
        })
        .unwrap();
}

/// Text from the newest row of the history of a kind.
fn newest(s: &Server, kind: &str) -> String {
    s.one(&format!(
        "SELECT after FROM events WHERE kind = '{kind}' ORDER BY id DESC LIMIT 1"
    ))
}

fn claim(id: &str) -> Op {
    Op::Claim {
        id: id.into(),
        anyway: false,
        with: Vec::new(),
    }
}

fn sign_on() -> Op {
    Op::SignOn {
        hooked: false,
        wrapped: false,
        take_over: false,
    }
}

fn plain(title: &str) -> NewIssue {
    NewIssue {
        fields: Vec::new(),
        team: None,
        title: title.into(),
        description: String::new(),
        kind: None,
        area: None,
        priority: 0,
        project: None,
        milestone: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: Vec::new(),
        outside: false,
        status: None,
        owners: Vec::new(),
        cycle: None,
        estimate: None,
        starts_on: None,
        due_on: None,
        files: Vec::new(),
    }
}

async fn create(s: &Server, issue: NewIssue) -> String {
    ask(s, &s.owner(), file(issue, true, &[])).await
}

fn file(issue: NewIssue, anyway: bool, blocked_by: &[&str]) -> Op {
    Op::Create {
        issue: Box::new(issue),
        anyway,
        blocked_by: blocked_by.iter().map(|id| (*id).into()).collect(),
    }
}

async fn add_team(s: &Server) -> i64 {
    let team = OwnerOp::AddTeam {
        prefix: "OTH".into(),
        name: "The others".into(),
    };
    owner(s, team).await
}

fn titles(issues: &[IssueView]) -> Vec<&str> {
    issues.iter().map(|issue| issue.title.as_str()).collect()
}

#[tokio::test]
async fn who_and_where() {
    let s = Server::new();
    let mut a = s.agent("agent-a").await;
    a.run = Some("run-1".into());
    a.worktree = Some(s.folder("tree"));
    // What is known about a run stays, whoever signs on in it next.
    for (hooked, wrapped, known) in [(true, false, [true, false]), (false, true, [true, true])] {
        let on = Op::SignOn {
            hooked,
            wrapped,
            take_over: false,
        };
        let id: String = ask(&s, &a, on).await;
        let me: Me = ask(&s, &a, Op::Whoami).await;
        assert_eq!((me.role, me.crew), (Role::Crew, Some(1)));
        assert_eq!(me.name.as_deref(), Some("agent-a"));
        let shift = me.session.unwrap();
        assert_eq!(shift.id, id);
        assert_eq!(shift.program, "test");
        assert_eq!(shift.folder, a.folder);
        assert_eq!(shift.worktree, a.worktree);
        let about = ["hooked", "wrapped"];
        let about = about.map(|one| s.one::<bool>(&format!("SELECT {one} FROM sessions")));
        assert_eq!(about, known);
        let run: String = s.one("SELECT external_id FROM sessions");
        assert_eq!(run, "run-1");
    }

    let process = Process::find(std::process::id()).unwrap();
    let runs_as = Op::RunsAs {
        process: Some(process.clone()),
    };
    assert!(ask::<bool>(&s, &a, runs_as).await);
    let noted = "FROM session_runs WHERE run = 'run-1'";
    assert_eq!(s.one::<u32>(&format!("SELECT pid {noted}")), process.pid);
    assert_eq!(
        s.one::<String>(&format!("SELECT began {noted}")),
        process.began
    );

    // Only a sign of progress moves the second of these.
    let times = || {
        (
            s.one::<i64>("SELECT last_heard FROM sessions"),
            s.one::<i64>("SELECT last_moved FROM sessions"),
        )
    };
    for (sign, moves) in [
        (Sign::Running, false),
        (Sign::Hook, true),
        (Sign::FileChange, true),
        (Sign::Command, true),
    ] {
        let before = times();
        s.clock.advance(1000);
        let () = ask(&s, &a, Op::Heard { sign }).await;
        let after = times();
        assert!(after.0 > before.0, "{sign:?}");
        assert_eq!(after.1 > before.1, moves, "{sign:?}");
    }

    let mut other = a.at(&s.folder("elsewhere"));
    other.run = Some("run-2".into());
    other.worktree = None;
    assert_eq!(refused(&s, &other, sign_on()).await, "name_in_use");
    let take = Op::SignOn {
        hooked: false,
        wrapped: false,
        take_over: true,
    };
    let taken: String = ask(&s, &other, take).await;
    let open: String = s.one("SELECT id FROM sessions WHERE ended_at IS NULL");
    assert_eq!(open, taken);
    let () = ask(&s, &other, Op::SignOff).await;
    assert_eq!(s.sessions(), 0);
    // The same goes for a session that starts by itself.
    let comment = Op::Comment {
        outside: false,
        id: s.issue("One").await,
        body: "Hello".into(),
    };
    let _: i64 = ask(&s, &a, comment).await;
    let new = |column: &str| -> String {
        s.one(&format!(
            "SELECT {column} FROM sessions WHERE ended_at IS NULL"
        ))
    };
    assert_eq!(new("external_id"), "run-1");
    assert_eq!(new("program"), "test");
    assert_eq!(new("folder"), a.folder.to_str().unwrap());
    let tree = a.worktree.as_ref().unwrap();
    assert_eq!(new("worktree"), tree.to_str().unwrap());
    assert!(!s.one::<bool>("SELECT hooked OR wrapped FROM sessions WHERE ended_at IS NULL"));
    let me: Me = ask(&s, &s.owner(), Op::Whoami).await;
    assert_eq!(me.role, Role::Owner);
    let me: Me = ask(&s, &s.reader(), Op::Whoami).await;
    assert_eq!(me.role, Role::ReadOnly);
    // Somebody whose name the crew doesn't have asks with the key that only reads. Nonlinear
    // never went back to a backup here, so there is nothing to hear. What is heard after it
    // did is in the core's and `non`'s tests of going back.
    for name in ["agent-z", "agent-a"] {
        let left_out = Op::LeftOut { name: name.into() };
        let line: Option<String> = ask(&s, &s.reader(), left_out).await;
        assert_eq!(line, None);
    }
}

#[tokio::test]
async fn a_new_issue() {
    let s = Server::new();
    let other = add_team(&s).await;
    change(
        &s,
        &format!("INSERT INTO projects(id, team_id, name) VALUES(7, {other}, 'p')"),
    );
    let mut parent = plain("The parent");
    parent.team = Some("OTH".into());
    let parent = create(&s, parent).await;
    let whole = NewIssue {
        fields: Vec::new(),
        team: Some("OTH".into()),
        title: "The title".into(),
        description: "The description".into(),
        kind: Some("bug".into()),
        area: Some("The area".into()),
        priority: 2,
        project: Some(7),
        cycle: None,
        estimate: None,
        milestone: None,
        parent: Some(parent.clone()),
        labels: vec!["One".into(), "Group › Two".into()],
        done_means: vec!["First this".into(), "Then that".into()],
        touches: vec!["src/a.rs".into()],
        outside: false,
        status: Some(s.one(&format!(
            "SELECT id FROM statuses WHERE team_id = {other} AND kind = 'review'"
        ))),
        owners: vec!["owner".into(), "agent-o".into()],
        starts_on: Some("2027-01-07".into()),
        due_on: Some("2027-01-31".into()),
        files: vec![NewFile {
            name: "plan.md".into(),
            sha: send_file(&s, &s.owner(), "A plan.").await.sha,
        }],
    };
    s.agent("agent-o").await;
    let id = create(&s, whole.clone()).await;
    let issue = view(&s, &id).await;
    assert_eq!(issue.id, id);
    assert_eq!(issue.status_kind, "review");
    assert_eq!(issue.owners, ["owner", "agent-o"]);
    assert_eq!(issue.starts_on.as_deref(), Some("2027-01-07"));
    assert_eq!(issue.due_on.as_deref(), Some("2027-01-31"));
    let [attached] = &issue.attachments[..] else {
        panic!("{:?}", issue.attachments)
    };
    assert_eq!(
        (attached.name.as_str(), attached.versions.len()),
        ("plan.md", 1)
    );
    // A status and owners are the owner's to say, and an agent hears that.
    let who = s.agent("agent-p").await;
    for (status, owners) in [(whole.status, Vec::new()), (None, whole.owners.clone())] {
        let mine = NewIssue {
            title: "An agent's own".into(),
            status,
            owners,
            files: Vec::new(),
            ..whole.clone()
        };
        let op = file(mine, true, &[]);
        let why = s.call(&who, serde_json::to_value(&op).unwrap()).await;
        assert!(why.refused(403).starts_with("Only the owner "));
    }
    assert_eq!(s.one::<i64>("SELECT count(*) FROM issues"), 2);
    // The window files it with the owner's own call, and hears which event to take back.
    // What it waits for comes with it.
    let template = nonlinear_wire::IssueTemplate {
        team: Some("OTH".into()),
        name: "Report".into(),
        ..Default::default()
    };
    let saved: nonlinear_wire::SavedTemplate = owner(
        &s,
        OwnerOp::SaveTemplate {
            replace: None,
            from: None,
            to: template,
        },
    )
    .await;
    let op = OwnerOp::FileIssue {
        template: Some(saved.id),
        issue: NewIssue {
            title: "For the window".into(),
            files: Vec::new(),
            ..whole.clone()
        },
        anyway: true,
        blocked_by: vec![id.clone()],
    };
    let filed: Filed = owner(&s, op).await;
    assert_eq!(filed.template, Some(saved.id));
    assert_eq!(
        s.one::<i64>("SELECT template_id FROM issues WHERE template_id IS NOT NULL"),
        saved.id
    );
    assert_eq!(view(&s, &filed.id).await.blocked_by, [id.as_str()]);
    let event: i64 = s.one("SELECT max(id) FROM events WHERE kind = 'issue.create'");
    assert_eq!(
        (filed.id.as_str(), &filed.events[..]),
        ("OTH-3", &[event][..])
    );
    assert_eq!(view(&s, &filed.id).await.status_kind, "review");
    assert_eq!(issue.team, "OTH");
    assert_eq!(issue.title, "The title");
    assert_eq!(issue.description, "The description");
    assert_eq!(issue.kind.as_deref(), Some("bug"));
    assert_eq!(issue.area.as_deref(), Some("The area"));
    assert_eq!(issue.priority, 2);
    assert_eq!(issue.project, Some(7));
    assert_eq!(issue.parent, Some(parent));
    let mut labels = issue.labels;
    labels.sort();
    assert_eq!(labels, ["Group › Two", "One"]);
    let lines: Vec<_> = issue.done_means.into_iter().map(|line| line.text).collect();
    assert_eq!(lines, ["First this", "Then that"]);
    assert_eq!(issue.touches, ["src/a.rs"]);
    assert!(!issue.outside);
    let mut outside = plain("From a stranger");
    outside.team = Some("TST".into());
    outside.outside = true;
    let id = create(&s, outside).await;
    assert!(view(&s, &id).await.outside);

    // The same again is only made when somebody insists.
    let a = s.agent("agent-a").await;
    let again = |anyway| {
        let issue = NewIssue {
            team: Some("OTH".into()),
            ..plain("The title")
        };
        file(issue, anyway, &[])
    };
    assert_eq!(refused(&s, &a, again(false)).await, "likely_duplicate");
    let made: String = ask(&s, &a, again(true)).await;
    assert_eq!(view(&s, &made).await.title, "The title");

    // The reviewer acts on another agent's finding, using the same queue as the window.
    let reviewer = s.agent("agent-b").await;
    change(&s, "UPDATE statuses SET hidden=0 WHERE kind='triage'");
    let team = Some("OTH".to_string());
    let queue: nonlinear_wire::Triage = ask(&s, &reviewer, Op::Triage { team: team.clone() }).await;
    let from = queue.rules["OTH"].clone();
    let _: Vec<i64> = owner(
        &s,
        OwnerOp::TriageRule {
            team: "OTH".into(),
            to: nonlinear_wire::TriageRule {
                sorted_by: Some(s.one("SELECT id FROM crew WHERE name='agent-b'")),
                also: vec![],
                ..from.clone()
            },
            from,
        },
    )
    .await;
    let all: Vec<nonlinear_wire::IssueTemplate> =
        ask(&s, &a, Op::Templates { team: team.clone() }).await;
    let finding: Filed = ask(
        &s,
        &a,
        Op::Submit {
            issue: NewIssue {
                team,
                ..plain("A finding")
            },
            template: Some(all[0].name.clone()),
            anyway: true,
            blocked_by: vec![],
        },
    )
    .await;
    assert!(finding.in_triage);
    let review = Op::Judge {
        ids: vec![finding.id.clone()],
        verdict: nonlinear_wire::TriageAnswer::Take { to: "To do".into() },
    };
    let _: Vec<i64> = ask(&s, &reviewer, review).await;
    assert_eq!(view(&s, &finding.id).await.status_kind, "todo");
}

#[tokio::test]
async fn how_big_an_issue_is() {
    let s = Server::new();
    let owner = s.owner();
    let id = create(&s, plain("one")).await;
    let scale = |scale: &str| json!({ "scale": scale });
    let change = json!({ "field": "estimates", "from": scale("off"), "to": scale("fibonacci") });
    let edit = json!({ "edit": [{ "what": { "team": "TST" }, "changes": [change] }] });
    s.call(&owner, edit).await.ok();
    let agent = s.agent("agent-a").await;
    let until = s.clock.now() + 60_000;
    let who = vec!["agent-a".into()];
    let op = OwnerOp::AskForVote {
        ids: vec![id.clone()],
        who,
        until: Some(until),
    };
    let votes: Vec<i64> = ask(&s, &owner, Op::Owner(op)).await;

    let all: VotesPage = ask(
        &s,
        &agent,
        Op::Votes {
            id: None,
            rounds: None,
            after: None,
        },
    )
    .await;
    assert_eq!((all.total, all.next), (1, None));
    let running = all.issues[0].running.as_ref().unwrap();
    assert_eq!((running.id, running.until), (votes[0], Some(until)));
    let op = Op::Vote {
        id: id.clone(),
        size: Some(5.0),
        why: "Two places".into(),
    };
    let taken: VoteTaken = ask(&s, &agent, op).await;
    assert_eq!((taken.voted, taken.of, taken.ended), (1, 1, false));

    s.call(
        &owner,
        json!({ "owner": { "end_vote": { "vote": votes[0] } } }),
    )
    .await
    .ok();
    let now = async || -> EndedVote {
        let mut all: VotesPage = ask(
            &s,
            &owner,
            Op::Votes {
                id: Some(id.clone()),
                rounds: Some(1),
                after: None,
            },
        )
        .await;
        all.issues.remove(0).ended.remove(0)
    };
    let over = now().await;
    let VoteResult::AllSay { size, said } = &over.result else {
        panic!("{over:?}");
    };
    assert_eq!(
        (*size, said[0].why.as_str(), over.settled),
        (5.0, "Two places", false)
    );
    let op = json!({ "owner": { "settle_vote": { "vote": votes[0] } } });
    assert_eq!(s.call(&owner, op).await.ok().as_array().unwrap().len(), 1);
    assert!(now().await.settled);

    let _writer = s.agent("agent-b").await;
    let round: i64 = ask(
        &s,
        &owner,
        Op::Owner(OwnerOp::RequestOpinions {
            id: id.clone(),
            who: vec!["agent-a".into(), "agent-b".into()],
            until: Some(until),
            options: nonlinear_wire::OpinionOptions {
                code: true,
                docs: false,
                brain: true,
                question: None,
                source: None,
                second: false,
            },
        }),
    )
    .await;
    let reply = nonlinear_wire::OpinionReply::Answer(nonlinear_wire::Opinion {
        advice: nonlinear_wire::Advice::Dont,
        why: "A copy already exists.".into(),
        steps: vec!["Read it".into()],
        size: 2.,
        risk: "Two copies".into(),
        read: vec![],
    });
    let _: () = ask(
        &s,
        &agent,
        Op::Opinion {
            id: id.clone(),
            round,
            reply,
        },
    )
    .await;
    let _: () = ask(&s, &owner, Op::Owner(OwnerOp::EndOpinions { round })).await;
    let _: () = ask(
        &s,
        &owner,
        Op::Owner(OwnerOp::ChooseSummaryWriter {
            round,
            name: "agent-b".into(),
        }),
    )
    .await;
    let page: nonlinear_wire::OpinionsPage = ask(
        &s,
        &agent,
        Op::Opinions {
            id,
            limit: None,
            offset: None,
        },
    )
    .await;
    let rounds = page.rounds;
    assert_eq!(rounds[0].opinions[0].answer.size, 2.);
    assert_eq!(rounds[0].writer.as_deref(), Some("agent-b"));
}

#[tokio::test]
async fn what_is_next() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    let _: String = ask(&s, &a, sign_on()).await;
    for (title, area, priority) in [
        ("Later", "Here", 3),
        ("Sooner", "Here", 1),
        ("Soonest", "There", 1),
    ] {
        let issue = NewIssue {
            area: Some(area.into()),
            priority,
            touches: vec!["src/a.rs".into()],
            ..plain(title)
        };
        create(&s, issue).await;
    }
    let next = async |area: Option<&str>, limit| -> Vec<NextItem> {
        let area = area.map(Into::into);
        ask(&s, &a, Op::Next { area, limit }).await
    };
    let of = |items: Vec<NextItem>| -> Vec<String> {
        items.into_iter().map(|item| item.issue.title).collect()
    };
    assert_eq!(of(next(None, 0).await), ["Sooner", "Soonest", "Later"]);
    assert_eq!(of(next(None, 1).await), ["Sooner"]);
    assert_eq!(of(next(Some("Here"), 0).await), ["Sooner", "Later"]);
    let first = next(Some("There"), 0).await.remove(0);
    assert_eq!(first.why, NextKind::Work);
    assert!(first.overlaps.is_empty());
    // What somebody else is working on in the same files is named with it.
    let b = s.agent("agent-b").await;
    let _: ClaimReply = ask(&s, &b, claim("TST-1")).await;
    let first = next(Some("There"), 0).await.remove(0);
    assert_eq!(first.overlaps[0].issue, "TST-1");
    assert_eq!(first.overlaps[0].files, ["src/a.rs"]);

    let set = json!({"owner":{"set_waits_for_me":{"limit":0}}});
    let changed = s.call(&s.owner(), set).await.ok();
    assert_eq!(changed.as_array().unwrap().len(), 1);
    let reply = s
        .call(&b, json!({"next":{"area":null,"limit":1}}))
        .await
        .body;
    // An older non reads only the list in ok, including during a hold.
    assert_eq!(reply["ok"], json!([]));
    assert_eq!(reply["held"]["waiting"], s.store.open_asks().unwrap().len());
    assert_eq!(reply["held"]["still_open"][0]["id"], "TST-1");
    assert_eq!(refused(&s, &a, claim("TST-2")).await, "waits_for_me");

    let (other, window, desk) = with_a_window(CopyKind::Test);
    let ask = json!({"ask_pause":{"what":"all","until":null,"resume":false}});
    other
        .call(&other.agent("agent-a").await, ask.clone())
        .await
        .refused(403);
    assert!(desk.asked().is_empty());
    other
        .call(
            &other.reader(),
            json!({"ask_pause":{"what":{"account":"missing"},"until":null,"resume":false}}),
        )
        .await
        .refused(404);
    assert!(desk.asked().is_empty());
    let no = Uuid::new_v4();
    let id: i64 = other.one("SELECT id FROM crew WHERE name='agent-a'");
    let one = json!({"ask_pause":{"what":{"crew":id},"until":null,"resume":false}});
    other
        .repeat(&other.reader(), no, one.clone())
        .await
        .refused(403);
    other.repeat(&other.reader(), no, one).await.refused(403);
    assert!(
        matches!(desk.asked().as_slice(), [AskedOfMac::Yes { words, .. }] if words.contains("agent-a"))
    );
    assert!(other.store.pauses().unwrap().is_empty());
    desk.prepare(Answers {
        yes: true,
        ..Default::default()
    });
    let yes = Uuid::new_v4();
    let saved = other.repeat(&other.reader(), yes, ask.clone()).await.ok();
    assert_eq!(other.repeat(&other.reader(), yes, ask).await.ok(), saved);
    assert_eq!(desk.asked().len(), 2);
    let talk = other
        .call(&window, json!({"window":"crew_talk"}))
        .await
        .ok();
    let from = &talk["settings"];
    let mut to = from.clone();
    to["everybody"] = json!(true);
    other
        .call(
            &window,
            json!({"window":{"set_crew_talk":{"from":from,"to":to}}}),
        )
        .await
        .ok();
    assert!(other.store.crew_talk().unwrap().settings.everybody);
    let paused = other.call(&window, json!({"window":"pauses"})).await.ok();
    assert_eq!(paused[0]["what"], "all");
    other
        .call(&window, json!({"owner":{"go_on":{"what":"all"}}}))
        .await
        .ok();
    let top = other
        .call(&window, json!({"window":"waiting_on_you"}))
        .await
        .ok();
    assert_eq!(
        top,
        json!({"waiting":other.store.open_asks().unwrap().len(), "teams":[], "waits_for_me":null, "held_agents":0})
    );
}

#[tokio::test]
async fn what_is_looked_for() {
    let s = Server::new();
    add_team(&s).await;
    for (team, area, title) in [
        ("TST", "Here", "A lamp"),
        ("TST", "There", "A table"),
        ("OTH", "Elsewhere", "Another lamp"),
    ] {
        let issue = NewIssue {
            team: Some(team.into()),
            area: Some(area.into()),
            ..plain(title)
        };
        create(&s, issue).await;
    }
    let a = s.agent("agent-a").await;
    let _: ClaimReply = ask(&s, &a, claim("TST-2")).await;
    let nothing = || ListFilter {
        fields: Vec::new(),
        view: None,
        team: None,
        area: None,
        mine: false,
        unclaimed: false,
        limit: 0,
    };
    for (filter, mut expected) in [
        (nothing(), vec!["A lamp", "A table", "Another lamp"]),
        (
            ListFilter {
                team: Some("OTH".into()),
                ..nothing()
            },
            vec!["Another lamp"],
        ),
        (
            ListFilter {
                area: Some("Here".into()),
                ..nothing()
            },
            vec!["A lamp"],
        ),
        (
            ListFilter {
                mine: true,
                ..nothing()
            },
            vec!["A table"],
        ),
        (
            ListFilter {
                unclaimed: true,
                ..nothing()
            },
            vec!["A lamp", "Another lamp"],
        ),
    ] {
        let found: Vec<IssueView> = ask(&s, &a, Op::List(filter)).await;
        let mut found = titles(&found);
        found.sort_unstable();
        expected.sort_unstable();
        assert_eq!(found, expected);
    }
    let one = ListFilter {
        limit: 1,
        ..nothing()
    };
    let found: Vec<IssueView> = ask(&s, &a, Op::List(one)).await;
    assert_eq!(found.len(), 1);
    let mine: Vec<IssueView> = ask(&s, &a, Op::Mine).await;
    assert_eq!(titles(&mine), ["A table"]);

    let areas = async |team: Option<&str>| -> Vec<(String, i64)> {
        let team = team.map(Into::into);
        ask(&s, &a, Op::Areas { team }).await
    };
    let all = [("Elsewhere", 1), ("Here", 1), ("There", 1)];
    assert_eq!(areas(None).await, all.map(|(name, n)| (name.to_owned(), n)));
    assert_eq!(areas(Some("OTH")).await, [("Elsewhere".to_owned(), 1)]);

    let search = async |words: &str, limit| -> Vec<String> {
        let words = words.into();
        let hits: Vec<Hit> = ask(&s, &a, Op::Search { words, limit }).await;
        hits.into_iter().map(|hit| hit.title).collect()
    };
    let mut lamps = search("lamp", 0).await;
    lamps.sort();
    assert_eq!(lamps, ["A lamp", "Another lamp"]);
    assert_eq!(search("lamp", 1).await.len(), 1);
    assert_eq!(search("table", 0).await, ["A table"]);
    let found: nonlinear_wire::Finds = ask(
        &s,
        &a,
        Op::Find {
            words: "lamp".into(),
            limit: Some(1),
            how: nonlinear_wire::How::Best,
            expand: false,
        },
    )
    .await;
    assert_eq!((found.hits.len(), found.more), (1, 1));
    assert!(found.by_words_only.is_some());
    let map: nonlinear_wire::PageMap = ask(
        &s,
        &a,
        Op::Map {
            name: None,
            all: false,
        },
    )
    .await;
    assert!(map.lines.is_empty());
}

#[tokio::test]
async fn what_is_read() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let finding: nonlinear_wire::FindingState =
        ask(&s, &window, Op::Window(WindowOp::Finding)).await;
    assert!(!finding.supported);
    let _: () = ask(
        &s,
        &window,
        Op::Window(WindowOp::ChangeFinding(
            nonlinear_wire::FindingAction::ReadNew,
        )),
    )
    .await;
    let request = Uuid::new_v4();
    let new = json!(Op::NewPage(nonlinear_wire::NewPage {
        name: "Notes".into(),
        text: "First".into(),
        ..Default::default()
    }));
    let saved = s.repeat(&window, request, new.clone()).await;
    let event = saved.body["undo_event"].as_i64().unwrap();
    let page = saved.ok().as_i64().unwrap();
    let _: Vec<nonlinear_wire::PageLine> = ask(
        &s,
        &s.owner(),
        Op::Pages {
            project: None,
            words: "First".into(),
        },
    )
    .await;
    let read = |page| Op::Page {
        page,
        version: None,
        section: None,
    };
    let v: nonlinear_wire::PageView = ask(&s, &s.owner(), read(page)).await;
    s.clock.advance(1000);
    let _: nonlinear_wire::Wrote = ask(
        &s,
        &s.owner(),
        Op::WritePage(nonlinear_wire::WritePage {
            page,
            from: Some(v.sha),
            text: "Second".into(),
            ..Default::default()
        }),
    )
    .await;
    let versions: Vec<nonlinear_wire::PageVersion> =
        ask(&s, &s.owner(), Op::PageVersions { page }).await;
    assert_eq!(versions.len(), 2);
    // A retry after a later edit still points Undo at the original creation.
    let again = s.repeat(&window, request, new).await;
    assert_eq!(again.body["undo_event"], event);
    assert_eq!(again.ok(), page);
    let edited: nonlinear_wire::PageView = ask(&s, &window, read(page)).await;
    assert_eq!(edited.line.at, v.line.at + 1000);
    assert_eq!(edited.line.writer, versions[0].author);
    let compare = WindowOp::PageCompare { page, version: 1 };
    let compare: nonlinear_wire::PageCompare = ask(&s, &window, Op::Window(compare)).await;
    assert_eq!(compare.stretches.len(), 1);
    let named = WindowOp::PageNamedIn { page };
    let named: Vec<nonlinear_wire::PageNamedIn> = ask(&s, &window, Op::Window(named)).await;
    assert!(named.is_empty());
    let files = WindowOp::ProjectFiles { project: None };
    let _: Vec<nonlinear_wire::ProjectFile> = ask(&s, &window, Op::Window(files)).await;
    let map = WindowOp::PagesMap { project: None };
    let map: Vec<nonlinear_wire::PageOnMap> = ask(&s, &window, Op::Window(map)).await;
    assert_eq!(map[0].begins, "Second");
    let sha = send_file(&s, &s.owner(), "one").await.sha;
    let attach = Op::AttachToPage {
        page,
        name: "a.txt".into(),
        sha,
        file: None,
        from: None,
    };
    let attached: Attached = ask(&s, &s.owner(), attach).await;
    let file = WindowOp::PageFile { id: attached.id };
    let file: nonlinear_wire::PageFile = ask(&s, &window, Op::Window(file)).await;
    assert_eq!(file.page, page);
    let lines = WindowOp::IssuesLines {
        text: "mood: good".into(),
        team: None,
        view: None,
        filter: vec![],
    };
    let text: String = ask(&s, &window, Op::Window(lines)).await;
    let list: nonlinear_wire::IssuesBlock = ask(
        &s,
        &window,
        Op::IssuesBlock {
            text,
            offset: 0,
            extra: None,
        },
    )
    .await;
    assert_eq!(list.unknown, ["mood: good"]);
    let copy: i64 = owner(&s, OwnerOp::DuplicatePage { page }).await;
    // Only a change to the text or name counts as an edit in the page list.
    s.clock.advance(1000);
    let first: nonlinear_wire::PageView = ask(&s, &window, read(copy)).await;
    let _: () = owner(
        &s,
        OwnerOp::ChangePage {
            page: copy,
            change: nonlinear_wire::PageAction::Rename {
                from: first.line.name,
                name: "Second copy".into(),
            },
        },
    )
    .await;
    let history: Vec<nonlinear_wire::PageVersion> =
        ask(&s, &window, Op::PageVersions { page: copy }).await;
    assert!(matches!(
        history[0].how,
        nonlinear_wire::PageHow::Renamed { .. }
    ));
    s.clock.advance(1000);
    let put = OwnerOp::MovePage {
        page: copy,
        parent: Some(page),
        above: None,
    };
    let _: Vec<i64> = owner(&s, put).await;
    let _: () = owner(
        &s,
        OwnerOp::ChangePage {
            page: copy,
            change: nonlinear_wire::PageAction::Access {
                private: false,
                only_owner_writes: true,
                suggests: false,
                from: None,
            },
        },
    )
    .await;
    let _: () = ask(
        &s,
        &s.owner(),
        Op::CheckPage {
            page: copy,
            until: None,
            how: "Read".into(),
        },
    )
    .await;
    assert_eq!(history[0].at, first.line.at + 1000);
    let lines: Vec<nonlinear_wire::PageLine> = ask(
        &s,
        &window,
        Op::Pages {
            project: None,
            words: "Second copy".into(),
        },
    )
    .await;
    assert_eq!(lines[0].writer, history[0].author);
    assert_eq!(lines[0].at, history[0].at);
    let _: () = ask(
        &s,
        &s.owner(),
        Op::PageWrong {
            page,
            words: "Review".into(),
        },
    )
    .await;
    let _: () = ask(
        &s,
        &s.owner(),
        Op::CheckPage {
            page,
            until: None,
            how: "Read".into(),
        },
    )
    .await;
    let _: () = owner(
        &s,
        OwnerOp::ChangePage {
            page,
            change: nonlinear_wire::PageAction::Owner(None),
        },
    )
    .await;
    let issue = NewIssue {
        description: "What it is about. See [[Notes]].".into(),
        done_means: vec!["It shines".into()],
        ..plain("A lamp")
    };
    let id = create(&s, issue).await;
    let targets = WindowOp::IssuePageLinks { id: id.clone() };
    let targets: Vec<(Option<i64>, String, i64)> = ask(&s, &window, Op::Window(targets)).await;
    assert_eq!(targets, [(None, "Notes".into(), page)]);
    let other = create(&s, plain("A table")).await;
    let a = s.agent("agent-a").await;
    for (issue, body) in [(&id, "First"), (&id, "Second"), (&other, "See [[Notes]]")] {
        let comment = Op::Comment {
            outside: false,
            id: issue.clone(),
            body: body.into(),
        };
        let saved: i64 = ask(&s, &a, comment).await;
        if issue == &other {
            let op = WindowOp::TextPageLinks {
                source: nonlinear_wire::PageSource::Comment(saved),
            };
            let links: Vec<(String, i64)> = ask(&s, &window, Op::Window(op)).await;
            assert_eq!(links, [("Notes".into(), page)]);
        }
    }
    let seen: IssueView = ask(&s, &a, Op::View { id: other }).await;
    assert_eq!(seen.title, "A table");
    let comments: Vec<CommentView> = ask(&s, &a, Op::Comments { id: id.clone() }).await;
    let said: Vec<_> = comments.iter().map(|c| c.body.as_str()).collect();
    assert_eq!(said, ["First", "Second"]);

    let brief = async |part: Option<&str>| -> String {
        let (id, part) = (id.clone(), part.map(Into::into));
        ask(&s, &a, Op::Brief { id, part }).await
    };
    let whole = brief(None).await;
    assert!(whole.contains("What it is about"), "{whole}");
    assert!(whole.contains("It shines"), "{whole}");
    let part = brief(Some("done-means")).await;
    assert!(part.contains("It shines"), "{part}");
    assert!(!part.contains("What it is about"), "{part}");
}

#[tokio::test]
async fn taking_and_letting_go() {
    let s = Server::new();
    let [first, second, third] = ["One", "Two", "Three"].map(plain);
    let first = create(&s, first).await;
    let second = create(&s, second).await;
    let third = create(&s, third).await;
    change(
        &s,
        "INSERT INTO relations(from_id, to_id, kind) VALUES(1, 2, 'blocks')",
    );
    let a = s.agent("agent-a").await;
    let _: String = ask(&s, &a, sign_on()).await;
    let reply: ClaimReply = ask(&s, &a, claim(&first)).await;
    assert!(!reply.already_yours);
    let reply: ClaimReply = ask(&s, &a, claim(&first)).await;
    assert!(reply.already_yours);
    // The first one waits for an answer, and isn't let go with a word for it.
    let question = NewAsk {
        issue: first.clone(),
        question: "Which one?".into(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    };
    let _: i64 = ask(&s, &a, Op::Ask(question)).await;
    let blocked = |anyway| Op::Claim {
        id: second.clone(),
        anyway,
        with: vec![first.clone()],
    };
    assert_eq!(refused(&s, &a, blocked(false)).await, "blocked");
    let reply: ClaimReply = ask(&s, &a, blocked(true)).await;
    assert!(reply.let_go.is_empty());
    let reply: ClaimReply = ask(&s, &a, claim(&third)).await;
    assert_eq!(reply.let_go, std::slice::from_ref(&first));

    let unclaim = Op::Unclaim {
        id: second.clone(),
        reason: Some("Too dark in there".into()),
    };
    let () = ask(&s, &a, unclaim).await;
    assert!(view(&s, &second).await.claim.is_none());
    let said = newest(&s, "claim.end");
    assert!(said.contains("Too dark in there"), "{said}");

    // The owner gives it to somebody else, and takes it back.
    let b = s.agent("agent-b").await;
    let _: String = ask(&s, &b, sign_on()).await;
    for (move_to, before, expected) in [
        (Some(2), "agent-a", Some("agent-b")),
        (None, "agent-b", None),
    ] {
        let end = |had: Option<Had>| OwnerOp::EndClaim {
            id: third.clone(),
            move_to,
            had,
        };
        // Whoever doesn't say who had it ends no claim, and hears who has it.
        let unseen = serde_json::to_value(Op::Owner(end(None))).unwrap();
        let answer = s.call(&s.owner(), unseen).await;
        assert_eq!(answer.status, 409, "{}", answer.body);
        let has = answer.body["detail"]["now"]["had"].clone();
        let has: Had = serde_json::from_value(has).unwrap();
        assert_eq!(has.crew, before);
        let still = view(&s, &third).await.claim.map(|claim| claim.crew);
        assert_eq!(still.as_deref(), Some(before));
        let () = owner(&s, end(Some(has))).await;
        let has = view(&s, &third).await.claim.map(|claim| claim.crew);
        assert_eq!(has.as_deref(), expected);
    }
}

/// An answer said that the owner gave it an issue, and its word that it heard so never
/// came. It may know of it all the same, so it is told that it lost it. An agent that
/// asked for nothing in between never knew, and hears nothing.
#[tokio::test]
async fn an_agent_that_was_told_of_an_issue_is_told_that_it_lost_it() {
    let s = Server::new();
    let (first, second) = (
        create(&s, plain("One")).await,
        create(&s, plain("Two")).await,
    );
    let a = s.agent("agent-a").await;
    let _: String = ask(&s, &a, sign_on()).await;
    let gives = async |id: &String, move_to| {
        let id = id.clone();
        let had = shown(&s, &id).await;
        let () = owner(&s, OwnerOp::EndClaim { id, move_to, had }).await;
    };
    let hears = async || -> String {
        let told = s.call(&a, json!("whoami")).await.body["notice"]["line"].clone();
        told.as_str().unwrap_or_default().to_owned()
    };
    gives(&second, Some(1)).await;
    // Its wrapper says all the time that it is still there, and shows nobody the answers.
    for says in [
        Op::Run(Report::Running),
        Op::RunsOn,
        sign_on(),
        Op::Run(Report::Working),
    ] {
        let call = json!({
            "request_id": Uuid::new_v4(), "place": a.place(), "is_read": false, "op": says,
        });
        s.post(&a.key, serde_json::to_vec(&call).unwrap())
            .await
            .ok();
    }
    gives(&second, None).await;
    assert_eq!(hears().await, "");
    gives(&first, Some(1)).await;
    let given = hears().await;
    assert!(
        given.starts_with(&format!("The owner gave you {first}.")),
        "{given}"
    );
    gives(&first, None).await;
    let lost = hears().await;
    assert!(
        lost.starts_with(&format!("Your claim on {first} ended")),
        "{lost}"
    );
}

#[tokio::test]
async fn what_is_said_on_an_issue() {
    let s = Server::new();
    let id = create(&s, plain("One")).await;
    let a = s.agent("agent-a").await;
    let _: ClaimReply = ask(&s, &a, claim(&id)).await;
    let comment = Op::Comment {
        outside: false,
        id: id.clone(),
        body: "It is dark".into(),
    };
    let _: i64 = ask(&s, &a, comment).await;
    let resolve = Op::Resolve {
        id: id.clone(),
        text: "A new bulb".into(),
    };
    let () = ask(&s, &a, resolve).await;
    let handoff = Op::Handoff {
        id: id.clone(),
        handoff: NewHandoff {
            tried: "The switch".into(),
            works: "The socket".into(),
            next: "The wire".into(),
            branch: Some("lamp".into()),
        },
    };
    let () = ask(&s, &a, handoff).await;
    let stuck = |why: Option<&str>| Op::Stuck {
        id: id.clone(),
        why: why.map(Into::into),
    };
    let _: Vec<i64> = ask(&s, &a, stuck(Some("No ladder"))).await;
    let issue = view(&s, &id).await;
    assert_eq!(issue.stuck.as_deref(), Some("No ladder"));
    let said: Vec<_> = issue
        .comments
        .iter()
        .map(|c| (c.kind.as_str(), c.body.as_str()))
        .collect();
    assert_eq!(
        said,
        [("comment", "It is dark"), ("resolution", "A new bulb")]
    );
    let left = &issue.handoffs[0];
    assert_eq!(left.tried, "The switch");
    assert_eq!(left.works, "The socket");
    assert_eq!(left.next, "The wire");
    assert_eq!(left.branch.as_deref(), Some("lamp"));
    let _: Vec<i64> = ask(&s, &a, stuck(None)).await;
    assert_eq!(view(&s, &id).await.stuck, None);
}

/// Sends a file and gives back what the server says about it.
async fn send_file(s: &Server, who: &Agent, bytes: &'static str) -> Saved {
    let put = request(Method::PUT, "/v1/blobs", Some(&who.key));
    let sent = s.send(put.body(Body::from(bytes)).unwrap()).await;
    serde_json::from_value(sent.ok()).unwrap()
}

#[tokio::test]
async fn a_file_from_sending_it_to_showing_it() {
    let s = Server::new();
    let issue = NewIssue {
        done_means: vec!["It shines".into(), "It dims".into()],
        ..plain("A lamp")
    };
    let id = create(&s, issue).await;
    let a = s.agent("agent-a").await;
    let _: ClaimReply = ask(&s, &a, claim(&id)).await;
    for (version, bytes) in [(1, "a dark picture"), (2, "a bright picture")] {
        let saved = send_file(&s, &a, bytes).await;
        let sha: String = Sha256::digest(bytes)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        assert_eq!((&saved.sha, saved.size), (&sha, bytes.len() as u64));
        let attach = Op::Attach {
            issue: id.clone(),
            name: "lamp.png".into(),
            sha: sha.clone(),
            file: None,
            from: None,
        };
        let attached: Attached = ask(&s, &a, attach).await;
        assert_eq!((attached.id, attached.version), (1, version));
        assert_eq!(attached.name, "lamp.png");
        let file = view(&s, &id).await.attachments.remove(0);
        assert_eq!((file.id, file.name.as_str()), (1, "lamp.png"));
        let newest = file.versions.iter().find(|v| v.version == version).unwrap();
        assert_eq!((&newest.sha, newest.size), (&sha, bytes.len() as u64));
        let get = request(Method::GET, &format!("/v1/blobs/{sha}"), Some(&a.key));
        let got = s.raw(get.body(Body::empty()).unwrap()).await;
        let got = axum::body::to_bytes(got.into_body(), 1000).await.unwrap();
        assert_eq!(got, bytes);
    }

    // Whoever only knows its number finds each version.
    for (version, found, bytes) in [
        (None, 2, "a bright picture"),
        (Some(1), 1, "a dark picture"),
    ] {
        let file: AttachedFile = ask(&s, &s.reader(), Op::File { id: 1, version }).await;
        assert_eq!((&file.issue, file.name.as_str()), (&id, "lamp.png"));
        assert_eq!((file.version, file.newest), (found, 2));
        assert_eq!(file.sha, send_file(&s, &a, bytes).await.sha);
        assert_eq!(file.size, bytes.len() as u64);
    }

    // On the second line, with the older version of the file.
    let prove = Op::Prove {
        id: id.clone(),
        line: Some(2),
        text: "It dims at night".into(),
        attachment: Some(ProofFile {
            id: 1,
            version: Some(1),
        }),
    };
    let () = ask(&s, &a, prove).await;
    let prove = Op::Prove {
        id: id.clone(),
        line: None,
        text: "And it is quiet".into(),
        attachment: None,
    };
    let () = ask(&s, &a, prove).await;
    let issue = view(&s, &id).await;
    assert_eq!(issue.done_means[0].proof, None);
    let proven = &issue.done_means[1];
    assert_eq!(proven.proof.as_deref(), Some("It dims at night"));
    let shown = proven.attachment.as_ref().unwrap();
    assert_eq!((shown.id, shown.version, shown.newest), (1, 1, 2));
    let last = issue.comments.last().unwrap();
    assert_eq!(
        (last.kind.as_str(), last.body.as_str()),
        ("proof", "And it is quiet")
    );
}

#[tokio::test]
async fn a_new_version_for_the_file_whose_number_is_given() {
    let s = Server::new();
    let id = s.issue("one").await;
    let a = s.agent("agent-a").await;
    let attach = async |bytes, name: &str, file| -> Attached {
        let sha = send_file(&s, &a, bytes).await.sha;
        let op = Op::Attach {
            issue: id.clone(),
            name: name.into(),
            sha,
            file,
            from: None,
        };
        ask(&s, &a, op).await
    };
    attach("one", "a.txt", None).await;
    attach("two", "b.txt", None).await;
    let made = attach("three", "a.txt", Some(2)).await;
    assert_eq!((made.id, made.version, &*made.name), (2, 2, "b.txt"));
}

/// The key that only looks is enough to ask, and only the run says whose it is.
#[tokio::test]
async fn whose_run_it_is() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("run-1");
    let _: String = ask(&s, &a, sign_on()).await;
    let reader = s.reader().at(&s.folder("elsewhere"));
    let whose = async |who: &Agent| -> Option<String> { ask(&s, who, Op::WhoseRun).await };
    assert_eq!(
        whose(&reader.run("run-1")).await.as_deref(),
        Some("agent-a")
    );
    // Not in the agent's own folder either.
    assert_eq!(whose(&reader.at(&a.folder).run("run-2")).await, None);
    assert_eq!(whose(&reader.at(&a.folder)).await, None);
    assert_eq!(s.one::<i64>("SELECT count(*) FROM sessions"), 1);
    let b = s.agent("agent-b").await.run("run-1");
    let _: String = ask(&s, &b, sign_on()).await;
    let names: Vec<String> = ask(&s, &reader.run("run-1"), Op::WhoseRun).await;
    assert_eq!(names, ["agent-a", "agent-b"]);
    let () = ask(&s, &b, Op::SignOff).await;
    // In a run that `non run` named, the program's own name is asked about too. Another
    // program in that run is nobody.
    let b = b.run("wrapper-1");
    let inside = async |who: &Agent, own: &str, op: Op| -> Value {
        let mut place = who.place();
        place["program_run"] = json!(own);
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
        let answer = s.post(&who.key, serde_json::to_vec(&call).unwrap()).await;
        answer.ok()
    };
    let start = Op::Run(Report::Started(Start::New));
    inside(&b, "program-1", start).await;
    let wrapper = reader.run("wrapper-1");
    let whose = inside(&wrapper, "program-1", Op::WhoseRun).await;
    assert_eq!(whose, json!("agent-b"));
    let whose = inside(&wrapper, "program-2", Op::WhoseRun).await;
    assert_eq!(whose, Value::Null);
}

/// Whoever asks has no name yet, so the key that only looks has to be enough. It is enough to
/// ask, and never to say yes.
#[tokio::test]
async fn whether_a_name_in_a_folder_counts() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let (a, b) = (s.agent("agent-a").await, s.agent("agent-b").await);
    let folder = s.folder("somebody-elses");
    let reader = s.reader().at(&folder).run("run-1");
    let name_in = |name: &str| Op::NameInFolder {
        name: name.into(),
        folder: folder.clone(),
        repo: Some(folder.join(".git")),
        repo_unknown: false,
    };
    let counts = async |who: &Agent| -> NameCounts { ask(&s, who, name_in("agent-a")).await };
    let folders =
        async || -> NameFolders { ask(&s, &window, Op::Window(WindowOp::NameFolders)).await };
    let turned = |on| Op::Window(WindowOp::AskAboutFolders { on });
    // On from the start, and the owner can turn it off.
    assert!(folders().await.ask);
    let () = ask(&s, &window, turned(false)).await;
    assert_eq!(counts(&reader).await, NameCounts::Yes);
    let () = ask(&s, &window, turned(true)).await;
    assert_eq!(counts(&reader).await, NameCounts::Asked);
    // Also with somebody else's key, and that is no work of theirs: nobody comes on shift.
    assert_eq!(counts(&b.at(&folder)).await, NameCounts::Asked);
    assert_eq!(s.sessions(), 0);
    // Nor is it refused as another run of somebody who is at work there.
    let _: String = ask(&s, &b.run("run-8"), sign_on()).await;
    assert_eq!(counts(&b.run("run-9")).await, NameCounts::Asked);

    // The page gets the question like any other, with what it is about.
    let open: Vec<AskView> = ask(&s, &window, Op::AskList).await;
    let [asked] = open.as_slice() else {
        panic!("{open:?}");
    };
    let answers = asked.choices.iter().map(|choice| choice.lines().next());
    assert!(answers.eq([Some("Yes, that is them"), Some("No")]));
    let now = folders().await;
    assert!(now.ask);
    assert_eq!(asked.folder.as_ref(), now.folders.first());
    let its = &now.folders[0];
    assert_eq!(
        (&*its.name, &*its.folder, its.repo.as_deref(), its.counts),
        (
            "agent-a",
            folder.to_str().unwrap(),
            folder.join(".git").to_str(),
            None
        )
    );

    // Nobody but the owner can answer, with whatever call. The agent that is named least of all.
    let yes = "Yes, that is them".to_owned();
    let say = |counts, seen| {
        let id = its.id;
        Op::Window(WindowOp::AnswerNameFolder { id, counts, seen })
    };
    let answer = |answer: &str| {
        Op::Owner(OwnerOp::Answer {
            ask: asked.id,
            answer: answer.into(),
        })
    };
    let passed_on = Op::AskAnswered {
        issue: asked.id.to_string(),
        answer: Some(yes.clone()),
    };
    let off = turned(false);
    for who in [&reader, &a.at(&folder), &b] {
        for op in [say(true, None), answer(&yes), off.clone()] {
            assert_eq!(refused(&s, who, op).await, "403");
        }
        refused(&s, who, passed_on.clone()).await;
    }
    // Nor is the owner's key in a script the window. It answers questions, and no more.
    assert_eq!(refused(&s, &s.owner(), say(true, None)).await, "403");
    assert_eq!(refused(&s, &window, answer("You closed it.")).await, "400");
    assert_eq!(counts(&reader).await, NameCounts::Asked);

    let () = ask(&s, &window, answer(&yes)).await;
    assert_eq!(counts(&reader).await, NameCounts::Yes);
    // A no that hasn't seen the yes comes too late, whichever call it is, and hears which answer
    // is there. With the number of that one it counts.
    let there = folders().await.folders.remove(0);
    let late = json!({ "folder": there.id, "counts": true, "answered_at": there.answered_at });
    for op in [say(false, None), answer("No")] {
        let reply = s.call(&window, serde_json::to_value(op).unwrap()).await;
        assert_eq!(reply.status, 409);
        assert_eq!(
            reply.body["message"],
            "Meanwhile you also answered \"Yes\". It stays \"Yes\" until you answer again."
        );
        assert_eq!(reply.body["detail"], late);
    }
    assert_eq!(counts(&reader).await, NameCounts::Yes);
    let () = ask(&s, &window, say(false, there.answered_at)).await;
    assert_eq!(counts(&reader).await, NameCounts::No);
    let other: NameCounts = ask(&s, &reader, name_in("agent-b")).await;
    assert_eq!(other, NameCounts::Asked);
    let () = ask(&s, &window, off).await;
    let now = folders().await;
    assert!(!now.ask);
    let said: Vec<_> = now
        .folders
        .iter()
        .map(|one| (&*one.name, one.counts))
        .collect();
    assert_eq!(said, [("agent-b", None), ("agent-a", Some(false))]);
    let open: Vec<AskView> = ask(&s, &window, Op::AskList).await;
    assert_eq!(open, []);
}

#[tokio::test]
async fn when_the_repository_is_unknown_only_a_no_carries_over() {
    for (on, usual) in [(false, "yes"), (true, "asked")] {
        for elsewhere in [None, Some(true), Some(false)] {
            let (s, window, _) = with_a_window(CopyKind::Test);
            s.agent("agent-a").await;
            let turn = |on| Op::Window(WindowOp::AskAboutFolders { on });
            let () = ask(&s, &window, turn(true)).await;
            let there = s.folder("there");
            let reader = s.reader();
            if let Some(counts) = elsewhere {
                let op = json!({"name_in_folder": {
                    "name": "agent-a", "folder": there, "repo": there.join(".git")
                }});
                assert_eq!(s.call(&reader, op).await.ok(), "asked");
                let id = s.store.name_folders().unwrap().folders[0].id;
                let say = WindowOp::AnswerNameFolder {
                    id,
                    counts,
                    seen: None,
                };
                let () = ask(&s, &window, Op::Window(say)).await;
            }
            let () = ask(&s, &window, turn(on)).await;
            let here = s.folder("here");
            let op = json!({"name_in_folder": {
                "name": "AGENT-A", "folder": here, "repo_unknown": true
            }});
            let answer = s.call(&reader.at(&here), op).await.ok();
            let expected = if elsewhere == Some(false) {
                "no"
            } else {
                usual
            };
            assert_eq!(answer, expected, "asking: {on}, elsewhere: {elsewhere:?}");
            let folders = s.store.name_folders().unwrap().folders;
            let new = folders.iter().find(|f| Path::new(&f.folder) == here);
            assert_eq!(new.is_some(), expected == "asked");
            assert!(new.is_none_or(|f| f.repo.is_none()));
            // An older program can leave the field out. A known other repository
            // and a folder outside any repository both stand on their own.
            let other = s.folder("other");
            for (folder, repo) in [
                (s.folder("plain"), None),
                (other.clone(), Some(other.join(".git"))),
            ] {
                let op = json!({"name_in_folder": {
                    "name": "agent-a", "folder": folder, "repo": repo
                }});
                let answer = s.call(&reader.at(&folder), op).await.ok();
                assert_eq!(answer, usual);
            }
        }
    }
}

/// The key that only looks is enough to ask: whoever was retired has no other.
#[tokio::test]
async fn who_was_retired() {
    let s = Server::new();
    let (_, _) = (s.agent("agent-a").await, s.agent("agent-b").await);
    let reader = s.reader();
    let asks = async |name: &str| -> Option<String> {
        let name = name.into();
        ask(&s, &reader, Op::Retired { name, crew: None }).await
    };
    assert_eq!(asks("agent-a").await, None);
    let it = TrashId {
        kind: TrashKind::Crew,
        id: "1".into(),
    };
    let _: Vec<i64> = owner(&s, OwnerOp::Trash(vec![it.clone().into()])).await;
    // As it is kept, however it is written. Nobody else is, and nobody that never was.
    assert_eq!(asks("AGENT-A").await.as_deref(), Some("agent-a"));
    assert_eq!(asks("agent-b").await, None);
    assert_eq!(asks("agent-x").await, None);
    for (crew, name, expected) in [(1, "agent-b", Some("agent-a")), (2, "agent-a", None)] {
        let op = Op::Retired {
            name: name.into(),
            crew: Some(crew),
        };
        let found: Option<String> = ask(&s, &reader, op).await;
        assert_eq!(found.as_deref(), expected);
    }
    let _: nonlinear_wire::CameBack = owner(&s, OwnerOp::PutBack(vec![it])).await;
    assert_eq!(asks("agent-a").await, None);
}

#[tokio::test]
async fn what_is_said_about_a_run() {
    let s = Server::new();
    let mut a = s.agent("agent-a").await;
    a.run = Some("wrapper-1".into());
    a.worktree = Some(s.folder("tree"));
    let says = async |own: &str, report: Report| -> Reported {
        let mut place = a.place();
        place["program_run"] = json!(own);
        let op = Op::Run(report);
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
        let answer = s.post(&a.key, serde_json::to_vec(&call).unwrap()).await;
        serde_json::from_value(answer.ok()).unwrap()
    };
    let is = |sql: &str| s.one::<bool>(&format!("SELECT {sql} FROM sessions"));
    let knows = |issues| Reported {
        known: true,
        issues,
    };
    let start = Report::Started;
    assert_eq!(says("run-1", start(Start::New)).await, knows(Vec::new()));
    assert!(is(
        "program = 'test' AND external_id = 'wrapper-1' AND program_run = 'run-1'
         AND hooked AND NOT wrapped"
    ));
    let place: Vec<Option<String>> = ["folder", "worktree"]
        .map(|one| s.one(&format!("SELECT {one} FROM sessions")))
        .into();
    let expected = [Some(&a.folder), a.worktree.as_ref()];
    assert_eq!(place, expected.map(|one| Some(one?.to_str()?.to_owned())));

    // One to check, and one from somebody else, to work on.
    let checked = create(&s, plain("To check")).await;
    let b = s.agent("agent-b").await;
    let _: ClaimReply = ask(&s, &b, claim(&checked)).await;
    let done = Op::Done {
        had: None,
        id: checked.clone(),
        text: "Done".into(),
    };
    let _: Outcome = ask(&s, &b, done).await;
    let mut strange = plain("From outside");
    strange.outside = true;
    let strange = create(&s, strange).await;
    for id in [&checked, &strange] {
        let _: ClaimReply = ask(&s, &a, claim(id)).await;
    }
    let since = |id: &str| {
        let page = s.store.rows(Rows::These(vec![id.into()])).unwrap();
        page.rows[0].claim.as_ref().unwrap().since
    };
    let held = |id: &str, title: &str, outside, check| HeldIssue {
        id: id.into(),
        title: title.into(),
        outside,
        crew: "agent-a".into(),
        check,
        since: since(id),
    };
    let to_check = held(&checked, "To check", false, true);
    let to_do = held(&strange, "From outside", true, false);
    assert_eq!(
        says("run-1", start(Start::New)).await,
        knows(vec![to_check.clone(), to_do.clone()])
    );
    assert_eq!(
        says("run-1", start(Start::Compacted)).await,
        knows(vec![to_check.clone(), to_do.clone()])
    );
    assert_eq!(
        says("run-1", Report::Stopping).await,
        knows(vec![to_do.clone()])
    );

    let mine = "SELECT last_moved FROM sessions WHERE external_id = 'wrapper-1'";
    for (report, moves) in [(Report::Running, false), (Report::Working, true)] {
        let before: i64 = s.one(mine);
        s.clock.advance(1000);
        assert_eq!(says("run-1", report).await, knows(Vec::new()));
        assert_eq!(s.one::<i64>(mine) > before, moves, "{report:?}");
        // The first of them comes from whoever will say that all of it has ended.
        assert!(s.one::<bool>("SELECT wrapped FROM sessions WHERE external_id = 'wrapper-1'"));
    }

    // Another program is nobody here, until the first one says that it was cleared.
    assert_eq!(
        says("run-2", start(Start::Cleared)).await,
        Reported::default()
    );
    assert_eq!(says("run-1", Report::Cleared).await, knows(Vec::new()));
    assert_eq!(
        says("run-2", start(Start::Cleared)).await,
        knows(vec![to_check, to_do])
    );
    assert_eq!(says("run-1", Report::Ended).await, Reported::default());
    assert_eq!(says("run-2", Report::Ended).await, knows(Vec::new()));
    let last = "SELECT program_run FROM sessions WHERE external_id = 'wrapper-1'
                AND program_heard IS NULL";
    assert_eq!(s.one::<String>(last), "run-2");
}

#[tokio::test]
async fn the_end_of_the_work() {
    let s = Server::new();
    let id = create(&s, plain("One")).await;
    let (a, b) = (s.agent("agent-a").await, s.agent("agent-b").await);
    let _: String = ask(&s, &b, sign_on()).await;
    let done = |text: &str| Op::Done {
        had: None,
        id: id.clone(),
        text: text.into(),
    };
    let check = |pass, text: &str| Op::Check {
        had: None,
        id: id.clone(),
        pass,
        text: text.into(),
    };
    for (says, pass, found) in [
        ("It shines", false, "Only by day"),
        ("It shines at night", true, "It does"),
    ] {
        let _: ClaimReply = ask(&s, &a, claim(&id)).await;
        let outcome: Outcome = ask(&s, &a, done(says)).await;
        let level = "agent".into();
        assert_eq!(outcome, Outcome::NeedsCheck { level });
        let reply: ClaimReply = ask(&s, &b, claim(&id)).await;
        assert_eq!(reply.kind, "check");
        let outcome: Outcome = ask(&s, &b, check(pass, found)).await;
        let expected = if pass {
            Outcome::Done
        } else {
            Outcome::SentBack
        };
        assert_eq!(outcome, expected);
        let issue = view(&s, &id).await;
        assert_eq!(issue.status_kind == "done", pass);
        let said: Vec<_> = issue.comments.iter().map(|c| c.body.as_str()).collect();
        assert!(said.contains(&says), "{said:?}");
        assert!(said.contains(&found), "{said:?}");
    }

    let id = create(&s, plain("Two")).await;
    let mark = |had: Option<Had>| OwnerOp::MarkDone {
        id: id.clone(),
        text: "Seen it myself".into(),
        had,
    };
    // Somebody has taken it since the owner looked. That claim doesn't end without a word.
    let taker = s.agent("agent-t").await;
    let _: ClaimReply = ask(&s, &taker, claim(&id)).await;
    let op = serde_json::to_value(Op::Owner(mark(None))).unwrap();
    let answer = s.call(&s.owner(), op).await;
    assert_eq!(answer.status, 409, "{}", answer.body);
    let has: Had = serde_json::from_value(answer.body["detail"]["now"]["had"].clone()).unwrap();
    assert_eq!(has.crew, "agent-t");
    assert_eq!(view(&s, &id).await.claim.unwrap().since, has.since);
    let outcome: Outcome = owner(&s, mark(Some(has))).await;
    assert_eq!(outcome, Outcome::Done);
    let issue = view(&s, &id).await;
    assert_eq!((issue.status_kind.as_str(), issue.claim), ("done", None));
    let said: Vec<_> = issue.comments.iter().map(|c| c.body.as_str()).collect();
    assert_eq!(said, ["Seen it myself"]);
}

#[tokio::test]
async fn a_question_and_its_answers() {
    let s = Server::new();
    let id = create(&s, plain("One")).await;
    let a = s.agent("agent-a").await;
    let question = NewAsk {
        issue: id.clone(),
        question: "Which bulb?".into(),
        choices: vec!["Warm".into(), "Cold".into()],
        pick: Some("Warm".into()),
        reason: Some("It is a bedroom".into()),
        meanwhile: Some("The switch".into()),
    };
    let number: i64 = ask(&s, &a, Op::Ask(question)).await;
    let open: Vec<AskView> = ask(&s, &a, Op::AskList).await;
    let [asked] = open.as_slice() else {
        panic!("{open:?}");
    };
    assert_eq!(asked.id, number);
    assert_eq!(asked.issue.as_ref(), Some(&id));
    assert_eq!(asked.crew.as_deref(), Some("agent-a"));
    assert_eq!(asked.question, "Which bulb?");
    assert_eq!(asked.choices, ["Warm", "Cold"]);
    assert_eq!(asked.pick.as_deref(), Some("Warm"));
    assert_eq!(asked.reason.as_deref(), Some("It is a bedroom"));
    assert_eq!(asked.meanwhile.as_deref(), Some("The switch"));

    // An answer from the chat, which the owner then rejects.
    let passed_on = Op::AskAnswered {
        issue: id.clone(),
        answer: Some("Warm, she said".into()),
    };
    let answered: AskView = ask(&s, &a, passed_on).await;
    assert_eq!(answered.answer.as_deref(), Some("Warm, she said"));
    assert_eq!(answered.reported_by.as_deref(), Some("agent-a"));
    let () = owner(&s, OwnerOp::RejectReport { ask: number }).await;
    let asked = view(&s, &id).await.asks.remove(0);
    assert_eq!(asked.answer, None);
    assert!(asked.reopened_at.is_some());

    let () = ask(&s, &a, Op::AskNotNeeded { ask: number }).await;
    let asked = view(&s, &id).await.asks.remove(0);
    assert_eq!(asked.withdrawn_by.as_deref(), Some("agent-a"));

    let answer = OwnerOp::Answer {
        ask: number,
        answer: "Cold".into(),
    };
    let () = owner(&s, answer).await;
    let asked = view(&s, &id).await.asks.remove(0);
    assert_eq!(asked.answer.as_deref(), Some("Cold"));
    let told = s.call(&a, json!("whoami")).await.body["notice"].clone();
    let notice: Notice = serde_json::from_value(told).unwrap();
    assert_eq!(notice.asks[0].ask, number);
    // One about something else leaves it due.
    let nothing = Notice {
        stop: None,
        screens: Vec::new(),
        picks: Vec::new(),
        overlaps: Vec::new(),
        reviews: Vec::new(),
        votes: Vec::new(),
        code: vec![],
        pulls: Vec::new(),
        notes: Vec::new(),
        rules: Vec::new(),
        triage: Vec::new(),
        line: String::new(),
        asks: Vec::new(),
        moves: Vec::new(),
        news: Vec::new(),
        rooms: Vec::new(),
        from_owner: false,
    };
    for (notice, still_due) in [(nothing, true), (notice, false)] {
        let () = ask(&s, &a, Op::Told { notice }).await;
        let due = s.call(&a, json!("whoami")).await.notice().is_some();
        assert_eq!(due, still_due);
    }
}

#[tokio::test]
async fn what_agents_have_to_follow() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let a = s.agent("agent-a").await;
    let mut rule = nonlinear_wire::HouseRule {
        id: 0,
        words: "Say what you didn’t test".into(),
        is_for: vec![nonlinear_wire::RuleFor::Crew(1)],
        on: true,
    };
    let save = |from: Option<&nonlinear_wire::HouseRule>, to: &nonlinear_wire::HouseRule| {
        Op::Owner(OwnerOp::SaveHouseRule {
            from: from.cloned(),
            to: to.clone(),
            not_a_key: false,
        })
    };
    let mine = serde_json::to_value(save(None, &rule)).unwrap();
    s.call(&a, mine).await.refused(403);
    let saved: nonlinear_wire::SavedHouseRule = ask(&s, &window, save(None, &rule)).await;
    rule.id = saved.id;

    let told: nonlinear_wire::RulesTold = ask(&s, &a, Op::Rules).await;
    assert!(told.text.ends_with("> Say what you didn’t test"));
    let of = Op::Window(WindowOp::RulesOf {
        crew: 1,
        project: None,
    });
    assert_eq!(told, ask(&s, &window, of).await);
    // It comes with the answer to the sign-on, until the agent says that it was heard.
    let on = json!({ "sign_on": { "take_over": false } });
    let notice = s.call(&a, on).await.body["notice"].clone();
    let notice: Notice = serde_json::from_value(notice).unwrap();
    assert_eq!(notice.line, told.text);
    // Whoever reads all of it doesn't hear it again beside that.
    let read = s.call(&a, json!("rules")).await.body["notice"].clone();
    assert_eq!(
        (&read["line"], &read["rules"]),
        (&json!(""), &json!([[1, 1]]))
    );
    let () = ask(&s, &a, Op::Told { notice }).await;
    assert!(s.call(&a, json!("whoami")).await.notice().is_none());

    let mut off = rule.clone();
    off.on = false;
    let _: nonlinear_wire::SavedHouseRule = ask(&s, &window, save(Some(&rule), &off)).await;
    let all: nonlinear_wire::HouseRules = ask(&s, &window, Op::Window(WindowOp::HouseRules)).await;
    assert_eq!(all.rules, [off]);
    let versions = Op::Window(WindowOp::HouseRuleVersions { id: rule.id });
    let versions: Vec<nonlinear_wire::HouseRuleVersion> = ask(&s, &window, versions).await;
    assert_eq!(versions.len(), 2);
}

#[tokio::test]
async fn what_is_learned() {
    let s = Server::new();
    change(
        &s,
        "INSERT INTO projects(id, team_id, name) VALUES(7, 1, 'p')",
    );
    let learn = |kind: &str| Op::Learn {
        kind: kind.into(),
        text: "Lamps get hot".into(),
        source: Some("The manual".into()),
        project: Some(7),
    };
    let number: i64 = ask(&s, &s.owner(), learn("rule")).await;
    assert_eq!(s.one::<i64>("SELECT id FROM brain"), number);
    assert_eq!(s.one::<String>("SELECT kind FROM brain"), "rule");
    assert_eq!(s.one::<String>("SELECT text FROM brain"), "Lamps get hot");
    assert_eq!(s.one::<String>("SELECT source FROM brain"), "The manual");
    assert_eq!(s.one::<i64>("SELECT project_id FROM brain"), 7);
    // Which kind it is matters: an agent may not make a rule.
    let a = s.agent("agent-a").await;
    assert_eq!(refused(&s, &a, learn("rule")).await, "403");
}

fn one_change(what: What, field: Field, from: Value, to: Value) -> Op {
    let changes = vec![Change { field, from, to }];
    Op::Edit(vec![Edit { what, changes }])
}

#[tokio::test]
async fn what_is_changed() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    let id = s.issue("The old title").await;
    let what = || What::Issue(id.clone());
    let title = |from: &str, to: &str| one_change(what(), Field::Title, json!(from), json!(to));
    let events: Vec<i64> = ask(&s, &s.owner(), title("The old title", "A new one")).await;
    assert_eq!(events, [s.one::<i64>("SELECT max(id) FROM events")]);
    assert_eq!(view(&s, &id).await.title, "A new one");

    // Somebody else was quicker. Nobody has to stand down, and what is there comes along.
    let late = serde_json::to_value(title("The old title", "Mine")).unwrap();
    let answer = s.call(&s.owner(), late).await;
    assert_eq!((answer.status, answer.stand_down()), (409, None));
    assert_eq!(
        answer.body["detail"],
        json!({ "what": id, "field": "title", "now": "A new one", "changed": { "issue": id } })
    );
    let why = answer.refused(409);
    let words = format!("{id} now has a different title. Nothing was saved.");
    assert!(why.starts_with(&words), "{why}");

    // An agent only on an issue that it has.
    assert_eq!(refused(&s, &a, title("A new one", "Its own")).await, "403");
    let _: ClaimReply = ask(&s, &a, claim(&id)).await;
    let _: Vec<i64> = ask(&s, &a, title("A new one", "Its own")).await;
    assert_eq!(view(&s, &id).await.title, "Its own");
    let status = one_change(what(), Field::Status, json!(4), json!(7));
    assert_eq!(refused(&s, &a, status).await, "403");
}

#[tokio::test]
async fn an_issue_and_what_it_waits_for() {
    let s = Server::new();
    let a = s.agent("agent-a").await;
    let (one, two) = (s.issue("One").await, s.issue("Two").await);
    let mine: String = ask(&s, &a, file(plain("Mine"), false, &[&one])).await;
    assert_eq!(view(&s, &mine).await.blocked_by, [one.as_str()]);
    let edit = |id: &str, on: &str, off: &str| Op::EditIssue {
        outside: false,
        id: id.into(),
        changes: vec![Change {
            field: Field::Priority,
            from: json!(0),
            to: json!(2),
        }],
        blocked_by: vec![on.into()],
        related: Vec::new(),
        not_related: Vec::new(),
        duplicate: Vec::new(),
        not_duplicate: Vec::new(),
        not_blocked_by: vec![off.into()],
    };
    assert_eq!(refused(&s, &a, edit(&one, &two, &mine)).await, "403");
    let events: Vec<i64> = ask(&s, &a, edit(&mine, &two, &one)).await;
    assert_eq!(events.len(), 3);
    let there = view(&s, &mine).await;
    assert_eq!((there.priority, there.blocked_by), (2, vec![two.clone()]));
    let events: Vec<i64> = ask(&s, &a, edit(&mine, &two, &one)).await;
    assert_eq!(events, [0; 0]);
}

#[tokio::test]
async fn how_issues_are_tied() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let (one, two) = (s.issue("One").await, s.issue("Two").await);
    let tie = |from: &String, to: &String| (from.clone(), "blocks".to_owned(), to.clone());
    let (from, kind, to) = tie(&one, &two);
    let tied: Vec<i64> = ask(&s, &s.owner(), Op::Relate { from, kind, to }).await;
    assert_eq!(view(&s, &two).await.blocked_by, [one.as_str()]);
    let (from, kind, to) = tie(&one, &two);
    let freed: Vec<i64> = ask(&s, &s.owner(), Op::Unrelate { from, kind, to }).await;
    assert_eq!(view(&s, &two).await.blocked_by, [""; 0]);
    // The numbers are what `Undo` takes.
    take_back(&s, &freed).await;
    assert_eq!(view(&s, &two).await.blocked_by, [one.as_str()]);
    take_back(&s, &tied).await;
    assert_eq!(view(&s, &two).await.blocked_by, [""; 0]);

    let _: i64 = ask(
        &s,
        &window,
        Op::Comment {
            id: one.clone(),
            body: two.clone(),
            outside: false,
        },
    )
    .await;
    let setting = one_change(
        What::Team("TST".into()),
        Field::RelatedByName,
        json!(false),
        json!(true),
    );
    let _: Vec<i64> = ask(&s, &window, setting).await;
    let more = WindowOp::NamedIn { id: two.clone() };
    let lines: Vec<nonlinear_wire::NamedIn> = ask(&s, &window, Op::Window(more)).await;
    assert_eq!(lines, view(&s, &two).await.named_in);
    assert!(lines[0].related);
    let away = OwnerOp::NotRelated {
        from: one,
        to: two.clone(),
    };
    let events: Vec<i64> = owner(&s, away).await;
    assert!(!view(&s, &two).await.named_in[0].related);
    take_back(&s, &events).await;
    assert!(view(&s, &two).await.named_in[0].related);
}

/// Takes back a call by what it answered.
async fn take_back(s: &Server, events: &[i64]) {
    let undo = OwnerOp::Undo {
        event: events[0],
        anyway: None,
    };
    let undone: Undone = owner(s, undo).await;
    assert_eq!(undone.events.len(), events.len());
}

#[tokio::test]
async fn what_is_added_to_a_team() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let a = s.agent("agent-a").await;
    let project = NewProject {
        team: "TST".into(),
        name: "The project".into(),
        goal: "The goal".into(),
        color: Some("plum".into()),
        state: Some("started".into()),
        priority: 2,
        lead: Some("agent-a".into()),
        starts_on: Some("2026-12-01".into()),
        due_on: Some("2027-01-31".into()),
    };
    let number: i64 = owner(&s, OwnerOp::AddProject(project)).await;
    let there: Vec<ProjectLine> = ask(&s, &s.owner(), Op::Projects).await;
    let line = ProjectLine {
        outside: false,
        id: number,
        team: "TST".into(),
        name: "The project".into(),
        state: "started".into(),
        open: 0,
        health: None,
    };
    assert_eq!(there, [line]);
    let goal = nonlinear_wire::Initiative {
        id: 0,
        name: "Goal".into(),
        goal: String::new(),
        projects: vec![number],
        parent: None,
    };
    let _: Vec<i64> = owner(
        &s,
        OwnerOp::SaveInitiative {
            from: None,
            to: goal,
        },
    )
    .await;
    let roadmap: nonlinear_wire::Roadmap = ask(&s, &a, Op::Roadmap).await;
    assert_eq!(roadmap.initiatives[0].projects, [number]);
    let settings = one_change(
        What::Team("TST".into()),
        Field::Cycles,
        Value::Null,
        json!({"weeks":1,"weekday":1,"ahead":2,"carry":true}),
    );
    let _: Vec<i64> = ask(&s, &s.owner(), settings).await;
    let cycles: Vec<nonlinear_wire::Cycle> = ask(
        &s,
        &a,
        Op::Cycles {
            team: "TST".into(),
            show: None,
        },
    )
    .await;
    let next = &cycles[1];
    let dates = OwnerOp::CycleDates {
        cycle: next.id,
        from: (next.starts_on.clone(), next.ends_on.clone()),
        starts_on: next.starts_on.clone(),
        ends_on: next.starts_on.clone(),
        beside: Some(vec![(
            cycles[0].id,
            cycles[0].starts_on.clone(),
            cycles[0].ends_on.clone(),
        )]),
    };
    let events: Vec<i64> = owner(&s, dates).await;
    take_back(&s, &events).await;
    let text = |column: &str| -> String {
        s.one(&format!(
            "SELECT {column} FROM projects WHERE id = {number}"
        ))
    };
    let columns = ["name", "goal", "color", "state", "starts_on", "due_on"].map(text);
    let given = [
        "The project",
        "The goal",
        "plum",
        "started",
        "2026-12-01",
        "2027-01-31",
    ];
    assert_eq!(columns, given);
    let numbers = ["priority", "lead_crew_id", "team_id"];
    let numbers = numbers.map(|column| s.one::<i64>(&format!("SELECT {column} FROM projects")));
    assert_eq!(numbers, [2, 1, 1]);
    // Its overview goes over whole, the last update and the course too.
    let form = MilestoneForm {
        project: number,
        name: "The first half".into(),
        ..MilestoneForm::default()
    };
    let save = OwnerOp::SaveMilestone {
        from: None,
        to: form,
        before: None,
    };
    let saved: SavedMilestone = owner(&s, save).await;
    let draft = Op::DraftUpdate {
        project: "The project".into(),
        over: None,
        health: ProjectHealth::AtRisk,
        text: "It begins late.".into(),
    };
    let draft: i64 = ask(&s, &s.owner(), draft).await;
    let publish = OwnerOp::PublishUpdate {
        project: number,
        draft: Some(draft),
        health: ProjectHealth::OnTrack,
        text: "It begins.".into(),
    };
    let _: i64 = owner(&s, publish).await;
    let plan = Op::ProjectPlan {
        before: None,
        project: number.to_string(),
    };
    let plan: ProjectPlan = ask(&s, &s.owner(), plan).await;
    assert_eq!(plan.planned.milestones[0].id, saved.id);
    let out = &plan.updates.updates[0];
    assert_eq!(out.text, "It begins.");
    let before = |before| {
        Op::Window(WindowOp::ProjectUpdates {
            project: number,
            before,
        })
    };
    let older: nonlinear_wire::UpdatesPage = ask(&s, &window, before(out.id)).await;
    assert_eq!((older.updates.len(), older.more), (0, false));
    let older: nonlinear_wire::UpdatesPage = ask(&s, &window, before(out.id + 1)).await;
    assert_eq!(older.updates, plan.updates.updates);
    let correction = Op::EditUpdate {
        project: number.to_string(),
        revision: out.revision,
        health: ProjectHealth::AtRisk,
        text: "It began yesterday.".into(),
    };
    let correction: i64 = ask(&s, &s.owner(), correction).await;
    let versions = WindowOp::UpdateVersions {
        update: out.id,
        before: correction + 1,
    };
    let versions: Vec<nonlinear_wire::UpdateVersion> = ask(&s, &window, Op::Window(versions)).await;
    assert_eq!(versions[0].text, out.text);
    let course = Op::Window(WindowOp::ProjectCourse { project: number });
    let course: ProjectCourse = ask(&s, &window, course).await;
    assert_eq!((course.points.len(), course.emptied), (0, 0));
    let day = WindowOp::ProjectDay {
        project: number,
        day: "2026-12-31".into(),
        which: CourseWhich::All,
    };
    let there: Vec<String> = ask(&s, &window, Op::Window(day)).await;
    assert_eq!(there, [""; 0]);

    let status = OwnerOp::AddStatus {
        team: "TST".into(),
        name: "Second look".into(),
        kind: "review".into(),
    };
    let number: i64 = owner(&s, status).await;
    let name = s.one::<String>(&format!(
        "SELECT kind || ': ' || name FROM statuses WHERE id = {number} AND team_id = 1"
    ));
    assert_eq!(name, "review: Second look");

    let label = NewLabel {
        team: Some("TST".into()),
        group: Some("Size".into()),
        name: "Big".into(),
        color: Some("rust".into()),
    };
    let number: i64 = owner(&s, OwnerOp::AddLabelToTeam(label)).await;
    let label = s.one::<String>(&format!(
        "SELECT grp || ', ' || name || ', ' || color FROM labels WHERE id = {number} AND team_id = 1"
    ));
    assert_eq!(label, "Size, Big, rust");
}

#[tokio::test]
async fn two_labels_that_become_one() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let label = |group: Option<&str>, name: &str| {
        OwnerOp::AddLabelToTeam(NewLabel {
            team: Some("TST".into()),
            group: group.map(str::to_owned),
            name: name.into(),
            color: None,
        })
    };
    let old: i64 = owner(&s, label(None, "Old")).await;
    let big: i64 = owner(&s, label(Some("Size"), "Big")).await;
    let small: i64 = owner(&s, label(Some("Size"), "Small")).await;
    let id = s.issue("One").await;
    let wear = one_change(
        What::Issue(id.clone()),
        Field::Labels,
        json!(null),
        json!({ "add": [old, small], "remove": [] }),
    );
    let _: Vec<i64> = ask(&s, &s.owner(), wear).await;
    // The window asks first what it would do, and the answer goes back with the call.
    let before = WindowOp::BeforeJoin {
        from: old,
        into: big,
    };
    let seen: Joining = ask(&s, &window, Op::Window(before)).await;
    let counted = [
        seen.issues,
        seen.projects,
        seen.lose_issues,
        seen.lose_projects,
    ];
    assert_eq!(counted, [1, 0, 1, 0]);
    let join = |seen: Option<String>| OwnerOp::JoinLabels {
        from: old,
        into: big,
        seen,
    };
    // Without it, the answer has the numbers and nothing is joined.
    let unseen = serde_json::to_value(Op::Owner(join(None))).unwrap();
    let answer = s.call(&s.owner(), unseen).await;
    assert_eq!(answer.status, 409, "{}", answer.body);
    assert_eq!(
        answer.body["detail"]["now"],
        json!({ "issues": 1, "projects": 0, "mark": seen.mark })
    );
    // A yes to something else is no yes.
    let other = serde_json::to_value(Op::Owner(join(Some("0123456789abcdef".into()))));
    let answer = s.call(&s.owner(), other.unwrap()).await;
    assert_eq!(answer.status, 409, "{}", answer.body);
    assert_eq!(view(&s, &id).await.labels, ["Old", "Size › Small"]);
    let events: Vec<i64> = owner(&s, join(Some(seen.mark))).await;
    assert_eq!(events.len(), 3);
    assert_eq!(view(&s, &id).await.labels, ["Size › Big"]);
    let names: String = s.one(
        "SELECT group_concat(name) FROM (SELECT name FROM labels WHERE trashed_at IS NULL
         ORDER BY id)",
    );
    assert_eq!(names, "Big,Small");
    // Taking back any of its lines takes back all of it.
    let undo = OwnerOp::Undo {
        event: events[1],
        anyway: None,
    };
    let undone: Undone = owner(&s, undo).await;
    assert_eq!(
        undone.message,
        "The label \"Old\" is back. \"Old\" and \"Size › Big\" are two labels again."
    );
    assert_eq!(view(&s, &id).await.labels, ["Old", "Size › Small"]);
}

#[tokio::test]
async fn a_card_that_is_dragged() {
    let s = Server::new();
    let (one, two) = (s.issue("One").await, s.issue("Two").await);
    let column = || {
        s.one::<String>(
            "SELECT group_concat(title) FROM (SELECT title FROM issues ORDER BY board_order)",
        )
    };
    assert_eq!(column(), "Two,One");
    let place = |after: Option<&String>| OwnerOp::Place {
        id: two.clone(),
        from: 3,
        status: 3,
        after: after.cloned(),
        had: None,
    };
    let events: Vec<i64> = owner(&s, place(Some(&one))).await;
    assert_eq!((events.len(), column()), (1, "One,Two".into()));
    let _: Vec<i64> = owner(&s, place(None)).await;
    assert_eq!(column(), "Two,One");

    // A card that somebody took while it was in the air stays where it is, and the
    // answer says who has it. Said again with that, it goes and the claim ends.
    let a = s.agent("agent-a").await;
    let _: ClaimReply = ask(&s, &a, claim(&two)).await;
    let status =
        |kind: &str| -> i64 { s.one(&format!("SELECT id FROM statuses WHERE kind = '{kind}'")) };
    let to_done = |had: Option<Had>| OwnerOp::Place {
        id: two.clone(),
        from: status("progress"),
        status: status("done"),
        after: None,
        had,
    };
    let op = serde_json::to_value(Op::Owner(to_done(None))).unwrap();
    let answer = s.call(&s.owner(), op).await;
    assert_eq!(answer.status, 409, "{}", answer.body);
    assert_eq!(
        answer.body["message"],
        "agent-a now holds the claim on TST-2. This change would end that claim. Nothing was \
         saved. Check who \
         holds the claim before deciding."
    );
    let now = &answer.body["detail"]["now"];
    assert_eq!(now["status"], json!(status("progress")));
    let has: Had = serde_json::from_value(now["had"].clone()).unwrap();
    assert_eq!(has.crew, "agent-a");
    assert!(view(&s, &two).await.claim.is_some());
    let events: Vec<i64> = owner(&s, to_done(Some(has))).await;
    assert_eq!(events.len(), 1);
    let issue = view(&s, &two).await;
    assert_eq!((issue.status_kind.as_str(), issue.claim), ("done", None));
}

#[tokio::test]
async fn issues_for_another_team() {
    let s = Server::new();
    let ids = vec![s.issue("One").await, s.issue("Two").await];
    add_team(&s).await;
    // Somebody who works in the first team only has one of them. That claim ends by the
    // move, so the owner has to have seen it.
    let limit = Edit {
        what: What::Crew(1),
        changes: vec![Change {
            field: Field::Teams,
            from: json!([]),
            to: json!(["TST"]),
        }],
    };
    let a = s.agent("agent-a").await;
    let _: Vec<i64> = ask(&s, &s.owner(), Op::Edit(vec![limit])).await;
    let _: ClaimReply = ask(&s, &a, claim(&ids[1])).await;
    let to = |had: BTreeMap<String, Had>| OwnerOp::MoveToTeam {
        ids: ids.clone(),
        team: "OTH".into(),
        had,
    };
    let unseen = serde_json::to_value(Op::Owner(to(BTreeMap::new()))).unwrap();
    let answer = s.call(&s.owner(), unseen).await;
    assert_eq!(answer.status, 409, "{}", answer.body);
    assert_eq!(answer.body["detail"]["what"], json!(ids[1]));
    let has = answer.body["detail"]["now"]["had"].clone();
    let has: Had = serde_json::from_value(has).unwrap();
    assert_eq!(has.crew, "agent-a");
    assert_eq!(view(&s, &ids[1]).await.id, ids[1]);
    let moved: MovedToTeam = owner(&s, to(BTreeMap::from([(ids[1].clone(), has)]))).await;
    assert!(view(&s, &ids[1]).await.claim.is_none());
    let went = moved
        .issues
        .iter()
        .map(|one| (one.from.as_str(), one.to.as_str()));
    let went: Vec<_> = went.collect();
    assert_eq!(went, [(&*ids[0], "OTH-1"), (&*ids[1], "OTH-2")]);
    assert_eq!(
        (
            &moved.issues[0].left_project,
            moved.issues[0].left_labels.len()
        ),
        (&None, 0)
    );
    assert_eq!(view(&s, &ids[1]).await.id, "OTH-2");
    take_back(&s, &moved.events).await;
    assert_eq!(view(&s, &ids[1]).await.id, ids[1]);
}

#[tokio::test]
async fn a_team_like_another() {
    let s = Server::new();
    let op = OwnerOp::AddTeamLike {
        prefix: "TSU".into(),
        name: "Next".into(),
        like: "TST".into(),
    };
    let made: nonlinear_wire::MadeLike = owner(&s, op).await;
    assert_eq!(
        made.team,
        s.one::<i64>("SELECT id FROM teams WHERE prefix = 'TSU'")
    );
    assert!(made.took.iter().any(|one| one == "Statuses"));
    assert!(made.left.iter().any(|one| one == "Permissions"));
}

#[tokio::test]
async fn who_works_here() {
    let s = Server::new();
    let team = add_team(&s).await;
    let name: String = s.one(&format!("SELECT name FROM teams WHERE id = {team}"));
    assert_eq!(name, "The others");
    let new = NewCrew {
        name: "agent-a".into(),
        family: "one".into(),
        portrait: Some("a cat".into()),
        strengths: "Seeing in the dark".into(),
        account_label: Some("Claude".into()),
        teams: vec!["OTH".into()],
    };
    let number: i64 = owner(&s, OwnerOp::AddCrew(new)).await;
    let text = |column| s.one::<String>(&format!("SELECT {column} FROM crew"));
    assert_eq!(text("name"), "agent-a");
    assert_eq!(text("family"), "one");
    assert_eq!(text("portrait"), "a cat");
    assert_eq!(text("strengths"), "Seeing in the dark");
    assert_eq!(text("account_label"), "Claude");
    let agent = |key: String| Agent { key, ..s.owner() };
    let me: Me = ask(&s, &agent(s.key_of("agent-a")), Op::Whoami).await;
    assert_eq!(me.family.as_deref(), Some("one"));
    assert_eq!(me.teams, ["OTH"]);

    s.agent("agent-b").await;
    let rename = OwnerOp::RenameCrew {
        id: number,
        name: "agent-c".into(),
    };
    let renamed: Vec<i64> = owner(&s, rename.clone()).await;
    take_back(&s, &renamed).await;
    let _: Vec<i64> = owner(&s, rename).await;
    let names: String = s.one("SELECT group_concat(name) FROM (SELECT name FROM crew ORDER BY id)");
    assert_eq!(names, "agent-c,agent-b");
    let key = s.key_of("agent-c");

    // An edit does the same, and the file with the keys follows it.
    let edit = one_change(
        What::Crew(number),
        Field::Name,
        json!("agent-c"),
        json!("agent-d"),
    );
    let _: Vec<i64> = ask(&s, &s.owner(), edit).await;
    assert_eq!(s.key_of("agent-d"), key);
    assert_eq!(s.keys().len(), 2);

    // What the agents call the owner stands in the owner's own line there.
    let call = |name: Option<&str>| OwnerOp::CallOwner {
        name: name.map(str::to_owned),
        from: None,
    };
    let events: Vec<i64> = owner(&s, call(Some("Skipper"))).await;
    assert_eq!(events.len(), 1);
    let me: Me = ask(&s, &agent(s.key_of("agent-d")), Op::Whoami).await;
    assert_eq!(me.owner_name.as_deref(), Some("Skipper"));
    let (other, window, _) = with_a_window(CopyKind::Test);
    let _: Vec<i64> = ask(&other, &window, Op::Owner(call(Some("Skipper")))).await;
    let basics: Basics = ask(&other, &window, Op::Window(WindowOp::Basics)).await;
    assert_eq!(basics.owner_name.as_deref(), Some("Skipper"));
    take_back(&s, &events).await;
    let me: Me = ask(&s, &s.owner(), Op::Whoami).await;
    assert_eq!(me.owner_name, None);
    let _: Vec<i64> = owner(&s, call(Some("Skipper"))).await;
    let _: Vec<i64> = owner(&s, call(None)).await;
    let me: Me = ask(&s, &s.reader(), Op::Whoami).await;
    assert_eq!(me.owner_name, None);
    // Whoever says what was shown is told if it is another one by now.
    let _: Vec<i64> = owner(&s, call(Some("Skipper"))).await;
    let late = json!({ "owner": { "call_owner": { "name": "Mate", "from": null } } });
    let why = s.call(&s.owner(), late).await.refused(409);
    assert!(
        why.starts_with("The owner now has a different name"),
        "{why}"
    );
    let seen = json!({ "owner": { "call_owner": { "name": null, "from": "Skipper" } } });
    let op: Op = serde_json::from_value(seen).unwrap();
    let _: Vec<i64> = ask(&s, &s.owner(), op).await;
    // Nobody of the crew can be called what the owner is, nor the other way round.
    let taken = serde_json::to_value(Op::Owner(call(Some("Agent-B")))).unwrap();
    let why = s.call(&s.owner(), taken).await.refused(400);
    assert!(
        why.starts_with("The name \"Agent-B\" is already used by \"agent-b\"."),
        "{why}"
    );
}

#[tokio::test]
async fn what_is_taken_back() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let id = create(&s, plain("As it was")).await;
    let change = async |from: &str, to: &str| -> i64 {
        let what = What::Issue(id.clone());
        let edit = one_change(what, Field::Title, json!(from), json!(to));
        let events: Vec<i64> = ask(&s, &s.owner(), edit).await;
        events[0]
    };
    let undo = |event, anyway| OwnerOp::Undo { event, anyway };
    let first = change("As it was", "Better").await;
    let undone: Undone = owner(&s, undo(first, None)).await;
    let title = async || view(&s, &id).await.title;
    assert_eq!(title().await, "As it was");
    assert_eq!(undone.message, "Undid the change to the title of TST-1.");
    assert_eq!(undone.over, []);

    // Something came after it, and that is only written over if somebody insists.
    let first = change("As it was", "Better").await;
    change("Better", "Best").await;
    let refused = Op::Owner(undo(first, None));
    let refused = s
        .call(&s.owner(), serde_json::to_value(refused).unwrap())
        .await;
    assert_eq!(refused.status, 409);
    let detail = refused.body["detail"].clone();
    let changed: Vec<ChangedSince> = serde_json::from_value(detail["changed"].clone()).unwrap();
    let words = |one: &ChangedSince| (one.now.clone().unwrap(), one.back.clone().unwrap());
    assert_eq!(words(&changed[0]), ("Best".into(), "As it was".into()));
    assert_eq!(title().await, "Best");

    // A yes brings back the mark of what was shown. One without it, or with the mark of
    // something else, is asked again.
    let shown = detail["shown"].as_str().unwrap();
    let say = async |yes: Value| {
        let undo = json!({ "owner": { "undo": { "event": first, "anyway": yes } } });
        s.call(&s.owner(), undo).await
    };
    for no_yes in [json!(true), json!("0a1b2c3d4e5f6071")] {
        let again = say(no_yes).await;
        assert_eq!((again.status, &again.body["detail"]), (409, &detail));
    }
    change("Best", "Best of all").await;
    let late = say(json!(shown)).await;
    assert_eq!(late.status, 409);
    assert_eq!(late.body["detail"]["changed"][0]["now"], "Best of all");
    change("Best of all", "Best").await;
    let undone: Undone = owner(&s, undo(first, Some(shown.into()))).await;
    let words_of = |over: &[ChangedSince]| over.iter().map(words).collect::<Vec<_>>();
    assert_eq!(words_of(&undone.over), words_of(&changed));
    assert_eq!(title().await, "As it was");

    let agent = s.agent("agent-a").await;
    let _: ClaimReply = ask(&s, &agent, claim(&id)).await;
    let edit = one_change(
        What::Issue(id.clone()),
        Field::Title,
        json!("As it was"),
        json!("Later"),
    );
    let _: Vec<i64> = ask(&s, &agent, edit).await;
    let list = s
        .call(
            &window,
            json!({"window":{"preview_undo":{"crew":1,"since":0,"before":null}}}),
        )
        .await
        .ok();
    assert_eq!(list["back"][0]["after"], "Later");
    assert_eq!(title().await, "Later");
    let apply = json!({"owner":{"undo_since":{"crew":1,"since":0,"before":null,"shown":list["shown"],"also":[]}}});
    s.call(&window, apply).await.ok();
    assert_eq!(title().await, "As it was");
}

#[tokio::test]
async fn what_goes_away() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let these = |ids: &[&str]| -> Vec<TrashId> {
        let one = |id: &&str| TrashId {
            kind: TrashKind::Issue,
            id: (*id).into(),
        };
        ids.iter().map(one).collect()
    };
    let (one, two) = (&*s.issue("The first").await, &*s.issue("The second").await);
    let a = s.agent("agent-a").await;
    let _: ClaimReply = ask(&s, &a, claim(two)).await;
    let before = async |id: &str| -> BeforeTrash {
        let asked = WindowOp::BeforeTrash(these(&[id]).remove(0));
        ask(&s, &window, Op::Window(asked)).await
    };
    assert_eq!(before(one).await.title, "The first");
    let held = before(two).await.held;
    assert_eq!((&*held[0].id, &*held[0].crew), (two, "agent-a"));

    // Both or none, and the refusal says the same as the question did.
    let to_trash = |held_by: Option<Had>| {
        let mut both: Vec<ToTrash> = these(&[one, two]).into_iter().map(Into::into).collect();
        both[1].held_by = held_by;
        Op::Owner(OwnerOp::Trash(both))
    };
    let op = to_trash(None);
    let refused = s.call(&window, serde_json::to_value(op).unwrap()).await;
    assert_eq!(refused.status, 409);
    let said: Vec<HeldIssue> =
        serde_json::from_value(refused.body["detail"]["held"].clone()).unwrap();
    assert_eq!(said, held);

    let there = async || -> Vec<String> {
        let trash: Trash = ask(&s, &window, Op::Window(WindowOp::Trash)).await;
        trash.items.into_iter().map(|item| item.id).collect()
    };
    // A name alone says nothing about which claim was shown.
    let other = Had {
        crew: held[0].crew.clone(),
        since: held[0].since - 1,
    };
    let refused = serde_json::to_value(to_trash(Some(other))).unwrap();
    assert_eq!(s.call(&window, refused).await.status, 409);
    // With who has it, as the question said it, the claim ends, and the agent is told at its
    // next step.
    let shown = Had {
        crew: held[0].crew.clone(),
        since: held[0].since,
    };
    let events: Vec<i64> = ask(&s, &window, to_trash(Some(shown))).await;
    // The status that the second one lost with its claim can be taken back too.
    assert_eq!(events.len(), 3);
    assert_eq!(there().await.len(), 2);
    let next = Op::Unclaim {
        id: two.into(),
        reason: None,
    };
    let next = s.call(&a, serde_json::to_value(next).unwrap()).await;
    assert_eq!((next.status, next.stand_down()), (409, Some("claim_ended")));
    let back: nonlinear_wire::CameBack =
        ask(&s, &window, Op::Owner(OwnerOp::PutBack(these(&[one])))).await;
    assert_eq!(back.events.len(), 1);
    assert!(back.needs_account.is_empty());
    assert_eq!(there().await, [two]);
    // Exactly as the list has it.
    let trash: Trash = ask(&s, &window, Op::Window(WindowOp::Trash)).await;
    let shown = |event| {
        let TrashItem {
            kind,
            id,
            shared_projects,
            ..
        } = trash.items[0].clone();
        Op::Owner(OwnerOp::EmptyTrash(nonlinear_wire::EmptyTrash::These(
            vec![ShownInTrash {
                kind,
                id,
                event,
                shared_projects,
            }],
        )))
    };
    let event = trash.items[0].event;
    let another_line = serde_json::to_value(shown(event - 1)).unwrap();
    assert_eq!(s.call(&window, another_line).await.status, 400);
    let emptied: Emptied = ask(&s, &window, shown(event)).await;
    assert!(emptied.finished);
    assert_eq!(emptied.removed, 1);
    assert_eq!(there().await, [""; 0]);
    assert_eq!(before(one).await.title, "The first");
}

#[tokio::test]
async fn how_the_window_looks() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let looks = async || -> Looks { ask(&s, &window, Op::Window(WindowOp::Looks)).await };
    let sides = |color: &str| Sides {
        light: BTreeMap::from([(ColorName::Acc, color.into())]),
        dark: BTreeMap::from([(ColorName::Panel, "#101010".into())]),
    };
    let font = include_bytes!("../../../web/fonts/lexend/Lexend.ttf");
    let put = request(Method::PUT, "/v1/blobs", Some(&window.key));
    let sent = s.raw(put.body(Body::from(&font[..])).unwrap()).await;
    assert_eq!(sent.status(), 200);
    let add = OwnerOp::AddFont {
        sha: Sha256::digest(font)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect(),
        file_name: "a-font.ttf".into(),
    };
    let own: i64 = ask(&s, &window, Op::Owner(add)).await;
    let look = Look {
        v: 1,
        theme: "indigo".into(),
        mode: LookMode::Dark,
        rows: RowHeight::Compact,
        icons: "yarn".into(),
        fonts: BTreeMap::from([(FontJob::Head, FontRef::Own(own))]),
        own: BTreeMap::from([("indigo".into(), sides("#123456"))]),
        on: None,
        paint: sides("#654321"),
    };
    let save = OwnerOp::SaveLook {
        name: "Evening".into(),
        look: look.clone(),
    };
    let id: i64 = ask(&s, &window, Op::Owner(save)).await;
    let on = Look {
        on: Some(id),
        ..look.clone()
    };
    let set: Vec<i64> = ask(&s, &window, Op::Owner(OwnerOp::SetLook(on.clone()))).await;
    assert_eq!(set.len(), 1);
    assert_eq!(s.store.look().unwrap(), Some(on));

    for op in [
        OwnerOp::RenameLook {
            id,
            name: "Night".into(),
        },
        OwnerOp::RenameFont {
            id: own,
            name: "Round".into(),
        },
    ] {
        let events: Vec<i64> = ask(&s, &window, Op::Owner(op)).await;
        assert_eq!(events.len(), 1);
    }
    let there = looks().await;
    assert_eq!((there.saved[0].id, &*there.saved[0].name), (id, "Night"));
    assert_eq!(there.saved[0].look.theme, look.theme);
    assert_eq!((there.fonts[0].id, &*there.fonts[0].name), (own, "Round"));
    assert_eq!(there.fonts[0].files[0].size, font.len() as u64);
}

#[tokio::test]
async fn where_backups_go() {
    let s = Server::new();
    // Apart from the data folder, as it has to be.
    let apart = TempDir::new().unwrap();
    let second = apart.path().canonicalize().unwrap();
    let choose =
        |folder: Option<&PathBuf>, from: Option<&PathBuf>| OwnerOp::SetSecondBackupFolder {
            folder: folder.cloned(),
            from: from.cloned(),
        };
    let copies = || std::fs::read_dir(&second).unwrap().count();
    let () = owner(&s, choose(Some(&second), None)).await;
    let undo = choose(Some(&second), None);
    refused(&s, &s.owner(), Op::Owner(undo)).await;
    let made: BackedUp = owner(&s, OwnerOp::BackUpNow).await;
    let BackedUp::Made(snapshot) = made else {
        panic!("{made:?}");
    };
    assert_eq!(s.store.snapshots().unwrap(), [snapshot]);
    assert!(copies() > 0);
    let () = owner(&s, choose(None, Some(&second))).await;
    let folder: String = s.one("SELECT value FROM settings WHERE key = 'backup.second_folder'");
    assert_eq!(folder, "null");
}

/// A server with a window, whoever sits at it, and the Mac that it asks.
fn with_a_window(of: CopyKind) -> (Server, Agent, Arc<StandIn>) {
    let desk = Arc::new(StandIn::default());
    let window = Window::new(desk.clone(), of).unwrap();
    let key = window.key.clone();
    let s = Server::with(|settings| {
        settings.window = Some(window);
        settings.talk_with = Some(Arc::new(nonlinear_server::talk::Prepared::default()));
    });
    let window = Agent {
        key,
        folder: "/".into(),
        worktree: None,
        run: None,
    };
    (s, window, desk)
}

#[tokio::test]
async fn a_drawing_in_two_places() {
    use nonlinear_wire::{
        CanvasNews, CanvasOf, CanvasRow, CanvasStep, CanvasView, Draw, Drawn, NewCanvas, NoteView,
        NotesOf,
    };
    let (s, window, _) = with_a_window(CopyKind::Test);
    let read: nonlinear_wire::StylesRead = ask(
        &s,
        &window,
        Op::Window(WindowOp::ReadStyles {
            look: None,
            css: ":root { --accent: #abc; }".into(),
            html: Some("<button>Save</button><script>no()</script>".into()),
        }),
    )
    .await;
    assert_eq!(
        read.values,
        [("--accent".to_owned(), "#abc".to_owned(), false)]
    );
    assert_eq!(read.left_out, ["<script>"]);
    let of = CanvasOf::Issue(create(&s, plain("Sketch")).await);
    let a = s.agent("agent-a").await;
    let canvas: i64 = ask(
        &s,
        &a,
        Op::CanvasNew(NewCanvas {
            of: of.clone(),
            title: "Diagram".into(),
        }),
    )
    .await;
    let list: Vec<CanvasRow> = ask(&s, &window, Op::CanvasList(of)).await;
    assert_eq!(list[0].id, canvas);
    let shape = json!({"type":"rectangle","id":"box","x":1,"y":2});
    let draw = |step| {
        Op::CanvasDraw(Draw {
            canvas,
            seen: 0,
            say: "A box".into(),
            note: None,
            picture_was: None,
            steps: vec![step],
        })
    };
    refused(&s, &a, draw(CanvasStep::Whole(shape.clone()))).await;
    let done: Drawn = ask(&s, &a, draw(CanvasStep::Add(shape.clone()))).await;
    let () = ask(
        &s,
        &window,
        Op::Window(WindowOp::FinishShapes {
            canvas,
            seen: done.change,
            whole: vec![shape],
        }),
    )
    .await;
    let read: CanvasView = ask(
        &s,
        &a,
        Op::Canvas {
            id: canvas,
            at: None,
        },
    )
    .await;
    assert!(read.things[0].whole);
    let pin = json!({"pin":{"canvas":{"canvas":canvas,"spot":{"change":1,"mark":{"point":{"x":1,"y":2}},"on":[]}}},"body":"Move it","for_who":"agent-a"});
    let note: i64 = ask(
        &s,
        &window,
        Op::AddNote(serde_json::from_value(pin).unwrap()),
    )
    .await;
    let news: CanvasNews = ask(
        &s,
        &a,
        Op::Wait {
            canvas: Some(canvas),
            after: None,
            hold_ms: None,
        },
    )
    .await;
    assert_eq!(news.note, Some(note));
    let undone: Drawn = ask(
        &s,
        &a,
        Op::CanvasUndo {
            canvas,
            change: None,
            anyway: None,
        },
    )
    .await;
    let delta: CanvasView = ask(
        &s,
        &window,
        Op::Window(WindowOp::CanvasSince {
            canvas,
            since: done.change,
        }),
    )
    .await;
    assert!(delta.things[0].gone);
    let reply: i64 = ask(
        &s,
        &a,
        Op::AnswerNote {
            note,
            text: "Removed.".into(),
            did: true,
            change_ref: Some(undone.change.to_string()),
        },
    )
    .await;
    let () = owner(
        &s,
        OwnerOp::SettleNote {
            note,
            settled: true,
        },
    )
    .await;
    let notes: Vec<NoteView> = ask(&s, &window, Op::Notes(NotesOf::Canvas(canvas))).await;
    assert_eq!(notes[0].replies[0].id, reply);
    // One note becomes one issue.
    let into = || {
        Op::Owner(OwnerOp::NoteToIssue {
            note,
            issue: plain("Move the box"),
            anyway: true,
        })
    };
    let made: Filed = ask(&s, &window, into()).await;
    refused(&s, &window, into()).await;
    let notes: Vec<NoteView> = ask(&s, &window, Op::Notes(NotesOf::Canvas(canvas))).await;
    assert_eq!(notes[0].issue, Some(made.id));
    // The owner asks for a screen, the agent fills it, and both change it.
    let op = |op: Value| serde_json::from_value::<Op>(op).unwrap();
    let asked = json!({"owner":{"ask_screens":{"canvas":canvas,"text":"Calm","who":["agent-a"],"size":[390,844]}}});
    let asked: nonlinear_wire::ScreensAsked = ask(&s, &window, op(asked)).await;
    let name = format!("#{}", asked.things[0]);
    let html = "<p data-name=go>Hi</p><script>no()</script>";
    let fill = json!({"canvas_screen":{"canvas":canvas,"name":name,"html":html}});
    let saved: nonlinear_wire::ScreenSaved = ask(&s, &a, op(fill)).await;
    assert_eq!((saved.version, &*saved.left_out[0]), (1, "1 script"));
    let to = json!({"canvas":canvas,"thing":saved.thing,"version":1,"edits":[{"name":"go","path":"0","to":{"text":"Hello"}}]});
    refused(&s, &a, op(json!({"owner":{"change_part":to}}))).await;
    let _: nonlinear_wire::ScreenSaved =
        ask(&s, &window, op(json!({"owner":{"change_part":to}}))).await;
    // The window can finish a draft whose edits cancel out without recording another version.
    let reverse = json!({"canvas":canvas,"thing":saved.thing,"version":2,"edits":[
        {"name":"go","path":"0","to":{"text":"Hi"}},{"name":"go","path":"0","to":{"text":"Hello"}}
    ]});
    let same: Option<nonlinear_wire::ScreenSaved> =
        ask(&s, &window, op(json!({"owner":{"change_part":reverse}}))).await;
    assert!(same.is_none());
    let back = json!({"owner":{"screen_back":{"canvas":canvas,"thing":saved.thing,"version":1}}});
    let brought: nonlinear_wire::ScreenSaved = ask(&s, &window, op(back)).await;
    let read = json!({"canvas_html":{"canvas":canvas,"thing":name}});
    let read: nonlinear_wire::ScreenView = ask(&s, &a, op(read)).await;
    assert_eq!((read.version, read.versions.len()), (3, 3));
    assert!(read.html.contains(">Hi</p>") && !read.html.contains("script"));
    // For a file it is checked once more, whatever else is asked for.
    let file = json!({"canvas_html":{"canvas":canvas,"thing":name,"to_save":true,"beside":[saved.thing,1]}});
    let file: nonlinear_wire::ScreenView = ask(&s, &a, op(file)).await;
    assert_eq!(file.beside, None);
    let look: Option<nonlinear_wire::ProjectLook> =
        ask(&s, &a, op(json!({ "canvas_look": canvas }))).await;
    assert_eq!(look, None);
    // A picture that nobody has sent is on no canvas.
    let picture = json!({"canvas":canvas,"name":"Logo","sha":"0".repeat(64)});
    refused(&s, &a, op(json!({ "canvas_picture": picture }))).await;
    // And one design, too, once it is picked.
    let screen = saved.thing;
    let kept = nonlinear_wire::PickedAs {
        change: brought.change,
        version: Some(3),
        size: (390, 844),
        dark: false,
        look: None,
    };
    let to = json!({"thing":screen,"name":"Calm","why":"","kept":kept});
    let pick =
        json!([{"what":{"canvas":canvas},"changes":[{"field":"picked","from":null,"to":to}]}]);
    let design = |thing| {
        Op::Owner(OwnerOp::PickToIssue {
            canvas,
            thing,
            kept: Some(kept.clone()),
            notes: Vec::new(),
            issue: plain("Build the box"),
            anyway: true,
        })
    };
    refused(&s, &window, design(screen)).await;
    let _: Vec<i64> = ask(&s, &window, op(json!({ "edit": pick }))).await;
    let built: Filed = ask(&s, &window, design(screen)).await;
    // It belongs to that issue now, and to no other one beside it.
    let what = nonlinear_wire::CanvasPiece::Design {
        canvas,
        thing: screen,
        kept: Some(kept.clone()),
    };
    let (issue, words) = (built.id, "Here too.".into());
    let there = Op::Owner(OwnerOp::AddToIssue {
        what,
        issue,
        words,
        notes: Vec::new(),
    });
    refused(&s, &window, there).await;
    refused(&s, &window, design(screen)).await;
    refused(&s, &window, design(99)).await;
    // The window sees who waits, and only as long as they do.
    let who = async || -> Vec<String> {
        ask(&s, &window, Op::Window(WindowOp::WhoWaits { canvas })).await
    };
    assert_eq!(who().await, [""; 0]);
    let after = s.store.newest().unwrap().event;
    let waits = ask::<CanvasNews>(
        &s,
        &a,
        Op::Wait {
            canvas: Some(canvas),
            after: Some(after),
            hold_ms: Some(1_000),
        },
    );
    // The call that waits gets there in its own time, and stays for a second.
    let looks = async {
        let begun = std::time::Instant::now();
        loop {
            let now = who().await;
            if !now.is_empty() || begun.elapsed() > std::time::Duration::from_secs(10) {
                break now;
            }
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
    };
    assert_eq!(tokio::join!(waits, looks).1, ["agent-a"]);
}

#[tokio::test]
async fn a_room_reaches_the_window_and_only_its_recipient() {
    use nonlinear_wire::{RoomId, RoomPage, RoomReading, RoomView, Said, Say};
    let (s, window, _) = with_a_window(CopyKind::Test);
    let id = s.issue("One").await;
    let a = s.agent("agent-a").await;
    let z = s.agent("agent-b").await;
    let room = RoomId::One(1);
    let send = Op::Say(Say {
        room: room.clone(),
        text: "Private message".into(),
        names: vec![],
        answers: None,
        files: vec![],
    });
    let sent: Said = ask(&s, &window, send).await;
    let rooms: Vec<RoomView> = ask(&s, &a, Op::Rooms).await;
    assert!(rooms.iter().any(|r| r.room == room && r.new == 1));
    let page = Op::Window(WindowOp::RoomPage {
        room: room.clone(),
        before: None,
        limit: 5,
    });
    assert_eq!(refused(&s, &a, page.clone()).await, "403");
    let contents: RoomPage = ask(&s, &window, page).await;
    assert_eq!(contents.lines.len(), 1);
    let found: Vec<(RoomId, nonlinear_wire::SaidId)> = ask(
        &s,
        &window,
        Op::Window(WindowOp::FindInRooms {
            room: None,
            text: "private".into(),
        }),
    )
    .await;
    assert_eq!(found, [(room.clone(), sent.id)]);
    let decision = Op::Window(WindowOp::DecideFrom {
        room: room.clone(),
        from: sent.id,
        text: "A choice".into(),
        project: None,
    });
    assert_eq!(refused(&s, &a, decision.clone()).await, "403");
    let _: i64 = ask(&s, &window, decision).await;
    assert_eq!(
        refused(
            &s,
            &z,
            Op::ReadRoom {
                room: room.clone(),
                before: None
            }
        )
        .await,
        "404"
    );
    let read: RoomReading = ask(&s, &a, Op::ReadNew).await;
    assert_eq!(read.said[0].id, sent.id);
    let () = ask(
        &s,
        &window,
        Op::Window(WindowOp::SeenRoom {
            room,
            upto: sent.id,
        }),
    )
    .await;
    let () = ask(
        &s,
        &window,
        Op::Window(WindowOp::ListRoom {
            issue: id,
            hide: false,
        }),
    )
    .await;
}

#[tokio::test]
async fn what_the_window_shows() {
    let (s, window, _) = with_a_window(CopyKind::Practice {
        since: 1234,
        filled: nonlinear_wire::PracticeFrom::Linear,
    });
    s.call(
        &window,
        json!({"window":{"preview_undo":{"crew":1,"since":0,"before":null}}}),
    )
    .await
    .ok();
    let (everyday, real, _) = with_a_window(CopyKind::Test);
    let fit = WindowOp::Fit {
        folder: everyday.folder("no repository"),
    };
    let report: Value = ask(&everyday, &real, Op::Window(fit)).await;
    assert_eq!(report["at"], everyday.store.now());
    assert_eq!(report["commit"], "");
    assert_eq!(report["points"].as_array().unwrap().len(), 8);
    let team = OwnerOp::AddTeam {
        prefix: "OTH".into(),
        name: "The others".into(),
    };
    let _: i64 = ask(&s, &window, Op::Owner(team)).await;
    let mut ids = Vec::new();
    for (title, team) in [("one", "TST"), ("two", "TST"), ("three", "OTH")] {
        let issue = NewIssue {
            team: Some(team.into()),
            ..plain(title)
        };
        let id: String = ask(&s, &window, file(issue, true, &[])).await;
        ids.push(id);
    }
    let rows = async |which: Rows| {
        let page: RowsPage = ask(&s, &window, Op::Window(WindowOp::Rows(which))).await;
        let ids: Vec<String> = page.rows.into_iter().map(|row| row.id).collect();
        (ids, page.gone)
    };
    let team = |team: Option<&str>| Rows::Current {
        team: team.map(str::to_owned),
    };
    assert_eq!(rows(team(None)).await.0.len(), 3);
    assert_eq!(rows(team(Some("OTH"))).await.0, [ids[2].clone()]);
    let these = Rows::These(vec![ids[1].clone(), "TST-99".into()]);
    let expected = (vec![ids[1].clone()], vec!["TST-99".to_owned()]);
    assert_eq!(rows(these).await, expected);
    for id in &ids[..2] {
        s.clock.advance(1000);
        s.store.set_status(&owner_ctx(), id, "canceled").unwrap();
    }
    let finished = |before, limit| Rows::Finished { before, limit };
    let now = s.store.now();
    assert_eq!(rows(finished(None, 1)).await.0, [ids[1].clone()]);
    assert_eq!(rows(finished(Some(now), 5)).await.0, [ids[0].clone()]);

    let basics: Basics = ask(&s, &window, Op::Window(WindowOp::Basics)).await;
    assert_eq!(
        basics.copy,
        CopyKind::Practice {
            since: 1234,
            filled: nonlinear_wire::PracticeFrom::Linear
        }
    );
    assert_eq!(basics.teams.len(), 2);

    let history = async |issue: Option<&str>, before, limit| -> Vec<HistoryLine> {
        let issue = issue.map(str::to_owned);
        let history = WindowOp::History {
            issue,
            before,
            limit,
            by: HistoryBy::Everyone,
        };
        ask(&s, &window, Op::Window(history)).await
    };
    // Whose lines are wanted goes along, and so does why a line can't be taken back.
    let by = async |by: HistoryBy| -> Vec<HistoryLine> {
        let history = WindowOp::History {
            issue: None,
            before: None,
            limit: 100,
            by,
        };
        ask(&s, &window, Op::Window(history)).await
    };
    assert_eq!(by(HistoryBy::Agents).await, []);
    let mine = by(HistoryBy::Owner).await;
    assert!(!mine.is_empty() && mine.iter().all(|line| line.by == "owner"));
    let new = mine
        .iter()
        .find(|line| line.what == "issue.create")
        .unwrap();
    assert_eq!(
        new.why_not.as_deref(),
        Some("To remove this issue, move it to Trash.")
    );
    let all = history(None, None, 100).await;
    assert_eq!(all[0].event, basics.at);
    assert_eq!(history(None, None, 2).await, all[..2]);
    assert_eq!(history(None, Some(all[1].event), 1).await, all[2..3]);
    let of_one = history(Some(&ids[2]), None, 100).await;
    assert!(
        of_one
            .iter()
            .all(|line| line.issue.as_ref() == Some(&ids[2]))
    );

    let set = WindowOp::SetPref {
        key: "a key".into(),
        value: json!({ "a": [1, null, "b"] }),
    };
    let _: Value = ask(&s, &window, Op::Window(set)).await;
    let after: Basics = ask(&s, &window, Op::Window(WindowOp::Basics)).await;
    assert_eq!(after.prefs["a key"], json!({ "a": [1, null, "b"] }));
    let since = WindowOp::ChangesSince { at: basics.at };
    let changes: Changes = ask(&s, &window, Op::Window(since)).await;
    assert_eq!((changes.at, changes.parts), (after.at, vec![Part::Prefs]));
    assert_eq!(changes.issues, [""; 0]);
    let change = WindowOp::SetChatContext {
        key: "chat-context.work.ask.all".into(),
        from: Value::Null,
        to: json!("always"),
    };
    let events: Vec<i64> = ask(&everyday, &real, Op::Window(change)).await;
    assert_eq!(events.len(), 1);
    let write = WindowOp::SetDraft {
        key: "draft.TST-1.comment".into(),
        copied_to: None,
        there: None,
        value: json!({ "from": "", "text": "Hm" }),
    };
    let _: Value = ask(&s, &window, Op::Window(write)).await;
    // After a restart the window still needs to recognise a draft as the last event it saw.
    let Newest { event, at, what } = s.store.newest().unwrap();
    assert_eq!(what, "draft.set");
    assert_eq!(history(None, None, 1).await[0].event, after.at);
    let has = async |event, at, what: &str| -> bool {
        let seen = Newest {
            event,
            at,
            what: what.into(),
        };
        ask(&s, &window, Op::Window(WindowOp::HasEvent(seen))).await
    };
    assert!(has(event, at, &what).await);
    assert!(!has(event + 1, at, &what).await);
    assert!(!has(event, at + 1, &what).await);
    assert!(!has(event, at, "pref.set").await);
    let drafts: Vec<DraftView> = ask(&s, &window, Op::Window(WindowOp::Drafts)).await;
    let [draft] = drafts.as_slice() else {
        panic!("one draft: {drafts:?}")
    };
    assert_eq!(draft.key, "draft.TST-1.comment");
    assert_eq!(draft.value, json!({ "from": "", "text": "Hm" }));
    let since = WindowOp::ChangesSince { at: after.at };
    let changes: Changes = ask(&s, &window, Op::Window(since)).await;
    assert_eq!(changes.parts, [Part::Drafts]);
    // It says which one, and that one can be asked for by itself.
    assert_eq!(changes.drafts, ["draft.TST-1.comment"]);
    let named = WindowOp::DraftsNamed {
        keys: vec!["draft.TST-1.comment".into(), "draft.TST-2.comment".into()],
    };
    let one: Vec<DraftView> = ask(&s, &window, Op::Window(named)).await;
    assert_eq!(one, drafts);
    let again: Basics = ask(&s, &window, Op::Window(WindowOp::Basics)).await;
    assert_eq!(again.prefs, after.prefs);
    assert_eq!(changes.issues, [""; 0]);

    let add = WindowOp::AddLink {
        id: ids[0].clone(),
        url: "https://example.org".into(),
        title: "More".into(),
    };
    let link: i64 = ask(&s, &window, Op::Window(add)).await;
    let links: Vec<nonlinear_wire::WebLink> =
        ask(&s, &window, Op::Links { id: ids[0].clone() }).await;
    assert_eq!(links[0].id, link);
    assert_eq!(links[0].title, "More");

    let text = "A long description. ".repeat(30);
    let edit = one_change(
        What::Issue(ids[0].clone()),
        Field::Description,
        json!(""),
        json!(text),
    );
    let events: Vec<i64> = ask(&s, &window, edit).await;
    let read = WindowOp::HistoryTexts { event: events[0] };
    let whole: HistoryLine = ask(&s, &window, Op::Window(read)).await;
    assert_eq!(whole.after, Some(text));
}

/// The window asks for what waits and what happened, and says what was read. The number is
/// the same wherever it comes from.
#[tokio::test]
async fn what_the_owner_is_told() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let a = s.agent("agent-a").await;
    let mut ids = Vec::new();
    for title in ["one", "two", "three"] {
        let issue = plain(title);
        let anyway = true;
        let id: String = ask(&s, &window, file(issue, anyway, &[])).await;
        ids.push(id);
    }
    // The window can read its own choices. An agent can use a field and react,
    // but it cannot change the owner's lists.
    let (field, _): (i64, Vec<i64>) = ask(
        &s,
        &window,
        Op::Owner(OwnerOp::SaveField(nonlinear_wire::OwnField {
            id: 0,
            revision: 0,
            team: None,
            name: "Size".into(),
            kind: nonlinear_wire::FieldKind::Number,
            choices: vec![],
            agents_may_set: true,
            position: 1,
        })),
    )
    .await;
    let fields: Vec<nonlinear_wire::OwnField> = ask(&s, &a, Op::Fields { team: None }).await;
    assert_eq!(fields[0].id, field);
    add_team(&s).await;
    let limit = one_change(What::Crew(1), Field::Teams, json!([]), json!(["TST"]));
    let _: Vec<i64> = ask(&s, &window, limit).await;
    let mut hidden = fields[0].clone();
    hidden.id = 0;
    hidden.revision = 0;
    hidden.name = "Hidden".into();
    hidden.team = Some("OTH".into());
    s.store.save_field(&owner_ctx(), hidden).unwrap();
    let template = nonlinear_wire::IssueTemplate {
        team: Some("OTH".into()),
        name: "Hidden".into(),
        ..Default::default()
    };
    s.store
        .save_template(&owner_ctx(), None, &template)
        .unwrap();
    for team in [None, template.team] {
        let shown: Vec<nonlinear_wire::OwnField> =
            ask(&s, &a, Op::Fields { team: team.clone() }).await;
        let templates: Vec<nonlinear_wire::IssueTemplate> =
            ask(&s, &a, Op::Templates { team }).await;
        assert_eq!(shown, fields);
        assert!(templates.is_empty());
    }
    let hidden = json!({
        "id": 0, "name": "Hidden", "team": "OTH", "when": { "changed": "title" }, "only_if": [],
        "then": [{ "comment": "Only for them" }], "on": true, "minute": 200, "hour": 10
    });
    let hidden = serde_json::from_value(hidden).unwrap();
    s.store
        .save_automation(&owner_ctx(), None, &hidden, None)
        .unwrap();
    let automations = || Op::Automations { team: "OTH".into() };
    let shown: Vec<nonlinear_wire::Automation> = ask(&s, &window, automations()).await;
    assert_eq!(shown.len(), 1);
    let shown: Vec<nonlinear_wire::Automation> = ask(&s, &a, automations()).await;
    assert_eq!(shown, []);
    let (view, _): (i64, Vec<i64>) = ask(
        &s,
        &window,
        Op::Owner(OwnerOp::SaveView(nonlinear_wire::SavedView {
            id: 0,
            revision: 0,
            team: None,
            project: None,
            name: "By size".into(),
            icon: "list".into(),
            view: json!({"v":2,"filter":[]}),
            table: json!({}),
        })),
    )
    .await;
    let views: Vec<nonlinear_wire::SavedView> =
        ask(&s, &window, Op::Window(WindowOp::SavedViews)).await;
    assert_eq!(views[0].id, view);
    let _: Vec<i64> = ask(
        &s,
        &window,
        Op::Owner(OwnerOp::Follow {
            what: nonlinear_wire::BellTarget::Issue(ids[0].clone()),
            level: nonlinear_wire::Bell::Default,
        }),
    )
    .await;
    // Each window sends only the switch its owner changed.
    let begins = json!({"owner":{"view_bell":{"view":view,"begins":true}}});
    let finished = json!({"owner":{"view_bell":{"view":view,"finished":true}}});
    let (one, two) = tokio::join!(s.call(&window, begins), s.call(&window, finished));
    one.ok();
    two.ok();
    let shown: nonlinear_wire::Bell = ask(
        &s,
        &window,
        Op::Window(WindowOp::Bell(nonlinear_wire::BellTarget::View(view))),
    )
    .await;
    assert_eq!(
        shown,
        nonlinear_wire::Bell::View {
            begins: true,
            finished: true
        }
    );
    let favorite = nonlinear_wire::FavoriteItem {
        id: 1,
        name: String::new(),
        href: Some(format!("/view/{view}")),
        folder: None,
        position: 1,
    };
    let _: Vec<i64> = ask(
        &s,
        &window,
        Op::Owner(OwnerOp::SetFavorites(nonlinear_wire::SetFavorites {
            layout: Some((
                Default::default(),
                nonlinear_wire::SidebarLayout {
                    hidden: vec!["/inbox".into()],
                    ..Default::default()
                },
            )),
            from: vec![],
            to: vec![favorite.clone()],
        })),
    )
    .await;
    let kept: nonlinear_wire::Sidebar = ask(&s, &window, Op::Window(WindowOp::Favorites)).await;
    assert_eq!(kept.pins, vec![favorite]);
    assert_eq!(kept.layout.hidden, ["/inbox"]);
    let op = nonlinear_wire::Snooze {
        ids: vec![ids[0].clone()],
        until: None,
        wake: false,
    };
    let _ = refused(&s, &a, Op::Owner(OwnerOp::Snooze(op.clone()))).await;
    let _: Vec<i64> = ask(&s, &window, Op::Owner(OwnerOp::Snooze(op.clone()))).await;
    let asleep: Vec<(String, Option<i64>)> = ask(&s, &window, Op::Window(WindowOp::Snoozed)).await;
    assert_eq!(asleep, vec![(ids[0].clone(), None)]);
    let _: Vec<i64> = ask(
        &s,
        &window,
        Op::Owner(OwnerOp::Snooze(nonlinear_wire::Snooze { wake: true, ..op })),
    )
    .await;
    let _: ClaimReply = ask(&s, &a, claim(&ids[0])).await;
    let _: Vec<i64> = ask(
        &s,
        &a,
        Op::SetField {
            id: ids[0].clone(),
            field: "Size".into(),
            value: Some("4".into()),
        },
    )
    .await;
    let _: bool = ask(
        &s,
        &a,
        Op::React(nonlinear_wire::React {
            id: ids[0].clone(),
            comment: None,
            emoji: "👍".into(),
            add: None,
        }),
    )
    .await;
    for (id, why) in [(&ids[0], "The import stops."), (&ids[1], "No key.")] {
        let stuck = Op::Stuck {
            id: id.clone(),
            why: Some(why.into()),
        };
        let _: Vec<i64> = ask(&s, &a, stuck).await;
    }
    let question = NewAsk {
        issue: ids[0].clone(),
        question: "Which bulb?".into(),
        choices: vec!["Warm\nIt is a bedroom.".into(), "Cold".into()],
        pick: Some("Warm".into()),
        reason: None,
        meanwhile: None,
    };
    let asked: i64 = ask(&s, &a, Op::Ask(question)).await;
    // Work that only the owner can accept.
    change(
        &s,
        "INSERT INTO who_checks(team_id, issues) SELECT id, 'owner' FROM teams",
    );
    let _: ClaimReply = ask(&s, &a, claim(&ids[2])).await;
    let done = Op::Done {
        id: ids[2].clone(),
        text: "Built it.".into(),
        had: None,
    };
    let _: Outcome = ask(&s, &a, done).await;

    let numbers = async || -> Numbers { ask(&s, &window, Op::Window(WindowOp::Numbers)).await };
    let page = async |filter, before, limit| -> InboxPage {
        let inbox = WindowOp::Inbox {
            filter,
            before,
            limit,
        };
        ask(&s, &window, Op::Window(inbox)).await
    };
    let two = Numbers {
        triage: 0,
        waiting: 2,
        unread: 2,
    };
    assert_eq!(numbers().await, two);
    let waiting: Waiting = ask(&s, &window, Op::Window(WindowOp::Waiting)).await;
    assert_eq!(waiting.numbers, two);
    let [question] = waiting.asks.as_slice() else {
        panic!("{:?}", waiting.asks);
    };
    assert_eq!(
        (question.id, &*question.choices[0], question.closed_itself),
        (asked, "Warm\nIt is a bedroom.", false)
    );
    let checks: Vec<&str> = waiting.checks.iter().map(|issue| &*issue.id).collect();
    assert_eq!(checks, [&*ids[2]]);

    // Only what happened, the newest first, and the next ones from there.
    let first = page(InboxFilter::Happened, None, 1).await;
    assert_eq!((first.numbers, first.at), (two, waiting.at));
    let [line] = first.lines.as_slice() else {
        panic!("{:?}", first.lines);
    };
    let said = (line.kind, line.issue.as_deref(), line.by.as_deref());
    assert_eq!(said, (InboxKind::Stuck, Some(&*ids[1]), Some("agent-a")));
    assert_eq!(line.text.as_deref(), Some("No key."));
    let next = page(InboxFilter::Happened, Some(line.id), 10).await;
    let texts: Vec<Option<&str>> = next.lines.iter().map(|l| l.text.as_deref()).collect();
    assert_eq!(texts, [Some("The import stops.")]);
    let all = page(InboxFilter::Everything, None, 10).await;
    let kinds: Vec<InboxKind> = all.lines.iter().map(|line| line.kind).collect();
    assert_eq!(
        kinds,
        [
            InboxKind::NeedsYourCheck,
            InboxKind::Asked,
            InboxKind::Stuck,
            InboxKind::Stuck
        ]
    );

    // Read, by the window with the owner's hand. An agent can't.
    let read = |which| Op::Owner(OwnerOp::MarkRead(which));
    let page_at = first.at;
    assert_eq!(
        refused(&s, &a, read(ReadLines::All { page_at })).await,
        "403"
    );
    let these = ReadLines::These {
        lines: vec![line.id],
        page_at,
    };
    let marked: u32 = ask(&s, &window, read(these)).await;
    assert_eq!(marked, 1);
    let marked: u32 = ask(&s, &window, read(ReadLines::All { page_at })).await;
    assert_eq!(marked, 1);
    let none = Numbers {
        triage: 0,
        waiting: 2,
        unread: 0,
    };
    assert_eq!(numbers().await, none);
    let since = WindowOp::ChangesSince { at: waiting.at };
    let changes: Changes = ask(&s, &window, Op::Window(since)).await;
    assert_eq!(changes.parts, [Part::Inbox]);

    // Which kinds make a notice on the Mac, as the owner chose.
    let kinds =
        async || -> Vec<InboxKind> { ask(&s, &window, Op::Window(WindowOp::MacNotices)).await };
    assert!(kinds().await.contains(&InboxKind::Stuck));
    for (kind, on) in [("stuck", false), ("finished", true)] {
        let set = WindowOp::SetPref {
            key: format!("mac_notices.{kind}"),
            value: json!(on),
        };
        let _: Value = ask(&s, &window, Op::Window(set)).await;
    }
    assert_eq!(
        kinds().await,
        [
            InboxKind::Asked,
            InboxKind::NeedsYourCheck,
            InboxKind::FromNonlinear,
            InboxKind::NewFolder,
            InboxKind::Finished
        ]
    );

    let rule = common::window_ops::automation("Welcome");
    let team = rule.team.clone();
    let trial: nonlinear_wire::AutomationTrial = ask(
        &s,
        &window,
        Op::Window(WindowOp::TryAutomation(rule.clone())),
    )
    .await;
    assert_eq!(trial.changed.len(), ids.len());
    let save = |from, to| {
        Op::Owner(OwnerOp::SaveAutomation {
            from,
            to,
            before: None,
        })
    };
    let saved: nonlinear_wire::SavedAutomation = ask(&s, &window, save(None, rule.clone())).await;
    let list = async || -> Vec<nonlinear_wire::Automation> {
        ask(&s, &a, Op::Automations { team: team.clone() }).await
    };
    let found = list().await.remove(0);
    assert_eq!(
        found,
        nonlinear_wire::Automation {
            id: saved.id,
            ..rule
        }
    );
    let mut another = plain("Another");
    another.team = Some(team.clone());
    let id = create(&s, another).await;
    let runs: Vec<nonlinear_wire::AutomationRun> = ask(
        &s,
        &window,
        Op::Window(WindowOp::AutomationRuns { team: team.clone() }),
    )
    .await;
    assert_eq!(runs[0].issue.as_ref(), Some(&id));
    let _: Vec<i64> = ask(
        &s,
        &window,
        Op::Owner(OwnerOp::UndoAutomation {
            anyway: None,
            rule: saved.id,
            events: vec![runs[0].event],
        }),
    )
    .await;
    assert!(s.store.view_issue(&id).unwrap().comments.is_empty());
    let mut daily = found.clone();
    daily.then.clear();
    daily.when = nonlinear_wire::When::Clock(nonlinear_wire::Schedule {
        template: 1,
        every: nonlinear_wire::Frequency::Day,
        first_on: None,
        due_after_days: None,
        turns: Vec::new(),
        wait: false,
        at: "09:00".into(),
    });
    let _: nonlinear_wire::SavedAutomation = ask(&s, &window, save(Some(found), daily)).await;
    let at = list().await[0].next_at.unwrap();
    let _: () = ask(
        &s,
        &window,
        Op::Owner(OwnerOp::SkipAutomation { rule: saved.id, at }),
    )
    .await;
    assert!(list().await[0].next_at.unwrap() > at);
}

#[tokio::test]
async fn what_the_window_asks_of_the_mac() {
    let (s, window, desk) = with_a_window(CopyKind::Practice {
        since: 1234,
        filled: nonlinear_wire::PracticeFrom::Linear,
    });
    for op in [
        WindowOp::AskLinearKey,
        WindowOp::LinearKey,
        WindowOp::ForgetLinearKey,
    ]
    .into_iter()
    .chain(common::window_ops::company_key_ops("word"))
    {
        s.call(&window, json!({"window":op})).await.refused(403);
    }
    assert!(desk.asked().is_empty());
    let (s, window, desk) = with_a_window(CopyKind::Test);
    let chooses = |folder: &Path| {
        desk.prepare(Answers {
            folder: Some(folder.into()),
            at_login: true,
            ..Answers::default()
        });
    };
    let id: String = ask(&s, &window, file(plain("one"), true, &[])).await;
    for words in ["the first", "the second"] {
        let (sha, _) = s.store.save_blob(&owner_ctx(), words.as_bytes()).unwrap();
        s.store.attach(&owner_ctx(), &id, "a.txt", &sha).unwrap();
    }
    let asks = async |op: WindowOp| {
        let answer: Value = ask(&s, &window, Op::Window(op)).await;
        (answer, desk.asked().pop().unwrap())
    };

    let notes = tempfile::Builder::new()
        .prefix("test-")
        .tempdir_in("/tmp")
        .unwrap();
    chooses(notes.path());
    let (answer, _) = asks(WindowOp::PickDocsFolder { replace: None }).await;
    let choice: nonlinear_wire::DocsChoice = serde_json::from_value(answer).unwrap();
    let id: i64 = ask(
        &s,
        &window,
        Op::Window(WindowOp::AddDocsFolder {
            pick: choice.pick,
            project: None,
            agents: false,
            agent_write: false,
            write: false,
            hidden: false,
        }),
    )
    .await;
    desk.prepare(Answers {
        yes: true,
        ..Default::default()
    });
    let _: i64 = ask(
        &s,
        &window,
        Op::Window(WindowOp::ChangeDocsFolder {
            from: 0,
            pick: None,
            id,
            project: None,
            agents: true,
            agent_write: false,
            write: false,
            hidden: true,
        }),
    )
    .await;
    let (_, asked) = asks(WindowOp::ShowDocsItem {
        id,
        path: String::new(),
        open_in: false,
    })
    .await;
    assert!(matches!(asked, AskedOfMac::ShowInFinder { .. }));
    let _: Vec<nonlinear_wire::DocsPlace> = ask(&s, &window, Op::Folders).await;
    let _: nonlinear_wire::DocsRead = ask(
        &s,
        &window,
        Op::Folder {
            name: choice.name,
            path: String::new(),
            offset: 0,
        },
    )
    .await;
    let _: nonlinear_wire::DocsRead = ask(
        &s,
        &window,
        Op::Window(WindowOp::ReadDocsFolder {
            visible: vec![],
            id,
            path: String::new(),
            words: String::new(),
            offset: 0,
            known: None,
            reveal: false,
        }),
    )
    .await;

    let folder = s.folder("chosen");
    chooses(&folder);
    let why = "Where to?".to_owned();
    let (answer, asked) = asks(WindowOp::PickFolder { why: why.clone() }).await;
    assert_eq!(answer, json!(folder));
    assert_eq!(asked, AskedOfMac::PickFolder { why });

    // Never overwrite another page, even on a case-insensitive disk.
    let long = "a".repeat(300);
    for name in ["One/Two", "one:two", &long] {
        s.store
            .new_page(
                &owner_ctx(),
                &nonlinear_wire::NewPage {
                    name: name.into(),
                    text: format!("{name}\r\n"),
                    ..Default::default()
                },
            )
            .unwrap();
    }
    let (answer, _) = asks(WindowOp::ExportPages { page: None }).await;
    let out = Path::new(answer.as_str().unwrap());
    assert_eq!(fs::read_dir(out).unwrap().count(), 3);
    assert_eq!(
        fs::read_to_string(out.join("One-Two.md")).unwrap(),
        "One/Two\r\n"
    );
    assert_eq!(
        fs::read_to_string(out.join("one-two 2.md")).unwrap(),
        "one:two\r\n"
    );

    // Which version it is shows in what is in the copy.
    for (version, words) in [(None, "the second"), (Some(1), "the first")] {
        // Each into a folder of its own, because nothing is written over.
        let folder = s.folder(words);
        chooses(&folder);
        let (answer, asked) = asks(WindowOp::SaveAs {
            id: 1,
            version,
            as_it_is: false,
        })
        .await;
        assert_eq!(answer, json!(folder.join("a.txt")));
        assert!(matches!(asked, AskedOfMac::SaveAs { name, .. } if name == "a.txt"));
        assert_eq!(fs::read_to_string(folder.join("a.txt")).unwrap(), words);
        let (answer, asked) = asks(WindowOp::OpenFile {
            id: 1,
            version,
            as_it_is: false,
        })
        .await;
        let AskedOfMac::OpenFile { path } = asked else {
            panic!("{asked:?}");
        };
        assert_eq!(answer, Value::Null);
        assert_eq!(fs::read_to_string(path).unwrap(), words);
        let (answer, asked) = asks(WindowOp::ShowInFinder {
            id: 1,
            version,
            as_it_is: false,
        })
        .await;
        let AskedOfMac::ShowInFinder { path } = asked else {
            panic!("{asked:?}");
        };
        assert_eq!(answer, Value::Null);
        assert_eq!(fs::read_to_string(path).unwrap(), words);
    }

    // Something that the window made itself hangs on nothing, and is saved in the same way.
    let sha = s.store.save_blob(&owner_ctx(), &b"drawn"[..]).unwrap().0;
    let folder = s.folder("made");
    chooses(&folder);
    let name = "Sketch.png".to_owned();
    let (answer, _) = asks(WindowOp::SaveMade { sha, name }).await;
    assert_eq!(answer, json!(folder.join("Sketch.png")));
    assert_eq!(fs::read(folder.join("Sketch.png")).unwrap(), b"drawn");

    let url = "https://example.com/a?b#c".to_owned();
    let (answer, asked) = asks(WindowOp::OpenLink { url: url.clone() }).await;
    assert_eq!((answer, asked), (Value::Null, AskedOfMac::OpenLink { url }));
    let quick = nonlinear_wire::Quick::Show;
    assert_eq!(
        asks(WindowOp::Quick(quick.clone())).await,
        (json!("done"), AskedOfMac::Quick(quick))
    );
    let address = "/issues/TST-1?a=b#c".to_owned();
    let op = WindowOp::NewWindow {
        address: address.clone(),
    };
    let expected = AskedOfMac::NewWindow { address };
    assert_eq!(asks(op).await, (Value::Null, expected));
    let codex = SignInTo::Ai {
        program: AiProgram::Codex,
        account: None,
    };
    for to in [codex, SignInTo::GitHub] {
        let expected = AskedOfMac::SignIn { to, folder: None };
        assert_eq!(asks(WindowOp::SignIn { to }).await, (Value::Null, expected));
    }
    for (on, now) in [(None, true), (Some(false), false), (None, false)] {
        let expected = (json!(now), AskedOfMac::AtLogin { on });
        assert_eq!(asks(WindowOp::AtLogin { on }).await, expected);
    }
    for says in [
        MacShows::Allowed,
        MacShows::Unasked,
        MacShows::Off,
        MacShows::Unable,
    ] {
        desk.prepare(Answers {
            mac_shows: says,
            ..Answers::default()
        });
        for (op, asked) in [
            (WindowOp::MacShows, AskedOfMac::MacShows),
            (WindowOp::AskForNotices, AskedOfMac::AskForNotices),
        ] {
            let ok = ask::<MacShows>(&s, &window, Op::Window(op)).await;
            assert_eq!((ok, desk.asked().pop().unwrap()), (says, asked));
        }
    }
    let expected = (Value::Null, AskedOfMac::OpenNoticeSettings);
    assert_eq!(asks(WindowOp::OpenNoticeSettings).await, expected);

    let (s, window, desk) = with_a_window(CopyKind::Everyday);
    // Looking like the everyday window doesn't make a test folder the owner's.
    desk.type_secret(nonlinear_server::Secret::new(b"invented".to_vec()));
    let why = s
        .call(&window, json!({"window":"ask_linear_key"}))
        .await
        .refused(400);
    assert!(why.contains("test copy"));
    assert_eq!(desk.asked(), [AskedOfMac::AskSecret]);
    desk.prepare(Answers {
        yes: true,
        ..Answers::default()
    });
    for (op, linked) in [
        (WindowOp::NonLink, false),
        (WindowOp::LinkNon, true),
        (WindowOp::NonLink, true),
    ] {
        let make = op == WindowOp::LinkNon;
        let link: nonlinear_wire::NonLink = ask(&s, &window, Op::Window(op)).await;
        assert_eq!(link.linked, linked);
        assert_eq!(desk.asked().pop(), Some(AskedOfMac::NonLink { make }));
    }
}

#[tokio::test]
async fn a_pasted_list() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let make = Op::CreateMany {
        issues: vec![plain("First"), plain("Part")],
        under: vec![None, Some(0)],
        anyway: false,
    };
    let request = Uuid::new_v4();
    let answer = s
        .repeat(&window, request, serde_json::to_value(&make).unwrap())
        .await;
    let ids: Vec<String> = serde_json::from_value(answer.ok()).unwrap();
    assert_eq!(ids, ["TST-1", "TST-2"]);
    let made: Vec<MadeIssue> = ask(
        &s,
        &window,
        Op::Window(WindowOp::MadeBy {
            requests: vec![request],
        }),
    )
    .await;
    assert!(made.iter().all(|one| one.now == MadeNow::There));
    assert_eq!(made.into_iter().map(|one| one.id).collect::<Vec<_>>(), ids);
    assert_eq!(
        s.store.view_issue(&ids[1]).unwrap().parent.as_ref(),
        Some(&ids[0])
    );
    let list = WindowOp::ReadList {
        team: "TST".into(),
        text: "- First\n  - [x] Part".into(),
    };
    let lines: Value = ask(&s, &window, Op::Window(list)).await;
    assert_eq!(lines[0]["duplicates"], json!(["TST-1"]));
    assert_eq!(lines[1]["line"]["under"], 0);
    assert_eq!(lines[1]["line"]["ticked"], true);
    // What a template did stands beside the IDs, so a `non` from before reads them as ever.
    let a = s.agent("agent-a").await;
    let form = nonlinear_wire::IssueTemplate {
        team: Some("TST".into()),
        name: "Bug".into(),
        shape: nonlinear_wire::IssueShape {
            default_for: nonlinear_wire::DefaultFor::Agents,
            ..Default::default()
        },
        ..Default::default()
    };
    let form = s.store.save_template(&owner_ctx(), None, &form).unwrap();
    let list = json!({ "create_many": { "issues": [{ "title": "Third" }], "under": [null] } });
    let answer = s.call(&a, list).await;
    assert_eq!(answer.body["ok"], json!(["TST-3"]), "{}", answer.body);
    assert_eq!(answer.body["filed"][0]["template"], form.id);
}
#[tokio::test]
async fn what_the_screens_read() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let agent = s.agent("agent-a").await;
    let mut ids = Vec::new();
    let owner_looks = vec!["I want to see it".to_owned()];
    for (title, labels) in [
        ("Fix the login page", Vec::new()),
        ("Fix the login page on phones", owner_looks),
    ] {
        let issue = NewIssue {
            labels,
            ..plain(title)
        };
        let anyway = true;
        let create = Op::Create {
            issue: Box::new(issue),
            anyway,
            blocked_by: Vec::new(),
        };
        let id: String = ask(&s, &window, create).await;
        ids.push(id);
    }

    // What a new issue would likely be a copy of, without its own parent.
    let alike = async |title: &str, parent: Option<&str>| -> Vec<String> {
        let op = WindowOp::Alike {
            team: "TST".into(),
            title: title.into(),
            parent: parent.map(str::to_owned),
        };
        let rows: Vec<IssueRow> = ask(&s, &window, Op::Window(op)).await;
        rows.into_iter().map(|row| row.id).collect()
    };
    assert_eq!(alike("Fix the login page", None).await, ids);
    assert_eq!(alike("Fix the login page", Some(&ids[0])).await, ids[1..]);
    assert_eq!(alike("Water the plants", None).await, [""; 0]);

    // How long somebody has worked on it.
    let spent = async || -> Spent {
        let id = ids[0].clone();
        ask(&s, &window, Op::Window(WindowOp::TimeSpent { id })).await
    };
    let nothing = Spent {
        ms: 0,
        counting: false,
    };
    assert_eq!(spent().await, nothing);
    let op = WindowOp::InStatuses { id: ids[0].clone() };
    let visits: Vec<(i64, i64)> = ask(&s, &window, Op::Window(op)).await;
    assert_eq!(visits, s.store.in_statuses(&ids[0]).unwrap());
    let _: ClaimReply = ask(&s, &agent, claim(&ids[0])).await;
    s.clock.advance(60_000);
    let now = Spent {
        ms: 60_000,
        counting: true,
    };
    assert_eq!(spent().await, now);

    // The whole issue as a text to copy.
    let id = ids[0].clone();
    let text: String = ask(&s, &window, Op::Window(WindowOp::AsText { id })).await;
    let expected = format!(
        "{}: In progress. \"agent-a\" has held the claim since ",
        ids[0]
    );
    assert!(text.starts_with(&expected), "{text}");
    assert!(text.contains("\n> Fix the login page\n"), "{text}");

    // How many issues each status and each label of a team has, and which labels mean something.
    let look = |team: &str| Op::Window(WindowOp::InSettings { team: team.into() });
    let basics: Basics = ask(&s, &window, Op::Window(WindowOp::Basics)).await;
    let status = |name: &str| -> i64 {
        let statuses = &basics.teams[0].statuses;
        statuses.iter().find(|one| one.name == name).unwrap().id
    };
    let mut statuses = [(status("To do"), 1), (status("In progress"), 1)];
    statuses.sort_unstable();
    let label = basics.labels[0].id;
    let has = |(id, issues)| HowMany { id, issues };
    let mut there: InSettings = ask(&s, &window, look("TST")).await;
    there.statuses.sort_unstable_by_key(|one| one.id);
    assert_eq!(there.statuses, statuses.map(has));
    assert_eq!(there.labels, [has((label, 1))]);
    assert_eq!(there.owner_checks, [label]);
    let why = s
        .call(&window, serde_json::to_value(look("NIX")).unwrap())
        .await;
    assert!(why.refused(404).contains("NIX"));

    // The shared brain of a project, a page at a time.
    let project = OwnerOp::AddProject(NewProject {
        team: "TST".into(),
        name: "A project".into(),
        goal: String::new(),
        color: None,
        state: None,
        priority: 0,
        lead: None,
        starts_on: None,
        due_on: None,
    });
    let project: i64 = ask(&s, &window, Op::Owner(project)).await;
    let mut facts = Vec::new();
    for (text, project) in [("Be kind.", Some(project)), ("Be honest.", None)] {
        let learn = Op::Learn {
            kind: "rule".into(),
            text: text.into(),
            source: Some("The owner said so.".into()),
            project,
        };
        let fact: i64 = ask(&s, &window, learn).await;
        facts.push(fact);
    }
    let brain = async |project: Option<i64>, before: Option<i64>, limit: u32| -> BrainPage {
        let op = WindowOp::Brain {
            project,
            before,
            limit,
        };
        ask(&s, &window, Op::Window(op)).await
    };
    let page = brain(Some(project), None, 10).await;
    assert!(!page.more);
    let lines = page.lines;
    let texts: Vec<&str> = lines.iter().map(|line| line.text.as_str()).collect();
    assert_eq!(texts, ["Be honest.", "Be kind."]);
    assert_eq!(lines[1].project, Some(project));
    assert_eq!(lines[1].source.as_deref(), Some("The owner said so."));
    // A page says whether there are older lines, and those come with `before`.
    let first = brain(Some(project), None, 1).await;
    assert_eq!((&first.lines[..], first.more), (&lines[..1], true));
    let rest = brain(Some(project), Some(facts[1]), 10).await;
    assert_eq!((&rest.lines[..], rest.more), (&lines[1..], false));
    assert_eq!(brain(None, None, 10).await.lines, lines);

    // Nobody but the window may ask any of these: not an agent, and not a key that only looks.
    let id = || ids[0].clone();
    let only_the_windows = [
        WindowOp::HistoryTexts { event: 1 },
        WindowOp::ReadList {
            team: "TST".into(),
            text: "One".into(),
        },
        WindowOp::Brain {
            project: None,
            before: None,
            limit: 10,
        },
        WindowOp::Alike {
            team: "TST".into(),
            title: "Fix the login page".into(),
            parent: None,
        },
        WindowOp::MadeBy {
            requests: vec![Uuid::new_v4()],
        },
        WindowOp::InStatuses { id: id() },
        WindowOp::TimeSpent { id: id() },
        WindowOp::AsText { id: id() },
        WindowOp::InSettings { team: "TST".into() },
        WindowOp::History {
            issue: None,
            before: None,
            limit: 10,
            by: HistoryBy::Agents,
        },
    ];
    for op in only_the_windows {
        let op = serde_json::to_value(Op::Window(op)).unwrap();
        for who in [&agent, &s.reader()] {
            let why = s.call(who, op.clone()).await.refused(403);
            let only = "Only Nonlinear's own window can do this.";
            assert!(why.starts_with(only), "{op}: {why}");
        }
    }
}

/// On a real port, because the copy of the backup is shown by a server of its own.
#[test]
fn a_backup_that_is_looked_into() {
    use common::open::{Sender, open, until};
    let s = open();
    let id = s.issue("one");
    s.attach(&id, "a.txt", b"in a file");
    s.clock.advance(61_000);
    let snapshot = s.store.back_up().unwrap();
    let asks = |sender: &Sender, op: WindowOp| {
        let op = serde_json::to_value(Op::Window(op)).unwrap();
        sender.call(&op).ok()
    };
    let everyday = Sender {
        port: s.port,
        key: &s.key,
        is_page: true,
    };

    let backup = snapshot.dir.clone();
    let opened = asks(&everyday, WindowOp::LookInside { backup });
    assert_eq!(opened, Value::Null);
    let copy = s.desk.windows_of_copies().pop().unwrap();
    let (port, of) = (copy.port, snapshot.at);
    assert_eq!(s.desk.asked(), [AskedOfMac::LookInside { port, of }]);

    let page = Sender::page_of(&copy);
    let folder = {
        let above = s.store.dir().parent().unwrap();
        let mut beside = fs::read_dir(above).unwrap();
        let folder = beside.find(|entry| entry.as_ref().unwrap().path() != s.store.dir());
        folder.unwrap().unwrap().path()
    };
    fs::create_dir(folder.join("copies")).unwrap();
    fs::write(folder.join("copies/mine.txt"), "the owner's").unwrap();
    let kept: KeptCopies = serde_json::from_value(asks(&page, WindowOp::KeptInCopies)).unwrap();
    let expected = KeptCopies {
        folder: folder.join("copies"),
        files: 1,
        others: 0,
    };
    assert_eq!(kept, expected);
    assert_eq!(asks(&page, WindowOp::ShowKeptCopies), Value::Null);
    assert_eq!(
        s.desk.asked().pop(),
        Some(AskedOfMac::ShowInFinder { path: kept.folder })
    );

    assert_eq!(asks(&page, WindowOp::AskToGoBack), Value::Null);
    let address = format!("{GO_BACK_PAGE}{of}");
    assert_eq!(
        s.desk.asked().pop(),
        Some(AskedOfMac::NewWindow { address })
    );

    assert_eq!(asks(&page, WindowOp::CloseCopy), Value::Null);
    until("the Mac to be asked", || {
        s.desk.asked().pop() == Some(AskedOfMac::CloseCopy { port })
    });
    until("the copy to go", || !folder.join("nonlinear.db").exists());
    assert_eq!(
        fs::read(folder.join("copies/mine.txt")).unwrap(),
        b"the owner's"
    );
}

/// On a real port, as above, so that both are sent in the same way.
#[test]
fn the_backups_and_going_back_to_one() {
    use common::open::{Sender, open};
    let s = open();
    s.issue("one");
    s.clock.advance(61_000);
    let snapshot = s.store.back_up().unwrap();
    s.issue("two");
    let everyday = Sender {
        port: s.port,
        key: &s.key,
        is_page: true,
    };
    let asks = |op: WindowOp| {
        let op = serde_json::to_value(Op::Window(op)).unwrap();
        everyday.call(&op).ok()
    };

    let view: BackupsView = serde_json::from_value(asks(WindowOp::Backups)).unwrap();
    assert!(view.snapshots.contains(&snapshot), "{view:?}");
    assert!(view.bytes >= snapshot.bytes);
    assert_eq!(
        (&view.failed, &view.second, &view.leftover),
        (&None, &None, &None)
    );
    assert_eq!(view.cloud, Cloud::Unknown);
    assert!(!view.is_running && !view.is_looked_into);

    let folder = s.store.dir().parent().unwrap().join("second");
    fs::create_dir(&folder).unwrap();
    let look = WindowOp::LookAtFolder {
        folder: folder.clone(),
    };
    let place: SecondPlace = serde_json::from_value(asks(look)).unwrap();
    // A temporary folder on an external disk is named after that disk.
    let disk = folder
        .strip_prefix("/Volumes")
        .ok()
        .and_then(|path| path.iter().next());
    let (kind, name) = match disk {
        Some(disk) => (PlaceKind::Disk, disk.to_string_lossy().into_owned()),
        None => (PlaceKind::Folder, "second".into()),
    };
    let expected = SecondPlace {
        kind,
        name,
        folder,
        last_copy: None,
        state: PlaceState::SameDisk,
        why: None,
    };
    assert_eq!(place, expected);

    assert_eq!(asks(WindowOp::ShowBackups), Value::Null);
    let path = s.store.dir().join("backups");
    assert_eq!(
        s.desk.asked().pop(),
        Some(AskedOfMac::ShowInFinder { path })
    );

    let backup = snapshot.dir.clone();
    let before = asks(WindowOp::BeforeGoingBack { backup });
    let before: BeforeGoingBack = serde_json::from_value(before).unwrap();
    assert_eq!(before.to, snapshot.at);
    let since = Since::Counted {
        issues: 1,
        comments: 0,
        chat_messages: 0,
        others: 0,
    };
    assert_eq!((before.since, before.working), (since, Some(0)));
    assert!(
        before.kept_as.starts_with("Nonlinear before "),
        "{before:?}"
    );

    // What a hard stop leaves when everything was ready.
    drop(s.store.get_ready_to_go_back(&snapshot.dir).unwrap());
    let view: BackupsView = serde_json::from_value(asks(WindowOp::Backups)).unwrap();
    let left = view.leftover.expect("what was prepared");
    assert!(
        left.bytes >= snapshot.bytes && left.at >= snapshot.at,
        "{left:?}"
    );
    assert_eq!(left.many, 1);
    // Nonlinear never went back here, so there is no folder from before, and none is shown.
    assert_eq!(view.before, []);
    let name = "Nonlinear before".to_owned();
    let show = serde_json::to_value(Op::Window(WindowOp::ShowFromBefore { name })).unwrap();
    let none = everyday.call(&show).refused(404);
    assert!(
        none.starts_with("Nonlinear didn't keep that folder"),
        "{none}"
    );
    assert_eq!(asks(WindowOp::TakeAwayLeftover), json!(0));

    let backup = snapshot.dir.clone();
    assert_eq!(asks(WindowOp::GoBack { backup }), Value::Null);
    let (to, kept_as) = (snapshot.at, before.kept_as);
    assert_eq!(
        s.desk.asked().pop(),
        Some(AskedOfMac::GoBack { to, kept_as })
    );
    s.desk.ready_to_go_back().expect("it is ready").give_up();
}

/// With a program that is asked: `github.rs`. Here nobody asks one.
#[tokio::test]
async fn what_is_linked_to_github() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let link = Edit {
        what: What::Team("TST".into()),
        changes: vec![Change {
            field: Field::Repos,
            from: json!([]),
            to: json!(["b/a", "a/b"]),
        }],
    };
    let _: Value = ask(&s, &window, Op::Edit(vec![link])).await;
    let now: GitHubNow = ask(&s, &window, Op::Window(WindowOp::GitHub)).await;
    assert_eq!(now.gh, GhState::Off);
    let names: Vec<_> = now.repos.iter().map(|repo| &*repo.name).collect();
    assert_eq!(names, ["a/b", "b/a"]);
    let choices: Vec<RepoChoice> = ask(&s, &window, Op::Window(WindowOp::ReposToChoose)).await;
    assert_eq!(choices, []);
    let trees: Vec<nonlinear_wire::Worktree> =
        ask(&s, &window, Op::Window(WindowOp::Worktrees)).await;
    assert!(trees.is_empty());
    let work: nonlinear_wire::GitWork = ask(
        &s,
        &window,
        Op::Window(WindowOp::GitWork {
            team: "TST".into(),
            page: None,
        }),
    )
    .await;
    assert!(work.repos.is_empty());
    let id = create(&s, plain("An issue")).await;
    let page: nonlinear_wire::ReviewPage = ask(&s, &window, Op::Reviews { id: id.clone() }).await;
    assert_eq!(page.required, 0);
    refused(
        &s,
        &window,
        Op::Review {
            id: id.clone(),
            change: nonlinear_wire::ReviewAction::Stop { revision: 0 },
        },
    )
    .await;
    let conflicts: Vec<nonlinear_wire::SharedWork> = ask(
        &s,
        &window,
        Op::Window(WindowOp::SharedWork { issue: id.clone() }),
    )
    .await;
    assert!(conflicts.is_empty());
    let place: Option<nonlinear_wire::StartPlace> = ask(
        &s,
        &window,
        Op::Window(WindowOp::WhereItWouldStart { issue: id }),
    )
    .await;
    assert_eq!(place, None);
    let mut rules = work.rules.clone();
    rules.who = nonlinear_wire::MergeWho::AfterYes;
    let events: Vec<i64> = ask(
        &s,
        &window,
        Op::Owner(OwnerOp::MergeRules {
            team: "TST".into(),
            from: work.rules,
            rules,
        }),
    )
    .await;
    assert_eq!(events.len(), 1);
}

/// What is in these is tried in `tests/counting.rs`.
#[tokio::test]
async fn what_was_used_and_what_was_done() {
    let desk = Arc::new(StandIn::default());
    let window = Window::new(desk, CopyKind::Test).unwrap();
    let key = window.key.clone();
    let (dir, clock) = (TempDir::new().unwrap(), Arc::new(TestClock::new()));
    let home = dir.path().join("home");
    let places = places(&home);
    // Only folders that are there are named.
    fs::create_dir_all(home.join(".claude/projects")).unwrap();
    let s = Server::on(dir, clock.clone(), clock, |settings| {
        settings.window = Some(window);
        settings.places = Some(places);
    });
    let window = Agent { key, ..s.owner() };
    let agent = s.agent("agent-a").await;
    let id = create(&s, plain("Dye the wool")).await;

    let plans: Vec<AccountLimits> = ask(&s, &window, Op::Window(WindowOp::Limits)).await;
    let accounts: Accounts = ask(&s, &window, Op::Window(WindowOp::Accounts)).await;
    let ids: Vec<_> = accounts
        .accounts
        .iter()
        .map(|one| (one.id, one.program))
        .collect();
    let same: Vec<_> = plans.iter().map(|one| (one.account, one.program)).collect();
    assert_eq!(same, ids);
    assert!(plans.iter().all(|one| one.known.is_none()));

    let folders: Vec<SessionFolder> = ask(&s, &window, Op::Window(WindowOp::SessionFolders)).await;
    assert_eq!(folders[0].program, "Claude");
    assert_eq!(folders[0].folder, "~/.claude/projects");

    let tokens = async |days: Option<u32>| -> Tokens {
        ask(
            &s,
            &window,
            Op::Window(WindowOp::Tokens {
                days,
                range: None,
                issues: None,
            }),
        )
        .await
    };
    for on in [true, false] {
        let () = ask(&s, &window, Op::Window(WindowOp::CountTokens { on })).await;
        assert_eq!(tokens(None).await.is_counting, on);
    }
    assert_eq!(tokens(Some(7)).await.days.len(), 7);
    assert_eq!(tokens(Some(30)).await.days.len(), 30);

    let work = async |days: Option<u32>| -> WorkStats {
        ask(&s, &window, Op::Window(WindowOp::WorkStats { days })).await
    };
    let week = work(Some(7)).await;
    assert_eq!((week.days.len(), &week.opened.issues), (7, &vec![id]));
    assert_eq!(work(None).await.days.len(), 1);

    // Nobody but the window may ask any of these: not an agent, and not a key that only looks.
    let only_the_windows = [
        WindowOp::Limits,
        WindowOp::RefreshLimits,
        WindowOp::Tokens {
            days: Some(7),
            range: None,
            issues: None,
        },
        WindowOp::SessionFolders,
        WindowOp::CountTokens { on: true },
        WindowOp::WorkStats { days: Some(7) },
    ];
    for op in only_the_windows {
        let op = serde_json::to_value(Op::Window(op)).unwrap();
        for who in [&agent, &s.reader()] {
            let why = s.call(who, op.clone()).await.refused(403);
            let only = "Only Nonlinear's own window can do this.";
            assert!(why.starts_with(only), "{op}: {why}");
        }
    }
    assert!(!s.store.counts_tokens().unwrap());
}

fn with_programs() -> (Server, Agent, PathBuf) {
    let desk = Arc::new(StandIn::default());
    let window = Window::new(desk, CopyKind::Test).unwrap();
    let key = window.key.clone();
    let (dir, clock) = (TempDir::new().unwrap(), Arc::new(TestClock::new()));
    let home = dir.path().join("home");
    let places = places(&home);
    let s = Server::on(dir, clock.clone(), clock, |settings| {
        settings.window = Some(window);
        settings.places = Some(places);
    });
    let window = Agent { key, ..s.owner() };
    (s, window, home)
}

#[tokio::test]
async fn a_task_is_private_and_a_late_start_cant_bring_it_back() {
    let (s, window, home) = with_programs();
    let issue = s.issue("one").await;
    let a = s.agent("agent-a").await.run("run-1");
    let b = s.agent("agent-b").await.run("run-1");
    let say = async |who: &Agent, op: Value| {
        let mut place = who.place();
        place["program"] = json!("claude");
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
        s.post(&who.key, serde_json::to_vec(&call).unwrap())
            .await
            .ok()
    };
    say(&a, json!({"run":{"started":"new"}})).await;
    say(&a, json!({"claim":{"id": issue}})).await;
    let began = json!(Op::Runs(nonlinear_wire::RunsSaid::Began(
        nonlinear_wire::HookTask {
            id: "123".into(),
            what: Some("Read".into()),
            ..Default::default()
        }
    )));
    let end = json!({"runs":{"ended":{"id":"other"}}});
    let before: i64 = s.one("SELECT count(*) FROM events");
    assert_eq!(say(&b, began.clone()).await, false);
    assert_eq!(say(&a, began.clone()).await, true);
    say(&a, end).await;
    say(&a, json!({"runs":{"began":{"id":"other"}}})).await;
    let counts: Vec<nonlinear_wire::RunningCount> =
        ask(&s, &window, Op::Window(WindowOp::RunningCounts)).await;
    assert_eq!(counts[0].live, 1);
    let list = json!(Op::Window(WindowOp::Running(
        nonlinear_wire::RunningFor::Issue(issue)
    )));
    let lines = async || s.call(&window, list.clone()).await.ok()["lines"].clone();
    let shown = lines().await;
    assert_eq!(shown.as_array().unwrap().len(), 1, "{shown}");
    let id = shown[0]["id"].as_str().unwrap().to_string();
    let show = json!(Op::Window(WindowOp::RunningText { id: id.clone() }));
    let stop = json!(Op::Window(WindowOp::StopRunning { id }));
    for op in [list.clone(), show.clone(), stop.clone()] {
        s.call(&b, op).await.refused(403);
    }
    s.call(&window, stop).await.refused(400);
    let folder = home.join(".claude/projects/a/run-1/subagents");
    fs::create_dir_all(&folder).unwrap();
    let elsewhere = s.dir.path().join("other");
    fs::write(
        &elsewhere,
        r#"{"type":"user","message":{"content":"private"}}"#,
    )
    .unwrap();
    std::os::unix::fs::symlink(&elsewhere, folder.join("agent-123.jsonl")).unwrap();
    assert_eq!(s.call(&window, show).await.ok()["words"], "");
    say(&a, json!({"runs":{"all":[]}})).await;
    assert_eq!(lines().await[0]["state"], "done");
    let counts: Vec<nonlinear_wire::RunningCount> =
        ask(&s, &window, Op::Window(WindowOp::RunningCounts)).await;
    assert_eq!(counts[0].helpers + counts[0].commands, 0);
    s.clock.advance(5 * 60_000);
    assert_eq!(lines().await, json!([]));
    say(&a, began).await;
    assert_eq!(lines().await, json!([]));
    assert_eq!(s.one::<i64>("SELECT count(*) FROM events"), before);
}

/// What is in these is tried in `tests/programs.rs` and `tests/hooks.rs`.
#[tokio::test]
async fn which_account_and_which_hooks() {
    let (s, window, home) = with_programs();
    let new = NewAccount {
        label: "Second".into(),
        program: AiProgram::Claude,
        own_key: true,
        usual: false,
    };
    let id: i64 = ask(&s, &window, Op::Window(WindowOp::AddAccount(new))).await;
    let accounts: Accounts = ask(&s, &window, Op::Window(WindowOp::Accounts)).await;
    let second = accounts.accounts.last().unwrap();
    assert_eq!(
        (second.id, second.label.as_str(), second.own_key),
        (Some(id), "Second", true)
    );
    assert!(accounts.asked_at <= s.store.now());

    let new = NewCrew {
        name: "agent-a".into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: Some("Second".into()),
        teams: Vec::new(),
    };
    let crew: i64 = owner(&s, OwnerOp::AddCrew(new)).await;
    let a = Agent {
        key: s.key_of("agent-a"),
        ..s.owner()
    };
    let runs_on: RunsOn = ask(&s, &a, Op::RunsOn).await;
    assert_eq!(runs_on.label.as_deref(), Some("Second"));
    assert!(runs_on.folder.unwrap().starts_with(runs_on.all.unwrap()));

    let all: Vec<CrewMember> = ask(&s, &window, Op::Window(WindowOp::Crew)).await;
    let one: CrewMember = ask(&s, &window, Op::Window(WindowOp::WorkOf { crew })).await;
    assert_eq!(all, [one]);

    let list: Vec<HookPlace> = ask(&s, &window, Op::Window(WindowOp::Hooks)).await;
    let ids: Vec<&str> = list.iter().map(|one| one.id.as_str()).collect();
    assert_eq!(ids, ["claude", "account-1"]);
    let (place, does) = ("account-1".to_owned(), HookDoes::Add);
    let look = WindowOp::HookChange {
        place: place.clone(),
        does,
    };
    let change: HookChange = ask(&s, &window, Op::Window(look)).await;
    let seen = change.seen;
    let () = ask(
        &s,
        &window,
        Op::Window(WindowOp::ChangeHooks { place, does, seen }),
    )
    .await;
    let list: Vec<HookPlace> = ask(&s, &window, Op::Window(WindowOp::Hooks)).await;
    assert!(!list[0].added && list[1].added);
    assert!(!home.join(".claude/settings.json").exists());

    // The same name on two accounts does not establish that the tools are one.
    let folder = s.store.accounts().unwrap().pop().unwrap().folder.unwrap();
    let own = nonlinear_server::Places::under(&home).accounts.join(folder);
    for (folder, command) in [(&home, "one"), (&own, "two")] {
        fs::write(
            folder.join(".claude.json"),
            json!({"mcpServers":{"clock":{"command":command}}}).to_string(),
        )
        .unwrap();
    }
    let tools = || ask::<nonlinear_wire::ToolInventory>(&s, &window, Op::Window(WindowOp::Tools));
    let before = tools().await;
    assert_eq!(before.accounts.last().unwrap().agents, ["agent-a"]);
    assert_eq!(before.rows.len(), 2);
    let change = WindowOp::SameTool {
        pair: before.questions[0].pair.clone(),
        same: Some(true),
    };
    let events: Vec<i64> = ask(&s, &window, Op::Window(change)).await;
    assert_eq!(events.len(), 1);
    assert_eq!(tools().await.rows.len(), 1);

    // Another name, another account for the agent, and then it goes.
    let second = WhichAccount {
        program: AiProgram::Claude,
        id: Some(id),
    };
    let rename = WindowOp::RenameAccount {
        account: second,
        from: "Second".into(),
        label: "Another".into(),
    };
    let events: Vec<i64> = ask(&s, &window, Op::Window(rename)).await;
    assert_eq!(events.len(), 1);
    let usual = WhichAccount { id: None, ..second };
    let to = |account| WindowOp::MoveCrew {
        crew: vec![crew],
        account,
    };
    let events: Vec<i64> = ask(&s, &window, Op::Window(to(usual))).await;
    assert_eq!(events.len(), 1);
    let _: Vec<i64> = ask(&s, &window, Op::Window(to(second))).await;
    let remove = WindowOp::RemoveAccount {
        account: second,
        moves: vec![AccountMove {
            crew,
            account: usual,
        }],
    };
    // It works with a key, so its program isn't asked. And this Mac has no Trash.
    let removed: AccountRemoved = ask(&s, &window, Op::Window(remove)).await;
    assert!(removed.left.unwrap().contains("the Mac's Trash"));
    let runs_on: RunsOn = ask(&s, &a, Op::RunsOn).await;
    assert_eq!(runs_on.label.as_deref(), Some("Claude"));
}

#[tokio::test]
async fn a_pass_from_the_same_run_waits_even_when_any_other_agent_can_check() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let a = s.agent("agent-a").await.run("one");
    let b = s.agent("agent-b").await.run("one");
    for who in [&a, &b] {
        let _: String = ask(&s, who, sign_on()).await;
    }
    let line =
        |issues: &str| json!({"project": null, "type": null, "issues": issues, "pulls": null});
    for choice in ["other_kind", "any_other"] {
        if choice == "any_other" {
            let rule = one_change(
                What::Team("TST".into()),
                Field::WhoChecks,
                line("other_kind"),
                line(choice),
            );
            assert_eq!(refused(&s, &a, rule.clone()).await, "403");
            let _: Vec<i64> = ask(&s, &window, rule).await;
        }
        let basics: Basics = ask(&s, &window, Op::Window(WindowOp::Basics)).await;
        assert_eq!(basics.teams[0].who_checks[0].issues.word(), choice);
        let id = create(&s, plain(choice)).await;
        let _: ClaimReply = ask(&s, &a, claim(&id)).await;
        let _: Outcome = ask(
            &s,
            &a,
            Op::Done {
                had: None,
                id: id.clone(),
                text: "Built.".into(),
            },
        )
        .await;
        let waiting = view(&s, &id).await;
        assert_eq!(waiting.who_checks.who.word(), choice);
        let checker = &b;
        let _: ClaimReply = ask(&s, checker, claim(&id)).await;
        let pass = Op::Check {
            had: None,
            id: id.clone(),
            pass: true,
            text: "Seen.".into(),
        };
        let got: Outcome = ask(&s, checker, pass).await;
        let expected = Outcome::NeedsCheck {
            level: "owner".into(),
        };
        assert_eq!(got, expected);
        let issue = view(&s, &id).await;
        assert!(issue.claim.is_none());
        assert_eq!(
            issue.comments.last().unwrap().check_mark.as_deref(),
            Some("from the same run as the work")
        );
    }
}

#[tokio::test]
async fn an_explicit_sign_on_counts_even_if_its_confirmation_is_lost() {
    let s = Server::new();
    let id = s.issue("One").await;
    let a = s.agent("agent-a").await;
    let _: String = ask(&s, &a, sign_on()).await;
    let give = async |move_to| {
        let () = owner(
            &s,
            OwnerOp::EndClaim {
                id: id.clone(),
                move_to,
                had: shown(&s, &id).await,
            },
        )
        .await;
    };
    give(Some(1)).await;
    let answer = s.call(&a, json!(sign_on())).await;
    assert!(answer.notice().unwrap().contains("The owner gave you"));
    give(None).await;
    assert!(s.call(&a, json!("whoami")).await.notice().is_some());
}

async fn give_to_first(s: &Server, id: &str, give: bool) {
    let () = owner(
        s,
        OwnerOp::EndClaim {
            id: id.into(),
            move_to: give.then_some(1),
            had: shown(s, id).await,
        },
    )
    .await;
}

// A long command starts a helper. Files have changed, but the program itself was silent.
async fn helper_takes_over(s: &Server, a: &Agent) -> Agent {
    let session: String = s.one("SELECT id FROM sessions WHERE ended_at IS NULL");
    for _ in 0..6 {
        s.pass(5 * 60_000);
        s.store.heard(&session, Sign::FileChange).unwrap();
    }
    let helper = a.run("helper");
    let answer: Reported = ask(s, &helper, Op::Run(Report::Started(Start::New))).await;
    assert!(answer.known);
    assert_eq!(s.one::<String>("SELECT run_before FROM sessions"), "one");
    helper
}

async fn helper_ends(s: &Server, a: &Agent) {
    let helper = helper_takes_over(s, a).await;
    let answer: Reported = ask(s, &helper, Op::Run(Report::Ended)).await;
    assert!(answer.known);
}

#[tokio::test]
async fn only_the_shift_that_went_quiet_can_hear_after_its_helper_ends() {
    let s = Server::new();
    let unnamed = s.agent("agent-a").await;
    let a = unnamed.run("one");
    let _: Reported = ask(&s, &a, Op::Run(Report::Started(Start::New))).await;
    let id = s.issue("One").await;
    let _: ClaimReply = ask(&s, &a, claim(&id)).await;
    helper_ends(&s, &a).await;
    s.pass(3 * 60 * 60_000);
    let answer = s.call(&a, json!("whoami")).await;
    assert!(
        answer
            .notice()
            .is_some_and(|line| line.contains("the run that had it ended")),
        "{}",
        answer.body
    );
    let told = json!({"told": {"notice": answer.body["notice"]}});
    for other in [unnamed, a.run("helper")] {
        assert_eq!(s.call(&other, json!("whoami")).await.notice(), None);
        s.call(&other, told.clone()).await.ok();
    }
    assert_eq!(s.call(&a, json!("whoami")).await.notice(), answer.notice());
    s.call(&a, told).await.ok();
    assert_eq!(s.call(&a, json!("whoami")).await.notice(), None);
}

#[tokio::test]
async fn taking_the_issue_back_settles_that_shifts_loss_even_in_a_new_session() {
    let mut wrong = Vec::new();
    for (named, assigned) in [(true, false), (false, false), (true, true), (false, true)] {
        let s = Server::new();
        let mut a = s.agent("agent-a").await;
        if named {
            a = a.run("one");
        }
        let id = s.issue("One").await;
        let _: ClaimReply = ask(&s, &a, claim(&id)).await;
        give_to_first(&s, &id, false).await;
        let answer = if assigned {
            let _: String = ask(&s, &a, sign_on()).await;
            give_to_first(&s, &id, true).await;
            s.call(&a, json!("whoami")).await
        } else {
            s.call(&a, json!(claim(&id))).await
        };
        assert_eq!(answer.status, 200);
        assert_eq!(
            s.one::<i64>("SELECT count(DISTINCT session_id) FROM claims"),
            2
        );
        let line = answer.notice().unwrap_or_default();
        assert_eq!(line.contains("The owner gave you"), assigned);
        if line.contains("Your claim") {
            wrong.push((named, assigned));
        }
    }
    assert!(wrong.is_empty(), "{wrong:?}");
}

#[tokio::test]
async fn naming_an_unnamed_shift_settles_only_that_runs_losses() {
    let hooked = Op::SignOn {
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    for op in [
        hooked,
        sign_on(),
        Op::Run(Report::Started(Start::New)),
        Op::Whoami,
    ] {
        let s = Server::new();
        let plain = s.agent("agent-a").await;
        let a = plain.run("one");
        let other = plain.run("two");
        let id = s.issue("One").await;
        for run in [&a, &other] {
            let _: ClaimReply = ask(&s, run, claim(&id)).await;
            s.pass(3 * 60 * 60_000);
        }
        let _: ClaimReply = ask(&s, &plain, claim(&id)).await;
        let reply = s.call(&a, json!(op)).await;
        assert_eq!(reply.status, 200, "{:?}", reply.body);
        assert_eq!(reply.notice(), None, "{op:?}");
        assert_eq!(s.call(&a, json!("whoami")).await.notice(), None);
        s.call(&a, json!("sign_off")).await.ok();
        assert!(s.call(&other, json!("whoami")).await.notice().is_some());
    }
}

#[tokio::test]
async fn another_shift_neither_inherits_nor_erases_a_loss() {
    for assigned in [true, false] {
        let s = Server::new();
        let a = s.agent("agent-a").await.run("one");
        let id = s.issue("One").await;
        let _: ClaimReply = ask(&s, &a, claim(&id)).await;
        s.pass(3 * 60 * 60_000);
        let other = a.run("two").at(&s.folder("elsewhere"));
        let _: String = ask(&s, &other, sign_on()).await;
        if assigned {
            give_to_first(&s, &id, true).await;
            give_to_first(&s, &id, false).await;
        } else {
            let _: ClaimReply = ask(&s, &other, claim(&id)).await;
            s.call(&other, json!({"unclaim":{"id":id}})).await.ok();
        }
        let later = s.call(&other, json!("sign_off")).await;
        assert_eq!(later.status, 200);
        let first = s.call(&a, json!("whoami")).await;
        assert_eq!(
            (
                later.notice(),
                first.body["notice"]["news"][0]["claim"].as_i64()
            ),
            (None, Some(1)),
            "assigned: {assigned}"
        );
        assert!(
            first
                .notice()
                .unwrap()
                .contains("nothing was heard from you for too long")
        );
        s.call(&a, json!({"told":{"notice":first.body["notice"]}}))
            .await
            .ok();
        assert_eq!(s.call(&a, json!("whoami")).await.notice(), None);
    }
}

#[tokio::test]
async fn news_belongs_to_the_shift_that_can_confirm_it() {
    let named = Some(AiProgram::Claude);
    let unnamed = Some(AiProgram::Codex);
    for (case, program, wrapped) in [
        ("same", unnamed, false),
        ("same", named, false),
        ("same", None, false),
        ("same", named, true),
        ("same", unnamed, true),
        ("same", None, true),
        ("same folder", named, false),
        ("elsewhere", named, false),
        ("elsewhere", unnamed, false),
        ("elsewhere", None, false),
        ("helper", named, false),
        ("took over", named, false),
        ("back", named, false),
        ("clear", named, false),
    ] {
        let s = Server::new();
        let plain = s.agent("agent-a").await;
        let mut a = if wrapped {
            plain.run("wrapper")
        } else {
            plain.clone()
        };
        if wrapped || program.is_none() {
            let on = json!({"sign_on":{"wrapped":wrapped}});
            s.call(&a, on).await.ok();
        }
        if let Some(program) = program {
            let mut place = a.place();
            place["program"] = json!(program.word());
            place[if wrapped { "program_run" } else { "session" }] = json!("one");
            let call = json!({"request_id":Uuid::new_v4(), "place":place, "op":Op::Run(Report::Started(Start::New))});
            let reply = s
                .post(&a.key, serde_json::to_vec(&call).unwrap())
                .await
                .ok();
            assert_eq!(reply["known"], true);
            if !wrapped {
                a = a.run("one");
            }
        }
        let given = s.issue("Given").await;
        let lost = s.issue("Lost").await;
        let _: ClaimReply = ask(&s, &a, claim(&lost)).await;
        let question = s
            .call(&a, json!({"ask":{"issue":lost,"question":"Which one?"}}))
            .await
            .ok();
        give_to_first(&s, &lost, false).await;
        give_to_first(&s, &given, true).await;
        s.call(
            &s.owner(),
            json!({"comment":{"id":given,"body":"Read this."}}),
        )
        .await
        .ok();
        s.call(
            &s.owner(),
            json!({"owner":{"answer":{"ask":question,"answer":"That one."}}}),
        )
        .await
        .ok();
        add_team(&s).await;
        let _: MovedToTeam = owner(
            &s,
            OwnerOp::MoveToTeam {
                ids: vec![given.clone()],
                team: "OTH".into(),
                had: BTreeMap::from([(given.clone(), shown(&s, &given).await.unwrap())]),
            },
        )
        .await;
        let elsewhere = s.folder("elsewhere");
        let other = match case {
            "same folder" => Some(a.run("two")),
            "elsewhere" if program == named => Some(a.run("two").at(&elsewhere)),
            "elsewhere" => Some(plain.at(&elsewhere)),
            "helper" => {
                let helper = a.run("helper");
                let reply = s.call(&helper, json!({"run":"working"})).await;
                assert_eq!(reply.body["ok"]["known"], false);
                assert_eq!(reply.notice(), None);
                Some(helper)
            }
            "took over" => {
                let helper = helper_takes_over(&s, &a).await;
                Some(std::mem::replace(&mut a, helper))
            }
            "back" => {
                helper_ends(&s, &a).await;
                let back: Reported = ask(&s, &a, Op::Run(Report::Working)).await;
                assert!(back.known);
                None
            }
            "clear" => {
                let _: Reported = ask(&s, &a, Op::Run(Report::Cleared)).await;
                let next = a.run("next");
                let started: Reported =
                    ask(&s, &next, Op::Run(Report::Started(Start::Cleared))).await;
                assert!(started.known);
                Some(std::mem::replace(&mut a, next))
            }
            _ => None,
        };
        if let Some(other) = &other {
            for op in [
                json!("whoami"),
                json!({"list":{"limit":0}}),
                json!({"view":{"id":given}}),
                json!("mine"),
            ] {
                let reply = s.call(other, op).await;
                if case.ends_with("elsewhere") {
                    assert_eq!(reply.status, 200, "{}", reply.body);
                }
                assert_eq!(reply.notice(), None, "{case}");
            }
            if !matches!(case, "clear" | "took over") {
                assert_eq!(
                    s.one::<i64>("SELECT given FROM claims WHERE ended_at IS NULL"),
                    0,
                    "{case}"
                );
            }
        }
        for stage in ["before", "still on shift", "off shift"] {
            let expired = stage != "before";
            let over = stage == "off shift";
            if over {
                let _: ClaimReply = ask(&s, &a, claim(&lost)).await;
                s.pass(3 * 60 * 60_000);
                s.call(&a, json!("sign_off")).await.ok();
                assert_eq!(s.sessions(), 0);
            } else if expired {
                // The claim has run out but the session still belongs to this run.
                change(
                    &s,
                    "UPDATE claims SET expires_at = 0 WHERE ended_at IS NULL",
                );
                s.pass(60_000);
                assert_eq!(s.sessions(), 1);
            }
            let unnamed_command = !wrapped && program == unnamed;
            let who = if unnamed_command && !over { &plain } else { &a };
            let call_as = async |op: Value, inner: &str| {
                let mut place = who.place();
                if unnamed_command && over {
                    place["program"] = json!(AiProgram::Codex.word());
                } else if program == named {
                    place["program"] = json!(AiProgram::Claude.word());
                    if wrapped {
                        place["program_run"] = json!(inner);
                    }
                }
                let request =
                    json!({"request_id":Uuid::new_v4(), "place":place, "is_read":true, "op":op});
                s.post(&who.key, serde_json::to_vec(&request).unwrap())
                    .await
            };
            let call = |op| call_as(op, "one");
            let reply = call(json!("whoami")).await;
            assert!(
                reply.notice().is_some(),
                "{case} {program:?} {wrapped} {stage}: {}",
                reply.body
            );
            let notice: Notice = serde_json::from_value(reply.body["notice"].clone()).unwrap();
            if expired {
                assert_eq!(notice.news.len(), 1, "{case}");
                assert!(
                    notice.news[0].ended && notice.line.contains("nothing was heard"),
                    "{case}"
                );
            } else {
                assert_eq!(notice.asks.len(), 1, "{case}");
                assert_eq!(notice.moves.len(), 1, "{case}");
                assert!(notice.news.iter().any(|n| n.given), "{case}");
                assert!(notice.news.iter().any(|n| n.comment.is_some()), "{case}");
                assert!(notice.news.iter().any(|n| n.ended), "{case}");
            }
            let told = json!({"told":{"notice":notice}});
            if wrapped && program == named {
                // A second program knows the wrapper's name too.
                assert_eq!(call_as(json!("whoami"), "two").await.notice(), None);
                assert_eq!(call_as(told.clone(), "two").await.notice(), None);
                assert_eq!(call(json!("whoami")).await.notice(), reply.notice());
            }
            if unnamed_command && over {
                assert_eq!(s.call(&plain, json!("whoami")).await.notice(), None);
                s.call(&plain, told.clone()).await.ok();
                assert_eq!(call(json!("whoami")).await.notice(), reply.notice());
            }
            if let Some(other) = &other {
                assert_eq!(
                    s.call(other, json!("whoami")).await.notice(),
                    None,
                    "{case}"
                );
                let answer = s.call(other, told.clone()).await;
                if case.ends_with("elsewhere") {
                    assert_eq!(answer.status, 200, "{}", answer.body);
                }
                assert_eq!(answer.notice(), None, "{case}");
                assert_eq!(
                    call(json!("whoami")).await.notice(),
                    reply.notice(),
                    "{case}"
                );
            }
            call(told).await.ok();
            assert_eq!(call(json!("whoami")).await.notice(), None, "{case}");
        }
    }
}

#[tokio::test]
async fn a_run_kept_out_neither_reads_nor_receives_an_assignment() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("one");
    let id = s.issue("One").await;
    let _: String = ask(&s, &a, sign_on()).await;
    let () = owner(
        &s,
        OwnerOp::EndClaim {
            id: id.clone(),
            move_to: Some(1),
            had: None,
        },
    )
    .await;
    let other = a.run("two");
    let answer = s.call(&other, json!("whoami")).await;
    assert_eq!(answer.stand_down(), Some("name_in_use"));
    assert_eq!(
        (answer.notice(), s.one::<i64>("SELECT given FROM claims")),
        (None, 0)
    );
    let () = owner(
        &s,
        OwnerOp::EndClaim {
            id: id.clone(),
            move_to: None,
            had: shown(&s, &id).await,
        },
    )
    .await;
    assert_eq!(s.call(&a, json!("whoami")).await.notice(), None);
}

#[tokio::test]
async fn only_the_run_that_went_quiet_hears_once_that_its_claim_ended() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("one");
    let id = s.issue("One").await;
    let _: ClaimReply = ask(&s, &a, claim(&id)).await;
    s.pass(3 * 60 * 60_000);
    let other = a.run("two");
    let later = s.call(&other, json!("whoami")).await;
    assert_eq!(later.status, 200);
    assert_eq!(later.notice(), None);
    let first = s.call(&a, json!("whoami")).await;
    assert!(
        first
            .notice()
            .unwrap()
            .contains("nothing was heard from you for too long")
    );
    let told = json!({"told": {"notice": first.body["notice"]}});
    s.call(&other, told.clone()).await.ok();
    assert_eq!(s.call(&a, json!("whoami")).await.notice(), first.notice());
    s.call(&a, told).await.ok();
    assert_eq!(s.call(&a, json!("whoami")).await.notice(), None);
}

#[tokio::test]
async fn a_quiet_run_can_hear_by_the_name_its_commands_know() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("wrapper-1");
    let inside = async |who: &Agent, program: &str, op: Op| {
        let mut place = who.place();
        place["program_run"] = json!(program);
        let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
        s.post(&who.key, serde_json::to_vec(&call).unwrap()).await
    };
    inside(&a, "one", Op::Run(Report::Started(Start::New)))
        .await
        .ok();
    let id = s.issue("One").await;
    let _: ClaimReply = ask(&s, &a, claim(&id)).await;
    s.pass(3 * 60 * 60_000);
    let other = inside(&a.run("wrapper-2"), "one", Op::Whoami).await;
    assert_eq!(other.notice(), None);
    let helper = inside(&a, "two", Op::Whoami).await;
    assert_eq!(helper.notice(), None);
    // A command may know only the name that `non run` gave it.
    let answer = s.call(&a, json!("whoami")).await;
    assert!(
        answer
            .notice()
            .unwrap()
            .contains("nothing was heard from you for too long")
    );
    s.call(&a, json!({"told": {"notice": answer.body["notice"]}}))
        .await
        .ok();
    assert_eq!(inside(&a, "one", Op::Whoami).await.notice(), None);
}

#[tokio::test]
async fn an_unknown_run_never_counts_as_having_heard_an_assignment() {
    let s = Server::new();
    let id = s.issue("One").await;
    let a = s.agent("agent-a").await.run("one");
    let _: String = ask(&s, &a, sign_on()).await;
    let () = owner(
        &s,
        OwnerOp::EndClaim {
            id,
            move_to: Some(1),
            had: None,
        },
    )
    .await;
    let answer = s.call(&a.run("two"), json!({"run": "working"})).await;
    assert_eq!(answer.body["ok"]["known"], false);
    assert_eq!(s.one::<i64>("SELECT given FROM claims"), 0);

    // The same run reports work before and after a tool. Only the latter
    // shows the agent the answer.
    for is_read in [false, true] {
        let call = json!({
            "request_id": Uuid::new_v4(), "place": a.place(), "is_read": is_read,
            "op": { "run": "working" },
        });
        let answer = s.post(&a.key, serde_json::to_vec(&call).unwrap()).await;
        assert_eq!(answer.body["ok"]["known"], true);
        assert_eq!(
            s.one::<i64>("SELECT given FROM claims"),
            if is_read { 2 } else { 0 }
        );
    }
}

#[tokio::test]
async fn a_comment_carries_only_a_loss_that_is_still_due() {
    let s = Server::new();
    let id = s.issue("One").await;
    let a = s.agent("agent-a").await;
    let _: String = ask(&s, &a, sign_on()).await;
    let give = async |move_to| {
        let () = owner(
            &s,
            OwnerOp::EndClaim {
                id: id.clone(),
                move_to,
                had: shown(&s, &id).await,
            },
        )
        .await;
    };
    let comment = async || {
        let reply = s
            .call(&a, json!({"comment": {"id": id, "body": "More."}}))
            .await;
        assert_eq!(reply.status, 200);
        reply.body["notice"].clone()
    };
    give(Some(1)).await;
    give(None).await;
    assert_eq!(comment().await, Value::Null);
    let _: ClaimReply = ask(&s, &a, claim(&id)).await;
    give(None).await;
    let loss = comment().await;
    assert!(
        loss["line"]
            .as_str()
            .unwrap()
            .contains("the owner ended it")
    );
    assert_eq!(comment().await, loss);
    s.call(&a, json!({"told": {"notice": loss}})).await.ok();
    assert_eq!(comment().await, Value::Null);
    for _ in 0..2 {
        let refused = s.call(&a, json!({"unclaim": {"id": id}})).await;
        assert_eq!(refused.stand_down(), Some("claim_ended"));
        assert!(
            refused.body["message"]
                .as_str()
                .unwrap()
                .contains("the owner ended it")
        );
    }
}

#[tokio::test]
async fn the_window_sees_the_claim_before_done_or_check() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let a = s.agent("agent-a").await;
    let b = s.agent("agent-b").await;
    let _: String = ask(&s, &b, sign_on()).await;
    for pass in [None, Some(true), Some(false)] {
        let id = s.issue("One").await;
        let mut op = if let Some(pass) = pass {
            let _: ClaimReply = ask(&s, &a, claim(&id)).await;
            s.call(&a, json!({"done":{"id":id,"text":"Done"}}))
                .await
                .ok();
            assert!(view(&s, &id).await.claim.is_none());
            let _: ClaimReply = ask(&s, &b, claim(&id)).await;
            json!({"check":{"id":id,"pass":pass,"text":"Checked"}})
        } else {
            assert!(view(&s, &id).await.claim.is_none());
            let _: ClaimReply = ask(&s, &a, claim(&id)).await;
            json!({"done":{"id":id,"text":"Done"}})
        };
        let before = view(&s, &id).await;
        let reply = s.call(&window, op.clone()).await;
        assert_eq!(reply.status, 409, "{op} {}", reply.body);
        let now = &reply.body["detail"]["now"]["had"];
        let held = before.claim.as_ref().unwrap();
        assert_eq!(now, &json!({"crew":held.crew,"since":held.since}));
        let call = if pass.is_some() { "check" } else { "done" };
        op[call]["had"] = json!({"crew":held.crew,"since":held.since-1});
        assert_eq!(s.call(&window, op.clone()).await.status, 409);
        assert_eq!(view(&s, &id).await.claim, before.claim);
        op[call]["had"] = now.clone();
        s.call(&window, op).await.ok();
        assert!(view(&s, &id).await.claim.is_none());
    }
}

#[tokio::test]
async fn the_window_sees_the_claims_before_retiring_somebody() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let id = s.issue("One").await;
    let a = s.agent("agent-a").await;
    let crew = TrashId {
        kind: TrashKind::Crew,
        id: s.one::<i64>("SELECT id FROM crew").to_string(),
    };
    let before = Op::Window(WindowOp::BeforeTrash(crew.clone()));
    let shown: BeforeTrash = ask(&s, &window, before.clone()).await;
    assert!(shown.held.is_empty());
    let _: ClaimReply = ask(&s, &a, claim(&id)).await;
    let mut op = json!({"owner":{"trash":[crew]}});
    let reply = s.call(&window, op.clone()).await;
    assert_eq!(reply.status, 409, "{}", reply.body);
    let shown: BeforeTrash = ask(&s, &window, before).await;
    let held = &shown.held[0];
    assert_eq!(held.id, id);
    op["owner"]["trash"][0]["had"] = json!({&id:{"crew":held.crew,"since":held.since-1}});
    assert_eq!(s.call(&window, op.clone()).await.status, 409);
    assert!(view(&s, &id).await.claim.is_some());
    op["owner"]["trash"][0]["had"][&id]["since"] = json!(held.since);
    s.call(&window, op).await.ok();
    assert!(view(&s, &id).await.claim.is_none());
}

#[tokio::test]
async fn the_window_can_save_three_full_texts_in_one_draft() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let from = "a".repeat(nonlinear_wire::MAX_TEXT);
    let mut there = None;
    for letter in ["b", "c"] {
        let text = letter.repeat(nonlinear_wire::MAX_TEXT);
        let write = WindowOp::SetDraft {
            key: "draft.TST-1.description".into(),
            copied_to: None,
            there,
            value: json!({ "from": from, "text": text }),
        };
        let _: Value = ask(&s, &window, Op::Window(write)).await;
        there = Some(text);
    }
}

#[tokio::test]
async fn a_repeat_after_emptying_tells_the_window_the_file_was_attached() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let id = s.issue("One").await;
    let other = s.issue("Two").await;
    let (sha, _) = s.store.save_blob(&owner_ctx(), &b"once"[..]).unwrap();
    let number = Uuid::new_v4();
    let op = json!({"attach": {"issue": id, "name": "one.txt", "sha": sha}});
    s.repeat(&window, number, op.clone()).await.ok();
    s.store
        .trash(&owner_ctx(), TrashKind::Issue, &other)
        .unwrap();
    let item = s.store.trashed().unwrap().items.remove(0);
    let shown = ShownInTrash {
        kind: item.kind,
        id: item.id,
        event: item.event,
        shared_projects: item.shared_projects,
    };
    s.store.empty_trash(&owner_ctx(), &[shown]).unwrap();
    let before = s.store.newest().unwrap();
    let repeat = s.repeat(&window, number, op).await;
    assert_eq!(repeat.body["detail"]["done"], true, "{}", repeat.body);
    assert!(repeat.refused(400).contains("That was done already"));
    assert_eq!(s.store.newest().unwrap().event, before.event);
}

#[tokio::test]
async fn a_repeat_after_a_week_tells_the_window_the_comment_was_saved() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let id = s.issue("One").await;
    let number = Uuid::new_v4();
    let op = json!({"comment": {"id": id, "body": "Once."}});
    s.repeat(&window, number, op.clone()).await.ok();
    s.clock.advance(8 * 24 * 60 * 60 * 1000);
    s.store.forget_old_replies().unwrap();
    let repeat = s.repeat(&window, number, op).await;
    assert_eq!(repeat.body["detail"]["done"], true);
    assert!(repeat.refused(400).contains("That was done on"));
    assert_eq!(s.store.view_issue(&id).unwrap().comments.len(), 1);
}

#[tokio::test]
async fn the_view_and_history_each_name_their_own_moment() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let id: String = ask(&s, &window, file(plain("one"), true, &[])).await;
    let first = s.store.newest().unwrap().event;
    let store = Arc::clone(&s.store);
    let issue = id.clone();
    let writer = std::thread::spawn(move || {
        for _ in 0..100 {
            store.comment(&owner_ctx(), &issue, "Another.").unwrap();
        }
    });
    for _ in 0..40 {
        let view = s.call(&window, json!({"view": {"id": id}})).await.body;
        let count = i64::try_from(view["ok"]["comments"].as_array().unwrap().len()).unwrap();
        assert_eq!(view["newest"]["event"], first + count);
        let history = s
            .call(
                &window,
                json!({"window":{"history":{"issue":id,"limit":1}}}),
            )
            .await
            .body;
        assert_eq!(history["newest"]["event"], history["ok"][0]["event"]);
    }
    writer.join().unwrap();
}

#[tokio::test]
async fn a_damaged_file_can_still_be_fetched_as_it_is_by_the_owner_only() {
    let (s, window, _) = with_a_window(CopyKind::Test);
    let a = s.agent("agent-a").await;
    let id = s.issue("One").await;
    let (sha, _) = s.store.save_blob(&owner_ctx(), &b"original"[..]).unwrap();
    s.store.attach(&owner_ctx(), &id, "note.txt", &sha).unwrap();
    let live = s.store.blob_path(&sha).unwrap();
    fs::write(&live, b"corrupt!").unwrap();

    // The owner can save or reveal a damaged copy. The page never offers to open it.
    let first = s
        .send(
            request(Method::GET, &format!("/v1/blobs/{sha}"), Some(&window.key))
                .body(Body::empty())
                .unwrap(),
        )
        .await;
    assert_eq!(first.status, 409, "{}", first.body);
    assert_eq!(first.body["detail"]["damaged"], json!(true));
    let message = first.body["message"].as_str().unwrap();
    assert!(
        message.contains("damaged")
            && message.contains("next backup")
            && message.contains("save a copy as it is")
            && message.contains("show it in Finder")
            && !message.contains("open")
            && !message.contains("Tell the owner"),
        "{message}"
    );

    // Owner can fetch the damaged file as it is.
    let raw = s
        .raw(
            request(
                Method::GET,
                &format!("/v1/blobs/{sha}?as_it_is=1"),
                Some(&window.key),
            )
            .body(Body::empty())
            .unwrap(),
        )
        .await;
    assert_eq!(raw.status().as_u16(), 200);
    let got = axum::body::to_bytes(raw.into_body(), 1000).await.unwrap();
    assert_eq!(&got[..], b"corrupt!");

    // An agent gets the words without the file, even if it asks for as_it_is=1.
    for query in ["", "?as_it_is=1"] {
        let agent = s
            .send(
                request(
                    Method::GET,
                    &format!("/v1/blobs/{sha}{query}"),
                    Some(&a.key),
                )
                .body(Body::empty())
                .unwrap(),
            )
            .await;
        let msg = agent.refused(400);
        assert!(
            msg.contains("damaged") && msg.contains("Tell the owner"),
            "{msg}"
        );
    }

    // Window SaveAs, OpenFile, and ShowInFinder refuse first with 409 + detail.damaged,
    // and succeed once asked with as_it_is: true.
    let (s, window, desk) = with_a_window(CopyKind::Test);
    let id = s.issue("Two").await;
    let (sha, _) = s.store.save_blob(&owner_ctx(), &b"original"[..]).unwrap();
    s.store.attach(&owner_ctx(), &id, "note.txt", &sha).unwrap();
    let live = s.store.blob_path(&sha).unwrap();
    fs::write(&live, b"corrupt!").unwrap();

    for op in [
        WindowOp::SaveAs {
            id: 1,
            version: None,
            as_it_is: false,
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
    ] {
        let answer = s.call(&window, json!({ "window": op })).await;
        assert_eq!(answer.status, 409, "{}", answer.body);
        assert_eq!(answer.body["detail"]["damaged"], json!(true));
        let msg = answer.body["message"].as_str().unwrap();
        assert!(
            msg.contains("damaged") && msg.contains("next backup") && msg.contains("as it is"),
            "{msg}"
        );
    }

    let folder = s.folder("saved");
    desk.prepare(Answers {
        folder: Some(folder.clone()),
        ..Answers::default()
    });
    let saved = s
        .call(
            &window,
            json!({ "window": WindowOp::SaveAs { id: 1, version: None, as_it_is: true } }),
        )
        .await
        .ok();
    assert_eq!(saved, json!(folder.join("note.txt")));
    assert_eq!(fs::read(folder.join("note.txt")).unwrap(), b"corrupt!");

    s.call(
        &window,
        json!({ "window": WindowOp::OpenFile { id: 1, version: None, as_it_is: true } }),
    )
    .await
    .ok();
    let AskedOfMac::OpenFile { path } = desk.asked().pop().unwrap() else {
        panic!("expected OpenFile");
    };
    assert_eq!(fs::read(&path).unwrap(), b"corrupt!");

    s.call(
        &window,
        json!({ "window": WindowOp::ShowInFinder { id: 1, version: None, as_it_is: true } }),
    )
    .await
    .ok();
    let AskedOfMac::ShowInFinder { path } = desk.asked().pop().unwrap() else {
        panic!("expected ShowInFinder");
    };
    assert_eq!(fs::read(&path).unwrap(), b"corrupt!");

    // Emptying the trash removes the untouched damaged copy in `copies/` and reports 0 changed.
    s.store.trash(&owner_ctx(), TrashKind::File, "1").unwrap();
    let trash: Trash = ask(&s, &window, Op::Window(WindowOp::Trash)).await;
    let shown = trash
        .items
        .into_iter()
        .map(|item| ShownInTrash {
            kind: item.kind,
            id: item.id,
            event: item.event,
            shared_projects: item.shared_projects,
        })
        .collect();
    let emptied: Emptied = ask(
        &s,
        &window,
        Op::Owner(OwnerOp::EmptyTrash(nonlinear_wire::EmptyTrash::These(
            shown,
        ))),
    )
    .await;
    assert!(emptied.finished);
    assert_eq!(emptied.changed_copies, 0);
    assert!(!path.exists());
}

#[tokio::test]
async fn what_is_said_in_a_chat() {
    use nonlinear_wire::{ChatFind, ChatList, ChatOp, ChatPage, ModelView, Tuning};
    let (s, window, _) = with_a_window(CopyKind::Test);
    let chats = |op| Op::Window(WindowOp::Chats(op));
    let models: Vec<ModelView> = ask(&s, &window, chats(ChatOp::Models)).await;
    let model = models[1].id;
    let chat: i64 = ask(
        &s,
        &window,
        chats(ChatOp::New {
            model,
            for_work: None,
            tuning: None,
        }),
    )
    .await;
    // New and Say return the receipt before the program has to be running.
    let started = || async {
        let since = std::time::Instant::now();
        loop {
            let working: Vec<i64> = ask(&s, &window, chats(ChatOp::WhoWorks)).await;
            if !working.is_empty() {
                assert_eq!(working, [chat]);
                break;
            }
            assert!(since.elapsed() < std::time::Duration::from_secs(10));
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
    };
    started().await;
    let tuning = Tuning(BTreeMap::from([("effort".into(), json!("high"))]));
    let _: () = ask(
        &s,
        &window,
        chats(ChatOp::Usual {
            model,
            tuning: tuning.clone(),
        }),
    )
    .await;
    let choices: Vec<ModelView> = ask(&s, &window, chats(ChatOp::Models)).await;
    assert_eq!(choices[1].usual, tuning);
    let _: () = ask(
        &s,
        &window,
        chats(ChatOp::Model {
            work: None,
            chat,
            model: models[0].id,
        }),
    )
    .await;
    let _: () = ask(
        &s,
        &window,
        chats(ChatOp::Tune {
            chat,
            tuning: tuning.clone(),
            instructions: Some("Short answers".into()),
        }),
    )
    .await;
    let _: () = ask(
        &s,
        &window,
        chats(ChatOp::Rename {
            chat,
            name: "Quarters".into(),
        }),
    )
    .await;
    let say = ChatOp::Say {
        chat,
        words: "How many?".into(),
        files: Vec::new(),
        drawings: None,
        purpose: None,
    };
    let said: nonlinear_wire::ChatSent = ask(&s, &window, chats(say)).await;
    started().await;
    let _: () = ask(&s, &window, chats(ChatOp::Stop { chat })).await;
    let again: Option<i64> = ask(&s, &window, chats(ChatOp::AskAgain { chat })).await;
    let _: () = ask(&s, &window, chats(ChatOp::Stop { chat })).await;
    let on: Option<i64> = ask(&s, &window, chats(ChatOp::GoOn { chat })).await;
    assert!(on.unwrap() > again.unwrap());
    let page: ChatPage = ask(
        &s,
        &window,
        chats(ChatOp::Open {
            if_here: None,
            chat,
            before: again,
        }),
    )
    .await;
    assert_eq!(page.chat.model, models[0].name);
    assert_eq!(page.instructions, "Short answers");
    assert_eq!(page.tuning, tuning);
    assert_eq!(page.said[0].id, said.said);
    assert_eq!(page.said[0].words, "How many?");
    assert!(page.said.last().unwrap().id < again.unwrap());
    let list: ChatList = ask(
        &s,
        &window,
        chats(ChatOp::List(ChatFind {
            after: None,
            words: "Quarters".into(),
            limit: 1,
        })),
    )
    .await;
    assert_eq!(list.chats[0].id, chat);
}

#[tokio::test]
async fn repeating_an_undo_of_a_waiting_check_after_the_issue_went_into_the_trash() {
    let s = Server::new();
    let a = s.agent("agent-a").await.run("one");
    let b = s.agent("agent-b").await.run("one");
    for who in [&a, &b] {
        let _: String = ask(&s, who, sign_on()).await;
    }
    let id = s.issue("One").await;
    let _: ClaimReply = ask(&s, &a, claim(&id)).await;
    s.call(&a, json!({"done":{"id":id,"text":"Built."}}))
        .await
        .ok();
    let _: ClaimReply = ask(&s, &b, claim(&id)).await;
    s.call(&b, json!({"check":{"id":id,"pass":true,"text":"Seen."}}))
        .await
        .ok();

    let pass: i64 = s.one("SELECT id FROM events WHERE kind = 'check.pass'");
    let undo = json!({"owner":{"undo":{"event":pass}}});
    let request = Uuid::new_v4();
    let saved = s.repeat(&s.owner(), request, undo.clone()).await.ok();
    // Put the verdict back so a new undo would have to look at the issue.
    let back: Undone = serde_json::from_value(saved.clone()).unwrap();
    let _: Undone = owner(
        &s,
        OwnerOp::Undo {
            event: back.events[0],
            anyway: None,
        },
    )
    .await;
    let issue = TrashId {
        kind: TrashKind::Issue,
        id,
    };
    let _: Vec<i64> = owner(&s, OwnerOp::Trash(vec![issue.into()])).await;
    let latest = || s.one::<i64>("SELECT max(id) FROM events");
    let at = latest();
    assert_eq!(s.repeat(&s.owner(), request, undo).await.ok(), saved);
    assert_eq!(latest(), at);
}
