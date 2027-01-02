//! What the page "Usage and stats" asks for, and the look at the session files that comes again
//! and again for as long as the owner wants tokens counted.

use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use jiff::tz::TimeZone;
use nonlinear_core::{
    Account, AccountLimits, AiProgram, AllowanceLeft, CoreError, FilesRead, KnownAllowances, Ms,
    NotKnownWhy, Part, SessionFolder, Store, Tokens, WhichAccount,
};
use tokio::sync::Notify;
use tokio::task;
use tokio::time::{MissedTickBehavior, interval, timeout};

use crate::door::{App, without_folder};
use crate::programs::{allowances, name_of};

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
    plans: Notify,
    reported: Notify,
    urgent: Mutex<Vec<WhichAccount>>,
    asking: Mutex<Option<WhichAccount>>,
    // Even if the disk is full when a model answers, don't ask that program again.
    stopped: Mutex<Vec<(AiProgram, Ms)>>,
    // And don't start it again at once if its answer couldn't be saved.
    tried: Mutex<Vec<(WhichAccount, Ms)>>,
}

impl Counting {
    pub(crate) fn limit_reported(&self, account: WhichAccount) {
        let mut due = self.urgent.lock().unwrap_or_else(PoisonError::into_inner);
        if !due.contains(&account) {
            due.push(account);
        }
        self.reported.notify_one();
    }

    fn is_urgent(&self, account: WhichAccount) -> bool {
        self.urgent
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(&account)
    }

    fn asking(&self) -> MutexGuard<'_, Option<WhichAccount>> {
        self.asking.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn tried(&self) -> MutexGuard<'_, Vec<(WhichAccount, Ms)>> {
        self.tried.lock().unwrap_or_else(PoisonError::into_inner)
    }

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
        self.plans.notify_one();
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
    if app.is_practice() {
        return;
    }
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
            "The limit is 3,660 days. Request all days instead.".into(),
        )),
    }
}

/// What was read and written on the last so many days.
pub(crate) fn tokens(
    app: &Arc<App>,
    days: Option<u32>,
    range: Option<[Ms; 2]>,
    issues: Option<(bool, u32)>,
) -> Result<Tokens, CoreError> {
    let store = &app.store;
    let (from, to) = match range {
        Some([from, to]) if valid_range(from, to) => (from, to),
        Some(_) => {
            return Err(CoreError::Invalid(
                "Choose a period of up to 3,660 days.".into(),
            ));
        }
        None => (since(store, days)?, store.now()),
    };
    let mut tokens = store.tokens_with_issues(&TimeZone::system(), from, to, issues)?;
    if tokens.is_counting
        && tokens
            .models
            .iter()
            .filter_map(|m| m.name.as_deref())
            .any(|name| !nonlinear_core::prices::has_own_price(name))
        && crate::keys::http::Service::public_models(app).is_ok()
    {
        let day = match store.begin_price_check() {
            Ok(day) => day,
            Err(why) => {
                app.settings
                    .log
                    .line(format!("Couldn’t start the public price list check. {why}"));
                None
            }
        };
        if let Some(day) = day {
            // A slow or missing list must never hold up the page. Unknown prices stay visible.
            let app = Arc::clone(app);
            task::spawn_blocking(move || {
                let rates = match crate::keys::public_prices(&app) {
                    Ok(rates) => rates,
                    Err(why) => {
                        app.settings
                            .log
                            .line(format!("Couldn’t read the public price list. {why}"));
                        return;
                    }
                };
                if app.in_place().is_err() {
                    return;
                }
                match app.store.keep_public_prices(&day, &rates) {
                    Ok(()) => app.live.name(Part::Usage),
                    Err(why) => app
                        .settings
                        .log
                        .line(format!("Couldn’t record the public price list. {why}")),
                }
            });
        }
    }
    let of = app.counting.files.load(Ordering::SeqCst);
    if tokens.is_reading && of > 0 {
        // Some can have gone since they were read, and others have come.
        let read = store.session_files_read()?.min(of);
        tokens.files = Some(FilesRead { read, of });
    }
    Ok(tokens)
}

