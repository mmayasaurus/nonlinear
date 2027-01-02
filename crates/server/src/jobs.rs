//! What the server does regularly, whoever asks for what: the housekeeping, the
//! backups, saving keys that couldn't be saved, telling the owner what couldn't be
//! told at the start, and clearing away old replies.
//! Each job stands alone. One that fails or crashes is written down, told to the
//! owner once, and tried again.

use std::fmt;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::sync::mpsc::{self, Receiver};
use std::thread;

use nonlinear_core::{CoreError, Found, LastLog, Ms, Part, Snapshot, Store, Trouble};

use crate::door::{App, without_folder};
use crate::live::Live;
use crate::log::Log;
use crate::still_runs;

/// How long a call that asks for a backup waits for it.
pub(crate) use nonlinear_core::WAIT_FOR_BACKUP;

const MINUTE: Ms = 60_000;
const HOUR: Ms = 60 * MINUTE;
const LATE: Ms = 3 * HOUR;
const DAY: Ms = 24 * HOUR;

/// What the log calls it.
const LOOKING: &str = "looking whether the programs of the agents still run";

/// The regular jobs, and what they remember between rounds.
pub struct Jobs {
    app: Arc<App>,
    last_round: Option<Ms>,
    /// The time of the newest backup that is known of, and how long the Mac has
    /// been awake since then with this server running.
    newest: Option<Ms>,
    awake: Ms,
    last_backup: Option<Ms>,
    last_clearing: Option<Ms>,
    last_docs: Option<Ms>,
    docs_before: Option<i64>,
    emptying: Pause,
    quiet: still_runs::Quiet,
    backup: Option<Receiver<Result<Snapshot, CoreError>>>,
    schedules: Option<thread::JoinHandle<()>>,
}

/// Whether the data folder is still the one that was opened.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Folder {
    InPlace,
    Moved,
}

impl Jobs {
    pub fn new(app: Arc<App>) -> Jobs {
        Jobs {
            app,
            last_round: None,
            newest: None,
            awake: 0,
            last_backup: None,
            last_clearing: None,
            last_docs: None,
            docs_before: None,
            emptying: Pause::default(),
            quiet: still_runs::Quiet::default(),
            backup: None,
            schedules: None,
        }
    }

