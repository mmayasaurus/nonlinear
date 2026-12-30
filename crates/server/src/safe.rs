//! Where keys and sign-ins are kept: in the Mac's Keychain, and in no file, database, log or
//! backup of ours. A folder for tests keeps them in memory, and they are gone with it.
//!
//! The Mac adds items to the account's default keychain (usually "login") and looks for them
//! in the account's search list. These are file-based keychains. The newer kind needs a profile
//! from Apple (Apple's TN3137), and Nonlinear has none.
//!
//! Each key is an item of its own there. What we expect, and nobody has seen yet: the Mac lets
//! the program that made an item read it without a question, and knows that program by its
//! signature. An app that is signed with a certificate of Apple's stays the same program after an
//! update, so nobody is asked. Whoever builds the app without one has another program each time,
//! and the Mac asks them once for each item.

use std::collections::BTreeMap;
use std::env;
use std::fmt;
use std::path::Path;
#[cfg(any(target_os = "macos", test))]
use std::sync::mpsc::{TryRecvError, channel};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
#[cfg(any(target_os = "macos", test))]
use std::sync::{Condvar, OnceLock, Weak};
#[cfg(any(target_os = "macos", test))]
use std::thread;
#[cfg(any(target_os = "macos", test))]
use std::time::{Duration, Instant};

use nonlinear_core::Store;
#[cfg(target_os = "macos")]
use security_framework::passwords::{
    PasswordOptions, delete_generic_password_options, generic_password,
    set_generic_password_options,
};
use zeroize::Zeroizing;

use crate::log::Log;
use crate::programs::{home_by_account, is_same};

/// How long the Mac has for one call, and its owner if it asks them something.
#[cfg(target_os = "macos")]
const PATIENCE: Duration = Duration::from_secs(10);
/// How many can wait for their turn. Each one keeps a thread busy that others need too.
#[cfg(any(target_os = "macos", test))]
const MOST: usize = 32;
/// What the items are called for the owner, also when the Mac asks.
#[cfg(target_os = "macos")]
const SERVICE: &str = "Nonlinear";

/// What the Mac answers with (`SecBase.h`).
type OSStatus = i32;
#[cfg(target_os = "macos")]
const NOT_FOUND: OSStatus = -25300;

/// A place for keys. Every call can take up to 10 seconds, so make it where that holds nobody
/// up: `spawn_blocking`, and never while the database is held.
///
/// Name an item by a random word that its row keeps, such as `key.` and 16 hex letters. Not by the
/// row's number: numbers come again after a backup is put back, and the word of the database stays
/// the same. Never take an item for yours because it is there: put first.
///
/// Don't take a name for secret: other programs of this Mac's owner may be able to read it. So it
/// never says a person, an address or a project.
///
/// Ask for several keys one after another, never at once: only one call at a time gets to the Mac,
/// and waiting for that is part of the 10 seconds. Who of those that wait is next isn't in the
/// order of asking, so never rely on the order of two calls that run at the same time.
///
/// A fourth call, "which names are there", comes with the first piece that needs it, because only
/// there can it be seen what it has to say. Without it nobody finds an item that belongs to no row
/// any more, or to a database that was begun anew.
pub trait Safe: fmt::Debug + Send + Sync {
    /// A trial at another home keeps keys in memory even in a finished app.
    fn is_keychain(&self) -> bool {
        false
    }

    /// Nothing if there is none by that name.
    fn get(&self, name: &str) -> Result<Option<Secret>, NoSafe>;
    /// Also over the one that is there.
    fn put(&self, name: &str, key: &Secret) -> Result<(), NoSafe>;
    /// It is fine if there is none.
    fn take_away(&self, name: &str) -> Result<(), NoSafe>;
}

