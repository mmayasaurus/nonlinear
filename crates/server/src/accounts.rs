//! The AI accounts: what the window shows of them, their folders, and which one an agent's
//! program is started on.

use std::collections::BTreeMap;
use std::fs::{self, DirBuilder};
use std::os::unix::fs::DirBuilderExt;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{
    Mutex, MutexGuard, PoisonError, RwLock, RwLockReadGuard, RwLockWriteGuard, TryLockError,
};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{Account, CoreError, Ctx, Store, held_words};
use nonlinear_wire::{
    AccountView, Accounts, AtWorkOn, NewAccount, Part, RunsOn, SignInTo, WhichAccount,
};
use uuid::Uuid;

use crate::door::App;
use crate::programs::{LINK, Places, Program, guide_of, is_own_folder, look_at_all};
use crate::refusal::Refusal;

/// In a copy that isn't the one that is used every day.
pub(crate) const NOT_HERE: &str = "This copy of Nonlinear doesn't look at the AI programs on this Mac. Use the Nonlinear that \
     you use every day.";

/// While an account goes, about one that wasn't asked about before.
const LATER: &str = "Another account is being removed. Nonlinear hasn't sent the request yet. Try \
                     again in a moment.";

/// How often whoever wants to ask looks whether it is their turn.
const AGAIN: Duration = Duration::from_millis(20);

/// What the programs said last, and when they were asked. Several windows ask at once, and
/// then it is enough that each program is started once.
#[derive(Default)]
pub(crate) struct Asked {
    // A chat protects its account folder without announcing a removal or
    // throwing away the last reading on the accounts page.
    folders: RwLock<()>,
    #[cfg(test)]
    pub(crate) waiting_for_folder: Mutex<Option<std::sync::mpsc::Sender<()>>>,
    // Only numbered accounts have a folder that can go to the Trash.
    checking: Mutex<BTreeMap<i64, usize>>,
    /// Held for as long as they are asked.
    last: Mutex<Option<(Instant, Accounts)>>,
    /// While removal holds the lock, the window can still read the last answer.
    going: Mutex<Option<(WhichAccount, Option<Accounts>)>>,
    /// Looking at the link again on window focus mustn't start another login shell.
    pub(crate) non_by_name: std::sync::OnceLock<bool>,
    /// The server ends, and no program may outlive it.
    pub(crate) stop: AtomicBool,
}

impl Asked {
    /// Settings can use an answer we have, but must not wait for a sign-in check.
    pub(crate) fn signed_out(&self, program: nonlinear_wire::AiProgram, id: Option<i64>) -> bool {
        self.last
            .try_lock()
            .ok()
            .as_deref()
            .and_then(Option::as_ref)
            .is_some_and(|(_, list)| {
                list.accounts.iter().any(|one| {
                    one.program == program
                        && one.id == id
                        && one.signed_in == nonlinear_wire::SignedIn::No
                })
            })
    }

    /// Has every program that was started end, and starts no more.
    pub(crate) fn stop(&self) {
        self.stop.store(true, Ordering::SeqCst);
    }

    pub(crate) fn is_over(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
    }