    /// Does whatever is due. Nothing at all once the data folder was moved: half
    /// of it would go to one place and half to another.
    pub fn round(&mut self) -> Folder {
        if !self.app.store.is_in_place() {
            return Folder::Moved;
        }
        // A backup that is looked into stays as it was.
        let app = Arc::clone(&self.app);
        let check = app.store.before_pause();
        if self.app.is_only_looked_at() || check().is_err() {
            self.quiet.begin_anew();
            return Folder::InPlace;
        }
        // Even a tick can fill the empty log that is the only sign of a loss.
        if !tell_then_settle(&app, false) && app.store.found().not_noted.is_some() {
            return Folder::InPlace;
        }
        self.job("housekeeping", Trouble::Housekeeping, |app| {
            let retry = app.store.work_stopped() && !app.store.stop_file_saved();
            let result = app.store.housekeeping();
            if retry && app.store.stop_file_saved() {
                app.live.name(nonlinear_core::Part::Crew);
            }
            result
        });
        end_what_has_gone(&self.app);
        if !app.is_practice() {
            attempt(&self.app, LOOKING, true, still_runs::look_again);
            attempt(
                &self.app,
                "looking for notices about API keys",
                true,
                Store::key_notices_on_time,
            );
            let (quiet, most) = (&mut self.quiet, self.app.settings.companion);
            attempt(&self.app, LOOKING, true, |store| quiet.listen(store, most));
        }
        self.job("saving the agents' keys", Trouble::AgentKeys, |app| {
            app.keys.save_what_is_owed(&app.store)
        });
        let now = match catch_unwind(AssertUnwindSafe(|| self.app.store.now())) {
            Ok(now) => now,
            Err(_) => return Folder::InPlace,
        };
        self.finish_emptying(now);
        if !app.is_practice() {
            app.finder.refresh(&app);
            self.look_at_the_backups(now, &check);
        }
        if is_due(self.last_clearing, now, DAY) && check().is_ok() {
            self.job("clearing old replies", Trouble::OldReplies, |app| {
                app.store.forget_old_replies()
            });
            if !app.is_practice() {
                attempt(
                    &self.app,
                    "moving old conversations to Trash",
                    true,
                    |store| {
                        if store.move_old_conversations()? {
                            app.talks.after_undo(&app);
                        }
                        Ok(())
                    },
                );
            }
            // The owner doesn't know of any of them, so only the log has it if that fails.
            let name = "clearing away files that nobody attached";
            attempt(&self.app, name, true, |store| store.forget_unattached());
            if check().is_ok() {
                self.last_clearing = Some(now);
            }
        }
        if !app.is_practice() && check().is_ok() && is_due(self.last_docs, now, MINUTE) {
            attempt(&app, "checking old Docs copies", true, |store| {
                self.docs_before = store.clear_docs_copies(self.docs_before, |path| {
                    #[cfg(target_os = "macos")]
                    {
                        crate::talk::who::only_our_handle(
                            std::path::Path::new("/usr/sbin/lsof"),
                            path,
                        )
                    }
                    #[cfg(not(target_os = "macos"))]
                    {
                        let _ = path;
                        false
                    }
                })?;
                self.last_docs = self.docs_before.is_none().then_some(now);
                Ok(())
            });
        }
        self.last_round = Some(now);
        // A backlog after sleep mustn't hold up this backup or the next round.
        if check().is_ok()
            && self
                .schedules
                .as_ref()
                .is_none_or(thread::JoinHandle::is_finished)
            && matches!(
                try_it(&app, "checking schedules", |app| app.store.has_schedules()),
                Went::Well(true)
            )
        {
            let app = Arc::clone(&app);
            let work = move || {
                if !app.live.is_over() && app.store.is_in_place() {
                    attempt(&app, "filing scheduled issues", true, Store::run_schedules);
                }
            };
            match thread::Builder::new().name("schedules".into()).spawn(work) {
                Ok(job) => self.schedules = Some(job),
                Err(error) => write_down(
                    &self.app.store,
                    &self.app.settings.log,
                    "starting schedules",
                    &error,
                ),
            }
        }
        Folder::InPlace
    }

    /// The backup that was started last, for whoever wants to wait for it.
    pub fn last_backup(&mut self) -> Option<Receiver<Result<Snapshot, CoreError>>> {
        self.backup.take()
    }

    /// Starts a backup if one is due, and says so if there hasn't been one for
    /// too long, whatever holds it up.
    fn look_at_the_backups(&mut self, now: Ms, check: impl Fn() -> Result<(), CoreError>) {
        let (store, log) = (&self.app.store, &self.app.settings.log);
        // Time asleep doesn't count, and neither does a clock that was set.
        let passed = self.last_round.map_or(0, |last| now - last);
        if (0..=store.limits().gap).contains(&passed) {
            self.awake += passed;
        }
        // A list that can't be read says nothing, so what was known still counts.
        // The next backup finds out why.
        let list = store.snapshots();
        if let Ok(snapshots) = &list {
            let newest = newest(snapshots, now);
            if newest > self.newest {
                self.awake = 0;
            }
            self.newest = newest;
        }
        let long_ago = is_due(self.newest, now, LATE);
        if self.awake >= LATE && long_ago {
            tell(store, log, Trouble::LateBackup, true);
        } else if list.is_ok() && !long_ago {
            tell(store, log, Trouble::LateBackup, false);
        }
        // Anything else leaves what the owner was told. A server that has just
        // started doesn't know how long the Mac has been awake without a backup.

        // While one is under way a second would be refused, and its hour would be lost. The
        // next round asks again.
        if self.last_round.is_none() {
            // If that can't be read, the next hour's backup finds out why.
            let _ = store.look_for_a_first_copy();
        }
        if store.is_backing_up() || check().is_err() {
            return;
        }
        let is_due_now = is_due(self.newest, now, HOUR)
            && (is_due(self.last_backup, now, HOUR) || store.take_backup_retry());
        if is_due_now || store.wants_second_copy() {
            self.last_backup = Some(now);
            self.backup = Some(back_up(store, log, &self.app.live));
        }
    }