/// The place for the keys of this database: the Mac's Keychain for the owner's own, and memory
/// for every other. Make one when the server starts, and share it.
///
/// Never choose the place yourself, only this does. What the app calls everyday can be a folder
/// for tests that a trial shows like that. This goes by how the folder was opened, and by whether
/// `HOME` is the account's own: whoever tries out a finished app gives it another one.
pub fn safe_for(store: &Arc<Store>, log: &Log) -> Arc<dyn Safe> {
    #[cfg(target_os = "macos")]
    if let Some(keychain) = real(store.is_everyday(), log, store) {
        return Arc::new(keychain);
    }
    #[cfg(not(target_os = "macos"))]
    if store.is_everyday() {
        note_no_keychain(log, at_home());
    }
    Arc::new(InMemory::default())
}

/// Logs honestly when an everyday folder cannot keep keys in a Keychain.
fn note_no_keychain(log: &Log, home: Result<(), &'static str>) {
    let why = match home {
        Err(why) => why,
        Ok(()) => "this system has no Keychain",
    };
    log.line(format!(
        "keys are only kept in memory, and gone when Nonlinear stops: {why}"
    ));
}

/// The real one, and only for the owner's own data in the owner's own home.
#[cfg(any(target_os = "macos", test))]
fn real(is_everyday: bool, log: &Log, store: &Arc<Store>) -> Option<Keychain> {
    if !is_everyday {
        return None;
    }
    if let Err(why) = at_home() {
        note_no_keychain(log, Err(why));
        return None;
    }
    #[cfg(target_os = "macos")]
    {
        // A call can still be waiting for the owner after its safe is gone.
        static TURN: OnceLock<Arc<Turn>> = OnceLock::new();
        Some(Keychain {
            store: Arc::downgrade(store),
            word: OnceLock::new(),
            items: Arc::new(Mac),
            turn: Arc::clone(TURN.get_or_init(Arc::default)),
            patience: PATIENCE,
        })
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = store;
        note_no_keychain(log, Ok(()));
        None
    }
}

fn at_home() -> Result<(), &'static str> {
    // With HOME unset the Mac can tell us the home. An empty HOME names no folder.
    if env::var_os("HOME").is_some_and(|home| home.is_empty()) {
        return Err("HOME is empty");
    }
    is_at_home(env::home_dir().as_deref(), home_by_account().as_deref())
}

fn is_at_home(home: Option<&Path>, account: Option<&Path>) -> Result<(), &'static str> {
    let account = account.ok_or("the Mac didn't say which home folder this account has")?;
    match home {
        Some(home) if is_same(home, account) => Ok(()),
        _ => Err("HOME isn't the home folder of this account"),
    }
}

/// A key, or anything else that nobody may see. It is overwritten when it goes.
///
/// ```
/// # use nonlinear_server::Secret;
/// let _ = Secret::new(vec![]).open();
/// ```
///
/// It can't be printed, not even for finding a mistake, nor copied, compared or turned into JSON:
///
/// ```compile_fail
/// # use nonlinear_server::Secret;
/// let _ = format!("{}", Secret::new(vec![]));
/// ```
/// ```compile_fail
/// # use nonlinear_server::Secret;
/// let _ = format!("{:?}", Secret::new(vec![]));
/// ```
/// ```compile_fail
/// # use nonlinear_server::Secret;
/// let _ = Secret::new(vec![]).clone();
/// ```
/// ```compile_fail
/// # use nonlinear_server::Secret;
/// let _ = Secret::new(vec![]) == Secret::new(vec![]);
/// ```
/// ```compile_fail
/// # use nonlinear_server::Secret;
/// let _ = serde_json::to_string(&Secret::new(vec![]));
/// ```
pub struct Secret(Zeroizing<Vec<u8>>);

impl Secret {
    /// Takes the bytes over without copying them. If they grew piece by piece before, the
    /// pieces that were too small are still somewhere in memory: make room for all of it first.
    pub fn new(bytes: Vec<u8>) -> Secret {
        Secret(Zeroizing::new(bytes))
    }

    /// For the one moment in which it is used. What is copied from here isn't overwritten.
    pub fn open(&self) -> &[u8] {
        &self.0
    }

