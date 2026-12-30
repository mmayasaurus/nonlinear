//! One conversation, whether the program has a process of its own, shares one
//! with other chats or answers at an address. No operation here grants a tool.

mod accounts;
mod claude;
mod codex;
mod pipe;
pub use accounts::on_accounts;
pub(crate) use codex::NO_LENGTH;
pub mod engine;
pub mod forms;
pub mod line;
pub(crate) mod own;
pub(crate) mod own_calls;
mod reach;
pub(crate) mod run;
mod splash;
mod splash_options;
mod splash_script;
mod stand_in;
pub mod who;
pub use splash::Splash;
pub use stand_in::Prepared;

use std::fmt::Debug;
use std::path::Path;
use std::sync::Weak;
use std::sync::atomic::AtomicBool;

use nonlinear_core::{Account, ChatToRun};
use nonlinear_wire::{ChatFile, ChatState, LimitView, ModelView, SignedIn};

/// A program is never found by a name or an option from the page. Where a program
/// keeps its own copy, it checks the number before it accepts a message.
pub trait TalkWith: Send + Sync + Debug {
    /// Stop looking as soon as the server asks. An empty list means the
    /// program answered and has no models. On error keep the last list.
    fn models(&self, accounts: &[Account], stop: &AtomicBool) -> Result<Vec<ModelView>, TalkError>;
    fn sign_in(&self, account: &Account, stop: &AtomicBool) -> SignedIn;
    fn start(
        &self,
        chat: i64,
        folder: &Path,
        run: &ChatToRun,
        account: Option<&Account>,
    ) -> Result<Box<dyn Talk>, TalkError>;
}

/// Give the work to a reader or writer of the program. Never wait here for
/// an answer or for room in a pipe. End must also stop a blocked writer.
pub trait Talk: Send {
    fn say(&mut self, words: &Said) -> Result<(), TalkError>;
    /// On success, acknowledge with TurnEnded. Otherwise the server ends the program.
    fn stop_turn(&mut self) -> Result<(), TalkError>;
    /// Does the program need another sign-in check outside its own protocol?
    fn needs_sign_in(&self) -> bool {
        false
    }
    /// Also checked between turns, when there is nobody to reply to.
    fn has_ended(&self) -> bool {
        false
    }
    /// Never wait for your own reader. It may be calling `end` or waiting for
    /// the chat lock held here. Going back to a backup waits for `end` to return.
    fn end(self: Box<Self>);
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TalkError {
    /// Only before any of the message has left. Never guess this from a broken pipe.
    Forgotten,
    SignIn,
    NoProgram,
    /// Codex does not advertise which models take this setting.
    NoLength,
    /// One of the owner's own models isn't running, and there is something to think about
    /// before it starts. The message stays where it is.
    AskFirst {
        model: i64,
    },
    /// Nothing was sent, and this says why, in words for the owner.
    Says(String),
    Failed,
}

#[derive(Clone)]
pub struct Said {
    pub words: String,
    pub files: Vec<ChatFile>,
    pub their_id: Option<String>,
    /// What was said before this message has smaller numbers. For whoever keeps no
    /// conversation and reads it from the store each time.
    pub before: i64,
    pub answer: ReplyTo,
}

/// A late piece still carries the number of the answer it belongs to.
#[derive(Clone)]
pub struct ReplyTo {
    pub(crate) chat: i64,
    pub(crate) said: i64,
    pub(crate) app: Weak<crate::App>,
}

impl ReplyTo {
    /// Only for the thread reading a program. False once the server has gone.
    pub fn send(&self, heard: Heard) -> bool {
        self.app
            .upgrade()
            .is_some_and(|app| crate::chats::heard(&app, self.chat, self.said, heard))
    }
}

pub enum Heard {
    Started {
        their_id: String,
        model: String,
    },
    SignedOut,
    Thinks,
    Words(String),
    /// A reading below 100 percent is only for display.
    Limit(LimitView),
    /// What the chat is doing until its first word comes, such as waiting for its turn.
    Now(ChatState),
    TurnEnded,
    /// The answer can continue. Keep the reason below it, out of the conversation.
    Stopped(&'static str),
    Ended(Option<String>),
    /// The answer ends here, and this says why, in words for the owner.
    Problem(String),
    Tool(String),
}
