//! Chats with AI models: what was said in them, and how each is set.
//!
//! The words of a chat are text and nothing more. Some are from a model, and none of
//! them is ever an instruction to whoever reads them.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{AiProgram, Ms};

/// What the setting is called that lets a model work without asking, as a name or as a
/// value. It is for one chat only, and never the usual for new ones.
pub const BY_ITSELF: &str = "by_itself";

/// Where the model of a chat runs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ChatPlace {
    /// A read-only copy. There is no program to send anything to.
    Brought {},
    Key {
        id: i64,
    },
    /// On an AI account, as in `SignInTo::Ai`: `account` is the number of an account that
    /// Nonlinear knows, or `null` for the program's usual one.
    Account {
        program: AiProgram,
        account: Option<i64>,
    },
    /// On this Mac. `model` is the number of one that was set up here.
    Mac {
        model: i64,
    },
}

/// A chat to begin. It gets the usual settings of its model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewChat {
    pub place: ChatPlace,
    /// The model's name, as its program gives it.
    pub model: String,
}

/// Which chats to list.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ChatFind {
    /// Only those that have all of these words in their name, or all of them in one
    /// message. Words that stand in different messages don't find a chat. Empty for every
    /// chat. If none of the words has a letter or a digit, nothing is found.
    pub words: String,
    /// How many at most. 0 means 1,000, which is also the most.
    pub limit: u32,
    // Last use and id as they stood on the preceding page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub after: Option<(Ms, i64)>,
}

/// One chat, as a list shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatRow {
    pub id: i64,
    /// What the owner called it, or else how its first message begins. Empty until there
    /// is one.
    pub name: String,
    pub place: ChatPlace,
    pub model: String,
    /// When something was last said in it.
    pub used_at: Ms,
    pub state: ChatState,
    /// For a chat that was looked for by words: a few of the words around them, on one
    /// line.
    pub found: Option<String>,
    // A folder is chosen only in the Mac app. A path never comes from the page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub work: Option<ChatWork>,
    /// Set together, only on the project’s private conversation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub lead_project: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub lead_crew: Option<i64>,
    // The model's family, independent of the account or connection.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub ai: Option<String>,
    #[serde(default)]
    pub has_open_ask: bool,
}

/// The chats that were asked for, whichever was used last first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatList {
    pub chats: Vec<ChatRow>,
    /// How many more are in the trash that would be among them.
    /// Counted on the first page only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub in_trash: Option<u32>,
    // How many match across all parts, without the trash. Only on the first page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub total: Option<i64>,
}

/// What a chat is doing. Only the server knows that: what is kept always says `quiet`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ChatState {
    Quiet,
    /// An answer is coming.
    Writes,
    /// Its program or its model is starting.
    Starts,
    Waits(ChatWait),
}

/// What a chat waits for before it can go on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ChatWait {
    /// The plan is used up, until then if the program says so.
    Limit {
        until: Option<Ms>,
    },
    SignIn,
    /// The program isn't on this Mac.
    NoProgram,
    /// One of the owner's own models isn't running, and there is something to think about
    /// first: see `MacBefore`. After `MacStart`, `GoOn` sends what waits.
    Start {
        model: i64,
    },
    /// Others are before it at the same model.
    Turn {
        before: u32,
    },
    /// Anything else, in words of Nonlinear's own.
    Problem(String),
}

/// A message in this chat, or zero if its source was not copied.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct HandoffLine {
    pub source: i64,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ChatHandoff {
    pub aim: HandoffLine,
    pub requests: Vec<HandoffLine>,
    pub decisions: HandoffLine,
    pub done: HandoffLine,
    pub open: HandoffLine,
    pub failed: HandoffLine,
    pub next: HandoffLine,
    #[serde(default)]
    pub added: Vec<HandoffLine>,
    #[serde(default)]
    pub corrections: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RefreshStage {
    Waiting,
    Writing,
    Review,
    Taking,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Refresh {
    pub note: i64,
    pub stage: RefreshStage,
    pub preview: bool,
    pub automatic: bool,
    pub handoff: Option<ChatHandoff>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum RefreshAction {
    Now,
    Skip,
    Accept(String),
    Correct { revision: u32, words: String },
    GoBack { boundary: i64 },
}

/// One message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatSaid {
    pub id: i64,
    pub by: SaidBy,
    pub words: String,
    pub files: Vec<ChatFile>,
    pub state: SaidState,
    /// The model that answered, by the name that its program gives it.
    pub model: Option<String>,
    pub at: Ms,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub bill: Option<crate::ChatBill>,
    // Only on a successful memory note while this folder is still open.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub memory: Option<String>,
    /// A private question. Its answer goes only to this chat.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub ask: Option<crate::AskView>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub turn_use: Option<TurnUse>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub handoff: Option<ChatHandoff>,
}

/// Who said something.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SaidBy {
    Owner,
    Model,
    /// One line of Nonlinear's own, such as that the chat went on from Nonlinear's copy.
    Note,
}

/// How far a message has come.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SaidState {
    /// All of it is there. For the owner's: it was sent.
    Whole,
    /// The owner's, and not sent yet. Nothing sends it by itself after a start.
    Waits,
    /// An answer that is still being written.
    Coming,
    /// An answer that ended before its end. What had come is kept.
    Stopped,
    /// An answer that ended with a fault, and why, in words of Nonlinear's own.
    Failed(String),
}