    pub(crate) fn using_folder(&self) -> RwLockReadGuard<'_, ()> {
        self.folders.read().unwrap_or_else(PoisonError::into_inner)
    }

    pub(crate) fn changing_accounts(
        &self,
        until: Instant,
        interrupted: impl Fn() -> bool,
    ) -> Option<RwLockWriteGuard<'_, ()>> {
        loop {
            if self.is_over() || interrupted() {
                return None;
            }
            match self.folders.try_write() {
                Ok(guard) => return Some(guard),
                Err(TryLockError::Poisoned(error)) => return Some(error.into_inner()),
                Err(TryLockError::WouldBlock) if Instant::now() >= until => return None,
                Err(TryLockError::WouldBlock) => {
                    #[cfg(test)]
                    if let Some(tell) = locked(&self.waiting_for_folder).take() {
                        let _ = tell.send(());
                    }
                    thread::sleep(AGAIN);
                }
            }
        }
    }

    pub(crate) fn checking_sign_in(&self, id: i64) -> Checking<'_> {
        *locked(&self.checking).entry(id).or_default() += 1;
        Checking { asked: self, id }
    }

    pub(crate) fn wait_for_sign_ins(
        &self,
        id: i64,
        most: Duration,
        interrupted: impl Fn() -> bool,
    ) -> bool {
        let since = Instant::now();
        while locked(&self.checking).contains_key(&id) {
            if self.is_over() || interrupted() || since.elapsed() >= most {
                return false;
            }
            thread::sleep(AGAIN);
        }
        true
    }

    /// Keep new chats and account checks out while the folder goes. Forget the last answer too.
    pub(crate) fn alone(
        &self,
        which: WhichAccount,
        interrupted: impl Fn() -> bool,
    ) -> Option<Alone<'_>> {
        let until = Instant::now() + crate::chats::WAIT_FOR_PROGRAM;
        let folders = self.changing_accounts(until, &interrupted)?;
        let mut last = loop {
            if self.is_over() || interrupted() {
                return None;
            }
            match self.last.try_lock() {
                Ok(last) => break last,
                Err(TryLockError::Poisoned(error)) => break error.into_inner(),
                Err(TryLockError::WouldBlock) if Instant::now() >= until => return None,
                Err(TryLockError::WouldBlock) => thread::sleep(AGAIN),
            }
        };
        if self.is_over() || interrupted() {
            return None;
        }
        *locked(&self.going) = Some((which, last.take().map(|(_, answer)| answer)));
        Some(Alone {
            of: self,
            _last: last,
            _folders: folders,
        })
    }

    /// Waits until the last one has.
    pub(crate) fn wait(&self) {
        drop(self.last.lock().unwrap_or_else(PoisonError::into_inner));
    }
}

/// Even a program that crashes while checking a sign-in lets its folder go.
pub(crate) struct Checking<'a> {
    asked: &'a Asked,
    id: i64,
}

impl Drop for Checking<'_> {
    fn drop(&mut self) {
        let mut checking = locked(&self.asked.checking);
        if let Some(count) = checking.get_mut(&self.id) {
            *count -= 1;
            if *count == 0 {
                checking.remove(&self.id);
            }
        }
    }
}

/// An account goes. The list and its folders stay put until then.
pub(crate) struct Alone<'a> {
    of: &'a Asked,
    _folders: RwLockWriteGuard<'a, ()>,
    _last: MutexGuard<'a, Option<(Instant, Accounts)>>,
}

impl Drop for Alone<'_> {
    fn drop(&mut self) {
        *locked(&self.of.going) = None;
    }
}

fn locked<T>(it: &Mutex<T>) -> MutexGuard<'_, T> {
    it.lock().unwrap_or_else(PoisonError::into_inner)
}

