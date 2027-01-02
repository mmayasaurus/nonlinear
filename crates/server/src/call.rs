//! Calls: what each one is, who may make it, which session it comes from, and
//! which part of the core does it.

use std::collections::BTreeMap;
use std::future::pending;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use axum::http::StatusCode;
use nonlinear_core::{CoreError, Ctx, ListFilter, Sign, SignOn, Spot, Store, ToldBy};
use nonlinear_wire::{
    BackedUp, Call, Filed, HeldForOwner, NameCounts, Newest, NotesOf, Op, OwnerOp, Place, Process,
    Report, RunsWith, SettingsOf, WindowOp, is_readable_line,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::{OwnedSemaphorePermit, Semaphore};
use tokio::time::timeout;
use uuid::Uuid;

use crate::auth::Caller;
use crate::canvas_asks::{self, Seen};
use crate::copies::Copies;
use crate::door::{App, blocking, without_folder};
use crate::listen::Link;
use crate::refusal::Refusal;
use crate::waits::Waits;
use crate::{accounts, hooks, jobs, still_runs, window};

/// What the log calls a call that can't be read.
pub(crate) const UNREADABLE: &str = "unreadable call";

/// How long what an agent says about its program and its run can be.
const LABEL_LIMIT: usize = 200;
/// The same for its folder.
const PATH_LIMIT: usize = 1024;

/// How long a disk may take to say where a folder really is.
const LOOK_UP: Duration = Duration::from_secs(5);

/// What a call does, which decides who may make it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Needs {
    /// It only looks.
    Looks,
    /// It changes something as crew. An agent without a session gets one.
    Works,
    /// It is about the agent's session itself, and never starts one by itself.
    Shift,
    /// It is the owner's.
    Owner,
    /// It is the window's, and changes nothing of Nonlinear's.
    Shows,
    /// The window can ask for the stored answer again during a pause.
    Stores,
    /// A change the window must wait to make, even on a retry.
    Sets,
}

impl Needs {
    pub(crate) fn changes_something(self) -> bool {
        match self {
            Needs::Looks | Needs::Shows => false,
            Needs::Works | Needs::Shift | Needs::Owner | Needs::Stores | Needs::Sets => true,
        }
    }
}