    /// Trim a paste, but never join two pieces that may be different keys.
    pub fn trimmed(self) -> Result<Self, crate::NotTyped> {
        let text = std::str::from_utf8(self.open()).map_err(|_| crate::NotTyped::Broken)?;
        let key = text.trim();
        if key.is_empty() {
            return Err(crate::NotTyped::Empty);
        }
        if key.contains(char::is_whitespace) {
            return Err(crate::NotTyped::Broken);
        }
        if key.len() == text.len() {
            return Ok(self);
        }
        Ok(Self::new(key.as_bytes().to_vec()))
    }

    /// Only for keeping it here.
    fn again(&self) -> Secret {
        Secret::new(self.open().to_vec())
    }
}

/// Why a key couldn't be kept, read or taken away. Has neither the key nor its name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum NoSafe {
    /// The database couldn't supply the word for names.
    Database(String),
    /// The owner said no, or gave a wrong password.
    Refused,
    CantAsk,
    NeedsAnswer,
    DarkWake,
    /// The Mac didn't answer in 10 seconds. If its owner says yes after all, a `put` or a
    /// `take_away` is still done. So nobody knows which it is: do the same again, or ask with
    /// `get`.
    Silent,
    /// The Mac was still busy with another call, so this one never began, and never will.
    NotDone,
    /// There is no Keychain, or it can't be written to.
    NotThere,
    /// Anything else, with the Mac's number for it. Without one it is a mistake of our own.
    Failed(Option<OSStatus>),
}

impl fmt::Display for NoSafe {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            NoSafe::Database(words) => words,
            NoSafe::Refused => {
                "The Mac's Keychain didn't let Nonlinear in, because somebody said no or the \
                 password was wrong. Try again, and choose \"Always Allow\" when the Mac asks."
            }
            NoSafe::CantAsk => {
                "The Mac's Keychain can't ask for permission right now. Unlock the Mac if \
                 needed, then try again with Nonlinear open."
            }
            NoSafe::NeedsAnswer => {
                "The Mac's Keychain needs your answer. Try again in Nonlinear and answer \
                 the Mac's question when it appears."
            }
            NoSafe::DarkWake => {
                "The Mac couldn't show a Keychain question while it was asleep. Wake the Mac \
                 and try again."
            }
            NoSafe::Silent => {
                "The Mac's Keychain didn't answer in time. Look whether the Mac is asking you \
                 something, and answer it. Then try again."
            }
            NoSafe::NotDone => {
                "The Mac's Keychain is still busy with something else, so this wasn't done. Look \
                 whether the Mac is asking you something, and answer it. Then try again."
            }
            NoSafe::NotThere => {
                "Nonlinear can't use the Mac's Keychain. Open Keychain Access and check that \
                 your default keychain is there and unlocked. Then try again."
            }
            NoSafe::Failed(Some(code)) => {
                return write!(
                    f,
                    "The Mac's Keychain couldn't do that. Try again. If it stays like this, \
                     restart the Mac. The Mac's number for it: {code}."
                );
            }
            NoSafe::Failed(None) => {
                "Something went wrong inside Nonlinear while it asked the Mac's Keychain. Try \
                 again. If it stays like this, stop Nonlinear and start it again."
            }
        })
    }
}

impl std::error::Error for NoSafe {}

/// What the numbers of `SecBase.h` mean for the owner.
#[cfg(any(target_os = "macos", test))]
fn why(code: OSStatus) -> NoSafe {
    match code {
        // errSecUserCanceled, errSecAuthFailed
        -128 | -25293 => NoSafe::Refused,
        -25308 => NoSafe::CantAsk,     // errSecInteractionNotAllowed
        -25315 => NoSafe::NeedsAnswer, // errSecInteractionRequired
        -25320 => NoSafe::DarkWake,    // errSecInDarkWake
        // errSecWrPerm, errSecNotAvailable, errSecReadOnly, errSecNoSuchKeychain,
        // errSecInvalidKeychain, errSecNoDefaultKeychain
        -61 | -25291 | -25292 | -25294 | -25295 | -25307 => NoSafe::NotThere,
        code => NoSafe::Failed(Some(code)),
    }
}