/// How each account is signed in. `since` is when the window asked: an answer that was
/// asked for after that is as good as a new one. While an account goes, it is what they said
/// last.
pub(crate) fn ask(app: &App, since: Instant) -> Result<Accounts, CoreError> {
    let (last, going) = loop {
        match app.asked.last.try_lock() {
            Ok(last) => break (Some(last), None),
            Err(TryLockError::Poisoned(last)) => break (Some(last.into_inner()), None),
            Err(TryLockError::WouldBlock) => {}
        }
        let going = locked(&app.asked.going).clone();
        match going {
            Some((which, Some(answer))) => {
                return Ok(Accounts {
                    going: Some(which),
                    ..answer
                });
            }
            Some((which, None)) => break (None, Some(which)),
            None => thread::sleep(AGAIN),
        }
    };
    if let Some(Some((asked, accounts))) = last.as_deref()
        && *asked >= since
    {
        return Ok(accounts.clone());
    }
    let (asked, asked_at) = (Instant::now(), app.store.now());
    let accounts = app.store.accounts()?;
    let programs = match &app.settings.places {
        Some(places) if going.is_none() => look_at_all(places, &accounts, &app.asked.stop),
        places => {
            let why = if going.is_some() { LATER } else { NOT_HERE };
            accounts
                .iter()
                .map(|one| Program::not_asked(places.as_ref(), one.program, why))
                .collect()
        }
    };
    if going.is_none() {
        crate::usage::ask_again(app);
    }
    // Last, because the programs can have taken their time.
    let runs = app.store.at_work_on()?;
    let all = accounts.into_iter().zip(programs);
    let answer = Accounts {
        found: nonlinear_wire::AiProgram::ALL
            .into_iter()
            .filter(|program| {
                !program.facts().command.is_empty()
                    && app
                        .settings
                        .places
                        .as_ref()
                        .is_some_and(|places| places.has(*program))
            })
            .collect(),
        accounts: all
            .map(|one| {
                let (allowances, _) = crate::usage::plan(app, &one.0)?;
                let mut account = view(one, &runs);
                account.allowances = allowances;
                Ok::<_, CoreError>(account)
            })
            .collect::<Result<_, _>>()?,
        asked_at,
        usual: app.store.usual_sign_ins()?,
        going,
    };
    if let Some(mut last) = last {
        // Terminal doesn't tell us when sign-in finishes. A fresh account check does.
        if let Some((_, before)) = &*last
            && answer.accounts.iter().any(|now| {
                now.program.facts().chat.is_some()
                    && before.accounts.iter().any(|was| {
                        was.program == now.program
                            && was.id == now.id
                            && was.signed_in != now.signed_in
                    })
            })
        {
            app.talks.look_again();
            app.live.name(Part::Chats);
        }
        *last = Some((asked, answer.clone()));
    }
    Ok(answer)
}

fn view((account, program): (Account, Program), runs: &[(WhichAccount, AtWorkOn)]) -> AccountView {
    let its = runs.iter().filter(|(on, _)| *on == account.which());
    let its: Vec<AtWorkOn> = its.map(|(_, who)| who.clone()).collect();
    AccountView {
        folder_problem: program.folder_problem.then_some(true),
        allowances: None,
        held: held_words(&its),
        sign_out_warning: (!account.own_key)
            .then(|| crate::removed::sign_out_warning(account.which()))
            .flatten(),
        at_work: its,
        family: account.family().into(),
        guide: guide_of(&account).map(Into::into),
        id: account.id,
        label: account.label,
        program: account.program,
        signed_in: program.signed_in,
        installed: program.path.is_some(),
        version: program.version,
        own_folder: account.folder.is_some(),
        own_key: account.own_key,
    }
}

/// Adds an account, with a new folder of its own that nothing else ever had: after going
/// back to a backup the numbers begin again, but the old folders and sign-ins are still there.
///
/// The usual sign-in of a program has its folder, and nothing about that changes.
pub(crate) fn add(app: &App, ctx: &Ctx, new: &NewAccount) -> Result<Option<i64>, Refusal> {
    // The store checks the original request even if the accounts disk is away.
    if new.usual || new.program.folder_variable().is_none() || app.store.has_answered(ctx)? {
        return Ok(app.store.add_account(ctx, new, "")?);
    }
    let places = app.settings.places.as_ref();
    let places = places.ok_or_else(|| Refusal::invalid(NOT_HERE))?;
    let name = format!("{}-{}", new.program.word(), Uuid::new_v4().simple());
    let folder = places.accounts.join(&name);
    let mut private = DirBuilder::new();
    private.mode(0o700);
    let made = private
        .recursive(true)
        .create(&places.accounts)
        .and_then(|()| private.recursive(false).create(&folder));
    made.map_err(|error| {
        Refusal::invalid(format!(
            "Couldn't create the account folder. No account was added. Check available disk space \
             and try again. Details: {error}"
        ))
    })?;
    let added = app.store.add_account(ctx, new, &name);
    // Refused, a repeat of an earlier request, or the usual sign-in that came back: the folder
    // made for it is nobody's. This only takes one that is empty.
    let is_kept = || {
        let accounts = app.store.accounts();
        accounts.is_ok_and(|all| all.iter().any(|one| one.folder.as_ref() == Some(&name)))
    };
    if added.is_err() || !is_kept() {
        let _ = fs::remove_dir(&folder);
    }
    Ok(added?)
}