/// The name of each call and what it does. There is no "everything else": a new
/// one doesn't compile until somebody has decided this for it.
fn rule(op: &Op) -> (&'static str, Needs) {
    use Needs::{Looks, Owner, Sets, Shift, Shows, Stores, Works};
    use nonlinear_wire::ChatOp;
    match op {
        Op::Wait { .. } => ("wait", Looks),
        Op::Canvas { .. } => ("canvas", Looks),
        Op::CanvasList(_) => ("canvas list", Looks),
        Op::CanvasNew(_) => ("canvas new", Works),
        Op::CanvasDraw(_) => ("canvas draw", Works),
        Op::CanvasUndo { .. } => ("canvas undo", Works),
        Op::CanvasRelease { .. } => ("canvas release", Works),
        Op::Owner(OwnerOp::AskInstead(_)) => ("ask instead", Owner),
        Op::Owner(OwnerOp::GiveNote { .. }) => ("give note", Owner),
        Op::CanvasScreen(_) => ("canvas screen", Works),
        Op::CanvasHtml { .. } => ("canvas html", Looks),
        Op::CanvasPicture(_) => ("canvas picture", Works),
        Op::CanvasLook(_) => ("canvas look", Looks),
        Op::CanvasShot(_) => ("canvas shot", Looks),
        Op::CanvasCheck(_) => ("canvas check", Looks),
        Op::Owner(OwnerOp::ChangePart(_)) => ("change part", Owner),
        Op::Owner(OwnerOp::ScreenBack { .. }) => ("screen back", Owner),
        Op::Owner(OwnerOp::CanvasBack { .. }) => ("canvas back", Owner),
        Op::Owner(OwnerOp::AskScreens(_)) => ("ask screens", Owner),
        Op::Owner(OwnerOp::AskOpinions(_)) => ("ask opinions", Owner),
        Op::Notes(_) => ("notes", Looks),
        Op::AddNote(_) => ("add note", Works),
        Op::AnswerNote { .. } => ("answer note", Works),
        Op::Owner(OwnerOp::SettleNote { .. }) => ("settle note", Owner),
        Op::Owner(OwnerOp::PlaceNote { .. }) => ("place note", Owner),
        Op::Owner(OwnerOp::NoteToIssue { .. }) => ("note to issue", Owner),
        Op::Owner(OwnerOp::PickToIssue { .. }) => ("pick to issue", Owner),
        Op::Owner(OwnerOp::AddToIssue { .. }) => ("add to issue", Owner),
        Op::Window(WindowOp::ReadStyles { .. }) => ("read styles", Shows),
        Op::Window(WindowOp::CanvasSince { .. }) => ("canvas since", Shows),
        Op::Window(WindowOp::FinishShapes { .. }) => ("finish shapes", Sets),
        Op::Window(WindowOp::WhoWaits { .. }) => ("who waits", Shows),
        // They change nothing of Nonlinear's: what they say is only in memory.
        Op::Window(WindowOp::CanvasAsks) => ("canvas asks", Shows),
        Op::Window(WindowOp::AnswerCanvasAsk { .. }) => ("answer canvas ask", Shows),
        Op::Window(WindowOp::PointAt(_)) => ("point at", Shows),
        Op::Rooms => ("rooms", Looks),
        Op::Say(_) => ("say", Works),
        Op::ReadNew => ("read new", Works),
        Op::ReadRoom { .. } => ("read room", Works),
        Op::Whoami => ("whoami", Looks),
        Op::LeftOut { .. } => ("left_out", Looks),
        Op::RunsOn => ("runs on", Looks),
        Op::Next { .. } => ("next", Looks),
        Op::Cycles { .. } => ("cycles", Looks),
        Op::CyclesPage { .. } => ("cycles page", Looks),
        Op::Roadmap => ("roadmap", Looks),
        Op::Owner(OwnerOp::SaveInitiative { .. }) => ("save initiative", Owner),
        Op::Owner(OwnerOp::CycleDates { .. }) => ("cycle dates", Owner),
        Op::Reviews { .. } => ("reviews", Looks),
        Op::Review { .. } => ("review", Works),
        Op::Opinions { .. } => ("opinions", Looks),
        Op::Opinion { .. } => ("opinion", Works),
        Op::Owner(OwnerOp::BuildOpinion(_)) => ("build opinion", Owner),
        Op::Owner(OwnerOp::AskAboutIdea(_)) => ("ask about idea", Owner),
        Op::Owner(OwnerOp::RequestOpinions { .. }) => ("request opinions", Owner),
        Op::Owner(OwnerOp::EndOpinions { .. }) => ("end opinions", Owner),
        Op::Owner(OwnerOp::ChooseSummaryWriter { .. }) => ("choose summary writer", Owner),
        Op::Votes { .. } => ("votes", Looks),
        Op::Vote { .. } => ("vote", Works),
        Op::Owner(OwnerOp::AskForVote { .. }) => ("ask for vote", Owner),
        Op::Owner(OwnerOp::EndVote { .. }) => ("end vote", Owner),
        Op::Owner(OwnerOp::SettleVote { .. }) => ("settle vote", Owner),
        Op::Automations { .. } => ("automations", Looks),
        Op::Window(WindowOp::AutomationRuns { .. }) => ("automation runs", Shows),
        Op::Window(WindowOp::TryAutomation(_)) => ("try automation", Shows),
        Op::Owner(OwnerOp::SaveAutomation { .. }) => ("save automation", Owner),
        Op::Owner(OwnerOp::SkipAutomation { .. }) => ("skip automation", Owner),
        Op::Owner(OwnerOp::UndoAutomation { .. }) => ("undo automation", Owner),
        Op::Templates { .. } => ("templates", Looks),
        Op::Owner(OwnerOp::SaveTemplate { .. }) => ("save template", Owner),
        Op::Rules => ("rules", Looks),
        Op::Window(WindowOp::HouseRules) => ("house rules", Shows),
        Op::Window(WindowOp::HouseRuleVersions { .. }) => ("house rule versions", Shows),
        Op::Window(WindowOp::RulesOf { .. }) => ("rules of", Shows),
        Op::Owner(OwnerOp::SaveHouseRule { .. }) => ("save house rule", Owner),
        Op::Triage { .. } => ("triage", Looks),
        Op::Judge { .. } => ("judge", Works),
        Op::Submit { .. } => ("submit", Works),
        Op::Owner(OwnerOp::TriageRule { .. }) => ("set triage rule", Owner),
        Op::List(_) => ("list", Looks),
        Op::Areas { .. } => ("areas", Looks),
        Op::Mine => ("mine", Looks),
        Op::Projects => ("projects", Looks),
        Op::ProjectPlan { .. } => ("project plan", Looks),
        Op::DraftUpdate { .. } => ("draft update", Works),
        Op::EditUpdate { .. } => ("edit update", Works),
        Op::Owner(OwnerOp::SaveMilestone { .. }) => ("save milestone", Owner),
        Op::Owner(OwnerOp::DiscardUpdate { .. }) => ("discard update", Owner),
        Op::Owner(OwnerOp::PublishUpdate { .. }) => ("publish update", Owner),
        Op::Folders => ("folders", Looks),
        Op::Folder { .. } => ("folder", Looks),
        Op::EditFolder { .. } => ("edit folder", Works),
        Op::Window(WindowOp::ShowDocsItem { .. }) => ("show docs item", Shows),
        Op::Window(WindowOp::PickDocsFolder { .. }) => ("pick docs folder", Shows),
        Op::Window(WindowOp::AddDocsFolder { .. }) => ("add docs folder", Sets),
        Op::Window(WindowOp::ChangeDocsFolder { .. }) => ("change docs folder", Sets),
        Op::Window(WindowOp::WriteDocsText { .. }) => ("write docs text", Sets),
        Op::Window(WindowOp::DocsChanges { .. }) => ("docs changes", Shows),
        Op::Window(WindowOp::ReadDocsFolder { .. }) => ("read docs folder", Shows),
        Op::Pages { .. } => ("pages", Looks),
        Op::Page { .. } => ("page", Looks),
        Op::PageVersions { .. } => ("page versions", Looks),
        Op::IssuesBlock { .. } => ("issues block", Looks),
        Op::WritePage(_) => ("write page", Works),
        Op::Suggestions { .. } => ("suggestions", Looks),
        Op::AnswerSuggestions(_) => ("answer suggestions", Works),
        Op::NewPage(_) => ("new page", Works),
        Op::CheckPage { .. } => ("check page", Works),
        Op::PageWrong { .. } => ("page wrong", Works),
        Op::Owner(OwnerOp::ChangePage { .. }) => ("change page", Owner),
        Op::Owner(OwnerOp::DuplicatePage { .. }) => ("duplicate page", Owner),
        Op::Owner(OwnerOp::MovePage { .. }) => ("move page", Owner),
        Op::View { .. } => ("view", Looks),
        Op::Links { .. } => ("links", Looks),
        Op::Comments { .. } => ("comments", Looks),
        Op::File { .. } => ("file", Looks),
        Op::Search { .. } => ("search", Looks),
        Op::Brief { .. } => ("brief", Looks),
        Op::AskList => ("ask list", Looks),
        Op::WhoseRun => ("whose run", Looks),
        Op::Retired { .. } => ("retired", Looks),
        // For whoever asks it only says something. The question is Nonlinear's own.
        Op::NameInFolder { .. } => ("name in folder", Looks),
        Op::SignOn { .. } => ("sign on", Shift),
        Op::RunsAs { .. } => ("runs as", Shift),
        Op::SignOff => ("sign off", Shift),
        Op::Heard { .. } => ("heard", Shift),
        Op::Run(_) => ("run", Shift),
        Op::Runs(_) => ("background tasks", Shift),
        Op::Window(WindowOp::Running(_)) => ("running", Shows),
        Op::Window(WindowOp::RunningCounts) => ("running counts", Shows),
        Op::Window(WindowOp::RunningText { .. }) => ("running text", Shows),
        Op::Window(WindowOp::StopRunning { .. }) => ("stop running", Sets),
        Op::Told { .. } => ("told", Shift),
        Op::Claim { .. } => ("claim", Works),
        Op::Unclaim { .. } => ("unclaim", Works),
        Op::Fields { .. } => ("fields", Looks),
        Op::SetField { .. } => ("set field", Works),
        Op::React(_) => ("react", Works),
        Op::Comment { .. } => ("comment", Works),
        Op::Handoff { .. } => ("handoff", Works),
        Op::Attach { .. } => ("attach", Works),
        Op::AttachToPage { .. } => ("attach to page", Works),
        Op::AttachText { .. } => ("edit attached text", Works),
        Op::Prove { .. } => ("prove", Works),
        Op::Check { .. } => ("check", Works),
        Op::Ask(_) => ("ask", Works),
        Op::AskAnswered { .. } => ("ask answered", Works),
        Op::Stuck { .. } => ("stuck", Works),
        Op::Create { .. } => ("create", Works),
        Op::CreateMany { .. } => ("create_many", Works),
        Op::Edit(_) => ("edit", Works),
        Op::EditIssue { .. } => ("edit issue", Works),
        Op::Relate { .. } => ("relate", Works),
        Op::Unrelate { .. } => ("unrelate", Works),
        Op::Resolve { .. } => ("resolve", Works),
        Op::Done { .. } => ("done", Works),
        Op::Learn { .. } => ("learn", Works),
        Op::Owner(OwnerOp::AddTeam { .. }) => ("add team", Owner),
        Op::Owner(OwnerOp::AddTeamLike { .. }) => ("add team like", Owner),
        Op::Owner(OwnerOp::AddProject(_)) => ("add project", Owner),
        Op::Owner(OwnerOp::NotRelated { .. }) => ("not related", Owner),
        Op::Owner(OwnerOp::AddStatus { .. }) => ("add status", Owner),
        Op::Owner(OwnerOp::Follow { .. }) => ("follow", Owner),
        Op::Owner(OwnerOp::ViewBell { .. }) => ("view bell", Owner),
        Op::Owner(OwnerOp::SaveView(_)) => ("save view", Owner),
        Op::Owner(OwnerOp::SetFavorites(_)) => ("set favorites", Owner),
        Op::Owner(OwnerOp::Snooze(_)) => ("snooze", Owner),
        Op::Owner(OwnerOp::SaveField(_)) => ("save field", Owner),
        Op::Owner(OwnerOp::AddLabelToTeam(_)) => ("add label to team", Owner),
        Op::Owner(OwnerOp::Place { .. }) => ("place", Owner),
        Op::Owner(OwnerOp::MoveToTeam { .. }) => ("move to team", Owner),
        Op::Owner(OwnerOp::AddCrew(_)) => ("add crew", Owner),
        Op::Owner(OwnerOp::RenameCrew { .. }) => ("rename crew", Owner),
        Op::Owner(OwnerOp::Answer { .. }) => ("answer", Owner),
        Op::Owner(OwnerOp::RejectReport { .. }) => ("reject report", Owner),
        Op::Owner(OwnerOp::MarkRead(_)) => ("mark read", Owner),
        Op::Owner(OwnerOp::EndClaim { .. }) => ("end claim", Owner),
        Op::Owner(OwnerOp::MarkDone { .. }) => ("mark done", Owner),
        Op::AskPause { .. } => ("ask to pause", Owner),
        Op::Owner(OwnerOp::Pause { .. }) => ("pause", Owner),
        Op::Owner(OwnerOp::GoOn { .. }) => ("go on", Owner),
        Op::Owner(OwnerOp::UndoSince { .. }) => ("undo since", Owner),
        Op::Window(WindowOp::CrewTalk) => ("crew talk", Shows),
        Op::Window(WindowOp::SetCrewTalk { .. }) => ("set crew talk", Stores),
        Op::Window(WindowOp::WorkStop) => ("work stop", Shows),
        Op::Window(WindowOp::StopAll { .. }) => ("stop all", Sets),
        Op::Window(WindowOp::ResumeAll { .. }) => ("resume all", Sets),
        Op::Window(WindowOp::Pauses) => ("pauses", Shows),
        Op::Window(WindowOp::PreviewUndo { .. }) => ("preview undo", Sets),
        Op::Owner(OwnerOp::Undo { .. }) => ("undo", Owner),
        Op::Owner(OwnerOp::Trash(_)) => ("trash", Owner),
        Op::Owner(OwnerOp::RestoreShown(_)) => ("restore shown", Owner),
        Op::Owner(OwnerOp::PutBack(_)) => ("put back", Owner),
        Op::Owner(OwnerOp::EmptyTrash(_)) => ("empty trash", Owner),
        Op::Owner(OwnerOp::JoinLabels { .. }) => ("join labels", Owner),
        Op::Owner(OwnerOp::FileIssue { .. }) => ("file issue", Owner),
        Op::Owner(OwnerOp::SetWaitsForMe { .. }) => ("set waits for me", Owner),
        Op::Owner(OwnerOp::CallOwner { .. }) => ("call owner", Owner),
        Op::Owner(OwnerOp::SetLook(_)) => ("set look", Owner),
        Op::Owner(OwnerOp::SaveLook { .. }) => ("save look", Owner),
        Op::Owner(OwnerOp::RenameLook { .. }) => ("rename look", Owner),
        Op::Owner(OwnerOp::AddFont { .. }) => ("add font", Owner),
        Op::Owner(OwnerOp::RenameFont { .. }) => ("rename font", Owner),
        Op::Owner(OwnerOp::SetSecondBackupFolder { .. }) => ("set second backup folder", Owner),
        Op::Owner(OwnerOp::BackUpNow) => ("back up now", Owner),
        Op::Window(WindowOp::Chats(chat)) => match chat {
            ChatOp::Refresh { .. } => ("refresh context", Sets),
            ChatOp::Models => ("chat models", Shows),
            ChatOp::Open { .. } => ("open chat", Shows),
            ChatOp::List(_) => ("list chats", Shows),
            ChatOp::Permissions => ("chat permissions", Shows),
            ChatOp::WhoWorks => ("chat programs", Shows),
            ChatOp::MacEngines => ("own engines", Shows),
            ChatOp::MacModels | ChatOp::MacRefresh => ("own models", Shows),
            ChatOp::MacBefore { .. } => ("before own model", Shows),
            ChatOp::MacKey { .. } => ("key of own model", Shows),
            ChatOp::WorkPane { .. } => ("chat work pane", Sets),
            // What is chosen is kept for the next call, so not from a backup that is only
            // looked into.
            ChatOp::MacPick { .. } => ("pick own model", Sets),
            ChatOp::MacDismiss { .. } => ("close the list of local models", Sets),
            ChatOp::MacDiscover { .. } => ("look at local models", Sets),
            ChatOp::BringLook { .. } => ("preview conversations", Sets),
            ChatOp::BringIn { .. } => ("bring in conversations", Sets),
            ChatOp::BringFind { .. } => ("search the conversation preview", Sets),
            ChatOp::BringForget { .. } => ("close preview", Sets),
            ChatOp::KeepConversations { .. } => ("keep conversations", Sets),
            ChatOp::Kept { .. } => ("kept conversations", Shows),
            ChatOp::MacLlama => ("add llama.cpp", Sets),
            ChatOp::MacAdd { .. } => ("add own model", Sets),
            ChatOp::MacChange { .. } => ("change own model", Sets),
            ChatOp::MacStart { .. } => ("start own model", Sets),
            ChatOp::MacStop { .. } => ("stop own model", Sets),
            ChatOp::MacUnload { .. } => ("unload a local model", Sets),
            ChatOp::New { .. } => ("new chat", Sets),
            ChatOp::Say { .. } => ("send message", Sets),
            ChatOp::GoOn { .. } => ("go on", Sets),
            ChatOp::AskAgain { .. } => ("ask again", Sets),
            ChatOp::Stop { .. } => ("stop chat", Sets),
            ChatOp::Rename { .. } => ("rename chat", Sets),
            ChatOp::Branch { .. } => ("new chat from a message", Sets),
            ChatOp::TurnFile { .. } => ("file changed by a reply", Shows),
            ChatOp::TurnFiles { .. } => ("files changed by a reply", Shows),
            ChatOp::Suggestion { .. } => ("change a chat suggestion", Sets),
            ChatOp::SaidAt { .. } => ("where a message is", Shows),
            ChatOp::Chapter { .. } => ("chapter of a chat", Sets),
            ChatOp::Model { .. } => ("choose model", Sets),
            ChatOp::Tune { .. } => ("tune chat", Sets),
            ChatOp::Usual { .. } => ("usual tuning", Sets),
            ChatOp::Plan { .. } => ("project chat", Shows),
            ChatOp::Lead { .. } => ("open project chat", Sets),
            ChatOp::Offers { .. } => ("chat proposals", Shows),
            ChatOp::TakeOffer { .. } => ("accept proposal", Stores),
            ChatOp::LeaveOffer { .. } => ("decline proposal", Stores),
        },
        Op::Window(WindowOp::DecideFrom { .. }) => ("decide from a message", Stores),
        Op::Window(WindowOp::FindInRooms { .. }) => ("find in rooms", Shows),
        Op::Window(WindowOp::RoomPage { .. }) => ("room page", Shows),
        Op::Window(WindowOp::SeenRoom { .. }) => ("seen room", Stores),
        Op::Window(WindowOp::ListRoom { .. }) => ("list room", Stores),
        Op::Window(WindowOp::Rows(_)) => ("rows", Shows),
        Op::Window(WindowOp::Bell(_)) => ("bell", Shows),
        Op::Window(WindowOp::SavedViews) => ("saved views", Shows),
        Op::Window(WindowOp::Favorites) => ("favorites", Shows),
        Op::Window(WindowOp::Snoozed) => ("snoozed", Shows),
        Op::Window(WindowOp::WaitingOnYou) => ("waiting on you", Shows),
        Op::Window(WindowOp::Basics) => ("basics", Shows),
        Op::Window(WindowOp::ProjectCourse { .. }) => ("project course", Shows),
        Op::Window(WindowOp::ProjectDay { .. }) => ("project day", Shows),
        Op::Window(WindowOp::ProjectUpdates { .. }) => ("project updates", Shows),
        Op::Window(WindowOp::UpdateVersions { .. }) => ("update versions", Shows),
        Op::Window(WindowOp::NamedIn { .. }) => ("named in", Shows),
        Op::Window(WindowOp::History { .. }) => ("history", Shows),
        Op::Window(WindowOp::CanGoBack { .. }) => ("can go back", Shows),
        Op::Window(WindowOp::HistoryTexts { .. }) => ("both texts in history", Shows),
        Op::Window(WindowOp::HasEvent(_)) => ("has event", Shows),
        Op::Window(WindowOp::ChangesSince { .. }) => ("changes since", Shows),
        // ---- What the screens read beside the rows ----
        Op::Window(WindowOp::Brain { .. }) => ("brain", Shows),
        Op::Window(WindowOp::Alike { .. }) => ("alike", Shows),
        Op::Window(WindowOp::ReadList { .. }) => ("read_list", Shows),
        Op::Window(WindowOp::MadeBy { .. }) => ("made by", Shows),
        Op::Window(WindowOp::InStatuses { .. }) => ("in statuses", Shows),
        Op::Window(WindowOp::TimeSpent { .. }) => ("time spent", Shows),
        Op::Window(WindowOp::AsText { .. }) => ("as text", Shows),
        Op::Window(WindowOp::InSettings { .. }) => ("in settings", Shows),
        Op::Window(WindowOp::Trash) => ("list the trash", Shows),
        Op::Window(WindowOp::BeforeTrash(_)) => ("before trash", Shows),
        Op::Window(WindowOp::Waiting) => ("waiting", Shows),
        Op::Window(WindowOp::Inbox { .. }) => ("inbox", Shows),
        Op::Window(WindowOp::Numbers) => ("numbers", Shows),
        Op::Window(WindowOp::MacNotices) => ("mac notices", Shows),
        Op::Window(WindowOp::AddLink { .. }) => ("add link", Sets),
        Op::Window(WindowOp::BeforeJoin { .. }) => ("before join", Shows),
        Op::Window(WindowOp::Looks) => ("looks", Shows),
        Op::Window(WindowOp::SetPref { .. }) => ("set pref", Stores),
        Op::Window(WindowOp::SetDraft { .. }) => ("set draft", Stores),
        Op::Window(WindowOp::Drafts) => ("drafts", Shows),
        Op::Window(WindowOp::DraftsNamed { .. }) => ("drafts named", Shows),
        Op::Window(WindowOp::GitHub) => ("github", Shows),
        Op::Window(WindowOp::ReposToChoose) => ("repos to choose", Shows),
        Op::Window(WindowOp::Worktrees) => ("worktrees", Shows),
        Op::Window(WindowOp::CodeFolders { .. }) => ("code folders", Shows),
        Op::Window(WindowOp::CodeLook { .. }) => ("code look", Shows),
        Op::Window(WindowOp::CodeFile { .. }) => ("code file", Shows),
        Op::Window(WindowOp::CodeTree { .. }) => ("code tree", Shows),
        Op::Window(WindowOp::OpenTool { .. }) => ("open tool", Shows),
        Op::Window(WindowOp::Fit { .. }) => ("fit", Shows),
        Op::Window(WindowOp::Crew) => ("crew", Shows),
        Op::Window(WindowOp::WorkOf { .. }) => ("work of", Shows),
        Op::Window(WindowOp::Accounts) => ("accounts", Shows),
        Op::Window(WindowOp::AddAccount(_)) => ("add account", Stores),
        Op::Window(WindowOp::RenameAccount { .. }) => ("rename account", Stores),
        Op::Window(WindowOp::RemoveAccount { .. }) => ("remove account", Sets),
        Op::Window(WindowOp::MoveCrew { .. }) => ("move crew", Stores),
        Op::Window(WindowOp::NameFolders) => ("name folders", Shows),
        Op::Window(WindowOp::AskAboutFolders { .. }) => ("ask about folders", Stores),
        Op::Window(WindowOp::AnswerNameFolder { .. }) => ("answer name folder", Stores),
        Op::Window(WindowOp::Hooks) => ("hooks", Shows),
        Op::Window(WindowOp::HookChange { .. }) => ("hook change", Shows),
        Op::Window(WindowOp::ChangeHooks { .. }) => ("change hooks", Sets),
        Op::Window(WindowOp::ExportPages { .. }) => ("export pages", Shows),
        Op::Window(WindowOp::PageCompare { .. }) => ("page compare", Shows),
        Op::Window(WindowOp::TextPageLinks { .. }) => ("text page links", Shows),
        Op::Window(WindowOp::IssuePageLinks { .. }) => ("issue page links", Shows),
        Op::Window(WindowOp::PageSince { .. }) => ("page since", Shows),
        Op::Window(WindowOp::SawPage { .. }) => ("saw page", Stores),
        Op::Window(WindowOp::PageNamedIn { .. }) => ("page named in", Shows),
        Op::Window(WindowOp::IssuesLines { .. }) => ("issues lines", Shows),
        Op::Window(WindowOp::PagesMap { .. }) => ("pages map", Shows),
        Op::Window(WindowOp::PageFile { .. }) => ("page file", Shows),
        Op::Window(WindowOp::FarPicture { .. }) => ("far picture", Shows),
        Op::Window(WindowOp::ProjectFiles { .. }) => ("project files", Shows),
        Op::Window(WindowOp::PickFolder { .. }) => ("pick folder", Shows),
        Op::Window(WindowOp::SaveAs { .. }) => ("save as", Shows),
        Op::Window(WindowOp::SaveMade { .. }) => ("save made", Shows),
        Op::Window(WindowOp::CutOut { .. }) => ("cut out", Sets),
        Op::Window(WindowOp::CanvasesOfChat { .. }) => ("canvases of chat", Shows),
        Op::Window(WindowOp::CanvasWasSent { .. }) => ("canvas was sent", Sets),
        Op::Window(WindowOp::OpenLink { .. }) => ("open link", Shows),
        Op::Window(WindowOp::OpenFile { .. }) => ("open file", Shows),
        Op::Window(WindowOp::ShowInFinder { .. }) => ("show in finder", Shows),
        Op::Window(WindowOp::Quick(what)) => {
            use nonlinear_wire::Quick;
            match what {
                Quick::Try { .. } | Quick::Check { .. } | Quick::Cancel { .. } | Quick::Off => {
                    ("quick add", Sets)
                }
                _ => ("quick add", Shows),
            }
        }
        Op::Window(WindowOp::NewWindow { .. }) => ("new window", Shows),
        // What belongs to the everyday app isn't changed from a backup that is looked into.
        Op::Window(WindowOp::CompanyKeys) => ("company keys", Shows),
        Op::Window(WindowOp::SaveCompanyKey { .. }) => ("save company key", Sets),
        Op::Window(WindowOp::AskCompanyKey { .. }) => ("ask company key", Sets),
        Op::Window(WindowOp::ForgetCompanyKey { .. }) => ("forget company key", Sets),
        Op::Window(WindowOp::AllKeysLimit { .. }) => ("all keys limit", Sets),
        Op::Window(WindowOp::KeyModels { refresh, .. }) => {
            ("key models", if *refresh { Sets } else { Shows })
        }
        Op::Window(WindowOp::PickKeyModel { .. }) => ("pick key model", Sets),
        Op::Window(WindowOp::AskLinearKey) => ("ask linear key", Sets),
        Op::Window(WindowOp::LinearKey) => ("linear key", Shows),
        Op::Window(WindowOp::PracticeDiscard) => ("practice discard", Sets),
        Op::Window(WindowOp::PracticeSaveReport { .. }) => ("practice save report", Shows),
        Op::Window(WindowOp::PracticeIssueUrl { .. }) => ("practice issue url", Shows),
        Op::Window(WindowOp::PracticeTeams) => ("practice teams", Shows),
        Op::Window(WindowOp::PracticeStart { .. }) => ("practice start", Sets),
        Op::Window(WindowOp::PracticeChoose(_)) => ("practice choose", Sets),
        Op::Window(WindowOp::PracticeProgress) => ("practice progress", Shows),
        Op::Window(WindowOp::PracticeStop) => ("practice stop", Sets),
        Op::Window(WindowOp::PracticeReport) => ("practice report", Shows),
        Op::Window(WindowOp::PracticeLook) => ("practice look", Shows),
        Op::Window(WindowOp::PracticeOpen) => ("practice open", Sets),
        Op::Window(WindowOp::PracticeThrowAway { .. }) => ("practice throw away", Sets),
        Op::Window(WindowOp::PracticeAgents { .. }) => ("practice agents", Sets),
        Op::Window(WindowOp::ForgetLinearKey) => ("forget linear key", Sets),
        Op::Window(WindowOp::SignIn { .. }) => ("sign in", Sets),
        Op::Window(WindowOp::AtLogin { on: Some(_) }) => ("at login", Sets),
        Op::Window(WindowOp::AtLogin { on: None }) => ("at login", Shows),
        Op::Window(WindowOp::NonLink) => ("link to non", Shows),
        Op::Window(WindowOp::LinkNon) => ("link non", Sets),
        Op::Window(WindowOp::Limits) => ("limits", Shows),
        Op::Window(WindowOp::Tokens { .. }) => ("tokens", Shows),
        Op::Window(WindowOp::SessionFolders) => ("session folders", Shows),
        Op::Window(WindowOp::CountTokens { .. }) => ("count tokens", Sets),
        Op::Window(WindowOp::WorkStats { .. }) => ("work stats", Shows),
        // A copy beside the data folder is made for it, so not from inside such a copy.
        Op::Window(WindowOp::LookInside { .. }) => ("look inside", Sets),
        Op::Window(WindowOp::KeptInCopies) => ("kept in copies", Shows),
        Op::Window(WindowOp::ShowKeptCopies) => ("show kept copies", Shows),
        Op::Window(WindowOp::CloseCopy) => ("close copy", Shows),
        Op::Window(WindowOp::AskToGoBack) => ("ask to go back", Shows),
        Op::Window(WindowOp::Backups) => ("backups", Shows),
        Op::Window(WindowOp::LookAtFolder { .. }) => ("look at folder", Shows),
        Op::Window(WindowOp::ShowBackups) => ("show backups", Shows),
        Op::Window(WindowOp::ShowFromBefore { .. }) => ("show from before", Shows),
        // What it takes away is beside the data folder, and a notice closes with it.
        Op::Window(WindowOp::TakeAwayLeftover) => ("take away leftover", Sets),
        Op::Window(WindowOp::BeforeGoingBack { .. }) => ("before going back", Shows),
        Op::Window(WindowOp::GoBack { .. }) => ("go back", Sets),
        Op::Window(WindowOp::MacShows) => ("mac shows", Shows),
        Op::Window(WindowOp::AskForNotices) => ("ask for notices", Sets),
        Op::Window(WindowOp::OpenNoticeSettings) => ("open notice settings", Shows),
        Op::Window(WindowOp::Tabs { .. }) => ("tabs", Shows),
        Op::Window(WindowOp::KeepTabs { .. }) => ("keep tabs", Sets),
        Op::Window(WindowOp::KeepLately { .. }) => ("keep lately", Sets),
        Op::Window(WindowOp::Lately) => ("lately", Shows),
        Op::Repo { .. } => ("repo", Looks),
        Op::Started { .. } => ("started", Works),
        Op::CheckLog { .. } => ("check log", Looks),
        Op::ToMerge { .. } => ("to merge", Works),
        Op::Owner(OwnerOp::MergeRules { .. }) => ("merge rules", Owner),
        Op::Owner(OwnerOp::WorkRepo { .. }) => ("work repo", Owner),
        Op::Owner(OwnerOp::WorkFolder { .. }) => ("work folder", Owner),
        Op::Owner(OwnerOp::MayMerge { .. }) => ("may merge", Owner),
        Op::Owner(OwnerOp::LinkPull { .. }) => ("link pull", Owner),
        Op::Owner(OwnerOp::TrustAuthor { .. }) => ("trust author", Owner),
        Op::Window(WindowOp::ReviewQueue { .. }) => ("review queue", Shows),
        Op::Window(WindowOp::IssueForPull { .. }) => ("issue for pull", Sets),
        Op::Window(WindowOp::SendReview(_)) => ("send review", Sets),
        Op::Window(WindowOp::PullReview { .. }) => ("pull review", Shows),
        Op::Window(WindowOp::ReviewFile { .. }) => ("review file", Shows),
        Op::Window(WindowOp::GitWork { .. }) => ("git work", Shows),
        Op::Window(WindowOp::WhereItWouldStart { .. }) => ("where it would start", Shows),
        Op::Window(WindowOp::ShowFolder { .. }) => ("show folder", Shows),
        Op::Owner(OwnerOp::GoesFirst { .. }) => ("goes first", Owner),
        Op::Window(WindowOp::SharedWork { .. }) => ("shared work", Shows),
        Op::Window(WindowOp::CodeOpen { .. }) => ("code open", Shows),
        Op::Window(WindowOp::CodeSave { .. }) => ("code save", Sets),
        Op::Window(WindowOp::CodeDrafts { .. }) => ("code drafts", Shows),
        Op::Window(WindowOp::CodeDraft { .. }) => ("code draft", Sets),
        Op::Window(WindowOp::CodeFind { .. }) => ("code find", Shows),
        Op::Window(WindowOp::CodeRuns { .. }) => ("code runs", Shows),
        Op::Window(WindowOp::CodeRunText { .. }) => ("code run text", Shows),
        Op::Window(WindowOp::CodeRunPane { .. }) => ("code run pane", Sets),
        Op::Window(WindowOp::CodeRunStop { .. }) => ("code run stop", Sets),
        Op::Window(WindowOp::CodeRunLast { .. }) => ("code run last", Shows),
        Op::Window(WindowOp::CodeRunSend { .. }) => ("code run send", Stores),
        Op::Window(WindowOp::Tools) => ("tools", Shows),
        Op::Window(WindowOp::SetChatContext { .. }) => ("set chat context", Stores),
        Op::Window(WindowOp::SameTool { .. }) => ("same tool", Stores),
        Op::Find { .. } => ("find", Looks),
        Op::Map { .. } => ("map", Looks),
        Op::Window(WindowOp::Finding) => ("finding", Shows),
        Op::Window(WindowOp::ChangeFinding(_)) => ("change finding", Sets),
    }
}

