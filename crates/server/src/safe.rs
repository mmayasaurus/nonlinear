//! Where keys and sign-ins are kept: in the Mac's Keychain, and in no file, database, log or
//! backup of ours. A folder for tests keeps them in memory, and they are gone with it.
//!
//! It is the Keychain that is kept in a file and opened by the owner's sign-in to the Mac
//! ("login"). The newer one wants a profile from Apple (Apple's TN3137), and Nonlinear has none.
//! Each item there belongs to the program that made it. The Mac knows that program by its
//! signature, and an app without a certificate of Apple's gets another one with each build. So
//! after an update the Mac may ask the owner once for each item.

use std::collections::BTreeMap;
use std::fmt;
use std::sync::mpsc::{RecvTimeoutError, channel};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{CoreError, Store};
use security_framework::passwords::{
    PasswordOptions, delete_generic_password_options, generic_password,
    set_generic_password_options,
};
use zeroize::Zeroizing;

/// How long the Mac has for one call. If it asks the owner something, so do they.
const PATIENCE: Duration = Duration::from_secs(10);
/// What the items are called for the owner, also when the Mac asks.
const SERVICE: &str = "Nonlinear";

/// What the Mac answers with (`SecBase.h`).
type OSStatus = i32;
const NOT_FOUND: OSStatus = -25300;

/// A place for keys. Every call can take up to 10 seconds, so make it where that holds nobody
/// up: `spawn_blocking`, and never while the database is held.
///
/// A name isn't secret. Every program of this Mac's owner can list the names in the Keychain
/// without a question. So it says what the key is for by a number, such as `key.3`, and never
/// says a person, an address or a project.
pub trait Safe: fmt::Debug + Send + Sync {
    /// Nothing if there is none by that name.
    fn get(&self, name: &str) -> Result<Option<Secret>, NoSafe>;
    /// Also over the one that is there.
    fn put(&self, name: &str, key: &Secret) -> Result<(), NoSafe>;
    /// It is fine if there is none.
    fn take_away(&self, name: &str) -> Result<(), NoSafe>;
}

/// The place for the keys of this database: the Mac's Keychain for the owner's own, and memory
/// for every other. No build for tests can open the owner's own, so none gets at the Keychain.
/// Make one when the server starts, and share it.
pub fn safe_for(store: &Store) -> Result<Arc<dyn Safe>, CoreError> {
    chosen(store.is_everyday(), || store.word_for_names())
}

fn chosen(
    is_everyday: bool,
    word: impl FnOnce() -> Result<String, CoreError>,
) -> Result<Arc<dyn Safe>, CoreError> {
    if !is_everyday {
        return Ok(Arc::new(InMemory::default()));
    }
    Ok(Arc::new(Keychain {
        word: word()?,
        items: Arc::new(Mac),
        turn: Arc::default(),
        patience: PATIENCE,
    }))
}

/// A key, or anything else that nobody may see. It is overwritten when it goes.
///
/// ```
/// let key = nonlinear_server::Secret::new(b"made up".to_vec());
/// let bytes: &[u8] = key.open();
/// ```
///
/// It can't be printed, not even for finding a mistake:
///
/// ```compile_fail
/// let key = nonlinear_server::Secret::new(b"made up".to_vec());
/// let _ = format!("{key}");
/// ```
/// ```compile_fail
/// let key = nonlinear_server::Secret::new(b"made up".to_vec());
/// let _ = format!("{key:?}");
/// ```
///
/// Nor copied, compared or turned into JSON:
///
/// ```compile_fail
/// let key = nonlinear_server::Secret::new(b"made up".to_vec());
/// let _: nonlinear_server::Secret = key.clone();
/// ```
/// ```compile_fail
/// let key = nonlinear_server::Secret::new(b"made up".to_vec());
/// let _ = key == key;
/// ```
/// ```compile_fail
/// let key = nonlinear_server::Secret::new(b"made up".to_vec());
/// let _ = serde_json::to_string(&key);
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

    /// Only for keeping it here.
    fn again(&self) -> Secret {
        Secret::new(self.open().to_vec())
    }
}

/// Why a key couldn't be kept, read or taken away. Has neither the key nor its name.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NoSafe {
    /// The owner said no, or gave a wrong password.
    Refused,
    Locked,
    /// Nobody knows whether it is still done: see `Keychain`.
    Silent,
    /// There is no Keychain, or it can't be written to.
    NotThere,
    /// Anything else, with the Mac's number for it. Without one it is a mistake of our own.
    Failed(Option<OSStatus>),
}

impl fmt::Display for NoSafe {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            NoSafe::Refused => {
                "The Mac's Keychain didn't let Nonlinear in, because somebody said no or the \
                 password was wrong. Try again, and choose \"Always Allow\" when the Mac asks."
            }
            NoSafe::Locked => {
                "The Mac's Keychain is locked. Unlock the Mac. If that isn't it, open the app \
                 Keychain Access and unlock \"login\" there. Then try again."
            }
            NoSafe::Silent => {
                "The Mac's Keychain didn't answer in time. Look whether the Mac is asking you \
                 something, and answer it. Then try again."
            }
            NoSafe::NotThere => {
                "Nonlinear can't use the Mac's Keychain. Open the app Keychain Access and look \
                 whether \"login\" is there and unlocked. Then try again."
            }
            NoSafe::Failed(code) => {
                f.write_str(
                    "The Mac's Keychain couldn't do that. Try again. If it stays like this, \
                     restart the Mac.",
                )?;
                return code.map_or(Ok(()), |code| {
                    write!(f, " The Mac's number for it: {code}.")
                });
            }
        })
    }
}

