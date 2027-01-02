//! Every rule, and the only code that touches the database.

mod access;
mod account_notices;
mod accounts;
mod asks;
mod at_work;
mod automations;
mod backup;
mod backup_files;
mod backup_keep;
mod backup_known;
mod backup_let_go;
mod backup_make;
mod backup_needs;
mod backup_notices;
mod backup_opened;
mod backup_second;
mod backups_along;
mod before_start;
mod bells;
mod board;
mod brain;
mod brief;
mod brief_facts;
mod brief_parts;
mod brief_warnings;
mod cant_use;
mod canvas;
mod changes;
mod chat_context;
mod chat_points;
mod chat_says;
mod chat_search;
mod chat_tuning;
mod chats;
mod claims;
mod clock;
pub mod code;
pub mod company_keys;
mod course;
mod crew;
mod crew_settings;
mod crew_talk;
mod resting;
mod turn_changes;
pub use resting::plan_left;
mod cut_off;
mod cycles;
mod days;
mod disk;
mod disk_look;
pub mod docs_folders;
mod duplicates;
mod edit;
mod edit_events;
mod edit_forms;
mod edit_issue;
mod edit_one;
mod edit_rules;
mod emptying;
mod emptying_ties;
mod error;
mod estimates;
mod events;
mod favorites;
pub mod file_attributes;
pub mod file_states;
mod files;
pub mod fill;
pub mod find;
mod fonts;
mod git_work;
mod go_back;
mod guarded;
pub mod handoff;
mod history;
mod history_fields;
mod home;
mod hooks;
mod house_rules;
mod imported;
mod inbox;
mod initiatives;
mod issues;
mod keys;
mod keys_in;
mod label_join;
mod label_names;
mod label_settings;
mod labels;
mod left_out;
mod limits;
mod lines;
mod links;
pub mod look_through;
mod looks;
mod mac_models;
mod made_here;
mod milestones;
mod moved;
mod moved_issues;
mod name_folders;
mod named_in;
mod next;
mod notes;
mod notices;
mod offers;
mod orchestrator;
mod other_talks;
pub use other_talks::{clean_copy, exported_html};
mod overlaps;
mod own_fields;
mod owner_name;
mod pages;
pub mod pasted;
mod pause;
mod people;
mod plan_chat;
mod prefs;
pub mod prices;
mod project_lines;
mod projects;
pub mod proof;
mod pull_ids;
mod pull_moves;
mod stop_all;
pub use git_work::{WorkClone, WorkPull};
mod merged;
pub use merged::SeenWork;
mod pull_text;
mod pulls;
mod ready;
pub use ready::{HeldBack, PullFacts};
mod put_back;
mod reactions;
mod reads;
mod relations;
mod remains;
mod replies;
mod restore;
mod retired;
mod reviews;
pub use reviews::ReviewSource;
mod room;
mod rooms;
mod rows;
mod runs;
mod scratch;
mod search;
mod sent;
mod shape;
mod sizes;
pub mod skill_fits;
mod snippets;
mod snooze;
mod stats;
mod stats_times;
mod store;
mod stuck;
mod table_files;
mod team_settings;
mod teams;
mod templates;
#[cfg(feature = "testing")]
pub mod testing;
mod texts;
mod things;
mod to_tell;
mod token_sums;
mod tokens;
pub mod tools_same;
mod trash;
mod trash_list;
mod triage;
mod troubles;
mod undo;
mod undo_ends;
mod undo_rules;
mod undo_since;
mod updates;
mod views;
mod views_saved;
mod votes;
mod waits_for_me;