/// The own folder of the account that somebody signs in to. The number is all that comes
/// from the call.
pub(crate) fn folder_to_sign_in(app: &App, to: SignInTo) -> Result<Option<PathBuf>, Refusal> {
    if let SignInTo::Ai { program, .. } = to
        && program.facts().sign_in.is_none()
    {
        return Err(Refusal::invalid(
            "This program has no sign-in command. Open it in Terminal.",
        ));
    }
    let SignInTo::Ai {
        program,
        account: Some(id),
    } = to
    else {
        return Ok(None);
    };
    let accounts = app.store.accounts()?;
    let is_it = |one: &&Account| one.id == Some(id) && one.program == program;
    let account = accounts.iter().find(is_it).ok_or_else(|| {
        CoreError::NotFound(
            "Account not found. Nothing opened. Check the account list again.".into(),
        )
    })?;
    if account.own_key {
        return Err(Refusal::invalid(
            "This account uses your plan key. No sign-in is needed. See the provider's guide for \
             where to enter the key.",
        ));
    }
    own_folder(app.settings.places.as_ref(), account)
}

/// Which account an agent's program is started on.
pub(crate) fn runs_on(
    store: &Store,
    places: Option<&Places>,
    crew: Option<i64>,
) -> Result<RunsOn, Refusal> {
    let (label, account) = match crew {
        Some(crew) => match store.account_of(crew) {
            // The owner can retire this member after the key was accepted.
            Err(CoreError::NotFound(message)) => {
                return Err(Refusal {
                    detail: serde_json::json!({"crew_gone":true}),
                    ..CoreError::NotFound(message).into()
                });
            }
            other => other?,
        },
        None => (None, None),
    };
    let folder = match &account {
        Some(account) => own_folder(places, account)?,
        None => None,
    };
    Ok(RunsOn {
        label,
        known: account.is_some(),
        program: account.map(|account| account.program),
        folder,
        all: places.map(|places| places.accounts.clone()),
    })
}

/// The account's folder, if it has one. It has to be there: a program would make a new one,
/// and start without the sign-in or on somebody else's plan.
fn own_folder(places: Option<&Places>, account: &Account) -> Result<Option<PathBuf>, Refusal> {
    if account.folder.is_none() {
        return Ok(None);
    }
    let folder = places.and_then(|places| places.folder_of(account));
    let why = match folder {
        Some(folder) if is_own_folder(&folder) => return Ok(Some(folder)),
        Some(folder) if folder.is_symlink() => LINK.to_owned(),
        _ => format!(
            "The folder of the account \"{}\" isn't there, so its sign-in isn't either. The owner \
             has to put it back, or choose another account for this agent.",
            account.label
        ),
    };
    Err(CoreError::AccountFolderGone(why).into())
}

#[test]
fn retired_between_the_key_and_the_account_stops_the_run() {
    use nonlinear_core::TrashKind;
    use nonlinear_core::testing::{Bench, owner_ctx};

    let b = Bench::quick();
    let id = b.agent("agent-a", "one").id;
    b.store
        .trash(&owner_ctx(), TrashKind::Crew, &id.to_string())
        .unwrap();
    let refused = runs_on(&b.store, None, Some(id)).unwrap_err();
    assert_eq!(refused.detail["crew_gone"], true);
    assert!(refused.message.contains("retired"));
}

#[cfg(test)]
#[path = "accounts_tests.rs"]
mod accounts_tests;