/// Refuses whoever may not do this. The core refuses them too.
pub(crate) fn allowed(caller: Caller, needs: Needs) -> Result<(), Refusal> {
    match (caller, needs) {
        (Caller::Window, _)
        | (Caller::Quick, Needs::Looks | Needs::Shows | Needs::Owner | Needs::Stores)
        | (Caller::Owner, Needs::Looks | Needs::Works | Needs::Shift | Needs::Owner)
        | (Caller::Crew(_), Needs::Looks | Needs::Works | Needs::Shift)
        | (Caller::ReadOnly, Needs::Looks) => Ok(()),
        (Caller::Quick, _) => Err(only_the_window()),
        (Caller::Companion(_), _) => Err(CoreError::UnknownKey.into()),
        (Caller::Crew(_), Needs::Owner) => Err(Refusal::forbidden(
            "Only the owner can do this. Ask the owner if you need it.",
        )),
        (Caller::ReadOnly, Needs::Works | Needs::Shift | Needs::Owner) => Err(Refusal::forbidden(
            "This key is read-only. Use a crew member's key to make changes.",
        )),
        (
            Caller::Owner | Caller::Crew(_) | Caller::ReadOnly,
            Needs::Shows | Needs::Stores | Needs::Sets,
        ) => Err(only_the_window()),
    }
}

pub(crate) fn only_the_window() -> Refusal {
    Refusal::forbidden("Only Nonlinear's own window can do this. Ask the owner if you need it.")
}

/// Refuses every change to a backup that was opened to look into, whoever asks. And every
/// change while Nonlinear goes back to a backup: it would be gone without a word. The store
/// refuses those too. Here it is for what changes something without it, and so that nobody
/// waits for a turn first.
pub(crate) fn can_change(app: &App, needs: Needs) -> Result<(), Refusal> {
    if !needs.changes_something() {
        return Ok(());
    }
    if app.is_only_looked_at() {
        return Err(Refusal::forbidden(
            "Backup previews are read-only. Make changes in your regular Nonlinear window.",
        ));
    }
    Ok(app.store.takes_changes()?)
}

/// A call as it arrived.
pub(crate) struct Arrived {
    /// For the log.
    pub name: &'static str,
    /// The agent itself reads the answer.
    is_read: bool,
    needs: Needs,
    request_id: Uuid,
    place: Place,
    with: Option<RunsWith>,
    op: Result<Op, serde_json::Error>,
    /// Whether the process that it names, if it names one, is there and is that one.
    is_there: bool,
}