    /// Finishes what emptying the trash began, if it was cut off, held up, or couldn't be done.
    /// It can write as much as the whole database twice, so when it fails it is left alone for
    /// a while, longer each time.
    fn finish_emptying(&mut self, now: Ms) {
        let (store, log) = (&self.app.store, &self.app.settings.log);
        // A chat program may have stopped since the last round, even while
        // writing the database anew has to wait.
        let check = store.before_pause();
        let cleared = self.app.talks.clear_folders(&self.app);
        if check().is_err() || !store.is_in_place() {
            return;
        }
        if !cleared {
            tell(store, log, Trouble::Emptying, true);
        }
        // Whoever empties the trash meanwhile finishes this too, and then it is over.
        if !self.emptying.is_over(now) && store.has_traces().unwrap_or(true) {
            return;
        }
        let name = "clearing away what was removed from the trash";
        let nothing_is_wrong = |finished| finished || store.waits_only_for_files().unwrap_or(false);
        match try_it(&self.app, name, |app| app.store.finish_emptying()) {
            // Or a file stays, maybe for good, and the list of the trash says why. The owner has
            // nothing to do about that, so a notice about what was wrong before is over.
            Went::Well(finished) if nothing_is_wrong(finished) => {
                self.emptying = Pause::default();
                tell(store, log, Trouble::Emptying, false);
            }
            // Something else is only reading the database just now. The next round costs next to
            // nothing, and it says nothing about what was wrong before.
            Went::Well(_) | Went::Nowhere => {}
            Went::Wrong => {
                self.emptying.failed_at(now);
                tell(store, log, Trouble::Emptying, true);
            }
        }
    }

    fn job(&self, name: &str, trouble: Trouble, work: impl FnOnce(&App) -> Result<(), CoreError>) {
        job(&self.app, name, trouble, work);
    }
}

/// How long something is left alone after it has failed.
#[derive(Debug, Default)]
struct Pause {
    failed: u32,
    last: Option<Ms>,
}

impl Pause {
    fn failed_at(&mut self, now: Ms) {
        self.failed = self.failed.saturating_add(1);
        self.last = Some(now);
    }

    /// Half a minute after the first time, then twice as long each time, up to an hour.
    fn is_over(&self, now: Ms) -> bool {
        let doubled = self.failed.saturating_sub(1).min(7);
        is_due(self.last, now, ((MINUTE / 2) << doubled).min(HOUR))
    }
}

/// What became of something that was tried.
enum Went<T> {
    Well(T),
    /// It has begun just before the end. The next start does it.
    Nowhere,
    /// The log has what was wrong.
    Wrong,
}

fn try_it<T>(app: &App, name: &str, work: impl FnOnce(&App) -> Result<T, CoreError>) -> Went<T> {
    // Going back can begin between two jobs in the same round.
    if app.store.is_going_back() {
        return Went::Nowhere;
    }
    let log = &app.settings.log;
    match catch_unwind(AssertUnwindSafe(|| work(app))) {
        Ok(Ok(value)) => Went::Well(value),
        Ok(Err(CoreError::Stopping | CoreError::GoingBack)) => Went::Nowhere,
        Ok(Err(error)) => {
            write_down(&app.store, log, name, &error);
            Went::Wrong
        }
        Err(_) => {
            log.line(format!("{name} crashed"));
            Went::Wrong
        }
    }
}

/// Does one job, whatever becomes of it, and gives back whether it worked.
pub(crate) fn job(
    app: &App,
    name: &str,
    trouble: Trouble,
    work: impl FnOnce(&App) -> Result<(), CoreError>,
) -> bool {
    let failed = match try_it(app, name, work) {
        Went::Well(()) => false,
        Went::Nowhere => return true,
        Went::Wrong => true,
    };
    tell(&app.store, &app.settings.log, trouble, failed);
    !failed
}

