//! What the page "Usage and stats" asks for, and the look at the session files that comes again
//! and again for as long as the owner wants tokens counted.

use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::time::Duration;

use jiff::tz::TimeZone;
use nonlinear_core::{
    AccountLimits, CoreError, FilesRead, KnownLimits, Ms, Part, SessionFolder, Store, Tokens,
};
use tokio::sync::Notify;
use tokio::task;
use tokio::time::{MissedTickBehavior, interval, timeout};

use crate::door::{App, without_folder};
use crate::programs::{family_of, name_of};

use super::tokens::{Counted, Source, how_many, read_session_files};

/// How often the window hears of new numbers while a look goes on. The first one can take
/// minutes, and they grow all the time.
const SAYS: Duration = Duration::from_secs(2);

/// The looks at the session files.
#[derive(Default)]
pub(crate) struct Counting {
    /// Whether the owner wants it, as the database says it too. This one can be asked at each
    /// line of a file.
    is_wanted: AtomicBool,
    /// The server ends.
    is_over: AtomicBool,
    /// How many files there are, while they are read for the first time. 0: nobody knows.
    files: AtomicI64,
    wake: Notify,
}

impl Counting {
    /// The owner has just turned it on or off. Off, a look that goes on ends soon.
    pub(crate) fn goes_on(&self, on: bool) {
        self.is_wanted.store(on, Ordering::SeqCst);
        if on {
            self.wake.notify_one();
        }
    }

    /// Ends a look, and there is no other one.
    pub(crate) fn stop(&self) {
        self.is_over.store(true, Ordering::SeqCst);
        self.wake.notify_one();
    }

    fn is_over(&self) -> bool {
        self.is_over.load(Ordering::SeqCst)
    }

    fn may_go_on(&self) -> bool {
        self.is_wanted.load(Ordering::SeqCst) && !self.is_over()
    }
}

/// Looks for something new in the session files, each time after a while and at once when the
/// owner has turned counting on. The window hears of it when there is something.
pub(crate) async fn follow(app: Arc<App>) {
    // So that the log has it once, and not each time.
    let mut has_failed = false;
    let mut day = app.store.last_days(1);
    while !app.counting.is_over() {
        let look = {
            let app = Arc::clone(&app);
            task::spawn_blocking(move || look(&app))
        };
        let (went, was_first) = tell_meanwhile(&app, look).await;
        match went {
            // Somebody turned it off just then, or the server ends.
            Err(CoreError::Forbidden(_) | CoreError::Stopping) => {}
            Err(why) => {
                if !has_failed {
                    let why = without_folder(&app.store, &why.to_string());
                    let log = &app.settings.log;
                    log.line(format!("counting tokens failed: {why}"));
                }
                has_failed = true;
            }
            Ok(counted) => {
                has_failed = false;
                // The days that are shown move on at midnight, also if nobody does anything.
                let today = app.store.last_days(1);
                let is_another_day = std::mem::replace(&mut day, today) != today;
                if was_first || is_another_day || counted.is_some_and(|one| one.files > 0) {
                    app.live.name(Part::Usage);
                }
            }
        }
        let _ = timeout(app.settings.counting, app.counting.wake.notified()).await;
    }
}

type Went = (Result<Option<Counted>, CoreError>, bool);

/// Waits for a look, and has the window ask for the numbers from time to time meanwhile.
async fn tell_meanwhile(app: &App, look: task::JoinHandle<Went>) -> Went {
    let mut says = interval(SAYS);
    says.set_missed_tick_behavior(MissedTickBehavior::Delay);
    // The first one comes at once.
    says.tick().await;
    tokio::pin!(look);
    loop {
        tokio::select! {
            went = &mut look => return went.unwrap_or_else(|_| {
                let crashed = "The look at the session files stopped because of a mistake in Nonlinear.";
                (Err(CoreError::Internal(crashed.into())), false)
            }),
            _ = says.tick() => if app.counting.may_go_on() {
                app.live.name(Part::Usage);
            },
        }
    }
}