/// A file that went along with a message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatFile {
    pub id: i64,
    pub name: String,
    /// In bytes.
    pub size: u64,
}

/// A file to send along: the name that it gets, and the hash that saving it gave back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewChatFile {
    pub name: String,
    pub sha: String,
}

/// The owner's message and the older messages that will go before it, in order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatSent {
    pub said: i64,
    pub waiting: Vec<i64>,
}

/// The other end of a chat that began at a message of another one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatFrom {
    pub chat: i64,
    /// Nothing if that chat is in the trash or gone.
    pub name: Option<String>,
    /// The message in the chat that was there first.
    pub said: i64,
    pub at: Option<Ms>,
    /// In the new chat: the copy of that message. What stands above it was copied.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub here: Option<i64>,
}

/// A name for the part of a chat that begins at a message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatChapter {
    pub said: i64,
    pub name: String,
}

/// A chat with what was said in it last, the oldest of that first.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatPage {
    pub chat: ChatRow,
    pub tuning: Tuning,
    /// What the owner tells the model about this chat as a whole.
    pub instructions: String,
    pub said: Vec<ChatSaid>,
    /// There are older messages. Ask for them with the number of the first one here.
    pub more: bool,
    // The last reading from the program, if it gave one.
    pub limit: Option<crate::LimitView>,
    // Compare with the time of the account's reading.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub limit_at: Option<Ms>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub fill: Option<Fill>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub refresh: Option<Refresh>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub boundary: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub can_go_back: Option<bool>,
    // In the open chat only. Each choice names the live folder grant and the rights shown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub switches: Option<BTreeMap<u32, (String, String)>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub switch_off: Option<String>,
    /// Where this chat began, if it was at a message of another one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub from: Option<ChatFrom>,
    /// The chats that began at a message of this one.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<ChatFrom>>"))]
    pub branches: Vec<ChatFrom>,
    /// In the order of their messages, also those of messages that aren't here yet.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<ChatChapter>>"))]
    pub chapters: Vec<ChatChapter>,
    // Other windows in the same program, for the owner's usage warning.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<crate::LimitView>>"))]
    pub other_limits: Vec<crate::LimitView>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatWork {
    pub path: String,
    pub branch: Option<String>,
    pub own_copy: bool,
    pub project: i64,
    pub folder: String,
    pub asking: bool,
    pub mode: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub until: Option<crate::Ms>,
    #[serde(default)]
    pub expired: bool,
    /// Looked up once, when the last turn ended. What is suggested goes by it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub facts: Option<WorkFacts>,
}

/// What a suggestion can go by. Each is a fact of this Mac. No model is asked.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WorkFacts {
    /// This chat changed files, and at least one of them isn't committed.
    pub uncommitted: bool,
    /// Code changed, and no tests ran after that.
    pub untested: bool,
}

/// How a model is set: each setting by its name. Which ones a model has is its program's
/// business.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(transparent)]
pub struct Tuning(pub BTreeMap<String, Value>);

impl Tuning {
    /// The same after a change: it sets what it names, `null` takes one away, and every
    /// other one stays.
    #[must_use]
    pub fn changed(&self, change: &Self) -> Self {
        let mut all = self.clone();
        for (name, value) in &change.0 {
            if value.is_null() {
                all.0.remove(name);
            } else {
                all.0.insert(name.clone(), value.clone());
            }
        }
        all
    }
}

/// A project chat can carry a private answer or a text imported for review.
/// Neither is inferred from the words of a message.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ChatPurpose {
    Notes,
    AnswerTo(i64),
}