/// Both pages show the same reason for every account of a program we stopped asking.
pub(crate) fn plan(
    app: &App,
    account: &Account,
) -> Result<(Option<KnownAllowances>, bool), CoreError> {
    let unknown = |at, why| {
        Some(KnownAllowances {
            at,
            allowances: vec![allowances::unknown(why)],
        })
    };
    if account.own_key || account.program.facts().usage.is_none() {
        return Ok((unknown(app.store.now(), NotKnownWhy::NotTold), false));
    }
    let program = account.program;
    let stopped = app
        .counting
        .stopped
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .iter()
        .find(|(p, _)| *p == program)
        .map(|(_, at)| *at);
    if let Some(at) = stopped.or(app.store.stopped_asking(program)?) {
        return Ok((unknown(at, NotKnownWhy::UsedModel), false));
    }
    let known = app.store.known_allowances(program, account.id)?;
    let can_ask =
        !app.is_only_looked_at() && app.settings.places.as_ref().is_some_and(|p| p.has(program));
    Ok((known, can_ask))
}

pub(crate) fn ask_again(app: &App) {
    if app.settings.places.is_some() && !app.is_only_looked_at() {
        app.counting.plans.notify_one();
    }
}

/// Somebody pressed "Refresh", so every account that can be asked is asked now. One that is being
/// asked at this moment isn't asked a second time.
pub(crate) fn refresh(app: &App) -> Result<(), CoreError> {
    let asking = *app.counting.asking();
    for account in app.store.accounts()? {
        if plan(app, &account)?.1 && asking != Some(account.which()) {
            app.counting.limit_reported(account.which());
        }
    }
    Ok(())
}

fn due(app: &App, account: &Account, known: Option<&KnownAllowances>) -> bool {
    let tried = app
        .counting
        .tried()
        .iter()
        .find(|(which, _)| *which == account.which())
        .map(|(_, at)| *at);
    tried.is_none_or(|at| app.store.elapsed().1 - at >= 600_000)
        && known.is_none_or(|old| app.store.now() - old.at >= 600_000)
}

/// What the program of each account said last about its limits.
pub(crate) fn limits(app: &App) -> Result<Vec<AccountLimits>, CoreError> {
    ask_again(app);
    let accounts = app.store.accounts()?.into_iter();
    let asking = *app.counting.asking();
    let one = |account: Account| {
        let (known, can_ask) = plan(app, &account)?;
        Ok(AccountLimits {
            can_ask,
            // This request also queues the other accounts that are due.
            is_asking: asking.is_some_and(|which| {
                which == account.which() || (can_ask && due(app, &account, known.as_ref()))
            }) || app.counting.is_urgent(account.which()),
            account: account.id,
            family: account.family().into(),
            name: account.label,
            program: account.program,
            known,
        })
    };
    accounts.map(one).collect()
}

enum Look {
    Page,
    OnShift,
    Report,
}

/// One reader for all windows. A request wakes it, but never waits for a program.
pub(crate) async fn plans(app: Arc<App>) {
    if app.is_practice() || app.settings.places.is_none() || app.is_only_looked_at() {
        return;
    }
    let mut regular = interval(Duration::from_secs(60));
    regular.set_missed_tick_behavior(MissedTickBehavior::Delay);
    regular.tick().await;
    while !app.counting.is_over() {
        let look = tokio::select! {
            _ = app.counting.plans.notified() => Look::Page,
            _ = app.counting.reported.notified() => Look::Report,
            _ = regular.tick() => Look::OnShift,
        };
        if app.counting.is_over() {
            return;
        }
        let next = Arc::clone(&app);
        if !matches!(
            task::spawn_blocking(move || ask_plans(&next, look)).await,
            Ok(Ok(()))
        ) {
            app.settings
                .log
                .line("Nonlinear couldn't check the AI plans. Look again in a few minutes.");
        }
    }
}

// There is one reader. A window can see both when it starts and when it gives up,
// even if saving its answer fails.
struct Asking<'a>(&'a App);

impl Drop for Asking<'_> {
    fn drop(&mut self) {
        *self.0.counting.asking() = None;
        self.0.live.name(Part::Usage);
    }
}