/// The Mac's Keychain, for the keys of one database. Only `safe_for` makes one.
///
/// Only one call waits in the Mac. Others wait for their turn, at most 32 of them, and that time is
/// part of their 10 seconds. Who of them is next isn't in the order of asking. One that would begin
/// with less than a second left doesn't begin. It gets `NotDone`, as does one too many.
///
/// Nobody waits longer than 10 seconds, whatever the Mac asks its owner meanwhile. A call to the
/// Mac can't be broken off, so it goes on waiting in a thread of its own after that. Whoever asked
/// gets `Silent`. Until it ends, every other call gets `NotDone` at once. A key that it brings then
/// is overwritten.
#[cfg(any(target_os = "macos", test))]
struct Keychain {
    /// Each name begins with it. So another data folder, which has another one, finds nothing.
    word: OnceLock<String>,
    store: Weak<Store>,
    items: Arc<dyn Safe>,
    turn: Arc<Turn>,
    patience: Duration,
}

/// One call at a time.
#[cfg(any(target_os = "macos", test))]
#[derive(Default)]
struct Turn {
    line: Mutex<Line>,
    changed: Condvar,
}

#[cfg(any(target_os = "macos", test))]
#[derive(Default)]
struct Line {
    now: Now,
    /// How many wait for their turn.
    waiting: usize,
}

#[cfg(any(target_os = "macos", test))]
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
enum Now {
    #[default]
    Free,
    Working,
    /// Whoever asked has given up on it.
    Late,
}

/// Gives the turn back when it goes, also after a crash.
#[cfg(any(target_os = "macos", test))]
struct Done(Arc<Turn>);

#[cfg(any(target_os = "macos", test))]
impl Drop for Done {
    fn drop(&mut self) {
        lock(&self.0.line).now = Now::Free;
        self.0.changed.notify_all();
    }
}

#[cfg(any(target_os = "macos", test))]
impl Keychain {
    fn store(&self) -> Result<Arc<Store>, NoSafe> {
        self.store
            .upgrade()
            .ok_or_else(|| NoSafe::Database(nonlinear_core::CoreError::Stopping.to_string()))
    }

    // At startup even a single write can hide the loss of the database log.
    // Only a put needs to make a missing word. Never remember a failed lookup.
    fn has_word(&self) -> Result<bool, NoSafe> {
        if self.word.get().is_some() {
            return Ok(true);
        }
        let Some(word) = self
            .store()?
            .known_word_for_names()
            .map_err(|e| NoSafe::Database(e.to_string()))?
        else {
            return Ok(false);
        };
        self.word.get_or_init(|| word);
        Ok(true)
    }

    fn ask<T: Send + 'static>(
        &self,
        name: &str,
        call: impl FnOnce(&dyn Safe, &str) -> Result<T, NoSafe> + Send + 'static,
    ) -> Result<T, NoSafe> {
        let word = match self.word.get() {
            Some(word) => word,
            None => {
                let word = self
                    .store()?
                    .word_for_names()
                    .map_err(|e| NoSafe::Database(e.to_string()))?;
                self.word.get_or_init(|| word)
            }
        };
        let until = Instant::now() + self.patience;
        let left = || until.saturating_duration_since(Instant::now());
        let turn = &self.turn;
        let mut line = lock(&turn.line);
        if line.now == Now::Working && line.waiting < MOST {
            line.waiting += 1;
            let is_working = |line: &mut Line| line.now == Now::Working;
            let waited = turn.changed.wait_timeout_while(line, left(), is_working);
            line = waited.unwrap_or_else(PoisonError::into_inner).0;
            line.waiting -= 1;
        }
        // It would only be broken off in the middle, and nobody would know whether it was done.
        if line.now != Now::Free || left() < self.patience / 10 {
            return Err(NoSafe::NotDone);
        }
        line.now = Now::Working;
        drop(line);

        let (say, said) = channel();
        let (items, name) = (Arc::clone(&self.items), format!("{word}.{name}"));
        let done = Done(Arc::clone(&self.turn));
        // If there is no thread, `done` goes with what it was to do.
        thread::Builder::new()
            .name("keychain".into())
            .spawn(move || {
                // Gone in the other order, also after a crash: first `say`, then the turn. So as
                // long as nothing came and `say` is there, the turn is still this one's.
                // No test sees the other order: the gap is too short.
                let _done = done;
                let say = say;
                // Nobody may be there any more. Then a key is overwritten here.
                let _ = say.send(call(&*items, &name));
            })
            .map_err(|_| NoSafe::Failed(None))?;
        if let Ok(answer) = said.recv_timeout(left()) {
            return answer;
        }
        let mut line = lock(&turn.line);
        // It may have come in the last moment.
        said.try_recv().unwrap_or_else(|none| {
            if none == TryRecvError::Disconnected {
                return Err(NoSafe::Failed(None));
            }
            line.now = Now::Late;
            turn.changed.notify_all();
            Err(NoSafe::Silent)
        })
    }
}