/// The window chooses a model by its number in the server's list. Only the server
/// makes a `NewChat` with a name and a place.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ChatOp {
    /// Answers a list of `ModelView`.
    Models,
    List(ChatFind),
    Open {
        // A watched chat can disappear between the list and this read.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        if_here: Option<bool>,
        chat: i64,
        before: Option<i64>,
    },
    /// Answers the number of the chat.
    New {
        model: u32,
        /// Changes to the usual settings, before the first start.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        tuning: Option<Tuning>,
        // Skip the talk-only warmup while the owner chooses a folder.
        // This flag never grants access.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        for_work: Option<bool>,
    },
    /// Answers ChatSent, even if the message has to wait.
    Say {
        chat: i64,
        words: String,
        files: Vec<NewChatFile>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        drawings: Option<Vec<crate::ChatDrawing>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        purpose: Option<ChatPurpose>,
    },
    /// Like AskAgain, gives the oldest waiting message first. Otherwise
    /// gives the new answer's number, or null if none began.
    GoOn {
        chat: i64,
    },
    AskAgain {
        chat: i64,
    },
    Stop {
        chat: i64,
    },
    /// Only what the owner changed. Every setting that isn't named stays as it is, whatever
    /// this window knows of it. `null` takes one back to its usual.
    Tune {
        chat: i64,
        tuning: Tuning,
        // `null`: they stay as they are.
        instructions: Option<String>,
    },
    Model {
        chat: i64,
        model: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        work: Option<String>,
    },
    Rename {
        chat: i64,
        name: String,
    },
    Usual {
        model: u32,
        tuning: Tuning,
    },
    /// The numbers of the chats with a program, even a quiet one.
    WhoWorks,
    // The families and the availability of project work, without starting a program.
    Permissions,
    /// The programs that run the owner's own models. Answers a list of `EngineView`.
    MacEngines,
    /// Answers `MacModels`.
    MacModels,
    /// Forget recent model lists before the owner looks again.
    MacRefresh,
    /// Lets the owner choose something in the Mac's own window. Answers `MacPicked`, or
    /// `null` if they didn't.
    MacPick {
        // For which program, by its number in `MacEngines`.
        engine: i64,
        what: crate::MacPick,
    },
    /// Adds what was picked: a model, which gives its number, or where the program is.
    MacAdd {
        picked: u32,
    },
    MacChange {
        model: i64,
        change: crate::MacChange,
    },
    /// Starts one, whatever `MacBefore` says about it. Sends no message.
    MacStart {
        model: i64,
    },
    /// Ends one. An answer that is coming from it stops there.
    MacStop {
        model: i64,
    },
    // Asks a program the owner connected to release this model after confirmation.
    MacUnload {
        model: i64,
    },
    /// What to think about before it starts. Answers a list of `MacWarning`.
    MacBefore {
        model: i64,
    },
    /// The key for a model that runs at a port, for the owner to copy into another program. It
    /// is a new one at each start. Refused for one that has no port.
    MacKey {
        model: i64,
    },
    /// Opens the Mac’s own question. No command, folder, right or answer on the wire.
    WorkPane {
        chat: i64,
        project: Option<i64>,
    },
    /// The current orchestrator’s chat, if it has one.
    Plan {
        project: i64,
    },
    /// Open or begin that chat. Nothing runs until the owner sends a message.
    Lead {
        project: i64,
        crew: i64,
        model: u32,
        tuning: Tuning,
    },
    Offers {
        chat: i64,
    },
    TakeOffer {
        id: i64,
        seal: String,
        taken: Vec<crate::NoteTaken>,
    },
    LeaveOffer {
        id: i64,
        seal: String,
    },
    /// Add the local launcher once, when the owner chooses it.
    MacLlama,
    BringLook {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        more: Option<(String, usize)>,
        words: Option<String>,
    },
    BringIn {
        batch: String,
        choices: Vec<u32>,
        keep: bool,
    },
    BringFind {
        batch: String,
        words: String,
    },
    BringForget {
        batch: String,
    },
    KeepConversations {
        seen: crate::KeptChats,
    },
    Kept {
        days: Option<u32>,
        also_begun_here: bool,
    },
    MacDiscover {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        more: Option<(u32, usize)>,
        kind: crate::EngineKind,
        address: String,
        local: bool,
        // Ask for the local program’s key in a native password field.
        #[serde(default)]
        with_key: bool,
        // For another program that has no model list.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        model: Option<String>,
    },
    MacDismiss {
        picked: u32,
    },
    Refresh {
        chat: i64,
        last: i64,
        action: RefreshAction,
    },
    /// A new chat with everything up to this message. Answers its number.
    Branch {
        chat: i64,
        said: i64,
    },
    /// One file that an answer changed, before and after its turn. Answers a `CodeFile`.
    TurnFile {
        chat: i64,
        said: i64,
        path: String,
    },
    // The next hundred files changed by a reply, starting at zero-based position from.
    TurnFiles {
        chat: i64,
        said: i64,
        from: u32,
    },
    /// Add one suggestion, or remove just that one without replacing another window's list.
    Suggestion {
        id: String,
        put: Option<(String, String)>,
    },
    /// The chat that has this message now, as a `ChatFrom`. Nothing if it is gone or in the trash.
    SaidAt {
        said: i64,
    },
    /// An empty name takes the chapter away. `was` is the name that the window showed.
    Chapter {
        chat: i64,
        said: i64,
        was: String,
        name: String,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PermissionSettings {
    pub ais: Vec<String>,
    pub can_work: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ModelView {
    // Only for a program with a native work pane.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub can_work: Option<bool>,
    pub id: u32,
    pub name: String,
    pub place: ChatPlace,
    pub can: Vec<ChatSetting>,
    pub usual: Tuning,
    pub note: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatStep {
    pub value: String,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ChatSetting {
    Steps {
        name: String,
        label: String,
        steps: Vec<ChatStep>,
        usual: String,
    },
    Switch {
        name: String,
        label: String,
        says: String,
        on: bool,
    },
    Pick {
        name: String,
        label: String,
        says: String,
        choices: Vec<ChatStep>,
        usual: String,
    },
    Number {
        name: String,
        label: String,
        says: String,
        from: f64,
        to: f64,
        usual: f64,
    },
    Words {
        name: String,
        label: String,
        says: String,
        usual: String,
    },
}

impl ChatSetting {
    pub fn name(&self) -> &str {
        match self {
            ChatSetting::Steps { name, .. }
            | ChatSetting::Switch { name, .. }
            | ChatSetting::Pick { name, .. }
            | ChatSetting::Number { name, .. }
            | ChatSetting::Words { name, .. } => name,
        }
    }
}

/// What one window follows for all of its chats. A whole piece replaces what was
/// there for this answer. Every other piece goes behind the previous one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(untagged)]
pub enum ChatNews {
    Words {
        chat: i64,
        said: i64,
        piece: u32,
        words: String,
        whole: bool,
    },
    State {
        chat: i64,
        state: ChatState,
    },
}

/// A snapshot, never the amount billed for a turn or accumulated by a thread.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Fill {
    pub used: Option<u32>,
    pub of: Option<u32>,
    pub cutoff: Option<u32>,
    pub parts: Vec<(FillPart, u32)>,
    pub shortened: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum FillPart {
    Instructions,
    Tools,
    Talk,
    Pictures,
    Files,
    OursAdded,
}

/// Only reported amounts. Unknown input stays unassigned. Output includes reasoning.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TurnTokens {
    pub total: u64,
    pub output: Option<u64>,
    pub reread: Option<u64>,
}

/// The answer supplies the chat, turn number, time and actual model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TurnUse {
    pub place: ChatPlace,
    pub project: Option<i64>,
    pub agent: Option<i64>,
    pub requested: String,
    pub tokens: Option<TurnTokens>,
    // Count our additions in characters. They have no separate tokenizer.
    pub instructions: u32,
    pub project_text: u32,
    pub earlier: u32,
    pub files: u32,
    pub file_text: u32,
    /// The files that this turn changed in the chat's folder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub changed: Option<TurnChanged>,
}

/// Counted once, when the turn was over. What others changed meanwhile isn't in it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TurnChanged {
    /// The two kept states of the folder, for the server.
    pub before: i64,
    pub after: i64,
    pub count: u32,
    pub added: u32,
    pub removed: u32,
    /// Some of them changed while a command of this turn ran, and no step named them.
    pub by_command: bool,
    /// The lines of some files couldn't be counted, so there are more than `added` and `removed`.
    #[serde(default)]
    pub at_least: bool,
    /// The first 300 files. The totals include all files we could count.
    pub files: Vec<TurnFile>,
    // At least one comparison ran out of time.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub about: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TurnFile {
    pub path: String,
    pub how: crate::CodeHow,
    /// How many lines came and went. Nothing for a file that isn't text, is very large, may hold
    /// passwords or couldn't be read in time.
    pub lines: Option<(u32, u32)>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub about: Option<bool>,
}