impl Arrived {
    pub(crate) fn needs_event(&self) -> Option<Uuid> {
        matches!(
            &self.op,
            Ok(Op::Comment { .. }
                | Op::Say(nonlinear_wire::Say {
                    room: nonlinear_wire::RoomId::Issue(_),
                    ..
                })
                | Op::Attach { .. }
                | Op::AttachToPage { .. }
                | Op::NewPage(_)
                | Op::Window(WindowOp::AddLink { .. } | WindowOp::CodeRunSend { .. })
                | Op::Owner(
                    OwnerOp::AddTeam { .. }
                        | OwnerOp::AddTeamLike { .. }
                        | OwnerOp::AddStatus { .. }
                        | OwnerOp::AddProject(_)
                        | OwnerOp::DuplicatePage { .. }
                        | OwnerOp::SettleNote { .. }
                        | OwnerOp::SkipAutomation { .. }
                ))
        )
        .then_some(self.request_id)
    }

    /// Reads a call in two steps, so that one this server doesn't know still says
    /// where it comes from, and counts as a sign of life.
    pub(crate) fn read(bytes: &[u8]) -> Result<Arrived, Refusal> {
        let call: Call<Value> =
            serde_json::from_slice(bytes).map_err(|why| Refusal::unreadable(&why))?;
        // These calls are just a word. If somebody sent a key with one, even
        // the reason serde gives for refusing the argument could repeat it.
        if let Some(fields) = call.op.get("window").and_then(Value::as_object)
            && ["ask_linear_key", "linear_key", "forget_linear_key"]
                .iter()
                .any(|name| fields.contains_key(*name))
        {
            return Err(Refusal::invalid(
                "These calls take no arguments. Paste the key only in the Mac's own window.",
            ));
        }
        let op = Op::deserialize(&call.op);
        if op.is_err()
            && call
                .op
                .get("window")
                .and_then(Value::as_object)
                .is_some_and(|fields| fields.keys().any(|name| name.contains("key")))
        {
            return Err(Refusal::invalid(
                "Check the settings. Paste keys only in the Mac's password field.",
            ));
        }
        let (name, needs) = op.as_ref().map_or((UNREADABLE, Needs::Looks), rule);
        Ok(Arrived {
            name,
            is_read: call.is_read,
            needs,
            request_id: call.request_id,
            place: call.place,
            with: call.with,
            op,
            is_there: false,
        })
    }

    /// A hook can show a refusal, but never the notice beside it.
    pub(crate) fn reads_refusal(&self) -> bool {
        self.is_read && !matches!(self.op, Ok(Op::Run(_) | Op::Runs(_)))
    }
}

/// What a call gives back, whether the agent sees the notice beside it, and what else whoever
/// asked has to hear with it.
pub(crate) type Answered = (Value, bool, Option<Newest>, Option<Beside>);

/// What stands beside an answer, so that an older program still reads that as ever.
#[derive(Debug)]
pub(crate) enum Beside {
    Next(Option<HeldForOwner>, bool),
    Filed(Vec<Filed>),
    Undo(i64),
}

/// Answers a call.
pub(crate) async fn answer(
    app: &Arc<App>,
    caller: Caller,
    call: Arrived,
    link: Option<&Link>,
    spot: &mut Option<Spot>,
) -> Result<Answered, Refusal> {
    // Check the actual operation before a stored answer or a Mac request can be reached.
    if caller == Caller::Quick {
        use nonlinear_wire::{Quick, Rows};
        let can = match &call.op {
            Ok(Op::Window(
                WindowOp::Basics
                | WindowOp::Rows(Rows::Current { team: None })
                | WindowOp::Looks
                | WindowOp::Drafts
                | WindowOp::DraftsNamed { .. }
                | WindowOp::HasEvent(_)
                | WindowOp::ChangesSince { .. }
                | WindowOp::Alike { parent: None, .. }
                | WindowOp::Quick(
                    Quick::Hide | Quick::Fit { .. } | Quick::Open { .. } | Quick::Shortcut,
                ),
            )) => true,
            Ok(Op::Window(WindowOp::MadeBy { requests })) => requests.len() == 1,
            Ok(Op::Owner(OwnerOp::FileIssue {
                issue,
                template: None,
                blocked_by,
                ..
            })) => issue.files.is_empty() && issue.parent.is_none() && blocked_by.is_empty(),
            Ok(Op::Window(WindowOp::SetPref { key, value })) => {
                key == "new.last"
                    || (key == "quick.open"
                        && value.as_str().is_some_and(|id| id.starts_with("quick-")))
            }
            Ok(Op::Window(WindowOp::SetDraft { key, .. })) => key.starts_with("draft.new-"),
            _ => false,
        };
        if !can {
            return Err(Refusal::forbidden(
                "Open the main Nonlinear window to do that.",
            ));
        }
    }
    if app.is_practice()
        && matches!(
            &call.op,
            Ok(
                Op::Window(WindowOp::Quick(_) | WindowOp::FinishShapes { .. })
                    | Op::CanvasNew(_)
                    | Op::CanvasDraw(_)
                    | Op::CanvasUndo { .. }
                    | Op::CanvasRelease { .. }
                    | Op::CanvasScreen(_)
                    | Op::CanvasPicture(_)
                    | Op::Owner(
                        OwnerOp::ChangePart(_)
                            | OwnerOp::ScreenBack { .. }
                            | OwnerOp::CanvasBack { .. }
                            | OwnerOp::AskScreens(_)
                            | OwnerOp::AskInstead(_)
                            | OwnerOp::GiveNote { .. }
                            | OwnerOp::AskOpinions(_)
                    )
                    | Op::AddNote(_)
                    | Op::AnswerNote { .. }
                    | Op::Owner(
                        OwnerOp::SettleNote { .. }
                            | OwnerOp::PlaceNote { .. }
                            | OwnerOp::NoteToIssue { .. }
                            | OwnerOp::PickToIssue { .. }
                            | OwnerOp::AddToIssue { .. }
                    )
                    | Op::Run(_)
                    | Op::Runs(_)
                    | Op::Owner(OwnerOp::BackUpNow | OwnerOp::SetSecondBackupFolder { .. })
            )
        )
    {
        return Err(crate::practice::everyday_only());
    }
    // An agent's work waits for its turn before we say what an earlier try did.
    if let Err(refusal) = can_change(app, call.needs)
        && (app.is_only_looked_at()
            || !matches!((caller, call.needs), (Caller::Crew(_), Needs::Works)))
    {
        // Only a stored request may pass the pause. The store checks the
        // operation and input before returning the answer. Calls that act
        // outside the store must never run just because an ID was reused.
        let stored = match &call.op {
            Ok(Op::Window(_)) => call.needs == Needs::Stores,
            Ok(Op::Owner(OwnerOp::BackUpNow)) | Err(_) => false,
            Ok(_) => true,
        };
        if app.is_only_looked_at() || !stored {
            return Err(refusal);
        }
        allowed(caller, call.needs)?;
        let store = app.store.clone();
        let ctx = Ctx {
            actor: caller.actor(),
            session: None,
            request_id: Some(call.request_id),
        };
        if !blocking(move || store.has_answered(&ctx)).await?? {
            return Err(refusal);
        }
    }
    let call = match (caller, &app.settings.window, call) {
        // A terminal has no owner key on the everyday data. Only the Mac's
        // confirmation authorizes this one request, never a crew key or a tool.
        (
            Caller::ReadOnly,
            Some(window),
            Arrived {
                op:
                    Ok(Op::AskPause {
                        what,
                        until,
                        resume,
                    }),
                request_id,
                ..
            },
        ) if !app.is_practice() => {
            let answer =
                window::ask_pause(app, window, link, request_id, what, until, resume).await?;
            return Ok((answer, false, None, None));
        }
        (
            Caller::Window | Caller::Quick,
            Some(window),
            Arrived {
                op: Ok(Op::Window(op)),
                request_id,
                ..
            },
        ) => {
            let ctx = Ctx {
                actor: caller.actor(),
                session: None,
                request_id: Some(request_id),
            };
            let mut newest = None;
            let answer = window::answer(
                app,
                window,
                op,
                ctx,
                link,
                &mut newest,
                caller == Caller::Quick,
            )
            .await?;
            return Ok((answer, false, newest, None));
        }
        (_, _, call) => call,
    };
    // A wait must hold neither a place in the store nor a turn for the agent.
    if let Ok(Op::Wait {
        canvas,
        after: Some(at),
        hold_ms: Some(ms),
    }) = &call.op
        && *ms > 0
    {
        let limit = Duration::from_millis(u64::from((*ms).min(10_000)));
        let news = async {
            // A timeout asks the same question once more, including any pending note.
            let news = timeout(limit, app.live.after(*at));
            let has_gone = async {
                match link {
                    Some(link) => link.has_gone().await,
                    None => pending().await,
                }
            };
            tokio::select! { _ = news => (), () = has_gone => () }
        };
        if let Caller::Crew(crew) = caller {
            let wait = Waits::begin(&app.live, crew, *canvas);
            if wait.has_to_end_before(news).await
                && let Some(link) = link
            {
                link.waits_no_longer();
            }
        } else {
            news.await;
        }
    }
    // Wait for the owner before taking a place among calls using the store.
    let confirmed = if let Ok(Op::Owner(OwnerOp::Undo { event, .. })) = &call.op {
        allowed(caller, call.needs)?;
        window::takes_its_time(link);
        let ctx = Ctx {
            actor: caller.actor(),
            session: None,
            request_id: Some(call.request_id),
        };
        let event = *event;
        let app = Arc::clone(app);
        blocking(move || {
            app.in_place()?;
            if !app.store.has_answered(&ctx)?
                && let Some(question) = app.store.permission_undo_question(event)?
            {
                crate::chats::runner::confirm_permissions(&app, question, false)?;
                return Ok::<_, Refusal>(true);
            }
            Ok(false)
        })
        .await??
    } else {
        false
    };
    // Neither must one that waits for a window.
    let seen = match &call.op {
        Ok(op) if allowed(caller, call.needs).is_ok() => {
            canvas_asks::ask(app, caller.actor(), op, link).await
        }
        _ => None,
    };
    // Where it comes from is looked up while nobody waits for it.
    let visitor = visitor(app, caller, &call.place).await;
    if let Ok(Some(who)) = &visitor {
        *spot = Some(who.spot.clone());
    }
    // So is the process that it speaks of. That can take a while on a busy Mac, and the agent's
    // next command doesn't wait for it.
    let is_there = match &call.op {
        Ok(Op::RunsAs {
            process: Some(said),
        }) => {
            let (what_runs, said) = (app.settings.what_runs, said.clone());
            blocking(move || still_runs::is_there(what_runs, said)).await?
        }
        _ => false,
    };
    let launcher = if matches!(call.op, Ok(Op::SignOn { wrapped: true, .. }))
        && app.settings.window.is_some()
        && let Caller::Crew(crew) = caller
        && let Some(ends) = link.and_then(Link::ends)
        && let Some(run) = call.place.session.clone()
    {
        // The companion will name this process again. Neither its word alone
        // nor a slow system lookup may hold up the start.
        let look = blocking(move || crate::running::launcher(ends));
        match timeout(Duration::from_millis(500), look).await {
            Ok(Ok(Some(process))) => Some((crew, run, process)),
            _ => None,
        }
    } else {
        None
    };
    let call = Arrived { is_there, ..call };
    // Then comes its turn, from finding its session to the end, and only then a
    // place among those that are worked on. So whoever has a place waits for no
    // turn, and the places can't fill up with calls that wait for one without a
    // place. Nor can the changes of one agent take more than one of them.
    let turn = match caller {
        // Looking changes nothing, so it waits for nobody.
        Caller::Crew(crew) if call.needs != Needs::Looks => Some(app.turns.wait_for(crew).await),
        Caller::Crew(_)
        | Caller::Quick
        | Caller::Window
        | Caller::Owner
        | Caller::ReadOnly
        | Caller::Companion(_) => None,
    };
    let check = if let Ok(Op::CheckLog { id, job }) = &call.op {
        window::takes_its_time(link);
        Some((Arc::clone(app), id.clone(), job.clone()))
    } else {
        None
    };
    let place = Arc::clone(&app.at_once).acquire_owned().await.ok();
    let app = Arc::clone(app);
    let link = link.cloned();
    let mut answer = blocking(move || {
        if confirmed {
            window::still_waiting(&app, link.as_ref())?;
        }
        let review = match &call.op {
            Ok(Op::Review { id, .. }) => Some(id.clone()),
            _ => None,
        };
        let answer = work_on(&app, caller, call, visitor, seen);
        if let Some(id) = review
            && answer.is_ok()
        {
            crate::chats::review(&app, &id);
        }
        if let (Some((crew, run, process)), Ok((Value::String(session), ..))) = (launcher, &answer)
        {
            crate::running::signed_on(&app, crew, &run, session, process);
        }
        // Not before it is done, whether or not anybody still waits for it.
        drop((place, turn));
        answer
    })
    .await??;
    // Only after the ordinary checks on the call, and outside the store.
    if let Some((app, id, job)) = check {
        let Value::String(repo) = answer.0 else {
            return Err(Refusal::crashed());
        };
        let text = app.github.check_log(&app, &repo, &job).await?;
        blocking(move || {
            app.in_place()?;
            let ctx = Ctx {
                actor: caller.actor(),
                session: None,
                request_id: None,
            };
            if app.store.check_job(&ctx, &id, &job)? != repo {
                return Err(Refusal::invalid(
                    "The repository changed. Check the issue again.",
                ));
            }
            Ok::<_, Refusal>(())
        })
        .await??;
        answer.0 = Value::String(if caller == Caller::Window {
            text
        } else {
            nonlinear_wire::quoted_from(&text, true)
        });
    }
    Ok(answer)
}