/// Whether something that was last done then is due again. A time that is still
/// ahead comes from a clock that was set back.
fn is_due(last: Option<Ms>, now: Ms, every: Ms) -> bool {
    last.is_none_or(|last| now < last || now - last >= every)
}

/// When the newest backup was made. One from a clock that once ran ahead says
/// nothing about now.
fn newest(snapshots: &[Snapshot], now: Ms) -> Option<Ms> {
    let made = snapshots.iter().map(|snapshot| snapshot.at);
    made.filter(|at| *at <= now).max()
}

/// Refuses to make another backup right after one. Each is a whole copy of the
/// database that stays for two days, so a loop that asks would fill the disk.
pub(crate) fn none_just_made(store: &Store) -> Result<(), CoreError> {
    let snapshots = store.snapshots()?;
    let now = store.now();
    if newest(&snapshots, now).is_some_and(|at| now - at < MINUTE) {
        return Err(CoreError::Invalid(
            "A backup was made less than a minute ago. Wait a moment, then try again.".into(),
        ));
    }
    Ok(())
}

/// Tells the owner about trouble, or that it is over. If that can't be saved
/// either, the log has it.
pub(crate) fn tell(store: &Store, log: &Log, trouble: Trouble, there: bool) {
    if !store.is_going_back() {
        telling(store, log, || store.tell_trouble(trouble, there));
    }
}

/// Saves that Nonlinear is there, as each round does. To be called before `server.json` says
/// so: a run that is cut off has something in the log of its database then, whenever that is.
/// One that had saved nothing yet would leave an empty log, just like one whose log somebody
/// took away, and the next start would say that work may be missing.
///
/// If it fails, the start goes on. The first round tries it again, and tells the owner.
pub(crate) fn save_a_sign_of_life(app: &App) {
    // A backup that is looked into stays as it was.
    if app.is_only_looked_at() {
        return;
    }
    // Then only the log, which is gone or empty, says that something is missing. It has to say
    // so until the owner has been told, and telling is a sign of life too.
    if app.store.found().not_noted.is_some() {
        return;
    }
    attempt(app, "saving a first sign of life", true, |store| {
        store.housekeeping()
    });
}

/// Writes down what the start found before it opened the database, and tells the owner if
/// the run before was cut off. Whatever goes wrong with that, the server goes on, and the
/// regular jobs try again to tell the owner.
pub(crate) fn tell_what_was_found(app: &App) {
    // Whatever a backup that is looked into has to tell is about the folder it is from, and
    // nobody could close a notice in here.
    if app.is_only_looked_at() {
        return;
    }
    let (store, log) = (&app.store, &app.settings.log);
    let found = store.found();
    if let Some(Err(why)) = &found.copy {
        write_down(store, log, "copying the database before this start", why);
    }
    if let Some(why) = &found.no_text {
        write_down(store, log, "writing the text beside the copies", why);
    }
    if let Some(why) = &found.not_noted {
        write_down(store, log, "writing down what has to be told", why);
    }
    if let Some(line) = line_about(found) {
        log.line(line);
    }
    if !found.to_tell.is_empty() && !found.is_missing_something() {
        log.line(
            "An earlier start found that the newest work may be missing. The owner is told, if \
             that hasn't worked yet",
        );
    }
    tell_then_settle(app, true);
}

fn tell_then_settle(app: &App, say_so: bool) -> bool {
    // A pause is quiet in attempt, but it doesn't mean the owner was told.
    let mut told = false;
    attempt(app, "telling the owner", say_so, |store| {
        store.tell_cut_off()?;
        told = true;
        Ok(())
    });
    if !told {
        return false;
    }
    let last = app.interrupted_through.load(Ordering::SeqCst);
    if last != 0 {
        attempt(app, "saving interrupted chats", say_so, |store| {
            store.chats_cut_off_through(last, app.review_through)?;
            app.interrupted_through.store(0, Ordering::SeqCst);
            Ok(())
        });
    }
    if say_so && app.store.found().not_noted.is_some() {
        app.talks.clear_folders(app);
    }
    forget_what_was_told(app);
    try_after_going_back(app, say_so);
    true
}