/// One look, if the owner wants it, and whether it was the first one that got to the end.
fn look(app: &App) -> Went {
    let mut was_first = false;
    let went = try_to_look(app, &mut was_first);
    app.counting.files.store(0, Ordering::SeqCst);
    (went, was_first)
}

fn try_to_look(app: &App, was_first: &mut bool) -> Result<Option<Counted>, CoreError> {
    let (store, counting) = (&app.store, &app.counting);
    let Some(places) = &app.settings.places else {
        return Ok(None);
    };
    // A backup that is looked into stays as it was. And once the data folder was moved, nothing
    // is saved any more.
    if app.is_only_looked_at() || !store.is_in_place() {
        return Ok(None);
    }
    let is_wanted = store.counts_tokens()?;
    counting.is_wanted.store(is_wanted, Ordering::SeqCst);
    if !is_wanted {
        return Ok(None);
    }
    let sources = Source::all(places, &store.accounts()?);
    let is_first = store.tokens(store.last_days(1), store.now())?.is_reading;
    if is_first {
        let files = i64::try_from(how_many(&sources)).unwrap_or(i64::MAX);
        counting.files.store(files, Ordering::SeqCst);
    }
    let stop = || !counting.may_go_on();
    let counted = read_session_files(store, &sources, &TimeZone::system(), &stop)?;
    *was_first = is_first && counted.is_done;
    Ok(Some(counted))
}

// ---- What the page asks for ----

/// Ten years. An answer has a line for each day, so no number of them may be without an end.
const MOST_DAYS: u32 = 3_660;

/// When the last so many days began. Without a number it is all there is.
pub(crate) fn since(store: &Store, days: Option<u32>) -> Result<Ms, CoreError> {
    match days {
        None => Ok(0),
        Some(days) if days <= MOST_DAYS => Ok(store.last_days(days)),
        Some(_) => Err(CoreError::Invalid(
            "3,660 days are the most that can be asked for. Ask for all of them instead.".into(),
        )),
    }
}

/// What was read and written on the last so many days.
pub(crate) fn tokens(app: &App, days: Option<u32>) -> Result<Tokens, CoreError> {
    let store = &app.store;
    let from = since(store, days)?;
    let mut tokens = store.tokens(from, store.now())?;
    let of = app.counting.files.load(Ordering::SeqCst);
    if tokens.is_reading && of > 0 {
        // Some can have gone since they were read, and others have come.
        let read = store.session_files_read()?.min(of);
        tokens.files = Some(FilesRead { read, of });
    }
    Ok(tokens)
}

/// What the program of each account said last about its limits.
pub(crate) fn limits(app: &App) -> Result<Vec<AccountLimits>, CoreError> {
    let accounts = app.store.accounts()?.into_iter();
    let one = |account: nonlinear_core::Account| {
        let known: Option<KnownLimits> = app.store.known_limits(account.program, account.id)?;
        Ok(AccountLimits {
            account: account.id,
            family: family_of(&account).into(),
            name: account.label,
            program: account.program,
            known,
        })
    };
    accounts.map(one).collect()
}

/// The folders that are read once the owner wants tokens counted, each once, and only those that
/// are there.
pub(crate) fn folders(app: &App) -> Result<Vec<SessionFolder>, CoreError> {
    let Some(places) = &app.settings.places else {
        return Ok(Vec::new());
    };
    let mut all: Vec<SessionFolder> = Vec::new();
    for source in Source::all(places, &app.store.accounts()?) {
        for folder in source.folders().into_iter().filter(|one| one.is_dir()) {
            let folder = SessionFolder {
                program: name_of(source.program).into(),
                folder: short(&folder, &places.home),
            };
            if !all.contains(&folder) {
                all.push(folder);
            }
        }
    }
    Ok(all)
}

/// A folder as people write it, with `~` for the home folder.
fn short(folder: &Path, home: &Path) -> String {
    match folder.strip_prefix(home) {
        Ok(within) => format!("~/{}", within.display()),
        Err(_) => folder.display().to_string(),
    }
}