/// Does what a call asks for, once it is its turn.
fn work_on(
    app: &App,
    caller: Caller,
    call: Arrived,
    visitor: Result<Option<Visitor>, Refusal>,
    seen: Option<Result<Seen, Refusal>>,
) -> Result<Answered, Refusal> {
    let Arrived { needs, op, .. } = call;
    let writing_page = matches!(&op, Ok(Op::WritePage(_)));
    let answer = || {
        // Again, because it may have waited. So may the agent have been retired since its key
        // was looked at, and then it doesn't get to look at anything either.
        app.in_place()?;
        if let Caller::Companion(key) = caller {
            // No ordinary call, hook, notice or session lookup for a retired key.
            let Ok(Op::Run(report @ (Report::Running | Report::Ended))) = op else {
                return Err(CoreError::UnknownKey.into());
            };
            let place = &call.place;
            let Some(run) = &place.session else {
                return Err(CoreError::UnknownKey.into());
            };
            if place.program_run.is_some() || place.settings.is_some() || visitor.is_err() {
                return Err(CoreError::UnknownKey.into());
            }
            let reported = app.store.report_after_retirement(key, run, report);
            return Ok((value(reported)?, false, None, None));
        }
        app.store.still_here(caller.actor())?;
        let mut asked = Asked {
            app,
            caller,
            place: &call.place,
            with: call.with.as_ref(),
            is_there: call.is_there,
            visitor: None,
            is_read: call.is_read,
            seen,
            ctx: Ctx {
                actor: caller.actor(),
                session: None,
                request_id: Some(call.request_id),
            },
        };
        if matches!((caller, needs), (Caller::Crew(_), Needs::Works))
            && let Err(refusal) = can_change(app, needs)
            && !app.store.has_answered(&asked.ctx)?
        {
            return Err(refusal);
        }
        let session = match visitor {
            // Signing on again needs to know where it is, too.
            Err(why) if matches!(op, Ok(Op::SignOn { .. })) => return Err(why),
            Err(why) => Err(why),
            Ok(visitor) => {
                asked.visitor = visitor;
                asked.find_session(&op, needs)
            }
        };
        let mut repeated = false;
        asked.ctx.session = match session {
            // It gets its first answer again, whoever is on shift here by now.
            Err(_) if needs != Needs::Looks && app.store.has_answered(&asked.ctx)? => {
                repeated = true;
                None
            }
            session => session?,
        };
        let op = op.map_err(|why| Refusal::unreadable(&why))?;
        allowed(caller, needs)?;
        if needs == Needs::Works && !repeated {
            asked.come_on_shift(&op)?;
        }
        let mut newest = None;
        let mut beside = None;
        let ok = asked.carry_out(op, &mut newest, &mut beside)?;
        Ok((ok, asked.is_read, newest, beside))
    };
    answer().map_err(|refusal| {
        // Only an agent's changes wait for one another. If the answer was lost,
        // check both the saved replies and the history before saying nothing changed.
        let nothing_done = match (caller, needs) {
            (Caller::Window, Needs::Works) if writing_page => app
                .store
                .nothing_saved_by(caller.actor(), call.request_id)
                .unwrap_or(false),
            (Caller::Crew(crew), Needs::Works) => app
                .store
                .request_changed_nothing(crew, call.request_id)
                .unwrap_or(false),
            _ => false,
        };
        let refusal = Refusal {
            nothing_done,
            ..refusal
        };
        let broke = refusal.status == StatusCode::INTERNAL_SERVER_ERROR;
        if !broke || app.in_place().is_ok() {
            return refusal;
        }
        // The folder went away in the middle. The words say what was done.
        Refusal {
            status: StatusCode::SERVICE_UNAVAILABLE,
            ..refusal
        }
    })
}

/// How many look-ups of one folder may wait for its disk at once, and how many of all folders
/// together. Each keeps a thread until the disk answers, which may be never, and there are 512
/// for everything that the server does. Whoever is behind them waits without one.
const AT_ONE_FOLDER: usize = 8;
const AT_ALL_FOLDERS: usize = 256;

/// A folder that a request comes from, and its worktree.
type ComesFrom = (PathBuf, Option<PathBuf>);

/// The folders that are being looked up.
pub(crate) struct LookingUp {
    each: Mutex<BTreeMap<ComesFrom, Arc<Semaphore>>>,
    all: Arc<Semaphore>,
}

impl Default for LookingUp {
    fn default() -> LookingUp {
        LookingUp {
            each: Mutex::default(),
            all: Arc::new(Semaphore::new(AT_ALL_FOLDERS)),
        }
    }
}

impl LookingUp {
    /// Waits for a turn at this folder, and only then for one of all, so that a folder on a bad
    /// disk takes no more of those than it may use. `others` is so while only other folders are
    /// in the way.
    async fn turn(&self, place: &Place, others: &AtomicBool) -> Option<[OwnedSemaphorePermit; 2]> {
        let here = {
            let mut each = self.each.lock().unwrap_or_else(PoisonError::into_inner);
            // Nobody has one of the others in hand or waits for it.
            each.retain(|_, turns| Arc::strong_count(turns) > 1);
            let from = (place.folder.clone(), place.worktree.clone());
            let turns = each.entry(from);
            Arc::clone(turns.or_insert_with(|| Arc::new(Semaphore::new(AT_ONE_FOLDER))))
        };
        let here = here.acquire_owned().await.ok()?;
        others.store(true, Ordering::SeqCst);
        let all = Arc::clone(&self.all).acquire_owned().await.ok()?;
        others.store(false, Ordering::SeqCst);
        Some([here, all])
    }
}

/// An agent that asks for something, and where it is.
pub(crate) struct Visitor {
    crew: i64,
    spot: Spot,
}

/// Finds out which agent a request comes from, if it is one's, and where that is.
/// Its disk may never answer, and only this one request waits for that.
pub(crate) async fn visitor(
    app: &App,
    caller: Caller,
    place: &Place,
) -> Result<Option<Visitor>, Refusal> {
    readable(place)?;
    let Caller::Crew(crew) = caller else {
        return Ok(None);
    };
    // Nobody works in a backup, and a sign of life would change it.
    if app.is_only_looked_at() {
        return Ok(None);
    }
    let (look_up, from) = (app.settings.look_up, place.clone());
    let others = AtomicBool::new(false);
    let looked = async {
        let turn = app.looking_up.turn(place, &others).await;
        blocking(move || {
            let spot = look_up(&from);
            // Not before the disk has answered, also if nobody waits for it any more.
            drop(turn);
            spot
        })
        .await
    };
    match timeout(LOOK_UP, looked).await {
        Ok(spot) => Ok(Some(Visitor { crew, spot: spot?? })),
        Err(_) if others.load(Ordering::SeqCst) => Err(Refusal::invalid(
            "Nonlinear couldn't check your folder. Nothing was done. Too many other folders are on \
             an unresponsive disk. Carry on with your work and try again later. The owner can wake \
             or eject that disk.",
        )),
        Err(_) => Err(Refusal::invalid(
            "Your working folder didn't respond. Nothing was done. The disk may be asleep or \
             disconnected. Try again in a moment or work in another folder.",
        )),
    }
}

/// Finds the session that an agent's request comes from, and notes that the
/// agent is there. That is so whatever becomes of the request.
pub(crate) fn visit(store: &Store, needs: Needs, who: &Visitor) -> Result<Option<String>, Refusal> {
    // Where a run has ended, a look that names no run is nobody's that is known. It sees
    // what is there, and is no sign of anybody. But it may be an agent that goes on, so
    // what is there waits longer. That matters less than what was asked for.
    if needs == Needs::Looks
        && let Some(session) = store.left_by_a_run(who.crew, &who.spot)?
    {
        let _ = store.looked_at(&session);
        return Ok(Some(session));
    }
    let session = match store.session_for(who.crew, &who.spot) {
        // Which run this is can't be noted, such as on a full disk. Looking goes
        // on. A change could be another run's, and waits until it can be.
        Err(CoreError::Internal(_) | CoreError::Stopping) if needs == Needs::Looks => {
            return Ok(store.session_to_look(who.crew, &who.spot)?);
        }
        session => session?,
    };
    // What was asked for matters more than this.
    let _ = match &session {
        // Whoever looks something up somewhere else doesn't work there.
        Some(session) if needs == Needs::Looks => store.heard(session, Sign::Command).map(drop),
        Some(session) => store.asked_from(session, &who.spot),
        None => store.asked_elsewhere(who.crew, &who.spot),
    };
    Ok(session)
}

/// Refuses a place with a name in it that says nothing, says too much or hides
/// something. Other agents and the owner get to see them. The core looks at where
/// a folder really is.
fn readable(place: &Place) -> Result<(), Refusal> {
    let path = |path: &Path| path.to_string_lossy().into_owned();
    let settings = match &place.settings {
        Some(SettingsOf::Folder(folder)) => Some(folder.as_path()),
        Some(SettingsOf::Usual) | None => None,
    };
    for (field, limit, text) in [
        ("program", LABEL_LIMIT, Some(place.program.clone())),
        ("session", LABEL_LIMIT, place.session.clone()),
        ("program_run", LABEL_LIMIT, place.program_run.clone()),
        ("folder", PATH_LIMIT, Some(path(&place.folder))),
        ("worktree", PATH_LIMIT, place.worktree.as_deref().map(path)),
        ("settings", PATH_LIMIT, settings.map(path)),
    ] {
        let fits = text.is_none_or(|text| {
            !text.trim().is_empty() && text.chars().count() <= limit && is_readable_line(&text)
        });
        if !fits {
            return Err(Refusal::invalid(format!(
                "In the call's place, \"{field}\" has to be one line of 1 to {limit} characters, \
                 and none of them invisible."
            )));
        }
    }
    Ok(())
}

/// A call that its caller may make.
struct Asked<'a> {
    app: &'a App,
    caller: Caller,
    place: &'a Place,
    /// As in `Arrived`.
    is_there: bool,
    /// The agent, if one asks and it is known where it is.
    visitor: Option<Visitor>,
    is_read: bool,
    /// As in `Call`.
    with: Option<&'a RunsWith>,
    /// What a window said, for a call that needs one.
    seen: Option<Result<Seen, Refusal>>,
    ctx: Ctx,
}