/// Look closely at the start and every ten minutes. A number can be taken again, or still
/// belong to a program whose end nobody has asked for. A failed look is due again next round.
pub(crate) fn end_what_has_gone(app: &App) {
    // Nobody works in a backup that is looked into, and it stays as it was.
    if !app.is_only_looked_at() && !app.is_practice() {
        attempt(app, LOOKING, true, |store| {
            let last = app.last_look.load(Ordering::SeqCst);
            let now = store.elapsed().1;
            if is_due((last >= 0).then_some(last), now, 10 * MINUTE)
                && still_runs::look_at_all(store, app.settings.what_runs)?
            {
                app.last_look.store(now, Ordering::SeqCst);
            }
            Ok(())
        });
    }
}

/// For a start that comes after Nonlinear went back to a backup, or after it was stopped while
/// it got ready to: gives the folder with everything from before its name, if it doesn't
/// have it yet, and tells the owner which of the two it was. The claims in a backup that
/// Nonlinear went back to were ended before it came here. Whatever goes wrong, the server
/// goes on, and each regular round tries again until it succeeds once.
fn try_after_going_back(app: &App, say_so: bool) {
    // A backup that is looked into is a copy of its own, and nobody goes back in there.
    if app.is_only_looked_at() || app.is_practice() || app.settled_going_back.load(Ordering::SeqCst)
    {
        return;
    }
    let log = &app.settings.log;
    let name = "saying whether Nonlinear went back to a backup";
    attempt(app, name, say_so, |store| {
        let went = store.after_going_back()?;
        app.settled_going_back.store(true, Ordering::SeqCst);
        if let Some(went) = went {
            log.line("Nonlinear went back to a backup before this start. The owner was told.");
            if let Some((snapshot, folder)) = went.second {
                drop(backup_job(&app.store, log, &app.live, move |store, _| {
                    store.copy_after_going_back(snapshot, &folder)
                }));
            }
        }
        Ok(())
    });
}

/// Takes away the note about what the owner has been told, or tries to. Each round tries it
/// again. Only the first failure is a line in the log, whether that is at the start or in a
/// round: at the start there is nothing to forget yet if the owner couldn't be told.
fn forget_what_was_told(app: &App) {
    forget_with(app, |store| store.forget_what_was_told());
}

fn forget_with(app: &App, forget: impl FnOnce(&Store) -> Result<(), CoreError>) {
    let say_so = !app.couldnt_forget.load(Ordering::SeqCst);
    let name = "forgetting what the owner has been told";
    if !attempt(app, name, say_so, forget) {
        app.couldnt_forget.store(true, Ordering::SeqCst);
    }
}

/// Also if nothing was cut off: a log that is there can be swapped, and whoever finds that
/// out later looks for the copy.
fn line_about(found: &Found) -> Option<String> {
    let run = if found.cut_off {
        "Nonlinear was cut off the last time it ran"
    } else {
        // It can still have been: while it stopped, after `server.json` was taken away.
        "Nothing says that Nonlinear was cut off, but nonlinear.db-wal still had something in it"
    };
    let database = match found.log {
        LastLog::None => return None,
        LastLog::Whole => "The database is in order",
        LastLog::NotCounted => {
            "The database is in order, but another program was just using it, so nothing can say \
             whether the end of nonlinear.db-wal was missing"
        }
        LastLog::NotWhole => {
            "The end of nonlinear.db-wal was missing or couldn't be read, so the newest work may \
             be missing"
        }
        LastLog::Gone => "nonlinear.db-wal was gone or empty, so the newest work may be missing",
    };
    let copy = match &found.copy {
        Some(Ok(copy)) => format!("The database as it was before this start is in {copy}"),
        _ => "There is no copy of the database as it was before this start".into(),
    };
    Some(format!("{run}. {database}. {copy}"))
}