fn ask_plans(app: &App, look: Look) -> Result<(), CoreError> {
    let Some(places) = &app.settings.places else {
        return Ok(());
    };
    let store = &app.store;
    let on = if matches!(look, Look::OnShift) {
        store.at_work_on()?
    } else {
        Vec::new()
    };
    let check = store.before_pause();
    let mut not_saved = None;
    for account in store.accounts()? {
        if check().is_err() || app.asked.is_over() || !store.is_in_place() {
            break;
        }
        let program = account.program;
        let urgent = {
            let mut due = app
                .counting
                .urgent
                .lock()
                .unwrap_or_else(PoisonError::into_inner);
            due.iter()
                .position(|item| *item == account.which())
                .map(|i| due.swap_remove(i))
                .is_some()
        };
        if !urgent
            && !matches!(look, Look::Page)
            && !on
                .iter()
                .any(|(which, who)| who.on_shift && *which == account.which())
        {
            continue;
        }
        let (known, can_ask) = plan(app, &account)?;
        if !can_ask || (!urgent && !due(app, &account, known.as_ref())) {
            continue;
        }
        // Mark the folder before looking again. Removal either sees this check or
        // we see the account gone. No other account waits for the answer.
        let checking = account.id.map(|id| app.asked.checking_sign_in(id));
        if !store.accounts()?.contains(&account) {
            continue;
        }
        *app.counting.asking() = Some(account.which());
        app.counting
            .tried()
            .retain(|(which, _)| *which != account.which());
        app.counting
            .tried()
            .push((account.which(), store.elapsed().1));
        let _asking = Asking(app);
        app.live.name(Part::Usage);
        let answer = allowances::ask(places, &account, store.now(), &app.asked.stop);
        drop(checking);
        if answer
            .iter()
            .any(|a| a.left == AllowanceLeft::NotKnown(NotKnownWhy::UsedModel))
        {
            app.counting
                .stopped
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push((program, store.now()));
        }
        if check().is_err() {
            break;
        }
        // The others are asked all the same.
        if let Err(why) = store.save_allowances(program, account.id, &answer) {
            not_saved = Some(why);
        } else if !answer.is_empty() {
            // A saved reading has its own time. It can cease to count if the clock goes back.
            app.counting
                .tried()
                .retain(|(which, _)| *which != account.which());
        }
    }
    not_saved.map_or(Ok(()), Err)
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

fn valid_range(from: Ms, to: Ms) -> bool {
    if from <= 0 || to <= from {
        return false;
    }
    let zone = TimeZone::system();
    let day = |at| {
        jiff::Timestamp::from_millisecond(at)
            .ok()
            .map(|t| t.to_zoned_datetime(zone.clone()).date())
    };
    day(from).zip(day(to - 1)).is_some_and(|(start, end)| {
        start
            .until(end)
            .is_ok_and(|span| i64::from(span.get_days()) < i64::from(MOST_DAYS))
    })
}

#[test]
fn a_custom_range_is_at_most_3660_calendar_days() {
    let day = 86_400_000;
    assert!(!valid_range(day, 3662 * day));
}

#[tokio::test]
#[allow(clippy::unwrap_used)]
async fn a_report_only_wakes_the_account_that_reported_it() {
    use nonlinear_core::testing::{Bench, stand_in};
    let b = Bench::new();
    let bin = b.dir.path().join(".local/bin");
    std::fs::create_dir_all(&bin).unwrap();
    let runs = b.dir.path().join("runs");
    let note = format!("echo run >> '{}'\nexit 1", runs.display());
    stand_in(&bin.join("claude"), &note);
    stand_in(&bin.join("agy"), "exit 1");
    let settings = crate::Settings {
        places: Some(crate::Places::under(b.dir.path())),
        ..Default::default()
    };
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    let reader = tokio::spawn(plans(app.clone()));
    let known = |program| app.store.known_allowances(program, None).unwrap().is_some();
    let wait = |program| async move {
        timeout(Duration::from_secs(20), async {
            while !known(program) {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .unwrap();
    };
    // Both are due and off shift. Even a failed check leaves a reading.
    app.counting.limit_reported(WhichAccount {
        program: AiProgram::Antigravity,
        id: None,
    });
    wait(AiProgram::Antigravity).await;
    assert!(!known(AiProgram::Claude));
    ask_again(&app);
    wait(AiProgram::Claude).await;
    // By itself Nonlinear waits ten minutes now. A press doesn't.
    let ran = || std::fs::read_to_string(&runs).unwrap().lines().count();
    let before = ran();
    ask_again(&app);
    tokio::time::sleep(Duration::from_millis(200)).await;
    assert_eq!(ran(), before);
    refresh(&app).unwrap();
    timeout(Duration::from_secs(20), async {
        while ran() == before {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
    app.counting.stop();
    reader.await.unwrap();
}