impl Asked<'_> {
    /// The session that the call comes from, if there is one.
    fn find_session(
        &self,
        op: &Result<Op, serde_json::Error>,
        needs: Needs,
    ) -> Result<Option<String>, Refusal> {
        let store = &self.app.store;
        match (op, &self.visitor) {
            // By hand it can be an agent that has gone on somewhere else and is refused
            // there. What was asked for matters more than to note that.
            (
                Ok(Op::SignOn {
                    hooked: false,
                    wrapped: false,
                    ..
                }),
                Some(who),
            ) => {
                let _ = store.asked_elsewhere(who.crew, &who.spot);
                Ok(None)
            }
            // Signing on finds its session itself, and may take one over. What is
            // said about a run may be about none that is known, and then it is no
            // sign of life for the one that is here. Which account an agent runs on is asked
            // before its program is there, and is about no session at all. Nor is whether a name
            // counts, before anybody has it.
            (_, None)
            | (
                Ok(
                    Op::SignOn { .. }
                    | Op::RunsAs { .. }
                    | Op::Run(_)
                    | Op::Runs(_)
                    | Op::RunsOn
                    | Op::NameInFolder { .. },
                ),
                _,
            ) => Ok(None),
            // Check that another run isn't answering for this one. The command or hook
            // that printed the notice already counted. Its receipt says nothing more.
            // A refused start can acknowledge its own stop without a shift.
            // stop_notice matches both the place and the stop under the writer.
            (Ok(Op::Told { notice }), _) if notice.stop.is_some() => Ok(None),
            (Ok(Op::Told { .. }), Some(who)) => Ok(store.session_to_look(who.crew, &who.spot)?),
            // That it is there is all that is asked for, so it is noted later.
            (Ok(Op::Heard { .. }), Some(who)) => Ok(store.session_for(who.crew, &who.spot)?),
            (_, Some(who)) => visit(store, needs, who),
        }
    }

    /// Starts a session for an agent that changes something and has none.
    fn come_on_shift(&mut self, op: &Op) -> Result<(), Refusal> {
        let Some(who) = &self.visitor else {
            return Ok(());
        };
        let store = &self.app.store;
        // Looked up again: noting the sign of life may have ended the last claim
        // of a session that started by itself, and the session with it.
        self.ctx.session = store.session_for(who.crew, &who.spot)?;
        // A first claim starts its own session in the same transaction.
        // Repeating a request that was answered does nothing, so it needs none.
        if self.ctx.session.is_none()
            && !matches!(op, Op::Claim { .. })
            && !(store.work_stopped() && matches!(op, Op::Comment { .. } | Op::Handoff { .. }))
            && !store.has_answered(&self.ctx)?
        {
            let on = self.signing_on(false, false, false);
            self.ctx.session = Some(store.start_session_at(who.crew, on, &who.spot)?);
        }
        Ok(())
    }

    fn signing_on(&self, hooked: bool, wrapped: bool, take_over: bool) -> SignOn {
        SignOn {
            program: self.place.program.clone(),
            folder: self.place.folder.clone(),
            worktree: self.place.worktree.clone(),
            external_id: self.place.session.clone(),
            hooked,
            wrapped,
            take_over,
        }
    }

    fn sign_on(&self, on: SignOn) -> Result<String, Refusal> {
        let Some(who) = &self.visitor else {
            return Err(not_an_agent());
        };
        let store = &self.app.store;
        let session = store.sign_on_at(&self.ctx, &on, &who.spot)?;
        let open = store.session_for(who.crew, &who.spot)?;
        if open.as_ref() == Some(&session) {
            return Ok(session);
        }
        // A repeated request gets the first answer again, and that session has
        // ended since. Whoever took over from it meanwhile stays.
        let ctx = Ctx {
            request_id: None,
            ..self.ctx.clone()
        };
        let again = SignOn {
            take_over: false,
            ..on
        };
        Ok(store.sign_on_at(&ctx, &again, &who.spot)?)
    }

    /// Notes with which model the run works, if the call says it. That it can't be noted is no
    /// trouble of the agent's.
    fn runs_with(&self, by: ToldBy) {
        let (Some(with), Some(who)) = (self.with, &self.visitor) else {
            return;
        };
        if let Err(error) = self.app.store.runs_with(&who.spot, with, by) {
            let log = &self.app.settings.log;
            log.line(format!("the model of a run couldn't be noted: {error}"));
        }
    }

    /// The number of the crew member that asks.
    fn crew(&self) -> Result<i64, Refusal> {
        match self.caller {
            Caller::Crew(id) => Ok(id),
            Caller::Quick
            | Caller::Window
            | Caller::Owner
            | Caller::ReadOnly
            | Caller::Companion(_) => Err(not_an_agent()),
        }
    }

    /// Notes which process the program of `non run` is. If this server couldn't check that just
    /// now, the companion says it again. If even that one can't say it, the log has a line about
    /// this run, as long as it isn't over: from then on only its companion shows that it is there.
    fn runs_as(&self, process: Option<Process>) -> Result<bool, Refusal> {
        let who = self.visitor.as_ref().ok_or_else(not_an_agent)?;
        let Some(run) = &self.place.session else {
            return Ok(false);
        };
        let store = &self.app.store;
        let Some(process) = process else {
            let nameless = store.nameless()?;
            let runs = nameless.iter().any(|it| it.is_run_of(who.crew, run));
            let told = self.app.unnamed.lock();
            let mut told = told.unwrap_or_else(PoisonError::into_inner);
            if runs && told.insert(run.clone()) {
                self.app.settings.log.line(still_runs::NAMELESS);
            }
            return Ok(false);
        };
        let known = self.is_there && store.runs_as(who.crew, run, &process)?;
        if known {
            crate::running::confirmed(self.app, who.crew, run, &process);
        }
        Ok(known)
    }

    fn carry_out(
        &mut self,
        op: Op,
        newest: &mut Option<Newest>,
        beside: &mut Option<Beside>,
    ) -> Result<Value, Refusal> {
        let seen = self.seen.take();
        let (store, ctx) = (&self.app.store, &self.ctx);
        match op {
            Op::CanvasShot(_) | Op::CanvasCheck(_) => {
                let seen = seen.unwrap_or_else(|| Err(Refusal::crashed()))?;
                canvas_asks::give(self.app, ctx.actor, &op, &seen)
            }
            Op::Wait { canvas, after, .. } => value(store.canvas_news(ctx.actor, canvas, after)),
            Op::Canvas { id, at } => {
                let mut view = store.canvas(ctx.actor, id, at)?;
                if at.is_none() && self.caller != Caller::Window {
                    let on = self.app.live.canvas_asks.pointed(id);
                    view.pointing = store.pointed(ctx.actor, id, on)?;
                }
                value(Ok(view))
            }
            Op::CanvasList(of) => value(store.canvases(ctx.actor, of)),
            Op::CanvasNew(new) => value(store.add_canvas(ctx, new)),
            Op::CanvasDraw(draw) => {
                if self.caller != Caller::Window
                    && draw
                        .steps
                        .iter()
                        .any(|s| matches!(s, nonlinear_wire::CanvasStep::Whole(_)))
                {
                    return Err(only_the_window());
                }
                value(store.draw(ctx, draw))
            }
            Op::CanvasUndo {
                canvas,
                change,
                anyway,
            } => value(store.canvas_undo(ctx, canvas, change, anyway.as_deref())),
            Op::CanvasRelease {
                canvas,
                thing,
                why,
                request,
            } => value(store.end_wait(ctx, canvas, &thing, &why, request)),
            Op::CanvasScreen(new) => value(store.put_screen(ctx, new)),
            Op::CanvasHtml {
                canvas,
                thing,
                version,
                part,
                to_save,
                beside,
            } => value(if to_save == Some(true) {
                // First: nothing else that is asked for skips this check.
                store.screen_to_save(ctx.actor, canvas, &thing, version, part.as_deref())
            } else if let Some(other) = beside {
                store.screen_beside(ctx.actor, canvas, &thing, version, other)
            } else {
                store.screen_view(ctx.actor, canvas, &thing, version, part.as_deref())
            }),
            Op::CanvasPicture(new) => {
                // Whoever names a picture has sent it, or may read it where it is.
                if self.caller != Caller::Window && !store.is_on_a_canvas(ctx.actor, &new.sha)? {
                    store.outside_chats(ctx, &new.sha, true)?;
                }
                value(store.put_picture(ctx, new))
            }
            Op::CanvasLook(canvas) => value(store.canvas_look(ctx.actor, canvas)),
            Op::Notes(of) => {
                if matches!(of, NotesOf::PagePart { .. }) {
                    return value(store.notes_part(ctx.actor, of));
                }
                // The window only counts all of them. It asks for those of an issue to show them.
                let counts = self.caller == Caller::Window && matches!(of, NotesOf::All);
                let mut notes = store.notes(ctx.actor, of)?;
                if !counts {
                    crate::code::find_all(self.app, &mut notes);
                }
                value(Ok(notes))
            }
            Op::AddNote(new) => {
                if self.caller != Caller::Window && (new.picture.is_some() || new.plain.is_some()) {
                    return Err(only_the_window());
                }
                if let nonlinear_wire::PinnedTo::Lines(spot) = &new.pin {
                    let spot = crate::code::lines_of(self.app, ctx, spot);
                    return value(store.add_note_on_lines(ctx, &new, spot));
                }
                value(store.add_note(ctx, new))
            }
            Op::AnswerNote {
                note,
                text,
                did,
                change_ref,
            } => value(store.answer_note(ctx, note, &text, did, change_ref.as_deref())),
            Op::Whoami => value(store.whoami(ctx)),
            Op::Rooms => value(store.rooms(ctx)),
            Op::Say(say) => value(store.say(ctx, &say)),
            Op::ReadNew => value(store.read_new(ctx)),
            Op::ReadRoom { room, before } => value(store.read_room(ctx, &room, before)),
            Op::LeftOut { name } => value(store.left_out_by_going_back(&name)),
            Op::Retired { name, crew } => value(store.retired_name(&name, crew)),
            // Nothing can be saved in a backup that is only looked into, so nobody is asked.
            Op::NameInFolder { .. }
                if self.app.is_only_looked_at()
                    || (self.app.is_practice() && self.caller == Caller::ReadOnly) =>
            {
                value(Ok(NameCounts::NotNow))
            }
            Op::NameInFolder {
                name,
                folder,
                repo,
                repo_unknown,
            } => value(store.name_in_folder(
                &name,
                &folder,
                repo.as_deref(),
                repo_unknown,
                self.place,
            )),
            Op::SignOn {
                hooked,
                wrapped,
                take_over,
            } => {
                let session = self.sign_on(self.signing_on(hooked, wrapped, take_over))?;
                self.runs_with(ToldBy::Start);
                value(Ok(session))
            }
            Op::RunsAs { process } => value(Ok(self.runs_as(process)?)),
            Op::RunsOn => {
                let places = self.app.settings.places.as_ref();
                let crew = match self.caller {
                    Caller::Crew(id) => Some(id),
                    // They run on none.
                    Caller::Quick
                    | Caller::Window
                    | Caller::Owner
                    | Caller::ReadOnly
                    | Caller::Companion(_) => None,
                };
                value(Ok(accounts::runs_on(store, places, crew)?))
            }
            Op::SignOff => value(store.sign_off(ctx)),
            // A run without a name is nobody's.
            Op::WhoseRun => {
                let Some(run) = &self.place.session else {
                    return Ok(Value::Null);
                };
                let names = store.names_in_run(run, self.place.program_run.as_deref())?;
                match names.as_slice() {
                    [] => Ok(Value::Null),
                    [name] => value(Ok(name)),
                    _ => value(Ok(names)),
                }
            }
            Op::Next { area, limit } => {
                let next = store.next_with_hold(ctx, area.as_deref(), limit)?;
                *beside = Some(Beside::Next(next.held, next.nearly));
                value(Ok(next.items))
            }
            Op::Cycles { team, show } => value(store.cycles_planned(ctx.actor, &team, show, None)),
            Op::CyclesPage { team, after } => value(store.cycles_page(ctx.actor, &team, after)),
            Op::Roadmap => value(store.roadmap(ctx.actor)),
            Op::Automations { team } => value(store.automations(ctx.actor, &team)),
            Op::Templates { team } => value(store.templates(ctx.actor, team.as_deref())),
            Op::Rules => value(store.rules_for(ctx)),
            Op::Reviews { id } => value(store.reviews(ctx, &id)),
            Op::Review { id, change } => {
                value(
                    store.review_with(ctx, &id, &change, |source, target, patch, delta| {
                        crate::worktrees::verify_review(
                            &self.app.settings.watching,
                            source,
                            target,
                            patch,
                            delta,
                        )
                    }),
                )
            }
            Op::Opinions { id, limit, offset } => {
                value(store.opinions(ctx.actor, &id, limit, offset))
            }
            Op::Opinion { id, round, reply } => value(store.opinion(ctx, &id, round, &reply)),
            Op::Votes { id, rounds, after } => {
                value(store.votes(ctx.actor, id.as_deref(), rounds, after))
            }
            Op::Vote { id, size, why } => value(store.vote(ctx, &id, size, &why)),
            Op::Triage { team } => value(store.triage(ctx, team.as_deref())),
            Op::Judge { ids, verdict } => value(store.judge(ctx, &ids, &verdict)),
            Op::Submit {
                issue,
                anyway,
                blocked_by,
                template,
            } => {
                if self.caller != Caller::Window {
                    for file in &issue.files {
                        store.outside_chats(ctx, &file.sha, true)?;
                    }
                }
                value(store.file_with_template(
                    ctx,
                    issue,
                    anyway,
                    &blocked_by,
                    template.as_deref(),
                    None,
                ))
            }
            Op::List(filter) => value(store.list_issues(ctx, filter)),
            Op::Areas { team } => value(store.areas(team.as_deref())),
            Op::Projects => value(store.projects(ctx)),
            Op::ProjectPlan { project, before } => {
                value(store.project_plan_before(ctx, &project, before))
            }
            Op::EditUpdate {
                project,
                revision,
                health,
                text,
            } => value(store.edit_update(ctx, &project, revision, health, &text)),
            Op::DraftUpdate {
                project,
                over,
                health,
                text,
            } => value(store.draft_update(ctx, &project, over, health, &text)),
            Op::Folders => crate::docs_folders::list(self.app, ctx, self.caller == Caller::Window),
            Op::Folder { name, path, offset } => {
                crate::docs_folders::for_agent(self.app, ctx, &name, path, offset)
            }
            Op::EditFolder {
                name,
                path,
                from,
                text,
            } => crate::docs_folders::edit_shared(self.app, ctx, &name, path, from, text),
            Op::Pages { project, words } => value(store.pages(ctx, project, &words)),
            Op::Page {
                page,
                version,
                section,
            } => value(store.page_section(ctx, page, version, section.as_deref())),
            Op::PageVersions { page } => value(store.page_versions(ctx, page)),
            Op::IssuesBlock {
                text,
                offset,
                extra,
            } => value(store.issues_block_from(ctx, &text, offset, extra)),
            Op::NewPage(new) => value(store.new_page(ctx, &new)),
            Op::WritePage(w) => {
                if w.start.is_some() && !matches!(self.caller, Caller::Window) {
                    return Err(only_the_window());
                }
                value(store.write_page(ctx, &w))
            }
            Op::Suggestions { of, past } => value(store.suggestions(ctx, &of, past)),
            Op::AnswerSuggestions(answer) => value(store.answer_suggestions(ctx, &answer)),
            Op::CheckPage { page, until, how } => {
                value(store.check_page(ctx, page, until.as_deref(), &how))
            }
            Op::PageWrong { page, words } => value(store.page_wrong(ctx, page, &words)),
            Op::Mine => {
                let mine = ListFilter {
                    mine: true,
                    ..ListFilter::default()
                };
                value(store.list_issues(ctx, mine))
            }
            Op::View { id } if self.caller == Caller::Window => {
                let (view, at) = store.view_issue_at(&id)?;
                *newest = at;
                value(Ok(view))
            }
            Op::View { id } => value(store.view_issue_for(ctx, &id)),
            Op::Links { id } => value(store.links(&id)),
            Op::Comments { id } => value(store.view_issue(&id).map(|issue| issue.comments)),
            Op::File { id, version } => value(store.read_attachment(ctx, id, version)),
            Op::Map { name, all } => value(store.page_map(ctx, name.as_deref(), all)),
            Op::Find {
                words,
                limit,
                how,
                expand,
            } => {
                let window = self.caller == Caller::Window;
                let private = window || self.caller == Caller::Owner;
                let prefs = store.finding()?;
                let limit = limit.unwrap_or(prefs.agent_hits);
                let meaning = self.app.finder.question(&prefs, how, &words);
                let mut found = store.find_with(
                    ctx,
                    nonlinear_core::find::Search {
                        words: &words,
                        limit: Some(limit),
                        how,
                        private,
                        expand,
                        meaning: meaning.as_ref().map_err(String::as_str),
                    },
                )?;
                if window && found.progress.is_none() {
                    found.progress = self
                        .app
                        .finder
                        .waiting_progress(found.by_words_only.as_deref());
                }
                if matches!(
                    self.caller,
                    Caller::Window | Caller::Owner | Caller::Crew(_)
                ) {
                    crate::find::add_folders(self.app, ctx, window, &words, limit, &mut found)?;
                }
                value(Ok(found))
            }
            Op::Search { words, limit } => {
                let mut hits = store.search_for(ctx, &words, limit)?;
                crate::docs_folders::search(
                    self.app,
                    ctx,
                    self.caller == Caller::Window,
                    &words,
                    limit,
                    &mut hits,
                )?;
                value(Ok(hits))
            }
            // In a backup nothing is noted, not even who read a line of the shared brain.
            Op::Brief { id, part }
                if self.app.is_only_looked_at()
                    || (self.app.is_practice() && self.caller == Caller::ReadOnly) =>
            {
                value(store.look_at_brief(ctx, &id, part.as_deref()))
            }
            Op::Repo { name } => value(store.repo_for_work(ctx, &name)),
            Op::Started {
                id,
                repo,
                branch,
                folder,
                made,
                on,
            } => {
                if on.is_some() {
                    return Err(Refusal::invalid(
                        "Start the branch from the default branch.",
                    ));
                }
                if !matches!(self.caller, Caller::Crew(_)) {
                    return Err(not_an_agent());
                }
                crate::worktrees::confirm_worktree(
                    &self.app.settings.watching,
                    &folder,
                    &repo,
                    &branch,
                )?;
                value(store.started_work(ctx, &id, &repo, &branch, &folder, made))
            }
            Op::CheckLog { id, job } => value(store.check_job(ctx, &id, &job)),
            Op::ToMerge {
                repo,
                branch,
                number,
            } => value(store.to_merge(ctx, &repo, &branch, number)),
            Op::Brief { id, part } => {
                let prefs = store.finding()?;
                if matches!(part.as_deref(), None | Some("pages"))
                    && prefs.enabled
                    && prefs.meaning
                    && prefs.brief_pages == "fit"
                {
                    let title = store.issue_title(&id)?;
                    if let Ok(answer) =
                        self.app
                            .finder
                            .question(&prefs, nonlinear_wire::How::Best, &title)
                    {
                        return value(store.brief_with_meaning(
                            ctx,
                            &id,
                            part.as_deref(),
                            Some((&title, &answer)),
                        ));
                    }
                }
                value(store.brief(ctx, &id, part.as_deref()))
            }
            Op::Claim { id, anyway, with } => {
                let start = self
                    .visitor
                    .as_ref()
                    .filter(|_| ctx.session.is_none())
                    .map(|who| (self.signing_on(false, false, false), &who.spot));
                value(store.claim_at(ctx, &id, anyway, &with, start))
            }
            Op::Unclaim { id, reason } => value(store.unclaim(ctx, &id, reason.as_deref())),
            Op::Fields { team } => value(store.fields(ctx.actor, team.as_deref())),
            Op::SetField {
                id,
                field,
                value: to,
            } => value(store.set_field(ctx, &id, &field, to.as_deref())),
            Op::React(change) => value(store.react(ctx, change)),
            Op::Comment { id, body, outside } => {
                value(store.comment_from(ctx, &id, &body, outside))
            }
            Op::Handoff { id, handoff } => value(store.handoff(ctx, &id, handoff)),
            Op::Attach {
                issue,
                name,
                sha,
                file,
                from,
            } => {
                if self.caller != Caller::Window {
                    store.outside_chats(ctx, &sha, true)?;
                }
                value(match file {
                    Some(file) => store.attach_to(ctx, &issue, file, &sha, from.as_deref()),
                    None => store.attach_from(ctx, &issue, &name, &sha, from.as_deref()),
                })
            }
            Op::AttachText { file, from, text } => value(store.attach_text(ctx, file, from, &text)),
            Op::AttachToPage {
                page,
                name,
                sha,
                file,
                from,
            } => {
                if self.caller != Caller::Window {
                    store.outside_chats(ctx, &sha, true)?;
                }
                value(store.attach_to_page(ctx, page, &name, &sha, file, from.as_deref()))
            }
            Op::Prove {
                id,
                line,
                text,
                attachment,
            } => value(store.prove(ctx, &id, line, &text, attachment)),
            Op::Check {
                id,
                pass,
                text,
                had,
            } => value(store.check_as_shown(ctx, &id, pass, &text, had.as_ref())),
            Op::Ask(new) => value(store.ask(ctx, new)),
            Op::AskList => value(store.open_asks()),
            Op::AskAnswered { issue, answer } => {
                value(store.report_answer(ctx, &issue, answer.as_deref()))
            }
            Op::Stuck { id, why } => value(store.stuck(ctx, &id, why.as_deref())),
            Op::Create {
                issue,
                anyway,
                blocked_by,
            } => {
                if self.caller != Caller::Window {
                    for file in &issue.files {
                        store.outside_chats(ctx, &file.sha, true)?;
                    }
                }
                value(store.file_issue(ctx, *issue, anyway, &blocked_by))
            }
            Op::CreateMany {
                issues,
                under,
                anyway,
            } => {
                if self.caller != Caller::Window {
                    for file in issues.iter().flat_map(|issue| &issue.files) {
                        store.outside_chats(ctx, &file.sha, true)?;
                    }
                }
                let filed = store.file_list(ctx, issues, under, anyway)?;
                let ids: Vec<&str> = filed.iter().map(|one| one.id.as_str()).collect();
                let ids = value(Ok(ids));
                if filed.iter().any(|one| one.template.is_some()) {
                    *beside = Some(Beside::Filed(filed));
                }
                ids
            }
            Op::Edit(edits) => {
                let events = self.app.keys.edit(store, ctx, &edits)?;
                if edits.iter().flat_map(|edit| &edit.changes).any(|change| {
                    matches!(
                        change.field,
                        nonlinear_wire::Field::Orchestrator | nonlinear_wire::Field::Teams
                    )
                }) {
                    self.app.talks.after_undo(self.app);
                }
                value(Ok(events))
            }
            Op::EditIssue {
                id,
                outside,
                changes,
                blocked_by,
                not_blocked_by,
                related,
                not_related,
                duplicate,
                not_duplicate,
            } => value(store.edit_issue(
                ctx,
                &id,
                &changes,
                [
                    (&blocked_by, &not_blocked_by),
                    (&related, &not_related),
                    (&duplicate, &not_duplicate),
                ],
                outside,
            )),
            Op::Relate { from, kind, to } => value(store.relate(ctx, &from, &kind, &to)),
            Op::Unrelate { from, kind, to } => value(store.unrelate(ctx, &from, &kind, &to)),
            Op::Resolve { id, text } => value(store.resolve(ctx, &id, &text)),
            Op::Done { id, text, had } => match self.caller {
                Caller::Window => value(store.mark_done(ctx, &id, &text, had.as_ref())),
                _ => value(store.done(ctx, &id, &text)),
            },
            Op::Learn {
                kind,
                text,
                source,
                project,
            } => value(store.learn(ctx, &kind, &text, source.as_deref(), project)),
            Op::Heard { sign } => {
                self.crew()?;
                // The session may have ended just now, with its last claim.
                let open = match &ctx.session {
                    Some(session) => store.heard(session, sign)?,
                    None => false,
                };
                if open {
                    return Ok(Value::Null);
                }
                Err(
                    CoreError::SignOnRequired("No active session here. Sign on first.".into())
                        .into(),
                )
            }
            Op::Runs(said) => {
                self.is_read = false;
                let who = self.visitor.as_ref().ok_or_else(not_an_agent)?;
                value(crate::running::heard(self.app, who.crew, self.place, said))
            }
            Op::Run(report) => {
                let Some(who) = &self.visitor else {
                    return Err(not_an_agent());
                };
                // It has spoken, whatever becomes of what it says. And that it can't be noted
                // is no trouble of the agent's.
                let (settings, places) = (&self.place.settings, &self.app.settings.places);
                if let (Some(settings), Some(places)) = (settings, places) {
                    let noted = hooks::spoke(places, store, &self.place.program, settings);
                    if let Err(error) = noted {
                        let log = &self.app.settings.log;
                        log.line(format!("the sign of a hook couldn't be noted: {error}"));
                    }
                }
                if report == Report::OutOfPlan {
                    self.runs_with(ToldBy::Hook);
                }
                let reply = store.report(ctx, &self.place.program, &who.spot, report)?;
                // Afterwards, because a start begins the session that it is about.
                if report != Report::OutOfPlan {
                    self.runs_with(ToldBy::Hook);
                } else if reply.known
                    && let Some(account) = store.reported_account(who.crew, &who.spot)?
                {
                    self.app.counting.limit_reported(account);
                }
                // The hook ignores other runs. At a stop it only speaks if it asks
                // for a handoff: a notice alone mustn't keep the program running.
                self.is_read &= (reply.known
                    && (report != Report::Stopping || !reply.issues.is_empty()))
                    || (store.work_stopped()
                        && matches!(report, Report::Started(_) | Report::Working));
                value(Ok(reply))
            }
            Op::Told { notice } => {
                let who = self.visitor.as_ref().ok_or_else(not_an_agent)?;
                store.told_in(who.crew, Some(&who.spot), &notice)?;
                if notice.stop.is_some() {
                    self.app.live.name(nonlinear_core::Part::Crew);
                }
                if !notice.pulls.is_empty() {
                    self.app.live.name(nonlinear_core::Part::Pulls);
                }
                value(Ok(()))
            }
            Op::AskPause { .. } => Err(Refusal::forbidden(
                "Confirm this change in the Mac app instead.",
            )),
            Op::Owner(op) => self.carry_out_for_owner(op),
            // Whatever the window itself asks for never comes this far.
            Op::Window(_) => Err(only_the_window()),
        }
    }

    fn carry_out_for_owner(&self, op: OwnerOp) -> Result<Value, Refusal> {
        let (store, ctx) = (&self.app.store, &self.ctx);
        let keys = &self.app.keys;
        match op {
            OwnerOp::MergeRules { team, from, rules } => {
                value(store.merge_rules(ctx, &team, &from, &rules))
            }
            OwnerOp::WorkRepo {
                repo,
                was,
                public_title,
                trust_push,
                remove_branch,
                quiet_hours,
                disposable,
                lock_files,
            } => {
                let next = nonlinear_wire::WorkRepo {
                    public_title,
                    trust_push,
                    remove_branch,
                    quiet_hours,
                    disposable,
                    lock_files,
                    ..was.clone()
                };
                value(store.work_repo(ctx, &repo, &was, &next))
            }
            OwnerOp::WorkFolder { repo, folder, add } => {
                if add {
                    crate::worktrees::main_copy(
                        &self.app.settings.watching,
                        Path::new(&folder),
                        &repo,
                    )?;
                }
                value(store.work_folder(ctx, &repo, &folder, add))
            }
            OwnerOp::MayMerge {
                target,
                pull,
                commit,
                default_branch,
                yes,
            } => value(store.may_merge(ctx, pull, &commit, &default_branch, &target, yes)),
            OwnerOp::TrustAuthor {
                repo,
                author_id,
                pull,
            } => value(store.trust_author(ctx, &repo, &author_id, pull)),
            OwnerOp::GoesFirst { first, then, pull } => {
                value(store.goes_first(ctx, &first, &then, pull))
            }
            OwnerOp::LinkPull {
                issue,
                repo,
                number,
                kind,
            } => value(store.link_pull(ctx, &issue, &repo, number, kind)),
            OwnerOp::SaveInitiative { from, to } => {
                value(store.save_initiative(ctx, from.as_ref(), &to))
            }
            OwnerOp::BuildOpinion(plan) => value(store.build_opinion(ctx, &plan)),
            OwnerOp::AskAboutIdea(ask) => value(store.ask_about_idea(ctx, &ask)),
            OwnerOp::RequestOpinions {
                id,
                who,
                until,
                options,
            } => value(store.request_opinions(ctx, &id, &who, until, &options)),
            OwnerOp::EndOpinions { round } => value(store.end_opinions(ctx, round)),
            OwnerOp::ChooseSummaryWriter { round, name } => {
                value(store.choose_summary_writer(ctx, round, &name))
            }
            OwnerOp::AskForVote { ids, who, until } => {
                value(store.ask_for_vote(ctx, &ids, &who, until))
            }
            OwnerOp::EndVote { vote } => value(store.end_vote(ctx, vote)),
            OwnerOp::SettleVote { vote } => value(store.settle_vote(ctx, vote)),
            OwnerOp::CycleDates {
                cycle,
                starts_on,
                ends_on,
                from,
                beside,
            } => value(store.cycle_dates_beside(
                ctx,
                cycle,
                &starts_on,
                &ends_on,
                &from,
                beside.as_deref().unwrap_or_default(),
            )),
            OwnerOp::SaveAutomation { from, to, before } => {
                value(store.save_automation(ctx, from.as_ref(), &to, before))
            }
            OwnerOp::SkipAutomation { rule, at } => value(store.skip_automation(ctx, rule, at)),
            OwnerOp::UndoAutomation {
                rule,
                events,
                anyway,
            } => value(store.undo_automation(ctx, rule, &events, anyway.as_deref())),
            OwnerOp::SaveHouseRule {
                from,
                to,
                not_a_key,
            } => value(store.save_house_rule(ctx, from.as_ref(), &to, not_a_key)),
            OwnerOp::SaveTemplate { from, to, replace } => value(store.save_template_replacing(
                ctx,
                from.as_ref(),
                &to,
                replace.as_deref().unwrap_or_default(),
            )),
            OwnerOp::SaveMilestone { from, to, before } => {
                value(store.save_milestone(ctx, from.as_ref(), &to, before))
            }
            OwnerOp::DiscardUpdate {
                project,
                draft,
                unsaved,
            } => value(store.discard_update(ctx, project, draft, unsaved.as_ref())),
            OwnerOp::PublishUpdate {
                project,
                draft,
                health,
                text,
            } => value(store.publish_update(ctx, project, draft, health, &text)),
            OwnerOp::TriageRule { team, from, to } => {
                value(store.set_triage_rule(ctx, &team, &from, &to))
            }
            OwnerOp::AddTeam { prefix, name } => value(store.add_team(ctx, &prefix, &name)),
            OwnerOp::AddTeamLike { prefix, name, like } => {
                value(store.add_team_like(ctx, &prefix, &name, &like))
            }
            OwnerOp::SettleNote { note, settled } => value(store.settle_note(ctx, note, settled)),
            OwnerOp::PlaceNote { note, at } => match at {
                nonlinear_wire::NoteAt::Lines(at) => {
                    let spot = crate::code::lines_of(self.app, ctx, &at);
                    value(store.place_note(ctx, note, &at, spot))
                }
                nonlinear_wire::NoteAt::Canvas { canvas, from, spot } => {
                    value(store.pin_note(ctx, note, canvas, &from, &spot))
                }
            },
            OwnerOp::ChangePart(change) => value(store.change_part(ctx, change)),
            OwnerOp::ScreenBack {
                canvas,
                thing,
                version,
                seen,
            } => value(store.screen_back(ctx, canvas, thing, version, seen)),
            OwnerOp::CanvasBack { canvas, to, seen } => {
                value(store.canvas_back(ctx, canvas, to, seen))
            }
            OwnerOp::AskScreens(ask) => value(store.ask_screens(ctx, ask)),
            OwnerOp::AskOpinions(ask) => value(store.ask_opinions(ctx, ask)),
            OwnerOp::AddProject(new) => value(store.add_project(ctx, new)),
            OwnerOp::ChangePage { page, change } => value(store.change_page(ctx, page, &change)),
            OwnerOp::NotRelated { from, to } => value(store.not_related(ctx, &from, &to)),
            OwnerOp::AddStatus { team, name, kind } => {
                value(store.add_status(ctx, &team, &name, &kind))
            }
            OwnerOp::Follow { what, level } => value(store.set_bell(ctx, &what, level)),
            OwnerOp::ViewBell {
                view,
                begins,
                finished,
            } => value(store.set_view_bell(ctx, view, begins, finished)),
            OwnerOp::SaveView(change) => value(store.save_view(ctx, change)),
            OwnerOp::SetFavorites(change) => {
                for address in change.to.iter().filter_map(|one| one.href.as_deref()) {
                    crate::lately::valid(address)?;
                }
                value(store.set_favorites(ctx, change))
            }
            OwnerOp::Snooze(change) => value(store.snooze(ctx, change)),
            OwnerOp::SaveField(change) => value(store.save_field(ctx, change)),
            OwnerOp::AddLabelToTeam(new) => value(store.add_label_to_team(ctx, new)),
            OwnerOp::Place {
                id,
                from,
                status,
                after,
                had,
            } => value(store.place(ctx, &id, from, status, after.as_deref(), had.as_ref())),
            OwnerOp::MoveToTeam { ids, team, had } => {
                value(store.move_to_team(ctx, &ids, &team, &had))
            }
            OwnerOp::AddCrew(new) => value(keys.add_crew(store, ctx, new)),
            OwnerOp::RenameCrew { id, name } => value(keys.rename_crew(store, ctx, id, &name)),
            OwnerOp::Answer { ask, answer } => value(store.answer(ctx, ask, &answer)),
            OwnerOp::RejectReport { ask } => value(store.reject_report(ctx, ask)),
            OwnerOp::MarkRead(which) => value(store.mark_read(ctx, &which)),
            OwnerOp::EndClaim { id, move_to, had } => {
                value(store.end_claim(ctx, &id, move_to, had.as_ref()))
            }
            OwnerOp::MarkDone { id, text, had } => {
                value(store.mark_done(ctx, &id, &text, had.as_ref()))
            }
            OwnerOp::Pause { what, until } => value(store.pause(ctx, &what, until)),
            OwnerOp::GoOn { what } => value(store.go_on(ctx, &what)),
            OwnerOp::UndoSince {
                crew,
                since,
                before,
                shown,
                also,
            } => {
                let done = store.undo_since(ctx, crew, since, before, Some((&shown, &also)))?;
                if !done.events.is_empty() {
                    self.app.talks.after_undo(self.app);
                }
                value(Ok(done))
            }
            OwnerOp::Undo { event, anyway } => {
                let undone = keys.undo(store, ctx, event, anyway.as_deref())?;
                self.app.talks.after_undo(self.app);
                value(Ok(undone))
            }
            OwnerOp::Trash(these) => {
                let events = keys.trash(store, ctx, &these)?;
                use nonlinear_wire::TrashKind;
                if these.iter().any(|one| {
                    matches!(
                        one.kind,
                        TrashKind::Crew | TrashKind::Team | TrashKind::Project
                    )
                }) {
                    self.app.talks.after_undo(self.app);
                }
                for one in these {
                    if one.kind == nonlinear_wire::TrashKind::Chat
                        && let Ok(id) = one.id.parse()
                    {
                        self.app.talks.trashed(self.app, id);
                    }
                }
                value(Ok(events))
            }
            OwnerOp::RestoreShown(these) => value(store.restore_shown(ctx, &these)),
            OwnerOp::PutBack(these) => value(keys.put_back(store, ctx, &these)),
            OwnerOp::EmptyTrash(asked) => {
                let check = store.before_pause();
                let copies = Copies::of_what_is_attached(store)?;
                if let Err(why) = check()
                    && !store.has_answered(ctx)?
                {
                    return Err(why.into());
                }
                let mut emptied = store
                    .empty_trash_with(ctx, &asked, || self.app.talks.clear_folders(self.app))?;
                // It is done, whatever comes of these. What stays goes when the server stops.
                match self.app.copies.take_away_removed(store, &copies) {
                    Ok(changed) => emptied.changed_copies = changed,
                    Err(CoreError::GoingBack | CoreError::Stopping) => {}
                    Err(error) => {
                        let why = without_folder(store, &error.to_string());
                        let log = &self.app.settings.log;
                        log.line(format!("taking away copies of removed files failed: {why}"));
                    }
                }
                value(Ok(emptied))
            }
            OwnerOp::JoinLabels { from, into, seen } => {
                value(store.join_labels(ctx, from, into, seen.as_deref()))
            }
            OwnerOp::FileIssue {
                template,
                issue,
                anyway,
                blocked_by,
            } => {
                if self.caller != Caller::Window {
                    for file in &issue.files {
                        store.outside_chats(ctx, &file.sha, true)?;
                    }
                }
                value(store.file_with_template(ctx, issue, anyway, &blocked_by, None, template))
            }
            OwnerOp::NoteToIssue {
                note,
                issue,
                anyway,
            } => {
                if self.caller != Caller::Window {
                    for file in &issue.files {
                        store.outside_chats(ctx, &file.sha, true)?;
                    }
                }
                value(store.note_to_issue(ctx, note, issue, anyway))
            }
            OwnerOp::PickToIssue {
                canvas,
                thing,
                kept,
                notes,
                issue,
                anyway,
            } => {
                if self.caller != Caller::Window {
                    for file in &issue.files {
                        store.outside_chats(ctx, &file.sha, true)?;
                    }
                }
                let design = (canvas, thing, kept);
                value(store.build_pick(ctx, design, &notes, issue, anyway))
            }
            OwnerOp::GiveNote { note, who } => value(store.give_note(ctx, note, &who)),
            OwnerOp::AskInstead(ask) => value(store.ask_instead(ctx, ask)),
            OwnerOp::AddToIssue {
                what,
                issue,
                words,
                notes,
            } => value(store.add_to_issue(ctx, &what, &issue, &words, &notes)),
            OwnerOp::SetWaitsForMe { limit } => value(store.set_waits_for_me(ctx, limit)),
            OwnerOp::SetLook(look) => value(store.set_look(ctx, &look)),
            OwnerOp::SaveLook { name, look } => value(store.save_look(ctx, &name, &look)),
            OwnerOp::DuplicatePage { page } => value(store.duplicate_page(ctx, page)),
            OwnerOp::MovePage {
                page,
                parent,
                above,
            } => value(store.move_page(ctx, page, parent, above)),
            OwnerOp::RenameLook { id, name } => value(store.rename_look(ctx, id, &name)),
            OwnerOp::AddFont { sha, file_name } => value(store.add_font(ctx, &sha, &file_name)),
            OwnerOp::RenameFont { id, name } => value(store.rename_font(ctx, id, &name)),
            OwnerOp::CallOwner { name, from } => {
                let from = from.as_ref().map(Option::as_deref);
                value(store.call_owner(ctx, name.as_deref(), from))
            }
            OwnerOp::SetSecondBackupFolder { folder, from } => {
                let set = store.set_second_backup_folder(ctx, folder.as_deref(), from.as_deref());
                // Whoever chose it thinks that the work is in there now, and the next backup
                // can be an hour away.
                if store.wants_second_copy() {
                    self.app.live.jobs_wanted.notify_one();
                }
                value(set)
            }
            OwnerOp::BackUpNow => {
                jobs::none_just_made(store)?;
                let backup = jobs::back_up(store, &self.app.settings.log, &self.app.live);
                value(match backup.recv_timeout(jobs::WAIT_FOR_BACKUP) {
                    Ok(made) => made.map(BackedUp::Made),
                    Err(_) => Ok(BackedUp::StillRunning),
                })
            }
        }
    }
}

fn not_an_agent() -> Refusal {
    Refusal::forbidden("Only an agent can do that, for itself.")
}

fn value<T: Serialize>(result: Result<T, CoreError>) -> Result<Value, Refusal> {
    let value = serde_json::to_value(result?).map_err(CoreError::from)?;
    Ok(value)
}