pub use accounts::{Account, LeftFolder, RemovedAccount, held_words};
pub use backup_keep::{OF_THE_MAC, no_longer_needed};
pub use backup_known::{
    PlaceKind, Placed, SecondFolder, cloud_folder, look_at_place, name_of_place,
};
pub use backup_let_go::{BackupFolder, LetGo};
pub use backup_opened::{OpenedBackup, Stayed, close_backup, kept_in_copies, others_in_copy};
pub use pages::{FileForExport, PageForExport, file_addresses, linked_names};
// Hooks for tests only.
pub use account_notices::HeldChat;
#[cfg(feature = "testing")]
pub use backup_let_go::{LetGoStep, Meddle};
pub use backup_needs::{CopyOf, Doubt};
pub use cant_use::{CantUse, Lacking, Odd};
pub use canvas::{CanvasTarget, find_again, read_styles};
pub use chat_context::{ChatContext, MemoryAsk, permissions};
pub use chats::ChatToRun;
pub use clock::{Clock, GAP, Limits, QUIET, QUIET_UNSEEN, SystemClock};
pub use crew::{SignOn, Spot};
pub use cut_off::{Found, LastLog, from_when};
pub use disk::wait_for_the_disk;
pub use disk_look::{ask_disk, ask_disk_for};
pub use error::{CoreError, StandDownCode, UNKNOWN_KEY, given_back, without_path};
pub use events::{Actor, Ctx};
pub use files::{BlobAt, file_name};
pub use go_back::{
    FromBefore, GoingBack, Leftover, NotInIt, Step, WAIT_FOR_BACKUP, WentBack,
    folder_before_restore, go_back, take_away_leftover,
};
#[cfg(feature = "testing")]
pub use go_back::{go_back_with, take_away_leftover_with};
pub use guarded::open as open_guarded;
pub use home::Home;
pub use imported::*;
pub use keys::{key_hash, new_key, random_bytes, same_hash};
pub use keys_in::{AddedLine, KeyHit, keys_in};
pub use turn_changes::{TurnBudget, TurnSteps};
pub const MODEL_NAME_LENGTH: usize = sizes::MODEL;
pub use mac_models::{MacEngine, MacModel, MacModelChange, ModelAt, NewMacModel};
// The shapes that `non` and the server exchange are in `wire`, so that `non` can
// read them without this library.
pub use moved::Moved;
pub use nonlinear_wire::{
    AccountLimits, AccountTokens, Agent, AgentStats, AgentTokens, Allowance, AllowanceHolds,
    AllowanceLeft, Behind, Checks, Counts, FilesRead, ForModels, HowLong, IssueTokens, KeySpend,
    KnownAllowances, KnownLimits, Lasted, Limit, LimitView, MayBegin, ModelTokens, NoIssueTokens,
    NotKnownWhy, OtherTokens, ProgramTokens, ProjectStats, ProjectTokens, Reading, SessionFolder,
    StuckTimes, TokenDay, TokenPrice, Tokens, Took, WorkDay, WorkStats, WouldCost, may_begin,
    room_for_time_left, runs_out,
};
pub use nonlinear_wire::{
    AccountMove, AccountRemoved, AccountView, Accounts, AgentWork, AiProgram, AskView, AtWorkOn,
    Attached, AttachedFile, AttachmentView, Basics, Became, BeforeTrash, Change, ChangedSince,
    Changes, ClaimReply, ClaimView, CommentView, CopyKind, CrewMember, CrewName, CrewView,
    DecisionStays, DoneMeans, DraftView, Edit, Emptied, Field, FileView, FilesThatStay, Flag,
    GoneFile, HadIt, Handoff, HeldIssue, HistoryLine, Hit, Holds, IssueRow, IssueView, LabelView,
    Lately, Link, ListFilter, MAX_FILE, MadeIssue, MadeNow, Me, Ms, NameCounts, NameFolder,
    NameFolders, NewAccount, NewAsk, NewCrew, NewHandoff, NewIssue, NewLabel, NewProject, Newest,
    NextItem, NextKind, Notice, NoticeAsk, NoticeMove, Outcome, Overlap, Part, ProjectLine,
    ProjectView, ProofFile, PullKind, PullMark, PullState, PullView, Report, Reported, RetiredView,
    Role, Rows, RowsPage, SharedProject, Shift, ShownInTrash, Sign, Snapshot, Start, StatusView,
    TeamView, ToTrash, Trash, TrashId, TrashItem, TrashKind, Undone, UsualSignIn, VersionView,
    WebLink, What, WhichAccount,
};
pub use nonlinear_wire::{
    InboxFilter, InboxKind, InboxLine, InboxPage, NoticeNews, Numbers, ReadLines, Waiting,
    WorthNotice,
};
pub use nonlinear_wire::{
    Name, Named, NamedView, NoMore, RoomId, RoomLine, RoomPage, RoomReading, RoomView, RoomWait,
    Said, SaidId, SaidView, Say,
};
// Who checks an agent's work. What it is asked for is `proof::What`.
pub use nonlinear_wire::{ChecksIt, SetFor, WhoChecks, WhoChecksLine};
// Chats with AI models.
pub use nonlinear_wire::{
    BY_ITSELF, ChatFile, ChatFind, ChatList, ChatPage, ChatPlace, ChatRow, ChatSaid, ChatState,
    ChatWait, NewChat, NewChatFile, SaidBy, SaidState, Tuning,
};
// The owner's own models.
pub use nonlinear_wire::{EngineKind, OwnTokens, OwnUse};
pub use orchestrator::Orchestrator;
// `Moved` is what became of the data folder.
pub use nonlinear_wire::{Moved as MovedIssue, MovedToTeam};
// What the screens read beside the rows.
pub use nonlinear_wire::{
    BrainPage, CanGoBack, FactAsk, FactView, HistoryBy, HowMany, InSettings, Spent,
};
pub use pull_text::preview_links;
pub use pulls::{Followed, RepoFacts, RepoSeen, RepoToAsk, SeenPull, is_repo_name};
// What the screens asked for.
pub use looks::is_a_color;
pub use nonlinear_wire::{Filed, Had, Joining, MadeLike, NewFile};
pub use prices::{
    BESIDE_FAST, Priced, highest_message_price, message_cost, message_price, plain_word, rate_of,
};
pub use remains::{ENGINES, FOR_OTHERS, PROJECT_RULES, RUN_COMMANDS, RUNS, Remains, what_remains};
pub use restore::{Restored, restore_into};
pub use runs::{Launched, Nameless, Thinks, ToldBy};
pub use scratch::{Scratch, clear_scratch, folder_for_terminal, scratch_folder};
pub use store::{Store, Tx, for_agent};
pub use to_tell::{Kept, ToTell};
pub use tokens::{
    Answer, FilePart, MOST_IN_ONE, Mark, TokenFolder, Used, is_a_models_name, is_a_runs_name,
};
pub use troubles::Trouble;
pub use waits_for_me::holds;