#[cfg(any(target_os = "macos", test))]
impl Safe for Keychain {
    fn is_keychain(&self) -> bool {
        true
    }

    fn get(&self, name: &str) -> Result<Option<Secret>, NoSafe> {
        if !self.has_word()? {
            return Ok(None);
        }
        self.ask(name, |items, name| items.get(name))
    }

    fn put(&self, name: &str, key: &Secret) -> Result<(), NoSafe> {
        let key = key.again();
        self.ask(name, move |items, name| items.put(name, &key))
    }

    fn take_away(&self, name: &str) -> Result<(), NoSafe> {
        if !self.has_word()? {
            return Ok(());
        }
        self.ask(name, |items, name| items.take_away(name))
    }
}

#[cfg(any(target_os = "macos", test))]
impl fmt::Debug for Keychain {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("Keychain")
    }
}

/// The Mac's own calls. Each one can wait for the owner without an end. The copies of a key
/// that the Mac makes on the way are out of our reach.
#[cfg(target_os = "macos")]
#[derive(Debug)]
struct Mac;

#[cfg(target_os = "macos")]
fn item(name: &str) -> PasswordOptions {
    PasswordOptions::new_generic_password(SERVICE, name)
}

#[cfg(target_os = "macos")]
impl Safe for Mac {
    fn get(&self, name: &str) -> Result<Option<Secret>, NoSafe> {
        match generic_password(item(name)) {
            Ok(bytes) => Ok(Some(Secret::new(bytes))),
            Err(error) if error.code() == NOT_FOUND => Ok(None),
            Err(error) => Err(why(error.code())),
        }
    }

    fn put(&self, name: &str, key: &Secret) -> Result<(), NoSafe> {
        // Adds it, and changes the one that is there if there is one.
        set_generic_password_options(key.open(), item(name)).map_err(|error| why(error.code()))
    }

    fn take_away(&self, name: &str) -> Result<(), NoSafe> {
        match delete_generic_password_options(item(name)) {
            Err(error) if error.code() != NOT_FOUND => Err(why(error.code())),
            _ => Ok(()),
        }
    }
}

/// For tests, and for every data folder but the owner's own.
#[derive(Default)]
pub struct InMemory(Mutex<BTreeMap<String, Secret>>);

impl InMemory {
    fn kept(&self) -> MutexGuard<'_, BTreeMap<String, Secret>> {
        lock(&self.0)
    }
}

impl Safe for InMemory {
    fn get(&self, name: &str) -> Result<Option<Secret>, NoSafe> {
        Ok(self.kept().get(name).map(Secret::again))
    }

    fn put(&self, name: &str, key: &Secret) -> Result<(), NoSafe> {
        self.kept().insert(name.into(), key.again());
        Ok(())
    }

    fn take_away(&self, name: &str) -> Result<(), NoSafe> {
        self.kept().remove(name);
        Ok(())
    }
}

impl fmt::Debug for InMemory {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("InMemory")
    }
}

fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
#[path = "safe_tests.rs"]
mod safe_tests;