impl std::error::Error for NoSafe {}

/// What the numbers of `SecBase.h` mean for the owner.
fn why(code: OSStatus) -> NoSafe {
    match code {
        // errSecUserCanceled, errSecAuthFailed
        -128 | -25293 => NoSafe::Refused,
        // errSecInteractionNotAllowed, errSecInteractionRequired, errSecInDarkWake
        -25308 | -25315 | -25320 => NoSafe::Locked,
        // errSecWrPerm, errSecNotAvailable, errSecReadOnly, errSecNoSuchKeychain,
        // errSecInvalidKeychain, errSecNoDefaultKeychain
        -61 | -25291 | -25292 | -25294 | -25295 | -25307 => NoSafe::NotThere,
        code => NoSafe::Failed(Some(code)),
    }
}

/// The Mac's Keychain, for the keys of one database. Only `safe_for` makes one.
///
/// Nobody waits longer than 10 seconds for it, whatever the Mac asks its owner meanwhile. A call
/// to the Mac can't be broken off, so it goes on waiting in a thread of its own after that:
///
/// - Until it ends, every other call gets `Silent` at once and isn't done later either. So there
///   is never more than one that waits, and nothing is done in another order than it was asked.
/// - If the owner says yes after all, a `put` or a `take_away` is still done. So after `Silent`
///   nobody knows which it is. Do the same again, or ask with `get`.
/// - A key that a `get` brings then is overwritten.
pub struct Keychain {
    /// Each name begins with it. So another data folder, which has another one, finds nothing.
    word: String,
    items: Arc<dyn Safe>,
    turn: Arc<Turn>,
    patience: Duration,
}

/// One call at a time.
#[derive(Default)]
struct Turn {
    now: Mutex<Now>,
    changed: Condvar,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
enum Now {
    #[default]
    Free,
    Working,
    /// Whoever asked has given up on it.
    Late,
}

/// Gives the turn back when it goes, also after a crash.
struct Done(Arc<Turn>);

impl Drop for Done {
    fn drop(&mut self) {
        *lock(&self.0.now) = Now::Free;
        self.0.changed.notify_all();
    }
}

impl Keychain {
    fn ask<T: Send + 'static>(
        &self,
        name: &str,
        call: impl FnOnce(&dyn Safe, &str) -> Result<T, NoSafe> + Send + 'static,
    ) -> Result<T, NoSafe> {
        let until = Instant::now() + self.patience;
        let (now, waited) = self
            .turn
            .changed
            .wait_timeout_while(lock(&self.turn.now), self.patience, |now| {
                *now == Now::Working
            })
            .unwrap_or_else(PoisonError::into_inner);
        let mut now = now;
        if waited.timed_out() || *now == Now::Late {
            return Err(NoSafe::Silent);
        }
        *now = Now::Working;
        drop(now);

        let (say, said) = channel();
        let (items, name) = (Arc::clone(&self.items), format!("{}.{name}", self.word));
        let done = Done(Arc::clone(&self.turn));
        // If there is no thread, `done` goes with what it was to do.
        thread::Builder::new()
            .name("keychain".into())
            .spawn(move || {
                let _done = done;
                // Nobody may be there any more. Then a key is overwritten here.
                let _ = say.send(call(&*items, &name));
            })
            .map_err(|_| NoSafe::Failed(None))?;
        match said.recv_timeout(until.saturating_duration_since(Instant::now())) {
            Ok(answer) => answer,
            Err(RecvTimeoutError::Disconnected) => Err(NoSafe::Failed(None)),
            Err(RecvTimeoutError::Timeout) => {
                let mut now = lock(&self.turn.now);
                // It may have come in the last moment.
                if let Ok(answer) = said.try_recv() {
                    return answer;
                }
                *now = Now::Late;
                self.turn.changed.notify_all();
                Err(NoSafe::Silent)
            }
        }
    }
}

impl Safe for Keychain {
    fn get(&self, name: &str) -> Result<Option<Secret>, NoSafe> {
        self.ask(name, |items, name| items.get(name))
    }

    fn put(&self, name: &str, key: &Secret) -> Result<(), NoSafe> {
        let key = key.again();
        self.ask(name, move |items, name| items.put(name, &key))
    }

    fn take_away(&self, name: &str) -> Result<(), NoSafe> {
        self.ask(name, |items, name| items.take_away(name))
    }
}

impl fmt::Debug for Keychain {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("Keychain")
    }
}

/// The Mac's own calls. Each one can wait for the owner without an end. The copies of a key
/// that the Mac makes on the way are out of our reach.
#[derive(Debug)]
struct Mac;

impl Mac {
    fn item(name: &str) -> PasswordOptions {
        PasswordOptions::new_generic_password(SERVICE, name)
    }
}

impl Safe for Mac {
    fn get(&self, name: &str) -> Result<Option<Secret>, NoSafe> {
        match generic_password(Mac::item(name)) {
            Ok(bytes) => Ok(Some(Secret::new(bytes))),
            Err(error) if error.code() == NOT_FOUND => Ok(None),
            Err(error) => Err(why(error.code())),
        }
    }

    fn put(&self, name: &str, key: &Secret) -> Result<(), NoSafe> {
        // Adds it, and changes the one that is there if there is one.
        set_generic_password_options(key.open(), Mac::item(name)).map_err(|error| why(error.code()))
    }

    fn take_away(&self, name: &str) -> Result<(), NoSafe> {
        match delete_generic_password_options(Mac::item(name)) {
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
