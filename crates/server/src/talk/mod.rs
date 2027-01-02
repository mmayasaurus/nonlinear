//! One conversation, whether the program has a process of its own, shares one
//! with other chats or answers at an address. No operation here grants a tool.

mod accounts;
mod again;
mod claude;
mod codex;
mod fill;
#[cfg(test)]
mod guard_tests;
mod pipe;
mod steps;
pub use crate::chats::runner::Work;
pub use accounts::on_accounts;
pub(crate) use codex::NO_LENGTH;
pub mod engine;
pub mod forms;
pub(crate) mod keyed;
pub mod line;
mod llama;
pub(crate) mod own;
pub(crate) mod own_calls;
pub(crate) mod reach;
pub(crate) mod run;
pub(crate) mod running;
pub use llama::Llama;
pub(crate) mod splash;
mod splash_options;
mod splash_script;
mod stand_in;
pub mod who;
pub use splash::Splash;
pub use stand_in::Prepared;

use std::fmt::Debug;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, TryLockError, Weak};

use nonlinear_core::{Account, ChatToRun};
use nonlinear_wire::{ChatFile, ChatState, LimitView, ModelView, SignedIn};

/// The clock that the disk's own times go by.
fn now_ms() -> nonlinear_core::Ms {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

// Another lookup can be waiting on a different program for many seconds.
pub(crate) fn while_running<'a, T>(
    mutex: &'a Mutex<T>,
    stop: &AtomicBool,
) -> Result<MutexGuard<'a, T>, TalkError> {
    while !stop.load(Ordering::Relaxed) {
        match mutex.try_lock() {
            Ok(guard) => return Ok(guard),
            Err(TryLockError::Poisoned(error)) => return Ok(error.into_inner()),
            Err(TryLockError::WouldBlock) => {
                std::thread::sleep(std::time::Duration::from_millis(20))
            }
        }
    }
    Err(TalkError::Failed)
}

/// A program is never found by a name or an option from the page. Where a program
/// keeps its own copy, it checks the number before it accepts a message.
pub trait TalkWith: Send + Sync + Debug {
    /// Stop looking as soon as the server asks. An empty list means the
    /// program answered and has no models. On error keep the last list.
    fn models(&self, account: &Account, stop: &AtomicBool) -> Result<Vec<ModelView>, TalkError>;
    /// None if the program isn't installed.
    fn sign_in(&self, account: &Account, stop: &AtomicBool) -> Option<SignedIn>;
    fn start_work(
        &self,
        _: &Account,
        _: &ChatToRun,
        _: &AtomicBool,
        _: Arc<Work>,
    ) -> Result<Box<dyn Talk>, TalkError> {
        Err(TalkError::NoProgram)
    }

    fn start(
        &self,
        chat: i64,
        folder: &Path,
        run: &ChatToRun,
        account: Option<&Account>,
        stop: &AtomicBool,
    ) -> Result<Box<dyn Talk>, TalkError>;
}

/// Run outside the chat lock, before taking the message from the store.
pub type PlanCheck = Box<dyn FnOnce(&AtomicBool, i64) -> Result<Vec<LimitView>, TalkError>>;

// Keep the tightest reading last for the existing chat footer. When
// several are empty, all must recover before a queued message can go through.
fn readings(mut limits: Vec<LimitView>) -> Option<Vec<LimitView>> {
    let mut last = limits.first()?;
    let mut at = 0;
    for (i, limit) in limits.iter().enumerate().skip(1) {
        let tighter = if last.used >= 100. && limit.used >= 100. {
            (limit.full_again.is_none(), limit.full_again)
                > (last.full_again.is_none(), last.full_again)
        } else {
            limit.used > last.used
        };
        if tighter {
            last = limit;
            at = i;
        }
    }
    let tightest = limits.remove(at);
    limits.push(tightest);
    Some(limits)
}

/// Give the work to a reader or writer of the program. Never wait here for
/// an answer or for room in a pipe. End must also stop a blocked writer.
pub trait Talk: Send {
    fn check_plan(&self) -> Option<PlanCheck> {
        None
    }
    fn say(&mut self, words: &Said) -> Result<(), TalkError>;
    /// On success, acknowledge with TurnEnded. Otherwise the server ends the program.
    fn stop_turn(&mut self) -> Result<(), TalkError>;
    /// Does the program need another sign-in check outside its own protocol?
    fn needs_sign_in(&self) -> bool {
        false
    }
    /// A program of its own for this chat alone, whose commands can be listed.
    fn pid(&self) -> Option<u32> {
        None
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
    pub(crate) handoff: Option<std::sync::mpsc::Sender<Heard>>,
}

impl ReplyTo {
    // A turn can be handed to a thread just before the press, but not yet
    // delivered to the program. Never start that turn after the stop.
    fn stopped(&self) -> bool {
        self.app
            .upgrade()
            .is_some_and(|app| app.store.work_stopped())
    }

    /// Only for the thread reading a program. False once the server has gone.
    pub fn send(&self, heard: Heard) -> bool {
        if let Some(to) = &self.handoff {
            return to.send(heard).is_ok();
        }
        self.app
            .upgrade()
            .is_some_and(|app| crate::chats::heard(&app, self.chat, self.said, heard))
    }
}

const STOPPED: Heard = Heard::Stopped("You stopped everything.");

pub enum Heard {
    Started {
        their_id: String,
        model: String,
    },
    SignedOut,
    Thinks,
    Words(String),
    /// A reading alone never ends an accepted turn.
    Reading(LimitView),
    Fill(nonlinear_wire::Fill),
    Shortened {
        id: String,
        before: Option<u32>,
    },
    TurnTokens(nonlinear_wire::TurnTokens),
    Included {
        earlier: u32,
        file_text: u32,
    },
    ThreadTokens(nonlinear_wire::TurnTokens),
    AnsweredAs(String),
    Limit(LimitView),
    /// What the chat is doing until its first word comes, such as waiting for its turn.
    Now(ChatState),
    TurnEnded,
    /// The next tool has not been authorized. Resume only after a new start.
    PermissionsEnded,
    /// The answer can continue. Keep the reason below it, out of the conversation.
    Stopped(&'static str),
    Ended(Option<String>),
    /// The answer ends here, and this says why, in words for the owner.
    Problem(String),
    Tool(String),
    /// Only the runner’s own words, never raw tool input or output.
    Step(&'static str),
    /// Shown only in the live work pane, never saved with the note.
    Memory(String),
}