fn telling(store: &Store, log: &Log, tell: impl FnOnce() -> Result<(), CoreError>) {
    match catch_unwind(AssertUnwindSafe(tell)) {
        Ok(Ok(()) | Err(CoreError::GoingBack)) => {}
        Ok(Err(error)) => write_down(store, log, "telling the owner", &error),
        Err(_) => log.line("telling the owner crashed"),
    }
}

/// Does something that neither a start nor a round may depend on, whatever becomes of it, and
/// gives back whether it worked. If not, that is a line in the log, if `say_so`.
fn attempt(
    app: &App,
    name: &str,
    say_so: bool,
    work: impl FnOnce(&Store) -> Result<(), CoreError>,
) -> bool {
    let (store, log) = (&app.store, &app.settings.log);
    if store.is_going_back() {
        return true;
    }
    let done = catch_unwind(AssertUnwindSafe(|| work(store)));
    match &done {
        Ok(Ok(()) | Err(CoreError::GoingBack | CoreError::Stopping)) => return true,
        _ if !say_so => {}
        Ok(Err(error)) => write_down(store, log, name, error),
        Err(_) => log.line(format!("{name} crashed")),
    }
    false
}

fn write_down(store: &Store, log: &Log, name: &str, error: &dyn fmt::Display) {
    let why = without_folder(store, &error.to_string());
    log.line(format!("{name} failed: {why}"));
}

/// Makes a backup in a thread of its own. Nothing has to wait for it: a second
/// disk that never answers can keep it there for good. What comes of it can be
/// had from what this gives back. The window hears that it is over, however it went.
pub(crate) fn back_up(
    store: &Arc<Store>,
    log: &Log,
    live: &Arc<Live>,
) -> Receiver<Result<Snapshot, CoreError>> {
    backup_job(store, log, live, |store, live| {
        store.takes_changes()?;
        store.back_up_with_cleanup(|| !live.is_over() && store.takes_changes().is_ok())
    })
}

fn backup_job(
    store: &Arc<Store>,
    log: &Log,
    live: &Arc<Live>,
    make: impl FnOnce(&Store, &Live) -> Result<Snapshot, CoreError> + Send + 'static,
) -> Receiver<Result<Snapshot, CoreError>> {
    let (done, made) = mpsc::channel();
    let work = {
        let (store, log, done) = (Arc::clone(store), log.clone(), done.clone());
        let live = Arc::clone(live);
        move || {
            let before = store.files_may_stay_longer();
            let made = catch_unwind(AssertUnwindSafe(|| make(&store, &live)));
            let crashed = made.is_err();
            let made = made.unwrap_or_else(|_| {
                let mut said =
                    String::from("The backup stopped because of a mistake in Nonlinear.");
                if store.has_a_backup() {
                    said.push_str(" Your previous backups are still available.");
                }
                Err(CoreError::Internal(said))
            });
            // Whatever came of the backup: a second copy can have looked at its files all the
            // same. Only what did something is a line.
            for went in store.take_let_go() {
                if went.says_something() {
                    log.line(went);
                }
            }
            match &made {
                Ok(_) => log.line("backup made"),
                Err(CoreError::GoingBack) => {}
                // It has told the owner itself, unless it crashed.
                Err(error) => write_down(&store, &log, "backup", error),
            }
            if crashed || made.is_ok() {
                tell(&store, &log, Trouble::Backup, crashed);
            }
            if store.files_may_stay_longer() != before {
                live.name(Part::Trash);
            }
            live.name(Part::Backups);
            // A second folder was chosen too late for this one.
            if store.wants_second_copy() {
                live.jobs_wanted.notify_one();
            }
            // Often nobody waits for it.
            let _ = done.send(made);
        }
    };
    if let Err(error) = thread::Builder::new().name("backup".into()).spawn(work) {
        write_down(store, log, "backup", &error);
        tell(store, log, Trouble::Backup, true);
        live.name(Part::Backups);
        let _ = done.send(Err(CoreError::Internal(
            "The computer couldn't start a backup. Try again in a moment.".into(),
        )));
    }
    made
}

#[cfg(test)]
#[path = "jobs_tests.rs"]
mod jobs_tests;
